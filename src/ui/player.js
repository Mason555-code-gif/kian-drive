// The two audio visualisers: the menu track in the corner of the main menu, and the car radio along the bottom of the screen.
import { h, svg, clear } from './dom.js';
import { SONGS } from '../game/music.js';
import { clamp } from '../math.js';

const ic = (d, line) => svg('0 0 24 24', d, line ? 'line' : '');
const P = { play: 'M7 4.500v15l12.500-7.500z', pause: 'M6.500 4.500h4v15h-4zM13.500 4.500h4v15h-4z', next: 'M5 5v14l9.500-7zM16 5h3v14h-3z', prev: 'M19 5v14l-9.500-7zM5 5h3v14H5z' };
const POWER = ['M12 3.500v8', 'M7.300 6.600a7.500 7.500 0 1 0 9.400 0'], SOUND = ['M4 9.800v4.400h4l6 4.300v-13l-6 4.300z', 'M17.500 9a4.500 4.500 0 0 1 0 6'], MUTED = ['M4 9.800v4.400h4l6 4.300v-13l-6 4.300z', 'M17.500 9.500l5 5', 'M22.500 9.500l-5 5'];

// Bars that rise with the music, a cap that falls slowly after each peak, and a faint reflection. When the music stops they settle into a slow ripple.
export class Bars {
  constructor(n, o = {}) { this.n = n; this.v = new Float32Array(n); this.s = new Float32Array(n); this.p = new Float32Array(n); this.o = o; this.t = 0; this.beat = 0; this.c = h('canvas', { 'aria-hidden': 'true' }); }
  draw(dt, music, deck) {
    const c = this.c, d = Math.min(2, devicePixelRatio || 1), W = Math.round(c.clientWidth * d), H = Math.round(c.clientHeight * d); if (!W || !H) return; if (c.width !== W || c.height !== H) { c.width = W; c.height = H; this.g = null; }
    const live = music.bars(deck, this.v), n = this.n, x = c.getContext('2d'), base = Math.round(H * (this.o.mirror ? 0.72 : 1)), sl = W / n, bw = Math.max(2 * d, sl * 0.62); this.t += dt; x.clearRect(0, 0, W, H);
    if (!this.g) { const g = (this.g = x.createLinearGradient(0, 0, W, 0)); g.addColorStop(0, '#12b886'); g.addColorStop(0.45, '#e9fff6'); g.addColorStop(0.72, '#ffd9b8'); g.addColorStop(1, '#ff7a2e'); }
    let low = 0; for (let i = 0; i < n; i++) { const idle = 0.05 + 0.035 * Math.sin(this.t * 2.2 - i * 0.34), T = live ? Math.max(this.v[i], 0.035) : idle, q = this.s[i]; this.s[i] = q + (T - q) * (1 - Math.exp(-dt * (T > q ? 34 : 11))); if (this.s[i] > this.p[i]) this.p[i] = this.s[i]; else this.p[i] = Math.max(this.s[i], this.p[i] - dt * 0.55); if (i < n * 0.16) low += this.s[i]; } low /= Math.ceil(n * 0.16); this.beat += (low - this.beat) * (1 - Math.exp(-dt * 16));
    x.fillStyle = this.g; const r = bw / 2, bar = (X, y, hh) => { x.beginPath(); x.roundRect(X, y, bw, hh, Math.min(r, hh / 2)); x.fill(); };
    for (let i = 0; i < n; i++) { const X = i * sl + (sl - bw) / 2, hh = Math.max(2 * d, this.s[i] * (base - 5 * d)); x.globalAlpha = live ? 1 : 0.55; bar(X, base - hh, hh); if (live && this.p[i] > this.s[i] + 0.03) { x.globalAlpha = 0.75; x.fillRect(X, base - this.p[i] * (base - 5 * d) - 3 * d, bw, 1.6 * d); } if (this.o.mirror) { x.globalAlpha = 0.2; bar(X, base + 3 * d, Math.max(1, Math.min(H - base - 3 * d, hh * 0.36))); } } x.globalAlpha = 1;
  }
}

