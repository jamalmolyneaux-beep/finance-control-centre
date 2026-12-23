// Debts: entering what you owe, repayments, card spending, interest, corrections, editing and removal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, add, replace, p, expense, transfer, E } from './helpers.js';

function withCard(s, owed = 1200, extra = {}) {
  s.config.accounts.push({ id: 'acc_card', name: 'Barclaycard', type: 'debt', owner: 'personal', archived: false, debtType: 'credit_card', lender: 'Barclays', rate: 24, limit: p(3000), payment: p(100), paymentDay: 5, notes: '', ...extra });
  return add(s, { kind: 'opening', date: '2026-11-01', accountId: 'acc_card', amount: -p(owed) });
}

test('a debt entered as an amount owed reduces net worth but is not spending or income', () => {
  const s = newState();
  add(s, { kind: 'opening', date: '2026-04-06', accountId: 'acc_current', amount: p(2000) });
  withCard(s, 1200);
  const d = E.debtSummary(s, '2026-11-02');
  assert.equal(d.totalOwed, p(1200));
  assert.equal(d.debts[0].utilisation, 40);
  const pos = E.personalPosition(s, '2026-11-02');
  assert.equal(pos.debts, -p(1200));
  assert.equal(pos.netWorth, p(800));
  assert.equal(E.personalSpending(s, '2026-11-01', '2026-11-30').total, 0);
  assert.equal(E.incomePools(s).length, 0);
});

test('repayments reduce what is owed and are transfers, not spending', () => {
  const s = newState();
  add(s, { kind: 'opening', date: '2026-04-06', accountId: 'acc_current', amount: p(2000) });
  withCard(s, 1200);
  transfer(s, '2026-11-05', 'acc_current', 'acc_card', 100);
  const d = E.debtSummary(s, '2026-11-30');
  assert.equal(d.totalOwed, p(1100));
  assert.equal(d.repaidThisMonth, p(100));
  assert.equal(E.personalSpending(s, '2026-11-01', '2026-11-30').total, 0);
  assert.equal(E.personalPosition(s, '2026-11-30').netWorth, p(800), 'paying debt from cash leaves net worth unchanged');
});

test('card spending is counted once (when made), never again on repayment', () => {
  const s = newState();
  withCard(s, 0);
  expense(s, '2026-11-10', 80, { accountId: 'acc_card', merchant: 'Currys', categoryId: 'shopping', budgetCategoryId: 'discretionary' });
  expense(s, '2026-11-28', 22.5, { accountId: 'acc_card', merchant: 'Barclaycard', categoryId: 'debt_interest', budgetCategoryId: null });
  transfer(s, '2026-11-29', 'acc_current', 'acc_card', 80);
  const d = E.debtSummary(s, '2026-11-30').debts[0];
  assert.equal(d.owed, p(22.5));
  assert.equal(d.thisMonth.borrowed, p(80));
  assert.equal(d.thisMonth.interest, p(22.5));
  assert.equal(E.personalSpending(s, '2026-11-01', '2026-11-30').total, p(102.5));
  assert.equal(E.budgetMonth(s, '2026-11').rows.find((r) => r.id === 'discretionary').actual, p(80));
});

test('statement balance update sets the amount owed (negative valuation allowed only on debts)', () => {
  const s = newState();
  withCard(s, 1200);
  add(s, { kind: 'valuation', date: '2026-11-20', accountId: 'acc_card', amount: -p(1234.56) });
  assert.equal(E.debtSummary(s, '2026-11-30').totalOwed, p(1234.56));
  assert.ok(E.validateTxn(s, { kind: 'valuation', date: '2026-11-20', accountId: 'acc_t212', amount: -100 }).length, 'not allowed on an investment');
});

