// Savings accounts, emergency fund, the £5,000 threshold proposal and the personal portfolio.
import { sum, addDays, addMonths, monthOf, daysBetween, clone } from './util.js';
import { live, effDate, balances } from './ledger.js';
import { baseTarget, setTarget } from './budget.js';

export function accountActivity(state, accountId, from = '0000-01-01', to = '9999-12-31') {
  const L = live(state).filter((t) => effDate(t) >= from && effDate(t) <= to);
  const opening = sum(L.filter((t) => t.kind === 'opening' && t.accountId === accountId), (t) => t.amount);
  const contributions = sum(L.filter((t) => t.kind === 'transfer' && t.toAccountId === accountId), (t) => t.amount)
    + sum(L.filter((t) => (t.kind === 'income' || t.kind === 'biz_income') && t.accountId === accountId), (t) => t.amount);
  const withdrawals = sum(L.filter((t) => t.kind === 'transfer' && t.fromAccountId === accountId), (t) => t.amount)
    + sum(L.filter((t) => (t.kind === 'expense' || t.kind === 'biz_expense') && t.accountId === accountId), (t) => t.amount);
  const interest = sum(L.filter((t) => t.kind === 'interest' && t.accountId === accountId), (t) => t.amount);
  return { opening, contributions, withdrawals, interest };
}

export function savingsSummary(state, asOf, month = monthOf(asOf)) {
  const bal = balances(state, asOf);
  return state.config.accounts
    .filter((a) => a.owner === 'personal' && (a.type === 'savings' || a.type === 'investment'))
    .map((a) => {
      const cat = state.config.budget.categories.find((c) => c.linkAccountId === a.id);
      const act = accountActivity(state, a.id, '0000-01-01', asOf);
      return {
        account: a, balance: bal[a.id]?.balance || 0, gains: bal[a.id]?.gains || 0, ...act,
        monthlyTarget: cat ? baseTarget(cat, month) : null, categoryId: cat?.id || null,
        overLimit: a.limit ? (bal[a.id]?.balance || 0) > a.limit : false,
      };
    });
}

export function emergencyFund(state, asOf) {
  const target = state.config.emergencyFund.target;
  const accs = state.config.accounts.filter((a) => a.emergency && !a.archived);
  const bal = balances(state, asOf);
  const current = sum(accs, (a) => bal[a.id]?.balance || 0);
  const since = addDays(asOf, -90);
  const ids = new Set(accs.map((a) => a.id));
  const L = live(state).filter((t) => effDate(t) > since && effDate(t) <= asOf);
  const contributions = sum(L.filter((t) => t.kind === 'transfer' && ids.has(t.toAccountId) && !ids.has(t.fromAccountId)), (t) => t.amount)
    + sum(L.filter((t) => t.kind === 'interest' && ids.has(t.accountId)), (t) => t.amount);
  const withdrawals = sum(L.filter((t) => t.kind === 'transfer' && ids.has(t.fromAccountId) && !ids.has(t.toAccountId)), (t) => t.amount);
  const monthlyNet = Math.round(((contributions - withdrawals) / 90) * 30.44);
  const remaining = Math.max(0, target - current);
  let completion = null;
  if (remaining === 0) completion = asOf;
  else if (monthlyNet > 0) completion = addDays(asOf, Math.ceil((remaining / monthlyNet) * 30.44));
  return { target, current, remaining, pct: target ? Math.min(100, Math.round((current / target) * 1000) / 10) : 0, contributions90: contributions, withdrawals90: withdrawals, monthlyNet, completion, accounts: accs.map((a) => a.id) };
}

// The proposed contribution change once qualifying savings reach the threshold.
export function savingsRuleProposal(state, asOf, month = monthOf(asOf)) {
  const r = state.config.savingsRule;
  if (!r.enabled) return null;
  const ef = emergencyFund(state, asOf);
  const cats = state.config.budget.categories;
  const changes = r.changes.map((c) => {
    const cat = cats.find((x) => x.id === c.categoryId);
    return { categoryId: c.categoryId, name: cat?.name || c.categoryId, before: cat ? baseTarget(cat, month) : 0, after: c.after };
  });
  const freed = sum(changes, (c) => Math.max(0, c.before - c.after));
  const inv = cats.find((x) => x.id === r.investmentCategoryId);
  const invBefore = inv ? baseTarget(inv, month) : 0;
  return {
    reached: ef.current >= r.threshold, status: r.status, qualifying: ef.current, threshold: r.threshold,
    changes, freed, investment: { categoryId: r.investmentCategoryId, name: inv?.name, before: invBefore, after: invBefore + freed },
    effectiveMonth: addMonths(month, 1),
  };
}

// Only ever called after the user confirms. Applies from the chosen month; earlier months keep their targets.
export function applySavingsRule(config, proposal, effectiveMonth, now = new Date().toISOString()) {
  const c = clone(config);
  const cats = c.budget.categories;
  for (const ch of proposal.changes) {
    const i = cats.findIndex((x) => x.id === ch.categoryId);
    if (i >= 0) cats[i] = setTarget(cats[i], effectiveMonth, ch.after);
  }
  const j = cats.findIndex((x) => x.id === proposal.investment.categoryId);
  if (j >= 0) cats[j] = setTarget(cats[j], effectiveMonth, proposal.investment.after);
  c.savingsRule.status = 'applied';
  c.savingsRule.decidedAt = now;
  c.savingsRule.appliedFrom = effectiveMonth;
  return c;
}
