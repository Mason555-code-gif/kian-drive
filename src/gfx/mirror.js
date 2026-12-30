// Planar reflection for still water, and for wet streets around the player: the scene drawn once more, seen from below the surface. Costs nothing unless some of that water is really on screen.
import * as THREE from 'three';
import { G, Pass, rt } from './core.js';
import { MIRROR, sideLists, sideDone } from './passes.js';
const F = new THREE.Vector3(), UP = new THREE.Vector3(), N = new THREE.Vector3(), O = new THREE.Vector3(), C4 = new THREE.Vector4(), Q = new THREE.Vector4();

export class Mirror {
  constructor(r) { this.r = r; this.gl = r.getContext(); this.rev = r.capabilities.reversedDepthBuffer; this.cam = new THREE.PerspectiveCamera(); if (this.rev) this.cam._reversedDepth = true; this.n = 0; this.live = false; this.w = this.h = 0; this.free = []; this.k = 0; this.much = -1e9; this.dot = rt(1, 1, { type: THREE.UnsignedByteType }); this.pSeen = new Pass(`uniform sampler2D tB; uniform float uF; void main(){ ivec2 s=textureSize(tB,0); vec2 j=fract(uF*vec2(.7549,.5698)); int n=0; for(int y=0;y<20;y++)for(int x=0;x<36;x++){ float a=texelFetch(tB,ivec2((vec2(x,y)+j)/vec2(36.,20.)*vec2(s)),0).a; if(a>.6&&a<.72)n++; } if(n<2)discard; o=vec4(1.); }`, { tB: { value: null }, uF: { value: 0 } }); }
  size(w, h) { if (w === this.w && h === this.h) return; this.dispose(); this.w = w; this.h = h; this.sc = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true }); this.sc.depthTexture = new THREE.DepthTexture(w, h, this.rev ? THREE.FloatType : THREE.UnsignedIntType); this.sc.depthTexture.format = THREE.DepthFormat; this.out = rt(w, h); }
  dispose() { for (const t of [this.sc, this.out]) if (t) t.dispose(); this.sc = this.out = null; this.w = this.h = 0; G.uMirY.value.y = 0; }
  // Ask the graphics chip, while the real picture is drawn, whether any pixel of this water got through
  watch(m) {
    const gl = this.gl, s = (m.userData.seen = { at: -1e9, q: null, open: false });
    m.onBeforeRender = () => { if (!this.live || s.q) return; s.q = this.free.pop() || gl.createQuery(); s.open = true; gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, s.q); }; m.onAfterRender = () => { if (s.open) { s.open = false; gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE); } };
  }
  // Is there enough water in the picture to be worth a mirror? 720 points spread over it are checked on the graphics chip; the answer is picked up a few frames later, without waiting.
  measure(buf) { const gl = this.gl; if (this.mq) { if (!gl.getQueryParameter(this.mq, gl.QUERY_RESULT_AVAILABLE)) return; if (gl.getQueryParameter(this.mq, gl.QUERY_RESULT)) this.much = this.n; this.free.push(this.mq); } this.mq = this.free.pop() || gl.createQuery(); this.pSeen.u.tB.value = buf; this.pSeen.u.uF.value = this.n % 64; this.r.setRenderTarget(this.dot); gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, this.mq); this.pSeen.render(this.r, this.dot); gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE); }
  // The water to reflect in: whatever was visible a moment ago, nearest first
  pick(waters, cam) {
    const gl = this.gl; this.n++; let best = null, bd = 1e9; for (const m of waters) { if (!m.userData.seen) this.watch(m); const s = m.userData.seen; if (s.q && !s.open && gl.getQueryParameter(s.q, gl.QUERY_RESULT_AVAILABLE)) { if (gl.getQueryParameter(s.q, gl.QUERY_RESULT)) s.at = this.n; this.free.push(s.q); s.q = null; }
      const y = m.userData.level; if (this.n - s.at > 24 || cam.position.y < y + 0.15) continue; const b = m.geometry.boundingSphere || (m.geometry.computeBoundingSphere(), m.geometry.boundingSphere), R = b.radius * Math.max(m.scale.x, m.scale.z), d = R > 9000 ? 500 + (cam.position.y - y) : Math.max(0, Math.hypot(b.center.x * m.scale.x + m.position.x - cam.position.x, b.center.z * m.scale.z + m.position.z - cam.position.z) - R); if (d < bd) { bd = d; best = m; } }
    this.near = bd; return this.n - this.much > 40 ? null : best;
  }
  render(scene, cam, y, hide, resolve) {
    const c = this.cam, r = this.r, p = cam.position; cam.getWorldDirection(F); UP.set(0, 1, 0).applyQuaternion(cam.quaternion); c.position.set(p.x, 2 * y - p.y, p.z); c.up.set(UP.x, -UP.y, UP.z); c.lookAt(p.x + F.x, 2 * y - p.y - F.y, p.z + F.z); c.near = cam.near; c.far = cam.far; c.updateMatrixWorld(); c.projectionMatrix.copy(cam.projectionMatrix);
    // tilt the near plane onto the water so nothing below the surface shows
    const e = c.projectionMatrix.elements; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); N.set(0, 1, 0).transformDirection(c.matrixWorldInverse); O.set(p.x, y - 0.06, p.z).applyMatrix4(c.matrixWorldInverse); C4.set(N.x, N.y, N.z, -N.dot(O)); Q.set(Math.sign(C4.x), Math.sign(C4.y), this.rev ? 0 : 1, 1).applyMatrix4(c.projectionMatrixInverse); const k = (this.rev ? 1 : 2) / C4.dot(Q);
    if (this.rev) { e[2] = -k * C4.x; e[6] = -k * C4.y; e[10] = -1 - k * C4.z; e[14] = -k * C4.w; } else { e[2] = k * C4.x; e[6] = k * C4.y; e[10] = k * C4.z + 1; e[14] = k * C4.w; } c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const was = hide.map((o) => o.visible); for (const o of hide) o.visible = false; G.uMirY.value.y = 0; sideLists(MIRROR, c); r.setRenderTarget(this.sc); r.render(scene, c); sideDone(MIRROR); hide.forEach((o, i) => { o.visible = was[i]; }); resolve(c, this.sc, this.out);
    G.tMir.value = this.out.texture; G.uMirM.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); G.uMirY.value.set(y, this.k);
  }
}