test('payoff estimate matches the amortisation formula', () => {
  // £2,000 at 24% APR (2%/month) paying £100: n = -ln(1-0.4)/ln(1.02) = 25.8 months
  const n = E.payoffMonths(p(2000), p(100), 24);
  assert.ok(Math.abs(n - 25.796) < 0.01);
  assert.equal(E.payoffMonths(p(2000), p(40), 24), null, '£40 does not cover £40 interest');
  assert.equal(E.payoffMonths(p(1000), p(100), 0), 10);
  const s = newState();
  withCard(s, 2000);
  const d = E.debtSummary(s, '2026-11-02').debts[0];
  assert.equal(d.payoffMonths, 26);
  assert.equal(d.payoffMonth, '2029-01');
  assert.equal(d.monthlyInterest, p(40));
  assert.ok(Math.abs(d.interestToPayoff - p(579.6)) < p(1));
});

test('flags a missing payment after the due day and payments that never clear the debt', () => {
  const s = newState();
  withCard(s, 2000);
  assert.equal(E.debtSummary(s, '2026-11-04').debts[0].flags.length, 0);
  assert.ok(E.debtSummary(s, '2026-11-06').debts[0].flags.some((f) => f.includes('No payment of £100.00')));
  transfer(s, '2026-11-05', 'acc_current', 'acc_card', 100);
  assert.equal(E.debtSummary(s, '2026-11-06').debts[0].flags.length, 0);
  s.config.accounts.find((a) => a.id === 'acc_card').payment = p(30);
  assert.ok(E.debtSummary(s, '2026-11-06').debts[0].flags.some((f) => f.includes('does not cover the interest')));
});

test('editing a debt and correcting its starting balance recalculates everything', () => {
  const s = newState();
  add(s, { kind: 'opening', date: '2026-04-06', accountId: 'acc_current', amount: p(2000) });
  const o = withCard(s, 1200);
  replace(s, E.editTxn(o, { amount: -p(1500) }, '2026-12-01T00:00:00Z', 'Typo in starting balance'));
  assert.equal(E.debtSummary(s, '2026-11-30').totalOwed, p(1500));
  assert.equal(E.personalPosition(s, '2026-11-30').netWorth, p(500));
  s.config.accounts.find((a) => a.id === 'acc_card').rate = 0;
  assert.equal(E.debtSummary(s, '2026-11-30').debts[0].payoffMonths, 15);
  assert.equal(s.txns.find((t) => t.id === o.id).history.at(-1).before.amount, -p(1200));
});

test('a paid-off debt can be archived: hidden now, history kept, still searchable', () => {
  const s = newState();
  withCard(s, 100);
  transfer(s, '2026-11-05', 'acc_current', 'acc_card', 100);
  s.config.accounts.find((a) => a.id === 'acc_card').archived = true;
  assert.equal(E.debtSummary(s, '2026-11-30').debts.length, 0);
  assert.equal(E.debtSummary(s, '2026-11-30', { includeArchived: true }).debts[0].owed, 0);
  assert.ok(E.search(E.buildIndex(s), 'Barclaycard').some((r) => r.type === 'account' && r.archived && r.section === 'Debts'));
});

test('saved settings from the first version gain the Debts section without losing anything', () => {
  const old = E.defaultConfig();
  old.version = 1;
  old.nav = old.nav.filter((n) => n.id !== 'debts');
  old.personalCategories = old.personalCategories.filter((c) => c.id !== 'debt_interest');
  old.budget.categories[0].name = 'My renamed travel';
  const m = E.migrateConfig(old);
  assert.equal(m.version, 3);
  assert.equal(m.nav[m.nav.findIndex((n) => n.id === 'personal') + 1].id, 'debts');
  assert.ok(m.personalCategories.some((c) => c.id === 'debt_interest'));
  assert.equal(m.budget.categories[0].name, 'My renamed travel');
  assert.deepEqual(E.migrateConfig(m), m, 'running it again changes nothing');
});

