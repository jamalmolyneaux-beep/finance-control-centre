// Global search over every record, including reversed records and archived structure.
import { fmtMoney, fmtDate, monthLabel, MONTH_NAMES, parseMoney } from './util.js';
import { KINDS, INCOME_CLASSES, TAX_TREATMENTS, ACCOUNT_TYPES } from './defaults.js';
import { getAccount, getBiz, getCategory, effDate } from './ledger.js';

const accName = (s, id) => getAccount(s, id)?.name || '';
const findIn = (list, id) => (list || []).find((x) => x.id === id);

export function describeTxn(state, t) {
  const biz = t.businessId ? getBiz(state, t.businessId) : null;
  const sectionOf = { budget_move: 'Budget', income: 'Income', biz_income: biz?.name || 'Business', expense: 'Personal', biz_expense: 'Business expenses', transfer: 'Personal', allocation: 'Budget', opening: 'Opening position', opening_tax: 'Tax', opening_business: 'Opening position', valuation: 'Savings & Investments', interest: 'Savings & Investments', tax_payment: 'Tax', tax_confirmation: 'Tax' };
  let title = KINDS[t.kind] || t.kind, sub = '';
  switch (t.kind) {
    case 'income': {
      const src = findIn(state.config.incomeSources, t.sourceId);
      title = t.classification === 'paye' ? `${src?.name || 'PAYE'} pay` : (t.description || src?.name || 'Income');
      sub = [INCOME_CLASSES[t.classification], t.payPeriod].filter(Boolean).join(' · ');
      break;
    }
    case 'biz_income': {
      const wt = findIn(biz?.workTypes, t.workType)?.name;
      const cl = findIn(biz?.clients, t.clientId)?.name;
      title = [cl, wt].filter(Boolean).join(' – ') || `${biz?.name || ''} income`;
      sub = [biz?.name, t.weekEnding ? `week ending ${fmtDate(t.weekEnding)}` : '', t.vanRental ? `paid after ${fmtMoney(t.vanRental)} van rental (earned ${fmtMoney(t.amount + (t.fees || 0) + t.vanRental)})` : '', t.description].filter(Boolean).join(' · ');
      break;
    }
    case 'expense': {
      const pc = findIn(state.config.personalCategories, t.categoryId)?.name;
      title = t.merchant || pc || 'Personal expense'; sub = [pc, t.description].filter(Boolean).join(' · ');
      break;
    }
    case 'biz_expense': {
      const ec = findIn(biz?.expenseCategories, t.categoryId)?.name;
      title = t.supplier || ec || 'Business expense'; sub = [biz?.name, ec, TAX_TREATMENTS[t.taxTreatment]].filter(Boolean).join(' · ');
      break;
    }
    case 'transfer': title = `${accName(state, t.fromAccountId)} → ${accName(state, t.toAccountId)}`; sub = t.description || 'Transfer'; break;
    case 'allocation': title = `Budget funding – ${monthLabel(t.month)}`; sub = t.lines.map((l) => getCategory(state, l.categoryId)?.name).filter(Boolean).join(', '); break;
    case 'budget_move': title = `Moved ${fmtMoney(t.amount)}: ${getCategory(state, t.fromCategoryId)?.name || '?'} → ${getCategory(state, t.toCategoryId)?.name || '?'}`; sub = `${monthLabel(t.month)} · ${t.moveBudget ? 'money and budget moved' : 'money moved'}`; break;
    case 'opening': title = `Opening balance – ${accName(state, t.accountId)}`; break;
    case 'opening_tax': title = `Opening tax position ${t.taxYear}`; break;
    case 'opening_business': title = `Opening position – ${biz?.name || ''} ${t.taxYear || ''}`; break;
    case 'valuation': title = `Valuation – ${accName(state, t.accountId)}`; break;
    case 'interest': title = `Interest – ${accName(state, t.accountId)}`; break;
    case 'tax_payment': title = `Tax payment ${t.taxYear}`; sub = t.paymentType || ''; break;
    case 'tax_confirmation': title = `Accountant-confirmed figures ${t.taxYear}`; break;
    default: break;
  }
  return { title, sub, section: sectionOf[t.kind] || 'Other', businessId: t.businessId || null };
}

