// The elevated highways: deck heights, slip ramps down to the streets, pillars and the walls that hold the ramps up. Plan time only.
import { clamp, lerp, smooth } from '../math.js';
import { along, lengths } from './network.js';

const STEP = 8, HW = 11.5, RW = 4.6, THICK = 1.7; // sample spacing, half widths of deck and ramp, depth of the deck
export const LAT = 24; // ramps meet the ground this far from the middle of the highway
const GRADE = 0.045, CLIMB = 0.07;
const climb = (q) => (q <= 0 ? 0 : q < 30 ? (CLIMB * q * q) / 60 : CLIMB * (q - 15));
const smin = (a, b, k) => { const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1); return lerp(b, a, h) - k * h * (1 - h); };
// A point `lat` metres to one side of the highway, q metres beyond station s0 in direction dir
export const beside = (K, s0, dir, side, q, lat) => { const a = along(K.l, K.S, s0 + dir * q); return [a[0] - a[3] * lat * side, a[1] + a[2] * lat * side]; };
// Low part of a ramp: streets must not cross it
export const lowPart = (K, f) => { const o = []; for (let q = 0; q <= 124; q += 8) o.push(...beside(K, f.st + f.dir * f.foot, f.dir, f.side, q, lerp(LAT, 18.2, smooth(12, 130, q)))); return o; };

