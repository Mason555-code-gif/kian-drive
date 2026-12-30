// Deterministic world plan: heightfield, street grids, highways, buildings, props and the drivable graph.
import { Noise2, rng, clamp, sat, lerp, smooth, hash2 } from '../math.js';
import { Grid, RC } from './grid.js';
import { QUARTERS, makeSite } from './quarters.js';
import { fitRect } from './fill.js';

export const WORLD = 10240, HALF = 5120, N = 2048, CELL = 5, SEED = 20417;
export const LAKE = { x: -2650, z: -3720, rx: 400, rz: 270, y: 30 };
export const BAY = { x: 4010, z0: 1330, z1: 5200, r: 215 };
export const CIRCUIT = { x: 4240, z: -640 }; // long axis runs north to south
export const AIRFIELD = { x: 2450, z: -3640, hx: 800, hz: 190 };
export const CITY = { U: 3500, V: 2800 };
// Skyline clusters: centre (u,v), radius, relative height
export const HUBS = [[0, 0, 820, 1], [2150, -1250, 480, 0.62], [-2150, 1080, 460, 0.58], [1450, 1650, 340, 0.42], [-1700, -1450, 330, 0.4]];
export const coreAt = (u, v) => { let m = 0; for (const [a, b, r, k] of HUBS) m = Math.max(m, k * (1 - Math.hypot(u - a, v - b) / r)); return m; };
// Dealerships: brand -> preferred spot in the street grid
export const DEALERS = { porsche: [420, -330], toyota: [-430, -330], nissan: [-430, 440], maxus: [430, 440], tesla: [900, 60], bmw: [-900, 60], mercedes: [60, -900], ferrari: [60, 900], lamborghini: [900, 880], mclaren: [-900, 880], audi: [900, -880], volkswagen: [-900, -880], honda: [1550, -420], mazda: [-1500, -420], subaru: [-1550, 900], ford: [1550, 520], chevrolet: [1850, -1050], dodge: [-1950, -1150], bugatti: [2250, -1500], koenigsegg: [-2250, 1350], yangwang: [0, 1700] };

// class: half width, lanes per direction, lane width, median half width, shader type, speed limit (m/s)
export const RC_HWY = 3, RC_RURAL = 4, RC_TRACK = 5, RC_RUNWAY = 6, RC_LINK = 7, RC_STREET = 1, RC_AVENUE = 2, RC_LANE = 8, RC_ROUND = 9, RC_COBBLE = 10, RC_DRIVE = 11;
export const CLS = {
  1: { hw: 7, lanes: 1, lw: 3.7, med: 0, v: 13 }, 2: { hw: 11, lanes: 2, lw: 3.4, med: 1.5, v: 17 },
  3: { hw: 11.5, lanes: 2, lw: 3.8, med: 1.5, v: 31 }, 4: { hw: 4.7, lanes: 1, lw: 3.8, med: 0, v: 20 },
  5: { hw: 6.5, lanes: 0, lw: 0, med: 0, v: 40 }, 6: { hw: 22, lanes: 0, lw: 0, med: 0, v: 60 },
  7: { hw: 8.6, lanes: 2, lw: 3.6, med: 0.3, v: 21 }, 8: { hw: 5.5, lanes: 1, lw: 3.6, med: 0, v: 11 },
  9: { hw: 12, lanes: 2, lw: 4.6, med: -4.6, v: 9 }, 10: { hw: 5, lanes: 1, lw: 3, med: 0, v: 8 }, 11: { hw: 5, lanes: 1, lw: 3.4, med: 0, v: 11 },
};
export const PROP = { LAMP: 0, LAMP2: 1, SIGNAL: 2, TREE: 3, HYDRANT: 4, BENCH: 5, BIN: 6, PARKED: 7, STOP: 8, POLE: 9, BALE: 10, TURBINE: 11, SHELTER: 12, PALM: 13, HEDGE: 14, CONTAINER: 15, FENCE: 16, UMBRELLA: 17, BOLLARD: 18, SIGN: 19, ROCK: 20, BARRIER: 21, PLANTER: 22, LAMP3: 23, CHEVRON: 24, SNOWPOLE: 25, CHEVRONR: 26 };
export const KIND = { GLASS: 0, STONE: 1, BRICK: 2, APART: 3, SHOP: 4, WARE: 5, HOUSE: 6, PARKING: 7, BARN: 8, HANGAR: 9, TANK: 10, ROUND: 11, HAUSS: 12, GABLE: 13, FLAT: 14 };

