// Investment accounts (e.g. Trading 212): money deposited vs value vs net gain/loss.
// Deposits and withdrawals are transfers in and out. Value comes from valuations you record.
// Gain/loss = value - (starting value + deposits - withdrawals). It is never income.
import { sum, monthOf, taxYearOf, taxYearRange, addDays } from './util.js';
import { live, effDate, balances, getAccount, openingDates } from './ledger.js';

function flowsFor(state, id, from, to) {
  const od = openingDates(state)[id];
  const L = live(state).filter((t) => {
    const d = effDate(t);
    return d > from && d <= to && (!od || d >= od) && t.kind !== 'opening';
  });
  const deposits = sum(L.filter((t) => t.kind === 'transfer' && t.toAccountId === id), (t) => t.amount);
  const withdrawals = sum(L.filter((t) => t.kind === 'transfer' && t.fromAccountId === id), (t) => t.amount)
    + sum(L.filter((t) => (t.kind === 'expense' || t.kind === 'biz_expense') && t.accountId === id), (t) => t.amount);
  const dividends = sum(L.filter((t) => (t.kind === 'interest' || t.kind === 'income') && t.accountId === id), (t) => t.amount);
  return { deposits, withdrawals, netDeposits: deposits - withdrawals, dividends };
}

export function valueAt(state, id, date) { return balances(state, date)[id]?.balance || 0; }

// Gain over a period = change in value less money put in (net) during it.
export function gainBetween(state, id, from, to) {
  const od = openingDates(state)[id];
  const f = flowsFor(state, id, from, to);
  // A period that starts before the starting balance uses the starting balance as its baseline: it isn't a gain.
  const base = od && from < od ? (od <= to ? sum(live(state).filter((t) => t.kind === 'opening' && t.accountId === id), (t) => t.amount) : 0) : valueAt(state, id, from);
  return valueAt(state, id, to) - base - f.netDeposits;
}

export function investmentSummary(state, id, asOf) {
  const a = getAccount(state, id);
  const od = openingDates(state)[id] || null;
  const starting = sum(live(state).filter((t) => t.kind === 'opening' && t.accountId === id && t.date <= asOf), (t) => t.amount);
  const f = flowsFor(state, id, '0000-01-01', asOf);
  const value = valueAt(state, id, asOf);
  const vals = live(state).filter((t) => t.kind === 'valuation' && t.accountId === id && effDate(t) <= asOf && (!od || effDate(t) >= od)).sort((x, y) => (effDate(x) < effDate(y) ? -1 : 1));
  const last = vals.at(-1) || null;
  const sinceLast = last ? flowsFor(state, id, effDate(last), asOf) : null;
  const invested = starting + f.netDeposits;
  const gain = value - invested;
  const lifetimeDeposited = a?.depositedBefore != null ? a.depositedBefore + f.netDeposits : null;
  // Gain for each valuation period
  let prevDate = od ? addDays(od, -1) : null, prevValue = starting;
  const history = vals.map((v) => {
    const d = effDate(v);
    const fl = prevDate ? flowsFor(state, id, prevDate, d) : f;
    const row = { date: d, value: v.amount, deposited: fl.netDeposits, gain: v.amount - prevValue - fl.netDeposits };
    prevDate = d; prevValue = v.amount;
    return row;
  });
  const m = monthOf(asOf);
  const monthStart = addDays(m + '-01', -1);
  const tyStart = addDays(taxYearRange(taxYearOf(asOf))[0], -1);
  return {
    account: a, startDate: od, starting, ...f, value, invested, gain,
    gainPct: invested > 0 ? Math.round((gain / invested) * 1000) / 10 : null,
    lifetimeDeposited, lifetimeGain: lifetimeDeposited != null ? value - lifetimeDeposited : null,
    lifetimeGainPct: lifetimeDeposited > 0 ? Math.round(((value - lifetimeDeposited) / lifetimeDeposited) * 1000) / 10 : null,
    lastValuation: last ? { date: effDate(last), amount: last.amount } : null,
    valueIsEstimate: !last ? starting !== value || f.netDeposits !== 0 : sinceLast.netDeposits !== 0,
    gainThisMonth: gainBetween(state, id, monthStart, asOf),
    gainThisTaxYear: gainBetween(state, id, tyStart, asOf),
    history,
  };
}

export function investmentsTotal(state, asOf) {
  const accs = state.config.accounts.filter((a) => a.owner === 'personal' && a.type === 'investment');
  const xs = accs.map((a) => investmentSummary(state, a.id, asOf));
  return { value: sum(xs, (x) => x.value), invested: sum(xs, (x) => x.invested), gain: sum(xs, (x) => x.gain), accounts: xs };
}
