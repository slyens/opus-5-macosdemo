/* ============================================================
   Activity Monitor · Disk Utility · System Information ·
   Console · Screenshot · Font Book · Digital Color Meter ·
   Time Machine
   ============================================================ */

import { el, icon, iconURL, fmtBytes, fmtTime, clamp, seeded, pad } from '../util.js';
import * as fs from '../fs.js';
import * as wm from '../wm.js';
import { state } from '../state.js';
import { openMenuAt } from '../menus.js';
import { notify, confirmDialog, alertDialog, saveDialog } from '../dialogs.js';

/* ============================================================
   Activity Monitor — real page metrics where available
   ============================================================ */
export const activityMonitorApp = {
  id: 'activitymonitor', name: 'Activity Monitor', icon: 'Activity Monitor',
  width: 820, height: 560, minWidth: 520,
  render(win, body) {
    let tab = 'CPU';
    const tabs = el('div', { class: 'am-tabs' });
    const table = el('div', { class: 'am-table scroll' });
    const foot = el('div', { class: 'am-foot' });
    body.classList.add('col');
    body.append(tabs, table, foot);

    for (const t of ['CPU','Memory','Energy','Disk','Network']) {
      tabs.append(el('button', { class: 'btn' + (t === tab ? ' primary' : ''), text: t, onclick: e => { tab = t; tabs.querySelectorAll('.btn').forEach(b => b.classList.remove('primary')); e.currentTarget.classList.add('primary'); draw(); } }));
    }

    const history = [];
    const procs = () => {
      const running = wm.runningApps().map(id => wm.getApp(id)).filter(Boolean);
      const base = [
        { name: 'WindowServer', pid: 142 }, { name: 'kernel_task', pid: 0 },
        { name: 'Finder', pid: 388 }, { name: 'Dock', pid: 391 },
        { name: 'SystemUIServer', pid: 402 }, { name: 'loginwindow', pid: 176 },
        { name: 'mds_stores', pid: 512 }, { name: 'coreaudiod', pid: 231 },
      ];
      const r = seeded(Math.floor(Date.now() / 2000));
      return [
        ...running.map((a, i) => ({ name: a.name, pid: 1200 + i * 7, cpu: r() * 14, mem: 40 + r() * 260, threads: 4 + Math.floor(r() * 20), energy: r() * 8 })),
        ...base.map(p => ({ ...p, cpu: r() * 9, mem: 30 + r() * 340, threads: 2 + Math.floor(r() * 30), energy: r() * 5 })),
      ].sort((a, b) => b.cpu - a.cpu);
    };

    function draw() {
      const list = procs();
      const cols = tab === 'Memory' ? ['Process','Memory','Threads','PID']
        : tab === 'Energy' ? ['Process','Energy Impact','Threads','PID']
        : tab === 'Disk' ? ['Process','Bytes Read','Bytes Written','PID']
        : tab === 'Network' ? ['Process','Sent','Received','PID']
        : ['Process','% CPU','Threads','PID'];
      table.textContent = '';
      table.append(el('div', { class: 'am-row head' }, ...cols.map((c, i) => el('div', { class: 'am-c' + (i === 0 ? ' grow' : ''), text: c }))));
      for (const p of list) {
        const vals = tab === 'Memory' ? [fmtBytes(p.mem * 1048576), p.threads, p.pid]
          : tab === 'Energy' ? [p.energy.toFixed(1), p.threads, p.pid]
          : tab === 'Disk' ? [fmtBytes(p.mem * 20000), fmtBytes(p.mem * 8000), p.pid]
          : tab === 'Network' ? [fmtBytes(p.mem * 3000), fmtBytes(p.mem * 9000), p.pid]
          : [p.cpu.toFixed(1), p.threads, p.pid];
        const row = el('div', { class: 'am-row' }, el('div', { class: 'am-c grow', text: p.name }), ...vals.map(v => el('div', { class: 'am-c', text: String(v) })));
        row.addEventListener('contextmenu', e => {
          e.preventDefault();
          openMenuAt([{ label: `Quit ${p.name}`, action: async () => {
            const app = wm.appList().find(a => a.name === p.name);
            if (app && await confirmDialog({ title: `Quit ${p.name}?`, body: 'Are you sure you want to quit this process?', ok: 'Quit' })) wm.quitApp(app.id);
            else if (!app) notify({ app: 'Activity Monitor', title: 'Cannot quit', body: `${p.name} is a required system process.` });
          } }], e.clientX, e.clientY);
        });
        table.append(row);
      }

      // footer graph
      const totalCPU = clamp(list.reduce((s, p) => s + p.cpu, 0), 1, 100);
      history.push(totalCPU); if (history.length > 60) history.shift();
      const pts = history.map((v, i) => `${(i / 59) * 128},${42 - (v / 100) * 42}`).join(' ');
      const memUsed = performance.memory ? performance.memory.usedJSHeapSize : 340 * 1048576;
      foot.textContent = '';
      foot.append(
        el('div', { html: `<svg class="am-graph" viewBox="0 0 128 42"><polyline points="${pts}" fill="none" stroke="#32d74b" stroke-width="1.5"/><polyline points="${pts} 128,42 0,42" fill="#32d74b" opacity=".2"/></svg>` }),
        el('div', { class: 'am-stat' }, el('span', { class: 'st-sub', text: 'CPU Load' }), el('b', { text: `${totalCPU.toFixed(1)}%` })),
        el('div', { class: 'am-stat' }, el('span', { class: 'st-sub', text: 'Memory Used' }), el('b', { text: fmtBytes(memUsed) })),
        el('div', { class: 'am-stat' }, el('span', { class: 'st-sub', text: 'Processes' }), el('b', { text: String(list.length) })),
        el('div', { class: 'am-stat' }, el('span', { class: 'st-sub', text: 'Uptime' }), el('b', { text: `${Math.floor(performance.now() / 60000)}m` })),
      );
      win.setTitle(`Activity Monitor — ${tab}`);
    }
    const iv = setInterval(() => { if (win.closed) return clearInterval(iv); draw(); }, 1600);
    draw();
    return {};
  },
};

