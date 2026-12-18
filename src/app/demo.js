// Example records for the separate demonstration environment only. Never written to real storage.
import * as E from '../engine/index.js';

export function demoState(todayStr = E.localToday()) {
  const s = E.emptyState();
  const open = '2026-04-06';
  s.meta = { ...s.meta, openingDate: open, setupComplete: true, setupCompletedAt: '2026-04-06T09:00:00.000Z', demo: true };
  let seq = 0;
  const add = (d) => {
    const t = E.createTxn({ ...d, notes: d.notes ?? 'Demo record' }, new Date(Date.parse(d.date + 'T12:00:00Z') + (seq++) * 1000).toISOString());
    const errs = E.validateTxn(s, t);
    if (errs.length) throw new Error(`Demo ${d.kind}: ${errs.join(' ')}`);
    s.txns.push(t); return t;
  };
  const P = (x) => Math.round(x * 100);
  for (const [acc, v] of [['acc_current', 3240.55], ['acc_cash', 60], ['acc_chase', 1800], ['acc_lloyds', 750], ['acc_natwest', 300], ['acc_t212', 4200], ['acc_tax', 400], ['acc_van', 350], ['acc_atm', 900], ['acc_atm_live', 0]]) add({ kind: 'opening', date: open, accountId: acc, amount: P(v), notes: 'Demo opening balance' });
  const end = todayStr;
  const months = E.monthsBetween('2026-04', E.monthOf(end));
  for (const m of months) {
    const payDay = `${m}-28`;
    if (payDay <= end && payDay >= open) {
      const pay = add({ kind: 'income', sourceId: 'marston', classification: 'paye', date: payDay, payPeriod: E.monthLabel(m), accountId: 'acc_current', amount: P(1912.4), payeGross: P(2450), payeTax: P(280.5), payeNI: P(117.6), pension: P(122.5), taxSetAside: 0 });
      const pr = E.proposeAllocation(s, E.addMonths(m, 1) <= E.monthOf(end) ? E.addMonths(m, 1) : m, P(1912.4));
      add({ kind: 'allocation', date: payDay, month: E.addMonths(m, 1) <= E.monthOf(end) ? E.addMonths(m, 1) : m, sourceId: pay.id, lines: pr.lines });
    }
    for (const d of [3, 10, 17, 24]) {
      const day = `${m}-${String(d).padStart(2, '0')}`;
      if (day > end || day < open) continue;
      const amt = P(380 + ((d * 7 + +m.slice(5)) % 9) * 23.5);
      const sug = Math.round(amt * 0.26);
      const lime = add({ kind: 'biz_income', businessId: 'van', clientId: 'lime', workType: 'lime_weekly', date: day, weekEnding: E.addDays(day, -4), accountId: 'acc_van', amount: amt, costSetAside: P(235), taxSetAside: sug, releaseToPersonal: true });
      const avail = E.personalAvailable(s, lime);
      const pr = E.proposeAllocation(s, m, avail);
      if (pr.lines.length) add({ kind: 'allocation', date: day, month: m, sourceId: lime.id, lines: pr.lines });
      add({ kind: 'transfer', date: E.addDays(day, 1), fromAccountId: 'acc_van', toAccountId: 'acc_current', amount: avail, description: 'Drawings from Van' });
      add({ kind: 'transfer', date: E.addDays(day, 1), fromAccountId: 'acc_van', toAccountId: 'acc_tax', amount: sug, description: 'Tax reserve' });
      add({ kind: 'biz_expense', businessId: 'van', date: day, accountId: 'acc_van', amount: P(55 + (d % 5) * 6.2), supplier: d % 2 ? 'Shell' : 'BP', categoryId: 'fuel', taxTreatment: 'allowable', paymentMethod: 'card' });
    }
    const first = `${m}-01`;
    if (first >= open && first <= end) {
      add({ kind: 'biz_expense', businessId: 'van', date: first, accountId: 'acc_van', amount: P(640), supplier: 'Northgate Vehicle Hire', categoryId: 'van_rental', taxTreatment: 'allowable', recurring: true, paymentMethod: 'dd' });
      add({ kind: 'transfer', date: first, fromAccountId: 'acc_current', toAccountId: 'acc_atm', amount: P(400), description: 'Monthly ATM capital' });
      add({ kind: 'transfer', date: first, fromAccountId: 'acc_current', toAccountId: 'acc_chase', amount: P(300) });
      add({ kind: 'transfer', date: first, fromAccountId: 'acc_current', toAccountId: 'acc_lloyds', amount: P(250) });
      add({ kind: 'transfer', date: first, fromAccountId: 'acc_current', toAccountId: 'acc_natwest', amount: P(150) });
      add({ kind: 'transfer', date: first, fromAccountId: 'acc_current', toAccountId: 'acc_t212', amount: P(645) });
      add({ kind: 'expense', date: first, accountId: 'acc_current', amount: P(200), merchant: 'Mum', categoryId: 'mum', budgetCategoryId: 'mum' });
      add({ kind: 'expense', date: `${m}-02`, accountId: 'acc_current', amount: P(50), merchant: 'Three', categoryId: 'phone', budgetCategoryId: 'phone', recurring: true });
      add({ kind: 'expense', date: `${m}-02`, accountId: 'acc_current', amount: P(40), merchant: 'PureGym', categoryId: 'gym', budgetCategoryId: 'gym', recurring: true });
      add({ kind: 'expense', date: `${m}-03`, accountId: 'acc_current', amount: P(10.99), merchant: 'Spotify', categoryId: 'spotify', budgetCategoryId: 'spotify', recurring: true });
      add({ kind: 'biz_expense', businessId: 'atm', date: `${m}-05`, accountId: 'acc_atm', amount: P(89), supplier: 'TradingView', categoryId: 'charting', taxTreatment: 'allowable', recurring: true });
      add({ kind: 'biz_expense', businessId: 'atm', date: `${m}-06`, accountId: 'acc_atm', amount: P(150), supplier: 'Prop firm challenge', categoryId: 'challenges', taxTreatment: 'review' });
    }
    for (const d of [6, 13, 20, 27]) {
      const day = `${m}-${String(d).padStart(2, '0')}`;
      if (day > end || day < open) continue;
      add({ kind: 'expense', date: day, accountId: 'acc_current', amount: P(58 + (d % 4) * 4.3), merchant: d % 2 ? 'Tesco' : 'Lidl', categoryId: 'food_shop', budgetCategoryId: 'food' });
      add({ kind: 'expense', date: day, accountId: 'acc_current', amount: P(66), merchant: 'TfL', categoryId: 'travel', budgetCategoryId: 'marston_travel' });
      if (d === 13) add({ kind: 'expense', date: day, accountId: 'acc_current', amount: P(24.5), merchant: 'Nando’s', categoryId: 'eating_out', budgetCategoryId: 'discretionary' });
    }
    const mid = `${m}-15`;
    if (mid >= open && mid <= end) {
      add({ kind: 'biz_income', businessId: 'van', clientId: 'relay', workType: 'relay', date: mid, workDate: E.addDays(mid, -2), accountId: 'acc_van', amount: P(120), fees: P(6), description: 'Relay parcel run', costSetAside: P(20), taxSetAside: P(30), releaseToPersonal: true });
      if (['05', '07', '09', '11'].includes(m.slice(5))) add({ kind: 'biz_income', businessId: 'atm', workType: 'funded_payout', date: mid, accountId: 'acc_atm', amount: P(1450), description: 'Funded account payout' });
      add({ kind: 'biz_income', businessId: 'atm', workType: 'live_realised', date: `${m}-25` <= end ? `${m}-25` : mid, accountId: 'acc_atm_live', amount: P(['06', '10'].includes(m.slice(5)) ? -180 : 140) });
      add({ kind: 'interest', date: mid, accountId: 'acc_chase', amount: P(9.8) });
    }
  }
  // Month-end portfolio valuations: book value plus a modest drift. Gains are never income.
  months.forEach((m, k) => {
    const d = E.monthEnd(m) <= end ? E.monthEnd(m) : end;
    if (d < open) return;
    const book = E.balances(s, d).acc_t212.balance;
    add({ kind: 'valuation', date: d, accountId: 'acc_t212', amount: Math.round(book * (1 + (((k * 37) % 7) - 2) / 250)) });
  });
  add({ kind: 'tax_payment', date: '2026-07-31', taxYear: '2025/26', amount: P(640), accountId: 'acc_tax', paymentType: 'Payment on account (Jul)' });
  add({ kind: 'income', sourceId: 'other', classification: 'refund', date: '2026-09-04', accountId: 'acc_current', amount: P(34.99), description: 'Amazon refund' });
  add({ kind: 'income', sourceId: 'other', classification: 'transfer', date: '2026-10-11', accountId: 'acc_current', amount: P(100), description: 'From my Monzo' });
  // Some evidence missing on purpose, one flagged mixed-use cost
  add({ kind: 'biz_expense', businessId: 'van', date: '2026-10-19', accountId: 'acc_van', amount: P(32), supplier: 'EE', categoryId: 'van_phone', taxTreatment: 'mixed', businessPct: 60 });
  return s;
}
