// Combines two copies of a save that both changed since they last matched, for example on a phone and a computer.
// base: the last copy both sides agreed on. Cars are matched by their permanent key k.
export const same = (a, b) => canon(a) === canon(b);
const canon = (v) => JSON.stringify(v, (k, q) => (q && typeof q === 'object' && !Array.isArray(q) ? Object.fromEntries(Object.keys(q).sort().map((n) => [n, q[n]])) : q));
// What goes to the account: everything except the little garage pictures, which each device makes for itself.
// Race times: the quicker one of each track, with the number of runs
export const times = (a = {}, b = {}) => { const o = { ...b }; for (const k in a) { const p = a[k], q = b[k]; o[k] = !q || p.t <= q.t ? { ...p } : { ...q }; o[k].n = Math.max(p.n || 1, (q && q.n) || 1); } return o; };
export const pack = (d) => ({ cash: d.cash, earned: d.earned, dist: Math.round(d.dist), cars: d.cars.map(({ shot, ...c }) => ({ ...c, km: Math.round((c.km || 0) * 1000) / 1000 })), next: d.next, active: d.active, seen: d.seen, best: d.best, races: d.races || {}, helped: d.helped });
export function merge(base, mine, theirs) {
  if (!base) base = { cash: 50000, earned: 0, dist: 0, cars: [], next: 1, active: null, seen: [], best: {}, helped: 0 }; const add = (k) => theirs[k] + (mine[k] - base[k]), M = (l) => new Map(l.map((c) => [c.k, c])), B = M(base.cars), A = M(mine.cars), T = M(theirs.cars), cars = [], used = new Set();
  for (const k of new Set([...T.keys(), ...A.keys()])) {
    const b = B.get(k), a = A.get(k), t = T.get(k); let c = null; if (a && t) c = b && same(a, b) ? t : !b || same(t, b) ? a : { ...a, km: Math.max(a.km || 0, t.km || 0) }; else if (a) c = b && same(a, b) ? null : a; else if (t) c = b && same(t, b) ? null : t; // missing on one side: sold there, unless the other side changed it since
    if (!c) continue; c = { ...c }; if (used.has(c.uid)) c.uid = Math.max(...used, theirs.next, mine.next) + 1; used.add(c.uid); cars.push(c);
  }
  const best = { ...theirs.best }, live = (d) => { const c = d.cars.find((q) => q.uid === d.active); return c && cars.find((q) => q.k === c.k); }; for (const k in mine.best) best[k] = Math.max(best[k] || 0, mine.best[k]); const act = live(mine) || live(theirs);
  return { cash: add('cash'), earned: add('earned'), dist: add('dist'), cars, next: Math.max(mine.next, theirs.next, 0, ...cars.map((c) => c.uid + 1)), active: act ? act.uid : null, seen: [...new Set([...theirs.seen, ...mine.seen])], best, races: times(mine.races, theirs.races), helped: Math.max(mine.helped, theirs.helped) };
}
