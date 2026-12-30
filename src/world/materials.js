// World surface materials: terrain, streets, facades, water. All detail is evaluated in the shader.
import * as THREE from 'three';
import { std, G } from '../gfx/core.js';
import { ISLE } from './isle.js';

export const LANDFN = /* glsl */`
uniform highp sampler2D tHeight; uniform sampler2D tBio, tLand; uniform vec4 uTint; uniform float uTown, uFold;
// uFold: the rows south of the city's sea hold the outer island, further out at sea (isle.js)
float hTex(ivec2 p){ return texelFetch(tHeight, clamp(p,ivec2(0),ivec2(2047)), 0).r; }
float hAt(vec2 xz){ if(uFold>.5&&xz.y>=${ISLE.cut}.){ if(xz.y<${ISLE.z0}.) return -60.; xz.y-=${ISLE.shift}.; } vec2 f=(xz+5120.)/5.; ivec2 i=ivec2(floor(f)); f-=vec2(i); float a=hTex(i),b=hTex(i+ivec2(1,0)),c=hTex(i+ivec2(0,1)),d=hTex(i+ivec2(1,1)); return f.x>f.y? a+(b-a)*f.x+(d-b)*f.y : a+(d-c)*f.x+(c-a)*f.y; }
vec2 mapUV(vec2 xz){ if(uFold>.5&&xz.y>=${ISLE.cut}.) xz.y=max(xz.y-${ISLE.shift}.,3835.); return (xz+5122.5)/10240.; }
vec3 grassCol(vec2 xz){ float m=texture2D(tNoise,xz*.0021).b, n=texture2D(tNoise,xz*.013).r; vec3 g=mix(vec3(.052,.082,.021),vec3(.105,.118,.036),smoothstep(.3,.72,m)); return mix(g,vec3(.15,.135,.062),smoothstep(.56,.8,n*.6+m*.5)*.75)*uTint.rgb; }
vec4 fieldCol(vec2 xz){ vec2 q=vec2(xz.x*.94+xz.y*.34,-xz.x*.34+xz.y*.94); q.x+=30.*sin(q.y*.003); vec2 c=q/vec2(190.,140.); vec2 i=floor(c),f=fract(c); float h=h21(i); float e=min(min(f.x,1.-f.x)*190.,min(f.y,1.-f.y)*140.); vec3 col=h<.24?vec3(.27,.205,.078):h<.42?vec3(.075,.11,.026):h<.56?vec3(.105,.068,.04):h<.72?vec3(.33,.28,.045):h<.86?vec3(.10,.125,.035):vec3(.19,.17,.07); float r=h<.5?q.x:q.y; col*=.82+.18*smoothstep(-.6,.6,sin(r*2.6))*(h<.86?1.:0.)+.0; return vec4(mix(vec3(.05,.068,.02),col,smoothstep(1.4,2.6,e)),e); }
`;

// Snow is not white paint: light sinks in, comes back blue past the edge of a shadow, and single crystals flash.
const SNOWLIT = /* glsl */`if(snow>.02){ vec3 L=directLight.direction; float nl=dot(normal,L); vec3 k=vec3(.10,.20,.36)*uSSS; reflectedLight.directDiffuse+=directLight.color*diffuseColor.rgb*RECIPROCAL_PI*max(vec3(0.),max(vec3(0.),(vec3(nl)+k)/((1.+k)*(1.+k)))-max(nl,0.))*snow; reflectedLight.indirectDiffuse*=mix(vec3(1.),vec3(.88,.98,1.16),snow*uSSS);
      if(dist<38.&&uSSS>.5){ vec2 gp=xz*46.; vec3 h=h33(vec3(floor(gp),3.)); vec3 mn=normalize(tn+(h*2.-1.)*.75); vec3 hv=normalize(normalize(cameraPosition-wP)+uSunDir); float g=smoothstep(.985,.999,dot(mn,hv))*smoothstep(.42,.1,length(fract(gp)-.5)); reflectedLight.directSpecular+=directLight.color*g*snow*.22*smoothstep(38.,14.,dist); } }`;
