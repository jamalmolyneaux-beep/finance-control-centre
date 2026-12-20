// Evidence: an in-app viewer (images and PDFs), sharing/saving, and the "save to Photos" offer.
// iPhone does not let web apps write to Photos directly; the system Share menu ("Save Image") is the only route.
import { C, store } from './core.js';
import { esc, openSheet, closeSheet, toast, download } from './ui.js';

// PDF.js ships with the app (vendor/), so PDFs open offline too. Loaded only when a PDF is first opened.
const PDFJS = new URL('../../vendor/pdfjs/pdf.min.js', import.meta.url).href;
const PDFJS_WORKER = new URL('../../vendor/pdfjs/pdf.worker.min.js', import.meta.url).href;

const asFile = (blob, name, type) => (blob instanceof File ? blob : new File([blob], name || 'evidence', { type: type || blob.type || 'application/octet-stream' }));

export function canShareFiles(files) {
  try { return !!(navigator.share && navigator.canShare && navigator.canShare({ files })); } catch { return false; }
}

// Opens the iPhone Share menu (Save Image / Save to Files / AirDrop…). Must run from a tap.
export async function shareFiles(files, title = 'Receipt') {
  if (canShareFiles(files)) {
    try { await navigator.share({ files, title }); return 'shared'; } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
  }
  for (const f of files) download(f.name, f);
  return 'downloaded';
}

// Offer to keep a copy of newly added photos in the camera roll.
export function offerSaveToPhotos(files) {
  const imgs = [...(files || [])].filter((f) => f && f.type && f.type.startsWith('image/'));
  if (!imgs.length || C().evidence?.offerSaveToPhotos === false) return;
  const n = imgs.length;
  const el = openSheet(`<p class="lead">Save ${n > 1 ? `these ${n} photos` : 'this photo'} to your iPhone's Photos as well?</p>
    <p class="muted">It's already saved in the app. Tap <b>Save to Photos</b>, then choose <b>${n > 1 ? `Save ${n} Images` : 'Save Image'}</b> in the menu that opens.</p>
    <div class="row-btns wrap"><button class="btn" data-no>Not now</button><button class="btn primary" data-yes>Save to Photos</button></div>
    <p class="muted small">Don't want this question? Turn it off in Settings → Your data → Receipt photos.</p>`, { title: 'Keep a copy in Photos' });
  el.querySelector('[data-no]').onclick = () => closeSheet(el);
  el.querySelector('[data-yes]').onclick = async () => {
    const r = await shareFiles(imgs, 'Receipt');
    closeSheet(el);
    if (r === 'downloaded') toast('Your browser can’t open the Share menu here, so the photo was downloaded instead');
  };
}

let pdfjs = null;
async function loadPdfJs() {
  if (pdfjs) return pdfjs;
  await new Promise((res, rej) => { const s = document.createElement('script'); s.src = PDFJS; s.onload = res; s.onerror = () => rej(new Error('offline')); document.head.appendChild(s); });
  const lib = window.pdfjsLib;
  lib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
  pdfjs = lib;
  return lib;
}

async function renderPdf(blob, box) {
  box.innerHTML = '<p class="viewer-msg">Opening PDF…</p>';
  try {
    const lib = await loadPdfJs();
    const pdf = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
    box.innerHTML = '';
    const width = Math.min(box.clientWidth || window.innerWidth, 900);
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const vp1 = page.getViewport({ scale: 1 });
      const scale = (width / vp1.width) * Math.min(2, window.devicePixelRatio || 1);
      const vp = page.getViewport({ scale });
      const c = document.createElement('canvas');
      c.width = vp.width; c.height = vp.height; c.style.width = '100%'; c.className = 'pdf-page'; c.setAttribute('aria-label', `Page ${i} of ${pdf.numPages}`);
      box.appendChild(c);
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    }
    return true;
  } catch (e) {
    box.innerHTML = `<p class="viewer-msg">This PDF can't be shown here. Tap <b>Share / Save</b> to open it in another app.</p>`;
    return false;
  }
}

// Full-screen viewer for a record's attachments. Tap the image to zoom; arrows for more than one.
export function openViewer(attachments, start = 0) {
  let i = start, url = null, zoom = false, current = null;
  const wrap = document.createElement('div');
  wrap.className = 'viewer';
  wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-label', 'Evidence viewer');
  wrap.innerHTML = `<header class="viewer-h"><button class="icon-btn" data-x aria-label="Close">✕</button><span class="viewer-t"></span>
    <button class="btn sm" data-share>Share / Save</button></header><div class="viewer-b"></div>
    <footer class="viewer-f" ${attachments.length > 1 ? '' : 'hidden'}><button class="btn sm" data-prev>‹ Previous</button><span class="viewer-n"></span><button class="btn sm" data-next>Next ›</button></footer>`;
  document.body.appendChild(wrap);
  document.body.classList.add('noscroll');
  const body = wrap.querySelector('.viewer-b');
  const close = () => { if (url) URL.revokeObjectURL(url); wrap.remove(); if (!document.querySelector('.sheet-wrap')) document.body.classList.remove('noscroll'); document.removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); };
  document.addEventListener('keydown', key);
  const show = async () => {
    const a = attachments[i];
    wrap.querySelector('.viewer-t').textContent = a.name;
    wrap.querySelector('.viewer-n').textContent = `${i + 1} of ${attachments.length}`;
    if (url) { URL.revokeObjectURL(url); url = null; }
    zoom = false; body.classList.remove('zoom');
    body.innerHTML = '<p class="viewer-msg">Loading…</p>';
    const f = await store.getFile(a.id);
    if (!f) { current = null; body.innerHTML = '<p class="viewer-msg">This file is missing from this device. It may be in a backup.</p>'; return; }
    current = asFile(f.blob, a.name, f.type);
    if (f.type.startsWith('image/')) {
      url = URL.createObjectURL(f.blob);
      body.innerHTML = `<img src="${url}" alt="${esc(a.name)}" data-zoom>`;
    } else if (f.type === 'application/pdf' || /\.pdf$/i.test(a.name)) {
      await renderPdf(f.blob, body);
    } else body.innerHTML = '<p class="viewer-msg">This type of file can’t be previewed. Tap <b>Share / Save</b> to open it.</p>';
  };
  const go = (d) => { if (attachments.length < 2) return; i = (i + d + attachments.length) % attachments.length; show(); };
  wrap.addEventListener('click', async (e) => {
    if (e.target.closest('[data-x]')) close();
    else if (e.target.closest('[data-prev]')) go(-1);
    else if (e.target.closest('[data-next]')) go(1);
    else if (e.target.closest('[data-share]')) { if (current) { const r = await shareFiles([current], current.name); if (r === 'downloaded') toast('Downloaded'); } }
    else if (e.target.closest('[data-zoom]')) { zoom = !zoom; body.classList.toggle('zoom', zoom); }
  });
  show();
  return { close };
}
