// Start-up, input routing and window management.
import { Game, CAMS } from './game/game.js';
import { Profile } from './game/profile.js';
import { Sound } from './game/audio.js';
import { Hud } from './ui/hud.js';
import { Satellite, MiniMap, BigMap } from './ui/map.js';
import { CarsWindow } from './ui/cars.js';
import { Menu } from './ui/menu.js';
import { Touch } from './ui/touch.js';
import { TOUCH, PRESETS } from './gfx/pipeline.js';
import { Music } from './game/music.js';
import { Account } from './game/account.js';
import { Radio, GarageTrack } from './ui/player.js';
import { Home } from './ui/home.js';
import { AccountWindow } from './ui/account.js';
import { askQuality } from './ui/quality.js';
import { RaceWindow, RaceLoad, RaceHud, RacePause, RaceResult } from './ui/race.js';
import { load } from './ui/load.js';
import { h } from './ui/dom.js';
import { LineClock } from './ui/lineclock.js';
import { CARS } from './cars/specs.js';
import { setUnits } from './game/units.js';

const $ = (id) => document.getElementById(id), canvas = $('view'), prof = new Profile(), snd = new Sound(), game = new Game(canvas, prof, snd), Q = new URLSearchParams(location.search), music = new Music(snd, () => prof.set), acct = new Account(prof); snd.vol = prof.set.vol; snd.setMix(prof.set.engine, prof.set.fx); game.debug = Q.has('debug'); if (PRESETS[Q.get('q')]) prof.tryQuality(Q.get('q'));
// where the player is: 'boot' while loading, 'home' on the main menu, 'play' in the city, 'race' on a racing map
let hud, line, wins, home, rhud, rload, late = null, radio, pad = null, open = null, where = 'boot', moving = false, last = 0; window.GAME = game; if (game.debug) Object.assign(game, { prof, music, acct, ui: () => ({ hud, pad, wins }) });
const playing = () => where === 'play' || where === 'race', tune = () => music.go(moving === 'race' ? 'off' : !playing() ? 'home' : open === 'cars' ? 'cars' : game.mode === 'drive' ? 'drive' : 'walk');

const fail = (m) => load.fail(m), progress = (f, m) => load.set(f, m);

const api = {
  where: () => where, knob: () => radio.knob.draw(),
  open(n, tab, opt) { if (where === 'boot' || moving || (open === n && !tab)) return; if (open) api.close(true); open = n; const w = wins[n]; w.el.hidden = false; if (document.pointerLockElement) document.exitPointerLock(); game.keys = {}; if (pad) pad.release(); game.paused = true; hud.el.classList.add('off'); if (where === 'home') home.cover(n); tune(); w.open(tab, opt); snd.click(); },
  close(swap) { if (!open) return; if (where === 'race' && open === 'cars' && !swap) { api.open('rpause'); return; } const w = wins[open]; if (open === 'rresult') music.duck(1, 0.9); if (w.close) w.close(); w.el.hidden = true; open = null; game.paused = false; game.calm = 1200; if (playing()) hud.el.classList.remove('off'); else home.cover(''); hud.wallet(); if (!swap) { snd.click(); tune(); } game.keys = {}; if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); if (where === 'home' && !swap) home.el.querySelector(w === wins.cars ? '#hgarage' : w === wins.menu ? '#hsettings' : w === wins.race ? '#hrace' : '.acc').focus({ preventScroll: true }); },
  // Back to the main menu, from the city or from a race. The car waits where it was left. to: a window to open there
  async home(to) {
    if (!playing() || moving) return; if (open) api.close(true); moving = true; prof.save(true); const race = where === 'race'; where = 'home'; game.line.stop(); line.off(); game.keys = {}; if (pad) pad.release(); hud.el.classList.add('off'); snd.horn(false); if (race) endRace(); tune(); home.show(); moving = false; game.home.start(); if (to) api.open(to, null, race ? { track: game.trial.T } : undefined);
  },
  trial: () => game.trial, mph: () => prof.set.units === 'mph',
  async again() { if (where !== 'race' || moving) return; if (open) api.close(true); clearTimeout(resT); rhud.end(); await game.trial.restart(); rhud.begin(game.trial); tune(); },
  next: (t) => startRace(t, game.trial.entry),
  // The race again with another car
  async swap(entry) {
    if (where !== 'race' || moving) return; if (open) api.close(true); clearTimeout(resT); moving = true; rhud.end(); hud.el.classList.add('off'); game.keys = {}; if (pad) pad.release(); music.duck(1, 0.4); game.fadeTo = 0; let ok = false; try { ok = await game.trial.swap(entry); } catch (e) { console.error(e); } moving = false; game.fadeTo = 1; hud.el.classList.remove('off'); hud.nsv = undefined; hud.wallet(); tune(); if (!ok) { game.hush = false; api.home('race'); return; } wins.race.use(entry); canvas.focus(); rhud.begin(game.trial); game.trial.go();
  },
  play,
  toast(t) { hud.toast(t); if (open) flash(t); },
};
// Messages while a window covers the HUD.
let fl; function flash(t) { if (fl) fl.remove(); fl = h('div.toasts', { style: { zIndex: 40, top: '74px' }, role: 'status' }, h('div.toast', { style: { background: '#fff', color: '#16181a' } }, t)); $('ui').append(fl); const e = fl; setTimeout(() => e.remove(), 2400); }

