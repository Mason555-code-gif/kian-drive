// How a car gets from 60 km/h to its top speed on a straight, level road, worked out in a moment from the same engine, gears, tyres and air the driving uses.
// Speeds going in and out are metres per second of the simulation.
import { CARS } from '../cars/specs.js';
import { STATS, tuned, gripOf, rating } from '../cars/data.js';
import { Vehicle, V60 } from './physics.js';
import { clamp } from '../math.js';
const G = 9.81, PAD = { ground: () => ({ y: 0, type: 'road', line: -1, rail: 0, lat: 0, hw: 5 }), solids() {} };
// What a car has on the road: its upgrades and its tyres' grip
export const onRoad = (id, mods) => { const s = tuned(id, mods); s.mu = gripOf(id) * 0.93; return s; };
// Speed against time from 60 km/h on: pairs of [seconds since 60, m/s], and the top speed it settles at
function run(id, st) {
  const v = new Vehicle(PAD, CARS.find((c) => c.id === id), st), S = v.S, r = S.tr[1], n = v.rat.length, B = v.cogs, out = [[0, V60]], m = v.m, dt = 0.02; let s = V60, t = 0, e = 0, g = 1, cut = 0, i = 0;
  while (t < 240) {
    const wv = s / r / v.redW; while (e < n - 1 && wv * v.rat[e] > (v.ev ? 0.95 : 0.965)) e++; while (g < n && cut <= 0 && wv * B[g - 1] > (g === 1 ? (v.ev ? 0.95 : 0.965) : g === v.main ? 1.03 : 0.965)) { g++; cut = v.shiftTime; }
    const gr = v.rat[e]; v.boost = st.type === 'turbo' ? 1 : 0; let T = s > v.vmax ? 0 : v.torque(Math.max((s / r) * gr, (st.idle * Math.PI) / 30)) * (cut > 0 ? v.hold : 1); const busy = cut > 0; cut -= dt;
    const down = m * G + v.cl * s * s, a0 = out.a || 0, rear = clamp(1 - st.fw + (a0 * v.cgh) / (G * S.WB), 0.3, 0.95), on = v.fd === 1 ? 1 - rear : v.fd ? 1 : rear, mu = v.mu * (st.grip || 1) * (s < 45 ? st.lg || 1 : 1) * clamp(1 - 0.075 * (down / (m * G) - 1), 0.7, 1.08), F = Math.min((T * gr * v.eff) / r, mu * down * on);
    const a = (F - 0.6 * v.CdA * s * s - 0.011 * down) / m / (1 + (2 * (v.Iw[0] + v.Iw[1]) + Math.min(3.5, gr * gr * (v.ev ? 0.012 : 0.022))) / (m * r * r)); out.a = a; s += a * dt; t += dt; if (++i % 5 === 0) out.push([t, s]); if (!busy && a < 0.003 && t > 3) break;
  }
  out.top = s; return out;
}
// Seconds from 60 km/h until the car is at speed b
function after(R, b) { for (let i = 1; i < R.length; i++) if (R[i][1] >= b) { const [p, q] = [R[i - 1], R[i]]; return p[0] + ((q[0] - p[0]) * (b - p[1])) / (q[1] - p[1] || 1); } return R[R.length - 1][0]; }
const seen = new Map(), runs = new Map(), key = (id, m) => id + (m ? JSON.stringify([m, m.tune]) : '');
// Everything the stats show for a car with these upgrades: what rating() gives, with the top speed it really settles at, and ts, the seconds from 60 km/h to
// within one per cent of it (the last per cent is a slow creep that depends on every breath of wind).
export function perf(id, mods) {
  const k = key(id, mods), old = seen.get(k); if (old) return old; const st = onRoad(id, mods), q = [id, st.ps, st.nm, st.kg, st.grip, st.shift, st.df, st.final].join(); let R = runs.get(q); if (!R) { const L = run(id, st); R = { top: L.top, ts: after(L, V60 + (L.top - V60) * 0.99) }; if (runs.size > 600) runs.delete(runs.keys().next().value); runs.set(q, R); } const plain = mods ? perf(id) : null, top = plain ? (STATS[id].top * R.top) / plain.raw : STATS[id].top;
  const r = { ...rating(id, mods, top), raw: R.top, ts: R.ts }; if (seen.size > 600) seen.delete(seen.keys().next().value); seen.set(k, r); return r;
}
