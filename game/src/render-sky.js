// Polar night sky for Aurora Freight: deep indigo gradient, twinkling stars, a low moon,
// animated teal/green/magenta aurora curtains and snowy mountain ridges along the horizon.

import { COLORS, VIEW } from './config.js';
import { beginWorld } from './render-terrain.js';
import { createRandom, valueNoise } from './random.js';

const starCache = new Map();

function getStars(seed) {
  let stars = starCache.get(seed);
  if (!stars) {
    const rng = createRandom((seed ^ 0x57a25) | 0);
    stars = [];
    for (let i = 0; i < 220; i += 1) {
      stars.push({
        x: rng.range(-180, VIEW.width + 180),
        y: rng.range(-360, -24),
        r: rng.range(0.8, 2.4),
        phase: rng.range(0, Math.PI * 2),
        speed: rng.range(0.6, 2.4),
        tint: rng.next(),
      });
    }
    starCache.set(seed, stars);
  }
  return stars;
}

const AURORA_COLORS = [
  [61, 245, 200],
  [109, 255, 143],
  [255, 94, 203],
  [67, 217, 255],
  [125, 255, 176],
];

function drawBackdrop(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  g.addColorStop(0, COLORS.skyTop);
  g.addColorStop(0.28, COLORS.skyMid);
  g.addColorStop(0.48, COLORS.skyHorizon);
  g.addColorStop(0.62, COLORS.skyLow);
  g.addColorStop(1, '#121a46');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
}

function drawStars(ctx, seed, time) {
  const stars = getStars(seed);
  for (const s of stars) {
    const tw = 0.65 + 0.35 * (0.5 + 0.5 * Math.sin(time * s.speed + s.phase));
    ctx.globalAlpha = tw;
    ctx.fillStyle = s.tint > 0.8 ? '#ffe9d2' : s.tint > 0.55 ? '#bfe9ff' : COLORS.star;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
    if (s.r > 1.85) {
      ctx.globalAlpha = tw * 0.55;
      ctx.fillRect(s.x - s.r * 3.2, s.y - 0.6, s.r * 6.4, 1.2);
      ctx.fillRect(s.x - 0.6, s.y - s.r * 3.2, 1.2, s.r * 6.4);
    }
  }
  ctx.globalAlpha = 1;
}

