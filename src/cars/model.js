// Reads the real 3D car models in assets/cars (see tools/cars/kit.mjs for the writer): gzipped, quantised meshes whose vertices carry a material number.
import { Geo } from '../math.js';

const text = new TextDecoder();
export async function readModel(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); const B = await r.arrayBuffer(), D = new DataView(B); if (text.decode(new Uint8Array(B, 0, 4)) !== 'KCAR') throw new Error(url + ': not a car model');
  const hl = D.getUint32(4, true), H = JSON.parse(text.decode(new Uint8Array(B, 8, hl))), body = await new Response(new Blob([new Uint8Array(B, 8 + hl)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); H.parts = (name, g) => unpack(H, name, body, g); return H;
}
// One mesh of the file, added to g (a Geo) or to a new one
export function unpack(H, name, body, g = null) {
  const m = H.mesh[name]; if (!m) return null; const n = m.nv, o = g || new Geo(n + 8, m.ni + 8); while (o.cap < o.nv + n) o.grow(); if (o.i.length < o.ni + m.ni) { const q = new Uint32Array(o.ni + m.ni + 3); q.set(o.i.subarray(0, o.ni)); o.i = q; }
  const v0 = o.nv, b = m.b; for (let a = 0; a < 3; a++) { const X = new Uint8Array(body, m.x[a], n * 2), N = new Int8Array(body, m.n[a], n), k = (b[a + 3] - b[a]) / 65535; let x = 0, q = 0; for (let i = 0; i < n; i++) { x = (x + X[i] + X[n + i] * 256) & 65535; q = ((q + N[i]) << 24) >> 24; o.v[(v0 + i) * 8 + a] = b[a] + x * k; o.n[(v0 + i) * 4 + a] = q; } }
  let v = v0; for (const [p, c] of m.m) { const P = H.pal[p]; for (let i = 0; i < c; i++, v++) for (let k = 0; k < 4; k++) { o.a[v * 4 + k] = P[k]; o.b[v * 4 + k] = P[4 + k]; } } o.nv = v;
  const I = new Uint8Array(body, m.i, m.il); let w = 0, last = 0, k = o.ni; for (let i = 0; i < m.ni; i++) { let d = 0, s = 0, c; do { c = I[w++]; d |= (c & 127) << s; s += 7; } while (c > 127); last += d & 1 ? -((d + 1) >>> 1) : d >>> 1; o.i[k++] = v0 + last; } o.ni = k; return o;
}
