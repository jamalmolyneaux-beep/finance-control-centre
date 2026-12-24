// Lime pays after deducting the weekly van rental.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, add, p, lime, bizExp, E } from './helpers.js';

test('Lime payment after van rental: earned is revenue, rental is a Van cost, cash and personal money use what was paid', () => {
  const s = newState('2026-11-01');
  const before = E.balances(s, '2026-12-31').acc_van?.balance || 0;
  lime(s, '2026-12-07', 450, { vanRental: p(250), releaseToPersonal: true }); // Lime earned 700, kept 250 rental, paid 450
  lime(s, '2026-12-14', 500, { vanRental: p(250), releaseToPersonal: true });
  const pl = E.businessPL(s, 'van', '2026-12-01', '2026-12-31');
  assert.equal(pl.revenue, p(1450), 'earnings before rental');
  assert.equal(pl.rentalDeducted, p(500));
  assert.equal(pl.byCategory.van_rental, p(500), 'shown under Van rental');
  assert.equal(pl.expenses, p(500));
  assert.equal(pl.profit, p(950), 'profit = what was paid to you');
  assert.equal(pl.taxableProfit, p(950), 'rental is deductible');
  assert.equal(E.balances(s, '2026-12-31').acc_van.balance - before, p(950), 'only what Lime paid reaches the account');
  const l = E.limeSummary(s, '2026-12-01', '2026-12-31');
  assert.deepEqual([l.payments, l.earned, l.rental, l.paid], [2, p(1450), p(500), p(950)]);
  assert.equal(E.personalAvailable(s, s.txns.at(-1)), p(500), 'personal money is from the amount paid, not the earnings');
  const wk = E.businessSeries(s, 'van', 'week', '2026-12-01', '2026-12-14').find((w) => w.key === '2026-12-07');
  assert.deepEqual([wk.revenue, wk.expenses, wk.profit], [p(700), p(250), p(450)]);
  const d = E.describeTxn(s, s.txns.at(-1));
  assert.match(d.sub, /paid after £250\.00 van rental \(earned £750\.00\)/);
});

test('van rental paid yourself is an ordinary Van expense; no double counting with Lime', () => {
  const s = newState('2026-11-01');
  lime(s, '2026-12-07', 700);
  bizExp(s, 'van', '2026-12-08', 250, 'van_rental');
  const pl = E.businessPL(s, 'van', '2026-12-01', '2026-12-31');
  assert.deepEqual([pl.revenue, pl.expenses, pl.profit, pl.byCategory.van_rental, pl.rentalDeducted], [p(700), p(250), p(450), p(250), 0]);
});

test('van rental deduction cannot be negative; Van has weekly rental settings', () => {
  const s = newState('2026-11-01');
  const t = E.createTxn({ kind: 'biz_income', businessId: 'van', workType: 'lime_weekly', date: '2026-12-07', accountId: 'acc_van', amount: p(450), vanRental: -p(10) });
  assert.ok(E.validateTxn(s, t).some((e) => /Deductions/.test(e)));
  const van = E.defaultConfig().businesses.find((b) => b.id === 'van');
  assert.equal(van.rentalDeductedByLime, true);
  assert.ok('weeklyRental' in van);
});
