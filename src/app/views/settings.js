// Settings / Editor Mode: change the structure of the app without code. History is never rewritten.
import { app, S, C, E, today, setConfig, replaceConfig, store, setMeta } from '../core.js';
import { esc, money, field, readForm, openSheet, closeSheet, confirmDialog, toast, download, empty, promptDialog } from '../ui.js';
import { card, pageHead } from './common.js';

const used = (pred) => S().txns.some(pred);
const SECTIONS = [
  ['Budget targets and structure', [['budget', 'Budget categories, headings and amounts'], ['surplus', 'Extra income rule (80/10/10)']]],
  ['Accounts and savings', [['accounts', 'Accounts (bank, savings, investments, business)'], ['savingsrule', 'Emergency fund and savings threshold']]],
  ['Businesses and income', [['businesses', 'Businesses, clients, work types and expense categories'], ['income', 'Income sources'], ['personalcats', 'Personal spending categories']]],
  ['Business settings', [['atm', 'ATM arrangement (percentages, threshold, entitlements)']]],
  ['Tax configuration', [['tax', 'Tax rules by year and tax settings']]],
  ['Application structure', [['nav', 'Navigation sections'], ['widgets', 'Overview widgets'], ['fields', 'Custom fields'], ['snapshots', 'Automatic snapshots']]],
  ['Your data', [['data', 'Backup, restore, export, demo and passcode'], ['log', 'Change log']]],
];

export function settings(section) {
  if (!section) {
    return pageHead('Settings / Editor Mode', '', 'Edit the app’s structure here. Changing structure never alters past records: renamed or archived items keep their history. To change a record, open it from any list.') +
      SECTIONS.map(([g, items]) => card(g, `<ul class="menu">${items.map(([id, l]) => `<li><button data-act="go" data-to="settings/${id}">${esc(l)}<span>›</span></button></li>`).join('')}</ul>`)).join('') +
      `<p class="muted small">Opening position: <button class="btn sm" data-act="go" data-to="setup">Edit opening balances</button></p>`;
  }
  const fn = EDITORS[section];
  const label = SECTIONS.flatMap(([, i]) => i).find(([id]) => id === section)?.[1] || 'Settings';
  return `<div class="crumbs"><button class="btn sm" data-act="go" data-to="settings">‹ Settings</button></div>` + pageHead(label) + (fn ? fn() : empty('Unknown section'));
}

// --- generic helpers ---
export function formSheet(title, fields, values, onSave, { danger = null } = {}) {
  const el = openSheet(`<form novalidate><div class="errs" role="alert"></div>${fields.map((f) => field(f, values[f.name])).join('')}
    <div class="row-btns sticky">${danger ? `<button type="button" class="btn danger ghost" data-danger>${esc(danger.label)}</button>` : ''}<button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save</button></div></form>`, { title });
  const form = el.querySelector('form');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const { values: v, errors } = readForm(form);
    for (const f of fields) if (f.required && (v[f.name] === null || v[f.name] === '')) errors.push(`${f.label} is required.`);
    if (errors.length) { form.querySelector('.errs').innerHTML = errors.map((x) => `<p>${esc(x)}</p>`).join(''); return; }
    const err = await onSave(v);
    if (err) { form.querySelector('.errs').innerHTML = `<p>${esc(err)}</p>`; return; }
    closeSheet(el);
  };
  if (danger) form.querySelector('[data-danger]').onclick = async () => { if (await danger.run()) closeSheet(el); };
  return el;
}
const move = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; };
const rowBtns = (kind, i, extra = '') => `<span class="row-tools"><button class="icon-btn" data-ed="${kind}" data-op="up" data-i="${i}" aria-label="Move up">↑</button><button class="icon-btn" data-ed="${kind}" data-op="down" data-i="${i}" aria-label="Move down">↓</button><button class="btn sm" data-ed="${kind}" data-op="edit" data-i="${i}">Edit</button>${extra}</span>`;
export const slug = (s) => (s || 'item').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24) + '_' + Math.random().toString(36).slice(2, 6);

// --- Budget ---
function budgetEditor() {
  const m = E.monthOf(today());
  const cats = C().budget.categories;
  const groups = C().budget.groups;
  const total = E.budgetTotal(C(), m);
  return `<p class="note">Current monthly total: <b>${money(total)}</b> — always the sum of the active lines below. A change applies from the month you choose; earlier months keep their old amounts.</p>
    ${card('Headings', `<ul class="ed">${groups.map((g, i) => `<li><span><b>${esc(g.name)}</b>${g.archived ? ' <em class="tag">archived</em>' : ''}</span>${rowBtns('group', i)}</li>`).join('')}</ul><button class="btn sm" data-ed="group" data-op="add">+ Heading</button>`)}
    ${card('Categories', `<ul class="ed">${cats.map((c, i) => { const e = E.targetEntry(c, m); const arch = c.archivedFrom && c.archivedFrom <= m; return `<li class="${arch ? 'muted' : ''}"><span><b>${esc(c.name)}</b><small>${money(e?.amount || 0)} · ${esc(E.CATEGORY_KINDS[c.kind])} · ${esc(groups.find((g) => g.id === c.groupId)?.name || 'No heading')}${e && !e.included ? ' · not in budget' : ''}${c.carryForward ? ' · unspent rolls over' : ''}${arch ? ` · archived from ${E.monthLabel(c.archivedFrom)}` : ''}</small></span>${rowBtns('cat', i)}</li>`; }).join('')}</ul>
      <button class="btn sm primary" data-ed="cat" data-op="add">+ Category</button>`)}`;
}
function catFields(c) {
  const m = E.monthOf(today());
  return [
    { name: 'name', label: 'Name', required: true }, { name: 'description', label: 'Description' },
    { name: 'groupId', label: 'Heading', type: 'select', options: [['', 'None'], ...C().budget.groups.filter((g) => !g.archived).map((g) => [g.id, g.name])] },
    { name: 'amount', label: 'Monthly budget', type: 'money', required: true }, { name: 'from', label: 'Applies from', type: 'month', required: true, hint: 'Earlier months keep their previous budget.' },
    { name: 'included', label: 'Included in the monthly budget total', type: 'checkbox' },
    { name: 'kind', label: 'Type', type: 'select', options: Object.entries(E.CATEGORY_KINDS), hint: 'Saving, investment and internal capital lines track money paid in: going past the plan is not an overspend.' },
    { name: 'recurring', label: 'Recurring every month', type: 'checkbox' }, { name: 'carryForward', label: 'Roll anything unspent into next month', type: 'checkbox' },
    { name: 'targetDate', label: 'Target date', type: 'date' },
    { name: 'linkAccountId', label: 'Money paid into this account counts against this line', type: 'select', options: [['', 'None'], ...C().accounts.map((a) => [a.id, a.name])] },
    { name: 'notes', label: 'Notes', type: 'textarea' },
    ...(c ? [{ name: 'archivedFrom', label: 'Archive from month (leave blank to keep active)', type: 'month' }] : []),
  ].map((f) => (f.name === 'from' ? { ...f, value: m } : f));
}

