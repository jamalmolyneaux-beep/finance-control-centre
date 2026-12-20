// One list of every record, with a single rule for money in / money out / neither.
import { sum } from './util.js';
import { effDate, getAccount } from './ledger.js';
import { describeTxn } from './search.js';

// in: money you received; out: money you paid; neutral: moves between your own accounts,
// opening balances, valuations, budget moves and other bookkeeping that is neither.
export function txnDirection(t) {
  switch (t.kind) {
    case 'income': return t.classification === 'transfer' ? 'neutral' : 'in';
    case 'biz_income': return t.amount < 0 ? 'out' : 'in';
    case 'interest': return 'in';
    case 'expense': case 'biz_expense': case 'tax_payment': return 'out';
    default: return 'neutral';
  }
}

export function txnAmount(t) {
  if (t.kind === 'allocation') return sum(t.lines || [], (l) => l.amount);
  return t.amount ?? null;
}

export const TX_TYPES = {
  all: 'All', in: 'Money in', out: 'Money out', transfers: 'Transfers', personal: 'Personal', business: 'Business', debts: 'Debts', budget: 'Budget moves', opening: 'Opening balances',
};

export function filterTransactions(state, { from = null, to = null, type = 'all', accountId = '', businessId = '', q = '', includeReversed = false } = {}) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const isDebtAcc = (id) => getAccount(state, id)?.type === 'debt';
  const touches = (t, id) => [t.accountId, t.fromAccountId, t.toAccountId].includes(id);
  const list = state.txns.filter((t) => {
    if (t.voided && !includeReversed) return false;
    const d = effDate(t) || t.date;
    if (from && d < from) return false;
    if (to && d > to) return false;
    if (accountId && !touches(t, accountId)) return false;
    if (businessId && t.businessId !== businessId) return false;
    switch (type) {
      case 'in': if (txnDirection(t) !== 'in') return false; break;
      case 'out': if (txnDirection(t) !== 'out') return false; break;
      case 'transfers': if (t.kind !== 'transfer' && !(t.kind === 'income' && t.classification === 'transfer')) return false; break;
      case 'personal': if (t.businessId || t.kind.startsWith('opening') || t.kind === 'allocation' || t.kind === 'budget_move' || t.kind === 'tax_confirmation') return false; break;
      case 'business': if (!t.businessId) return false; break;
      case 'debts': if (![t.accountId, t.fromAccountId, t.toAccountId].some(isDebtAcc)) return false; break;
      case 'budget': if (t.kind !== 'budget_move' && t.kind !== 'allocation') return false; break;
      case 'opening': if (!t.kind.startsWith('opening')) return false; break;
      default: break;
    }
    if (words.length) {
      const dsc = describeTxn(state, t);
      const amt = txnAmount(t);
      const hay = [dsc.title, dsc.sub, t.merchant, t.supplier, t.description, t.notes, t.payPeriod, ...(t.attachments || []).map((a) => a.name), amt != null ? (Math.abs(amt) / 100).toFixed(2) : ''].filter(Boolean).join(' ').toLowerCase();
      if (!words.every((w) => hay.includes(w.replace(/^£/, '')))) return false;
    }
    return true;
  });
  return list.sort((a, b) => {
    const da = effDate(a) || a.date, db = effDate(b) || b.date;
    if (da !== db) return da < db ? 1 : -1;
    return (b.createdAt || '') > (a.createdAt || '') ? 1 : -1;
  });
}

export function transactionTotals(list) {
  const live = list.filter((t) => !t.voided);
  const moneyIn = sum(live.filter((t) => txnDirection(t) === 'in'), (t) => Math.abs(t.amount));
  const moneyOut = sum(live.filter((t) => txnDirection(t) === 'out'), (t) => Math.abs(t.amount));
  return { moneyIn, moneyOut, net: moneyIn - moneyOut, count: list.length, neutral: live.filter((t) => txnDirection(t) === 'neutral').length };
}
