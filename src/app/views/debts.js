// Debts: add what you owe, record repayments, card spending, interest and statement balances; edit or remove debts.
import { app, S, C, E, today, addTxn, updateTxn, setConfig, deleteTxnPermanently } from '../core.js';
import { esc, money, date, stat, progress, empty, confirmDialog, toast } from '../ui.js';
import { card, pageHead } from './common.js';
import { txnList } from './record.js';
import { formSheet, slug } from './settings.js';

const debtAccounts = (all = false) => C().accounts.filter((a) => E.isDebt(a) && (all || !a.archived));
const recordsFor = (id) => S().txns.filter((t) => [t.accountId, t.fromAccountId, t.toAccountId].includes(id));
const linkedCat = (id) => C().budget.categories.find((c) => c.linkAccountId === id);

export function debts() {
  const t = today();
  const d = E.debtSummary(S(), t);
  const archived = debtAccounts(true).filter((a) => a.archived);
  const btn = (act, label, id, cls = '') => `<button class="btn sm ${cls}" data-act="${act}" data-id="${esc(id)}">${esc(label)}</button>`;
  const debtCard = (x) => {
    const a = x.account;
    const cat = linkedCat(a.id);
    return `<section class="card debt"><header><h2>${esc(a.name)}</h2><span class="muted small">${esc(E.DEBT_TYPES[a.debtType] || 'Debt')}${a.lender ? ' · ' + esc(a.lender) : ''}</span></header>
      <div class="stats">${stat('Owed now', money(x.owed), { cls: x.owed ? 'key' : '' })}${x.limit ? stat('Credit limit', money(x.limit), { sub: `${x.utilisation}% used` }) : ''}${stat('Interest rate', x.rate != null ? `${x.rate}% APR` : 'Not set')}
        ${stat('Monthly payment', x.payment ? money(x.payment) : 'Not set', { sub: x.paymentDay ? `Due on day ${x.paymentDay}` : '' })}
        ${stat('Paid off by', x.owed === 0 ? 'Paid off' : x.payoffMonth ? esc(E.monthLabel(x.payoffMonth)) : x.payment ? 'Never at this payment' : 'Set a payment', { tag: x.owed && x.payoffMonth ? 'Estimate' : '', sub: x.owed && x.interestToPayoff != null ? `About ${money(x.interestToPayoff)} more interest` : '' })}
        ${stat('This month', money(x.thisMonth.repaid), { sub: `repaid · ${money(x.thisMonth.borrowed)} new spending · ${money(x.thisMonth.interest)} interest` })}</div>
      ${x.lastEntered ? `<p class="muted small">Balance you entered: <b>${money(x.lastEntered.owed)}</b> on ${esc(E.fmtDate(x.lastEntered.date))}${x.changeSinceEntered ? ` · since then ${x.changeSinceEntered < 0 ? '−' : '+'}${money(Math.abs(x.changeSinceEntered))}` : ' · nothing recorded since'}</p>` : ''}
      ${x.limit ? progress(x.owed, x.limit, { cls: 'spend', over: x.owed > x.limit }) : ''}
      ${x.inCredit ? `<p class="note">This account is ${money(x.inCredit)} in credit.</p>` : ''}
      ${x.flags.map((f) => `<p class="note warn">${esc(f)}</p>`).join('')}
      ${cat ? `<p class="muted small">Repayments count against the budget line “${esc(cat.name)}”.</p>` : ''}
      <div class="row-btns left wrap">${btn('debt-pay', 'Record repayment', a.id, 'primary')}${btn('debt-spend', 'Add spending', a.id)}${btn('debt-charge', 'Interest / charge', a.id)}${btn('debt-balance', 'Update balance', a.id)}${btn('debt-edit', 'Edit or delete', a.id)}</div>
      <details><summary>History (${recordsFor(a.id).length} records)</summary>${txnList(recordsFor(a.id), { limit: 50 })}</details></section>`;
  };
  return pageHead('Debts', '<button class="btn primary" data-act="debt-add">+ Add a debt</button>', 'Credit cards, loans, overdrafts, buy now pay later, car finance, money owed to family. What you owe reduces your net worth.') +
    (d.debts.length ? `<div class="stats">${stat('Total owed', money(d.totalOwed), { cls: 'key' })}${stat('Monthly payments', money(d.monthlyPayments))}${stat('Interest per month', money(d.monthlyInterest), { tag: 'Estimate' })}
      ${stat('Repaid this month', money(d.repaidThisMonth))}${stat('New spending on credit', money(d.borrowedThisMonth), { sub: 'This month' })}
      ${stat('Debt-free', d.totalOwed === 0 ? 'Now' : d.debtFreeMonth ? esc(E.monthLabel(d.debtFreeMonth)) : d.neverClears ? 'Not at current payments' : 'Add payments to estimate', { tag: d.debtFreeMonth ? 'Estimate' : '' })}
      ${d.utilisation != null ? stat('Credit used', `${d.utilisation}%`, { sub: 'Of your total credit limits' }) : ''}</div>` : '') +
    (d.debts.length ? d.debts.map(debtCard).join('') : card('No debts entered', `<p>Add each debt with what you owe today. You can then record repayments, card spending and interest, and update the balance from your statements.</p><button class="btn primary" data-act="debt-add">+ Add a debt</button>`)) +
    card('How debt records are counted', `<ul class="plain">
      <li><b>Repayment</b> — money moved from your bank to the debt. Not spending, so it isn't counted twice.</li>
      <li><b>Spending on a credit card</b> — counted as personal spending once, when you buy, against the right budget line.</li>
      <li><b>Interest and charges</b> — personal spending in “Debt interest and charges”. They increase what you owe.</li>
      <li><b>Update balance</b> — sets the amount owed to match your statement or app, if they've drifted apart.</li>
      <li><b>Starting balance</b> — what you owed on the date you added the debt. Records dated before then still count as spending, but don't change the amount owed, because the starting balance already includes them.</li>
      <li>Tap any record to <b>edit, reverse or delete</b> it. Use “Edit or delete” on a debt to change its details or remove it.</li></ul>`) +
    (archived.length ? card('Paid off / archived', `<ul class="acc">${archived.map((a) => `<li><span><b>${esc(a.name)}</b><small>${esc(E.DEBT_TYPES[a.debtType] || 'Debt')} · ${recordsFor(a.id).length} records kept</small></span>${btn('debt-edit', 'View / restore', a.id)}</li>`).join('')}</ul>`) : '');
}

