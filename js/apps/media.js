/* ============================================================
   Music (real Web Audio) · Photos · Preview · Podcasts · TV ·
   Voice Memos (real mic) · Photo Booth (real camera)
   ============================================================ */

import { el, icon, iconURL, fmtDur, clamp, seeded, uid, fmtRelative } from '../util.js';
import * as fs from '../fs.js';
import * as wm from '../wm.js';
import { state, appStore, saveApps } from '../state.js';
import { openMenuAt } from '../menus.js';
import { notify, confirmDialog, promptDialog, saveDialog } from '../dialogs.js';

/* ============================================================
   Music — songs are synthesised live with the Web Audio API
   ============================================================ */
const SCALES = {
  minor:  [0, 2, 3, 5, 7, 8, 10],
  major:  [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  penta:  [0, 3, 5, 7, 10],
};
const LIBRARY = [
  { id: 's1', title: 'Marine Layer',     artist: 'Presidio',      album: 'Fog Lines',      dur: 46, root: 57, scale: 'minor',  bpm: 96,  wave: 'sine',     emoji: '🌫️', color: '#4a6fa5' },
  { id: 's2', title: 'Golden Hour',      artist: 'Bay Bridge',    album: 'Westbound',      dur: 52, root: 60, scale: 'major',  bpm: 112, wave: 'triangle', emoji: '🌅', color: '#e08a3c' },
  { id: 's3', title: 'Liquid Glass',     artist: 'Cupertino',     album: 'Golden Gate',    dur: 40, root: 62, scale: 'dorian', bpm: 128, wave: 'sawtooth', emoji: '🪟', color: '#0a84ff' },
  { id: 's4', title: 'Sausalito',        artist: 'Presidio',      album: 'Fog Lines',      dur: 44, root: 55, scale: 'penta',  bpm: 88,  wave: 'sine',     emoji: '⛵', color: '#3aa66f' },
  { id: 's5', title: 'Night Succulents', artist: 'Big Sur',       album: 'Coastline',      dur: 50, root: 53, scale: 'minor',  bpm: 104, wave: 'triangle', emoji: '🌵', color: '#8e5aa8' },
  { id: 's6', title: 'Ventura Graphic',  artist: 'Bay Bridge',    album: 'Westbound',      dur: 38, root: 64, scale: 'penta',  bpm: 120, wave: 'square',   emoji: '📐', color: '#c0466b' },
  { id: 's7', title: 'Radial Sky',       artist: 'Cupertino',     album: 'Golden Gate',    dur: 42, root: 59, scale: 'major',  bpm: 100, wave: 'sine',     emoji: '🌀', color: '#2f8fb5' },
  { id: 's8', title: 'Dome',             artist: 'Big Sur',       album: 'Coastline',      dur: 48, root: 50, scale: 'dorian', bpm: 92,  wave: 'triangle', emoji: '🏛️', color: '#a8763a' },
];

/* One shared audio engine, so playback survives window churn. */
const engine = {
  ctx: null, master: null, nodes: [], timer: null, analyser: null,
  song: null, startedAt: 0, offset: 0, playing: false, listeners: new Set(),
  shuffle: false, repeat: 'off',

  ensure() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = this.ctx.createGain();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 64;
    this.master.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);
    this.applyVolume();
  },
  applyVolume() { if (this.master) this.master.gain.value = state.muted ? 0 : state.volume * 0.5; },
  emit() { this.listeners.forEach(f => { try { f(); } catch (e) { console.error(e); } }); },

  play(song, from = 0) {
    this.ensure();
    this.ctx.resume();
    this.stopNodes();
    this.song = song;
    this.offset = from;
    this.startedAt = this.ctx.currentTime;
    this.playing = true;
    this.schedule(song, from);
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      if (!this.playing) return;
      if (this.position() >= song.dur) this.onEnd();
      else this.emit();
    }, 250);
    this.emit();
  },
  /* Build a whole track as scheduled oscillator events. */
  schedule(song, from) {
    const ctx = this.ctx, t0 = ctx.currentTime + 0.06;
    const beat = 60 / song.bpm;
    const scale = SCALES[song.scale];
    const rnd = seeded(song.id.charCodeAt(1) * 977);
    const steps = Math.ceil(song.dur / (beat / 2));

    for (let i = 0; i < steps; i++) {
      const t = i * (beat / 2);
      if (t < from) continue;
      const when = t0 + (t - from);
      if (when > ctx.currentTime + song.dur + 2) break;

      // bass on the beat
      if (i % 4 === 0) {
        const deg = scale[Math.floor(rnd() * scale.length)];
        this.note(song.root - 24 + deg, when, beat * 0.9, 0.32, 'sine');
      }
      // melody
      if (rnd() > 0.34) {
        const oct = rnd() > 0.78 ? 12 : 0;
        const deg = scale[Math.floor(rnd() * scale.length)];
        this.note(song.root + deg + oct, when, beat * (rnd() > 0.7 ? 0.9 : 0.42), 0.16, song.wave);
      }
      // pad chord every bar
      if (i % 8 === 0) {
        const base = scale[Math.floor(rnd() * scale.length)];
        [0, 2, 4].forEach(k => this.note(song.root - 12 + scale[(scale.indexOf(base) + k) % scale.length], when, beat * 3.6, 0.06, 'triangle'));
      }
      // hi-hat
      if (i % 2 === 1) this.noise(when, 0.03, 0.05);
    }
  },
  note(midi, when, dur, gain, wave) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = wave; osc.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(gain, when + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(when); osc.stop(when + dur + 0.05);
    this.nodes.push(osc);
  },
  noise(when, dur, gain) {
    const ctx = this.ctx;
    const buf = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const g = ctx.createGain(); g.gain.value = gain;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 6000;
    src.connect(hp); hp.connect(g); g.connect(this.master);
    src.start(when);
    this.nodes.push(src);
  },
  stopNodes() { this.nodes.forEach(n => { try { n.stop(); } catch {} }); this.nodes = []; },
  pause() { if (!this.playing) return; this.offset = this.position(); this.playing = false; this.stopNodes(); clearInterval(this.timer); this.emit(); },
  resume() { if (this.song) this.play(this.song, this.offset); },
  toggle() { this.playing ? this.pause() : this.resume(); },
  stop() { this.playing = false; this.stopNodes(); clearInterval(this.timer); this.song = null; this.offset = 0; this.emit(); },
  position() { return this.playing ? Math.min(this.song.dur, this.offset + (this.ctx.currentTime - this.startedAt)) : this.offset; },
  seek(t) { if (this.song) this.play(this.song, clamp(t, 0, this.song.dur - 0.5)); },
  onEnd() {
    const list = LIBRARY;
    if (this.repeat === 'one') return this.play(this.song, 0);
    let i = list.findIndex(s => s.id === this.song.id);
    i = this.shuffle ? Math.floor(Math.random() * list.length) : i + 1;
    if (i >= list.length) { if (this.repeat === 'all') i = 0; else return this.stop(); }
    this.play(list[i], 0);
  },
  next() { const i = LIBRARY.findIndex(s => s.id === this.song?.id); this.play(LIBRARY[(i + 1) % LIBRARY.length] || LIBRARY[0], 0); },
  prev() { if (this.position() > 3) return this.seek(0); const i = LIBRARY.findIndex(s => s.id === this.song?.id); this.play(LIBRARY[(i - 1 + LIBRARY.length) % LIBRARY.length] || LIBRARY[0], 0); },
};

