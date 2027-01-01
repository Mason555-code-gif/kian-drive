// Manufacturer -> cars sold at that brand's dealership
export const BRAND_CARS = { porsche: ['gt3rs', 'taycan'], nissan: ['r34', 'r35'], mclaren: ['w1', 'mc750s', 'p1', 'senna'], tesla: ['roadster'], maxus: ['mifa9'], ferrari: ['sf90', 'f40'], lamborghini: ['revuelto', 'sto'], bugatti: ['chiron'], koenigsegg: ['jesko'], yangwang: ['u9x'], toyota: ['supra'], mazda: ['rx7'], honda: ['typer'], subaru: ['sti'], bmw: ['m4'], mercedes: ['g63'], audi: ['rs6'], volkswagen: ['gti'], ford: ['gt500'], chevrolet: ['c8'], dodge: ['hellcat'] };
export const DEALER_CUT = 0.08; // price reduction for buying at the dealership itself
export const dealerPrice = (id) => Math.round((STATS[id].price * (1 - DEALER_CUT)) / 100) * 100;
// Published performance figures used by the simulation and the dealership. Prices follow real ones in US dollars: the list price for cars still on sale,
// recent sales for collector cars. The Roadster has no real price yet, so in this game it simply costs the most.
// ps, nm, idle, redline, gears, drive, kg, top km/h, t 0-100 s, front weight share, engine character, price in $RS
const D = {
  gt3rs: [525, 465, 850, 9000, 7, 'RWD', 1450, 296, 3.2, 0.4, { type: 'na', cyl: 6, bank: 'flat', eng: '4.0L flat-six' }, 241000, 860],
  r34: [334, 392, 900, 8000, 6, 'AWD', 1560, 265, 4.7, 0.56, { type: 'turbo', cyl: 6, bank: 'inline', eng: '2.6L twin-turbo straight-six' }, 265000, 60],
  mifa9: [245, 350, 0, 16000, 1, 'FWD', 2500, 180, 9.2, 0.52, { type: 'ev', eng: 'Single motor, 90 kWh', avas: 1 }, 69000, 0],
  w1: [1275, 1340, 900, 9200, 8, 'RWD', 1399, 350, 2.7, 0.41, { type: 'turbo', cyl: 8, bank: 'flatplane', eng: '4.0L twin-turbo V8 hybrid', hy: 1 }, 2100000, 1000],
  mc750s: [750, 800, 900, 8500, 7, 'RWD', 1389, 332, 2.8, 0.42, { type: 'turbo', cyl: 8, bank: 'flatplane', eng: '4.0L twin-turbo V8' }, 331000, 380],
  p1: [916, 980, 900, 8500, 7, 'RWD', 1450, 350, 2.8, 0.41, { type: 'turbo', cyl: 8, bank: 'flatplane', eng: '3.8L twin-turbo V8 hybrid', hy: 1 }, 1800000, 600],
  senna: [800, 800, 900, 8500, 7, 'RWD', 1309, 335, 2.8, 0.42, { type: 'turbo', cyl: 8, bank: 'flatplane', eng: '4.0L twin-turbo V8' }, 1500000, 800],
  roadster: [1360, 1700, 0, 20000, 1, 'AWD', 1700, 370, 1.8, 0.46, { type: 'ev', eng: 'Tri-motor electric, 1 MW' }, 5000000, 320],
  f40: [478, 577, 1000, 7750, 5, 'RWD', 1254, 324, 4.1, 0.42, { type: 'turbo', cyl: 8, bank: 'flatplane', eng: '2.9L twin-turbo V8' }, 3100000, 150],
  sf90: [1000, 900, 900, 8000, 8, 'AWD', 1670, 340, 2.5, 0.45, { type: 'turbo', cyl: 8, bank: 'flatplane', eng: '4.0L twin-turbo V8 hybrid', hy: 1 }, 524000, 390],
  revuelto: [1015, 1000, 950, 9500, 8, 'AWD', 1872, 350, 2.5, 0.44, { type: 'na', cyl: 12, bank: 'v', eng: '6.5L V12 hybrid', hy: 1 }, 608000, 350],
  sto: [640, 565, 900, 8500, 7, 'RWD', 1439, 310, 3.0, 0.41, { type: 'na', cyl: 10, bank: 'v', eng: '5.2L V10' }, 334000, 450],
  chiron: [1500, 1600, 800, 6900, 7, 'AWD', 1996, 420, 2.4, 0.43, { type: 'turbo', cyl: 16, bank: 'v', eng: '8.0L quad-turbo W16' }, 3300000, 300],
  jesko: [1600, 1500, 900, 8500, 9, 'RWD', 1420, 480, 2.5, 0.44, { type: 'turbo', cyl: 8, bank: 'flatplane', eng: '5.0L twin-turbo V8' }, 3400000, 800],
  // BYD's own figures: 4 x 555 kW, 2,480 kg, and 503.17 km/h on 1 November 2026, recognised by the FIA. BYD gives a 0-100 time for the U9 only (2.36 s) and no downforce for the Xtreme: 650 kg is an estimate.
  u9x: [3019, 1680, 0, 30000, 1, 'AWD', 2480, 503, 2.36, 0.48, { type: 'ev', eng: 'Four motors, 2.2 MW, 1,200 V' }, 2900000, 650],
  supra: [330, 451, 800, 7200, 6, 'RWD', 1570, 280, 4.9, 0.53, { type: 'turbo', cyl: 6, bank: 'inline', eng: '3.0L twin-turbo straight-six' }, 110000, 50],
  rx7: [280, 314, 900, 8500, 5, 'RWD', 1270, 252, 5.0, 0.5, { type: 'turbo', cyl: 6, bank: 'rotary', eng: '1.3L twin-turbo rotary' }, 95000, 50],
  r35: [600, 652, 850, 7100, 6, 'AWD', 1703, 315, 2.7, 0.54, { type: 'turbo', cyl: 6, bank: 'v', eng: '3.8L twin-turbo V6' }, 215000, 200],
  typer: [330, 420, 850, 7000, 6, 'FWD', 1430, 275, 5.4, 0.61, { type: 'turbo', cyl: 4, bank: 'inline', eng: '2.0L turbo four' }, 46000, 90],
  sti: [300, 412, 850, 7600, 6, 'AWD', 1495, 255, 5.0, 0.58, { type: 'turbo', cyl: 4, bank: 'boxer', eng: '2.5L turbo flat-four' }, 38000, 60],
  m4: [510, 650, 700, 7200, 8, 'RWD', 1725, 290, 3.9, 0.52, { type: 'turbo', cyl: 6, bank: 'inline', eng: '3.0L twin-turbo straight-six' }, 82000, 90],
  g63: [585, 850, 600, 7000, 9, 'AWD', 2560, 220, 4.5, 0.53, { type: 'turbo', cyl: 8, bank: 'cross', eng: '4.0L twin-turbo V8' }, 186000, 0],
  rs6: [600, 800, 650, 6800, 8, 'AWD', 2075, 305, 3.6, 0.55, { type: 'turbo', cyl: 8, bank: 'cross', eng: '4.0L twin-turbo V8' }, 127000, 60],
  taycan: [761, 1050, 0, 16000, 2, 'AWD', 2295, 260, 2.8, 0.49, { type: 'ev', eng: 'Dual motor, 93 kWh' }, 187000, 80],
  gti: [245, 370, 800, 6800, 7, 'FWD', 1463, 250, 6.2, 0.61, { type: 'turbo', cyl: 4, bank: 'inline', eng: '2.0L turbo four' }, 32000, 20],
  gt500: [770, 847, 750, 7500, 7, 'RWD', 1892, 290, 3.5, 0.56, { type: 'sc', cyl: 8, bank: 'cross', eng: '5.2L supercharged V8' }, 81000, 230],
  c8: [679, 623, 800, 8600, 8, 'RWD', 1665, 312, 2.9, 0.4, { type: 'na', cyl: 8, bank: 'flatplane', eng: '5.5L flat-plane V8' }, 117000, 330],
  hellcat: [717, 881, 750, 6200, 8, 'RWD', 2018, 320, 3.7, 0.57, { type: 'sc', cyl: 8, bank: 'cross', eng: '6.2L supercharged V8' }, 76000, 40],
};
// One or two lines about each car, shown under it in the Cars window. Based on what the makers and the press say about them.
export const ABOUT = {
  gt3rs: 'Know-how from the 911 RSR race car, with number plates on it. 860 kg of downforce when it is flat out.',
  r34: 'The last Skyline to wear the GT-R badge, with an RB26 under the bonnet and drive to all four wheels.',
  mifa9: 'Airline seats in the middle row, electric doors, and no engine noise to wake the back of the bus.',
  w1: 'The real supercar. Heir to the F1 and the P1, with 1,275 PS going to the rear wheels alone.',
  mc750s: 'At launch, the lightest and most powerful McLaren in series production: 1,389 kg and 750 PS.',
  p1: 'The brief was to build the best driver’s car in the world, on road and track. They made 375.',
  senna: 'A track car that happens to be road legal. 800 PS, 800 kg of downforce, and no time for comfort.',
  roadster: 'Ten cold-gas thrusters, an idea borrowed from rockets. Use them to launch, or to leave the road altogether.',
  f40: 'The last Ferrari signed off by Enzo himself. Twin turbos, bare carbon, no carpet.',
  sf90: 'Ferrari’s first plug-in hybrid. A V8 and three electric motors add up to 1,000 PS.',
  revuelto: 'The first V12 hybrid from Sant’Agata. Three electric motors fill the gaps on the way to 9,500 rpm.',
  sto: 'From the racetrack to the road. Super Trofeo bodywork, a V10, and drive to the rear wheels only.',
  chiron: 'Sixteen cylinders, four turbos, 1,500 PS. Civil enough to take to the opera.',
  jesko: 'The megacar from Ängelholm. 1,600 PS on E85, and nine gears it can jump between in any order.',
  u9x: 'The fastest production car in the world. Four motors that spin to 30,000 rpm, 3,019 PS, and only 30 to be built.',
  supra: 'Home of the 2JZ: three litres, two turbos, and a reputation it earned at the drag strip.',
  rx7: '1.3 litres, two rotors, two turbos. Keep it light, keep it low, keep it near the red line.',
  r35: 'Each engine is built by hand by a single takumi, and their name goes on the front of it.',
  typer: 'Set the front-wheel-drive lap record at Suzuka, then went to the Nürburgring and did it there too.',
  sti: 'Flat-four rumble, a big wing and all-wheel drive. Made for bad roads in worse weather.',
  m4: 'A straight-six from BMW M and drive to the rear. It will step out of line if you ask it to.',
  g63: 'Drawn with a ruler in 1979 and still proudly square. Three locking diffs and 585 PS to move it.',
  rs6: 'Room for the dog, the luggage and 600 PS. The family estate, as Audi Sport sees it.',
  taycan: 'Porsche’s electric four-door. 761 PS the moment you ask, and again at the next set of lights.',
  gti: 'The first GTI went on sale in 1976. The tartan seats have been there ever since.',
  gt500: 'The most powerful street-legal Ford of its day. The supercharged V8 is called Predator, and sounds it.',
  c8: 'The most powerful naturally aspirated V8 ever put into a production car, and it revs to 8,600.',
  hellcat: '717 horsepower, and a supercharger whine you hear a street before the car.',
};
// Launch grip tuned so the simulation reproduces the published 0-100 time.
const LG = {gt3rs: 1.12, r34: 1.05, mifa9: 1.44, w1: 1.46, mc750s: 1.38, p1: 1.35, senna: 1.28, roadster: 2.28, f40: 1.07, sf90: 1.09, revuelto: 1.16, sto: 1.21, chiron: 1.24, jesko: 1.61, u9x: 1.53, supra: 1.32, rx7: 1.21, r35: 1.55, typer: 1.29, sti: 0.87, m4: 1.39, g63: 1.02, rs6: 1.01, taycan: 1.35, gti: 1.17, gt500: 1.63, c8: 1.44, hellcat: 1.57};
// Real 0 to 60 km/h in seconds. In the game this is the time to 60 on the speedometer.
// Measured runs of the car itself (auto motor und sport, sport auto, FastestLaps): gt3rs, sto, taycan, gti, r35, p1.
// From measured runs of a close relative, scaled to this car's 0 to 100 time: rx7, sf90, rs6, m4, typer, c8, gt500, hellcat, g63, supra. The Roadster follows Tesla's own 0 to 60 mph figures.
// The rest is where the simulation passes 60 km/h on its way to the published 0 to 100 time; for the measured cars that comes within a few hundredths. r34 and sti are a little slower than that, as manual cars of their age were.
const T60 = { gt3rs: 1.7, r34: 2.2, mifa9: 4.5, w1: 1.67, mc750s: 1.65, p1: 1.6, senna: 1.68, roadster: 0.99, f40: 2.3, sf90: 1.42, revuelto: 1.41, sto: 1.7, chiron: 1.35, jesko: 1.48, u9x: 1.4, supra: 2.4, rx7: 2.4, r35: 1.5, typer: 2.9, sti: 2.3, m4: 2.2, g63: 2.23, rs6: 1.84, taycan: 1.45, gti: 3.1, gt500: 1.97, c8: 1.55, hellcat: 2.12 };
export const STATS = {};
for (const id in D) { const [ps, nm, idle, red, gears, drv, kg, top, t100, fw, eng, price, df] = D[id]; STATS[id] = { ps, nm, idle, red, gears, drv, kg, top, t100, fw, ...eng, price, df, lg: LG[id] || 1, t60: T60[id] }; }

