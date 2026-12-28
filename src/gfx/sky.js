// Physically based atmosphere (Rayleigh + Mie + ozone) baked to a small sky-view LUT, plus sun colour and image-based light.
import * as THREE from 'three';
import { Pass, rt, G } from './core.js';

const ATM = /* glsl */`
const float PI=3.14159265, RE=6360e3, RA=6420e3;
const vec3 BR=vec3(5.8e-6,13.5e-6,33.1e-6), BO=vec3(.65e-6,1.88e-6,.085e-6); uniform float uTurb;
vec2 sph(vec3 o,vec3 d,float r){ float b=dot(o,d),c=dot(o,o)-r*r,h=b*b-c; if(h<0.)return vec2(1e9,-1e9); h=sqrt(h); return vec2(-b-h,-b+h); }
vec3 dens(float h){ return vec3(exp(-h/8000.),exp(-h/1200.),max(0.,1.-abs(h-25000.)/15000.)); }
vec3 ext(vec3 od){ return exp(-(BR*od.x+vec3(4.4e-6*uTurb)*od.y+BO*od.z)); }
vec3 sunT(vec3 p,vec3 s){ float t=sph(p,s,RA).y/8.; vec3 od=vec3(0.); for(int i=0;i<8;i++){ float h=length(p+s*t*(float(i)+.5))-RE; od+=dens(max(h,0.))*t; } vec2 g=sph(p,s,RE-2e3); return ext(od)*smoothstep(4e4,-4e4,g.x>0.&&g.x<1e8?g.y-g.x-1e5:-1e5); }
vec3 sky(vec3 d,vec3 s){
  vec3 o=vec3(0.,RE+300.,0.); float t=sph(o,d,RA).y; vec2 g=sph(o,d,RE); bool gnd=g.x>0.&&g.x<1e8; if(gnd)t=g.x;
  float mu=dot(d,s),pr=.0596831*(1.+mu*mu),gm=.78,pm=.1193662*(1.-gm*gm)*(1.+mu*mu)/((2.+gm*gm)*pow(1.+gm*gm-2.*gm*mu,1.5));
  vec3 L=vec3(0.),od=vec3(0.); float pt=0.;
  for(int i=0;i<22;i++){ float f=(float(i)+1.)/22.; float nt=t*f*f,dt=nt-pt; vec3 p=o+d*(pt+dt*.5); pt=nt; float h=max(length(p)-RE,0.); vec3 dn=dens(h)*dt; od+=dn; vec3 T=ext(od); vec3 S=sunT(p,s); float day=smoothstep(-.12,.25,s.y);
    L+=T*(S*(BR*dn.x*pr+3.996e-6*uTurb*dn.y*pm)+(BR*dn.x+3.996e-6*uTurb*dn.y)*(.022*S+vec3(.0105,.012,.0135)*day*day)); }
  vec3 c=L*22.; if(gnd){ vec3 n=normalize(o+d*t); c+=ext(od)*sunT(o+d*t,s)*max(dot(n,s),0.)*vec3(.09,.1,.07)*22./PI*.8; }
  return c; }
`;
export const LUTFN = /* glsl */`
uniform sampler2D tSky;
vec3 skyLUT(vec3 d){ float az=atan(d.z,d.x)*.15915494+.5; float el=asin(clamp(d.y,-1.,1.))/1.5707963; float v=.5+.5*sign(el)*sqrt(abs(el)); return texture(tSky,vec2(az,clamp(v,.004,.996))).rgb; }
`;
export const CLOUDFN = /* glsl */`
uniform vec4 uCloud; uniform vec3 uSunCol;
float cden(vec2 p){ float c=texture(tNoise,p).b*.62+texture(tNoise,p*3.7+.3).b*.38; c=smoothstep(.62-uCloud.x*.32,.86-uCloud.x*.32,c); float e=texture(tNoise,p*11.+uCloud.yz*2.).r*.65+texture(tNoise,p*27.).r*.35; return clamp(c*1.25-(1.-c)*e*.55-e*.12,0.,1.); }
vec4 clouds(vec3 d,vec3 cam,vec3 s,vec3 amb){
  if(d.y<.015||uCloud.w<.01)return vec4(0.); float mu=dot(d,s);
  // thin ice clouds far above, combed out by the wind; they glow around the sun
  vec2 q=(cam.xz+d.xz*(5200./(d.y+.06)))*mat2(.86,.5,-.5,.86); float hz=texture(tNoise,q*vec2(.0000085,.000034)+uCloud.yz*.6).b*.55+texture(tNoise,q*vec2(.000031,.00013)+uCloud.yz).r*.3+texture(tNoise,q*vec2(.00008,.0005)).r*.15; float ha=smoothstep(.40,.78,hz)*.5*uCloud.w*smoothstep(.015,.2,d.y)*(.35+uCloud.x); vec3 hc=uSunCol*(.075+.16*pow(max(mu,0.),6.)+.5*pow(max(mu,0.),60.))+amb*.75;
  float t=(900.-cam.y*.5)/d.y; vec2 xz=cam.xz+d.xz*t; vec2 p=xz*.00016+uCloud.yz; float dn=cden(p); if(dn<.004)return vec4(hc,ha);
  vec2 ls=s.xz/max(s.y,.18)*.012; float od=cden(p+ls)*.9+cden(p+ls*2.4)*.7+dn*.5; float T=exp(-od*2.1),pw=1.-exp(-dn*5.); float ph=mix(.55,2.1,pow(max(mu,0.),9.))+pow(max(mu,0.),60.)*8.*(1.-dn)*(1.-dn);
  vec3 c=uSunCol*(T*ph*pw*.36+.05)+amb*(.95-.4*dn); float a=clamp(1.-exp(-dn*3.6),0.,1.)*uCloud.w*smoothstep(.015,.11,d.y); float al=a+ha*(1.-a); return vec4((c*a+hc*ha*(1.-a))/max(al,1e-4),al); }
`;

