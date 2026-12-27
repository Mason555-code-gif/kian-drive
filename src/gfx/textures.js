// Tiling procedural textures, generated once on the GPU.
import * as THREE from 'three';
import { Pass, rt } from './core.js';
const N = /* glsl */`
uniform float P0;
vec2 g2(vec2 p,float per){ p=mod(p,per); vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)+P0*.0137); q+=dot(q,q.yzx+33.33); float a=fract((q.x+q.y)*q.z)*6.2831853; return vec2(cos(a),sin(a)); }
float h1(vec2 p,float per){ p=mod(p,per); vec3 q=fract(vec3(p.xyx)*.1031+P0*.031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float gn(vec2 p,float per){ vec2 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(dot(g2(i,per),f),dot(g2(i+vec2(1,0),per),f-vec2(1,0)),u.x),mix(dot(g2(i+vec2(0,1),per),f-vec2(0,1)),dot(g2(i+vec2(1,1),per),f-vec2(1,1)),u.x),u.y)*1.42; }
float fbm(vec2 p,float per,int n){ float s=0.,a=.5; for(int i=0;i<n;i++){ s+=a*gn(p,per); p*=2.; per*=2.; a*=.5; } return s; }
float vor(vec2 p,float per){ vec2 i=floor(p),f=fract(p); float d=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),c=i+g; vec2 r=g+vec2(h1(c,per),h1(c+17.,per))-f; d=min(d,dot(r,r)); } return sqrt(d); }
`;
// Returns the three textures and size(n), which redraws them at another resolution without changing the texture objects.
export function makeTextures(r, S = 512) {
  const opt = { type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: Math.min(16, r.capabilities.getMaxAnisotropy()) };
  // R medium fbm, G speckle, B broad fbm, A white-ish
  const noise = rt(S, S, opt), pN = new Pass(N + `void main(){ vec2 u=vUv; float a=fbm(u*16.,16.,6)*.5+.5; float sp=1.-smoothstep(.1,.62,vor(u*96.,96.)); float b=fbm(u*5.,5.,8)*.62+.5; float w=h1(floor(u*512.),512.); o=vec4(a,sp,b,w); }`, { P0: { value: 1 } });
  // Aggregate / soil relief: xy normal, z height, w alt height
  const det = rt(S, S, opt), pD = new Pass(N + `uniform float E; float H(vec2 u){ return (1.-vor(u*40.,40.))*.55+(1.-vor(u*90.+.5,90.))*.3+fbm(u*24.,24.,6)*.5; }
  void main(){ vec2 e=vec2(E,0.); float h=H(vUv),x=H(vUv+e.xy)-H(vUv-e.xy),y=H(vUv+e.yx)-H(vUv-e.yx); vec3 n=normalize(vec3(-x*5.,-y*5.,512.*E)); o=vec4(n.xy*.5+.5,clamp(h*.8+.05,0.,1.),fbm(vUv*vec2(64.,8.),8.,4)*.6+.5); }`, { P0: { value: 5 }, E: { value: 1 / 512 } });
  // Water ripple normals
  const wat = rt(S, S, opt), pW = new Pass(N + `uniform float E; float H(vec2 u){ float s=0.,a=.5,p=7.; for(int i=0;i<6;i++){ float n=gn(u*p+float(i)*3.1,p); s+=a*(1.-abs(n)*1.5); p*=2.; a*=.47; } return s; }
  void main(){ vec2 e=vec2(E,0.); float h=H(vUv),x=H(vUv+e.xy)-H(vUv-e.xy),y=H(vUv+e.yx)-H(vUv-e.yx); vec3 n=normalize(vec3(-x*6.,-y*6.,512.*E)); o=vec4(n*.5+.5,h); }`, { P0: { value: 9 }, E: { value: 1 / 512 } });
  const draw = () => { pD.u.E.value = pW.u.E.value = 0.5 / 512 + 0.5 / S; pN.render(r, noise); pD.render(r, det); pW.render(r, wat); r.setRenderTarget(null); }; draw();
  return { noise: noise.texture, detail: det.texture, water: wat.texture, size: (n) => { if (n === S) return; S = n; for (const t of [noise, det, wat]) t.setSize(S, S); draw(); } };
}
