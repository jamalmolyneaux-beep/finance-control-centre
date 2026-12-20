// Period figures, point-in-time positions, frozen snapshots, restatements and comparisons.
import { sum, monthOf, monthEnd, addMonths, addDays, quarterOf, quarterRange, taxYearOf, taxYearRange, uid, monthsBetween } from './util.js';
import { live, effDate, personalPosition, personalAvailable, getAccount } from './ledger.js';
import { businessPL, atmLedger } from './business.js';
import { budgetMonth, personalSpending } from './budget.js';
import { taxPosition } from './tax.js';
import { investmentsTotal, gainBetween } from './investments.js';

export function periodFigures(state, from, to) {
  const out = {};
  let rev = 0, exp = 0;
  for (const b of state.config.businesses) {
    const pl = businessPL(state, b.id, from, to);
    out[`biz.${b.id}.revenue`] = pl.revenue; out[`biz.${b.id}.expenses`] = pl.expenses; out[`biz.${b.id}.profit`] = pl.profit;
    rev += pl.revenue; exp += pl.expenses;
  }
  out['biz.all.revenue'] = rev; out['biz.all.expenses'] = exp; out['biz.all.profit'] = rev - exp;
  const L = live(state).filter((t) => effDate(t) >= from && effDate(t) <= to);
  out['personal.spending'] = personalSpending(state, from, to).total;
  out['personal.available'] = sum(L.filter((t) => t.kind === 'income' || t.kind === 'biz_income'), (t) => personalAvailable(state, t));
  out['paye.net'] = sum(L.filter((t) => t.kind === 'income' && t.classification === 'paye'), (t) => t.amount);
  const typeOf = (id) => getAccount(state, id)?.type;
  const into = (type) => sum(L.filter((t) => t.kind === 'transfer' && typeOf(t.toAccountId) === type && typeOf(t.fromAccountId) !== type), (t) => t.amount)
    - sum(L.filter((t) => t.kind === 'transfer' && typeOf(t.fromAccountId) === type && typeOf(t.toAccountId) !== type), (t) => t.amount);
  out['savings.contributions'] = into('savings');
  out['investments.contributions'] = into('investment');
  out['investments.gain'] = sum(state.config.accounts.filter((a) => a.owner === 'personal' && a.type === 'investment'), (a) => gainBetween(state, a.id, addDays(from, -1), to));
  if (from.slice(8) === '01' && to === monthEnd(monthOf(from))) {
    const bm = budgetMonth(state, monthOf(from));
    out['budget.target'] = bm.totals.effectiveTarget; out['budget.funded'] = bm.totals.funded; out['budget.actual'] = bm.totals.actual;
  }
  return out;
}

export function positionFigures(state, asOf) {
  const ty = taxYearOf(asOf);
  const p = personalPosition(state, asOf, taxYearRange(ty)[0]);
  const out = {
    'pos.cash': p.cash, 'pos.savings': p.savings, 'pos.emergency': p.emergency, 'pos.investments': p.investments,
    'pos.investGain': investmentsTotal(state, asOf).gain, 'pos.taxReserve': p.taxReserve, 'pos.debts': p.debts, 'pos.netWorth': p.netWorth,
  };
  for (const [id, v] of Object.entries(p.business)) out[`pos.biz.${id}`] = v;
  out['pos.combined'] = p.netWorth + p.businessTotal;
  if (state.config.businesses.find((b) => b.id === state.config.atm.businessId)) {
    const a = atmLedger(state, asOf);
    out['atm.capital'] = a.availableCapital; out['atm.internal'] = a.internalBalance;
  }
  const tp = taxPosition(state, ty, asOf);
  if (!tp.missingRules) { out['tax.forecast'] = tp.forecast.selfAssessment; out['tax.reserveNeeded'] = tp.recommendedReserveNow; }
  return out;
}

