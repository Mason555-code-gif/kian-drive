// Saved progress (money, garage, records) and this device's settings. Works without storage access.
// Progress lives in slots: 'guest' for whoever is not logged in, and one per account. Settings stay with the device whoever is playing.
import { STATS, newMods, newLook } from '../cars/data.js';
import { SPEC_IDS } from './ids.js';
const GUEST = 'apex-island-v1', DEVICE = 'kian-drive-device', keyOf = (slot) => (slot === 'guest' ? GUEST : `kian-drive-save-${slot}`);
// Everyone has unlimited $RS for now. Set to false to turn on real balances; earnings are tracked either way.
export const INFINITE_MONEY = true;
export const DEFAULTS = { quality: null, steady: true, vol: 0.8, music: 0.7, garage: null, garageOn: true, radio: 0.8, engine: 1, fx: 1, units: 'kmh', time: 15.5, cycle: true, weather: 'clear', traffic: 1, peds: 1, assists: 'full', gearbox: 'auto', sharp: 1, shake: 1, fov: 62, minimap: 'rotate', off: [] };
export const rid = () => { const a = new Uint32Array(3); crypto.getRandomValues(a); return [...a].map((n) => n.toString(36)).join('').slice(0, 16); };
export const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
export const write = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const num = (v, d = 0) => (Number.isFinite(v) ? v : d), obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
// Turns whatever was stored into a complete, safe save
export function tidy(raw) {
  const d = obj(raw), o = { cash: num(d.cash, 50000), earned: num(d.earned), dist: num(d.dist), cars: [], next: num(d.next, 1), active: d.active ?? null, seen: Array.isArray(d.seen) ? d.seen.filter((s) => typeof s === 'string') : [], best: obj(d.best), races: {}, helped: num(d.helped) };
  for (const k in obj(d.races)) { const q = d.races[k]; if (/^[a-z]+-[a-z]+$/.test(k) && q && q.t > 5 && q.t < 36000) o.races[k] = { t: +q.t, car: typeof q.car === 'string' ? q.car : '', splits: Array.isArray(q.splits) ? q.splits.slice(0, 4).map(Number) : [], at: num(q.at), n: Math.max(1, num(q.n)) }; }
  for (const c of Array.isArray(d.cars) ? d.cars : []) { if (!c || !SPEC_IDS.includes(c.id)) continue; const q = { ...c, k: typeof c.k === 'string' ? c.k : rid(), km: num(c.km), mods: { ...newMods(), ...obj(c.mods), tune: { ...newMods().tune, ...obj(obj(c.mods).tune) } }, look: { ...newLook(), ...obj(c.look) } }; if (!Number.isInteger(q.uid) || o.cars.some((e) => e.uid === q.uid)) q.uid = Math.max(o.next, ...o.cars.map((e) => e.uid + 1)); o.next = Math.max(o.next, q.uid + 1); o.cars.push(q); }
  if (!o.cars.some((c) => c.uid === o.active)) o.active = null; return o;
}

export class Profile {
  constructor() {
    const g = read(GUEST), old = obj(g && g.set), dev = obj(read(DEVICE)); this.dev = { ...DEFAULTS, ...old, ...dev }; if (!dev.quality) this.dev.quality = { low: 'low', medium: 'medium', high: 'high', ultra: 'premium' }[old.quality] || null; if (!('music' in dev) && this.dev.vol === 0.7) this.dev.vol = DEFAULTS.vol; if (!Number.isFinite(this.dev.garage)) this.dev.garage = this.dev.music;
    this.slot = 'guest'; this.sync = null; this.keepQ = undefined; this.d = tidy(g); this.fns = new Set(); this.dirty = null;
  }
  on(f) { this.fns.add(f); }
  save(now) { for (const f of this.fns) f(); if (this.dirty) this.dirty(now); clearTimeout(this.t); if (now) this.flush(); else this.t = setTimeout(() => this.flush(), 400); }
  flush() { clearTimeout(this.t); write(keyOf(this.slot), this.sync ? { ...this.d, sync: this.sync } : this.d); write(DEVICE, this.keepQ === undefined ? this.dev : { ...this.dev, quality: this.keepQ }); }
  // A quality level for this visit only, from the address bar
  tryQuality(q) { this.keepQ = this.dev.quality; this.dev.quality = q; }
  // Play from another slot. sync holds what the online copy looked like when it last matched this one.
  use(slot) { this.flush(); const g = read(keyOf(slot)); this.slot = slot; this.sync = (g && g.sync) || null; this.d = tidy(g); this.flush(); for (const f of this.fns) f(); }
  peek(slot) { const g = read(keyOf(slot)); return g ? tidy(g) : null; }
  // Hand the progress being played to another slot and leave the old one empty
  move(slot) { const was = this.slot; this.slot = slot; this.sync = null; this.flush(); if (was !== slot) write(keyOf(was), null); }
  // Take over a merged copy without replacing the objects the game is holding on to, such as the car on the road
  adopt(o) { const n = tidy(o), old = new Map(this.d.cars.map((c) => [c.k, c])); n.cars = n.cars.map((c) => { const e = old.get(c.k); if (!e) return c; const shot = e.shot; for (const k in e) delete e[k]; return Object.assign(e, c, shot ? { shot } : {}); }); Object.assign(this.d, n); this.flush(); for (const f of this.fns) f(); }
  drop(slot) { write(keyOf(slot), null); }
  get cash() { return INFINITE_MONEY ? Infinity : this.d.cash; }
  can(p) { return INFINITE_MONEY || this.d.cash >= p; }
  spend(p) { if (!this.can(p)) return false; if (!INFINITE_MONEY) this.d.cash -= p; this.save(); return true; }
  earn(p) { this.d.cash += p; this.d.earned += p; this.save(); }
  buy(id, look, price = STATS[id].price) { if (!this.spend(price)) return null; const c = { uid: this.d.next++, k: rid(), id, mods: newMods(), look: { ...newLook(), ...look }, km: 0 }; this.d.cars.push(c); this.save(true); return c; }
  sell(uid) { const i = this.d.cars.findIndex((c) => c.uid === uid); if (i < 0) return; const c = this.d.cars[i]; this.d.cars.splice(i, 1); this.d.cash += Math.round(STATS[c.id].price * 0.6); if (this.d.active === uid) this.d.active = null; this.save(true); }
  car(uid) { return this.d.cars.find((c) => c.uid === uid); }
  get set() { return this.dev; }
}
