// Turns the plan into geometry. Runs in the worker; no Three.js dependency.
import { Geo, rng, lerp, clamp, smooth, hash2 } from '../math.js';
import { CURB } from './grid.js';
import { CLS, KIND, RC_HWY, RC_RUNWAY, RC_TRACK, RC_LINK } from './plan.js';

// Surface ids understood by the ground shader
export const S = { PLAIN: 0, SHOULDER: 9, BLVD: 10, RAMP: 11, BAYS: 26, RING: 12, COBBLE: 13, DRIVE: 14, WALK: 20, LAWN: 21, PLAZA: 22, YARD: 23, GRAVEL: 24, CURB: 25, LOT: 27, DECK: 28, RAIL: 30, BARRIER: 31 };
// Facade ids understood by the building shader
export const F = { WALL: 0, CURTAIN: 1, STONE: 2, BRICK: 3, APART: 4, SHOP: 5, ROOF: 6, TILE: 7, HOUSE: 8, METAL: 9, GARAGE: 10, TRIM: 11, SIGN: 12, CLOTH: 13, DOOR: 14, RAILING: 15 };

// Emits a planar quad, flipping the winding when needed so the front face matches the normal.
function quadN(g, p, n, uv, A, B, e, f, k) {
  const ax = p[1][0] - p[0][0], ay = p[1][1] - p[0][1], az = p[1][2] - p[0][2], bx = p[2][0] - p[0][0], by = p[2][1] - p[0][1], bz = p[2][2] - p[0][2];
  const d = (ay * bz - az * by) * n[0] + (az * bx - ax * bz) * n[1] + (ax * by - ay * bx) * n[2], q = [];
  for (let i = 0; i < 4; i++) { const m = n.length > 3 ? n[3 + i] : n; q.push(g.vert(p[i][0], p[i][1], p[i][2], m[0], m[1], m[2], uv[i][0], uv[i][1], A, B, e, f, k)); }
  if (d >= 0) g.quad(q[0], q[1], q[2], q[3]); else g.quad(q[3], q[2], q[1], q[0]);
}

// ------------------------------------------------------------------ country roads
export function lineChunks(L) { const n = L.p.length / 4, C = 48, out = []; for (let i = 0; i < (L.closed ? n : n - 1); i += C) out.push([i, Math.min(i + C, L.closed ? n : n - 1)]); return out; }