// land(x,z): height of the ground or street under a point
export function skyLines(g, C, ends, land, onStreet) {
  const out = [], decks = [];
  C.skies.forEach((K, k) => {
    const [a, b] = ends[k], L = K.S[K.S.length - 1], n = Math.round(L / STEP), st = L / n, pts = [], y = new Float32Array(n + 1), G = new Float32Array(n + 1);
    for (let i = 0; i <= n; i++) { const q = along(K.l, K.S, i * st), w = smooth(40, 0, i * st), e = smooth(40, 0, L - i * st); q[0] += (a.x - K.l[0]) * w + (b.x - K.l[K.l.length - 2]) * e; q[1] += (a.z - K.l[1]) * w + (b.z - K.l[K.l.length - 1]) * e; pts.push([q[0], q[1]]); G[i] = land(q[0], q[1]); }
    let A = G.map((v) => v + K.up); const blur = (W) => { const o = new Float32Array(n + 1); for (let i = 0; i <= n; i++) { let s = 0, c = 0; for (let q = -W; q <= W; q++) { const w = 1 - Math.abs(q) / (W + 1); s += A[clamp(i + q, 0, n)] * w; c += w; } o[i] = s / c; } A = o; }; blur(22); blur(14);
    // over the highways already built
    for (const D of decks) { let bi = 0, bd = 1e9, by = 0; pts.forEach((p, i) => D.pts.forEach((q, j) => { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < bd) { bd = d; bi = i; by = D.y[j]; } })); if (bd < 30) { for (let i = 0; i <= n; i++) A[i] = Math.max(A[i], by + 7.6 - GRADE * Math.max(0, Math.abs(i - bi) * st - 34)); blur(5); blur(3); } }
    // no steep drops: carry on high above a valley instead
    for (let i = 1; i <= n; i++) A[i] = Math.max(A[i], A[i - 1] - 0.05 * st); for (let i = n - 1; i >= 0; i--) A[i] = Math.max(A[i], A[i + 1] - 0.05 * st); blur(4);
    // down to the ring road at both ends
    for (let i = 0; i <= n; i++) for (const [e, s] of [[a, i * st], [b, L - i * st]]) A[i] = smin(-smin(-A[i], -(e.y - GRADE * 1.15 * Math.max(0, s - 24)), 2.4), e.y + GRADE * 1.15 * Math.max(0, s - 24), 2.4); for (let i = 0; i <= n; i++) { const w = smooth(56, 20, i * st), e = smooth(56, 20, L - i * st); A[i] = lerp(lerp(A[i], a.y, w), b.y, e); } blur(2); for (let i = 0; i < 3; i++) { A[i] = a.y; A[n - i] = b.y; }
    y.set(A); const br = new Uint8Array(n + 1), alt = y.map((v, i) => v - G[i]); for (let i = 0; i <= n; i++) if (alt[i] > 2) br[i] = 1; for (let i = 0; i < 4; i++) br[i] = br[n - i] = 0;
    const line = { cls: 3, own: true, open: true, lit: true, sky: 1, flare: 1, name: K.name, pts, y, hw: HW, br, alt, a, b, merge: [] }; K.line = line; K.st = st; decks.push(line); out.push(line);
  });
  // ---- ramps
  C.feet.forEach((f) => {
    const K = C.skies.find((q) => q.name === f.sky), D = K.line, L = K.S[K.S.length - 1], s0 = f.st + f.dir * f.foot, n = D.pts.length - 1, deck = (q) => { const t = clamp((s0 + f.dir * q) / K.st, 0, n - 0.001), i = t | 0; return lerp(D.y[i], D.y[i + 1], t - i); };
    const y0 = g.h(f.u, f.v), Y = (q) => { const lat = lerp(LAT, 18, smooth(12, 130, q)), p = beside(K, s0, f.dir, f.side, q, lat); return lerp(y0, g.h(p[0], p[1]), smooth(0, 30, q)) + climb(q) + 0.2 * smooth(1, 8, q); }; let q1 = 60; while (q1 < 400 && Y(q1) - deck(q1) < 1.2) q1 += 4;
    const q2 = q1 + 54, q3 = q2 + 60, m = Math.round(q3 / STEP), P = [], y = [], wid = [], alt = [], qs = []; if (s0 + f.dir * q3 > L - 60 || s0 + f.dir * q3 < 60) return;
    for (let i = 0; i <= m; i++) { const q = (i * q3) / m, w = lerp(RW, 0.5, smooth(q2, q3, q)), lat = q < q1 ? lerp(LAT, 18, smooth(12, q1 - 14, q)) : HW + w + lerp(18 - HW - RW, 0, smooth(q1, q1 + 24, q)), p = beside(K, s0, f.dir, f.side, q, lat), h = q >= q1 ? deck(q) : smin(Y(q), deck(q), 1.2); P.push(p); y.push(h); wid.push(w); alt.push(h - g.h(p[0], p[1])); qs.push(q); }
    // the deck opens up where the ramp joins, and so does the ramp's own inner side
    for (let i = 0; i <= n; i++) { const q = (i * K.st - s0) * f.dir; if (q > q1 + 8 && q < q3 - 16) D.merge.push([i, f.side]); }
    const on = f.dir === f.side; if (!on) for (const A of [P, y, wid, alt, qs]) A.reverse(); // off-ramps run down towards the street
    const br = new Uint8Array(m + 1), rail = new Uint8Array(m + 1); for (let i = 0; i <= m; i++) { if (alt[i] > 0.35) { br[i] = 1; rail[i] = qs[i] > q1 + 6 ? 4 : 6; } }
    const foot = { foot: f }, top = { sky: K.name, i: clamp(Math.round((s0 + f.dir * (q1 + 34)) / K.st), 1, n - 1) };
    out.push({ cls: 13, own: true, open: true, sky: 1, ramp: 1, name: null, pts: P, y: Float32Array.from(y), wid: Float32Array.from(wid), alt: Float32Array.from(alt), hw: RW, br, rail, a: on ? foot : top, b: on ? top : foot });
  });
  // ---- what stands under the decks
  const near = (x, z, skip) => { let d = 1e9; for (const q of out) if (q !== skip) for (let i = 0; i < q.pts.length; i++) if (Math.abs(q.pts[i][0] - x) < 40 && Math.abs(q.pts[i][1] - z) < 40) d = Math.min(d, Math.hypot(q.pts[i][0] - x, q.pts[i][1] - z) - q.hw); return d; };
  const walls = [], dirAt = (P, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  for (const D of out) {
    const n = D.pts.length, W = (i) => (D.wid ? D.wid[i] : D.hw); let last = -9; const gap = D.ramp ? 4 : 5; for (let i = 1; i < n - 1; i++) {
      const [dx, dz] = dirAt(D.pts, i), [x, z] = D.pts[i], h = D.alt[i]; if (!(D.br[i] & 1)) continue;
      if (h < 4.4) { const e = W(i) + 1.05; for (const sd of [-1, 1]) walls.push([x - dz * sd * e, z + dx * sd * e, 4.3, 0.3, dx, dz, D.y[i] - 0.35]); D.br[i] |= 128; for (const j of [i - 1, i + 1]) if (D.br[j] & 1 && D.alt[j] >= 4.4) walls.push([x + dx * (j - i) * 3.6, z + dz * (j - i) * 3.6, 0.4, W(i) + 0.6, dx, dz, D.y[i] - 1]); last = i; continue; }
      if (D.ramp && W(i) < RW - 0.2) continue; if (i - last < gap) continue; let ok = !onStreet(x, z, D.ramp ? 3.4 : 4.4); if (ok) for (const e of [-2.4, 2.4]) if (onStreet(x - dz * e, z + dx * e, 1.6)) ok = false; if (ok && D.sky && !D.ramp) { for (const q of out) if (q !== D && !q.ramp) for (let k = 0; k < q.pts.length; k++) if (q.y[k] < D.y[i] - 3 && Math.hypot(q.pts[k][0] - x, q.pts[k][1] - z) < q.hw + 5) ok = false; } if (ok && D.ramp && near(x, z, D) < 2.4 && h > 7.4) ok = false; if (!ok) continue;
      D.br[i] |= 64; last = i; walls.push([x, z, 1.1, D.ramp ? 1 : 1.6, dx, dz, D.y[i] - THICK - 0.4]);
    }
  }
  return { lines: out, walls };
}
