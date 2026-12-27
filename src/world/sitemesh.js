// Ground geometry for the free-form quarters: carriageways, junctions, kerbs, pavements, lawns, paths and lake edges. Runs in the worker.
import { Geo, lerp } from '../math.js';
import { CURB } from './grid.js';
import { S } from './mesh.js';
import { SOFT } from './site.js';
import { both, minus, flat, grow, ribbon, area, along, lengths } from './network.js';
import earcut from '../../lib/earcut.min.js';

const Z = [0, 0, 0, 0], T = 48, STEP = 6;
const FLOOR = { downtown: S.PLAZA, midtown: S.YARD, lowrise: S.LOT, plaza: S.PLAZA, hauss: S.YARD, old: S.PLAZA, parking: S.LOT };
export const siteChunks = (s) => { const n = Math.max(1, Math.round((s.u1 - s.u0) / 230)), m = Math.max(1, Math.round((s.v1 - s.v0) / 230)), o = []; for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) o.push([lerp(s.u0, s.u1, i / n), lerp(s.v0, s.v1, j / m), lerp(s.u0, s.u1, (i + 1) / n), lerp(s.v0, s.v1, (j + 1) / m)]); return o; };
const boxOf = (P) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < P.length; i += 2) { a = Math.min(a, P[i]); c = Math.max(c, P[i]); b = Math.min(b, P[i + 1]); d = Math.max(d, P[i + 1]); } return [a, b, c, d]; };
const meet = (a, b, m = 0) => a[0] < b[2] + m && a[2] > b[0] - m && a[1] < b[3] + m && a[3] > b[1] - m;
const rect = (a, b, c, d) => [a, b, c, b, c, d, a, d];
// Break long edges so the bend of the city stays smooth; the same edge always breaks at the same points
const dense = (P) => { const o = []; for (let i = 0, n = P.length; i < n; i += 2) { const j = (i + 2) % n, dx = P[j] - P[i], dy = P[j + 1] - P[i + 1], k = Math.max(1, Math.ceil(Math.hypot(dx, dy) / STEP - 0.01)); for (let q = 0; q < k; q++) o.push(P[i] + (dx * q) / k, P[i + 1] + (dy * q) / k); } return o; };
export const tidy = (P) => { const o = []; for (let i = 0; i < P.length; i += 2) { const n = o.length; if (n && Math.hypot(o[n - 2] - P[i], o[n - 1] - P[i + 1]) < 0.02) continue; o.push(P[i], P[i + 1]); } while (o.length > 4 && Math.hypot(o[0] - o[o.length - 2], o[1] - o[o.length - 1]) < 0.02) o.length -= 2; return o; };
// Outline moved inwards by d, corner by corner. Positive-area outlines have their inside on the left.
export const inset = (P, d) => { const o = [], n = P.length; for (let i = 0; i < n; i += 2) { const a = (i + n - 2) % n, b = (i + 2) % n, x0 = P[i] - P[a], y0 = P[i + 1] - P[a + 1], x1 = P[b] - P[i], y1 = P[b + 1] - P[i + 1], l0 = Math.hypot(x0, y0) || 1, l1 = Math.hypot(x1, y1) || 1; let nx = -y0 / l0 - y1 / l1, ny = x0 / l0 + x1 / l1; const l = Math.hypot(nx, ny) || 1, k = Math.min(2, 2 / l); nx /= l; ny /= l; o.push(P[i] + nx * d * k, P[i + 1] + ny * d * k); } return o; };

