// Penyimpanan MLOps di browser (IndexedDB): pengganti registry berbasis berkas + metadata store SQLite di backend.
//   kv        indeks registry, penghitung versi
//   versions  model hasil retraining di browser: { version, parts, reference, card }
//   batches   batch data berlabel yang diterima: { id, name, rows, accepted_at, records }
//   runs      riwayat run pipeline (log, validasi, gate)
//   events    log kejadian (promosi, data diterima/ditolak, drift)
//   preds     log prediksi untuk monitoring drift
const DB = 'gatekeeper-mlops';
const STORES = { kv: {}, versions: { keyPath: 'version' }, batches: { keyPath: 'id', autoIncrement: true },
  runs: { keyPath: 'id', autoIncrement: true }, events: { keyPath: 'id', autoIncrement: true }, preds: { keyPath: 'id', autoIncrement: true } };
let dbP = null;

function open() {
  return (dbP ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { for (const [name, opt] of Object.entries(STORES)) if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name, opt); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}
async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Transaksi dibatalkan'));
  });
}
export const idb = {
  get: (s, k) => tx(s, 'readonly', (o) => o.get(k)),
  all: (s) => tx(s, 'readonly', (o) => o.getAll()),
  put: (s, v, k) => tx(s, 'readwrite', (o) => (k === undefined ? o.put(v) : o.put(v, k))),
  del: (s, k) => tx(s, 'readwrite', (o) => o.delete(k)),
  clear: (s) => tx(s, 'readwrite', (o) => o.clear()),
  count: (s) => tx(s, 'readonly', (o) => o.count()),
};
