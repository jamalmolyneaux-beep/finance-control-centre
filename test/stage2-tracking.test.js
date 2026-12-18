// Stage 2: budget, personal spending, Marston, Van, ATM, savings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, add, replace, p, paye, lime, bizExp, expense, transfer, allocate, E } from './helpers.js';

const M = '2026-11';

test('budget total is derived from categories and updates immediately (spec tests 1, 2)', () => {
  const s = newState();
  assert.equal(E.budgetTotal(s.config, M), p(3000));
  const cats = s.config.budget.categories;
  const i = cats.findIndex((c) => c.id === 'food');
  cats[i] = E.setTarget(cats[i], M, p(400)); // +£100
  const j = cats.findIndex((c) => c.id === 'discretionary');
  cats[j] = E.setTarget(cats[j], M, p(200)); // -£50
  assert.equal(E.budgetTotal(s.config, M), p(3050));
  assert.equal(E.budgetTotal(s.config, '2026-10'), p(3000), 'earlier months keep their targets');
  cats.push({ ...cats[0], id: 'pet', name: 'Pet food', targetHistory: [{ from: M, amount: p(60), included: true }], createdFrom: M });
  assert.equal(E.budgetTotal(s.config, M), p(3110));
  const bm = E.budgetMonth(s, M);
  assert.equal(bm.totals.target, p(3110));
  assert.equal(bm.totals.remainingToFund, p(3110));
  cats.find((c) => c.id === 'pet').archivedFrom = '2026-12';
  assert.equal(E.budgetTotal(s.config, '2026-12'), p(3050));
});

test('excluding a category from the budget changes the total without deleting it', () => {
  const s = newState();
  const cats = s.config.budget.categories;
  const i = cats.findIndex((c) => c.id === 'spotify');
  cats[i] = E.setTarget(cats[i], M, p(10), false);
  assert.equal(E.budgetTotal(s.config, M), p(2990));
});

test('archiving a category keeps its historic transactions (spec: removal must not delete history)', () => {
  const s = newState();
  expense(s, '2026-10-10', 10, { merchant: 'Spotify', categoryId: 'spotify', budgetCategoryId: 'spotify' });
  s.config.budget.categories.find((c) => c.id === 'spotify').archivedFrom = '2026-11';
  const oct = E.budgetMonth(s, '2026-10');
  assert.equal(oct.rows.find((r) => r.id === 'spotify').actual, p(10));
  assert.equal(E.budgetTotal(s.config, '2026-10'), p(3000));
  assert.equal(E.budgetTotal(s.config, M), p(2990));
  assert.equal(s.txns.length, 1);
});

test('budget funds progressively as money arrives; allocation is not spending (spec test 11)', () => {
  const s = newState();
  const pay = paye(s, '2026-11-01', 1000, 1250, 150, 100);
  allocate(s, M, pay.id, [['food', 300], ['marston_travel', 310], ['mum', 200], ['phone', 50], ['spotify', 10], ['gym', 40], ['haircut', 25], ['hair_retwist', 65]]);
  let bm = E.budgetMonth(s, M);
  assert.equal(bm.totals.funded, p(1000));
  assert.equal(bm.totals.remainingToFund, p(2000));
  assert.equal(bm.totals.actual, 0, 'allocating £300 to food does not mean £300 was spent');
  const food = bm.rows.find((r) => r.id === 'food');
  assert.equal(food.status, 'funded');
  assert.equal(bm.rows.find((r) => r.id === 'hair_retwist').status, 'partial');
  assert.equal(bm.rows.find((r) => r.id === 't212').status, 'unfunded');
  assert.equal(bm.totals.fundingPct, 33.3);
  const v = lime(s, '2026-11-13', 600, { taxSetAside: p(90), costSetAside: p(60) });
  assert.equal(E.personalAvailable(s, v), p(450), 'business turnover is not personal money: costs and tax come off first');
  allocate(s, M, v.id, [['chase', 300], ['lloyds', 150]]);
  bm = E.budgetMonth(s, M);
  assert.equal(bm.totals.funded, p(1450));
  assert.equal(bm.totals.remainingToFund, p(1550));
  expense(s, '2026-11-14', 42.5, { merchant: 'Tesco', categoryId: 'food_shop', budgetCategoryId: 'food' });
  bm = E.budgetMonth(s, M);
  const f2 = bm.rows.find((r) => r.id === 'food');
  assert.equal(f2.actual, p(42.5));
  assert.equal(f2.unspentAllocated, p(257.5));
});

