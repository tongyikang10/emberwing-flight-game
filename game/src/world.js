// Emberwing world data: three courses over the Ember Isles, generated
// deterministically from a seed so every run of a course flies the same
// rings, ash columns and supply crates. Distances are nautical miles along
// the course, lateral offsets are metres from the centreline, altitudes feet.

export const COURSES = [
  {
    id: 'dawn', name: 'Dawn Coast', sub: 'First light over the lagoon',
    rings: 10, length: 9.5, wind: 0.35, ash: 5, fuel: 100,
    palette: {
      skyTop: '#2b3a6e', skyMid: '#c65d3b', skyLow: '#f7b267',
      sun: '#ffd9a0', sea: '#1d4e5f', seaHi: '#2e7d8c',
      land: '#3c4a3a', landHi: '#6b7f52', rock: '#4a3a34',
      cloud: 'rgba(255,214,178,.85)', panel: '#1c1a24',
    },
    brief: 'Gentle crosswind, wide rings. Learn the aeroplane.',
  },
  {
    id: 'ash', name: 'Ash Canyon', sub: 'Through the caldera smoke',
    rings: 12, length: 11.5, wind: 0.7, ash: 11, fuel: 92,
    palette: {
      skyTop: '#3a2c33', skyMid: '#8c4a3a', skyLow: '#e08a4e',
      sun: '#ffb37a', sea: '#3d3a3f', seaHi: '#5d554e',
      land: '#4a3b33', landHi: '#7a5a44', rock: '#33261f',
      cloud: 'rgba(120,96,88,.9)', panel: '#201a1c',
    },
    brief: 'Ash columns crowd the line and gusts shove you sideways.',
  },
  {
    id: 'night', name: 'Night Summit', sub: 'Beacon run under the stars',
    rings: 12, length: 12.5, wind: 0.55, ash: 8, fuel: 88,
    palette: {
      skyTop: '#060a24', skyMid: '#14264f', skyLow: '#2c4a73',
      sun: '#e8eefc', sea: '#0a2038', seaHi: '#17456e',
      land: '#14202e', landHi: '#27435c', rock: '#0e1622',
      cloud: 'rgba(70,92,140,.75)', panel: '#11141f',
    },
    brief: 'Fly the lit rings by instruments. The strip lights guide you home.',
  },
];

// Small deterministic PRNG (mulberry32) — same seed, same course.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Build one course: rings to thread, ash columns / rock spires to avoid,
// supply crates to collect, and the landing strip at the far end.
export function buildCourse(course, seed = 7) {
  const rand = rng(seed * 1000 + course.rings * 37 + course.length * 10);
  const rings = [];
  let x = 0, alt = 1500;
  for (let i = 0; i < course.rings; i++) {
    const dist = 1.1 + (course.length - 2.2) * (i / Math.max(1, course.rings - 1));
    x = clamp(x + (rand() - 0.5) * 900, -650, 650);
    alt = clamp(alt + (rand() - 0.5) * 1100, 700, 2900);
    rings.push({ dist, x, alt, r: 210, state: 'open' }); // open | passed | missed
  }
  const hazards = [];
  for (let i = 0; i < course.ash; i++) {
    hazards.push({
      dist: 1.6 + rand() * (course.length - 3),
      x: (rand() - 0.5) * 1500,
      top: 1100 + rand() * 1900,       // column top, feet
      width: 90 + rand() * 110,        // metres
      kind: rand() < 0.6 ? 'ash' : 'spire',
      wobble: rand() * Math.PI * 2,
    });
  }
  const crates = [];
  for (let i = 0; i < 4; i++) {
    crates.push({
      dist: 2 + rand() * (course.length - 4),
      x: (rand() - 0.5) * 1100,
      alt: 900 + rand() * 1600,
      taken: false,
    });
  }
  return {
    course, rings, hazards, crates,
    runway: { dist: course.length, x: 0, heading: 90 },
    islands: makeIslands(rand, course.length),
    clouds: makeClouds(rand),
  };
}

function makeIslands(rand, length) {
  const out = [];
  for (let d = -1; d < length + 4; d += 0.55 + rand() * 0.7) {
    const side = rand() < 0.5 ? -1 : 1;
    out.push({
      dist: d, x: side * (900 + rand() * 2600),
      w: 700 + rand() * 1600, h: 120 + rand() * 420,
      volcano: rand() < 0.22,
    });
  }
  return out;
}

function makeClouds(rand) {
  const out = [];
  for (let i = 0; i < 46; i++) {
    out.push({
      dist: rand() * 16, x: (rand() - 0.5) * 7000,
      alt: 2600 + rand() * 2400, s: 0.6 + rand() * 1.5,
    });
  }
  return out;
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
