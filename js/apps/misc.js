/* ============================================================
   Calendar · Clock · Weather · Maps · Contacts · Chess ·
   Freeform · App Store · Stocks · Dictionary · Books · News ·
   Home · Find My · Shortcuts · Journal
   ============================================================ */

import { el, icon, iconURL, uid, clamp, seeded, pick, fmtDur, fmtTime, fmtRelative, MONTHS, DAYS, pad } from '../util.js';
import * as fs from '../fs.js';
import * as wm from '../wm.js';
import { state, appStore, saveApps } from '../state.js';
import { openMenuAt } from '../menus.js';
import { promptDialog, confirmDialog, notify } from '../dialogs.js';

/* ============================================================
   Calendar
   ============================================================ */
const EV_COLORS = ['#ff453a','#0a84ff','#32d74b','#ff9f0a','#bf5af2','#5ac8fa'];

export const calendarApp = {
  id: 'calendar', name: 'Calendar', icon: 'Calendar',
  width: 940, height: 640, minWidth: 560,
  menus: win => ({
    File: [{ label: 'New Event', key: '⌘N', action: () => win?.api?.newEvent() }],
    View: [
      { label: 'Day', key: '⌘1', action: () => win?.api?.setView('day') },
      { label: 'Week', key: '⌘2', action: () => win?.api?.setView('week') },
      { label: 'Month', key: '⌘3', action: () => win?.api?.setView('month') },
      { label: 'Year', key: '⌘4', action: () => win?.api?.setView('year') },
      '-',
      { label: 'Go to Today', key: '⌘T', action: () => win?.api?.today() },
    ],
  }),
  render(win, body) { return buildCalendar(win, body); },
};

function buildCalendar(win, body) {
  const store = appStore('calendar', {
    calendars: [{ id: 'c1', name: 'Home', color: '#ff453a', on: true }, { id: 'c2', name: 'Work', color: '#0a84ff', on: true }, { id: 'c3', name: 'Birthdays', color: '#32d74b', on: true }],
    events: null,
  });
  if (!store.events) {
    const t = new Date();
    const mk = (d, title, time, cal) => ({ id: uid('e'), date: new Date(t.getFullYear(), t.getMonth(), d).toISOString(), title, time, cal });
    store.events = [
      mk(t.getDate(), 'Ship macOS 27 clone', '9:00 AM', 'c2'),
      mk(t.getDate(), 'Lunch with Sofia', '12:00 PM', 'c1'),
      mk(t.getDate() + 2, 'Design review', '2:30 PM', 'c2'),
      mk(t.getDate() + 5, 'Maya birthday', 'All day', 'c3'),
      mk(t.getDate() - 3, 'Dentist', '8:15 AM', 'c1'),
      mk(t.getDate() + 9, 'WWDC recap', '10:00 AM', 'c2'),
    ];
    saveApps();
  }
  let cursor = new Date(), view = 'month';

  const sidebar = el('div', { class: 'sidebar' });
  const main = el('div', { style: { flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 } });
  body.append(sidebar, main);

  const seg = wm.tbSegment([{ id: 'day', label: 'Day' }, { id: 'week', label: 'Week' }, { id: 'month', label: 'Month' }, { id: 'year', label: 'Year' }], 2, v => api.setView(v));
  win.els.tbLeft.append(
    wm.tbButton('chevL', 'Previous', () => api.shift(-1)),
    el('button', { class: 'btn', text: 'Today', onclick: () => api.today() }),
    wm.tbButton('chevR', 'Next', () => api.shift(1)));
  win.els.tbRight.append(seg, wm.tbButton('plus', 'New Event', () => api.newEvent()));

  const calOf = id => store.calendars.find(c => c.id === id) || store.calendars[0];
  const evOn = d => store.events.filter(e => { const x = new Date(e.date); return x.toDateString() === d.toDateString() && calOf(e.cal).on; });

  function drawSidebar() {
    sidebar.textContent = '';
    sidebar.append(el('div', { class: 'sb-head', text: 'Calendars' }));
    for (const c of store.calendars) {
      const item = wm.sidebarItem({ label: c.name, dot: c.on ? c.color : 'transparent', on: false, onClick: () => { c.on = !c.on; saveApps(); drawSidebar(); draw(); } });
      if (!c.on) item.style.opacity = '.45';
      item.querySelector('.sb-dot').style.boxShadow = `inset 0 0 0 1.6px ${c.color}`;
      sidebar.append(item);
    }
  }

  function draw() {
    main.textContent = '';
    const hdr = el('div', { class: 'cl-hdr' }, el('div', { class: 'cl-month', text: headerText() }));
    main.append(hdr);
    win.setTitle('Calendar — ' + headerText());
    if (view === 'month') drawMonth();
    else if (view === 'week') drawWeek();
    else if (view === 'day') drawDay();
    else drawYear();
  }
  function headerText() {
    if (view === 'year') return String(cursor.getFullYear());
    if (view === 'day') return `${DAYS[cursor.getDay()]}, ${MONTHS[cursor.getMonth()]} ${cursor.getDate()}, ${cursor.getFullYear()}`;
    return `${MONTHS[cursor.getMonth()]} ${cursor.getFullYear()}`;
  }

  function drawMonth() {
    const dow = el('div', { class: 'cl-dow' });
    for (const d of ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']) dow.append(el('div', { text: d }));
    const grid = el('div', { class: 'cl-grid' });
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const start = new Date(first); start.setDate(1 - first.getDay());
    const today = new Date();
    for (let i = 0; i < 42; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const other = d.getMonth() !== cursor.getMonth();
      const cell = el('div', { class: 'cl-cell' + (other ? ' other' : '') + (d.toDateString() === today.toDateString() ? ' today' : ''),
        ondblclick: () => api.newEvent(d) },
        el('div', { class: 'cl-num', text: String(d.getDate()) }));
      for (const e of evOn(d).slice(0, 3)) {
        const chip = el('div', { class: 'cl-ev', style: { background: calOf(e.cal).color }, text: e.title });
        chip.addEventListener('click', ev => { ev.stopPropagation(); openMenuAt([
          { label: e.title, disabled: true }, { label: e.time, disabled: true }, '-',
          { label: 'Edit…', action: () => api.editEvent(e) },
          { label: 'Delete', action: () => { store.events = store.events.filter(x => x.id !== e.id); saveApps(); draw(); } },
        ], ev.clientX, ev.clientY); });
        cell.append(chip);
      }
      const extra = evOn(d).length - 3;
      if (extra > 0) cell.append(el('div', { class: 'cl-ev', style: { background: 'var(--field)', color: 'var(--text-2)' }, text: `${extra} more` }));
      cell.addEventListener('contextmenu', ev => { ev.preventDefault(); openMenuAt([{ label: 'New Event', action: () => api.newEvent(d) }], ev.clientX, ev.clientY); });
      grid.append(cell);
    }
    main.append(dow, grid);
  }

  function drawWeek() {
    const start = new Date(cursor); start.setDate(cursor.getDate() - cursor.getDay());
    const dow = el('div', { class: 'cl-dow' });
    for (let i = 0; i < 7; i++) { const d = new Date(start); d.setDate(start.getDate() + i); dow.append(el('div', { text: `${DAYS[d.getDay()].slice(0,3)} ${d.getDate()}` })); }
    const grid = el('div', { class: 'cl-grid', style: { gridTemplateRows: '1fr' } });
    for (let i = 0; i < 7; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const cell = el('div', { class: 'cl-cell' + (d.toDateString() === new Date().toDateString() ? ' today' : ''), style: { overflowY: 'auto' }, ondblclick: () => api.newEvent(d) });
      for (const e of evOn(d)) cell.append(el('div', { class: 'cl-ev', style: { background: calOf(e.cal).color, whiteSpace: 'normal' }, text: `${e.time} ${e.title}` }));
      grid.append(cell);
    }
    main.append(dow, grid);
  }

  function drawDay() {
    const wrap = el('div', { class: 'scroll', style: { flex: 1, padding: '14px 20px' } });
    const evs = evOn(cursor);
    if (!evs.length) wrap.append(wm.emptyState('calendar', 'No Events', 'Double-click a day in Month view, or press ⌘N.'));
    for (let h = 7; h < 22; h++) {
      const label = `${h % 12 || 12}:00 ${h < 12 ? 'AM' : 'PM'}`;
      const hourEvs = evs.filter(e => e.time.startsWith(String(h % 12 || 12) + ':') && (e.time.includes('AM') === (h < 12)));
      wrap.append(el('div', { style: { display: 'flex', gap: '14px', minHeight: '40px', boxShadow: 'inset 0 -.5px 0 var(--divider)', padding: '5px 0' } },
        el('div', { style: { width: '72px', fontSize: '11px', color: 'var(--text-2)', flex: 'none' }, text: label }),
        el('div', { style: { flex: 1, display: 'grid', gap: '4px' } },
          ...hourEvs.map(e => el('div', { class: 'cl-ev', style: { background: calOf(e.cal).color, padding: '5px 9px', fontSize: '12px' }, text: e.title })))));
    }
    main.append(wrap);
  }

  function drawYear() {
    const wrap = el('div', { class: 'scroll', style: { flex: 1, padding: '18px', display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(190px,1fr))', gap: '20px' } });
    for (let m = 0; m < 12; m++) {
      const box = el('div', {}, el('div', { style: { fontSize: '13px', fontWeight: '700', color: 'var(--accent)', marginBottom: '6px' }, text: MONTHS[m] }));
      const g = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: '1px', fontSize: '10px', textAlign: 'center' } });
      const first = new Date(cursor.getFullYear(), m, 1);
      for (let i = 0; i < first.getDay(); i++) g.append(el('div'));
      const days = new Date(cursor.getFullYear(), m + 1, 0).getDate();
      for (let d = 1; d <= days; d++) {
        const dt = new Date(cursor.getFullYear(), m, d);
        const isToday = dt.toDateString() === new Date().toDateString();
        g.append(el('button', { style: { padding: '2px', borderRadius: '50%', background: isToday ? '#ff453a' : '', color: isToday ? '#fff' : evOn(dt).length ? 'var(--accent)' : '', fontWeight: evOn(dt).length ? '700' : '' },
          text: String(d), onclick: () => { cursor = dt; api.setView('day'); } }));
      }
      box.append(g); wrap.append(box);
    }
    main.append(wrap);
  }

  const api = {
    setView(v) { view = v; [...seg.children].forEach((c, i) => c.classList.toggle('on', ['day','week','month','year'][i] === v)); draw(); },
    shift(d) {
      if (view === 'month') cursor.setMonth(cursor.getMonth() + d);
      else if (view === 'week') cursor.setDate(cursor.getDate() + 7 * d);
      else if (view === 'day') cursor.setDate(cursor.getDate() + d);
      else cursor.setFullYear(cursor.getFullYear() + d);
      cursor = new Date(cursor); draw();
    },
    today() { cursor = new Date(); draw(); },
    async newEvent(d = cursor) {
      const title = await promptDialog({ title: 'New Event', body: `On ${MONTHS[d.getMonth()]} ${d.getDate()}:`, placeholder: 'Event title' });
      if (!title) return;
      const time = await promptDialog({ title: 'New Event', body: 'Time:', value: '10:00 AM' });
      store.events.push({ id: uid('e'), date: new Date(d).toISOString(), title, time: time || 'All day', cal: store.calendars[1].id });
      saveApps(); draw();
      notify({ app: 'Calendar', title: 'Event added', body: `${title} — ${time || 'All day'}` });
    },
    async editEvent(e) {
      const t = await promptDialog({ title: 'Edit Event', value: e.title });
      if (t) { e.title = t; saveApps(); draw(); }
    },
  };
  win.api = api;
  drawSidebar(); draw();
  return api;
}

