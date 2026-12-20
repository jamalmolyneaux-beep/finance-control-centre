// Transactions: every record in one list, newest first, grouped by day.
import { S, C, E, today } from '../core.js';
import { esc, money, empty, download } from '../ui.js';
import { ui, monthPicker, seg, pageHead } from './common.js';
import { txnRow } from './record.js';

const st = () => { const s = (ui.tx ||= { type: 'all', accountId: '', q: '', reversed: false, limit: 150 }); s.period = ui.txPeriod || 'month'; return s; };

function range(p) {
  const t = today();
  if (p === 'month') return [ui.month + '-01', E.monthEnd(ui.month)];
  if (p === '30') return [E.addDays(t, -29), t];
  if (p === 'ty') return E.taxYearRange(E.taxYearOf(t));
  return [null, null];
}

const dayLabel = (d) => {
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(d + 'T00:00:00Z').getUTCDay()];
  const t = today();
  return d === t ? 'Today' : d === E.addDays(t, -1) ? 'Yesterday' : `${wd} ${E.fmtDate(d)}`;
};

export function currentList() {
  const f = st();
  const [from, to] = range(f.period);
  return E.filterTransactions(S(), { from, to, type: f.type, accountId: f.accountId, q: f.q, includeReversed: f.reversed });
}

export function transactions() {
  const f = st();
  const list = currentList();
  const tot = E.transactionTotals(list);
  const shown = list.slice(0, f.limit);
  let html = '', day = null;
  for (const t of shown) {
    const d = E.effDate(t) || t.date;
    if (d !== day) {
      if (day) html += '</ul>';
      const dayList = list.filter((x) => (E.effDate(x) || x.date) === d);
      const dt = E.transactionTotals(dayList);
      html += `<h3 class="day-h"><span>${esc(dayLabel(d))}</span>${dt.moneyIn || dt.moneyOut ? `<span class="${dt.net >= 0 ? 'pos' : 'neg'}">${money(dt.net, { sign: true })}</span>` : ''}</h3><ul class="txns">`;
      day = d;
    }
    html += txnRow(t);
  }
  if (day) html += '</ul>';
  const accounts = C().accounts.filter((a) => !a.archived || S().txns.some((t) => [t.accountId, t.fromAccountId, t.toAccountId].includes(a.id)));
  return pageHead('Transactions', '<button class="btn primary" data-act="quick">+ Add</button>') +
    `<div class="tx-filters">
      <input type="search" class="tx-q" value="${esc(f.q)}" placeholder="Filter: name, category, amount…" aria-label="Filter transactions" data-act-input="tx-q">
      <div class="toolbar">${seg('txPeriod', f.period, [['month', 'Month'], ['30', '30 days'], ['ty', 'Tax year'], ['all', 'All']])}${f.period === 'month' ? monthPicker(ui.month) : ''}</div>
      <div class="chips scroll-x">${Object.entries(E.TX_TYPES).map(([k, l]) => `<button class="chip${f.type === k ? ' on' : ''}" data-act="tx-type" data-v="${k}" aria-pressed="${f.type === k}">${esc(l)}</button>`).join('')}</div>
      <div class="toolbar"><select class="inline-select" data-act-change="tx-account" aria-label="Account"><option value="">All accounts</option>${accounts.map((a) => `<option value="${esc(a.id)}"${a.id === f.accountId ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
      <label class="chk-inline"><input type="checkbox" data-act-change="tx-reversed"${f.reversed ? ' checked' : ''}> Show reversed</label></div>
    </div>
    <div class="tx-tot"><div><span>Money in</span><b class="pos">${money(tot.moneyIn)}</b></div><div><span>Money out</span><b class="neg">${money(tot.moneyOut)}</b></div><div><span>Net</span><b class="${tot.net >= 0 ? 'pos' : 'neg'}">${money(tot.net, { sign: true })}</b></div></div>
    <p class="muted small">${list.length} record${list.length === 1 ? '' : 's'}. Transfers between your own accounts, opening balances and budget moves are listed but aren't counted as money in or out. Tap any record to view, edit, reverse or delete it.</p>
    ${list.length ? html : empty('Nothing matches. Try another period or clear the filters.', '<button class="btn sm" data-act="tx-clear">Clear filters</button>')}
    ${list.length > f.limit ? `<div class="row-btns left"><button class="btn" data-act="tx-more">Show ${Math.min(150, list.length - f.limit)} more</button></div>` : ''}
    ${list.length ? '<div class="row-btns left"><button class="btn sm" data-act="tx-csv">Export this list (CSV)</button></div>' : ''}`;
}

export const txActions = {
  'tx-type': (b) => { st().type = b.dataset.v; st().limit = 150; },
  'tx-more': () => { st().limit += 150; },
  'tx-clear': () => { Object.assign(st(), { type: 'all', accountId: '', q: '', reversed: false, limit: 150 }); ui.txPeriod = 'all'; },
  'tx-csv': () => download(`transactions-${today()}.csv`, E.txnsCSV(S(), currentList()), 'text/csv'),
};

export function recentWidget() {
  const list = E.filterTransactions(S(), {}).slice(0, 6);
  return `<ul class="txns">${list.map(txnRow).join('')}</ul>`;
}