// --- Accounts ---
function accountsEditor() {
  const bal = E.balances(S(), today());
  const owners = [['personal', 'Personal'], ...C().businesses.map((b) => [b.id, b.name])];
  return `<p class="note">Choose which savings accounts count towards your emergency fund with "Counts towards emergency fund".</p>` +
    owners.map(([o, l]) => card(l, `<ul class="ed">${C().accounts.map((a, i) => (a.owner === o ? `<li class="${a.archived ? 'muted' : ''}"><span><b>${esc(a.name)}</b><small>${esc(E.ACCOUNT_TYPES[a.type])} · ${money(bal[a.id]?.balance || 0)}${a.rate != null ? ` · ${a.rate}%` : ''}${a.emergency ? ' · emergency fund' : ''}${a.archived ? ' · archived' : ''}</small></span>${rowBtns('acc', i)}</li>` : '')).join('')}</ul>`)).join('') +
    `<button class="btn primary" data-ed="acc" data-op="add">+ Account</button>`;
}
const accFields = () => [
  { name: 'name', label: 'Name', required: true },
  { name: 'type', label: 'Type', type: 'select', options: Object.entries(E.ACCOUNT_TYPES) },
  { name: 'owner', label: 'Belongs to', type: 'select', options: [['personal', 'Personal'], ...C().businesses.map((b) => [b.id, b.name])], hint: 'Business money is never counted as personal money.' },
  { name: 'rate', label: 'Interest rate %', type: 'pct' }, { name: 'limit', label: 'Balance limit', type: 'money' },
  { name: 'emergency', label: 'Counts towards emergency fund', type: 'checkbox' },
  { name: 'depositedBefore', label: 'Investments only: total you had deposited before the starting balance', type: 'money', hint: 'Optional. Lets the app show an all-time gain/loss as well as the gain since you started using it.' },
  { name: 'notes', label: 'Notes', type: 'textarea' }, { name: 'archived', label: 'Archived (hidden from forms, history kept)', type: 'checkbox' },
];

// --- Businesses ---
function businessesEditor() {
  return C().businesses.map((b, bi) => card(b.name, `<p class="muted small">${esc(b.description || '')} · ${esc({ sole_trader: 'Sole trader', limited_company: 'Limited company', partnership: 'Partnership' }[b.structure] || b.structure)}${b.archived ? ' · archived' : ''}</p>
    <button class="btn sm" data-ed="biz" data-op="edit" data-i="${bi}">Edit business</button>
    <h3>Clients / platforms</h3><ul class="ed">${b.clients.map((c, i) => `<li><span>${esc(c.name)}</span><span class="row-tools"><button class="btn sm" data-ed="client" data-b="${bi}" data-op="edit" data-i="${i}">Rename</button></span></li>`).join('')}</ul><button class="btn sm" data-ed="client" data-b="${bi}" data-op="add">+ Client</button>
    <h3>Work / income types</h3><ul class="ed">${b.workTypes.map((c, i) => `<li><span>${esc(c.name)}</span><span class="row-tools"><button class="btn sm" data-ed="wtype" data-b="${bi}" data-op="edit" data-i="${i}">Rename</button></span></li>`).join('')}</ul><button class="btn sm" data-ed="wtype" data-b="${bi}" data-op="add">+ Work type</button>
    <h3>Expense categories</h3><ul class="ed">${b.expenseCategories.map((c, i) => `<li class="${c.archived ? 'muted' : ''}"><span>${esc(c.name)}<small>${esc(E.TAX_TREATMENTS[c.defaultTax])}${c.archived ? ' · archived' : ''}</small></span><span class="row-tools"><button class="icon-btn" data-ed="ecat" data-b="${bi}" data-op="up" data-i="${i}" aria-label="Move up">↑</button><button class="btn sm" data-ed="ecat" data-b="${bi}" data-op="edit" data-i="${i}">Edit</button></span></li>`).join('')}</ul><button class="btn sm" data-ed="ecat" data-b="${bi}" data-op="add">+ Expense category</button>`)).join('') +
    `<button class="btn primary" data-ed="biz" data-op="add">+ Business or management unit</button>`;
}

