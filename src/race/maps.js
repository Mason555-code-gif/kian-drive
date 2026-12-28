// The racing maps: four places, three roads each. Everything here is plain data plus the maths that turns corner points into a road.
// Points are [x, z, height, corner radius]. x runs east, z runs south, metres. A null height follows the land.
import { clamp, lerp } from '../math.js';

export const STEP = 4; // spacing of road samples
export const START = 60; // the start line sits this far along every road

export const MAPS = {
  tokyo: {
    name: 'Tokyo', when: 'Night', line: 'Elevated expressways, neon and the bay', hour: 21.6, weather: 'race', wet: 0.38, clouds: 0.35, fog: 1.15, glow: [0.0075, 0.0052, 0.0066], grade: { shade: [-0.002, 0.001, 0.012], tone: [1.05, 0.99, 0.95], sat: 1.14, con: 0.3 }, air: 1.15, neon: 0.8, surf: 40, flow: 1, sound: 1,
    tracks: [
      { id: 'inner', name: 'Inner Circle', kind: 'loop', hw: 6.4, r: 150, sm: 34, level: 2, about: 'A tight ring of two-lane expressway between the towers. Constant corners, no room for mistakes.',
        p: [[430, -1010, 15], [380, -1420, 12, 120], [40, -1640, 11, 170], [-330, -1560, 14, 110], [-700, -1790, 17, 130], [-1180, -1830, 19, 140], [-1560, -1500, 17, 150], [-1490, -1060, 13, 120], [-1760, -700, 15, 120], [-1620, -260, 20, 150], [-1130, -90, 22, 130], [-860, -330, 18, 90], [-420, -250, 14, 100], [-130, 70, 16, 120], [330, -60, 19, 130], [560, -520, 18, 160]] },
      { id: 'bayshore', name: 'Bayshore Sprint', kind: 'sprint', hw: 8.8, r: 900, sm: 90, level: 1, about: 'Four lanes wide and almost straight, island to island across the bay. Top speed decides it.',
        p: [[-4250, 3560, 16], [-3300, 3120, 16], [-2450, 2960, 24], [-1800, 2800, 46], [-1050, 2700, 26], [-300, 2330, 16], [500, 2150, 15], [1250, 2330, 34], [2000, 2450, 18], [2850, 2560, 26], [3620, 2350, 18, 520], [4100, 1700, 16, 520], [4180, 800, 15, 700], [3900, -150, 15]], spans: [{ near: [-1800, 2800], len: 900, kind: 'susp', tint: 1, tower: 66 }] },
      { id: 'rainbow', name: 'Rainbow Run', kind: 'sprint', hw: 7.4, r: 240, sm: 40, level: 3, about: 'Out of the skyscraper district, up the spiral and over the white bridge to the waterfront.',
        p: [[-2720, -2360, 16], [-2380, -1980, 17, 200], [-2470, -1540, 20, 170], [-2050, -1180, 18, 170], [-2080, -720, 15, 160], [-1600, -420, 14, 170], [-1330, 40, 16, 150], [-830, 150, 18, 150], [-520, 450, 20, 140], [-190, 480, 22, 105], [-60, 250, 28, 105], [-280, 120, 34, 105], [-420, 330, 40, 105], [-260, 560, 46, 120], [60, 850, 53, 260], [340, 1420, 50, 500], [560, 1880, 30, 260], [1000, 2030, 16, 170], [1080, 2380, 13, 130], [640, 2520, 12, 170], [150, 2330, 12, 170], [-330, 2360, 12]], spans: [{ near: [200, 1130], len: 760, kind: 'susp', tint: 1, tower: 62 }] },
    ],
  },
  shanghai: {
    name: 'Shanghai', when: 'Night', line: 'River bridges and the tallest skyline in the game', hour: 20.9, weather: 'race', wet: 0.3, clouds: 0.3, fog: 1.35, glow: [0.0062, 0.0048, 0.0092], grade: { shade: [0.002, -0.001, 0.016], tone: [1.02, 0.98, 1.04], sat: 1.18, con: 0.28 }, air: 1.2, neon: 1.5, surf: 40, flow: 1, sound: 1,
    tracks: [
      { id: 'twin', name: 'Twin Bridges', kind: 'loop', hw: 7.4, r: 260, sm: 50, level: 2, about: 'A lap around the river: over the north bridge, down the old bank, back over the south bridge.',
        p: [[1660, -500, 15], [1420, -1010, 17, 260], [820, -1290, 34], [-330, -1330, 48, 900], [-1020, -1300, 26, 260], [-1310, -850, 15, 230], [-1180, -300, 14, 260], [-1330, 260, 15, 220], [-1040, 760, 18, 240], [-430, 1110, 34, 400], [480, 1240, 48, 900], [1180, 1130, 26, 260], [1540, 640, 15, 240], [1420, 90, 14, 220]], spans: [{ near: [-360, -1330], len: 760, kind: 'stay', tint: 2, tower: 118 }, { near: [470, 1240], len: 760, kind: 'stay', tint: 3, tower: 118 }] },
      { id: 'spiral', name: 'Dragon Spiral', kind: 'sprint', hw: 6.8, r: 220, sm: 34, level: 3, about: 'Along the old riverfront, twice around the spiral ramp, then flat out over the river to the towers.',
        p: [[-1080, -2360, 14], [-900, -1850, 14, 260], [-740, -1300, 15, 260], [-540, -800, 14, 240], [-330, -330, 15, 240], [-60, 60, 15, 240], [-40, 520, 14, 230], [-220, 900, 15, 200], [-430, 1190, 16, 98], [-300, 1420, 20, 98], [-130, 1330, 24, 98], [-190, 1130, 28, 98], [-420, 1130, 32, 112], [-470, 1400, 37, 118], [-230, 1540, 42, 118], [60, 1340, 47, 200], [560, 1280, 49, 900], [1080, 1200, 30, 260], [1420, 800, 16, 230], [1280, 330, 14, 200], [1560, -60, 15, 200], [1380, -520, 15, 210], [820, -760, 15]], spans: [{ near: [560, 1290], len: 720, kind: 'stay', tint: 3, tower: 118 }] },
      { id: 'elevated', name: 'Blue Line', kind: 'sprint', hw: 7.8, r: 420, sm: 60, level: 1, about: 'The long blue-lit expressway from the western suburbs to the first bend of the riverfront.',
        p: [[-4520, 1420, 13], [-3950, 1000, 15, 420], [-3300, 940, 17, 400], [-2820, 480, 14, 380], [-2200, 520, 19, 380], [-1700, 140, 15, 360], [-1150, 230, 22, 360], [-720, -60, 18, 260], [-400, -160, 15, 170], [-370, -560, 13, 190], [-620, -1050, 13, 260], [-800, -1700, 14, 300], [-1050, -2300, 14]] },
    ],
  },
  sanfran: {
    name: 'San Francisco', when: 'Morning', line: 'The Golden Gate, the hills and the waterfront', hour: 8.15, weather: 'race', wet: 0, clouds: 0.34, fog: 1.7, glow: [0, 0, 0], grade: { shade: [-0.003, 0.001, 0.009], tone: [1.05, 1.0, 0.92], sat: 1.12, con: 0.2 }, air: 1.5, tint: [1.35, 1.12, 0.92, 0], town: 0.9, surf: 41, flow: 0, sound: 0.6,
    tracks: [
      { id: 'gate', name: 'Golden Gate', kind: 'sprint', hw: 7, r: 260, sm: 46, level: 1, about: 'Headland curves with the bridge in view, then straight across it and down to the marina.',
        p: [[-620, -4060, 128], [-1050, -3960, 140, 240], [-1260, -3620, 146, 180], [-1640, -3560, 134, 190], [-1820, -3870, 118, 180], [-2260, -3840, 100, 190], [-2420, -3420, 84, 210], [-2060, -3020, 68, 240], [-2000, -2550, 60, 500], [-1960, -1360, 60, 500], [-1870, -1060, 47, 200], [-1540, -880, 34, 190], [-1330, -1090, 21, 150], [-930, -1130, 9, 220], [-420, -1236, 6.2, 260], [150, -1190, 6.2, 260], [640, -1262, 6.2]], spans: [{ near: [-1980, -1960], len: 1230, kind: 'susp', tint: 0, tower: 78 }] },
      { id: 'hills', name: 'Hill Jumps', kind: 'loop', hw: 7, r: 17, sm: 0, street: true, level: 3, about: 'A walled circuit on the steepest streets in town. Every crossing is a ramp.',
        p: [[300, -600, null], [1500, -600, null], [1500, -200, null], [2100, -200, null], [2100, 400, null], [1200, 400, null], [1200, 100, null], [300, 100, null]] },
      { id: 'crooked', name: 'Crooked Street', kind: 'sprint', hw: 6.2, r: 90, sm: 0, street: true, level: 2, about: 'Piers first, then up to the famous crooked street and down through downtown.',
        p: [[2440, 760, null], [2500, 260, null, 260], [2470, -280, null, 260], [2310, -800, null, 200], [1900, -1190, null, 170], [1360, -1262, null, 160], [900, -1240, null, 20], [900, -800, null, 18], [1018, -800, null, 13], [1018, -742, null, 13], [1044, -742, null, 13], [1044, -800, null, 13], [1070, -800, null, 13], [1070, -742, null, 13], [1096, -742, null, 13], [1096, -800, null, 13], [1122, -800, null, 13], [1122, -742, null, 13], [1148, -742, null, 13], [1148, -800, null, 13], [1650, -800, null, 18], [1650, -300, null, 18], [1950, -300, null, 18], [1950, 200, null, 18], [1650, 200, null, 18], [1650, 900, null]] },
    ],
  },
  swiss: {
    name: 'Swiss Alps', when: 'Afternoon', line: 'Village, lake and a snowy pass in bright sun', hour: 14.3, weather: 'race', wet: 0, clouds: 0.22, fog: 0.62, glow: [0, 0, 0], grade: { shade: [-0.006, -0.001, 0.012], tone: [1.035, 1.0, 0.96], sat: 1.16, con: 0.24 }, air: 0.5, tint: [0.92, 1.5, 0.8, 95], dry: true, surf: 42, flow: 0, sound: 0,
    tracks: [
      { id: 'lake', name: 'Lake Loop', kind: 'loop', hw: 5.4, r: 210, sm: 44, level: 1, about: 'Fast country road through the village and around the lake.',
        p: [[960, 1700, 148], [560, 1400, 153, 200], [40, 1450, 158, 220], [-420, 1240, 164, 200], [-980, 1420, 153, 230], [-1560, 1360, 160, 230], [-2160, 1520, 150, 220], [-2560, 1880, 151, 230], [-2480, 2420, 156, 200], [-2010, 2700, 168, 180], [-1500, 2580, 158, 170], [-1040, 2760, 170, 170], [-540, 2620, 160, 170], [-60, 2760, 168, 170], [330, 2480, 154, 170], [860, 2380, 149, 190], [1240, 2060, 148, 200]] },
      { id: 'climb', name: 'Summit Climb', kind: 'sprint', hw: 5, r: 150, sm: 26, level: 3, about: 'From the village up a wall of hairpins to the snow at the top of the pass.',
        p: [[560, 1330, 152], [120, 1180, 160, 150], [-170, 940, 172, 130], [30, 690, 190, 110], [390, 590, 206, 60],
          ...[...Array(8)].flatMap((_, k) => { const z = 500 - k * 50, a = 400, b = 130, y = 218 + k * 19; return k % 2 ? [[b, z, y, 24.5], [a, z, y + 15, 24.5]] : [[a, z, y, 24.5], [b, z, y + 15, 24.5]]; }),
          [560, 90, 374, 60], [540, -230, 394, 90], [220, -400, 416, 100], [-120, -420, 436, 80], [-260, -700, 456, 90], [40, -940, 476, 100], [240, -1240, 494, 120], [-10, -1560, 512, 130], [-160, -1900, 528, 130], [90, -2220, 544, 140], [60, -2600, 558, 160], [0, -3150, 566]] },
      { id: 'descent', name: 'Glacier Descent', kind: 'sprint', hw: 5.2, r: 170, sm: 34, level: 2, about: 'Down from the pass in long sweeping bends. The brakes decide this one.',
        p: [[330, -2560, 552], [760, -2500, 543, 170], [1130, -2570, 530, 170], [1530, -2290, 508, 150], [1440, -1840, 484, 140], [1850, -1500, 462, 160], [2440, -1540, 438, 110], [2620, -1310, 424, 90], [2330, -1130, 408, 90], [2020, -820, 388, 110], [2350, -520, 364, 120], [2900, -560, 338, 100], [3090, -330, 322, 90], [2780, -120, 303, 110], [2330, 60, 281, 110], [2420, 420, 256, 120], [2950, 560, 229, 130], [3120, 960, 205, 130], [2680, 1230, 184, 140], [2160, 1080, 170, 130], [1790, 1340, 158, 140], [1560, 1640, 151]] },
    ],
  },
};
for (const k in MAPS) { MAPS[k].id = k; MAPS[k].tracks.forEach((t, i) => { t.map = k; t.key = `${k}-${t.id}`; t.i = i; }); }
export const trackOf = (key) => { for (const k in MAPS) for (const t of MAPS[k].tracks) if (t.key === key) return t; return null; };

