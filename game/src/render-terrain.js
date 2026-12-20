// Perspective terrain renderer for Aurora Freight: Polar Night. Everything sits on one flat
// polar plain seen from a chase camera: snowfield patchwork, dark fjord with teal glints,
// icebergs, pine forests, research stations, runways, glowing beacon rings and ice fog.
//
// Camera space: r = right, f = forward, y = up (relative to camera). A ground point at
// forward distance f and altitude h projects to (cx + r*scale, horizonY - h*scale).

import { CAMERA, COLORS, VIEW, PALETTE_TERRAIN } from './config.js';
import { hash2 } from './random.js';
import { fjordCenter } from './world.js';

const NEAR = 9;
const FT_TO_M = 0.3048;

export function makeCamera(state) {
  const headingRad = ((state.camHeading ?? state.heading) * Math.PI) / 180;
  const rollDeg = -(state.camRoll ?? state.bank) * CAMERA.rollFactor;
  const roll = (rollDeg * Math.PI) / 180;
  const horizonY = CAMERA.horizonY + (state.pitch ?? 0) * 7.5;
  return {
    x: state.x,
    z: state.z,
    altM: Math.max(0, state.alt) * FT_TO_M + (state.onGround ? 1.6 : 0),
    headingRad,
    sinH: Math.sin(headingRad),
    cosH: Math.cos(headingRad),
    horizonY,
    roll,
    focal: CAMERA.focal,
    cx: VIEW.width / 2,
    time: state.time ?? 0,
    shakeX: state.shakeX ?? 0,
    shakeY: state.shakeY ?? 0,
  };
}

/** Enter the roll/shake transform for the world layer (call ctx.restore() after). */
export function beginWorld(ctx, cam) {
  ctx.save();
  ctx.translate(cam.cx + cam.shakeX, cam.horizonY + cam.shakeY);
  ctx.rotate(cam.roll);
  ctx.translate(-cam.cx, -cam.horizonY);
}

function toCam(cam, wx, wy, wz) {
  const dx = wx - cam.x;
  const dz = wz - cam.z;
  return {
    r: dx * cam.cosH - dz * cam.sinH,
    f: dx * cam.sinH + dz * cam.cosH,
    y: wy - cam.altM,
  };
}

function projCam(cam, p) {
  const s = cam.focal / p.f;
  return { x: cam.cx + p.r * s, y: cam.horizonY - p.y * s, s, f: p.f };
}

/** Project a world point (metres; y up) to horizon-space pixels, or null if behind the camera. */
export function project(cam, wx, wy, wz) {
  const p = toCam(cam, wx, wy, wz);
  if (p.f < NEAR) return null;
  return projCam(cam, p);
}

/** Project and near-clip a convex polygon given as [x, y, z] world triples. */
export function projectPoly(cam, pts) {
  const cams = pts.map((p) => toCam(cam, p[0], p[1] ?? 0, p[2]));
  const clipped = [];
  for (let i = 0; i < cams.length; i += 1) {
    const a = cams[i];
    const b = cams[(i + 1) % cams.length];
    const aIn = a.f >= NEAR;
    const bIn = b.f >= NEAR;
    if (aIn) clipped.push(a);
    if (aIn !== bIn) {
      const t = (NEAR - a.f) / (b.f - a.f);
      clipped.push({ r: a.r + (b.r - a.r) * t, f: NEAR, y: a.y + (b.y - a.y) * t });
    }
  }
  return clipped.map((p) => projCam(cam, p));
}

function tracePoly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function inFront(cam, wx, wz, minF, maxF, spread = 1.7) {
  const dx = wx - cam.x;
  const dz = wz - cam.z;
  const f = dx * cam.sinH + dz * cam.cosH;
  if (f < minF || f > maxF) return null;
  const r = dx * cam.cosH - dz * cam.sinH;
  if (Math.abs(r) > f * spread + 180) return null;
  return { f, r };
}

// ---------- ground ----------

