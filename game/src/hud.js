// hud.js — the lit instrument panel: speed and altitude tapes, compass strip,
// artificial horizon, throttle/fuel/damage gauges, minimap and warnings.
// Altitude, speed and heading are always on screen, big enough to read shrunk.

import { knots, feet, headingDeg } from './flight.js';
import { RUNWAY, riverCentreX } from './world.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const INK = '#ffe2ae';
const CYAN = '#7de8dc';
const PANEL = 'rgba(18,16,34,0.72)';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,96,0.5)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function label(ctx, text, x, y, size = 12, colour = 'rgba(255,226,174,0.75)', align = 'center') {
  ctx.font = `600 ${size}px Georgia, serif`;
  ctx.textAlign = align;
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}

function drawCompass(ctx, f, w) {
  const cx = w / 2, y = 16, width = 460;
  panel(ctx, cx - width / 2, y, width, 44);
  const hdg = headingDeg(f);
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  ctx.save();
  ctx.beginPath(); ctx.roundRect(cx - width / 2 + 4, y + 3, width - 8, 38, 9); ctx.clip();
  for (let deg0 = Math.floor((hdg - 70) / 5) * 5; deg0 <= hdg + 70; deg0 += 5) {
    const d = deg0 - hdg;
    const deg = ((deg0 % 360) + 360) % 360;
    const x = cx + d * 3.1;
    if (deg % 45 === 0) {
      label(ctx, points[deg / 45], x, y + 21, 16, deg === 90 ? '#ffc44d' : INK);
      label(ctx, String(deg).padStart(3, '0') + '°', x, y + 37, 10, 'rgba(255,226,174,0.6)');
    } else if (deg % 15 === 0) {
      ctx.fillStyle = 'rgba(255,226,174,0.65)';
      ctx.fillRect(x - 1, y + 8, 2, 12);
    }
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(cx - 8, y + 2); ctx.lineTo(cx + 8, y + 2); ctx.lineTo(cx, y + 13);
  ctx.closePath(); ctx.fillStyle = '#ffc44d'; ctx.fill();
  label(ctx, 'HDG', cx - width / 2 + 30, y + 28, 11);
  label(ctx, String(hdg).padStart(3, '0') + '°', cx + width / 2 - 36, y + 29, 17, '#ffc44d');
}

function drawTape(ctx, x, y, h, value, step, title, unit, colour, dangerBelow = null) {
  panel(ctx, x, y, 86, h);
  label(ctx, title, x + 43, y + 20, 11);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 4, y + 26, 78, h - 58, 8); ctx.clip();
  const centre = y + h / 2 + 8;
  const pxPerUnit = (h - 70) / (step * 4);
  const first = Math.floor((value - step * 2.2) / step) * step;
  for (let v = first; v < value + step * 2.4; v += step) {
    if (v < 0) continue;
    const ty = centre - (v - value) * pxPerUnit;
    ctx.fillStyle = dangerBelow !== null && v < dangerBelow ? '#ff6a5e' : 'rgba(255,226,174,0.8)';
    ctx.fillRect(x + 12, ty - 1, 14, 2);
    label(ctx, String(Math.round(v)), x + 52, ty + 5, 14, dangerBelow !== null && v < dangerBelow ? '#ff8a7e' : INK);
  }
  ctx.restore();
  // The current value in a lit window at the centre of the tape.
  ctx.beginPath(); ctx.roundRect(x + 8, centre - 17, 70, 34, 8);
  ctx.fillStyle = 'rgba(255,196,77,0.92)'; ctx.fill();
  label(ctx, String(Math.round(value)), x + 43, centre + 7, 21, '#2a1a08');
  label(ctx, unit, x + 43, y + h - 10, 11, colour);
}