// Into the city. entry: a car to bring out on arrival.
async function play(entry) {
  if (where !== 'home' || moving) return; moving = true; if (open) api.close(true); music.unlock(); home.leaving(); snd.click(); game.keys = {}; await game.home.stop(); where = 'play'; moving = false; home.hide(); hud.el.classList.remove('off'); hud.wallet(); tune(); canvas.tabIndex = -1; canvas.focus(); const c = prof.car(prof.d.active) || prof.d.cars[0], out = entry && entry.uid ? entry : null;
  if ((game.chip.small || game.chip.soft) && prof.set.told !== game.chip.name) { prof.set.told = game.chip.name; prof.save(); setTimeout(() => hud.toast(game.chip.soft ? 'Your browser is not using the graphics chip. Settings, Graphics shows how to turn it on' : 'Your browser is using the small built-in graphics chip. Settings, Graphics shows how to switch', 9000), 4000); }
  touch(); if (out) await game.spawn(out); else if (!prof.d.cars.length) hud.toast(TOUCH ? 'Tap Cars to buy your first car' : 'Press G or Cars to buy your first car', 7000); else if (!game.car) game.spawn(c);
}
// ---- racing
let resT; const raceUi = (on) => { hud.el.classList.toggle('racing', on); hud.toasts.replaceChildren(); if (hud.rn) hud.rn.textContent = on ? 'Pause' : 'Settings'; };
async function startRace(track, entry) {
  if ((where !== 'home' && where !== 'race') || moving) return; const from = where; if (open) api.close(true); clearTimeout(resT); moving = 'race'; music.unlock(); snd.click(); rhud.end(); hud.el.classList.add('off'); game.keys = {}; if (pad) pad.release(); rload.show(track); tune(); await new Promise((q) => setTimeout(q, 60));
  // A race starts files that are not in memory yet. If the game was updated since this page was opened they would not fit it: open the new version first
  const v = window.KIAN ? await window.KIAN.newer(4000) : ''; if (v) { rload.set(0, 'The game was updated. Opening the new version'); prof.save(true); if (window.KIAN.again(v)) return; }
  game.line.stop(); line.off(); if (from === 'home') { game.home.quit(); home.hide(); } game.hold = true; let ok = false; try { ok = await game.trial.enter(track, entry, (f, m) => rload.set(f, m)); } catch (e) { console.error(e); }
  game.hold = false; if (!ok) { where = 'home'; endRace(); moving = false; rload.hide(); home.show(); game.home.start(); tune(); api.toast('That race could not be loaded'); return; }
  where = 'race'; raceUi(true); touch(); hud.nsv = undefined; hud.mode('drive'); if (pad) pad.mode('drive'); hud.el.classList.remove('off'); hud.wallet(); canvas.tabIndex = -1; canvas.focus(); moving = false; tune(); game.fade = 0; game.fadeTo = 1; rhud.begin(game.trial); rload.hide(); last = 0; game.trial.go();
}
function endRace() { clearTimeout(resT); rhud.end(); game.trial.leave(); game.hush = false; raceUi(false); hud.mode(game.mode); if (game.entry && !prof.d.cars.includes(game.entry)) game.clearCar(); if (late) { const f = late; late = null; f(); } }
function raceEvent(k, a, b, c) { if (k === 'count') rhud.count(a); else if (k === 'split') rhud.split(a, b, c); else if (k === 'wrong') rhud.wrong.hidden = !a; else if (k === 'finish') { rhud.split(3, a.t, a.old === null ? null : a.t - a.old); hud.wallet(); resT = setTimeout(() => { if (where === 'race' && !moving) { if (open) api.close(true); api.open('rresult', null, a); game.paused = false; music.duck(0.5, 7); } }, 1900); } }