/* ============================================================
   Clock
   ============================================================ */
export const clockApp = {
  id: 'clock', name: 'Clock', icon: 'Clock',
  width: 560, height: 480, minWidth: 380,
  render(win, body) {
    let tab = 'world';
    const root = el('div', { class: 'ck-root' });
    const tabs = wm.tbSegment([{ id: 'world', label: 'World' }, { id: 'alarm', label: 'Alarms' }, { id: 'stop', label: 'Stopwatch' }, { id: 'timer', label: 'Timer' }], 0, v => { tab = v; draw(); });
    win.els.tbRight.append(tabs);
    body.append(root);

    const ZONES = [['Cupertino', -7], ['New York', -4], ['London', 1], ['Berlin', 2], ['Tokyo', 9], ['Sydney', 11]];
    let sw = { t: 0, running: false, laps: [], last: 0 };
    let tm = { left: 0, running: false, total: 300 };
    const alarms = [{ h: 7, m: 0, on: true, label: 'Wake up' }, { h: 12, m: 30, on: false, label: 'Lunch' }];

    function draw() {
      root.textContent = '';
      win.setTitle('Clock');
      if (tab === 'world') {
        const list = el('div', { class: 'ck-world' });
        for (const [city, off] of ZONES) {
          const now = new Date(Date.now() + (off * 60 + new Date().getTimezoneOffset()) * 60000);
          list.append(el('div', { class: 'ck-wrow' },
            el('div', {}, el('div', { style: { fontSize: '14px', fontWeight: '600' }, text: city }),
              el('div', { class: 'ck-sub', style: { fontSize: '11.5px' }, text: `${now.getHours() >= 6 && now.getHours() < 18 ? '☀️ Day' : '🌙 Night'}` })),
            el('div', { style: { fontSize: '25px', fontWeight: '250', fontVariantNumeric: 'tabular-nums' }, text: fmtTime(now) })));
        }
        root.append(list);
      } else if (tab === 'alarm') {
        const list = el('div', { class: 'ck-world' });
        alarms.forEach((a, i) => list.append(el('div', { class: 'ck-wrow' },
          el('div', {}, el('div', { style: { fontSize: '30px', fontWeight: '200', opacity: a.on ? 1 : .4 }, text: `${pad(a.h % 12 || 12)}:${pad(a.m)} ${a.h < 12 ? 'AM' : 'PM'}` }),
            el('div', { class: 'ck-sub', style: { fontSize: '12px' }, text: a.label })),
          (() => { const t = el('button', { class: 'switch', role: 'switch', 'aria-checked': String(a.on) }); t.onclick = () => { a.on = !a.on; draw(); }; return t; })())));
        list.append(el('button', { class: 'btn wide', text: '+ Add Alarm', onclick: async () => {
          const v = await promptDialog({ title: 'New Alarm', body: 'Time (HH:MM, 24h):', value: '08:00' });
          if (!v) return;
          const [h, m] = v.split(':').map(Number);
          alarms.push({ h: h || 8, m: m || 0, on: true, label: 'Alarm' }); draw();
        } }));
        root.append(list);
      } else if (tab === 'stop') {
        const face = el('div', { class: 'ck-face', text: fmtSW(sw.t) });
        const laps = el('div', { class: 'ck-laps scroll' });
        sw.laps.forEach((l, i) => laps.append(el('div', { class: 'ck-lap' }, el('span', { text: `Lap ${sw.laps.length - i}` }), el('span', { text: fmtSW(l) }))));
        root.append(face, el('div', { class: 'ck-btns' },
          el('button', { class: 'btn wide', text: sw.running ? 'Lap' : 'Reset', onclick: () => { if (sw.running) sw.laps.unshift(sw.t); else { sw.t = 0; sw.laps = []; } draw(); } }),
          el('button', { class: 'btn wide primary', text: sw.running ? 'Stop' : 'Start', onclick: () => { sw.running = !sw.running; sw.last = performance.now(); draw(); } })), laps);
      } else {
        const face = el('div', { class: 'ck-face', text: fmtDur(tm.left || tm.total) });
        root.append(face,
          el('input', { type: 'range', class: 'slider', min: 30, max: 3600, step: 30, value: tm.total, style: { width: '260px' }, disabled: tm.running,
            oninput: e => { tm.total = +e.target.value; tm.left = 0; face.textContent = fmtDur(tm.total); } }),
          el('div', { class: 'ck-btns' },
            el('button', { class: 'btn wide', text: 'Reset', onclick: () => { tm.running = false; tm.left = 0; draw(); } }),
            el('button', { class: 'btn wide primary', text: tm.running ? 'Pause' : 'Start', onclick: () => { if (!tm.running && !tm.left) tm.left = tm.total; tm.running = !tm.running; draw(); } })));
      }
    }
    const fmtSW = ms => `${pad(Math.floor(ms / 60000))}:${pad(Math.floor(ms / 1000) % 60)}.${pad(Math.floor(ms / 10) % 100)}`;

    const iv = setInterval(() => {
      if (win.closed) return clearInterval(iv);
      if (sw.running) { const n = performance.now(); sw.t += n - sw.last; sw.last = n; if (tab === 'stop') { const f = root.querySelector('.ck-face'); if (f) f.textContent = fmtSW(sw.t); } }
      if (tm.running && tm.left > 0) {
        tm.left -= 0.1;
        if (tm.left <= 0) { tm.left = 0; tm.running = false; notify({ app: 'Clock', title: 'Timer', body: 'Time is up.' }); draw(); }
        else if (tab === 'timer') { const f = root.querySelector('.ck-face'); if (f) f.textContent = fmtDur(tm.left); }
      }
      if (tab === 'world') draw();
    }, 100);
    draw();
    return {};
  },
};

