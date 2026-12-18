// Repository checks: the offline cache lists every app file, and transfers link to the budget correctly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shellFiles } from '../scripts/build-sw.mjs';
import { newState, p, transfer, E } from './helpers.js';

test('service worker caches every app file (run scripts/build-sw.mjs if this fails)', () => {
  const m = readFileSync('sw.js', 'utf8').match(/const FILES = (\[[\s\S]*?\]);/);
  assert.deepEqual(JSON.parse(m[1]).sort(), shellFiles().sort());
});

test('transfer budget link: automatic, explicit line, or explicitly none', () => {
  const s = newState();
  transfer(s, '2026-11-01', 'acc_current', 'acc_chase', 300, { budgetCategoryId: 'auto' });
  transfer(s, '2026-11-02', 'acc_current', 'acc_lloyds', 100, { budgetCategoryId: null });
  transfer(s, '2026-11-03', 'acc_current', 'acc_cash', 50, { budgetCategoryId: 'discretionary' });
  const rows = E.budgetMonth(s, '2026-11').rows;
  const a = (id) => rows.find((r) => r.id === id).actual;
  assert.equal(a('chase'), p(300));
  assert.equal(a('lloyds'), 0);
  assert.equal(a('discretionary'), p(50));
});

test('demo data is valid against every engine rule', async () => {
  const { demoState } = await import('../src/app/demo.js');
  const s = demoState('2026-12-17');
  for (const t of s.txns) assert.deepEqual(E.validateTxn({ ...s, txns: s.txns.filter((x) => x.id !== t.id || t.kind !== 'allocation') }, t), [], t.kind);
  assert.equal(s.meta.demo, true);
});
