/* ============================================================
   Terminal — a working shell over the virtual filesystem
   ============================================================ */

import { el, fmtBytes, fmtDate, fmtTime } from '../util.js';
import * as fs from '../fs.js';
import * as wm from '../wm.js';
import { state } from '../state.js';
import { notify } from '../dialogs.js';

export const terminalApp = {
  id: 'terminal', name: 'Terminal', icon: 'Terminal',
  width: 720, height: 460, minWidth: 380, minHeight: 220,
  singleton: false,
  help: 'A real shell. Type `help` for the command list. It reads and writes the same filesystem Finder uses.',
  menus: win => ({
    Shell: [
      { label: 'New Window', key: '⌘N', action: () => wm.openApp('terminal', { forceNew: true }) },
      { label: 'Clear Buffer', key: '⌘K', action: () => win?.api?.clear() },
      '-',
      { label: 'Close', key: '⌘W', action: () => wm.closeWindow(win) },
    ],
    View: [
      { label: 'Bigger Text', key: '⌘+', action: () => win?.api?.zoom(1) },
      { label: 'Smaller Text', key: '⌘-', action: () => win?.api?.zoom(-1) },
    ],
  }),
  render(win, body, args) { return buildTerminal(win, body, args); },
  onArgs(win, args) { if (args?.cwd) win.api?.cd(args.cwd); if (args?.run) win.api?.run(args.run); },
};