/* ============================================================
   Weather
   ============================================================ */
const CITIES = ['San Francisco','New York','London','Tokyo','Sydney','Reykjavík'];
export const weatherApp = {
  id: 'weather', name: 'Weather', icon: 'Weather',
  width: 400, height: 620, minWidth: 330,
  render(win, body) {
    let city = 'San Francisco';
    const sidebar = el('div', { class: 'sidebar', style: { width: '160px' } });
    const root = el('div', { class: 'we-root' });
    body.append(sidebar, root);

    const data = c => {
      const r = seeded([...c].reduce((s, x) => s + x.charCodeAt(0), 0) + new Date().getDate());
      const base = Math.round(38 + r() * 46);
      const conds = [['Sunny','☀️'],['Partly Cloudy','⛅'],['Cloudy','☁️'],['Light Rain','🌧️'],['Foggy','🌫️'],['Clear','🌤️']];
      const cond = conds[Math.floor(r() * conds.length)];
      return {
        temp: base, cond: cond[0], emoji: cond[1],
        hi: base + Math.round(r() * 9) + 2, lo: base - Math.round(r() * 11) - 2,
        hours: Array.from({ length: 8 }, (_, i) => ({ h: i === 0 ? 'Now' : `${(new Date().getHours() + i) % 12 || 12}${(new Date().getHours() + i) % 24 < 12 ? 'AM' : 'PM'}`, t: base + Math.round(Math.sin(i / 2) * 6 - i), e: conds[Math.floor(r() * conds.length)][1] })),
        days: DAYS.map((d, i) => ({ d: i === new Date().getDay() ? 'Today' : d.slice(0, 3), hi: base + Math.round(r() * 12), lo: base - Math.round(r() * 14), e: conds[Math.floor(r() * conds.length)][1] })),
        stats: [['Feels like', `${base - 2}°`], ['Humidity', `${Math.round(45 + r() * 45)}%`], ['Wind', `${Math.round(3 + r() * 20)} mph`], ['UV Index', `${Math.round(r() * 9)}`], ['Visibility', `${Math.round(3 + r() * 9)} mi`], ['Pressure', `${Math.round(1000 + r() * 28)} hPa`]],
      };
    };

    function draw() {
      sidebar.textContent = '';
      sidebar.append(el('div', { class: 'sb-head', text: 'Cities' }));
      for (const c of CITIES) {
        const d = data(c);
        sidebar.append(wm.sidebarItem({ label: `${c}  ${d.temp}°`, sym: 'cloud', tint: '#5ac8fa', on: c === city, onClick: () => { city = c; draw(); } }));
      }
      const d = data(city);
      win.setTitle(`${city} — ${d.temp}°`);
      root.style.background = d.cond.includes('Rain') ? 'linear-gradient(170deg,#5a6b7d,#26313d 70%)'
        : d.cond === 'Sunny' ? 'linear-gradient(170deg,#4a9fe0,#1e5a8f 70%)'
        : d.cond === 'Foggy' ? 'linear-gradient(170deg,#8a97a3,#3f4a56 70%)'
        : 'linear-gradient(170deg,#3a7bd5,#1e3d70 70%)';
      root.textContent = '';
      root.append(
        el('div', { class: 'we-city', text: city }),
        el('div', { class: 'we-temp', text: `${d.temp}°` }),
        el('div', { class: 'we-cond', text: `${d.emoji} ${d.cond}` }),
        el('div', { class: 'we-hi', text: `H:${d.hi}°  L:${d.lo}°` }),
        el('div', { class: 'we-card' }, el('h4', { text: 'Hourly Forecast' }),
          el('div', { class: 'we-hours' }, ...d.hours.map(h => el('div', { class: 'we-hour' },
            el('span', { text: h.h }), el('span', { style: { fontSize: '19px' }, text: h.e }), el('b', { text: `${h.t}°` }))))),
        el('div', { class: 'we-card' }, el('h4', { text: '7-Day Forecast' }),
          ...d.days.map(x => el('div', { class: 'we-drow' },
            el('span', { style: { width: '46px' }, text: x.d }),
            el('span', { style: { width: '26px', fontSize: '16px' }, text: x.e }),
            el('span', { style: { width: '30px', opacity: .7, textAlign: 'right' }, text: `${x.lo}°` }),
            el('div', { class: 'we-dbar' }, el('i', { style: { left: `${clamp((x.lo - d.lo + 5) * 2.5, 0, 60)}%`, width: `${clamp((x.hi - x.lo) * 2.6, 12, 60)}%` } })),
            el('span', { style: { width: '30px', textAlign: 'right' }, text: `${x.hi}°` })))),
        el('div', { class: 'we-stats' }, ...d.stats.map(([k, v]) => el('div', { class: 'we-card', style: { margin: 0 } },
          el('h4', { text: k }), el('div', { style: { fontSize: '22px', fontWeight: '300' }, text: v })))),
      );
    }
    draw();
    return {};
  },
};

/* ============================================================
   Maps — a procedurally drawn, pannable, zoomable city
   ============================================================ */
