// The outer island: a banked loop for flat-out driving, and the long bridge that leads there.
// Its land is kept in the rows of the height map that would only hold open sea (z from `cut` on) and shown `shift` metres
// further south, so ground, trees, water and the map all work out there without a second height map.
import { Noise2, clamp, lerp, smooth, rng, hash2 } from '../math.js';
import { HALF, N, CELL, PROP } from './plan.js';

export const ISLE = { cut: 3840, z0: 10240, z1: 11520, shift: 6400, z: 10880, R: 500, HL: 2200, hw: 14, y: 6, bank: 0.19, first: 200, name: 'Velocity Island', loop: 'Velocity Loop', bridge: 'Longreach Bridge' };
export const DEEP = -60, ROW = (ISLE.cut + HALF) / CELL;
// The height-map z for a world z, or null over the open sea in between
export const fold = (z) => (z < ISLE.cut ? z : z < ISLE.z0 ? null : z - ISLE.shift);
const nA = new Noise2(8123), nB = new Noise2(911), DROP = 0.4;
const EDGE = ISLE.z - ISLE.R - ISLE.hw, PAD = { hx: 56, z0: EDGE - 24, z1: EDGE + 1 }; // forecourt where the bridge meets the loop

// ---------------------------------------------------------------- shape
// Road level at a point: lat is metres towards the infield from the middle of the loop, b how steeply it leans there
export function loopAt(x, z) { const { R, HL, hw, y } = ISLE, dz = z - ISLE.z, dx = x - clamp(x, -HL, HL), lat = R - Math.hypot(dx, dz), e = dx ? R * (Math.PI / 2 - Math.abs(Math.atan2(dz, Math.abs(dx)))) : Math.abs(x) - HL, b = ISLE.bank * smooth(-130, 150, e); return { lat, b, y: y + b * (hw - clamp(lat, -hw, hw)) }; }
function natural(x, z) {
  const { R, HL } = ISLE, dz = z - ISLE.z, dx = x - clamp(x, -HL, HL), r = Math.hypot(dx, dz), q = r - R, end = r ? Math.abs(dx) / r : 0, n = nA.fbm(x / 420, z / 420, 3), f = nB.at(x / 90, z / 90), t = q - (72 + 9 * f + 12 * n + 190 * end * end * end);
  if (t > 0) return Math.max(DEEP, -0.3 - t * 0.16 - t * t * 0.0042);
  const u = Math.min(1, -t / 50); if (u < 1) return -0.3 + 2.5 * Math.min(1, u * 1.35) + 3.5 * smooth(0.5, 1, u);
  let h = 5.7 + (1.1 * n + 0.6 * f + 0.4) * smooth(-50, -150, t); const m = smooth(1, 0, Math.hypot((x + 1250) / 820, dz / 340)); if (m) h += Math.pow(m, 1.35) * (24 + 70 * nA.ridged(x / 460 + 5, z / 460, 5));
  const w = smooth(1, 0.7, Math.hypot((x - 1000) / 860, dz / 290) + 0.2 * n + 0.05 * f); return w ? lerp(h, -3.4, w) : h;
}
// Land height and distance to the nearest road edge
export function isleAt(x, z, o = {}) {
  const L = loopAt(x, z); let h = natural(x, z), d = Math.abs(L.lat) - ISLE.hw, y = L.y; const p = Math.max(Math.abs(x) - PAD.hx, PAD.z0 - z, z - PAD.z1); if (p < d) { d = p; y = ISLE.y; }
  if (z < PAD.z0 && Math.abs(x) < 26) h = Math.min(h, ISLE.y - 0.5); y -= DROP; o.d = d; o.h = d <= 7.6 ? y : lerp(h, y, smooth(7.6 + clamp(Math.abs(h - y) * 2.1, 9, 56), 7.6, d)); return o;
}
// Write the island into the height map, and let the city's own sea bed fall away before it starts
export function raiseIsle(H, D) {
  for (let j = (3600 + HALF) / CELL; j < ROW; j++) { const k = 14 * smooth(3600, 3835, j * CELL - HALF); for (let i = 0; i < N; i++) H[j * N + i] = Math.max(DEEP, H[j * N + i] - k); }
  // Deep water by the last row: it is repeated for the open sea beyond
  const o = {}; for (let j = ROW; j < N; j++) for (let i = 0; i < N; i++) { isleAt(i * CELL - HALF, j * CELL - HALF + ISLE.shift, o); const e = smooth(ISLE.z1 - 70, ISLE.z1 - 12, j * CELL - HALF + ISLE.shift); H[j * N + i] = e > 0 && o.h < 0 ? Math.min(o.h, o.h + (DEEP - o.h) * e) : o.h; D[j * N + i] = Math.min(1e4, o.d); }
}
// Woods on the hill, thin groups of trees elsewhere, open grass beside the road
export function paintIsle(bio, H, D) {
  for (let j = ROW; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, x = i * CELL - HALF, z = j * CELL - HALF + ISLE.shift, h = H[k], m = smooth(1, 0.25, Math.hypot((x + 1250) / 820, (z - ISLE.z) / 340)); bio[k * 4 + 1] = 255 * smooth(4.8, 6.4, h) * smooth(24, 60, D[k]) * Math.max(0.8 * m, 0.42 * smooth(0.12, 0.42, nB.fbm(x / 210 + 9, z / 210, 3))); bio[k * 4 + 2] = bio[k * 4 + 3] = 0; }
}

