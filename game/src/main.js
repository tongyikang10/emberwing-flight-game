// Emberwing — Volcano Ring Run. A chase-view flight game over a volcanic
// island chain: thread the glowing rings, dodge ash columns and rock
// spires, grab supply crates, watch fuel and hull, then put her down on
// the island strip. Three courses, lit instruments, synthesised sound,
// no assets and no network: open index.html and fly.
//
// Controls: arrows / WASD pitch and bank · Shift/Ctrl or E/Q throttle ·
// mouse hold to steer · P pause · M mute · R back to title · 1-3 course.

import { COURSES, buildCourse, clamp, lerp } from './world.js';
import { Sound } from './audio.js';
import { draw } from './render.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const sound = new Sound();

export const W = 1280, H = 720;

export const game = {
  mode: 'title',            // title | flying | paused | landed | crashed
  courseIndex: 0,
  world: null,
  time: 0,                  // seconds in this sortie
  clock: 0,                 // always-running animation clock
  score: 0, combo: 0, bestCombo: 0,
  message: '', messageUntil: 0,
  shake: 0, flash: 0,
  result: null,
  plane: null,
  keys: new Set(),
  pointer: null,
  muted: false,
};

function freshPlane(course) {
  return {
    dist: 0, x: 0, alt: 1500,          // nm along course, metres, feet
    heading: 90, bank: 0, pitch: 0,    // degrees; bank + = right
    speed: 118, throttle: 0.62,        // knots, 0..1
    vs: 0,                             // feet per minute
    fuel: course.fuel, hull: 100,
    invulnUntil: 0, stallWarnAt: 0, goArounds: 0,
  };
}

export function startCourse(index, preset = null) {
  game.courseIndex = index;
  const course = COURSES[index];
  game.world = buildCourse(course, 7);
  game.plane = freshPlane(course);
  game.mode = 'flying';
  game.time = 0; game.score = 0; game.combo = 0; game.bestCombo = 0;
  game.result = null; game.shake = 0;
  say(`${course.name} — thread ${course.rings} rings, then land on the strip`, 3.4);
  if (preset) preset(game);
  statusEl.textContent = `${course.name} started. ${course.rings} rings to thread.`;
}

function say(text, seconds = 2.2) {
  game.message = text;
  game.messageUntil = game.clock + seconds;
}

// ---------------------------------------------------------------- input
const KEYMAP = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ShiftLeft: 'thrUp', ShiftRight: 'thrUp', KeyE: 'thrUp',
  ControlLeft: 'thrDn', ControlRight: 'thrDn', KeyQ: 'thrDn',
};
window.addEventListener('keydown', (e) => {
  sound.ensure();
  if (KEYMAP[e.code]) { game.keys.add(KEYMAP[e.code]); e.preventDefault(); }
  if (e.code === 'KeyM') { game.muted = sound.toggleMute(); say(game.muted ? 'Sound off' : 'Sound on', 1.2); }
  if (e.code === 'KeyP' && (game.mode === 'flying' || game.mode === 'paused')) {
    game.mode = game.mode === 'flying' ? 'paused' : 'flying';
  }
  if (e.code === 'KeyR' && game.mode !== 'title') { game.mode = 'title'; sound.setFlight(0, 0, false); }
  if (game.mode === 'title' && ['Digit1', 'Digit2', 'Digit3'].includes(e.code)) {
    startCourse(Number(e.code.slice(-1)) - 1);
  }
  if ((game.mode === 'landed' || game.mode === 'crashed') && e.code === 'Enter') {
    startCourse(game.courseIndex);
  }
});
window.addEventListener('keyup', (e) => { if (KEYMAP[e.code]) game.keys.delete(KEYMAP[e.code]); });

function pointerPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
}
canvas.addEventListener('pointerdown', (e) => {
  sound.ensure();
  const p = pointerPos(e);
  if (game.mode === 'title') {
    // Course cards: three boxes across the lower half (see render.js).
    for (let i = 0; i < 3; i++) {
      const bx = 150 + i * 340;
      if (p.x > bx && p.x < bx + 300 && p.y > 400 && p.y < 600) { startCourse(i); return; }
    }
    return;
  }
  if (game.mode === 'landed' || game.mode === 'crashed') { game.mode = 'title'; return; }
  game.pointer = p;
});
canvas.addEventListener('pointermove', (e) => { if (game.pointer) game.pointer = pointerPos(e); });
window.addEventListener('pointerup', () => { game.pointer = null; });

