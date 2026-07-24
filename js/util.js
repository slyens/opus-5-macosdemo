/* ============================================================
   Utilities: DOM, events, formatting, SF-Symbol-style icons
   ============================================================ */

export const $  = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
    else if (k === 'html') n.innerHTML = v;
    else if (k === 'text') n.textContent = v;
    else if (k === 'dataset') Object.assign(n.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k in n && k !== 'list' && k !== 'type' && k !== 'size') { try { n[k] = v; } catch { n.setAttribute(k, v); } }
    else n.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    n.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return n;
}

export const frag = (...kids) => { const f = document.createDocumentFragment(); f.append(...kids.flat(Infinity).filter(Boolean)); return f; };
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const uid = (p = 'id') => `${p}-${Math.random().toString(36).slice(2, 9)}`;
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const raf = () => new Promise(r => requestAnimationFrame(r));

export function debounce(fn, ms = 150) {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
export function throttle(fn, ms = 16) {
  let last = 0, t;
  return (...a) => {
    const now = performance.now();
    if (now - last >= ms) { last = now; fn(...a); }
    else { clearTimeout(t); t = setTimeout(() => { last = performance.now(); fn(...a); }, ms - (now - last)); }
  };
}

/* ---------- formatting ---------- */
export const pad = (n, w = 2) => String(n).padStart(w, '0');
export const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
export const DAYS   = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

export function fmtTime(d = new Date(), sec = false) {
  let h = d.getHours(); const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${pad(d.getMinutes())}${sec ? ':' + pad(d.getSeconds()) : ''} ${ap}`;
}
export const fmtMenuDate = (d = new Date()) => `${DAYS[d.getDay()].slice(0,3)} ${MONTHS[d.getMonth()].slice(0,3)} ${d.getDate()}`;
export const fmtDate = (d = new Date()) => `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
export const isSameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function fmtRelative(ts) {
  const diff = Date.now() - ts, m = 60000, h = 3600000, day = 86400000;
  if (diff < m) return 'Just now';
  if (diff < h) return `${Math.floor(diff / m)}m ago`;
  const d = new Date(ts);
  if (isSameDay(d, new Date())) return fmtTime(d);
  if (diff < day * 2) return 'Yesterday';
  if (diff < day * 7) return DAYS[d.getDay()];
  return `${d.getMonth() + 1}/${d.getDate()}/${String(d.getFullYear()).slice(2)}`;
}
export function fmtBytes(b) {
  if (!b) return 'Zero bytes';
  const u = ['bytes','KB','MB','GB','TB'];
  const i = Math.floor(Math.log(b) / Math.log(1024));
  return `${(b / Math.pow(1024, i)).toFixed(i ? 1 : 0)} ${u[i]}`;
}
export const fmtDur = s => { s = Math.max(0, Math.floor(s)); const m = Math.floor(s / 60); return `${m}:${pad(s % 60)}`; };

/* ---------- misc ---------- */
export function ripple(host, ev) {
  const r = el('span', { class: 'ripple' });
  const b = host.getBoundingClientRect();
  r.style.left = `${(ev?.clientX ?? b.left + b.width / 2) - b.left - 20}px`;
  r.style.top  = `${(ev?.clientY ?? b.top + b.height / 2) - b.top - 20}px`;
  host.append(r); setTimeout(() => r.remove(), 560);
}
/** Track cursor across a glass element so the specular highlight follows it. */
export function trackGlass(node) {
  node.addEventListener('pointermove', e => {
    const b = node.getBoundingClientRect();
    node.style.setProperty('--mx', `${((e.clientX - b.left) / b.width) * 100}%`);
    node.style.setProperty('--my', `${((e.clientY - b.top) / b.height) * 100}%`);
  });
}
export const iconURL = name => `icons/${name}.png`;

/** Deterministic pseudo-random so generated content is stable across reloads. */
export function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
export const pick = (arr, rnd = Math.random) => arr[Math.floor(rnd() * arr.length)];

/* ============================================================
   Icons — SF Symbols-style, 16x16 viewBox unless noted
   ============================================================ */
const P = {
  search:    'M7.2 1.6a5.6 5.6 0 1 0 3.42 10.04l3.37 3.37a.85.85 0 0 0 1.2-1.2l-3.37-3.37A5.6 5.6 0 0 0 7.2 1.6Zm0 1.6a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z',
  folder:    'M1.6 4.3c0-1 .8-1.8 1.8-1.8h2.4c.5 0 .9.2 1.3.5l.9.9h4.6c1 0 1.8.8 1.8 1.8v6.1c0 1-.8 1.8-1.8 1.8H3.4c-1 0-1.8-.8-1.8-1.8V4.3Z',
  doc:       'M3.4 1.8h5l4.2 4.2v8.2c0 .6-.5 1-1 1H3.4c-.6 0-1-.4-1-1V2.8c0-.5.4-1 1-1Zm4.8 1.3V6h2.9L8.2 3.1Z',
  chevL:     'M10 3.2 5.4 8l4.6 4.8', chevR: 'M6 3.2 10.6 8 6 12.8',
  chevD:     'M3.4 6 8 10.6 12.6 6', chevU: 'M3.4 10.6 8 6l4.6 4.6',
  plus:      'M8 3v10M3 8h10', minus: 'M3 8h10',
  x:         'M4 4l8 8M12 4l-8 8',
  check:     'M3.2 8.4 6.4 11.6 12.8 4.8',
  trash:     'M6.2 1.8h3.6c.4 0 .7.3.7.7v.7h2.6a.7.7 0 1 1 0 1.4h-.5l-.6 8.2c-.05.7-.6 1.2-1.3 1.2H5.3c-.7 0-1.25-.5-1.3-1.2l-.6-8.2h-.5a.7.7 0 0 1 0-1.4h2.6v-.7c0-.4.3-.7.7-.7Z',
  star:      'M8 1.6l1.85 4.1 4.45.45-3.33 3 .95 4.38L8 11.3l-3.92 2.23.95-4.38-3.33-3 4.45-.45Z',
  heart:     'M8 14S1.5 10.2 1.5 5.9A3.6 3.6 0 0 1 8 3.8a3.6 3.6 0 0 1 6.5 2.1C14.5 10.2 8 14 8 14Z',
  gear:      'M8 5.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8Zm6.1 2.4c0 .4 0 .8-.1 1.1l1.5 1.2-1.5 2.6-1.8-.7c-.6.5-1.2.8-1.9 1L9.9 15H6.1l-.4-1.8c-.7-.2-1.3-.5-1.9-1l-1.8.7L.5 9.1 2 8c0-.4 0-.7 0-1.1L.5 5.7l1.5-2.6 1.8.7c.6-.5 1.2-.8 1.9-1L6.1.9h3.8l.4 1.9c.7.2 1.3.5 1.9 1l1.8-.7L15.5 5.7 14 6.9c.1.3.1.7.1 1.1Z',
  wifi:      'M8 12.8a1.15 1.15 0 1 0 0-2.3 1.15 1.15 0 0 0 0 2.3ZM4.9 9.2a4.6 4.6 0 0 1 6.2 0M2.4 6.4a8.2 8.2 0 0 1 11.2 0',
  bt:        'M8 1.4v13.2l3.6-3.4L8 8l3.6-3.2L8 1.4Zm0 0L4.4 4.8 8 8l-3.6 3.2L8 14.6',
  volume:    'M8.2 2.4 4.6 5.4H2.2v5.2h2.4l3.6 3V2.4Zm2.8 3a4.2 4.2 0 0 1 0 5.2m2-7.2a7 7 0 0 1 0 9.2',
  volMute:   'M8.2 2.4 4.6 5.4H2.2v5.2h2.4l3.6 3V2.4ZM11 6l3.4 4M14.4 6 11 10',
  play:      'M4.4 2.6 13 8l-8.6 5.4V2.6Z',
  pause:     'M4.6 2.6h2.6v10.8H4.6zM8.8 2.6h2.6v10.8H8.8z',
  next:      'M3.4 2.8 10 8l-6.6 5.2V2.8ZM11.4 2.6h1.8v10.8h-1.8z',
  prev:      'M12.6 2.8 6 8l6.6 5.2V2.8ZM2.8 2.6h1.8v10.8H2.8z',
  moon:      'M13.4 9.9A5.8 5.8 0 0 1 6.1 2.6a6.2 6.2 0 1 0 7.3 7.3Z',
  sun:       'M8 4.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8ZM8 .8v1.9M8 13.3v1.9M.8 8h1.9M13.3 8h1.9M2.9 2.9l1.35 1.35M11.75 11.75 13.1 13.1M13.1 2.9l-1.35 1.35M4.25 11.75 2.9 13.1',
  bell:      'M8 1.6a4.2 4.2 0 0 0-4.2 4.2c0 3.4-1.4 4.5-1.4 4.5h11.2s-1.4-1.1-1.4-4.5A4.2 4.2 0 0 0 8 1.6ZM6.6 13a1.6 1.6 0 0 0 2.8 0',
  grid:      'M2.4 2.4h4.4v4.4H2.4zM9.2 2.4h4.4v4.4H9.2zM2.4 9.2h4.4v4.4H2.4zM9.2 9.2h4.4v4.4H9.2z',
  list:      'M5.4 3.6h9M5.4 8h9M5.4 12.4h9M2 3.6h.9M2 8h.9M2 12.4h.9',
  columns:   'M2 2.6h3.4v10.8H2zM6.3 2.6h3.4v10.8H6.3zM10.6 2.6H14v10.8h-3.4z',
  gallery:   'M2 3h12v8H2zM3.6 12.6h1.6M6.8 12.6h1.6M10 12.6h1.6',
  sidebarIco:'M2 3.4h12v9.2H2zM6 3.4v9.2',
  share:     'M8 1.8 5 4.8m3-3 3 3M8 1.8v8.6M3.4 8v5.2c0 .5.4 1 1 1h7.2c.6 0 1-.5 1-1V8',
  tag:       'M2.4 7.6V2.8c0-.3.2-.5.5-.5h4.8L14 9l-6.6 6.6L2.4 7.6Z',
  lock:      'M4.6 6.8V5a3.4 3.4 0 0 1 6.8 0v1.8M3.6 6.8h8.8v6.4H3.6z',
  globe:     'M8 1.4a6.6 6.6 0 1 0 0 13.2A6.6 6.6 0 0 0 8 1.4Zm0 0c-1.9 1.6-2.8 4-2.8 6.6s.9 5 2.8 6.6c1.9-1.6 2.8-4 2.8-6.6S9.9 3 8 1.4ZM1.7 8h12.6',
  reload:    'M13.2 8a5.2 5.2 0 1 1-1.5-3.7m.3-2.5v3.2H8.8',
  shield:    'M8 1.4 2.6 3.6v4.2c0 3.3 2.3 6 5.4 6.8 3.1-.8 5.4-3.5 5.4-6.8V3.6L8 1.4Z',
  person:    'M8 8a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 8 8Zm0 1.4c-3 0-5.4 1.6-5.4 3.6v1.4h10.8v-1.4c0-2-2.4-3.6-5.4-3.6Z',
  clock:     'M8 1.6a6.4 6.4 0 1 0 0 12.8A6.4 6.4 0 0 0 8 1.6ZM8 4.2V8l2.8 1.8',
  calendar:  'M2.6 4.4h10.8v9.2H2.6zM2.6 7h10.8M5.4 2.4v2.6M10.6 2.4v2.6',
  mail:      'M1.8 4.4h12.4v7.2H1.8zM1.8 4.8 8 9l6.2-4.2',
  msg:       'M8 2C4.4 2 1.6 4.4 1.6 7.4c0 1.7.9 3.2 2.3 4.2-.1.9-.6 1.9-1.3 2.5 1.3-.1 2.6-.6 3.5-1.3.6.15 1.25.2 1.9.2 3.6 0 6.4-2.4 6.4-5.6S11.6 2 8 2Z',
  photo:     'M2 3.4h12v9.2H2zM5 7.2a1.1 1.1 0 1 0 0-2.2 1.1 1.1 0 0 0 0 2.2ZM2 10.6l3.4-3 3 2.6 2.6-2.2L14 10.6',
  music:     'M12.6 2.2 5.8 3.8v7a2 2 0 1 0 1.4 1.9V5.6l4-1v4.6a2 2 0 1 0 1.4 1.9V2.2Z',
  terminal:  'M2 3h12v10H2zM4.4 6.2 6.6 8l-2.2 1.8M8.2 10.4h3.4',
  info:      'M8 1.6a6.4 6.4 0 1 0 0 12.8A6.4 6.4 0 0 0 8 1.6ZM8 7v4.2M8 4.6h.01',
  arrowUp:   'M8 13V3M3.8 7.2 8 3l4.2 4.2',
  arrowDown: 'M8 3v10M3.8 8.8 8 13l4.2-4.2',
  eject:     'M8 2.6 13 9H3l5-6.4ZM3 11.6h10',
  airdrop:   'M8 14a6 6 0 1 0 0-12 6 6 0 0 0 0 12Zm-2.6-3.6a3.6 3.6 0 0 1 5.2 0M6.9 8.2a1.6 1.6 0 0 1 2.2 0',
  focus:     'M8 1.6a6.4 6.4 0 1 0 0 12.8A6.4 6.4 0 0 0 8 1.6Zm0 3.2a3.2 3.2 0 1 1 0 6.4 3.2 3.2 0 0 1 0-6.4Z',
  screen:    'M2 3h12v8H2zM6 13.4h4M8 11v2.4',
  keyboard:  'M1.6 4.4h12.8v7.2H1.6zM4 6.6h.01M6.4 6.6h.01M8.8 6.6h.01M11.2 6.6h.01M4.6 9.2h6.8',
  bulb:      'M8 1.8a4.2 4.2 0 0 0-2.4 7.6c.5.4.8 1 .8 1.6h3.2c0-.6.3-1.2.8-1.6A4.2 4.2 0 0 0 8 1.8ZM6.6 13h2.8M7 14.4h2',
  cast:      'M2 4.4c0-.6.4-1 1-1h10c.6 0 1 .4 1 1v6c0 .6-.4 1-1 1H9M2 9.6a3.4 3.4 0 0 1 3.4 3.4M2 12.2a.8.8 0 0 1 .8.8',
  refresh:   'M2.8 8a5.2 5.2 0 0 1 8.9-3.7M13.2 8a5.2 5.2 0 0 1-8.9 3.7M11.7 1.6v2.7H9M4.3 14.4v-2.7H7',
  bolt:      'M9.2 1.4 3.6 9h3.6l-.4 5.6L12.4 7H8.8l.4-5.6Z',
  window:    'M2 3.4h12v9.2H2zM2 6h12',
  pencil:    'M11.2 1.9 14.1 4.8 5.4 13.5l-3.6.7.7-3.6 8.7-8.7Z',
  copy:      'M5.4 5.4h7.2v7.2H5.4zM3.4 10.6V3.4h7.2',
  scissors:  'M4.4 2.6 11.6 12M11.6 2.6 4.4 12M3.6 13.4a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2ZM12.4 13.4a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2Z',
  shuffle:   'M2 4h2.6L12 12h2M2 12h2.6l2-2.2M9.4 5.4 12 4h2M12.6 1.8 14.4 4l-1.8 2.2M12.6 9.8l1.8 2.2-1.8 2.2',
  repeat:    'M4 3.4h8a2 2 0 0 1 2 2v1.2M12 12.6H4a2 2 0 0 1-2-2V9.4M5.4 1.6 3.6 3.4l1.8 1.8M10.6 14.4l1.8-1.8-1.8-1.8',
  send:      'M14.4 1.6 1.6 6.4l5 2.2 2.2 5 5.6-12Z',
  compose:   'M11.6 1.8 14.2 4.4 6 12.6l-3.2.6.6-3.2 8.2-8.2ZM2 14.4h12',
  map:       'M5.6 2.4 2 3.8v9.8l3.6-1.4 4.8 1.4L14 12.2V2.4l-3.6 1.4-4.8-1.4ZM5.6 2.4v9.8M10.4 3.8v9.8',
  cloud:     'M4.4 12.4a3 3 0 0 1-.3-6 4.2 4.2 0 0 1 8-.4 2.8 2.8 0 0 1-.5 6.4H4.4Z',
  chart:     'M2 13.4V8m4 5.4V4m4 9.4V6.4m4 7V2.6',
  book:      'M8 3.6C6.6 2.4 4.4 2 2 2.4v10c2.4-.4 4.6 0 6 1.2 1.4-1.2 3.6-1.6 6-1.2v-10c-2.4-.4-4.6 0-6 1.2ZM8 3.6v10',
  cart:      'M1.8 2.4h1.8l2 8.2h7l1.6-6H4.2M6.6 13.8a.9.9 0 1 0 0-1.8.9.9 0 0 0 0 1.8ZM12 13.8a.9.9 0 1 0 0-1.8.9.9 0 0 0 0 1.8Z',
  circle:    'M8 1.8a6.2 6.2 0 1 0 0 12.4A6.2 6.2 0 0 0 8 1.8Z',
  mic:       'M8 1.6a2.2 2.2 0 0 0-2.2 2.2v4.4a2.2 2.2 0 0 0 4.4 0V3.8A2.2 2.2 0 0 0 8 1.6ZM3.6 7.4v.8a4.4 4.4 0 0 0 8.8 0v-.8M8 12.6v1.8',
  home:      'M2 7.4 8 2.2l6 5.2v6.2a.8.8 0 0 1-.8.8H2.8a.8.8 0 0 1-.8-.8V7.4Z',
  down:      'M8 2v9M4.4 7.6 8 11.2l3.6-3.6M2.6 13.4h10.8',
  hand:      'M5 8V3.4a1.2 1.2 0 0 1 2.4 0V7m0-.6V2.6a1.2 1.2 0 1 1 2.4 0V7m0-.4V3.6a1.2 1.2 0 1 1 2.4 0V9c0 2.8-1.8 5-4.4 5S3.4 12 3.4 9.6L2.6 7a1.1 1.1 0 0 1 1.9-1.1L5 7',
  brush:     'M2.4 13.6c1.6 0 2.6-1 2.6-2.4 0-1-.7-1.8-1.7-1.8-.9 0-1.5.6-1.5 1.4 0 .6.3.9.3 1.3 0 .8-.5 1.5-1.7 1.5h2ZM6.2 9.6 13 2.8l.9.9-6.8 6.8-1.9-.9Z',
  quote:     'M4.4 4.4h3.2v3.2c0 2-1.2 3.4-3.2 4v-1.6c1-.4 1.6-1.2 1.6-2.4H4.4V4.4Zm5.6 0h3.2v3.2c0 2-1.2 3.4-3.2 4v-1.6c1-.4 1.6-1.2 1.6-2.4H10V4.4Z',
};

export function icon(name, size = 16, fill = false) {
  const d = P[name];
  if (!d) return el('span');
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', size); svg.setAttribute('height', size);
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', d);
  const solid = fill || ['folder','doc','trash','star','heart','play','pause','next','prev','moon','tag','circle','music','bolt','send','cloud','eject','home','quote','msg'].includes(name);
  if (solid) { p.setAttribute('fill', 'currentColor'); }
  else {
    p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '1.5'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round');
  }
  svg.append(p);
  return svg;
}
export const hasIcon = n => !!P[n];
