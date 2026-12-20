// Sortie definitions, goal tracking and scoring for Aurora Freight: Polar Night.
// DOM-free: node tests import this together with flight.js.

import { FLIGHT as F } from './config.js';

export const RING_POINTS = 500;
export const PARCEL_POINTS = { bullseye: 400, close: 250, supplied: 120, miss: 0 };
export const PARCEL_RADII = { bullseye: 50, close: 110, supplied: 180 };
export const DROP_ATTEMPT_RANGE = 420;
export const CAMP_FLAG_RADIUS = 180;

export const MISSIONS = [
  {
    id: 'icebreaker',
    name: 'Icebreaker Run',
    tagline: 'Four rings to the frozen lake',
    goal: 'Thread 4 beacon rings in order, then land softly on the Lake Ilu ice runway',
    briefing:
      'Evening mail run to Lake Ilu. Four numbered beacon rings lead north across the snowfield. Thread every ring in order, then settle onto the frozen-lake ice runway. The ice is thin — arrive slow, flat and gentle or it cracks under the skis.',
    parTime: 150,
    timeLimit: 210,
    fuel: 60,
    wind: { to: 285, kt: 6, gust: 0.15, phase: 0.4 },
    ceiling: 0,
    fog: 'light',
    start: { x: 0, z: 520, alt: 760, heading: 0, speed: 100 },
    rings: [
      { x: 0, z: 1000, alt: 700 },
      { x: 250, z: 1550, alt: 650 },
      { x: 560, z: 2150, alt: 600 },
      { x: 360, z: 2500, alt: 520 },
    ],
    drops: [],
    land: 'ice',
    maxScore: 4600,
  },
  {
    id: 'beacon-chain',
    name: 'Beacon Chain',
    tagline: 'Six beacons in the ice fog',
    goal: 'Thread 6 numbered rings in order before the timer runs out — dip under 650 ft for low-level bonuses',
    briefing:
      'The relay chain across the glacier has gone dark in drifting ice fog. Pick up all six numbered beacons in order before the clock runs out. Slip through a ring below 650 ft for a low-level bonus. Keep your speed up — the fog hides the next ring until you are close.',
    parTime: 150,
    timeLimit: 150,
    fuel: 50,
    wind: { to: 270, kt: 8, gust: 0.25, phase: 1.1 },
    ceiling: 650,
    bonusLowAlt: 150,
    fog: 'dense',
    start: { x: 0, z: 520, alt: 820, heading: 0, speed: 100 },
    rings: [
      { x: 120, z: 950, alt: 620 },
      { x: -180, z: 1400, alt: 560 },
      { x: -420, z: 1900, alt: 620 },
      { x: 60, z: 2350, alt: 560 },
      { x: 480, z: 2750, alt: 600 },
      { x: 250, z: 3300, alt: 560 },
    ],
    drops: [],
    land: null,
    maxScore: 5600,
  },
  {
    id: 'iceberg-slalom',
    name: 'Iceberg Slalom',
    tagline: 'Weave the fjord, drop the freight',
    goal: 'Weave 6 gates between the icebergs, and press B over Camp Nansen and Camp Fram to drop parcels',
    briefing:
      'Two field camps need supplies tonight. Weave six gates between the icebergs along the fjord edge at low altitude, and press B near Camp Nansen and Camp Fram to kick the parcels out. The closer the crate lands to the flag, the more it scores. The window is tight — every second counts.',
    parTime: 130,
    timeLimit: 130,
    fuel: 52,
    wind: { to: 300, kt: 7, gust: 0.2, phase: 2.0 },
    ceiling: 0,
    fog: 'light',
    start: { x: 0, z: 520, alt: 620, heading: 0, speed: 97 },
    rings: [
      { x: -250, z: 1000, alt: 500 },
      { x: -620, z: 1500, alt: 480 },
      { x: -950, z: 2050, alt: 500 },
      { x: -600, z: 2500, alt: 480 },
      { x: -250, z: 2900, alt: 500 },
      { x: -550, z: 3400, alt: 480 },
    ],
    drops: ['nansen', 'fram'],
    land: null,
    maxScore: 6200,
  },
  {
    id: 'whiteout-rescue',
    name: 'Whiteout Rescue',
    tagline: 'Gusting crosswind, tight fuel, home strip',
    goal: 'Round 3 checkpoints, then land smoothly on the short Kittiwake gravel strip — mind the gusts and the fuel',
    briefing:
      'A whiteout is closing over Kittiwake and the mail has to come home. Round three checkpoints in the gusting crosswind, then bring her back to the short gravel strip. Fuel is tight — lean the throttle and glide where you can. Land slow and gentle: smoothness is graded.',
    parTime: 150,
    timeLimit: 220,
    fuel: 30,
    wind: { to: 270, kt: 17, gust: 0.45, phase: 0.7 },
    ceiling: 0,
    fog: 'light',
    start: { x: 0, z: 700, alt: 780, heading: 0, speed: 95 },
    rings: [
      { x: 380, z: 1300, alt: 700 },
      { x: -320, z: 1800, alt: 650 },
      { x: 260, z: 2300, alt: 620 },
    ],
    drops: [],
    land: 'gravel',
    maxScore: 4200,
  },
];