function drawGround(ctx, cam, world, sortie) {
  const g = ctx.createLinearGradient(0, cam.horizonY - 10, 0, VIEW.height + 160);
  g.addColorStop(0, '#182454');
  g.addColorStop(0.14, '#203166');
  g.addColorStop(0.42, '#2a407a');
  g.addColorStop(1, '#334d8a');
  ctx.fillStyle = g;
  ctx.fillRect(-600, cam.horizonY - 4, VIEW.width + 1200, 1400);

  // Snowfield patchwork in perspective, seeded tints, far to near.
  const CELL = 250;
  const zMin = Math.floor((cam.z + 24) / CELL);
  const zMax = Math.floor((cam.z + 2700) / CELL);
  const xMin = Math.floor((cam.x - 2400) / CELL);
  const xMax = Math.floor((cam.x + 2400) / CELL);
  for (let gz = zMax; gz >= zMin; gz -= 1) {
    const z0 = gz * CELL;
    const z1 = z0 + CELL;
    const midZ = z0 + CELL / 2;
    for (let gx = xMin; gx <= xMax; gx += 1) {
      const x0 = gx * CELL;
      const x1 = x0 + CELL;
      if (x0 + CELL < fjordCenter(midZ) + 230) continue;
      const sage = inFront(cam, x0 + CELL / 2, midZ, 18, 2750, 1.8);
      if (!sage) continue;
      const pts = projectPoly(cam, [
        [x0, 0, z0],
        [x1, 0, z0],
        [x1, 0, z1],
        [x0, 0, z1],
      ]);
      if (pts.length < 3) continue;
      const h = hash2(gx, gz, world.seed);
      const idx = Math.floor(h * PALETTE_TERRAIN.length) % PALETTE_TERRAIN.length;
      ctx.fillStyle = PALETTE_TERRAIN[idx];
      ctx.globalAlpha = 0.62;
      tracePoly(ctx, pts);
      ctx.fill();
      ctx.globalAlpha = 1;
      // faint indigo furrow along the shadow edge for a quilted snowfield look
      if (pts.length === 4 && h > 0.45) {
        ctx.strokeStyle = 'rgba(18,26,72,0.34)';
        ctx.lineWidth = Math.max(1, 1.6 * pts[0].s);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        ctx.lineTo(pts[3].x, pts[3].y);
        ctx.stroke();
      }
    }
  }

  // Wind-blown drifts: soft indigo-blue ellipses lying on the night snow.
  for (const d of world.drifts) {
    const s = inFront(cam, d.x, d.z, 26, 1500, 1.5);
    if (!s) continue;
    const p = project(cam, d.x, 0, d.z);
    if (!p) continue;
    ctx.fillStyle = `rgba(16,26,68,${0.18 + d.tint * 0.16})`;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, d.rx * p.s, Math.max(1, d.rz * p.s * 0.55), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(165,205,255,0.11)';
    ctx.beginPath();
    ctx.ellipse(p.x - d.rx * p.s * 0.3, p.y - d.rz * p.s * 0.28, d.rx * p.s * 0.55, Math.max(1, d.rz * p.s * 0.24), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Frozen river: cool cyan-slate ribbon winding down the east side of the valley.
  const river = world.river;
  for (let i = river.length - 2; i >= 0; i -= 1) {
    const a = river[i + 1];
    const b = river[i];
    if (b.z > cam.z + 2900 || a.z < cam.z - 80) continue;
    const pts = projectPoly(cam, [
      [a.x - a.hw, 0.05, a.z],
      [a.x + a.hw, 0.05, a.z],
      [b.x + b.hw, 0.05, b.z],
      [b.x - b.hw, 0.05, b.z],
    ]);
    if (pts.length < 3) continue;
    ctx.fillStyle = '#489fc4';
    ctx.globalAlpha = 0.85;
    tracePoly(ctx, pts);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(180,236,255,0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pts[1].x, pts[1].y);
    ctx.lineTo(pts[2].x, pts[2].y);
    ctx.stroke();
  }

  // Dark fjord water on the west side, with teal current streaks and a bright snow bank edge.
  const fj = world.fjord;
  for (let i = fj.length - 2; i >= 0; i -= 1) {
    const a = fj[i + 1];
    const b = fj[i];
    if (b.z > cam.z + 3000 || a.z < cam.z - 60) continue;
    const pts = projectPoly(cam, [
      [a.xl, -0.4, a.z],
      [a.xr, -0.4, a.z],
      [b.xr, -0.4, b.z],
      [b.xl, -0.4, b.z],
    ]);
    if (pts.length < 3) continue;
    const near = project(cam, (b.xl + b.xr) / 2, 0, b.z);
    const far = project(cam, (a.xl + a.xr) / 2, 0, a.z);
    if (!near || !far) continue;
    const wg = ctx.createLinearGradient(0, far.y, 0, near.y);
    wg.addColorStop(0, '#16295e');
    wg.addColorStop(0.5, '#0d1e4c');
    wg.addColorStop(1, COLORS.water);
    ctx.fillStyle = wg;
    tracePoly(ctx, pts);
    ctx.fill();
    // shimmering current streaks, drifting slowly with time
    const mid = project(cam, (b.xl + b.xr) / 2, 0, b.z);
    if (mid && mid.s > 8) {
      const key = Math.floor(b.z / 160);
      for (let k = 1; k <= 3; k += 1) {
        const h = hash2(key, k, world.seed);
        const phase = Math.sin(cam.time * 0.7 + h * 12);
        const lat = (h - 0.5) * 380 + phase * 22;
        const gx = fjordCenter(b.z) + lat;
        const gz = b.z + (hash2(key, k + 7, world.seed) - 0.5) * 120;
        const p1 = project(cam, gx - 34, 0, gz);
        const p2 = project(cam, gx + 34, 0, gz + 10);
        if (p1 && p2) {
          ctx.strokeStyle = `rgba(70,220,235,${0.2 + 0.18 * h})`;
          ctx.lineWidth = Math.max(1, 2.4 * p1.s);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }
      }
    }
    ctx.strokeStyle = 'rgba(155,198,245,0.52)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(pts[1].x, pts[1].y);
    ctx.lineTo(pts[2].x, pts[2].y);
    ctx.stroke();
  }

  // Sortie 3 drop zones glow amber on the snow.
  if (sortie && sortie.drops) {
    for (const site of sortie.drops) {
      drawDropZone(ctx, cam, site);
    }
  }
}

function groundCircle(ctx, cam, cx, cz, radius, steps, y = 0.3) {
  const pts = [];
  for (let i = 0; i < steps; i += 1) {
    const a = (i / steps) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * radius, y, cz + Math.sin(a) * radius]);
  }
  return projectPoly(cam, pts);
}

