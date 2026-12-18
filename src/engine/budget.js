// Rolling monthly budget: targets (dynamic), funding (allocations), actuals (transactions).
import { sum, monthOf, addMonths, pctOf, localToday, monthsBetween } from './util.js';
import { live, incomePools, getCategory } from './ledger.js';

export const startMonth = (state) => monthOf(state.meta.openingDate || localToday());

export function targetEntry(cat, month) {
  let e = null;
  for (const h of cat.targetHistory || []) if (h.from <= month && (!e || h.from >= e.from)) e = h;
  return e;
}
export const isActive = (cat, month) => (cat.createdFrom || '0000-00') <= month && (!cat.archivedFrom || cat.archivedFrom > month);
export function baseTarget(cat, month) {
  if (!isActive(cat, month)) return 0;
  const e = targetEntry(cat, month);
  return e && e.included ? e.amount : 0;
}
export const isIncluded = (cat, month) => isActive(cat, month) && !!targetEntry(cat, month)?.included;

// Total of the active, included categories. Never stored, always derived.
export function budgetTotal(config, month) {
  return sum(config.budget.categories, (c) => baseTarget(c, month));
}

// Set a category's target from a given month onwards, keeping earlier months intact.
export function setTarget(cat, month, amount, included = targetEntry(cat, month)?.included ?? true) {
  const hist = (cat.targetHistory || []).filter((h) => h.from !== month);
  hist.push({ from: month, amount, included });
  hist.sort((a, b) => (a.from < b.from ? -1 : 1));
  return { ...cat, targetHistory: hist };
}

// Which budget category a transaction counts against (null = unbudgeted).
export function linkedCategory(state, t) {
  if (t.kind !== 'expense' && t.kind !== 'transfer') return null;
  const v = t.budgetCategoryId;
  if (v !== undefined && v !== 'auto') return v || null; // explicit line, or null/'' = not part of the budget
  if (t.kind === 'transfer') { // automatic: the budget line linked to the destination account
    const c = state.config.budget.categories.find((x) => x.linkAccountId && x.linkAccountId === t.toAccountId);
    return c ? c.id : null;
  }
  return null;
}

function monthMaps(state) {
  const funded = {}, surplus = {}, actual = {};
  const add = (m, k, cat, v) => { const o = (m[k] ||= {}); o[cat] = (o[cat] || 0) + v; };
  for (const t of live(state)) {
    if (t.kind === 'allocation') {
      for (const l of t.lines) add(l.surplus ? surplus : funded, t.month, l.categoryId, l.amount);
    } else {
      const c = linkedCategory(state, t);
      if (c) add(actual, monthOf(t.date), c, t.amount);
    }
  }
  return { funded, surplus, actual };
}

