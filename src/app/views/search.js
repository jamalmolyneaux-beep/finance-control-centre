// Global search results with filters, suggestions and recent searches.
import { app, S, C, E, searchIndex } from '../core.js';
import { esc, money, date, empty, field } from '../ui.js';
import { ui, pageHead } from './common.js';

const TYPE_LABEL = { record: 'Record', evidence: 'Evidence file', account: 'Account', budget_category: 'Budget category', budget_heading: 'Budget heading', business: 'Business', expense_category: 'Expense category', income_source: 'Income source', spending_category: 'Spending category', tax_year: 'Tax rules', snapshot: 'Snapshot', report: 'Report' };

export function recentSearches() { try { return JSON.parse(localStorage.getItem('fcc-recent') || '[]'); } catch { return []; } }
export function rememberSearch(q) {
  if (!q || q.length < 2) return;
  try { localStorage.setItem('fcc-recent', JSON.stringify([q, ...recentSearches().filter((x) => x !== q)].slice(0, 8))); } catch { /* ignore */ }
}

export function searchView() {
  const q = ui.searchQ || '';
  const f = ui.searchF ||= { section: '', businessId: '', type: '', from: '', to: '' };
  const res = E.search(searchIndex(), q, { section: f.section || null, businessId: f.businessId || null, type: f.type || null, from: f.from || null, to: f.to || null });
  const sections = [...new Set(searchIndex().map((e) => e.section))].sort();
  const chips = (arr) => arr.map((s) => `<button class="chip" data-act="search-for" data-q="${esc(s)}">${esc(s)}</button>`).join('');
  const filters = `<details class="filters"${Object.values(f).some(Boolean) ? ' open' : ''}><summary>Filters</summary><form class="grid2" data-form="search-filters">
    ${field({ name: 'section', label: 'Section', type: 'select', options: [['', 'All'], ...sections.map((s) => [s, s])] }, f.section)}
    ${field({ name: 'businessId', label: 'Business', type: 'select', options: [['', 'All'], ...C().businesses.map((b) => [b.id, b.name])] }, f.businessId)}
    ${field({ name: 'type', label: 'Record type', type: 'select', options: [['', 'All'], ...Object.entries(E.KINDS), ...Object.entries(TYPE_LABEL).filter(([k]) => k !== 'record')] }, f.type)}
    ${field({ name: 'from', label: 'From', type: 'date' }, f.from)}${field({ name: 'to', label: 'To', type: 'date' }, f.to)}
    <button type="button" class="btn sm" data-act="search-clear">Clear filters</button></form></details>`;
  let body;
  if (!q && !Object.values(f).some(Boolean)) {
    const recent = recentSearches();
    body = `${recent.length ? `<h3>Recent searches</h3><div class="chips">${chips(recent)}</div>` : ''}
      <h3>Try</h3><div class="chips">${chips(['Lime', 'van insurance', 'fuel', 'Trading 212', E.monthLabel(E.monthOf(E.localToday())).replace(/^(\w{3})\w* /, (m) => m) , ...E.suggestions(S()).slice(0, 6)].filter((x, i, a) => a.indexOf(x) === i))}</div>
      <p class="muted small">Search records, suppliers, categories, notes, evidence file names, dates (e.g. “November 2026”) and amounts (e.g. “£62.40”). Reversed and archived items are included.</p>`;
  } else if (!res.length) body = empty('No matches. Try fewer words or clear the filters.');
  else body = `<p class="muted small">${res.length} result${res.length > 1 ? 's' : ''}</p><ul class="txns">${res.map((r) => `<li><button class="txn${r.archived ? ' void' : ''}" data-act="search-open" data-type="${esc(r.type)}" data-id="${esc(r.id)}">
      <span class="t-main"><b>${esc(r.title)}</b><small>${esc(r.sub || '')}</small><span class="badges"><span class="badge">${esc(r.type === 'record' ? E.KINDS[r.kind] : TYPE_LABEL[r.type])}</span><span class="badge grey">${esc(r.section)}</span>${r.archived ? '<span class="badge grey">Reversed / archived</span>' : ''}</span></span>
      <span class="t-side">${r.amount != null ? `<b>${money(r.amount)}</b>` : ''}${r.date ? `<small>${date(r.date)}</small>` : ''}</span></button></li>`).join('')}</ul>`;
  return pageHead('Search', '', '') + filters + body;
}

export function openSearchResult(type, id) {
  switch (type) {
    case 'record': case 'evidence': return app.openRecord(id);
    case 'account': { const a = C().accounts.find((x) => x.id === id); location.hash = a?.type === 'debt' ? '#/debts' : a && (a.type === 'savings' || a.type === 'investment') ? '#/savings' : a?.owner !== 'personal' ? (a.owner === C().atm.businessId ? '#/atm' : `#/biz/${a.owner}`) : '#/personal'; return null; }
    case 'budget_category': case 'budget_heading': location.hash = '#/settings/budget'; return null;
    case 'business': location.hash = id === C().atm.businessId ? '#/atm' : `#/biz/${id}`; return null;
    case 'expense_category': location.hash = '#/settings/businesses'; return null;
    case 'income_source': case 'spending_category': location.hash = type === 'income_source' ? '#/settings/income' : '#/settings/personalcats'; return null;
    case 'tax_year': app.ui.ty = id; location.hash = '#/tax'; return null;
    case 'snapshot': return app.openSnapshot(id);
    case 'report': app.ui.reportsTab = 'reports'; location.hash = '#/reports'; return null;
    default: return null;
  }
}
