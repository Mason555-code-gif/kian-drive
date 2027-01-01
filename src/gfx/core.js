// Global shader patches: MRT G-buffer output, cascaded sun shadows, cloud shadows, street-light field.
import * as THREE from 'three';

// Uniform objects shared by reference across every world material.
export const G = {
  uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3) }, uNight: { value: 0 }, uWet: { value: 0 }, uRain: { value: 0 },
  tNoise: { value: null }, tDetail: { value: null }, uCloud: { value: new THREE.Vector4(0.45, 0, 0, 1) },
  tLamp: { value: null }, uLamp: { value: new THREE.Vector4(0, 0, 512, 0) },
  tProbe: { value: null }, uProbeOn: { value: 0 }, uFrame: { value: 0 }, uSkyAmb: { value: 1 }, uCam: { value: new THREE.Vector3() },
  tHeight: { value: null }, tBio: { value: null }, tLand: { value: null }, uTint: { value: new THREE.Vector4(1, 1, 1, 0) }, uTown: { value: 0.55 }, uFold: { value: 0 }, uGlow: { value: new THREE.Vector3() }, uNeon: { value: 0.3 },
  uSoft: { value: 0 }, uSSS: { value: 1 }, uUg: { value: new THREE.Vector4(0, 0, 0, 0) }, uUgS: { value: new THREE.Vector4(0.9, 0.9, 0.7, 0.12) }, uUgZ: { value: new THREE.Vector2(2, -2) }, uUgM: { value: new THREE.Matrix4() },
  tMir: { value: null }, uMirM: { value: new THREE.Matrix4() }, uMirY: { value: new THREE.Vector2() },
};
export const COMMON = /* glsl */`
uniform float uTime, uNight, uWet, uRain, uFrame, uSoft, uSSS; uniform vec3 uSunDir, uCam; uniform vec4 uCloud, uLamp, uUg, uUgS; uniform vec2 uUgZ; uniform mat4 uUgM; uniform sampler2D tNoise, tDetail, tLamp;
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
`;
const FRAG_COMMON = COMMON + /* glsl */`
layout(location=1) out highp vec4 gBuf;
vec2 octWrap(vec2 v){ return (1.-abs(v.yx))*vec2(v.x>=0.?1.:-1., v.y>=0.?1.:-1.); }
vec2 octEnc(vec3 n){ n/=abs(n.x)+abs(n.y)+abs(n.z); n.xy=n.z>=0.?n.xy:octWrap(n.xy); return n.xy*.5+.5; }
float gRefl=0.;
#ifndef GID
#define GID 0.
#endif
// Underglow: four tubes of light under the car's edges (left and right between the wheels, front and back under the bumpers), shining down and outwards on whatever is there.
// uUg: colour and on/off; uUgM: world to car; uUgS: where the side tubes are, half their length, half the width of the other two, and the height of all; uUgZ: where the front and back ones are.
float ugTube(vec3 p, vec3 n, vec3 a, vec3 b){ vec3 ab=b-a; float t=dot(p-a,ab)/dot(ab,ab), e=max(max(-t,t-1.),0.)*length(ab); vec3 q=a+ab*clamp(t,0.,1.)-p; float d=length(q)+1e-4; return clamp(dot(n,q)/d*1.08-.02,0.,1.)*clamp(.42+q.y/d*1.3,0.,1.)/((d+.05)*(1.+e*3.)); }
vec3 underglow(vec3 w, vec3 n){
  vec3 p=(uUgM*vec4(w,1.)).xyz; if(abs(p.x)>3.2||abs(p.z)>5.2||abs(p.y)>2.6)return vec3(0.); n=mat3(uUgM)*n; float h=uUgS.w;
  float s=ugTube(p,n,vec3(uUgS.x,h,-uUgS.y),vec3(uUgS.x,h,uUgS.y))+ugTube(p,n,vec3(-uUgS.x,h,-uUgS.y),vec3(-uUgS.x,h,uUgS.y))+.8*ugTube(p,n,vec3(-uUgS.z,h,uUgZ.x),vec3(uUgS.z,h,uUgZ.x))+.8*ugTube(p,n,vec3(-uUgS.z,h,uUgZ.y),vec3(uUgS.z,h,uUgZ.y));
  // light that has already bounced between the road and the floor of the car
  vec2 o=max(abs(vec2(p.x,p.z-.5*(uUgZ.x+uUgZ.y)))-vec2(uUgS.x,.5*(uUgZ.x-uUgZ.y)),0.); s+=.42*exp(-2.3*length(o)-2.4*max(p.y,0.))*(.55+.45*n.y);
  s*=smoothstep(3.2,1.6,abs(p.x))*smoothstep(5.2,3.6,abs(p.z)); return (uUg.rgb+.05*max(uUg.r,max(uUg.g,uUg.b)))*s;
}
float cloudShadow(vec2 xz){ vec2 p=xz*.00016+uCloud.yz; float c=texture2D(tNoise,p).b*.62+texture2D(tNoise,p*3.7+.3).b*.38; return 1.-smoothstep(.62-uCloud.x*.32,.86-uCloud.x*.32,c)*.72*uCloud.w; }
`;

