// World layout for Aurora Freight: Polar Night — the shared polar valley (fjord, icebergs,
// snowfield scatter, pine forests, research stations, runways, ice fog) plus the rings,
// gates and drop camps each sortie lays over it. Pure data, deterministic from the seed.

import { createRandom } from './random.js';
import { getMission } from './missions.js';

export const FJORD_HALF = 430;

/** Winding centre line of the dark fjord on the west side of the valley. */
export function fjordCenter(z) {
  return -1620 + 170 * Math.sin(z * 0.0012) + 60 * Math.sin(z * 0.0031 + 0.8);
}

const RUNWAYS = [
  { index: 0, name: 'Lake Ilu Ice Runway', short: 'LAKE ILU', x: 300, z: 3000, heading: 350, length: 560, width: 44, type: 'ice' },
  { index: 1, name: 'Kittiwake Gravel Strip', short: 'KITTIWAKE', x: 0, z: 200, heading: 0, length: 360, width: 22, type: 'gravel' },
];

const STATIONS = [
  { name: 'Station Aurora', x: 560, z: 1150, phase: 0.0, size: 1.15 },
  { name: 'Station Borealis', x: -80, z: 2150, phase: 1.4, size: 1.0 },
  { name: 'Station Polaris', x: 430, z: 4200, phase: 2.3, size: 1.25 },
  { name: 'Station Kittiwake', x: -300, z: 130, phase: 0.7, size: 1.0 },
];

const DROP_SITES = [
  { id: 'nansen', name: 'Camp Nansen', x: -880, z: 1780 },
  { id: 'fram', name: 'Camp Fram', x: -360, z: 3090 },
];

/** Extra icebergs that frame the slalom gates of sortie 3. */
const SLALOM_ICEBERGS = [
  { x: -470, z: 1120, size: 118 },
  { x: -905, z: 1625, size: 150 },
  { x: -1255, z: 2050, size: 140 },
  { x: -850, z: 2645, size: 160 },
  { x: -455, z: 3035, size: 128 },
  { x: -845, z: 3545, size: 150 },
  { x: -1130, z: 1180, size: 112 },
  { x: -1160, z: 2560, size: 136 },
  { x: -150, z: 3480, size: 96 },
];

const RIVER_POINTS = (() => {
  const pts = [];
  for (let z = 380; z <= 5200; z += 140) {
    pts.push({ z, x: 820 + 230 * Math.sin(z * 0.0015 + 0.6) + 70 * Math.sin(z * 0.0041), hw: 26 + 9 * Math.sin(z * 0.0027) });
  }
  return pts;
})();

/** Build the seeded polar valley once per campaign. */
export function buildWorld(seed = 1) {
  const rng = createRandom(seed ^ 0x5eed1);
  const fjord = [];
  for (let z = -1400; z <= 8400; z += 160) {
    const cx = fjordCenter(z);
    fjord.push({ z, cx, xl: cx - FJORD_HALF, xr: cx + FJORD_HALF });
  }

  const icebergs = [];
  for (let i = 0; i < 18; i += 1) {
    const z = 180 + rng.range(0, 5400);
    const cx = fjordCenter(z);
    const x = cx + rng.range(-(FJORD_HALF - 130), FJORD_HALF - 130);
    icebergs.push({ x, z, size: rng.range(80, 175), seed: rng.int(1, 99991), slalom: false });
  }
  for (const ice of SLALOM_ICEBERGS) {
    icebergs.push({ ...ice, seed: rng.int(1, 99991), slalom: true });
  }
  icebergs.sort((a, b) => b.z - a.z);

  // Pine forests: clusters kept clear of runways, stations and camps.
  const keepClear = [];
  for (const r of RUNWAYS) keepClear.push({ x: r.x, z: r.z, r: r.type === 'ice' ? 300 : 190 });
  for (const s of STATIONS) keepClear.push({ x: s.x, z: s.z, r: 130 });
  for (const d of DROP_SITES) keepClear.push({ x: d.x, z: d.z, r: 110 });
  const trees = [];
  const forestCenters = [];
  let guard = 0;
  while (forestCenters.length < 16 && guard < 200) {
    guard += 1;
    const x = rng.range(-1120, 1280);
    const z = rng.range(250, 5600);
    if (Math.abs(x) < 60 && z < 700) continue;
    let ok = true;
    for (const c of keepClear) if (Math.hypot(x - c.x, z - c.z) < c.r + 80) ok = false;
    for (const f of forestCenters) if (Math.hypot(x - f.x, z - f.z) < 300) ok = false;
    if (!ok) continue;
    forestCenters.push({ x, z });
    const count = rng.int(10, 16);
    for (let i = 0; i < count; i += 1) {
      const ang = rng.range(0, Math.PI * 2);
      const rad = Math.sqrt(rng.next()) * 135;
      const tx = x + Math.cos(ang) * rad;
      const tz = z + Math.sin(ang) * rad;
      if (tx < fjordCenter(tz) + FJORD_HALF + 40) continue;
      trees.push({ x: tx, z: tz, size: rng.range(11, 20), seed: rng.int(1, 9999) });
    }
  }
  trees.sort((a, b) => b.z - a.z);

  // Wind-blown snow drifts (soft violet shadow patches).
  const drifts = [];
  for (let i = 0; i < 90; i += 1) {
    const z = rng.range(-300, 6200);
    const x = rng.range(-1250, 1500);
    if (x < fjordCenter(z) + FJORD_HALF) continue;
    drifts.push({ x, z, rx: rng.range(28, 95), rz: rng.range(14, 42), tint: rng.next() });
  }

  // Drifting ice-fog banks.
  const fog = [];
  for (let i = 0; i < 26; i += 1) {
    fog.push({
      x: rng.range(-1000, 1000),
      z: rng.range(700, 3900),
      rx: rng.range(150, 330),
      ry: rng.range(34, 74),
      phase: rng.range(0, Math.PI * 2),
      drift: rng.range(-8, 8),
      alpha: rng.range(0.14, 0.32),
    });
  }

  return {
    seed,
    iceRunway: RUNWAYS[0],
    homeStrip: RUNWAYS[1],
    runways: RUNWAYS,
    stations: STATIONS,
    dropSites: DROP_SITES,
    icebergs,
    trees,
    forestCenters,
    drifts,
    fog,
    fjord,
    river: RIVER_POINTS,
  };
}

/** Lay one sortie's rings, drop camps and landing target over the world. */
export function buildSortie(world, index) {
  const mission = getMission(index);
  const rings = mission.rings.map((r, i) => ({
    index: i,
    label: i + 1,
    x: r.x,
    z: r.z,
    alt: r.alt,
    radius: 56,
  }));
  const drops = mission.drops.map((id) => {
    const site = world.dropSites.find((d) => d.id === id);
    return { ...site, supplied: false };
  });
  let runway = null;
  if (mission.land === 'ice') runway = world.iceRunway;
  else if (mission.land === 'gravel') runway = world.homeStrip;
  return {
    mission,
    missionIndex: index,
    start: mission.start,
    rings,
    drops,
    runway,
    fogMode: mission.fog,
  };
}