export function terrainMaterial() {
  return std({ roughness: 1, metalness: 0 }, { thin: true,
    vp: LANDFN + /* glsl */`attribute vec4 iNode; varying float vMk;`,
    vn: /* glsl */`
      float sz=iNode.z, rg=iNode.w; vec2 gp=position.xz; vec2 w0=iNode.xy+gp*sz; float hh=hAt(w0); float ds=distance(uCam,vec3(w0.x,hh,w0.y)); float mk=clamp((ds/rg-.72)/.26,0.,1.);
      vec2 fr=fract(gp*16.)*2./32.; vec2 g2=gp-fr*mk; vec2 wx=iNode.xy+g2*sz; float hy=hAt(wx);
      { vec4 l=textureLod(tLand,mapUV(wx),0.); vec2 nxz=l.xy*2.-1.; objectNormal=vec3(nxz.x,sqrt(max(.04,1.-dot(nxz,nxz))),nxz.y); }`,
    vm: `transformed=vec3(wx.x,hy,wx.y);`,
    fp: LANDFN,
    fm: /* glsl */`
      vec2 xz=wP.xz; float dist=distance(wP,cameraPosition); vec4 bio=texture2D(tBio,mapUV(xz)), land=texture2D(tLand,mapUV(xz)); vec2 nl=land.xy*2.-1.; vec3 tn=vec3(nl.x,sqrt(max(.02,1.-dot(nl,nl))),nl.y);
      float h=wP.y, sl=1.-tn.y, near=smoothstep(140.,20.,dist), mid=smoothstep(900.,120.,dist);
      vec4 n0=texture2D(tNoise,xz*.31), n1=texture2D(tNoise,xz*.037), n2=texture2D(tNoise,xz*.0043); vec4 dt=texture2D(tDetail,xz*.21);
      vec3 c=grassCol(xz)*(.72+.42*n1.r+.22*(n0.r-.5)*mid); float bump=.35;
      c=mix(c,vec3(.115,.083,.052)*(.7+.6*n0.r),smoothstep(.60,.78,n1.r*.55+n2.r*.55)*.55);
      vec4 fc=fieldCol(xz); c=mix(c,fc.rgb*(.75+.5*n1.r),bio.b*.96);
      float cv=smoothstep(.22,.6,bio.g+.25*(n1.r-.5)); vec3 fl=mix(vec3(.034,.046,.016),vec3(.075,.058,.032),n1.r); float far=smoothstep(900.,1900.,dist); vec3 canopy=vec3(.026,.046,.014)*(.55+1.1*n1.g*n1.r+.4*n0.r); c=mix(c,mix(fl,canopy,far),cv*.92); bump=mix(bump,.9,cv*far);
      float rk=smoothstep(.17,.34,sl+.12*(n1.r-.5)+.05*(n0.r-.5)); vec2 sp=abs(tn.x)>abs(tn.z)?wP.zy:wP.xy; vec4 r0=texture2D(tNoise,sp*vec2(.021,.055)),r1=texture2D(tDetail,sp*.09); vec3 rock=mix(vec3(.13,.115,.10),vec3(.255,.235,.205),r0.r)*(.62+.62*r1.b)*(.93+.13*sin(h*.11+r0.b*14.+n1.r*8.)); rock*=.8+.4*texture2D(tNoise,sp*vec2(.0035,.012)).g*r0.b+.2*n1.r; c=mix(c,rock,rk);
      float hs=h+26.*(n1.r-.5)+50.*(n2.r-.5)+uTint.w; c=mix(c,mix(vec3(.12,.105,.075),rock*1.1,.5),smoothstep(350.,455.,hs)*(1.-rk)*.85); float snow=smoothstep(470.,520.,hs-sl*160.); snow*=1.-.9*smoothstep(.27,.44,sl+.22*(r0.b-.5)+.16*(n1.r-.5)+.1*(n2.r-.5)); c=mix(c,vec3(.52,.56,.63)*(.86+.16*n1.r+.12*n2.r),snow);
      float sand=smoothstep(4.4,2.6,h+1.6*(n1.r-.5))*(1.-rk*.6); vec3 sc=mix(vec3(.36,.29,.19),vec3(.45,.375,.255),n0.r); float wetS=smoothstep(1.3,.25,h+.25*sin(uTime*.45+n1.r*7.)); c=mix(c,sc*(1.-.48*wetS),sand);
      float rd=bio.r*63.75-4.; float vg=smoothstep(4.6,1.2,rd+1.6*(n0.r-.5))*step(-3.9,rd-1.); c=mix(c,vec3(.13,.108,.08)*(.6+.8*n0.r),vg*.75*(1.-sand)); c=mix(c,vec3(.115,.105,.085)*(.7+.6*n0.r),bio.a*uTown);
      c*=mix(1.,.55+.75*dt.b,near*(1.-snow*.7)); diffuseColor.rgb=c; R=mix(.96,.62,max(snow*.6,sand*wetS)); R=mix(R,.6,uWet*.4*(1.-cv));
      float gl=clamp(land.z,0.,1.); diffuseColor.rgb*=.55+.45*gl;
      vec3 bn=vec3((dt.xy-.5)*bump*2.*near*(1.-snow*.55),0.)+vec3((texture2D(tDetail,xz*.028).xy-.5)*(.5+rk*1.3)*mid*(1.-snow*.8),0.);
      if(snow>.02){ vec2 w=vec2(.82*xz.x+.57*xz.y,-.57*xz.x+.82*xz.y),q1=w*vec2(.019,.062),q2=w*vec2(.11,.29); float a0=texture2D(tNoise,q1).r,b0=texture2D(tNoise,q2).r; vec2 g=vec2(texture2D(tNoise,q1+vec2(.006,0.)).r-a0,texture2D(tNoise,q1+vec2(0.,.006)).r-a0)*vec2(2.2,5.4)*mid*(.35+1.3*n2.g*n2.r+.5*smoothstep(.45,.7,n1.b))+vec2(texture2D(tNoise,q2+vec2(.006,0.)).r-b0,texture2D(tNoise,q2+vec2(0.,.006)).r-b0)*vec2(2.4,3.6)*near*.5; bn.xy+=vec2(.82*g.x-.57*g.y,.57*g.x+.82*g.y)*snow; diffuseColor.rgb*=1.+(a0-.5)*.16*snow; } vec3 wn2=normalize(vec3(tn.x-bn.x,tn.y,tn.z-bn.y));`,
    fn: `normal=normalize(mat3(viewMatrix)*wn2);`,
    fe: SNOWLIT,
  });
}

