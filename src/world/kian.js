// The city of Kian: hand-drawn boulevards and a river, with side streets that divide the land between them into irregular blocks. Plan time only.
// Coordinates are world metres: +u is east, +v is south.
import { clamp, lerp, rng, hash2, smooth, TAU } from '../math.js';
import { network, smoothLine, ribbon, disc, grow, union, minus, both, flat, area, centroid, along, lengths, lineDist, inside, oval } from './network.js';
import { Site, inPoly } from './site.js';
import { Grid } from './grid.js';
import { areaAt, coreAt } from './places.js';

const F = (P) => Float32Array.from(P), box = (P) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < P.length; i += 2) { a = Math.min(a, P[i]); c = Math.max(c, P[i]); b = Math.min(b, P[i + 1]); d = Math.max(d, P[i + 1]); } return [a, b, c, d]; };
const loopLine = (A, step = 24) => { const n = A.length, P = smoothLine([A[n - 2], A[n - 1], ...A, A[0], A[1]], step), i0 = near0(P, A[0]), i1 = near0(P, A[0], i0 + 8); return P.slice(i0, i1); };
const rev = (P) => { const o = []; for (let i = P.length - 2; i >= 0; i -= 2) o.push(P[i], P[i + 1]); return o; };
const near0 = (P, a, from = 0) => { let b = 0, bd = 1e9; for (let i = from; i < P.length; i += 2) { const d = Math.hypot(P[i] - a[0], P[i + 1] - a[1]); if (d < bd - 1e-6) { bd = d; b = i; } } return b; };

// ---------------------------------------------------------------- the land the city stands on
export const EDGE = loopLine([[-300, -2440], [450, -2470], [1250, -2330], [2050, -2420], [2700, -2130], [2960, -1500], [2830, -800], [3080, -200], [3130, 450], [3260, 1050], [3130, 1720], [2660, 2270], [1900, 2560], [1100, 2700], [300, 2720], [-700, 2690], [-1650, 2600], [-2300, 2300], [-2660, 1800], [-2830, 1100], [-2760, 400], [-2950, -350], [-2820, -1150], [-2560, -1880], [-1900, -2210], [-1100, -2290]], 30);
// The ring highway, between the last houses and the coast
export const RING = [[-400, -2930], [500, -2990], [1400, -2980], [2300, -2900], [3000, -2620], [3420, -2080], [3560, -1400], [3700, -800], [3740, -200], [3690, 450], [3750, 1050], [3720, 1700], [3420, 2330], [2850, 2780], [2050, 2990], [1200, 3030], [300, 3040], [-700, 3020], [-1650, 2970], [-2480, 2770], [-3060, 2360], [-3380, 1750], [-3560, 1050], [-3480, 300], [-3620, -450], [-3560, -1250], [-3260, -1950], [-2760, -2480], [-2000, -2770], [-1200, -2880]];

// River: centre line and half width
const RIV = [[-2700, -560, 40], [-2480, -520, 72], [-2150, -640, 40], [-1750, -520, 34], [-1360, -400, 34], [-980, -470, 46], [-640, -420, 38], [-330, -470, 88], [-40, -560, 96], [330, -500, 36], [720, -470, 40], [1130, -400, 38], [1480, -120, 36], [1690, 250, 34], [2020, 560, 40], [2470, 720, 36], [2800, 800, 120], [2930, 900, 120]];
const RL = smoothLine(RIV.map((q) => [q[0], q[1]]), 20), RS = lengths(RL), RT = RIV.map((q) => { let b = 0, bd = 1e9; for (let i = 0; i < RL.length; i += 2) { const d = Math.hypot(RL[i] - q[0], RL[i + 1] - q[1]); if (d < bd) { bd = d; b = i / 2; } } return RS[b]; });
const wideAt = (s) => { let k = 0; while (k < RT.length - 2 && RT[k + 1] < s) k++; const t = smooth(0, 1, clamp((s - RT[k]) / (RT[k + 1] - RT[k]), 0, 1)); return lerp(RIV[k][2], RIV[k + 1][2], t); };
const riverDist = (u, v) => { let m = 1e9; for (let i = 0; i < RL.length; i += 2) m = Math.min(m, Math.hypot(RL[i] - u, RL[i + 1] - v) - wideAt(RS[i / 2])); return m; };

// Ground height: rolling land with a hill under the Old Town, high ground at Halden and Westbrook, and the river valley. Kept in a coarse table read with a smooth spline.
const HS = 80, HU = -4400, HV = -3600, HN = 112, HM = 92;
export function landTable() {
  const T = new Float32Array(HN * HM), hill = (u, v, a, b, r, h) => h * Math.exp(-(((u - a) / r) ** 2) - ((v - b) / r) ** 2);
  for (let j = 0; j < HM; j++) for (let i = 0; i < HN; i++) { const u = HU + (i - 1) * HS, v = HV + (j - 1) * HS; let h = 14.5 - 0.0016 * v + 3.2 * Math.sin(u / 520 + 1.1) * Math.sin(v / 470 + 0.3) + hill(u, v, -420, 1720, 420, 10) + hill(u, v, 2250, -1650, 760, 17) + hill(u, v, -2250, -1350, 620, 11) + hill(u, v, -1900, 1350, 520, 5); h = lerp(h, 10.5, smooth(430, 60, riverDist(u, v))); T[j * HN + i] = Math.max(7.5, h); }
  return { T, n: HN, m: HM, s: HS, u: HU, v: HV };
}

