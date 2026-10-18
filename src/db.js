// Tiny IndexedDB wrapper. Everything is stored locally on the device.
const DB_NAME = 'snaplist';
const DB_VERSION = 1;
let dbPromise;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('products')) db.createObjectStore('products', { keyPath: 'sku' });
        if (!db.objectStoreNames.contains('images')) db.createObjectStore('images', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function tx(store, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => resolve(req ? req.result : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export const db = {
  allProducts: () => tx('products', 'readonly', (s) => s.getAll()),
  getProduct: (sku) => tx('products', 'readonly', (s) => s.get(sku)),
  putProduct: (p) => tx('products', 'readwrite', (s) => s.put(p)),
  deleteProduct: (sku) => tx('products', 'readwrite', (s) => s.delete(sku)),
  getImage: async (id) => (await tx('images', 'readonly', (s) => s.get(id)))?.blob,
  putImage: (id, blob) => tx('images', 'readwrite', (s) => s.put({ id, blob })),
  deleteImage: (id) => tx('images', 'readwrite', (s) => s.delete(id)),
  clearAll: async () => {
    await tx('products', 'readwrite', (s) => s.clear());
    await tx('images', 'readwrite', (s) => s.clear());
  },
};

export const newId = () =>
  (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/** SKU like SL-261018-4F2K (prefix - yymmdd - random) */
export function makeSku(prefix = 'SL') {
  const d = new Date();
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, '0');
  return `${prefix}-${ymd}-${rand}`;
}