// Upgrade catalogue. fx multiplies or adds onto the stats. A car with everything fitted sprints about 30% quicker and tops out about 11% higher than it left the factory.
// Prices are for a car worth $RS 100,000; partPrice() scales them, because a tenth more speed is worth more on a hypercar than on a hatchback. Each step costs more per point gained than the one before.
export const PARTS = {
  nitro: { name: 'Nitrous', ev: 'Boost', levels: ['None', 'Stage 1', 'Stage 2', 'Stage 3'], price: [0, 6500, 17000, 42000], fx: [0, 0.35, 0.65, 1], unit: 'power' },
  jump: { name: 'Jump suspension', only: 'u9x', levels: ['None', 'Hop', 'Leap', 'Full height'], price: [0, 150000, 380000, 800000], flat: 1, fx: [0, 0.6, 1.1, 1.7], unit: 'm' },
  engine: { name: 'Engine', ev: 'Motor', levels: ['Stock', 'Street', 'Sport', 'Race'], price: [0, 4000, 10500, 25000], fx: [0, 0.035, 0.075, 0.125], unit: 'power' },
  turbo: { name: 'Turbo', ev: 'Inverter', levels: ['Stock', 'Stage 1', 'Stage 2', 'Stage 3'], price: [0, 4800, 12500, 29000], fx: [0, 0.04, 0.085, 0.14], unit: 'power' },
  exhaust: { name: 'Exhaust', ev: null, levels: ['Stock', 'Sport', 'Straight pipe'], price: [0, 1700, 4000], fx: [0, 0.015, 0.03], unit: 'power' },
  ecu: { name: 'ECU map', ev: 'Controller', levels: ['Stock', 'Tuned', 'Race map'], price: [0, 2300, 5800], fx: [0, 0.02, 0.04], unit: 'power' },
  tyres: { name: 'Tyres', levels: ['Stock', 'Sport', 'Semi-slick', 'Slick'], price: [0, 3200, 9000, 21000], fx: [0, 0.035, 0.075, 0.12], unit: 'grip' },
  brakes: { name: 'Brakes', levels: ['Stock', 'Sport', 'Carbon ceramic', 'Race'], price: [0, 2600, 7000, 16000], fx: [0, 0.15, 0.3, 0.48], unit: 'braking' },
  susp: { name: 'Suspension', levels: ['Stock', 'Sport springs', 'Coilovers'], price: [0, 1900, 5500], fx: [0, 0.18, 0.38], unit: 'handling' },
  gearbox: { name: 'Gearbox', ev: null, levels: ['Stock', 'Quick shift', 'Sequential'], price: [0, 2600, 7500], fx: [0, 0.35, 0.65], unit: 'shift speed' },
  weight: { name: 'Weight', levels: ['Stock', 'Stage 1', 'Stage 2', 'Stripped'], price: [0, 3600, 9500, 21000], fx: [0, 0.03, 0.06, 0.1], unit: 'mass' },
  aero: { name: 'Aero kit', levels: ['Stock', 'Street', 'Track'], price: [0, 3000, 9000], fx: [0, 100, 240], unit: 'downforce' },
};
// What a part is called in this car: electric ones have motors, inverters and a boost in place of engines, turbos and nitrous
export const partName = (id, k) => (STATS[id].type === 'ev' && PARTS[k].ev) || PARTS[k].name;
// What a part costs for this car, to three figures
export function partPrice(id, k, i) { const p = PARTS[k], v = (p.price[i] || 0) * (p.flat ? 1 : Math.pow(STATS[id].price / 100000, 0.55)), q = Math.pow(10, Math.max(0, Math.floor(Math.log10(v || 1)) - 1)); return Math.round((v / q) * 2) * q / 2 || 0; }
// The parts that fit this car
export const partsFor = (id) => Object.keys(PARTS).filter((k) => { const p = PARTS[k]; return p.only ? p.only === id : !(STATS[id].type === 'ev' && p.ev === null) && !(k === 'nitro' && id === 'roadster'); });
// Nitrous by stage: k extra power, push extra shove (g), t seconds in a full tank, fill seconds to refill, top extra top speed.
export const NOS = [null, { k: 0.35, push: 0.1, t: 2.5, fill: 20, top: 0.04 }, { k: 0.65, push: 0.17, t: 3.8, fill: 17, top: 0.07 }, { k: 1, push: 0.25, t: 5.5, fill: 14, top: 0.1 }];
// The Roadster has no nitrous. Its cold-gas thrusters are always fitted: cold marks the gas, fly is how many seconds a full tank keeps the car in the air.
// gain: how much quicker they make the launch, from Tesla's own runs to 60 mph: 1.6 s without and 0.81 s with them, which is 0.99 s and 0.5 s to 60 km/h.
export const HPCG = { cold: 1, k: 0, push: 1.15, t: 9, fill: 12, top: 0.12, fly: 60, gain: 1 / (0.81 * 0.6214) - 1 / (1.6 * 0.6214) };
// Jump suspension by stage, for the U9 Xtreme: h how high the wheels leave a flat road (m), fill seconds until the next jump. The real car squats, then springs up with all four wheels in the air.
export const JUMP = [null, { h: 0.6, fill: 4 }, { h: 1.1, fill: 4 }, { h: 1.7, fill: 4 }];
export const newMods = () => ({ nitro: 0, jump: 0, engine: 0, turbo: 0, exhaust: 0, ecu: 0, tyres: 0, brakes: 0, susp: 0, gearbox: 0, weight: 0, aero: 0, tune: { boost: 1, final: 0, bias: 0.5, ride: 0, stiff: 0, camber: 0.5 } });
// Sprint of a modified car. f: what its power, weight and tyres would make of the time. Cars that are quick already gain less, because a road car with everything
// done to it needs about a second to 60 km/h: MOST is what every part and the sharpest tune leave of the time of a slower car.
const MOST = 0.745, END = [[0.99, 0.93], [1.35, 1.06], [1.7, 1.7 * MOST]];
const built = (t, f) => { if (t >= 1.7) return t * f; let i = 0; while (i < END.length - 2 && t > END[i + 1][0]) i++; const [a, b] = [END[i], END[i + 1]], e = a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]); return t * Math.pow(f, Math.log(e / t) / Math.log(MOST)); };
// Stats with upgrades applied.
export function tuned(id, m) {
  const s = { ...STATS[id] }; if (!m) return s; const t = m.tune || {}, f = (k) => PARTS[k].fx[m[k] || 0] || 0, pw = (1 + f('engine')) * (1 + f('turbo')) * (1 + f('exhaust')) * (1 + f('ecu')) * (0.92 + 0.08 * (t.boost ?? 1));
  s.ps *= pw; s.nm *= 1 + (pw - 1) * 0.9; s.kg *= 1 - f('weight'); s.grip = 1 + f('tyres'); s.brake = 1 + f('brakes'); s.stiff = (1 + f('susp')) * (1 + (t.stiff || 0) * 0.3); s.shift = 1 - f('gearbox'); s.df += f('aero'); s.final = 1 + (t.final || 0) * 0.18; s.bias = t.bias ?? 0.5; s.ride = (t.ride || 0) * 0.04 - (m.susp ? 0.012 * m.susp : 0); s.loud = m.exhaust || 0; s.nos = id === 'roadster' ? HPCG : NOS[m.nitro || 0] || null; s.jump = (id === 'u9x' && JUMP[m.jump || 0]) || null; s.base = STATS[id];
  s.topE = s.top * Math.cbrt(pw); s.t60 = built(STATS[id].t60, Math.pow((STATS[id].ps / STATS[id].kg) / (s.ps / s.kg), 0.55) * Math.pow(1 / s.grip, 0.35)); return s;
}
// Measured on the game's own test pad (node tools/physcheck.mjs table): cornering in g, metres to stop from 100 km/h.
const PAD = { gt3rs: [2.36, 32.5], r34: [1.87, 37.9], mifa9: [1.34, 57.4], w1: [2.37, 31.9], mc750s: [2.14, 34.7], p1: [2.22, 33.9], senna: [2.39, 32.4], roadster: [1.96, 36.2], f40: [1.99, 36.7], sf90: [2.01, 35.5], revuelto: [1.95, 36.5], sto: [2.14, 34.5], chiron: [1.89, 38.1], jesko: [2.31, 32.1], u9x: [1.96, 37], supra: [1.85, 39.3], rx7: [1.86, 38.8], r35: [1.9, 37], typer: [1.76, 40.6], sti: [1.73, 40.8], m4: [1.85, 39.7], g63: [1.53, 50.9], rs6: [1.7, 42.3], taycan: [1.67, 43.2], gti: [1.73, 41.5], gt500: [1.88, 39.2], c8: [1.97, 37.2], hellcat: [1.75, 42] };
const all = Object.keys(D), BEST = { top: Math.max(...all.map((i) => STATS[i].top)), t60: Math.min(...all.map((i) => STATS[i].t60)), lat: Math.max(...all.map((i) => PAD[i][0])), stop: Math.min(...all.map((i) => PAD[i][1])) };
// Bars and an overall performance index. The best car as it leaves the factory fills three quarters of a bar and every other car gets its exact share of that: half the top speed
// is half the points. The last quarter is room for upgrades. Nitrous is left out. boost: points the Roadster's own thrusters add to its acceleration.
const FULL = 0.75;
// vmax: top speed where the caller knows it exactly (src/game/sprint.js)
export function rating(id, m, vmax) {
  const s = tuned(id, m), b = STATS[id], P = PAD[id], t = s.t60, top = vmax || (s.topE || s.top) / (1 + ((s.final || 1) - 1) * 0.6);
  const base = 1.0 + (b.df > 0 ? Math.min(0.16, b.df / 5000) : -0.04) - Math.max(0, b.kg - 1500) / (b.drv === 'FWD' ? 5000 : 8000) + (b.price > 200000 ? 0.09 : b.price > 70000 ? 0.05 : 0), g = base * (s.grip || 1) * (1 + (s.df - b.df) / 5000) * (1 + (b.kg - s.kg) / 9000), br = g * (0.86 + 0.14 * (s.brake || 1));
  const r = { speed: (100 * top) / BEST.top, accel: (100 * BEST.t60) / t, grip: (100 * P[0] * g) / (BEST.lat * base), brake: (100 * BEST.stop * br) / (P[1] * base), boost: id === 'roadster' ? 100 * BEST.t60 * HPCG.gain : 0, t60: t, top, hp: s.ps, nm: s.nm, kg: s.kg, g };
  r.pi = Math.round(r.speed * 3 + r.accel * 3 + r.grip * 2 + r.brake * 2); r.cls = r.pi >= 950 ? 'X' : r.pi >= 845 ? 'S2' : r.pi >= 720 ? 'S1' : r.pi >= 620 ? 'A' : r.pi >= 555 ? 'B' : r.pi >= 450 ? 'C' : 'D'; for (const k of ['speed', 'accel', 'grip', 'brake', 'boost']) r[k] *= FULL; return r;
}
export const gripOf = (id, m) => rating(id, m).g;
// Rim styles offered in the mod shop.
export const RIMS = { ten: { name: 'Ten spoke', k: 'I', n: 10, w: 0.034, c: 0.05 }, five: { name: 'Five star', k: 'I', n: 5, w: 0.082, c: 0.07, t: 0.75 }, split: { name: 'Split seven', k: 'Y', n: 7, w: 0.05, c: 0.05 }, twin: { name: 'Twin five', k: 'V', n: 5, w: 0.05, c: 0.05 }, mesh: { name: 'Mesh', k: 'X', n: 12, w: 0.02, c: 0.045, sp: 1 }, turbine: { name: 'Turbine', k: 'T', n: 14, w: 0.036, c: 0.04, sp: 0.5 }, deep: { name: 'Deep dish', k: 'I', n: 6, w: 0.075, c: 0.09, lip: 0.06 }, aero: { name: 'Aero disc', k: 'D', n: 5, w: 0.12, c: 0.02 } };
// Paint finishes: [metallic flake, roughness, clearcoat, clearcoat roughness, flip strength]
export const FINISH = { gloss: ['Gloss', [0, 0.42, 1, 0.025], 0], metallic: ['Metallic', [0.6, 0.36, 1, 0.03], 0.12], pearl: ['Pearl', [0.45, 0.34, 1, 0.025], 0.5], satin: ['Satin', [0.35, 0.42, 0.35, 0.34], 0], matte: ['Matte', [0.1, 0.62, 0.08, 0.6], 0], chrome: ['Chrome', [1.35, 0.06, 1, 0.02], 0] };
export const newLook = () => ({ paint: null, finish: null, paint2: null, rims: null, rimc: null, cal: null, tint: 0.7, wing: null, glow: null, plate: null });
export const hexLin = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); };
export const linHex = (c) => '#' + c.map((v) => { v = Math.max(0, Math.min(1, v)); return Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055) * 255).toString(16).padStart(2, '0'); }).join('');