function drawMoon(ctx, time) {
  const mx = 860;
  const my = -176;
  const halo = ctx.createRadialGradient(mx, my, 18, mx, my, 165);
  halo.addColorStop(0, 'rgba(214,230,255,0.34)');
  halo.addColorStop(0.4, 'rgba(130,170,255,0.12)');
  halo.addColorStop(1, 'rgba(90,120,255,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(mx, my, 165, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = COLORS.moon;
  ctx.beginPath();
  ctx.arc(mx, my, 36, 0, Math.PI * 2);
  ctx.fill();
  // shadowed limb gives a gibbous moon
  ctx.fillStyle = '#c5d0e4';
  ctx.beginPath();
  ctx.arc(mx + 13, my - 7, 31, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(160,172,204,0.68)';
  ctx.beginPath();
  ctx.arc(mx - 11, my + 6, 5.5, 0, Math.PI * 2);
  ctx.arc(mx - 3, my - 14, 4, 0, Math.PI * 2);
  ctx.arc(mx - 17, my - 8, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.25 + 0.05 * Math.sin(time * 1.3);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(mx, my, 39, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawAurora(ctx, time) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const ribbons = [
    { col: [61, 245, 200], baseY: -62, amp: 24, h: 122, alpha: 0.72 },
    { col: [109, 255, 143], baseY: -94, amp: 28, h: 138, alpha: 0.76 },
    { col: [255, 94, 203], baseY: -128, amp: 26, h: 120, alpha: 0.68 },
    { col: [67, 217, 255], baseY: -156, amp: 22, h: 112, alpha: 0.56 },
    { col: [125, 255, 176], baseY: -112, amp: 20, h: 105, alpha: 0.52 },
  ];
  for (let i = 0; i < ribbons.length; i += 1) {
    const rb = ribbons[i];
    const col = rb.col;
    const baseY = rb.baseY;
    const bottom = [];
    const top = [];
    const step = 24;
    for (let x = -220; x <= VIEW.width + 220; x += step) {
      const wob = Math.sin(x * 0.0056 + time * 0.24 + i * 1.7) * rb.amp + Math.sin(x * 0.013 - time * 0.17 + i * 2.3) * 12;
      const yB = baseY + wob;
      const h = rb.h + 38 * Math.sin(x * 0.0085 + time * 0.3 + i * 2.1) + 18 * Math.sin(x * 0.021 - time * 0.5 + i);
      bottom.push([x, yB]);
      top.push([x, yB - h]);
    }
    // curtain body: bright at the lower hem, fading into the night above
    const g = ctx.createLinearGradient(0, baseY + rb.amp + 10, 0, baseY - rb.h - 46);
    g.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},0)`);
    g.addColorStop(0.2, `rgba(${col[0]},${col[1]},${col[2]},${rb.alpha})`);
    g.addColorStop(0.5, `rgba(${col[0]},${col[1]},${col[2]},${rb.alpha * 0.36})`);
    g.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(bottom[0][0], bottom[0][1]);
    for (let k = 1; k < bottom.length; k += 1) ctx.lineTo(bottom[k][0], bottom[k][1]);
    for (let k = top.length - 1; k >= 0; k -= 1) ctx.lineTo(top[k][0], top[k][1]);
    ctx.closePath();
    ctx.fill();
    // bright hem line
    ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${Math.min(0.95, rb.alpha + 0.18)})`;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(bottom[0][0], bottom[0][1]);
    for (let k = 1; k < bottom.length; k += 1) ctx.lineTo(bottom[k][0], bottom[k][1]);
    ctx.stroke();
    // vertical rays
    for (let k = 2; k < bottom.length - 2; k += 2) {
      const r = Math.sin(k * 1.7 + i * 3.1 + time * 0.8);
      if (r < -0.15) continue;
      const [bx, by] = bottom[k];
      const [tx, ty] = top[k];
      const rg = ctx.createLinearGradient(bx, by, tx, ty);
      rg.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},${0.42 * (r + 0.15)})`);
      rg.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
      ctx.strokeStyle = rg;
      ctx.lineWidth = 5 + 4 * r;
      ctx.beginPath();
      ctx.moveTo(bx, by - 2);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }
  }
  ctx.restore();
  // overall faint sky wash near the aurora belt
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const wash = ctx.createLinearGradient(0, -320, 0, -10);
  wash.addColorStop(0, 'rgba(40,120,170,0)');
  wash.addColorStop(0.55, 'rgba(36,190,165,0.18)');
  wash.addColorStop(0.85, 'rgba(130,60,180,0.08)');
  wash.addColorStop(1, 'rgba(60,60,180,0.03)');
  ctx.fillStyle = wash;
  ctx.fillRect(-300, -360, VIEW.width + 600, 380);
  ctx.restore();
}

function ridgeHeight(x, layer, seed) {
  const n1 = valueNoise(x * (layer === 0 ? 0.0038 : 0.0062) + layer * 31.7, seed + layer * 13);
  const sharp = 1 - Math.abs(n1 * 2 - 1);
  const n2 = valueNoise(x * 0.017 + layer * 7.1, seed + 91 + layer);
  const peak = Math.pow(sharp, 1.4) * (layer === 0 ? 128 : 82);
  return (layer === 0 ? 34 : 16) + peak + n2 * 16;
}

function drawMountains(ctx, seed) {
  for (let layer = 0; layer < 2; layer += 1) {
    const pts = [];
    const step = 22;
    for (let x = -340; x <= VIEW.width + 340; x += step) {
      pts.push([x, 16 - ridgeHeight(x, layer, seed)]);
    }
    const draw = (scaleX, scaleY, ox, oy) => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0] * scaleX + ox, 26 + oy);
      for (const [px, py] of pts) ctx.lineTo(px * scaleX + ox, py * scaleY + oy);
      ctx.lineTo(pts[pts.length - 1][0] * scaleX + ox, 26 + oy);
      ctx.closePath();
    };
    const g = ctx.createLinearGradient(0, -140, 0, 30);
    if (layer === 0) {
      g.addColorStop(0, '#1e2560');
      g.addColorStop(0.55, '#131948');
      g.addColorStop(1, '#0d1238');
    } else {
      g.addColorStop(0, '#161c52');
      g.addColorStop(1, '#0b1032');
    }
    draw(1, layer === 0 ? 0.62 : 0.48, 0, layer === 0 ? -4 : 6);
    ctx.fillStyle = g;
    ctx.fill();

    // snow caps: light streaks on the upper faces
    ctx.save();
    ctx.strokeStyle = layer === 0 ? 'rgba(130,170,235,0.42)' : 'rgba(105,140,210,0.3)';
    ctx.lineWidth = layer === 0 ? 2 : 1.6;
    for (let i = 1; i < pts.length - 1; i += 1) {
      const [x, y] = pts[i];
      if (y < -50) {
        const py = (layer === 0 ? y * 0.62 - 4 : y * 0.48 + 6);
        ctx.beginPath();
        ctx.moveTo(x - 12, py + 12);
        ctx.lineTo(x, py + 2);
        ctx.lineTo(x + 9, py + 9);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  // cool indigo-teal haze hugging the horizon
  const haze = ctx.createLinearGradient(0, -34, 0, 30);
  haze.addColorStop(0, 'rgba(60,120,210,0)');
  haze.addColorStop(0.7, 'rgba(42,76,148,0.32)');
  haze.addColorStop(1, 'rgba(30,52,110,0.1)');
  ctx.fillStyle = haze;
  ctx.fillRect(-400, -34, VIEW.width + 800, 70);
}

/** Draw the sky layer. Must be called before the terrain layer. */
export function drawSky(ctx, cam, world) {
  drawBackdrop(ctx);
  beginWorld(ctx, cam);
  ctx.translate(0, cam.horizonY);
  drawStars(ctx, world.seed, cam.time);
  drawMoon(ctx, cam.time);
  drawAurora(ctx, cam.time);
  drawMountains(ctx, world.seed);
  ctx.restore();
}
