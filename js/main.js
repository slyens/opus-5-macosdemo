/* ============================================================
   macOS 27 "Golden Gate" — boot sequence & global input
   ============================================================ */

import { $, $$, el, sleep } from './util.js';
import { state, applyTheme, watch } from './state.js';
import * as wm from './wm.js';
import { registerAllApps } from './apps/index.js';
import { initDock, updateTrash } from './dock.js';
import { initMenubar, lockScreen } from './menubar.js';
import { initDesktop } from './desktop.js';
import { initControlCenter, hideControlCenter } from './controlcenter.js';
import { initNotifCenter, hideNotifCenter } from './notifications.js';
import { initSpotlight, openSpotlight, close as closeSpotlight, spotlightOpen } from './spotlight.js';
import { initSiri, openSiri, close as closeSiri, siriOpen } from './siri.js';
import {
  initMissionControl, toggleMissionControl, hideMissionControl, missionControlOpen,
  initLaunchpad, toggleLaunchpad, hideLaunchpad, launchpadOpen,
  initSwitcher, cycleSwitcher, commitSwitcher, cancelSwitcher, switcherOpen,
} from './missioncontrol.js';
import { closeMenus, menusOpen } from './menus.js';
import { notify } from './dialogs.js';

/* ============================================================
   Boot
   ============================================================ */
async function boot() {
  applyTheme();
  const bar = $('.boot-bar i');
  const steps = [12, 28, 46, 63, 78, 92, 100];
  for (const s of steps) { bar.style.width = `${s}%`; await sleep(150 + Math.random() * 130); }
  await sleep(260);
  $('#boot').classList.add('out');
  await sleep(500);
  $('#boot').classList.add('hidden');
  showLogin();
}

function showLogin() {
  const login = $('#login');
  login.classList.remove('hidden', 'out');
  applyTheme();
  const pw = $('.lu-pw');
  setTimeout(() => pw.focus(), 200);

  $('.lu-form').onsubmit = e => {
    e.preventDefault();
    enterDesktop();
  };
  $('#lg-sleep').onclick = () => { $('.login-bg').style.filter = 'blur(28px) brightness(.1)'; setTimeout(() => $('.login-bg').style.filter = '', 1400); };
  $('#lg-restart').onclick = () => location.reload();
  $('#lg-shutdown').onclick = () => { document.body.innerHTML = ''; document.body.style.background = '#000'; };
}

let started = false;
async function enterDesktop() {
  const login = $('#login'), screen = $('#screen');
  login.classList.add('out');
  setTimeout(() => login.classList.add('hidden'), 500);
  screen.classList.remove('hidden');
  screen.classList.add('boot-in');
  setTimeout(() => screen.classList.remove('boot-in'), 700);

  if (started) return;
  started = true;
  startSystem();
}

function startSystem() {
  registerAllApps();
  initMenubar();
  initDock();
  initDesktop();
  initControlCenter();
  initNotifCenter();
  initSpotlight();
  initSiri();
  initMissionControl();
  initLaunchpad();
  initSwitcher();
  applyTheme();
  watch('*', applyTheme);
  updateTrash();

  setTimeout(() => notify({
    app: 'Tips', title: 'Welcome to macOS 27',
    body: 'Press ⌘Space for Spotlight, F4 for Launchpad, or ⌃↑ for Mission Control.',
    icon: 'icons/Tips.png', timeout: 9000,
  }), 2000);
}

/* ============================================================
   Global keyboard
   ============================================================ */
const isTyping = e => {
  const t = e.target;
  return t.matches?.('input, textarea, [contenteditable="true"]');
};