// ---------------------------------------------------------------- main roads: class and the points they run through
const ARC = [-900, 350], X0 = [300, 230], E1 = [950, 150], E2 = [1900, 380], E3 = [2430, 260], N1 = [240, -920], N2 = [400, -1690], UC = [1840, -1240], NE = [2520, -1740], S1 = [430, 1090], S2 = [290, 2440], W1 = [-2420, 240], W2 = [-1820, 1480], W3 = [-1690, -900], W4 = [-2130, -1500], M1 = [-1480, 2330], M2 = [1230, 2400], M3 = [2060, 2210], H1 = [1250, 1070], H2 = [2500, 1260], SW = [-2330, 1960], NM = [470, -2140], H3 = [2830, 1330];
export const CIRCUS = [{ at: ARC, r: 112 }, { at: UC, r: 66 }];
const MAIN = [
  { name: 'Grand Avenue', cls: 12, p: [[-3010, 430], [-2800, 340], W1, [-1900, 310], [-1400, 390], ARC, [-350, 240], X0, E1, [1400, 220], E2, E3, [2800, 60], [3270, 60]], gate: 3 },
  { name: 'Kian Parade', cls: 12, p: [[432, -2590], NM, N2, [290, -1300], N1, [310, -480], [335, -100], X0, [390, 640], S1, [350, 1600], [250, 2030], S2, [300, 2790]], gate: 3 },
  { name: 'Halden Way', cls: 12, p: [E1, [1120, -360], [1420, -850], UC, [2200, -1550], NE, [2900, -2010]], gate: 2 },
  { name: 'Harbour Boulevard', cls: 12, p: [S1, [830, 1130], H1, [1880, 1150], H2, H3, [3380, 1330]], gate: 2 },
  { name: 'Marina Drive', cls: 12, p: [SW, [-1960, 2210], M1, [-600, 2430], S2, M2, M3, [2600, 1850], H3] },
  { name: 'Westgate Road', cls: 2, p: [ARC, [-1180, 800], [-1480, 1190], W2, [-2090, 1720], SW, [-2590, 2210]], gate: 2 },
  { name: 'Lattice Road', cls: 2, p: [ARC, [-1080, -60], [-1350, -430], W3, [-1910, -1200], W4, [-2350, -1800], [-2560, -1990]], gate: 2 },
  { name: 'Westbrook Road', cls: 2, p: [W4, [-2470, -1060], [-2560, -480], W1, [-2400, 790], [-2480, 1370], SW] },
  { name: 'Crosstown', cls: 2, p: [W4, [-1500, -1500], [-700, -1660], N2, [1130, -1530], UC] },
  { name: 'Northern Way', cls: 2, p: [[-2350, -1800], [-1640, -1990], [-600, -2130], NM, [1330, -1990], [2000, -2060], NE] },
  { name: 'Northbank', cls: 2, p: [W3, [-1100, -800], [-400, -890], N1, [780, -960], [1420, -850]] },
  { name: 'Eastern Road', cls: 2, p: [NE, [2600, -1200], [2480, -650], [2360, -180], E3, [2470, 740], H2, [2380, 1760], M3] },
  { name: 'Station Road', cls: 2, p: [W2, [-1250, 1270], [-700, 1120], [-120, 1160], S1] },
  { name: 'Ropewalk', cls: 1, p: [W2, [-1720, 1900], M1] },
  { name: 'Stadium Way', cls: 1, p: [[1375, 1590], [1800, 1530], [2415, 1660]] },
  { name: 'Tidewater Road', cls: 2, p: [H1, [1390, 1650], M2] },
  { name: 'Quayside', cls: 2, p: [E2, [1960, 760], [1880, 1150]] },
  { name: 'Museum Road', cls: 2, p: [ARC, [-740, 0], [-790, -430], [-760, -845]] },
  { name: 'Rue Royale', cls: 2, p: [ARC, [-680, 680], [-560, 1125]] },
  { name: 'Opera Street', cls: 2, p: [ARC, [-930, 780], [-1010, 1195]] },
  { name: 'Riverside North', cls: 1, p: [[312, -595], [720, -558], [1200, -485], [1560, -200], [1790, 110], E2] },
  { name: 'Riverside South', cls: 1, p: [[325, -405], [720, -382], [1085, -308], [1380, -70], [1560, 252]] },
  { name: 'Willow Bank', cls: 1, p: [[-2545, -645], [-2150, -728], [-1760, -606], [-1485, -616]] },
  { name: 'Mill Bank', cls: 1, p: [[-2556, -395], [-2150, -553], [-1750, -432], [-1290, -350]] },
  { name: 'Beach Walk', cls: 8, bulb: 13, p: [[-1050, 2388], [-1070, 2470], [-1100, 2560]] }, { name: 'Pier Street', cls: 8, bulb: 13, p: [[-230, 2438], [-225, 2520], [-240, 2610]] },
  { name: 'Sandy Lane', cls: 8, bulb: 13, p: [[820, 2424], [835, 2500], [830, 2600]] }, { name: 'Lido Street', cls: 8, bulb: 13, p: [[1560, 2342], [1590, 2430], [1600, 2510]] },
  { name: 'Kingsmere Drive', cls: 11, p: [[-752, -110], [-470, -40], [-130, -170], [120, -90], [335, -100]] },
  { name: 'Lakeside Drive', cls: 11, p: [[-470, -880], [-520, -640], [-500, -410], [-420, -210], [-300, -100]] },
];
// Side streets: how big a block should be, and what kind of street divides them
const CUT = { downtown: [43000, 1], hauss: [34000, 1], old: [10500, 10], mid: [68000, 1], campus: [125000, 1], houses: [47000, 8], beach: [66000, 1], docks: [130000, 1] };
// Whole districts of land that stay undivided
const KEEP = [{ at: [-200, -320], as: 'park' }, { at: [-200, -760], as: 'park' }, { at: [-1080, -560], as: 'park' }, { at: [-960, -230], as: 'park' }, { at: [-620, -650], as: 'park' }, { at: [-630, -230], as: 'park' }, { at: [-600, -500], as: 'park' }, { at: [2220, 480], as: 'park' }, { at: [1700, 2010], as: 'stadium' }];
// Elevated highways: the points they run through and the streets they have ramps to
export const SKY = [
  { name: 'Kian Skyway', p: [[-3557, -1290], [-3100, -1130], [-2300, -1010], [-1500, -1130], [-600, -1300], [300, -1290], [1150, -1190], [2000, -800], [2750, -480], [3400, -420], [3726, -430]], up: 9.6, ramps: ['Lattice Road', 'Kian Parade', 'Eastern Road'] },
  { name: 'Harbour Skyway', p: [[1330, -2980], [1370, -2600], [1500, -1900], [1610, -1200], [1690, -500], [1640, 150], [1560, 800], [1640, 1500], [1740, 2100], [1700, 2650], [1655, 3012]], up: 9.6, ramps: ['Northern Way', 'Harbour Boulevard', 'Marina Drive'] },
];
export const skyLine = (S) => smoothLine(S.p, 20);