export function buildSite(grid, s, c) {
  const g = new Geo(16384, 32768), p = [0, 0], cs = Math.cos(grid.ang || 0), sn = Math.sin(grid.ang || 0);
  const V = (u, v, dy, t, a, b, e = 0, k = 0, n = null) => { grid.toWorld(u, v, p); return g.vert(p[0], grid.h(u, v) + dy, p[1], n ? n[0] : 0, n ? n[1] : 1, n ? n[2] : 0, a, b, Z, Z, e, t, k); };
  const wide = [c[0] - (c[0] === s.u0 ? 0.6 : 0), c[1] - (c[1] === s.v0 ? 0.6 : 0), c[2] + (c[2] === s.u1 ? 0.6 : 0), c[3] + (c[3] === s.v1 ? 0.6 : 0)];
  const fill = (polys, dy, t, B = c) => {
    if (!polys.length) return; const nx = Math.ceil((B[2] - B[0]) / T), ny = Math.ceil((B[3] - B[1]) / T), bb = polys.map(boxOf);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const R = [lerp(B[0], B[2], i / nx), lerp(B[1], B[3], j / ny), lerp(B[0], B[2], (i + 1) / nx), lerp(B[1], B[3], (j + 1) / ny)], near = polys.filter((_, k) => meet(bb[k], R)); if (!near.length) continue;
      for (const e of both(near, [rect(...R)])) { const pts = [], holes = []; for (const [k, r0] of [e.o, ...e.h].entries()) { const r = dense(tidy(r0)); if (r.length < 6) continue; if (k) holes.push(pts.length / 2); for (const q of r) pts.push(q); } if (pts.length < 6) continue; const I = earcut(pts, holes), id = []; for (let k = 0; k < pts.length; k += 2) id.push(V(pts[k], pts[k + 1], dy, t, pts[k], pts[k + 1])); for (let k = 0; k < I.length; k += 3) { const a = I[k], b = I[k + 1], d = I[k + 2], w = (pts[b * 2] - pts[a * 2]) * (pts[d * 2 + 1] - pts[a * 2 + 1]) - (pts[b * 2 + 1] - pts[a * 2 + 1]) * (pts[d * 2] - pts[a * 2]); if (Math.abs(w) < 1e-6) continue; if (w > 0) g.tri(id[a], id[d], id[b]); else g.tri(id[a], id[b], id[d]); } }
    }
  };
  const inC = (u, v) => u >= c[0] && u < c[2] && v >= c[1] && v < c[3], cobble = s.cobble;
  // carriageways with lane markings between junctions
  const cutout = []; for (const e of s.roads) {
    const S0 = lengths(e.p), a = e.cut[0], b = e.len - e.cut[1], L = b - a; if (L < 2.2) continue; if (!meet(boxOf(e.p), c, 20)) continue;
    const at = [a]; for (const q of S0) if (q > a + 1.5 && q < b - 1.5) at.push(q); at.push(b); const row = []; for (let k = 0; k < at.length - 1; k++) { const n = Math.max(1, Math.ceil((at[k + 1] - at[k]) / 10)); for (let q = 0; q < n; q++) row.push(lerp(at[k], at[k + 1], q / n)); } row.push(b);
    const mid = []; for (const q of row) { const z = along(e.p, S0, q); mid.push(z); } for (let k = 1; k < mid.length - 1; k++) { const x = along(e.p, S0, row[k] - 0.6), y = along(e.p, S0, row[k] + 0.6), dx = x[2] + y[2], dy = x[3] + y[3], l = Math.hypot(dx, dy) || 1; mid[k][2] = dx / l; mid[k][3] = dy / l; }
    const core = []; row.forEach((q, k) => { if (q === a || q === b) { const m = along(e.p, S0, q === a ? a + 0.5 : b - 0.5); core.push(m[0], m[1]); } else core.push(mid[k][0], mid[k][1]); }); cutout.push(...ribbon(core, e.hw - 0.45, false, true));
    const sg = [e.a, e.b].map((n) => (s.nodes[n].sig || s.nodes[n].gs ? 1 : 0)), type = { 1: 1, 2: 2, 8: 8, 9: S.RING, 10: S.COBBLE, 11: S.DRIVE }[e.cls], fl = 4 + sg[0] + sg[1] * 2; let prev = null; const X = [-1, -0.5, 0, 0.5, 1];
    row.forEach((q, k) => { const m = mid[k], r = X.map((l) => { const w = l * e.hw; return [m[0] - m[3] * w, m[1] + m[2] * w, w, q - a]; }); if (prev && inC((mid[k - 1][0] + m[0]) / 2, (mid[k - 1][1] + m[1]) / 2)) { const A = prev.map((z) => V(z[0], z[1], 0, type, z[2], z[3], L, fl)), D = r.map((z) => V(z[0], z[1], 0, type, z[2], z[3], L, fl)); for (let w = 0; w < 4; w++) g.quad(A[w], A[w + 1], D[w + 1], D[w]); } prev = r; });
  }
  const B = s.blocks.filter((b) => meet(b.bb, c, 2)), wet = s.water.filter((w) => meet(boxOf(w.p), c, 2)).map((w) => [...w.p]);
  fill(flat(minus([rect(...wide)], [...B.map((b) => [...b.o]), ...cutout])), -0.02, cobble ? S.COBBLE : S.PLAIN, wide);
  for (const b of B) {
    const O = dense(tidy(b.o)), I = inset(O, 0.28), n = O.length; const N = []; for (let i = 0; i < n; i += 2) { const a = (i + n - 2) % n, d = (i + 2) % n, dx = O[d] - O[a], dy = O[d + 1] - O[a + 1], l = Math.hypot(dx, dy) || 1, nx = dy / l, ny = -dx / l; N.push([cs * nx - sn * ny, 0, sn * nx + cs * ny]); }
    let s0 = 0; for (let i = 0; i < n; i += 2) { const j = (i + 2) % n, l = Math.hypot(O[j] - O[i], O[j + 1] - O[i + 1]); if (inC((O[i] + O[j]) / 2, (O[i + 1] + O[j + 1]) / 2)) { const f = (k, q) => { const m = N[k / 2]; return [V(O[k], O[k + 1], -0.06, S.CURB, q, 0, 0, 0, m), V(O[k], O[k + 1], CURB - 0.02, S.CURB, q, 0.13, 0, 0, m), V(O[k], O[k + 1], CURB - 0.02, S.CURB, q, 0.2), V(I[k], I[k + 1], CURB, S.CURB, q, 0.45)]; }, q = f(i, s0), w = f(j, s0 + l); g.quad(q[0], q[1], w[1], w[0]); g.quad(q[2], q[3], w[3], w[2]); } s0 += l; }
    const w = b.w.map((q) => [...q]); fill(flat(minus([I], w)), CURB, S.WALK); if (w.length) { const t = SOFT[b.type] ? S.LAWN : FLOOR[b.type] ?? S.YARD; fill(wet.length ? flat(minus(w, wet.map((q) => grow([q], 0.45)[0] || q))) : w, CURB, t); }
  }
  fill(s.paths.filter((q) => meet(boxOf(q), c)).map((q) => [...q]), CURB + 0.03, S.GRAVEL);
  // stone edge round the lakes
  for (const w of s.water) { const P = dense(tidy(w.p)), n = P.length, sg = area(P) > 0 ? 1 : -1, O = inset(P, -0.45 * sg); for (let i = 0; i < n; i += 2) { const j = (i + 2) % n; if (!inC((P[i] + P[j]) / 2, (P[i + 1] + P[j + 1]) / 2)) continue; const f = (k, a) => { const dx = P[(k + 2) % n] - P[(k + n - 2) % n], dy = P[(k + 3) % n] - P[(k + n - 1) % n], l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * sg, ny = (dx / l) * sg, m = [cs * nx - sn * ny, 0, sn * nx + cs * ny], h = grid.h(P[k], P[k + 1]); return [V(O[k], O[k + 1], CURB - 0.1, S.CURB, a, 0), V(O[k], O[k + 1], CURB + 0.05, S.CURB, a, 0), V(P[k], P[k + 1], CURB + 0.05, S.CURB, a, 0.4), V(P[k], P[k + 1], CURB + 0.05, S.CURB, a, 0.4, 0, 0, m), V(P[k], P[k + 1], w.y - 0.9 - h, S.CURB, a, 1.4, 0, 0, m)]; }, a = f(i, i), b = f(j, i + 3); if (sg > 0) { g.quad(a[1], a[2], b[2], b[1]); g.quad(a[3], a[4], b[4], b[3]); } else { g.quad(b[1], b[2], a[2], a[1]); g.quad(b[3], b[4], a[4], a[3]); } } }
  return g.done();
}
// Flat surface of one lake, in world coordinates
export function lakeShape(grid, w) { const P = dense(tidy(w.p)), I = earcut(P, []), o = [0, 0], q = []; for (let i = 0; i < P.length; i += 2) { grid.toWorld(P[i], P[i + 1], o); q.push(o[0], 0, o[1]); } for (let k = 0; k < I.length; k += 3) { const [a, b, d] = [I[k] * 3, I[k + 1] * 3, I[k + 2] * 3]; if ((q[b] - q[a]) * (q[d + 2] - q[a + 2]) - (q[b + 2] - q[a + 2]) * (q[d] - q[a]) > 0) { const t = I[k + 1]; I[k + 1] = I[k + 2]; I[k + 2] = t; } } return { p: q, i: I }; }
