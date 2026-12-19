// Rolling monthly budget: targets (dynamic), funding (allocations), actuals (transactions).
import { sum, monthOf, addMonths, pctOf, localToday, monthsBetween, fmtMoney } from './util.js';
import { live, incomePools, getCategory, personalAvailable, effDate } from './ledger.js';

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

function monthMaps(state, excludeId = null) {
  const funded = {}, surplus = {}, actual = {}, shift = {}, movedIn = {}, movedOut = {};
  const add = (m, k, cat, v) => { const o = (m[k] ||= {}); o[cat] = (o[cat] || 0) + v; };
  for (const t of live(state)) {
    if (t.id === excludeId) continue;
    if (t.kind === 'allocation') {
      for (const l of t.lines) add(l.surplus ? surplus : funded, t.month, l.categoryId, l.amount);
    } else if (t.kind === 'budget_move') {
      // Moving money between lines: the set-aside money moves, and (optionally) this month's budget with it.
      add(funded, t.month, t.fromCategoryId, -(t.funding || 0));
      add(funded, t.month, t.toCategoryId, t.funding || 0);
      if (t.moveBudget) { add(shift, t.month, t.fromCategoryId, -t.amount); add(shift, t.month, t.toCategoryId, t.amount); }
      add(movedOut, t.month, t.fromCategoryId, t.amount); add(movedIn, t.month, t.toCategoryId, t.amount);
    } else {
      const c = linkedCategory(state, t);
      if (c) add(actual, monthOf(t.date), c, t.amount);
    }
  }
  return { funded, surplus, actual, shift, movedIn, movedOut };
}

// Spending is always funded: money spent on a line came from cash you held, so a line's
// funding is the larger of what was allocated to it and what has actually been spent.
const effectiveFunding = (allocated, spent) => Math.max(allocated, spent, 0);
export const CONTRIBUTION_KINDS = new Set(['saving', 'investment', 'internal_capital']);

