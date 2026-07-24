/* ============================================================
   Menu bar: Apple menu · per-app menus · status items · clock
   ============================================================ */

import { $, el, icon, iconURL, fmtTime, fmtMenuDate, clamp, trackGlass } from './util.js';
import { state, watch, resetState } from './state.js';
import * as wm from './wm.js';
import { openMenuFrom, closeMenus, menusOpen } from './menus.js';
import { toggleControlCenter } from './controlcenter.js';
import { toggleNotifCenter } from './notifications.js';
import { alertDialog, confirmDialog } from './dialogs.js';
import { openSpotlight } from './spotlight.js';
import { openSiri } from './siri.js';
import { showMissionControl } from './missioncontrol.js';

let menusEl, statusEl, clockEl;

export function initMenubar() {
  menusEl  = $('#app-menus');
  statusEl = $('#mb-status');
  trackGlass($('#menubar'));

  $('.mb-apple').addEventListener('click', e => openMenuFrom(e.currentTarget, appleMenu()));
  $('.mb-apple').addEventListener('pointerenter', e => { if (menusOpen()) openMenuFrom(e.currentTarget, appleMenu(), { force: true }); });

  renderStatus();
  renderAppMenus();
  wm.onChange(renderAppMenus);
  watch('*', k => { if (['battery','charging','wifi','bluetooth','dnd','muted','volume','clock24','showSeconds'].includes(k)) renderStatus(); });
  document.addEventListener('notif:changed', () => {});

  tick(); setInterval(tick, 1000);
  // battery drift, for realism
  setInterval(() => {
    if (state.charging) state.battery = Math.min(100, state.battery + 1);
    else if (Math.random() < 0.35) state.battery = Math.max(3, state.battery - 1);
  }, 45000);
}

function tick() {
  if (!clockEl) return;
  const d = new Date();
  let t;
  if (state.clock24) t = `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}${state.showSeconds ? ':' + String(d.getSeconds()).padStart(2,'0') : ''}`;
  else t = fmtTime(d, state.showSeconds);
  clockEl.textContent = `${fmtMenuDate(d)}  ${t}`;
  const lt = $('.lc-time'), ld = $('.lc-day');
  if (lt) { lt.textContent = fmtTime(d); ld.textContent = fmtMenuDate(d); }
}

/* ============================================================
   Apple menu
   ============================================================ */
function appleMenu() {
  const fa = wm.focusedApp();
  return [
    { label: 'About This Mac', action: showAboutMac },
    '-',
    { label: 'System Settings…', img: iconURL('System Settings'), action: () => wm.openApp('settings') },
    { label: 'App Store…', img: iconURL('App Store'), action: () => wm.openApp('appstore') },
    '-',
    { label: 'Recent Items', submenu: () => {
        const r = wm.runningApps().map(id => wm.getApp(id)).filter(Boolean);
        return r.length ? r.map(a => ({ label: a.name, img: iconURL(a.icon || a.name), action: () => wm.openApp(a.id) }))
                        : [{ label: 'None', disabled: true }];
      } },
    '-',
    { label: 'Force Quit…', key: '⌥⌘⎋', action: forceQuitPanel },
    '-',
    { label: 'Sleep', action: () => sleepScreen() },
    { label: 'Restart…', action: async () => { if (await confirmDialog({ title: 'Are you sure you want to restart your computer now?', ok: 'Restart' })) location.reload(); } },
    { label: 'Shut Down…', action: async () => { if (await confirmDialog({ title: 'Are you sure you want to shut down your computer now?', ok: 'Shut Down' })) shutDown(); } },
    '-',
    { label: 'Lock Screen', key: '⌃⌘Q', action: () => lockScreen() },
    { label: `Log Out ${state.username}…`, key: '⇧⌘Q', action: () => lockScreen() },
  ];
}

async function showAboutMac() {
  await alertDialog({
    icon: iconURL('Finder'),
    title: 'macOS Golden Gate',
    body: `Version 27.0\n\nMacBook Pro (16-inch, 2026)\nChip  Apple M5 Max\nMemory  64 GB\nSerial  GG27${Math.random().toString(36).slice(2, 8).toUpperCase()}\n\n© 2026 — an HTML re-creation.`,
    ok: 'OK',
  });
}

