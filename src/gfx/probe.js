// Local reflection cube that follows the player's car, refreshed one face per frame.
import * as THREE from 'three';
import { G } from './core.js';
import { CUBE, sideLists, sideDone } from './passes.js';
const D = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], U = [[0, -1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0], [0, -1, 0]];
export class Probe {
  constructor(r, sky, size) { this.r = r; this.sky = sky; this.rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.lod = Math.log2(size) - 1; this.i = 0; this.cam = new THREE.PerspectiveCamera(-90, 1, 0.4, 900); this.fresh = 6; if (r.capabilities.reversedDepthBuffer) this.cam._reversedDepth = true; this.f = new THREE.Vector3(); }
  bind(u) { u.tProbe.value = this.rt.texture; u.uProbe.value.set(this.lod, 0); u.uProbeOn.value = 1; }
  face(scene, p, i) { const c = this.cam; c.position.copy(p); c.up.fromArray(U[i]); c.lookAt(this.f.fromArray(D[i]).add(p)); c.updateMatrixWorld(); c.updateProjectionMatrix(); const r = this.r, a = r.autoClear, mips = this.rt.texture.generateMipmaps; this.rt.texture.generateMipmaps = i === 5; r.setRenderTarget(this.rt, i); r.autoClear = true; r.setClearColor(0, 1); this.sky.envScene.children[0].position.copy(p); this.sky.envScene.updateMatrixWorld(true); r.render(this.sky.envScene, c); r.autoClear = false; sideLists(CUBE, c); r.render(scene, c); sideDone(CUBE); r.autoClear = a; this.rt.texture.generateMipmaps = mips; this.sky.envScene.children[0].position.set(0, 0, 0); this.sky.envScene.updateMatrixWorld(true); r.setRenderTarget(null); }
  // Call with the player car and other non-reflected objects hidden.
  update(scene, p, all) { if (all || this.fresh) { for (let i = 0; i < 6; i++) this.face(scene, p, i); this.fresh = 0; return; } this.face(scene, p, this.i); this.i = (this.i + 1) % 6; }
  dispose() { this.rt.dispose(); }
}