test('records dated before an opening balance count as spending but do not double-count the balance', () => {
  const s = newState('2026-11-01');
  add(s, { kind: 'opening', date: '2026-11-01', accountId: 'acc_current', amount: p(1500) });
  expense(s, '2026-10-20', 40, { merchant: 'Backdated', categoryId: 'food_shop', budgetCategoryId: 'food' });
  expense(s, '2026-11-03', 10, { merchant: 'After' });
  assert.equal(E.accountBalance(s, 'acc_current', '2026-11-30'), p(1490), 'October is already inside the £1,500');
  assert.equal(E.personalSpending(s, '2026-10-01', '2026-10-31').total, p(40), 'still counted as October spending');
  // Same for a debt: a statement or payment dated before the debt's starting balance
  withCard(s, 1200, {});
  s.txns.find((t) => t.kind === 'opening' && t.accountId === 'acc_card').date = '2026-12-18';
  add(s, { kind: 'valuation', date: '2026-12-07', accountId: 'acc_card', amount: -p(1150) });
  transfer(s, '2026-12-05', 'acc_current', 'acc_card', 100);
  assert.equal(E.debtSummary(s, '2026-12-20').totalOwed, p(1200), 'the starting balance on 18 Dec already reflects them');
  add(s, { kind: 'valuation', date: '2026-12-19', accountId: 'acc_card', amount: -p(1180) });
  assert.equal(E.debtSummary(s, '2026-12-20').totalOwed, p(1180));
});

test('a balance update then a repayment on the same day: the repayment counts (reported case)', () => {
  const s = newState('2026-12-01');
  add(s, { kind: 'opening', date: '2026-12-01', accountId: 'acc_current', amount: p(1000) });
  s.config.accounts.push({ id: 'acc_od', name: 'NatWest overdraft', type: 'debt', owner: 'personal', archived: false, debtType: 'overdraft' });
  add(s, { kind: 'opening', date: '2026-12-20', accountId: 'acc_od', amount: -p(800) });
  add(s, { kind: 'valuation', date: '2026-12-23', accountId: 'acc_od', amount: -p(750) });
  transfer(s, '2026-12-23', 'acc_current', 'acc_od', 50);
  assert.equal(E.debtSummary(s, '2026-12-23').totalOwed, p(700));
  // and the other way round: repayment first, then the new balance from the bank app (which includes it)
  add(s, { kind: 'valuation', date: '2026-12-23', accountId: 'acc_od', amount: -p(690) });
  assert.equal(E.debtSummary(s, '2026-12-23').totalOwed, p(690));
});

test('debts: Natwest overdraft — balance entered £526.85, then £50 repayment = £476.85, and the card says so', () => {
  const s = newState('2026-11-01');
  s.config.accounts.push({ id: 'acc_nw', name: 'Natwest', type: 'debt', debtType: 'overdraft', owner: 'personal', archived: false });
  add(s, { kind: 'opening', date: '2026-12-17', accountId: 'acc_nw', amount: -p(600) });
  add(s, { kind: 'valuation', date: '2026-12-23', accountId: 'acc_nw', amount: -p(526.85) });
  let x = E.debtSummary(s, '2026-12-23').debts.find((d) => d.account.id === 'acc_nw');
  assert.equal(x.owed, p(526.85)); assert.equal(x.lastEntered.owed, p(526.85)); assert.equal(x.changeSinceEntered, 0);
  transfer(s, '2026-12-23', 'acc_current', 'acc_nw', 50);
  x = E.debtSummary(s, '2026-12-23').debts.find((d) => d.account.id === 'acc_nw');
  assert.equal(x.owed, p(476.85)); assert.equal(x.changeSinceEntered, -p(50));
  transfer(s, '2026-12-28', 'acc_current', 'acc_nw', 26.85);
  assert.equal(E.debtSummary(s, '2026-12-31').debts.find((d) => d.account.id === 'acc_nw').owed, p(450));
  add(s, { kind: 'valuation', date: '2026-12-30', accountId: 'acc_nw', amount: -p(455) }); // newer update is the new state
  assert.equal(E.debtSummary(s, '2026-12-31').debts.find((d) => d.account.id === 'acc_nw').owed, p(455));
});
