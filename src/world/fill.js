// Fills the free-form quarters: buildings that follow any block outline, street furniture along curved roads, parks and monuments.
import { rng, clamp, lerp, sat, hash2 } from '../math.js';
import { CURB } from './grid.js';
import { along, lengths, area } from './network.js';
import { inPoly } from './site.js';
import { PROP, KIND, CLS, coreAt } from './plan.js';

// Outline of a block's building line as straight or gently curving runs between sharp corners. Outward normal of direction (x,y) is (y,-x).
export function runs(P) {
  const Q = []; for (let i = 0; i < P.length; i += 2) { const n = Q.length; if (n && Math.hypot(Q[n - 1][0] - P[i], Q[n - 1][1] - P[i + 1]) < 2.4) { if (Q[n - 1][2] > 5) continue; Q[n - 1][0] = (Q[n - 1][0] * Q[n - 1][2] + P[i]) / (Q[n - 1][2] + 1); Q[n - 1][1] = (Q[n - 1][1] * Q[n - 1][2] + P[i + 1]) / (Q[n - 1][2] + 1); Q[n - 1][2]++; } else Q.push([P[i], P[i + 1], 1]); }
  if (Q.length > 3 && Math.hypot(Q[0][0] - Q[Q.length - 1][0], Q[0][1] - Q[Q.length - 1][1]) < 2.4) Q.pop(); const n = Q.length; if (n < 3) return { runs: [], corners: [] };
  const br = [], corners = []; for (let i = 0; i < n; i++) { const a = Q[(i + n - 1) % n], b = Q[i], c = Q[(i + 1) % n], x0 = b[0] - a[0], y0 = b[1] - a[1], x1 = c[0] - b[0], y1 = c[1] - b[1], t = Math.atan2(x0 * y1 - y0 * x1, x0 * x1 + y0 * y1); if (Math.abs(t) > 0.42) { br.push(i); if (t > 0) corners.push({ u: b[0], v: b[1], t: Math.PI - t, ax: -x0 / Math.hypot(x0, y0), ay: -y0 / Math.hypot(x0, y0), bx: x1 / Math.hypot(x1, y1), by: y1 / Math.hypot(x1, y1) }); } }
  const out = []; if (!br.length) br.push(0); br.forEach((s, k) => { const e = br[(k + 1) % br.length], p = []; let i = s; do { p.push(Q[i][0], Q[i][1]); i = (i + 1) % n; } while (i !== e); p.push(Q[e][0], Q[e][1]); const S = lengths(p); out.push({ p, S, L: S[S.length - 1] }); }); return { runs: out, corners };
}
// Footprint sitting on a run between s and s+w, d deep, turned to face the street
const seat = (R, s, w, d) => { const a = along(R.p, R.S, s), b = along(R.p, R.S, s + w), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / l, ty = (b[1] - a[1]) / l, nx = ty, ny = -tx, m = along(R.p, R.S, s + w / 2), bow = (m[0] - (a[0] + b[0]) / 2) * nx + (m[1] - (a[1] + b[1]) / 2) * ny, k = d / 2 + Math.max(0, -bow); return { u: (a[0] + b[0]) / 2 - nx * k, v: (a[1] + b[1]) / 2 - ny * k, nx, ny, w: l, d, bow }; };
const corner = (q, a, b) => [q.u + q.ny * a + q.nx * b, q.v - q.nx * a + q.ny * b];
const hits = (A, B, m) => { const dx = B.u - A.u, dy = B.v - A.v; if (dx * dx + dy * dy > ((A.w + A.d + B.w + B.d) / 2) ** 2) return false; for (const [x, y] of [[A.nx, A.ny], [A.ny, -A.nx], [B.nx, B.ny], [B.ny, -B.nx]]) { const e = (q) => (Math.abs(q.nx * x + q.ny * y) * q.d + Math.abs(q.ny * x - q.nx * y) * q.w) / 2 - m; if (Math.abs(dx * x + dy * y) >= e(A) + e(B)) return false; } return true; };
const fits = (P, q, m = 0.4) => { for (const [a, b] of [[-1, -1], [1, -1], [-1, 0], [1, 0], [0, -1]]) { const c = corner(q, a * (q.w / 2 - m), b * (q.d / 2 - m)); if (!inPoly(P, c[0], c[1])) return false; } return true; };
// Best place on a block for a forecourt or shop of a given size, or null
export function fitRect(b, W, D) { const P = b.w[0]; if (!P || b.a < W * D * 1.25) return null; const key = W + ':' + D, C = b.fit || (b.fit = {}); if (key in C) return C[key]; let best = null; const T = b.runs || (b.runs = runs(P)); for (const R of T.runs) { if (R.L < W) continue; for (let s = 0; s <= R.L - W; s += Math.max(3, (R.L - W) / 6)) { const q = seat(R, s, W, D); if (Math.abs(q.bow) > 0.7 || !fits(P, q, 0.6)) continue; const k = Math.abs(s - (R.L - W) / 2) - R.L * 0.2; if (!best || k < best.k) best = { ...q, k }; } } return (C[key] = best); }

