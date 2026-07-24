/* ============================================================
   Window Manager
   drag · 8-way resize · snap/tile · minimize · zoom · fullscreen
   z-order · focus · per-app menus · Cmd-Tab
   ============================================================ */

import { $, el, uid, clamp, icon, iconURL, trackGlass } from './util.js';
import { state } from './state.js';

export const windows = new Map();   // id -> win
export const apps    = new Map();   // appId -> definition
let zTop = 100;
let focused = null;
const listeners = new Set();

export const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach(f => { try { f(); } catch (e) { console.error(e); } });

export const MENUBAR_H = 26;
const layer = () => $('#windows');
const bounds = () => ({
  top: MENUBAR_H,
  left: state.dockPos === 'left' ? 84 : 0,
  right: window.innerWidth - (state.dockPos === 'right' ? 84 : 0),
  bottom: window.innerHeight - (state.dockPos === 'bottom' && !state.dockAutohide ? 82 : 0),
});

/* ---------- app registry ---------- */
export function registerApp(def) { apps.set(def.id, def); }
export const getApp = id => apps.get(id);
export const appList = () => [...apps.values()];
export const runningApps = () => [...new Set([...windows.values()].filter(w => !w.closed).map(w => w.appId))];
export const windowsOf = appId => [...windows.values()].filter(w => w.appId === appId && !w.closed);
export const focusedWindow = () => focused && !focused.closed ? focused : null;
export const focusedApp = () => focusedWindow()?.appId || null;

/* ============================================================
   openApp
   ============================================================ */
export function openApp(appId, opts = {}) {
  const def = apps.get(appId);
  if (!def) { console.warn('no such app', appId); return null; }

  if (def.singleton !== false && !opts.forceNew) {
    const existing = windowsOf(appId)[0];
    if (existing) {
      if (existing.minimized) unminimize(existing);
      focus(existing);
      if (opts.args && def.onArgs) try { def.onArgs(existing, opts.args); } catch (e) { console.error(e); }
      return existing;
    }
  }
  return createWindow(def, opts);
}

export function createWindow(def, opts = {}) {
  const id = uid('win');
  const b = bounds();
  const w = Math.min(opts.width  ?? def.width  ?? 860, b.right - b.left - 40);
  const h = Math.min(opts.height ?? def.height ?? 580, b.bottom - b.top - 40);
  const n = windows.size;
  const x = opts.x ?? clamp(b.left + (b.right - b.left - w) / 2 + ((n % 6) - 2.5) * 26, b.left + 8, b.right - w - 8);
  const y = opts.y ?? clamp(b.top + 34 + ((n % 6) - 2.5) * 22, b.top + 6, b.bottom - h - 8);

  const node = el('div', { class: 'window', id, style: { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, zIndex: ++zTop } });
  if (def.minWidth)  node.dataset.minw = def.minWidth;
  if (def.minHeight) node.dataset.minh = def.minHeight;

  const win = {
    id, appId: def.id, def, node,
    title: opts.title || def.name,
    minimized: false, maximized: false, fullscreen: false, closed: false,
    prev: null, state: {}, api: null,
    x, y, w, h,
  };

  /* --- titlebar --- */
  const traffic = el('div', { class: 'traffic' },
    el('button', { class: 'tl-btn tl-close', title: 'Close', onclick: e => { e.stopPropagation(); closeWindow(win); } }, icon('x', 7)),
    el('button', { class: 'tl-btn tl-min',   title: 'Minimize', onclick: e => { e.stopPropagation(); minimize(win); } }, icon('minus', 7)),
    el('button', { class: 'tl-btn tl-max',   title: 'Zoom', onclick: e => { e.stopPropagation(); toggleZoom(win); } }, icon('plus', 7)),
  );
  attachTilePopover(traffic.querySelector('.tl-max'), win);

  const titleEl = el('div', { class: 'win-title', text: win.title });
  const tbLeft  = el('div', { class: 'tb-tools' });
  const tbRight = el('div', { class: 'tb-tools right' });
  const titlebar = el('div', { class: 'titlebar' + (def.tallTitlebar ? ' tall' : '') }, traffic, tbLeft, titleEl, tbRight);

  const body = el('div', { class: 'win-body' + (def.column ? ' col' : '') });
  node.append(titlebar, body);
  for (const d of ['n','s','e','w','nw','ne','sw','se']) node.append(el('div', { class: `rz rz-${d}`, dataset: { dir: d } }));

  win.els = { titlebar, titleEl, tbLeft, tbRight, body, traffic };
  win.setTitle = t => { win.title = t; titleEl.textContent = t; emit(); };

  windows.set(id, win);
  layer().append(node);

  makeDraggable(win, titlebar);
  makeResizable(win);
  node.addEventListener('pointerdown', () => focus(win), true);
  trackGlass(titlebar);

  try { win.api = def.render?.(win, body, opts.args) || null; } catch (e) {
    console.error(`[${def.id}] render failed`, e);
    body.append(el('div', { class: 'empty' }, icon('info', 46), el('div', { class: 'e-t', text: 'This app failed to open.' }), el('div', { class: 'e-s', text: String(e.message || e) })));
  }

  focus(win);
  emit();
  return win;
}

