// Kinds of road. No dependencies, so every part of the world generator can use them.
// class: half width, lanes per direction, lane width, median half width, shader type, speed limit (m/s)
export const RC_HWY = 3, RC_RURAL = 4, RC_TRACK = 5, RC_RUNWAY = 6, RC_LINK = 7, RC_STREET = 1, RC_AVENUE = 2, RC_LANE = 8, RC_ROUND = 9, RC_COBBLE = 10, RC_DRIVE = 11, RC_BLVD = 12, RC_RAMP = 13;
export const CLS = {
  1: { hw: 7, lanes: 1, lw: 3.7, med: 0, v: 13 }, 2: { hw: 11, lanes: 2, lw: 3.4, med: 1.5, v: 17 },
  3: { hw: 11.5, lanes: 2, lw: 3.8, med: 1.5, v: 31 }, 4: { hw: 4.7, lanes: 1, lw: 3.8, med: 0, v: 20 },
  5: { hw: 6.5, lanes: 0, lw: 0, med: 0, v: 40 }, 6: { hw: 22, lanes: 0, lw: 0, med: 0, v: 60 },
  7: { hw: 8.6, lanes: 2, lw: 3.6, med: 0.3, v: 21 }, 8: { hw: 5.5, lanes: 1, lw: 3.6, med: 0, v: 11 },
  9: { hw: 12, lanes: 2, lw: 4.6, med: -4.6, v: 9 }, 10: { hw: 5, lanes: 1, lw: 3, med: 0, v: 8 }, 11: { hw: 5, lanes: 1, lw: 3.4, med: 0, v: 11 },
  12: { hw: 15, lanes: 3, lw: 3.55, med: 2.2, v: 20 }, 13: { hw: 4.6, lanes: 1, lw: 3.6, med: 0, v: 17 },
};
