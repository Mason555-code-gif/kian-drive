// A quarter of the city with its own street pattern (radial avenues, old-town lanes, parks...). Answers "what is under this point?" exactly.
// Data comes from quarters.js; this part has no heavy dependencies so the page, the workers and the tests share it.
const C = 16; // look-up cell in metres
const crossings = (E, x0, y0, x1, y1) => { let n = 0; for (let i = 0; i < E.length; i += 4) { const ax = E[i], ay = E[i + 1], bx = E[i + 2] - ax, by = E[i + 3] - ay, dx = x1 - x0, dy = y1 - y0, d = dx * by - dy * bx; if (d === 0) continue; const t = ((ax - x0) * by - (ay - y0) * bx) / d, s = ((ax - x0) * dy - (ay - y0) * dx) / d; if (t > 0 && t <= 1 && s >= 0 && s < 1) n++; } return n; };
const pip = (P, u, v) => { let c = false; for (let i = 0, n = P.length, j = n - 2; i < n; j = i, i += 2) if (P[i + 1] > v !== P[j + 1] > v && u < ((P[j] - P[i]) * (v - P[i + 1])) / (P[j + 1] - P[i + 1]) + P[i]) c = !c; return c; };

export const SOFT = { park: 1, park1: 1, houses: 1, green: 1, estate: 1 }; // blocks with grass inside the pavement
export class Site {
  constructor(o) { Object.assign(this, o); }
  index() {
    const W = (this.W = Math.ceil((this.u1 - this.u0) / C)), H = Math.ceil((this.v1 - this.v0) / C), L = [[], [], []];
    for (const b of this.blocks) { L[0].push(b.o); if (SOFT[b.type]) for (const w of b.w) L[1].push(w); } for (const w of this.water) L[2].push(w.p);
    this.L = L.map((A) => {
      const cells = new Map(), base = new Uint8Array(W * H); for (const P of A) { for (let i = 0, n = P.length; i < n; i += 2) { const j = (i + 2) % n, a = P[i], b = P[i + 1], c = P[j], d = P[j + 1], i0 = Math.max(0, Math.floor((Math.min(a, c) - this.u0) / C)), i1 = Math.min(W - 1, Math.floor((Math.max(a, c) - this.u0) / C)), j0 = Math.max(0, Math.floor((Math.min(b, d) - this.v0) / C)), j1 = Math.min(H - 1, Math.floor((Math.max(b, d) - this.v0) / C)); for (let q = j0; q <= j1; q++) for (let p = i0; p <= i1; p++) { const k = q * W + p; let e = cells.get(k); if (!e) cells.set(k, (e = [])); e.push(a, b, c, d); } } }
      for (const P of A) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < P.length; i += 2) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]); } const i0 = Math.max(0, Math.floor((x0 - this.u0) / C)), i1 = Math.min(W - 1, Math.floor((x1 - this.u0) / C)), j0 = Math.max(0, Math.floor((y0 - this.v0) / C)), j1 = Math.min(H - 1, Math.floor((y1 - this.v0) / C)); for (let q = j0; q <= j1; q++) for (let p = i0; p <= i1; p++) if (pip(P, this.u0 + (p + 0.5) * C + 0.013, this.v0 + (q + 0.5) * C + 0.017)) base[q * W + p] ^= 1; }
      return { cells, base };
    });
  }
  hit(l, u, v) { const p = Math.floor((u - this.u0) / C), q = Math.floor((v - this.v0) / C), k = q * this.W + p, L = this.L[l]; let r = L.base[k]; const E = L.cells.get(k); if (E && crossings(E, this.u0 + (p + 0.5) * C + 0.013, this.v0 + (q + 0.5) * C + 0.017, u, v) & 1) r ^= 1; return r; }
  // 0 street, 1 pavement or paved yard, 2 grass, 3 water
  at(u, v) { if (!this.L) this.index(); if (u <= this.u0 || v <= this.v0 || u >= this.u1 || v >= this.v1) return 0; if (!this.hit(0, u, v)) return 0; if (this.water.length && this.hit(2, u, v)) return 3; return this.hit(1, u, v) ? 2 : 1; }
  // Block whose pavement is nearest to a point
  block(u, v) { let b = null, bd = 1e9; for (const q of this.blocks) { const B = q.bb; if (u < B[0] - 9 || u > B[2] + 9 || v < B[1] - 9 || v > B[3] + 9) continue; if (pip(q.o, u, v)) return q; const d = Math.hypot(Math.max(B[0] - u, 0, u - B[2]), Math.max(B[1] - v, 0, v - B[3])) + 1; if (d < bd) { bd = d; b = q; } } return b; }
}
export const inPoly = pip;