export const musicApp = {
  id: 'music', name: 'Music', icon: 'Music',
  width: 940, height: 640, minWidth: 560, minHeight: 400,
  help: 'Every track is generated live with the Web Audio API — no audio files involved. Space toggles play.',
  menus: () => ({
    Controls: [
      { label: engine.playing ? 'Pause' : 'Play', key: '␣', action: () => engine.toggle() },
      { label: 'Next', key: '⌘→', action: () => engine.next() },
      { label: 'Previous', key: '⌘←', action: () => engine.prev() },
      '-',
      { label: 'Shuffle', checked: engine.shuffle, action: () => engine.shuffle = !engine.shuffle },
      { label: 'Repeat All', checked: engine.repeat === 'all', action: () => engine.repeat = engine.repeat === 'all' ? 'off' : 'all' },
      { label: 'Repeat One', checked: engine.repeat === 'one', action: () => engine.repeat = engine.repeat === 'one' ? 'off' : 'one' },
    ],
  }),
  render(win, body) { return buildMusic(win, body); },
};

function buildMusic(win, body) {
  const store = appStore('music', { playlists: [{ id: 'p1', name: 'Favourites', songs: ['s3','s1'] }] });
  let sectionId = 'library';

  const sidebar = el('div', { class: 'sidebar' });
  const main = el('div', { class: 'mu-main scroll' });
  const bar = el('div', { class: 'mu-bar' });
  body.append(sidebar, el('div', { style: { flex: 1, minWidth: 0, position: 'relative', display: 'flex' } }, main, bar));

  const SECTIONS = [
    { id: 'library', label: 'Songs', sym: 'music' },
    { id: 'albums',  label: 'Albums', sym: 'grid' },
    { id: 'artists', label: 'Artists', sym: 'person' },
    { id: 'recent',  label: 'Recently Added', sym: 'clock' },
  ];

  function drawSidebar() {
    sidebar.textContent = '';
    sidebar.append(el('div', { class: 'sb-head', text: 'Library' }));
    for (const s of SECTIONS) sidebar.append(wm.sidebarItem({ label: s.label, sym: s.sym, tint: '#ff2d55', on: sectionId === s.id, onClick: () => { sectionId = s.id; drawSidebar(); drawMain(); } }));
    sidebar.append(el('div', { class: 'sb-head', text: 'Playlists' }));
    for (const p of store.playlists) sidebar.append(wm.sidebarItem({ label: p.name, sym: 'list', tint: '#ff2d55', on: sectionId === p.id, count: p.songs.length, onClick: () => { sectionId = p.id; drawSidebar(); drawMain(); } }));
    sidebar.append(el('div', { style: { flex: 1 } }),
      el('button', { class: 'nt-newfolder', onclick: async () => {
        const n = await promptDialog({ title: 'New Playlist', value: 'New Playlist' });
        if (n) { store.playlists.push({ id: uid('p'), name: n, songs: [] }); saveApps(); drawSidebar(); }
      } }, icon('plus', 13), 'New Playlist'));
  }

  function songsFor() {
    const p = store.playlists.find(x => x.id === sectionId);
    if (p) return p.songs.map(id => LIBRARY.find(s => s.id === id)).filter(Boolean);
    if (sectionId === 'recent') return [...LIBRARY].reverse();
    return LIBRARY;
  }

  function drawMain() {
    main.textContent = '';
    const p = store.playlists.find(x => x.id === sectionId);
    const title = p?.name || SECTIONS.find(s => s.id === sectionId)?.label || 'Music';
    win.setTitle(title);

    if (sectionId === 'albums' || sectionId === 'artists') {
      const key = sectionId === 'albums' ? 'album' : 'artist';
      const groups = [...new Set(LIBRARY.map(s => s[key]))];
      main.append(el('h1', { style: { fontSize: '25px', margin: '0 0 18px' }, text: title }));
      const grid = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: '20px' } });
      for (const g of groups) {
        const songs = LIBRARY.filter(s => s[key] === g);
        grid.append(el('button', { style: { display: 'grid', gap: '8px', textAlign: 'left' }, onclick: () => engine.play(songs[0], 0) },
          el('div', { class: 'mu-art', style: { width: '100%', height: 'auto', aspectRatio: '1', background: `linear-gradient(145deg, ${songs[0].color}, #111)`, fontSize: '46px' }, text: songs[0].emoji }),
          el('div', { style: { fontSize: '13px', fontWeight: '600' }, text: g }),
          el('div', { style: { fontSize: '11.5px', color: 'var(--text-2)' }, text: `${songs.length} song${songs.length > 1 ? 's' : ''}` })));
      }
      main.append(grid); return;
    }

    const songs = songsFor();
    const first = songs[0] || LIBRARY[0];
    main.append(el('div', { class: 'mu-hero' },
      el('div', { class: 'mu-art', style: { background: `linear-gradient(145deg, ${first.color}, #111)` }, text: first.emoji }),
      el('div', {},
        el('h1', { text: title }),
        el('p', { text: `${songs.length} songs · ${fmtDur(songs.reduce((s, x) => s + x.dur, 0))}` }),
        el('div', { style: { display: 'flex', gap: '9px', marginTop: '13px' } },
          el('button', { class: 'btn wide primary', onclick: () => engine.play(songs[0], 0) }, icon('play', 13), ' Play'),
          el('button', { class: 'btn wide', onclick: () => { engine.shuffle = true; engine.play(songs[Math.floor(Math.random() * songs.length)], 0); } }, icon('shuffle', 13), ' Shuffle')))));

    for (const [i, s] of songs.entries()) {
      const row = el('div', { class: 'mu-track' + (engine.song?.id === s.id ? ' on' : ''), ondblclick: () => engine.play(s, 0), onclick: () => engine.song?.id === s.id ? engine.toggle() : engine.play(s, 0) },
        el('div', { class: 'mu-num', text: engine.song?.id === s.id && engine.playing ? '♪' : String(i + 1) }),
        el('div', { class: 'mu-tname', text: s.title }),
        el('div', { class: 'mu-tart', text: s.artist }),
        el('div', { class: 'mu-tdur', text: fmtDur(s.dur) }));
      row.addEventListener('contextmenu', e => { e.preventDefault(); openMenuAt([
        { label: 'Play', action: () => engine.play(s, 0) },
        { label: 'Add to Playlist', submenu: store.playlists.map(p => ({ label: p.name, action: () => { if (!p.songs.includes(s.id)) { p.songs.push(s.id); saveApps(); drawSidebar(); } } })) },
        p ? { label: 'Remove from Playlist', action: () => { p.songs = p.songs.filter(x => x !== s.id); saveApps(); drawMain(); drawSidebar(); } } : null,
      ].filter(Boolean), e.clientX, e.clientY); });
      main.append(row);
    }
  }

  /* now-playing bar */
  const seekFill = el('i');
  const seekBar = el('div', { class: 'mu-seekbar' }, seekFill);
  const tCur = el('span', { text: '0:00' }), tTot = el('span', { text: '0:00' });
  const playB = el('button', { class: 'mu-play', onclick: () => engine.toggle() }, icon('play', 15));
  const artB = el('div', { class: 'mu-nowart' });
  const nowT = el('div', { style: { fontSize: '12.5px', fontWeight: '600' }, text: 'Not Playing' });
  const nowA = el('div', { style: { fontSize: '11px', color: 'var(--text-2)' } });
  const viz = el('div', { class: 'mu-viz' }, ...Array.from({ length: 14 }, () => el('i')));

  bar.append(
    el('div', { class: 'mu-ctrls' },
      el('button', { onclick: () => engine.prev(), title: 'Previous' }, icon('prev', 15)),
      playB,
      el('button', { onclick: () => engine.next(), title: 'Next' }, icon('next', 15))),
    el('div', { class: 'mu-now' },
      el('div', { class: 'mu-nowtop' }, artB, el('div', { style: { minWidth: 0 } }, nowT, nowA)),
      el('div', { class: 'mu-seek' }, tCur, seekBar, tTot)),
    viz,
    el('button', { class: 'tb-btn', title: 'Shuffle', onclick: e => { engine.shuffle = !engine.shuffle; e.currentTarget.classList.toggle('on', engine.shuffle); } }, icon('shuffle', 15)),
    el('button', { class: 'tb-btn', title: 'Repeat', onclick: e => { engine.repeat = engine.repeat === 'off' ? 'all' : engine.repeat === 'all' ? 'one' : 'off'; e.currentTarget.classList.toggle('on', engine.repeat !== 'off'); } }, icon('repeat', 15)),
  );

  seekBar.addEventListener('pointerdown', e => {
    if (!engine.song) return;
    const set = ev => { const r = seekBar.getBoundingClientRect(); engine.seek(((ev.clientX - r.left) / r.width) * engine.song.dur); };
    set(e);
    const mv = ev => set(ev), up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  });

  function sync() {
    const s = engine.song;
    playB.textContent = '';
    playB.append(icon(engine.playing ? 'pause' : 'play', 15));
    if (!s) { nowT.textContent = 'Not Playing'; nowA.textContent = ''; artB.textContent = ''; seekFill.style.width = '0'; tCur.textContent = tTot.textContent = '0:00'; return; }
    nowT.textContent = s.title; nowA.textContent = `${s.artist} — ${s.album}`;
    artB.textContent = s.emoji; artB.style.background = `linear-gradient(145deg, ${s.color}, #111)`;
    const p = engine.position();
    seekFill.style.width = `${(p / s.dur) * 100}%`;
    tCur.textContent = fmtDur(p); tTot.textContent = fmtDur(s.dur);
    win.els.tbLeft.dataset.playing = '1';
  }

  let rafId;
  function drawViz() {
    rafId = requestAnimationFrame(drawViz);
    if (win.closed) return cancelAnimationFrame(rafId);
    const bars = viz.children;
    if (!engine.analyser || !engine.playing) { for (const b of bars) b.style.height = '10%'; return; }
    const data = new Uint8Array(engine.analyser.frequencyBinCount);
    engine.analyser.getByteFrequencyData(data);
    for (let i = 0; i < bars.length; i++) bars[i].style.height = `${clamp((data[i + 1] / 255) * 110, 8, 100)}%`;
  }
  drawViz();

  const off = (() => { engine.listeners.add(sync); return () => engine.listeners.delete(sync); })();
  win.def.onClose = () => { off(); cancelAnimationFrame(rafId); return true; };

  win.node.addEventListener('keydown', e => {
    if (e.target.matches('input,[contenteditable]')) return;
    if (e.key === ' ') { e.preventDefault(); e.stopPropagation(); engine.toggle(); }
    if (e.key === 'ArrowRight' && e.metaKey) { e.preventDefault(); engine.next(); }
    if (e.key === 'ArrowLeft' && e.metaKey) { e.preventDefault(); engine.prev(); }
  });
  win.node.tabIndex = 0;

  drawSidebar(); drawMain(); sync();
  const iv = setInterval(() => { if (win.closed) return clearInterval(iv); sync(); }, 400);
  return { play: s => engine.play(s, 0), engine };
}

