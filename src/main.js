// Start-up, input routing and window management.
import { Game, CAMS } from './game/game.js';
import { Profile } from './game/profile.js';
import { Sound } from './game/audio.js';
import { Hud } from './ui/hud.js';
import { Satellite, MiniMap, BigMap } from './ui/map.js';
import { CarsWindow } from './ui/cars.js';
import { Menu } from './ui/menu.js';
import { h } from './ui/dom.js';

const $ = (id) => document.getElementById(id), canvas = $('view'), prof = new Profile(), snd = new Sound(), game = new Game(canvas, prof, snd), Q = new URLSearchParams(location.search); snd.vol = prof.set.vol; game.debug = Q.has('debug'); if (Q.get('q')) prof.set.quality = Q.get('q');
let hud, wins, open = null, started = false, last = 0; window.GAME = game;

const fail = (m) => { $('booterr').textContent = m; $('booterr').hidden = false; $('bootfine').hidden = true; $('bootmsg').textContent = 'Road closed'; };
const progress = (f, m) => { $('bootkm').textContent = Math.max(0, Math.round(40 * (1 - f))); if (m) $('bootmsg').textContent = m; };

const api = {
  open(n, tab, opt) { if (!started || (open === n && !tab)) return; if (open) api.close(true); open = n; const w = wins[n]; w.el.hidden = false; if (document.pointerLockElement) document.exitPointerLock(); game.keys = {}; game.paused = true; hud.el.classList.add('off'); w.open(tab, opt); snd.click(); },
  close(swap) { if (!open) return; const w = wins[open]; if (w.close) w.close(); w.el.hidden = true; open = null; game.paused = false; hud.el.classList.remove('off'); hud.wallet(); if (!swap) snd.click(); game.keys = {}; if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); },
  toast(t) { hud.toast(t); if (open) flash(t); },
};
// Messages while a window covers the HUD.
let fl; function flash(t) { if (fl) fl.remove(); fl = h('div.toasts', { style: { zIndex: 40, top: '74px' }, role: 'status' }, h('div.toast', { style: { background: '#fff', color: '#16181a' } }, t)); $('ui').append(fl); const e = fl; setTimeout(() => e.remove(), 2400); }

