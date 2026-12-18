import { app, E, today } from '../core.js';
import { esc } from '../ui.js';

export const ui = (app.ui ||= { month: E.monthOf(E.localToday()), ty: null, overview: 'independent', period: 'month', incomeTab: 'all', bizPeriod: 'month', bizexpFilter: 'all', personalTab: 'accounts' });

export function monthPicker(month, key = 'month') {
  return `<div class="picker" role="group" aria-label="Month"><button class="icon-btn" data-act="shift-month" data-key="${key}" data-n="-1" aria-label="Previous month">‹</button>
    <input type="month" value="${esc(month)}" data-act-change="set-month" data-key="${key}" aria-label="Choose month"><button class="icon-btn" data-act="shift-month" data-key="${key}" data-n="1" aria-label="Next month">›</button></div>`;
}

export function tyPicker(ty, years) {
  return `<select class="inline-select" data-act-change="set-ty" aria-label="Tax year">${years.map((y) => `<option${y === ty ? ' selected' : ''}>${esc(y)}</option>`).join('')}</select>`;
}

export function seg(name, value, options) {
  return `<div class="seg" role="tablist">${options.map(([v, l]) => `<button role="tab" aria-selected="${v === value}" data-act="seg" data-name="${esc(name)}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;
}

export const card = (title, body, { act = '', cls = '', sub = '' } = {}) => `<section class="card ${cls}"><header><h2>${esc(title)}</h2>${sub ? `<span class="muted small">${sub}</span>` : ''}${act}</header>${body}</section>`;

export function periodRange(kind, month = ui.month) {
  const t = today();
  if (kind === 'ty') { const ty = ui.ty || E.taxYearOf(t); const [s, e] = E.taxYearRange(ty); return [s, e < t ? e : t, `Tax year ${ty} to date`]; }
  if (kind === 'week') { const s = E.addDays(t, -6); return [s, t, 'Last 7 days']; }
  const e = E.monthEnd(month);
  return [month + '-01', e < t ? e : t, E.monthLabel(month)];
}

export const pageHead = (title, right = '', sub = '') => `<div class="page-h"><div><h1>${esc(title)}</h1>${sub ? `<p class="muted">${sub}</p>` : ''}</div><div class="page-h-r">${right}</div></div>`;
export const addBtn = (type, labelTxt, preset = null) => `<button class="btn sm primary" data-act="new" data-type="${esc(type)}"${preset ? ` data-preset='${esc(JSON.stringify(preset))}'` : ''}>+ ${esc(labelTxt)}</button>`;
export const forecastTag = '<em class="tag fc">Forecast</em>';
export const estTag = '<em class="tag fc">Estimate</em>';
