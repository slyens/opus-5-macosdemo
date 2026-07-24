/* ============================================================
   TextEdit · Notes · Reminders · Stickies · Calculator
   ============================================================ */

import { el, icon, iconURL, uid, fmtRelative, clamp, esc } from '../util.js';
import * as fs from '../fs.js';
import * as wm from '../wm.js';
import { appStore, saveApps } from '../state.js';
import { openMenuAt } from '../menus.js';
import { promptDialog, confirmDialog, saveDialog, openDialog, notify } from '../dialogs.js';

/* ============================================================
   TextEdit
   ============================================================ */
export const texteditApp = {
  id: 'textedit', name: 'TextEdit', icon: 'TextEdit',
  width: 700, height: 560, minWidth: 360, minHeight: 260,
  singleton: false,
  help: 'Edit any text file from the virtual filesystem. ⌘S saves back to disk.',
  menus: win => ({
    File: [
      { label: 'New', key: '⌘N', action: () => wm.openApp('textedit', { forceNew: true }) },
      { label: 'Open…', key: '⌘O', action: () => win?.api?.open() },
      '-',
      { label: 'Save', key: '⌘S', action: () => win?.api?.save() },
      { label: 'Save As…', key: '⇧⌘S', action: () => win?.api?.saveAs() },
      { label: 'Revert', action: () => win?.api?.revert() },
      '-',
      { label: 'Close', key: '⌘W', action: () => wm.closeWindow(win) },
    ],
    Format: [
      { label: 'Bold', key: '⌘B', action: () => document.execCommand('bold') },
      { label: 'Italic', key: '⌘I', action: () => document.execCommand('italic') },
      { label: 'Underline', key: '⌘U', action: () => document.execCommand('underline') },
      '-',
      { label: 'Bigger', key: '⌘+', action: () => win?.api?.zoom(1) },
      { label: 'Smaller', key: '⌘-', action: () => win?.api?.zoom(-1) },
      '-',
      { label: 'Wrap to Window', checked: true, disabled: true },
    ],
  }),
  render(win, body, args) { return buildTextEdit(win, body, args); },
  onArgs(win, args) { if (args?.path) win.api?.load(args.path); },
  onClose(win) { return win.api?.confirmClose?.() ?? true; },
};

function buildTextEdit(win, body, args = {}) {
  let path = args.path || null;
  let dirty = false, size = 13.5;

  const ta = el('textarea', { class: 'te-area scroll', spellcheck: 'false', placeholder: 'Type here…' });
  const status = el('div', { class: 'te-status' });
  body.classList.add('col');
  body.append(ta, status);

  const stats = () => {
    const v = ta.value;
    status.textContent = `${v.split('\n').length} lines · ${v.split(/\s+/).filter(Boolean).length} words · ${v.length} characters${dirty ? '  •  Edited' : ''}`;
  };
  const setTitle = () => win.setTitle((path ? fs.basename(path) : 'Untitled') + (dirty ? ' — Edited' : ''));

  ta.addEventListener('input', () => { dirty = true; setTitle(); stats(); });
  ta.addEventListener('keydown', e => {
    e.stopPropagation();
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); api.save(); }
    if (e.key === 'Tab') { e.preventDefault(); const s = ta.selectionStart; ta.setRangeText('  ', s, ta.selectionEnd, 'end'); dirty = true; stats(); }
  });

  win.els.tbRight.append(
    wm.tbButton('folder', 'Open', () => api.open()),
    wm.tbButton('down', 'Save', () => api.save()),
  );

  const api = {
    load(p) {
      try { ta.value = fs.readFile(p); path = p; dirty = false; setTitle(); stats(); }
      catch (e) { notify({ app: 'TextEdit', title: 'Could not open', body: e.message }); }
    },
    async open() {
      const p = await openDialog({ filter: n => ['text','markdown','code','pdf'].includes(n.kind) });
      if (p) api.load(p);
    },
    async save() {
      if (!path) return api.saveAs();
      fs.writeFile(path, ta.value);
      dirty = false; setTitle(); stats();
      document.dispatchEvent(new CustomEvent('fs:changed'));
      notify({ app: 'TextEdit', title: 'Saved', body: fs.basename(path), timeout: 1800 });
    },
    async saveAs() {
      const r = await saveDialog({ name: path ? fs.basename(path) : 'Untitled.txt' });
      if (!r) return;
      path = fs.join(r.dir, r.name);
      fs.writeFile(path, ta.value);
      dirty = false; setTitle(); stats();
      document.dispatchEvent(new CustomEvent('fs:changed'));
    },
    revert() { if (path) api.load(path); },
    zoom(d) { size = clamp(size + d, 9, 32); ta.style.fontSize = `${size}px`; },
    confirmClose() {
      if (!dirty) return true;
      confirmDialog({ title: `Do you want to save the changes to “${path ? fs.basename(path) : 'Untitled'}”?`, body: 'Your changes will be lost if you don’t save them.', ok: 'Save', cancel: "Don't Save" })
        .then(save => { if (save) api.save().then(() => wm.closeWindow(win)); else { dirty = false; wm.closeWindow(win); } });
      return false;
    },
  };
  win.api = api;
  if (path) api.load(path); else { setTitle(); stats(); }
  setTimeout(() => ta.focus(), 100);
  return api;
}

