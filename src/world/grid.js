// A street grid (the city and each village), straight unless it is given a bend. Pure functions so worker, physics and tests agree exactly.
import { Noise2, sat, smooth, hash2 } from '../math.js';
import { Site } from './site.js';

const wn = new Noise2(911);
export const CURB = 0.15, RC = 6; // curb height, block corner radius

const GRASS = { park: 1, park1: 1, houses: 1 };
export class Grid {
  constructor(o) {
    Object.assign(this, o);
    this.cs = Math.cos(o.ang || 0); this.sn = Math.sin(o.ang || 0);
    this.nu = this.U.length; this.nv = this.V.length;
    this.bw = this.nu - 1; this.bh = this.nv - 1;
    if (!this.lot) this.lot = new Int16Array(this.bw * this.bh).fill(-1); // block -> lot index
    if (!this.lots) this.lots = [];
    this.sites = (this.sites || []).map((q) => (q instanceof Site ? q : new Site(q))); // quarters with their own street pattern
    this.uR = Math.max(-this.U[0], this.U[this.nu - 1]); this.vR = Math.max(-this.V[0], this.V[this.nv - 1]);
  }
  // Superellipse radius: <1 inside the built-up area.
  rad(u, v) { if (this.rim) return Math.hypot(u, v) / this.rimAt(u, v); return Math.pow(Math.pow(Math.abs(u / this.uR), 3.2) + Math.pow(Math.abs(v / this.vR), 3.2), 1 / 3.2); }
  // A city without a street grid gives its outline as a distance from the centre for every direction
  rimAt(u, v) { const T = this.rim, n = T.length, a = (Math.atan2(v, u) / (2 * Math.PI) + 1) * n, i = Math.floor(a), t = a - i; return T[i % n] * (1 - t) + T[(i + 1) % n] * t; }
  off(u, v, o) {
    const A = this.warpAmp; if (!A) { o[0] = 0; o[1] = 0; return o; }
    const m = A * smooth(this.warpIn, this.warpIn + 900, Math.hypot(u, v));
    o[0] = m * wn.at(u / 1300 + 5.2, v / 1300 + this.seed); o[1] = m * wn.at(u / 1300 - 8.1, v / 1300 + 40 + this.seed); return o;
  }
  toWorld(u, v, o) {
    this.off(u, v, o); const a = u + o[0], b = v + o[1];
    o[0] = this.cx + this.cs * a - this.sn * b; o[1] = this.cz + this.sn * a + this.cs * b; return o;
  }
  toUV(x, z, o) {
    const dx = x - this.cx, dz = z - this.cz, a = this.cs * dx + this.sn * dz, b = -this.sn * dx + this.cs * dz;
    if (!this.warpAmp) { o[0] = a; o[1] = b; return o; }
    let u = a, v = b; for (let k = 0; k < 4; k++) { this.off(u, v, o); u = a - o[0]; v = b - o[1]; }
    o[0] = u; o[1] = v; return o;
  }
  // Steep towns give a height for every crossing: level at the crossing, an even slope between
  h(u, v) {
    if (this.ht) { const T = this.ht, x = Math.min(T.n - 3.001, Math.max(1, (u - T.u) / T.s + 1)), y = Math.min(T.m - 3.001, Math.max(1, (v - T.v) / T.s + 1)), i = x | 0, j = y | 0, a = x - i, b = y - j, a2 = a * a, a3 = a2 * a, b2 = b * b, b3 = b2 * b, c0 = (1 - 3 * a + 3 * a2 - a3) / 6, c1 = (4 - 6 * a2 + 3 * a3) / 6, c2 = (1 + 3 * a + 3 * a2 - 3 * a3) / 6, c3 = a3 / 6, A = T.T, R = (k) => A[k - 1] * c0 + A[k] * c1 + A[k + 1] * c2 + A[k + 2] * c3, o = j * T.n + i; return (R(o - T.n) * (1 - 3 * b + 3 * b2 - b3) + R(o) * (4 - 6 * b2 + 3 * b3) + R(o + T.n) * (1 + 3 * b + 3 * b2 - 3 * b3) + R(o + 2 * T.n) * b3) / 6; }
    if (this.hn) { const R = (A, W, x, n, o) => { let i = Math.min(n - 2, Math.max(0, this.find(A, x))), a = A[i], b = A[i + 1], l = b - a, t = Math.min(l, Math.max(0, x - a)), f0 = W[i] + 1, f1 = l - W[i + 1] - 1, e = 13, S = f1 - f0 - e; let k; if (t <= f0) k = 0; else if (t >= f1) k = 1; else { const q = t - f0; k = q < e ? (q * q) / (2 * e * S) : t > f1 - e ? 1 - ((f1 - t) * (f1 - t)) / (2 * e * S) : (q - e / 2) / S; } o[0] = i; o[1] = k; }, p = this._a || (this._a = [0, 0]), q = this._b || (this._b = [0, 0]); R(this.U, this.uw, u, this.nu, p); R(this.V, this.vw, v, this.nv, q); const H = this.hn, w = this.nu, o = q[0] * w + p[0], s = p[1], t = q[1]; return (H[o] * (1 - s) + H[o + 1] * s) * (1 - t) + (H[o + w] * (1 - s) + H[o + w + 1] * s) * t; }
    return this.h0 + this.gu * u + this.gv * v + this.amp * Math.sin(u / 390 + 1.3) * Math.sin(v / 440 + 0.4);
  }
  // Local heading of the +u axis after warping.
  yaw(u, v) { const a = [0, 0], b = [0, 0]; this.toWorld(u - 2, v, a); this.toWorld(u + 2, v, b); return Math.atan2(b[1] - a[1], b[0] - a[0]); }
  lotAt(i, j) { return i < 0 || j < 0 || i >= this.bw || j >= this.bh ? -1 : this.lot[j * this.bw + i]; }
  // Road segment existence. A road survives when it borders a block and is not swallowed by a merged lot.
  hasH(i, j) { if (this.free) return false; const a = this.lotAt(i, j - 1), b = this.lotAt(i, j); return i >= 0 && i < this.bw && (a >= 0 || b >= 0) && a !== b; }
  hasV(i, j) { if (this.free) return false; const a = this.lotAt(i - 1, j), b = this.lotAt(i, j); return j >= 0 && j < this.bh && (a >= 0 || b >= 0) && a !== b; }
  find(A, x) { let lo = 0, hi = A.length - 1; if (x < A[0]) return -1; if (x >= A[hi]) return hi; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A[m] <= x) lo = m; else hi = m; } return lo; }
  // Surface under (u,v): 0 none, 1 road, 2 sidewalk/yard slab, 3 water. Returns height via this.outY and lawns via this.outG.
  surf(u, v) {
    const y = this.h(u, v); this.outY = y;
    const i = this.find(this.U, u), j = this.find(this.V, v), L = this.lotAt(i, j);
    if (L >= 0) {
      const l = this.lots[L];
      if (u > l.u0 && u < l.u1 && v > l.v0 && v < l.v1) {
        if (l.site !== undefined) { const k = this.sites[l.site].at(u, v); if (k < 0) return 0; if (!k) return 1; if (k === 3) return 3; this.outY = y + CURB + this.sites[l.site].up; this.outLot = L; this.outG = k === 2; return 2; }
        const r = l.rc, dx = Math.max(l.u0 + r - u, u - (l.u1 - r), 0), dy = Math.max(l.v0 + r - v, v - (l.v1 - r), 0);
        if (dx * dx + dy * dy <= r * r || dx === 0 || dy === 0) { this.outY = y + CURB; this.outLot = L; const q = this.majors ? 4.5 : 2.6; this.outG = !!GRASS[l.type] && u > l.u0 + q && u < l.u1 - q && v > l.v0 + q && v < l.v1 - q; return 2; }
      }
      return 1;
    }
    for (let k = 0; k < 2; k++) { const ii = i + k; if (ii >= 0 && ii < this.nu && Math.abs(u - this.U[ii]) <= this.uw[ii] && (this.hasV(ii, j) || this.hasV(ii, j - 1) && v - this.V[j] < 11)) return 1; }
    for (let k = 0; k < 2; k++) { const jj = j + k; if (jj >= 0 && jj < this.nv && Math.abs(v - this.V[jj]) <= this.vw[jj] && (this.hasH(i, jj) || this.hasH(i - 1, jj) && u - this.U[i] < 11)) return 1; }
    return 0;
  }
  // The same, eased into the road's own height y over the last few metres before the streets end
  roadB(x, z, y) { const q = this.roadY(x, z); if (q === null) return y; const o = this._r, d = Math.min(o[0] - this.U[0] + this.uw[0], this.U[this.nu - 1] + this.uw[this.nu - 1] - o[0], o[1] - this.V[0] + this.vw[0], this.V[this.nv - 1] + this.vw[this.nv - 1] - o[1]); return d > 22 ? q : y + (q - y) * smooth(0, 22, d); }
  // Height of a racing road laid over these streets, or null away from them. It rises over kerbs where it leaves the street.
  roadY(x, z) {
    const o = this._r || (this._r = [0, 0]); this.toUV(x, z, o); const u = o[0], v = o[1], a = this.uw[0], b = this.vw[0]; if (u < this.U[0] - a || u > this.U[this.nu - 1] + a || v < this.V[0] - b || v > this.V[this.nv - 1] + b) return null;
    const l = this.lots[0]; let k = 0; if (l && l.crooked) { const d = Math.max(l.u0 - u, u - l.u1, l.v0 - v, v - l.v1); k = 0.17 * smooth(5, 0.6, d); } return this.h(u, v) + 0.06 + k;
  }
  // Which signal phase offset a node uses (seconds).
  phase(i, j) { return (i * 3.5 + j * 5) % 26; }
}
// Fixed 26 s cycle shared by AI, lamps (GLSL mirrors this) and HUD. axis 0 = u roads, 1 = v roads. 0 red,1 amber,2 green
export function signal(t, off, axis) {
  let p = (t + off + (axis ? 13 : 0)) % 26; if (p < 0) p += 26;
  return p < 9.5 ? 2 : p < 11.8 ? 1 : 0;
}
export const gridHash = hash2;
export const satu = sat;
