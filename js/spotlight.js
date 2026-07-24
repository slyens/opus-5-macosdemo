/* ============================================================
   Spotlight — apps, files, calculator, unit/date answers, web
   ============================================================ */

import { $, el, icon, iconURL, clamp } from './util.js';
import * as wm from './wm.js';
import * as fs from './fs.js';

let root, input, results, rows = [], sel = 0, open = false;

export function initSpotlight() {
  root = $('#spotlight');
  root.addEventListener('pointerdown', e => { if (e.target === root) close(); });
}

export function openSpotlight(prefill = '') {
  if (open) return close();
  open = true;
  root.classList.remove('hidden');
  root.textContent = '';

  input = el('input', { class: 'sp-input', placeholder: 'Spotlight Search', spellcheck: 'false', value: prefill });
  results = el('div', { class: 'sp-results scroll' });
  const box = el('div', { class: 'sp-box' },
    el('div', { class: 'sp-input-row' }, icon('search', 22), input),
    results);
  root.append(box);

  input.addEventListener('input', () => update(input.value));
  input.addEventListener('keydown', onKey);
  input.focus();
  update(prefill);
}

export function close() {
  open = false;
  root.classList.add('hidden');
  root.textContent = '';
  rows = []; sel = 0;
}
export const spotlightOpen = () => open;

function onKey(e) {
  e.stopPropagation();
  if (e.key === 'Escape') { e.preventDefault(); return close(); }
  if (e.key === 'ArrowDown') { e.preventDefault(); sel = clamp(sel + 1, 0, rows.length - 1); paint(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); sel = clamp(sel - 1, 0, rows.length - 1); paint(); }
  else if (e.key === 'Enter') { e.preventDefault(); rows[sel]?.run?.(); }
}

function paint() {
  [...results.querySelectorAll('.sp-row')].forEach((n, i) => n.classList.toggle('on', i === sel));
  results.querySelectorAll('.sp-row')[sel]?.scrollIntoView({ block: 'nearest' });
}

function update(q) {
  q = q.trim();
  results.textContent = '';
  rows = []; sel = 0;
  if (!q) {
    results.append(el('div', { class: 'sp-group', text: 'Suggestions' }));
    for (const a of wm.appList().slice(0, 6)) addApp(a);
    paint(); return;
  }

  // 1. calculator
  const calc = tryCalc(q);
  if (calc !== null) {
    results.append(el('div', { class: 'sp-group', text: 'Calculator' }));
    addRow({
      icon: el('div', { class: 'sp-ico' }, icon('plus', 14)),
      title: el('div', { class: 'sp-calc', text: String(calc) }),
      sub: q, kind: 'Result',
      run: () => { navigator.clipboard?.writeText(String(calc)); close(); },
    });
  }

  // 2. apps
  const ql = q.toLowerCase();
  const apps = wm.appList().filter(a => a.name.toLowerCase().includes(ql))
    .sort((a, b) => a.name.toLowerCase().indexOf(ql) - b.name.toLowerCase().indexOf(ql));
  if (apps.length) {
    results.append(el('div', { class: 'sp-group', text: 'Applications' }));
    apps.slice(0, 6).forEach(addApp);
  }

  // 3. files
  const files = fs.search(q, '/Users', 8);
  if (files.length) {
    results.append(el('div', { class: 'sp-group', text: 'Documents' }));
    for (const { node, path } of files) {
      const ic = fs.iconFor(node);
      const g = icon(ic.sym, 20); g.style.color = ic.tint;
      addRow({
        icon: el('div', { class: 'sp-ico' }, g),
        title: node.name, sub: fs.dirname(path),
        kind: node.type === 'dir' ? 'Folder' : 'Document',
        run: () => { close(); openPath(path, node); },
      });
    }
  }

  // 4. definitions / conversions
  const conv = tryConvert(q);
  if (conv) {
    results.append(el('div', { class: 'sp-group', text: 'Conversion' }));
    addRow({ icon: el('div', { class: 'sp-ico' }, icon('refresh', 14)), title: conv, sub: q, kind: 'Units', run: close });
  }

  // 5. web fallback
  results.append(el('div', { class: 'sp-group', text: 'Siri Suggestions' }));
  addRow({
    icon: el('div', { class: 'sp-ico' }, icon('globe', 14)),
    title: `Search the web for “${q}”`, sub: 'Safari', kind: 'Web',
    run: () => { close(); wm.openApp('safari', { args: { search: q } }); },
  });
  addRow({
    icon: el('div', { class: 'sp-ico' }, icon('terminal', 14)),
    title: `Run “${q}” in Terminal`, sub: 'Terminal', kind: 'Command',
    run: () => { close(); wm.openApp('terminal', { args: { run: q } }); },
  });
  paint();
}

