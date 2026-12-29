// Flight on cold gas. Ten nozzles (four at the tail, one under each corner, twin side pipes on each flank) blow nitrogen from high-pressure tanks behind the seats.
// The physics step calls thrust() while the car is up; scan() finds the ground and the flat roofs below it, so it can also set down on a building.
import { clamp, sat, lerp } from '../math.js';

// Highest hover above the ground (m), climb and sink speed, cruising speed without the boost (m/s)
const CEIL = 400, CLIMB = 10, CRUISE = 72;

export function scan(v) {
  const p = v.p, y = p[1] - v.cgh, g = v.world.ground(p[0], p[2], p[1]), fl = g.type === 'water' || g.y < 0 ? Math.max(g.y, 0) : g.y; v.roofs = [];
  if (y - fl > 1.8) v.world.solids(p[0], p[2], v.hl + 1, (k, cx, cz, hx, hz, c, s, top, i) => { if (k === 'b' && !v.roofs.includes(i)) v.roofs.push(i); });
  if (y - fl > 1.8) for (const q of (v.world.venues && v.world.venues.live) || []) { const r = q.room, top = q.y + (q.ceil || 6) + 0.5; if (!r || Math.abs(q.x - p[0]) > 45 || Math.abs(q.z - p[2]) > 45 || y < top - 0.6) continue; const [X, Z] = v.world.venues.at(q, (r[0] + r[1]) / 2, (r[2] + r[3]) / 2); v.roofs.push([X, Z, (r[1] - r[0]) / 2, (r[3] - r[2]) / 2, q.c, -q.s, top]); }
  const rf = roof(v, p[0], p[2]); v.high = y - Math.max(fl, rf); v.upon = rf > fl && !v.flying; return v.high;
}
// Height of the roof at a point, or far below everything
export function roof(v, x, z) { let t = -1e4; for (const q of v.roofs) { if (typeof q === 'number') { t = Math.max(t, v.world.roofAt(q, x, z, v.p[1] - v.cgh + 0.9)); continue; } const [cx, cz, hx, hz, c, s, top] = q; const dx = x - cx, dz = z - cz; if (top > t && (hz < 0 ? dx * dx + dz * dz < hx * hx : Math.abs(dx * c + dz * s) < hx && Math.abs(-dx * s + dz * c) < hz)) t = top; } return t; }

// Forces for one physics step, and the turning that keeps the car level, banks it into corners and dips the nose to speed up.
export function thrust(v, F, dt) {
  const I = v.in, R = v.R, m = v.m, hz = Math.hypot(R[6], R[8]) || 1, fx = R[6] / hz, fz = R[8] / hz, vf = v.v[0] * fx + v.v[2] * fz, vs = v.v[0] * fz - v.v[2] * fx, vy = v.v[1], h = v.high;
  let ty = I.lift > 0 ? CLIMB : I.lift < 0 ? -CLIMB : v.sink ? -1.2 : 0; // an empty tank only takes the boost away: up and down still work, and it settles slowly when neither is held
  if (ty < 0) ty = Math.max(ty, -(0.8 + Math.max(0, h) * 1.2)); ty = Math.min(ty, (CEIL - h) * 0.5);
  const ay = clamp((ty - vy) * 3.6, -14, 13), go = Math.max(I.thr, v.nosOn), af = I.brk > 0.05 ? (vf > 0.5 ? -15 * I.brk : clamp((-10 * I.brk - vf) * 1.5, -7, 7)) : go > 0.05 ? 11 * go * sat((CRUISE - vf) / 8) : -vf * 0.3, as = clamp(-vs * 2.4, -20, 20);
  F[0] += m * (fx * af + fz * as); F[1] += m * (9.81 + ay); F[2] += m * (fz * af - fx * as);
  const yr = v.ds * lerp(1.5, 0.75, sat(Math.abs(vf) / 60)), bank = clamp((yr * Math.max(vf, 0)) / 15 + v.ds * 0.08, -0.62, 0.62), dip = clamp(af * 0.012 + v.nosOn * 0.05 - vy * 0.014, -0.28, 0.28), l = Math.hypot(bank, 1, dip);
  const dx = (fz * bank + fx * dip) / l, dy = 1 / l, dz = (-fx * bank + fz * dip) / l, ux = R[3], uy = R[4], uz = R[5]; // where the roof should point, and where it does
  v.w[0] += ((uy * dz - uz * dy) * 20 - v.w[0] * 7) * dt; v.w[2] += ((ux * dy - uy * dx) * 20 - v.w[2] * 7) * dt; v.w[1] += (yr - v.w[1]) * 6 * dt;
  v.jet = { up: sat(0.42 + ay / 22), back: Math.max(v.nosOn * (1 + 0.5 * v.ult), sat(af / 11) * 0.5), front: sat(-af / 15) * (I.brk > 0.05 ? 1 : 0.2), side: clamp(v.ds + as * 0.03, -1, 1) };
}
