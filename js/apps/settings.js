/* ============================================================
   System Settings — every control mutates real system state
   ============================================================ */

import { el, icon, iconURL, clamp } from '../util.js';
import { state, resetState, applyTheme } from '../state.js';
import * as wm from '../wm.js';
import { confirmDialog, notify, alertDialog } from '../dialogs.js';

const WALLPAPERS = [
  'Sonoma','Radial-Sky-Blue','Mac-Blue','Mac-Purple','Mac-Pink','Mac-Yellow',
  'iMac-Blue','iMac-Green','iMac-Orange','iMac-Pink','iMac-Purple','iMac-Silver','iMac-Yellow',
];
const ACCENTS = [
  ['blue','#0a84ff'],['purple','#bf5af2'],['pink','#ff375f'],['red','#ff453a'],
  ['orange','#ff9f0a'],['yellow','#ffd60a'],['green','#32d74b'],['graphite','#98989d'],
];

const PANES = [
  { header: '' },
  { id: 'account', label: 'Daniel Farina', sym: 'person', tint: '#8e8e93', big: true },
  { header: '' },
  { id: 'wifi',       label: 'Wi-Fi',            sym: 'wifi',   tint: '#0a84ff' },
  { id: 'bluetooth',  label: 'Bluetooth',        sym: 'bt',     tint: '#0a84ff' },
  { id: 'network',    label: 'Network',          sym: 'globe',  tint: '#0a84ff' },
  { header: '' },
  { id: 'general',    label: 'General',          sym: 'gear',   tint: '#8e8e93' },
  { id: 'appearance', label: 'Appearance',       sym: 'brush',  tint: '#1c1c1e' },
  { id: 'wallpaper',  label: 'Wallpaper',        sym: 'photo',  tint: '#5ac8fa' },
  { id: 'dock',       label: 'Desktop & Dock',   sym: 'window', tint: '#1c1c1e' },
  { id: 'display',    label: 'Displays',         sym: 'screen', tint: '#0a84ff' },
  { id: 'sound',      label: 'Sound',            sym: 'volume', tint: '#ff375f' },
  { id: 'focus',      label: 'Focus',            sym: 'moon',   tint: '#5e5ce6' },
  { id: 'notif',      label: 'Notifications',    sym: 'bell',   tint: '#ff453a' },
  { header: '' },
  { id: 'battery',    label: 'Battery',          sym: 'bolt',   tint: '#32d74b' },
  { id: 'privacy',    label: 'Privacy & Security', sym: 'hand', tint: '#0a84ff' },
  { id: 'keyboard',   label: 'Keyboard',         sym: 'keyboard', tint: '#8e8e93' },
  { id: 'about',      label: 'About',            sym: 'info',   tint: '#8e8e93' },
];

export const settingsApp = {
  id: 'settings', name: 'System Settings', icon: 'System Settings',
  width: 880, height: 620, minWidth: 620, minHeight: 400,
  help: 'These are live controls. Appearance, accent, wallpaper, the Liquid Glass tint slider and every Dock option change the running system immediately.',
  render(win, body, args) { return buildSettings(win, body, args); },
  onArgs(win, args) { if (args?.pane) win.api?.go(args.pane); },
};