function action(c) {
  if (c === 'Escape') { if (open) api.close(); else api.open('menu'); return; } if (c === 'KeyG') { open === 'cars' ? api.close() : api.open('cars'); return; } if (c === 'KeyM') { open === 'map' ? api.close() : api.open('map'); return; } if (open) return; const d = game.mode === 'drive';
  if (c === 'KeyE' && game.use) { use(game.use); return; }
  if (c === 'KeyF') game.toggleCar(); else if (c === 'KeyC' && d) { game.camMode = (game.camMode + 1) % CAMS.length; game.camSnap = true; game.pipe.first = true; hud.toast(`${CAMS[game.camMode]} camera`, 1200); } else if (c === 'KeyR' && d) game.reset(); else if (c === 'KeyL' && d) { game.lights = game.car.L.head < 0.5; hud.toast(game.lights ? 'Headlights on' : 'Headlights off', 1200); } else if (c === 'KeyZ' && d) game.ind = game.ind === -1 ? 0 : -1; else if (c === 'KeyX' && d) game.ind = game.ind === 1 ? 0 : 1; else if (c === 'KeyV' && d) game.ind = game.ind === 2 ? 0 : 2; else if ((c === 'KeyE' || c === 'KeyQ') && d) { const v = game.veh; if (v.auto) return; if (c === 'KeyQ' && v.gear === 1 && v.fwd < 2) v.gear = -1; else if (c === 'KeyE' && v.gear === -1) v.gear = 1; else v.shift(c === 'KeyE' ? 1 : -1); } else if (c === 'KeyN') { game.setHour((game.hour + 1) % 24); hud.toast(`Time is now ${String(Math.floor(game.hour)).padStart(2, '0')}:00`, 1400); } else if (c === 'KeyP') hud.perf.hidden = !hud.perf.hidden;
}
// What happens at a counter, a display car or a mod bay
function use(p) {
  const [k, a, b] = p.act; if (k === 'drink') { if (!prof.spend(a)) { snd.deny(); return; } snd.cash(); hud.wallet(); hud.toast(p.v.t === 'cafe' ? 'Coffee to go. You run faster for a minute' : 'Refreshed. You run faster for a minute'); game.boostT = 60; }
  else if (k === 'mods') api.open('cars', 'modify', { uid: game.entry && game.entry.uid }); else if (k === 'car') api.open('cars', 'shop', { brand: b, id: a, venue: p.v }); else if (k === 'dealer') api.open('cars', 'shop', { brand: a, venue: p.v });
}
function bindInput() {
  const typing = (e) => /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'range';
  addEventListener('keydown', (e) => { if (!started || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return; const nav = open && /^(Tab|Enter|Space|Arrow)/.test(e.code); if (nav) return; if (/^(Space|Arrow|Tab|Slash|Quote)/.test(e.code)) e.preventDefault(); if (e.code === 'Tab') return; if (e.repeat) return; game.keys[e.code] = true; if (e.code === 'KeyH' && game.mode === 'drive' && !open) snd.horn(true, game.entry.id); action(e.code); });
  addEventListener('keyup', (e) => { delete game.keys[e.code]; if (e.code === 'KeyH') snd.horn(false); }); addEventListener('blur', () => { game.keys = {}; snd.horn(false); });
  // mouse look: pointer lock on foot, drag while driving
  let drag = null; canvas.addEventListener('pointerdown', (e) => { if (!started || open) return; canvas.focus(); drag = [e.clientX, e.clientY]; if (e.pointerType === 'mouse' && game.mode === 'foot' && !document.pointerLockElement && canvas.requestPointerLock) { try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* embedded pages may refuse; dragging still works */ } } }); addEventListener('pointermove', (e) => { if (!started || open) return; if (document.pointerLockElement === canvas) game.look(e.movementX, e.movementY); else if (drag) { game.look((e.clientX - drag[0]) * 1.4, (e.clientY - drag[1]) * 1.4); drag = [e.clientX, e.clientY]; } }); addEventListener('pointerup', () => (drag = null)); addEventListener('pointercancel', () => (drag = null)); canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('resize', () => { game.resize(); if (open === 'cars') wins.cars.shiftView(); if (open === 'map') wins.map.draw(); }); document.addEventListener('visibilitychange', () => { last = 0; if (document.hidden) { snd.mute(true); prof.save(true); } }); addEventListener('pagehide', () => prof.save(true));
}
function touch() {
  if (!matchMedia('(pointer:coarse)').matches || matchMedia('(any-pointer:fine)').matches) return; const T = (game.touch = {}), P = h('div', { id: 'pad' }), B = (t, css, on, off) => { const b = h('button', { style: css }, t); b.addEventListener('pointerdown', (e) => { e.preventDefault(); on(); }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, off); P.append(b); }; B('Left', { left: '16px', bottom: '150px' }, () => { T.s = 0.8; T.mx = -1; T.my = 0; }, () => { T.s = 0; T.mx = 0; }); B('Right', { left: '92px', bottom: '150px' }, () => { T.s = -0.8; T.mx = 1; T.my = 0; }, () => { T.s = 0; T.mx = 0; }); B('Go', { right: '16px', bottom: '176px', minHeight: '84px' }, () => { T.t = 1; T.my = 1; T.mx = 0; }, () => { T.t = 0; T.my = 0; }); B('Brake', { right: '92px', bottom: '176px' }, () => { T.b = 1; T.my = -1; }, () => { T.b = 0; T.my = 0; }); B('In / out', { left: '16px', bottom: '224px' }, () => game.toggleCar(), () => {}); B('Use', { left: '108px', bottom: '224px' }, () => game.use && action('KeyE'), () => {}); hud.el.append(P);
}
function events() {
  game.on('action', action); game.on('toast', (t) => hud.toast(t)); game.on('mode', (m) => { hud.mode(m); if (m === 'drive' && document.pointerLockElement) document.exitPointerLock(); }); game.on('busy', (b) => (hud.busy.hidden = !b)); game.on('room', (v) => { if (v) { hud.place(v.t === 'dealer' ? `${v.name} dealership` : v.name, false); if (game.mode === 'foot') snd.door(); } }); game.on('loading', (b) => { hud.busy.textContent = b ? 'Travelling' : 'Rolling your car out'; hud.busy.hidden = !b; }); game.on('area', (n, first) => { hud.place(n, first, 2500); if (first) { hud.reward(2500, 'discovery'); snd.chime(); } }); game.on('spawned', (e) => { hud.toast(`Walk up to your car and press F`, 3600); void e; });
  game.on('drift', (p) => { const best = p > (prof.d.best.drift || 0); if (best) prof.d.best.drift = p; hud.points(`+${p.toLocaleString('en-US')}`, best ? 'Best drift yet' : 'Drift', 1800); hud.reward(p, 'drift'); }); game.on('miss', () => { hud.points('+150', 'Near miss', 1300); hud.reward(150, 'near miss'); }); game.on('air', (t) => { if (t > 0.7) { const p = Math.round(t * 400); hud.points(`+${p}`, `${t.toFixed(1)} s of air`, 1500); hud.reward(p, 'air time'); } }); game.on('crash', () => { if (game.drift && game.drift.live) { game.drift.p = 0; } });
  // distance pay: 1 $RS per 10 m, more when moving quickly
  let dist = 0, paid = 0; game.on('meter', (dt, sp) => { const d = sp * dt; dist += d; paid += (d / 10) * (sp > 55 ? 3 : sp > 33 ? 2 : 1); prof.d.dist += d; const c = prof.car(game.entry.uid); if (c) c.km = (c.km || 0) + d / 1000; if (paid >= 25) { const n = Math.floor(paid); paid -= n; hud.reward(n); } });
}
let nav = 0, mini; function loop(t) { requestAnimationFrame(loop); if (!last) { last = t; return; } const ms = t - last; last = t; if (document.hidden) return; try { game.frame(ms); } catch (e) { console.error(e); if (++loop.bad > 30) { fail('The game stopped because of an error. Reload the page to continue.'); $('boot').classList.remove('out'); $('boot').hidden = false; game.ready = false; } return; } loop.bad = 0; if (started && !open) { hud.frame(ms / 1000); nav += ms; if (nav > 66) { nav = 0; mini.draw(); if ((loop.n = (loop.n || 0) + 1) % 8 === 0) game.navTick(); } } } loop.bad = 0;

