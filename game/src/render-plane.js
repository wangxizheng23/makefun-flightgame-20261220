// The aircraft of Aurora Freight: Polar Night, drawn from behind and above as a large bush
// plane with skis. Bank and pitch visibly rotate it, ailerons and rudder answer the stick,
// the prop disc spins, nav lights blink, exhaust puffs at high throttle, and a landing-light
// cone plus shadow blob ground it over the snow.

import { COLORS, VIEW } from './config.js';
import { beginWorld, project } from './render-terrain.js';

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function drawLightPool(ctx, state, cam) {
  const altFt = state.alt;
  if (state.crashed || state.onGround || altFt > 420) return;
  const h = (state.heading * Math.PI) / 180;
  const fx = Math.sin(h);
  const fz = Math.cos(h);
  const rx = Math.cos(h);
  const rz = -Math.sin(h);
  const quad = [];
  const far = 34 + altFt * 0.55;
  for (const [ahead, half] of [
    [far * 0.35, 5 + altFt * 0.03],
    [far, 16 + altFt * 0.12],
    [far, -16 - altFt * 0.12],
    [far * 0.35, -5 - altFt * 0.03],
  ]) {
    const wx = state.x + fx * ahead + rx * half;
    const wz = state.z + fz * ahead + rz * half;
    const p = project(cam, wx, 0.5, wz);
    if (!p) return;
    quad.push(p);
  }
  const a = Math.max(0, Math.min(0.5, 0.6 - altFt / 700));
  const g = ctx.createLinearGradient(quad[0].x, quad[0].y, quad[1].x, quad[1].y);
  g.addColorStop(0, `rgba(255,220,140,${a})`);
  g.addColorStop(1, 'rgba(255,200,90,0)');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(quad[0].x, quad[0].y);
  for (let i = 1; i < quad.length; i += 1) ctx.lineTo(quad[i].x, quad[i].y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Draw the aircraft and its lights/shadow. Call after drawTerrain (world transform restored). */
export function drawPlane(ctx, state, cam, world) {
  const time = state.time ?? 0;
  if (state.crashed) return;
  const altFt = state.alt;
  const bankRad = (state.bank * Math.PI) / 180;
  const shake = state.shakeAmp ?? 0;
  const jitterX = Math.sin(time * 53) * shake;
  const jitterY = Math.cos(time * 47) * shake * 0.8;
  const bankLift = Math.abs(state.bank) * 0.45;
  const px = VIEW.width / 2 + jitterX + Math.sin(bankRad) * 10;
  const py = 472 + jitterY + altFt * 0.02 - bankLift - (state.onGround ? 12 : 0);

  // shadow blob on the snow under the plane
  ctx.save();
  const shAlpha = state.onGround ? 0.56 : Math.max(0.16, Math.min(0.46, 0.5 - altFt / 1500));
  const shW = state.onGround ? 150 : 150 + Math.min(120, altFt * 0.12);
  ctx.fillStyle = `rgba(6,10,32,${shAlpha})`;
  ctx.beginPath();
  ctx.ellipse(px + 14, py + 132, shW, shW * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // landing-light cone from the nose down toward the snow
  if (!state.onGround && altFt < 520) {
    const cone = Math.max(0, Math.min(0.26, 0.3 - altFt / 2000));
    const lg = ctx.createLinearGradient(px, py - 60, px, VIEW.height);
    lg.addColorStop(0, `rgba(255,232,170,${cone})`);
    lg.addColorStop(1, 'rgba(255,220,130,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.moveTo(px - 12, py - 50);
    ctx.lineTo(px + 12, py - 50);
    ctx.lineTo(px + 150, VIEW.height + 20);
    ctx.lineTo(px - 150, VIEW.height + 20);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // world-space landing light pool on the snow ahead
  ctx.save();
  beginWorld(ctx, cam);
  drawLightPool(ctx, state, cam);
  ctx.restore();

  // speed streaks whipping past the airframe at high airspeed
  if (!state.onGround && state.speed > 105) {
    const k = Math.min(1, (state.speed - 105) / 55);
    ctx.save();
    ctx.strokeStyle = `rgba(210,236,255,${0.16 * k})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2 + 0.3;
      const ph = (time * (1.6 + k * 2.2) + i * 0.37) % 1;
      const r0 = 210 + (1 - ph) * 120;
      const r1 = r0 + 70 * k;
      ctx.beginPath();
      ctx.moveTo(px + Math.cos(a) * r0 * 1.25, py + Math.sin(a) * r0 * 0.72);
      ctx.lineTo(px + Math.cos(a) * r1 * 1.25, py + Math.sin(a) * r1 * 0.72);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.save();
  ctx.translate(px, py);
  // bank visibly rolls the plane around its longitudinal axis
  ctx.rotate(bankRad * 1.18);
  const pitchSquash = 1 - state.pitch * 0.006;
  ctx.scale(1, pitchSquash);
  const stickBank = state.bank / 36;
  const propOn = state.engineOn !== false;
  const propSpin = propOn ? 0.3 + (state.throttle / 100) * 0.55 : 0;

  // ---- exhaust puffs / damage smoke behind the plane ----
  if (propOn && state.throttle > 45) {
    const n = Math.round((state.throttle - 45) / 12);
    for (let i = 0; i < n; i += 1) {
      const ph = (time * 2.4 + i * 0.33) % 1;
      const ex = 18 + Math.sin(i * 2.1 + time * 3) * 6;
      const ey = 96 + ph * 70;
      ctx.fillStyle = `rgba(170,190,235,${0.22 * (1 - ph)})`;
      ctx.beginPath();
      ctx.arc(ex, ey, 5 + ph * 13, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (state.hull < 35) {
    for (let i = 0; i < 4; i += 1) {
      const ph = (time * 1.3 + i * 0.25) % 1;
      ctx.fillStyle = `rgba(28,24,52,${0.45 * (1 - ph)})`;
      ctx.beginPath();
      ctx.arc(-78 + ph * 40, -10 - ph * 46, 6 + ph * 16, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ---- horizontal stabilizer (tailplane) ----
  ctx.fillStyle = '#22326c';
  ctx.beginPath();
  ctx.moveTo(-16, 66);
  ctx.lineTo(-78, 88);
  ctx.lineTo(-74, 100);
  ctx.lineTo(-12, 92);
  ctx.lineTo(12, 92);
  ctx.lineTo(74, 100);
  ctx.lineTo(78, 88);
  ctx.lineTo(16, 66);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = COLORS.amber;
  ctx.fillRect(-77, 86, 15, 12);
  ctx.fillRect(62, 86, 15, 12);

  // ---- main wing (high wing seen from behind-above) with ailerons ----
  const aileronL = stickBank * -9;
  const aileronR = stickBank * 9;
  for (const side of [-1, 1]) {
    const tipX = side * 176;
    const wing = new Path2D();
    wing.moveTo(side * 24, -34);
    wing.lineTo(tipX, -14);
    wing.quadraticCurveTo(side * 184, -10, side * 182, 2);
    wing.lineTo(side * 176, 22);
    wing.lineTo(side * 26, 26);
    wing.closePath();
    const wg = ctx.createLinearGradient(0, -30, 0, 28);
    wg.addColorStop(0, '#d7e4ff');
    wg.addColorStop(0.28, '#8ea4e6');
    wg.addColorStop(0.55, '#2c3d7e');
    wg.addColorStop(1, '#182556');
    ctx.fillStyle = wg;
    ctx.fill(wing);
    ctx.strokeStyle = 'rgba(6,10,34,0.85)';
    ctx.lineWidth = 2.5;
    ctx.stroke(wing);
    // amber livery band along the wing
    ctx.fillStyle = COLORS.amber;
    ctx.beginPath();
    ctx.moveTo(side * 40, -22);
    ctx.lineTo(side * 172, -7);
    ctx.lineTo(side * 172, -1);
    ctx.lineTo(side * 40, -13);
    ctx.closePath();
    ctx.fill();
    // snow highlight on the leading edge
    ctx.strokeStyle = 'rgba(235,244,255,0.75)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(side * 28, -32);
    ctx.lineTo(side * 170, -13);
    ctx.stroke();
    // aileron at the trailing edge, deflected by bank
    const ay = side < 0 ? aileronL : aileronR;
    ctx.fillStyle = '#16224e';
    ctx.beginPath();
    ctx.moveTo(side * 108, 22 + ay * 0.35);
    ctx.lineTo(side * 174, 20 + ay * 0.5);
    ctx.lineTo(side * 170, 34 + ay * 0.55);
    ctx.lineTo(side * 108, 32 + ay * 0.4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,220,255,0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // flap / rivet hints
    ctx.strokeStyle = 'rgba(140,170,235,0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(side * 66, -12);
    ctx.lineTo(side * 62, 24);
    ctx.moveTo(side * 100, -8);
    ctx.lineTo(side * 98, 24);
    ctx.stroke();
  }
  // wing struts
  ctx.strokeStyle = '#b9cdf5';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-34, 44);
  ctx.lineTo(-108, 12);
  ctx.moveTo(34, 44);
  ctx.lineTo(108, 12);
  ctx.stroke();

  // ---- fuselage with livery stripe ----
  const fg = ctx.createLinearGradient(-24, -80, 26, 100);
  fg.addColorStop(0, '#e7f0ff');
  fg.addColorStop(0.3, '#a9bdf2');
  fg.addColorStop(0.55, '#3c4f93');
  fg.addColorStop(1, '#1b275a');
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.moveTo(0, -86);
  ctx.quadraticCurveTo(24, -78, 28, -42);
  ctx.lineTo(30, 44);
  ctx.lineTo(16, 94);
  ctx.lineTo(-16, 94);
  ctx.lineTo(-30, 44);
  ctx.lineTo(-28, -42);
  ctx.quadraticCurveTo(-24, -78, 0, -86);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(5,9,32,0.9)';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  // amber belly stripe with cyan pinstripe
  ctx.fillStyle = COLORS.amber;
  ctx.beginPath();
  ctx.moveTo(-24, 2);
  ctx.lineTo(24, 2);
  ctx.lineTo(22, 20);
  ctx.lineTo(-22, 20);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffe09a';
  ctx.fillRect(-21, 7, 42, 3);
  ctx.fillStyle = COLORS.cyan;
  ctx.fillRect(-26, -10, 52, 4);

  // canopy bubble with sky glint
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, -46, 19, 26, 0, 0, Math.PI * 2);
  const cg = ctx.createLinearGradient(-16, -68, 18, -24);
  cg.addColorStop(0, '#d7f6ff');
  cg.addColorStop(0.4, '#4c8cd8');
  cg.addColorStop(1, '#16234f');
  ctx.fillStyle = cg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(8,14,40,0.9)';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(-3, -48, 13, Math.PI * 1.05, Math.PI * 1.55);
  ctx.stroke();
  ctx.restore();

  // ---- vertical tail fin and rudder ----
  const rudderSkew = stickBank * 7;
  const fin = new Path2D();
  fin.moveTo(-4, 96);
  fin.lineTo(-10, 36);
  fin.lineTo(0, 8);
  fin.lineTo(10, 36);
  fin.lineTo(4, 96);
  fin.closePath();
  const fing = ctx.createLinearGradient(-10, 10, 10, 96);
  fing.addColorStop(0, '#39509c');
  fing.addColorStop(1, '#1a275a');
  ctx.fillStyle = fing;
  ctx.fill(fin);
  ctx.strokeStyle = 'rgba(5,9,32,0.9)';
  ctx.lineWidth = 2.4;
  ctx.stroke(fin);
  ctx.fillStyle = COLORS.amber;
  ctx.beginPath();
  ctx.moveTo(-5, 86);
  ctx.lineTo(5, 86);
  ctx.lineTo(4, 70);
  ctx.lineTo(-4, 70);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = COLORS.cyan;
  ctx.beginPath();
  ctx.moveTo(-2, 22);
  ctx.lineTo(2, 22);
  ctx.lineTo(2, 12);
  ctx.lineTo(-2, 12);
  ctx.closePath();
  ctx.fill();
  // rudder
  ctx.fillStyle = '#141f4a';
  ctx.beginPath();
  ctx.moveTo(-4 + rudderSkew * 0.3, 96);
  ctx.lineTo(-3 + rudderSkew * 0.5, 72);
  ctx.lineTo(3 + rudderSkew * 0.5, 72);
  ctx.lineTo(4 + rudderSkew * 0.3, 96);
  ctx.closePath();
  ctx.fill();

  // ---- skis and struts ----
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#c6d8fb';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(side * 20, 62);
    ctx.lineTo(side * 48, 88);
    ctx.moveTo(side * 22, 44);
    ctx.lineTo(side * 46, 80);
    ctx.stroke();
    roundRect(ctx, side * 48 - 9, 52, 18, 64, 9);
    const sg = ctx.createLinearGradient(0, 52, 0, 116);
    sg.addColorStop(0, '#d9fbff');
    sg.addColorStop(1, '#4fa6d8');
    ctx.fillStyle = sg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(6,12,40,0.9)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    // upturned ski tip
    ctx.fillStyle = '#d9fbff';
    ctx.beginPath();
    ctx.ellipse(side * 48, 116, 9, 5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  roundRect(ctx, -24, 88, 48, 12, 4);
  ctx.fillStyle = '#1a275a';
  ctx.fill();
  ctx.strokeStyle = 'rgba(6,12,40,0.9)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // ---- propeller disc at the nose ----
  ctx.save();
  ctx.translate(0, -84);
  if (propOn) {
    const pr = 88;
    // motion-blurred disc seen nearly edge-on
    const pg = ctx.createRadialGradient(0, 0, 4, 0, 0, pr);
    pg.addColorStop(0, `rgba(230,246,255,${0.5 * propSpin + 0.12})`);
    pg.addColorStop(0.65, `rgba(170,220,255,${0.2 * propSpin + 0.05})`);
    pg.addColorStop(1, 'rgba(170,220,255,0)');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.ellipse(0, 0, pr, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(240,250,255,${0.55 + 0.3 * propSpin})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, pr, 15, 0, 0, Math.PI * 2);
    ctx.stroke();
    for (let b = 0; b < 3; b += 1) {
      const a = time * 26 + (b / 3) * Math.PI * 2;
      ctx.strokeStyle = `rgba(255,255,255,${0.4 * propSpin})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-Math.cos(a) * pr * 0.92, -Math.sin(a) * 13);
      ctx.lineTo(Math.cos(a) * pr * 0.92, Math.sin(a) * 13);
      ctx.stroke();
    }
  } else {
    ctx.strokeStyle = '#cfd9f2';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-64, -5);
    ctx.lineTo(64, 5);
    ctx.moveTo(-8, -100);
    ctx.lineTo(8, 100);
    ctx.stroke();
  }
  ctx.fillStyle = COLORS.amber;
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // ---- navigation lights: red left wingtip, green right wingtip, white tail strobe ----
  const blink = 0.55 + 0.45 * Math.sin(time * 5.5);
  const strobe = (time * 1.6) % 1 < 0.12 ? 1 : 0.16;
  ctx.save();
  ctx.shadowBlur = 16;
  ctx.globalAlpha = 0.55 + 0.45 * blink;
  ctx.fillStyle = '#ff4d5e';
  ctx.shadowColor = '#ff4d5e';
  ctx.beginPath();
  ctx.arc(-180, 2, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5dff9a';
  ctx.shadowColor = '#5dff9a';
  ctx.beginPath();
  ctx.arc(180, 2, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = strobe;
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = '#bfe8ff';
  ctx.shadowBlur = 22;
  ctx.beginPath();
  ctx.arc(0, 8, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}
