// Node smoke tests for Aurora Freight: Polar Night. Imports the DOM-free flight model,
// mission tracking/scoring and world layout, and asserts the core sim behaviours.
// Run: node test/sim.mjs  — prints ALL SIM CHECKS PASSED on success, exits non-zero on failure.

import { createFlightState, stepFlight, headingTo, damageHull } from '../game/src/flight.js';
import { FLIGHT, STEP } from '../game/src/config.js';
import {
  MISSIONS,
  createRun,
  updateRun,
  isRingPassed,
  isRingClipped,
  ringDistance,
  evaluateParcelDrop,
  computeSortieScore,
  gradeFor,
  campaignGrade,
} from '../game/src/missions.js';
import { buildWorld, buildSortie } from '../game/src/world.js';

let passed = 0;
let failed = 0;

function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`ok   ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL ${name}: ${err && err.message ? err.message : err}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'assertion failed');
}

function run(state, controls, env, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) stepFlight(state, controls, env, STEP);
  return state;
}

const CALM = { runways: [], windTo: 0, windKt: 0, gustAmp: 0, gustPhase: 0 };
const ICE = { index: 0, name: 'Ice', x: 0, z: 0, heading: 350, length: 560, width: 44, type: 'ice' };
const GRAVEL = { index: 1, name: 'Gravel', x: 0, z: 0, heading: 0, length: 360, width: 22, type: 'gravel' };

// 1. throttle accelerates
check('throttle accelerates', () => {
  const s = createFlightState({ alt: 1500, speed: 90, throttle: 10 });
  const v0 = s.speed;
  run(s, { throttle: 1 }, CALM, 3);
  assert(s.throttle > 90, `throttle should open, got ${s.throttle}`);
  assert(s.speed > v0 + 8, `expected speed to climb from 90, got ${s.speed}`);
});

// 2. climb bleeds speed
check('climb bleeds speed', () => {
  const climb = createFlightState({ alt: 1200, speed: 120, throttle: 50 });
  const level = createFlightState({ alt: 1200, speed: 120, throttle: 50 });
  run(climb, { pitch: 1 }, CALM, 4);
  run(level, {}, CALM, 4);
  assert(climb.alt > 1200 + 30, `climb should gain altitude, got ${climb.alt}`);
  assert(climb.speed < level.speed - 1, `climb (${climb.speed}) should be slower than level (${level.speed})`);
});

// 3. dive gains speed
check('dive gains speed', () => {
  const dive = createFlightState({ alt: 2000, speed: 95, throttle: 40 });
  const level = createFlightState({ alt: 2000, speed: 95, throttle: 40 });
  run(dive, { pitch: -1 }, CALM, 4);
  run(level, {}, CALM, 4);
  assert(dive.alt < 2000 - 30, `dive should lose altitude, got ${dive.alt}`);
  assert(dive.speed > level.speed + 1, `dive (${dive.speed}) should be faster than level (${level.speed})`);
});

// 4. bank turns heading
check('bank turns heading', () => {
  const right = createFlightState({ alt: 1500, speed: 110, heading: 0 });
  const left = createFlightState({ alt: 1500, speed: 110, heading: 0 });
  run(right, { bank: 1 }, CALM, 2);
  run(left, { bank: -1 }, CALM, 2);
  assert(right.heading > 15 && right.heading < 90, `right bank should turn heading right, got ${right.heading}`);
  assert(left.heading > 270, `left bank should turn heading left, got ${left.heading}`);
  // steeper bank turns tighter
  const shallow = createFlightState({ alt: 1500, speed: 110, heading: 0 });
  run(shallow, { bank: 0.35 }, CALM, 2);
  assert(right.heading > shallow.heading + 5, 'steep bank should out-turn shallow bank');
  // steep bank bleeds speed
  const fast = createFlightState({ alt: 1500, speed: 120, throttle: 0 });
  const steep = createFlightState({ alt: 1500, speed: 120, throttle: 0 });
  run(steep, { bank: 1 }, CALM, 2);
  run(fast, {}, CALM, 2);
  assert(steep.speed < fast.speed, `steep bank should bleed speed: ${steep.speed} vs ${fast.speed}`);
});

// 5. stall drops nose and altitude, recovers with speed
check('stall drops nose and altitude', () => {
  const s = createFlightState({ alt: 1500, speed: 60, throttle: 0, pitch: 8, vs: 300 });
  stepFlight(s, { pitch: 1 }, CALM, STEP);
  assert(s.stalled === true, 'should enter stall below 70 kt');
  assert(s.events.includes('stall'), 'stall event fired');
  const altBefore = s.alt;
  run(s, { pitch: 1, throttle: 0 }, CALM, 2);
  assert(s.pitch < -4, `nose should drop while stalled, pitch ${s.pitch}`);
  assert(s.alt < altBefore - 20, `altitude should fall while stalled, ${s.alt} vs ${altBefore}`);
  // recovery: full throttle + time
  const rec = createFlightState({ alt: 1500, speed: 64, throttle: 0 });
  stepFlight(rec, {}, CALM, STEP);
  assert(rec.stalled, 'stalled at 64 kt');
  run(rec, { pitch: -0.3, throttle: 1 }, CALM, 4);
  assert(!rec.stalled && rec.speed > FLIGHT.recoverSpeed, `should recover: stalled=${rec.stalled} speed=${rec.speed}`);
});

// 6. fuel burn and engine-out glide
check('fuel burn + engine-out glide', () => {
  const s = createFlightState({ alt: 2200, speed: 110, throttle: 100, fuel: 2, fuelStart: 60 });
  let sawFuelOut = false;
  for (let i = 0; i < 8 * 60; i += 1) {
    stepFlight(s, {}, CALM, STEP);
    if (s.events.includes('fuelout')) sawFuelOut = true;
    if (!s.engineOn) break;
  }
  assert(sawFuelOut, 'fuelout event should fire');
  assert(s.fuel === 0 && s.engineOn === false, 'engine should be out at zero fuel');
  const altAtOut = s.alt;
  const spdAtOut = s.speed;
  run(s, { pitch: -0.35 }, CALM, 3);
  assert(s.engineOn === false, 'no magic refuel');
  assert(s.alt < altAtOut - 20, `glide should descend, ${s.alt} vs ${altAtOut}`);
  assert(s.speed > spdAtOut - 25 && s.speed > 90, `glide should keep flying speed, ${s.speed} vs ${spdAtOut}`);
  // engine-out does not accelerate from level flight
  const g = createFlightState({ alt: 3000, speed: 100, throttle: 0, fuel: 0, engineOn: false, fuelStart: 60 });
  run(g, {}, CALM, 3);
  assert(g.speed < 100, 'engine-out level flight should bleed speed');
  assert(!g.crashed, 'high glide is not a crash');
});

// 7. gentle aligned ice touchdown = landed (then rollout to stop)
check('gentle aligned ice touchdown = landed', () => {
  const s = createFlightState({ x: ICE.x, z: ICE.z, alt: 0.02, heading: 350, speed: 80, pitch: -1, vs: -140, throttle: 20 });
  stepFlight(s, {}, { ...CALM, runways: [ICE] }, STEP);
  assert(!s.crashed, `should not crash, reason ${s.crashReason}`);
  assert(s.landed === true, 'should be landed');
  assert(s.events.includes('touchdown'), 'touchdown event');
  assert(s.runway === 0, 'runway index stored');
  assert(s.landingQuality > 70, `soft landing quality should be high, got ${s.landingQuality}`);
  let stopped = false;
  for (let i = 0; i < 20 * 60 && !stopped; i += 1) {
    stepFlight(s, { brake: true }, { ...CALM, runways: [ICE] }, STEP);
    if (s.events.includes('stopped')) stopped = true;
  }
  assert(stopped && s.stopped && s.speed === 0, 'ice rollout should end stopped');
});

// 8. hard / fast ice touchdown = crack-through; gravel hard landing damages hull
check('hard/fast ice touchdown = crack', () => {
  const fast = createFlightState({ x: ICE.x, z: ICE.z, alt: 0.02, heading: 350, speed: 138, pitch: -3, vs: -180 });
  stepFlight(fast, {}, { ...CALM, runways: [ICE] }, STEP);
  assert(fast.crashed && fast.crashReason === 'icebreak', `fast ice landing should crack through, got ${fast.crashReason}`);
  const hard = createFlightState({ x: ICE.x, z: ICE.z, alt: 0.02, heading: 350, speed: 84, pitch: -2, vs: -620 });
  stepFlight(hard, {}, { ...CALM, runways: [ICE] }, STEP);
  assert(hard.crashed && hard.crashReason === 'icebreak', `hard ice landing should crack through, got ${hard.crashReason}`);
  // gravel: gentle is clean, too-hard-but-survivable damages hull, off-runway crashes
  const gravel = createFlightState({ x: GRAVEL.x, z: GRAVEL.z, alt: 0.02, heading: 0, speed: 78, pitch: -1, vs: -150 });
  stepFlight(gravel, {}, { ...CALM, runways: [GRAVEL] }, STEP);
  assert(gravel.landed && !gravel.crashed && gravel.landingQuality > 70, 'gentle gravel touchdown lands');
  const firm = createFlightState({ x: GRAVEL.x, z: GRAVEL.z, alt: 0.02, heading: 6, speed: 104, pitch: -4, vs: -470 });
  stepFlight(firm, {}, { ...CALM, runways: [GRAVEL] }, STEP);
  assert(firm.landed && !firm.crashed && firm.events.includes('hardtouch'), 'firm gravel touchdown lands but is hard');
  assert(firm.hull < 100, `hard landing should damage hull, hull=${firm.hull}`);
  assert(firm.landingQuality < gravel.landingQuality, 'hard landing scores lower quality');
  // slow on-runway gravel touchdown (< 52 kt) reports 'slow', not off-runway 'ground'
  const slow = createFlightState({ x: GRAVEL.x, z: GRAVEL.z, alt: 0.02, heading: 0, speed: 44, pitch: -2, vs: -180 });
  stepFlight(slow, {}, { ...CALM, runways: [GRAVEL] }, STEP);
  assert(slow.crashed && slow.crashReason === 'slow', `slow gravel landing should report 'slow', got ${slow.crashReason}`);
  const off = createFlightState({ x: GRAVEL.x + 600, z: GRAVEL.z, alt: 0.02, heading: 0, speed: 90, pitch: -2, vs: -200 });
  stepFlight(off, {}, { ...CALM, runways: [GRAVEL] }, STEP);
  assert(off.crashed && off.crashReason === 'ground', 'off-runway touchdown crashes');
  const mis = createFlightState({ x: GRAVEL.x, z: GRAVEL.z, alt: 0.02, heading: 40, speed: 85, pitch: -2, vs: -200 });
  stepFlight(mis, {}, { ...CALM, runways: [GRAVEL] }, STEP);
  assert(mis.crashed && mis.crashReason === 'alignment', 'misaligned touchdown crashes');
});

// 9. ring pass and frame clip detection
check('ring pass detection', () => {
  const ring = { x: 100, z: 500, alt: 600, radius: 56, label: 1 };
  const inside = createFlightState({ x: 100, z: 500, alt: 600 });
  const near = createFlightState({ x: 130, z: 500, alt: 600 });
  const frame = createFlightState({ x: 162, z: 500, alt: 600 });
  const outside = createFlightState({ x: 400, z: 500, alt: 600 });
  assert(isRingPassed(inside, ring), 'centre passes');
  assert(isRingPassed(near, ring), '30 m offset still passes (radius 56)');
  assert(!isRingPassed(frame, ring) && isRingClipped(frame, ring), '62 m offset clips the frame');
  assert(!isRingPassed(outside, ring) && !isRingClipped(outside, ring), 'far away misses');
  const high = createFlightState({ x: 100, z: 500, alt: 820 });
  assert(!isRingPassed(high, ring), 'too high misses the ring');
  assert(Math.abs(ringDistance(inside, ring)) < 0.001, 'distance at centre is zero');
  // ordered tracking through the run
  const world = buildWorld(1);
  const sortie = buildSortie(world, 1);
  const s = createFlightState({ alt: 500, fuel: 50, fuelStart: 50, throttle: 40 });
  const r = createRun(1, sortie, s, world);
  // jumping straight to ring 2 does not count before ring 1
  s.x = sortie.rings[1].x;
  s.z = sortie.rings[1].z;
  s.alt = sortie.rings[1].alt;
  updateRun(r, s, STEP);
  assert(r.ringsPassed === 0, 'rings must be taken in order');
  s.x = sortie.rings[0].x;
  s.z = sortie.rings[0].z;
  s.alt = 600; // under the 650 ft ceiling
  updateRun(r, s, STEP);
  assert(r.ringsPassed === 1 && r.lowAltBonus === MISSIONS[1].bonusLowAlt, `ring 1 + low bonus, got ${r.ringsPassed}/${r.lowAltBonus}`);
  assert(r.liveScore === 500 + MISSIONS[1].bonusLowAlt, `live score ${r.liveScore}`);
  // frame clip damages the hull on the next ring
  const s2 = createFlightState({ alt: 560, fuel: 50, fuelStart: 50, throttle: 40 });
  const r2 = createRun(1, sortie, s2, world);
  const ring0 = sortie.rings[0];
  r2.ringIndex = 1;
  r2.ringsPassed = 1;
  s2.x = sortie.rings[1].x + 70;
  s2.z = sortie.rings[1].z;
  s2.alt = sortie.rings[1].alt;
  assert(ring0, 'ring exists');
  updateRun(r2, s2, STEP);
  assert(s2.hull < 100 && r2.ringClips === 1, `frame clip should hurt hull, hull=${s2.hull} clips=${r2.ringClips}`);
  // continuous-approach regression: flying dead-centre through a ring in small steps must not clip
  const targetRing = sortie.rings[0];
  const sa = createFlightState({ x: targetRing.x, z: targetRing.z - 160, alt: targetRing.alt, hull: 100, fuel: 50, fuelStart: 50 });
  const ra = createRun(1, sortie, sa, world);
  for (let z = targetRing.z - 160; z <= targetRing.z + 60 && ra.ringsPassed === 0; z += 2) {
    sa.z = z;
    updateRun(ra, sa, STEP);
  }
  assert(ra.ringsPassed === 1, `dead-centre continuous approach should pass ring, got ${ra.ringsPassed}`);
  assert(ra.ringClips === 0 && sa.hull === 100, `dead-centre continuous approach must not clip, clips=${ra.ringClips} hull=${sa.hull}`);
  // off-centre continuous crossing in the outer frame band must clip when crossing the ring plane
  const sc = createFlightState({ x: targetRing.x + 62, z: targetRing.z - 120, alt: targetRing.alt, hull: 100, fuel: 50, fuelStart: 50 });
  const rc = createRun(1, sortie, sc, world);
  for (let z = targetRing.z - 120; z <= targetRing.z + 60; z += 4) {
    sc.z = z;
    updateRun(rc, sc, STEP);
  }
  assert(rc.ringsPassed === 0, 'off-centre frame crossing should not pass');
  assert(rc.ringClips === 1 && sc.hull === 88, `off-centre frame crossing should clip once (-12 hull), clips=${rc.ringClips} hull=${sc.hull}`);
});

// 10. parcel drop scoring
check('parcel drop scoring', () => {
  const site = { name: 'Camp Nansen', x: 0, z: 0 };
  const at = (d) => evaluateParcelDrop({ x: d, z: 0 }, site);
  assert(at(20).points === 400 && at(20).supplied && at(20).label.includes('BULLSEYE'), 'bullseye 400');
  assert(at(80).points === 250 && at(80).supplied, 'close 250');
  assert(at(150).points === 120 && at(150).supplied, 'supplied 120');
  const miss = at(260);
  assert(miss.points === 0 && !miss.supplied && miss.distance === 260, 'outside 180 m is a miss');
  // run-level drop on Camp Nansen in sortie 3
  const world = buildWorld(1);
  const sortie = buildSortie(world, 2);
  const s = createFlightState({ x: 0, z: 0, alt: 500, fuel: 52, fuelStart: 52, throttle: 40, cargo: 100 });
  const r = createRun(2, sortie, s, world);
  const nansen = sortie.drops[0];
  s.x = nansen.x + 60;
  s.z = nansen.z;
  updateRun(r, s, STEP, true);
  assert(r.dropResults.length === 1 && r.dropResults[0].points === 250, `drop should score 250, got ${JSON.stringify(r.dropResults)}`);
  assert(r.dropsSupplied === 1 && sortie.drops[0].supplied, 'camp marked supplied');
  assert(s.cargo === 100, 'accurate drop keeps cargo');
  // a wild drop costs cargo integrity
  s.x = 0;
  s.z = 2000;
  updateRun(r, s, STEP, true);
  assert(r.dropResults.length === 1, 'a wild drop adds no delivery record');
  assert(s.cargo === 90, `missed drop should cost cargo, cargo=${s.cargo}`);
  // fresh sortie resets supplied flags
  const fresh = buildSortie(world, 2);
  assert(fresh.drops.every((d) => d.supplied === false), 'new sortie clones unsupplied camps');
  assert(sortie.rings.length === 6 && sortie.drops.length === 2, 'sortie 3 has 6 gates and 2 camps');
});

// 11. score and grade math
check('score/grade math', () => {
  const mission = MISSIONS[0];
  const fakeRun = {
    mission,
    missionIndex: 0,
    ringsPassed: 4,
    lowAltBonus: 0,
    dropResults: [],
    elapsed: 100,
    finished: true,
    fuelStart: 60,
    fuelLeft: 30,
    landed: true,
    landingQuality: 80,
    cargo: 100,
  };
  const res = computeSortieScore(fakeRun);
  assert(res.breakdown.length === 5, `expected 5 rows for sortie 1, got ${res.breakdown.length}`);
  const total = 4 * 500 + 500 + 250 + 640 + 300;
  assert(res.total === total, `total expected ${total}, got ${res.total}`);
  assert(res.grade === 'A', `grade expected A (${(total / mission.maxScore).toFixed(2)}), got ${res.grade}`);
  // failed sortie earns no time/fuel/landing/cargo bonus, only what was already banked
  const failedRun = { ...fakeRun, finished: false, ringsPassed: 2, elapsed: 60 };
  const fres = computeSortieScore(failedRun);
  assert(fres.total === 1000, `failed run keeps banked ring points only, got ${fres.total}`);
  assert(gradeFor(0.9) === 'S' && gradeFor(0.75) === 'A' && gradeFor(0.6) === 'B' && gradeFor(0.45) === 'C' && gradeFor(0.2) === 'D', 'grade thresholds');
  const maxTotal = MISSIONS.reduce((s, m) => s + m.maxScore, 0);
  assert(campaignGrade(maxTotal, maxTotal) === 'S', 'perfect campaign is S');
  assert(campaignGrade(maxTotal * 0.72, maxTotal) === 'A', '72% campaign is A');
  assert(campaignGrade(maxTotal * 0.56, maxTotal) === 'B', '56% campaign is B');
  assert(campaignGrade(maxTotal * 0.4, maxTotal) === 'C', '40% campaign is C');
  assert(campaignGrade(0, maxTotal) === 'D', 'zero campaign is D');
  // drops + low-alt bonus rows for sortie 3
  const m3 = MISSIONS[2];
  const run3 = {
    mission: m3,
    missionIndex: 2,
    ringsPassed: 6,
    lowAltBonus: 0,
    dropResults: [{ site: 'Camp Nansen', distance: 30, points: 400, supplied: true }, { site: 'Camp Fram', distance: 95, points: 250, supplied: true }],
    elapsed: 100,
    finished: true,
    fuelStart: 52,
    fuelLeft: 26,
    landed: false,
    landingQuality: 0,
    cargo: 100,
  };
  const res3 = computeSortieScore(run3);
  assert(res3.total === 3000 + 650 + 300 + 250 + 300, `sortie 3 total got ${res3.total}`);
  assert(res3.breakdown.some((b) => b.label === 'SUPPLY PARCELS' && b.value === 650), 'parcel row summed');
  assert(!res3.breakdown.some((b) => b.label === 'LANDING SMOOTHNESS'), 'no landing row for a no-landing sortie');
});

// 12. mission flow: rings then ice landing completes sortie 1; timeout fails sortie 2
check('mission flow complete + timeout', () => {
  const world = buildWorld(1);
  const sortie = buildSortie(world, 0);
  const s = createFlightState({ alt: 700, fuel: 60, fuelStart: 60, throttle: 60, speed: 95, cargo: 100, hull: 100 });
  const r = createRun(0, sortie, s, world);
  for (const ring of sortie.rings) {
    s.x = ring.x;
    s.z = ring.z;
    s.alt = ring.alt;
    updateRun(r, s, STEP);
  }
  assert(r.ringsPassed === 4 && r.ringIndex === 4, `all four rings cleared, got ${r.ringsPassed}`);
  assert(!r.finished, 'not finished before landing');
  // touchdown on the ice runway, then rollout
  s.x = world.iceRunway.x;
  s.z = world.iceRunway.z;
  s.alt = 0.02;
  s.heading = world.iceRunway.heading;
  s.speed = 80;
  s.pitch = -1;
  s.vs = -150;
  s.fuel = 34;
  const env = { runways: world.runways, windTo: 0, windKt: 0, gustAmp: 0, gustPhase: 0 };
  for (let i = 0; i < 20 * 60 && !r.finished && !r.failed; i += 1) {
    stepFlight(s, { brake: true }, env, STEP);
    updateRun(r, s, STEP);
  }
  assert(r.finished && !r.failed, `sortie should finish after rollout, failed=${r.failed} reason=${r.failReason}`);
  assert(r.result && r.result.total > 2500 && r.result.grade, `plausible result ${r.result && r.result.total}`);
  // timeout on sortie 2
  const sortie2 = buildSortie(world, 1);
  const s2 = createFlightState({ alt: 800, fuel: 50, fuelStart: 50 });
  const r2 = createRun(1, sortie2, s2, world);
  r2.elapsed = MISSIONS[1].timeLimit + 0.1;
  updateRun(r2, s2, STEP);
  assert(r2.failed && r2.failReason === 'timeout', `timer should fail run, got ${r2.failReason}`);
  // wrong runway fails
  const sortie3 = buildSortie(world, 0);
  const s3 = createFlightState({ alt: 500, fuel: 60, fuelStart: 60 });
  const r3 = createRun(0, sortie3, s3, world);
  s3.landed = true;
  s3.runway = 1;
  s3.stopped = true;
  s3.events = ['touchdown'];
  updateRun(r3, s3, STEP);
  assert(r3.failed && r3.failReason === 'wrong-runway', `wrong runway fails, got ${r3.failReason}`);
  // early landing on target runway with 0 rings must NOT complete; throttle up lifts off again
  const sortieEarly = buildSortie(world, 0);
  const se = createFlightState({
    x: world.iceRunway.x,
    z: world.iceRunway.z,
    alt: 0.02,
    heading: world.iceRunway.heading,
    speed: 78,
    pitch: -1,
    vs: -140,
    throttle: 15,
    fuel: 60,
    fuelStart: 60,
  });
  const re = createRun(0, sortieEarly, se, world);
  const earlyEnv = { runways: world.runways, windTo: 0, windKt: 0, gustAmp: 0, gustPhase: 0, allowTakeoff: true };
  for (let i = 0; i < 15 * 60 && !se.stopped; i += 1) {
    stepFlight(se, { brake: true }, earlyEnv, STEP);
    updateRun(re, se, STEP);
  }
  assert(se.landed && se.stopped, 'early landing rolls out to a stop');
  assert(!re.finished && !re.failed, 'early landing with 0 rings must not finish or fail sortie');
  assert(re.message.includes('MORE') && re.message.includes('SHIFT'), `expected early-landing guidance message, got "${re.message}"`);
  let lifted = false;
  for (let i = 0; i < 15 * 60 && !lifted; i += 1) {
    stepFlight(se, { throttle: 1, pitch: 0.5 }, earlyEnv, STEP);
    updateRun(re, se, STEP);
    if (se.events.includes('takeoff')) lifted = true;
  }
  assert(lifted && !se.onGround && !se.landed && se.alt > 0, 'throttle up after early landing should take off again');
});

// 13. wind + determinism + hull damage helper
check('wind drift + seed determinism', () => {
  const a = buildWorld(1);
  const b = buildWorld(1);
  const c = buildWorld(2);
  assert(a.icebergs.length === b.icebergs.length && a.icebergs[0].x === b.icebergs[0].x && a.trees[0].x === b.trees[0].x, 'same seed gives same world');
  assert(a.icebergs[0].x !== c.icebergs[0].x || a.trees[0].x !== c.trees[0].x, 'different seed changes scatter');
  const calm = createFlightState({ x: 0, z: 0, alt: 1200, speed: 100, heading: 0 });
  const windy = createFlightState({ x: 0, z: 0, alt: 1200, speed: 100, heading: 0 });
  const env = { runways: [], windTo: 270, windKt: 20, gustAmp: 0.4, gustPhase: 0.5 };
  run(calm, {}, CALM, 0.5);
  run(windy, {}, env, 0.5);
  assert(Math.abs(windy.x) > 1 && Math.abs(calm.x) < 0.01, `crosswind should drift plane, x=${windy.x}`);
  assert(Math.abs(windy.crosswind) > 10 && windy.windSpeed > 5, `crosswind reading ${windy.crosswind}`);
  const dmg = createFlightState({ hull: 20 });
  const dead = damageHull(dmg, 24, 'iceberg');
  assert(dead && dmg.crashed && dmg.crashReason === 'iceberg' && dmg.hull === 0, 'hull damage to zero crashes');
  // heading helper sanity
  assert(Math.abs(headingTo(0, 0, 100, 0) - 90) < 0.001, 'headingTo right = east = 90');
});

if (failed > 0) {
  console.error(`\n${failed} check(s) failed, ${passed} passed`);
  process.exit(1);
}
console.log(`\n${passed} checks passed`);
console.log('ALL SIM CHECKS PASSED');
