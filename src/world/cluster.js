// Sorts a tile's triangles into square patches, so that each patch is one run of indices with its own bounding sphere. The page then draws only the patches a camera (or the sun) can see.
export function cluster(g, S = 48) {
  const n = g.ni / 3; g.sp = new Float32Array(4); if (!n) { g.r = new Float32Array(0); return g; } const V = g.v, I = g.i; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (let k = 0; k < g.ni; k += 3) { const o = I[k] * 8, x = V[o], z = V[o + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const w = Math.max(1, Math.ceil((x1 - x0 + 0.01) / S)), h = Math.max(1, Math.ceil((z1 - z0 + 0.01) / S)), N = w * h, key = new Uint32Array(n), cnt = new Uint32Array(N + 1);
  // walk the patches back and forth so that neighbours in the list are neighbours on the ground
  for (let t = 0; t < n; t++) { const o = I[t * 3] * 8, a = Math.min(w - 1, ((V[o] - x0) / S) | 0), b = Math.min(h - 1, ((V[o + 2] - z0) / S) | 0), k = b * w + (b & 1 ? w - 1 - a : a); key[t] = k; cnt[k + 1]++; }
  for (let k = 0; k < N; k++) cnt[k + 1] += cnt[k]; const at = cnt.slice(0, N), J = new Uint32Array(g.ni); for (let t = 0; t < n; t++) { const p = at[key[t]]++ * 3, q = t * 3; J[p] = I[q]; J[p + 1] = I[q + 1]; J[p + 2] = I[q + 2]; }
  const R = []; const ball = (a, b) => { let lx = 1e9, ly = 1e9, lz = 1e9, hx = -1e9, hy = -1e9, hz = -1e9; for (let k = a; k < b; k++) { const o = J[k] * 8, x = V[o], y = V[o + 1], z = V[o + 2]; if (x < lx) lx = x; if (x > hx) hx = x; if (y < ly) ly = y; if (y > hy) hy = y; if (z < lz) lz = z; if (z > hz) hz = z; } const cx = (lx + hx) / 2, cy = (ly + hy) / 2, cz = (lz + hz) / 2; let r = 0; for (let k = a; k < b; k++) { const o = J[k] * 8, dx = V[o] - cx, dy = V[o + 1] - cy, dz = V[o + 2] - cz, d = dx * dx + dy * dy + dz * dz; if (d > r) r = d; } return [cx, cy, cz, Math.sqrt(r)]; };
  for (let k = 0; k < N; k++) { const a = cnt[k] * 3, b = cnt[k + 1] * 3; if (b > a) R.push(a, b - a, ...ball(a, b)); }
  g.i = J; g.r = new Float32Array(R); g.sp.set(ball(0, g.ni)); return g;
}
