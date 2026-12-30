// What the start line shows: a question at the bottom of the screen that turns into the race clock,
// and the clock that flies to the middle at the end of the lap and becomes the final time.
import { h } from './dom.js';

const NS = 'http://www.w3.org/2000/svg', calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Seven segments: a top, b and c right, d bottom, e and f left, g middle
const T = 5.6, bar = (y) => `M11.500 ${y}l${T} ${-T}H${48.5 - T}l${T} ${T}l${-T} ${T}H${11.5 + T}z`, post = (x, y) => `M${x} ${y}l${T} ${T}V${y + 37 - T}l${-T} ${T}l${-T} ${-T}V${y + T}z`;
const SEG = [bar(10), post(50, 11.5), post(50, 51.5), bar(90), post(10, 51.5), post(10, 11.5), bar(50)], ON = { 0: 63, 1: 6, 2: 91, 3: 79, 4: 102, 5: 109, 6: 125, 7: 7, 8: 127, 9: 111, ' ': 0 }, WIDE = { '.': 20, ':': 26 };
const el = (n, a) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); return e; };
// A row of digits. ghost: unlit segments stay faintly visible, as on a real display.
class Led {
  constructor(cls = '') { this.el = el('svg', { class: `led ${cls}`, 'aria-hidden': 'true' }); this.g = el('g', { transform: 'skewX(-5)' }); this.el.append(this.g); this.form = ''; }
  set(t) {
    const form = t.replace(/[\d ]/g, '8'); if (form !== this.form) { this.form = form; this.g.replaceChildren(); this.d = []; let x = 0; for (const c of form) { const G = el('g', { transform: `translate(${x} 0)` }); if (c === '8') { const p = SEG.map((d) => el('path', { d })); G.append(...p); this.d.push({ G, p, m: 0 }); x += 62; } else { const w = WIDE[c]; for (const y of c === ':' ? [32, 68] : [90]) G.append(el('circle', { class: 'on', cx: w / 2, cy: y, r: 6.2 })); this.d.push({ G }); x += w; } this.g.append(G); } this.el.setAttribute('viewBox', `-10 0 ${x + 12} 100`); this.el.style.aspectRatio = `${x + 12} / 100`; }
    for (let i = 0; i < t.length; i++) { const q = this.d[i]; if (!q.p) continue; const m = ON[t[i]], z = m ^ q.m; if (z) { for (let k = 0; k < 7; k++) if (z & (1 << k)) q.p[k].classList.toggle('on', !!(m & (1 << k))); q.m = m; } }
  }
}
const ms = (t) => Math.floor(t * 1000 + 1e-6), pad = (n, k, c = '0') => String(n).padStart(k, c);
const secs = (t, k = 3) => { const m = ms(t); return `${pad(Math.floor(m / 1000), k, ' ')}.${pad(m % 1000, 3)}`; };
const mins = (t) => { const m = ms(t); return `${Math.floor(m / 60000)}:${pad(Math.floor(m / 1000) % 60, 2)}.${pad(m % 1000, 3)}`; };
const EASE = 'cubic-bezier(.32,.02,.12,1)';

