// render.js — paints the dawn valley and the kite on a 2D canvas.
// A hand-rolled perspective projection: terrain quads, river, runway, rings,
// villages and trees are all placed in world metres and projected each frame.

import { terrainHeight, terrainColour, riverCentreX, scatterAround, RUNWAY, VILLAGES } from './world.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function mixFog(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const fr = 246, fg = 205, fb = 160; // dawn haze
  return `rgb(${Math.round(r + (fr - r) * amount)},${Math.round(g + (fg - g) * amount)},${Math.round(b + (fb - b) * amount)})`;
}

export function makeCamera(f, mode, w, h) {
  const sinH = Math.sin(f.heading), cosH = Math.cos(f.heading);
  const back = mode === 'cockpit' ? -3 : 36;
  const up = mode === 'cockpit' ? 1.6 : 11;
  return {
    mode, w, h, focal: h * 1.12,
    x: f.x - sinH * back, y: f.y + up, z: f.z - cosH * back,
    sinH, cosH, pitch: f.pitch, roll: f.roll,
    horizon: h * 0.455 + f.pitch * h * 0.42,
  };
}

// World point -> screen point (null when behind the camera).
export function project(cam, x, y, z) {
  const dx = x - cam.x, dz = z - cam.z;
  const cz = dx * cam.sinH + dz * cam.cosH;
  if (cz < 6) return null;
  const cx = dx * cam.cosH - dz * cam.sinH;
  let sx = cam.w / 2 + (cx / cz) * cam.focal;
  let sy = cam.horizon - ((y - cam.y) / cz) * cam.focal;
  const bank = -cam.roll * 0.5; // the world tilts against the bank
  if (bank !== 0) {
    const ox = sx - cam.w / 2, oy = sy - cam.h * 0.52;
    sx = cam.w / 2 + ox * Math.cos(bank) - oy * Math.sin(bank);
    sy = cam.h * 0.52 + ox * Math.sin(bank) + oy * Math.cos(bank);
  }
  return { x: sx, y: sy, depth: cz, scale: cam.focal / cz };
}

function poly(ctx, pts, fill) {
  if (pts.some((p) => !p)) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawSky(ctx, cam, f, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, cam.horizon + 60);
  grad.addColorStop(0, '#31406e');
  grad.addColorStop(0.45, '#7d7fae');
  grad.addColorStop(0.78, '#e8956d');
  grad.addColorStop(1, '#f7c489');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, cam.w, cam.h);
  // The sun sits in the east; it swings across the sky as you turn.
  const rel = Math.atan2(Math.sin(Math.PI / 2 - f.heading), Math.cos(Math.PI / 2 - f.heading));
  const sunX = cam.w / 2 + Math.tan(clamp(rel, -1.2, 1.2)) * cam.focal;
  const sunY = cam.horizon - 46;
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 340);
  glow.addColorStop(0, 'rgba(255,224,160,0.95)');
  glow.addColorStop(0.18, 'rgba(255,178,102,0.55)');
  glow.addColorStop(1, 'rgba(255,160,90,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, cam.w, cam.horizon + 80);
  ctx.beginPath(); ctx.arc(sunX, sunY, 30, 0, Math.PI * 2);
  ctx.fillStyle = '#ffe9b8'; ctx.fill();
  // Dawn cloud bands, drifting slowly with heading parallax.
  ctx.fillStyle = 'rgba(255,214,178,0.34)';
  for (let i = 0; i < 14; i++) {
    const seed = i * 197.3;
    const cx = ((seed * 13 - f.heading * 420 + time * 2) % (cam.w + 420) + cam.w + 420) % (cam.w + 420) - 210;
    const cy = 34 + (seed % 170);
    const cw = 55 + (seed % 95);
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, cw * 0.13, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + cw * 0.4, cy + 7, cw * 0.6, cw * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Egrets heading for the chars.
  ctx.strokeStyle = 'rgba(40,36,60,0.75)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    const bx = ((i * 173 + time * 26) % (cam.w + 120)) - 60;
    const by = 96 + i * 17 + Math.sin(time * 2 + i) * 5;
    const flap = Math.sin(time * 7 + i * 1.7) * 5;
    ctx.beginPath();
    ctx.moveTo(bx - 11, by + flap); ctx.quadraticCurveTo(bx, by - 4, bx + 1, by);
    ctx.quadraticCurveTo(bx + 3, by - 4, bx + 13, by + flap);
    ctx.stroke();
  }
}