const crossing = (P, Q) => { const o = []; for (let i = 0; i < P.length - 2; i += 2) for (let j = 0; j < Q.length - 2; j += 2) { const ax = P[i + 2] - P[i], ay = P[i + 3] - P[i + 1], bx = Q[j + 2] - Q[j], by = Q[j + 3] - Q[j + 1], d = ax * by - ay * bx; if (Math.abs(d) < 1e-9) continue; const t = ((Q[j] - P[i]) * by - (Q[j + 1] - P[i + 1]) * bx) / d, s = ((Q[j] - P[i]) * ay - (Q[j + 1] - P[i + 1]) * ax) / d; if (t >= 0 && t < 1 && s >= 0 && s < 1) o.push([P[i] + ax * t, P[i + 1] + ay * t, i / 2 + t, j / 2 + s]); } return o; };
// Cut the part of a street that would run through a circus
function without(w, c, rr) { const P = w.p, S = lengths(P), L = S[S.length - 1], out = []; let cur = []; const n = Math.ceil(L / 8); const rim = (v, u) => { const q = Math.atan2(v - c[1], u - c[0]); cur.push(c[0] + Math.cos(q) * rr, c[1] + Math.sin(q) * rr); }; for (let k = 0; k <= n; k++) { const [u, v] = along(P, S, (L * k) / n), d = Math.hypot(u - c[0], v - c[1]); if (d >= rr) { if (!cur.length && k) rim(v, u); cur.push(u, v); } else if (cur.length) { rim(cur[cur.length - 1], cur[cur.length - 2]); out.push(cur); cur = []; } } if (cur.length > 3) out.push(cur); return out.filter((p) => lengths(p).pop() > 12).map((p) => ({ ...w, p })); }

