import * as E from '../src/engine/index.js';

let n = 0;
export function newState(openingDate = '2026-04-06') {
  const s = E.emptyState();
  s.meta.openingDate = openingDate;
  s.meta.setupComplete = true;
  s.meta.setupCompletedAt = openingDate + 'T09:00:00.000Z';
  return s;
}
export const p = (pounds) => Math.round(pounds * 100);
export function add(s, data) {
  n += 1;
  const t = E.createTxn(data, `2026-01-01T00:00:${String(n % 60).padStart(2, '0')}.${String(n).padStart(3, '0')}Z`);
  const errs = E.validateTxn(s, t);
  if (errs.length) throw new Error(`Invalid ${data.kind}: ${errs.join(' ')}`);
  s.txns.push(t);
  return t;
}
export function replace(s, t) { s.txns = s.txns.map((x) => (x.id === t.id ? t : x)); return t; }
export const paye = (s, date, net, gross, tax, ni, extra = {}) => add(s, { kind: 'income', sourceId: 'marston', classification: 'paye', date, accountId: 'acc_current', amount: p(net), payeGross: gross == null ? null : p(gross), payeTax: p(tax), payeNI: p(ni), ...extra });
export const lime = (s, date, amount, extra = {}) => add(s, { kind: 'biz_income', businessId: 'van', clientId: 'lime', workType: 'lime_weekly', date, weekEnding: date, accountId: 'acc_van', amount: p(amount), ...extra });
export const bizExp = (s, biz, date, amount, cat, tax = 'allowable', extra = {}) => add(s, { kind: 'biz_expense', businessId: biz, date, accountId: biz === 'van' ? 'acc_van' : 'acc_atm', amount: p(amount), categoryId: cat, taxTreatment: tax, ...extra });
export const expense = (s, date, amount, extra = {}) => add(s, { kind: 'expense', date, accountId: 'acc_current', amount: p(amount), ...extra });
export const transfer = (s, date, from, to, amount, extra = {}) => add(s, { kind: 'transfer', date, fromAccountId: from, toAccountId: to, amount: p(amount), ...extra });
export const allocate = (s, month, sourceId, lines, extra = {}) => add(s, { kind: 'allocation', date: month + '-01', month, sourceId, lines: lines.map(([c, a, sur]) => ({ categoryId: c, amount: p(a), ...(sur ? { surplus: true } : {}) })), ...extra });
export { E };
