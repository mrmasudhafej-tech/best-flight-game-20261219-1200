// Tests for the flight model and the valley it flies over.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MISSIONS, terrainHeight, isOverRunway } from '../game/src/world.js';
import { newFlight, stepFlight, threadedRing, dropParcel, knots, headingDeg } from '../game/src/flight.js';

const cruise = { pitchIn: 0, rollIn: 0, throttleIn: 0, brake: false };

test('the valley is deterministic and the strip is flat', () => {
  assert.equal(terrainHeight(123, -456), terrainHeight(123, -456));
  assert.equal(terrainHeight(0, 0), 12);
  assert.ok(isOverRunway(300, 10));
  assert.ok(!isOverRunway(300, 200));
  assert.ok(terrainHeight(-3500, 0) > terrainHeight(0, 0), 'hills rise to the west');
});

test('every mission has rings, fuel and a brief', () => {
  for (const mission of MISSIONS) {
    assert.ok(mission.rings().length >= 7);
    assert.ok(mission.fuel > 0 && mission.brief.length > 40);
  }
});

test('full throttle accelerates and burns fuel', () => {
  const f = newFlight(MISSIONS[0]);
  f.throttle = 1;
  const startSpeed = f.speed, startFuel = f.fuel;
  for (let i = 0; i < 240; i++) stepFlight(f, cruise, 1 / 60);
  assert.ok(f.speed > startSpeed, `speed ${f.speed} should beat ${startSpeed}`);
  assert.ok(f.fuel < startFuel);
  assert.ok(knots(f) > 90);
});

test('hauling the nose up slowly stalls the wing', () => {
  const f = newFlight(MISSIONS[0]);
  f.speed = 24; f.throttle = 0;
  let stalled = false;
  for (let i = 0; i < 360 && f.state === 'flying'; i++) {
    const events = stepFlight(f, { ...cruise, pitchIn: 1 }, 1 / 60);
    if (events.includes('stall')) stalled = true;
  }
  assert.ok(stalled || f.stalled, 'expected a stall');
});

test('banking turns the kite', () => {
  const f = newFlight(MISSIONS[0]);
  const before = headingDeg(f);
  for (let i = 0; i < 180; i++) stepFlight(f, { ...cruise, rollIn: 1 }, 1 / 60);
  assert.notEqual(headingDeg(f), before);
});

test('a gentle arrival on Runway 09 lands and scores', () => {
  const f = newFlight(MISSIONS[0]);
  Object.assign(f, { x: -200, y: 16, z: 0, heading: Math.PI / 2, pitch: -0.02, roll: 0, speed: 34, throttle: 0.2 });
  let landed = false;
  for (let i = 0; i < 240 && f.state === 'flying'; i++) {
    if (stepFlight(f, cruise, 1 / 60).includes('landed')) landed = true;
  }
  assert.ok(landed, `expected landing, got ${f.state}`);
  assert.ok(f.score > 200);
});

test('a steep arrival crashes', () => {
  const f = newFlight(MISSIONS[0]);
  Object.assign(f, { x: 900, y: 60, z: 900, pitch: -0.55, speed: 60, throttle: 0 });
  for (let i = 0; i < 240 && f.state === 'flying'; i++) stepFlight(f, cruise, 1 / 60);
  assert.equal(f.state, 'crashed');
});

test('threading a ring and dropping the parcel score', () => {
  const ring = { x: 0, y: 130, z: 850, r: 44, done: false };
  const prev = { x: 0, y: 130, z: 800 };
  const f = newFlight(MISSIONS[1]);
  Object.assign(f, { x: 0, y: 130, z: 845 });
  assert.ok(threadedRing(prev, f, ring));
  const target = MISSIONS[1].drop;
  Object.assign(f, { x: target.x - 260, y: 90, z: target.z, heading: Math.PI / 2, speed: 40 });
  const result = dropParcel(f, target);
  assert.ok(result && result.miss < 320, `parcel miss ${result?.miss}`);
  assert.equal(dropParcel(f, target), null, 'only one parcel aboard');
});