/* ============================================================
   focus / z-order
   ============================================================ */
export function focus(win) {
  if (!win || win.closed) return;
  if (focused === win) { win.node.style.zIndex = ++zTop; return; }
  if (focused && !focused.closed) { focused.node.classList.add('inactive'); focused.def.onBlur?.(focused); }
  focused = win;
  win.node.classList.remove('inactive');
  win.node.style.zIndex = ++zTop;
  win.def.onFocus?.(win);
  emit();
}
function focusNext() {
  const cands = [...windows.values()].filter(w => !w.closed && !w.minimized).sort((a, b) => +b.node.style.zIndex - +a.node.style.zIndex);
  if (cands[0]) focus(cands[0]); else { focused = null; emit(); }
}

/* ============================================================
   close / minimize / zoom / fullscreen
   ============================================================ */
export function closeWindow(win) {
  if (!win || win.closed) return;
  if (win.def.onClose?.(win) === false) return;
  win.closed = true;
  win.node.classList.add('closing');
  setTimeout(() => { win.node.remove(); windows.delete(win.id); emit(); }, 180);
  if (focused === win) { focused = null; setTimeout(focusNext, 20); }
  emit();
}
export function quitApp(appId) { windowsOf(appId).forEach(closeWindow); }

export function minimize(win) {
  if (win.minimized || win.fullscreen) return;
  win.minimized = true;
  const target = document.querySelector(`.dock-app[data-app="${win.appId}"]`)?.getBoundingClientRect();
  const r = win.node.getBoundingClientRect();
  if (target && !state.reduceMotion) {
    const sx = target.width / r.width, sy = target.height / r.height;
    win.node.style.transition = 'transform .34s cubic-bezier(.5,0,.75,0), opacity .34s ease-in';
    win.node.style.transformOrigin = 'top left';
    win.node.style.transform = `translate(${target.left - r.left}px, ${target.top - r.top}px) scale(${sx}, ${sy})`;
    win.node.style.opacity = '0';
  } else { win.node.style.opacity = '0'; }
  setTimeout(() => { win.node.classList.add('minimized'); win.node.style.display = 'none'; win.node.style.transition = ''; }, state.reduceMotion ? 0 : 330);
  if (focused === win) { focused = null; setTimeout(focusNext, 20); }
  emit();
}
export function unminimize(win) {
  if (!win.minimized) return;
  win.minimized = false;
  win.node.style.display = '';
  win.node.classList.remove('minimized');
  requestAnimationFrame(() => {
    win.node.style.transition = 'transform .34s cubic-bezier(.25,1,.4,1), opacity .3s ease-out';
    win.node.style.transform = ''; win.node.style.opacity = '1';
    setTimeout(() => { win.node.style.transition = ''; }, 350);
  });
  focus(win); emit();
}
export const toggleMinimize = w => w.minimized ? unminimize(w) : minimize(w);

