// Money, date and id utilities. All money is held as integer pence.

export function parseMoney(input) {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    return Math.round(input * 100);
  }
  const s = String(input).trim().replace(/[£,\s]/g, '').replace(/^\u2212/, '-');
  if (s === '' || !/^-?\d+(\.\d{0,2})?$/.test(s)) return null;
  const neg = s.startsWith('-');
  const [w, f = ''] = s.replace('-', '').split('.');
  const p = parseInt(w, 10) * 100 + parseInt((f + '00').slice(0, 2), 10);
  return neg ? -p : p;
}

export function fmtMoney(p, { sign = false, whole = false } = {}) {
  if (p === null || p === undefined || Number.isNaN(p)) return '—';
  const neg = p < 0;
  const a = Math.abs(Math.round(p));
  const pounds = Math.floor(a / 100);
  const pence = a % 100;
  const body = '£' + String(pounds).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (whole ? '' : '.' + String(pence).padStart(2, '0'));
  if (neg) return '−' + body;
  return (sign && p > 0 ? '+' : '') + body;
}

export const toPounds = (p) => (p / 100).toFixed(2);

// Percentage of an amount, rounded to the nearest penny.
export const pctOf = (amount, pct) => Math.round((amount * pct) / 100);

export function uid(prefix = 'r') {
  const rnd = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${rnd}`;
}

export const sum = (arr, f = (x) => x) => arr.reduce((a, x) => a + (f(x) || 0), 0);

// ---- dates (ISO yyyy-mm-dd strings; compare lexically) ----
export const isDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d + 'T00:00:00Z'));
export const monthOf = (d) => d.slice(0, 7);

export function localToday(now = new Date()) {
  const y = now.getFullYear(), m = String(now.getMonth() + 1).padStart(2, '0'), d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addMonths(month, n) {
  let [y, m] = month.split('-').map(Number);
  m += n;
  y += Math.floor((m - 1) / 12);
  m = ((m - 1) % 12 + 12) % 12 + 1;
  return `${y}-${String(m).padStart(2, '0')}`;
}

export function monthStart(month) { return month + '-01'; }
export function monthEnd(month) {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(last).padStart(2, '0')}`;
}
export function monthsBetween(a, b) { // inclusive list a..b
  const out = [];
  for (let m = a; m <= b; m = addMonths(m, 1)) out.push(m);
  return out;
}
export function addDays(d, n) {
  const t = new Date(d + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
export function daysBetween(a, b) { // b - a in days
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
export const MONTH_NAMES = MONTHS;
export function monthLabel(month) {
  const [y, m] = month.split('-').map(Number);
  const n = MONTHS[m - 1];
  return n[0].toUpperCase() + n.slice(1, 3) + ' ' + y;
}
export function fmtDate(d) {
  if (!d) return '';
  const [y, m, day] = d.split('-').map(Number);
  return `${day} ${MONTHS[m - 1][0].toUpperCase()}${MONTHS[m - 1].slice(1, 3)} ${y}`;
}

// Calendar quarters: '2026-Q4'
export function quarterOf(d) { const m = +d.slice(5, 7); return `${d.slice(0, 4)}-Q${Math.ceil(m / 3)}`; }
export function quarterRange(q) {
  const y = q.slice(0, 4), n = +q.slice(-1);
  const sm = String((n - 1) * 3 + 1).padStart(2, '0');
  return [`${y}-${sm}-01`, monthEnd(`${y}-${String(n * 3).padStart(2, '0')}`)];
}
export function prevQuarter(q) {
  let y = +q.slice(0, 4), n = +q.slice(-1) - 1;
  if (n === 0) { n = 4; y -= 1; }
  return `${y}-Q${n}`;
}

// UK tax year: 6 April to 5 April. Label '2026/27'.
export function taxYearOf(d) {
  const y = +d.slice(0, 4);
  const start = d.slice(5) >= '04-06' ? y : y - 1;
  return `${start}/${String(start + 1).slice(2)}`;
}
export function taxYearRange(ty) {
  const s = +ty.slice(0, 4);
  return [`${s}-04-06`, `${s + 1}-04-05`];
}
export function prevTaxYear(ty) { const s = +ty.slice(0, 4) - 1; return `${s}/${String(s + 1).slice(2)}`; }
export function nextTaxYear(ty) { const s = +ty.slice(0, 4) + 1; return `${s}/${String(s + 1).slice(2)}`; }

export const clone = (o) => JSON.parse(JSON.stringify(o));
