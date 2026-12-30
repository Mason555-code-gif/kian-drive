// Second half of the plan: carve roads, paint biomes, fill city blocks, place props, build the driving graph.
import { Noise2, rng, clamp, sat, lerp, smooth, hash2 } from '../math.js';
import { CURB } from './grid.js';
import { fillSite } from './fill.js';
import { grow, along, lengths } from './network.js';
import { coreAt as coreK } from './places.js';
import { inPoly } from './site.js';
import { outerRoads, raiseIsle, paintIsle, furnishIsle, ISLE } from './isle.js';
import { N, CELL, HALF, SEED, CLS, PROP, KIND, LAKE, AIRFIELD, CIRCUIT, RC_HWY, RC_LINK, RC_RURAL, RC_TRACK, RC_RUNWAY, RC_STREET, RC_AVENUE, RC_LANE, makeGrids, buildHeights, buildCountry } from './plan.js';

const n3 = new Noise2(SEED + 19), n4 = new Noise2(SEED + 41);
// Street coordinates of a grid sampled every 40 m; the warp is smooth enough to interpolate.
function uvField(g) { const S = 8, W = N / S + 2, F = new Float32Array(W * W * 2), o = [0, 0]; for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { g.toUV(-HALF + i * S * CELL, -HALF + j * S * CELL, o); F[(j * W + i) * 2] = o[0]; F[(j * W + i) * 2 + 1] = o[1]; } return (x, z, q) => { const a = (x + HALF) / (S * CELL), b = (z + HALF) / (S * CELL), i = a | 0, j = b | 0, u = a - i, v = b - j, k = (j * W + i) * 2, m = k + W * 2; q[0] = (F[k] * (1 - u) + F[k + 2] * u) * (1 - v) + (F[m] * (1 - u) + F[m + 2] * u) * v; q[1] = (F[k + 1] * (1 - u) + F[k + 3] * u) * (1 - v) + (F[m + 1] * (1 - u) + F[m + 3] * u) * v; }; }
export const DROP = 0.4; // terrain sits this far under road surfaces

export class Bag { constructor() { this.m = new Map(); } add(t, x, y, z, yaw = 0, s = 1, v = 0) { let a = this.m.get(t); if (!a) this.m.set(t, (a = [])); a.push(x, y, z, yaw, s, v); } out() { const o = {}; for (const [k, a] of this.m) o[k] = new Float32Array(a); return o; } }