export function toggleZoom(win) {
  const b = bounds();
  if (win.maximized) {
    setRect(win, win.prev, true);
    win.maximized = false;
  } else {
    win.prev = rect(win);
    setRect(win, { x: b.left + 6, y: b.top + 6, w: b.right - b.left - 12, h: b.bottom - b.top - 12 }, true);
    win.maximized = true;
  }
  win.def.onResize?.(win);
  emit();
}
export function toggleFullscreen(win) {
  if (win.fullscreen) {
    setRect(win, win.prev, true);
    win.node.classList.remove('fullscreen');
    win.fullscreen = false;
  } else {
    win.prev = rect(win);
    win.node.classList.add('fullscreen');
    setRect(win, { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight }, true);
    win.fullscreen = true;
  }
  win.def.onResize?.(win);
  emit();
}

const rect = w => ({ x: w.x, y: w.y, w: w.w, h: w.h });
export function setRect(win, r, animate = false) {
  if (!r) return;
  if (animate) {
    win.node.classList.add('snapping');
    setTimeout(() => win.node.classList.remove('snapping'), 230);
  }
  win.x = Math.round(r.x); win.y = Math.round(r.y);
  win.w = Math.round(r.w); win.h = Math.round(r.h);
  Object.assign(win.node.style, { left: `${win.x}px`, top: `${win.y}px`, width: `${win.w}px`, height: `${win.h}px` });
  clearTimeout(win._rt);
  win._rt = setTimeout(() => win.def.onResize?.(win), animate ? 240 : 30);
}

/* ============================================================
   Tiling (macOS 26+ window tiling)
   ============================================================ */
export const TILES = {
  left:   b => ({ x: b.left, y: b.top, w: (b.right - b.left) / 2, h: b.bottom - b.top }),
  right:  b => ({ x: b.left + (b.right - b.left) / 2, y: b.top, w: (b.right - b.left) / 2, h: b.bottom - b.top }),
  top:    b => ({ x: b.left, y: b.top, w: b.right - b.left, h: (b.bottom - b.top) / 2 }),
  bottom: b => ({ x: b.left, y: b.top + (b.bottom - b.top) / 2, w: b.right - b.left, h: (b.bottom - b.top) / 2 }),
  tl: b => ({ x: b.left, y: b.top, w: (b.right - b.left) / 2, h: (b.bottom - b.top) / 2 }),
  tr: b => ({ x: b.left + (b.right - b.left) / 2, y: b.top, w: (b.right - b.left) / 2, h: (b.bottom - b.top) / 2 }),
  bl: b => ({ x: b.left, y: b.top + (b.bottom - b.top) / 2, w: (b.right - b.left) / 2, h: (b.bottom - b.top) / 2 }),
  br: b => ({ x: b.left + (b.right - b.left) / 2, y: b.top + (b.bottom - b.top) / 2, w: (b.right - b.left) / 2, h: (b.bottom - b.top) / 2 }),
  full: b => ({ x: b.left, y: b.top, w: b.right - b.left, h: b.bottom - b.top }),
};
export function tile(win, kind) {
  const b = bounds();
  if (!win.maximized && !win._tiled) win.prev = rect(win);
  win._tiled = kind;
  setRect(win, TILES[kind](b), true);
  win.def.onResize?.(win);
}

