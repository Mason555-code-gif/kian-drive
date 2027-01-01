// Builds car meshes off the main thread.
import { CARS, TRAFFIC } from './specs.js';
import { buildBody, buildInside, Coach } from './body.js';
import { buildWheel, buildBrake, buildSteer } from './wheels.js';
import { RIMS } from './data.js';
import { MODELS } from './models.js';
import { readModel } from './model.js';
import { Geo, geoTransfer } from '../math.js';

const ALL = [...CARS, ...TRAFFIC], find = (id) => ALL.find((s) => s.id === id);
const wheelOf = (S, a, style) => { const w = style && RIMS[style] ? { cl: S.wh?.cl, cm: S.wh?.cm, ...RIMS[style] } : { ...(S.wh || {}), ...(S.wh?.r && a ? S.wh.r : {}) }; return w; };

// Append src to dst after rotating about Y by 0 or pi and moving it to p; marks the vertices as spinning about (p.y, p.z).
function weld(dst, g, p, flip) { const o = dst.nv; for (let i = 0; i < g.nv; i++) { const k = i * 8, q = i * 4, s = flip ? -1 : 1, V = g.v, N = g.n; dst.vert(V[k] * s + p[0], V[k + 1] + p[1], V[k + 2] * s + p[2], (N[q] * s) / 127, N[q + 1] / 127, (N[q + 2] * s) / 127, V[k + 3], V[k + 4], g.a.subarray(q, q + 4), g.b.subarray(q, q + 4), p[1], p[2], 1); } for (let i = 0; i < g.ni; i++) dst.i.length > dst.ni + 3 || (dst.i = grow(dst.i)), (dst.i[dst.ni++] = g.i[i] + o); }
const grow = (a) => { const b = new Uint32Array(a.length * 2); b.set(a); return b; };
// Vertex-cluster simplification used for distant traffic. Materials stay separate so colours do not bleed.
function simplify(g, cell) {
  const M = new Map(), id = new Uint32Array(g.nv), A = []; for (let i = 0; i < g.nv; i++) { const k = i * 8, q = i * 4, n = g.n, X = Math.round(g.v[k] / cell), Y = Math.round(g.v[k + 1] / cell), Z = Math.round(g.v[k + 2] / (cell * 1.35)), nn = (n[q] > 60 ? 1 : n[q] < -60 ? 2 : 0) + (n[q + 1] > 60 ? 3 : 0), key = `${X},${Y},${Z},${g.b[q + 2]},${g.b[q + 1]},${g.a[q] >> 4},${nn}`; let c = M.get(key); if (c === undefined) { M.set(key, (c = A.length)); A.push([0, 0, 0, 0, 0, 0, 0, i]); } const a = A[c]; a[0] += g.v[k]; a[1] += g.v[k + 1]; a[2] += g.v[k + 2]; a[3] += n[q]; a[4] += n[q + 1]; a[5] += n[q + 2]; a[6]++; id[i] = c; }
  const o = new Geo(A.length + 8, 4096); for (const a of A) { const l = Math.hypot(a[3], a[4], a[5]) || 1, k = a[7] * 8, q = a[7] * 4; o.vert(a[0] / a[6], a[1] / a[6], a[2] / a[6], a[3] / l, a[4] / l, a[5] / l, g.v[k + 3], g.v[k + 4], g.a.subarray(q, q + 4), g.b.subarray(q, q + 4), g.v[k + 5], g.v[k + 6], g.v[k + 7]); }
  const seen = new Set(); for (let i = 0; i < g.ni; i += 3) { const a = id[g.i[i]], b = id[g.i[i + 1]], c = id[g.i[i + 2]]; if (a === b || b === c || a === c) continue; const m = Math.min(a, b, c), k = m === a ? `${a},${b},${c}` : m === b ? `${b},${c},${a}` : `${c},${a},${b}`; if (seen.has(k)) continue; seen.add(k); o.tri(a, b, c); } return o;
}
// Bolt-on rear wings for the mod shop, sized from the finished body.
function wingFor(S, kind, C) {
  const L = S.L, W = new Coach(); let top = 0, xe = L; for (const t of C.t) for (const v of t.v) if (v[2] < S.W * 0.3 && v[0] > L - 0.42 && v[1] > top && t.p !== 9) { top = v[1]; xe = v[0]; }
  if (S.H > 1.6 && top > S.H * 0.8) { W.wing({ x: L - 0.12, y: top - 0.03, c: 0.32, w: S.W * 0.36, a: -4, t: 0.05, m: 'c' }); return W; }
  if (kind === 'gt' && S.gt) { S.gt(W); return W; }
  if (kind === 'duck') W.wing({ x: L - 0.2, y: top + 0.045, c: 0.3, w: S.W * 0.4, a: 15, t: 0.05, m: 'p', dr: -0.03, sw: -0.08 }); else if (kind === 'lip') W.wing({ x: L - 0.13, y: top + 0.02, c: 0.16, w: S.W * 0.38, a: 14, t: 0.03, m: 'c', dr: -0.03, sw: -0.07 });
  else { const y = top + 0.3, x = L - 0.2, w = S.W * 0.44; W.wing({ x, y, c: 0.3, w, a: 9, t: 0.05, m: 'c' }); W.ext('S', [[x - 0.2, y - 0.09], [x + 0.2, y - 0.09], [x + 0.2, y + 0.07], [x - 0.2, y + 0.05]], w, w + 0.012, 'c'); W.ext('S', [[x - 0.08, y], [x + 0.03, y], [x - 0.02, top - 0.05], [x - 0.2, top - 0.05]], S.W * 0.2, S.W * 0.2 + 0.016, 'k'); } return W;
}
// Only the far-away cars in traffic need the last three numbers of each vertex (they turn their wheels in the shader)
function slim(g) { const v = new Float32Array(g.nv * 5); for (let i = 0, a = 0, b = 0; i < g.nv; i++, b += 8) for (let k = 0; k < 5; k++) v[a++] = g.v[b + k]; g.v = v; g.s = 5; }
// Cars with a real 3D model. The last file read is kept: a car's wing is often asked for right after its body. Without the file the car is built from its measurements instead.
let held = {}; const model = (id) => { if (!MODELS[id]) return null; if (held.id !== id) held = { id, H: readModel(new URL(`../../assets/cars/${id}.bin?v=${MODELS[id].v}`, import.meta.url)).catch((e) => { console.warn(e.message); if (held.id === id) held = {}; return null; }) }; return held.H; };
// The cabin is made from the car's measurements, so what would stick out of the modelled body is pressed back inside it. I: cabin, n: how many of its vertices, skins: body and glass
function fitInside(I, n, skins) {
  const d = 0.05, nz = 120, nx = 24, ny = 36, top = new Float32Array(nx * nz), wid = new Float32Array(ny * nz), put = (A, w, h, pts, k) => { let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const p of pts) { a0 = Math.min(a0, p[0]); a1 = Math.max(a1, p[0]); b0 = Math.min(b0, p[1]); b1 = Math.max(b1, p[1]); const i = Math.floor(p[0]), j = Math.floor(p[1]); if (i >= 0 && i < w && j >= 0 && j < h) A[j * w + i] = Math.max(A[j * w + i], p[2]); } const [p, q, r] = pts, D = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]); if (Math.abs(D) < 1e-6) return; for (let j = Math.max(0, Math.ceil(b0 - 0.5)); j < h && j + 0.5 <= b1; j++) for (let i = Math.max(0, Math.ceil(a0 - 0.5)); i < w && i + 0.5 <= a1; i++) { const X = i + 0.5, Y = j + 0.5, u = ((X - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (Y - p[1])) / D, v = ((q[0] - p[0]) * (Y - p[1]) - (X - p[0]) * (q[1] - p[1])) / D; if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue; A[j * w + i] = Math.max(A[j * w + i], p[2] + u * (q[2] - p[2]) + v * (r[2] - p[2])); } };
  for (const [g, i0] of skins) for (let t = i0; t < g.ni; t += 3) { const V = [0, 1, 2].map((k) => { const o = g.i[t + k] * 8; return [g.v[o], g.v[o + 1], g.v[o + 2] / d + nz / 2]; }); put(top, nx, nz, V.map((p) => [Math.abs(p[0]) / d, p[2], p[1]])); put(wid, ny, nz, V.map((p) => [p[1] / d, p[2], Math.abs(p[0])])); }
  const low = (A, w, a, z) => { let m = 9; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const x = Math.floor(a / d) + i, y = Math.floor(z / d + nz / 2) + j; if (x >= 0 && x < w && y >= 0 && y < nz && A[y * w + x] > 0) m = Math.min(m, A[y * w + x]); } return m; };
  for (let i = 0; i < n; i++) { const o = i * 8, v = I.v; v[o + 1] = Math.min(v[o + 1], low(top, nx, Math.abs(v[o]), v[o + 2]) - 0.03); const w = low(wid, ny, v[o + 1], v[o + 2]) - 0.035; if (Math.abs(v[o]) > w) v[o] = Math.sign(v[o]) * Math.max(0.05, w); }
}
// What a bolt-on wing needs to know of the body: where the tail is
const tail = (g, cx) => ({ t: [{ p: 0, v: Array.from({ length: g.nv }, (_, i) => [cx - g.v[i * 8 + 2], g.v[i * 8 + 1], Math.abs(g.v[i * 8])]) }] });
// The car's own wheel from its 3D model (unit size, see tools/cars/kit.mjs) on the game's tyre
const ownWheel = (S, H, a) => { const g = buildWheel(S.tr[a], S.rim[a], S.tw[a], { bare: 1 }), v0 = g.nv, r = S.rim[a] * 1.045, x = S.tw[a] * 0.45; H.parts(a && H.mesh.wheelR ? 'wheelR' : 'wheel', g); for (let i = v0; i < g.nv; i++) { const k = i * 8; g.v[k] = g.v[k] * r + x; g.v[k + 1] *= r; g.v[k + 2] *= r; } return g; };
// An error must reach the page's onerror, which a failed promise does not
onmessage = (e) => { make(e.data).catch((x) => setTimeout(() => { throw x; })); };
async function make(m) {
  const S = find(m.car), cx = S.FO + S.WB / 2, out = {}, H = m.t === 'rims' ? null : await model(S.id);
  if (m.t === 'full' && H) {
    const I = buildInside(S).emit(cx)[0], n = I.nv, i0 = I.ni, g = H.parts('body', I), gl = H.parts('glass'); fitInside(I, n, [[g, i0], [gl, 0]]); if (m.wing) out.wing = wingFor(S, m.wing, tail(g, cx)).emit(cx)[0].done(); out.body = g.done(); out.glass = gl.done();
  } else if (m.t === 'full') {
    const C = buildBody(S, 1); if (m.wing) out.wing = wingFor(S, m.wing, C).emit(cx)[0].done(); const [b, g] = C.emit(cx); out.body = b.done(); out.glass = g.done();
  }
  if (m.t === 'full') {
    out.eye = [S.eye[2], S.eye[1], cx - S.eye[0]]; out.wheelAt = [S.wheelAt[2], S.wheelAt[1], cx - S.wheelAt[0], S.wheelAt[3]]; out.steer = buildSteer(S.H > 1.6 ? 0.19 : 0.175, S.H < 1.6 ? 1 : 0).done();
  }
  if (m.t === 'wing') { const C = H ? tail(H.parts('low'), cx) : buildBody(S, 0); out.wing = wingFor(S, m.wing, C).emit(cx)[0].done(); }
  if (m.t === 'full' && H?.mesh.wheel && !m.rims) { out.wf = ownWheel(S, H, 0).done(); out.wr = ownWheel(S, H, 1).done(); } else if (m.t === 'full' || m.t === 'rims') { out.wf = buildWheel(S.tr[0], S.rim[0], S.tw[0], wheelOf(S, 0, m.rims)).done(); out.wr = buildWheel(S.tr[1], S.rim[1], S.tw[1], wheelOf(S, 1, m.rims)).done(); }
  if (m.t === 'full') { out.bf = buildBrake(S.rim[0] * 0.8).done(); out.br = buildBrake(S.rim[1] * 0.78).done(); }
  if (m.t === 'low') { const [b, g] = H ? [H.parts('low'), { ni: 0 }] : buildBody(S, 0).emit(cx), o = new Geo(b.nv * 2, b.ni * 2 + 9000); const put = (q) => { const k0 = o.nv; for (let i = 0; i < q.nv; i++) { const k = i * 8, n = i * 4; o.vert(q.v[k], q.v[k + 1], q.v[k + 2], q.n[n] / 127, q.n[n + 1] / 127, q.n[n + 2] / 127, q.v[k + 3], q.v[k + 4], q.a.subarray(n, n + 4), q.b.subarray(n, n + 4)); } for (let i = 0; i < q.ni; i += 3) o.tri(q.i[i] + k0, q.i[i + 1] + k0, q.i[i + 2] + k0); }; put(b); if (g.ni) put(g); for (let a = 0; a < 2; a++) { const w = buildWheel(S.tr[a], S.rim[a], S.tw[a], wheelOf(S, a), 0); for (const s of [1, -1]) weld(o, w, [(s * S.track[a]) / 2, S.tr[a], (a ? -1 : 1) * S.WB / 2], s < 0); } out.far = simplify(o, 0.15).done(); out.near = o.done(); }
  if (m.t !== 'low') for (const g of Object.values(out)) if (g && g.v) slim(g);
  postMessage({ id: m.id, out }, Object.values(out).filter((g) => g.v).flatMap((g) => geoTransfer(g)));
}
