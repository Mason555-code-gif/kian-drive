// Satellite minimap and the full-screen map it expands into.
import { h, ICON, clear } from './dom.js';
import { clamp } from '../math.js';
import { HALF, WORLD, LAKE, CIRCUIT, AIRFIELD, BAY } from '../world/plan.js';
import { DISTRICTS } from '../world/world.js';
import { ISLE } from '../world/isle.js';
import { VN } from '../world/venues.js';
import { LMAX, TILE } from '../world/sat.js';
import { away as far } from '../game/units.js';

const KEEP = 76, SEA = '#17415a', SOUTH = ISLE.z1 + 120; // tiles held in memory; the outer island carries the map on past the main square
// Nothing but water, so no picture is needed
const sea = (X, Z, S) => Z >= SOUTH || (Z >= HALF && Z + S <= ISLE.z0 && (X > 700 || X + S < -700));
// Streams satellite tiles from the world worker and keeps the recently used ones.
export class Satellite {
  constructor(game) { this.g = game; this.m = new Map(); this.busy = 0; this.t = 0; this.want = []; this.fns = new Set(); this.get(0, 0, 0); }
  key(L, i, j) { return L * 1e6 + i * 1e3 + j; }
  get(L, i, j) { const k = this.key(L, i, j), e = this.m.get(k); if (e) { e.t = this.t; return e.b; } this.want.push([L, i, j]); return null; }
  pump(cx, cz) {
    const W = this.want; if (W.length) { const d = ([L, i, j]) => { const S = WORLD / (1 << L); return L === 0 ? -1 : Math.hypot(-HALF + (i + 0.5) * S - cx, -HALF + (j + 0.5) * S - cz) / S; }; W.sort((a, b) => d(a) - d(b)); }
    for (const [L, i, j] of W) { if (this.busy > 1) break; const k = this.key(L, i, j); if (this.m.has(k)) continue; const e = { b: null, t: this.t }; this.m.set(k, e); this.busy++; this.g.world.satTile(L, i, j).then((b) => { this.busy--; if (b) e.b = b; else this.m.delete(k); for (const f of this.fns) f(); }); } this.want = [];
    if (this.m.size > KEEP) { const old = [...this.m].filter(([k, e]) => e.b && k >= 1e6 && e.t < this.t).sort((a, b) => a[1].t - b[1].t); for (const [k, e] of old.slice(0, this.m.size - KEEP)) { if (e.b.close) e.b.close(); this.m.delete(k); } }
  }
  // Draw everything visible within radius R of (cx,cz). The context is already in world metres; ppm = device pixels per metre.
  draw(x, cx, cz, rx, rz, ppm) {
    this.t++; const L = clamp(Math.ceil(Math.log2((WORLD * ppm) / TILE) - 0.45), 0, LMAX), S = WORLD / (1 << L), n = 1 << L, e = 0.6 / ppm; x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'medium';
    for (let j = Math.max(0, Math.floor((cz - rz + HALF) / S)); j <= Math.min(2 * n - 1, Math.floor((cz + rz + HALF) / S)); j++) for (let i = Math.max(0, Math.floor((cx - rx + HALF) / S)); i <= Math.min(n - 1, Math.floor((cx + rx + HALF) / S)); i++) {
      const X = -HALF + i * S, Z = -HALF + j * S; if (sea(X, Z, S)) continue; const b = this.get(L, i, j); if (b) { x.drawImage(b, X, Z, S + e, S + e); continue; }
      for (let q = 1; q <= L; q++) { const a = this.m.get(this.key(L - q, i >> q, j >> q)); if (!a || !a.b) continue; a.t = this.t; const w = TILE / (1 << q); x.drawImage(a.b, (i - ((i >> q) << q)) * w, (j - ((j >> q) << q)) * w, w, w, X, Z, S + e, S + e); break; }
    } this.pump(cx, cz);
  }
}
// Map symbols: rounded dark tiles with a coloured glyph, drawn once and reused.
const BLIP = { dealer: '#ffd35a', customs: '#ff9a4d', fuel: '#8fd6ff', mart: '#8ff0b4', cafe: '#f1c9a0', sight: '#ffffff' };
const glyph = {
  dealer: (x) => { x.beginPath(); x.moveTo(-8, 3); x.lineTo(-7, -1); x.lineTo(-4.4, -5); x.lineTo(4.4, -5); x.lineTo(7, -1); x.lineTo(8, 3); x.lineTo(8, 5); x.lineTo(-8, 5); x.closePath(); x.fill(); x.fillRect(-7.4, 4, 3, 3); x.fillRect(4.4, 4, 3, 3); x.fillStyle = '#16181a'; x.beginPath(); x.moveTo(-5, -1.2); x.lineTo(-3.5, -3.6); x.lineTo(3.5, -3.6); x.lineTo(5, -1.2); x.fill(); x.fillRect(-6.4, 1, 2.6, 1.6); x.fillRect(3.8, 1, 2.6, 1.6); },
  fuel: (x) => { x.beginPath(); x.roundRect(-6, -7, 8, 14, 1.4); x.fill(); x.lineWidth = 1.6; x.beginPath(); x.moveTo(2, 0); x.lineTo(4.4, 0); x.lineTo(4.4, 4); x.bezierCurveTo(4.4, 6.4, 7, 6.4, 7, 4); x.lineTo(7, -2.4); x.lineTo(4.6, -5); x.stroke(); x.fillStyle = '#16181a'; x.fillRect(-4.3, -5.2, 4.6, 3.8); },
  mart: (x) => { x.beginPath(); x.moveTo(-6.4, -2.6); x.lineTo(6.4, -2.6); x.lineTo(5.4, 7); x.lineTo(-5.4, 7); x.closePath(); x.fill(); x.lineWidth = 1.7; x.beginPath(); x.arc(0, -2.8, 3.4, Math.PI, 0); x.stroke(); },
  cafe: (x) => { x.beginPath(); x.moveTo(-6, -4); x.lineTo(4, -4); x.lineTo(3.2, 5); x.lineTo(-5.2, 5); x.closePath(); x.fill(); x.lineWidth = 1.6; x.beginPath(); x.arc(4.4, -0.6, 2.4, -1.5, 1.5); x.stroke(); x.fillRect(-7, 6, 12, 1.3); },
  sight: (x) => { x.beginPath(); x.moveTo(-8, 7); x.lineTo(-8, -7); x.lineTo(8, -7); x.lineTo(8, 7); x.lineTo(3.6, 7); x.lineTo(3.6, 1); x.arc(0, 1, 3.6, 0, Math.PI, true); x.lineTo(-3.6, 7); x.closePath(); x.fill(); x.fillRect(-9, -8.6, 18, 2); },
  customs: (x) => { x.rotate(Math.PI / 4); x.fillRect(-1.6, -3, 3.2, 11); x.beginPath(); x.arc(0, -4.4, 4.3, -0.95, Math.PI + 0.95); x.lineTo(-1.5, -4.6); x.lineTo(1.5, -4.6); x.closePath(); x.fill(); },
};
const sprites = {}; const sprite = (t) => { if (sprites[t]) return sprites[t]; const c = document.createElement('canvas'); c.width = c.height = 72; const x = c.getContext('2d'); x.translate(36, 36); x.scale(2.7, 2.7); x.fillStyle = 'rgba(20,22,24,.93)'; x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 1; x.beginPath(); x.roundRect(-12, -12, 24, 24, 7); x.fill(); x.stroke(); x.fillStyle = x.strokeStyle = BLIP[t]; x.lineCap = x.lineJoin = 'round'; glyph[t](x); return (sprites[t] = c); };
const blip = (x, t, px, py, s) => x.drawImage(sprite(t), px - s / 2, py - s / 2, s, s);
const pin = (x, px, py, u) => { x.save(); x.translate(px, py); x.scale(u, u); x.fillStyle = '#d3362b'; x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(-11, -13, -8, -23, 0, -23); x.bezierCurveTo(8, -23, 11, -13, 0, 0); x.fill(); x.stroke(); x.fillStyle = '#fff'; x.beginPath(); x.arc(0, -15, 3, 0, 7); x.fill(); x.restore(); };
const own = (x, px, py, u) => { x.save(); x.translate(px, py); x.scale(u, u); x.fillStyle = '#006b4f'; x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.roundRect(-10, -8, 20, 16, 5); x.fill(); x.stroke(); x.fillStyle = '#fff'; x.fillRect(-5, -1, 10, 4); x.fillRect(-3, -4, 6, 3); x.restore(); };
const arrow = (x, px, py, a, u) => { x.save(); x.translate(px, py); x.rotate(a); x.scale(u, u); x.beginPath(); x.moveTo(0, -11); x.lineTo(8, 9); x.lineTo(0, 5); x.lineTo(-8, 9); x.closePath(); x.fillStyle = '#fff'; x.strokeStyle = '#16181a'; x.lineWidth = 3; x.lineJoin = 'round'; x.stroke(); x.fill(); x.restore(); };
const route = (x, R, k) => { if (!R || R.length < 2) return; x.lineCap = x.lineJoin = 'round'; x.beginPath(); x.moveTo(R[0][0], R[0][1]); for (const p of R) x.lineTo(p[0], p[1]); x.lineWidth = Math.max(11, 7 / k); x.strokeStyle = 'rgba(18,14,30,.85)'; x.stroke(); x.lineWidth = Math.max(7, 4.6 / k); x.strokeStyle = '#c06bff'; x.stroke(); };
const fit = (c) => { const d = Math.min(2, devicePixelRatio || 1), W = Math.round(c.clientWidth * d), H = Math.round(c.clientHeight * d); if (!W) return null; if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } return [c.getContext('2d'), d, W, H]; };

