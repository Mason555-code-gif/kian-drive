// Second half of the plan: carve roads, paint biomes, fill city blocks, place props, build the driving graph.
import { Noise2, rng, clamp, sat, lerp, smooth, hash2 } from '../math.js';
import { CURB } from './grid.js';
import { N, CELL, HALF, SEED, CLS, PROP, KIND, LAKE, AIRFIELD, CIRCUIT, RC_HWY, RC_LINK, RC_RURAL, RC_TRACK, RC_RUNWAY, RC_STREET, RC_AVENUE, RC_LANE, makeGrids, buildHeights, buildCountry } from './plan.js';

const n3 = new Noise2(SEED + 19), n4 = new Noise2(SEED + 41);
export const DROP = 0.4; // terrain sits this far under road surfaces

class Bag { constructor() { this.m = new Map(); } add(t, x, y, z, yaw = 0, s = 1, v = 0) { let a = this.m.get(t); if (!a) this.m.set(t, (a = [])); a.push(x, y, z, yaw, s, v); } out() { const o = {}; for (const [k, a] of this.m) o[k] = new Float32Array(a); return o; } }

export function buildPlan(progress = () => {}) {
  const grids = makeGrids(); progress(0.05);
  const { H, each } = buildHeights(grids); progress(0.4);
  const at = (x, z) => H[clamp(Math.round((z + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF) / CELL), 0, N - 1)];
  const o = [0, 0];
  for (const g of grids) {
    if (g.id > 0) { let s = 0, c = 0; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { g.toWorld((a * g.uR) / 2, (b * g.vR) / 2, o); s += Math.max(5, at(o[0], o[1])); c++; } g.h0 = Math.max(6.5, s / c); }
    const R = Math.hypot(g.uR, g.vR) + 420, m0 = g.id ? 74 : 105, m1 = g.id ? 330 : 420;
    each(g.cx - R, g.cz - R, g.cx + R, g.cz + R, (x, z, h) => {
      g.toUV(x, z, o); const r = g.rad(o[0], o[1]), d = r <= 1 ? 0 : Math.hypot(o[0], o[1]) * (1 - 1 / r);
      if (d > m1) return h; const w = smooth(m1, m0, d); return h < 1 && d > m0 ? lerp(h, g.h(o[0], o[1]) - DROP, w * w) : lerp(h, g.h(o[0], o[1]) - DROP, w);
    });
  }
  progress(0.5);
  const C = buildCountry(H, grids); progress(0.62);
  // ---- carve
  const D = new Float32Array(N * N).fill(1e4), Y = new Float32Array(N * N);
  for (const L of C.lines) {
    const P = L.pts, n = P.length, hw = L.hw || CLS[L.cls].hw; L.hw = hw;
    L.br = new Uint8Array(n);
    if (L.cls !== RC_RUNWAY) { for (let i = 0; i < n; i++) { const t = at(P[i][0], P[i][1]); if (L.y[i] - t > (L.cls === RC_RURAL ? 11 : 8) || t < 0.6) L.br[i] = 1; } const b = L.br.slice(); for (let i = 1; i < n - 1; i++) if (b[i - 1] || b[i + 1]) L.br[i] = 1; for (let i = 0; i < 4; i++) { L.br[i] = L.closed ? L.br[i] : 0; if (!L.closed) L.br[n - 1 - i] = 0; } }
    const R = hw + 8 + 58;
    for (let i = 0; i < (L.closed ? n : n - 1); i++) {
      const j = (i + 1) % n, ax = P[i][0], az = P[i][1], dx = P[j][0] - ax, dz = P[j][1] - az, l2 = dx * dx + dz * dz, br = L.br[i] && L.br[j];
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
  // Edge flags per sample: 1 bridge, 2 rail on the left, 4 rail on the right, 8 median barrier
  for (const L of C.lines) {
    const P = L.pts, n = P.length; if (L.cls === RC_RUNWAY || L.cls === RC_TRACK) continue;
    const near = new Uint8Array(n); const mark = (i, w) => { for (let k = -w; k <= w; k++) { const j = i + k; if (L.closed) near[(j + n) % n] = 1; else if (j >= 0 && j < n) near[j] = 1; } };
    if (L.cls === RC_HWY) for (const j of C.juncs) mark(j.i, 3); else { mark(0, 4); mark(n - 1, 4); }
    for (let i = 0; i < n; i++) {
      const a = P[i], b = P[(i + 1) % n], c = L.closed || i < n - 1 ? 1 : -1, dx = (b[0] - a[0]) * c, dz = (b[1] - a[1]) * c, l = Math.hypot(dx, dz) || 1, rx = -dz / l, rz = dx / l;
      let f = L.br[i]; if (!near[i]) { for (const s of [-1, 1]) { const q = L.hw + 13, dr = L.y[i] - at(a[0] + rx * s * q, a[1] + rz * s * q); if (f & 1 || dr > 3.2) f |= s < 0 ? 2 : 4; } if (L.cls === RC_HWY) f |= 8; }
      L.br[i] = f;
    }
    for (let i = 1; i < n - 1; i++) for (const m of [2, 4]) if (L.br[i - 1] & m && L.br[i + 1] & m && !near[i]) L.br[i] |= m;
  }
  progress(0.72);
  // ---- biome map: road distance, forest, farmland, urban
  const bio = new Uint8Array(N * N * 4), S = 4;
  const fo = new Float32Array((N / S + 1) ** 2), fa = new Float32Array((N / S + 1) ** 2), W = N / S + 1;
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const x = -HALF + i * S * CELL, z = -HALF + j * S * CELL, a = Math.min(i * S, N - 5), b = Math.min(j * S, N - 5), k = b * N + a, h = H[k], sl = Math.hypot(H[k + 4] - h, H[k + 4 * N] - h) / 20;
    let farm = Math.max(smooth(1100, 2000, x) * smooth(-2100, -1500, z) * smooth(1900, 1400, z), smooth(900, 300, Math.hypot(x + 2900, (z - 2500) * 1.1)) * 0.9);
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
    const R = Math.hypot(g.uR, g.vR) + 200, m0 = g.id ? 40 : 60;
    const i0 = clamp(Math.ceil((g.cx - R + HALF) / CELL), 0, N - 1), i1 = clamp(Math.floor((g.cx + R + HALF) / CELL), 0, N - 1), j0 = clamp(Math.ceil((g.cz - R + HALF) / CELL), 0, N - 1), j1 = clamp(Math.floor((g.cz + R + HALF) / CELL), 0, N - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { g.toUV(-HALF + i * CELL, -HALF + j * CELL, o); const r = g.rad(o[0], o[1]), d = r <= 1 ? 0 : Math.hypot(o[0], o[1]) * (1 - 1 / r); if (d > 160) continue; const k = (j * N + i) * 4; const w = smooth(130, m0, d); bio[k + 3] = Math.max(bio[k + 3], w * 255); bio[k + 1] *= 1 - w; bio[k + 2] *= 1 - w; }
  }
  each(AIRFIELD.x - 1150, AIRFIELD.z - 260, AIRFIELD.x + 1150, AIRFIELD.z + 260, (x, z, h) => { const k = (Math.round((z + HALF) / CELL) * N + Math.round((x + HALF) / CELL)) * 4; const w = smooth(1150, 1080, Math.abs(x - AIRFIELD.x) + 40 * n4.at(x / 80, z / 80)) * smooth(255, 215, Math.abs(z - AIRFIELD.z) + 40 * n4.at(x / 80, z / 80)); bio[k + 1] *= 1 - w; bio[k + 2] *= 1 - w; return h; });
  each(CIRCUIT.x - 720, CIRCUIT.z - 400, CIRCUIT.x + 640, CIRCUIT.z + 400, (x, z, h) => { const k = (Math.round((z + HALF) / CELL) * N + Math.round((x + HALF) / CELL)) * 4; const w = smooth(1, 0.86, Math.hypot((x - CIRCUIT.x + 40) / 700, (z - CIRCUIT.z) / 390) + 0.12 * n4.at(x / 80, z / 80)); bio[k + 1] *= 1 - 0.9 * w; bio[k + 2] *= 1 - w; return h; });
  progress(0.82);

  // ---- city blocks
  const B = [], props = new Bag(), lands = [];
  for (const g of grids) fillGrid(g, B, props, lands);
  fillCountry(C, H, bio, B, props, lands, grids);
  const buildings = new Float32Array(B); progress(0.92);
  const graph = buildGraph(grids, C); progress(0.97);
  const lines = C.lines.map((L) => { const n = L.pts.length, p = new Float32Array(n * 4); let s = 0; for (let i = 0; i < n; i++) { if (i) s += Math.hypot(L.pts[i][0] - L.pts[i - 1][0], L.pts[i][1] - L.pts[i - 1][1]); p[i * 4] = L.pts[i][0]; p[i * 4 + 1] = L.y[i]; p[i * 4 + 2] = L.pts[i][1]; p[i * 4 + 3] = s; } if (L.closed) s += Math.hypot(L.pts[0][0] - L.pts[n - 1][0], L.pts[0][1] - L.pts[n - 1][1]); return { cls: L.cls, hw: L.hw, name: L.name || null, bridgeName: L.bridgeName || null, closed: !!L.closed, taxi: !!L.taxi, len: s, p, br: L.br }; });
  // Normal (xz) + cavity map, and a min/max pyramid leaf for terrain culling
  const land = new Uint8Array(N * N * 4), mm = new Float32Array(64 * 64 * 2);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, a = i ? 1 : 0, b = i < N - 1 ? 1 : 0, c = j ? N : 0, d = j < N - 1 ? N : 0, h = H[k], nx = (H[k - a] - H[k + b]) / 10, nz = (H[k - c] - H[k + d]) / 10, l = 1 / Math.hypot(nx, 1, nz), o4 = k * 4;
    land[o4] = nx * l * 127.5 + 127.5; land[o4 + 1] = nz * l * 127.5 + 127.5; let q = 255; if (i > 7 && j > 7 && i < N - 8 && j < N - 8) { const av = (H[k - 8] + H[k + 8] + H[k - 8 * N] + H[k + 8 * N]) / 4; q = clamp(230 - (av - h) * 22, 0, 255); } land[o4 + 2] = q; land[o4 + 3] = 255;
  }
  for (let b = 0; b < 64; b++) for (let a = 0; a < 64; a++) { let lo = 1e9, hi = -1e9; for (let j = 0; j <= 32; j++) for (let i = 0; i <= 32; i++) { const h = H[Math.min(b * 32 + j, N - 1) * N + Math.min(a * 32 + i, N - 1)]; if (h < lo) lo = h; if (h > hi) hi = h; } mm[(b * 64 + a) * 2] = lo; mm[(b * 64 + a) * 2 + 1] = hi; }
  const juncs = C.juncs.map((j) => ({ x: j.x, z: j.z, y: j.y, dir: j.dir, i: j.i }));
  const plan = { H, bio, land, mm, grids: grids.map((g) => ({ ...g, zone: undefined, merge: undefined })), lines, juncs, frees: C.frees.map((f) => ({ x: f.x, y: f.y, z: f.z })), buildings, props: props.out(), graph, lands };
  progress(1); return plan;
}

const BS = 11; // building record stride: x y z ang w d h kind style seed gridId
export { BS };

function fillGrid(g, B, props, lands) {
  const p = [0, 0], big = g.majors, sw = big ? 4.5 : 2.6;
  const W = (u, v) => { g.toWorld(u, v, p); return p; };
  const put = (kind, u, v, w, d, h, rot, seed, style = 0) => { W(u, v); const x = p[0], z = p[1], a = g.yaw(u, v) + (rot * Math.PI) / 2; B.push(x, g.h(u, v) + CURB, z, a, w, d, h, kind, style, seed % 65536, g.id); };
  const prop = (t, u, v, yaw = 0, s = 1, vr = 0, dy = CURB) => { W(u, v); props.add(t, p[0], g.h(u, v) + dy, p[1], yaw - g.yaw(u, v), s, vr); }; // yaw: three.js Y rotation, 0 faces +v
  g.lots.forEach((l, li) => {
    const r = rng(l.seed * 7 + li + g.seed * 1000), w = l.u1 - l.u0, d = l.v1 - l.v0, cu = (l.u0 + l.u1) / 2, cv = (l.v0 + l.v1) / 2, dist = Math.hypot(cu, cv * 1.12);
    const u0 = l.u0 + sw, u1 = l.u1 - sw, v0 = l.v0 + sw, v1 = l.v1 - sw, iw = u1 - u0, id = v1 - v0;
    const row = (vEdge, rot, depth, minW, maxW, fn) => { let u = u0; while (u < u1 - minW * 0.7) { let bw = minW + r() * (maxW - minW); if (u1 - u - bw < minW) bw = u1 - u; fn(u + bw / 2, vEdge + (rot === 0 ? -1 : 1) * (depth / 2), bw, depth, rot); u += bw; } };
    const trees = (n, a0, a1, b0, b1, t = PROP.TREE) => { for (let i = 0; i < n; i++) prop(t, lerp(a0, a1, r()), lerp(b0, b1, r()), r() * 6.28, 0.8 + r() * 0.5, (r() * 3) | 0); };
    switch (l.type) {
      case 'downtown': {
        const nu = iw > 100 ? 2 + (r() < 0.35 ? 1 : 0) : iw > 70 && r() < 0.6 ? 2 : 1, nv = id > 74 && r() < 0.5 ? 2 : 1;
        for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) {
          const lw = iw / nu, ld = id / nv, c = 0.86 + r() * 0.12, x = u0 + lw * (a + 0.5), y = v0 + ld * (b + 0.5), core = 1 - sat(dist / 460);
          let h = lerp(46, 175, Math.pow(core, 0.9)) * (0.55 + r() * 0.85); if (r() < 0.1 && core > 0.3) h *= 1.5; h = Math.min(h, 318);
          const k = r(), kind = k < 0.5 ? KIND.GLASS : k < 0.88 ? KIND.STONE : h > 70 ? KIND.ROUND : KIND.STONE;
          put(kind, x, y, lw * c - 3, ld * c - 3, h, nv > 1 ? (b ? 0 : 2) : r() < 0.5 ? 0 : 2, (r() * 65535) | 0, (r() * 6) | 0);
        } break;
      }
      case 'midtown': {
        if (r() < 0.22) { put(r() < 0.5 ? KIND.GLASS : KIND.STONE, cu, cv, iw - 8, id - 8, 28 + r() * 40, 0, (r() * 65535) | 0, (r() * 6) | 0); break; }
        const f = (u, v, bw, bd, rot) => { const k = r(); put(k < 0.42 ? KIND.BRICK : k < 0.75 ? KIND.APART : KIND.STONE, u, v, bw - 0.02, bd, 13 + r() * r() * 46, rot, (r() * 65535) | 0, (r() * 6) | 0); };
        const dp = Math.min(24, id * 0.42); row(v1, 0, dp, 18, 34, f); row(v0, 2, dp, 18, 34, f); if (id - dp * 2 > 8) trees(3, u0 + 6, u1 - 6, v0 + dp + 2, v1 - dp - 2); break;
      }
      case 'lowrise': case 'village': {
        const f = (u, v, bw, bd, rot) => { const k = r(); put(k < 0.62 ? KIND.SHOP : KIND.BRICK, u, v, bw - 0.02, bd, k < 0.62 ? 5 + ((r() * 2) | 0) * 3.4 : 9.5 + r() * 9, rot, (r() * 65535) | 0, (r() * 6) | 0); };
        const dp = Math.min(17, id * 0.36); row(v1, 0, dp, 11, 20, f); row(v0, 2, dp, 11, 20, f);
        for (let u = u0 + 5; u < u1 - 5; u += 2.9) if (id - dp * 2 > 14 && r() < 0.35) prop(PROP.PARKED, u, cv, r() < 0.5 ? 0 : Math.PI, 1, (r() * 60) | 0); break;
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
      case 'plaza': { trees(10, u0 + 3, u1 - 3, v0 + 2, v0 + 5); trees(10, u0 + 3, u1 - 3, v1 - 5, v1 - 2); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; prop(PROP.BENCH, cu + Math.cos(a) * 13, cv + Math.sin(a) * 13, Math.PI / 2 - a, 1, 0); prop(PROP.PLANTER, cu + Math.cos(a + 0.4) * 17, cv + Math.sin(a + 0.4) * 17, 0, 1, 0); } W(cu, cv); lands.push({ t: 'fountain', x: p[0], y: g.h(cu, cv) + CURB, z: p[1], yaw: 0 }); break; }
      case 'beach': { for (let u = u0 + 3; u < u1; u += 9) { prop(PROP.PALM, u, v1 - 2, r() * 6, 0.85 + r() * 0.4, 0); prop(PROP.PALM, u + 4, v0 + 2, r() * 6, 0.85 + r() * 0.4, 0); } const f = (u, v, bw, bd, rot) => { if (r() < 0.55) put(KIND.APART, u, v, bw - 5, bd, 14 + r() * 32, rot, (r() * 65535) | 0, 6 + ((r() * 2) | 0)); else put(KIND.SHOP, u, v, bw - 3, 11, 5, rot, (r() * 65535) | 0, (r() * 6) | 0); }; row(v0 + 8, 2, Math.min(26, id * 0.45), 28, 44, f); break; }
      case 'stadium': { W(cu, cv); lands.push({ t: 'stadium', x: p[0], y: g.h(cu, cv) + CURB, z: p[1], yaw: -g.yaw(cu, cv), w: iw - 16, d: id - 16 }); trees(40, u0, u1, v0, v0 + 5); trees(40, u0, u1, v1 - 5, v1); break; }
    }
  });
  // Street furniture, following every surviving road segment
  g.sig = new Uint8Array(g.nu * g.nv);
  const deg = (i, j) => g.hasH(i, j) + g.hasH(i - 1, j) + g.hasV(i, j) + g.hasV(i, j - 1);
  for (let j = 0; j < g.nv; j++) for (let i = 0; i < g.nu; i++) if (big && deg(i, j) >= 3 && (g.uw[i] === 11 || g.vw[j] === 11 || Math.hypot(g.U[i], g.V[j]) < 520)) g.sig[j * g.nu + i] = 1;
  for (const ga of g.gates || []) if (big) g.sig[ga[1] * g.nu + ga[0]] = 1;
  const r = rng(g.seed + 99);
  const edge = (ax, i, j) => {
    const hw = ax ? g.uw[i] : g.vw[j], A = ax ? g.V[j] : g.U[i], Z = ax ? g.V[j + 1] : g.U[i + 1], cA = ax ? g.vw[j] : g.uw[i], cZ = ax ? g.vw[j + 1] : g.uw[i + 1], c = ax ? g.U[i] : g.V[j];
    const s0 = A + cA + 9, s1 = Z - cZ - 9, at = (s, l) => (ax ? [c + l, s] : [s, c + l]), base = ax ? Math.PI / 2 : 0;
    const dist = Math.hypot(ax ? c : (A + Z) / 2, ax ? (A + Z) / 2 : c), beach = big && (ax ? (A + Z) / 2 : c) > 900, res = !big || dist > 1050;
    const sides = [[-1, ax ? g.lotAt(i - 1, j) : g.lotAt(i, j - 1)], [1, g.lotAt(i, j)]], face = (sd) => (ax ? (sd > 0 ? -Math.PI / 2 : Math.PI / 2) : sd > 0 ? Math.PI : 0);
    for (const [sd, lot] of sides) {
      const has = lot >= 0, n = Math.max(1, Math.round((s1 - s0) / 31));
      for (let k = 0; k <= n; k++) { if (hw < 11 && (k & 1) === (sd > 0 ? 1 : 0)) continue; const q = at(lerp(s0, s1, k / n), sd * (hw + 0.7)); prop(hw === 11 ? PROP.LAMP2 : PROP.LAMP, q[0], q[1], face(sd), 1, 0, has ? CURB : 0); }
      if (!has) continue;
      const type = g.lots[lot].type;
      if (type !== 'industrial') for (let s = s0 + 7; s < s1 - 4; s += 13 + (res ? 6 : 0)) if (r() < (res ? 0.5 : 0.8)) { const q = at(s, sd * (hw + 1.7)); prop(beach ? PROP.PALM : PROP.TREE, q[0], q[1], r() * 6, beach ? 0.9 + r() * 0.3 : 0.55 + r() * 0.25, beach ? 0 : dist < 700 ? 0 : (r() * 3) | 0); }
      if (r() < 0.5) { const q = at(s0 - 2, sd * (hw + 0.8)); prop(PROP.HYDRANT, q[0], q[1], 0, 1, 0); }
      if (!res) { for (let k = 0; k < 2; k++) { const q = at(lerp(s0, s1, r()), sd * (hw + 1.2)); prop(PROP.BIN, q[0], q[1], face(sd), 1, 0); } if (r() < 0.25) { const q = at(lerp(s0, s1, 0.35 + r() * 0.3), sd * (hw + 2.4)); prop(PROP.SHELTER, q[0], q[1], face(sd), 1, 0); } }
      if (hw >= 7) for (let s = s0 + 4; s < s1 - 4; s += 6.6) if (r() < (res ? 0.22 : 0.45)) { const q = at(s, sd * (hw - 1.15)); prop(PROP.PARKED, q[0], q[1], (ax ? 0 : Math.PI / 2) + (sd > 0 === !!ax ? 0 : Math.PI), 1, (r() * 60) | 0, 0); }
    }
    // Signals / stop signs for both approaches (right-hand traffic)
    for (const e of [0, 1]) {
      const ni = ax ? i : i + e, nj = ax ? j + e : j, dir = e ? 1 : -1, crossHw = ax ? g.vw[nj] : g.uw[ni], sg = g.sig[nj * g.nu + ni], c0 = ax ? g.V[nj] : g.U[ni];
      const rs = ax ? -dir : dir; // lateral sign of the driver's right-hand side
      const yaw = ax ? (dir > 0 ? Math.PI : 0) : dir > 0 ? -Math.PI / 2 : Math.PI / 2; // face the driver
      if (sg) { const q = at(c0 + dir * (crossHw + 1.2), rs * (hw + 1.1)); prop(PROP.SIGNAL, q[0], q[1], yaw, hw === 11 ? 1 : 0.8, g.phase(ni, nj) + (ax ? 100 : 0), CURB); }
      else if (deg(ni, nj) >= 3) { const q = at(c0 - dir * (crossHw + 3.2), rs * (hw + 0.7)); prop(PROP.STOP, q[0], q[1], yaw, 1, 0); }
    }
  };
  for (let j = 0; j < g.nv; j++) for (let i = 0; i < g.nu; i++) { if (g.hasH(i, j)) edge(0, i, j); if (g.hasV(i, j)) edge(1, i, j); }
}

