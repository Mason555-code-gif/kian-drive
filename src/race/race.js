// A time trial: loads the map, runs the countdown and the clock, watches the road and keeps the ghost of the best run.
import * as THREE from 'three';
import { G, geom } from '../gfx/core.js';
import { Car } from '../cars/car.js';
import { Vehicle } from '../game/physics.js';
import { RaceWorld } from './world.js';
import { Flow } from './flow.js';
import { MAPS } from './maps.js';
import { clamp, lerp, wrapPi } from '../math.js';

const HZ = 10, SPLITS = [0.25, 0.5, 0.75], REWARD = [2500, 6000]; // finishing, new best
export const LOANS = ['r34', 'gt3rs', 'supra', 'c8'];
export const clock = (t) => { if (!Number.isFinite(t)) return '--:--.---'; const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? '0' : ''}${(Math.floor(s * 1000) / 1000).toFixed(3)}`; };
export const gapText = (d) => `${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(3)}`;

// Ghosts live on the device: position and heading ten times a second, packed small
const GK = (k) => `kian-ghost-${k}`;
const pack = (R) => { const a = new Int16Array(R.length); for (let i = 0; i < R.length; i += 4) { a[i] = R[i] * 5; a[i + 1] = R[i + 1] * 40; a[i + 2] = R[i + 2] * 5; a[i + 3] = (wrapPi(R[i + 3]) / Math.PI) * 32000; } const b = new Uint8Array(a.buffer); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
const unpack = (s) => { const q = atob(s), b = new Uint8Array(q.length); for (let i = 0; i < q.length; i++) b[i] = q.charCodeAt(i); const a = new Int16Array(b.buffer), R = new Float32Array(a.length); for (let i = 0; i < a.length; i += 4) { R[i] = a[i] / 5; R[i + 1] = a[i + 1] / 40; R[i + 2] = a[i + 2] / 5; R[i + 3] = (a[i + 3] / 32000) * Math.PI; } return R; };

export class Race {
  constructor(game) { this.g = game; this.on = false; this.lock = true; this.state = 'off'; }
  say(...a) { this.g.emit('race', ...a); }
  // entry: {uid, id, mods, look}. The city keeps its place until leave().
  async enter(track, entry, progress) {
    const g = this.g, M = MAPS[track.map]; this.T = track; this.M = M; this.entry = entry; this.on = true; this.state = 'load'; this.key = track.key; g.hush = true;
    if (!this.city) { const c = { world: g.world, traffic: g.traffic, car: g.car, veh: g.veh, entry: g.entry, mode: g.mode, hour: g.hour, wx: { ...g.wx }, me: { ...g.me }, yaw: g.yaw, safe: g.safe, lights: g.lights }; if (g.mode === 'drive') g.leave(true); this.city = c; if (c.car) c.car.group.visible = false; g.crowd.root.visible = false; if (g.show) for (const q of g.show.cars) q.group.visible = false; if (g.debris) { for (const d of g.debris) g.scene.remove(d.m); g.debris.length = 0; } c.world.rest(true); c.world.venues.near = null; }
    this.wipe(); progress(0.02, 'Leaving the city'); const w = (this.world = new RaceWorld(this.city.world, track.map, track.id)); await w.load((f) => progress(0.03 + f * 0.37, f < 0.45 ? 'Shaping the land' : f < 0.65 ? 'Laying the road' : 'Raising the buildings')); if (w.dead) return false;
    g.world = w; g.race = this; this.flow = new Flow(this.city.traffic.fleet, w, M.flow); g.traffic = this.flow; const t = M.tint || [1, 1, 1, 0]; G.uTint.value.set(...t); G.uTown.value = M.town ?? 0.85; G.uGlow.value.set(...M.glow); G.uNeon.value = M.neon || 0; g.wx = { oc: 0, cl: M.clouds, wet: M.wet, rain: 0 }; g.hour = M.hour; g.lights = null; g.applyQ();
    progress(0.42, 'Bringing the car'); const car = await Car.build(g.factory, entry.id, entry.look); if (!this.on) { car.dispose(); return false; } this.fit(car, entry);
    this.road = w.lines[0]; this.start = w.P.race.from; this.dist = w.P.race.dist; this.path(); this.grid(); g.env(0, true); g.enter(); g.engineOn = 1; g.blend = 1; g.camSnap = true; g.bindProbe(); await this.loadGhost(); g.tick(0.016); progress(0.5, 'Loading the roadside'); await g.settle((f) => progress(0.5 + f * 0.42, 'Loading the roadside')); progress(0.94, 'Warming up the lights'); try { await g.r.compileAsync(g.scene, g.cam); } catch { /* compiled on first use instead */ } g.pipe.first = true; g.draw(0.016); progress(1, 'Ready'); return true;
  }
  fit(car, entry) { const g = this.g; this.entry = g.entry = entry; g.car = car; g.scene.add(car.group); g.veh = new Vehicle(this.world, car.S, g.stat(entry)); g.assist(); g.veh.onKnock = (pool, i, vel, at) => g.knock(pool, i, vel, at); g.carAudio(); }
  // The same race again in another car, or in this one after a visit to the mod shop
  async swap(entry) {
    const g = this.g; this.state = 'grid'; this.lock = true; g.hush = true; const car = await Car.build(g.factory, entry.id, entry.look); if (!this.on) { car.dispose(); return false; }
    if (g.mode === 'drive') g.leave(true); g.scene.remove(g.car.group); g.car.dispose(); this.fit(car, entry); await this.loadGhost(); if (!this.on) return false; this.grid(); g.enter(); g.engineOn = 1; g.blend = 1; g.camSnap = true; g.bindProbe(); try { await g.r.compileAsync(g.scene, g.cam); } catch { /* compiled on first use instead */ } g.pipe.first = true; return this.on;
  }
  // Have parts been fitted or tuning changed since this run started?
  get changed() { return !!this.entry && JSON.stringify(this.entry.mods) !== this.fitted; }
  // Remove this race's own things, keep the city aside
  wipe() { const g = this.g; if (this.ghost) { g.scene.remove(this.ghost); this.ghost.geometry.dispose(); this.ghost = null; } if (g.race) { if (g.mode === 'drive') g.leave(true); g.scene.remove(g.car.group); g.car.dispose(); if (g.debris) { for (const d of g.debris) g.scene.remove(d.m); g.debris.length = 0; } g.car = g.veh = g.entry = null; } if (this.world) { this.world.dispose(); this.world = null; } g.skids.al.array.fill(0); g.skids.al.clearUpdateRanges(); g.skids.al.needsUpdate = true; g.skids.last.fill(null); this.best = null; }
  // Back to the city, everything where it was
  leave() {
    const g = this.g, c = this.city; this.on = false; this.state = 'off'; this.wipe(); g.race = null; if (!c) return; this.city = null; g.world = c.world; g.traffic = c.traffic; g.car = c.car; g.veh = c.veh; g.entry = c.entry; g.hour = c.hour; g.wx = c.wx; Object.assign(g.me, c.me); g.yaw = c.yaw; g.safe = c.safe; g.lights = c.lights; G.uTint.value.set(1, 1, 1, 0); G.uTown.value = 0.55; G.uGlow.value.set(0, 0, 0); G.uNeon.value = 0.3; c.world.rest(false); g.crowd.root.visible = true; if (g.show) for (const q of g.show.cars) q.group.visible = true; if (c.car) c.car.group.visible = true; g.applyQ(); if (c.entry) g.retune(c.entry); if (c.mode === 'drive' && c.car) g.enter(); else { g.mode = 'foot'; g.scene.add(g.avatar.group); g.avatar.group.scale.setScalar(1); if (g.car) g.carAudio(); else g.snd.engine(null); } g.env(0, true); g.lastPlace = null; g.camSnap = true; g.pipe.first = true;
  }

  // ---------------------------------------------------------------- the road
  path() { const P = this.road.p, n = P.length / 4; this.n = n; this.hint = Math.round(this.start / this.road.step); }
  // Nearest place on the road, searched only close to the last one so a short cut never counts
  find(x, z, wide = 16) { const P = this.road.p, n = this.n, C = this.road.closed; let bd = 1e18, bs = 0, bi = this.hint, bl = 0; for (let k = -wide; k <= wide; k++) { let i = this.hint + k; if (C) i = (i + n) % n; else if (i < 0 || i > n - 2) continue; const a = i * 4, b = ((i + 1) % n) * 4, dx = P[b] - P[a], dz = P[b + 2] - P[a + 2], l2 = dx * dx + dz * dz, t = clamp(((x - P[a]) * dx + (z - P[a + 2]) * dz) / l2, 0, 1), ex = x - P[a] - dx * t, ez = z - P[a + 2] - dz * t, d = ex * ex + ez * ez; if (d < bd) { bd = d; bi = i; bs = (i + t) * this.road.step; bl = (ex * -dz + ez * dx) / Math.sqrt(l2); } } this.hint = bi; return { s: bs, d: Math.sqrt(bd), lat: bl, i: bi }; }
  // How far the ghost has come, followed the same way as the player
  along(x, z) { const own = this.hint; this.hint = this.gHint ?? Math.round(this.start / this.road.step); const q = this.find(x, z, 10); this.gHint = this.hint; this.hint = own; let d = q.s - (this.gS ?? this.start - 9); if (this.road.closed) d -= Math.round(d / this.road.len) * this.road.len; this.gS = q.s; return (this.gRun = (this.gRun ?? -9) + d); }
  at(s, lat = 0) { return Flow.prototype.pt.call({ road: this.road }, s, lat, []); }
  // Onto the start line, engine running
  grid() {
    const g = this.g, p = this.at(this.start - 9); this.hint = Math.round((this.start - 9) / this.road.step); g.veh.place(p[0], p[2], Math.atan2(p[3], p[4]), p[1]); g.veh.nos = 1; g.car.pose(g.veh); g.ox = g.oy = 0; g.skids.last.fill(null); this.flow.reset(); this.s = this.start - 9; this.run = -9; this.top = -9; this.t = 0; this.lock = true; this.count = 0; this.gHint = this.gS = this.gRun = this.gk = undefined; this.splits = []; this.rec = []; this.recT = 0; this.wrong = this.lost = 0; this.state = 'grid'; this.done = null; this.speed = 0; this.fitted = JSON.stringify(this.entry.mods); this.flow.update(0.001, 0, this.start); this.showGhost(0); g.camSnap = true; g.pipe.first = true; g.nmC = null; g.drift = null;
  }
  // Countdown from three
  go() { this.state = 'count'; this.count = 3.6; this.say('count', 3); this.shown = 3; this.g.snd.beep(0); this.g.hush = false; this.g.calm = 2500; }
  // A new best becomes the ghost of the next run
  async restart() { this.state = 'grid'; await this.loadGhost(); this.grid(); this.go(); }
  // Called by the game every frame while a race is loaded
  tick(dt) {
    const g = this.g, v = g.veh;
    if (this.state === 'count') { this.count -= dt; const n = Math.ceil(this.count - 0.6); if (n !== this.shown) { this.shown = n; this.say('count', Math.max(0, n)); g.snd.beep(n > 0 ? 0 : 1); } if (n <= 0) { this.state = 'run'; this.lock = false; this.count = 0; this.flow.reset(); } }
    const t0 = this.t; if (this.state === 'run') this.t += dt; if (this.state === 'run' || this.state === 'end') { this.flow.update(dt, this.state === 'run' ? this.t : (this.after = (this.after || this.t) + dt), this.s); }
    const q = this.find(v.p[0], v.p[2]), len = this.road.len; let ds = q.s - this.s; if (this.road.closed) ds -= Math.round(ds / len) * len; this.s = q.s; this.lat = q.lat; const r0 = this.run; this.run += ds; if (this.state !== 'run') return;
    this.speed = Math.max(this.speed, v.speed); this.recT += dt; while (this.recT >= 1 / HZ) { this.recT -= 1 / HZ; const o = g.car.group.position; this.rec.push(o.x, o.y, o.z, v.yaw); }
    for (const k of [...SPLITS, 1]) { const S = k * this.dist; if (this.top < S && this.run >= S && r0 < S) { const t = clamp(t0 + (dt * (S - r0)) / Math.max(1e-6, this.run - r0), t0, this.t); if (k < 1) { this.splits.push(t); const b = this.rival, i = this.splits.length - 1; this.say('split', i, t, b && b.splits && b.splits[i] ? t - b.splits[i] : null); g.snd.tick(); } else { this.finish(t); return; } } } this.top = Math.max(this.top, this.run);
    this.showGhost(this.t);
    // Wrong way, off the road, stuck below it
    const p = this.at(q.s), along = v.v[0] * p[3] + v.v[2] * p[4]; this.wrong = along < -4 ? this.wrong + dt : 0; const w = this.wrong > 0.8; if (w !== this.wrongOn) { this.wrongOn = w; this.say('wrong', w); }
    this.lost = q.d > this.road.hw + 14 || v.p[1] < p[1] - 7 ? this.lost + dt : 0; if (this.lost > 1.3) { this.putBack(); g.emit('toast', 'Back on the road'); }
  }
  // Set the car down in the middle of the road where it left it; the clock keeps running
  putBack() { const g = this.g, s = this.state === 'run' ? clamp(this.s, this.road.closed ? -1e9 : 6, this.road.closed ? 1e9 : this.road.len - 12) : this.start - 9, p = this.at(s); g.veh.place(p[0], p[2], Math.atan2(p[3], p[4]), p[1]); this.lost = this.wrong = 0; g.camSnap = true; g.pipe.first = true; g.skids.last.fill(null); }
  finish(t) {
    const g = this.g, R = (g.prof.d.races = g.prof.d.races || {}), old = this.rival, best = !old || t < old.t; this.t = t; this.state = 'end'; this.after = t; this.wrongOn = false; this.say('wrong', false); const splits = [...this.splits, t]; const n = (R[this.key]?.n || 0) + 1, pay = REWARD[0] + (best ? REWARD[1] : 0); if (best) R[this.key] = { t, car: this.entry.id, splits, at: Date.now(), n }; else R[this.key].n = n; g.prof.earn(pay); g.prof.save(true);
    if (best) { try { localStorage.setItem(GK(this.ghostKey()), JSON.stringify({ t, car: this.entry.id, d: pack(this.rec) })); } catch { /* storage full: the time still counts */ } }
    this.done = { t, best, old: old ? old.t : null, splits, oldSplits: old ? old.splits : null, speed: this.speed, pay, car: this.entry.id, n }; g.snd.chime(); this.say('finish', this.done);
  }

  // ---------------------------------------------------------------- ghost
  ghostKey() { return `${this.g.prof.slot}-${this.key}`; }
  async loadGhost() {
    const g = this.g; this.rival = (g.prof.d.races || {})[this.key] || null; this.gd = null; if (this.ghost) { g.scene.remove(this.ghost); this.ghost.geometry.dispose(); this.ghost = null; } if (!this.rival || g.prof.set.ghost === false) return; try { const q = JSON.parse(localStorage.getItem(GK(this.ghostKey())) || 'null'); if (!q || Math.abs(q.t - this.rival.t) > 0.002) return; const o = await g.factory.ask({ t: 'low', car: q.car }); this.gd = unpack(q.d);
      const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: { value: 1 } }, vertexShader: 'varying vec3 n,e; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); n=normalMatrix*normal; e=-p.xyz; gl_Position=projectionMatrix*p; }', fragmentShader: 'layout(location=1) out highp vec4 gB; varying vec3 n,e; uniform float k; void main(){ float f=1.-abs(dot(normalize(n),normalize(e))); gl_FragColor=vec4(vec3(.25,.62,1.)*(.06+.9*f*f)*k,1.); gB=vec4(0.); }' }); this.ghost = new THREE.Mesh(geom(o.near), m); this.ghost.frustumCulled = false; this.ghost.renderOrder = 3; g.scene.add(this.ghost); } catch { this.gd = null; }
  }
  // Where the best run was at this moment; also gives its progress for the map
  showGhost(t) {
    const m = this.ghost, d = this.gd; this.gx = null; if (!d || !m) return; m.visible = true; const f = Math.max(0, t * HZ - 1), i = Math.floor(f), n = d.length / 4; if (i >= n - 1) { m.visible = false; return; } const a = i * 4, b = a + 4, k = f - i; m.visible = true; m.position.set(lerp(d[a], d[b], k), lerp(d[a + 1], d[b + 1], k), lerp(d[a + 2], d[b + 2], k)); m.rotation.order = 'YXZ'; m.rotation.y = d[a + 3] + wrapPi(d[b + 3] - d[a + 3]) * k; const j = Math.min(n - 1, i + 2) * 4, l = Math.hypot(d[j] - d[a], d[j + 2] - d[a + 2]); m.rotation.x = l > 0.5 ? -Math.atan2(d[j + 1] - d[a + 1], l) : m.rotation.x; const v = this.g.veh, dd = Math.hypot(m.position.x - v.p[0], m.position.z - v.p[2]); m.material.uniforms.k.value = (0.35 + 1.1 * this.g.night * 0.35 + 0.7 * (1 - this.g.night)) * clamp((dd - 2) / 6, 0.12, 1); m.updateMatrixWorld(); this.gx = [m.position.x, m.position.z]; this.gk = this.along(m.position.x, m.position.z) / this.dist;
  }
}
