// Provisional UK Income Tax and National Insurance (England rules held per tax year).
// Estimates only — not an HMRC calculation.
import { sum, taxYearRange, taxYearOf, daysBetween, pctOf } from './util.js';
import { live, effDate, balances } from './ledger.js';
import { businessPL } from './business.js';

const rate = (amt, r) => pctOf(amt, r);

function chargeBands(rules, from, to) {
  // Taxable-income bands: basic up to basicBand, higher up to additionalThreshold, additional above.
  const bands = [[0, rules.basicBand, rules.basicRate], [rules.basicBand, rules.additionalThreshold, rules.higherRate], [rules.additionalThreshold, Infinity, rules.additionalRate]];
  let tax = 0; const parts = [];
  for (const [lo, hi, r] of bands) {
    const a = Math.max(0, Math.min(to, hi) - Math.max(from, lo));
    if (a > 0) { const t = rate(a, r); tax += t; parts.push({ rate: r, amount: a, tax: t }); }
  }
  return { tax, parts };
}

export function personalAllowance(rules, adjustedNet) {
  const excess = Math.max(0, adjustedNet - rules.taperThreshold);
  return Math.max(0, rules.personalAllowance - Math.floor(excess / 2));
}

// Income Tax on a given amount of non-savings and savings income (England bands).
export function incomeTaxOn(rules, nonSavings, savings = 0) {
  const total = nonSavings + savings;
  const pa = personalAllowance(rules, total);
  const nsTaxable = Math.max(0, nonSavings - pa);
  const paLeft = Math.max(0, pa - nonSavings);
  const savTaxable = Math.max(0, savings - paLeft);
  const ns = chargeBands(rules, 0, nsTaxable);
  const s = rules.savings;
  const taxableTotal = nsTaxable + savTaxable;
  const startingRate = Math.max(0, s.startingBand - nsTaxable);
  const psa = taxableTotal <= rules.basicBand ? s.psaBasic : taxableTotal <= rules.additionalThreshold ? s.psaHigher : s.psaAdditional;
  const zeroSavings = Math.min(savTaxable, startingRate + psa);
  const sv = chargeBands(rules, nsTaxable + zeroSavings, nsTaxable + savTaxable);
  return { incomeTax: ns.tax + sv.tax, pa, nsTaxable, savTaxable, taxableTotal, nsParts: ns.parts, svParts: sv.parts, zeroSavings };
}

export function computeTax(rules, settings, inp) {
  const profits = Object.values(inp.bizProfits || {});
  const losses = sum(profits.filter((p) => p < 0));
  const trading = Math.max(0, (settings.offsetTradingLosses ? sum(profits) : sum(profits.filter((p) => p > 0))) + (inp.otherSE || 0));
  const nonSavings = (inp.payeGross || 0) + trading + (inp.otherTaxable || 0);
  const savings = inp.savings || 0;
  const total = nonSavings + savings;
  const pa = personalAllowance(rules, total);
  const nsTaxable = Math.max(0, nonSavings - pa);
  const paLeft = Math.max(0, pa - nonSavings);
  const savTaxable = Math.max(0, savings - paLeft);
  const ns = chargeBands(rules, 0, nsTaxable);
  const taxableTotal = nsTaxable + savTaxable;
  const s = rules.savings;
  const startingRate = Math.max(0, s.startingBand - nsTaxable);
  const psa = taxableTotal <= rules.basicBand ? s.psaBasic : taxableTotal <= rules.additionalThreshold ? s.psaHigher : s.psaAdditional;
  const zeroSavings = Math.min(savTaxable, startingRate + psa);
  const sv = chargeBands(rules, nsTaxable + zeroSavings, nsTaxable + savTaxable);
  const incomeTax = ns.tax + sv.tax;

  const c4 = rules.class4;
  const class4Main = rate(Math.max(0, Math.min(trading, c4.upl) - c4.lpl), c4.mainRate);
  const class4Upper = rate(Math.max(0, trading - c4.upl), c4.upperRate);
  const class4 = class4Main + class4Upper;

  const c2 = rules.class2;
  const class2Credited = trading >= c2.spt;
  const class2Voluntary = !class2Credited && trading > 0 && settings.payVoluntaryClass2 ? c2.weeklyRate * 52 : 0;
  // PAYE settled at source (default): employment income is taxed through payroll, so only the extra tax
  // that other income adds on top of it is due through self-assessment. Losses can never create a bill.
  const settled = settings.payeSettledAtSource !== false;
  const taxOnPayeAlone = incomeTaxOn(rules, inp.payeGross || 0, 0).incomeTax;
  const additional = settled ? incomeTax - taxOnPayeAlone : incomeTax - (inp.payeTax || 0);
  return {
    inputs: inp, tradingProfit: trading, payeSettled: settled, taxOnPayeAlone, tradingLosses: losses, nonSavings, savings, totalIncome: total,
    personalAllowance: pa, taxableIncome: taxableTotal, nonSavingsBands: ns.parts, savingsBands: sv.parts,
    savingsZeroRated: zeroSavings, incomeTax, class4, class4Main, class4Upper,
    class2: { credited: class2Credited, threshold: c2.spt, voluntary: class2Voluntary },
    payeTaxDeducted: inp.payeTax || 0, payeNI: inp.payeNI || 0,
    additionalIncomeTax: additional,
    selfAssessment: additional + class4 + class2Voluntary,
  };
}