const debtFields = (isNew) => [
  { name: 'name', label: 'Name', required: true, hint: 'e.g. Barclaycard, Car loan, Klarna, Owed to Dad' },
  { name: 'debtType', label: 'Type of debt', type: 'select', options: Object.entries(E.DEBT_TYPES) },
  { name: 'lender', label: 'Lender or person owed' },
  { name: 'owed', label: isNew ? 'Amount owed now' : 'Starting amount owed', type: 'money', required: true, hint: isNew ? 'Enter 0 for a card you have but don’t owe anything on.' : 'Only change this to correct the starting figure. For a newer statement balance, use “Update balance” instead.' },
  { name: 'asOf', label: isNew ? 'Owed as at' : 'Starting balance date', type: 'date', required: true },
  { name: 'rate', label: 'Interest rate (APR %)', type: 'pct' },
  { name: 'payment', label: 'Monthly payment (or minimum)', type: 'money' },
  { name: 'paymentDay', label: 'Payment due on day of month', type: 'number', step: '1' },
  { name: 'limit', label: 'Credit limit', type: 'money' },
  { name: 'endDate', label: 'Agreement ends', type: 'date' },
  ...(isNew ? [{ name: 'addBudget', label: 'Add a monthly budget line for the repayments', type: 'checkbox', hint: 'Adds the monthly payment to your budget total. Leave off if your budget already covers it.' }] : []),
  { name: 'notes', label: 'Notes', type: 'textarea' },
  ...(!isNew ? [{ name: 'archived', label: 'Archived (paid off or closed: hidden, history kept)', type: 'checkbox' }] : []),
];

function checkDebt(v) {
  if (v.owed < 0) return 'Enter the amount owed as a positive number.';
  if (v.paymentDay != null && !(Number.isInteger(v.paymentDay) && v.paymentDay >= 1 && v.paymentDay <= 31)) return 'Payment day must be a whole number from 1 to 31.';
  if (v.rate != null && (v.rate < 0 || v.rate > 100)) return 'Interest rate must be between 0 and 100%.';
  if (!E.isDate(v.asOf)) return 'Choose a valid date.';
  return null;
}
const acctFrom = (v) => ({ name: v.name, debtType: v.debtType, lender: v.lender || '', rate: v.rate ?? null, payment: v.payment ?? null, paymentDay: v.paymentDay ?? null, limit: v.limit ?? null, endDate: v.endDate || null, notes: v.notes || '' });

