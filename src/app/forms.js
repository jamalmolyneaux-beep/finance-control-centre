// Entry forms for every record type, the budget move sheet and receipt OCR.
import { app, S, C, today, addTxn, updateTxn, storeFile, E } from './core.js';
import { esc, money, field, readForm, openSheet, closeSheet, toast, toPoundsStr, confirmDialog } from './ui.js';
import { offerSaveToPhotos } from './evidence.js';

const live = (list) => list.filter((x) => !x.archived);
export const accOpts = (pred = () => true) => live(C().accounts).filter(pred).map((a) => [a.id, a.name]);
const personalAccs = () => accOpts((a) => a.owner === 'personal' && ['current', 'cash', 'debt'].includes(a.type));
const bizOf = (id) => C().businesses.find((b) => b.id === id);
const budgetOpts = (month, none = 'Not part of the budget') => [['', none], ...C().budget.categories.filter((c) => E.isActive(c, month)).map((c) => [c.id, c.name])];
const PAY_METHODS = [['', '—'], ['card', 'Card'], ['bank', 'Bank transfer'], ['dd', 'Direct debit'], ['cash', 'Cash'], ['other', 'Other']];

function customFields(kind, t) {
  return C().customFields.filter((f) => !f.archived && (!f.appliesTo?.length || f.appliesTo.includes(kind)))
    .map((f) => field({ name: `custom.${f.id}`, label: f.label, type: f.type === 'select' ? 'select' : f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text', options: f.type === 'select' ? [['', '—'], ...(f.options || []).map((o) => [o, o])] : undefined }, t.custom?.[f.id])).join('');
}

// Field definitions per form type. `d` holds current values.
const DEFS = {
  expense: (d) => [
    { name: 'date', label: 'Date', type: 'date', required: true },
    { name: 'amount', label: 'Amount', type: 'money', required: true },
    { name: 'merchant', label: 'Merchant or recipient', list: 'dl-merchants' },
    { name: 'categoryId', label: 'Spending category', type: 'select', options: [['', 'Uncategorised'], ...live(C().personalCategories).map((c) => [c.id, c.name])], onChange: true },
    { name: 'budgetCategoryId', label: 'Counts against budget line', type: 'select', options: budgetOpts(E.monthOf(d.date || today())) },
    { name: 'accountId', label: 'Paid from', type: 'select', options: personalAccs(), required: true, hint: 'Paid by credit card or another debt? Choose it here: the amount is added to what you owe and counted as spending once.' },
    { name: 'payDate', label: 'Payment date, if different', type: 'date' },
    { name: 'description', label: 'Description' },
    { name: 'recurring', label: 'Recurring payment', type: 'checkbox' },
    { name: 'notes', label: 'Notes', type: 'textarea' },
  ],
  biz_expense: (d) => {
    const b = bizOf(d.businessId) || C().businesses[0];
    const cats = live(b.expenseCategories);
    return [
      { name: 'businessId', label: 'Business', type: 'select', options: live(C().businesses).map((x) => [x.id, x.name]), required: true, rerender: true },
      { name: 'date', label: 'Date incurred', type: 'date', required: true },
      { name: 'payDate', label: 'Date paid, if different', type: 'date' },
      { name: 'amount', label: 'Amount', type: 'money', required: true },
      { name: 'supplier', label: 'Supplier', list: 'dl-suppliers' },
      { name: 'categoryId', label: 'Expense category', type: 'select', options: cats.map((c) => [c.id, c.name]), onChange: true },
      { name: 'taxTreatment', label: 'Tax treatment', type: 'select', options: Object.entries(E.TAX_TREATMENTS), rerender: true, hint: 'Not every business cost is tax deductible. Mark anything you are unsure about as "Requires review".' },
      ...(d.taxTreatment === 'mixed' ? [{ name: 'businessPct', label: 'Business use %', type: 'pct', required: true }] : []),
      { name: 'accountId', label: 'Paid from', type: 'select', options: accOpts((a) => a.owner === d.businessId).concat(accOpts((a) => a.owner === 'personal' && ['current', 'cash', 'debt'].includes(a.type))), required: true, hint: d.businessId === C().atm.businessId ? 'ATM costs paid from a personal account count as capital introduced to ATM.' : '' },
      { name: 'paymentMethod', label: 'Payment method', type: 'select', options: PAY_METHODS },
      { name: 'description', label: 'Description' },
      { name: 'recurring', label: 'Recurring cost', type: 'checkbox' },
      { name: 'notes', label: 'Notes', type: 'textarea' },
    ];
  },
  paye: () => [
    { name: 'sourceId', label: 'Employer', type: 'select', options: live(C().incomeSources).filter((s) => s.type === 'paye').map((s) => [s.id, s.name]), required: true },
    { name: 'date', label: 'Payment date', type: 'date', required: true },
    { name: 'payPeriod', label: 'Pay period', hint: 'e.g. November 2026 or week 34' },
    { name: 'amount', label: 'Net pay received', type: 'money', required: true, hint: 'Your take-home pay, as it arrives in your account.' },
    { name: 'payeGross', label: 'Gross pay for this pay period', type: 'money', hint: 'This payslip only, not the year-to-date total. If left blank, take-home + tax + NI is used.' },
    { name: 'payeTax', label: 'Income Tax taken this period', type: 'money' },
    { name: 'payeNI', label: 'National Insurance taken this period', type: 'money' },
    { name: 'pension', label: 'Pension contribution', type: 'money' },
    { name: 'ytdGross', label: 'Gross pay so far this tax year', type: 'money', group: 'more', groupLabel: 'Year-to-date figures from this payslip (recommended)', hint: 'Usually labelled “Gross to date” or “Taxable pay to date”. The app uses these as your Marston totals for the year.' },
    { name: 'ytdTax', label: 'Tax paid so far this tax year', type: 'money', group: 'more' },
    { name: 'ytdNI', label: 'National Insurance paid so far this tax year', type: 'money', group: 'more' },
    { name: 'accountId', label: 'Paid into', type: 'select', options: personalAccs(), required: true },
    { name: 'notes', label: 'Notes', type: 'textarea' },
  ],
  lime: (d) => [
    { name: 'date', label: 'Payment date', type: 'date', required: true },
    { name: 'weekEnding', label: 'Week ending', type: 'date', hint: 'The work week this payment covers.' },
    { name: 'amount', label: 'Paid to you by Lime (after van rental)', type: 'money', required: true, hint: 'The amount that actually reached your account.' },
    { name: 'vanRental', label: 'Van rental Lime deducted this week', type: 'money', hint: 'Leave blank if Lime didn’t take rental this week. If you pay the rental yourself, record it with + → Van rental instead.' },
    { name: 'accountId', label: 'Paid into', type: 'select', options: accOpts((a) => a.owner === 'van').concat(personalAccs()), required: true },
    ...setAsideFields(d),
    { name: 'b_moves', label: 'Breakdown: bike moves', type: 'money', group: 'more' },
    { name: 'b_retrievals', label: 'Breakdown: retrievals', type: 'money', group: 'more' },
    { name: 'b_street', label: 'Breakdown: street moves', type: 'money', group: 'more' },
    { name: 'workNotes', label: 'Work notes (bike counts, areas…)', type: 'textarea', group: 'more' },
    { name: 'notes', label: 'Notes', type: 'textarea' },
  ],
  biz_income: (d) => {
    const b = bizOf(d.businessId) || C().businesses[0];
    return [
      { name: 'businessId', label: 'Business', type: 'select', options: live(C().businesses).map((x) => [x.id, x.name]), required: true, rerender: true },
      { name: 'workType', label: 'Work / income type', type: 'select', options: b.workTypes.map((w) => [w.id, w.name]) },
      ...(b.clients.length ? [{ name: 'clientId', label: 'Client / platform', type: 'select', options: [['', '—'], ...b.clients.map((c) => [c.id, c.name])] }] : []),
      { name: 'description', label: 'Job or work description' },
      { name: 'workDate', label: 'Work date', type: 'date' },
      { name: 'date', label: 'Payment date', type: 'date', required: true },
      { name: 'amount', label: d.workType === 'live_realised' ? 'Realised profit (negative for a loss)' : 'Amount received', type: 'money', required: true, hint: d.workType === 'live_realised' ? 'Only closed, realised trades. Never enter open-position gains.' : '' },
      { name: 'fees', label: 'Fees or deductions taken before payment', type: 'money' },
      { name: 'accountId', label: 'Paid into', type: 'select', options: accOpts((a) => a.owner === d.businessId).concat(personalAccs()), required: true },
      ...setAsideFields(d),
      { name: 'notes', label: 'Notes', type: 'textarea' },
    ];
  },
  income: (d) => [
    { name: 'sourceId', label: 'Income source', type: 'select', options: live(C().incomeSources).filter((s) => s.type !== 'paye').map((s) => [s.id, s.name]), required: true },
    { name: 'classification', label: 'Classification', type: 'select', options: Object.entries(E.INCOME_CLASSES).filter(([k]) => k !== 'paye'), required: true, rerender: true },
    { name: 'date', label: 'Date received', type: 'date', required: true },
    { name: 'amount', label: 'Amount', type: 'money', required: true },
    { name: 'description', label: 'Description' },
    { name: 'accountId', label: 'Paid into', type: 'select', options: personalAccs(), required: true },
    ...(['self_employed', 'other_taxable'].includes(d.classification) ? [{ name: 'taxSetAside', label: 'Tax to set aside', type: 'money' }] : []),
    { name: 'notes', label: 'Notes', type: 'textarea' },
  ],
  transfer: (d) => [
    { name: 'date', label: 'Date', type: 'date', required: true },
    { name: 'amount', label: 'Amount', type: 'money', required: true },
    { name: 'fromAccountId', label: 'From', type: 'select', options: accOpts(), required: true, rerender: true },
    { name: 'toAccountId', label: 'To', type: 'select', options: accOpts(), required: true, rerender: true },
    { name: 'budgetCategoryId', label: 'Counts against budget line', type: 'select', options: [['auto', 'Automatic (from the destination account)'], ...budgetOpts(E.monthOf(d.date || today()))] },
    ...(isAtm(d.fromAccountId) && isPersonal(d.toAccountId) ? [{ name: 'purpose', label: 'What is this?', type: 'select', options: [['capital_return', 'Capital returned to me'], ['entitlement', 'Operator entitlement withdrawn']] }] : []),
    { name: 'description', label: 'Description' },
    { name: 'notes', label: 'Notes', type: 'textarea' },
  ],
  valuation: () => [
    { name: 'accountId', label: 'Account', type: 'select', options: accOpts((a) => a.type === 'investment' || a.type === 'trading'), required: true },
    { name: 'date', label: 'Valuation date', type: 'date', required: true },
    { name: 'amount', label: 'Current value', type: 'money', required: true, hint: 'The total value shown in your app (e.g. Trading 212) on that date. Your gain or loss is worked out from this and what you deposited, and is never counted as income.' },
    { name: 'notes', label: 'Notes / asset breakdown', type: 'textarea' },
  ],
  debt_balance: () => [
    { name: 'accountId', label: 'Debt', type: 'select', options: accOpts((a) => a.type === 'debt' && a.owner === 'personal'), required: true },
    { name: 'date', label: 'Balance date', type: 'date', required: true, hint: 'e.g. the statement date' },
    { name: 'owed', label: 'Amount owed on that date', type: 'money', required: true, hint: 'Sets the balance to this figure, to match your statement or bank app. Repayments or spending you record after this update are added on top.' },
    { name: 'notes', label: 'Notes', type: 'textarea' },
  ],
  interest: () => [
    { name: 'accountId', label: 'Account', type: 'select', options: accOpts((a) => a.owner === 'personal' && ['savings', 'current', 'investment'].includes(a.type)), required: true },
    { name: 'date', label: 'Date paid', type: 'date', required: true },
    { name: 'amount', label: 'Interest or dividend received', type: 'money', required: true, hint: 'Counts as gain on an investment account, not as a deposit.' },
    { name: 'notes', label: 'Notes', type: 'textarea' },
  ],
  tax_payment: () => [
    { name: 'taxYear', label: 'Tax year it relates to', type: 'select', options: Object.keys(C().taxRules).sort().reverse().map((y) => [y, y]), required: true },
    { name: 'paymentType', label: 'Type', type: 'select', options: [['Payment on account (Jan)', 'Payment on account (January)'], ['Payment on account (Jul)', 'Payment on account (July)'], ['Balancing payment', 'Balancing payment'], ['Other', 'Other']] },
    { name: 'date', label: 'Date paid', type: 'date', required: true },
    { name: 'amount', label: 'Amount', type: 'money', required: true },
    { name: 'accountId', label: 'Paid from', type: 'select', options: [['', 'Not recorded in the app (paid before setup)'], ...accOpts((a) => a.owner === 'personal')] },
    { name: 'notes', label: 'Notes', type: 'textarea' },
  ],
};
const isAtm = (id) => C().accounts.find((a) => a.id === id)?.owner === C().atm.businessId;
const isPersonal = (id) => C().accounts.find((a) => a.id === id)?.owner === 'personal';

function setAsideFields(d) {
  const b = bizOf(d.businessId || 'van');
  return [
    { name: 'costSetAside', label: 'Set aside for business costs', type: 'money' },
    { name: 'taxSetAside', label: 'Set aside for tax', type: 'money', hint: 'Tap "Suggest" for an estimate at your marginal rate.', suggest: true },
    { name: 'releaseToPersonal', label: 'The rest is available for my personal budget', type: 'checkbox', hint: b?.id === C().atm.businessId ? 'ATM income normally stays in ATM.' : '' },
  ];
}

const FORM_KIND = { expense: 'expense', biz_expense: 'biz_expense', paye: 'income', lime: 'biz_income', biz_income: 'biz_income', income: 'income', transfer: 'transfer', valuation: 'valuation', debt_balance: 'valuation', interest: 'interest', tax_payment: 'tax_payment' };
export const FORM_TITLES = { expense: 'Personal expense', biz_expense: 'Business expense', paye: 'Marston / PAYE pay', lime: 'Lime weekly payment', biz_income: 'Business income', income: 'Other income', transfer: 'Transfer between accounts', valuation: 'Portfolio valuation', debt_balance: 'Update debt balance', interest: 'Interest received', tax_payment: 'Tax payment' };

export function formTypeOf(t) {
  if (t.kind === 'income') return t.classification === 'paye' ? 'paye' : 'income';
  if (t.kind === 'biz_income') return t.workType === 'lime_weekly' ? 'lime' : 'biz_income';
  if (t.kind === 'valuation' && C().accounts.find((a) => a.id === t.accountId)?.type === 'debt') return 'debt_balance';
  return t.kind;
}

// Weekly van rental to pre-fill on a Lime payment: from Settings, otherwise the last Lime week's.
export function limeRentalDefault() {
  const van = C().businesses.find((b) => b.id === 'van');
  if (van && van.rentalDeductedByLime === false) return null;
  if (van?.weeklyRental) return van.weeklyRental;
  const last = live(S().txns).filter((t) => t.kind === 'biz_income' && t.workType === 'lime_weekly' && t.vanRental).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
  return last?.vanRental || null;
}

function defaults(type, preset) {
  const d = { date: today() };
  const vanAcc = C().accounts.find((a) => a.owner === 'van' && !a.archived)?.id;
  const cur = C().accounts.find((a) => a.owner === 'personal' && a.type === 'current' && !a.archived)?.id;
  switch (type) {
    case 'expense': Object.assign(d, { accountId: cur }); break;
    case 'biz_expense': {
      const b = C().businesses.find((x) => x.id === preset?.businessId) || C().businesses[0];
      const c = live(b.expenseCategories)[0];
      Object.assign(d, { businessId: b.id, categoryId: c?.id, taxTreatment: c?.defaultTax || 'review', accountId: C().accounts.find((a) => a.owner === b.id && !a.archived)?.id || cur });
      break;
    }
    case 'paye': Object.assign(d, { sourceId: C().incomeSources.find((s) => s.type === 'paye')?.id, accountId: cur, classification: 'paye' }); break;
    case 'lime': Object.assign(d, { businessId: 'van', clientId: 'lime', workType: 'lime_weekly', accountId: vanAcc || cur, releaseToPersonal: true, vanRental: limeRentalDefault() }); break;
    case 'biz_income': {
      const b = C().businesses.find((x) => x.id === preset?.businessId) || C().businesses[0];
      Object.assign(d, { businessId: b.id, workType: b.workTypes[0]?.id, accountId: C().accounts.find((a) => a.owner === b.id && !a.archived)?.id || cur, releaseToPersonal: !!b.releaseToPersonal });
      break;
    }
    case 'income': Object.assign(d, { sourceId: 'other', classification: 'review', accountId: cur }); break;
    case 'transfer': Object.assign(d, { fromAccountId: cur, toAccountId: C().accounts.find((a) => a.type === 'savings')?.id, budgetCategoryId: 'auto' }); break;
    case 'tax_payment': Object.assign(d, { taxYear: C().tax.currentYear, accountId: cur }); break;
    default: break;
  }
  return { ...d, ...(preset || {}) };
}

function txnToForm(t) {
  const d = { ...t };
  if (t.kind === 'transfer' && (t.budgetCategoryId === undefined || t.budgetCategoryId === 'auto')) d.budgetCategoryId = 'auto';
  if (t.kind === 'expense' && t.budgetCategoryId === null) d.budgetCategoryId = '';
  if (t.kind === 'valuation' && C().accounts.find((a) => a.id === t.accountId)?.type === 'debt') d.owed = -t.amount;
  if (t.breakdown) { d.b_moves = t.breakdown.moves; d.b_retrievals = t.breakdown.retrievals; d.b_street = t.breakdown.streetMoves; }
  return d;
}

function formToTxn(type, v, base) {
  const out = { ...base };
  const custom = { ...(base.custom || {}) };
  for (const [k, val] of Object.entries(v)) {
    if (k.startsWith('custom.')) { custom[k.slice(7)] = val; continue; }
    if (k.startsWith('b_')) continue;
    out[k] = val;
  }
  if (Object.keys(custom).length) out.custom = custom;
  out.kind = FORM_KIND[type];
  if (type === 'paye') out.classification = 'paye';
  if (type === 'lime') {
    Object.assign(out, { businessId: 'van', clientId: 'lime', workType: 'lime_weekly' });
    const br = { moves: v.b_moves, retrievals: v.b_retrievals, streetMoves: v.b_street };
    out.breakdown = Object.values(br).some((x) => x != null) ? br : null;
  }
  if (type === 'expense') out.budgetCategoryId = v.budgetCategoryId || null;
  if (type === 'transfer') out.budgetCategoryId = v.budgetCategoryId === 'auto' ? 'auto' : v.budgetCategoryId || null;
  if (type === 'tax_payment' && !v.accountId) out.accountId = null;
  if (type === 'debt_balance') { out.amount = -(v.owed || 0); delete out.owed; }
  if (out.taxTreatment !== 'mixed') delete out.businessPct;
  for (const k of ['costSetAside', 'taxSetAside', 'fees', 'payeTax', 'payeNI', 'pension']) if (out[k] === null) out[k] = 0;
  return out;
}

const supplierList = () => [...new Set(S().txns.map((t) => t.supplier).filter(Boolean))];
const merchantList = () => [...new Set(S().txns.map((t) => t.merchant).filter(Boolean))];

// Open an entry form. `existing` edits a record; `preset` pre-fills a new one.
export function openForm(type, { existing = null, preset = null, onSaved = null, title: customTitle = null } = {}) {
  let d = existing ? txnToForm(existing) : defaults(type, preset);
  let pendingFiles = [];
  const title = (existing ? 'Edit: ' : '') + (customTitle || FORM_TITLES[type]);
  const el = openSheet('<form novalidate class="txn-form"></form>', { title });
  const form = el.querySelector('form');

  const draw = () => {
    const defs = DEFS[type](d);
    const main = defs.filter((f) => f.group !== 'more'), more = defs.filter((f) => f.group === 'more');
    const showFiles = ['expense', 'biz_expense', 'paye', 'lime', 'biz_income', 'income', 'tax_payment'].includes(type);
    form.innerHTML = `<div class="errs" role="alert"></div>
      ${main.map((f) => field(f, d[f.name]) + (type === 'lime' && f.name === 'vanRental' ? '<p class="lime-sum note"></p>' : '') + (f.suggest ? '<button type="button" class="btn sm" data-suggest>Suggest tax set-aside</button><div class="suggest-out muted"></div>' : '')).join('')}
      ${more.length ? `<details class="more"${more.some((f) => d[f.name] != null && d[f.name] !== '') ? ' open' : ''}><summary>${esc(more[0].groupLabel || 'Optional breakdown')}</summary>${more.map((f) => field(f, d[f.name])).join('')}</details>` : ''}
      ${customFields(FORM_KIND[type], d)}
      ${showFiles && !existing ? `<div class="fld"><label>Evidence <span class="opt">optional</span></label>
        <input type="file" name="__files" accept="image/*,application/pdf" multiple data-type="file">
        ${type === 'biz_expense' || type === 'expense' ? '<button type="button" class="btn sm" data-ocr>Read details from receipt photo</button>' : ''}
        <small class="hint">Take a photo, or choose one from your Photos or Files. After saving, you can keep a copy of a new photo in your Photos.</small></div>` : ''}
      ${type === 'biz_expense' && !existing ? '<p class="muted small">Expenses without evidence are saved and flagged as missing supporting documentation.</p>' : ''}
      ${existing ? field({ name: '__note', label: 'Reason for change (kept in the audit trail)', type: 'text' }, '') : ''}
      <div class="row-btns sticky"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary" type="submit">${existing ? 'Save changes' : 'Save'}</button></div>
      <datalist id="dl-suppliers">${supplierList().map((s) => `<option value="${esc(s)}">`).join('')}</datalist>
      <datalist id="dl-merchants">${merchantList().map((s) => `<option value="${esc(s)}">`).join('')}</datalist>`;
  };
  const capture = () => {
    const { values } = readForm(form);
    delete values.__files; delete values.__note;
    d = { ...d, ...values };
  };
  // Lime: show earned − van rental = paid to you, as you type
  const limeSum = () => {
    const box = form.querySelector('.lime-sum'); if (!box) return;
    const { values: v } = readForm(form);
    const paid = v.amount || 0, rent = v.vanRental || 0;
    box.innerHTML = paid || rent ? `Lime earnings <b>${E.fmtMoney(paid + rent)}</b> − van rental <b>${E.fmtMoney(rent)}</b> = <b>${E.fmtMoney(paid)}</b> paid to you.<br><small>Earnings count as Van revenue and the rental as a Van expense, so profit and tax are right.</small>` : 'Enter what Lime paid you and the van rental they took.';
  };
  const draw0 = draw;
  const drawAll = () => { draw0(); limeSum(); };
  drawAll();
  if (type === 'lime') form.addEventListener('input', limeSum);

  form.addEventListener('change', (e) => {
    const name = e.target.name;
    if (!name || name === '__files') return;
    const def = DEFS[type](d).find((f) => f.name === name);
    capture();
    if (type === 'expense' && name === 'categoryId') {
      const pc = C().personalCategories.find((c) => c.id === d.categoryId);
      if (pc && pc.budgetCategoryId !== undefined) { d.budgetCategoryId = pc.budgetCategoryId || ''; draw(); }
    }
    if (type === 'biz_expense' && name === 'categoryId') {
      const c = bizOf(d.businessId)?.expenseCategories.find((x) => x.id === d.categoryId);
      if (c) { d.taxTreatment = c.defaultTax; draw(); }
    }
    if (name === 'businessId') {
      const b = bizOf(d.businessId);
      const c = live(b.expenseCategories)[0];
      d.categoryId = c?.id; d.taxTreatment = c?.defaultTax || 'review'; d.workType = b.workTypes[0]?.id; d.clientId = '';
      d.accountId = C().accounts.find((a) => a.owner === b.id && !a.archived)?.id || d.accountId;
      d.releaseToPersonal = !!b.releaseToPersonal;
    }
    if (def?.rerender || name === 'workType') draw();
    limeSum();
  });
  form.addEventListener('click', async (e) => {
    if (e.target.closest('[data-suggest]')) {
      capture();
      if (!d.amount || d.amount <= 0) { toast('Enter the amount first'); return; }
      const net = d.amount + (d.fees || 0) - (d.costSetAside || 0);
      const s = E.suggestSetAside(S(), Math.max(0, net), d.date || today(), d.businessId);
      d.taxSetAside = s.amount; draw();
      form.querySelector('.suggest-out').textContent = `Estimated Income Tax + Class 4 on this amount: ${E.fmtMoney(s.amount)} (${s.rate}% marginal), based on your forecast for the tax year. Edit if you prefer.`;
    }
    if (e.target.closest('[data-ocr]')) {
      const fi = form.querySelector('[name=__files]');
      const file = fi?.files?.[0];
      if (!file || !file.type.startsWith('image/')) { toast('Choose a receipt photo first'); return; }
      capture();
      const r = await ocrReceipt(file);
      if (!r) return;
      const ok = await confirmOcr(r);
      if (!ok) return;
      if (r.amount) d.amount = r.amount;
      if (r.date) d.date = r.date;
      if (r.supplier) { if (type === 'biz_expense') d.supplier = r.supplier; else d.merchant = r.supplier; }
      draw();
      // keep chosen file
      const dt = new DataTransfer(); dt.items.add(file); form.querySelector('[name=__files]').files = dt.files;
    }
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { values, errors } = readForm(form);
    const errBox = form.querySelector('.errs');
    if (errors.length) { errBox.innerHTML = errors.map((x) => `<p>${esc(x)}</p>`).join(''); errBox.scrollIntoView({ block: 'nearest' }); return; }
    const note = values.__note || '';
    const fi = form.querySelector('[name=__files]');
    pendingFiles = fi ? [...fi.files] : [];
    delete values.__files; delete values.__note;
    // A period gross far above what the payslip adds up to is probably the year-to-date total.
    if (type === 'paye' && values.payeGross != null && values.amount > 0 && values.ytdGross == null
      && values.payeGross > 2.5 * (values.amount + (values.payeTax || 0) + (values.payeNI || 0) + (values.pension || 0))) {
      const move = await confirmDialog(`Is ${E.fmtMoney(values.payeGross)} your gross pay so far this tax year?`, { ok: 'Yes, it’s year to date', detail: `It's much more than this payslip adds up to (${E.fmtMoney(values.amount + (values.payeTax || 0) + (values.payeNI || 0) + (values.pension || 0))}). Choose “Yes” to save it as the year-to-date figure instead, or Cancel to keep it as this period's gross.` });
      if (move) { values.ytdGross = values.payeGross; values.payeGross = null; }
    }
    const data = formToTxn(type, values, existing ? txnToForm(existing) : d);
    delete data.b_moves; delete data.b_retrievals; delete data.b_street; if (type === 'debt_balance') delete data.owed;
    const btn = form.querySelector('[type=submit]'); btn.disabled = true;
    let res;
    if (existing) {
      const patch = {};
      for (const k of new Set([...Object.keys(data), ...Object.keys(existing)])) {
        if (['id', 'createdAt', 'updatedAt', 'history', 'voided', 'attachments'].includes(k)) continue;
        if (JSON.stringify(data[k]) !== JSON.stringify(existing[k])) patch[k] = data[k] === undefined ? null : data[k];
      }
      res = await updateTxn(existing.id, patch, note);
    } else {
      data.attachments = [];
      for (const f of pendingFiles) data.attachments.push(await storeFile(f));
      res = await addTxn(data);
    }
    btn.disabled = false;
    if (res.errors) { errBox.innerHTML = res.errors.map((x) => `<p>${esc(x)}</p>`).join(''); errBox.scrollIntoView({ block: 'nearest' }); return; }
    closeSheet(el);
    onSaved?.(res.txn);
    if (!existing) afterSave(res.txn);
    if (!existing && pendingFiles.length) offerSaveToPhotos(pendingFiles);
  });
}

function afterSave(t) {
  if (t.kind === 'expense') spendingFeedback(t);
}

// ---------- Budget funding ----------
export function openAllocation({ sourceId = null, month = E.monthOf(today()), existing = null } = {}) {
  const pools = () => E.incomePools(S()).filter((p) => p.remaining > 0 || p.txn.id === sourceId || p.txn.id === existing?.sourceId);
  let st = existing
    ? { sourceId: existing.sourceId || '', month: existing.month, lines: existing.lines.map((l) => ({ ...l })), note: existing.notes || '' }
    : { sourceId: sourceId || pools()[0]?.txn.id || '', month, lines: [], note: '' };
  const el = openSheet('<div class="alloc"></div>', { title: existing ? 'Edit budget funding' : 'Fund budget', wide: true });
  const root = el.querySelector('.alloc');
  const avail = () => {
    if (!st.sourceId) return null;
    const p = E.incomePools(S()).find((x) => x.txn.id === st.sourceId);
    if (!p) return 0;
    return p.available - E.allocatedFrom(S(), st.sourceId, existing?.id);
  };
  const total = () => st.lines.reduce((a, l) => a + (l.amount || 0), 0);
  const draw = () => {
    const a = avail();
    const bm = E.budgetMonth(S(), st.month);
    const catOpts = C().budget.categories.filter((c) => E.isActive(c, st.month)).map((c) => [c.id, c.name]);
    root.innerHTML = `<div class="errs" role="alert"></div>
      ${field({ name: 'sourceId', label: 'Money being allocated', type: 'select', optionalLabel: false, options: [...pools().map((p) => [p.txn.id, `${E.describeTxn(S(), p.txn).title} · ${E.fmtDate(E.effDate(p.txn))} · ${E.fmtMoney(p.txn.id === existing?.sourceId ? p.remaining + total() : p.remaining)} left`]), ['', 'Money I already hold (not new income)']] }, st.sourceId)}
      ${field({ name: 'month', label: 'Budget month', type: 'month', required: true }, st.month)}
      <p class="muted small">${a === null ? 'Funding from money you already hold is tracked as an allocation only. It is not counted as income.' : `Available from this payment: <b>${money(a)}</b>. Business costs and tax set-asides have already been taken off.`}
      This month: ${money(bm.totals.funded)} funded of ${money(bm.totals.effectiveTarget)} · ${money(bm.totals.remainingToFund)} still to fund.</p>
      <div class="row-btns left"><button type="button" class="btn sm" data-propose>Suggest split by priority</button><button type="button" class="btn sm" data-addline>Add a line</button></div>
      <table class="lines"><thead><tr><th>Budget line</th><th>Still to fund</th><th>Allocate</th><th></th></tr></thead><tbody>
      ${st.lines.map((l, i) => { const r = bm.rows.find((x) => x.id === l.categoryId); return `<tr><td>${field({ name: `cat${i}`, label: l.surplus ? 'Surplus rule' : 'Line', type: 'select', options: catOpts, optionalLabel: false }, l.categoryId)}</td><td class="num"><small class="mob muted">Still to fund </small>${money(r?.remainingToFund || 0)}</td><td>${field({ name: `amt${i}`, label: 'Amount', type: 'money', optionalLabel: false }, l.amount)}</td><td><button type="button" class="icon-btn" data-del="${i}" aria-label="Remove line">✕</button></td></tr>`; }).join('') || '<tr><td colspan="4" class="muted">No lines yet. Tap “Suggest split” to follow your priority order.</td></tr>'}
      </tbody></table>
      <p class="total-line">Allocating <b>${money(total())}</b>${a !== null ? ` · ${money(a - total())} left unallocated` : ''}</p>
      ${field({ name: 'note', label: 'Note' }, st.note)}
      <div class="row-btns sticky"><button type="button" class="btn" data-close>Cancel</button><button type="button" class="btn primary" data-save>Save funding</button></div>`;
  };
  const capture = () => {
    st.sourceId = root.querySelector('[name=sourceId]').value;
    st.month = root.querySelector('[name=month]').value || st.month;
    st.note = root.querySelector('[name=note]').value;
    st.lines = st.lines.map((l, i) => ({ ...l, categoryId: root.querySelector(`[name=cat${i}]`).value, amount: E.parseMoney(root.querySelector(`[name=amt${i}]`).value || '0') ?? 0 }));
  };
  draw();
  root.addEventListener('change', (e) => { capture(); if (e.target.name === 'sourceId' || e.target.name === 'month') draw(); else root.querySelector('.total-line').innerHTML = `Allocating <b>${money(total())}</b>${avail() !== null ? ` · ${money(avail() - total())} left unallocated` : ''}`; });
  root.addEventListener('click', async (e) => {
    if (e.target.closest('[data-propose]')) {
      capture();
      let amt = avail();
      if (amt === null) { const v = await askAmount(); if (v === null) return; amt = v; }
      const p = E.proposeAllocation(S(), st.month, amt);
      st.lines = p.lines.map((l) => ({ ...l }));
      draw();
      if (p.unallocated > 0) toast(`${E.fmtMoney(p.unallocated)} left unallocated${C().surplusRule.enabled ? '' : ' (surplus rule is off)'}`);
    }
    if (e.target.closest('[data-addline]')) { capture(); st.lines.push({ categoryId: C().budget.categories[0].id, amount: 0 }); draw(); }
    const del = e.target.closest('[data-del]');
    if (del) { capture(); st.lines.splice(+del.dataset.del, 1); draw(); }
    if (e.target.closest('[data-save]')) {
      capture();
      const lines = st.lines.filter((l) => l.amount > 0);
      const data = { kind: 'allocation', date: today(), month: st.month, sourceId: st.sourceId || null, lines, notes: st.note };
      const res = existing ? await updateTxn(existing.id, { month: st.month, sourceId: data.sourceId, lines, notes: st.note }) : await addTxn(data);
      if (res.errors) { root.querySelector('.errs').innerHTML = res.errors.map((x) => `<p>${esc(x)}</p>`).join(''); return; }
      closeSheet(el);
    }
  });
}

function askAmount() {
  return new Promise((resolve) => {
    let done = false;
    const s = openSheet(`<form>${field({ name: 'a', label: 'How much do you want to allocate?', type: 'money', required: true })}<div class="row-btns"><button class="btn primary">Continue</button></div></form>`, { title: 'Amount', onClose: () => { if (!done) resolve(null); } });
    s.querySelector('form').onsubmit = (e) => { e.preventDefault(); const v = E.parseMoney(s.querySelector('[name=a]').value); if (v === null || v <= 0) { toast('Enter an amount'); return; } done = true; closeSheet(s); resolve(v); };
  });
}

// ---------- OCR (optional, loaded on demand) ----------
async function loadTesseract() {
  if (window.Tesseract) return window.Tesseract;
  await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js'; sc.onload = res; sc.onerror = () => rej(new Error('Could not load the text reader (needs an internet connection).')); document.head.appendChild(sc); });
  return window.Tesseract;
}

export function parseReceiptText(text) {
  const lines = text.split(/\n/).map((l) => l.trim()).filter(Boolean);
  const amountRe = /£?\s?(\d{1,5}[.,]\d{2})\b/g;
  let amount = null;
  const totalLine = lines.slice().reverse().find((l) => /total|amount due|balance|paid/i.test(l) && amountRe.test(l));
  amountRe.lastIndex = 0;
  const nums = (l) => [...l.matchAll(/£?\s?(\d{1,5}[.,]\d{2})\b/g)].map((m) => E.parseMoney(m[1].replace(',', '.')));
  if (totalLine) amount = Math.max(...nums(totalLine));
  else { const all = lines.flatMap(nums); if (all.length) amount = Math.max(...all); }
  let date = null;
  const m1 = text.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/);
  if (m1) { let y = +m1[3]; if (y < 100) y += 2000; const d = `${y}-${String(m1[2]).padStart(2, '0')}-${String(m1[1]).padStart(2, '0')}`; if (E.isDate(d)) date = d; }
  if (!date) {
    const m2 = text.match(/\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{4})\b/i);
    if (m2) { const mi = E.MONTH_NAMES.findIndex((x) => x.startsWith(m2[2].toLowerCase())) + 1; const d = `${m2[3]}-${String(mi).padStart(2, '0')}-${m2[1].padStart(2, '0')}`; if (E.isDate(d)) date = d; }
  }
  const supplier = lines.find((l) => /[a-z]{3,}/i.test(l) && !/receipt|invoice|tax|vat|tel|www|date/i.test(l)) || null;
  return { amount: Number.isFinite(amount) ? amount : null, date, supplier: supplier ? supplier.slice(0, 60) : null };
}

async function ocrReceipt(file) {
  const s = openSheet('<p class="lead">Reading the receipt…</p><p class="muted">This runs on your phone. The first time it downloads the text reader (about 10 MB).</p><div class="bar busy"><i></i></div>', { title: 'Reading receipt' });
  try {
    const T = await loadTesseract();
    const { data } = await T.recognize(file, 'eng');
    closeSheet(s);
    return parseReceiptText(data.text || '');
  } catch (e) { closeSheet(s); toast(e.message || 'Could not read the receipt', 'err'); return null; }
}

function confirmOcr(r) {
  return new Promise((resolve) => {
    let done = false;
    const el = openSheet(`<p>Please check these before using them:</p>
      <dl class="kv"><dt>Supplier</dt><dd>${esc(r.supplier || 'not found')}</dd><dt>Date</dt><dd>${esc(r.date ? E.fmtDate(r.date) : 'not found')}</dd><dt>Amount</dt><dd>${r.amount != null ? money(r.amount) : 'not found'}</dd></dl>
      <div class="row-btns"><button class="btn" data-no>Ignore</button><button class="btn primary" data-yes>Use these values</button></div>`, { title: 'Check what was read', onClose: () => { if (!done) resolve(false); } });
    el.querySelector('[data-yes]').onclick = () => { done = true; closeSheet(el); resolve(true); };
    el.querySelector('[data-no]').onclick = () => { done = true; closeSheet(el); resolve(false); };
  });
}

export { toPoundsStr };

// ---------- Move budget between lines (this month only; the total stays the same) ----------
export function openMove({ from = null, to = null, amount = null, month = E.monthOf(today()), existing = null } = {}) {
  let st = existing
    ? { from: existing.fromCategoryId, to: existing.toCategoryId, amount: existing.amount, month: existing.month, note: existing.notes || '' }
    : { from, to, amount, month, note: '' };
  const el = openSheet('<form novalidate class="move"></form>', { title: existing ? 'Edit budget move' : 'Move budget between lines' });
  const form = el.querySelector('form');
  const draw = () => {
    const bm = E.budgetMonth(S(), st.month, { excludeId: existing?.id });
    const rows = bm.rows.filter((r) => r.included);
    if (!st.from) st.from = rows.filter((r) => !r.contribution).sort((a, b) => b.leftToSpend - a.leftToSpend)[0]?.id;
    if (!st.to || st.to === st.from) st.to = rows.find((r) => r.id !== st.from && r.overBudget)?.id || rows.find((r) => r.id !== st.from)?.id;
    const f = rows.find((r) => r.id === st.from), t = rows.find((r) => r.id === st.to);
    const amt = st.amount || 0;
    const opt = (r) => [r.id, `${r.name} · ${r.leftToSpend >= 0 ? `${E.fmtMoney(r.leftToSpend)} left` : `${E.fmtMoney(-r.leftToSpend)} over`} of ${E.fmtMoney(r.target)}`];
    const line = (r, sign) => `<tr><td>${esc(r.name)}</td><td class="num">${money(r.target)} → <b>${money(r.target + sign * amt)}</b></td><td class="num">${money(r.leftToSpend)} → <b class="${r.leftToSpend + sign * amt < 0 ? 'neg' : ''}">${money(r.leftToSpend + sign * amt)}</b></td></tr>`;
    form.innerHTML = `<div class="errs" role="alert"></div>
      ${field({ name: 'month', label: 'Month', type: 'month', required: true }, st.month)}
      ${field({ name: 'from', label: 'Take budget from', type: 'select', options: rows.map(opt), optionalLabel: false }, st.from)}
      ${field({ name: 'to', label: 'Give it to', type: 'select', options: rows.filter((r) => r.id !== st.from).map(opt), optionalLabel: false }, st.to)}
      ${field({ name: 'amount', label: 'Amount', type: 'money', required: true }, st.amount)}
      ${f && t && amt ? `<table class="mini"><thead><tr><th></th><th class="num">Budget</th><th class="num">Left</th></tr></thead><tbody>${line(f, -1)}${line(t, 1)}</tbody></table>
        <p class="muted small">For ${esc(E.monthLabel(st.month))} only. Your monthly total stays ${money(bm.totals.effectiveTarget)} and next month goes back to normal.</p>` : ''}
      ${field({ name: 'note', label: 'Note (e.g. why)' }, st.note)}
      <div class="row-btns sticky"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">${existing ? 'Save changes' : 'Move budget'}</button></div>`;
  };
  const capture = () => {
    const { values } = readForm(form);
    st = { ...st, month: values.month || st.month, from: values.from, to: values.to, amount: values.amount, note: values.note || '' };
  };
  draw();
  form.addEventListener('change', () => { capture(); draw(); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { errors } = readForm(form); capture();
    const errBox = form.querySelector('.errs');
    if (errors.length || !st.amount) { errBox.innerHTML = `<p>${esc(errors[0] || 'Enter an amount to move.')}</p>`; return; }
    const data = { month: st.month, fromCategoryId: st.from, toCategoryId: st.to, amount: st.amount, funding: 0, moveBudget: true, notes: st.note };
    const res = existing ? await updateTxn(existing.id, data, 'Budget move changed') : await addTxn({ kind: 'budget_move', date: today(), ...data });
    if (res.errors) { errBox.innerHTML = res.errors.map((x) => `<p>${esc(x)}</p>`).join(''); return; }
    closeSheet(el);
  });
}

// After spending against a budget line, show where that line now stands.
function spendingFeedback(t) {
  const c = E.linkedCategory(S(), t);
  if (!c) return;
  const r = E.budgetMonth(S(), E.monthOf(t.date)).rows.find((x) => x.id === c);
  if (!r || !r.included) return;
  if (!r.overBudget) { toast(`${r.name}: ${E.fmtMoney(r.leftToSpend)} left of ${E.fmtMoney(r.target)} in ${E.monthLabel(E.monthOf(t.date))}`, 'ok'); return; }
  const over = -r.leftToSpend;
  const s = openSheet(`<p class="lead"><b>${esc(r.name)}</b> is <b class="neg">${money(over)} over budget</b> for ${esc(E.monthLabel(E.monthOf(t.date)))}.</p>
    <p class="muted">Budget ${money(r.target)} · spent ${money(r.actual)}. You can leave it as an overspend, or move some budget from another line to cover it.</p>
    <div class="row-btns"><button class="btn" data-close>Leave it</button><button class="btn primary" data-mv>Cover from another line</button></div>`, { title: 'Over budget' });
  s.querySelector('[data-mv]').onclick = () => { closeSheet(s); openMove({ to: r.id, amount: over, month: E.monthOf(t.date) }); };
}
