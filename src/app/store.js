// Persistent storage in IndexedDB. Real and demo data live in separate databases.
import { emptyState, defaultConfig } from '../engine/index.js';

const DB_VERSION = 1;
let db = null;
let dbName = null;

function req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
function tx(store, mode = 'readonly') { return db.transaction(store, mode).objectStore(store); }

export async function open(name) {
  if (db) db.close();
  dbName = name;
  db = await new Promise((res, rej) => {
    const r = indexedDB.open(name, DB_VERSION);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      if (!d.objectStoreNames.contains('txns')) d.createObjectStore('txns', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('snapshots')) d.createObjectStore('snapshots', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('files')) d.createObjectStore('files', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('Storage is blocked by another open tab. Close other tabs of this app and reload.'));
  });
  try { await navigator.storage?.persist?.(); } catch { /* optional */ }
  return db;
}
export const currentDb = () => dbName;

// Merge stored config over defaults so new settings added in later versions appear.
function mergeConfig(stored) {
  const d = defaultConfig();
  if (!stored) return d;
  const out = { ...d, ...stored };
  for (const k of ['atm', 'tax', 'snapshots', 'surplusRule', 'savingsRule', 'emergencyFund', 'tierLabels']) out[k] = { ...d[k], ...(stored[k] || {}) };
  out.taxRules = { ...d.taxRules, ...(stored.taxRules || {}) };
  return out;
}

export async function load() {
  const s = emptyState();
  const meta = await req(tx('kv').get('meta'));
  const config = await req(tx('kv').get('config'));
  s.meta = { ...s.meta, ...(meta || {}) };
  s.config = mergeConfig(config);
  s.txns = await req(tx('txns').getAll());
  s.snapshots = await req(tx('snapshots').getAll());
  return s;
}

export const saveMeta = (meta) => req(tx('kv', 'readwrite').put(meta, 'meta'));
export const saveConfig = (config) => req(tx('kv', 'readwrite').put(config, 'config'));
export const saveTxn = (t) => req(tx('txns', 'readwrite').put(t));
export const deleteTxn = (id) => req(tx('txns', 'readwrite').delete(id));
export const saveSnapshot = (s) => req(tx('snapshots', 'readwrite').put(s));
export const deleteSnapshot = (id) => req(tx('snapshots', 'readwrite').delete(id));
export const putFile = (f) => req(tx('files', 'readwrite').put(f));
export const getFile = (id) => req(tx('files').get(id));
export const deleteFile = (id) => req(tx('files', 'readwrite').delete(id));
export const allFiles = () => req(tx('files').getAll());

export async function replaceAll(state, files = []) {
  await new Promise((res, rej) => {
    const t = db.transaction(['kv', 'txns', 'snapshots', 'files'], 'readwrite');
    t.objectStore('kv').clear(); t.objectStore('txns').clear(); t.objectStore('snapshots').clear(); t.objectStore('files').clear();
    t.objectStore('kv').put(state.meta, 'meta'); t.objectStore('kv').put(state.config, 'config');
    for (const x of state.txns) t.objectStore('txns').put(x);
    for (const x of state.snapshots) t.objectStore('snapshots').put(x);
    for (const f of files) t.objectStore('files').put(f);
    t.oncomplete = res; t.onerror = () => rej(t.error);
  });
}

export async function wipe(name) {
  if (db && dbName === name) { db.close(); db = null; }
  await new Promise((res) => { const r = indexedDB.deleteDatabase(name); r.onsuccess = r.onerror = r.onblocked = () => res(); });
}

export async function estimate() {
  try { return await navigator.storage.estimate(); } catch { return null; }
}

// Blob <-> data URL for backups
export const blobToDataURL = (b) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });
export async function dataURLToBlob(u) { return (await fetch(u)).blob(); }