export function buildLine(L, i0, i1, juncs, grid = null) {
  const g = new Geo(4096, 8192), P = L.p, n = P.length / 4, hw = L.hw, rows = [], R = L.race, type = R ? R.surf : L.taxi ? S.PLAIN : L.ramp ? S.RAMP : L.cls, wid = L.wid, W = (i) => (wid ? wid[i] : hw), E = R ? R.fin : L.len;
  const at = (i) => { i = L.closed ? (i + n) % n : clamp(i, 0, n - 1); return i; };
  const BK = L.bank, bk = (i) => (BK ? BK[at(i)] : 0), spans = R ? R.spans : L.spans; const Z = [0, 0, 0, 0], lay = R && R.street && grid ? (x, z, y) => grid.roadB(x, z, y) : (x, z, y) => y;
  const frame = (i) => { const a = at(i - 1) * 4, b = at(i + 1) * 4; let dx = P[b] - P[a], dz = P[b + 2] - P[a + 2]; const l = Math.hypot(dx, dz) || 1; return [-dz / l, dx / l, dx / l, dz / l, (P[b + 1] - P[a + 1]) / l]; };
  const mouths = L.cls === RC_HWY && L.closed ? juncs.map((j) => j.i) : [];
  for (let i = i0; i <= i1; i++) {
    const k = at(i) * 4, f = frame(i), bq = bk(i), x = P[k], y = P[k + 1], z = P[k + 2], s = i === n && L.closed ? L.len : P[k + 3], fl = L.br[at(i)], nl = Math.hypot(f[4], 1, bq), nx = (-f[2] * f[4] - f[0] * bq) / nl, ny = 1 / nl, nz = (-f[3] * f[4] - f[1] * bq) / nl;
    // Flare open ends into the road they meet
    const de = L.closed ? 99 : Math.min(i, n - 1 - i) * 8, fw = L.cls === RC_LINK || L.cls === 4 || L.spans || (L.sky && !L.ramp) ? 7 * smooth(26, 8, de) : 0, w = W(at(i)) + fw, m = mouths.some((q) => Math.abs(q - at(i)) <= 2) ? 1 : 0;
    const row = []; const V = (l, dy, t, n1 = null) => g.vert(x + f[0] * l, lay(x + f[0] * l, z + f[1] * l, y) + dy + bq * l, z + f[1] * l, n1 ? n1[0] : nx, n1 ? n1[1] : ny, n1 ? n1[2] : nz, l, s, Z, Z, E, t, R ? hw : L.ramp ? (fl & 2 ? 0 : 1) : m + (L.closed ? 0 : L.cls === RC_HWY ? 2 : 8));
    const br = fl & 1, sw = R ? R.sw : L.sky && br ? 1 : 2.6, sy = br ? -0.02 : R ? R.sy : -0.95, SH = R ? R.sh : S.SHOULDER; row.push(V(-w - sw, sy, SH), V(-w, 0, SH), V(-w, 0, type), V(-w * 0.5, 0.0, type), V(0, 0.0, type), V(w * 0.5, 0.0, type), V(w, 0, type), V(w, 0, SH), V(w + sw, sy, SH));
    rows.push(row);
    if (i > i0) { const a = rows[rows.length - 2]; for (const c of [0, 2, 3, 4, 5, 7]) g.quad(a[c], a[c + 1], row[c + 1], row[c]); }
  }
  // Barriers, rails, bridge structure
  for (let i = i0; i < i1; i++) {
    const a = at(i), b = at(i + 1), fa = L.br[a], fb = L.br[b], both = fa & fb, wa = W(a) - hw, wb = W(b) - hw, wide = (l, d) => (l > 3 ? l + d : l < -3 ? l - d : l), solid = L.sky && (fa | fb) & 128, A = frame(a), B = frame(b), ka = a * 4, kb = b * 4, s0 = P[ka + 3], s1 = b === 0 ? L.len : P[kb + 3];
    const pt = (F0, k, l, dy) => [P[k] + F0[0] * l, lay(P[k] + F0[0] * l, P[k + 2] + F0[1] * l, P[k + 1]) + dy + (BK ? BK[k / 4] * l : 0), P[k + 2] + F0[1] * l];
    const strip = (l0, y0, l1, y1, nl, nyy, t) => quadN(g, [pt(A, ka, wide(l0, wa), y0), pt(B, kb, wide(l0, wb), y0), pt(B, kb, wide(l1, wb), y1), pt(A, ka, wide(l1, wa), y1)], [A[0] * nl, nyy, A[1] * nl], [[0, s0], [0, s1], [1, s1], [1, s0]], Z, Z, L.len, t, 0);
    for (const sd of [-1, 1]) if (both & (sd < 0 ? 2 : 4)) {
      const e = sd * (hw + 0.75);
      if (both & 1 || both & (sd < 0 ? 16 : 32)) { const bs = R && R.bs ? R.bs : S.BARRIER, lo = solid ? -5.6 : both & 1 ? -1.7 : -0.9; if (bs !== S.BARRIER) { strip(e - sd * 0.2, -0.1, e - sd * 0.12, 0.92, -sd, 0.1, bs); strip(e - sd * 0.12, 0.92, e + sd * 0.25, 0.92, 0, 1, bs); strip(e + sd * 0.25, 0.92, e + sd * 0.25, lo, sd, 0, bs); continue; } if (lo > -1) { strip(e - sd * 0.2, -0.1, e - sd * 0.12, 0.92, -sd, 0.1, S.BARRIER); strip(e - sd * 0.12, 0.92, e + sd * 0.25, 0.92, 0, 1, S.BARRIER); strip(e + sd * 0.25, 0.92, e + sd * 0.25, lo, sd, 0, S.BARRIER); continue; } strip(e - sd * 0.2, -0.1, e - sd * 0.12, 0.92, -sd, 0.1, S.BARRIER); strip(e - sd * 0.12, 0.92, e + sd * 0.25, 0.92, 0, 1, S.BARRIER); strip(e + sd * 0.25, 0.92, e + sd * 0.25, solid ? lo : -1.7, sd, 0, S.BARRIER); }
      else { strip(e, 0.42, e, 0.76, -sd, 0, S.RAIL); strip(e + sd * 0.07, 0.42, e + sd * 0.07, 0.76, sd, 0, S.RAIL); strip(e, 0.76, e + sd * 0.07, 0.76, 0, 1, S.RAIL);
        for (const t of [0, 0.5]) { const q = pt(A, ka, e + sd * 0.12, 0), q2 = pt(B, kb, e + sd * 0.12, 0), x = lerp(q[0], q2[0], t), y = lerp(q[1], q2[1], t), z = lerp(q[2], q2[2], t); for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) quadN(g, [[x + nx * 0.06 - nz * 0.06, y - 0.6, z + nz * 0.06 + nx * 0.06], [x + nx * 0.06 + nz * 0.06, y - 0.6, z + nz * 0.06 - nx * 0.06], [x + nx * 0.06 + nz * 0.06, y + 0.72, z + nz * 0.06 - nx * 0.06], [x + nx * 0.06 - nz * 0.06, y + 0.72, z + nz * 0.06 + nx * 0.06]], [nx, 0, nz], [[0, 0], [0, 0], [0, 1], [0, 1]], Z, Z, 0, S.RAIL, 0); } }
    }
    if (L.sky && both & 1) for (const sd of [-1, 1]) if (!(both & (sd < 0 ? 2 : 4))) strip(sd * (hw + 1), -0.02, sd * (hw + 1), -1.7, sd, 0, S.BARRIER); // open side where a ramp joins
    if (L.sky && (fa ^ fb) & 128) { const F0 = fa & 128 ? B : A, k = fa & 128 ? kb : ka, w = W(fa & 128 ? b : a) + 1, n = fa & 128 ? 1 : -1; quadN(g, [pt(F0, k, -w, -0.1), pt(F0, k, w, -0.1), pt(F0, k, w, -5.6), pt(F0, k, -w, -5.6)], [F0[2] * n, 0, F0[3] * n], [[0, 0], [2 * w, 0], [2 * w, 5], [0, 5]], Z, Z, L.len, S.BARRIER, 0); }
    if (both & 8) { for (const sd of [-1, 1]) { strip(sd * 0.32, 0, sd * 0.14, 0.3, sd, 0.4, S.BARRIER); strip(sd * 0.14, 0.3, sd * 0.09, 0.88, sd, 0.05, S.BARRIER); } strip(-0.09, 0.88, 0.09, 0.88, 0, 1, S.BARRIER); }
    if (both & 1) {
      const e = hw + 1; strip(-e, -1.7, e, -1.7, 0, -1, S.BARRIER); if (L.sky) { if (fa & 64) post(g, pt(A, ka, 0, -1.7), A, W(a), L.ramp); continue; }
      const sp = spans && spans.find((q) => a > q.a && a < q.b), every = L.spans ? 8 : L.bridgeName ? 16 : R ? 10 : 5; if (a % every === 0 && !sp) pillar(g, pt(A, ka, 0, -1.7), A, hw * 0.72, L.spans ? 4 : L.bridgeName ? 3 : 1.6, spans ? P[ka + 1] + 6 : 0);
    }
  }
  if (spans) for (const q of spans) (q.kind === 'stay' ? stays : suspension)(g, L, i0, i1, frame, P, q); else if (L.bridgeName) suspension(g, L, i0, i1, frame, P);
  return g.done();
}
function boxAt(g, cx, cy, cz, ax, az, hx, hy, hz, type, A, B, wrap = [1, 1]) {
  const zx = -az, zz = ax; // local z axis
  const c = (sx, sy, sz) => [cx + ax * hx * sx + zx * hz * sz, cy + hy * sy, cz + az * hx * sx + zz * hz * sz];
  const f = (n, p, w, h) => quadN(g, p, n, [[0, 0], [w, 0], [w, h], [0, h]], A, B, wrap[0], type, 0);
  f([ax, 0, az], [c(1, -1, -1), c(1, -1, 1), c(1, 1, 1), c(1, 1, -1)], hz * 2, hy * 2); f([-ax, 0, -az], [c(-1, -1, -1), c(-1, -1, 1), c(-1, 1, 1), c(-1, 1, -1)], hz * 2, hy * 2);
  f([zx, 0, zz], [c(-1, -1, 1), c(1, -1, 1), c(1, 1, 1), c(-1, 1, 1)], hx * 2, hy * 2); f([-zx, 0, -zz], [c(-1, -1, -1), c(1, -1, -1), c(1, 1, -1), c(-1, 1, -1)], hx * 2, hy * 2);
  f([0, 1, 0], [c(-1, 1, -1), c(1, 1, -1), c(1, 1, 1), c(-1, 1, 1)], hx * 2, hz * 2);
}
const Z4 = [0, 0, 0, 0];
// Column with a wide head under an elevated road
function post(g, p, f, w, slim) { const c = slim ? 1 : 1.5, d = slim ? 0.9 : 1.05; boxAt(g, p[0], p[1] - 0.35, p[2], f[0], f[1], w * 0.86, 0.35, d + 0.35, S.BARRIER, Z4, Z4); boxAt(g, p[0], p[1] - 1.05, p[2], f[0], f[1], w * 0.5, 0.35, d + 0.15, S.BARRIER, Z4, Z4); boxAt(g, p[0], p[1] - 1.4 - 12, p[2], f[0], f[1], c, 12, d, S.BARRIER, Z4, Z4); }
function pillar(g, p, f, w, t, deep = 0) { if (deep) { const h = Math.min(45, deep) / 2; boxAt(g, p[0], p[1] - 0.75, p[2], f[0], f[1], w * 1.18, 0.75, t * 0.62, S.BARRIER, Z4, Z4); boxAt(g, p[0], p[1] - 1.5 - h, p[2], f[0], f[1], Math.min(w * 0.34, 2.6), h, t * 0.7, S.BARRIER, Z4, Z4); return; } const H = 45; boxAt(g, p[0], p[1] - H, p[2], f[0], f[1], w, H, t / 2, S.BARRIER, Z4, Z4); }
// Height of the main cable above sample i of a span
export function cable(P, q, i) { const { a, b, t0, t1, th: TH } = q, y = P[i * 4 + 1]; if (i <= t0) return y + 2 + TH * smoothPow((i - a) / (t0 - a)); if (i >= t1) return y + 2 + TH * smoothPow((b - i) / (b - t1)); const t = (i - t0) / (t1 - t0) * 2 - 1, yt = lerp(P[t0 * 4 + 1], P[t1 * 4 + 1], (i - t0) / (t1 - t0)); return Math.max(y + 3, yt + 2 + (TH - 4) * t * t + 4); }
function suspension(g, L, i0, i1, frame, P, q = null) {
  // Two towers with parabolic main cables and hangers over the bridge span.
  let a = -1, b = -1; if (q) { a = q.a; b = q.b; } else { const n = L.br.length; for (let i = 0; i < n; i++) if (L.br[i] & 1) { if (a < 0) a = i; b = i; } q = { a, b, t0: Math.round(lerp(a, b, 0.2)), t1: Math.round(lerp(a, b, 0.8)), th: 62 }; }
  const { t0, t1, th: TH } = q, C = S.RAIL + 2 + (q.tint || 0), thin = L.race ? 2 : 1; // hangers every 8 m
  for (let i = i0; i < i1; i++) {
    if (i < a || i >= b) continue; const q0 = q, F0 = frame(i), F1 = frame(i + 1);
    for (const s of [-1, 1]) {
      const e = s * (L.hw + 1.5), p = [P[i * 4] + F0[0] * e, cable(P, q0, i), P[i * 4 + 2] + F0[1] * e], q = [P[i * 4 + 4] + F1[0] * e, cable(P, q0, i + 1), P[i * 4 + 6] + F1[1] * e], r = 0.28;
      for (const [ny, nl] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const o = (c, F2, k) => [c[0] + F2[0] * (nl * r + (ny ? k * r : 0)), c[1] + ny * r + (nl ? k * r : 0), c[2] + F2[1] * (nl * r + (ny ? k * r : 0))]; quadN(g, [o(p, F0, -1), o(q, F1, -1), o(q, F1, 1), o(p, F0, 1)], [F0[0] * nl, ny, F0[1] * nl], [[0, 0], [0, 1], [1, 1], [1, 0]], Z4, Z4, 0, C, 0); }
      const y = P[i * 4 + 1]; if (p[1] - y > 1.5 && i % thin === 0) boxAt(g, p[0], (p[1] + y) / 2, p[2], F0[0], F0[1], 0.06, (p[1] - y) / 2, 0.06, C, Z4, Z4);
      if (L.race) { const w0 = (F2, k, dy) => [P[k * 4] + F2[0] * s * (L.hw + 0.9), P[k * 4 + 1] + dy, P[k * 4 + 2] + F2[1] * s * (L.hw + 0.9)]; for (const [y0, y1] of [[-7.4, -6.7], [-2.4, -1.7]]) quadN(g, [w0(F0, i, y0), w0(F1, i + 1, y0), w0(F1, i + 1, y1), w0(F0, i, y1)], [F0[0] * s, 0, F0[1] * s], [[0, 0], [0, 1], [1, 1], [1, 0]], Z4, Z4, 0, C, 0); const up = i % 2; quadN(g, [w0(F0, i, up ? -2 : -7), w0(F1, i + 1, up ? -7 : -2), w0(F1, i + 1, up ? -6.4 : -1.4), w0(F0, i, up ? -1.4 : -6.4)], [F0[0] * s, 0, F0[1] * s], [[0, 0], [0, 1], [1, 1], [1, 0]], Z4, Z4, 0, C, 0); }
      if (i === t0 || i === t1) { if (L.race) { const lo = -12, hi = y + TH + 2; for (const [k, a2, b2] of [[1, lo, y + TH * 0.36], [0.86, y + TH * 0.36, y + TH * 0.68], [0.74, y + TH * 0.68, hi]]) boxAt(g, p[0], (a2 + b2) / 2, p[2], F0[0], F0[1], 1.9 * k, (b2 - a2) / 2, 3.1 * k, C, Z4, Z4); } else boxAt(g, p[0], y + TH / 2 - 20, p[2], F0[0], F0[1], 1.5, TH / 2 + 22, 2.1, C, Z4, Z4); if (s > 0) for (const h of L.race ? [TH - 3, TH * 0.7, TH * 0.42, -9] : [TH - 3, TH * 0.62, TH * 0.28]) boxAt(g, P[i * 4], y + h, P[i * 4 + 2], F0[0], F0[1], L.hw + 1.4, L.race ? 2.3 : 1.6, L.race ? 2 : 1.4, C, Z4, Z4); }
    }
  }
}
// Cable-stayed bridge: two tall A-shaped pylons with fans of straight cables
function stays(g, L, i0, i1, frame, P, q) {
  const { a, b, t0, t1, th: TH } = q, C = S.RAIL + 2 + (q.tint || 0), e = L.hw + 1.1;
  const rod = (A, B, r, n) => { const dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2], l = Math.hypot(dx, dy, dz) || 1, d = [dx / l, dy / l, dz / l], u = [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]]; for (const [N, W] of [[n, u], [u, n]]) for (const s of [1, -1]) quadN(g, [A.map((v, k) => v + W[k] * r + N[k] * s * r), B.map((v, k) => v + W[k] * r + N[k] * s * r), B.map((v, k) => v - W[k] * r + N[k] * s * r), A.map((v, k) => v - W[k] * r + N[k] * s * r)], [N[0] * s, N[1] * s, N[2] * s], [[0, 0], [0, 1], [1, 1], [1, 0]], Z4, Z4, 0, C, 0); };
  for (const t of [t0, t1]) {
    const F0 = frame(t), y = P[t * 4 + 1], c = [P[t * 4], y, P[t * 4 + 2]], top = (h) => [c[0], y + h, c[2]];
    if (t >= i0 && t < i1) { for (const s of [-1, 1]) { const foot = [c[0] + F0[0] * s * (L.hw + 7), -12, c[2] + F0[1] * s * (L.hw + 7)], knee = [c[0] + F0[0] * s * (L.hw + 4.2), y + 6, c[2] + F0[1] * s * (L.hw + 4.2)], head = [c[0] + F0[0] * s * 1.6, y + TH * 0.66, c[2] + F0[1] * s * 1.6]; rod(foot, knee, 2.4, [F0[2], 0, F0[3]]); rod(knee, head, 2, [F0[2], 0, F0[3]]); } boxAt(g, c[0], y + TH * 0.83, c[2], F0[0], F0[1], 2.7, TH * 0.17 + 1, 2.4, C, Z4, Z4); boxAt(g, c[0], y - 4, c[2], F0[0], F0[1], L.hw + 5, 1.8, 2, C, Z4, Z4); }
    for (let i = Math.max(i0, a); i < Math.min(i1, b); i++) { const k = i - t; if ((k & 3) || !k || Math.abs(k) > (t1 - t0) / 2 - 1) continue; const f = Math.min(1, Math.abs(k) / ((t1 - t0) / 2)), F1 = frame(i); for (const s of [-1, 1]) rod([P[i * 4] + F1[0] * s * e, P[i * 4 + 1] + 0.4, P[i * 4 + 2] + F1[1] * s * e], top(TH * lerp(0.7, 0.97, f)), 0.11, [F0[0], 0, F0[1]]); }
  }
}
const smoothPow = (t) => Math.pow(clamp(t, 0, 1), 1.35);