// ---------------------------------------------------------------- flight
function update(dt) {
  const p = game.plane, world = game.world, course = world.course;
  game.time += dt;
  const k = game.keys;

  // Steering: keys, or hold the mouse away from centre to bank/climb.
  let bankIn = (k.has('right') ? 1 : 0) - (k.has('left') ? 1 : 0);
  let pitchIn = (k.has('up') ? 1 : 0) - (k.has('down') ? 1 : 0);
  if (game.pointer) {
    bankIn = clamp((game.pointer.x - W / 2) / 260, -1, 1);
    pitchIn = clamp((H / 2 - game.pointer.y) / 220, -1, 1);
  }
  p.bank = lerp(p.bank, bankIn * 52, 1 - Math.exp(-dt * 3.2));
  p.pitch = lerp(p.pitch, pitchIn * 16, 1 - Math.exp(-dt * 2.6));

  // Throttle and airspeed: climb bleeds speed, dive gains it, stall bites.
  if (k.has('thrUp')) p.throttle = clamp(p.throttle + dt * 0.55, 0, 1);
  if (k.has('thrDn')) p.throttle = clamp(p.throttle - dt * 0.55, 0, 1);
  const engineOut = p.fuel <= 0;
  const targetSpeed = engineOut ? 68 : 62 + p.throttle * 128 - p.pitch * 2.1;
  p.speed = lerp(p.speed, targetSpeed, 1 - Math.exp(-dt * 0.55));
  const stalling = p.speed < 76 && p.pitch > 4;
  if (stalling) {
    p.pitch = lerp(p.pitch, -10, dt * 2.2);
    if (game.clock > p.stallWarnAt) { sound.stall(); p.stallWarnAt = game.clock + 0.55; }
    say('STALL — nose down, add power', 0.7);
  }

  // Heading follows bank; lateral drift follows heading plus wind gusts.
  p.heading = clamp(p.heading + p.bank * dt * 0.45, 35, 145);
  p.heading = lerp(p.heading, 90, dt * 0.12); // gentle course-keeping
  const gust = Math.sin(game.time * 0.7 + p.dist * 2.1) * course.wind;
  const lateral = Math.sin((p.heading - 90) * Math.PI / 180) * p.speed * 2.6 + gust * 55;
  p.x = clamp(p.x + lateral * dt, -2400, 2400);

  // Vertical: pitch and speed make climb; ground effect softens the last feet.
  p.vs = p.pitch * p.speed * 3.4 - (stalling ? 900 : 0);
  p.alt += p.vs * dt / 60 * 3.2; // arcade time compression, shared with distance
  const prevDist = p.dist;
  p.dist += p.speed / 600 * dt;  // ~120 kt crosses 10 nm in about 50 s

  // Fuel burn and the sea.
  if (!engineOut) p.fuel = Math.max(0, p.fuel - dt * (0.55 + p.throttle * 1.15));
  else if (p.fuel === 0) { p.fuel = -1; say('Fuel dry — glide her in', 3); }
  if (p.alt <= 45 && p.dist < world.runway.dist - 0.25) return crash('You ditched in the lagoon.');
  p.alt = Math.min(p.alt, 5200);

  checkRings(prevDist);
  checkCrates(prevDist);
  checkHazards();
  if (game.mode !== 'flying') return;
  if (p.dist >= world.runway.dist) return touchdown();

  sound.setFlight(p.throttle, clamp(p.speed / 190, 0, 1), true);
}

function nextRing() { return game.world.rings.find((r) => r.state === 'open') || null; }

function checkRings(prevDist) {
  const p = game.plane;
  for (const ring of game.world.rings) {
    if (ring.state !== 'open' || prevDist >= ring.dist || p.dist < ring.dist) continue;
    const dx = p.x - ring.x, dAlt = (p.alt - ring.alt) * 0.3048; // feet -> metres
    const off = Math.hypot(dx, dAlt);
    if (off <= ring.r) {
      ring.state = 'passed';
      game.combo += 1; game.bestCombo = Math.max(game.bestCombo, game.combo);
      const centre = off < ring.r * 0.35;
      const pts = 100 + (game.combo - 1) * 25 + (centre ? 50 : 0);
      game.score += pts;
      sound.ring(game.combo);
      say(centre ? `Dead centre! +${pts}` : `Ring threaded +${pts}`, 1.6);
    } else {
      ring.state = 'missed';
      game.combo = 0;
      sound.miss();
      say('Ring missed — the next one is lit gold', 1.8);
    }
  }
}

function checkCrates(prevDist) {
  const p = game.plane;
  for (const crate of game.world.crates) {
    if (crate.taken || prevDist >= crate.dist || p.dist < crate.dist) continue;
    if (Math.abs(p.x - crate.x) < 190 && Math.abs(p.alt - crate.alt) < 420) {
      crate.taken = true;
      p.fuel = Math.min(110, p.fuel + 22);
      p.hull = Math.min(100, p.hull + 12);
      game.score += 50;
      sound.crate();
      say('Supply crate: +fuel, +hull', 1.8);
    }
  }
}