// Another player logged in, or this one logged out: put their own car on the road
function swapPlayer() { if (where === 'race' || moving === 'race') { late = swapPlayer; return; } const g = prof.d.cars.length; game.clearCar(); if (game.home.on) game.avatar.group.visible = false; hud.wallet(); hud.nr = undefined; if (open === 'cars') wins.cars.reload(); else if (playing() && g) game.spawn(prof.car(prof.d.active) || prof.d.cars[0]); tune(); }
// The same player changed something on another device
function mergedIn() { hud.wallet(); if (where === 'race' || moving === 'race') return; const e = game.entry; if (e && !prof.d.cars.includes(e)) game.clearCar(); else if (e) game.retune(e); if (open === 'cars') wins.cars.reload(); }

function action(c) {
  if (moving || where === 'boot') return; if (where === 'home') { if (c === 'Escape' && open) api.close(); return; }
  if (where === 'race') { if (c === 'Escape') { if (open === 'rresult') api.home('race'); else if (open === 'rpause' && wins.rpause.pick) wins.rpause.open(); else if (open) api.close(); else api.open('rpause'); return; } if (/^Key[FGMN]$/.test(c)) return; }
  if (c === 'Escape') { if (open) api.close(); else api.open('menu'); return; } if (c === 'KeyG') { open === 'cars' ? api.close() : api.open('cars'); return; } if (c === 'KeyM') { open === 'map' ? api.close() : api.open('map'); return; } if (open) return; const d = game.mode === 'drive';
  if (/Enter$/.test(c)) { game.line.start(); return; } if (c === 'KeyE' && game.use) { use(game.use); return; }
  if (c === 'KeyF') game.toggleCar(); else if (c === 'KeyC' && d) { game.camMode = (game.camMode + 1) % CAMS.length; game.camSnap = true; game.pipe.first = true; hud.toast(`${CAMS[game.camMode]} camera`, 1200); } else if (c === 'KeyT' && d) music.power(); else if (c === 'KeyR' && d) game.reset(); else if (c === 'KeyL' && d) { game.lights = game.car.L.head < 0.5; hud.toast(game.lights ? 'Headlights on' : 'Headlights off', 1200); } else if (c === 'KeyZ' && d) game.ind = game.ind === -1 ? 0 : -1; else if (c === 'KeyX' && d) game.ind = game.ind === 1 ? 0 : 1; else if (c === 'KeyJ' && d) game.ind = game.ind === 2 ? 0 : 2; else if (c === 'KeyV' && d) game.flip(); else if ((c === 'KeyE' || c === 'KeyQ') && d) { const v = game.veh; if (c === 'KeyQ' && game.launchKey()) return; if (c === 'KeyE' && v.gear !== -1 && game.leap()) return; if (v.auto || v.flying) return; if (c === 'KeyQ' && v.gear === 1 && v.fwd < 2) v.gear = -1; else if (c === 'KeyE' && v.gear === -1) v.gear = 1; else v.shift(c === 'KeyE' ? 1 : -1); } else if (c === 'KeyN') { game.setHour((game.hour + 1) % 24); hud.toast(`Time is now ${String(Math.floor(game.hour)).padStart(2, '0')}:00`, 1400); } else if (c === 'KeyP') hud.perf.hidden = !hud.perf.hidden;
}
// What happens at a counter, a display car or a mod bay
function use(p) {
  const [k, a, b] = p.act; if (k === 'drink') { if (!prof.spend(a)) { snd.deny(); return; } snd.cash(); hud.wallet(); hud.toast(p.v.t === 'cafe' ? 'Coffee to go. You run faster for a minute' : 'Refreshed. You run faster for a minute'); game.boostT = 60; }
  else if (k === 'mods') api.open('cars', 'modify', { uid: game.entry && game.entry.uid }); else if (k === 'car') api.open('cars', 'shop', { brand: b, id: a, venue: p.v }); else if (k === 'dealer') api.open('cars', 'shop', { brand: a, venue: p.v });
}
function bindInput() {
  const typing = (e) => /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'range';
  addEventListener('keydown', (e) => { if (e.code === 'Escape' && open && typing(e)) { e.target.blur(); action('Escape'); return; } if (where === 'boot' || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return; const nav = (open || where === 'home') && /^(Tab|Enter|Space|Arrow)/.test(e.code); if (nav) return; if (/^(Space|Arrow|Tab|Slash|Quote)/.test(e.code)) e.preventDefault(); if (e.code === 'Tab') return; if (e.repeat) return; if (pad) pad.el.hidden = true; game.keys[e.code] = true; if (e.code === 'KeyH' && game.mode === 'drive' && !open) snd.horn(true, game.entry.id); if (!open && /^Shift/.test(e.code)) game.tapNos(e.timeStamp); action(e.code); });
  addEventListener('keyup', (e) => { delete game.keys[e.code]; if (e.code === 'KeyH') snd.horn(false); }); addEventListener('blur', () => { game.keys = {}; snd.horn(false); });
  // mouse look: pointer lock on foot, drag while driving
  let drag = null; canvas.addEventListener('pointerdown', (e) => { if (!playing() || open) return; canvas.focus(); if (pad && e.pointerType === 'touch') pad.el.hidden = false; if (!drag) drag = [e.clientX, e.clientY, e.pointerId]; if (e.pointerType === 'mouse' && game.mode === 'foot' && !document.pointerLockElement && canvas.requestPointerLock) { try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* embedded pages may refuse; dragging still works */ } } });
  addEventListener('pointermove', (e) => { if (!playing() || open) return; if (document.pointerLockElement === canvas) game.look(e.movementX, e.movementY); else if (drag && e.pointerId === drag[2]) { const k = e.pointerType === 'touch' ? 1.9 : 1.4; game.look((e.clientX - drag[0]) * k, (e.clientY - drag[1]) * k); drag[0] = e.clientX; drag[1] = e.clientY; } }); for (const n of ['pointerup', 'pointercancel']) addEventListener(n, (e) => { if (drag && e.pointerId === drag[2]) drag = null; }); canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('resize', () => { game.resize(); if (open === 'cars') wins.cars.shiftView(); if (open === 'map') wins.map.draw(); }); document.addEventListener('visibilitychange', () => { last = 0; game.calm = 1500; if (pad) pad.release(); if (document.hidden) { snd.mute(true); prof.save(true); } }); addEventListener('pagehide', () => prof.save(true));
}
function touch() { if (!TOUCH || pad) return; pad = hud.pad = new Touch(game, action); hud.el.prepend(pad.el); }
function events() {
  game.on('line', (k, v) => { if (k === 'ask') line.ask(); else if (k === 'go') { line.go(); snd.beep(1); canvas.focus(); } else if (k === 'done') { line.done(v); snd.chime(); } else { line.away(); if (v) hud.toast(v); } });
  game.on('race', raceEvent);
  game.on('action', action); game.on('need', (n) => { hud.tip(!n ? '' : TOUCH ? `Tap the lit button to ${n === 'over' ? 'turn your car over' : 'free your car'}` : `Press V to ${n === 'over' ? 'turn your car over' : 'free your car'}`); if (pad) pad.need(n); }); game.on('toast', (t) => hud.toast(t)); game.on('mode', (m) => { hud.mode(m); tune(); if (pad) pad.mode(m); if (m === 'drive' && document.pointerLockElement) document.exitPointerLock(); }); game.on('busy', (b) => (hud.busy.hidden = !b)); game.on('room', (v) => { if (v) { hud.place(v.t === 'dealer' ? `${v.name} dealership` : v.name, false); if (game.mode === 'foot') snd.door(); } }); game.on('loading', (b) => { hud.busy.textContent = b ? 'Travelling' : 'Rolling your car out'; hud.busy.hidden = !b; }); game.on('area', (n, first) => { hud.place(n, first, 2500); if (first) { hud.reward(2500, 'discovery'); snd.chime(); } }); game.on('spawned', (e) => { hud.toast(TOUCH ? 'Walk up to your car and tap Get in' : 'Walk up to your car and press F', 3600); void e; });
  game.on('drift', (p) => { const best = p > (prof.d.best.drift || 0); if (best) prof.d.best.drift = p; hud.points(`+${p.toLocaleString('en-US')}`, best ? 'Best drift yet' : 'Drift', 1800); hud.reward(p, 'drift'); }); game.on('miss', () => { hud.points('+150', 'Near miss', 1300); hud.reward(150, 'near miss'); }); game.on('air', (t) => { if (t > 0.7 && !game.race) { const p = Math.round(t * 400); hud.points(`+${p}`, `${t.toFixed(1)} s of air`, 1500); hud.reward(p, 'air time'); } }); game.on('crash', () => { if (game.drift && game.drift.live) { game.drift.p = 0; } });
  // distance pay: 1 $RS per 10 m, more when moving quickly
  let dist = 0, paid = 0; game.on('meter', (dt, sp) => { const d = sp * dt; dist += d; paid += (d / 10) * (sp > 55 ? 3 : sp > 33 ? 2 : 1); prof.d.dist += d; const c = prof.car(game.entry.uid); if (c) c.km = (c.km || 0) + d / 1000; if (paid >= 25) { const n = Math.floor(paid); paid -= n; hud.reward(n); } });
}
let nav = 0, mini; function loop(t) { requestAnimationFrame(loop); if (!last) { last = t; return; } const ms = t - last; last = t; if (document.hidden) return; try { game.frame(ms); } catch (e) { console.error(e); if (++loop.bad > 30) { fail('The game stopped because of an error. Reload the page to continue.'); game.ready = false; } return; } loop.bad = 0; if (home) { const q = Math.min(0.1, ms / 1000); if (where === 'home') home.draw(q); else if (!open) radio.draw(q); else if (open === 'cars') wins.cars.track.draw(q); } if (playing() && !open) { hud.frame(ms / 1000); line.draw(); nav += ms; if (where === 'race') { rhud.draw(); } else if (nav > 66) { nav = 0; mini.draw(); if ((loop.n = (loop.n || 0) + 1) % 8 === 0) game.navTick(); } } } loop.bad = 0;