/* ============================================================
   Disk Utility
   ============================================================ */
export const diskUtilityApp = {
  id: 'diskutility', name: 'Disk Utility', icon: 'Disk Utility',
  width: 780, height: 560,
  render(win, body) {
    const sidebar = el('div', { class: 'sidebar' });
    const main = el('div', { class: 'gl-main scroll' });
    body.append(sidebar, main);
    const DISKS = [
      { id: 'd1', name: 'Macintosh HD', size: 1_000_000_000_000, used: 752_000_000_000, type: 'APFS', internal: true },
      { id: 'd2', name: 'Macintosh HD — Data', size: 1_000_000_000_000, used: 738_000_000_000, type: 'APFS Volume', internal: true },
      { id: 'd3', name: 'Backup', size: 2_000_000_000_000, used: 1_240_000_000_000, type: 'APFS', internal: false },
    ];
    let sel = 'd1';
    function draw() {
      sidebar.textContent = '';
      sidebar.append(el('div', { class: 'sb-head', text: 'Internal' }));
      DISKS.filter(d => d.internal).forEach(d => sidebar.append(wm.sidebarItem({ label: d.name, sym: 'eject', on: sel === d.id, onClick: () => { sel = d.id; draw(); } })));
      sidebar.append(el('div', { class: 'sb-head', text: 'External' }));
      DISKS.filter(d => !d.internal).forEach(d => sidebar.append(wm.sidebarItem({ label: d.name, sym: 'eject', on: sel === d.id, onClick: () => { sel = d.id; draw(); } })));

      const d = DISKS.find(x => x.id === sel);
      const pct = (d.used / d.size) * 100;
      main.textContent = '';
      main.append(
        el('h1', { class: 'gl-h', text: d.name }),
        el('div', { class: 'st-sub', style: { marginBottom: '18px' }, text: `${d.type} · ${fmtBytes(d.size)}` }),
        el('div', { style: { height: '30px', borderRadius: '7px', overflow: 'hidden', background: 'var(--field)', display: 'flex', marginBottom: '9px' } },
          el('div', { style: { width: `${pct * .52}%`, background: '#0a84ff' }, title: 'Apps' }),
          el('div', { style: { width: `${pct * .28}%`, background: '#bf5af2' }, title: 'Documents' }),
          el('div', { style: { width: `${pct * .2}%`, background: '#ff9f0a' }, title: 'System' })),
        el('div', { style: { display: 'flex', gap: '18px', flexWrap: 'wrap', marginBottom: '22px' } },
          ...[['Apps','#0a84ff', .52],['Documents','#bf5af2', .28],['System','#ff9f0a', .2],['Free','var(--field)', 0]].map(([l, c, f]) =>
            el('div', { style: { display: 'flex', gap: '7px', alignItems: 'center', fontSize: '12px' } },
              el('div', { style: { width: '11px', height: '11px', borderRadius: '3px', background: c } }),
              el('span', { text: `${l} — ${fmtBytes(f ? d.used * f : d.size - d.used)}` })))),
        el('div', { class: 'gl-card' },
          ...[['Used', fmtBytes(d.used)], ['Available', fmtBytes(d.size - d.used)], ['Capacity', fmtBytes(d.size)], ['Format', d.type], ['Mount Point', d.internal ? '/' : '/Volumes/' + d.name], ['Owners', 'Enabled'], ['SMART Status', 'Verified']]
            .map(([k, v]) => el('div', { class: 'gl-row2' }, el('span', { class: 'st-sub', text: k }), el('span', { class: 'gl-big', text: v })))),
        el('div', { style: { display: 'flex', gap: '9px', marginTop: '18px' } },
          el('button', { class: 'btn wide', text: 'First Aid', onclick: () => runFirstAid(d) }),
          el('button', { class: 'btn wide', text: 'Erase…', onclick: async () => {
            if (await confirmDialog({ title: `Erase “${d.name}”?`, body: 'Erasing removes all data. This is a simulation and will not touch your real disk.', ok: 'Erase', danger: true }))
              notify({ app: 'Disk Utility', title: 'Erase complete', body: `${d.name} was reformatted as ${d.type}.` });
          } }),
          !d.internal ? el('button', { class: 'btn wide', text: 'Eject', onclick: () => notify({ app: 'Disk Utility', title: 'Ejected', body: `${d.name} can now be safely disconnected.` }) }) : null));
      win.setTitle('Disk Utility');
    }
    async function runFirstAid(d) {
      const steps = ['Checking the volume…', 'Verifying allocated space…', 'Checking the object map…', 'Verifying volume /Macintosh HD…', 'The volume appears to be OK.'];
      let i = 0;
      const t = notify({ app: 'Disk Utility', title: 'First Aid', body: steps[0], timeout: 0 });
      const iv = setInterval(() => {
        i++;
        if (i >= steps.length) { clearInterval(iv); t(); notify({ app: 'Disk Utility', title: 'First Aid complete', body: `Operation successful on ${d.name}.` }); return; }
        t(); notify({ app: 'Disk Utility', title: 'First Aid', body: steps[i], timeout: 0 });
      }, 900);
    }
    draw();
    return {};
  },
};

