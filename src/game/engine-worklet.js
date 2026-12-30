// Per-sample engine and motor synthesis. Combustion: firing pulses into exhaust and intake waveguides. Electric: motor orders, inverter and gear whine.
const FIRE = {
  inline: (n) => Array.from({ length: n }, (_, i) => i / n), boxer: () => [0, 0.21, 0.5, 0.71], flat: (n) => Array.from({ length: n }, (_, i) => i / n + (i % 2 ? 0.012 : 0)), v: (n) => Array.from({ length: n }, (_, i) => i / n + (i % 2 ? 0.02 : 0)),
  flatplane: (n) => Array.from({ length: n }, (_, i) => i / n), cross: () => [0, 0.125, 0.29, 0.375, 0.5, 0.665, 0.75, 0.875], rotary: () => [0, 0.25, 0.5, 0.75],
};
class Pipe { constructor(len, fb, lp) { this.b = new Float32Array(Math.max(8, len | 0)); this.i = 0; this.fb = fb; this.lp = lp; this.z = 0; } run(x) { const b = this.b, o = b[this.i]; this.z += (o - this.z) * this.lp; b[this.i] = x - this.z * this.fb; if (++this.i >= b.length) this.i = 0; return o; } }
class Engine extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [['rpm', 0], ['load', 0], ['gain', 0], ['speed', 0], ['boost', 0]].map(([name, defaultValue]) => ({ name, defaultValue, minValue: 0, maxValue: 1e5, automationRate: 'k-rate' })); }
  constructor(o) { super(); this.r = 0; this.l = 0; this.g = 0; this.s = 0; this.bo = 0; this.ph = 0; this.cfg(o.processorOptions || {}); this.port.onmessage = (e) => { if (e.data.stop) this.dead = 1; else if (e.data.crack) this.pop = Math.max(this.pop || 0, e.data.crack); else this.cfg(e.data); }; }
  cfg(c) {
    this.c = c; const n = c.cyl || 6, f = FIRE[c.bank] || FIRE.inline; this.off = f(n).map((q) => q % 1); this.amp = this.off.map((_, i) => 1 + Math.sin(i * 12.9898 + n) * (c.bank === 'cross' ? 0.28 : c.bank === 'boxer' ? 0.32 : 0.12)); this.pw = c.bank === 'rotary' ? 0.42 : 0.34; const m = sampleRate / 343, L = c.pipe || (n >= 10 ? 1.15 : n === 8 ? 1.7 : 2.1); this.p1 = new Pipe(L * m, 0.62, 0.42); this.p2 = new Pipe(L * 1.37 * m, 0.5, 0.36); this.p3 = new Pipe(0.42 * m, 0.45, 0.6); this.lp = 0; this.lp2 = 0; this.hp = 0; this.nz = 0; this.br = 0; this.tph = 0; this.wph = 0; this.e = [0, 0, 0, 0, 0, 0, 0]; this.loud = c.loud || 0; this.bright = c.type === 'na' ? 1.2 : c.type === 'sc' ? 1 : 0.82;
  }
  process(_, out, P) {
    if (this.dead) return false; const o = out[0][0], N = o.length, k = 1 - Math.exp(-N / (sampleRate * 0.018)), c = this.c; const T = (n) => P[n][0]; this.r += (T('rpm') - this.r) * k; this.l += (T('load') - this.l) * k; this.g += (T('gain') - this.g) * k; this.s += (T('speed') - this.s) * k; this.bo += (T('boost') - this.bo) * k; const rpm = this.r, ld = this.l, g = this.g; if (g < 1e-4) { o.fill(0); return true; }
    const TW = 6.283185307;
    if (c.type === 'ev') {
      const E = this.e, top = c.cold ? 104 : 190, f = top * (1 - Math.exp(-rpm / 60 / top)), sp = this.s, /* the pitch climbs less and less, so that a motor at full speed hums and never screams */ av = c.avas ? Math.max(0, 1 - sp / 13) * (sp > 0.25 ? 1 : 0.35) : 0, a1 = 0.2 * Math.min(1, sp / 6) * (0.25 + ld * 0.9), F = c.cold ? [f, f * 2, f * 3.01, f * 4.5, f * 6.02, 196 + sp * 22, 294 + sp * 33] : [f * 4, f * 8, f * 12.02, f * 16, 2200 + f * 2, 196 + sp * 22, 294 + sp * 33], A = c.cold ? [a1 * 0.7, a1, a1 * 0.62, a1 * 0.36, a1 * 0.2, 0, 0] : [a1 * 0.6, a1, a1 * 0.4, a1 * 0.16 * Math.min(1, sp / 15), 0.006 * ld, av * 0.16, av * 0.11];
      for (let i = 0; i < N; i++) { let x = 0; for (let j = 0; j < 7; j++) { if (F[j] > 15000) continue; E[j] += (F[j] / sampleRate) * TW; if (E[j] > TW) E[j] -= TW; x += Math.sin(E[j] + (j === 1 ? Math.sin(E[0]) * 0.35 : 0)) * A[j]; } this.nz += (Math.random() * 2 - 1 - this.nz) * (c.cold ? 0.05 : 0.2); x += this.nz * (0.02 * ld + 0.006 * Math.min(1, sp / 8)); o[i] = x * g * 0.8; } return true;
    }
    const inc = rpm / 120 / sampleRate, n = this.off.length, off = this.off, amp = this.amp, pw = this.pw, x01 = Math.min(1, rpm / (c.red || 7000)), drive = 0.3 + ld * 0.95, cut = Math.min(0.92, (0.09 + x01 * 0.34 + ld * 0.24 + this.loud * 0.09) * this.bright), sharp = 1.6 + ld * 3.4 + x01 * 1.5, tf = Math.min(15000, 2200 + this.bo * 6200 + x01 * 3200), sf = rpm / 60 * 11.3;
    for (let i = 0; i < N; i++) {
      this.ph += inc; if (this.ph >= 1) { this.ph -= 1; this.jit = 1 + (Math.random() - 0.5) * (ld < 0.1 ? 0.35 : 0.1); if (ld < 0.05 && x01 > 0.55 && Math.random() < (0.1 + this.loud * 0.22)) this.pop = 1; } let p = 0; for (let j = 0; j < n; j++) { let q = this.ph - off[j]; if (q < 0) q += 1; q *= n * 0.5; if (q < pw * 2) { const u = q / (pw * 2); p += Math.exp(-u * sharp) * Math.sin(u * 3.14159) * amp[j]; } } p *= this.jit || 1; this.nz = Math.random() * 2 - 1; this.br += (this.nz - this.br) * 0.35; let x = p * drive * 1.5 + this.br * p * (0.35 + ld * 0.4); if (this.pop > 0.001) { x += this.nz * this.pop * 2.4; this.pop *= 0.9985; }
      const a = this.p1.run(x), b = this.p2.run(x * 0.85), d = this.p3.run(x * 0.6 + this.br * 0.05 * ld); let y = x * 0.35 + a * 0.9 + b * 0.7 + d * (0.35 + ld * 0.4); this.lp += (y - this.lp) * cut; this.lp2 += (this.lp - this.lp2) * Math.min(1, cut * 1.7); this.hp += (this.lp2 - this.hp) * 0.0045; y = this.lp2 - this.hp; y = Math.tanh(y * (0.75 + ld * 0.65)); let t = 0;
      if (c.type === 'turbo' && this.bo > 0.03) { this.tph += (tf / sampleRate) * TW; if (this.tph > TW) this.tph -= TW; t = Math.sin(this.tph) * 0.022 * this.bo * this.bo + this.nz * 0.012 * this.bo; } else if (c.type === 'sc') { this.tph += (sf / sampleRate) * TW; if (this.tph > TW) this.tph -= TW; t = (Math.sin(this.tph) + 0.4 * Math.sin(this.tph * 2)) * 0.05 * (0.2 + ld) * Math.min(1, x01 * 1.6); } if (c.hy) { this.wph += ((rpm / 60) * 8 / sampleRate) * TW; if (this.wph > TW) this.wph -= TW; t += Math.sin(this.wph) * 0.014 * ld; }
      o[i] = (y * 0.62 + t) * g;
    } return true;
  }
}
registerProcessor('engine', Engine);