async function boot() {
  const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) { fail('This browser cannot run WebGL 2, which the game needs. Turn on hardware acceleration or try a current version of Chrome, Edge, Firefox or Safari.'); return; } const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); acct.start();
  if (!prof.set.quality) { $('boot').classList.add('ask'); prof.set.quality = await askQuality($('boot')); prof.save(true); $('boot').classList.remove('ask'); } load.play(music); music.go('home'); music.unlock();
  try { await game.init(progress); } catch (e) { console.error(e); fail(`The world could not be built: ${e.message}`); return; }
  const sat = new Satellite(game); mini = new MiniMap(game, sat, api); hud = new Hud(game, mini, api, action); radio = new Radio(music, prof.set, () => prof.save()); line = new LineClock(game); hud.el.append(radio.el, line.el); hud.el.classList.add('off'); wins = { cars: new CarsWindow(game, api, new GarageTrack(music, prof.set, () => prof.save())), menu: new Menu(game, api, hud.perf, acct, music), account: new AccountWindow(acct, prof, api) }; wins.map = new BigMap(game, sat, mini, api); rhud = new RaceHud(game); hud.el.append(rhud.el); rload = new RaceLoad(); if (game.debug) game.bigmap = wins.map; wins.race = new RaceWindow({ prof, api, snd, start: startRace }); wins.rpause = new RacePause(prof, api); wins.rresult = new RaceResult(api); home = new Home({ prof, music, acct, api, play: () => play() });
  $('ui').append(hud.el, home.el, wins.cars.el, wins.map.el, wins.menu.el, wins.account.el, wins.race.el, wins.rpause.el, wins.rresult.el, rload.el); events(); bindInput(); game.on('lost', () => { fail('The graphics driver reset. Reload the page to carry on; your garage is saved.'); }); setUnits(prof.set.units); prof.on(() => { setUnits(prof.set.units); hud.wallet(); }); acct.on((w) => { if (w === 'switch') swapPlayer(); else if (w === 'merged') mergedIn(); else if (w === 'login') { const n = acct.user.name; if (open === 'account') api.close(); api.toast(`Logged in as ${n}`); } else if (w === 'logout') api.toast(acct.msg || 'Logged out'); });
  if (TOUCH) $('ui').classList.add('touch'); load.set(1, 'Ready'); await load.start(); await game.home.start(); requestAnimationFrame(loop); /* the shop's cars are built while the player looks round the menu, so they are there when it opens */ if (!TOUCH) setTimeout(() => game.factory.ahead([...prof.d.cars.map((c) => [c.id, c.look]), ...CARS.map((c) => [c.id, null])], true), 4000); where = 'home'; $('ui').hidden = false; tune(); home.show(); music.ready(); load.leave(home.title);
}
boot();