function forceQuitPanel() {
  const running = wm.runningApps();
  if (!running.length) return alertDialog({ title: 'No applications are running.', ok: 'OK' });
  import('./dialogs.js').then(async () => {
    const list = running.map(id => wm.getApp(id)?.name).filter(Boolean).join('\n');
    if (await confirmDialog({ title: 'Force Quit Applications', body: `Currently running:\n\n${list}\n\nForce quit all?`, ok: 'Force Quit All', danger: true }))
      running.forEach(id => wm.quitApp(id));
  });
}

export function lockScreen() {
  closeMenus();
  const login = $('#login'), screen = $('#screen');
  login.classList.remove('hidden', 'out');
  screen.classList.add('hidden');
  const pw = $('.lu-pw'); pw.value = ''; setTimeout(() => pw.focus(), 100);
}
export function sleepScreen() {
  closeMenus();
  const s = $('#screen');
  s.style.transition = 'opacity .5s'; s.style.opacity = '0';
  const wake = () => {
    s.style.opacity = '1';
    document.removeEventListener('pointerdown', wake);
    document.removeEventListener('keydown', wake);
    setTimeout(lockScreen, 400);
  };
  setTimeout(() => { document.addEventListener('pointerdown', wake); document.addEventListener('keydown', wake); }, 600);
}
function shutDown() {
  document.body.innerHTML = '';
  document.body.style.background = '#000';
}

/* ============================================================
   Per-app menus
   ============================================================ */
function renderAppMenus() {
  const appId = wm.focusedApp() || 'finder';
  const app = wm.getApp(appId) || wm.getApp('finder');
  if (!app) return;
  if (menusEl.dataset.app === app.id && menusEl.children.length) return;
  menusEl.dataset.app = app.id;
  menusEl.textContent = '';

  const win = wm.focusedWindow();
  const custom = (typeof app.menus === 'function' ? app.menus(win) : app.menus) || {};
  const spec = { [app.name]: appMenuFor(app), ...defaultMenus(app, win), ...custom };
  // preserve intended order: app name first, then custom keys, then the rest
  const order = [app.name, ...Object.keys(custom), 'File', 'Edit', 'View', 'Window', 'Help'];
  const seen = new Set();

  for (const name of order) {
    if (seen.has(name) || !spec[name]) continue;
    seen.add(name);
    const btn = el('button', { class: 'mb-item' + (name === app.name ? ' mb-title' : ''), text: name });
    const build = () => (typeof spec[name] === 'function' ? spec[name]() : spec[name]);
    btn.addEventListener('click', () => openMenuFrom(btn, build()));
    btn.addEventListener('pointerenter', () => { if (menusOpen()) openMenuFrom(btn, build(), { force: true }); });
    menusEl.append(btn);
  }
}

function appMenuFor(app) {
  return [
    { label: `About ${app.name}`, action: () => alertDialog({ icon: iconURL(app.icon || app.name), title: app.name, body: app.about || `Version 27.0\n\nPart of macOS Golden Gate.`, ok: 'OK' }) },
    '-',
    { label: 'Settings…', key: '⌘,', action: () => app.settings ? app.settings() : wm.openApp('settings') },
    '-',
    { label: 'Hide ' + app.name, key: '⌘H', action: () => wm.windowsOf(app.id).forEach(wm.minimize) },
    { label: 'Hide Others', key: '⌥⌘H', action: () => [...wm.windows.values()].filter(w => w.appId !== app.id && !w.minimized).forEach(wm.minimize) },
    { label: 'Show All', action: () => [...wm.windows.values()].filter(w => w.minimized).forEach(wm.unminimize) },
    '-',
    { label: `Quit ${app.name}`, key: '⌘Q', disabled: !wm.windowsOf(app.id).length, action: () => wm.quitApp(app.id) },
  ];
}

