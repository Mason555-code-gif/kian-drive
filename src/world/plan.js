// Deterministic world plan: heightfield, street grids, highways, buildings, props and the drivable graph.
import { Noise2, rng, clamp, sat, lerp, smooth, hash2 } from '../math.js';
import { Grid, RC } from './grid.js';

export const WORLD = 10240, HALF = 5120, N = 2048, CELL = 5, SEED = 20417;
export const LAKE = { x: -1650, z: -820, rx: 520, rz: 360, y: 38 };
export const BAY = { x: 2330, z0: 1950, z1: 5200, r: 520 };
export const CIRCUIT = { x: 2850, z: 760 };
export const AIRFIELD = { x: 2350, z: -1700, hx: 1050, hz: 190 };

// class: half width, lanes per direction, lane width, median half width, shader type, speed limit (m/s)
export const RC_HWY = 3, RC_RURAL = 4, RC_TRACK = 5, RC_RUNWAY = 6, RC_LINK = 7, RC_STREET = 1, RC_AVENUE = 2, RC_LANE = 8;
export const CLS = {
  1: { hw: 7, lanes: 1, lw: 3.7, med: 0, v: 13 }, 2: { hw: 11, lanes: 2, lw: 3.4, med: 1.5, v: 17 },
  3: { hw: 11.5, lanes: 2, lw: 3.8, med: 1.5, v: 31 }, 4: { hw: 4.7, lanes: 1, lw: 3.8, med: 0, v: 20 },
  5: { hw: 6.5, lanes: 0, lw: 0, med: 0, v: 40 }, 6: { hw: 22, lanes: 0, lw: 0, med: 0, v: 60 },
  7: { hw: 8.6, lanes: 2, lw: 3.6, med: 0.3, v: 21 }, 8: { hw: 5.5, lanes: 1, lw: 3.6, med: 0, v: 11 },
};
export const PROP = { LAMP: 0, LAMP2: 1, SIGNAL: 2, TREE: 3, HYDRANT: 4, BENCH: 5, BIN: 6, PARKED: 7, STOP: 8, POLE: 9, BALE: 10, TURBINE: 11, SHELTER: 12, PALM: 13, HEDGE: 14, CONTAINER: 15, FENCE: 16, UMBRELLA: 17, BOLLARD: 18, SIGN: 19, ROCK: 20, BARRIER: 21, PLANTER: 22 };
export const KIND = { GLASS: 0, STONE: 1, BRICK: 2, APART: 3, SHOP: 4, WARE: 5, HOUSE: 6, PARKING: 7, BARN: 8, HANGAR: 9, TANK: 10, ROUND: 11 };

const n1 = new Noise2(SEED), n2 = new Noise2(SEED + 7), n3 = new Noise2(SEED + 19);

function lowHeight(x, z) {
  const sx = Math.abs(x / 4650), sz = Math.abs((z + 380) / 4230);
  const r = Math.pow(Math.pow(sx, 2.6) + Math.pow(sz, 2.6), 1 / 2.6) + 0.15 * n1.fbm(x / 1700 + 2.7, z / 1700, 4) + 0.012 * n2.at(x / 160, z / 160) - 0.03;
  if (r > 1) return Math.max(-60, 2.2 - (r - 1) * 230);
  const inl = smooth(1.0, 0.8, r), cliff = smooth(1.0, 0.93, r);
  const d1 = Math.hypot(x - 500, (z + 2450) * 1.05) / 2350, d2 = Math.hypot(x + 2750, (z + 2500) * 0.9) / 1750;
  const w1 = smooth(1, 0.12, d1), w2 = smooth(1, 0.1, d2);
  const rid = n1.ridged(x / 1650 + 3.1, z / 1650, 6);
  const mt = Math.pow(rid, 1.25) * 760 * w1 + Math.pow(n2.ridged(x / 1150, z / 1150 + 7, 5), 1.2) * 400 * w2 + 70 * w1 + 50 * w2;
  const west = smooth(900, -2600, x) * (1 - w1 * 0.7);
  const f = n1.fbm(x / 820 + 9, z / 820, 5) * 0.5 + 0.5;
  const hills = Math.pow(sat(f * 1.25), 1.7) * (34 + 120 * west);
  return 2.2 + 3.2 * cliff + inl * (9 + hills) + mt * lerp(inl, cliff, 0.55);
}