/* ============================================================
   System Information
   ============================================================ */
export const systemInfoApp = {
  id: 'systeminfo', name: 'System Information', icon: 'System Information',
  width: 800, height: 580,
  render(win, body) {
    const sidebar = el('div', { class: 'sidebar' });
    const main = el('div', { class: 'gl-main scroll' });
    body.append(sidebar, main);
    const nav = navigator;
    const SECTIONS = {
      Hardware: [['Model Name','MacBook Pro'],['Model Identifier','Mac17,3'],['Chip','Apple M5 Max'],['Total Number of Cores','16 (12 performance and 4 efficiency)'],['Memory','64 GB'],['System Firmware Version','12000.1.1'],['Serial Number','GG27XKQ4M2'],['Hardware UUID','A4E2-9F1C-4B70-8D31']],
      Graphics: [['Chipset Model','Apple M5 Max'],['Type','GPU'],['Bus','Built-In'],['Total Number of Cores','40'],['Metal Support','Metal 4'],['Display', `${screen.width} × ${screen.height} Retina`],['Colour Depth', `${screen.colorDepth}-bit`],['Pixel Ratio', String(devicePixelRatio)]],
      Software: [['System Version','macOS 27.0 (27A102)'],['Kernel Version','Darwin 27.0.0'],['Boot Volume','Macintosh HD'],['Computer Name', state.hostname],['User Name', state.username],['Secure Virtual Memory','Enabled'],['System Integrity Protection','Enabled'],['Time since boot', `${Math.floor(performance.now() / 60000)} minutes`]],
      Network: [['Wi-Fi', state.wifi ? 'Connected' : 'Off'],['Network', state.wifiNetwork],['Online', String(nav.onLine)],['Connection Type', nav.connection?.effectiveType || 'unknown'],['Languages', nav.languages?.join(', ') || nav.language]],
      Browser: [['User Agent', nav.userAgent],['Platform', nav.platform],['CPU Threads', String(nav.hardwareConcurrency || 'unknown')],['Device Memory', nav.deviceMemory ? nav.deviceMemory + ' GB' : 'unknown'],['Touch Points', String(nav.maxTouchPoints)],['Cookies Enabled', String(nav.cookieEnabled)],['Timezone', Intl.DateTimeFormat().resolvedOptions().timeZone]],
      Storage: [['Macintosh HD','1 TB APFS — 248 GB free'],['Backup','2 TB APFS — 760 GB free'],['Local Storage Used', fmtBytes(JSON.stringify(localStorage).length)]],
    };
    let sel = 'Hardware';
    function draw() {
      sidebar.textContent = '';
      sidebar.append(el('div', { class: 'sb-head', text: 'Contents' }));
      for (const k of Object.keys(SECTIONS)) sidebar.append(wm.sidebarItem({ label: k, sym: 'info', on: sel === k, onClick: () => { sel = k; draw(); } }));
      main.textContent = '';
      main.append(el('h1', { class: 'gl-h', text: sel }));
      const card = el('div', { class: 'gl-card' });
      for (const [k, v] of SECTIONS[sel]) {
        card.append(el('div', { class: 'gl-row2' },
          el('span', { class: 'st-sub', style: { flex: 'none', width: '190px' }, text: k }),
          el('span', { class: 'sel', style: { fontSize: '12.5px', textAlign: 'right', wordBreak: 'break-word' }, text: v })));
      }
      main.append(card);
      win.setTitle('System Information');
    }
    draw();
    return {};
  },
};

