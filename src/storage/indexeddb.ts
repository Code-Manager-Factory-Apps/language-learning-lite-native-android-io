import { STORAGE_SCHEMA_VERSION, type ChangeListener, type StorageAdapter, type StorageOptions, type StoredRecord } from "./types";
import { validateBundle, validateData, validateId } from "./validation";

const DB_VERSION = 2;
const RECORDS = "records";
const META = "metadata";

function request<T>(value: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    value.onsuccess = () => resolve(value.result);
    value.onerror = () => reject(value.error ?? new Error("IndexedDB request failed."));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("Storage transaction was rolled back."));
    tx.onerror = () => reject(tx.error ?? new Error("Storage transaction failed."));
  });
}

function storageError(error: unknown): Error {
  if (error instanceof DOMException && (error.name === "QuotaExceededError" || error.name === "NS_ERROR_DOM_QUOTA_REACHED")) {
    return new Error("Browser storage is full. Existing records were kept.");
  }
  return error instanceof Error ? error : new Error("Browser storage operation failed.");
}

/** Opens a private, versioned IndexedDB database with an atomic schema upgrade. */
export function openStorageDatabase(name: string): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("IndexedDB is unavailable in this browser."));
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(name, DB_VERSION);
    opening.onupgradeneeded = () => {
      const db = opening.result;
      if (!db.objectStoreNames.contains(RECORDS)) db.createObjectStore(RECORDS, { keyPath: "id" });
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: "key" });
      // v1 used the same `records` store. Its rows remain valid and are lazily
      // validated when read; this metadata marker makes the migration repeatable.
      opening.transaction?.objectStore(META).put({ key: "schemaVersion", value: STORAGE_SCHEMA_VERSION });
    };
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error ?? new Error("Could not open browser storage."));
    opening.onblocked = () => reject(new Error("Close other tabs using this app to finish the storage upgrade."));
  });
}

/** Tier 1 local adapter. Import and replace execute in one IndexedDB transaction. */
export function createIndexedDbStorage<T = Record<string, unknown>>(
  databaseName: string,
  options: StorageOptions,
): StorageAdapter<T> {
  const now = options.now ?? (() => new Date());
  const maxRecords = options.maxRecords ?? 50_000;
  const maxRecordBytes = options.maxRecordBytes ?? 256 * 1024;
  const maxBundleBytes = options.maxBundleBytes ?? 8 * 1024 * 1024;
  const listeners = new Set<ChangeListener<T>>();
  const dbPromise = openStorageDatabase(databaseName);

  async function snapshot(): Promise<StoredRecord<T>[]> {
    const db = await dbPromise;
    const tx = db.transaction(RECORDS, "readonly");
    const rows = await request(tx.objectStore(RECORDS).getAll()) as StoredRecord<T>[];
    await transactionDone(tx);
    return rows.sort((a, b) => a.id.localeCompare(b.id));
  }
  async function publish(): Promise<void> {
    if (!listeners.size) return;
    const rows = await snapshot();
    for (const listener of listeners) listener(rows.map((row) => structuredClone(row)));
  }

  return {
    tier: 1,
    async list() { return snapshot(); },
    async get(id) {
      validateId(id);
      const db = await dbPromise;
      const tx = db.transaction(RECORDS, "readonly");
      const row = await request(tx.objectStore(RECORDS).get(id)) as StoredRecord<T> | undefined;
      await transactionDone(tx);
      return row ?? null;
    },
    async upsert(id, data) {
      validateId(id); validateData(data, maxRecordBytes);
      const db = await dbPromise;
      const tx = db.transaction(RECORDS, "readwrite");
      const store = tx.objectStore(RECORDS);
      const previous = await request(store.get(id));
      if (!previous && await request(store.count()) >= maxRecords) {
        tx.abort();
        throw new Error("Storage record limit reached. Existing records were kept.");
      }
      const record = { id, updatedAt: now().toISOString(), data: structuredClone(data) };
      store.put(record);
      try { await transactionDone(tx); } catch (error) { throw storageError(error); }
      await publish();
      return record;
    },
    async remove(id) {
      validateId(id);
      const db = await dbPromise;
      const tx = db.transaction(RECORDS, "readwrite");
      const store = tx.objectStore(RECORDS);
      const existed = await request(store.getKey(id)) !== undefined;
      if (existed) store.delete(id);
      try { await transactionDone(tx); } catch (error) { throw storageError(error); }
      if (existed) await publish();
      return existed;
    },
    subscribe(listener) {
      listeners.add(listener);
      void snapshot().then((rows) => { if (listeners.has(listener)) listener(rows); }).catch(() => undefined);
      return () => { listeners.delete(listener); };
    },
    async exportBundle() {
      return { schemaVersion: STORAGE_SCHEMA_VERSION, appId: options.appId, exportedAt: now().toISOString(), records: await snapshot() };
    },
    async importBundle(bundle, mode = "merge") {
      validateBundle<T>(bundle, options.appId, maxRecordBytes, maxBundleBytes);
      const db = await dbPromise;
      const tx = db.transaction(RECORDS, "readwrite");
      const store = tx.objectStore(RECORDS);
      try {
        if (mode === "replace") store.clear();
        const existing = mode === "replace" ? [] : await request(store.getAll()) as StoredRecord<T>[];
        const byId = new Map(existing.map((record) => [record.id, record]));
        for (const incoming of bundle.records) {
          const current = byId.get(incoming.id);
          if (!current || incoming.updatedAt > current.updatedAt) {
            store.put(structuredClone(incoming));
            byId.set(incoming.id, incoming);
          }
        }
        if (byId.size > maxRecords) throw new Error("Storage record limit reached. Existing records were kept.");
        await transactionDone(tx);
      } catch (error) {
        try { tx.abort(); } catch { /* transaction may already have completed */ }
        if (error instanceof Error && error.message.includes("Storage record limit")) throw error;
        throw storageError(error);
      }
      await publish();
      return bundle.records.length;
    },
  };
}
