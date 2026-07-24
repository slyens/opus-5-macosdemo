/* ============================================================
   Safari · Mail · Messages · FaceTime
   ============================================================ */

import { el, icon, iconURL, uid, fmtRelative, fmtTime, esc, pick, seeded } from '../util.js';
import * as fs from '../fs.js';
import * as wm from '../wm.js';
import { state, appStore, saveApps } from '../state.js';
import { openMenuAt } from '../menus.js';
import { promptDialog, confirmDialog, notify } from '../dialogs.js';

/* ============================================================
   Safari
   ============================================================ */
const FAVORITES = [
  { name: 'Apple', host: 'apple.com', emoji: '', color: '#333' },
  { name: 'Wikipedia', host: 'wikipedia.org', emoji: 'W', color: '#3a3a3a' },
  { name: 'Hacker News', host: 'news.ycombinator.com', emoji: 'Y', color: '#ff6600' },
  { name: 'MDN', host: 'developer.mozilla.org', emoji: 'M', color: '#000' },
  { name: 'GitHub', host: 'github.com', emoji: '', color: '#24292e' },
  { name: 'Golden Gate', host: 'goldengate.local', emoji: '🌉', color: '#c0392b' },
  { name: 'Weather', host: 'weather.local', emoji: '⛅', color: '#0a84ff' },
  { name: 'Read Me', host: 'file.local', emoji: '📄', color: '#8e8e93' },
];

export const safariApp = {
  id: 'safari', name: 'Safari', icon: 'Safari',
  width: 1000, height: 660, minWidth: 480, minHeight: 320,
  singleton: false,
  help: 'Tabs, history, bookmarks and a reader. Local pages render inline; real URLs open in a frame where the site allows it.',
  menus: win => ({
    File: [
      { label: 'New Window', key: '⌘N', action: () => wm.openApp('safari', { forceNew: true }) },
      { label: 'New Tab', key: '⌘T', action: () => win?.api?.newTab() },
      '-',
      { label: 'Close Tab', key: '⌘W', action: () => win?.api?.closeTab() },
    ],
    History: () => {
      const h = win?.api?.history() || [];
      return h.length ? [...h.slice(0, 12).map(u => ({ label: u, action: () => win.api.go(u) })), '-', { label: 'Clear History', action: () => win.api.clearHistory() }]
                      : [{ label: 'No History', disabled: true }];
    },
    Bookmarks: () => {
      const b = win?.api?.bookmarks() || [];
      return [{ label: 'Add Bookmark', key: '⌘D', action: () => win.api.bookmark() }, '-',
        ...(b.length ? b.map(x => ({ label: x.title, action: () => win.api.go(x.url) })) : [{ label: 'No Bookmarks', disabled: true }])];
    },
  }),
  render(win, body, args) { return buildSafari(win, body, args); },
  onArgs(win, args) { if (args?.search) win.api?.go(args.search); if (args?.file) win.api?.openFile(args.file); },
};

