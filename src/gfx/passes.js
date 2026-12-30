// Which picture is being drawn right now, and lists of what that picture really needs. Every frame is several pictures: the view itself, one or more sun shadow maps, a face of the
// reflection cube, and now and then the mirror. Without this each of them would draw every tree, car and person around the player, wherever it points.
import * as THREE from 'three';
export const VIEW = 0, SUN0 = 1, SUN1 = 2, SUN2 = 3, CUBE = 4, MIRROR = 5;
export const PASS = { id: VIEW };
const M = new THREE.Matrix4(), F = new THREE.Frustum(), P = new Float32Array(24);
// The six planes of a camera, as numbers
export function planes(cam, out = P) { M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); F.setFromProjectionMatrix(M, THREE.WebGLCoordinateSystem, cam.reversedDepth); for (let i = 0; i < 6; i++) { const p = F.planes[i]; out[i * 4] = p.normal.x; out[i * 4 + 1] = p.normal.y; out[i * 4 + 2] = p.normal.z; out[i * 4 + 3] = p.constant; } return out; }
// 0 outside, 1 cut by the edge, 2 inside
export function ball(p, x, y, z, r, n = 24) { let k = 2; for (let i = 0; i < n; i += 4) { const d = p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3]; if (d < -r) return 0; if (d < r) k = 1; } return k; }

