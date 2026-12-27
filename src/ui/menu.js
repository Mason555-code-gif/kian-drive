// Settings: picture, sound, driving, world, account and controls, one tab each.
import { h, ICON, clear } from './dom.js';
import { PRESETS, TOUCH, recommend } from '../gfx/pipeline.js';
import { qualityCards } from './quality.js';
import { AccountPanel } from './account.js';

const KEYS = [['W A S D', 'Drive or walk'], ['Space', 'Handbrake: hold it and steer to drift. Jump on foot'], ['Shift', 'Nitrous in the car, run on foot'], ['F', 'Get in or out'], ['G', 'Cars'], ['T', 'Radio on or off'], ['M', 'Map'], ['C', 'Camera'], ['B', 'Look back'], ['R', 'Put car back on the road'], ['H', 'Horn'], ['L', 'Headlights'], ['Z  X  V', 'Left, right, hazards'], ['Q  E', 'Shift down, up (manual)'], ['N', 'Skip an hour'], ['P', 'Frame rate readout'], ['Esc', 'Settings']];
const TABS = [['picture', 'Graphics'], ['sound', 'Sound'], ['drive', 'Driving'], ['world', 'World'], ['account', 'Account'], ...(TOUCH ? [] : [['keys', 'Controls']])];
export class Menu {
  constructor(game, api, perf, acct, music) { this.g = game; this.api = api; this.perf = perf; this.a = acct; this.m = music; this.tab = 'picture'; this.panel = new AccountPanel(acct, game.prof, api, 'tab'); this.el = h('div.win.dlg', { id: 'menu', hidden: true }); }
  open(tab) { if (TABS.some((t) => t[0] === tab)) this.tab = tab; this.draw(); }
  // ---- building blocks
  set(k, v) { this.g.prof.set[k] = v; this.g.prof.save(); }
  seg(t, k, opts, fn, note) { const s = this.g.prof.set; return h('div.sec', {}, h('h4', {}, t), h('div.segs', { role: 'group', 'aria-label': t }, opts.map(([v, n]) => h('button.chip', { 'aria-pressed': String(s[k] === v), onclick: () => { this.set(k, v); if (fn) fn(v); this.g.snd.click(); this.draw(); } }, n))), note ? h('p.snote', {}, note) : null); }
  sl(t, k, a, b, st, f, fn, note) { const s = this.g.prof.set, o = h('span.num', {}, f(s[k])); return h('label.sl', {}, h('div', {}, h('span', {}, t), o), h('input', { type: 'range', min: a, max: b, step: st, value: s[k], 'data-k': k, oninput: (e) => { this.set(k, +e.target.value); o.textContent = f(s[k]); if (fn) fn(s[k]); } }), note ? h('small', {}, note) : null); }
  sw(t, on, fn, note) { return h('label.swt', {}, h('span', {}, h('b', {}, t), note ? h('small', {}, note) : null), h('input', { type: 'checkbox', role: 'switch', checked: on, onchange: (e) => { fn(e.target.checked); this.g.snd.click(); } })); }
  draw() {
    const top = this.scr && this.shown === this.tab ? this.scr.scrollTop : 0; this.scr = h('div.pane', { role: 'tabpanel' }, this[this.tab]()); this.shown = this.tab; const home = this.api.where() === 'home';
    const nav = h('div.stabs', { role: 'tablist', 'aria-label': 'Settings' }, TABS.map(([k, n]) => h('button', { role: 'tab', 'data-t': k, 'aria-selected': String(k === this.tab), onclick: () => { this.tab = k; this.g.snd.click(); this.draw(); } }, n)));
    clear(this.el).append(h('div.sheet', {}, h('header', {}, h('h2', { style: { display: 'block' } }, 'Settings'), h('div.hb', {}, home ? null : h('button.btn', { onclick: () => this.api.home() }, 'Main menu'), home ? null : h('button.sign-btn', { onclick: () => this.api.close() }, 'Resume'), h('button.x', { ariaLabel: 'Close settings', onclick: () => this.api.close() }, ICON.x()))), h('div.sbody', {}, nav, this.scr))); this.scr.scrollTop = top; const sel = nav.querySelector('[aria-selected=true]'); if (nav.scrollWidth > nav.clientWidth) nav.scrollLeft = sel.offsetLeft - nav.clientWidth / 2 + sel.offsetWidth / 2;
  }
  // ---- tabs
  picture() {
    const g = this.g, s = g.prof.set, pc = (v) => (v ? Math.round(v * 100) + '%' : 'Off'); return [h('div.sec', {}, h('h4', {}, 'Quality and resolution'), qualityCards(s.quality || g.q, recommend(g.r.getContext()), (q) => { this.set('quality', q); g.setQuality(q); g.snd.click(); this.draw(); }), h('p.snote', {}, `Saved on this device. Drawing ${g.pipe.w} × ${g.pipe.h} at about ${Math.round(1000 / (g.ms || 16.7))} frames per second.`)),
      this.sw('Keep driving smooth', s.steady, (v) => { this.set('steady', v); g.setQuality(s.quality); }, 'Lowers the resolution a little when this device cannot keep up'), this.sw('Show frame rate', !this.perf.hidden, (v) => { this.perf.hidden = !v; }), this.sl('Field of view', 'fov', 50, 85, 1, (v) => v + '°'), this.sl('Camera shake', 'shake', 0, 1.5, 0.25, pc)];
  }
  sound() { const g = this.g, s = g.prof.set, pc = (v) => (v ? Math.round(v * 100) + '%' : 'Off'), M = () => this.m.volumes(), X = () => g.snd.setMix(s.engine, s.fx); return [this.sl('Everything', 'vol', 0, 1, 0.05, pc, (v) => { g.snd.setVolume(v); M(); }), this.sl('Menu and garage music', 'music', 0, 1, 0.05, pc, M), this.sl('Car radio', 'radio', 0, 1, 0.05, pc, () => { M(); this.api.knob(); }), this.sl('Engines', 'engine', 0, 1, 0.05, pc, X), this.sl('Tyres, crashes, city and buttons', 'fx', 0, 1, 0.05, pc, X)]; }
  drive() { const g = this.g; return [this.sl('Steering', 'sharp', 0.4, 1.4, 0.1, (v) => Math.round(v * 100) + '%', () => g.assist(), 'Higher turns the car harder, in corners and in drifts'), this.seg('Driving help', 'assists', [['full', 'Full'], ['some', 'Brakes and stability'], ['off', 'Off']], () => g.assist()), this.seg('Gearbox', 'gearbox', [['auto', 'Automatic'], ['manual', 'Manual']], () => g.assist()), this.seg('Speed', 'units', [['kmh', 'km/h'], ['mph', 'mph']]), this.seg('Minimap', 'minimap', [['rotate', 'Turns with you'], ['north', 'North up']])]; }
  world() { const g = this.g, s = g.prof.set, pc = (v) => (v ? Math.round(v * 100) + '%' : 'Off'), hm = (v) => `${String(Math.floor(v) % 24).padStart(2, '0')}:${String(Math.round((v % 1) * 60) % 60).padStart(2, '0')}`; s.time = g.hour; return [this.sl('Time of day', 'time', 0, 23.95, 0.05, hm, (v) => g.setHour(v)), this.sw('Time moves on', s.cycle, (v) => this.set('cycle', v), 'A full day takes an hour of play'), this.seg('Weather', 'weather', [['clear', 'Clear'], ['cloudy', 'Cloudy'], ['overcast', 'Overcast'], ['rain', 'Rain']]), this.sl('Traffic', 'traffic', 0, 2, 0.25, pc, () => g.fleetK()), this.sl('People on foot', 'peds', 0, 2, 0.25, pc, () => g.fleetK())]; }
  account() { this.panel.draw(); return this.panel.el; }
  keys() { return [h('div.sec', {}, h('div.keys', {}, KEYS.flatMap(([k, t]) => [h('span', {}, k.split('  ').flatMap((q) => [h('kbd', {}, q), ' '])), h('span', {}, t)]))), h('p.snote', { style: { padding: '14px 16px 0' } }, 'Gamepad: triggers to drive, left stick to steer, A handbrake, B nitrous, Y in or out, right on the D-pad for the radio.')]; }
}
void PRESETS;
