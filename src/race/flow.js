// Traffic on a racing road. Every car keeps its lane and speed, so its place depends only on the clock: each run meets the same traffic.

import { Traffic, COL } from '../game/traffic.js';
import { rng, clamp } from '../math.js';

const MIX = ['t_sedan', 't_suv', 't_van', 'gti', 't_truck', 't_sedan', 'rs6', 't_suv', 't_van', 'm4'];
export class Flow {
  // on: 0 keeps the road empty
  constructor(fleet, world, on) {
    this.world = world; this.fleet = fleet; this.cars = []; this.loose = []; this.all = []; this.max = 0; this.on = !!on; this.own = null; this.vis = null; this.road = world.lines[0]; if (!on) return;
    const L = this.road, r = rng(4099), W = 2 * L.hw - 1.1, n = Math.floor(W / 3.45 + 0.3), w = W / n; for (let l = 0; l < n; l++) { const v = 19 + (n - 1 - l) * 3.2, gap = 250 + 60 * n; for (let s = r() * 200 + l * 60; s < L.len - 60; s += gap * (0.6 + r() * 0.8)) { const id = v < 21 && r() < 0.35 ? 't_truck' : MIX[(r() * MIX.length) | 0]; this.all.push({ id, s0: s, v, lat: L.hw - 0.55 - w * (l + 0.5), roll: r() * 6, brk: 0, sf: 0, sl: 0, col: COL[(r() * COL.length) | 0], arc: null, sig: 0, togo: 1e3, turn: 0, lane: l }); } }
  }
  reset() { this.cars = []; this.loose = []; for (const c of this.all) { c.out = false; c.nm = 0; } }
  teleported() {}
  nearPark() {}
  drop(c) { c.out = true; const i = this.cars.indexOf(c); if (i >= 0) this.cars.splice(i, 1); }
  // Point on the road: [x, y, z, forward x, forward z, slope]
  pt(s, lat, o) { const L = this.road, P = L.p, n = P.length / 4, f = s / L.step, i = Math.floor(f), t = f - i, a = (L.closed ? (i + n) % n : clamp(i, 0, n - 2)) * 4, b = (L.closed ? (i + 1 + n) % n : clamp(i + 1, 1, n - 1)) * 4, dx = P[b] - P[a], dz = P[b + 2] - P[a + 2], l = Math.hypot(dx, dz) || 1; o[3] = dx / l; o[4] = dz / l; o[5] = (P[b + 1] - P[a + 1]) / l; o[0] = P[a] + dx * t - o[4] * lat; o[1] = P[a + 1] + (P[b + 1] - P[a + 1]) * t; o[2] = P[a + 2] + dz * t + o[3] * lat; return o; }
  // t: race clock in seconds; clear: road kept free ahead of the start
  update(dt, t, at) {
    if (!this.on) return; const L = this.road, o = this.o || (this.o = [0, 0, 0, 0, 0, 0]), run = L.closed ? L.len : L.len - 60; this.cars.length = 0;
    for (const c of this.all) { if (c.out) continue; let s = c.s0 + c.v * t; const lap = Math.floor(s / run); s -= lap * run; if (!lap && c.s0 > 20 && c.s0 < 230) continue; let d = s - at; if (L.closed) d -= Math.round(d / L.len) * L.len; if (d < -160 || d > 1300) continue; if (!L.closed && s > run - 90) continue; this.pt(s, c.lat, o); c.x = o[0]; c.y = o[1]; c.z = o[2]; c.yaw = Math.atan2(o[3], o[4]); c.sf = o[5]; c.roll = (c.roll + (c.v * dt) / 0.33) % 6.2832; const S = this.fleet.models[c.id]; if (!S) continue; c.S = S.S; c.L = S.S.L; this.cars.push(c); }
    for (const b of this.loose) this.slide(b, dt); if (this.loose.length > 12) this.loose.shift();
  }
}
for (const k of ['near', 'knock', 'slide', 'render']) Flow.prototype[k] = Traffic.prototype[k];