test('the same money cannot be allocated twice', () => {
  const s = newState();
  const pay = paye(s, '2026-11-01', 500, null, 0, 0);
  allocate(s, M, pay.id, [['food', 300]]);
  const second = E.createTxn({ kind: 'allocation', date: '2026-11-02', month: M, sourceId: pay.id, lines: [{ categoryId: 'mum', amount: p(250) }] });
  const errs = E.validateTxn(s, second);
  assert.ok(errs.some((e) => e.includes('more than is available')));
  const ok = E.createTxn({ kind: 'allocation', date: '2026-11-02', month: M, sourceId: pay.id, lines: [{ categoryId: 'mum', amount: p(200) }] });
  assert.deepEqual(E.validateTxn(s, ok), []);
});

test('PAYE: net pay funds the budget, gross and tax deducted go to the tax calc (spec test 10)', () => {
  const s = newState();
  const t = paye(s, '2026-11-28', 1850, 2400, 286, 150.4, { pension: p(113.6) });
  assert.equal(E.personalAvailable(s, t), p(1850));
  const ti = E.taxInputs(s, '2026/27', '2026-11-30');
  assert.equal(ti.figures.payeGross, p(2400));
  assert.equal(ti.figures.payeTax, p(286));
  assert.equal(E.unmovedTaxSetAside(s, '2026-04-06', '2026-11-30'), 0, 'no extra tax reserve is taken from PAYE net pay');
});

test('allocation follows the priority order, then the 80/10/10 surplus rule (spec test 14)', () => {
  const s = newState();
  let prop = E.proposeAllocation(s, M, p(1000));
  const first = prop.lines.map((l) => l.categoryId);
  assert.deepEqual(first.slice(0, 3), ['marston_travel', 'food', 'mum'], 'essentials first');
  assert.ok(!first.includes('t212'));
  prop = E.proposeAllocation(s, M, p(3500));
  assert.equal(prop.surplusApplied, true);
  const sur = prop.lines.filter((l) => l.surplus);
  assert.deepEqual(sur.map((l) => [l.categoryId, l.amount]), [['t212', p(400)], ['mum', p(50)], ['discretionary', p(50)]]);
  assert.equal(prop.unallocated, 0);
  const order = prop.lines.filter((l) => !l.surplus).map((l) => l.categoryId);
  assert.ok(order.indexOf('atm_funding') < order.indexOf('chase') && order.indexOf('chase') < order.indexOf('t212') && order.indexOf('t212') < order.indexOf('discretionary'));
  // pennies are not lost to rounding
  const odd = E.proposeAllocation(s, M, p(3000) + 333);
  assert.equal(odd.lines.filter((l) => l.surplus).reduce((a, l) => a + l.amount, 0), 333);
  // rule can be switched off
  s.config.surplusRule.enabled = false;
  prop = E.proposeAllocation(s, M, p(3500));
  assert.equal(prop.surplusApplied, false);
  assert.equal(prop.unallocated, p(500));
});

test('surplus only applies once the budget is fully funded, after earlier funding', () => {
  const s = newState();
  const pay = paye(s, '2026-11-01', 2900, null, 0, 0);
  const pr = E.proposeAllocation(s, M, p(2900));
  allocate(s, M, pay.id, pr.lines.map((l) => [l.categoryId, l.amount / 100]));
  const pr2 = E.proposeAllocation(s, M, p(300));
  assert.equal(pr2.lines.filter((l) => !l.surplus).reduce((a, l) => a + l.amount, 0), p(100));
  assert.equal(pr2.lines.filter((l) => l.surplus).reduce((a, l) => a + l.amount, 0), p(200));
});

