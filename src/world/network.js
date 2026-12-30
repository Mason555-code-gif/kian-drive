// Free-form street networks: turns a set of curved streets into junctions, road edges and rounded blocks.
// Everything here is in street coordinates (u,v) of a grid, so it bends with the rest of the city. Plan time only.
import C from '../../lib/clipper.min.js';
import { clamp, lerp, rng, TAU } from '../math.js';
import { CLS } from './classes.js';

// ---- polygons as flat arrays [u0,v0,u1,v1,...]
const K = 1000, NZ = 1;
const inn = (P) => { const o = []; for (let i = 0; i < P.length; i += 2) o.push({ X: Math.round(P[i] * K), Y: Math.round(P[i + 1] * K) }); return o; };
const out = (P) => { const o = []; for (const q of P) o.push(q.X / K, q.Y / K); return o; };
const run = (op, A, B) => { const c = new C.Clipper(), t = new C.PolyTree(); c.AddPaths(A.map(inn), 0, true); if (B && B.length) c.AddPaths(B.map(inn), 1, true); c.Execute(op, t, NZ, NZ); return C.JS.PolyTreeToExPolygons(t).map((e) => ({ o: out(e.outer), h: e.holes.map(out) })); };
export const flat = (E) => { const o = []; for (const e of E) { o.push(e.o, ...e.h); } return o; };
export const union = (A) => run(1, A), minus = (A, B) => run(2, A, B), both = (A, B) => run(0, A, B);
export const grow = (A, d, join = 1, lim = 2) => { const c = new C.ClipperOffset(lim, 50), s = new C.Paths(); c.AddPaths(A.map(inn), [0, 1, 2][join], 4); c.Execute(s, d * K); return s.map(out); }; // join 0 square, 1 round, 2 miter
export const ribbon = (P, hw, closed = false, butt = false) => { const c = new C.ClipperOffset(2, 50), s = new C.Paths(); c.AddPath(inn(P), 1, closed ? 3 : butt ? 2 : 1); c.Execute(s, hw * K); return s.map(out); };
export const disc = (u, v, r, n = 0) => { const o = []; n = n || Math.max(12, Math.ceil(r * 0.9)); for (let i = 0; i < n; i++) o.push(u + Math.cos((i / n) * TAU) * r, v + Math.sin((i / n) * TAU) * r); return o; };
export const area = (P) => { let a = 0; for (let i = 0, n = P.length; i < n; i += 2) { const j = (i + 2) % n; a += P[i] * P[j + 1] - P[j] * P[i + 1]; } return a / 2; };
export const inside = (P, u, v) => { let c = false; for (let i = 0, n = P.length, j = n - 2; i < n; j = i, i += 2) if (P[i + 1] > v !== P[j + 1] > v && u < ((P[j] - P[i]) * (v - P[i + 1])) / (P[j + 1] - P[i + 1]) + P[i]) c = !c; return c; };
export const centroid = (P) => { let a = 0, x = 0, y = 0; for (let i = 0, n = P.length; i < n; i += 2) { const j = (i + 2) % n, k = P[i] * P[j + 1] - P[j] * P[i + 1]; a += k; x += (P[i] + P[j]) * k; y += (P[i + 1] + P[j + 1]) * k; } return a ? [x / (3 * a), y / (3 * a)] : [P[0], P[1]]; };
const segDist = (u, v, a, b, c, d) => { const x = c - a, y = d - b, l = x * x + y * y, t = l ? clamp(((u - a) * x + (v - b) * y) / l, 0, 1) : 0; return Math.hypot(u - a - x * t, v - b - y * t); };
export const lineDist = (P, u, v) => { let m = 1e9; for (let i = 0; i < P.length - 2; i += 2) m = Math.min(m, segDist(u, v, P[i], P[i + 1], P[i + 2], P[i + 3])); return m; };
export const lengths = (P) => { const s = [0]; for (let i = 2; i < P.length; i += 2) s.push(s[s.length - 1] + Math.hypot(P[i] - P[i - 2], P[i + 1] - P[i - 1])); return s; };
// Point and direction at distance s along a polyline
export const along = (P, S, s) => { let k = 0; const n = S.length - 1; while (k < n - 1 && S[k + 1] < s) k++; const l = S[k + 1] - S[k] || 1, t = clamp((s - S[k]) / l, 0, 1), a = k * 2, dx = (P[a + 2] - P[a]) / l, dy = (P[a + 3] - P[a + 1]) / l; return [lerp(P[a], P[a + 2], t), lerp(P[a + 1], P[a + 3], t), dx, dy]; };
export const oval = (cu, cv, a, b, n = 2, rev = false) => { const o = [], m = Math.max(28, Math.ceil((a + b) / 9)); for (let i = 0; i < m; i++) { const t = ((rev ? -i : i) / m) * TAU, c = Math.cos(t), s = Math.sin(t); o.push(cu + Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * a, cv + Math.sign(s) * Math.pow(Math.abs(s), 2 / n) * b); } return o; };
export const smoothLine = (A, step = 9) => { const n = A.length, o = [], at = (i) => A[clamp(i, 0, n - 1)]; for (let i = 0; i < n - 1; i++) { const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2), m = Math.max(1, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step)); for (let k = 0; k < m; k++) { const t = k / m, f = (a, b, c, d) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); o.push(f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])); } } o.push(A[n - 1][0], A[n - 1][1]); return o; };

