// Places the player can walk into: dealerships, convenience stores, cafes, fuel stations and mod garages.
// Each one is modelled when the player gets close and released again further away.
import * as THREE from 'three';
import { PG, propMaterial } from '../gfx/pg.js';
import { std, G } from '../gfx/core.js';
import { rng, lerp } from '../math.js';
import { BRAND, brandName, placeSigns, signRow, rgb } from './signs.js';
import { person } from '../game/figure.js';
import { BRAND_CARS } from '../cars/data.js';

const NEAR = 620, FAR = 800;
export const VN = { dealer: 'Dealership', fuel: 'Fuel station', mart: 'Convenience store', cafe: 'Cafe', customs: 'Mod garage' };
const pane = () => std({ transparent: true, depthWrite: false, roughness: 0.03, metalness: 0, side: THREE.DoubleSide, premultipliedAlpha: true }, { key: 'pane',
  fm: 'float fr=pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),5.); float ga=.16; diffuseColor.rgb=vec3(.01,.014,.015); R=.03;',
  sub: [['#include <opaque_fragment>', '{ vec3 sp=reflectedLight.directSpecular+reflectedLight.indirectSpecular; vec3 df=outgoingLight-sp; float sa=clamp(.04+.96*fr,0.,1.); diffuseColor.a=ga+(1.-ga)*sa*.45; outgoingLight=df*ga+sp*.85; }\n#include <opaque_fragment>'], ['#include <premultiplied_alpha_fragment>', '']] });

