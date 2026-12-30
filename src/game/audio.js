// Sound: engine worklet, tyres, wind, road, weather, city ambience and interface cues. Everything is synthesised.
import { clamp, sat, lerp } from '../math.js';

export class Sound {
  constructor() { this.vol = 0.7; this.mix = { engine: 1, fx: 1 }; this.eng = null; this.ready = false; this.nodes = {}; }
  // Must be called from a user gesture.
  async start() {
    if (this.ctx) { if (this.ctx.state === 'closed') this.renew(); return; } const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; try {
      const c = (this.ctx = new AC({ latencyHint: 'interactive' })), out = (this.out = c.createGain()), comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2; out.gain.value = this.vol; out.connect(comp).connect(c.destination); this.master = c.createGain(); this.master.connect(out); this.world = c.createGain(); this.world.gain.value = this.mix.fx; this.world.connect(this.master); this.engBus = c.createGain(); this.engBus.gain.value = this.mix.engine; this.engBus.connect(this.master); this.ui = c.createGain(); this.ui.gain.value = 0.5 * Math.min(1, this.mix.fx); this.ui.connect(out);
      const L = c.sampleRate * 2, b = (this.white = c.createBuffer(1, L, c.sampleRate)), d = b.getChannelData(0); for (let i = 0; i < L; i++) d[i] = Math.random() * 2 - 1; const br = (this.brown = c.createBuffer(1, L, c.sampleRate)), e = br.getChannelData(0); let z = 0; for (let i = 0; i < L; i++) { z = z * 0.985 + (Math.random() * 2 - 1) * 0.12; e[i] = z; }
      const loop = (buf, type, f, q, name) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(this.world); s.start(0, Math.random()); this.nodes[name] = { g: g.gain, f: fl.frequency, r: s.playbackRate }; };
      loop(b, 'bandpass', 900, 3.2, 'skid'); loop(b, 'bandpass', 1650, 9, 'squeal'); loop(b, 'bandpass', 520, 0.6, 'wind'); loop(br, 'lowpass', 240, 0.4, 'road'); loop(b, 'bandpass', 3400, 0.7, 'nos'); loop(b, 'bandpass', 1500, 0.5, 'gravel'); loop(b, 'highpass', 1900, 0.3, 'rain'); loop(br, 'lowpass', 420, 0.3, 'city'); loop(b, 'bandpass', 380, 0.4, 'sea'); loop(b, 'bandpass', 5200, 14, 'crickets');
      this.engGain = c.createGain(); this.engFilter = c.createBiquadFilter(); this.engFilter.type = 'lowpass'; this.engFilter.frequency.value = 18000; this.engGain.gain.value = 0.85; this.engGain.connect(this.engFilter).connect(this.engBus); await c.audioWorklet.addModule(new URL('./engine-worklet.js', import.meta.url)); this.ready = true; if (this.want) this.engine(this.want);
    } catch (err) { console.warn('Audio limited:', err.message); this.ready = false; }
  }
  // A new sound system in place of one that stopped working
  renew() { const c = this.ctx; this.ctx = this.eng = this.hn = null; this.ready = false; this.nodes = {}; this.muted = undefined; if (c) { c.onstatechange = null; if (c.state !== 'closed') c.close().catch(() => {}); } this.start(); }
  setVolume(v) { this.vol = v; if (this.out) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  // Shares of the master volume, 0 to 1 each
  setMix(engine, fx) { this.mix = { engine, fx }; if (!this.world) return; const t = this.ctx.currentTime; this.engBus.gain.setTargetAtTime(engine, t, 0.05); this.world.gain.setTargetAtTime(fx, t, 0.05); this.ui.gain.setTargetAtTime(0.5 * Math.min(1, fx), t, 0.05); }
  mute(m) { if (this.master && m !== this.muted) { this.muted = m; this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.08); } }
  engine(cfg) { this.want = cfg; if (!this.ready) return; if (this.eng) { const e = this.eng; this.eng = null; e.port.postMessage({ stop: 1 }); e.disconnect(); } if (!cfg) return; this.eng = new AudioWorkletNode(this.ctx, 'engine', { numberOfInputs: 0, outputChannelCount: [1], processorOptions: cfg }); this.eng.connect(this.engGain); }
  set(n, v, f, r) { const q = this.nodes[n]; if (!q) return; const t = this.ctx.currentTime; q.g.setTargetAtTime(v, t, 0.06); if (f) q.f.setTargetAtTime(f, t, 0.08); if (r) q.r.setTargetAtTime(r, t, 0.08); }
  // Continuous layer update.
  update(s) {
    if (!this.ctx) return; const t = this.ctx.currentTime; if (this.eng) { const p = this.eng.parameters, S = (n, v) => p.get(n).setTargetAtTime(v, t, 0.012); S('rpm', s.rpm); S('load', s.load); S('speed', Math.abs(s.speed)); S('boost', s.boost); S('gain', s.car ? s.eng : 0); this.engFilter.frequency.setTargetAtTime(s.inside ? 1500 : 17000, t, 0.1); this.engGain.gain.setTargetAtTime(s.inside ? 0.95 : 0.8, t, 0.1); }
    const v = Math.abs(s.speed), rd = s.car && s.ground ? 1 : 0; this.set('skid', rd * s.skid * 0.32 * (s.loose ? 0.15 : 1), 700 + v * 9); this.set('squeal', rd * s.skid * 0.5 * (s.loose ? 0 : 1) * (1 - 0.8 * s.wet), 980 + v * 11); this.set('wind', s.car ? sat((v - 8) / 75) ** 1.5 * (s.inside ? 0.17 : 0.5) : 0.004, 360 + v * 17); this.set('nos', (s.nos || 0) * (s.inside ? 0.05 : 0.11) * (s.cold ? 2.1 : 1) * (1 + 0.9 * (s.ult || 0)), s.cold ? 430 + (s.nos || 0) * 190 + v * 1.5 : (2600 + v * 26) * (1 - 0.42 * (s.ult || 0))); this.set('road', rd * sat(v / 55) * (s.inside ? 0.85 : 0.62), 125 + v * 5.5); this.set('gravel', rd * (s.loose ? sat(v / 18) * 0.24 : 0), 900 + v * 24); this.set('rain', s.rain * (s.inside ? 0.05 : 0.09), s.inside ? 1100 : 1900); this.set('city', s.city * 0.16); this.set('sea', s.sea * (0.05 + 0.03 * Math.sin(t * 0.7))); this.set('crickets', s.night * (1 - s.city) * (1 - s.rain) * 0.03 * (0.5 + 0.5 * Math.sign(Math.sin(t * 21)) * Math.max(0, Math.sin(t * 1.7))));
  }
  burst(buf, type, f, q, v, dur, f2, dest = this.world) { const c = this.ctx; if (!c) return; const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime; s.buffer = buf; b.type = type; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + dur); b.Q.value = q; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(1e-4, t + dur); s.connect(b).connect(g).connect(dest); s.start(t, Math.random()); s.stop(t + dur + 0.02); }
  tone(f, dur, v, type = 'sine', f2, at = 0, dest = this.ui) { const c = this.ctx; if (!c) return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur); g.gain.setValueAtTime(1e-4, t); g.gain.exponentialRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(1e-4, t + dur); o.connect(g).connect(dest); o.start(t); o.stop(t + dur + 0.02); }
  crash(k) { const v = clamp(k / 14, 0.05, 1); this.burst(this.white, 'lowpass', 2600 * (0.4 + v), 0.5, 0.9 * v, 0.18 + v * 0.3, 240); this.burst(this.brown, 'lowpass', 200, 0.8, 1.6 * v, 0.3); if (v > 0.15) for (const f of [310, 487, 823]) this.tone(f * (0.9 + Math.random() * 0.2), 0.16 + v * 0.2, 0.09 * v, 'triangle', f * 0.7, 0, this.world); if (v > 0.5) this.burst(this.white, 'highpass', 4200, 0.7, 0.3 * v, 0.55); }
  thud(k) { this.burst(this.brown, 'lowpass', 160, 0.7, clamp(k, 0.1, 1.2), 0.22); }
  bov() { this.burst(this.white, 'bandpass', 2600, 1.1, 0.13, 0.34, 700); }
  whoosh() { this.burst(this.white, 'bandpass', 420, 0.8, 0.16, 0.4, 1300); }
  // 2: cold gas, a valve opening and a deep rush of air
  nosHit(ev) { if (ev === 2) { this.burst(this.white, 'bandpass', 3800, 0.5, 0.34, 0.5, 900); this.burst(this.brown, 'lowpass', 340, 0.7, 1.2, 0.5, 70); return; } if (ev) { this.tone(180, 0.5, 0.12, 'sine', 720, 0, this.world); return; } this.burst(this.white, 'highpass', 5200, 0.7, 0.32, 0.22, 2200); this.burst(this.brown, 'lowpass', 260, 0.8, 1.1, 0.28, 90); }
  // Ultraboost: a crack, a deep drop, and a roar that opens up behind it
  ultraHit() { this.burst(this.white, 'highpass', 3800, 0.6, 0.5, 0.3, 1200); this.burst(this.white, 'bandpass', 260, 0.7, 0.75, 1.1, 2400); this.burst(this.brown, 'lowpass', 420, 0.9, 2.2, 0.9, 45); this.tone(150, 1.1, 0.5, 'sine', 32, 0, this.world); this.tone(76, 0.8, 0.22, 'sawtooth', 27, 0.03, this.world); }
  nosOut() { this.burst(this.white, 'bandpass', 3000, 0.9, 0.12, 0.4, 500); }
  // A gear change: the clunk of the gearbox and, going up on full gas, a crack from the exhaust. The one out of first gear is the hardest.
  shift(d, gas = 0, first = false) { this.burst(this.white, 'lowpass', d > 0 ? 900 : 600, 1, first ? 0.17 : 0.1, 0.06); if (d > 0 && gas > 0.6 && this.eng) this.eng.port.postMessage({ crack: first ? 0.85 : 0.4 }); }
  // the U9's suspension drawing in, then letting go
  squat() { this.tone(150, 0.17, 0.1, 'sine', 70, 0, this.world); this.burst(this.white, 'bandpass', 900, 0.8, 0.12, 0.16, 400); }
  spring() { this.burst(this.brown, 'lowpass', 240, 0.8, 1.2, 0.22, 80); this.burst(this.white, 'bandpass', 1700, 0.6, 0.3, 0.34, 500); this.tone(70, 0.24, 0.16, 'sine', 210, 0, this.world); }
  door() { this.burst(this.brown, 'lowpass', 320, 0.8, 1.1, 0.16); this.burst(this.white, 'bandpass', 1400, 1, 0.12, 0.07); }
  step(soft) { this.burst(this.white, 'lowpass', soft ? 500 : 1100, 0.6, soft ? 0.05 : 0.07, 0.07); }
  ignite(ev) { if (ev) { this.tone(392, 0.5, 0.12, 'sine', 392, 0, this.world); this.tone(587, 0.7, 0.1, 'sine', 587, 0.14, this.world); } else { for (let i = 0; i < 4; i++) setTimeout(() => this.burst(this.brown, 'bandpass', 240, 1.2, 0.7, 0.09), i * 105); } }
  horn(on, id) { const c = this.ctx; if (!c) return; if (on && !this.hn) { const g = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2600; g.gain.setValueAtTime(0, c.currentTime); g.gain.linearRampToValueAtTime(0.13, c.currentTime + 0.02); const b = 392 + ((id || '').length % 4) * 14; const os = [b, b * 1.26].map((q) => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = q; o.connect(f); o.start(); return o; }); f.connect(g).connect(this.world); this.hn = { g, os }; } else if (!on && this.hn) { const h = this.hn, t = c.currentTime; this.hn = null; h.g.gain.cancelScheduledValues(t); h.g.gain.setTargetAtTime(0, t, 0.02); h.os.forEach((o) => o.stop(t + 0.15)); } }
  farHorn(d) { const v = 0.1 * clamp(1 - d / 60, 0, 1); if (v > 0.004) for (const f of [350, 440]) this.tone(f, 0.38, v, 'sawtooth', f, 0, this.world); }
  click() { this.tone(1150, 0.05, 0.1, 'sine', 900); } hover() { this.tone(1500, 0.025, 0.025, 'sine'); }
  cash() { [880, 1174, 1568].forEach((f, i) => this.tone(f, 0.22, 0.1, 'triangle', f, i * 0.07)); }
  deny() { this.tone(220, 0.16, 0.12, 'square', 180); } wrench() { this.burst(this.white, 'bandpass', 3100, 5, 0.3, 0.08, undefined, this.ui); setTimeout(() => this.burst(this.white, 'bandpass', 2600, 5, 0.28, 0.1, undefined, this.ui), 95); }
  beep(k) { this.tone(k ? 1175 : 587, k ? 0.7 : 0.22, 0.13, 'square', k ? 1175 : 587); }
  tick() { this.tone(880, 0.16, 0.08, 'triangle', 1320); }
  chime() { [659, 988].forEach((f, i) => this.tone(f, 0.5, 0.09, 'sine', f, i * 0.12)); }
}
void lerp;