function drawTerrain(ctx, cam, f) {
  const rows = [];
  for (let d = 140; d < 5600; d *= 1.16) rows.push(d);
  const cols = 25;
  const grid = rows.map((d) => {
    const spread = d * 1.25;
    const pts = [];
    for (let i = 0; i <= cols; i++) {
      const side = -spread + (2 * spread * i) / cols;
      const wx = cam.x + cam.sinH * d + cam.cosH * side;
      const wz = cam.z + cam.cosH * d - cam.sinH * side;
      const wy = terrainHeight(wx, wz);
      pts.push({ p: project(cam, wx, wy, wz), wx, wz, wy, d });
    }
    return pts;
  });
  for (let r = grid.length - 2; r >= 0; r--) {
    for (let c = 0; c < cols; c++) {
      const a = grid[r][c], b = grid[r][c + 1], c2 = grid[r + 1][c + 1], d2 = grid[r + 1][c];
      const fog = clamp((a.d - 700) / 4600, 0, 0.55);
      const shade = clamp(0.82 + (b.wy - a.wy) * 0.004, 0.72, 1.08);
      poly(ctx, [a.p, b.p, c2.p, d2.p], mixFog(terrainColour(a.wx, a.wz, a.wy), fog));
      if (shade < 0.9) poly(ctx, [a.p, b.p, c2.p, d2.p], `rgba(30,40,30,${(0.9 - shade) * 0.5})`);
    }
  }
  // The river: a shining ribbon east of the strip.
  for (let z = Math.floor((f.z - 2600) / 200) * 200; z < f.z + 4200; z += 200) {
    const cx1 = riverCentreX(z), cx2 = riverCentreX(z + 200);
    const pts = [
      project(cam, cx1 - 155, 2.5, z), project(cam, cx1 + 155, 2.5, z),
      project(cam, cx2 + 155, 2.5, z + 200), project(cam, cx2 - 155, 2.5, z + 200),
    ];
    if (pts.some((p) => !p)) continue;
    const fog = clamp((pts[0].depth - 700) / 4600, 0, 0.8);
    poly(ctx, pts, mixFog('#4d86a8', fog));
    poly(ctx, [pts[0], pts[1], pts[2], pts[3]], 'rgba(255,205,150,0.16)');
  }
}

