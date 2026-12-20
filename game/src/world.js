// world.js — the Meghna flats: terrain, river, runway, rings and villages.
// Everything is a pure function of position, so the valley is identical on
// every visit and the flight model can ask for ground height anywhere.

export const RUNWAY = { x: 0, z: 0, length: 900, width: 46, headingDeg: 90 };
export const WORLD_RADIUS = 5200;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// A small deterministic hash so trees and houses never move between frames.
export function hash2(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

// The river bends east of the strip; its centre line is a sine in z.
export function riverCentreX(z) {
  return 950 + Math.sin(z * 0.00042) * 420 + Math.sin(z * 0.0013 + 1.7) * 130;
}

function ridgeHeight(x, z) {
  const west = smooth(-1400, -4200, x) * 260;              // char hills to the west
  const north = smooth(2600, 5200, z) * 190;               // far ridge
  const rolling = Math.sin(x * 0.0011 + z * 0.0007) * 26
    + Math.sin(x * 0.0031 - z * 0.0019) * 11
    + Math.sin((x + z) * 0.006) * 3.5;
  return west + north + rolling * (0.35 + smooth(500, 2400, Math.hypot(x, z)));
}

// Ground height in metres. Flat near the runway, carved down at the river.
export function terrainHeight(x, z) {
  let h = 14 + ridgeHeight(x, z);
  const riverDist = Math.abs(x - riverCentreX(z));
  h = h * smooth(90, 460, riverDist) + 1.5 * (1 - smooth(90, 460, riverDist));
  const stripDist = Math.max(Math.abs(z - RUNWAY.z) - RUNWAY.width, Math.abs(x - RUNWAY.x) - RUNWAY.length / 2);
  const flat = 1 - smooth(0, 520, stripDist);
  return h * (1 - flat) + 12 * flat;
}

export function isOverRunway(x, z, margin = 0) {
  return Math.abs(z - RUNWAY.z) <= RUNWAY.width / 2 + margin
    && Math.abs(x - RUNWAY.x) <= RUNWAY.length / 2 + margin;
}

export function isOverWater(x, z) {
  return Math.abs(x - riverCentreX(z)) < 150 && terrainHeight(x, z) < 6;
}

// Colour of a terrain patch: paddy greens, sand chars, hill scrub, river silt.
export function terrainColour(x, z, h) {
  const patch = hash2(Math.floor(x / 240), Math.floor(z / 240));
  if (h < 4) return patch > 0.5 ? '#c9b183' : '#bfa87c';
  if (h > 150) return patch > 0.45 ? '#5d7350' : '#6b8159';
  if (h > 70) return patch > 0.5 ? '#75905a' : '#688550';
  const paddies = ['#7fae56', '#8fba5e', '#74a24e', '#9ac168', '#86b45a'];
  return paddies[Math.floor(patch * paddies.length) % paddies.length];
}

export const VILLAGES = [
  { name: 'Charpara', x: 620, z: 780 },
  { name: 'Nolbunia', x: -780, z: 1250 },
  { name: 'Hatiya Ghat', x: 1250, z: -620 },
  { name: 'Sonaimuri', x: -420, z: -1350 },
  { name: 'Daganbhuiyan', x: 1680, z: 1500 },
];

// Ring courses. Each ring is a hoop the kite must thread; radius shrinks as
// the sortie goes on, which is where throttle discipline starts to matter.
function ringCourse(points) {
  return points.map(([x, y, z], i) => ({ x, y, z, r: Math.max(26, 44 - i * 2), done: false }));
}

export const MISSIONS = [
  {
    id: 'dawn-rings', name: 'Dawn Rings', wind: 2, fuel: 100, par: 150,
    brief: 'Thread the gold rings over the paddy, mind your fuel, then put the little mail kite down on Runway 09 before the mist closes in.',
    objective: 'Thread every ring, then land on Runway 09',
    rings: () => ringCourse([
      [0, 130, 850], [420, 170, 1500], [980, 150, 2050], [1450, 220, 1400],
      [1250, 260, 550], [620, 210, -150], [80, 160, -800], [-380, 140, -1450],
    ]),
    drop: null,
  },
  {
    id: 'river-post', name: 'River Post', wind: 4, fuel: 92, par: 180,
    brief: 'Follow the river gates low over the water, drop the parcel on the Charpara green with X, then bring her home to Runway 09.',
    objective: 'River gates, parcel drop on Charpara, then land',
    rings: () => ringCourse([
      [760, 95, 650], [1020, 85, 1300], [1330, 110, 1950], [1180, 150, 2600],
      [520, 180, 2250], [-120, 200, 1650], [-520, 160, 800],
    ]),
    drop: { x: 620, z: 780, name: 'Charpara green' },
  },
  {
    id: 'storm-return', name: 'Storm Return', wind: 11, fuel: 78, par: 165,
    brief: 'A norwester is shouldering in. Gusts will push the kite sideways; thread the storm rings on a thin tank and land into the wind.',
    objective: 'Beat the gusts, thread the rings, land with fuel to spare',
    rings: () => ringCourse([
      [-520, 190, 900], [-1150, 260, 1600], [-1500, 330, 700], [-1050, 300, -350],
      [-350, 220, -950], [420, 180, -1250], [760, 150, -450],
    ]),
    drop: null,
  },
];

// Trees and houses scattered by hash cells around a point, for the renderer.
export function scatterAround(cx, cz, radius, cell) {
  const items = [];
  const x0 = Math.floor((cx - radius) / cell), x1 = Math.floor((cx + radius) / cell);
  const z0 = Math.floor((cz - radius) / cell), z1 = Math.floor((cz + radius) / cell);
  for (let ix = x0; ix <= x1; ix++) {
    for (let iz = z0; iz <= z1; iz++) {
      const h = hash2(ix, iz);
      if (h < 0.42) continue;
      const x = ix * cell + hash2(ix + 91, iz) * cell;
      const z = iz * cell + hash2(ix, iz + 57) * cell;
      if (isOverRunway(x, z, 90) || isOverWater(x, z)) continue;
      const nearVillage = VILLAGES.some((v) => Math.hypot(v.x - x, v.z - z) < 260);
      items.push({ x, z, kind: nearVillage && h > 0.72 ? 'house' : 'tree', seed: h });
    }
  }
  return items;
}