const BLEND = (d, w) => 1 - smooth(0, w, d);
const capsule = (x, z, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, t = sat(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)); return Math.hypot(x - ax - dx * t, z - az - dz * t);
};

function makeGrids() {
  const out = [];
  const lines = (r, half, a, b) => { const L = [0]; let p = 0; while (p < half) { const g = lerp(a, b, sat(p / half)) * (0.88 + r() * 0.24); p += g; L.push(p); } p = 0; const M = []; while (p > -half) { const g = lerp(a, b, sat(-p / half)) * (0.88 + r() * 0.24); p -= g; M.unshift(p); } return M.concat(L); };
  const r = rng(77);
  const mk = (o) => {
    const maj = (A, k, off) => A.map((_, i) => (o.majors ? ((i + off) % k === 0 ? 11 : 7) : 5.5));
    o.uw = maj(o.U, 3, 1); o.vw = maj(o.V, 4, 2);
    const g = new Grid(o), used = g.lot;
    const lotOf = (i0, j0, i1, j1, type) => {
      const id = g.lots.length, l = { i0, j0, i1, j1, type, u0: g.U[i0] + g.uw[i0], u1: g.U[i1 + 1] - g.uw[i1 + 1], v0: g.V[j0] + g.vw[j0], v1: g.V[j1 + 1] - g.vw[j1 + 1], rc: o.majors ? RC : 4, seed: (hash2(i0, j0, o.seed) * 1e6) | 0 };
      g.lots.push(l); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) used[j * g.bw + i] = id;
    };
    for (const m of o.merge || []) lotOf(...m);
    for (let j = 0; j < g.bh; j++) for (let i = 0; i < g.bw; i++) {
      if (used[j * g.bw + i] >= 0) continue;
      const u = (g.U[i] + g.U[i + 1]) / 2, v = (g.V[j] + g.V[j + 1]) / 2;
      if (g.rad(u, v) > 0.985) continue;
      lotOf(i, j, i, j, o.zone(u, v, hash2(i, j, o.seed + 3)));
    }
    out.push(g); return g;
  };
  const U = lines(r, 1560, 128, 176), V = lines(r, 1180, 92, 128);
  const near = (A, x) => { let b = 0; A.forEach((a, i) => { if (Math.abs(a - x) < Math.abs(A[b] - x)) b = i; }); return b; };
  const pi = near(U, -640), pj = near(V, -430);
  mk({
    id: 0, name: 'Rossport', cx: -260, cz: 2060, ang: 0.09, U, V, seed: 5, majors: true, warpAmp: 120, warpIn: 520, h0: 11.5, gu: 0.0012, gv: -0.0042, amp: 2.4,
    merge: [[pi, pj, pi + 2, pj + 3, 'park'], [near(U, 700), near(V, 480), near(U, 700) + 1, near(V, 480) + 1, 'stadium'], [near(U, -60), near(V, 90), near(U, -60), near(V, 90), 'plaza']],
    zone: (u, v, h) => {
      const d = Math.hypot(u, v * 1.12);
      if (v > 930 && u < 900) return h < 0.75 ? 'beach' : 'park1';
      if (u > 840 && v > -260) return h < 0.85 ? 'industrial' : 'parking';
      if (d < 440) return h < 0.04 ? 'plaza' : 'downtown';
      if (d < 820) return h < 0.05 ? 'parking' : h < 0.1 ? 'park1' : 'midtown';
      if (d < 1080) return h < 0.07 ? 'park1' : h < 0.55 ? 'lowrise' : 'midtown';
      return h < 0.05 ? 'park1' : h < 0.16 ? 'lowrise' : 'houses';
    },
  });
  const vill = (id, name, cx, cz, ang, nu, nv, h0, seed, zone) => {
    const rr = rng(seed), hu = nu * 46, hv = nv * 40;
    const g = mk({ id, name, cx, cz, ang, U: lines(rr, hu, 92, 100), V: lines(rr, hv, 78, 86), seed, majors: false, warpAmp: 0, h0, gu: 0, gv: 0, amp: 0, zone: zone || ((u, v, h) => (Math.abs(v) < 50 && Math.abs(u) < 110 ? (h < 0.8 ? 'village' : 'park1') : h < 0.1 ? 'park1' : 'houses')) });
    return g;
  };
  vill(1, 'Fairhollow', 3080, -640, 0.2, 4, 4, 24, 31);
  vill(2, 'Port Mallory', 3560, 2360, -0.12, 4, 6, 7, 37, (u, v, h) => (u < -120 ? 'industrial' : Math.abs(v) < 60 ? 'village' : h < 0.1 ? 'park1' : 'houses'));
  vill(3, 'Sandhook', -3820, 1500, 0.35, 4, 5, 9, 41, (u, v, h) => (Math.abs(v) < 60 ? 'village' : h < 0.12 ? 'park1' : 'houses'));
  vill(4, 'Pinecrest', -2560, -1960, -0.25, 3, 4, 150, 53);
  return out;
}