export function installChunks() {
  const C = THREE.ShaderChunk;
  // Skylight in shade reads too blue once exposed; pull it toward neutral.
  C.envmap_physical_pars_fragment = C.envmap_physical_pars_fragment.replace('return PI * envMapColor.rgb * envMapIntensity;', 'vec3 ec=envMapColor.rgb; ec=mix(ec,vec3(dot(ec,vec3(.3,.5,.2)))*vec3(1.05,1.,.93),.5); return PI * ec * envMapIntensity;');
  C.dithering_pars_fragment += FRAG_COMMON;
  C.dithering_fragment += /* glsl */`
  #ifdef OPAQUE
    #ifdef STANDARD
      gBuf = vec4(octEnc(normal), clamp(gRefl,0.,1.), GID);
    #else
      gBuf = vec4(.5,.5,0.,GID);
    #endif
  #else
    gBuf = vec4(0.);
  #endif
  `;
  // One sun, N cascades.
  const src = C.lights_fragment_begin, a = src.indexOf('#if ( NUM_DIR_LIGHTS > 0 )'), b = src.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
  C.lights_fragment_begin = src.slice(0, a) + /* glsl */`
  vec3 wPos = cameraPosition + (-vViewPosition) * mat3(viewMatrix);
  #if NUM_DIR_LIGHTS > 0
    getDirectionalLightInfo( directionalLights[0], directLight );
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      // surfaces turned away from the sun get no sunlight anyway: no need to look up its shadow (leaves, grass and snow let light through, so they always do)
      #ifdef THIN
      if ( receiveShadow ) directLight.color *= sunShadow();
      #else
      if ( receiveShadow && dot( geometryNormal, directLight.direction ) > -.03 ) directLight.color *= sunShadow();
      #endif
    #endif
    directLight.color *= cloudShadow( wPos.xz + uSunDir.xz * ((900.-wPos.y)/max(uSunDir.y,.12)) );
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  #endif
  ` + src.slice(b).replace('vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );', /* glsl */`
  vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );
  if ( uLamp.w > 0.001 ) {
    vec2 luv = (wPos.xz-uLamp.xy)/uLamp.z+.5;
    if ( luv.x>0. && luv.y>0. && luv.x<1. && luv.y<1. ) {
      vec4 lf = texture2D( tLamp, luv ); float lum = dot(lf.rgb, vec3(.333))+1e-4;
      float dy = wPos.y - lf.a/lum; vec3 wn = normalize(geometryNormal*mat3(viewMatrix));
      float edge = smoothstep(.5,.42,max(abs(luv.x-.5),abs(luv.y-.5)));
      irradiance += lf.rgb * uLamp.w * edge * (dy>0.? exp(-dy*dy*.022) : exp(dy*.5)) * (.42+.58*clamp(wn.y+.15,0.,1.));
    }
  }
  #ifndef CARSKIN
  if ( uUg.w > .5 ) irradiance += underglow( wPos, normalize(geometryNormal*mat3(viewMatrix)) );
  #endif`);
  C.shadowmap_pars_fragment += /* glsl */`
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  float csTap( sampler2DShadow m, vec3 c, float r ){
    float phi = fract( 52.9829189 * fract( dot( gl_FragCoord.xy + 5.588238*mod(uFrame,64.), vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.2831853, s = 0.;
    for ( int i=0; i<5; i++ ) s += texture( m, vec3( c.xy + vogelDiskSample( i, 5, phi ) * r, c.z ) );
    return s*.2;
  }
  // Contact-hardening: three probes held ever closer to the sun tell how far away the blocker is, and the penumbra widens with that distance.
  float csSoft( sampler2DShadow m, vec3 c, float bias, float W, float base ){
    float phi = fract( 52.9829189 * fract( dot( gl_FragCoord.xy + 5.588238*mod(uFrame,64.), vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.2831853, z = c.z+bias, t = sign(bias)/1399., s = 0.;
    float a = 1.-texture( m, vec3( c.xy + vogelDiskSample( 0, 3, phi )*.35/W, z+t*1.5 ) ), b = 1.-texture( m, vec3( c.xy + vogelDiskSample( 1, 3, phi )*.6/W, z+t*8. ) ), d = 1.-texture( m, vec3( c.xy + vogelDiskSample( 2, 3, phi )*1.1/W, z+t*32. ) );
    float r = clamp( base + max( a*.06, max( b*.32, d*1.15 ) ), base, 1.35 )/W;
    for ( int i=6; i<10; i++ ) s += texture( m, vec3( c.xy + vogelDiskSample( i, 10, phi ) * r, z ) );
    if ( s > 3.999 && a+b+d < .001 ) return 1.; // open sunlight: nothing near the ray and all of the outer ring lit
    for ( int i=0; i<6; i++ ) s += texture( m, vec3( c.xy + vogelDiskSample( i, 10, phi ) * r, z ) );
    return s*.1;
  }
  float sunShadow(){
    float d0 = fract( 52.98 * fract( dot( gl_FragCoord.xy + 3.7*mod(uFrame,32.), vec2( 0.06711, 0.00584 ) ) ) )*.05;
    vec3 c = vDirectionalShadowCoord[0].xyz; vec2 e = abs(c.xy-.5);
    if ( max(e.x,e.y) < .49-d0 && c.z<1. && c.z>0. ) return uSoft>.5 ? csSoft( directionalShadowMap[0], c, directionalLightShadows[0].shadowBias, 30., .025 ) : csTap( directionalShadowMap[0], vec3(c.xy,c.z+directionalLightShadows[0].shadowBias), .0011 );
    #if NUM_DIR_LIGHT_SHADOWS > 1
    c = vDirectionalShadowCoord[1].xyz; e = abs(c.xy-.5);
    if ( max(e.x,e.y) < .49-d0 && c.z<1. && c.z>0. ) return uSoft>.5 ? csSoft( directionalShadowMap[1], c, directionalLightShadows[1].shadowBias, 124., .08 ) : csTap( directionalShadowMap[1], vec3(c.xy,c.z+directionalLightShadows[1].shadowBias), .0008 );
    #endif
    #if NUM_DIR_LIGHT_SHADOWS > 2
    c = vDirectionalShadowCoord[2].xyz; e = abs(c.xy-.5);
    if ( max(e.x,e.y) < .49 && c.z<1. && c.z>0. ) { float f = smoothstep(.49,.4,max(e.x,e.y)); return mix(1., csTap( directionalShadowMap[2], vec3(c.xy,c.z+directionalLightShadows[2].shadowBias), .0008 ), f ); }
    #endif
    return 1.;
  }
  #endif
  `;
}