function buildSafari(win, body, args = {}) {
  const store = appStore('safari', { history: [], bookmarks: [{ title: 'Apple', url: 'apple.com' }] });
  let tabs = [{ id: uid('t'), title: 'Start Page', url: '' }];
  let active = 0;

  const tabBar = el('div', { class: 'sf-tabs' });
  const page   = el('div', { class: 'sf-page scroll' });
  const progress = el('div', { class: 'sf-progress', style: { width: '0', opacity: '0' } });
  const wrap = el('div', { class: 'sf-body' }, tabBar, el('div', { style: { position: 'relative', flex: 1, display: 'flex', minHeight: 0 } }, progress, page));
  body.append(wrap);

  const urlBar = el('input', { class: 'sf-url', placeholder: 'Search or enter website name', spellcheck: 'false' });
  urlBar.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') api.go(urlBar.value);
    if (e.key === 'Escape') { urlBar.value = tabs[active].url; urlBar.blur(); }
  });
  urlBar.addEventListener('focus', () => urlBar.select());

  const backB = wm.tbButton('chevL', 'Back', () => api.back());
  const fwdB  = wm.tbButton('chevR', 'Forward', () => api.forward());
  win.els.tbLeft.append(wm.tbButton('sidebarIco', 'Sidebar', () => api.toggleSidebar()), el('div', { style: { width: '5px' } }), backB, fwdB);
  win.els.titleEl.remove();
  win.els.tbLeft.after(el('div', { style: { flex: 1, display: 'flex', padding: '0 10px', minWidth: 0 } }, urlBar));
  win.els.tbRight.append(
    wm.tbButton('reload', 'Reload', () => api.reload()),
    wm.tbButton('share', 'Share', () => api.bookmark()),
    wm.tbButton('plus', 'New Tab', () => api.newTab()),
  );

  const histStack = [], fwdStack = [];

  function drawTabs() {
    tabBar.style.display = tabs.length > 1 ? '' : 'none';
    tabBar.textContent = '';
    tabs.forEach((t, i) => {
      tabBar.append(el('div', { class: 'sf-tab' + (i === active ? ' on' : ''), onclick: () => { active = i; render(); } },
        el('span', { text: t.title }),
        el('button', { class: 'sf-x', text: '✕', onclick: e => { e.stopPropagation(); api.closeTab(i); } })));
    });
  }

  function loading(done) {
    progress.style.opacity = done ? '0' : '1';
    progress.style.width = done ? '100%' : '32%';
    if (!done) setTimeout(() => { progress.style.width = '78%'; }, 180);
    else setTimeout(() => { progress.style.width = '0'; }, 320);
  }

  function render() {
    const t = tabs[active];
    drawTabs();
    urlBar.value = t.url;
    win.setTitle(t.title);
    backB.classList.toggle('disabled', !histStack.length);
    fwdB.classList.toggle('disabled', !fwdStack.length);
    page.textContent = '';
    page.scrollTop = 0;

    if (!t.url) return page.append(startPage());
    const local = localPage(t.url);
    if (local) { page.append(local); loading(true); return; }

    // real URL — try an iframe, offer a fallback if the site blocks embedding
    loading(false);
    const url = t.url.startsWith('http') ? t.url : 'https://' + t.url;
    const frame = el('iframe', { class: 'sf-frame', src: url, referrerpolicy: 'no-referrer',
      sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups' });
    const fallback = el('div', { class: 'sf-doc' },
      el('h1', { text: 'Can’t open this page' }),
      el('p', { text: `${new URL(url).hostname} refuses to be displayed in a frame. Most large sites set X-Frame-Options, which a page-hosted browser cannot bypass.` }),
      el('button', { class: 'btn wide primary', text: 'Open in a real tab', onclick: () => window.open(url, '_blank', 'noopener') }),
      el('p', { style: { marginTop: '18px' }, text: 'Try one of the built-in pages instead: goldengate.local, weather.local, file.local' }));
    let loaded = false;
    frame.addEventListener('load', () => { loaded = true; loading(true); });
    page.append(frame);
    setTimeout(() => { if (!loaded) { page.textContent = ''; page.append(fallback); loading(true); } }, 2600);
  }

  function startPage() {
    const grid = el('div', { class: 'sf-fav' });
    for (const f of FAVORITES) {
      grid.append(el('button', { class: 'sf-favi', onclick: () => api.go(f.host) },
        el('div', { class: 'sf-favtile', style: { background: f.color }, text: f.emoji || f.name[0] }),
        el('span', { text: f.name })));
    }
    const recent = el('div', { class: 'sf-fav' });
    for (const u of store.history.slice(0, 8)) {
      recent.append(el('button', { class: 'sf-favi', onclick: () => api.go(u) },
        el('div', { class: 'sf-favtile', style: { background: 'var(--surface-3)', color: 'var(--text-2)' } }, icon('clock', 24)),
        el('span', { text: u })));
    }
    return el('div', { class: 'sf-start' },
      el('div', {}, el('h2', { text: 'Favourites' }), grid),
      store.history.length ? el('div', {}, el('h2', { text: 'Recently Visited' }), recent) : null,
      el('div', { style: { color: 'var(--text-3)', fontSize: '12px', textAlign: 'center' } },
        el('p', { text: 'Privacy Report — Safari prevented 14 trackers from profiling you.' })));
  }

  /* built-in local pages */
  function localPage(url) {
    const u = url.toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
    if (u === 'goldengate.local') return doc('macOS 27 Golden Gate', `
      <p>Announced at WWDC26, <b>Golden Gate</b> is the follow-up to Tahoe. It is mostly a refinement release, and most of the refinement is aimed squarely at Liquid Glass.</p>
      <h2>What changed</h2>
      <p>Content behind the glass is diffused more aggressively, so text stays readable over busy wallpapers. A new slider in Settings lets you place Liquid Glass anywhere between <i>ultra clear</i> and <i>fully tinted</i>.</p>
      <p>Sidebars are edge-to-edge. Every window shares one corner radius. The menu bar battery icon matches iOS. Apps launch up to 30% faster, and Screen Recording can finally capture system audio.</p>
      <h2>Try it here</h2>
      <p>Open <code>System Settings › Appearance</code> and drag the Liquid Glass slider. Every panel in this page-based re-creation responds live.</p>`);
    if (u === 'weather.local') {
      const r = seeded(new Date().getDate() * 7);
      return doc('Weather — San Francisco', `<p style="font-size:60px;margin:0">${Math.round(58 + r() * 16)}°</p><p>Partly cloudy. Wind 12 mph WNW. Humidity 71%.</p><p>Fog rolling in over the bridge by evening, as usual.</p>`);
    }
    if (u === 'file.local') {
      try { return doc('Read Me.txt', `<pre>${esc(fs.readFile(fs.HOME + '/Desktop/Read Me.txt'))}</pre>`); } catch { return doc('Not found', '<p>File missing.</p>'); }
    }
    if (u.startsWith('search:')) {
      const q = url.slice(7);
      return doc(`Results for “${q}”`, `<p>This browser has no search index — that would require a real network backend.</p><p>Try the built-in pages: <a href="#" data-go="goldengate.local">goldengate.local</a>, <a href="#" data-go="weather.local">weather.local</a>, <a href="#" data-go="file.local">file.local</a></p>`);
    }
    return null;
  }
  function doc(title, html) {
    const d = el('div', { class: 'sf-doc' }, el('h1', { text: title }), el('div', { html }));
    d.addEventListener('click', e => { const g = e.target.dataset?.go; if (g) { e.preventDefault(); api.go(g); } });
    tabs[active].title = title;
    return d;
  }

  const api = {
    go(input) {
      let url = String(input || '').trim();
      if (!url) return;
      const isURL = /^https?:\/\//.test(url) || /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(url);
      if (!isURL) url = 'search:' + url;
      const t = tabs[active];
      if (t.url) histStack.push(t.url);
      fwdStack.length = 0;
      t.url = url;
      t.title = url.replace(/^https?:\/\//, '').split('/')[0] || 'Untitled';
      if (!url.startsWith('search:')) {
        store.history = [url, ...store.history.filter(h => h !== url)].slice(0, 40);
        saveApps();
      }
      render();
    },
    openFile(p) { try { const c = fs.readFile(p); const t = tabs[active]; t.url = 'file://' + p; t.title = fs.basename(p); render(); page.textContent = ''; page.append(el('div', { class: 'sf-doc' }, el('h1', { text: fs.basename(p) }), el('pre', { text: c }))); } catch {} },
    back() { if (!histStack.length) return; fwdStack.push(tabs[active].url); tabs[active].url = histStack.pop(); render(); },
    forward() { if (!fwdStack.length) return; histStack.push(tabs[active].url); tabs[active].url = fwdStack.pop(); render(); },
    reload() { render(); },
    newTab() { tabs.push({ id: uid('t'), title: 'Start Page', url: '' }); active = tabs.length - 1; render(); urlBar.focus(); },
    closeTab(i = active) {
      if (tabs.length === 1) return wm.closeWindow(win);
      tabs.splice(i, 1);
      active = Math.min(active, tabs.length - 1);
      render();
    },
    toggleSidebar() { notify({ app: 'Safari', title: 'Sidebar', body: `${store.bookmarks.length} bookmarks, ${store.history.length} history entries.` }); },
    history: () => store.history,
    bookmarks: () => store.bookmarks,
    clearHistory() { store.history = []; saveApps(); render(); },
    bookmark() {
      const t = tabs[active];
      if (!t.url) return;
      if (store.bookmarks.some(b => b.url === t.url)) return notify({ app: 'Safari', title: 'Already bookmarked', body: t.title });
      store.bookmarks.push({ title: t.title, url: t.url }); saveApps();
      notify({ app: 'Safari', title: 'Bookmark added', body: t.title });
    },
  };
  win.api = api;
  if (args.search) api.go(args.search); else render();
  return api;
}

/* ============================================================
   Mail
   ============================================================ */
const SENDERS = [
  ['Apple Developer', 'noreply@apple.com', '#333'],
  ['Maya Chen', 'maya@studio.co', '#ff375f'],
  ['GitHub', 'notifications@github.com', '#24292e'],
  ['Sofia Reyes', 'sofia@example.com', '#bf5af2'],
  ['The Verge', 'news@theverge.com', '#e91e63'],
  ['Tom Whitfield', 'tom@acme.io', '#0a84ff'],
];

export const mailApp = {
  id: 'mail', name: 'Mail', icon: 'Mail',
  width: 980, height: 640, minWidth: 620,
  menus: win => ({
    File: [{ label: 'New Message', key: '⌘N', action: () => win?.api?.compose() }, '-', { label: 'Delete', key: '⌘⌫', action: () => win?.api?.del() }],
    Message: [
      { label: 'Reply', key: '⌘R', action: () => win?.api?.reply() },
      { label: 'Forward', key: '⇧⌘F', action: () => win?.api?.forward() },
      '-',
      { label: 'Mark as Read', action: () => win?.api?.markRead(true) },
      { label: 'Mark as Unread', key: '⇧⌘U', action: () => win?.api?.markRead(false) },
      { label: 'Flag', action: () => win?.api?.flag() },
    ],
  }),
  render(win, body) { return buildMail(win, body); },
};

function buildMail(win, body) {
  const store = appStore('mail', { messages: null, folder: 'Inbox' });
  if (!store.messages) {
    const r = seeded(42);
    const subjects = [
      ['macOS 27 is now available', 'Golden Gate brings a refined Liquid Glass, faster app launches, and Screen Recording with system audio. Update from System Settings › General › Software Update.\n\nThe Liquid Glass tint slider is in Appearance — you asked for it, and it shipped.\n\n— Apple Developer Relations'],
      ['Re: the window manager', 'Dragging to a screen edge should show the snap preview now. Try the corners too — quarter tiling works.\n\nAlso: holding the green traffic light gives you the tiling grid.\n\nMaya'],
      ['[golden-gate] 3 new commits', 'liquid-glass-tint  Add user-facing tint slider (#4021)\nsidebars           Go edge-to-edge (#4019)\nwindows            Unify corner radius to 12px (#4018)\n\nView the diff on GitHub.'],
      ['Lunch on Thursday?', 'There is a new place near the Presidio that does a very serious cortado. Noon?\n\nSofia'],
      ['The 27 features nobody mentioned', "Everyone covered the tint slider. Almost nobody noticed that sidebars went edge-to-edge, which quietly changes the proportions of every stock app.\n\nRead the full piece on the site."],
      ['Invoice #4127 — paid', 'Thanks for the quick turnaround. Payment went out this morning, should land in 1-2 business days.\n\nTom'],
    ];
    store.messages = subjects.map((s, i) => {
      const [name, addr, color] = SENDERS[i % SENDERS.length];
      return { id: uid('m'), from: name, addr, color, subject: s[0], body: s[1],
        ts: Date.now() - (i * 7 + r() * 20) * 3600e3, read: i > 2, flagged: i === 1, folder: 'Inbox' };
    });
    saveApps();
  }

  let folder = 'Inbox', selId = null, query = '';
  const FOLDERS = [['Inbox','mail'],['Drafts','pencil'],['Sent','send'],['Flagged','bolt'],['Junk','trash'],['Trash','trash']];

  const sidebar = el('div', { class: 'sidebar' });
  const listCol = el('div', { class: 'ml-list' });
  const reader  = el('div', { class: 'ml-read' });
  body.append(sidebar, listCol, reader);

  const searchI = el('input', { class: 'field', placeholder: 'Search', style: { width: '132px' }, oninput: e => { query = e.target.value; drawList(); } });
  searchI.addEventListener('keydown', e => e.stopPropagation());
  win.els.tbLeft.append(wm.tbButton('compose', 'New Message', () => api.compose()));
  win.els.tbRight.append(
    wm.tbButton('trash', 'Delete', () => api.del()),
    wm.tbButton('quote', 'Reply', () => api.reply()),
    wm.tbButton('bolt', 'Flag', () => api.flag()),
    searchI);

  const inFolder = f => store.messages.filter(m => f === 'Flagged' ? m.flagged && m.folder !== 'Trash' : m.folder === f);

  function drawSidebar() {
    sidebar.textContent = '';
    sidebar.append(el('div', { class: 'sb-head', text: 'Mailboxes' }));
    for (const [f, sym] of FOLDERS) {
      const items = inFolder(f);
      sidebar.append(wm.sidebarItem({ label: f, sym, on: folder === f,
        count: f === 'Inbox' ? (items.filter(m => !m.read).length || null) : (items.length || null),
        onClick: () => { folder = f; selId = null; drawSidebar(); drawList(); } }));
    }
  }

  function drawList() {
    listCol.textContent = '';
    let items = inFolder(folder).sort((a, b) => b.ts - a.ts);
    if (query) items = items.filter(m => (m.subject + m.body + m.from).toLowerCase().includes(query.toLowerCase()));
    if (!items.length) { listCol.append(wm.emptyState('mail', 'No Messages', query ? 'Nothing matches.' : `${folder} is empty.`)); reader.textContent = ''; reader.append(wm.emptyState('mail', 'No Message Selected')); return; }
    if (!items.find(m => m.id === selId)) selId = items[0].id;
    for (const m of items) {
      const row = el('div', { class: 'ml-row' + (m.id === selId ? ' sel' : ''), onclick: () => { selId = m.id; m.read = true; saveApps(); drawList(); drawSidebar(); } },
        el('div', { class: 'ml-from' }, !m.read ? el('span', { class: 'ml-unread' }) : null, el('span', { text: m.from }),
          el('span', { class: 'ml-date', style: { marginLeft: 'auto' }, text: fmtRelative(m.ts) })),
        el('div', { class: 'ml-sub', text: m.subject }),
        el('div', { class: 'ml-prev', text: m.body.split('\n')[0] }));
      row.addEventListener('contextmenu', e => { e.preventDefault(); selId = m.id; drawList(); openMenuAt([
        { label: m.read ? 'Mark as Unread' : 'Mark as Read', action: () => { m.read = !m.read; saveApps(); drawList(); drawSidebar(); } },
        { label: m.flagged ? 'Unflag' : 'Flag', action: () => api.flag() },
        '-', { label: 'Reply', action: () => api.reply() }, { label: 'Forward', action: () => api.forward() },
        '-', { label: 'Move to Trash', action: () => api.del() },
      ], e.clientX, e.clientY); });
      listCol.append(row);
    }
    drawReader();
  }

  function drawReader() {
    const m = store.messages.find(x => x.id === selId);
    reader.textContent = '';
    if (!m) return reader.append(wm.emptyState('mail', 'No Message Selected'));
    win.setTitle(m.subject);
    reader.append(
      el('h1', { class: 'ml-h' }, m.subject, m.flagged ? el('span', { text: ' 🚩' }) : null),
      el('div', { class: 'ml-meta' },
        el('div', { class: 'ml-avatar', style: { background: m.color }, text: m.from[0] }),
        el('div', {}, el('div', { style: { fontWeight: '600', fontSize: '13px' } }, m.from),
          el('div', { class: 'st-sub', text: m.addr })),
        el('div', { class: 'st-sub', style: { marginLeft: 'auto' }, text: new Date(m.ts).toLocaleString() })),
      el('div', { class: 'ml-body', text: m.body }),
      el('div', { style: { marginTop: '28px', display: 'flex', gap: '9px' } },
        el('button', { class: 'btn wide', text: 'Reply', onclick: () => api.reply() }),
        el('button', { class: 'btn wide', text: 'Forward', onclick: () => api.forward() })),
    );
  }

  const api = {
    async compose() {
      const to = await promptDialog({ title: 'New Message', body: 'To:', placeholder: 'name@example.com' });
      if (to === null) return;
      const subject = await promptDialog({ title: 'New Message', body: 'Subject:' });
      if (subject === null) return;
      const bodyTxt = await promptDialog({ title: 'New Message', body: 'Message:' });
      if (bodyTxt === null) return;
      store.messages.unshift({ id: uid('m'), from: state.username, addr: to, color: 'var(--accent)', subject: subject || '(no subject)', body: bodyTxt || '', ts: Date.now(), read: true, folder: 'Sent' });
      saveApps(); folder = 'Sent'; drawSidebar(); drawList();
      notify({ app: 'Mail', title: 'Message Sent', body: `To ${to}` });
      // a reply eventually arrives
      setTimeout(() => {
        store.messages.unshift({ id: uid('m'), from: to.split('@')[0], addr: to, color: '#32d74b', subject: 'Re: ' + (subject || '(no subject)'),
          body: `Thanks for the note.\n\n> ${(bodyTxt || '').slice(0, 90)}\n\nWill get back to you shortly.`, ts: Date.now(), read: false, folder: 'Inbox' });
        saveApps(); drawSidebar(); if (folder === 'Inbox') drawList();
        notify({ app: 'Mail', title: to.split('@')[0], body: 'Re: ' + (subject || '(no subject)') });
      }, 9000);
    },
    async reply() {
      const m = store.messages.find(x => x.id === selId); if (!m) return;
      const t = await promptDialog({ title: `Reply to ${m.from}`, body: 'Message:' });
      if (t === null) return;
      store.messages.unshift({ id: uid('m'), from: state.username, addr: m.addr, color: 'var(--accent)', subject: 'Re: ' + m.subject, body: `${t}\n\n> ${m.body.split('\n')[0]}`, ts: Date.now(), read: true, folder: 'Sent' });
      saveApps(); notify({ app: 'Mail', title: 'Reply Sent', body: `To ${m.from}` }); drawSidebar();
    },
    async forward() {
      const m = store.messages.find(x => x.id === selId); if (!m) return;
      const to = await promptDialog({ title: 'Forward', body: 'To:' });
      if (!to) return;
      store.messages.unshift({ id: uid('m'), from: state.username, addr: to, color: 'var(--accent)', subject: 'Fwd: ' + m.subject, body: m.body, ts: Date.now(), read: true, folder: 'Sent' });
      saveApps(); notify({ app: 'Mail', title: 'Forwarded', body: `To ${to}` }); drawSidebar();
    },
    del() {
      const m = store.messages.find(x => x.id === selId); if (!m) return;
      if (m.folder === 'Trash') store.messages = store.messages.filter(x => x.id !== m.id);
      else m.folder = 'Trash';
      selId = null; saveApps(); drawSidebar(); drawList();
    },
    markRead(v) { const m = store.messages.find(x => x.id === selId); if (m) { m.read = v; saveApps(); drawList(); drawSidebar(); } },
    flag() { const m = store.messages.find(x => x.id === selId); if (m) { m.flagged = !m.flagged; saveApps(); drawList(); drawSidebar(); } },
  };
  win.api = api;
  drawSidebar(); drawList();
  return api;
}

/* ============================================================
   Messages
   ============================================================ */
export const messagesApp = {
  id: 'messages', name: 'Messages', icon: 'Messages',
  width: 860, height: 600, minWidth: 520,
  menus: win => ({ File: [{ label: 'New Conversation', key: '⌘N', action: () => win?.api?.newChat() }] }),
  render(win, body) { return buildMessages(win, body); },
};

const REPLIES = [
  'Ha, fair.', 'On it 👍', 'That works for me.', 'Sounds good — see you then.',
  'Wait, really?', 'Let me check and get back to you.', 'Nice one.', '😂',
  'Can you send that over?', 'Perfect, thanks!', 'I was just thinking the same thing.',
  'Give me ten minutes.', 'Yeah the tint slider is genuinely useful.', 'Agreed.',
];

function buildMessages(win, body) {
  const store = appStore('messages', {
    chats: [
      { id: 'c1', name: 'Maya Chen', color: '#ff375f', msgs: [
        { me: false, t: 'did you see the golden gate build?', ts: Date.now() - 7200e3 },
        { me: true,  t: 'yeah, the tint slider actually fixes my complaint', ts: Date.now() - 7100e3 },
        { me: false, t: 'edge-to-edge sidebars too. every stock app looks different', ts: Date.now() - 7000e3 },
      ] },
      { id: 'c2', name: 'Tom Whitfield', color: '#0a84ff', msgs: [
        { me: false, t: 'invoice is paid, thanks again', ts: Date.now() - 86400e3 },
        { me: true,  t: 'appreciate it 🙏', ts: Date.now() - 86000e3 },
      ] },
      { id: 'c3', name: 'Sofia Reyes', color: '#bf5af2', msgs: [
        { me: false, t: 'lunch thursday?', ts: Date.now() - 3 * 86400e3 },
      ] },
    ],
  });
  let chatId = store.chats[0].id;

  const listCol = el('div', { class: 'mg-list' });
  const scroll  = el('div', { class: 'mg-scroll' });
  const input   = el('div', { class: 'mg-in', contenteditable: 'true', 'data-ph': 'iMessage' });
  const sendB   = el('button', { class: 'mg-send', title: 'Send' }, icon('arrowUp', 15));
  const thread  = el('div', { class: 'mg-thread' }, scroll, el('div', { class: 'mg-compose' }, input, sendB));
  body.append(listCol, thread);

  win.els.tbLeft.append(wm.tbButton('compose', 'New Conversation', () => api.newChat()));

  const chat = () => store.chats.find(c => c.id === chatId);

  function drawList() {
    listCol.textContent = '';
    for (const c of store.chats) {
      const last = c.msgs[c.msgs.length - 1];
      const row = el('div', { class: 'mg-row' + (c.id === chatId ? ' sel' : ''), onclick: () => { chatId = c.id; drawList(); drawThread(); } },
        el('div', { class: 'mg-av', style: { background: c.color }, text: c.name[0] }),
        el('div', { style: { flex: 1, minWidth: 0 } },
          el('div', { class: 'mg-name', text: c.name }),
          el('div', { class: 'mg-prev', text: last ? (last.me ? 'You: ' : '') + last.t : 'No messages' })),
        el('div', { class: 'mg-time', text: last ? fmtRelative(last.ts) : '' }));
      row.addEventListener('contextmenu', e => { e.preventDefault(); openMenuAt([
        { label: 'Delete Conversation', action: async () => {
            if (await confirmDialog({ title: `Delete conversation with ${c.name}?`, ok: 'Delete' })) {
              store.chats = store.chats.filter(x => x.id !== c.id);
              if (!store.chats.length) store.chats.push({ id: uid('c'), name: 'New Message', color: '#0a84ff', msgs: [] });
              chatId = store.chats[0].id; saveApps(); drawList(); drawThread();
            }
          } },
      ], e.clientX, e.clientY); });
      listCol.append(row);
    }
  }

  function drawThread() {
    const c = chat();
    scroll.textContent = '';
    win.setTitle(c?.name || 'Messages');
    if (!c) return;
    let lastDay = '';
    for (const m of c.msgs) {
      const day = new Date(m.ts).toDateString();
      if (day !== lastDay) { lastDay = day; scroll.append(el('div', { class: 'mg-day', text: `${day === new Date().toDateString() ? 'Today' : day}  ${fmtTime(new Date(m.ts))}` })); }
      scroll.append(el('div', { class: 'mg-bub ' + (m.me ? 'me' : 'them'), text: m.t }));
    }
    scroll.scrollTop = scroll.scrollHeight;
  }

  function send() {
    const t = input.textContent.trim();
    const c = chat();
    if (!t || !c) return;
    c.msgs.push({ me: true, t, ts: Date.now() });
    input.textContent = '';
    saveApps(); drawThread(); drawList();

    setTimeout(() => {
      const typing = el('div', { class: 'mg-typing' }, el('i'), el('i'), el('i'));
      scroll.append(typing); scroll.scrollTop = scroll.scrollHeight;
      setTimeout(() => {
        typing.remove();
        const reply = /\?$/.test(t) ? pick(['Good question.', 'Probably, yeah.', 'Let me think about it.', 'I would say so.']) : pick(REPLIES);
        c.msgs.push({ me: false, t: reply, ts: Date.now() });
        saveApps(); drawThread(); drawList();
        if (wm.focusedApp() !== 'messages' && !state.dnd) notify({ app: 'Messages', title: c.name, body: reply, onClick: () => wm.openApp('messages') });
      }, 900 + Math.random() * 1100);
    }, 500);
  }

  input.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  });
  sendB.addEventListener('click', send);

  const api = {
    async newChat() {
      const name = await promptDialog({ title: 'New Conversation', body: 'To:', placeholder: 'Name' });
      if (!name) return;
      const colors = ['#ff375f','#0a84ff','#bf5af2','#32d74b','#ff9f0a'];
      const c = { id: uid('c'), name, color: colors[store.chats.length % colors.length], msgs: [] };
      store.chats.unshift(c); chatId = c.id; saveApps(); drawList(); drawThread(); input.focus();
    },
  };
  win.api = api;
  drawList(); drawThread();
  setTimeout(() => input.focus(), 100);
  return api;
}

