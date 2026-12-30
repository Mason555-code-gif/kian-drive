// Continuous-LOD terrain: one 32x32 grid instanced over a quadtree, displaced and morphed on the GPU.
import * as THREE from 'three';
import { terrainMaterial } from './materials.js';
import { HALF, WORLD } from './plan.js';
export class Terrain {
  constructor(mm, mat = null, isle = null) {
    this.isle = isle; this.mm = [mm]; let n = 64; while (n > 1) { const a = this.mm[this.mm.length - 1], m = n / 2, b = new Float32Array(m * m * 2); for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { let lo = 1e9, hi = -1e9; for (const [p, q] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const o = ((j * 2 + q) * n + i * 2 + p) * 2; lo = Math.min(lo, a[o]); hi = Math.max(hi, a[o + 1]); } b[(j * m + i) * 2] = lo; b[(j * m + i) * 2 + 1] = hi; } this.mm.push(b); n = m; }
    const g = new THREE.InstancedBufferGeometry(), P = [], I = [], S = 32; for (let j = 0; j <= S; j++) for (let i = 0; i <= S; i++) P.push(i / S, 0, j / S); for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const a = j * (S + 1) + i, b = a + 1, c = a + S + 1, d = c + 1; I.push(a, d, b, a, c, d); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(I); this.att = new THREE.InstancedBufferAttribute(new Float32Array(4 * 700), 4); this.att.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iNode', this.att); this.g = g;
    this.mesh = new THREE.Mesh(g, mat || terrainMaterial()); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1.45; this.mesh.receiveShadow = true; this.mesh.matrixAutoUpdate = false; this.box = new THREE.Box3(); this.fr = new THREE.Frustum(); this.M = new THREE.Matrix4(); this.view = 1;
  }
  update(cam, wide = false) {
    this.M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.fr.setFromProjectionMatrix(this.M, THREE.WebGLCoordinateSystem, cam.reversedDepth); let n = 0; const A = this.att.array, px = cam.position.x, py = cam.position.y, pz = cam.position.z, r0 = 390 * this.view, T = this; let off = 0; const cut = T.isle ? 7 : 99; // the last 1280 m row is the outer island's, drawn where it really lies
    const rec = (L, i, j) => {
      if (L === 3 && j === cut && !off) return; const s = 160 * (1 << L), x = -HALF + i * s, z = -HALF + j * s + off, o = (j * (64 >> L) + i) * 2, lo = T.mm[L][o], hi = T.mm[L][o + 1]; if (hi < -5) return;
      T.box.min.set(x, lo, z); T.box.max.set(x + s, hi, z + s); if (!wide && !T.fr.intersectsBox(T.box)) return;
      const dx = Math.max(x - px, 0, px - x - s), dz = Math.max(z - pz, 0, pz - z - s), dy = Math.max(lo - py, 0, py - hi), d = Math.hypot(dx, dz, dy);
      if (L > 0 && d < r0 * (1 << (L - 1))) { rec(L - 1, i * 2, j * 2); rec(L - 1, i * 2 + 1, j * 2); rec(L - 1, i * 2, j * 2 + 1); rec(L - 1, i * 2 + 1, j * 2 + 1); } else if (n < 700) { A[n * 4] = x; A[n * 4 + 1] = z; A[n * 4 + 2] = s; A[n * 4 + 3] = r0 * (1 << L); n++; }
    };
    rec(6, 0, 0); if (T.isle) { off = T.isle.shift; for (let i = 0; i < 8; i++) rec(3, i, cut); } this.att.clearUpdateRanges(); this.att.addUpdateRange(0, n * 4); this.att.needsUpdate = true; this.g.instanceCount = n; this.count = n;
  }
}
