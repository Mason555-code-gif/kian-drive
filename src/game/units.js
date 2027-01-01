// Every speed and road distance the player reads goes through here.
// The numbers of the simulation read about twice as fast as the driving feels, so what is shown is half of them. The cars themselves are not touched.
export const PACE = 0.5;
const MPH = 0.6213712;
export const unit = (mph) => (mph ? 'mph' : 'km/h');
// From metres per second
export const pace = (v, mph) => Math.abs(v) * 3.6 * PACE * (mph ? MPH : 1);
// From a car's published km/h
export const rated = (k, mph) => k * PACE * (mph ? MPH : 1);
// Distances follow the speed setting too: kilometres, or miles when speeds are in mph. Set when the setting is read or changed.
let miles = false;
export const setUnits = (u) => { miles = u === 'mph'; };
// Kilometres (or miles) from metres, on the same scale: at 100 km/h, 100 of them take an hour
export const far = (m) => ((m * PACE) / 1000) * (miles ? MPH : 1);
export const farUnit = () => (miles ? 'mi' : 'km');
// A distance along the road, in words
export const away = (m) => { const k = far(m); return miles ? (k > 0.19 ? `${k.toFixed(1)} mi` : `${Math.round((k * 5280) / 50) * 50} ft`) : k > 0.95 ? `${k.toFixed(1)} km` : `${Math.round(k * 100) * 10} m`; };
