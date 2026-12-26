// Procedural coachwork. A car is a set of real-world dimensions and curves: a perimeter loft for the sides, a height
// field for hood and deck, a second loft for the greenhouse, and features cut exactly into those surfaces.
// Authoring frame: x rearward from the nose, y up from the ground, z sideways (only z >= 0 is modelled, then mirrored).
import { Geo, clamp, sat, lerp, smooth, TAU } from '../math.js';

// name: [r, g, b, roughness, metalness, light channel, type]   (linear colour)
// types: 0 plain 1 paint 2 accent 3 carbon 4 grille mesh 5 clear lens 6 tail lens 7 tyre 8 rim 9 caliper 10 cabin trim 11 plate 12 window 13 brake disc 14 louvre 15 screen
// channels: 1 headlight 2 daytime light 3 tail+brake 4 brake only 5 left indicator 6 right indicator 7 reverse 8 dash
export const MAT = {
  p: [1, 1, 1, 0.3, 0, 0, 1], q: [1, 1, 1, 0.3, 0, 0, 2], k: [0.008, 0.008, 0.009, 0.12, 0, 0, 0], m: [0.016, 0.016, 0.017, 0.62, 0, 0, 0], g: [0.004, 0.004, 0.004, 0.9, 0, 0, 0], c: [0.02, 0.02, 0.022, 0.32, 0, 0, 3],
  x: [0.012, 0.012, 0.013, 0.5, 0.3, 0, 4], v: [0.014, 0.014, 0.015, 0.5, 0.2, 0, 14], h: [0.05, 0.052, 0.056, 0.3, 0.7, 0, 0], H: [0.9, 0.93, 1, 0.1, 0.2, 1, 0], D: [0.85, 0.9, 1, 0.15, 0, 2, 0], t: [0.32, 0.006, 0.008, 0.12, 0, 3, 6], T: [0.1, 0.003, 0.004, 0.12, 0, 0, 6], B: [0.32, 0.008, 0.008, 0.15, 0, 4, 6],
  o: [0.75, 0.22, 0.02, 0.2, 0, 5, 0], w: [0.75, 0.77, 0.8, 0.15, 0.1, 7, 0], s: [0.78, 0.79, 0.8, 0.12, 1, 0, 0], a: [0.42, 0.43, 0.45, 0.35, 1, 0, 0], u: [0.15, 0.15, 0.16, 0.4, 1, 0, 0], i: [0.05, 0.048, 0.047, 0.72, 0, 0, 10], j: [0.1, 0.095, 0.09, 0.68, 0, 0, 10], l: [0.62, 0.63, 0.62, 0.5, 0, 0, 11], L: [1, 1, 1, 0.05, 0, 0, 5], W: [0.02, 0.025, 0.028, 0.04, 0, 0, 12], n: [0.02, 0.05, 0.08, 0.2, 0, 8, 15], y: [0.012, 0.012, 0.013, 0.85, 0, 0, 7], r: [1, 1, 1, 0.3, 0.9, 0, 8], b: [1, 1, 1, 0.4, 0, 0, 9], e: [0.3, 0.3, 0.31, 0.35, 0.95, 0, 13], z: [0.7, 0.25, 0.05, 0.3, 1, 0, 0], G: [0.6, 0.42, 0.12, 0.3, 1, 0, 0],
};

// ------------------------------------------------------------------ curves
export function pchip(P) {
  if (typeof P === 'number') return () => P; const n = P.length; if (n === 1) return () => P[0][1];
  const d = [], m = []; for (let i = 0; i < n - 1; i++) d[i] = (P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0]);
  m[0] = d[0]; m[n - 1] = d[n - 2]; for (let i = 1; i < n - 1; i++) { const a = d[i - 1], b = d[i]; if (a * b <= 0) m[i] = 0; else { const h0 = P[i][0] - P[i - 1][0], h1 = P[i + 1][0] - P[i][0], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; m[i] = (w1 + w2) / (w1 / a + w2 / b); } }
  return (x) => { if (x <= P[0][0]) return P[0][1]; if (x >= P[n - 1][0]) return P[n - 1][1]; let i = 0; while (x > P[i + 1][0]) i++; const h = P[i + 1][0] - P[i][0], t = (x - P[i][0]) / h, t2 = t * t, t3 = t2 * t; return P[i][1] * (2 * t3 - 3 * t2 + 1) + m[i] * h * (t3 - 2 * t2 + t) + P[i + 1][1] * (3 * t2 - 2 * t3) + m[i + 1] * h * (t3 - t2); };
}
const soft = (f, r) => (r ? (x) => (f(x - r) + f(x - r * 0.5) * 2 + f(x) * 2 + f(x + r * 0.5) * 2 + f(x + r)) / 8 : f);
const cr = (a, b, c, d, t) => { const t2 = t * t, t3 = t2 * t; return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3); };
// Spline through control rows (each an array of numbers) with uniform parameter; `mir` mirrors the end tangents across z = 0.
function rowSpline(C, mir) {
  const n = C.length, g = (i) => { if (i < 0) { const p = C[Math.min(n - 1, -i)]; return mir ? p.map((v, k) => (k === mir ? -v : v)) : C[0].map((v, k) => 2 * v - p[k]); } if (i >= n) { const p = C[2 * n - 2 - i]; return mir ? p.map((v, k) => (k === mir ? -v : v)) : C[n - 1].map((v, k) => 2 * v - p[k]); } return C[i]; };
  return (u) => { const i = clamp(Math.floor(u), 0, n - 2), t = u - i, a = g(i - 1), b = C[i], c = C[i + 1], d = g(i + 2); return b.map((v, k) => cr(a[k], v, c[k], d[k], t)); };
}
// Plan outline: centripetal spline through [x, z] points, resampled with more points in tight corners.
function outline(ctrl, n, sm = 3) {
  const m = ctrl.length, g = (i) => (i < 0 ? [ctrl[-i][0], -ctrl[-i][1]] : i >= m ? [ctrl[2 * m - 2 - i][0], -ctrl[2 * m - 2 - i][1]] : ctrl[i]); let P = [];
  for (let i = 0; i < m - 1; i++) { const a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2), k = (p, q) => Math.max(1e-4, Math.pow(Math.hypot(p[0] - q[0], p[1] - q[1]), 0.5)); const t0 = 0, t1 = t0 + k(a, b), t2 = t1 + k(b, c), t3 = t2 + k(c, d), S = 24; for (let j = 0; j < S; j++) { const t = lerp(t1, t2, j / S), o = [0, 0]; for (let e = 0; e < 2; e++) { const A1 = ((t1 - t) * a[e] + (t - t0) * b[e]) / (t1 - t0), A2 = ((t2 - t) * b[e] + (t - t1) * c[e]) / (t2 - t1), A3 = ((t3 - t) * c[e] + (t - t2) * d[e]) / (t3 - t2), B1 = ((t2 - t) * A1 + (t - t0) * A2) / (t2 - t0), B2 = ((t3 - t) * A2 + (t - t1) * A3) / (t3 - t1); o[e] = ((t2 - t) * B1 + (t - t1) * B2) / (t2 - t1); } P.push(o); } } P.push(ctrl[m - 1].slice());
  for (let q = 0; q < sm; q++) { const N = P.length, Q = P.map((p, i) => { const a = i ? P[i - 1] : [P[1][0], -P[1][1]], b = i < N - 1 ? P[i + 1] : [P[N - 2][0], -P[N - 2][1]]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; }); P = Q; } P[0][1] = 0; P[P.length - 1][1] = 0;
  const N = P.length, s = [0], c = [0]; for (let i = 1; i < N; i++) { const ds = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); s[i] = s[i - 1] + ds; const j = Math.min(N - 1, i + 1), a = Math.atan2(P[i][1] - P[i - 1][1], P[i][0] - P[i - 1][0]), b = Math.atan2(P[j][1] - P[i][1], P[j][0] - P[i][0]); c[i] = c[i - 1] + ds + Math.min(0.14, Math.abs(j > i ? b - a : 0) * 0.55); }
  const out = []; let k = 0; for (let i = 0; i < n; i++) { const t = (c[N - 1] * i) / (n - 1); while (k < N - 2 && c[k + 1] < t) k++; const f = sat((t - c[k]) / (c[k + 1] - c[k] || 1)); out.push([lerp(P[k][0], P[k + 1][0], f), lerp(P[k][1], P[k + 1][1], f), lerp(s[k], s[k + 1], f)]); }
  for (let i = 0; i < n; i++) { const a = out[Math.max(0, i - 1)], b = out[Math.min(n - 1, i + 1)]; let tx = b[0] - a[0], tz = b[1] - a[1]; if (i === 0) tx = 0; if (i === n - 1) { tx = 0; tz = -1; } const l = Math.hypot(tx, tz) || 1; out[i].push(-tz / l, tx / l); } return out; // x z s nx nz
}