function attachTilePopover(btn, win) {
  let pop = null, timer = null;
  const shapes = [
    ['left', 'M1 1h11v22H1z'], ['right', 'M13 1h11v22H13z'],
    ['top', 'M1 1h23v10H1z'], ['bottom', 'M1 13h23v10H1z'],
    ['tl', 'M1 1h11v10H1z'], ['tr', 'M13 1h11v10H13z'],
    ['bl', 'M1 13h11v10H1z'], ['br', 'M13 13h11v10H13z'],
    ['full', 'M1 1h23v22H1z'],
  ];
  const close = () => { pop?.remove(); pop = null; };
  btn.addEventListener('pointerenter', () => {
    timer = setTimeout(() => {
      if (pop) return;
      pop = el('div', { class: 'tile-pop' });
      for (const [kind, d] of shapes) {
        pop.append(el('button', {
          class: 'tile-opt', title: kind,
          onclick: e => { e.stopPropagation(); tile(win, kind); close(); },
          html: `<svg viewBox="0 0 25 24"><rect class="bg" x=".5" y=".5" width="24" height="23" rx="2"/><path class="fill" d="${d}"/></svg>`,
        }));
      }
      pop.addEventListener('pointerleave', close);
      btn.append(pop);
    }, 420);
  });
  btn.addEventListener('pointerleave', () => { clearTimeout(timer); setTimeout(() => { if (pop && !pop.matches(':hover')) close(); }, 220); });
}

/* ============================================================
   Drag with edge snapping
   ============================================================ */