/* keep the engine volume tied to system volume */
import { watch } from '../state.js';
watch('volume', () => engine.applyVolume());
watch('muted', () => engine.applyVolume());

/* ============================================================
   Photos
   ============================================================ */
function photoGrad(i) {
  const r = seeded(i * 7919);
  const h = Math.floor(r() * 360), h2 = (h + 40 + Math.floor(r() * 80)) % 360;
  return `linear-gradient(${Math.floor(r() * 360)}deg, hsl(${h} ${55 + r() * 30}% ${45 + r() * 25}%), hsl(${h2} ${50 + r() * 30}% ${30 + r() * 30}%))`;
}
const PHOTO_COUNT = 48;

export const photosApp = {
  id: 'photos', name: 'Photos', icon: 'Photos',
  width: 980, height: 660, minWidth: 520,
  menus: win => ({ View: [
    { label: 'Zoom In', key: '⌘+', action: () => win?.api?.zoom(1) },
    { label: 'Zoom Out', key: '⌘-', action: () => win?.api?.zoom(-1) },
  ] }),
  render(win, body) { return buildPhotos(win, body); },
};

function buildPhotos(win, body) {
  const store = appStore('photos', { favorites: [], albums: [{ id: 'a1', name: 'Coastline', photos: [2,5,8,11,14] }] });
  let album = 'library', size = 148, sel = null;

  const sidebar = el('div', { class: 'sidebar' });
  const main = el('div', { class: 'content scroll', style: { position: 'relative' } });
  body.append(sidebar, main);

  const photos = () => {
    if (album === 'favorites') return store.favorites;
    const a = store.albums.find(x => x.id === album);
    if (a) return a.photos;
    return Array.from({ length: PHOTO_COUNT }, (_, i) => i);
  };

  function drawSidebar() {
    sidebar.textContent = '';
    sidebar.append(el('div', { class: 'sb-head', text: 'Library' }));
    sidebar.append(wm.sidebarItem({ label: 'Recents', sym: 'photo', tint: '#0a84ff', on: album === 'library', count: PHOTO_COUNT, onClick: () => { album = 'library'; drawSidebar(); draw(); } }));
    sidebar.append(wm.sidebarItem({ label: 'Favourites', sym: 'heart', tint: '#ff375f', on: album === 'favorites', count: store.favorites.length, onClick: () => { album = 'favorites'; drawSidebar(); draw(); } }));
    sidebar.append(el('div', { class: 'sb-head', text: 'Albums' }));
    for (const a of store.albums) sidebar.append(wm.sidebarItem({ label: a.name, sym: 'folder', tint: '#0a84ff', on: album === a.id, count: a.photos.length, onClick: () => { album = a.id; drawSidebar(); draw(); } }));
  }

  function draw() {
    main.textContent = '';
    main.style.setProperty('--ph-size', `${size}px`);
    const list = photos();
    win.setTitle(album === 'library' ? 'Photos' : album === 'favorites' ? 'Favourites' : store.albums.find(a => a.id === album)?.name || 'Photos');
    if (!list.length) return main.append(wm.emptyState('photo', 'No Photos', 'Favourite a photo to see it here.'));

    let day = -1;
    const grid = el('div', { class: 'ph-grid' });
    list.forEach((i, idx) => {
      const d = Math.floor(idx / 12);
      if (d !== day) { day = d; main.append(el('div', { class: 'ph-day', text: ['Today','Yesterday','Last Week','Earlier'][d] || 'Earlier' })); main.append(grid.cloneNode()); }
      const cell = el('div', { class: 'ph-cell', style: { background: photoGrad(i) }, onclick: () => open(i) });
      cell.addEventListener('contextmenu', e => { e.preventDefault(); openMenuAt([
        { label: store.favorites.includes(i) ? 'Remove from Favourites' : 'Favourite', action: () => { store.favorites = store.favorites.includes(i) ? store.favorites.filter(x => x !== i) : [...store.favorites, i]; saveApps(); drawSidebar(); draw(); } },
        { label: 'Add to Album', submenu: store.albums.map(a => ({ label: a.name, action: () => { if (!a.photos.includes(i)) { a.photos.push(i); saveApps(); drawSidebar(); } } })) },
        '-',
        { label: 'Export…', action: async () => { const r = await saveDialog({ name: `photo-${i}.jpg`, dir: fs.HOME + '/Pictures' }); if (r) { fs.createFile(r.dir, r.name, '', 'image'); document.dispatchEvent(new CustomEvent('fs:changed')); notify({ app: 'Photos', title: 'Exported', body: r.name }); } } },
      ], e.clientX, e.clientY); });
      (main.lastChild.classList?.contains('ph-grid') ? main.lastChild : grid).append(cell);
    });
    if (!main.querySelector('.ph-grid')) main.append(grid);
  }

  function open(i) {
    const list = photos();
    let idx = list.indexOf(i);
    const big = el('div', { class: 'ph-big', style: { background: photoGrad(list[idx]) } });
    const counter = el('span', { style: { color: '#fff', fontSize: '12px' } });
    const favB = el('button', { class: 'tb-btn', title: 'Favourite', style: { color: '#fff' } }, icon('heart', 17));
    const light = el('div', { class: 'ph-light' },
      el('div', { class: 'ph-stage' }, big),
      el('div', { class: 'ph-lbar' },
        el('button', { class: 'tb-btn', style: { color: '#fff' }, onclick: () => nav(-1) }, icon('chevL', 17)),
        counter,
        el('button', { class: 'tb-btn', style: { color: '#fff' }, onclick: () => nav(1) }, icon('chevR', 17)),
        favB,
        el('button', { class: 'tb-btn', style: { color: '#fff' }, onclick: close }, icon('x', 17))));
    const nav = d => { idx = (idx + d + list.length) % list.length; big.style.background = photoGrad(list[idx]); update(); };
    const update = () => { counter.textContent = `${idx + 1} of ${list.length}`; favB.classList.toggle('on', store.favorites.includes(list[idx])); };
    favB.onclick = () => { const p = list[idx]; store.favorites = store.favorites.includes(p) ? store.favorites.filter(x => x !== p) : [...store.favorites, p]; saveApps(); update(); drawSidebar(); };
    const key = e => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') nav(1); if (e.key === 'ArrowLeft') nav(-1); };
    function close() { light.remove(); win.node.removeEventListener('keydown', key); draw(); }
    win.node.addEventListener('keydown', key);
    update();
    main.append(light);
  }

  const api = { zoom(d) { size = clamp(size + d * 36, 76, 300); draw(); } };
  win.api = api;
  win.els.tbRight.append(
    wm.tbButton('minus', 'Zoom Out', () => api.zoom(-1)),
    wm.tbButton('plus', 'Zoom In', () => api.zoom(1)));
  drawSidebar(); draw();
  return api;
}

