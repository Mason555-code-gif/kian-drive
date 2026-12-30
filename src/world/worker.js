import { buildPlan } from './build.js';
import { Grid } from './grid.js';
import { geoTransfer } from '../math.js';
import { SatPainter, TILE } from './sat.js';
import { buildRace } from '../race/plan.js';
import { buildSite } from './sitemesh.js';
import { cluster } from './cluster.js';
import { buildLine, buildGround, buildBuildings } from './mesh.js';
let sat = null, cv = null, R, lines, grids, juncs;
const post = (id, g, S) => { cluster(g, S); postMessage({ id, g: { v: g.v, n: g.n, a: g.a, b: g.b, i: g.i, r: g.r, sp: g.sp, nv: g.nv, ni: g.ni } }, [...geoTransfer(g), g.r.buffer, g.sp.buffer]); };
onmessage = (e) => {
  const m = e.data;
  if (m.t === 'plan') {
    const P = buildPlan((f) => postMessage({ t: 'progress', f }));
    R = P.buildings.slice(); lines = P.lines.map((l) => ({ ...l, p: l.p.slice(), br: l.br.slice() })); juncs = P.juncs; grids = P.grids.map((g) => new Grid(g));
    if (typeof OffscreenCanvas !== 'undefined') sat = new SatPainter({ H: P.H, bio: P.bio, grids, lines, buildings: R, props: P.props, lands: P.lands });
    postMessage({ t: 'plan', P }, [P.H.buffer, P.bio.buffer, P.land.buffer]);
  } else if (m.t === 'race') {
    const P = buildRace(m.map, m.track, (f) => postMessage({ t: 'progress', f })); R = P.buildings.slice(); lines = P.lines.map((l) => ({ ...l, p: l.p.slice(), br: l.br.slice() })); juncs = []; grids = P.grids.map((g) => new Grid(g)); postMessage({ t: 'plan', P }, [P.H.buffer, P.bio.buffer, P.land.buffer]);
  } else if (m.t === 'sat') {
    let b = null; try { cv = cv || new OffscreenCanvas(TILE, TILE); const x = cv.getContext('2d'); if (x && sat) { sat.tile(x, m.L, m.i, m.j); b = cv.transferToImageBitmap(); } } catch { b = null; /* the page paints it instead */ } postMessage({ id: m.id, g: b }, b ? [b] : []);
  } else if (m.t === 'line') post(m.id, buildLine(lines[m.l], m.a, m.b, juncs, grids[0]));
  else if (m.t === 'ground') post(m.id, buildGround(grids[m.g], m.c));
  else if (m.t === 'site') post(m.id, buildSite(grids[m.g], grids[m.g].sites[m.s], m.c));
  else if (m.t === 'bld') post(m.id, buildBuildings(R, m.list, m.lod), m.lod ? 160 : 48);
};
