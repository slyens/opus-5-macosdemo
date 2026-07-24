/* ============================================================
   Virtual filesystem — shared by Finder, Terminal, TextEdit,
   Preview, Save/Open dialogs. Persisted to localStorage.
   Node: { name, type:'dir'|'file', kind, content, children{}, created, modified, size }
   ============================================================ */

import { fmtBytes } from './util.js';

const KEY = 'macos27.fs.v1';
const now = () => Date.now();

const dir  = (name, children = {}) => ({ name, type: 'dir', children, created: now(), modified: now() });
const file = (name, content = '', kind = 'text') => ({ name, type: 'file', kind, content, created: now(), modified: now() });

function seed() {
  const home = dir('dan', {
    Desktop: dir('Desktop', {
      'Read Me.txt': file('Read Me.txt',
`Welcome to macOS 27 "Golden Gate".

Everything here is real and works:
  • Finder      browse, create, rename, move, trash
  • Terminal    a shell over this same filesystem
  • TextEdit    edit any .txt / .md file you see here
  • Settings    wallpaper, accent, Liquid Glass tint, dock

Try: double-click a file, or open Terminal and type "help".
`),
      'Notes.md': file('Notes.md',
`# Golden Gate notes

- Liquid Glass got a *tint slider* this year. System Settings › Appearance.
- Sidebars are edge-to-edge now.
- Every window shares one corner radius.
- Menu bar is transparent by default.
`, 'markdown'),
      Screenshots: dir('Screenshots', {}),
    }),
    Documents: dir('Documents', {
      'Golden Gate.md': file('Golden Gate.md',
`# macOS 27 — Golden Gate

Announced at WWDC26. Refines Liquid Glass after the macOS 26 pushback:
better diffusion behind complex content, a user-facing tint slider,
edge-to-edge sidebars, a consistent window corner radius, and apps
that launch up to 30% faster.
`, 'markdown'),
      'todo.txt': file('todo.txt', "[ ] ship the clone\n[x] extract real system icons\n[x] liquid glass material\n[ ] sleep\n"),
      Projects: dir('Projects', {
        'app.js': file('app.js', "export const boot = () => console.log('hello, Golden Gate');\n", 'code'),
        'style.css': file('style.css', ":root { --accent: #0a84ff; }\n", 'code'),
        'README.md': file('README.md', "# Projects\n\nScratch space.\n", 'markdown'),
      }),
      Invoices: dir('Invoices', {
        'March.txt': file('March.txt', 'Consulting — $4,200\n'),
        'April.txt': file('April.txt', 'Consulting — $3,850\n'),
      }),
    }),
    Downloads: dir('Downloads', {
      'installer.dmg': file('installer.dmg', '', 'archive'),
      'photo.jpg':     file('photo.jpg', '', 'image'),
      'report.pdf':    file('report.pdf', 'Quarterly report.\n\nRevenue is up.\n', 'pdf'),
    }),
    Pictures: dir('Pictures', {
      'sunset.jpg':   file('sunset.jpg', '', 'image'),
      'mountain.jpg': file('mountain.jpg', '', 'image'),
      'ocean.jpg':    file('ocean.jpg', '', 'image'),
    }),
    Music: dir('Music', {}),
    Movies: dir('Movies', {}),
    Public: dir('Public', {}),
  });

  return dir('/', {
    Applications: dir('Applications', {}),
    Library: dir('Library', {}),
    System: dir('System', { Library: dir('Library', {}) }),
    Users: dir('Users', { dan: home }),
    Volumes: dir('Volumes', {}),
    tmp: dir('tmp', {}),
    '.Trash': dir('.Trash', {}),
  });
}

let root;
try {
  const raw = localStorage.getItem(KEY);
  root = raw ? JSON.parse(raw) : seed();
} catch { root = seed(); }

let t = null;
export function persist() {
  clearTimeout(t);
  t = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(root)); } catch {} }, 200);
}

export const HOME = '/Users/dan';

