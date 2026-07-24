/* ============================================================
   Siri — intent matching over real system state
   ============================================================ */

import { $, el, fmtTime, fmtDate } from './util.js';
import { state } from './state.js';
import * as wm from './wm.js';
import * as fs from './fs.js';

let root, open = false;

export function initSiri() {
  root = $('#siri');
  root.addEventListener('pointerdown', e => { if (e.target === root) close(); });
}
export function openSiri() {
  if (open) return close();
  open = true;
  root.classList.remove('hidden');
  root.textContent = '';
  const text = el('div', { class: 'siri-text', text: 'What can I help you with?' });
  const input = el('input', { class: 'field siri-in', placeholder: 'Ask Siri…', spellcheck: 'false' });
  root.append(el('div', { class: 'siri-box' },
    el('div', { class: 'siri-orb' }), text,
    input,
    el('div', { class: 'siri-hint', text: 'Try “open Safari”, “what time is it”, “dark mode”, “battery”' }),
  ));
  input.focus();
  input.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Escape') return close();
    if (e.key !== 'Enter') return;
    const q = input.value.trim(); input.value = '';
    if (!q) return;
    text.textContent = '…';
    setTimeout(() => { text.textContent = respond(q); }, 420);
  });
}
export function close() { open = false; root.classList.add('hidden'); root.textContent = ''; }
export const siriOpen = () => open;

function respond(q) {
  const s = q.toLowerCase();

  const app = wm.appList().find(a => s.includes(a.name.toLowerCase()));
  if (/\b(open|launch|start|show)\b/.test(s) && app) { wm.openApp(app.id); setTimeout(close, 900); return `Opening ${app.name}.`; }
  if (/\b(quit|close)\b/.test(s) && app) { wm.quitApp(app.id); return `Closed ${app.name}.`; }

  if (/\btime\b/.test(s)) return `It's ${fmtTime()}.`;
  if (/\b(date|today)\b/.test(s)) return `Today is ${fmtDate()}.`;
  if (/\bbattery\b/.test(s)) return `Your battery is at ${Math.round(state.battery)}%${state.charging ? ' and charging' : ''}.`;
  if (/\bwi-?fi\b/.test(s)) { if (/\boff\b/.test(s)) { state.wifi = false; return 'Wi-Fi is off.' } if (/\bon\b/.test(s)) { state.wifi = true; return 'Wi-Fi is on.' } return state.wifi ? `Connected to ${state.wifiNetwork}.` : 'Wi-Fi is off.'; }
  if (/\bbluetooth\b/.test(s)) { state.bluetooth = !/\boff\b/.test(s); return `Bluetooth is ${state.bluetooth ? 'on' : 'off'}.`; }

  if (/\bdark\b/.test(s)) { state.theme = 'dark'; return 'Dark Mode is on.'; }
  if (/\blight\b/.test(s)) { state.theme = 'light'; return 'Light Mode is on.'; }
  if (/\b(brightness|dim)\b/.test(s)) { state.brightness = /\b(up|raise|brighter)\b/.test(s) ? 1 : 0.5; return `Brightness set to ${Math.round(state.brightness * 100)}%.`; }
  if (/\bvolume\b/.test(s)) {
    if (/\b(mute|off)\b/.test(s)) { state.muted = true; return 'Volume muted.'; }
    state.muted = false; state.volume = /\b(up|louder|max)\b/.test(s) ? 1 : /\b(down|quieter)\b/.test(s) ? 0.25 : state.volume;
    return `Volume is at ${Math.round(state.volume * 100)}%.`;
  }
  if (/\b(do not disturb|focus)\b/.test(s)) { state.dnd = !/\boff\b/.test(s); return `Do Not Disturb is ${state.dnd ? 'on' : 'off'}.`; }
  if (/\bwallpaper\b/.test(s)) { wm.openApp('settings', { args: { pane: 'wallpaper' } }); setTimeout(close, 900); return 'Here are your wallpapers.'; }

  const m = s.match(/(\d+(?:\.\d+)?)\s*([-+*/])\s*(\d+(?:\.\d+)?)/);
  if (m) { const [a, op, b] = [+m[1], m[2], +m[3]]; const v = op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : a / b; return `That's ${+v.toFixed(6)}.`; }

  const fm = s.match(/\b(?:find|search|where is)\s+(.+)/);
  if (fm) {
    const hits = fs.search(fm[1].trim(), '/Users', 5);
    if (!hits.length) return `I couldn't find anything for "${fm[1].trim()}".`;
    setTimeout(() => { wm.openApp('finder', { args: { path: fs.dirname(hits[0].path) } }); close(); }, 700);
    return `I found ${hits.length} item${hits.length > 1 ? 's' : ''}. Opening ${hits[0].node.name}.`;
  }

  if (/\b(hello|hi|hey)\b/.test(s)) return `Hello, ${state.username.split(' ')[0]}.`;
  if (/\b(joke|funny)\b/.test(s)) return 'I asked the Dock why it was so magnified. It said it had a big ego.';
  if (/\bwho are you\b/.test(s)) return "I'm Siri, running on macOS 27 Golden Gate.";
  if (/\bstorage|disk\b/.test(s)) return `Macintosh HD has about ${(240 + Math.random() * 60).toFixed(0)} GB available.`;
  return `I can open apps, toggle Wi-Fi, Bluetooth, Dark Mode, volume and brightness, do math, and find files. Try "open Notes".`;
}