// ---------------------------------------------------------------- dividing the land
// The nearest main or side street to a point: its closest point and the direction square to it
function nearestWay(W, u, v, lim = 40) { let b = null, bd = lim; for (const w of W) { if (u < w.bb[0] - bd || u > w.bb[2] + bd || v < w.bb[1] - bd || v > w.bb[3] + bd) continue; const P = w.p; for (let i = 0; i < P.length - 2; i += 2) { const dx = P[i + 2] - P[i], dy = P[i + 3] - P[i + 1], l2 = dx * dx + dy * dy || 1, t = clamp(((u - P[i]) * dx + (v - P[i + 1]) * dy) / l2, 0, 1), x = P[i] + dx * t, y = P[i + 1] + dy * t, d = Math.hypot(u - x, v - y); if (d < bd) { bd = d; const l = Math.sqrt(l2); b = { w, u: x, v: y, nx: -dy / l, ny: dx / l, d }; } } } return b; }
function divide(face, W, J, r) {
  const A = area(face); if (A < 9000) return; const c0 = centroid(face), a0 = areaAt(c0[0], c0[1]), [T, cls] = CUT[a0.mix]; if (A < T * 1.75) return;
  // long axis from the spread of the outline
  let xx = 0, yy = 0, xy = 0, L = 0; const n = face.length; for (let i = 0; i < n; i += 2) { const j = (i + 2) % n, l = Math.hypot(face[j] - face[i], face[j + 1] - face[i + 1]), x = (face[i] + face[j]) / 2 - c0[0], y = (face[i + 1] + face[j + 1]) / 2 - c0[1]; xx += x * x * l; yy += y * y * l; xy += x * y * l; L += l; } const th = 0.5 * Math.atan2(2 * xy, xx - yy), ev = Math.hypot((xx - yy) / 2, xy), long = Math.sqrt(((xx + yy) / 2 + ev) / Math.max(1, (xx + yy) / 2 - ev)), hw = { 1: 7, 8: 5.5, 10: 5 }[cls]; let best = null;
  for (let k = 0; k < (long < 1.5 ? 34 : 22); k++) {
    const turn = k < 22 ? (r() - 0.5) * 0.7 : Math.PI / 2 + (r() - 0.5) * 0.7, a = th + turn, off = (r() - 0.5) * Math.sqrt(A) * (k < 22 ? 0.7 : 0.4), c = [c0[0] + Math.cos(th) * off, c0[1] + Math.sin(th) * off]; if (!inside(face, c[0], c[1])) continue; const dx = -Math.sin(a), dy = Math.cos(a); let t0 = -1e9, t1 = 1e9, e0 = -1, e1 = -1;
    for (let i = 0; i < n; i += 2) { const j = (i + 2) % n, ex = face[j] - face[i], ey = face[j + 1] - face[i + 1], d = dx * ey - dy * ex; if (Math.abs(d) < 1e-9) continue; const t = ((face[i] - c[0]) * ey - (face[i + 1] - c[1]) * ex) / d, s = ((face[i] - c[0]) * dy - (face[i + 1] - c[1]) * dx) / d; if (s < 0 || s > 1) continue; if (t > 0 && t < t1) { t1 = t; e1 = i; } if (t <= 0 && t > t0) { t0 = t; e0 = i; } }
    if (e0 < 0 || e1 < 0 || t1 - t0 < 70) continue; const ends = [t0, t1].map((t) => nearestWay(W, c[0] + dx * t, c[1] + dy * t)); if (!ends[0] || !ends[1] || ends[0].w === ends[1].w && t1 - t0 < 160) continue;
    let score = Math.abs(off) / Math.sqrt(A) + Math.abs(turn > 1 ? 0.35 : turn) * 0.8, bad = false; const pts = ends.map((e, q) => { const s = q ? -1 : 1; let ix = dx * s, iy = dy * s; const sg = e.nx * ix + e.ny * iy > 0 ? 1 : -1, sq = Math.abs(e.nx * ix + e.ny * iy); if (sq < 0.62) bad = true; score += (1 - sq) * 1.4; let u = e.u, v = e.v; let m = 1e9, g = null; for (const j of J) { const d = Math.hypot(j[0] - u, j[1] - v); if (d < m) { m = d; g = j; } } const gap = cls === 10 ? 30 : 58; if (m < 22) { u = g[0]; v = g[1]; score -= 0.4; } else if (m < gap) score += 1.5 * (1 - (m - 22) / gap) + 0.4; return [u, v, lerp(ix, e.nx * sg, 0.75), lerp(iy, e.ny * sg, 0.75)]; });
    if (bad) continue; if (!best || score < best.score) best = { score, pts };
  }
  if (!best) return; const [a, b] = best.pts, d = Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.34, p = [], m = Math.max(3, Math.round(d * 3 / 18)); for (let k = 0; k <= m; k++) { const t = k / m, q = 1 - t, f = (i) => q * q * q * a[i] + 3 * q * q * t * (a[i] + a[i + 2] * d) + 3 * q * t * t * (b[i] + b[i + 2] * d) + t * t * t * b[i]; p.push(f(0), f(1)); }
  const w = { p, cls, bb: box(p) }; W.push(w); J.push([a[0], a[1]], [b[0], b[1]]); for (const f of flat(minus([face], ribbon(p, hw)))) if (area(f) > 0) divide(f, W, J, r);
}
// Crescents: streets that leave a main road on the edge of town and come back to it
function crescents(w, side, W, J, r, land) {
  const S = lengths(w.p), L = S[S.length - 1]; for (let s = 170 + r() * 60; s < L - 330;) { const len = 200 + r() * 260, deep = 95 + r() * 60, A = along(w.p, S, s), B = along(w.p, S, s + len), M = along(w.p, S, s + len / 2), N = (q) => [-q[3] * side, q[2] * side], na = N(A), nb = N(B), nm = N(M), c = [M[0] + nm[0] * deep, M[1] + nm[1] * deep];
    const far = [M[0] + nm[0] * (deep + 60), M[1] + nm[1] * (deep + 60)]; if (inside(land, far[0], far[1]) && ![A, B].some((q) => J.some((j) => Math.hypot(j[0] - q[0], j[1] - q[1]) < 62)) && !nearestWay(W.filter((x) => x !== w), c[0], c[1], 90)) { const p = smoothLine([[A[0], A[1]], [A[0] + na[0] * deep * 0.6 - M[2] * 6, A[1] + na[1] * deep * 0.6 - M[3] * 6], [c[0] - M[2] * len * 0.27, c[1] - M[3] * len * 0.27], [c[0] + M[2] * len * 0.27, c[1] + M[3] * len * 0.27], [B[0] + nb[0] * deep * 0.6 + M[2] * 6, B[1] + nb[1] * deep * 0.6 + M[3] * 6], [B[0], B[1]]], 12); W.push({ p, cls: 8, bb: box(p) }); J.push([A[0], A[1]], [B[0], B[1]]); s += len + 190 + r() * 420; } else s += 60; }
}

