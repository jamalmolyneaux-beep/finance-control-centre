// App shell: routing, navigation, global search, quick add, data actions and start-up.
import { app, S, C, E, today, store, runAutoSnapshots, setConfig, replaceConfig, addTxn, setMeta, searchIndex } from './core.js';
import { esc, $, money, openSheet, closeSheet, closeAllSheets, confirmDialog, promptDialog, toast, download, readForm, field } from './ui.js';
import { openForm, openMove, FORM_TITLES } from './forms.js';
import { openRecord } from './views/record.js';
import { ui } from './views/common.js';
import * as V from './views/main-views.js';
import * as B from './views/biz-views.js';
import { reports, openSnapshot, manualSnapshot, timelineCSV, runReport } from './views/reports.js';
import { settings, editorAction } from './views/settings.js';
import { setup, saveSetup } from './views/setup.js';
import { searchView, openSearchResult, rememberSearch } from './views/search.js';
import { debts, addDebt, editDebt } from './views/debts.js';
import { transactions, txActions } from './views/transactions.js';
import { demoState } from './demo.js';

const REAL_DB = 'fcc-real', DEMO_DB = 'fcc-demo';
app.openRecord = openRecord;
app.openSnapshot = openSnapshot;
app.openOpening = () => { location.hash = '#/setup'; };