export const mapsApp = {
  id: 'maps', name: 'Maps', icon: 'Maps',
  width: 900, height: 640, minWidth: 460,
  render(win, body) {
    const canvas = el('canvas', { class: 'mp-canvas' });
    const root = el('div', { class: 'mp-root' }, canvas);
    body.append(root);
    const ctx = canvas.getContext('2d');
    let cx = 0, cy = 0, zoom = 1, pins = [{ x: 0, y: 0, label: 'You are here' }];
    let mode = 'standard';

    const PLACES = [
      { name: 'Golden Gate Bridge', x: -420, y: -260 }, { name: 'Ferry Building', x: 300, y: 120 },
      { name: 'Presidio', x: -300, y: -120 }, { name: 'Mission District', x: 120, y: 380 },
      { name: 'Twin Peaks', x: -120, y: 300 }, { name: 'Alcatraz', x: -60, y: -420 },
      { name: 'Ocean Beach', x: -620, y: 180 }, { name: 'Bay Bridge', x: 480, y: 200 },
    ];

    function resize() {
      const r = root.getBoundingClientRect();
      canvas.width = r.width * devicePixelRatio; canvas.height = r.height * devicePixelRatio;
      canvas.style.width = r.width + 'px'; canvas.style.height = r.height + 'px';
      ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
      draw();
    }
    function draw() {
      const w = canvas.width / devicePixelRatio, h = canvas.height / devicePixelRatio;
      const dark = mode === 'satellite';
      ctx.fillStyle = dark ? '#16281d' : '#eef3e9';
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.translate(w / 2 - cx * zoom, h / 2 - cy * zoom);
      ctx.scale(zoom, zoom);

      // water
      ctx.fillStyle = dark ? '#0d2436' : '#a9d5f0';
      ctx.beginPath(); ctx.moveTo(-900, -900); ctx.lineTo(700, -900);
      ctx.quadraticCurveTo(200, -300, 340, 60); ctx.quadraticCurveTo(500, 340, 900, 420);
      ctx.lineTo(900, -900); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-700, 240, 320, 700, 0, 0, 7); ctx.fill();

      // parks
      ctx.fillStyle = dark ? '#1d3d28' : '#c8e6c0';
      ctx.fillRect(-560, -200, 300, 150);
      ctx.fillRect(-380, 120, 420, 110);

      // street grid
      const g = 60;
      ctx.lineWidth = 1 / zoom * 1.6;
      ctx.strokeStyle = dark ? '#2c4a3a' : '#ffffff';
      for (let x = -900; x <= 900; x += g) { ctx.beginPath(); ctx.moveTo(x, -900); ctx.lineTo(x, 900); ctx.stroke(); }
      for (let y = -900; y <= 900; y += g) { ctx.beginPath(); ctx.moveTo(-900, y); ctx.lineTo(900, y); ctx.stroke(); }
      // arterials
      ctx.lineWidth = 6 / zoom * 1.4;
      ctx.strokeStyle = dark ? '#3d5c4a' : '#ffd98a';
      for (let x = -900; x <= 900; x += g * 5) { ctx.beginPath(); ctx.moveTo(x, -900); ctx.lineTo(x, 900); ctx.stroke(); }
      for (let y = -900; y <= 900; y += g * 5) { ctx.beginPath(); ctx.moveTo(-900, y); ctx.lineTo(900, y); ctx.stroke(); }

      // bridge
      ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 8 / zoom;
      ctx.beginPath(); ctx.moveTo(-520, -420); ctx.quadraticCurveTo(-420, -250, -300, -150); ctx.stroke();

      // labels
      ctx.fillStyle = dark ? '#cfe0d6' : '#4a4a52';
      ctx.font = `${Math.max(9, 11 / zoom)}px -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      for (const p of PLACES) ctx.fillText(p.name, p.x, p.y);
      ctx.restore();

      // pins
      root.querySelectorAll('.mp-pin').forEach(n => n.remove());
      for (const p of pins) {
        root.append(el('div', { class: 'mp-pin', style: { left: `${w / 2 + (p.x - cx) * zoom}px`, top: `${h / 2 + (p.y - cy) * zoom}px` }, text: '📍', title: p.label }));
      }
    }

    // pan
    root.addEventListener('pointerdown', e => {
      if (e.target.closest('.mp-search, .mp-zoom')) return;
      const sx = e.clientX, sy = e.clientY, ox = cx, oy = cy;
      const mv = ev => { cx = ox - (ev.clientX - sx) / zoom; cy = oy - (ev.clientY - sy) / zoom; draw(); };
      const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
    });
    root.addEventListener('wheel', e => { e.preventDefault(); zoom = clamp(zoom * (e.deltaY > 0 ? 0.92 : 1.08), 0.35, 5); draw(); }, { passive: false });
    root.addEventListener('dblclick', e => {
      const r = root.getBoundingClientRect();
      pins.push({ x: cx + (e.clientX - r.left - r.width / 2) / zoom, y: cy + (e.clientY - r.top - r.height / 2) / zoom, label: 'Dropped Pin' });
      draw();
    });

    // search
    const results = el('div');
    const searchI = el('input', { class: 'field', placeholder: 'Search Maps', style: { width: '100%' } });
    searchI.addEventListener('keydown', e => e.stopPropagation());
    searchI.addEventListener('input', () => {
      results.textContent = '';
      const q = searchI.value.toLowerCase();
      if (!q) return;
      for (const p of PLACES.filter(p => p.name.toLowerCase().includes(q))) {
        results.append(el('div', { class: 'mp-result', text: p.name, onclick: () => { cx = p.x; cy = p.y; zoom = 1.6; pins = [{ ...p, label: p.name }]; searchI.value = ''; results.textContent = ''; draw(); } }));
      }
    });
    root.append(el('div', { class: 'mp-search glass' }, searchI, results));
    root.append(el('div', { class: 'mp-zoom glass' },
      el('button', { text: '+', onclick: () => { zoom = clamp(zoom * 1.3, .35, 5); draw(); } }),
      el('button', { text: '−', onclick: () => { zoom = clamp(zoom / 1.3, .35, 5); draw(); } })));

    win.els.tbRight.append(wm.tbSegment([{ id: 'standard', label: 'Map' }, { id: 'satellite', label: 'Satellite' }], 0, v => { mode = v; draw(); }));
    win.def.onResize = resize;
    new ResizeObserver(resize).observe(root);
    setTimeout(resize, 60);
    win.setTitle('Maps — San Francisco');
    return {};
  },
};

/* ============================================================
   Contacts
   ============================================================ */
export const contactsApp = {
  id: 'contacts', name: 'Contacts', icon: 'Contacts',
  width: 720, height: 560, minWidth: 440,
  menus: win => ({ File: [{ label: 'New Contact', key: '⌘N', action: () => win?.api?.add() }] }),
  render(win, body) {
    const store = appStore('contacts', { people: [
      { id: 'p1', name: 'Maya Chen', phone: '(415) 555-0142', email: 'maya@studio.co', company: 'Studio Co', color: '#ff375f' },
      { id: 'p2', name: 'Tom Whitfield', phone: '(415) 555-0198', email: 'tom@acme.io', company: 'Acme', color: '#0a84ff' },
      { id: 'p3', name: 'Sofia Reyes', phone: '(628) 555-0110', email: 'sofia@example.com', company: 'Freelance', color: '#bf5af2' },
      { id: 'p4', name: 'Daniel Farina', phone: '(415) 555-0100', email: 'daniel@icloud.com', company: '—', color: '#32d74b' },
    ] });
    let selId = store.people[0].id, query = '';
    const listCol = el('div', { class: 'co-list' });
    const detail = el('div', { class: 'co-detail' });
    body.append(listCol, detail);

    const searchI = el('input', { class: 'field', placeholder: 'Search', style: { width: '132px' }, oninput: e => { query = e.target.value; draw(); } });
    searchI.addEventListener('keydown', e => e.stopPropagation());
    win.els.tbRight.append(wm.tbButton('plus', 'New Contact', () => api.add()), searchI);

    function draw() {
      listCol.textContent = '';
      const list = store.people.filter(p => !query || p.name.toLowerCase().includes(query.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
      for (const p of list) {
        const row = el('div', { class: 'co-row' + (p.id === selId ? ' sel' : ''), text: p.name, onclick: () => { selId = p.id; draw(); } });
        row.addEventListener('contextmenu', e => { e.preventDefault(); openMenuAt([
          { label: 'Delete Contact', action: () => { store.people = store.people.filter(x => x.id !== p.id); selId = store.people[0]?.id; saveApps(); draw(); } },
        ], e.clientX, e.clientY); });
        listCol.append(row);
      }
      const p = store.people.find(x => x.id === selId);
      detail.textContent = '';
      if (!p) return detail.append(wm.emptyState('person', 'No Contact Selected'));
      win.setTitle(p.name);
      detail.append(
        el('div', { class: 'co-av', style: { background: p.color }, text: p.name.split(' ').map(s => s[0]).join('') }),
        el('div', { style: { fontSize: '21px', fontWeight: '600' }, text: p.name }),
        el('div', { class: 'st-sub', style: { marginBottom: '18px' }, text: p.company }),
        ...[['mobile', p.phone], ['email', p.email], ['company', p.company]].map(([k, v]) =>
          el('div', { class: 'co-field' }, el('span', { class: 'k', text: k }), el('span', { class: 'v sel', text: v }))),
        el('div', { style: { display: 'flex', gap: '9px', marginTop: '20px' } },
          el('button', { class: 'btn wide', text: 'Message', onclick: () => wm.openApp('messages') }),
          el('button', { class: 'btn wide', text: 'Mail', onclick: () => wm.openApp('mail') }),
          el('button', { class: 'btn wide', text: 'FaceTime', onclick: () => wm.openApp('facetime') })));
    }
    const api = { async add() {
      const name = await promptDialog({ title: 'New Contact', body: 'Name:' });
      if (!name) return;
      const p = { id: uid('p'), name, phone: '(415) 555-0100', email: name.split(' ')[0].toLowerCase() + '@example.com', company: '—', color: pick(EV_COLORS) };
      store.people.push(p); selId = p.id; saveApps(); draw();
    } };
    win.api = api;
    draw();
    return api;
  },
};

/* ============================================================
   Chess — playable, with a simple engine
   ============================================================ */
/* Solid glyphs for both sides — the outline set reads as washed-out at this size,
   so colour carries the distinction instead. */
const GLYPH = { wK:'♚', wQ:'♛', wR:'♜', wB:'♝', wN:'♞', wP:'♟', bK:'♚', bQ:'♛', bR:'♜', bB:'♝', bN:'♞', bP:'♟' };
const VALUE = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 20000 };

export const chessApp = {
  id: 'chess', name: 'Chess', icon: 'Chess',
  width: 560, height: 640, minWidth: 400,
  menus: win => ({ Game: [{ label: 'New Game', key: '⌘N', action: () => win?.api?.reset() }, { label: 'Undo Move', key: '⌘Z', action: () => win?.api?.undo() }] }),
  render(win, body) {
    let board, turn, sel, history, status;
    const boardEl = el('div', { class: 'ch-board' });
    const statusEl = el('div', { class: 'ch-status' });
    const root = el('div', { class: 'ch-root' }, boardEl, statusEl,
      el('div', { style: { display: 'flex', gap: '9px' } },
        el('button', { class: 'btn wide', text: 'New Game', onclick: () => api.reset() }),
        el('button', { class: 'btn wide', text: 'Undo', onclick: () => api.undo() })));
    body.append(root);

    function reset() {
      const back = ['R','N','B','Q','K','B','N','R'];
      board = Array.from({ length: 8 }, () => Array(8).fill(null));
      for (let i = 0; i < 8; i++) {
        board[0][i] = 'b' + back[i]; board[1][i] = 'bP';
        board[6][i] = 'wP'; board[7][i] = 'w' + back[i];
      }
      turn = 'w'; sel = null; history = []; status = 'White to move';
      draw();
    }

    const at = (r, c) => (r >= 0 && r < 8 && c >= 0 && c < 8) ? board[r][c] : undefined;
    const own = (p, side) => p && p[0] === side;

    function moves(r, c, brd = board, checkSafe = true) {
      const p = brd[r][c]; if (!p) return [];
      const side = p[0], kind = p[1], out = [];
      const push = (rr, cc) => {
        if (rr < 0 || rr > 7 || cc < 0 || cc > 7) return false;
        const t = brd[rr][cc];
        if (t && t[0] === side) return false;
        out.push([rr, cc]);
        return !t;
      };
      const ray = dirs => dirs.forEach(([dr, dc]) => { let rr = r + dr, cc = c + dc; while (push(rr, cc)) { rr += dr; cc += dc; } });

      if (kind === 'P') {
        const d = side === 'w' ? -1 : 1, start = side === 'w' ? 6 : 1;
        if (!brd[r + d]?.[c]) { out.push([r + d, c]); if (r === start && !brd[r + 2 * d]?.[c]) out.push([r + 2 * d, c]); }
        for (const dc of [-1, 1]) { const t = brd[r + d]?.[c + dc]; if (t && t[0] !== side) out.push([r + d, c + dc]); }
      } else if (kind === 'N') [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]].forEach(([dr, dc]) => push(r + dr, c + dc));
      else if (kind === 'K') [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]].forEach(([dr, dc]) => push(r + dr, c + dc));
      else if (kind === 'B') ray([[-1,-1],[-1,1],[1,-1],[1,1]]);
      else if (kind === 'R') ray([[-1,0],[1,0],[0,-1],[0,1]]);
      else if (kind === 'Q') ray([[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]]);

      if (!checkSafe) return out;
      return out.filter(([rr, cc]) => {
        const b2 = brd.map(x => [...x]);
        b2[rr][cc] = b2[r][c]; b2[r][c] = null;
        return !inCheck(side, b2);
      });
    }

    function inCheck(side, brd) {
      let kr, kc;
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (brd[r][c] === side + 'K') { kr = r; kc = c; }
      if (kr === undefined) return false;
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        if (brd[r][c] && brd[r][c][0] !== side) {
          if (moves(r, c, brd, false).some(([rr, cc]) => rr === kr && cc === kc)) return true;
        }
      }
      return false;
    }
    function allMoves(side, brd = board) {
      const out = [];
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (own(brd[r][c], side)) for (const m of moves(r, c, brd)) out.push([r, c, ...m]);
      return out;
    }

    function apply(r, c, rr, cc) {
      history.push(board.map(x => [...x]));
      const p = board[r][c];
      board[rr][cc] = p; board[r][c] = null;
      if (p[1] === 'P' && (rr === 0 || rr === 7)) board[rr][cc] = p[0] + 'Q';
      turn = turn === 'w' ? 'b' : 'w';
      sel = null;
      const legal = allMoves(turn);
      if (!legal.length) status = inCheck(turn, board) ? `Checkmate — ${turn === 'w' ? 'Black' : 'White'} wins` : 'Stalemate — draw';
      else status = (inCheck(turn, board) ? 'Check! ' : '') + (turn === 'w' ? 'White to move' : 'Black is thinking…');
      draw();
      if (turn === 'b' && legal.length) setTimeout(aiMove, 420);
    }

    /* one-ply search with material + centre bonus */
    function aiMove() {
      const legal = allMoves('b');
      if (!legal.length) return;
      let best = null, bestScore = -Infinity;
      for (const [r, c, rr, cc] of legal) {
        const b2 = board.map(x => [...x]);
        const captured = b2[rr][cc];
        b2[rr][cc] = b2[r][c]; b2[r][c] = null;
        let score = captured ? VALUE[captured[1]] : 0;
        score += (3.5 - Math.abs(3.5 - cc)) * 6 + (3.5 - Math.abs(3.5 - rr)) * 4;
        if (b2[rr][cc][1] === 'P') score += rr * 5;
        // penalise moving into an attack
        for (const [ar, ac, arr, acc] of allMoves('w', b2)) if (arr === rr && acc === cc) { score -= VALUE[b2[rr][cc][1]] * 0.85; break; }
        if (inCheck('w', b2)) score += 45;
        score += Math.random() * 18;
        if (score > bestScore) { bestScore = score; best = [r, c, rr, cc]; }
      }
      if (best) apply(...best);
    }

    function draw() {
      boardEl.textContent = '';
      const legal = sel ? moves(sel[0], sel[1]) : [];
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        const isMove = legal.some(([rr, cc]) => rr === r && cc === c);
        const sq = el('div', {
          class: `ch-sq ${(r + c) % 2 ? 'd' : 'l'}${sel && sel[0] === r && sel[1] === c ? ' sel' : ''}${isMove ? (p ? ' cap' : ' move') : ''}`,
          text: p ? GLYPH[p] : '',
          onclick: () => click(r, c),
        });
        if (p) sq.style.color = p[0] === 'w' ? '#fff' : '#1a1a1a';
        if (p) sq.style.textShadow = p[0] === 'w' ? '0 1px 2px rgba(0,0,0,.5)' : '0 1px 1px rgba(255,255,255,.25)';
        boardEl.append(sq);
      }
      statusEl.textContent = status;
      win.setTitle('Chess');
    }

    function click(r, c) {
      if (turn !== 'w') return;
      if (sel) {
        if (moves(sel[0], sel[1]).some(([rr, cc]) => rr === r && cc === c)) return apply(sel[0], sel[1], r, c);
        sel = own(board[r][c], 'w') ? [r, c] : null;
      } else if (own(board[r][c], 'w')) sel = [r, c];
      draw();
    }

    const api = {
      reset,
      undo() { if (history.length < 2) return; board = history.pop(); board = history.pop() || board; turn = 'w'; sel = null; status = 'White to move'; draw(); },
    };
    win.api = api;
    reset();
    return api;
  },
};

/* ============================================================
   Freeform — a real drawing canvas
   ============================================================ */
export const freeformApp = {
  id: 'freeform', name: 'Freeform', icon: 'Freeform',
  width: 900, height: 640, singleton: false,
  render(win, body) {
    const canvas = el('canvas', { class: 'ff-canvas' });
    const root = el('div', { class: 'ff-root' }, canvas);
    body.append(root);
    const ctx = canvas.getContext('2d');
    let tool = 'pen', color = '#0a84ff', width = 3, drawing = false, last = null;
    let strokes = [], current = null;

    function resize() {
      const r = root.getBoundingClientRect();
      const data = canvas.width ? ctx.getImageData(0, 0, canvas.width, canvas.height) : null;
      canvas.width = r.width * devicePixelRatio; canvas.height = r.height * devicePixelRatio;
      canvas.style.width = r.width + 'px'; canvas.style.height = r.height + 'px';
      ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
      redraw();
    }
    function redraw() {
      const w = canvas.width / devicePixelRatio, h = canvas.height / devicePixelRatio;
      ctx.clearRect(0, 0, w, h);
      // dot grid
      ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--text-3');
      for (let x = 24; x < w; x += 24) for (let y = 24; y < h; y += 24) { ctx.beginPath(); ctx.arc(x, y, .8, 0, 7); ctx.fill(); }
      for (const s of strokes) paint(s);
    }
    function paint(s) {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = s.color; ctx.lineWidth = s.width;
      ctx.globalCompositeOperation = s.tool === 'eraser' ? 'destination-out' : 'source-over';
      if (s.tool === 'rect') { ctx.strokeRect(s.pts[0].x, s.pts[0].y, s.pts.at(-1).x - s.pts[0].x, s.pts.at(-1).y - s.pts[0].y); }
      else if (s.tool === 'circle') {
        const a = s.pts[0], b = s.pts.at(-1);
        ctx.beginPath(); ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, 7); ctx.stroke();
      } else if (s.tool === 'line') { ctx.beginPath(); ctx.moveTo(s.pts[0].x, s.pts[0].y); ctx.lineTo(s.pts.at(-1).x, s.pts.at(-1).y); ctx.stroke(); }
      else { ctx.beginPath(); s.pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke(); }
      ctx.globalCompositeOperation = 'source-over';
    }
    const pt = e => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

    canvas.addEventListener('pointerdown', e => {
      canvas.setPointerCapture(e.pointerId);
      drawing = true;
      current = { tool, color, width: tool === 'eraser' ? width * 5 : width, pts: [pt(e)] };
    });
    canvas.addEventListener('pointermove', e => {
      if (!drawing) return;
      current.pts.push(pt(e));
      redraw(); paint(current);
    });
    canvas.addEventListener('pointerup', () => { if (drawing && current.pts.length) strokes.push(current); drawing = false; current = null; redraw(); });

    const tools = el('div', { class: 'ff-tools glass' });
    for (const [id, sym] of [['pen','pencil'],['line','minus'],['rect','window'],['circle','circle'],['eraser','x']]) {
      tools.append(el('button', { class: 'ff-tool' + (id === tool ? ' on' : ''), title: id, onclick: e => { tool = id; tools.querySelectorAll('.ff-tool').forEach(b => b.classList.remove('on')); e.currentTarget.classList.add('on'); } }, icon(sym, 16)));
    }
    tools.append(el('div', { style: { width: '1px', background: 'var(--divider)', margin: '4px 4px' } }));
    for (const c of ['#0a84ff','#ff453a','#32d74b','#ff9f0a','#bf5af2','#1c1c1e','#ffffff']) {
      tools.append(el('button', { class: 'ff-color' + (c === color ? ' on' : ''), style: { background: c }, onclick: e => { color = c; tools.querySelectorAll('.ff-color').forEach(b => b.classList.remove('on')); e.currentTarget.classList.add('on'); } }));
    }
    tools.append(el('input', { type: 'range', class: 'slider', min: 1, max: 22, value: width, style: { width: '70px', margin: '0 6px' }, oninput: e => width = +e.target.value }));
    root.append(tools);

    win.els.tbRight.append(
      wm.tbButton('minus', 'Undo', () => { strokes.pop(); redraw(); }),
      wm.tbButton('trash', 'Clear', async () => { if (await confirmDialog({ title: 'Clear the board?', ok: 'Clear' })) { strokes = []; redraw(); } }),
      wm.tbButton('down', 'Export PNG', () => {
        const a = el('a', { href: canvas.toDataURL('image/png'), download: 'freeform.png' }); a.click();
        notify({ app: 'Freeform', title: 'Exported', body: 'freeform.png' });
      }));

    win.def.onResize = resize;
    new ResizeObserver(resize).observe(root);
    setTimeout(resize, 60);
    win.setTitle('Untitled Board');
    return {};
  },
};

/* ============================================================
   App Store
   ============================================================ */
export const appStoreApp = {
  id: 'appstore', name: 'App Store', icon: 'App Store',
  width: 900, height: 640, minWidth: 520,
  render(win, body) {
    const sidebar = el('div', { class: 'sidebar' });
    const main = el('div', { class: 'gl-main scroll' });
    body.append(sidebar, main);
    let tab = 'Discover';
    const TABS = [['Discover','star'],['Arcade','play'],['Create','brush'],['Work','doc'],['Play','grid'],['Develop','terminal'],['Categories','list'],['Updates','down']];

    function draw() {
      sidebar.textContent = '';
      for (const [t, sym] of TABS) sidebar.append(wm.sidebarItem({ label: t, sym, tint: '#0a84ff', on: tab === t, onClick: () => { tab = t; draw(); } }));
      main.textContent = '';
      win.setTitle('App Store');
      if (tab === 'Updates') {
        main.append(el('h1', { class: 'gl-h', text: 'Updates' }));
        main.append(el('div', { class: 'gl-card' }, el('h3', { text: 'All apps are up to date' }), el('p', { text: 'Last checked just now. macOS 27.0 (27A102).' })));
        return;
      }
      main.append(el('div', { class: 'as-hero' },
        el('h1', { text: tab === 'Discover' ? 'Built for Golden Gate' : tab }),
        el('p', { text: tab === 'Discover' ? 'Apps redesigned around the refined Liquid Glass material.' : `Great ${tab.toLowerCase()} apps, hand-picked.` })));
      const installed = new Set(wm.appList().map(a => a.name));
      for (const a of wm.appList().slice(0, 14)) {
        main.append(el('div', { class: 'as-row' },
          el('img', { src: iconURL(a.icon || a.name) }),
          el('div', { style: { flex: 1, minWidth: 0 } },
            el('div', { style: { fontSize: '13.5px', fontWeight: '600' }, text: a.name }),
            el('div', { class: 'st-sub', text: a.help ? a.help.slice(0, 70) + '…' : 'Apple' }),
            el('div', { class: 'st-sub', text: '★★★★☆  ' + (3.9 + Math.random()).toFixed(1) })),
          el('button', { class: 'as-get', text: installed.has(a.name) ? 'OPEN' : 'GET', onclick: () => wm.openApp(a.id) })));
      }
    }
    draw();
    return {};
  },
};

/* ============================================================
   Small list-style apps
   ============================================================ */
export const stocksApp = {
  id: 'stocks', name: 'Stocks', icon: 'Stocks',
  width: 720, height: 560,
  render(win, body) {
    const TICKERS = [['AAPL','Apple Inc.'],['MSFT','Microsoft'],['GOOGL','Alphabet'],['NVDA','NVIDIA'],['TSLA','Tesla'],['AMZN','Amazon'],['META','Meta Platforms']];
    const sidebar = el('div', { class: 'sidebar', style: { width: '250px' } });
    const main = el('div', { class: 'gl-main scroll' });
    body.append(sidebar, main);
    let sel = 'AAPL';
    const data = t => { const r = seeded([...t].reduce((s, c) => s + c.charCodeAt(0), 0)); const base = 80 + r() * 340; const chg = (r() - .45) * 9; return { price: base, chg, pct: (chg / base) * 100, series: Array.from({ length: 60 }, (_, i) => base + Math.sin(i / 5) * base * .04 + (r() - .5) * base * .05) }; };

    function draw() {
      sidebar.textContent = '';
      sidebar.append(el('div', { class: 'sb-head', text: 'Watchlist' }));
      for (const [t, name] of TICKERS) {
        const d = data(t);
        const item = el('div', { class: 'sb-item' + (t === sel ? ' on' : ''), onclick: () => { sel = t; draw(); }, style: { height: '46px' } },
          el('div', { style: { flex: 1 } }, el('div', { style: { fontWeight: '600' }, text: t }), el('div', { style: { fontSize: '11px', opacity: .7 }, text: name })),
          el('div', { style: { textAlign: 'right' } },
            el('div', { style: { fontVariantNumeric: 'tabular-nums' }, text: d.price.toFixed(2) }),
            el('div', { style: { fontSize: '11px', padding: '1px 5px', borderRadius: '4px', color: '#fff', background: d.chg >= 0 ? '#32d74b' : '#ff453a' }, text: `${d.chg >= 0 ? '+' : ''}${d.pct.toFixed(2)}%` })));
        sidebar.append(item);
      }
      const d = data(sel);
      main.textContent = '';
      const w = 620, h = 200;
      const min = Math.min(...d.series), max = Math.max(...d.series);
      const path = d.series.map((v, i) => `${i ? 'L' : 'M'}${(i / 59) * w},${h - ((v - min) / (max - min || 1)) * h}`).join(' ');
      main.append(
        el('h1', { class: 'gl-h', text: `${sel}  ${d.price.toFixed(2)}` }),
        el('div', { class: d.chg >= 0 ? 'gl-up' : 'gl-down', style: { fontSize: '15px', marginBottom: '18px' }, text: `${d.chg >= 0 ? '▲' : '▼'} ${Math.abs(d.chg).toFixed(2)} (${d.pct.toFixed(2)}%)` }),
        el('div', { class: 'gl-card', html: `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:200px"><path d="${path}" fill="none" stroke="${d.chg >= 0 ? '#32d74b' : '#ff453a'}" stroke-width="2"/><path d="${path} L${w},${h} L0,${h} Z" fill="${d.chg >= 0 ? '#32d74b' : '#ff453a'}" opacity=".14"/></svg>` }),
        el('div', { class: 'gl-card' },
          ...[['Open', (d.price - d.chg).toFixed(2)], ['High', (d.price * 1.02).toFixed(2)], ['Low', (d.price * .97).toFixed(2)], ['Volume', `${(20 + Math.random() * 60).toFixed(1)}M`], ['Mkt Cap', `${(d.price * 16).toFixed(0)}B`], ['P/E', (18 + Math.random() * 22).toFixed(1)]]
            .map(([k, v]) => el('div', { class: 'gl-row2' }, el('span', { class: 'st-sub', text: k }), el('span', { class: 'gl-big', text: v })))));
      win.setTitle(`Stocks — ${sel}`);
    }
    draw();
    return {};
  },
};

