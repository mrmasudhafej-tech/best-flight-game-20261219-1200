// main.js — Saffron Post: input, mission flow and the frame loop.
// Keyboard and mouse both fly the kite; three sorties, one little aeroplane.
// The dawn post waits for nobody: rings first, parcel second, runway last.

import { MISSIONS } from './world.js';
import { newFlight, stepFlight, threadedRing, dropParcel } from './flight.js';
import { drawScene } from './render.js';
import { drawHud } from './hud.js';
import { KiteAudio } from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const brief = document.getElementById('brief');
const briefText = document.getElementById('briefText');
const toast = document.getElementById('toast');
const audio = new KiteAudio();

const params = new URLSearchParams(location.search);
const shot = params.get('shot');

let missionIndex = 0;
let mission = MISSIONS[0];
let rings = mission.rings();
let flight = newFlight(mission);
let camera = 'chase';
let playing = false;
let paused = false;
let finished = false;
let toastTimer = 0;
const keys = new Set();
const mouse = { x: 0, y: 0, active: false };

function nextRingIndex() {
  const i = rings.findIndex((r) => !r.done);
  return i === -1 ? rings.length : i;
}

function say(text, seconds = 2.6) {
  toast.textContent = text;
  toast.classList.add('show');
  toastTimer = seconds;
}

function reset(index) {
  missionIndex = index;
  mission = MISSIONS[index];
  rings = mission.rings();
  flight = newFlight(mission);
  finished = false;
  paused = false;
  briefText.textContent = mission.brief;
  document.querySelectorAll('#missionButtons button').forEach((b) => {
    b.classList.toggle('picked', Number(b.dataset.mission) === index);
  });
}

function startFlying() {
  reset(missionIndex);
  playing = true;
  brief.classList.add('hidden');
  audio.start();
  say(`${mission.name} — ${mission.objective}`, 3.4);
}

function endSortie(kind) {
  finished = true;
  playing = false;
  const lines = {
    landed: `Down safe on the strip. Score ${flight.score} — the post is through.`,
    'rough-landing': `A rough arrival in the paddy, but she walks away. Score ${flight.score}.`,
    ditched: `Ditched in the river; the boatmen will tow her in. Score ${flight.score}.`,
    crashed: `The kite is bent beyond flying. Score ${flight.score}. Press R to try again.`,
  };
  briefText.textContent = lines[kind] || lines.crashed;
  brief.classList.remove('hidden');
  document.getElementById('flyButton').textContent = 'Fly again (Enter)';
  if (kind === 'landed') audio.chime([784, 988, 1175, 1568]);
  else audio.thud();
}

function readControls() {
  let pitchIn = 0, rollIn = 0, throttleIn = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) pitchIn -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) pitchIn += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) rollIn -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) rollIn += 1;
  if (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Equal')) throttleIn += 1;
  if (keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('Minus')) throttleIn -= 1;
  if (mouse.active && pitchIn === 0 && rollIn === 0) {
    rollIn = Math.max(-1, Math.min(1, mouse.x * 1.7));
    pitchIn = Math.max(-1, Math.min(1, -mouse.y * 1.5));
  }
  return { pitchIn, rollIn, throttleIn, brake: keys.has('Space') };
}

function windNow(time) {
  const base = mission.wind;
  const gust = mission.wind >= 10 ? Math.sin(time * 0.7) * 5 + Math.sin(time * 2.3) * 2.5 : Math.sin(time * 0.4) * 1.2;
  return { x: base * 0.55 + gust, z: -base * 0.35 + gust * 0.4 };
}

function update(dt, time) {
  if (!playing || paused || finished) return;
  const prev = { x: flight.x, y: flight.y, z: flight.z };
  const events = stepFlight(flight, readControls(), dt, windNow(time));
  const idx = nextRingIndex();
  if (idx < rings.length && threadedRing(prev, flight, rings[idx])) {
    rings[idx].done = true;
    flight.ringsDone += 1;
    const points = 120 + Math.round(flight.speed);
    flight.score += points;
    audio.chime([1047, 1568]);
    say(idx + 1 >= rings.length
      ? (mission.drop && !flight.parcelDropped ? `Last ring! Now drop the parcel on ${mission.drop.name} (X)` : 'Last ring! Bring her home to Runway 09')
      : `Ring ${idx + 1} threaded · +${points}`);
  }
  for (const event of events) {
    if (event === 'stall') { say('Stall! Nose down, add power'); audio.chime([392, 330]); }
    if (event === 'fuel-empty') say('Tank dry — glide for the strip');
    if (['landed', 'rough-landing', 'ditched', 'crashed'].includes(event)) endSortie(event);
  }
  audio.update(flight);
}

