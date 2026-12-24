// Businesses, business dashboards, Business Expenses, ATM and Tax.
import { app, S, C, E, today } from '../core.js';
import { esc, money, date, stat, progress, empty, signCls, barChart, field } from '../ui.js';
import { ui, monthPicker, seg, card, periodRange, pageHead, addBtn, tyPicker } from './common.js';
import { txnList } from './record.js';

const live = () => E.live(S());
const nameIn = (list, id) => (list || []).find((x) => x.id === id)?.name || (id === 'unspecified' ? 'Not specified' : id);

const limeCard = (from, to, plabel) => {
  const l = E.limeSummary(S(), from, to);
  if (!l.payments) return '';
  return card(`Lime payments – ${esc(plabel)}`, `<div class="stats">${stat('Lime earnings', money(l.earned), { sub: 'Before van rental' })}${stat('Van rental', money(l.rental), { sub: 'Taken by Lime' })}${stat('Paid to you', money(l.paid), { cls: 'key', sub: `${l.payments} payment${l.payments > 1 ? 's' : ''}` })}</div>
    <p class="muted small">Lime pays you after taking the weekly van rental. The full earnings count as Van revenue and the rental as a Van expense (Van rental), so profit and tax aren't understated.</p>`);
};

export function businesses() {
  const [from, to, plabel] = periodRange(ui.period === 'ty' ? 'ty' : 'month');
  const list = C().businesses.filter((b) => !b.archived);
  return pageHead('Businesses', '', 'Each business has its own management accounts. Taxable profits are combined only in the Tax section.') +
    `<div class="toolbar">${seg('period', ui.period, [['month', 'Month'], ['ty', 'Tax year']])}${ui.period === 'month' ? monthPicker(ui.month) : ''}</div>` +
    list.map((b) => {
      const pl = E.businessPL(S(), b.id, from, to);
      const isAtm = b.id === C().atm.businessId;
      return card(b.name, `<div class="stats">${stat('Revenue', money(pl.revenue))}${stat('Expenses', money(pl.expenses))}${stat('Net profit', money(pl.profit), { cls: signCls(pl.profit) + ' key' })}${stat('Margin', pl.margin != null ? pl.margin + '%' : '—')}</div>
        <p class="muted small">${esc(b.description || '')} ${b.structure === 'sole_trader' ? '· Sole trader for tax' : esc(' · ' + b.structure)}</p>`,
      { sub: esc(plabel), act: `<button class="btn sm" data-act="go" data-to="${isAtm ? 'atm' : 'biz/' + esc(b.id)}">Open dashboard</button>` });
    }).join('') + `<div class="row-btns left"><button class="btn" data-act="go" data-to="settings/businesses">Add or edit businesses</button></div>`;
}

