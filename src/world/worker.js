import { buildPlan } from './build.js';
import { Grid } from './grid.js';
import { geoTransfer } from '../math.js';
import { buildLine, buildGround, buildBuildings } from './mesh.js';
let R, lines, grids, juncs;
const post = (id, g) => postMessage({ id, g }, geoTransfer(g));
onmessage = (e) => {
  const m = e.data;
  if (m.t === 'plan') {
    const P = buildPlan((f) => postMessage({ t: 'progress', f }));
    R = P.buildings.slice(); lines = P.lines.map((l) => ({ ...l, p: l.p.slice(), br: l.br.slice() })); juncs = P.juncs; grids = P.grids.map((g) => new Grid(g));
    postMessage({ t: 'plan', P }, [P.H.buffer, P.bio.buffer, P.land.buffer]);
  } else if (m.t === 'line') post(m.id, buildLine(lines[m.l], m.a, m.b, juncs));
  else if (m.t === 'ground') post(m.id, buildGround(grids[m.g], m.c));
  else if (m.t === 'bld') post(m.id, buildBuildings(R, m.list, m.lod));
};
