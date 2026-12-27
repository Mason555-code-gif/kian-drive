// Player accounts: register, log in and out, change username or password, and keep the garage in step with the account.
// With Firebase settings in firebase-config.js the accounts are online. Without them they are kept on this device.
import { FIREBASE } from './firebase-config.js';
import { read, write, rid, tidy } from './profile.js';
import { merge, pack, same } from './merge.js';

const SESSION = 'kian-drive-session', LOCAL = 'kian-drive-accounts';
export const NAME = /^[A-Za-z0-9_.-]{3,20}$/, MIN = 8;
export class AccountError extends Error { constructor(m, field) { super(m); this.name = 'AccountError'; this.field = field; } }
const bad = (m, f) => new AccountError(m, f), key = (n) => n.toLowerCase(), clean = (d) => pack(tidy(d));
export const checkName = (n) => (NAME.test(n) ? null : n.length < 3 || n.length > 20 ? 'Use 3 to 20 characters' : 'Use letters, numbers, dots, dashes and underscores only');
export const checkPass = (p) => (p.length < MIN ? `Use at least ${MIN} characters` : p.length > 100 ? 'Use at most 100 characters' : null);

// ---- accounts on this device: passwords are stored only as a salted PBKDF2 hash
const hex = (b) => [...new Uint8Array(b)].map((q) => q.toString(16).padStart(2, '0')).join('');
async function hash(pw, salt) { if (!crypto.subtle) throw bad('Accounts need a secure (https) page'); const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']); return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 210000 }, k, 256)); }
class Device {
  constructor() { this.online = false; }
  all() { return read(LOCAL) || {}; }
  put(a) { if (!write(LOCAL, a)) throw bad('This browser is blocking storage, so an account cannot be saved here'); }
  mine(name) { const a = this.all(); return Object.hasOwn(a, key(name)) ? a[key(name)] : null; }
  async register(name, pw) { if (this.mine(name)) throw bad('That username is taken', 'name'); const salt = rid(), u = { uid: 'd' + rid(), name, salt, hash: await hash(pw, salt) }; this.put({ ...this.all(), [key(name)]: u }); return { uid: u.uid, name }; }
  async login(name, pw) { const u = this.mine(name); if (!u || (await hash(pw, u.salt)) !== u.hash) throw bad('That username and password do not match', 'pw'); return { uid: u.uid, name: u.name }; }
  async rename(s, name) { const o = this.mine(s.name); if (key(name) !== key(s.name) && this.mine(name)) throw bad('That username is taken', 'name'); if (!o) throw bad('Log in again to change your username'); const a = this.all(); delete a[key(s.name)]; a[key(name)] = { ...o, name }; this.put(a); }
  async password(s, old, pw) { const o = this.mine(s.name); if (!o || (await hash(old, o.salt)) !== o.hash) throw bad('That is not your current password', 'old'); const salt = rid(), h2 = await hash(pw, salt); this.put({ ...this.all(), [key(s.name)]: { ...o, salt, hash: h2 } }); }
  async remove(s, pw) { const o = this.mine(s.name); if (!o || (await hash(pw, o.salt)) !== o.hash) throw bad('That is not your current password', 'old'); const a = this.all(); delete a[key(s.name)]; this.put(a); }
}

// ---- online accounts through Firebase's web addresses, no library needed
const stale = (e) => e.http === 409 || /FAILED_PRECONDITION|ABORTED/.test(e.code || '');
class Cloud {
  constructor(c) { this.online = true; this.k = c.apiKey; this.auth = c.authUrl || 'https://identitytoolkit.googleapis.com/v1'; this.tok = c.tokenUrl || 'https://securetoken.googleapis.com/v1'; this.root = `projects/${c.projectId}/databases/(default)/documents`; this.db = c.storeUrl || 'https://firestore.googleapis.com/v1'; }
  async req(url, body, o = {}) {
    let r; try { r = await fetch(url, { method: o.method || (body ? 'POST' : 'GET'), headers: { ...(body ? { 'content-type': o.type || 'application/json' } : {}), ...(o.token ? { authorization: `Bearer ${o.token}` } : {}) }, body: body ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined, keepalive: !!o.keep, signal: o.keep || !AbortSignal.timeout ? undefined : AbortSignal.timeout(15000) }); } catch { const e = bad('No connection to the account service. Check your internet and try again.'); e.offline = true; throw e; }
    const j = await r.json().catch(() => ({})); if (r.ok) return j; const m = `${j.error?.message || r.status} ${j.error?.status || ''}`, e = bad(this.say(m, r.status)); e.code = m; e.http = r.status; throw e;
  }
  say(m, s) { if (/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND/.test(m)) return 'That username and password do not match'; if (/TOO_MANY_ATTEMPTS/.test(m)) return 'Too many tries. Wait a few minutes, then try again.'; if (/WEAK_PASSWORD|PASSWORD_DOES_NOT_MEET/.test(m)) return `Use a longer password, at least ${MIN} characters`; if (/USER_DISABLED/.test(m)) return 'This account has been disabled'; if (/OPERATION_NOT_ALLOWED|CONFIGURATION_NOT_FOUND|API key|API_KEY|PERMISSION_DENIED|SERVICE_DISABLED|does not exist for project/i.test(m)) return 'Online accounts are not set up correctly yet'; if (s === 429) return 'The account service is busy. Try again in a minute.'; return 'The account service had a problem. Try again in a moment.'; }
  path(p) { return `${this.root}/${p}`; }
  who(name) { return this.req(`${this.db}/${this.path(`names/${encodeURIComponent(key(name))}`)}?key=${this.k}`).then((d) => ({ uid: d.fields.uid.stringValue, alias: d.fields.alias.stringValue, name: d.fields.name.stringValue }), (e) => { if (e.http === 404 && !/does not exist/i.test(e.code)) return null; /* no such name; a missing database says 'does not exist' */ throw e; }); }
  commit(writes, token, keep) { return this.req(`${this.db}/${this.root}:commit?key=${this.k}`, { writes }, { token, keep }); }
  doc(p, f) { return { name: this.path(p), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, { stringValue: v }])) }; }
  keep(r, uid) { this.id = r.idToken || r.id_token; this.till = Date.now() + (+(r.expiresIn || r.expires_in) - 120) * 1000; this.idFor = uid; return r.refreshToken || r.refresh_token; }
  fresh(s) { return this.id && this.idFor === s.uid && Date.now() < this.till; }
  async token(s) { if (this.fresh(s)) return this.id; let r; try { r = await this.req(`${this.tok}/token?key=${this.k}`, `grant_type=refresh_token&refresh_token=${encodeURIComponent(s.refresh)}`, { type: 'application/x-www-form-urlencoded' }); } catch (e) { if (/TOKEN_EXPIRED|USER_DISABLED|USER_NOT_FOUND|INVALID_REFRESH_TOKEN|INVALID_GRANT/i.test(e.code || '')) e.gone = true; throw e; } s.refresh = this.keep(r, s.uid); return this.id; }
  // The sign-in service wants an email address, so each account gets a random made-up one that never receives mail.
  async register(name, pw, save) {
    if (await this.who(name)) throw bad('That username is taken', 'name'); const alias = `p-${rid()}@kian-drive.example.com`, r = await this.req(`${this.auth}/accounts:signUp?key=${this.k}`, { email: alias, password: pw, returnSecureToken: true }), uid = r.localId, refresh = this.keep(r, uid);
    try { const c = await this.commit([{ update: this.doc(`names/${key(name)}`, { uid, alias, name }), currentDocument: { exists: false } }, { update: this.doc(`players/${uid}`, { name, save }), currentDocument: { exists: false } }], this.id); return { uid, name, refresh, alias, ver: c.writeResults[1].updateTime }; } catch (e) { await this.req(`${this.auth}/accounts:delete?key=${this.k}`, { idToken: this.id }).catch(() => {}); this.id = null; if (stale(e)) throw bad('That username is taken', 'name'); throw e; }
  }
  async login(name, pw) { const w = await this.who(name); if (!w) throw bad('That username and password do not match', 'pw'); let r; try { r = await this.req(`${this.auth}/accounts:signInWithPassword?key=${this.k}`, { email: w.alias, password: pw, returnSecureToken: true }); } catch (e) { if (!e.offline) e.field = 'pw'; throw e; } return { uid: r.localId, name: w.name, refresh: this.keep(r, r.localId), alias: w.alias }; }
  async rename(s, name) { const t = await this.token(s), nk = key(name), ok = key(s.name), w = [{ update: this.doc(`names/${nk}`, { uid: s.uid, alias: s.alias, name }), currentDocument: { exists: nk === ok } }, { update: this.doc(`players/${s.uid}`, { name }), updateMask: { fieldPaths: ['name'] }, currentDocument: { exists: true } }]; if (nk !== ok) { if (await this.who(name)) throw bad('That username is taken', 'name'); w.push({ delete: this.path(`names/${ok}`) }); } try { await this.commit(w, t); } catch (e) { if (stale(e)) throw bad('That username is taken', 'name'); throw e; } }
  async verify(s, pw) { try { const r = await this.req(`${this.auth}/accounts:signInWithPassword?key=${this.k}`, { email: s.alias, password: pw, returnSecureToken: true }); s.refresh = this.keep(r, s.uid); } catch (e) { if (/INVALID_LOGIN|INVALID_PASS/.test(e.code)) throw bad('That is not your current password', 'old'); throw e; } }
  async password(s, old, pw) { await this.verify(s, old); const r = await this.req(`${this.auth}/accounts:update?key=${this.k}`, { idToken: this.id, password: pw, returnSecureToken: true }); s.refresh = this.keep(r, s.uid); }
  async remove(s, pw) { await this.verify(s, pw); await this.commit([{ delete: this.path(`names/${key(s.name)}`) }, { delete: this.path(`players/${s.uid}`) }], this.id); await this.req(`${this.auth}/accounts:delete?key=${this.k}`, { idToken: this.id }); this.id = null; }
  async pull(s) { const t = await this.token(s); try { const d = await this.req(`${this.db}/${this.path(`players/${s.uid}`)}?key=${this.k}`, null, { token: t }); return { save: JSON.parse(d.fields.save.stringValue), name: d.fields.name.stringValue, ver: d.updateTime }; } catch (e) { if (e.http === 404) e.gone = true; throw e; } }
  // Writes only if nobody else has written since ver
  async push(s, save, ver, keep) { const t = keep && this.fresh(s) ? this.id : await this.token(s), c = await this.commit([{ update: this.doc(`players/${s.uid}`, { save }), updateMask: { fieldPaths: ['save'] }, currentDocument: { updateTime: ver } }], t, keep); return c.writeResults[0].updateTime; }
}