/* ---------- path helpers ---------- */
export function normalize(p, cwd = HOME) {
  if (!p) return cwd;
  if (p === '~') p = HOME;
  else if (p.startsWith('~/')) p = HOME + p.slice(1);
  if (!p.startsWith('/')) p = cwd + '/' + p;
  const out = [];
  for (const part of p.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return '/' + out.join('/');
}
export const basename = p => p === '/' ? '/' : p.split('/').filter(Boolean).pop() || '/';
export const dirname  = p => { const s = p.split('/').filter(Boolean); s.pop(); return '/' + s.join('/'); };
export const join = (...a) => normalize(a.join('/'));

export function get(p) {
  p = normalize(p);
  if (p === '/') return root;
  let n = root;
  for (const part of p.split('/').filter(Boolean)) {
    if (!n || n.type !== 'dir' || !n.children[part]) return null;
    n = n.children[part];
  }
  return n;
}
export const exists = p => !!get(p);
export const isDir  = p => get(p)?.type === 'dir';

export function list(p) {
  const n = get(p);
  if (!n || n.type !== 'dir') return [];
  return Object.values(n.children)
    .filter(c => !c.name.startsWith('.'))
    .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name, undefined, { numeric: true }) : a.type === 'dir' ? -1 : 1));
}
export const listAll = p => { const n = get(p); return n?.type === 'dir' ? Object.values(n.children) : []; };

/* ---------- mutations ---------- */
export function mkdir(p, name) {
  const parent = get(p);
  if (!parent || parent.type !== 'dir') throw new Error(`no such directory: ${p}`);
  name = uniqueName(parent, name || 'untitled folder');
  parent.children[name] = dir(name);
  parent.modified = now(); persist();
  return join(p, name);
}
export function writeFile(p, content, kind) {
  const parent = get(dirname(p));
  if (!parent || parent.type !== 'dir') throw new Error(`no such directory: ${dirname(p)}`);
  const name = basename(p);
  const ex = parent.children[name];
  if (ex && ex.type === 'dir') throw new Error(`${name} is a directory`);
  if (ex) { ex.content = content; ex.modified = now(); if (kind) ex.kind = kind; }
  else parent.children[name] = file(name, content, kind || kindOf(name));
  parent.modified = now(); persist();
  return p;
}
export function createFile(p, name, content = '', kind) {
  const parent = get(p);
  if (!parent) throw new Error(`no such directory: ${p}`);
  name = uniqueName(parent, name);
  parent.children[name] = file(name, content, kind || kindOf(name));
  parent.modified = now(); persist();
  return join(p, name);
}
export function readFile(p) {
  const n = get(p);
  if (!n) throw new Error(`no such file: ${p}`);
  if (n.type === 'dir') throw new Error(`${basename(p)} is a directory`);
  return n.content ?? '';
}
export function rename(p, newName) {
  const parent = get(dirname(p)), n = get(p);
  if (!parent || !n) throw new Error(`no such file: ${p}`);
  if (newName === n.name) return p;
  if (parent.children[newName]) throw new Error(`${newName} already exists`);
  delete parent.children[n.name];
  n.name = newName; n.modified = now();
  parent.children[newName] = n;
  persist();
  return join(dirname(p), newName);
}
export function move(src, destDir) {
  const n = get(src), sp = get(dirname(src)), dp = get(destDir);
  if (!n || !dp || dp.type !== 'dir') throw new Error('invalid move');
  if (normalize(destDir).startsWith(normalize(src) + '/')) throw new Error('cannot move a folder into itself');
  if (dirname(src) === normalize(destDir)) return src;
  const name = uniqueName(dp, n.name);
  delete sp.children[n.name];
  n.name = name; dp.children[name] = n;
  persist();
  return join(destDir, name);
}
export function copy(src, destDir) {
  const n = get(src), dp = get(destDir);
  if (!n || !dp) throw new Error('invalid copy');
  const clone = structuredClone(n);
  const name = uniqueName(dp, n.name);
  clone.name = name; clone.created = now();
  dp.children[name] = clone; persist();
  return join(destDir, name);
}
export function remove(p) {
  const parent = get(dirname(p)), n = get(p);
  if (!parent || !n) return false;
  delete parent.children[n.name];
  persist(); return true;
}
export function trash(p) {
  const n = get(p);
  if (!n) return false;
  const tr = get('/.Trash');
  const name = uniqueName(tr, n.name);
  const clone = structuredClone(n);
  clone.name = name; clone.trashedFrom = dirname(p); clone.trashedAt = now();
  tr.children[name] = clone;
  remove(p);
  return true;
}
export const trashList  = () => Object.values(get('/.Trash').children);
export const trashCount = () => trashList().length;
export function emptyTrash() { get('/.Trash').children = {}; persist(); }
export function restoreFromTrash(name) {
  const tr = get('/.Trash'), n = tr.children[name];
  if (!n) return false;
  const dest = get(n.trashedFrom) ? n.trashedFrom : HOME + '/Desktop';
  const dp = get(dest);
  const nm = uniqueName(dp, n.name);
  const clone = structuredClone(n);
  clone.name = nm; delete clone.trashedFrom; delete clone.trashedAt;
  dp.children[nm] = clone;
  delete tr.children[name]; persist();
  return true;
}