export function taxInputs(state, ty, asOf) {
  const [s, e] = taxYearRange(ty);
  const end = asOf < e ? asOf : e;
  const L = live(state);
  const inYear = (t) => effDate(t) >= s && effDate(t) <= end;
  let payeGross = 0, payeTax = 0, payeNI = 0, pension = 0, grossEstimated = 0;
  const slips = L.filter((t) => t.kind === 'income' && t.classification === 'paye' && inYear(t)).sort((a, b) => (effDate(a) < effDate(b) ? -1 : effDate(a) > effDate(b) ? 1 : 0));
  const grossOf = (t) => (t.payeGross != null ? t.payeGross : t.amount + (t.payeTax || 0) + (t.payeNI || 0));
  // A period gross far above what the payslip adds up to is probably a year-to-date figure typed in the wrong box.
  const ytdSuspects = slips.filter((t) => t.payeGross != null && t.amount > 0 && t.payeGross > 2.5 * (t.amount + (t.payeTax || 0) + (t.payeNI || 0) + (t.pension || 0))).map((t) => t.id);
  for (const t of slips) {
    if (t.payeGross == null) grossEstimated += 1;
    payeGross += grossOf(t); payeTax += t.payeTax || 0; payeNI += t.payeNI || 0; pension += t.pension || 0;
  }
  let otherTaxPaid = 0;
  const openings = L.filter((t) => t.kind === 'opening_tax' && t.taxYear === ty);
  for (const o of openings) {
    payeGross += o.payeGross || 0; payeTax += o.payeTax || 0; payeNI += o.payeNI || 0; otherTaxPaid += o.otherTaxPaid || 0;
  }
  // Year-to-date figures copied from the latest payslip are the most reliable totals: use them when given.
  const ytd = slips.filter((t) => t.ytdGross != null).at(-1);
  let payeFromYtd = false;
  if (ytd) {
    const after = slips.filter((t) => effDate(t) > effDate(ytd));
    payeGross = ytd.ytdGross + sum(after, grossOf);
    if (ytd.ytdTax != null) payeTax = ytd.ytdTax + sum(after, (t) => t.payeTax || 0);
    if (ytd.ytdNI != null) payeNI = ytd.ytdNI + sum(after, (t) => t.payeNI || 0);
    payeFromYtd = true;
  }
  const bizProfits = {}, bizDetail = {};
  for (const b of state.config.businesses) {
    const pl = businessPL(state, b.id, s, end, { basis: 'tax', taxYear: ty });
    bizProfits[b.id] = pl.taxableProfit; bizDetail[b.id] = pl;
  }
  const otherSE = sum(L.filter((t) => t.kind === 'income' && t.classification === 'self_employed' && inYear(t)), (t) => t.amount);
  const otherTaxable = sum(L.filter((t) => t.kind === 'income' && t.classification === 'other_taxable' && inYear(t)), (t) => t.amount);
  const savingsInt = sum(L.filter((t) => t.kind === 'interest' && inYear(t)), (t) => t.amount);
  const payments = L.filter((t) => t.kind === 'tax_payment' && t.taxYear === ty && effDate(t) <= asOf);
  const bal = balances(state, asOf);
  const reserveHeld = sum(state.config.accounts.filter((a) => a.type === 'tax_reserve'), (a) => bal[a.id]?.balance || 0);
  const fraction = Math.min(1, Math.max(1 / 366, (daysBetween(s, end) + 1) / (daysBetween(s, e) + 1)));
  return {
    ty, from: s, to: end, fraction, grossEstimated, ytdSuspects, payeFromYtd, payeYtdDate: ytd ? effDate(ytd) : null,
    figures: { payeGross, payeTax, payeNI, pension, bizProfits, otherSE, otherTaxable, savings: savingsInt },
    bizDetail, taxPaid: sum(payments, (t) => t.amount) + otherTaxPaid, payments, reserveHeld,
  };
}