window.addEventListener('keydown', e => {
  const meta = e.metaKey || e.ctrlKey;
  const k = e.key;

  // Cmd-Tab
  if (meta && k === 'Tab') { e.preventDefault(); cycleSwitcher(e.shiftKey); return; }
  if (switcherOpen()) {
    if (k === 'Escape') { e.preventDefault(); return cancelSwitcher(); }
    if (k === '`') { e.preventDefault(); return cycleSwitcher(e.shiftKey); }
  }

  // Escape closes overlays
  if (k === 'Escape') {
    if (menusOpen()) return closeMenus();
    if (launchpadOpen()) { e.preventDefault(); return hideLaunchpad(); }
    if (missionControlOpen()) { e.preventDefault(); return hideMissionControl(); }
    if (siriOpen()) { e.preventDefault(); return closeSiri(); }
    if (spotlightOpen()) { e.preventDefault(); return closeSpotlight(); }
  }

  // Spotlight
  if (meta && k === ' ') { e.preventDefault(); return openSpotlight(); }
  // Siri
  if (meta && e.altKey && (k === 's' || k === 'S')) { e.preventDefault(); return openSiri(); }

  if (isTyping(e) && !meta) return;

  // Mission Control / Launchpad
  if (e.ctrlKey && k === 'ArrowUp') { e.preventDefault(); return toggleMissionControl(); }
  if (k === 'F3') { e.preventDefault(); return toggleMissionControl(); }
  if (k === 'F4') { e.preventDefault(); return toggleLaunchpad(); }

  // media keys
  if (k === 'F1') { e.preventDefault(); state.brightness = Math.max(.1, state.brightness - .1); return; }
  if (k === 'F2') { e.preventDefault(); state.brightness = Math.min(1, state.brightness + .1); return; }
  if (k === 'F10') { e.preventDefault(); state.muted = !state.muted; return; }
  if (k === 'F11') { e.preventDefault(); state.volume = Math.max(0, state.volume - .1); state.muted = state.volume === 0; return; }
  if (k === 'F12') { e.preventDefault(); state.volume = Math.min(1, state.volume + .1); state.muted = false; return; }

  const win = wm.focusedWindow();

  if (meta) {
    const lower = k.toLowerCase();
    if (lower === 'w' && win) { e.preventDefault(); return wm.closeWindow(win); }
    if (lower === 'm' && win && !e.shiftKey) { e.preventDefault(); return wm.minimize(win); }
    if (lower === 'q') {
      const app = wm.focusedApp();
      if (app) { e.preventDefault(); return wm.quitApp(app); }
    }
    if (lower === 'h' && win) { e.preventDefault(); return wm.windowsOf(win.appId).forEach(wm.minimize); }
    if (lower === 'n' && win && !isTyping(e)) { e.preventDefault(); return wm.openApp(win.appId, { forceNew: true }); }
    if (lower === 'f' && e.ctrlKey && win) { e.preventDefault(); return wm.toggleFullscreen(win); }
    // ⌃⌥ arrows tile
    if (e.ctrlKey && e.altKey && win) {
      if (k === 'ArrowLeft')  { e.preventDefault(); return wm.tile(win, 'left'); }
      if (k === 'ArrowRight') { e.preventDefault(); return wm.tile(win, 'right'); }
      if (k === 'Enter')      { e.preventDefault(); return wm.tile(win, 'full'); }
    }
  }
  if (e.ctrlKey && e.altKey && win) {
    if (k === 'ArrowLeft')  { e.preventDefault(); return wm.tile(win, 'left'); }
    if (k === 'ArrowRight') { e.preventDefault(); return wm.tile(win, 'right'); }
    if (k === 'Enter')      { e.preventDefault(); return wm.tile(win, 'full'); }
  }
  if (e.ctrlKey && meta && k.toLowerCase() === 'q') { e.preventDefault(); return lockScreen(); }
}, true);

/* click on desktop closes transient overlays */
document.addEventListener('pointerdown', e => {
  if (e.target.closest('#control-center, .mb-status')) return;
  hideControlCenter?.();
}, true);

window.addEventListener('error', e => console.error('[macOS27]', e.message, e.filename, e.lineno));

/* go */
boot();

/* expose for debugging in the console */
window.macOS = { wm, state, fs: () => import('./fs.js'), notify };
