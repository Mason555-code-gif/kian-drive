// Saved progress: money, garage, settings. Works without storage access.
import { STATS, newMods, newLook } from '../cars/data.js';
import { SPEC_IDS } from './ids.js';
const KEY = 'apex-island-v1';
// Everyone has unlimited $RS for now. Set to false to turn on real balances; earnings are tracked either way.
export const INFINITE_MONEY = true;
export const DEFAULTS = { quality: 'auto', vol: 0.7, units: 'kmh', time: 15.5, cycle: true, weather: 'clear', traffic: 1, peds: 1, assists: 'full', gearbox: 'auto', shake: 1, fov: 62, minimap: 'rotate' };

export class Profile {
  constructor() { let d = null; try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { d = null; } this.d = { cash: 50000, earned: 0, dist: 0, cars: [], next: 1, active: null, seen: [], best: {}, set: {}, helped: 0, ...(d && typeof d === 'object' ? d : {}) }; this.d.cars = (Array.isArray(this.d.cars) ? this.d.cars : []).filter((c) => c && SPEC_IDS.includes(c.id)).map((c) => ({ ...c, mods: { ...newMods(), ...c.mods, tune: { ...newMods().tune, ...c.mods?.tune } }, look: { ...newLook(), ...c.look } })); this.d.set = { ...DEFAULTS, ...this.d.set }; this.fns = new Set(); }
  on(f) { this.fns.add(f); }
  save(now) { for (const f of this.fns) f(); clearTimeout(this.t); const w = () => { try { localStorage.setItem(KEY, JSON.stringify(this.d)); } catch { /* storage unavailable: progress lasts for this visit */ } }; if (now) w(); else this.t = setTimeout(w, 400); }
  get cash() { return INFINITE_MONEY ? Infinity : this.d.cash; }
  can(p) { return INFINITE_MONEY || this.d.cash >= p; }
  spend(p) { if (!this.can(p)) return false; if (!INFINITE_MONEY) this.d.cash -= p; this.save(); return true; }
  earn(p) { this.d.cash += p; this.d.earned += p; this.save(); }
  buy(id, look, price = STATS[id].price) { if (!this.spend(price)) return null; const c = { uid: this.d.next++, id, mods: newMods(), look: { ...newLook(), ...look }, km: 0 }; this.d.cars.push(c); this.save(true); return c; }
  sell(uid) { const i = this.d.cars.findIndex((c) => c.uid === uid); if (i < 0) return; const c = this.d.cars[i]; this.d.cars.splice(i, 1); this.d.cash += Math.round(STATS[c.id].price * 0.6); if (this.d.active === uid) this.d.active = null; this.save(true); }
  car(uid) { return this.d.cars.find((c) => c.uid === uid); }
  get set() { return this.d.set; }
}
