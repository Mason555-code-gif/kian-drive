// Streets and buildings share a few large buffers. A page of tiles goes to the graphics chip as one state change and one call with a list of index runs: only the patches that can be seen, nearest first.
import * as THREE from 'three';
import { VIEW, SUN0, SUN2, CUBE, ball, stage } from './passes.js';
class Space {
  constructor(n) { this.f = [[0, n]]; }
  take(n) { let b = -1; for (let i = 0; i < this.f.length; i++) if (this.f[i][1] >= n && (b < 0 || this.f[i][1] < this.f[b][1])) b = i; if (b < 0) return -1; const q = this.f[b], o = q[0]; q[0] += n; q[1] -= n; if (!q[1]) this.f.splice(b, 1); return o; }
  give(o, n) { const f = this.f; let i = 0; while (i < f.length && f[i][0] < o) i++; f.splice(i, 0, [o, n]); if (i + 1 < f.length && f[i][0] + f[i][1] === f[i + 1][0]) { f[i][1] += f[i + 1][1]; f.splice(i + 1, 1); } if (i && f[i - 1][0] + f[i - 1][1] === f[i][0]) { f[i - 1][1] += f[i][1]; f.splice(i, 1); } }
}
let multi; const BAND = [60, 260, 1e9];
// A list of index runs into one page, drawn in a single call
class Run extends THREE.Mesh {
  constructor(g, mat, cast) { super(g, mat); this.st = new Int32Array(128); this.ct = new Int32Array(128); this.n = this.tri = 0; this.end = -1; this.frustumCulled = false; this.matrixAutoUpdate = false; this.castShadow = cast; this.receiveShadow = true; this.visible = false; }
  reset() { this.n = this.tri = 0; this.end = -1; }
  push(a, c) { this.tri += c; if (a === this.end) this.ct[this.n - 1] += c; else { if (this.n >= this.st.length) { const s = new Int32Array(this.n * 2), t = new Int32Array(this.n * 2); s.set(this.st); t.set(this.ct); this.st = s; this.ct = t; } this.st[this.n] = a * 4; this.ct[this.n++] = c; } this.end = a + c; }
  draw(r) { if (!this.n) return; const gl = r.getContext(); if (multi === undefined) multi = gl.getExtension('WEBGL_multi_draw'); if (multi) multi.multiDrawElementsWEBGL(gl.TRIANGLES, this.ct, 0, gl.UNSIGNED_INT, this.st, 0, this.n); else for (let i = 0; i < this.n; i++) gl.drawElements(gl.TRIANGLES, this.ct[i], gl.UNSIGNED_INT, this.st[i]); r.info.update(this.tri, gl.TRIANGLES, 1); }
  onAfterRender(r) { this.draw(r); }
  onAfterShadow(r) { this.draw(r); }
}
class Page {
  constructor(A, nv, ni) {
    const g = (this.g = new THREE.BufferGeometry()), I = (this.I = new THREE.InterleavedBuffer(new Float32Array(nv * 8), 8)); g.setAttribute('position', new THREE.InterleavedBufferAttribute(I, 3, 0)); g.setAttribute('uv', new THREE.InterleavedBufferAttribute(I, 2, 3)); g.setAttribute('aX', new THREE.InterleavedBufferAttribute(I, 3, 5)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(nv * 4), 4, true)); g.setAttribute('aA', new THREE.BufferAttribute(new Uint8Array(nv * 4), 4, true)); g.setAttribute('aB', new THREE.BufferAttribute(new Uint8Array(nv * 4), 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(ni), 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); g.setDrawRange(0, 0);
    this.sv = new Space(nv); this.si = new Space(ni); this.list = []; this.order = A.order; this.sun = new Run(g, A.mat, true); this.side = new Run(g, A.mat, false); /* two lists: shadow maps are drawn in the middle of whichever picture comes first */ this.band = BAND.map(() => new Run(g, A.mat, false)); this.near = BAND.map(() => []); A.root.add(this.sun, this.side, ...this.band);
  }
  put(g) {
    const v = this.sv.take(g.nv); if (v < 0) return null; const i = this.si.take(g.ni); if (i < 0) { this.sv.give(v, g.nv); return null; } const A = this.g.attributes, X = this.g.index, J = X.array, K = g.i; this.I.array.set(g.v.length > g.nv * 8 ? g.v.subarray(0, g.nv * 8) : g.v, v * 8); this.I.addUpdateRange(v * 8, g.nv * 8); this.I.needsUpdate = true; for (const [a, b] of [[A.normal, g.n], [A.aA, g.a], [A.aB, g.b]]) { a.array.set(b.length > g.nv * 4 ? b.subarray(0, g.nv * 4) : b, v * 4); a.addUpdateRange(v * 4, g.nv * 4); a.needsUpdate = true; } for (let k = 0; k < g.ni; k++) J[i + k] = K[k] + v; X.addUpdateRange(i, g.ni); X.needsUpdate = true;
    const h = { page: this, v, i, nv: g.nv, n: g.ni, s: g.sp, r: g.r, visible: false, coarse: false }; this.list.push(h); return h;
  }
  drop(h) { const k = this.list.indexOf(h); if (k < 0) return; this.list.splice(k, 1); this.sv.give(h.v, h.nv); this.si.give(h.i, h.n); }
  // For a shadow map, the mirror or the reflection cube. Coarse tiles stand in for detailed ones where the difference cannot be seen: the widest shadow map and reflections on the paint.
  pick(p, id) { const sun = id >= SUN0 && id <= SUN2, R = sun ? this.sun : this.side, far = id === SUN2 || id === CUBE, np = id === CUBE ? 24 : 16; /* the mirror's near plane is tilted onto the water: only the four sides count there, as for the sun */ R.reset(); for (const h of this.list) { if (!(far ? h.coarse : h.visible)) continue; const s = h.s, k = ball(p, s[0], s[1], s[2], s[3], np); if (!k) continue; const r = h.r; if (k === 2 || r.length < 12) { R.push(h.i, h.n); continue; } for (let q = 0; q < r.length; q += 6) if (ball(p, r[q + 2], r[q + 3], r[q + 4], r[q + 5], np)) R.push(h.i + r[q], r[q + 1]); } R.visible = R.n > 0; }
  // For the view itself: every patch in sight, sorted by distance into three bands that are drawn one after the other across all pages, so that what is hidden is never worked out
  view(p, x, z) {
    const N = this.near; for (const a of N) a.length = 0; for (const h of this.list) { if (!h.visible) continue; const s = h.s, k = ball(p, s[0], s[1], s[2], s[3]); if (!k) continue; const r = h.r; for (let q = 0; q < r.length; q += 6) { if (k === 1 && !ball(p, r[q + 2], r[q + 3], r[q + 4], r[q + 5])) continue; const d = Math.max(0, Math.hypot(r[q + 2] - x, r[q + 4] - z) - r[q + 5] * 0.7); N[d < BAND[0] ? 0 : d < BAND[1] ? 1 : 2].push([d, h.i + r[q], r[q + 1]]); } }
    N.forEach((a, i) => { const R = this.band[i]; R.reset(); R.visible = a.length > 0; if (!a.length) return; a.sort(i < 2 ? (q, w) => q[0] - w[0] : (q, w) => q[1] - w[1]); for (const q of a) R.push(q[1], q[2]); let m = 1e9; for (const q of a) if (q[0] < m) m = q[0]; R.renderOrder = 1 + i * 0.25 + this.order + Math.min(0.09, m * 2e-5); });
  }
  layers(m) { for (const q of this.band) m = q.visible ? q.layers.mask : m; this.sun.layers.mask = this.side.layers.mask = m; }
  dispose(root) { root.remove(this.sun, this.side, ...this.band); this.g.dispose(); }
}
export class Arena {
  constructor(root, mat, { cast = false, order = 0, nv = 131072, ni = 262144 } = {}) { this.root = root; this.mat = mat; this.cast = cast; this.order = order; this.nv = nv; this.ni = ni; this.pages = []; stage(this); }
  page(nv, ni) { const p = new Page(this, nv, ni); this.pages.push(p); return p; }
  add(g) { for (const p of this.pages) { const h = p.put(g); if (h) return h; } return this.page(Math.max(this.nv, g.nv), Math.max(this.ni, g.ni)).put(g); }
  drop(h) { h.page.drop(h); }
  clear() { for (const p of this.pages) p.dispose(this.root); this.pages = []; }
  // called by the pass lists (passes.js)
  begin(id, p, cam) { if (id === VIEW) { const e = cam.matrixWorld.elements; for (const q of this.pages) q.view(p, e[12], e[14]); return; } const sun = id >= SUN0 && id <= SUN2; if (sun && !this.cast) return; for (const q of this.pages) { q.layers(q.band[0].layers.mask); q.pick(p, id); if (!sun) q.was = q.band.map((b) => { const v = b.visible; b.visible = false; return v; }); } }
  end(id) { const sun = id >= SUN0 && id <= SUN2; for (const q of this.pages) { (sun ? q.sun : q.side).visible = false; if (!sun && q.was) { q.band.forEach((b, i) => { b.visible = q.was[i]; }); q.was = null; } } }
}
