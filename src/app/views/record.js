// Record list rows and the record detail sheet (with audit trail and evidence).
import { app, S, C, E, store, reverseTxn, restoreTxn, deleteTxnPermanently, attachFiles, removeAttachment } from '../core.js';
import { esc, money, date, openSheet, closeSheet, confirmDialog, promptDialog, toast, empty } from '../ui.js';
import { openForm, openAllocation, openMove, formTypeOf } from '../forms.js';

const OUT = new Set(['expense', 'biz_expense', 'tax_payment']);
export function amountOf(t) { return t.kind === 'allocation' ? t.lines.reduce((a, l) => a + l.amount, 0) : t.amount; }

export function txnRow(t) {
  const d = E.describeTxn(S(), t);
  const amt = amountOf(t);
  const badges = [];
  if (t.voided) badges.push('<span class="badge grey">Reversed</span>');
  if (t.kind === 'biz_expense' && !(t.attachments || []).length) badges.push('<span class="badge warn">No evidence</span>');
  if (t.kind === 'biz_expense' && (!t.taxTreatment || t.taxTreatment === 'review')) badges.push('<span class="badge warn">Tax review</span>');
  if (t.kind === 'income' && t.classification === 'review') badges.push('<span class="badge warn">Needs classifying</span>');
  if ((t.attachments || []).length) badges.push(`<span class="badge">📎 ${t.attachments.length}</span>`);
  if (t.kind === 'transfer') badges.push('<span class="badge grey">Transfer</span>');
  if (t.kind === 'allocation') badges.push('<span class="badge grey">Allocation, not spending</span>');
  if (t.kind === 'budget_move') badges.push('<span class="badge grey">Budget move, not spending</span>');
  if (t.kind.startsWith('opening')) badges.push('<span class="badge grey">Opening position</span>');
  const cls = t.voided ? 'muted' : OUT.has(t.kind) ? 'neg' : (t.kind === 'income' || t.kind === 'biz_income' || t.kind === 'interest') ? (amt < 0 ? 'neg' : 'pos') : '';
  return `<li><button class="txn${t.voided ? ' void' : ''}" data-act="open-txn" data-id="${esc(t.id)}">
    <span class="t-main"><b>${esc(d.title)}</b><small>${esc(d.sub)}</small>${badges.length ? `<span class="badges">${badges.join('')}</span>` : ''}</span>
    <span class="t-side"><b class="${cls}">${amt != null ? (OUT.has(t.kind) ? '−' : '') + money(Math.abs(amt) === amt ? amt : amt) : ''}</b><small>${date(E.effDate(t) || t.date)}</small></span></button></li>`;
}

export function txnList(txns, { emptyMsg = 'Nothing recorded yet.', limit = 200 } = {}) {
  const sorted = txns.slice().sort((a, b) => ((E.effDate(b) || b.date) > (E.effDate(a) || a.date) ? 1 : (E.effDate(b) || b.date) < (E.effDate(a) || a.date) ? -1 : (b.createdAt > a.createdAt ? 1 : -1)));
  if (!sorted.length) return empty(emptyMsg);
  return `<p class="tap-hint">Tap a record to view, edit, reverse or delete it.</p><ul class="txns">${sorted.slice(0, limit).map(txnRow).join('')}</ul>${sorted.length > limit ? `<p class="muted small">Showing the latest ${limit} of ${sorted.length}. Use search to find older records.</p>` : ''}`;
}

const label = (k) => k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
const HIDE = new Set(['id', 'kind', 'history', 'attachments', 'createdAt', 'updatedAt', 'voided', 'lines', 'custom']);
const MONEY = new Set(['amount', 'payeGross', 'payeTax', 'payeNI', 'pension', 'fees', 'costSetAside', 'taxSetAside', 'personalAvailable', 'revenueToDate', 'expensesToDate', 'otherTaxPaid', 'outstandingIncome', 'outstandingExpenses', 'assets', 'liabilities']);

function fmtVal(k, v) {
  if (v === null || v === undefined || v === '') return '—';
  if (MONEY.has(k)) return money(v);
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (/date|Ending/i.test(k) && E.isDate(v)) return date(v);
  const C_ = C();
  if (k.endsWith('ccountId')) return esc(C_.accounts.find((a) => a.id === v)?.name || v);
  if (k === 'businessId') return esc(C_.businesses.find((b) => b.id === v)?.name || v);
  if (k === 'classification') return esc(E.INCOME_CLASSES[v] || v);
  if (k === 'taxTreatment') return esc(E.TAX_TREATMENTS[v] || v);
  if (k === 'budgetCategoryId') return v === 'auto' ? 'Automatic' : esc(C_.budget.categories.find((c) => c.id === v)?.name || v);
  if (k === 'breakdown' && typeof v === 'object') return esc(Object.entries(v).filter(([, x]) => x != null).map(([a, x]) => `${a}: ${E.fmtMoney(x)}`).join(', ') || '—');
  if (typeof v === 'object') return esc(JSON.stringify(v));
  return esc(v);
}