const simpleList = (key, title, items, extra = (x) => '') => card(title, `<ul class="ed">${items.map((x, i) => `<li class="${x.archived ? 'muted' : ''}"><span><b>${esc(x.name)}</b><small>${extra(x)}${x.archived ? ' · archived' : ''}</small></span>${rowBtns(key, i)}</li>`).join('')}</ul><button class="btn sm primary" data-ed="${key}" data-op="add">+ Add</button>`);

const EDITORS = {
  budget: budgetEditor,
  accounts: accountsEditor,
  businesses: businessesEditor,
  income: () => simpleList('src', 'Income sources', C().incomeSources, (x) => (x.type === 'paye' ? 'PAYE employment' : 'Other income')) + '<p class="muted small">Business income is recorded against a business instead. Add a business for any new self-employed activity.</p>',
  personalcats: () => simpleList('pcat', 'Personal spending categories', C().personalCategories, (x) => `Budget line: ${esc(C().budget.categories.find((c) => c.id === x.budgetCategoryId)?.name || 'none')}`),
  priority: () => card('Order money is applied in', `<ol class="ed">${C().allocationPriority.map((t, i) => `<li><span><b>${i + 1}. ${esc(C().tierLabels[t] || t)}</b>${['business_costs', 'tax_reserve'].includes(t) ? '<small>Taken off business income before it reaches the budget</small>' : ''}</span><span class="row-tools"><button class="icon-btn" data-ed="tier" data-op="up" data-i="${i}" aria-label="Move up">↑</button><button class="icon-btn" data-ed="tier" data-op="down" data-i="${i}" aria-label="Move down">↓</button><button class="btn sm" data-ed="tier" data-op="edit" data-i="${i}">Rename</button></span></li>`).join('')}</ol><p class="muted small">"Suggest split" in Fund budget follows this order. You can always change the split by hand.</p>`),
  surplus: () => { const r = C().surplusRule; const tot = r.lines.reduce((a, l) => a + (l.pct || 0), 0); return card('Extra income rule', `<p>When the personal income you receive in a month is more than that month's budget, the extra is added to these budget lines for that month:</p><ul class="ed">${r.lines.map((l, i) => `<li><span><b>${l.pct}%</b> → ${esc(C().budget.categories.find((c) => c.id === l.categoryId)?.name || l.categoryId)}</span><span class="row-tools"><button class="btn sm" data-ed="sline" data-op="edit" data-i="${i}">Edit</button><button class="btn sm" data-ed="sline" data-op="del" data-i="${i}">Remove</button></span></li>`).join('')}</ul>
    <p class="${tot === 100 ? 'muted' : 'note warn'} small">Total ${tot}%${tot !== 100 ? ' — any extra not covered is not added to the budget.' : ''}</p>
    <div class="row-btns left"><button class="btn sm" data-ed="sline" data-op="add">+ Line</button><button class="btn sm ${r.enabled ? '' : 'primary'}" data-ed="surplus" data-op="toggle">${r.enabled ? 'Switch rule off' : 'Switch rule on'}</button></div><p class="muted small">Status: <b>${r.enabled ? 'On' : 'Off'}</b>. Income counts after business-cost and tax set-asides. It updates through the month as income arrives; next month starts from your normal budget again.</p>`); },
  savingsrule: () => { const r = C().savingsRule; return card('Emergency fund', `<p>Target: <b>${money(C().emergencyFund.target)}</b></p><button class="btn sm" data-ed="ef" data-op="edit">Edit target</button>`) +
    card('Savings threshold rule', `<p>When qualifying savings reach <b>${money(r.threshold)}</b>, propose:</p><ul class="ed">${r.changes.map((c, i) => `<li><span>${esc(C().budget.categories.find((x) => x.id === c.categoryId)?.name || c.categoryId)} → <b>${money(c.after)}</b></span><span class="row-tools"><button class="btn sm" data-ed="sch" data-op="edit" data-i="${i}">Edit</button><button class="btn sm" data-ed="sch" data-op="del" data-i="${i}">Remove</button></span></li>`).join('')}</ul>
    <p>Freed money goes to: <b>${esc(C().budget.categories.find((x) => x.id === r.investmentCategoryId)?.name || '—')}</b></p>
    <div class="row-btns left"><button class="btn sm" data-ed="sch" data-op="add">+ Change</button><button class="btn sm" data-ed="srule" data-op="edit">Threshold and destination</button></div><p class="muted small">Status: ${esc(r.enabled ? r.status : 'off')}. Nothing changes until you confirm the proposal.</p>`); },
  atm: () => { const a = C().atm; return card('ATM arrangement', `<dl class="kv"><dt>Operator entitlement on funded payouts</dt><dd>${a.operatorPayoutPct}%</dd><dt>Capital threshold for live participation</dt><dd>${money(a.capitalThreshold)}</dd><dt>Share of realised live profit above HWM</dt><dd>${a.livePct}% (ATM keeps ${100 - a.livePct}%)</dd><dt>High-water mark updates before eligibility</dt><dd>${a.hwmUpdatesBeforeEligibility ? 'Yes' : 'No'}</dd><dt>Entitlements</dt><dd>${a.entitlementMode === 'against_capital_first' ? 'Set against internal capital first, then payable' : 'Payable immediately'}</dd><dt>Opening capital introduced</dt><dd>${money(a.openingCapitalIntroduced)}</dd><dt>Opening high-water mark</dt><dd>${money(a.openingHWM)}</dd><dt>Tax treatment note</dt><dd>${esc(a.entitlementTaxTreatment)}</dd></dl><button class="btn primary" data-ed="atmcfg" data-op="edit">Edit arrangement</button>
    <p class="muted small">ATM's legal/tax structure is set on the business (Settings → Businesses). It is treated as part of your sole-trader income unless you change it.</p>`); },
  tax: taxEditor,
  nav: () => card('Navigation', `<ul class="ed">${C().nav.map((n, i) => `<li><span><b>${esc(n.label)}</b><small>${n.visible ? 'Visible' : 'Hidden'}${n.pinned ? ' · in bottom bar' : ''}</small></span>${rowBtns('nav', i)}</li>`).join('')}</ul><p class="muted small">Up to 4 sections sit in the bottom bar; the rest are under More.</p>`),
  widgets: () => card('Overview widgets', `<ul class="ed">${C().widgets.map((n, i) => `<li><span><b>${esc(n.label)}</b><small>${n.visible ? 'Shown' : 'Hidden'}</small></span>${rowBtns('widget', i)}</li>`).join('')}</ul>`),
  fields: () => card('Custom fields', `<ul class="ed">${C().customFields.map((f, i) => `<li class="${f.archived ? 'muted' : ''}"><span><b>${esc(f.label)}</b><small>${esc(f.type)} · ${esc((f.appliesTo || []).map((k) => E.KINDS[k]).join(', ') || 'all records')}</small></span>${rowBtns('cfield', i)}</li>`).join('') || '<li class="muted">None yet</li>'}</ul><button class="btn sm primary" data-ed="cfield" data-op="add">+ Custom field</button><p class="muted small">Custom fields appear on the entry forms they apply to and are searchable.</p>`),
  snapshots: () => card('Automatic snapshots', `<p>Status: <b>${C().snapshots.auto ? 'On' : 'Off'}</b>. Taken ${C().snapshots.graceDays} days after each month end, quarter end and tax-year end, the next time you open the app.</p><button class="btn sm" data-ed="snapcfg" data-op="edit">Edit</button>`),
  log: () => card('Change log', `<ol class="audit">${(C().changeLog || []).map((l) => `<li><b>${esc(new Date(l.at).toLocaleString('en-GB'))}</b> — ${esc(l.what)}</li>`).join('') || '<li class="muted">No structural changes yet.</li>'}</ol>`),
  data: dataEditor,
};