/* ============================================================
   FaceTime
   ============================================================ */
export const facetimeApp = {
  id: 'facetime', name: 'FaceTime', icon: 'FaceTime',
  width: 620, height: 480,
  render(win, body) {
    let stream = null;
    const video = el('video', { autoplay: true, muted: true, playsinline: true, style: { width: '100%', height: '100%', objectFit: 'cover', background: '#000', transform: 'scaleX(-1)' } });
    const overlay = el('div', { class: 'empty', style: { position: 'absolute', inset: '0' } },
      icon('cast', 46), el('div', { class: 'e-t', text: 'FaceTime' }),
      el('div', { class: 'e-s', text: 'Start your camera to place a call.' }),
      el('button', { class: 'btn wide primary', style: { marginTop: '10px' }, onclick: start }, 'Start Camera'));
    const root = el('div', { style: { flex: 1, position: 'relative', background: '#000' } }, video, overlay);
    body.append(root);

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        video.srcObject = stream;
        overlay.remove();
        root.append(el('div', { style: { position: 'absolute', bottom: '18px', left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: '12px' } },
          el('button', { class: 'cc-btn on', style: { width: '44px', height: '44px', background: '#ff453a' }, title: 'End', onclick: stop }, icon('x', 18))));
      } catch (e) {
        overlay.textContent = '';
        overlay.append(icon('info', 46), el('div', { class: 'e-t', text: 'Camera unavailable' }),
          el('div', { class: 'e-s', text: e.message + ' — the browser needs permission, and the page must be on localhost or HTTPS.' }));
      }
    }
    function stop() { stream?.getTracks().forEach(t => t.stop()); wm.closeWindow(win); }
    win.def.onClose = () => { stream?.getTracks().forEach(t => t.stop()); return true; };
    return {};
  },
};
