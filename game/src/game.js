// State machine for Aurora Freight: Polar Night. Owns the campaign (four sorties), the
// flight state, world, mission run, camera smoothing, sound cues and screen routing:
// title -> briefing -> flying <-> paused -> debrief -> next sortie ... -> victory, with
// crashed / failed ending a sortie until the pilot retries or restarts.

import { CAMERA, FLIGHT, STEP } from './config.js';
import { createFlightState, stepFlight, damageHull, headingDelta, normalizeHeading } from './flight.js';
import { MISSIONS, createRun, updateRun, campaignGrade } from './missions.js';
import { buildWorld, buildSortie } from './world.js';
import { makeCamera, beginWorld, drawTerrain } from './render-terrain.js';
import { drawSky } from './render-sky.js';
import { drawPlane } from './render-plane.js';
import { drawHud } from './hud.js';
import { drawTitle, drawBriefing, drawPause, drawDebrief, drawVictory, drawCrash, buttonAt } from './screens.js';

export const MODE = {
  TITLE: 'title',
  BRIEFING: 'briefing',
  FLYING: 'flying',
  PAUSED: 'paused',
  DEBRIEF: 'debrief',
  VICTORY: 'victory',
  CRASHED: 'crashed',
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function createGame(options) {
  const seed = options.seed ?? 1;
  const audio = options.audio;
  const saveBest = options.saveBest ?? (() => {});
  const world = buildWorld(seed);
  const maxTotal = MISSIONS.reduce((s, m) => s + m.maxScore, 0);

  const game = {
    seed,
    world,
    audio,
    time: 0,
    mode: MODE.TITLE,
    missionIndex: 0,
    sortie: null,
    state: null,
    run: null,
    buttons: [],
    best: options.best ?? 0,
    audioMuted: false,
    campaignComplete: false,
    campaign: { total: 0, maxTotal, grade: 'D', results: [null, null, null, null], newBest: false },
    shake: 0,
    statusLine: '',

    setMode(mode, input) {
      this.mode = mode;
      if (input && input.clearEdges) input.clearEdges();
    },

    announce(text, statusEl) {
      this.statusLine = text;
      if (statusEl) statusEl.textContent = text;
    },

    /** Build the live backdrop for the title screen (a real, gently banked demo flight). */
    setupDemo() {
      const sortie = buildSortie(world, 0);
      const start = sortie.start;
      const state = createFlightState({
        x: start.x,
        z: start.z + 40,
        alt: 760,
        heading: start.heading,
        speed: 98,
        throttle: 68,
        fuel: 60,
        fuelStart: 60,
        camHeading: start.heading,
        camRoll: 0,
        shakeAmp: 0,
        shakeX: 0,
        shakeY: 0,
      });
      this.sortie = sortie;
      this.state = state;
      this.run = createRun(0, sortie, state, world);
      this.run.liveScore = 0;
    },

    refreshCampaign() {
      const results = this.campaign.results;
      const total = results.reduce((s, r) => s + (r ? r.total : 0), 0);
      this.campaign.total = total;
      this.campaign.grade = campaignGrade(total, maxTotal);
      return total;
    },

    startCampaign(input, statusEl) {
      this.campaign.results = [null, null, null, null];
      this.campaign.total = 0;
      this.campaign.grade = 'D';
      this.campaign.newBest = false;
      this.campaignComplete = false;
      this.missionIndex = 0;
      this.startSortie(0);
      this.setMode(MODE.BRIEFING, input);
      this.announce(`Sortie 1 briefing: ${this.run.mission.name}. Press Enter or click TAKE OFF.`, statusEl);
    },

    startSortie(index) {
      const idx = clamp(index, 0, MISSIONS.length - 1);
      this.missionIndex = idx;
      const sortie = buildSortie(world, idx);
      const m = sortie.mission;
      const start = sortie.start;
      const fuel = m.fuel;
      const state = createFlightState({
        x: start.x,
        z: start.z,
        alt: start.alt,
        heading: start.heading,
        speed: start.speed,
        throttle: 72,
        fuel,
        fuelStart: fuel,
        camHeading: start.heading,
        camRoll: 0,
        shakeAmp: 0,
        shakeX: 0,
        shakeY: 0,
      });
      this.sortie = sortie;
      this.state = state;
      this.run = createRun(idx, sortie, state, world);
      this.shake = 0;
    },

    takeoff(input, statusEl) {
      this.setMode(MODE.FLYING, input);
      this.announce(`Flying sortie ${this.missionIndex + 1}: ${this.run.mission.name}. ${this.run.mission.goal}.`, statusEl);
    },

    retrySortie(input, statusEl) {
      this.startSortie(this.missionIndex);
      this.setMode(MODE.FLYING, input);
      this.announce(`Retrying sortie ${this.missionIndex + 1}: ${this.run.mission.name}.`, statusEl);
    },

    completeSortie() {
      const res = this.run.result;
      this.campaign.results[this.missionIndex] = { name: this.run.mission.name, score: res.total, grade: res.grade, total: res.total };
      const total = this.refreshCampaign();
      const isLast = this.missionIndex === MISSIONS.length - 1;
      this.campaign.newBest = false;
      this.campaignComplete = isLast;
      if (isLast) {
        if (total > this.best) {
          this.best = total;
          this.campaign.newBest = true;
          saveBest(total);
        }
        audio.victory();
      } else {
        audio.confirm();
      }
      this.mode = MODE.DEBRIEF;
      this.announce(`Sortie complete. Score ${res.total}, grade ${res.grade}. Press Enter for the next sortie.`, options.statusEl);
    },

    failSortie() {
      const run = this.run;
      if (run.failReason === 'timeout' || run.failReason === 'wrong-runway') audio.fail();
      if (!this._crashedSounded) audio.crash();
      this.shake = 10;
      this.mode = MODE.CRASHED;
      this.announce(`${run.failTitle}. Score not counted. Press Enter to retry sortie ${this.missionIndex + 1}, or R to restart the campaign.`, options.statusEl);
    },

    nextSortie(input, statusEl) {
      if (this.missionIndex < MISSIONS.length - 1) {
        this.startSortie(this.missionIndex + 1);
        this.setMode(MODE.BRIEFING, input);
        this.announce(`Sortie ${this.missionIndex + 1} briefing: ${this.run.mission.name}. Press Enter or click TAKE OFF.`, statusEl);
      } else {
        this.setMode(MODE.VICTORY, input);
        audio.confirm();
        this.announce(`Campaign complete! Total score ${this.campaign.total}, grade ${this.campaign.grade}. Press Enter to fly again.`, statusEl);
      }
    },

    handleButton(id, input, statusEl) {
      audio.unlock();
      switch (id) {
        case 'start':
        case 'fly-again':
        case 'restart-campaign':
          audio.confirm();
          this.startCampaign(input, statusEl);
          break;
        case 'takeoff':
          audio.confirm();
          this.takeoff(input, statusEl);
          break;
        case 'resume':
          audio.ui(true);
          this.setMode(MODE.FLYING, input);
          break;
        case 'restart-sortie':
        case 'retry-sortie':
          audio.ui(true);
          this.retrySortie(input, statusEl);
          break;
        case 'next-sortie':
          audio.confirm();
          this.nextSortie(input, statusEl);
          break;
        case 'victory':
          audio.confirm();
          this.setMode(MODE.VICTORY, input);
          break;
        default:
          break;
      }
    },

    handleClick(x, y, input, statusEl) {
      const hit = buttonAt(this.buttons, x, y);
      if (hit) this.handleButton(hit.id, input, statusEl);
    },

    /** Process keyboard / mouse edges, then advance the simulation. */
    update(dt, input) {
      this.time += dt;
      const statusEl = options.statusEl;
      if (input.pressed('mute')) {
        this.audioMuted = !this.audioMuted;
        audio.setMuted(this.audioMuted);
        audio.unlock();
      }
      // buttons first (a click also adds a confirm edge, which we swallow here)
      const click = input.takeClick();
      if (click) {
        input.pressed('confirm');
        if (this.mode !== MODE.FLYING) this.handleClick(click.x, click.y, input, statusEl);
      }
      switch (this.mode) {
        case MODE.TITLE:
          if (input.pressed('confirm')) {
            audio.unlock();
            audio.confirm();
            this.startCampaign(input, statusEl);
          }
          break;
        case MODE.BRIEFING:
          if (input.pressed('confirm')) {
            audio.unlock();
            audio.confirm();
            this.takeoff(input, statusEl);
          }
          break;
        case MODE.PAUSED:
          if (input.pressed('confirm') || input.pressed('pause')) {
            audio.ui(true);
            this.setMode(MODE.FLYING, input);
          } else if (input.pressed('restart')) {
            this.retrySortie(input, statusEl);
          }
          break;
        case MODE.DEBRIEF:
          if (input.pressed('confirm')) {
            audio.confirm();
            this.nextSortie(input, statusEl);
          }
          break;
        case MODE.VICTORY:
          if (input.pressed('confirm') || input.pressed('restart')) {
            audio.confirm();
            this.startCampaign(input, statusEl);
          }
          break;
        case MODE.CRASHED:
          if (input.pressed('confirm')) {
            audio.ui(true);
            this.retrySortie(input, statusEl);
          } else if (input.pressed('restart')) {
            audio.ui(true);
            this.startCampaign(input, statusEl);
          }
          break;
        case MODE.FLYING:
          if (input.pressed('pause')) {
            audio.ui(false);
            this.setMode(MODE.PAUSED, input);
            this.announce('Paused. Press P or Enter to resume, R to retry the sortie.', statusEl);
            break;
          }
          if (input.pressed('restart')) {
            this.retrySortie(input, statusEl);
            break;
          }
          if (this.state && !this.state.crashed) {
            const controls = input.controls();
            const drop = input.pressed('drop');
            input.pressed('confirm');
            this.advance(dt, controls, drop);
          }
          break;
        default:
          break;
      }
      if (this.mode !== MODE.FLYING) this.advanceIdle(dt);
      audio.update(this.state, this.mode === MODE.FLYING || this.mode === MODE.PAUSED || this.mode === MODE.TITLE);
    },

    /** Advance non-flying modes: demo flight on the title, frozen world everywhere else. */
    advanceIdle(dt) {
      if (this.mode === MODE.TITLE) {
        const s = this.state;
        const ctl = {
          bank: 0.24 * Math.sin(this.time * 0.42),
          pitch: clamp((650 - s.alt) * 0.012 - s.vs / 2600, -0.6, 0.6),
          throttle: 0,
          brake: false,
        };
        this.stepWorld(ctl, false, dt, true);
        if (s.z > 3400 || s.z < -400 || Math.abs(s.x) > 1600 || s.crashed) {
          this.setupDemo();
        }
      } else if (this.state) {
        // frozen frame: zero shake so panels sit over a calm scene
        this.state.shakeX = 0;
        this.state.shakeY = 0;
        this.state.camHeading = this.state.heading;
        this.state.camRoll = this.state.bank;
      }
    },

    /** Simulate one flying frame with the given controls. */
    advance(dt, controls, dropPressed = false) {
      const prevCrashed = this.state.crashed;
      const prevRings = this.run.ringsPassed;
      const prevDropResults = this.run.dropResults.length;
      const prevFxLanded = this.run.parcelFx.filter((f) => f.landed).length;
      this.stepWorld(controls, dropPressed, dt, false);
      const s = this.state;
      const r = this.run;
      // sounds and feedback from state events
      if (s.events.includes('stall')) audio.stall();
      if (s.events.includes('touchdown')) {
        const strength = clamp((100 - s.landingQuality) / 100, 0.1, 1);
        audio.thud(strength);
        this.shake = Math.max(this.shake, 3 + strength * 7);
      }
      if (s.events.includes('hardtouch') || s.events.includes('hardlanding')) {
        this.shake = Math.max(this.shake, 9);
      }
      if (r.ringsPassed > prevRings) audio.ring(r.ringsPassed);
      if (r.dropResults.length > prevDropResults) audio.drop();
      const nowLanded = r.parcelFx.filter((f) => f.landed).length;
      if (nowLanded > prevFxLanded) audio.parcelLand();
      if (r.ringClips > (this._prevClips ?? 0)) {
        this.shake = Math.max(this.shake, 7);
      }
      this._prevClips = r.ringClips;
      if ((s.crashed && !prevCrashed) || s.events.includes('crash')) this._crashedSounded = true;
      else if (!s.crashed) this._crashedSounded = false;
      if (r.finished) this.completeSortie();
      else if (r.failed) this.failSortie();
    },

    /** Shared flight step used by gameplay, the title demo and the staged shot scenes. */
    stepWorld(controls, dropPressed, dt, demo) {
      const s = this.state;
      const r = this.run;
      const m = r.mission;
      const env = {
        runways: world.runways,
        windTo: m.wind.to,
        windKt: m.wind.kt,
        gustAmp: m.wind.gust,
        gustPhase: m.wind.phase,
        allowTakeoff: !demo && Boolean(m.land) && r.ringsPassed < r.sortie.rings.length,
      };
      stepFlight(s, controls, env, dt);
      // iceberg scrape at low altitude (skipped in title demo so backdrop stays intact)
      if (!demo && !s.onGround && !s.crashed && s.alt < FLIGHT.scrapeAlt && s.scrapeCooldown <= 0) {
        for (const ice of world.icebergs) {
          if (Math.hypot(s.x - ice.x, s.z - ice.z) < ice.size * 0.55) {
            s.scrapeCooldown = 1.5;
            damageHull(s, FLIGHT.scrapeDamage, 'iceberg');
            r.message = 'ICEBERG SCRAPE  −24 HULL';
            r.messageTime = 2.2;
            this.shake = Math.max(this.shake, 8);
            if (s.crashed) {
              s.events.push('crash');
              r.fuelLeft = s.fuel;
            }
            break;
          }
        }
      }
      if (!demo) {
        updateRun(r, s, dt, dropPressed, () => 0.5);
        r.fuelLeft = s.fuel;
      } else {
        s.fuel = s.fuelStart;
        s.engineOn = true;
        s.lowFuel = false;
        s.hull = 100;
        s.crashed = false;
        s.crashReason = null;
        r.elapsed = 0;
        r.liveScore = 0;
      }
      // camera smoothing: heading lags gently, roll tilts only partially
      const dh = headingDelta(s.camHeading, s.heading);
      s.camHeading = normalizeHeading(s.camHeading + dh * Math.min(1, dt * CAMERA.lag));
      s.camRoll += (s.bank - s.camRoll) * Math.min(1, dt * CAMERA.lag);
      // shake decays; stall, gusts and fast rollouts keep a little rumble alive
      this.shake *= Math.exp(-dt * 4.2);
      const baseShake = (s.stalled ? 2.4 : 0) + Math.min(1.2, Math.abs(s.gust) * 0.06) + (s.onGround && s.speed > 30 ? 0.5 : 0);
      s.shakeAmp = Math.min(11, this.shake) + baseShake;
      s.shakeX = Math.sin(this.time * 71) * s.shakeAmp + Math.sin(this.time * 37) * baseShake * 0.5;
      s.shakeY = Math.cos(this.time * 63) * s.shakeAmp * 0.8 + Math.cos(this.time * 41) * baseShake * 0.5;
    },

    /** Render the current frame and register clickable buttons for the active screen. */
    draw(ctx) {
      ctx.save();
      ctx.clearRect(0, 0, 1280, 720);
      const s = this.state;
      const cam = makeCamera(s);
      drawSky(ctx, cam, world);
      beginWorld(ctx, cam);
      drawTerrain(ctx, cam, s, world, this.sortie, this.run, { showRingTag: this.mode !== MODE.TITLE });
      ctx.restore();
      if (this.mode !== MODE.VICTORY && this.mode !== MODE.DEBRIEF) drawPlane(ctx, s, cam, world);

      const showHud = [MODE.TITLE, MODE.BRIEFING, MODE.FLYING, MODE.PAUSED].includes(this.mode);
      if (showHud) drawHud(ctx, s, this.sortie, this.run, world, { titleMode: this.mode === MODE.TITLE, guidance: this.mode === MODE.FLYING });

      this.buttons = [];
      switch (this.mode) {
        case MODE.TITLE:
          drawTitle(ctx, this, this.buttons);
          break;
        case MODE.BRIEFING:
          drawBriefing(ctx, this, this.buttons);
          break;
        case MODE.PAUSED:
          drawPause(ctx, this, this.buttons);
          break;
        case MODE.DEBRIEF:
          drawDebrief(ctx, this, this.buttons);
          break;
        case MODE.VICTORY:
          drawVictory(ctx, this, this.buttons);
          break;
        case MODE.CRASHED:
          drawCrash(ctx, this, this.buttons);
          break;
        default:
          break;
      }
      ctx.restore();
    },
  };

  game.setupDemo();
  return game;
}

export { STEP, MISSIONS };
