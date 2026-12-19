// Reports & Comparisons: comparisons, snapshots/restatements, timeline, reports with CSV export.
import { app, S, C, E, today, addSnapshot, removeSnapshot } from '../core.js';
import { esc, money, date, stat, empty, signCls, verdictBadge, lineChart, openSheet, closeSheet, field, readForm, download, promptDialog, confirmDialog, toast } from '../ui.js';
import { ui, seg, card, pageHead } from './common.js';

const live = () => E.live(S());

function cmpTable(rows, { onlyChanged = false } = {}) {
  const groups = {};
  for (const r of rows) { if (onlyChanged && r.verdict === 'no_change') continue; (groups[r.group] ||= []).push(r); }
  if (!Object.keys(groups).length) return empty('No material changes.');
  return Object.entries(groups).map(([g, rs]) => `<h3 class="grp">${esc(g)}</h3><ul class="cmp">${rs.map((r) => `<li><span>${esc(r.label)}<small>${money(r.previous)} → ${money(r.current)}</small></span><span class="${signCls(r.delta)}">${money(r.delta, { sign: true })}${r.pct !== null ? ` (${r.pct > 0 ? '+' : ''}${r.pct}%)` : ''}</span>${verdictBadge(r.verdict)}</li>`).join('')}</ul>`).join('');
}

export function reports() {
  const tab = ui.reportsTab || 'compare';
  const body = { compare: compareTab, snapshots: snapshotsTab, timeline: timelineTab, reports: reportsTab }[tab]();
  return pageHead('Reports & Comparisons') + `<div class="toolbar">${seg('reportsTab', tab, [['compare', 'Comparisons'], ['snapshots', 'Snapshots'], ['timeline', 'Timeline'], ['reports', 'Reports']])}</div>` + body;
}

