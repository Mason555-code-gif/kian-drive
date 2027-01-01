// The boost bar of the electric cars: a straight bar under the speedometer, filled with lightning. Full or in use it arcs and throws sparks; a SuperBoost turns it purple.
// Drawn in the units of the speedometer's own picture (290 wide), with room round it for the arcs.
import { h } from './dom.js';
import { clamp, lerp } from '../math.js';
const X0 = 38, X1 = 278, Y0 = 46, Y1 = 58, SK = 9, W = 330, H = 92, OX = 20; // bar inside the picture; OX: how far the picture reaches past the speedometer's left edge
const BLUE = [[10, 52, 255], [20, 160, 255], [150, 240, 255], [70, 175, 255], [240, 253, 255]], PURP = [[92, 12, 255], [186, 22, 255], [255, 120, 255], [196, 52, 255], [255, 236, 255]];
const R = Math.random;

export class Volt {
  constructor() { this.el = h('canvas.volt', { hidden: true, 'aria-hidden': 'true' }); this.bolts = []; this.sparks = []; this.t = 0; this.wait = 0; this.full = 0; this.thread = []; this.tt = 0; }
  show(on) { if (this.el.hidden === on) this.el.hidden = !on; if (!on) { this.bolts.length = this.sparks.length = 0; } }
  // A jagged line from a to b that wanders by w
  jag(ax, ay, bx, by, w, n) { const L = [[ax, ay]], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1; for (let i = 1; i < n; i++) { const t = (i + (R() - 0.5) * 0.5) / n, o = (R() - 0.5) * 2 * w * Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.2)); L.push([ax + dx * t - (dy / l) * o, ay + dy * t + (dx / l) * o]); } L.push([bx, by]); return L; }
  // An arc that jumps off the bar at x, up or down, sometimes with a branch
  arc(x, len) { const up = R() < 0.62, y = up ? Y0 : Y1, a = (up ? -1 : 1) * (0.35 + R() * 1.1), d = R() < 0.5 ? -1 : 1, l = len * (0.6 + R() * 0.7), bx = x + Math.cos(a) * l * d, by = clamp(y + Math.sin(a) * l, 3, H - 4), L = this.jag(x + (up ? 3 : -3), y, bx, by, 4.2, 5 + (l > 26 ? 2 : 0)); const life = 0.05 + R() * 0.09; this.bolts.push({ L, t: life, T: life, w: 0.8 + R() * 0.6 }); if (l > 20 && R() < 0.55) { const q = L[2 + (R() * 2) | 0]; this.bolts.push({ L: this.jag(q[0], q[1], q[0] + (R() - 0.3) * 16 * d, clamp(q[1] + Math.sin(a) * l * 0.45, 3, H - 4), 3, 4), t: life, T: life, w: 0.6 }); } }
  // n: how full, 0 to 1. q: how hard it is being used. u: how much of that is a SuperBoost.
  draw(v, dpr) {
    const c = this.el, now = performance.now() / 1000, dt = Math.min(0.05, now - (this.t || now)), n = clamp(v.nos, 0, 1), q = Math.max(v.nosOn, v.flying ? 0.3 : 0), u = v.ult, k = (c.clientWidth * dpr) / W; this.t = now; if (!k) return; const pw = Math.round(W * k), ph = Math.round(H * k); if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
    const x = c.getContext('2d'), e = X0 + (X1 - X0) * n, C = (i, a = 1) => `rgba(${BLUE[i].map((b, j) => Math.round(lerp(b, PURP[i][j], u))).join()},${a})`; this.full += ((n > 0.995 ? 1 : 0) - this.full) * Math.min(1, dt * 6); const f = this.full, low = !u && n < 0.12, live = Math.max(f * 0.45, q, u); x.setTransform(k, 0, 0, k, OX * 0 * k, 0); x.clearRect(0, 0, W, H);
    const bar = (a, b, g = 0) => { x.beginPath(); x.moveTo(a + SK * 0.5 - g, Y0 - g); x.lineTo(b + SK * 0.5 + g, Y0 - g); x.lineTo(b - SK * 0.5 + g, Y1 + g); x.lineTo(a - SK * 0.5 - g, Y1 + g); x.closePath(); };
    // the empty tube, its frame and a scale of tenths
    bar(X0, X1, 2.4); x.fillStyle = 'rgba(7,11,22,.8)'; x.fill(); x.lineWidth = 1; x.strokeStyle = C(2, 0.42 + 0.35 * live); x.stroke(); x.fillStyle = C(2, 0.35); for (let i = 1; i < 10; i++) { const p = X0 + ((X1 - X0) * i) / 10; x.fillRect(p - SK * 0.5 - 1.5, Y1 + 5, 1, i === 5 ? 4 : 2.4); }
    x.save(); x.globalCompositeOperation = 'lighter'; const beat = 0.5 + 0.5 * Math.sin(now * (q > 0.05 ? 31 : 4)), flick = low ? 0.35 + 0.4 * (Math.sin(now * 17) * Math.sin(now * 6.3) > 0 ? 1 : 0.35) : 0.82 + 0.18 * R() * live;
    if (n > 0.004) {
      const g = x.createLinearGradient(X0, 0, X1, 0); g.addColorStop(0, C(0)); g.addColorStop(0.62, C(1)); g.addColorStop(1, C(2));
      // light round the filled part
      for (const [w, a] of [[11, 0.05], [7, 0.08], [3.6, 0.13]]) { bar(X0, e, w); x.globalAlpha = Math.min(1, a * (0.9 + 1.7 * live + 0.5 * f * beat)) * flick; x.fillStyle = g; x.fill(); } x.globalAlpha = flick; bar(X0, e); x.fillStyle = g; x.fill();
      // lightning inside it, redrawn twenty times a second
      this.tt -= dt; if (this.tt <= 0) { this.tt = lerp(0.085, 0.035, Math.min(1, q + u)); this.thread = []; const len = e - X0; for (let i = 0; i < 2 + (q > 0.1 ? 2 : 0); i++) { const a = X0 + R() * len * 0.4, b = a + (e - a) * (0.55 + R() * 0.45); this.thread.push(this.jag(a, lerp(Y0, Y1, 0.3 + R() * 0.4), b, lerp(Y0, Y1, 0.3 + R() * 0.4), 5, Math.max(3, Math.round((b - a) / 11)))); } }
      x.save(); bar(X0, e); x.clip(); for (const L of this.thread) this.line(x, L, 0.9, C(3), C(4), (0.45 + 0.55 * live) * flick); x.restore();
      // the bright end
      const tip = 10 + 9 * live + 3 * beat * live, r = x.createRadialGradient(e, 52, 0, e, 52, tip); r.addColorStop(0, C(4, 0.95)); r.addColorStop(0.3, C(3, 0.6)); r.addColorStop(1, C(0, 0)); x.globalAlpha = (0.55 + 0.45 * live) * flick; x.fillStyle = r; x.fillRect(e - tip, 52 - tip, tip * 2, tip * 2); x.globalAlpha = flick; x.lineWidth = 1.8; x.strokeStyle = C(4); x.beginPath(); x.moveTo(e + SK * 0.5, Y0 - 1); x.lineTo(e - SK * 0.5, Y1 + 1); x.stroke();
      // arcs and sparks leaving it
      const rate = f * 9 + q * 34 + u * 46; this.wait -= dt * rate; while (this.wait < 0 && this.bolts.length < 26) { this.wait += 0.6 + R() * 0.8; this.arc(q > 0.1 && R() < 0.35 ? e : X0 + R() * (e - X0), 15 + 15 * q + 12 * u); } if (this.wait < 0) this.wait = 0;
      const S = this.sparks, m = (f * 16 + q * 90 + u * 110) * dt; for (let i = 0; i < m && S.length < 110; i++) if (R() < m - i) { const hot = q > 0.1 && R() < 0.6, px = hot ? e : X0 + R() * (e - X0), a = -Math.PI * (0.08 + R() * 0.84), s = (hot ? 45 : 12) + R() * (hot ? 95 : 26); S.push([px, R() < 0.75 ? Y0 : Y1, Math.cos(a) * s, Math.sin(a) * s * (R() < 0.8 ? 1 : -0.5), 0.25 + R() * 0.5, 0.7 + R() * 0.9]); }
    }
    for (let i = this.bolts.length - 1; i >= 0; i--) { const b = this.bolts[i]; b.t -= dt; if (b.t <= 0) { this.bolts.splice(i, 1); continue; } this.line(x, b.L, b.w, C(3), C(4), Math.min(1, (b.t / b.T) * 1.6)); }
    for (let i = this.sparks.length - 1; i >= 0; i--) { const p = this.sparks[i]; p[4] -= dt; if (p[4] <= 0) { this.sparks.splice(i, 1); continue; } p[0] += p[2] * dt; p[1] += p[3] * dt; p[2] *= 1 - dt * 2.2; p[3] += dt * 26; const a = Math.min(1, p[4] * 5), z = p[5]; x.globalAlpha = a * 0.3; x.fillStyle = C(3); x.beginPath(); x.arc(p[0], p[1], z * 2.6, 0, 7); x.fill(); x.globalAlpha = a; x.fillStyle = C(4); x.beginPath(); x.arc(p[0], p[1], z * 0.75, 0, 7); x.fill(); }
    x.restore(); x.font = '800 11.5px Overpass, "Segoe UI", sans-serif'; if ('letterSpacing' in x) x.letterSpacing = '1.6px'; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; const tx = X0 + 4, ty = Y0 - 8; x.globalAlpha = 1; x.lineJoin = 'round'; x.lineWidth = 3.4; x.strokeStyle = 'rgba(7,11,22,.7)'; x.strokeText('BOOST', tx, ty); x.fillStyle = live > 0.3 ? C(4) : C(2); x.fillText('BOOST', tx, ty); if ('letterSpacing' in x) x.letterSpacing = '0px';
  }
  line(x, L, w, glow, core, a) { const P = () => { x.beginPath(); x.moveTo(L[0][0], L[0][1]); for (let i = 1; i < L.length; i++) x.lineTo(L[i][0], L[i][1]); x.stroke(); }; x.lineJoin = 'miter'; x.lineCap = 'round'; x.strokeStyle = glow; x.globalAlpha = a * 0.16; x.lineWidth = w * 7; P(); x.globalAlpha = a * 0.4; x.lineWidth = w * 3; P(); x.strokeStyle = core; x.globalAlpha = a; x.lineWidth = w; P(); }
}