export class Account {
  constructor(prof, cfg = FIREBASE) { this.p = prof; this.be = cfg && cfg.apiKey && cfg.projectId ? new Cloud(cfg) : new Device(); this.s = null; this.fns = new Set(); this.state = 'idle'; this.msg = ''; this.last = 0; prof.dirty = (now) => this.mark(now ? 2500 : 120000); }
  get user() { return this.s ? { name: this.s.name, uid: this.s.uid } : null; }
  get online() { return this.be.online; }
  on(f) { this.fns.add(f); }
  tell(what) { for (const f of this.fns) f(what); }
  set(st, msg = '') { if (this.state !== st || this.msg !== msg) { this.state = st; this.msg = msg; this.tell('state'); } }
  store() { write(SESSION, this.s && { uid: this.s.uid, name: this.s.name, refresh: this.s.refresh, alias: this.s.alias, online: this.online }); }
  now() { return pack(this.p.d); }
  // Called once at start-up: carry on as whoever was logged in last. The copy on this device is used straight away and the account is checked after.
  start() {
    const s = read(SESSION); if (s && s.uid && !!s.online === this.online) { this.s = s; this.p.use(s.uid); this.sync().catch(() => {}); }
    else if (s && s.uid && !s.online) { const d = this.p.peek(s.uid); if (d) { this.p.adopt(merge(null, pack(d), this.now())); this.p.drop(s.uid); } write(SESSION, null); } // the game has gone online: a device account's garage becomes guest progress, ready to move into a new online account
    addEventListener('pagehide', () => this.leave()); document.addEventListener('visibilitychange', () => { if (document.hidden) this.leave(); else if (Date.now() - this.last > 90000) this.sync().catch(() => {}); }); addEventListener('online', () => this.sync().catch(() => {}));
  }
  async register(name, pw) { const d = this.now(), s = await this.be.register(name, pw, JSON.stringify({ ...d, revs: [] })); this.s = s; this.p.move(s.uid); if (this.online) { this.p.sync = { base: d, ver: s.ver, revs: [] }; this.last = Date.now(); this.p.flush(); } this.store(); this.set('saved'); this.tell('login'); if (this.online && !same(this.now(), d)) this.mark(1500); }
  async login(name, pw) {
    const s = await this.be.login(name, pw), r = this.online ? await this.be.pull(s) : null; this.s = s; this.p.use(s.uid); if (r) { s.name = r.name; this.take(r); if (!same(this.now(), this.p.sync.base)) this.mark(1500); } this.store(); this.set('saved'); this.tell('switch'); this.tell('login');
  }
  async logout() { if (!this.s) return; let sent = false; if (this.online) { try { await this.sync(true); sent = true; } catch { /* kept on this device and merged at the next login */ } } if (this.s) this.end(sent); }
  end(drop, msg = '') { const id = this.s.uid; clearTimeout(this.t); this.t = 0; this.s = null; this.be.id = null; write(SESSION, null); this.p.use('guest'); if (drop) this.p.drop(id); this.set('idle', msg); this.tell('switch'); this.tell('logout'); }
  async rename(name) { await this.be.rename(this.s, name); this.s.name = name; if (this.p.sync) this.p.sync.ver = null; this.store(); this.tell('name'); }
  async password(old, pw) { await this.be.password(this.s, old, pw); this.store(); }
  async remove(pw) { await this.be.remove(this.s, pw); this.end(true); }
  // ---- keeping the online copy up to date
  mark(ms) { if (!this.s || !this.online) return; const at = Date.now() + ms; if (this.t && this.due <= at) return; clearTimeout(this.t); this.due = at; this.t = setTimeout(() => { this.t = 0; this.sync().catch(() => {}); }, ms); }
  // Bring in the online copy, combined with whatever changed here since the two last matched
  take(r) { const y = this.p.sync || (this.p.sync = {}), revs = r.save.revs || [], base = y.sent && revs.includes(y.sent.id) ? y.sent.d : y.base || null, far = clean(r.save); this.p.adopt(merge(base, this.now(), far)); Object.assign(y, { base: far, ver: r.ver, revs, sent: null }); this.last = Date.now(); this.p.flush(); }
  // Every copy sent carries a list of recent send ids. If the reply to a send is lost, the id shows later whether it arrived, so nothing is counted twice.
  async send(s, keep) { const y = this.p.sync, d = this.now(), id = rid(), revs = [id, ...(y.revs || [])].slice(0, 12), text = JSON.stringify({ ...d, revs }); y.sent = { id, d }; this.p.flush(); const ver = await this.be.push(s, text, y.ver, keep && text.length < 60000); Object.assign(y, { base: d, revs, ver, sent: null }); this.p.flush(); }
  // The page is closing or hidden: send the latest copy without waiting
  leave() { this.p.flush(); const y = this.p.sync, s = this.s; if (!s || !this.online || !this.t || this.run || !y || !y.ver || y.sent) return; clearTimeout(this.t); this.t = 0; const r = (this.run = this.send(s, true)); r.catch(() => this.mark(1000)).finally(() => { if (this.run === r) this.run = null; }); }
  async sync(must) {
    while (this.run) { await this.run.catch(() => {}); if (!must) return; } const s = this.s; if (!s || !this.online) return; clearTimeout(this.t); this.t = 0; const r = (this.run = this.pass(s));
    try { await r; } catch (e) { if (this.s !== s) return; if (e.gone) { this.p.flush(); this.run = null; this.end(false, 'You were logged out. Log in again to carry on.'); } else { this.set('offline', e.offline ? 'Offline. Changes are kept on this device and sent later.' : e.message); this.mark(e.offline ? 30000 : 90000); } if (must) throw e; } finally { if (this.run === r) this.run = null; }
  }
  async pass(s) {
    this.set('busy'); let got = false; for (let i = 0; i < 4; i++) {
      const y = this.p.sync || (this.p.sync = {}); if (!y.ver || y.sent || Date.now() - this.last > 90000) { const r = await this.be.pull(s); if (this.s !== s) return; this.last = Date.now(); if (r.name !== s.name) { s.name = r.name; this.tell('name'); } if (r.ver !== y.ver) { this.take(r); got = true; } else y.sent = null; }
      if (same(this.now(), y.base)) break; try { await this.send(s); if (this.s !== s) return; break; } catch (e) { if (!stale(e)) throw e; if (this.s !== s) return; y.ver = null; }
    } this.store(); this.set('saved'); if (got) this.tell('merged');
  }
}
