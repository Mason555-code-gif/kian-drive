// The quarters of Kian that are not a plain grid, and the recipes that draw their streets. Plan time only.
// Positions count avenues from the centre of the map: [first column, first row, last column, last row] in avenue blocks.
import { clamp, lerp, rng, hash2, TAU } from '../math.js';
import { network, entries, voronoi, oval, smoothLine, ribbon, disc, grow, union, minus, both, flat, area, centroid, along, lengths, lineDist } from './network.js';
import { Site, inPoly } from './site.js';

export const QUARTERS = [
  { at: [-3, -1, -1, 1], kind: 'star', name: 'Étoile', n: 12, r: 60, rings: [0.45, 0.74], mix: 'hauss', land: 'arch', main: 1 },
  { at: [0, -3, 3, -1], kind: 'park', name: 'Kingsmere Park' },
  { at: [-2, 1, 1, 3], kind: 'voro', name: 'Old Town', d: 104, jit: 0.3, cls: 10, mix: 'old', square: 74, land: 'cathedral', sw: 3 },
  { at: [-3, 1, -2, 3], kind: 'tower', name: 'Tower Field' },
  { at: [1, -1, 3, 1], kind: 'diag', name: 'Broad Street', lines: [[0, 1, 1, 0]], tall: 1 },
  { at: [1, 1, 3, 3], kind: 'rings', name: 'Arts Quarter', rings: [0.2, 0.5, 0.78], n: [6, 8], land: 'pyramid', mix: 'mid' },
  { at: [-2, -3, 0, -1], kind: 'waves', name: 'Terraces', amp: 34, mix: 'hauss' },
  { at: [-5, -1, -3, 1], kind: 'voro', name: 'Honeycomb', d: 138, jit: 0.05, mix: 'mid', cls: 1 },
  { at: [3, -1, 5, 1], kind: 'star', name: 'Union Circle', n: 8, r: 44, rings: [0.5], land: 'column', mix: 'mid' },
  { at: [-5, -3, -2, -1], kind: 'estate', name: 'Parkside', mix: 'estate' },
  { at: [-5, 1, -3, 3], kind: 'waves', name: 'Westgate Terraces', amp: 40, turn: 1, mix: 'zone' },
  { at: [3, 1, 5, 3], kind: 'diag', name: 'Crossways', lines: [[0, 0, 1, 1], [0, 1, 1, 0]], land: 'obelisk' },
  { at: [-2, 3, 1, 5], kind: 'rings', name: 'Southbank Rings', rings: [0.17, 0.4, 0.62, 0.82], n: [6, 10, 12], mix: 'low', land: 'pond' },
  { at: [1, 3, 3, 5], kind: 'voro', name: 'Weavers', d: 112, jit: 0.34, mix: 'low', cls: 8, sw: 3.4 },
  { at: [-4, 3, -2, 5], kind: 'rings', name: 'Garden District', rings: [0.16, 0.34, 0.52, 0.7, 0.86], n: [6, 8, 10, 12], mix: 'houses', land: 'pond', cls: 8, sw: 3 },
  { at: [-1, -5, 1, -3], kind: 'star', name: 'Northgate Circus', n: 8, r: 40, rings: [0.42, 0.72], land: 'fountain2', mix: 'mid' },
  { at: [1, -5, 3, -3], kind: 'waves', name: 'Halden Crescents', amp: 38, turn: 1, mix: 'low' },
  { at: [-4, -5, -1, -3], kind: 'park2', name: 'Pine Hill Common' },
  { at: [5, -3, 7, -1], kind: 'rings', name: 'Riverside Rings', rings: [0.2, 0.42, 0.64, 0.84], n: [6, 8, 10], mix: 'houses', land: 'pond', cls: 8, sw: 3 },
  { at: [5, -1, 7, 1], kind: 'waves', name: 'Riverside', amp: 42, mix: 'low' },
  { at: [-7, -1, -5, 1], kind: 'rings', name: 'Westbrook', rings: [0.18, 0.38, 0.58, 0.8], n: [6, 8, 10], mix: 'houses', land: 'pond', cls: 8, sw: 3 },
  { at: [-7, -3, -5, -1], kind: 'waves', name: 'Westbrook Hills', amp: 46, mix: 'houses', cls: 8, sw: 3 },
  { at: [-7, 1, -5, 3], kind: 'voro', name: 'West End', d: 126, jit: 0.3, mix: 'houses', cls: 8, sw: 3 },
  { at: [-3, -6, 0, -5], kind: 'voro', name: 'North Village', d: 118, jit: 0.32, mix: 'houses', cls: 8, sw: 3 },
  { at: [0, -6, 3, -5], kind: 'waves', name: 'North Shore Terraces', amp: 30, mix: 'low' },
];
const mid = (a, b) => (a + b) / 2;
// ---------------------------------------------------------------- recipes: each returns streets plus anything special
const RECIPE = {
  star(g, R, o, r) {
    const cu = mid(R.U0, R.U1), near = g.V.filter((v) => Math.abs(v - mid(R.V0, R.V1)) < 70).sort((a, b) => Math.abs(a - mid(R.V0, R.V1)) - Math.abs(b - mid(R.V0, R.V1)))[0], cv = near ?? mid(R.V0, R.V1), hu = R.U1 - cu, hv = Math.min(R.V1 - cv, cv - R.V0), ways = [{ p: oval(cu, cv, o.r, o.r, 2, true), closed: 1, cls: 9, one: 1, main: 2 }];
    entries(g, R, cu, cv, o.n, 0, 0.24).forEach((e, k) => { const c = Math.cos(e[2]), s = Math.sin(e[2]), P = []; for (let q = 0; q <= 8; q++) P.push(lerp(cu + c * o.r, e[0], q / 8), lerp(cv + s * o.r, e[1], q / 8)); ways.push({ p: P, cls: k % 2 && !o.main ? 1 : k % 3 ? 1 : 2, name: null }); });
    for (const f of o.rings) ways.push({ p: oval(cu, cv, Math.max(o.r + 62, hu * f), Math.max(o.r + 62, hv * f), lerp(2, 3.6, f)), closed: 1, cls: 1 }); return { ways, cu, cv, isle: [cu, cv], lands: [{ t: o.land, u: cu, v: cv, rot: o.land === 'arch' ? Math.PI / 2 : 0 }] };
  },
  rings(g, R, o, r) {
    const cu = mid(R.U0, R.U1), cv = mid(R.V0, R.V1), hu = R.U1 - cu, hv = R.V1 - cv, cls = o.cls || 1, ways = [], pt = (f, t) => { const n = lerp(2, 5, f), c = Math.cos(t), s = Math.sin(t); return f >= 1 ? null : [cu + Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * hu * f, cv + Math.sign(s) * Math.pow(Math.abs(s), 2 / n) * hv * f]; };
    for (const f of o.rings) ways.push({ p: oval(cu, cv, hu * f, hv * f, lerp(2, 5, f)), closed: 1, cls });
    for (let m = 0; m < o.rings.length - 1; m++) { const n = o.n[m]; for (let k = 0; k < n; k++) { const t = ((k + (m % 2 ? 0.5 : 0) + 0.18) / n) * TAU, a = pt(o.rings[m], t), b = pt(o.rings[m + 1], t); ways.push({ p: smoothLine([a, [mid(a[0], b[0]) + (r() - 0.5) * 14, mid(a[1], b[1]) + (r() - 0.5) * 14], b]), cls }); } }
    const L = o.rings[o.rings.length - 1]; for (const e of entries(g, R, cu, cv, o.gates || 12, 0.13, 0.26)) { const n = lerp(2, 5, L), dx = (e[0] - cu) / hu, dy = (e[1] - cv) / hv, k = L / Math.pow(Math.pow(Math.abs(dx), n) + Math.pow(Math.abs(dy), n), 1 / n); ways.push({ p: [cu + (e[0] - cu) * k, cv + (e[1] - cv) * k, mid(cu + (e[0] - cu) * k, e[0]), mid(cv + (e[1] - cv) * k, e[1]), e[0], e[1]], cls: cls === 8 ? 8 : 1 }); }
    return { ways, isle: [cu, cv], lands: [{ t: o.land, u: cu, v: cv, r: Math.min(hu, hv) * o.rings[0] }] };
  },
  waves(g, R, o, r) {
    const T = !!o.turn, A = T ? g.U : g.V, a0 = T ? R.i0 : R.j0, a1 = T ? R.i1 : R.j1, X0 = T ? R.V0 : R.U0, X1 = T ? R.V1 : R.U1, put = (x, y) => (T ? [y, x] : [x, y]), L = X1 - X0, cls = o.cls || 1, ways = [], n = Math.max(2, Math.round(L / 430)), w = (x) => { const t = (x - X0) / L; return o.amp * Math.sin(t * Math.PI * n) * Math.min(1, t * 7, (1 - t) * 7); }, Y = [];
    for (let k = a0 + 1; k <= a1; k++) Y.push(A[k]); if (T && o.mix !== 'zone') for (let k = Y.length - 1; k > 0; k--) if (Y[k] - Y[k - 1] < 1) Y.splice(k, 1);
    for (const y of Y) { const P = []; for (let k = 0; k <= Math.ceil(L / 9); k++) { const x = lerp(X0, X1, k / Math.ceil(L / 9)); P.push(...put(x, y + w(x))); } ways.push({ p: P, cls }); }
    const rows = [T ? R.U0 : R.V0, ...Y, T ? R.U1 : R.V1], B = T ? g.V : g.U, b0 = T ? R.j0 : R.i0, b1 = T ? R.j1 : R.i1, lines = []; for (let k = b0 + 1; k <= b1; k++) lines.push(B[k]);
    for (let q = 0; q < rows.length - 1; q++) { const edge = q === 0 || q === rows.length - 2; lines.forEach((x, k) => { if ((k + q) % 2 && lines.length > 2) return; const s = edge ? 0 : (r() - 0.5) * 40, y0 = rows[q] + (q ? w(x + s) : 0), y1 = rows[q + 1] + (q < rows.length - 2 ? w(x + s) : 0); ways.push({ p: [...put(x + s, y0), ...put(x + s, mid(y0, y1)), ...put(x + s, y1)], cls }); }); } return { ways };
  },
  voro(g, R, o, r) {
    const P = [], d = o.d, w = R.U1 - R.U0, h = R.V1 - R.V0, nu = Math.max(3, Math.round(w / d)), nv = Math.max(3, Math.round(h / (d * 0.87))), cu = mid(R.U0, R.U1), cv = mid(R.V0, R.V1), K = o.square;
    if (K) { P.push([cu, cv]); for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU + 0.3; P.push([cu + Math.cos(a) * K * 2.02, cv + Math.sin(a) * K * 1.9]); } }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu + (j & 1); i++) { const u = R.U0 + ((i + (j & 1 ? 0 : 0.5) + (r() - 0.5) * o.jit * 2) / nu) * w, v = R.V0 + ((j + 0.5 + (r() - 0.5) * o.jit * 2) / nv) * h; if (K && Math.hypot(u - cu, (v - cv) * 1.06) < K * 2.02 + d * 0.62) continue; if (u < R.U0 - 10 || u > R.U1 + 10) continue; P.push([u, v]); }
    const ways = voronoi(P, R.U0, R.V0, R.U1, R.V1).filter((e) => Math.hypot(e[2] - e[0], e[3] - e[1]) > 9).map((e) => { const l = Math.hypot(e[2] - e[0], e[3] - e[1]), k = o.jit > 0.1 ? (r() - 0.5) * 0.22 * l : 0, m = [mid(e[0], e[2]) - ((e[3] - e[1]) / l) * k, mid(e[1], e[3]) + ((e[2] - e[0]) / l) * k]; return { p: smoothLine([[e[0], e[1]], m, [e[2], e[3]]]), cls: o.cls }; });
    return { ways, snap: 20, isle: K ? [cu, cv] : null, lands: o.land ? [{ t: o.land, u: cu, v: cv }] : [] };
  },
  diag(g, R, o) {
    const ways = []; for (let i = R.i0 + 1; i <= R.i1; i++) ways.push({ p: [g.U[i], R.V0, g.U[i], mid(R.V0, R.V1), g.U[i], R.V1], cls: g.uw[i] === 11 ? 2 : 1 }); for (let j = R.j0 + 1; j <= R.j1; j++) ways.push({ p: [R.U0, g.V[j], mid(R.U0, R.U1), g.V[j], R.U1, g.V[j]], cls: g.vw[j] === 11 ? 2 : 1 });
    for (const [a, b, c, d] of o.lines) { const P = []; for (let k = 0; k <= 60; k++) P.push(lerp(lerp(R.U0, R.U1, a), lerp(R.U0, R.U1, c), k / 60), lerp(lerp(R.V0, R.V1, b), lerp(R.V0, R.V1, d), k / 60)); ways.push({ p: P, cls: 2, main: 1 }); }
    const c = o.land ? [mid(R.U0, R.U1), mid(R.V0, R.V1)] : null; if (c) { for (const w of ways) w.p = w.p.slice(); return { ways: [{ p: oval(c[0], c[1], 40, 40, 2, true), closed: 1, cls: 9, one: 1, main: 2 }, ...ways.flatMap((w) => without(w, c, 40))], snap: 24, isle: c, lands: [{ t: o.land, u: c[0], v: c[1] }] }; } return { ways, snap: 24 };
  },
  estate(g, R, o, r) {
    const cu = mid(R.U0, R.U1), cv = mid(R.V0, R.V1), hu = R.U1 - cu, hv = R.V1 - cv, ways = [{ p: wob(oval(cu, cv, hu * 0.62, hv * 0.6, 3.4), 16, r), closed: 1, cls: 1 }, { p: smoothLine([[cu - hu * 0.62, cv + 20], [cu - hu * 0.3, cv - 50], [cu + hu * 0.05, cv + 30], [cu + hu * 0.35, cv - 24], [cu + hu * 0.62, cv + 10]]), cls: 8, reach: 2 }];
    for (const e of entries(g, R, cu, cv, 8, 0.4, 0.4)) { const n = 3.4, dx = (e[0] - cu) / (hu * 0.62), dy = (e[1] - cv) / (hv * 0.6), k = 1 / Math.pow(Math.pow(Math.abs(dx), n) + Math.pow(Math.abs(dy), n), 1 / n); const a = [cu + (e[0] - cu) * k * 0.97, cv + (e[1] - cv) * k * 0.97]; ways.push({ p: smoothLine([a, [mid(a[0], e[0]), mid(a[1], e[1])], e]), cls: 1, reach: 1 }); }
    for (const [a, s] of [[-0.42, -1], [0, -1], [0.4, -1], [-0.2, 1], [0.2, 1], [0.48, 1]]) { const u = cu + a * hu, v = cv + s * hv * 0.6; ways.push({ p: smoothLine([[u, v], [u + 14 * s, v - s * 50], [u - 6, v - s * hv * 0.27]]), cls: 8, bulb: 12 }); } return { ways, reach: 26 };
  },
  // Large landscaped park: carriage drives, a long lake, footpaths, groves and open lawns
  park(g, R, o, r) {
    const U = (a) => lerp(R.U0, R.U1, a), V = (b) => lerp(R.V0, R.V1, b), at = (A) => A.map(([a, b]) => [U(a), V(b)]), gu = (a) => { const x = U(a); return g.U.reduce((p, q) => (Math.abs(q - x) < Math.abs(p - x) ? q : p)); }, gv = (b) => { const x = V(b); return g.V.reduce((p, q) => (Math.abs(q - x) < Math.abs(p - x) ? q : p)); };
    const S1 = gu(0.32), N1 = gu(0.42), S2 = gu(0.78), N2 = gu(0.72), W1 = gv(0.52), E1 = gv(0.36);
    const ways = [{ p: smoothLine([[R.U0, W1], [U(0.1), V(0.55)], [U(0.22), V(0.68)], [U(0.4), V(0.73)], [U(0.56), V(0.62)], [U(0.7), V(0.5)], [U(0.86), V(0.4)], [R.U1, E1]]), cls: 11 }, { p: smoothLine([[N1, R.V0], [U(0.41), V(0.12)], [U(0.35), V(0.28)], [U(0.3), V(0.45)], [U(0.27), V(0.58)], [U(0.28), V(0.8)], [S1, R.V1]]), cls: 11 }, { p: smoothLine([[N2, R.V0], [U(0.73), V(0.14)], [U(0.79), V(0.3)], [U(0.77), V(0.5)], [U(0.74), V(0.7)], [U(0.79), V(0.88)], [S2, R.V1]]), cls: 11 }, { p: smoothLine([[U(0.36), V(0.24)], [U(0.5), V(0.19)], [U(0.64), V(0.2)], [U(0.775), V(0.24)]]), cls: 11 }];
    const spine = smoothLine(at([[0.4, 0.5], [0.46, 0.42], [0.54, 0.42], [0.6, 0.35], [0.68, 0.32], [0.72, 0.34]]), 14), S = lengths(spine), L = S[S.length - 1], blobs = []; for (let s = 0; s <= L; s += 12) { const [u, v] = along(spine, S, s), t = s / L; blobs.push(disc(u, v, 18 + 26 * Math.sin(Math.PI * clamp(t * 0.9 + 0.08, 0, 1)) + 8 * Math.sin(t * 17), 26)); } const pond = [disc(U(0.13), V(0.84), 40, 40), disc(U(0.165), V(0.865), 30, 30)];
    const foot = [smoothLine(at([[0, 0], [0.08, 0.14], [0.2, 0.2], [0.36, 0.24]]), 8), smoothLine(at([[0, 1], [0.07, 0.87], [0.08, 0.7], [0.1, 0.55]]), 8), smoothLine(at([[1, 1], [0.9, 0.84], [0.84, 0.66], [0.86, 0.4]]), 8), smoothLine(at([[1, 0], [0.92, 0.12], [0.86, 0.22], [0.79, 0.3]]), 8), smoothLine(at([[0.28, 0.6], [0.36, 0.56], [0.41, 0.62], [0.52, 0.55], [0.63, 0.5], [0.67, 0.42], [0.75, 0.44]]), 8), smoothLine(at([[0.33, 0.36], [0.4, 0.33], [0.5, 0.31], [0.58, 0.26], [0.7, 0.24]]), 8), smoothLine(at([[0.5, 1], [0.5, 0.86], [0.47, 0.72], [0.5, 0.55]]), 8), smoothLine(at([[0.28, 0.8], [0.4, 0.86], [0.5, 0.86], [0.62, 0.84], [0.74, 0.72]]), 8), smoothLine(at([[0.13, 0.55], [0.18, 0.4], [0.28, 0.38], [0.32, 0.4]]), 8), smoothLine(at([[0.55, 0], [0.56, 0.1], [0.57, 0.2]]), 8), smoothLine(at([[0.08, 0.7], [0.2, 0.76], [0.28, 0.75]]), 8), smoothLine(at([[0.83, 0.7], [0.94, 0.62], [1, 0.62]]), 8)];
    return { ways, foot, water: [blobs, pond], all: 'park', lands: [{ t: 'palace', u: U(0.56), v: V(0.1), rot: 0, clear: 60 }, { t: 'clock', u: U(0.045), v: V(0.955), clear: 16 }, { t: 'bandstand', u: U(0.6), v: V(0.72), clear: 22 }, { t: 'glasshouse', u: U(0.17), v: V(0.3), rot: 0.3, clear: 46 }, { t: 'obelisk', u: U(0.9), v: V(0.55), clear: 14 }, { t: 'dome', u: U(0.88), v: V(0.86), rot: -0.6, clear: 40 }] };
  },
  park2(g, R, o, r) {
    const U = (a) => lerp(R.U0, R.U1, a), V = (b) => lerp(R.V0, R.V1, b), at = (A) => A.map(([a, b]) => [U(a), V(b)]), snapU = (a) => g.U.reduce((p, q) => (Math.abs(q - U(a)) < Math.abs(p - U(a)) ? q : p)), snapV = (a) => g.V.reduce((p, q) => (Math.abs(q - V(a)) < Math.abs(p - V(a)) ? q : p));
    const ways = [{ p: smoothLine([[R.U0, snapV(0.3)], [U(0.16), V(0.34)], [U(0.3), V(0.55)], [U(0.5), V(0.62)], [U(0.7), V(0.5)], [U(0.86), V(0.62)], [R.U1, snapV(0.68)]]), cls: 11 }, { p: smoothLine([[snapU(0.5), R.V0], [U(0.48), V(0.2)], [U(0.56), V(0.4)], [U(0.5), V(0.62)], [U(0.44), V(0.82)], [snapU(0.42), R.V1]]), cls: 11 }], lake = []; for (let k = 0; k <= 10; k++) lake.push(disc(U(0.2 + 0.018 * k), V(0.76 + 0.05 * Math.sin(k * 0.8)), 30 + 16 * Math.sin((k / 10) * Math.PI), 26));
    const foot = [smoothLine(at([[0, 0], [0.14, 0.12], [0.3, 0.16], [0.49, 0.24]]), 8), smoothLine(at([[1, 0], [0.86, 0.14], [0.74, 0.3], [0.7, 0.5]]), 8), smoothLine(at([[0, 1], [0.12, 0.88], [0.15, 0.6], [0.24, 0.46]]), 8), smoothLine(at([[1, 1], [0.86, 0.9], [0.66, 0.84], [0.46, 0.78]]), 8), smoothLine(at([[0.56, 0.4], [0.66, 0.34], [0.76, 0.3], [0.9, 0.36], [1, 0.36]]), 8)];
    return { ways, foot, water: [lake], all: 'park', lands: [{ t: 'windmill', u: U(0.78), v: V(0.2), rot: 0.7, clear: 24 }, { t: 'bandstand', u: U(0.66), v: V(0.72), clear: 20 }] };
  },
  // Formal lawns either side of a lattice tower that cars can drive under
  tower(g, R) {
    const cu = mid(R.U0, R.U1), cv = g.V.reduce((p, q) => (Math.abs(q - lerp(R.V0, R.V1, 0.36)) < Math.abs(p - lerp(R.V0, R.V1, 0.36)) ? q : p)), rr = 100, ways = [{ p: oval(cu, cv, rr, rr, 2, true), closed: 1, cls: 9, one: 1, main: 2 }, { p: [R.U0, cv, cu - rr, cv], cls: 1 }, { p: [cu + rr, cv, R.U1, cv], cls: 1 }], mu = g.U.filter((u) => u > R.U0 + 20 && u < R.U1 - 20).sort((a, b) => Math.abs(a - cu) - Math.abs(b - cu))[0];
    ways.push({ p: smoothLine([[mu, R.V0], [lerp(mu, cu, 0.6), lerp(R.V0, cv - rr, 0.6)], [cu, cv - rr]]), cls: 1 }); const z = R.V1 - cv, V = (t) => cv + rr + (R.V1 - cv - rr) * t, y2 = g.V.reduce((p, q) => (Math.abs(q - V(0.55)) < Math.abs(p - V(0.55)) ? q : p)); ways.push({ p: [R.U0, y2, cu, y2, R.U1, y2], cls: 11 }); void z;
    const foot = []; for (const e of [-1, 1]) for (const d of [30, 118]) foot.push([cu + e * d, cv + rr * 0.6, cu + e * d, mid(cv, R.V1), cu + e * d, R.V1]); for (const t of [0.25, 0.8]) foot.push([R.U0, V(t), cu, V(t), R.U1, V(t)]); foot.push([R.U0, R.V0, cu, cv], [R.U1, R.V0, cu, cv]);
    return { ways, foot, all: 'park', isle: [cu, cv], isleType: 'plaza', formal: [cu, 30, 118], lands: [{ t: 'lattice', u: cu, v: cv, clear: 90 }, { t: 'fountain', u: cu, v: V(0.25), clear: 12 }, { t: 'fountain', u: cu, v: V(0.8), clear: 12 }] };
  },
};
// Cut the part of a street that would run through a circle
function without(w, c, rr) { const P = w.p, S = lengths(P), L = S[S.length - 1], out = []; let cur = []; const n = Math.ceil(L / 6); for (let k = 0; k <= n; k++) { const [u, v] = along(P, S, (L * k) / n), d = Math.hypot(u - c[0], v - c[1]); if (d >= rr) { if (!cur.length && k) { const q = Math.atan2(v - c[1], u - c[0]); cur.push(c[0] + Math.cos(q) * rr, c[1] + Math.sin(q) * rr); } cur.push(u, v); } else if (cur.length) { const q = Math.atan2(cur[cur.length - 1] - c[1], cur[cur.length - 2] - c[0]); cur.push(c[0] + Math.cos(q) * rr, c[1] + Math.sin(q) * rr); out.push(cur); cur = []; } } if (cur.length > 3) out.push(cur); return out.filter((p) => lengths(p).pop() > 12).map((p) => ({ ...w, p })); }
const wob = (P, a, r) => { const f = r() * 6, o = []; let cu = 0, cv = 0; const n = P.length / 2; for (let i = 0; i < n; i++) { cu += P[i * 2] / n; cv += P[i * 2 + 1] / n; } for (let i = 0; i < n; i++) { const t = (i / n) * TAU, k = 1 + (a / 300) * Math.sin(t * 5 + f); o.push(cu + (P[i * 2] - cu) * k, cv + (P[i * 2 + 1] - cv) * k); } return o; };
const F = (P) => Float32Array.from(P), box = (P) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < P.length; i += 2) { a = Math.min(a, P[i]); c = Math.max(c, P[i]); b = Math.min(b, P[i + 1]); d = Math.max(d, P[i + 1]); } return [a, b, c, d]; };

