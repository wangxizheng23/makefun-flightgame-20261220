// DOM-free flight model for Aurora Freight. stepFlight(state, controls, env, dt) advances one
// tick; nothing here touches the DOM, so node tests can import it directly.
//
// Units: x/z metres on the flat polar plain (+Z is north, heading 0), altitude feet,
// airspeed knots, vertical speed ft/min, fuel litres, hull/cargo 0..100.

import { FLIGHT as F } from './config.js';

const KT_TO_MPS = 0.514444;
const FT_PER_M = 3.280840;
const FPM_PER_MPS = 60 * FT_PER_M;

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function normalizeHeading(deg) {
  return ((deg % 360) + 360) % 360;
}

/** Bearing (deg, 0 = north = +Z, clockwise) from one world point to another. */
export function bearingDeg(dx, dz) {
  return normalizeHeading((Math.atan2(dx, dz) * 180) / Math.PI);
}

/** Shortest signed turn from heading `from` to heading `to`, in degrees (-180..180). */
export function headingDelta(from, to) {
  return ((to - from + 540) % 360) - 180;
}

export function headingTo(fromX, fromZ, toX, toZ) {
  return bearingDeg(toX - fromX, toZ - fromZ);
}

export function createFlightState(overrides = {}) {
  return {
    x: 0,
    z: 0,
    alt: 750,
    heading: 0,
    pitch: 0,
    bank: 0,
    throttle: 70,
    speed: 100,
    vs: 0,
    fuel: 60,
    fuelStart: 60,
    hull: 100,
    cargo: 100,
    engineOn: true,
    onGround: false,
    landed: false,
    stopped: false,
    takingOff: false,
    crashed: false,
    crashReason: null,
    stalled: false,
    overspeed: false,
    lowFuel: false,
    landingQuality: 0,
    touchdownSink: 0,
    touchdownSpeed: 0,
    touchdownAlign: 0,
    runway: null,
    runwayHeading: 0,
    gust: 0,
    crosswind: 0,
    windSpeed: 0,
    time: 0,
    scrapeCooldown: 0,
    events: [],
    ...overrides,
  };
}

function pushEvent(state, name) {
  if (!state.events.includes(name)) state.events.push(name);
}

/** Wind vector in m/s blowing toward the given bearing; gusts raise and lower its strength. */
export function windVelocity(env, time) {
  const to = ((env.windTo ?? 0) * Math.PI) / 180;
  const amp = env.gustAmp ?? 0;
  const phase = env.gustPhase ?? 0;
  const gustFactor = 1 + amp * (0.65 * Math.sin(time * 1.15 + phase) + 0.35 * Math.sin(time * 2.9 + phase * 1.7));
  const kt = Math.max(0, (env.windKt ?? 0) * gustFactor);
  const mps = kt * KT_TO_MPS;
  return { wx: Math.sin(to) * mps, wz: Math.cos(to) * mps, kt, gustKt: Math.max(0, kt - (env.windKt ?? 0)) };
}

function moveToward(value, target, maxDelta) {
  if (value < target) return Math.min(target, value + maxDelta);
  if (value > target) return Math.max(target, value - maxDelta);
  return value;
}

/** Local runway coordinates: along the runway axis (m), across it (m), and axis alignment. */
export function runwayLocal(state, runway) {
  const h = (runway.heading * Math.PI) / 180;
  const dirX = Math.sin(h);
  const dirZ = Math.cos(h);
  const dx = state.x - runway.x;
  const dz = state.z - runway.z;
  const along = dx * dirX + dz * dirZ;
  const across = dx * dirZ - dz * dirX;
  const axisDiff = Math.abs(headingDelta(state.heading, runway.heading));
  const diff = Math.min(axisDiff, 180 - axisDiff);
  return { along, across, diff };
}

function crash(state, reason) {
  state.crashed = true;
  state.crashReason = reason;
  state.onGround = true;
  state.stopped = false;
  state.speed = 0;
  state.vs = 0;
  state.alt = 0;
  state.engineOn = false;
  pushEvent(state, 'crash');
}

