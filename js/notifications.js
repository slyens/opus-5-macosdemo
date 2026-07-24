/* ============================================================
   Notification Center — notifications + live widgets
   ============================================================ */

import { $, el, icon, iconURL, fmtRelative, fmtTime, MONTHS, DAYS, seeded } from './util.js';
import { state } from './state.js';
import * as wm from './wm.js';

let panel, open = false;

export function initNotifCenter() {
  panel = $('#notif-center');
  document.addEventListener('pointerdown', e => {
    if (!open) return;
    if (e.target.closest('#notif-center') || e.target.closest('.mb-clock') || e.target.closest('.mb-status')) return;
    hide();
  }, true);
  document.addEventListener('notif:changed', () => { if (open) render(); });
}

export const toggleNotifCenter = () => open ? hide() : show();
function show() { open = true; panel.classList.remove('hidden'); render(); $('#wallpaper')?.classList.add('dimmed'); }
function hide() { open = false; panel.classList.add('hidden'); $('#wallpaper')?.classList.remove('dimmed'); }

function render() {
  panel.textContent = '';
  const list = state.notifications || [];

  if (list.length) {
    for (const n of list.slice(0, 12)) {
      const card = el('div', { class: 'nc-card glass' },
        el('div', { class: 'nc-head' }, el('img', { src: iconURL(n.app) }), el('span', { text: n.app }),
          el('span', { style: { marginLeft: 'auto' }, text: fmtRelative(n.ts) })),
        el('h5', { text: n.title }),
        n.body ? el('p', { text: n.body }) : null,
        el('button', { class: 'nc-x', text: '✕', onclick: e => { e.stopPropagation(); state.notifications = state.notifications.filter(x => x.id !== n.id); render(); } }),
      );
      card.addEventListener('click', () => { const a = wm.appList().find(a => a.name === n.app); if (a) { hide(); wm.openApp(a.id); } });
      panel.append(card);
    }
    panel.append(el('button', { class: 'nc-card glass', style: { textAlign: 'center', fontSize: '12.5px', color: 'var(--text-2)' }, text: 'Clear All',
      onclick: () => { state.notifications = []; render(); } }));
  }

  panel.append(widgetClock(), widgetCalendar(), widgetWeather(), widgetBattery());
  if (!list.length) panel.prepend(el('div', { class: 'nc-empty', text: 'No New Notifications' }));
}

/* ---------- widgets ---------- */
function widgetClock() {
  const w = el('div', { class: 'nc-card glass' });
  const face = el('div', { style: { display: 'grid', placeItems: 'center', gap: '6px', padding: '6px 0' } });
  const t = el('div', { style: { fontSize: '34px', fontWeight: '250', letterSpacing: '-1px', fontVariantNumeric: 'tabular-nums' } });
  const d = el('div', { style: { fontSize: '12px', color: 'var(--text-2)' } });
  face.append(t, d); w.append(face);
  const tick = () => { const n = new Date(); t.textContent = fmtTime(n); d.textContent = `${DAYS[n.getDay()]}, ${MONTHS[n.getMonth()]} ${n.getDate()}`; };
  tick(); const iv = setInterval(() => { if (!document.body.contains(w)) return clearInterval(iv); tick(); }, 1000);
  return w;
}

function widgetCalendar() {
  const now = new Date();
  const w = el('div', { class: 'nc-card glass' },
    el('h4', { style: { color: '#ff453a', margin: '0 0 6px', fontSize: '11px', fontWeight: '700', letterSpacing: '.5px' }, text: DAYS[now.getDay()].toUpperCase() }),
    el('div', { style: { fontSize: '30px', fontWeight: '300', lineHeight: '1', marginBottom: '9px' }, text: String(now.getDate()) }),
  );
  const evs = JSON.parse(localStorage.getItem('macos27.apps.v1') || '{}')?.calendar?.events || [];
  const today = evs.filter(e => new Date(e.date).toDateString() === now.toDateString()).slice(0, 3);
  if (today.length) today.forEach(e => w.append(el('div', { style: { display: 'flex', gap: '7px', alignItems: 'center', padding: '3px 0' } },
    el('div', { style: { width: '3px', height: '20px', borderRadius: '2px', background: e.color || 'var(--accent)' } }),
    el('div', {}, el('div', { style: { fontSize: '12px' }, text: e.title }), el('div', { style: { fontSize: '11px', color: 'var(--text-2)' }, text: e.time || 'All day' })))));
  else w.append(el('p', { text: 'No events today', style: { fontSize: '12px', color: 'var(--text-2)' } }));
  w.addEventListener('click', () => { hide(); wm.openApp('calendar'); });
  return w;
}

function widgetWeather() {
  const r = seeded(new Date().getDate() * 91);
  const temp = Math.round(58 + r() * 18);
  const cond = ['Sunny', 'Partly Cloudy', 'Clear', 'Foggy'][Math.floor(r() * 4)];
  const w = el('div', { class: 'nc-card glass' },
    el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' } },
      el('div', {}, el('div', { style: { fontSize: '13px', fontWeight: '600' }, text: 'San Francisco' }),
        el('div', { style: { fontSize: '32px', fontWeight: '250', lineHeight: '1.12' }, text: `${temp}°` }),
        el('div', { style: { fontSize: '12px', color: 'var(--text-2)' }, text: cond })),
      el('div', { style: { fontSize: '30px' }, text: cond === 'Sunny' ? '☀️' : cond === 'Foggy' ? '🌫️' : cond === 'Clear' ? '🌤️' : '⛅' })),
    el('div', { style: { display: 'flex', justifyContent: 'space-between', marginTop: '10px' } },
      ...['Now', '1PM', '2PM', '3PM', '4PM', '5PM'].map((h, i) =>
        el('div', { style: { display: 'grid', gap: '3px', justifyItems: 'center', fontSize: '11px' } },
          el('span', { style: { color: 'var(--text-2)' }, text: h }),
          el('span', { text: ['☀️', '☀️', '⛅', '⛅', '🌤️', '🌙'][i] }),
          el('span', { text: `${temp + [0, 2, 1, -1, -3, -6][i]}°` })))),
  );
  w.addEventListener('click', () => { hide(); wm.openApp('weather'); });
  return w;
}

function widgetBattery() {
  const w = el('div', { class: 'nc-card glass' },
    el('h4', { text: 'Battery' }),
    el('div', { style: { display: 'flex', alignItems: 'center', gap: '11px', marginTop: '7px' } },
      el('div', { style: { fontSize: '30px', fontWeight: '250' }, text: `${Math.round(state.battery)}%` }),
      el('div', { style: { flex: 1, height: '7px', borderRadius: '4px', background: 'var(--field)', overflow: 'hidden' } },
        el('div', { style: { height: '100%', width: `${state.battery}%`, background: state.charging ? '#32d74b' : state.battery <= 20 ? '#ff453a' : 'var(--text)', borderRadius: '4px' } }))),
    el('p', { text: state.charging ? 'Charging' : 'On battery power', style: { marginTop: '6px' } }),
  );
  return w;
}

export { hide as hideNotifCenter };
