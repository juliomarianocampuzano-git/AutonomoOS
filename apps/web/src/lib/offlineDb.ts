import type { CreateOrderInput, ProductVariant } from "@autonomo/commerce-core";

export interface QueuedPosOrder extends CreateOrderInput {
  queuedAt: string;
  estimatedTotalCents: number;
  itemSummary: string;
}

const DB_NAME = "autonomo-os-pos-v1";
const DB_VERSION = 1;
const STORE_QUEUE = "pos_queue";
const STORE_CATALOG = "catalog_cache";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: "idempotencyKey" });
      }
      if (!db.objectStoreNames.contains(STORE_CATALOG)) {
        db.createObjectStore(STORE_CATALOG, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function enqueueOfflinePosOrder(order: QueuedPosOrder): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, "readwrite");
    tx.objectStore(STORE_QUEUE).put(order);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function listQueuedPosOrders(): Promise<QueuedPosOrder[]> {
  if (typeof indexedDB === "undefined") return [];
  const db = await openDb();
  const items = await new Promise<QueuedPosOrder[]>((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, "readonly");
    const req = tx.objectStore(STORE_QUEUE).getAll();
    req.onsuccess = () => resolve((req.result as QueuedPosOrder[]) ?? []);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return items.sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
}

export async function removeQueuedPosOrders(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, "readwrite");
    const store = tx.objectStore(STORE_QUEUE);
    for (const key of keys) store.delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function cacheCatalogOffline(variants: ProductVariant[]): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_CATALOG, "readwrite");
    const store = tx.objectStore(STORE_CATALOG);
    store.clear();
    for (const v of variants) store.put(v);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadCachedCatalog(): Promise<ProductVariant[]> {
  if (typeof indexedDB === "undefined") return [];
  const db = await openDb();
  const items = await new Promise<ProductVariant[]>((resolve, reject) => {
    const tx = db.transaction(STORE_CATALOG, "readonly");
    const req = tx.objectStore(STORE_CATALOG).getAll();
    req.onsuccess = () => resolve((req.result as ProductVariant[]) ?? []);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return items;
}
