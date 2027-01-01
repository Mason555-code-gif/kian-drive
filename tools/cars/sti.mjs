import * as K from './kit.mjs'; import { finish } from './finish.mjs';
const k = new K.Kit({ id: 'sti', src: 'd2a7a1', zf: 5.28, zr: -5.415, cx: 0, y0: 0, sx: 0.962, sy: 0.985 });
const mat = (...m) => (q) => m.includes(q.mat), drop = (s) => k.take(s, 'k', { add: 0 }), N = { nolin: 1 };
const wh = k.take([2, 52], 'r', { add: 0 }); drop(mat(12, 13));
k.take([121, 127], 'H', N); k.take(mat(11), 'o', N); k.take([105, 107], 'o', N); k.take([104, 106], 'w', N); drop([49, 50]); k.take(mat(10), 'a', N);
for (const [n, s] of [[27, 1], [28, -1]]) { const r = k.P(0, 0.19, 0)[1]; K.rounds(k, k.take([n], 't', N), [[2.52, 3.68], [3.0, 3.7]].map(([x, y]) => [k.P(x, 0, 0)[0], k.P(0, y, 0)[1], r, 'B']), s); }
k.take(mat(6), 'L', { glass: 1 }); k.take(mat(2), 'W', { glass: 1 }); k.take(mat(3), 'k', N); k.take(mat(4), 'k', N); k.take(mat(5), 's', N); k.take(mat(8), 'm', N);
k.take((q) => q.mat === 9 && q.box[2] < -8.5, 'a', N); k.take(mat(9), 'u', N);
k.take([20, 21, 44, 45, 88, 89], 'k', N); k.take([46, 47], 'v', N); k.take((q) => q.mat === 1 && q.box[2] > 8.3 && q.box[1] > 2, 'x', N); k.take(mat(1), 'm', N); k.take(mat(0), 'p');
if (process.env.SCAN) { const L = []; for (let y = 0.25; y < 1.0; y += 0.03) L.push(y.toFixed(2) + ':' + K.reach(k.parts.filter((p) => !p.glass), 0, y, -1).toFixed(3)); console.log(L.join(' ')); }
k.add(...K.plateOn(k, +(process.env.PY || 0.485))); const c0 = k.P(0, 1.435, 5.28);
await finish(k, { ar: [0.35, 0.35], floor: 0.14, wheel: K.wheel([wh], [c0[1], c0[2]], 1) });
