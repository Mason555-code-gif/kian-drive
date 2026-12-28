// Songs: one deck for the main menu, one for the Cars window, one for the car radio. Only the deck that belongs to the current screen plays.
// The menu track carries on through every window opened from the main menu, the garage included. In the city the Cars window has its own song, which starts over each time it opens.
// from: where the sound starts, in seconds, a moment before the first note.
// To add a song to the radio, put the file in assets/music and add a line to SONGS and its key to RADIO.
export const SONGS = {
  tokyo: { name: 'Tokyo Bonus Track', by: '', file: 'tokyo-bonus-track.mp3', from: 0 },
  select: { name: 'Select', by: 'Yuzo Koshiro', file: 'select.mp3', from: 0.3 },
  stay: { name: 'Stay Where You Are', by: 'Yuzo Koshiro', file: 'stay-where-you-are.mp3', from: 0 },
};
export const RADIO = ['stay', 'tokyo', 'select'];
const url = (k) => new URL(`../../assets/music/${SONGS[k].file}`, import.meta.url).href;

class Deck {
  constructor(m, song, loop) { this.m = m; this.el = new Audio(); this.el.preload = 'none'; this.el.loop = loop; this.want = false; this.put(song); this.el.addEventListener('playing', () => m.changed()); this.el.addEventListener('pause', () => m.changed()); }
  put(song) { if (song === this.song) return; this.song = song; this.el.src = url(song); }
  // Route the element through the mixer the first time sound is allowed.
  wire() { const c = this.m.ctx; if (this.gain || !c) return; this.gain = c.createGain(); this.gain.gain.value = 0; this.an = c.createAnalyser(); this.an.fftSize = 4096; this.an.smoothingTimeConstant = 0.74; this.an.minDecibels = -82; this.an.maxDecibels = -16; c.createMediaElementSource(this.el).connect(this.gain).connect(this.an).connect(this.bus()); }
  bus() { return this === this.m.radio ? this.m.radioBus : this.m.musicBus; }
  fade(v, t) { if (!this.gain) return; const g = this.gain.gain, n = this.m.ctx.currentTime; g.cancelScheduledValues(n); g.setTargetAtTime(v, n, t); }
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
    this.fade(1, t); const p = this.el.play(); if (p) p.then(() => { this.m.blocked = false; if (!this.want) this.el.pause(); }).catch((e) => { if (e.name === 'NotAllowedError') this.m.blocked = true; else if (e.name !== 'AbortError') this.failed = true; this.m.changed(); });
  }
  stop() { if (!this.want) return; this.want = false; this.fade(0, 0.05); clearTimeout(this.off); this.off = setTimeout(() => { if (this.want) return; if (this.m.over(this)) this.cue(); else this.el.pause(); }, 260); this.m.changed(); }
  get playing() { return this.want && !this.el.paused; }
}

export class Music {
  constructor(snd, set) { this.snd = snd; this.set = set; this.fns = new Set(); this.blocked = false; this.home = new Deck(this, 'tokyo', true); this.cars = new Deck(this, 'select', true); this.radio = new Deck(this, RADIO[0], false); this.at = 0; this.radioOn = false; this.radioPlay = true; this.where = null; this.buf = new Uint8Array(2048); this.radio.el.addEventListener('ended', () => this.skip(1)); this.cars.el.addEventListener('loadedmetadata', () => { if (!this.cars.want) this.cars.cue(); }); this.home.el.preload = 'auto';
    // Browsers only allow sound after a tap or a key press; the first one starts whatever should be playing.
    const go = () => { this.unlock(); if (this.ctx && this.ctx.state === 'running' && !this.blocked) for (const n of this.gest) removeEventListener(n, go, true); }; this.gest = ['pointerdown', 'pointerup', 'keydown']; for (const n of this.gest) addEventListener(n, go, true);
    document.addEventListener('visibilitychange', () => this.sync());
  }
  on(f) { this.fns.add(f); }
  changed() { for (const f of this.fns) f(); }
  unlock() { this.snd.start(); const c = (this.ctx = this.snd.ctx); if (!c) return; if (c.state === 'suspended') c.resume().catch(() => {}); if (!this.musicBus) { this.musicBus = c.createGain(); this.radioBus = c.createGain(); this.volumes(); this.musicBus.connect(c.destination); this.radioBus.connect(c.destination); c.onstatechange = () => this.sync(); } this.sync(); }
  volumes() { const s = this.set(), t = this.ctx ? this.ctx.currentTime : 0; if (this.musicBus) { this.musicBus.gain.setTargetAtTime(s.vol * s.music * 0.85, t, 0.03); this.radioBus.gain.setTargetAtTime(s.vol * s.radio * 0.85, t, 0.03); } }
  // Which screen the player is on: 'home', 'cars' (opened while playing), 'drive' or 'walk'
  go(where) { if (where === this.where) return; const was = this.where; this.where = where; if (where === 'cars' && was !== 'cars') this.fresh = true; if (where !== 'home' && this.cars.el.preload === 'none') this.cars.el.preload = 'auto'; this.sync(); }
  sync() {
    const hid = document.hidden, w = this.where, on = (d, y) => { if (y) { if (!d.want || d.el.paused) { d.play(d === this.cars && this.fresh); if (d === this.cars) this.fresh = false; } } else d.stop(); };
    on(this.home, !hid && w === 'home'); on(this.cars, !hid && w === 'cars'); on(this.radio, !hid && w === 'drive' && this.radioOn && this.radioPlay); this.changed();
  }
  ready() { this.cars.el.preload = 'auto'; }
  // The Cars window's song starts over each time, unless the browser tab was only hidden for a while
  over(d) { return d === this.cars && this.where !== 'cars'; }
  // ---- radio
  power(v = !this.radioOn) { this.radioOn = v; if (v) this.radioPlay = true; this.sync(); }
  toggle() { this.radioPlay = !this.radioPlay; this.sync(); }
  skip(d) { this.at = d < 0 && this.radio.el.currentTime > 4 ? this.at : (this.at + d + RADIO.length) % RADIO.length; const k = RADIO[this.at], r = this.radio; if (r.song === k) { try { r.el.currentTime = SONGS[k].from; } catch { /* not loaded yet */ } } else r.put(k); this.radioPlay = true; r.want = false; this.sync(); }
  get song() { return SONGS[RADIO[this.at]]; }
  // Bar heights 0..1 for the deck, low notes on the left. Returns false when nothing is sounding.
  bars(d, out) {
    const n = out.length; if (!d.an || !d.playing || this.ctx.state !== 'running') { out.fill(0); return false; } const b = this.buf, hz = this.ctx.sampleRate / 4096; d.an.getByteFrequencyData(b);
    for (let i = 0; i < n; i++) { const f0 = 42 * Math.pow(300, i / n), f1 = 42 * Math.pow(300, (i + 1) / n), a = Math.max(1, Math.floor(f0 / hz)), e = Math.max(a + 1, Math.ceil(f1 / hz)); let m = 0, s = 0; for (let k = a; k < e; k++) { s += b[k]; if (b[k] > m) m = b[k]; } const v = (0.6 * m + (0.4 * s) / (e - a)) / 255, t = i / n; out[i] = Math.min(1, Math.max(0, (v - 0.3 + 0.2 * t) * 1.42) ** 1.55 * 1.12); }
    return true;
  }
}
