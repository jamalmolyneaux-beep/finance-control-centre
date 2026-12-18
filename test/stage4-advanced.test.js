// Stage 4: evidence links, snapshots, restatements, comparisons, structural edits, export/backup.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, add, replace, p, paye, lime, bizExp, expense, transfer, allocate, E } from './helpers.js';

test('evidence stays attached to the right expense through edits and renames (spec test 6)', () => {
  const s = newState();
  const a = bizExp(s, 'van', '2026-11-08', 62.4, 'fuel', 'allowable', { supplier: 'Shell', attachments: [{ id: 'asset1', name: 'shell.jpg', uploadedAt: '2026-11-08T10:00:00Z' }] });
  const b = bizExp(s, 'van', '2026-11-09', 12, 'parking');
  replace(s, E.editTxn(a, { amount: p(64.2) }, '2026-11-10T00:00:00Z'));
  s.config.businesses[0].expenseCategories.find((c) => c.id === 'fuel').name = 'Diesel';
  s.config.businesses[0].expenseCategories.find((c) => c.id === 'fuel').archived = true;
  const got = s.txns.find((t) => t.id === a.id);
  assert.deepEqual(got.attachments.map((x) => x.id), ['asset1']);
  assert.equal(s.txns.find((t) => t.id === b.id).attachments.length, 0);
  assert.equal(E.businessPL(s, 'van', '2026-11-01', '2026-11-30').missingEvidence, 1, 'the parking expense is flagged as missing evidence');
  assert.ok(E.search(E.buildIndex(s), 'diesel').some((r) => r.id === a.id), 'renamed category is searchable on old records');
});

test('month-end snapshots are frozen; late entries create a flagged restatement (spec tests 16, 17)', () => {
  const s = newState('2026-10-01');
  s.meta.setupCompletedAt = '2026-10-01T09:00:00Z';
  lime(s, '2026-10-09', 400);
  expense(s, '2026-10-12', 30, { merchant: 'Tesco', categoryId: 'food_shop', budgetCategoryId: 'food' });
  const due = E.dueSnapshots(s, '2026-11-05');
  assert.deepEqual(due.map((d) => d.type + ':' + d.key), ['month:2026-10']);
  const snap = E.makeSnapshot(s, due[0], '2026-11-05T08:00:00Z');
  s.snapshots.push(snap);
  assert.equal(snap.figures['biz.van.revenue'], p(400));
  assert.equal(E.dueSnapshots(s, '2026-11-06').length, 0, 'not taken twice');
  assert.equal(E.restatement(s, snap).restated, false);
  // A late Lime payment for October entered in December
  lime(s, '2026-10-30', 350);
  assert.equal(snap.figures['biz.van.revenue'], p(400), 'original snapshot unchanged');
  const r = E.restatement(s, snap);
  assert.equal(r.restated, true);
  const d = r.diffs.find((x) => x.key === 'biz.van.revenue');
  assert.deepEqual([d.original, d.restated, d.delta], [p(400), p(750), p(350)]);
  // Changing a budget target later does not alter the frozen snapshot
  const cats = s.config.budget.categories; const i = cats.findIndex((c) => c.id === 'food');
  cats[i] = E.setTarget(cats[i], '2026-12', p(500));
  assert.equal(snap.figures['budget.target'], p(3000));
  assert.equal(E.restatement(s, snap).diffs.some((x) => x.key === 'budget.target'), false);
});

test('quarter and tax-year snapshots are due at the right dates', () => {
  const s = newState('2026-02-01');
  s.meta.setupCompletedAt = '2026-02-01T00:00:00Z';
  const keys = E.dueSnapshots(s, '2026-04-30').map((d) => d.type + ':' + d.key);
  assert.ok(keys.includes('month:2026-03'));
  assert.ok(keys.includes('quarter:2026-Q1'));
  assert.ok(keys.includes('tax_year:2025/26'));
  assert.ok(!keys.includes('month:2026-04'), 'April not complete yet');
});

