// Overview, Personal Budget, Personal Finances, Income, Savings & Investments.
import { app, S, C, E, today, memo } from '../core.js';
import { esc, money, date, stat, progress, empty, signCls, verdictBadge, barChart } from '../ui.js';
import { ui, monthPicker, seg, card, periodRange, pageHead, addBtn, forecastTag, estTag } from './common.js';
import { txnList } from './record.js';
import { recentWidget } from './transactions.js';

const live = () => E.live(S());
const tyNow = () => E.taxYearOf(today());

// ---------------- Overview ----------------
export function overview() {
  const t = today();
  const ty = tyNow();
  const [from, to, plabel] = periodRange(ui.period === 'ty' ? 'ty' : 'month', E.monthOf(t));
  const L = live().filter((x) => E.effDate(x) >= from && E.effDate(x) <= to);
  const pos = memo('pos:' + t, () => E.personalPosition(S(), t, E.taxYearRange(ty)[0]));
  const tax = memo('tax:' + ty + t, () => E.taxPosition(S(), ty, t));
  const bm = memo('bm:' + E.monthOf(t), () => E.budgetMonth(S(), E.monthOf(t)));
  const atm = memo('atm:' + t, () => E.atmLedger(S(), t));
  const ef = E.emergencyFund(S(), t);
  const debtsNow = memo('debts:' + t, () => E.debtSummary(S(), t));
  const payeL = L.filter((x) => x.kind === 'income' && x.classification === 'paye');
  const payeNet = payeL.reduce((a, x) => a + x.amount, 0);
  const payeGross = payeL.reduce((a, x) => a + (x.payeGross ?? x.amount + (x.payeTax || 0) + (x.payeNI || 0)), 0);
  const payeTax = payeL.reduce((a, x) => a + (x.payeTax || 0), 0);
  const other = L.filter((x) => x.kind === 'income' && x.classification !== 'paye');
  const byClass = {}; for (const o of other) byClass[o.classification] = (byClass[o.classification] || 0) + o.amount;
  const received = L.filter((x) => x.kind === 'income' || x.kind === 'biz_income').reduce((a, x) => a + E.personalAvailable(S(), x), 0);
  const spent = E.personalSpending(S(), from, to).total;
  const bizCards = C().businesses.filter((b) => !b.archived).map((b) => ({ b, pl: E.businessPL(S(), b.id, from, to) }));
  const atmId = C().atm.businessId;
  const W = {};

  if (!S().txns.length) {
    return pageHead('Overview') + card('Welcome', `<p>Your control centre is empty. Start by entering your opening position — balances, tax year to date and business figures as at a date you choose — then add records as they happen.</p>
      <div class="row-btns left"><button class="btn primary" data-act="go" data-to="setup">Enter opening position</button><button class="btn" data-act="quick">Add a first record</button></div>`);
  }

  W.personal = card('Personal', `<div class="stats">
    ${stat('Personal money received', money(received), { sub: esc(plabel) })}
    ${stat('Personal spending', money(spent), { sub: esc(plabel) })}
    ${stat('Cash genuinely available', money(pos.availableCash), { cls: 'key', sub: pos.earmarkedTax ? `${money(pos.earmarkedTax)} earmarked for tax excluded` : 'Current accounts and cash' })}
    ${stat('Budget spent', `${money(bm.totals.spent + bm.totals.paidIn)} of ${money(bm.totals.effectiveTarget)}`, { sub: bm.overBudget.length ? `${bm.overBudget.length} line${bm.overBudget.length > 1 ? 's' : ''} over budget` : 'All spending lines within budget' })}
    ${debtsNow.debts.length ? stat('Debts owed', money(debtsNow.totalOwed), { sub: `${money(debtsNow.monthlyPayments)} a month in payments` }) : ''}
  </div>${debtsNow.debts.length ? '' : '<p class="muted small">Owe money on a card, loan or overdraft? <button class="btn sm" data-act="debt-add">Add a debt</button></p>'}`);
  W.budget = card(`Budget – ${E.monthLabel(E.monthOf(t))}`, `${progress(bm.totals.spent + bm.totals.paidIn, bm.totals.effectiveTarget, { cls: 'spend' })}
    <div class="stats">${stat('Budget', money(bm.totals.effectiveTarget))}${stat('Spent', money(bm.totals.spent))}${stat('Saved and invested', money(bm.totals.paidIn))}${stat('Left to spend', money(Math.max(0, bm.totals.leftOnSpendingLines + bm.totals.overspend)))}</div>
    ${bm.overBudget.length ? `<p class="note warn">Over budget: ${bm.overBudget.map((r) => `${esc(r.name)} by ${money(r.actual - r.target)}`).join(', ')}</p>` : ''}
    ${bm.totals.extraBudget ? `<p class="note">Income is ${money(bm.totals.extraIncome)} above your budget this month, so ${money(bm.totals.extraBudget)} has been added to your budget lines.</p>` : ''}`, { act: '<button class="btn sm" data-act="go" data-to="budget">Open</button>' });

  W.recent = card('Recent transactions', recentWidget(), { act: '<button class="btn sm" data-act="go" data-to="transactions">See all</button>' });

  const employment = card('Employment – Marston', `<div class="stats">${stat('Net pay received', money(payeNet), { sub: esc(plabel) })}${stat('Gross taxable pay', money(payeGross))}${stat('PAYE tax deducted', money(payeTax))}</div>`);
  const biz = bizCards.map(({ b, pl }) => card(b.name, `<div class="stats">${stat('Revenue', money(pl.revenue))}${stat('Expenses', money(pl.expenses))}${stat('Profit', money(pl.profit), { cls: signCls(pl.profit) })}
    ${b.id === atmId ? stat('Internal capital balance', money(atm.internalBalance), { sub: 'Management tracking only' }) : ''}</div>`, { act: `<button class="btn sm" data-act="go" data-to="${b.id === atmId ? 'atm' : 'biz/' + esc(b.id)}">Open</button>`, sub: esc(plabel) })).join('');
  const otherCard = card('Other income', other.length ? `<table class="mini"><tbody>${Object.entries(byClass).map(([k, v]) => `<tr><td>${esc(E.INCOME_CLASSES[k])}</td><td class="num">${money(v)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">None in this period.</p>');
  W.businesses = employment + biz + otherCard;

  W.tax = tax.missingRules ? card('Tax', `<p>No tax rules for ${esc(ty)}. Add them in Settings → Tax rules.</p>`) : card(`Provisional tax ${ty}`, `<div class="stats">
    ${stat('Combined self-employed profit', money(tax.toDate.tradingProfit), { sub: 'Taxable, to date' })}
    ${stat('Extra Income Tax', money(tax.forecast.additionalIncomeTax), { tag: 'Forecast', sub: 'From business and other income; Marston pay is taxed through PAYE' })}
    ${stat('Class 4 NI', money(tax.forecast.class4), { tag: 'Forecast' })}
    ${stat('Tax reserve held', money(tax.reserveHeld))}
    ${stat('Reserve more now', money(tax.recommendedReserveNow), { cls: tax.recommendedReserveNow ? 'warnv key' : 'key' })}
  </div><p class="muted small">Provisional estimates, not an HMRC calculation.</p>`, { act: '<button class="btn sm" data-act="go" data-to="tax">Open</button>' });

  W.savings = card('Savings & investments', `<div class="stats">
    ${stat('Cash savings', money(pos.savings))}${stat('Emergency fund', `${ef.pct}%`, { sub: `${money(ef.current)} of ${money(ef.target)}` })}
    ${(() => { const iv = E.investmentsTotal(S(), t); return stat('Investments', money(iv.value), { sub: `Deposited ${money(iv.invested)} · ${iv.gain >= 0 ? 'gain' : 'loss'} <span class="${signCls(iv.gain)}">${money(iv.gain, { sign: true })}</span>` }); })()}${stat('Personal net worth', money(pos.netWorth), { cls: 'key', sub: 'Personal accounts less debts. Excludes business cash and ATM capital.' })}</div>`, { act: '<button class="btn sm" data-act="go" data-to="savings">Open</button>' });

  const cmp = memo('cmp-mtd:' + t, () => { const r = E.comparisonRanges(t).find((x) => x.id === 'mtd'); return E.compareRanges(S(), r.cur, r.prev); });
  const keyRows = cmp.filter((r) => ['biz.all.revenue', 'biz.all.profit', 'personal.spending', 'savings.contributions', 'investments.contributions', 'pos.netWorth'].includes(r.key));
  W.comparisons = card('Compared with this point last month', `<ul class="cmp">${keyRows.map((r) => `<li><span>${esc(r.label)}</span><span class="${signCls(r.delta)}">${money(r.delta, { sign: true })}${r.pct !== null ? ` (${r.pct > 0 ? '+' : ''}${r.pct}%)` : ''}</span>${verdictBadge(r.verdict)}</li>`).join('')}</ul>`, { act: '<button class="btn sm" data-act="go" data-to="reports">More</button>' });

  let body;
  if (ui.overview === 'holistic') {
    const bizProfit = bizCards.reduce((a, x) => a + x.pl.profit, 0);
    body = card('Holistic view', `<div class="stats big">
      ${stat('Personal net worth', money(pos.netWorth), { cls: 'key' })}
      ${stat('Personal money received', money(received), { sub: esc(plabel) })}
      ${stat('Combined business profit', money(bizProfit), { cls: signCls(bizProfit), sub: esc(plabel) })}
      ${stat('Marston net pay', money(payeNet), { sub: esc(plabel) })}
      ${stat('Personal spending', money(spent), { sub: esc(plabel) })}
      ${stat('Tax reserve held vs target', `${money(tax.reserveHeld || 0)} / ${money(tax.reserveTargetNow || 0)}`)}
      ${stat('Business cash (all)', money(pos.businessTotal), { sub: 'Not available personally until withdrawn' })}
      ${stat('ATM trading capital', money(atm.availableCapital), { sub: 'Not personal savings' })}
      ${stat('Combined management total', money(pos.netWorth + pos.businessTotal), { sub: 'Personal net worth + business cash. A management figure, not personal net worth.' })}
    </div>`) + C().widgets.filter((w) => w.visible && w.id !== 'businesses').map((w) => W[w.id] || '').join('');
  } else {
    body = C().widgets.filter((w) => w.visible).map((w) => W[w.id] || '').join('');
  }
  const right = `${seg('overview', ui.overview, [['independent', 'Independent'], ['holistic', 'Holistic']])}${seg('period', ui.period, [['month', 'This month'], ['ty', 'Tax year']])}`;
  return pageHead('Overview', '', `As at ${date(t)}`) + `<div class="toolbar">${right}</div>` + reminders() + body;
}

function reminders() {
  const out = [];
  const p = E.savingsRuleProposal(S(), today());
  if (p && p.reached && p.status === 'watching') out.push(`<div class="note action"><b>Emergency savings reached ${money(p.threshold)}.</b> A change to your savings contributions is ready for you to review. <button class="btn sm primary" data-act="go" data-to="savings">Review</button></div>`);
  for (const d of E.debtSummary(S(), today()).debts) for (const f of d.flags) out.push(`<div class="note warn"><b>${esc(d.account.name)}:</b> ${esc(f)} <button class="btn sm" data-act="go" data-to="debts">Open</button></div>`);
  const review = live().filter((t) => t.kind === 'income' && t.classification === 'review').length;
  if (review) out.push(`<div class="note warn">${review} income record${review > 1 ? 's need' : ' needs'} classifying before it can count. <button class="btn sm" data-act="search-for" data-q="requires review">Show</button></div>`);
  const missing = live().filter((t) => t.kind === 'biz_expense' && !(t.attachments || []).length).length;
  if (missing) out.push(`<div class="note warn">${missing} business expense${missing > 1 ? 's have' : ' has'} no supporting evidence. <button class="btn sm" data-act="go" data-to="bizexp" data-filter="missing">Show</button></div>`);
  return out.join('');
}

// ---------------- Personal Budget ----------------
function extraCard(bm) {
  const x = bm.extraIncome, T = bm.totals;
  const name = (id) => C().budget.categories.find((c) => c.id === id)?.name || id;
  const rule = C().surplusRule.lines.filter((l) => l.pct > 0).map((l) => `${l.pct}% ${esc(name(l.categoryId))}`).join(', ');
  if (!x.enabled) return `<p class="muted small">Extra income rule is off. <button class="linkbtn" data-act="go" data-to="settings/surplus">Turn it on</button></p>`;
  const body = x.extra > 0
    ? `<p>You've received <b>${money(x.income)}</b> this month, <b>${money(x.extra)} more than your ${money(x.planned)} budget</b>. It's been added to:</p>
       <ul class="acc">${x.parts.map((p) => `<li><span><b>${esc(name(p.categoryId))}</b><small>${p.pct}% of the extra</small></span><b class="pos">+${money(p.amount)}</b></li>`).join('')}</ul>
       ${x.applied < x.extra ? `<p class="muted small">${money(x.extra - x.applied)} isn't covered by the rule's percentages.</p>` : ''}`
    : `<p>Received so far: <b>${money(x.income)}</b> of your ${money(x.planned)} budget. Anything above ${money(x.planned)} this month is shared out as ${rule}.</p>${progress(x.income, x.planned, { cls: 'fund' })}`;
  return card('Extra income', body + '<p class="muted small">Counts take-home money: net pay, business income after cost and tax set-asides, and other personal income. Updates as income arrives.</p>', { act: '<button class="btn sm" data-act="go" data-to="settings/surplus">Edit rule</button>' });
}

// The budget is a spending limit per line: what you've spent against it, and whether you're within it or over.
export function budget() {
  const m = ui.month;
  const bm = E.budgetMonth(S(), m);
  const T = bm.totals;
  const groups = C().budget.groups;
  const rowHtml = (r) => {
    const verb = r.contribution ? 'Paid in' : 'Spent';
    const lts = r.leftToSpend;
    const badge = r.overBudget ? `<span class="st st-over">Over by ${money(-lts)}</span>`
      : r.ahead ? `<span class="st st-ahead">${money(-lts)} more than planned</span>`
      : !r.included ? '<span class="st st-none">Not in budget</span>'
      : lts === 0 ? `<span class="st st-ok">${r.contribution ? 'Done' : 'All used'}</span>`
      : `<span class="lts"><b>${money(lts)}</b> ${r.contribution ? 'to go' : 'left'}</span>`;
    return `<li class="brow-item${r.included ? '' : ' muted'}${r.overBudget ? ' over' : ''}">
    <div class="bi-top"><b>${esc(r.name)}</b>${badge}</div>
    ${progress(r.actual, r.target, { cls: r.contribution ? 'fund' : 'spend', over: r.overBudget })}
    <div class="bi-meta"><span>${verb} ${money(r.actual)} of ${money(r.target)}</span>${r.included ? `<button class="linkbtn" data-act="move" ${r.overBudget ? `data-to="${esc(r.id)}" data-amount="${-lts}">Cover from another line` : `data-from="${esc(r.id)}">Move budget`}</button>` : ''}</div>
    ${r.shifted ? `<small class="muted">Budget ${r.shifted > 0 ? 'raised' : 'lowered'} by ${money(Math.abs(r.shifted))} this month (moved between lines)</small>` : ''}
    ${r.extra ? `<small class="extra-note">Includes ${money(r.extra)} from extra income this month</small>` : ''}
    ${r.carried ? `<small class="muted">Includes ${money(r.carried)} unspent from last month</small>` : ''}
    ${r.kind === 'internal_capital' ? '<small class="muted">Capital paid into ATM — not personal spending.</small>' : ''}</li>`;
  };
  const inGroup = (g) => bm.rows.filter((r) => C().budget.categories.find((c) => c.id === r.id)?.groupId === g.id);
  const grouped = groups.map((g) => {
    const rows = inGroup(g);
    if (!rows.length) return '';
    const tg = rows.filter((r) => r.included).reduce((a, r) => a + r.target, 0);
    const sp = rows.reduce((a, r) => a + r.actual, 0);
    return `<h3 class="grp">${esc(g.name)} <span class="muted">${money(sp)} of ${money(tg)}</span></h3><ul class="blist">${rows.map(rowHtml).join('')}</ul>`;
  }).join('');
  const ungrouped = bm.rows.filter((r) => !groups.some((g) => g.id === C().budget.categories.find((c) => c.id === r.id)?.groupId));
  const used = T.spent + T.paidIn;
  const left = T.effectiveTarget - used;
  return pageHead('Personal Budget', `<button class="btn" data-act="move">Move budget</button><button class="btn" data-act="go" data-to="settings/budget">Edit budget</button>`) +
    `<div class="toolbar">${monthPicker(m)}</div>
    <section class="hero"><div><span class="lbl">Budget for ${esc(E.monthLabel(m))}</span><b class="huge">${money(T.effectiveTarget)}</b>
      <small>${money(used)} spent and paid so far · ${left >= 0 ? `${money(left)} left` : `${money(-left)} over in total`}${T.extraBudget ? ` · includes ${money(T.extraBudget)} from extra income` : ''}</small></div>
      <div class="hero-bar">${progress(used, T.effectiveTarget, { cls: 'spend', over: left < 0 })}<span>${T.effectiveTarget ? Math.round((used / T.effectiveTarget) * 100) : 0}% used</span></div></section>
    <div class="stats">
      ${stat('Spent', money(T.spent), { sub: `of ${money(T.spendingBudget)} for spending and bills` })}
      ${stat('Left to spend', money(Math.max(0, T.leftOnSpendingLines + T.overspend)), { sub: 'On lines still within budget' })}
      ${stat('Over budget', bm.overBudget.length ? money(T.overspend) : 'None', { cls: bm.overBudget.length ? 'warnv' : '', sub: bm.overBudget.length ? `${bm.overBudget.length} line${bm.overBudget.length > 1 ? 's' : ''}` : 'All spending lines within budget' })}
      ${stat('Saved and invested', money(T.paidIn), { sub: `of ${money(T.contributionBudget)} planned` })}
      ${stat('Spending outside the budget', money(T.unbudgetedSpending))}
    </div>
    ${bm.overBudget.length ? `<p class="note warn"><b>Over budget:</b> ${bm.overBudget.map((r) => `${esc(r.name)} by ${money(r.actual - r.target)}`).join(', ')}.</p>` : ''}
    ${extraCard(bm)}
    ${grouped}${ungrouped.length ? `<h3 class="grp">Other</h3><ul class="blist">${ungrouped.map(rowHtml).join('')}</ul>` : ''}
    <p class="muted small">Spending counts against a line as soon as you record it. "Move budget" lowers one line and raises another for this month only, so your total stays the same.</p>
    ${card('Spending outside the budget', txnList(bm.unbudgeted, { emptyMsg: 'No spending outside the budget this month.' }))}
    ${card('Budget moves this month', txnList(live().filter((t) => t.kind === 'budget_move' && t.month === m), { emptyMsg: 'No budget moved between lines this month.' }))}`;
}

// ---------------- Personal Finances ----------------
export function personal() {
  const t = today();
  const bal = E.balances(S(), t);
  const accs = C().accounts.filter((a) => a.owner === 'personal');
  const pos = E.personalPosition(S(), t, E.taxYearRange(tyNow())[0]);
  const m = ui.month;
  const tx = live().filter((x) => ['expense', 'transfer', 'income', 'interest'].includes(x.kind) && E.monthOf(E.effDate(x)) === m && (x.kind !== 'transfer' || accs.some((a) => a.id === x.fromAccountId || a.id === x.toAccountId)));
  const pf = E.personalSpending(S(), m + '-01', E.monthEnd(m));
  const pcat = (id) => C().personalCategories.find((c) => c.id === id)?.name || 'Uncategorised';
  return pageHead('Personal Finances', addBtn('expense', 'Expense') + addBtn('transfer', 'Transfer')) +
    `<div class="stats">${stat('Cash available', money(pos.availableCash), { cls: 'key' })}${stat('Cash savings', money(pos.savings))}${stat('Investments', money(pos.investments))}${stat('Debts', money(pos.debts))}${stat('Personal net worth', money(pos.netWorth))}</div>
    ${card('Debts', (() => { const d = E.debtSummary(S(), t); return d.debts.length ? `<div class="stats">${stat('Total owed', money(d.totalOwed), { cls: 'key' })}${stat('Monthly payments', money(d.monthlyPayments))}${stat('Repaid this month', money(d.repaidThisMonth))}</div>` : '<p class="muted">No debts entered.</p>'; })(), { act: '<button class="btn sm" data-act="go" data-to="debts">Open Debts</button><button class="btn sm" data-act="debt-add">+ Add a debt</button>' })}
    ${card('Accounts and balances', `<ul class="acc">${accs.filter((a) => !a.archived || bal[a.id]?.balance).map((a) => `<li><span><b>${esc(a.name)}</b><small>${esc(E.ACCOUNT_TYPES[a.type])}${a.archived ? ' · archived' : ''}</small></span><b class="${signCls(bal[a.id]?.balance)}">${money(bal[a.id]?.balance || 0)}</b></li>`).join('')}</ul>
      <p class="muted small">Business accounts and ATM capital are shown under Businesses and ATM and are not part of your personal money.</p>`, { act: '<button class="btn sm" data-act="go" data-to="settings/accounts">Edit accounts</button>' })}
    <div class="toolbar">${monthPicker(m)}</div>
    ${card(`Spending by category – ${E.monthLabel(m)}`, barChart(Object.entries(pf.byCat).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: pcat(k), values: [{ v, cls: 'c-spend' }] }))))}
    ${card(`Personal records – ${E.monthLabel(m)}`, txnList(tx, { emptyMsg: 'No personal records this month.' }))}`;
}

// ---------------- Income ----------------
export function income() {
  const [from, to, plabel] = periodRange(ui.period === 'ty' ? 'ty' : 'month');
  const L = live().filter((x) => E.effDate(x) >= from && E.effDate(x) <= to);
  const paye = L.filter((x) => x.kind === 'income' && x.classification === 'paye');
  const bizInc = (id) => L.filter((x) => x.kind === 'biz_income' && x.businessId === id);
  const other = L.filter((x) => x.kind === 'income' && x.classification !== 'paye');
  const tabs = [['all', 'All'], ['paye', 'Marston'], ...C().businesses.filter((b) => !b.archived).map((b) => [b.id, b.name]), ['other', 'Other']];
  const sumA = (a) => a.reduce((s, x) => s + E.grossOf(x), 0);
  const tab = ui.incomeTab;
  let list = L.filter((x) => x.kind === 'income' || x.kind === 'biz_income');
  if (tab === 'paye') list = paye; else if (tab === 'other') list = other; else if (tab !== 'all') list = bizInc(tab);
  const rows = [['Marston (net pay)', paye.reduce((s, x) => s + x.amount, 0)], ...C().businesses.filter((b) => !b.archived).map((b) => [`${b.name} (revenue)`, sumA(bizInc(b.id))]), ['Other income', other.reduce((s, x) => s + x.amount, 0)]];
  const addFor = tab === 'paye' ? addBtn('paye', 'Marston pay') : tab === 'van' ? addBtn('lime', 'Lime week') + addBtn('biz_income', 'Other Van work', { businessId: 'van', workType: 'relay', clientId: 'relay' }) : tab === 'other' ? addBtn('income', 'Other income') : C().businesses.some((b) => b.id === tab) ? addBtn('biz_income', 'Income', { businessId: tab }) : addBtn('paye', 'Marston pay') + addBtn('lime', 'Lime week') + addBtn('income', 'Other');
  return pageHead('Income', '') + `<div class="toolbar">${seg('period', ui.period, [['month', 'Month'], ['ty', 'Tax year']])}${ui.period === 'month' ? monthPicker(ui.month) : ''}</div>
    ${card(`Income by source – ${plabel}`, barChart(rows.map(([l, v]) => ({ label: l, values: [{ v, cls: 'c-rev' }] }))))}
    <div class="toolbar">${seg('incomeTab', tab, tabs)}</div><div class="row-btns left">${addFor}</div>
    ${tab === 'paye' ? `<div class="stats">${stat('Net received', money(paye.reduce((s, x) => s + x.amount, 0)))}${stat('Gross taxable pay', money(paye.reduce((s, x) => s + (x.payeGross ?? 0), 0)))}${stat('PAYE tax deducted', money(paye.reduce((s, x) => s + (x.payeTax || 0), 0)))}${stat('Employee NI', money(paye.reduce((s, x) => s + (x.payeNI || 0), 0)))}${stat('Pension', money(paye.reduce((s, x) => s + (x.pension || 0), 0)))}</div>` : ''}
    ${tab === 'van' || tab === 'all' ? (() => { const l = E.limeSummary(S(), from, to); return l.payments ? `<div class="stats">${stat('Lime earnings', money(l.earned), { sub: 'Before van rental' })}${stat('Van rental', money(l.rental), { sub: 'Taken by Lime' })}${stat('Lime paid to you', money(l.paid), { cls: 'key' })}</div>` : ''; })() : ''}
    ${tab === 'other' ? `<p class="muted small">Transfers between your own accounts are never counted as income. Records marked "requires review" are excluded until classified.</p>` : ''}
    ${txnList(list, { emptyMsg: 'No income recorded in this period.' })}`;
}

// ---------------- Savings & Investments ----------------
function investmentCard(x, monthlyTarget) {
  const a = x.account, id = esc(a.id);
  const g = (v) => `<b class="${signCls(v)}">${money(v, { sign: true })}</b>`;
  return `<section class="card inv"><header><h2>${esc(a.name)}</h2>${x.lastValuation ? `<span class="muted small">Value as at ${date(x.lastValuation.date)}</span>` : ''}</header>
    <div class="inv-3">
      <div><span>Deposited</span><b>${money(x.invested)}</b><small>Money you've put in${x.starting ? ', including the starting value' : ''}</small></div>
      <div><span>Current value</span><b>${money(x.value)}</b><small>${x.valueIsEstimate ? 'Estimate: deposits since the last valuation added' : x.lastValuation ? 'From your latest valuation' : 'Add a valuation'}</small></div>
      <div class="${x.gain >= 0 ? 'gainbox' : 'lossbox'}"><span>Net ${x.gain >= 0 ? 'gain' : 'loss'}</span>${g(x.gain)}<small>${x.gainPct != null ? `${x.gainPct > 0 ? '+' : ''}${x.gainPct}% on what you've put in` : ''}</small></div>
    </div>
    <div class="inv-bar" aria-hidden="true"><i style="width:${x.value > 0 ? Math.min(100, (Math.min(x.invested, x.value) / Math.max(x.value, x.invested)) * 100).toFixed(1) : 0}%"></i><i class="${x.gain >= 0 ? 'g' : 'l'}" style="width:${Math.max(x.value, x.invested) > 0 ? ((Math.abs(x.gain) / Math.max(x.value, x.invested)) * 100).toFixed(1) : 0}%"></i></div>
    <dl class="kv compact">
      ${x.starting ? `<dt>Starting value (${date(x.startDate)})</dt><dd>${money(x.starting)}</dd>` : ''}
      <dt>Deposits</dt><dd>${money(x.deposits)}</dd><dt>Withdrawals</dt><dd>${money(x.withdrawals)}</dd>
      ${x.dividends ? `<dt>Dividends / interest received</dt><dd>${money(x.dividends)}</dd>` : ''}
      <dt>Gain/loss this month</dt><dd>${g(x.gainThisMonth)}</dd><dt>Gain/loss this tax year</dt><dd>${g(x.gainThisTaxYear)}</dd>
      ${x.lifetimeGain != null ? `<dt>All-time deposited</dt><dd>${money(x.lifetimeDeposited)}</dd><dt>All-time gain/loss</dt><dd>${g(x.lifetimeGain)}${x.lifetimeGainPct != null ? ` (${x.lifetimeGainPct > 0 ? '+' : ''}${x.lifetimeGainPct}%)` : ''}</dd>` : ''}
      ${monthlyTarget != null ? `<dt>Monthly deposit budget</dt><dd>${money(monthlyTarget)}</dd>` : ''}
    </dl>
    <div class="row-btns left wrap"><button class="btn sm primary" data-act="inv-value" data-id="${id}">Update value</button><button class="btn sm" data-act="inv-deposit" data-id="${id}">Deposit</button><button class="btn sm" data-act="inv-withdraw" data-id="${id}">Withdraw</button><button class="btn sm" data-act="inv-dividend" data-id="${id}">Dividend</button></div>
    ${x.history.length ? `<details><summary>Value history (${x.history.length})</summary><div class="scroll"><table class="mini"><thead><tr><th>Date</th><th class="num">Value</th><th class="num">Deposited since previous</th><th class="num">Gain/loss</th></tr></thead><tbody>${x.history.slice().reverse().map((h) => `<tr><td>${date(h.date)}</td><td class="num">${money(h.value)}</td><td class="num">${money(h.deposited)}</td><td class="num ${signCls(h.gain)}">${money(h.gain, { sign: true })}</td></tr>`).join('')}</tbody></table></div></details>` : ''}
    <p class="muted small">Deposits are money you move in; they count against your budget line. Gains and losses come from changes in value and are never counted as income.${x.lifetimeGain == null && x.starting ? ' To see an all-time gain, add what you had deposited before the start date in Settings → Accounts.' : ''}</p></section>`;
}

export function savings() {
  const t = today();
  const rows = E.savingsSummary(S(), t);
  const ef = E.emergencyFund(S(), t);
  const prop = E.savingsRuleProposal(S(), t);
  const rule = C().savingsRule;
  const inv = rows.filter((r) => r.account.type === 'investment');
  const sav = rows.filter((r) => r.account.type === 'savings');
  const acct = (r) => `<li class="sav"><div class="bi-top"><b>${esc(r.account.name)}</b><b>${money(r.balance)}</b></div>
    <dl class="kv compact"><dt>Opening balance</dt><dd>${money(r.opening)}</dd><dt>Contributions</dt><dd>${money(r.contributions)}</dd><dt>Withdrawals</dt><dd>${money(r.withdrawals)}</dd>
    ${r.account.type === 'savings' ? `<dt>Interest</dt><dd>${money(r.interest)}</dd><dt>Rate</dt><dd>${r.account.rate != null ? esc(r.account.rate) + '%' : '—'}</dd>` : `<dt>Gains / losses</dt><dd class="${signCls(r.gains)}">${money(r.gains, { sign: true })}</dd>`}
    <dt>Monthly target</dt><dd>${r.monthlyTarget != null ? money(r.monthlyTarget) : '—'}</dd>${r.account.limit ? `<dt>Balance limit</dt><dd class="${r.overLimit ? 'neg' : ''}">${money(r.account.limit)}</dd>` : ''}</dl>
    ${r.account.notes ? `<small class="muted">${esc(r.account.notes)}</small>` : ''}</li>`;
  let proposal = '';
  if (prop && prop.reached && rule.status === 'watching') {
    proposal = `<section class="card action"><header><h2>Proposed change: emergency savings reached</h2></header>
      <p>Qualifying savings are ${money(prop.qualifying)} (threshold ${money(prop.threshold)}). The proposal below has <b>not</b> been applied.</p>
      <table class="mini"><thead><tr><th>Line</th><th class="num">Before</th><th class="num">After</th></tr></thead><tbody>
      ${prop.changes.map((c) => `<tr><td>${esc(c.name)}</td><td class="num">${money(c.before)}</td><td class="num">${money(c.after)}</td></tr>`).join('')}
      <tr><td>${esc(prop.investment.name)}</td><td class="num">${money(prop.investment.before)}</td><td class="num"><b>${money(prop.investment.after)}</b></td></tr>
      <tr class="tot"><td>Freed for investing</td><td></td><td class="num">${money(prop.freed)}</td></tr></tbody></table>
      <p class="muted small">Applies from ${esc(E.monthLabel(prop.effectiveMonth))}. Earlier months keep their targets. Your total monthly budget is unchanged.</p>
      <div class="row-btns left"><button class="btn primary" data-act="savings-rule" data-do="apply">Confirm change</button><button class="btn" data-act="savings-rule" data-do="dismiss">Not now</button></div></section>`;
  } else if (rule.status === 'applied') proposal = `<p class="note">The savings threshold change was applied from ${esc(rule.appliedFrom ? E.monthLabel(rule.appliedFrom) : '')}. <button class="btn sm" data-act="savings-rule" data-do="reset">Watch again</button></p>`;
  else if (rule.status === 'dismissed') proposal = `<p class="note">You chose not to apply the savings threshold change. <button class="btn sm" data-act="savings-rule" data-do="reset">Show it again</button></p>`;
  return pageHead('Savings & Investments', addBtn('transfer', 'Contribution') + addBtn('interest', 'Interest') + addBtn('valuation', 'Valuation')) + proposal +
    card('Emergency savings', `<div class="hero-bar">${progress(ef.current, ef.target, { cls: 'fund' })}<span>${ef.pct}%</span></div>
      <div class="stats">${stat('Qualifying balance', money(ef.current), { cls: 'key' })}${stat('Target', money(ef.target))}${stat('Remaining', money(ef.remaining))}
      ${stat('Contributions (90 days)', money(ef.contributions90))}${stat('Withdrawals (90 days)', money(ef.withdrawals90))}
      ${stat('Estimated completion', ef.completion ? date(ef.completion) : 'Not enough recent saving', { tag: 'Estimate' })}</div>
      <p class="muted small">Counts: ${C().accounts.filter((a) => ef.accounts.includes(a.id)).map((a) => esc(a.name)).join(', ') || 'no accounts selected'}.</p>`, { act: '<button class="btn sm" data-act="go" data-to="settings/accounts">Choose accounts</button>' }) +
    card('Cash savings', `<ul class="blist">${sav.map(acct).join('') || empty('No savings accounts.')}</ul>`) +
    (inv.length ? inv.map((r) => investmentCard(E.investmentSummary(S(), r.account.id, t), r.monthlyTarget)).join('') : card('Investments', empty('No investment accounts.'))) +
    card('Recent savings and investment activity', txnList(live().filter((x) => (x.kind === 'transfer' && rows.some((r) => r.account.id === x.toAccountId || r.account.id === x.fromAccountId)) || x.kind === 'valuation' || x.kind === 'interest'), { limit: 30 }));
}
