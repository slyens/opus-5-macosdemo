/* ============================================================
   Finder — icon/list/column/gallery views, sidebar, navigation,
   selection, rename, drag & drop, trash, Get Info, search
   ============================================================ */

import { $, el, icon, iconURL, fmtBytes, fmtRelative, clamp } from '../util.js';
import * as fs from '../fs.js';
import * as wm from '../wm.js';
import { openMenuAt } from '../menus.js';
import { promptDialog, confirmDialog, alertDialog, notify } from '../dialogs.js';
import { updateTrash } from '../dock.js';
import { openPath } from '../spotlight.js';

const SIDEBAR = [
  { header: 'Favorites' },
  { label: 'AirDrop',   sym: 'airdrop', path: null },
  { label: 'Recents',   sym: 'clock',   path: '#recents' },
  { label: 'Desktop',   sym: 'screen',  path: fs.HOME + '/Desktop' },
  { label: 'Documents', sym: 'doc',     path: fs.HOME + '/Documents' },
  { label: 'Downloads', sym: 'down',    path: fs.HOME + '/Downloads' },
  { label: 'Pictures',  sym: 'photo',   path: fs.HOME + '/Pictures' },
  { label: 'Music',     sym: 'music',   path: fs.HOME + '/Music' },
  { label: 'Movies',    sym: 'play',    path: fs.HOME + '/Movies' },
  { label: 'dan',       sym: 'home',    path: fs.HOME },
  { header: 'Locations' },
  { label: 'Macintosh HD', sym: 'eject', path: '/' },
  { label: 'Applications', sym: 'grid',  path: '/Applications' },
  { label: 'Trash',        sym: 'trash', path: '/.Trash' },
  { header: 'Tags' },
  { label: 'Red',    dot: '#ff453a', path: null },
  { label: 'Orange', dot: '#ff9f0a', path: null },
  { label: 'Green',  dot: '#32d74b', path: null },
  { label: 'Blue',   dot: '#0a84ff', path: null },
];

export const finderApp = {
  id: 'finder', name: 'Finder', icon: 'Finder',
  width: 940, height: 600, minWidth: 560, minHeight: 340,
  singleton: false,
  help: 'Browse the virtual filesystem. Double-click to open, drag to move, right-click for actions. Terminal shares this same filesystem.',

  menus: win => ({
    File: [
      { label: 'New Finder Window', key: '⌘N', action: () => wm.openApp('finder', { forceNew: true }) },
      { label: 'New Folder', key: '⇧⌘N', action: () => win?.api?.newFolder() },
      '-',
      { label: 'Open', key: '⌘O', action: () => win?.api?.openSelected() },
      { label: 'Get Info', key: '⌘I', action: () => win?.api?.info() },
      { label: 'Rename', action: () => win?.api?.rename() },
      { label: 'Duplicate', key: '⌘D', action: () => win?.api?.duplicate() },
      '-',
      { label: 'Move to Trash', key: '⌘⌫', action: () => win?.api?.trash() },
      { label: 'Empty Trash…', action: () => win?.api?.emptyTrash() },
      '-',
      { label: 'Close Window', key: '⌘W', action: () => wm.closeWindow(win) },
    ],
    View: [
      { label: 'as Icons', key: '⌘1', checked: win?.api?.view() === 'icon', action: () => win?.api?.setView('icon') },
      { label: 'as List',  key: '⌘2', checked: win?.api?.view() === 'list', action: () => win?.api?.setView('list') },
      { label: 'as Columns', key: '⌘3', checked: win?.api?.view() === 'column', action: () => win?.api?.setView('column') },
      { label: 'as Gallery', key: '⌘4', checked: win?.api?.view() === 'gallery', action: () => win?.api?.setView('gallery') },
      '-',
      { label: 'Show Sidebar', checked: win?.api?.sidebarVisible(), action: () => win?.api?.toggleSidebar() },
      { label: 'Show Hidden Files', checked: win?.api?.showHidden(), action: () => win?.api?.toggleHidden() },
      '-',
      { label: 'Refresh', key: '⌘R', action: () => win?.api?.refresh() },
    ],
    Go: [
      { label: 'Back', key: '⌘[', action: () => win?.api?.back() },
      { label: 'Forward', key: '⌘]', action: () => win?.api?.forward() },
      { label: 'Enclosing Folder', key: '⌘↑', action: () => win?.api?.up() },
      '-',
      ...SIDEBAR.filter(s => s.path && !s.path.startsWith('#')).map(s => ({ label: s.label, icon: s.sym, action: () => win?.api?.go(s.path) })),
    ],
  }),

  render(win, body, args) { return buildFinder(win, body, args?.path || fs.HOME); },
  onArgs(win, args) { if (args?.path) win.api?.go(args.path); },
};

