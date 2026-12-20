// Emberwing renderer: pseudo-3D chase view on one canvas. Sky, sun or
// moon, parallax volcano islands, a moving sea, projected rings / ash
// columns / crates / runway, the aeroplane in frame with banking wings
// and a blurred propeller, then the lit instrument panel and HUD tapes
// (speed left, altitude right, compass across the top).

import { COURSES, clamp, lerp } from './world.js';

const W = 1280, H = 720;
const CX = W / 2;
const HORIZON = 318;

export function draw(ctx, g) {
  const course = COURSES[g.courseIndex];
  const pal = course.palette;
  const p = g.plane;
  ctx.save();
  if (g.shake > 0) {
    const s = g.shake * 9;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }
  // The world tilts a little against the bank, the plane banks more.
  const tilt = -p.bank * 0.0035;
  ctx.translate(CX, HORIZON); ctx.rotate(tilt); ctx.translate(-CX, -HORIZON);

  drawSky(ctx, g, pal);
  drawSea(ctx, g, pal);
  drawIslands(ctx, g, pal);
  if (g.mode !== 'title') {
    drawRunway(ctx, g, pal);
    drawHazards(ctx, g, pal);
    drawCrates(ctx, g);
    drawRings(ctx, g);
  }
  drawClouds(ctx, g, pal);
  ctx.restore();

  drawPlane(ctx, g);
  if (g.mode !== 'title') { drawPanel(ctx, g, pal); drawHud(ctx, g); }
  if (g.mode === 'title') drawTitle(ctx, g);
  if (g.mode === 'paused') banner(ctx, 'PAUSED', 'P to resume · R for title');
  if (g.mode === 'landed') drawLanded(ctx, g);
  if (g.mode === 'crashed') drawCrashed(ctx, g);
  if (g.message && g.clock < g.messageUntil && g.mode === 'flying') {
    ctx.font = '600 25px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(10,10,18,.55)';
    const w = ctx.measureText(g.message).width + 44;
    roundRect(ctx, CX - w / 2, 138, w, 42, 21); ctx.fill();
    ctx.fillStyle = '#ffe9c4';
    ctx.fillText(g.message, CX, 167);
  }
}

// Project a world point: dist ahead in nm, x metres off centreline,
// alt feet. Returns screen position and px-per-metre scale, or null
// when behind / too far to matter.
function project(g, distAhead, x, alt) {
  if (distAhead < 0.015 || distAhead > 7) return null;
  const scale = 900 / (distAhead * 1852);
  return {
    x: CX + (x - g.plane.x) * scale,
    y: HORIZON - (alt - g.plane.alt) * 0.3048 * scale + g.plane.pitch * 3.2,
    scale,
  };
}

function drawSky(ctx, g, pal) {
  const grad = ctx.createLinearGradient(0, -80, 0, HORIZON + 40);
  grad.addColorStop(0, pal.skyTop);
  grad.addColorStop(0.62, pal.skyMid);
  grad.addColorStop(1, pal.skyLow);
  ctx.fillStyle = grad;
  ctx.fillRect(-120, -120, W + 240, HORIZON + 170);

  const night = g.courseIndex === 2;
  if (night) { // stars, fixed pattern
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 130; i++) {
      const x = (i * 173.3) % W, y = (i * 97.7) % 280;
      const tw = 0.5 + 0.5 * Math.sin(g.clock * 2 + i);
      ctx.globalAlpha = 0.35 + tw * 0.6;
      ctx.fillRect(x, y, i % 7 === 0 ? 2.4 : 1.4, i % 7 === 0 ? 2.4 : 1.4);
    }
    ctx.globalAlpha = 1;
  }
  // Sun low over the lagoon, or the moon on the night run.
  const sx = CX + 330 - g.plane.heading * 1.1, sy = night ? 108 : 252;
  const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, night ? 90 : 210);
  glow.addColorStop(0, pal.sun);
  glow.addColorStop(0.25, night ? 'rgba(200,214,255,.35)' : 'rgba(255,178,102,.55)');
  glow.addColorStop(1, 'rgba(255,178,102,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(sx, sy, night ? 90 : 210, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = pal.sun;
  ctx.beginPath(); ctx.arc(sx, sy, night ? 30 : 42, 0, Math.PI * 2); ctx.fill();
  if (night) {
    ctx.fillStyle = pal.skyTop;
    ctx.beginPath(); ctx.arc(sx + 14, sy - 8, 26, 0, Math.PI * 2); ctx.fill();
  }
  // Far volcano silhouette on the horizon.
  ctx.fillStyle = pal.rock;
  ctx.globalAlpha = 0.75;
  const vx = CX - 430 + (90 - g.plane.heading) * 3;
  ctx.beginPath();
  ctx.moveTo(vx - 300, HORIZON + 6); ctx.lineTo(vx - 60, HORIZON - 148);
  ctx.lineTo(vx - 18, HORIZON - 132); ctx.lineTo(vx + 26, HORIZON - 140);
  ctx.lineTo(vx + 300, HORIZON + 6); ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 1;
  // Ember glow in the crater.
  ctx.fillStyle = g.courseIndex === 2 ? '#ff7a3c' : '#ff9a4e';
  ctx.beginPath(); ctx.ellipse(vx + 4, HORIZON - 137, 24, 5, 0, 0, Math.PI * 2); ctx.fill();
}

