// Tiny element builder. Text always goes through textContent.
export function h(tag, props = {}, ...kids) {
  const [t, ...cls] = tag.split('.'), e = document.createElement(t || 'div'); if (cls.length) e.className = cls.join(' ');
  for (const k in props) { const v = props[k]; if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'style') for (const s in v) s.startsWith('--') ? e.style.setProperty(s, v[s]) : (e.style[s] = v[s]); else if (k in e && k !== 'list' && !k.startsWith('aria')) e[k] = v; else e.setAttribute(k, v); }
  for (const c of kids.flat(9)) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : document.createTextNode(c)); return e;
}
export const svg = (vb, d, extra = '') => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', vb); s.setAttribute('aria-hidden', 'true'); for (const p of [].concat(d)) { const e = document.createElementNS('http://www.w3.org/2000/svg', 'path'); e.setAttribute('d', p); e.setAttribute('fill', extra === 'line' ? 'none' : 'currentColor'); if (extra === 'line') { e.setAttribute('stroke', 'currentColor'); e.setAttribute('stroke-width', '3'); e.setAttribute('stroke-linecap', 'round'); } s.append(e); } return s; };
export const ICON = { car: () => svg('0 0 42 26', 'M4 18.500c-1.500 0-2.500-1-2.500-2.600 0-2.400 1.200-4.100 3.700-4.700l5.300-1.200 4.900-4.700C17 3.800 19 3 21.500 3h5.400c2.300 0 4.300.7 6 2l5 4.600c1.900.5 2.900 1.800 2.900 3.900v2.600c0 1.600-1 2.400-2.500 2.400h-1.200a4.600 4.600 0 0 0-9.100 0H14.200a4.600 4.600 0 0 0-9.100 0zM17 6.800 13.800 10h8.700V5.600h-1.400c-1.700 0-3 .3-4.100 1.200zm8 3.200h8.900l-2.700-2.600c-1.200-1.200-2.600-1.800-4.400-1.800H25zM9.700 22.400a3.200 3.200 0 1 1 0-6.400 3.200 3.200 0 0 1 0 6.400zm22.900 0a3.200 3.200 0 1 1 0-6.400 3.200 3.200 0 0 1 0 6.400z'), x: () => svg('0 0 18 18', 'M2 2l14 14M16 2 2 16', 'line') };
export const money = (n) => (n === Infinity ? '∞' : Math.round(n).toLocaleString('en-US'));
export const fmt = (n) => Math.round(n).toLocaleString('en-US');
export const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* storage blocked */ } return null; };
export const clear = (e) => { while (e.firstChild) e.firstChild.remove(); return e; };