// ------------------------------------------------------------------ street grids
export function gridChunks(grid) { const C = grid.majors ? 3 : 8, out = []; for (let j = 0; j < grid.nv; j += C) for (let i = 0; i < grid.nu; i += C) out.push([i, j, Math.min(i + C, grid.nu), Math.min(j + C, grid.nv)]); return out; }

export function buildGround(grid, c) {
  const g = new Geo(8192, 16384), p = [0, 0];
  const V = (u, v, dy, t, a, b, e = 0, k = 0, n = null) => { grid.toWorld(u, v, p); return g.vert(p[0], grid.h(u, v) + dy, p[1], n ? n[0] : 0, n ? n[1] : 1, n ? n[2] : 0, a, b, Z4, Z4, e, t, k); };
  const patch = (u0, v0, u1, v1, dy, t, fa, step = 14, e = 0, k = 0) => { if (grid.hn) step = 5; const nu = Math.max(1, Math.ceil((u1 - u0) / step)), nv = Math.max(1, Math.ceil((v1 - v0) / step)), I = []; for (let b = 0; b <= nv; b++) for (let a = 0; a <= nu; a++) { const u = lerp(u0, u1, a / nu), v = lerp(v0, v1, b / nv), q = fa ? fa(u, v) : [u, v]; I.push(V(u, v, dy, t, q[0], q[1], e, k)); } for (let b = 0; b < nv; b++) for (let a = 0; a < nu; a++) { const q = b * (nu + 1) + a; g.quad(I[q + nu + 1], I[q + nu + 2], I[q + 1], I[q]); } };
  const cs = Math.cos(grid.ang || 0), sn = Math.sin(grid.ang || 0), rc = grid.rc || (grid.majors ? 6 : 4);
  const type = (hw) => (hw === 11 ? 2 : hw === 7 ? 1 : 8);
  const gate = (i, j, du, dv) => (grid.gates || []).some((q) => q[0] === i && q[1] === j && q[2] === du && q[3] === dv);
  for (let j = c[1]; j < c[3]; j++) for (let i = c[0]; i < c[2]; i++) {
    const U = grid.U[i], VV = grid.V[j], a = grid.uw[i], b = grid.vw[j], hR = grid.hasH(i, j), hL = grid.hasH(i - 1, j), vD = grid.hasV(i, j), vU = grid.hasV(i, j - 1);
    if (!(hR || hL || vD || vU)) continue;
    const E = 9; // straight run reserved for the junction box
    patch(U - a, VV - b, U + a, VV + b, 0, S.PLAIN);
    const blk = (x, y) => grid.lotAt(x, y) >= 0;
    if (hR || gate(i, j, 1, 0)) patch(U + a, VV - b - (vU && blk(i, j - 1) ? rc : 0), U + a + rc, VV + b + (vD && blk(i, j) ? rc : 0), 0, S.PLAIN); if (hL || gate(i, j, -1, 0)) patch(U - a - rc, VV - b - (vU && blk(i - 1, j - 1) ? rc : 0), U - a, VV + b + (vD && blk(i - 1, j) ? rc : 0), 0, S.PLAIN);
    if (vD || gate(i, j, 0, 1)) patch(U - a, VV + b, U + a, VV + b + rc, 0, S.PLAIN); if (vU || gate(i, j, 0, -1)) patch(U - a, VV - b - rc, U + a, VV - b, 0, S.PLAIN);
    const sg = grid.sig ? grid.sig[j * grid.nu + i] : 0;
    if (hR) { const u0 = U + a + rc, u1 = grid.U[i + 1] - grid.uw[i + 1] - rc, k = (sg ? 1 : 0) + (grid.sig && grid.sig[j * grid.nu + i + 1] ? 2 : 0) + 4; for (const [l0, l1] of [[-b, -b * 0.5], [-b * 0.5, 0], [0, b * 0.5], [b * 0.5, b]]) patch(u0, VV + l0, u1, VV + l1, 0, type(b), (u, v) => [v - VV, u - u0], 13, u1 - u0, k); skirt(i, j, 0, u0 - rc, u1 + rc); }
    if (vD) { const v0 = VV + b + rc, v1 = grid.V[j + 1] - grid.vw[j + 1] - rc, k = (sg ? 1 : 0) + (grid.sig && grid.sig[(j + 1) * grid.nu + i] ? 2 : 0) + 4; for (const [l0, l1] of [[-a, -a * 0.5], [-a * 0.5, 0], [0, a * 0.5], [a * 0.5, a]]) patch(U + l0, v0, U + l1, v1, 0, type(a), (u, v) => [U - u, v - v0], 13, v1 - v0, k); skirt(i, j, 1, v0 - rc, v1 + rc); }
  }
  // Grass verge where a road has no block beside it
  function skirt(i, j, ax, s0, s1) {
    for (const sd of [-1, 1]) { const lot = ax ? grid.lotAt(sd < 0 ? i - 1 : i, j) : grid.lotAt(i, sd < 0 ? j - 1 : j); if (lot >= 0) continue; const hw = ax ? grid.uw[i] : grid.vw[j], c0 = ax ? grid.U[i] : grid.V[j], n = Math.ceil((s1 - s0) / 14); let prev = null;
      for (let k = 0; k <= n; k++) { const s = lerp(s0, s1, k / n), P = (l, dy) => (ax ? V(c0 + l * sd, s, dy, S.SHOULDER, l, s) : V(s, c0 + l * sd, dy, S.SHOULDER, l, s)), q = [P(hw, 0), P(hw + 2.8, -0.95)]; if (prev) { if ((sd > 0) !== !!ax) g.quad(prev[0], prev[1], q[1], q[0]); else g.quad(q[0], q[1], prev[1], prev[0]); } prev = q; } }
  }
  const sw = grid.majors ? 4.5 : 2.6, done = new Set();
  for (let j = c[1]; j < Math.min(c[3], grid.bh); j++) for (let i = c[0]; i < Math.min(c[2], grid.bw); i++) {
    const L = grid.lotAt(i, j); if (L < 0 || done.has(L)) continue; done.add(L); const l = grid.lots[L]; if (l.i0 !== i || l.j0 !== j || l.site !== undefined) continue;
    const O = [], r = l.rc, arc = (cx, cy, a0) => { for (let k = 0; k <= 5; k++) { const a = a0 + (k / 5) * Math.PI / 2; O.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, Math.cos(a), Math.sin(a)]); } }, run = (x0, y0, x1, y1, nx, ny) => { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (grid.hn ? 5 : 13)); for (let k = 1; k < n; k++) O.push([lerp(x0, x1, k / n), lerp(y0, y1, k / n), nx, ny]); };
    arc(l.u0 + r, l.v0 + r, Math.PI); run(l.u0 + r, l.v0, l.u1 - r, l.v0, 0, -1); arc(l.u1 - r, l.v0 + r, -Math.PI / 2); run(l.u1, l.v0 + r, l.u1, l.v1 - r, 1, 0); arc(l.u1 - r, l.v1 - r, 0); run(l.u1 - r, l.v1, l.u0 + r, l.v1, 0, 1); arc(l.u0 + r, l.v1 - r, Math.PI / 2); run(l.u0, l.v1 - r, l.u0, l.v0 + r, -1, 0);
    const n = O.length, iu0 = l.u0 + sw, iu1 = l.u1 - sw, iv0 = l.v0 + sw, iv1 = l.v1 - sw;
    const R = O.map(([u, v, nx, ny]) => { const N = [cs * nx - sn * ny, 0, sn * nx + cs * ny], iu = clamp(u, iu0, iu1), iv = clamp(v, iv0, iv1); return [V(u, v, -0.02, S.CURB, u + v, 0, 0, 0, N), V(u, v, CURB - 0.02, S.CURB, u + v, 0.13, 0, 0, N), V(u, v, CURB - 0.02, S.CURB, u, v), V(u - nx * 0.28, v - ny * 0.28, CURB, S.CURB, u, v), V(u - nx * 0.28, v - ny * 0.28, CURB, S.WALK, u, v), V(iu, iv, CURB, S.WALK, iu, iv)]; });
    for (let k = 0; k < n; k++) { const q = R[k], w = R[(k + 1) % n]; g.quad(q[1], w[1], w[0], q[0]); g.quad(q[3], w[3], w[2], q[2]); g.quad(q[5], w[5], w[4], q[4]); }
    const T = { downtown: S.PLAZA, midtown: S.YARD, lowrise: S.LOT, village: S.LOT, houses: S.LAWN, industrial: S.YARD, parking: S.LOT, park: S.LAWN, park1: S.LAWN, plaza: S.PLAZA, beach: S.PLAZA, stadium: S.PLAZA, dealer: S.PLAZA, fuel: S.LOT, customs: S.LOT, rows: S.LAWN, none: S.LAWN }[l.type];
    patch(iu0, iv0, iu1, iv1, CURB, T, null, 13);
    if (l.type === 'park' || l.type === 'park1') { const cu = (iu0 + iu1) / 2, cv = (iv0 + iv1) / 2; patch(iu0, cv - 1.8, iu1, cv + 1.8, CURB + 0.03, S.GRAVEL); patch(cu - 1.8, iv0, cu + 1.8, iv1, CURB + 0.032, S.GRAVEL); }
  }
  return g.done();
}

