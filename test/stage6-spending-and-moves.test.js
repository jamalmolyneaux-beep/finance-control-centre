// Spending moves the budget automatically; money can be moved between budget lines.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, add, replace, p, paye, expense, allocate, E } from './helpers.js';

const M = '2026-12';
const row = (s, id, m = M) => E.budgetMonth(s, m).rows.find((r) => r.id === id);
const move = (s, from, to, amount, moveBudget = true, extra = {}) => {
  const funding = E.moveFunding(s, M, from, p(amount));
  return add(s, { kind: 'budget_move', date: '2026-12-10', month: M, fromCategoryId: from, toCategoryId: to, amount: p(amount), funding, moveBudget, ...extra });
};

test('spending from cash you hold funds the line automatically, with no separate allocation', () => {
  const s = newState();
  expense(s, '2026-12-03', 40, { merchant: 'Tesco', categoryId: 'food_shop', budgetCategoryId: 'food' });
  const r = row(s, 'food');
  assert.equal(r.actual, p(40));
  assert.equal(r.funded, p(40));
  assert.equal(r.autoFunded, p(40));
  assert.equal(r.leftToSpend, p(260));
  assert.equal(r.remainingToFund, p(260));
  assert.equal(r.status, 'partial');
  assert.equal(r.overBudget, false);
  // Payday funding now only proposes what is still missing for Food.
  const prop = E.proposeAllocation(s, M, p(3000));
  assert.equal(prop.lines.find((l) => l.categoryId === 'food' && !l.surplus).amount, p(260));
  assert.equal(E.budgetMonth(s, M).totals.autoFunded, p(40));
});

test('no double counting when money is allocated after some was already spent', () => {
  const s = newState();
  expense(s, '2026-12-03', 40, { merchant: 'Tesco', categoryId: 'food_shop', budgetCategoryId: 'food' });
  const pay = paye(s, '2026-12-05', 300, null, 0, 0);
  allocate(s, M, pay.id, [['food', 300]]);
  const r = row(s, 'food');
  assert.equal(r.funded, p(300));
  assert.equal(r.autoFunded, 0);
  assert.equal(r.leftToSpend, p(260));
  assert.equal(r.unspentAllocated, p(260));
});

test('spending past the budget shows as over budget, by how much', () => {
  const s = newState();
  expense(s, '2026-12-03', 180, { merchant: 'Tesco', categoryId: 'food_shop', budgetCategoryId: 'food' });
  expense(s, '2026-12-12', 140.5, { merchant: 'Lidl', categoryId: 'food_shop', budgetCategoryId: 'food' });
  const bm = E.budgetMonth(s, M);
  const r = bm.rows.find((x) => x.id === 'food');
  assert.equal(r.overBudget, true);
  assert.equal(r.leftToSpend, -p(20.5));
  assert.equal(r.status, 'funded');
  assert.deepEqual(bm.overBudget.map((x) => x.id), ['food']);
});

test('moving money and budget from Marston travel to Food keeps the total and future months', () => {
  const s = newState();
  const pay = paye(s, '2026-12-01', 610, null, 0, 0);
  allocate(s, M, pay.id, [['marston_travel', 310], ['food', 300]]);
  const mv = move(s, 'marston_travel', 'food', 50);
  assert.equal(mv.funding, p(50));
  assert.equal(row(s, 'marston_travel').target, p(260));
  assert.equal(row(s, 'marston_travel').funded, p(260));
  assert.equal(row(s, 'marston_travel').status, 'funded');
  assert.equal(row(s, 'food').target, p(350));
  assert.equal(row(s, 'food').funded, p(350));
  assert.equal(E.budgetMonth(s, M).totals.effectiveTarget, p(3000), 'total budget unchanged');
  assert.equal(E.budgetMonth(s, M).totals.target, p(3000));
  assert.equal(row(s, 'food', '2027-01').target, p(300), 'next month back to normal');
  assert.equal(E.allocatedFrom(s, pay.id), p(610), 'no new money appears');
  // Spending £340 on food is now within budget
  expense(s, '2026-12-20', 340, { merchant: 'Tesco', categoryId: 'food_shop', budgetCategoryId: 'food' });
  assert.equal(row(s, 'food').overBudget, false);
});

test('moving only the money (not the budget) leaves the source underfunded', () => {
  const s = newState();
  const pay = paye(s, '2026-12-01', 310, null, 0, 0);
  allocate(s, M, pay.id, [['marston_travel', 310]]);
  move(s, 'marston_travel', 'food', 50, false);
  assert.equal(row(s, 'marston_travel').target, p(310));
  assert.equal(row(s, 'marston_travel').remainingToFund, p(50));
  assert.equal(row(s, 'food').funded, p(50));
  assert.equal(row(s, 'food').target, p(300));
});