function project(fig, fraction, over = {}) {
  const p = (v, k) => (over[k] != null ? over[k] : Math.round(v / fraction));
  const biz = {};
  for (const [k, v] of Object.entries(fig.bizProfits)) biz[k] = p(v, k);
  return { payeGross: p(fig.payeGross, 'payeGross'), payeTax: p(fig.payeTax, 'payeTax'), payeNI: p(fig.payeNI, 'payeNI'), bizProfits: biz, otherSE: p(fig.otherSE, 'otherSE'), otherTaxable: p(fig.otherTaxable, 'otherTaxable'), savings: p(fig.savings, 'savings') };
}

export function taxPosition(state, ty, asOf) {
  const rules = state.config.taxRules[ty];
  if (!rules) return { ty, missingRules: true };
  const settings = state.config.tax;
  const inp = taxInputs(state, ty, asOf);
  const toDate = computeTax(rules, settings, inp.figures);
  const forecastInputs = project(inp.figures, inp.fraction, settings.forecastOverrides?.[ty] || {});
  const forecast = computeTax(rules, settings, forecastInputs);
  const accrued = Math.round(forecast.selfAssessment * inp.fraction);
  const dueNow = Math.max(toDate.selfAssessment, accrued);
  return {
    ty, asOf, rules, fraction: inp.fraction, inputs: inp, toDate, forecast, forecastInputs,
    taxPaid: inp.taxPaid, reserveHeld: inp.reserveHeld,
    recommendedReserveNow: Math.max(0, dueNow - inp.taxPaid - inp.reserveHeld),
    reserveTargetNow: dueNow,
    forecastShortfall: Math.max(0, forecast.selfAssessment - inp.taxPaid - inp.reserveHeld),
  };
}

// Marginal Income Tax + Class 4 on an extra amount of self-employed profit.
export function suggestSetAside(state, amount, date, bizId = null, ty = null) {
  ty = ty || taxYearOf(date);
  const rules = state.config.taxRules[ty];
  if (!rules || amount <= 0) return { amount: 0, rate: 0 };
  const settings = state.config.tax;
  const inp = taxInputs(state, ty, date);
  const base = project(inp.figures, inp.fraction, settings.forecastOverrides?.[ty] || {});
  const plus = JSON.parse(JSON.stringify(base));
  if (bizId && plus.bizProfits[bizId] != null) plus.bizProfits[bizId] += amount; else plus.otherSE += amount;
  const a = computeTax(rules, settings, base), b = computeTax(rules, settings, plus);
  const extra = (b.incomeTax - a.incomeTax) + (b.class4 - a.class4);
  return { amount: Math.max(0, extra), rate: Math.round((extra / amount) * 1000) / 10 };
}

