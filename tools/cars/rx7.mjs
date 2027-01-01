import * as K from './kit.mjs'; import { finish } from './finish.mjs';
const k = new K.Kit({ id: 'rx7', src: 'd35ff6', zf: 1.71, zr: 0.07, cx: 1.622, y0: -1.16, sx: 0.98, sy: 0.98 }).split([2, 3], 12);
const mat = (...m) => (q) => m.includes(q.mat), drop = (s) => k.take(s, 'k', { add: 0 });
const wh = k.take([9, 16, 77, 78, 79, 89, 90], 'r', { add: 0 }); drop(mat(13, 14, 15)); drop([25, 26, 37, 38, 54, 55, 33, 46, 47, 116, 129, 29, 39, 40, 53, 64, 65, 95, 126, 127, 128, 50.5]);
for (const n of [2, 3]) { k.take(['0', '2', '7', '12'].map((i) => `${n}.${i}`).concat(n === 2 ? [48] : [49]), 'H', { nolin: 1 }); k.take(['1', '6', '9', '10', '11'].map((i) => `${n}.${i}`), 'o', { nolin: 1 }); k.take([`${n}.*`], 'h', { nolin: 1 }); } k.take([50, 51], 'L', { glass: 1 });
// tail lamps: three round lamps behind a dark lens
for (const [n, s] of [[41, 1], [42, -1]]) { const p = k.take([n], 'k', { nolin: 1 }), q = (x, y) => k.P(x, y, 0), r = 0.029 * k.k; K.rounds(k, p, [[1.953, -0.645, 'o'], [2.014, -0.645, 'B'], [2.078, -0.652, 't']].map(([x, y, m]) => [q(x, y)[0], q(x, y)[1], r, m]), s); } drop([117, 118, 119, 120, 121, 122]);
k.take([30], 'k', { nolin: 1 }); k.take([123], 'B', { nolin: 1 }); k.take([44, 45], 'w', { nolin: 1 }); k.take([62, 63], 'T', { nolin: 1 }); k.take([68, 69], 'o', { nolin: 1 }); k.take([124, 125], 's', { nolin: 1 });
k.take([60, 61], 'a', { nolin: 1 }); k.take([86], 'u', { nolin: 1 }); k.take([22], 'm', { nolin: 1 }); { const p = k.take([56], 'm', { nolin: 1 }); k.cut(p, (x, y, z) => z - 1.4, 'x', { nolin: 1 }); K.without(p, (x, y, z) => y > 0.5 && z > -1.2 && z < 0.9 && Math.abs(x) < 0.7); }
k.take([21, 31, 66, 67], 'W', { glass: 1 }); k.take([14, 34], 'm', { nolin: 1 }); k.take(mat(1), 'k', { nolin: 1 }); k.take(mat(0), 'p'); const py = 0.455;
k.add(...K.plateOn(k, py)); const c0 = k.P(0, -0.94, 1.71);
await finish(k, { ar: [0.345, 0.345], floor: 0.13, wheel: K.wheel([wh], [c0[1], c0[2]], 1) });
