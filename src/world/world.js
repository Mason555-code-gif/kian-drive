// Owns the generated world on the main thread: streaming, LOD, lamps, and ground/collision queries.
import * as THREE from 'three';
import { G, Pass, rt, breath } from '../gfx/core.js';
import { Grid, CURB } from './grid.js';
import { HALF, CELL, N, WORLD, PROP, KIND, LAKE, CLS, AIRFIELD, CIRCUIT } from './plan.js';
import { Terrain } from './terrain.js';
import { groundMaterial, buildingMaterial, waterMaterial } from './materials.js';
import { Vegetation, Grass } from './vegetation.js';
import { makePools, landmark, turbine, PINFO } from './props.js';
import { propMaterial } from '../gfx/pg.js';
import { Venues, VN } from './venues.js';
import { roofsOf } from './mesh.js';
import { shopSigns } from './signs.js';
import { SatPainter, TILE } from './sat.js';
import { siteChunks, lakeShape } from './sitemesh.js';
import { ISLE, DEEP } from './isle.js';
import { AREAS, areaAt } from './places.js';
import { Arena } from '../gfx/arena.js';
import { TOUCH } from '../gfx/pipeline.js';
import { clamp, lerp } from '../math.js';

const BS = 11, HC = 24;
// Landmarks worth a pin on the map
const SIGHT = { arch: 'Arc de Kian', lattice: 'Kian Tower', palace: 'Kingsmere Palace', clock: 'Park Clock Tower', glasshouse: 'Palm House', dome: 'Royal Concert Hall', cathedral: 'Kian Cathedral', pyramid: 'Glass Pyramid', column: 'Union Column', fountain2: 'Grand Fountain', windmill: 'Westbrook Windmill', obelisk: 'Kian Obelisk', stadium: 'Kian Stadium', wheel: 'Marina Wheel', lighthouse: 'North Lighthouse', lookout: 'Mount Halden Lookout' };
const sights = (lands) => lands.filter((l) => SIGHT[l.t]).map((l) => ({ t: 'sight', name: SIGHT[l.t], x: l.x, z: l.z })).sort((a, b) => (a.name < b.name ? -1 : 1));
export const DISTRICTS = AREAS.map((a) => [a.name, ...a.at]);
export class World {
  constructor(renderer, scene) { this.r = renderer; this.scene = scene; this.root = new THREE.Group(); this.root.matrixAutoUpdate = false; scene.add(this.root); this.items = []; this.wait = new Map(); this.rid = 1; this.view = 1; this.detail = 1; this.anims = []; this.o = [0, 0]; this.fr = new THREE.Frustum(); this.pm = new THREE.Matrix4(); this.probeSkip = []; }
  // Ask a worker to plan the land; later requests for detail go to the same worker
  async begin(msg, progress) {
    this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    const P = await new Promise((res, rej) => { this.worker.onerror = (e) => rej(new Error('World worker failed: ' + (e.message || 'could not start'))); this.worker.onmessage = (e) => { const m = e.data; if (m.t === 'progress') progress(m.f); else if (m.t === 'plan') res(m.P); }; this.worker.postMessage(msg); });
    this.worker.onmessage = (e) => { const m = e.data, f = this.wait.get(m.id); this.wait.delete(m.id); if (f) f(m.g); }; return P;
  }
  adopt(P, mat) {
    this.P = P; this.H = P.H; this.isle = P.isle || null; G.uFold.value = P.isle ? 1 : 0; this.bio = P.bio; this.grids = P.grids.map((g) => new Grid(g)); this.lines = P.lines; this.graph = P.graph; this.B = P.buildings;
    const dt = (d, f, t, lin) => { const x = new THREE.DataTexture(d, N, N, f, t); x.minFilter = lin ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter; x.magFilter = lin ? THREE.LinearFilter : THREE.NearestFilter; x.generateMipmaps = !!lin; x.needsUpdate = true; return x; };
    G.tHeight.value = dt(P.H, THREE.RedFormat, THREE.FloatType); G.tBio.value = dt(P.bio, THREE.RGBAFormat, THREE.UnsignedByteType, true); G.tLand.value = dt(P.land, THREE.RGBAFormat, THREE.UnsignedByteType, true);
    this.terrain = new Terrain(P.mm, mat, this.isle); this.root.add(this.terrain.mesh);
  }
  // Step aside while a racing map is shown: free streamed meshes and texture copies, both come back on their own
  rest(on) { this.root.visible = !on; if (on) { for (const it of this.items) { it.m = []; it.st = it.st.map((s) => (s === 1 ? 1 : 0)); } for (const k in this.ar) this.ar[k].clear(); for (const k of ['tHeight', 'tBio', 'tLand']) if (G[k].value) G[k].value.dispose(); } else this.tick = 5; }
  async load(tex, progress) {
    const P = await this.begin({ t: 'plan' }, progress); this.tex = tex; this.adopt(P); this.gmat = groundMaterial(); this.bmat = buildingMaterial(shopSigns(this.r)); this.pmat = propMaterial();
    await breath();
    // Ocean follows the camera; the lake is a separate disc
    this.wmat = waterMaterial(tex.water); const og = new THREE.CircleGeometry(1, 96); og.rotateX(-Math.PI / 2); this.ocean = new THREE.Mesh(og, this.wmat); this.ocean.scale.setScalar(15000); this.ocean.frustumCulled = false; this.ocean.renderOrder = 2; this.ocean.userData.level = 0; this.waters = [this.ocean]; this.root.add(this.ocean);
    const lm = waterMaterial(tex.water), oc = lm.onBeforeCompile; lm.onBeforeCompile = (s) => { oc(s); s.uniforms.uLevel = { value: LAKE.y }; }; const lg = new THREE.CircleGeometry(1, 64); lg.rotateX(-Math.PI / 2); this.lake = new THREE.Mesh(lg, lm); this.lake.position.set(LAKE.x, LAKE.y, LAKE.z); this.lake.scale.set(LAKE.rx * 1.25, 1, LAKE.rz * 1.25); this.lake.userData.level = LAKE.y; this.lake.renderOrder = 2; this.waters.push(this.lake); this.root.add(this.lake);
    this.grids.forEach((g) => g.sites.forEach((s) => s.water.forEach((w) => { const q = lakeShape(g, w), b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(q.p, 3)); b.setAttribute('normal', new THREE.Float32BufferAttribute(q.p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); b.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((q.p.length / 3) * 2), 2)); b.setIndex(q.i); const m = waterMaterial(tex.water), oc = m.onBeforeCompile; m.onBeforeCompile = (e) => { oc(e); e.uniforms.uLevel = { value: w.y }; }; const e = new THREE.Mesh(b, m); e.position.y = w.y; e.userData.level = w.y; e.renderOrder = 2; this.waters.push(e); this.root.add(e); })));
    await breath(); this.makeItems(); this.makeRoadIndex(); this.makeBuildingIndex(); this.makeWallIndex(); await breath();
    this.pools = makePools(P.props); for (const k in this.pools) this.root.add(this.pools[k].mesh);
    const fixed = []; for (const [t, sp] of [[PROP.TREE, 0], [PROP.PALM, 3]]) { const a = P.props[t]; if (a) for (let i = 0; i < a.length; i += 6) fixed.push([a[i], a[i + 1] - 0.05, a[i + 2], a[i + 4], sp === 3 ? 3 : a[i + 5] === 1 ? 1 : 0, (a[i + 3] / 6.3) % 1]); }
    await breath(); this.veg = new Vegetation(this.r, this, fixed); await breath(); this.root.add(this.veg.group); this.grass = new Grass(this); this.root.add(this.grass.group);
    this.sights = sights(P.lands); this.cityNames = new Set(AREAS.map((q) => q.name));
    await breath(); this.venues = new Venues(this, P.lands.filter((l) => VN[l.t]), this.r, this.root, this.pmat); this.cols = []; let k = 0; for (const l of P.lands) { if (VN[l.t]) continue; if (k++ % 5 === 0) await breath(); const m = landmark(l, this.root, this.pmat); if (m.anim) this.anims.push(m.anim); const top = new THREE.Box3().setFromObject(m.grp).max.y; for (const c of m.col) this.cols.push({ m, c, top, x: l.x, z: l.z, cs: Math.cos(-(l.yaw || 0)), sn: Math.sin(-(l.yaw || 0)) }); }
    const tp = P.props[PROP.TURBINE]; if (tp) { const [a, b] = turbine(this.pmat); for (let i = 0; i < tp.length; i += 6) { const g = new THREE.Group(), m = a.clone(), r = b.clone(); m.castShadow = true; g.position.set(tp[i], tp[i + 1], tp[i + 2]); g.rotation.y = tp[i + 3]; r.position.set(0, 67, 3.4); g.add(m, r); this.root.add(g); const ph = tp[i + 5]; this.anims.push((t) => { r.rotation.z = ph + t * 0.9; }); this.cols.push({ c: [0, 0, 2.2], top: tp[i + 1] + 70, x: tp[i], z: tp[i + 2], cs: 1, sn: 0 }); } }
    this.lampInit();
  }
  // One satellite map tile, as something drawImage accepts
  async satTile(L, i, j) { const b = this.satHere ? null : await this.ask({ t: 'sat', L, i, j }); if (b) return b; const P = this.P; this.satHere = this.satHere || new SatPainter({ H: P.H, bio: P.bio, grids: this.grids, lines: this.lines, buildings: this.B, props: P.props, lands: P.lands }); const c = document.createElement('canvas'); c.width = c.height = TILE; this.satHere.tile(c.getContext('2d'), L, i, j); return c; }
  ask(msg) { return new Promise((res) => { const id = this.rid++; this.wait.set(id, res); this.worker.postMessage({ ...msg, id }); }); }

  // ---------------------------------------------------------------- streaming
  makeItems() {
    const small = TOUCH ? { nv: 49152, ni: 98304 } : {}; this.ar = { /* near things first, land last: hidden pixels are then never worked out */ road: new Arena(this.root, this.gmat, { order: 0.1, ...small }), deck: new Arena(this.root, this.gmat, { cast: true, nv: 32768, ni: 65536 }), hi: new Arena(this.root, this.bmat, { cast: true, ...small }), lo: new Arena(this.root, this.bmat, { cast: true, ...small }) };
    const add = (x, y, z, r, far, msgs, mat, sh) => this.items.push({ x, y, z, r, far, msgs, ar: mat === this.bmat ? [this.ar.hi, this.ar.lo] : [sh ? this.ar.deck : this.ar.road], m: [], st: [] });
    this.lines.forEach((L, l) => { const n = L.p.length / 4, C = 48; for (let a = 0; a < (L.closed ? n : n - 1); a += C) { const b = Math.min(a + C, L.closed ? n : n - 1), i = Math.min(n - 1, (a + b) >> 1) * 4; add(L.p[i], L.p[i + 1], L.p[i + 2], ((b - a) * 8) / 2 + 40, L.bridgeName ? 7000 : 4200, [{ t: 'line', l, a, b }], this.gmat, !!L.bridgeName || L.br.slice(a, b + 1).some((q) => q)); } });
    const lists = new Map(), o = this.o; for (let i = 0; i < this.B.length / BS; i++) { const g = this.B[i * BS + 10], x = this.B[i * BS], z = this.B[i * BS + 2]; let k; if (g < 0) k = `c:${Math.floor(x / 700)}:${Math.floor(z / 700)}`; else { const G2 = this.grids[g], C = G2.majors ? 3 : 8; G2.toUV(x, z, o); k = G2.free ? `0:${Math.floor(x / 360)}:${Math.floor(z / 360)}` : `${g}:${Math.floor(Math.max(0, G2.find(G2.U, o[0])) / C)}:${Math.floor(Math.max(0, G2.find(G2.V, o[1])) / C)}`; } let e = lists.get(k); if (!e) lists.set(k, (e = [])); e.push(i); }
    for (const [k, list] of lists) { let x = 0, z = 0, y = 0, h = 0; for (const i of list) { x += this.B[i * BS]; y += this.B[i * BS + 1]; z += this.B[i * BS + 2]; h = Math.max(h, this.B[i * BS + 6]); } x /= list.length; y /= list.length; z /= list.length; let r = 0; for (const i of list) r = Math.max(r, Math.hypot(this.B[i * BS] - x, this.B[i * BS + 2] - z) + 30); add(x, y + h / 2, z, Math.hypot(r, h / 2), this.race || k[0] === '0' ? clamp(1500 + h * 62, 2000, 11000) : 4200, [{ t: 'bld', list, lod: 0 }, { t: 'bld', list, lod: 1 }], this.bmat, true); }
    this.grids.forEach((g, gi) => { const C = g.majors ? 3 : 8; for (let j = g.free ? 9 : 0; j < g.nv; j += C) for (let i = 0; i < g.nu; i += C) { const i1 = Math.min(i + C, g.nu), j1 = Math.min(j + C, g.nv), u = (g.U[i] + g.U[i1 - 1]) / 2, v = (g.V[j] + g.V[j1 - 1]) / 2; g.toWorld(u, v, o); let any = false; for (let b = j; b < j1; b++) for (let a = i; a < i1; a++) if (g.lotAt(a, b) >= 0 || g.hasH(a, b) || g.hasV(a, b)) any = true; if (any) add(o[0], g.h(u, v), o[1], 330, g.id ? 3400 : 2600, [{ t: 'ground', g: gi, c: [i, j, i1, j1] }], this.gmat, false); } g.sites.forEach((s, si) => { for (const c of siteChunks(s)) { const u = (c[0] + c[2]) / 2, v = (c[1] + c[3]) / 2; g.toWorld(u, v, o); add(o[0], g.h(u, v), o[1], Math.hypot(c[2] - c[0], c[3] - c[1]) / 2 + 20, 2600, [{ t: 'site', g: gi, s: si, c }], this.gmat, false); } }); });
  }
  stream(px, pz, limit = 3, reach = 1) {
    let best = [], fly = 0; for (const it of this.items) {
      const d = Math.max(0, Math.hypot(it.x - px, it.z - pz) - it.r); it.d = d; const far = it.far * this.view * reach; const two = it.msgs.length > 1, want = two ? (d < 620 * this.detail ? 0 : 1) : 0;
      if (d < far) { if (!it.st[want]) best.push([d + (want ? 0 : two ? 200 : 0), it, want]); if (two && !it.st[1] && want === 0) best.push([d + (it.m[0] ? 1200 : 100), it, 1]); }
      for (const s of it.st) if (s === 1) fly++;
      const show = d < far * 1.03; if (two) { const hi = d < 660 * this.detail && it.m[0]; const near = hi && (d < 90 || !it.m[1]); if (it.m[0]) { it.m[0].visible = show && !!hi; it.m[0].coarse = show && !!near; } if (it.m[1]) { it.m[1].visible = show && !hi; it.m[1].coarse = show && !near; } if (it.m[0] && d > 1900 * this.detail) this.shed(it, 0); } else if (it.m[0]) it.m[0].visible = it.m[0].coarse = show; if (d > far * 1.4 + 900) for (let w = 0; w < 2; w++) if (it.m[w]) this.shed(it, w);
    }
    best.sort((a, b) => a[0] - b[0]); for (const [, it, w] of best) { if (fly >= limit) break; fly++; it.st[w] = 1; this.ask(it.msgs[w]).then((g) => { if (g.ni) it.m[w] = it.ar[w].add(g); it.st[w] = 2; }); }
    return best.length;
  }
  shed(it, w) { it.ar[w].drop(it.m[w]); it.m[w] = null; it.st[w] = 0; }
  update(cam, dt, t) {
    this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.fr.setFromProjectionMatrix(this.pm, THREE.WebGLCoordinateSystem, cam.reversedDepth); this.terrain.view = 0.7 + 0.35 * this.view; this.terrain.update(cam); this.tick = (this.tick || 0) + 1; if (this.tick % 6 === 0) this.stream(cam.position.x, cam.position.z); if (this.tick % 10 === 3) this.venues.update(cam.position.x, cam.position.z);
    for (const k in this.pools) this.pools[k].update(cam.position, this.fr, 0.6 + 0.4 * this.view); this.veg.view = this.view * (this.treeK || 1); this.veg.update(cam, 1); this.grass.update(cam); this.ocean.position.set(cam.position.x, 0, cam.position.z); this.ocean.updateMatrixWorld(); for (const f of this.anims) f(t);
  }

  // ---------------------------------------------------------------- lamp light field
  lampInit() {
    this.lampRT = rt(512, 512); G.tLamp.value = this.lampRT.texture; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const CAP = (this.lampCap = 900); this.la = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4); this.lb = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4); this.la.setUsage(THREE.DynamicDrawUsage); this.lb.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', this.la); g.setAttribute('iB', this.lb); this.lg = g;
    const m = new THREE.ShaderMaterial({ blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, side: THREE.DoubleSide, uniforms: { uL: G.uLamp }, vertexShader: 'attribute vec4 iA,iB; uniform vec4 uL; varying vec2 vP; varying vec4 vB; varying float vY; void main(){ vP=position.xy; vB=iB; vY=iA.z; gl_Position=vec4((iA.xy-uL.xy+position.xy*iA.w)/uL.z*2.,0.,1.); }', fragmentShader: 'varying vec2 vP; varying vec4 vB; varying float vY; void main(){ float d=length(vP); float h=vB.a; float a=1./(1.+d*d*h); a=max(0.,a*a-1./((1.+h)*(1.+h)))*smoothstep(1.,.7,d); vec3 c=vB.rgb*a; gl_FragColor=vec4(c,dot(c,vec3(.333))*vY); }' });
    this.ls = new THREE.Scene(); this.lm = new THREE.Mesh(g, m); this.lm.frustumCulled = false; this.ls.add(this.lm); this.lc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.extraLights = [];
  }
  lamps(cam) {
    const n = G.uNight.value, V = this.venues.near && this.venues.near.dist < 160; G.uLamp.value.w = n > 0.02 || V ? 1 : 0; if (n < 0.02 && !V) return; const S = 460, L = G.uLamp.value, tx = S / 512; const f = new THREE.Vector3(); cam.getWorldDirection(f); L.x = Math.round((cam.position.x + f.x * 140) / tx) * tx; L.y = Math.round((cam.position.z + f.z * 140) / tx) * tx; L.z = S; let k = 0; const A = this.la.array, B = this.lb.array, put = (x, z, y, r, c, i, h) => { if (k >= this.lampCap) return; const o = k++ * 4; A[o] = x; A[o + 1] = z; A[o + 2] = y; A[o + 3] = r; B[o] = c[0] * i; B[o + 1] = c[1] * i; B[o + 2] = c[2] * i; B[o + 3] = h; };
    if (n > 0.02) for (const e of this.extraLights) put(e[0], e[1], e[2], e[3], e[4], e[5] * n, e[6]);
    for (const v of this.venues.live) if (Math.hypot(v.x - L.x, v.z - L.y) < S * 0.6) for (const e of v.lamps) put(e[0], e[1], e[2], e[3], e[4], e[5] * lerp(1.6, 1, n), e[6]);
    if (n > 0.02) for (const [t, off, r] of [[PROP.LAMP, 2.1, 17], [PROP.LAMP2, 3, 22], [PROP.LAMP3, 2.6, 25]]) { const p = this.pools[t], wh = t === PROP.LAMP3; if (p) p.near(L.x, L.y, S / 2 + 15, (i, d, o) => put(d[o] + Math.sin(d[o + 3]) * off * d[o + 4], d[o + 2] + Math.cos(d[o + 3]) * off * d[o + 4], d[o + 1], r * d[o + 4], wh ? [0.8, 0.92, 1] : [1, 0.7, 0.4], (t === PROP.LAMP ? 5.5 : wh ? 6 : 6.5) * n, 5)); }
    this.la.clearUpdateRanges(); this.la.addUpdateRange(0, k * 4); this.la.needsUpdate = true; this.lb.clearUpdateRanges(); this.lb.addUpdateRange(0, k * 4); this.lb.needsUpdate = true; this.lg.instanceCount = k; this.r.setRenderTarget(this.lampRT); this.r.setClearColor(0, 0); this.r.clear(); this.r.render(this.ls, this.lc); this.r.setRenderTarget(null);
  }

  // ---------------------------------------------------------------- queries
  heightAt(x, z) {
    if (this.isle && z >= ISLE.cut) { if (z < ISLE.z0) return DEEP; z -= ISLE.shift; }
    const fx = clamp((x + HALF) / CELL, 0, N - 1.001), fz = clamp((z + HALF) / CELL, 0, N - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * N + i, H = this.H, a = H[k], d = H[k + N + 1];
    return u > v ? a + (H[k + 1] - a) * u + (d - H[k + 1]) * v : a + (d - H[k + N]) * u + (H[k + N] - a) * v;
  }
  makeRoadIndex() {
    const S = (this.rs = 40), W = (this.rw = Math.ceil(WORLD / S)); this.ri = new Map(); this.lines.forEach((L, l) => { const n = L.p.length / 4, m = L.hw + 4; for (let i = 0; i < (L.closed ? n : n - 1); i++) { const a = i * 4, b = ((i + 1) % n) * 4, x0 = Math.min(L.p[a], L.p[b]) - m, x1 = Math.max(L.p[a], L.p[b]) + m, z0 = Math.min(L.p[a + 2], L.p[b + 2]) - m, z1 = Math.max(L.p[a + 2], L.p[b + 2]) + m; for (let p = Math.floor((x0 + HALF) / S); p <= Math.floor((x1 + HALF) / S); p++) for (let q = Math.floor((z0 + HALF) / S); q <= Math.floor((z1 + HALF) / S); q++) { const k = q * W + p; let e = this.ri.get(k); if (!e) this.ri.set(k, (e = [])); e.push(l, i); } } });
  }
  // Highest drivable surface at or below yRef. Result in this.s: {y, type, lat, line, i, flags}
  ground(x, z, yRef = 1e9) {
    const s = this.s || (this.s = {}); s.y = this.heightAt(x, z); s.type = 'dirt'; s.lake = 0; s.line = -1; s.rail = 0; s.grid = -1; const top = yRef + 1.1;
    for (const g of this.grids) { const dx = x - g.cx, dz = z - g.cz, R = g.R || (g.R = Math.hypot(g.uR, g.vR) + 200); if (dx * dx + dz * dz > R * R) continue; g.toUV(x, z, this.o); const k = g.surf(this.o[0], this.o[1]); if (k === 3) { s.type = 'water'; s.lake = 1; s.grid = g.id; } else if (k && g.outY > s.y - 1.2) { s.y = g.outY; s.grid = g.id; s.type = k === 1 ? 'road' : g.outG ? 'grass' : 'walk'; } }
    const e = this.ri.get(Math.floor((z + HALF) / this.rs) * this.rw + Math.floor((x + HALF) / this.rs));
    if (e) { let bd = 1e9, bl = -1, by = 0; const y0 = s.y, t0 = s.type; for (let q = 0; q < e.length; q += 2) { const L = this.lines[e[q]], n = L.p.length / 4, i = e[q + 1], a = i * 4, b = ((i + 1) % n) * 4, P = L.p, dx = P[b] - P[a], dz = P[b + 2] - P[a + 2], l2 = dx * dx + dz * dz; let t = ((x - P[a]) * dx + (z - P[a + 2]) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = x - P[a] - dx * t, ez = z - P[a + 2] - dz * t, d = Math.hypot(ex, ez), lt = (ex * -dz + ez * dx) / Math.sqrt(l2), yl = lerp(P[a + 1], P[b + 1], t) + (L.bank ? lerp(L.bank[i], L.bank[(i + 1) % n], t) * clamp(lt, -L.hw, L.hw) : 0), y = L.race && L.race.street ? this.grids[0].roadB(x, z, yl) : yl; const hw = L.wid ? lerp(L.wid[i], L.wid[(i + 1) % n], t) : L.hw; if (d > hw + (L.sky && L.br[i] & 1 ? 1 : 2.6) || y > top) continue; const over = d - hw, yy = over > 0 && !(L.br[i] & 1) ? y - over * 0.365 : y; const same = bl === e[q] && Math.abs(y - by) < 1.5, on = bl >= 0 && bd <= 0, over2 = on && over <= 0 && y > by + 1.5; /* along one road the nearest stretch always wins, uphill or down; where decks cross, the upper one does */ if (on && y < by - 1.5) continue; if (over2 || (over < bd && (same || ((yy > s.y - 0.05 || s.type === 'dirt') && yy >= s.y - 0.5)))) { if (same || over2) { s.y = y0; s.type = t0; } bd = over; bl = e[q]; by = y; if (yy > s.y || over <= 0) { s.y = Math.max(yy, over <= 0 ? yy : s.y); s.type = over <= 0 ? 'road' : 'gravel'; } s.line = e[q]; s.i = i; s.lat = lt; s.t = t; s.rail = L.br[i] & L.br[(i + 1) % n]; s.hw = hw; const l = Math.sqrt(l2); s.rx = -dz / l; s.rz = dx / l; s.name = L.name; s.cls = L.cls; } } }
    return s;
  }
  // Ramp walls, pillars and parapets, each filed under the squares it touches; a long one may turn up twice, which does no harm
  makeWallIndex() { const W = this.P.walls, S = 40; if (!W || !W.length) return; this.wi = new Map(); for (let o = 0; o < W.length; o += 7) { const a = Math.abs(W[o + 4]) * W[o + 2] + Math.abs(W[o + 5]) * W[o + 3], b = Math.abs(W[o + 5]) * W[o + 2] + Math.abs(W[o + 4]) * W[o + 3]; for (let p = Math.floor((W[o] - a) / S); p <= Math.floor((W[o] + a) / S); p++) for (let q = Math.floor((W[o + 1] - b) / S); q <= Math.floor((W[o + 1] + b) / S); q++) { const k = p * 4096 + q; let e = this.wi.get(k); if (!e) this.wi.set(k, (e = [])); e.push(o); } } }
  makeBuildingIndex() { this.bi = new Map(); const n = this.B.length / BS, S = 40; for (let i = 0; i < n; i++) { const o = i * BS, r = Math.hypot(this.B[o + 4], this.B[o + 5]) / 2 + 1, x = this.B[o], z = this.B[o + 2]; for (let p = Math.floor((x - r) / S); p <= Math.floor((x + r) / S); p++) for (let q = Math.floor((z - r) / S); q <= Math.floor((z + r) / S); q++) { const k = p * 4096 + q; let e = this.bi.get(k); if (!e) this.bi.set(k, (e = [])); e.push(i); } } }
  // Visit solid shapes near a point: fn(kind, cx, cz, hx, hz, cos, sin, top, ref) with circles as hz<0
  // The real roofs of building i, worked out once when something flies near it: {S: surfaces, T: solid boxes for flat-topped steps}
  roofs(i) {
    if (this.capB !== this.B) { this.capB = this.B; this.capz = new Map(); } let C = this.capz.get(i); if (C) return C; const o = i * BS, B = this.B, S = roofsOf(B, i), hx = B[o + 4] / 2, hz = B[o + 5] / 2; C = { S, T: null, x: B[o], y: B[o + 1], z: B[o + 2], c: Math.cos(B[o + 3]), s: Math.sin(B[o + 3]), hx, hz };
    if (S.length && S.every((q) => q.lo === q.hi)) { C.T = S.map((q) => { const X = q.p.map((k) => k[0]), Z = q.p.map((k) => k[1]), x0 = Math.min(...X), x1 = Math.max(...X), z0 = Math.min(...Z), z1 = Math.max(...Z); return [(x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2, q.c]; }).filter((q) => q[2] > 2.5 && q[3] > 2.5).sort((a, b) => a[4] - b[4]); if (C.T.length) C.T[0].splice(0, 4, 0, 0, Math.max(hx, C.T[0][2]), Math.max(hz, C.T[0][3])); else C.T = null; }
    this.capz.set(i, C); return C;
  }
  // Height of building i's roof over a point, below `lim`; -1e4 beside it. near: take the closest point of the building instead
  roofAt(i, x, z, lim = 1e9, near = false) {
    const C = this.roofs(i), dx = x - C.x, dz = z - C.z; let X = dx * C.c + dz * C.s, Z = -dx * C.s + dz * C.c, t = -1e4; if (near) { X = clamp(X, 0.3 - C.hx, C.hx - 0.3); Z = clamp(Z, 0.3 - C.hz, C.hz - 0.3); }
    for (const q of C.S) { const y = C.y + clamp(q.a * X + q.b * Z + q.c, q.lo, q.hi); if (y <= t || y > lim) continue; const P = q.p; let sg = 0, ok = true; for (let k = 0; k < P.length && ok; k++) { const A = P[k], D = P[(k + 1) % P.length], e = (D[0] - A[0]) * (Z - A[1]) - (D[1] - A[1]) * (X - A[0]); if (Math.abs(e) < 1e-6) continue; if (!sg) sg = Math.sign(e); else if (Math.sign(e) !== sg) ok = false; } if (ok) t = y; } return t;
  }
  solids(x, z, r, fn) {
    const S = 40, seen = this._seen || (this._seen = new Set()); seen.clear(); for (let p = Math.floor((x - r) / S); p <= Math.floor((x + r) / S); p++) for (let q = Math.floor((z - r) / S); q <= Math.floor((z + r) / S); q++) { const e = this.bi.get(p * 4096 + q); if (e) for (const i of e) { if (seen.has(i)) continue; seen.add(i); const o = i * BS, B = this.B, a = B[o + 3], k = B[o + 7], C = this.capB === B && this.capz.get(i); if (C && C.T && k !== KIND.FLAT) { for (const q of C.T) fn('b', C.x + C.c * q[0] - C.s * q[1], C.z + C.s * q[0] + C.c * q[1], q[2], q[3], C.c, C.s, C.y + q[4], i); continue; } const top = C ? Math.max(B[o + 1] + 2, this.roofAt(i, x, z, 1e9, true)) : B[o + 1] + B[o + 6]; if (k === KIND.TANK) fn('b', B[o], B[o + 2], B[o + 4] / 2, -1, 1, 0, top, i); else if (k === KIND.FLAT) for (let f = 0; f < 4; f++) { const c = Math.cos(a), n = Math.sin(a), l = (f - 1.5) * B[o + 5] * 0.25; fn('b', B[o] - n * l, B[o + 2] + c * l, lerp(B[o + 4] / 2, 1.6, (f + 0.5) / 4), B[o + 5] / 8, c, n, top, i); } else fn('b', B[o], B[o + 2], B[o + 4] / 2, B[o + 5] / 2, Math.cos(a), Math.sin(a), top, i); } }
    for (const k in this.pools) { const pl = this.pools[k], I = pl.info; if (!I.r && !I.box) continue; pl.near(x, z, r + (I.box ? 6 : 1), (i, d, o) => { const s = d[o + 4], a = -d[o + 3]; if (I.r) fn('p', d[o], d[o + 2], I.r * s, -1, 1, 0, d[o + 1] + 6, [pl, i]); else fn('p', d[o], d[o + 2], I.box[0] * s, I.box[1] * s, Math.cos(a), Math.sin(a), d[o + 1] + 2.5, [pl, i]); }); }
    const T = this.veg.hits; if (T) for (let i = 0; i < T.length; i += 4) if (Math.abs(T[i] - x) < r && Math.abs(T[i + 2] - z) < r) fn('t', T[i], T[i + 2], 0.28 * T[i + 3], -1, 1, 0, T[i + 1] + 7, null);
    this.venues.solids(x, z, r, fn); if (this.wi) { const W = this.P.walls; for (let p = Math.floor((x - r) / S); p <= Math.floor((x + r) / S); p++) for (let q = Math.floor((z - r) / S); q <= Math.floor((z + r) / S); q++) { const e = this.wi.get(p * 4096 + q); if (e) for (const o of e) fn('l', W[o], W[o + 1], W[o + 2], W[o + 3], W[o + 4], W[o + 5], W[o + 6], null); } }
    for (const c of this.cols) { const dx = c.x - x, dz = c.z - z; if (dx * dx + dz * dz > 40000) continue; const q = c.c; if (q[0] === 'box') { const X = c.x + c.cs * q[1] - c.sn * q[2], Z = c.z + c.sn * q[1] + c.cs * q[2]; fn('l', X, Z, q[3], q[4], c.cs, c.sn, c.top ?? 1e4, null); } else if (q[0] === 'ell') fn('l', c.x, c.z, q[1] * 0.9, q[2] * 0.9, c.cs, c.sn, c.top ?? 1e4, null); else fn('l', c.x + c.cs * q[0] - c.sn * q[1], c.z + c.sn * q[0] + c.cs * q[1], q[2], -1, 1, 0, c.top ?? 1e4, null); }
  }
  // Human-readable area name for the HUD
  place(x, z) {
    if (this.isle && z > 3400) return z > ISLE.z0 - 20 && Math.abs(x) < 3200 ? ISLE.name : Math.abs(x) < 460 && z < ISLE.z0 ? ISLE.bridge : 'Kian Sound';
    for (const g of this.grids) { g.toUV(x, z, this.o); const [u, v] = this.o; if (g.rad(u, v) < 1.12) { if (g.id) return g.name; return areaAt(u, v).name; } }
    if (Math.abs(x - AIRFIELD.x) < 950 && Math.abs(z - AIRFIELD.z) < 280) return 'Kestrel Airfield'; if (Math.abs(x - CIRCUIT.x) < 420 && Math.abs(z - CIRCUIT.z) < 760) return 'Halden Circuit'; if (Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz) < 1.9) return 'Mirror Lake'; if (Math.abs(x - 4000) < 420 && z > 1000) return 'Mallory Bay'; if (z > 2900) return 'Marina Beach'; const h = this.heightAt(x, z); if (h > 260 && x > -2500) return 'Mount Halden'; if (Math.hypot(x + 600, z + 4020) < 1500) return 'Summit Range'; if (x < -3500 && z < 300) return 'Western Pines'; if (x < -3400) return 'Sandhook Coast'; if (x > 3300 && z < -1400) return 'Fairhollow Farmland'; if (z < -2700) return 'North Shore'; return x > 3300 ? 'East Shore' : 'Kian Outskirts';
  }
}
