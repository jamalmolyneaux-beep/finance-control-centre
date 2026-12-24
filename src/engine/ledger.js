// The ledger: one list of records. Every figure in the app is derived from it,
// so editing or backdating a record recalculates everything that depends on it.
import { uid, isDate, sum, clone } from './util.js';
import { validateBudgetMove } from './budget.js';

export const live = (state) => state.txns.filter((t) => !t.voided);
export const effDate = (t) => t.payDate || t.date;

export const getAccount = (state, id) => state.config.accounts.find((a) => a.id === id);
export const getBiz = (state, id) => state.config.businesses.find((b) => b.id === id);
export const getCategory = (state, id) => state.config.budget.categories.find((c) => c.id === id);
export const isPersonalAccount = (a) => a && a.owner === 'personal';
export const isBusinessAccount = (a) => a && a.owner !== 'personal';

// ---------- record lifecycle with audit trail ----------
const AUDIT_LIMIT = 50;

export function createTxn(data, now = new Date().toISOString()) {
  const t = clone(data);
  t.id = t.id || uid(t.kind || 'tx');
  t.createdAt = now;
  t.updatedAt = now;
  t.voided = false;
  t.attachments = t.attachments || [];
  t.history = [{ at: now, action: 'created' }];
  return t;
}

export function editTxn(t, patch, now = new Date().toISOString(), note = '') {
  const before = {};
  for (const k of Object.keys(patch)) {
    if (JSON.stringify(t[k]) !== JSON.stringify(patch[k])) before[k] = t[k] === undefined ? null : clone(t[k]);
  }
  if (!Object.keys(before).length && !note) return t;
  const n = { ...clone(t), ...clone(patch), updatedAt: now };
  n.history = [...(t.history || []), { at: now, action: 'edited', note, before }].slice(-AUDIT_LIMIT);
  return n;
}

export function voidTxn(t, now = new Date().toISOString(), reason = '') {
  return { ...clone(t), voided: true, voidReason: reason, updatedAt: now, history: [...(t.history || []), { at: now, action: 'reversed', note: reason }].slice(-AUDIT_LIMIT) };
}
export function unvoidTxn(t, now = new Date().toISOString()) {
  return { ...clone(t), voided: false, voidReason: '', updatedAt: now, history: [...(t.history || []), { at: now, action: 'restored' }].slice(-AUDIT_LIMIT) };
}

// ---------- validation ----------
export function validateTxn(state, t) {
  const e = [];
  const needAmount = !['opening_tax', 'opening_business', 'allocation', 'tax_confirmation', 'budget_move'].includes(t.kind);
  if (!isDate(t.date)) e.push('A valid date is required.');
  if (t.payDate && !isDate(t.payDate)) e.push('Payment date is not a valid date.');
  if (needAmount) {
    if (!Number.isInteger(t.amount)) e.push('Amount must be a valid money value.');
    else if (t.amount < 0 && !(t.kind === 'biz_income' && t.workType === 'live_realised') && t.kind !== 'opening' && !(t.kind === 'valuation' && getAccount(state, t.accountId)?.type === 'debt')) e.push('Amount cannot be negative.');
  }
  const acc = (id, label) => { if (!id || !getAccount(state, id)) e.push(`${label} is required.`); };
  switch (t.kind) {
    case 'opening': acc(t.accountId, 'Account'); break;
    case 'income':
      acc(t.accountId, 'Receiving account');
      if (!t.classification) e.push('Classification is required.');
      if (t.personalAvailable != null && t.personalAvailable > t.amount) e.push('Personal amount cannot exceed the payment.');
      break;
    case 'biz_income':
      if (!getBiz(state, t.businessId)) e.push('Business is required.');
      acc(t.accountId, 'Receiving account');
      if ((t.costSetAside || 0) + (t.taxSetAside || 0) > Math.max(0, t.amount)) e.push('Set-asides cannot exceed the amount received.');
      if ((t.vanRental || 0) < 0 || (t.fees || 0) < 0) e.push('Deductions cannot be negative.');
      break;
    case 'expense': acc(t.accountId, 'Payment account'); break;
    case 'biz_expense':
      if (!getBiz(state, t.businessId)) e.push('Business is required.');
      acc(t.accountId, 'Payment account');
      if (t.taxTreatment === 'mixed' && !(t.businessPct >= 0 && t.businessPct <= 100)) e.push('Business-use percentage must be 0–100.');
      break;
    case 'transfer':
      acc(t.fromAccountId, 'From account'); acc(t.toAccountId, 'To account');
      if (t.fromAccountId && t.fromAccountId === t.toAccountId) e.push('Choose two different accounts.');
      break;
    case 'valuation': case 'interest': acc(t.accountId, 'Account'); break;
    case 'allocation': e.push(...validateAllocation(state, t)); break;
    case 'budget_move': e.push(...validateBudgetMove(state, t)); break;
    default: break;
  }
  return e;
}

