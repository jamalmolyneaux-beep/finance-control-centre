// CSV export and full JSON backup/restore.
import { toPounds } from './util.js';
import { KINDS } from './defaults.js';
import { describeTxn } from './search.js';
import { getAccount } from './ledger.js';

export function csvEscape(v) {
  if (v === null || v === undefined) return '';
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; // stop spreadsheet formula injection
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const toCSV = (headers, rows) => [headers.map(csvEscape).join(','), ...rows.map((r) => r.map(csvEscape).join(','))].join('\r\n');

export function txnsCSV(state, txns = state.txns) {
  const H = ['id', 'type', 'date', 'payment_date', 'title', 'detail', 'section', 'amount_gbp', 'account', 'from_account', 'to_account', 'business', 'category', 'tax_treatment', 'business_use_pct', 'classification', 'notes', 'evidence_files', 'status', 'created', 'updated'];
  const rows = txns.map((t) => {
    const d = describeTxn(state, t);
    const amt = t.kind === 'allocation' ? t.lines.reduce((a, l) => a + l.amount, 0) : t.amount;
    return [t.id, KINDS[t.kind] || t.kind, t.date, t.payDate || '', d.title, d.sub, d.section, amt != null ? toPounds(amt) : '',
      getAccount(state, t.accountId)?.name || '', getAccount(state, t.fromAccountId)?.name || '', getAccount(state, t.toAccountId)?.name || '',
      t.businessId || '', t.categoryId || t.budgetCategoryId || '', t.taxTreatment || '', t.businessPct ?? '', t.classification || '', t.notes || '',
      (t.attachments || []).map((a) => a.name).join('; '), t.voided ? 'reversed' : 'active', t.createdAt || '', t.updatedAt || ''];
  });
  return toCSV(H, rows);
}

export function makeBackup(state, files = null) {
  return { app: 'financial-control-centre', format: 1, exportedAt: new Date().toISOString(), meta: state.meta, config: state.config, txns: state.txns, snapshots: state.snapshots, files };
}

export function readBackup(json) {
  const b = typeof json === 'string' ? JSON.parse(json) : json;
  if (!b || b.app !== 'financial-control-centre' || !Array.isArray(b.txns) || !b.config) throw new Error('This file is not a backup from this app.');
  return { state: { meta: b.meta, config: b.config, txns: b.txns, snapshots: b.snapshots || [] }, files: b.files || null };
}