export function buildPlan(progress = () => {}) {
  const grids = makeGrids(); progress(0.05);
  const { H, each } = buildHeights(grids); progress(0.4);
  const at = (x, z) => H[clamp(Math.round((z + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF) / CELL), 0, N - 1)];
  const o = [0, 0];
  for (const g of grids) {
    if (g.id > 0) { let s = 0, c = 0; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { g.toWorld((a * g.uR) / 2, (b * g.vR) / 2, o); s += Math.max(5, at(o[0], o[1])); c++; } g.h0 = Math.max(6.5, s / c); }
    const R = (g.reach || Math.hypot(g.uR, g.vR)) + 420, m0 = g.id ? 74 : 105, m1 = g.id ? 330 : 420, uv = (g.uvf = uvField(g));
    each(g.cx - R, g.cz - R, g.cx + R, g.cz + R, (x, z, h) => {
      uv(x, z, o); const r = g.rad(o[0], o[1]), d = r <= 1 ? 0 : Math.hypot(o[0], o[1]) * (1 - 1 / r);
      if (d > m1) return h; const w = smooth(m1, m0, d), up = g.rim && r > 0.97 ? 0.5 * smooth(-9, 0, Math.hypot(o[0], o[1]) * (1 - 1 / r)) : 0, t = g.h(o[0], o[1]) - DROP + up; return h < 1 && d > m0 ? lerp(h, t, w * w) : lerp(h, t, w);
    });
  }
  // Park lakes: the land drops away under the water
  for (const g of grids) for (const s of g.sites) for (const w of s.water) { const P = grow([[...w.p]], 4)[0]; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < P.length; i += 2) { g.toWorld(P[i], P[i + 1], o); x0 = Math.min(x0, o[0]); x1 = Math.max(x1, o[0]); z0 = Math.min(z0, o[1]); z1 = Math.max(z1, o[1]); } each(x0, z0, x1, z1, (x, z, h) => { g.toUV(x, z, o); return inPoly(P, o[0], o[1]) ? w.y - 2.6 : h; }); }
  // Marina Beach: wide flat sand between the ring highway and the sea
  each(-3100, 2960, 3000, 3900, (x, z, h) => { const k = smooth(3000, 2500, Math.abs(x)), e = z + 60 * n4.at(x / 340, 4.2); return h < 0.4 ? h : lerp(h, Math.min(h, lerp(2.7, 0.9, smooth(3060, 3330, e))), smooth(2985, 3085, e) * k); });
  progress(0.5);
  const C = buildCountry(H, grids); outerRoads(C, at); progress(0.62);
  // ---- carve. The city's main roads carry on past its edge for a stretch; the land makes room for them too
  const arms = []; { const g = grids[0], s = g.sites[0]; for (const q of g.gatesAt) for (const i of s.nodes[q.n].e) { const e = s.roads[i], S = lengths(e.p), pts = [], y = [], up = s.nodes[e.a] === s.nodes[q.n]; for (let k = 0; k <= Math.min(380, e.len) / 8; k++) { const a = along(e.p, S, up ? k * 8 : e.len - k * 8); pts.push([a[0], a[1]]); y.push(g.h(a[0], a[1])); } arms.push({ cls: RC_LINK, own: true, hw: e.hw, pts, y }); } }
  const D = new Float32Array(N * N).fill(1e4), Y = new Float32Array(N * N);
  for (const L of [...C.lines, ...arms]) {
    const P = L.pts, n = P.length, hw = L.hw || CLS[L.cls].hw; L.hw = hw; if (L.loop || L.ramp) continue;
    L.br = L.br || new Uint8Array(n);
    if (L.cls !== RC_RUNWAY && !L.own) { for (let i = 0; i < n; i++) { const t = at(P[i][0], P[i][1]); if (L.y[i] - t > (L.cls === RC_RURAL ? 11 : 8) || t < 0.6) L.br[i] = 1; } const b = L.br.slice(); for (let i = 1; i < n - 1; i++) if (b[i - 1] || b[i + 1]) L.br[i] = 1; for (let i = 0; i < 4; i++) { L.br[i] = L.closed ? L.br[i] : 0; if (!L.closed) L.br[n - 1 - i] = 0; } }
    const R = hw + 8 + 58;
    for (let i = 0; i < (L.closed ? n : n - 1); i++) {
      const j = (i + 1) % n, ax = P[i][0], az = P[i][1]; if (L.own && az > 3500) break; const dx = P[j][0] - ax, dz = P[j][1] - az, l2 = dx * dx + dz * dz, br = L.br[i] && L.br[j];
      const x0 = Math.min(ax, P[j][0]) - R, x1 = Math.max(ax, P[j][0]) + R, z0 = Math.min(az, P[j][1]) - R, z1 = Math.max(az, P[j][1]) + R;
      const i0 = clamp(Math.ceil((x0 + HALF) / CELL), 0, N - 1), i1 = clamp(Math.floor((x1 + HALF) / CELL), 0, N - 1), j0 = clamp(Math.ceil((z0 + HALF) / CELL), 0, N - 1), j1 = clamp(Math.floor((z1 + HALF) / CELL), 0, N - 1);
      for (let b = j0; b <= j1; b++) for (let a = i0; a <= i1; a++) {
        const px = -HALF + a * CELL - ax, pz = -HALF + b * CELL - az, t = clamp((px * dx + pz * dz) / l2, 0, 1), ex = px - dx * t, ez = pz - dz * t, d2 = ex * ex + ez * ez; if (d2 > R * R) continue;
        const d = Math.sqrt(d2) - hw, k = b * N + a, y = lerp(L.y[i], L.y[j], t);
        if (br) { if (d < 6 && H[k] > y - 3) H[k] = y - 3; continue; }
        if (d < D[k]) { D[k] = d; Y[k] = y; }
      }
    }
  }
  for (let k = 0; k < N * N; k++) { const d = D[k]; if (d > 70) continue; const h = H[k], t = Y[k] - DROP; if (d <= 7.6) H[k] = t; else { const bw = clamp(Math.abs(h - t) * 2.1, 9, 56); H[k] = lerp(h, t, smooth(7.6 + bw, 7.6, d)); } }
  raiseIsle(H, D);
  // Edge flags per sample: 1 bridge, 2 rail on the left, 4 rail on the right, 8 median barrier
  for (const L of C.lines) {
    const P = L.pts, n = P.length; if (L.cls === RC_RUNWAY || L.cls === RC_TRACK) continue; if (L.ramp) { for (let i = 0; i < n; i++) L.br[i] |= L.rail[i]; continue; }
    const near = new Uint8Array(n); const mark = (i, w) => { for (let k = -w; k <= w; k++) { const j = i + k; if (L.closed) near[(j + n) % n] = 1; else if (j >= 0 && j < n) near[j] = 1; } };
    if (L.closed) for (const j of C.juncs) mark(j.i, 3); else { mark(0, L.sky ? 3 : L.own ? 2 : 4); mark(n - 1, L.sky ? 3 : L.own ? 1 : 4); }
    for (let i = 0; i < n; i++) {
      const a = P[i], b = P[(i + 1) % n], c = L.closed || i < n - 1 ? 1 : -1, dx = (b[0] - a[0]) * c, dz = (b[1] - a[1]) * c, l = Math.hypot(dx, dz) || 1, rx = -dz / l, rz = dx / l;
      let f = L.br[i]; if (!near[i]) { for (const s of [-1, 1]) { const q = L.hw + 13, dr = L.own ? 0 : L.y[i] - at(a[0] + rx * s * q, a[1] + rz * s * q); if (f & 1 || dr > 3.2) f |= s < 0 ? 2 : 4; } if (L.cls === RC_HWY && (!L.open || L.sky)) f |= 8; }
      L.br[i] = f;
    }
    for (let i = 1; i < n - 1; i++) for (const m of [2, 4]) if (L.br[i - 1] & m && L.br[i + 1] & m && !near[i]) L.br[i] |= m;
    for (const [i, sd] of L.merge || []) L.br[i] &= sd < 0 ? ~2 : ~4;
  }
  progress(0.72);
  // ---- biome map: road distance, forest, farmland, urban
  const bio = new Uint8Array(N * N * 4), S = 4;
  const fo = new Float32Array((N / S + 1) ** 2), fa = new Float32Array((N / S + 1) ** 2), W = N / S + 1;
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const x = -HALF + i * S * CELL, z = -HALF + j * S * CELL, a = Math.min(i * S, N - 5), b = Math.min(j * S, N - 5), k = b * N + a, h = H[k], sl = Math.hypot(H[k + 4] - h, H[k + 4 * N] - h) / 20;
    let farm = Math.max(smooth(1150, 700, Math.hypot(x - 4200, z + 2200)), smooth(1000, 600, Math.hypot((x - 1500) * 0.7, z + 3500)), smooth(900, 500, Math.hypot(x + 4250, z - 2300)) * 0.9);
    farm *= smooth(0.16, 0.08, sl) * smooth(85, 55, h) * smooth(6, 10, h) * smooth(-0.55, -0.2, n4.fbm(x / 900, z / 900, 2));
    let f = smooth(-0.12, 0.34, n3.fbm(x / 560 + 3, z / 560, 4) + 0.42 * smooth(200, -2200, x) + 0.22 * smooth(-800, -2200, z) - 0.05);
    f *= smooth(5, 11, h) * smooth(455, 330, h + 40 * n4.at(x / 90, z / 90)) * smooth(0.95, 0.6, sl) * (1 - farm);
    f = Math.max(f, 0.06 * smooth(5, 12, h) * (1 - farm) * smooth(470, 380, h));
    fo[j * W + i] = f; fa[j * W + i] = farm;
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = (j * N + i) * 4, a = i / S, b = j / S, p = a | 0, q = b | 0, u = a - p, v = b - q, m = q * W + p;
    const L4 = (A) => lerp(lerp(A[m], A[m + 1], u), lerp(A[m + W], A[m + W + 1], u), v);
    bio[k] = clamp((D[j * N + i] + 4) * 4, 0, 255); bio[k + 1] = L4(fo) * 255; bio[k + 2] = L4(fa) * 255;
  }
  for (const g of grids) {
    const R = (g.reach || Math.hypot(g.uR, g.vR)) + 200, m0 = g.id ? 40 : 60;
    const i0 = clamp(Math.ceil((g.cx - R + HALF) / CELL), 0, N - 1), i1 = clamp(Math.floor((g.cx + R + HALF) / CELL), 0, N - 1), j0 = clamp(Math.ceil((g.cz - R + HALF) / CELL), 0, N - 1), j1 = clamp(Math.floor((g.cz + R + HALF) / CELL), 0, N - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { g.uvf(-HALF + i * CELL, -HALF + j * CELL, o); const r = g.rad(o[0], o[1]), d = r <= 1 ? 0 : Math.hypot(o[0], o[1]) * (1 - 1 / r); if (d > 160) continue; const k = (j * N + i) * 4; const w = smooth(130, m0, d); bio[k + 3] = Math.max(bio[k + 3], w * 255); bio[k + 1] *= 1 - w; bio[k + 2] *= 1 - w; }
  }
  each(AIRFIELD.x - 900, AIRFIELD.z - 260, AIRFIELD.x + 900, AIRFIELD.z + 260, (x, z, h) => { const k = (Math.round((z + HALF) / CELL) * N + Math.round((x + HALF) / CELL)) * 4; const w = smooth(900, 840, Math.abs(x - AIRFIELD.x) + 40 * n4.at(x / 80, z / 80)) * smooth(255, 215, Math.abs(z - AIRFIELD.z) + 40 * n4.at(x / 80, z / 80)); bio[k + 1] *= 1 - w; bio[k + 2] *= 1 - w; return h; });
  each(CIRCUIT.x - 400, CIRCUIT.z - 720, CIRCUIT.x + 400, CIRCUIT.z + 640, (x, z, h) => { const k = (Math.round((z + HALF) / CELL) * N + Math.round((x + HALF) / CELL)) * 4; const w = smooth(1, 0.86, Math.hypot((x - CIRCUIT.x) / 390, (z - CIRCUIT.z + 40) / 700) + 0.12 * n4.at(x / 80, z / 80)); bio[k + 1] *= 1 - 0.9 * w; bio[k + 2] *= 1 - w; return h; });
  // no woods under the elevated highways
  for (const L of C.lines) if (L.sky && !L.ramp) for (const q of L.pts) each(q[0] - 26, q[1] - 26, q[0] + 26, q[1] + 26, (x, z, h) => { const d = Math.hypot(x - q[0], z - q[1]), k = (Math.round((z + HALF) / CELL) * N + Math.round((x + HALF) / CELL)) * 4; if (d < 26) { bio[k] = Math.min(bio[k], clamp((d - L.hw + 4) * 4, 20, 255)); bio[k + 1] = bio[k + 2] = 0; } return h; });
  paintIsle(bio, H, D); progress(0.82);

  // ---- city blocks
  const B = [], props = new Bag(), lands = [];
  for (const g of grids) fillGrid(g, B, props, lands);
  fillCountry(C, H, bio, B, props, lands, grids); furnishIsle(C, props, lands);
  const buildings = new Float32Array(B); progress(0.92);
  const graph = buildGraph(grids, C); progress(0.97);
  const lines = C.lines.map((L) => { const n = L.pts.length, p = new Float32Array(n * 4); let s = 0; for (let i = 0; i < n; i++) { if (i) s += Math.hypot(L.pts[i][0] - L.pts[i - 1][0], L.pts[i][1] - L.pts[i - 1][1]); p[i * 4] = L.pts[i][0]; p[i * 4 + 1] = L.y[i]; p[i * 4 + 2] = L.pts[i][1]; p[i * 4 + 3] = s; } if (L.closed) s += Math.hypot(L.pts[0][0] - L.pts[n - 1][0], L.pts[0][1] - L.pts[n - 1][1]); return { cls: L.cls, hw: L.hw, name: L.name || null, bridgeName: L.bridgeName || null, closed: !!L.closed, taxi: !!L.taxi, len: s, p, br: L.br, bank: L.bank || null, race: L.race || null, spans: L.spans || null, plain: !!L.plain, sky: L.sky || 0, ramp: L.ramp || 0, wid: L.wid || null }; });
  // Normal (xz) + cavity map, and a min/max pyramid leaf for terrain culling
  const land = new Uint8Array(N * N * 4), mm = new Float32Array(64 * 64 * 2);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, a = i ? 1 : 0, b = i < N - 1 ? 1 : 0, c = j ? N : 0, d = j < N - 1 ? N : 0, h = H[k], nx = (H[k - a] - H[k + b]) / 10, nz = (H[k - c] - H[k + d]) / 10, l = 1 / Math.hypot(nx, 1, nz), o4 = k * 4;
    land[o4] = nx * l * 127.5 + 127.5; land[o4 + 1] = nz * l * 127.5 + 127.5; let q = 255; if (i > 7 && j > 7 && i < N - 8 && j < N - 8) { const av = (H[k - 8] + H[k + 8] + H[k - 8 * N] + H[k + 8 * N]) / 4; q = clamp(230 - (av - h) * 22, 0, 255); } land[o4 + 2] = q; land[o4 + 3] = 255;
  }
  for (let b = 0; b < 64; b++) for (let a = 0; a < 64; a++) { let lo = 1e9, hi = -1e9; for (let j = 0; j <= 32; j++) for (let i = 0; i <= 32; i++) { const h = H[Math.min(b * 32 + j, N - 1) * N + Math.min(a * 32 + i, N - 1)]; if (h < lo) lo = h; if (h > hi) hi = h; } mm[(b * 64 + a) * 2] = lo; mm[(b * 64 + a) * 2 + 1] = hi; }
  // solid things that are neither buildings nor props: ramp walls and pillars, and the parapets by the river. x z hx hz dx dz top
  const walls = C.walls.slice(); { const g = grids[0]; for (const P of g.sites[0].para) for (let i = 0; i < P.length - 2; i += 2) { const dx = P[i + 2] - P[i], dz = P[i + 3] - P[i + 1], l = Math.hypot(dx, dz), x = (P[i] + P[i + 2]) / 2, z = (P[i + 1] + P[i + 3]) / 2; if (l > 0.3) walls.push([x, z, l / 2 + 0.1, 0.3, dx / l, dz / l, g.h(x, z) + 1.15]); } }
  const juncs = C.juncs.map((j) => ({ x: j.x, z: j.z, y: j.y, dir: j.dir, i: j.i }));
  const plan = { H, bio, land, mm, grids: grids.map((g) => ({ ...g, zone: undefined, merge: undefined, uvf: undefined, skies: undefined, feet: undefined, gatesAt: undefined, walls: undefined, sites: g.sites.map((s) => ({ ...s, L: undefined, pd: undefined, find: undefined, corr: undefined, open: undefined, blocks: s.blocks.map((b) => ({ ...b, runs: undefined, fit: undefined })) })) })), lines, juncs, frees: C.frees.map((f) => ({ x: f.x, y: f.y, z: f.z })), buildings, props: props.out(), graph, lands, walls: new Float32Array(walls.flat()), isle: ISLE };
  progress(1); return plan;
}