export function metricDefs(state) {
  const d = [
    ['pos.netWorth', 'Personal net worth', 1, 'Position'], ['pos.cash', 'Personal cash', 1, 'Position'], ['pos.savings', 'Cash savings', 1, 'Position'],
    ['pos.emergency', 'Emergency savings', 1, 'Position'], ['pos.investments', 'Personal investments (value)', 1, 'Position'], ['pos.investGain', 'Investment gain/loss since start', 1, 'Position'], ['pos.taxReserve', 'Tax reserve held', 1, 'Position'],
    ['pos.debts', 'Personal debts (owed, as a negative)', 1, 'Position'], ['pos.combined', 'Combined personal + business (management)', 1, 'Position'],
    ['atm.capital', 'ATM available trading capital', 1, 'ATM'], ['atm.internal', 'ATM internal capital balance', 0, 'ATM'],
    ['tax.forecast', 'Forecast self-assessment bill', 0, 'Tax'], ['tax.reserveNeeded', 'Additional reserve needed', -1, 'Tax'],
    ['biz.all.revenue', 'Combined business revenue', 1, 'Businesses'], ['biz.all.expenses', 'Combined business expenses', -1, 'Businesses'], ['biz.all.profit', 'Combined business profit', 1, 'Businesses'],
    ['personal.available', 'Personal money received', 1, 'Personal'], ['paye.net', 'Marston net pay', 1, 'Personal'], ['personal.spending', 'Personal spending', -1, 'Personal'],
    ['savings.contributions', 'Savings contributions (net)', 1, 'Personal'], ['investments.contributions', 'Investment deposits (net)', 1, 'Personal'], ['investments.gain', 'Investment gain/loss in period', 1, 'Personal'],
    ['budget.target', 'Budget', 0, 'Budget'], ['budget.actual', 'Spent and paid against the budget', -1, 'Budget'],
  ];
  for (const b of state.config.businesses) {
    d.push([`biz.${b.id}.revenue`, `${b.name} revenue`, 1, b.name], [`biz.${b.id}.expenses`, `${b.name} expenses`, -1, b.name], [`biz.${b.id}.profit`, `${b.name} profit`, 1, b.name]);
    d.push([`pos.biz.${b.id}`, `${b.name} business cash`, 1, 'Position']);
  }
  return d.map(([key, label, polarity, group]) => ({ key, label, polarity, group }));
}

// Interpretation depends on the metric: a rise in expenses is not an improvement.
export function compareFigures(cur, prev, defs, { minPence = 100, minPct = 0.5 } = {}) {
  return defs.filter((d) => cur[d.key] !== undefined || prev[d.key] !== undefined).map((d) => {
    const a = cur[d.key] ?? 0, b = prev[d.key] ?? 0;
    const delta = a - b;
    const pct = b !== 0 ? Math.round((delta / Math.abs(b)) * 1000) / 10 : null;
    const material = Math.abs(delta) >= minPence && (pct === null || Math.abs(pct) >= minPct);
    const verdict = !material ? 'no_change' : d.polarity === 0 ? 'changed' : (delta > 0) === (d.polarity > 0) ? 'improved' : 'deteriorated';
    return { ...d, current: a, previous: b, delta, pct, verdict };
  });
}

// Full figure set for a period ending asOf.
export function snapshotFigures(state, from, asOf) {
  return { ...periodFigures(state, from, asOf), ...positionFigures(state, asOf) };
}

export function periodKeys(state, today) {
  const s = state.meta.setupCompletedAt ? state.meta.setupCompletedAt.slice(0, 10) : null;
  if (!s) return [];
  const due = [];
  for (const m of monthsBetween(monthOf(s), monthOf(today))) {
    const end = monthEnd(m);
    if (end < s) continue;
    due.push({ type: 'month', key: m, from: m + '-01', asOf: end });
    if (['03', '06', '09', '12'].includes(m.slice(5))) { const q = quarterOf(end); due.push({ type: 'quarter', key: q, from: quarterRange(q)[0], asOf: end }); }
    if (m.slice(5) === '04') { const ty = taxYearOf(m.slice(0, 4) + '-04-05'); const r = taxYearRange(ty); if (r[1] >= s) due.push({ type: 'tax_year', key: ty, from: r[0], asOf: r[1] }); }
  }
  return due;
}