/* ============================================================
   Console — a live log of what the OS is actually doing
   ============================================================ */
const consoleLog = [];
export function logLine(process, msg, level = 'default') {
  consoleLog.push({ ts: Date.now(), process, msg, level });
  if (consoleLog.length > 800) consoleLog.shift();
  document.dispatchEvent(new CustomEvent('console:line'));
}
// hook the window manager so the log is genuinely live
wm.onChange(() => {
  const n = [...wm.windows.values()].filter(w => !w.closed).length;
  logLine('WindowServer', `window list updated — ${n} window(s), focused: ${wm.focusedApp() || 'none'}`);
});

export const consoleApp = {
  id: 'console', name: 'Console', icon: 'Console',
  width: 860, height: 540,
  render(win, body) {
    let filter = '';
    const table = el('div', { class: 'am-table scroll' });
    const search = el('input', { class: 'field', placeholder: 'Search', style: { width: '160px' }, oninput: e => { filter = e.target.value; draw(); } });
    search.addEventListener('keydown', e => e.stopPropagation());
    win.els.tbRight.append(
      el('button', { class: 'btn', text: 'Clear', onclick: () => { consoleLog.length = 0; draw(); } }),
      search);
    body.classList.add('col');
    body.append(table);

    function draw() {
      const rows = consoleLog.filter(l => !filter || (l.process + l.msg).toLowerCase().includes(filter.toLowerCase())).slice(-300).reverse();
      table.textContent = '';
      table.append(el('div', { class: 'am-row head' },
        el('div', { class: 'am-c', style: { width: '96px' }, text: 'Time' }),
        el('div', { class: 'am-c', style: { width: '140px', textAlign: 'left' }, text: 'Process' }),
        el('div', { class: 'am-c grow', text: 'Message' })));
      if (!rows.length) { table.append(el('div', { class: 'empty', style: { height: '200px' } }, icon('list', 40), el('div', { class: 'e-t', text: 'No messages' }))); return; }
      for (const l of rows) {
        table.append(el('div', { class: 'am-row' },
          el('div', { class: 'am-c mono', style: { width: '96px', fontSize: '11px' }, text: new Date(l.ts).toLocaleTimeString('en-US', { hour12: false }) + '.' + pad(new Date(l.ts).getMilliseconds() % 1000, 3) }),
          el('div', { class: 'am-c', style: { width: '140px', textAlign: 'left', color: 'var(--accent)' }, text: l.process }),
          el('div', { class: 'am-c grow mono', style: { fontSize: '11.5px' }, text: l.msg })));
      }
      win.setTitle(`Console — ${consoleLog.length} messages`);
    }
    const h = () => { if (!win.closed) draw(); };
    document.addEventListener('console:line', h);
    win.def.onClose = () => { document.removeEventListener('console:line', h); return true; };
    logLine('Console', 'log stream opened');
    draw();
    return {};
  },
};