export function budgetMonth(state, month) {
  const cats = state.config.budget.categories;
  const { funded, surplus, actual } = monthMaps(state);
  const sm = startMonth(state);
  // Carry forward: unfunded amounts roll into the next month for flagged categories.
  const carried = {};
  for (const c of cats) {
    if (!c.carryForward) continue;
    let cf = 0;
    if (month > sm) {
      for (const m of monthsBetween(sm, addMonths(month, -1))) {
        const eff = baseTarget(c, m) + cf;
        cf = isIncluded(c, m) ? Math.max(0, eff - (funded[m]?.[c.id] || 0)) : 0;
      }
    }
    carried[c.id] = cf;
  }
  const rows = cats
    .filter((c) => isActive(c, month) || (funded[month]?.[c.id]) || (actual[month]?.[c.id]))
    .map((c) => {
      const included = isIncluded(c, month);
      const base = baseTarget(c, month);
      const cf = included ? carried[c.id] || 0 : 0;
      const target = base + cf;
      const f = funded[month]?.[c.id] || 0;
      const s = surplus[month]?.[c.id] || 0;
      const a = actual[month]?.[c.id] || 0;
      const remainingToFund = Math.max(0, target - f);
      return {
        id: c.id, name: c.name, groupId: c.groupId, kind: c.kind, tier: c.tier, included, archived: !isActive(c, month),
        base, carried: cf, target, funded: f, surplus: s, actual: a, remainingToFund,
        status: target === 0 ? 'n/a' : f >= target ? 'funded' : f > 0 ? 'partial' : 'unfunded',
        overBudget: included && a > target + s, unspentAllocated: Math.max(0, f + s - a),
        remainingAllowance: Math.max(0, target - a),
      };
    });
  const inc = rows.filter((r) => r.included);
  const total = sum(inc, (r) => r.base);
  const effTarget = sum(inc, (r) => r.target);
  const fundedTotal = sum(rows, (r) => r.funded);
  const surplusTotal = sum(rows, (r) => r.surplus);
  const fundedCapped = sum(inc, (r) => Math.min(r.funded, r.target));
  const pools = incomePools(state);
  const unbudgeted = live(state).filter((t) => t.kind === 'expense' && monthOf(t.date) === month && !linkedCategory(state, t));
  return {
    month, rows,
    totals: {
      target: total, carried: sum(inc, (r) => r.carried), effectiveTarget: effTarget,
      funded: fundedTotal, surplusFunded: surplusTotal,
      actual: sum(rows, (r) => r.actual),
      remainingToFund: sum(inc, (r) => r.remainingToFund),
      remainingAllowance: sum(inc.filter((r) => r.kind === 'spending' || r.kind === 'commitment'), (r) => r.remainingAllowance),
      allocatedUnspent: sum(rows, (r) => r.unspentAllocated),
      fundingPct: effTarget ? Math.round((fundedCapped / effTarget) * 1000) / 10 : 0,
      surplusOrShortfall: fundedTotal + surplusTotal - effTarget,
      unallocatedAvailable: sum(pools, (p) => p.remaining),
      unbudgetedSpending: sum(unbudgeted, (t) => t.amount),
    },
    overBudget: rows.filter((r) => r.overBudget),
    underfunded: inc.filter((r) => r.status !== 'funded' && r.target > 0),
    unbudgeted,
  };
}

// Suggest how to split an amount across the month's budget, following the
// priority order, then the surplus rule once everything is funded.
export function proposeAllocation(state, month, amount) {
  const bm = budgetMonth(state, month);
  const order = state.config.allocationPriority;
  const catOrder = state.config.budget.categories.map((c) => c.id);
  const needs = bm.rows
    .filter((r) => r.included && r.remainingToFund > 0)
    .sort((a, b) => (order.indexOf(a.tier) - order.indexOf(b.tier)) || (catOrder.indexOf(a.id) - catOrder.indexOf(b.id)));
  const lines = [];
  let left = amount;
  for (const r of needs) {
    if (left <= 0) break;
    const take = Math.min(left, r.remainingToFund);
    lines.push({ categoryId: r.id, amount: take });
    left -= take;
  }
  const fullyFunded = needs.every((r) => lines.find((l) => l.categoryId === r.id)?.amount === r.remainingToFund);
  const rule = state.config.surplusRule;
  if (left > 0 && fullyFunded && rule.enabled) {
    const valid = rule.lines.filter((l) => l.pct > 0 && getCategory(state, l.categoryId));
    const totalPct = sum(valid, (l) => l.pct);
    const parts = valid.map((l) => ({ categoryId: l.categoryId, amount: pctOf(left, l.pct), surplus: true }));
    if (totalPct === 100 && parts.length) parts[0].amount += left - sum(parts, (p) => p.amount); // rounding pennies
    const used = sum(parts, (p) => p.amount);
    lines.push(...parts.filter((p) => p.amount > 0));
    left -= used;
  }
  return { lines, unallocated: left, surplusApplied: lines.some((l) => l.surplus) };
}

export function personalSpending(state, from, to) {
  const ex = live(state).filter((t) => t.kind === 'expense' && t.date >= from && t.date <= to);
  const byCat = {}, byBudget = {};
  for (const t of ex) {
    byCat[t.categoryId || 'uncategorised'] = (byCat[t.categoryId || 'uncategorised'] || 0) + t.amount;
    const b = linkedCategory(state, t) || 'unbudgeted';
    byBudget[b] = (byBudget[b] || 0) + t.amount;
  }
  return { total: sum(ex, (t) => t.amount), byCat, byBudget, count: ex.length };
}