const BS = 11; // building record stride: x y z ang w d h kind style seed gridId
export { BS };

export function fillGrid(g, B, props, lands) {
  const p = [0, 0], coreAt = g.core || coreK, big = g.majors, sw = big ? 4.5 : 2.6;
  const W = (u, v) => { g.toWorld(u, v, p); return p; };
  const put = (kind, u, v, w, d, h, rot, seed, style = 0) => { W(u, v); const x = p[0], z = p[1], a = g.yaw(u, v) + (rot * Math.PI) / 2; B.push(x, g.h(u, v) + CURB, z, a, w, d, h, kind, style, seed % 65536, g.id); };
  const prop = (t, u, v, yaw = 0, s = 1, vr = 0, dy = CURB) => { W(u, v); props.add(t, p[0], g.h(u, v) + dy, p[1], yaw - g.yaw(u, v), s, vr); }; // yaw: three.js Y rotation, 0 faces +v
  // Signals: which crossings have them, counting streets that come out of the free-form quarters
  const join = new Map(); for (const s of g.sites) for (const n of s.nodes) if (n.per && n.per < 5) { const i = g.U.findIndex((x) => Math.abs(x - n.u) < 0.01), j = g.V.findIndex((x) => Math.abs(x - n.v) < 0.01); if (i >= 0 && j >= 0) { n.g = [i, j]; join.set(j * g.nu + i, (join.get(j * g.nu + i) || 0) + n.e.length); } }
  g.sig = new Uint8Array(g.nu * g.nv);
  const deg = (i, j) => g.hasH(i, j) + g.hasH(i - 1, j) + g.hasV(i, j) + g.hasV(i, j - 1) + (join.get(j * g.nu + i) || 0);
  for (let j = 0; j < g.nv; j++) for (let i = 0; i < g.nu; i++) if (big && deg(i, j) >= 3 && (g.uw[i] === 11 || g.vw[j] === 11 || coreAt(g.U[i], g.V[j]) > 0.02)) g.sig[j * g.nu + i] = 1;
  for (const ga of g.gates || []) if (big) g.sig[ga[1] * g.nu + ga[0]] = 1;
  for (const s of g.sites) for (const n of s.nodes) if (n.g && g.sig[n.g[1] * g.nu + n.g[0]]) { n.gs = 1; n.off = g.phase(n.g[0], n.g[1]); }
  const free = { p, W, B, lands, put: (kind, u, v, w, d, h, nx, ny, seed, style = 0) => { W(u, v); B.push(p[0], g.h(u, v) + CURB, p[1], g.yaw(u, v) + Math.atan2(-nx, ny), w, d, h, kind, style, seed % 65536, g.id); }, prop: (t, u, v, nx, ny, s = 1, vr = 0, dy = CURB) => prop(t, u, v, Math.atan2(nx, ny), s, vr, dy) };
  const open = (L, u, v) => { const l = g.lots[L]; if (l.site === undefined) return true; const s = g.sites[l.site], k = s.at(u, v); return (k === 1 || k === 2) && !s.open.some((q) => Math.abs((u - q.u) * q.ny - (v - q.v) * q.nx) < q.w / 2 && Math.abs((u - q.u) * q.nx + (v - q.v) * q.ny) < q.d / 2); };
  g.lots.forEach((l, li) => {
    if (l.site !== undefined) { fillSite(g, g.sites[l.site], free, lands); return; }
    const r = rng(l.seed * 7 + li + g.seed * 1000), w = l.u1 - l.u0, d = l.v1 - l.v0, cu = (l.u0 + l.u1) / 2, cv = (l.v0 + l.v1) / 2, dist = Math.hypot(cu, cv * 1.12);
    let u0 = l.u0 + sw; const u1 = l.u1 - sw, v0 = l.v0 + sw, v1 = l.v1 - sw, iw = u1 - u0, id = v1 - v0;
    const row = (vEdge, rot, depth, minW, maxW, fn) => { let u = u0; while (u < u1 - minW * 0.7) { let bw = minW + r() * (maxW - minW); if (u1 - u - bw < minW) bw = u1 - u; fn(u + bw / 2, vEdge + (rot === 0 ? -1 : 1) * (depth / 2), bw, depth, rot); u += bw; } };
    // Buildings on all four sides; the first plot can be a convenience store that players can walk into
    const perimeter = (dp, minW, maxW, fn, mart) => {
      let first = mart && iw > 60; const s = first && g.vw[l.j1 + 1] !== 11 && g.vw[l.j0] === 11 ? -1 : 1, F = (u, v, bw, bd, rot) => fn(u, v, bw, bd, rot);
      if (first) { const cw = 17, cd = 13, vm = (s > 0 ? v1 : v0) - s * cd / 2, um = u0 + cw / 2; W(um, vm); lands.push({ t: 'mart', x: p[0], y: g.h(um, vm) + CURB, z: p[1], yaw: -g.yaw(um, vm) + (s > 0 ? 0 : Math.PI), w: cw, d: cd, seed: l.seed }); const k = u0; u0 += cw + 0.6; row(s > 0 ? v1 : v0, s > 0 ? 0 : 2, dp, minW, maxW, F); u0 = k; row(s > 0 ? v0 : v1, s > 0 ? 2 : 0, dp, minW, maxW, F); }
      else { row(v1, 0, dp, minW, maxW, F); row(v0, 2, dp, minW, maxW, F); }
      const a = v0 + (first && s < 0 ? Math.max(dp, 14) : dp) + 0.5, b = v1 - (first && s > 0 ? Math.max(dp, 14) : dp) - 0.5; if (b - a > minW * 0.8 && iw > dp * 2 + 14) for (const e of [-1, 1]) { let v = a; while (v < b - minW * 0.7) { let bw = minW + r() * (maxW - minW); if (b - v - bw < minW) bw = b - v; F(e < 0 ? u0 + dp / 2 : u1 - dp / 2, v + bw / 2, bw, dp, e < 0 ? 1 : 3); v += bw; } }
    };
    const trees = (n, a0, a1, b0, b1, t = PROP.TREE) => { for (let i = 0; i < n; i++) prop(t, lerp(a0, a1, r()), lerp(b0, b1, r()), r() * 6.28, 0.8 + r() * 0.5, (r() * 3) | 0); };
    switch (l.type) {
      case 'downtown': {
        const nu = Math.max(1, Math.round(iw / (46 + r() * 26))), nv = Math.max(1, Math.round(id / (52 + r() * 34)));
        for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) {
          const lw = iw / nu, ld = id / nv, c = 0.88 + r() * 0.1, x = u0 + lw * (a + 0.5), y = v0 + ld * (b + 0.5), core = sat(coreAt(cu, cv));
          let h = lerp(40, 190, Math.pow(core, 0.95)) * (0.5 + r() * 0.85); if (r() < 0.1 && core > 0.35) h *= 1.5; h = Math.min(h, 318);
          const k = r(), kind = k < 0.46 ? KIND.GLASS : k < 0.86 ? KIND.STONE : h > 70 ? KIND.ROUND : KIND.STONE;
          put(kind, x, y, lw * c - 2, ld * c - 2, h, nv > 1 ? (b === nv - 1 ? 0 : 2) : r() < 0.5 ? 0 : 2, (r() * 65535) | 0, (r() * 6) | 0);
        } break;
      }
      case 'midtown': {
        if (r() < 0.15) { put(r() < 0.5 ? KIND.GLASS : KIND.STONE, cu, cv, Math.min(iw - 8, 96), Math.min(id - 8, 80), 26 + r() * 44, 0, (r() * 65535) | 0, (r() * 6) | 0); if (iw < 104 && id < 88) break; }
        const f = (u, v, bw, bd, rot) => { const k = r(); put(k < 0.4 ? KIND.BRICK : k < 0.74 ? KIND.APART : KIND.STONE, u, v, bw - 0.02, bd, 13 + r() * r() * 46, rot, (r() * 65535) | 0, (r() * 6) | 0); };
        perimeter(Math.min(22, id * 0.38), 15, 28, f, l.mart); if (id > 60) trees(6, u0 + 26, u1 - 26, v0 + 26, v1 - 26); break;
      }
      // Narrow painted houses, wall to wall along the street
      case 'rows': {
        const f = (u, v, bw, bd, rot) => { const k = r(); const g8 = k < 0.86; put(g8 ? KIND.GABLE : k < 0.93 ? KIND.BRICK : KIND.APART, u, v, bw - 0.02, bd, g8 ? 9.3 + ((r() * 2) | 0) * 3 : 10 + r() * 6, rot, (r() * 65535) | 0, ((r() * 6) | 0) + (g8 ? 8 : 0)); };
        perimeter(Math.min(15, id * 0.36), 7.4, 9.6, f); trees(5, u0 + 20, u1 - 20, v0 + 20, v1 - 20); break;
      }
      case 'none': break;
      case 'lowrise': case 'village': {
        const f = (u, v, bw, bd, rot) => { const k = r(); put(k < 0.7 ? KIND.SHOP : KIND.BRICK, u, v, bw - 0.02, bd, k < 0.7 ? 5 + ((r() * 2.2) | 0) * 3.4 : 9.5 + r() * 9, rot, (r() * 65535) | 0, (r() * 6) | 0); };
        const dp = Math.min(17, id * 0.36); if (big) perimeter(dp, 9, 17, f, l.mart); else { row(v1, 0, dp, 11, 20, f); row(v0, 2, dp, 11, 20, f); }
        for (let v = v0 + dp + 6; v < v1 - dp - 5; v += 12) for (let u = u0 + 22; u < u1 - 21; u += 2.9) if (r() < 0.4) prop(PROP.PARKED, u, v, r() < 0.5 ? 0 : Math.PI, 1, (r() * 60) | 0); break;
      }
      // Walk-in places take the avenue side of the block; ordinary buildings fill the rest
      case 'dealer': case 'fuel': case 'customs': {
        const s = l.face || 1, front = s > 0 ? v1 : v0, back = s > 0 ? v0 : v1, W1 = { dealer: 58, fuel: 46, customs: 40 }[l.type], D1 = { dealer: 46, fuel: 38, customs: 30 }[l.type], vm = front - s * D1 / 2; W(cu, vm);
        const ya = -g.yaw(cu, vm) + (s > 0 ? 0 : Math.PI); lands.push({ t: l.type, brand: l.brand, x: p[0], y: g.h(cu, vm) + CURB, z: p[1], yaw: ya, w: Math.min(W1, iw), d: D1, seed: l.seed });
        if (!big) { trees(8, u0 + 2, u1 - 2, back + s * 2, back + s * 5); break; }
        const f = (u, v, bw, bd, rot) => { const k = r(), c = coreAt(u, v) > 0.1; put(c ? (k < 0.5 ? KIND.STONE : KIND.GLASS) : k < 0.4 ? KIND.SHOP : k < 0.7 ? KIND.BRICK : KIND.APART, u, v, bw - 0.02, bd, c ? 24 + r() * 60 : k < 0.4 ? 8.4 : 12 + r() * r() * 34, rot, (r() * 65535) | 0, (r() * 6) | 0); };
        const gap = (iw - W1) / 2; if (gap > 11) for (const e of [-1, 1]) f(cu + e * (W1 / 2 + gap / 2), front - s * Math.min(D1 - 6, 24) / 2, gap - 1.5, Math.min(D1 - 6, 24), s > 0 ? 0 : 2);
        const rest = id - D1 - 6; if (rest > 13) row(back, s > 0 ? 2 : 0, Math.min(rest, 24), 15, 28, f); break;
      }
      case 'houses': {
        const f = (u, v, bw, bd, rot) => {
          const s = rot === 0 ? 1 : -1, hw = Math.min(bw - 5, 10 + r() * 4), hd = 8.5 + r() * 2.5, edge = rot === 0 ? v1 : v0, hv = edge - s * (5.5 + r() * 2 + hd / 2), hu = u + (r() - 0.5) * (bw - hw - 4) * 0.6;
          put(KIND.HOUSE, hu, hv, hw, hd, r() < 0.62 ? 6.2 : 3.6, rot, (r() * 65535) | 0, (r() * 6) | 0);
          const back = edge - s * (hd + 13); if (r() < 0.75) prop(PROP.TREE, u + (r() - 0.5) * bw * 0.7, back - s * r() * 6, r() * 6, 0.65 + r() * 0.5, (r() * 3) | 0);
          if (r() < 0.45) prop(PROP.TREE, u + bw * 0.38, edge - s * 2.6, r() * 6, 0.5 + r() * 0.3, (r() * 3) | 0);
          if (r() < 0.5) prop(PROP.PARKED, u - bw / 2 + 2.3, edge - s * 3.4, rot === 0 ? 0 : Math.PI, 1, (r() * 60) | 0);
          for (let k = 0; k < bw - 5; k += 2) if (r() < 0.82) prop(PROP.HEDGE, u - bw / 2 + 5 + k, edge - s * 0.6, 0, 1, 0);
        };
        const dp = id / 2; row(v1, 0, dp, 16, 21, f); row(v0, 2, dp, 16, 21, f); for (let u = u0 + 1; u < u1; u += 2) prop(PROP.FENCE, u, cv, 0, 1, 0); break;
      }
      case 'industrial': {
        const k = r(); if (k < 0.55) { put(KIND.WARE, cu, v1 - 8 - Math.min(24, id * 0.3), iw - 12, Math.min(48, id * 0.6), 8 + r() * 6, 0, (r() * 65535) | 0, (r() * 6) | 0); for (let u = u0 + 6; u < u1 - 6; u += 3.4) if (r() < 0.45) prop(PROP.PARKED, u, v0 + 6, 0, 1, (r() * 60) | 0); }
        else if (k < 0.78) { for (let u = u0 + 12; u < u1 - 10; u += 17) for (let v = v0 + 12; v < v1 - 10; v += 17) put(KIND.TANK, u, v, 13, 13, 7 + r() * 6, 0, (r() * 65535) | 0, (r() * 3) | 0); }
        else { for (let u = u0 + 6; u < u1 - 6; u += 13) for (let v = v0 + 3; v < v1 - 2; v += 2.7) { if (((v - v0) | 0) % 14 > 9) continue; const n = (r() * 4) | 0; for (let q = 0; q < n; q++) prop(PROP.CONTAINER, u, v, Math.PI / 2, 1, (r() * 8) | 0, CURB + q * 2.6); } }
        break;
      }
      case 'parking': { if (r() < 0.45 && big) { put(KIND.PARKING, cu, cv, iw - 6, id - 6, 13 + ((r() * 3) | 0) * 3.2, 0, (r() * 65535) | 0, 0); break; }
        for (let v = v0 + 5; v < v1 - 4; v += 15.5) for (let u = u0 + 4; u < u1 - 3; u += 2.9) for (const e of [0, 5.2]) if (r() < 0.6) prop(PROP.PARKED, u, v + e, e ? 0 : Math.PI, 1, (r() * 60) | 0); trees(6, u0, u1, v0, v0 + 1); break; }
      case 'park': case 'park1': { trees(Math.min(170, (iw * id) / 95), u0 + 3, u1 - 3, v0 + 3, v1 - 3); for (let i = 0; i < iw / 16; i++) { prop(PROP.BENCH, u0 + 8 + i * 16, cv + 3, Math.PI, 1, 0); prop(PROP.LAMP, u0 + i * 16, cv - 3, 0, 0.55, 1); } break; }
      case 'plaza': { trees(10, u0 + 3, u1 - 3, v0 + 2, v0 + 5); trees(10, u0 + 3, u1 - 3, v1 - 5, v1 - 2); trees(12, u0 + 3, u0 + 8, v0 + 8, v1 - 8); trees(12, u1 - 8, u1 - 3, v0 + 8, v1 - 8); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; prop(PROP.BENCH, cu + Math.cos(a) * 13, cv + Math.sin(a) * 13, Math.PI / 2 - a, 1, 0); prop(PROP.PLANTER, cu + Math.cos(a + 0.4) * 17, cv + Math.sin(a + 0.4) * 17, 0, 1, 0); } W(cu, cv); lands.push({ t: 'fountain', x: p[0], y: g.h(cu, cv) + CURB, z: p[1], yaw: 0 }); break; }
      case 'beach': { for (let u = u0 + 3; u < u1; u += 9) { prop(PROP.PALM, u, v1 - 2, r() * 6, 0.85 + r() * 0.4, 0); prop(PROP.PALM, u + 4, v0 + 2, r() * 6, 0.85 + r() * 0.4, 0); } const f = (u, v, bw, bd, rot) => { if (r() < 0.55) put(KIND.APART, u, v, bw - 5, bd, 14 + r() * 32, rot, (r() * 65535) | 0, 6 + ((r() * 2) | 0)); else put(KIND.SHOP, u, v, bw - 3, 11, 5, rot, (r() * 65535) | 0, (r() * 6) | 0); }; row(v0 + 8, 2, Math.min(26, id * 0.45), 28, 44, f); break; }
      case 'stadium': { W(cu, cv); lands.push({ t: 'stadium', x: p[0], y: g.h(cu, cv) + CURB, z: p[1], yaw: -g.yaw(cu, cv), w: iw - 16, d: id - 16 }); trees(40, u0, u1, v0, v0 + 5); trees(40, u0, u1, v1 - 5, v1); break; }
    }
  });
  // Street furniture, following every surviving road segment
  const r = rng(g.seed + 99);
  const type0 = (ax, i, j) => { const q = g.lotAt(i, j); return q >= 0 ? (g.lots[q].site !== undefined && g.sites[g.lots[q].site].res ? 'houses' : g.lots[q].type) : 'houses'; };
  const edge = (ax, i, j) => {
    const hw = ax ? g.uw[i] : g.vw[j], A = ax ? g.V[j] : g.U[i], Z = ax ? g.V[j + 1] : g.U[i + 1], cA = ax ? g.vw[j] : g.uw[i], cZ = ax ? g.vw[j + 1] : g.uw[i + 1], c = ax ? g.U[i] : g.V[j];
    const s0 = A + cA + 9, s1 = Z - cZ - 9, at = (s, l) => (ax ? [c + l, s] : [s, c + l]), base = ax ? Math.PI / 2 : 0;
    const dist = Math.hypot(ax ? c : (A + Z) / 2, ax ? (A + Z) / 2 : c), beach = big && (ax ? (A + Z) / 2 : c) > 2380, res = !big || (type0(ax, i, j) === 'houses');
    const sides = [[-1, ax ? g.lotAt(i - 1, j) : g.lotAt(i, j - 1)], [1, g.lotAt(i, j)]], face = (sd) => (ax ? (sd > 0 ? -Math.PI / 2 : Math.PI / 2) : sd > 0 ? Math.PI : 0);
    for (const [sd, lot] of sides) {
      const has = lot >= 0, n = Math.max(1, Math.round((s1 - s0) / 31));
      for (let k = 0; k <= n; k++) { if (hw < 11 && (k & 1) === (sd > 0 ? 1 : 0)) continue; const q = at(lerp(s0, s1, k / n), sd * (hw + 0.7)); if (has && !open(lot, q[0], q[1])) continue; prop(hw === 11 ? PROP.LAMP2 : PROP.LAMP, q[0], q[1], face(sd), 1, 0, has ? CURB : 0); }
      if (!has) continue;
      const type = g.lots[lot].type; if (!ax && g.lots[lot].face === -sd && (type === 'dealer' || type === 'fuel' || type === 'customs')) continue; // keep forecourts open to the road
      if (type !== 'industrial') for (let s = s0 + 7; s < s1 - 4; s += 13 + (res ? 6 : 0)) if (r() < (res ? 0.5 : 0.8)) { const q = at(s, sd * (hw + 1.7)); if (open(lot, q[0], q[1])) prop(beach ? PROP.PALM : PROP.TREE, q[0], q[1], r() * 6, beach ? 0.9 + r() * 0.3 : 0.55 + r() * 0.25, beach ? 0 : dist < 1000 ? 0 : (r() * 3) | 0); }
      if (r() < 0.5) { const q = at(s0 - 2, sd * (hw + 0.8)); if (open(lot, q[0], q[1])) prop(PROP.HYDRANT, q[0], q[1], 0, 1, 0); }
      if (!res) { for (let k = 0; k < 2; k++) { const q = at(lerp(s0, s1, r()), sd * (hw + 1.2)); if (open(lot, q[0], q[1])) prop(PROP.BIN, q[0], q[1], face(sd), 1, 0); } if (r() < 0.25) { const q = at(lerp(s0, s1, 0.35 + r() * 0.3), sd * (hw + 2.4)); if (open(lot, q[0], q[1])) prop(PROP.SHELTER, q[0], q[1], face(sd), 1, 0); } }
      if (hw >= 7) for (let s = s0 + 4; s < s1 - 4; s += 6.6) if (r() < (res ? 0.22 : 0.45)) { const q = at(s, sd * (hw - 1.15)), qa = at(s - 3.6, sd * (hw + 0.9)), qb = at(s + 3.6, sd * (hw + 0.9)); if (open(lot, qa[0], qa[1]) && open(lot, qb[0], qb[1])) prop(PROP.PARKED, q[0], q[1], (ax ? 0 : Math.PI / 2) + (sd > 0 === !!ax ? 0 : Math.PI), 1, (r() * 60) | 0, 0); }
    }
    // Signals / stop signs for both approaches (right-hand traffic)
    for (const e of [0, 1]) {
      const ni = ax ? i : i + e, nj = ax ? j + e : j, dir = e ? 1 : -1, crossHw = ax ? g.vw[nj] : g.uw[ni], sg = g.sig[nj * g.nu + ni], c0 = ax ? g.V[nj] : g.U[ni];
      const rs = ax ? -dir : dir; // lateral sign of the driver's right-hand side
      const yaw = ax ? (dir > 0 ? Math.PI : 0) : dir > 0 ? -Math.PI / 2 : Math.PI / 2; // face the driver
      if (sg) { const q = at(c0 + dir * (crossHw + 1.2), rs * (hw + 1.1)), L = g.lotAt(g.find(g.U, q[0]), g.find(g.V, q[1])); if (L >= 0 && !open(L, q[0], q[1])) { const f = at(c0 - dir * (crossHw + 3.2), rs * (hw + 1.1)); if (open(rs > 0 === true ? sides[1][1] : sides[0][1], f[0], f[1])) { q[0] = f[0]; q[1] = f[1]; } else continue; } prop(PROP.SIGNAL, q[0], q[1], yaw, hw === 11 ? 1 : 0.8, g.phase(ni, nj) + (ax ? 100 : 0), CURB); }
      else if (deg(ni, nj) >= 3) { const q = at(c0 - dir * (crossHw + 3.2), rs * (hw + 0.7)); prop(PROP.STOP, q[0], q[1], yaw, 1, 0); }
    }
  };
  for (let j = 0; j < g.nv; j++) for (let i = 0; i < g.nu; i++) { if (g.hasH(i, j)) edge(0, i, j); if (g.hasV(i, j)) edge(1, i, j); }
}