function defaultMenus(app, win) {
  return {
    File: [
      { label: 'New Window', key: '⌘N', action: () => wm.openApp(app.id, { forceNew: app.singleton === false }) },
      '-',
      { label: 'Close Window', key: '⌘W', disabled: !win, action: () => win && wm.closeWindow(win) },
    ],
    Edit: [
      { label: 'Undo', key: '⌘Z', action: () => document.execCommand('undo') },
      { label: 'Redo', key: '⇧⌘Z', action: () => document.execCommand('redo') },
      '-',
      { label: 'Cut', key: '⌘X', action: () => document.execCommand('cut') },
      { label: 'Copy', key: '⌘C', action: () => document.execCommand('copy') },
      { label: 'Paste', key: '⌘V', action: () => document.execCommand('paste') },
      { label: 'Select All', key: '⌘A', action: () => document.execCommand('selectAll') },
    ],
    View: [
      { label: 'Enter Full Screen', key: '⌃⌘F', disabled: !win, action: () => win && wm.toggleFullscreen(win) },
      '-',
      { label: 'Show Menu Bar Background', checked: state.menubarStyle === 'glass', action: () => state.menubarStyle = state.menubarStyle === 'glass' ? 'clear' : 'glass' },
    ],
    Window: () => {
      const all = [...wm.windows.values()].filter(w => !w.closed);
      return [
        { label: 'Minimize', key: '⌘M', disabled: !win, action: () => win && wm.minimize(win) },
        { label: 'Zoom', disabled: !win, action: () => win && wm.toggleZoom(win) },
        '-',
        { label: 'Move & Resize', disabled: !win, submenu: [
          { label: 'Left', key: '⌃⌥←', action: () => wm.tile(win, 'left') },
          { label: 'Right', key: '⌃⌥→', action: () => wm.tile(win, 'right') },
          { label: 'Top', action: () => wm.tile(win, 'top') },
          { label: 'Bottom', action: () => wm.tile(win, 'bottom') },
          '-',
          { label: 'Top Left', action: () => wm.tile(win, 'tl') },
          { label: 'Top Right', action: () => wm.tile(win, 'tr') },
          { label: 'Bottom Left', action: () => wm.tile(win, 'bl') },
          { label: 'Bottom Right', action: () => wm.tile(win, 'br') },
          '-',
          { label: 'Fill', key: '⌃⌥↩', action: () => wm.tile(win, 'full') },
        ] },
        '-',
        { label: 'Bring All to Front', action: () => wm.windowsOf(app.id).forEach(wm.focus) },
        '-',
        ...(all.length ? all.map(w => ({ label: w.title, checked: w === win, img: iconURL(wm.getApp(w.appId)?.icon || wm.getApp(w.appId)?.name || 'Finder'), action: () => { if (w.minimized) wm.unminimize(w); else wm.focus(w); } })) : [{ label: 'No Windows', disabled: true }]),
      ];
    },
    Help: [
      { label: `${app.name} Help`, action: () => alertDialog({ icon: iconURL(app.icon || app.name), title: `${app.name} Help`, body: app.help || 'Everything in this re-creation is interactive. Explore.', ok: 'OK' }) },
      '-',
      { label: 'Keyboard Shortcuts', action: () => alertDialog({ title: 'Keyboard Shortcuts', body: '⌘Space  Spotlight\n⌘Tab  Switch apps\n⌘W  Close window\n⌘Q  Quit app\n⌘M  Minimize\n⌃⌘F  Full screen\n⌃↑  Mission Control\nF4  Launchpad\n⌃⌥←/→  Tile window', ok: 'OK' }) },
    ],
  };
}

/* ============================================================
   Status items
   ============================================================ */
function statusItem(content, opts = {}) {
  const b = el('button', { class: 'mb-item mb-status', title: opts.title || '' });
  b.append(content);
  if (opts.onClick) b.addEventListener('click', () => opts.onClick(b));
  return b;
}