function taxEditor() {
  const years = Object.keys(C().taxRules).sort().reverse();
  const T = C().tax;
  return card('Tax settings', `<dl class="kv"><dt>Current tax year</dt><dd>${esc(T.currentYear)}</dd><dt>Marston (PAYE) pay</dt><dd>${T.payeSettledAtSource !== false ? 'Treated as fully taxed at source (recommended)' : 'Checked against PAYE tax recorded on payslips'}</dd><dt>Offset a loss in one business against another's profit</dt><dd>${T.offsetTradingLosses ? 'Yes' : 'No (conservative)'}</dd><dt>Capital purchases deducted (cash basis)</dt><dd>${T.capitalPurchasesDeductible ? 'Yes' : 'No'}</dd><dt>Paying voluntary Class 2</dt><dd>${T.payVoluntaryClass2 ? 'Yes' : 'No'}</dd></dl><button class="btn sm" data-ed="taxset" data-op="edit">Edit settings</button>`) +
    card('Tax rules by year', `<ul class="ed">${years.map((y) => `<li><span><b>${esc(y)}</b><small>${esc(C().taxRules[y].jurisdiction)} · PA ${money(C().taxRules[y].personalAllowance, { whole: true })} · ${C().taxRules[y].basicRate}/${C().taxRules[y].higherRate}/${C().taxRules[y].additionalRate}% · Class 4 ${C().taxRules[y].class4.mainRate}%/${C().taxRules[y].class4.upperRate}%</small></span><span class="row-tools"><button class="btn sm" data-ed="taxyear" data-op="edit" data-y="${esc(y)}">Edit</button></span></li>`).join('')}</ul>
    <button class="btn sm primary" data-ed="taxyear" data-op="add">+ Add next tax year (copies the latest)</button><p class="muted small">Rates are data, not code. Check them against GOV.UK each April.</p>`);
}
const taxFields = [
  ['jurisdiction', 'Jurisdiction', 'text'], ['personalAllowance', 'Personal Allowance', 'money'], ['taperThreshold', 'Allowance taper starts at (adjusted net income)', 'money'],
  ['basicBand', 'Basic-rate band (taxable income)', 'money'], ['additionalThreshold', 'Additional rate starts at (taxable income)', 'money'],
  ['basicRate', 'Basic rate %', 'pct'], ['higherRate', 'Higher rate %', 'pct'], ['additionalRate', 'Additional rate %', 'pct'],
  ['savings.startingBand', 'Starting rate for savings band', 'money'], ['savings.psaBasic', 'Personal Savings Allowance (basic)', 'money'], ['savings.psaHigher', 'Personal Savings Allowance (higher)', 'money'], ['savings.psaAdditional', 'Personal Savings Allowance (additional)', 'money'],
  ['class4.lpl', 'Class 4 lower profits limit', 'money'], ['class4.upl', 'Class 4 upper profits limit', 'money'], ['class4.mainRate', 'Class 4 main rate %', 'pct'], ['class4.upperRate', 'Class 4 upper rate %', 'pct'],
  ['class2.spt', 'Class 2 small profits threshold', 'money'], ['class2.weeklyRate', 'Class 2 voluntary weekly rate', 'money'],
  ['class1.pt', 'Class 1 primary threshold (info)', 'money'], ['class1.uel', 'Class 1 upper earnings limit (info)', 'money'], ['class1.mainRate', 'Class 1 main rate % (info)', 'pct'], ['class1.upperRate', 'Class 1 upper rate % (info)', 'pct'],
];
const getP = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
const setP = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => (a[k] ||= {}), o)[last] = v; };

