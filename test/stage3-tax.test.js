// Stage 3: provisional tax. Expected figures are worked by hand from 2026/27 England rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, add, p, paye, lime, bizExp, E } from './helpers.js';

const R = E.DEFAULT_TAX_RULES['2026/27'];
const S = { offsetTradingLosses: false, payVoluntaryClass2: false };
const calc = (inp) => E.computeTax(R, S, { payeGross: 0, payeTax: 0, payeNI: 0, bizProfits: {}, otherSE: 0, otherTaxable: 0, savings: 0, ...inp });

test('basic-rate taxpayer: PAYE + combined Van and ATM profits', () => {
  // £30k PAYE (£3,486 deducted) + Van £15k + ATM £5k
  const r = calc({ payeGross: p(30000), payeTax: p(3486), bizProfits: { van: p(15000), atm: p(5000) } });
  assert.equal(r.tradingProfit, p(20000));
  assert.equal(r.personalAllowance, p(12570));
  assert.equal(r.incomeTax, p(7486));            // (50,000 - 12,570) x 20%
  assert.equal(r.additionalIncomeTax, p(4000));  // PAYE already paid £3,486 (spec test 9)
  assert.equal(r.class4, p(445.8));              // (20,000 - 12,570) x 6%
  assert.equal(r.selfAssessment, p(4445.8));
  assert.equal(r.class2.credited, true);
});

test('profits are combined before tax, not taxed separately then added (spec test 8)', () => {
  const combined = calc({ payeGross: p(45000), bizProfits: { van: p(10000), atm: p(10000) } });
  // £65k non-savings: 37,700 @20% = 7,540; 14,730 @40% = 5,892
  assert.equal(combined.incomeTax, p(13432));
  const separate = calc({ payeGross: p(45000), bizProfits: { van: p(10000) } }).incomeTax + calc({ bizProfits: { atm: p(10000) } }).incomeTax;
  assert.notEqual(combined.incomeTax, separate, 'adding separate calculations would get it wrong');
  // Class 4 on combined £20k, not two separate £10k figures below the threshold
  assert.equal(combined.class4, p(445.8));
  assert.equal(calc({ bizProfits: { van: p(10000) } }).class4, 0);
});

test('higher and additional rate bands and the personal allowance taper', () => {
  const t = calc({ payeGross: p(110000) });
  assert.equal(t.personalAllowance, p(7570));
  assert.equal(t.incomeTax, p(7540 + 25892)); // taxable 102,430
  const a = calc({ payeGross: p(150000) });
  assert.equal(a.personalAllowance, 0);
  // 37,700@20 = 7,540; (125,140-37,700)=87,440@40 = 34,976; (150,000-125,140)=24,860@45 = 11,187
  assert.equal(a.incomeTax, p(7540 + 34976 + 11187));
  const c4 = calc({ bizProfits: { van: p(60000) } });
  assert.equal(c4.class4, p((50270 - 12570) * 0.06 + (60000 - 50270) * 0.02));
});

test('savings interest: personal savings allowance and starting rate', () => {
  const r = calc({ payeGross: p(20000), savings: p(1500) });
  assert.equal(r.incomeTax, p(1486 + 100)); // £1,000 PSA at 0%, £500 at 20%
  const low = calc({ payeGross: p(14000), savings: p(3000) }); // starting rate covers 5,000 - 1,430
  assert.equal(low.incomeTax, p(286));
});

test('Class 2 position: credited above the small profits threshold', () => {
  assert.equal(calc({ bizProfits: { van: p(8000) } }).class2.credited, true);
  const low = calc({ bizProfits: { van: p(5000) } });
  assert.equal(low.class2.credited, false);
  assert.equal(low.class2.voluntary, 0);
  const vol = E.computeTax(R, { ...S, payVoluntaryClass2: true }, { payeGross: 0, payeTax: 0, bizProfits: { van: p(5000) }, otherSE: 0, otherTaxable: 0, savings: 0 });
  assert.equal(vol.class2.voluntary, 365 * 52);
});

test('trading losses are not offset unless enabled', () => {
  const r = calc({ payeGross: p(30000), bizProfits: { van: p(15000), atm: p(-4000) } });
  assert.equal(r.tradingProfit, p(15000));
  assert.equal(r.tradingLosses, p(-4000));
  const o = E.computeTax(R, { ...S, offsetTradingLosses: true }, { payeGross: p(30000), bizProfits: { van: p(15000), atm: p(-4000) }, otherSE: 0, otherTaxable: 0, savings: 0 });
  assert.equal(o.tradingProfit, p(11000));
});

