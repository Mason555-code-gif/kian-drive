// Shared, dependency-free helpers. Safe to import from workers and Node.
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const TAU = Math.PI * 2;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const wrapPi = (a) => { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; };

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash2(x, y, s = 0) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

const GX = new Float32Array(256), GY = new Float32Array(256);
for (let i = 0; i < 256; i++) { const a = (i / 256) * TAU; GX[i] = Math.cos(a) * 1.5; GY[i] = Math.sin(a) * 1.5; }

export class Noise2 {
  constructor(seed) {
    const r = rng(seed), p = new Uint8Array(512), q = [];
    for (let i = 0; i < 256; i++) q[i] = i;
    for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; const t = q[i]; q[i] = q[j]; q[j] = t; }
    for (let i = 0; i < 512; i++) p[i] = q[i & 255];
    this.p = p;
  }
  at(x, y) {
    const p = this.p, X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, xi = X & 255, yi = Y & 255;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = p[p[xi] + yi], b = p[p[xi + 1] + yi], c = p[p[xi] + yi + 1], d = p[p[xi + 1] + yi + 1];
    const n0 = GX[a] * fx + GY[a] * fy, n1 = GX[b] * (fx - 1) + GY[b] * fy;
    const n2 = GX[c] * fx + GY[c] * (fy - 1), n3 = GX[d] * (fx - 1) + GY[d] * (fy - 1);
    const l = n0 + (n1 - n0) * u, m = n2 + (n3 - n2) * u;
    return l + (m - l) * v;
  }
  fbm(x, y, oct, gain = 0.5, lac = 2.03) {
    let s = 0, a = 1, n = 0;
    for (let i = 0; i < oct; i++) { s += a * this.at(x, y); n += a; a *= gain; x = x * lac + 17.3; y = y * lac - 9.7; }
    return s / n;
  }
  ridged(x, y, oct, gain = 0.5, lac = 2.07) {
    let s = 0, a = 1, n = 0, w = 1;
    for (let i = 0; i < oct; i++) {
      let r = 1 - Math.abs(this.at(x, y)) * 1.35; r = r < 0 ? 0 : r * r;
      s += a * r * w; n += a; w = sat(r * 1.8); a *= gain; x = x * lac + 31.7; y = y * lac + 11.9;
    }
    return s / n;
  }
}

// Growable typed-array mesh writer used by every procedural geometry builder.
export class Geo {
  constructor(vcap = 4096, icap = 8192, stride = 8) {
    this.v = new Float32Array(vcap * 8); // px py pz u v + 3 spare floats
    this.n = new Int8Array(vcap * 4);
    this.a = new Uint8Array(vcap * 4);
    this.b = new Uint8Array(vcap * 4);
    this.i = new Uint32Array(icap);
    this.nv = 0; this.ni = 0; this.cap = vcap;
  }
  grow() {
    const g = (T, a, k) => { const b = new T(this.cap * 2 * k); b.set(a); return b; };
    this.v = g(Float32Array, this.v, 8); this.n = g(Int8Array, this.n, 4); this.a = g(Uint8Array, this.a, 4); this.b = g(Uint8Array, this.b, 4);
    this.cap *= 2;
  }
  vert(x, y, z, nx, ny, nz, u = 0, v = 0, A = null, B = null, e = 0, f = 0, g = 0) {
    if (this.nv >= this.cap) this.grow();
    const k = this.nv++, o = k * 8, q = k * 4;
    const V = this.v; V[o] = x; V[o + 1] = y; V[o + 2] = z; V[o + 3] = u; V[o + 4] = v; V[o + 5] = e; V[o + 6] = f; V[o + 7] = g;
    this.n[q] = nx * 127; this.n[q + 1] = ny * 127; this.n[q + 2] = nz * 127;
    if (A) { this.a[q] = A[0]; this.a[q + 1] = A[1]; this.a[q + 2] = A[2]; this.a[q + 3] = A[3]; }
    if (B) { this.b[q] = B[0]; this.b[q + 1] = B[1]; this.b[q + 2] = B[2]; this.b[q + 3] = B[3]; }
    return k;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.i.length) { const t = new Uint32Array(this.i.length * 2); t.set(this.i); this.i = t; }
    this.i[this.ni++] = a; this.i[this.ni++] = b; this.i[this.ni++] = c;
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  // Trimmed, transferable result.
  done() {
    const nv = this.nv;
    return { nv, ni: this.ni, v: this.v.slice(0, nv * 8), n: this.n.slice(0, nv * 4), a: this.a.slice(0, nv * 4), b: this.b.slice(0, nv * 4), i: nv < 65536 ? new Uint16Array(this.i.subarray(0, this.ni)) : this.i.slice(0, this.ni) };
  }
}
export const geoTransfer = (g) => [g.v.buffer, g.n.buffer, g.a.buffer, g.b.buffer, g.i.buffer];