/** Mission by index, clamping out-of-range input to the campaign. */
export function getMission(index) {
  return MISSIONS[Math.max(0, Math.min(MISSIONS.length - 1, index))];
}

const RING_PLANE_HALF = 4;

/** Horizontal + vertical distance (metres) from the aircraft to a ring centre. */
export function ringDistance(state, ring) {
  const dx = state.x - ring.x;
  const dz = state.z - ring.z;
  const dy = (state.alt - ring.alt) / 3.28084;
  return Math.sqrt(dx * dx + dz * dz + dy * dy);
}

/** Radial distance (metres) from the aircraft to a ring centre in the ring's vertical plane. */
function ringPlaneRadial(x, alt, ring) {
  const dx = x - ring.x;
  const dy = (alt - ring.alt) / 3.28084;
  return Math.hypot(dx, dy);
}

/** True when the aircraft is inside the scoring aperture of a ring. */
export function isRingPassed(state, ring) {
  return ringDistance(state, ring) <= ring.radius * F.ringPassFactor;
}

/**
 * True when the aircraft crosses the ring plane outside the scoring aperture
 * but within the outer frame band (a clip).
 * If `prev` is provided ({ x, z, alt }), interpolates the plane crossing at z === ring.z;
 * otherwise requires the aircraft to be within RING_PLANE_HALF metres of z === ring.z.
 */
export function isRingClipped(state, ring, prev = null) {
  const dz = state.z - ring.z;
  let radial = null;
  if (prev && prev.z !== state.z) {
    const prevDz = prev.z - ring.z;
    if ((prevDz < 0 && dz >= 0) || (prevDz > 0 && dz <= 0)) {
      const t = prevDz / (prevDz - dz);
      const ix = prev.x + (state.x - prev.x) * t;
      const ialt = prev.alt + (state.alt - prev.alt) * t;
      radial = ringPlaneRadial(ix, ialt, ring);
    }
  }
  if (radial === null) {
    if (Math.abs(dz) > RING_PLANE_HALF) return false;
    radial = ringPlaneRadial(state.x, state.alt, ring);
  }
  return radial > ring.radius * F.ringPassFactor && radial <= ring.radius * F.ringClipFactor;
}

/** Score one supply parcel against a camp flag, by horizontal miss distance. */
export function evaluateParcelDrop(state, site) {
  const dx = state.x - site.x;
  const dz = state.z - site.z;
  const distance = Math.round(Math.sqrt(dx * dx + dz * dz));
  let points = PARCEL_POINTS.miss;
  let label = 'MISSED THE CAMP';
  let supplied = false;
  if (distance <= PARCEL_RADII.bullseye) {
    points = PARCEL_POINTS.bullseye;
    label = 'BULLSEYE! PARCEL ON THE FLAG';
    supplied = true;
  } else if (distance <= PARCEL_RADII.close) {
    points = PARCEL_POINTS.close;
    label = 'CLOSE DROP — PARCEL DELIVERED';
    supplied = true;
  } else if (distance <= PARCEL_RADII.supplied) {
    points = PARCEL_POINTS.supplied;
    label = 'PARCEL SUPPLIED';
    supplied = true;
  }
  return { distance, points, label, supplied };
}

/** Grade letter for a fraction (0..1+) of a sortie's or campaign's maximum score. */
export function gradeFor(ratio) {
  if (ratio >= 0.85) return 'S';
  if (ratio >= 0.7) return 'A';
  if (ratio >= 0.55) return 'B';
  if (ratio >= 0.38) return 'C';
  return 'D';
}

const CAMPAIGN_GRADES = [
  [0.82, 'S'],
  [0.68, 'A'],
  [0.54, 'B'],
  [0.38, 'C'],
];