test('Class 1 PAYE NI is shown separately and never credited against Class 4', () => {
  const r = calc({ payeGross: p(30000), payeNI: p(1394.4), bizProfits: { van: p(20000) } });
  assert.equal(r.payeNI, p(1394.4));
  assert.equal(r.class4, p(445.8));
  assert.equal(r.selfAssessment, r.additionalIncomeTax + r.class4);
});

test('ledger to tax position: only allowable expenses reduce taxable profit; reserves and payments counted', () => {
  const s = newState();
  paye(s, '2026-04-28', 2093.33, 2500, 290.17, 116.5);
  lime(s, '2026-05-07', 900);
  bizExp(s, 'van', '2026-05-08', 200, 'fuel', 'allowable');
  bizExp(s, 'van', '2026-05-09', 100, 'van_phone', 'mixed', { businessPct: 40 });
  bizExp(s, 'van', '2026-05-10', 50, 'van_other', 'review');
  bizExp(s, 'van', '2026-05-11', 30, 'van_other', 'non_allowable');
  const pl = E.businessPL(s, 'van', '2026-04-06', '2026-05-31', { basis: 'tax' });
  assert.equal(pl.expenses, p(380), 'cash-flow expenses');
  assert.equal(pl.deductible, p(240), 'tax-deductible expenses differ');
  assert.equal(pl.taxableProfit, p(660));
  assert.equal(pl.profit, p(520));
  add(s, { kind: 'opening', date: '2026-04-06', accountId: 'acc_tax', amount: p(800) });
  add(s, { kind: 'tax_payment', date: '2026-07-31', taxYear: '2026/27', amount: p(300), accountId: 'acc_current', paymentType: 'Payment on account' });
  const tp = E.taxPosition(s, '2026/27', '2026-12-31');
  assert.equal(tp.reserveHeld, p(800));
  assert.equal(tp.taxPaid, p(300));
  assert.equal(tp.toDate.inputs.bizProfits.van, p(660));
  assert.equal(tp.toDate.inputs.payeTax, p(290.17));
  assert.ok(tp.forecast.inputs.payeGross > tp.toDate.inputs.payeGross, 'forecast is projected for the full year');
  assert.ok(tp.recommendedReserveNow >= 0);
});

test('opening tax position feeds the year without creating income', () => {
  const s = newState('2026-11-01');
  add(s, { kind: 'opening_tax', date: '2026-11-01', taxYear: '2026/27', payeGross: p(17500), payeTax: p(986), payeNI: p(394.4), otherTaxPaid: 0 });
  add(s, { kind: 'opening_business', date: '2026-11-01', businessId: 'van', taxYear: '2026/27', revenueToDate: p(9000), expensesToDate: p(3000) });
  const ti = E.taxInputs(s, '2026/27', '2026-11-30');
  assert.equal(ti.figures.payeGross, p(17500));
  assert.equal(ti.figures.bizProfits.van, p(6000));
  assert.equal(E.periodFigures(s, '2026-11-01', '2026-11-30')['biz.van.revenue'], 0, 'opening YTD figures are not November revenue');
  assert.equal(E.incomePools(s).length, 0);
});

test('suggested tax set-aside reflects the marginal rate on combined income', () => {
  const s = newState();
  add(s, { kind: 'opening_tax', date: '2026-04-06', taxYear: '2026/27', payeGross: p(40000), payeTax: p(5486), payeNI: 0 });
  s.config.tax.forecastOverrides['2026/27'] = { payeGross: p(40000), payeTax: p(5486), van: p(15000), atm: 0 };
  const sug = E.suggestSetAside(s, p(1000), '2026-11-06', 'van');
  // Combined £55k: extra £1,000 is at 40% income tax + 6% Class 4
  assert.equal(sug.amount, p(460));
  assert.equal(sug.rate, 46);
});

test('tax rules are data: a new year can be added without code changes', () => {
  const s = newState();
  s.config.taxRules['2027/28'] = { ...JSON.parse(JSON.stringify(s.config.taxRules['2026/27'])), basicRate: 21 };
  const r = E.computeTax(s.config.taxRules['2027/28'], S, { payeGross: p(22570), bizProfits: {}, otherSE: 0, otherTaxable: 0, savings: 0 });
  assert.equal(r.incomeTax, p(2100));
  assert.equal(E.taxPosition(s, '2030/31', '2030-06-01').missingRules, true);
});