export class Sky {
  constructor(renderer) {
    this.r = renderer; this.lut = rt(256, 128, { wrapS: THREE.RepeatWrapping });
    this.u = { uSun: { value: new THREE.Vector3() }, uTurb: { value: 1.6 }, uOc: { value: 0 } };
    this.pass = new Pass(ATM + `uniform vec3 uSun; uniform float uOc; void main(){ float az=(vUv.x-.5)*2.*PI, v=vUv.y*2.-1., el=sign(v)*v*v*PI*.5; vec3 d=vec3(cos(az)*cos(el),sin(el),sin(az)*cos(el)); vec3 s=normalize(uSun), c=sky(d,s); if(uOc>.01){ vec3 z=sky(normalize(vec3(-s.x*.6,.8,-s.z*.6)),s); float l=dot(z,vec3(.3,.55,.15)); vec3 g=vec3(.93,.98,1.05)*l*1.55*(d.y>0.?.72+.42*d.y:.4); c=mix(c,g,uOc*.94); } o=vec4(c,1.); }`, this.u);
    this.sunCol = new THREE.Color(); this.sunDir = G.uSunDir.value; this.amb = new THREE.Color();
    // Environment scene for image based lighting
    this.envScene = new THREE.Scene();
    this.envMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, glslVersion: THREE.GLSL3, uniforms: { tSky: { value: this.lut.texture }, tNoise: G.tNoise, uCloud: G.uCloud, uSunCol: { value: this.sunCol }, uSun: { value: this.sunDir }, uNight: G.uNight, uCam: G.uCam },
      vertexShader: 'out vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `precision highp float; in vec3 vD; out vec4 o; uniform sampler2D tNoise; uniform vec3 uSun,uCam; uniform float uNight;` + LUTFN + CLOUDFN + `void main(){ vec3 d=normalize(vD); vec3 c=skyLUT(d); vec4 k=clouds(d,uCam,uSun,skyLUT(vec3(0.,1.,0.))*1.3); c=mix(c,k.rgb,k.a); c+=vec3(.0032,.0042,.0075)*uNight; if(d.y<0.){ vec3 g=skyLUT(vec3(0.,1.,0.))*.32+uSunCol*max(uSun.y,0.)*.055; c=mix(c,g*vec3(.85,.82,.7),smoothstep(0.,-.12,d.y)); } o=vec4(min(c,vec3(40.)),1.); }` });
    this.envScene.add(new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), this.envMat));
    this.pm = new THREE.PMREMGenerator(renderer); this.env = null; this.key = '';
  }
  // Transmittance toward the sun, mirrored from the shader so the light colour matches the sky.
  sunTrans(y) {
    const s = Math.max(y, -0.09), RE = 6360e3, RA = 6420e3, oy = RE + 300, b = oy * s, h = Math.sqrt(Math.max(0, b * b - (oy * oy - RA * RA))), t = (-b + h) / 24, od = [0, 0, 0], cx = Math.sqrt(Math.max(0, 1 - s * s));
    for (let i = 0; i < 24; i++) { const q = t * (i + 0.5), px = cx * q, py = oy + s * q, a = Math.max(0, Math.hypot(px, py) - RE); od[0] += Math.exp(-a / 8000) * t; od[1] += Math.exp(-a / 1200) * t; od[2] += Math.max(0, 1 - Math.abs(a - 25000) / 15000) * t; }
    const m = 4.4e-6 * this.u.uTurb.value; return [Math.exp(-(5.8e-6 * od[0] + m * od[1] + 0.65e-6 * od[2])), Math.exp(-(13.5e-6 * od[0] + m * od[1] + 1.88e-6 * od[2])), Math.exp(-(33.1e-6 * od[0] + m * od[1] + 0.085e-6 * od[2]))];
  }
  // hour 0..24. Returns true when the environment map was refreshed.
  update(hour, overcast, force) {
    const a = ((hour - 6) / 12) * Math.PI, el = Math.sin(a), d = this.trueSun || (this.trueSun = new THREE.Vector3());
    d.set(Math.cos(a) * 0.86, el * 0.86 + 0.02, 0.36 + 0.22 * Math.cos(a * 0.5)).normalize();
    const day = THREE.MathUtils.smoothstep(d.y, -0.07, 0.06), t = this.sunTrans(d.y);
    G.uNight.value = 1 - THREE.MathUtils.smoothstep(d.y, -0.1, 0.09);
    const oc = 1 - overcast * 0.93;
    if (d.y > -0.05) { this.sunDir.copy(d); this.sunDir.y = Math.max(this.sunDir.y, 0.035); this.sunDir.normalize(); this.sunCol.setRGB(t[0], t[1], t[2]).multiplyScalar(21 * day * oc); }
    else { this.sunDir.set(-d.x * 0.7, Math.max(0.35, -d.y), 0.45).normalize(); this.sunCol.setRGB(0.05, 0.068, 0.11).multiplyScalar(oc * THREE.MathUtils.smoothstep(-d.y, 0.05, 0.14)); }
    const key = `${d.y.toFixed(d.y < 0.2 ? 3 : 2)}|${d.x.toFixed(2)}|${overcast.toFixed(2)}`;
    if (key === this.key && !force) return false; this.key = key;
    this.u.uSun.value.copy(d); this.u.uOc.value = overcast; this.pass.render(this.r, this.lut);
    const old = this.env; this.env = this.pm.fromScene(this.envScene, 0, 0.1, 100); if (old) old.dispose(); this.r.setRenderTarget(null); return true;
  }
}
