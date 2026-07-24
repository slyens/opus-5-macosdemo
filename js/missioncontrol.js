/* ============================================================
   Mission Control + Launchpad + Cmd-Tab app switcher
   ============================================================ */

import { $, el, iconURL, clamp } from './util.js';
import { state } from './state.js';
import * as wm from './wm.js';

/* ================= Mission Control ================= */
let mc, mcOpen = false;

export function initMissionControl() {
  mc = $('#mission-control');
  mc.addEventListener('click', e => { if (e.target === mc || e.target.classList.contains('mc-grid')) hideMissionControl(); });
}
export const missionControlOpen = () => mcOpen;
export const toggleMissionControl = () => mcOpen ? hideMissionControl() : showMissionControl();

export function showMissionControl() {
  if (mcOpen) return;
  mcOpen = true;
  mc.classList.remove('hidden');
  mc.textContent = '';

  // spaces strip
  const spaces = el('div', { class: 'mc-spaces' });
  for (let i = 0; i < state.spaces; i++) {
    spaces.append(el('div', {
      class: 'mc-space' + (i === state.activeSpace ? ' on' : ''),
      style: { backgroundImage: `url("${state.wallpaper}")` },
      onclick: () => { state.activeSpace = i; hideMissionControl(); },
    }, el('span', { text: `Desktop ${i + 1}` })));
  }
  spaces.append(el('button', { class: 'mc-add', text: '+', title: 'Add Desktop', onclick: () => { state.spaces = Math.min(6, state.spaces + 1); hideMissionControl(); showMissionControl(); } }));
  mc.append(spaces);

  // window thumbnails
  const grid = el('div', { class: 'mc-grid' });
  mc.append(grid);
  const wins = [...wm.windows.values()].filter(w => !w.closed);
  if (!wins.length) { grid.append(el('div', { class: 'mc-empty', text: 'No open windows' })); return; }

  requestAnimationFrame(() => {
    const gr = grid.getBoundingClientRect();
    const cols = Math.ceil(Math.sqrt(wins.length));
    const rows = Math.ceil(wins.length / cols);
    const cw = gr.width / cols, ch = (gr.height - 26) / rows;

    wins.forEach((w, i) => {
      const c = i % cols, r = Math.floor(i / cols);
      const scale = Math.min((cw - 34) / w.w, (ch - 44) / w.h, 0.85);
      const tw = w.w * scale, th = w.h * scale;
      const thumb = el('div', {
        class: 'mc-thumb',
        style: {
          left: `${c * cw + (cw - tw) / 2}px`, top: `${r * ch + (ch - th) / 2}px`,
          width: `${tw}px`, height: `${th}px`,
        },
        onclick: e => { e.stopPropagation(); hideMissionControl(); if (w.minimized) wm.unminimize(w); else wm.focus(w); },
      });
      const clone = w.node.cloneNode(true);
      clone.style.cssText = `position:relative;left:0;top:0;width:${w.w}px;height:${w.h}px;transform:scale(${scale});margin:0;animation:none;opacity:1;display:flex`;
      clone.classList.add('mct-inner');
      clone.classList.remove('minimized');
      clone.querySelectorAll('.rz').forEach(n => n.remove());
      thumb.append(clone);
      thumb.append(el('div', { class: 'mc-label', text: w.title }));
      grid.append(thumb);
    });
  });
}
export function hideMissionControl() {
  if (!mcOpen) return;
  mcOpen = false;
  mc.classList.add('hidden');
  mc.textContent = '';
}

/* ================= Launchpad ================= */
let lp, lpOpen = false;

export function initLaunchpad() { lp = $('#launchpad'); }
export const launchpadOpen = () => lpOpen;
export const toggleLaunchpad = () => lpOpen ? hideLaunchpad() : showLaunchpad();

export function showLaunchpad() {
  if (lpOpen) return;
  lpOpen = true;
  lp.classList.remove('hidden', 'out');
  lp.textContent = '';

  const search = el('input', { class: 'lp-search', placeholder: 'Search', spellcheck: 'false' });
  const grid = el('div', { class: 'lp-grid scroll' });
  lp.append(search, grid);

  const cols = clamp(Math.floor((innerWidth * 0.88) / 128), 4, 8);
  grid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;

  const draw = q => {
    grid.textContent = '';
    const list = wm.appList().filter(a => !q || a.name.toLowerCase().includes(q.toLowerCase()))
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const a of list) {
      grid.append(el('button', { class: 'lp-app', onclick: () => { hideLaunchpad(); wm.openApp(a.id); } },
        el('img', { src: iconURL(a.icon || a.name), alt: a.name }),
        el('span', { text: a.name })));
    }
    if (!list.length) grid.append(el('div', { style: { color: 'rgba(255,255,255,.6)', gridColumn: '1/-1', textAlign: 'center', paddingTop: '40px' }, text: 'No results' }));
  };
  draw('');
  search.addEventListener('input', () => draw(search.value));
  search.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Escape') hideLaunchpad();
    if (e.key === 'Enter') grid.querySelector('.lp-app')?.click();
  });
  lp.addEventListener('click', e => { if (e.target === lp || e.target === grid) hideLaunchpad(); });
  setTimeout(() => search.focus(), 60);
}
export function hideLaunchpad() {
  if (!lpOpen) return;
  lpOpen = false;
  lp.classList.add('out');
  setTimeout(() => { lp.classList.add('hidden'); lp.textContent = ''; }, 240);
}

/* ================= Cmd-Tab switcher ================= */
let sw, swOpen = false, swList = [], swIdx = 0;

export function initSwitcher() {
  sw = $('#switcher');
  window.addEventListener('keyup', e => { if (e.key === 'Meta' || e.key === 'Control') commitSwitcher(); });
  window.addEventListener('blur', () => commitSwitcher());
}
export const switcherOpen = () => swOpen;

export function cycleSwitcher(back = false) {
  if (!swOpen) {
    swList = orderedApps();
    if (swList.length < 1) return;
    swIdx = swList.length > 1 ? 1 : 0;
    swOpen = true;
    sw.classList.remove('hidden');
  } else {
    swIdx = (swIdx + (back ? -1 : 1) + swList.length) % swList.length;
  }
  drawSwitcher();
}
function orderedApps() {
  const seen = new Set(), out = [];
  [...wm.windows.values()].filter(w => !w.closed)
    .sort((a, b) => +b.node.style.zIndex - +a.node.style.zIndex)
    .forEach(w => { if (!seen.has(w.appId)) { seen.add(w.appId); out.push(w.appId); } });
  return out;
}
function drawSwitcher() {
  sw.textContent = '';
  const box = el('div', { class: 'sw-box' });
  swList.forEach((id, i) => {
    const a = wm.getApp(id);
    if (!a) return;
    box.append(el('div', { class: 'sw-app' + (i === swIdx ? ' on' : ''), dataset: { name: a.name }, onclick: () => { swIdx = i; commitSwitcher(); } },
      el('img', { src: iconURL(a.icon || a.name), alt: a.name })));
  });
  sw.append(box);
}
export function commitSwitcher() {
  if (!swOpen) return;
  swOpen = false;
  sw.classList.add('hidden');
  const id = swList[swIdx];
  sw.textContent = '';
  if (!id) return;
  const wins = wm.windowsOf(id);
  const target = wins.find(w => !w.minimized) || wins[0];
  if (target) { if (target.minimized) wm.unminimize(target); else wm.focus(target); }
}
export function cancelSwitcher() { swOpen = false; sw.classList.add('hidden'); sw.textContent = ''; }
