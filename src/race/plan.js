// Builds the land, city, bridges and roadside for one racing road. Runs in a worker; the result has the same shape as the city plan.
import { Noise2, rng, clamp, sat, lerp, smooth, hash2 } from '../math.js';
import { Grid } from '../world/grid.js';
import { N, CELL, HALF, PROP, KIND } from '../world/plan.js';
import { fillGrid, Bag, DROP } from '../world/build.js';
import { S } from '../world/mesh.js';
import { MAPS, path, race, START } from './maps.js';

const n1 = new Noise2(7741), n2 = new Noise2(9112), n3 = new Noise2(433);
const RC = 12; // rounder street corners than the main city, so a race car can take them
const box = (x, z, cx, cz, hx, hz, r = 0) => { const a = Math.abs(x - cx) - hx + r, b = Math.abs(z - cz) - hz + r; return r - Math.hypot(Math.max(a, 0), Math.max(b, 0)) - Math.min(Math.max(a, b), 0); }; // inside > 0
const bell = (x, z, cx, cz, s) => Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (2 * s * s));

// Heights that pass through a set of road samples and flow smoothly between them
function field(tracks, step = 40, pick = null) {
  const Q = []; for (const L of tracks) { const k = Math.max(1, Math.round(step / L.step)); for (let i = 0; i < L.n; i += k) if (!pick || pick(L.x[i], L.z[i])) Q.push(L.x[i], L.y[i], L.z[i]); }
  const W = 257, D = 40, H = new Float32Array(W * W), F = new Float32Array(W * W);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const x = -HALF + i * D, z = -HALF + j * D; let a = 0, b = 0, m = 1e18; for (let q = 0; q < Q.length; q += 3) { const dx = Q[q] - x, dz = Q[q + 2] - z, d = dx * dx + dz * dz + 400, w = 1 / (d * d); a += w * Q[q + 1]; b += w; if (d < m) m = d; } H[j * W + i] = a / b; F[j * W + i] = Math.sqrt(m); }
  const at = (A, x, z) => { const a = clamp((x + HALF) / D, 0, W - 1.001), b = clamp((z + HALF) / D, 0, W - 1.001), i = a | 0, j = b | 0, u = a - i, v = b - j, k = j * W + i; return lerp(lerp(A[k], A[k + 1], u), lerp(A[k + W], A[k + W + 1], u), v); };
  return { h: (x, z) => at(H, x, z), d: (x, z) => at(F, x, z) };
}

