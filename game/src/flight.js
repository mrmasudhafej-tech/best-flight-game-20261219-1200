// flight.js — a forgiving but honest little flight model for the mail kite.
// Speed bleeds in climbs and hard banks, the wing stalls if you haul the nose
// up too slowly, fuel burns with throttle, and the ground has opinions.

import { terrainHeight, isOverRunway, isOverWater } from './world.js';

export const STALL_SPEED = 21;      // m/s, about 41 knots
export const MAX_SPEED = 78;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function newFlight(mission) {
  return {
    x: -1500, y: 150, z: -40,
    heading: Math.PI / 2,           // east, toward Runway 09 and the first ring
    pitch: 0.02, roll: 0,
    speed: 46, throttle: 0.62,
    fuel: mission.fuel, damage: 0,
    verticalSpeed: 0, stalled: false, onGround: false,
    time: 0, score: 0, ringsDone: 0, parcelDropped: false, parcelScore: 0,
    state: 'flying',                // flying | landed | crashed | ditched
    message: '',
  };
}

// controls: { pitchIn, rollIn, throttleIn, brake } each roughly -1..1 / bool.
// wind: { x, z } m/s. Returns events that happened this step (strings).
export function stepFlight(f, controls, dt, wind = { x: 0, z: 0 }) {
  const events = [];
  if (f.state !== 'flying') return events;
  dt = Math.min(dt, 0.05);
  f.time += dt;

  // Throttle and fuel: full power is thirsty, idle sips.
  f.throttle = clamp(f.throttle + controls.throttleIn * dt * 0.55, 0, 1);
  if (f.fuel > 0) f.fuel = Math.max(0, f.fuel - dt * (0.22 + f.throttle * f.throttle * 1.15));
  const power = f.fuel > 0 ? f.throttle : 0;

  // Attitude: controls answer at every speed, but sluggishly when slow.
  const authority = clamp(f.speed / 42, 0.35, 1.15);
  f.pitch = clamp(f.pitch + controls.pitchIn * dt * 0.62 * authority, -0.62, 0.55);
  const targetRoll = controls.rollIn * 1.05;
  f.roll += (targetRoll - f.roll) * Math.min(1, dt * 3.4);
  if (Math.abs(controls.rollIn) < 0.05) f.roll *= Math.max(0, 1 - dt * 1.6);
  const turnRate = Math.tan(f.roll) * 9.81 / Math.max(f.speed, 18);
  f.heading = (f.heading + turnRate * dt + Math.PI * 2) % (Math.PI * 2);

  // Energy: engine pushes, drag and gravity along the flight path take away.
  const thrust = power * 13.5;
  const drag = 0.0016 * f.speed * f.speed + Math.abs(f.roll) * 2.4 + (controls.brake ? 7.5 : 0);
  const gravityAlongPath = -Math.sin(f.pitch) * 9.81;
  f.speed = clamp(f.speed + (thrust - drag + gravityAlongPath) * dt, 8, MAX_SPEED);

  // Stall: nose drops, lift fades, the kite mushes downward until speed returns.
  const wasStalled = f.stalled;
  f.stalled = f.speed < STALL_SPEED && f.pitch > -0.05;
  if (f.stalled) {
    f.pitch = Math.max(-0.38, f.pitch - dt * 0.9);
    if (!wasStalled) events.push('stall');
  }

  const liftFactor = f.stalled ? 0.45 : 1;
  f.verticalSpeed = Math.sin(f.pitch) * f.speed * liftFactor - (f.stalled ? 6.5 : 0);
  f.x += (Math.sin(f.heading) * Math.cos(f.pitch) * f.speed + wind.x) * dt;
  f.z += (Math.cos(f.heading) * Math.cos(f.pitch) * f.speed + wind.z) * dt;
  f.y += f.verticalSpeed * dt;

  // Ground contact: a gentle arrival on the strip is a landing, anything
  // steep, fast, banked or off-strip is damage, a ditching or a crash.
  const ground = terrainHeight(f.x, f.z);
  if (f.y <= ground + 2.2) {
    f.y = ground + 2.2;
    const gentle = f.verticalSpeed > -4.2 && Math.abs(f.roll) < 0.32 && f.speed < 52;
    if (isOverRunway(f.x, f.z, 6) && gentle) {
      f.state = 'landed'; f.onGround = true;
      const centreBonus = Math.max(0, 60 - Math.abs(f.z) * 1.4);
      f.score += Math.round(220 + centreBonus + f.fuel * 1.5 - f.damage);
      events.push('landed');
    } else if (isOverWater(f.x, f.z) && f.verticalSpeed > -6) {
      f.state = 'ditched'; f.damage = Math.min(100, f.damage + 45);
      events.push('ditched');
    } else if (gentle && f.speed < 34) {
      f.state = 'landed'; f.onGround = true; f.damage = Math.min(100, f.damage + 18);
      f.score += 60;
      events.push('rough-landing');
    } else {
      f.state = 'crashed'; f.damage = 100;
      events.push('crashed');
    }
  }

  // Scraping a ridge without quite touching still bends the kite.
  if (f.state === 'flying' && f.y < ground + 9 && f.verticalSpeed < -3) {
    f.damage = Math.min(100, f.damage + dt * 26);
    if (f.damage >= 100) { f.state = 'crashed'; events.push('crashed'); }
  }
  if (f.fuel <= 0 && power === 0 && !f.warnedFuel) { f.warnedFuel = true; events.push('fuel-empty'); }
  return events;
}

// Did the kite pass through this ring between the previous and current spot?
export function threadedRing(prev, f, ring) {
  const before = Math.hypot(prev.x - ring.x, prev.y - ring.y, prev.z - ring.z);
  const after = Math.hypot(f.x - ring.x, f.y - ring.y, f.z - ring.z);
  if (after > ring.r || after >= before + ring.r) return false;
  // Close approach inside the hoop counts; grazing the rim only bends paint.
  if (after < ring.r * 0.82) return true;
  f.damage = Math.min(100, f.damage + 4);
  return true;
}

export function dropParcel(f, target) {
  if (f.parcelDropped || !target) return null;
  f.parcelDropped = true;
  // The parcel keeps the kite's forward throw while it falls.
  const fallTime = Math.sqrt(Math.max(0, (f.y - terrainHeight(target.x, target.z))) / 4.9);
  const landX = f.x + Math.sin(f.heading) * f.speed * fallTime * 0.72;
  const landZ = f.z + Math.cos(f.heading) * f.speed * fallTime * 0.72;
  const miss = Math.hypot(landX - target.x, landZ - target.z);
  f.parcelScore = miss < 60 ? 300 : miss < 150 ? 180 : miss < 320 ? 80 : 0;
  f.score += f.parcelScore;
  return { landX, landZ, miss, points: f.parcelScore };
}

export const knots = (f) => f.speed * 1.944;
export const feet = (f) => Math.max(0, (f.y - 12)) * 3.281;
export const headingDeg = (f) => Math.round((f.heading * 180 / Math.PI) % 360);