test('carry-forward rolls shortfalls into next month only where enabled', () => {
  const s = newState('2026-10-01');
  s.config.budget.categories.find((c) => c.id === 'chase').carryForward = true;
  const pay = paye(s, '2026-10-01', 100, null, 0, 0);
  allocate(s, '2026-10', pay.id, [['chase', 100]]);
  const nov = E.budgetMonth(s, M);
  const chase = nov.rows.find((r) => r.id === 'chase');
  assert.equal(chase.carried, p(200));
  assert.equal(chase.target, p(500));
  assert.equal(nov.rows.find((r) => r.id === 'lloyds').carried, 0);
  assert.equal(nov.totals.target, p(3000), 'base total unchanged');
  assert.equal(nov.totals.effectiveTarget, p(3200));
  const oct = E.budgetMonth(s, '2026-10');
  assert.equal(oct.rows.find((r) => r.id === 'chase').remainingToFund, p(200), 'October keeps its historical shortfall');
});

test('personal spending stays separate from business expenses (spec test 3)', () => {
  const s = newState();
  expense(s, '2026-11-03', 18, { merchant: 'Nandos', categoryId: 'eating_out' });
  bizExp(s, 'van', '2026-11-03', 55, 'fuel');
  assert.equal(E.personalSpending(s, '2026-11-01', '2026-11-30').total, p(18));
  assert.equal(E.businessPL(s, 'van', '2026-11-01', '2026-11-30').expenses, p(55));
  assert.equal(E.businessPL(s, 'atm', '2026-11-01', '2026-11-30').expenses, 0);
  const bm = E.budgetMonth(s, M);
  assert.equal(bm.totals.unbudgetedSpending, p(18), 'spending outside any budget category is recorded, not forced in');
});

test('weekly Lime payments feed Van revenue and profit (spec test 4)', () => {
  const s = newState();
  lime(s, '2026-11-06', 420);
  lime(s, '2026-11-13', 515.25, { breakdown: { moves: p(300), retrievals: p(150), streetMoves: p(65.25) } });
  add(s, { kind: 'biz_income', businessId: 'van', clientId: 'relay', workType: 'relay', date: '2026-11-15', accountId: 'acc_van', amount: p(95), fees: p(5) });
  bizExp(s, 'van', '2026-11-10', 220, 'van_rental');
  bizExp(s, 'van', '2026-11-11', 60, 'fuel');
  const pl = E.businessPL(s, 'van', '2026-11-01', '2026-11-30');
  assert.equal(pl.revenue, p(420 + 515.25 + 100));
  assert.equal(pl.expenses, p(220 + 60 + 5));
  assert.equal(pl.profit, p(1035.25 - 285));
  assert.equal(pl.byClient.lime, p(935.25));
  assert.equal(pl.byWorkType.relay, p(100));
  assert.equal(E.accountBalance(s, 'acc_van', '2026-11-30'), p(420 + 515.25 + 95 - 280));
  const weeks = E.businessSeries(s, 'van', 'week', '2026-11-01', '2026-11-30');
  assert.ok(weeks.find((w) => w.key === '2026-11-13').revenue === p(515.25));
});

test('Van and ATM management accounts stay independent (spec test 7)', () => {
  const s = newState();
  lime(s, '2026-11-06', 400);
  add(s, { kind: 'biz_income', businessId: 'atm', workType: 'funded_payout', date: '2026-11-07', accountId: 'acc_atm', amount: p(1200) });
  bizExp(s, 'atm', '2026-11-02', 150, 'challenges', 'review');
  const van = E.businessPL(s, 'van', '2026-11-01', '2026-11-30');
  const atm = E.businessPL(s, 'atm', '2026-11-01', '2026-11-30');
  assert.equal(van.revenue, p(400)); assert.equal(van.expenses, 0);
  assert.equal(atm.revenue, p(1200)); assert.equal(atm.expenses, p(150));
  assert.equal(atm.reviewCount, 1);
  assert.equal(E.personalAvailable(s, s.txns[1]), 0, 'ATM income is retained in ATM by default');
});