export function bizDashboard(bizId) {
  const b = C().businesses.find((x) => x.id === bizId);
  if (!b) return empty('Business not found.');
  const t = today();
  const [from, to, plabel] = periodRange(ui.bizPeriod === 'ty' ? 'ty' : ui.bizPeriod === 'week' ? 'week' : 'month');
  const pl = E.businessPL(S(), b.id, from, to);
  const [tys] = E.taxYearRange(E.taxYearOf(t));
  const weeks = E.businessSeries(S(), b.id, 'week', E.addDays(t, -7 * 11), t);
  const months = E.businessSeries(S(), b.id, 'month', E.addMonths(E.monthOf(t), -11) + '-01', t);
  const tyPl = E.businessPL(S(), b.id, tys, t, { basis: 'tax', taxYear: E.taxYearOf(t) });
  const bal = E.balances(S(), t);
  const cash = C().accounts.filter((a) => a.owner === b.id).reduce((s, a) => s + (bal[a.id]?.balance || 0), 0);
  const recs = live().filter((x) => x.businessId === b.id && (x.kind === 'biz_income' || x.kind === 'biz_expense') && E.effDate(x) >= from && E.effDate(x) <= to);
  const isVan = b.id === 'van';
  return pageHead(b.name, (isVan ? addBtn('lime', 'Lime week') + '<button class="btn sm primary" data-act="van-rent">+ Van rental</button>' : '') + addBtn('biz_income', 'Income', { businessId: b.id }) + addBtn('biz_expense', 'Expense', { businessId: b.id }), esc(b.description || '')) +
    `<div class="toolbar">${seg('bizPeriod', ui.bizPeriod, [['week', '7 days'], ['month', 'Month'], ['ty', 'Tax year']])}${ui.bizPeriod === 'month' ? monthPicker(ui.month) : ''}</div>
    <div class="stats">${stat('Revenue', money(pl.revenue), { sub: esc(plabel) })}${stat('Expenses', money(pl.expenses))}${stat('Net business profit', money(pl.profit), { cls: signCls(pl.profit) + ' key' })}${stat('Profit margin', pl.margin != null ? pl.margin + '%' : '—')}${stat('Business cash', money(cash), { sub: 'Not personal money' })}</div>
    ${isVan ? limeCard(from, to, plabel) : ''}
    ${card('Revenue by client or platform', barChart(Object.entries(pl.byClient).map(([k, v]) => ({ label: nameIn(b.clients, k), values: [{ v, cls: 'c-rev' }] }))))}
    ${card('Revenue by work type', barChart(Object.entries(pl.byWorkType).map(([k, v]) => ({ label: nameIn(b.workTypes, k), values: [{ v, cls: 'c-rev' }] }))))}
    ${card('Operating costs by category', barChart(Object.entries(pl.byCategory).sort((a, c) => c[1] - a[1]).map(([k, v]) => ({ label: nameIn(b.expenseCategories, k), values: [{ v, cls: 'c-exp' }] }))) + (pl.rentalDeducted ? `<p class="muted small">Van rental includes ${money(pl.rentalDeducted)} deducted by Lime before paying you.</p>` : '') + (pl.fees ? `<p class="muted small">Plus ${money(pl.fees)} platform fees deducted from payments.</p>` : ''))}
    ${card('Weekly performance', barChart(weeks.map((w) => ({ label: 'w/e ' + E.fmtDate(w.key).replace(/ \d{4}$/, ''), values: [{ v: w.revenue, cls: 'c-rev' }, { v: w.expenses, cls: 'c-exp' }, { v: w.profit, cls: 'c-prof' }] })), { legend: [['c-rev', 'Revenue'], ['c-exp', 'Expenses'], ['c-prof', 'Profit']] }))}
    ${card('Monthly performance', barChart(months.map((w) => ({ label: E.monthLabel(w.key), values: [{ v: w.revenue, cls: 'c-rev' }, { v: w.expenses, cls: 'c-exp' }, { v: w.profit, cls: 'c-prof' }] })), { legend: [['c-rev', 'Revenue'], ['c-exp', 'Expenses'], ['c-prof', 'Profit']] }))}
    ${card(`Tax year ${E.taxYearOf(t)} to date`, `<div class="stats">${stat('Revenue', money(tyPl.revenue))}${stat('Cash-flow expenses', money(tyPl.expenses))}${stat('Tax-deductible expenses', money(tyPl.deductible), { tag: 'Estimate' })}${stat('Taxable profit', money(tyPl.taxableProfit), { tag: 'Estimate' })}</div>
      ${tyPl.reviewCount ? `<p class="note warn">${tyPl.reviewCount} expense${tyPl.reviewCount > 1 ? 's' : ''} (${money(tyPl.reviewAmount)}) marked "requires review" are excluded from deductions.</p>` : ''}
      ${tyPl.openingRevenue || tyPl.openingExpenses ? `<p class="muted small">Includes opening figures: revenue ${money(tyPl.openingRevenue)}, expenses ${money(tyPl.openingExpenses)}.</p>` : ''}`)}
    ${card('Records', txnList(recs, { emptyMsg: 'No records in this period.' }))}`;
}