function renderStatus() {
  if (!statusEl) return;
  const keep = statusEl.querySelector('.mb-clock');
  statusEl.textContent = '';

  // Battery
  const pct = clamp(state.battery, 0, 100);
  const fill = el('div', { class: 'batt-fill' + (state.charging ? ' charging' : pct <= 20 ? ' low' : ''), style: { width: `${pct}%` } });
  const batt = el('div', { class: 'mb-battery' },
    el('span', { text: `${Math.round(pct)}%`, style: { fontSize: '12px', opacity: '.9' } }),
    el('div', { class: 'batt-shell' }, fill),
  );
  statusEl.append(statusItem(batt, { title: `Battery ${Math.round(pct)}%`, onClick: b => openMenuFrom(b, [
    { header: 'Battery' },
    { label: `${Math.round(pct)}% ${state.charging ? '— Charging' : 'remaining'}`, disabled: true },
    { label: state.charging ? 'Unplug Power Adapter' : 'Plug In Power Adapter', action: () => state.charging = !state.charging },
    '-',
    { label: 'Low Power Mode', checked: state.lowPower, action: () => state.lowPower = !state.lowPower },
    { label: 'Battery Settings…', action: () => wm.openApp('settings', { args: { pane: 'battery' } }) },
  ], { align: 'right' }) }));

  // Wi-Fi
  const wifiIco = icon('wifi', 17);
  wifiIco.style.opacity = state.wifi ? '1' : '.35';
  statusEl.append(statusItem(wifiIco, { title: 'Wi-Fi', onClick: b => openMenuFrom(b, [
    { header: 'Wi-Fi' },
    { label: state.wifi ? 'Wi-Fi: On' : 'Wi-Fi: Off', action: () => state.wifi = !state.wifi },
    '-',
    ...(state.wifi ? [
      { header: 'Networks' },
      ...['Golden Gate 5G', 'Bay Bridge', 'Sausalito Guest', 'Presidio-2.4'].map(n => ({
        label: n, checked: state.wifiNetwork === n, action: () => { state.wifiNetwork = n; state.wifi = true; },
      })),
      '-',
    ] : []),
    { label: 'Wi-Fi Settings…', action: () => wm.openApp('settings', { args: { pane: 'wifi' } }) },
  ], { align: 'right' }) }));

  // Bluetooth
  const btI = icon('bt', 16); btI.style.opacity = state.bluetooth ? '1' : '.35';
  statusEl.append(statusItem(btI, { title: 'Bluetooth', onClick: b => openMenuFrom(b, [
    { header: 'Bluetooth' },
    { label: state.bluetooth ? 'Bluetooth: On' : 'Bluetooth: Off', action: () => state.bluetooth = !state.bluetooth },
    '-',
    { label: 'AirPods Pro', checked: state.bluetooth, disabled: !state.bluetooth },
    { label: 'Magic Trackpad', checked: state.bluetooth, disabled: !state.bluetooth },
    '-',
    { label: 'Bluetooth Settings…', action: () => wm.openApp('settings', { args: { pane: 'bluetooth' } }) },
  ], { align: 'right' }) }));

  // Search
  statusEl.append(statusItem(icon('search', 16), { title: 'Spotlight Search', onClick: () => openSpotlight() }));

  // Siri
  const orb = el('div', { style: { width: '15px', height: '15px', borderRadius: '50%', background: 'conic-gradient(from 0deg,#ff375f,#ff9f0a,#32d74b,#0a84ff,#bf5af2,#ff375f)' } });
  statusEl.append(statusItem(orb, { title: 'Siri', onClick: () => openSiri() }));

  // Control Center
  const cc = el('div', { html: '<svg viewBox="0 0 16 16" width="16" height="16"><rect x="2" y="2.4" width="12" height="4.6" rx="2.3" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="5.4" cy="4.7" r="1.4" fill="currentColor"/><rect x="2" y="9" width="12" height="4.6" rx="2.3" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="10.6" cy="11.3" r="1.4" fill="currentColor"/></svg>' });
  statusEl.append(statusItem(cc, { title: 'Control Center', onClick: b => toggleControlCenter(b) }));

  // Clock
  clockEl = keep || el('span', { class: 'mb-clock' });
  statusEl.append(statusItem(clockEl, { title: 'Notification Center', onClick: () => toggleNotifCenter() }));
  tick();
}

export { renderAppMenus, renderStatus };