function addApp(a) {
  addRow({
    icon: el('img', { src: iconURL(a.icon || a.name) }),
    title: a.name, sub: 'Application', kind: 'Application',
    run: () => { close(); wm.openApp(a.id); },
  });
}
function addRow({ icon: ic, title, sub, kind, run }) {
  const node = el('div', { class: 'sp-row' }, ic,
    el('div', {}, typeof title === 'string' ? el('div', { class: 'sp-t', text: title }) : title,
      sub ? el('div', { class: 'sp-s', text: sub }) : null),
    el('div', { class: 'spacer' }),
    kind ? el('div', { class: 'sp-kind', text: kind }) : null);
  const i = rows.length;
  node.addEventListener('click', run);
  node.addEventListener('pointerenter', () => { sel = i; paint(); });
  results.append(node);
  rows.push({ run });
}

export function openPath(path, node) {
  node = node || fs.get(path);
  if (!node) return;
  if (node.type === 'dir') return wm.openApp('finder', { args: { path } });
  const k = node.kind;
  if (k === 'image') wm.openApp('preview', { args: { path } });
  else if (k === 'pdf') wm.openApp('preview', { args: { path } });
  else if (k === 'audio') wm.openApp('music', { args: { path } });
  else wm.openApp('textedit', { args: { path }, forceNew: true });
}

/* ---------- mini evaluators ---------- */
function tryCalc(q) {
  if (!/^[-+*/^%().,\d\s]|^(sqrt|sin|cos|tan|log|abs|pi|e)\b/i.test(q)) return null;
  if (!/[-+*/^%]|sqrt|sin|cos|tan|log/i.test(q)) return null;
  let e = q.replace(/,/g, '').replace(/\^/g, '**')
    .replace(/\b(sqrt|sin|cos|tan|log|abs|round|floor|ceil)\b/gi, m => 'Math.' + m.toLowerCase())
    .replace(/\bpi\b/gi, 'Math.PI').replace(/\be\b/g, 'Math.E');
  if (!/^[-+*/%^().\d\s]|Math\./.test(e)) return null;
  if (/[a-zA-Z_$](?!.*Math\.)/.test(e.replace(/Math\.\w+/g, ''))) return null;
  try {
    const v = Function(`"use strict";return (${e})`)();
    if (typeof v !== 'number' || !isFinite(v)) return null;
    return Math.abs(v) < 1e-10 ? 0 : +v.toFixed(10);
  } catch { return null; }
}

const UNITS = {
  km: ['mi', v => v * 0.621371], mi: ['km', v => v / 0.621371],
  kg: ['lb', v => v * 2.20462],  lb: ['kg', v => v / 2.20462],
  c:  ['°F', v => v * 9 / 5 + 32], f: ['°C', v => (v - 32) * 5 / 9],
  cm: ['in', v => v / 2.54], in: ['cm', v => v * 2.54],
  m:  ['ft', v => v * 3.28084], ft: ['m', v => v / 3.28084],
  gb: ['MB', v => v * 1024], l: ['gal', v => v * 0.264172],
};
function tryConvert(q) {
  const m = q.match(/^([\d.]+)\s*([a-z°]+)$/i);
  if (!m) return null;
  const u = UNITS[m[2].toLowerCase().replace('°', '')];
  if (!u) return null;
  return `${(+m[1]).toLocaleString()} ${m[2]} = ${(+u[1](+m[1]).toFixed(3)).toLocaleString()} ${u[0]}`;
}
