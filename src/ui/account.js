// Account forms and card: register, log in, stats, change username or password, log out, delete.
import { h, ICON, clear, fmt } from './dom.js';
import { checkName, checkPass } from '../game/account.js';

export const stats = (d) => [[String(d.cars.length), d.cars.length === 1 ? 'car' : 'cars'], [fmt(d.dist / 1000), 'km driven'], [fmt(d.best.drift || 0), 'best drift'], [String(d.seen.length), 'areas found']];
export const badge = (name) => h('i.badge', { 'aria-hidden': 'true' }, (name || '?')[0].toUpperCase());

export class AccountPanel {
  // where: 'window' for the menu's account window, 'tab' inside Settings
  constructor(acct, prof, api, where) { this.a = acct; this.p = prof; this.api = api; this.where = where; this.view = 'login'; this.el = h('div.acct'); acct.on((w) => { if (this.el.isConnected && w !== 'state') this.draw(); else if (this.state) this.sync(); }); }
  field(label, o, note) { const err = h('span.err', { hidden: true }), inp = h('input.txt', { type: 'text', autocapitalize: 'none', ...o }), id = `f-${this.where}-${o.name}`; inp.setAttribute('autocorrect', 'off'); inp.setAttribute('spellcheck', 'false'); inp.id = id; err.id = id + '-e'; inp.setAttribute('aria-describedby', err.id); const el = h('div.field', {}, h('label', { htmlFor: id }, label), inp, err, note ? h('small', {}, note) : null); return { el, inp, set: (m) => { err.textContent = m || ''; err.hidden = !m; inp.setAttribute('aria-invalid', String(!!m)); } }; }
  // A form that checks its fields, shows a message beside the one that is wrong, and cannot be sent twice.
  form(fields, label, check, send, cls = 'sign-btn') {
    const btn = h('button.' + cls, { type: 'submit' }, label), msg = h('p.fmsg', { role: 'alert', hidden: true }), say = (t) => { msg.textContent = t || ''; msg.hidden = !t; }; let busy = false; const f = h('form', { noValidate: true, onsubmit: async (e) => {
      e.preventDefault(); if (busy) return; say(''); const v = {}; for (const k in fields) { v[k] = fields[k].inp.value; fields[k].set(''); } if (v.name !== undefined) v.name = v.name.trim(); const bad = check(v); if (bad) { fields[bad[0]].set(bad[1]); fields[bad[0]].inp.focus(); return; }
      busy = true; btn.disabled = true; btn.textContent = 'One moment'; try { await send(v); } catch (er) { const k = er.field && fields[er.field] ? er.field : null; if (k) { fields[k].set(er.message); fields[k].inp.focus(); } else { say(er.name === 'AccountError' ? er.message : 'Something went wrong. Try again.'); if (er.name !== 'AccountError') console.error(er); } } busy = false; btn.disabled = false; btn.textContent = label;
    } }, Object.values(fields).map((q) => q.el), msg, h('div.go2', {}, btn)); return f;
  }
  draw() { clear(this.el); this.state = null; if (this.a.user) this.inside(); else this.outside(); }
  outside() {
    const reg = this.view === 'register', T = (v, t) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(this.view === v), onclick: () => { const n = this.el.querySelector('input'); this.keep = n ? n.value : ''; this.view = v; this.draw(); this.el.querySelector('input').focus(); } }, t), name = this.field('Username', { name: 'username', autocomplete: 'username', maxLength: 20, value: this.keep || '' }, reg ? '3 to 20 letters, numbers, dots, dashes or underscores' : null), F = { name };
    if (this.a.state === 'idle' && this.a.msg) this.el.append(h('p.fmsg', { role: 'alert' }, this.a.msg)); const show = h('label.show', {}, h('input', { type: 'checkbox', onchange: (e) => { for (const k of ['pw', 'pw2']) if (F[k]) F[k].inp.type = e.target.checked ? 'text' : 'password'; } }), 'Show password'); F.pw = this.field('Password', { name: 'password', type: 'password', autocomplete: reg ? 'new-password' : 'current-password' }, reg ? 'At least 8 characters. Do not reuse one from another site.' : null); if (reg) F.pw2 = this.field('Password again', { name: 'password2', type: 'password', autocomplete: 'new-password' });
    const n = this.p.d.cars.length, f = this.form(F, reg ? 'Create account' : 'Log in', (v) => { const a = reg ? checkName(v.name) : v.name ? null : 'Enter your username', b = reg ? checkPass(v.pw) : v.pw ? null : 'Enter your password'; return a ? ['name', a] : b ? ['pw', b] : reg && v.pw !== v.pw2 ? ['pw2', 'The two passwords are different'] : null; }, async (v) => { this.keep = ''; if (reg) await this.a.register(v.name, v.pw); else await this.a.login(v.name, v.pw); }); f.querySelector('.go2').before(show);
    this.el.append(h('div.tabs.two', { role: 'tablist' }, T('login', 'Log in'), T('register', 'Register')), f, h('p.anote', {}, reg ? `${n ? `The ${n === 1 ? 'car' : n + ' cars'} and progress on this device move into your new account. ` : ''}${this.a.online ? 'Accounts have no email address, so a forgotten password cannot be reset. Keep it somewhere safe.' : 'For now accounts are kept on this device only, and a forgotten password cannot be reset.'}` : this.a.online ? 'Your cars, mods and records follow you to any device you log in on.' : 'For now you can only log in to accounts made on this device.'));
  }
  inside() {
    const u = this.a.user, d = this.p.d; this.state = h('span.sync', { role: 'status' }); this.sync();
    const rn = { name: this.field('New username', { name: 'newname', autocomplete: 'off', maxLength: 20, value: u.name }) }, pw = { old: this.field('Current password', { name: 'oldpw', type: 'password', autocomplete: 'current-password' }), pw: this.field('New password', { name: 'newpw', type: 'password', autocomplete: 'new-password' }), pw2: this.field('New password again', { name: 'newpw2', type: 'password', autocomplete: 'new-password' }) }, del = { old: this.field('Password', { name: 'delpw', type: 'password', autocomplete: 'current-password' }) };
    const box = (t, ...k) => h('details.abox', { ontoggle: (e) => { if (e.target.open) { const i = e.target.querySelector('input'); if (i) i.focus({ preventScroll: true }); } } }, h('summary', {}, t), ...k);
    this.el.append(h('div.who', {}, badge(u.name), h('div', {}, h('h3', {}, u.name), this.state), h('button.btn', { onclick: async (e) => { const b = e.currentTarget; b.disabled = true; b.textContent = 'Logging out'; await this.a.logout(); } }, 'Log out')), h('dl.ast', {}, stats(d).map(([v, t]) => h('div', {}, h('dd.num', {}, v), h('dt', {}, t)))),
      box('Change username', this.form(rn, 'Save username', (v) => { const e = checkName(v.name); return e ? ['name', e] : v.name === u.name ? ['name', 'That is already your username'] : null; }, async (v) => { await this.a.rename(v.name); this.api.toast(`You are now ${v.name}`); }, 'btn')),
      box('Change password', h('input', { type: 'text', autocomplete: 'username', value: u.name, hidden: true, readOnly: true }), this.form(pw, 'Save password', (v) => { const e = checkPass(v.pw); return !v.old ? ['old', 'Enter your current password'] : e ? ['pw', e] : v.pw !== v.pw2 ? ['pw2', 'The two passwords are different'] : null; }, async (v) => { await this.a.password(v.old, v.pw); this.api.toast('Password changed'); this.draw(); }, 'btn')),
      box('Delete account', h('p.anote', {}, 'This removes the account with its cars, mods and records for good.'), this.form(del, 'Delete my account', (v) => (v.old ? null : ['old', 'Enter your password']), async (v) => { await this.a.remove(v.old); this.api.toast('Account deleted'); }, 'btn.warn')));
  }
  sync() { const a = this.a; this.state.textContent = a.online ? { busy: 'Saving to your account', saved: 'Saved to your account', offline: a.msg, idle: '' }[a.state] || '' : 'Saved on this device'; this.state.classList.toggle('bad', a.state === 'offline'); }
}

export class AccountWindow {
  constructor(acct, prof, api) { this.panel = new AccountPanel(acct, prof, api, 'window'); this.a = acct; this.t = h('h2', { style: { display: 'block' } }, 'Account'); this.el = h('div.win.dlg', { id: 'account', hidden: true }, h('div.sheet.small', {}, h('header', {}, this.t, h('button.x', { ariaLabel: 'Close account', onclick: () => api.close() }, ICON.x())), h('div.abody', {}, this.panel.el))); }
  open(tab) { if (tab === 'register' || tab === 'login') this.panel.view = tab; this.panel.draw(); }
}