/* ============================================================
   Preview
   ============================================================ */
export const previewApp = {
  id: 'preview', name: 'Preview', icon: 'Preview',
  width: 720, height: 620, singleton: false,
  render(win, body, args) { return buildPreview(win, body, args); },
  onArgs(win, args) { if (args?.path) win.api?.load(args.path); },
};

function buildPreview(win, body, args = {}) {
  const root = el('div', { class: 'pv-root' });
  body.append(root);
  let zoom = 1, path = null;

  const api = {
    load(p) {
      path = p;
      const n = fs.get(p);
      root.textContent = '';
      if (!n) { root.append(wm.emptyState('info', 'File not found', p)); return; }
      win.setTitle(n.name);
      if (n.kind === 'image') {
        let h = 0; for (const c of n.name) h = (h * 31 + c.charCodeAt(0)) % 360;
        root.append(el('div', { class: 'pv-img', style: { width: `${420 * zoom}px`, height: `${300 * zoom}px`, background: `linear-gradient(150deg, hsl(${h} 70% 58%), hsl(${(h + 60) % 360} 66% 40%))` } }));
      } else {
        root.append(el('div', { class: 'pv-doc', text: n.content || '(empty file)' }));
      }
    },
    zoom(d) { zoom = clamp(zoom + d * 0.25, 0.3, 4); if (path) api.load(path); },
  };
  win.api = api;
  win.els.tbRight.append(
    wm.tbButton('minus', 'Zoom Out', () => api.zoom(-1)),
    wm.tbButton('plus', 'Zoom In', () => api.zoom(1)),
    wm.tbButton('share', 'Share', () => notify({ app: 'Preview', title: 'Share', body: path ? fs.basename(path) : 'Nothing open' })));
  if (args.path) api.load(args.path);
  else root.append(wm.emptyState('doc', 'No File Open', 'Open something from Finder.'));
  return api;
}

