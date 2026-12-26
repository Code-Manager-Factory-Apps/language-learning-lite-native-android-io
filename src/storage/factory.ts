import type { StorageAdapter, StorageOptions } from "./types";
import { createIndexedDbStorage } from "./indexeddb";

/** Optional Tier 2 behavior supplied by the peer slice. */
export interface PeerStorageExtension<T> {
  synchronize(adapter: StorageAdapter<T>): StorageAdapter<T>;
}

export interface StorageFactoryOptions<T> extends StorageOptions {
  databaseName?: string;
  /** Constructed by the Tauri gateway after its runtime guard succeeds. */
  native?: StorageAdapter<T>;
  /** Set only after peers have been explicitly enabled by app composition. */
  peer?: PeerStorageExtension<T>;
}

/** Selects app-private SQLite on native, IndexedDB on standalone web. */
export function createLocalStorage<T = Record<string, unknown>>(options: StorageFactoryOptions<T>): StorageAdapter<T> {
  if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
    if (!options.native) throw new Error("Native storage was not provided by the Tauri gateway.");
    return options.native;
  }
  return createIndexedDbStorage<T>(options.databaseName ?? `${options.appId}:local`, options);
}

/** Explicitly opt into peer wrapping; the default remains local-only Tier 1. */
export function createStorageFactory<T = Record<string, unknown>>(options: StorageFactoryOptions<T>): StorageAdapter<T> {
  const local = createLocalStorage(options);
  return options.peer ? options.peer.synchronize(local) : local;
}
