// The jump of the Yangwang U9: an active suspension that squats, then pushes the car off the road with all four wheels at once, keeps it level in the air and catches it on the way down.
import { clamp, sat } from '../math.js';
const G = 9.81, SQUAT = 0.15, PUSH = 0.085;

// Ready, on its wheels and allowed to? Then it goes off.
export function leap(v) {
  const J = v.st.jump; if (!J || v.hop || v.jc < 1 || v.noFly || v.tip || v.R[4] < 0.8 || v.W.filter((w) => w.on).length < 3) return false;
  v.hop = { t: 0, ph: 0, up: Math.sqrt(2 * G * J.h) }; v.jc = 0; return true;
}
// Forces for one physics step. n is the slope of the road below, gap the height of the lowest wheel above it (m).
export function spring(v, F, dt, down, gap) {
  const h = v.hop, m = v.m, n = v.n, R = v.R, vn = v.v[0] * n[0] + v.v[1] * n[1] + v.v[2] * n[2]; h.t += dt; const add = (a) => { for (let i = 0; i < 3; i++) F[i] += m * a * n[i]; };
  if (h.ph === 0) { add(-24 * Math.sin((Math.PI * h.t) / SQUAT)); if (h.t >= SQUAT) { h.ph = 1; h.t = 0; v.sprung = 1; } return; }
  if (h.ph === 1) { add(clamp((h.up - vn) / Math.max(PUSH - h.t, dt * 2), 0, 160) + G); if (h.t >= PUSH) { h.ph = 2; h.t = 0; } return; }
  // In the air: hold the car level, a little nose down on the way down, and turn the nose towards where it is going so that it lands rolling straight. Steering still swings it slightly.
  const hz = Math.hypot(R[6], R[8]) || 1, fx = R[6] / hz, fz = R[8] / hz, k = 0.35 + 0.65 * sat(1 - gap), dip = clamp(-v.v[1] * 0.012, -0.05, 0.07) * sat(gap * 2);
  let dx = n[0] * k + fx * dip, dy = 1, dz = n[2] * k + fz * dip; const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l; const ux = R[3], uy = R[4], uz = R[5];
  v.w[0] += ((uy * dz - uz * dy) * 60 - v.w[0] * 11) * dt; v.w[2] += ((ux * dy - uy * dx) * 60 - v.w[2] * 11) * dt; const sp = Math.hypot(v.v[0], v.v[2]), off = sp > 4 && v.fwd > 0 ? Math.atan2(v.v[0] * fz - v.v[2] * fx, v.v[0] * fx + v.v[2] * fz) : 0; v.w[1] += (off * 3 + v.ds * 0.35 - v.w[1]) * 7 * dt;
  // The legs reach out for the road and take most of the fall out of the landing
  if (vn < -1.3 && gap < 0.06 + 0.07 * -vn && !down) add(clamp((vn * vn - 1.44) / (2 * Math.max(gap, 0.03)), 0, 75) + G);
  if (h.t > 0.12 && down > 2) v.hop = null; else if (h.t > 6) v.hop = null;
}
