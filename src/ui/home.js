// Main menu: title, Freeroam, Racing, Garage, Settings and Account over a live view of the city, with the menu track's visualiser in the corner.
import { h, svg, clear } from './dom.js';
import { CARS } from '../cars/specs.js';
import { MenuTrack } from './player.js';
import { stats, badge } from './account.js';

const line = (d) => { const s = svg('0 0 24 24', d, 'line'); for (const p of s.children) { p.setAttribute('stroke-width', '2.2'); p.setAttribute('stroke-linejoin', 'round'); } return s; };
const I = { flag: ['M5 21.500V3.200', 'M5 4c4.500-2.200 8.500 2.200 14 0v9.500c-5.500 2.200-9.500-2.200-14 0'], garage: ['M3 20.500V9.500l9-5.500 9 5.500v11', 'M7 20.500v-8h10v8M7 16.300h10'], gear: ['M12 15.200a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400z', 'M12 2.800v2.700M12 18.500v2.700M21.200 12h-2.700M5.500 12H2.800M18.500 5.500l-1.900 1.900M7.400 16.600l-1.900 1.900M18.500 18.500l-1.900-1.900M7.400 7.400 5.500 5.500'], user: ['M12 12a4.300 4.300 0 1 0 0-8.600 4.300 4.300 0 0 0 0 8.600z', 'M3.800 21c.9-4 4-6.300 8.200-6.300s7.300 2.300 8.200 6.300'] };

export class Home {
  constructor({ prof, music, acct, api, play }) {
    this.p = prof; this.a = acct; this.track = new MenuTrack(music, prof.set, () => prof.save()); this.sub = h('span'); this.go = h('button', { id: 'go', className: 'play', onclick: play }, h('span.pl', {}, h('b', {}, 'Freeroam'), this.sub), svg('0 0 40 40', 'M12 6.500v27l22-13.500z')); this.n = h('small'); this.acc = h('button.acc', { onclick: () => api.open('account', acct.user ? 'in' : 'login') });
    this.el = h('div', { id: 'home', hidden: true }, h('div.shade', { 'aria-hidden': 'true' }), h('main', {}, (this.title = h('h1', {}, h('span', {}, 'Kian'), ' ', h('span', {}, 'Drive'))), h('div.gosign', {}, this.go, h('div.lane', { 'aria-hidden': 'true' })), h('nav', { 'aria-label': 'Main menu' }, h('button.mb.wide', { id: 'hrace', onclick: () => api.open('race') }, line(I.flag), h('span', {}, 'Racing'), h('small', {}, 'Time trials')), h('button.mb', { id: 'hgarage', onclick: () => api.open('cars', 'garage') }, line(I.garage), h('span', {}, 'Garage'), this.n), h('button.mb', { id: 'hsettings', onclick: () => api.open('menu') }, line(I.gear), h('span', {}, 'Settings')))), this.acc, this.track.el); acct.on(() => this.sync()); prof.on(() => { if (this.on) this.sync(); }); this.sync();
  }
  sync() {
    const d = this.p.d, u = this.a.user, c = this.p.car(d.active) || d.cars[0], s = c && CARS.find((q) => q.id === c.id); this.sub.textContent = this.busy ? 'Heading downtown' : s ? s.name : 'Downtown Kian'; this.n.textContent = d.cars.length ? String(d.cars.length) : ''; clear(this.acc); this.acc.classList.toggle('in', !!u);
    if (u) this.acc.append(h('span.ah', {}, badge(u.name), h('b', {}, u.name)), h('span.as', {}, stats(d).map(([v, t]) => h('span', {}, h('b.num', {}, v), ' ', t)))); else this.acc.append(h('span.ah', {}, line(I.user), h('b', {}, 'Account')), h('span.as', {}, 'Log in or register to save your garage')); this.acc.setAttribute('aria-label', u ? `Account: ${u.name}` : 'Account: log in or register');
  }
  show() { this.on = true; this.busy = false; this.go.disabled = false; this.el.hidden = false; this.sync(); requestAnimationFrame(() => { this.el.classList.add('on'); this.go.focus({ preventScroll: true }); }); }
  cover(v) { this.el.classList.toggle('under', !!v); this.el.classList.toggle('gone', v === 'cars'); this.el.inert = !!v; this.over = !!v; }
  leaving() { this.busy = true; this.go.disabled = true; this.sync(); }
  hide() { this.on = false; this.el.classList.remove('on'); this.title.classList.remove('flown'); clearTimeout(this.t); this.t = setTimeout(() => { if (!this.on) this.el.hidden = true; }, 420); }
  draw(dt) { if (!this.on) return; this.track.draw(dt); if (!this.over) this.pad(); }
  // Gamepad: D-pad or stick to move, A to choose
  pad() { const g = navigator.getGamepads ? [...navigator.getGamepads()].find((q) => q && q.connected && q.mapping === 'standard') : null; if (!g) return; const d = (i) => g.buttons[i] && g.buttons[i].pressed, y = d(13) || d(15) || g.axes[1] > 0.6 ? 1 : d(12) || d(14) || g.axes[1] < -0.6 ? -1 : 0, a = !!d(0), L = [this.go, ...this.el.querySelectorAll('.mb'), this.acc]; if (y && y !== this.py) L[(L.indexOf(document.activeElement) + y + L.length) % L.length].focus(); if (a && this.pa === false && L.includes(document.activeElement)) document.activeElement.click(); this.py = y; this.pa = a; }
}
