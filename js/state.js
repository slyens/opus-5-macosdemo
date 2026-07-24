/* ============================================================
   Persisted system state + tiny reactive store
   ============================================================ */

const KEY = 'macos27.state.v2';

const DEFAULTS = {
  theme: 'dark',
  accent: 'blue',
  wallpaper: 'wallpapers/Sonoma.jpg',
  lgTint: 0.55,          // macOS 27 Liquid Glass slider: 0 clear … 1 tinted
  transparency: true,
  menubarStyle: 'glass', // 'glass' | 'clear'
  dockSize: 52,
  dockMagnify: true,
  dockMagnifySize: 78,
  dockPos: 'bottom',
  dockAutohide: false,
  dockRecents: true,
  volume: 0.65,
  muted: false,
  brightness: 0.9,
  wifi: true,
  wifiNetwork: 'Golden Gate 5G',
  bluetooth: true,
  airdrop: 'contacts',
  dnd: false,
  stageManager: false,
  battery: 82,
  charging: false,
  clock24: false,
  showSeconds: false,
  reduceMotion: false,
  username: 'Daniel Farina',
  hostname: 'golden-gate',
  dockApps: ['finder','safari','mail','messages','maps','photos','facetime','calendar','notes','reminders','freeform','music','podcasts','appstore','settings','terminal','calculator'],
  notifications: [],
  spaces: 1,
  activeSpace: 0,
};

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS };
  } catch { return { ...DEFAULTS }; }
}

const listeners = new Map(); // key -> Set<fn>
const anyListeners = new Set();
let saveTimer = null;

const raw = load();

export const state = new Proxy(raw, {
  set(t, k, v) {
    if (t[k] === v) return true;
    const old = t[k];
    t[k] = v;
    listeners.get(k)?.forEach(fn => { try { fn(v, old); } catch (e) { console.error(e); } });
    anyListeners.forEach(fn => { try { fn(k, v, old); } catch (e) { console.error(e); } });
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 180);
    return true;
  },
});

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(raw)); } catch {}
}
export function watch(key, fn) {
  if (key === '*') { anyListeners.add(fn); return () => anyListeners.delete(fn); }
  if (!listeners.has(key)) listeners.set(key, new Set());
  listeners.get(key).add(fn);
  return () => listeners.get(key).delete(fn);
}
export function resetState() {
  localStorage.removeItem(KEY);
  localStorage.removeItem('macos27.fs.v1');
  localStorage.removeItem('macos27.apps.v1');
  location.reload();
}

/** Push all visual state into CSS custom properties / html attributes. */
export function applyTheme() {
  const r = document.documentElement;
  r.dataset.theme = state.theme;
  r.dataset.accent = state.accent;
  r.dataset.menubar = state.menubarStyle;
  r.dataset.dockpos = state.dockPos;
  r.dataset.transparency = state.transparency ? 'on' : 'off';
  r.style.setProperty('--lg-tint', state.lgTint);
  r.style.setProperty('--sz-dock', `${state.dockSize}px`);
  const wp = document.getElementById('wallpaper');
  if (wp) wp.style.backgroundImage = `url("${state.wallpaper}")`;
  const lb = document.querySelector('.login-bg');
  if (lb) lb.style.backgroundImage = `url("${state.wallpaper}")`;
  const scr = document.getElementById('screen');
  if (scr) scr.style.filter = state.brightness < 1 ? `brightness(${0.45 + state.brightness * 0.55})` : '';
  document.body.style.setProperty('--motion', state.reduceMotion ? '0' : '1');
}

/** Convenience: app-scoped persisted data buckets (Notes, Mail, …). */
const APPKEY = 'macos27.apps.v1';
let appData = (() => { try { return JSON.parse(localStorage.getItem(APPKEY)) || {}; } catch { return {}; } })();
let appTimer = null;
export function appStore(app, defaults) {
  if (!appData[app]) appData[app] = structuredClone(defaults);
  else appData[app] = { ...structuredClone(defaults), ...appData[app] };
  return appData[app];
}
export function saveApps() {
  clearTimeout(appTimer);
  appTimer = setTimeout(() => { try { localStorage.setItem(APPKEY, JSON.stringify(appData)); } catch {} }, 200);
}