const SVG = (d) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICONS = {
  transactions: SVG('<path d="M4 6h16M4 12h16M4 18h10"/><circle cx="19" cy="18" r="2"/>'),
  overview: SVG('<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>'),
  budget: SVG('<circle cx="12" cy="12" r="9"/><path d="M12 3v9l6.4 6.4"/>'),
  personal: SVG('<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M16 15h2"/>'),
  income: SVG('<path d="M12 4v12M6 11l6 6 6-6M5 20h14"/>'),
  debts: SVG('<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/><path d="M16 13l3 3M19 13l-3 3"/>'),
  businesses: SVG('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>'),
  bizexp: SVG('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>'),
  tax: SVG('<path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>'),
  savings: SVG('<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>'),
  atm: SVG('<path d="M3 17l5-6 4 3 8-9"/><path d="M15 5h5v5"/>'),
  reports: SVG('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  settings: SVG('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  more: SVG('<path d="M4 6h16M4 12h16M4 18h16"/>'),
};
const SHORT = { transactions: 'Transactions', overview: 'Overview', budget: 'Budget', personal: 'Personal', debts: 'Debts', income: 'Income', businesses: 'Business', bizexp: 'Expenses', tax: 'Tax', savings: 'Savings', atm: 'ATM', reports: 'Reports', settings: 'Settings' };
const DEFAULT_LABELS = Object.fromEntries(E.defaultConfig().nav.map((n) => [n.id, n.label]));
const shortLabel = (n) => (n.label === DEFAULT_LABELS[n.id] && SHORT[n.id]) || (n.label.length > 10 ? n.label.split(' ')[0] : n.label);

function route() {
  const h = location.hash.replace(/^#\/?/, '');
  const [view = 'overview', ...rest] = h.split('/');
  return { view: view || 'overview', param: rest.join('/') };
}

function renderView({ view, param }) {
  if (!S().meta.setupComplete && !S().txns.length && view === 'overview') return V.overview();
  switch (view) {
    case 'overview': return V.overview();
    case 'transactions': return transactions();
    case 'budget': return V.budget();
    case 'personal': return V.personal();
    case 'debts': return debts();
    case 'income': return V.income();
    case 'businesses': return B.businesses();
    case 'biz': return B.bizDashboard(param);
    case 'bizexp': return B.bizExpenses();
    case 'tax': return B.tax();
    case 'savings': return V.savings();
    case 'atm': return B.atm();
    case 'reports': return reports();
    case 'settings': return settings(param);
    case 'setup': return setup();
    case 'search': return searchView();
    default: return V.overview();
  }
}

function navHtml(active) {
  const nav = C().nav.filter((n) => n.visible);
  const pinned = nav.filter((n) => n.pinned).slice(0, 4);
  const isActive = (id) => id === active || (active === 'biz' && id === 'businesses');
  const inMore = !pinned.some((n) => isActive(n.id));
  return pinned.map((n) => `<a href="#/${n.id}" class="${isActive(n.id) ? 'on' : ''}" aria-current="${isActive(n.id) ? 'page' : 'false'}">${ICONS[n.id] || ICONS.more}<span>${esc(shortLabel(n))}</span></a>`).join('') +
    `<button data-act="more" class="${inMore && active !== 'search' ? 'on' : ''}">${ICONS.more}<span>More</span></button>`;
}

function sideNav(active) {
  return C().nav.filter((n) => n.visible).map((n) => `<a href="#/${n.id}" class="${n.id === active || (active === 'biz' && n.id === 'businesses') ? 'on' : ''}">${ICONS[n.id] || ICONS.more}${esc(n.label)}</a>`).join('');
}

let lastRoute = '';
function render() {
  if (!app.state) return;
  const r = route();
  const key = r.view + '/' + r.param;
  const main = $('#main');
  let html;
  try { html = renderView(r); } catch (e) { console.error(e); html = `<div class="note warn"><b>Something went wrong showing this page.</b><br>${esc(e.message)}</div>`; }
  main.innerHTML = html;
  $('#bottom-nav').innerHTML = navHtml(r.view);
  $('#side-nav').innerHTML = sideNav(r.view);
  $('#demo-banner').hidden = !app.demo;
  const q = $('#q');
  if (r.view !== 'search' && document.activeElement !== q) q.value = '';
  if (key !== lastRoute) { window.scrollTo(0, 0); lastRoute = key; }
  afterRender();
}
app.render = render;

async function afterRender() {
  const st = $('[data-storage]');
  if (st) {
    const est = await store.estimate();
    const persisted = await navigator.storage?.persisted?.();
    st.textContent = `${S().txns.length} records, ${S().snapshots.length} snapshots${est ? ` · about ${(est.usage / 1048576).toFixed(1)} MB used of ${(est.quota / 1048576).toFixed(0)} MB available` : ''} · ${persisted ? 'Protected from automatic browser clean-up' : 'The browser may clear this storage if the device runs low on space — keep backups'}.`;
  }
}

// ---------- quick add & more ----------
function quickAdd() {
  const items = [['expense', 'Personal expense', '£'], ['debtpay', 'Debt repayment', '⇢'], ['debtadd', 'Add a debt', '−'], ['lime', 'Lime weekly payment', '🛴'], ['vanrent', 'Van rental (paid yourself)', '🚐'], ['biz_expense', 'Business expense', '🧾'], ['paye', 'Marston pay', '↓'], ['biz_income', 'Other business income', '▤'], ['income', 'Other income', '+'], ['move', 'Move budget between lines', '⇄'], ['transfer', 'Transfer / saving', '⇄'], ['valuation', 'Portfolio valuation', '⛁'], ['interest', 'Interest', '%'], ['tax_payment', 'Tax payment', '§']];
  const el = openSheet(`<div class="quick">${items.map(([k, l, i]) => `<button data-q="${k}"><i aria-hidden="true">${i}</i>${esc(l)}</button>`).join('')}</div>`, { title: 'Add' });
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-q]'); if (!b) return; closeSheet(el); if (b.dataset.q === 'debtadd') addDebt(); else if (b.dataset.q === 'move') openMove(); else if (b.dataset.q === 'debtpay') debtPay(); else if (b.dataset.q === 'vanrent') vanRental(); else openForm(b.dataset.q); });
}
function moreMenu() {
  const el = openSheet(`<ul class="menu">${C().nav.filter((n) => n.visible).map((n) => `<li><a href="#/${n.id}">${ICONS[n.id] || ICONS.more}${esc(n.label)}<span>›</span></a></li>`).join('')}</ul>`, { title: 'Sections' });
  el.addEventListener('click', (e) => { if (e.target.closest('a')) closeSheet(el); });
}

// Van rental you pay directly (not taken by Lime): a Van business expense
function vanRental() {
  const van = C().businesses.find((b) => b.id === 'van');
  if (!van) return openForm('biz_expense');
  return openForm('biz_expense', { preset: { businessId: 'van', categoryId: 'van_rental', taxTreatment: 'allowable', amount: van.weeklyRental || null, description: 'Weekly van rental' }, title: 'Van rental' });
}

// ---------- debts ----------
const curAcc = () => C().accounts.find((a) => a.owner === 'personal' && a.type === 'current' && !a.archived)?.id;
const debtAcc = (id) => C().accounts.find((a) => a.id === id) || C().accounts.find((a) => E.isDebt(a) && !a.archived);
function debtPay(id) {
  const all = C().accounts.filter((a) => E.isDebt(a) && !a.archived);
  if (!all.length) { toast('Add the debt first'); return addDebt(); }
  if (!id && all.length > 1) {
    // More than one debt: ask which, rather than guessing.
    const owed = Object.fromEntries(E.debtSummary(S(), today()).debts.map((x) => [x.account.id, x.owed]));
    const el = openSheet(`<ul class="menu">${all.map((a) => `<li><button data-pick="${esc(a.id)}">${esc(a.name)}<span>${money(owed[a.id] || 0)} owed ›</span></button></li>`).join('')}</ul>`, { title: 'Which debt are you paying?' });
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) { closeSheet(el); debtPay(b.dataset.pick); } });
    return null;
  }
  const d = debtAcc(id);
  return openForm('transfer', { preset: { fromAccountId: curAcc(), toAccountId: d.id, amount: d.payment || null, description: `Repayment – ${d.name}` }, title: `Repayment – ${d.name}`,
    onSaved: (t) => {
      const x = E.debtSummary(S(), today()).debts.find((y) => y.account.id === d.id);
      if (!x) return;
      if (t && x.lastEntered && t.date < x.lastEntered.date) toast(`This repayment is dated before the balance you entered on ${E.fmtDate(x.lastEntered.date)}, so it's treated as already in that balance. Edit its date if it came off after.`, 'warn');
      else toast(`${d.name}: ${E.fmtMoney(x.owed)} now owed`, 'ok');
    } });
}

