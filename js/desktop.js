/* ============================================================
   Desktop — icons from ~/Desktop, marquee select, drag, DnD,
   right-click menu, wallpaper actions
   ============================================================ */

import { $, el, icon, iconURL, clamp } from './util.js';
import { state } from './state.js';
import * as fs from './fs.js';
import * as wm from './wm.js';
import { openMenuAt } from './menus.js';
import { openPath } from './spotlight.js';
import { promptDialog, confirmDialog, notify } from './dialogs.js';
import { updateTrash } from './dock.js';

const DESK = fs.HOME + '/Desktop';
let host, positions = {};
try { positions = JSON.parse(localStorage.getItem('macos27.deskpos') || '{}'); } catch {}
const savePos = () => localStorage.setItem('macos27.deskpos', JSON.stringify(positions));

export function initDesktop() {
  host = $('#desktop');
  render();
  document.addEventListener('fs:changed', render);

  host.addEventListener('contextmenu', e => {
    if (e.target.closest('.desk-icon')) return;
    e.preventDefault();
    deselectAll();
    openMenuAt(desktopMenu(), e.clientX, e.clientY);
  });
  host.addEventListener('pointerdown', e => { if (e.target === host) startMarquee(e); });

  // drop from Finder
  host.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/fs-path')) e.preventDefault(); });
  host.addEventListener('drop', e => {
    const p = e.dataTransfer.getData('text/fs-path');
    if (!p || fs.dirname(p) === DESK) return;
    e.preventDefault();
    try { fs.move(p, DESK); document.dispatchEvent(new CustomEvent('fs:changed')); } catch (err) { notify({ title: 'Move failed', body: err.message }); }
  });
}

export function render() {
  if (!host) return;
  host.textContent = '';
  const items = fs.list(DESK);
  const colH = 96, colW = 100;
  const perCol = Math.max(1, Math.floor((innerHeight - 40 - 90) / colH));

  items.forEach((n, i) => {
    const p = fs.join(DESK, n.name);
    const saved = positions[p];
    const col = Math.floor(i / perCol), row = i % perCol;
    const x = saved?.x ?? (innerWidth - 108 - col * colW);
    const y = saved?.y ?? (14 + row * colH);
    host.append(deskIcon(n, p, x, y));
  });
}

function deskIcon(n, path, x, y) {
  const ic = fs.iconFor(n);
  let img;
  if (n.type === 'dir') {
    img = el('div', { style: { width: '58px', height: '58px', display: 'grid', placeContent: 'center' } });
    const g = icon('folder', 56); g.style.color = '#5ac2f5'; g.style.filter = 'drop-shadow(0 2px 5px rgba(0,0,0,.42))';
    img.append(g);
  } else if (n.kind === 'image') {
    img = el('div', { style: { width: '58px', height: '58px', borderRadius: '6px', background: gradFor(n.name), boxShadow: '0 2px 6px rgba(0,0,0,.4)' } });
  } else {
    img = el('div', { style: { width: '58px', height: '58px', display: 'grid', placeContent: 'center', background: 'linear-gradient(#fff,#e9e9ee)', borderRadius: '5px', boxShadow: '0 2px 6px rgba(0,0,0,.4)' } });
    const g = icon(ic.sym, 30); g.style.color = ic.tint; img.append(g);
  }

  const node = el('div', {
    class: 'desk-icon', style: { left: `${x}px`, top: `${y}px` }, dataset: { path }, draggable: 'true',
  }, img, el('div', { class: 'di-label', text: n.name }));

  node.addEventListener('pointerdown', e => {
    e.stopPropagation();
    if (!e.shiftKey && !node.classList.contains('sel')) deselectAll();
    node.classList.add('sel');
    dragIcon(node, e, path);
  });
  node.addEventListener('dblclick', () => openPath(path, n));
  node.addEventListener('dragstart', e => { e.dataTransfer.setData('text/fs-path', path); e.dataTransfer.effectAllowed = 'move'; });
  node.addEventListener('contextmenu', e => {
    e.preventDefault(); e.stopPropagation();
    deselectAll(); node.classList.add('sel');
    openMenuAt(itemMenu(n, path), e.clientX, e.clientY);
  });
  return node;
}