function buildSettings(win, body, args = {}) {
  let pane = args.pane || 'appearance';
  const sidebar = el('div', { class: 'sidebar' });
  const content = el('div', { class: 'content scroll st-content' });
  body.append(sidebar, content);

  const searchI = el('input', { class: 'field', placeholder: 'Search', style: { width: '100%', marginBottom: '6px' } });
  searchI.addEventListener('keydown', e => e.stopPropagation());
  searchI.addEventListener('input', () => drawSidebar(searchI.value));

  function drawSidebar(q = '') {
    sidebar.textContent = '';
    sidebar.append(searchI);
    for (const p of PANES) {
      if (p.header !== undefined) { if (!q) sidebar.append(el('div', { style: { height: '10px' } })); continue; }
      if (q && !p.label.toLowerCase().includes(q.toLowerCase())) continue;
      const item = wm.sidebarItem({ label: p.label, sym: p.sym, tint: p.tint, on: pane === p.id, onClick: () => api.go(p.id) });
      if (p.big) { item.style.height = '44px'; item.querySelector('.sb-ico').style.cssText = 'width:30px;height:30px;border-radius:50%;background:linear-gradient(145deg,var(--accent),color-mix(in srgb,var(--accent) 55%,#000));color:#fff'; }
      sidebar.append(item);
    }
  }

  /* ---------- builders ---------- */
  const group = (title, ...rows) => el('div', { class: 'st-group' },
    title ? el('div', { class: 'st-gtitle', text: title }) : null,
    el('div', { class: 'st-box' }, ...rows.filter(Boolean)));
  const row = (label, control, sub) => el('div', { class: 'st-row' },
    el('div', {}, el('div', { class: 'st-label', text: label }), sub ? el('div', { class: 'st-sub', text: sub }) : null),
    el('div', { class: 'st-ctl' }, control));
  const toggle = (key, onChange) => {
    const t = el('button', { class: 'switch', role: 'switch', 'aria-checked': String(!!state[key]) });
    t.addEventListener('click', () => { state[key] = !state[key]; t.setAttribute('aria-checked', String(!!state[key])); onChange?.(state[key]); });
    return t;
  };
  const slider = (key, min, max, step, onInput) => el('input', { type: 'range', class: 'slider', min, max, step, value: state[key], style: { width: '190px' },
    oninput: e => { state[key] = +e.target.value; onInput?.(+e.target.value); } });
  const select = (key, options, onChange) => {
    const s = el('select', { class: 'field', style: { minWidth: '130px' } });
    for (const [v, l] of options) s.append(el('option', { value: v, text: l, selected: state[key] === v }));
    s.addEventListener('change', () => { state[key] = s.value; onChange?.(s.value); });
    return s;
  };

  /* ---------- panes ---------- */
  const RENDER = {
    appearance: () => [
      title('Appearance'),
      group('', el('div', { class: 'st-row col' },
        el('div', { class: 'st-label', text: 'Appearance' }),
        el('div', { class: 'st-themes' },
          ...[['light','Light'],['dark','Dark'],['auto','Auto']].map(([v, l]) =>
            el('button', { class: 'st-theme' + (state.theme === v ? ' on' : ''), onclick: () => { state.theme = v === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : v; drawContent(); } },
              el('div', { class: 'st-swatch ' + v }), el('span', { text: l }))))),
      ),
      group('', el('div', { class: 'st-row col' },
        el('div', { class: 'st-label', text: 'Accent colour' }),
        el('div', { class: 'st-accents' }, ...ACCENTS.map(([id, c]) =>
          el('button', { class: 'st-dot' + (state.accent === id ? ' on' : ''), style: { background: c }, title: id, onclick: () => { state.accent = id; drawContent(); } }))),
      )),
      group('Liquid Glass',
        el('div', { class: 'st-row col' },
          el('div', { class: 'st-sub', text: 'macOS 27 lets you set Liquid Glass anywhere from ultra clear to fully tinted.' }),
          el('div', { class: 'st-lgrow' },
            el('span', { class: 'st-sub', text: 'Clear' }),
            el('input', { type: 'range', class: 'slider', min: 0, max: 1, step: .01, value: state.lgTint, style: { flex: 1 },
              oninput: e => { state.lgTint = +e.target.value; document.documentElement.style.setProperty('--lg-tint', e.target.value); lgLabel.textContent = labelFor(+e.target.value); } }),
            el('span', { class: 'st-sub', text: 'Tinted' })),
          lgLabel = el('div', { class: 'st-label', style: { textAlign: 'center' }, text: labelFor(state.lgTint) })),
        row('Reduce transparency', toggle('transparency') && (() => { const t = el('button', { class: 'switch', role: 'switch', 'aria-checked': String(!state.transparency) }); t.onclick = () => { state.transparency = !state.transparency; t.setAttribute('aria-checked', String(!state.transparency)); }; return t; })(), 'Replaces the glass material with a solid background.'),
        row('Reduce motion', toggle('reduceMotion'), 'Turns off the genie effect and dock bounce.'),
      ),
      group('Menu Bar',
        row('Menu bar background', select('menubarStyle', [['glass','Liquid Glass'],['clear','Transparent']]), 'Tahoe made the menu bar transparent by default.'),
        row('Show seconds', toggle('showSeconds')),
        row('24-hour time', toggle('clock24')),
      ),
    ],

    wallpaper: () => [
      title('Wallpaper'),
      el('div', { class: 'st-gtitle', text: 'Dynamic Desktop' }),
      el('div', { class: 'st-wallgrid' }, ...WALLPAPERS.map(w => {
        const src = `wallpapers/${w}.jpg`;
        return el('button', { class: 'st-wall' + (state.wallpaper === src ? ' on' : ''), onclick: () => { state.wallpaper = src; applyTheme(); drawContent(); } },
          el('img', { src, loading: 'lazy' }), el('span', { text: w.replace(/-/g, ' ') }));
      })),
      group('Options',
        row('Show on all Spaces', toggle('wallAllSpaces')),
        row('Auto-rotate every hour', toggle('wallRotate'), 'Cycles through the installed wallpapers.'),
      ),
    ],

    dock: () => [
      title('Desktop & Dock'),
      group('Dock',
        row('Size', slider('dockSize', 32, 76, 1, () => import('../dock.js').then(d => d.renderDock()))),
        row('Magnification', toggle('dockMagnify')),
        row('Magnified size', slider('dockMagnifySize', 56, 118, 1)),
        row('Position on screen', select('dockPos', [['bottom','Bottom'],['left','Left'],['right','Right']], () => applyTheme())),
        row('Automatically hide and show the Dock', toggle('dockAutohide')),
        row('Show recent applications in Dock', toggle('dockRecents')),
      ),
      group('Desktop & Stage Manager',
        row('Stage Manager', toggle('stageManager')),
        row('Show items on Desktop', toggle('showDesktopItems')),
      ),
      group('Windows',
        row('Tiled windows have margins', toggle('tileMargins')),
        row('Drag windows to screen edges to tile', toggle('edgeTile'), 'Drag a window to any edge to see the snap preview.'),
      ),
    ],

    wifi: () => [
      title('Wi-Fi'),
      group('', row('Wi-Fi', toggle('wifi'), state.wifi ? `Connected to ${state.wifiNetwork}` : 'Off')),
      state.wifi ? group('Known Networks',
        ...['Golden Gate 5G','Bay Bridge','Sausalito Guest','Presidio-2.4'].map(n =>
          el('button', { class: 'st-row st-clickable', onclick: () => { state.wifiNetwork = n; drawContent(); notify({ app: 'System Settings', title: 'Wi-Fi', body: `Connected to ${n}` }); } },
            el('div', { class: 'row', style: { gap: '9px' } }, icon('wifi', 16), el('div', { class: 'st-label', text: n })),
            el('div', { class: 'st-ctl' }, state.wifiNetwork === n ? el('span', { class: 'st-sub', text: 'Connected' }) : icon('lock', 13))))) : null,
    ],
    bluetooth: () => [
      title('Bluetooth'),
      group('', row('Bluetooth', toggle('bluetooth'), state.bluetooth ? 'Discoverable as “golden-gate”' : 'Off')),
      state.bluetooth ? group('My Devices',
        ...[['AirPods Pro','Connected'],['Magic Trackpad','Connected'],['Magic Keyboard','Not Connected']].map(([n, s]) =>
          row(n, el('span', { class: 'st-sub', text: s })))) : null,
    ],
    network: () => [
      title('Network'),
      group('', row('Status', el('span', { class: 'st-sub', text: state.wifi ? 'Connected' : 'Not Connected' })),
        row('IP Address', el('span', { class: 'st-sub sel', text: '192.168.1.' + (7 + (state.wifiNetwork.length % 40)) })),
        row('Router', el('span', { class: 'st-sub sel', text: '192.168.1.1' })),
        row('DNS', el('span', { class: 'st-sub sel', text: '8.8.8.8, 1.1.1.1' }))),
    ],

    sound: () => [
      title('Sound'),
      group('Output',
        row('Output volume', slider('volume', 0, 1, .01, v => state.muted = v === 0)),
        row('Mute', toggle('muted')),
        row('Output device', el('span', { class: 'st-sub', text: state.bluetooth ? 'AirPods Pro' : 'MacBook Pro Speakers' })),
      ),
      group('Sound Effects',
        row('Alert volume', slider('alertVolume', 0, 1, .01)),
        row('Play sound on startup', toggle('startupSound')),
        row('Play user interface sound effects', toggle('uiSounds')),
      ),
    ],
    display: () => [
      title('Displays'),
      group('', row('Brightness', slider('brightness', .1, 1, .01, () => applyTheme())),
        row('Automatically adjust brightness', toggle('autoBrightness')),
        row('True Tone', toggle('trueTone')),
        row('Resolution', el('span', { class: 'st-sub', text: `${screen.width} × ${screen.height} (Retina)` })),
        row('Refresh rate', el('span', { class: 'st-sub', text: 'ProMotion — up to 120 Hz' }))),
    ],
    focus: () => [
      title('Focus'),
      group('', row('Do Not Disturb', toggle('dnd'), 'Silences notifications.'),
        row('Allow time-sensitive alerts', toggle('timeSensitive')),
        row('Share Focus status', toggle('shareFocus'))),
    ],
    notif: () => [
      title('Notifications'),
      group('', row('Allow notifications when the display is asleep', toggle('notifAsleep')),
        row('Show previews', select('notifPreviews', [['always','Always'],['unlocked','When Unlocked'],['never','Never']]))),
      group('Application Notifications',
        ...['Mail','Messages','Calendar','Reminders','FaceTime'].map(n =>
          el('div', { class: 'st-row' }, el('div', { class: 'row', style: { gap: '10px' } },
            el('img', { src: iconURL(n), style: { width: '26px', height: '26px' } }), el('div', { class: 'st-label', text: n })),
            el('div', { class: 'st-ctl' }, el('span', { class: 'st-sub', text: 'Banners' }))))),
    ],
    battery: () => [
      title('Battery'),
      group('', row('Battery level', el('div', { class: 'row', style: { gap: '10px' } },
        el('div', { style: { width: '150px', height: '8px', borderRadius: '4px', background: 'var(--field)', overflow: 'hidden' } },
          el('div', { style: { height: '100%', width: `${state.battery}%`, background: state.charging ? '#32d74b' : state.battery <= 20 ? '#ff453a' : 'var(--text)' } })),
        el('span', { class: 'st-sub', text: `${Math.round(state.battery)}%` }))),
        row('Power source', el('span', { class: 'st-sub', text: state.charging ? 'Power Adapter' : 'Battery' })),
        row('Simulate charging', toggle('charging')),
        row('Low Power Mode', toggle('lowPower'))),
      group('Battery Health', row('Condition', el('span', { class: 'st-sub', text: 'Normal' })), row('Maximum capacity', el('span', { class: 'st-sub', text: '98%' }))),
    ],
    keyboard: () => [
      title('Keyboard'),
      group('', row('Key repeat rate', slider('keyRepeat', 0, 1, .01)),
        row('Delay until repeat', slider('keyDelay', 0, 1, .01)),
        row('Keyboard brightness', slider('kbBrightness', 0, 1, .01))),
      group('Shortcuts',
        ...[['Spotlight','⌘Space'],['Mission Control','⌃↑'],['Launchpad','F4'],['Switch apps','⌘Tab'],['Tile left / right','⌃⌥← / →'],['Lock screen','⌃⌘Q']]
          .map(([l, k]) => row(l, el('span', { class: 'st-sub mono', text: k })))),
    ],
    privacy: () => [
      title('Privacy & Security'),
      group('', ...['Location Services','Contacts','Calendars','Photos','Camera','Microphone','Full Disk Access'].map(l =>
        el('button', { class: 'st-row st-clickable', onclick: () => notify({ app: 'System Settings', title: l, body: 'No applications have requested access.' }) },
          el('div', { class: 'st-label', text: l }), el('div', { class: 'st-ctl' }, icon('chevR', 13))))),
      group('Security',
        row('FileVault', el('span', { class: 'st-sub', text: 'On' })),
        row('Firewall', toggle('firewall')),
        row('Require password after sleep', toggle('requirePassword'))),
    ],
    general: () => [
      title('General'),
      group('', ...[['Software Update','macOS 27.0 — up to date'],['Storage','248 GB available of 1 TB'],['AirDrop & Handoff', state.airdrop === 'off' ? 'Off' : 'Contacts Only'],['Login Items','3 items'],['Language & Region','English (US)'],['Date & Time','Set automatically']]
        .map(([l, s]) => el('button', { class: 'st-row st-clickable', onclick: () => notify({ app: 'System Settings', title: l, body: s }) },
          el('div', {}, el('div', { class: 'st-label', text: l }), el('div', { class: 'st-sub', text: s })),
          el('div', { class: 'st-ctl' }, icon('chevR', 13))))),
      group('Reset',
        el('div', { class: 'st-row' },
          el('div', {}, el('div', { class: 'st-label', text: 'Reset all settings and files' }), el('div', { class: 'st-sub', text: 'Restores the original wallpaper, dock, filesystem and app data.' })),
          el('div', { class: 'st-ctl' }, el('button', { class: 'btn', text: 'Reset…', onclick: async () => {
            if (await confirmDialog({ title: 'Reset macOS 27?', body: 'All settings, files and app data will return to their defaults.', ok: 'Reset', danger: true })) resetState();
          } })))),
    ],
    account: () => [
      title('Apple Account'),
      el('div', { class: 'st-account' },
        el('div', { class: 'st-avatar', text: state.username[0] }),
        el('div', {}, el('div', { class: 'st-name', text: state.username }),
          el('div', { class: 'st-sub', text: 'daniel@icloud.com' }),
          el('div', { class: 'st-sub', text: 'iCloud+ · 2 TB' }))),
      group('', ...['iCloud','Media & Purchases','Family Sharing','Sign-In & Security','Payment & Shipping'].map(l =>
        el('button', { class: 'st-row st-clickable', onclick: () => notify({ app: 'System Settings', title: l, body: 'Signed in as daniel@icloud.com' }) },
          el('div', { class: 'st-label', text: l }), el('div', { class: 'st-ctl' }, icon('chevR', 13))))),
    ],
    about: () => [
      title('About'),
      el('div', { class: 'st-about' },
        el('img', { src: iconURL('Finder'), style: { width: '86px', height: '86px' } }),
        el('div', { class: 'st-name', text: 'MacBook Pro' }),
        el('div', { class: 'st-sub', text: '16-inch, 2026' })),
      group('', ...[['Chip','Apple M5 Max'],['Memory','64 GB'],['Startup disk','Macintosh HD'],['Serial number','GG27XKQ4M2'],['macOS','Golden Gate 27.0 (27A102)'],['Screen', `${screen.width} × ${screen.height}`],['Browser engine', navigator.userAgent.includes('Chrome') ? 'Blink' : navigator.userAgent.includes('Safari') ? 'WebKit' : 'Gecko']]
        .map(([l, v]) => row(l, el('span', { class: 'st-sub sel', text: v })))),
      el('div', { class: 'st-legal', text: '™ and © 2026. This is an HTML re-creation built for fun, not an Apple product.' }),
    ],
  };
  let lgLabel;
  const labelFor = v => v < .2 ? 'Ultra Clear' : v < .45 ? 'Clear' : v < .7 ? 'Balanced' : v < .9 ? 'Tinted' : 'Fully Tinted';
  const title = t => el('h1', { class: 'st-title', text: t });

  function drawContent() {
    content.textContent = '';
    const fn = RENDER[pane] || RENDER.general;
    const nodes = fn().filter(Boolean);
    content.append(...nodes);
    win.setTitle(PANES.find(p => p.id === pane)?.label || 'System Settings');
    drawSidebar(searchI.value);
    content.scrollTop = 0;
  }

  const api = { go(p) { pane = p; drawContent(); } };
  win.api = api;
  drawSidebar(); drawContent();
  return api;
}