/* ============================================================
   Notes
   ============================================================ */
export const notesApp = {
  id: 'notes', name: 'Notes', icon: 'Notes',
  width: 900, height: 600, minWidth: 520, minHeight: 320,
  help: 'Folders on the left, notes in the middle, a rich editor on the right. Everything persists.',
  menus: win => ({
    File: [
      { label: 'New Note', key: '⌘N', action: () => win?.api?.newNote() },
      { label: 'New Folder', key: '⇧⌘N', action: () => win?.api?.newFolder() },
      '-',
      { label: 'Delete Note', key: '⌘⌫', action: () => win?.api?.deleteNote() },
      { label: 'Export as Text…', action: () => win?.api?.export() },
    ],
    Format: [
      { label: 'Title', action: () => document.execCommand('formatBlock', false, 'h1') },
      { label: 'Heading', action: () => document.execCommand('formatBlock', false, 'h2') },
      { label: 'Body', action: () => document.execCommand('formatBlock', false, 'p') },
      '-',
      { label: 'Bold', key: '⌘B', action: () => document.execCommand('bold') },
      { label: 'Italic', key: '⌘I', action: () => document.execCommand('italic') },
      { label: 'Underline', key: '⌘U', action: () => document.execCommand('underline') },
      { label: 'Strikethrough', action: () => document.execCommand('strikeThrough') },
      '-',
      { label: 'Bulleted List', action: () => document.execCommand('insertUnorderedList') },
      { label: 'Numbered List', action: () => document.execCommand('insertOrderedList') },
      { label: 'Checklist', action: () => document.execCommand('insertHTML', false, '<div>☐ </div>') },
    ],
  }),
  render(win, body) { return buildNotes(win, body); },
};

