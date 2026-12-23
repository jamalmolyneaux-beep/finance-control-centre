// Small DOM helpers: escaping, form fields, sheets, dialogs, charts.
import { fmtMoney, parseMoney, fmtDate } from '../engine/index.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = (p, o) => esc(fmtMoney(p, o));
export const date = (d) => esc(fmtDate(d));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const signCls = (p) => (p > 0 ? 'pos' : p < 0 ? 'neg' : '');
export const toPoundsStr = (p) => (p === null || p === undefined ? '' : (p / 100).toFixed(2));

// ---------- fields ----------
let fid = 0;
const nid = () => `f${++fid}`;
export function field(f, value) {
  const id = nid();
  const req = f.required ? ' required' : '';
  const hint = f.hint ? `<small class="hint">${esc(f.hint)}</small>` : '';
  const lab = `<label for="${id}">${esc(f.label)}${f.required ? '' : f.optionalLabel === false ? '' : ' <span class="opt">optional</span>'}</label>`;
  const attrs = `id="${id}" name="${esc(f.name)}" data-type="${f.type || 'text'}"${f.readonly ? ' readonly' : ''}`;
  switch (f.type) {
    case 'money':
      return `<div class="fld">${lab}<div class="money-in"><span>£</span><input ${attrs} inputmode="decimal" autocomplete="off" placeholder="${esc(f.placeholder || '0.00')}" value="${esc(toPoundsStr(value))}"${req}></div>${hint}</div>`;
    case 'date':
      return `<div class="fld">${lab}<input ${attrs} type="date" value="${esc(value || '')}"${req}>${hint}</div>`;
    case 'month':
      return `<div class="fld">${lab}<input ${attrs} type="month" value="${esc(value || '')}"${req}>${hint}</div>`;
    case 'number': case 'pct':
      return `<div class="fld">${lab}<input ${attrs} type="number" step="${f.step || 'any'}" inputmode="decimal" value="${esc(value ?? '')}"${req}>${hint}</div>`;
    case 'select':
      return `<div class="fld">${lab}<select ${attrs}${req}>${(f.options || []).map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(value ?? '') ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>${hint}</div>`;
    case 'textarea':
      return `<div class="fld">${lab}<textarea ${attrs} rows="2">${esc(value || '')}</textarea>${hint}</div>`;
    case 'checkbox':
      return `<div class="fld chk"><label><input ${attrs} type="checkbox"${value ? ' checked' : ''}> ${esc(f.label)}</label>${hint}</div>`;
    default:
      return `<div class="fld">${lab}<input ${attrs} type="text" value="${esc(value ?? '')}"${f.list ? ` list="${esc(f.list)}"` : ''}${req}>${hint}</div>`;
  }
}

export function readForm(form) {
  const out = {}; const errors = [];
  for (const el of form.querySelectorAll('[name]')) {
    const t = el.dataset.type;
    let v;
    if (t === 'money') {
      if (el.value.trim() === '') v = null;
      else { v = parseMoney(el.value); if (v === null) errors.push(`${el.closest('.fld')?.querySelector('label')?.firstChild?.textContent?.trim() || el.name}: enter an amount like 12.50`); }
    } else if (t === 'number' || t === 'pct') v = el.value === '' ? null : Number(el.value);
    else if (t === 'checkbox') v = el.checked;
    else v = el.value.trim() === '' ? null : el.value.trim();
    out[el.name] = v;
  }
  return { values: out, errors };
}

// ---------- sheets (bottom modals) ----------
const stack = [];
export function openSheet(html, { title = '', wide = false, onClose } = {}) {
  const el = document.createElement('div');
  el.className = 'sheet-wrap';
  el.innerHTML = `<div class="sheet${wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <header class="sheet-h"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Close">✕</button></header>
    <div class="sheet-b">${html}</div></div>`;
  document.body.appendChild(el);
  document.body.classList.add('noscroll');
  const close = () => closeSheet(el);
  el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-close]')) close(); });
  stack.push({ el, onClose });
  requestAnimationFrame(() => { el.classList.add('open'); el.querySelector('input:not([type=hidden]),select,textarea,button:not([data-close])')?.focus({ preventScroll: true }); });
  return el;
}
export function closeSheet(el = stack.at(-1)?.el) {
  const i = stack.findIndex((s) => s.el === el);
  if (i < 0) return;
  const [s] = stack.splice(i, 1);
  s.el.remove();
  if (!stack.length) document.body.classList.remove('noscroll');
  s.onClose?.();
}
export const closeAllSheets = () => { while (stack.length) closeSheet(); };
export const sheetOpen = () => stack.length > 0;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && stack.length) closeSheet(); });