// ---------- personal money made available by an income record ----------
// Business income can arrive after deductions: platform fees, or the weekly van rental Lime takes before paying.
// amount = what reached the account; gross = what was earned (the business revenue).
export const deductedOf = (t) => (t.fees || 0) + (t.vanRental || 0);
export const grossOf = (t) => t.amount + deductedOf(t);

export function personalAvailable(state, t) {
  if (!t || t.voided) return 0;
  if (t.kind === 'income') {
    if (['transfer', 'review'].includes(t.classification)) return 0;
    if (t.personalAvailable != null) return Math.max(0, Math.min(t.personalAvailable, t.amount));
    return Math.max(0, t.amount - (t.taxSetAside || 0));
  }
  if (t.kind === 'biz_income') {
    const biz = getBiz(state, t.businessId);
    const release = t.releaseToPersonal ?? biz?.releaseToPersonal ?? false;
    if (!release || t.amount <= 0) return 0;
    if (t.personalAvailable != null) return Math.max(0, Math.min(t.personalAvailable, t.amount));
    return Math.max(0, t.amount - (t.costSetAside || 0) - (t.taxSetAside || 0));
  }
  return 0;
}

export function allocatedFrom(state, sourceId, excludeId = null) {
  return sum(live(state).filter((a) => a.kind === 'allocation' && a.sourceId === sourceId && a.id !== excludeId), (a) => sum(a.lines, (l) => l.amount));
}

export function incomePools(state) {
  return live(state)
    .filter((t) => t.kind === 'income' || t.kind === 'biz_income')
    .map((t) => {
      const available = personalAvailable(state, t);
      const used = allocatedFrom(state, t.id);
      return { txn: t, available, allocated: used, remaining: available - used };
    })
    .filter((p) => p.available > 0);
}

export function validateAllocation(state, a) {
  const e = [];
  if (!/^\d{4}-\d{2}$/.test(a.month || '')) e.push('Budget month is required.');
  if (!Array.isArray(a.lines) || !a.lines.length) e.push('Allocate to at least one category.');
  else {
    for (const l of a.lines) {
      if (!Number.isInteger(l.amount) || l.amount <= 0) e.push('Each allocation must be a positive amount.');
      if (!getCategory(state, l.categoryId)) e.push('Unknown budget category.');
    }
  }
  if (a.sourceId) {
    const src = state.txns.find((t) => t.id === a.sourceId);
    if (!src || src.voided) e.push('The income being allocated no longer exists.');
    else {
      const avail = personalAvailable(state, src);
      const used = allocatedFrom(state, a.sourceId, a.id);
      const total = sum(a.lines || [], (l) => l.amount);
      if (used + total > avail) e.push(`This would allocate more than is available from that income (£${((avail - used) / 100).toFixed(2)} left).`);
    }
  }
  return e;
}

// ---------- account balances ----------
function effects(t) {
  switch (t.kind) {
    case 'opening': case 'income': case 'biz_income': case 'interest': return [[t.accountId, t.amount]];
    case 'expense': case 'biz_expense': return [[t.accountId, -t.amount]];
    case 'transfer': return [[t.fromAccountId, -t.amount], [t.toAccountId, t.amount]];
    case 'tax_payment': return t.accountId ? [[t.accountId, -t.amount]] : [];
    default: return [];
  }
}