// ---------------------------------------------------------------- height field
function buildHeights(grids) {
  const Q = 512, low = new Float32Array((Q + 3) * (Q + 3)), step = WORLD / Q;
  for (let j = 0; j < Q + 3; j++) for (let i = 0; i < Q + 3; i++) low[j * (Q + 3) + i] = lowHeight(-HALF + (i - 1) * step, -HALF + (j - 1) * step);
  const H = new Float32Array(N * N), cr = new Float32Array(16);
  const R = N / Q; for (let k = 0; k < R; k++) { const t = k / R, a = t * t, b = a * t; cr[k * 4] = -0.5 * b + a - 0.5 * t; cr[k * 4 + 1] = 1.5 * b - 2.5 * a + 1; cr[k * 4 + 2] = -1.5 * b + 2 * a + 0.5 * t; cr[k * 4 + 3] = 0.5 * b - 0.5 * a; }
  const row = new Float32Array(N);
  const S = Q + 3;
  for (let j = 0; j < N; j++) {
    const q = (j / R) | 0, w = (j % R) * 4;
    const z = -HALF + j * CELL;
    // horizontal pass per output row
    for (let i = 0; i < N; i++) {
      const p = (i / R) | 0, k = (i % R) * 4; let s = 0;
      for (let m = 0; m < 4; m++) { const o = (q + m) * S + p; s += cr[w + m] * (cr[k] * low[o] + cr[k + 1] * low[o + 1] + cr[k + 2] * low[o + 2] + cr[k + 3] * low[o + 3]); }
      row[i] = s;
    }
    for (let i = 0; i < N; i++) {
      const x = -HALF + i * CELL; let h = row[i];
      if (h > 1) { const rough = smooth(30, 260, h); h += n2.fbm(x / 118, z / 118, 3) * lerp(2.2, 21, rough) + n3.at(x / 19, z / 19) * lerp(0.22, 2.1, rough); if (h < 1) h = 1; }
      H[j * N + i] = h;
    }
  }
  // Bay, lake
  const each = (x0, z0, x1, z1, f) => {
    const i0 = clamp(Math.floor((x0 + HALF) / CELL), 0, N - 1), i1 = clamp(Math.ceil((x1 + HALF) / CELL), 0, N - 1), j0 = clamp(Math.floor((z0 + HALF) / CELL), 0, N - 1), j1 = clamp(Math.ceil((z1 + HALF) / CELL), 0, N - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * N + i; H[k] = f(-HALF + i * CELL, -HALF + j * CELL, H[k]); }
  };
  each(1200, 1000, 3700, 5115, (x, z, h) => {
    const d = capsule(x, z, BAY.x, BAY.z0, BAY.x + 150, BAY.z1) + 60 * n1.fbm(x / 420, z / 420, 3);
    const shore = smooth(BAY.r + 420, BAY.r + 40, d); h = h > 0 ? lerp(h, Math.min(h, 5), shore) : h;
    return lerp(h, -26, smooth(BAY.r + 35, BAY.r - 150, d));
  });
  each(LAKE.x - 1300, LAKE.z - 1000, LAKE.x + 1300, LAKE.z + 1000, (x, z, h) => {
    const d = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz) + 0.13 * n1.fbm(x / 300, z / 300, 3);
    h = lerp(h, LAKE.y + 3 + Math.max(0, h - LAKE.y) * 0.12, smooth(1.9, 1.05, d));
    return lerp(h, LAKE.y - 14, smooth(1.04, 0.72, d));
  });
  // Flat sites
  const flat = (cx, cz, hx, hz, y, bl) => each(cx - hx - bl, cz - hz - bl, cx + hx + bl, cz + hz + bl, (x, z, h) => {
    const d = Math.hypot(Math.max(Math.abs(x - cx) - hx, 0), Math.max(Math.abs(z - cz) - hz, 0)) + 50 * n1.fbm(x / 260, z / 260, 2); return lerp(h, y, BLEND(d, bl));
  });
  flat(AIRFIELD.x, AIRFIELD.z, AIRFIELD.hx + 60, AIRFIELD.hz, 34, 420);
  flat(CIRCUIT.x, CIRCUIT.z, 620, 330, 17, 260);
  return { H, each };
}