test('ATM £400 capital: in the budget, not personal spending, not an ATM expense (spec test 15)', () => {
  const s = newState();
  add(s, { kind: 'opening', date: '2026-04-06', accountId: 'acc_current', amount: p(2000) });
  transfer(s, '2026-11-01', 'acc_current', 'acc_atm', 400);
  const bm = E.budgetMonth(s, M);
  assert.equal(bm.rows.find((r) => r.id === 'atm_funding').actual, p(400), 'counts against the ATM budget line');
  assert.equal(E.personalSpending(s, '2026-11-01', '2026-11-30').total, 0);
  assert.equal(E.businessPL(s, 'atm', '2026-11-01', '2026-11-30').expenses, 0);
  assert.equal(E.businessPL(s, 'atm', '2026-11-01', '2026-11-30').revenue, 0);
  const led = E.atmLedger(s, '2026-11-30');
  assert.equal(led.capitalIntroduced, p(400));
  assert.equal(led.internalBalance, p(400));
  const pos = E.personalPosition(s, '2026-11-30');
  assert.equal(pos.netWorth, p(1600), 'ATM capital is not personal liquid savings');
  assert.equal(pos.business.atm, p(400));
});

test('ATM entitlements: 10% of payouts, set against internal capital first, then payable', () => {
  const s = newState();
  add(s, { kind: 'opening', date: '2026-04-06', accountId: 'acc_current', amount: p(5000) });
  transfer(s, '2026-10-01', 'acc_current', 'acc_atm', 400);
  add(s, { kind: 'biz_income', businessId: 'atm', workType: 'funded_payout', date: '2026-10-20', accountId: 'acc_atm', amount: p(3000) });
  let led = E.atmLedger(s, '2026-10-31');
  assert.equal(led.payoutEntitlements, p(300));
  assert.equal(led.allocatedAgainstCapital, p(300));
  assert.equal(led.internalBalance, p(100));
  assert.equal(led.entitlementsPayable, 0);
  add(s, { kind: 'biz_income', businessId: 'atm', workType: 'funded_payout', date: '2026-11-20', accountId: 'acc_atm', amount: p(2000) });
  led = E.atmLedger(s, '2026-11-30');
  assert.equal(led.internalBalance, 0, 'internal balance cleared');
  assert.equal(led.entitlementsPayable, p(100));
  transfer(s, '2026-11-25', 'acc_atm', 'acc_current', 100, { purpose: 'entitlement' });
  led = E.atmLedger(s, '2026-11-30');
  assert.equal(led.entitlementsPayable, 0);
  assert.equal(led.entitlementsPaid, p(100));
  assert.equal(led.availableCapital, p(400 + 3000 + 2000 - 100));
});

test('ATM live participation uses realised profit above the high-water mark, only above £100k', () => {
  const s = newState('2026-09-01');
  add(s, { kind: 'opening', date: '2026-09-01', accountId: 'acc_atm_live', amount: p(98000) });
  const live = (date, amt) => add(s, { kind: 'biz_income', businessId: 'atm', workType: 'live_realised', date, accountId: 'acc_atm_live', amount: p(amt) });
  live('2026-09-15', 1000);   // capital 99,000: below threshold
  live('2026-10-15', 3000);   // capital 102,000: eligible; cum 4000, hwm 1000 -> 3000 above
  live('2026-11-15', -2000);  // loss: nothing
  live('2026-12-15', 2500);   // cum 4500 vs hwm 4000 -> 500 above
  // Unrealised gains on an open position are recorded as a valuation, never as income
  add(s, { kind: 'valuation', date: '2026-12-31', accountId: 'acc_t212', amount: p(0) });
  const rows = E.atmMonthly(s, '2026-12');
  const by = Object.fromEntries(rows.map((r) => [r.month, r]));
  assert.equal(by['2026-09'].eligible, false); assert.equal(by['2026-09'].entitlement, 0); assert.equal(by['2026-09'].hwmAfter, p(1000));
  assert.equal(by['2026-10'].eligible, true); assert.equal(by['2026-10'].eligibleProfit, p(3000)); assert.equal(by['2026-10'].entitlement, p(600)); assert.equal(by['2026-10'].retained, p(2400));
  assert.equal(by['2026-11'].entitlement, 0); assert.equal(by['2026-11'].hwmAfter, p(4000));
  assert.equal(by['2026-12'].eligibleProfit, p(500)); assert.equal(by['2026-12'].entitlement, p(100));
  s.config.atm.livePct = 25; // editable
  assert.equal(E.atmMonthly(s, '2026-12').find((r) => r.month === '2026-10').entitlement, p(750));
});