// ------------------------------------------------------------------ 2D polygons
const area = (P) => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
export function earclip(P) {
  const I = P.map((_, i) => i), T = []; if (area(P) < 0) I.reverse(); let guard = 0; const X = (a, b, c) => (P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[b][1] - P[a][1]) * (P[c][0] - P[a][0]);
  while (I.length > 3 && guard++ < 2000) { let done = false, bi = -1, bv = 1e9; for (let i = 0; i < I.length; i++) { const a = I[(i + I.length - 1) % I.length], b = I[i], c = I[(i + 1) % I.length]; const x = X(a, b, c); if (x <= 1e-10) { if (Math.abs(x) <= 1e-10) { I.splice(i, 1); done = true; bi = -1; break; } continue; } let ok = true; for (const q of I) if (q !== a && q !== b && q !== c && X(a, b, q) >= -1e-12 && X(b, c, q) >= -1e-12 && X(c, a, q) >= -1e-12) { ok = false; break; } if (ok) { const d = Math.hypot(P[a][0] - P[c][0], P[a][1] - P[c][1]); if (d < bv) { bv = d; bi = i; } } } if (bi >= 0) { T.push([I[(bi + I.length - 1) % I.length], I[bi], I[(bi + 1) % I.length]]); I.splice(bi, 1); done = true; } if (!done) break; }
  if (I.length === 3) T.push(I.slice()); return T;
}
// Rounds polygon corners with short arcs.
export function rounded(P, r, seg = 3) {
  if (!r) return P; const n = P.length, out = []; for (let i = 0; i < n; i++) { const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n], R = b[2] ?? r; if (R <= 0) { out.push([b[0], b[1]]); continue; } const la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), d = Math.min(R, la * 0.48, lc * 0.48), p = [b[0] + ((a[0] - b[0]) * d) / la, b[1] + ((a[1] - b[1]) * d) / la], q = [b[0] + ((c[0] - b[0]) * d) / lc, b[1] + ((c[1] - b[1]) * d) / lc]; for (let k = 0; k <= seg; k++) { const t = k / seg, u = 1 - t; out.push([u * u * p[0] + 2 * u * t * b[0] + t * t * q[0], u * u * p[1] + 2 * u * t * b[1] + t * t * q[1]]); } } return out;
}
export const smoothPoly = (P, k = 4) => { const n = P.length, o = []; for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n], d = P[(i + 2) % n], t = j / k; o.push([cr(a[0], b[0], c[0], d[0], t), cr(a[1], b[1], c[1], d[1], t)]); } return o; };
export const oval = (x, y, rx, ry = rx, a = 0, n = 24, e = 2) => Array.from({ length: n }, (_, i) => { const t = (i / n) * TAU, c = Math.cos(t), s = Math.sin(t), X = Math.sign(c) * Math.pow(Math.abs(c), 2 / e) * rx, Y = Math.sign(s) * Math.pow(Math.abs(s), 2 / e) * ry; return [x + X * Math.cos(a) - Y * Math.sin(a), y + X * Math.sin(a) + Y * Math.cos(a)]; });
// Moves polygon edges inward by d.
export function inset(P, d) { const n = P.length, s = area(P) > 0 ? 1 : -1; return P.map((b, i) => { const a = P[(i + n - 1) % n], c = P[(i + 1) % n]; let ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1]; const lu = Math.hypot(ux, uy) || 1, lv = Math.hypot(vx, vy) || 1; ux /= lu; uy /= lu; vx /= lv; vy /= lv; const nx = -(uy + vy) * s, ny = (ux + vx) * s, l = Math.hypot(nx, ny) || 1, k = d / Math.max(0.35, l / 2); return [b[0] + (nx / l) * k, b[1] + (ny / l) * k]; }); }
const strokePieces = (P, w, closed) => { const o = [], n = P.length; for (let i = 0; i < (closed ? n : n - 1); i++) { const a = P[i], b = P[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < 1e-6) continue; const nx = (-dy / l) * w * 0.5, ny = (dx / l) * w * 0.5, ex = (dx / l) * w * 0.3, ey = (dy / l) * w * 0.3; o.push([[a[0] - nx - ex, a[1] - ny - ey], [b[0] - nx + ex, b[1] - ny + ey], [b[0] + nx + ex, b[1] + ny + ey], [a[0] + nx - ex, a[1] + ny - ey]]); } return o; };