// ---------------------------------------------------------------- country roads
const G = 160, GS = WORLD / G;
function router(H, block) {
  const h = new Float32Array(G * G), c = new Float32Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const x = -HALF + (i + 0.5) * GS, z = -HALF + (j + 0.5) * GS; h[j * G + i] = H[Math.floor((z + HALF) / CELL) * N + Math.floor((x + HALF) / CELL)]; c[j * G + i] = block(x, z);
  }
  const mv = []; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if ((a || b) && !(Math.abs(a) !== 1 && Math.abs(b) !== 1 && (a % 2 === 0 && b % 2 === 0))) mv.push([a, b, Math.hypot(a, b) * GS]);
  return (ax, az, bx, bz, k, water) => {
    const id = (x, z) => clamp(Math.floor((z + HALF) / GS), 0, G - 1) * G + clamp(Math.floor((x + HALF) / GS), 0, G - 1);
    const s = id(ax, az), t = id(bx, bz), g = new Float32Array(G * G).fill(1e18), from = new Int32Array(G * G).fill(-1), done = new Uint8Array(G * G);
    const heap = [s], key = new Float32Array(G * G); g[s] = 0;
    const tx = t % G, tz = (t / G) | 0;
    const push = (n) => { heap.push(n); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (key[heap[p]] <= key[n]) break; heap[i] = heap[p]; i = p; } heap[i] = n; };
    const pop = () => { const r = heap[0], n = heap.pop(); if (heap.length) { let i = 0; for (;;) { let m = i * 2 + 1; if (m >= heap.length) break; if (m + 1 < heap.length && key[heap[m + 1]] < key[heap[m]]) m++; if (key[heap[m]] >= key[n]) break; heap[i] = heap[m]; i = m; } heap[i] = n; } return r; };
    while (heap.length) {
      const n = pop(); if (done[n]) continue; done[n] = 1; if (n === t) break;
      const x = n % G, z = (n / G) | 0;
      for (const [a, b, d] of mv) {
        const X = x + a, Z = z + b; if (X < 0 || Z < 0 || X >= G || Z >= G) continue; const m = Z * G + X; if (done[m]) continue;
        const sl = Math.abs(h[m] - h[n]) / d; let w = d * (1 + k * (sl / 0.08) * (sl / 0.08)) + c[m] * d;
        if (h[m] < 2.5) w += d * water;
        if (g[n] + w < g[m]) { g[m] = g[n] + w; key[m] = g[m] + Math.hypot(X - tx, Z - tz) * GS; from[m] = n; push(m); }
      }
    }
    const P = []; for (let n = t; n >= 0; n = from[n]) P.unshift([-HALF + ((n % G) + 0.5) * GS, -HALF + (((n / G) | 0) + 0.5) * GS]);
    P[0] = [ax, az]; P[P.length - 1] = [bx, bz]; return P;
  };
}
const resample = (P, step, closed) => {
  const Q = closed ? P.concat([P[0]]) : P; let L = 0; for (let i = 1; i < Q.length; i++) L += Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]);
  const n = Math.max(2, Math.round(L / step)), out = [Q[0].slice()]; let i = 1, acc = 0;
  for (let k = 1; k < n; k++) { const t = (L * k) / n; for (;;) { const d = Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]); if (acc + d >= t || i === Q.length - 1) { const f = d ? (t - acc) / d : 0; out.push([lerp(Q[i - 1][0], Q[i][0], f), lerp(Q[i - 1][1], Q[i][1], f)]); break; } acc += d; i++; } }
  if (!closed) out.push(Q[Q.length - 1].slice()); return out;
};
const relax = (P, it, closed, keep = 0) => {
  const n = P.length; for (let k = 0; k < it; k++) { const O = P.map((p) => p.slice()); for (let i = closed ? 0 : 1 + keep; i < (closed ? n : n - 1 - keep); i++) { const a = O[(i + n - 1) % n], b = O[(i + 1) % n]; P[i][0] = O[i][0] * 0.4 + (a[0] + b[0]) * 0.3; P[i][1] = O[i][1] * 0.4 + (a[1] + b[1]) * 0.3; } } return P;
};
const spline = (A, closed, step) => {
  const n = A.length, P = []; const at = (i) => (closed ? A[(i + n) % n] : A[clamp(i, 0, n - 1)]);
  for (let i = 0; i < (closed ? n : n - 1); i++) { const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2); for (let k = 0; k < 24; k++) { const t = k / 24, f = (a, b, c, d) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); P.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]); } }
  if (!closed) P.push(A[n - 1].slice()); return resample(P, step, closed);
};