export function campaignGrade(total, maxTotal) {
  const ratio = maxTotal > 0 ? total / maxTotal : 0;
  for (const [cut, letter] of CAMPAIGN_GRADES) if (ratio >= cut) return letter;
  return 'D';
}

/** Full score breakdown for a completed (or failed) sortie. */
export function computeSortieScore(run) {
  const m = run.mission;
  const ringScore = run.ringsPassed * RING_POINTS + run.lowAltBonus;
  const dropScore = run.dropResults.reduce((sum, d) => sum + d.points, 0);
  const completed = run.finished;
  const timeLeft = Math.max(0, m.parTime - run.elapsed);
  const timeBonus = completed ? Math.round(timeLeft * 10) : 0;
  const fuelRatio = Math.max(0, Math.min(1, run.fuelStart > 0 ? run.fuelLeft / run.fuelStart : 0));
  const fuelBonus = completed ? Math.round(fuelRatio * 500) : 0;
  const landingBonus = completed && run.landed ? Math.round(run.landingQuality * 8) : 0;
  const cargoBonus = completed ? Math.round((Math.max(0, run.cargo) / 100) * 300) : 0;
  const breakdown = [
    { label: m.drops.length > 0 ? 'GATES' : 'BEACON RINGS', value: run.ringsPassed * RING_POINTS, detail: `${run.ringsPassed} / ${m.rings.length}` },
  ];
  if (run.lowAltBonus > 0) breakdown.push({ label: 'LOW-LEVEL BONUS', value: run.lowAltBonus, detail: `under ${m.ceiling} ft` });
  if (m.drops.length > 0) {
    breakdown.push({ label: 'SUPPLY PARCELS', value: dropScore, detail: run.dropResults.map((d) => `${d.site}: ${d.distance} m`).join(', ') || 'none dropped' });
  }
  breakdown.push({ label: 'TIME BONUS', value: timeBonus, detail: completed ? `${Math.floor(run.elapsed)} s of ${m.parTime} s par` : 'sortie failed' });
  breakdown.push({ label: 'FUEL REMAINING', value: fuelBonus, detail: `${Math.round(fuelRatio * 100)}% in the tanks` });
  if (m.land) breakdown.push({ label: 'LANDING SMOOTHNESS', value: landingBonus, detail: run.landed ? `${run.landingQuality} / 100` : 'no landing' });
  breakdown.push({ label: 'CARGO INTEGRITY', value: cargoBonus, detail: `${Math.max(0, Math.round(run.cargo))}%` });
  const total = breakdown.reduce((sum, b) => sum + b.value, 0);
  const grade = gradeFor(m.maxScore > 0 ? total / m.maxScore : 0);
  return { breakdown, total, grade, ratio: m.maxScore > 0 ? total / m.maxScore : 0 };
}

export function createRun(missionIndex, sortie, state, world) {
  const mission = getMission(missionIndex);
  return {
    mission,
    missionIndex,
    sortie,
    world,
    ringIndex: 0,
    ringsPassed: 0,
    ringClips: 0,
    clipped: [],
    lastPos: { x: state.x, z: state.z, alt: state.alt },
    lowAltBonus: 0,
    dropsTotal: mission.drops.length,
    dropsSupplied: 0,
    dropsAttempted: 0,
    dropResults: [],
    elapsed: 0,
    finished: false,
    failed: false,
    failReason: null,
    failTitle: '',
    failDetail: '',
    landed: false,
    landingQuality: 0,
    fuelStart: state.fuelStart || mission.fuel,
    fuelLeft: state.fuel,
    cargo: state.cargo,
    hull: state.hull,
    liveScore: 0,
    ringFlash: 0,
    message: '',
    messageTime: 0,
    parcelFx: [],
    result: null,
  };
}

function setMessage(run, text, time = 2.6) {
  run.message = text;
  run.messageTime = time;
}

export function failRun(run, state, reason, title, detail) {
  if (run.finished || run.failed) return;
  run.failed = true;
  run.failReason = reason;
  run.failTitle = title;
  run.failDetail = detail;
  run.fuelLeft = state.fuel;
  run.cargo = state.cargo;
  run.hull = state.hull;
  run.result = computeSortieScore(run);
  run.result.failed = true;
}

function finishRun(run, state) {
  if (run.finished || run.failed) return;
  run.finished = true;
  run.fuelLeft = state.fuel;
  run.cargo = state.cargo;
  run.hull = state.hull;
  run.landingQuality = state.landingQuality;
  run.result = computeSortieScore(run);
}