export class LineClock {
  constructor(game) {
    this.g = game; this.led = new Led(); this.key = h('kbd', {}, 'Enter'); this.btn = h('button.lcgo', { type: 'button', onclick: (e) => { e.currentTarget.blur(); game.line.start(); } }, h('span', {}, 'Start'), this.key); this.fill = h('i.lcfill'); this.q = h('div.lcq', {}, h('span', {}, 'Start a time trial?'), this.btn); this.clk = h('div.lcc', {}, this.led.el);
    this.pill = h('div.lcp', { role: 'group', 'aria-label': 'Start line' }, this.fill, this.q, this.clk); this.bg = h('div.lfbg'); this.big = new Led(); this.old = new Led('old'); this.sub = new Led('sub'); this.fin = h('div.lfin', {}, h('div.lft', {}, this.big.el, this.old.el), h('div.lfs', {}, this.sub.el, h('span', {}, 'seconds'))); this.word = h('p', { role: 'status' });
    this.el = h('div.lc', { 'data-s': 'off' }, this.pill, this.bg, this.fin, this.word); this.an = new Set();
  }
  get s() { return this.el.dataset.s; } set s(v) { this.el.dataset.s = v; }
  play(e, k, o) { const a = e.animate(k, { easing: EASE, fill: 'both', ...o, duration: calm ? 1 : o.duration, delay: calm ? 0 : o.delay || 0 }); this.an.add(a); return a; }
  clear() { clearTimeout(this.tm); for (const a of this.an) a.cancel(); this.an.clear(); }
  ask() { this.clear(); const G = navigator.getGamepads && [...navigator.getGamepads()].some((q) => q && q.connected); this.key.textContent = G ? 'A' : 'Enter'; this.s = 'ask'; this.play(this.pill, [{ opacity: 0, transform: 'translateY(26px) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,1.15,.3,1)' }); }
  // Drove away, or the lap was given up
  away() { if (this.s !== 'ask' && this.s !== 'run') return; this.clear(); this.play(this.pill, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(22px) scale(.95)' }], { duration: 240, easing: 'ease-in' }); this.tm = setTimeout(() => { this.clear(); this.s = 'off'; }, 250); }
  // The green of the button floods the whole pill, which draws together round the digits as they light up
  go() {
    this.clear(); const A = this.pill.getBoundingClientRect(), b = this.btn.getBoundingClientRect(), cut = `inset(${b.top - A.top}px ${A.right - b.right}px ${A.bottom - b.bottom}px ${b.left - A.left}px round 10px)`; this.led.set(secs(0)); this.s = 'run'; const B = this.pill.getBoundingClientRect(), L = this.led.d, n = L.length;
    this.play(this.pill, [{ width: `${A.width}px`, height: `${A.height}px` }, { width: `${B.width}px`, height: `${B.height}px` }], { duration: 560, delay: 90 }); this.play(this.fill, [{ opacity: 1, clipPath: cut }, { opacity: 1, clipPath: 'inset(0px 0px 0px 0px round 16px)', offset: 0.42, easing: 'ease-in' }, { opacity: 0, clipPath: 'inset(0px 0px 0px 0px round 16px)' }], { duration: 640 });
    this.play(this.q, [{ opacity: 1, transform: 'translate(-50%,-50%)', filter: 'blur(0px)' }, { opacity: 0, transform: 'translate(-50%,-50%) scale(.9)', filter: 'blur(5px)' }], { duration: 230, easing: 'ease-in' }); L.forEach((q, i) => this.play(q.G, [{ opacity: 0 }, { opacity: 1 }], { duration: 170, delay: 300 + (i * 230) / n, easing: 'steps(3,end)' })); this.tm = setTimeout(() => this.clear(), 900);
  }
  // The clock stops where it is, glows for a moment, then flies to the middle and grows. Its thousandths stay; the seconds in front turn into minutes and seconds.
  done(t) {
    this.clear(); const s = secs(t), m = mins(t); this.led.set(s); const A = this.led.el.getBoundingClientRect(), P = this.pill.getBoundingClientRect(), R = this.el.getBoundingClientRect(); this.big.set(m); this.old.set(s); this.sub.set(secs(t, 0)); this.s = 'done'; this.word.textContent = `Final time ${m}`;
    const B = this.big.el.getBoundingClientRect(), F = this.fin.getBoundingClientRect(), top = this.fin.querySelector('.lft'), k = A.height / B.height, at = (r) => ({ left: `${r.left - R.left}px`, top: `${r.top - R.top}px`, width: `${r.width}px`, height: `${r.height}px` }), D = 1050, wait = 340, o = { duration: D, delay: wait };
    this.play(this.bg, [{ ...at(P), borderRadius: '16px' }, { ...at(F), borderRadius: '26px' }], o); this.play(top, [{ transform: `translate(${A.right - B.right}px,${A.bottom - B.bottom}px) scale(${k})` }, { transform: 'none' }], o); this.play(this.fin, [{ filter: 'brightness(1)' }, { filter: 'brightness(1.28)', offset: 0.35 }, { filter: 'brightness(1)' }], { duration: wait + 120, easing: 'ease-out' });
    // from the point on: the same in both. In front of it one fades into the other.
    const front = (q) => q.d.slice(0, q.form.indexOf('.')); for (const q of this.old.d.slice(this.old.form.indexOf('.'))) q.G.style.opacity = 0; for (const q of front(this.old)) this.play(q.G, [{ opacity: 1 }, { opacity: 0 }], { duration: 190, delay: wait + D * 0.46, easing: 'linear' }); front(this.big).forEach((q, i) => this.play(q.G, [{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: wait + D * 0.46 + 170 + i * 50, easing: 'linear' }));
    this.play(this.fin.querySelector('.lfs'), [{ opacity: 0, transform: 'translateY(-55%)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: wait + D * 0.82, easing: 'cubic-bezier(.2,.9,.25,1)' }); this.tm = setTimeout(() => { this.clear(); this.s = 'hold'; this.tm = setTimeout(() => this.hide(), 5600); }, calm ? 60 : wait + D + 700);
  }
  hide() { for (const e of [this.bg, this.fin]) this.play(e, [{ opacity: 1 }, { opacity: 0 }], { duration: 480, easing: 'ease-in' }); this.tm = setTimeout(() => { this.clear(); this.s = 'off'; this.word.textContent = ''; }, 500); }
  // No trace of it: another race, the main menu
  off() { this.clear(); this.s = 'off'; this.word.textContent = ''; }
  draw() { if (this.s === 'run') this.led.set(secs(this.g.line.t)); }
}
