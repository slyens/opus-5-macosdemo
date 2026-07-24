/* ============================================================
   Dock — magnification, running indicators, bounce, reorder,
   context menus, Trash with live drop target
   ============================================================ */

import { $, el, icon, iconURL, clamp } from './util.js';
import { state, watch } from './state.js';
import * as wm from './wm.js';
import { openMenuAt } from './menus.js';
import * as fs from './fs.js';

let dockEl, itemsEl, trashEl;
let hovering = false;

export function initDock() {
  dockEl  = $('#dock');
  itemsEl = $('#dock-items');
  trashEl = $('#dock-trash');
  render();

  // magnification
  dockEl.addEventListener('pointermove', e => { hovering = true; magnify(e); });
  dockEl.addEventListener('pointerleave', () => { hovering = false; magnify(null); });

  // autohide
  const zone = $('#dock-zone');
  zone.addEventListener('pointerenter', () => { if (state.dockAutohide) dockEl.classList.remove('hide-auto'); });
  zone.addEventListener('pointerleave', () => { if (state.dockAutohide) dockEl.classList.add('hide-auto'); });
  document.addEventListener('pointermove', e => {
    if (!state.dockAutohide) return;
    const near = state.dockPos === 'bottom' ? e.clientY > innerHeight - 4
              : state.dockPos === 'left'   ? e.clientX < 4
              : e.clientX > innerWidth - 4;
    if (near) dockEl.classList.remove('hide-auto');
  });

  wm.onChange(updateIndicators);
  watch('dockApps', render);
  watch('dockSize', render);
  watch('dockPos', render);
  watch('dockMagnify', () => magnify(null));
  watch('dockAutohide', v => dockEl.classList.toggle('hide-auto', v));
  dockEl.classList.toggle('hide-auto', state.dockAutohide);
  setInterval(updateTrash, 1200);
}

/* ---------- render ---------- */
function render() {
  if (!itemsEl) return;
  itemsEl.textContent = '';
  for (const id of state.dockApps) {
    // tolerate entries saved by display name as well as by id
    const app = wm.getApp(id) || wm.appList().find(a => a.name === id);
    if (!app) continue;
    itemsEl.append(dockApp(app));
  }
  updateIndicators();
  updateTrash();
  magnify(null);
}

function dockApp(app) {
  const node = el('div', {
    class: 'dock-app', dataset: { app: app.id }, draggable: 'true',
    onclick: e => { launch(app, e); },
    oncontextmenu: e => { e.preventDefault(); appMenu(app, e); },
  },
    el('div', { class: 'dock-tip', text: app.name }),
    el('img', { src: iconURL(app.icon || app.name), alt: app.name, draggable: 'false' }),
    el('div', { class: 'dock-dot' }),
  );
  node.style.setProperty('--sz', `${state.dockSize}px`);
  attachReorder(node, app);
  return node;
}

function launch(app, e) {
  const running = wm.windowsOf(app.id);
  const node = e?.currentTarget;
  if (running.length) {
    const mins = running.filter(w => w.minimized);
    if (mins.length === running.length) wm.unminimize(mins[0]);
    else if (wm.focusedApp() === app.id && running.length === 1 && !running[0].minimized) wm.focus(running[0]);
    else wm.focus(running.find(w => !w.minimized) || running[0]);
    return;
  }
  if (node && !state.reduceMotion) {
    node.classList.add('bounce');
    setTimeout(() => node.classList.remove('bounce'), 2200);
  }
  setTimeout(() => wm.openApp(app.id), state.reduceMotion ? 0 : 260);
}

function updateIndicators() {
  const running = new Set(wm.runningApps());
  itemsEl?.querySelectorAll('.dock-app').forEach(n => {
    n.classList.toggle('running', running.has(n.dataset.app));
  });
  // apps running but not pinned get appended temporarily
  if (!state.dockRecents) return;
  for (const id of running) {
    if (state.dockApps.includes(id)) continue;
    if (itemsEl.querySelector(`.dock-app[data-app="${id}"]`)) continue;
    const app = wm.getApp(id);
    if (app) { const n = dockApp(app); n.dataset.temp = '1'; n.classList.add('running'); itemsEl.append(n); }
  }
  itemsEl.querySelectorAll('.dock-app[data-temp]').forEach(n => {
    if (!running.has(n.dataset.app)) n.remove();
  });
}

/* ---------- magnification ---------- */
function magnify(e) {
  const base = state.dockSize;
  const nodes = [...itemsEl.querySelectorAll('.dock-app'), ...trashEl.querySelectorAll('.dock-app')];
  if (!state.dockMagnify || !e || !hovering) {
    nodes.forEach(n => n.style.setProperty('--sz', `${base}px`));
    return;
  }
  const max = state.dockMagnifySize;
  const vertical = state.dockPos !== 'bottom';
  const pos = vertical ? e.clientY : e.clientX;
  const R = base * 2.6;
  for (const n of nodes) {
    const r = n.getBoundingClientRect();
    const c = vertical ? r.top + r.height / 2 : r.left + r.width / 2;
    const d = Math.abs(pos - c);
    const f = d > R ? 0 : Math.cos((d / R) * (Math.PI / 2)) ** 1.6;
    n.style.setProperty('--sz', `${(base + (max - base) * f).toFixed(1)}px`);
  }
}