function fillCountry(C, H, bio, B, props, lands, grids) {
  const r = rng(4242), hAt = (x, z) => H[clamp(Math.round((z + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF) / CELL), 0, N - 1)], bAt = (x, z, c) => bio[(clamp(Math.round((z + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF) / CELL), 0, N - 1)) * 4 + c];
  const free = (x, z, d) => bAt(x, z, 0) / 4 - 4 > d && bAt(x, z, 3) < 8;
  for (const L of C.lines) {
    if (L.cls === RC_RUNWAY) continue; const P = L.pts, n = P.length; let sd = 1;
    const stepN = L.cls === RC_LINK ? 4 : L.cls === RC_HWY ? 5 : 5;
    for (let i = 3; i < n - 3; i += stepN) {
      const a = P[i], b = P[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l;
      const lit = L.cls === RC_LINK || (L.cls === RC_HWY && C.juncs.some((j) => Math.abs(j.i - i) < 22)); // three.js yaw so +Z faces the road
      const yaw = (s) => Math.atan2(-nx * s, -nz * s);
      if (lit) { sd = -sd; const x = a[0] + nx * sd * (L.hw + 0.6), z = a[1] + nz * sd * (L.hw + 0.6); if (bAt(x, z, 0) / 4 - 4 > -1) props.add(PROP.LAMP2, x, L.y[i], z, yaw(sd), 1, 0); }
      else if (L.cls === RC_RURAL && !(L.br[i] & 1) && hAt(a[0], a[1]) < 120) { const x = a[0] + nx * (L.hw + 6), z = a[1] + nz * (L.hw + 6); if (free(x, z, 4)) props.add(PROP.POLE, x, hAt(x, z), z, Math.atan2(dx, dz), 1, 0); }
      if (L.cls === RC_HWY && i % 125 === 3) { const s = 1, x = a[0] + nx * s * (L.hw + 4), z = a[1] + nz * s * (L.hw + 4); if (!(L.br[i] & 1)) props.add(PROP.SIGN, x, hAt(x, z), z, Math.atan2(-dx, -dz), 1, (r() * 6) | 0); }
    }
  }
  const put = (kind, x, z, w, d, h, a, style = 0) => B.push(x, hAt(x, z) + 0.05, z, a, w, d, h, kind, style, (r() * 65535) | 0, -1);
  // Farmsteads and bales
  let made = 0; for (let k = 0; k < 900 && made < 46; k++) { const x = lerp(-3600, 4000, r()), z = lerp(-2000, 3200, r()); if (bAt(x, z, 2) < 170 || !free(x, z, 26) || bAt(x, z, 0) > 250 && r() < 0.6) continue; const a = r() * 6.28, c = Math.cos(a), s = Math.sin(a); if (Math.abs(hAt(x + 14, z) - hAt(x - 14, z)) > 2.4) continue; made++;
    put(KIND.BARN, x, z, 15, 22, 7, a, made % 3); put(KIND.HOUSE, x + c * 26, z + s * 26, 11, 9, 6.2, a, made % 6); put(KIND.TANK, x - s * 17 + c * 4, z + c * 17 + s * 4, 5, 5, 12, a, 3); if (r() < 0.5) put(KIND.TANK, x - s * 17 - c * 3, z + c * 17 - s * 3, 5, 5, 12, a, 3);
    for (let q = 0; q < 6; q++) { const bx = x + (r() - 0.5) * 130, bz = z + (r() - 0.5) * 130; if (free(bx, bz, 3)) props.add(PROP.TREE, bx, hAt(bx, bz) - 0.1, bz, r() * 6, 0.9 + r() * 0.5, (r() * 2) | 0); } }
  for (let k = 0; k < 5000; k++) { const x = lerp(-3600, 4300, r()), z = lerp(-2100, 3200, r()); if (bAt(x, z, 2) < 200 || !free(x, z, 6)) continue; if (hash2(Math.floor(x / 190), Math.floor(z / 150), 3) > 0.3) continue; props.add(PROP.BALE, x, hAt(x, z), z, r() * 6, 1, 0); }
  // Wind farm on the west hills
  let t = 0; for (let k = 0; k < 600 && t < 17; k++) { const x = lerp(-3700, -2100, r()), z = lerp(-500, 500, r()); if (!free(x, z, 30) || hAt(x, z) < 50) continue; let ok = true; const T = props.m.get(PROP.TURBINE) || []; for (let i = 0; i < T.length; i += 6) if (Math.hypot(T[i] - x, T[i + 2] - z) < 210) ok = false; if (!ok) continue; props.add(PROP.TURBINE, x, hAt(x, z) - 1, z, 0.6, 1, r() * 6); t++; }
  // Rocks on slopes and shores
  for (let k = 0; k < 9000; k++) { const x = lerp(-4600, 4600, r()), z = lerp(-4600, 3900, r()), h = hAt(x, z); if (h < 0.4) continue; const sl = Math.abs(hAt(x + 10, z) - hAt(x - 10, z)) + Math.abs(hAt(x, z + 10) - hAt(x, z - 10)); if ((sl > 11 || (h < 3.2 && r() < 0.18)) && free(x, z, 4)) props.add(PROP.ROCK, x, h - 0.4, z, r() * 6, 0.6 + r() * r() * 3.4, 0); }
  // Airfield
  const A = AIRFIELD; for (let i = 0; i < 5; i++) put(KIND.HANGAR, A.x - 420 + i * 72, A.z + 172, 48, 34, 12, Math.PI, i % 3); lands.push({ t: 'tower', x: A.x + 40, y: 34, z: A.z + 172, yaw: 0 });
  // Circuit grandstand + pits
  lands.push({ t: 'grandstand', x: CIRCUIT.x + 60, y: 17, z: CIRCUIT.z - 284, yaw: 0 }); lands.push({ t: 'pits', x: CIRCUIT.x + 40, y: 17, z: CIRCUIT.z - 226, yaw: Math.PI }); lands.push({ t: 'gantry', x: CIRCUIT.x + 100, y: 17, z: CIRCUIT.z - 259, yaw: 0 });
  // Lighthouse on the north-west cape, observatory on the summit, pier wheel at the beach
  let best = [0, 0, -1]; for (let k = 0; k < 4000; k++) { const x = lerp(-4900, -2600, r()), z = lerp(-4600, -2600, r()), h = hAt(x, z); if (h > 3 && h < 40 && hAt(x - 70, z - 70) < 0) { const s = -x - z; if (s > best[2]) best = [x, z, s]; } } if (best[2] > 0) lands.push({ t: 'lighthouse', x: best[0], y: hAt(best[0], best[1]), z: best[1], yaw: 0 });
  let top = [0, 0, 0]; for (let k = 0; k < 20000; k++) { const x = lerp(-900, 1900, r()), z = lerp(-3600, -1300, r()), h = hAt(x, z); if (h > top[2]) top = [x, z, h]; } lands.push({ t: 'mast', x: top[0], y: top[2], z: top[1], yaw: 0 });
  const g = grids[0], q = [0, 0]; let zv = g.vR; g.toWorld(-150, zv + 90, q); lands.push({ t: 'wheel', x: q[0], y: hAt(q[0], q[1]), z: q[1], yaw: 0.2 });
  const f0 = C.frees[0]; lands.push({ t: 'lookout', x: f0.x, y: f0.y, z: f0.z, yaw: 0 });
}

function buildGraph(grids, C) {
  const nodes = [], edges = [], pts = [], key = new Map(), p = [0, 0];
  const node = (x, y, z, sig, off, k) => { nodes.push({ x, y, z, sig, off, e: [] }); if (k) key.set(k, nodes.length - 1); return nodes.length - 1; };
  const edge = (a, b, cls, hw, P, axis, name) => { const s = pts.length / 4; let l = 0; P.forEach((q, i) => { if (i) l += Math.hypot(q[0] - P[i - 1][0], q[2] - P[i - 1][2]); pts.push(q[0], q[1], q[2], l); }); const c = CLS[cls]; edges.push({ a, b, cls, hw, s, n: P.length, len: l, axis, lanes: c.lanes, lw: c.lw, med: c.med, v: c.v, name: name || null }); nodes[a].e.push(edges.length - 1); nodes[b].e.push(edges.length - 1); };
  for (const g of grids) {
    const used = (i, j) => g.hasH(i, j) || g.hasH(i - 1, j) || g.hasV(i, j) || g.hasV(i, j - 1);
    for (let j = 0; j < g.nv; j++) for (let i = 0; i < g.nu; i++) if (used(i, j)) { g.toWorld(g.U[i], g.V[j], p); node(p[0], g.h(g.U[i], g.V[j]), p[1], g.sig[j * g.nu + i], g.phase(i, j), g.id + ':' + i + ':' + j); }
    const seg = (i0, j0, i1, j1, hw, ax) => { const P = [], n = 9; for (let k = 0; k < n; k++) { const u = lerp(g.U[i0], g.U[i1], k / (n - 1)), v = lerp(g.V[j0], g.V[j1], k / (n - 1)); g.toWorld(u, v, p); P.push([p[0], g.h(u, v), p[1]]); } edge(key.get(g.id + ':' + i0 + ':' + j0), key.get(g.id + ':' + i1 + ':' + j1), hw === 11 ? RC_AVENUE : hw === 7 ? RC_STREET : RC_LANE, hw, P, ax); };
    for (let j = 0; j < g.nv; j++) for (let i = 0; i < g.nu; i++) { if (g.hasH(i, j)) seg(i, j, i + 1, j, g.vw[j], 0); if (g.hasV(i, j)) seg(i, j, i, j + 1, g.uw[i], 1); }
  }
  const jn = new Map(); C.juncs.forEach((j, i) => jn.set(j, node(j.x, j.y, j.z, 1, (i * 7) % 26))); C.frees.forEach((f) => jn.set(f, node(f.x, f.y, f.z, 0, 0)));
  const id = (e) => (e.grid ? key.get(e.grid.id + ':' + e.i + ':' + e.j) : jn.get(e));
  for (const L of C.lines) {
    if (!CLS[L.cls].lanes) continue; const P = L.pts.map((q, i) => [q[0], L.y[i], q[1]]);
    if (L.closed) { const J = [...C.juncs].sort((a, b) => a.i - b.i); J.forEach((a, k) => { const b = J[(k + 1) % J.length], Q = []; for (let i = a.i; ; i = (i + 1) % P.length) { Q.push(P[i]); if (i === b.i && Q.length > 1) break; } edge(jn.get(a), jn.get(b), L.cls, L.hw, Q, 0, L.name); }); }
    else edge(id(L.a), id(L.b), L.cls, L.hw, P, L.b && L.b.dir !== undefined ? 1 : L.a.dir !== undefined ? 1 : (L.a.grid && L.a.j !== undefined ? gateAxis(L.a) : 0), L.name);
  }
  return { nodes, edges, pts: new Float32Array(pts) };
}
const gateAxis = (g) => (g.grid.gates.find((q) => q[0] === g.i && q[1] === g.j)[3] ? 1 : 0);