export function buildIndex(state) {
  const idx = [];
  const C = state.config;
  for (const t of state.txns) {
    const d = describeTxn(state, t);
    const date = effDate(t) || t.date;
    const amount = t.kind === 'allocation' ? t.lines.reduce((a, l) => a + l.amount, 0) : t.amount ?? null;
    const extra = [
      t.notes, t.description, t.merchant, t.supplier, t.payPeriod, t.voidReason, KINDS[t.kind], INCOME_CLASSES[t.classification], TAX_TREATMENTS[t.taxTreatment],
      accName(state, t.accountId), accName(state, t.fromAccountId), accName(state, t.toAccountId),
      findIn(C.personalCategories, t.categoryId)?.name, getCategory(state, t.budgetCategoryId)?.name, getCategory(state, t.fromCategoryId)?.name, getCategory(state, t.toCategoryId)?.name,
      ...(t.attachments || []).map((a) => a.name), ...Object.values(t.custom || {}), ...(t.history || []).map((h) => h.note),
      date, t.date, date && fmtDate(date), date && monthLabel(date.slice(0, 7)), date && MONTH_NAMES[+date.slice(5, 7) - 1] + ' ' + date.slice(0, 4),
      amount != null ? fmtMoney(amount) : '', amount != null ? (amount / 100).toFixed(2) : '',
    ];
    idx.push({ type: 'record', kind: t.kind, id: t.id, section: d.section, businessId: d.businessId, date, amount, title: d.title, sub: d.sub, archived: !!t.voided, text: [d.title, d.sub, ...extra].filter(Boolean).join(' | ').toLowerCase() });
    for (const a of t.attachments || []) {
      idx.push({ type: 'evidence', kind: 'evidence', id: t.id, attId: a.id, section: d.section, businessId: d.businessId, date: a.uploadedAt?.slice(0, 10) || date, amount, title: a.name, sub: `Evidence for ${d.title}`, archived: !!t.voided, text: `${a.name} | evidence receipt invoice | ${d.title}`.toLowerCase() });
    }
  }
  const struct = (type, id, title, sub, archived, section, businessId = null) => idx.push({ type, kind: type, id, section, businessId, date: null, amount: null, title, sub, archived: !!archived, text: `${title} | ${sub} | ${type}`.toLowerCase() });
  for (const a of C.accounts) struct('account', a.id, a.name, [ACCOUNT_TYPES[a.type], a.lender, a.notes].filter(Boolean).join(' · '), a.archived, a.type === 'debt' ? 'Debts' : a.type === 'savings' || a.type === 'investment' ? 'Savings & Investments' : 'Personal Finances', a.owner !== 'personal' ? a.owner : null);
  for (const c of C.budget.categories) struct('budget_category', c.id, c.name, 'Budget category', c.archivedFrom, 'Budget');
  for (const g of C.budget.groups) struct('budget_heading', g.id, g.name, 'Budget heading', g.archived, 'Budget');
  for (const b of C.businesses) {
    struct('business', b.id, b.name, b.description || 'Business', b.archived, 'Businesses', b.id);
    for (const e of b.expenseCategories) struct('expense_category', e.id, e.name, `${b.name} expense category`, e.archived, 'Business expenses', b.id);
  }
  for (const s of C.incomeSources) struct('income_source', s.id, s.name, 'Income source', s.archived, 'Income');
  for (const p of C.personalCategories) struct('spending_category', p.id, p.name, 'Personal spending category', p.archived, 'Personal');
  for (const ty of Object.keys(C.taxRules)) struct('tax_year', ty, `Tax rules ${ty}`, C.taxRules[ty].jurisdiction, false, 'Tax');
  for (const s of state.snapshots) idx.push({ type: 'snapshot', kind: 'snapshot', id: s.id, section: 'Reports', businessId: null, date: s.asOf, amount: null, title: `Snapshot ${s.key.length > 12 ? fmtDate(s.asOf) : s.key}`, sub: `${s.type} snapshot taken ${fmtDate(s.createdAt.slice(0, 10))}`, archived: false, text: `snapshot ${s.type} ${s.key} ${s.label || ''} ${fmtDate(s.asOf)} ${monthLabel(s.asOf.slice(0, 7))}`.toLowerCase() });
  for (const [id, name] of [['rep_budget', 'Personal monthly budget report'], ['rep_spend', 'Actual personal expenditure report'], ['rep_income', 'Income by source report'], ['rep_paye', 'PAYE earnings report'], ['rep_biz', 'Business profitability report'], ['rep_tax', 'Provisional tax position report'], ['rep_savings', 'Savings growth report'], ['rep_atm', 'ATM internal capital report'], ['rep_position', 'Overall financial position report'], ['rep_compare', 'Historical comparisons report']]) {
    idx.push({ type: 'report', kind: 'report', id, section: 'Reports', businessId: null, date: null, amount: null, title: name, sub: 'Report', archived: false, text: name.toLowerCase() });
  }
  return idx;
}