function drawHorizon(ctx, f, cx, cy) {
  // Pitch ladder and flight-path marker, centred on the view.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-f.roll);
  ctx.strokeStyle = 'rgba(125,232,220,0.85)';
  ctx.lineWidth = 2;
  for (const deg of [-20, -10, 10, 20]) {
    const y = (deg * Math.PI / 180 - f.pitch) * 340;
    if (Math.abs(y) > 150) continue;
    const half = deg > 0 ? 54 : 40;
    ctx.beginPath();
    ctx.moveTo(-half - 26, y); ctx.lineTo(-half, y); ctx.lineTo(-half, y + (deg > 0 ? 7 : -7));
    ctx.moveTo(half + 26, y); ctx.lineTo(half, y); ctx.lineTo(half, y + (deg > 0 ? 7 : -7));
    ctx.stroke();
    label(ctx, String(Math.abs(deg)), -half - 40, y + 4, 11, CYAN);
    label(ctx, String(Math.abs(deg)), half + 40, y + 4, 11, CYAN);
  }
  ctx.restore();
  // Flight path marker + bank pointer.
  ctx.strokeStyle = '#ffc44d';
  ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.arc(cx, cy, 11, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy); ctx.lineTo(cx - 13, cy);
  ctx.moveTo(cx + 13, cy); ctx.lineTo(cx + 34, cy);
  ctx.moveTo(cx, cy - 20); ctx.lineTo(cx, cy - 12);
  ctx.stroke();
  ctx.save();
  ctx.translate(cx, cy - 128);
  ctx.rotate(f.roll);
  ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(-8, -4); ctx.lineTo(8, -4); ctx.closePath();
  ctx.fillStyle = '#ffc44d'; ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,226,174,0.55)';
  ctx.lineWidth = 2;
  for (const a of [-60, -30, 0, 30, 60]) {
    const t = a * Math.PI / 180;
    ctx.beginPath();
    ctx.moveTo(cx + Math.sin(t) * 122, cy - 128 - Math.cos(t) * 10 + 10);
    ctx.lineTo(cx + Math.sin(t) * 122, cy - 128 - Math.cos(t) * 10 + (a === 0 ? 18 : 13));
    ctx.stroke();
  }
}

function gauge(ctx, x, y, w, title, frac, colour, text) {
  label(ctx, title, x, y + 4, 11, 'rgba(255,226,174,0.8)', 'left');
  ctx.beginPath(); ctx.roundRect(x + 62, y - 8, w, 13, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x + 62, y - 8, Math.max(4, w * clamp(frac, 0, 1)), 13, 6);
  ctx.fillStyle = colour; ctx.fill();
  label(ctx, text, x + 70 + w, y + 4, 12, INK, 'left');
}

function drawGauges(ctx, f, h) {
  const x = 22, y = h - 118;
  panel(ctx, x, y, 292, 96);
  gauge(ctx, x + 14, y + 26, 128, 'THROTTLE', f.throttle, '#ffc44d', `${Math.round(f.throttle * 100)}%`);
  gauge(ctx, x + 14, y + 54, 128, 'FUEL', f.fuel / 100, f.fuel < 18 ? '#ff6a5e' : '#7de8dc', `${Math.round(f.fuel)}`);
  gauge(ctx, x + 14, y + 82, 128, 'DAMAGE', f.damage / 100, f.damage > 55 ? '#ff6a5e' : '#a8d97a', `${Math.round(f.damage)}%`);
}