/* ============================================================
   Podcasts / TV — media browsers over the same generated art
   ============================================================ */
function mediaBrowser({ id, name, icon: ic, kind, items }) {
  return {
    id, name, icon: ic, width: 900, height: 620, minWidth: 520,
    render(win, body) {
      const sidebar = el('div', { class: 'sidebar' });
      const main = el('div', { class: 'mu-main scroll' });
      body.append(sidebar, main);
      let section = items[0].section;
      const sections = [...new Set(items.map(i => i.section))];
      const draw = () => {
        sidebar.textContent = '';
        sidebar.append(el('div', { class: 'sb-head', text: name }));
        for (const s of sections) sidebar.append(wm.sidebarItem({ label: s, sym: kind === 'tv' ? 'play' : 'mic', tint: kind === 'tv' ? '#bf5af2' : '#bf5af2', on: section === s, onClick: () => { section = s; draw(); } }));
        main.textContent = '';
        main.append(el('h1', { style: { fontSize: '25px', margin: '0 0 18px' }, text: section }));
        const grid = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(168px,1fr))', gap: '20px' } });
        for (const it of items.filter(i => i.section === section)) {
          grid.append(el('button', { style: { display: 'grid', gap: '8px', textAlign: 'left' },
            onclick: () => notify({ app: name, title: it.title, body: kind === 'tv' ? 'Playback would start here.' : `Episode ${it.sub}` }) },
            el('div', { style: { width: '100%', aspectRatio: kind === 'tv' ? '16/9' : '1', borderRadius: '9px', background: it.grad, display: 'grid', placeContent: 'center', fontSize: '38px', boxShadow: '0 5px 18px rgba(0,0,0,.28)' }, text: it.emoji }),
            el('div', { style: { fontSize: '13px', fontWeight: '600' }, text: it.title }),
            el('div', { style: { fontSize: '11.5px', color: 'var(--text-2)' }, text: it.sub })));
        }
        main.append(grid);
        win.setTitle(name);
      };
      draw();
      return {};
    },
  };
}

