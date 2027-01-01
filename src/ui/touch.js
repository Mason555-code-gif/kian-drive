// On-screen controls for phones and tablets. On foot: a walking stick, drag to look, and buttons that appear when there is something to do.
// In the car: steering on the left, pedals on the right. The two sets never show together.
import { h, svg, clear } from './dom.js';
import { dealerPrice } from '../cars/data.js';
import { CARS } from '../cars/specs.js';
import { clamp } from '../math.js';

const icon = (d) => { const s = svg('0 0 24 24', d, 'line'); for (const p of s.children) { p.setAttribute('stroke-width', '2.4'); p.setAttribute('stroke-linejoin', 'round'); } return s; };
const I = {
  left: 'M15.500 4.500 8 12l7.500 7.500', right: 'M8.500 4.500 16 12l-7.500 7.500', out: 'M13 4H5.500v16H13M10 12h10.500M16.500 8l4 4-4 4', cam: ['M3 8h4l2-3h6l2 3h4v11H3z', 'M12 16.300a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400z'],
  reset: ['M19.500 12.500a7.500 7.500 0 1 1-2.300-5.700', 'M19.500 3.500v4.700h-4.700'], flip: ['M4 14.500h16l-1.400-4-3.100-.7L13 7H8.500L6.300 10 4 10.800z', 'M8 4.200a7 7 0 0 1 8 0M16.300 1.700v2.700h-2.700', 'M3.500 19.500h17'], up: ['M6 11l6-6 6 6', 'M6 18l6-6 6 6'], down: ['M6 6l6 6 6-6', 'M6 13l6 6 6-6'], horn: ['M4 9.800v4.400h4l6 4.300v-13l-6 4.300z', 'M17.500 9a4.500 4.500 0 0 1 0 6'], jump: ['M12 19.500V5.500', 'M5.500 11.500 12 5l6.500 6.500'], radio: ['M9 17.500V6l10-2v11.500', 'M9 17.500a2.700 2.700 0 1 1-2.700-2.700A2.700 2.700 0 0 1 9 17.500z', 'M19 15.500a2.700 2.700 0 1 1-2.700-2.700A2.700 2.700 0 0 1 19 15.500z'],
};
const hold = (e, on, off) => { e.addEventListener('pointerdown', (q) => { q.preventDefault(); try { e.setPointerCapture(q.pointerId); } catch { /* pointer already gone */ } e.classList.add('on'); on(q); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) e.addEventListener(n, () => { if (!e.classList.contains('on')) return; e.classList.remove('on'); if (off) off(); }); return e; };

export class Touch {
  constructor(game, action) {
    this.g = game; const T = (this.t = game.touch = { t: 0, b: 0, n: 0, l: 0, s: 0, mx: 0, my: 0, run: false }), B = (c, label, kid) => h('button.' + c, { ariaLabel: label }, kid), tap = (c, l, k, f) => hold(B(c, l, k), f);
    // walking stick: starts wherever the thumb lands on the left side
    this.nub = h('i'); this.ring = h('div.ring', {}, this.nub); this.zone = h('div.stick.live', { role: 'application', 'aria-label': 'Walking stick. Push to the edge to run.' }, this.ring); let id = null, ox = 0, oy = 0; const R = 52;
    const at = (e) => { let x = e.clientX - ox, y = e.clientY - oy; const l = Math.hypot(x, y), k = l > R ? R / l : 1; x *= k; y *= k; this.nub.style.transform = `translate(${x}px,${y}px)`; const m = Math.min(1, l / R), d = m < 0.14 ? 0 : 1 / R; T.mx = x * d; T.my = -y * d; T.run = m > 0.93; this.ring.classList.toggle('run', T.run); };
    this.dropStick = () => { id = null; T.mx = T.my = 0; T.run = false; this.nub.style.transform = ''; this.ring.style.cssText = ''; this.ring.classList.remove('run', 'on'); };
    this.zone.addEventListener('pointerdown', (e) => { if (id !== null) return; e.preventDefault(); id = e.pointerId; try { this.zone.setPointerCapture(id); } catch { /* pointer already gone */ } const b = this.zone.getBoundingClientRect(); ox = clamp(e.clientX, b.left + 66, b.right - 30); oy = clamp(e.clientY, b.top + 50, b.bottom - 74); this.ring.style.left = `${ox - b.left - 66}px`; this.ring.style.top = `${oy - b.top - 66}px`; this.ring.style.bottom = 'auto'; this.ring.classList.add('on'); at(e); });
    this.zone.addEventListener('pointermove', (e) => { if (e.pointerId === id) at(e); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) this.zone.addEventListener(n, (e) => { if (e.pointerId === id) this.dropStick(); });
    // steering: further out turns harder, and a thumb can slide from one side to the other
    this.sl = h('span', {}, icon(I.left)); this.sr = h('span', {}, icon(I.right)); this.steer = h('div.steer.live', { role: 'group', 'aria-label': 'Steer left or right' }, this.sl, this.sr); let sid = null;
    const turn = (e) => { const b = this.steer.getBoundingClientRect(), v = clamp((e.clientX - b.left - b.width / 2) / (b.width * 0.25), -1, 1); T.s = Math.abs(v) < 0.08 ? 0 : -v; this.sl.classList.toggle('on', v < -0.08); this.sr.classList.toggle('on', v > 0.08); };
    this.dropSteer = () => { sid = null; T.s = 0; this.sl.classList.remove('on'); this.sr.classList.remove('on'); };
    this.steer.addEventListener('pointerdown', (e) => { e.preventDefault(); sid = e.pointerId; try { this.steer.setPointerCapture(sid); } catch { /* pointer already gone */ } turn(e); }); this.steer.addEventListener('pointermove', (e) => { if (e.pointerId === sid) turn(e); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) this.steer.addEventListener(n, (e) => { if (e.pointerId === sid) this.dropSteer(); });
    // pedals: one thumb can roll from gas to brake, or slide up from gas to nitrous (boost in an electric car)
    this.gas = h('span.gas', {}, 'Gas'); this.brk = h('span.brk', {}, 'Brake'); this.nitroT = h('b', {}, 'Nitrous'); this.nitro = h('span.nitro', { hidden: true }, h('i.fill', {}), h('i.flow', {}), this.nitroT); this.pedals = h('div.pedals.live', { role: 'group', 'aria-label': 'Brake, gas and boost. Hold brake at a standstill to reverse.' }, this.brk, h('div.right', {}, this.nitro, this.gas)); const feet = new Map();
    const press = () => { const v = [...feet.values()], n0 = T.n; T.n = v.includes('n') ? 1 : 0; if (T.n && !n0) this.g.tapNos(this.at); T.t = T.n || v.includes('g') ? 1 : 0; this.nitro.classList.toggle('on', !!T.n); T.b = v.includes('b') ? 1 : 0; this.gas.classList.toggle('on', !!T.t); this.brk.classList.toggle('on', !!T.b); }, foot = (e) => { this.at = e.timeStamp; const b = this.gas.getBoundingClientRect(); feet.set(e.pointerId, e.clientX > b.left - 4 ? (!this.nitro.hidden && e.clientY < b.top - 3 ? 'n' : 'g') : 'b'); press(); };
    this.dropFeet = () => { feet.clear(); press(); }; this.pedals.addEventListener('pointerdown', (e) => { e.preventDefault(); try { this.pedals.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } foot(e); }); this.pedals.addEventListener('pointermove', (e) => { if (feet.has(e.pointerId)) foot(e); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) this.pedals.addEventListener(n, (e) => { feet.delete(e.pointerId); press(); });
    const space = (v) => { if (v) this.g.keys.Space = true; else delete this.g.keys.Space; };
    this.hand = hold(B('hand', 'Handbrake', 'Handbrake'), () => space(1), () => space(0)); this.tools = h('div.tools', {}, tap('out', 'Get out', [icon(I.out), h('small', {}, 'Get out')], () => action('KeyF')), tap('t', 'Radio on or off', icon(I.radio), () => action('KeyT')), tap('t', 'Change camera', icon(I.cam), () => action('KeyC')), tap('t', 'Put the car back on the road', icon(I.reset), () => action('KeyR')), hold(B('t', 'Horn', icon(I.horn)), () => game.snd.horn(true, game.entry.id), () => game.snd.horn(false)), (this.flipB = tap('t', 'Turn the car back onto its wheels', icon(I.flip), () => action('KeyV')))); const lift = (v) => () => { T.l = v; };
    this.up = hold(B('up', 'Fly up', [icon(I.up), h('small', {}, 'Up')]), lift(1), lift(0)); this.dn = hold(B('dn', 'Fly down', [icon(I.down), h('small', {}, 'Down')]), lift(-1), lift(0)); this.lift = h('div.lift', { hidden: true }, this.up, this.dn); this.leap = tap('leap', 'Jump', [h('i', {}), icon(I.up), h('small', {}, 'Jump')], () => action('KeyE')); this.leap.hidden = true;
    this.gears = h('div.gears', { hidden: true }, tap('t', 'Shift down', '−', () => action('KeyQ')), h('b', {}, 'Gear'), tap('t', 'Shift up', '+', () => action('KeyE')));
    this.ctx = h('div.ctx', { role: 'status' }); this.jump = hold(B('jump', 'Jump', icon(I.jump)), () => space(1), () => space(0)); this.acts = h('div.acts', {}, this.ctx, this.jump); this.action = action; this.tap = tap;
    this.foot = h('div.foot-set', {}, this.zone, this.acts); this.drive = h('div.drive-set', { hidden: true }, this.tools, this.gears, this.steer, this.hand, this.lift, this.leap, this.pedals); this.el = h('div', { id: 'pad' }, this.foot, this.drive); this.mode(game.mode); document.addEventListener('gesturestart', (e) => e.preventDefault());
  }
  release() { this.dropStick(); this.dropSteer(); this.dropFeet(); this.t.l = 0; delete this.g.keys.Space; for (const e of this.el.querySelectorAll('.on')) e.classList.remove('on'); }
  mode(m) { this.release(); this.foot.hidden = m === 'drive'; this.drive.hidden = m !== 'drive'; this.sync(this.nr, this.us); }
  // Buttons for whatever is in reach
  sync(near, use) {
    this.nr = near; this.us = use; clear(this.ctx); const g = this.g; const nos = !!(g.mode === 'drive' && g.veh && g.veh.st.nos); this.nitro.hidden = !nos; if (nos) { this.nitroT.textContent = g.veh.ev ? 'Boost' : 'Nitrous'; this.nitro.classList.toggle('ev', g.veh.ev); } const fly = !!(nos && g.veh.st.nos.fly && !g.race && !use); this.lift.hidden = !fly; this.leap.hidden = !(g.mode === 'drive' && g.veh && g.veh.st.jump && !g.race && !use); this.el && this.el.classList.toggle('fly', fly); if (!fly) this.t.l = 0; this.air(); this.g.touch && this.el && this.el.classList.toggle('nos', nos); if (g.mode === 'drive') { this.gears.hidden = !g.veh || g.veh.auto || g.veh.rat.length < 2; } const el = [];
    if (use) { const id = use.act[1], c = !use.label && CARS.find((q) => q.id === id); el.push(this.tap('go.sign', use.label || `Buy the ${c.name}`, use.label || `Buy, $RS ${dealerPrice(id).toLocaleString('en-US')}`, () => this.action('KeyE'))); } if (near) el.push(this.tap('go.sign', `Get in the ${g.car.S.name}`, 'Get in', () => this.action('KeyF')));
    this.ctx.append(...el); if (g.mode === 'drive' && use) this.drive.prepend(this.ctx); else if (this.ctx.parentNode !== this.acts) this.acts.prepend(this.ctx);
  }
  // In the air the Down button takes the handbrake's place
  air() { const f = !!(this.g.veh && this.g.veh.flying) && !this.lift.hidden; if (f === this.inAir) return; this.inAir = f; this.hand.hidden = f; this.dn.hidden = !f; if (!f && this.t.l < 0) this.t.l = 0; }
  hop(k, on) { const q = Math.round(k * 50) / 50; if (q !== this.hq) { this.hq = q; this.leap.style.setProperty('--n', q); this.leap.classList.toggle('ready', on); } }
  // Point out the flip button while the car is on its roof or jammed
  need(on) { this.flipB.classList.toggle('want', !!on); }
  // How full the nitrous tank is, on the button itself
  tank(n, q, dry, u = 0) { this.air(); const w = Math.round(n * 200) / 200, c = u > 0.05 ? 'ultra' : q > 0.05 ? 'burn' : dry ? 'low' : n > 0.995 ? 'full' : ''; if (w !== this.tw) { this.tw = w; this.nitro.style.setProperty('--n', w); } if (c !== this.tc) { for (const k of ['burn', 'low', 'full', 'ultra']) this.nitro.classList.toggle(k, k === c); this.tc = c; } }
}