/** Fail reasons when the flight model reports a crash. */
function crashFail(run, state) {
  const r = state.crashReason;
  if (r === 'icebreak') {
    failRun(run, state, 'icebreak', 'ICE BROKE THROUGH', `Skis cracked Lake Ilu at ${state.touchdownSpeed} kt and ${state.touchdownSink} fpm. Land slower, flatter and gentler.`);
  } else if (r === 'alignment') {
    failRun(run, state, 'alignment', 'CRASHED — BADLY MISALIGNED', 'The strip must be lined up within 20 degrees of the runway heading.');
  } else if (r === 'speed') {
    failRun(run, state, 'speed', 'CRASHED — TOO FAST', `Touched down at ${state.touchdownSpeed} kt. The gear cannot take that speed.`);
  } else if (r === 'slow') {
    failRun(run, state, 'slow', 'CRASHED — TOO SLOW', `Touched down on the strip at ${state.touchdownSpeed} kt (minimum ${F.landMinSpeed} kt). Keep flying speed until touchdown.`);
  } else if (r === 'hull') {
    failRun(run, state, 'hull', 'AIRFRAME DESTROYED', 'Hull integrity reached zero. The aircraft is down.');
  } else if (r === 'iceberg') {
    failRun(run, state, 'iceberg', 'STRUCK AN ICEBERG', 'An iceberg tore the hull open. Keep clear of the blue towers.');
  } else if (state.fuel <= 0 && !state.engineOn) {
    failRun(run, state, 'fuel', 'OUT OF FUEL — DOWN IN THE SNOW', 'The tanks ran dry and the glide ended off-runway.');
  } else if (r === 'ground') {
    failRun(run, state, 'crash', 'CRASHED INTO THE SNOW', 'Ground contact away from a runway. Line up with a strip before you descend.');
  } else {
    failRun(run, state, 'crash', 'CRASHED', 'The aircraft went down.');
  }
}

/**
 * Advance goal tracking for one run. Returns nothing; mutates run from state and events.
 * `dropPressed` is true only on the frame the drop key / button was pressed.
 */