// ---------- event delegation ----------
const ACTIONS = {
  go: (b) => { if (b.dataset.filter) ui.bizexpFilter = b.dataset.filter; if (b.dataset.tab) ui.reportsTab = b.dataset.tab; closeAllSheets(); location.hash = '#/' + b.dataset.to; },
  new: (b) => openForm(b.dataset.type, { preset: b.dataset.preset ? JSON.parse(b.dataset.preset) : null }),
  quick: quickAdd,
  'photos-offer': () => setConfig((c) => { c.evidence = { ...(c.evidence || {}), offerSaveToPhotos: c.evidence?.offerSaveToPhotos === false }; }, 'Changed the save-to-Photos offer for receipt photos'),
  'inv-value': (b) => openForm('valuation', { preset: { accountId: b.dataset.id }, title: 'Update investment value' }),
  'inv-deposit': (b) => openForm('transfer', { preset: { fromAccountId: curAcc(), toAccountId: b.dataset.id, budgetCategoryId: 'auto' }, title: 'Deposit' }),
  'inv-withdraw': (b) => openForm('transfer', { preset: { fromAccountId: b.dataset.id, toAccountId: curAcc(), budgetCategoryId: null }, title: 'Withdraw' }),
  'inv-dividend': (b) => openForm('interest', { preset: { accountId: b.dataset.id }, title: 'Dividend or interest' }),
  ...Object.fromEntries(Object.entries(txActions).map(([k, fn]) => [k, (b) => { fn(b); render(); }])),
  move: (b) => openMove({ from: b.dataset.from || null, to: b.dataset.to || null, amount: b.dataset.amount ? +b.dataset.amount : null, month: ui.month }),
  'debt-add': () => addDebt(),
  'debt-edit': (b) => editDebt(b.dataset.id),
  'debt-pay': (b) => debtPay(b.dataset.id),
  'van-rent': () => vanRental(),
  'debt-spend': (b) => openForm('expense', { preset: { accountId: b.dataset.id }, title: `Spending on ${debtAcc(b.dataset.id)?.name}` }),
  'debt-charge': (b) => { const d = debtAcc(b.dataset.id); openForm('expense', { preset: { accountId: d.id, categoryId: 'debt_interest', budgetCategoryId: '', merchant: d.lender || d.name, description: 'Interest / charge' }, title: `Interest or charge – ${d.name}` }); },
  'debt-balance': (b) => openForm('debt_balance', { preset: { accountId: b.dataset.id, owed: E.debtSummary(S(), today(), { includeArchived: true }).debts.find((x) => x.account.id === b.dataset.id)?.owed } }),
  more: moreMenu,
  'open-txn': (b) => openRecord(b.dataset.id),
  'open-snap': (b) => openSnapshot(b.dataset.id),
  'search-open': (b) => { rememberSearch(ui.searchQ); openSearchResult(b.dataset.type, b.dataset.id); },
  'search-for': (b) => { ui.searchQ = b.dataset.q; $('#q').value = b.dataset.q; rememberSearch(b.dataset.q); location.hash = '#/search'; render(); },
  'search-clear': () => { ui.searchF = null; render(); },
  seg: (b) => { ui[b.dataset.name] = b.dataset.v; render(); },
  'shift-month': (b) => { ui[b.dataset.key] = E.addMonths(ui[b.dataset.key], +b.dataset.n); render(); },
  'savings-rule': async (b) => {
    const op = b.dataset.do;
    if (op === 'apply') {
      const p = E.savingsRuleProposal(S(), today());
      if (!(await confirmDialog('Apply the new savings and investment targets?', { ok: 'Apply', detail: `From ${E.monthLabel(p.effectiveMonth)}: ${p.changes.map((c) => `${c.name} ${E.fmtMoney(c.after)}`).join(', ')}; ${p.investment.name} ${E.fmtMoney(p.investment.after)}.` }))) return;
      await replaceConfig(E.applySavingsRule(C(), p, p.effectiveMonth), `Savings threshold change applied from ${p.effectiveMonth} (confirmed)`);
    } else await setConfig((c) => { c.savingsRule.status = op === 'dismiss' ? 'dismissed' : 'watching'; c.savingsRule.decidedAt = new Date().toISOString(); }, op === 'dismiss' ? 'Savings threshold change declined' : 'Savings threshold rule reset to watching');
  },
  'tax-confirm': (b) => taxConfirm(b.dataset.ty),
  'snap-manual': manualSnapshot,
  'timeline-csv': timelineCSV,
  'report-csv': () => { const f = ui.reportFilter; const r = runReport(f.id, f); download(`${f.id}-${f.from}-to-${f.to}.csv`, r.csv || E.toCSV(r.headers, r.rows), 'text/csv'); },
  'export-csv': () => download(`all-records-${today()}.csv`, E.txnsCSV(S()), 'text/csv'),
  backup: (b) => backup(!!b.dataset.files),
  demo: (b) => switchDemo(b.dataset.on === '1'),
  'demo-reset': async () => { if (await confirmDialog('Reset the demonstration data?')) { await store.replaceAll(demoState(today())); app.state = await store.load(); app.memo.clear(); render(); toast('Demo data reset', 'ok'); } },
  passcode: (b) => passcode(b.dataset.op),
  erase: async () => {
    if (!(await confirmDialog(`Erase all ${app.demo ? 'demo' : 'real'} data on this device?`, { danger: true, ok: 'Erase everything', detail: 'Records, settings, snapshots and evidence files are deleted. This cannot be undone. Make a backup first.' }))) return;
    const word = await promptDialog('Type ERASE to confirm', { label: 'Confirmation', ok: 'Erase' });
    if (word !== 'ERASE') { toast('Not erased'); return; }
    await store.wipe(app.demo ? DEMO_DB : REAL_DB); location.hash = '#/overview'; location.reload();
  },
};
const CHANGE = {
  'set-month': (el) => { if (/^\d{4}-\d{2}$/.test(el.value)) { ui[el.dataset.key] = el.value; render(); } },
  'set-ty': (el) => { ui.ty = el.value; render(); },
  'cmp-range': (el) => { ui.cmpRange = el.value; render(); },
  'cmp-changed': (el) => { ui.cmpChanged = el.checked; render(); },
  restore: (el) => restore(el.files[0]),
  'tx-account': (el) => { ui.tx.accountId = el.value; ui.tx.limit = 150; render(); },
  'tx-reversed': (el) => { ui.tx.reversed = el.checked; render(); },
};
const FORMS = {
  setup: (f) => saveSetup(f),
  forecast: async (f) => { const { values, errors } = readForm(f); if (errors.length) return toast(errors[0], 'err'); const ty = f.dataset.ty; const clean = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== null)); await setConfig((c) => { c.tax.forecastOverrides = { ...(c.tax.forecastOverrides || {}), [ty]: clean }; }, `Forecast figures for ${ty} updated`); },
  'cmp-custom': (f) => { const { values: v } = readForm(f); if (![v.a0, v.a1, v.b0, v.b1].every(E.isDate)) return toast('Choose all four dates', 'err'); ui.cmpCustom = { a: [v.a0, v.a1], b: [v.b0, v.b1] }; render(); },
};
const LIVE_FORMS = {
  report: (f) => { const { values } = readForm(f); ui.reportFilter = { ...ui.reportFilter, ...values, business: values.business || '', category: values.category || '', source: values.source || '' }; if (!E.isDate(ui.reportFilter.from) || !E.isDate(ui.reportFilter.to)) return; render(); },
  'search-filters': (f) => { const { values } = readForm(f); ui.searchF = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v || ''])); render(); },
};

