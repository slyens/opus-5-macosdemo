/* ============================================================
   Modal dialogs: alert, confirm, prompt, save/open sheets, toasts
   ============================================================ */

import { $, el, icon, iconURL } from './util.js';
import * as fs from './fs.js';

const layer = () => $('#dialogs');

function shell({ icon: img, title, body, fields = [], buttons }) {
  return new Promise(resolve => {
    const back = el('div', { class: 'dialog-back' });
    const dlg  = el('div', { class: 'dialog' });
    let done = false;
    const finish = v => { if (done) return; done = true; back.remove(); resolve(v); };

    if (img) dlg.append(el('img', { class: 'd-icon', src: img }));
    dlg.append(el('h4', { text: title }));
    if (body) dlg.append(el('p', { text: body }));

    const inputs = [];
    for (const f of fields) {
      const i = el('input', { class: 'field d-input', type: f.type || 'text', placeholder: f.placeholder || '', value: f.value || '' });
      inputs.push(i); dlg.append(i);
    }

    const row = el('div', { class: 'd-btns' });
    buttons.forEach(b => {
      row.append(el('button', {
        class: 'btn' + (b.primary ? ' primary' : ''),
        text: b.label,
        onclick: () => finish(b.value === undefined ? (inputs.length ? inputs.map(i => i.value) : true) : (b.value && inputs.length ? inputs[0].value : b.value)),
      }));
    });
    dlg.append(row);
    back.append(dlg);
    layer().append(back);

    if (inputs[0]) { inputs[0].focus(); inputs[0].select(); }
    back.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter') { const p = buttons.find(b => b.primary); if (p) { e.preventDefault(); row.children[buttons.indexOf(p)].click(); } }
      if (e.key === 'Escape') { const c = buttons.find(b => b.value === false || b.value === null); finish(c ? c.value : false); }
    });
    back.addEventListener('pointerdown', e => { if (e.target === back) { /* modal: ignore */ } });
  });
}

export const alertDialog = ({ title, body, ok = 'OK', icon: ic }) =>
  shell({ icon: ic, title, body, buttons: [{ label: ok, primary: true, value: true }] });

export const confirmDialog = ({ title, body, ok = 'OK', cancel = 'Cancel', icon: ic, danger }) =>
  shell({ icon: ic, title, body, buttons: [{ label: cancel, value: false }, { label: ok, primary: true, value: true }] })
    .then(v => v === true);

export const promptDialog = ({ title, body, value = '', ok = 'OK', cancel = 'Cancel', placeholder = '', icon: ic }) =>
  shell({ icon: ic, title, body, fields: [{ value, placeholder }], buttons: [{ label: cancel, value: null }, { label: ok, primary: true, value: 'input' }] })
    .then(v => (v === null || v === false) ? null : (Array.isArray(v) ? v[0] : v));

/** Save sheet backed by the virtual filesystem. */
export async function saveDialog({ name = 'Untitled.txt', dir = fs.HOME + '/Documents' } = {}) {
  const dirs = [
    { label: 'Desktop', path: fs.HOME + '/Desktop' },
    { label: 'Documents', path: fs.HOME + '/Documents' },
    { label: 'Downloads', path: fs.HOME + '/Downloads' },
    { label: 'Pictures', path: fs.HOME + '/Pictures' },
    { label: 'Home', path: fs.HOME },
  ];
  return new Promise(resolve => {
    const back = el('div', { class: 'dialog-back' });
    const nameI = el('input', { class: 'field d-input', value: name });
    const sel = el('select', { class: 'field d-input' });
    dirs.forEach(d => sel.append(el('option', { value: d.path, text: d.label, selected: d.path === dir })));
    const dlg = el('div', { class: 'dialog', style: { width: '330px' } },
      el('h4', { text: 'Save As' }),
      nameI, sel,
      el('div', { class: 'd-btns' },
        el('button', { class: 'btn', text: 'Cancel', onclick: () => { back.remove(); resolve(null); } }),
        el('button', { class: 'btn primary', text: 'Save', onclick: () => { back.remove(); resolve({ name: nameI.value.trim() || name, dir: sel.value }); } }),
      ));
    back.append(dlg); layer().append(back);
    nameI.focus();
    const dot = nameI.value.lastIndexOf('.');
    nameI.setSelectionRange(0, dot > 0 ? dot : nameI.value.length);
    back.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter') { back.remove(); resolve({ name: nameI.value.trim() || name, dir: sel.value }); }
      if (e.key === 'Escape') { back.remove(); resolve(null); }
    });
  });
}

/** Open sheet: pick an existing file from the VFS. */
export async function openDialog({ dir = fs.HOME + '/Documents', filter } = {}) {
  return new Promise(resolve => {
    let cwd = dir;
    const back = el('div', { class: 'dialog-back' });
    const listEl = el('div', { class: 'scroll', style: { height: '230px', width: '100%', textAlign: 'left', background: 'var(--field)', borderRadius: '8px', padding: '4px' } });
    const pathEl = el('p', { text: cwd });
    let selected = null;

    const draw = () => {
      pathEl.textContent = cwd;
      listEl.textContent = '';
      if (cwd !== '/') listEl.append(el('div', { class: 'menu-item', text: '⤴  ..', onclick: () => { cwd = fs.dirname(cwd); selected = null; draw(); } }));
      for (const n of fs.list(cwd)) {
        if (n.type === 'file' && filter && !filter(n)) continue;
        const p = fs.join(cwd, n.name);
        const row = el('div', { class: 'menu-item' + (selected === p ? ' on' : ''), style: selected === p ? { background: 'var(--accent)', color: 'var(--accent-fg)' } : {} },
          icon(n.type === 'dir' ? 'folder' : 'doc', 14), el('span', { class: 'mi-label', text: n.name }));
        row.onclick = () => { if (n.type === 'dir') { cwd = p; selected = null; } else selected = p; draw(); };
        row.ondblclick = () => { if (n.type === 'file') { back.remove(); resolve(p); } };
        listEl.append(row);
      }
    };
    const dlg = el('div', { class: 'dialog', style: { width: '400px' } },
      el('h4', { text: 'Open' }), pathEl, listEl,
      el('div', { class: 'd-btns' },
        el('button', { class: 'btn', text: 'Cancel', onclick: () => { back.remove(); resolve(null); } }),
        el('button', { class: 'btn primary', text: 'Open', onclick: () => { back.remove(); resolve(selected); } }),
      ));
    back.append(dlg); layer().append(back); draw();
    back.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { back.remove(); resolve(null); } });
  });
}

/* ---------- toasts / notifications ---------- */
export function notify({ app = 'Finder', title, body, icon: ic, timeout = 5200, onClick }) {
  const host = $('#toasts');
  const t = el('div', { class: 'toast glass' },
    el('img', { src: ic || iconURL(app) }),
    el('div', {},
      el('h5', { text: title }),
      body ? el('p', { text: body }) : null),
  );
  if (onClick) t.addEventListener('click', () => { onClick(); dismiss(); });
  const dismiss = () => { t.classList.add('out'); setTimeout(() => t.remove(), 300); };
  t.addEventListener('contextmenu', e => { e.preventDefault(); dismiss(); });
  host.append(t);

  import('./state.js').then(({ state }) => {
    state.notifications = [{ id: Date.now(), app, title, body, ts: Date.now() }, ...(state.notifications || [])].slice(0, 30);
    document.dispatchEvent(new CustomEvent('notif:changed'));
  });

  if (timeout) setTimeout(dismiss, timeout);
  return dismiss;
}
