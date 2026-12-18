// Stage 1: money handling, ledger, opening balances, backdating, audit trail, search.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, add, replace, p, paye, expense, transfer, lime, E } from './helpers.js';

test('money parsing never uses floating point drift', () => {
  assert.equal(E.parseMoney('£1,234.56'), 123456);
  assert.equal(E.parseMoney('0.1'), 10);
  assert.equal(E.parseMoney('19.99'), 1999);
  assert.equal(E.parseMoney('12.345'), null, 'rejects more than 2dp');
  assert.equal(E.parseMoney('abc'), null);
  assert.equal(E.parseMoney(''), null);
  assert.equal(E.fmtMoney(123456), '£1,234.56');
  assert.equal(E.fmtMoney(-5000), '−£50.00');
  let total = 0; for (let i = 0; i < 10; i++) total += E.parseMoney('0.10');
  assert.equal(total, 100);
});

test('dates: tax years and quarters', () => {
  assert.equal(E.taxYearOf('2026-04-05'), '2025/26');
  assert.equal(E.taxYearOf('2026-04-06'), '2026/27');
  assert.deepEqual(E.taxYearRange('2026/27'), ['2026-04-06', '2027-04-05']);
  assert.equal(E.quarterOf('2026-11-30'), '2026-Q4');
  assert.equal(E.addMonths('2026-12', 1), '2027-01');
  assert.equal(E.monthEnd('2028-02'), '2028-02-29');
});

test('opening balances set positions but are never income', () => {
  const s = newState();
  add(s, { kind: 'opening', date: '2026-04-06', accountId: 'acc_current', amount: p(1500) });
  add(s, { kind: 'opening', date: '2026-04-06', accountId: 'acc_chase', amount: p(2000) });
  const pos = E.personalPosition(s, '2026-12-31');
  assert.equal(pos.cash, p(1500));
  assert.equal(pos.savings, p(2000));
  assert.equal(E.incomePools(s).length, 0, 'no money available to allocate from an opening balance');
  const pf = E.periodFigures(s, '2026-04-01', '2026-12-31');
  assert.equal(pf['personal.available'], 0);
  assert.equal(pf['paye.net'], 0);
});

test('transfers between own accounts are not income or spending (spec test 12)', () => {
  const s = newState();
  add(s, { kind: 'opening', date: '2026-04-06', accountId: 'acc_current', amount: p(1000) });
  transfer(s, '2026-11-02', 'acc_current', 'acc_chase', 300);
  add(s, { kind: 'income', classification: 'transfer', date: '2026-11-03', accountId: 'acc_current', amount: p(50), sourceId: 'other' });
  const pf = E.periodFigures(s, '2026-11-01', '2026-11-30');
  assert.equal(pf['personal.available'], 0, 'a receipt classed as a transfer adds nothing');
  assert.equal(pf['personal.spending'], 0);
  assert.equal(E.personalPosition(s, '2026-11-30').netWorth, p(1050), 'net worth only changes by the external £50');
  const ti = E.taxInputs(s, '2026/27', '2026-11-30');
  assert.equal(ti.figures.otherTaxable, 0);
});

test('backdated entries land in the right period and edits keep an audit trail (spec test 5)', () => {
  const s = newState();
  const t = lime(s, '2026-11-05', 400, { weekEnding: '2026-11-01' });
  assert.equal(E.businessPL(s, 'van', '2026-11-01', '2026-11-30').revenue, p(400));
  const edited = E.editTxn(t, { date: '2026-10-30', amount: p(420) }, '2026-12-17T10:00:00Z', 'Payment actually arrived Thursday');
  replace(s, edited);
  assert.equal(E.businessPL(s, 'van', '2026-11-01', '2026-11-30').revenue, 0);
  assert.equal(E.businessPL(s, 'van', '2026-10-01', '2026-10-31').revenue, p(420));
  const h = edited.history.at(-1);
  assert.equal(h.action, 'edited');
  assert.deepEqual(h.before, { date: '2026-11-05', amount: p(400) });
  assert.equal(h.note, 'Payment actually arrived Thursday');
  assert.equal(edited.createdAt, t.createdAt);
});