export function confirmDialog(message, { ok = 'Confirm', danger = false, detail = '' } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const el = openSheet(`<p class="lead">${esc(message)}</p>${detail ? `<p class="muted">${esc(detail)}</p>` : ''}
      <div class="row-btns"><button class="btn" data-no>Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-yes>${esc(ok)}</button></div>`,
    { title: danger ? 'Please confirm' : 'Confirm', onClose: () => { if (!done) resolve(false); } });
    el.querySelector('[data-yes]').onclick = () => { done = true; closeSheet(el); resolve(true); };
    el.querySelector('[data-no]').onclick = () => { done = true; closeSheet(el); resolve(false); };
  });
}

export function promptDialog(message, { label = '', value = '', ok = 'Save' } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const el = openSheet(`<form>${field({ name: 'v', label, required: true }, value)}<div class="row-btns"><button type="button" class="btn" data-no>Cancel</button><button class="btn primary">${esc(ok)}</button></div></form>`, { title: message, onClose: () => { if (!done) resolve(null); } });
    el.querySelector('form').onsubmit = (e) => { e.preventDefault(); done = true; const v = el.querySelector('[name=v]').value.trim(); closeSheet(el); resolve(v || null); };
    el.querySelector('[data-no]').onclick = () => { done = true; closeSheet(el); resolve(null); };
  });
}

let toastTimer;
export function toast(msg, kind = '') {
  let el = $('#toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = msg; el.className = 'show ' + kind;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (el.className = ''), msg.length > 80 ? 8000 : 3200);
}

// ---------- visual pieces ----------
export function progress(value, max, { cls = '', over = false } = {}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return `<div class="bar ${cls}${over ? ' over' : ''}" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct.toFixed(1)}%"></i></div>`;
}
export const stat = (label, value, { cls = '', sub = '', tag = '' } = {}) => `<div class="stat ${cls}"><span class="lbl">${esc(label)}${tag ? ` <em class="tag">${esc(tag)}</em>` : ''}</span><b>${value}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
export const verdictBadge = (v) => ({ improved: '<span class="vd up">▲ Better</span>', deteriorated: '<span class="vd down">▼ Worse</span>', no_change: '<span class="vd flat">● No material change</span>', changed: '<span class="vd flat">◆ Changed</span>' }[v] || '');
export const empty = (msg, action = '') => `<div class="empty"><p>${esc(msg)}</p>${action}</div>`;

// Bar chart of {label, values:[{v, cls}]} groups, drawn as HTML so it never overflows.
export function barChart(rows, { fmt = (v) => fmtMoney(v, { whole: true }), legend = [] } = {}) {
  if (!rows.length) return empty('No data in this period yet.');
  const max = Math.max(1, ...rows.flatMap((r) => r.values.map((x) => Math.abs(x.v))));
  return `${legend.length ? `<div class="legend">${legend.map(([c, l]) => `<span><i class="${c}"></i>${esc(l)}</span>`).join('')}</div>` : ''}
  <div class="bchart">${rows.map((r) => `<div class="brow"><span class="bl">${esc(r.label)}</span><div class="bvals">${r.values.map((x) => `<div class="bv"><i class="${x.cls}${x.v < 0 ? ' negv' : ''}" style="width:${((Math.abs(x.v) / max) * 100).toFixed(1)}%"></i><span>${esc(fmt(x.v))}</span></div>`).join('')}</div></div>`).join('')}</div>`;
}

// Simple multi-line SVG chart with a viewBox that scales to its container.
export function lineChart(labels, series, { height = 180 } = {}) {
  if (labels.length < 2) return empty('Not enough history yet to draw a timeline.');
  const W = 640, H = height, pad = { l: 8, r: 8, t: 10, b: 22 };
  const all = series.flatMap((s) => s.values);
  const min = Math.min(0, ...all), max = Math.max(1, ...all);
  const x = (i) => pad.l + (i * (W - pad.l - pad.r)) / (labels.length - 1);
  const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - (v - min) / (max - min || 1));
  const step = Math.ceil(labels.length / 6);
  return `<div class="legend">${series.map((s) => `<span><i class="${s.cls}"></i>${esc(s.label)}</span>`).join('')}</div>
  <svg class="lchart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Timeline chart">
    <line x1="${pad.l}" x2="${W - pad.r}" y1="${y(0)}" y2="${y(0)}" class="zero"/>
    ${series.map((s) => `<polyline class="ln ${s.cls}" points="${s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/>`).join('')}
  </svg><div class="xlabels">${labels.map((l, i) => `<span>${i % step === 0 || i === labels.length - 1 ? esc(l) : ''}</span>`).join('')}</div>`;
}

export function download(filename, content, type = 'text/plain') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
