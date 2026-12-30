// The districts of Kian and where its tall buildings gather. No heavy dependencies: the page, the workers and the tests share this.
// Places. The nearest one, weighed by its reach, gives an address its name and its kind of building
export const AREAS = [
  { name: 'Downtown Kian', at: [950, -300], r: 820, mix: 'downtown' }, { name: 'Arc District', at: [-900, 420], r: 640, mix: 'hauss' }, { name: 'Old Town', at: [-430, 1690], r: 370, mix: 'old' },
  { name: 'Kingsmere Park', at: [-200, -400], r: 560, mix: 'hauss' }, { name: 'Halden Heights', at: [2100, -1450], r: 900, mix: 'campus' }, { name: 'Northgate', at: [-300, -1750], r: 980, mix: 'mid' },
  { name: 'Westbrook', at: [-2150, -250], r: 1250, mix: 'houses' }, { name: 'Southbank', at: [520, 1880], r: 520, mix: 'mid', wide: 2.3 }, { name: 'Marina Beach', at: [-100, 2640], r: 300, mix: 'beach', wide: 6 }, { name: 'Harbour Point', at: [2650, 1050], r: 900, mix: 'docks' },
];
const wob = (u, v) => 0.09 * Math.sin(u / 170 + 1.7 * Math.sin(v / 260)) + 0.08 * Math.sin(v / 190 + 2.1);
export function areaAt(u, v) { let b = AREAS[0], bd = 1e9; for (const a of AREAS) { const d = Math.hypot((u - a.at[0]) / (a.wide || 1), v - a.at[1]) / a.r + wob(u, v); if (d < bd) { bd = d; b = a; } } return b; }
// Tall buildings gather round these: centre, radius, relative height
export const HUBS = [[1000, -330, 860, 1], [2250, -1520, 520, 0.42], [430, 960, 380, 0.36], [-1950, 1330, 330, 0.3]];
export const coreAt = (u, v) => { let m = 0; for (const [a, b, r, k] of HUBS) m = Math.max(m, k * (1 - Math.hypot(u - a, v - b) / r)); return m; };
// Dealerships: brand -> preferred spot
export const DEALERS = { porsche: [560, 180], toyota: [-60, -1000], nissan: [1230, 1130], maxus: [2150, 1230], tesla: [1180, -900], bmw: [-1350, 330], mercedes: [-420, 330], ferrari: [420, -160], lamborghini: [350, 1350], mclaren: [2250, -1600], audi: [430, -1500], volkswagen: [-1180, -1600], honda: [-1900, 1500], mazda: [-1900, 260], subaru: [-2050, -1400], ford: [2420, 640], chevrolet: [2450, -1000], dodge: [1300, 2300], bugatti: [-640, 720], koenigsegg: [1620, 300], yangwang: [250, 2300] };
// Where a new player stands: the pavement of this road, near this spot
export const SPAWN = { road: 'Kian Parade', at: [318, 90] };