function uniqueName(parent, name) {
  if (!parent.children[name]) return name;
  const dot = name.lastIndexOf('.');
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext  = dot > 0 ? name.slice(dot) : '';
  let i = 2;
  while (parent.children[`${base} ${i}${ext}`]) i++;
  return `${base} ${i}${ext}`;
}

/* ---------- metadata ---------- */
export function kindOf(name) {
  const e = (name.split('.').pop() || '').toLowerCase();
  if (['txt','log','csv'].includes(e)) return 'text';
  if (['md','markdown'].includes(e)) return 'markdown';
  if (['js','ts','css','html','json','py','sh','rs','go','c','h','swift'].includes(e)) return 'code';
  if (['png','jpg','jpeg','gif','webp','heic','svg'].includes(e)) return 'image';
  if (['pdf'].includes(e)) return 'pdf';
  if (['mp3','wav','m4a','aac'].includes(e)) return 'audio';
  if (['mp4','mov','avi'].includes(e)) return 'video';
  if (['zip','dmg','tar','gz'].includes(e)) return 'archive';
  if (['app'].includes(e)) return 'app';
  return 'text';
}
export function sizeOf(n) {
  if (!n) return 0;
  if (n.type === 'file') return (n.content?.length || 0) + ({ image: 2_400_000, pdf: 184_000, archive: 62_400_000, audio: 5_200_000, video: 148_000_000 }[n.kind] || 0);
  return Object.values(n.children).reduce((s, c) => s + sizeOf(c), 0);
}
export const sizeLabel = n => n.type === 'dir' ? `${Object.keys(n.children).length} items` : fmtBytes(sizeOf(n));

/** Icon glyph + tint per file kind (used by Finder / Spotlight / desktop). */
export function iconFor(n) {
  if (n.type === 'dir') return { sym: 'folder', tint: 'var(--accent)' };
  return {
    text:     { sym: 'doc',   tint: '#8e8e93' },
    markdown: { sym: 'doc',   tint: '#5ac8fa' },
    code:     { sym: 'doc',   tint: '#ff9f0a' },
    image:    { sym: 'photo', tint: '#ff375f' },
    pdf:      { sym: 'doc',   tint: '#ff453a' },
    audio:    { sym: 'music', tint: '#ff2d55' },
    video:    { sym: 'play',  tint: '#bf5af2' },
    archive:  { sym: 'doc',   tint: '#a2845e' },
    app:      { sym: 'grid',  tint: 'var(--accent)' },
  }[n.kind] || { sym: 'doc', tint: '#8e8e93' };
}

export function search(term, from = '/', limit = 40) {
  term = term.toLowerCase();
  const out = [];
  (function walk(node, path) {
    if (out.length >= limit) return;
    for (const c of Object.values(node.children || {})) {
      if (c.name.startsWith('.')) continue;
      const p = path === '/' ? '/' + c.name : path + '/' + c.name;
      if (c.name.toLowerCase().includes(term)) out.push({ node: c, path: p });
      if (c.type === 'dir') walk(c, p);
      if (out.length >= limit) return;
    }
  })(get(from) || root, normalize(from));
  return out;
}

export const tree = () => root;
export function resetFS() { root = seed(); persist(); }