function drawSea(ctx, g, pal) {
  const grad = ctx.createLinearGradient(0, HORIZON, 0, H + 80);
  grad.addColorStop(0, pal.seaHi);
  grad.addColorStop(0.35, pal.sea);
  grad.addColorStop(1, shade(pal.sea, -28));
  ctx.fillStyle = grad;
  ctx.fillRect(-160, HORIZON, W + 320, H - HORIZON + 160);
  // Moving wave sparkle: rows rush toward the viewer with distance flown.
  ctx.strokeStyle = 'rgba(255,230,190,.28)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 26; i++) {
    const t = ((i / 26) + (g.plane.dist * 3.1 % (1 / 26))) % 1;
    const y = HORIZON + 8 + t * t * 430;
    const spread = 60 + t * 1500;
    ctx.globalAlpha = 0.12 + t * 0.5;
    for (let j = -3; j <= 3; j++) {
      const x = CX + j * spread * 0.42 + Math.sin(i * 7 + j * 3) * 26 * t;
      const len = 14 + t * 90;
      ctx.beginPath(); ctx.moveTo(x - len / 2, y); ctx.lineTo(x + len / 2, y); ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  // Sun glitter path.
  if (g.courseIndex !== 2) {
    const gx = CX + 330 - g.plane.heading * 1.1;
    const grad2 = ctx.createLinearGradient(0, HORIZON, 0, H);
    grad2.addColorStop(0, 'rgba(255,190,110,.5)');
    grad2.addColorStop(1, 'rgba(255,190,110,0)');
    ctx.fillStyle = grad2;
    ctx.beginPath();
    ctx.moveTo(gx - 16, HORIZON); ctx.lineTo(gx + 16, HORIZON);
    ctx.lineTo(gx + 130, H); ctx.lineTo(gx - 130, H);
    ctx.closePath(); ctx.fill();
  }
}

function drawIslands(ctx, g, pal) {
  const sorted = [...g.world.islands].sort((a, b) => b.dist - a.dist);
  for (const isl of sorted) {
    const ahead = isl.dist - g.plane.dist;
    const base = project(g, ahead, isl.x, 0);
    if (!base) continue;
    const w = isl.w * base.scale, h = isl.h * 0.3048 * base.scale * 2.1;
    if (w < 6) continue;
    ctx.fillStyle = pal.land;
    ctx.beginPath();
    ctx.moveTo(base.x - w / 2, base.y);
    ctx.quadraticCurveTo(base.x - w * 0.28, base.y - h, base.x, base.y - h * (isl.volcano ? 1.25 : 0.92));
    ctx.quadraticCurveTo(base.x + w * 0.3, base.y - h * 0.9, base.x + w / 2, base.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = pal.landHi;
    ctx.beginPath();
    ctx.moveTo(base.x - w / 2, base.y);
    ctx.quadraticCurveTo(base.x - w * 0.28, base.y - h, base.x, base.y - h * (isl.volcano ? 1.25 : 0.92));
    ctx.quadraticCurveTo(base.x - w * 0.05, base.y - h * 0.55, base.x - w * 0.18, base.y);
    ctx.closePath(); ctx.fill();
    if (isl.volcano && ahead < 4) { // smoke plume
      ctx.fillStyle = 'rgba(90,80,84,.5)';
      for (let i = 0; i < 5; i++) {
        const px = base.x + i * w * 0.05 + Math.sin(g.clock + i) * 4;
        const py = base.y - h * 1.25 - i * h * 0.16;
        ctx.beginPath(); ctx.arc(px, py, w * (0.045 + i * 0.02), 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#ff8a3c';
      ctx.beginPath(); ctx.ellipse(base.x, base.y - h * 1.24, w * 0.05, h * 0.035, 0, 0, Math.PI * 2); ctx.fill();
    }
    // Palm-dark shoreline strip.
    ctx.fillStyle = 'rgba(240,220,170,.5)';
    ctx.beginPath(); ctx.ellipse(base.x, base.y, w / 2, Math.max(2, h * 0.07), 0, 0, Math.PI); ctx.fill();
  }
}

function drawRunway(ctx, g, pal) {
  const rw = g.world.runway;
  const ahead = rw.dist - g.plane.dist;
  if (ahead > 3.2 || ahead < -0.05) return;
  const near = project(g, Math.max(ahead - 0.32, 0.03), rw.x, 0);
  const far = project(g, ahead + 0.28, rw.x, 0);
  if (!near || !far) return;
  const nw = 46 * near.scale * 4.2, fw = 46 * far.scale * 4.2;
  // Island pad under the strip.
  ctx.fillStyle = pal.land;
  ctx.beginPath();
  ctx.moveTo(near.x - nw * 1.9, near.y + 26); ctx.lineTo(far.x - fw * 2.4, far.y);
  ctx.lineTo(far.x + fw * 2.4, far.y); ctx.lineTo(near.x + nw * 1.9, near.y + 26);
  ctx.closePath(); ctx.fill();
  // Asphalt.
  ctx.fillStyle = '#2c2f36';
  ctx.beginPath();
  ctx.moveTo(near.x - nw / 2, near.y); ctx.lineTo(far.x - fw / 2, far.y);
  ctx.lineTo(far.x + fw / 2, far.y); ctx.lineTo(near.x + nw / 2, near.y);
  ctx.closePath(); ctx.fill();
  // Centreline dashes + threshold bars.
  ctx.fillStyle = '#f5efdd';
  for (let i = 0; i < 7; i++) {
    const t0 = i / 7, t1 = t0 + 0.055;
    const x0 = lerp(near.x, far.x, t0), y0 = lerp(near.y, far.y, t0);
    const x1 = lerp(near.x, far.x, t1), y1 = lerp(near.y, far.y, t1);
    const wdt = lerp(nw, fw, t0) * 0.045;
    ctx.beginPath();
    ctx.moveTo(x0 - wdt, y0); ctx.lineTo(x1 - wdt * 0.8, y1);
    ctx.lineTo(x1 + wdt * 0.8, y1); ctx.lineTo(x0 + wdt, y0);
    ctx.closePath(); ctx.fill();
  }
  // Edge lights, brighter at night.
  const lit = g.courseIndex === 2;
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const x = lerp(near.x, far.x, t), y = lerp(near.y, far.y, t);
    const half = lerp(nw, fw, t) / 2;
    const r = clamp(lerp(5, 1.6, t), 1.4, 5);
    for (const s of [-1, 1]) {
      ctx.fillStyle = lit ? '#ffd76a' : '#ffe9a8';
      ctx.shadowColor = '#ffca4a'; ctx.shadowBlur = lit ? 16 : 7;
      ctx.beginPath(); ctx.arc(x + s * half, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.shadowBlur = 0;
  // PAPI-style approach lights: red/white by glidepath.
  const onPath = g.plane.alt < 650;
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = (onPath ? i < 2 : i < 3) ? '#ffffff' : '#ff4444';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(near.x - nw * 0.72 + i * nw * 0.09, near.y - 4, clamp(nw * 0.02, 2, 6), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
}

function drawHazards(ctx, g, pal) {
  const sorted = [...g.world.hazards].sort((a, b) => b.dist - a.dist);
  for (const hz of sorted) {
    const ahead = hz.dist - g.plane.dist;
    const base = project(g, ahead, hz.x, 0);
    const top = project(g, ahead, hz.x, hz.top);
    if (!base || !top) continue;
    const w = hz.width * base.scale;
    if (hz.kind === 'spire') {
      ctx.fillStyle = pal.rock;
      ctx.beginPath();
      ctx.moveTo(base.x - w, base.y);
      ctx.lineTo(top.x - w * 0.16, top.y);
      ctx.lineTo(top.x + w * 0.2, top.y + (base.y - top.y) * 0.06);
      ctx.lineTo(base.x + w, base.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = shade(pal.rock, 26);
      ctx.beginPath();
      ctx.moveTo(base.x - w, base.y); ctx.lineTo(top.x - w * 0.16, top.y);
      ctx.lineTo(top.x, base.y); ctx.closePath(); ctx.fill();
    } else { // ash column: stacked drifting puffs
      for (let i = 0; i < 9; i++) {
        const t = i / 8;
        const y = lerp(base.y, top.y, t);
        const drift = Math.sin(g.clock * 0.9 + hz.wobble + t * 4) * w * 0.35 * t;
        const r = w * (0.55 + t * 0.85);
        ctx.fillStyle = `rgba(${g.courseIndex === 2 ? '70,74,96' : '96,78,72'},${0.5 - t * 0.18})`;
        ctx.beginPath(); ctx.arc(base.x + drift, y, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,122,60,.75)'; // embers at the vent
      ctx.beginPath(); ctx.ellipse(base.x, base.y, w * 0.5, w * 0.14, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawCrates(ctx, g) {
  for (const crate of g.world.crates) {
    if (crate.taken) continue;
    const pt = project(g, crate.dist - g.plane.dist, crate.x, crate.alt);
    if (!pt || pt.scale < 0.02) continue;
    const s = clamp(34 * pt.scale * 2.2, 3, 64);
    const bob = Math.sin(g.clock * 2.4 + crate.dist * 9) * s * 0.08;
    ctx.save();
    ctx.translate(pt.x, pt.y + bob);
    ctx.shadowColor = '#7ae0a3'; ctx.shadowBlur = 18;
    ctx.fillStyle = '#2e7d4f';
    ctx.fillRect(-s / 2, -s / 2, s, s);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#b8ffd2'; ctx.lineWidth = Math.max(1.5, s * 0.07);
    ctx.strokeRect(-s / 2, -s / 2, s, s);
    ctx.beginPath();
    ctx.moveTo(-s / 2, 0); ctx.lineTo(s / 2, 0);
    ctx.moveTo(0, -s / 2); ctx.lineTo(0, s / 2);
    ctx.stroke();
    // Little parachute canopy.
    ctx.fillStyle = '#e8f6ec';
    ctx.beginPath(); ctx.arc(0, -s * 0.95, s * 0.62, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(232,246,236,.8)'; ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-s * 0.62, -s * 0.95); ctx.lineTo(-s / 2, -s / 2);
    ctx.moveTo(s * 0.62, -s * 0.95); ctx.lineTo(s / 2, -s / 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawRings(ctx, g) {
  const next = g.world.rings.find((r) => r.state === 'open');
  const sorted = [...g.world.rings].sort((a, b) => b.dist - a.dist);
  for (const ring of sorted) {
    if (ring.state !== 'open') continue;
    const pt = project(g, ring.dist - g.plane.dist, ring.x, ring.alt);
    if (!pt) continue;
    const r = ring.r * pt.scale;
    if (r < 4) continue;
    const isNext = ring === next;
    const pulse = isNext ? 1 + Math.sin(g.clock * 5) * 0.035 : 1;
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.shadowColor = isNext ? '#ffca4a' : '#54d8ff';
    ctx.shadowBlur = isNext ? 34 : 16;
    ctx.strokeStyle = isNext ? '#ffd76a' : 'rgba(110,220,255,.9)';
    ctx.lineWidth = clamp(r * 0.075, 2.5, 17);
    ctx.beginPath(); ctx.ellipse(0, 0, r * pulse, r * 0.94 * pulse, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.lineWidth = clamp(r * 0.022, 1, 5);
    ctx.beginPath(); ctx.ellipse(0, 0, r * pulse, r * 0.94 * pulse, 0, 0, Math.PI * 2); ctx.stroke();
    // Beacon studs around the rim.
    ctx.fillStyle = isNext ? '#fff3c4' : '#c8f2ff';
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + g.clock * (isNext ? 0.7 : 0.25);
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * pulse, Math.sin(a) * r * 0.94 * pulse, clamp(r * 0.035, 1.4, 6), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    if (isNext) { // guide chevron + distance tag
      const ahead = ring.dist - g.plane.dist;
      ctx.fillStyle = '#ffd76a';
      ctx.font = '700 19px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`▼ ${ahead.toFixed(1)} nm`, pt.x, pt.y - r - 16);
    }
  }
}

function drawClouds(ctx, g, pal) {
  for (const cloud of g.world.clouds) {
    let ahead = cloud.dist - (g.plane.dist % 16);
    if (ahead < -2) ahead += 16;
    const pt = project(g, ahead, cloud.x, cloud.alt);
    if (!pt) continue;
    const s = cloud.s * pt.scale * 205;
    if (s < 8 || s > 520 || ahead < 0.35) continue;
    ctx.fillStyle = pal.cloud;
    ctx.globalAlpha = clamp(0.95 - ahead / 7, 0.12, 0.62);
    for (const [ox, oy, rr] of [[0, 0, 1], [-0.8, 0.14, 0.68], [0.82, 0.12, 0.74], [0.25, -0.3, 0.6]]) {
      ctx.beginPath();
      ctx.ellipse(pt.x + ox * s, pt.y + oy * s * 0.4, s * rr, s * rr * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------- aeroplane
function drawPlane(ctx, g) {
  const p = g.plane;
  const title = g.mode === 'title';
  const px = CX + (title ? 0 : -p.bank * 1.1);
  const py = title ? 352 : 468 - p.pitch * 2.4 + Math.sin(g.clock * 7) * 1.6;
  const s = title ? 0.92 : 1.12;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(p.bank * Math.PI / 180 * 0.82);
  ctx.scale(s, s);

  // Exhaust puffs trailing behind.
  ctx.fillStyle = 'rgba(230,225,220,.35)';
  for (let i = 0; i < 4; i++) {
    const t = ((g.clock * 2.2 + i / 4) % 1);
    ctx.globalAlpha = 0.32 * (1 - t);
    ctx.beginPath();
    ctx.arc(16 + t * 26, 26 + t * 60, 4 + t * 11, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Main wing (behind fuselage), ember-orange with cream tips.
  const wing = ctx.createLinearGradient(-215, 0, 215, 0);
  wing.addColorStop(0, '#b8431f'); wing.addColorStop(0.5, '#e8642c'); wing.addColorStop(1, '#b8431f');
  ctx.fillStyle = wing;
  ctx.beginPath();
  ctx.moveTo(-218, 16); ctx.quadraticCurveTo(-120, -6, -34, 2);
  ctx.lineTo(34, 2); ctx.quadraticCurveTo(120, -6, 218, 16);
  ctx.quadraticCurveTo(120, 30, 34, 26); ctx.lineTo(-34, 26);
  ctx.quadraticCurveTo(-120, 30, -218, 16);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f7e3bc';
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir * 218, 16); ctx.quadraticCurveTo(dir * 196, 4, dir * 172, 2);
    ctx.lineTo(dir * 172, 24); ctx.quadraticCurveTo(dir * 196, 26, dir * 218, 16);
    ctx.closePath(); ctx.fill();
  }
  // Aileron lines + wing struts.
  ctx.strokeStyle = 'rgba(90,30,12,.55)'; ctx.lineWidth = 2;
  for (const dir of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(dir * 96, 6); ctx.lineTo(dir * 96, 25); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(dir * 150, 8); ctx.lineTo(dir * 150, 24); ctx.stroke();
    ctx.strokeStyle = '#5a4636';
    ctx.beginPath(); ctx.moveTo(dir * 20, 44); ctx.lineTo(dir * 92, 14); ctx.stroke();
    ctx.strokeStyle = 'rgba(90,30,12,.55)';
  }
  // Navigation lights: red left, green right, white tail strobe.
  const blink = Math.sin(g.clock * 6) > 0.55;
  ctx.shadowBlur = 15;
  ctx.fillStyle = '#ff3b30'; ctx.shadowColor = '#ff3b30';
  ctx.beginPath(); ctx.arc(-216, 15, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#35e065'; ctx.shadowColor = '#35e065';
  ctx.beginPath(); ctx.arc(216, 15, 5, 0, Math.PI * 2); ctx.fill();
  if (blink) {
    ctx.fillStyle = '#ffffff'; ctx.shadowColor = '#ffffff';
    ctx.beginPath(); ctx.arc(0, 62, 4.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.shadowBlur = 0;

  // Tailplane + fin.
  ctx.fillStyle = '#cf5526';
  ctx.beginPath();
  ctx.moveTo(-84, 58); ctx.quadraticCurveTo(0, 46, 84, 58);
  ctx.quadraticCurveTo(0, 72, -84, 58); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a83d1c';
  ctx.beginPath();
  ctx.moveTo(-7, 62); ctx.lineTo(0, 14); ctx.lineTo(9, 62); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f7e3bc';
  ctx.beginPath(); ctx.moveTo(-4, 34); ctx.lineTo(0, 14); ctx.lineTo(5, 34); ctx.closePath(); ctx.fill();

  // Fuselage, seen from behind-above: tapered body, cream cheatline.
  const body = ctx.createLinearGradient(-36, 0, 36, 0);
  body.addColorStop(0, '#8f3418'); body.addColorStop(0.42, '#e8642c');
  body.addColorStop(0.58, '#f07a3e'); body.addColorStop(1, '#8f3418');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -58);
  ctx.quadraticCurveTo(30, -44, 34, -6);
  ctx.quadraticCurveTo(30, 38, 12, 62);
  ctx.lineTo(-12, 62);
  ctx.quadraticCurveTo(-30, 38, -34, -6);
  ctx.quadraticCurveTo(-30, -44, 0, -58);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f7e3bc';
  ctx.beginPath();
  ctx.moveTo(-33, 8); ctx.quadraticCurveTo(0, 18, 33, 8);
  ctx.lineTo(31, 20); ctx.quadraticCurveTo(0, 30, -31, 20);
  ctx.closePath(); ctx.fill();

  // Canopy glass with sky reflection and the pilot's helmet.
  const glass = ctx.createLinearGradient(0, -52, 0, -4);
  glass.addColorStop(0, '#bfe6ff'); glass.addColorStop(0.55, '#4a7fae'); glass.addColorStop(1, '#274b6e');
  ctx.fillStyle = glass;
  ctx.beginPath(); ctx.ellipse(0, -26, 19, 27, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f2f2f2';
  ctx.beginPath(); ctx.arc(0, -18, 9.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e8642c';
  ctx.beginPath(); ctx.arc(0, -21, 9.5, Math.PI, 0); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  ctx.beginPath(); ctx.ellipse(-7, -38, 5, 11, 0.35, 0, Math.PI * 2); ctx.fill();

  // Propeller blur disc at the nose.
  ctx.fillStyle = 'rgba(240,240,245,.16)';
  ctx.beginPath(); ctx.ellipse(0, -60, 62, 13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(240,240,245,.4)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.ellipse(0, -60, 62, 13, 0, 0, Math.PI * 2); ctx.stroke();
  const pa = g.clock * (14 + p.throttle * 40);
  ctx.strokeStyle = 'rgba(60,44,36,.65)'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(Math.cos(pa) * -58, -60 + Math.sin(pa) * 11);
  ctx.lineTo(Math.cos(pa) * 58, -60 - Math.sin(pa) * 11);
  ctx.stroke();
  ctx.fillStyle = '#3a2c22';
  ctx.beginPath(); ctx.arc(0, -60, 7, 0, Math.PI * 2); ctx.fill();

  // Fixed gear legs + spats.
  ctx.strokeStyle = '#4a382a'; ctx.lineWidth = 5;
  for (const dir of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(dir * 22, 30); ctx.lineTo(dir * 40, 58); ctx.stroke();
    ctx.fillStyle = '#cf5526';
    ctx.beginPath(); ctx.ellipse(dir * 42, 62, 9, 14, dir * 0.18, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// ------------------------------------------------------------- instruments
function drawPanel(ctx, g, pal) {
  const p = g.plane;
  // Panel slab across the bottom, lit dials on it.
  ctx.fillStyle = pal.panel;
  ctx.beginPath();
  ctx.moveTo(120, H); ctx.lineTo(190, 596); ctx.quadraticCurveTo(CX, 566, W - 190, 596);
  ctx.lineTo(W - 120, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,150,.35)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(190, 596); ctx.quadraticCurveTo(CX, 566, W - 190, 596); ctx.stroke();

  dial(ctx, 330, 652, 46, 'KIAS', (p.speed - 40) / 170, `${Math.round(p.speed)}`);
  attitude(ctx, CX, 646, 52, p);
  dial(ctx, W - 330, 652, 46, 'ALT ×100', (p.alt % 1000) / 1000, `${Math.round(p.alt)}`);
  bar(ctx, 452, 624, 120, 'THR', p.throttle, '#ffb35c');
  bar(ctx, 452, 656, 120, 'FUEL', clamp(p.fuel / 100, 0, 1), p.fuel < 22 ? '#ff5a4e' : '#7ae0a3');
  bar(ctx, W - 572, 624, 120, 'HULL', clamp(p.hull / 100, 0, 1), p.hull < 35 ? '#ff5a4e' : '#54d8ff');
  bar(ctx, W - 572, 656, 120, 'VS', clamp(0.5 + p.vs / 3600, 0, 1), '#c8b8ff');
  ctx.fillStyle = '#9fb4c8';
  ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`VS ${p.vs >= 0 ? '+' : ''}${Math.round(p.vs)} fpm`, W - 572, 700);
  ctx.fillText(`HDG ${String(Math.round(p.heading)).padStart(3, '0')}°`, 452, 700);
}

function dial(ctx, x, y, r, label, frac, value) {
  ctx.save();
  ctx.fillStyle = '#0d1017';
  ctx.shadowColor = 'rgba(255,190,90,.45)'; ctx.shadowBlur = 12;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#8a97a8'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = i >= 9 ? '#ff5a4e' : '#d8e4f0';
    ctx.lineWidth = i % 5 === 0 ? 3 : 1.6;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (r - 9), y + Math.sin(a) * (r - 9));
    ctx.lineTo(x + Math.cos(a) * (r - 3), y + Math.sin(a) * (r - 3));
    ctx.stroke();
  }
  const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(a) * (r - 12), y + Math.sin(a) * (r - 12)); ctx.stroke();
  ctx.fillStyle = '#e8eef6';
  ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill();
  ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.fillStyle = '#9fb4c8';
  ctx.fillText(label, x, y + r - 12);
  ctx.font = '700 17px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#ffe9c4';
  ctx.fillText(value, x, y + 24);
  ctx.restore();
}

function attitude(ctx, x, y, r, p) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-p.bank * Math.PI / 180);
  const off = p.pitch * 1.7;
  ctx.fillStyle = '#3d7ab8'; ctx.fillRect(-r - 8, -r - 8 + off, (r + 8) * 2, r + 8);
  ctx.fillStyle = '#7a5230'; ctx.fillRect(-r - 8, off, (r + 8) * 2, r + 8);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r, off); ctx.lineTo(r, off); ctx.stroke();
  ctx.lineWidth = 1.6;
  for (const d of [-20, -10, 10, 20]) {
    const wdt = Math.abs(d) === 10 ? 26 : 15;
    ctx.beginPath(); ctx.moveTo(-wdt / 2, off + d * 1.15); ctx.lineTo(wdt / 2, off + d * 1.15); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = '#8a97a8'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 30, y); ctx.lineTo(x - 9, y); ctx.lineTo(x - 9, y + 7);
  ctx.moveTo(x + 30, y); ctx.lineTo(x + 9, y); ctx.lineTo(x + 9, y + 7);
  ctx.stroke();
  ctx.fillStyle = '#ffd76a';
  ctx.beginPath(); ctx.arc(x, y, 3.4, 0, Math.PI * 2); ctx.fill();
}

function bar(ctx, x, y, w, label, frac, colour) {
  ctx.fillStyle = '#9fb4c8';
  ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y - 4);
  ctx.fillStyle = 'rgba(255,255,255,.14)';
  roundRect(ctx, x, y, w, 11, 5); ctx.fill();
  ctx.fillStyle = colour;
  ctx.shadowColor = colour; ctx.shadowBlur = 8;
  if (frac > 0.01) { roundRect(ctx, x, y, Math.max(9, w * clamp(frac, 0, 1)), 11, 5); ctx.fill(); }
  ctx.shadowBlur = 0;
}

// ------------------------------------------------------------- HUD
function drawHud(ctx, g) {
  const p = g.plane, world = g.world;
  // Compass strip across the top.
  ctx.fillStyle = 'rgba(8,10,18,.55)';
  roundRect(ctx, CX - 270, 16, 540, 46, 12); ctx.fill();
  ctx.save();
  ctx.beginPath(); roundRect(ctx, CX - 270, 16, 540, 46, 12); ctx.clip();
  ctx.font = '700 17px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let hdg = Math.floor((p.heading - 70) / 5) * 5; hdg <= p.heading + 70; hdg += 5) {
    const x = CX + (hdg - p.heading) * 5.2;
    const norm = ((hdg % 360) + 360) % 360;
    ctx.strokeStyle = 'rgba(230,238,248,.8)'; ctx.lineWidth = norm % 30 === 0 ? 2.4 : 1.2;
    ctx.beginPath(); ctx.moveTo(x, 46); ctx.lineTo(x, norm % 30 === 0 ? 32 : 38); ctx.stroke();
    if (norm % 30 === 0) {
      ctx.fillStyle = norm === 90 ? '#ffd76a' : '#e8eef6';
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[norm] || String(norm / 10).padStart(2, '0');
      ctx.fillText(label, x, 30);
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ffd76a';
  ctx.beginPath();
  ctx.moveTo(CX - 8, 62); ctx.lineTo(CX + 8, 62); ctx.lineTo(CX, 74); ctx.closePath(); ctx.fill();
  ctx.font = '700 20px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${String(Math.round(p.heading)).padStart(3, '0')}°`, CX, 96);

  tape(ctx, 34, 'KIAS', Math.round(p.speed), 10, 40, 210);
  tape(ctx, W - 118, 'ALT ft', Math.round(p.alt), 200, 0, 5200);

  // Score block, top-left; course progress, top-right.
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(8,10,18,.55)';
  roundRect(ctx, 24, 16, 216, 92, 12); ctx.fill();
  ctx.fillStyle = '#ffe9c4';
  ctx.font = '800 30px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(String(g.score), 42, 54);
  const hit = world.rings.filter((r) => r.state === 'passed').length;
  ctx.font = '600 16px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#cfe0f0';
  ctx.fillText(`Rings ${hit}/${world.rings.length}   Combo ×${g.combo}`, 42, 80);
  ctx.fillText(`Time ${fmtTime(g.time)}`, 42, 100);

  ctx.fillStyle = 'rgba(8,10,18,.55)';
  roundRect(ctx, W - 264, 16, 240, 92, 12); ctx.fill();
  ctx.fillStyle = '#cfe0f0';
  ctx.font = '700 16px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(COURSES[g.courseIndex].name.toUpperCase(), W - 246, 42);
  const remain = Math.max(0, world.runway.dist - p.dist);
  ctx.font = '600 16px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(remain > 0.05 ? `Strip ${remain.toFixed(1)} nm ahead` : 'Over the strip!', W - 246, 66);
  // Progress line with ring pips.
  const x0 = W - 246, x1 = W - 44, y = 90;
  ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
  for (const ring of world.rings) {
    const x = x0 + (ring.dist / world.runway.dist) * (x1 - x0);
    ctx.fillStyle = ring.state === 'passed' ? '#7ae0a3' : ring.state === 'missed' ? '#ff5a4e' : '#ffd76a';
    ctx.beginPath(); ctx.arc(x, y, 4.4, 0, Math.PI * 2); ctx.fill();
  }
  const px = x0 + clamp(p.dist / world.runway.dist, 0, 1) * (x1 - x0);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(px, y - 9); ctx.lineTo(px - 6, y + 4); ctx.lineTo(px + 6, y + 4);
  ctx.closePath(); ctx.fill();

  if (p.fuel < 22 && p.fuel > 0 && Math.sin(g.clock * 6) > -0.2) {
    ctx.fillStyle = '#ff5a4e';
    ctx.font = '800 21px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('LOW FUEL', CX, 150);
  }
}

function tape(ctx, x, label, value, step, lo, hi) {
  const y0 = 190, y1 = 470, mid = (y0 + y1) / 2;
  ctx.fillStyle = 'rgba(8,10,18,.5)';
  roundRect(ctx, x, y0, 84, y1 - y0, 12); ctx.fill();
  ctx.save();
  ctx.beginPath(); roundRect(ctx, x, y0, 84, y1 - y0, 12); ctx.clip();
  ctx.font = '600 15px "Segoe UI", system-ui, sans-serif';
  const pxPer = label === 'KIAS' ? 3.4 : 0.11;
  const start = Math.floor((value - (mid - y0) / pxPer) / step) * step;
  for (let v = start; v < value + (mid - y0) / pxPer + step; v += step) {
    if (v < lo || v > hi) continue;
    const y = mid - (v - value) * pxPer;
    ctx.strokeStyle = 'rgba(230,238,248,.75)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(x + 58, y); ctx.lineTo(x + 74, y); ctx.stroke();
    if (Math.abs(v - value) < step * 0.62) continue;
    ctx.fillStyle = '#dbe7f4'; ctx.textAlign = 'right';
    ctx.fillText(String(v), x + 54, y + 5);
  }
  ctx.restore();
  ctx.fillStyle = '#ffd76a';
  roundRect(ctx, x + 6, mid - 17, 72, 34, 8); ctx.fill();
  ctx.fillStyle = '#241a08';
  ctx.font = '800 21px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(value), x + 42, mid + 7);
  ctx.fillStyle = '#9fb4c8';
  ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(label, x + 42, y0 - 8);
}

// ------------------------------------------------------------- screens
function drawTitle(ctx, g) {
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(8,10,18,.34)';
  ctx.fillRect(0, 0, W, 240);
  ctx.font = '900 86px "Segoe UI", system-ui, sans-serif';
  ctx.shadowColor = 'rgba(255,140,60,.8)'; ctx.shadowBlur = 34;
  ctx.fillStyle = '#fff3dd';
  ctx.fillText('EMBERWING', CX, 112);
  ctx.shadowBlur = 0;
  ctx.font = '600 25px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#ffd9a8';
  ctx.fillText('Volcano Ring Run — thread the rings, dodge the ash, land on the strip', CX, 152);
  ctx.font = '600 17px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#e8eef6';
  ctx.fillText('Arrows / WASD fly · Shift & Ctrl throttle · hold mouse to steer · P pause · M mute', CX, 186);

  COURSES.forEach((course, i) => {
    const bx = 150 + i * 340, by = 400;
    ctx.fillStyle = 'rgba(10,12,22,.78)';
    roundRect(ctx, bx, by, 300, 200, 18); ctx.fill();
    ctx.strokeStyle = ['#ffb35c', '#ff7a5c', '#54d8ff'][i]; ctx.lineWidth = 2.5;
    roundRect(ctx, bx, by, 300, 200, 18); ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = ['#ffb35c', '#ff7a5c', '#54d8ff'][i];
    ctx.font = '800 15px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`COURSE ${i + 1} — PRESS ${i + 1}`, bx + 22, by + 36);
    ctx.fillStyle = '#fff3dd';
    ctx.font = '800 31px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(course.name, bx + 22, by + 74);
    ctx.fillStyle = '#cfe0f0';
    ctx.font = '600 16px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(course.sub, bx + 22, by + 100);
    wrap(ctx, course.brief, bx + 22, by + 128, 256, 21);
    ctx.fillStyle = '#ffd76a';
    ctx.font = '700 16px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`${course.rings} rings · ${course.length.toFixed(1)} nm · wind ${'▮'.repeat(Math.round(course.wind * 5))}`, bx + 22, by + 182);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(232,238,246,.85)';
  ctx.font = '600 16px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('Click a course or press 1–3. Supply crates refill fuel and hull. Below 700 ft, slow and centred, to land.', CX, 648);
}

function banner(ctx, big, small) {
  ctx.fillStyle = 'rgba(6,8,16,.55)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff3dd';
  ctx.font = '900 64px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(big, CX, 340);
  ctx.font = '600 21px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#cfe0f0';
  ctx.fillText(small, CX, 386);
}

function drawLanded(ctx, g) {
  const r = g.result;
  panel(ctx, 640, 470);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7ae0a3';
  ctx.font = '900 54px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(r.smooth ? 'GREASED IT!' : 'DOWN SAFE', CX, 218);
  ctx.fillStyle = '#fff3dd';
  ctx.font = '600 22px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`${COURSES[g.courseIndex].name} complete in ${fmtTime(g.time)}`, CX, 256);
  const rows = [
    [`Rings threaded`, `${r.ringsHit} / ${r.total}`],
    [`Best combo`, `×${g.bestCombo}`],
    [`Landing`, `+${r.landingPts}`],
    [`Time bonus`, `+${r.timePts}`],
    [`Hull bonus (${Math.round(g.plane.hull)}%)`, `+${r.hullPts}`],
    [`Final score`, `${g.score}`],
  ];
  ctx.font = '600 21px "Segoe UI", system-ui, sans-serif';
  rows.forEach(([k, v], i) => {
    const y = 306 + i * 36;
    ctx.textAlign = 'left'; ctx.fillStyle = '#cfe0f0'; ctx.fillText(k, CX - 210, y);
    ctx.textAlign = 'right'; ctx.fillStyle = i === rows.length - 1 ? '#ffd76a' : '#fff3dd';
    ctx.font = i === rows.length - 1 ? '800 27px "Segoe UI", system-ui, sans-serif' : '600 21px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(v, CX + 210, y);
    ctx.font = '600 21px "Segoe UI", system-ui, sans-serif';
  });
  // Grade stamp.
  ctx.save();
  ctx.translate(CX + 252, 240); ctx.rotate(0.16);
  ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(0, 0, 52, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#ffd76a';
  ctx.font = '900 62px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(r.grade, 0, 22);
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9fb4c8';
  ctx.font = '600 18px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('Enter to fly it again · R or click for courses', CX, 560);
}

function drawCrashed(ctx, g) {
  panel(ctx, 640, 380);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff7a5c';
  ctx.font = '900 54px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('WRECKED', CX, 258);
  ctx.fillStyle = '#fff3dd';
  ctx.font = '600 22px "Segoe UI", system-ui, sans-serif';
  wrap(ctx, g.result.reason, CX, 304, 520, 30, true);
  const hit = g.world.rings.filter((r) => r.state === 'passed').length;
  ctx.fillStyle = '#cfe0f0';
  ctx.fillText(`Rings ${hit}/${g.world.rings.length} · Score ${g.score} · ${fmtTime(g.time)} airborne`, CX, 396);
  ctx.fillStyle = '#9fb4c8';
  ctx.font = '600 18px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('Enter to try again · R or click for courses', CX, 448);
}

function panel(ctx, w, h) {
  ctx.fillStyle = 'rgba(6,8,16,.45)';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(12,15,26,.92)';
  roundRect(ctx, CX - w / 2, H / 2 - h / 2, w, h, 22); ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,150,.4)'; ctx.lineWidth = 2;
  roundRect(ctx, CX - w / 2, H / 2 - h / 2, w, h, 22); ctx.stroke();
}

// ------------------------------------------------------------- helpers
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrap(ctx, text, x, y, maxW, lineH, centre = false) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, centre ? x : x, yy);
      line = word; yy += lineH;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
  return yy;
}

function fmtTime(s) {
  const m = Math.floor(s / 60), sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amt, 0, 255);
  const g = clamp(((n >> 8) & 0xff) + amt, 0, 255);
  const b = clamp((n & 0xff) + amt, 0, 255);
  return `rgb(${r},${g},${b})`;
}
