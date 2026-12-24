// Business management accounts (each business separately) and the ATM internal ledger.
import { sum, monthOf, monthEnd, pctOf, monthsBetween, addDays } from './util.js';
import { live, effDate, getAccount, getBiz, balances, grossOf, deductedOf } from './ledger.js';
import { startMonth } from './budget.js';

export function deductibleAmount(state, t) {
  const cfg = state.config.tax;
  switch (t.taxTreatment) {
    case 'allowable': return t.amount;
    case 'mixed': return Math.round((t.amount * (Number(t.businessPct) || 0)) / 100);
    case 'capital': return cfg.capitalPurchasesDeductible ? t.amount : 0;
    default: return 0; // non_allowable, review, missing
  }
}

// basis 'management' uses the transaction/incurred date; 'tax' uses the payment date (cash basis).
export function businessPL(state, bizId, from, to, { basis = 'management', taxYear = null } = {}) {
  const dateOf = basis === 'tax' ? effDate : (t) => (t.kind === 'biz_income' ? effDate(t) : t.date);
  const inRange = (t) => dateOf(t) >= from && dateOf(t) <= to;
  const L = live(state);
  const inc = L.filter((t) => t.kind === 'biz_income' && t.businessId === bizId && inRange(t));
  const exp = L.filter((t) => t.kind === 'biz_expense' && t.businessId === bizId && inRange(t));
  const fees = sum(inc, (t) => t.fees || 0);
  const rentalDeducted = sum(inc, (t) => t.vanRental || 0); // van rental taken by Lime before paying: an allowable cost
  let revenue = sum(inc, grossOf);
  let expenses = sum(exp, (t) => t.amount) + fees + rentalDeducted;
  let deductible = sum(exp, (t) => deductibleAmount(state, t)) + fees + rentalDeducted;
  let openingRevenue = 0, openingExpenses = 0;
  if (taxYear) {
    for (const o of L.filter((t) => t.kind === 'opening_business' && t.businessId === bizId && t.taxYear === taxYear)) {
      openingRevenue += o.revenueToDate || 0; openingExpenses += o.expensesToDate || 0;
    }
    revenue += openingRevenue; expenses += openingExpenses; deductible += openingExpenses;
  }
  const review = exp.filter((t) => !t.taxTreatment || t.taxTreatment === 'review');
  const by = (arr, key, val) => arr.reduce((o, t) => { const k = key(t) || 'unspecified'; o[k] = (o[k] || 0) + val(t); return o; }, {});
  const profit = revenue - expenses;
  return {
    bizId, from, to, revenue, expenses, profit, fees, rentalDeducted, deductible, taxableProfit: revenue - deductible,
    openingRevenue, openingExpenses,
    margin: revenue > 0 ? Math.round((profit / revenue) * 1000) / 10 : null,
    nonDeductible: expenses - deductible, reviewCount: review.length, reviewAmount: sum(review, (t) => t.amount),
    missingEvidence: exp.filter((t) => !(t.attachments || []).length).length,
    byClient: by(inc, (t) => t.clientId, grossOf),
    byWorkType: by(inc, (t) => t.workType, grossOf),
    byCategory: (() => { const c = by(exp, (t) => t.categoryId, (t) => t.amount); if (rentalDeducted) c.van_rental = (c.van_rental || 0) + rentalDeducted; return c; })(),
    incomeCount: inc.length, expenseCount: exp.length,
  };
}

const weekEndingOf = (d) => { // Sunday ending the week containing d
  const day = new Date(d + 'T00:00:00Z').getUTCDay();
  return addDays(d, (7 - day) % 7);
};

// Lime weekly payments: earned, van rental Lime kept, and what was paid to you.
export function limeSummary(state, from, to) {
  const L = live(state).filter((t) => t.kind === 'biz_income' && t.workType === 'lime_weekly' && effDate(t) >= from && effDate(t) <= to);
  return { payments: L.length, earned: sum(L, grossOf), rental: sum(L, (t) => t.vanRental || 0), paid: sum(L, (t) => t.amount), fees: sum(L, (t) => t.fees || 0) };
}

export function businessSeries(state, bizId, granularity, from, to) {
  const L = live(state);
  const keyOf = granularity === 'week' ? (t) => (t.kind === 'biz_income' && t.weekEnding) || weekEndingOf(t.kind === 'biz_income' ? effDate(t) : t.date)
    : (t) => monthOf(t.kind === 'biz_income' ? effDate(t) : t.date);
  const rows = {};
  const row = (k) => (rows[k] ||= { key: k, revenue: 0, expenses: 0, profit: 0 });
  for (const t of L) {
    if (t.businessId !== bizId) continue;
    const d = t.kind === 'biz_income' ? effDate(t) : t.date;
    if (d < from || d > to) continue;
    if (t.kind === 'biz_income') { const r = row(keyOf(t)); r.revenue += grossOf(t); r.expenses += deductedOf(t); }
    if (t.kind === 'biz_expense') row(keyOf(t)).expenses += t.amount;
  }
  return Object.values(rows).map((r) => ({ ...r, profit: r.revenue - r.expenses })).sort((a, b) => (a.key < b.key ? -1 : 1));
}