document.addEventListener('click', (e) => {
  const ed = e.target.closest('[data-ed]');
  if (ed) { e.preventDefault(); editorAction(ed); return; }
  const b = e.target.closest('[data-act]');
  if (!b || b.tagName === 'INPUT' || b.tagName === 'SELECT') return;
  const fn = ACTIONS[b.dataset.act];
  if (fn) { e.preventDefault(); Promise.resolve(fn(b)).catch((err) => { console.error(err); toast(err.message || 'Something went wrong', 'err'); }); }
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-act-change]');
  if (el && CHANGE[el.dataset.actChange]) { CHANGE[el.dataset.actChange](el); return; }
  const f = e.target.closest('form[data-form]');
  if (f && LIVE_FORMS[f.dataset.form]) LIVE_FORMS[f.dataset.form](f);
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-form]');
  if (f && FORMS[f.dataset.form]) { e.preventDefault(); FORMS[f.dataset.form](f); }
  else if (f && LIVE_FORMS[f.dataset.form]) e.preventDefault();
});
window.addEventListener('hashchange', () => { closeAllSheets(); render(); });
// Live filter box on Transactions: re-render as you type, keeping the cursor in the box.
let txTimer;
document.addEventListener('input', (e) => {
  const el = e.target.closest('[data-act-input="tx-q"]');
  if (!el) return;
  clearTimeout(txTimer);
  txTimer = setTimeout(() => {
    ui.tx.q = el.value; ui.tx.limit = 150; render();
    const n = $('.tx-q'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
  }, 250);
});

// Global search box (in the header, available everywhere)
let sTimer;
function bindSearch() {
  const q = $('#q');
  q.addEventListener('input', () => {
    clearTimeout(sTimer);
    sTimer = setTimeout(() => { ui.searchQ = q.value; if (route().view !== 'search') location.hash = '#/search'; else render(); q.focus(); }, 180);
  });
  q.addEventListener('focus', () => { if (route().view !== 'search' && !q.value) { ui.searchQ = ''; location.hash = '#/search'; } });
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { rememberSearch(q.value); q.blur(); } if (e.key === 'Escape') { q.value = ''; ui.searchQ = ''; history.back(); } });
  document.addEventListener('keydown', (e) => { if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); q.focus(); } });
}