function drawRunway(ctx, cam, time) {
  const L = RUNWAY.length / 2, W = RUNWAY.width / 2, y = 12.4;
  const corners = [[-L, -W], [L, -W], [L, W], [-L, W]].map(([x, z]) => project(cam, x, y, z));
  poly(ctx, corners, '#3c4048');
  // Threshold piano keys and centreline dashes.
  ctx.fillStyle = '#f2ead8';
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    poly(ctx, [[-L + 8, i * 5.4 - 1.6], [-L + 52, i * 5.4 - 1.6], [-L + 52, i * 5.4 + 1.6], [-L + 8, i * 5.4 + 1.6]]
      .map(([x, z]) => project(cam, x, y + 0.1, z)), '#f2ead8');
  }
  for (let x = -L + 90; x < L - 60; x += 90) {
    poly(ctx, [[x, -1.1], [x + 42, -1.1], [x + 42, 1.1], [x, 1.1]]
      .map(([px, pz]) => project(cam, px, y + 0.1, pz)), '#f7f0dc');
  }
  // Edge lights, lit amber for the dawn arrival.
  for (let x = -L; x <= L; x += 75) {
    for (const side of [-W - 3, W + 3]) {
      const p = project(cam, x, y + 1, side);
      if (!p) continue;
      const r = clamp(p.scale * 1.1, 1, 5);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = Math.sin(time * 3 + x * 0.05) > -0.4 ? '#ffcf7a' : '#c98f3e';
      ctx.fill();
    }
  }
  const label = project(cam, -L + 120, y + 0.2, 0);
  if (label && label.depth < 1600) {
    ctx.save();
    ctx.translate(label.x, label.y);
    ctx.rotate(-cam.roll * 0.5);
    ctx.font = `bold ${clamp(label.scale * 26, 8, 54)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(247,240,220,0.92)';
    ctx.fillText('09', 0, 0);
    ctx.restore();
  }
}

function drawScatter(ctx, cam, f) {
  const items = scatterAround(f.x, f.z, 2400, 190)
    .map((it) => ({ ...it, p: project(cam, it.x, terrainHeight(it.x, it.z), it.z) }))
    .filter((it) => it.p && it.p.depth < 3200)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const it of items) {
    const s = it.p.scale;
    if (it.kind === 'house') {
      const w = clamp(s * 13, 2, 46), hgt = clamp(s * 8, 2, 30);
      ctx.fillStyle = '#e8dcc2';
      ctx.fillRect(it.p.x - w / 2, it.p.y - hgt, w, hgt);
      ctx.beginPath();
      ctx.moveTo(it.p.x - w * 0.62, it.p.y - hgt);
      ctx.lineTo(it.p.x, it.p.y - hgt - hgt * 0.62);
      ctx.lineTo(it.p.x + w * 0.62, it.p.y - hgt);
      ctx.closePath();
      ctx.fillStyle = it.seed > 0.86 ? '#a8503c' : '#7a5a44';
      ctx.fill();
      if (s > 0.55) { // a lit window
        ctx.fillStyle = '#ffd98a';
        ctx.fillRect(it.p.x - w * 0.12, it.p.y - hgt * 0.62, Math.max(2, w * 0.16), Math.max(2, hgt * 0.24));
      }
    } else {
      const hgt = clamp(s * (13 + it.seed * 9), 2, 64);
      ctx.strokeStyle = '#4c3a28';
      ctx.lineWidth = Math.max(1, s * 1.1);
      ctx.beginPath(); ctx.moveTo(it.p.x, it.p.y); ctx.lineTo(it.p.x, it.p.y - hgt * 0.55); ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(it.p.x, it.p.y - hgt * 0.78, hgt * 0.42, hgt * 0.34, 0, 0, Math.PI * 2);
      ctx.fillStyle = it.seed > 0.8 ? '#3f6b3a' : '#4d7a42';
      ctx.fill();
    }
  }
  // Village name boards when close enough to read.
  ctx.font = '600 13px Georgia, serif';
  ctx.textAlign = 'center';
  for (const v of VILLAGES) {
    const p = project(cam, v.x, terrainHeight(v.x, v.z) + 42, v.z);
    if (p && p.depth > 500 && p.depth < 2600) {
      ctx.fillStyle = 'rgba(24,20,38,0.55)';
      const w = ctx.measureText(v.name).width + 16;
      ctx.beginPath(); ctx.roundRect(p.x - w / 2, p.y - 12, w, 20, 9); ctx.fill();
      ctx.fillStyle = '#ffe2ae';
      ctx.fillText(v.name, p.x, p.y + 2);
    }
  }
}

function drawRings(ctx, cam, rings, nextIndex, time) {
  const ordered = rings.map((ring, i) => ({ ring, i, p: project(cam, ring.x, ring.y, ring.z) }))
    .filter((r) => r.p && !r.ring.done)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const { ring, i, p } of ordered) {
    const isNext = i === nextIndex;
    const radius = ring.r * p.scale;
    if (radius < 3) continue;
    if (isNext) { // a light pillar so the goal reads at a glance
      const foot = project(cam, ring.x, terrainHeight(ring.x, ring.z), ring.z);
      if (foot) {
        const grad = ctx.createLinearGradient(0, p.y, 0, foot.y);
        grad.addColorStop(0, 'rgba(255,196,80,0.35)');
        grad.addColorStop(1, 'rgba(255,196,80,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(p.x - radius * 0.16, p.y, radius * 0.32, foot.y - p.y);
      }
    }
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, radius, radius * 0.96, -cam.roll * 0.5, 0, Math.PI * 2);
    ctx.strokeStyle = isNext ? '#ffc44d' : 'rgba(94,220,205,0.75)';
    ctx.lineWidth = clamp(radius * 0.09, 2, 13) * (isNext ? 1 + Math.sin(time * 4) * 0.14 : 1);
    ctx.shadowColor = isNext ? 'rgba(255,180,60,0.9)' : 'transparent';
    ctx.shadowBlur = isNext ? 18 : 0;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, radius * 0.86, radius * 0.82, -cam.roll * 0.5, 0, Math.PI * 2);
    ctx.strokeStyle = isNext ? 'rgba(255,240,200,0.85)' : 'rgba(200,255,248,0.4)';
    ctx.lineWidth = Math.max(1, radius * 0.025);
    ctx.stroke();
    if (radius > 26) {
      ctx.font = `bold ${clamp(radius * 0.34, 11, 30)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = isNext ? '#ffe9b8' : 'rgba(210,255,250,0.8)';
      ctx.fillText(String(i + 1), p.x, p.y - radius - 8);
    }
  }
}

