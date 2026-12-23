// PAYE is taxed at source: on its own it never creates a self-assessment bill or a reserve.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, add, p, paye, lime, bizExp, E } from './helpers.js';

const R = E.DEFAULT_TAX_RULES['2026/27'];
const calc = (inp, settings = {}) => E.computeTax(R, { offsetTradingLosses: false, payVoluntaryClass2: false, ...settings }, { payeGross: 0, payeTax: 0, payeNI: 0, bizProfits: {}, otherSE: 0, otherTaxable: 0, savings: 0, ...inp });

test('the reported case: Marston pay entered, Van at a loss, ATM nothing — no tax to reserve', () => {
  const s = newState('2026-12-01');
  add(s, { kind: 'opening_tax', date: '2026-12-01', taxYear: '2026/27', payeGross: p(19600), payeTax: 0, payeNI: 0 }); // tax box left blank
  paye(s, '2026-12-19', 1912.4, 2450, 0, 0); // take-home + gross, no tax entered
  lime(s, '2026-12-05', 200); bizExp(s, 'van', '2026-12-06', 640, 'van_rental'); // Van loss
  const tp = E.taxPosition(s, '2026/27', '2026-12-23');
  assert.equal(tp.toDate.tradingProfit, 0);
  assert.equal(tp.toDate.additionalIncomeTax, 0);
  assert.equal(tp.forecast.additionalIncomeTax, 0);
  assert.equal(tp.forecast.class4, 0);
  assert.equal(tp.forecast.selfAssessment, 0);
  assert.equal(tp.recommendedReserveNow, 0);
});

test('only the extra tax from business profit is due, stacked on top of salary', () => {
  assert.equal(calc({ payeGross: p(30000), bizProfits: { van: p(5000) } }).additionalIncomeTax, p(1000));
  // £48k salary + £5k profit: £2,270 at 20% and £2,730 at 40%
  const r = calc({ payeGross: p(48000), bizProfits: { van: p(5000) } });
  assert.equal(r.additionalIncomeTax, p(454 + 1092));
  assert.equal(r.class4, 0, '£5k profit is below the Class 4 threshold');
  assert.equal(calc({ payeGross: p(48000), payeTax: 0, bizProfits: { van: p(-3000), atm: 0 } }).selfAssessment, 0, 'a loss never creates a bill');
});

test('settled-at-source does not depend on the PAYE tax you typed in', () => {
  const a = calc({ payeGross: p(30000), payeTax: 0, bizProfits: { van: p(5000) } });
  const b = calc({ payeGross: p(30000), payeTax: p(3486), bizProfits: { van: p(5000) } });
  assert.equal(a.additionalIncomeTax, b.additionalIncomeTax);
  assert.equal(a.taxOnPayeAlone, p(3486));
});

test('optional reconcile mode checks against recorded PAYE tax (e.g. a wrong tax code)', () => {
  const r = calc({ payeGross: p(30000), payeTax: p(3000), bizProfits: {} }, { payeSettledAtSource: false });
  assert.equal(r.additionalIncomeTax, p(486), 'underpaid through PAYE by £486');
  const over = calc({ payeGross: p(30000), payeTax: p(3600), bizProfits: {} }, { payeSettledAtSource: false });
  assert.equal(over.additionalIncomeTax, -p(114), 'overpaid: a refund, shown as negative');
});

test('year-to-date figures from the latest payslip replace summed figures', () => {
  const s = newState('2026-11-01');
  add(s, { kind: 'opening_tax', date: '2026-11-01', taxYear: '2026/27', payeGross: p(17150), payeTax: p(916), payeNI: p(366) });
  paye(s, '2026-11-28', 1912.4, 2450, 280.5, 117.6);
  paye(s, '2026-12-19', 1912.4, 2450, 280.5, 117.6, { ytdGross: p(22050), ytdTax: p(1477), ytdNI: p(601.2) });
  let ti = E.taxInputs(s, '2026/27', '2026-12-23');
  assert.equal(ti.payeFromYtd, true);
  assert.equal(ti.figures.payeGross, p(22050));
  assert.equal(ti.figures.payeTax, p(1477));
  paye(s, '2027-01-28', 1912.4, 2450, 280.5, 117.6);
  ti = E.taxInputs(s, '2026/27', '2027-01-31');
  assert.equal(ti.figures.payeGross, p(22050 + 2450), 'later payslips are added on top');
});

test('flags a period gross that looks like a year-to-date figure', () => {
  const s = newState();
  const t = paye(s, '2026-12-19', 1912.4, 22050, 280.5, 117.6);
  const ti = E.taxInputs(s, '2026/27', '2026-12-23');
  assert.deepEqual(ti.ytdSuspects, [t.id]);
});
