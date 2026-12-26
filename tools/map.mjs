// Renders the world plan to PPM for visual checking: node tools/map.mjs out.ppm
import { buildPlan } from '../src/world/build.js';
import { N, HALF, CELL, CLS } from '../src/world/plan.js';
import fs from 'fs';
const t = performance.now(); let last = t; const P = buildPlan((f) => { const n = performance.now(); console.log(f, (n - last).toFixed(0) + 'ms'); last = n; });
console.log('total', performance.now() - t, 'buildings', P.buildings.length / 11, 'nodes', P.graph.nodes.length, 'edges', P.graph.edges.length);
for (const k in P.props) console.log('prop', k, P.props[k].length / 6);
const S = 1024, k = N / S, px = new Uint8Array(S * S * 3); let mx = 0, land = 0;
for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
  const o = (j * k * N + i * k), h = P.H[o], hx = P.H[Math.min(o + 2, N * N - 1)] - h, b = o * 4; mx = Math.max(mx, h); if (h > 0) land++;
  let c = h < 0 ? [20, 60 + h, 110 + h] : h < 3 ? [210, 195, 150] : h > 480 ? [240, 240, 245] : [90 + h * 0.2, 125 - h * 0.03, 70 + h * 0.1];
  if (h > 0) { const f = P.bio[b + 1] / 255, a = P.bio[b + 2] / 255, u = P.bio[b + 3] / 255; c = c.map((q, m) => q * (1 - f * 0.6)).map((q, m) => q * (1 - a * 0.5) + [200, 180, 80][m] * a * 0.5).map((q) => q * (1 - u * 0.4) + 150 * u * 0.4); }
  const s = Math.max(0.35, Math.min(1.7, 1 - hx * 0.12)); for (let m = 0; m < 3; m++) px[(j * S + i) * 3 + m] = Math.max(0, Math.min(255, c[m] * s));
}
const dot = (x, z, c, r = 0) => { const i = Math.round(((x + HALF) / CELL) / k), j = Math.round(((z + HALF) / CELL) / k); for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const q = ((j + a) * S + i + b) * 3; if (i + b >= 0 && j + a >= 0 && i + b < S && j + a < S) { px[q] = c[0]; px[q + 1] = c[1]; px[q + 2] = c[2]; } } };
for (const e of P.graph.edges) for (let i = 0; i < e.n - 1; i++) { const a = (e.s + i) * 4, p = P.graph.pts, d = Math.hypot(p[a + 4] - p[a], p[a + 6] - p[a + 2]); for (let q = 0; q < d; q += 5) dot(p[a] + (p[a + 4] - p[a]) * q / d, p[a + 2] + (p[a + 6] - p[a + 2]) * q / d, e.cls === 3 ? [255, 160, 40] : [250, 250, 250], 0); }
for (const L of P.lines) if (!CLS[L.cls].lanes) for (let i = 0; i < L.p.length; i += 4) dot(L.p[i], L.p[i + 2], [230, 60, 60]);
for (const l of P.lands) dot(l.x, l.z, [255, 0, 255], 3);
let g = 0; for (const L of P.lines) { let br = 0, mg = 0; for (let i = 1; i < L.br.length; i++) { br += L.br[i] & 1; mg = Math.max(mg, Math.abs(L.p[i * 4 + 1] - L.p[i * 4 - 3]) / 8); } console.log(L.cls, L.name, (L.len / 1000).toFixed(2) + 'km', 'bridge', br * 8, 'maxgrade', mg.toFixed(3)); g += L.len; }
console.log('country km', g / 1000, 'max h', mx, 'land km2', land * 100 / 1e6, P.lands.map((l) => l.t + ':' + l.y.toFixed(0)).join(' '));
fs.writeFileSync(process.argv[2], Buffer.concat([Buffer.from(`P6 ${S} ${S} 255\n`), px]));