function makeCity(g) {
  const r = rng(2041), U0 = -3600, V0 = -3000, U1 = 3600, V1 = 3000, R = { U0, U1, V0, V1, u0: U0, u1: U1, v0: V0, v1: V1, i0: 0, i1: 0, j0: 0, j1: 0 };
  let W = MAIN.map((m) => ({ ...m, p: smoothLine(m.p, 22) })); const gates = []; for (const w of W) { const P = w.p, n = P.length; if (w.gate & 1) gates.push({ u: P[0], v: P[1], du: P[0] - P[4], dv: P[1] - P[5], w: w.name }); if (w.gate & 2) gates.push({ u: P[n - 2], v: P[n - 1], du: P[n - 2] - P[n - 6], dv: P[n - 1] - P[n - 5], w: w.name }); }
  for (const c of CIRCUS) { W = W.flatMap((w) => (lineDist(w.p, c.at[0], c.at[1]) < c.r ? without(w, c.at, c.r) : [w])); W.push({ p: oval(c.at[0], c.at[1], c.r, c.r, 2, true), closed: 1, cls: 9, one: 1, main: 2, name: null }); }
  const HW = { 1: 7, 2: 11, 8: 5.5, 9: 12, 10: 5, 11: 5, 12: 15 }; for (const w of W) { w.bb = box(w.p); if (w.closed) w.p = [...w.p, w.p[0], w.p[1]]; }
  const river = (() => { const L = [], Q = [], e = RS[RS.length - 1], o = []; for (let s = 0; s <= e; s += 20) { const [u, v, du, dv] = along(RL, RS, s), w = wideAt(s) + 2.5 * Math.sin(s / 57) + 1.6 * Math.sin(s / 23); L.push(u - dv * w, v + du * w); Q.unshift(u + dv * w, v - du * w); } const a = along(RL, RS, 0), b = along(RL, RS, e); o.push([...L, ...Q], disc(a[0], a[1], wideAt(0), 24), disc(b[0], b[1], wideAt(e), 40)); return flat(union(o.map((p) => (area(p) < 0 ? rev(p) : p)))); })();
  const main = W.slice(), land = [...EDGE], skies = SKY.map((s) => ({ ...s, l: skyLine(s) })), ribs = () => W.flatMap((w) => ribbon(w.p, HW[w.cls]));
  // junctions so far
  const J = []; for (let a = 0; a < W.length; a++) for (let b = a + 1; b < W.length; b++) { const A = W[a], B = W[b]; if (A.bb[0] > B.bb[2] + 9 || B.bb[0] > A.bb[2] + 9 || A.bb[1] > B.bb[3] + 9 || B.bb[1] > A.bb[3] + 9) continue; for (const c of crossing(A.p, B.p)) J.push([c[0], c[1]]); for (const [X, Y] of [[A, B], [B, A]]) for (const e of [0, X.p.length - 2]) if (lineDist(Y.p, X.p[e], X.p[e + 1]) < 9) J.push([X.p[e], X.p[e + 1]]); }
  // Ramps meet the streets here: each is a short street leading to the foot of a ramp
  const feet = []; for (const s of skies) { const L = lengths(s.l); s.S = L; for (const name of s.ramps) for (const w of main.filter((q) => q.name === name)) for (const c of crossing(s.l, w.p)) { const st = L[Math.floor(c[2])] + (c[2] % 1) * (L[Math.floor(c[2]) + 1] - L[Math.floor(c[2])]); for (const side of [-1, 1]) for (const dir of [-1, 1]) { const at = (q, lat) => { const a = along(s.l, L, st + dir * q); return [a[0] - a[3] * lat * side, a[1] + a[2] * lat * side]; }, lat = 24, p = []; for (let q = 0; q <= 48; q += 6) p.push(...at(q, lat)); const e = crossing(p, w.p)[0], n = nearestWay([w], p[0], p[1], 90); void e; if (!n) continue; const hit = crossing([...at(-60, lat), ...p], w.p)[0] || [n.u, n.v], P = [hit[0], hit[1]]; for (let q = HW[w.cls] + 10; q <= HW[w.cls] + 40; q += 6) { const a = at(q, lat); if ((a[0] - hit[0]) ** 2 + (a[1] - hit[1]) ** 2 > 90) P.push(...a); } const way = { p: P, cls: 8, quiet: 1, bb: box(P), name: s.name }; W.push(way); J.push([hit[0], hit[1]]); feet.push({ sky: s.name, side, dir, st, lat, foot: HW[w.cls] + 40, u: P[P.length - 2], v: P[P.length - 1], way }); } } }
  // divide what is left. Land by the river stays open
  const bank = grow(river, 26, 1), faces = flat(minus([land], [...ribs(), ...bank])).filter((f) => area(f) > 2500), special = [];
  for (const f of faces) { const k = KEEP.find((q) => inside(f, q.at[0], q.at[1])); if (k) { special.push({ f, as: k.as }); continue; } divide(f, W, J, r); }
  for (const w of main) if (['Westbrook Road', 'Northern Way'].includes(w.name)) for (const side of [-1, 1]) { const m = along(w.p, lengths(w.p), lengths(w.p).pop() / 2), q = [m[0] - m[3] * side * 120, m[1] + m[2] * side * 120], q2 = [m[0] - m[3] * side * 330, m[1] + m[2] * side * 330]; if (inside(land, q[0], q[1]) && !inside(land, q2[0], q2[1])) crescents(w, side, W, J, r, land); }
  const ground = flat(union([land, ...gates.flatMap((q) => { const w = main.find((x) => x.name === q.w && lineDist(x.p, q.u, q.v) < 1); return ribbon(w.p, HW[w.cls] - 0.4); })])), base = ground.sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)))[0];
  const N = network(g, R, W.map((w) => ({ ...w, p: w.closed ? w.p.slice(0, -2) : w.p })), { snap: 15, rc: 7, base, gates: [...gates, ...feet] });
  return { N, base, river, skies, feet, gates, special, W, R };
}