function buildNotes(win, body) {
  const store = appStore('notes', {
    folders: [{ id: 'f1', name: 'Notes' }, { id: 'f2', name: 'Ideas' }],
    notes: [
      { id: 'n1', folder: 'f1', title: 'Golden Gate', html: '<h1>Golden Gate</h1><p>macOS 27 refines Liquid Glass: better diffusion, a tint slider, edge-to-edge sidebars, one corner radius everywhere.</p>', modified: Date.now() - 3600e3 },
      { id: 'n2', folder: 'f1', title: 'Groceries', html: '<h1>Groceries</h1><div>☐ Coffee</div><div>☐ Sourdough</div><div>☑ Olive oil</div>', modified: Date.now() - 86400e3 },
      { id: 'n3', folder: 'f2', title: 'App idea', html: '<h1>App idea</h1><p>An entire operating system, but it is just a web page.</p>', modified: Date.now() - 3 * 86400e3 },
    ],
  });
  let folder = store.folders[0].id;
  let noteId = null, query = '';

  const sidebar = el('div', { class: 'sidebar' });
  const listCol = el('div', { class: 'nt-list scroll' });
  const editor  = el('div', { class: 'nt-editor scroll', contenteditable: 'true', spellcheck: 'true' });
  body.append(sidebar, listCol, el('div', { style: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' } }, editor));

  const searchI = el('input', { class: 'field', placeholder: 'Search', style: { width: '128px' }, oninput: e => { query = e.target.value; drawList(); } });
  searchI.addEventListener('keydown', e => e.stopPropagation());
  win.els.tbLeft.append(wm.tbButton('compose', 'New Note', () => api.newNote()));
  win.els.tbRight.append(
    wm.tbButton('trash', 'Delete', () => api.deleteNote()),
    wm.tbButton('list', 'Checklist', () => document.execCommand('insertHTML', false, '<div>☐ </div>')),
    searchI);

  const notesIn = f => store.notes.filter(n => n.folder === f)
    .filter(n => !query || (n.title + n.html).toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => b.modified - a.modified);

  function drawSidebar() {
    sidebar.textContent = '';
    sidebar.append(el('div', { class: 'sb-head', text: 'iCloud' }));
    for (const f of store.folders) {
      sidebar.append(wm.sidebarItem({
        label: f.name, sym: 'folder', on: folder === f.id, count: store.notes.filter(n => n.folder === f.id).length,
        onClick: () => { folder = f.id; noteId = null; drawSidebar(); drawList(); },
        onContext: e => {
          e.preventDefault();
          openMenuAt([
            { label: 'Rename Folder…', action: async () => { const n = await promptDialog({ title: 'Rename Folder', value: f.name }); if (n) { f.name = n; saveApps(); drawSidebar(); } } },
            { label: 'Delete Folder', disabled: store.folders.length < 2, action: async () => {
                if (await confirmDialog({ title: `Delete “${f.name}”?`, body: 'All notes inside will be deleted.', ok: 'Delete' })) {
                  store.notes = store.notes.filter(n => n.folder !== f.id);
                  store.folders = store.folders.filter(x => x.id !== f.id);
                  folder = store.folders[0].id; saveApps(); drawSidebar(); drawList();
                }
              } },
          ], e.clientX, e.clientY);
        },
      }));
    }
    sidebar.append(el('div', { style: { flex: 1 } }));
    sidebar.append(el('button', { class: 'nt-newfolder', onclick: () => api.newFolder() }, icon('plus', 13), 'New Folder'));
  }

  function drawList() {
    listCol.textContent = '';
    const list = notesIn(folder);
    if (!list.length) { listCol.append(el('div', { class: 'nt-empty', text: query ? 'No matches' : 'No Notes' })); editor.innerHTML = ''; return; }
    if (!list.find(n => n.id === noteId)) noteId = list[0].id;
    for (const n of list) {
      const preview = n.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
      const row = el('div', { class: 'nt-row' + (n.id === noteId ? ' sel' : ''), onclick: () => { noteId = n.id; drawList(); drawEditor(); } },
        el('div', { class: 'nt-title', text: n.title || 'New Note' }),
        el('div', { class: 'nt-sub' }, el('span', { text: fmtRelative(n.modified) }), el('span', { class: 'nt-prev', text: preview || 'No additional text' })));
      row.addEventListener('contextmenu', e => {
        e.preventDefault(); noteId = n.id; drawList();
        openMenuAt([
          { label: 'Delete Note', action: () => api.deleteNote() },
          { label: 'Duplicate', action: () => { store.notes.push({ ...n, id: uid('n'), title: n.title + ' copy', modified: Date.now() }); saveApps(); drawList(); } },
          { label: 'Move To', submenu: store.folders.filter(f => f.id !== n.folder).map(f => ({ label: f.name, action: () => { n.folder = f.id; saveApps(); drawList(); } })) },
          '-',
          { label: 'Export as Text…', action: () => api.export() },
        ], e.clientX, e.clientY);
      });
      listCol.append(row);
    }
    drawEditor();
  }

  function drawEditor() {
    const n = store.notes.find(x => x.id === noteId);
    if (!n) { editor.innerHTML = ''; editor.contentEditable = 'false'; return; }
    editor.contentEditable = 'true';
    if (editor.dataset.id !== n.id) { editor.innerHTML = n.html; editor.dataset.id = n.id; }
    win.setTitle(n.title || 'Notes');
  }

  let saveT;
  editor.addEventListener('input', () => {
    const n = store.notes.find(x => x.id === noteId);
    if (!n) return;
    n.html = editor.innerHTML;
    n.title = (editor.textContent.trim().split('\n')[0] || 'New Note').slice(0, 42);
    n.modified = Date.now();
    clearTimeout(saveT);
    saveT = setTimeout(() => { saveApps(); drawList(); }, 700);
  });
  editor.addEventListener('keydown', e => e.stopPropagation());
  editor.addEventListener('click', e => {
    // toggle checklist boxes
    const t = e.target.closest('div');
    if (!t || !/^[☐☑]/.test(t.textContent)) return;
    const r = document.caretRangeFromPoint?.(e.clientX, e.clientY);
    if (r && r.startOffset <= 1) {
      t.textContent = t.textContent.startsWith('☐') ? t.textContent.replace('☐', '☑') : t.textContent.replace('☑', '☐');
      editor.dispatchEvent(new Event('input'));
    }
  });

  const api = {
    newNote() {
      const n = { id: uid('n'), folder, title: 'New Note', html: '<h1>New Note</h1><p></p>', modified: Date.now() };
      store.notes.unshift(n); noteId = n.id; saveApps(); drawList();
      setTimeout(() => { editor.focus(); document.getSelection().selectAllChildren(editor); document.getSelection().collapseToEnd(); }, 60);
    },
    async newFolder() {
      const name = await promptDialog({ title: 'New Folder', value: 'New Folder' });
      if (!name) return;
      const f = { id: uid('f'), name };
      store.folders.push(f); folder = f.id; saveApps(); drawSidebar(); drawList();
    },
    async deleteNote() {
      const n = store.notes.find(x => x.id === noteId);
      if (!n) return;
      if (!await confirmDialog({ title: `Delete “${n.title}”?`, body: 'This note will be deleted immediately.', ok: 'Delete' })) return;
      store.notes = store.notes.filter(x => x.id !== n.id);
      noteId = null; saveApps(); drawList();
    },
    async export() {
      const n = store.notes.find(x => x.id === noteId);
      if (!n) return;
      const r = await saveDialog({ name: `${n.title}.txt` });
      if (!r) return;
      fs.writeFile(fs.join(r.dir, r.name), editor.innerText);
      document.dispatchEvent(new CustomEvent('fs:changed'));
      notify({ app: 'Notes', title: 'Exported', body: r.name });
    },
  };
  win.api = api;
  drawSidebar(); drawList();
  return api;
}

/* ============================================================
   Reminders
   ============================================================ */
export const remindersApp = {
  id: 'reminders', name: 'Reminders', icon: 'Reminders',
  width: 780, height: 560, minWidth: 460,
  menus: win => ({ File: [{ label: 'New Reminder', key: '⌘N', action: () => win?.api?.add() }, { label: 'New List', action: () => win?.api?.newList() }] }),
  render(win, body) { return buildReminders(win, body); },
};

function buildReminders(win, body) {
  const store = appStore('reminders', {
    lists: [
      { id: 'l1', name: 'Reminders', color: '#0a84ff' },
      { id: 'l2', name: 'Work', color: '#ff9f0a' },
      { id: 'l3', name: 'Shopping', color: '#32d74b' },
    ],
    items: [
      { id: 'r1', list: 'l1', text: 'Ship the macOS clone', done: false, flagged: true, due: null },
      { id: 'r2', list: 'l1', text: 'Extract every system icon', done: true, due: null },
      { id: 'r3', list: 'l2', text: 'Review Liquid Glass tint slider', done: false, due: null },
      { id: 'r4', list: 'l3', text: 'Coffee beans', done: false, due: null },
    ],
  });
  let listId = 'l1';

  const sidebar = el('div', { class: 'sidebar' });
  const main = el('div', { class: 'rm-main scroll' });
  body.append(sidebar, main);
  win.els.tbRight.append(wm.tbButton('plus', 'New Reminder', () => api.add()));

  function drawSidebar() {
    sidebar.textContent = '';
    sidebar.append(el('div', { class: 'sb-head', text: 'My Lists' }));
    for (const l of store.lists) {
      sidebar.append(wm.sidebarItem({
        label: l.name, dot: l.color, on: listId === l.id,
        count: store.items.filter(i => i.list === l.id && !i.done).length,
        onClick: () => { listId = l.id; drawSidebar(); draw(); },
        onContext: e => { e.preventDefault(); openMenuAt([
          { label: 'Rename…', action: async () => { const n = await promptDialog({ title: 'Rename List', value: l.name }); if (n) { l.name = n; saveApps(); drawSidebar(); draw(); } } },
          { label: 'Delete List', disabled: store.lists.length < 2, action: () => { store.items = store.items.filter(i => i.list !== l.id); store.lists = store.lists.filter(x => x.id !== l.id); listId = store.lists[0].id; saveApps(); drawSidebar(); draw(); } },
        ], e.clientX, e.clientY); },
      }));
    }
    sidebar.append(el('div', { style: { flex: 1 } }),
      el('button', { class: 'nt-newfolder', onclick: () => api.newList() }, icon('plus', 13), 'Add List'));
  }

  function draw() {
    const l = store.lists.find(x => x.id === listId);
    win.setTitle(l?.name || 'Reminders');
    main.textContent = '';
    main.append(el('h2', { class: 'rm-h', style: { color: l.color }, text: l.name }));
    const items = store.items.filter(i => i.list === listId);
    const open = items.filter(i => !i.done), done = items.filter(i => i.done);
    if (!items.length) main.append(wm.emptyState('check', 'No Reminders', 'Press ⌘N to add one.'));
    for (const i of [...open, ...done]) main.append(row(i, l));
    main.append(el('button', { class: 'rm-add', onclick: () => api.add() }, icon('plus', 14), 'New Reminder'));
  }

  function row(i, l) {
    const box = el('button', { class: 'rm-box' + (i.done ? ' on' : ''), style: { borderColor: l.color, background: i.done ? l.color : '' },
      onclick: () => { i.done = !i.done; saveApps(); draw(); } }, i.done ? icon('check', 11) : null);
    const txt = el('div', { class: 'rm-text' + (i.done ? ' done' : ''), contenteditable: 'true', text: i.text });
    txt.addEventListener('blur', () => { i.text = txt.textContent.trim() || i.text; saveApps(); });
    txt.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); txt.blur(); api.add(); } });
    const n = el('div', { class: 'rm-row' }, box, txt,
      i.flagged ? (() => { const f = icon('bolt', 13); f.style.color = '#ff9f0a'; return f; })() : null);
    n.addEventListener('contextmenu', e => { e.preventDefault(); openMenuAt([
      { label: i.flagged ? 'Unflag' : 'Flag', action: () => { i.flagged = !i.flagged; saveApps(); draw(); } },
      { label: i.done ? 'Mark as Not Completed' : 'Mark as Completed', action: () => { i.done = !i.done; saveApps(); draw(); } },
      '-',
      { label: 'Move to List', submenu: store.lists.filter(x => x.id !== i.list).map(x => ({ label: x.name, action: () => { i.list = x.id; saveApps(); draw(); drawSidebar(); } })) },
      { label: 'Delete', action: () => { store.items = store.items.filter(x => x.id !== i.id); saveApps(); draw(); drawSidebar(); } },
    ], e.clientX, e.clientY); });
    return n;
  }

  const api = {
    add() {
      const i = { id: uid('r'), list: listId, text: '', done: false };
      store.items.push(i); saveApps(); draw(); drawSidebar();
      setTimeout(() => { const rows = main.querySelectorAll('.rm-text'); const last = rows[rows.length - 1]; last?.focus(); }, 50);
    },
    async newList() {
      const name = await promptDialog({ title: 'New List', value: 'New List' });
      if (!name) return;
      const colors = ['#0a84ff','#ff9f0a','#32d74b','#bf5af2','#ff375f','#5ac8fa'];
      const l = { id: uid('l'), name, color: colors[store.lists.length % colors.length] };
      store.lists.push(l); listId = l.id; saveApps(); drawSidebar(); draw();
    },
  };
  win.api = api;
  drawSidebar(); draw();
  return api;
}