// ------------------------------------------------------------------ the four places
// shore(x, z): distance inside the coast; base(x, z): land height before the road is cut in; grids: street patterns; zone: what stands where
const PLACES = {
  tokyo() {
    const isl = [[300, 1900, 1000, 520, 160], [-1150, 2720, 560, 440, 120], [1900, 2470, 780, 440, 140]];
    const shore = (x, z) => { const w = 26 * n1.at(x / 260, z / 260); let d = 760 - z + 90 * Math.round(n1.at(x / 420, 3) * 3) / 3; d = Math.max(d, Math.min(-2150 - x, 4300 - z), Math.min(x - 3260, 4300 - z)); for (const b of isl) d = Math.max(d, box(x, z, ...b)); return d + w * 0.3; };
    const core = (x, z) => Math.max(1 - Math.hypot(x + 2250, z + 1500) / 900, 0.94 * (1 - Math.hypot(x - 40, z + 950) / 900), 0.9 * (1 - Math.hypot(x + 450, z - 230) / 520), 0.5 * (1 - Math.hypot(x - 300, z - 1900) / 700));
    return {
      shore, base: (x, z) => { const d = shore(x, z); return d > 0 ? 4.5 : Math.max(-26, -6 + d * 0.12); }, y0: 4.5,
      grids: [{ cx: -700, cz: -900, ang: -0.09, hu: 2700, hv: 1750, a: [104, 150], b: [84, 118], seed: 21 }, { cx: 300, cz: 1900, ang: 0.12, hu: 1000, hv: 520, a: [120, 150], b: [96, 120], seed: 22 }, { cx: -1150, cz: 2720, ang: 0, hu: 560, hv: 440, a: [130, 150], b: [110, 120], seed: 23, dock: 1 }, { cx: 1900, cz: 2470, ang: 0, hu: 780, hv: 440, a: [130, 160], b: [110, 120], seed: 24, dock: 1 }, { cx: -3500, cz: 2700, ang: -0.35, hu: 900, hv: 1500, a: [120, 150], b: [96, 120], seed: 25 }, { cx: 4180, cz: 1200, ang: 0.03, hu: 860, hv: 1900, a: [120, 150], b: [96, 120], seed: 26 }],
      zone: (x, z, h, g, d) => { if (g.dock) return h < 0.62 ? 'industrial' : h < 0.8 ? 'parking' : 'midtown'; if (Math.hypot(x + 420, z + 620) < 180) return 'park'; const c = core(x, z); return h < 0.035 ? 'park1' : c > 0.12 ? (h < 0.92 ? 'downtown' : 'plaza') : h < 0.8 ? 'midtown' : 'lowrise'; }, core,
      sky: (x, z, r) => { const c = core(x, z); return c > -0.5 ? { p: 0.5, h: lerp(46, 210, sat(c)) * (0.5 + r) } : { p: 0.24, h: 24 + 70 * r * r }; },
      lands: [{ t: 'lattice', x: -420, z: -620, k: 1.02 }, { t: 'skytower', x: 1750, z: -2350 }, { t: 'bigwheel', x: 780, z: 1980, yaw: -0.5 }, { t: 'spherehq', x: 330, z: 1840, yaw: 0.12 }, { t: 'cranes', x: 1950, z: 2905, yaw: 0, n: 5 }, { t: 'cranes', x: -1150, z: 3165, yaw: 0, n: 4 }, { t: 'cranes', x: 3275, z: 1100, yaw: -Math.PI / 2, n: 5 }],
    };
  },
  shanghai() {
    const xr = (z) => 500 * Math.sin((z + 400) / 1100), shore = (x, z) => Math.abs(x - xr(z)) / Math.hypot(1, 0.4545 * Math.cos((z + 400) / 1100)) - 205 + 8 * n1.at(x / 200, z / 200);
    const core = (x, z) => Math.max(1 - Math.hypot(x - 980, z + 120) / 620, 0.8 * (1 - Math.hypot(x + 900, z + 150) / 620), 0.62 * (1 - Math.hypot(x + 2300, z - 200) / 560));
    return {
      shore, base: (x, z) => { const d = shore(x, z); return d > 0 ? 4.8 : Math.max(-14, -5 + d * 0.12); }, y0: 4.8,
      grids: [{ cx: -1900, cz: -100, ang: 0.07, hu: 2900, hv: 2500, a: [108, 150], b: [86, 120], seed: 31 }, { cx: 1500, cz: 0, ang: 0.24, hu: 1500, hv: 2000, a: [128, 176], b: [104, 138], seed: 32 }],
      zone: (x, z, h) => { const e = shore(x, z); if (x > 0 && Math.hypot(x - 1000, z + 100) < 185) return 'plaza'; if (x > xr(z) && e < 170) return 'park'; const c = core(x, z); if (x < xr(z) && e < 230 && z > -1500 && z < 700) return 'midtown'; return h < 0.04 ? 'park1' : c > 0.1 ? 'downtown' : h < 0.86 ? 'midtown' : 'lowrise'; }, core,
      sky: (x, z, r) => { const c = core(x, z); return c > -0.4 ? { p: 0.5, h: lerp(50, 230, sat(c)) * (0.45 + r) } : { p: 0.32, h: 30 + 85 * r }; },
      lands: [{ t: 'twist', x: 960, z: -140 }, { t: 'opener', x: 1090, z: -52, yaw: 0.4 }, { t: 'pagoda', x: 940, z: -10, yaw: 0.24 }, { t: 'pearl', x: 480, z: -470 }, { t: 'bund', path: 1 }],
    };
  },
  sanfran() {
    const south = (x, z) => box(x, z, -5, 2300, 2595, 3650, 820), marin = (x, z) => Math.min(-2640 - z + 130 * n1.fbm(x / 500, 1, 3) + 0.0002 * (x + 2000) ** 2 * (x > -2000 ? -1 : 0.4), 420 - x), rock = (x, z) => 105 - Math.hypot((x - 950) * 0.8, z + 1950);
    const shore = (x, z) => Math.max(south(x, z) + 14 * n1.at(x / 300, z / 300), marin(x, z), rock(x, z));
    const F = field([path(MAPS.sanfran.tracks[0])], 40, (x, z) => z < -2560 || (z > -1360 && x < -850));
    const hill = (x, z) => { const f = smooth(-1190, -820, z) * smooth(2480, 1850, x); return 6.2 + f * (78 * bell(x, z, 1230, -300, 300) + 66 * bell(x, z, 880, -690, 250) + 52 * bell(x, z, 1780, -780, 190) + 66 * bell(x, z, 60, -430, 330) + 30 * bell(x, z, 1500, 330, 260) + 38 * bell(x, z, 420, 420, 260)) + smooth(700, 1500, z) * 22 * (1 + n1.fbm(x / 700, z / 700, 3)) + 225 * bell(x, z, -420, 1950, 430) + 70 * bell(x, z, 700, 2600, 500) + 78 * bell(x, z, -1700, -620, 330) * smooth(-1330, -1000, z) + 26 * bell(x, z, -800, 300, 400); };
    return {
      shore, hill, y0: 6.2, rough: 1,
      base: (x, z) => {
        const s = south(x, z), m = marin(x, z), r = rock(x, z); if (r > -30) return r > 0 ? Math.min(38, 2 + r * 0.9) : -20;
        if (m > -40 && z < -2300) { const d = F.d(x, z), up = smooth(60, 700, d), h = F.h(x, z) + up * (70 + 240 * Math.pow(sat(n1.ridged(x / 900 + 2, z / 900, 5)), 1.2)) - (1 - up) * 1; return m > 0 ? lerp(Math.min(h, 14), h, smooth(0, 150, m)) : -8 + m * 0.4; }
        if (s < 0) return Math.max(-30, -5 + s * 0.14); const pres = smooth(260, 60, F.d(x, z)) * smooth(-820, -960, x); const h = lerp(hill(x, z), F.h(x, z), pres); return lerp(Math.min(h, 4.6), h, smooth(4, 34, s));
      },
      grids: [{ cx: 750, cz: 100, ang: 0, U: Array.from({ length: 23 }, (_, i) => -1650 + i * 150), V: Array.from({ length: 27 }, (_, i) => -1200 + i * 100), seed: 41, hills: 1, reach: 520 }],
      zone: (x, z, h) => { if (z > -780 && z < -600 && x > 450 && x < 750) return 'park1'; const c = 1 - Math.hypot(x - 2060, z + 120) / 460; if (c > 0.05) return h < 0.05 ? 'plaza' : 'downtown'; return h < 0.05 ? 'park1' : h < 0.8 ? 'rows' : h < 0.92 ? 'lowrise' : 'midtown'; }, core: (x, z) => 0.72 * (1 - Math.hypot(x - 2060, z + 120) / 520),
      sky: (x, z, r) => { const c = 1 - Math.hypot(x - 2080, z - 60) / 700; return c > 0 && x < 2500 ? { p: 0.5, h: lerp(40, 190, c) * (0.45 + r) } : x > -2300 ? { p: 0.85, h: 7 + 6 * r, w: 11 } : null; },
      lands: [{ t: 'pyramid2', x: 1986, z: -166 }, { t: 'coit', x: 1780, z: -790 }, { t: 'rotunda', x: -640, z: -1010, yaw: 0.2 }, { t: 'island', x: 950, z: -1950 }, { t: 'ferry', x: 2548, z: 30, yaw: Math.PI / 2 }, { t: 'mast', x: -420, z: 1950, k: 2.4 }],
    };
  },
  swiss() {
    const F = field(MAPS.swiss.tracks.map((t) => path(t))), lake = { x: -720, z: 2030, rx: 1330, rz: 400, y: 139 };
    const ell = (x, z) => 1 - Math.hypot((x - lake.x) / lake.rx, (z - lake.z) / lake.rz) + 0.09 * n1.at(x / 260, z / 260);
    return {
      shore: () => 400, lake, y0: 145, rough: 3,
      base: (x, z) => {
        const d = F.d(x, z), h0 = F.h(x, z), up = smooth(90, 900, d), e = Math.max(Math.abs(x), Math.abs(z)), rim = smooth(3300, 4500, e), nor = smooth(1500, -900, z);
        const rid = Math.pow(sat(n1.ridged(x / 1250 + 4, z / 1250, 6)), 1.35), low = 26 * n2.fbm(x / 330, z / 330, 3) * smooth(20, 200, d);
        let h = h0 + low + up * (lerp(150, 330, nor) * (0.35 + 0.65 * smooth(-0.4, 0.5, n2.fbm(x / 1500, z / 1500, 2))) + rid * lerp(330, 560, nor)) + rim * (380 + 320 * rid + 180 * n2.at(x / 700, z / 700));
        const k = ell(x, z); h = lerp(h, 152 + low * 0.4, smooth(-0.55, -0.05, k) * smooth(40, 160, d + 40)); if (k > -0.05) h = lerp(h, lake.y - 9, smooth(-0.05, 0.12, k)); return h;
      },
      grids: [], zone: () => 'none', core: () => 0, sky: () => null, ell,
      lands: [{ t: 'church', x: 690, z: 1290, yaw: 2.6 }, { t: 'hotel', x: -40, z: -3040, yaw: 2.6 }],
    };
  },
};

