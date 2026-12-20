// One transactions list: direction, filters and totals.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, add, replace, p, paye, lime, bizExp, expense, transfer, E } from './helpers.js';

function sample() {
  const s = newState();
  add(s, { kind: 'opening', date: '2026-04-06', accountId: 'acc_current', amount: p(1000) });
  paye(s, '2026-12-01', 1900, null, 0, 0);
  lime(s, '2026-12-04', 450);
  expense(s, '2026-12-05', 42.5, { merchant: 'Tesco', categoryId: 'food_shop', budgetCategoryId: 'food' });
  bizExp(s, 'van', '2026-12-06', 60, 'fuel', 'allowable', { supplier: 'Shell' });
  transfer(s, '2026-12-07', 'acc_current', 'acc_chase', 300);
  add(s, { kind: 'biz_income', businessId: 'atm', workType: 'live_realised', date: '2026-12-08', accountId: 'acc_atm_live', amount: -p(80) });
  add(s, { kind: 'income', sourceId: 'other', classification: 'transfer', date: '2026-12-09', accountId: 'acc_current', amount: p(100) });
  expense(s, '2026-11-20', 15, { merchant: 'Old' });
  return s;
}

test('every record is money in, money out, or neither', () => {
  const s = sample();
  const dir = (m) => E.txnDirection(s.txns.find((t) => (t.merchant || t.supplier || t.classification || t.kind) === m));
  assert.equal(dir('Tesco'), 'out');
  assert.equal(dir('Shell'), 'out');
  assert.equal(dir('paye'), 'in');
  assert.equal(dir('transfer'), 'neutral', 'a receipt marked as a transfer is neither');
  assert.equal(E.txnDirection(s.txns.find((t) => t.kind === 'transfer')), 'neutral');
  assert.equal(E.txnDirection(s.txns.find((t) => t.kind === 'opening')), 'neutral');
  assert.equal(E.txnDirection(s.txns.find((t) => t.workType === 'live_realised')), 'out', 'a realised trading loss is money out');
});

test('newest first, filtered by period, with in/out/net totals that ignore transfers', () => {
  const s = sample();
  const dec = E.filterTransactions(s, { from: '2026-12-01', to: '2026-12-31' });
  assert.equal(dec.length, 7);
  assert.equal(E.effDate(dec[0]), '2026-12-09');
  const t = E.transactionTotals(dec);
  assert.equal(t.moneyIn, p(1900 + 450));
  assert.equal(t.moneyOut, p(42.5 + 60 + 80));
  assert.equal(t.net, p(2350 - 182.5));
  assert.equal(t.neutral, 2);
});

test('type, account, business and text filters', () => {
  const s = sample();
  const f = (o) => E.filterTransactions(s, { from: '2026-12-01', to: '2026-12-31', ...o }).length;
  assert.equal(f({ type: 'in' }), 2);
  assert.equal(f({ type: 'out' }), 3);
  assert.equal(f({ type: 'transfers' }), 2);
  assert.equal(f({ type: 'business' }), 3);
  assert.equal(f({ type: 'personal' }), 4);
  assert.equal(f({ accountId: 'acc_chase' }), 1);
  assert.equal(f({ businessId: 'van' }), 2);
  assert.equal(f({ q: 'tesco' }), 1);
  assert.equal(f({ q: '42.50' }), 1);
  assert.equal(f({ q: '£60' }), 1);
  assert.equal(E.filterTransactions(s, {}).length, 9, 'no period = everything');
  assert.equal(E.filterTransactions(s, { type: 'opening' }).length, 1);
});

test('reversed records are hidden unless asked for, and never counted', () => {
  const s = sample();
  const tesco = s.txns.find((t) => t.merchant === 'Tesco');
  replace(s, E.voidTxn(tesco, '2026-12-10T00:00:00Z', 'Duplicate'));
  assert.equal(E.filterTransactions(s, { q: 'tesco' }).length, 0);
  const shown = E.filterTransactions(s, { q: 'tesco', includeReversed: true });
  assert.equal(shown.length, 1);
  assert.equal(E.transactionTotals(shown).moneyOut, 0);
});

test('debts filter finds repayments and card spending', () => {
  const s = newState();
  s.config.accounts.push({ id: 'acc_card', name: 'Card', type: 'debt', owner: 'personal', archived: false });
  transfer(s, '2026-12-05', 'acc_current', 'acc_card', 100);
  expense(s, '2026-12-06', 30, { accountId: 'acc_card', merchant: 'Amazon' });
  expense(s, '2026-12-06', 10, { merchant: 'Cash thing' });
  assert.equal(E.filterTransactions(s, { type: 'debts' }).length, 2);
});

test('saved settings gain the Transactions section in the bottom bar', () => {
  const v2 = E.defaultConfig();
  v2.version = 2;
  v2.nav = v2.nav.filter((n) => n.id !== 'transactions').map((n) => ({ ...n, pinned: ['overview', 'budget', 'income', 'businesses'].includes(n.id) }));
  v2.widgets = v2.widgets.filter((w) => w.id !== 'recent');
  const m = E.migrateConfig(v2);
  assert.equal(m.version, 3);
  assert.equal(m.nav[1].id, 'transactions');
  assert.equal(m.nav[1].pinned, true);
  assert.equal(m.nav.filter((n) => n.pinned).length, 4);
  assert.equal(m.nav.find((n) => n.id === 'income').pinned, false, 'Income moves to More to make room');
  assert.ok(m.widgets.some((w) => w.id === 'recent'));
  assert.deepEqual(E.migrateConfig(m), m);
});
