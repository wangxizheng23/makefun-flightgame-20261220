// Staged screenshot scenes for ?shot=cover|rings|landing|debrief. Each scene drives the real
// flight model and renderer with a simple heading/altitude autopilot, then freezes gameplay
// while rendering continues. The same seed always produces the same frame.

import { FLIGHT, STEP } from './config.js';
import { headingDelta, headingTo } from './flight.js';
import { computeSortieScore } from './missions.js';
import { MODE } from './game.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Proportional autopilot steering toward a world point at a target altitude. */
function flyTo(state, target, opts = {}) {
  const desired = headingTo(state.x, state.z, target.x, target.z);
  const err = headingDelta(state.heading, desired);
  const desiredBank = clamp(err * 1.45, -30, 30);
  const bank = clamp((desiredBank - state.bank) / 14, -1, 1);
  const targetAlt = target.alt - (opts.altOffset ?? 20);
  const vsWanted = clamp((targetAlt - state.alt) * 2.6, -1500, 1300);
  const pitchDeg = (Math.asin(clamp(vsWanted / (Math.max(62, state.speed) * 101.27), -0.26, 0.26)) * 180) / Math.PI;
  const pitch = clamp(pitchDeg / FLIGHT.maxPitch + (vsWanted - state.vs) / 2600, -0.8, 0.8);
  const targetSpeed = opts.targetSpeed ?? 98;
  let throttle = 0;
  if (state.speed < targetSpeed - 2.5) throttle = 0.7;
  else if (state.speed > targetSpeed + 4) throttle = -0.7;
  return { bank, pitch, throttle, brake: false };
}

function sim(game, ctl, dt = STEP) {
  game.time += dt;
  game.stepWorld(ctl, false, dt, false);
}

function clearTransient(run) {
  run.message = '';
  run.messageTime = 0;
  run.parcelFx = [];
  run.ringFlash = 0;
}

// ------------------------------------------------------------------ cover
// Title over the live polar valley: the autopilot threads rings 1-3, then banks right while
// ring 4 and the Lake Ilu ice runway sit ahead under the aurora.

function stageCover(game) {
  game.startSortie(0);
  game.mode = MODE.TITLE;
  const run = game.run;
  const s = game.state;
  let phase = 'nav';
  let bankTime = 0;
  for (let t = 0; t < 120 && !run.failed && !run.finished; t += STEP) {
    const ring = game.sortie.rings[Math.min(run.ringIndex, game.sortie.rings.length - 1)];
    if (phase === 'nav' && run.ringIndex >= 3) {
      if (Math.hypot(s.x - ring.x, s.z - ring.z) < 320) {
        phase = 'bank';
        bankTime = 0;
      }
    }
    let ctl;
    if (phase === 'nav') {
      const rwy = game.sortie.runway;
      const target = ring;
      ctl = flyTo(s, target, { altOffset: 20, targetSpeed: 98 });
      // aim slightly toward the runway side once the last ring is close
      if (run.ringIndex >= 3 && rwy && Math.hypot(s.x - ring.x, s.z - ring.z) < 260) {
        ctl = flyTo(s, { x: rwy.x - 36, z: rwy.z - 300, alt: ring.alt }, { altOffset: 20, targetSpeed: 98 });
      }
    } else {
      bankTime += STEP;
      ctl = {
        bank: 0.95,
        pitch: clamp((545 - s.alt) * 0.018 - s.vs / 3000, -0.35, 0.35),
        throttle: s.speed < 96 ? 0.5 : -0.2,
        brake: false,
      };
    }
    sim(game, ctl);
    if (phase === 'bank' && bankTime >= 0.85) break;
  }
  clearTransient(run);
  game.buttons = [];
}

// ------------------------------------------------------------------ rings
// Mid Beacon Chain (sortie 2): the plane has threaded three beacons and banks hard toward
// the huge glowing ring 4 in the ice fog.

function stageRings(game) {
  game.startSortie(1);
  game.mode = MODE.FLYING;
  const run = game.run;
  const s = game.state;
  const rings = game.sortie.rings;
  let phase = 'nav';
  for (let t = 0; t < 150 && !run.failed && !run.finished; t += STEP) {
    if (run.ringIndex >= 3) {
      const ring = rings[3];
      const d = Math.hypot(s.x - ring.x, s.z - ring.z);
      if (d < 300) {
        phase = 'bank';
        break;
      }
    }
    const ring = rings[Math.min(run.ringIndex, rings.length - 1)];
    sim(game, flyTo(s, ring, { altOffset: 22, targetSpeed: 100 }));
  }
  const ring = rings[3];
  if (phase === 'bank') {
    const err = headingDelta(s.heading, headingTo(s.x, s.z, ring.x, ring.z));
    const dir = err >= 0 ? 1 : -1;
    const altTarget = ring.alt - 22;
    for (let t = 0; t < 0.42; t += STEP) {
      if (Math.hypot(s.x - ring.x, s.z - ring.z) < 110) break;
      const ctl = {
        bank: dir * 0.9,
        pitch: clamp((altTarget - s.alt) * 0.02 - s.vs / 2800, -0.3, 0.4),
        throttle: s.speed < 98 ? 0.5 : -0.3,
        brake: false,
      };
      sim(game, ctl);
    }
  }
  if (run.ringIndex < 3) {
    // safety net: make sure the scene still shows mid-sortie progress
    for (let t = 0; t < 60 && run.ringIndex < 3; t += STEP) {
      const r = rings[Math.min(run.ringIndex, rings.length - 1)];
      sim(game, flyTo(s, r, { altOffset: 22, targetSpeed: 100 }));
    }
  }
  clearTransient(run);
  game.buttons = [];
}