// ------------------------------------------------------------------ buildings
const pal = {
  stone: [[196, 184, 164], [172, 160, 142], [214, 206, 192], [150, 142, 132], [186, 170, 150], [205, 198, 186]],
  brick: [[142, 74, 56], [120, 62, 48], [158, 96, 70], [104, 66, 56], [176, 132, 100], [132, 82, 60]],
  apart: [[226, 224, 218], [206, 202, 194], [184, 188, 190], [232, 222, 204], [120, 116, 112], [210, 190, 168]],
  glass: [[70, 92, 110], [54, 80, 92], [92, 104, 112], [60, 74, 96], [84, 98, 92], [44, 58, 72]],
  house: [[228, 224, 214], [206, 200, 184], [176, 186, 190], [214, 196, 168], [160, 168, 150], [236, 232, 226]],
  roof: [[92, 58, 46], [70, 66, 66], [110, 74, 56], [58, 60, 66], [84, 78, 70], [122, 84, 62]],
  metal: [[170, 176, 180], [120, 140, 150], [190, 186, 174], [150, 80, 62], [96, 112, 104], [200, 204, 206]],
  sign: [[230, 60, 50], [40, 140, 230], [250, 190, 40], [60, 190, 120], [240, 240, 235], [230, 90, 160], [90, 90, 230], [250, 130, 40]],
};
const jit = (c, r, k = 14) => { const d = (r() - 0.5) * k; return c.map((q) => clamp(q + d, 0, 255) | 0); };

class Bld {
  constructor(g, R, o) { this.g = g; this.x = R[o]; this.y = R[o + 1]; this.z = R[o + 2]; const a = R[o + 3]; this.c = Math.cos(a); this.s = Math.sin(a); this.w = R[o + 4]; this.d = R[o + 5]; this.h = R[o + 6]; this.kind = R[o + 7]; this.style = R[o + 8]; this.seed = R[o + 9]; this.r = rng(this.seed * 131 + 7); this.B = [this.seed & 255, (this.seed >> 8) & 255, 0, 255]; }
  P(x, y, z) { return [this.x + this.c * x - this.s * z, this.y + y, this.z + this.s * x + this.c * z]; }
  N(x, y, z) { return [this.c * x - this.s * z, y, this.s * x + this.c * z]; }
  // Vertical wall following a polygon (outward = (dz,-dx) for this point order)
  wall(poly, y0, y1, f, bw, fh, col, o = {}) {
    const n = poly.length; let off = 0; for (let i = 0; i < n; i++) {
      if (o.only && !o.only.includes(i)) continue; const a = poly[i], b = poly[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); if (l < 0.02) continue; const nx = dz / l, nz = -dx / l, nb = Math.max(1, Math.round(l / bw)), v0 = o.v0 || 0, v1 = v0 + (y1 - y0) / fh;
      const nn = this.N(nx, 0, nz); if (o.smooth) { const m = (p) => { const q = Math.hypot(p[0], p[1]); return this.N(p[0] / q, 0, p[1] / q); }; nn.push(m(b), m(a), m(a), m(b)); }
      quadN(this.g, [this.P(b[0], y0, b[1]), this.P(a[0], y0, a[1]), this.P(a[0], y1, a[1]), this.P(b[0], y1, b[1])], nn, [[off, v0], [off + nb, v0], [off + nb, v1], [off, v1]], col.concat(this.B[0]), this.B, l / nb, f, fh); off += nb;
    }
  }
  cap(poly, y, f, col) { const g = this.g, n = this.N(0, 1, 0), I = poly.map((p) => { const q = this.P(p[0], y, p[1]); return g.vert(q[0], q[1], q[2], 0, 1, 0, p[0], p[1], col.concat(this.B[0]), this.B, 1, f, 1); }); for (let i = 1; i < I.length - 1; i++) g.tri(I[0], I[i + 1], I[i]); }
  box(x, y, z, w, h, d, f, col, o = {}) { const p = rect(w, d, x, z); this.wall(p, y, y + h, f, o.bw || w, o.fh || h, col); this.cap(p, y + h, o.top ?? f, o.topCol || col); if (o.bottom) { const g = this.g, I = p.map((q) => { const e = this.P(q[0], y, q[1]); return g.vert(e[0], e[1], e[2], 0, -1, 0, q[0], q[1], col.concat(0), this.B, 1, f, 1); }); g.tri(I[0], I[1], I[2]); g.tri(I[0], I[2], I[3]); } }
  parapet(poly, y, h, t, col) { const inn = inset(poly, t); this.wall(poly, y, y + h, F.TRIM, 4, h, col); const n = poly.length; for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n], c = inn[(i + 1) % n], d = inn[i]; quadN(this.g, [this.P(a[0], y + h, a[1]), this.P(b[0], y + h, b[1]), this.P(c[0], y + h, c[1]), this.P(d[0], y + h, d[1])], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], col.concat(0), this.B, 1, F.TRIM, 1); const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; quadN(this.g, [this.P(d[0], y, d[1]), this.P(c[0], y, c[1]), this.P(c[0], y + h, c[1]), this.P(d[0], y + h, d[1])], this.N(-dz / l, 0, dx / l), [[0, 0], [1, 0], [1, 1], [0, 1]], col.concat(0), this.B, 1, F.TRIM, 1); } return inn; }
  slope(pts, f, col, uv) { const u = [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]], v = [pts[2][0] - pts[0][0], pts[2][1] - pts[0][1], pts[2][2] - pts[0][2]]; let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1; n = n.map((q) => q / l); if (n[1] < 0 || (Math.abs(n[1]) < 1e-3 && n[2] * pts[0][2] + n[0] * pts[0][0] < 0)) n = n.map((q) => -q); const p = pts.map((q) => this.P(...q)); if (p.length === 3) p.push(p[2]); uv = uv.slice(); if (uv.length === 3) uv.push(uv[2]); quadN(this.g, p, this.N(...n), uv, col.concat(this.B[0]), this.B, 1, f, 1); }
}
const rect = (w, d, x = 0, z = 0) => [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]];
const chamfer = (w, d, c) => [[-w / 2 + c, -d / 2], [w / 2 - c, -d / 2], [w / 2, -d / 2 + c], [w / 2, d / 2 - c], [w / 2 - c, d / 2], [-w / 2 + c, d / 2], [-w / 2, d / 2 - c], [-w / 2, -d / 2 + c]];
const ngon = (w, d, n) => { const p = []; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 - Math.PI / 2; p.push([(Math.cos(a) * w) / 2, (Math.sin(a) * d) / 2]); } return p; };
const inset = (p, t) => { let cx = 0, cz = 0; for (const q of p) { cx += q[0]; cz += q[1]; } cx /= p.length; cz /= p.length; let mx = 0, mz = 0; for (const q of p) { mx = Math.max(mx, Math.abs(q[0] - cx)); mz = Math.max(mz, Math.abs(q[1] - cz)); } return p.map((q) => [cx + (q[0] - cx) * (1 - t / mx), cz + (q[1] - cz) * (1 - t / mz)]); };