export function addDebt() {
  const od = today();
  formSheet('Add a debt', debtFields(true), { debtType: 'credit_card', asOf: od }, async (v) => {
    const err = checkDebt(v); if (err) return err;
    const id = slug(v.name);
    const m = E.monthOf(today());
    await setConfig((c) => {
      c.accounts.push({ id, type: 'debt', owner: 'personal', archived: false, emergency: false, ...acctFrom(v) });
      if (v.addBudget && v.payment) {
        if (!c.budget.groups.some((g) => g.id === 'g_debt')) c.budget.groups.push({ id: 'g_debt', name: 'Debt repayments' });
        c.budget.categories.push({ id: slug(v.name + ' repay'), name: `${v.name} repayment`, description: '', groupId: 'g_debt', kind: 'commitment', tier: 'essential', targetHistory: [{ from: m, amount: v.payment, included: true }], targetDate: null, recurring: true, carryForward: false, notes: '', createdFrom: m, archivedFrom: null, linkAccountId: id });
      }
    }, `Added debt "${v.name}"${v.addBudget && v.payment ? ' with a budget line' : ''}`);
    const r = await addTxn({ kind: 'opening', date: v.asOf, accountId: id, amount: -(v.owed || 0), notes: 'Starting balance owed' }, { silent: true });
    if (r.errors) return r.errors[0];
    toast('Debt added', 'ok');
    return null;
  });
}

export function editDebt(id) {
  const a = C().accounts.find((x) => x.id === id);
  if (!a) return;
  const opening = S().txns.find((t) => t.kind === 'opening' && t.accountId === id && !t.voided);
  const others = recordsFor(id).filter((t) => t !== opening);
  const cat = linkedCat(id);
  formSheet(`Edit ${a.name}`, debtFields(false), { ...a, owed: opening ? -opening.amount : 0, asOf: opening?.date || S().meta.openingDate || today() }, async (v) => {
    const err = checkDebt(v); if (err) return err;
    await setConfig((c) => { Object.assign(c.accounts.find((x) => x.id === id), acctFrom(v), { archived: !!v.archived }); }, `Edited debt "${v.name}"${v.archived && !a.archived ? ' (archived)' : ''}`);
    if (opening && (opening.amount !== -(v.owed || 0) || opening.date !== v.asOf)) await updateTxn(opening.id, { amount: -(v.owed || 0), date: v.asOf }, 'Starting balance corrected');
    if (!opening && v.owed) await addTxn({ kind: 'opening', date: v.asOf, accountId: id, amount: -v.owed, notes: 'Starting balance owed' }, { silent: true });
    return null;
  }, {
    danger: others.length
      ? { label: a.archived ? 'Keep archived' : 'Archive', run: async () => { if (a.archived) return true; if (!(await confirmDialog(`Archive ${a.name}?`, { detail: `It has ${others.length} records, so it can't be deleted without losing history. Archiving hides it from forms and totals going forward and keeps every record.` }))) return false; await setConfig((c) => { c.accounts.find((x) => x.id === id).archived = true; const k = c.budget.categories.find((x) => x.linkAccountId === id); if (k && !k.archivedFrom) k.archivedFrom = E.monthOf(today()); }, `Archived debt "${a.name}"`); return true; } }
      : { label: 'Delete debt', run: async () => {
        if (!(await confirmDialog(`Delete ${a.name} permanently?`, { danger: true, ok: 'Delete', detail: `It has no repayments or spending recorded, so its starting balance${cat ? ' and its budget line' : ''} will be removed too. This can't be undone.` }))) return false;
        if (opening) await deleteTxnPermanently(opening.id);
        await setConfig((c) => { c.accounts = c.accounts.filter((x) => x.id !== id); const used = S().txns.some((t) => t.budgetCategoryId === cat?.id || (t.lines || []).some((l) => l.categoryId === cat?.id)); if (cat) { if (used) c.budget.categories.find((x) => x.id === cat.id).archivedFrom = E.monthOf(today()); else c.budget.categories = c.budget.categories.filter((x) => x.id !== cat.id); } }, `Deleted debt "${a.name}"`);
        return true;
      } },
  });
}