function buildCountry(H, grids) {
  const city = grids[0], hAt = (x, z) => { const fx = clamp((x + HALF) / CELL, 0, N - 1.001), fz = clamp((z + HALF) / CELL, 0, N - 1.001), i = fx | 0, j = fz | 0, a = fx - i, b = fz - j, k = j * N + i; return lerp(lerp(H[k], H[k + 1], a), lerp(H[k + N], H[k + N + 1], a), b); };
  const o = [0, 0];
  const route = router(H, (x, z) => {
    let c = 0; for (const g of grids) { g.toUV(x, z, o); const r = g.rad(o[0], o[1]); if (r < 1.12) c = 30; else if (g.id === 0 && r < 1.3) c = Math.max(c, 2); }
    if (Math.abs(x - AIRFIELD.x) < AIRFIELD.hx + 90 && Math.abs(z - AIRFIELD.z) < AIRFIELD.hz + 60) c = 30;
    if (Math.abs(x - CIRCUIT.x) < 700 && Math.abs(z - CIRCUIT.z) < 400) c = 30;
    if (Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz) < 1.12) c = 30; return c;
  });
  const lines = [];
  const profile = (L) => {
    const P = L.pts, n = P.length, st = L.step, y = new Float32Array(n); for (let i = 0; i < n; i++) y[i] = Math.max(hAt(P[i][0], P[i][1]), 5.5);
    const W = Math.round((L.cls === RC_HWY ? 150 : 60) / st), idx = (i) => (L.closed ? (i + n * 4) % n : clamp(i, 0, n - 1));
    let a = y; for (let p = 0; p < 2; p++) { const b = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0, w = 0; for (let k = -W; k <= W; k++) { const g = 1 - Math.abs(k) / (W + 1); s += a[idx(i + k)] * g; w += g; } b[i] = s / w; } a = b; }
    const g = (L.grade || 0.07) * st, lo = a.slice(), hi = a.slice();
    for (let p = 0; p < (L.closed ? 2 : 1); p++) { for (let i = L.closed ? 0 : 1; i < n; i++) { const q = idx(i - 1); lo[i] = Math.min(lo[i], lo[q] + g); hi[i] = Math.max(hi[i], hi[q] - g); } for (let i = L.closed ? n - 1 : n - 2; i >= 0; i--) { const q = idx(i + 1); lo[i] = Math.min(lo[i], lo[q] + g); hi[i] = Math.max(hi[i], hi[q] - g); } }
    for (let i = 0; i < n; i++) a[i] = lo[i] * 0.62 + hi[i] * 0.38;
    if (L.arch) { let i0 = -1, i1 = -1; for (let i = 0; i < n; i++) if (hAt(P[i][0], P[i][1]) < 1) { if (i0 < 0) i0 = i; i1 = i; } const m = Math.round(150 / st); i0 -= m; i1 += m; for (let i = Math.max(0, i0); i <= Math.min(n - 1, i1); i++) { const t = (i - i0) / (i1 - i0); a[i] = Math.max(a[i], 7 + L.arch * Math.pow(Math.sin(Math.PI * t), 1.2)); } }
    const pin = (i, yy) => { const d = yy - a[i], R = Math.round(Math.max(110, Math.abs(d) / 0.06) / st), F = Math.round(16 / st), y0 = yy; for (let k = -R; k <= R; k++) { const q = i + k; if (!L.closed && (q < 0 || q >= n)) continue; const j = idx(q), w = smooth(R, F, Math.abs(k)); a[j] = Math.abs(k) <= F ? y0 : a[j] + (Math.abs(k) < F * 3 ? lerp(d * w, y0 - a[j], smooth(F * 3, F, Math.abs(k))) : d * w); } };
    const pins = (L.pins || []).map(([i, yy, ref]) => [i, yy === null ? (ref ? clamp(a[i], ref[0] - ref[1] * 0.045, ref[0] + ref[1] * 0.045) : a[i]) : yy]);
    for (let q = 0; q < 30; q++) for (const p of pins) for (const r of pins) { if (p === r) continue; let di = Math.abs(p[0] - r[0]); if (L.closed) di = Math.min(di, n - di); const m = Math.max(0, di - 5) * st * 0.045, d = p[1] - r[1]; if (Math.abs(d) > m) { const e = (Math.abs(d) - m) / 2 * Math.sign(d); p[1] -= e; r[1] += e; } }
    for (let q = 0; q < 5; q++) {
      for (const [i, yy] of pins) pin(i, yy); if (q === 4) break;
      const l2 = a.slice(), h2 = a.slice(), gg = g * 1.05;
      for (let p = 0; p < (L.closed ? 2 : 1); p++) { for (let i = L.closed ? 0 : 1; i < n; i++) { const k = idx(i - 1); l2[i] = Math.min(l2[i], l2[k] + gg); h2[i] = Math.max(h2[i], h2[k] - gg); } for (let i = L.closed ? n - 1 : n - 2; i >= 0; i--) { const k = idx(i + 1); l2[i] = Math.min(l2[i], l2[k] + gg); h2[i] = Math.max(h2[i], h2[k] - gg); } }
      for (let i = 0; i < n; i++) a[i] = l2[i] * 0.62 + h2[i] * 0.38;
    }
    L.y = a;
  };
  const add = (L) => { L.step = 8; if (L.path) L.pts = L.path; profile(L); lines.push(L); return L; };
  const nearest = (L, x, z) => { let b = 0, d = 1e18; L.pts.forEach((p, i) => { const q = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (q < d) { d = q; b = i; } }); return b; };
  // Coast highway loop
  const A = [[-250, 470], [1620, 330], [3720, -180], [4080, -1800], [3150, -3300], [1000, -4060], [-1500, -3960], [-3350, -2950], [-4040, -1350], [-3560, 520], [-2350, 640]];
  let hp = []; for (let i = 0; i < A.length; i++) { const a = A[i], b = A[(i + 1) % A.length]; hp = hp.concat(route(a[0], a[1], b[0], b[1], 3, 40).slice(0, -1)); }
  hp = resample(hp, 60, true); relax(hp, 14, true); const hwyPts = spline(hp, true, 8);
  const hwy = { cls: RC_HWY, closed: true, name: 'Coast Highway', pts: hwyPts, grade: 0.055, pins: [] };
  // Everything that meets the highway is planned first so its junction heights can be pinned.
  const juncs = []; const J = (x, z, pr) => { const i = nearest(hwy, x, z); let k = juncs.find((q) => q.i === i || Math.abs(q.i - i) < 16); if (!k) { k = { i, x: hwyPts[i][0], z: hwyPts[i][1] }; juncs.push(k); hwy.pins.push([i, null, pr && pr.y !== undefined ? [pr.y, Math.hypot(pr.x - k.x, pr.z - k.z)] : null]); } return k; };
  const gate = (g, i, j, du, dv) => { const p = [0, 0], q = [0, 0]; g.toWorld(g.U[i], g.V[j], p); g.toWorld(g.U[i] + du * 90, g.V[j] + dv * 90, q); g.gates = g.gates || []; g.gates.push([i, j, du, dv]); return { x: p[0], z: p[1], qx: q[0], qz: q[1], y: g.h(g.U[i], g.V[j]), grid: g, i, j }; };
  const edgeNode = (g, axis, target, side) => { // outermost surviving node on a major line
    const A1 = axis === 'v' ? g.U : g.V, w = axis === 'v' ? g.uw : g.vw; let best = 0, bd = 1e9; A1.forEach((a, i) => { const pen = g.majors && w[i] !== 11 ? 500 : 0; if (Math.abs(a - target) + pen < bd) { bd = Math.abs(a - target) + pen; best = i; } });
    const B = axis === 'v' ? g.V : g.U, idx = [...B.keys()]; if (side > 0) idx.reverse();
    for (const k of idx) { const ok = axis === 'v' ? g.hasV(best, side > 0 ? k - 1 : k) : g.hasH(side > 0 ? k - 1 : k, best); if (ok) return axis === 'v' ? gate(g, best, k, 0, side) : gate(g, k, best, side, 0); }
  };
  const links = [];
  const link = (a, b, o2) => links.push({ a, b, ...o2 });
  const [C, FH, PM, SH, PC] = grids;
  const cN = edgeNode(C, 'v', 0, -1), cNE = edgeNode(C, 'v', 900, -1), cE = edgeNode(C, 'u', 120, 1), cW = edgeNode(C, 'u', -200, -1), cSW = edgeNode(C, 'u', 700, -1), cNW = edgeNode(C, 'v', -900, -1);
  link(cN, J(cN.x, cN.z - 200, cN), { cls: RC_LINK }); link(cNE, J(cNE.x + 200, cNE.z - 250, cNE), { cls: RC_LINK }); link(cNW, J(cNW.x - 150, cNW.z - 250, cNW), { cls: RC_LINK });
  link(cW, J(-2700, 700, cW), { cls: RC_LINK });
  const pmW = edgeNode(PM, 'u', 0, -1), pmN = edgeNode(PM, 'v', 0, -1), pmE = edgeNode(PM, 'u', 80, 1);
  link(cE, pmW, { cls: RC_LINK, bridge: true, arch: 34, name: 'Mallory Bay Bridge' });
  link(pmN, J(3700, -120, pmN), { cls: RC_LINK });
  const shN = edgeNode(SH, 'v', 0, -1), shE = edgeNode(SH, 'u', 0, 1);
  link(shN, J(-3700, 300, shN), { cls: RC_LINK }); link(cSW, shE, { cls: RC_RURAL, name: 'Shore Road' });
  const fhE = edgeNode(FH, 'u', 0, 1), fhW = edgeNode(FH, 'u', 0, -1), fhN = edgeNode(FH, 'v', 0, -1), fhS = edgeNode(FH, 'v', 0, 1);
  link(fhE, J(3850, -700, fhE), { cls: RC_RURAL });
  const pcS = edgeNode(PC, 'v', 0, 1), pcN = edgeNode(PC, 'v', 0, -1), pcE = edgeNode(PC, 'u', 0, 1);
  link(pcN, J(-3000, -3250, pcN), { cls: RC_RURAL }); link(pcS, J(-3950, -900, pcS), { cls: RC_RURAL, name: 'Pinecrest Road' });
  const air = { x: AIRFIELD.x - 500, z: AIRFIELD.z + 175, y: 34 }, air2 = { x: AIRFIELD.x + 700, z: AIRFIELD.z + 175, y: 34 };
  link(air2, fhN, { cls: RC_RURAL }); link(air, J(1500, 330, air), { cls: RC_RURAL, name: 'Airfield Road' });
  link(fhW, J(2300, 100, fhW), { cls: RC_RURAL });
  const track = { x: CIRCUIT.x - 480, z: CIRCUIT.z - 335, y: 17 }; link(track, J(2350, 60, track), { cls: RC_RURAL });
  link(fhS, J(3000, -40, fhS), { cls: RC_RURAL });
  // Mountain pass and lake road
  const sum = { x: 420, z: -2300, free: true }, lk = { x: LAKE.x + 640, z: LAKE.z + 60, free: true };
  const m1 = J(300, 450), m2 = J(700, -4080);
  link(m1, sum, { cls: RC_RURAL, grade: 0.1, k: 7, name: 'Summit Pass' }); link(sum, m2, { cls: RC_RURAL, grade: 0.1, k: 7, name: 'Summit Pass' });
  link(lk, J(-900, 520, lk), { cls: RC_RURAL, name: 'Lakeshore Drive' }); link(pcE, lk, { cls: RC_RURAL, name: 'Lakeshore Drive' }); link(lk, sum, { cls: RC_RURAL, grade: 0.1, k: 7 });
  link(air, sum, { cls: RC_RURAL, grade: 0.1, k: 7, name: 'Eagle Ridge' });
  add(hwy); for (const j of juncs) { j.y = hwy.y[j.i]; j.dir = Math.atan2(hwyPts[(j.i + 1) % hwyPts.length][0] - hwyPts[(j.i + hwyPts.length - 1) % hwyPts.length][0], hwyPts[(j.i + 1) % hwyPts.length][1] - hwyPts[(j.i + hwyPts.length - 1) % hwyPts.length][1]); }
  for (const f of [sum, lk]) f.y = Math.max(hAt(f.x, f.z), 6);
  for (const l of links) {
    const { a, b } = l, sx = a.qx ?? a.x, sz = a.qz ?? a.z, ex = b.qx ?? b.x, ez = b.qz ?? b.z;
    // leave the highway at right angles on the correct side
    const nose = (e, tx, tz) => { if (e.dir === undefined) return null; const nx = Math.cos(e.dir), nz = -Math.sin(e.dir), s = (tx - e.x) * nx + (tz - e.z) * nz > 0 ? 1 : -1; return [e.x + nx * s * 70, e.z + nz * s * 70]; };
    const na = nose(a, ex, ez), nb = nose(b, sx, sz), p = na || [sx, sz], q = nb || [ex, ez];
    let P = l.bridge ? resample([p, q], 80, false) : route(p[0], p[1], q[0], q[1], l.k || 4, 60);
    P = resample(P, 50, false); relax(P, l.cls === RC_LINK ? 10 : l.k > 5 ? 3 : 5, false);
    P.unshift([a.x, a.z]); P.push([b.x, b.z]); if (Math.hypot(P[0][0] - P[1][0], P[0][1] - P[1][1]) < 1) P.shift(); if (Math.hypot(P[P.length - 1][0] - P[P.length - 2][0], P[P.length - 1][1] - P[P.length - 2][1]) < 1) P.pop();
    const pts = spline(P, false, 8);
    const L = add({ cls: l.cls, name: l.name, pts, grade: l.grade || 0.075, arch: l.arch, pins: [[0, a.y], [pts.length - 1, b.y]], a, b }); L.bridgeName = l.bridge ? l.name : null;
  }
  // Racing circuit and runway
  const T = [[-520, -250], [-150, -262], [300, -255], [540, -190], [560, -40], [400, 40], [180, -10], [40, 60], [150, 180], [420, 200], [470, 290], [300, 330], [-80, 310], [-300, 230], [-250, 90], [-400, 20], [-600, 60], [-640, -110]].map(([a, b]) => [CIRCUIT.x + a, CIRCUIT.z + b]);
  add({ cls: RC_TRACK, closed: true, name: 'Halden Circuit', pts: spline(T, true, 8), grade: 0.04, pins: [] });
  add({ cls: RC_RUNWAY, name: 'Kestrel Airfield', pts: resample([[AIRFIELD.x - AIRFIELD.hx, AIRFIELD.z], [AIRFIELD.x + AIRFIELD.hx, AIRFIELD.z]], 8, false), grade: 0.01, pins: [] });
  add({ cls: RC_RUNWAY, taxi: true, name: 'Kestrel Airfield', pts: resample([[AIRFIELD.x - 760, AIRFIELD.z + 112], [AIRFIELD.x + 760, AIRFIELD.z + 112]], 8, false), grade: 0.01, pins: [], hw: 34 });
  return { lines, juncs, frees: [sum, lk, air, air2, track], gates: [cN, cNE, cE, cW, cSW, cNW, pmW, pmN, pmE, shN, shE, fhE, fhW, fhN, fhS, pcS, pcN, pcE] };
}

export { makeGrids, buildHeights, buildCountry, capsule };
