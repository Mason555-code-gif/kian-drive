// Parametric wheels, tyres and brakes. Wheel frame: +X points out of the car, Y up, Z forward.
import { Coach, MAT, rounded, oval } from './body.js';
import { Geo, lerp, TAU, clamp } from '../math.js';

// w: {n spokes, k kind, w spoke width, c concavity, lip, cl centre lock, f fork point}
export function buildWheel(R, rim, wd, w = {}, hi = 1) {
  const C = new Coach(), n = w.n || 5, N = hi ? 80 : 20, hw = wd / 2, rr = rim * 1.045, lathe = (P, m, M = 0) => { const rings = P.map(([x, r]) => Array.from({ length: N }, (_, i) => { const a = (i / N) * TAU; return [x, Math.sin(a) * r, Math.cos(a) * r]; })); C.loft(rings, m, { cap: 0, M }); };
  // tyre
  const sh = R - rr; lathe([[hw * 0.86, rr - 0.004], [hw * 0.98, rr + sh * 0.18], [hw * 1.045, rr + sh * 0.45], [hw * 1.03, rr + sh * 0.72], [hw * 0.955, R - 0.012], [hw * 0.86, R - 0.002], [hw * 0.45, R], [-hw * 0.45, R], [-hw * 0.86, R - 0.002], [-hw * 0.955, R - 0.012], [-hw * 1.03, rr + sh * 0.6], [-hw * 0.9, rr]], 'y');
  // a modelled wheel brings its own lip and spokes
  if (w.bare) { inner(C, N, [[hw * 0.86, rr - 0.012], [-hw * 0.2, rr - 0.03], [-hw * 0.8, rr - 0.02]], 'u'); return pack(C); }
  // rim barrel and lip
  const lip = w.lip ?? 0.02, face = hw * 0.8; lathe([[hw * 0.86, rr - 0.004], [hw * 0.905, rr + 0.004], [hw * 0.905, rr - 0.012], [hw * 0.86, rr - 0.018], [hw * 0.86 - lip, rr - 0.028 - lip * 0.25]], w.lm || 'r'); inner(C, N, [[hw * 0.86 - lip, rr - 0.028 - lip * 0.25], [-hw * 0.2, rr - 0.05], [-hw * 0.8, rr - 0.03]], 'u');
  const z1 = face - lip * 0.8, z0 = z1 - (w.c ?? 0.05), hub = w.hub || 0.075, ro = rr - 0.026 - lip * 0.2, zz = (r) => lerp(z0, z1, Math.pow(clamp((r - hub) / (ro - hub), 0, 1), w.cp || 1.5));
  const spoke = (a0, r0, a1, r1, w0, w1, th = 0.032, m = 'r') => { const K = hi ? 5 : 2, S = []; for (let i = 0; i <= K; i++) { const t = i / K, a = lerp(a0, a1, t), r = lerp(r0, r1, t), ww = lerp(w0, w1, t) / 2, x = zz(r), dx = Math.cos(a), dy = Math.sin(a), T = th * lerp(1.25, 0.9, t), b = Math.min(0.006, ww * 0.4); S.push([[x - T, -ww], [x - T, ww], [x - b, ww], [x, ww - b], [x, -ww + b], [x - b, -ww]].map(([px, o]) => [px, dy * r + dx * o, dx * r - dy * o])); } C.loft(S, m, { cap: 3, M: 0 }); };
  const W = w.w || 0.05, k = w.k || 'I', f = w.f ?? 0.45, st = TAU / n;
  for (let i = 0; i < n; i++) {
    const a = i * st + Math.PI / 2, rf = lerp(hub, ro, f);
    if (k === 'I') spoke(a, hub * 0.7, a, ro, W, W * (w.t ?? 0.8));
    else if (k === 'Y') { spoke(a, hub * 0.7, a, rf + 0.012, W, W * 0.95); for (const s of [-1, 1]) spoke(a + (s * W * 0.22) / rf, rf, a + s * st * (w.sp ?? 0.24), ro, W * 0.55, W * 0.5); }
    else if (k === 'V') for (const s of [-1, 1]) spoke(a + (s * W * 0.4) / hub, hub * 0.75, a + s * st * (w.sp ?? 0.2), ro, W * 0.62, W * 0.6);
    else if (k === 'X') for (const s of [-1, 1]) spoke(a, hub * 0.7, a + s * st * (w.sp ?? 1), ro, W, W * 0.8, 0.026);
    else if (k === 'T') { spoke(a, hub * 0.7, a + st * (w.sp ?? 0.5), ro, W, W * 1.5); }
    else if (k === 'D') { spoke(a, hub * 0.7, a, ro, W, W * 2.4, 0.02); spoke(a + st / 2, lerp(hub, ro, 0.55), a + st / 2, ro, W * 0.3, W * 1.4, 0.02); }
    if (!w.cl && i < 5 && hi) { const b = (i * TAU) / 5 + Math.PI / 2 + TAU / 10, q = hub * 0.62, X = zz(hub) + 0.004; C.loft([X - 0.01, X + 0.012].map((x) => oval(Math.cos(b) * q, Math.sin(b) * q, 0.011, 0.011, 0, 6).map((p) => [x, p[1], p[0]])), 'u', { M: 0 }); }
  }
  const disc = (r, x0, x1, m, q = 0.8) => C.loft([[x0, r], [x1 - 0.006, r], [x1, r * q]].map(([x, s]) => oval(0, 0, s, s, 0, hi ? 28 : 12).map((p) => [x, p[1], p[0]])), m, { M: 0 }); disc(hub, z0 - 0.045, z0 + 0.004, 'r', 0.92); if (w.cl) disc(0.034, z0, z0 + 0.03, w.cm || 'b', 0.8); else disc(0.03, z0, z0 + 0.012, w.cm || 'k', 0.9); if (w.dish) lathe([[z1 - 0.004, ro + 0.004], [z1 - 0.006, ro - 0.06]], 'r');
  return pack(C);
}
function inner(C, N, P, m) { const R = P.map(([x, r]) => Array.from({ length: N }, (_, i) => { const a = (i / N) * TAU; return [x, Math.sin(a) * r, Math.cos(a) * r]; })), b = C.t.length; C.loft(R, m, { cap: 0, M: 0 }); for (let i = b; i < C.t.length; i++) for (const v of C.t[i].v) { const s = v[4] * v[1] + v[5] * v[2] > 0 ? -1 : 1; v[3] *= s; v[4] *= s; v[5] *= s; } }
// Disc and caliper, fixed to the upright.
export function buildBrake(r, big = 1) { const C = new Coach(), N = 40, ring = (x, q) => Array.from({ length: N }, (_, i) => { const a = (i / N) * TAU; return [x, Math.sin(a) * q, Math.cos(a) * q]; }); C.loft([ring(-0.004, r * 0.52), ring(-0.004, r), ring(-0.03, r), ring(-0.03, r * 0.5)], 'e', { cap: 0, M: 0 }); C.loft([ring(-0.03, r * 0.5), ring(0.012, r * 0.5), ring(0.014, r * 0.46)], 'u', { cap: 2, M: 0 }); const A = 0.62 * big, S = []; for (let i = 0; i <= 8; i++) { const a = -A / 2 + (A * i) / 8 + 0.35, c = -Math.cos(a), s = Math.sin(a), e = i === 0 || i === 8 ? 0.82 : 1; S.push([[-0.06, r * 0.62], [-0.06, r * 1.08], [0.03 * e, r * 1.08], [0.036 * e, r * 1.0], [0.036 * e, r * 0.7], [0.028 * e, r * 0.62]].map(([x, q]) => [x, s * q, c * q])); } C.loft(S, 'b', { M: 0 }); return pack(C); }
// Coach triangles are written with x,y,z meaning wheel axes here, so bypass the car frame swap.
function pack(C) { const G = new Geo(2048, 6144); for (const T of C.t) { const mt = MAT[T.m], A = [Math.round(Math.sqrt(mt[0]) * 255), Math.round(Math.sqrt(mt[1]) * 255), Math.round(Math.sqrt(mt[2]) * 255), Math.round(mt[3] * 255)], B = [Math.round(mt[4] * 255), 0, mt[6] * 8, 255], [a, b, c] = T.v, g = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])]; const s = g[0] * (a[3] + b[3] + c[3]) + g[1] * (a[4] + b[4] + c[4]) + g[2] * (a[5] + b[5] + c[5]); const I = T.v.map((v) => G.vert(v[0], v[1], v[2], v[3], v[4], v[5], 0, 0, A, B)); if (s < 0) G.tri(I[0], I[2], I[1]); else G.tri(I[0], I[1], I[2]); } return G; }
// Steering wheel in the wheel frame: +X faces the driver.
export function buildSteer(r = 0.175, flat = 1) {
  const C = new Coach(), N = 44, T = 9, rings = []; for (let i = 0; i < N; i++) { const a = (i / N) * TAU, d = flat && Math.sin(a) < -0.72 ? -0.72 / Math.sin(a) : 1, q = Math.sin(a * 2) ** 8 > 0.35 && Math.sin(a) > 0 ? 0.0185 : 0.0155; rings.push(Array.from({ length: T }, (_, j) => { const b = (j / T) * TAU, R = r * d + Math.cos(b) * q; return [Math.sin(b) * q, Math.sin(a) * R, Math.cos(a) * R]; })); } rings.push(rings[0]); C.loft(rings, 'm', { cap: 0, M: 0 });
  const bar = (P, w, m) => C.loft(P.map(([x, y, z]) => [[x - 0.006, y - w, z], [x + 0.006, y - w, z], [x + 0.006, y + w, z], [x - 0.006, y + w, z]]), m, { M: 0 }); for (const s of [1, -1]) bar([[-0.018, 0, s * 0.03], [-0.012, 0.006, s * r * 0.6], [0, 0.012, s * r * 0.98]], 0.02, 'u'); C.loft([[-0.012, 0, 0.016], [0.006, 0, 0.016]].map(([x]) => [[x, -r * 0.7, -0.02], [x, -r * 0.7, 0.02], [x, -0.03, 0.03], [x, -0.03, -0.03]]), 'u', { M: 0 });
  C.loft([[-0.05, 0.05], [-0.01, 0.062], [0.004, 0.05]].map(([x, q]) => oval(0, 0, q, q * 0.8, 0, 24, 3).map((p) => [x, p[1], p[0]])), 'm', { M: 0 }); C.loft([[-0.16, 0.022], [-0.04, 0.026]].map(([x, q]) => oval(0, 0, q, q, 0, 12).map((p) => [x, p[1], p[0]])), 'k', { M: 0 }); return pack(C);
}
