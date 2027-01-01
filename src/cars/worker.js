// Builds car meshes off the main thread.
import { CARS, TRAFFIC } from './specs.js';
import { buildBody, Coach } from './body.js';
import { buildWheel, buildBrake, buildSteer } from './wheels.js';
import { RIMS } from './data.js';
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
onmessage = (e) => {
  const m = e.data, S = find(m.car), cx = S.FO + S.WB / 2, out = {};
  if (m.t === 'full') {
    const C = buildBody(S, 1); if (m.wing) out.wing = wingFor(S, m.wing, C).emit(cx)[0].done(); const [b, g] = C.emit(cx); out.body = b.done(); out.glass = g.done(); out.eye = [S.eye[2], S.eye[1], cx - S.eye[0]]; out.wheelAt = [S.wheelAt[2], S.wheelAt[1], cx - S.wheelAt[0], S.wheelAt[3]]; out.steer = buildSteer(S.H > 1.6 ? 0.19 : 0.175, S.H < 1.6 ? 1 : 0).done();
  }
  if (m.t === 'wing') { const C = buildBody(S, 0); out.wing = wingFor(S, m.wing, C).emit(cx)[0].done(); }
  if (m.t === 'full' || m.t === 'rims') { out.wf = buildWheel(S.tr[0], S.rim[0], S.tw[0], wheelOf(S, 0, m.rims)).done(); out.wr = buildWheel(S.tr[1], S.rim[1], S.tw[1], wheelOf(S, 1, m.rims)).done(); }
  if (m.t === 'full') { out.bf = buildBrake(S.rim[0] * 0.8).done(); out.br = buildBrake(S.rim[1] * 0.78).done(); }
  if (m.t === 'low') { const [b, g] = buildBody(S, 0).emit(cx), o = new Geo(b.nv * 2, b.ni * 2 + 9000); const put = (q) => { const k0 = o.nv; for (let i = 0; i < q.nv; i++) { const k = i * 8, n = i * 4; o.vert(q.v[k], q.v[k + 1], q.v[k + 2], q.n[n] / 127, q.n[n + 1] / 127, q.n[n + 2] / 127, q.v[k + 3], q.v[k + 4], q.a.subarray(n, n + 4), q.b.subarray(n, n + 4)); } for (let i = 0; i < q.ni; i += 3) o.tri(q.i[i] + k0, q.i[i + 1] + k0, q.i[i + 2] + k0); }; put(b); if (g.ni) put(g); for (let a = 0; a < 2; a++) { const w = buildWheel(S.tr[a], S.rim[a], S.tw[a], wheelOf(S, a), 0); for (const s of [1, -1]) weld(o, w, [(s * S.track[a]) / 2, S.tr[a], (a ? -1 : 1) * S.WB / 2], s < 0); } out.far = simplify(o, 0.15).done(); out.near = o.done(); }
  if (m.t !== 'low') for (const g of Object.values(out)) if (g && g.v) slim(g);
  postMessage({ id: m.id, out }, Object.values(out).filter((g) => g.v).flatMap((g) => geoTransfer(g)));
};
