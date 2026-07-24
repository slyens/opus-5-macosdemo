/* ============================================================
   Menus — dropdown menu bar menus, context menus, submenus
   Spec: [{label, key, action, checked, disabled, submenu, icon, img}, '-']
   ============================================================ */

import { $, el, icon, clamp } from './util.js';

let openMenus = [];
let anchorEl  = null;
let onCloseCb = null;

const layer = () => $('#menu-layer');

export function closeMenus() {
  openMenus.forEach(m => m.remove());
  openMenus = [];
  layer()?.classList.remove('on');
  anchorEl?.classList.remove('open');
  anchorEl = null;
  const cb = onCloseCb; onCloseCb = null;
  cb?.();
}
export const menusOpen = () => openMenus.length > 0;

function buildMenu(items, depth) {
  const menu = el('div', { class: 'menu', dataset: { depth } });
  let subTimer = null;

  for (const it of items) {
    if (!it) continue;
    if (it === '-' || it.sep) { menu.append(el('div', { class: 'menu-sep' })); continue; }
    if (it.header) { menu.append(el('div', { class: 'menu-header', text: it.header })); continue; }

    const row = el('div', { class: 'menu-item' + (it.disabled ? ' disabled' : '') });
    row.append(el('span', { class: 'mi-check' }, it.checked ? icon('check', 11) : null));
    if (it.img) row.append(el('img', { class: 'mi-icon', src: it.img }));
    else if (it.icon) { const i = icon(it.icon, 14); i.style.opacity = '.75'; row.append(i); }
    row.append(el('span', { class: 'mi-label', text: it.label }));
    if (it.key) row.append(el('span', { class: 'mi-key', text: it.key }));
    if (it.submenu) row.append(el('span', { class: 'mi-arrow', text: '›' }));

    if (!it.disabled) {
      if (it.submenu) {
        row.addEventListener('pointerenter', () => {
          clearTimeout(subTimer);
          subTimer = setTimeout(() => {
            while (openMenus.length > depth + 1) openMenus.pop().remove();
            const r = row.getBoundingClientRect();
            const sub = buildMenu(typeof it.submenu === 'function' ? it.submenu() : it.submenu, depth + 1);
            place(sub, r.right - 4, r.top - 5);
          }, 130);
        });
        menu.addEventListener('pointerleave', () => clearTimeout(subTimer));
      } else {
        row.addEventListener('pointerenter', () => {
          clearTimeout(subTimer);
          subTimer = setTimeout(() => { while (openMenus.length > depth + 1) openMenus.pop().remove(); }, 130);
        });
        row.addEventListener('click', e => {
          e.stopPropagation();
          closeMenus();
          setTimeout(() => it.action?.(), 0);
        });
      }
    }
    menu.append(row);
  }
  return menu;
}

function place(menu, x, y) {
  layer().append(menu);
  openMenus.push(menu);
  const r = menu.getBoundingClientRect();
  const nx = clamp(x, 4, innerWidth - r.width - 4);
  let ny = y;
  if (ny + r.height > innerHeight - 4) ny = Math.max(4, innerHeight - r.height - 4);
  menu.style.left = `${nx}px`;
  menu.style.top  = `${ny}px`;
  return menu;
}

/** Open a menu at a screen point (context menus). */
export function openMenuAt(items, x, y, opts = {}) {
  closeMenus();
  if (!items?.length) return;
  layer().classList.add('on');
  onCloseCb = opts.onClose;
  return place(buildMenu(items, 0), x, y);
}

/** Open a menu anchored below an element (menu bar / toolbar popups). */
export function openMenuFrom(node, items, opts = {}) {
  const same = anchorEl === node;
  closeMenus();
  if (same && !opts.force) return null;
  if (!items?.length) return null;
  layer().classList.add('on');
  anchorEl = node; node.classList.add('open');
  onCloseCb = opts.onClose;
  const r = node.getBoundingClientRect();
  const m = buildMenu(items, 0);
  return place(m, opts.align === 'right' ? r.right - 240 : r.left, (opts.top ?? r.bottom) + (opts.gap ?? 3));
}

/* dismiss */
document.addEventListener('pointerdown', e => {
  if (!menusOpen()) return;
  if (e.target.closest('.menu')) return;
  if (anchorEl && e.target.closest('.mb-item')) return; // menu bar handles its own hand-off
  closeMenus();
}, true);
window.addEventListener('blur', closeMenus);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && menusOpen()) { e.stopPropagation(); closeMenus(); } }, true);

/* Suppress the native context menu everywhere; apps opt in via openMenuAt. */
document.addEventListener('contextmenu', e => {
  if (e.target.closest('.sel, input, textarea, [contenteditable="true"]')) return;
  e.preventDefault();
});