/* ---------- context menu ---------- */
function appMenu(app, e) {
  const running = wm.windowsOf(app.id);
  const pinned  = state.dockApps.includes(app.id);
  const items = [];
  if (running.length > 1) {
    items.push({ header: 'Windows' });
    running.forEach(w => items.push({ label: w.title, checked: wm.focusedWindow() === w, action: () => { if (w.minimized) wm.unminimize(w); else wm.focus(w); } }));
    items.push('-');
  }
  if (app.newWindow !== false) items.push({ label: 'New Window', action: () => wm.openApp(app.id, { forceNew: app.singleton === false }) });
  items.push(
    { label: pinned ? 'Remove from Dock' : 'Keep in Dock', action: () => {
        state.dockApps = pinned ? state.dockApps.filter(a => a !== app.id) : [...state.dockApps, app.id];
      } },
    { label: 'Show in Finder', action: () => wm.openApp('finder', { args: { path: '/Applications' } }) },
    '-',
    { label: 'Options', submenu: [
      { label: 'Open at Login', disabled: true },
      { label: 'Assign To Desktop', disabled: true },
    ] },
    { label: running.length ? 'Quit' : 'Open', key: running.length ? '⌘Q' : '', action: () => running.length ? wm.quitApp(app.id) : wm.openApp(app.id) },
  );
  openMenuAt(items, e.clientX - 90, e.clientY - 10);
}

/* ---------- reorder by drag ---------- */
function attachReorder(node, app) {
  node.addEventListener('dragstart', ev => {
    ev.dataTransfer.effectAllowed = 'move';
    ev.dataTransfer.setData('text/dock-app', app.id);
    setTimeout(() => node.classList.add('dragging'), 0);
  });
  node.addEventListener('dragend', () => {
    node.classList.remove('dragging');
    itemsEl.querySelectorAll('.drop-target').forEach(n => n.classList.remove('drop-target'));
  });
  node.addEventListener('dragover', ev => {
    if (!ev.dataTransfer.types.includes('text/dock-app')) return;
    ev.preventDefault(); node.classList.add('drop-target');
  });
  node.addEventListener('dragleave', () => node.classList.remove('drop-target'));
  node.addEventListener('drop', ev => {
    ev.preventDefault(); node.classList.remove('drop-target');
    const src = ev.dataTransfer.getData('text/dock-app');
    if (!src || src === app.id) return;
    const list = [...state.dockApps];
    const from = list.indexOf(src);
    if (from < 0) return;
    list.splice(from, 1);
    let to = list.indexOf(app.id);
    const r = node.getBoundingClientRect();
    const after = state.dockPos === 'bottom' ? ev.clientX > r.left + r.width / 2 : ev.clientY > r.top + r.height / 2;
    list.splice(to + (after ? 1 : 0), 0, src);
    state.dockApps = list;
  });
}

/* ---------- trash ---------- */
export function updateTrash() {
  if (!trashEl) return;
  const count = fs.trashCount();
  let node = trashEl.querySelector('.dock-app');
  if (!node) {
    node = el('div', { class: 'dock-app', dataset: { app: 'trash' },
      onclick: () => wm.openApp('finder', { args: { path: '/.Trash' } }),
      oncontextmenu: e => {
        e.preventDefault();
        openMenuAt([
          { label: 'Open', action: () => wm.openApp('finder', { args: { path: '/.Trash' } }) },
          { label: 'Empty Trash', disabled: !fs.trashCount(), action: async () => {
              const { confirmDialog } = await import('./dialogs.js');
              if (await confirmDialog({ title: 'Are you sure you want to permanently erase the items in the Trash?', body: "You can't undo this action.", ok: 'Empty Trash', danger: true, icon: 'icons/Trash.png' })) {
                fs.emptyTrash(); updateTrash();
                document.dispatchEvent(new CustomEvent('fs:changed'));
              }
            } },
        ], e.clientX - 80, e.clientY - 10);
      },
    },
      el('div', { class: 'dock-tip', text: 'Trash' }),
      el('img', { src: iconURL('Trash'), alt: 'Trash', draggable: 'false' }),
      el('div', { class: 'dock-dot' }),
    );
    node.style.setProperty('--sz', `${state.dockSize}px`);
    // drop files onto trash
    node.addEventListener('dragover', ev => { if (ev.dataTransfer.types.includes('text/fs-path')) { ev.preventDefault(); node.classList.add('drop-target'); } });
    node.addEventListener('dragleave', () => node.classList.remove('drop-target'));
    node.addEventListener('drop', ev => {
      ev.preventDefault(); node.classList.remove('drop-target');
      const p = ev.dataTransfer.getData('text/fs-path');
      if (p) { fs.trash(p); updateTrash(); document.dispatchEvent(new CustomEvent('fs:changed')); }
    });
    trashEl.append(node);
  }
  node.querySelector('img').src = iconURL(count ? 'TrashFull' : 'Trash');
  node.querySelector('.dock-tip').textContent = count ? `Trash — ${count} item${count > 1 ? 's' : ''}` : 'Trash';
}

export { render as renderDock };