export async function openRecord(id) {
  const t = S().txns.find((x) => x.id === id);
  if (!t) { toast('Record not found'); return; }
  const d = E.describeTxn(S(), t);
  const fields = Object.entries(t).filter(([k, v]) => !HIDE.has(k) && v !== null && v !== undefined && v !== '');
  const custom = Object.entries(t.custom || {}).filter(([, v]) => v != null && v !== '').map(([k, v]) => [C().customFields.find((f) => f.id === k)?.label || k, v]);
  const avail = E.personalAvailable(S(), t);
  const used = avail ? E.allocatedFrom(S(), t.id) : 0;
  const el = openSheet(`
    <p class="lead"><b>${esc(d.title)}</b><br><span class="muted">${esc(E.KINDS[t.kind])} · ${esc(d.section)}</span></p>
    ${t.voided ? `<p class="note warn">This record was reversed${t.voidReason ? `: ${esc(t.voidReason)}` : ''}. It is excluded from every calculation but kept for your records.</p>` : ''}
    ${t.kind === 'allocation' ? `<table class="mini"><tbody>${t.lines.map((l) => `<tr><td>${esc(C().budget.categories.find((c) => c.id === l.categoryId)?.name || l.categoryId)}${l.surplus ? ' <em class="tag">surplus rule</em>' : ''}</td><td class="num">${money(l.amount)}</td></tr>`).join('')}</tbody></table>` : ''}
    <dl class="kv">${fields.map(([k, v]) => `<dt>${esc(label(k))}</dt><dd>${fmtVal(k, v)}</dd>`).join('')}${custom.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    ${avail ? `<p class="note">Personal money available from this payment: <b>${money(avail)}</b> · allocated to the budget: ${money(used)} · unallocated: ${money(avail - used)}</p>` : ''}
    ${['expense', 'biz_expense', 'income', 'biz_income', 'tax_payment', 'transfer'].includes(t.kind) ? `<h3>Evidence</h3><div class="evidence">${(t.attachments || []).map((a) => `<div class="ev" data-att="${esc(a.id)}"><div class="ev-prev" data-prev="${esc(a.id)}">…</div><div><b>${esc(a.name)}</b><small>Uploaded ${esc(E.fmtDate(a.uploadedAt.slice(0, 10)))} · ${Math.round(a.size / 1024)} KB</small><div class="row-btns left"><button class="btn sm" data-view="${esc(a.id)}">Open</button><button class="btn sm" data-unlink="${esc(a.id)}">Remove</button></div></div></div>`).join('') || `<p class="muted">${t.kind === 'biz_expense' ? 'No supporting evidence yet — this expense is flagged.' : 'No documents attached.'}</p>`}
      <label class="btn sm file-btn">Add evidence<input type="file" accept="image/*,application/pdf" multiple data-addfile hidden></label></div>` : ''}
    <p class="muted small">Edit changes the record and keeps the old values below. Reverse takes it out of every total but keeps it. Delete removes it for good.</p>
    <h3>Audit trail</h3>
    <ol class="audit">${(t.history || []).slice().reverse().map((h) => `<li><b>${esc(h.action)}</b> ${esc(new Date(h.at).toLocaleString('en-GB'))}${h.note ? ` — ${esc(h.note)}` : ''}${h.before && Object.keys(h.before).length ? `<small>Previous values: ${Object.entries(h.before).map(([k, v]) => `${esc(label(k))} ${fmtVal(k, v)}`).join('; ')}</small>` : ''}</li>`).join('')}</ol>
    <div class="row-btns wrap">
      ${t.voided ? '<button class="btn" data-restore>Restore</button>' : '<button class="btn primary" data-edit>Edit</button>'}
      ${avail && !t.voided && used < avail ? '<button class="btn" data-fund>Allocate to budget</button>' : ''}
      ${!t.voided ? '<button class="btn" data-reverse>Reverse (keep on record)</button>' : ''}
      <button class="btn danger ghost" data-delete>Delete permanently</button>
    </div>`, { title: 'Record' });

  for (const a of t.attachments || []) {
    store.getFile(a.id).then((f) => {
      const box = el.querySelector(`[data-prev="${CSS.escape(a.id)}"]`);
      if (!box) return;
      if (!f) { box.textContent = 'Missing'; return; }
      if (f.type.startsWith('image/')) { const u = URL.createObjectURL(f.blob); box.innerHTML = `<img alt="Preview of ${esc(a.name)}" src="${u}">`; } else box.textContent = 'PDF';
    });
  }
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.view) { const f = await store.getFile(b.dataset.view); if (f) window.open(URL.createObjectURL(f.blob), '_blank'); }
    if (b.dataset.unlink) { if (await confirmDialog('Remove this document from the record?', { detail: 'The change is kept in the audit trail and the file stays in your backups.' })) { await removeAttachment(t.id, b.dataset.unlink); closeSheet(el); openRecord(t.id); } }
    if (b.hasAttribute('data-edit')) { closeSheet(el); if (t.kind === 'budget_move') openMove({ existing: t }); else if (t.kind === 'allocation') openAllocation({ existing: t }); else if (['opening', 'opening_tax', 'opening_business'].includes(t.kind)) app.openOpening?.(t); else openForm(formTypeOf(t), { existing: t }); }
    if (b.hasAttribute('data-fund')) { closeSheet(el); openAllocation({ sourceId: t.id }); }
    if (b.hasAttribute('data-reverse')) {
      const reason = await promptDialog('Reverse this record?', { label: 'Reason (kept in the audit trail)', ok: 'Reverse' });
      if (reason) { await reverseTxn(t.id, reason); closeSheet(el); }
    }
    if (b.hasAttribute('data-restore')) { await restoreTxn(t.id); closeSheet(el); }
    if (b.hasAttribute('data-delete')) {
      if (await confirmDialog('Delete this record permanently?', { danger: true, ok: 'Delete permanently', detail: 'This cannot be undone. Its evidence files and any budget funding from it are deleted too. Reversing keeps a record instead.' })) { await deleteTxnPermanently(t.id); closeSheet(el); }
    }
  });
  el.addEventListener('change', async (e) => {
    if (e.target.matches('[data-addfile]') && e.target.files.length) { await attachFiles(t.id, [...e.target.files]); closeSheet(el); openRecord(t.id); }
  });
}