// ---------------------------------------------------------------- roads
const point = (s) => { const { R, HL, z } = ISLE, A = Math.PI * R; s += ISLE.first + HL; const T = 4 * HL + 2 * A; s %= T; if (s < 2 * HL) return [s - HL, z - R]; s -= 2 * HL; if (s < A) return [HL + R * Math.sin(s / R), z - R * Math.cos(s / R)]; s -= A; if (s < 2 * HL) return [HL - s, z + R]; s -= 2 * HL; return [-HL - R * Math.sin(s / R), z + R * Math.cos(s / R)]; };
export function outerRoads(C, at) {
  const { R, HL, hw, z } = ISLE, len = 4 * HL + 2 * Math.PI * R, n = Math.round(len / 8);
  // The loop runs clockwise on the map; +lat is the infield
  const P = [], y = new Float32Array(n), bank = new Float32Array(n), br = new Uint8Array(n); for (let i = 0; i < n; i++) { const p = point((i * len) / n), L = loopAt(p[0], p[1]); P.push(p); bank[i] = -L.b; y[i] = L.y; br[i] = Math.abs(p[0]) < PAD.hx - 4 && p[1] < z ? 0 : 2 | 16; }
  C.lines.push({ cls: 5, own: true, loop: true, closed: true, name: ISLE.loop, pts: P, y, hw, bank, br, race: { surf: 40, fin: 60, sw: 2.6, sy: -0.5, sh: 9, bs: 45, spans: [] } });
  const pad = []; for (let x = -PAD.hx; x <= PAD.hx; x += 8) pad.push([x, (PAD.z0 + PAD.z1) / 2]); C.lines.push({ cls: 6, own: true, loop: true, taxi: true, plain: true, name: ISLE.loop, pts: pad, y: new Float32Array(pad.length).fill(ISLE.y), hw: (PAD.z1 - PAD.z0) / 2, br: new Uint8Array(pad.length) });
  // The bridge leaves the ring highway opposite an avenue and swings gently out and back on its way south
  const J = C.juncs.filter((j) => j.z > 2900).sort((a, b) => Math.abs(a.x - 300) - Math.abs(b.x - 300))[0], za = J.z + 9.5, zb = PAD.z0 + 1, raw = [], S = [0]; for (let k = 0; k <= 4000; k++) { const t = k / 4000, q = Math.sin(Math.PI * t); raw.push([J.x * (1 - t * t * t * (t * (t * 6 - 15) + 10)) + 230 * Math.sin(2 * Math.PI * t) * q * q, lerp(za, zb, t)]); if (k) S.push(S[k - 1] + Math.hypot(raw[k][0] - raw[k - 1][0], raw[k][1] - raw[k - 1][1])); }
  const T = S[4000], m = Math.round(T / 8), B = [], by = new Float32Array(m + 1), bb = new Uint8Array(m + 1), spans = []; let k = 0; for (let i = 0; i <= m; i++) { const s = (i * T) / m; while (k < 3999 && S[k + 1] < s) k++; const f = (s - S[k]) / (S[k + 1] - S[k]); B.push([lerp(raw[k][0], raw[k + 1][0], f), lerp(raw[k][1], raw[k + 1][1], f)]); }
  const hump = [[0.25, 720, 11], [0.5, 1000, 20], [0.75, 720, 11]]; for (let i = 0; i <= m; i++) { const s = (i * T) / m; let v = Math.min(lerp(J.y, 15, smooth(24, 440, s)), lerp(ISLE.y, 15, smooth(T - 40, T - 460, s))); for (const [c, w, a] of hump) { const d = Math.abs(s - c * T) / w; if (d < 1) v += (a * (1 + Math.cos(Math.PI * d))) / 2; } by[i] = v; const [px, pz] = B[i], g = pz < 3600 ? at(px, pz) : pz < ISLE.z0 ? DEEP : isleAt(px, pz).h; if (v - g > 3.4 || g < 0.6) bb[i] = 1; } for (let i = 0; i < 3; i++) bb[i] = bb[m - i] = 0;
  for (const [f, half, side, th, kind, tint] of [[0.25, 44, 20, 86, 'stay', 1], [0.5, 84, 34, 118, 'hang', 1], [0.75, 44, 20, 86, 'stay', 1]]) { const c = Math.round(m * f); spans.push({ a: c - half, b: c + half, t0: c - half + side, t1: c + half - side, th, kind, tint }); }
  const end = { x: 0, y: ISLE.y, z: z - R }; C.lines.push({ cls: 3, own: true, open: true, lit: true, name: ISLE.bridge, bridgeName: ISLE.bridge, pts: B, y: by, hw: 11.5, br: bb, spans, a: J, b: end }); C.outer = [end, { x: HL + R, y: ISLE.y, z }, { x: 0, y: ISLE.y, z: z + R }, { x: -HL - R, y: ISLE.y, z }];
}
// Lamps round the outside, palms on the sand, a grandstand at the line and a few turbines on the hill
export function furnishIsle(C, props, lands) {
  const { R, HL, hw, z: Z } = ISLE, r = rng(5150), L = C.lines.find((l) => l.loop), n = L.pts.length, o = {};
  for (let i = 4; i < n; i += 8) { if (!L.br[i]) continue; const a = L.pts[i], b = L.pts[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), nx = dz / l, nz = -dx / l, x = a[0] + nx * (hw + 1.8), z = a[1] + nz * (hw + 1.8); props.add(PROP.LAMP3, x, L.y[i] - L.bank[i] * hw - 0.4, z, Math.atan2(-nx, -nz), 1.25, 0); }
  let put = 0; for (let k = 0; k < 9000 && put < 420; k++) { const x = lerp(-HL - 760, HL + 760, r()), z = lerp(Z - 640, Z + 640, r()); isleAt(x, z, o); if (o.h < 1.5 || o.h > 5.2 || o.d < 14 || (Math.abs(x) < 60 && z < Z - R) || hash2(Math.floor(x / 120), Math.floor(z / 120), 8) < 0.35) continue; props.add(PROP.PALM, x, o.h - 0.1, z, r() * 6, 0.75 + r() * 0.5, 0); put++; }
  for (let k = 0; k < 6; k++) { const x = -1900 + k * 262, z = Z + 40 - 70 * Math.sin(k * 1.7); props.add(PROP.TURBINE, x, isleAt(x, z).h - 1, z, 0.6, 1, k * 1.3); }
  const line = ISLE.first + 60, y = ISLE.y - DROP; lands.push({ t: 'gantry', x: line, y, z: Z - R, yaw: 0, hw }, { t: 'grandstand', x: line, y, z: Z - R + hw + 20, yaw: Math.PI }, { t: 'grandstand', x: line + 122, y, z: Z - R + hw + 20, yaw: Math.PI }, { t: 'pits', x: line - 118, y, z: Z - R + hw + 22, yaw: Math.PI });
}