export function makeSite(g, l, q, zone) {
  const R = { i0: l.i0, i1: l.i1, j0: l.j0, j1: l.j1, U0: g.U[l.i0], U1: g.U[l.i1 + 1], V0: g.V[l.j0], V1: g.V[l.j1 + 1], u0: l.u0, u1: l.u1, v0: l.v0, v1: l.v1 }, r = rng(l.seed + 17), X = RECIPE[q.kind](g, R, q, r), sw = q.sw || 4.5;
  // ends that stop just short of a wobbly road reach for it
  if (X.reach) for (const w of X.ways) if (w.reach || w.bulb) for (const e of w.reach === 2 ? [0, w.p.length - 2] : [0]) { let b = null, bd = X.reach; for (const y of X.ways) if (y !== w && y.closed) for (let i = 0; i < y.p.length; i += 2) { const d = Math.hypot(y.p[i] - w.p[e], y.p[i + 1] - w.p[e + 1]); if (d < bd) { bd = d; b = [y.p[i], y.p[i + 1]]; } } if (b) { w.p[e] = b[0]; w.p[e + 1] = b[1]; } }
  const N = network(g, R, X.ways, { snap: X.snap, rc: q.rc ?? (sw < 4 ? 4 : 6) }), water = [], paths = []; let k = 0;
  const roadsNear = (d) => N.roads.flatMap((e) => ribbon(e.p, e.hw + d));
  for (const W of X.water || []) for (const p of grow(grow(flat(minus(flat(union(W)), roadsNear(9))), -4, 1), 4, 1)) { if (area(p) < 260) continue; let y = 1e9; for (let i = 0; i < p.length; i += 2) y = Math.min(y, g.h(p[i], p[i + 1])); water.push({ p: F(p), y: y - 0.3 }); }
  const blocks = N.blocks.map((b) => {
    let w = grow([b.o], -sw, 2).filter((p) => area(p) > 25); const isle = X.isle && inPoly(b.o, X.isle[0], X.isle[1]), h = hash2(l.seed, k++, 7), rad = g.rad(b.c[0], b.c[1]); let type = isle ? X.isleType || (q.land === 'pond' ? 'green' : 'plaza') : X.all || zone(b.c[0], b.c[1], h, rad), mix = q.mix || 'zone'; if (type === 'beach' || type === 'industrial') type = 'lowrise';
    if (!isle && !X.all) { if (b.a < 1500) type = b.a < 520 || !w.length ? 'plaza' : 'green'; else if (mix === 'houses') type = h < 0.05 ? 'park1' : 'houses'; else if (mix === 'estate') type = h < 0.12 ? 'park1' : 'estate'; else if (mix === 'old') type = h < 0.05 ? 'plaza' : 'old'; else if (mix === 'hauss') type = h < 0.04 ? 'park1' : 'hauss'; else if (mix === 'low') type = h < 0.06 ? 'park1' : h < 0.42 ? 'midtown' : 'lowrise'; else if (mix === 'mid') type = h < 0.05 ? 'park1' : h < 0.2 ? 'hauss' : 'midtown'; else if (type === 'houses' || type === 'lowrise') type = 'midtown'; }
    if (isle && w.length && X.isleType !== 'plaza' && q.land !== 'pond') w = grow([b.o], -3, 1); return { type, isle: isle ? 1 : 0, tall: q.tall ? 1 : 0, o: F(b.o), w: w.map(F), a: b.a, c: b.c, bb: box(b.o), seed: (h * 1e6) | 0 };
  });
  if (X.foot) { const inner = blocks.flatMap((b) => (b.type === 'park' ? b.w : [])).map((p) => [...p]); if (inner.length) for (const p of flat(minus(flat(both(flat(union(X.foot.flatMap((f) => ribbon(f, 1.7)))), inner)), [...water.flatMap((w) => grow([[...w.p]], 3)), ...(X.lands || []).filter((a) => a.clear && a.t !== 'fountain').map((a) => disc(a.u, a.v, a.clear * 0.6))]))) paths.push(F(p)); }
  return new Site({ name: q.name, kind: q.kind, sw, cobble: q.cls === 10 ? 1 : 0, res: q.mix === 'houses' || q.mix === 'estate' ? 1 : 0, u0: l.u0, u1: l.u1, v0: l.v0, v1: l.v1, blocks, water, paths, roads: N.roads.map((e) => ({ ...e, p: F(e.p) })), nodes: N.nodes.map((n) => ({ u: n.u, v: n.v, per: n.per || 0, e: n.e })), lands: X.lands || [], foot: (X.foot || []).map(F), formal: X.formal || null });
}
export { lineDist, centroid };