export class Venues {
  constructor(world, lands, renderer, root, mat) {
    this.w = world; this.root = root; this.mat = mat; this.live = new Set(); this.lights = []; this.tex = placeSigns(renderer);
    this.smat = std({ roughness: 0.45, metalness: 0 }, { key: 'vsign', uniforms: { tVS: { value: this.tex } }, vp: 'attribute vec3 aS; varying vec3 vS;', vm: 'vS=aS;', fp: 'varying vec3 vS; uniform sampler2D tVS;', fm: 'vec3 sc=texture2D(tVS,vS.xy).rgb; diffuseColor.rgb=sc; R=.4; E+=sc*vS.z*mix(.14,.5,uNight);' }); this.gmat = pane();
    // Interiors reflect a lit room instead of the sky
    const e = new THREE.Scene(), bx = (x, y, z, sx, sy, sz, c) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), side: THREE.DoubleSide })); m.position.set(x, y, z); e.add(m); }; bx(0, 4, 0, 40, 0.1, 24, [0.42, 0.42, 0.41]); bx(0, -1.6, 0, 40, 0.1, 24, [0.2, 0.2, 0.2]); bx(0, 1, -12, 40, 7, 0.1, [0.4, 0.4, 0.39]); bx(0, 1, 12, 40, 7, 0.1, [0.75, 0.82, 0.9]); for (const s of [-1, 1]) bx(s * 20, 1, 0, 0.1, 7, 24, [0.42, 0.42, 0.41]); for (let x = -15; x <= 15; x += 5) bx(x, 3.9, 0, 0.7, 0.05, 20, [9, 8.7, 8.1]);
    const pm = new THREE.PMREMGenerator(renderer); this.room = pm.fromScene(e, 0.01).texture; pm.dispose(); this.imat = propMaterial({ side: THREE.FrontSide }); this.imat.envMap = this.room;
    this.list = lands.map((l, i) => { const v = { ...l, i, models: BRAND_CARS[l.brand], c: Math.cos(l.yaw), s: Math.sin(l.yaw), boxes: [], points: [], spots: [], lamps: [] }; if (v.t === 'mart' && (l.seed % 10) < 3) v.t = 'cafe'; v.name = v.t === 'dealer' ? brandName(v.brand) : v.t === 'customs' ? 'Kian Customs' : v.t === 'fuel' ? (l.seed % 2 ? 'Volta' : 'Kian Fuel') : v.t === 'cafe' ? (l.seed % 2 ? 'The Daily Grind' : 'Kian Coffee') : ['Kian Mart', 'Corner 24', 'QuickBasket'][l.seed % 3]; return v; });
  }
  at(v, x, z) { return [v.x + v.c * x + v.s * z, v.z - v.s * x + v.c * z]; }
  local(v, X, Z) { const dx = X - v.x, dz = Z - v.z; return [v.c * dx - v.s * dz, v.s * dx + v.c * dz]; }
  get indoor() { return lerp(1.15, 0.27, G.uNight.value); }
  // Builds at most one venue per call, nearest first. Returns how many within r metres are still missing.
  update(px, pz, r = 220) { this.imat.envMapIntensity = this.indoor; let b = null, bd = 1e9, w = null, wd = NEAR, left = 0; for (const v of this.list) { const d = (v.dist = Math.hypot(v.x - px, v.z - pz)); if (d < bd) { bd = d; b = v; } if (v.grp) { if (d > FAR) this.free(v); } else { if (d < wd) { wd = d; w = v; } if (d < r) left++; } } if (w) { this.build(w); if (wd < r) left--; } this.near = b; return left; }
  // Venue whose floor contains this point, or null
  inside(X, Z) { for (const v of this.live) { if (!v.room || Math.abs(v.x - X) > 45 || Math.abs(v.z - Z) > 45) continue; const [x, z] = this.local(v, X, Z), r = v.room; if (x > r[0] && x < r[1] && z > r[2] && z < r[3]) return v; } return null; }
  point(X, Z) { let b = null, bd = 1e9; for (const v of this.live) { if (Math.abs(v.x - X) > 45 || Math.abs(v.z - Z) > 45) continue; for (const p of v.points) { const d = Math.hypot(p.x - X, p.z - Z); if (d < p.r && d < bd) { bd = d; b = p; } } } return b; }
  // Forecourt spot where a newly bought car is handed over: [x, z, yaw]
  handover(v) { const [x, z] = this.at(v, -7, 9.5); return [x, z, v.yaw + Math.PI / 2]; }
  solids(x, z, r, fn) { for (const v of this.live) { if (Math.abs(v.x - x) > 48 || Math.abs(v.z - z) > 48) continue; for (const b of v.boxes) if (Math.hypot(b[0] - x, b[1] - z) < r + b[2] + b[3]) fn('v', b[0], b[1], b[2], b[3], b[5] ?? v.c, b[6] ?? -v.s, b[4], null); } }
  free(v) { this.root.remove(v.grp); v.grp.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); v.grp = null; v.boxes = []; v.points = []; v.spots = []; v.lamps = []; this.live.delete(v); }

  build(v) {
    const g = new PG(), gl = new PG(), S = { p: [], n: [], s: [], i: [] }, r = rng(v.seed * 3 + 11), self = this; v.boxes = []; v.points = []; v.spots = []; v.lamps = [];
    const gy = (x, z) => { const [X, Z] = this.at(v, x, z); return this.w.ground(X, Z, v.y + 2).y - v.y; };
    const K = {
      v, g, gl, r, gy,
      col: (c, rough = 0.6, m = 0, em = 0, ch = 0) => g.set(c[0], c[1], c[2], rough, m, em, ch),
      // solid: x,z centre, size, height, collides
      solid: (x, z, w, d, top = 3) => { const [X, Z] = self.at(v, x, z); v.boxes.push([X, Z, w / 2, d / 2, v.y + top]); },
      wall: (x, z, w, d, h, y0 = -0.8) => { g.box(x, (h + y0) / 2, z, w, h - y0, d); K.solid(x, z, w, d, h); },
      glass: (x0, z0, x1, z1, y0, y1, hit = true) => { const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz); gl.face([new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y0, z1), new THREE.Vector3(x1, y1, z1), new THREE.Vector3(x0, y1, z0)], new THREE.Vector3(dz / l, 0, -dx / l)); if (hit) K.solid((x0 + x1) / 2, (z0 + z1) / 2, Math.max(Math.abs(dx), 0.12), Math.max(Math.abs(dz), 0.12), y1); },
      sign: (key, x, y, z, w, h, ry = 0, em = 1) => { const [a, b] = signRow(key), c = Math.cos(ry), s = Math.sin(ry), o = S.p.length / 3; for (const [u, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { S.p.push(x + (c * u * w) / 2, y + (q * h) / 2, z - (s * u * w) / 2); S.n.push(s, 0, c); S.s.push((u + 1) / 2, q < 0 ? a : b, em); } S.i.push(o, o + 1, o + 2, o, o + 2, o + 3); },
      floor: (x0, z0, x1, z1, dy = 0.02, nx = 8, nz = 5) => { const P = []; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = lerp(x0, x1, i / nx), z = lerp(z0, z1, j / nz); P.push(g.v(x, gy(x, z) + dy, z, 0, 1, 0, x, z)); } for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; g.quad(P[a], P[a + nx + 1], P[a + nx + 2], P[a + 1]); } },
      lamp: (x, z, y, rad, c, k) => { const [X, Z] = self.at(v, x, z); v.lamps.push([X, Z, v.y + y, rad, c, k, 4]); },
      use: (x, z, rad, label, act) => { const [X, Z] = self.at(v, x, z); v.points.push({ x: X, z: Z, r: rad, label, act, v }); },
      staff: (x, z, ry, k) => { const m = new THREE.Mesh(person(k), self.imat); m.position.set(x, gy(x, z) + 0.02, z); m.rotation.y = ry; m.castShadow = true; K.extra.push(m); }, extra: [],
      plant: (x, z, h = 1.5) => { const y = gy(x, z); K.col([0.55, 0.54, 0.5], 0.7).lathe([[0.2, y], [0.27, y + 0.45], [0.24, y + 0.45], [0, y + 0.42]], 12, x, 0, z); K.col([0.03, 0.11, 0.025], 0.8); for (let i = 0; i < 9; i++) { const a = r() * 6.28, q = 0.2 + r() * 0.35; g.tube([[x, y + 0.4, z], [x + Math.cos(a) * q * 0.5, y + h * (0.6 + r() * 0.2), z + Math.sin(a) * q * 0.5], [x + Math.cos(a) * q, y + h * (0.75 + r() * 0.3), z + Math.sin(a) * q]], [0.02, 0.075, 0.006], 4, false); } },
    };
    this[v.t](K);
    const O = new THREE.Group(); O.position.set(v.x, v.y, v.z); O.rotation.y = v.yaw; const geo = g.geo(), A = [], B = [], P = g.p, N = g.n, I = g.i, R = v.room; for (let k = 0; k < I.length; k += 3) { const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3, x = (P[a] + P[b] + P[c]) / 3 + N[a] * 0.06, y = (P[a + 1] + P[b + 1] + P[c + 1]) / 3, z = (P[a + 2] + P[b + 2] + P[c + 2]) / 3 + N[a + 2] * 0.06; (x > R[0] && x < R[1] && z > R[2] && z < R[3] && y < v.ceil + 0.12 && !(y > v.ceil && N[a + 1] > 0) ? B : A).push(I[k], I[k + 1], I[k + 2]); }
    geo.setIndex(A.concat(B)); geo.addGroup(0, A.length, 0); geo.addGroup(A.length, B.length, 1); const m = new THREE.Mesh(geo, [this.mat, this.imat]); m.castShadow = m.receiveShadow = true; O.add(m, ...K.extra);
    if (gl.p.length) { const q = new THREE.Mesh(gl.geo(), this.gmat); q.renderOrder = 4; O.add(q); }
    if (S.p.length) { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(S.p, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(S.n, 3)); q.setAttribute('aS', new THREE.Float32BufferAttribute(S.s, 3)); q.setIndex(S.i); O.add(new THREE.Mesh(q, this.smat)); }
    this.root.add(O); O.updateMatrixWorld(true); v.grp = O; this.live.add(v);
  }

  // ---------------------------------------------------------------- dealership
  dealer(K) {
    const { v, g } = K, B = BRAND[v.brand], bg = rgb(B[1]), fg = rgb(B[2]), ac = rgb(B[3] || B[2]), H = 6.2, X = 20, Z0 = -22, dark = bg[0] + bg[1] + bg[2] < 0.6, wall = dark ? [0.36, 0.37, 0.38] : [0.62, 0.62, 0.61]; v.room = [-X, X, Z0, 0.3]; v.ceil = H;
    // forecourt and glossy showroom floor
    K.col([0.24, 0.24, 0.235], 0.75); K.floor(-28.5, 0.2, 28.5, 22.6, 0.012, 10, 5); K.col(dark ? [0.2, 0.205, 0.21] : [0.5, 0.5, 0.49], 0.1); K.floor(-X, Z0, X, 0.2, 0.02, 10, 6); K.col([0.02, 0.02, 0.022], 0.3); for (let x = -16; x <= 16; x += 4) g.box(x, K.gy(x, -11) + 0.021, -11, 0.02, 0.006, 21.6);
    // shell
    K.col(wall, 0.6); K.wall(0, Z0 + 0.15, X * 2, 0.3, H); for (const s of [-1, 1]) { K.wall(s * (X - 0.15), -17.5, 0.3, 9, H); K.glass(s * X, -13, s * X, 0, 0.1, H); }
    K.col([0.05, 0.052, 0.055], 0.35, 0.6); for (const s of [-1, 1]) for (let z = -13; z <= 0.1; z += 3.25) g.box(s * X, H / 2 - 0.2, z, 0.12, H + 0.6, 0.12);
    for (let x = -X; x <= X + 0.1; x += (X - 2.4) / 5) { if (Math.abs(x) < 2.3) x = 2.4; g.box(x, H / 2 - 0.2, 0, 0.1, H + 0.6, 0.16); } g.box(0, 0.05, 0, 0, 0, 0); for (const s of [-1, 1]) { K.glass(s * 2.4, 0, s * X, 0, 0.1, H); g.box(s * (X + 2.4) / 2, 3.5, 0, X - 2.4, 0.09, 0.12); g.box(s * (X + 2.4) / 2, -0.1, 0, X - 2.4, 0.5, 0.16); } K.glass(-2.4, 0, 2.4, 0, 3.5, H, false);
    // entrance portal, roof, fascia and signs
    K.col(ac, 0.35); g.box(-2.6, 1.75, 0.5, 0.4, 3.9, 1.6); g.box(2.6, 1.75, 0.5, 0.4, 3.9, 1.6); g.box(0, 3.62, 0.5, 5.6, 0.4, 1.6); K.solid(-2.6, 0.5, 0.4, 1.6, 3.4); K.solid(2.6, 0.5, 0.4, 1.6, 3.4);
    K.col([0.5, 0.5, 0.5], 0.5).box(0, H + 0.32, -9.4, X * 2 + 1.6, 0.6, 27.4); K.col(bg, 0.35, dark ? 0.3 : 0).box(0, H + 0.75, 4.35, X * 2 + 1.7, 1.5, 0.3); g.box(0, H + 1.55, 4.1, 23, 3, 0.7); K.col(ac, 0.35).box(0, H + 0.06, 4.52, X * 2 + 1.7, 0.12, 0.05); K.sign(v.brand, 0, H + 1.6, 4.46, 21.5, 2.7);
    K.col([0.45, 0.46, 0.47], 0.3, 0.8); for (const x of [-19.4, -8, 8, 19.4]) { g.cyl(x, -0.6, 3.6, 0.16, 0.16, H + 0.7, 14); K.solid(x, 3.6, 0.32, 0.32, H); }
    K.col([1, 0.97, 0.92], 0.5, 0, 0.3); for (const x of [-15, -9, -3, 3, 9, 15]) g.box(x, H - 0.02, -11, 0.24, 0.06, 17); K.col([0.7, 0.7, 0.7], 0.7).box(0, H + 0.0, -11, X * 2 - 0.6, 0.03, 21.4);
    // back wall: brand panel, accent line
    K.col(bg, 0.4).box(0, 3.3, Z0 + 0.36, 15, 3.4, 0.12); K.sign(v.brand, 0, 3.7, Z0 + 0.44, 10, 1.25); K.col(ac, 0.4).box(0, 1.52, Z0 + 0.36, 39, 0.1, 0.1);
    // reception desk with staff
    const dy = K.gy(9, -18.2); K.col([0.7, 0.7, 0.69], 0.25).box(10, dy + 0.55, -18, 5.4, 1.1, 0.75); K.col(ac, 0.3).box(10, dy + 1.12, -18, 5.6, 0.06, 0.95); K.solid(10, -18, 5.6, 0.95, dy + 1.1); K.col([0.012, 0.013, 0.015], 0.2); for (const x of [8.8, 11.2]) { g.box(x, dy + 1.38, -18.1, 0.55, 0.34, 0.03, 0, -0.1); g.box(x, dy + 1.2, -18.1, 0.05, 0.1, 0.05); } K.staff(10, -19.1, 0, 0); K.sign('sales', 10, dy + 0.6, -17.61, 4.6, 0.55, 0, 0.2);
    // lounge
    const ly = K.gy(-13, -18.5); K.col([0.06, 0.06, 0.065], 0.7).box(-13, ly + 0.25, -20.2, 4.6, 0.42, 1).box(-13, ly + 0.62, -20.7, 4.6, 0.7, 0.25); for (const s of [-1, 1]) g.box(-13 + s * 2.35, ly + 0.42, -20.2, 0.25, 0.5, 1); K.solid(-13, -20.3, 5, 1.2, ly + 0.9); K.col([0.3, 0.18, 0.09], 0.4).box(-13, ly + 0.36, -18.4, 1.8, 0.06, 0.8); K.col([0.05, 0.05, 0.05], 0.4, 0.8).box(-13, ly + 0.17, -18.4, 1.5, 0.32, 0.5); K.solid(-13, -18.4, 1.8, 0.8, ly + 0.5);
    for (const [x, z] of [[-18.8, -20.6], [18.8, -20.6], [-4, -20.9], [4.2, -20.9]]) K.plant(x, z, 1.9);
    // glazed sales office
    K.col([0.05, 0.052, 0.055], 0.35, 0.6).box(15.2, 1.4, -16.2, 0.08, 2.9, 0.08); 
    // cars on low plinths
    const n = Math.max(2, Math.min(4, v.models.length)), xs = n === 4 ? [-15, -6.3, 6.3, 15] : n === 3 ? [-13.2, 0, 13.2] : [-10.5, 10.5];
    xs.forEach((x, i) => { const z = n === 3 && i === 1 ? -13.4 : -9.6, y = K.gy(x, z), id = v.models[i % v.models.length], [Wx, Wz] = this.at(v, x, z); K.col([0.03, 0.031, 0.034], 0.12).lathe([[3.15, y - 0.2], [3.15, y + 0.035], [3.05, y + 0.05], [0, y + 0.05]], 48, x, 0, z); K.col(ac, 0.4, 0, 0.05).lathe([[3.19, y + 0.02], [3.19, y + 0.04], [3.14, y + 0.045]], 48, x, 0, z); const ry = (x < 0 ? 0.5 : x > 0 ? -0.5 : 0.35); v.spots.push({ id, n: i, x: Wx, z: Wz, y: v.y + y + 0.05, yaw: v.yaw + ry }); const [bx, bz] = [x + (x < 0 ? 3.5 : -3.5), z + 1.9]; K.col([0.05, 0.05, 0.055], 0.3, 0.6).box(bx, K.gy(bx, bz) + 0.55, bz, 0.09, 1.1, 0.09); K.col([0.55, 0.75, 0.9], 0.3, 0, 0.06).box(bx, K.gy(bx, bz) + 1.18, bz, 0.5, 0.34, 0.03, 0, -0.5); K.use(x, z, 3.9, null, ['car', id, v.brand]); });
    K.use(10, -16.8, 2.4, `See the ${v.name} range`, ['dealer', v.brand]);
    // roadside totem, flags, bollards
    const ty = K.gy(-25.5, 20); K.col([0.12, 0.125, 0.13], 0.4, 0.5).box(-25.5, ty + 2.6, 20.2, 0.35, 6, 0.35); K.col(bg, 0.35).box(-25.5, ty + 5.7, 20.2, 5.4, 1.5, 0.4); K.solid(-25.5, 20.2, 0.5, 0.5, 6); for (const s of [0, Math.PI]) K.sign(v.brand, -25.5, ty + 5.7, 20.2 + (s ? -0.22 : 0.22), 5.1, 0.72, s);
    for (let i = 0; i < 4; i++) { const x = 12 + i * 4.4, y = K.gy(x, 21); K.col([0.6, 0.61, 0.62], 0.35, 0.7).cyl(x, y - 0.3, 21, 0.045, 0.03, 7.4, 8); K.col(i % 2 ? ac : bg, 0.7).box(x + 0.52, y + 5.4, 21, 1, 2.9, 0.02); K.solid(x, 21, 0.12, 0.12, 6); }
    for (const x of [-13, -6.5, 6.5, 13]) K.lamp(x, -9, 3, 11, [1, 0.95, 0.88], 7); K.lamp(0, 5, 3, 16, [1, 0.95, 0.88], 4);
  }

  // ---------------------------------------------------------------- convenience store
  mart(K, zc = -0.4, key = ['mart0', 'mart1', 'mart2'][K.v.seed % 3]) {
    const { v, g, r } = K, H = 4.3, C = 3.5, X = 8.35, a = zc - 6, b = zc + 6, Y = K.gy(0, zc), warm = [0.72, 0.71, 0.68]; v.room = [-X, X, a, b + 0.2]; v.ceil = C + Y - 0.1;
    K.col([0.5, 0.5, 0.48], 0.22); K.floor(-X, a, X, b, 0.02, 6, 5); K.col(warm, 0.8); K.wall(0, a + 0.12, X * 2, 0.24, H); K.wall(-X + 0.12, zc, 0.24, 12, H); K.wall(X - 0.12, zc, 0.24, 12, H); g.box(0, H + 0.1, zc, X * 2 + 0.3, 0.3, 12.3); K.col([0.3, 0.3, 0.3], 0.8); for (let i = 0; i < 2; i++) g.box(-4 + i * 7, H + 0.7, zc - 2, 2, 1, 1.6);
    K.wall(X - 0.7, b, 1.4, 0.24, H); K.col([0.06, 0.06, 0.065], 0.4, 0.6); for (const x of [-X + 0.05, -5.2, -2.2, 0.8, 3.7, 6.35]) g.box(x, 1.4, b, 0.09, 4, 0.14); g.box(-0.9, 3.05, b, 14.6, 0.1, 0.14); g.box(-2.3, 0.05, b, 12, 0.5, 0.14); K.glass(-X, b, 3.7, b, 0.1, 3.05); K.glass(3.7, b, 6.35, b, 2.6, 3.05, false);
    K.sign(key, 0, 3.8, b + 0.2, 8, 1); K.sign('open', -5.9, 2.3, b - 0.1, 2.2, 0.28); const bg = { mart0: [0.004, 0.19, 0.055], mart1: [0.77, 0.09, 0.027], mart2: [0.006, 0.076, 0.33], cafe0: [0.024, 0.011, 0.006], cafe1: [0.86, 0.79, 0.68] }[key]; K.col(bg, 0.4).box(0, 3.78, b + 0.06, X * 2 + 0.3, 1.2, 0.24);
    K.col([0.66, 0.66, 0.65], 0.8).box(0, Y + C + 0.05, zc, X * 2 - 0.4, 0.06, 11.6); K.col([1, 0.98, 0.94], 0.5, 0, 0.32); for (const x of [-5.4, -1.8, 1.8, 5.4]) g.box(x, Y + C, zc, 0.3, 0.05, 9.4);
    if (v.t === 'cafe') return this.cafeIn(K, zc, a, b, Y);
    // shelving with stock
    const pc = [[0.6, 0.05, 0.04], [0.65, 0.4, 0.03], [0.05, 0.25, 0.5], [0.08, 0.35, 0.1], [0.6, 0.58, 0.52], [0.35, 0.05, 0.3], [0.7, 0.2, 0.03], [0.03, 0.03, 0.035]];
    const shelf = (x0, x1, z, two) => { const y = K.gy((x0 + x1) / 2, z), w = x1 - x0; K.col([0.4, 0.4, 0.4], 0.5, 0.3).box((x0 + x1) / 2, y + 0.78, z, w, 1.56, 0.06); for (let q = 0; q < 4; q++) { K.col([0.5, 0.5, 0.49], 0.5, 0.2).box((x0 + x1) / 2, y + 0.12 + q * 0.4, z, w, 0.035, two ? 0.84 : 0.44); for (const s of two ? [-1, 1] : [1]) { let x = x0 + 0.04; while (x < x1 - 0.12) { const run = 2 + ((r() * 3) | 0), c = pc[(r() * 8) | 0], pw = 0.14 + r() * 0.16, ph = 0.14 + r() * 0.17; for (let k = 0; k < run && x < x1 - pw; k++) { K.col(c, 0.5).box(x + pw / 2, y + 0.14 + q * 0.4 + ph / 2, z + s * 0.24, pw * 0.92, ph, 0.24); x += pw; } x += 0.02; } } } K.solid((x0 + x1) / 2, z, w, two ? 0.9 : 0.5, y + 1.5); };
    for (const dz of [-2.6, 0.2, 3]) shelf(-6.2, 1.6, zc + dz, true);
    // drinks fridges along the back
    const fy = K.gy(-2, a + 0.6); K.col([0.03, 0.032, 0.035], 0.4, 0.4).box(-2.4, fy + 1.15, a + 0.32, 11.4, 2.3, 0.12); K.col([0.8, 0.93, 1], 0.5, 0, 0.1).box(-2.4, fy + 1.15, a + 0.4, 11.2, 2.1, 0.03); for (let i = 0; i < 9; i++) { const x = -7.35 + i * 1.24; K.col([0.05, 0.052, 0.055], 0.35, 0.5).box(x - 0.6, fy + 1.15, a + 0.9, 0.06, 2.3, 0.08); for (let q = 0; q < 5; q++) { const c = pc[(r() * 8) | 0]; for (let k = 0; k < 7; k++) K.col(c, 0.25).box(x - 0.45 + k * 0.155, fy + 0.3 + q * 0.42, a + 0.68, 0.1, 0.3, 0.1); } } K.col([0.05, 0.052, 0.055], 0.35, 0.5).box(-2.4, fy + 2.35, a + 0.62, 11.4, 0.14, 0.7).box(-2.4, fy + 0.05, a + 0.62, 11.4, 0.2, 0.7); K.glass(-8, a + 0.94, 3.3, a + 0.94, fy + 0.15, fy + 2.28, false); K.solid(-2.4, a + 0.6, 11.4, 0.8, fy + 2.3);
    // till
    const ty = K.gy(5.6, zc - 1); K.col([0.56, 0.55, 0.52], 0.4).box(5.3, ty + 0.5, zc - 0.6, 3.2, 1, 0.7); K.col(bg, 0.4).box(5.3, ty + 0.5, zc - 0.24, 3.2, 0.5, 0.03); K.col([0.03, 0.03, 0.035], 0.3).box(5.3, ty + 1.02, zc - 0.6, 3.3, 0.05, 0.8).box(5.9, ty + 1.2, zc - 0.6, 0.4, 0.32, 0.3); K.solid(5.3, zc - 0.6, 3.3, 0.8, ty + 1); shelf(3.9, 7.9, a + 0.6, false); K.staff(5.2, zc - 1.6, 0, 1 + (v.seed % 3)); K.col([0.03, 0.1, 0.24], 0.4).box(-7.6, Y + 0.85, b - 1.2, 0.7, 1.7, 0.7); K.col([0.5, 0.8, 1], 0.3, 0, 0.1).box(-7.22, Y + 1.25, b - 1.2, 0.03, 0.35, 0.45); K.solid(-7.6, b - 1.2, 0.7, 0.7, Y + 1.7);
    K.use(5.3, zc + 0.6, 1.9, 'Buy an energy drink, $RS 4', ['drink', 4]); K.lamp(-3, zc, 3, 9, [1, 0.97, 0.9], 6); K.lamp(4, zc, 3, 9, [1, 0.97, 0.9], 6); K.lamp(0, b + 3, 3, 7, [1, 0.97, 0.9], 3);
  }
  cafe(K) { this.mart(K, -0.4, K.v.seed % 2 ? 'cafe1' : 'cafe0'); }
  cafeIn(K, zc, a, b, Y) {
    const { g, r, v } = K, wood = [0.28, 0.15, 0.07]; K.col([0.09, 0.1, 0.09], 0.8).box(0, Y + 1.7, a + 0.28, 16.2, 3.3, 0.06); K.sign('menu', 1.5, Y + 2.5, a + 0.34, 7.6, 0.8, 0, 0.35); K.col(wood, 0.45).box(1.5, Y + 0.52, a + 2.2, 9, 1.05, 0.8); K.col([0.6, 0.59, 0.56], 0.2).box(1.5, Y + 1.08, a + 2.2, 9.2, 0.06, 0.95); K.solid(1.5, a + 2.2, 9.2, 0.95, Y + 1.1); K.col([0.5, 0.5, 0.52], 0.2, 0.8).box(-1, Y + 1.4, a + 2.1, 1, 0.55, 0.6).box(3.6, Y + 1.24, a + 2.2, 0.35, 0.28, 0.3); K.glass(0.2, a + 2.62, 2.8, a + 2.62, Y + 1.1, Y + 1.55, false); for (let i = 0; i < 9; i++) K.col([0.4, 0.2, 0.06], 0.7).box(0.4 + i * 0.27, Y + 1.17, a + 2.35, 0.16, 0.1, 0.2); K.staff(1.2, a + 1.2, 0, 2);
    for (const [x, z] of [[-6.4, 2.4], [-3.4, 4], [-0.4, 2.2], [-6.4, -1.2], [-3.2, 0.4], [6.4, 0.2]]) { const Z = zc + z, y = K.gy(x, Z); K.col(wood, 0.4).cyl(x, y + 0.72, Z, 0.42, 0.42, 0.04, 20); K.col([0.03, 0.03, 0.03], 0.4, 0.6).cyl(x, y, Z, 0.03, 0.03, 0.72, 8).cyl(x, y, Z, 0.24, 0.22, 0.03, 16); K.solid(x, Z, 0.7, 0.7, y + 0.7); K.col([0.7, 0.69, 0.66], 0.3).cyl(x + 0.12, y + 0.76, Z, 0.035, 0.045, 0.08, 10); for (const s of [-1, 1]) { K.col(r() < 0.5 ? [0.05, 0.05, 0.055] : [0.3, 0.09, 0.04], 0.6).box(x + s * 0.72, y + 0.45, Z, 0.42, 0.05, 0.42).box(x + s * 0.92, y + 0.72, Z, 0.04, 0.5, 0.42); K.col([0.03, 0.03, 0.03], 0.4, 0.6); for (const p of [-1, 1]) for (const q of [-1, 1]) g.box(x + s * 0.72 + p * 0.17, y + 0.22, Z + q * 0.17, 0.03, 0.45, 0.03); } K.col([0.02, 0.02, 0.02], 0.4).cyl(x, y + 2.2, Z, 0.008, 0.008, 1.3, 4).cyl(x, y + 1.98, Z, 0.17, 0.05, 0.22, 12); K.col([1, 0.72, 0.4], 0.5, 0, 0.5).ball(x, y + 1.99, Z, 0.06, 8); }
    K.plant(-7.7, b - 0.8, 1.7); K.plant(7.6, b - 1.6, 1.7); K.use(1.5, a + 3.4, 2.3, 'Buy a coffee, $RS 4', ['drink', 4]); K.lamp(-3, zc, 3, 9, [1, 0.8, 0.55], 5); K.lamp(4, zc, 3, 9, [1, 0.8, 0.55], 5); void v;
  }

  // ---------------------------------------------------------------- fuel station
  fuel(K) {
    const { v, g } = K, key = v.seed % 2 ? 'fuel1' : 'fuel0', ac = v.seed % 2 ? [0.003, 0.21, 0.1] : [0.65, 0.016, 0.022]; this.mart(K, -12.4); const ce = v.ceil;
    K.col([0.3, 0.3, 0.29], 0.85); K.floor(-22.5, -6, 22.5, 18.6, 0.012, 9, 5); const cy = 5.3, cz = 6.4; K.col([0.7, 0.7, 0.69], 0.4).box(0, cy + 0.45, cz, 25, 0.9, 11.4); K.col(ac, 0.35).box(0, cy + 0.5, cz + 5.75, 25.1, 0.62, 0.1).box(0, cy + 0.5, cz - 5.75, 25.1, 0.62, 0.1).box(12.55, cy + 0.5, cz, 0.1, 0.62, 11.5).box(-12.55, cy + 0.5, cz, 0.1, 0.62, 11.5); K.sign(key, 0, cy + 0.5, cz + 5.84, 6.4, 0.8);
    K.col([1, 0.99, 0.95], 0.5, 0, 0.3, 0.25); for (const x of [-8, -2.7, 2.7, 8]) for (const z of [-3, 0, 3]) g.box(x, cy - 0.02, cz + z, 1, 0.05, 0.5);
    for (const x of [-8, 0, 8]) { const y = K.gy(x, cz); K.col([0.5, 0.49, 0.46], 0.85).box(x, y + 0.02, cz, 1.15, 0.3, 6.6); K.col([0.66, 0.66, 0.65], 0.4, 0.2).box(x, cy / 2, cz, 0.42, cy + 0.6, 0.42); K.solid(x, cz, 1.15, 6.6, y + 1.4); for (const s of [-1, 1]) { const z = cz + s * 2; K.col([0.62, 0.62, 0.61], 0.35).box(x, y + 1.05, z, 0.62, 1.75, 0.95); K.col(ac, 0.35).box(x, y + 1.98, z, 0.66, 0.22, 1); K.col([0.01, 0.012, 0.014], 0.15); for (const e of [-1, 1]) g.box(x + e * 0.32, y + 1.5, z, 0.02, 0.4, 0.6); K.col([0.9, 0.6, 0.1], 0.3, 0, 0.1); for (const e of [-1, 1]) g.box(x + e * 0.335, y + 1.56, z, 0.01, 0.12, 0.42); K.col([0.015, 0.015, 0.016], 0.6); for (const e of [-1, 1]) g.tube([[x + e * 0.3, y + 1.6, z + 0.45], [x + e * 0.55, y + 0.7, z + 0.55], [x + e * 0.4, y + 1.05, z + 0.42]], 0.022, 6); } K.lamp(x, cz, 4, 12, [1, 0.98, 0.94], 4); }
    const ty = K.gy(20, 16); K.col([0.1, 0.105, 0.11], 0.4, 0.4).box(20, ty + 3, 16.4, 0.35, 6.6, 0.35); K.col(ac, 0.35).box(20, ty + 5.6, 16.4, 4.2, 2.2, 0.36); K.solid(20, 16.4, 0.5, 0.5, 6); for (const s of [0, Math.PI]) { const z = 16.4 + (s ? -0.2 : 0.2); K.sign(key, 20, ty + 6.1, z, 4, 0.55, s); K.sign('price', 20, ty + 5.2, z, 4, 0.5, s); } v.ceil = ce;
  }

  // ---------------------------------------------------------------- mod garage: drive in
  customs(K) {
    const { v, g, r } = K, H = 5.4, X = 14, a = -14.6, b = 1, or = [0.9, 0.2, 0.015]; v.room = [-X, X, a, b]; v.ceil = H; K.col([0.26, 0.26, 0.255], 0.85); K.floor(-19.6, 1, 19.6, 14.6, 0.012, 8, 4); K.col([0.3, 0.3, 0.3], 0.22); K.floor(-X, a, X, b, 0.02, 7, 5);
    K.col([0.1, 0.105, 0.11], 0.7); K.wall(0, a + 0.15, X * 2, 0.3, H); K.wall(-X + 0.15, -6.8, 0.3, 15.6, H); K.wall(X - 0.15, -6.8, 0.3, 15.6, H); K.wall(-13.1, b, 1.8, 0.3, H); K.wall(-5.4, b, 1.6, 0.3, H); K.wall(2.9, b, 2.6, 0.3, H); K.wall(12.9, b, 2.2, 0.3, H); g.box(0, 5, b, X * 2, 0.9, 0.3); g.box(0, H + 0.2, -6.8, X * 2 + 0.5, 0.4, 16.2); K.glass(4.2, b, 11.8, b, 0.6, 4.5); g.box(8, 0.2, b, 7.7, 0.9, 0.3); K.solid(8, b, 7.7, 0.3, 1);
    K.col(or, 0.4); for (const x of [-9.2, -1.5]) { g.box(x - 3.02, 2.2, b + 0.18, 0.12, 4.7, 0.06); g.box(x + 3.02, 2.2, b + 0.18, 0.12, 4.7, 0.06); g.box(x, 4.58, b + 0.18, 6.1, 0.12, 0.06); } g.box(0, H + 0.42, b + 0.4, X * 2 + 0.6, 0.1, 0.1); K.col([0.015, 0.016, 0.018], 0.4).box(0, H + 0.95, b + 0.1, 16, 1.7, 0.4); K.sign('customs', 0, H + 0.98, b + 0.32, 12.4, 1.5);
    K.col([1, 0.98, 0.94], 0.5, 0, 0.45); for (const x of [-11, -7, -3, 1, 5, 9]) g.box(x, H - 0.1, -6.8, 0.2, 0.05, 12);
    for (const x of [-9.2, -1.5]) { const y = K.gy(x, -7); K.col(or, 0.4, 0.2); for (const s of [-1, 1]) { g.box(x + s * 1.75, y + 1.5, -7, 0.3, 3, 0.4); K.solid(x + s * 1.75, -7, 0.3, 0.4, 3); } K.col([0.75, 0.55, 0.02], 0.7); for (const s of [-1, 1]) g.box(x + s * 2.9, K.gy(x, -6) + 0.024, -6.4, 0.1, 0.01, 12); K.use(x, -7, 5.2, 'Modify this car', ['mods']); K.lamp(x, -7, 4, 9, [1, 0.96, 0.9], 7); }
    const cab = [0.5, 0.025, 0.02]; for (let i = 0; i < 4; i++) { const x = -11.5 + i * 2, y = K.gy(x, a + 0.8); K.col(cab, 0.35, 0.2).box(x, y + 0.55, a + 0.75, 1.8, 1.1, 0.7); K.col([0.5, 0.5, 0.5], 0.3, 0.8); for (let q = 0; q < 4; q++) g.box(x, y + 0.2 + q * 0.24, a + 1.12, 1.5, 0.03, 0.03); } K.solid(-8.5, a + 0.75, 8, 0.8, 1.1);
    for (const [x, z] of [[6, -13.4], [7.2, -13.4], [8.4, -13.5], [12.6, -11], [12.6, -9.7]]) { const y = K.gy(x, z), n = 3 + ((r() * 2) | 0); K.col([0.012, 0.012, 0.013], 0.85); for (let q = 0; q < n; q++) g.lathe([[0.18, y + q * 0.25], [0.33, y + 0.02 + q * 0.25], [0.35, y + 0.12 + q * 0.25], [0.33, y + 0.22 + q * 0.25], [0.18, y + 0.24 + q * 0.25]], 20, x, 0, z); K.solid(x, z, 0.7, 0.7, y + n * 0.25); }
    const dy = K.gy(9, -3); K.col([0.3, 0.16, 0.08], 0.5).box(9, dy + 0.5, -3, 3, 1, 0.7); K.solid(9, -3, 3, 0.7, dy + 1); K.staff(9, -4, 0, 3); K.use(9, -2, 2.4, 'Open the mod shop', ['mods']);
  }
}