// ------------------------------------------------------------------ mesh under construction
const mixV = (a, b, t) => { const o = new Array(8); for (let i = 0; i < 8; i++) o[i] = a[i] + (b[i] - a[i]) * t; return o; };
const DIR = { S: [0, 0, 1], F: [-1, 0, 0], R: [1, 0, 0], T: [0, 1, 0], N: [0, -1, 0] };
export class Coach {
  constructor() { this.t = []; this.gl = []; this.sMax = 0; this.miss = []; }
  tri(a, b, c, m, p, l = 0, M = 1) { this.t.push({ v: [a, b, c], m, p, l, M }); }
  // Welds coincident points and averages face normals. `list` holds [a,b,c] vertex triples.
  static normals(list) {
    const H = new Map(), key = (v) => `${Math.round(v[0] * 4000)},${Math.round(v[1] * 4000)},${Math.round(v[2] * 4000)}`;
    for (const [a, b, c] of list) { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2], n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; for (const v of [a, b, c]) { const k = key(v); let e = H.get(k); if (!e) H.set(k, (e = [0, 0, 0, []])); e[0] += n[0]; e[1] += n[1]; e[2] += n[2]; e[3].push(v); } }
    for (const e of H.values()) { const z0 = Math.abs(e[3][0][2]) < 1e-5; if (z0) e[2] = 0; const l = Math.hypot(e[0], e[1], e[2]) || 1; for (const v of e[3]) { v[3] = e[0] / l; v[4] = e[1] / l; v[5] = e[2] / l; } }
  }
  coord(w) { const M = this.sMax; return w === 'S' ? (v) => [v[0], v[1]] : w === 'F' || w === 'R' ? (v) => [v[2], v[1]] : w === 'T' || w === 'N' ? (v) => [v[0], v[2]] : w === 'V' ? (v) => [M - v[6], v[1]] : w === 'U' ? (v) => [v[6], v[1]] : (v) => [v[6], v[7]]; }
  // Cut a region into the skin. o: {d inset depth, w wall material, lens, lock, c cabin, th normal threshold, lim [x0,x1], pieces, del, dir}
  cut(view, mat, P, o = {}) {
    const pc = this.coord(view), pieces = (o.pieces || earclip(P).map((t) => t.map((i) => P[i]))).map((q) => { const s = area(q) < 0 ? q.slice().reverse() : q; let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const p of s) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); } return { s, a, b, c, d }; });
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of pieces) { x0 = Math.min(x0, p.a); y0 = Math.min(y0, p.b); x1 = Math.max(x1, p.c); y1 = Math.max(y1, p.d); }
    const dv = DIR[view], th = o.th ?? 0.16, dep = o.d || 0, off = o.dir || (dv ? dv.map((q) => -q) : null), nt = [], moved = new Map(), W = o.w || (mat === 'p' ? 'p' : 'm'), lim = o.lim, parts = o.c === 1 || view === 'C' ? 4 : o.c === 2 ? 7 : view === 'U' || view === 'V' ? 1 : 3; let hits = 0;
    const edgeOn = (p, q) => { const n = P.length; for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < 1e-9) continue; const d1 = Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / l, d2 = Math.abs((q[0] - a[0]) * dy - (q[1] - a[1]) * dx) / l; if (d1 > 1e-6 || d2 > 1e-6) continue; const t1 = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l, t2 = ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l; if (t1 > -1e-5 && t2 > -1e-5 && t1 < l + 1e-5 && t2 < l + 1e-5) return true; } return false; };
    for (const T of this.t) {
      if (T.l || !((parts >> T.p) & 1)) { nt.push(T); continue; }
      const [A, B, C] = T.v; if (dv && dv[0] * (A[3] + B[3] + C[3]) + dv[1] * (A[4] + B[4] + C[4]) + dv[2] * (A[5] + B[5] + C[5]) < th * 3) { nt.push(T); continue; }
      if (lim && (A[0] < lim[0] || A[0] > lim[1])) { nt.push(T); continue; }
      const a = pc(A), b = pc(B), c = pc(C), mx0 = Math.min(a[0], b[0], c[0]), mx1 = Math.max(a[0], b[0], c[0]), my0 = Math.min(a[1], b[1], c[1]), my1 = Math.max(a[1], b[1], c[1]); if (mx1 < x0 || mx0 > x1 || my1 < y0 || my0 > y1) { nt.push(T); continue; }
      let rest = [[[A, a], [B, b], [C, c]]], ins = [];
      for (const pcz of pieces) {
        if (mx1 < pcz.a || mx0 > pcz.c || my1 < pcz.b || my0 > pcz.d) continue; const nr = [];
        for (const poly of rest) { let cur = poly; const outs = []; const S = pcz.s; for (let i = 0; i < S.length && cur; i++) { const p = S[i], q = S[(i + 1) % S.length], ex = q[0] - p[0], ey = q[1] - p[1], el = Math.hypot(ex, ey) || 1, I = [], O = []; let ni = 0, no = 0; const D = cur.map((v) => (ex * (v[1][1] - p[1]) - ey * (v[1][0] - p[0])) / el); for (let k = 0; k < cur.length; k++) { const k2 = (k + 1) % cur.length, d0 = D[k], d1 = D[k2]; if (d0 >= -1e-7) { I.push(cur[k]); if (d0 > 1e-7) ni++; } if (d0 <= 1e-7) { O.push(cur[k]); if (d0 < -1e-7) no++; } if ((d0 > 1e-7 && d1 < -1e-7) || (d0 < -1e-7 && d1 > 1e-7)) { const t = d0 / (d0 - d1), v = mixV(cur[k][0], cur[k2][0], t), w = [v, [lerp(cur[k][1][0], cur[k2][1][0], t), lerp(cur[k][1][1], cur[k2][1][1], t)]]; I.push(w); O.push(w); } } if (no && O.length > 2) outs.push(O); cur = ni && I.length > 2 ? I : null; }
          if (cur) { ins.push(cur); nr.push(...outs); } else nr.push(poly); }
        rest = nr;
      }
      if (!ins.length) { nt.push(T); continue; } hits++;
      const fan = (poly, f) => { for (let k = 1; k < poly.length - 1; k++) f(poly[0], poly[k], poly[k + 1]); };
      for (const r of rest) fan(r, (u, v, w) => nt.push({ ...T, v: [u[0], v[0], w[0]] }));
      for (const r of ins) {
        if (o.lens) fan(r, (u, v, w) => this.gl.push({ v: [u[0], v[0], w[0]], m: o.lens, p: 9, l: 1, M: 1 }));
        const mv = (v) => { if (!dep) return v; let q = moved.get(v); if (!q) { q = v.slice(); const dd = off || [-v[3], -v[4], -v[5]], sg = dep; if (o.z !== undefined) q[2] = Math.min(q[2], o.z); else for (let e = 0; e < 3; e++) q[e] += dd[e] * sg; moved.set(v, q); } return q; };
        if (!o.del) fan(r, (u, v, w) => (mat === 'W' ? this.gl : nt).push({ v: [mv(u[0]), mv(v[0]), mv(w[0])], m: mat, p: T.p, l: o.lock || mat === 'W' ? 1 : 0, M: 1 }));
        if (dep && !o.nw) for (let k = 0; k < r.length; k++) { const u = r[k], v = r[(k + 1) % r.length]; if (!edgeOn(u[1], v[1])) continue; if (dv && view !== 'S' && view !== 'C' && Math.abs(u[0][2]) < 1e-4 && Math.abs(v[0][2]) < 1e-4) continue; const a0 = u[0], b0 = v[0], a1 = mv(a0), b1 = mv(b0), e = [b0[0] - a0[0], b0[1] - a0[1], b0[2] - a0[2]], h = [a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]]; let n = [e[1] * h[2] - e[2] * h[1], e[2] * h[0] - e[0] * h[2], e[0] * h[1] - e[1] * h[0]]; const l = Math.hypot(...n); if (l < 1e-10) continue; let cx = 0, cy = 0, cz = 0; for (const q of r) { cx += q[0][0]; cy += q[0][1]; cz += q[0][2]; } const s = (n[0] * (cx / r.length - a0[0]) + n[1] * (cy / r.length - a0[1]) + n[2] * (cz / r.length - a0[2])) * (dep > 0 ? 1 : -1) >= 0 ? 1 / l : -1 / l; n = n.map((q) => q * s); const mk = (p) => [p[0], p[1], p[2], n[0], n[1], n[2], p[6], p[7]]; const q0 = mk(a0), q1 = mk(b0), q2 = mk(b1), q3 = mk(a1); nt.push({ v: [q0, q1, q2], m: W, p: 9, l: 1, M: 1 }, { v: [q0, q2, q3], m: W, p: 9, l: 1, M: 1 }); }
      }
    }
    this.t = nt; if (!hits && !o.quiet) this.miss.push(`${view}:${mat}@${P ? P[0].map((q) => q.toFixed(2)) : ''}`); return this;
  }
  gap(view, P, o = {}) { return this.cut(view, o.m || 'g', null, { pieces: strokePieces(P, o.g || 0.006, o.cl), quiet: 1, th: 0.1, lock: 1, ...o }); }

  // ---- free-standing parts
  // Lofts closed rings of points [x,y,z]; normals smoothed under ~40 degrees.
  loft(R, m, { cap = 3, M = 1, flat = 0, open = 0 } = {}) {
    const n = R[0].length, F = [], N = new Map(); const add = (a, b, c, d) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; let q = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], q2 = [w[1] * v[2] - w[2] * v[1], w[2] * v[0] - w[0] * v[2], w[0] * v[1] - w[1] * v[0]]; q = q.map((e, i) => e + q2[i]); const l = Math.hypot(...q) || 1; return q.map((e) => e / l); };
    const fn = []; for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < (open ? n - 1 : n); i++) { const k = (i + 1) % n; fn.push({ q: [R[j][i], R[j][k], R[j + 1][k], R[j + 1][i]], n: add(R[j][i], R[j][k], R[j + 1][k], R[j + 1][i]) }); }
    for (const f of fn) for (const p of f.q) { let e = N.get(p); if (!e) N.set(p, (e = [])); e.push(f.n); }
    let ax = 0, cen = [0, 0, 0], ct = 0; for (const r of R) for (const p of r) { cen[0] += p[0]; cen[1] += p[1]; cen[2] += p[2]; ct++; } cen = cen.map((q) => q / ct); for (const f of fn) { const c = f.q.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4, s[2] + p[2] / 4], [0, 0, 0]); ax += (f.n[0] * (c[0] - cen[0]) + f.n[1] * (c[1] - cen[1]) + f.n[2] * (c[2] - cen[2])); } const sg = open ? 1 : ax >= 0 ? 1 : -1;
    for (const f of fn) { const vs = f.q.map((p) => { let s = [0, 0, 0]; if (flat) s = f.n; else for (const q of N.get(p)) if (q[0] * f.n[0] + q[1] * f.n[1] + q[2] * f.n[2] > 0.72) { s[0] += q[0]; s[1] += q[1]; s[2] += q[2]; } const l = (Math.hypot(...s) || 1) * sg; return [p[0], p[1], p[2], s[0] / l, s[1] / l, s[2] / l, 0, 0]; }); this.tri(vs[0], vs[1], vs[2], m, 9, 1, M); this.tri(vs[0], vs[2], vs[3], m, 9, 1, M); }
    for (const [bit, r, o] of [[1, R[0], R[1]], [2, R[R.length - 1], R[R.length - 2]]]) if (cap & bit) { const c = r.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n], [0, 0, 0]), oc = o.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n], [0, 0, 0]); let q = [0, 0, 0]; for (let i = 0; i < n; i++) { const a = r[i], b = r[(i + 1) % n]; q[0] += (a[1] - b[1]) * (a[2] + b[2]); q[1] += (a[2] - b[2]) * (a[0] + b[0]); q[2] += (a[0] - b[0]) * (a[1] + b[1]); } let l = Math.hypot(...q) || 1; if (q[0] * (c[0] - oc[0]) + q[1] * (c[1] - oc[1]) + q[2] * (c[2] - oc[2]) < 0) l = -l; q = q.map((e) => e / l); const ap = Math.abs(q[0]) > Math.abs(q[1]) && Math.abs(q[0]) > Math.abs(q[2]) ? [1, 2] : Math.abs(q[1]) > Math.abs(q[2]) ? [0, 2] : [0, 1]; const V = r.map((p) => [p[0], p[1], p[2], q[0], q[1], q[2], 0, 0]); for (const t of earclip(r.map((p) => [p[ap[0]], p[ap[1]]]))) this.tri(V[t[0]], V[t[1]], V[t[2]], m, 9, 1, M); }
    return this;
  }
  // Extrudes a 2D outline. plane S: [x,y] along z; T: [x,z] along y; F: [z,y] along x.
  ext(plane, P, a, b, m, o = {}) { const f = plane === 'S' ? (p, q) => [p[0], p[1], q] : plane === 'T' ? (p, q) => [p[0], q, p[1]] : (p, q) => [q, p[1], p[0]], e = o.bev || 0; const R = []; if (e) { const Q = inset(P, e), s = Math.sign(b - a); R.push(Q.map((p) => f(p, a)), P.map((p) => f(p, a + e * s)), P.map((p) => f(p, b - e * s)), Q.map((p) => f(p, b))); } else R.push(P.map((p) => f(p, a)), P.map((p) => f(p, b))); return this.loft(R, m, o); }
  box(x, y, z, sx, sy, sz, m, o = {}) { const b = o.bev ?? Math.min(sx, sy, sz) * 0.18; return this.ext('S', rounded([[x - sx / 2, y - sy / 2], [x + sx / 2, y - sy / 2], [x + sx / 2, y + sy / 2], [x - sx / 2, y + sy / 2]], b * 1.5, 2), z - sz / 2, z + sz / 2, m, { bev: b, ...o }); }
  tube(P, r, m, o = {}) { const n = o.n || 8, R = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)]; let d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l = Math.hypot(...d) || 1; d = d.map((q) => q / l); const up = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; let u = [up[1] * d[2] - up[2] * d[1], up[2] * d[0] - up[0] * d[2], up[0] * d[1] - up[1] * d[0]]; const ul = Math.hypot(...u); u = u.map((q) => q / ul); const v = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], rr = Array.isArray(r) ? r[i] : r, k = o.k || 1; return Array.from({ length: n }, (_, j) => { const t = (j / n) * TAU, c = Math.cos(t) * rr, s = Math.sin(t) * rr * k; return [p[0] + u[0] * c + v[0] * s, p[1] + u[1] * c + v[1] * s, p[2] + u[2] * c + v[2] * s]; }); }); return this.loft(R, m, o); }
  // Superellipsoid, handy for mirrors, headrests, scoops.
  blob(x, y, z, rx, ry, rz, m, { e = 2.6, n = 14, k = 9, M = 1, sweep = 0, lift = 0, x0 = -1, x1 = 1 } = {}) { const R = []; for (let i = 0; i <= k; i++) { const u = lerp(x0, x1, i / k) * 0.999, h = Math.pow(1 - Math.pow(Math.abs(u), e), 1 / e); R.push(oval(0, 0, rz * h + 1e-4, ry * h + 1e-4, 0, n, e).map((p) => [x + u * rx + sweep * p[0], y + p[1] + lift * p[0], z + p[0]])); } return this.loft(R, m, { M }); }
  // Pipe with a dark inside, pointing rearward.
  pipe(x, y, z, r, len, m, o = {}) { const n = o.n || 18, k = o.k || 1, c = (R, X) => Array.from({ length: n }, (_, j) => { const t = (j / n) * TAU; return [X, y + Math.sin(t) * R * k, z + Math.cos(t) * R]; }); this.loft([c(r * 0.94, x), c(r, x + 0.012), c(r, x + len - 0.008), c(r * 0.97, x + len), c(r * 0.88, x + len), c(r * 0.86, x + len - 0.02)], m, { cap: 0, M: o.M ?? 1 }); this.loft([c(r * 0.86, x + len - 0.02), c(r * 0.8, x + len - 0.13)], 'g', { cap: 2, M: o.M ?? 1, open: 0 }); const T = this.t, q = T.slice(-(2 * n + n - 2)); for (const t of q) for (const v of t.v) if (Math.abs(v[3]) < 0.5) { v[3] = -v[3]; v[4] = -v[4]; v[5] = -v[5]; } return this; }
  // Aerofoil spanning z 0..w. o: {x,y,c chord,w,t thickness,a angle deg,m,sw sweep at tip,dr rise at tip,z0,n,gur}
  wing({ x, y, c, w, t = 0.03, a = 6, m = 'c', sw = 0, dr = 0, z0 = 0, cc = 0.02, ct = 1, n = 9, pw = 2, M = 1 }) { const A = (a * Math.PI) / 180, S = []; for (let i = 0; i < 9; i++) S.push([i / 8, Math.sin(Math.PI * Math.pow(i / 8, 0.62)) * 0.5]); for (let i = 7; i > 0; i--) S.push([i / 8, -Math.sin(Math.PI * Math.pow(i / 8, 0.62)) * 0.42]); const R = []; for (let j = 0; j <= n; j++) { const f = j / n, z = lerp(z0, w, f), g = Math.pow(f, pw), C = c * lerp(1, ct, g); R.push(S.map(([u, v]) => { const px = (u - 0.5) * C, py = v * t + cc * -4 * u * (1 - u); return [x + sw * g + px * Math.cos(A) - py * Math.sin(A), y + dr * g + px * Math.sin(A) + py * Math.cos(A), z]; })); } return this.loft(R, m, { cap: z0 ? 3 : 2, M }); }

  // ---- output in the game frame: +Z forward, +Y up, origin on the ground at the middle of the wheelbase
  emit(cx, col) {
    const out = [new Geo(8192, 24576), new Geo(1024, 2048)], put = (T, G) => {
      const mt = col?.[T.m] || MAT[T.m]; if (!mt) throw new Error('material ' + T.m);
      const ch = mt[5]; const A = [Math.min(255, Math.round(Math.sqrt(mt[0]) * 255)), Math.min(255, Math.round(Math.sqrt(mt[1]) * 255)), Math.min(255, Math.round(Math.sqrt(mt[2]) * 255)), Math.round(mt[3] * 255)];
      const [a, b, c] = T.v, gx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), gy = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), gz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (gx * gx + gy * gy + gz * gz < 1e-18) return; const flip = gx * (a[3] + b[3] + c[3]) + gy * (a[4] + b[4] + c[4]) + gz * (a[5] + b[5] + c[5]) < 0;
      for (let side = 0; side < (T.M ? 2 : 1); side++) { const s = side ? -1 : 1, C = ch === 5 && side ? 6 : ch, B = [Math.round(mt[4] * 255), C * 16, mt[6] * 8, 255]; const id = T.v.map((v) => { const k = T.m + side + (G === out[1] ? 'g' : ''); if (v.k === k) return v.i; const x = G.vert(v[2] * s, v[1], cx - v[0], v[5] * s, v[4], -v[3], v[6], v[7], A, B); v.k = k; v.i = x; return x; }); if (flip !== !!side) G.tri(id[0], id[2], id[1]); else G.tri(id[0], id[1], id[2]); }
    };
    // Vertices shared between sides are cached per side, so emit one side at a time.
    const two = (L, G) => { for (const T of L) if (!T.M) put(T, G); for (const T of L) if (T.M) put({ ...T, M: 0 }, G); const mir = (v) => { if (v.r) return v.r; const o = v.slice(); o[2] = -o[2]; o[5] = -o[5]; o[8] = 1; v.r = o; return o; }; for (const T of L) if (T.M) put({ v: [mir(T.v[0]), mir(T.v[2]), mir(T.v[1])], m: T.m === 'o' ? 'O' : T.m, M: 0 }, G); };
    two(this.t, out[0]); two(this.gl, out[1]); return out;
  }
}
MAT.O = [...MAT.o]; MAT.O[5] = 6; MAT.l2 = [0.7, 0.7, 0.69, 0.5, 0, 0, 0];