function fillCountry(C, H, bio, B, props, lands, grids) {
  const r = rng(4242), hAt = (x, z) => H[clamp(Math.round((z + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF) / CELL), 0, N - 1)], bAt = (x, z, c) => bio[(clamp(Math.round((z + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF) / CELL), 0, N - 1)) * 4 + c];
  const free = (x, z, d) => bAt(x, z, 0) / 4 - 4 > d && bAt(x, z, 3) < 8;
  for (const L of C.lines) {
    if (L.cls === RC_RUNWAY || L.loop) continue; const P = L.pts, n = P.length; let sd = 1;
    const stepN = L.cls === RC_LINK || L.lit ? 4 : L.cls === RC_HWY ? 5 : 5;
    if (L.sky) { for (let i = 4, sd = 1; i < n - 4; i += L.ramp ? 5 : 3) { const a = P[i], b = P[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l, w = (L.wid ? L.wid[i] : L.hw) + 0.95; if (L.ramp) sd = 1; else sd = -sd; if (!(L.br[i] & (sd < 0 ? 2 : 4)) || (L.wid && L.wid[i] < 4)) continue; props.add(PROP.LAMP2, a[0] + nx * sd * w, L.y[i] + 0.3, a[1] + nz * sd * w, Math.atan2(-nx * sd, -nz * sd), L.ramp ? 0.8 : 1, 0); } continue; }
    for (let i = 3; i < n - 3; i += stepN) {
      const a = P[i], b = P[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l;
      const lit = L.lit || L.cls === RC_LINK || (L.cls === RC_HWY && C.juncs.some((j) => Math.abs(j.i - i) < 22)); // three.js yaw so +Z faces the road
      const yaw = (s) => Math.atan2(-nx * s, -nz * s);
      if (lit) { sd = -sd; const x = a[0] + nx * sd * (L.hw + 0.6), z = a[1] + nz * sd * (L.hw + 0.6); if (L.own || bAt(x, z, 0) / 4 - 4 > -1) props.add(PROP.LAMP2, x, L.y[i], z, yaw(sd), 1, 0); }
      else if (L.cls === RC_RURAL && !(L.br[i] & 1) && hAt(a[0], a[1]) < 120) { const x = a[0] + nx * (L.hw + 6), z = a[1] + nz * (L.hw + 6); if (free(x, z, 4)) props.add(PROP.POLE, x, hAt(x, z), z, Math.atan2(dx, dz), 1, 0); }
      if (L.cls === RC_HWY && i % 125 === 3) { const s = 1, x = a[0] + nx * s * (L.hw + 4), z = a[1] + nz * s * (L.hw + 4); if (!(L.br[i] & 1)) props.add(PROP.SIGN, x, hAt(x, z), z, Math.atan2(-dx, -dz), 1, (r() * 6) | 0); }
    }
  }
  const put = (kind, x, z, w, d, h, a, style = 0) => B.push(x, hAt(x, z) + 0.05, z, a, w, d, h, kind, style, (r() * 65535) | 0, -1);
  // Farmsteads and bales
  let made = 0; for (let k = 0; k < 900 && made < 46; k++) { const x = lerp(-4700, 4700, r()), z = lerp(-4300, 3200, r()); if (bAt(x, z, 2) < 170 || !free(x, z, 26) || bAt(x, z, 0) > 250 && r() < 0.6) continue; const a = r() * 6.28, c = Math.cos(a), s = Math.sin(a); if (Math.abs(hAt(x + 14, z) - hAt(x - 14, z)) > 2.4) continue; made++;
    put(KIND.BARN, x, z, 15, 22, 7, a, made % 3); put(KIND.HOUSE, x + c * 26, z + s * 26, 11, 9, 6.2, a, made % 6); put(KIND.TANK, x - s * 17 + c * 4, z + c * 17 + s * 4, 5, 5, 12, a, 3); if (r() < 0.5) put(KIND.TANK, x - s * 17 - c * 3, z + c * 17 - s * 3, 5, 5, 12, a, 3);
    for (let q = 0; q < 6; q++) { const bx = x + (r() - 0.5) * 130, bz = z + (r() - 0.5) * 130; if (free(bx, bz, 3)) props.add(PROP.TREE, bx, hAt(bx, bz) - 0.1, bz, r() * 6, 0.9 + r() * 0.5, (r() * 2) | 0); } }
  for (let k = 0; k < 5000; k++) { const x = lerp(-4700, 4700, r()), z = lerp(-4300, 3200, r()); if (bAt(x, z, 2) < 200 || !free(x, z, 6)) continue; if (hash2(Math.floor(x / 190), Math.floor(z / 150), 3) > 0.3) continue; props.add(PROP.BALE, x, hAt(x, z), z, r() * 6, 1, 0); }
  // Wind farm on the west hills
  let t = 0; for (let k = 0; k < 600 && t < 17; k++) { const x = lerp(-4600, -3900, r()), z = lerp(-1900, 300, r()); if (!free(x, z, 30) || hAt(x, z) < 50) continue; let ok = true; const T = props.m.get(PROP.TURBINE) || []; for (let i = 0; i < T.length; i += 6) if (Math.hypot(T[i] - x, T[i + 2] - z) < 210) ok = false; if (!ok) continue; props.add(PROP.TURBINE, x, hAt(x, z) - 1, z, 0.6, 1, r() * 6); t++; }
  // Rocks on slopes and shores
  for (let k = 0; k < 9000; k++) { const x = lerp(-4600, 4600, r()), z = lerp(-4600, 3900, r()), h = hAt(x, z); if (h < 0.4) continue; const sl = Math.abs(hAt(x + 10, z) - hAt(x - 10, z)) + Math.abs(hAt(x, z + 10) - hAt(x, z - 10)); if ((sl > 11 || (h < 3.2 && r() < 0.18)) && free(x, z, 4)) props.add(PROP.ROCK, x, h - 0.4, z, r() * 6, 0.6 + r() * r() * 3.4, 0); }
  // Airfield
  const A = AIRFIELD; for (let i = 0; i < 5; i++) put(KIND.HANGAR, A.x - 300 + i * 72, A.z + 172, 48, 34, 12, Math.PI, i % 3); lands.push({ t: 'tower', x: A.x + 130, y: 34, z: A.z + 172, yaw: 0 });
  // Circuit grandstand + pits
  lands.push({ t: 'grandstand', x: CIRCUIT.x + 284, y: 17, z: CIRCUIT.z + 60, yaw: -Math.PI / 2 }); lands.push({ t: 'pits', x: CIRCUIT.x + 226, y: 17, z: CIRCUIT.z + 40, yaw: Math.PI / 2 }); lands.push({ t: 'gantry', x: CIRCUIT.x + 259, y: 17, z: CIRCUIT.z + 100, yaw: Math.PI / 2 });
  // Lighthouse on the north-west cape, observatory on the summit, pier wheel at the beach
  let best = [0, 0, -1]; for (let k = 0; k < 4000; k++) { const x = lerp(-4900, -2600, r()), z = lerp(-4600, -2600, r()), h = hAt(x, z); if (h > 3 && h < 40 && hAt(x - 70, z - 70) < 0) { const s = -x - z; if (s > best[2]) best = [x, z, s]; } } if (best[2] > 0) lands.push({ t: 'lighthouse', x: best[0], y: hAt(best[0], best[1]), z: best[1], yaw: 0 });
  let top = [0, 0, 0]; for (let k = 0; k < 20000; k++) { const x = lerp(-1900, 700, r()), z = lerp(-4500, -3200, r()), h = hAt(x, z); if (h > top[2]) top = [x, z, h]; } lands.push({ t: 'mast', x: top[0], y: top[2], z: top[1], yaw: 0 });
  // Palms and parasols along Marina Beach
  for (let k = 0; k < 900; k++) { const x = lerp(-2500, 2500, r()), z = lerp(3070, 3330, r()), h = hAt(x, z); if (h < 1.2 || h > 3.1 || !free(x, z, 5)) continue; if (z < 3170) props.add(PROP.PALM, x, h - 0.1, z, r() * 6, 0.8 + r() * 0.4, 0); else if (r() < 0.8) props.add(PROP.UMBRELLA, x, h, z, r() * 6, 1, (r() * 8) | 0); }
  lands.push({ t: 'wheel', x: -150, y: hAt(-150, 3155), z: 3155, yaw: 0.2 });
  const f0 = C.frees[0]; lands.push({ t: 'lookout', x: f0.x, y: f0.y, z: f0.z, yaw: 0 });
}

function buildGraph(grids, C) {
  const nodes = [], edges = [], pts = [], key = new Map(), p = [0, 0];
  const node = (x, y, z, sig, off, k) => { nodes.push({ x, y, z, sig, off, e: [] }); if (k) key.set(k, nodes.length - 1); return nodes.length - 1; };
  const edge = (a, b, cls, hw, P, axis, name) => { const s = pts.length / 4; let l = 0; P.forEach((q, i) => { if (i) l += Math.hypot(q[0] - P[i - 1][0], q[2] - P[i - 1][2]); pts.push(q[0], q[1], q[2], l); }); const c = CLS[cls]; edges.push({ a, b, cls, hw, s, n: P.length, len: l, axis, lanes: c.lanes, lw: c.lw, med: c.med, v: c.v, name: name || null }); nodes[a].e.push(edges.length - 1); nodes[b].e.push(edges.length - 1); };
  for (const g of grids) {
    const used = (i, j) => g.hasH(i, j) || g.hasH(i - 1, j) || g.hasV(i, j) || g.hasV(i, j - 1);
    for (let j = 0; j < g.nv; j++) for (let i = 0; i < g.nu; i++) if (used(i, j)) { g.toWorld(g.U[i], g.V[j], p); node(p[0], g.h(g.U[i], g.V[j]), p[1], g.sig[j * g.nu + i], g.phase(i, j), g.id + ':' + i + ':' + j); }
    // Side streets of the free-form quarters that meet an avenue between two crossings
    const tees = new Map(); for (const s of g.sites) for (const n of s.nodes) { if (n.g) { n.id = key.get(g.id + ':' + n.g[0] + ':' + n.g[1]); continue; } g.toWorld(n.u, n.v, p); n.id = node(p[0], g.h(n.u, n.v), p[1], n.sig || 0, n.off || 0); const N = nodes[n.id]; if (n.flow) N.flow = 1; if (n.tee) N.tee = n.tee; if (n.per && n.per < 5) { const h = n.per < 3; N.tee = h ? 1 : 2; const i = h ? g.find(g.U, n.u) : g.U.findIndex((x) => Math.abs(x - n.u) < 0.01), j = h ? g.V.findIndex((x) => Math.abs(x - n.v) < 0.01) : g.find(g.V, n.v), k = (h ? 'h' : 'v') + i + ':' + j; if (!tees.has(k)) tees.set(k, []); tees.get(k).push([h ? n.u : n.v, n.id]); } }
    const seg = (i0, j0, i1, j1, hw, ax) => { const cut = [[ax ? g.V[j0] : g.U[i0], key.get(g.id + ':' + i0 + ':' + j0)], ...(tees.get((ax ? 'v' : 'h') + i0 + ':' + j0) || []).sort((a, b) => a[0] - b[0]), [ax ? g.V[j1] : g.U[i1], key.get(g.id + ':' + i1 + ':' + j1)]]; for (let q = 0; q < cut.length - 1; q++) { const P = [], n = cut.length > 2 ? 6 : 9; for (let k = 0; k < n; k++) { const x = lerp(cut[q][0], cut[q + 1][0], k / (n - 1)), u = ax ? g.U[i0] : x, v = ax ? x : g.V[j0]; g.toWorld(u, v, p); P.push([p[0], g.h(u, v), p[1]]); } edge(cut[q][1], cut[q + 1][1], hw === 11 ? RC_AVENUE : hw === 7 ? RC_STREET : RC_LANE, hw, P, ax); } };
    for (let j = 0; j < g.nv; j++) for (let i = 0; i < g.nu; i++) { if (g.hasH(i, j)) seg(i, j, i + 1, j, g.vw[j], 0); if (g.hasV(i, j)) seg(i, j, i, j + 1, g.uw[i], 1); }
    for (const s of g.sites) for (const e of s.roads) { const S = lengths(e.p), n = Math.max(2, Math.ceil(e.len / 9) + 1), P = []; for (let k = 0; k < n; k++) { const [u, v] = along(e.p, S, (e.len * k) / (n - 1)); g.toWorld(u, v, p); P.push([p[0], g.h(u, v), p[1]]); } edge(s.nodes[e.a].id, s.nodes[e.b].id, e.cls, e.hw, P, e.ax[0]); const E = edges[edges.length - 1]; E.ax = e.ax; E.cut = e.cut; if (e.one) E.one = 1; if (e.quiet) E.quiet = 1; }
  }
  const jn = new Map(); C.juncs.forEach((j, i) => jn.set(j, node(j.x, j.y, j.z, 1, (i * 7) % 26))); C.frees.forEach((f) => jn.set(f, node(f.x, f.y, f.z, 0, 0)));
  const id = (e) => (e.n !== undefined ? e.grid.sites[0].nodes[e.n].id : e.grid ? key.get(e.grid.id + ':' + e.i + ':' + e.j) : jn.get(e));
  // Out on the island the loop is cut in four; no traffic is sent over the bridge
  const far = C.outer.map((f) => node(f.x, f.y, f.z, 0, 0)), quiet = (o) => Object.assign(edges[edges.length - 1], { quiet: 1 }, o);
  // Elevated highways: traffic runs their whole length; the same road cut where its ramps join is there for finding a way
  for (const L of C.lines) if (L.sky && !L.ramp) {
    const P = L.pts.map((q, i) => [q[0], L.y[i], q[1]]), R = C.lines.filter((r) => r.ramp && (r.a.sky || r.b.sky) === L.name), at = new Map(); for (const r of R) { const t = r.a.sky ? r.a : r.b; if (!at.has(t.i)) at.set(t.i, node(P[t.i][0], P[t.i][1], P[t.i][2], 0, 0)); }
    edge(jn.get(L.a), jn.get(L.b), L.cls, L.hw, P, 1, L.name); let from = 0, was = jn.get(L.a); for (const [i, n] of [...[...at].sort((a, b) => a[0] - b[0]), [P.length - 1, jn.get(L.b)]]) { if (i === from) continue; edge(was, n, L.cls, L.hw, P.slice(from, i + 1), 1, L.name); quiet(); was = n; from = i; }
    const top = (t) => at.get(t.i), foot = (f) => grids[0].sites[0].nodes[f.n].id; for (const r of R) { const Q = r.pts.map((q, i) => [q[0], r.y[i], q[1]]); edge(r.a.sky ? top(r.a) : foot(r.a.foot), r.b.sky ? top(r.b) : foot(r.b.foot), r.cls, r.hw, Q, 0, null); quiet({ one: 1 }); }
  }
  for (const L of C.lines) {
    if (L.sky) continue; if (L.own) { if (L.taxi) continue; const P = L.pts.map((q, i) => [q[0], L.y[i], q[1]]); if (!L.loop) { edge(jn.get(L.a), far[0], L.cls, L.hw, [[L.a.x, L.a.y, L.a.z], ...P, [L.b.x, L.b.y, L.b.z]], 1, L.name); quiet(); continue; } const n = P.length, I = C.outer.map((f) => { let b = 0, d = 1e9; L.pts.forEach((q, i) => { const e = Math.hypot(q[0] - f.x, q[1] - f.z); if (e < d) { d = e; b = i; } }); return b; }); for (let k = 0; k < 4; k++) { const Q = []; for (let i = I[k]; ; i = (i + 1) % n) { Q.push(P[i]); if (i === I[(k + 1) % 4]) break; } edge(far[k], far[(k + 1) % 4], L.cls, L.hw, Q, k & 1, L.name); quiet({ lanes: 2, lw: 5.2, med: 1.4, v: 60 }); } continue; }
    if (!CLS[L.cls].lanes) continue; const P = L.pts.map((q, i) => [q[0], L.y[i], q[1]]);
    if (L.closed) { const J = [...C.juncs].sort((a, b) => a.i - b.i); J.forEach((a, k) => { const b = J[(k + 1) % J.length], Q = []; for (let i = a.i; ; i = (i + 1) % P.length) { Q.push(P[i]); if (i === b.i && Q.length > 1) break; } edge(jn.get(a), jn.get(b), L.cls, L.hw, Q, 0, L.name); }); }
    else edge(id(L.a), id(L.b), L.cls, L.hw, P, L.b && L.b.dir !== undefined ? 1 : L.a.dir !== undefined ? 1 : (L.a.grid && L.a.j !== undefined ? gateAxis(L.a) : 0), L.name);
  }
  return { nodes, edges, pts: new Float32Array(pts) };
}
const gateAxis = (g) => (g.grid.gates.find((q) => q[0] === g.i && q[1] === g.j)[3] ? 1 : 0);
