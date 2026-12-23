// Personal debts: what is owed, repayments, new borrowing, interest, payoff estimates.
// A debt is a personal account of type "debt" whose balance is negative when money is owed.
//   repayment        = transfer from a personal account into the debt account (not spending)
//   card spending    = personal expense paid from the debt account (spending, counted once, when made)
//   interest/charges = personal expense from the debt account in the "Interest and charges" category
//   balance update   = valuation on the debt account (sets the amount owed, e.g. from a statement)
import { sum, monthOf, addMonths, monthEnd, fmtMoney } from './util.js';

const ordinal = (n) => n + ([11, 12, 13].includes(n % 100) ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
import { live, effDate, balances, getAccount, ordered } from './ledger.js';

export const DEBT_TYPES = {
  credit_card: 'Credit card', loan: 'Personal loan', overdraft: 'Overdraft', bnpl: 'Buy now, pay later',
  car_finance: 'Car finance', student_loan: 'Student loan', family: 'Owed to family or friends', other: 'Other debt',
};
export const INTEREST_CATEGORY = 'debt_interest';

export const isDebt = (a) => a && a.owner === 'personal' && a.type === 'debt';

// Months to clear a balance B with payment P at monthly rate r. null = never clears.
export function payoffMonths(B, P, aprPct) {
  if (B <= 0) return 0;
  if (!P || P <= 0) return null;
  const r = (aprPct || 0) / 100 / 12;
  if (r === 0) return B / P;
  if (P <= B * r) return null;
  return -Math.log(1 - (r * B) / P) / Math.log(1 + r);
}

export function debtActivity(state, accountId, from, to) {
  const L = live(state).filter((t) => effDate(t) >= from && effDate(t) <= to);
  const isPersonalSource = (id) => getAccount(state, id)?.owner === 'personal' && getAccount(state, id)?.type !== 'debt';
  const repaid = sum(L.filter((t) => t.kind === 'transfer' && t.toAccountId === accountId), (t) => t.amount);
  const spent = L.filter((t) => t.kind === 'expense' && t.accountId === accountId);
  const interest = sum(spent.filter((t) => t.categoryId === INTEREST_CATEGORY), (t) => t.amount);
  const borrowed = sum(spent.filter((t) => t.categoryId !== INTEREST_CATEGORY), (t) => t.amount)
    + sum(L.filter((t) => t.kind === 'transfer' && t.fromAccountId === accountId), (t) => t.amount)
    + sum(L.filter((t) => (t.kind === 'biz_expense' || t.kind === 'tax_payment') && t.accountId === accountId), (t) => t.amount);
  const refunds = sum(L.filter((t) => (t.kind === 'income' || t.kind === 'biz_income') && t.accountId === accountId), (t) => t.amount);
  return { repaid, repaidFromOwnMoney: sum(L.filter((t) => t.kind === 'transfer' && t.toAccountId === accountId && isPersonalSource(t.fromAccountId)), (t) => t.amount), borrowed, interest, refunds };
}

// The balance you last entered for a debt (starting balance or "Update balance") and what has changed since.
// Records are taken in date order; on the same day, in the order you entered them.
export function lastBalanceEntry(state, accountId, asOf) {
  let anchor = null;
  for (const t of ordered(state)) {
    if (effDate(t) > asOf) break;
    if ((t.kind === 'opening' || t.kind === 'valuation') && t.accountId === accountId) anchor = t;
  }
  return anchor ? { owed: Math.max(0, -anchor.amount), date: effDate(anchor), id: anchor.id, createdAt: anchor.createdAt } : null;
}

export function debtSummary(state, asOf, { includeArchived = false } = {}) {
  const bal = balances(state, asOf);
  const m = monthOf(asOf);
  const day = +asOf.slice(8, 10);
  const debts = state.config.accounts.filter((a) => isDebt(a) && (includeArchived || !a.archived)).map((a) => {
    const b = bal[a.id]?.balance || 0;
    const owed = Math.max(0, -b);
    const inCredit = Math.max(0, b);
    const month = debtActivity(state, a.id, m + '-01', monthEnd(m));
    const last = lastBalanceEntry(state, a.id, asOf);
    const payment = a.payment || 0;
    const n = payoffMonths(owed, payment, a.rate);
    const monthlyInterest = Math.round((owed * (a.rate || 0)) / 100 / 12);
    const flags = [];
    if (owed > 0 && payment > 0 && n === null) flags.push('Your monthly payment does not cover the interest, so the balance will not go down.');
    if (owed > 0 && a.paymentDay && day > a.paymentDay && month.repaid < payment) flags.push(`No payment of ${fmtMoney(payment)} recorded yet this month (due on the ${ordinal(a.paymentDay)}).`);
    if (a.limit && owed > a.limit) flags.push('Balance is over the credit limit.');
    return {
      account: a, owed, inCredit, limit: a.limit || null, utilisation: a.limit ? Math.round((owed / a.limit) * 1000) / 10 : null,
      rate: a.rate ?? null, payment, paymentDay: a.paymentDay || null, monthlyInterest,
      payoffMonths: n === null ? null : Math.ceil(n), payoffMonth: n === null || owed === 0 ? null : addMonths(m, Math.ceil(n)),
      interestToPayoff: n === null ? null : Math.max(0, Math.round(n * payment - owed)), thisMonth: month, flags,
      lastEntered: last, changeSinceEntered: last ? owed - last.owed : null,
    };
  });
  const active = debts.filter((d) => d.owed > 0);
  const limits = sum(debts.filter((d) => d.limit), (d) => d.limit);
  const owedOnLimits = sum(debts.filter((d) => d.limit), (d) => d.owed);
  return {
    debts, totalOwed: sum(debts, (d) => d.owed), monthlyPayments: sum(active, (d) => d.payment), monthlyInterest: sum(active, (d) => d.monthlyInterest),
    repaidThisMonth: sum(debts, (d) => d.thisMonth.repaid), borrowedThisMonth: sum(debts, (d) => d.thisMonth.borrowed), interestThisMonth: sum(debts, (d) => d.thisMonth.interest),
    utilisation: limits ? Math.round((owedOnLimits / limits) * 1000) / 10 : null,
    debtFreeMonth: active.length && active.every((d) => d.payoffMonth) ? active.map((d) => d.payoffMonth).sort().at(-1) : null,
    neverClears: active.filter((d) => d.payoffMonths === null).length,
  };
}
