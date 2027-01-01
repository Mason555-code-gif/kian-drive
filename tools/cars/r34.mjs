import * as K from './kit.mjs'; import { finish } from './finish.mjs';
const k = new K.Kit({ id: 'r34', src: 'ff8fb2', zf: 1.75, zr: -0.18, cx: 1.767, y0: 0.27 }).split([0, 5]);
const mat = (m, f = () => 1) => (q) => q.mat === m && f(q);
for (const m of [12, 13, 14]) k.take(mat(m), 'k', { add: 0 }); k.take((q) => q.mat === 4 && q.box[3] - q.box[0] < 0.06 && Math.abs(q.box[0] - 1.767) < 0.25, 'k', { add: 0 });
// its own wheel, and nothing else of the wheels, brakes and tyres
const wh = k.take([1], 'r', { add: 0 }); k.take(mat(11), 'r', { add: 0 }); k.take(mat(9), 'y', { add: 0 }); k.take([26, 27, 28, 29, 76, 77, 78, 79], 'u', { add: 0 });
k.take([20], 'c', { nolin: 1 }); k.take([14, 15, 22, 30], 'k', { nolin: 1 }); k.take([51], 'c', { nolin: 1 }); k.take([39], 'a', { nolin: 1 });
// lamps
k.take(mat(0), 'L', { glass: 1 }); k.take([23, 24], 'k', { nolin: 1 }); const mid = (q) => Math.abs((q.box[0] + q.box[3]) / 2 - 1.767);
k.take(mat(5), 's', { nolin: 1 }); k.take((q) => q.mat === 4 && q.box[2] > 2 && mid(q) < 0.44, 'H', { nolin: 1 }); k.take((q) => q.mat === 4 && q.box[2] > 2, 'o', { nolin: 1 });
for (const q of k.L.filter(mat(8))) { const c = [(q.box[0] + q.box[3]) / 2, (q.box[1] + q.box[4]) / 2].map((v, i) => (v - k.of[i]) * k.sc[i]), r = ((q.box[3] - q.box[0]) / 2) * k.k, p = K.fine(k.take([q.i], 't', { nolin: 1 }), 0.02); k.cut(p, (x, y) => r * 0.52 - Math.hypot(x - c[0], y - c[1]), Math.abs(c[0]) > 0.5 ? 'B' : 'o', { nolin: 1 }); }
k.take((q) => q.mat === 10 && q.box[5] < -0.8 && q.box[1] > 0.7, 'B', { nolin: 1 }); k.take((q) => q.mat === 10 && q.box[5] < -0.7, 'w', { nolin: 1 }); k.take(mat(10), 'o', { nolin: 1 });
k.take((q) => q.mat === 7 && q.box[1] > 0.62, 'x', { nolin: 1 }); k.take((q) => q.mat === 7 && q.box[3] - q.box[0] > 0.3, 'v', { nolin: 1 }); k.take(mat(7), 'x', { nolin: 1 });
k.take((q) => q.mat === 6 && q.box[3] - q.box[0] < 0.2 && q.box[5] - q.box[2] < 0.1, 's', { nolin: 1 }); k.take(mat(6), 'W', { glass: 1 });
k.take((q) => q.mat === 3, 'm', { nolin: 1 }); k.take(mat(1), 'p');
k.add(...K.plateOn(k, 0.545)); const c0 = [(0.5 - 0.27) * k.k, (1.75 - k.of[2]) * k.k];
await finish(k, { ar: [0.352, 0.352], floor: 0.14, wheel: K.wheel([wh], c0, 1) });
