// Songs: one deck for the main menu, one for the Cars window, one for the car radio. Only the deck that belongs to the current screen plays.
// The menu track carries on through every window opened from the main menu, the garage included. In the city the Cars window has its own song, which starts over each time it opens.
// from: where the sound starts, in seconds, a moment before the first note.
// To add a song to the radio, put the file in assets/music and add a line to SONGS and its key to RADIO.
export const SONGS = {
  tokyo: { name: 'Tokyo Bonus Track', by: '', file: 'tokyo-bonus-track.mp3', from: 0 },
  select: { name: 'Select', by: 'Yuzo Koshiro', file: 'select-garage.mp3', from: 0.47 },
  stay: { name: 'Stay Where You Are', by: 'Yuzo Koshiro', file: 'stay-where-you-are.mp3', from: 0 },
};
export const RADIO = ['stay', 'tokyo', 'select'];
const url = (k) => new URL(`../../assets/music/${SONGS[k].file}`, import.meta.url).href;

class Deck {
  constructor(m, song, loop) { this.m = m; this.loop = loop; this.want = false; this.song = song; this.make(); }
  make() {
    const e = (this.el = new Audio()); e.preload = 'none'; e.loop = this.loop; this.gain = this.an = null; this.still = 0; this.failed = false; e.src = url(this.song); for (const n of ['playing', 'pause']) e.addEventListener(n, () => this.m.changed()); e.addEventListener('ended', () => { if (e === this.el && this === this.m.radio) this.m.skip(1); });
    e.addEventListener('loadedmetadata', () => { if (e === this.el && this === this.m.cars && !this.want) this.cue(); });
  }
  put(song) { if (song === this.song) return; this.song = song; this.failed = false; this.el.src = url(song); }
  // Route the element through the mixer the first time sound is allowed.
  wire() { const c = this.m.ctx; if (this.gain || !c) return; this.gain = c.createGain(); this.gain.gain.value = 0; this.an = c.createAnalyser(); this.an.fftSize = 4096; this.an.smoothingTimeConstant = 0.74; this.an.minDecibels = -82; this.an.maxDecibels = -16; c.createMediaElementSource(this.el).connect(this.gain).connect(this.an).connect(this.bus()); }
  bus() { const m = this.m; return this === m.radio ? m.radioBus : this === m.cars ? m.carsBus : m.musicBus; }
  fade(v, t) { if (!this.gain) return; const g = this.gain.gain, n = this.m.ctx.currentTime; g.cancelScheduledValues(n); if (t) g.setTargetAtTime(v, n, t); else g.setValueAtTime(v, n); }
  // Back to the first note, silently, so the song is waiting there the next time it is wanted
  cue() { this.el.pause(); try { this.el.currentTime = SONGS[this.song].from; } catch { /* not loaded yet */ } }
  get cued() { const e = this.el; return !e.readyState || (e.paused && !e.seeking && Math.abs(e.currentTime - SONGS[this.song].from) < 0.01); }
  play(restart) {
    this.want = true; clearTimeout(this.off); this.wire(); if (!this.gain) { this.el.preload = 'auto'; return; } if (this.wait) return; if (!restart) { if (this.el.currentTime < SONGS[this.song].from) this.cue(); return this.start(0.03); }
    if (!this.el.readyState) this.cue(); if (this.cued) return this.start(0);
    // Still sounding from a moment ago: silence it and wait for the rewind, or a scrap of the old position is heard first
    this.fade(0, 0); this.cue(); const go = () => { if (this.wait !== go) return; this.wait = null; clearTimeout(t); this.el.removeEventListener('seeked', go); if (this.want) this.start(0); }, t = setTimeout(go, 500); this.wait = go; this.el.addEventListener('seeked', go);
  }
  start(t) {
    const e = this.el, m = this.m; this.fade(1, t); const p = e.play(); if (p) p.then(() => { m.blocked = this.failed = false; if (e === this.el && !this.want) e.pause(); }).catch((x) => { if (e !== this.el) return; if (x.name === 'NotAllowedError') m.blocked = true; else if (x.name !== 'AbortError') this.failed = true; m.changed(); });
  }
  // now: the page is going away, so there may be no time left for a fade
  stop(now) { if (!this.want && !now) return; this.want = false; this.fade(0, now ? 0 : 0.05); clearTimeout(this.off); const end = () => { if (this.want) return; if (this.m.over(this)) this.cue(); else this.el.pause(); }; if (now) end(); else this.off = setTimeout(end, 260); this.m.changed(); }
  get playing() { return this.want && !this.el.paused; }
  // Load the song again and carry on from the same place
  reload() { const e = this.el, t = e.currentTime || SONGS[this.song].from; e.src = url(this.song); try { e.currentTime = t; } catch { /* not loaded yet */ } this.start(0.1); }
  // Called about once a second: a song that should be playing has to be moving forward. If it is not, start it again.
  look() {
    const e = this.el, t = e.currentTime; if (!this.want || this.wait) { this.still = 0; return; } if (t !== this.seen && !e.paused) { this.seen = t; this.still = 0; return; } this.seen = t; const n = ++this.still;
    if (e.ended) { if (this === this.m.radio) this.m.skip(1); } else if (e.error) { if (n % 5 === 0) this.reload(); } else if (e.paused) { if (!this.m.blocked || n % 4 === 0) this.start(0.05); } else if (e.readyState < 3) { if (n % 12 === 0) this.reload(); } else if (n % 2 === 0) { e.pause(); this.start(0.05); }
  }
  // Phones only let a song play by itself after it was touched by a tap once. Loading it during any tap counts.
  bless() { if (this.ok) return; this.ok = true; if (!this.want && this.el.paused) this.el.load(); }
}

