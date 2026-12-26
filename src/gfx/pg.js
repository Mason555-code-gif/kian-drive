// Small modelling kit for props and landmarks: coloured primitives with per-vertex material values.
import * as THREE from 'three';
import { std } from './core.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
export class PG {
  constructor() { this.p = []; this.n = []; this.c = []; this.m = []; this.i = []; this.u = []; this.col = [0.5, 0.5, 0.5]; this.mat = [0.8, 0, 0, 0]; }
  // rgb linear 0..1; rough, metal, emissive strength (0..1 -> 0..8), channel (0 always, .25 night only, .5+ signal lamps)
  set(r, g, b, rough = 0.8, metal = 0, em = 0, ch = 0) { this.col = [r, g, b]; this.mat = [rough, metal, em, ch]; return this; }
  v(x, y, z, nx, ny, nz, u = 0, w = 0) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(...this.col); this.m.push(...this.mat); this.u.push(u, w); return this.p.length / 3 - 1; }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  face(p, n) { const q = p.map((e, k) => this.v(e.x, e.y, e.z, n.x, n.y, n.z, k === 1 || k === 2 ? 1 : 0, k > 1 ? 1 : 0)), a = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])); if (a.dot(n) >= 0) this.quad(q[0], q[1], q[2], q[3]); else this.quad(q[3], q[2], q[1], q[0]); }
  box(cx, cy, cz, sx, sy, sz, ry = 0, rx = 0, rz = 0, taper = 1) {
    const e = new THREE.Euler(rx, ry, rz, 'YXZ'), h = V(sx / 2, sy / 2, sz / 2), P = (a, b, c) => { const t = b > 0 ? taper : 1; return V(a * h.x * t, b * h.y, c * h.z * t).applyEuler(e).add(V(cx, cy, cz)); }, N = (a, b, c) => V(a, b, c).applyEuler(e);
    this.face([P(1, -1, -1), P(1, -1, 1), P(1, 1, 1), P(1, 1, -1)], N(1, 0, 0)); this.face([P(-1, -1, 1), P(-1, -1, -1), P(-1, 1, -1), P(-1, 1, 1)], N(-1, 0, 0)); this.face([P(-1, 1, -1), P(1, 1, -1), P(1, 1, 1), P(-1, 1, 1)], N(0, 1, 0)); this.face([P(-1, -1, 1), P(1, -1, 1), P(1, -1, -1), P(-1, -1, -1)], N(0, -1, 0)); this.face([P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)], N(0, 0, 1)); this.face([P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1)], N(0, 0, -1)); return this;
  }
  // Tube through points with per-point radius
  tube(pts, rad, seg = 8, cap = true) {
    let prev = null; const P = pts.map((q) => (q.isVector3 ? q : V(...q))), n = P.length; let up = V(0, 0, 1);
    for (let k = 0; k < n; k++) { const t = (k < n - 1 ? P[k + 1].clone().sub(P[k]) : P[k].clone().sub(P[k - 1])); if (k && k < n - 1) t.normalize().add(P[k].clone().sub(P[k - 1]).normalize()); t.normalize(); let a = up.clone().sub(t.clone().multiplyScalar(up.dot(t))); if (a.lengthSq() < 1e-3) a = V(1, 0, 0).sub(t.clone().multiplyScalar(t.x)); a.normalize(); up = a; const b = t.clone().cross(a), r = Array.isArray(rad) ? rad[k] : rad, row = [];
      for (let s = 0; s <= seg; s++) { const g = (s / seg) * Math.PI * 2, d = a.clone().multiplyScalar(Math.cos(g)).addScaledVector(b, Math.sin(g)); row.push(this.v(P[k].x + d.x * r, P[k].y + d.y * r, P[k].z + d.z * r, d.x, d.y, d.z, s / seg, k / (n - 1))); }
      if (prev) for (let s = 0; s < seg; s++) this.quad(prev[s], prev[s + 1], row[s + 1], row[s]); prev = row;
      if (cap && (k === 0 || k === n - 1)) { const sg = k ? 1 : -1, c = this.v(P[k].x, P[k].y, P[k].z, t.x * sg, t.y * sg, t.z * sg), ring = []; for (let s = 0; s <= seg; s++) { const g = (s / seg) * Math.PI * 2, d = a.clone().multiplyScalar(Math.cos(g)).addScaledVector(b, Math.sin(g)); ring.push(this.v(P[k].x + d.x * r, P[k].y + d.y * r, P[k].z + d.z * r, t.x * sg, t.y * sg, t.z * sg)); } for (let s = 0; s < seg; s++) if (k) this.i.push(c, ring[s], ring[s + 1]); else this.i.push(c, ring[s + 1], ring[s]); } }
    return this;
  }
  cyl(x, y0, z, r0, r1, h, seg = 12) { return this.tube([[x, y0, z], [x, y0 + h, z]], [r0, r1], seg); }
  // Surface of revolution: profile [[radius, height]...] about Y
  lathe(prof, seg = 16, cx = 0, cy = 0, cz = 0, sx = 1, sz = 1) { let prev = null; prof.forEach((q, k) => { const a = prof[Math.max(0, k - 1)], b = prof[Math.min(prof.length - 1, k + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, row = []; for (let s = 0; s <= seg; s++) { const g = (s / seg) * Math.PI * 2, c = Math.cos(g), d = Math.sin(g); row.push(this.v(cx + c * q[0] * sx, cy + q[1], cz + d * q[0] * sz, (c * dy) / l, -dx / l, (d * dy) / l, s / seg, k / prof.length)); } if (prev) for (let s = 0; s < seg; s++) this.quad(prev[s], row[s], row[s + 1], prev[s + 1]); prev = row; }); return this; }
  ball(x, y, z, r, seg = 10, sy = 1) { const p = []; for (let i = 0; i <= seg / 2; i++) { const a = -Math.PI / 2 + (i / (seg / 2)) * Math.PI; p.push([Math.cos(a) * r, Math.sin(a) * r * sy]); } return this.lathe(p, seg, x, y, z); }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('aC', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aM', new THREE.Float32BufferAttribute(this.m, 4)); g.setIndex(this.i); g.computeBoundingSphere(); return g; }
}
// Shared material: reads vertex colour, roughness, metalness and emissive channel. iV drives traffic lights and tints.
let shared = null;
export function propMaterial(extra = {}) {
  if (shared && !Object.keys(extra).length) return shared;
  const m = std({ side: extra.side ?? THREE.FrontSide, gid: extra.gid }, {
    vp: `attribute vec3 aC; attribute vec4 aM; attribute float iV; varying vec3 vC; varying vec4 vM; varying float vV; ${extra.vp || ''}`, vm: `vC=aC; vM=aM; vV=iV; ${extra.vm || ''}`, vn: extra.vn, fp: `varying vec3 vC; varying vec4 vM; varying float vV;`,
    fm: `vec4 nn=texture2D(tNoise,wP.xz*.31+wP.y*.23); vec3 cc=vC; float ch=vM.w; float em=vM.z*8.;
      if(ch>.95&&ch<1.05){ int k=int(mod(vV,8.)); cc=k==0?vec3(.42,.06,.04):k==1?vec3(.04,.13,.28):k==2?vec3(.05,.2,.12):k==3?vec3(.45,.2,.03):k==4?vec3(.42,.42,.4):k==5?vec3(.1,.11,.13):k==6?vec3(.3,.05,.12):vec3(.4,.33,.12); cc*=.75+.4*nn.r; em=0.; }
      else if(ch>.45){ float ax=step(99.,vV); float ph=mod(uTime+vV-ax*100.+ax*13.,26.); float st=ph<9.5?2.:ph<11.8?1.:0.; float me=ch<.55?0.:ch<.65?1.:2.; float on=1.-step(.5,abs(st-me)); vec3 lc=me<.5?vec3(1.,.035,.015):me<1.5?vec3(1.,.42,.02):vec3(.03,1.,.35); cc=lc*.05; E+=lc*on*mix(9.,3.2,uNight); em=0.; }
      else if(ch>.2){ em*=uNight; }
      diffuseColor.rgb=cc*(.86+.28*nn.r)*mix(1.,.75,uWet); R=vM.x; Mt=vM.y; E+=vC*em;`,
    fn: `gRefl=R<.25?.04+.6*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),5.):0.;`, ...(extra.p || {}),
  });
  if (!Object.keys(extra).length) shared = m; return m;
}