export const dictionaryApp = {
  id: 'dictionary', name: 'Dictionary', icon: 'Dictionary',
  width: 640, height: 520,
  render(win, body) {
    const WORDS = {
      glass: ['noun', 'A hard, brittle substance, typically transparent. In macOS 27, the material layer that blurs, tints and refracts what sits behind an interface element.'],
      dock: ['noun', 'The strip of application icons along an edge of the screen. Magnifies on hover; holds running apps and the Trash.'],
      finder: ['noun', 'The macOS file browser, and the process that draws the desktop. Always running; cannot be quit.'],
      window: ['noun', 'A rectangular container for an application view. In Golden Gate every window shares a single corner radius.'],
      spotlight: ['noun', 'System-wide search. Opened with ⌘Space; also evaluates arithmetic and unit conversions.'],
      aqua: ['noun', 'The original name of the macOS interface, introduced in 2000. Its lineage runs directly to Liquid Glass.'],
      refraction: ['noun', 'The bending of light as it passes between media — the optical effect Liquid Glass simulates at window edges.'],
      tahoe: ['noun', 'macOS 26, which introduced Liquid Glass. Predecessor to Golden Gate.'],
    };
    const input = el('input', { class: 'field', placeholder: 'Search dictionary', style: { width: '220px' } });
    input.addEventListener('keydown', e => e.stopPropagation());
    win.els.tbRight.append(input);
    const main = el('div', { class: 'gl-main scroll' });
    body.append(main);
    const draw = q => {
      main.textContent = '';
      const hits = Object.entries(WORDS).filter(([w]) => !q || w.includes(q.toLowerCase()));
      if (!hits.length) return main.append(wm.emptyState('book', 'No Definition Found', `Nothing for “${q}”.`));
      for (const [w, [pos, def]] of hits) {
        main.append(el('div', { class: 'gl-card' },
          el('h3', { style: { fontSize: '21px' }, text: w }),
          el('p', { style: { fontStyle: 'italic', marginBottom: '6px' }, text: pos }),
          el('p', { class: 'sel', text: def })));
      }
    };
    input.addEventListener('input', () => draw(input.value));
    draw('');
    win.setTitle('Dictionary');
    return {};
  },
};