function checkHazards() {
  const p = game.plane;
  if (game.clock < p.invulnUntil) return;
  for (const hz of game.world.hazards) {
    if (Math.abs(p.dist - hz.dist) < 0.045 && Math.abs(p.x - hz.x) < hz.width && p.alt < hz.top) {
      p.hull -= hz.kind === 'ash' ? 16 : 24;
      p.invulnUntil = game.clock + 1.6;
      game.shake = 1; game.combo = 0;
      sound.thud();
      say(hz.kind === 'ash' ? 'Ash column! Hull damaged' : 'Rock spire strike! Hull damaged', 2);
      if (p.hull <= 0) return crash('The airframe gave up over the Ember Isles.');
      return;
    }
  }
}

function touchdown() {
  const p = game.plane, world = game.world;
  if (p.alt > 700) { // too high: go around, once around the island
    p.goArounds += 1;
    p.dist = world.runway.dist - 2.4;
    p.fuel = Math.max(0, p.fuel - 6);
    say('Too high — go around! Descend below 700 ft for the strip', 3.2);
    return;
  }
  const sink = p.vs, fast = p.speed > 158, hard = sink < -1750, wide = Math.abs(p.x) > 520;
  if (fast || hard || wide) {
    return crash(fast ? 'You floated long and ran off the strip.'
      : hard ? 'A arrival the undercarriage could not forgive.'
      : 'You touched down in the scrub beside the strip.');
  }
  const smooth = Math.abs(sink) < 650 && p.speed < 128 && Math.abs(p.x) < 220;
  const ringsHit = world.rings.filter((r) => r.state === 'passed').length;
  const landingPts = smooth ? 400 : 200;
  const timePts = Math.max(0, Math.round(600 - game.time * 6));
  const hullPts = Math.round(p.hull * 2);
  game.score += landingPts + timePts + hullPts;
  const total = world.rings.length;
  const grade = ringsHit === total && smooth && p.hull > 80 ? 'S'
    : ringsHit >= total - 1 && p.hull > 55 ? 'A'
    : ringsHit >= total * 0.6 ? 'B' : 'C';
  game.result = { ringsHit, total, smooth, landingPts, timePts, hullPts, grade };
  game.mode = 'landed';
  sound.setFlight(0, 0, false); sound.fanfare();
  statusEl.textContent = `Landed. ${ringsHit} of ${total} rings, score ${game.score}, grade ${grade}.`;
}

function crash(reason) {
  game.result = { reason };
  game.mode = 'crashed';
  game.shake = 1.4;
  sound.setFlight(0, 0, false); sound.crash();
  statusEl.textContent = `Crashed. ${reason}`;
}

// ---------------------------------------------------------------- loop
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  game.clock += dt;
  if (game.mode === 'flying') update(dt);
  game.shake = Math.max(0, game.shake - dt * 1.8);
  draw(ctx, game);
  requestAnimationFrame(frame);
}

// Screenshot / demo presets: ?shot=title|play|night|land (seed fixed).
const shot = new URLSearchParams(location.search).get('shot');
if (shot === 'play') {
  startCourse(0, (g) => {
    const r = g.world.rings[2];
    g.plane.dist = r.dist - 1.3; g.plane.x = r.x - 120; g.plane.alt = r.alt + 140;
    g.plane.bank = 14; g.plane.speed = 126; g.plane.throttle = 0.56;
    g.world.rings[0].state = 'passed'; g.world.rings[1].state = 'passed';
    g.score = 275; g.combo = 2; g.time = 21;
  });
} else if (shot === 'night') {
  startCourse(2, (g) => {
    const r = g.world.rings[3];
    g.plane.dist = r.dist - 1.4; g.plane.x = r.x + 90; g.plane.alt = r.alt - 80;
    g.plane.bank = -11; g.plane.speed = 122; g.plane.throttle = 0.53;
    g.world.rings.slice(0, 3).forEach((x) => { x.state = 'passed'; });
    g.score = 425; g.combo = 3; g.time = 34;
  });
} else if (shot === 'land') {
  startCourse(0, (g) => {
    g.plane.dist = g.world.runway.dist - 1.45; g.plane.x = 45; g.plane.alt = 430;
    g.plane.speed = 104; g.plane.throttle = 0.38; g.plane.pitch = -4;
    g.world.rings.forEach((x) => { x.state = 'passed'; });
    g.score = 1650; g.combo = 10; g.time = 58;
  });
} else {
  game.world = buildCourse(COURSES[0], 7);
  game.plane = freshPlane(COURSES[0]);
  game.plane.dist = 2.2; game.plane.alt = 1600;
}
requestAnimationFrame(frame);

window.__emberwing = { game, startCourse }; // handy for play-testing
