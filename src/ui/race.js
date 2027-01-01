// Everything on screen for racing: choosing a map, track and car, the clock while driving, pause, and the result.
import { h, svg, ICON, clear, fmt } from './dom.js';
import { MAPS, path, race } from '../race/maps.js';
import { clock, gapText, LOANS } from '../race/race.js';
import { CARS } from '../cars/specs.js';
import { newMods, newLook } from '../cars/data.js';
import { pace, unit, far, farUnit } from '../game/units.js';

const pic = (id) => new URL(`../../assets/race/${id}.webp`, import.meta.url).href, thumb = (id) => new URL(`../../assets/cars/${id}.webp`, import.meta.url).href, spec = (id) => CARS.find((c) => c.id === id), model = (c) => c.name.replace(/^(Mercedes-\S+|\S+) (?=\S)/, '');
const shapes = {}; // outline of each track, fitted into 120 x 76
const shape = (t) => { if (shapes[t.key]) return shapes[t.key]; const L = path(t, () => 0), P = []; for (let i = 0; i < L.n; i += 3) P.push([L.x[i], L.z[i]]); if (!L.closed) P.push([L.x[L.n - 1], L.z[L.n - 1]]); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } const k = Math.min(104 / (x1 - x0 || 1), 60 / (z1 - z0 || 1)), f = ([x, z]) => [60 + (x - (x0 + x1) / 2) * k, 38 + (z - (z0 + z1) / 2) * k]; return (shapes[t.key] = { pts: P.map(f), f, closed: L.closed, len: L.len, m: race(L).dist, x0, x1, z0, z1 }); };
const outline = (t) => { const s = shape(t), d = 'M' + s.pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L') + (s.closed ? 'Z' : ''), e = svg('0 0 120 76', [d, d], 'line'); e.children[0].classList.add('oa'); e.children[1].classList.add('ob'); const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); c.setAttribute('cx', s.pts[Math.min(5, s.pts.length - 1)][0]); c.setAttribute('cy', s.pts[Math.min(5, s.pts.length - 1)][1]); c.setAttribute('r', 3.4); e.append(c); return e; };
const lock = () => { const s = svg('0 0 24 24', ['M6.500 10.500V8a5.500 5.500 0 0 1 11 0v2.500', 'M4.800 10.500h14.400v10H4.800z'], 'line'); for (const p of s.children) p.setAttribute('stroke-width', '2.2'); return s; };
// Everything the player may race in: their own cars, and loan cars of kinds they do not own
const racers = (prof) => { const own = prof.d.cars.map((c) => ({ e: c, id: c.id, own: true })), have = new Set(own.map((c) => c.id)); return [...own, ...LOANS.filter((id) => !have.has(id)).map((id) => ({ e: { uid: 'loan', id, mods: newMods(), look: newLook() }, id, own: false }))]; };
const card = (c, on, fn) => h('button.rcar', { 'aria-pressed': String(on), onclick: fn }, h('img', { src: (c.own && c.e.shot) || thumb(c.id), alt: '', loading: 'lazy' }), h('span', {}, model(spec(c.id))), c.own ? null : h('em', {}, 'Loan car'));

// ------------------------------------------------------------------ choosing a race
export class RaceWindow {
  constructor({ prof, api, snd, start }) { this.p = prof; this.api = api; this.s = snd; this.start = start; this.map = 'tokyo'; this.track = MAPS.tokyo.tracks[0]; this.el = h('div.win', { id: 'race', hidden: true }); }
  cars() { return racers(this.p); }
  // The car last raced, so that it is still chosen when this window opens again
  use(e) { this.car = { e, id: e.id, own: e.uid !== 'loan' }; }
  open(tab, opt) { if (opt && opt.track) { this.track = opt.track; this.map = opt.track.map; } const L = this.cars(); if (!this.car || !L.some((c) => (this.car.own ? c.e === this.car.e : !c.own && c.id === this.car.id))) this.car = L.find((c) => c.own && c.e.uid === this.p.d.active) || L[0]; else this.car = L.find((c) => (this.car.own ? c.e === this.car.e : c.id === this.car.id)); this.draw(); }
  pick(m) { if (m === this.map) return; this.map = m; this.track = MAPS[m].tracks[0]; this.s.click(); this.draw('.rmaps [aria-pressed=true]'); }
  draw(focus) {
    const M = MAPS[this.map], R = this.p.d.races || {}, strip = this.strip ? this.strip.scrollLeft : 0, first = !this.drawn; this.drawn = true;
    const maps = h('div.rmaps', { role: 'group', 'aria-label': 'Map' }, Object.values(MAPS).map((m) => h('button', { 'aria-pressed': String(m.id === this.map), onclick: () => this.pick(m.id) }, h('b', {}, m.name), h('span', {}, m.when))), h('button.online', { disabled: true, title: 'Coming later' }, lock(), h('b', {}, 'Online'), h('span', {}, 'Race other players. Coming later')));
    const tracks = h('div.rtracks', { role: 'group', 'aria-label': 'Track' }, M.tracks.map((t) => { const s = shape(t), b = R[t.key]; return h('button.rtrack', { 'aria-pressed': String(t === this.track), 'data-k': t.key, onclick: () => { this.track = t; this.s.click(); this.draw(`[data-k="${t.key}"]`); } }, outline(t), h('span.rt', {}, h('b', {}, t.name), h('span.rm', {}, h('span.num', {}, `${far(s.m).toFixed(1)} ${farUnit()} ${t.kind === 'loop' ? 'lap' : 'sprint'}`), h('i.lv', { role: 'img', 'aria-label': `Difficulty ${t.level} of 3` }, [1, 2, 3].map((k) => h('i', { className: k <= t.level ? 'on' : '' }))))), h('span.rbest', {}, b ? [h('small', {}, 'Your best'), h('b.num', {}, clock(b.t))] : h('small', {}, 'No time yet'))); }));
    this.strip = h('div.rcars', { role: 'group', 'aria-label': 'Car' }, this.cars().map((c) => card(c, c.own ? c.e === this.car.e : !this.car.own && c.id === this.car.id, () => { this.car = c; this.s.click(); this.draw('.rcars [aria-pressed=true]'); })));
    clear(this.el).append(h('div.rbg', { 'aria-hidden': 'true', className: first ? 'rbg in' : 'rbg', style: { backgroundImage: `url("${pic(this.map)}")` } }), h('div.rwrap', {}, h('header', {}, h('h2', {}, 'Time trial'), h('button.x', { ariaLabel: 'Back to the main menu', onclick: () => this.api.close() }, ICON.x())), maps, h('p.rline', {}, h('b', {}, M.line + '. '), this.track.about), tracks, h('div.rfoot', {}, this.strip, h('button.sign-btn.big.rgo', { id: 'rgo', onclick: () => this.start(this.track, this.car.e) }, 'Start race')))); this.strip.scrollLeft = strip; const on = this.strip.querySelector('[aria-pressed=true]'); if (on && (on.offsetLeft < this.strip.scrollLeft || on.offsetLeft + on.offsetWidth > this.strip.scrollLeft + this.strip.clientWidth)) this.strip.scrollLeft = on.offsetLeft - 20; const f = this.el.querySelector(focus || '#rgo'); if (f) f.focus({ preventScroll: true });
  }
}

// ------------------------------------------------------------------ loading screen between menu and road
export class RaceLoad {
  constructor() { this.el = h('div', { id: 'rload', hidden: true, role: 'status' }); }
  show(t) {
    const M = MAPS[t.map], o = outline(t); this.line = o.children[1]; this.line.setAttribute('pathLength', '1'); clearTimeout(this.tm); this.bar = h('i'); this.msg = h('span', {}, 'Leaving the city'); this.pc = h('span', {}, '0');
    clear(this.el).append(h('div.shots', { 'aria-hidden': 'true' }, h('div.shot', {}, h('div', {}, h('img', { src: new URL(`../../assets/load/${t.map}.webp`, import.meta.url).href, alt: '' })))), h('div.rush', { 'aria-hidden': 'true' }, [1, 2, 3, 4, 5, 6].map(() => h('i'))), h('div.bshade', { 'aria-hidden': 'true' }), h('div.rl1', {}, h('b', {}, t.name), h('span', {}, `${M.name}, ${M.when.toLowerCase()}`)), h('div.rl2', { 'aria-hidden': 'true' }, o), h('div.rl3', {}, h('p', {}, t.about), h('div', {}, h('b.num', {}, this.pc, h('i', {}, '%')), this.msg)), h('div.rprog', { 'aria-hidden': 'true' }, this.bar)); this.el.hidden = false; this.el.classList.remove('out');
  }
  set(f, m) { this.bar.style.transform = `scaleX(${f})`; this.line.style.strokeDashoffset = 1 - f; this.pc.textContent = Math.round(f * 100); if (m) this.msg.textContent = m; }
  hide() { this.el.classList.add('out'); this.tm = setTimeout(() => (this.el.hidden = true), 500); }
}

// ------------------------------------------------------------------ while driving
export class RaceHud {
  constructor(game) {
    this.g = game; this.time = h('b.num.rtime'); this.best = h('span.num'); this.gap = h('span.rgap.num', { role: 'status' }); this.big = h('div.rcount', { 'aria-live': 'assertive' }); this.wrong = h('div.rwrong', { role: 'alert', hidden: true }, 'Wrong way'); this.me = h('i.rme'); this.gh = h('i.rgh'); this.fill = h('i.rfill'); this.cv = h('canvas'); this.km = h('span.num');
    this.el = h('div', { id: 'rh', hidden: true }, h('div.rline2', { 'aria-hidden': 'true' }, this.fill, h('u', { style: { left: '25%' } }), h('u', { style: { left: '50%' } }), h('u', { style: { left: '75%' } }), this.gh, this.me), h('div.rclock', {}, this.time, this.best), this.gap, h('div.rmap2', {}, this.cv, this.km), this.big, this.wrong);
  }
  begin(T) { this.T = T; this.el.hidden = false; this.last = ''; const R = this.T.rival; this.best.textContent = R ? `Best ${clock(R.t)}` : 'First run'; this.gap.className = 'rgap num'; this.wrong.hidden = true; this.big.textContent = ''; this.bg = null; }
  end() { this.el.hidden = true; this.T = null; }
  count(n) { const b = this.big; b.textContent = n > 0 ? String(n) : 'Go'; b.className = 'rcount'; void b.offsetWidth; b.classList.add('on'); if (!n) b.classList.add('go'); }
  split(i, t, d) { const g = this.gap; g.textContent = d === null ? clock(t) : gapText(d); g.className = `rgap num on ${d === null ? '' : d <= 0 ? 'up' : 'down'}`; clearTimeout(this.gT); this.gT = setTimeout(() => g.classList.remove('on'), 3200); }
  // Picture of the course, drawn once; dots on top each time
  draw() {
    const T = this.T; if (!T || !T.road) return; const t = clock(T.t), k = Math.min(1, Math.max(0, T.run / T.dist)); if (t !== this.last) { this.last = t; this.time.textContent = t; } this.me.style.left = this.fill.style.width = `${k * 100}%`; const d = Math.min(2, devicePixelRatio || 1), c = this.cv, W = Math.round(c.clientWidth * d), H = Math.round(c.clientHeight * d); if (!W) return; if (c.width !== W || c.height !== H) { c.width = W; c.height = H; this.bg = null; } const s = shape(T.T), S = Math.min(W / 120, H / 76), ox = (W - 120 * S) / 2, oy = (H - 76 * S) / 2, x = c.getContext('2d');
    if (!this.bg) { this.bg = document.createElement('canvas'); this.bg.width = W; this.bg.height = H; const b = this.bg.getContext('2d'); b.lineJoin = b.lineCap = 'round'; for (const [w, col] of [[7, 'rgba(10,12,14,.72)'], [2.6, '#fff']]) { b.lineWidth = w * S; b.strokeStyle = col; b.beginPath(); s.pts.forEach((p, i) => (i ? b.lineTo : b.moveTo).call(b, ox + p[0] * S, oy + p[1] * S)); if (s.closed) b.closePath(); b.stroke(); } }
    x.clearRect(0, 0, W, H); x.drawImage(this.bg, 0, 0); const dot = (q, r, col) => { x.beginPath(); x.arc(ox + q[0] * S, oy + q[1] * S, r * S, 0, 7); x.fillStyle = '#111'; x.fill(); x.beginPath(); x.arc(ox + q[0] * S, oy + q[1] * S, (r - 1) * S, 0, 7); x.fillStyle = col; x.fill(); }; if (T.gx) dot(s.f(T.gx), 4, '#7fc4ff'); const p = this.g.veh.p; dot(s.f([p[0], p[2]]), 4.8, '#ff7a2e'); this.gh.hidden = !T.gx || T.gk === undefined; if (T.gk !== undefined) this.gh.style.left = `${Math.min(1, T.gk) * 100}%`; const left = far(Math.max(0, T.dist - T.run)); this.km.textContent = `${left.toFixed(1)} ${farUnit()} to go`;
  }
}

// ------------------------------------------------------------------ pause and result
export class RacePause {
  constructor(prof, api) { this.p = prof; this.api = api; this.el = h('div.win.dlg', { id: 'rpause', hidden: true }); }
  // A car changed in the mod shop starts the race again, so that no time is set with two different cars
  open() {
    const a = this.api, T = a.trial(), e = T.entry, own = e.uid !== 'loan', new2 = T.changed, B = (t, f, o = {}) => h('button.btn', { onclick: f, ...o }, t), go = h('button.sign-btn.big', { onclick: () => (new2 ? a.again() : a.close()) }, new2 ? 'Restart with your changes' : 'Resume');
    this.box(h('small', {}, `${T.M.name}, ${model(spec(e.id))}`), h('h2', {}, T.T.name), go, h('div.rbtns.pz', {}, B('Restart', () => a.again()), B('Change track', () => a.home('race')), B('Change car', () => this.cars()), B('Modify car', () => a.open('cars', 'modify', { uid: e.uid }), own ? {} : { disabled: true, title: 'Loan cars cannot be modified' }), B('Settings', () => a.open('menu')), B('Main menu', () => a.home())), own ? null : h('p.rsub', {}, 'This is a loan car. Change to one of your own to modify it.')); go.focus({ preventScroll: true });
  }
  box(...k) { this.pick = false; clear(this.el).append(h('div.rbox', {}, k)); }
  cars() {
    const a = this.api, e = a.trial().entry, back = h('button.btn', { onclick: () => this.open() }, 'Back'); clear(this.el).append(h('div.rbox.pick', {}, h('div.ph', {}, h('div', {}, h('h2', {}, 'Change car'), h('p.rsub', {}, 'The race starts again with the car you pick.')), back), h('div.pcars', { role: 'group', 'aria-label': 'Car' }, racers(this.p).map((c) => card(c, c.own ? c.e === e : e.uid === 'loan' && c.id === e.id, () => a.swap(c.e)))), h('button.btn', { onclick: () => a.open('cars', 'shop') }, 'Buy another car'))); this.pick = true; const on = this.el.querySelector('.rcar[aria-pressed=true]') || back; on.focus({ preventScroll: true });
  }
}
export class RaceResult {
  constructor(api) { this.api = api; this.el = h('div.win.dlg', { id: 'rresult', hidden: true }); }
  open(tab, d) {
    const a = this.api, T = a.trial(), L = MAPS[T.T.map].tracks, next = L[(T.T.i + 1) % 3], diff = d.old === null ? null : d.t - d.old, names = ['Quarter', 'Half', 'Three quarters', 'Finish'], kmh = `${Math.round(pace(d.speed, a.mph()))} ${unit(a.mph())}`, again = h('button.sign-btn.big', { onclick: () => a.again() }, 'Race again');
    clear(this.el).append(h('div.rbox.res', {}, h('small', {}, `${T.M.name}, ${T.T.name}`), h('h2', { className: d.best ? 'nb' : '' }, d.old === null ? 'First time set' : d.best ? 'New best time' : 'Finished'), h('b.num.rbigt', {}, clock(d.t)), diff !== null ? h('p.num', { className: diff <= 0 ? 'up' : 'down' }, `${gapText(diff)} against your best of ${clock(d.old)}`) : h('p', {}, 'Beat it next time: your ghost car will be waiting.'),
      h('table', {}, h('tbody', {}, d.splits.map((t, i) => { const o = d.oldSplits && d.oldSplits[i]; return h('tr', {}, h('th', { scope: 'row' }, names[i]), h('td.num', {}, clock(t)), h('td.num', { className: o ? (t - o <= 0 ? 'up' : 'down') : '' }, o ? gapText(t - o) : '')); }))), h('p.rsub', {}, `Top speed ${kmh}. Earned $RS ${fmt(d.pay)}. Run ${d.n} on this track.`),
      h('div.rbtns', {}, again, h('button.btn', { onclick: () => a.next(next) }, `Next: ${next.name}`), h('button.btn', { onclick: () => a.home('race') }, 'Choose track'), h('button.btn', { onclick: () => a.home() }, 'Main menu')))); again.focus({ preventScroll: true });
  }
}