// ---------------------------------------------------------------- one of each monument: where it would like to stand, how much room it needs and on what kind of ground
const ONE = [
  { t: 'lattice', at: [-960, -225], r: 62, clear: 64, rot: 0.5 }, { t: 'palace', at: [-120, -760], r: 60, clear: 62, rot: 0 }, { t: 'glasshouse', at: [-430, -250], r: 40, clear: 42, rot: 0.3 }, { t: 'pyramid', at: [-620, -640], r: 36, clear: 38, rot: 0.2 },
  { t: 'dome', at: [2240, -1330], r: 36, clear: 38, rot: -0.6 }, { t: 'clock', at: [140, -230], r: 12, clear: 14 }, { t: 'bandstand', at: [-160, -240], r: 16, clear: 18 }, { t: 'gazebo', at: [60, -800], r: 9, clear: 11 }, { t: 'windmill', at: [-2300, -640], r: 18, clear: 20, rot: 0.7 },
  { t: 'cathedral', at: [-400, 1740], r: 40, clear: 42, rot: 2.6, plaza: 1 }, { t: 'fountain', at: [-250, 1560], r: 13, clear: 15, plaza: 1 }, { t: 'fountain2', at: [860, 40], r: 17, clear: 19, plaza: 1 }, { t: 'obelisk', at: [1130, -640], r: 10, clear: 12, plaza: 1 }, { t: 'statue', at: [-1420, 1010], r: 8, clear: 10, plaza: 1 },
];
const rimTable = () => { const T = new Float32Array(720), n = EDGE.length; for (let k = 0; k < 720; k++) { const a = (k / 720) * TAU, c = Math.cos(a), d = Math.sin(a); let b = 1e9; for (let i = 0; i < n; i += 2) { const j = (i + 2) % n, ex = EDGE[j] - EDGE[i], ey = EDGE[j + 1] - EDGE[i + 1], q = c * ey - d * ex; if (Math.abs(q) < 1e-9) continue; const t = (EDGE[i] * ey - EDGE[i + 1] * ex) / q, s = (EDGE[i] * d - EDGE[i + 1] * c) / q; if (t > 0 && s >= 0 && s <= 1 && t < b) b = t; } T[k] = b; } return T; };
// The point of an outline farthest from its edges, and how far that is. more: distance to anything else to keep away from
function middle(P, step, more = null) { const B = box(P), Q = [...P, P[0], P[1]]; let b = [0, 0, 0]; for (let u = B[0] + step / 2; u < B[2]; u += step) for (let v = B[1] + step / 2; v < B[3]; v += step) if (inside(P, u, v)) { const m = more ? more(u, v) : 1e9; if (m <= b[2]) continue; const d = Math.min(m, near2(Q, u, v, b[2])); if (d > b[2]) b = [u, v, d]; } return b; }
// Distance to a line, giving up as soon as it is known to be under lim
function near2(P, u, v, lim) { let m = 1e18; const l2 = lim * lim; for (let i = 0; i < P.length - 2; i += 2) { const a = P[i], b = P[i + 1], x = P[i + 2] - a, y = P[i + 3] - b, l = x * x + y * y, t = l ? clamp(((u - a) * x + (v - b) * y) / l, 0, 1) : 0, ex = u - a - x * t, ey = v - b - y * t, d = ex * ex + ey * ey; if (d < m) { m = d; if (m < l2) return 0; } } return Math.sqrt(m); }

