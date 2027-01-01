// A drivable or showroom car: meshes from the worker, paint and trim settings, lamps, and posing from the physics state.
import * as THREE from 'three';
import { geom, G } from '../gfx/core.js';
import { carUniforms, carMaterial, glassMaterial } from './material.js';
import { CARS } from './specs.js';
import { FINISH, hexLin } from './data.js';

// Builds the shapes of cars in the background and keeps them, so that a car seen before, or looked ahead for, stands on the turntable at once.
// The shapes are plain arrays: the copies on the graphics card belong to each Car and go away with it. keep: how many finished bodies to hold on to (about 7 MB each).
export class CarFactory {
  constructor(n = 2, keep = 28) { this.w = []; this.wait = new Map(); this.id = 1; this.k = 0; this.keep = keep; this.made = new Map(); this.bits = new Map(); this.queue = []; for (let i = 0; i < n; i++) { const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); w.onmessage = (e) => { const f = this.wait.get(e.data.id); this.wait.delete(e.data.id); w.busy--; if (f) f[0](e.data.out); this.pump(); }; w.onerror = (e) => { console.error('car worker:', e.message); for (const [k, f] of this.wait) { f[1](new Error(e.message)); this.wait.delete(k); } }; w.busy = 0; this.w.push(w); } }
  ask(msg) { return new Promise((res, rej) => { const id = this.id++, w = this.w.reduce((a, b) => (b.busy < a.busy ? b : a)); w.busy++; this.wait.set(id, [res, rej]); w.postMessage({ ...msg, id }); }); }
  // A promise from a store, made when it is not there yet. The longest unused one makes room.
  from(M, k, max, msg) { let p = M.get(k); if (p) { M.delete(k); M.set(k, p); return p; } p = this.ask(msg); M.set(k, p); p.then(() => { p.ready = true; }, () => { if (M.get(k) === p) M.delete(k); }); while (M.size > max) M.delete(M.keys().next().value); return p; }
  body(id) { return this.from(this.made, id, this.keep, { t: 'full', car: id }); }
  rims(id, rims) { return rims ? this.from(this.bits, `${id} rims ${rims}`, 24, { t: 'rims', car: id, rims }) : this.body(id); }
  wing(id, wing) { return this.from(this.bits, `${id} wing ${wing}`, 24, { t: 'wing', car: id, wing }); }
  async full(id, look) { const [b, r, w] = await Promise.all([this.body(id), look?.rims ? this.rims(id, look.rims) : null, look?.wing ? this.wing(id, look.wing) : null]); return { ...b, ...(r ? { wf: r.wf, wr: r.wr } : null), ...(w ? { wing: w.wing } : null) }; }
  ready(id, look) { const M = this.bits; return !!(this.made.get(id)?.ready && (!look?.rims || M.get(`${id} rims ${look.rims}`)?.ready) && (!look?.wing || M.get(`${id} wing ${look.wing}`)?.ready)); }
  // Look ahead: [id, look] in the order they are likely to be wanted. Only idle workers do this, one car each at a time. calm: leave one worker free throughout.
  ahead(list, calm = false) { this.calm = calm; this.queue = list.slice(0, this.keep); this.pump(); }
  pump() { while (this.queue.length) { const idle = this.w.filter((w) => !w.busy).length; if (idle < 1 || (this.calm && this.w.length - idle >= 1)) return; const [id, look] = this.queue.shift(); if (!this.ready(id, look)) this.full(id, look).catch(() => {}); } }
}
const ONE = new THREE.Vector3(1, 1, 1), plates = new Map();
export function plateTexture(text) {
  let t = plates.get(text); if (t) return t; const c = document.createElement('canvas'); c.width = 1024; c.height = 224; const x = c.getContext('2d'); x.scale(4, 4); x.fillStyle = '#e6e8e4'; x.fillRect(0, 0, 256, 56); x.strokeStyle = '#1c2430'; x.lineWidth = 3; x.strokeRect(3, 3, 250, 50); x.fillStyle = '#1f3f8f'; x.fillRect(5, 5, 20, 46); x.fillStyle = '#11151b'; x.font = '700 40px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 140, 30, 220);
  t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; plates.set(text, t); return t;
}
export const plateFor = (id) => { let h = 7; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; const L = 'ABCDEFGHJKLMNPRSTUVWXYZ'; return `${L[h % 23]}${L[(h >>> 5) % 23]}${10 + (h % 89)} ${L[(h >>> 9) % 23]}${L[(h >>> 13) % 23]}${L[(h >>> 17) % 23]}`; };