const n1 = new Noise2(SEED), n2 = new Noise2(SEED + 7), n3 = new Noise2(SEED + 19);

function lowHeight(x, z) {
  const sx = Math.abs(x / 4820), sz = Math.abs((z + 550) / 3950);
  const r = Math.pow(Math.pow(sx, 3.2) + Math.pow(sz, 3.2), 1 / 3.2) + 0.15 * n1.fbm(x / 1500 + 2.7, z / 1500, 4) + 0.012 * n2.at(x / 160, z / 160) - 0.02;
  if (r > 1) return Math.max(-60, 2.2 - (r - 1) * 230);
  const inl = smooth(1.0, 0.86, r), cliff = smooth(1.0, 0.95, r);
  const d1 = Math.hypot(x + 600, (z + 4020) * 1.1) / 1320, d2 = Math.hypot((x + 4350) * 1.1, z + 900) / 1150;
  const w1 = smooth(1, 0.12, d1), w2 = smooth(1, 0.1, d2);
  const rid = n1.ridged(x / 1300 + 3.1, z / 1300, 6);
  const mt = Math.pow(rid, 1.2) * 640 * w1 + Math.pow(n2.ridged(x / 1000, z / 1000 + 7, 5), 1.2) * 330 * w2 + 80 * w1 + 40 * w2;
  const f = n1.fbm(x / 820 + 9, z / 820, 5) * 0.5 + 0.5;
  const hills = Math.pow(sat(f * 1.25), 1.7) * (30 + 60 * smooth(-2600, -3600, z));
  return 2.2 + 3.2 * cliff + inl * (9 + hills) + mt * lerp(inl, cliff, 0.6);
}

const BLEND = (d, w) => 1 - smooth(0, w, d);
const capsule = (x, z, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, t = sat(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)); return Math.hypot(x - ax - dx * t, z - az - dz * t);
};