function drawDropZone(ctx, cam, site) {
  const f = inFront(cam, site.x, site.z, 20, 2400, 1.6);
  if (!f) return;
  const ring = groundCircle(ctx, cam, site.x, site.z, 180, 26);
  if (ring.length < 3) return;
  const col = site.supplied ? COLORS.green : COLORS.amber;
  ctx.save();
  ctx.strokeStyle = col;
  ctx.globalAlpha = site.supplied ? 0.65 : 0.9;
  ctx.lineWidth = Math.max(2, 3.5);
  ctx.setLineDash([10, 8]);
  ctx.shadowColor = col;
  ctx.shadowBlur = 12;
  tracePoly(ctx, ring);
  ctx.stroke();
  ctx.restore();
  const inner = groundCircle(ctx, cam, site.x, site.z, 50, 14);
  if (inner.length >= 3) {
    ctx.fillStyle = site.supplied ? 'rgba(93,255,154,0.22)' : 'rgba(255,181,46,0.28)';
    tracePoly(ctx, inner);
    ctx.fill();
  }
}

// ---------- runways ----------

function runwayLocal(r, along, across, y = 0.25) {
  const h = (r.heading * Math.PI) / 180;
  const dirX = Math.sin(h);
  const dirZ = Math.cos(h);
  return [r.x + dirX * along + dirZ * across, y, r.z + dirZ * along - dirX * across];
}