function dataEditor() {
  return card('Backup and restore', `<p>Your data is stored on this device only (in the browser's database). Back up regularly, and before changing phone or clearing browser data.</p>
    <div class="row-btns left wrap"><button class="btn primary" data-act="backup" data-files="1">Full backup (with evidence files)</button><button class="btn" data-act="backup">Backup without files</button>
    <label class="btn file-btn">Restore from backup<input type="file" accept="application/json,.json" data-act-change="restore" hidden></label></div>
    <p class="muted small">Last backup: ${S().meta.lastBackup ? esc(new Date(S().meta.lastBackup).toLocaleString('en-GB')) : 'never'}</p>`) +
    card('Receipt photos', `<p>${C().evidence?.offerSaveToPhotos === false ? 'The app does not offer to save new receipt photos to your Photos.' : 'After you add a receipt photo, the app offers to save a copy to your Photos (one tap: Save Image).'}</p>
      <p class="muted small">iPhone doesn't let web apps save to Photos without asking. Prefer it fully automatic? Take receipts with the Camera app, which saves them to Photos, then choose them from your library in the app.</p>
      <button class="btn sm" data-act="photos-offer">${C().evidence?.offerSaveToPhotos === false ? 'Turn the offer on' : 'Stop offering'}</button>`) +
    card('Export', `<div class="row-btns left wrap"><button class="btn" data-act="export-csv">All records as CSV</button><button class="btn" data-act="go" data-to="reports" data-tab="reports">Reports…</button></div>`) +
    card('Demonstration environment', app.demo ? `<p class="note warn">You are in the demonstration environment. It uses separate storage filled with example records. Nothing here touches your real records.</p><div class="row-btns left"><button class="btn primary" data-act="demo" data-on="0">Back to my real records</button><button class="btn" data-act="demo-reset">Reset demo data</button></div>`
      : `<p>Explore the app with clearly labelled example data, kept completely separate from your real records.</p><button class="btn" data-act="demo" data-on="1">Open demonstration environment</button>`) +
    card('Passcode', `<p>${localStorage.getItem('fcc-lock') ? 'A passcode is set. The app asks for it when opened.' : 'Ask for a passcode when the app opens.'}</p><p class="muted small">This hides your figures from casual access. It does not encrypt data stored on the device; use your phone's own lock as well.</p>
      <div class="row-btns left"><button class="btn" data-act="passcode" data-op="set">${localStorage.getItem('fcc-lock') ? 'Change passcode' : 'Set passcode'}</button>${localStorage.getItem('fcc-lock') ? '<button class="btn" data-act="passcode" data-op="remove">Remove passcode</button>' : ''}</div>`) +
    card('Storage', `<p data-storage>Checking…</p>`) +
    card('Erase', `<p>Permanently delete all ${app.demo ? 'demo' : 'real'} records, settings and evidence on this device.</p><button class="btn danger" data-act="erase">Erase everything</button>`);
}