function compareTab() {
  const t = today();
  const ranges = E.comparisonRanges(t);
  const id = ui.cmpRange || 'mtd';
  let cur, prev, label, note = '';
  if (id === 'custom') {
    const c = ui.cmpCustom || { a: [E.monthOf(t) + '-01', t], b: [E.addMonths(E.monthOf(t), -1) + '-01', E.monthEnd(E.addMonths(E.monthOf(t), -1))] };
    ui.cmpCustom = c; cur = c.a; prev = c.b; label = 'Custom dates';
  } else { const r = ranges.find((x) => x.id === id); cur = r.cur; prev = r.prev; label = r.label; }
  let rows = E.compareRanges(S(), cur, prev);
  // Use a saved snapshot for the earlier period when one exists, and flag restatements.
  const r = ranges.find((x) => x.id === id);
  if (r?.snapKey) {
    const [type, , key] = r.snapKey;
    const k = type === 'month' ? r.snapKey[2] : key;
    const snap = S().snapshots.find((s) => s.type === type && s.key === k);
    if (snap) {
      const rs = E.restatement(S(), snap);
      note = rs.restated ? `<p class="note warn">Figures for the earlier period have been <b>restated</b> since the ${esc(type)} snapshot of ${date(snap.createdAt.slice(0, 10))} (late or edited entries). Comparison below uses current (restated) figures; the original snapshot is unchanged in Snapshots.</p>` : `<p class="muted small">Earlier period matches its saved snapshot of ${date(snap.createdAt.slice(0, 10))}.</p>`;
    }
  }
  return `<div class="toolbar"><select class="inline-select" data-act-change="cmp-range" aria-label="Comparison">${ranges.map((x) => `<option value="${x.id}"${x.id === id ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}<option value="custom"${id === 'custom' ? ' selected' : ''}>Custom dates…</option></select>
    <label class="chk-inline"><input type="checkbox" data-act-change="cmp-changed"${ui.cmpChanged ? ' checked' : ''}> Changes only</label></div>
    ${id === 'custom' ? `<form class="grid2" data-form="cmp-custom">${field({ name: 'a0', label: 'Period A from', type: 'date', optionalLabel: false }, cur[0])}${field({ name: 'a1', label: 'Period A to', type: 'date', optionalLabel: false }, cur[1])}${field({ name: 'b0', label: 'Period B from', type: 'date', optionalLabel: false }, prev[0])}${field({ name: 'b1', label: 'Period B to', type: 'date', optionalLabel: false }, prev[1])}<button class="btn sm primary">Compare</button></form>` : ''}
    <p class="muted small">${esc(label)}: ${date(cur[0])}–${date(cur[1])} compared with ${date(prev[0])}–${date(prev[1])}. Positions are as at each end date. "Better" or "worse" depends on the measure: higher expenses or spending are not an improvement.</p>
    ${note}${cmpTable(rows, { onlyChanged: ui.cmpChanged })}`;
}

function snapshotsTab() {
  const snaps = S().snapshots.slice().sort((a, b) => (b.asOf + b.createdAt).localeCompare(a.asOf + a.createdAt));
  const items = snaps.map((s) => {
    const r = E.restatement(S(), s);
    return `<li><button class="txn" data-act="open-snap" data-id="${esc(s.id)}"><span class="t-main"><b>${esc({ month: 'Month end', quarter: 'Quarter end', tax_year: 'Tax year end', manual: 'Manual' }[s.type])} · ${esc(s.type === 'month' ? E.monthLabel(s.key) : s.type === 'manual' ? (s.label || 'Snapshot') : s.key)}</b><small>As at ${date(s.asOf)} · taken ${date(s.createdAt.slice(0, 10))}</small>${r.restated ? '<span class="badges"><span class="badge warn">Restated since</span></span>' : ''}</span><span class="t-side"><b>${money(s.figures['pos.netWorth'] || 0)}</b><small>net worth</small></span></button></li>`;
  }).join('');
  return `<div class="row-btns left"><button class="btn primary" data-act="snap-manual">Take a snapshot now</button></div>
    <p class="muted small">Snapshots are taken automatically at each month end, quarter end and tax-year end (the first time you open the app afterwards). They never change. If a late or edited entry alters an earlier period, the snapshot is marked "restated" and you can see both versions.</p>
    ${items ? `<ul class="txns">${items}</ul>` : empty('No snapshots yet. The first automatic snapshot is taken after this month ends.')}`;
}

export function openSnapshot(id) {
  const s = S().snapshots.find((x) => x.id === id);
  const r = E.restatement(S(), s);
  const defs = E.metricDefs(S());
  const now = E.compareFigures(E.snapshotFigures(S(), E.monthOf(today()) + '-01', today()), s.figures, defs);
  const el = openSheet(`<p class="muted">Period ${date(s.from)}–${date(s.asOf)} · taken ${esc(new Date(s.createdAt).toLocaleString('en-GB'))}</p>
    ${r.restated ? `<p class="note warn"><b>Restated.</b> These figures have changed since the snapshot was taken:</p><div class="scroll"><table class="mini"><thead><tr><th></th><th class="num">Original</th><th class="num">Restated</th><th class="num">Change</th></tr></thead><tbody>${r.diffs.map((d) => `<tr><td>${esc(d.label)}</td><td class="num">${money(d.original)}</td><td class="num">${money(d.restated)}</td><td class="num ${signCls(d.delta)}">${money(d.delta, { sign: true })}</td></tr>`).join('')}</tbody></table></div>` : '<p class="note">No restatements: current records give the same figures.</p>'}
    <h3>Original snapshot figures</h3><dl class="kv">${defs.filter((d) => s.figures[d.key] !== undefined).map((d) => `<dt>${esc(d.label)}</dt><dd>${money(s.figures[d.key])}</dd>`).join('')}</dl>
    <h3>Now compared with this snapshot</h3>${cmpTable(now.filter((x) => x.key.startsWith('pos.') || x.key.startsWith('atm.')))}
    <div class="row-btns left">${s.type === 'manual' ? '<button class="btn danger ghost" data-del>Delete snapshot</button>' : ''}<button class="btn" data-csv>Export CSV</button></div>`, { title: 'Snapshot', wide: true });
  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-del]') && await confirmDialog('Delete this manual snapshot?', { danger: true, ok: 'Delete' })) { await removeSnapshot(s.id); closeSheet(el); }
    if (e.target.closest('[data-csv]')) download(`snapshot-${s.asOf}.csv`, E.toCSV(['measure', 'original', 'restated'], defs.filter((d) => s.figures[d.key] !== undefined).map((d) => [d.label, E.toPounds(s.figures[d.key]), E.toPounds(r.figures[d.key] ?? 0)])), 'text/csv');
  });
}

function timelineTab() {
  const t = today();
  const start = E.monthOf(S().meta.openingDate || t);
  const first = E.addMonths(E.monthOf(t), -23) > start ? E.addMonths(E.monthOf(t), -23) : start;
  const months = E.monthsBetween(first, E.monthOf(t));
  const pts = months.map((m) => {
    const d = E.monthEnd(m) < t ? E.monthEnd(m) : t;
    const p = E.personalPosition(S(), d);
    const pl = C().businesses.reduce((a, b) => { const x = E.businessPL(S(), b.id, m + '-01', d); return { r: a.r + x.revenue, e: a.e + x.expenses }; }, { r: 0, e: 0 });
    return { m, debt: p.debts, nw: p.netWorth, cs: p.cash + p.savings, inv: p.investments, tax: p.taxReserve, atm: E.atmCapital(S(), d), rev: pl.r, exp: pl.e, prof: pl.r - pl.e, comb: p.netWorth + p.businessTotal };
  });
  const L = months.map((m) => E.monthLabel(m).replace(/ 20(\d\d)/, " '$1"));
  return card('Personal position', lineChart(L, [{ label: 'Net worth', cls: 'c-prof', values: pts.map((p) => p.nw) }, { label: 'Cash + savings', cls: 'c-rev', values: pts.map((p) => p.cs) }, { label: 'Investments', cls: 'c-inv', values: pts.map((p) => p.inv) }, { label: 'Tax reserve', cls: 'c-tax', values: pts.map((p) => p.tax) }, { label: 'Debts owed', cls: 'c-exp', values: pts.map((p) => -p.debt) }]) + '<p class="muted small">Personal net worth excludes business cash and ATM capital.</p>') +
    card('Businesses (all, monthly)', lineChart(L, [{ label: 'Revenue', cls: 'c-rev', values: pts.map((p) => p.rev) }, { label: 'Expenses', cls: 'c-exp', values: pts.map((p) => p.exp) }, { label: 'Profit', cls: 'c-prof', values: pts.map((p) => p.prof) }])) +
    card('ATM capital and combined management total', lineChart(L, [{ label: 'ATM trading capital', cls: 'c-inv', values: pts.map((p) => p.atm) }, { label: 'Personal + business (management)', cls: 'c-tax', values: pts.map((p) => p.comb) }]) + '<p class="muted small">The combined figure is a management view, not personal net worth.</p>') +
    `<div class="row-btns left"><button class="btn sm" data-act="timeline-csv">Export timeline CSV</button></div>`;
}

// ---------- Reports ----------
const REPORTS = [
  ['budget', 'Personal monthly budget'], ['spend', 'Actual personal expenditure'], ['income', 'Income by source'], ['paye', 'PAYE earnings'],
  ['biz', 'Business revenue and expenses'], ['profit', 'Business profitability'], ['se', 'Combined self-employed taxable profit'], ['tax', 'Provisional tax position'],
  ['savings', 'Savings growth'], ['invest', 'Investment contributions'], ['debts', 'Debts and repayments'], ['atm', 'ATM internal capital position'], ['position', 'Overall financial position'], ['history', 'Historical comparisons'], ['all', 'All records (full ledger)'],
];

export function runReport(id, f) {
  const s = S(); const P = (x) => E.toPounds(x);
  const inR = (t) => E.effDate(t) >= f.from && E.effDate(t) <= f.to;
  const L = live().filter(inR);
  const bizName = (id) => C().businesses.find((b) => b.id === id)?.name || id;
  switch (id) {
    case 'budget': {
      const months = E.monthsBetween(E.monthOf(f.from), E.monthOf(f.to));
      const rows = [];
      const label = { within: 'Within budget', met: 'Exactly on budget', over: 'Over budget', ahead: 'More than planned', 'n/a': 'Not in budget' };
      for (const m of months) for (const r of E.budgetMonth(s, m).rows.filter((x) => !f.category || x.id === f.category)) rows.push([m, r.name, P(r.target), P(r.actual), P(r.leftToSpend), label[r.budgetStatus] || r.budgetStatus]);
      return { headers: ['Month', 'Line', 'Budget', 'Spent / paid in', 'Left (negative = over)', 'Status'], rows };
    }
    case 'spend': return { headers: ['Date', 'Merchant', 'Category', 'Budget line', 'Amount'], rows: L.filter((t) => t.kind === 'expense' && (!f.category || t.budgetCategoryId === f.category)).map((t) => [t.date, t.merchant || '', C().personalCategories.find((c) => c.id === t.categoryId)?.name || '', C().budget.categories.find((c) => c.id === E.linkedCategory(s, t))?.name || 'Not in budget', P(t.amount)]) };
    case 'income': {
      const rows = L.filter((t) => (t.kind === 'income' || t.kind === 'biz_income') && (!f.source || t.sourceId === f.source || t.businessId === f.source || t.clientId === f.source)).map((t) => [E.effDate(t), t.kind === 'income' ? (C().incomeSources.find((x) => x.id === t.sourceId)?.name || '') : bizName(t.businessId), E.describeTxn(s, t).title, t.kind === 'income' ? E.INCOME_CLASSES[t.classification] : 'Self-employed (business)', P(t.amount + (t.fees || 0)), P(E.personalAvailable(s, t))]);
      return { headers: ['Date', 'Source', 'Detail', 'Classification', 'Gross amount', 'Personal money available'], rows };
    }
    case 'paye': return { headers: ['Payment date', 'Pay period', 'Net', 'Gross', 'PAYE tax', 'Employee NI', 'Pension'], rows: L.filter((t) => t.kind === 'income' && t.classification === 'paye').map((t) => [E.effDate(t), t.payPeriod || '', P(t.amount), t.payeGross != null ? P(t.payeGross) : '', P(t.payeTax || 0), P(t.payeNI || 0), P(t.pension || 0)]) };
    case 'biz': return { headers: ['Date', 'Business', 'Type', 'Detail', 'Category', 'Revenue', 'Expense', 'Tax treatment', 'Deductible', 'Evidence'], rows: L.filter((t) => (t.kind === 'biz_income' || t.kind === 'biz_expense') && (!f.business || t.businessId === f.business)).map((t) => [t.kind === 'biz_expense' ? t.date : E.effDate(t), bizName(t.businessId), t.kind === 'biz_income' ? 'Income' : 'Expense', E.describeTxn(s, t).title, t.categoryId || t.workType || '', t.kind === 'biz_income' ? P(t.amount + (t.fees || 0)) : '', t.kind === 'biz_expense' ? P(t.amount) : (t.fees ? P(t.fees) : ''), E.TAX_TREATMENTS[t.taxTreatment] || '', t.kind === 'biz_expense' ? P(E.deductibleAmount(s, t)) : '', t.kind === 'biz_expense' ? ((t.attachments || []).length ? (t.attachments || []).map((a) => a.name).join('; ') : 'MISSING') : '']) };
    case 'profit': return { headers: ['Business', 'Revenue', 'Expenses', 'Net profit', 'Margin %', 'Tax-deductible expenses', 'Taxable profit (est.)'], rows: C().businesses.filter((b) => !f.business || b.id === f.business).map((b) => { const p = E.businessPL(s, b.id, f.from, f.to); return [b.name, P(p.revenue), P(p.expenses), P(p.profit), p.margin ?? '', P(p.deductible), P(p.taxableProfit)]; }) };
    case 'se': case 'tax': {
      const ty = E.taxYearOf(f.to); const tp = E.taxPosition(s, ty, f.to);
      if (tp.missingRules) return { headers: ['Note'], rows: [[`No tax rules for ${ty}`]] };
      const A = tp.toDate, F = tp.forecast;
      const rows = [...C().businesses.map((b) => [`${b.name} taxable profit`, P(A.inputs.bizProfits[b.id] || 0), P(F.inputs.bizProfits[b.id] || 0)]), ['Combined self-employed profit', P(A.tradingProfit), P(F.tradingProfit)]];
      if (id === 'tax') rows.push(['PAYE gross', P(A.inputs.payeGross), P(F.inputs.payeGross)], ['Income Tax', P(A.incomeTax), P(F.incomeTax)], ['PAYE tax deducted', P(A.payeTaxDeducted), P(F.payeTaxDeducted)], ['Additional Income Tax', P(A.additionalIncomeTax), P(F.additionalIncomeTax)], ['Class 4 NI', P(A.class4), P(F.class4)], ['Class 1 NI deducted (separate)', P(A.payeNI), P(F.payeNI)], ['Self-assessment estimate', P(A.selfAssessment), P(F.selfAssessment)], ['Tax paid', P(tp.taxPaid), P(tp.taxPaid)], ['Reserve held', P(tp.reserveHeld), P(tp.reserveHeld)], ['Reserve more now', P(tp.recommendedReserveNow), '']);
      return { headers: [`${ty} (provisional estimate)`, 'To date', 'Forecast year'], rows };
    }
    case 'savings': return { headers: ['Account', 'Opening', 'Contributions', 'Withdrawals', 'Interest', 'Gains', 'Balance at end'], rows: E.savingsSummary(s, f.to).map((r) => { const a = E.accountActivity(s, r.account.id, f.from, f.to); return [r.account.name, P(a.opening), P(a.contributions), P(a.withdrawals), P(a.interest), P(r.gains), P(r.balance)]; }) };
    case 'debts': return { headers: ['Debt', 'Type', 'Owed at end', 'Repaid in period', 'New spending', 'Interest and charges', 'APR %', 'Monthly payment', 'Paid off by (estimate)'], rows: E.debtSummary(s, f.to, { includeArchived: true }).debts.map((d) => { const a = E.debtActivity(s, d.account.id, f.from, f.to); return [d.account.name + (d.account.archived ? ' (archived)' : ''), E.DEBT_TYPES[d.account.debtType] || 'Debt', P(d.owed), P(a.repaid), P(a.borrowed), P(a.interest), d.rate ?? '', d.payment ? P(d.payment) : '', d.payoffMonth || (d.owed ? 'not at current payment' : 'paid off')]; }) };
    case 'invest': return { headers: ['Date', 'Account', 'Type', 'Amount'], rows: L.filter((t) => (t.kind === 'transfer' && C().accounts.find((a) => a.id === t.toAccountId)?.type === 'investment') || (t.kind === 'transfer' && C().accounts.find((a) => a.id === t.fromAccountId)?.type === 'investment') || t.kind === 'valuation').map((t) => [E.effDate(t), C().accounts.find((a) => a.id === (t.toAccountId || t.accountId))?.name || '', t.kind === 'valuation' ? 'Valuation' : C().accounts.find((a) => a.id === t.toAccountId)?.type === 'investment' ? 'Contribution' : 'Withdrawal', P(t.amount)]) };
    case 'atm': { const l = E.atmLedger(s, f.to); return { headers: ['Measure', 'Amount'], rows: [['Capital introduced', P(l.capitalIntroduced)], ['Capital returned', P(l.capitalReturned)], ['Entitlements set against capital', P(l.allocatedAgainstCapital)], ['Internal capital balance', P(l.internalBalance)], ['Payout entitlements', P(l.payoutEntitlements)], ['Live-profit entitlements', P(l.liveEntitlements)], ['Entitlements payable', P(l.entitlementsPayable)], ['Entitlements withdrawn', P(l.entitlementsPaid)], ['Available trading capital', P(l.availableCapital)], ['Retained profits', P(l.retainedProfit)]] }; }
    case 'position': { const fig = E.positionFigures(s, f.to); return { headers: ['Measure', `As at ${f.to}`], rows: E.metricDefs(s).filter((d) => fig[d.key] !== undefined).map((d) => [d.label, P(fig[d.key])]) }; }
    case 'history': { const days = E.daysBetween(f.from, f.to); const pTo = E.addDays(f.from, -1), pFrom = E.addDays(pTo, -days); return { headers: ['Measure', `${pFrom} to ${pTo}`, `${f.from} to ${f.to}`, 'Change', 'Change %', 'Verdict'], rows: E.compareRanges(s, [f.from, f.to], [pFrom, pTo]).map((r) => [r.label, P(r.previous), P(r.current), P(r.delta), r.pct ?? '', r.verdict.replace('_', ' ')]) }; }
    case 'all': return { headers: null, csv: E.txnsCSV(s, s.txns.filter((t) => (E.effDate(t) || t.date) >= f.from && (E.effDate(t) || t.date) <= f.to)) };
    default: return { headers: [], rows: [] };
  }
}

function reportsTab() {
  const t = today();
  const f = ui.reportFilter ||= { id: 'budget', from: E.taxYearRange(E.taxYearOf(t))[0], to: t, business: '', category: '', source: '' };
  const res = runReport(f.id, f);
  const table = res.csv ? `<p>${res.csv.split('\r\n').length - 1} records in range. Export to open in a spreadsheet.</p>` : res.rows.length ? `<div class="scroll"><table class="mini rep"><thead><tr>${res.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${res.rows.slice(0, 500).map((r) => `<tr>${r.map((c) => `<td${/^-?\d+\.\d{2}$/.test(String(c)) ? ' class="num"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : empty('Nothing in this range.');
  return `<form class="grid2" data-form="report">
    ${field({ name: 'id', label: 'Report', type: 'select', options: REPORTS, optionalLabel: false }, f.id)}
    ${field({ name: 'business', label: 'Business', type: 'select', options: [['', 'All'], ...C().businesses.map((b) => [b.id, b.name])] }, f.business)}
    ${field({ name: 'from', label: 'From', type: 'date', optionalLabel: false }, f.from)}${field({ name: 'to', label: 'To', type: 'date', optionalLabel: false }, f.to)}
    ${field({ name: 'category', label: 'Budget category', type: 'select', options: [['', 'All'], ...C().budget.categories.map((c) => [c.id, c.name])] }, f.category)}
    ${field({ name: 'source', label: 'Income source', type: 'select', options: [['', 'All'], ...C().incomeSources.map((x) => [x.id, x.name]), ...C().businesses.map((b) => [b.id, b.name]), ...C().businesses.flatMap((b) => b.clients.map((c) => [c.id, `${b.name}: ${c.name}`]))] }, f.source)}
    </form><div class="row-btns left"><button class="btn primary" data-act="report-csv">Export CSV</button></div>${table}`;
}

export async function manualSnapshot() {
  const label = await promptDialog('Take a snapshot', { label: 'Label (e.g. "Before van purchase")', ok: 'Save snapshot' });
  if (!label) return;
  const t = today();
  await addSnapshot(E.makeSnapshot(S(), { type: 'manual', key: new Date().toISOString(), from: E.monthOf(t) + '-01', asOf: t }, new Date().toISOString(), label));
  toast('Snapshot saved', 'ok');
}

export function timelineCSV() {
  const t = today();
  const months = E.monthsBetween(E.monthOf(S().meta.openingDate || t), E.monthOf(t));
  const rows = months.map((m) => { const d = E.monthEnd(m) < t ? E.monthEnd(m) : t; const f = E.positionFigures(S(), d); const pf = E.periodFigures(S(), m + '-01', d); return [m, ...['pos.netWorth', 'pos.cash', 'pos.savings', 'pos.investments', 'pos.taxReserve', 'atm.capital', 'atm.internal'].map((k) => E.toPounds(f[k] || 0)), E.toPounds(pf['biz.all.revenue']), E.toPounds(pf['biz.all.expenses']), E.toPounds(pf['biz.all.profit'])]; });
  download('timeline.csv', E.toCSV(['month', 'net worth', 'cash', 'savings', 'investments', 'tax reserve', 'ATM capital', 'ATM internal balance', 'business revenue', 'business expenses', 'business profit'], rows), 'text/csv');
}
export { readForm };
