// The start line of the island loop. Stop in one of the painted boxes behind it and the driver is asked whether to start;
// from the press of the button to the end of one whole lap a clock runs. There is one driver in the city, so it is always a time trial.
import { clamp } from '../math.js';

const BOX = [-12.5, -0.8], STILL = 0.25; // metres from the line to the middle of a car in a box; m/s that count as standing
export class StartLine {
  constructor(game) { this.g = game; this.state = 'off'; this.t = 0; this.wait = 0; this.p = [0, 0]; }
  say(k, v) { this.g.emit('line', k, v); }
  // Where a car is on the loop: metres past the line, sideways, and how well it faces along the lap. Null when it is not on it.
  where(v) {
    const w = this.g.world, c = w.ground(v.p[0], v.p[2], v.p[1]), L = c.line >= 0 && w.lines[c.line]; if (!L || !L.race || !L.closed || v.flying) return null;
    const P = L.p, D = L.len, a = c.i * 4, b = (a + 4) % P.length, s0 = P[a + 3], s1 = b ? P[b + 3] : D, x = P[b] - P[a], z = P[b + 2] - P[a + 2]; let d = (s0 + c.t * (s1 - s0) - L.race.fin + D) % D; if (d > D / 2) d -= D; return { d, D, lat: c.lat || 0, hw: L.hw, face: (v.R[6] * x + v.R[8] * z) / Math.hypot(x, z) };
  }
  boxed(q) { return !!q && q.d > BOX[0] && q.d < BOX[1] && Math.abs(q.lat) < q.hw - 0.5 && q.face > 0.6; }
  tick(dt) {
    const g = this.g, v = g.veh; if (this.state === 'run') { this.run(dt, v); return; } const in1 = !g.race && this.boxed(this.where(v));
    if (this.state === 'ask') { if (!in1 || v.speed > 0.9) { this.state = 'off'; this.wait = 0; this.say('away'); } return; }
    this.wait = in1 && v.speed < STILL ? this.wait + dt : 0; if (this.wait > 0.3) { this.state = 'ask'; this.say('ask'); }
  }
  start() { const v = this.g.veh, q = this.state === 'ask' && v && this.where(v); if (!q) return; this.state = 'run'; this.t = 0; this.v = v; this.d = this.gone = q.d; this.D = q.D; this.out = this.far = 0; this.p = [v.p[0], v.p[2]]; this.say('go'); }
  run(dt, v) {
    const x = v.p[0] - this.p[0], z = v.p[2] - this.p[1], step = Math.hypot(x, z), t0 = this.t; this.p = [v.p[0], v.p[2]]; this.t += dt; if (v !== this.v || step > 60) { this.stop(); return; } // another car, or carried off by the map
    const q = this.where(v); this.out = q ? 0 : this.out + dt; this.far = q ? this.far : this.far + step; if (!q) { if (this.out > 8) this.stop('Time trial ended'); return; }
    let da = q.d - this.d; da -= Math.round(da / this.D) * this.D; this.d = q.d; if (this.far && Math.abs(da) > this.far * 1.1 + 30) { this.stop('Time trial ended, part of the lap was cut'); return; } this.far = 0;
    const g0 = this.gone; this.gone += da; if (this.gone < -60) { this.stop(); return; } if (this.gone < this.D) return;
    this.t = t0 + dt * clamp((this.D - g0) / Math.max(1e-6, da), 0, 1); this.state = 'off'; this.wait = 0; this.say('done', this.t);
  }
  // Out of the car, off to a race or the menu, or off the loop
  stop(why) { const s = this.state; this.state = 'off'; this.wait = 0; this.v = null; if (s !== 'off') this.say('away', why); }
}