function simpleApp({ id, name, icon: ic, title, cards, width = 760, height = 580 }) {
  return {
    id, name, icon: ic, width, height,
    render(win, body) {
      const main = el('div', { class: 'gl-main scroll' });
      body.append(main);
      main.append(el('h1', { class: 'gl-h', text: title }));
      for (const c of cards) {
        main.append(el('div', { class: 'gl-card' },
          el('h3', { text: c.t }), el('p', { text: c.d }),
          c.action ? el('button', { class: 'btn', style: { marginTop: '10px' }, text: c.action.label, onclick: c.action.run }) : null));
      }
      win.setTitle(name);
      return {};
    },
  };
}

export const booksApp = simpleApp({ id: 'books', name: 'Books', icon: 'Books', title: 'Reading Now', cards: [
  { t: 'The Design of Everyday Things', d: 'Don Norman — 68% complete. “Good design is actually a lot harder to notice than poor design.”' },
  { t: 'Refactoring UI', d: 'Adam Wathan & Steve Schoger — 24% complete.' },
  { t: 'Thinking with Type', d: 'Ellen Lupton — finished. 5 stars.' },
] });

export const newsApp = simpleApp({ id: 'news', name: 'News', icon: 'News', title: 'Today', cards: [
  { t: 'macOS 27 Refines Liquid Glass After Early Pushback', d: 'Apple diffused what sits behind the glass and shipped a user-facing tint slider. Readability complaints from the Tahoe cycle appear largely addressed.' },
  { t: 'Sidebars Go Edge-to-Edge', d: 'A small change with large consequences: every stock app now reads with different proportions.' },
  { t: 'One Corner Radius to Rule Them All', d: 'Windows, sheets, and popovers finally agree on a single radius.' },
  { t: 'Apps Launch Up to 30% Faster', d: 'Apple credits a reworked prelinking stage in dyld.' },
] });

