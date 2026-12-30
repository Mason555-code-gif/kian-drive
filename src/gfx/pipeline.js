// Frame graph: G-buffer scene -> AO -> ray-marched reflections -> atmosphere resolve -> TAA -> bloom / light shafts -> film output.
import * as THREE from 'three';
import { G, Pass, rt, breath } from './core.js';
import { LUTFN, CLOUDFN } from './sky.js';
import { Mirror } from './mirror.js';
import { hookShadows, viewLists, sortRight } from './passes.js';

// The four levels a player can pick. cap: most pixels on the canvas; dpr: how much of a dense screen is used; ss: drawn larger than the screen and scaled down.
// sm: shadow map; tex: surface textures; probe: reflections on the car; ao, ssr: samples for contact shadows and ray-marched reflections.
export const PRESETS = {
  low: { label: 'Low', cap: 2.1e6, scale: 0.8, dpr: 1, ss: 1, ao: 0, ssr: 0, taa: false, casc: 2, sm: 1024, tex: 512, probe: 0, grass: 0, trees: 0.45, view: 0.55, mb: false, rays: false, detail: 0.5, traffic: 14, peds: 0, show: [1, 0, 1024] },
  medium: { label: 'Medium', cap: 3.7e6, scale: 1, dpr: 1, ss: 1, ao: 8, ssr: 0, taa: true, casc: 3, sm: 2048, tex: 1024, probe: 128, soft: true, mir: 0.32, vol: 6, grass: 0.5, trees: 0.8, view: 0.85, mb: true, rays: true, detail: 0.85, traffic: 24, peds: 28, show: [1.5, 4, 2048] },
  high: { label: 'High', cap: 6e6, scale: 1, dpr: 1.5, ss: 1, ao: 12, ssr: 28, taa: true, casc: 3, sm: 3072, tex: 1024, probe: 256, soft: true, mir: 0.42, vol: 10, grass: 1, trees: 1.1, view: 1.15, mb: true, rays: true, detail: 1.2, traffic: 32, peds: 50, show: [2, 4, 4096] },
  premium: { label: 'Premium', cap: 8.3e6, scale: 1, dpr: 2, ss: 1.25, ao: 18, ssr: 48, taa: true, casc: 3, sm: 4096, tex: 2048, probe: 512, soft: true, mir: 0.6, vol: 16, grass: 1.6, trees: 1.4, view: 1.6, mb: true, rays: true, detail: 1.7, traffic: 44, peds: 80, show: [2, 8, 4096] },
};
export const ORDER = ['low', 'medium', 'high', 'premium'];

// Touch-first devices get their own levels: a pixel budget for the 3D picture that stays sharp on a small dense screen, paid for with shorter views and smaller crowds.
export const TOUCH = typeof matchMedia === 'function' && (matchMedia('(pointer:coarse)').matches || /[?&]touch\b/.test(location.search));
const PHONE = {
  low: { cap: 3e6, px: 0.55e6, sm: 1024, view: 0.5, trees: 0.4, detail: 0.5, traffic: 10 },
  medium: { cap: 3e6, px: 1.05e6, ao: 6, casc: 2, sm: 1536, tex: 512, probe: 96, grass: 0.2, trees: 0.6, view: 0.68, detail: 0.75, traffic: 15, peds: 12, soft: false, mir: 0, mb: false, rays: false, show: [1.5, 2, 1024] },
  high: { cap: 3.6e6, px: 1.7e6, ao: 8, ssr: 0, sm: 2048, probe: 128, grass: 0.5, trees: 0.85, view: 0.9, detail: 1, traffic: 21, peds: 26, soft: true, mir: 0.3, vol: 5, mb: true, show: [2, 4, 2048] },
  premium: { cap: 4.4e6, px: 2.8e6, ss: 1, ao: 10, ssr: 24, sm: 3072, tex: 1024, probe: 256, grass: 1, trees: 1.1, view: 1.15, detail: 1.25, traffic: 28, peds: 40, mir: 0.35, vol: 8, mb: true, show: [2.5, 4, 2048] },
};
if (TOUCH) for (const k in PHONE) Object.assign(PRESETS[k], PHONE[k]);
// Canvas size and the share of it the 3D picture is drawn at, for a page of w x h CSS pixels. The rest is made up by the edge-aware upscaler.
export function sizing(q, w, h) {
  const real = devicePixelRatio || 1, out = Math.max(1, Math.min(real * q.ss, 2.5, Math.sqrt(q.cap / (w * h)))), W = Math.round(w * out), H = Math.round(h * out);
  return { out, W, H, k: q.px ? Math.min(1, Math.sqrt(q.px / (W * H))) : Math.min(1, (q.scale * Math.min(real, q.dpr) * q.ss) / out) };
}