// ---- editor actions ----
export async function editorAction(btn) {
  const { ed, op } = btn.dataset; const i = +btn.dataset.i; const bi = +btn.dataset.b;
  const m = E.monthOf(today());
  const cfg = C();
  const commit = (fn, what) => setConfig(fn, what);
  switch (ed) {
    case 'group':
      if (op === 'add') return formSheet('New heading', [{ name: 'name', label: 'Name', required: true }], {}, (v) => commit((c) => c.budget.groups.push({ id: slug(v.name), name: v.name }), `Added budget heading "${v.name}"`));
      if (op === 'up' || op === 'down') return commit((c) => move(c.budget.groups, i, op === 'up' ? -1 : 1), 'Reordered budget headings');
      if (op === 'edit') { const g = cfg.budget.groups[i]; return formSheet('Edit heading', [{ name: 'name', label: 'Name', required: true }, { name: 'archived', label: 'Archived', type: 'checkbox' }], g, (v) => commit((c) => Object.assign(c.budget.groups[i], v), `Edited heading "${g.name}"`), { danger: cfg.budget.categories.some((c) => c.groupId === g.id) ? null : { label: 'Delete', run: async () => (await confirmDialog(`Delete heading "${g.name}"?`, { danger: true, ok: 'Delete' })) && (await commit((c) => c.budget.groups.splice(i, 1), `Deleted heading "${g.name}"`), true) } }); }
      break;
    case 'cat': {
      if (op === 'up' || op === 'down') return commit((c) => move(c.budget.categories, i, op === 'up' ? -1 : 1), 'Reordered budget categories');
      const c0 = op === 'edit' ? cfg.budget.categories[i] : null;
      const e = c0 ? E.targetEntry(c0, m) : null;
      const vals = c0 ? { ...c0, amount: e?.amount ?? 0, included: e?.included ?? true, from: m } : { kind: 'spending', tier: 'essential', included: true, recurring: true, from: m, groupId: cfg.budget.groups[0]?.id };
      const inUse = c0 && used((t) => t.budgetCategoryId === c0.id || (t.lines || []).some((l) => l.categoryId === c0.id));
      return formSheet(c0 ? `Edit ${c0.name}` : 'New budget category', catFields(c0), vals, (v) => {
        if (!/^\d{4}-\d{2}$/.test(v.from || '')) return 'Choose the month the target applies from.';
        return commit((c) => {
          const base = { name: v.name, description: v.description || '', groupId: v.groupId || null, kind: v.kind, tier: v.tier, recurring: v.recurring, carryForward: v.carryForward, targetDate: v.targetDate, linkAccountId: v.linkAccountId || null, notes: v.notes || '' };
          if (c0) {
            let n = { ...c.budget.categories[i], ...base, archivedFrom: v.archivedFrom || null };
            const cur = E.targetEntry(n, v.from);
            if (!cur || cur.amount !== v.amount || cur.included !== v.included) n = E.setTarget(n, v.from, v.amount, v.included);
            c.budget.categories[i] = n;
          } else c.budget.categories.push({ id: slug(v.name), ...base, createdFrom: v.from, archivedFrom: null, targetHistory: [{ from: v.from, amount: v.amount, included: v.included }] });
        }, c0 ? `Edited budget category "${v.name}" (target ${E.fmtMoney(v.amount)} from ${v.from})` : `Added budget category "${v.name}" (${E.fmtMoney(v.amount)} from ${v.from})`);
      }, { danger: c0 ? (inUse ? { label: 'Archive', run: async () => (await confirmDialog(`Archive "${c0.name}" from ${E.monthLabel(m)}?`, { detail: 'It has records, so it is archived rather than deleted. Past months and transactions are unchanged.' })) && (await commit((c) => { c.budget.categories[i].archivedFrom = m; }, `Archived budget category "${c0.name}"`), true) }
        : { label: 'Delete', run: async () => (await confirmDialog(`Delete "${c0.name}"?`, { danger: true, ok: 'Delete', detail: 'It has no records. Past months will no longer include its target. Archive instead to keep past targets.' })) && (await commit((c) => c.budget.categories.splice(i, 1), `Deleted budget category "${c0.name}"`), true) }) : null });
    }
    case 'acc': {
      if (op === 'up' || op === 'down') return commit((c) => move(c.accounts, i, op === 'up' ? -1 : 1), 'Reordered accounts');
      const a0 = op === 'edit' ? cfg.accounts[i] : null;
      const inUse = a0 && used((t) => [t.accountId, t.fromAccountId, t.toAccountId].includes(a0.id));
      return formSheet(a0 ? `Edit ${a0.name}` : 'New account', accFields(), a0 || { type: 'current', owner: 'personal' }, (v) => commit((c) => { if (a0) Object.assign(c.accounts[i], v); else c.accounts.push({ id: slug(v.name), ...v }); }, a0 ? `Edited account "${v.name}"` : `Added account "${v.name}"`),
        { danger: a0 && !inUse ? { label: 'Delete', run: async () => (await confirmDialog(`Delete account "${a0.name}"?`, { danger: true, ok: 'Delete' })) && (await commit((c) => c.accounts.splice(i, 1), `Deleted account "${a0.name}"`), true) } : null });
    }
    case 'biz': {
      const b0 = op === 'edit' ? cfg.businesses[i] : null;
      const fields = [{ name: 'name', label: 'Name', required: true }, { name: 'description', label: 'Description' }, { name: 'structure', label: 'Legal / tax structure', type: 'select', options: [['sole_trader', 'Sole trader (profits taxed as my self-employed income)'], ['limited_company', 'Limited company'], ['partnership', 'Partnership']], hint: 'Only sole-trader businesses feed the personal self-employed tax estimate.' },
        { name: 'releaseToPersonal', label: 'By default, money left after costs and tax is personal money', type: 'checkbox' },
        ...(b0?.id === 'van' ? [{ name: 'weeklyRental', label: 'Weekly van rental', type: 'money', hint: 'Pre-filled on Lime payments and on + → Van rental.' }, { name: 'rentalDeductedByLime', label: 'Lime takes the van rental out of my weekly payment', type: 'checkbox' }] : []), ...(b0 ? [{ name: 'archived', label: 'Archived (history kept)', type: 'checkbox' }] : [{ name: 'makeAccount', label: 'Also create a business bank account', type: 'checkbox' }])];
      return formSheet(b0 ? `Edit ${b0.name}` : 'New business or management unit', fields, b0 || { structure: 'sole_trader', releaseToPersonal: true, makeAccount: true }, (v) => commit((c) => {
        if (b0) { const { makeAccount, ...rest } = v; Object.assign(c.businesses[i], rest); }
        else { const id = slug(v.name); c.businesses.push({ id, name: v.name, description: v.description || '', structure: v.structure, releaseToPersonal: v.releaseToPersonal, archived: false, clients: [], workTypes: [{ id: 'general', name: 'General income' }], expenseCategories: [{ id: slug('other'), name: 'Other costs', defaultTax: 'review', archived: false }] }); if (v.makeAccount) c.accounts.push({ id: slug(v.name + ' acc'), name: `${v.name} business account`, type: 'business', owner: id, archived: false, notes: '', rate: null, limit: null, emergency: false }); }
      }, b0 ? `Edited business "${v.name}"` : `Added business "${v.name}"`));
    }
    case 'client': case 'wtype': {
      const key = ed === 'client' ? 'clients' : 'workTypes';
      const item = op === 'edit' ? cfg.businesses[bi][key][i] : null;
      return formSheet(item ? 'Rename' : 'Add', [{ name: 'name', label: 'Name', required: true }], item || {}, (v) => commit((c) => { if (item) c.businesses[bi][key][i].name = v.name; else c.businesses[bi][key].push({ id: slug(v.name), name: v.name }); }, `${item ? 'Renamed' : 'Added'} ${ed === 'client' ? 'client' : 'work type'} "${v.name}" (${cfg.businesses[bi].name})`));
    }
    case 'ecat': {
      if (op === 'up') return commit((c) => move(c.businesses[bi].expenseCategories, i, -1), 'Reordered expense categories');
      const item = op === 'edit' ? cfg.businesses[bi].expenseCategories[i] : null;
      return formSheet(item ? `Edit ${item.name}` : 'New expense category', [{ name: 'name', label: 'Name', required: true }, { name: 'defaultTax', label: 'Default tax treatment', type: 'select', options: Object.entries(E.TAX_TREATMENTS) }, ...(item ? [{ name: 'archived', label: 'Archived (existing expenses and evidence are kept)', type: 'checkbox' }] : [])], item || { defaultTax: 'review' },
        (v) => commit((c) => { if (item) Object.assign(c.businesses[bi].expenseCategories[i], v); else c.businesses[bi].expenseCategories.push({ id: slug(v.name), archived: false, ...v }); }, `${item ? 'Edited' : 'Added'} expense category "${v.name}" (${cfg.businesses[bi].name})`));
    }
    case 'src': case 'pcat': {
      const key = ed === 'src' ? 'incomeSources' : 'personalCategories';
      if (op === 'up' || op === 'down') return commit((c) => move(c[key], i, op === 'up' ? -1 : 1), 'Reordered list');
      const item = op === 'edit' ? cfg[key][i] : null;
      const fields = ed === 'src' ? [{ name: 'name', label: 'Name', required: true }, { name: 'type', label: 'Type', type: 'select', options: [['paye', 'PAYE employment'], ['other', 'Other income']] }] : [{ name: 'name', label: 'Name', required: true }, { name: 'budgetCategoryId', label: 'Usually counts against budget line', type: 'select', options: [['', 'None'], ...cfg.budget.categories.map((c) => [c.id, c.name])] }];
      return formSheet(item ? `Edit ${item.name}` : 'Add', [...fields, ...(item ? [{ name: 'archived', label: 'Archived', type: 'checkbox' }] : [])], item || { type: 'other' }, (v) => commit((c) => { if (item) Object.assign(c[key][i], v); else c[key].push({ id: slug(v.name), archived: false, ...v }); }, `${item ? 'Edited' : 'Added'} ${ed === 'src' ? 'income source' : 'spending category'} "${v.name}"`));
    }
    case 'tier':
      if (op === 'up' || op === 'down') return commit((c) => move(c.allocationPriority, i, op === 'up' ? -1 : 1), 'Changed allocation priority order');
      return formSheet('Rename priority level', [{ name: 'name', label: 'Label', required: true }], { name: cfg.tierLabels[cfg.allocationPriority[i]] }, (v) => commit((c) => { c.tierLabels[c.allocationPriority[i]] = v.name; }, 'Renamed priority level'));
    case 'surplus': return commit((c) => { c.surplusRule.enabled = !c.surplusRule.enabled; }, `Surplus rule switched ${cfg.surplusRule.enabled ? 'off' : 'on'}`);
    case 'sline': {
      if (op === 'del') return commit((c) => c.surplusRule.lines.splice(i, 1), 'Removed surplus rule line');
      const item = op === 'edit' ? cfg.surplusRule.lines[i] : null;
      return formSheet('Surplus line', [{ name: 'categoryId', label: 'Budget line', type: 'select', options: cfg.budget.categories.map((c) => [c.id, c.name]) }, { name: 'pct', label: 'Percentage', type: 'pct', required: true }], item || {}, (v) => (v.pct < 0 || v.pct > 100 ? 'Percentage must be 0–100.' : commit((c) => { if (item) c.surplusRule.lines[i] = v; else c.surplusRule.lines.push(v); }, 'Edited surplus rule')));
    }
    case 'ef': return formSheet('Emergency fund target', [{ name: 'target', label: 'Target', type: 'money', required: true }], cfg.emergencyFund, (v) => commit((c) => { c.emergencyFund.target = v.target; }, `Emergency fund target ${E.fmtMoney(v.target)}`));
    case 'srule': return formSheet('Savings threshold rule', [{ name: 'enabled', label: 'Rule on', type: 'checkbox' }, { name: 'threshold', label: 'Threshold (qualifying savings)', type: 'money', required: true }, { name: 'investmentCategoryId', label: 'Freed money goes to', type: 'select', options: cfg.budget.categories.map((c) => [c.id, c.name]) }], cfg.savingsRule, (v) => commit((c) => Object.assign(c.savingsRule, v), 'Edited savings threshold rule'));
    case 'sch': {
      if (op === 'del') return commit((c) => c.savingsRule.changes.splice(i, 1), 'Removed savings rule change');
      const item = op === 'edit' ? cfg.savingsRule.changes[i] : null;
      return formSheet('Contribution change', [{ name: 'categoryId', label: 'Budget line', type: 'select', options: cfg.budget.categories.map((c) => [c.id, c.name]) }, { name: 'after', label: 'New monthly amount', type: 'money', required: true }], item || {}, (v) => commit((c) => { if (item) c.savingsRule.changes[i] = v; else c.savingsRule.changes.push(v); }, 'Edited savings rule change'));
    }
    case 'atmcfg': return formSheet('ATM arrangement', [
      { name: 'operatorPayoutPct', label: 'Operator entitlement on funded payouts %', type: 'pct', required: true }, { name: 'capitalThreshold', label: 'Available capital threshold', type: 'money', required: true },
      { name: 'livePct', label: 'Share of realised live profit above the HWM %', type: 'pct', required: true }, { name: 'hwmUpdatesBeforeEligibility', label: 'High-water mark keeps updating before the threshold is reached', type: 'checkbox' },
      { name: 'entitlementMode', label: 'Entitlements', type: 'select', options: [['against_capital_first', 'Set against internal capital first, then payable'], ['payable_immediately', 'Payable immediately']] },
      { name: 'openingCapitalIntroduced', label: 'Opening capital introduced', type: 'money' }, { name: 'openingHWM', label: 'Opening high-water mark', type: 'money' },
      { name: 'entitlementTaxTreatment', label: 'Tax treatment note', type: 'textarea' }], cfg.atm, (v) => commit((c) => Object.assign(c.atm, { ...v, openingCapitalIntroduced: v.openingCapitalIntroduced || 0, openingHWM: v.openingHWM || 0 }), 'Edited ATM arrangement'));
    case 'taxset': return formSheet('Tax settings', [{ name: 'currentYear', label: 'Current tax year', type: 'select', options: Object.keys(cfg.taxRules).sort().map((y) => [y, y]) }, { name: 'payeSettledAtSource', label: 'Marston pay is fully taxed through PAYE (recommended). Untick only if your tax code is wrong and you want the estimate to check the tax on your payslips.', type: 'checkbox' }, { name: 'offsetTradingLosses', label: 'Offset a loss in one business against another (only if you will claim it)', type: 'checkbox' }, { name: 'capitalPurchasesDeductible', label: 'Deduct capital purchases (cash basis)', type: 'checkbox' }, { name: 'payVoluntaryClass2', label: 'I pay voluntary Class 2 when below the threshold', type: 'checkbox' }], { ...cfg.tax, payeSettledAtSource: cfg.tax.payeSettledAtSource !== false }, (v) => commit((c) => Object.assign(c.tax, v), 'Edited tax settings'));
    case 'taxyear': {
      if (op === 'add') { const last = Object.keys(cfg.taxRules).sort().at(-1); const ny = E.nextTaxYear(last); return commit((c) => { c.taxRules[ny] = E.clone(c.taxRules[last]); }, `Added tax year ${ny} (copied from ${last}) — check the rates`); }
      const y = btn.dataset.y; const r = cfg.taxRules[y];
      const vals = Object.fromEntries(taxFields.map(([p]) => [p, getP(r, p)]));
      return formSheet(`Tax rules ${y}`, taxFields.map(([name, label, type]) => ({ name, label, type, required: type !== 'text' })), vals, (v) => commit((c) => { for (const [p] of taxFields) setP(c.taxRules[y], p, v[p]); }, `Edited tax rules ${y}`));
    }
    case 'nav': {
      if (op === 'up' || op === 'down') return commit((c) => move(c.nav, i, op === 'up' ? -1 : 1), 'Reordered navigation');
      const n = cfg.nav[i];
      return formSheet(`Section: ${n.label}`, [{ name: 'label', label: 'Label', required: true }, { name: 'visible', label: 'Visible', type: 'checkbox' }, { name: 'pinned', label: 'In the bottom bar', type: 'checkbox' }], n, (v) => {
        if (n.id === 'settings' && !v.visible) return 'Settings must stay visible.';
        if (v.pinned && !n.pinned && cfg.nav.filter((x) => x.pinned).length >= 4) return 'Up to 4 sections can be in the bottom bar. Unpin another first.';
        return commit((c) => Object.assign(c.nav[i], v), `Edited navigation "${v.label}"`);
      });
    }
    case 'widget':
      if (op === 'up' || op === 'down') return commit((c) => move(c.widgets, i, op === 'up' ? -1 : 1), 'Reordered overview widgets');
      return formSheet('Widget', [{ name: 'label', label: 'Label', required: true }, { name: 'visible', label: 'Shown on Overview', type: 'checkbox' }], cfg.widgets[i], (v) => commit((c) => Object.assign(c.widgets[i], v), 'Edited overview widget'));
    case 'cfield': {
      if (op === 'up' || op === 'down') return commit((c) => move(c.customFields, i, op === 'up' ? -1 : 1), 'Reordered custom fields');
      const f = op === 'edit' ? cfg.customFields[i] : null;
      const kinds = ['expense', 'biz_expense', 'income', 'biz_income', 'transfer'];
      return formSheet(f ? 'Edit custom field' : 'New custom field', [{ name: 'label', label: 'Label', required: true }, { name: 'type', label: 'Type', type: 'select', options: [['text', 'Text'], ['number', 'Number'], ['date', 'Date'], ['select', 'Choice list']] }, { name: 'options', label: 'Choices (comma separated, for choice lists)' }, ...kinds.map((k) => ({ name: `k_${k}`, label: `Show on: ${E.KINDS[k]}`, type: 'checkbox' })), ...(f ? [{ name: 'archived', label: 'Archived (values kept)', type: 'checkbox' }] : [])],
        f ? { ...f, options: (f.options || []).join(', '), ...Object.fromEntries(kinds.map((k) => [`k_${k}`, (f.appliesTo || []).includes(k)])) } : { type: 'text' },
        (v) => commit((c) => { const rec = { label: v.label, type: v.type, options: (v.options || '').split(',').map((x) => x.trim()).filter(Boolean), appliesTo: kinds.filter((k) => v[`k_${k}`]), archived: !!v.archived }; if (f) Object.assign(c.customFields[i], rec); else c.customFields.push({ id: slug(v.label), ...rec }); }, `${f ? 'Edited' : 'Added'} custom field "${v.label}"`));
    }
    case 'snapcfg': return formSheet('Automatic snapshots', [{ name: 'auto', label: 'Take snapshots automatically', type: 'checkbox' }, { name: 'graceDays', label: 'Days to wait after a period ends (for late entries)', type: 'number', required: true }], cfg.snapshots, (v) => commit((c) => Object.assign(c.snapshots, v), 'Edited snapshot settings'));
    default: break;
  }
  return null;
}
export { promptDialog };
