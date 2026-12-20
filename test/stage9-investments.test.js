// Trading 212: deposits are kept separate from net gain/loss.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, add, p, transfer, E } from './helpers.js';

function t212() {
  const s = newState('2026-10-01');
  add(s, { kind: 'opening', date: '2026-10-01', accountId: 'acc_t212', amount: p(4100) });
  transfer(s, '2026-10-02', 'acc_current', 'acc_t212', 645);
  add(s, { kind: 'valuation', date: '2026-10-31', accountId: 'acc_t212', amount: p(4900) });
  transfer(s, '2026-11-02', 'acc_current', 'acc_t212', 645);
  add(s, { kind: 'valuation', date: '2026-11-30', accountId: 'acc_t212', amount: p(5600) });
  return s;
}

test('deposits, value and net gain are separate figures', () => {
  const s = t212();
  const x = E.investmentSummary(s, 'acc_t212', '2026-11-30');
  assert.equal(x.starting, p(4100));
  assert.equal(x.deposits, p(1290));
  assert.equal(x.netDeposits, p(1290));
  assert.equal(x.value, p(5600));
  assert.equal(x.invested, p(5390));
  assert.equal(x.gain, p(210));
  assert.equal(x.gainPct, 3.9);
  assert.equal(x.valueIsEstimate, false);
  assert.equal(E.incomePools(s).length, 0, 'a gain is not income');
});

test('gain for each valuation period, this month and this tax year', () => {
  const s = t212();
  const x = E.investmentSummary(s, 'acc_t212', '2026-11-30');
  assert.deepEqual(x.history.map((h) => [h.date, h.deposited, h.gain]), [['2026-10-31', p(645), p(155)], ['2026-11-30', p(645), p(55)]]);
  assert.equal(x.gainThisMonth, p(55));
  assert.equal(x.gainThisTaxYear, p(210));
  assert.equal(E.gainBetween(s, 'acc_t212', '2026-10-31', '2026-11-30'), p(55));
});

test('a deposit after the last valuation raises the value estimate, not the gain', () => {
  const s = t212();
  transfer(s, '2026-12-02', 'acc_current', 'acc_t212', 645);
  const x = E.investmentSummary(s, 'acc_t212', '2026-12-05');
  assert.equal(x.value, p(6245));
  assert.equal(x.gain, p(210));
  assert.equal(x.valueIsEstimate, true);
  assert.equal(x.gainThisMonth, 0);
});

test('withdrawals reduce deposits; a fall in value shows as a loss', () => {
  const s = t212();
  transfer(s, '2026-12-03', 'acc_t212', 'acc_current', 200);
  add(s, { kind: 'valuation', date: '2026-12-31', accountId: 'acc_t212', amount: p(5000) });
  const x = E.investmentSummary(s, 'acc_t212', '2026-12-31');
  assert.equal(x.withdrawals, p(200));
  assert.equal(x.netDeposits, p(1090));
  assert.equal(x.gain, p(5000 - 4100 - 1090));
  assert.ok(x.gain < 0);
  assert.equal(x.gainThisMonth, p(5000 - 5600 + 200));
});

test('dividends paid into the account count as gain, not deposits', () => {
  const s = t212();
  add(s, { kind: 'interest', date: '2026-12-10', accountId: 'acc_t212', amount: p(12) });
  const x = E.investmentSummary(s, 'acc_t212', '2026-12-10');
  assert.equal(x.dividends, p(12));
  assert.equal(x.netDeposits, p(1290));
  assert.equal(x.gain, p(222));
});

test('lifetime gain when you enter what you had deposited before the start date', () => {
  const s = t212();
  s.config.accounts.find((a) => a.id === 'acc_t212').depositedBefore = p(3800);
  const x = E.investmentSummary(s, 'acc_t212', '2026-11-30');
  assert.equal(x.lifetimeDeposited, p(5090));
  assert.equal(x.lifetimeGain, p(510));
  assert.equal(x.lifetimeGainPct, 10);
  assert.equal(x.gain, p(210), 'gain since start is unchanged');
});

test('position and comparisons carry the investment gain separately from deposits', () => {
  const s = t212();
  const f = E.positionFigures(s, '2026-11-30');
  assert.equal(f['pos.investments'], p(5600));
  assert.equal(f['pos.investGain'], p(210));
  const per = E.periodFigures(s, '2026-11-01', '2026-11-30');
  assert.equal(per['investments.contributions'], p(645));
  assert.equal(per['investments.gain'], p(55));
});