export const podcastsApp = mediaBrowser({
  id: 'podcasts', name: 'Podcasts', icon: 'Podcasts', kind: 'pod',
  items: [
    { section: 'Listen Now', title: 'The Talk Show', sub: 'Ep. 412 — Golden Gate', emoji: '🎙️', grad: 'linear-gradient(145deg,#7b3fa0,#2a1140)' },
    { section: 'Listen Now', title: 'ATP', sub: 'Ep. 601 — Liquid Glass', emoji: '🎧', grad: 'linear-gradient(145deg,#0a84ff,#062c58)' },
    { section: 'Listen Now', title: 'Upgrade', sub: 'Ep. 540 — WWDC26', emoji: '📡', grad: 'linear-gradient(145deg,#ff9f0a,#5a3200)' },
    { section: 'Library', title: 'Hard Fork', sub: '2 unplayed', emoji: '🍴', grad: 'linear-gradient(145deg,#32d74b,#0d3d17)' },
    { section: 'Library', title: 'Design Details', sub: '5 unplayed', emoji: '✏️', grad: 'linear-gradient(145deg,#ff375f,#4a0d1c)' },
    { section: 'Browse', title: 'Top Charts', sub: 'Technology', emoji: '📈', grad: 'linear-gradient(145deg,#5ac8fa,#0d3a4a)' },
  ],
});