export class MiniMap {
  constructor(game, sat, api) { this.g = game; this.s = sat; this.c = h('canvas', {}); this.name = h('p'); this.el = h('button.radar', { ariaLabel: 'Minimap. Open the full map', onclick: () => api.open('map') }, this.c, this.name); this.zoom = 0.5; }
  draw() {
    const g = this.g, F = fit(this.c); if (!F) return; const [x, d, W, H] = F, c = this.c, f = g.focus(), drv = g.mode === 'drive', yaw = drv ? g.veh.yaw : g.yaw, sp = drv ? g.veh.speed : 0; this.zoom += ((drv ? 0.6 - Math.min(0.32, sp * 0.0055) : 0.95) - this.zoom) * 0.08; const k = (this.k = this.zoom * d * (c.clientWidth / 230)), rot = g.prof.set.minimap === 'rotate', a = rot ? yaw + Math.PI : 0, ca = Math.cos(a), sa = Math.sin(a), ox = W / 2, oy = H * (rot ? 0.66 : 0.5);
    x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = SEA; x.fillRect(0, 0, W, H); x.translate(ox, oy); x.rotate(a); x.scale(k, k); x.translate(-f.x, -f.z); const R = (Math.hypot(W, H) * (rot ? 0.62 : 0.5)) / k; this.s.draw(x, f.x, f.z, R, R, k); route(x, g.route, k); x.setTransform(1, 0, 0, 1, 0, 0);
    const P = (px, pz) => { const u = (px - f.x) * k, v = (pz - f.z) * k; return [ox + u * ca - v * sa, oy + u * sa + v * ca]; }, B = (px, pz, m) => { const q = P(px, pz); return q[0] > -m && q[1] > -m && q[0] < W + m && q[1] < H + m ? q : null; };
    for (const v of g.world.venues.list) { if ((v.t === 'mart' || v.t === 'cafe') && k < 0.55 * d) continue; const q = B(v.x, v.z, 10 * d); if (q) blip(x, v.t, q[0], q[1], 23 * d); } for (const v of g.world.sights) { const q = B(v.x, v.z, 10 * d); if (q) blip(x, 'sight', q[0], q[1], 23 * d); }
    const E = (p) => { const q = P(p.x, p.z), m = 14 * d, dx = q[0] - ox, dy = q[1] - oy, s = Math.min(1, (dx > 0 ? W - m - ox : ox - m) / (Math.abs(dx) || 1), (dy > 0 ? H - m - oy : oy - m) / (Math.abs(dy) || 1)); return [ox + dx * s, oy + dy * s]; };
    if (g.veh && !drv) { const q = E(g.car.group.position); own(x, q[0], q[1], d * 0.95); } if (g.way) { const q = E(g.way); pin(x, q[0], q[1] + 6 * d, d); } arrow(x, ox, oy, a - (drv ? g.veh.yaw : g.me.yaw) - Math.PI, d * 0.95);
    if (rot) { const q = E({ x: f.x, z: f.z - 1e5 }); x.fillStyle = 'rgba(20,22,24,.9)'; x.beginPath(); x.arc(q[0], q[1], 10 * d, 0, 7); x.fill(); x.fillStyle = '#fff'; x.font = `800 ${13 * d}px Overpass, "Segoe UI", sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('N', q[0], q[1] + d); }
    const r = drv && g.veh.road, nm = (r && r.line >= 0 && r.name) || g.place || '', t = g.way && g.routeLen ? `${far(g.routeLen)} to go` : nm; if (t !== this.t) this.name.textContent = this.t = t;
  }
}
const REGIONS = [['Kian Ring', 0, -2990], ['Mallory Bay Bridge', BAY.x, 1690], ['Halden Circuit', CIRCUIT.x - 60, CIRCUIT.z], ['Kestrel Airfield', AIRFIELD.x, AIRFIELD.z + 175], ['Mount Halden', -560, -3760], ['Mirror Lake', LAKE.x + 520, LAKE.z + 120], [ISLE.bridge, 230, 5000], [ISLE.name, 150, ISLE.z - ISLE.R, 4]];
const SETS = { areas: 'Areas', sights: 'Landmarks', dealer: 'Dealerships', stops: 'Shops, fuel, mods' };
export class BigMap {
  constructor(game, sat, mini, api) {
    this.g = game; this.s = sat; this.mini = mini; this.api = api; this.k = 0.12; this.x = 0; this.z = 0; this.set = 'areas'; this.keys = new Set(); this.c = h('canvas', { 'aria-label': 'Satellite map. Click to set a waypoint, drag to move, scroll to zoom.' }); this.side = h('aside.live');
    const Z = (t, n, f) => h('button.btn', { ariaLabel: n, title: n, onclick: f }, t); this.el = h('div.win', { id: 'map', hidden: true }, this.c, h('header', {}, h('h2', {}, 'Kian'), h('button.x', { ariaLabel: 'Close map', onclick: () => api.close() }, ICON.x())), h('div.zoom.live', {}, Z('+', 'Zoom in', () => this.zoomBy(1.7)), Z('−', 'Zoom out', () => this.zoomBy(1 / 1.7)), h('button.btn', { ariaLabel: 'Centre on me', title: 'Centre on me', onclick: () => { const f = game.focus(); this.fly(f.x, f.z, Math.max(this.k, 0.5)); } }, 'Me')), this.side, h('p.foot', {}, 'Click to set a waypoint. Drag to move, scroll to zoom.'));
    const c = this.c, pts = new Map(); let moved = 0, pinch = 0; const rel = (e) => { const b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    c.addEventListener('pointerdown', (e) => { pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 1) moved = 0; pinch = 0; this.anim = null; try { c.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } });
    c.addEventListener('pointermove', (e) => { const p = pts.get(e.pointerId); if (!p) { const q = this.hit(...rel(e)); if (q !== this.hov) { this.hov = q; c.style.cursor = q ? 'pointer' : ''; this.draw(); } return; } const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; moved += Math.abs(dx) + Math.abs(dy); if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) this.zoomAt(d / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch = d; moved += 9; } this.move(-dx / pts.size, -dy / pts.size); });
    const up = (e) => { if (!pts.delete(e.pointerId)) return; pinch = 0; if (e.type === 'pointerup' && !pts.size && moved < 7) this.click(...rel(e)); }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('wheel', (e) => { e.preventDefault(); this.anim = null; this.zoomAt(Math.exp(-clamp(e.deltaY, -240, 240) * 0.0016), ...rel(e)); }, { passive: false });
    const K = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Equal: '+', NumpadAdd: '+', Minus: '-', NumpadSubtract: '-' }; addEventListener('keydown', (e) => { const q = K[e.code]; if (this.el.hidden || !q || e.ctrlKey || e.metaKey) return; e.preventDefault(); if (!this.keys.size) requestAnimationFrame((t) => this.glide(t, t)); this.keys.add(q); }); addEventListener('keyup', (e) => this.keys.delete(K[e.code])); addEventListener('blur', () => this.keys.clear());
    const w = game.world, o = [0, 0], G = w.grids[0]; this.areas = [...DISTRICTS.map((d) => { G.toWorld(d[1], d[2] - (d[1] || d[2] ? 0 : 190), o); return [d[0], o[0], o[1], d[0] === 'Downtown Kian' ? 2 : 1]; }), ...w.quarters.map((q) => [...q, 3]), ...w.grids.slice(1).map((g) => [g.name, g.cx, g.cz, 1]), ...REGIONS.map((r) => [r[0], r[1], r[2], r[3] || 0])]; sat.fns.add(() => { if (!this.el.hidden) this.queue(); });
  }
  size() { return [this.c.clientWidth || innerWidth, this.c.clientHeight || innerHeight]; }
  at(px, py) { const [w, q] = this.size(); return [this.x + (px - w / 2) / this.k, this.z + (py - q / 2) / this.k]; }
  // The further out the map is zoomed, the closer the view keeps to the middle; right out, the city and the island are both in it
  lim() { const [w, q] = this.size(); this.k = clamp(this.k, Math.min(w / (WORLD * 1.02), q / ((HALF + SOUTH) * 1.02)), 2.6); const in1 = (v, lo, hi, half) => { const m = half * clamp((half * 4) / (hi - lo) - 1, 0, 1); return lo + m > hi - m ? (lo + hi) / 2 : clamp(v, lo + m, hi - m); }; this.x = in1(this.x, -HALF, HALF, w / this.k / 2); this.z = in1(this.z, -HALF, SOUTH, q / this.k / 2); }
  move(dx, dy) { this.x += dx / this.k; this.z += dy / this.k; this.lim(); this.queue(); }
  zoomAt(f, px, py) { const a = this.at(px, py); this.k *= f; this.lim(); const b = this.at(px, py); this.x += a[0] - b[0]; this.z += a[1] - b[1]; this.lim(); this.queue(); }
  zoomBy(f) { this.fly(this.x, this.z, clamp(this.k * f, 0.02, 2.6)); }
  queue() { if (this.q) return; this.q = requestAnimationFrame(() => { this.q = 0; if (!this.el.hidden) this.draw(); }); }
  glide(t, l) { if (!this.keys.size || this.el.hidden) { this.keys.clear(); return; } const s = Math.min(50, t - l) * 0.75, K = this.keys, [w, q] = this.size(); this.anim = null; if (K.has('+')) this.zoomAt(1 + s * 0.0022, w / 2, q / 2); if (K.has('-')) this.zoomAt(1 / (1 + s * 0.0022), w / 2, q / 2); this.move(((K.has('r') ? 1 : 0) - (K.has('l') ? 1 : 0)) * s, ((K.has('d') ? 1 : 0) - (K.has('u') ? 1 : 0)) * s); requestAnimationFrame((n) => this.glide(n, t)); }
  // Animated camera move
  fly(x, z, k, ms = 380) { const a = { x: this.x, z: this.z, k: this.k }, tk = (this.anim = {}); if (matchMedia('(prefers-reduced-motion:reduce)').matches) ms = 1; const t0 = performance.now(), step = () => { if (this.anim !== tk || this.el.hidden) return; const t = clamp((performance.now() - t0) / ms, 0, 1), e = 1 - Math.pow(1 - t, 3); this.k = a.k * Math.pow(k / a.k, e); this.x = a.x + (x - a.x) * e; this.z = a.z + (z - a.z) * e; this.lim(); this.draw(); if (t < 1) requestAnimationFrame(step); }; step(); }
  // Opens out of the minimap's frame
  open() { const f = this.g.focus(), r = this.mini.c.getBoundingClientRect(), [w, q] = this.size(); this.hov = null; this.keys.clear(); this.panel(); this.x = f.x; this.z = f.z; this.k = (this.mini.k || 1) / Math.min(2, devicePixelRatio || 1); const to = clamp(Math.min(w, q) / 2600, 0.16, 0.5); if (r.width && this.el.animate && !matchMedia('(prefers-reduced-motion:reduce)').matches) this.el.animate([{ clipPath: `inset(${r.top}px ${w - r.right}px ${q - r.bottom}px ${r.left}px round 14px)` }, { clipPath: 'inset(0px 0px 0px 0px round 0px)' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' }); this.fly(f.x, f.z, to, 480); }
  close() { this.anim = null; this.keys.clear(); }
  shown(v) { return v.t === 'sight' ? this.k > 0.1 : v.t === 'dealer' || v.t === 'customs' ? this.k > 0.085 : v.t === 'fuel' ? this.k > 0.17 : this.k > 0.3; }
  hit(px, py) { const [w, q] = this.size(); let b = null, bd = 15; for (const v of [...this.g.world.venues.list, ...this.g.world.sights]) { if (!this.shown(v)) continue; const d = Math.hypot((v.x - this.x) * this.k + w / 2 - px, (v.z - this.z) * this.k + q / 2 - py); if (d < bd) { bd = d; b = v; } } return b; }
  click(px, py) { const g = this.g, W = g.way, [w, q] = this.size(); if (W && Math.hypot((W.x - this.x) * this.k + w / 2 - px, (W.z - this.z) * this.k + q / 2 - 12 - py) < 17) { g.setWay(); this.dest = ''; this.panel(); this.draw(); return; } const v = this.hit(px, py), p = v ? [v.x, v.z] : this.at(px, py); this.pick(p[0], p[1], v && this.title(v)); }
  title(v) { return v.t === 'dealer' ? `${v.name} dealership` : v.name; }
  pick(x, z, name, fly) { const g = this.g; x = clamp(x, -HALF, HALF); z = clamp(z, -HALF, SOUTH); const n = g.nearest(x, z, 2500); if (!n) { this.api.toast('No road near that spot'); return; } g.setWay(n.x, n.z); this.dest = name || g.world.place(n.x, n.z); g.snd.click(); this.panel(); if (fly) this.fly(n.x, n.z, Math.max(this.k, 0.42)); else this.draw(); }
  panel() {
    const s = clear(this.side), g = this.g, W = g.way; if (W) { const f = g.focus(), R = g.route; let l = 0; if (R) for (let i = 1; i < R.length; i++) l += Math.hypot(R[i][0] - R[i - 1][0], R[i][1] - R[i - 1][1]); s.append(h('h3', {}, this.dest || g.world.place(W.x, W.z)), h('p', {}, R ? `${far(l)} by road` : `${far(Math.hypot(W.x - f.x, W.z - f.z))} in a straight line`), h('button.sign-btn', { onclick: () => this.api.close() }, 'Follow route'), h('div.two', {}, h('button.btn', { onclick: () => { const { x, z } = W; g.setWay(); this.api.close(); g.travel(x, z); } }, 'Fast travel'), h('button.btn', { onclick: () => { g.setWay(); this.dest = ''; this.panel(); this.draw(); } }, 'Clear'))); }
    s.append(h('div.segs.tabsm', { role: 'group', 'aria-label': 'Kinds of place' }, Object.keys(SETS).map((k) => h('button.chip', { 'aria-pressed': String(k === this.set), onclick: () => { this.set = k; this.panel(); } }, SETS[k])))); const go = (n, x, z) => h('button.chip', { 'aria-pressed': String(!!W && this.dest === n), onclick: () => this.pick(x, z, n, true) }, n), L = g.world.venues.list, f = g.focus(), near = (t) => L.filter((v) => v.t === t).sort((a, b) => Math.hypot(a.x - f.x, a.z - f.z) - Math.hypot(b.x - f.x, b.z - f.z)).slice(0, 2);
    s.append(h('div.segs.places', {}, this.set === 'areas' ? this.areas.map((a) => go(a[0], a[1], a[2])) : this.set === 'sights' ? g.world.sights.map((v) => go(v.name, v.x, v.z)) : this.set === 'dealer' ? L.filter((v) => v.t === 'dealer').sort((a, b) => (a.name < b.name ? -1 : 1)).map((v) => h('button.chip', { 'aria-pressed': String(!!W && this.dest === this.title(v)), onclick: () => this.pick(v.x, v.z, this.title(v), true) }, v.name)) : ['customs', 'fuel', 'mart', 'cafe'].flatMap((t) => near(t).map((v) => h('button.chip', { onclick: () => this.pick(v.x, v.z, v.name, true) }, `${v.name}, ${far(Math.hypot(v.x - f.x, v.z - f.z))}`)))));
  }
  draw() {
    const F = fit(this.c); if (!F) return; const [x, d, W, H] = F, k = this.k * d, g = this.g; x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = SEA; x.fillRect(0, 0, W, H); x.setTransform(k, 0, 0, k, W / 2 - this.x * k, H / 2 - this.z * k); this.s.draw(x, this.x, this.z, W / 2 / k, H / 2 / k, k); route(x, g.route, k); x.setTransform(1, 0, 0, 1, 0, 0);
    const P = (a, b) => [(a - this.x) * k + W / 2, (b - this.z) * k + H / 2], text = (t, px, py, s, al = 'center') => { x.font = `800 ${s * d}px Overpass, "Segoe UI", sans-serif`; x.textAlign = al; x.textBaseline = 'middle'; x.lineWidth = 4 * d; x.lineJoin = 'round'; x.strokeStyle = 'rgba(16,20,22,.88)'; x.strokeText(t, px, py); x.fillStyle = '#fff'; x.fillText(t, px, py); };
    const S0 = g.world.sights[0] || { t: '' };
    for (const [n, a, b, big] of this.areas) { if (this.k > (big ? 1.1 : 3) || (!big && this.k < 0.09) || (big === 1 && this.k < 0.075) || (big === 3 && this.k < 0.13)) continue; const [px, py] = P(a, b); if (px < -200 || py < -50 || px > W + 200 || py > H + 50) continue; const low = this.shown(S0) && g.world.sights.some((v) => Math.abs((v.x - a) * k) < 80 * d && Math.abs((v.z - b) * k) < 30 * d) ? 28 * d : 0; text(n, px, py - low, big === 2 ? 24 : big === 3 ? 15 : big ? 17 : 15); }
    for (const v of [...g.world.venues.list, ...g.world.sights]) { if (!this.shown(v)) continue; const [px, py] = P(v.x, v.z); if (px < -40 || py < -40 || px > W + 40 || py > H + 40) continue; const on = v === this.hov; blip(x, v.t, px, py, (on ? 34 : this.k > 0.3 ? 28 : 23) * d); if (on || this.k > (v.t === 'dealer' ? 0.5 : v.t === 'sight' ? 0.26 : 1.15)) text(on ? this.title(v) + (v.t === 'dealer' || v.t === 'sight' ? '' : `, ${VN[v.t].toLowerCase()}`) : v.name, px, py + 24 * d, 14); }
    if (g.veh && g.mode !== 'drive') { const p = P(g.car.group.position.x, g.car.group.position.z); own(x, p[0], p[1], d * 1.1); } if (g.way) { const p = P(g.way.x, g.way.z); pin(x, p[0], p[1], d * 1.35); } const f = g.focus(), p = P(f.x, f.z); arrow(x, p[0], p[1], -(g.mode === 'drive' ? g.veh.yaw : g.me.yaw) - Math.PI, d * 1.2);
  }
}
