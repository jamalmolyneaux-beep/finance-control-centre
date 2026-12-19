// 80/10/10: personal income above the month's budget raises those budget lines, live.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, add, replace, p, paye, lime, transfer, E } from './helpers.js';

const M = '2026-12';
const bm = (s, m = M) => E.budgetMonth(s, m);
const row = (s, id, m = M) => bm(s, m).rows.find((r) => r.id === id);

test('no extra budget until income passes the budget', () => {
  const s = newState();
  paye(s, '2026-12-01', 2999.99, null, 0, 0);
  assert.equal(bm(s).totals.extraIncome, 0);
  assert.equal(row(s, 't212').target, p(645));
  assert.equal(bm(s).totals.effectiveTarget, p(3000));
});

test('£3,500 received: the £500 extra is split 80/10/10 into the budget', () => {
  const s = newState();
  paye(s, '2026-12-01', 3500, null, 0, 0);
  const b = bm(s);
  assert.equal(b.totals.incomeReceived, p(3500));
  assert.equal(b.totals.extraIncome, p(500));
  assert.equal(row(s, 't212').target, p(645 + 400));
  assert.equal(row(s, 'mum').target, p(200 + 50));
  assert.equal(row(s, 'discretionary').target, p(250 + 50));
  assert.equal(row(s, 't212').extra, p(400));
  assert.equal(b.totals.effectiveTarget, p(3500), 'budget now matches income');
  assert.equal(b.totals.target, p(3000), 'the planned monthly budget is unchanged');
  assert.equal(row(s, 'food').target, p(300), 'other lines untouched');
  assert.equal(row(s, 't212', '2027-01').target, p(645), 'next month starts from the plan again');
});

test('updates as more income arrives during the month, and when income is reversed', () => {
  const s = newState();
  paye(s, '2026-12-01', 2000, null, 0, 0);
  const v = lime(s, '2026-12-12', 1500, { costSetAside: p(100), taxSetAside: p(200) }); // £1,200 personal
  assert.equal(bm(s).totals.incomeReceived, p(3200));
  assert.equal(row(s, 't212').extra, p(160));
  lime(s, '2026-12-19', 300);
  assert.equal(row(s, 't212').extra, p(400), '£500 extra now');
  replace(s, E.voidTxn(s.txns.find((t) => t.id === v.id), '2026-12-20T00:00:00Z', 'Paid in error'));
  assert.equal(bm(s).totals.extraIncome, 0);
  assert.equal(row(s, 't212').target, p(645));
});

test('only take-home personal money counts: not transfers, review items, ATM money or other months', () => {
  const s = newState();
  paye(s, '2026-12-01', 3000, null, 0, 0);
  add(s, { kind: 'income', sourceId: 'other', classification: 'transfer', date: '2026-12-05', accountId: 'acc_current', amount: p(900) });
  add(s, { kind: 'income', sourceId: 'other', classification: 'review', date: '2026-12-06', accountId: 'acc_current', amount: p(700) });
  add(s, { kind: 'biz_income', businessId: 'atm', workType: 'funded_payout', date: '2026-12-07', accountId: 'acc_atm', amount: p(2000) });
  paye(s, '2026-11-28', 3000, null, 0, 0);
  transfer(s, '2026-12-08', 'acc_current', 'acc_chase', 300);
  assert.equal(bm(s).totals.extraIncome, 0);
  add(s, { kind: 'income', sourceId: 'other', classification: 'refund', date: '2026-12-09', accountId: 'acc_current', amount: p(100) });
  assert.equal(bm(s).totals.extraIncome, p(100));
});

test('the threshold follows the budget: raise the budget and less is extra', () => {
  const s = newState();
  paye(s, '2026-12-01', 3500, null, 0, 0);
  const cats = s.config.budget.categories; const i = cats.findIndex((c) => c.id === 'food');
  cats[i] = E.setTarget(cats[i], M, p(400));
  assert.equal(bm(s).totals.extraIncome, p(400));
  assert.equal(row(s, 't212').extra, p(320));
});

test('rule can be edited or switched off; pennies are never lost', () => {
  const s = newState();
  paye(s, '2026-12-01', 3000.07, null, 0, 0);
  assert.equal(bm(s).rows.reduce((a, r) => a + r.extra, 0), 7);
  s.config.surplusRule.lines = [{ categoryId: 't212', pct: 50 }, { categoryId: 'chase', pct: 50 }];
  paye(s, '2026-12-02', 199.93, null, 0, 0);
  assert.equal(row(s, 't212').extra, p(100)); assert.equal(row(s, 'chase').extra, p(100));
  s.config.surplusRule.enabled = false;
  assert.equal(bm(s).totals.extraBudget, 0);
  assert.equal(bm(s).totals.effectiveTarget, p(3000));
});

test('extra budget counts for spending limits and moves', () => {
  const s = newState();
  paye(s, '2026-12-01', 3500, null, 0, 0);
  add(s, { kind: 'expense', date: '2026-12-10', accountId: 'acc_current', amount: p(280), merchant: 'Night out', categoryId: 'entertainment', budgetCategoryId: 'discretionary' });
  assert.equal(row(s, 'discretionary').overBudget, false, '£300 budget with the extra');
  const mv = E.createTxn({ kind: 'budget_move', date: '2026-12-11', month: M, fromCategoryId: 'discretionary', toCategoryId: 'food', amount: p(20), funding: 0, moveBudget: true });
  assert.deepEqual(E.validateTxn(s, mv), []);
});
