// App state and every write path. All mutations go through here so they are saved
// immediately and the screen recalculates from the ledger.
import * as E from '../engine/index.js';
import * as store from './store.js';
import { toast } from './ui.js';

export const app = {
  state: null,
  demo: false,
  version: 0,
  render: () => {},
  memo: new Map(),
  index: null,
};

export const today = () => E.localToday();
export const S = () => app.state;
export const C = () => app.state.config;

export function memo(key, fn) {
  if (!app.memo.has(key)) app.memo.set(key, fn());
  return app.memo.get(key);
}
function changed() { app.version += 1; app.memo.clear(); app.index = null; app.render(); }

export function searchIndex() {
  if (!app.index) app.index = E.buildIndex(app.state);
  return app.index;
}

async function safe(fn, okMsg) {
  try { const r = await fn(); if (okMsg) toast(okMsg, 'ok'); return r; } catch (e) { console.error(e); toast('Could not save: ' + (e.message || e), 'err'); throw e; }
}

export async function addTxn(data, { silent = false } = {}) {
  const t = E.createTxn(data);
  const errs = E.validateTxn(app.state, t);
  if (errs.length) return { errors: errs };
  await safe(() => store.saveTxn(t), silent ? '' : 'Saved');
  app.state.txns.push(t);
  changed();
  return { txn: t };
}

export async function updateTxn(id, patch, note = '') {
  const cur = app.state.txns.find((t) => t.id === id);
  if (!cur) return { errors: ['Record not found.'] };
  const n = E.editTxn(cur, patch, new Date().toISOString(), note);
  const errs = E.validateTxn(app.state, n);
  if (errs.length) return { errors: errs };
  await safe(() => store.saveTxn(n), 'Updated');
  app.state.txns = app.state.txns.map((t) => (t.id === id ? n : t));
  changed();
  return { txn: n };
}

export async function reverseTxn(id, reason = '') {
  const cur = app.state.txns.find((t) => t.id === id);
  const dependants = app.state.txns.filter((t) => t.kind === 'allocation' && t.sourceId === id && !t.voided);
  const n = E.voidTxn(cur, new Date().toISOString(), reason);
  await safe(() => store.saveTxn(n), 'Reversed – kept on record');
  app.state.txns = app.state.txns.map((t) => (t.id === id ? n : t));
  // Budget funding from a reversed income cannot stand on its own.
  for (const d of dependants) {
    const v = E.voidTxn(d, new Date().toISOString(), 'Source income reversed');
    await store.saveTxn(v);
    app.state.txns = app.state.txns.map((t) => (t.id === d.id ? v : t));
  }
  changed();
}

export async function restoreTxn(id) {
  const cur = app.state.txns.find((t) => t.id === id);
  const n = E.unvoidTxn(cur);
  if (n.kind === 'allocation') {
    const errs = E.validateTxn({ ...app.state, txns: app.state.txns.map((t) => (t.id === id ? n : t)) }, n);
    if (errs.length) { toast(errs[0], 'err'); return; }
  }
  await safe(() => store.saveTxn(n), 'Restored');
  app.state.txns = app.state.txns.map((t) => (t.id === id ? n : t));
  changed();
}

export async function deleteTxnPermanently(id) {
  const cur = app.state.txns.find((t) => t.id === id);
  for (const a of cur?.attachments || []) await store.deleteFile(a.id);
  for (const d of app.state.txns.filter((t) => t.kind === 'allocation' && t.sourceId === id)) { await store.deleteTxn(d.id); }
  await safe(() => store.deleteTxn(id), 'Deleted permanently');
  app.state.txns = app.state.txns.filter((t) => t.id !== id && !(t.kind === 'allocation' && t.sourceId === id));
  changed();
}

// Structure changes: logged in the config change log.
export async function setConfig(mutator, description) {
  const next = E.clone(app.state.config);
  mutator(next);
  next.changeLog = [{ at: new Date().toISOString(), what: description }, ...(next.changeLog || [])].slice(0, 300);
  await safe(() => store.saveConfig(next), 'Settings saved');
  app.state.config = next;
  changed();
}
export async function replaceConfig(next, description) {
  next.changeLog = [{ at: new Date().toISOString(), what: description }, ...(next.changeLog || [])].slice(0, 300);
  await safe(() => store.saveConfig(next), 'Saved');
  app.state.config = next;
  changed();
}

export async function setMeta(patch) {
  app.state.meta = { ...app.state.meta, ...patch };
  await store.saveMeta(app.state.meta);
  changed();
}

export async function addSnapshot(snap) {
  await store.saveSnapshot(snap);
  app.state.snapshots.push(snap);
  changed();
}
export async function removeSnapshot(id) {
  await store.deleteSnapshot(id);
  app.state.snapshots = app.state.snapshots.filter((s) => s.id !== id);
  changed();
}

// Automatic month/quarter/tax-year snapshots, taken the first time the app opens after each period end.
export async function runAutoSnapshots() {
  const due = E.dueSnapshots(app.state, today());
  for (const d of due) {
    const snap = E.makeSnapshot(app.state, d);
    await store.saveSnapshot(snap);
    app.state.snapshots.push(snap);
  }
  if (due.length) changed();
  return due.length;
}

// ---------- evidence files ----------
export async function compressImage(file, max = 1800, quality = 0.82) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.type === 'image/svg+xml') return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 1.5e6) return file;
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', quality));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}

export async function storeFile(file, txnId = null) {
  const f = await compressImage(file);
  const rec = { id: E.uid('file'), blob: f, name: file.name, type: f.type || 'application/octet-stream', size: f.size, uploadedAt: new Date().toISOString(), txnId };
  await store.putFile(rec);
  return { id: rec.id, name: rec.name, type: rec.type, size: rec.size, uploadedAt: rec.uploadedAt };
}

export async function attachFiles(txnId, files) {
  const t = app.state.txns.find((x) => x.id === txnId);
  const added = [];
  for (const f of files) added.push(await storeFile(f, txnId));
  return updateTxn(txnId, { attachments: [...(t.attachments || []), ...added] }, `Added evidence: ${added.map((a) => a.name).join(', ')}`);
}

export async function removeAttachment(txnId, attId) {
  const t = app.state.txns.find((x) => x.id === txnId);
  const a = t.attachments.find((x) => x.id === attId);
  // The file itself is kept (and included in backups); only the link is removed, and the change is in the audit trail.
  await updateTxn(txnId, { attachments: t.attachments.filter((x) => x.id !== attId) }, `Unlinked evidence: ${a?.name}`);
}

export { E, store };