test('unrealised portfolio gains are never income', () => {
  const s = newState();
  transfer(s, '2026-11-01', 'acc_current', 'acc_t212', 645);
  add(s, { kind: 'valuation', date: '2026-11-30', accountId: 'acc_t212', amount: p(700) });
  const b = E.balances(s, '2026-11-30').acc_t212;
  assert.equal(b.balance, p(700)); assert.equal(b.gains, p(55));
  const pf = E.periodFigures(s, '2026-11-01', '2026-11-30');
  assert.equal(pf['personal.available'], 0);
  assert.equal(pf['investments.contributions'], p(645));
  assert.equal(E.taxInputs(s, '2026/27', '2026-11-30').figures.otherTaxable, 0);
});

test('£5,000 savings threshold proposes a change and applies only after confirmation (spec test 13)', () => {
  const s = newState();
  add(s, { kind: 'opening', date: '2026-04-06', accountId: 'acc_chase', amount: p(3000) });
  add(s, { kind: 'opening', date: '2026-04-06', accountId: 'acc_lloyds', amount: p(1500) });
  let prop = E.savingsRuleProposal(s, '2026-11-30');
  assert.equal(prop.reached, false);
  transfer(s, '2026-11-15', 'acc_current', 'acc_natwest', 500);
  prop = E.savingsRuleProposal(s, '2026-11-30');
  assert.equal(prop.reached, true);
  assert.equal(prop.freed, p(350));
  assert.equal(prop.investment.before, p(645));
  assert.equal(prop.investment.after, p(995));
  assert.equal(E.budgetTotal(s.config, '2026-12'), p(3000), 'nothing changes until confirmed');
  assert.equal(E.baseTarget(s.config.budget.categories.find((c) => c.id === 't212'), '2026-12'), p(645));
  s.config = E.applySavingsRule(s.config, prop, '2026-12');
  const t = (id, m) => E.baseTarget(s.config.budget.categories.find((c) => c.id === id), m);
  assert.equal(t('chase', '2026-12'), p(150)); assert.equal(t('lloyds', '2026-12'), p(125)); assert.equal(t('natwest', '2026-12'), p(75));
  assert.equal(t('t212', '2026-12'), p(995));
  assert.equal(t('chase', '2026-11'), p(300), 'November is preserved');
  assert.equal(E.budgetTotal(s.config, '2026-12'), p(3000));
  assert.equal(s.config.savingsRule.status, 'applied');
  const ef = E.emergencyFund(s, '2026-11-30');
  assert.equal(ef.current, p(5000)); assert.equal(ef.pct, 100);
});

test('tax set aside on income is not counted as available personal cash', () => {
  const s = newState();
  add(s, { kind: 'biz_income', businessId: 'van', clientId: 'lime', workType: 'lime_weekly', date: '2026-11-06', accountId: 'acc_current', amount: p(500), taxSetAside: p(100) });
  let pos = E.personalPosition(s, '2026-11-30', '2026-04-06');
  assert.equal(pos.cash, p(500));
  assert.equal(pos.availableCash, p(400));
  transfer(s, '2026-11-07', 'acc_current', 'acc_tax', 100);
  pos = E.personalPosition(s, '2026-11-30', '2026-04-06');
  assert.equal(pos.availableCash, p(400));
  assert.equal(pos.taxReserve, p(100));
});