export function bizExpenses() {
  const f = ui.bizexpFilter;
  const biz = ui.bizexpBiz || 'all';
  let list = live().filter((x) => x.kind === 'biz_expense');
  if (biz !== 'all') list = list.filter((x) => x.businessId === biz);
  if (f === 'missing') list = list.filter((x) => !(x.attachments || []).length);
  if (f === 'review') list = list.filter((x) => !x.taxTreatment || x.taxTreatment === 'review');
  if (f === 'month') list = list.filter((x) => E.monthOf(x.date) === ui.month);
  const total = list.reduce((s, x) => s + x.amount, 0);
  const ded = list.reduce((s, x) => s + E.deductibleAmount(S(), x), 0);
  return pageHead('Business Expenses', addBtn('biz_expense', 'Expense', biz !== 'all' ? { businessId: biz } : null), 'Each business keeps its own expense ledger. Personal spending is never recorded here.') +
    `<div class="toolbar">${seg('bizexpBiz', biz, [['all', 'All businesses'], ...C().businesses.map((b) => [b.id, b.name])])}</div>
    <div class="toolbar">${seg('bizexpFilter', f, [['all', 'All'], ['month', 'Month'], ['missing', 'Missing evidence'], ['review', 'Needs tax review']])}${f === 'month' ? monthPicker(ui.month) : ''}</div>
    <div class="stats">${stat('Total (cash-flow)', money(total))}${stat('Potentially deductible', money(ded), { tag: 'Estimate' })}${stat('Records', String(list.length))}${stat('Without evidence', String(list.filter((x) => !(x.attachments || []).length).length), { cls: 'warnv' })}</div>
    ${txnList(list, { emptyMsg: 'No business expenses match.' })}`;
}

// ---------------- ATM ----------------
export function atm() {
  const t = today();
  const a = C().atm;
  const led = E.atmLedger(S(), t);
  const monthly = E.atmMonthly(S(), E.monthOf(t));
  const cur = monthly.at(-1) || { realised: 0, hwmAfter: a.openingHWM, eligibleProfit: 0, entitlement: 0, retained: 0 };
  const [from, to, plabel] = periodRange(ui.period === 'ty' ? 'ty' : 'month');
  const pl = E.businessPL(S(), a.businessId, from, to);
  const qStart = E.quarterRange(E.quarterOf(t))[0];
  const qpl = E.businessPL(S(), a.businessId, qStart, t);
  const typl = E.businessPL(S(), a.businessId, E.taxYearRange(E.taxYearOf(t))[0], t);
  const months = E.businessSeries(S(), a.businessId, 'month', E.addMonths(E.monthOf(t), -11) + '-01', t);
  const recs = live().filter((x) => x.businessId === a.businessId && E.effDate(x) >= from && E.effDate(x) <= to);
  return pageHead('ATM', addBtn('biz_income', 'Payout / P&L', { businessId: a.businessId, workType: 'funded_payout' }) + addBtn('biz_expense', 'Expense', { businessId: a.businessId }) + addBtn('transfer', 'Capital movement', { fromAccountId: 'acc_current', toAccountId: C().accounts.find((x) => x.owner === a.businessId)?.id }),
    'Run by you as a sole trader for tax. Shown here as a separate management unit; its taxable profit feeds your personal tax estimate.') +
    `<div class="toolbar">${seg('period', ui.period, [['month', 'Month'], ['ty', 'Tax year']])}${ui.period === 'month' ? monthPicker(ui.month) : ''}</div>
    <div class="stats">${stat('ATM revenue', money(pl.revenue), { sub: esc(plabel) })}${stat('ATM expenses', money(pl.expenses))}${stat('ATM net profit', money(pl.profit), { cls: signCls(pl.profit) + ' key' })}
      ${stat('Funded account payouts', money(pl.byWorkType.funded_payout || 0))}${stat('Realised live P&L', money(pl.byWorkType.live_realised || 0), { cls: signCls(pl.byWorkType.live_realised || 0) })}${stat('Other trading income', money(pl.byWorkType.other_trading || 0))}</div>
    <div class="stats">${stat('This quarter profit', money(qpl.profit), { cls: signCls(qpl.profit) })}${stat('Tax year profit', money(typl.profit), { cls: signCls(typl.profit) })}</div>
    ${card('Trading capital', `<div class="stats">${stat('Available trading capital', money(led.availableCapital), { cls: 'key', sub: 'Realised balances in ATM accounts' })}${stat(`Progress to ${E.fmtMoney(a.capitalThreshold, { whole: true })}`, led.thresholdProgress + '%')}</div>${progress(led.availableCapital, a.capitalThreshold, { cls: 'fund' })}
      <p class="muted small">Under the current proposal there are no live-account withdrawals before the threshold is reached.</p>`)}
    ${card('Internal capital ledger', `<div class="stats">${stat('Capital introduced', money(led.capitalIntroduced))}${stat('Returned to personal funds', money(led.capitalReturned))}${stat('Entitlements set against capital', money(led.allocatedAgainstCapital))}
      ${stat('Internal capital balance', money(led.internalBalance), { cls: 'key' })}${stat('Entitlements payable to you', money(led.entitlementsPayable))}${stat('Entitlements withdrawn', money(led.entitlementsPaid))}${stat('Retained profits', money(led.retainedProfit))}</div>
      <p class="note">This is an internal management arrangement. ATM is not a company, so this balance is not a legally enforceable debt owed to you. Monthly £${(C().budget.categories.find((c) => c.id === 'atm_funding') ? E.baseTarget(C().budget.categories.find((c) => c.id === 'atm_funding'), E.monthOf(t)) / 100 : 0).toFixed(0)} allocations appear in your budget as internal capital, not personal spending or an ATM expense.</p>`)}
    ${card('Operator entitlement and profit participation', `<div class="stats">${stat(`${a.operatorPayoutPct}% of funded payouts`, money(led.payoutEntitlements))}${stat('Live-profit participation', money(led.liveEntitlements))}${stat('High-water mark', money(cur.hwmAfter))}
      ${stat('Realised live profit this month', money(cur.realised), { cls: signCls(cur.realised) })}${stat('Eligible profit above HWM', money(cur.eligibleProfit))}${stat(`Proposed ${a.livePct}% entitlement`, money(cur.entitlement))}${stat(`ATM retains ${100 - a.livePct}%`, money(cur.eligible ? cur.retained : 0))}</div>
      <details><summary>Monthly calculation history</summary><div class="scroll"><table class="mini"><thead><tr><th>Month</th><th class="num">Realised</th><th class="num">Capital</th><th>Eligible?</th><th class="num">HWM before</th><th class="num">Above HWM</th><th class="num">Entitlement</th><th class="num">Retained</th></tr></thead><tbody>
      ${monthly.slice().reverse().map((r) => `<tr><td>${esc(E.monthLabel(r.month))}</td><td class="num">${money(r.realised)}</td><td class="num">${money(r.capital)}</td><td>${r.eligible ? 'Yes' : 'No'}</td><td class="num">${money(r.hwmBefore)}</td><td class="num">${money(r.aboveHwm)}</td><td class="num">${money(r.entitlement)}</td><td class="num">${money(r.retained)}</td></tr>`).join('')}</tbody></table></div></details>
      <p class="muted small">Only realised profits count. Percentages and the threshold are editable in Settings → ATM arrangement. ${esc(a.entitlementTaxTreatment)}</p>`, { act: '<button class="btn sm" data-act="go" data-to="settings/atm">Edit arrangement</button>' })}
    ${card('Monthly performance', barChart(months.map((w) => ({ label: E.monthLabel(w.key), values: [{ v: w.revenue, cls: 'c-rev' }, { v: w.expenses, cls: 'c-exp' }, { v: w.profit, cls: 'c-prof' }] })), { legend: [['c-rev', 'Revenue'], ['c-exp', 'Expenses'], ['c-prof', 'Profit']] }))}
    ${card('Records', txnList(recs, { emptyMsg: 'No ATM records in this period.' }))}`;
}