function finishLanding(state, runway, soft, quality) {
  state.landed = true;
  state.onGround = true;
  state.alt = 0;
  state.vs = 0;
  state.bank = 0;
  state.pitch = 0;
  state.runway = runway.index;
  const axisDiff = headingDelta(runway.heading, state.heading);
  state.runwayHeading = Math.abs(axisDiff) <= 90 ? normalizeHeading(runway.heading) : normalizeHeading(runway.heading + 180);
  state.landingQuality = Math.round(clamp(quality, 0, 100));
  pushEvent(state, 'touchdown');
  pushEvent(state, soft ? 'landed' : 'hardlanding');
}

/** Decide what happens when the wheels touch: landing band, runway type, damage and fail. */
export function evaluateTouchdown(state, runways) {
  const sink = Math.max(0, -state.vs);
  const speed = state.speed;
  let found = null;
  let local = null;
  for (const runway of runways ?? []) {
    const loc = runwayLocal(state, runway);
    if (Math.abs(loc.along) <= runway.length / 2 + 6 && Math.abs(loc.across) <= runway.width / 2 + 5) {
      found = runway;
      local = loc;
      break;
    }
  }
  state.touchdownSink = Math.round(sink);
  state.touchdownSpeed = Math.round(speed);
  state.touchdownAlign = found ? Math.round(local.diff) : 0;
  if (!found) {
    crash(state, 'ground');
    return;
  }
  const { diff, across } = local;
  const centreFrac = Math.min(1, Math.abs(across) / (found.width / 2));
  const ice = found.type === 'ice';
  // Quality of the landing: 100 for a centred, slow-sink, on-speed, aligned touchdown.
  let quality = 100;
  quality -= Math.max(0, sink - 90) * (ice ? 0.13 : 0.1);
  quality -= Math.max(0, speed - 92) * 0.9;
  quality -= Math.max(0, 72 - speed) * 0.8;
  quality -= diff * 1.6;
  quality -= centreFrac * 18;
  if (ice) {
    if (sink > F.iceSoftSink || speed > F.iceSoftSpeed || diff > F.iceSoftAlign) {
      state.touchdownSink = Math.round(sink);
      crash(state, 'icebreak');
      return;
    }
    finishLanding(state, found, true, quality);
    return;
  }
  // Gravel / snow strip: slamming in is a crash; a firm touchdown is a hard landing.
  if (sink > F.gravelHardSink || speed > F.gravelHardSpeed || diff > F.alignMax || speed < F.landMinSpeed) {
    const reason =
      speed > F.gravelHardSpeed
        ? 'speed'
        : diff > F.alignMax
          ? 'alignment'
          : speed < F.landMinSpeed
            ? 'slow'
            : 'ground';
    crash(state, reason);
    return;
  }
  const hard = sink > F.gravelSoftSink || speed > F.gravelSoftSpeed || diff > F.gravelSoftAlign || centreFrac > 0.9;
  if (hard) {
    const damage = Math.round(
      clamp(
        8 + Math.max(0, sink - F.gravelSoftSink) * 0.09 + Math.max(0, speed - F.gravelSoftSpeed) * 1.1 + Math.max(0, diff - F.gravelSoftAlign) * 1.5,
        8,
        45,
      ),
    );
    state.hull = Math.max(0, state.hull - damage);
    pushEvent(state, 'hardtouch');
    finishLanding(state, found, false, quality - 10);
    if (state.hull <= 0) crash(state, 'hull');
    return;
  }
  finishLanding(state, found, true, quality);
}

/**
 * Advance the flight model by dt seconds.
 * controls: { bank: -1..1, pitch: -1..1, throttle: -1..1, brake: boolean }
 * env: { runways: [{x,z,heading,length,width,type,index}], windTo, windKt, gustAmp, gustPhase, time }
 */