export function budgetMonth(state, month, { excludeId = null } = {}) {
  const cats = state.config.budget.categories;
  const { funded, surplus, actual, shift, movedIn, movedOut } = monthMaps(state, excludeId);
  const sm = startMonth(state);
  // Carry forward: unfunded amounts roll into the next month for flagged categories.
  const carried = {};
  for (const c of cats) {
    if (!c.carryForward) continue;
    let cf = 0;
    if (month > sm) {
      for (const m of monthsBetween(sm, addMonths(month, -1))) {
        // Unspent budget rolls into the next month for lines set to carry forward.
        const eff = baseTarget(c, m) + (shift[m]?.[c.id] || 0) + cf;
        cf = isIncluded(c, m) ? Math.max(0, eff - (actual[m]?.[c.id] || 0)) : 0;
      }
    }
    carried[c.id] = cf;
  }
  // Extra income: personal money received this month above the month's budget is split by the rule
  // (80/10/10 by default) and added to those lines' budgets. It updates as income arrives.
  const planned = (c) => (isIncluded(c, month) ? baseTarget(c, month) + (carried[c.id] || 0) + (shift[month]?.[c.id] || 0) : 0);
  const plannedTotal = sum(cats, planned);
  const extra = extraIncomeSplit(state, month, plannedTotal);
  const rows = cats
    .filter((c) => isActive(c, month) || (funded[month]?.[c.id]) || (actual[month]?.[c.id]))
    .map((c) => {
      const included = isIncluded(c, month);
      const base = baseTarget(c, month);
      const cf = included ? carried[c.id] || 0 : 0;
      const sh = included ? shift[month]?.[c.id] || 0 : 0;
      const ex = included ? extra.byCategory[c.id] || 0 : 0;
      const target = base + cf + sh + ex;
      const allocated = funded[month]?.[c.id] || 0;
      const s = surplus[month]?.[c.id] || 0;
      const a = actual[month]?.[c.id] || 0;
      const f = effectiveFunding(allocated, a);
      const remainingToFund = Math.max(0, target - f);
      const contribution = CONTRIBUTION_KINDS.has(c.kind); // savings, investments, ATM capital: paying in more is not overspending
      return {
        id: c.id, name: c.name, groupId: c.groupId, kind: c.kind, tier: c.tier, included, archived: !isActive(c, month), contribution,
        base, carried: cf, shifted: sh, extra: ex, target, allocated, autoFunded: Math.max(0, a - Math.max(allocated, 0)), funded: f, surplus: s, actual: a, remainingToFund,
        movedIn: movedIn[month]?.[c.id] || 0, movedOut: movedOut[month]?.[c.id] || 0,
        status: target === 0 ? 'n/a' : f >= target ? 'funded' : f > 0 ? 'partial' : 'unfunded',
        leftToSpend: target - a, overBudget: included && !contribution && a > target, ahead: included && contribution && a > target,
        budgetStatus: !included || target === 0 ? (a > 0 && !contribution ? 'over' : 'n/a') : a > target ? (contribution ? 'ahead' : 'over') : a === target ? 'met' : 'within',
        unspentAllocated: Math.max(0, allocated + s - a), movable: Math.max(0, allocated + s - a),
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
    month, rows, extraIncome: extra,
    totals: {
      plannedBudget: plannedTotal, incomeReceived: extra.income, extraIncome: extra.extra, extraBudget: extra.applied,
      target: total, carried: sum(inc, (r) => r.carried), effectiveTarget: effTarget,
      funded: fundedTotal, allocated: sum(rows, (r) => Math.max(0, r.allocated)), autoFunded: sum(rows, (r) => r.autoFunded), surplusFunded: surplusTotal,
      actual: sum(rows, (r) => r.actual),
      remainingToFund: sum(inc, (r) => r.remainingToFund),
      leftToSpend: sum(inc, (r) => r.leftToSpend),
      spent: sum(rows.filter((r) => !r.contribution), (r) => r.actual),
      paidIn: sum(rows.filter((r) => r.contribution), (r) => r.actual),
      spendingBudget: sum(inc.filter((r) => !r.contribution), (r) => r.target),
      contributionBudget: sum(inc.filter((r) => r.contribution), (r) => r.target),
      leftOnSpendingLines: sum(inc.filter((r) => !r.contribution), (r) => r.leftToSpend),
      overspend: sum(rows.filter((r) => r.overBudget), (r) => r.actual - r.target),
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

export function validateBudgetMove(state, t) {
  const e = [];
  if (!/^\d{4}-\d{2}$/.test(t.month || '')) e.push('Budget month is required.');
  if (!t.fromCategoryId || !t.toCategoryId) e.push('Choose the line to move from and the line to move to.');
  else if (t.fromCategoryId === t.toCategoryId) e.push('Choose two different budget lines.');
  if (!Number.isInteger(t.amount) || t.amount <= 0) e.push('Enter an amount to move.');
  if (!Number.isInteger(t.funding) || t.funding < 0 || t.funding > t.amount) e.push('Invalid amount of funding moved.');
  if (e.length) return e;
  const bm = budgetMonth(state, t.month, { excludeId: t.id });
  const from = bm.rows.find((r) => r.id === t.fromCategoryId);
  if (!from) return ['That budget line is not active in this month.'];
  if (t.funding > from.movable) e.push(`Only ${fmtMoney(from.movable)} set aside for ${from.name} is unspent, so that is the most that can be moved.`);
  if (!t.moveBudget && t.funding !== t.amount) e.push(`${from.name} only has ${fmtMoney(from.movable)} set aside and unspent. Move that much, or also move the budget amount.`);
  if (t.moveBudget && t.amount > from.target) e.push(`${from.name} only has a budget of ${fmtMoney(from.target)} this month.`);
  return e;
}

// How much set-aside money a move takes with it: as much of the amount as is unspent on the line.
export function moveFunding(state, month, fromId, amount, excludeId = null) {
  const r = budgetMonth(state, month, { excludeId }).rows.find((x) => x.id === fromId);
  return Math.min(amount, r ? r.movable : 0);
}

// Personal money received in a month: take-home pay, business income after its cost and tax set-asides,
// and other personal income. Transfers, items needing review and money kept in a business don't count.
export function incomeReceived(state, month) {
  return sum(live(state).filter((t) => (t.kind === 'income' || t.kind === 'biz_income') && monthOf(effDate(t)) === month), (t) => personalAvailable(state, t));
}

export function extraIncomeSplit(state, month, plannedTotal) {
  const rule = state.config.surplusRule;
  const income = incomeReceived(state, month);
  const extra = Math.max(0, income - plannedTotal);
  const byCategory = {};
  const parts = [];
  if (rule.enabled && extra > 0) {
    const valid = rule.lines.filter((l) => l.pct > 0 && state.config.budget.categories.some((c) => c.id === l.categoryId && isIncluded(c, month)));
    for (const l of valid) parts.push({ categoryId: l.categoryId, pct: l.pct, amount: pctOf(extra, l.pct) });
    if (sum(valid, (l) => l.pct) === 100 && parts.length) parts[0].amount += extra - sum(parts, (x) => x.amount); // keep every penny
    for (const x of parts) byCategory[x.categoryId] = (byCategory[x.categoryId] || 0) + x.amount;
  }
  return { enabled: !!rule.enabled, income, planned: plannedTotal, extra, applied: sum(parts, (x) => x.amount), parts, byCategory };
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