test('reversing an entry removes it from every figure but keeps it on record', () => {
  const s = newState();
  const t = expense(s, '2026-11-10', 25, { merchant: 'Tesco', categoryId: 'food_shop', budgetCategoryId: 'food' });
  replace(s, E.voidTxn(t, '2026-12-01T00:00:00Z', 'Duplicate'));
  assert.equal(E.personalSpending(s, '2026-11-01', '2026-11-30').total, 0);
  assert.equal(E.budgetMonth(s, '2026-11').rows.find((r) => r.id === 'food').actual, 0);
  assert.equal(s.txns.length, 1);
  const idx = E.buildIndex(s);
  const hit = E.search(idx, 'tesco');
  assert.equal(hit.length, 1);
  assert.equal(hit[0].archived, true, 'reversed records stay searchable');
});

test('validation rejects bad records', () => {
  const s = newState();
  assert.ok(E.validateTxn(s, { kind: 'expense', date: '2026-13-01', amount: 100, accountId: 'acc_current' }).length);
  assert.ok(E.validateTxn(s, { kind: 'expense', date: '2026-11-01', amount: -100, accountId: 'acc_current' }).length);
  assert.ok(E.validateTxn(s, { kind: 'transfer', date: '2026-11-01', amount: 100, fromAccountId: 'acc_current', toAccountId: 'acc_current' }).length);
  assert.ok(E.validateTxn(s, { kind: 'biz_expense', date: '2026-11-01', amount: 100, accountId: 'acc_van' }).length, 'business is required');
  assert.equal(E.validateTxn(s, { kind: 'biz_income', businessId: 'atm', workType: 'live_realised', date: '2026-11-01', amount: -5000, accountId: 'acc_atm_live' }).length, 0, 'realised losses may be negative');
});

test('global search: text, months, amounts, filters, archived structure (spec test 18)', () => {
  const s = newState();
  lime(s, '2026-11-06', 380.5);
  lime(s, '2026-10-30', 365);
  add(s, { kind: 'biz_expense', businessId: 'van', date: '2026-11-08', accountId: 'acc_van', amount: p(62.4), supplier: 'Shell', categoryId: 'fuel', taxTreatment: 'allowable', attachments: [{ id: 'f1', name: 'shell-receipt-nov.jpg', uploadedAt: '2026-11-08T10:00:00Z' }] });
  add(s, { kind: 'biz_expense', businessId: 'van', date: '2026-04-20', accountId: 'acc_van', amount: p(820), supplier: 'Direct Line', categoryId: 'van_insurance', taxTreatment: 'allowable' });
  transfer(s, '2026-11-02', 'acc_current', 'acc_t212', 645);
  s.config.budget.categories.find((c) => c.id === 'spotify').archivedFrom = '2026-12';
  const idx = E.buildIndex(s);
  assert.equal(E.search(idx, 'lime').filter((r) => r.type === 'record').length, 2);
  assert.equal(E.search(idx, 'van insurance').filter((r) => r.type === 'record').length, 1);
  assert.equal(E.search(idx, 'fuel').filter((r) => r.type === 'record').length, 1);
  assert.ok(E.search(idx, 'Trading 212').some((r) => r.kind === 'transfer'));
  const nov = E.search(idx, 'November 2026');
  assert.equal(nov.filter((r) => r.type === 'record').length, 3, 'Lime, fuel and T212 transfer in Nov; Oct Lime excluded');
  assert.equal(E.search(idx, '£380.50').length, 1);
  assert.equal(E.search(idx, 'shell-receipt').filter((r) => r.type === 'evidence').length, 1);
  assert.equal(E.search(idx, 'lime', { from: '2026-11-01' }).filter((r) => r.type === 'record').length, 1);
  assert.equal(E.search(idx, 'spotify').some((r) => r.type === 'budget_category' && r.archived), true);
  assert.equal(E.search(idx, 'fuel', { businessId: 'atm' }).length, 0);
});