// ---------- tax confirmation ----------
function taxConfirm(ty) {
  const tp = E.taxPosition(S(), ty, E.taxYearRange(ty)[1] < today() ? E.taxYearRange(ty)[1] : today());
  const est = { incomeTax: tp.forecast.incomeTax, class4: tp.forecast.class4, selfAssessment: tp.forecast.selfAssessment, tradingProfit: tp.forecast.tradingProfit };
  const el = openSheet(`<form><p class="muted small">The app's current forecast will be stored alongside your confirmed figures.</p>
    ${field({ name: 'date', label: 'Date confirmed', type: 'date', required: true }, today())}
    ${field({ name: 'incomeTax', label: 'Income Tax (total)', type: 'money', required: true }, est.incomeTax)}${field({ name: 'class4', label: 'Class 4 NI', type: 'money', required: true }, est.class4)}
    ${field({ name: 'selfAssessment', label: 'Amount due via self-assessment', type: 'money', required: true }, est.selfAssessment)}${field({ name: 'notes', label: 'Notes (e.g. accountant name, adjustments)', type: 'textarea' })}
    <div class="row-btns"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save</button></div></form>`, { title: `Confirmed figures ${ty}` });
  el.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const { values: v, errors } = readForm(e.target); if (errors.length) return toast(errors[0], 'err');
    const r = await addTxn({ kind: 'tax_confirmation', date: v.date, taxYear: ty, estimate: est, confirmed: { incomeTax: v.incomeTax, class4: v.class4, selfAssessment: v.selfAssessment }, notes: v.notes });
    if (!r.errors) closeSheet(el);
  };
}

