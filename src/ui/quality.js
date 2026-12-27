// The four picture levels, as cards. Used before the first launch and in Settings.
import { h } from './dom.js';
import { PRESETS, ORDER, sizing, TOUCH } from '../gfx/pipeline.js';
const NOTE = TOUCH ? { low: 'Lightest on battery and heat', medium: 'Sharper, with people about', high: 'For recent, fast phones', premium: 'The best picture. Runs hot' } : { low: 'Phones and older laptops', medium: 'Most laptops and desktops', high: 'A gaming graphics card', premium: 'Top graphics cards only' };
export const sizeText = (q) => { const z = sizing(PRESETS[q], innerWidth, innerHeight); return `${Math.round(z.W * z.k)} × ${Math.round(z.H * z.k)}`; };
export function qualityCards(cur, best, fn) {
  return h('div.qcards', { role: 'group', 'aria-label': 'Graphics quality' }, ORDER.map((q) => h('button.qcard', { 'aria-pressed': String(q === cur), 'data-q': q, onclick: () => fn(q) }, h('img', { src: new URL(`../../assets/quality/${q}.webp`, import.meta.url).href, alt: '', width: 320, height: 180 }), h('b', {}, PRESETS[q].label), h('span', {}, NOTE[q]), h('span.num', {}, sizeText(q)), q === best ? h('em', {}, 'Suggested for this device') : null)));
}
// Shown once per device, before anything loads. Resolves with the level picked.
export const askQuality = (host, best) => new Promise((ok) => { const el = h('div.qask', { role: 'dialog', 'aria-label': 'Choose graphics quality' }, h('h2', {}, 'Choose your picture quality'), qualityCards(best, best, (q) => { el.remove(); ok(q); }), h('p', {}, 'Saved on this device. You can change it in Settings at any time.')); host.append(el); el.querySelector('[aria-pressed=true]').focus({ preventScroll: true }); });
