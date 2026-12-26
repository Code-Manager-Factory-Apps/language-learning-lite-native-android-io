import { STORAGE_SCHEMA_VERSION, type PortableBundle, type StoredRecord } from "./types";

const ID = /^[\p{L}\p{N}][\p{L}\p{N}._:-]{0,127}$/u;
const ISO_DATE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/;
const encoder = new TextEncoder();

export function validateId(id: unknown): asserts id is string {
  if (typeof id !== "string" || !ID.test(id)) throw new Error("Record id is invalid.");
}

export function validateData<T>(data: T, maxBytes: number): void {
  let encoded: string;
  try { encoded = JSON.stringify(data); } catch { throw new Error("Record data is not serializable."); }
  if (encoded === undefined || data === undefined || data === null || typeof data !== "object") {
    throw new Error("Record data must be an object.");
  }
  if (encoder.encode(encoded).byteLength > maxBytes) throw new Error("Record exceeds the storage size limit.");
}

export function validateRecord<T>(record: unknown, maxBytes: number): asserts record is StoredRecord<T> {
  if (!record || typeof record !== "object" || Array.isArray(record)) throw new Error("Bundle contains an invalid record.");
  const value = record as Partial<StoredRecord<T>>;
  validateId(value.id);
  if (typeof value.updatedAt !== "string" || !ISO_DATE.test(value.updatedAt) || !Number.isFinite(Date.parse(value.updatedAt))) {
    throw new Error("Record timestamp is invalid.");
  }
  validateData(value.data, maxBytes);
}

export function validateBundle<T>(bundle: unknown, appId: string, maxRecordBytes: number, maxBundleBytes: number): asserts bundle is PortableBundle<T> {
  if (!bundle || typeof bundle !== "object" || Array.isArray(bundle)) throw new Error("Import is not a valid bundle.");
  const value = bundle as Partial<PortableBundle<T>>;
  if (value.schemaVersion !== STORAGE_SCHEMA_VERSION) throw new Error("Bundle schema version is unsupported.");
  if (value.appId !== appId) throw new Error("Bundle belongs to a different app.");
  if (typeof value.exportedAt !== "string" || !ISO_DATE.test(value.exportedAt) || !Number.isFinite(Date.parse(value.exportedAt))) {
    throw new Error("Bundle timestamp is invalid.");
  }
  if (!Array.isArray(value.records)) throw new Error("Bundle records are invalid.");
  if (encoder.encode(JSON.stringify(bundle)).byteLength > maxBundleBytes) throw new Error("Bundle exceeds the import size limit.");
  const ids = new Set<string>();
  for (const record of value.records) {
    validateRecord(record, maxRecordBytes);
    if (ids.has(record.id)) throw new Error("Bundle contains duplicate record ids.");
    ids.add(record.id);
  }
}
