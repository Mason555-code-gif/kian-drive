// One uber material for coachwork (paint, carbon, lamps, trim, wheels) and one for glass. Look is driven per vertex and by per-car uniforms.
import * as THREE from 'three';
import { std, G } from '../gfx/core.js';

const VP = 'attribute vec4 aA,aB; varying vec4 vA,vB; varying vec3 vO; varying vec3 vNo;', VM = 'vA=aA; vB=aB; vO=position; vNo=normal;';
const PROBE = /* glsl */`
uniform samplerCube tProbe; uniform vec2 uProbe; uniform float uProbeOn;
vec3 probeRad(vec3 rd,float rough){ float l=uProbe.x*pow(rough,.6); return textureLod(tProbe,rd,l).rgb; }
`;
const PHYS = THREE.ShaderChunk.lights_physical_fragment.replace('material.clearcoat = clearcoat;', 'material.clearcoat = CC;').replace('material.clearcoatRoughness = clearcoatRoughness;', 'material.clearcoatRoughness = CCR;');
const env = THREE.ShaderChunk.envmap_physical_pars_fragment;
const IBL = env.replace(/return envMapColor\.rgb \* envMapIntensity;/, 'return uProbeOn>.5 ? probeRad(reflectVec,roughness) : envMapColor.rgb * envMapIntensity * mix(vec3(.13,.125,.12),vec3(1.),smoothstep(-.02,.42,reflectVec.y));');
if (IBL === env) console.warn('car reflections: probe patch did not apply');