// ---- streets -> junctions, edges and blocks. R: {U0,U1,V0,V1 (perimeter centre lines), u0,u1,v0,v1 (kerb lines), i0,i1,j0,j1}
export function network(g, R, ways, opt = {}) {
  const snap = opt.snap || 13, W = [];
  // keep what lies inside the perimeter
  for (const w of ways) {
    const P = w.p.slice(); if (w.closed) P.push(P[0], P[1]); let cur = [], a = null; const ok = (u, v) => u >= R.U0 - 0.01 && u <= R.U1 + 0.01 && v >= R.V0 - 0.01 && v <= R.V1 + 0.01;
    const cut = (u0, v0, u1, v1) => { let t = 1; if (u1 < R.U0) t = Math.min(t, (R.U0 - u0) / (u1 - u0)); if (u1 > R.U1) t = Math.min(t, (R.U1 - u0) / (u1 - u0)); if (v1 < R.V0) t = Math.min(t, (R.V0 - v0) / (v1 - v0)); if (v1 > R.V1) t = Math.min(t, (R.V1 - v0) / (v1 - v0)); return [lerp(u0, u1, t), lerp(v0, v1, t)]; };
    let split = false; const flush = () => { if (cur.length > 3) W.push({ ...w, closed: w.closed && !split, p: cur }); cur = []; };
    for (let i = 0; i < P.length; i += 2) { const u = P[i], v = P[i + 1], k = ok(u, v); if (a) { if (k && !a[2]) { split = true; cur = cut(u, v, a[0], a[1]); } else if (!k && a[2]) { split = true; cur.push(...cut(a[0], a[1], u, v)); flush(); } } if (k) cur.push(u, v); a = [u, v, k]; } flush();
  }
  const onPer = opt.base ? (u, v) => (opt.gates.some((q) => Math.hypot(q.u - u, q.v - v) < 3) ? 5 : 0) : (u, v) => (Math.abs(v - R.V0) < 0.6 ? 1 : Math.abs(v - R.V1) < 0.6 ? 2 : Math.abs(u - R.U0) < 0.6 ? 3 : Math.abs(u - R.U1) < 0.6 ? 4 : 0);
  const cuts = W.map(() => []), S = W.map((w) => lengths(w.p)), bb = W.map((w) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < w.p.length; i += 2) { a = Math.min(a, w.p[i]); c = Math.max(c, w.p[i]); b = Math.min(b, w.p[i + 1]); d = Math.max(d, w.p[i + 1]); } return [a, b, c, d]; });
  const hit = (w, s, u, v, end) => cuts[w].push({ w, s, u, v, end });
  W.forEach((w, a) => { if (w.closed) return; const n = w.p.length, L = S[a][S[a].length - 1]; for (const e of [0, 1]) { const u = w.p[e ? n - 2 : 0], v = w.p[e ? n - 1 : 1]; hit(a, e ? L : 0, u, v, 1); if (onPer(u, v)) continue; let bd = 9, b = null; W.forEach((x, k) => { if (k === a) return; for (let i = 0; i < x.p.length - 2; i += 2) { const [p, q, r, t] = [x.p[i], x.p[i + 1], x.p[i + 2], x.p[i + 3]], dx = r - p, dy = t - q, l2 = dx * dx + dy * dy || 1, f = clamp(((u - p) * dx + (v - q) * dy) / l2, 0, 1), d = Math.hypot(u - p - dx * f, v - q - dy * f); if (d < bd) { bd = d; b = [k, S[k][i / 2] + Math.sqrt(l2) * f, p + dx * f, q + dy * f]; } } }); if (b) hit(b[0], b[1], b[2], b[3]); } });
  for (let a = 0; a < W.length; a++) for (let b = a + 1; b < W.length; b++) {
    if (bb[a][0] > bb[b][2] || bb[b][0] > bb[a][2] || bb[a][1] > bb[b][3] || bb[b][1] > bb[a][3]) continue; const P = W[a].p, Q = W[b].p;
    for (let i = 0; i < P.length - 2; i += 2) { const x0 = Math.min(P[i], P[i + 2]), x1 = Math.max(P[i], P[i + 2]), y0 = Math.min(P[i + 1], P[i + 3]), y1 = Math.max(P[i + 1], P[i + 3]); if (x0 > bb[b][2] || x1 < bb[b][0] || y0 > bb[b][3] || y1 < bb[b][1]) continue; for (let j = 0; j < Q.length - 2; j += 2) { if (Math.min(Q[j], Q[j + 2]) > x1 || Math.max(Q[j], Q[j + 2]) < x0 || Math.min(Q[j + 1], Q[j + 3]) > y1 || Math.max(Q[j + 1], Q[j + 3]) < y0) continue; const ax = P[i + 2] - P[i], ay = P[i + 3] - P[i + 1], bx = Q[j + 2] - Q[j], by = Q[j + 3] - Q[j + 1], d = ax * by - ay * bx; if (Math.abs(d) < 1e-9) continue; const t = ((Q[j] - P[i]) * by - (Q[j + 1] - P[i + 1]) * bx) / d, s = ((Q[j] - P[i]) * ay - (Q[j + 1] - P[i + 1]) * ax) / d; if (t < 0 || t > 1 || s < 0 || s > 1) continue; const u = P[i] + ax * t, v = P[i + 1] + ay * t; hit(a, S[a][i / 2] + Math.hypot(ax, ay) * t, u, v); hit(b, S[b][j / 2] + Math.hypot(bx, by) * s, u, v); } }
  }
  // junctions: nearby cuts become one; perimeter ones line up with the city grid where they can
  const all = cuts.flat(), par = all.map((_, i) => i), find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
  for (const c of all) { c.per = onPer(c.u, c.v); if (c.per && c.per < 5) { const h = c.per < 3, A = h ? g.U : g.V, x = h ? c.u : c.v; let b = 0; A.forEach((q, i) => { if (Math.abs(q - x) < Math.abs(A[b] - x)) b = i; }); if (Math.abs(A[b] - x) < 34) { if (h) c.u = A[b]; else c.v = A[b]; c.g = 1; } } }
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const a = all[i], b = all[j]; if (Math.hypot(a.u - b.u, a.v - b.v) < (a.per && b.per ? 30 : snap)) par[find(i)] = find(j); }
  const nodes = [], id = new Map(); all.forEach((c, i) => { const r = find(i); if (!id.has(r)) { id.set(r, nodes.length); nodes.push({ q: [] }); } c.n = id.get(r); nodes[c.n].q.push(c); });
  for (const n of nodes) { const p = n.q.find((c) => c.per && c.g) || n.q.find((c) => c.per); if (p) { n.u = p.u; n.v = p.v; n.per = p.per; } else { n.u = n.q.reduce((s, c) => s + c.u, 0) / n.q.length; n.v = n.q.reduce((s, c) => s + c.v, 0) / n.q.length; } n.e = []; delete n.q; }
  const roads = []; W.forEach((w, a) => {
    const c = cuts[a].sort((x, y) => x.s - y.s), L = S[a][S[a].length - 1]; if (!c.length) return; const N = c.length, m = w.closed ? N : N - 1;
    for (let k = 0; k < m; k++) { const x = c[k], y = c[(k + 1) % N], s0 = x.s, s1 = k + 1 < N ? y.s : y.s + L; if (x.n === y.n && (s1 - s0 < 70 || !w.closed)) continue; if (s1 - s0 < 4) continue; const A = nodes[x.n], B = nodes[y.n], X = along(w.p, S[a], s0), Z = along(w.p, S[a], w.closed ? s1 % L : s1), p = [A.u, A.v], n = S[a].length; // a junction that moved takes the whole street with it, evenly, so nothing kinks
      for (let r = 0; r < (w.closed ? 2 : 1); r++) for (let i = 0; i < n - (w.closed ? 1 : 0); i++) { const s = S[a][i] + r * L, t = (s - s0) / (s1 - s0); if (s > s0 + 5 && s < s1 - 5) p.push(w.p[i * 2] + lerp(A.u - X[0], B.u - Z[0], t), w.p[i * 2 + 1] + lerp(A.v - X[1], B.v - Z[1], t)); } p.push(nodes[y.n].u, nodes[y.n].v);
      const len = lengths(p).pop(); if (roads.some((q) => ((q.a === x.n && q.b === y.n) || (q.a === y.n && q.b === x.n)) && Math.abs(q.len - len) < len * 0.3 && len < 160)) continue; roads.push({ p, cls: w.cls, hw: w.hw || CLS[w.cls].hw, a: x.n, b: y.n, len, one: w.one ? 1 : 0, main: w.main || 0, name: w.name || null, bulb: w.bulb && (k === m - 1) ? w.bulb : 0, quiet: w.quiet || 0 }); }
  });
  // drop stubs that lead nowhere
  for (let again = true; again;) { again = false; nodes.forEach((n) => (n.e = [])); roads.forEach((r, i) => { nodes[r.a].e.push(i); nodes[r.b].e.push(i); }); for (let i = roads.length - 1; i >= 0; i--) { const r = roads[i], f = (k) => nodes[k].e.length === 1 && !nodes[k].per; if ((f(r.a) || f(r.b)) && !r.bulb) { roads.splice(i, 1); again = true; break; } } }
  // where each road leaves its junctions
  for (const r of roads) { const Sr = lengths(r.p); r.cut = [0, 0]; for (const e of [0, 1]) { const n = nodes[e ? r.b : r.a], oth = n.e.map((i) => roads[i]).filter((q) => q !== r), lim = r.len * 0.44; let s = 1; if (oth.length || n.per) for (; s < lim; s += 1) { const [u, v, dx, dy] = along(r.p, Sr, e ? r.len - s : s); let clear = true; for (const l of [-r.hw, 0, r.hw]) { const a = u - dy * l, b = v + dx * l; if (n.per && n.per < 5 && (a < R.u0 || a > R.u1 || b < R.v0 || b > R.v1)) clear = false; for (const q of oth) if (clear && lineDist(q.p, a, b) < q.hw + 0.4) clear = false; } if (clear) break; } else s = r.bulb ? 6 : 1; r.cut[e] = Math.min(lim, s + (oth.length || n.per ? Math.min(7, r.hw) : 0)); } }
  // paving and blocks
  const road = []; if (!opt.base) for (const r of roads) { road.push(...ribbon(r.p, r.hw)); if (r.bulb) { const k = r.p.length; road.push(disc(r.p[k - 2], r.p[k - 1], r.bulb)); } } for (const q of opt.extra || []) road.push(q);
  const area0 = opt.base || [R.u0, R.v0, R.u1, R.v0, R.u1, R.v1, R.u0, R.v1], rc = opt.rc ?? 6, blocks = [], boxed = (p) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); c = Math.max(c, p[i]); b = Math.min(b, p[i + 1]); d = Math.max(d, p[i + 1]); } return [a, b, c, d]; };
  // A whole city at once: cut along the main roads first, then along the side streets of each piece. Much quicker than all together
  let raw; if (opt.base) { const big = [], small = []; for (const r of roads) { const p = ribbon(r.p, r.hw); (r.hw >= 11 ? big : small).push(...p); if (r.bulb) { const k = r.p.length; small.push(disc(r.p[k - 2], r.p[k - 1], r.bulb)); } } const sb = small.map(boxed); raw = []; for (const f of flat(minus([area0], big))) { if (area(f) < 90) continue; const B = boxed(f), near = small.filter((_, i) => sb[i][0] < B[2] && sb[i][2] > B[0] && sb[i][1] < B[3] && sb[i][3] > B[1]); raw.push(...(near.length ? flat(minus([f], near)) : [f])); } } else raw = flat(minus([area0], road));
  for (const o of opt.base ? raw.flatMap((q) => grow(grow([q], -rc, 2), rc, 1)) : grow(grow(raw, -rc, 2), rc, 1)) { let p = o; if (area(p) < 0) continue; if (area(p) < 90) continue; blocks.push({ o: p, a: area(p), c: centroid(p) }); }
  return { nodes, roads, blocks, R };
}

// Convenient spots to enter a quarter: the grid junctions round its edge, picked evenly by direction from a centre
export function entries(g, R, cu, cv, n, turn = 0, gap = 0.2) {
  const A = []; for (let i = R.i0; i <= R.i1 + 1; i++) { A.push([g.U[i], R.V0], [g.U[i], R.V1]); } for (let j = R.j0 + 1; j <= R.j1; j++) { A.push([R.U0, g.V[j]], [R.U1, g.V[j]]); }
  const got = []; for (let k = 0; k < n; k++) { const t = turn + (k / n) * TAU; let b = null, bd = 0.42; for (const p of A) { const a = Math.atan2(p[1] - cv, p[0] - cu), d = Math.abs(((a - t + Math.PI * 5) % TAU) - Math.PI); if (d < bd && !got.some((q) => Math.abs(((q[2] - a + Math.PI * 5) % TAU) - Math.PI) < gap)) { bd = d; b = [p[0], p[1], a]; } } if (b) got.push(b); } return got;
}
export { rng };