// ------------------------------------------------------------------ street patterns
function streets(P, spec, id, near) {
  const r = rng(spec.seed), lines = (half, [a, b]) => { const L = [0]; let p = 0; while (p < half) { p += lerp(a, b, r()); L.push(p); } p = 0; while (p > -half) { p -= lerp(a, b, r()); L.unshift(p); } return L; };
  const U = spec.U || lines(spec.hu, spec.a), V = spec.V || lines(spec.hv, spec.b), zu = U.indexOf(0), zv = V.indexOf(0), wide = (A, z, k) => A.map((_, i) => (!spec.hills && (i - z + 300) % k === 0 ? 11 : 7));
  const g = new Grid({ id, name: '', cx: spec.cx, cz: spec.cz, ang: spec.ang, U, V, uw: wide(U, zu, 3), vw: wide(V, zv, 4), seed: spec.seed, majors: true, rc: RC, warpAmp: 0, warpIn: 0, h0: P.y0 + 0.4, gu: 0, gv: 0, amp: 0, dock: spec.dock });
  const o = [0, 0], reach = spec.reach || 620;
  if (spec.hills) { // a height for every crossing, with the steepest streets held to about 20%
    const H = (g.hn = new Float32Array(g.nu * g.nv)); for (let j = 0; j < g.nv; j++) for (let i = 0; i < g.nu; i++) { g.toWorld(U[i], V[j], o); H[j * g.nu + i] = P.hill(o[0], o[1]) + 0.3; }
    for (let q = 0; q < 40; q++) for (let j = 0; j < g.nv; j++) for (let i = 0; i < g.nu; i++) for (const [a, b, l] of [[1, 0, i + 1 < g.nu ? U[i + 1] - U[i] : 0], [0, 1, j + 1 < g.nv ? V[j + 1] - V[j] : 0]]) if (l) { const k = j * g.nu + i, m = k + a + b * g.nu, d = H[m] - H[k], lim = (l - 29) * 0.2; if (d > lim) H[m] = H[k] + lim; else if (d < -lim) H[k] = H[m] + lim; }
  }
  const lotOf = (i0, j0, i1, j1, type) => { const q = g.lots.length, l = { i0, j0, i1, j1, type, u0: U[i0] + g.uw[i0], u1: U[i1 + 1] - g.uw[i1 + 1], v0: V[j0] + g.vw[j0], v1: V[j1 + 1] - g.vw[j1 + 1], rc: RC, seed: (hash2(i0, j0, spec.seed) * 1e6) | 0 }; g.lots.push(l); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) g.lot[j * g.bw + i] = q; };
  if (spec.hills) { const iu = (x) => U.indexOf(x - spec.cx), iv = (z) => V.indexOf(z - spec.cz); lotOf(iu(900), iv(-900), iu(1200) - 1, iv(-700) - 1, 'none'); g.lots[0].crooked = 1; }
  const ok = (i, j) => { let m = 1e9; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { g.toWorld(U[i + a], V[j + b], o); m = Math.min(m, P.shore(o[0], o[1])); } if (m < (spec.dock ? 12 : 24)) return false; g.toWorld((U[i] + U[i + 1]) / 2, (V[j] + V[j + 1]) / 2, o); return near.dist(o[0], o[1]) < reach && !near.inLot(g, U[i] + g.uw[i], V[j] + g.vw[j], U[i + 1] - g.uw[i + 1], V[j + 1] - g.vw[j + 1]); };
  const free = (i, j) => i < g.bw && j < g.bh && g.lot[j * g.bw + i] < 0 && ok(i, j);
  for (let j = 0; j < g.bh; j++) for (let i = 0; i < g.bw; i++) {
    if (!free(i, j)) continue; let i1 = i, j1 = j; const q = hash2(i, j, spec.seed + 11); if (!spec.hills) { if (q < 0.2 && g.uw[i + 1] === 7 && free(i + 1, j)) i1++; else if (q > 0.8 && g.vw[j + 1] === 7 && free(i, j + 1)) j1++; }
    g.toWorld((U[i] + U[i1 + 1]) / 2, (V[j] + V[j1 + 1]) / 2, o); lotOf(i, j, i1, j1, P.zone(o[0], o[1], hash2(i, j, spec.seed + 3), g, near.dist(o[0], o[1])));
  }
  g.core = (u, v) => { g.toWorld(u, v, o); return P.core(o[0], o[1]); };
  return g;
}