export function stepFlight(state, controls, env = {}, dt = 1 / 60) {
  state.events = [];
  if (state.crashed) return state;
  state.time += dt;
  const ctl = {
    bank: clamp(controls?.bank ?? 0, -1, 1),
    pitch: clamp(controls?.pitch ?? 0, -1, 1),
    throttle: clamp(controls?.throttle ?? 0, -1, 1),
    brake: Boolean(controls?.brake),
  };
  const runways = env.runways ?? [];
  const wind = windVelocity(env, state.time);
  state.windSpeed = Math.round(wind.kt);

  // ---- rollout after a landing (or takeoff roll if landed early) ----
  if (state.onGround && state.landed) {
    const runway = runways[state.runway] ?? null;
    if (env.allowTakeoff && state.engineOn) {
      if (ctl.throttle > 0) state.takingOff = true;
      else if (ctl.brake || ctl.throttle < 0) state.takingOff = false;
    } else {
      state.takingOff = false;
    }
    if (state.takingOff) {
      state.throttle = clamp(state.throttle + ctl.throttle * F.throttleRate * dt, 0, 100);
      const burn = F.fuelIdle + (F.fuelFull - F.fuelIdle) * (state.throttle / 100);
      state.fuel = Math.max(0, state.fuel - burn * dt);
      if (state.fuel <= 0) {
        state.fuel = 0;
        state.engineOn = false;
        state.takingOff = false;
        pushEvent(state, 'fuelout');
      }
      state.lowFuel = state.engineOn && state.fuel > 0 && state.fuel <= state.fuelStart * 0.2;
      const thrust = state.engineOn ? (state.throttle / 100) * F.thrust * Math.max(0, 1 - state.speed / F.thrustCeiling) : 0;
      const rollDrag = 2.2 + state.speed * 0.04;
      state.speed = clamp(state.speed + (thrust - rollDrag) * dt, 0, F.maxSpeed);
      state.heading = normalizeHeading(state.heading + headingDelta(state.heading, state.runwayHeading) * Math.min(1, dt * 3));
      const mps = state.speed * KT_TO_MPS;
      const h = (state.heading * Math.PI) / 180;
      state.x += Math.sin(h) * mps * dt;
      state.z += Math.cos(h) * mps * dt;
      state.stopped = state.speed <= 0.1;
      state.alt = 0;
      state.vs = 0;
      state.pitch = 0;
      state.bank = 0;
      state.stalled = false;
      state.overspeed = false;
      if (state.speed >= F.recoverSpeed && (ctl.pitch > 0 || state.speed >= 88)) {
        state.onGround = false;
        state.landed = false;
        state.stopped = false;
        state.takingOff = false;
        state.runway = null;
        state.alt = 10;
        state.pitch = 6;
        state.vs = 320;
        pushEvent(state, 'takeoff');
      }
      return state;
    }
    const decel = runway?.type === 'ice' ? F.rolloutDecelIce : F.rolloutDecelGravel;
    const extraBrake = ctl.brake ? 4 : 0;
    state.speed = Math.max(0, state.speed - (decel + extraBrake) * dt);
    state.throttle = Math.max(0, state.throttle - 60 * dt);
    state.heading = normalizeHeading(state.heading + headingDelta(state.heading, state.runwayHeading) * Math.min(1, dt * 3));
    const mps = state.speed * KT_TO_MPS;
    const h = (state.heading * Math.PI) / 180;
    state.x += Math.sin(h) * mps * dt;
    state.z += Math.cos(h) * mps * dt;
    state.alt = 0;
    state.vs = 0;
    state.pitch = 0;
    state.bank = 0;
    state.stalled = false;
    state.overspeed = false;
    if (state.speed <= F.stopSpeed) {
      state.speed = 0;
      state.stopped = true;
      pushEvent(state, 'stopped');
    }
    return state;
  }

  // ---- controls: bank and pitch ease toward the stick ----
  const bankTarget = ctl.bank * F.maxBank;
  const bankRate = ctl.bank !== 0 ? F.bankRate : F.bankReturn;
  state.bank = moveToward(state.bank, bankTarget, bankRate * dt);
  const pitchTarget = ctl.pitch * F.maxPitch;
  const pitchRate = ctl.pitch !== 0 ? F.pitchRate : F.pitchReturn;
  state.pitch = moveToward(state.pitch, pitchTarget, pitchRate * dt);

  // ---- throttle and fuel ----
  state.throttle = clamp(state.throttle + ctl.throttle * F.throttleRate * dt, 0, 100);
  if (state.engineOn) {
    const burn = F.fuelIdle + (F.fuelFull - F.fuelIdle) * (state.throttle / 100);
    state.fuel = Math.max(0, state.fuel - burn * dt);
    if (state.fuel <= 0) {
      state.fuel = 0;
      state.engineOn = false;
      pushEvent(state, 'fuelout');
    }
  }
  state.lowFuel = state.engineOn && state.fuel > 0 && state.fuel <= state.fuelStart * 0.2;

  // ---- stall ----
  if (!state.stalled && state.speed < F.stallSpeed) {
    state.stalled = true;
    pushEvent(state, 'stall');
  } else if (state.stalled && state.speed > F.recoverSpeed) {
    state.stalled = false;
    pushEvent(state, 'stallRecover');
  }
  if (state.stalled) {
    // The nose drops no matter how hard the pilot pulls, losing lift until speed returns.
    const dropRate = Math.max(60, F.pitchRate * 3.2);
    state.pitch = moveToward(state.pitch, F.stallPitch, dropRate * dt);
  }

  // ---- speed: thrust, drag, bank bleed, climb/dive trade ----
  const bankAbs = Math.abs(state.bank);
  const thrust = state.engineOn ? (state.throttle / 100) * F.thrust * Math.max(0, 1 - state.speed / F.thrustCeiling) : 0;
  let drag = F.dragBase + state.speed * F.dragSlope;
  if (ctl.brake) drag += F.brakeDrag;
  if (!state.engineOn) drag += F.engineDrag;
  if (state.stalled) drag += F.stallDrag;
  if (bankAbs > F.bankBleedStart) drag += (bankAbs - F.bankBleedStart) * F.bankBleed;
  const gravity = state.pitch * F.gravityPitch;
  const accel = thrust - drag - gravity;
  state.speed = clamp(state.speed + accel * dt, 24, F.maxSpeed);
  state.overspeed = state.speed > F.overspeed;

  // ---- bank turns the heading; steeper bank turns tighter ----
  const bf = state.bank / F.maxBank;
  const turnRate = bf * 24 + bf * Math.abs(bf) * 18;
  state.heading = normalizeHeading(state.heading + turnRate * dt);

  // ---- move through the world, wind drifting the plane sideways ----
  const h = (state.heading * Math.PI) / 180;
  const fx = Math.sin(h);
  const fz = Math.cos(h);
  const mps = state.speed * KT_TO_MPS;
  state.x += (fx * mps + wind.wx) * dt;
  state.z += (fz * mps + wind.wz) * dt;
  state.gust = wind.gustKt;
  state.crosswind = (wind.wx * fz - wind.wz * fx) / KT_TO_MPS;

  // ---- vertical motion: climb trades speed for altitude, stall sinks ----
  const p = (state.pitch * Math.PI) / 180;
  const stallSink = state.stalled ? 2.6 : 0;
  const fps = mps * Math.sin(p) - stallSink;
  const vsTarget = fps * FPM_PER_MPS;
  state.vs += (vsTarget - state.vs) * Math.min(1, dt * 5);
  state.alt += (fps * FT_PER_M) * dt;

  if (state.scrapeCooldown > 0) state.scrapeCooldown = Math.max(0, state.scrapeCooldown - dt);

  if (state.alt <= 0) {
    state.alt = 0;
    evaluateTouchdown(state, runways);
  }
  return state;
}

/** Apply hull damage from a ring-frame clip or iceberg scrape; returns true when hull hits zero. */
export function damageHull(state, amount, reason = 'hull') {
  if (state.crashed) return true;
  state.hull = Math.max(0, state.hull - amount);
  if (state.hull <= 0) {
    crash(state, reason);
    return true;
  }
  return false;
}