function drawRunway(ctx, cam, r, time, active) {
  const fCheck = inFront(cam, r.x, r.z, 0, 2900, 2.2);
  if (!fCheck) return;
  const L = r.length;
  const W = r.width;
  const ice = r.type === 'ice';
  const base = projectPoly(cam, [
    runwayLocal(r, -L / 2, -W / 2),
    runwayLocal(r, L / 2, -W / 2),
    runwayLocal(r, L / 2, W / 2),
    runwayLocal(r, -L / 2, W / 2),
  ]);
  if (base.length < 3) return;
  // snow bank shoulder
  const shoulder = projectPoly(cam, [
    runwayLocal(r, -L / 2 - 10, -W / 2 - 7),
    runwayLocal(r, L / 2 + 10, -W / 2 - 7),
    runwayLocal(r, L / 2 + 10, W / 2 + 7),
    runwayLocal(r, -L / 2 - 10, W / 2 + 7),
  ]);
  if (shoulder.length >= 3) {
    ctx.fillStyle = ice ? 'rgba(90,175,215,0.55)' : 'rgba(65,76,125,0.6)';
    tracePoly(ctx, shoulder);
    ctx.fill();
  }

  ctx.save();
  if (ice) {
    ctx.shadowColor = COLORS.iceGlow;
    ctx.shadowBlur = active ? 34 : 18;
    ctx.fillStyle = '#c9f5ff';
  } else {
    ctx.shadowColor = 'rgba(255,181,46,0.5)';
    ctx.shadowBlur = active ? 22 : 10;
    ctx.fillStyle = '#6e7398';
  }
  tracePoly(ctx, base);
  ctx.fill();
  ctx.restore();

  // inner surface tone
  const inner = projectPoly(cam, [
    runwayLocal(r, -L / 2 + 6, -W / 2 + 4),
    runwayLocal(r, L / 2 - 6, -W / 2 + 4),
    runwayLocal(r, L / 2 - 6, W / 2 - 4),
    runwayLocal(r, -L / 2 + 6, W / 2 - 4),
  ]);
  if (inner.length >= 3) {
    ctx.fillStyle = ice ? 'rgba(232,252,255,0.85)' : 'rgba(126,131,166,0.95)';
    tracePoly(ctx, inner);
    ctx.fill();
  }

  if (ice) {
    // crack lines frozen into the lake ice
    ctx.strokeStyle = 'rgba(36,112,178,0.6)';
    ctx.lineWidth = 1.6;
    for (let c = 0; c < 7; c += 1) {
      const a1 = (hash2(c, 1, r.index + 7) - 0.5) * (L - 60);
      const a2 = (hash2(c, 2, r.index + 7) - 0.5) * (L - 60);
      const a3 = (hash2(c, 3, r.index + 7) - 0.5) * (W - 8);
      const a4 = (hash2(c, 4, r.index + 7) - 0.5) * (W - 8);
      const mAlong = (a1 + a2) / 2 + (hash2(c, 5, r.index) - 0.5) * 40;
      const mAcross = (a3 + a4) / 2 + (hash2(c, 6, r.index) - 0.5) * 10;
      const p0 = project(cam, ...runwayLocal(r, a1, a3));
      const p1 = project(cam, ...runwayLocal(r, mAlong, mAcross));
      const p2 = project(cam, ...runwayLocal(r, a2, a4));
      if (!p0 || !p1 || !p2) continue;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
  }

  // glowing centreline dashes
  ctx.save();
  ctx.shadowColor = ice ? COLORS.iceGlow : COLORS.amber;
  ctx.shadowBlur = 16;
  ctx.fillStyle = ice ? '#8ff8ff' : '#ffe2a0';
  for (let s = -L / 2 + 30; s < L / 2 - 22; s += 34) {
    const dash = projectPoly(cam, [
      runwayLocal(r, s, -1.6),
      runwayLocal(r, s + 17, -1.6),
      runwayLocal(r, s + 17, 1.6),
      runwayLocal(r, s, 1.6),
    ]);
    if (dash.length < 3) continue;
    tracePoly(ctx, dash);
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = '#ffffff';
  for (let s = -L / 2 + 34; s < L / 2 - 26; s += 34) {
    const dash = projectPoly(cam, [
      runwayLocal(r, s, -0.6),
      runwayLocal(r, s + 10, -0.6),
      runwayLocal(r, s + 10, 0.6),
      runwayLocal(r, s, 0.6),
    ]);
    if (dash.length < 3) continue;
    tracePoly(ctx, dash);
    ctx.fill();
  }

  // threshold piano-key stripes and big chevrons at both ends
  for (const end of [-1, 1]) {
    const s0 = end * (L / 2 - 16);
    for (let k = -2; k <= 2; k += 1) {
      if (k === 0) continue;
      const a0 = k * (W / 9) - 2.2;
      const bar = projectPoly(cam, [
        runwayLocal(r, s0 - 11, a0),
        runwayLocal(r, s0 + 11, a0),
        runwayLocal(r, s0 + 11, a0 + 4.4),
        runwayLocal(r, s0 - 11, a0 + 4.4),
      ]);
      if (bar.length < 3) continue;
      ctx.fillStyle = ice ? '#0d6fb8' : '#f4f8ff';
      ctx.globalAlpha = 0.85;
      tracePoly(ctx, bar);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    const tip = project(cam, ...runwayLocal(r, end * (L / 2 - 48), 0));
    const b1 = project(cam, ...runwayLocal(r, end * (L / 2 - 72), -W * 0.28));
    const b2 = project(cam, ...runwayLocal(r, end * (L / 2 - 72), W * 0.28));
    if (tip && b1 && b2) {
      ctx.fillStyle = ice ? '#0b62a8' : '#ffd77a';
      ctx.beginPath();
      ctx.moveTo(tip.x, tip.y);
      ctx.lineTo(b1.x, b1.y);
      ctx.lineTo(b2.x, b2.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  // edge lights (cyan for ice, warm amber for the gravel strip)
  const lightCol = ice ? '#7df7ff' : '#ffb52e';
  ctx.save();
  ctx.shadowColor = lightCol;
  ctx.shadowBlur = 14;
  for (let s = -L / 2; s <= L / 2 + 1; s += 44) {
    for (const side of [-1, 1]) {
      const p = project(cam, ...runwayLocal(r, s, side * (W / 2 + 3), 1.4));
      if (!p) continue;
      if (p.y < cam.horizonY - 60 || p.x < -100 || p.x > VIEW.width + 100) continue;
      const rad = Math.max(2, Math.min(7, 1.1 * p.s + 1.5));
      ctx.fillStyle = lightCol;
      ctx.beginPath();
      ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // runway name floating above the strip
  const centre = project(cam, ...runwayLocal(r, 0, 0, 12));
  if (centre && centre.f < 1800 && centre.f > 60) {
    const alpha = Math.max(0, Math.min(0.85, 1 - centre.f / 1800));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = 'bold 20px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = `${r.short}  ${ice ? 'ICE RUNWAY' : 'GRAVEL STRIP'}`;
    const w = ctx.measureText(label).width + 24;
    ctx.fillStyle = 'rgba(6,10,34,0.72)';
    ctx.fillRect(centre.x - w / 2, centre.y - 34, w, 26);
    ctx.strokeStyle = lightCol;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(centre.x - w / 2, centre.y - 34, w, 26);
    ctx.fillStyle = lightCol;
    ctx.fillText(label, centre.x, centre.y - 20);
    ctx.restore();
  }
}

// ---------- billboards: trees, icebergs, stations, rings ----------

function drawTree(ctx, cam, tree) {
  const s = inFront(cam, tree.x, tree.z, 24, 2100, 1.5);
  if (!s) return;
  const base = project(cam, tree.x, 0, tree.z);
  if (!base) return;
  const h = tree.size * 2.35 * base.s;
  if (h < 5) return;
  const w = h * 0.46;
  const x = base.x;
  const y = base.y;
  // trunk
  ctx.fillStyle = '#0a1a2c';
  ctx.fillRect(x - w * 0.07, y - h * 0.16, w * 0.14, h * 0.16);
  // three snowy pine tiers
  for (let tier = 0; tier < 3; tier += 1) {
    const ty = y - h * (0.12 + tier * 0.27);
    const tw = w * (1 - tier * 0.22);
    const th = h * 0.42;
    ctx.fillStyle = tier % 2 === 0 ? COLORS.pine : COLORS.pineMid;
    ctx.beginPath();
    ctx.moveTo(x, ty - th);
    ctx.lineTo(x + tw / 2, ty);
    ctx.lineTo(x - tw / 2, ty);
    ctx.closePath();
    ctx.fill();
    // snow load on the windward side
    ctx.fillStyle = COLORS.pineSnow;
    ctx.globalAlpha = 0.78;
    ctx.beginPath();
    ctx.moveTo(x, ty - th);
    ctx.lineTo(x - tw * 0.42, ty - th * 0.12);
    ctx.lineTo(x - tw * 0.16, ty - th * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawIceberg(ctx, cam, ice, time) {
  const s = inFront(cam, ice.x, ice.z, 26, 2600, 1.6);
  if (!s) return;
  const base = project(cam, ice.x, 0, ice.z);
  if (!base) return;
  const H = ice.size * 1.25 * base.s;
  const W = ice.size * 1.05 * base.s;
  if (H < 6) return;
  const x = base.x;
  const y = base.y;
  // jagged silhouette from seeded vertices
  const peaks = [
    [-0.5, 0],
    [-0.42, 0.38],
    [-0.24, 0.52],
    [-0.12, 0.95],
    [0.04, 0.74],
    [0.18, 1.0],
    [0.34, 0.56],
    [0.48, 0.34],
    [0.5, 0],
  ];
  ctx.save();
  ctx.beginPath();
  peaks.forEach((pt, i) => {
    const px = x + pt[0] * W + (hash2(i, 3, ice.seed) - 0.5) * W * 0.06;
    const py = y - pt[1] * H * (0.86 + hash2(i, 5, ice.seed) * 0.22);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  const g = ctx.createLinearGradient(x - W * 0.4, y - H, x + W * 0.4, y);
  g.addColorStop(0, '#d6f8ff');
  g.addColorStop(0.35, '#79d9ea');
  g.addColorStop(0.7, '#1c8eb0');
  g.addColorStop(1, '#0b4e72');
  ctx.fillStyle = g;
  ctx.shadowColor = COLORS.iceGlow;
  ctx.shadowBlur = 18;
  ctx.fill();
  ctx.restore();
  // faceted teal shadow on the right face
  ctx.fillStyle = 'rgba(8,64,104,0.45)';
  ctx.beginPath();
  ctx.moveTo(x + W * 0.16, y - H * 0.92);
  ctx.lineTo(x + W * 0.2, y - H * 0.42);
  ctx.lineTo(x + W * 0.42, y - H * 0.3);
  ctx.lineTo(x + W * 0.5, y);
  ctx.lineTo(x + W * 0.18, y);
  ctx.closePath();
  ctx.fill();
  // snow cap highlight
  ctx.fillStyle = 'rgba(244,252,255,0.85)';
  ctx.beginPath();
  ctx.moveTo(x - W * 0.1, y - H * 0.94);
  ctx.lineTo(x + W * 0.02, y - H * 0.76);
  ctx.lineTo(x - W * 0.22, y - H * 0.6);
  ctx.closePath();
  ctx.fill();
  // waterline foam
  ctx.strokeStyle = `rgba(150,240,255,${0.5 + 0.2 * Math.sin(time * 1.5 + ice.x)})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - W * 0.55, y);
  ctx.lineTo(x + W * 0.55, y);
  ctx.stroke();
}

function drawStation(ctx, cam, st, time) {
  const s = inFront(cam, st.x, st.z, 30, 2600, 1.5);
  if (!s) return;
  const base = project(cam, st.x, 0, st.z);
  if (!base) return;
  const k = st.size * base.s;
  const H = 15 * k;
  if (H < 8) return;
  const x = base.x;
  const y = base.y;
  // warm amber glow pooling on the snow around the huts
  const glow = ctx.createRadialGradient(x, y, 1, x, y, Math.max(18, H * 1.5));
  glow.addColorStop(0, 'rgba(255,181,46,0.38)');
  glow.addColorStop(1, 'rgba(255,181,46,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(18, H * 1.5), 0, Math.PI * 2);
  ctx.fill();

  // main hut
  const bw = H * 1.5;
  const bh = H * 0.85;
  ctx.fillStyle = '#1a234c';
  ctx.fillRect(x - bw / 2, y - bh, bw, bh);
  // snow-covered pitched roof
  ctx.fillStyle = '#dbe8ff';
  ctx.beginPath();
  ctx.moveTo(x - bw * 0.58, y - bh);
  ctx.lineTo(x, y - bh * 1.5);
  ctx.lineTo(x + bw * 0.58, y - bh);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(86,92,190,0.7)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // side annex
  ctx.fillStyle = '#141c42';
  ctx.fillRect(x + bw * 0.5, y - bh * 0.62, bw * 0.42, bh * 0.62);
  ctx.fillStyle = '#c9d9fb';
  ctx.beginPath();
  ctx.moveTo(x + bw * 0.46, y - bh * 0.62);
  ctx.lineTo(x + bw * 0.72, y - bh * 0.9);
  ctx.lineTo(x + bw * 0.96, y - bh * 0.62);
  ctx.closePath();
  ctx.fill();
  // glowing amber windows
  ctx.save();
  ctx.shadowColor = COLORS.amber;
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#ffc247';
  const cols = 3;
  for (let i = 0; i < cols; i += 1) {
    const wx = x - bw * 0.34 + i * bw * 0.26;
    ctx.fillRect(wx, y - bh * 0.72, bw * 0.14, bh * 0.3);
  }
  ctx.fillStyle = '#ffd77a';
  ctx.fillRect(x + bw * 0.6, y - bh * 0.45, bw * 0.13, bh * 0.22);
  ctx.restore();
  // radio antenna with crossbars and a blinking red beacon
  const mastX = x - bw * 0.36;
  const mastTop = y - H * 1.95;
  ctx.strokeStyle = '#cfe2ff';
  ctx.lineWidth = Math.max(1.4, H * 0.045);
  ctx.beginPath();
  ctx.moveTo(mastX, y - bh);
  ctx.lineTo(mastX, mastTop);
  ctx.moveTo(mastX - H * 0.16, mastTop + H * 0.4);
  ctx.lineTo(mastX + H * 0.16, mastTop + H * 0.4);
  ctx.moveTo(mastX - H * 0.11, mastTop + H * 0.62);
  ctx.lineTo(mastX + H * 0.11, mastTop + H * 0.62);
  ctx.stroke();
  const blink = 0.35 + 0.65 * Math.max(0, Math.sin(time * 3.2 + st.phase));
  ctx.save();
  ctx.globalAlpha = blink;
  ctx.shadowColor = COLORS.red;
  ctx.shadowBlur = 22;
  ctx.fillStyle = COLORS.red;
  ctx.beginPath();
  ctx.arc(mastX, mastTop, Math.max(3, H * 0.07), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (base.f < 1100) {
    ctx.save();
    ctx.globalAlpha = Math.max(0.35, Math.min(0.9, 1.25 - base.f / 1100));
    ctx.font = `bold ${Math.max(13, Math.min(22, H * 0.34))}px "Trebuchet MS", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(6,10,34,0.7)';
    const tw = ctx.measureText(st.name).width + 14;
    ctx.fillRect(x - tw / 2, y - H * 2.25 - 20, tw, 24);
    ctx.fillStyle = '#ffcf6a';
    ctx.fillText(st.name, x, y - H * 2.25 - 2);
    ctx.restore();
  }
}

function drawCamp(ctx, cam, site, time) {
  const s = inFront(cam, site.x, site.z, 20, 1800, 1.5);
  if (!s) return;
  const base = project(cam, site.x, 0, site.z);
  if (!base) return;
  const H = 13 * base.s;
  if (H < 6) return;
  const x = base.x;
  const y = base.y;
  const col = site.supplied ? COLORS.green : COLORS.amber;
  // amber glow pool on the snow
  const glow = ctx.createRadialGradient(x, y, 1, x, y, Math.max(18, H * 2));
  glow.addColorStop(0, site.supplied ? 'rgba(93,255,154,0.35)' : 'rgba(255,181,46,0.42)');
  glow.addColorStop(1, 'rgba(255,181,46,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(18, H * 2), 0, Math.PI * 2);
  ctx.fill();
  // tent
  ctx.fillStyle = '#7a3a14';
  ctx.beginPath();
  ctx.moveTo(x, y - H);
  ctx.lineTo(x + H * 0.85, y);
  ctx.lineTo(x - H * 0.85, y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,181,46,0.85)';
  ctx.beginPath();
  ctx.moveTo(x, y - H * 0.72);
  ctx.lineTo(x + H * 0.2, y - H * 0.05);
  ctx.lineTo(x - H * 0.2, y - H * 0.05);
  ctx.closePath();
  ctx.fill();
  // flag pole with waving pennant
  const fx = x + H * 1.15;
  const top = y - H * 1.7;
  ctx.strokeStyle = '#dbe8ff';
  ctx.lineWidth = Math.max(1.5, H * 0.05);
  ctx.beginPath();
  ctx.moveTo(fx, y);
  ctx.lineTo(fx, top);
  ctx.stroke();
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(fx, top);
  ctx.lineTo(fx + H * 0.62 + Math.sin(time * 5 + site.x) * H * 0.05, top + H * 0.14);
  ctx.lineTo(fx, top + H * 0.34);
  ctx.closePath();
  ctx.fill();
  // beacon bulb on the pole
  const blink = 0.4 + 0.6 * Math.max(0, Math.sin(time * 4 + site.x * 0.1));
  ctx.save();
  ctx.globalAlpha = blink;
  ctx.shadowColor = col;
  ctx.shadowBlur = 18;
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.arc(fx, top, Math.max(2.5, H * 0.07), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const dist = Math.round(base.f);
  const label = site.supplied ? `${site.name.toUpperCase()} — SUPPLIED` : `DROP ZONE: ${site.name.toUpperCase()}  (${dist} m)`;
  ctx.save();
  ctx.font = `bold ${Math.max(14, Math.min(24, H * 0.45))}px "Trebuchet MS", sans-serif`;
  ctx.textAlign = 'center';
  const tw = ctx.measureText(label).width + 22;
  const ly = y - H * 2.2 - 16;
  ctx.fillStyle = 'rgba(6,10,34,0.78)';
  ctx.fillRect(x - tw / 2, ly - 20, tw, 28);
  ctx.strokeStyle = col;
  ctx.lineWidth = 2;
  ctx.strokeRect(x - tw / 2, ly - 20, tw, 28);
  ctx.fillStyle = col;
  ctx.fillText(label, x, ly);
  ctx.restore();
}

function drawRing(ctx, cam, ring, state, status, time, targetCircle = null, showTag = true) {
  const altM = ring.alt * FT_TO_M;
  const s = inFront(cam, ring.x, ring.z, 8, 2500, 1.6);
  if (!s) return;
  const c = project(cam, ring.x, altM, ring.z);
  if (!c) return;
  const R = ring.radius * c.s;
  if (R < 2.5) return;
  const passed = status === 'passed';
  const next = status === 'next';
  const overlapsTarget = !next && targetCircle && Math.hypot(c.x - targetCircle.x, c.y - targetCircle.y) < targetCircle.R * 1.15 + R * 0.6;
  const alpha = passed ? 0.22 : next ? 1 : overlapsTarget ? 0.26 : 0.62;
  const mainCol = passed ? '#7fa8b8' : next ? '#48ffe0' : '#58b8ff';
  const edgeCol = next ? '#ff5ecb' : '#7df7ff';
  // soft glow halo
  ctx.save();
  ctx.globalAlpha = alpha * (next ? 0.55 : 0.3);
  const halo = ctx.createRadialGradient(c.x, c.y, R * 0.55, c.x, c.y, R * 1.7);
  halo.addColorStop(0, 'rgba(60,255,225,0.42)');
  halo.addColorStop(1, 'rgba(60,255,225,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(c.x, c.y, R * 1.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // tether beam down to the snow for the active ring, so altitude reads clearly
  if (next && !passed) {
    const g = project(cam, ring.x, 0, ring.z);
    if (g) {
      ctx.save();
      ctx.strokeStyle = 'rgba(72,255,224,0.3)';
      ctx.lineWidth = Math.max(1.5, R * 0.035);
      ctx.setLineDash([R * 0.18, R * 0.14]);
      ctx.beginPath();
      ctx.moveTo(g.x, g.y);
      ctx.lineTo(c.x, c.y + R);
      ctx.stroke();
      ctx.restore();
    }
  }
  // thick torus body
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = mainCol;
  ctx.shadowBlur = next ? 36 : 18;
  ctx.strokeStyle = mainCol;
  ctx.lineWidth = Math.max(4, R * 0.2);
  ctx.beginPath();
  ctx.arc(c.x, c.y, R, 0, Math.PI * 2);
  ctx.stroke();
  // dark inner rail for depth
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(5,26,52,0.55)';
  ctx.lineWidth = Math.max(1, R * 0.06);
  ctx.beginPath();
  ctx.arc(c.x, c.y, R * 0.9, 0, Math.PI * 2);
  ctx.stroke();
  // bright hot inner rim
  ctx.strokeStyle = '#eaffff';
  ctx.lineWidth = Math.max(1.5, R * 0.055);
  ctx.beginPath();
  ctx.arc(c.x, c.y, R * 0.9, 0, Math.PI * 2);
  ctx.stroke();
  if (next) {
    // pulsing outer marker arcs
    const pulse = 1.12 + 0.06 * Math.sin(time * 4.2);
    ctx.strokeStyle = edgeCol;
    ctx.lineWidth = Math.max(2, R * 0.05);
    ctx.setLineDash([R * 0.5, R * 0.35]);
    ctx.lineDashOffset = -time * R * 0.8;
    ctx.beginPath();
    ctx.arc(c.x, c.y, R * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // number plate inside the ring (omit on non-target rings overlapping the active target)
  if (!overlapsTarget && !(passed && !next)) {
    const fontSize = Math.max(11, R * 0.9);
    ctx.font = `900 ${fontSize}px "Trebuchet MS", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = mainCol;
    ctx.shadowBlur = next ? 16 : 6;
    ctx.globalAlpha = next ? 1 : 0.55;
    ctx.fillStyle = next ? '#ffffff' : '#bfe8ff';
    ctx.fillText(String(ring.label), c.x, c.y + R * 0.04);
  }
  ctx.restore();

  if (next && showTag && c.f < 1200) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.95, 1.4 - c.f / 1200);
    ctx.font = `bold ${Math.max(14, Math.min(24, R * 0.42))}px "Trebuchet MS", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(6,10,34,0.78)';
    const tag = `RING ${ring.label} · ${Math.round(c.f)} m · ${ring.alt} ft`;
    const tw = ctx.measureText(tag).width + 20;
    ctx.fillRect(c.x - tw / 2, c.y - R * 1.42 - 18, tw, 28);
    ctx.strokeStyle = '#48ffe0';
    ctx.lineWidth = 2;
    ctx.strokeRect(c.x - tw / 2, c.y - R * 1.42 - 18, tw, 28);
    ctx.fillStyle = '#c9fff6';
    ctx.fillText(tag, c.x, c.y - R * 1.42);
    ctx.restore();
  }
}

function drawFog(ctx, cam, world, sortie, time) {
  const dense = sortie && sortie.fogMode === 'dense';
  ctx.save();
  for (const fg of world.fog) {
    const s = inFront(cam, fg.x, fg.z, 80, 2300, 1.8);
    if (!s) continue;
    const p = project(cam, fg.x + Math.sin(time * 0.22 + fg.phase) * fg.drift * 4, 12, fg.z);
    if (!p) continue;
    const rx = fg.rx * p.s;
    const ry = fg.ry * p.s;
    if (rx < 12) continue;
    const a = fg.alpha * (dense ? 1.5 : 1) * Math.max(0.25, Math.min(1, (p.f - 80) / 260));
    const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, rx);
    g.addColorStop(0, `rgba(110,148,218,${Math.min(0.42, a * 0.72)})`);
    g.addColorStop(0.6, `rgba(82,118,188,${Math.min(0.28, a * 0.45)})`);
    g.addColorStop(1, 'rgba(82,118,188,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawParcels(ctx, cam, run) {
  for (const fx of run.parcelFx ?? []) {
    const prog = Math.min(1, fx.t / fx.fallTime);
    const altM = (fx.altFt * FT_TO_M) * (1 - prog * prog) + 0.2;
    const p = project(cam, fx.x, altM, fx.z);
    if (!p) continue;
    const sz = Math.max(5, 1.9 * p.s);
    if (prog < 1) {
      // little amber supply crate under a round chute
      ctx.save();
      ctx.fillStyle = 'rgba(235,245,255,0.85)';
      ctx.beginPath();
      ctx.arc(p.x, p.y - sz * 2.2, sz * 1.8, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,30,70,0.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(p.x - sz * 1.8, p.y - sz * 2.2);
      ctx.lineTo(p.x, p.y - sz * 0.9);
      ctx.lineTo(p.x + sz * 1.8, p.y - sz * 2.2);
      ctx.stroke();
      ctx.fillStyle = COLORS.amber;
      ctx.shadowColor = COLORS.amber;
      ctx.shadowBlur = 10;
      ctx.fillRect(p.x - sz * 0.7, p.y - sz * 0.9, sz * 1.4, sz * 1.1);
      ctx.restore();
    } else if (fx.points > 0) {
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.font = `bold ${Math.max(14, Math.min(26, 2.4 * p.s))}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = COLORS.amberBright;
      ctx.shadowColor = COLORS.amber;
      ctx.shadowBlur = 12;
      ctx.fillText(`+${fx.points}`, p.x, p.y - 14);
      ctx.restore();
    }
  }
}

/** Draw the whole world layer for this frame. Call inside beginWorld/restore. */
export function drawTerrain(ctx, cam, state, world, sortie, run, opts = {}) {
  const time = state.time ?? 0;
  drawGround(ctx, cam, world, sortie);

  const targetIce = sortie && sortie.runway === world.iceRunway;
  const targetGravel = sortie && sortie.runway === world.homeStrip;
  drawRunway(ctx, cam, world.homeStrip, time, targetGravel);
  drawRunway(ctx, cam, world.iceRunway, time, targetIce);

  // billboard features sorted far to near
  const items = [];
  for (const tr of world.trees) {
    const s = inFront(cam, tr.x, tr.z, 24, 2100, 1.5);
    if (s) items.push({ f: s.f, kind: 0, obj: tr });
  }
  for (const ice of world.icebergs) {
    const s = inFront(cam, ice.x, ice.z, 26, 2600, 1.6);
    if (s) items.push({ f: s.f, kind: 1, obj: ice });
  }
  for (const st of world.stations) {
    const s = inFront(cam, st.x, st.z, 30, 2600, 1.5);
    if (s) items.push({ f: s.f, kind: 2, obj: st });
  }
  if (sortie && sortie.drops) {
    for (const site of sortie.drops) {
      const s = inFront(cam, site.x, site.z, 20, 1800, 1.5);
      if (s) items.push({ f: s.f, kind: 3, obj: site });
    }
  }
  items.sort((a, b) => b.f - a.f);
  for (const it of items) {
    if (it.kind === 0) drawTree(ctx, cam, it.obj);
    else if (it.kind === 1) drawIceberg(ctx, cam, it.obj, time);
    else if (it.kind === 2) drawStation(ctx, cam, it.obj, time);
    else drawCamp(ctx, cam, it.obj, time);
  }

  if (run) drawParcels(ctx, cam, run);
  drawFog(ctx, cam, world, sortie, time);

  // beacon rings sit above the fog so the next target is always readable
  if (sortie && sortie.rings && run) {
    let targetCircle = null;
    if (run.ringIndex >= 0 && run.ringIndex < sortie.rings.length) {
      const tr = sortie.rings[run.ringIndex];
      const ts = inFront(cam, tr.x, tr.z, 8, 2500, 1.6);
      if (ts) {
        const tc = project(cam, tr.x, tr.alt * FT_TO_M, tr.z);
        if (tc) targetCircle = { x: tc.x, y: tc.y, R: tr.radius * tc.s };
      }
    }
    const showRingTag = opts.showRingTag !== false;
    for (let i = sortie.rings.length - 1; i >= 0; i -= 1) {
      const ring = sortie.rings[i];
      let status = 'future';
      if (i < run.ringIndex) status = 'passed';
      else if (i === run.ringIndex) status = 'next';
      drawRing(ctx, cam, ring, state, status, time, targetCircle, showRingTag);
    }
  }
}