function makeGrids() {
  const out = [];
  const lines = (r, half, a, b) => { const L = [0]; let p = 0; while (p < half) { const g = lerp(a, b, sat(p / half)) * (0.86 + r() * 0.28); p += g; L.push(p); } p = 0; const M = []; while (p > -half) { const g = lerp(a, b, sat(-p / half)) * (0.86 + r() * 0.28); p -= g; M.unshift(p); } return M.concat(L); };
  const r = rng(77);
  const mk = (o) => {
    const maj = (A, k) => { const z = A.indexOf(0); return A.map((_, i) => (o.majors ? ((i - z) % k === 0 ? 11 : 7) : 5.5)); };
    o.uw = maj(o.U, 3); o.vw = maj(o.V, 4);
    const g = new Grid(o), used = g.lot;
    const lotOf = (i0, j0, i1, j1, type) => {
      const id = g.lots.length, l = { i0, j0, i1, j1, type, u0: g.U[i0] + g.uw[i0], u1: g.U[i1 + 1] - g.uw[i1 + 1], v0: g.V[j0] + g.vw[j0], v1: g.V[j1 + 1] - g.vw[j1 + 1], rc: o.majors ? RC : 4, seed: (hash2(i0, j0, o.seed) * 1e6) | 0 };
      g.lots.push(l); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) used[j * g.bw + i] = id; return l;
    };
    if (o.majors) for (const q of QUARTERS) { const zi = o.U.indexOf(0), zj = o.V.indexOf(0), i0 = zi + q.at[0] * 3, j0 = zj + q.at[1] * 4, i1 = zi + q.at[2] * 3 - 1, j1 = zj + q.at[3] * 4 - 1; if (i0 < 0 || j0 < 0 || i1 >= g.bw || j1 >= g.bh) continue; const l = lotOf(i0, j0, i1, j1, 'site'); l.site = g.sites.length; g.sites.push(makeSite(g, l, q, o.zone)); }
    for (const m of o.merge || []) if (used[m[1] * g.bw + m[0]] < 0 && used[m[3] * g.bw + m[2]] < 0 && used[m[1] * g.bw + m[2]] < 0 && used[m[3] * g.bw + m[0]] < 0) lotOf(...m);
    const inside = (i, j) => i < g.bw && j < g.bh && used[j * g.bw + i] < 0 && g.rad((g.U[i] + g.U[i + 1]) / 2, (g.V[j] + g.V[j + 1]) / 2) <= 0.985;
    for (let j = 0; j < g.bh; j++) for (let i = 0; i < g.bw; i++) {
      if (!inside(i, j)) continue; let i1 = i, j1 = j;
      // Irregular superblocks: some side streets simply stop
      if (o.majors) { const q = hash2(i, j, o.seed + 11); if (q < 0.17 && g.uw[i + 1] === 7 && inside(i + 1, j)) i1 = i + 1; else if (q > 0.83 && g.vw[j + 1] === 7 && inside(i, j + 1)) j1 = j + 1; }
      const u = (g.U[i] + g.U[i1 + 1]) / 2, v = (g.V[j] + g.V[j1 + 1]) / 2; lotOf(i, j, i1, j1, o.zone(u, v, hash2(i, j, o.seed + 3), g.rad(u, v)));
    }
    if (o.majors) venues(g); else { let b = null, bd = 1e9; for (const l of g.lots) { const d = Math.hypot(l.u0 + l.u1, l.v0 + l.v1); if (d < bd && l.type !== 'industrial') { bd = d; b = l; } } if (b) { b.type = 'fuel'; b.face = 1; } }
    out.push(g); return g;
  };
  const U = lines(r, CITY.U, 122, 172), V = lines(r, CITY.V, 96, 132);
  const near = (A, x) => { let b = 0; A.forEach((a, i) => { if (Math.abs(a - x) < Math.abs(A[b] - x)) b = i; }); return b; };
  const major = (A, x, k) => { const z = A.indexOf(0); let b = z; A.forEach((a, i) => { if ((i - z) % k === 0 && Math.abs(a - x) < Math.abs(A[b] - x)) b = i; }); return b; };
  const zi = U.indexOf(0), zj = V.indexOf(0), pi = major(U, -1150, 3), pj = major(V, -900, 4), si = major(U, 1500, 3), sj = major(V, -1900, 4), qi = major(U, 2600, 3), qj = major(V, -250, 4), wi = major(U, -2700, 3), wj = major(V, 0, 4);
  mk({
    id: 0, name: 'Kian', cx: 0, cz: 0, ang: 0, U, V, seed: 5, majors: true, warpAmp: 0, warpIn: 700, h0: 17, gu: 0.0009, gv: -0.0031, amp: 2.4,
    merge: [[pi, pj, pi + 2, pj + 3, 'park'], [si, sj, si + 1, sj + 1, 'stadium'], [zi, zj, zi, zj, 'plaza'], [qi, qj, qi + 2, qj + 1, 'park'], [wi, wj, wi + 1, wj + 1, 'park'], [major(U, -400, 3) + 1, major(V, 1700, 4), major(U, -400, 3) + 2, major(V, 1700, 4) + 1, 'park']],
    zone: (u, v, h, rad) => {
      const c = coreAt(u, v), d = Math.hypot(u, v * 1.12);
      if (v > 2440 && Math.abs(u) < 2500) return h < 0.85 ? 'beach' : 'park1';
      if (u > 2250 && v > 650) return h < 0.78 ? 'industrial' : h < 0.88 ? 'parking' : 'lowrise';
      if (c > 0.1) return h < 0.03 ? 'plaza' : h < 0.06 ? 'parking' : 'downtown';
      if (d < 1500 || c > 0) return h < 0.04 ? 'parking' : h < 0.08 ? 'park1' : h < 0.7 ? 'midtown' : 'lowrise';
      if (rad < 0.8) return h < 0.06 ? 'park1' : h < 0.4 ? 'midtown' : h < 0.8 ? 'lowrise' : 'houses';
      return h < 0.05 ? 'park1' : h < 0.14 ? 'midtown' : h < 0.38 ? 'lowrise' : 'houses';
    },
  });
  const vill = (id, name, cx, cz, ang, nu, nv, h0, seed, zone) => {
    const rr = rng(seed), hu = nu * 46, hv = nv * 40;
    const g = mk({ id, name, cx, cz, ang, U: lines(rr, hu, 92, 100), V: lines(rr, hv, 78, 86), seed, majors: false, warpAmp: 0, h0, gu: 0, gv: 0, amp: 0, zone: zone || ((u, v, h) => (Math.abs(v) < 50 && Math.abs(u) < 110 ? (h < 0.8 ? 'village' : 'park1') : h < 0.1 ? 'park1' : 'houses')) });
    return g;
  };
  vill(1, 'Fairhollow', 4180, -2280, 0.2, 4, 4, 24, 31);
  vill(2, 'Port Mallory', 4440, 1700, -0.06, 3, 6, 7, 37, (u, v, h) => (u < -60 ? 'industrial' : Math.abs(v) < 60 ? 'village' : h < 0.1 ? 'park1' : 'houses'));
  vill(3, 'Sandhook', -4270, 1560, 0.2, 4, 7, 9, 41, (u, v, h) => (Math.abs(v) < 60 ? 'village' : h < 0.12 ? 'park1' : 'houses'));
  vill(4, 'Pinecrest', -3820, -2900, -0.25, 4, 4, 60, 53);
  void near; return out;
}
// Reserve lots for walk-in places: one dealership per brand, fuel stations and convenience stores spread over the city.
function venues(g) {
  const ok = { downtown: 1, midtown: 1, lowrise: 1 }, C = g.lots.filter((l) => ok[l.type] && l.u1 - l.u0 > 78 && l.v1 - l.v0 > 62);
  const take = (u, v, type, need, extra) => {
    let b = null, bs = 1e9; for (const l of C) { if (l.taken) continue; const S = g.vw[l.j1 + 1] === 11, N = g.vw[l.j0] === 11, E = g.uw[l.i0] === 11 || g.uw[l.i1 + 1] === 11; let s = Math.hypot((l.u0 + l.u1) / 2 - u, (l.v0 + l.v1) / 2 - v); if (!S && !N) s += need; if (type === 'fuel' && !E) s += 160; if (l.v1 - l.v0 > 150) s += 140; if (s < bs) { bs = s; b = l; } }
    // blocks of the free-form quarters count too, when the building fits
    const [fw, fd] = { dealer: [58, 46], fuel: [46, 38], customs: [40, 30] }[type], Q = []; for (const s of g.sites) for (const q of s.blocks) if (!q.venue && !q.isle && SHOPS[q.type]) { const d = Math.hypot(q.c[0] - u, q.c[1] - v) + (s.sw < 4 ? 220 : 60); if (d < bs) Q.push([d, q]); } Q.sort((x, y) => x[0] - y[0]); for (const [d, q] of Q) { const f = fitRect(q, fw, fd); if (f) { q.venue = { t: type, q: f, ...extra }; return q; } void d; }
    if (!b || bs > 900) return null; b.taken = 1; b.type = type; b.face = g.vw[b.j1 + 1] === 11 ? 1 : g.vw[b.j0] === 11 ? -1 : 1; Object.assign(b, extra); return b;
  };
  for (const k in DEALERS) take(DEALERS[k][0], DEALERS[k][1], 'dealer', 260, { brand: k });
  take(-230, 160, 'customs', 200, {}); take(1900, 900, 'customs', 200, {}); take(-2300, -500, 'customs', 200, {});
  for (let a = -3; a <= 3; a++) for (let b = -2; b <= 2; b++) { const u = a * 930 + (b & 1 ? 420 : 0) + 210, v = b * 960 + 230; if (g.rad(u, v) < 0.92) take(u, v, 'fuel', 120, {}); }
  for (let a = -5; a <= 5; a++) for (let b = -4; b <= 4; b++) { const u = a * 610 + (b & 1 ? 260 : -40), v = b * 590 - 120; if (g.rad(u, v) > 0.93) continue; let q = null, bs = 420; for (const l of g.lots) { if (l.mart || !(l.type === 'midtown' || l.type === 'lowrise')) continue; const s = Math.hypot((l.u0 + l.u1) / 2 - u, (l.v0 + l.v1) / 2 - v); if (s < bs) { bs = s; q = l; } } for (const y of g.sites) for (const l of y.blocks) { if (l.mart || l.venue || l.isle || !(SHOPS[l.type] || l.type === 'old')) continue; const s = Math.hypot(l.c[0] - u, l.c[1] - v); if (s < bs && fitRect(l, 17, 13)) { bs = s; q = l; } } if (q) q.mart = 1; }
}
const SHOPS = { downtown: 1, midtown: 1, lowrise: 1, hauss: 1 };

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
  each(3000, 600, 5115, 5115, (x, z, h) => {
    const d = capsule(x, z, BAY.x, BAY.z0, BAY.x - 60, BAY.z1) + 45 * n1.fbm(x / 420, z / 420, 3);
    const shore = smooth(BAY.r + 260, BAY.r + 30, d); h = h > 0 ? lerp(h, Math.min(h, 5), shore) : h;
    return lerp(h, Math.min(h, -26), smooth(BAY.r + 35, BAY.r - 150, d));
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
  flat(AIRFIELD.x, AIRFIELD.z, AIRFIELD.hx + 60, AIRFIELD.hz, 34, 300);
  flat(CIRCUIT.x, CIRCUIT.z, 330, 620, 17, 190);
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
    let c = 0; for (const g of grids) { g.toUV(x, z, o); const r = g.rad(o[0], o[1]); if (r < (g.id ? 1.12 : 1.04)) c = 30; }
    if (Math.abs(x - AIRFIELD.x) < AIRFIELD.hx + 90 && Math.abs(z - AIRFIELD.z) < AIRFIELD.hz + 60) c = 30;
    if (Math.abs(x - CIRCUIT.x) < 380 && Math.abs(z - CIRCUIT.z) < 690) c = 30;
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
  // Ring highway: follows the outline of the city between the last blocks and the coast
  const ring = []; for (let k = 0; k < 220; k++) { const t = (k / 220) * Math.PI * 2, c = Math.cos(t), q = Math.sin(t), e = 2 / 3.2, m = 1.082 + 0.012 * n1.at(c * 2.1 + 7, q * 2.1), a = Math.sign(c) * Math.pow(Math.abs(c), e) * city.uR * m, b = Math.sign(q) * Math.pow(Math.abs(q), e) * city.vR * m, w = [0, 0]; city.toWorld(a, b, w); ring.push(w); }
  let hp = resample(ring, 70, true); relax(hp, 10, true); const hwyPts = spline(hp, true, 8);
  const hwy = { cls: RC_HWY, closed: true, name: 'Kian Ring', pts: hwyPts, grade: 0.045, pins: [] };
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
  const [C, FH, PM, SH, PC] = grids, spur = (axis, at, side) => { const e = edgeNode(C, axis, at, side), dx = e.qx - e.x, dz = e.qz - e.z; link(e, J(e.x + dx * 2.6, e.z + dz * 2.6, e), { cls: RC_LINK }); return e; };
  const gates = [spur('v', -1750, -1), spur('v', 0, -1), spur('v', 1750, -1), spur('v', -1500, 1), spur('v', 250, 1), spur('v', 1500, 1), spur('u', -1150, 1), spur('u', 250, 1), spur('u', -1150, -1), spur('u', 420, -1), spur('u', 1500, -1)];
  const pmW = edgeNode(PM, 'u', 0, -1), pmN = edgeNode(PM, 'v', 0, -1);
  link(J(3700, 1680), pmW, { cls: RC_LINK, bridge: true, arch: 20, name: 'Mallory Bay Bridge' }); link(pmN, J(3800, 760, pmN), { cls: RC_LINK });
  const shE = edgeNode(SH, 'u', 0, 1), shN = edgeNode(SH, 'v', 0, -1); link(shE, J(-3680, 1560, shE), { cls: RC_LINK }); link(shN, J(-3800, 700, shN), { cls: RC_RURAL, name: 'Shore Road' });
  const fhW = edgeNode(FH, 'u', 0, -1), fhN = edgeNode(FH, 'v', 0, -1), fhS = edgeNode(FH, 'v', 0, 1); link(fhW, J(3560, -2200, fhW), { cls: RC_RURAL }); link(fhS, J(3780, -1500, fhS), { cls: RC_RURAL });
  const air = { x: AIRFIELD.x - 520, z: AIRFIELD.z + 175, y: 34 }, air2 = { x: AIRFIELD.x + 560, z: AIRFIELD.z + 175, y: 34 };
  link(air, J(1700, -3040, air), { cls: RC_RURAL, name: 'Airfield Road' }); link(air2, fhN, { cls: RC_RURAL, name: 'Fairhollow Lane' });
  const track = { x: CIRCUIT.x - 110, z: CIRCUIT.z - 545, y: 17 }; link(track, J(3790, -1000, track), { cls: RC_RURAL });
  const pcS = edgeNode(PC, 'v', 0, 1), pcE = edgeNode(PC, 'u', 0, 1); link(pcS, J(-3560, -2100, pcS), { cls: RC_RURAL, name: 'Pinecrest Road' });
  // Mountain pass and lake road
  const sum = { x: -560, z: -3760, free: true }, lk = { x: LAKE.x + 520, z: LAKE.z + 120, free: true };
  link(J(-1250, -3040), sum, { cls: RC_RURAL, grade: 0.1, k: 7, name: 'Summit Pass' }); link(sum, J(760, -3040), { cls: RC_RURAL, grade: 0.1, k: 7, name: 'Summit Pass' });
  link(lk, J(-2350, -3000, lk), { cls: RC_RURAL, name: 'Lakeshore Drive' }); link(pcE, lk, { cls: RC_RURAL, name: 'Lakeshore Drive' });
  add(hwy); for (const j of juncs) { j.y = hwy.y[j.i]; j.dir = Math.atan2(hwyPts[(j.i + 1) % hwyPts.length][0] - hwyPts[(j.i + hwyPts.length - 1) % hwyPts.length][0], hwyPts[(j.i + 1) % hwyPts.length][1] - hwyPts[(j.i + hwyPts.length - 1) % hwyPts.length][1]); }
  for (const f of [sum, lk]) f.y = Math.max(hAt(f.x, f.z), 6);
  for (const l of links) {
    const { a, b } = l, sx = a.qx ?? a.x, sz = a.qz ?? a.z, ex = b.qx ?? b.x, ez = b.qz ?? b.z;
    // leave the highway at right angles on the correct side
    const nose = (e, tx, tz) => { if (e.dir === undefined) return null; const nx = Math.cos(e.dir), nz = -Math.sin(e.dir), s = (tx - e.x) * nx + (tz - e.z) * nz > 0 ? 1 : -1; return [e.x + nx * s * 70, e.z + nz * s * 70]; };
    const na = nose(a, ex, ez), nb = nose(b, sx, sz), p = na || [sx, sz], q = nb || [ex, ez];
    // slip roads are one clean curve; country roads look for their own way over the hills
    if (l.cls === RC_LINK && !l.bridge) { const d = Math.hypot(b.x - a.x, b.z - a.z) * 0.4, H0 = (e, f) => { const x = f[0] - e.x, z = f[1] - e.z, m = Math.hypot(x, z) || 1; return [e.x + (x / m) * d, e.z + (z / m) * d]; }, c0 = H0(a, p), c1 = H0(b, q), pts = []; for (let k = 0; k <= 60; k++) { const t = k / 60, u = 1 - t, f = (i) => u * u * u * [a.x, a.z][i] + 3 * u * u * t * c0[i] + 3 * u * t * t * c1[i] + t * t * t * [b.x, b.z][i]; pts.push([f(0), f(1)]); } const w = resample(pts, 8, false); add({ cls: l.cls, name: l.name, pts: w, grade: l.grade || 0.075, pins: [[0, a.y], [w.length - 1, b.y]], a, b }).bridgeName = null; continue; }
    let P = l.bridge ? resample([p, q], 80, false) : route(p[0], p[1], q[0], q[1], l.k || 4, 60);
    P = resample(P, 50, false); relax(P, l.cls === RC_LINK ? 10 : l.k > 5 ? 3 : 5, false);
    P.unshift([a.x, a.z]); P.push([b.x, b.z]); if (Math.hypot(P[0][0] - P[1][0], P[0][1] - P[1][1]) < 1) P.shift(); if (Math.hypot(P[P.length - 1][0] - P[P.length - 2][0], P[P.length - 1][1] - P[P.length - 2][1]) < 1) P.pop();
    const pts = spline(P, false, 8);
    const L = add({ cls: l.cls, name: l.name, pts, grade: l.grade || 0.075, arch: l.arch, pins: [[0, a.y], [pts.length - 1, b.y]], a, b }); L.bridgeName = l.bridge ? l.name : null;
  }
  // Racing circuit and runway
  const T = [[-520, -250], [-150, -262], [300, -255], [540, -190], [560, -40], [400, 40], [180, -10], [40, 60], [150, 180], [420, 200], [470, 290], [300, 330], [-80, 310], [-300, 230], [-250, 90], [-400, 20], [-600, 60], [-640, -110]].map(([a, b]) => [CIRCUIT.x - b, CIRCUIT.z + a]);
  add({ cls: RC_TRACK, closed: true, name: 'Halden Circuit', pts: spline(T, true, 8), grade: 0.04, pins: [] });
  add({ cls: RC_RUNWAY, name: 'Kestrel Airfield', pts: resample([[AIRFIELD.x - AIRFIELD.hx, AIRFIELD.z], [AIRFIELD.x + AIRFIELD.hx, AIRFIELD.z]], 8, false), grade: 0.01, pins: [] });
  add({ cls: RC_RUNWAY, taxi: true, name: 'Kestrel Airfield', pts: resample([[AIRFIELD.x - 620, AIRFIELD.z + 112], [AIRFIELD.x + 620, AIRFIELD.z + 112]], 8, false), grade: 0.01, pins: [], hw: 34 });
  return { lines, juncs, frees: [sum, lk, air, air2, track], gates };
}

export { makeGrids, buildHeights, buildCountry, capsule };