// Corner of the main menu
export class MenuTrack {
  constructor(music, set, save) { this.m = music; this.b = new Bars(44, { mirror: true }); const S = SONGS.tokyo; this.btn = h('button.quiet', { onclick: () => { set.music = set.music > 0 ? 0 : 0.7; save(); music.volumes(); this.sync(); } }); this.note = h('span'); this.disc = h('i.disc', { 'aria-hidden': 'true' }); this.el = h('section.nowplay', { 'aria-label': `Menu music: ${S.name}` }, h('div.nt', {}, this.disc, h('b', {}, [...S.name].map((q, i) => h('span', { 'aria-hidden': 'true', style: { animationDelay: `${0.5 + i * 0.03}s` } }, q === ' ' ? '\u00a0' : q))), this.btn), this.b.c, this.note); this.set = set; music.on(() => this.sync()); this.sync(); }
  sync() { const off = !(this.set.music > 0), idle = !this.m.home.playing; clear(this.btn).append(ic(off ? MUTED : SOUND, true)); this.btn.setAttribute('aria-label', off ? 'Turn menu music on' : 'Turn menu music off'); this.btn.title = off ? 'Turn music on' : 'Turn music off'; this.note.textContent = this.m.home.failed ? 'This song could not be loaded' : idle && this.m.where === 'home' ? 'Tap anywhere to start the music' : ''; this.el.classList.toggle('idle', idle); }
  draw(dt) { this.b.draw(dt, this.m, this.m.home); this.disc.style.setProperty('--b', (1 + this.b.beat * 0.35).toFixed(3)); }
}

// Rotary volume control: drag round or up and down, scroll, or use the arrow keys.
function knob(get, put, label = 'Radio volume') {
  const cap = h('i'), ticks = h('canvas', { 'aria-hidden': 'true' }), num = h('span.num'), el = h('div.knob.live', { role: 'slider', tabIndex: 0, 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100 }, ticks, cap, num); let id = null, px = 0, py = 0;
  const draw = () => { const v = get(); cap.style.transform = `rotate(${-135 + v * 270}deg)`; el.setAttribute('aria-valuenow', Math.round(v * 100)); num.textContent = Math.round(v * 100); const d = Math.min(2, devicePixelRatio || 1), S = Math.round((ticks.clientWidth || 62) * d); ticks.width = ticks.height = S; const x = ticks.getContext('2d'); x.translate(S / 2, S / 2); x.lineCap = 'round'; x.lineWidth = 2.2 * d; for (let i = 0; i <= 20; i++) { const a = ((-225 + i * 13.5) * Math.PI) / 180, on = i / 20 <= v + 0.001 && v > 0; x.strokeStyle = on ? (i > 16 ? '#ff7a2e' : '#19d39c') : 'rgba(255,255,255,.2)'; x.beginPath(); x.moveTo(Math.cos(a) * S * 0.42, Math.sin(a) * S * 0.42); x.lineTo(Math.cos(a) * S * 0.485, Math.sin(a) * S * 0.485); x.stroke(); } };
  const to = (v) => { put(clamp(Math.round(v * 100) / 100, 0, 1)); draw(); }; el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); id = e.pointerId; try { el.setPointerCapture(id); } catch { /* pointer gone */ } px = e.clientX; py = e.clientY; el.focus({ preventScroll: true }); });
  el.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; const b = el.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2, dx = e.clientX - px, dy = e.clientY - py, rx = px - cx, ry = py - cy, r = Math.hypot(rx, ry); px = e.clientX; py = e.clientY; const turn = r > 9 && r < 60 ? (rx * dy - ry * dx) / r / r / 4.71 : (dx - dy) / 150; to(get.raw = clamp((get.raw ?? get()) + turn, 0, 1)); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, () => { id = null; get.raw = undefined; });
  el.addEventListener('wheel', (e) => { e.preventDefault(); to(get() - Math.sign(e.deltaY) * 0.05); }, { passive: false }); el.addEventListener('keydown', (e) => { const k = { ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05 }[e.code]; if (!k) return; e.preventDefault(); e.stopPropagation(); to(get() + k); }); el.draw = draw; return el;
}