function gradFor(name) {
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `linear-gradient(150deg, hsl(${h} 72% 58%), hsl(${(h + 52) % 360} 68% 44%))`;
}

function dragIcon(node, e0, path) {
  const sx = e0.clientX, sy = e0.clientY;
  const ox = parseFloat(node.style.left), oy = parseFloat(node.style.top);
  let moved = false;
  const move = e => {
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (!moved && Math.hypot(dx, dy) < 4) return;
    moved = true;
    node.style.left = `${clamp(ox + dx, 0, innerWidth - 96)}px`;
    node.style.top  = `${clamp(oy + dy, 0, innerHeight - 130)}px`;
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    if (moved) { positions[path] = { x: parseFloat(node.style.left), y: parseFloat(node.style.top) }; savePos(); }
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

const deselectAll = () => host.querySelectorAll('.desk-icon.sel').forEach(n => n.classList.remove('sel'));

function startMarquee(e0) {
  deselectAll();
  const box = el('div', { class: 'marquee' });
  host.append(box);
  const sx = e0.clientX, sy = e0.clientY - 26;
  const move = e => {
    const x = Math.min(sx, e.clientX), y = Math.min(sy, e.clientY - 26);
    const w = Math.abs(e.clientX - sx), h = Math.abs(e.clientY - 26 - sy);
    Object.assign(box.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    const r = box.getBoundingClientRect();
    host.querySelectorAll('.desk-icon').forEach(n => {
      const b = n.getBoundingClientRect();
      n.classList.toggle('sel', !(b.right < r.left || b.left > r.right || b.bottom < r.top || b.top > r.bottom));
    });
  };
  const up = () => { box.remove(); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

/* ---------- menus ---------- */
function desktopMenu() {
  return [
    { label: 'New Folder', action: async () => {
        const name = await promptDialog({ title: 'New Folder', body: 'Name of new folder:', value: 'untitled folder' });
        if (name) { fs.mkdir(DESK, name); render(); }
      } },
    '-',
    { label: 'Get Info', action: () => import('./apps/finder.js').then(m => m.showInfo(DESK)) },
    { label: 'Change Wallpaper…', action: () => wm.openApp('settings', { args: { pane: 'wallpaper' } }) },
    '-',
    { label: 'Use Stacks', checked: false, disabled: true },
    { label: 'Sort By', submenu: [
      { label: 'Name', action: () => { positions = {}; savePos(); render(); } },
      { label: 'Kind', action: () => { positions = {}; savePos(); render(); } },
      { label: 'Date Modified', action: () => { positions = {}; savePos(); render(); } },
    ] },
    { label: 'Clean Up', action: () => { positions = {}; savePos(); render(); } },
    '-',
    { label: 'Show View Options', action: () => wm.openApp('settings', { args: { pane: 'appearance' } }) },
    '-',
    { label: 'Mission Control', action: () => import('./missioncontrol.js').then(m => m.showMissionControl()) },
  ];
}

function itemMenu(n, path) {
  return [
    { label: 'Open', action: () => openPath(path, n) },
    n.type === 'file' ? { label: 'Open With', submenu: [
      { label: 'TextEdit', img: iconURL('TextEdit'), action: () => wm.openApp('textedit', { args: { path }, forceNew: true }) },
      { label: 'Preview', img: iconURL('Preview'), action: () => wm.openApp('preview', { args: { path } }) },
    ] } : null,
    '-',
    { label: 'Get Info', action: () => import('./apps/finder.js').then(m => m.showInfo(path)) },
    { label: 'Rename…', action: async () => {
        const nn = await promptDialog({ title: 'Rename', value: n.name });
        if (nn && nn !== n.name) {
          try { const np = fs.rename(path, nn); positions[np] = positions[path]; delete positions[path]; savePos(); render(); }
          catch (e) { notify({ title: 'Rename failed', body: e.message }); }
        }
      } },
    { label: 'Duplicate', action: () => { fs.copy(path, DESK); render(); } },
    '-',
    { label: 'Move to Trash', action: () => { fs.trash(path); delete positions[path]; savePos(); render(); updateTrash(); } },
    '-',
    { label: 'Show in Finder', action: () => wm.openApp('finder', { args: { path: DESK } }) },
  ].filter(Boolean);
}

window.addEventListener('resize', () => { if (host) render(); });