export const tvApp = mediaBrowser({
  id: 'tv', name: 'TV', icon: 'TV', kind: 'tv',
  items: [
    { section: 'Home', title: 'Fog Lines', sub: 'Season 2 — New Episode', emoji: '🌫️', grad: 'linear-gradient(145deg,#4a6fa5,#0d1c33)' },
    { section: 'Home', title: 'Westbound', sub: 'Limited Series', emoji: '🌅', grad: 'linear-gradient(145deg,#e08a3c,#4a2400)' },
    { section: 'Home', title: 'The Presidio', sub: 'Documentary', emoji: '🌉', grad: 'linear-gradient(145deg,#c0392b,#3d1009)' },
    { section: 'Library', title: 'Coastline', sub: 'Purchased', emoji: '🌊', grad: 'linear-gradient(145deg,#2f8fb5,#0a2c3a)' },
    { section: 'Library', title: 'Golden Gate', sub: 'Rented — 29 days left', emoji: '🎬', grad: 'linear-gradient(145deg,#8e5aa8,#2c1236)' },
    { section: 'Store', title: 'New Releases', sub: 'Browse all', emoji: '🍿', grad: 'linear-gradient(145deg,#ffd60a,#5a4a00)' },
  ],
});

/* ============================================================
   Voice Memos — real microphone recording
   ============================================================ */
export const voiceMemosApp = {
  id: 'voicememos', name: 'Voice Memos', icon: 'VoiceMemos',
  width: 720, height: 520, minWidth: 460,
  render(win, body) {
    const recs = [];
    let rec = null, chunks = [], startTs = 0, timerId = null;
    const list = el('div', { class: 'sidebar', style: { width: '270px' } });
    const main = el('div', { class: 'ck-root' });
    body.append(list, main);

    const timeEl = el('div', { class: 'ck-face', text: '00:00.0' });
    const btn = el('button', { style: { width: '62px', height: '62px', borderRadius: '50%', background: '#ff453a', boxShadow: '0 0 0 4px var(--surface), 0 0 0 5.5px var(--text-3)' } });
    const hint = el('div', { class: 'ck-sub', text: 'Tap to record' });
    main.append(timeEl, btn, hint);

    const drawList = () => {
      list.textContent = '';
      list.append(el('div', { class: 'sb-head', text: 'All Recordings' }));
      if (!recs.length) list.append(el('div', { class: 'nt-empty', text: 'No Recordings' }));
      recs.forEach((r, i) => {
        const item = el('div', { class: 'nt-row' },
          el('div', { class: 'nt-title', text: r.name }),
          el('div', { class: 'nt-sub' }, el('span', { text: fmtRelative(r.ts) }), el('span', { text: fmtDur(r.dur) })));
        const audio = el('audio', { src: r.url, controls: true, style: { width: '100%', marginTop: '6px', height: '30px' } });
        item.append(audio);
        item.addEventListener('contextmenu', e => { e.preventDefault(); openMenuAt([
          { label: 'Rename…', action: async () => { const n = await promptDialog({ title: 'Rename', value: r.name }); if (n) { r.name = n; drawList(); } } },
          { label: 'Delete', action: () => { recs.splice(i, 1); drawList(); } },
        ], e.clientX, e.clientY); });
        list.append(item);
      });
    };

    btn.onclick = async () => {
      if (rec) {
        rec.stop(); clearInterval(timerId);
        btn.style.borderRadius = '50%'; btn.style.width = btn.style.height = '62px';
        hint.textContent = 'Tap to record';
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        rec = new MediaRecorder(stream);
        chunks = [];
        rec.ondataavailable = e => chunks.push(e.data);
        rec.onstop = () => {
          const blob = new Blob(chunks, { type: 'audio/webm' });
          recs.unshift({ name: `New Recording ${recs.length + 1}`, url: URL.createObjectURL(blob), ts: Date.now(), dur: (Date.now() - startTs) / 1000 });
          stream.getTracks().forEach(t => t.stop());
          rec = null; timeEl.textContent = '00:00.0'; drawList();
        };
        rec.start(); startTs = Date.now();
        btn.style.borderRadius = '9px'; btn.style.width = btn.style.height = '32px';
        hint.textContent = 'Recording — tap to stop';
        timerId = setInterval(() => {
          const s = (Date.now() - startTs) / 1000;
          timeEl.textContent = `${String(Math.floor(s / 60)).padStart(2,'0')}:${String(Math.floor(s % 60)).padStart(2,'0')}.${Math.floor((s % 1) * 10)}`;
        }, 100);
      } catch (e) {
        hint.textContent = 'Microphone unavailable: ' + e.message;
      }
    };
    win.def.onClose = () => { rec?.stop(); clearInterval(timerId); return true; };
    drawList();
    return {};
  },
};