function buildFinder(win, body, startPath) {
  let cwd = fs.exists(startPath) ? startPath : fs.HOME;
  let view = localStorage.getItem('macos27.finder.view') || 'icon';
  let selection = new Set();
  let history = [cwd], hIdx = 0;
  let showHidden = false, sidebarOn = true, query = '';
  let sortBy = 'name', sortDir = 1;

  /* ---------- chrome ---------- */
  const sidebar = el('div', { class: 'sidebar' });
  const content = el('div', { class: 'content scroll', tabindex: '0' });
  const statusBar = el('div', { class: 'fi-status' });
  const right = el('div', { style: { flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 } }, content, statusBar);
  body.append(sidebar, right);

  const backBtn = wm.tbButton('chevL', 'Back', () => api.back());
  const fwdBtn  = wm.tbButton('chevR', 'Forward', () => api.forward());
  win.els.tbLeft.append(
    wm.tbButton('sidebarIco', 'Toggle Sidebar', () => api.toggleSidebar()),
    el('div', { style: { width: '6px' } }), backBtn, fwdBtn,
  );

  const viewSeg = wm.tbSegment(
    [{ id: 'icon', icon: 'grid', title: 'Icons' }, { id: 'list', icon: 'list', title: 'List' },
     { id: 'column', icon: 'columns', title: 'Columns' }, { id: 'gallery', icon: 'gallery', title: 'Gallery' }],
    ['icon','list','column','gallery'].indexOf(view), id => api.setView(id));

  const searchI = el('input', { class: 'field', placeholder: 'Search', style: { width: '132px' },
    oninput: e => { query = e.target.value; draw(); } });
  searchI.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { searchI.value = ''; query = ''; draw(); } });

  win.els.tbRight.append(
    viewSeg,
    wm.tbButton('gear', 'Actions', e => openMenuAt(actionMenu(), e.clientX - 140, e.clientY + 10)),
    wm.tbButton('share', 'Share', () => notify({ title: 'Share', body: selection.size ? `${selection.size} item(s) ready to share.` : 'Select something first.' })),
    searchI,
  );

  /* ---------- sidebar ---------- */
  function drawSidebar() {
    sidebar.textContent = '';
    for (const s of SIDEBAR) {
      if (s.header) { sidebar.append(el('div', { class: 'sb-head', text: s.header })); continue; }
      sidebar.append(wm.sidebarItem({
        label: s.label, sym: s.sym, dot: s.dot,
        on: s.path === cwd,
        count: s.path === '/.Trash' ? (fs.trashCount() || null) : null,
        onClick: () => s.path ? api.go(s.path) : notify({ app: 'Finder', title: s.label, body: s.dot ? 'No items with this tag.' : 'Looking for nearby devices…' }),
      }));
    }
  }

  /* ---------- rendering ---------- */
  function entries() {
    if (cwd === '#recents') {
      return fs.search('', '/Users', 200).map(r => r.node)
        .filter(n => n.type === 'file').sort((a, b) => b.modified - a.modified).slice(0, 40);
    }
    let list = showHidden ? fs.listAll(cwd) : fs.list(cwd);
    if (query) list = list.filter(n => n.name.toLowerCase().includes(query.toLowerCase()));
    const dirFirst = (a, b) => a.type === b.type ? 0 : a.type === 'dir' ? -1 : 1;
    list = [...list].sort((a, b) => dirFirst(a, b) || sortDir * (
      sortBy === 'name' ? a.name.localeCompare(b.name, undefined, { numeric: true })
      : sortBy === 'size' ? fs.sizeOf(a) - fs.sizeOf(b)
      : sortBy === 'kind' ? (a.kind || 'dir').localeCompare(b.kind || 'dir')
      : a.modified - b.modified));
    return list;
  }
  const pathOf = n => cwd === '#recents' ? (fs.search(n.name, '/Users', 1)[0]?.path || '') : fs.join(cwd, n.name);

  function draw() {
    drawSidebar();
    win.setTitle(cwd === '#recents' ? 'Recents' : cwd === '/' ? 'Macintosh HD' : cwd === '/.Trash' ? 'Trash' : fs.basename(cwd));
    backBtn.classList.toggle('disabled', hIdx <= 0);
    fwdBtn.classList.toggle('disabled', hIdx >= history.length - 1);
    sidebar.style.display = sidebarOn ? '' : 'none';
    content.textContent = '';
    content.className = 'content scroll fi-' + view;

    const list = entries();

    if (cwd === '/.Trash' && list.length) {
      content.append(el('div', { class: 'fi-trashbar' },
        el('span', { text: 'Items in the Trash are deleted when you empty it.' }),
        el('button', { class: 'btn', text: 'Empty', onclick: () => api.emptyTrash() })));
    }
    if (!list.length) {
      content.append(wm.emptyState(query ? 'search' : 'folder', query ? 'No Results' : 'This folder is empty',
        query ? `Nothing matching “${query}”.` : 'Drag files here, or use ⇧⌘N for a new folder.'));
      updateStatus(0); return;
    }

    if (view === 'icon')        drawIcons(list);
    else if (view === 'list')   drawList(list);
    else if (view === 'column') drawColumns();
    else                        drawGallery(list);
    updateStatus(list.length);
  }

  function updateStatus(n) {
    const free = 248 + (Date.now() % 7);
    statusBar.textContent = selection.size
      ? `${selection.size} of ${n} selected` + (selection.size === 1 ? ` — ${fs.sizeLabel(fs.get([...selection][0]) || {})}` : '')
      : `${n} item${n === 1 ? '' : 's'}, ${free} GB available`;
  }

  /* -- shared item behaviours -- */
  function bindItem(node, n, p) {
    node.addEventListener('pointerdown', e => {
      e.stopPropagation();
      if (e.metaKey || e.ctrlKey) selection.has(p) ? selection.delete(p) : selection.add(p);
      else if (e.shiftKey) selection.add(p);
      else { selection.clear(); selection.add(p); }
      paintSelection(); updateStatus(entries().length);
    });
    node.addEventListener('dblclick', () => {
      if (n.type === 'dir') api.go(p);
      else if (cwd === '/.Trash') alertDialog({ title: `“${n.name}” is in the Trash.`, body: 'Put it back to open it.', ok: 'OK' });
      else openPath(p, n);
    });
    node.addEventListener('contextmenu', e => {
      e.preventDefault(); e.stopPropagation();
      if (!selection.has(p)) { selection.clear(); selection.add(p); paintSelection(); }
      openMenuAt(itemMenu(n, p), e.clientX, e.clientY);
    });
    node.draggable = true;
    node.addEventListener('dragstart', e => { e.dataTransfer.setData('text/fs-path', p); e.dataTransfer.effectAllowed = 'copyMove'; });
    if (n.type === 'dir') {
      node.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/fs-path')) { e.preventDefault(); node.classList.add('drop'); } });
      node.addEventListener('dragleave', () => node.classList.remove('drop'));
      node.addEventListener('drop', e => {
        e.preventDefault(); e.stopPropagation(); node.classList.remove('drop');
        const src = e.dataTransfer.getData('text/fs-path');
        if (src && src !== p) { try { fs.move(src, p); refreshAll(); } catch (err) { notify({ title: 'Move failed', body: err.message }); } }
      });
    }
    node.dataset.path = p;
  }
  const paintSelection = () => content.querySelectorAll('[data-path]').forEach(n => n.classList.toggle('sel', selection.has(n.dataset.path)));

  function glyph(n, size) {
    const ic = fs.iconFor(n);
    if (n.type === 'dir') { const g = icon('folder', size); g.style.color = '#54c1f0'; return g; }
    if (n.kind === 'image') return el('div', { class: 'fi-thumb', style: { width: `${size}px`, height: `${size * .82}px`, background: gradFor(n.name) } });
    const wrap = el('div', { class: 'fi-page', style: { width: `${size * .82}px`, height: `${size}px` } });
    const g = icon(ic.sym, size * .42); g.style.color = ic.tint; wrap.append(g);
    return wrap;
  }

  function drawIcons(list) {
    const grid = el('div', { class: 'fi-grid' });
    for (const n of list) {
      const p = pathOf(n);
      const node = el('div', { class: 'fi-item' + (selection.has(p) ? ' sel' : '') },
        el('div', { class: 'fi-ico' }, glyph(n, 54)),
        el('div', { class: 'fi-name', text: n.name }));
      bindItem(node, n, p); grid.append(node);
    }
    content.append(grid);
  }

  function drawList(list) {
    const cols = [['name','Name',1],['modified','Date Modified',0],['size','Size',0],['kind','Kind',0]];
    const head = el('div', { class: 'fi-row fi-head' });
    for (const [id, label, grow] of cols) {
      head.append(el('div', { class: 'fi-cell' + (grow ? ' grow' : ''), onclick: () => { if (sortBy === id) sortDir *= -1; else { sortBy = id; sortDir = 1; } draw(); } },
        label, sortBy === id ? el('span', { class: 'fi-sort', text: sortDir > 0 ? ' ▲' : ' ▼' }) : null));
    }
    const table = el('div', { class: 'fi-table' }, head);
    for (const n of list) {
      const p = pathOf(n);
      const row = el('div', { class: 'fi-row' + (selection.has(p) ? ' sel' : '') },
        el('div', { class: 'fi-cell grow' }, glyph(n, 17), el('span', { class: 'fi-name-inline', text: n.name })),
        el('div', { class: 'fi-cell', text: fmtRelative(n.modified) }),
        el('div', { class: 'fi-cell', text: n.type === 'dir' ? '--' : fmtBytes(fs.sizeOf(n)) }),
        el('div', { class: 'fi-cell', text: n.type === 'dir' ? 'Folder' : kindLabel(n.kind) }));
      bindItem(row, n, p); table.append(row);
    }
    content.append(table);
  }

  function drawColumns() {
    const wrap = el('div', { class: 'fi-cols' });
    const parts = cwd === '/' ? [] : cwd.split('/').filter(Boolean);
    const paths = ['/', ...parts.map((_, i) => '/' + parts.slice(0, i + 1).join('/'))];
    paths.forEach((p, depth) => {
      if (!fs.isDir(p)) return;
      const col = el('div', { class: 'fi-col scroll' });
      for (const n of fs.list(p)) {
        const np = fs.join(p, n.name);
        const onPath = paths[depth + 1] === np;
        const row = el('div', { class: 'fi-colrow' + (selection.has(np) ? ' sel' : '') + (onPath ? ' onpath' : '') },
          glyph(n, 16), el('span', { class: 'fi-name-inline', text: n.name }),
          n.type === 'dir' ? icon('chevR', 11) : null);
        bindItem(row, n, np);
        row.addEventListener('click', () => { if (n.type === 'dir') api.go(np); });
        col.append(row);
      }
      wrap.append(col);
    });
    // preview column for a selected file
    const selPath = [...selection][0];
    const selNode = selPath && fs.get(selPath);
    if (selNode && selNode.type === 'file') {
      wrap.append(el('div', { class: 'fi-col fi-preview' },
        glyph(selNode, 82),
        el('div', { class: 'fi-pv-name', text: selNode.name }),
        el('div', { class: 'fi-pv-meta', text: kindLabel(selNode.kind) }),
        el('div', { class: 'fi-pv-meta', text: fmtBytes(fs.sizeOf(selNode)) }),
        el('div', { class: 'fi-pv-meta', text: fmtRelative(selNode.modified) }),
        el('button', { class: 'btn', text: 'Open', style: { marginTop: '8px' }, onclick: () => openPath(selPath, selNode) })));
    }
    content.append(wrap);
    requestAnimationFrame(() => content.scrollLeft = content.scrollWidth);
  }

  function drawGallery(list) {
    const cur = [...selection][0] && fs.get([...selection][0]) ? fs.get([...selection][0]) : list[0];
    const curPath = [...selection][0] || pathOf(list[0]);
    const stage = el('div', { class: 'fi-stage' }, glyph(cur, 240),
      el('div', { class: 'fi-stage-name', text: cur.name }),
      el('div', { class: 'fi-stage-meta', text: `${kindLabel(cur.kind || 'dir')} — ${fs.sizeLabel(cur)}` }));
    const strip = el('div', { class: 'fi-strip scroll' });
    for (const n of list) {
      const p = pathOf(n);
      const t = el('div', { class: 'fi-striptile' + (p === curPath ? ' sel' : '') }, glyph(n, 44));
      bindItem(t, n, p);
      t.addEventListener('click', () => { selection.clear(); selection.add(p); draw(); });
      strip.append(t);
    }
    content.append(el('div', { class: 'fi-gallery' }, stage, strip));
  }

  /* ---------- background interactions ---------- */
  content.addEventListener('pointerdown', e => {
    if (e.target.closest('[data-path]')) return;
    selection.clear(); paintSelection(); updateStatus(entries().length);
  });
  content.addEventListener('contextmenu', e => {
    if (e.target.closest('[data-path]')) return;
    e.preventDefault();
    openMenuAt(bgMenu(), e.clientX, e.clientY);
  });
  content.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/fs-path')) e.preventDefault(); });
  content.addEventListener('drop', e => {
    const src = e.dataTransfer.getData('text/fs-path');
    if (!src || fs.dirname(src) === cwd || cwd.startsWith('#')) return;
    e.preventDefault();
    try { fs.move(src, cwd); refreshAll(); } catch (err) { notify({ title: 'Move failed', body: err.message }); }
  });
  content.addEventListener('keydown', e => {
    if (e.key === 'Backspace' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); api.trash(); }
    else if (e.key === 'Enter') { e.preventDefault(); api.rename(); }
    else if (e.key === ' ') { e.preventDefault(); api.quickLook(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const list = entries(); if (!list.length) return;
      const cur = list.findIndex(n => selection.has(pathOf(n)));
      const next = clamp(cur + (e.key === 'ArrowDown' ? 1 : -1), 0, list.length - 1);
      selection.clear(); selection.add(pathOf(list[next])); draw();
    }
  });

  /* ---------- menus ---------- */
  function bgMenu() {
    return [
      { label: 'New Folder', key: '⇧⌘N', action: () => api.newFolder() },
      { label: 'New File', action: async () => {
          const n = await promptDialog({ title: 'New File', value: 'untitled.txt' });
          if (n) { fs.createFile(cwd, n); refreshAll(); }
        } },
      '-',
      { label: 'Get Info', action: () => showInfo(cwd) },
      '-',
      { label: 'View', submenu: ['icon','list','column','gallery'].map(v => ({ label: v[0].toUpperCase() + v.slice(1), checked: view === v, action: () => api.setView(v) })) },
      { label: 'Sort By', submenu: [['name','Name'],['kind','Kind'],['size','Size'],['modified','Date Modified']].map(([id, l]) => ({ label: l, checked: sortBy === id, action: () => { sortBy = id; draw(); } })) },
      { label: 'Show Hidden Files', checked: showHidden, action: () => api.toggleHidden() },
      '-',
      { label: 'Open in Terminal', action: () => wm.openApp('terminal', { args: { cwd } }) },
      { label: 'Refresh', action: () => draw() },
    ];
  }
  function itemMenu(n, p) {
    const many = selection.size > 1;
    return [
      { label: many ? `Open ${selection.size} Items` : 'Open', action: () => api.openSelected() },
      n.type === 'file' ? { label: 'Open With', submenu: [
        { label: 'TextEdit', img: iconURL('TextEdit'), action: () => wm.openApp('textedit', { args: { path: p }, forceNew: true }) },
        { label: 'Preview', img: iconURL('Preview'), action: () => wm.openApp('preview', { args: { path: p } }) },
        { label: 'Safari', img: iconURL('Safari'), action: () => wm.openApp('safari', { args: { file: p } }) },
      ] } : null,
      { label: 'Quick Look', key: '␣', action: () => api.quickLook() },
      '-',
      { label: 'Get Info', key: '⌘I', action: () => showInfo(p) },
      { label: 'Rename…', action: () => api.rename() },
      { label: 'Duplicate', key: '⌘D', action: () => api.duplicate() },
      { label: 'Compress', action: () => { fs.createFile(cwd, n.name + '.zip', '', 'archive'); refreshAll(); notify({ app: 'Finder', title: 'Archive created', body: `${n.name}.zip` }); } },
      '-',
      cwd === '/.Trash'
        ? { label: 'Put Back', action: () => { fs.restoreFromTrash(n.name); refreshAll(); } }
        : { label: many ? `Move ${selection.size} Items to Trash` : 'Move to Trash', key: '⌘⌫', action: () => api.trash() },
      cwd === '/.Trash' ? { label: 'Delete Immediately…', action: async () => {
          if (await confirmDialog({ title: `Permanently delete “${n.name}”?`, body: "You can't undo this.", ok: 'Delete', danger: true })) { fs.remove(p); refreshAll(); }
        } } : null,
      '-',
      { label: 'Copy', key: '⌘C', action: () => { clipboard = { op: 'copy', paths: [...selection] }; } },
      { label: 'Tags…', submenu: [['Red','#ff453a'],['Orange','#ff9f0a'],['Green','#32d74b'],['Blue','#0a84ff']].map(([l, c]) => ({ label: l, action: () => notify({ app: 'Finder', title: `Tagged ${l}`, body: n.name }) })) },
    ].filter(Boolean);
  }
  function actionMenu() {
    return [
      { label: 'New Folder', action: () => api.newFolder() },
      { label: 'Get Info', action: () => api.info() },
      '-',
      { label: 'Open in Terminal', action: () => wm.openApp('terminal', { args: { cwd } }) },
      { label: 'Show View Options', action: () => notify({ app: 'Finder', title: 'View Options', body: `Currently viewing as ${view}.` }) },
    ];
  }

  let clipboard = null;

  /* ---------- api ---------- */
  const refreshAll = () => { draw(); updateTrash(); document.dispatchEvent(new CustomEvent('fs:changed')); };

  const api = {
    view: () => view,
    setView(v) { view = v; localStorage.setItem('macos27.finder.view', v); [...viewSeg.children].forEach((c, i) => c.classList.toggle('on', ['icon','list','column','gallery'][i] === v)); draw(); },
    sidebarVisible: () => sidebarOn,
    toggleSidebar() { sidebarOn = !sidebarOn; draw(); },
    showHidden: () => showHidden,
    toggleHidden() { showHidden = !showHidden; draw(); },
    refresh: draw,
    go(p) {
      if (!p) return;
      if (p !== '#recents' && !fs.exists(p)) return;
      cwd = p; selection.clear(); query = ''; searchI.value = '';
      if (history[hIdx] !== p) { history = history.slice(0, hIdx + 1); history.push(p); hIdx = history.length - 1; }
      draw();
    },
    back() { if (hIdx > 0) { hIdx--; cwd = history[hIdx]; selection.clear(); draw(); } },
    forward() { if (hIdx < history.length - 1) { hIdx++; cwd = history[hIdx]; selection.clear(); draw(); } },
    up() { if (cwd !== '/' && !cwd.startsWith('#')) api.go(fs.dirname(cwd)); },
    openSelected() { for (const p of selection) { const n = fs.get(p); if (n) n.type === 'dir' ? api.go(p) : openPath(p, n); } },
    async newFolder() {
      const name = await promptDialog({ title: 'New Folder', body: 'Name of new folder:', value: 'untitled folder' });
      if (!name) return;
      try { const p = fs.mkdir(cwd, name); selection.clear(); selection.add(p); refreshAll(); }
      catch (e) { notify({ title: 'Could not create folder', body: e.message }); }
    },
    async rename() {
      const p = [...selection][0]; if (!p) return;
      const n = fs.get(p); if (!n) return;
      const nn = await promptDialog({ title: `Rename “${n.name}”`, value: n.name });
      if (!nn || nn === n.name) return;
      try { const np = fs.rename(p, nn); selection.clear(); selection.add(np); refreshAll(); }
      catch (e) { notify({ title: 'Rename failed', body: e.message }); }
    },
    duplicate() { for (const p of [...selection]) fs.copy(p, fs.dirname(p)); refreshAll(); },
    async trash() {
      if (!selection.size) return;
      const paths = [...selection];
      if (cwd === '/.Trash') {
        if (!await confirmDialog({ title: `Permanently delete ${paths.length} item(s)?`, body: "You can't undo this.", ok: 'Delete', danger: true })) return;
        paths.forEach(fs.remove);
      } else paths.forEach(fs.trash);
      selection.clear(); refreshAll();
    },
    async emptyTrash() {
      if (!fs.trashCount()) return;
      if (await confirmDialog({ title: 'Are you sure you want to permanently erase the items in the Trash?', body: "You can't undo this action.", ok: 'Empty Trash', icon: iconURL('Trash') })) {
        fs.emptyTrash(); refreshAll();
      }
    },
    info() { const p = [...selection][0] || cwd; showInfo(p); },
    quickLook() {
      const p = [...selection][0]; if (!p) return;
      const n = fs.get(p); if (!n) return;
      if (n.type === 'dir') return api.go(p);
      openPath(p, n);
    },
  };

  win.api = api;
  draw();
  document.addEventListener('fs:changed', () => { if (!win.closed) drawSidebar(); });
  return api;
}

function gradFor(name) {
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `linear-gradient(150deg, hsl(${h} 72% 58%), hsl(${(h + 52) % 360} 68% 44%))`;
}
const kindLabel = k => ({ text: 'Plain Text', markdown: 'Markdown', code: 'Source Code', image: 'Image', pdf: 'PDF Document', audio: 'Audio', video: 'Movie', archive: 'Archive', app: 'Application' }[k] || 'Document');

/* ---------- Get Info panel ---------- */
export function showInfo(path) {
  const n = fs.get(path);
  if (!n) return;
  const ic = fs.iconFor(n);
  const g = icon(ic.sym, 52); g.style.color = ic.tint;
  alertDialog({
    title: `${n.name} Info`,
    body: [
      `Kind:  ${n.type === 'dir' ? 'Folder' : kindLabel(n.kind)}`,
      `Size:  ${fs.sizeLabel(n)}`,
      `Where:  ${fs.dirname(path)}`,
      `Created:  ${new Date(n.created).toLocaleString()}`,
      `Modified:  ${new Date(n.modified).toLocaleString()}`,
    ].join('\n'),
    ok: 'Done',
  });
}
