/* ============================================================
   Control Center — every toggle drives real system state
   ============================================================ */

import { $, el, icon, clamp, ripple, trackGlass } from './util.js';
import { state, watch } from './state.js';
import * as wm from './wm.js';

let panel, open = false, anchor = null;

export function initControlCenter() {
  panel = $('#control-center');
  document.addEventListener('pointerdown', e => {
    if (!open) return;
    if (e.target.closest('#control-center')) return;
    if (e.target.closest('.mb-status')) return;
    hide();
  }, true);
  watch('*', k => { if (open && ['volume','muted','brightness','wifi','bluetooth','dnd','theme','airdrop','lgTint','stageManager'].includes(k)) render(); });
}

export function toggleControlCenter(btn) { open ? hide() : show(btn); }
function show(btn) {
  anchor = btn; open = true;
  panel.classList.remove('hidden');
  btn?.classList.add('open');
  render();
  trackGlass(panel);
}
function hide() {
  if (!panel) return;          // may be called before init during boot/login
  open = false;
  panel.classList.add('hidden');
  anchor?.classList.remove('open');
}

function toggleTile({ sym, name, sub, on, onClick, span }) {
  const btn = el('button', { class: 'cc-btn' + (on ? ' on' : ''), onclick: e => { ripple(btn, e); onClick(); } }, icon(sym, 16));
  return el('div', { class: 'cc-tile' + (span ? ' span' : '') },
    el('div', { class: 'cc-toggle' }, btn,
      el('div', {}, el('div', { class: 'cc-name', text: name }), sub ? el('div', { class: 'cc-sub', text: sub }) : null)));
}

function vSlider({ value, sym, onInput }) {
  const fill = el('i', { style: { height: `${clamp(value, 0, 1) * 100}%` } });
  const box = el('div', { class: 'cc-vslider' }, fill, icon(sym, 17));
  const set = ev => {
    const r = box.getBoundingClientRect();
    const v = clamp(1 - (ev.clientY - r.top) / r.height, 0, 1);
    fill.style.height = `${v * 100}%`;
    onInput(v);
  };
  box.addEventListener('pointerdown', e => {
    box.setPointerCapture(e.pointerId); set(e);
    const mv = ev => set(ev);
    const up = () => { box.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
    box.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  });
  return box;
}

function render() {
  panel.textContent = '';
  const grid = el('div', { class: 'cc-grid' });

  // Wi-Fi / Bluetooth / AirDrop cluster
  const conn = el('div', { class: 'cc-tile' },
    tileRow('wifi', state.wifi, state.wifi ? state.wifiNetwork : 'Off', 'Wi-Fi', () => state.wifi = !state.wifi),
    tileRow('bt', state.bluetooth, state.bluetooth ? 'On' : 'Off', 'Bluetooth', () => state.bluetooth = !state.bluetooth),
    tileRow('airdrop', state.airdrop !== 'off', state.airdrop === 'off' ? 'Off' : state.airdrop === 'everyone' ? 'Everyone' : 'Contacts Only', 'AirDrop',
      () => state.airdrop = state.airdrop === 'off' ? 'contacts' : state.airdrop === 'contacts' ? 'everyone' : 'off'),
  );
  grid.append(conn);

  const right = el('div', { style: { display: 'grid', gap: '11px', alignContent: 'start' } },
    toggleTile({ sym: 'moon', name: 'Focus', sub: state.dnd ? 'Do Not Disturb' : 'Off', on: state.dnd, onClick: () => state.dnd = !state.dnd }),
    toggleTile({ sym: state.theme === 'dark' ? 'moon' : 'sun', name: state.theme === 'dark' ? 'Dark Mode' : 'Light Mode', on: state.theme === 'dark', onClick: () => state.theme = state.theme === 'dark' ? 'light' : 'dark' }),
  );
  grid.append(right);
  panel.append(grid);

  // Stage Manager / Screen Mirroring
  const row2 = el('div', { class: 'cc-grid' },
    toggleTile({ sym: 'window', name: 'Stage Manager', sub: state.stageManager ? 'On' : 'Off', on: state.stageManager, onClick: () => state.stageManager = !state.stageManager }),
    toggleTile({ sym: 'cast', name: 'Screen Mirroring', sub: 'Off', on: false, onClick: () => import('./dialogs.js').then(d => d.notify({ app: 'System Settings', title: 'Screen Mirroring', body: 'No devices found nearby.' })) }),
  );
  panel.append(row2);

  // Display + Sound sliders
  const sliders = el('div', { class: 'cc-tile span cc-slider-tile' },
    el('div', { class: 'cc-name', text: 'Display' }),
    el('div', { class: 'cc-vert' },
      vSlider({ value: state.brightness, sym: 'sun', onInput: v => state.brightness = v }),
      vSlider({ value: state.muted ? 0 : state.volume, sym: state.muted || state.volume === 0 ? 'volMute' : 'volume', onInput: v => { state.volume = v; state.muted = v === 0; } }),
    ),
    el('div', { style: { display: 'flex', justifyContent: 'space-between' } },
      el('div', { class: 'cc-sub', text: 'Brightness' }), el('div', { class: 'cc-sub', text: 'Sound' })),
  );
  panel.append(sliders);

  // macOS 27 headline feature: the Liquid Glass tint slider
  const lg = el('div', { class: 'cc-tile span cc-slider-tile' },
    el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' } },
      el('div', { class: 'cc-name', text: 'Liquid Glass' }),
      el('div', { class: 'cc-sub', text: state.lgTint < .25 ? 'Ultra Clear' : state.lgTint > .8 ? 'Fully Tinted' : 'Balanced' })),
    el('input', { type: 'range', class: 'slider', min: 0, max: 1, step: .01, value: state.lgTint,
      oninput: e => { state.lgTint = +e.target.value; document.documentElement.style.setProperty('--lg-tint', e.target.value); } }),
    el('div', { style: { display: 'flex', justifyContent: 'space-between' } },
      el('div', { class: 'cc-sub', text: 'Clear' }), el('div', { class: 'cc-sub', text: 'Tinted' })),
  );
  panel.append(lg);

  // Now Playing
  panel.append(el('button', { class: 'cc-tile span cc-row-btn', onclick: () => { hide(); wm.openApp('music'); } },
    el('div', { class: 'cc-btn' }, icon('music', 16)),
    el('div', {}, el('div', { class: 'cc-name', text: 'Music' }), el('div', { class: 'cc-sub', text: 'Not Playing' })),
    el('div', { class: 'spacer', style: { flex: 1 } }),
    icon('chevR', 14),
  ));
}

function tileRow(sym, on, sub, name, onClick) {
  const btn = el('button', { class: 'cc-btn' + (on ? ' on' : ''), onclick: e => { ripple(btn, e); onClick(); } }, icon(sym, 16));
  return el('div', { class: 'cc-toggle' }, btn,
    el('div', {}, el('div', { class: 'cc-name', text: name }), el('div', { class: 'cc-sub', text: sub })));
}

export { hide as hideControlCenter };