export const homeApp = {
  id: 'home', name: 'Home', icon: 'Home', width: 780, height: 600,
  render(win, body) {
    const store = appStore('home', { devices: [
      { id: 'd1', name: 'Living Room Lights', room: 'Living Room', on: true, type: 'light' },
      { id: 'd2', name: 'Thermostat', room: 'Living Room', on: true, type: 'thermo', value: 71 },
      { id: 'd3', name: 'Front Door', room: 'Entry', on: false, type: 'lock' },
      { id: 'd4', name: 'Kitchen Lights', room: 'Kitchen', on: false, type: 'light' },
      { id: 'd5', name: 'Bedroom Fan', room: 'Bedroom', on: false, type: 'fan' },
      { id: 'd6', name: 'Garage Door', room: 'Garage', on: false, type: 'lock' },
    ] });
    const main = el('div', { class: 'gl-main scroll' });
    body.append(main);
    const EMOJI = { light: '💡', thermo: '🌡️', lock: '🔒', fan: '🌀' };
    function draw() {
      main.textContent = '';
      main.append(el('h1', { class: 'gl-h', text: 'My Home' }));
      const rooms = [...new Set(store.devices.map(d => d.room))];
      for (const r of rooms) {
        main.append(el('h3', { style: { margin: '18px 0 10px', fontSize: '14px', color: 'var(--text-2)' }, text: r }));
        const grid = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(160px,1fr))', gap: '11px' } });
        for (const d of store.devices.filter(x => x.room === r)) {
          grid.append(el('button', { style: { padding: '14px', borderRadius: '13px', textAlign: 'left', background: d.on ? 'var(--accent)' : 'var(--surface-3)', color: d.on ? 'var(--accent-fg)' : 'var(--text)', boxShadow: 'inset 0 0 0 .5px var(--stroke)' },
            onclick: () => { d.on = !d.on; saveApps(); draw(); } },
            el('div', { style: { fontSize: '24px', marginBottom: '7px' }, text: EMOJI[d.type] }),
            el('div', { style: { fontSize: '13px', fontWeight: '600' }, text: d.name }),
            el('div', { style: { fontSize: '11.5px', opacity: .75 }, text: d.type === 'thermo' ? `${d.value}°` : d.type === 'lock' ? (d.on ? 'Unlocked' : 'Locked') : (d.on ? 'On' : 'Off') })));
        }
        main.append(grid);
      }
      win.setTitle('Home');
    }
    draw();
    return {};
  },
};