export function buildRace(mapId, trackId, progress = () => {}) {
  const M = MAPS[mapId], T = M.tracks.find((t) => t.id === trackId), P = PLACES[mapId](); progress(0.08);
  // ---- the road, first as a plain line so the streets can make room for it
  let L = path(T, (x, z) => (P.hill ? P.hill(x, z) : P.y0) + 0.3); const flat = T.street;
  const cell = new Map(), key = (x, z) => Math.floor(x / 60) * 4096 + Math.floor(z / 60); for (let i = 0; i < L.n; i++) { const k = key(L.x[i], L.z[i]); let e = cell.get(k); if (!e) cell.set(k, (e = [])); e.push(i); }
  const touch = (x, z, r, fn) => { for (let a = Math.floor((x - r) / 60); a <= Math.floor((x + r) / 60); a++) for (let b = Math.floor((z - r) / 60); b <= Math.floor((z + r) / 60); b++) { const e = cell.get(a * 4096 + b); if (e) for (const i of e) fn(i); } };
  const far = []; for (let i = 0; i < L.n; i += 12) far.push(L.x[i], L.z[i]);
  const near = {
    dist: (x, z) => { let m = 1e18; for (let i = 0; i < far.length; i += 2) { const d = (far[i] - x) ** 2 + (far[i + 1] - z) ** 2; if (d < m) m = d; } return Math.sqrt(m); },
    // A block is given up when a road on the ground runs through it
    inLot: (g, u0, v0, u1, v1) => { const o = [0, 0], q = [0, 0]; let hit = false; g.toWorld((u0 + u1) / 2, (v0 + v1) / 2, o); touch(o[0], o[1], 140, (i) => { if (hit || L.y[i] > P.y0 + 5.5 && !flat && !P.hill) return; g.toUV(L.x[i], L.z[i], q); if (q[0] > u0 - 5 && q[0] < u1 + 5 && q[1] > v0 - 5 && q[1] < v1 + 5) { const inU = q[0] > u0 + 3 && q[0] < u1 - 3, inV = q[1] > v0 + 3 && q[1] < v1 - 3; if (inU && inV) hit = !(flat && corner(g, q, u0, v0, u1, v1)); } }); return hit; },
  };
  const corner = (g, q, u0, v0, u1, v1) => Math.min(q[0] - u0, u1 - q[0]) < RC && Math.min(q[1] - v0, v1 - q[1]) < RC;
  const grids = P.grids.map((s, i) => streets(P, s, i, near)); progress(0.16);
  // ---- land
  const H = new Float32Array(N * N), coarse = !P.shore || mapId === 'swiss' || mapId === 'sanfran', K = coarse ? 4 : 1;
  if (coarse) {
    const W = N / K + 2, A = new Float32Array(W * W); for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) A[j * W + i] = P.base(-HALF + i * K * CELL, -HALF + j * K * CELL); progress(0.34);
    for (let j = 0; j < N; j++) { const q = (j / K) | 0, v = (j % K) / K, a = q * W; for (let i = 0; i < N; i++) { const p = (i / K) | 0, u = (i % K) / K, k = a + p; let h = lerp(lerp(A[k], A[k + 1], u), lerp(A[k + W], A[k + W + 1], u), v); if (h > 7) { const x = -HALF + i * CELL, z = -HALF + j * CELL, r = smooth(8, 60, h) * P.rough; h += n2.fbm(x / 96, z / 96, 3) * r * lerp(1.2, 5, smooth(180, 700, h)) + n3.at(x / 19, z / 19) * r * 0.25; } H[j * N + i] = h; } }
  } else for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = P.base(-HALF + i * CELL, -HALF + j * CELL);
  progress(0.42); const ix = (x, z) => clamp(Math.round((z + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF) / CELL), 0, N - 1), at = (x, z) => H[ix(x, z)], o = [0, 0];
  const each = (x0, z0, x1, z1, f) => { const i0 = clamp(Math.ceil((x0 + HALF) / CELL), 0, N - 1), i1 = clamp(Math.floor((x1 + HALF) / CELL), 0, N - 1), j0 = clamp(Math.ceil((z0 + HALF) / CELL), 0, N - 1), j1 = clamp(Math.floor((z1 + HALF) / CELL), 0, N - 1); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(-HALF + i * CELL, -HALF + j * CELL, j * N + i); };
  // Built-up blocks sit on level ground
  const urban = new Float32Array(N * N); for (const g of grids) for (const l of g.lots) { const m = 26, u0 = g.U[l.i0] - g.uw[l.i0] - m, u1 = g.U[l.i1 + 1] + g.uw[l.i1 + 1] + m, v0 = g.V[l.j0] - g.vw[l.j0] - m, v1 = g.V[l.j1 + 1] + g.vw[l.j1 + 1] + m, R = Math.hypot(u1 - u0, v1 - v0) / 2 + 4; g.toWorld((u0 + u1) / 2, (v0 + v1) / 2, o); const cx = o[0], cz = o[1]; each(cx - R, cz - R, cx + R, cz + R, (x, z, k) => { g.toUV(x, z, o); const [u, v] = o, d = Math.max(u0 + m - u, u - u1 + m, v0 + m - v, v - v1 + m); if (d > m) return; const w = smooth(m, 3, d); if (w > urban[k]) { if (g.hn || H[k] > 0) H[k] = lerp(H[k], g.h(u, v) - DROP, sat((w - urban[k]) / Math.max(1e-4, 1 - urban[k]))); urban[k] = w; } }); }
  progress(0.5);
  // ---- the road for real: streets decide the height where it follows them
  const G0 = grids[0], street = flat ? (x, z) => G0.roadY(x, z) : null;
  if (street) { const ys = path(T, (x, z) => street(x, z) ?? P.hill(x, z) + 0.36, (x, z) => street(x, z) ?? P.hill(x, z) + 0.36); const q = ys.y, on = new Uint8Array(L.n); for (let i = 0; i < L.n; i++) on[i] = street(L.x[i], L.z[i]) === null ? 0 : 1; const c = Float64Array.from(q, (v, i) => street(L.x[i], L.z[i]) ?? v); for (let k = 0; k < 60; k++) for (let i = 1; i < L.n - 1; i++) { let edge = false; for (let d = -3; d <= 3; d++) if (on[clamp(i + d, 0, L.n - 1)] !== on[i]) edge = true; if (!on[i] || (edge && !on[i])) c[i] = (c[i - 1] + 2 * c[i] + c[i + 1]) / 4; } L = { ...ys, y: c }; }
  const n = L.n, C = L.closed, hw = L.hw, br = new Uint8Array(n), nx = new Float32Array(n), nz = new Float32Array(n), id = (i) => (C ? (i + n) % n : clamp(i, 0, n - 1));
  for (let i = 0; i < n; i++) { const a = id(i - 1), b = id(i + 1), dx = L.x[b] - L.x[a], dz = L.z[b] - L.z[a], l = Math.hypot(dx, dz) || 1; nx[i] = -dz / l; nz[i] = dx / l; }
  const city = M.surf === 40; for (let i = 0; i < n; i++) { const t = at(L.x[i], L.z[i]); if (L.y[i] - t > (city ? 2.2 : 9) || (t < 0.8 && !flat)) br[i] = 1; }
  const spans = (T.spans || []).map((q) => { let b = 0, bd = 1e9; for (let i = 0; i < n; i++) { const d = Math.hypot(L.x[i] - q.near[0], L.z[i] - q.near[1]); if (d < bd) { bd = d; b = i; } } const h = Math.round(q.len / 2 / L.step), a = Math.max(2, b - h), e = Math.min(n - 3, b + h), f = q.kind === 'stay' ? 0.23 : 0.21; for (let i = a; i <= e; i++) br[i] = 1; return { a, b: e, t0: Math.round(lerp(a, e, f)), t1: Math.round(lerp(a, e, 1 - f)), th: q.tower, kind: q.kind, tint: q.tint }; });
  { const b = br.slice(); for (let i = 0; i < n; i++) if (b[id(i - 1)] || b[id(i + 1)]) br[i] = 1; }
  // Cut the road into the land
  const D = new Float32Array(N * N).fill(1e4), Y = new Float32Array(N * N), R = hw + 70;
  for (let i = 0; i < (C ? n : n - 1); i++) { const j = id(i + 1), ax = L.x[i], az = L.z[i], dx = L.x[j] - ax, dz = L.z[j] - az, l2 = dx * dx + dz * dz, deck = br[i] && br[j]; each(Math.min(ax, L.x[j]) - R, Math.min(az, L.z[j]) - R, Math.max(ax, L.x[j]) + R, Math.max(az, L.z[j]) + R, (x, z, k) => { const px = x - ax, pz = z - az, t = clamp((px * dx + pz * dz) / l2, 0, 1), d = Math.hypot(px - dx * t, pz - dz * t) - hw, y = lerp(L.y[i], L.y[j], t); if (deck) { if (d < 6 && H[k] > y - 3) H[k] = y - 3; return; } if (d < D[k]) { D[k] = d; Y[k] = y; } }); }
  for (let k = 0; k < N * N; k++) { const d = D[k]; if (d > 70) continue; const h = H[k], t = Y[k] - DROP - (flat ? 0.3 : 0), u = urban[k]; if (d <= (flat ? 3.6 : 7.6)) H[k] = t; else if (u < 0.98) { const bw = clamp(Math.abs(h - t) * 2.1, 9, 62); H[k] = lerp(h, t, smooth(7.6 + bw, 7.6, d) * (1 - u)); } }
  progress(0.6);
  // ---- edges: 1 deck, 2 and 4 closed left and right, 16 and 32 concrete instead of steel
  for (let i = 0; i < n; i++) { let f = br[i]; if (f || city) f |= 6 | 48; else if (flat || L.y[i] < 14 && mapId === 'sanfran') f |= 6 | 48; else for (const s of [-1, 1]) { const q = hw + 13, dr = L.y[i] - at(L.x[i] + nx[i] * s * q, L.z[i] + nz[i] * s * q); if (dr > 2.4) f |= s < 0 ? 2 : 4; } br[i] = f; }
  for (let q = 0; q < 6; q++) { const b = br.slice(); for (let i = 0; i < n; i++) for (const m of [2, 4]) if (b[id(i - 1)] & m || b[id(i + 1)] & m) br[i] |= m; } // close short gaps, run rails on a little
  for (let q = 0; q < 6; q++) { const b = br.slice(); for (let i = 0; i < n; i++) for (const m of [2, 4]) if (!(b[id(i - 1)] & m) !== !(b[id(i + 1)] & m)) br[i] &= ~m; }
  if (mapId === 'swiss') for (let i = 0; i < n; i++) for (const s of [-1, 1]) if (i > 4 && i < n - 5) { const j = id(i + 6), h = id(i - 6), c = (L.x[i] - L.x[h]) * (L.z[j] - L.z[i]) - (L.z[i] - L.z[h]) * (L.x[j] - L.x[i]); if (Math.abs(c) > 110 && Math.sign(c) === -s && !(br[i] & (s < 0 ? 2 : 4))) br[i] |= s < 0 ? 2 : 4; }
  for (let i = 0; i < n; i++) if ((br[i] & 6) !== 6 && !C && (i < 3 || i > n - 4)) br[i] |= 6 | 48;
  // ---- ground cover
  const bio = new Uint8Array(N * N * 4), town = mapId !== 'swiss'; const cov = (x, z, h, k) => {
    const sl = Math.hypot(H[Math.min(k + 4, N * N - 1)] - h, H[Math.min(k + 4 * N, N * N - 1)] - h) / 20;
    if (mapId === 'swiss') { let f = smooth(-0.1, 0.25, n3.fbm(x / 420 + 3, z / 420, 4) + 0.5 * smooth(0.12, 0.5, sl) - 0.06) * smooth(470, 400, h + 50 * n2.at(x / 90, z / 90)) * smooth(1.1, 0.8, sl); if (P.ell(x, z) > -0.22) f *= 0.25; return [f, h < 260 && sl < 0.14 ? 0.35 * smooth(0, 0.3, n1.at(x / 300, z / 260)) : 0, 0]; }
    if (mapId === 'sanfran') { if (z < -2300) return [0.5 * smooth(0.05, 0.4, n3.fbm(x / 300, z / 300, 4)) * smooth(10, 24, h), 0, 0]; const e = 170 * n1.fbm(x / 380 + 5, z / 380, 3), pk = Math.max(smooth(-930, -1010, x + e * 0.5) * smooth(300, 200, z + e), smooth(330, 240, Math.hypot(x + 420, z - 1950) + e)); return [0.92 * pk * smooth(6, 14, h), 0, 1 - pk]; }
    return [0, 0, P.shore(x, z) > 0 ? 1 : 0];
  };
  for (let j = 0; j < N; j += 4) for (let i = 0; i < N; i += 4) { const k = j * N + i, c = cov(-HALF + i * CELL, -HALF + j * CELL, H[k], k); for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) { const q = (k + b * N + a) * 4, u = Math.max(c[2], urban[k + b * N + a]); bio[q] = clamp((D[k + b * N + a] + 4) * 4, 0, 255); bio[q + 1] = c[0] * 255 * (1 - u) * smooth(4, 13, D[k + b * N + a]); bio[q + 2] = c[1] * 255 * (1 - u); bio[q + 3] = u * 255; } }
  progress(0.68);
  // ---- buildings and street furniture
  const B0 = [], props = new Bag(), lands = []; for (const g of grids) fillGrid(g, B0, props, []);
  const r = rng(515), B = [], clear = (x, z, w, d, a, m) => { let hit = 0; const c = Math.cos(a), s = Math.sin(a), rr = Math.hypot(w, d) / 2 + hw + m; touch(x, z, rr, (i) => { if (hit) return; const dx = L.x[i] - x, dz = L.z[i] - z, u = Math.max(Math.abs(c * dx + s * dz) - w / 2, 0), v = Math.max(Math.abs(-s * dx + c * dz) - d / 2, 0); if (u * u + v * v < (hw + m) ** 2) hit = 1; }); return !hit; };
  const LM = P.lands.map((l) => ({ ...l })), LR = { lattice: 70, skytower: 60, bigwheel: 60, spherehq: 75, twist: 48, opener: 44, pagoda: 42, pearl: 70, pyramid2: 42, coit: 30, rotunda: 60, ferry: 60, church: 22, hotel: 30 }, clash = (x, z, e) => LM.some((l) => LR[l.t] && Math.hypot(l.x - x, l.z - z) < LR[l.t] + e);
  for (let i = 0; i < B0.length; i += 11) { const [x, y, z, a, w, d, h] = B0.slice(i, i + 7), top = y + h; let ry = 0, rn = 1e9, rk = 0; touch(x, z, Math.hypot(w, d) / 2 + hw + 12, (k) => { const q = Math.hypot(L.x[k] - x, L.z[k] - z); if (q < rn) { rn = q; ry = L.y[k]; rk = k; } }); if (rn < 1e9 && !clear(x, z, w, d, a, flat && street(L.x[rk], L.z[rk]) !== null ? 1.2 : flat ? 9 : top > ry - 3 ? 5 : -hw * 0.45)) continue; if (clash(x, z, Math.max(w, d) * 0.5)) continue; for (let k = 0; k < 11; k++) B.push(B0[i + k]); }
  // Everything beyond the street pattern: loose buildings, taller towards the centres
  if (town) for (let z = -HALF + 50; z < HALF - 40; z += 46) for (let x = -HALF + 50; x < HALF - 40; x += 46) {
    const q = r(), a = x + (r() - 0.5) * 16, b = z + (r() - 0.5) * 16; if (P.shore(a, b) < 34) continue; const k = ix(a, b); if (urban[k] > 0.02 || D[k] < 26 || (bio[k * 4 + 3] < 200)) continue; const e = near.dist(a, b); if (e > 3000) continue; const c = P.sky(a, b, r()); if (!c || q > c.p * (e < 1500 ? 1 : 0.55)) continue; const w = c.w ? c.w + r() * 8 : 20 + r() * 18, dp = c.w ? 12 : 20 + r() * 16; if (!clear(a, b, w, dp, 0, 7) || clash(a, b, 26)) continue;
    let lo = 1e9; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) lo = Math.min(lo, at(a + (i * w) / 2, b + (j * dp) / 2)); const h = c.h + at(a, b) - lo; B.push(a, lo + 0.05, b, c.w ? 0 : -0.09, w, dp, h, c.w ? (r() < 0.7 ? KIND.APART : KIND.STONE) : h > 90 ? (r() < 0.6 ? KIND.GLASS : KIND.STONE) : r() < 0.6 ? KIND.APART : KIND.STONE, (r() * 6) | 0, (r() * 65535) | 0, -1);
  }
  const keep = new Set([PROP.TREE, PROP.PALM]); for (const [t, A] of props.m) { const O = []; for (let i = 0; i < A.length; i += 6) { const x = A[i], y = A[i + 1], z = A[i + 2]; let bad = false; touch(x, z, hw + 6, (k) => { const d = Math.hypot(L.x[k] - x, L.z[k] - z), up = L.y[k] - y; if (d < hw + (keep.has(t) ? 4.5 : flat ? 0.9 : 3) && up < (keep.has(t) ? 11 : 10.5) && up > -3) bad = true; }); if (bad || clash(x, z, -6)) continue; if (flat && (t === PROP.SIGNAL || t === PROP.STOP)) { let e = false; touch(x, z, 24, (k) => { if (Math.hypot(L.x[k] - x, L.z[k] - z) < hw + 9) e = true; }); if (e) continue; } for (let k = 0; k < 6; k++) O.push(A[i + k]); } props.m.set(t, O); }
  progress(0.82);
  // ---- things along the road
  const side = (i, s, l) => [L.x[i] + nx[i] * s * l, L.z[i] + nz[i] * s * l], yaw = (i, s) => Math.atan2(-nx[i] * s, -nz[i] * s), dir = (i) => Math.atan2(nz[i], -nx[i]); // dir: three.js yaw looking down the road
  const bend = (i) => { const a = id(i - 3), b = id(i + 3), ax = L.x[i] - L.x[a], az = L.z[i] - L.z[a], bx = L.x[b] - L.x[i], bz = L.z[b] - L.z[i]; return Math.atan2(ax * bz - az * bx, ax * bx + az * bz) / (3 * L.step); }; // + bends towards +side
  if (city) for (let i = 6, s = 1; i < n - 5; i += 9, s = -s) if (!spans.some((q) => i > q.t0 - 3 && i < q.t1 + 3 && q.kind === 'stay')) { const p = side(i, s, hw + 0.9); props.add(PROP.LAMP3, p[0], L.y[i] + 0.9, p[1], yaw(i, s), 1, 0); }
  if (mapId === 'sanfran') for (let i = 8, s = 1; i < n - 5; i += 8, s = -s) if (br[i] & 1 || (!flat && L.y[i] < 40)) { const p = side(i, s, hw + 1); props.add(PROP.LAMP, p[0], L.y[i] + (br[i] & 1 ? 0.2 : 0), p[1], yaw(i, s), 1, 0); }
  // The waterfront has palms down both sides and lamps between them
  if (mapId === 'sanfran' && flat) for (let i = 4; i < n - 4; i += 5) if (street(L.x[i], L.z[i]) === null) for (const s of [-1, 1]) { const q = i % 2 ? hw + 3 : hw + 2.2, p = side(i, s, q), h = at(p[0], p[1]); if (h < 1.5) continue; if (i % 2) props.add(PROP.PALM, p[0], h, p[1], r() * 6, 0.85 + r() * 0.35, 0); else props.add(PROP.LAMP, p[0], h, p[1], yaw(i, s), 1, 0); }
  // Arrow boards on the outside of every tight bend
  for (let i = 10, last = -99; i < n - 10; i++) { const k = bend(i), R0 = 1 / Math.max(1e-5, Math.abs(k)), gap = R0 < 40 ? 3 : R0 < 100 ? 5 : 8; if (R0 > (city ? 150 : 125) || i - last < gap) continue; last = i; const s = k > 0 ? -1 : 1, p = side(i, s, hw + (flat ? 1.15 : br[i] & 1 || city ? 0.95 : 2.1)), y = br[i] & 1 || city || flat ? L.y[i] + 0.9 : at(p[0], p[1]); const j = id(i - 6), ty = Math.atan2(L.x[j] - p[0], L.z[j] - p[1]); props.add(k > 0 ? PROP.CHEVRONR : PROP.CHEVRON, p[0], y, p[1], ty, flat || !city ? 0.8 : 1, 0); }
  if (mapId === 'swiss') {
    for (let i = 5; i < n - 5; i += 7) for (const s of [-1, 1]) { const p = side(i, s, hw + 1.5); if (L.y[i] > 300) props.add(PROP.SNOWPOLE, p[0], at(p[0], p[1]), p[1], yaw(i, s), 1, 0); }
    const chalet = (x, z, a, w, d, h) => { if (P.ell(x, z) > -0.12 || !clear(x, z, w, d, a, 6)) return; let lo = 1e9; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) lo = Math.min(lo, at(x + (i * w) / 2, z + (j * d) / 2)); const h0 = at(x, z); if (h0 - lo > 4) return; for (let i = 0; i < B.length; i += 11) if (Math.hypot(B[i] - x, B[i + 2] - z) < (B[i + 4] + w) / 2 + 5) return; B.push(x, lo, z, a, w, d, h + h0 - lo, KIND.HOUSE, 6 + ((r() * 3) | 0), (r() * 65535) | 0, -1); };
    // Village round the west end of the lake road, farms further out
    for (let i = 0; i < 260; i++) { const a = r() * 6.28, q = Math.pow(r(), 0.7) * 430, x = 700 + Math.cos(a) * q * 1.3, z = 1420 + Math.sin(a) * q * 0.8; chalet(x, z, (((r() * 4) | 0) * Math.PI) / 2 + 0.2 + (r() - 0.5) * 0.3, 11 + r() * 5, 9 + r() * 4, r() < 0.6 ? 6.4 : 9.2); }
    for (let i = 0; i < 1100; i++) { const x = lerp(-3400, 3700, r()), z = lerp(-1200, 3300, r()), e = near.dist(x, z), h = at(x, z); if (e > 520 || h > 330 || hash2(Math.floor(x / 420), Math.floor(z / 420), 8) > 0.42) continue; chalet(x, z, r() * 6.28, 11 + r() * 5, 9 + r() * 4, 6.4); }
    for (let k = 0; k < 11000; k++) { const x = lerp(-4600, 4600, r()), z = lerp(-4600, 4200, r()), h = at(x, z); if (h < 200 || near.dist(x, z) > 900 || D[ix(x, z)] < 5) continue; const sl = Math.abs(at(x + 10, z) - at(x - 10, z)) + Math.abs(at(x, z + 10) - at(x, z - 10)); if (sl > 13) props.add(PROP.ROCK, x, h - 0.5, z, r() * 6, 0.8 + r() * r() * 5, 0); }
  }
  if (mapId === 'sanfran' && G0.lots[0].crooked) { // gardens between the bends of the crooked street
    for (let k = 0; k < 900; k++) { const x = lerp(1012, 1156, r()), z = lerp(-812, -730, r()); if (!clear(x, z, 0.6, 0.6, 0, 1.6)) continue; const y = G0.h(x - G0.cx, z - G0.cz) + 0.15; if (r() < 0.72) props.add(PROP.PLANTER, x, y - 0.25, z, r() * 6, 0.55 + r() * 0.5, 0); else props.add(PROP.HEDGE, x, y, z, r() * 6, 0.7, 0); }
  }
  // Sign gantries, start and finish
  const RC0 = race(L), idx = (s) => id(Math.round(s / L.step)), gate = (i, t, extra) => lands.push({ t, x: L.x[i], y: L.y[i], z: L.z[i], yaw: dir(i), hw, ...extra }); gate(idx(START), 'start', { loop: C }); if (!C) gate(idx(START + RC0.dist), 'finish', {});
  if (city) for (let i = idx(420), k = 0; i < n - 90; i += Math.round(560 / L.step), k++) { let j = i; for (let q = 0; q < 40 && Math.abs(bend(j)) > 0.0032; q++) j++; if (spans.some((q) => j > q.a - 6 && j < q.b + 6)) continue; gate(j, 'signs', { k, s: j * L.step }); }
  for (const l of LM) { if (l.t === 'bund') { for (let z = -1460; z < 640; ) { const w = 30 + r() * 26, zc = z + w / 2, xr = 500 * Math.sin((zc + 400) / 1100), t = Math.atan(0.4545 * Math.cos((zc + 400) / 1100)), x = xr - 205 / Math.cos(t) - 78 - r() * 5; z += w * Math.cos(t) + (r() < 0.2 ? 14 : 1.5); if (!clear(x, zc, 26, w, -t, 8)) continue; for (let i = B.length - 11; i >= 0; i -= 11) if (Math.hypot(B[i] - x, B[i + 2] - zc) < (Math.max(B[i + 4], B[i + 5]) + w) * 0.52 && B[i + 10] !== -2) B.splice(i, 11); B.push(x, P.y0, zc, -t - Math.PI / 2, w, 26, 20 + r() * 16, KIND.STONE, r() < 0.5 ? 1 : 3, (r() * 65535) | 0, -1); } continue; } lands.push({ yaw: 0, ...l, y: l.t === 'island' ? 0 : at(l.x, l.z) }); }
  progress(0.92);
  // ---- hand over in the shape the world expects
  const p = new Float32Array(n * 4); for (let i = 0; i < n; i++) { p[i * 4] = L.x[i]; p[i * 4 + 1] = L.y[i]; p[i * 4 + 2] = L.z[i]; p[i * 4 + 3] = L.s[i]; }
  const line = { cls: 0, hw, name: T.name, bridgeName: null, closed: C, taxi: false, len: L.len, step: L.step, p, br, race: { surf: T.surf || M.surf, fin: C ? START : START + RC0.dist, sw: city ? 1 : flat ? 0.25 : 2.2, sy: city ? -0.02 : flat ? -0.05 : -0.8, sh: city ? S.BARRIER : S.SHOULDER, bs: mapId === 'swiss' ? 44 : mapId === 'sanfran' ? 0 : T.id === 'elevated' ? 45 : 46, spans, street: flat ? 1 : 0 } };
  const land = new Uint8Array(N * N * 4), mm = new Float32Array(64 * 64 * 2);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, a = i ? 1 : 0, b = i < N - 1 ? 1 : 0, c = j ? N : 0, d = j < N - 1 ? N : 0, h = H[k], ax = (H[k - a] - H[k + b]) / 10, az = (H[k - c] - H[k + d]) / 10, l = 1 / Math.hypot(ax, 1, az), q = k * 4; land[q] = ax * l * 127.5 + 127.5; land[q + 1] = az * l * 127.5 + 127.5; let v = 255; if (i > 7 && j > 7 && i < N - 8 && j < N - 8) v = clamp(230 - ((H[k - 8] + H[k + 8] + H[k - 8 * N] + H[k + 8 * N]) / 4 - h) * 22, 0, 255); land[q + 2] = v; land[q + 3] = 255; }
  for (let b = 0; b < 64; b++) for (let a = 0; a < 64; a++) { let lo = 1e9, hi = -1e9; for (let j = 0; j <= 32; j++) for (let i = 0; i <= 32; i++) { const h = H[Math.min(b * 32 + j, N - 1) * N + Math.min(a * 32 + i, N - 1)]; if (h < lo) lo = h; if (h > hi) hi = h; } mm[(b * 64 + a) * 2] = lo; mm[(b * 64 + a) * 2 + 1] = hi; }
  const plan = { H, bio, land, mm, grids: grids.map((g) => ({ ...g, core: undefined })), lines: [line], juncs: [], frees: [], buildings: new Float32Array(B), props: props.out(), graph: { nodes: [], edges: [], pts: new Float32Array(0) }, lands, lake: P.lake || null, race: { from: RC0.from, dist: RC0.dist } };
  progress(1); return plan;
}