function drawDropTarget(ctx, cam, drop, time) {
  if (!drop) return;
  const y = terrainHeight(drop.x, drop.z) + 0.6;
  for (const [r, colour] of [[64, 'rgba(255,90,80,0.5)'], [40, 'rgba(255,240,220,0.75)'], [18, 'rgba(255,90,80,0.85)']]) {
    const pts = [];
    for (let a = 0; a <= 20; a++) {
      const t = (a / 20) * Math.PI * 2;
      pts.push(project(cam, drop.x + Math.cos(t) * r, y, drop.z + Math.sin(t) * r));
    }
    if (pts.some((p) => !p)) continue;
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.strokeStyle = colour;
    ctx.lineWidth = 3 + Math.sin(time * 3) * 0.8;
    ctx.stroke();
  }
  const flag = project(cam, drop.x, y + 26, drop.z);
  const base = project(cam, drop.x, y, drop.z);
  if (flag && base) {
    ctx.strokeStyle = '#f4e7cf'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(flag.x, flag.y); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(flag.x, flag.y); ctx.lineTo(flag.x + 22, flag.y + 6); ctx.lineTo(flag.x, flag.y + 13);
    ctx.closePath(); ctx.fillStyle = '#ff5a50'; ctx.fill();
  }
}

// The kite herself, drawn big in the chase view: saffron wings, teal tail,
// spinning prop, mail sack slung under the belly, nav lights lit.
function drawAircraft(ctx, cam, f, time) {
  const cx = cam.w / 2, cy = cam.h * 0.635 + f.pitch * cam.h * 0.16;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(f.roll * 0.92);
  const s = cam.h / 720;
  ctx.scale(s, s);
  // Shadow-side wing then sun-side wing, with aileron hints.
  const wing = (dir, body, tip) => {
    ctx.beginPath();
    ctx.moveTo(dir * 18, -6);
    ctx.quadraticCurveTo(dir * 150, -34 - f.roll * dir * 8, dir * 238, -20);
    ctx.quadraticCurveTo(dir * 244, -6, dir * 226, 2);
    ctx.quadraticCurveTo(dir * 130, 14, dir * 20, 16);
    ctx.closePath();
    ctx.fillStyle = body; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(dir * 196, -26); ctx.quadraticCurveTo(dir * 238, -20, dir * 226, 2);
    ctx.quadraticCurveTo(dir * 205, 6, dir * 192, 8);
    ctx.closePath();
    ctx.fillStyle = tip; ctx.fill();
    ctx.strokeStyle = 'rgba(90,50,20,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(dir * 60, -14); ctx.quadraticCurveTo(dir * 150, -24, dir * 220, -12); ctx.stroke();
  };
  wing(-1, '#e08a2e', '#14666b');
  wing(1, '#f5a83d', '#177a80');
  // Tailplane and fin.
  ctx.beginPath();
  ctx.moveTo(-72, 58); ctx.quadraticCurveTo(0, 44, 72, 58);
  ctx.quadraticCurveTo(64, 74, 0, 72); ctx.quadraticCurveTo(-64, 74, -72, 58);
  ctx.closePath(); ctx.fillStyle = '#177a80'; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-7, 66); ctx.quadraticCurveTo(-4, 6, 3, -2);
  ctx.quadraticCurveTo(12, 22, 10, 66); ctx.closePath();
  ctx.fillStyle = '#0f565c'; ctx.fill();
  ctx.beginPath(); ctx.arc(2, 34, 7, 0, Math.PI * 2);
  ctx.fillStyle = '#ffc44d'; ctx.fill();
  // Fuselage, tapering to the tail, cream with a saffron cheatline.
  ctx.beginPath();
  ctx.moveTo(0, -86);
  ctx.quadraticCurveTo(30, -70, 30, -18);
  ctx.quadraticCurveTo(28, 38, 10, 68);
  ctx.quadraticCurveTo(0, 76, -10, 68);
  ctx.quadraticCurveTo(-28, 38, -30, -18);
  ctx.quadraticCurveTo(-30, -70, 0, -86);
  ctx.closePath();
  const bodyGrad = ctx.createLinearGradient(-30, 0, 30, 0);
  bodyGrad.addColorStop(0, '#d9c9a8'); bodyGrad.addColorStop(0.5, '#fdf3da'); bodyGrad.addColorStop(1, '#c9b48c');
  ctx.fillStyle = bodyGrad; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-29, -8); ctx.quadraticCurveTo(0, 2, 29, -8);
  ctx.lineTo(27, 4); ctx.quadraticCurveTo(0, 14, -27, 4);
  ctx.closePath(); ctx.fillStyle = '#e08a2e'; ctx.fill();
  // Canopy glass with the pilot's silhouette.
  ctx.beginPath();
  ctx.ellipse(0, -38, 17, 27, 0, 0, Math.PI * 2);
  const glass = ctx.createLinearGradient(-16, -64, 16, -12);
  glass.addColorStop(0, '#bfe3ea'); glass.addColorStop(0.55, '#4d7d96'); glass.addColorStop(1, '#2c4a63');
  ctx.fillStyle = glass; ctx.fill();
  ctx.beginPath(); ctx.arc(0, -40, 8.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(30,26,40,0.85)'; ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, -24, 11, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.ellipse(0, -38, 17, 27, 0, Math.PI * 1.15, Math.PI * 1.62); ctx.stroke();
  // Engine cowling and the blurred prop disc.
  ctx.beginPath(); ctx.ellipse(0, -82, 19, 13, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#8a4a24'; ctx.fill();
  const propAngle = time * (14 + f.throttle * 46);
  ctx.save();
  ctx.translate(0, -88);
  ctx.beginPath(); ctx.ellipse(0, 0, 58, 15, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(60,44,30,0.20)'; ctx.fill();
  for (const off of [0, Math.PI]) {
    ctx.save(); ctx.rotate(propAngle + off); ctx.scale(1, 0.26);
    ctx.beginPath(); ctx.ellipse(27, 0, 27, 6, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(70,48,28,0.5)'; ctx.fill();
    ctx.restore();
  }
  ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2);
  ctx.fillStyle = '#5d3a1e'; ctx.fill();
  ctx.restore();
  // Struts, fixed gear and the mail sack.
  ctx.strokeStyle = '#5d4a33'; ctx.lineWidth = 4;
  for (const dir of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(dir * 14, 22); ctx.lineTo(dir * 44, 62); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(dir * 47, 68, 13, 8, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#2c2c34'; ctx.fill();
    ctx.beginPath(); ctx.arc(dir * 47, 68, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = '#c9b48c'; ctx.fill();
  }
  if (!f.parcelDropped) {
    ctx.beginPath(); ctx.ellipse(0, 40, 15, 19, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#a86a35'; ctx.fill();
    ctx.strokeStyle = '#7a4a22'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-13, 32); ctx.quadraticCurveTo(0, 38, 13, 32); ctx.stroke();
  }
  // Nav lights: red left, green right, strobe on the tail.
  const light = (x, y, colour, r) => {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = colour; ctx.shadowColor = colour; ctx.shadowBlur = 12; ctx.fill(); ctx.shadowBlur = 0;
  };
  light(-232, -12, '#ff4a42', 5);
  light(232, -12, '#3dff8a', 5);
  if (Math.sin(time * 5.2) > 0.82) light(2, 70, '#ffffff', 5);
  ctx.restore();
}

function drawCockpitFrame(ctx, cam, f, time) {
  // Nose, prop arc and canopy pillars; the lit panel is drawn by the HUD.
  ctx.save();
  const cx = cam.w / 2, base = cam.h;
  ctx.beginPath();
  ctx.moveTo(cx - 150, base); ctx.quadraticCurveTo(cx - 90, base - 190, cx, base - 205);
  ctx.quadraticCurveTo(cx + 90, base - 190, cx + 150, base);
  ctx.closePath();
  const nose = ctx.createLinearGradient(cx - 150, 0, cx + 150, 0);
  nose.addColorStop(0, '#c9b48c'); nose.addColorStop(0.5, '#fdf3da'); nose.addColorStop(1, '#b89a6e');
  ctx.fillStyle = nose; ctx.fill();
  ctx.beginPath(); ctx.ellipse(cx, base - 196, 128, 30, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(60,44,30,0.18)'; ctx.fill();
  ctx.strokeStyle = '#3a2f3f'; ctx.lineWidth = 26;
  ctx.beginPath(); ctx.moveTo(30, base); ctx.quadraticCurveTo(90, cam.h * 0.42, 210, 26); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cam.w - 30, base); ctx.quadraticCurveTo(cam.w - 90, cam.h * 0.42, cam.w - 210, 26); ctx.stroke();
  ctx.lineWidth = 20;
  ctx.beginPath(); ctx.moveTo(196, 22); ctx.quadraticCurveTo(cx, -26, cam.w - 196, 22); ctx.stroke();
  ctx.restore();
}

function drawWeather(ctx, cam, f, mission, time) {
  if (f.speed > 58) { // slipstream streaks at speed
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 16; i++) {
      const seed = (i * 137.5 + time * 900) % 1000;
      const ang = (i / 16) * Math.PI * 2;
      const r0 = 190 + seed * 0.55;
      ctx.beginPath();
      ctx.moveTo(cam.w / 2 + Math.cos(ang) * r0, cam.h * 0.52 + Math.sin(ang) * r0 * 0.62);
      ctx.lineTo(cam.w / 2 + Math.cos(ang) * (r0 + 46), cam.h * 0.52 + Math.sin(ang) * (r0 + 46) * 0.62);
      ctx.stroke();
    }
  }
  if (mission && mission.wind >= 10) { // storm rain slanting past
    ctx.strokeStyle = 'rgba(190,215,240,0.4)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 90; i++) {
      const x = ((i * 167.3 + time * 620) % (cam.w + 80)) - 40;
      const y = ((i * 271.7 + time * 980) % (cam.h + 60)) - 30;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 13, y + 30); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(38,44,72,0.20)';
    ctx.fillRect(0, 0, cam.w, cam.h * 0.3);
  }
}

export function drawScene(ctx, view) {
  const { f, rings, nextIndex, mission, camera, time } = view;
  const cam = makeCamera(f, camera, ctx.canvas.width, ctx.canvas.height);
  drawSky(ctx, cam, f, time);
  drawTerrain(ctx, cam, f);
  drawRunway(ctx, cam, time);
  drawDropTarget(ctx, cam, mission.drop && !f.parcelDropped ? mission.drop : null, time);
  drawScatter(ctx, cam, f);
  drawRings(ctx, cam, rings, nextIndex, time);
  // The kite's shadow racing over the paddy sells the height.
  const shadow = project(cam, f.x, terrainHeight(f.x, f.z) + 0.5, f.z);
  if (shadow && camera === 'chase') {
    const r = clamp(shadow.scale * 15, 4, 90);
    ctx.beginPath(); ctx.ellipse(shadow.x, shadow.y, r, r * 0.3, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30,40,26,0.35)'; ctx.fill();
  }
  if (camera === 'cockpit') drawCockpitFrame(ctx, cam, f, time);
  else drawAircraft(ctx, cam, f, time);
  drawWeather(ctx, cam, f, mission, time);
  return cam;
}
