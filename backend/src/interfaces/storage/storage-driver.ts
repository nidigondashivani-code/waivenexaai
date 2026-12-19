import type { Readable } from 'node:stream';

/**
 * Where file bytes live. The database (StoredFile) holds metadata and an opaque `storageKey`;
 * a driver maps keys to bytes. `local` writes under STORAGE_DIR; an S3 / GCS driver implements the
 * same three methods and is selected by STORAGE_DRIVER in create-storage-driver.ts — callers never change.
 */
export interface StorageDriver {
  readonly name: string;
  /** Stores the stream under `key` (overwrites). Resolves once the bytes are durable. */
  put(key: string, body: Readable): Promise<void>;
  /** Readable stream of the object; rejects with StorageObjectNotFound when missing. */
  get(key: string): Promise<Readable>;
  /** Removes the object; missing objects are not an error. */
  delete(key: string): Promise<void>;
}

export const STORAGE_DRIVER = Symbol('STORAGE_DRIVER');

export class StorageObjectNotFound extends Error {
  constructor(key: string) {
    super(`Storage object not found: ${key}`);
  }
}