function drawMinimap(ctx, f, rings, nextIndex, mission, w, h) {
  const size = 168, x = w - size - 22, y = h - size - 22;
  panel(ctx, x, y, size, size, 14);
  label(ctx, 'MEGHNA FLATS', x + size / 2, y + 18, 10);
  const scale = size / 5600;
  const toMap = (wx, wz) => [x + size / 2 + wx * scale, y + size / 2 - wz * scale];
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 5, y + 24, size - 10, size - 30, 10); ctx.clip();
  ctx.fillStyle = 'rgba(70,110,70,0.55)';
  ctx.fillRect(x, y, size, size);
  ctx.strokeStyle = 'rgba(110,180,220,0.9)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  for (let z = -2800; z <= 2800; z += 200) {
    const [mx, my] = toMap(riverCentreX(z), z);
    if (z === -2800) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
  }
  ctx.stroke();
  const [rx, ry] = toMap(RUNWAY.x, RUNWAY.z);
  ctx.fillStyle = '#f2ead8';
  ctx.fillRect(rx - 13, ry - 2, 26, 4);
  label(ctx, '09', rx + 20, ry + 4, 9, INK);
  rings.forEach((ring, i) => {
    if (ring.done) return;
    const [mx, my] = toMap(ring.x, ring.z);
    ctx.beginPath(); ctx.arc(mx, my, i === nextIndex ? 6 : 4, 0, Math.PI * 2);
    ctx.strokeStyle = i === nextIndex ? '#ffc44d' : CYAN;
    ctx.lineWidth = 2; ctx.stroke();
  });
  if (mission.drop && !f.parcelDropped) {
    const [mx, my] = toMap(mission.drop.x, mission.drop.z);
    ctx.strokeStyle = '#ff6a5e'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mx - 6, my - 6); ctx.lineTo(mx + 6, my + 6);
    ctx.moveTo(mx + 6, my - 6); ctx.lineTo(mx - 6, my + 6);
    ctx.stroke();
  }
  const [px, py] = toMap(f.x, f.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(f.heading);
  ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fillStyle = '#ffc44d'; ctx.fill();
  ctx.restore();
  ctx.restore();
  label(ctx, 'N', x + size - 16, y + 36, 12, '#ffc44d');
}

function drawMissionCard(ctx, f, rings, nextIndex, mission) {
  const x = 22, y = 16;
  panel(ctx, x, y, 330, 104);
  label(ctx, `SAFFRON POST · ${mission.name.toUpperCase()}`, x + 16, y + 24, 13, '#ffc44d', 'left');
  label(ctx, mission.objective, x + 16, y + 46, 12.5, INK, 'left');
  const target = rings[nextIndex];
  let next = 'All rings done — land on Runway 09';
  if (target) {
    const dist = Math.round(Math.hypot(target.x - f.x, target.z - f.z));
    next = `Next ring ${nextIndex + 1}/${rings.length} · ${dist} m · ${Math.round(target.y * 3.281)} ft`;
  } else if (mission.drop && !f.parcelDropped) {
    next = `Drop the parcel on ${mission.drop.name} (X)`;
  }
  label(ctx, next, x + 16, y + 68, 12.5, CYAN, 'left');
  const mins = Math.floor(f.time / 60), secs = Math.floor(f.time % 60);
  label(ctx, `Score ${f.score} · Rings ${f.ringsDone}/${rings.length} · ${mins}:${String(secs).padStart(2, '0')}`,
    x + 16, y + 90, 12.5, INK, 'left');
}

function drawWarnings(ctx, f, w, h, time) {
  const warnings = [];
  if (f.stalled) warnings.push(['STALL — nose down, add power', '#ff6a5e']);
  if (f.fuel <= 0) warnings.push(['ENGINE STARVED — glide for the strip', '#ff6a5e']);
  else if (f.fuel < 16) warnings.push(['LOW FUEL', '#ffc44d']);
  if (f.damage > 60) warnings.push(['AIRFRAME HURTING — land soon', '#ffc44d']);
  if (f.y < 55 && f.verticalSpeed < -7) warnings.push(['SINK RATE', '#ff6a5e']);
  warnings.slice(0, 2).forEach(([text, colour], i) => {
    if (Math.sin(time * 6) < -0.55 && i === 0) return; // blink the worst one
    const y = h * 0.2 + i * 40;
    ctx.font = 'bold 21px Georgia, serif';
    const width = ctx.measureText(text).width + 36;
    ctx.beginPath(); ctx.roundRect(w / 2 - width / 2, y - 24, width, 34, 10);
    ctx.fillStyle = 'rgba(40,12,16,0.78)'; ctx.fill();
    ctx.strokeStyle = colour; ctx.lineWidth = 1.6; ctx.stroke();
    label(ctx, text, w / 2, y, 21, colour);
  });
}