const MONTH_RE = new RegExp(`\\b(${MONTH_NAMES.map((m) => m.slice(0, 3) + `(?:${m.slice(3)})?`).join('|')})\\s+(\\d{4})\\b`, 'g');

export function parseQuery(q) {
  let s = ` ${String(q || '').toLowerCase()} `;
  const months = [], prefixes = [], amounts = [];
  s = s.replace(MONTH_RE, (_, mon, y) => { const i = MONTH_NAMES.findIndex((m) => m.startsWith(mon.slice(0, 3))); months.push(`${y}-${String(i + 1).padStart(2, '0')}`); return ' '; });
  s = s.replace(/\b(\d{4}-\d{2}(?:-\d{2})?)\b/g, (_, d) => { prefixes.push(d); return ' '; });
  s = s.replace(/(£\s?[\d,]+(?:\.\d{1,2})?|\b\d+\.\d{2}\b)/g, (m) => { const p = parseMoney(m); if (p !== null) amounts.push(p); return ' '; });
  const words = s.split(/\s+/).filter(Boolean);
  return { months, prefixes, amounts, words };
}

export function search(index, q, f = {}) {
  const pq = parseQuery(q);
  const empty = !pq.months.length && !pq.prefixes.length && !pq.amounts.length && !pq.words.length;
  if (empty && !f.type && !f.section && !f.businessId) return [];
  const out = [];
  for (const e of index) {
    if (f.section && e.section !== f.section) continue;
    if (f.businessId && e.businessId !== f.businessId) continue;
    if (f.type && e.type !== f.type && e.kind !== f.type) continue;
    if (f.from && (!e.date || e.date < f.from)) continue;
    if (f.to && (!e.date || e.date > f.to)) continue;
    if (f.includeArchived === false && e.archived) continue;
    if (pq.months.length && !(e.date && pq.months.includes(e.date.slice(0, 7)))) continue;
    if (pq.prefixes.length && !(e.date && pq.prefixes.some((p) => e.date.startsWith(p)))) continue;
    if (pq.amounts.length && !pq.amounts.includes(e.amount)) continue;
    let score = 1, ok = true;
    for (const w of pq.words) {
      const asNum = /^\d+$/.test(w) ? Number(w) * 100 : null;
      if (e.text.includes(w)) score += e.title.toLowerCase().includes(w) ? 3 : 1;
      else if (asNum !== null && e.amount === asNum) score += 2;
      else { ok = false; break; }
    }
    if (ok) out.push({ ...e, score: score - (e.archived ? 0.5 : 0) });
  }
  return out.sort((a, b) => b.score - a.score || (b.date || '').localeCompare(a.date || '')).slice(0, f.limit || 200);
}

export function suggestions(state) {
  const names = new Set(['Lime', 'Fuel', 'Van insurance', 'Trading 212']);
  for (const t of state.txns) { if (t.merchant) names.add(t.merchant); if (t.supplier) names.add(t.supplier); }
  return [...names].slice(0, 12);
}
