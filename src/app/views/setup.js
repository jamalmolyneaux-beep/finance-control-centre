// Opening position: balances, business positions and tax year to date as at a chosen date.
import { app, S, C, E, today, addTxn, updateTxn, setMeta, setConfig } from '../core.js';
import { esc, field, readForm, toast, money } from '../ui.js';
import { card, pageHead } from './common.js';

const existingOpening = (pred) => S().txns.find((t) => !t.voided && pred(t));

export function setup() {
  const od = S().meta.openingDate || today();
  const ty = E.taxYearOf(od);
  const accs = C().accounts.filter((a) => !a.archived);
  const pers = accs.filter((a) => a.owner === 'personal');
  const ob = (id) => existingOpening((t) => t.kind === 'opening' && t.accountId === id)?.amount;
  const otax = existingOpening((t) => t.kind === 'opening_tax' && t.taxYear === ty) || {};
  const obiz = (id) => existingOpening((t) => t.kind === 'opening_business' && t.businessId === id && t.taxYear === ty) || {};
  const done = S().meta.setupComplete;
  return pageHead('Opening position', '', done ? 'Edit the figures you started with. Changes recalculate everything.' : 'Start from where you are now instead of zero. Enter what you know; you can add or change anything later.') +
    `<form data-form="setup" class="setup">
    ${card('1. Starting date', `${field({ name: 'openingDate', label: 'Balances are as at', type: 'date', required: true, hint: 'Opening balances are never counted as income or spending. Records before this date can still be added (backdated).' }, od)}`)}
    ${card('2. Personal balances', pers.map((a) => field({ name: `acc.${a.id}`, label: `${a.name}${a.type === 'debt' ? ' (amount owed)' : a.type === 'investment' ? ' (current valuation)' : ''}`, type: 'money' }, a.type === 'debt' && ob(a.id) != null ? -ob(a.id) : ob(a.id))).join('') +
      `<p class="muted small">Owe money on a credit card, loan, overdraft, car finance or to family? <button type="button" class="btn sm" data-act="debt-add">+ Add a debt</button> It then appears above so you can enter what you owe. Need another bank or investment account? Add it in Settings → Accounts.</p>`)}
    ${C().businesses.filter((b) => !b.archived).map((b) => card(`3. ${b.name} – opening position`, `
      ${accs.filter((a) => a.owner === b.id).map((a) => field({ name: `acc.${a.id}`, label: `${a.name} balance`, type: 'money' }, ob(a.id))).join('')}
      <div class="grid2">${field({ name: `biz.${b.id}.revenueToDate`, label: `Revenue so far in ${ty}`, type: 'money' }, obiz(b.id).revenueToDate)}
      ${field({ name: `biz.${b.id}.expensesToDate`, label: `Allowable expenses so far in ${ty}`, type: 'money' }, obiz(b.id).expensesToDate)}
      ${field({ name: `biz.${b.id}.outstandingIncome`, label: 'Income owed to the business', type: 'money' }, obiz(b.id).outstandingIncome)}
      ${field({ name: `biz.${b.id}.outstandingExpenses`, label: 'Bills not yet paid', type: 'money' }, obiz(b.id).outstandingExpenses)}
      ${field({ name: `biz.${b.id}.assets`, label: 'Existing assets (e.g. equipment)', type: 'money' }, obiz(b.id).assets)}
      ${field({ name: `biz.${b.id}.liabilities`, label: 'Existing liabilities', type: 'money' }, obiz(b.id).liabilities)}</div>
      ${b.id === C().atm.businessId ? `<div class="grid2">${field({ name: 'atm.openingCapitalIntroduced', label: 'Capital already introduced to ATM', type: 'money' }, C().atm.openingCapitalIntroduced)}${field({ name: 'atm.openingHWM', label: 'Current high-water mark (cumulative realised live profit)', type: 'money' }, C().atm.openingHWM)}</div>` : ''}`)).join('')}
    ${card(`4. Tax year ${ty} so far`, `<div class="grid2">
      ${field({ name: 'tax.payeGross', label: 'PAYE gross taxable pay to date', type: 'money', hint: 'From your latest payslip (year to date).' }, otax.payeGross)}
      ${field({ name: 'tax.payeTax', label: 'PAYE Income Tax deducted to date', type: 'money' }, otax.payeTax)}
      ${field({ name: 'tax.payeNI', label: 'Employee NI deducted to date', type: 'money' }, otax.payeNI)}
      ${field({ name: 'tax.otherTaxPaid', label: `Payments on account and other tax already paid for ${ty}`, type: 'money' }, otax.otherTaxPaid)}</div>
      <p class="muted small">Your existing tax reserve is the opening balance of the Tax reserve account above. Payments made after the start date can be added as Tax payments.</p>`)}
    <div class="row-btns sticky"><button class="btn primary">Save opening position</button></div></form>`;
}