// The Cars window's own song, in the middle of its top edge. Pause and volume are kept for next time.
export class GarageTrack {
  constructor(music, set, save) {
    this.m = music; this.set = set; this.b = new Bars(36); const S = SONGS.select; this.pp = h('button.pp', { onclick: (e) => { music.garage(); save(); if (e.detail) e.currentTarget.blur(); } }); this.knob = knob(() => set.garage, (v) => { set.garage = v; music.volumes(); save(); }, 'Garage music volume'); this.note = h('span', {}, S.by);
    this.el = h('section.gtrack', { 'aria-label': `Garage music: ${S.name}`, hidden: true }, this.pp, h('div.gt', {}, h('b', {}, S.name), this.note), this.b.c, this.knob); music.on(() => this.sync());
  }
  show(on) { this.el.hidden = !on; if (on) { this.on = undefined; this.sync(); this.knob.draw(); } }
  sync() { const on = this.set.garageOn, F = this.m.cars.failed; if (on !== this.on) { this.on = on; clear(this.pp).append(ic(on ? P.pause : P.play)); const t = on ? 'Pause the music' : 'Play the music'; this.pp.setAttribute('aria-label', t); this.pp.title = t; this.el.classList.toggle('paused', !on); } if (F !== this.bad) { this.bad = F; this.note.textContent = F ? 'Could not be loaded' : SONGS.select.by; } }
  draw(dt) { if (!this.el.hidden) this.b.draw(dt, this.m, this.m.cars); }
}

export class Radio {
  constructor(music, set, save) {
    this.m = music; this.b = new Bars(48); const B = (c, l, d, f) => h('button.' + c, { ariaLabel: l, title: l, onclick: (e) => { f(); if (e.detail) e.currentTarget.blur(); } }, d); this.name = h('b'); this.by = h('span'); this.pp = B('pp', 'Pause', ic(P.pause), () => music.toggle()); this.bar = h('i'); this.knob = knob(() => set.radio, (v) => { set.radio = v; music.volumes(); save(); });
    this.el = h('section.radio', { 'aria-label': 'Car radio', hidden: true }, h('div.tr', {}, B('sk', 'Previous song', ic(P.prev), () => music.skip(-1)), this.pp, B('sk', 'Next song', ic(P.next), () => music.skip(1))), h('div.scr2', {}, h('div.tt', {}, this.name, this.by), this.b.c, h('div.pos', {}, this.bar)), this.knob, B('pw', 'Turn radio off', ic(POWER, true), () => music.power(false))); music.on(() => this.sync()); this.sync();
  }
  sync() {
    const m = this.m, on = m.radioOn && (m.where === 'drive' || m.held), S = m.song; if (on !== this.on) { this.on = on; clearTimeout(this.t); if (on) { this.el.hidden = false; this.el.classList.remove('bye'); this.knob.draw(); } else { this.el.classList.add('bye'); this.t = setTimeout(() => (this.el.hidden = true), 260); } this.el.parentNode && this.el.parentNode.classList.toggle('radio-on', on); }
    if (this.sg !== S) { this.sg = S; this.name.textContent = S.name; this.by.textContent = S.by; for (const e of [this.name, this.by]) { e.classList.remove('in'); void e.offsetWidth; e.classList.add('in'); } if (on) this.media(S); this.fit = 0; } const p = m.radioPlay; if (p !== this.pl) { this.pl = p; clear(this.pp).append(ic(p ? P.pause : P.play)); this.pp.setAttribute('aria-label', p ? 'Pause' : 'Play'); this.pp.title = p ? 'Pause' : 'Play'; } this.el.classList.toggle('paused', !p);
  }
  // Keyboard media keys and phone lock screens
  media(S) { const s = navigator.mediaSession; if (!s || typeof MediaMetadata === 'undefined') return; s.metadata = new MediaMetadata({ title: S.name, artist: S.by || 'Kian Drive', album: 'Car radio' }); const H = { play: () => this.m.toggle(true), pause: () => this.m.toggle(false), nexttrack: () => this.m.skip(1), previoustrack: () => this.m.skip(-1) }; for (const k in H) try { s.setActionHandler(k, () => { if (this.m.radioOn && this.m.where === 'drive') H[k](); }); } catch { /* not supported */ } }
  // A title too long for the little screen slides across it
  long() { const b = this.name, w = this.b.c.clientWidth; if (!w || this.fit === w) return; this.fit = w; b.classList.remove('long'); const x = b.scrollWidth - b.clientWidth; if (x > 2) { const m = b.scrollWidth - w; b.style.setProperty('--sx', `${-Math.ceil(Math.max(m, x))}px`); b.style.setProperty('--sd', `${(4 + x / 22).toFixed(1)}s`); b.classList.remove('in'); b.classList.add('long'); } }
  draw(dt) { if (this.el.hidden) return; this.long(); this.b.draw(dt, this.m, this.m.radio); const e = this.m.radio.el; this.bar.style.transform = `scaleX(${e.duration ? (e.currentTime / e.duration).toFixed(4) : 0})`; }
}