test('comparisons give amounts, percentages and metric-aware verdicts', () => {
  const s = newState('2026-09-01');
  lime(s, '2026-10-09', 1000); bizExp(s, 'van', '2026-10-10', 100, 'fuel');
  lime(s, '2026-11-06', 1350); bizExp(s, 'van', '2026-11-07', 150, 'fuel');
  const rows = E.compareRanges(s, ['2026-11-01', '2026-11-30'], ['2026-10-01', '2026-10-31']);
  const r = (k) => rows.find((x) => x.key === k);
  assert.equal(r('biz.van.revenue').delta, p(350)); assert.equal(r('biz.van.revenue').pct, 35); assert.equal(r('biz.van.revenue').verdict, 'improved');
  assert.equal(r('biz.van.expenses').delta, p(50)); assert.equal(r('biz.van.expenses').verdict, 'deteriorated', 'higher expenses are not an improvement');
  assert.equal(r('biz.van.profit').verdict, 'improved');
  assert.equal(r('biz.atm.revenue').verdict, 'no_change');
  const ranges = E.comparisonRanges('2026-12-17');
  assert.deepEqual(ranges.find((x) => x.id === 'mtd').prev, ['2026-11-01', '2026-11-17']);
  assert.deepEqual(ranges.find((x) => x.id === 'tytd').cur, ['2026-04-06', '2026-12-17']);
});

test('structural edits do not corrupt history or calculations (spec tests 19, 20)', () => {
  const s = newState('2026-10-01');
  const pay = paye(s, '2026-10-01', 3000, null, 0, 0);
  const pr = E.proposeAllocation(s, '2026-10', p(3000));
  allocate(s, '2026-10', pay.id, pr.lines.map((l) => [l.categoryId, l.amount / 100]));
  lime(s, '2026-10-09', 500);
  const before = { bm: E.budgetMonth(s, '2026-10').totals, van: E.businessPL(s, 'van', '2026-10-01', '2026-10-31') };
  // Rename and reorder everything, archive a category, rename the business, add a new business
  s.config.budget.categories.find((c) => c.id === 'food').name = 'Groceries';
  s.config.budget.categories.reverse();
  s.config.budget.categories.find((c) => c.id === 'gym').archivedFrom = '2026-11';
  s.config.businesses.find((b) => b.id === 'van').name = 'Van Logistics';
  s.config.businesses.push({ id: 'b_new', name: 'Tutoring', structure: 'sole_trader', archived: false, clients: [], workTypes: [], expenseCategories: [], releaseToPersonal: true });
  s.config.accounts.push({ id: 'acc_new', name: 'Monzo', type: 'current', owner: 'personal', archived: false });
  const after = { bm: E.budgetMonth(s, '2026-10').totals, van: E.businessPL(s, 'van', '2026-10-01', '2026-10-31') };
  assert.deepEqual(after.bm, before.bm);
  assert.equal(after.van.profit, before.van.profit);
  assert.equal(E.budgetMonth(s, '2026-11').totals.target, p(2960));
  assert.equal(E.businessPL(s, 'b_new', '2026-10-01', '2026-10-31').revenue, 0);
  // Tax still combines all sole-trader businesses, including the new one
  add(s, { kind: 'biz_income', businessId: 'b_new', date: '2026-10-20', accountId: 'acc_new', amount: p(200) });
  assert.equal(E.taxInputs(s, '2026/27', '2026-10-31').figures.bizProfits.b_new, p(200));
});

test('CSV export is safe and complete; backup round-trips', () => {
  const s = newState();
  expense(s, '2026-11-03', 18, { merchant: '=HYPERLINK("x")', notes: 'Line, with "quotes"' });
  const csv = E.txnsCSV(s);
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`), 'formula injection neutralised');
  assert.ok(csv.includes('"Line, with ""quotes"""'));
  assert.ok(csv.split('\r\n')[1].includes('18.00'));
  const b = JSON.stringify(E.makeBackup(s));
  const back = E.readBackup(b);
  assert.deepEqual(back.state.txns, s.txns);
  assert.throws(() => E.readBackup('{"hello":1}'));
});