export async function saveSetup(form) {
  const { values, errors } = readForm(form);
  if (errors.length) { toast(errors[0], 'err'); return; }
  const od = values.openingDate;
  if (!E.isDate(od)) { toast('Choose a valid starting date', 'err'); return; }
  const ty = E.taxYearOf(od);
  const upsert = async (pred, data) => {
    const ex = existingOpening(pred);
    if (ex) { const patch = {}; for (const [k, v] of Object.entries(data)) if (k !== 'date' && JSON.stringify(ex[k]) !== JSON.stringify(v)) patch[k] = v; if (Object.keys(patch).length) await updateTxn(ex.id, patch, 'Opening position edited'); }
    else if (Object.entries(data).some(([k, v]) => !['kind', 'date', 'accountId', 'businessId', 'taxYear'].includes(k) && v)) await addTxn(data, { silent: true });
  };
  for (const a of C().accounts) {
    const k = `acc.${a.id}`; if (!(k in values)) continue;
    let v = values[k] ?? 0; if (a.type === 'debt') v = -Math.abs(v);
    await upsert((t) => t.kind === 'opening' && t.accountId === a.id, { kind: 'opening', date: od, accountId: a.id, amount: v });
  }
  for (const b of C().businesses) {
    const g = (f) => values[`biz.${b.id}.${f}`] ?? 0;
    if (!(`biz.${b.id}.revenueToDate` in values)) continue;
    await upsert((t) => t.kind === 'opening_business' && t.businessId === b.id && t.taxYear === ty, { kind: 'opening_business', date: od, businessId: b.id, taxYear: ty, revenueToDate: g('revenueToDate'), expensesToDate: g('expensesToDate'), outstandingIncome: g('outstandingIncome'), outstandingExpenses: g('outstandingExpenses'), assets: g('assets'), liabilities: g('liabilities') });
  }
  await upsert((t) => t.kind === 'opening_tax' && t.taxYear === ty, { kind: 'opening_tax', date: od, taxYear: ty, payeGross: values['tax.payeGross'] ?? 0, payeTax: values['tax.payeTax'] ?? 0, payeNI: values['tax.payeNI'] ?? 0, otherTaxPaid: values['tax.otherTaxPaid'] ?? 0 });
  if ('atm.openingCapitalIntroduced' in values) {
    const cap = values['atm.openingCapitalIntroduced'] ?? 0, hwm = values['atm.openingHWM'] ?? 0;
    if (cap !== C().atm.openingCapitalIntroduced || hwm !== C().atm.openingHWM) await setConfig((c) => { c.atm.openingCapitalIntroduced = cap; c.atm.openingHWM = hwm; }, 'ATM opening capital / high-water mark set');
  }
  // Move dates of existing opening records if the start date changed.
  // Only records that were on the old starting date move; a debt added later keeps its own date.
  const prevOd = S().meta.openingDate;
  if (prevOd && prevOd !== od) for (const t of S().txns.filter((x) => !x.voided && x.kind.startsWith('opening') && x.date === prevOd)) await updateTxn(t.id, { date: od }, 'Opening date changed');
  await setMeta({ openingDate: od, setupComplete: true, setupCompletedAt: S().meta.setupCompletedAt || new Date().toISOString() });
  toast('Opening position saved', 'ok');
  location.hash = '#/overview';
}