// ------------------------------------------------------------------ the shell
// hi: 0 street traffic, 1 full detail
export function buildBody(S, hi = 1) {
  const C = new Coach(), NP = hi ? 190 : 46, KS = hi ? 25 : 9, KT = hi ? 18 : 6, CT = hi ? 11 : 5, CC = hi ? 12 : 4, NC = hi ? 96 : 30;
  const O = outline(S.plan, NP, S.psm ?? 3), L = S.L, xf = S.FO, xr = S.FO + S.WB, ax = [xf, xr], ry = S.tr, ar = S.arch; C.sMax = O[NP - 1][2]; C.L = L;
  // side profile keyframes
  const K = S.side.length === 1 ? [S.side[0], [L, S.side[0][1]]] : S.side, F = [0, 1, 2, 3, 4].map((i) => [soft(pchip(K.map((k) => [k[0], k[1][i][0]])), 0.06), soft(pchip(K.map((k) => [k[0], k[1][i][1]])), 0.06)]);
  const sharp = S.sharp || [], prof = (P) => { const sp = rowSpline(P), o = []; for (let r = 0; r < KS; r++) { const u = (r / (KS - 1)) * 4; let v = sp(u); for (const s of sharp) if (Math.abs(u - s) < 1) { const i = u < s ? s - 1 : s, t = u - i, a = P[i], b = P[i + 1]; const w = 1 - Math.abs(u - s); v = v.map((q, k) => lerp(q, lerp(a[k], b[k], t), w)); } o.push(v); } return o; };
  for (const w of S.sw || []) w[3] = pchip(w[0]);
  const G = []; const flare = S.flare || [0, 0], fw = S.fw || 0.16;
  for (let j = 0; j < NP; j++) {
    const [x, z, s, nx, nz] = O[j], wf = x < L / 2 ? smooth(S.nb?.[0] ?? 0.3, S.nb?.[1] ?? 0.92, -nx) : 0, wr = x > L / 2 ? smooth(S.tb?.[0] ?? 0.3, S.tb?.[1] ?? 0.92, nx) : 0, P = [];
    for (let i = 0; i < 5; i++) { const a = [F[i][0](x), F[i][1](x)], n = S.nose[i], t = S.tail[i]; P.push([0, 1].map((k) => a[k] * (1 - wf - wr) + n[k] * wf + t[k] * wr)); }
    const R = prof(P), col = []; for (let r = 0; r < KS; r++) { let d = R[r][0]; const y = R[r][1]; let e = 0; for (let w = 0; w < 2; w++) if (flare[w]) { const dd = Math.hypot(x - ax[w], (y - ry[w]) * (S.fy || 1)); e = Math.max(e, flare[w] * smooth(ar[w] + fw, ar[w] + 0.015, dd) * smooth(ry[w] - 0.34, ry[w] - 0.05, y)); } for (const w of S.sw || []) { const Q = w[0], n = Q.length - 1; if (x < Q[0][0] || x > Q[n][0]) continue; const f = (x - Q[0][0]) / (Q[n][0] - Q[0][0]), dy = Math.abs(y - w[3](x)) / w[1]; if (dy < 1) d -= w[2] * (w[2] > 0 ? 1 - dy : (1 - dy * dy) * (1 - dy * dy)) * Math.min(1, Math.min(f / (w[4] ?? 0.18), (1 - f) / (w[5] ?? 0.18))); } d -= e * (1 - wf - wr); col.push([x - nx * d, y, Math.max(0, z - nz * d), 0, 0, 0, s, r / (KS - 1)]); if (j === 0 || j === NP - 1) col[r][2] = 0; }
    G.push(col);
  }
  const top = soft(pchip(S.top), 0.05), gp = S.gp || 2.4, bumps = S.fb || [], ridges = S.hs || [];
  const hY = (x, z, ze, ye) => { const r = ze > 1e-4 ? sat(z / ze) : 0; let y = lerp(top(x), ye, Math.pow(r, gp)); const e = 1 - Math.pow(r, 8); for (const b of bumps) { if (x <= b[0] || x >= b[2]) continue; const w = x < b[1] ? smooth(b[0], b[1], x) : smooth(b[2], b[1], x), q = (r - b[4]) / b[5]; y += b[3] * w * Math.exp(-q * q) * (r > b[4] ? 1 - Math.pow(sat((r - b[4]) / (1 - b[4])), 2) : 1); } for (const h of ridges) { if (x < h[0] || x > h[1]) continue; const t = (x - h[0]) / (h[1] - h[0]), zc = lerp(h[2], h[3], t), q = Math.abs(z - zc) / h[4]; if (q < 1 || h[6]) y += h[5] * e * Math.min(1, Math.min(t, 1 - t) * 5) * (h[6] ? smooth(h[4], -h[4], z - zc) : (1 - q * q) * (1 - q * q)); } return y; };
  const TG = []; for (let j = 0; j < NP; j++) { const e = G[j][KS - 1], col = [e]; for (let q = 1; q <= KT; q++) { const f = q / KT, z = e[2] * (1 - Math.pow(f, 1.35)); col.push([e[0], hY(e[0], z, e[2], e[1]), q === KT ? 0 : z, 0, 0, 0, e[6], 1 + f]); } TG.push(col); }
  const L0 = [], quad = (A, B, D, E, p) => { L0.push([A, B, D, p], [A, D, E, p]); };
  for (let j = 0; j < NP - 1; j++) { for (let r = 0; r < KS - 1; r++) quad(G[j][r], G[j][r + 1], G[j + 1][r + 1], G[j + 1][r], 0); for (let q = 0; q < KT; q++) quad(TG[j][q], TG[j][q + 1], TG[j + 1][q + 1], TG[j + 1][q], 1); }
  Coach.normals(L0); const fixn = (l) => { let s = 0; for (const [a, , c] of l) s += a[3] * (a[0] - L / 2) + a[5] * a[2] + (a[4] || 0) * (a[1] - 0.4); if (s < 0) { const seen = new Set(); for (const t of l) for (let i = 0; i < 3; i++) if (!seen.has(t[i])) { seen.add(t[i]); t[i][3] *= -1; t[i][4] *= -1; t[i][5] *= -1; } } }; fixn(L0);
  for (const [a, b, c, p] of L0) C.tri(a, b, c, 'p', p);
  // greenhouse
  const cb = S.cab; let base = null;
  if (cb) {
    const seven = (P, k) => [P[0], [P[0][0] + (P[1][0] - P[0][0]) * k[0], P[0][1] + (P[1][1] - P[0][1]) * k[0], P[1][2] * k[1]], P[1], P[2], P[3], [P[4][0] + (P[3][0] - P[4][0]) * k[2], P[4][1] + (P[3][1] - P[4][1]) * k[2], P[3][2] * k[3]], P[4]], kk = cb.k || [0.3, 0.62, 0.3, 0.62];
    const bs = rowSpline(seven(cb.b, kk), 2), rs = rowSpline(seven(cb.r, cb.kr || kk), 2), rl = soft(pchip(cb.rl), 0.06), bg = cb.bg || [0.015, 0.03, 0.02], H = []; base = [];
    for (let j = 0; j < NC; j++) { const u = (6 * j) / (NC - 1), b = bs(u), r = rs(u), e = 0.01, b2 = bs(Math.min(6, u + e)), b1 = bs(Math.max(0, u - e)); let tx = b2[0] - b1[0], tz = b2[2] - b1[2]; if (j === 0) { tx = 0; tz = 1; } if (j === NC - 1) { tx = 0; tz = -1; } const l = Math.hypot(tx, tz) || 1, nx = -tz / l, nz = tx / l, w = u < 1.5 ? bg[0] : u > 4.5 ? bg[2] : bg[1], col = []; if (j === 0 || j === NC - 1) { b[2] = 0; r[2] = 0; } base.push([b[0], Math.max(0, b[2])]);
      for (let q = 0; q <= CT; q++) { const t = q / CT, g = 4 * t * (1 - t) * w; col.push([lerp(b[0], r[0], t) + nx * g, lerp(b[1], r[1], t) + Math.abs(nx) * g * 0.6, Math.max(0, lerp(b[2], r[2], t) + nz * g), 0, 0, 0, u, t]); } const E = col[CT];
      for (let q = 1; q <= CC; q++) { const f = q / CC, z = E[2] * (1 - Math.pow(f, 1.3)), rr = E[2] > 1e-4 ? z / E[2] : 0; col.push([E[0], lerp(rl(E[0]), E[1], Math.pow(rr, cb.rp || 2.6)), q === CC ? 0 : z, 0, 0, 0, u, 1 + f]); } H.push(col); }
    const L1 = []; for (let j = 0; j < NC - 1; j++) for (let q = 0; q < CT + CC; q++) { L1.push([H[j][q], H[j][q + 1], H[j + 1][q + 1]], [H[j][q], H[j + 1][q + 1], H[j + 1][q]]); } Coach.normals(L1); fixn(L1); for (const [a, b, c] of L1) C.tri(a, b, c, S.roof || 'p', 2);
  }
  // floor, wheel openings and wells
  const zi = (w) => S.track[w] / 2 - S.tw[w] * 0.5 - 0.07, bot = G.map((c) => c[0]);
  const fy = (v) => Math.max(0.09, v[1] + 0.015); for (let j = 0; j < NP - 1; j++) { const a = bot[j], b = bot[j + 1]; const seg = (z0a, z0b, z1a, z1b) => { const q = [[a[0], fy(a), z0a], [b[0], fy(b), z0b], [b[0], fy(b), z1b], [a[0], fy(a), z1a]].map((p) => [...p, 0, -1, 0, 0, 0]); C.tri(q[0], q[1], q[2], 'm', 9, 1); C.tri(q[0], q[2], q[3], 'm', 9, 1); }; const mx = (a[0] + b[0]) / 2, w = Math.abs(mx - xf) < ar[0] ? 0 : Math.abs(mx - xr) < ar[1] ? 1 : -1; if (w >= 0 && a[2] > zi(w)) seg(zi(w), zi(w), 0, 0); else seg(a[2], b[2], 0, 0); }
  const an = S.an || 2.15, A2 = hi ? 40 : 14; for (let w = 0; w < 2; w++) { const P = [], R = ar[w], ex = S.ax?.[w] || 1; for (let i = 0; i <= A2; i++) { const t = Math.PI * (i / A2), c = Math.cos(t), s = Math.sin(t); P.push([ax[w] + Math.sign(c) * Math.pow(Math.abs(c), 2 / an) * R * ex, ry[w] + Math.pow(s, 2 / an) * R]); } P.push([ax[w] - R * ex * 0.985, -0.2], [ax[w] + R * ex * 0.985, -0.2]);
    if (S.lip) C.cut('S', S.lip[0], inset(P, -S.lip[1]), { d: -(S.lip[2] || 0), w: S.lip[0], th: 0.05, quiet: 1 }); C.cut('S', 'm', P, { del: 1, d: 0.3, z: zi(w), w: 'm', th: -0.4 });
    const Q = P.map((p) => [p[0], Math.max(p[1], 0.16), zi(w), 0, 0, 1, 0, 0]); for (const t of earclip(P)) C.tri(Q[t[0]], Q[t[1]], Q[t[2]], 'm', 9, 1); }
  // cabin opening
  if (cb) { const P = inset(base, 0.055).map((p) => [p[0], Math.max(-0.01, p[1])]); P[0][1] = P[P.length - 1][1] = -0.01; if (hi) { C.cut('T', 'i', P, { del: 1, th: -2, quiet: 1 }); interior(C, S, P); } }
  // glazing
  if (cb) {
    const g = cb.g || {}, box = (a, b, c, d) => [[a, c], [b, c], [b, d], [a, d]], wsw = g.w || [0, 1.8, -0.1, 0.95], rw = g.r === 0 ? null : g.r || [4.3, 6.01, 0.0, 0.94], fr = 0.055, gm = hi ? 'W' : 'k';
    for (const p of S.dlo ? S.pil || [] : []) { const q = strip(S.dlo, p); if (q.length > 2) C.cut('S', p[5] || 'k', q, { c: 1, lock: 1, quiet: 1 }); }
    C.cut('C', gm, rounded(box(-0.02, wsw[1] - fr, wsw[2], wsw[3] - 0.03), 0.05), { d: 0.003, nw: 1 }); C.cut('C', 'k', box(-0.02, wsw[1], wsw[2], wsw[3]), {});
    if (rw) { C.cut('C', gm, rounded(box(rw[0] + fr, 6.02, rw[2] + 0.03, rw[3] - 0.03), 0.05), { d: 0.003, nw: 1 }); C.cut('C', 'k', box(rw[0], 6.02, rw[2], rw[3])); }
    const D = S.dlo && (S.dr === 0 ? S.dlo : rounded(S.dlo, S.dr || 0.04, hi ? 4 : 1)); if (D) { C.cut('S', gm, inset(D, S.dt ?? 0.014), { c: 1, d: 0.004, nw: 1 }); C.cut('S', S.dm || 'k', D, { c: 1 }); }
    if (cb.x && (hi || !cb.x)) for (const f of cb.x) feature(C, f, hi, 1);
  }
  for (const f of S.f || []) feature(C, f, hi);
  for (const g of hi ? S.gaps || [] : []) C.gap(g[0], g[3] === 's' ? smoothLine(g[1]) : g[1], g[2] || {});
  if (hi && cb) lining(C);
  if (S.parts) S.parts(C, hi, { oval, rounded, lerp, smoothPoly });
  if (S.mir) mirror(C, S.mir, hi); for (const e of S.ex || []) C.pipe(e[0], e[1], e[2], e[3], e[4] || 0.12, e[5] || 's', { k: e[6] || 1, n: hi ? 20 : 8 });
  if (S.plate !== 0) { const p = S.plate || {}; if (p.r !== 0) { const y = p.r || 0.5, x = p.rx || L - 0.02; C.box(x, y, 0, 0.012, 0.11, 0.5, 'l', { bev: 0.003, M: 0 }); C.box(x - 0.006, y, 0, 0.012, 0.13, 0.52, 'k', { bev: 0.003, M: 0 }); } }
  return C;
}
// Window outline clipped to a slanted pillar band [x bottom, y bottom, x top, y top, width].
function strip(P, p) { const dx = p[2] - p[0], dy = p[3] - p[1], l = Math.hypot(dx, dy), nx = dy / l, ny = -dx / l, D = (q) => (q[0] - p[0]) * nx + (q[1] - p[1]) * ny; let Q = P.map((q) => [q[0], q[1]]); for (const s of [1, -1]) { const o = []; for (let i = 0; i < Q.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length], u = p[4] / 2 - s * D(a), v = p[4] / 2 - s * D(b); if (u >= 0) o.push(a); if (u * v < 0) { const t = u / (u - v); o.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]); } } Q = o; } return Q; }
// Aero parts that follow the plan outline.
export const planZ = (S, x) => { const P = S.plan; let z = 0; for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1]; if (x >= a[0] && x <= b[0]) { z = Math.max(z, lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0] || 1))); } } return z; };
export function splitter(C, S, e, y0, y1, xe, m = 'c', side = 0.4) { const P = outline(S.plan, 90).filter((p) => p[0] <= xe).map((p) => [p[0] + p[3] * e * (0.35 + 0.65 * Math.max(0, -p[3])) + 0, p[1] + p[4] * e * side]); P[0][1] = 0; P.push([xe, 0]); C.ext('T', P, y0, y1, m, { cap: 3 }); }
export function tailPlate(C, S, e, y0, y1, xs, m = 'c') { const P = outline(S.plan, 90).filter((p) => p[0] >= xs).map((p) => [p[0] + p[3] * e, p[1] + p[4] * e * 0.3]); P[P.length - 1][1] = 0; P.push([xs, 0]); C.ext('T', P, y0, y1, m); }
export function skirt(C, S, x0, x1, y0, y1, e, m = 'c', n = 9) { const R = []; for (let i = 0; i <= n; i++) { const x = lerp(x0, x1, i / n), z = planZ(S, x), k = e * Math.min(1, Math.min(i, n - i) / 1.5 + 0.35); R.push([[x, y0, z - 0.08], [x, y0, z + k], [x, y0 + 0.012, z + k + 0.006], [x, y1, z - 0.02], [x, y1, z - 0.08]]); } C.loft(R, m); }
export function fins(C, zs, P, m = 'c', t = 0.012) { for (const z of zs) C.ext('S', P, z, z + t, m); }
const smoothLine = (P, k = 5) => { const o = [], n = P.length, g = (i) => (i < 0 ? [2 * P[0][0] - P[1][0], 2 * P[0][1] - P[1][1]] : i >= n ? [2 * P[n - 1][0] - P[n - 2][0], 2 * P[n - 1][1] - P[n - 2][1]] : P[i]); for (let i = 0; i < n - 1; i++) for (let j = 0; j < k; j++) { const a = g(i - 1), b = P[i], c = P[i + 1], d = g(i + 2); o.push([cr(a[0], b[0], c[0], d[0], j / k), cr(a[1], b[1], c[1], d[1], j / k)]); } o.push(P[n - 1]); return o; };
// [view, material, points | {o:[x,y,rx,ry,angle,exp]}, opts]; opts.r corner radius, opts.s smooth outline, opts.hi only on detailed models
function feature(C, f, hi, cab) { const [v, m, P, o = {}] = f; if (o.hi && !hi) return; let Q = Array.isArray(P) ? P : oval(...P.o.slice(0, 4), P.o[4] || 0, hi ? 28 : 10, P.o[5] || 2); if (o.s) Q = smoothPoly(Q, hi ? 5 : 2); else if (o.r) Q = rounded(Q, o.r, hi ? 4 : 1); if (o.ln) { C.cut(v, m, null, { pieces: strokePieces(o.s ? smoothLine(P) : P, o.ln, o.cl), nw: 1, quiet: 1, ...o }); return; } if (!o.lim && (v === 'F' || v === 'U')) o.lim = [-9, C.L * 0.45]; if (!o.lim && (v === 'R' || v === 'V')) o.lim = [C.L - 1, 99]; const oo = cab ? { c: 1, ...o } : { ...o }; if (!hi) { delete oo.lens; } C.cut(v, m, Q, oo); }
function mirror(C, [x, y, z, rx = 0.09, ry = 0.075, rz = 0.13, m = 'p', arm = 'k'], hi) { C.blob(x, y, z + rz * 0.25, rx, ry, rz, m, { e: 2.8, n: hi ? 18 : 8, k: hi ? 10 : 4, sweep: 0.22, x1: 0.62 }); C.ext('F', oval(z + rz * 0.25, y, rz * 0.84, ry * 0.8, 0, hi ? 18 : 8, 3).map((p) => p), x + rx * 0.6 + 0.02, x + rx * 0.66 + 0.02, 's', {}); C.tube([[x + 0.02, y - ry * 0.75, z - rz * 0.45], [x + 0.03, y - ry * 1.5, z - rz * 1.0], [x + 0.05, y - ry * 1.9, z - rz * 1.7]], [0.02, 0.018, 0.022], arm, { n: 8, k: 1.6 }); }
// Inner face of roof and pillars, so the cockpit view is closed.
function lining(C) { const M = new Map(), q = (v) => { let o = M.get(v); if (!o) { o = v.slice(); o[0] -= v[3] * 0.022; o[1] -= v[4] * 0.022; o[2] = Math.max(0, o[2] - v[5] * 0.022); o[3] = -v[3]; o[4] = -v[4]; o[5] = -v[5]; M.set(v, o); } return o; }; for (const t of C.t.slice()) if (t.p === 2) C.tri(q(t.v[0]), q(t.v[1]), q(t.v[2]), t.v[0][7] > 1 ? 'j' : 'i', 9, 1); }
function interior(C, S, B) {
  const I = S.int || {}, fy = I.f ?? 0.2, by = I.b ?? S.cab.b[2][1], x0 = B[0][0], x1 = B[B.length - 1][0], R = [B, B.map((p) => [p[0], Math.max(0, p[1] - 0.05)])], tub = [R[0].map((p) => [p[0], by - 0.03, p[1]]), R[1].map((p) => [p[0], fy, p[1]])];
  const n = B.length; for (let i = 0; i < n - 1; i++) { const a = tub[0][i], b = tub[0][i + 1], c = tub[1][i + 1], d = tub[1][i], tx = b[0] - a[0], tz = b[2] - a[2], l = Math.hypot(tx, tz) || 1, N = [tz / l, 0, -tx / l]; const v = [a, b, c, d].map((p) => [...p, ...N, 0, 0]); C.tri(v[0], v[1], v[2], 'i', 9, 1); C.tri(v[0], v[2], v[3], 'i', 9, 1); const w = [d, c, [c[0], fy, 0], [d[0], fy, 0]].map((p) => [...p, 0, 1, 0, 0, 0]); C.tri(w[0], w[1], w[2], 'i', 9, 1); C.tri(w[0], w[2], w[3], 'i', 9, 1); }
  const sx = I.s || lerp(x0, x1, 0.42), sz = I.z || S.W * 0.2, sy = I.y || fy + 0.1, H = S.H, m = I.m || 'j', rows = I.rows || [[sx, sz]], rf = pchip(S.cab.rl); S.eye = [sx + 0.1, Math.min(H - 0.17, rf(sx + 0.2) - 0.2, sy + 0.8), sz];
  for (const [x, z] of rows) { const k = Math.min(1, (rf(x + 0.6) - 0.1 - sy - 0.14) / 0.79); C.box(x - 0.02, sy + 0.12, z, 0.52, 0.18, 0.5, m, { bev: 0.05 }); C.loft([[0, 0.06], [0.25, 0.09], [0.5, 0.08], [0.62, 0.05]].map(([h, t], i) => rounded([[-t, -0.24 + i * 0.012], [t, -0.21 + i * 0.012], [t, 0.21 - i * 0.012], [-t, 0.24 - i * 0.012]], 0.04, 2).map((p) => [x + 0.27 + h * 0.36 * (2 - k) + p[0], sy + 0.14 + h * 0.98 * k, z + p[1]])), m); C.box(x + 0.27 + 0.26 * (2 - k), sy + 0.14 + 0.7 * k, z, 0.09, 0.17 * k, 0.24, m, { bev: 0.03 }); }
  const dx = I.d || sx - 0.78, dy = by - 0.02; const D = [[dx - 0.35, dy - 0.02], [dx - 0.05, dy + 0.02], [dx + 0.1, dy - 0.03], [dx + 0.13, dy - 0.13], [dx + 0.04, dy - 0.3], [dx - 0.1, dy - 0.45], [dx - 0.35, dy - 0.45]]; let zw = 0; for (const p of B) if (Math.abs(p[0] - dx) < 0.35) zw = Math.max(zw, p[1]); C.loft([D.map((p) => [p[0], p[1], 0]), D.map((p) => [p[0], p[1], zw * 0.6]), D.map((p) => [p[0] - 0.04, p[1], zw - 0.01])], 'i', { cap: 2 });
  C.box(sx - 0.05, sy + 0.12, 0, 0.95, 0.2, 0.2, 'i', { M: 0, bev: 0.03 }); if (!I.nodash) { C.ext('F', rounded([[-0.13, dy - 0.2], [0.13, dy - 0.2], [0.13, dy - 0.03], [-0.13, dy - 0.03]], 0.02, 2), dx + 0.12, dx + 0.15, 'n', { M: 0 }); C.ext('F', rounded([[sz - 0.17, dy - 0.05], [sz + 0.17, dy - 0.05], [sz + 0.15, dy + 0.055], [sz - 0.15, dy + 0.055]], 0.03, 2), dx - 0.06, dx + 0.05, 'i', { M: 0 }); C.ext('F', rounded([[sz - 0.15, dy - 0.035], [sz + 0.15, dy - 0.035], [sz + 0.13, dy + 0.045], [sz - 0.13, dy + 0.045]], 0.025, 2), dx + 0.05, dx + 0.055, 'n', { M: 0 }); }
  S.wheelAt = [dx + 0.2, dy - 0.07, sz, 0.42];
}