export function building(g, R, o, lod, C = Bld) {
  const b = new C(g, R, o), r = b.r, { w, d, h, style } = b, hi = lod === 0, G = 4.4;
  const trim = (c) => c.map((q) => clamp(q * 0.82 + 12, 0, 255) | 0), shopCol = jit(pal.stone[style % 6], r);
  const roofStuff = (p, y, W, D, n) => { if (!hi) return; for (let i = 0; i < n; i++) { const bw = 1.6 + r() * 3.4, bd = 1.6 + r() * 3, bh = 1 + r() * 1.8; if (W < bw + 3 || D < bd + 3) continue; b.box((r() - 0.5) * (W - bw - 2), y, (r() - 0.5) * (D - bd - 2), bw, bh, bd, F.METAL, jit([176, 178, 178], r), { bw: 1.2, fh: 1.2, top: F.TRIM }); } };
  const shops = (p, col, W, D) => { b.wall(p, -1, 0, F.TRIM, 4, 1, trim(col)); b.wall(p, 0, G, F.SHOP, 5.2, G, col); if (hi) { b.box(0, G - 0.12, 0, W + 0.5, 0.3, D + 0.5, F.TRIM, trim(col), { bottom: true }); for (let x = -W / 2 + 3; x < W / 2 - 2; x += 5.2) { const z = D / 2; if (r() < 0.55) { const c = jit(pal.sign[(r() * 8) | 0], r).map((q) => (q * 0.62) | 0), a = 1.9; b.slope([[x - a, 3.25, z + 0.05], [x + a, 3.25, z + 0.05], [x + a, 2.6, z + 1.35], [x - a, 2.6, z + 1.35]], F.CLOTH, c, [[0, 0], [3, 0], [3, 1], [0, 1]]); b.slope([[x - a, 2.6, z + 1.35], [x + a, 2.6, z + 1.35], [x + a, 2.38, z + 1.36], [x - a, 2.38, z + 1.36]], F.CLOTH, c, [[0, 1], [3, 1], [3, 1.2], [0, 1.2]]); } } } };
  switch (b.kind) {
    case KIND.GLASS: case KIND.ROUND: {
      const col = jit(pal.glass[style % 6], r, 20), fh = 3.9, round = b.kind === KIND.ROUND, m = Math.min(w, d), W = round ? m : w, D = round ? m : d, form = (r() * 4) | 0;
      const mk = (k) => (round ? ngon(W * k, D * k, hi ? 28 : 12) : form === 0 ? chamfer(W * k, D * k, m * 0.12) : rect(W * k, D * k));
      const pod = Math.min(h * 0.3, 2 * G + fh), base = round ? ngon(W, D, hi ? 28 : 12) : rect(w, d); let k = h > 60 ? 0.84 : 1, y = 0;
      b.wall(base, -1, 0, F.TRIM, 4, 1, [70, 72, 76]); b.wall(base, 0, G * 1.6, F.CURTAIN, 2.6, G * 1.6, col, { smooth: round });
      y = G * 1.6; if (k < 1) { const yp = y + Math.round(pod / fh) * fh; b.wall(base, y, yp, F.CURTAIN, 1.6, fh, col, { smooth: round, v0: 1 }); b.cap(base, yp, F.ROOF, [120, 120, 118]); if (hi) b.parapet(base, yp, 0.9, 0.35, [90, 94, 98]); y = yp; } else if (hi) b.box(0, y - 0.2, 0, W + 0.6, 0.35, D + 0.6, F.TRIM, [60, 62, 66], { bottom: true });
      const tiers = form === 1 && h > 90 ? 3 : form === 2 && h > 70 ? 2 : 1; for (let t = 0; t < tiers; t++) { const y1 = y + Math.max(1, Math.round(((h - y) / (tiers - t)) / fh)) * fh, p = mk(k); b.wall(p, y, y1, F.CURTAIN, form === 3 ? 3.2 : 1.6, fh, col, { smooth: round, v0: 5 + t * 40 }); b.cap(p, y1, F.ROOF, [112, 114, 116]); if (hi) { b.parapet(p, y1, 1.3, 0.3, [88, 92, 96]); if (t === tiers - 1) roofStuff(p, y1, W * k * 0.6, D * k * 0.6, 5); } y = y1; k *= 0.8; }
      if (h > 120) { const s = k / 0.8; b.box(0, y, 0, W * s * 0.5, 6, D * s * 0.5, F.METAL, [130, 136, 142], { bw: 1, fh: 6, top: F.ROOF }); if (r() < 0.55) b.box(0, y + 6, 0, 0.8, 22 + r() * 18, 0.8, F.TRIM, [150, 150, 154]); if (r() < 0.6) b.wall(rect(W * s * 0.5 + 0.3, D * s * 0.5 + 0.3), y + 1.5, y + 5, F.SIGN, W * s * 0.5, 3.5, jit(pal.sign[(r() * 8) | 0], r), { only: [2, 0] }); }
      break;
    }
    case KIND.STONE: {
      const col = jit(pal.stone[style % 6], r, 26), fh = 3.6, base = rect(w, d); shops(base, col, w, d); let y = G, k = 1; const tiers = h > 95 ? 3 : h > 50 ? 2 : 1, bw = 2.5 + (style % 3) * 0.5;
      for (let t = 0; t < tiers; t++) { const frac = tiers === 1 ? 1 : t === 0 ? 0.42 : t === 1 && tiers === 3 ? 0.6 : 1, y1 = y + Math.max(2, Math.round(((h - y) * frac) / fh)) * fh, p = rect(w * k, d * k); b.wall(p, y, y1, F.STONE, bw, fh, col, { v0: 1 + t * 30 }); b.cap(p, y1, F.ROOF, [128, 122, 114]); if (hi) { b.box(0, y1 - 0.7, 0, w * k + 1, 0.55, d * k + 1, F.TRIM, trim(col), { bottom: true }); b.parapet(p, y1, 1.1, 0.35, trim(col)); } y = y1; k *= 0.78; }
      roofStuff(null, y, w * k, d * k, 4); if (h > 130) { b.box(0, y, 0, w * k * 0.6, 7, d * k * 0.6, F.STONE, col, { bw, fh, top: F.ROOF }); b.box(0, y + 7, 0, w * k * 0.32, 6, d * k * 0.32, F.TRIM, trim(col)); if (r() < 0.6) b.box(0, y + 13, 0, 0.7, 20, 0.7, F.TRIM, [160, 160, 160]); } break;
    }
    case KIND.BRICK: {
      const col = jit(pal.brick[style % 6], r, 26), fh = 3.3, base = rect(w, d), n = Math.max(1, Math.round((h - G) / fh)), y1 = G + n * fh; shops(base, jit(pal.stone[(style + 2) % 6], r), w, d); b.wall(base, G, y1, F.BRICK, 2.7, fh, col, { v0: 1 }); b.cap(base, y1, F.ROOF, [104, 98, 92]);
      if (hi) { const c = jit([188, 176, 156], r); b.parapet(base, y1, 0.9, 0.35, col); b.box(0, y1 - 0.25, 0, w + 0.8, 0.5, d + 0.8, F.TRIM, c, { bottom: true, top: F.ROOF }); roofStuff(null, y1, w, d, 3); if (r() < 0.35) { b.box(w * 0.2, y1, -d * 0.2, 0.2, 2.4, 0.2, F.TRIM, [60, 50, 44]); const q = ngon(3, 3, 12).map((e) => [e[0] + w * 0.2, e[1] - d * 0.2]); b.wall(q, y1 + 2.2, y1 + 5.4, F.METAL, 0.4, 3.2, [112, 78, 54]); b.cap(q, y1 + 5.4, F.TRIM, [90, 64, 46]); } } break;
    }
    case KIND.APART: {
      const col = jit(pal.apart[style % 6], r, 20), fh = 3.2, n = Math.max(2, Math.round((h - G) / fh)), y1 = G + n * fh, base = rect(w, d); shops(base, col, w, d); b.wall(base, G, y1, F.APART, 3.6, fh, col, { v0: 1 }); b.cap(base, y1, F.ROOF, [130, 128, 124]);
      if (hi) { b.parapet(base, y1, 1, 0.3, col); roofStuff(null, y1, w, d, 3); const c = trim(col), pat = (r() * 3) | 0, bays = Math.max(1, Math.round(w / 3.6)), bw = w / bays; for (let f = 0; f < n; f++) for (const s of [1, -1]) { const spans = pat === 0 ? [[-w / 2 + 0.2, w / 2 - 0.2]] : []; if (pat) for (let q = pat - 1; q < bays; q += pat === 1 ? 2 : 3) spans.push([-w / 2 + q * bw + 0.15, -w / 2 + (q + 1) * bw - 0.15]); for (const [a, e] of spans) { const y = G + f * fh, z = s * (d / 2 + 0.72); b.box((a + e) / 2, y - 0.1, z, e - a, 0.2, 1.44, F.TRIM, c, { bottom: true }); const P0 = [[a, z + s * 0.7], [e, z + s * 0.7]]; const g0 = [[P0[0][0], y + 0.1], [P0[1][0], y + 0.1]]; quadN(g, [b.P(a, y + 0.1, z + s * 0.7), b.P(e, y + 0.1, z + s * 0.7), b.P(e, y + 1.05, z + s * 0.7), b.P(a, y + 1.05, z + s * 0.7)], b.N(0, 0, s), [[0, 0], [(e - a) / 0.12, 0], [(e - a) / 0.12, 1], [0, 1]], [70, 74, 78, 0], b.B, 1, F.RAILING, 1); } } } break;
    }
    case KIND.SHOP: {
      const col = jit(pal.apart[style % 6], r, 30), base = rect(w, d), y1 = Math.max(5, h); shops(base, col, w, d); if (y1 > 6) b.wall(base, G, y1, F.BRICK, 2.8, 3.3, col, { v0: 1 }); else b.wall(base, G, y1, F.TRIM, 4, 1, col); b.cap(base, y1, F.ROOF, [118, 114, 108]);
      if (hi) { b.parapet(base, y1, 0.8, 0.3, trim(col)); roofStuff(null, y1, w, d, 2); const c = pal.sign[(r() * 8) | 0], sw = Math.min(w * 0.6, 7); b.box(0, G - 0.75, d / 2 + 0.12, sw, 0.62, 0.2, F.SIGN, c, { bw: sw, fh: 0.62 }); } break;
    }
    // Parisian block: shop floor, tall windows, long balconies and a zinc mansard with dormers
    case KIND.HAUSS: {
      const col = jit([[214, 202, 178], [206, 194, 172], [222, 212, 192], [198, 184, 160], [216, 206, 188], [208, 198, 180]][style % 6], r, 12), fh = 3.35, n = Math.max(2, Math.round((h - G - 3.4) / fh)), y1 = G + n * fh, base = rect(w, d), zinc = jit([[96, 104, 112], [84, 90, 100], [106, 112, 118]][style % 3], r, 10), t = trim(col); b.wall(base, -1, 0, F.TRIM, 4, 1, t); b.wall(base, 0, G, F.SHOP, 4.4, G, col); b.wall(base, G, y1, F.STONE, 2.15, fh, col, { v0: 1 });
      const X = w / 2, Q = [[d / 2, y1], [d / 2 - 1.3, y1 + 3.1], [0, y1 + 4.1]]; for (const s of [-1, 1]) { for (let i = 0; i < 2; i++) b.slope([[-X, Q[i][1], s * Q[i][0]], [X, Q[i][1], s * Q[i][0]], [X, Q[i + 1][1], s * Q[i + 1][0]], [-X, Q[i + 1][1], s * Q[i + 1][0]]], F.METAL, zinc, [[0, 0], [w, 0], [w, 1], [0, 1]]); b.slope([[s * X, y1, -d / 2], [s * X, y1, d / 2], [s * X, y1 + 3.1, d / 2 - 1.3], [s * X, y1 + 3.1, -d / 2 + 1.3]], F.WALL, t, [[0, 0], [1, 0], [1, 1], [0, 1]]); b.slope([[s * X, y1 + 3.1, -d / 2 + 1.3], [s * X, y1 + 3.1, d / 2 - 1.3], [s * X, y1 + 4.1, 0]], F.WALL, t, [[0, 0], [1, 0], [0.5, 1]]); }
      if (hi) { const bay = Math.max(1, Math.round(w / 2.15)), bw = w / bay; b.box(0, G - 0.2, 0, w, 0.32, d + 0.5, F.TRIM, t, { bottom: true }); b.box(0, y1 - 0.45, 0, w, 0.45, d + 1, F.TRIM, t, { bottom: true }); for (const s of [1, -1]) { for (const f of n > 3 ? [1, n - 1] : [1]) { const y = G + f * fh, z = s * (d / 2 + 0.45); b.box(0, y - 0.16, z, w - 0.1, 0.16, 0.9, F.TRIM, t, { bottom: true }); quadN(g, [b.P(-w / 2 + 0.05, y, z + s * 0.42), b.P(w / 2 - 0.05, y, z + s * 0.42), b.P(w / 2 - 0.05, y + 0.95, z + s * 0.42), b.P(-w / 2 + 0.05, y + 0.95, z + s * 0.42)], b.N(0, 0, s), [[0, 0], [w / 0.13, 0], [w / 0.13, 1], [0, 1]], [34, 36, 40, 0], b.B, 1, F.RAILING, 1); }
          for (let k = 0; k < bay; k += 2) { const x = -w / 2 + (k + 0.5) * bw; if (Math.abs(x) > w / 2 - 0.8) continue; b.box(x, y1 + 0.35, s * (d / 2 - 0.95), 1.25, 1.95, 1.5, F.STONE, t, { bw: 1.25, fh: 1.95, top: F.METAL, topCol: zinc }); } }
        for (const s of [-1, 1]) if (r() < 0.75) { const z = (r() - 0.5) * d * 0.4; b.box(s * (w / 2 - 0.4), y1 + 2.4, z, 0.7, 3.1, 2.6, F.BRICK + 100, [168, 120, 92]); for (let q = -1; q <= 1; q++) b.box(s * (w / 2 - 0.4), y1 + 5.5, z + q * 0.75, 0.26, 0.6, 0.26, F.TRIM, [150, 84, 60]); }
        for (let x = -w / 2 + 2.2; x < w / 2 - 1.5; x += 4.4) if (r() < 0.5) { const c = jit(pal.sign[(r() * 8) | 0], r).map((q) => (q * 0.5) | 0), z = d / 2; b.slope([[x - 1.7, 3.3, z + 0.05], [x + 1.7, 3.3, z + 0.05], [x + 1.7, 2.65, z + 1.5], [x - 1.7, 2.65, z + 1.5]], F.CLOTH, c, [[0, 0], [3, 0], [3, 1], [0, 1]]); } } break;
    }
    // Old-town house: narrow, painted, gable to the street
    case KIND.GABLE: {
      if (style > 7) { // San Francisco row house: pastel paint, a bay window over the garage, white trim and a tall false front
        const col = jit([[206, 184, 196], [174, 200, 206], [222, 206, 160], [186, 204, 178], [214, 178, 152], [178, 184, 212], [226, 220, 206], [198, 152, 142]][(b.seed + style) % 8], r, 14), wh = [238, 236, 228], ac = jit(pal.sign[(b.seed >> 4) % 8], r, 20).map((q) => (q * 0.55 + 40) | 0), base = rect(w, d), n = Math.max(2, Math.round(h / 3.1)), fh = h / n, bays = Math.max(2, Math.round(w / 2.6)), sd = b.seed & 1 ? 1 : -1, bx = sd * w * 0.2, X = w / 2, Z = d / 2;
        b.wall(base, -1, 0.35, F.TRIM, 4, 1, [150, 144, 136]); b.wall(base, 0.35, h, F.HOUSE, w / bays, fh, col); b.cap(base, h, F.ROOF, [120, 116, 110]);
        if (hi) {
          const bw = Math.min(3.5, w * 0.46), p = [[bx - bw / 2, Z - 0.1], [bx + bw / 2, Z - 0.1], [bx + bw / 2 - 0.75, Z + 1.15], [bx - bw / 2 + 0.75, Z + 1.15]]; b.wall(p, fh, h - 0.35, F.HOUSE, 1.5, fh, col); for (let f = 1; f <= n; f++) { const y = f === n ? h - 0.35 : f * fh; b.wall(inset(p, -0.1), y - 0.16, y + 0.16, F.TRIM, 2, 0.3, wh); b.cap(inset(p, -0.1), y + 0.16, F.TRIM, wh); }
          b.box(0, h - 0.3, Z + 0.22, w + 0.04, 0.6, 0.7, F.TRIM, wh, { bottom: true }); for (let q = -X + 0.4; q < X - 0.2; q += 0.8) b.box(q, h - 0.6, Z + 0.24, 0.16, 0.32, 0.42, F.TRIM, wh); const top = (b.seed >> 2) % 3; if (top === 0) b.slope([[-X * 0.9, h + 0.3, Z + 0.3], [X * 0.9, h + 0.3, Z + 0.3], [0, h + 0.3 + w * 0.36, Z + 0.3]], F.WALL, ac, [[0, 0], [w, 0], [w / 2, 1]]); else if (top === 1) b.box(0, h + 0.25, Z + 0.1, w * 0.96, 1.15, 0.3, F.WALL, col, { top: F.TRIM, topCol: wh }); else b.box(bx, h + 0.25, Z + 0.1, bw, 1.7, 0.34, F.WALL, ac, { top: F.TRIM, topCol: wh });
          b.box(bx, 0, Z + 0.05, 2.7, 2.3, 0.12, F.DOOR, jit([224, 220, 210], r, 24), { bw: 2.7, fh: 2.3 }); const dx = -sd * w * 0.27; b.box(dx, 0, Z + 0.55, 1.5, 0.9, 1.1, F.TRIM, [176, 170, 160]); b.box(dx, 0.9, Z + 0.06, 1.05, 2.2, 0.14, F.DOOR, ac, { bw: 1.05, fh: 9 }); b.box(dx, 3.2, Z + 0.5, 1.7, 0.2, 1.1, F.TRIM, wh, { bottom: true }); for (const e of [-1, 1]) b.box(dx + e * 0.74, 0.9, Z + 0.92, 0.13, 2.3, 0.13, F.TRIM, wh);
        } break;
      }
      const col = jit([[212, 158, 104], [190, 100, 78], [222, 194, 132], [152, 168, 152], [222, 214, 198], [140, 154, 172], [198, 176, 150]][(b.seed + style) % 7], r, 16), rc = jit(pal.roof[(b.seed >> 3) % 6], r, 18), base = rect(w, d), n = Math.max(2, Math.round(h / 3)), fh = h / n, bays = Math.max(2, Math.round(w / 2.5)), rh = Math.min(6.5, w * (0.46 + 0.16 * r())), X = w / 2, shop = r() < 0.4, wood = [74, 56, 44]; b.wall(base, -1, 0.35, F.TRIM, 4, 1, [128, 122, 112]);
      if (shop) { b.wall(base, 0.35, fh, F.SHOP, 4.2, fh, col); b.wall(base, fh, h, F.HOUSE, w / bays, fh, col, { v0: 1 }); } else b.wall(base, 0.35, h, F.HOUSE, w / bays, fh, col);
      for (const s of [-1, 1]) { b.slope([[s * (X + 0.12), h - 0.1, -d / 2 - 0.35], [s * (X + 0.12), h - 0.1, d / 2 + 0.35], [0, h + rh, d / 2 + 0.35], [0, h + rh, -d / 2 - 0.35]], F.TILE, rc, [[0, 0], [d, 0], [d, 5], [0, 5]]); b.slope([[-X, h, (s * d) / 2], [X, h, (s * d) / 2], [0, h + rh - 0.12, (s * d) / 2]], F.WALL, col, [[0, 0], [w, 0], [w / 2, 1]]); }
      if (hi) { b.box(0, h + rh * 0.3, d / 2 + 0.02, 0.95, 1.25, 0.12, F.STONE, trim(col), { bw: 0.95, fh: 1.25 }); const k = r(); if (k < 0.42) { const c = wood; for (let f = 1; f <= n; f++) b.box(0, f * fh - 0.12, d / 2 + 0.05, w, 0.22, 0.14, F.TRIM, c); for (let q = 0; q <= bays; q++) b.box(-X + (q * w) / bays + (q === 0 ? 0.12 : q === bays ? -0.12 : 0), shop ? fh : 0.35, d / 2 + 0.05, 0.2, h - (shop ? fh : 0.35), 0.13, F.TRIM, c); } else if (k < 0.75) { const st = 5; for (let q = 0; q < st; q++) b.box(0, h + (rh * q) / st - 0.05, d / 2 + 0.2, w * (1 - q / st) + 0.3, rh / st + 0.35, 0.34, F.WALL, trim(col)); } else for (let f = shop ? 1 : 0; f < n; f++) for (let q = 0; q < bays; q++) for (const e of [-1, 1]) b.box(-X + ((q + 0.5) * w) / bays + e * 0.86 * (w / bays / 2.5) * 0.98, f * fh + fh * 0.29, d / 2 + 0.05, 0.36, fh * 0.5, 0.07, F.TRIM, [66, 88, 78]);
        if (r() < 0.8) b.box((r() < 0.5 ? -1 : 1) * w * 0.26, h + rh * 0.35, -d * 0.2, 0.8, rh * 0.75 + 0.6, 0.7, F.BRICK + 100, [150, 92, 70]); if (!shop) b.box(-X + w / bays / 2, 0, d / 2 + 0.04, 1.05, 2.15, 0.14, F.DOOR, jit([96, 58, 40], r, 50), { bw: 1.05, fh: 9 }); } break;
    }
    // Wedge building in a sharp street corner; the narrow end faces the crossing
    case KIND.FLAT: {
      const col = jit(pal.stone[style % 6], r, 22), nose = 1.6, W = w / 2 - 0.1, p = [[-W, -d / 2], [W, -d / 2], [nose, d / 2 - 1.2], [nose * 0.8, d / 2 - 0.4], [nose * 0.3, d / 2], [-nose * 0.3, d / 2], [-nose * 0.8, d / 2 - 0.4], [-nose, d / 2 - 1.2]], fh = 3.5, n = Math.max(1, Math.round((h - G) / fh)), y1 = G + n * fh, t = trim(col); b.wall(p, -1, 0, F.TRIM, 4, 1, t); b.wall(p, 0, G, F.SHOP, 4.6, G, col); b.wall(p, G, y1, F.STONE, 2.3, fh, col, { v0: 1 }); b.cap(p, y1, F.ROOF, [120, 116, 110]); const o = inset(p, -0.55); if (hi) { b.wall(o, y1 - 0.5, y1, F.TRIM, 4, 0.5, t); b.cap(o, y1, F.TRIM, t); b.wall(inset(p, -0.25), G - 0.15, G + 0.15, F.TRIM, 4, 0.3, t); } b.parapet(p, y1, 1, 0.4, t); if (hi) b.box(0, y1, -d * 0.22, Math.min(5, w * 0.3), 2.6, 4, F.METAL, [150, 152, 154], { bw: 1.2, fh: 1.3, top: F.TRIM }); break;
    }
    case KIND.WARE: { const col = jit(pal.metal[style % 6], r, 20), base = rect(w, d); b.wall(base, -1, 0.9, F.TRIM, 4, 1, [130, 130, 128]); b.wall(base, 0.9, h, F.METAL, 1, h, col); const e = 2.2; b.slope([[-w / 2 - 0.4, h, -d / 2 - 0.4], [w / 2 + 0.4, h, -d / 2 - 0.4], [w / 2 + 0.4, h + e, 0], [-w / 2 - 0.4, h + e, 0]], F.METAL, col, [[0, 0], [w, 0], [w, 1], [0, 1]]); b.slope([[-w / 2 - 0.4, h, d / 2 + 0.4], [w / 2 + 0.4, h, d / 2 + 0.4], [w / 2 + 0.4, h + e, 0], [-w / 2 - 0.4, h + e, 0]], F.METAL, col, [[0, 0], [w, 0], [w, 1], [0, 1]]); for (const s of [-1, 1]) b.slope([[(s * w) / 2, h, -d / 2], [(s * w) / 2, h, d / 2], [(s * w) / 2, h + e, 0]], F.METAL, col, [[0, 0], [d, 0], [d / 2, 1]]); if (hi) for (let x = -w / 2 + 6; x < w / 2 - 4; x += 9) { b.box(x, 0, -d / 2 - 0.05, 4.2, 4.4, 0.16, F.DOOR, [206, 206, 200], { bw: 4.2, fh: 4.4 }); } break; }
    case KIND.HOUSE: {
      if (style > 5) { // Alpine chalet: white ground floor, dark timber above, low wide roof and balconies
        const base = rect(w, d), wood = jit([[96, 58, 34], [74, 46, 30], [122, 78, 46]][style % 3], r, 16), rc = jit([84, 70, 62], r, 16), g0 = Math.min(h - 2.6, 3 + Math.max(0, h - 9.4)), rh = w * 0.24, X = w / 2 + 1.7, Zz = d / 2 + 2, y = h - 0.55; b.wall(base, -2, 0.3, F.TRIM, 4, 1, [128, 124, 118]); b.wall(base, 0.3, g0, F.HOUSE, 2.8, g0 - 0.3, [236, 232, 222]); b.wall(base, g0, h, F.HOUSE, 2.8, (h - g0) / Math.max(1, Math.round((h - g0) / 3)), wood);
        for (const s of [-1, 1]) { b.slope([[s * X, y, -Zz], [s * X, y, Zz], [0, y + rh, Zz], [0, y + rh, -Zz]], F.TILE, rc, [[-Zz, 0], [Zz, 0], [Zz, X], [-Zz, X]]); b.slope([[-w / 2, h, (s * d) / 2], [w / 2, h, (s * d) / 2], [0, h + rh * 0.8, (s * d) / 2]], F.WALL, wood, [[0, 0], [w, 0], [w / 2, 1]]); if (hi) quadN(g, [b.P(s * X, y - 0.05, -Zz), b.P(s * X, y - 0.05, Zz), b.P(0, y + rh - 0.05, Zz), b.P(0, y + rh - 0.05, -Zz)], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [90, 60, 38, 0], b.B, 1, F.TRIM, 1); }
        if (hi) { for (let f = g0; f < h - 2; f += 3) { b.box(0, f, d / 2 + 0.6, w + 0.6, 0.14, 1.2, F.TRIM, wood); b.box(0, f + 0.14, d / 2 + 1.15, w + 0.6, 0.9, 0.08, F.TRIM, wood.map((c) => c * 0.8)); b.box(0, f + 0.95, d / 2 + 1.2, w - 0.6, 0.22, 0.24, F.TRIM, [178, 44, 40]); } b.box(w * 0.24, h, -d * 0.2, 0.9, rh + 0.7, 0.9, F.TRIM, [222, 218, 208]); b.box(-w * 0.2, 0.05, d / 2 + 0.03, 1.1, 2.1, 0.1, F.DOOR, [96, 60, 36], { bw: 1, fh: 9 }); } break;
      }
      const col = jit(pal.house[style % 6], r, 22), rc = jit(pal.roof[(style + ((r() * 6) | 0)) % 6], r, 20), base = rect(w, d), hip = r() < 0.45, ov = 0.55, rh = 1.9 + r() * 1.3; b.wall(base, -1, 0.3, F.TRIM, 4, 1, [132, 128, 122]); b.wall(base, 0.3, h, F.HOUSE, 2.6, (h - 0.3) / Math.round(h / 3), col);
      const X = w / 2 + ov, Zz = d / 2 + ov, y = h - 0.12, rx = hip ? Math.max(0.4, X - Zz) : X; for (const s of [-1, 1]) { b.slope([[-X, y, s * Zz], [X, y, s * Zz], [rx, y + rh, 0], [-rx, y + rh, 0]], F.TILE, rc, [[-X, 0], [X, 0], [rx, Zz], [-rx, Zz]]); if (hip) b.slope([[s * X, y, -Zz], [s * X, y, Zz], [s * rx, y + rh, 0]], F.TILE, rc, [[-Zz, 0], [Zz, 0], [0, Zz]]); else b.slope([[(s * w) / 2, h, -d / 2], [(s * w) / 2, h, d / 2], [(s * w) / 2, h + rh * 0.86, 0]], F.WALL, col, [[0, 0], [d, 0], [d / 2, 1]]); }
      if (hi) { for (const s of [-1, 1]) quadN(g, [b.P(-X, y - 0.02, s * Zz), b.P(X, y - 0.02, s * Zz), b.P(X, y - 0.02, s * (d / 2 - 0.1)), b.P(-X, y - 0.02, s * (d / 2 - 0.1))], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [236, 234, 228, 0], b.B, 1, F.TRIM, 1);
        const gs = r() < 0.5 ? -1 : 1, gw = 3.6, gz = d / 2 - 1.6; b.box(gs * (w / 2 + gw / 2 - 0.1), 0, gz - 1.6, gw, 2.9, 6, F.WALL, col, { top: F.TILE, topCol: rc }); b.box(gs * (w / 2 + gw / 2 - 0.1), 0.05, gz + 1.42, 2.8, 2.25, 0.1, F.DOOR, [226, 224, 218], { bw: 2.8, fh: 2.25 });
        b.box(-gs * w * 0.14, 0, d / 2 + 0.9, 3.2, 0.25, 1.9, F.TRIM, [168, 162, 152]); b.box(-gs * w * 0.14, 2.6, d / 2 + 0.95, 3.4, 0.22, 2.1, F.TRIM, [230, 228, 222], { bottom: true, top: F.TILE, topCol: rc }); for (const e of [-1, 1]) b.box(-gs * w * 0.14 + e * 1.45, 0.25, d / 2 + 1.8, 0.14, 2.4, 0.14, F.TRIM, [234, 232, 226]); b.box(-gs * w * 0.14, 0.25, d / 2 + 0.03, 1, 2.1, 0.1, F.DOOR, jit([110, 60, 44], r, 60), { bw: 1, fh: 9 });
        if (r() < 0.7) b.box(w * 0.28 * gs, h, -d * 0.12, 0.9, rh + 0.8, 0.7, F.BRICK + 100, [136, 84, 66]); 
        const q = [b.P(gs * (w / 2 + gw / 2), 0.03, d / 2 - 0.2), b.P(gs * (w / 2 + gw / 2), 0.03, d / 2 + 6.5)]; quadN(g, [b.P(gs * (w / 2 + gw / 2) - 1.6, 0.03, d / 2 - 0.2), b.P(gs * (w / 2 + gw / 2) + 1.6, 0.03, d / 2 - 0.2), b.P(gs * (w / 2 + gw / 2) + 1.6, 0.03, d / 2 + 7), b.P(gs * (w / 2 + gw / 2) - 1.6, 0.03, d / 2 + 7)], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [150, 147, 140, 0], b.B, 1, F.TRIM, 1); } break;
    }
    case KIND.PARKING: { const base = rect(w, d), n = Math.round(h / 3.2); b.wall(base, -1, 0, F.TRIM, 4, 1, [140, 138, 132]); b.wall(base, 0, n * 3.2, F.GARAGE, 7, 3.2, [170, 167, 160]); b.cap(base, n * 3.2 - 0.9, F.ROOF, [110, 110, 110]); b.parapet(base, n * 3.2 - 0.9, 0.95, 0.25, [176, 172, 164]); break; }
    case KIND.BARN: { const col = [[128, 40, 32], [150, 146, 138], [96, 62, 44]][style % 3], base = rect(w, d); b.wall(base, -1, h * 0.62, F.METAL, 0.5, h, col); const y = h * 0.62, X = w / 2, L = d / 2 + 0.5, rc = [88, 88, 92]; const pr = [[X + 0.4, y - 0.1], [X * 0.62, y + 3.2], [0, y + 4.8]]; for (const s of [-1, 1]) for (let i = 0; i < 2; i++) b.slope([[s * pr[i][0], pr[i][1], -L], [s * pr[i][0], pr[i][1], L], [s * pr[i + 1][0], pr[i + 1][1], L], [s * pr[i + 1][0], pr[i + 1][1], -L]], F.METAL, rc, [[0, 0], [d, 0], [d, 1], [0, 1]]); for (const s of [-1, 1]) { b.slope([[-X, y, (s * d) / 2], [X, y, (s * d) / 2], [X * 0.62, y + 3.1, (s * d) / 2], [-X * 0.62, y + 3.1, (s * d) / 2]], F.METAL, col, [[0, 0], [w, 0], [w * 0.8, 1], [w * 0.2, 1]]); b.slope([[-X * 0.62, y + 3.1, (s * d) / 2], [X * 0.62, y + 3.1, (s * d) / 2], [0, y + 4.7, (s * d) / 2]], F.METAL, col, [[0, 0], [w, 0], [w / 2, 1]]); } b.box(0, 0, d / 2 + 0.05, 4.4, 4, 0.12, F.DOOR, [220, 216, 206], { bw: 4.4, fh: 4 }); break; }
    case KIND.HANGAR: { const n = 10, col = jit(pal.metal[style % 6], r), pt = (i) => { const a = (i / n) * Math.PI; return [(-Math.cos(a) * w) / 2, Math.pow(Math.sin(a), 0.7) * h]; }; for (let i = 0; i < n; i++) { const a = pt(i), c = pt(i + 1); b.slope([[a[0], a[1], -d / 2], [a[0], a[1], d / 2], [c[0], c[1], d / 2], [c[0], c[1], -d / 2]], F.METAL, col, [[0, 0], [d, 0], [d, 1], [0, 1]]); for (const s of [-1, 1]) b.slope([[a[0], 0, (s * d) / 2], [c[0], 0, (s * d) / 2], [c[0], c[1], (s * d) / 2], [a[0], a[1], (s * d) / 2]], F.METAL, col, [[0, 0], [w / n, 0], [w / n, 1], [0, 1]]); } b.box(0, 0, d / 2 + 0.05, w * 0.72, h * 0.72, 0.2, F.DOOR, [196, 200, 204], { bw: 5, fh: h * 0.72 }); break; }
    case KIND.TANK: { const p = ngon(w, d, hi ? 24 : 12), col = style === 3 ? [186, 190, 194] : [[222, 222, 216], [196, 200, 200], [206, 190, 168]][style % 3]; b.wall(p, -1, h, F.METAL, 1, h, col, { smooth: true }); const q = inset(p, w * 0.22), q2 = inset(p, w * 0.42); for (let i = 0; i < p.length; i++) { const j = (i + 1) % p.length, y = style === 3 ? 1.5 : 0.7; b.slope([[p[i][0], h, p[i][1]], [p[j][0], h, p[j][1]], [q[j][0], h + y * 0.7, q[j][1]], [q[i][0], h + y * 0.7, q[i][1]]], F.TRIM, col, [[0, 0], [1, 0], [1, 1], [0, 1]]); b.slope([[q[i][0], h + y * 0.7, q[i][1]], [q[j][0], h + y * 0.7, q[j][1]], [q2[j][0], h + y, q2[j][1]], [q2[i][0], h + y, q2[i][1]]], F.TRIM, col, [[0, 0], [1, 0], [1, 1], [0, 1]]); } b.cap(q2, h + (style === 3 ? 1.5 : 0.7), F.TRIM, col); break; }
  }
}
// The same building, but only noting where its roofs are: flat caps and pitched planes, in the building's own frame with heights from its foot
class RoofPlan extends Bld {
  constructor(g, R, o) { super(g, R, o); this.S = g.S; }
  wall() {} parapet() {}
  box(x, y, z, w, h, d, f, col, o = {}) { if (o.top === F.ROOF) this.cap(rect(w, d, x, z), y + h); }
  cap(p, y) { this.S.push({ p, a: 0, b: 0, c: y, lo: y, hi: y }); }
  slope(q, f) { if (f === F.CLOTH) return; const u = [q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]], v = [q[2][0] - q[0][0], q[2][1] - q[0][1], q[2][2] - q[0][2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; if (Math.abs(n[1]) < 0.3 * Math.hypot(...n)) return; const a = -n[0] / n[1], b = -n[2] / n[1], Y = q.map((k) => k[1]); this.S.push({ p: q.map((k) => [k[0], k[2]]), a, b, c: q[0][1] - a * q[0][0] - b * q[0][2], lo: Math.min(...Y), hi: Math.max(...Y) }); }
}
export function roofsOf(R, i) { const S = []; building({ S, vert: () => 0, tri() {}, quad() {} }, R, i * 11, 0, RoofPlan); return S; }

export function buildBuildings(R, list, lod) { const g = new Geo(16384, 32768); for (const i of list) building(g, R, i * 11, lod); return g.done(); }