export const findMyApp = simpleApp({ id: 'findmy', name: 'Find My', icon: 'FindMy', title: 'Devices', cards: [
  { t: "Daniel's MacBook Pro", d: 'This device — San Francisco, CA. Battery 82%.' },
  { t: "Daniel's iPhone", d: 'San Francisco, CA — 0.2 mi away. Last seen just now.' },
  { t: 'AirPods Pro', d: 'With this Mac. Connected.' },
  { t: 'AirTag — Keys', d: 'Home — last seen 2 hours ago.' },
] });

export const shortcutsApp = {
  id: 'shortcuts', name: 'Shortcuts', icon: 'Shortcuts', width: 800, height: 580,
  render(win, body) {
    const main = el('div', { class: 'gl-main scroll' });
    body.append(main);
    const SHORTCUTS = [
      { name: 'Dark Mode', emoji: '🌙', run: () => { state.theme = 'dark'; notify({ app: 'Shortcuts', title: 'Dark Mode', body: 'Appearance switched.' }); } },
      { name: 'Light Mode', emoji: '☀️', run: () => { state.theme = 'light'; notify({ app: 'Shortcuts', title: 'Light Mode', body: 'Appearance switched.' }); } },
      { name: 'Clear Glass', emoji: '🪟', run: () => { state.lgTint = 0.12; notify({ app: 'Shortcuts', title: 'Liquid Glass', body: 'Set to ultra clear.' }); } },
      { name: 'Tinted Glass', emoji: '🫗', run: () => { state.lgTint = 0.95; notify({ app: 'Shortcuts', title: 'Liquid Glass', body: 'Set to fully tinted.' }); } },
      { name: 'Focus On', emoji: '🎯', run: () => { state.dnd = true; notify({ app: 'Shortcuts', title: 'Do Not Disturb', body: 'Focus is on.' }); } },
      { name: 'Open Workspace', emoji: '🚀', run: () => { ['finder','terminal','notes'].forEach((a, i) => setTimeout(() => wm.openApp(a), i * 250)); } },
      { name: 'Random Wallpaper', emoji: '🖼️', run: () => { const w = pick(['Sonoma','Radial-Sky-Blue','Mac-Blue','Mac-Purple','Mac-Pink','iMac-Green','iMac-Orange']); state.wallpaper = `wallpapers/${w}.jpg`; notify({ app: 'Shortcuts', title: 'Wallpaper', body: w.replace(/-/g, ' ') }); } },
      { name: 'Close Everything', emoji: '🧹', run: () => { [...wm.windows.values()].forEach(wm.closeWindow); } },
    ];
    main.append(el('h1', { class: 'gl-h', text: 'All Shortcuts' }));
    const grid = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(160px,1fr))', gap: '13px' } });
    for (const s of SHORTCUTS) {
      grid.append(el('button', { style: { padding: '16px', borderRadius: '15px', textAlign: 'left', background: 'linear-gradient(145deg, var(--accent), color-mix(in srgb, var(--accent) 55%, #000))', color: '#fff', minHeight: '96px', display: 'grid', alignContent: 'space-between' }, onclick: s.run },
        el('div', { style: { fontSize: '26px' }, text: s.emoji }),
        el('div', { style: { fontSize: '13.5px', fontWeight: '600' }, text: s.name })));
    }
    main.append(grid);
    win.setTitle('Shortcuts');
    return {};
  },
};

export const journalApp = {
  id: 'journal', name: 'Journal', icon: 'Journal', width: 700, height: 580,
  render(win, body) {
    const store = appStore('journal', { entries: [{ id: 'j1', ts: Date.now() - 86400e3, text: 'Started rebuilding macOS in a browser tab. The Liquid Glass material took three attempts before the specular layer looked right.' }] });
    const main = el('div', { class: 'gl-main scroll' });
    body.append(main);
    win.els.tbRight.append(wm.tbButton('compose', 'New Entry', async () => {
      const t = await promptDialog({ title: 'New Journal Entry', body: 'What happened today?' });
      if (t) { store.entries.unshift({ id: uid('j'), ts: Date.now(), text: t }); saveApps(); draw(); }
    }));
    function draw() {
      main.textContent = '';
      main.append(el('h1', { class: 'gl-h', text: 'Journal' }));
      if (!store.entries.length) return main.append(wm.emptyState('book', 'No Entries', 'Write your first entry.'));
      for (const e of store.entries) {
        const card = el('div', { class: 'gl-card' },
          el('h3', { text: new Date(e.ts).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }) }),
          el('p', { class: 'sel', text: e.text }));
        card.addEventListener('contextmenu', ev => { ev.preventDefault(); openMenuAt([{ label: 'Delete Entry', action: () => { store.entries = store.entries.filter(x => x.id !== e.id); saveApps(); draw(); } }], ev.clientX, ev.clientY); });
        main.append(card);
      }
      win.setTitle('Journal');
    }
    draw();
    return {};
  },
};