// ------------------------------------------------------------------ streets, pavements, barriers
export function groundMaterial() {
  return std({ roughness: 0.9, metalness: 0 }, {
    vp: `attribute vec3 aX; varying vec2 vL; flat varying vec3 vX;`, vm: `vL=uv; vX=aX;`,
    // Pull distant streets slightly toward the eye in depth only, so coarse terrain LODs never cut through them.
    sub: [['#include <logdepthbuf_vertex>', '{ float pd=length(mvPosition.xyz); vec4 q=mvPosition; q.xyz*=1.-.013*smoothstep(90.,700.,pd)-.0006; vec4 pq=projectionMatrix*q; gl_Position.z=pq.z/pq.w*gl_Position.w; }']],
    fp: /* glsl */`varying vec2 vL; flat varying vec3 vX; uniform sampler2D tMir; uniform mat4 uMirM; uniform vec2 uMirY;
      float cov(float d,float hw,float aa){ return clamp((min(d+aa*.5,hw)-max(d-aa*.5,-hw))/aa,0.,1.); }
      float dash(float s,float per,float on,float aa){ float f=mod(s,per)-per*.5; return cov(f,on*.5,aa); }`,
    fm: /* glsl */`
      float ty=vX.y, len=vX.x, fl=vX.z, dist=distance(wP,cameraPosition); vec2 xz=wP.xz; float near=smoothstep(110.,12.,dist);
      vec4 n0=texture2D(tNoise,xz*.41), n1=texture2D(tNoise,xz*.047), n2=texture2D(tNoise,xz*.0061); vec4 dt=texture2D(tDetail,xz*.62); vec3 c; float bump=.3, wetK=1.; float lat=vL.x, s=vL.y; float pud=0.;
      vec2 aw=fwidth(vL)*1.15+1e-4;
      if(ty<12.5||ty>25.5&&ty<27.5||ty>13.5&&ty<14.5||ty>39.5&&ty<42.5){
        float old=n2.r; c=mix(vec3(.034),vec3(.072,.071,.069),smoothstep(.25,.8,old*.75+n1.r*.35)); c*=.80+.4*n0.r; c*=mix(1.,.62+.62*dt.b,near); c+=.013*near*step(.74,n0.g*dt.b*1.25);
        float ck=smoothstep(.022,.0,abs(n1.r-.5+.03*(n0.r-.5)))*smoothstep(.52,.66,n2.b+.1*(n1.g-.5)); c*=1.-.55*ck*smoothstep(160.,30.,dist); float rv=-.34*ck;
        if(dist<170.){ float fd=smoothstep(170.,90.,dist); vec2 pq=vec2(lat/3.4+.5,s/11.), pi=floor(pq), pf=(fract(pq)-.5)*vec2(3.4,11.); float ph=h21(pi+floor(len)), ps=h21(pi+31.7); vec2 de=abs(pf-(vec2(fract(ph*3.7),ps)-.5))-vec2(.55+.9*fract(ph*7.3),1.1+3.8*fract(ps*5.1)); float ed=max(de.x,de.y), on=step(.80,ph)*fd, pt=on*smoothstep(.03,-.03,ed), sm=on*smoothstep(.07,.02,abs(ed));
          c=mix(c,vec3(.030,.031,.034)*(.75+.6*n0.r)*(.7+.5*dt.b),pt*.72); c*=1.-.62*sm; float oil=smoothstep(.5,.95,n1.b*.6+n0.r*.4)*fd; c*=1.-.30*oil; rv-=.05*pt+.05*sm+.06*oil; }
        float hw=ty<1.5?7.:ty<2.5?11.:ty<3.5?11.5:ty<4.5?4.7:ty<5.5?6.5:ty<6.5?22.:ty<7.5?8.6:5.5; float al=abs(lat); vec3 paint=vec3(0.); float pm=0.; float yel=0.;
        if(ty>.5&&ty<8.5){
          // Tyre polish and centre drip line
          float lw=ty<1.5?3.7:ty<2.5?3.4:ty<3.5?3.8:ty<4.5?3.8:ty<7.5?3.6:3.6, md=ty>1.5&&ty<3.5?1.5:ty>6.5&&ty<7.5?.3:0.; float ln=(al-md)/lw; if(ty<5.&&ln>0.&&ln<(ty>1.5&&ty<3.5?2.:1.)){ float f=abs(fract(ln)-.5)*lw; c*=1.-.2*smoothstep(.5,.0,abs(f-.82)); c*=1.-.1*smoothstep(.45,0.,f); }
          float ax=aw.x, as=aw.y, open=fl>7.5&&ty<8.?smoothstep(9.,15.,min(s,len-s)):1.; float d0=99.,d1=99.; if(fl>3.5&&fl<8.){ float k=fl-4.; if(mod(k,2.)>.5)d0=s; if(k>1.5)d1=len-s; }
          float jn=1.; if(d0<4.9||d1<4.9)jn=0.;
          if(ty<1.5){ yel=cov(lat,.07,ax)*dash(s,9.,4.5,as)*jn; pm=max(pm,cov(al-4.75,.05,ax)*dash(s,6.6,6.6,as)*jn*.8); pm=max(pm,cov(al-5.8,1.1,ax)*dash(s,6.6,.1,as)*jn*.8); }
          else if(ty<2.5){ yel=max(cov(al-1.42,.07,ax),cov(al-1.12,.07,ax)*0.)*jn; float dg=mod(s+al*sign(lat)*1.,4.); yel=max(yel,cov(dg-2.,.12,(ax+as))*step(al,1.4)*jn*.85); pm=max(pm,cov(al-4.9,.07,ax)*dash(s,9.,3.2,as)*jn); pm=max(pm,cov(al-8.35,.06,ax)*jn); if(d0<16.&&lat<0.||d1<16.&&lat>0.)pm=max(pm,cov(al-4.9,.07,ax)*jn); }
          else if(ty<3.5){ yel=cov(al-1.32,.08,ax); pm=max(pm,cov(al-5.35,.08,ax)*dash(s,12.,4.,as)); pm=max(pm,cov(al-9.2,.1,ax)*(fl>1.5?1.:1.-fl)); if(fl>1.5)yel=max(yel,cov(mod(s+lat*1.4,9.)-4.5,.32,as+ax)*step(al,1.24)*.8); c*=mix(1.,.86,step(9.3,al)); }
          else if(ty<4.5){ yel=max(cov(al-.12,.055,ax)*step(.45,fract(s/420.)),cov(lat,.06,ax)*dash(s,10.,4.,as)*step(fract(s/420.),.45))*open; pm=cov(al-4.05,.06,ax)*open; }
          else if(ty<5.5){ pm=cov(al-5.95,.08,ax); float kb=step(.5,fract(s/3.)); if(al>6.08){ c=mix(vec3(.42,.035,.03),vec3(.55),kb)*(.7+.4*n0.r); pm=0.; } c*=1.-.28*smoothstep(3.4,0.,abs(lat+1.5*sin(s*.011)))*n1.r; float fd=abs(s-1.); }
          else if(ty<6.5){ pm=cov(lat,.45,ax)*dash(s,50.,30.,as)*step(60.,s)*step(60.,len-s); pm=max(pm,cov(al-21.,.45,ax)); float e=min(s,len-s); if(e<48.&&e>12.)pm=max(pm,step(.45,fract(al/3.))*step(al,20.)*step(1.5,al)); if(e>150.&&e<178.)pm=max(pm,cov(al-8.,2.,ax)); c*=1.-.5*smoothstep(12.,3.,al)*smoothstep(420.,120.,e)*n1.r; }
          else if(ty<7.5){ yel=cov(al-.14,.055,ax)*open; pm=max(pm,cov(al-3.95,.06,ax)*dash(s,9.,3.2,as)*open); pm=max(pm,cov(al-7.55,.07,ax)*open); }
          else { pm=cov(lat,.05,ax)*dash(s,8.,3.,as)*jn*.8; }
          float zb=max(step(.6,d0)*step(d0,3.5),step(.6,d1)*step(d1,3.5)); if(zb>0.){ float z=mod(lat+.55,1.1)-.55; pm=max(pm,cov(z,.29,ax)*step(al,hw-.3)); yel=0.; } if(d1>4.3&&d1<4.75&&lat>.2||d0>4.3&&d0<4.75&&lat<-.2)pm=max(pm,step(al,ty<1.5?4.7:8.3));
        } else if(ty>39.5){ // racing roads: vX.z holds the half width, vX.x the finish line
          hw=fl; float ax=aw.x, as=aw.y; if(ty<40.5){ float N=floor((2.*hw-1.1)/3.45+.3), w=(2.*hw-1.1)/N, q=(lat+hw-.55)/w, f=(fract(q+.5)-.5)*w; float ln=abs(fract(q)-.5)*w; c*=1.-.24*smoothstep(.55,.0,abs(ln-.8)); if(q>.5&&q<N-.5)pm=cov(f,.075,ax)*dash(s,20.,8.,as); pm=max(pm,cov(al-hw+.5,.1,ax)); c*=mix(1.,.82,step(hw-.36,al)); float ej=mod(s,64.); c*=1.-.55*cov(ej-32.,.14,as); }
          else if(ty<41.5){ yel=cov(al-.16,.06,ax); pm=cov(al-hw+.6,.07,ax); float ln=abs(al-hw*.5); c*=1.-.2*smoothstep(.55,0.,abs(ln-.8)); }
          else { pm=max(cov(lat,.07,ax)*dash(s,9.,5.,as),cov(al-hw+.38,.07,ax)); float ln=abs(al-hw*.5); c*=1.-.2*smoothstep(.5,0.,abs(ln-.78)); }
          for(int k=0;k<2;k++){ float d=s-(k==0?60.:len); if(abs(d)<1.6&&al<hw-.4){ vec2 q=floor(vec2(lat,d+1.6)/.8); float ck=mod(q.x+q.y,2.); c=mix(vec3(.02),vec3(.62),ck); pm=0.; yel=0.; } if(k==0&&abs(d+5.)<2.4){ float sl=mod(lat+hw,3.4)-1.7; pm=max(pm,max(cov(abs(sl)-1.25,.06,ax),step(abs(sl),1.25)*cov(d+2.7,.08,as))); } }
        } else if(ty>11.5&&ty<12.5){ pm=max(cov(lat,.06,aw.x)*dash(s,6.,3.,aw.y),cov(al-11.2,.07,aw.x))*.9; } else if(ty>13.5&&ty<14.5){ c=mix(c,vec3(.15,.128,.105)*(.75+.5*n1.r),.62); pm=cov(al-4.55,.06,aw.x)*.45; }
        else if(ty>9.5&&ty<10.5){ // boulevard: three lanes each way, a planted strip between
          float ax=aw.x, as=aw.y, d0=99., d1=99.; if(fl>3.5&&fl<8.){ float k=fl-4.; if(mod(k,2.)>.5)d0=s; if(k>1.5)d1=len-s; } float jn=min(d0,d1)<4.9?0.:1., m0=smoothstep(5.,9.,min(s,len-s)), ln=(al-2.35)/3.6;
          if(ln>0.&&ln<3.){ float f=abs(fract(ln)-.5)*3.6; c*=1.-.2*smoothstep(.5,.0,abs(f-.82)); c*=1.-.1*smoothstep(.45,0.,f); }
          yel=cov(al-2.42,.07,ax)*jn; pm=max(cov(al-5.95,.07,ax),cov(al-9.55,.07,ax))*max(dash(s,9.,3.2,as),(d0<16.&&lat<0.||d1<16.&&lat>0.)?1.:0.)*jn; pm=max(pm,cov(al-13.15,.07,ax)*jn);
          float zb=max(step(.6,d0)*step(d0,3.5),step(.6,d1)*step(d1,3.5)); if(zb>0.){ float z=mod(lat+.55,1.1)-.55; pm=max(pm,cov(z,.29,ax)*step(al,14.7)); yel=0.; } if(d1>4.3&&d1<4.75&&lat>.2||d0>4.3&&d0<4.75&&lat<-.2)pm=max(pm,step(al,13.2));
          float gr=smoothstep(1.86,1.80,al)*m0, kb=smoothstep(2.12,2.06,al)*m0-gr; c=mix(c,vec3(.32,.315,.30)*(.7+.45*n1.r),max(kb,0.)); if(gr>0.){ c=mix(c,mix(vec3(.045,.085,.02),vec3(.085,.115,.03),n1.r)*(.6+.7*n0.r)*(.72+.5*dt.b),gr); wetK=mix(1.,.2,gr); rv+=.3*gr; } }
        else if(ty>10.5&&ty<11.5){ // slip ramp: one lane, one way
          float ax=aw.x, as=aw.y, f=abs(al-.82); c*=1.-.2*smoothstep(.5,.0,f); pm=cov(lat-4.05,.08,ax); yel=cov(lat+4.05,.08,ax)*(1.-fl); }
        else if(ty>25.5&&ty<26.5){ // parking bays: x along the row, y from the closed end
          c=mix(c,vec3(.085,.084,.082)*(.7+.5*n1.r),.35); pm=max(cov(mod(lat+1.35,2.7)-1.35,.05,aw.x),cov(s-.05,.05,aw.y))*.85; float oil=smoothstep(1.,.2,length(vec2((fract(lat/2.7)-.5)*2.7,s-2.4)))*step(.5,h21(floor(vec2(lat/2.7,n2.r*3.)))); c*=1.-.3*oil; }
        float wr=smoothstep(.28,.62,n0.r*.55+n1.r*.6)*.9+.1; wr=mix(wr,.82,smoothstep(20.,120.,dist)); c=mix(c,vec3(.60,.60,.57),pm*wr*.86); c=mix(c,vec3(.56,.36,.045),yel*wr*.9); R=clamp(mix(.94,.80,smoothstep(.3,.75,n1.r*.7+n2.r*.3))+(dt.b-.5)*.10*near+rv-.12*max(pm,yel),.34,1.);
        gRefl=.0;
      } else if(ty<10.){ float al=clamp((abs(lat)-4.)*.3,0.,1.); vec3 g=mix(vec3(.13,.105,.078),vec3(.085,.082,.045),smoothstep(.35,.7,n1.r)); c=g*(.6+.8*n0.r); R=.97; bump=.7; wetK=.3; }
      else if(ty<13.5){ vec2 q=vL/vec2(.19,.13); float rw=floor(q.y); q.x+=.5*mod(rw,2.)+.35*sin(rw*.7); vec2 f=abs(fract(q)-.5), qa=aw/vec2(.19,.13); float k=smoothstep(.9,.25,max(qa.x,qa.y)), hb=h21(vec2(floor(q.x),rw)), j=max(smoothstep(.36,.48,f.x),smoothstep(.34,.47,f.y)); c=mix(vec3(.105,.098,.09),vec3(.2,.185,.165),n1.r*.7+n0.r*.3)*(.86+.24*n2.r); c*=mix(1.,(.68+.6*hb)*(1.-.62*j),k); vec2 g=(fract(q)-.5)*k; dt.xy=.5+g*j*1.6; R=.78; bump=.9; wetK=.8; }
      else if(ty<20.5){ vec2 q=vL/1.5; vec2 f=abs(fract(q)-.5); vec2 a2=aw/1.5; float j=max(cov(.5-f.x,.012,a2.x),cov(.5-f.y,.012,a2.y)); c=mix(vec3(.27,.262,.245),vec3(.35,.34,.32),h21(floor(q)))*(.72+.45*n1.r)*(.86+.28*n0.r); c*=1.-.5*j; c*=1.-.35*smoothstep(.62,.8,n2.r*.4+n0.g*.35+n1.b*.35); R=.88; bump=.12; }
      else if(ty<21.5){ c=mix(vec3(.052,.098,.022),vec3(.092,.125,.032),n1.r)*(.66+.62*n0.r)*(.72+.5*dt.b); R=1.; bump=.55; wetK=.15; }
      else if(ty<22.5){ vec2 q=vL/vec2(2.4,1.2); q.x+=.5*mod(floor(q.y),2.); vec2 f=abs(fract(q)-.5); float j=max(cov(.5-f.x,.006,aw.x/2.4),cov(.5-f.y,.01,aw.y/1.2)); float hh=h21(floor(q)); c=mix(vec3(.225,.22,.21),vec3(.30,.29,.275),step(.72,hh)*.5+hh*.5)*(.82+.3*n1.r); c*=1.-.45*j; R=.55+.25*n1.r; bump=.06; gRefl=.05; }
      else if(ty<23.5){ vec2 q=vL/4.5; vec2 f=abs(fract(q)-.5); float j=max(cov(.5-f.x,.006,aw.x/4.5),cov(.5-f.y,.006,aw.y/4.5)); c=vec3(.235,.23,.215)*(.62+.6*n1.r)*(.85+.3*n0.r); c*=1.-.5*j; c*=1.-.4*smoothstep(.55,.75,n2.r*.5+n1.g*.5); R=.92; bump=.18; }
      else if(ty<24.5){ c=vec3(.30,.255,.19)*(.55+.55*dt.b+.3*n0.r); R=.97; bump=.8; wetK=.3; }
      else if(ty<25.5){ c=vec3(.33,.325,.31)*(.7+.45*n1.r)*(.85+.3*n0.r); float j=cov(fract(vL.x/2.)-.5,.006,aw.x/2.); c*=1.-.5*j; R=.86; bump=.12; }
      else if(ty<30.5){ c=vec3(.46,.47,.48)*(.8+.3*n1.r); Mt=.75; R=.42+.2*n0.r; bump=.0; c*=.82+.18*smoothstep(.0,.35,abs(vL.x-.5)); wetK=.3; }
      else if(ty<31.5){ c=vec3(.36,.35,.33)*(.62+.6*n1.r)*(.86+.28*n0.r); float j=cov(fract(vL.y/6.)-.5,.003,aw.y/6.); c*=1.-.6*j; R=.9; bump=.1; wetK=.5; }
      else if(ty<32.5){ c=vec3(.36,.055,.035)*(.8+.3*n1.r); R=.55; bump=0.; wetK=.3; }
      else if(ty<35.5){ c=vec3(.56,.57,.58)*(.8+.3*n1.r); R=.5; bump=0.; wetK=.3; vec3 lc=ty<33.5?vec3(.9,.95,1.):ty<34.5?vec3(.35,.6,1.):vec3(1.,.78,.5); E+=lc*uNight*(.022+.05*smoothstep(0.,1.,n1.g)*step(wP.y,400.)); }
      else if(ty<44.5){ vec2 q=vec2(vL.y*1.15,(vL.x*1.2+wP.y*.0)*2.6); q.x+=.5*mod(floor(q.y),2.)+n1.r; vec2 f=abs(fract(q)-.5); float hb=h21(floor(q)); float j=smoothstep(.36,.49,max(f.x,f.y)); c=mix(vec3(.19,.18,.165),vec3(.34,.325,.295),hb)*(.7+.5*n0.r)*(1.-.6*j); R=.95; bump=.6; wetK=.3; }
      else if(ty<45.5){ c=vec3(.33,.33,.34)*(.7+.45*n1.r); R=.85; bump=.05; float b=smoothstep(.5,.56,vL.x)*smoothstep(.76,.7,vL.x); vec3 lc=mix(vec3(.05,.22,1.),vec3(.5,.1,1.),smoothstep(-.4,.7,sin(vL.y*.012))); E+=lc*b*uNight*2.6; c=mix(c,lc*.3+.1,b); }
      else { c=vec3(.40,.40,.39)*(.66+.5*n1.r); R=.88; bump=.06; float rf=step(abs(mod(vL.y,8.)-4.),.09)*step(.5,vL.x)*step(vL.x,.72); vec3 rc=vec3(1.,.42,.05); c=mix(c,rc*.6,rf); E+=rc*rf*uNight*1.5; c*=1.-.35*smoothstep(.82,.9,vL.x)*0.; float j=cov(mod(vL.y,8.)-4.,.02,aw.y); c*=1.-.5*j; }
      vec3 gn2=normalize(vNormal); 
      if(uWet>.01){ float up=smoothstep(.8,.96,(gn2*mat3(viewMatrix)).y); pud=smoothstep(.47,.66,n2.b*.45+n1.b*.62)*uWet*wetK*up; c*=mix(1.,.5,uWet*min(wetK*1.4,1.)); R=mix(R,.42,uWet*wetK*.8); R=mix(R,.045,pud); }
      diffuseColor.rgb=c; vec2 bd=(dt.xy-.5)*bump*near*(1.-pud);
      if(uRain>.01&&pud>.02){ vec2 rp=xz*2.6; vec2 ic=floor(rp),fc=fract(rp)-.5; float th=h21(ic),tt=fract(uTime*1.3+th); vec2 o=vec2(h21(ic+7.),h21(ic+3.))-.5; float rl=length(fc-o*.5); bd+=normalize(fc-o*.5+1e-4)*sin((rl-tt*.5)*46.)*smoothstep(.09,.0,abs(rl-tt*.5))*(1.-tt)*.16*pud*uRain*smoothstep(45.,8.,dist); }`,
    fn: /* glsl */`{ vec3 wn=normalize(normal*mat3(viewMatrix)); if(wn.y>.6) wn=normalize(wn-vec3(bd.x,0.,bd.y)); normal=normalize(mat3(viewMatrix)*wn);
      float fr=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),5.); gRefl=max(gRefl*(.3+fr),(1.-smoothstep(.04,.62,R))*(.025+.97*fr)); if(R<.9)gRefl=max(gRefl,fr*.22*smoothstep(.95,.6,R)); }`,
    // wet streets mirror the city above them: sharp in the puddles, drawn out and soft on the damp asphalt between
    fe: /* glsl */`if(uMirY.y>.01&&uWet>.05){ float k=uMirY.y*max(pud,.5*uWet*min(wetK,1.))*smoothstep(1.,.15,abs(wP.y-uMirY.x)); if(k>.01){ vec4 m=uMirM*vec4(wP.x,uMirY.x,wP.z,1.); vec2 u=m.xy/m.w*.5+.5; vec3 vw=normalize(cameraPosition-wP); float sp=mix(.085,.004,pud), j=h21(gl_FragCoord.xy+mod(uFrame,64.)*3.7); vec3 r=vec3(0.); u+=bd*vec2(.05,.11)*max(uRain,.25)+(dt.xy-.5)*.02*(1.-pud); for(int i=0;i<4;i++){ float o=((float(i)+j)*.25-.5)*sp; r+=min(texture2D(tMir,clamp(u+vec2(o*.12*(mod(float(i),2.)*2.-1.),o),vec2(.002),vec2(.998))).rgb,vec3(6.)); } r*=.25;
      float f5=.03+.97*pow(1.-clamp(vw.y,0.,1.),5.); reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,r*f5*mix(.6,1.,pud),k); gRefl*=1.-k; } }`,
  });
}