// The whole city as a street grid with a single site in it
export function makeKian() {
  const g = new Grid({ id: 0, name: 'Kian', cx: 0, cz: 0, ang: 0, U: [-3700, 3700], V: [-3100, 3100], uw: [0, 0], vw: [0, 0], seed: 5, majors: true, warpAmp: 0, free: true, ht: landTable(), rim: rimTable(), reach: 3480, R: 3860, lot: new Int16Array([0]), lots: [{ i0: 0, i1: 0, j0: 0, j1: 0, type: 'site', site: 0, u0: -3700, u1: 3700, v0: -3100, v1: 3100, rc: 0, seed: 5 }] });
  const C = makeCity(g), { N } = C, sw = 4.5, land = [...EDGE], ring = flat(minus(grow([land], 60, 1), [land])), onRim = (u, v) => lineDist([...land, land[0], land[1]], u, v) < 0.35, rad = (u, v) => Math.hypot(u, v) - g.rimAt(u, v);
  // roads near a point of the river or of a rim block
  const RB = N.roads.map((e) => box(e.p)), roadsBy = (B, m) => N.roads.filter((_, i) => RB[i][0] < B[2] + m && RB[i][2] > B[0] - m && RB[i][1] < B[3] + m && RB[i][3] > B[1] - m);
  const Y = 8.9, water = []; for (const r of C.river) { const near = roadsBy(box(r), 30), dry = near.flatMap((e) => ribbon(e.p, e.hw + sw + 0.35)); for (const p of flat(minus([r], dry)).flatMap((q) => grow(grow([q], -3, 1), 3, 1))) if (area(p) > 160) water.push({ p: F(p), y: Y }); }
  // parapets where a road runs beside the water on its causeway
  const para = []; for (const w of water) { const P = w.p, n = P.length, B = box(P), near = roadsBy(B, 40), on = []; for (let i = 0; i < n; i += 2) { const j = (i + 2) % n, u = (P[i] + P[j]) / 2, v = (P[i + 1] + P[j + 1]) / 2; on.push(near.some((e) => lineDist(e.p, u, v) < e.hw + sw + 1.6)); } let i0 = on.findIndex((k, i) => k && !on[(i + on.length - 1) % on.length]); if (i0 < 0) continue; let cur = null; for (let k = 0; k <= on.length; k++) { const i = (i0 + k) % on.length; if (on[i] && k < on.length) { if (!cur) cur = [P[i * 2], P[i * 2 + 1]]; const j = ((i + 1) % on.length) * 2; cur.push(P[j], P[j + 1]); } else if (cur) { if (lengths(cur).pop() > 6) para.push(F(cur)); cur = null; } } }
  const wet = (B) => water.filter((w) => { const q = w.bb || (w.bb = box(w.p)); return q[0] < B[2] && q[2] > B[0] && q[1] < B[3] && q[3] > B[1]; }), inWater = (u, v) => water.some((w) => inPoly(w.p, u, v));
  let k = 0; const blocks = []; const add = (o, w, rim, as = null) => {
    const B = box(o), ar = area(o), m = middle(o, Math.max(9, Math.sqrt(ar) / 11)), h = hash2(5, k++, 7), a = areaAt(m[0], m[1]), W = wet(B), keep = KEEP.find((q) => inside(o, q.at[0], q.at[1])); let share = 0; if (W.length) { let n = 0, t = 0; for (let u = B[0]; u < B[2]; u += 14) for (let v = B[1]; v < B[3]; v += 14) if (inside(o, u, v)) { t++; if (inWater(u, v)) n++; } share = n / Math.max(1, t); }
    w = w.filter((p) => area(p) > 25).sort((x, y) => area(y) - area(x)); let type = as || a.mix; if (as) void 0; else if (CIRCUS.some((c) => Math.hypot(c.at[0] - m[0], c.at[1] - m[1]) < 20)) type = 'circus'; else if (keep) type = keep.as; else if (share > 0.12 && (a.mix !== 'docks' || share > 0.3)) type = 'park'; else if (!w.length || m[2] < 11) type = ar < 420 || a.mix === 'downtown' || a.mix === 'old' ? 'plaza' : 'green'; else if (m[2] < 17 || ar < 1800) type = 'green'; else if (a.mix !== 'old' && ar < 26000 && h < 0.05) type = 'green';
    const b = { type, area: a.name, rim, wet: W.length ? 1 : 0, o, w, a: ar, c: [m[0], m[1]], m: m[2], bb: B, seed: (h * 1e6) | 0 }; blocks.push(b); return b;
  };
  for (const b of N.blocks) {
    let rim = 0; for (let i = 0; i < b.o.length; i += 2) if (Math.abs(rad(b.o[i], b.o[i + 1])) < 6 && onRim(b.o[i], b.o[i + 1])) { rim = 1; break; }
    if (!rim) { add(b.o, grow([b.o], -sw, 2), 0); continue; }
    // the edge of town: pavement runs along the streets only, and the long strips change character along the way
    const w = flat(both(grow(flat(union([b.o, ...ring])), -sw, 2), [b.o])), cut = []; let was = null, q0 = 0; const on = (q) => { const t = (q / 720) * TAU, R = g.rimAt(Math.cos(t), Math.sin(t)) - 60; return inside(b.o, Math.cos(t) * R, Math.sin(t) * R); }; while (q0 < 720 && on(q0)) q0++; cut.push((q0 / 720) * TAU); for (let q = q0; q <= q0 + 720; q++) { const t = (q / 720) * TAU, R = g.rimAt(Math.cos(t), Math.sin(t)) - 60, u = Math.cos(t) * R, v = Math.sin(t) * R; if (!inside(b.o, u, v)) { was = null; continue; } const n = areaAt(u, v).name; if (was && n !== was && t - cut[cut.length - 1] > 0.09) cut.push(t); was = n; }
    if (cut.length < 2) { add(b.o, w, 1); continue; } cut.forEach((t, i) => { const n = cut.length, t1 = i + 1 < n ? cut[i + 1] : cut[0] + TAU, F = [0, 0]; for (let q = 0; q <= 40; q++) { const a = lerp(t, t1, q / 40); F.push(Math.cos(a) * 5200, Math.sin(a) * 5200); } if (area(F) < 0) return; for (const o of flat(both([b.o], [F])).filter((p) => area(p) > 400)) add(o, flat(both(w, [o])), 1); });
  }
  // roundabout islands
  const lands = [], corr = [], skyD = (u, v) => { let d = 1e9; for (const c of corr) d = Math.min(d, lineDist(c.p, u, v) - c.hw); return d; };
  for (const K of C.skies) corr.push({ p: K.l, hw: 12.5, box: box(K.l) }); for (const f of C.feet) { const K = C.skies.find((q) => q.name === f.sky), p = []; for (let q = 0; q <= 330; q += 15) { const a = along(K.l, K.S, f.st + f.dir * (f.foot + q)), l = q < 130 ? lerp(24, 18, q / 130) : 16; p.push(a[0] - a[3] * l * f.side, a[1] + a[2] * l * f.side); } corr.push({ p, hw: 5 }); }
  for (const b of blocks) if (b.type === 'circus') { const arc = Math.hypot(b.c[0] - CIRCUS[0].at[0], b.c[1] - CIRCUS[0].at[1]) < 40; b.type = 'plaza'; b.isle = b.used = 1; b.c = arc ? CIRCUS[0].at.slice() : CIRCUS[1].at.slice(); lands.push(arc ? { t: 'arch', u: b.c[0], v: b.c[1], rot: 1.713, clear: 62, k: 1.7 } : { t: 'column', u: b.c[0], v: b.c[1], clear: 20 }); }
  for (const b of blocks) if (b.type === 'stadium') { const m = middle(b.w[0], 14, (u, v) => skyD(u, v) - 8), e = Math.min(112, m[2] * 0.7); lands.push({ t: 'stadium', u: m[0], v: m[1], w: e * 1.62, d: e * 1.9, rot: 0.12, clear: e * 1.2 }); b.c = [m[0], m[1]]; }
  for (const o of ONE) {
    let best = null; for (const b of blocks) { if (b.isle || b.type === 'stadium' || !b.w.length || (b.type === 'plaza' && b.used)) continue; const lawn = b.type === 'park' || b.type === 'green'; if (o.plaza ? b.type === 'docks' || b.type === 'park' || b.m < o.r + sw : !lawn && !(o.t === 'dome' && b.type === 'campus')) continue; const near = Math.hypot(Math.max(b.bb[0] - o.at[0], 0, o.at[0] - b.bb[2]), Math.max(b.bb[1] - o.at[1], 0, o.at[1] - b.bb[3])); if (best && near > best.d) continue;
      const P = b.w[0], Q = [...P, P[0], P[1]], W = b.wet ? wet(b.bb) : [], st = Math.max(6, o.r / 5); if (o.plaza && b.a < 17000) { const m = middle(P, 6, (u, v) => skyD(u, v) - 6); if (m[2] < o.r) continue; const d = Math.hypot(m[0] - o.at[0], m[1] - o.at[1]); if (!best || d < best.d) best = { d, u: m[0], v: m[1], b }; continue; }
      for (let i = -22; i <= 22; i++) for (let j = -22; j <= 22; j++) { const u = o.at[0] + i * st, v = o.at[1] + j * st, d = Math.hypot(u - o.at[0], v - o.at[1]); if (best && d >= best.d) continue; if (!inside(P, u, v) || (o.plaza && lineDist(Q, u, v) > o.r + 9) || near2(Q, u, v, o.r) < o.r || skyD(u, v) < o.r + 6 || W.some((w) => inPoly(w.p, u, v) || lineDist([...w.p, w.p[0], w.p[1]], u, v) < o.r + 5) || lands.some((l) => Math.hypot(l.u - u, l.v - v) < o.r + l.clear + 14)) continue; best = { d, u, v, b }; } }
    if (!best) continue; lands.push({ t: o.t, u: best.u, v: best.v, rot: o.rot || 0, clear: o.clear }); if (!o.plaza) continue; if (best.b.a < 17000) { best.b.type = 'plaza'; best.b.used = 1; continue; }
    // a square cut out of a larger block, open to its street
    const b = best.b, L = [...b.w[0], b.w[0][0], b.w[0][1]]; let t = [0, 1], bd = 1e9; for (let i = 0; i < L.length - 2; i += 2) { const d = lineDist(L.slice(i, i + 4), best.u, best.v), l = Math.hypot(L[i + 2] - L[i], L[i + 3] - L[i + 1]); if (d < bd && l > 1) { bd = d; t = [(L[i + 2] - L[i]) / l, (L[i + 3] - L[i + 1]) / l]; } } const e = o.r + 11, sq = []; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const f = y < 0 ? -40 : 0; sq.push(best.u + t[0] * e * x + -t[1] * (e * y + f), best.v + t[1] * e * x + t[0] * (e * y + f)); }
    const S = area(sq) > 0 ? sq : rev(sq), i = blocks.indexOf(b), A = flat(both([b.o], [S])), B = flat(minus([b.o], [S])); blocks.splice(i, 1); for (const q of A.filter((p) => area(p) > 200)) add(q, flat(both(b.w, [q])), 0, 'plaza').used = 1; for (const q of B.filter((p) => area(p) > 200)) add(q, flat(both(b.w, [q])), b.rim, b.type);
  }
  // footpaths: a loop inside every larger park and a few ways across it
  const foot = [], r = rng(515); for (const b of blocks) if (b.type === 'park' && b.w.length) { const S = grow(minus([[...b.w[0]]], wet(b.bb).map((w) => [...w.p])).map((e) => e.o), -15, 1).filter((p) => area(p) > 2600), all = []; for (const p of S) { const q = []; const L = lengths([...p, p[0], p[1]]), n = Math.max(8, Math.round(L[L.length - 1] / 34)); for (let i = 0; i < n; i++) { const a = along([...p, p[0], p[1]], L, (L[L.length - 1] * i) / n); q.push([a[0], a[1]]); } const c = smoothLine([q[n - 1], ...q, q[0], q[1]], 9); all.push([c, q]); foot.push(c); } for (const [, q] of all) { const n = q.length, m = Math.min(5, Math.round(n / 14)), hub = lands.find((l) => l.clear > 9 && inside(b.w[0], l.u, l.v)); for (let i = 0; i < m; i++) { const a = q[Math.floor((i / m) * n)], e = hub && i % 2 === 0 ? [hub.u, hub.v] : q[Math.floor((i / m + 0.38 + r() * 0.24) * n) % n], x = (a[0] + e[0]) / 2 + (r() - 0.5) * 50, y = (a[1] + e[1]) / 2 + (r() - 0.5) * 50; foot.push(smoothLine([a, [x, y], e], 9)); } } }
  const paths = [], inner = blocks.flatMap((b) => (b.type === 'park' ? b.w : [])); if (foot.length) for (const p of flat(minus(flat(both(flat(union(foot.flatMap((f) => ribbon(f, 1.7)))), inner)), [...water.flatMap((w) => grow([[...w.p]], 3)), ...lands.filter((l) => l.t !== 'gazebo' && l.t !== 'bandstand').map((l) => disc(l.u, l.v, l.clear * 0.62))]))) paths.push(F(p));
  // the end roads carry on past the last houses to the ring road
  const s = new Site({ name: 'Kian', sw, base: F(C.base), land: F(EDGE), u0: -3700, u1: 3700, v0: -3100, v1: 3100, blocks: blocks.map((b) => ({ ...b, o: F(b.o), w: b.w.map(F) })), water, para, paths, corr, roads: N.roads.map((e) => ({ ...e, p: F(e.p) })), nodes: N.nodes.map((n) => ({ u: n.u, v: n.v, per: n.per || 0, e: n.e })), lands, foot: foot.map(F) });
  g.sites = [s]; g.gatesAt = C.gates.map((q) => { let b = 0, bd = 1e9; s.nodes.forEach((n, i) => { const d = Math.hypot(n.u - q.u, n.v - q.v); if (d < bd) { bd = d; b = i; } }); const l = Math.hypot(q.du, q.dv); return { n: b, u: s.nodes[b].u, v: s.nodes[b].v, du: q.du / l, dv: q.dv / l, name: q.w }; }); g.skies = C.skies; g.feet = C.feet.map((f) => { let b = 0, bd = 1e9; s.nodes.forEach((n, i) => { const d = Math.hypot(n.u - f.u, n.v - f.v); if (d < bd) { bd = d; b = i; } }); return { sky: f.sky, side: f.side, dir: f.dir, st: f.st, foot: f.foot, u: f.u, v: f.v, n: b, off: bd }; });
  return g;
}