// ---------- backup / restore ----------
async function backup(withFiles) {
  let files = null;
  if (withFiles) {
    toast('Preparing backup…');
    files = [];
    for (const f of await store.allFiles()) files.push({ id: f.id, name: f.name, type: f.type, size: f.size, uploadedAt: f.uploadedAt, txnId: f.txnId, data: await store.blobToDataURL(f.blob) });
  }
  const b = E.makeBackup(S(), files);
  download(`finance-backup-${app.demo ? 'DEMO-' : ''}${today()}.json`, JSON.stringify(b), 'application/json');
  if (!app.demo) await setMeta({ lastBackup: new Date().toISOString() });
}
async function restore(file) {
  if (!file) return;
  try {
    const { state, files } = E.readBackup(await file.text());
    if (state.meta?.demo && !app.demo && !(await confirmDialog('This backup is from the demonstration environment. Restore it into your real records?', { danger: true, ok: 'Restore anyway' }))) return;
    if (!(await confirmDialog(`Replace all ${app.demo ? 'demo' : 'real'} data with this backup?`, { danger: true, ok: 'Replace with backup', detail: `${state.txns.length} records, ${state.snapshots.length} snapshots${files ? `, ${files.length} evidence files` : ', no evidence files'}. Your current data on this device will be overwritten.` }))) return;
    const fileRecs = [];
    for (const f of files || []) fileRecs.push({ ...f, blob: await store.dataURLToBlob(f.data), data: undefined });
    await store.replaceAll(state, fileRecs);
    app.state = await store.load(); app.memo.clear(); render(); toast('Backup restored', 'ok');
  } catch (e) { toast(e.message || 'Could not read that backup', 'err'); }
}

