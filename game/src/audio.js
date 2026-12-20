// Synthesised sound for Aurora Freight: Polar Night, all Web Audio and zero assets.
// Engine hum follows throttle and airspeed, wind noise follows speed and gusts; one-shot
// effects cover ring chimes, parcel-drop whistles, landing thuds, crashes and UI clicks.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let engineFilter = null;
  let windSrc = null;
  let windGain = null;
  let windFilter = null;
  let muted = false;
  let unlocked = false;
  let failed = false;

  function makeNoiseBuffer() {
    const len = Math.floor(ctx.sampleRate * 1.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i += 1) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 3.2 + white * 0.12;
    }
    return buf;
  }

  function init() {
    if (ctx || failed) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) {
        failed = true;
        return null;
      }
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.55;
      master.connect(ctx.destination);

      engineGain = ctx.createGain();
      engineGain.gain.value = 0.0;
      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 420;
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 62;
      engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'triangle';
      engineOsc2.frequency.value = 124;
      engineOsc.connect(engineFilter);
      engineOsc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);
      engineOsc.start();
      engineOsc2.start();

      windSrc = ctx.createBufferSource();
      windSrc.buffer = makeNoiseBuffer();
      windSrc.loop = true;
      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 520;
      windFilter.Q.value = 0.6;
      windGain = ctx.createGain();
      windGain.gain.value = 0.0;
      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      windSrc.start();
    } catch {
      failed = true;
      ctx = null;
    }
    return ctx;
  }

  function unlock() {
    if (unlocked && ctx) return;
    const c = init();
    if (!c) return;
    unlocked = true;
    try {
      if (c.state === 'suspended') c.resume();
    } catch {
      // resume can fail without a gesture; the next click retries
    }
  }

  function setMuted(value) {
    muted = Boolean(value);
    if (master && ctx) {
      try {
        master.gain.setTargetAtTime(muted ? 0 : 0.55, ctx.currentTime, 0.04);
      } catch {
        // ignore
      }
    }
  }

  function tone(freq, dur, type = 'sine', vol = 0.18, slideTo = null, delay = 0) {
    if (!ctx || muted || failed) return;
    try {
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch {
      // never let sound break gameplay
    }
  }

  function noiseBurst(dur, vol, filterFreq, type = 'lowpass') {
    if (!ctx || muted || failed) return;
    try {
      const t0 = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = makeNoiseBuffer();
      const flt = ctx.createBiquadFilter();
      flt.type = type;
      flt.frequency.value = filterFreq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(flt);
      flt.connect(g);
      g.connect(master);
      src.start(t0);
      src.stop(t0 + dur + 0.05);
    } catch {
      // ignore
    }
  }

  /** Update the continuous engine and wind beds from the flight state. */
  function update(state, flying) {
    if (!ctx || failed) return;
    try {
      const now = ctx.currentTime;
      const thr = state ? state.throttle / 100 : 0;
      const spd = state ? state.speed : 0;
      const on = flying && state && state.engineOn && !state.crashed;
      const engVol = on ? 0.05 + thr * 0.12 : 0;
      engineGain.gain.setTargetAtTime(engVol, now, 0.08);
      engineOsc.frequency.setTargetAtTime(46 + thr * 72 + spd * 0.25, now, 0.09);
      engineOsc2.frequency.setTargetAtTime(92 + thr * 144 + spd * 0.5, now, 0.09);
      engineFilter.frequency.setTargetAtTime(260 + thr * 900 + spd * 4, now, 0.1);
      const windVol = flying && state && !state.onGround ? Math.min(0.22, 0.02 + spd * 0.0016 + Math.abs(state.crosswind) * 0.004) : spd * 0.0004;
      windGain.gain.setTargetAtTime(windVol, now, 0.15);
      windFilter.frequency.setTargetAtTime(360 + spd * 4.5, now, 0.15);
    } catch {
      // ignore
    }
  }

  return {
    unlock,
    setMuted,
    isMuted: () => muted,
    update,
    ring(index = 0) {
      const base = 660 * Math.pow(1.06, index % 6);
      tone(base, 0.16, 'sine', 0.2);
      tone(base * 1.5, 0.22, 'triangle', 0.16, null, 0.09);
      tone(base * 2, 0.28, 'sine', 0.1, null, 0.18);
    },
    drop() {
      tone(920, 0.55, 'sine', 0.14, 240);
      noiseBurst(0.35, 0.05, 1800, 'highpass');
    },
    parcelLand() {
      tone(140, 0.14, 'square', 0.12, 70);
      noiseBurst(0.18, 0.1, 500);
    },
    thud(strength = 1) {
      tone(120, 0.2, 'sine', 0.16 + 0.12 * strength, 45);
      noiseBurst(0.22, 0.12 + 0.14 * strength, 380);
      if (strength > 0.6) tone(70, 0.32, 'sawtooth', 0.1, 36, 0.02);
    },
    crash() {
      noiseBurst(0.9, 0.42, 900);
      tone(220, 0.7, 'sawtooth', 0.24, 42);
      tone(90, 0.9, 'square', 0.16, 30, 0.05);
    },
    stall() {
      tone(520, 0.14, 'square', 0.1, 380);
    },
    ui(up = true) {
      tone(up ? 560 : 360, 0.08, 'triangle', 0.14, up ? 720 : 260);
    },
    confirm() {
      tone(440, 0.1, 'triangle', 0.16);
      tone(660, 0.14, 'triangle', 0.14, null, 0.07);
    },
    fail() {
      tone(300, 0.25, 'sawtooth', 0.16, 180);
      tone(200, 0.4, 'sawtooth', 0.14, 110, 0.16);
    },
    victory() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'triangle', 0.18, null, i * 0.11));
    },
  };
}