/* ============================================================
   Stickies
   ============================================================ */
export const stickiesApp = {
  id: 'stickies', name: 'Stickies', icon: 'Stickies',
  width: 280, height: 240, minWidth: 160, minHeight: 120,
  singleton: false,
  render(win, body) {
    const store = appStore('stickies', { colors: {} });
    const colors = { yellow: '#fdf3a8', pink: '#ffcfe0', green: '#ccf5cc', blue: '#cfe6ff', purple: '#e6d4ff', gray: '#e6e6ea' };
    let color = store.colors[win.id] || 'yellow';
    const ta = el('textarea', { class: 'st-area', placeholder: 'Note…', spellcheck: 'false' });
    ta.value = localStorage.getItem('macos27.sticky.' + win.id) || '';
    ta.addEventListener('input', () => localStorage.setItem('macos27.sticky.' + win.id, ta.value));
    ta.addEventListener('keydown', e => e.stopPropagation());
    body.append(ta);
    const apply = () => { body.style.background = colors[color]; ta.style.color = '#2a2a2a'; win.els.titlebar.style.background = colors[color]; win.els.titlebar.style.filter = 'brightness(.96)'; win.node.style.background = colors[color]; };
    win.els.tbRight.append(wm.tbButton('brush', 'Color', e => openMenuAt(
      Object.keys(colors).map(c => ({ label: c[0].toUpperCase() + c.slice(1), checked: c === color, action: () => { color = c; store.colors[win.id] = c; saveApps(); apply(); } })),
      e.clientX - 100, e.clientY + 10)));
    win.setTitle('Sticky');
    apply();
    setTimeout(() => ta.focus(), 80);
    return { };
  },
};