async function boot() {
  const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) { fail('This browser cannot run WebGL 2, which the game needs. Turn on hardware acceleration or try a current version of Chrome, Edge, Firefox or Safari.'); return; } const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
  try { await game.init(progress); } catch (e) { console.error(e); fail(`The world could not be built: ${e.message}`); return; }
  const sat = new Satellite(game); mini = new MiniMap(game, sat, api); hud = new Hud(game, mini, api); wins = { cars: new CarsWindow(game, api), menu: new Menu(game, api) }; wins.map = new BigMap(game, sat, mini, api); $('ui').append(hud.el, wins.cars.el, wins.map.el, wins.menu.el); events(); bindInput(); game.on('lost', () => { fail('The graphics driver reset. Reload the page to carry on; your garage is saved.'); $('boot').hidden = false; $('boot').classList.remove('out'); }); prof.on(() => hud.wallet());
  const go = $('go'); go.hidden = false; go.focus(); $('bootmsg').textContent = 'You have arrived'; requestAnimationFrame(loop); go.addEventListener('click', () => { snd.start(); started = true; $('ui').hidden = false; touch(); game.camSnap = true; $('boot').classList.add('out'); setTimeout(() => ($('boot').hidden = true), 650); if (!prof.d.cars.length) hud.toast('Press G or Cars to buy your first car', 7000); else { const c = prof.car(prof.d.active) || prof.d.cars[0]; game.spawn(c); } canvas.tabIndex = -1; canvas.focus(); }, { once: true });
}
boot();