// ---------------- Tax ----------------
export function tax() {
  const t = today();
  const years = Object.keys(C().taxRules).sort().reverse();
  const ty = ui.ty && C().taxRules[ui.ty] ? ui.ty : (C().taxRules[E.taxYearOf(t)] ? E.taxYearOf(t) : years[0]);
  const asOf = E.taxYearRange(ty)[1] < t ? E.taxYearRange(ty)[1] : t;
  const tp = E.taxPosition(S(), ty, asOf);
  if (tp.missingRules) return pageHead('Tax') + empty(`No tax rules stored for ${ty}.`);
  const A = tp.toDate, F = tp.forecast;
  const row = (label, a, f, cls = '') => `<tr class="${cls}"><td>${label}</td><td class="num">${a}</td><td class="num">${f}</td></tr>`;
  const bizRows = C().businesses.map((b) => row(`${esc(b.name)} taxable profit`, money(A.inputs.bizProfits[b.id] || 0), money(F.inputs.bizProfits[b.id] || 0))).join('');
  const bands = (parts) => parts.map((p) => `${E.fmtMoney(p.amount, { whole: true })} @ ${p.rate}%`).join(' · ') || '—';
  const pays = tp.inputs.payments;
  const confirmations = live().filter((x) => x.kind === 'tax_confirmation' && x.taxYear === ty);
  const review = live().filter((x) => x.kind === 'biz_expense' && (!x.taxTreatment || x.taxTreatment === 'review') && E.taxYearOf(E.effDate(x)) === ty);
  const ov = C().tax.forecastOverrides?.[ty] || {};
  return pageHead('Tax', addBtn('tax_payment', 'Tax payment'), '<b>Provisional estimates only — not an official HMRC calculation.</b> Confirm with an accountant.') +
    `<div class="toolbar">${tyPicker(ty, years)}<span class="muted small">${esc(tp.rules.jurisdiction)} rules · ${Math.round(tp.fraction * 100)}% of the tax year elapsed</span></div>
    <section class="hero"><div><span class="lbl">Reserve more now</span><b class="huge">${money(tp.recommendedReserveNow)}</b><small>Reserve held ${money(tp.reserveHeld)} · tax paid ${money(tp.taxPaid)} · target to date ${money(tp.reserveTargetNow)}</small></div></section>
    <div class="stats">${stat('Liability to date', money(A.selfAssessment), { sub: 'As if the year ended today' })}${stat('Forecast annual liability', money(F.selfAssessment), { tag: 'Forecast' })}${stat('Forecast shortfall', money(tp.forecastShortfall), { cls: tp.forecastShortfall ? 'warnv' : '' })}</div>
    ${card('Calculation', `<div class="scroll"><table class="mini calc"><thead><tr><th></th><th class="num">To date</th><th class="num">Forecast year</th></tr></thead><tbody>
      ${row('PAYE gross taxable pay (Marston)', money(A.inputs.payeGross), money(F.inputs.payeGross))}
      ${bizRows}
      ${row('Other self-employed income', money(A.inputs.otherSE), money(F.inputs.otherSE))}
      ${row('<b>Combined self-employed profit</b>', money(A.tradingProfit), money(F.tradingProfit), 'tot')}
      ${A.tradingLosses ? row('Trading losses (not offset)', money(A.tradingLosses), money(F.tradingLosses)) : ''}
      ${row('Other taxable income', money(A.inputs.otherTaxable), money(F.inputs.otherTaxable))}
      ${row('Savings interest', money(A.savings), money(F.savings))}
      ${row('Total income', money(A.totalIncome), money(F.totalIncome), 'tot')}
      ${row('Personal Allowance', money(A.personalAllowance), money(F.personalAllowance))}
      ${row('Taxable income', money(A.taxableIncome), money(F.taxableIncome))}
      ${row('Bands', esc(bands(A.nonSavingsBands)), esc(bands(F.nonSavingsBands)), 'small')}
      ${row('<b>Income Tax on all income</b>', money(A.incomeTax), money(F.incomeTax), 'tot')}
      ${A.payeSettled ? row('Less tax on Marston pay alone (collected through PAYE)', money(-A.taxOnPayeAlone), money(-F.taxOnPayeAlone)) : row('Less PAYE tax recorded on your payslips', money(-A.payeTaxDeducted), money(-F.payeTaxDeducted))}
      ${row(A.payeSettled ? '<b>Extra Income Tax from business and other income</b>' : '<b>Additional Income Tax</b>', money(A.additionalIncomeTax), money(F.additionalIncomeTax), 'tot')}
      ${A.payeSettled && A.payeTaxDeducted ? row('PAYE tax recorded on your payslips (for information)', money(A.payeTaxDeducted), money(F.payeTaxDeducted), 'small') : ''}
      ${row('Class 4 NI (6% / 2%)', money(A.class4), money(F.class4))}
      ${row('Class 2 NI', A.class2.credited ? 'Credited, nothing to pay' : A.class2.voluntary ? money(A.class2.voluntary) : 'Below threshold — voluntary', F.class2.credited ? 'Credited, nothing to pay' : F.class2.voluntary ? money(F.class2.voluntary) : 'Below threshold — voluntary')}
      ${row('<b>Self-assessment estimate</b>', money(A.selfAssessment), money(F.selfAssessment), 'tot')}
      ${row('Class 1 NI deducted via PAYE (shown separately, not a credit)', money(A.payeNI), money(F.payeNI), 'small')}
      ${row('Tax already paid for this year', money(tp.taxPaid), money(tp.taxPaid))}
      ${row('Tax reserve held', money(tp.reserveHeld), money(tp.reserveHeld))}
    </tbody></table></div>
    ${A.payeSettled ? `<p class="note">Marston pay is taxed before you're paid, so on its own it never needs a reserve. This estimate is only the extra tax your Van, ATM and other income add on top of your salary${F.tradingProfit === 0 && !F.inputs.otherTaxable && !F.inputs.otherSE ? ' — and with no business profit recorded so far, there is nothing extra to reserve' : ''}.</p>` : `<p class="note warn">Checking against the PAYE tax you've recorded (Settings → Tax). Missing payslip tax figures will show as tax owed.</p>`}
    ${tp.inputs.payeFromYtd ? `<p class="muted small">Marston totals use the year-to-date figures from your payslip of ${date(tp.inputs.payeYtdDate)}.</p>` : ''}
    ${tp.inputs.ytdSuspects.length ? `<p class="note warn">${tp.inputs.ytdSuspects.length} payslip${tp.inputs.ytdSuspects.length > 1 ? 's have' : ' has'} a gross pay figure that looks like a year-to-date total. Open ${tp.inputs.ytdSuspects.length > 1 ? 'them' : 'it'} and move the figure to “Gross pay so far this tax year”. <button class="btn sm" data-act="open-txn" data-id="${esc(tp.inputs.ytdSuspects[0])}">Open</button></p>` : ''}
    ${tp.inputs.grossEstimated ? `<p class="note warn">${tp.inputs.grossEstimated} payslip${tp.inputs.grossEstimated > 1 ? 's have' : ' has'} no gross pay recorded; net + tax + NI was used instead.</p>` : ''}
    ${review.length ? `<p class="note warn">${review.length} business expense${review.length > 1 ? 's' : ''} marked "requires review" are not deducted.</p>` : ''}
    <p class="muted small">Van and ATM stay separate in their own accounts; their taxable profits are combined here before tax is worked out, so income moves through the bands correctly. The forecast projects your figures to date across the full year unless you set your own figures below. "Reserve more now" uses the higher of the liability to date and the forecast's share for the time elapsed.</p>`)}
    ${card('Forecast figures (optional)', `<form data-form="forecast" data-ty="${esc(ty)}"><p class="muted small">Leave blank to project from your records.</p><div class="grid2">
      ${field({ name: 'payeGross', label: 'Full-year PAYE gross', type: 'money', placeholder: 'From records' }, ov.payeGross)}${field({ name: 'payeTax', label: 'Full-year PAYE tax', type: 'money', placeholder: 'From records' }, ov.payeTax)}
      ${C().businesses.map((b) => field({ name: b.id, label: `Full-year ${b.name} taxable profit`, type: 'money', placeholder: 'From records' }, ov[b.id])).join('')}
      ${field({ name: 'otherTaxable', label: 'Other taxable income', type: 'money', placeholder: 'From records' }, ov.otherTaxable)}${field({ name: 'savings', label: 'Savings interest', type: 'money', placeholder: 'From records' }, ov.savings)}</div>
      <div class="row-btns left"><button class="btn sm primary">Save forecast figures</button></div></form>`)}
    ${card('Tax payments', txnList(pays, { emptyMsg: 'No payments on account or other tax payments recorded for this year.' }))}
    ${card('Confirm with an accountant', `<p class="muted small">Record the figures your accountant confirms. The app's estimate at that moment is preserved beside them for comparison.</p>
      ${confirmations.map((c) => `<div class="confirm-row"><b>${date(c.date)}</b><table class="mini"><thead><tr><th></th><th class="num">App estimate then</th><th class="num">Confirmed</th></tr></thead><tbody>
        ${[['incomeTax', 'Income Tax'], ['class4', 'Class 4 NI'], ['selfAssessment', 'Amount due']].map(([k, l]) => `<tr><td>${l}</td><td class="num">${money(c.estimate?.[k] ?? 0)}</td><td class="num">${money(c.confirmed?.[k] ?? 0)}</td></tr>`).join('')}</tbody></table>${c.notes ? `<small>${esc(c.notes)}</small>` : ''}</div>`).join('')}
      <button class="btn sm" data-act="tax-confirm" data-ty="${esc(ty)}">Record confirmed figures</button>`)}`;
}