function buildTerminal(win, body, args = {}) {
  let cwd = args.cwd && fs.isDir(args.cwd) ? args.cwd : fs.HOME;
  let fontSize = 12.5;
  const history = JSON.parse(localStorage.getItem('macos27.term.hist') || '[]');
  let hIdx = history.length;

  const out = el('div', { class: 'tm-out scroll' });
  const input = el('span', { class: 'tm-input', contenteditable: 'true', spellcheck: 'false' });
  const promptEl = el('span', { class: 'tm-prompt' });
  const line = el('div', { class: 'tm-line' }, promptEl, input);
  const root = el('div', { class: 'tm-root', onclick: () => input.focus() }, out, line);
  body.append(root);
  body.style.background = '#0d0d10';

  const short = p => p === fs.HOME ? '~' : p.startsWith(fs.HOME + '/') ? '~' + p.slice(fs.HOME.length) : p;
  const setPrompt = () => { promptEl.textContent = `${state.hostname}:${short(cwd)} ${state.username.split(' ')[0].toLowerCase()}$ `; win.setTitle(`${short(cwd)} — zsh`); };

  const print = (text, cls = '') => {
    const n = el('div', { class: 'tm-l ' + cls });
    n.textContent = text;
    out.append(n);
    root.scrollTop = root.scrollHeight;
    out.scrollTop = out.scrollHeight;
    setTimeout(() => { root.scrollTop = root.scrollHeight; }, 0);
    return n;
  };
  const printHTML = html => { const n = el('div', { class: 'tm-l', html }); out.append(n); return n; };

  print(`Last login: ${fmtDate()} at ${fmtTime()} on ttys001`);
  print(`macOS 27.0 Golden Gate — type "help" for commands.`);
  print('');

  /* ---------- commands ---------- */
  const abs = p => fs.normalize(p, cwd);

  const CMDS = {
    help: () => {
      print('Available commands:');
      const rows = [
        ['ls [-la] [dir]', 'list directory contents'],
        ['cd [dir]', 'change directory'],
        ['pwd', 'print working directory'],
        ['cat <file>', 'print a file'],
        ['echo <text>', 'print text  (> file to write)'],
        ['touch <file>', 'create an empty file'],
        ['mkdir <dir>', 'create a directory'],
        ['rm [-rf] <path>', 'move to Trash (-f deletes)'],
        ['cp <src> <dir>', 'copy'],
        ['mv <src> <dir>', 'move / rename'],
        ['find <term>', 'search the filesystem'],
        ['grep <term> <file>', 'search inside a file'],
        ['wc <file>', 'count lines, words, bytes'],
        ['head/tail <file>', 'first / last 10 lines'],
        ['open <path>', 'open in the right app'],
        ['du [dir]', 'disk usage'],
        ['tree [dir]', 'directory tree'],
        ['date', 'current date and time'],
        ['whoami / hostname', 'user / machine'],
        ['uname -a', 'system information'],
        ['neofetch', 'system summary'],
        ['say <text>', 'send a notification'],
        ['theme <dark|light>', 'switch appearance'],
        ['apps', 'list installed apps'],
        ['launch <app>', 'open an application'],
        ['history', 'command history'],
        ['clear', 'clear the screen'],
        ['exit', 'close this window'],
      ];
      for (const [c, d] of rows) print(`  ${c.padEnd(22)} ${d}`);
    },

    ls: a => {
      const flags = a.filter(x => x.startsWith('-')).join('');
      const target = abs(a.find(x => !x.startsWith('-')) || '.');
      const node = fs.get(target);
      if (!node) return print(`ls: ${target}: No such file or directory`, 'err');
      if (node.type === 'file') return print(fs.basename(target));
      const items = flags.includes('a') ? fs.listAll(target) : fs.list(target);
      if (!items.length) return;
      if (flags.includes('l')) {
        print(`total ${items.length}`);
        for (const n of items) {
          const perm = n.type === 'dir' ? 'drwxr-xr-x' : '-rw-r--r--';
          const d = new Date(n.modified);
          print(`${perm}  1 ${state.username.split(' ')[0].toLowerCase()}  staff  ${String(fs.sizeOf(n)).padStart(8)}  ${d.toLocaleString('en-US', { month: 'short', day: '2-digit' })} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}  ${n.name}${n.type === 'dir' ? '/' : ''}`);
        }
      } else {
        printHTML(items.map(n => `<span class="${n.type === 'dir' ? 'tm-dir' : n.kind === 'code' ? 'tm-exe' : ''}">${n.name}${n.type === 'dir' ? '/' : ''}</span>`).join('   '));
      }
    },

    cd: a => {
      const t = abs(a[0] || fs.HOME);
      if (!fs.exists(t)) return print(`cd: no such file or directory: ${a[0]}`, 'err');
      if (!fs.isDir(t)) return print(`cd: not a directory: ${a[0]}`, 'err');
      cwd = t; setPrompt();
    },
    pwd: () => print(cwd),

    cat: a => {
      if (!a.length) return print('usage: cat <file>', 'err');
      for (const f of a) {
        try { const c = fs.readFile(abs(f)); (c || '').split('\n').forEach(l => print(l)); }
        catch (e) { print(`cat: ${f}: ${e.message}`, 'err'); }
      }
    },
    echo: (a, rawArgs) => {
      const raw = rawArgs.join(' ');
      const m = raw.match(/^(.*?)\s*>\s*(\S+)$/);
      if (m) {
        const text = m[1].replace(/^["']|["']$/g, '');
        try { fs.writeFile(abs(m[2]), text + '\n'); fsChanged(); print(''); }
        catch (e) { print(`echo: ${e.message}`, 'err'); }
        return;
      }
      print(raw.replace(/^["']|["']$/g, ''));
    },
    touch: a => { for (const f of a) { const p = abs(f); if (!fs.exists(p)) fs.createFile(fs.dirname(p), fs.basename(p)); } fsChanged(); },
    mkdir: a => { for (const d of a.filter(x => !x.startsWith('-'))) { const p = abs(d); try { fs.mkdir(fs.dirname(p), fs.basename(p)); } catch (e) { print(`mkdir: ${e.message}`, 'err'); } } fsChanged(); },
    rm: a => {
      const force = a.some(x => x.startsWith('-') && x.includes('f'));
      const targets = a.filter(x => !x.startsWith('-'));
      if (!targets.length) return print('usage: rm [-rf] <path>', 'err');
      for (const t of targets) {
        const p = abs(t);
        if (!fs.exists(p)) { print(`rm: ${t}: No such file or directory`, 'err'); continue; }
        force ? fs.remove(p) : fs.trash(p);
        print(force ? `removed '${t}'` : `moved '${t}' to Trash`);
      }
      fsChanged();
    },
    cp: a => { if (a.length < 2) return print('usage: cp <src> <dest-dir>', 'err'); try { fs.copy(abs(a[0]), abs(a[1])); fsChanged(); } catch (e) { print(`cp: ${e.message}`, 'err'); } },
    mv: a => {
      if (a.length < 2) return print('usage: mv <src> <dest>', 'err');
      const src = abs(a[0]), dst = abs(a[1]);
      try {
        if (fs.isDir(dst)) fs.move(src, dst);
        else { fs.rename(src, fs.basename(dst)); if (fs.dirname(src) !== fs.dirname(dst)) fs.move(fs.join(fs.dirname(src), fs.basename(dst)), fs.dirname(dst)); }
        fsChanged();
      } catch (e) { print(`mv: ${e.message}`, 'err'); }
    },
    find: a => {
      if (!a.length) return print('usage: find <term>', 'err');
      const hits = fs.search(a.join(' '), cwd, 60);
      if (!hits.length) return print('no matches');
      hits.forEach(h => print(h.path));
    },
    grep: a => {
      if (a.length < 2) return print('usage: grep <term> <file>', 'err');
      const [term, ...files] = a;
      for (const f of files) {
        try {
          const lines = fs.readFile(abs(f)).split('\n');
          lines.forEach((l, i) => { if (l.toLowerCase().includes(term.toLowerCase())) print(`${files.length > 1 ? f + ':' : ''}${i + 1}: ${l}`); });
        } catch (e) { print(`grep: ${f}: ${e.message}`, 'err'); }
      }
    },
    wc: a => { for (const f of a) { try { const c = fs.readFile(abs(f)); print(`${String(c.split('\n').length).padStart(7)} ${String(c.split(/\s+/).filter(Boolean).length).padStart(7)} ${String(c.length).padStart(7)} ${f}`); } catch (e) { print(`wc: ${e.message}`, 'err'); } } },
    head: a => headTail(a, true), tail: a => headTail(a, false),

    open: a => {
      if (!a.length) return print('usage: open <path>', 'err');
      const p = abs(a[0]);
      const n = fs.get(p);
      if (!n) return print(`open: ${a[0]}: No such file or directory`, 'err');
      import('../spotlight.js').then(m => m.openPath(p, n));
      print(`opening ${a[0]}…`);
    },
    du: a => {
      const t = abs(a.find(x => !x.startsWith('-')) || '.');
      const n = fs.get(t);
      if (!n) return print(`du: ${t}: No such file or directory`, 'err');
      if (n.type === 'dir') for (const c of fs.list(t)) print(`${fmtBytes(fs.sizeOf(c)).padStart(11)}  ${c.name}`);
      print(`${fmtBytes(fs.sizeOf(n)).padStart(11)}  total`);
    },
    tree: a => {
      const t = abs(a[0] || '.');
      if (!fs.isDir(t)) return print(`tree: ${t}: Not a directory`, 'err');
      print(short(t));
      let dirs = 0, files = 0;
      (function walk(p, prefix, depth) {
        if (depth > 4) return;
        const items = fs.list(p);
        items.forEach((n, i) => {
          const last = i === items.length - 1;
          printHTML(`${prefix}${last ? '└── ' : '├── '}<span class="${n.type === 'dir' ? 'tm-dir' : ''}">${n.name}</span>`);
          if (n.type === 'dir') { dirs++; walk(fs.join(p, n.name), prefix + (last ? '    ' : '│   '), depth + 1); }
          else files++;
        });
      })(t, '', 0);
      print(''); print(`${dirs} directories, ${files} files`);
    },

    date: () => print(new Date().toString()),
    whoami: () => print(state.username.split(' ')[0].toLowerCase()),
    hostname: () => print(`${state.hostname}.local`),
    uname: a => print(a.includes('-a') ? `Darwin ${state.hostname}.local 27.0.0 Darwin Kernel Version 27.0.0: root:xnu-12000.1.1~1/RELEASE_ARM64_T8145 arm64` : 'Darwin'),
    uptime: () => print(` ${fmtTime()}  up ${Math.floor(performance.now() / 60000)} mins, 1 user, load averages: 1.42 1.68 1.71`),
    neofetch: () => {
      const info = [
        `${state.username.split(' ')[0].toLowerCase()}@${state.hostname}`,
        `-----------------------`,
        `OS: macOS 27.0 Golden Gate arm64`,
        `Host: MacBook Pro (16-inch, 2026)`,
        `Kernel: 27.0.0`,
        `Uptime: ${Math.floor(performance.now() / 60000)} mins`,
        `Shell: zsh 5.9`,
        `Resolution: ${screen.width}x${screen.height}`,
        `DE: Aqua`, `WM: Quartz Compositor`,
        `Terminal: Terminal.app`,
        `CPU: Apple M5 Max`, `GPU: Apple M5 Max (40-core)`,
        `Memory: ${Math.round(performance.memory?.usedJSHeapSize / 1048576 || 340)}MiB / 65536MiB`,
      ];
      const logo = ['       .:\'','    __ :\'__','  .\'`__`-\'__``.',' :__________.-\'',' :_________:','  :_________`-;','   `.__.-.__.\'','',''];
      const n = Math.max(info.length, logo.length);
      for (let i = 0; i < n; i++) printHTML(`<span class="tm-logo">${(logo[i] || '').padEnd(18)}</span><span class="tm-key">${(info[i] || '').split(':')[0]}${info[i]?.includes(':') ? ':' : ''}</span>${info[i]?.includes(':') ? info[i].slice(info[i].indexOf(':') + 1) : ''}`);
    },

    say: a => { const t = a.join(' ') || 'Hello'; notify({ app: 'Terminal', title: 'Terminal', body: t }); print(`🔊 ${t}`); },
    theme: a => { const t = a[0]; if (['dark','light'].includes(t)) { state.theme = t; print(`appearance set to ${t}`); } else print(`current: ${state.theme}  (usage: theme <dark|light>)`); },
    accent: a => { const c = a[0]; const ok = ['blue','purple','pink','red','orange','yellow','green','graphite']; if (ok.includes(c)) { state.accent = c; print(`accent set to ${c}`); } else print(`usage: accent <${ok.join('|')}>`); },
    apps: () => { const list = wm.appList().map(a => a.id); const w = Math.max(...list.map(s => s.length)) + 2; for (let i = 0; i < list.length; i += 4) print(list.slice(i, i + 4).map(s => s.padEnd(w)).join('')); },
    launch: a => { const q = (a[0] || '').toLowerCase(); const app = wm.appList().find(x => x.id === q || x.name.toLowerCase() === q); if (!app) return print(`launch: ${a[0]}: app not found (try "apps")`, 'err'); wm.openApp(app.id); print(`launching ${app.name}…`); },
    history: () => history.forEach((h, i) => print(`${String(i + 1).padStart(5)}  ${h}`)),
    clear: () => { out.textContent = ''; },
    exit: () => wm.closeWindow(win),
    sudo: a => print(a.length ? `${state.username.split(' ')[0].toLowerCase()} is not in the sudoers file. This incident will be reported.` : 'usage: sudo <command>', 'err'),
    man: a => { const c = a[0]; if (CMDS[c]) { print(`NAME\n     ${c}\n\nSYNOPSIS\n     Run "help" for the full list.`); } else print(`No manual entry for ${c || ''}`, 'err'); },
    which: a => print(a[0] && CMDS[a[0]] ? `/usr/bin/${a[0]}` : `${a[0] || ''} not found`),
  };
  CMDS.ll = a => CMDS.ls(['-la', ...a]);
  CMDS.la = a => CMDS.ls(['-a', ...a]);
  CMDS['.'] = CMDS.source = () => print('');

  function headTail(a, isHead) {
    for (const f of a.filter(x => !x.startsWith('-'))) {
      try { const l = fs.readFile(abs(f)).split('\n'); (isHead ? l.slice(0, 10) : l.slice(-10)).forEach(x => print(x)); }
      catch (e) { print(`${isHead ? 'head' : 'tail'}: ${e.message}`, 'err'); }
    }
  }
  const fsChanged = () => document.dispatchEvent(new CustomEvent('fs:changed'));

  /* ---------- execution ---------- */
  function run(raw) {
    printHTML(`<span class="tm-prompt">${promptEl.textContent}</span>${escapeHTML(raw)}`);
    const cmd = raw.trim();
    if (!cmd) return;
    history.push(cmd); hIdx = history.length;
    localStorage.setItem('macos27.term.hist', JSON.stringify(history.slice(-200)));

    for (const part of cmd.split('&&').map(s => s.trim())) {
      const tokens = part.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) || [];
      if (!tokens.length) continue;
      const name = tokens[0];
      const argv = tokens.slice(1).map(t => t.replace(/^["']|["']$/g, ''));
      const fn = CMDS[name];
      if (!fn) { print(`zsh: command not found: ${name}`, 'err'); continue; }
      try { fn(argv, tokens.slice(1)); } catch (e) { print(`${name}: ${e.message}`, 'err'); }
    }
  }

  input.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      const v = input.textContent;
      input.textContent = '';
      run(v);
      setTimeout(() => { root.scrollTop = root.scrollHeight; }, 0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (hIdx > 0) { hIdx--; input.textContent = history[hIdx] || ''; caretEnd(); }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (hIdx < history.length - 1) { hIdx++; input.textContent = history[hIdx] || ''; } else { hIdx = history.length; input.textContent = ''; }
      caretEnd();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const v = input.textContent;
      const parts = v.split(' ');
      const last = parts.pop() || '';
      const pool = parts.length ? fs.list(cwd).map(n => n.name + (n.type === 'dir' ? '/' : '')) : Object.keys(CMDS);
      const hit = pool.filter(x => x.startsWith(last));
      if (hit.length === 1) { input.textContent = [...parts, hit[0]].join(' '); caretEnd(); }
      else if (hit.length > 1) { printHTML(`<span class="tm-prompt">${promptEl.textContent}</span>${escapeHTML(v)}`); print(hit.join('   ')); }
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); out.textContent = ''; }
    else if (e.ctrlKey && e.key.toLowerCase() === 'c') { printHTML(`<span class="tm-prompt">${promptEl.textContent}</span>${escapeHTML(input.textContent)}^C`); input.textContent = ''; }
    else if (e.ctrlKey && e.key.toLowerCase() === 'l') { e.preventDefault(); out.textContent = ''; }
  });
  const caretEnd = () => { const r = document.createRange(); r.selectNodeContents(input); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); };

  setPrompt();
  setTimeout(() => input.focus(), 120);
  win.els.body.addEventListener('pointerup', () => { if (!getSelection().toString()) input.focus(); });

  const api = {
    clear: () => out.textContent = '',
    cd: p => { if (fs.isDir(p)) { cwd = p; setPrompt(); } },
    run: cmd => { run(cmd); },
    zoom: d => { fontSize = Math.max(9, Math.min(24, fontSize + d)); root.style.fontSize = `${fontSize}px`; },
  };
  win.api = api;
  // a command passed at launch (Spotlight, Finder "Open in Terminal") runs on open,
  // not only when an existing window is reused via onArgs
  if (args.run) setTimeout(() => run(args.run), 60);
  return api;
}

const escapeHTML = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