/* ============================================================
   Calculator
   ============================================================ */
export const calculatorApp = {
  id: 'calculator', name: 'Calculator', icon: 'Calculator',
  width: 250, height: 372, minWidth: 230, minHeight: 330,
  help: 'Basic and scientific modes. Full keyboard support.',
  menus: win => ({
    View: [
      { label: 'Basic', key: '⌘1', checked: win?.api?.mode() === 'basic', action: () => win?.api?.setMode('basic') },
      { label: 'Scientific', key: '⌘2', checked: win?.api?.mode() === 'sci', action: () => win?.api?.setMode('sci') },
    ],
  }),
  render(win, body) { return buildCalculator(win, body); },
};

function buildCalculator(win, body) {
  let cur = '0', prev = null, op = null, fresh = true, mode = 'basic', memory = 0;
  const display = el('div', { class: 'ca-display', text: '0' });
  const pad = el('div', { class: 'ca-pad' });
  body.classList.add('col');
  body.append(display, pad);
  body.style.background = '#1b1b1e';

  const fmt = v => {
    if (v === 'Error') return v;
    const n = +v;
    if (!isFinite(n)) return 'Error';
    if (Math.abs(n) >= 1e12 || (Math.abs(n) < 1e-6 && n !== 0)) return n.toExponential(6);
    const s = String(+n.toPrecision(12));
    const [i, d] = s.split('.');
    return (+i).toLocaleString('en-US') + (d ? '.' + d : (v.endsWith?.('.') ? '.' : ''));
  };
  const show = () => { display.textContent = fmt(cur); display.style.fontSize = display.textContent.length > 9 ? `${Math.max(24, 46 - (display.textContent.length - 9) * 3)}px` : '46px'; };

  const digit = d => { if (fresh) { cur = d === '.' ? '0.' : d; fresh = false; } else { if (d === '.' && cur.includes('.')) return; cur = cur === '0' && d !== '.' ? d : cur + d; } show(); };
  const compute = () => {
    if (op === null || prev === null) return cur;
    const a = +prev, b = +cur;
    const r = op === '+' ? a + b : op === '-' ? a - b : op === '×' ? a * b : op === '÷' ? (b === 0 ? 'Error' : a / b) : op === '^' ? a ** b : b;
    return r === 'Error' ? 'Error' : String(+(+r).toPrecision(14));
  };
  const setOp = o => { if (op && !fresh) { cur = compute(); show(); } prev = cur; op = o; fresh = true; paintOps(o); };
  const equals = () => { if (op) { cur = compute(); prev = null; op = null; fresh = true; show(); paintOps(null); } };
  const paintOps = active => pad.querySelectorAll('.ca-op').forEach(b => b.classList.toggle('active', b.dataset.op === active));

  const F = {
    '√': v => Math.sqrt(v), 'x²': v => v * v, 'x³': v => v ** 3, '1/x': v => 1 / v,
    'sin': v => Math.sin(v), 'cos': v => Math.cos(v), 'tan': v => Math.tan(v),
    'ln': v => Math.log(v), 'log': v => Math.log10(v), 'eˣ': v => Math.E ** v,
    '10ˣ': v => 10 ** v, 'x!': v => { let r = 1; for (let i = 2; i <= Math.min(170, Math.floor(v)); i++) r *= i; return r; },
  };

  function build() {
    pad.textContent = '';
    pad.className = 'ca-pad' + (mode === 'sci' ? ' sci' : '');
    const basic = [
      ['AC','fn',() => { cur = '0'; prev = null; op = null; fresh = true; show(); paintOps(null); }],
      ['+/−','fn',() => { cur = String(-(+cur)); show(); }],
      ['%','fn',() => { cur = String(+cur / 100); show(); }],
      ['÷','op'], ['7','n'], ['8','n'], ['9','n'], ['×','op'],
      ['4','n'], ['5','n'], ['6','n'], ['−','op'],
      ['1','n'], ['2','n'], ['3','n'], ['+','op'],
      ['0','n zero'], ['.','n'], ['=','op eq'],
    ];
    const sci = [
      ['(','fn'],[')','fn'],['mc','fn'],['m+','fn'],['m−','fn'],['mr','fn'],
      ['x²','fn'],['x³','fn'],['xʸ','fn'],['eˣ','fn'],['10ˣ','fn'],['1/x','fn'],
      ['√','fn'],['∛','fn'],['ln','fn'],['log','fn'],['x!','fn'],['±','fn'],
      ['sin','fn'],['cos','fn'],['tan','fn'],['π','fn'],['e','fn'],['Rand','fn'],
    ];
    const src = mode === 'sci' ? [...sci, ...basic] : basic;
    for (const [label, cls, handler] of src) {
      const b = el('button', { class: `ca-btn ca-${cls.split(' ')[0]} ${cls}`, text: label });
      if (cls.includes('op')) b.dataset.op = label === '−' ? '-' : label;
      b.addEventListener('click', () => press(label, handler));
      pad.append(b);
    }
    show();
  }

  function press(label, handler) {
    if (handler) return handler();
    if (/^[0-9.]$/.test(label)) return digit(label);
    if (['+','−','×','÷'].includes(label)) return setOp(label === '−' ? '-' : label);
    if (label === 'xʸ') return setOp('^');
    if (label === '=') return equals();
    if (label === '±') { cur = String(-(+cur)); return show(); }
    if (label === 'π') { cur = String(Math.PI); fresh = false; return show(); }
    if (label === 'e') { cur = String(Math.E); fresh = false; return show(); }
    if (label === 'Rand') { cur = String(Math.random()); fresh = false; return show(); }
    if (label === '∛') { cur = String(Math.cbrt(+cur)); return show(); }
    if (label === 'mc') { memory = 0; return; }
    if (label === 'm+') { memory += +cur; return; }
    if (label === 'm−') { memory -= +cur; return; }
    if (label === 'mr') { cur = String(memory); fresh = false; return show(); }
    if (F[label]) { const r = F[label](+cur); cur = isFinite(r) ? String(+r.toPrecision(14)) : 'Error'; fresh = true; return show(); }
  }

  const keymap = { '*': '×', '/': '÷', '-': '−', 'Enter': '=', '=': '=' };
  win.node.addEventListener('keydown', e => {
    e.stopPropagation();
    const k = e.key;
    if (/^[0-9.]$/.test(k)) { e.preventDefault(); return digit(k); }
    if (keymap[k] || ['+'].includes(k)) { e.preventDefault(); return press(keymap[k] || k); }
    if (k === 'Escape') { e.preventDefault(); cur = '0'; prev = null; op = null; fresh = true; show(); paintOps(null); }
    if (k === 'Backspace') { e.preventDefault(); cur = cur.length > 1 ? cur.slice(0, -1) : '0'; show(); }
    if (k === '%') { e.preventDefault(); cur = String(+cur / 100); show(); }
  });
  win.node.tabIndex = 0;
  setTimeout(() => win.node.focus(), 80);

  const api = {
    mode: () => mode,
    setMode(m) {
      mode = m;
      const w = m === 'sci' ? 460 : 250;
      wm.setRect(win, { x: win.x, y: win.y, w, h: 372 }, true);
      build();
    },
  };
  win.api = api;
  build();
  return api;
}