// ---------- ATM ----------
const atmAccounts = (state) => new Set(state.config.accounts.filter((a) => a.owner === state.config.atm.businessId).map((a) => a.id));

export function atmCapital(state, asOf) {
  const bal = balances(state, asOf);
  return sum([...atmAccounts(state)], (id) => bal[id]?.balance || 0);
}

// Monthly live-profit participation with a high-water mark.
export function atmMonthly(state, toMonth) {
  const a = state.config.atm;
  const L = live(state).filter((t) => t.kind === 'biz_income' && t.businessId === a.businessId && t.workType === 'live_realised');
  let cum = 0, hwm = a.openingHWM || 0;
  const rows = [];
  const sm = startMonth(state);
  if (toMonth < sm) return rows;
  for (const m of monthsBetween(sm, toMonth)) {
    const realised = sum(L.filter((t) => monthOf(effDate(t)) === m), (t) => t.amount);
    cum += realised;
    const capital = atmCapital(state, monthEnd(m));
    const eligible = capital >= a.capitalThreshold;
    const hwmBefore = hwm;
    const above = Math.max(0, cum - hwm);
    const entitlement = eligible ? pctOf(above, a.livePct) : 0;
    if (eligible || a.hwmUpdatesBeforeEligibility) hwm = Math.max(hwm, cum);
    rows.push({ month: m, realised, cumulative: cum, capital, eligible, hwmBefore, hwmAfter: hwm, eligibleProfit: eligible ? above : 0, aboveHwm: above, entitlement, retained: eligible ? above - entitlement : above });
  }
  return rows;
}

export function atmLedger(state, asOf) {
  const a = state.config.atm;
  const atmIds = atmAccounts(state);
  const L = live(state).filter((t) => effDate(t) <= asOf).sort((x, y) => (effDate(x) < effDate(y) ? -1 : effDate(x) > effDate(y) ? 1 : 0));
  const isPersonal = (id) => getAccount(state, id)?.owner === 'personal';
  const events = [];
  for (const t of L) {
    if (t.kind === 'transfer' && isPersonal(t.fromAccountId) && atmIds.has(t.toAccountId)) events.push({ date: effDate(t), type: 'capital_in', amount: t.amount, ref: t.id });
    else if (t.kind === 'transfer' && atmIds.has(t.fromAccountId) && isPersonal(t.toAccountId)) events.push({ date: effDate(t), type: t.purpose === 'entitlement' ? 'entitlement_paid' : 'capital_out', amount: t.amount, ref: t.id });
    else if (t.kind === 'biz_expense' && t.businessId === a.businessId && isPersonal(t.accountId)) events.push({ date: effDate(t), type: 'capital_in', amount: t.amount, ref: t.id, note: 'ATM expense paid from personal funds' });
    else if (t.kind === 'biz_income' && t.businessId === a.businessId && isPersonal(t.accountId) && t.amount > 0) events.push({ date: effDate(t), type: 'capital_out', amount: t.amount, ref: t.id, note: 'ATM income received into a personal account' });
    if (t.kind === 'biz_income' && t.businessId === a.businessId && t.workType === 'funded_payout') {
      events.push({ date: effDate(t), type: 'entitlement', source: 'payout', amount: pctOf(grossOf(t), a.operatorPayoutPct), ref: t.id });
    }
  }
  const asOfMonth = monthOf(asOf);
  for (const r of atmMonthly(state, asOfMonth)) {
    if (r.entitlement > 0 && monthEnd(r.month) <= asOf) events.push({ date: monthEnd(r.month), type: 'entitlement', source: 'live', amount: r.entitlement });
  }
  events.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
  let capitalIn = a.openingCapitalIntroduced || 0, capitalOut = 0, internal = capitalIn;
  let entTotal = 0, entPayout = 0, entLive = 0, againstCapital = 0, payable = 0, paid = 0;
  for (const e of events) {
    if (e.type === 'capital_in') { capitalIn += e.amount; internal += e.amount; }
    else if (e.type === 'capital_out') { capitalOut += e.amount; internal -= e.amount; }
    else if (e.type === 'entitlement') {
      entTotal += e.amount; if (e.source === 'payout') entPayout += e.amount; else entLive += e.amount;
      let rest = e.amount;
      if (a.entitlementMode === 'against_capital_first' && internal > 0) {
        const use = Math.min(internal, rest); internal -= use; againstCapital += use; rest -= use;
      }
      payable += rest;
    } else if (e.type === 'entitlement_paid') { paid += e.amount; payable -= e.amount; }
  }
  const sm = startMonth(state);
  const pl = businessPL(state, a.businessId, sm + '-01', asOf);
  const capital = atmCapital(state, asOf);
  return {
    capitalIntroduced: capitalIn, capitalReturned: capitalOut, internalBalance: internal,
    entitlementsTotal: entTotal, payoutEntitlements: entPayout, liveEntitlements: entLive,
    allocatedAgainstCapital: againstCapital, entitlementsPayable: payable, entitlementsPaid: paid,
    availableCapital: capital, thresholdProgress: a.capitalThreshold ? Math.min(100, Math.round((capital / a.capitalThreshold) * 1000) / 10) : 0,
    retainedProfit: pl.profit - paid, events,
  };
}

export const bizName = (state, id) => getBiz(state, id)?.name || id;
