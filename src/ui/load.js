// The loading screen: pictures from the game that wipe past, the menu song with a full-width visualiser that
// doubles as the progress bar, and the title, which flies to its place on the main menu at the end.
// Imports next to nothing so that it is alive while the rest of the game is still on its way.
const $ = (id) => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;
const SHOTS = [
  ['tokyo', 'Nissan Skyline GT-R', 'Rainbow Run, Tokyo', touch ? 'Hold Nitrous on the straights. The tank refills quicker while you drift.' : 'Hold Shift for nitrous. The tank refills quicker while you drift.'],
  ['swiss', 'Porsche 911 GT3 RS', 'Swiss Alps', 'Hold the handbrake and steer to drift. Let go and the tyres grip again.'],
  ['shanghai', 'Lamborghini Revuelto', 'Shanghai after dark', 'Long drifts, near misses and big air all pay $RS.'],
  ['sanfran', 'Ferrari SF90 Stradale', 'Golden Gate Bridge', 'In a time trial your best run drives with you as a ghost.'],
];
const STAY = 6200, url = (n) => new URL(`../../assets/load/${n}.webp`, import.meta.url).href;

class Loading {
  constructor() {
    this.el = $('boot'); this.goal = 0.05; this.p = 0; this.at = 0; this.t = 0; this.beat = 0; this.cv = $('bootbars'); this.s = new Float32Array(160); this.v = null; this.music = null; this.deck = null; this.on = true; this.last = 0; this.pct = $('bootkm'); this.bar = $('bootpc'); this.shots = this.el.querySelector('.shots'); this.song = $('bootsong');
    this.tick = this.tick.bind(this); requestAnimationFrame(this.tick); this.words(0); this.queue();
  }
  // ---- pictures
  queue() { clearTimeout(this.tm); this.tm = setTimeout(() => this.next(), STAY); const i = new Image(); i.src = url(SHOTS[(this.at + 1) % SHOTS.length][0]); this.img = i; }
  async next() {
    if (!this.on) return; const i = this.img; try { await i.decode(); } catch { this.at++; this.queue(); return; } if (!this.on) return; if (document.hidden || this.el.classList.contains('ask')) { this.queue(); return; }
    this.at = (this.at + 1) % SHOTS.length; const old = this.shots.querySelector('.shot'), a = document.createElement('div'), b = document.createElement('div'); a.className = 'shot in'; i.alt = ''; b.append(i); a.append(b); this.shots.append(a); const sl = this.shots.parentNode.querySelector('.slash'); sl.classList.remove('go'); void sl.offsetWidth; sl.classList.add('go');
    setTimeout(() => { if (old) old.remove(); }, 1500); setTimeout(() => this.words(this.at), 260); this.queue();
  }
  words(i) { const [, car, place, tip] = SHOTS[i], w = $('boottip'); w.classList.remove('in'); void w.offsetWidth; $('bootcar').textContent = car; $('bootplace').textContent = place; $('bootfine').textContent = tip; w.classList.add('in'); }
  // ---- progress
  set(f, m) { this.goal = Math.max(this.goal, 0.05 + f * 0.95); if (m) this.say(m); }
  say(m) { $('bootmsg').textContent = m; }
  fail(m) { const e = $('booterr'); e.textContent = m; e.hidden = false; $('boottip').hidden = true; this.el.hidden = false; this.el.classList.remove('out', 'wait', 'ask'); this.el.classList.add('bad'); this.say('Stopped'); if (!this.on) { this.on = true; this.last = 0; requestAnimationFrame(this.tick); } }
  play(music) { this.music = music; this.deck = music.home; }
  get wants() { const s = this.music && this.music.set(); return !!s && s.vol > 0 && s.music > 0; }
  get sounding() { const m = this.music; return !!m && this.deck.playing && !!m.ctx && m.ctx.state === 'running'; }
  // Browsers keep a page silent until it is tapped once. Everything is loaded: ask for that tap, unless the song is already on or switched off.
  start() {
    const m = this.music; if (!this.wants || this.deck.failed || (m.ctx && m.ctx.state === 'running')) return Promise.resolve();
    return new Promise((ok) => {
      this.el.classList.add('wait'); $('bootgo').textContent = touch ? 'Tap to start' : 'Press any key'; const E = ['click', 'keydown'], go = (e) => { if (e.type === 'keydown' && (e.repeat || /^(Shift|Control|Alt|Meta|Tab|CapsLock|F\d+)/.test(e.key))) return; if (e.type === 'keydown') e.preventDefault(); done(); }, pad = setInterval(() => { for (const g of navigator.getGamepads ? navigator.getGamepads() : []) if (g && g.buttons.some((b) => b.pressed)) done(); }, 120);
      const done = () => { clearInterval(pad); for (const n of E) removeEventListener(n, go); this.el.classList.remove('wait'); this.el.classList.add('go'); setTimeout(ok, calm ? 0 : 420); }; for (const n of E) addEventListener(n, go);
    });
  }
  // Hand over to the menu: the pictures fade away and each word of the title flies to where the menu has it
  leave(title) {
    this.goal = 1; clearTimeout(this.tm); const A = [...this.el.querySelectorAll('h1 span')], B = [...title.children], end = () => { title.classList.remove('hold'); this.on = false; this.el.hidden = true; }; this.el.classList.add('out'); title.classList.add('flown');
    if (calm || !A[0].animate) { setTimeout(end, 500); return; } title.classList.add('hold'); let z = null;
    A.forEach((a, i) => { const p = a.getBoundingClientRect(), q = B[i].getBoundingClientRect(), k = parseFloat(getComputedStyle(B[i]).fontSize) / parseFloat(getComputedStyle(a).fontSize); a.style.transformOrigin = '0 0'; z = a.animate([{ transform: 'none' }, { transform: `translate(${q.left - p.left}px,${q.top - p.top}px) scale(${k})` }], { duration: 850, delay: i * 45, easing: 'cubic-bezier(.65,0,.15,1)', fill: 'forwards' }); });
    const t = setTimeout(end, 1500); z.finished.then(() => { clearTimeout(t); end(); }, () => {});
  }
  // ---- every frame
  tick(now) {
    if (!this.on) return; requestAnimationFrame(this.tick); const dt = Math.min(0.1, (now - (this.last || now)) / 1000); this.last = now; if (document.hidden) return; this.t += dt; if (this.goal < 0.09 && !this.el.classList.contains('ask')) this.goal += dt * 0.012;
    this.p += (this.goal - this.p) * (1 - Math.exp(-dt * 5)); if (this.goal === 1 && this.p > 0.994) this.p = 1; const n = Math.floor(this.p * 100 + 0.001); if (n !== this.n) { this.n = n; this.pct.textContent = n; this.bar.setAttribute('aria-valuenow', n); }
    const live = this.sounding; if (live !== this.live || this.wants !== this.w) { this.live = live; this.w = this.wants; this.song.classList.toggle('on', live); this.song.hidden = !!this.music && !this.w; $('bootnote').textContent = live || !this.music ? '' : touch ? 'Tap for sound' : 'Click for sound'; }
    this.bars(dt, live); if (!calm) { const k = this.beat; this.shots.style.transform = `scale(${(1 + k * 0.022).toFixed(4)})`; this.song.style.setProperty('--b', (1 + k * 0.3).toFixed(3)); }
  }
  bars(dt, live) {
    const c = this.cv, d = Math.min(2, devicePixelRatio || 1), W = Math.round(c.clientWidth * d), H = Math.round(c.clientHeight * d); if (!W || !H) return; const x = c.getContext('2d'); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; const g = (this.g = x.createLinearGradient(0, 0, W, 0)); g.addColorStop(0, '#12b886'); g.addColorStop(0.45, '#eafff6'); g.addColorStop(0.72, '#ffd9b8'); g.addColorStop(1, '#ff7a2e'); this.v = null; }
    // the top quarter of the range is nearly silent in this song, so it stays off the edge
    const n = Math.max(36, Math.min(this.s.length, Math.round(W / d / 13))), nv = Math.round(n / 0.72); if (!this.v || this.v.length !== nv) this.v = new Float32Array(nv); if (live) this.music.bars(this.deck, this.v); const S = this.s, sl = W / n, bw = sl * 0.64, r = Math.min(bw / 2, 4 * d), top = H - 6 * d, edge = this.p * n; x.clearRect(0, 0, W, H); let low = 0; const nl = Math.ceil(n * 0.14);
    for (let i = 0; i < n; i++) { const idle = 0.11 + 0.065 * Math.sin(this.t * 2.6 - i * 0.24) + 0.035 * Math.sin(this.t * 1.7 + i * 0.41), T = live ? Math.max(this.v[i], 0.03) : idle; S[i] += (T - S[i]) * (1 - Math.exp(-dt * (T > S[i] ? 34 : 9.5))); if (i < nl) low += S[i]; } low /= nl; this.beat += ((live ? low : 0) - this.beat) * (1 - Math.exp(-dt * 15));
    const draw = (a, b) => { x.beginPath(); for (let i = a; i < b; i++) { const hh = Math.max(3 * d, S[i] * top); x.roundRect(i * sl + (sl - bw) / 2, H - hh, bw, hh + r, r); } x.fill(); }, e = Math.floor(edge);
    x.fillStyle = 'rgba(255,255,255,.26)'; draw(Math.min(n, e), n); x.fillStyle = this.g; draw(0, Math.min(n, e)); if (e < n) { x.globalAlpha = edge - e; draw(e, e + 1); x.globalAlpha = 1; }
  }
}
export const load = new Loading();
