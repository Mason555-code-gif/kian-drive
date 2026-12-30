import { buildPlan } from '../src/world/build.js'; import { Grid } from '../src/world/grid.js'; import * as M from '../src/world/mesh.js'; import { siteChunks, buildSite } from '../src/world/sitemesh.js';
const P = buildPlan(); let t = performance.now(), v = 0, k = 0; const tick = (n) => { console.log(n, v, 'verts', k, 'tris', (performance.now() - t).toFixed(0) + 'ms'); v = k = 0; t = performance.now(); };
const acc = (g) => { for (let i = 0; i < g.v.length; i++) if (!Number.isFinite(g.v[i])) throw new Error('nan'); v += g.nv; k += g.ni / 3; };
for (const L of P.lines) for (const [a, b] of M.lineChunks(L)) acc(M.buildLine(L, a, b, P.juncs)); tick('lines');
for (const g of P.grids) { const G = new Grid(g); for (const c of M.gridChunks(G)) acc(M.buildGround(G, c)); } tick('ground');
for (const g of P.grids) { const G = new Grid(g); for (const q of G.sites) { const C = siteChunks(q); let m = 0; for (const c of C) { const e = buildSite(G, q, c); m = Math.max(m, e.ni / 3); acc(e); } console.log(C.length, 'city chunks, largest', m, 'tris'); } } tick('city');
const n = P.buildings.length / 11, all = [...Array(n).keys()]; acc(M.buildBuildings(P.buildings, all, 0)); tick('bld lod0'); acc(M.buildBuildings(P.buildings, all, 1)); tick('bld lod1');