let pid = 0;
// Build a PBR material from GLSL snippets. fm sets diffuseColor / R / Mt / E, fn may bend `normal`.
export function std(opts, p = {}) {
  const phys = p.phys, { gid, ...o } = opts, m = phys ? new THREE.MeshPhysicalMaterial(o) : new THREE.MeshStandardMaterial(o), key = p.key || 'p' + pid++;
  if (gid || p.defines || p.thin) m.defines = { ...m.defines, ...(p.thin ? { THIN: 1 } : {}), ...(gid ? { GID: gid.toFixed(6) } : {}), ...(p.defines || {}) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, G, p.uniforms || {}); m.userData.shader = s;
    let v = s.vertexShader, f = s.fragmentShader;
    if (p.noFlip) f = f.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
    v = v.replace('#include <common>', '#include <common>\n' + COMMON + (p.vp || ''));
    if (p.vn) v = v.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + p.vn);
    v = v.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (p.vm || ''));
    if (p.ve) v = v.replace('#include <fog_vertex>', '#include <fog_vertex>\n' + p.ve);
    f = f.replace('#include <dithering_pars_fragment>', '#include <dithering_pars_fragment>\n' + (p.fp || ''));
    f = f.replace('#include <map_fragment>', '#include <map_fragment>\nfloat R=roughness, Mt=metalness; vec3 E=vec3(0.);\nvec3 wP = cameraPosition + (-vViewPosition) * mat3(viewMatrix);\n' + (p.fm || ''));
    f = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = R;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = Mt;');
    f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (p.fn || ''));
    f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += E;');
    f = f.replace('#include <aomap_fragment>', (p.fe || '') + '\n');
    if (p.sub) for (const [a, b] of p.sub) { f = f.replace(a, b); v = v.replace(a, b); }
    s.vertexShader = v; s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => key; return m;
}
// Matching depth-only material for shadow casting when the vertex stage moves things around.
export function depthMat(p = {}) {
  const m = new THREE.MeshDepthMaterial({ side: p.side ?? THREE.DoubleSide }), key = 'd' + pid++;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, G, p.uniforms || {});
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + COMMON + (p.vp || '')).replace('#include <begin_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);\n' + (p.vn || '') + '#include <begin_vertex>\n' + (p.vm || ''));
    if (p.fm) s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + COMMON + (p.fp || '')).replace('#include <map_fragment>', '#include <map_fragment>\n' + p.fm);
  };
  m.customProgramCacheKey = () => key; return m;
}
// Turns a transferred Geo into a BufferGeometry (interleaved position/uv/extras).
export function geom(g) {
  const b = new THREE.BufferGeometry(), s = g.s || 8, I = new THREE.InterleavedBuffer(g.v, s);
  b.setAttribute('position', new THREE.InterleavedBufferAttribute(I, 3, 0)); b.setAttribute('uv', new THREE.InterleavedBufferAttribute(I, 2, 3)); if (s > 5) b.setAttribute('aX', new THREE.InterleavedBufferAttribute(I, 3, 5));
  b.setAttribute('normal', new THREE.BufferAttribute(g.n, 4, true)); b.setAttribute('aA', new THREE.BufferAttribute(g.a, 4, true)); b.setAttribute('aB', new THREE.BufferAttribute(g.b, 4, true));
  b.setIndex(new THREE.BufferAttribute(g.i, 1)); b.computeBoundingSphere(); return b;
}

// Let the browser draw and listen for a moment between two heavy steps
export const breath = () => new Promise((ok) => { requestAnimationFrame(() => setTimeout(ok, 0)); setTimeout(ok, 60); });

// ------------------------------------------------------------------ fullscreen passes
const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(tri); quad.frustumCulled = false; const qs = new THREE.Scene(); qs.add(quad); qs.matrixWorldAutoUpdate = false;
export class Pass {
  constructor(frag, uniforms, defines = {}) {
    this.m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, defines, depthTest: false, depthWrite: false, vertexShader: 'out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'precision highp float; precision highp sampler2D; in vec2 vUv; layout(location=0) out vec4 o;\n' + frag });
    this.u = uniforms;
  }
  render(r, target) { quad.material = this.m; r.setRenderTarget(target); r.render(qs, cam); }
  // Compile in the background, for the kind of target it will draw to
  ahead(r, target) { quad.material = this.m; r.setRenderTarget(target); return r.compileAsync(qs, cam); }
}
export const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...o });