// Straights joined by arcs, sampled every metre: {p: [[x, z]...], at: arc length of each corner point}
function fillet(T) {
  const P = T.p, n = P.length, C = T.kind === 'loop', out = [], mark = new Array(n).fill(0); let s = 0; const add = (x, z) => { const l = out[out.length - 1]; if (l) { const d = Math.hypot(x - l[0], z - l[1]); if (d < 1e-3) return; s += d; } out.push([x, z]); };
  const arc = P.map((q, i) => { if (!C && (i === 0 || i === n - 1)) return null; const a = P[(i + n - 1) % n], b = P[(i + 1) % n], ux = a[0] - q[0], uz = a[1] - q[1], vx = b[0] - q[0], vz = b[1] - q[1], lu = Math.hypot(ux, uz), lv = Math.hypot(vx, vz), th = Math.PI - Math.acos(clamp((ux * vx + uz * vz) / (lu * lv), -1, 1)); if (th < 0.004) return null; const ea = !C && i === 1 ? 0.96 : 0.499, eb = !C && i === n - 2 ? 0.96 : 0.499, t = Math.min((q[3] || T.r) * Math.tan(th / 2), lu * ea, lv * eb); return { t, r: t / Math.tan(th / 2), th, a: [q[0] + (ux / lu) * t, q[1] + (uz / lu) * t], b: [q[0] + (vx / lv) * t, q[1] + (vz / lv) * t], q }; });
  const line = (x1, z1) => { const [x0, z0] = out[out.length - 1], d = Math.hypot(x1 - x0, z1 - z0), k = Math.max(1, Math.round(d)); for (let i = 1; i <= k; i++) add(lerp(x0, x1, i / k), lerp(z0, z1, i / k)); };
  const first = C ? (arc[0] ? arc[0].b : P[0]) : P[0]; add(first[0], first[1]); mark[0] = 0;
  for (let k = 1; k <= (C ? n : n - 1); k++) {
    const i = k % n, A = arc[i]; if (!A) { line(P[i][0], P[i][1]); mark[i] = s; continue; } line(A.a[0], A.a[1]);
    // The arc's centre lies along the bisector; walk round it
    const bx = (A.a[0] + A.b[0]) / 2 - A.q[0], bz = (A.a[1] + A.b[1]) / 2 - A.q[1], bl = Math.hypot(bx, bz), cd = Math.hypot(A.t, A.r), cx = A.q[0] + (bx / bl) * cd, cz = A.q[1] + (bz / bl) * cd; const a0 = Math.atan2(A.a[1] - cz, A.a[0] - cx); let da = Math.atan2(A.b[1] - cz, A.b[0] - cx) - a0; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2; const m = Math.max(4, Math.ceil(Math.abs(da) * A.r)), s0 = s; for (let j = 1; j <= m; j++) add(cx + Math.cos(a0 + (da * j) / m) * A.r, cz + Math.sin(a0 + (da * j) / m) * A.r); mark[i] = (s0 + s) / 2;
  }
  if (C) { mark[0] = arc[0] ? s - (arc[0].r * arc[0].th) / 2 : 0; const a = out[0], b = out[out.length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.5) out.pop(); }
  return { p: out, mark, len: s };
}
const blur = (A, sig, C) => { if (sig < 0.5) return A; const n = A.length, R = Math.ceil(sig * 2.6), K = []; let sum = 0; for (let i = -R; i <= R; i++) { const k = Math.exp((-i * i) / (2 * sig * sig)); K.push(k); sum += k; } const o = new Float64Array(n); for (let i = 0; i < n; i++) { let v = 0; for (let j = -R; j <= R; j++) { let q = i + j, a; if (C) a = A[(q + n * 4) % n]; else if (q < 0) a = 2 * A[0] - A[Math.min(n - 1, -q)]; else if (q >= n) a = 2 * A[n - 1] - A[Math.max(0, 2 * n - 2 - q)]; else a = A[q]; v += a * K[j + R]; } o[i] = v / sum; } return o; };
// A track as evenly spaced samples. land(x, z) gives the ground where a point has no height of its own.
export function path(T, land = null, exact = null) {
  const F = fillet(T), C = T.kind === 'loop', m = F.p.length; let X = blur(F.p.map((q) => q[0]), T.street ? 2 : 5, C), Z = blur(F.p.map((q) => q[1]), T.street ? 2 : 5, C);
  const S = [0]; for (let i = 1; i < m; i++) S.push(S[i - 1] + Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1])); const len = S[m - 1] + (C ? Math.hypot(X[0] - X[m - 1], Z[0] - Z[m - 1]) : 0), n = Math.round(len / STEP) + (C ? 0 : 1), st = len / (C ? n : n - 1);
  // heights: straight between corner points, then smoothed
  const A = T.p.map((q, i) => [F.mark[i] / F.len, q[2] ?? (land ? land(q[0], q[1]) : 0)]).sort((a, b) => a[0] - b[0]), hy = (t) => { if (C) { if (t < A[0][0]) return lerp(A[A.length - 1][1], A[0][1], (t + 1 - A[A.length - 1][0]) / (A[0][0] + 1 - A[A.length - 1][0])); if (t >= A[A.length - 1][0]) return lerp(A[A.length - 1][1], A[0][1], (t - A[A.length - 1][0]) / (A[0][0] + 1 - A[A.length - 1][0])); } let i = 0; while (i < A.length - 2 && t > A[i + 1][0]) i++; return lerp(A[i][1], A[i + 1][1], clamp((t - A[i][0]) / Math.max(1e-6, A[i + 1][0] - A[i][0]), 0, 1)); };
  const x = new Float64Array(n), z = new Float64Array(n), s = new Float64Array(n); let y = new Float64Array(n), k = 0; for (let i = 0; i < n; i++) { const q = Math.min(i * st, len - 1e-6); while (k < m - 1 && S[k + 1] <= q) k++; const e = k + 1 < m ? S[k + 1] : len, t = (q - S[k]) / Math.max(1e-6, e - S[k]), j = (k + 1) % m; x[i] = lerp(X[k], k + 1 < m || C ? X[j] : X[k], t); z[i] = lerp(Z[k], k + 1 < m || C ? Z[j] : Z[k], t); s[i] = i * st; y[i] = hy(q / len); }
  if (exact) { for (let i = 0; i < n; i++) y[i] = exact(x[i], z[i], y[i]); if (T.street) y = blur(y, 1, C); } else y = blur(y, (T.sm || 20) / st, C);
  return { x, y, z, s, n, len, closed: C, step: st, hw: T.hw };
}
// Where the clock starts and stops, measured along the road
export const race = (L) => (L.closed ? { from: START, dist: L.len } : { from: START, dist: L.len - START - 130 });
