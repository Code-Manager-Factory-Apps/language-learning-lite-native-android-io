/** Portable record contract shared by native SQLite and browser IndexedDB. */
export interface StoredRecord<T = Record<string, unknown>> {
  id: string;
  updatedAt: string;
  data: T;
}

export interface PortableBundle<T = Record<string, unknown>> {
  schemaVersion: number;
  appId: string;
  exportedAt: string;
  records: StoredRecord<T>[];
}

export type ChangeListener<T> = (records: StoredRecord<T>[]) => void;

export interface StorageAdapter<T = Record<string, unknown>> {
  readonly tier: 1 | 2 | 3 | 4;
  list(): Promise<StoredRecord<T>[]>;
  get(id: string): Promise<StoredRecord<T> | null>;
  upsert(id: string, data: T): Promise<StoredRecord<T>>;
  remove(id: string): Promise<boolean>;
  subscribe(listener: ChangeListener<T>): () => void;
  exportBundle(): Promise<PortableBundle<T>>;
  importBundle(bundle: PortableBundle<T>, mode?: "merge" | "replace"): Promise<number>;
}

export interface StorageOptions {
  appId: string;
  now?: () => Date;
  maxRecords?: number;
  maxRecordBytes?: number;
  maxBundleBytes?: number;
}

export const STORAGE_SCHEMA_VERSION = 1;
