// Nitrous at the tailpipes: a jet of flame from every pipe, ribbons of light that hang in the air behind the car, and a glow on the road.
// The Roadster's cold-gas nozzles use the same machinery with white vapour in place of fire; each nozzle has its own direction and strength.
import * as THREE from 'three';
import { G } from './core.js';
const GB = 'layout(location=1) out highp vec4 gB;\n', PUFF = 13, PIPES = 10, PTS = 44, LIFE = 0.62, ROPES = 3;
const NOISE = 'float h1(float n){ return fract(sin(n)*43758.5453); } float n1(float x){ float i=floor(x),f=fract(x); f*=f*(3.-2.*f); return mix(h1(i),h1(i+1.),f); }\n';
const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide };

export class Jets {
  constructor(scene) {
    this.live = false; this.kick = 0; this.u = { uTime: G.uTime, uCam: G.uCam, tNoise: G.tNoise, uP: { value: 0 }, uKick: { value: 0 }, uEv: { value: 0 }, uCold: { value: 0 }, uE: { value: 1 } }; const dyn = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); return a; };
    // ---- the flames: one long blade per pipe for the sharp core, and a row of soft puffs that give it a body from every side, also when seen from right behind
    const g = new THREE.InstancedBufferGeometry(), N = PIPES * (PUFF + 1); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.a = dyn(N, 4); this.b = dyn(N, 4); this.c = dyn(N, 2); g.setAttribute('iA', this.a); g.setAttribute('iB', this.b); g.setAttribute('iC', this.c); this.g = g; g.instanceCount = 0;
    this.flame = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...ADD, uniforms: this.u, vertexShader: NOISE + `attribute vec4 iA,iB; attribute vec2 iC; uniform float uTime,uP,uKick; uniform vec3 uCam; varying vec2 vU; varying vec3 vF;
      void main(){ vU=position.xy; float f=iA.w,r=iB.w,sd=iC.x; vec3 L=iB.xyz*(uP*iC.y*(1.+.75*uKick)*(.86+.28*n1(uTime*31.+sd*7.))),p; vF=vec3(f,sd,iC.y);
        if(f<0.){ vec3 m=iA.xyz+L*(position.y*.5+.5); vec3 s=cross(normalize(iB.xyz),normalize(m-uCam)); s/=max(length(s),.12); p=m+s*position.x*r*4.; }
        else { vec3 c=iA.xyz+L*f+vec3(n1(uTime*23.+sd*5.+f*4.)-.5,n1(uTime*27.+sd*9.+f*4.+3.)-.5,n1(uTime*25.+sd*3.+f*4.+7.)-.5)*r*1.5*f; float w=r*(1.3+5.4*f*(1.-f)-.2*f)*(1.+.5*uKick); p=c+(vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0])*position.x+vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1])*position.y)*w*2.; }
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: GB + NOISE + `varying vec2 vU; varying vec3 vF; uniform float uTime,uP,uKick,uEv,uCold,uE; uniform sampler2D tNoise;
      vec3 ramp(float f){ vec3 c=mix(vec3(9.,17.,30.),vec3(.8,4.6,26.),smoothstep(0.,.26,f)); c=mix(c,vec3(7.,1.4,20.),smoothstep(.4,1.,f)); c=mix(c,vec3(.6,13.,20.)*(1.-.55*f),uEv); return mix(c,mix(vec3(8.,10.,12.),vec3(2.2,2.6,3.),smoothstep(0.,.7,f)),uCold); }
      void main(){ vec3 c; if(vF.x<0.){ float y=vU.y*.5+.5,n=texture2D(tNoise,vec2(vU.x*.05+vF.y,y*.3-uTime*2.4)).r,m=texture2D(tNoise,vec2(vU.x*.16+vF.y*1.7,y*.75-uTime*3.7)).r; float x=abs(vU.x+(n-.5)*.9*y),w=mix(.26,.62,smoothstep(0.,.22,y))*pow(1.-y,.75)*(.45+1.1*m);
          float e=smoothstep(w,w*.35,x),i=smoothstep(w*.55,0.,x),d=pow(.5+.5*cos(y*26.-1.),4.)*exp(-y*3.)*smoothstep(.16,0.,abs(vU.x))*(1.-uEv); c=ramp(min(1.,y*1.05+.18*(1.-i)))*(e*.26+i*.55)*(1.-.45*y)+vec3(9.,12.,16.)*(d*.7+smoothstep(.2,0.,abs(vU.x))*exp(-y*6.)); }
        else { float d=dot(vU,vU); if(d>1.)discard; float n=texture2D(tNoise,vU*.12+vec2(vF.y*.37+vF.x,-uTime*1.9)).r,k=pow(1.-d,2.)*(.2+1.5*n*n+.3*n); c=ramp(vF.x)*k*.12*(1.-.55*vF.x); }
        gl_FragColor=vec4(c*uP*vF.z*uE*(1.+.8*uKick),0.); gB=vec4(0.); }` })); this.flame.renderOrder = 9;
    // ---- the ribbons: each pipe leaves one broad band and two thin strands that wind round it
    const M = PIPES * ROPES * PTS * 2, q = new THREE.BufferGeometry(); this.pos = new THREE.BufferAttribute(new Float32Array(M * 3), 3); this.sh = new THREE.BufferAttribute(new Float32Array(M * 4), 4); for (const a of [this.pos, this.sh]) a.setUsage(THREE.DynamicDrawUsage); q.setAttribute('position', this.pos); q.setAttribute('iS', this.sh); const I = []; for (let r = 0; r < PIPES * ROPES; r++) for (let i = 0; i < PTS - 1; i++) { const o = (r * PTS + i) * 2; I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } q.setIndex(I); q.setDrawRange(0, 0); this.q = q;
    this.rib = new THREE.Mesh(q, new THREE.ShaderMaterial({ ...ADD, uniforms: this.u, vertexShader: 'attribute vec4 iS; varying vec4 vS; void main(){ vS=iS; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
      fragmentShader: GB + `varying vec4 vS; uniform float uEv,uCold,uE; uniform sampler2D tNoise; void main(){ float x=abs(vS.x),t=vS.y,n=texture2D(tNoise,vec2(vS.w*.021,vS.x*.06+vS.z)).r; float core=pow(1.-x,7.),halo=pow(1.-x,2.)*.24; vec3 c=mix(vec3(.7,3.2,13.),vec3(4.6,.9,11.),smoothstep(.05,.6,t)); c=mix(c,vec3(.3,6.,9.),uEv); c=mix(c,vec3(1.6,1.9,2.2),uCold); c=mix(c,vec3(5.,8.,13.),core*(1.-t)*(1.-t)*.8); float fade=(1.-t)*(1.-t)*smoothstep(.01,.13,t); gl_FragColor=vec4(c*(core+halo)*fade*(.35+1.3*n)*vS.z*uE,0.); gB=vec4(0.); }` })); this.rib.renderOrder = 8;
    // ---- light on the road behind the car
    const f = new THREE.PlaneGeometry(2, 2); f.rotateX(-Math.PI / 2); this.pool = new THREE.Mesh(f, new THREE.ShaderMaterial({ ...ADD, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12, uniforms: this.u, vertexShader: 'varying vec2 vU; void main(){ vU=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: GB + 'varying vec2 vU; uniform float uP,uKick,uTime,uEv,uCold,uE; void main(){ float d=dot(vU,vU); if(d>1.)discard; float k=pow(1.-d,2.4)*(.86+.14*sin(uTime*71.)); gl_FragColor=vec4(mix(vec3(.05,.17,.72),vec3(.02,.4,.62),uEv)*(1.-uCold)*k*uP*uE*(1.+uKick),0.); gB=vec4(0.); }' })); this.pool.renderOrder = 2;
    for (const m of [this.flame, this.rib, this.pool]) { m.frustumCulled = false; m.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); m.visible = false; scene.add(m); }
    this.H = Array.from({ length: PIPES }, () => ({ n: 0, x: new Float32Array(PTS), y: new Float32Array(PTS), z: new Float32Array(PTS), t: new Float32Array(PTS), s: new Float32Array(PTS), k: new Float32Array(PTS) })); this.d = new THREE.Vector3(); this.v = new THREE.Vector3(); this.clock = 0; this.len = 0;
  }
  off() { if (!this.live) return; this.live = false; this.kick = 0; for (const h of this.H) h.n = 0; for (const m of [this.flame, this.rib, this.pool]) m.visible = false; }
  hit() { this.kick = 1; }
  // ex: how much to dim them for the camera's exposure, so they look the same at noon and at night
  // P: tailpipes in car space [x, y, z, radius], for cold gas followed by direction x y z, strength 0..1 and length (m); on: 0..1; cam: camera position; gy: height of the road
  update(dt, group, P, R, on, ev, speed, cam, gy, ex = 1, cold = 0) {
    this.clock += dt; this.kick = Math.max(0, this.kick - dt * 3.4); if (on < 0.004 && !this.H.some((h) => h.n)) { this.off(); return; } this.live = true; const n = Math.min(PIPES, P.length), U = this.u; U.uP.value = on; U.uKick.value = this.kick * this.kick; U.uEv.value = ev && !cold ? 1 : 0; U.uCold.value = cold; U.uE.value = ex; const lit = on > 0.004, A = this.a.array, B = this.b.array, C = this.c.array, v = this.v, L0 = (ev ? 0.7 : 1.4) + Math.min(0.6, speed * 0.009); let k = 0; this.len += speed * dt;
    // direction of the jet: straight back and a touch down
    let bx = -R[6], by = -R[7] - 0.03, bz = -R[8]; const tx = bx, tz = bz;
    for (let i = 0; i < n; i++) {
      const p = P[i], w = p[7] ?? 1, L = p[8] || L0; if (p[7] !== undefined) { bx = R[0] * p[4] + R[3] * p[5] + R[6] * p[6]; by = R[1] * p[4] + R[4] * p[5] + R[7] * p[6]; bz = R[2] * p[4] + R[5] * p[5] + R[8] * p[6]; } const r = Math.min(0.075, Math.max(0.042, p[3] || 0.05)), h = this.H[i]; v.set(p[0], p[1], p[2]).applyQuaternion(group.quaternion).add(group.position); if (lit && w > 0.02) for (let j = -1; j < PUFF; j++) { const o = k * 4; A[o] = v.x; A[o + 1] = v.y; A[o + 2] = v.z; A[o + 3] = j < 0 ? -1 : j / (PUFF - 1); B[o] = bx * L; B[o + 1] = by * L; B[o + 2] = bz * L; B[o + 3] = r; C[k * 2] = i * 1.37; C[k * 2 + 1] = w; k++; }
      // history of the pipe's place: newest first
      while (h.n && this.clock - h.t[h.n - 1] > LIFE) h.n--; const jump = h.n && Math.hypot(h.x[0] - v.x, h.y[0] - v.y, h.z[0] - v.z); if (jump > 14) h.n = 0; if (cold && i > 3) h.n = 0; else if (on * w > 0.02 || h.n) { if (h.n < 2 || this.clock - h.t[1] > LIFE / (PTS - 6)) { const m = Math.min(h.n, PTS - 1); for (const q of [h.x, h.y, h.z, h.t, h.s, h.k]) q.copyWithin(1, 0, m); h.n = m + 1; } h.x[0] = v.x + bx * 0.1; h.y[0] = v.y; h.z[0] = v.z + bz * 0.1; h.t[0] = this.clock; h.s[0] = this.len; h.k[0] = on * w; }
    } bx = tx; bz = tz;
    for (let i = n; i < PIPES; i++) this.H[i].n = 0;
    this.g.instanceCount = k; this.flame.visible = k > 0; if (k) for (const [a, w] of [[this.a, 4], [this.b, 4], [this.c, 2]]) { a.clearUpdateRanges(); a.addUpdateRange(0, k * w); a.needsUpdate = true; }
    const X = this.pos.array, S = this.sh.array; let any = false; const share = n > 4 ? 0.6 : n > 2 ? 0.8 : 1;
    for (let i = 0; i < PIPES; i++) for (let w = 0; w < ROPES; w++) {
      const h = this.H[i]; let o = (i * ROPES + w) * PTS * 2; for (let j = 0; j < PTS; j++, o += 2) {
        const c = Math.min(j, h.n - 1), e = Math.min(c + 1, h.n - 1), f = Math.max(c - 1, 0); if (h.n < 2 || j >= h.n) { const q = h.n ? h.n - 1 : 0; for (const z of [o, o + 1]) { X[z * 3] = h.x[q]; X[z * 3 + 1] = h.y[q]; X[z * 3 + 2] = h.z[q]; S[z * 4 + 1] = 1; S[z * 4 + 2] = 0; } continue; } any = true;
        const age = Math.min(1, Math.max(0, (this.clock - h.t[c]) / LIFE)); let dx = h.x[f] - h.x[e], dy = h.y[f] - h.y[e], dz = h.z[f] - h.z[e]; const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl; const sx = -dz, sz = dx, a = h.s[c] * (w === 1 ? 0.52 : 0.41) + w * 2.4 + i, rr = w ? 0.03 + 0.13 * Math.sqrt(age) : 0, x = h.x[c] + sx * Math.cos(a) * rr, y = h.y[c] + Math.sin(a) * rr + age * 0.05, z = h.z[c] + sz * Math.cos(a) * rr;
        const cx = x - cam.x, cy = y - cam.y, cz = z - cam.z; let nx = dy * cz - dz * cy, ny = dz * cx - dx * cz, nz = dx * cy - dy * cx; const nl = Math.hypot(nx, ny, nz) || 1, hw = (w ? 0.03 + 0.03 * age : 0.085 + 0.13 * age) / nl; nx *= hw; ny *= hw; nz *= hw; const I = o * 3, J = o * 4, pw = h.k[c] * (w ? 0.75 : 0.5) * share; X[I] = x + nx; X[I + 1] = y + ny; X[I + 2] = z + nz; X[I + 3] = x - nx; X[I + 4] = y - ny; X[I + 5] = z - nz; S[J] = 1; S[J + 1] = age; S[J + 2] = pw; S[J + 3] = h.s[c]; S[J + 4] = -1; S[J + 5] = age; S[J + 6] = pw; S[J + 7] = h.s[c];
      }
    }
    this.rib.visible = any; if (any) { const m = n * ROPES * PTS * 2; this.q.setDrawRange(0, n * ROPES * (PTS - 1) * 6); for (const [a, w] of [[this.pos, 3], [this.sh, 4]]) { a.clearUpdateRanges(); a.addUpdateRange(0, m * w); a.needsUpdate = true; } }
    this.pool.visible = lit && !cold; if (lit && !cold) { let x = 0, z = 0; for (let i = 0; i < n; i++) { v.set(0, 0, P[i][2]).applyQuaternion(group.quaternion).add(group.position); x += v.x / n; z += v.z / n; } this.pool.position.set(x + bx * 0.9, gy + 0.03, z + bz * 0.9); this.pool.rotation.y = Math.atan2(R[6], R[8]); this.pool.scale.set(1.75, 1, 2.6); }
  }
}
