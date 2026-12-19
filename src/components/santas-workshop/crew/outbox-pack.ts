/**
 * How an outbox item is written to IndexedDB (work-log 2026-12-19-crew-checkin-old-phone).
 * Photo bytes are stored as ArrayBuffers with their type, never as Blobs: older WebKit
 * refuses to store a Blob in IndexedDB (DataCloneError, which the volunteer saw as
 * "Couldn't save the photo on this phone"), and some versions cannot upload a Blob read
 * back from it. An ArrayBuffer is cloneable everywhere IndexedDB exists. Items written by
 * an earlier version (Blobs) are still read. Pure apart from Blob itself; tested in node.
 */

import type { OutboxItem } from "./outbox-core";

export interface PackedBytes {
  bytes: ArrayBuffer;
  type: string;
}

export type PackedOutboxItem = Omit<OutboxItem, "full" | "thumb"> & {
  full: PackedBytes | Blob;
  thumb: PackedBytes | Blob | null;
};

/** Blob to ArrayBuffer without Blob.arrayBuffer() (Safari 14+): FileReader exists on every phone that has IndexedDB. */
export function blobBytes(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === "function") return blob.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

async function pack(blob: Blob): Promise<PackedBytes> {
  return { bytes: await blobBytes(blob), type: blob.type || "image/jpeg" };
}

function unpack(value: PackedBytes | Blob): Blob {
  return value instanceof Blob ? value : new Blob([value.bytes], { type: value.type });
}

/** Runs BEFORE the IndexedDB transaction opens: a transaction would auto-commit across this await. */
export async function packOutboxItem(item: OutboxItem): Promise<PackedOutboxItem> {
  return { ...item, full: await pack(item.full), thumb: item.thumb ? await pack(item.thumb) : null };
}

export function unpackOutboxItem(stored: PackedOutboxItem): OutboxItem {
  return { ...stored, full: unpack(stored.full), thumb: stored.thumb ? unpack(stored.thumb) : null };
}