function drawCockpitPanel(ctx, f, w, h) {
  // A brass-and-bakelite panel across the bottom in cockpit view, dials lit.
  const y = h - 132;
  ctx.beginPath();
  ctx.moveTo(w * 0.16, h); ctx.lineTo(w * 0.22, y); ctx.lineTo(w * 0.78, y); ctx.lineTo(w * 0.84, h);
  ctx.closePath();
  ctx.fillStyle = '#241d33'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,96,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  const dial = (cx, title, value, frac, colour) => {
    ctx.beginPath(); ctx.arc(cx, y + 58, 40, 0, Math.PI * 2);
    ctx.fillStyle = '#141126'; ctx.fill();
    ctx.strokeStyle = '#c9a45c'; ctx.lineWidth = 3; ctx.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      ctx.strokeStyle = 'rgba(255,226,174,0.8)'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 31, y + 58 + Math.sin(a) * 31);
      ctx.lineTo(cx + Math.cos(a) * 36, y + 58 + Math.sin(a) * 36);
      ctx.stroke();
    }
    const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
    ctx.strokeStyle = colour; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(cx, y + 58);
    ctx.lineTo(cx + Math.cos(a) * 30, y + 58 + Math.sin(a) * 30); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, y + 58, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffc44d'; ctx.fill();
    label(ctx, title, cx, y + 112, 11);
    label(ctx, value, cx, y + 88, 13, colour);
  };
  dial(w * 0.32, 'KNOTS', String(Math.round(knots(f))), knots(f) / 160, CYAN);
  dial(w * 0.44, 'ALT FT', String(Math.round(feet(f))), feet(f) / 3000, INK);
  dial(w * 0.56, 'HEADING', String(headingDeg(f)).padStart(3, '0') + '°', headingDeg(f) / 360, '#ffc44d');
  dial(w * 0.68, 'FUEL', String(Math.round(f.fuel)), f.fuel / 100, f.fuel < 18 ? '#ff6a5e' : '#a8d97a');
}

export function drawHud(ctx, view) {
  const { f, rings, nextIndex, mission, camera, time } = view;
  const w = ctx.canvas.width, h = ctx.canvas.height;
  drawCompass(ctx, f, w);
  drawMissionCard(ctx, f, rings, nextIndex, mission);
  drawTape(ctx, 22, h * 0.3, h * 0.4, knots(f), 20, 'SPEED', 'KNOTS', CYAN, 42);
  drawTape(ctx, w - 108, h * 0.3, h * 0.4, feet(f), 200, 'ALTITUDE', 'FEET', INK);
  const vs = Math.round(f.verticalSpeed * 196.85);
  panel(ctx, w - 108, h * 0.3 - 50, 86, 40);
  label(ctx, 'V/S FPM', w - 65, h * 0.3 - 34, 10);
  label(ctx, `${vs > 0 ? '+' : ''}${vs}`, w - 65, h * 0.3 - 16, 15, vs < -700 ? '#ff8a7e' : CYAN);
  drawHorizon(ctx, f, w / 2, h * 0.47);
  if (camera === 'cockpit') drawCockpitPanel(ctx, f, w, h);
  else drawGauges(ctx, f, h);
  drawMinimap(ctx, f, rings, nextIndex, mission, w, h);
  drawWarnings(ctx, f, w, h, time);
  label(ctx, camera === 'cockpit' ? 'COCKPIT · C for chase' : 'CHASE · C for cockpit', w - 106, 34, 11, 'rgba(255,226,174,0.8)');
}
