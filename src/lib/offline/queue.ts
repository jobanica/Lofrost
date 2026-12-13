"use client";

// Actions a rider / collector saved while offline, kept on the phone (IndexedDB) until sent.
// Each keeps its idempotency key, so sending twice (e.g. the answer got lost) never saves twice.

export type QueueKind = "delivery" | "collection";
export type QueuedPhoto = { bucket: string; path: string; blob: Blob };
export type QueueItem = {
  id: string; // = the action's idempotency key
  kind: QueueKind;
  targetId: string; // order id or collection task id
  label: string; // store name, for the list on screen
  input: Record<string, unknown>;
  photos: QueuedPhoto[];
  createdAt: string;
  status: "waiting" | "failed";
  error?: string;
};

const DB_NAME = "lofrost-offline";
const STORE = "queue";
export const QUEUE_EVENT = "lofrost-queue-changed";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

const changed = () => window.dispatchEvent(new Event(QUEUE_EVENT));

export async function listQueue(): Promise<QueueItem[]> {
  if (typeof indexedDB === "undefined") return [];
  const items = await run<QueueItem[]>("readonly", (s) => s.getAll() as IDBRequest<QueueItem[]>);
  return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function addToQueue(item: Omit<QueueItem, "createdAt" | "status">): Promise<void> {
  await run("readwrite", (s) => s.put({ ...item, createdAt: new Date().toISOString(), status: "waiting" }));
  changed();
}

export async function updateQueueItem(item: QueueItem): Promise<void> {
  await run("readwrite", (s) => s.put(item));
  changed();
}

export async function removeFromQueue(id: string): Promise<void> {
  await run("readwrite", (s) => s.delete(id));
  changed();
}

export async function clearQueue(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  await run("readwrite", (s) => s.clear());
  changed();
}