// Instanced things. The full list stays in `src`, which is never drawn itself; each picture gets its own short copy.
const LIST = [], TILES = []; // TILES: the shared street and building buffers (arena.js), which cull themselves
export const stage = (a) => { TILES.push(a); }, onStage = (a) => { let q = a.root; while (q.parent && q.visible) q = q.parent; return q.isScene && q.visible; };
class Copy {
  constructor(src, shadow) {
    const g = new THREE.BufferGeometry(), s = src.geometry; g.setIndex(s.index); this.at = []; for (const k in s.attributes) { const a = s.attributes[k]; if (!a.isInstancedBufferAttribute) g.setAttribute(k, a); else { const b = new THREE.InstancedBufferAttribute(new Float32Array(a.array.length), a.itemSize); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); this.at.push([a, b]); } }
    const m = (this.m = new THREE.InstancedMesh(g, src.material, src.instanceMatrix.count)); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.at.push([src.instanceMatrix, m.instanceMatrix]); m.frustumCulled = false; m.matrixAutoUpdate = false; m.castShadow = shadow; m.receiveShadow = src.receiveShadow; m.count = 0; m.visible = false; m.renderOrder = src.renderOrder; if (src.customDepthMaterial) m.customDepthMaterial = src.customDepthMaterial; src.parent.add(m); this.idx = new Int32Array(src.instanceMatrix.count).fill(-1); this.n = 0; this.v = -1;
  }
  // Copy across the ones that pass the test. Nothing is sent to the graphics chip when the choice and the source are the same as last time.
  fill(L, test) {
    const src = L.src, A = src.instanceMatrix.array, n = src.count, I = this.idx; let k = 0, same = this.v === L.v; for (let i = 0; i < n; i++) { const o = i * 16; if (!test(A[o + 12], A[o + 13], A[o + 14], L.r(A, o, i), L.up)) continue; if (I[k] !== i) { I[k] = i; same = false; } k++; } if (k !== this.n) same = false; this.n = this.m.count = k; this.m.visible = k > 0; if (same || !k) return; this.v = L.v;
    for (const [a, b] of this.at) { const s = a.itemSize, X = a.array, Y = b.array; let run = 0; while (run < k) { let e = run + 1; while (e < k && I[e] === I[e - 1] + 1) e++; Y.set(X.subarray(I[run] * s, (I[e - 1] + 1) * s), run * s); run = e; } b.clearUpdateRanges(); b.addUpdateRange(0, k * s); b.needsUpdate = true; }
  }
}
// r: radius of one instance (number or function), up: height of its middle above its foot. view: true when the source holds more than the camera sees (then even the main view gets a copy).
export function cull(src, { r = 5, up = 0, view = false, shadow = true } = {}) { const L = { src, r: typeof r === 'function' ? r : () => r, up, view, shadow, v: 0, c: [] }; src.castShadow = false; if (view) src.visible = false; LIST.push(L); return L; }
const get = (L, id) => L.c[id] || (L.c[id] = new Copy(L.src, id >= SUN0 && id <= SUN2)), shown = (L) => (L.view ? L.c[VIEW] && L.c[VIEW].m : L.src);
const live = () => { for (let i = LIST.length - 1; i >= 0; i--) { const L = LIST[i], s = L.src; let q = s, on = !!s.parent; while (q.parent) { q = q.parent; if (!q.visible) on = false; } L.on = on; if (q.isScene) L.in = true; else { L.on = false; if (L.in) LIST.splice(i, 1); } } return LIST; };
// Once per frame, for the main view
export function viewLists(cam) { planes(cam); const t = (x, y, z, r, up) => ball(P, x, y + up, z, r + 0.5, 16) > 0; for (const L of live()) if (L.view) { const c = get(L, VIEW); if (L.on && L.src.count) c.fill(L, t); else { c.m.visible = false; c.n = 0; } } for (let i = TILES.length - 1; i >= 0; i--) { const a = TILES[i]; let q = a.root; while (q.parent) q = q.parent; if (q.isScene) a.in = true; else if (a.in) { TILES.splice(i, 1); continue; } a.on = onStage(a); if (a.on) a.begin(VIEW, P, cam); } }
// A picture from elsewhere: the mirror, or one face of the reflection cube, where things smaller than a pixel are left out. Call sideDone afterwards.
export function sideLists(id, cam) {
  planes(cam); PASS.id = id; const e = cam.matrixWorld.elements, cx = e[12], cy = e[13], cz = e[14], t = id === CUBE ? (x, y, z, r, up) => (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2 < r * r * 62500 && ball(P, x, y + up, z, r) > 0 : (x, y, z, r, up) => ball(P, x, y + up, z, r, 16) > 0;
  for (const L of LIST) { L.hid = null; if (!L.on || (id === MIRROR && !L.view)) continue; const m = shown(L); if (m) { L.hid = m; L.was = m.visible; m.visible = false; } if (L.src.count && (L.view || L.was)) get(L, id).fill(L, t); }
  for (const a of TILES) if (a.on) a.begin(id, P, cam);
}
export function sideDone(id) { for (const a of TILES) if (a.on) a.end(id); for (const L of LIST) { if (L.c[id]) L.c[id].m.visible = false; if (L.hid) { L.hid.visible = L.was; L.hid = null; } } PASS.id = VIEW; }
function sunLists(i, cam) { planes(cam); const t = (x, y, z, r, up) => ball(P, x, y + up, z, r, 16) > 0; for (const L of LIST) if (L.on && L.shadow && L.src.count && (L.view || L.src.visible)) { const c = get(L, SUN0 + i), v = shown(L); c.m.layers.mask = v ? v.layers.mask : L.src.layers.mask; c.fill(L, t); } for (const a of TILES) if (a.on) a.begin(SUN0 + i, P, cam); }
function sunDone(i) { for (const a of TILES) if (a.on) a.end(SUN0 + i); for (const L of LIST) { const c = L.c[SUN0 + i]; if (c) c.m.visible = false; } }
// Let the library draw one shadow map at a time, each with its own lists
export function hookShadows(r, suns) {
  const S = r.shadowMap, f = S.render.bind(S); S.render = (lights, scene, cam) => { if (!S.needsUpdate) return; if (!lights.length || !suns().includes(lights[0])) return f(lights, scene, cam); const was = PASS.id; for (const l of lights) { const i = suns().indexOf(l); if (i < 0 || !l.shadow.needsUpdate) continue; l.shadow.camera._reversedDepth = r.capabilities.reversedDepthBuffer; l.shadow.updateMatrices(l); PASS.id = SUN0 + i; sunLists(i, l.shadow.camera); S.needsUpdate = true; f([l], scene, cam); sunDone(i); } PASS.id = was; S.needsUpdate = false; };
}
// With a reversed depth buffer the library turns its finished lists round, draw orders included, which would put the sea before the streets that hide it and the far land before the near.
// These sorts are written for that: after the turn, lower draw orders come first, solid things go near to far, and see-through ones far to near.
export function sortRight(r) { if (!r.capabilities.reversedDepthBuffer) return; const o = (a, b) => b.groupOrder - a.groupOrder || b.renderOrder - a.renderOrder; r.setOpaqueSort((a, b) => o(a, b) || b.material.id - a.material.id || a.z - b.z || b.id - a.id); r.setTransparentSort((a, b) => o(a, b) || b.z - a.z || b.id - a.id); }