test('can only move unspent set-aside money; budget-only moves work before payday', () => {
  const s = newState();
  const pay = paye(s, '2026-12-01', 100, null, 0, 0);
  allocate(s, M, pay.id, [['marston_travel', 100]]);
  expense(s, '2026-12-02', 70, { merchant: 'TfL', categoryId: 'travel', budgetCategoryId: 'marston_travel' });
  const tooMuch = E.createTxn({ kind: 'budget_move', date: '2026-12-10', month: M, fromCategoryId: 'marston_travel', toCategoryId: 'food', amount: p(50), funding: p(50), moveBudget: false });
  assert.ok(E.validateTxn(s, tooMuch).some((e) => e.includes('£30.00')), 'only £30 unspent');
  // Moving £50 of budget (with the £30 of money that is free) is fine
  const f = E.moveFunding(s, M, 'marston_travel', p(50));
  assert.equal(f, p(30));
  const ok = E.createTxn({ kind: 'budget_move', date: '2026-12-10', month: M, fromCategoryId: 'marston_travel', toCategoryId: 'food', amount: p(50), funding: f, moveBudget: true });
  assert.deepEqual(E.validateTxn(s, ok), []);
  // Nothing allocated at all: the budget can still be moved
  const s2 = newState();
  const f2 = E.moveFunding(s2, M, 'phone', p(20));
  assert.equal(f2, 0);
  assert.deepEqual(E.validateTxn(s2, E.createTxn({ kind: 'budget_move', date: '2026-12-10', month: M, fromCategoryId: 'phone', toCategoryId: 'food', amount: p(20), funding: 0, moveBudget: true })), []);
  assert.ok(E.validateTxn(s2, E.createTxn({ kind: 'budget_move', date: '2026-12-10', month: M, fromCategoryId: 'phone', toCategoryId: 'food', amount: p(60), funding: 0, moveBudget: true })).length, 'phone only has £50 budget');
  assert.ok(E.validateTxn(s2, E.createTxn({ kind: 'budget_move', date: '2026-12-10', month: M, fromCategoryId: 'food', toCategoryId: 'food', amount: p(10), funding: 0, moveBudget: true })).length);
});

test('a move can be edited or reversed and everything recalculates', () => {
  const s = newState();
  const mv = move(s, 'discretionary', 'food', 50);
  assert.equal(row(s, 'food').target, p(350));
  replace(s, E.editTxn(mv, { amount: p(80) }, '2026-12-11T00:00:00Z', 'Changed my mind'));
  assert.equal(row(s, 'food').target, p(380));
  assert.equal(row(s, 'discretionary').target, p(170));
  replace(s, E.voidTxn(s.txns.find((t) => t.id === mv.id), '2026-12-12T00:00:00Z', 'Undo'));
  assert.equal(row(s, 'food').target, p(300));
  assert.equal(row(s, 'discretionary').target, p(250));
  assert.ok(E.search(E.buildIndex(s), 'discretionary').some((r) => r.kind === 'budget_move'));
});

test('a move is not spending, income or a cash movement', () => {
  const s = newState();
  add(s, { kind: 'opening', date: '2026-04-06', accountId: 'acc_current', amount: p(1000) });
  move(s, 'discretionary', 'food', 50);
  assert.equal(E.personalSpending(s, '2026-12-01', '2026-12-31').total, 0);
  assert.equal(E.personalPosition(s, '2026-12-31').cash, p(1000));
  assert.equal(E.incomePools(s).length, 0);
});

test('budget is a spending limit: within, over, and savings lines that are ahead are not overspends', () => {
  const s = newState();
  expense(s, '2026-12-03', 120, { merchant: 'Tesco', categoryId: 'food_shop', budgetCategoryId: 'food' });
  expense(s, '2026-12-04', 60, { merchant: 'Three', categoryId: 'phone', budgetCategoryId: 'phone' });
  add(s, { kind: 'transfer', date: '2026-12-05', fromAccountId: 'acc_current', toAccountId: 'acc_chase', amount: p(450) });
  const bm = E.budgetMonth(s, M);
  const r = (id) => bm.rows.find((x) => x.id === id);
  assert.equal(r('food').budgetStatus, 'within'); assert.equal(r('food').leftToSpend, p(180));
  assert.equal(r('phone').budgetStatus, 'over'); assert.equal(r('phone').overBudget, true);
  assert.equal(r('chase').budgetStatus, 'ahead'); assert.equal(r('chase').overBudget, false);
  assert.deepEqual(bm.overBudget.map((x) => x.id), ['phone']);
  assert.equal(bm.totals.spent, p(180)); assert.equal(bm.totals.paidIn, p(450));
  assert.equal(bm.totals.overspend, p(10));
  assert.equal(bm.totals.spendingBudget + bm.totals.contributionBudget, p(3000));
});