function makeDraggable(win, handle) {
  handle.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    if (e.target.closest('button, input, .tb-seg, .traffic, [data-nodrag]')) return;
    if (win.fullscreen) return;
    e.preventDefault();
    focus(win);

    const sx = e.clientX, sy = e.clientY, ox = win.x, oy = win.y;
    let moved = false, snapKind = null;
    const b = bounds();
    let hint = null;

    const onMove = ev => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      if (!moved) {
        moved = true;
        win.node.classList.add('dragging');
        if (win.maximized || win._tiled) {  // un-maximize on drag, keep cursor grip
          const ratio = (sx - win.x) / win.w;
          const p = win.prev || { w: 860, h: 580 };
          win.maximized = false; win._tiled = null;
          setRect(win, { x: sx - p.w * ratio, y: Math.max(b.top, sy - 19), w: p.w, h: p.h });
          return;
        }
      }
      const nx = ox + dx, ny = Math.max(b.top - 0, oy + dy);
      Object.assign(win.node.style, { left: `${nx}px`, top: `${ny}px` });
      win.x = nx; win.y = ny;

      // edge snap detection
      const m = 24;
      let k = null;
      if (ev.clientY <= b.top + 4) k = 'full';
      else if (ev.clientX <= b.left + m) k = ev.clientY < b.top + (b.bottom - b.top) / 3 ? 'tl' : ev.clientY > b.bottom - (b.bottom - b.top) / 3 ? 'bl' : 'left';
      else if (ev.clientX >= b.right - m) k = ev.clientY < b.top + (b.bottom - b.top) / 3 ? 'tr' : ev.clientY > b.bottom - (b.bottom - b.top) / 3 ? 'br' : 'right';
      else if (ev.clientY >= b.bottom - 6) k = 'bottom';

      if (k !== snapKind) {
        snapKind = k;
        if (!k) { hint?.remove(); hint = null; }
        else {
          if (!hint) { hint = el('div', { class: 'snap-hint' }); $('#screen').append(hint); }
          const r = TILES[k](b);
          Object.assign(hint.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
        }
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      win.node.classList.remove('dragging');
      hint?.remove();
      if (snapKind) tile(win, snapKind);
      else if (moved) {
        // keep at least part of the titlebar reachable
        const bb = bounds();
        const nx = clamp(win.x, bb.left - win.w + 130, bb.right - 130);
        const ny = clamp(win.y, bb.top, bb.bottom - 40);
        if (nx !== win.x || ny !== win.y) setRect(win, { x: nx, y: ny, w: win.w, h: win.h }, true);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });

  handle.addEventListener('dblclick', e => {
    if (e.target.closest('button, input, .tb-seg')) return;
    toggleZoom(win);
  });
}

/* ============================================================
   Resize (8 handles)
   ============================================================ */
function makeResizable(win) {
  win.node.querySelectorAll('.rz').forEach(h => {
    h.addEventListener('pointerdown', e => {
      if (e.button !== 0 || win.fullscreen) return;
      e.preventDefault(); e.stopPropagation();
      focus(win);
      const dir = h.dataset.dir;
      const sx = e.clientX, sy = e.clientY;
      const o = rect(win);
      const minW = +win.node.dataset.minw || 340, minH = +win.node.dataset.minh || 200;
      const b = bounds();
      win.node.classList.add('resizing');
      win.maximized = false; win._tiled = null;

      const onMove = ev => {
        let { x, y, w, h } = o;
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (dir.includes('e')) w = clamp(o.w + dx, minW, b.right - o.x);
        if (dir.includes('s')) h = clamp(o.h + dy, minH, b.bottom - o.y);
        if (dir.includes('w')) { const nw = clamp(o.w - dx, minW, o.x + o.w - b.left); x = o.x + o.w - nw; w = nw; }
        if (dir.includes('n')) { const nh = clamp(o.h - dy, minH, o.y + o.h - b.top); y = o.y + o.h - nh; h = nh; }
        win.x = x; win.y = y; win.w = w; win.h = h;
        Object.assign(win.node.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        win.node.classList.remove('resizing');
        win.def.onResize?.(win);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  });
}

/* ============================================================
   Toolbar helpers used by apps
   ============================================================ */
export function tbButton(sym, title, onClick, opts = {}) {
  const b = el('button', { class: 'tb-btn' + (opts.on ? ' on' : ''), title, onclick: onClick });
  b.append(typeof sym === 'string' ? icon(sym, 15) : sym);
  return b;
}
export function tbSegment(items, active, onPick) {
  const seg = el('div', { class: 'tb-seg' });
  items.forEach((it, i) => {
    const b = el('button', { class: i === active ? 'on' : '', title: it.title, onclick: () => { [...seg.children].forEach(c => c.classList.remove('on')); b.classList.add('on'); onPick(it.id ?? i, i); } });
    b.append(it.icon ? icon(it.icon, 14) : it.label);
    seg.append(b);
  });
  return seg;
}
export function sidebarItem({ label, sym, tint, count, dot, on, onClick, onContext }) {
  const ic = el('div', { class: 'sb-ico' });
  if (dot) ic.append(el('div', { class: 'sb-dot', style: { background: dot } }));
  else { const i = icon(sym || 'folder', 15); ic.append(i); }
  if (tint) ic.style.color = tint;
  const node = el('div', { class: 'sb-item' + (on ? ' on' : ''), onclick: onClick },
    ic, el('div', { class: 'sb-label', text: label }),
    count !== undefined && count !== null ? el('div', { class: 'sb-count', text: String(count) }) : null);
  if (onContext) node.addEventListener('contextmenu', onContext);
  return node;
}
export function emptyState(sym, title, sub) {
  return el('div', { class: 'empty' }, icon(sym, 46), el('div', { class: 'e-t', text: title }), sub ? el('div', { class: 'e-s', text: sub }) : null);
}

/* relayout everything when the viewport changes */
window.addEventListener('resize', () => {
  const b = bounds();
  for (const w of windows.values()) {
    if (w.closed) continue;
    if (w.fullscreen) setRect(w, { x: 0, y: 0, w: innerWidth, h: innerHeight });
    else if (w.maximized) setRect(w, { x: b.left + 6, y: b.top + 6, w: b.right - b.left - 12, h: b.bottom - b.top - 12 });
    else if (w._tiled) setRect(w, TILES[w._tiled](b));
    else setRect(w, { x: clamp(w.x, b.left - w.w + 130, Math.max(b.left, b.right - 130)), y: clamp(w.y, b.top, Math.max(b.top, b.bottom - 40)), w: w.w, h: w.h });
  }
});

export { bounds };