function frame(now) {
  const time = now / 1000;
  const dt = Math.min(0.05, (now - (frame.last || now)) / 1000 || 0.016);
  frame.last = now;
  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) toast.classList.remove('show');
  }
  update(dt, time);
  const view = { f: flight, rings, nextIndex: nextRingIndex(), mission, camera, time };
  drawScene(ctx, view);
  drawHud(ctx, view);
  if (paused) {
    ctx.fillStyle = 'rgba(16,14,30,0.45)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = 'bold 44px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe2ae';
    ctx.fillText('Paused — P to resume', canvas.width / 2, canvas.height / 2);
  }
  requestAnimationFrame(frame);
}

// Deterministic poses for the maker's screenshots: the real game, held still
// at four moments of a sortie so each shot shows a different part of it.
function poseForShot(n) {
  brief.classList.add('hidden');
  playing = false;
  if (n === 1) {           // chase view, first gold ring ahead over the paddy
    reset(0);
    Object.assign(flight, { x: -60, y: 128, z: 300, heading: 0.12, pitch: 0.03, roll: -0.14, speed: 47, throttle: 0.68, fuel: 88, time: 38, score: 0 });
    camera = 'chase';
  } else if (n === 2) {    // cockpit, on final for Runway 09
    reset(0);
    rings.forEach((r) => { r.done = true; });
    flight.ringsDone = rings.length;
    Object.assign(flight, { x: -1150, y: 96, z: -6, heading: Math.PI / 2, pitch: -0.045, roll: 0.03, speed: 38, throttle: 0.34, fuel: 41, time: 164, score: 1180 });
    camera = 'cockpit';
  } else if (n === 3) {    // storm return, banked hard in the rain
    reset(2);
    rings[0].done = true; rings[1].done = true;
    flight.ringsDone = 2;
    Object.assign(flight, { x: -1380, y: 315, z: 1080, heading: 3.44, pitch: 0.05, roll: 0.55, speed: 55, throttle: 0.84, fuel: 52, damage: 14, time: 96, score: 430 });
    camera = 'chase';
  } else {                 // low over the river, parcel still slung, target ahead
    reset(1);
    rings[0].done = true;
    flight.ringsDone = 1;
    Object.assign(flight, { x: 470, y: 104, z: 260, heading: 0.49, pitch: 0.01, roll: 0.18, speed: 44, throttle: 0.6, fuel: 74, time: 71, score: 260 });
    camera = 'chase';
  }
  const view = { f: flight, rings, nextIndex: nextRingIndex(), mission, camera, time: 12.5 };
  drawScene(ctx, view);
  drawHud(ctx, view);
}

document.querySelectorAll('#missionButtons button').forEach((button) => {
  button.addEventListener('click', () => reset(Number(button.dataset.mission)));
});
document.getElementById('flyButton').addEventListener('click', startFlying);

addEventListener('keydown', (event) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
  keys.add(event.code);
  if (event.code === 'Enter' && !playing) startFlying();
  if (event.code === 'KeyR') startFlying();
  if (event.code === 'KeyC') { camera = camera === 'chase' ? 'cockpit' : 'chase'; say(camera === 'cockpit' ? 'Cockpit view' : 'Chase view', 1.4); }
  if (event.code === 'KeyP' && playing) paused = !paused;
  if (event.code === 'KeyM') say(audio.toggleMute() ? 'Sound off' : 'Sound on', 1.4);
  if (['Digit1', 'Digit2', 'Digit3'].includes(event.code) && !playing) reset(Number(event.code.slice(-1)) - 1);
  if (event.code === 'KeyX' && playing && mission.drop) {
    const result = dropParcel(flight, mission.drop);
    if (result) {
      audio.chime(result.points ? [880, 1175, 1568] : [520, 392]);
      say(result.points
        ? `Parcel away — ${Math.round(result.miss)} m from the green · +${result.points}`
        : `Parcel away — ${Math.round(result.miss)} m wide of the green`);
    }
  }
});
addEventListener('keyup', (event) => keys.delete(event.code));
canvas.addEventListener('mousemove', (event) => {
  const rect = canvas.getBoundingClientRect();
  mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
  mouse.active = true;
});
canvas.addEventListener('mouseleave', () => { mouse.active = false; });
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  flight.throttle = Math.max(0, Math.min(1, flight.throttle - Math.sign(event.deltaY) * 0.06));
}, { passive: false });

reset(0);
if (shot) poseForShot(Math.max(1, Math.min(4, Number(shot) || 1)));
else requestAnimationFrame(frame);
