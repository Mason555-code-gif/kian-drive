// The live view behind the main menu: slow passes over the sights of Kian, with traffic and people going about their day.
import { wrapPi } from '../math.js';
const SHOTS = [['Arc de Kian', 118, 40, 22, 0.55], ['Kian Tower', 250, 34, 105, 0.5], ['Kian Cathedral', 92, 40, 20, 0.6], ['Glass Pyramid', 92, 34, 6, 0.6], ['Kingsmere Palace', 105, 24, 10, 0.5], ['Union Column', 105, 46, 24, 0.6], ['Marina Wheel', 130, 26, 26, 0.45]];
const LEN = 17;

export class Attract {
  constructor(game) { this.g = game; this.i = 0; this.at = { x: 0, y: 0, z: 0 }; this.on = false; this.t = 0; }
  async start() { const g = this.g; this.on = true; g.jets.off(); this.vis = g.avatar.group.visible; if (g.mode === 'foot') g.avatar.group.visible = false; g.snd.horn(false); g.fade = 0; await this.cut(); }
  // Leave the city view and go back to the player
  async stop() { const g = this.g; if (!this.on) return; this.on = this.busy = false; this.tk = null; g.fadeTo = 0; g.fade = Math.min(g.fade, 0.2); g.hush = true; if (g.mode === 'foot') g.avatar.group.visible = true; g.cam.fov = g.prof.set.fov; g.cam.updateProjectionMatrix(); this.reset(); g.camSnap = true; g.pipe.first = true; g.tick(0.016); await g.settle(); g.camSnap = true; g.pipe.first = true; g.hush = false; g.fadeTo = 1; g.calm = 2500; }
  // Stop at once, when a race takes over from the menu
  quit() { const g = this.g; if (!this.on) return; this.on = this.busy = false; this.tk = null; if (g.mode === 'foot') g.avatar.group.visible = true; g.cam.fov = g.prof.set.fov; g.cam.updateProjectionMatrix(); this.reset(); }
  reset() { const g = this.g; g.traffic.teleported(); g.crowd.peds.length = 0; g.crowd.warm = 0; }
  // Pick the direction with the clearest view of the landmark
  plan([name, r, h, look, sweep]) {
    const g = this.g, s = g.world.sights.find((q) => q.name === name) || { x: 0, z: 0 }, y = g.world.ground(s.x, s.z, 1e4).y; let best = 0, bs = -1; for (let k = 0; k < 16; k++) { const a = (k / 16) * 6.2832; let ok = 0; for (let j = 0; j <= 4; j++) { const b = a + (j / 4 - 0.5) * sweep, cx = s.x + Math.sin(b) * r, cz = s.z + Math.cos(b) * r, cy = Math.max(y, g.world.heightAt(cx, cz)) + h; let c = 1; for (let d = 0; d < 0.72; d += 0.06) { const px = cx + (s.x - cx) * d, pz = cz + (s.z - cz) * d; if (g.solidAt(px, cy + (y + look - cy) * d, pz)) { c = 0; break; } } ok += c; } ok += Math.random() * 0.8 + 0.7 * Math.max(0, Math.cos(wrapPi(a - Math.atan2(g.sky.sunDir.x, g.sky.sunDir.z)) * 0.8)); if (ok > bs) { bs = ok; best = a; } } return { s, y, r, h, look, sweep, a: best };
  }
  async cut() { const g = this.g, tk = (this.tk = Symbol('cut')); g.fadeTo = 0; if (g.fade > 0.05) await new Promise((q) => setTimeout(q, 420)); if (this.tk !== tk || !this.on) return; this.shot = this.plan(SHOTS[this.i++ % SHOTS.length]); const s = this.shot; this.at.x = s.s.x; this.at.z = s.s.z; this.at.y = s.y; this.t = 0; this.dir = this.i % 2 ? 1 : -1; this.reset(); this.place(); this.busy = true; const t0 = performance.now(); while (performance.now() - t0 < 6000) { const p = g.cam.position, n = g.world.stream(p.x, p.z, 10, 0.5), v = g.world.veg.update(g.cam, 8); if (!n && !v && !g.world.wait.size) break; await new Promise((q) => setTimeout(q, 12)); if (this.tk !== tk || !this.on) return; } this.busy = false; g.pipe.first = true; g.fadeTo = 1; }
  place() {
    const g = this.g, s = this.shot, c = g.cam, k = this.t / LEN, a = s.a + (k - 0.5) * s.sweep * this.dir, wide = c.aspect > 1.15; c.position.set(s.s.x + Math.sin(a) * s.r, 0, s.s.z + Math.cos(a) * s.r); c.position.y = Math.max(s.y, g.world.heightAt(c.position.x, c.position.z)) + s.h * (1.12 - 0.24 * k); const fov = wide ? 46 : 62; if (c.fov !== fov) { c.fov = fov; c.updateProjectionMatrix(); }
    const side = wide ? s.r * 0.17 : 0; c.lookAt(s.s.x - Math.cos(a) * side, s.y + s.look, s.s.z + Math.sin(a) * side); c.updateMatrixWorld();
  }
  tick(dt) {
    const g = this.g; if (!this.shot) return; if (!this.busy) { this.t += dt; if (this.t > LEN) { this.cut(); return; } } this.place(); const T = { x: this.at.x, y: this.at.y, z: this.at.z, vx: 0, vz: 0, fx: 0, fz: 1, L: 0.1, W: 0.1 }; g.traffic.own = null; g.traffic.vis = g.crowd.vis = g.seen || (g.seen = (x, z, far) => g.inView(x, z, far)); g.traffic.update(dt, g.t, T); g.crowd.update(dt, T.x, T.z, null, g); g.fx.update(dt, g.lit); g.rain.update(g.wx.rain, [0, 0, 0], g.lit); g.blow([0, 0, 0]);
  }
}