const PLOT = {
  hauss: { bw: [15, 25], dp: 15 }, old: { bw: [7.5, 12.5], dp: 12 }, midtown: { bw: [15, 28], dp: 19 }, lowrise: { bw: [9, 17], dp: 15 }, downtown: { bw: [32, 54], dp: 36 }, houses: { bw: [16, 21], dp: 20 },
};
export function fillSite(g, s, T, lands) {
  const { put, prop, W, B } = T, H = (u, v) => g.h(u, v); void B;
  const yard = (P, n, r, sc = 0.8, m = 0) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < P.length; i += 2) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]); } const o = []; for (let k = 0; k < n * 3 && o.length < n; k++) { const u = lerp(x0, x1, r()), v = lerp(y0, y1, r()); if (inPoly(P, u, v)) o.push([u, v]); } void sc; void m; return o; };
  const clear = s.lands.filter((l) => l.clear || l.r).map((l) => [l.u, l.v, l.clear || l.r * 0.5]), free = (u, v, m = 0) => !clear.some((c) => Math.hypot(u - c[0], v - c[1]) < c[2] + m), tree = (u, v, r, k = 0.8, vr = (r() * 3) | 0) => prop(PROP.TREE, u, v, 0, 1, k + r() * 0.5, vr);
  s.open = []; // forecourts keep the pavement in front of them clear
  for (const b of s.blocks) {
    const r = rng(b.seed * 5 + 3), P0 = b.w[0]; if (!P0) continue; const cu = b.c[0], cv = b.c[1], core = sat(coreAt(cu, cv));
    if (b.type === 'park' || b.type === 'park1' || b.type === 'green') { for (const P of b.w) park(b, P, r); continue; }
    if (b.type === 'plaza') { for (const P of b.w) { const { runs: U } = runs(P); for (const R of U) for (let q = 5; q < R.L - 3; q += 9) { const a = along(R.p, R.S, q); if (!b.isle || s.kind === 'tower') { if (r() < 0.8) tree(a[0] - a[3] * 3, a[1] + a[2] * 3, r, 0.55); } if (r() < 0.35) prop(PROP.BENCH, a[0] - a[3] * 5.5, a[1] + a[2] * 5.5, a[3], -a[2]); if (r() < 0.25) prop(PROP.PLANTER, a[0] - a[3] * 1.5, a[1] + a[2] * 1.5, a[3], -a[2]); } if (!b.isle && b.a > 1500 && inPoly(P, cu, cv)) { W(cu, cv); lands.push({ t: b.a > 3400 ? 'fountain' : 'statue', x: T.p[0], y: H(cu, cv) + CURB, z: T.p[1], yaw: 0 }); } } continue; }
    if (b.type === 'estate') { estate(b, P0, r); continue; }
    for (const P of b.w) {
      const G = P === P0 && b.runs ? b.runs : runs(P), got = [], pl = PLOT[b.type] || PLOT.midtown, small = Math.sqrt(Math.abs(area(P))), dpm = Math.min(pl.dp, Math.max(8, small * 0.34)), rnd = () => (r() * 65535) | 0, st = () => (r() * 6) | 0;
      if (P === P0 && b.venue) { const q = b.venue.q; W(q.u, q.v); lands.push({ t: b.venue.t, brand: b.venue.brand, x: T.p[0], y: H(q.u, q.v) + CURB, z: T.p[1], yaw: Math.atan2(q.nx, q.ny) - g.yaw(q.u, q.v), w: q.w, d: q.d, seed: b.seed }); got.push({ ...q, w: q.w + 1, d: q.d + 1 }); s.open.push({ u: q.u + q.nx * (q.d / 2 + 4), v: q.v + q.ny * (q.d / 2 + 4), nx: q.nx, ny: q.ny, w: q.w + 4, d: 26 }); }
      if (P === P0 && b.mart) { const q = fitRect(b, 17, 13); if (q && !got.some((e) => hits(e, q, 0.2))) { W(q.u, q.v); lands.push({ t: 'mart', x: T.p[0], y: H(q.u, q.v) + CURB, z: T.p[1], yaw: Math.atan2(q.nx, q.ny) - g.yaw(q.u, q.v), w: 17, d: 13, seed: b.seed }); got.push(q); } }
      const height = () => { if (b.type === 'downtown') { let h = lerp(40, 190, Math.pow(core, 0.95)) * (0.5 + r() * 0.85); if (r() < 0.1 && core > 0.35) h *= 1.5; return Math.min(h, 318); } if (b.type === 'hauss') return 21 + ((r() * 3) | 0) * 1.6; if (b.type === 'old') return 7.5 + r() * 5.5; if (b.type === 'lowrise') return 5 + ((r() * 2.6) | 0) * 3.4; return b.tall ? 24 + r() * 44 : 13 + r() * r() * 46; };
      const kind = (h) => { const k = r(); switch (b.type) { case 'downtown': return k < 0.5 ? KIND.GLASS : KIND.STONE; case 'hauss': return KIND.HAUSS; case 'old': return KIND.GABLE; case 'lowrise': return k < 0.62 ? KIND.SHOP : KIND.BRICK; default: return b.tall ? (k < 0.4 ? KIND.GLASS : k < 0.8 ? KIND.STONE : KIND.BRICK) : k < 0.4 ? KIND.BRICK : k < 0.72 ? KIND.APART : h > 34 ? KIND.STONE : KIND.HAUSS; } };
      // a wedge-shaped building in every sharp corner
      if (b.type !== 'houses') for (const c of G.corners) if (c.t < 1.15 && c.t > 0.3) { const x = c.ax + c.bx, y = c.ay + c.by, l = Math.hypot(x, y) || 1, hx = x / l, hy = y / l, nose = 3.2, d0 = nose / 2 / Math.tan(c.t / 2); for (const d of [30, 24, 18, 13]) { const wb = 2 * Math.tan(c.t / 2) * (d0 + d), q = { u: c.u + hx * (d0 + d / 2), v: c.v + hy * (d0 + d / 2), nx: -hx, ny: -hy, w: wb, d }; if (wb > 34 || !inPoly(P, ...corner(q, -wb / 2 + 0.5, -d / 2 + 0.5)) || !inPoly(P, ...corner(q, wb / 2 - 0.5, -d / 2 + 0.5)) || !inPoly(P, ...corner(q, 0, -d / 2 + 0.5)) || got.some((e) => hits(e, q, 0.5))) continue; let h = b.type === 'old' ? 11 + r() * 4 : b.type === 'lowrise' ? 12 + r() * 5 : height(); h = Math.max(h, 11); put(KIND.FLAT, q.u, q.v, wb, d, Math.min(h, d * 3.4), q.nx, q.ny, rnd(), b.type === 'hauss' ? 0 : st()); for (let k = 0; k < 3; k++) { const f = (k + 0.5) / 3; got.push({ ...q, u: q.u + q.nx * d * (f - 0.5), v: q.v + q.ny * d * (f - 0.5), d: d / 3, w: lerp(wb, nose, f) }); } break; } }
      for (const R of G.runs) {
        let at = 0.05, prev = null; const min = pl.bw[0]; while (at < R.L - min * 0.62) {
          let w = min + r() * (pl.bw[1] - min); if (R.L - at - w < min * 0.75) w = R.L - at - 0.05; w = Math.min(w, R.L - at, pl.bw[1] * 1.35); let q = null; for (const f of [1, 0.8, 0.62]) for (const m of [1, 0.72]) { const d = dpm * f, e = seat(R, at, w * m, d); if (e.w < 5.5 || !fits(P, e)) continue; if (got.some((o) => o !== prev && hits(o, e, 0.35))) continue; if (prev && prev.R !== R && hits(prev, e, 0.35)) continue; q = e; break; }
          if (!q || q.w < 5) { at += 1.8; continue; }
          if (b.type === 'houses') house(q, r); else { const h = height(), k = kind(h); put(k, q.u, q.v, q.w - (b.type === 'downtown' ? 2 : 0.02), q.d, h, q.nx, q.ny, rnd(), st()); }
          q.R = R; got.push(q); prev = q; at += Math.max(4, q.w);
        }
      }
      // greenery and parked cars in what is left of the middle
      const inner = yard(P, Math.min(40, Math.abs(area(P)) / (b.type === 'houses' ? 320 : 420)), r); for (const [u, v] of inner) if (!got.some((e) => hits(e, { u, v, nx: 0, ny: 1, w: 4, d: 4 }, 0))) { if (b.type === 'lowrise' && r() < 0.5) prop(PROP.PARKED, u, v, 0, 1, 1, (r() * 60) | 0); else tree(u, v, r, 0.6); }
    }
  }
  function house(q, r) {
    const hw = Math.min(q.w - 5, 10 + r() * 4), hd = Math.min(q.d * 0.5, 8.5 + r() * 2.5), set = 5.5 + r() * 2, tx = q.ny, ty = -q.nx, off = (r() - 0.5) * (q.w - hw - 4) * 0.6, P = (a, b) => [q.u + tx * a + q.nx * (q.d / 2 - b), q.v + ty * a + q.ny * (q.d / 2 - b)]; if (hw < 7) return; const [u, v] = P(off, set + hd / 2); put(KIND.HOUSE, u, v, hw, hd, r() < 0.62 ? 6.2 : 3.6, q.nx, q.ny, (r() * 65535) | 0, (r() * 6) | 0);
    if (r() < 0.45) { const c = P(q.w * 0.4, 2.6); tree(c[0], c[1], r, 0.5); } if (r() < 0.6) { const c = P((r() - 0.5) * q.w * 0.7, q.d - 1 + r() * 3); tree(c[0], c[1], r, 0.65); } if (r() < 0.45) { const c = P(-q.w / 2 + 2.3, 3.4); prop(PROP.PARKED, c[0], c[1], q.nx, q.ny, 1, (r() * 60) | 0); }
    for (let k = -q.w / 2 + 5; k < q.w / 2 - 1; k += 2) if (r() < 0.82) { const c = P(k, 0.6); prop(PROP.HEDGE, c[0], c[1], q.nx, q.ny); }
  }
  function estate(b, P, r) {
    const got = []; for (let k = 0; k < Math.abs(area(P)) / 260 && got.length < Math.abs(area(P)) / 3300; k++) { const [c] = yard(P, 1, r); if (!c) continue; const a = ((r() * 6) | 0) * 0.5236 + 0.2, slab = r() < 0.72, q = { u: c[0], v: c[1], nx: Math.sin(a), ny: Math.cos(a), w: slab ? 38 + r() * 34 : 22 + r() * 6, d: slab ? 13 : 20 }; const pad = { ...q, w: q.w + 10, d: q.d + 12 }; if (!fits(P, pad) || got.some((e) => hits(e, { ...q, w: q.w + 18, d: q.d + 24 }, 0))) continue; got.push(q); put(slab ? KIND.APART : r() < 0.5 ? KIND.APART : KIND.GLASS, q.u, q.v, q.w, q.d, slab ? 20 + r() * 26 : 46 + r() * 40, q.nx, q.ny, (r() * 65535) | 0, (r() * 6) | 0); const n = Math.floor(q.w / 3); for (let i = 0; i < n; i++) if (r() < 0.5) { const e = corner(q, -q.w / 2 + 2 + i * 2.9, q.d / 2 + 6.5); if (inPoly(P, e[0], e[1])) prop(PROP.PARKED, e[0], e[1], q.nx, q.ny, 1, (r() * 60) | 0); } }
    for (const [u, v] of yard(P, Math.min(170, Math.abs(area(P)) / 230), r)) if (!got.some((e) => hits(e, { u, v, nx: 0, ny: 1, w: 7, d: 7 }, 0)) && !got.some((e) => Math.abs((u - e.u) * e.ny - (v - e.v) * e.nx) < e.w / 2 && (u - e.u) * e.nx + (v - e.v) * e.ny > 0 && (u - e.u) * e.nx + (v - e.v) * e.ny < e.d / 2 + 11)) tree(u, v, r, 0.85);
  }
  function park(b, P, r) {
    const A = Math.abs(area(P)), big = A > 20000, onPath = (u, v) => s.foot.some((f) => { for (let i = 0; i < f.length - 2; i += 2) { const dx = f[i + 2] - f[i], dy = f[i + 3] - f[i + 1], l = dx * dx + dy * dy || 1, t = clamp(((u - f[i]) * dx + (v - f[i + 1]) * dy) / l, 0, 1); if (Math.abs(u - f[i] - dx * t) < 3.4 && Math.abs(v - f[i + 1] - dy * t) < 3.4 && Math.hypot(u - f[i] - dx * t, v - f[i + 1] - dy * t) < 3.2) return true; } return false; });
    if (s.formal) return;
    // groves and open lawns come from a coarse noise so big parks have both
    const grove = (u, v) => { const k = 95, i = Math.floor(u / k), j = Math.floor(v / k), a = u / k - i, c = v / k - j, h = (x, y) => hash2(x, y, 31); return lerp(lerp(h(i, j), h(i + 1, j), a), lerp(h(i, j + 1), h(i + 1, j + 1), a), c); };
    for (const [u, v] of yard(P, Math.min(1500, A / (big ? 105 : 90)), r)) { if (big && grove(u, v) < 0.47 && r() < 0.93) continue; if (!free(u, v, 3) || s.at(u, v) !== 2 || (big && (onPath(u, v) || s.at(u + 6, v) === 3 || s.at(u - 6, v) === 3 || s.at(u, v + 6) === 3 || s.at(u, v - 6) === 3))) continue; tree(u, v, r, big ? 0.9 : 0.7); }
    const { runs: U } = runs(P); for (const R of U) for (let q = 4; q < R.L; q += 10.5) { const a = along(R.p, R.S, q), u = a[0] - a[3] * 3.4, v = a[1] + a[2] * 3.4; if (free(u, v, 2) && !(big && onPath(u, v))) tree(u, v, r, 0.95, 0); }
    if (!big) { for (let k = 0; k < Math.min(6, A / 700); k++) { const [c] = yard(P, 1, r); if (c && free(c[0], c[1])) prop(PROP.BENCH, c[0], c[1], r() - 0.5, r() - 0.5); } }
  }
  // Footpaths: benches, lamps and the double rows of trees of formal gardens
  { const r = rng(g.seed * 31 + s.blocks.length); for (const f of s.foot) { const S = lengths(f), L = S[S.length - 1]; for (let q = 8; q < L - 6; q += 5) { const a = along(f, S, q), k = Math.round((q - 8) / 5), sd = k & 1 ? 1 : -1, P = (d) => [a[0] + a[3] * d * sd, a[1] - a[2] * d * sd], ok = (e) => s.at(e[0], e[1]) === 2 && free(e[0], e[1], 1); if (k % 6 === 0) { const e = P(2.3); if (ok(e)) prop(PROP.LAMP, e[0], e[1], -a[3] * sd, a[2] * sd, 0.55, 1); } if (k % 5 === 2) { const e = P(2.7); if (ok(e)) prop(PROP.BENCH, e[0], e[1], -a[3] * sd, a[2] * sd); } if (s.formal && k % 2 === 0) for (const d of [5.5, 11, -5.5, -11]) { const e = P(d); if (ok(e)) tree(e[0], e[1], r, 0.85, 0); } } } }
  // ---- streets
  const N = s.nodes, r = rng(s.blocks.length * 77 + 5), ok = (u, v) => { const k = s.at(u, v); return (k === 1 || k === 2) && !s.open.some((q) => { const a = (u - q.u) * q.ny - (v - q.v) * q.nx, b = (u - q.u) * q.nx + (v - q.v) * q.ny; return Math.abs(a) < q.w / 2 && Math.abs(b) < q.d / 2; }); };
  s.roads.forEach((e) => { const S = (e.S = lengths(e.p)); e.dir = [along(e.p, S, Math.min(12, e.len / 2)), along(e.p, S, Math.max(e.len - 12, e.len / 2))]; });
  for (const e of s.roads) e.ax = [0, 1].map((k) => { const n = N[k ? e.b : e.a], d = e.dir[k]; return n.per ? (n.per < 3 ? 1 : 0) : Math.abs(d[2]) >= Math.abs(d[3]) ? 0 : 1; });
  for (const n of N) { const D = n.e.map((i) => { const e = s.roads[i], q = N[e.a] === n ? 1 : -1, d = e.dir[q > 0 ? 0 : 1]; return [d[2] * q, d[3] * q, e]; }); const ax = [0, 1].map((x) => D.filter((d) => d[2].ax[N[d[2].a] === n ? 0 : 1] === x)), opp = (A) => A.length === 1 || (A.length === 2 && A[0][0] * A[1][0] + A[0][1] * A[1][1] < -0.5); n.flow = D.some((d) => d[2].one) ? 1 : 0; n.sig = !n.per && !n.flow && D.length >= 3 && (D.some((d) => d[2].hw >= 11) || coreAt(n.u, n.v) > 0.02 || s.sigs) && opp(ax[0]) && opp(ax[1]) ? 1 : 0; if (!n.gs) n.off = Math.round(hash2(Math.round(n.u), Math.round(n.v), 5) * 25); }
  for (const e of s.roads) {
    const wide = e.hw >= 11, s0 = e.cut[0] + 3, s1 = e.len - e.cut[1] - 3; if (e.one) { for (let q = 4; q < e.len; q += 24) { const a = along(e.p, e.S, q), c = [a[0] - a[3] * (e.hw + 1), a[1] + a[2] * (e.hw + 1)]; if (ok(...c)) prop(PROP.LAMP2, c[0], c[1], a[3], -a[2]); } continue; }
    const res = s.kind === 'park' || s.kind === 'park2' ? 2 : ['houses', 'estate'].includes(s.blocks.find((b) => !b.isle && b.type !== 'park1' && b.type !== 'green')?.type) ? 1 : 0, drive = e.cls === 11, lane = e.cls === 10, L = s1 - s0;
    if (L > 6) for (const sd of [-1, 1]) {
      const at = (q, d) => { const a = along(e.p, e.S, q); return [a[0] - a[3] * sd * d, a[1] + a[2] * sd * d, a[3] * sd, -a[2] * sd]; }; // lateral + is the right-hand side; last two point at the road
      const n = Math.max(1, Math.round(L / (drive ? 40 : 30))); for (let k = 0; k <= n; k++) { if (!wide && (k & 1) === (sd > 0 ? 1 : 0)) continue; const q = at(lerp(s0, s1, k / n), e.hw + 0.7); if (ok(q[0], q[1])) prop(wide ? PROP.LAMP2 : PROP.LAMP, q[0], q[1], q[2], q[3], lane || drive ? 0.72 : 1, 0); }
      if (!lane && !drive) for (let q = s0 + 4; q < s1 - 2; q += 12.5 + (res ? 5 : 0)) if (r() < (res ? 0.6 : 0.8)) { const a = at(q, e.hw + 1.7); if (ok(a[0], a[1])) prop(PROP.TREE, a[0], a[1], 0, 1, 0.55 + r() * 0.25, wide ? 0 : (r() * 3) | 0); }
      if (e.hw >= 7 && !drive) for (let q = s0 + 6; q < s1 - 6; q += 6.6) if (r() < (res ? 0.24 : 0.45)) { const a = at(q, e.hw - 1.15), f = at(q - 3.4, e.hw + 0.9), h = at(q + 3.4, e.hw + 0.9), t = along(e.p, e.S, q); if (ok(f[0], f[1]) && ok(h[0], h[1])) prop(PROP.PARKED, a[0], a[1], t[2] * sd, t[3] * sd, 1, (r() * 60) | 0, 0); }
      if (!res && r() < 0.6) { const a = at(lerp(s0, s1, r()), e.hw + 1.2); if (ok(a[0], a[1])) prop(r() < 0.7 ? PROP.BIN : PROP.HYDRANT, a[0], a[1], a[2], a[3]); } if (lane) for (let q = s0 + 5; q < s1 - 4; q += 17) if (r() < 0.4) { const a = at(q, e.hw + 1.1); if (ok(a[0], a[1])) prop(PROP.PLANTER, a[0], a[1], a[2], a[3], 0.6); }
    }
    for (const k of [0, 1]) { // control at each end, on the driver's right
      const n = N[k ? e.b : e.a]; if (n.e.length < 2 && !n.per) continue; const q = k ? e.len - e.cut[1] - 0.2 : e.cut[0] + 0.2, a = along(e.p, e.S, q), f = k ? 1 : -1, dx = a[2] * f, dy = a[3] * f, p = [a[0] - dy * (e.hw + 1), a[1] + dx * (e.hw + 1)], gs = n.per ? n.gs : 0; if (!ok(p[0], p[1])) continue;
      if (n.sig || gs) prop(PROP.SIGNAL, p[0], p[1], -dx, -dy, wide ? 1 : 0.8, n.off + (e.ax[k] ? 100 : 0)); else if (n.e.length >= 3 || n.per) prop(PROP.STOP, p[0], p[1], -dx, -dy); }
  }
  for (const l of s.lands) { if (l.t === 'pond') { pond(l); continue; } W(l.u, l.v); lands.push({ t: l.t, x: T.p[0], y: H(l.u, l.v) + CURB, z: T.p[1], yaw: (l.rot || 0) - g.yaw(l.u, l.v) }); }
  function pond(l) { const q = rng(l.u * 3 + l.v); W(l.u, l.v); lands.push({ t: q() < 0.5 ? 'gazebo' : 'fountain', x: T.p[0], y: H(l.u, l.v) + CURB, z: T.p[1], yaw: 0 }); for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283; prop(PROP.BENCH, l.u + Math.cos(a) * 13, l.v + Math.sin(a) * 13, Math.cos(a), Math.sin(a)); } }
}