export class Car {
  static async build(factory, id, look, gid) { const c = new Car(id, gid); c.wantRims = look?.rims || null; c.wantWing = look?.wing || null; const o = await factory.full(id, look); c.assemble(o); c.factory = factory; c.setLook(look || {}); return c; }
  constructor(id, gid = 0.33) { this.id = id; this.S = CARS.find((s) => s.id === id); this.u = carUniforms(); this.mat = carMaterial(this.u, gid); this.gmat = glassMaterial(this.u); this.group = new THREE.Group(); this.body = new THREE.Group(); this.group.add(this.body); this.wheels = []; this.L = { head: 0, tail: 0, brake: 0, left: 0, right: 0, rev: 0, dash: 1, drl: 1 }; }
  mesh(g, m = this.mat, cast = true) { const k = new THREE.Mesh(geom(g), m); k.castShadow = cast; k.receiveShadow = true; return k; }
  assemble(o) {
    const S = this.S; this.shell = this.mesh(o.body); this.glass = this.mesh(o.glass, this.gmat, false); this.glass.renderOrder = 5; this.body.add(this.shell, this.glass); this.eye = new THREE.Vector3(...o.eye);
    const sw = (this.column = new THREE.Group()); sw.position.set(...o.wheelAt.slice(0, 3)); sw.rotation.x = o.wheelAt[3]; const q = new THREE.Group(); q.rotation.y = Math.PI / 2; this.steerMesh = this.mesh(o.steer, this.mat, false); q.add(this.steerMesh); sw.add(q); this.body.add(sw);
    for (let i = 0; i < 4; i++) { const a = i > 1 ? 1 : 0, s = i & 1 ? -1 : 1, hub = new THREE.Group(), side = new THREE.Group(), spin = new THREE.Group(); hub.position.set((s * S.track[a]) / 2, S.tr[a], (a ? -0.5 : 0.5) * S.WB); if (s < 0) side.rotation.y = Math.PI; side.add(spin); hub.add(side); const br = new THREE.Mesh(this.brakeGeo?.[a] || (this.brakeGeo = [geom(o.bf), geom(o.br)])[a], this.mat); side.add(br); this.group.add(hub); this.wheels.push({ hub, side, spin, a, s }); } this.setWheels(o.wf, o.wr); if (o.wing) this.setWing(o.wing);
  }
  // Height of the roof and glass above the driver: a function of (sideways, forward) in the car's own frame
  roofMap() {
    if (this.roof) return this.roof; const E = this.eye, D = 0.02, x0 = E.x - 0.46, z0 = E.z - 0.76, nx = 47, nz = 67, H = new Float32Array(nx * nz).fill(-9);
    for (const m of [this.shell, this.glass]) { const q = m.geometry.attributes.position, I = m.geometry.index.array, P = new Float32Array(q.count * 3); for (let i = 0; i < q.count; i++) { P[i * 3] = q.getX(i); P[i * 3 + 1] = q.getY(i); P[i * 3 + 2] = q.getZ(i); } for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ax = (P[a] - x0) / D, bx = (P[b] - x0) / D, cx = (P[c] - x0) / D, az = (P[a + 2] - z0) / D, bz = (P[b + 2] - z0) / D, cz = (P[c + 2] - z0) / D, l = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), r = Math.min(nx - 1, Math.floor(Math.max(ax, bx, cx))), n = Math.max(0, Math.ceil(Math.min(az, bz, cz))), f = Math.min(nz - 1, Math.floor(Math.max(az, bz, cz))); if (l > r || n > f) continue; const k = (bx - ax) * (cz - az) - (cx - ax) * (bz - az); if (Math.abs(k) < 1e-9) continue; for (let j = n; j <= f; j++) for (let i = l; i <= r; i++) { const u = ((bx - i) * (cz - j) - (cx - i) * (bz - j)) / k, v = ((cx - i) * (az - j) - (ax - i) * (cz - j)) / k, w = 1 - u - v; if (u < -0.001 || v < -0.001 || w < -0.001) continue; const y = u * P[a + 1] + v * P[b + 1] + w * P[c + 1]; if (y > H[j * nx + i]) H[j * nx + i] = y; } } }
    return (this.roof = (x, z) => { const i = Math.round((x - x0) / D), j = Math.round((z - z0) / D); return i < 0 || j < 0 || i >= nx || j >= nz || H[j * nx + i] < -8 ? 9 : H[j * nx + i]; });
  }
  // where the driver's hands go: the rim of the steering wheel
  wheelSpot() { const c = this.column; return { at: c.position, tilt: c.rotation.x, r: this.S.H > 1.6 ? 0.19 : 0.175 }; }
  setWheels(wf, wr) { const old = this.wheelGeo; this.wheelGeo = [geom(wf), geom(wr)]; for (const w of this.wheels) { if (!w.mesh) { w.mesh = new THREE.Mesh(this.wheelGeo[w.a], this.mat); w.mesh.castShadow = w.mesh.receiveShadow = true; w.spin.add(w.mesh); } else w.mesh.geometry = this.wheelGeo[w.a]; } if (old) old.forEach((g) => g.dispose()); }
  setWing(g) { if (this.wing) { this.body.remove(this.wing); this.wing.geometry.dispose(); this.wing = null; } if (g) { this.wing = this.mesh(g); this.body.add(this.wing); } }
  // Apply cosmetic settings. Rims and wings are rebuilt in the worker when they change.
  setLook(k) {
    const S = this.S, u = this.u; this.look = k; u.uPaint.value.setRGB(...(k.paint ? hexLin(k.paint) : S.col || [0.5, 0.02, 0.02])); const f = k.finish ? FINISH[k.finish] : null; if (f) u.uFin.value.set(...f[1]); else if (S.fin) u.uFin.value.set(...S.fin); u.uFlip.value.copy(u.uPaint.value).multiplyScalar(f ? f[2] : 0); if (f && k.finish === 'pearl') u.uFlip.value.setRGB(u.uPaint.value.b * 0.4 + 0.05, u.uPaint.value.r * 0.35 + 0.03, u.uPaint.value.g * 0.4 + 0.09);
    if (k.paint2) u.uPaint2.value.setRGB(...hexLin(k.paint2)); else if (S.col2) u.uPaint2.value.setRGB(...S.col2); const c = k.rimc ? hexLin(k.rimc) : null, r = S.rimc || [0.02, 0.02, 0.022, 0.3]; u.uRim.value.set(...(c || r.slice(0, 3)), c ? 0.28 : r[3]); u.uCal.value.setRGB(...(k.cal ? hexLin(k.cal) : S.cal || [0.5, 0.02, 0.01])); u.uTint.value = k.tint ?? 0.7; if (S.glass) u.uGold.value.set(...S.glass); u.tPlate.value = plateTexture((k.plate || plateFor(S.id)).toUpperCase()); u.uPlateY.value = S.plate?.r || 0.5;
    this.glowCol = null; if (k.glow) { const q = hexLin(k.glow), m = Math.max(...q, 0.01); this.glowCol = q.map((v) => v / m); } else u.uUnder.value.setRGB(0, 0, 0); const jobs = [], rims = k.rims || null, wing = k.wing || null;
    if (this.factory && rims !== this.wantRims) { this.wantRims = rims; jobs.push(this.factory.rims(this.id, rims).then((o) => { if (this.wantRims === rims && !this.dead) this.setWheels(o.wf, o.wr); })); }
    if (this.factory && wing !== this.wantWing) { this.wantWing = wing; if (!wing) this.setWing(null); else jobs.push(this.factory.wing(this.id, wing).then((o) => { if (this.wantWing === wing && !this.dead) this.setWing(o.wing); })); } return Promise.all(jobs);
  }
  // glow: how strong the underglow is drawn, to suit the camera's exposure
  setLights(night, glow = 1) { const L = this.L, U = this.u.uL.value; U[1] = L.head; U[2] = L.drl * (night ? 0.8 : 1); U[3] = Math.min(1, L.tail * 0.28 + L.brake); U[4] = L.brake; U[5] = L.left; U[6] = L.right; U[7] = L.rev; U[8] = L.dash; if (this.glowCol) this.u.uUnder.value.setRGB(...this.glowCol).multiplyScalar(2.2 * glow); }
  // Underglow: hands the car's light tubes to the shaders of everything round it. k: how bright, 0 switches them off.
  shine(k) {
    const U = G.uUg.value, S = this.S; if (!this.glowCol || !(k > 0)) { U.w = 0; return; } const r = S.tr[0] + 0.1, h = S.H > 1.6 ? 0.24 : 0.115; U.set(this.glowCol[0] * k, this.glowCol[1] * k, this.glowCol[2] * k, 1); G.uUgS.value.set(S.W / 2 - 0.1, S.WB / 2 - r, S.W / 2 - 0.42, h); G.uUgZ.value.set(S.FO + S.WB / 2 - 0.3, S.FO + S.WB / 2 - S.L + 0.3); const g = this.group; G.uUgM.value.compose(g.position, g.quaternion, ONE).invert();
  }
  // Copy the physics state. The body rides on the suspension while hubs follow the road.
  pose(v) { const o = this._o || (this._o = [0, 0, 0]); v.origin(o); this.group.position.set(o[0], o[1], o[2]); this.group.quaternion.set(v.q[0], v.q[1], v.q[2], v.q[3]); for (let i = 0; i < 4; i++) { const w = v.W[i], h = this.wheels[i]; h.y = h.y === undefined ? 0 : h.y + (w.hub - h.y) * 0.5; h.hub.position.y = this.S.tr[h.a] + h.y - v.ride; h.hub.rotation.y = w.f ? v.steer * (1 + w.s * Math.sign(v.steer) * 0.06) : 0; h.side.rotation.z = (-0.018 - h.y * 0.25) * (h.s > 0 ? 1 : 1) * 1; h.spin.rotation.x = w.ang * h.s; } this.steerMesh.rotation.x = v.steer * 4.2; }
  rest() { for (const h of this.wheels) { h.hub.position.y = this.S.tr[h.a]; h.hub.rotation.y = 0; } }
  dispose() { this.dead = true; this.group.removeFromParent(); this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); this.mat.dispose(); this.gmat.dispose(); }
}