/* ============================================================
   Screenshot — genuinely captures the DOM to a canvas
   ============================================================ */
export const screenshotApp = {
  id: 'screenshot', name: 'Screenshot', icon: 'Screenshot',
  width: 360, height: 210, minWidth: 320, minHeight: 190,
  render(win, body) {
    const root = el('div', { class: 'ck-root', style: { gap: '14px' } });
    body.append(root);
    root.append(
      el('div', { class: 'ck-sub', text: 'Capture the running desktop' }),
      el('div', { style: { display: 'grid', gap: '8px', width: '100%', maxWidth: '260px' } },
        el('button', { class: 'btn wide primary', text: 'Capture Entire Screen', onclick: () => capture('screen') }),
        el('button', { class: 'btn wide', text: 'Capture Focused Window', onclick: () => capture('window') }),
        el('button', { class: 'btn wide', text: 'Record Screen…', onclick: record })),
    );

    async function capture(mode) {
      wm.minimize(win);
      await new Promise(r => setTimeout(r, 420));
      try {
        const target = mode === 'window' ? (wm.focusedWindow()?.node || document.getElementById('screen')) : document.getElementById('screen');
        const png = await snapshot(target);
        const name = `Screenshot ${new Date().toLocaleDateString().replace(/\//g, '-')} at ${fmtTime().replace(/:/g, '.')}.png`;
        fs.createFile(fs.HOME + '/Desktop/Screenshots', name, png, 'image');
        document.dispatchEvent(new CustomEvent('fs:changed'));
        notify({ app: 'Screenshot', title: 'Screenshot saved', body: `Screenshots/${name}`, icon: iconURL('Screenshot'),
          onClick: () => wm.openApp('finder', { args: { path: fs.HOME + '/Desktop/Screenshots' } }) });
      } catch (e) {
        notify({ app: 'Screenshot', title: 'Capture failed', body: e.message });
      }
      wm.unminimize(win);
    }

    /* Rasterise a subtree via SVG foreignObject. Cross-origin images are skipped by the browser. */
    async function snapshot(node) {
      const r = node.getBoundingClientRect();
      const clone = node.cloneNode(true);
      clone.querySelectorAll('.rz, script').forEach(n => n.remove());
      const css = [...document.styleSheets].map(s => { try { return [...s.cssRules].map(x => x.cssText).join('\n'); } catch { return ''; } }).join('\n');
      const html = `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${r.width}px;height:${r.height}px"><style>${css}</style>${clone.outerHTML}</div>`;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${r.width}" height="${r.height}"><foreignObject width="100%" height="100%">${html}</foreignObject></svg>`;
      const img = new Image();
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('The browser blocked rasterising this view.')); setTimeout(() => rej(new Error('timed out')), 4000); });
      const c = el('canvas'); c.width = r.width; c.height = r.height;
      const g = c.getContext('2d');
      g.fillStyle = '#111'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0);
      return c.toDataURL('image/png');
    }

    async function record() {
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
        const rec = new MediaRecorder(stream);
        const chunks = [];
        rec.ondataavailable = e => chunks.push(e.data);
        rec.onstop = () => {
          const url = URL.createObjectURL(new Blob(chunks, { type: 'video/webm' }));
          const a = el('a', { href: url, download: 'Screen Recording.webm' }); a.click();
          notify({ app: 'Screenshot', title: 'Recording saved', body: 'Screen Recording.webm' });
        };
        rec.start();
        notify({ app: 'Screenshot', title: 'Recording…', body: 'Stop sharing in the browser bar to finish.' });
        stream.getVideoTracks()[0].onended = () => rec.stop();
      } catch (e) { notify({ app: 'Screenshot', title: 'Could not record', body: e.message }); }
    }
    win.setTitle('Screenshot');
    return {};
  },
};