export function dueSnapshots(state, today) {
  if (!state.config.snapshots.auto) return [];
  const grace = state.config.snapshots.graceDays || 0;
  const have = new Set(state.snapshots.map((x) => x.type + ':' + x.key));
  const cutoff = new Date(Date.parse(today + 'T00:00:00Z') - grace * 86400000).toISOString().slice(0, 10);
  return periodKeys(state, today).filter((p) => p.asOf <= cutoff && !have.has(p.type + ':' + p.key));
}

export function makeSnapshot(state, spec, now = new Date().toISOString(), label = '') {
  return {
    id: uid('snap'), type: spec.type, key: spec.key || now, from: spec.from, asOf: spec.asOf, createdAt: now, label,
    figures: snapshotFigures(state, spec.from, spec.asOf),
  };
}

export function restatement(state, snap) {
  const now = snapshotFigures(state, snap.from, snap.asOf);
  const defs = metricDefs(state);
  const diffs = [];
  for (const k of new Set([...Object.keys(snap.figures), ...Object.keys(now)])) {
    const o = snap.figures[k] ?? 0, n = now[k] ?? 0;
    if (o !== n) diffs.push({ key: k, label: defs.find((d) => d.key === k)?.label || k, original: o, restated: n, delta: n - o });
  }
  return { restated: diffs.length > 0, diffs, figures: now };
}

// Standard comparison ranges relative to a date.
export function comparisonRanges(today) {
  const m = monthOf(today), pm = addMonths(m, -1), ppm = addMonths(m, -2);
  const day = today.slice(8);
  const pmSameDay = (() => { const e = monthEnd(pm); return `${pm}-${day}` > e ? e : `${pm}-${day}`; })();
  const q = quarterOf(today), [qs] = quarterRange(q);
  const pq = (() => { let y = +q.slice(0, 4), n = +q.slice(-1) - 1; if (!n) { n = 4; y--; } return `${y}-Q${n}`; })();
  const ty = taxYearOf(today), [tys] = taxYearRange(ty);
  const pty = `${+ty.slice(0, 4) - 1}/${ty.slice(2, 4)}`;
  const ly = `${+m.slice(0, 4) - 1}${m.slice(4)}`;
  const shift = (d, years) => `${+d.slice(0, 4) - years}${d.slice(4)}`;
  return [
    { id: 'mtd', label: 'This month so far vs same point last month', cur: [m + '-01', today], prev: [pm + '-01', pmSameDay] },
    { id: 'lastmonth', label: 'Last month vs the month before', cur: [pm + '-01', monthEnd(pm)], prev: [ppm + '-01', monthEnd(ppm)], snapKey: ['month', pm, ppm] },
    { id: 'yoy', label: 'This month vs same month last year', cur: [m + '-01', today], prev: [ly + '-01', shift(today, 1) > monthEnd(ly) ? monthEnd(ly) : shift(today, 1)] },
    { id: 'qtd', label: 'This quarter so far vs last quarter', cur: [qs, today], prev: quarterRange(pq), snapKey: ['quarter', null, pq] },
    { id: 'tytd', label: 'This tax year so far vs same point last tax year', cur: [tys, today], prev: [taxYearRange(pty)[0], shift(today, 1)], snapKey: ['tax_year', null, pty] },
  ];
}

export function compareRanges(state, cur, prev) {
  return compareFigures(snapshotFigures(state, cur[0], cur[1]), snapshotFigures(state, prev[0], prev[1]), metricDefs(state));
}
