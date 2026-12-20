// Boot and the frame loop for Aurora Freight: Polar Night. The canvas is a fixed 1280x720
// logical view scaled by CSS to the window. Normal play advances in fixed 1/60 s steps.
// ?seed=N fixes world scatter, wind phase and aurora drift. ?shot=cover|rings|landing|debrief
// stages that scene through the real engine and then keeps rendering it frozen, setting
// window.__gameReady once the first frame is on screen.

import { BEST_KEY, STEP, VIEW } from './config.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createGame, MODE } from './game.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const MAX_STEPS_PER_FRAME = 5;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
canvas.width = VIEW.width;
canvas.height = VIEW.height;
const ctx = canvas.getContext('2d');

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // storage can be off (private windows): the best score then lasts this visit only
  }
}

const audio = createAudio();
const best = readBest();
const game = createGame({ seed, audio, best, saveBest, statusEl });
window.__game = game;

if (shot) {
  // ---- staged screenshot scene: real engine, frozen after staging, rendered every frame ----
  let ready = false;
  try {
    stageShot(shot, game);
    let painted = 0;
    function paintShot() {
      try {
        game.draw(ctx);
      } catch (err) {
        // keep the loop alive so a single bad frame does not blank the canvas
        console.error(err);
      }
      painted += 1;
      if (painted >= 1 && !ready) {
        ready = true;
        window.__gameReady = true;
        window.__shotReady = true;
      }
      requestAnimationFrame(paintShot);
    }
    requestAnimationFrame(paintShot);
  } catch (err) {
    console.error(err);
    window.__gameReady = false;
    window.__shotReady = false;
  }
} else {
  // ---- normal play ----
  const input = createInput(canvas);
  game.announce('Aurora Freight: Polar Night. Press Enter or click START CAMPAIGN.', statusEl);
  let accumulator = 0;
  let last = performance.now();
  let booted = false;

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.mode === MODE.FLYING) {
      game.setMode(MODE.PAUSED, input);
      game.announce('Paused.', statusEl);
    }
  });

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    accumulator += dt;
    let steps = 0;
    while (accumulator >= STEP && steps < MAX_STEPS_PER_FRAME) {
      game.update(STEP, input);
      accumulator -= STEP;
      steps += 1;
    }
    if (steps === MAX_STEPS_PER_FRAME) accumulator = 0;
    try {
      game.draw(ctx);
    } catch (err) {
      console.error(err);
    }
    if (!booted) {
      booted = true;
      window.__gameReady = true;
      window.__shotReady = true;
    }
  }
  requestAnimationFrame(frame);
}