export function updateRun(run, state, dt, dropPressed = false, rng = Math.random) {
  if (run.finished || run.failed) return;
  const m = run.mission;
  run.elapsed += dt;
  run.fuelLeft = state.fuel;
  run.cargo = state.cargo;
  run.hull = state.hull;
  run.ringFlash = Math.max(0, run.ringFlash - dt * 2.4);
  if (run.messageTime > 0) {
    run.messageTime -= dt;
    if (run.messageTime <= 0) run.message = '';
  }
  // falling parcels (visual only, deterministic short fall)
  for (const fx of run.parcelFx) {
    if (!fx.landed) {
      fx.t += dt;
      if (fx.t >= fx.fallTime) {
        fx.landed = true;
        fx.t = fx.fallTime;
      }
    }
  }

  // Crash events from the flight model come first.
  if (state.crashed) {
    crashFail(run, state);
    return;
  }

  for (const ev of state.events) {
    if (ev === 'stall') setMessage(run, 'STALL! NOSE DOWN — ADD THROTTLE', 2.2);
    else if (ev === 'fuelout') setMessage(run, 'ENGINE OUT — GLIDE TO A RUNWAY', 3.2);
    else if (ev === 'hardtouch') setMessage(run, 'HARD LANDING — HULL DAMAGED', 2.4);
    else if (ev === 'hardlanding') setMessage(run, 'FIRM LANDING — HULL DAMAGED', 2.4);
    else if (ev === 'landed') setMessage(run, 'SMOOTH TOUCHDOWN!', 2.4);
    else if (ev === 'touchdown' && state.landed && m.land) {
      const want = m.land === 'ice' ? run.world.iceRunway.index : run.world.homeStrip.index;
      if (state.runway !== want) {
        failRun(run, state, 'wrong-runway', 'WRONG RUNWAY', `You landed on the ${state.runway === run.world.iceRunway.index ? 'ice runway' : 'gravel strip'} — this sortie ends on the ${m.land === 'ice' ? 'Lake Ilu ice runway' : 'Kittiwake gravel strip'}.`);
        return;
      }
    }
  }

  // Ordered ring / gate detection.
  const prevPos = run.lastPos ?? null;
  if (run.ringIndex < run.sortie.rings.length && !state.onGround) {
    const ring = run.sortie.rings[run.ringIndex];
    if (isRingPassed(state, ring)) {
      run.ringsPassed += 1;
      run.ringIndex += 1;
      run.ringFlash = 1;
      let text = `${m.drops.length > 0 ? 'GATE' : 'RING'} ${ring.label} CLEARED  +${RING_POINTS}`;
      if (m.ceiling > 0 && state.alt < m.ceiling) {
        run.lowAltBonus += m.bonusLowAlt;
        text += `   LOW-LEVEL +${m.bonusLowAlt}`;
      }
      setMessage(run, text, 2.4);
    } else if (isRingClipped(state, ring, prevPos) && !run.clipped.includes(run.ringIndex)) {
      run.clipped.push(run.ringIndex);
      run.ringClips += 1;
      const dead = state.hull <= 12;
      state.hull = Math.max(0, state.hull - 12);
      run.hull = state.hull;
      if (dead) {
        state.crashed = true;
        state.crashReason = 'hull';
        onHullZero(run, state);
        return;
      }
      setMessage(run, `RING FRAME CLIP  −12 HULL`, 2.2);
    }
  }
  run.lastPos = { x: state.x, z: state.z, alt: state.alt };

  // Parcel drops over marked camps (sortie 3).
  if (dropPressed && m.drops.length > 0 && !state.onGround) {
    let bestSite = null;
    let bestDist = Infinity;
    for (const site of run.sortie.drops) {
      if (site.supplied) continue;
      const d = Math.hypot(state.x - site.x, state.z - site.z);
      if (d < bestDist) {
        bestDist = d;
        bestSite = site;
      }
    }
    run.dropsAttempted += 1;
    const fx = {
      x: state.x,
      z: state.z,
      altFt: state.alt,
      t: 0,
      fallTime: 2.2,
      landed: false,
      points: 0,
      siteName: bestSite ? bestSite.name : '',
      rng: rng(),
      label: '',
    };
    if (bestSite && bestDist <= DROP_ATTEMPT_RANGE) {
      const res = evaluateParcelDrop(state, bestSite);
      fx.points = res.points;
      fx.label = res.label;
      run.dropResults.push({ site: bestSite.name, distance: res.distance, points: res.points, supplied: res.supplied });
      setMessage(run, `${res.label}  ${res.distance} m  +${res.points}`, 2.8);
      if (res.supplied) {
        bestSite.supplied = true;
        run.dropsSupplied += 1;
      } else {
        state.cargo = Math.max(0, state.cargo - 10);
        run.cargo = state.cargo;
      }
    } else {
      state.cargo = Math.max(0, state.cargo - 10);
      run.cargo = state.cargo;
      fx.label = 'MISSED';
      setMessage(run, 'PARCEL LOST IN THE SNOW  −10 CARGO', 2.4);
    }
    run.parcelFx.push(fx);
  }

  run.liveScore = run.ringsPassed * RING_POINTS + run.lowAltBonus + run.dropResults.reduce((s, d) => s + d.points, 0);

  // Time limit.
  if (m.timeLimit > 0 && run.elapsed > m.timeLimit) {
    failRun(run, state, 'timeout', 'TIME EXPIRED', `The window closed at ${m.timeLimit} s with ${run.ringsPassed} of ${m.rings.length} ${m.drops.length > 0 ? 'gates' : 'rings'} cleared.`);
    return;
  }

  // Completion.
  if (m.land) {
    const want = m.land === 'ice' ? run.world.iceRunway.index : run.world.homeStrip.index;
    if (state.landed && state.runway === want) {
      const remaining = run.sortie.rings.length - run.ringsPassed;
      if (remaining > 0) {
        run.landed = false;
        if (state.events.includes('touchdown') || (state.stopped && run.messageTime <= 0)) {
          const hint = state.engineOn ? 'SHIFT TO TAKE OFF · R TO RETRY' : 'R TO RETRY';
          setMessage(run, `CLEAR ${remaining} MORE ${remaining === 1 ? 'RING' : 'RINGS'} FIRST — ${hint}`, 3.5);
        }
      } else {
        run.landed = true;
        if (state.stopped) finishRun(run, state);
      }
    }
  } else if (run.ringsPassed >= run.sortie.rings.length) {
    if (run.dropsTotal === 0) {
      finishRun(run, state);
    } else if (run.dropsSupplied >= run.dropsTotal) {
      finishRun(run, state);
    } else if (run.dropsAttempted >= run.dropsTotal + 2 || state.z > 4300) {
      // Out of route with parcels still aboard: close the sortie with what was delivered.
      finishRun(run, state);
    }
  }
}

function onHullZero(run, state) {
  crashFail(run, state);
}