// ---------- demo ----------
async function switchDemo(on) {
  localStorage.setItem('fcc-mode', on ? 'demo' : 'real');
  location.hash = '#/overview';
  location.reload();
}

// ---------- passcode (privacy screen, not encryption) ----------
async function hashPin(pin, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 150000, hash: 'SHA-256' }, key, 256);
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}
async function passcode(op) {
  if (op === 'remove') { if (await confirmDialog('Remove the passcode?')) { localStorage.removeItem('fcc-lock'); render(); toast('Passcode removed'); } return; }
  const el = openSheet(`<form>${field({ name: 'a', label: 'New passcode (at least 4 characters)', required: true })}${field({ name: 'b', label: 'Repeat passcode', required: true })}<div class="row-btns"><button class="btn primary">Save passcode</button></div></form>`, { title: 'Set passcode' });
  for (const i of el.querySelectorAll('input')) { i.type = 'password'; i.autocomplete = 'new-password'; i.inputMode = 'numeric'; }
  el.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const a = el.querySelector('[name=a]').value, b = el.querySelector('[name=b]').value;
    if (a.length < 4) return toast('Use at least 4 characters', 'err');
    if (a !== b) return toast('The passcodes do not match', 'err');
    const salt = E.uid('salt');
    localStorage.setItem('fcc-lock', JSON.stringify({ salt, hash: await hashPin(a, salt) }));
    closeSheet(el); render(); toast('Passcode set', 'ok');
  };
}
function lockScreen() {
  const lock = JSON.parse(localStorage.getItem('fcc-lock') || 'null');
  if (!lock) return Promise.resolve();
  return new Promise((resolve) => {
    const d = document.createElement('div');
    d.className = 'lock';
    d.innerHTML = `<form><h1>Finance control centre</h1><label for="pin">Passcode</label><input id="pin" type="password" inputmode="numeric" autocomplete="current-password"><button class="btn primary">Unlock</button><p class="err" role="alert"></p>
      <p class="muted small">Forgotten it? Clearing this site's data in your browser removes the passcode and your records — restore from a backup afterwards.</p></form>`;
    document.body.appendChild(d);
    d.querySelector('input').focus();
    d.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      const ok = (await hashPin(d.querySelector('input').value, lock.salt)) === lock.hash;
      if (ok) { d.remove(); resolve(); } else { d.querySelector('.err').textContent = 'That passcode is not right.'; d.querySelector('input').value = ''; }
    };
  });
}

// ---------- start ----------
async function boot() {
  bindSearch();
  $('#fab').addEventListener('click', quickAdd);
  await lockScreen();
  app.demo = localStorage.getItem('fcc-mode') === 'demo';
  try {
    await store.open(app.demo ? DEMO_DB : REAL_DB);
    let s = await store.load();
    if (app.demo && !s.txns.length) { await store.replaceAll(demoState(today())); s = await store.load(); }
    app.state = s;
  } catch (e) {
    $('#main').innerHTML = `<div class="note warn"><b>Your data could not be opened.</b><br>${esc(e.message)}<br>Private browsing can block storage. Open the app in a normal browser tab.</div>`;
    return;
  }
  const made = await runAutoSnapshots();
  render();
  if (made) toast(`${made} snapshot${made > 1 ? 's' : ''} saved for completed periods`, 'ok');
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    // When a new version takes over, reload once so you're never left on old code.
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded && !document.querySelector('.sheet, dialog[open]')) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((r) => {
      r.update().catch(() => {});
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') r.update().catch(() => {}); });
    }).catch(() => {});
  }
}
boot();