// ------------------------------------------------------------------ landing
// Final approach to Lake Ilu's ice runway in sortie 1: skis down, low over the snow, glidepath
// and speed-band guidance live, landing-light cone and shadow showing.

function stageLanding(game) {
  game.startSortie(0);
  game.mode = MODE.FLYING;
  const run = game.run;
  const s = game.state;
  const rwy = game.world.iceRunway;
  const h = (rwy.heading * Math.PI) / 180;
  const dirX = Math.sin(h);
  const dirZ = Math.cos(h);
  const tx = rwy.x - dirX * (rwy.length / 2);
  const tz = rwy.z - dirZ * (rwy.length / 2);
  // 215 m before the threshold, 158 ft up, 79 kt, descending at about 320 fpm
  s.x = tx - dirX * 215;
  s.z = tz - dirZ * 215;
  s.alt = 158;
  s.heading = rwy.heading;
  s.pitch = -2.3;
  s.bank = -2;
  s.speed = 79;
  s.throttle = 24;
  s.vs = -320;
  s.fuel = 33;
  s.fuelStart = 60;
  s.camHeading = rwy.heading;
  s.camRoll = -2;
  s.crashed = false;
  s.landed = false;
  s.onGround = false;
  s.stalled = false;
  s.overspeed = false;
  run.ringIndex = 4;
  run.ringsPassed = 4;
  run.elapsed = 92;
  run.liveScore = 2000;
  run.message = '';
  run.messageTime = 0;
  for (let t = 0; t < 0.5 && !run.failed; t += STEP) {
    const err = headingDelta(s.heading, rwy.heading);
    const desiredBank = clamp(err * 1.5, -14, 14);
    const ctl = {
      bank: clamp((desiredBank - s.bank) / 14, -1, 1),
      pitch: clamp(-0.168 + (-320 - s.vs) / 1500, -0.5, 0.25),
      throttle: s.speed < 78 ? 0.6 : s.speed > 81.5 ? -0.6 : 0,
      brake: false,
    };
    sim(game, ctl);
  }
  clearTransient(run);
  game.buttons = [];
}

// ------------------------------------------------------------------ debrief
// Sortie 1 debrief panel over the snowfield: the plane has rolled out on the Lake Ilu ice
// runway and the real scoring function produced the breakdown and grade.

function stageDebrief(game) {
  game.startSortie(0);
  game.mode = MODE.DEBRIEF;
  const run = game.run;
  const s = game.state;
  const rwy = game.world.iceRunway;
  const h = (rwy.heading * Math.PI) / 180;
  const dirX = Math.sin(h);
  const dirZ = Math.cos(h);
  s.x = rwy.x - dirX * 90;
  s.z = rwy.z - dirZ * 90;
  s.alt = 0;
  s.speed = 0;
  s.vs = 0;
  s.throttle = 0;
  s.pitch = 0;
  s.bank = 0;
  s.heading = rwy.heading;
  s.camHeading = rwy.heading;
  s.camRoll = 0;
  s.onGround = true;
  s.landed = true;
  s.stopped = true;
  s.runway = rwy.index;
  s.runwayHeading = rwy.heading;
  s.landingQuality = 88;
  s.hull = 100;
  s.cargo = 100;
  s.fuel = 31;
  s.fuelStart = 60;
  s.shakeAmp = 0;
  s.shakeX = 0;
  s.shakeY = 0;
  run.ringIndex = 4;
  run.ringsPassed = 4;
  run.elapsed = 102;
  run.fuelLeft = 31;
  run.cargo = 100;
  run.hull = 100;
  run.landed = true;
  run.landingQuality = 88;
  run.liveScore = 2000;
  run.finished = true;
  run.result = computeSortieScore(run);
  game.campaign.results[0] = { name: run.mission.name, score: run.result.total, grade: run.result.grade, total: run.result.total };
  game.refreshCampaign();
  clearTransient(run);
  game.buttons = [];
}

/** Stage one named scene on `game`; unknown names fall back to the cover. */
export function stageShot(name, game) {
  if (name === 'rings') stageRings(game);
  else if (name === 'landing') stageLanding(game);
  else if (name === 'debrief') stageDebrief(game);
  else stageCover(game);
  return game.mode;
}