export function ordered(state) {
  return live(state).slice().sort((a, b) => {
    const da = effDate(a), db = effDate(b);
    if (da !== db) return da < db ? -1 : 1;
    // Same day: opening balances first, then in the order you entered them. So a balance update
    // followed by a repayment shows the repayment, and a deposit followed by a valuation is included in it.
    const oa = a.kind === 'opening' ? 0 : 1, ob = b.kind === 'opening' ? 0 : 1;
    if (oa !== ob) return oa - ob;
    return (a.createdAt || '') < (b.createdAt || '') ? -1 : (a.createdAt || '') > (b.createdAt || '') ? 1 : 0;
  });
}

// Returns { [accountId]: { balance, gains } } as at a date (inclusive).
// An opening balance is a checkpoint: it already includes everything before its date.
// Records dated earlier still count for spending, budget, profit and tax, but do not move that account's balance.
export function openingDates(state) {
  const d = {};
  for (const t of live(state)) if (t.kind === 'opening' && t.accountId && (!d[t.accountId] || t.date < d[t.accountId])) d[t.accountId] = t.date;
  return d;
}

export function balances(state, asOf = '9999-12-31') {
  const out = {};
  const od = openingDates(state);
  const before = (id, t) => od[id] && effDate(t) < od[id];
  for (const a of state.config.accounts) out[a.id] = { balance: 0, gains: 0 };
  for (const t of ordered(state)) {
    if (effDate(t) > asOf) break;
    if (t.kind === 'valuation') {
      if (before(t.accountId, t)) continue;
      const b = out[t.accountId] || (out[t.accountId] = { balance: 0, gains: 0 });
      b.gains += t.amount - b.balance;
      b.balance = t.amount;
      continue;
    }
    for (const [id, d] of effects(t)) {
      if (!id || (t.kind !== 'opening' && before(id, t))) continue;
      (out[id] || (out[id] = { balance: 0, gains: 0 })).balance += d;
    }
  }
  return out;
}

export function accountBalance(state, id, asOf) { return balances(state, asOf)[id]?.balance || 0; }

// Tax set aside on income paid into personal accounts but not yet moved into a
// tax reserve account (tax year to date). Kept out of "genuinely available" cash.
// Set-asides on income paid into a business account are not in personal cash at all.
export function unmovedTaxSetAside(state, from, to) {
  const inRange = (t) => effDate(t) >= from && effDate(t) <= to;
  const personal = (id) => getAccount(state, id)?.owner === 'personal';
  const resIds = new Set(state.config.accounts.filter((a) => a.type === 'tax_reserve').map((a) => a.id));
  const setAside = sum(live(state).filter((t) => (t.kind === 'income' || t.kind === 'biz_income') && inRange(t) && personal(t.accountId) && !resIds.has(t.accountId)), (t) => t.taxSetAside || 0);
  const moved = sum(live(state).filter((t) => t.kind === 'transfer' && inRange(t) && resIds.has(t.toAccountId) && personal(t.fromAccountId) && !resIds.has(t.fromAccountId)), (t) => t.amount);
  return Math.max(0, setAside - moved);
}

// Personal position (never includes business cash or ATM capital).
export function personalPosition(state, asOf, taxYearStart = null) {
  const bal = balances(state, asOf);
  const acc = state.config.accounts;
  const tot = (pred) => sum(acc.filter(pred), (a) => bal[a.id]?.balance || 0);
  const cash = tot((a) => a.owner === 'personal' && (a.type === 'current' || a.type === 'cash'));
  const savings = tot((a) => a.owner === 'personal' && a.type === 'savings');
  const emergency = tot((a) => a.owner === 'personal' && a.type === 'savings' && a.emergency);
  const investments = tot((a) => a.owner === 'personal' && a.type === 'investment');
  const taxReserve = tot((a) => a.type === 'tax_reserve');
  const debts = tot((a) => a.owner === 'personal' && a.type === 'debt'); // negative when owed
  const earmarkedTax = taxYearStart ? unmovedTaxSetAside(state, taxYearStart, asOf) : 0;
  const business = {};
  for (const b of state.config.businesses) business[b.id] = tot((a) => a.owner === b.id);
  return {
    cash, availableCash: cash - earmarkedTax, earmarkedTax, savings, emergency, investments, taxReserve, debts,
    netWorth: cash + savings + investments + taxReserve + debts,
    business, businessTotal: sum(Object.values(business)),
  };
}