const VIEW = /* glsl */`
uniform sampler2D tDepth; uniform mat4 uP, uIP, uIV;
#ifdef REV
#define NZ(d) (d)
#define ISSKY(d) (d<=0.)
#else
#define NZ(d) (d*2.-1.)
#define ISSKY(d) (d>=1.)
#endif
float linZ(float d){ return uP[3][2]/(NZ(d)+uP[2][2]); }
vec3 viewPos(vec2 uv,float d){ vec4 p=uIP*vec4(uv*2.-1.,NZ(d),1.); return p.xyz/p.w; }
vec3 octDec(vec2 e){ e=e*2.-1.; vec3 n=vec3(e,1.-abs(e.x)-abs(e.y)); float t=max(-n.z,0.); n.xy+=vec2(n.x>=0.?-t:t,n.y>=0.?-t:t); return normalize(n); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
`;
const HAL = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export class Pipeline {
  constructor(renderer, sky) {
    this.r = renderer; this.sky = sky; this.rev = renderer.capabilities.reversedDepthBuffer; this.frame = 0; this.dyn = 1; this.base = 1; this.w = 0; this.h = 0;
    this.prevVP = new THREE.Matrix4(); this.vp = new THREE.Matrix4(); this.carRe = new THREE.Matrix4(); this.exposure = 1; this.first = true; this.blurAmt = 1; this.fogK = 1; this.airK = 0.0011;
    const D = this.rev ? { REV: 1 } : {}, U = this.U = { tDepth: { value: null }, tBuf: { value: null }, tCol: { value: null }, uP: { value: new THREE.Matrix4() }, uIP: { value: new THREE.Matrix4() }, uIV: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() }, uFrame: G.uFrame, uTime: G.uTime };
    this.D = D;
    this.pAO = new Pass(VIEW + `uniform sampler2D tBuf; uniform vec2 uRes; uniform float uFrame,uN;
    void main(){ float d=texture(tDepth,vUv).r; if(ISSKY(d)){o=vec4(1.,1e4,0.,0.);return;} vec3 p=viewPos(vUv,d),n=octDec(texture(tBuf,vUv).xy); float z=-p.z; p+=n*z*.0015; float R=mix(1.1,3.4,smoothstep(4.,60.,z)),rs=min(R*uP[1][1]/z*.5,.2); float a=ign(gl_FragCoord.xy+5.588*mod(uFrame,32.))*6.283,s=0.; vec2 asp=vec2(uRes.y/uRes.x,1.);
      for(float i=0.;i<uN;i++){ float t=(i+.5)/uN,r=t*mix(t,1.,.35)*rs; float q=a+t*6.283*5.; vec2 uv=vUv+vec2(cos(q),sin(q))*r*asp; float ds=texture(tDepth,uv).r; if(ISSKY(ds))continue; vec3 v=viewPos(uv,ds)-p; float vv=dot(v,v),vn=dot(v,n); s+=max(0.,vn-.02*R)/(vv+.04*R*R)*smoothstep(R*R*1.6,0.,vv); }
      o=vec4(clamp(1.-s*1.75*R/uN,0.,1.),z,0.,0.); }`, { ...U, uN: { value: 8 } }, D);
    this.pBlur = new Pass(`uniform sampler2D tA; uniform vec2 uPx; void main(){ vec2 c=texture(tA,vUv).rg; float s=c.r,w=1.; for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ if(x==0&&y==0)continue; if(abs(x)+abs(y)>3)continue; vec2 q=texture(tA,vUv+vec2(x,y)*uPx).rg; float k=max(0.,1.-abs(q.g-c.g)/(.06*c.g+.05)); s+=q.r*k; w+=k; } o=vec4(s/w,c.g,0.,1.); }`, { tA: { value: null }, uPx: { value: new THREE.Vector2() } });
    this.pSSR = new Pass(VIEW + `uniform sampler2D tBuf,tCol; uniform vec2 uRes; uniform float uFrame,uN,uWet;
    void main(){ vec4 b=texture(tBuf,vUv); float d=texture(tDepth,vUv).r; if(b.z<.03||ISSKY(d)){o=vec4(0.);return;}
      vec3 p=viewPos(vUv,d),n=octDec(b.xy),v=normalize(p),r=reflect(v,n); float z=-p.z; if(z>420.||r.z>.55){o=vec4(0.);return;} p+=n*z*.004;
      float maxT=min(12.+z*2.2,260.); if(r.z>0.)maxT=min(maxT,(z-.4)/r.z*.96); vec3 e=p+r*maxT; vec4 h0=uP*vec4(p,1.),h1=uP*vec4(e,1.); vec2 a=h0.xy/h0.w*.5+.5,c=h1.xy/h1.w*.5+.5; float k0=1./h0.w,k1=1./h1.w,z0=p.z*k0,z1=e.z*k1;
      vec2 dl=c-a; float cl=1.; if(abs(dl.x)>1e-5)cl=min(cl,max((1.-a.x)/dl.x,-a.x/dl.x)); if(abs(dl.y)>1e-5)cl=min(cl,max((1.-a.y)/dl.y,-a.y/dl.y)); cl=clamp(cl,0.,1.);
      float j=ign(gl_FragCoord.xy+5.588*mod(uFrame,32.)),st=cl/uN,t=st*(.3+j*.9),pt=0.; bool hit=false; float hz=0.;
      for(float i=0.;i<uN;i++){ vec2 uv=a+dl*t; float ds=texture(tDepth,uv).r; float rz=-(z0+(z1-z0)*t)/(k0+(k1-k0)*t),sz=linZ(ds); float pz=-(z0+(z1-z0)*pt)/(k0+(k1-k0)*pt); float th=max(abs(rz-pz)*1.4,.25+sz*.012); if(!ISSKY(ds)&&rz>sz&&rz-sz<th){hit=true;break;} pt=t; t+=st; if(t>cl)break; }
      if(!hit){o=vec4(0.);return;} float lo=pt,hi=t; for(int i=0;i<5;i++){ float m=(lo+hi)*.5; vec2 uv=a+dl*m; float rz=-(z0+(z1-z0)*m)/(k0+(k1-k0)*m),sz=linZ(texture(tDepth,uv).r); if(rz>sz)hi=m; else lo=m; }
      vec2 uv=a+dl*hi; vec2 ed=smoothstep(vec2(.5),vec2(.38),abs(uv-.5)); vec3 c2=min(texture(tCol,uv).rgb,vec3(24.)); o=vec4(c2,ed.x*ed.y*smoothstep(420.,250.,z)*smoothstep(.55,.2,r.z)); }`, { ...U, uN: { value: 24 }, uWet: G.uWet }, D);
    // Light in the air: sun shafts read from the shadow maps, and the glow around lamps and headlights
    this.pVol = new Pass(VIEW + `uniform highp sampler2DShadow tS0,tS1,tS2; uniform mat4 uM0,uM1,uM2; uniform sampler2D tLamp; uniform vec4 uLamp; uniform vec3 uCam,uSun,uSunCol; uniform float uFrame,uN,uDen,uNight;
    float sh(vec3 p){ vec3 c=(uM0*vec4(p,1.)).xyz; vec2 e=abs(c.xy-.5); if(max(e.x,e.y)<.48)return texture(tS0,c); c=(uM1*vec4(p,1.)).xyz; e=abs(c.xy-.5); if(max(e.x,e.y)<.48)return texture(tS1,c);
      #ifdef C3
      c=(uM2*vec4(p,1.)).xyz; e=abs(c.xy-.5); if(max(e.x,e.y)<.48)return texture(tS2,c);
      #endif
      return 1.; }
    void main(){ float d=texture(tDepth,vUv).r; vec3 v=viewPos(vUv,ISSKY(d)?NZF:d); float D=length(v),L=min(ISSKY(d)?1e4:D,230.); vec3 dir=normalize(mat3(uIV)*v); float j=ign(gl_FragCoord.xy+5.588*mod(uFrame,32.)),mu=dot(dir,uSun),ph=min(.0336/pow(1.5776-1.52*mu,1.5),.2); vec3 a=vec3(0.);
      for(float i=0.;i<uN;i++){ float f=(i+j)/uN,t=L*f*f,dt=L*2.*f/uN; vec3 p=uCam+dir*t; float dn=exp(-max(p.y-uCam.y,0.)*.012); if(uNight<.98)a+=uSunCol*(ph*(1.-uNight)*dt*dn*uDen*sh(p));
        if(uLamp.w>.001){ vec2 l=(p.xz-uLamp.xy)/uLamp.z+.5; if(l.x>0.&&l.y>0.&&l.x<1.&&l.y<1.){ vec4 q=texture(tLamp,l); float lu=dot(q.rgb,vec3(.333))+1e-4,dy=p.y-q.a/lu; a+=q.rgb*(dt*uDen*.21*(dy>0.?exp(-dy*dy*.014):exp(dy*.5))*smoothstep(.5,.4,max(abs(l.x-.5),abs(l.y-.5)))*uLamp.w); } } }
      o=vec4(min(a,vec3(20.)),min(ISSKY(d)?1e4:D,1e4)); }`, { ...U, tS0: { value: null }, tS1: { value: null }, tS2: { value: null }, uM0: { value: new THREE.Matrix4() }, uM1: { value: new THREE.Matrix4() }, uM2: { value: new THREE.Matrix4() }, tLamp: G.tLamp, uLamp: G.uLamp, uCam: G.uCam, uSun: { value: sky.sunDir }, uSunCol: { value: sky.sunCol }, uN: { value: 10 }, uDen: { value: 0.001 }, uNight: G.uNight }, { ...D, NZF: this.rev ? '1e-7' : '.9999999' });
    // even out the grain left by the few steps through the haze, without letting it bleed over edges
    this.pMist = new Pass(`uniform sampler2D tA; void main(){ ivec2 b=ivec2(gl_FragCoord.xy),m=textureSize(tA,0)-1; float z=texelFetch(tA,b,0).a; vec4 a=vec4(0.); for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ vec4 t=texelFetch(tA,clamp(b+ivec2(x,y),ivec2(0),m),0); float w=(abs(x)==2?.5:1.)*(abs(y)==2?.5:1.)/(.04+abs(t.a-z)/max(z,1.)); a+=vec4(t.rgb,1.)*w; } o=vec4(a.rgb/a.a,z); }`, { tA: { value: null } });
    const RES = [VIEW + LUTFN + `uniform sampler2D tNoise;` + CLOUDFN + `uniform sampler2D tCol,tBuf,tAO,tSSR; uniform vec3 uSun,uTSun,uCam; uniform vec2 uRes; uniform float uNight,uFog,uAOk,uSSRk,uTime,uRain; uniform vec3 uGlow;
    #ifdef VOL
    uniform sampler2D tVol; vec3 vol(float D){ vec2 s=vec2(textureSize(tVol,0)),q=vUv*s-.5,f=fract(q); ivec2 b=ivec2(floor(q)),m=ivec2(s)-1; vec4 a=vec4(0.); for(int i=0;i<4;i++){ ivec2 g=ivec2(i&1,i>>1); vec4 t=texelFetch(tVol,clamp(b+g,ivec2(0),m),0); vec2 k=mix(1.-f,f,vec2(g)); float w=(k.x*k.y+.02)/(.02+abs(t.a-D)/max(D,1.)); a+=vec4(t.rgb,1.)*w; } return a.rgb/a.a; }
    #endif
    float hs(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
    void main(){ float d=texture(tDepth,vUv).r; vec4 q=uIP*vec4(vUv*2.-1.,NZ(d>0.?d:1e-7),1.); vec3 vd=normalize(q.xyz/q.w); vec3 dir=normalize(mat3(uIV)*vd); vec3 c;
      if(ISSKY(d)){ vec3 up=skyLUT(vec3(0.,1.,0.)); vec3 s=skyLUT(vec3(dir.x,max(dir.y,-.012),dir.z));
        if(uNight>.01){ vec3 sd=dir*190.; vec3 id=floor(sd); float st=hs(id); vec3 f=fract(sd)-.5; float tw=.7+.3*sin(uTime*3.+st*90.); s+=step(.9965,st)*smoothstep(.28,.0,length(f))*uNight*uNight*.05*tw*smoothstep(0.,.25,dir.y)*(.4+st); s+=vec3(.0028,.0038,.0068)*uNight+vec3(.011,.0062,.0028)*uNight*exp(-max(dir.y,0.)*9.)+uGlow*uNight*(exp(-max(dir.y,0.)*4.5)*1.7+.12); vec3 md=normalize(vec3(-uTSun.x*.7,max(.35,-uTSun.y),.45)); float m=dot(dir,md); s+=vec3(.9,.95,1.)*(smoothstep(.99985,.99992,m)*.55+pow(max(m,0.),900.)*.02)*uNight; }
        float mu=dot(dir,normalize(uTSun)); float disc=smoothstep(.99994,.99998,mu)*step(-.06,uTSun.y); vec4 k=clouds(dir,uCam,uSun,up*1.35+vec3(.004,.004,.005)*uNight); s+=uSunCol*(1.-uNight)*(disc*42.+pow(max(mu,0.),1400.)*.6)*(1.-k.a); c=mix(s,k.rgb,k.a*smoothstep(0.,.03,dir.y));
        #ifdef VOL
        c+=vol(1e4);
        #endif
        o=vec4(c,1.); return; }
      c=texture(tCol,vUv).rgb; vec4 b=texture(tBuf,vUv); vec3 p=viewPos(vUv,d); float dist=length(p);
      #ifdef AO
      vec2 ao=texture(tAO,vUv).rg; float A=mix(1.,ao.r,smoothstep(500.,160.,dist)*uAOk); { vec3 h=c/(max(c.r,max(c.g,c.b))+1e-4); c*=mix(pow(vec3(max(A,.02)),1.45-.65*h),vec3(1.),clamp(dot(c,vec3(.05)),0.,.45)); }
      #endif
      #ifdef SSR
      if(b.z>.03){ vec4 r=texture(tSSR,vUv); c=mix(c,r.rgb,min(b.z,1.)*r.a*uSSRk); }
      #endif
      float y0=uCam.y,y1=y0+dir.y*dist,H=420.; float dy=y1-y0; float od=uFog*dist*(abs(dy)>.5?H*(exp(-y0/H)-exp(-y1/H))/dy:exp(-y0/H)); vec3 T=exp(-od*vec3(.78,1.,1.3)); vec3 fc=skyLUT(normalize(vec3(dir.x,max(dir.y,0.)*.6+.035,dir.z))); fc=mix(fc,vec3(dot(fc,vec3(.33))),clamp(uFog*900.-.25,0.,.8)); fc+=vec3(.0035,.0042,.0065)*uNight+vec3(.007,.0042,.002)*uNight+uGlow*uNight*.8; c=c*T+fc*(1.-T);
      #ifdef VOL
      c+=vol(dist);
      #endif
      o=vec4(max(c,vec3(0.)),1.); }`,
    { ...U, tSky: { value: sky.lut.texture }, tNoise: G.tNoise, uCloud: G.uCloud, uSunCol: { value: sky.sunCol }, uSun: { value: sky.sunDir }, uTSun: { value: new THREE.Vector3(0, 1, 0) }, uCam: G.uCam, tAO: { value: null }, tSSR: { value: null }, tVol: { value: null }, uNight: G.uNight, uFog: { value: 1 / 9000 }, uGlow: G.uGlow, uAOk: { value: 1 }, uSSRk: { value: 1 }, uRain: G.uRain }]; this.pRes = new Pass(...RES, { ...D });
    // the same finishing (sky, clouds, haze) for the picture seen in still water
    const M = {}; for (const k of ['tDepth', 'tBuf', 'tCol']) M[k] = { value: null }; for (const k of ['uP', 'uIP', 'uIV']) M[k] = { value: new THREE.Matrix4() }; M.uRes = { value: new THREE.Vector2() }; M.uCam = { value: new THREE.Vector3() }; this.pMir = new Pass(RES[0], { ...RES[1], ...M }, { ...D }); this.mirror = new Mirror(renderer); this.waters = []; this.unseen = [];
    this.resolveMirror = (c, src, out) => { const u = this.pMir.u; u.tDepth.value = src.depthTexture; u.tCol.value = src.texture; u.tBuf.value = src.texture; u.uP.value.copy(c.projectionMatrix); u.uIP.value.copy(c.projectionMatrixInverse); u.uIV.value.copy(c.matrixWorld); u.uRes.value.set(src.width, src.height); u.uCam.value.copy(c.position); this.pMir.render(this.r, out); };
    this.pTAA = new Pass(VIEW + `uniform sampler2D tCur,tHist,tBuf; uniform mat4 uIVP,uVPu,uPVP,uCar; uniform vec2 uRes; uniform float uReset;
    vec3 yc(vec3 c){ return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0.,-.5)),dot(c,vec3(-.25,.5,-.25))); } vec3 cy(vec3 c){ return vec3(c.x+c.y-c.z,c.x+c.z,c.x-c.y-c.z); }
    vec3 tm(vec3 c){ return c/(1.+max(c.r,max(c.g,c.b))); } vec3 itm(vec3 c){ return c/max(1e-3,1.-max(c.r,max(c.g,c.b))); }
    void main(){ vec2 px=1./uRes; float bd=texture(tDepth,vUv).r; vec2 bo=vec2(0.); for(int i=0;i<4;i++){ vec2 q=vec2(i==0?-1.:i==1?1.:0.,i==2?-1.:i==3?1.:0.)*px*1.; float e=texture(tDepth,vUv+q).r;
      #ifdef REV
      if(e>bd){bd=e;bo=q;}
      #else
      if(e<bd){bd=e;bo=q;}
      #endif
      } vec2 uv=vUv+bo; float id=texture(tBuf,uv).a; vec4 w=uIVP*vec4(uv*2.-1.,NZ(max(bd,1e-7)),1.); w/=w.w; vec4 cu=uVPu*w; vec4 pw=(id>.2&&id<.5)?uCar*w:w; vec4 pr=uPVP*pw; vec2 vel=(cu.xy/cu.w-pr.xy/pr.w)*.5; vec2 h=vUv-vel;
      vec3 c=tm(texture(tCur,vUv).rgb); vec3 m1=vec3(0.),m2=vec3(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec3 s=yc(tm(texture(tCur,vUv+vec2(x,y)*px).rgb)); m1+=s; m2+=s*s; } m1/=9.; vec3 sg=sqrt(max(m2/9.-m1*m1,0.));
      if(uReset>.5||h.x<0.||h.y<0.||h.x>1.||h.y>1.){ o=vec4(itm(c),1.); return; }
      vec2 sp=h*uRes,tc=floor(sp-.5)+.5,f=sp-tc; vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w12=w1+w2; vec2 t0=(tc-1.)*px,t3=(tc+2.)*px,t12=(tc+w2/w12)*px;
      vec3 H=tm(texture(tHist,vec2(t12.x,t0.y)).rgb)*w12.x*w0.y+tm(texture(tHist,vec2(t0.x,t12.y)).rgb)*w0.x*w12.y+tm(texture(tHist,t12).rgb)*w12.x*w12.y+tm(texture(tHist,vec2(t3.x,t12.y)).rgb)*w3.x*w12.y+tm(texture(tHist,vec2(t12.x,t3.y)).rgb)*w12.x*w3.y; H/=w12.x*w0.y+w0.x*w12.y+w12.x*w12.y+w3.x*w12.y+w12.x*w3.y; H=max(H,0.);
      vec3 hy=yc(H),lo=m1-sg*1.15,hi=m1+sg*1.15; vec3 cc=(lo+hi)*.5,ee=(hi-lo)*.5+1e-4,dv=hy-cc; vec3 ts=abs(dv/ee); float mt=max(ts.x,max(ts.y,ts.z)); if(mt>1.)hy=cc+dv/mt; H=cy(hy);
      float a=mix(.075,.2,clamp(length(vel*uRes)*.04,0.,1.)); o=vec4(max(itm(mix(H,c,a)),0.),1.); }`,
    { ...U, tCur: { value: null }, tHist: { value: null }, uIVP: { value: new THREE.Matrix4() }, uVPu: { value: this.vp }, uPVP: { value: this.prevVP }, uCar: { value: this.carRe }, uReset: { value: 1 } }, D);
    const DN = `uniform sampler2D tA; uniform vec2 uPx; uniform float uExp;`;
    this.pDown0 = new Pass(DN + `vec3 S(vec2 q){ vec3 c=texture(tA,vUv+q*uPx).rgb*uExp; c=max(c-.9,0.)*min(1.,20./(1.+max(c.r,max(c.g,c.b)))); return c/(1.+dot(c,vec3(.33))); } void main(){ vec3 c=S(vec2(-1,-1))+S(vec2(1,-1))+S(vec2(-1,1))+S(vec2(1,1)); c*=.25; o=vec4(c/(1.-min(dot(c,vec3(.33)),.93)),1.); }`, { tA: { value: null }, uPx: { value: new THREE.Vector2() }, uExp: { value: 1 } });
    this.pDown = new Pass(DN + `vec3 S(vec2 q){ return texture(tA,vUv+q*uPx).rgb; } void main(){ o=vec4(S(vec2(0.))*.25+(S(vec2(-1,-1))+S(vec2(1,-1))+S(vec2(-1,1))+S(vec2(1,1)))*.125+(S(vec2(-2,0))+S(vec2(2,0))+S(vec2(0,-2))+S(vec2(0,2)))*.0625,1.); }`, { tA: { value: null }, uPx: { value: new THREE.Vector2() }, uExp: { value: 1 } });
    this.pUp = new Pass(`uniform sampler2D tA,tB; uniform vec2 uPx; uniform float uK; vec3 S(vec2 q){ return texture(tA,vUv+q*uPx).rgb; } void main(){ vec3 c=(S(vec2(0.))*4.+(S(vec2(-1,0))+S(vec2(1,0))+S(vec2(0,-1))+S(vec2(0,1)))*2.+S(vec2(-1,-1))+S(vec2(1,-1))+S(vec2(-1,1))+S(vec2(1,1)))/16.; o=vec4(texture(tB,vUv).rgb+c*uK,1.); }`, { tA: { value: null }, tB: { value: null }, uPx: { value: new THREE.Vector2() }, uK: { value: 0.85 } });
    this.pRays = new Pass(VIEW + `uniform vec2 uSunUV; uniform float uFrame,uK; void main(){ vec2 d=(uSunUV-vUv); float l=length(d); d/=20.; float j=ign(gl_FragCoord.xy+5.588*mod(uFrame,32.)),s=0.,w=1.,W=0.; vec2 p=vUv+d*j; for(int i=0;i<20;i++){ if(p.x>0.&&p.y>0.&&p.x<1.&&p.y<1.){ float e=texture(tDepth,p).r; s+=(ISSKY(e)?1.:0.)*w; } W+=w; w*=.955; p+=d; } o=vec4(s/W*exp(-l*2.6)*uK); }`, { ...U, uSunUV: { value: new THREE.Vector2() }, uK: { value: 1 } }, D);
    this.pFinal = new Pass(VIEW + `uniform sampler2D tCur,tBloom,tRays,tBuf,tNoise,tLum; uniform mat4 uIVP,uVPu,uPVP; uniform vec2 uRes,uOut; uniform float uExp,uTime,uMB,uSharp,uFade,uUltra,uWave,uGray,uRain,uGrain,uRush; uniform vec3 uRayC,uShade,uTone; uniform vec2 uSC;
    vec3 aces(vec3 c){ c=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*c; c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.); }
    vec3 S(vec2 u){ return max(texture(tCur,u).rgb,0.); }
    void main(){ vec2 px=1./uRes; vec2 uv=vUv; vec3 c;
      // ultraboost: a ripple runs outwards from the car through the whole picture
      if(uWave>.001){ vec2 q=uv-vec2(.5,.42); q.x*=uRes.x/uRes.y; float r=length(q),e=exp(-pow((r-(1.-uWave)*1.5)*6.5,2.)); uv-=q/max(r,.02)*vec2(uRes.y/uRes.x,1.)*e*.035*uWave; }
      #ifdef FXAA
      { vec3 L=vec3(.299,.587,.114); vec3 M=S(uv); float e=uExp; float a=dot(S(uv+vec2(-1,-1)*px)*e,L),b=dot(S(uv+vec2(1,-1)*px)*e,L),g=dot(S(uv+vec2(-1,1)*px)*e,L),h=dot(S(uv+vec2(1,1)*px)*e,L),m=dot(M*e,L); a/=1.+a;b/=1.+b;g/=1.+g;h/=1.+h;m/=1.+m; float lo=min(m,min(min(a,b),min(g,h))),hi=max(m,max(max(a,b),max(g,h))); vec2 d=vec2(-((a+b)-(g+h)),((a+g)-(b+h))); float rd=max((a+b+g+h)*.03,.008); d=clamp(d/(min(abs(d.x),abs(d.y))+rd),-8.,8.)*px; vec3 A=.5*(S(uv+d*(1./3.-.5))+S(uv+d*(2./3.-.5))),B=A*.5+.25*(S(uv-d*.5)+S(uv+d*.5)); float l=dot(B*e,L); l/=1.+l; c=(hi-lo<.04)?M:(l<lo||l>hi)?A:B; }
      #else
      c=S(uv);
      #endif
      float ca=dot(uv-.5,uv-.5);
      #ifdef MB
      { float d=texture(tDepth,uv).r; float id=texture(tBuf,uv).a; if(!(id>.2&&id<.5)){ vec4 w=uIVP*vec4(uv*2.-1.,NZ(max(d,1e-7)),1.); w/=w.w; vec4 cu=uVPu*w,pr=uPVP*w; vec2 v=(cu.xy/cu.w-pr.xy/pr.w)*.5*uMB; float l=length(v*uRes); if(l>1.5&&pr.w>0.){ v*=min(1.,mix(.045,.105,uRush)*uRes.y/l); float j=ign(gl_FragCoord.xy)-.5; vec3 s=c; float n=1.; for(int i=1;i<10;i++){ vec2 q=uv+v*((float(i)+j)/9.-.5); float qi=texture(tBuf,q).a; if(qi>.2&&qi<.5)continue; s+=S(q); n++; } c=s/n; } } }
      #else
      // no motion blur at this quality: smear only the edges of the picture, outwards from where the road leads
      if(uRush>.05){ vec2 q=uv-vec2(.5,.54); float k=smoothstep(.2,.62,length(q*vec2(1.,.85)))*uRush*.075; if(k>.002){ float j=ign(gl_FragCoord.xy); vec3 s=c; for(int i=0;i<4;i++)s+=S(uv-q*k*(float(i)+j)); c=s/5.; } }
      #endif
      if(uSharp>0.){ vec3 n=S(uv+vec2(0,px.y))+S(uv-vec2(0,px.y))+S(uv+vec2(px.x,0))+S(uv-vec2(px.x,0)); vec3 k=c+(c-n*.25)*uSharp; vec3 lo=min(c,n*.25)*.75; c=clamp(k,lo,max(c,n*.25)*1.35); }
      float ae=pow(clamp(.30/max(exp(texture(tLum,vec2(.5)).r)*uExp,1e-3),.25,5.),.5); c*=uExp*ae; c+=ae*texture(tBloom,uv).rgb*(.105+.05*uRain)*vec3(1.07,1.,.93);
      #ifdef RAYS
      c+=uRayC*texture(tRays,uv).r;
      #endif
      // and its edges stretch, split into colours and glow violet while it lasts
      if(uUltra>.01){ vec2 q=uv-vec2(.5,.52); float k=smoothstep(.12,.7,length(q*vec2(1.,.85)))*uUltra; float j=ign(gl_FragCoord.xy); vec3 s=vec3(0.); for(int i=0;i<4;i++){ vec2 g=q*k*.1*(float(i)+j)*.25; s+=vec3(S(uv-g).r,S(uv-g*.8).g,S(uv-g*1.35).b); } c=mix(c,s*.25*uExp*ae,min(1.,k*2.)*.75); c+=vec3(.20,.03,.38)*k*k*(.7+.3*sin(uTime*47.)); }
      c*=1.-ca*(.62+.55*uRush); c=aces(c*.82);
      float l=dot(c,vec3(.2126,.7152,.0722)); c=max(mix(vec3(l),c,uSC.x),0.); c=mix(c,c*c*(3.-2.*c),uSC.y); c*=mix(vec3(1.),uTone,smoothstep(.02,.75,l)); c+=uShade*(1.-l)*(1.-l); c=mix(c,vec3(l)*.55,uGray);
      c=mix(c*12.92,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c)); c+=(texture(tNoise,gl_FragCoord.xy/512.+fract(uTime*7.13)).a-.5)*uGrain; o=vec4(c*uFade,1.); }`,
    { ...U, tCur: { value: null }, tBloom: { value: null }, tRays: { value: null }, tNoise: G.tNoise, tLum: { value: null }, uIVP: this.pTAA.u.uIVP, uVPu: { value: this.vp }, uPVP: { value: this.prevVP }, uOut: { value: new THREE.Vector2() }, uExp: { value: 1 }, uMB: { value: 0.6 }, uSharp: { value: 0.35 }, uFade: { value: 1 }, uGray: { value: 0 }, uGrain: { value: 0.018 }, uRush: { value: 0 }, uUltra: { value: 0 }, uWave: { value: 0 }, uShade: { value: new THREE.Vector3() }, uTone: { value: new THREE.Vector3(1, 1, 1) }, uSC: { value: new THREE.Vector2(1.09, 0.2) }, uRayC: { value: new THREE.Color() }, uRain: G.uRain }, D);
    // Edge-adaptive upscale (after AMD FSR 1, MIT licence): each output pixel is rebuilt along the local edge direction instead of being smeared.
    this.pUpscale = new Pass(`uniform sampler2D tA,tNoise; uniform float uTime,uGrain;
    void W(inout vec3 c,inout float w,vec2 f,vec2 d,vec2 l,float lob,float clp,vec3 s){ vec2 v=vec2(dot(f,d),dot(f,vec2(-d.y,d.x)))*l; float q=min(dot(v,v),clp),b=.4*q-1.,a=lob*q-1.; b*=b; a*=a; b=1.5625*b-.5625; float k=b*a; c+=s*k; w+=k; }
    void E(inout vec2 d,inout float n,float w,float A,float B,float C,float D,float F){ float x=D-B,lx=clamp(abs(x)/max(max(abs(D-C),abs(C-B)),1e-5),0.,1.),y=F-A,ly=clamp(abs(y)/max(max(abs(F-C),abs(C-A)),1e-5),0.,1.); d+=vec2(x,y)*w; n+=(lx*lx+ly*ly)*w; }
    float L(vec3 c){ return c.g+.5*(c.r+c.b); }
    void main(){ ivec2 z=textureSize(tA,0)-1; vec2 p=vUv*vec2(z+1)-.5,i=floor(p); p-=i; ivec2 q=ivec2(i);
      #define T(x,y) texelFetch(tA,clamp(q+ivec2(x,y),ivec2(0),z),0).rgb
      vec3 b=T(0,-1),c=T(1,-1),e=T(-1,0),f=T(0,0),g=T(1,0),h=T(2,0),I=T(-1,1),j=T(0,1),k=T(1,1),l=T(2,1),n=T(0,2),m=T(1,2);
      float bL=L(b),cL=L(c),eL=L(e),fL=L(f),gL=L(g),hL=L(h),iL=L(I),jL=L(j),kL=L(k),lL=L(l),nL=L(n),mL=L(m); vec2 d=vec2(0.); float s=0.;
      E(d,s,(1.-p.x)*(1.-p.y),bL,eL,fL,gL,jL); E(d,s,p.x*(1.-p.y),cL,fL,gL,hL,kL); E(d,s,(1.-p.x)*p.y,fL,iL,jL,kL,nL); E(d,s,p.x*p.y,gL,jL,kL,lL,mL);
      float r=dot(d,d); d=r<3e-5?vec2(1.,0.):d/sqrt(r); s*=.5; s*=s; float st=1./max(abs(d.x),abs(d.y)); vec2 ln=vec2(1.+(st-1.)*s,1.-.5*s); float lob=.5-.29*s,clp=1./lob; vec3 C=vec3(0.); float w=0.;
      W(C,w,vec2(0,-1)-p,d,ln,lob,clp,b); W(C,w,vec2(1,-1)-p,d,ln,lob,clp,c); W(C,w,vec2(-1,0)-p,d,ln,lob,clp,e); W(C,w,-p,d,ln,lob,clp,f); W(C,w,vec2(1,0)-p,d,ln,lob,clp,g); W(C,w,vec2(2,0)-p,d,ln,lob,clp,h);
      W(C,w,vec2(-1,1)-p,d,ln,lob,clp,I); W(C,w,vec2(0,1)-p,d,ln,lob,clp,j); W(C,w,vec2(1,1)-p,d,ln,lob,clp,k); W(C,w,vec2(2,1)-p,d,ln,lob,clp,l); W(C,w,vec2(0,2)-p,d,ln,lob,clp,n); W(C,w,vec2(1,2)-p,d,ln,lob,clp,m);
      C=clamp(C/w,min(min(f,g),min(j,k)),max(max(f,g),max(j,k))); o=vec4(C+(texture(tNoise,gl_FragCoord.xy/512.+fract(uTime*7.13)).a-.5)*uGrain,1.); }`, { tA: { value: null }, tNoise: G.tNoise, uTime: G.uTime, uGrain: { value: 0.014 } });
    this.pLum = new Pass(`uniform sampler2D tA,tB; uniform float uK; void main(){ float s=0.,w=0.; for(int y=0;y<9;y++)for(int x=0;x<9;x++){ vec2 q=(vec2(x,y)+.5)/9.; float k=1.-.75*length(q-vec2(.5,.45)); float l=dot(texture(tA,q).rgb,vec3(.2126,.7152,.0722)); s+=log(clamp(l,1e-4,30.))*k; w+=k; } o=vec4(mix(texture(tB,vec2(.5)).r,s/w,uK)); }`, { tA: { value: null }, tB: { value: null }, uK: { value: 1 } }); this.lum = [rt(1, 1), rt(1, 1)];
    // Sun cascades
    this.suns = []; this.sunTarget = new THREE.Vector3(); hookShadows(renderer, () => this.suns); sortRight(renderer);
  }
  setPreset(q, scene) {
    this.q = q; for (const l of this.suns) { scene.remove(l, l.target); if (l.shadow.map) l.shadow.map.dispose(); l.dispose(); } this.suns = []; this.scene = scene;
    const R = [15, 62, 290];
    for (let i = 0; i < q.casc; i++) { const l = new THREE.DirectionalLight(0xffffff, i ? 0 : 1); l.castShadow = true; const s = l.shadow; s.mapSize.set(q.sm, q.sm); s.autoUpdate = false; s.R = R[i] * (q.casc === 2 && i === 1 ? 1.5 : 1); const c = s.camera; c.left = c.bottom = -s.R; c.right = c.top = s.R; c.near = 1; c.far = 1400; c.updateProjectionMatrix(); s.bias = [-0.00006, -0.00012, -0.0004][i] * (this.rev ? -1 : 1); s.normalBias = [0.018, 0.07, 0.35][i]; scene.add(l, l.target); this.suns.push(l); }
    const set = (p, k, on) => { if (!!p.m.defines[k] !== !!on) { if (on) p.m.defines[k] = 1; else delete p.m.defines[k]; p.m.needsUpdate = true; } };
    set(this.pRes, 'AO', q.ao); set(this.pRes, 'SSR', q.ssr); set(this.pFinal, 'FXAA', !q.taa); set(this.pFinal, 'MB', q.mb); set(this.pFinal, 'RAYS', q.rays); set(this.pRes, 'VOL', q.vol); set(this.pVol, 'C3', q.casc > 2); this.pVol.u.uN.value = q.vol || 1; G.uSoft.value = q.soft ? 1 : 0; if (!q.mir) this.mirror.dispose();
    this.pAO.u.uN.value = q.ao; this.pSSR.u.uN.value = q.ssr; this.pFinal.u.uSharp.value = q.taa ? 0.42 : 0.22; this.w = 0;
  }
  resize(w, h, base = this.base) {
    this.outW = w; this.outH = h; this.base = base; const k = base * this.dyn, W = Math.max(160, Math.round((w * k) / 2) * 2), H = Math.max(160, Math.round((h * k) / 2) * 2); if (W === this.w && H === this.h) return; this.w = W; this.h = H; this.dispose();
    this.sc = new THREE.WebGLRenderTarget(W, H, { count: 2, type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, samples: 0 });
    const b = this.sc.textures[1]; b.type = 'UNSIGNED_INT_2_10_10_10_REV'; b.internalFormat = 'RGB10_A2'; b.minFilter = b.magFilter = THREE.NearestFilter;
    this.sc.depthTexture = new THREE.DepthTexture(W, H, this.rev ? THREE.FloatType : THREE.UnsignedIntType); this.sc.depthTexture.format = THREE.DepthFormat;
    this.ldr = W < w - 2 || H < h - 2 ? rt(W, H, { type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }) : null; this.res = rt(W, H); this.hist = this.q.taa ? [rt(W, H), rt(W, H)] : []; const hw = W >> 1, hh = H >> 1;
    if (this.q.ao) { const o = { type: THREE.HalfFloatType, format: THREE.RGFormat }; this.ao = [rt(hw, hh, o), rt(hw, hh, o)]; } if (this.q.ssr) this.ssr = rt(hw, hh); if (this.q.vol) { this.vol = rt(W >> 2, H >> 2, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.vol2 = rt(W >> 2, H >> 2, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); } if (this.q.rays) this.rays = rt(W >> 2, H >> 2, { type: THREE.UnsignedByteType });
    this.bl = []; let bw = hw, bh = hh; for (let i = 0; i < 6 && bh > 8; i++) { this.bl.push([rt(bw, bh), rt(bw, bh)]); bw >>= 1; bh >>= 1; } this.first = true;
  }
  dispose() { for (const t of [this.sc, this.res, ...(this.hist || []), ...(this.ao || []), this.ssr, this.rays, this.vol, this.vol2, this.ldr, ...(this.bl || []).flat()]) t && t.dispose(); this.ao = this.ssr = this.rays = this.vol = this.vol2 = this.ldr = null; }
  setDyn(v) { if (Math.abs(v - this.dyn) < 0.01) return; this.dyn = v; this.resize(this.outW, this.outH); }
  shadows(cam) {
    const sd = this.sky.sunDir, f = this._f || (this._f = new THREE.Vector3()), t = new THREE.Vector3(), m = this._m || (this._m = new THREE.Matrix4()), im = new THREE.Matrix4(); cam.getWorldDirection(f);
    this.suns.forEach((l, i) => {
      if (i === 0) { l.color.copy(this.sky.sunCol); l.intensity = 1; } const s = l.shadow; if (i === 2 && this.frame % 4 !== 2 && !this.first) return; if (i === 1 && this.frame % 2 && !this.first) return; s.needsUpdate = true;
      const c = i === 0 && this.focus ? t.copy(this.focus).addScaledVector(f, 4) : t.copy(cam.position).addScaledVector(f, s.R * 0.78); m.lookAt(sd, new THREE.Vector3(), THREE.Object3D.DEFAULT_UP); im.copy(m).invert(); c.applyMatrix4(im); const tx = (s.R * 2) / s.mapSize.x; c.x = Math.round(c.x / tx) * tx; c.y = Math.round(c.y / tx) * tx; c.applyMatrix4(m);
      l.target.position.copy(c); l.position.copy(c).addScaledVector(sd, 700); l.target.updateMatrixWorld(); l.updateMatrixWorld();
    });
  }
  hazeMaps() { const u = this.pVol.u; this.suns.forEach((l, i) => { u['tS' + i].value = l.shadow.map ? l.shadow.map.depthTexture : null; u['uM' + i].value.copy(l.shadow.matrix); }); }
  // The fullscreen passes in use at this quality level, and where each one draws to
  passes() { const q = this.q, t = this.res; return [[q.ao, this.pAO, t], [q.ao, this.pBlur, t], [q.ssr, this.pSSR, t], [q.vol, this.pVol, t], [q.vol, this.pMist, t], [1, this.pRes, t], [q.taa, this.pTAA, t], [1, this.pLum, t], [1, this.pDown0, t], [1, this.pDown, t], [1, this.pUp, t], [q.rays, this.pRays, t], [q.mir, this.pMir, t], [q.mir, this.mirror.pSeen, this.mirror.dot], [1, this.pFinal, this.ldr], [this.ldr, this.pUpscale, null]].filter((a) => a[0] && a[1]).map((a) => a.slice(1)); }
  // Compile everything the next picture needs in the background, so that the page stays alive meanwhile. A shader is made
  // for the target it draws to, so that target has to be set while compiling.
  async ahead(scene, cam) {
    const r = this.r, W = []; r.setRenderTarget(this.sc); W.push(r.compileAsync(scene, cam)); for (const [p, t] of this.passes()) W.push(p.ahead(r, t));
    r.setRenderTarget(null); await Promise.all(W);
  }
  // Draw the first picture in small helpings: one material at a time in a layer of its own, with a pause after each
  async helpings(scene, cam, step) {
    const r = this.r, L = 9, by = new Map(), sets = [], suns = []; scene.updateMatrixWorld(); cam.updateMatrixWorld(); viewLists(cam); scene.traverseVisible((o) => { if (o.isLight) suns.push(o); else if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.material) { const m = Array.isArray(o.material) ? o.material[0] : o.material; let a = by.get(m); if (!a || a.length > 60) { by.set(m, (a = [])); sets.push(a); } a.push(o); } });
    const was = cam.layers.mask; for (const l of suns) l.layers.enable(L); cam.updateMatrixWorld();
    for (let i = 0; i < sets.length; i++) { cam.layers.set(L); for (const o of sets[i]) o.layers.enable(L); this.shadows(cam); r.shadowMap.needsUpdate = true; r.setRenderTarget(this.sc); r.render(scene, cam); r.setRenderTarget(null); for (const o of sets[i]) o.layers.disable(L); cam.layers.mask = was; step(((i + 1) / sets.length) * 0.8); await breath(); }
    for (const l of suns) l.layers.disable(L); if (this.q.vol) this.hazeMaps(); const P = this.passes(); for (let i = 0; i < P.length; i++) { P[i][0].render(r, P[i][1]); r.setRenderTarget(null); step(0.8 + (i / P.length) * 0.2); await breath(); }
  }
  render(scene, cam, dt) {
    const r = this.r, q = this.q, U = this.U; this.frame++; G.uFrame.value = this.frame; G.uCam.value.copy(cam.position);
    this.shadows(cam); r.shadowMap.needsUpdate = true;
    cam.updateMatrixWorld(); viewLists(cam); if (q.mir) { const m = this.mirror, w0 = m.pick(this.waters, cam), wet = this.wetY !== null && this.wetY !== undefined && cam.position.y > this.wetY + 0.1 && !(w0 && m.near < 40), w = wet ? { userData: { level: this.wetY } } : w0; m.k = Math.max(0, Math.min(1, m.k + (w ? 0.08 : -0.08))); if (w) m.last = w; else if (m.k <= 0) m.last = null; const o = w || m.last; if (o && (this.frame % 2 || !m.w || this.first || m.k < 0.1)) { /* every other frame: in between, the last one is looked up through the camera it was drawn with */ m.size(Math.round((this.w * q.mir) / 2) * 2, Math.round((this.h * q.mir) / 2) * 2); this.pMir.u.uFog.value = (1 / 11500) * this.fogK; this.pMir.u.uTSun.value.copy(this.sky.trueSun); m.render(scene, cam, o.userData.level, [...this.waters, ...this.unseen], this.resolveMirror); } G.uMirY.value.y = o ? m.k : 0; }
    const P = cam.projectionMatrix, j = q.taa ? [HAL((this.frame % 8) + 1, 2) - 0.5, HAL((this.frame % 8) + 1, 3) - 0.5] : [0, 0], VP = new THREE.Matrix4().multiplyMatrices(P, cam.matrixWorldInverse); this.prevVP.copy(this.first ? VP : this.vp); this.vp.copy(VP);
    const e8 = P.elements[8], e9 = P.elements[9]; P.elements[8] += (j[0] * 2) / this.w; P.elements[9] += (j[1] * 2) / this.h; cam.projectionMatrixInverse.copy(P).invert();
    r.setRenderTarget(this.sc); this.mirror.live = !!q.mir; r.render(scene, cam); this.mirror.live = false; if (q.mir) this.mirror.measure(this.sc.textures[1]);
    U.uP.value.copy(P); U.uIP.value.copy(cam.projectionMatrixInverse); U.uIV.value.copy(cam.matrixWorld); this.pTAA.u.uIVP.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); P.elements[8] = e8; P.elements[9] = e9; cam.projectionMatrixInverse.copy(P).invert();
    U.tDepth.value = this.sc.depthTexture; U.tCol.value = this.sc.textures[0]; U.tBuf.value = this.sc.textures[1]; U.uRes.value.set(this.w, this.h);
    if (q.ao) { this.pAO.render(r, this.ao[0]); this.pBlur.u.tA.value = this.ao[0].texture; this.pBlur.u.uPx.value.set(2 / this.w, 2 / this.h); this.pBlur.render(r, this.ao[1]); this.pRes.u.tAO.value = this.ao[1].texture; }
    if (q.ssr) { this.pSSR.render(r, this.ssr); this.pRes.u.tSSR.value = this.ssr.texture; }
    if (q.vol) { const u = this.pVol.u; this.hazeMaps(); u.uDen.value = this.airK * (0.75 + 0.25 * this.fogK); this.pVol.render(r, this.vol); this.pMist.u.tA.value = this.vol.texture; this.pMist.render(r, this.vol2); this.pRes.u.tVol.value = this.vol2.texture; }
    this.pRes.u.uTSun.value.copy(this.sky.trueSun); this.pRes.u.uFog.value = (1 / 11500) * this.fogK; this.pRes.render(r, this.res);
    let cur = this.res; if (q.taa) { const [a, b] = this.hist; this.pTAA.u.tCur.value = this.res.texture; this.pTAA.u.tHist.value = a.texture; this.pTAA.u.uReset.value = this.first ? 1 : 0; this.pTAA.render(r, b); this.hist = [b, a]; cur = b; }
    { const [a, b] = this.lum; this.pLum.u.tA.value = cur.texture; this.pLum.u.tB.value = a.texture; this.pLum.u.uK.value = this.first ? 1 : 1 - Math.exp(-dt * 1.7); this.pLum.render(r, b); this.lum = [b, a]; this.pFinal.u.tLum.value = b.texture; }
    // Bloom
    let src = cur.texture, sw = this.w, sh = this.h; this.bl.forEach(([d], i) => { const p = i ? this.pDown : this.pDown0; p.u.tA.value = src; p.u.uPx.value.set(1 / sw, 1 / sh); p.u.uExp.value = this.exposure; p.render(r, d); src = d.texture; sw = d.width; sh = d.height; });
    for (let i = this.bl.length - 2; i >= 0; i--) { this.pUp.u.tA.value = src; this.pUp.u.tB.value = this.bl[i][0].texture; this.pUp.u.uPx.value.set(1 / this.bl[i + 1][0].width, 1 / this.bl[i + 1][0].height); this.pUp.render(r, this.bl[i][1]); src = this.bl[i][1].texture; }
    const F = this.pFinal.u; F.tBloom.value = src; F.uRayC.value.setRGB(0, 0, 0);
    if (q.rays) { const s = new THREE.Vector3().copy(this.sky.trueSun).multiplyScalar(5000).add(cam.position).applyMatrix4(cam.matrixWorldInverse); if (s.z < 0 && this.sky.trueSun.y > -0.04) { s.applyMatrix4(P); const ux = s.x * 0.5 + 0.5, uy = s.y * 0.5 + 0.5, off = Math.max(Math.abs(s.x), Math.abs(s.y)), k = THREE.MathUtils.smoothstep(1.7, 0.9, 0) * (1 - THREE.MathUtils.smoothstep(off, 0.9, 1.7)); if (k > 0) { this.pRays.u.uSunUV.value.set(ux, uy); this.pRays.u.uK.value = 1; this.pRays.render(r, this.rays); F.tRays.value = this.rays.texture; F.uRayC.value.copy(this.sky.sunCol).multiplyScalar(this.exposure * (q.vol ? 0.034 : 0.07) * (1 - THREE.MathUtils.smoothstep(off, 0.9, 1.7)) * (1 + 1.4 * (1 - THREE.MathUtils.smoothstep(this.sky.trueSun.y, 0.05, 0.4)))); } } }
    F.tCur.value = cur.texture; F.uUltra.value = this.ultra || 0; F.uWave.value = this.wave || 0; F.uExp.value = this.exposure; F.uTime.value = G.uTime.value; F.uMB.value = this.blurAmt * Math.min(1.4, 0.0167 / Math.max(dt, 0.004)); F.uGrain.value = this.ldr ? 0 : 0.018; F.uRush.value = this.first ? 0 : this.rush || 0; this.pFinal.render(r, this.ldr); if (this.over && F.uRush.value > 0) this.over.draw(r, cam, this.ldr, this.ldr ? this.ldr.width : r.domElement.width, this.ldr ? this.ldr.height : r.domElement.height); if (this.ldr) { this.pUpscale.u.tA.value = this.ldr.texture; this.pUpscale.render(r, null); } this.first = false;
  }
}
