// A drivable or showroom car: meshes from the worker, paint and trim settings, lamps, and posing from the physics state.
import * as THREE from 'three';
import { geom } from '../gfx/core.js';
import { carUniforms, carMaterial, glassMaterial } from './material.js';
import { CARS } from './specs.js';
import { FINISH, hexLin } from './data.js';

export class CarFactory {
  constructor(n = 2) { this.w = []; this.wait = new Map(); this.id = 1; this.k = 0; for (let i = 0; i < n; i++) { const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); w.onmessage = (e) => { const f = this.wait.get(e.data.id); this.wait.delete(e.data.id); w.busy--; if (f) f[0](e.data.out); }; w.onerror = (e) => { console.error('car worker:', e.message); for (const [k, f] of this.wait) { f[1](new Error(e.message)); this.wait.delete(k); } }; w.busy = 0; this.w.push(w); } }
  ask(msg) { return new Promise((res, rej) => { const id = this.id++, w = this.w.reduce((a, b) => (b.busy < a.busy ? b : a)); w.busy++; this.wait.set(id, [res, rej]); w.postMessage({ ...msg, id }); }); }
}
const plates = new Map();
export function plateTexture(text) {
  let t = plates.get(text); if (t) return t; const c = document.createElement('canvas'); c.width = 1024; c.height = 224; const x = c.getContext('2d'); x.scale(4, 4); x.fillStyle = '#e6e8e4'; x.fillRect(0, 0, 256, 56); x.strokeStyle = '#1c2430'; x.lineWidth = 3; x.strokeRect(3, 3, 250, 50); x.fillStyle = '#1f3f8f'; x.fillRect(5, 5, 20, 46); x.fillStyle = '#11151b'; x.font = '700 40px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 140, 30, 220);
  t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; plates.set(text, t); return t;
}
export const plateFor = (id) => { let h = 7; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; const L = 'ABCDEFGHJKLMNPRSTUVWXYZ'; return `${L[h % 23]}${L[(h >>> 5) % 23]}${10 + (h % 89)} ${L[(h >>> 9) % 23]}${L[(h >>> 13) % 23]}${L[(h >>> 17) % 23]}`; };

export class Car {
  static async build(factory, id, look, gid) { const c = new Car(id, gid); c.wantRims = look?.rims || null; c.wantWing = look?.wing || null; const o = await factory.ask({ t: 'full', car: id, rims: c.wantRims, wing: c.wantWing }); c.assemble(o); c.factory = factory; c.setLook(look || {}); return c; }
  constructor(id, gid = 0.33) { this.id = id; this.S = CARS.find((s) => s.id === id); this.u = carUniforms(); this.mat = carMaterial(this.u, gid); this.gmat = glassMaterial(this.u); this.group = new THREE.Group(); this.body = new THREE.Group(); this.group.add(this.body); this.wheels = []; this.L = { head: 0, tail: 0, brake: 0, left: 0, right: 0, rev: 0, dash: 1, drl: 1 }; }
  mesh(g, m = this.mat, cast = true) { const k = new THREE.Mesh(geom(g), m); k.castShadow = cast; k.receiveShadow = true; return k; }
  assemble(o) {
    const S = this.S; this.shell = this.mesh(o.body); this.glass = this.mesh(o.glass, this.gmat, false); this.glass.renderOrder = 5; this.body.add(this.shell, this.glass); this.eye = new THREE.Vector3(...o.eye);
    const sw = (this.column = new THREE.Group()); sw.position.set(...o.wheelAt.slice(0, 3)); sw.rotation.x = o.wheelAt[3]; const q = new THREE.Group(); q.rotation.y = Math.PI / 2; this.steerMesh = this.mesh(o.steer, this.mat, false); q.add(this.steerMesh); sw.add(q); this.body.add(sw);
    for (let i = 0; i < 4; i++) { const a = i > 1 ? 1 : 0, s = i & 1 ? -1 : 1, hub = new THREE.Group(), side = new THREE.Group(), spin = new THREE.Group(); hub.position.set((s * S.track[a]) / 2, S.tr[a], (a ? -0.5 : 0.5) * S.WB); if (s < 0) side.rotation.y = Math.PI; side.add(spin); hub.add(side); const br = new THREE.Mesh(this.brakeGeo?.[a] || (this.brakeGeo = [geom(o.bf), geom(o.br)])[a], this.mat); side.add(br); this.group.add(hub); this.wheels.push({ hub, side, spin, a, s }); } this.setWheels(o.wf, o.wr); if (o.wing) this.setWing(o.wing);
    // underglow plane
    const g = new THREE.Mesh(new THREE.PlaneGeometry(S.W * 1.9, S.L * 1.35).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(0, 0, 0) } }, vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'layout(location=1) out highp vec4 gB; varying vec2 u; uniform vec3 c; void main(){ vec2 q=abs(u); float d=length(max(q-vec2(.42,.62),0.)*vec2(1.7,2.6)); gl_FragColor=vec4(c*pow(max(1.-d,0.),2.2),0.); gB=vec4(0.); }', glslVersion: null })); g.position.y = 0.035; g.visible = false; g.renderOrder = 3; this.glow = g; this.body.add(g);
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
    this.glow.visible = !!k.glow; if (k.glow) this.glowCol = hexLin(k.glow); const jobs = [], rims = k.rims || null, wing = k.wing || null;
    if (this.factory && rims !== this.wantRims) { this.wantRims = rims; jobs.push(this.factory.ask({ t: 'rims', car: this.id, rims }).then((o) => { if (this.wantRims === rims && !this.dead) this.setWheels(o.wf, o.wr); })); }
    if (this.factory && wing !== this.wantWing) { this.wantWing = wing; if (!wing) this.setWing(null); else jobs.push(this.factory.ask({ t: 'wing', car: this.id, wing }).then((o) => { if (this.wantWing === wing && !this.dead) this.setWing(o.wing); })); } return Promise.all(jobs);
  }
  setLights(night) { const L = this.L, U = this.u.uL.value; U[1] = L.head; U[2] = L.drl * (night ? 0.8 : 1); U[3] = Math.min(1, L.tail * 0.28 + L.brake); U[4] = L.brake; U[5] = L.left; U[6] = L.right; U[7] = L.rev; U[8] = L.dash; if (this.glowCol) this.glow.material.uniforms.c.value.setRGB(...this.glowCol).multiplyScalar(night ? 1.5 : 0.25); }
  // Copy the physics state. The body rides on the suspension while hubs follow the road.
  pose(v) { const o = this._o || (this._o = [0, 0, 0]); v.origin(o); this.group.position.set(o[0], o[1], o[2]); this.group.quaternion.set(v.q[0], v.q[1], v.q[2], v.q[3]); for (let i = 0; i < 4; i++) { const w = v.W[i], h = this.wheels[i]; h.y = h.y === undefined ? 0 : h.y + (w.hub - h.y) * 0.5; h.hub.position.y = this.S.tr[h.a] + h.y - v.ride; h.hub.rotation.y = w.f ? v.steer * (1 + w.s * Math.sign(v.steer) * 0.06) : 0; h.side.rotation.z = (-0.018 - h.y * 0.25) * (h.s > 0 ? 1 : 1) * 1; h.spin.rotation.x = w.ang * h.s; } this.steerMesh.rotation.x = v.steer * 4.2; }
  rest() { for (const h of this.wheels) { h.hub.position.y = this.S.tr[h.a]; h.hub.rotation.y = 0; } }
  dispose() { this.dead = true; this.group.removeFromParent(); this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); this.mat.dispose(); this.gmat.dispose(); }
}