// ------------------------------------------------------------------ facades with interior mapping
export function buildingMaterial(signs) {
  return std({ roughness: 0.85, metalness: 0 }, {
    uniforms: { tSign: { value: signs }, uNeon: G.uNeon }, vp: `attribute vec3 aX; attribute vec4 aA,aB; varying vec2 vF; flat varying vec3 vX; flat varying vec4 vA,vB;`, vm: `vF=uv; vX=aX; vA=aA; vB=aB;`,
    fp: /* glsl */`varying vec2 vF; flat varying vec3 vX; flat varying vec4 vA,vB; uniform sampler2D tSign; uniform float uNeon;
      float boxc(vec2 f,vec4 r,vec2 aa){ vec2 a=clamp((f-r.xy)/aa+.5,0.,1.),b=clamp((r.zw-f)/aa+.5,0.,1.); return a.x*a.y*b.x*b.y; }
      vec3 room(vec2 f,vec2 cell,vec2 dim,vec3 v,float seed,out float lit){ // v: tangent-space view ray, z into the room
        vec3 rd=vec3(v.xy/dim,v.z/5.5); vec3 p=vec3(f,0.); vec3 t3=(step(0.,rd)-p)/rd; float t=min(t3.x,min(t3.y,t3.z)); vec3 h=p+rd*t; float hs=h21(cell+seed*37.),h2=h21(cell*1.7+seed*11.);
        vec3 wall=mix(vec3(.50,.46,.40),mix(vec3(.38,.44,.48),vec3(.55,.50,.42),h2),step(.4,hs)); vec3 c; if(t==t3.y)c=rd.y>0.?vec3(.62):vec3(.22,.17,.13); else if(t==t3.z){ c=wall; float b=step(.12,h.y)*step(h.y,.5+.3*h2)*step(abs(h.x-.3-.4*hs),.18); c=mix(c,vec3(.10+.25*h2,.09+.1*hs,.09),b); } else c=wall*.82;
        lit=step(.62-.0*hs,hs); float cl=step(.55,h2)*step(f.y,1.)*step(1.-(.2+.8*hs*h2),f.y); c=mix(c*(.35+.65*(1.-h.z*.55)),vec3(.48,.45,.40),cl*.8); return c; }`,
    fm: /* glsl */`
      int ty=int(vX.y+.5); float seed=vB.x+vB.y*3.1, bw=vX.x, fh=vX.z; vec3 col=pow(vA.rgb,vec3(2.2)); vec2 f=fract(vF), cell=floor(vF), aa=fwidth(vF)*1.2+1e-5; float px=max(aa.x,aa.y); float dist=distance(wP,cameraPosition);
      vec3 gN=normalize(vNormal), wN=normalize(gN*mat3(viewMatrix)); vec4 n1=texture2D(tNoise,(abs(wN.x)>abs(wN.z)?wP.zy:abs(wN.y)>.7?wP.xz:wP.xy)*.05), n0=texture2D(tNoise,(abs(wN.x)>abs(wN.z)?wP.zy:abs(wN.y)>.7?wP.xz:wP.xy)*.37); float fade=smoothstep(.55,.16,px);
      vec3 up=vec3(0.,1.,0.), tg=normalize(cross(up,wN)+1e-5), vd=normalize(wP-cameraPosition); vec3 tv=vec3(dot(vd,tg),vd.y,max(-dot(vd,wN),.02)); vec2 nd=vec2(0.); float win=0., gls=0.; vec3 gt=vec3(.04,.055,.065); float hm=vF.y*fh; float open=0.; float lvl=0.;
      vec3 c=col*(.80+.34*n1.r)*(.90+.2*n0.r); R=.9; float grime=1.-.22*smoothstep(.45,.8,n1.b*.7+n0.r*.3);
      vec4 wr=vec4(0.); float mul=0.;
      if(ty==1){ wr=vec4(.0,.0,1.,1.); gls=1.; float fr=max(1.-boxc(f,vec4(.045/ (bw*.62),.02,1.-.045/(bw*.62),.985),aa),0.); float sp=1.-smoothstep(.2,.2+aa.y,f.y); float dk=h21(cell+seed*3.); win=1.-fr; gt=col*(.75+.3*dk); lvl=1.; c=mix(col*.55+.05,vec3(.32),.35*fract(seed*7.)); R=.38; Mt=.35; mul=sp; nd+=(vec2(h21(cell+3.),h21(cell+9.))-.5)*.022*fade; }
      else if(ty==2){ wr=vec4(.24,.17,.76,.83); float w=boxc(f,wr,aa); win=w; float pil=smoothstep(.10,.07,min(f.x,1.-f.x)); c*=1.+.07*pil; float j=max(clamp((.02-abs(fract(f.y*4.)-.5)*0.-.0)*0.,0.,1.),0.); float sill=boxc(f,vec4(.2,.12,.8,.17),aa); c*=1.+.22*sill; float course=1.-smoothstep(.0,.018+aa.y,abs(f.y-.96)); c*=1.-.28*course*fade; R=.92; }
      else if(ty==3){ wr=vec4(.26,.2,.74,.8); float w=boxc(f,wr,aa); win=w; vec2 b=vF*vec2(bw,fh)/vec2(.23,.076); float rw=floor(b.y); b.x+=.5*mod(rw,2.); vec2 bf=fract(b); vec2 ba=fwidth(b); float bk=smoothstep(.7,.2,max(ba.x,ba.y)); float mo=max(step(bf.x,.07),step(bf.y,.16)); float hb=h21(vec2(floor(b.x),rw)); c*=mix(1.,mix(.78+.4*hb,1.55,mo*.45),bk); float lin=boxc(f,vec4(.22,.8,.78,.87),aa)+boxc(f,vec4(.22,.14,.78,.2),aa); c=mix(c,vec3(.36,.33,.28)*(.8+.3*n0.r),lin); R=.93; }
      else if(ty==4){ wr=vec4(.1,.06,.9,.84); float w=boxc(f,wr,aa); win=w; float mb=1.-smoothstep(.006+aa.x*.5,.012+aa.x,abs(f.x-.5)); win*=1.-mb; c=mix(c,vec3(.03),w*mb); float slab=1.-smoothstep(.0,.02+aa.y,abs(f.y-.95)); c*=1.-.15*slab*fade; R=.86; }
      else if(ty==5){ wr=vec4(.05,.1,.95,.70); float w=boxc(f,wr,aa); float sg=boxc(f,vec4(.03,.755,.97,.93),aa); float hs=h21(cell+seed*5.); win=w; c=mix(c*.62,vec3(.04,.042,.045),.55); vec3 sc=.5+.5*cos(6.283*(hs+vec3(0.,.33,.67))); sc=mix(sc,vec3(dot(sc,vec3(.33))),.35); vec3 sb=mix(sc*.35,vec3(.05),step(.6,fract(hs*7.))); c=mix(c,sb,sg); vec2 su=clamp((f-vec2(.03,.755))/vec2(.94,.175),.004,.996); float ix=floor(hs*64.), ro=floor(ix*.5); vec3 st=textureGrad(tSign,vec2((su.x+ix-ro*2.)*.5,1.-(ro+1.-su.y)/32.),dFdx(vF)*vec2(.532,.1786),dFdy(vF)*vec2(.532,.1786)).rgb; c=mix(c,st*.8,sg); E+=st*sg*uNight*1.1*step(.22,fract(hs*5.3)); float mf=1.-smoothstep(.004+aa.x*.5,.01+aa.x,abs(f.x-.5)); win*=1.-mf; R=.6; lvl=2.; }
      else if(ty==6){ c=col*(.55+.5*n1.r)*(.8+.4*n0.r); c*=1.-.4*smoothstep(.55,.7,n1.b); R=.97; }
      else if(ty==7){ vec2 q=vF/vec2(.3,.34); float rw=floor(q.y); vec2 qf=vec2(fract(q.x),fract(q.y)); vec2 qa=fwidth(q); float k=smoothstep(.8,.25,max(qa.x,qa.y)); float hb=h21(vec2(floor(q.x),rw)); c=col*(.75+.45*n1.r)*mix(1.,(.8+.35*hb)*(.6+.5*qf.y),k); nd+=vec2((qf.x-.5)*.5,.12)*k; R=.88; }
      else if(ty==8){ vec2 g=vF; wr=vec4(.27,.3,.73,.78); float has=step(.32,h21(cell+seed*9.)+step(1.,0.)); float w=boxc(f,wr,aa)*has; win=w; float fr=boxc(f,vec4(.235,.265,.765,.82),aa)*has; float b=fract(vF.y*fh/.17); float bk=smoothstep(.09,.02,aa.y*fh); c*=mix(1.,.80+.26*smoothstep(0.,.25,b),bk); c=mix(c,vec3(.72,.71,.68),fr); float m2=max(1.-smoothstep(.008,.014+aa.x,abs(f.x-.5)),1.-smoothstep(.008,.014+aa.y,abs(f.y-.54))); win*=1.-m2; R=.8; lvl=3.; }
      else if(ty==9){ float q=vF.x*bw/.24; float w=fwidth(q); float k=smoothstep(.7,.2,w); float a=fract(q)*6.283; nd.x+=cos(a)*.5*k; c=col*(.72+.35*n1.r)*mix(1.,.86+.2*sin(a),k); c=mix(c,vec3(.12,.05,.025),smoothstep(.6,.86,n1.b*.6+n0.r*.45)*.55); Mt=.25; R=.55+.3*n1.r; }
      else if(ty==10){ wr=vec4(.02,.34,.98,.86); float w=boxc(f,wr,aa); open=w; c*=1.; }
      else if(ty==11){ c=col*(.8+.3*n1.r); R=.82; }
      else if(ty==12){ float w=boxc(fract(vF),vec4(.04,.12,.96,.88),aa); vec2 q=vec2(vF.x*9.+seed*17.,vF.y); float gl=step(.42,h21(vec2(floor(q.x),seed*31.)))*boxc(vec2(fract(q.x),f.y),vec4(.14,.26,.86,.74),aa*vec2(9.,1.)); c=mix(vec3(.03),col*.5,w*.6); E+=(col*1.2+.02)*gl*mix(.6,4.5,uNight)+col*w*.5*uNight; R=.4; }
      else if(ty==13){ float st=step(.5,fract(vF.x*2.5)); c=mix(col,vec3(.62,.6,.56),st*.75)*(.85+.25*n0.r); R=.95; }
      else if(ty==14){ float q=vF.y*fh/.5; float k=smoothstep(.6,.2,fwidth(q)); nd.y+=(fract(q)-.5)*.35*k; c=col*(.75+.3*n1.r)*mix(1.,.86+.2*smoothstep(.0,.12,fract(q)),k); R=.7; }
      else if(ty==15){ float bar=boxc(vec2(fract(vF.x),.5),vec4(.36,0.,.64,1.),vec2(aa.x,1.)); float top=step(.93,vF.y); if(px<.6&&max(bar,top)<.5)discard; if(px>=.6&&mod(floor(gl_FragCoord.x)+floor(gl_FragCoord.y),2.)>.5)discard; c=col; Mt=.6; R=.5; }
      else if(ty>=100){ vec2 b=wP.xy/vec2(.23,.076); c=col*(.8+.3*n0.r); R=.95; }
      if(ty>1&&ty!=5&&ty!=12&&ty!=15&&abs(wN.y)<.7){ vec2 wq=abs(wN.x)>abs(wN.z)?wP.zy:wP.xy; vec4 ws=texture2D(tNoise,vec2(wq.x*.62,wq.y*.026)), wb=texture2D(tNoise,wq*.0125); float st=smoothstep(.50,.80,ws.r*.8+n1.b*.2); c*=1.-.24*st; c*=mix(vec3(.88,.91,.95),vec3(1.09,1.03,.95),smoothstep(.25,.75,wb.r)); R=clamp(R-.16*st+(n0.r-.5)*.16,.25,1.); c*=1.-.3*smoothstep(1.2,.0,hm+.5*n0.r)*step(vF.y,1.)*step(1.5,float(ty)); }
      c*=grime; float ao=1.; if(ty<6||ty==8||ty==10){ ao=mix(.62,1.,smoothstep(0.,14.,wP.y-uCam.y*0.-0.)); ao=1.; ao*=.74+.26*smoothstep(-.2,1.4,hm); }
      if(win>.001||open>.001){
        vec2 rs=max(wr.zw-wr.xy,1e-3); vec2 rf=clamp((f-wr.xy)/rs,.001,.999); if(ty==1){rf=clamp(f,.001,.999);} float lit; float grp=ty==1?floor(cell.x/3.):cell.x; vec2 cid=vec2(grp,cell.y); vec2 rr=ty==1?vec2(fract(vF.x/3.),rf.y):rf; vec2 dm=ty==1?vec2(bw*3.,fh):rs*vec2(bw,fh);
        vec3 rc=room(rr,cid,dm,tv,seed,lit); float hn=h21(cid*1.31+seed*53.); float occ=ty==5?step(.12,hn):step(ty==1?.52:.55,hn)*step(h21(vec2(cell.y,seed*91.)),.8); vec3 warm=mix(vec3(1.,.72,.42),vec3(.85,.93,1.),ty==1?step(.35,hn*1.7-.5):step(.86,hn)); if(ty==5)warm=mix(vec3(1.,.84,.62),vec3(.9,.95,1.),step(.6,hn));
        float day=(1.-uNight); vec3 it=rc*(day*.42*mix(.35,1.,fade)); float nl=occ*uNight*(ty==5?.52:.46)*(.45+.85*h21(cid+5.)); it+=rc*warm*nl*mix(.7,1.,fade)+warm*nl*.05;
        if(ty==10){ c=mix(c,vec3(.03),open); E+=vec3(.9,.95,1.)*.10*open*uNight*(1.-rf.y*.3); E+=vec3(.05)*open*day*.4; }
        else { float edge=smoothstep(0.,.07,min(rf.x,1.-rf.x))*smoothstep(0.,.09,1.-rf.y); float sh=mix(1.,.45+.55*edge,fade*step(1.5,float(ty))); vec3 gc=ty==1?gt*.55:vec3(.018,.022,.026); float tr=ty==1?.38:ty==5?.95:.72; if(ty==1){ tr*=1.-mul; } c=mix(c,gc*sh,win); E+=it*win*tr*sh; R=mix(R,ty==1?.07:.09,win); Mt=mix(Mt,ty==1?.62:.0,win); if(ty!=1)gls=win*.55; }
      }
      // Light shows on tall glass towers: running waves, upright lines or bands, one colour per building
      if(ty==1&&uNeon*uNight>.01){ float pick=fract(seed*7.31), md=fract(seed*13.7); if(pick<.62){ float hq=fract(seed*3.17)*6.; vec3 nc=hq<1.?vec3(.04,.42,1.):hq<2.?vec3(1.,.07,.42):hq<3.?vec3(.36,.1,1.):hq<4.?vec3(1.,.42,.07):hq<5.?vec3(.75,.88,1.):vec3(.04,.8,.72); float far=smoothstep(.35,.9,px), m; if(md<.4)m=mix(mul,.2,far)*(.15+.85*smoothstep(-.2,.9,sin(cell.y*.32-uTime*1.1+seed*9.))); else if(md<.72)m=mix((1.-smoothstep(.05,.05+aa.x,abs(f.x-.06)))*step(mod(cell.x,3.),.5),.05,far)*1.7; else m=mix(mul*step(mod(cell.y,5.),.5),.04,far)*1.8; E+=nc*m*uNeon*uNight*1.15*smoothstep(12.,30.,hm); } }
      diffuseColor.rgb=c*ao; diffuseColor.rgb*=mix(1.,.78,uWet*.6*(1.-win)); vec3 wn3=normalize(wN+tg*nd.x*fade+up*nd.y*fade);`,
    fn: /* glsl */`normal=normalize(mat3(viewMatrix)*wn3); { float fr=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),5.); gRefl=win*mix(.05,.9,fr)*step(R,.2)*.9; if(ty==1)gRefl=max(gRefl,win*.35); }`,
    // Glass picks up extra sky reflection beyond the dielectric default
    fe: `if(gls>0.) reflectedLight.indirectSpecular += radiance*win*gls*(ty==1?.10:.13);`,
  });
}

