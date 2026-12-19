// Overview, Personal Budget, Personal Finances, Income, Savings & Investments.
import { app, S, C, E, today, memo } from '../core.js';
import { esc, money, date, stat, progress, empty, signCls, verdictBadge, barChart } from '../ui.js';
import { ui, monthPicker, seg, card, periodRange, pageHead, addBtn, forecastTag, estTag } from './common.js';
import { txnList } from './record.js';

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
    ${stat('Budget funded', `${bm.totals.fundingPct}%`, { sub: `${money(bm.totals.funded)} of ${money(bm.totals.effectiveTarget)} · ${money(bm.totals.remainingToFund)} to fund` })}
    ${debtsNow.debts.length ? stat('Debts owed', money(debtsNow.totalOwed), { sub: `${money(debtsNow.monthlyPayments)} a month in payments` }) : ''}
  </div>${debtsNow.debts.length ? '' : '<p class="muted small">Owe money on a card, loan or overdraft? <button class="btn sm" data-act="debt-add">Add a debt</button></p>'}`);
  W.budget = card(`Budget – ${E.monthLabel(E.monthOf(t))}`, `${progress(Math.min(bm.totals.funded, bm.totals.effectiveTarget), bm.totals.effectiveTarget)}
    <div class="stats">${stat('Target', money(bm.totals.effectiveTarget))}${stat('Funded', money(bm.totals.funded))}${stat('Paid / spent', money(bm.totals.actual))}${stat('Still to fund', money(bm.totals.remainingToFund), { cls: bm.totals.remainingToFund ? 'warnv' : '' })}</div>
    ${bm.overBudget.length ? `<p class="note warn">Over budget: ${bm.overBudget.map((r) => esc(r.name)).join(', ')}</p>` : ''}`, { act: '<button class="btn sm" data-act="go" data-to="budget">Open</button>' });

  const employment = card('Employment – Marston', `<div class="stats">${stat('Net pay received', money(payeNet), { sub: esc(plabel) })}${stat('Gross taxable pay', money(payeGross))}${stat('PAYE tax deducted', money(payeTax))}</div>`);
  const biz = bizCards.map(({ b, pl }) => card(b.name, `<div class="stats">${stat('Revenue', money(pl.revenue))}${stat('Expenses', money(pl.expenses))}${stat('Profit', money(pl.profit), { cls: signCls(pl.profit) })}
    ${b.id === atmId ? stat('Internal capital balance', money(atm.internalBalance), { sub: 'Management tracking only' }) : ''}</div>`, { act: `<button class="btn sm" data-act="go" data-to="${b.id === atmId ? 'atm' : 'biz/' + esc(b.id)}">Open</button>`, sub: esc(plabel) })).join('');
  const otherCard = card('Other income', other.length ? `<table class="mini"><tbody>${Object.entries(byClass).map(([k, v]) => `<tr><td>${esc(E.INCOME_CLASSES[k])}</td><td class="num">${money(v)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">None in this period.</p>');
  W.businesses = employment + biz + otherCard;

  W.tax = tax.missingRules ? card('Tax', `<p>No tax rules for ${esc(ty)}. Add them in Settings → Tax rules.</p>`) : card(`Provisional tax ${ty}`, `<div class="stats">
    ${stat('Combined self-employed profit', money(tax.toDate.tradingProfit), { sub: 'Taxable, to date' })}
    ${stat('Additional Income Tax', money(tax.forecast.additionalIncomeTax), { tag: 'Forecast', sub: 'After PAYE already deducted' })}
    ${stat('Class 4 NI', money(tax.forecast.class4), { tag: 'Forecast' })}
    ${stat('Tax reserve held', money(tax.reserveHeld))}
    ${stat('Reserve more now', money(tax.recommendedReserveNow), { cls: tax.recommendedReserveNow ? 'warnv key' : 'key' })}
  </div><p class="muted small">Provisional estimates, not an HMRC calculation.</p>`, { act: '<button class="btn sm" data-act="go" data-to="tax">Open</button>' });

  W.savings = card('Savings & investments', `<div class="stats">
    ${stat('Cash savings', money(pos.savings))}${stat('Emergency fund', `${ef.pct}%`, { sub: `${money(ef.current)} of ${money(ef.target)}` })}
    ${stat('Personal portfolio', money(pos.investments))}${stat('Personal net worth', money(pos.netWorth), { cls: 'key', sub: 'Personal accounts less debts. Excludes business cash and ATM capital.' })}</div>`, { act: '<button class="btn sm" data-act="go" data-to="savings">Open</button>' });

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
  const pools = E.incomePools(S()).filter((x) => x.remaining > 0);
  if (pools.length) out.push(`<div class="note">${money(pools.reduce((a, x) => a + x.remaining, 0))} of personal money hasn't been allocated to the budget yet. <button class="btn sm" data-act="fund">Fund budget</button></div>`);
  for (const d of E.debtSummary(S(), today()).debts) for (const f of d.flags) out.push(`<div class="note warn"><b>${esc(d.account.name)}:</b> ${esc(f)} <button class="btn sm" data-act="go" data-to="debts">Open</button></div>`);
  const review = live().filter((t) => t.kind === 'income' && t.classification === 'review').length;
  if (review) out.push(`<div class="note warn">${review} income record${review > 1 ? 's need' : ' needs'} classifying before it can count. <button class="btn sm" data-act="search-for" data-q="requires review">Show</button></div>`);
  const missing = live().filter((t) => t.kind === 'biz_expense' && !(t.attachments || []).length).length;
  if (missing) out.push(`<div class="note warn">${missing} business expense${missing > 1 ? 's have' : ' has'} no supporting evidence. <button class="btn sm" data-act="go" data-to="bizexp" data-filter="missing">Show</button></div>`);
  return out.join('');
}

// ---------------- Personal Budget ----------------
export function budget() {
  const m = ui.month;
  const bm = E.budgetMonth(S(), m);
  const T = bm.totals;
  const groups = C().budget.groups;
  const rowHtml = (r) => {
    const budget = r.target + r.surplus;
    const lts = r.leftToSpend;
    const fundTxt = r.status === 'n/a' ? 'Not in budget' : r.status === 'funded' ? 'Fully funded' : r.status === 'partial' ? `${money(r.remainingToFund)} still to fund` : 'Not funded yet';
    return `<li class="brow-item${r.included ? '' : ' muted'}${r.overBudget ? ' over' : ''}">
    <div class="bi-top"><b>${esc(r.name)}</b>${r.overBudget ? `<span class="st st-unfunded">Over by ${money(-lts)}</span>` : `<span class="lts"><b>${money(lts)}</b> left</span>`}</div>
    ${progress(r.actual, budget, { cls: 'spend', over: r.overBudget })}
    <div class="bi-meta"><span>Spent ${money(r.actual)} of ${money(budget)}</span><span class="st st-${r.status === 'unfunded' ? 'none' : r.status}">${fundTxt}</span></div>
    ${r.autoFunded ? `<small class="muted">${money(r.autoFunded)} funded by spending from cash you already held</small>` : ''}
    ${r.shifted ? `<small class="muted">Budget ${r.shifted > 0 ? 'increased' : 'reduced'} by ${money(Math.abs(r.shifted))} this month by moving money</small>` : ''}
    ${r.carried ? `<small class="muted">Includes ${money(r.carried)} carried forward</small>` : ''}${r.surplus ? `<small class="muted">Includes ${money(r.surplus)} surplus funding</small>` : ''}
    ${r.kind === 'internal_capital' ? '<small class="muted">Internal capital to ATM — not personal spending.</small>' : ''}
    ${r.included ? `<div class="bi-act">${r.overBudget ? `<button class="btn sm" data-act="move" data-to="${esc(r.id)}" data-amount="${-lts}">Cover the overspend…</button>` : `<button class="btn sm" data-act="move" data-from="${esc(r.id)}">Move money…</button>`}</div>` : ''}</li>`;
  };
  const grouped = groups.map((g) => {
    const rows = bm.rows.filter((r) => C().budget.categories.find((c) => c.id === r.id)?.groupId === g.id);
    if (!rows.length) return '';
    const tg = rows.filter((r) => r.included).reduce((a, r) => a + r.target, 0);
    return `<h3 class="grp">${esc(g.name)} <span class="muted">${money(tg)}</span></h3><ul class="blist">${rows.map(rowHtml).join('')}</ul>`;
  }).join('');
  const ungrouped = bm.rows.filter((r) => !groups.some((g) => g.id === C().budget.categories.find((c) => c.id === r.id)?.groupId));
  const pf = E.personalSpending(S(), m + '-01', E.monthEnd(m));
  return pageHead('Personal Budget', `<button class="btn primary" data-act="fund">Fund budget</button><button class="btn" data-act="move">Move money</button>`, '') +
    `<div class="toolbar">${monthPicker(m)}<button class="btn sm" data-act="go" data-to="settings/budget">Edit categories & targets</button></div>
    <section class="hero"><div><span class="lbl">Monthly budget target</span><b class="huge">${money(T.target)}</b>${T.carried ? `<small>+ ${money(T.carried)} carried forward = ${money(T.effectiveTarget)}</small>` : ''}</div>
      <div class="hero-bar">${progress(Math.min(T.funded, T.effectiveTarget), T.effectiveTarget, { cls: 'fund' })}<span>${T.fundingPct}% funded</span></div></section>
    <div class="stats">
      ${stat('Left to spend', money(T.leftToSpend), { cls: T.leftToSpend < 0 ? 'warnv' : '', sub: 'Your remaining spending allowance: budget less spending, all lines' })}
      ${stat('Total funded', money(T.funded), { sub: [T.autoFunded ? `${money(T.autoFunded)} of it by spending from cash` : '', T.surplusFunded ? `+ ${money(T.surplusFunded)} surplus` : ''].filter(Boolean).join(' · ') })}
      ${stat('Remaining to fund', money(T.remainingToFund), { cls: T.remainingToFund ? 'warnv' : '' })}
      ${stat('Actual paid / spent', money(T.actual))}
      ${stat('Allocated, not yet spent', money(T.allocatedUnspent))}
      ${stat('Surplus / shortfall', money(T.surplusOrShortfall, { sign: true }), { cls: signCls(T.surplusOrShortfall) })}
      ${stat('Unallocated personal money', money(T.unallocatedAvailable))}
      ${stat('Spending outside the budget', money(T.unbudgetedSpending))}
    </div>
    ${bm.overBudget.length ? `<p class="note warn"><b>Over budget:</b> ${bm.overBudget.map((r) => `${esc(r.name)} (${money(r.actual - r.target - r.surplus)} over)`).join(', ')} <button class="btn sm" data-act="move" data-to="${esc(bm.overBudget[0].id)}" data-amount="${bm.overBudget[0].actual - bm.overBudget[0].target - bm.overBudget[0].surplus}">Cover it</button></p>` : ''}
    ${bm.underfunded.length ? `<p class="note"><b>Underfunded:</b> ${bm.underfunded.map((r) => `${esc(r.name)} (${money(r.remainingToFund)})`).join(', ')}</p>` : ''}
    <p class="muted small">Spending on a line counts straight away: it reduces what's left and, if you hadn't set money aside, it counts as funded from cash you already held. "Fund budget" sets money aside from income before you spend. "Move money" shifts money and budget between lines for this month.</p>
    ${grouped}${ungrouped.length ? `<h3 class="grp">Other</h3><ul class="blist">${ungrouped.map(rowHtml).join('')}</ul>` : ''}
    ${card('Spending outside the budget', txnList(bm.unbudgeted, { emptyMsg: 'No unbudgeted spending this month.' }))}
    ${card('Budget proposal vs actual personal spending', `<table class="mini"><thead><tr><th>Line</th><th class="num">Budget</th><th class="num">Actual</th><th class="num">Difference</th></tr></thead><tbody>
      ${bm.rows.filter((r) => r.included).map((r) => `<tr><td>${esc(r.name)}</td><td class="num">${money(r.target)}</td><td class="num">${money(r.actual)}</td><td class="num ${r.actual > r.target ? 'neg' : 'pos'}">${money(r.target - r.actual, { sign: true })}</td></tr>`).join('')}
      <tr class="tot"><td>Personal spending total</td><td></td><td class="num">${money(pf.total)}</td><td></td></tr></tbody></table>`)}
    ${card('Funding and moves this month', txnList(live().filter((t) => (t.kind === 'allocation' || t.kind === 'budget_move') && t.month === m), { emptyMsg: 'No funding or moves recorded yet. Tap "Fund budget" when money arrives.' }))}`;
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
  const sumA = (a) => a.reduce((s, x) => s + x.amount + (x.fees || 0), 0);
  const tab = ui.incomeTab;
  let list = L.filter((x) => x.kind === 'income' || x.kind === 'biz_income');
  if (tab === 'paye') list = paye; else if (tab === 'other') list = other; else if (tab !== 'all') list = bizInc(tab);
  const rows = [['Marston (net pay)', paye.reduce((s, x) => s + x.amount, 0)], ...C().businesses.filter((b) => !b.archived).map((b) => [`${b.name} (revenue)`, sumA(bizInc(b.id))]), ['Other income', other.reduce((s, x) => s + x.amount, 0)]];
  const pools = E.incomePools(S()).filter((p) => p.remaining > 0);
  const addFor = tab === 'paye' ? addBtn('paye', 'Marston pay') : tab === 'van' ? addBtn('lime', 'Lime week') + addBtn('biz_income', 'Other Van work', { businessId: 'van', workType: 'relay', clientId: 'relay' }) : tab === 'other' ? addBtn('income', 'Other income') : C().businesses.some((b) => b.id === tab) ? addBtn('biz_income', 'Income', { businessId: tab }) : addBtn('paye', 'Marston pay') + addBtn('lime', 'Lime week') + addBtn('income', 'Other');
  return pageHead('Income', '') + `<div class="toolbar">${seg('period', ui.period, [['month', 'Month'], ['ty', 'Tax year']])}${ui.period === 'month' ? monthPicker(ui.month) : ''}</div>
    ${card(`Income by source – ${plabel}`, barChart(rows.map(([l, v]) => ({ label: l, values: [{ v, cls: 'c-rev' }] }))))}
    ${pools.length ? card('Waiting to be allocated to the budget', `<ul class="acc">${pools.map((p) => `<li><span><b>${esc(E.describeTxn(S(), p.txn).title)}</b><small>${date(E.effDate(p.txn))}</small></span><span><b>${money(p.remaining)}</b> <button class="btn sm" data-act="fund" data-source="${esc(p.txn.id)}">Allocate</button></span></li>`).join('')}</ul>`) : ''}
    <div class="toolbar">${seg('incomeTab', tab, tabs)}</div><div class="row-btns left">${addFor}</div>
    ${tab === 'paye' ? `<div class="stats">${stat('Net received', money(paye.reduce((s, x) => s + x.amount, 0)))}${stat('Gross taxable pay', money(paye.reduce((s, x) => s + (x.payeGross ?? 0), 0)))}${stat('PAYE tax deducted', money(paye.reduce((s, x) => s + (x.payeTax || 0), 0)))}${stat('Employee NI', money(paye.reduce((s, x) => s + (x.payeNI || 0), 0)))}${stat('Pension', money(paye.reduce((s, x) => s + (x.pension || 0), 0)))}</div>` : ''}
    ${tab === 'other' ? `<p class="muted small">Transfers between your own accounts are never counted as income. Records marked "requires review" are excluded until classified.</p>` : ''}
    ${txnList(list, { emptyMsg: 'No income recorded in this period.' })}`;
}

// ---------------- Savings & Investments ----------------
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
    card('Personal investment portfolio', `<ul class="blist">${inv.map(acct).join('') || empty('No investment accounts.')}</ul><p class="muted small">Tracked separately from ATM. Valuation increases are gains, never income.</p>`) +
    card('Recent savings and investment activity', txnList(live().filter((x) => (x.kind === 'transfer' && rows.some((r) => r.account.id === x.toAccountId || r.account.id === x.fromAccountId)) || x.kind === 'valuation' || x.kind === 'interest'), { limit: 30 }));
}