/* ============================================================
   Photo Booth — real camera + CSS filters
   ============================================================ */
export const photoBoothApp = {
  id: 'photobooth', name: 'Photo Booth', icon: 'Photo Booth',
  width: 680, height: 560,
  render(win, body) {
    let stream = null;
    const FILTERS = [['None','none'],['Sepia','sepia(1)'],['Mono','grayscale(1)'],['X-Ray','invert(1)'],['Thermal','hue-rotate(180deg) saturate(3)'],['Comic','contrast(2.4) saturate(2)'],['Glow','brightness(1.3) blur(1px) saturate(1.6)'],['Pop','saturate(3) contrast(1.4)']];
    const video = el('video', { autoplay: true, muted: true, playsinline: true, style: { width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' } });
    const stage = el('div', { style: { flex: 1, background: '#000', position: 'relative', overflow: 'hidden' } }, video);
    const strip = el('div', { style: { height: '90px', flex: 'none', display: 'flex', gap: '8px', padding: '10px', overflowX: 'auto', background: 'var(--sidebar)' } });
    const bar = el('div', { style: { flex: 'none', display: 'flex', gap: '8px', padding: '10px', justifyContent: 'center', flexWrap: 'wrap' } });
    body.classList.add('col');
    body.append(stage, bar, strip);

    for (const [name, f] of FILTERS) {
      bar.append(el('button', { class: 'btn', text: name, onclick: e => { video.style.filter = f; bar.querySelectorAll('.btn').forEach(b => b.classList.remove('primary')); e.currentTarget.classList.add('primary'); } }));
    }
    bar.append(el('button', { class: 'btn primary', style: { marginLeft: '12px' }, text: '📸 Snap', onclick: snap }));

    function snap() {
      if (!stream) return;
      const c = el('canvas'); c.width = video.videoWidth || 640; c.height = video.videoHeight || 480;
      const g = c.getContext('2d');
      g.filter = video.style.filter || 'none';
      g.translate(c.width, 0); g.scale(-1, 1);
      g.drawImage(video, 0, 0, c.width, c.height);
      const url = c.toDataURL('image/png');
      const thumb = el('img', { src: url, style: { height: '70px', borderRadius: '6px', cursor: 'default', flex: 'none' } });
      thumb.addEventListener('contextmenu', e => { e.preventDefault(); openMenuAt([
        { label: 'Save to Pictures', action: () => { fs.createFile(fs.HOME + '/Pictures', `Photo ${new Date().toLocaleTimeString()}.png`, url, 'image'); document.dispatchEvent(new CustomEvent('fs:changed')); notify({ app: 'Photo Booth', title: 'Saved to Pictures' }); } },
        { label: 'Delete', action: () => thumb.remove() },
      ], e.clientX, e.clientY); });
      strip.append(thumb);
      stage.style.background = '#fff';
      setTimeout(() => stage.style.background = '#000', 90);
    }

    (async () => {
      try { stream = await navigator.mediaDevices.getUserMedia({ video: true }); video.srcObject = stream; }
      catch (e) { stage.append(el('div', { class: 'empty', style: { position: 'absolute', inset: '0', color: '#fff' } }, icon('info', 46), el('div', { class: 'e-t', text: 'Camera unavailable' }), el('div', { class: 'e-s', text: e.message }))); }
    })();
    win.def.onClose = () => { stream?.getTracks().forEach(t => t.stop()); return true; };
    return {};
  },
};