// ------------------------------------------------------------------ water
export function waterMaterial(water) {
  return std({ roughness: 0.06, metalness: 0, color: 0x061a22, gid: 0.66 }, {
    uniforms: { tWater: { value: water }, uLevel: { value: 0 } }, vp: LANDFN, fp: LANDFN + `uniform sampler2D tWater,tMir; uniform mat4 uMirM; uniform vec2 uMirY; uniform float uLevel;`,
    fm: /* glsl */`
      vec2 xz=wP.xz; float dist=distance(wP,cameraPosition); float dep=uLevel-hAt(xz); if(abs(xz.x)>5100.||xz.y<-5100.||xz.y>(uFold>.5?${ISLE.z1 - 20}.:5100.))dep=60.; float t=uTime;
      vec2 a=texture2D(tWater,xz*.021+vec2(t*.011,t*.006)).xy-.5, b=texture2D(tWater,xz*.057-vec2(t*.013,-t*.017)).xy-.5, c2=texture2D(tWater,xz*.0043+vec2(-t*.0021,t*.0016)).xy-.5, e=texture2D(tWater,xz*.23+vec2(t*.05,t*.03)).xy-.5; float k=mix(.35,1.,smoothstep(0.,9.,dep))*(uLevel>1.?.4:1.);
      vec2 wv=(a*.55+b*.38+c2*.75+e*.18*smoothstep(90.,10.,dist))*k*mix(1.,.42,smoothstep(150.,2600.,dist))*(.75+.6*uRain); vec3 wn2=normalize(vec3(-wv.x,1.,-wv.y));
      vec3 deep=vec3(.006,.030,.042), sh=uLevel>1.?vec3(.020,.052,.046):vec3(.045,.17,.16); vec3 c=mix(sh,deep,smoothstep(0.,11.,dep)); c=mix(vec3(.30,.27,.19),c,smoothstep(-.1,1.6,dep));
      float fo=texture2D(tNoise,xz*.06+wv*.1+vec2(t*.01)).r; float swash=dep+.55*sin(t*.55+xz.x*.02+xz.y*.017)+.3*(fo-.5); float foam=smoothstep(.95,.25,swash)*smoothstep(.38,.62,fo+.22*smoothstep(.7,.0,swash)); float br=smoothstep(.12,.0,abs(fract(dep*.16-t*.09+fo*.3)-.5)-.02)*smoothstep(5.5,1.4,dep)*smoothstep(.2,1.2,dep)*(uLevel>1.?0.:1.); foam=max(foam,br*smoothstep(.45,.7,fo)*.7); foam*=uLevel>1.?.25:1.; c=mix(c,vec3(.72,.76,.78),clamp(foam,0.,1.)); diffuseColor.rgb=c; R=mix(mix(.05,.16,smoothstep(200.,3000.,dist)),.8,foam); if(dep<-.6)discard;`,
    fn: `normal=normalize(mat3(viewMatrix)*wn2); { float fr=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),5.); gRefl=(1.-clamp(foam,0.,1.))*(.03+.97*fr); }`,
    // the mirrored picture, pulled about by the ripples and stretched towards the viewer as on real water
    fe: /* glsl */`if(uLevel>1.)reflectedLight.indirectSpecular*=.5; if(uMirY.y>.01&&abs(uLevel-uMirY.x)<.3){ vec4 m=uMirM*vec4(wP.x,uLevel,wP.z,1.); vec2 u=m.xy/m.w*.5+.5; vec3 vw=cameraPosition-wP; float D=length(vw); vw/=D; vec2 fw=normalize(vw.xz+1e-5),tl=vec2(dot(wn2.xz,vec2(-fw.y,fw.x))*(.10+.5*vw.y),dot(wn2.xz,fw)); vec2 of=tl*vec2(.55,.8)*mix(1.,.45,smoothstep(60.,900.,D)); float j=h21(gl_FragCoord.xy+mod(uFrame,64.)*3.7); vec3 r=vec3(0.); for(int i=0;i<4;i++){ vec2 q=u+of*(.35+.4*(float(i)+j)); r+=texture2D(tMir,clamp(q,vec2(.002),vec2(.998))).rgb; } r*=.25;
      float nv=clamp(dot(wn2,vw),.03,1.),f5=.02+.98*pow(1.-nv,4.4); reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,r*f5*(1.-clamp(foam,0.,1.)),uMirY.y); gRefl*=1.-uMirY.y; }`,
  });
}