export const LIGHTS = 9;
let none; const blank = () => none || (none = new THREE.WebGLCubeRenderTarget(4).texture);
export function carUniforms() {
  return { uPaint: { value: new THREE.Color(0.5, 0.02, 0.02) }, uPaint2: { value: new THREE.Color(0.01, 0.01, 0.012) }, uFlip: { value: new THREE.Color(0, 0, 0) }, uFin: { value: new THREE.Vector4(0.6, 0.36, 1, 0.03) }, uFin2: { value: new THREE.Vector4(0, 0.4, 1, 0.03) }, uRim: { value: new THREE.Vector4(0.02, 0.02, 0.022, 0.3) }, uRimM: { value: 0.8 }, uCal: { value: new THREE.Color(0.6, 0.02, 0.01) }, uTint: { value: 0.7 }, uGold: { value: new THREE.Vector4(0, 0, 0, 0) }, uL: { value: new Float32Array(LIGHTS) }, uDirt: { value: 0 }, uPlateY: { value: 0.5 }, tPlate: { value: null }, tProbe: { value: blank() }, uProbe: { value: new THREE.Vector2(6, 0) }, uProbeOn: { value: 0 }, uAng: { value: 0 }, uUnder: { value: new THREE.Color(0, 0, 0) } };
}
const FP = 'varying vec4 vA,vB; varying vec3 vO,vNo; uniform vec3 uPaint,uPaint2,uFlip,uCal; uniform vec4 uFin,uFin2,uRim; uniform float uL[9]; uniform float uRimM,uDirt,uPlateY,uTint; uniform sampler2D tPlate; float CC=0.,CCR=.04; vec2 flk=vec2(0.);\n' + PROBE + /* glsl */`
vec2 face(){ vec3 a=abs(vNo); return a.x>a.y&&a.x>a.z?vO.zy:a.y>a.z?vO.xz:vO.xy; }
float hexd(vec2 p){ p=abs(p); return max(dot(p,vec2(.5,.8660254)),p.x); }
float hexm(vec2 p,out float dg){ vec2 r=vec2(1.,1.7320508),h=r*.5,a=mod(p,r)-h,b=mod(p-h,r)-h; vec2 g=dot(a,a)<dot(b,b)?a:b; dg=.5-hexd(g); return dg; }
`;
const FM = /* glsl */`
  int ty=int(vB.b*31.875+.5), ch=int(vB.g*15.9375+.5); vec3 alb=vA.rgb*vA.rgb; R=vA.a; Mt=vB.r; vec3 vd=normalize(vViewPosition); float ndv=abs(dot(normalize(vNormal),vd));
  if(ty==1||ty==2){ vec4 fn=ty==1?uFin:uFin2; alb=ty==1?uPaint:uPaint2; float cam=length(vViewPosition); vec2 q=face()*420.; float hs=h21(floor(q)); float nearF=smoothstep(9.,1.5,cam)*fn.x; flk=(vec2(h21(floor(q)+7.),h21(floor(q)+19.))-.5)*nearF*.5; alb*=1.+(hs-.5)*nearF*.7; if(ty==1)alb+=uFlip*pow(1.-ndv,2.2); Mt=fn.x*.72; R=fn.y; CC=fn.z; CCR=fn.w; }
  else if(ty==3){ vec2 q=face()*170.; vec2 c=floor(q); float tw=step(2.,mod(c.x+c.y,4.)); vec2 f=fract(q)-.5; float sh=tw>.5?1.-f.x*f.x*3.:1.-f.y*f.y*3.; float aa=smoothstep(.9,.25,max(fwidth(q.x),fwidth(q.y))); alb=vec3(mix(.018,.007+.026*sh*(tw>.5?1.:.55),aa)); R=.42; Mt=.2; CC=.9; CCR=.05; }
  else if(ty==4){ vec2 q=face()*62.; float d; hexm(q,d); float aa=max(fwidth(q.x),fwidth(q.y)); float rib=1.-smoothstep(.07-aa*.5,.1+aa*.8,d); rib=mix(rib,.36,smoothstep(.35,1.1,aa)); alb=mix(vec3(.0015),vec3(.03),rib); R=mix(.95,.38,rib); Mt=.35*rib; }
  else if(ty==14){ float q=vO.y*46.; float aa=fwidth(q); float s=smoothstep(.62+aa,.38-aa*.2,abs(fract(q)-.5)*2.); s=mix(s,.4,smoothstep(.4,1.2,aa)); alb=mix(vec3(.0015),vec3(.028),s); R=.42; Mt=.3*s; }
  else if(ty==6){ vec2 q=face()*vec2(95.,70.); float rb=.82+.18*smoothstep(.5,.1,abs(fract(q.x)-.5)); alb*=rb; CC=1.; CCR=.03; R=.3; }
  else if(ty==7){ float rad=length(vO.yz), an=atan(vO.y,vO.z); alb=vec3(.019); R=.86; float tr=smoothstep(.75,.9,abs(vNo.x)); if(tr<.5){ float a=an*34.; float x=vO.x*30.; float g=smoothstep(.10,.04,abs(fract(x*.5+.25)-.5))+smoothstep(.09,.03,abs(fract(a+abs(x)*.35)-.5))*step(.55,abs(fract(x*.25)-.5)*2.); alb*=1.-.75*min(g,1.); } else { alb*=1.+.35*step(.93,fract(rad*52.)); R=.72; } }
  else if(ty==8){ alb=uRim.rgb; R=uRim.a; Mt=uRimM; CC=.35; CCR=.12; }
  else if(ty==9){ alb=uCal; R=.38; Mt=.1; CC=.8; CCR=.08; }
  else if(ty==10){ float n1=texture2D(tNoise,face()*2.7).r; alb*=.75+.5*n1; }
  else if(ty==11){ vec2 q=vec2(vO.x/.5+.5,(vO.y-uPlateY)/.11+.5); if(vNo.z<0.)q.x=1.-q.x; else q.x=q.x; alb=vNo.z<-.5||vNo.z>.5?texture2D(tPlate,vec2(vNo.z<0.?q.x:1.-q.x,q.y)).rgb:vec3(.5); R=.45; CC=.3; }
  else if(ty==13){ float rad=length(vO.yz),an=atan(vO.y,vO.z); vec2 h=vec2(an*11.459+rad*14.,rad*55.); vec2 hf=fract(h)-.5; float hole=smoothstep(.2,.12,length(hf)); alb*=(.8+.25*sin(rad*900.)*smoothstep(3.,1.,length(vViewPosition)))*(1.-.85*hole); R=.36; }
  else if(ty==15){ vec2 q=vO.xy; float aa=fwidth(q.x)+fwidth(q.y); float row=q.y*62.; float w=.25+.6*h21(vec2(floor(row),3.)); float cel=fract(q.x*7.); float ln=smoothstep(.62,.74,fract(row))*step(.12,cel)*step(cel,w); vec2 g=abs(fract(q*vec2(14.,26.)+.5)-.5); float road=1.-smoothstep(.02,.05+aa*20.,min(g.x,g.y)); float sel=step(.5,fract(q.x*7.*.5)); alb=vec3(.008); E+=(vec3(.55,.75,.9)*ln*mix(1.,.35,sel)+vec3(.05,.3,.42)*road*sel*.6+vec3(.012,.022,.03))*uL[8]*.55; R=.1; CC=.6; }
  else if(R<.2){ CC=.8; CCR=.04; }
  if(uDirt>0.&&ty!=7&&ty<10){ float dn=texture2D(tNoise,vO.xz*.9+vO.y*.7).r; float k=uDirt*smoothstep(.75,.12,vO.y+(dn-.5)*.5)*.75; alb=mix(alb,vec3(.16,.125,.085),k); R=mix(R,.92,k); CC*=1.-k; Mt*=1.-k; }
  diffuseColor.rgb=alb;
  if(ch>0){ float I=uL[ch]; float g=ch==1?26.:ch==2?9.:ch==5||ch==6?11.:ch==7?9.:7.; vec3 lc=ch==3||ch==4?vec3(1.,.012,.008):ch==5||ch==6?vec3(1.,.3,.01):vec3(1.,.97,.93); if(ch<8)E+=lc*I*g; }
`;
// underglow thrown back up by the road: it catches the sills, the lower doors and the wheels. Worked out in the car's own frame, so wheels can turn under it; the showroom's mirror image is upside down.
const UNDER = 'if(uUg.w>.5&&uUnder.r+uUnder.g+uUnder.b>0.){ vec3 up=(uUgM*vec4(wP,1.)).xyz; float uy=abs(up.y), un=dot(mat3(uUgM)*(normalize(vNormal)*mat3(viewMatrix)),vec3(0.,1.,0.))*sign(up.y); float ue=exp(-max(uUgS.x-.02-abs(up.x),0.)*3.)+exp(-max(min(uUgZ.x-up.z,up.z-uUgZ.y)+.1,0.)*3.); E+=uUnder*(diffuseColor.rgb*.8+.03)*max(.34-un*.86,0.)*exp(-max(uy-.13,0.)*5.5)*min(ue,1.); }\n';
const FN = 'if(flk.x!=0.)normal=normalize(normal+vec3(flk,0.));';
const subs = [['#include <lights_physical_fragment>', PHYS], ['#include <envmap_physical_pars_fragment>', IBL]];
export const INST = { vp: 'attribute vec4 iPaint; attribute vec4 iL; attribute vec3 aX; varying vec3 vIP; varying vec4 vIL;', vm: 'vIP=iPaint.rgb; vIL=iL; if(aX.z>.5){ float sa=sin(iPaint.w),ca=cos(iPaint.w); vec2 q=transformed.yz-aX.xy; transformed.yz=aX.xy+vec2(q.x*ca-q.y*sa,q.x*sa+q.y*ca); }', vn: 'if(aX.z>.5){ float sb=sin(iPaint.w),cb=cos(iPaint.w); objectNormal.yz=vec2(objectNormal.y*cb-objectNormal.z*sb,objectNormal.y*sb+objectNormal.z*cb); }' };
// Player and showroom cars.
export function carMaterial(u, gid = 0.33) { return std({ clearcoat: 1, clearcoatRoughness: 0.03, roughness: 0.4, metalness: 0, gid }, { phys: true, key: 'car', defines: { CARSKIN: 1 }, vp: VP, vm: VM, fp: 'uniform vec3 uUnder;\n' + FP, fm: FM + UNDER, fn: FN, uniforms: u, sub: subs }); }
export function glassMaterial(u) {
  return std({ transparent: true, depthWrite: false, roughness: 0.03, metalness: 0, side: THREE.FrontSide, premultipliedAlpha: true }, { key: 'carglass', vp: VP, vm: VM, uniforms: u, fp: 'varying vec4 vA,vB; varying vec3 vO,vNo; uniform float uTint; uniform vec4 uGold; uniform float uL[9];\n' + PROBE,
    fm: 'int ty=int(vB.b*31.875+.5); float fr=pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),5.); float ga; if(ty==5){ diffuseColor.rgb=vec3(.02); ga=.06; } else { diffuseColor.rgb=vec3(.004,.006,.007); ga=mix(.35,.96,uTint); if(uGold.a>0.){ diffuseColor.rgb=uGold.rgb; Mt=uGold.a; ga=mix(.72,.98,uTint); } } R=.03; if(uRain>.05){ float dr=texture2D(tNoise,vO.xz*7.+vO.y*5.).a; R+=dr*.12*uRain; }',
    sub: [['#include <envmap_physical_pars_fragment>', IBL], ['#include <opaque_fragment>', '{ vec3 sp=reflectedLight.directSpecular+reflectedLight.indirectSpecular; vec3 df=outgoingLight-sp; float sa=clamp(.04+.96*fr,0.,1.); diffuseColor.a=ga+(1.-ga)*sa*.5; outgoingLight=df*ga+sp; }\n#include <opaque_fragment>'], ['#include <premultiplied_alpha_fragment>', '']] });
}
// Instanced street traffic: paint colour and lamps come from instance attributes. iL: head, tail/brake, left, right.
export function trafficMaterial() { const u = carUniforms(); u.uFin.value.set(0.45, 0.4, 1, 0.05); return std({ clearcoat: 1, clearcoatRoughness: 0.05, roughness: 0.4, metalness: 0 }, { phys: true, key: 'traffic', vp: VP + INST.vp, vm: VM + INST.vm, vn: INST.vn, fp: 'varying vec3 vIP; varying vec4 vIL;\n' + FP, fm: FM.replace('uPaint:uPaint2', 'vIP:uPaint2').replace('float I=uL[ch];', 'float I=ch<3?vIL.x:ch<5?vIL.y:ch==5?vIL.z:ch==6?vIL.w:0.;'), uniforms: u, sub: subs }); }