export class Music {
  constructor(snd, set) {
    this.snd = snd; this.set = set; this.fns = new Set(); this.blocked = false; this.at = 0; this.home = new Deck(this, 'tokyo', true); this.cars = new Deck(this, 'select', true); this.radio = new Deck(this, RADIO[0], false); this.decks = [this.home, this.cars, this.radio]; this.radioOn = false; this.radioPlay = true; this.where = null; this.low = 1; this.buf = new Uint8Array(2048); this.home.el.preload = 'auto';
    // Browsers only allow sound after a tap or a key press. Every one of them also repairs the sound if a phone call, another app or the lock screen took it away.
    const tap = (e) => { if (this.gone) this.back(); const c = this.ctx; if (!c || c.state !== 'running' || this.blocked || !this.sounds) this.unlock(true); if (e.type !== 'pointerdown' || e.pointerType === 'mouse') for (const d of this.decks) d.bless(); }; for (const n of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(n, tap, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => (document.hidden ? this.away() : this.back())); addEventListener('pagehide', () => this.away()); for (const n of ['pageshow', 'focus']) addEventListener(n, () => this.back()); setInterval(() => this.look(), 900);
  }
  on(f) { this.fns.add(f); }
  changed() { for (const f of this.fns) f(); }
  unlock(tap) {
    this.snd.start(); const c = this.snd.ctx; if (!c) return; if (c !== this.ctx) this.mixer(c);
    if (c.state === 'running') this.dead = 0; else if (tap && this.dead && performance.now() - this.dead > 2500 && (this.made = (this.made || 0) + 1) < 6) { this.renew(); return; } else { if (tap && !this.dead) this.dead = performance.now(); this.resume(); } this.sync();
  }
  mixer(c) { this.ctx = c; this.musicBus = c.createGain(); this.carsBus = c.createGain(); this.radioBus = c.createGain(); this.duckG = c.createGain(); this.duckG.gain.value = this.low; this.volumes(); this.musicBus.connect(c.destination); this.carsBus.connect(c.destination); this.radioBus.connect(this.duckG).connect(c.destination); c.onstatechange = () => { if (c !== this.ctx) return; if (c.state === 'running') { this.heard = true; this.dead = 0; } this.sync(); }; if (c.state === 'running') this.heard = true; }
  resume() { const c = this.ctx; if (c && c.state !== 'running' && c.state !== 'closed') { const p = c.resume(); if (p) p.catch(() => {}); } }
  // The sound system will not come back: build a new one and carry on with the same songs at the same places
  renew() { const P = this.decks.map((d) => d.el.currentTime); this.dead = 0; this.snd.renew(); if (!this.snd.ctx) return; this.decks.forEach((d, i) => { const e = d.el; clearTimeout(d.off); d.wait = null; e.pause(); e.removeAttribute('src'); d.want = false; d.make(); d.el.preload = 'auto'; try { d.el.currentTime = P[i]; } catch { /* starts from the top */ } }); this.unlock(); }
  // The page is hidden: everything stops, and the sound system with it, so that it starts cleanly on the way back
  away() { this.gone = true; this.sync(true); const c = this.ctx; if (c && c.state === 'running') { const p = c.suspend(); if (p) p.catch(() => {}); } }
  back() { if (document.hidden || !this.gone) return; this.gone = false; this.clock = -1; if (this.heard) this.resume(); this.sync(); for (const t of [350, 1300]) setTimeout(() => this.look(), t); }
  // The deck that should be sounding right now
  get deck() { return this.decks.find((d) => d.want); }
  get sounds() { const d = this.deck; return !d || !d.el.paused || !!d.wait; }
  look() {
    const c = this.ctx; if (!c || document.hidden || !this.heard) return; if (this.gone) { this.back(); return; } if (c.state !== 'running') { this.clock = -1; this.resume(); return; }
    // Running, but the clock stands still: switch it off and on again
    if (c.currentTime === this.clock && !this.kick) { this.kick = true; const done = () => { this.kick = false; }; c.suspend().then(() => c.resume()).then(done, done); } this.clock = c.currentTime; for (const d of this.decks) d.look();
  }
  volumes() { const s = this.set(), t = this.ctx ? this.ctx.currentTime : 0; if (this.musicBus) { this.musicBus.gain.setTargetAtTime(s.vol * s.music * 0.85, t, 0.03); this.carsBus.gain.setTargetAtTime(s.vol * s.garage * 0.85, t, 0.03); this.radioBus.gain.setTargetAtTime(s.vol * s.radio * 0.85, t, 0.03); } }
  // Turn the radio down to a share of its volume, or back up, over so many seconds
  duck(v, sec) { if (v === this.low) return; const a = this.low; this.low = v; if (!this.duckG) return; const g = this.duckG.gain, n = this.ctx.currentTime, x = g.value; g.cancelScheduledValues(n); g.setValueAtTime(Number.isFinite(x) ? x : a, n); g.linearRampToValueAtTime(v, n + sec); }
  // Which screen the player is on: 'home', 'cars' (opened while playing), 'drive' or 'walk'
  go(where) { if (where === this.where) return; const was = this.where; this.where = where; if (where === 'cars' && was !== 'cars') this.fresh = true; if (where !== 'home' && this.cars.el.preload === 'none') this.cars.el.preload = 'auto'; this.sync(); }
  sync(now) {
    const hid = document.hidden || this.gone, w = this.where, on = (d, y) => { if (y) { if (!d.want || d.el.paused) { d.play(d === this.cars && this.fresh); if (d === this.cars) this.fresh = false; } } else d.stop(now); };
    on(this.home, !hid && w === 'home'); on(this.cars, !hid && w === 'cars' && this.set().garageOn); on(this.radio, !hid && w === 'drive' && this.radioOn && this.radioPlay); this.changed();
  }
  ready() { this.cars.el.preload = 'auto'; }
  // The Cars window's song starts over each time, unless the browser tab was only hidden for a while
  over(d) { return d === this.cars && this.where !== 'cars'; }
  // Pause or play the Cars window's song. It stays that way the next time the window opens.
  garage(v = !this.set().garageOn) { this.set().garageOn = v; this.sync(); }
  // ---- radio
  power(v = !this.radioOn) { this.radioOn = v; if (v) this.radioPlay = true; this.sync(); }
  toggle(v = !this.radioPlay) { this.radioPlay = v; this.sync(); }
  skip(d) { this.at = d < 0 && this.radio.el.currentTime > 4 ? this.at : (this.at + d + RADIO.length) % RADIO.length; const k = RADIO[this.at], r = this.radio; if (r.song === k) { try { r.el.currentTime = SONGS[k].from; } catch { /* not loaded yet */ } } else r.put(k); this.radioPlay = true; r.want = false; this.sync(); }
  get song() { return SONGS[RADIO[this.at]]; }
  // Bar heights 0..1 for the deck, low notes on the left. Returns false when nothing is sounding.
  bars(d, out) {
    const n = out.length; if (!d.an || !d.playing || this.ctx.state !== 'running') { out.fill(0); return false; } const b = this.buf, hz = this.ctx.sampleRate / 4096; d.an.getByteFrequencyData(b);
    for (let i = 0; i < n; i++) { const f0 = 42 * Math.pow(300, i / n), f1 = 42 * Math.pow(300, (i + 1) / n), a = Math.max(1, Math.floor(f0 / hz)), e = Math.max(a + 1, Math.ceil(f1 / hz)); let m = 0, s = 0; for (let k = a; k < e; k++) { s += b[k]; if (b[k] > m) m = b[k]; } const v = (0.6 * m + (0.4 * s) / (e - a)) / 255, t = i / n; out[i] = Math.min(1, Math.max(0, (v - 0.3 + 0.2 * t) * 1.42) ** 1.55 * 1.12); }
    return true;
  }
}