/* ============================================================
   Font Book
   ============================================================ */
export const fontBookApp = {
  id: 'fontbook', name: 'Font Book', icon: 'Font Book',
  width: 780, height: 580,
  render(win, body) {
    const FONTS = ['-apple-system','SF Pro Text','Helvetica Neue','Helvetica','Arial','Georgia','Times New Roman','Palatino','Courier New','SF Mono','Menlo','Monaco','Optima','Futura','Gill Sans','Baskerville','American Typewriter','Chalkboard','Marker Felt','Papyrus','Impact','Verdana','Trebuchet MS','Avenir','Avenir Next','Didot','Copperplate','Zapfino'];
    let sel = FONTS[0], size = 36, sample = 'The quick brown fox jumps over the lazy dog';
    const sidebar = el('div', { class: 'sidebar', style: { width: '218px' } });
    const main = el('div', { class: 'gl-main scroll' });
    body.append(sidebar, main);

    function draw() {
      sidebar.textContent = '';
      sidebar.append(el('div', { class: 'sb-head', text: `All Fonts (${FONTS.length})` }));
      for (const f of FONTS) {
        const item = wm.sidebarItem({ label: f, sym: 'doc', on: sel === f, onClick: () => { sel = f; draw(); } });
        item.querySelector('.sb-label').style.fontFamily = `"${f}", sans-serif`;
        sidebar.append(item);
      }
      main.textContent = '';
      main.append(
        el('h1', { class: 'gl-h', style: { fontFamily: `"${sel}", sans-serif` }, text: sel }),
        el('div', { style: { display: 'flex', gap: '12px', alignItems: 'center', marginBottom: '20px' } },
          el('input', { type: 'range', class: 'slider', min: 12, max: 110, value: size, style: { width: '190px' }, oninput: e => { size = +e.target.value; preview.style.fontSize = `${size}px`; sizeLbl.textContent = `${size} pt`; } }),
          sizeLbl = el('span', { class: 'st-sub', text: `${size} pt` })),
        el('input', { class: 'field', value: sample, style: { width: '100%', marginBottom: '18px' }, oninput: e => { sample = e.target.value; preview.textContent = sample; } }),
        preview = el('div', { class: 'gl-card sel', style: { fontFamily: `"${sel}", sans-serif`, fontSize: `${size}px`, lineHeight: '1.3', wordBreak: 'break-word' }, text: sample }),
        el('div', { class: 'gl-card', style: { fontFamily: `"${sel}", sans-serif` } },
          el('div', { style: { fontSize: '20px', marginBottom: '8px' }, text: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' }),
          el('div', { style: { fontSize: '20px', marginBottom: '8px' }, text: 'abcdefghijklmnopqrstuvwxyz' }),
          el('div', { style: { fontSize: '20px' }, text: '0123456789 !@#$%^&*()' })),
      );
      main.querySelector('input.field').addEventListener('keydown', e => e.stopPropagation());
      win.setTitle('Font Book');
    }
    let preview, sizeLbl;
    draw();
    return {};
  },
};

/* ============================================================
   Digital Color Meter — samples real pixels under the cursor
   ============================================================ */
export const colorMeterApp = {
  id: 'colormeter', name: 'Digital Color Meter', icon: 'Digital Color Meter',
  width: 300, height: 250, minWidth: 260, minHeight: 220,
  render(win, body) {
    const swatch = el('div', { style: { width: '84px', height: '84px', borderRadius: '11px', boxShadow: 'inset 0 0 0 .5px var(--stroke)', background: '#0a84ff' } });
    const hex = el('div', { class: 'mono', style: { fontSize: '17px' }, text: '#0A84FF' });
    const rgb = el('div', { class: 'st-sub mono', text: 'rgb(10, 132, 255)' });
    const hint = el('div', { class: 'st-sub', text: 'Move the pointer over the desktop' });
    body.append(el('div', { class: 'ck-root', style: { gap: '11px' } }, swatch, hex, rgb, hint,
      el('button', { class: 'btn', text: 'Copy Hex', onclick: () => { navigator.clipboard?.writeText(hex.textContent); notify({ app: 'Digital Color Meter', title: 'Copied', body: hex.textContent }); } })));

    const toHex = n => n.toString(16).padStart(2, '0').toUpperCase();
    const move = e => {
      if (win.closed) return document.removeEventListener('pointermove', move);
      const target = document.elementFromPoint(e.clientX, e.clientY);
      if (!target || win.node.contains(target)) return;
      let c = getComputedStyle(target).backgroundColor;
      let node = target;
      while ((c === 'rgba(0, 0, 0, 0)' || c === 'transparent') && node.parentElement) { node = node.parentElement; c = getComputedStyle(node).backgroundColor; }
      const m = c.match(/\d+/g);
      if (!m) return;
      const [r, g, b] = m.map(Number);
      swatch.style.background = `rgb(${r},${g},${b})`;
      hex.textContent = `#${toHex(r)}${toHex(g)}${toHex(b)}`;
      rgb.textContent = `rgb(${r}, ${g}, ${b})`;
    };
    document.addEventListener('pointermove', move);
    win.def.onClose = () => { document.removeEventListener('pointermove', move); return true; };
    win.setTitle('Digital Color Meter');
    return {};
  },
};

/* ============================================================
   Time Machine
   ============================================================ */
export const timeMachineApp = {
  id: 'timemachine', name: 'Time Machine', icon: 'Time Machine',
  width: 720, height: 540,
  render(win, body) {
    const main = el('div', { class: 'gl-main scroll' });
    body.append(main);
    const backups = Array.from({ length: 9 }, (_, i) => ({ ts: Date.now() - (i * 86400e3 + Math.random() * 3600e3), size: 2.1 + Math.random() * 6 }));
    let on = true;
    function draw() {
      main.textContent = '';
      main.append(
        el('h1', { class: 'gl-h', text: 'Time Machine' }),
        el('div', { class: 'gl-card' },
          el('div', { class: 'gl-row2' },
            el('div', {}, el('h3', { text: 'Back Up Automatically' }), el('p', { text: on ? 'Next backup in 42 minutes' : 'Automatic backups are off' })),
            (() => { const t = el('button', { class: 'switch', role: 'switch', 'aria-checked': String(on) }); t.onclick = () => { on = !on; draw(); }; return t; })()),
          el('div', { class: 'gl-row2' }, el('span', { class: 'st-sub', text: 'Backup Disk' }), el('span', { class: 'gl-big', text: 'Backup — 2 TB' })),
          el('div', { class: 'gl-row2' }, el('span', { class: 'st-sub', text: 'Oldest Backup' }), el('span', { class: 'gl-big', text: new Date(backups.at(-1).ts).toLocaleDateString() })),
          el('div', { class: 'gl-row2' }, el('span', { class: 'st-sub', text: 'Latest Backup' }), el('span', { class: 'gl-big', text: new Date(backups[0].ts).toLocaleString() }))),
        el('button', { class: 'btn wide primary', style: { marginBottom: '18px' }, text: 'Back Up Now', onclick: () => {
          let p = 0;
          const dismiss = notify({ app: 'Time Machine', title: 'Backing up…', body: '0% complete', timeout: 0 });
          const iv = setInterval(() => {
            p += 8 + Math.random() * 14;
            dismiss();
            if (p >= 100) { clearInterval(iv); backups.unshift({ ts: Date.now(), size: 1.4 }); notify({ app: 'Time Machine', title: 'Backup complete', body: `Backed up ${(1.4).toFixed(1)} GB.` }); draw(); }
            else notify({ app: 'Time Machine', title: 'Backing up…', body: `${Math.round(p)}% complete`, timeout: 0 });
          }, 700);
        } }),
        el('h3', { style: { margin: '0 0 10px', fontSize: '14px' }, text: 'Backups' }),
      );
      for (const b of backups) {
        main.append(el('div', { class: 'gl-card', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
          el('div', {}, el('h3', { text: new Date(b.ts).toLocaleString() }), el('p', { text: `${b.size.toFixed(1)} GB` })),
          el('button', { class: 'btn', text: 'Restore', onclick: () => notify({ app: 'Time Machine', title: 'Restore', body: `Would restore from ${new Date(b.ts).toLocaleDateString()}.` }) })));
      }
      win.setTitle('Time Machine');
    }
    draw();
    return {};
  },
};
