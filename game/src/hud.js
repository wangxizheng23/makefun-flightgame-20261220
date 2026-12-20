// Heads-up display for Aurora Freight: Polar Night. Layered so every number reads at a
// glance: compass strip with the next-target diamond, mission banner, timer, huge ALT / SPD /
// HDG digits, score, gauge cluster (airspeed, altimeter, artificial horizon, throttle, fuel,
// hull, cargo), warnings, landing glidepath / speed-band guidance and centre announcements.

import { COLORS, FONT, GRADE_COLORS, HUD, VIEW } from './config.js';
import { headingDelta, headingTo, normalizeHeading, runwayLocal } from './flight.js';

const AMBER = COLORS.amber;
const CYAN = COLORS.cyan;
const GREEN = COLORS.green;
const RED = COLORS.red;

export function fmt(n) {
  return Math.round(n).toLocaleString('en-US');
}

function panel(ctx, x, y, w, h, fill = COLORS.panel, stroke = COLORS.panelEdge, radius = 12) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
}

function glowText(ctx, text, x, y, font, color, align = 'left', glow = 14) {
  ctx.save();
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = color;
  ctx.shadowBlur = glow;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.shadowBlur = 0;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** What the pilot should fly toward next: the next ring, or the runway threshold. */
export function nextTarget(state, sortie, run) {
  if (!run || !sortie) return null;
  if (run.ringIndex < sortie.rings.length && !state.landed) {
    const ring = sortie.rings[run.ringIndex];
    return { x: ring.x, z: ring.z, alt: ring.alt, label: `R${ring.label}`, ring };
  }
  if (sortie.runway && !state.landed) {
    const r = sortie.runway;
    const h = (r.heading * Math.PI) / 180;
    // threshold of the nearer end
    const axisDiff = Math.abs(headingDelta(state.heading, r.heading));
    const dir = axisDiff <= 90 ? 1 : -1;
    return { x: r.x - Math.sin(h) * (r.length / 2) * dir, z: r.z - Math.cos(h) * (r.length / 2) * dir, alt: 0, label: r.short.split(' ')[0], runway: r };
  }
  return null;
}

function drawCompass(ctx, state, target) {
  const x0 = 402;
  const y0 = 12;
  const w = 540;
  const h = 58;
  const cx = x0 + w / 2;
  panel(ctx, x0, y0, w, h, 'rgba(6,10,36,0.82)', 'rgba(94,220,255,0.65)', 12);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x0 + 4, y0 + 3, w - 8, h - 6, 9);
  ctx.clip();
  const ppd = 3.5;
  const hd = state.heading;
  const start = Math.floor((hd - 82) / 10) * 10;
  for (let d = start; d <= hd + 82; d += 10) {
    const delta = headingDelta(hd, normalizeHeading(d));
    const x = cx + delta * ppd;
    if (x < x0 - 10 || x > x0 + w + 10) continue;
    const major = ((d % 30) + 360) % 30 === 0;
    const cardinal = ((d % 90) + 360) % 90 === 0;
    ctx.strokeStyle = cardinal ? AMBER : major ? '#dff3ff' : 'rgba(170,200,240,0.6)';
    ctx.lineWidth = cardinal ? 2.6 : major ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y0 + 4);
    ctx.lineTo(x, y0 + (cardinal ? 14 : major ? 11 : 8));
    ctx.stroke();
    if (cardinal) {
      const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
      const key = ((d % 360) + 360) % 360;
      glowText(ctx, names[key], x, y0 + 51, `900 22px ${FONT.ui}`, AMBER, 'center', 8);
    } else if (major) {
      const key = ((d % 360) + 360) % 360;
      glowText(ctx, String(key).padStart(3, '0'), x, y0 + 50, `bold 15px ${FONT.mono}`, '#bfe4ff', 'center', 0);
    } else {
      const key = ((d % 360) + 360) % 360;
      if (key % 15 === 0) {
        ctx.fillStyle = 'rgba(160,195,235,0.65)';
        ctx.font = `bold 11px ${FONT.mono}`;
        ctx.textAlign = 'center';
        ctx.fillText(String(key), x, y0 + 48);
      }
    }
  }
  ctx.restore();
  // centre pointer
  ctx.fillStyle = CYAN;
  ctx.beginPath();
  ctx.moveTo(cx, y0 + h + 2);
  ctx.lineTo(cx - 10, y0 + h + 15);
  ctx.lineTo(cx + 10, y0 + h + 15);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cx - 1.5, y0 + 2, 3, h - 6);
  // next-target pill riding the upper band of the tape so it never overlaps tick numbers
  if (target) {
    const bearing = headingTo(state.x, state.z, target.x, target.z);
    const delta = headingDelta(hd, bearing);
    const clamped = Math.max(-68, Math.min(68, delta));
    const dx = cx + clamped * ppd;
    ctx.save();
    ctx.font = `900 12px ${FONT.ui}`;
    const pw = Math.max(30, ctx.measureText(target.label).width + 14);
    const ph = 18;
    const py = y0 + 7;
    ctx.shadowColor = AMBER;
    ctx.shadowBlur = 12;
    ctx.fillStyle = AMBER;
    ctx.beginPath();
    ctx.roundRect(dx - pw / 2, py, pw, ph, 5);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#3a2100';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#241300';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(target.label, dx, py + ph / 2 + 0.5);
    ctx.restore();
    if (Math.abs(delta) > 70) {
      ctx.save();
      ctx.fillStyle = AMBER;
      ctx.font = `bold 14px ${FONT.ui}`;
      ctx.textAlign = delta > 0 ? 'right' : 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(delta > 0 ? '▸' : '◂', delta > 0 ? x0 + w - 10 : x0 + 10, y0 + 16);
      ctx.restore();
    }
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function drawBanner(ctx, state, sortie, run) {
  const m = run.mission;
  const num = run.missionIndex + 1;
  const bx = 18;
  const by = 12;
  const bw = 368;
  const bh = 112;
  panel(ctx, bx, by, bw, bh, 'rgba(6,10,36,0.84)', 'rgba(255,181,46,0.7)', 14);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 14);
  ctx.clip();
  ctx.fillStyle = AMBER;
  ctx.fillRect(bx, by, 7, bh);
  glowText(ctx, `SORTIE ${num}/4`, bx + 18, by + 28, `900 17px ${FONT.ui}`, AMBER, 'left', 6);
  ctx.save();
  ctx.font = `900 22px ${FONT.ui}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = '#ffffff';
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(m.name.toUpperCase(), bx + 124, by + 29, bw - 138);
  ctx.shadowBlur = 0;
  ctx.fillText(m.name.toUpperCase(), bx + 124, by + 29, bw - 138);
  ctx.restore();
  // wrap goal across at most three lines, cleanly indented inside the panel
  ctx.font = `bold 14px ${FONT.ui}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#cfe0ff';
  const words = m.goal.split(' ');
  const lines = [];
  let line = '';
  for (const wd of words) {
    const test = line ? `${line} ${wd}` : wd;
    if (ctx.measureText(test).width > bw - 34 && line) {
      lines.push(line);
      line = wd;
    } else line = test;
  }
  if (line) lines.push(line);
  lines.slice(0, 3).forEach((ln, i) => ctx.fillText(ln, bx + 18, by + 56 + i * 20));
  ctx.restore();
}

function drawScore(ctx, run) {
  panel(ctx, 18, 132, 300, 92, 'rgba(6,10,36,0.8)', 'rgba(255,181,46,0.55)', 12);
  glowText(ctx, 'SCORE', 34, 160, `900 20px ${FONT.ui}`, AMBER, 'left', 4);
  glowText(ctx, fmt(run.liveScore), 34, 212, `900 54px ${FONT.mono}`, '#ffe09a', 'left', 16);
  const passed = run.ringsPassed;
  const total = run.sortie.rings.length;
  const label = run.mission.drops.length > 0 ? 'GATES' : 'RINGS';
  glowText(ctx, `${passed}/${total} ${label}`, 304, 160, `bold 15px ${FONT.ui}`, CYAN, 'right', 0);
  const drops = run.mission.drops.length;
  if (drops > 0) glowText(ctx, `DROPS ${run.dropsSupplied}/${drops}`, 304, 210, `bold 15px ${FONT.ui}`, run.dropsSupplied >= drops ? GREEN : AMBER, 'right', 0);
}

function drawTimer(ctx, state, run) {
  const m = run.mission;
  const remaining = Math.max(0, m.timeLimit - run.elapsed);
  const urgent = remaining <= 20;
  panel(ctx, 962, 12, 300, 112, 'rgba(6,10,36,0.84)', urgent ? RED : 'rgba(255,181,46,0.55)', 14);
  glowText(ctx, 'TIME LEFT', 978, 38, `900 18px ${FONT.ui}`, urgent ? RED : AMBER, 'left', 4);
  const remStr = `${Math.ceil(remaining)}`;
  const numFont = `900 48px ${FONT.mono}`;
  glowText(ctx, remStr, 978, 86, numFont, urgent ? RED : '#ffffff', 'left', urgent ? 18 : 8);
  ctx.save();
  ctx.font = numFont;
  const numW = ctx.measureText(remStr).width;
  ctx.restore();
  glowText(ctx, 'SEC', 978 + numW + 10, 86, `bold 18px ${FONT.ui}`, urgent ? RED : '#bfe4ff', 'left', 0);
  ctx.save();
  ctx.font = `bold 14px ${FONT.mono}`;
  ctx.fillStyle = 'rgba(190,215,255,0.85)';
  ctx.textAlign = 'right';
  ctx.fillText(`PAR ${m.parTime}s`, 1246, 38);
  // progress bar of time used, cleanly underneath the readout
  const frac = Math.max(0, Math.min(1, run.elapsed / m.timeLimit));
  ctx.fillStyle = 'rgba(110,140,210,0.35)';
  ctx.beginPath();
  ctx.roundRect(978, 100, 268, 10, 5);
  ctx.fill();
  ctx.fillStyle = urgent ? RED : AMBER;
  if (frac > 0) {
    ctx.beginPath();
    ctx.roundRect(978, 100, Math.max(6, 268 * frac), 10, 5);
    ctx.fill();
  }
  ctx.restore();

  // gust / crosswind strip
  const windActive = Math.abs(state.crosswind) > 4 || state.gust > 2;
  panel(ctx, 962, 132, 300, 62, windActive ? 'rgba(50,26,8,0.82)' : 'rgba(6,10,36,0.72)', windActive ? 'rgba(255,181,46,0.75)' : 'rgba(94,220,255,0.35)', 12);
  glowText(ctx, 'GUST', 978, 170, `900 18px ${FONT.ui}`, windActive ? AMBER : '#7fa6d8', 'left', 4);
  const cw = state.crosswind;
  const side = cw > 0.5 ? 'PUSHING RIGHT ▶' : cw < -0.5 ? '◀ PUSHING LEFT' : 'STEADY';
  glowText(ctx, state.gust > 0.5 ? `+${Math.round(state.gust)} kt` : `${Math.abs(Math.round(cw))} kt`, 1046, 172, `900 24px ${FONT.mono}`, windActive ? '#ffe09a' : '#9fc4f0', 'left', 4);
  glowText(ctx, side, 1246, 170, `bold 14px ${FONT.ui}`, windActive ? AMBER : '#7fa6d8', 'right', 0);
}

function drawBigDigits(ctx, state, run, showVs = true) {
  // ALT block (left)
  panel(ctx, 18, 234, 262, 118, 'rgba(5,10,36,0.82)', 'rgba(87,240,255,0.65)', 14);
  glowText(ctx, 'ALT', 34, 264, `900 24px ${FONT.ui}`, CYAN, 'left', 4);
  glowText(ctx, 'ft', 264, 264, `900 22px ${FONT.ui}`, '#9be6ff', 'right', 0);
  const altStr = String(Math.max(0, Math.round(state.alt)));
  glowText(ctx, altStr, 34, 338, `900 82px ${FONT.mono}`, CYAN, 'left', 18);

  // SPD block (left, below ALT)
  const over = state.overspeed;
  panel(ctx, 18, 358, 262, 118, 'rgba(5,10,36,0.82)', over ? 'rgba(255,77,94,0.8)' : 'rgba(255,181,46,0.65)', 14);
  glowText(ctx, 'SPD', 34, 388, `900 24px ${FONT.ui}`, over ? RED : AMBER, 'left', 4);
  glowText(ctx, 'kt', 264, 388, `900 22px ${FONT.ui}`, '#ffd28a', 'right', 0);
  glowText(ctx, String(Math.round(state.speed)), 34, 462, `900 82px ${FONT.mono}`, over ? RED : AMBER, 'left', 18);

  // HDG block (right)
  panel(ctx, 990, 234, 272, 118, 'rgba(5,10,36,0.82)', 'rgba(93,255,154,0.6)', 14);
  glowText(ctx, 'HDG', 1006, 264, `900 24px ${FONT.ui}`, GREEN, 'left', 4);
  glowText(ctx, 'deg', 1248, 264, `900 22px ${FONT.ui}`, '#a8ffc9', 'right', 0);
  const hdg = String(Math.round(normalizeHeading(state.heading)) % 360).padStart(3, '0');
  glowText(ctx, hdg, 1006, 338, `900 78px ${FONT.mono}`, '#eafff2', 'left', 14);

  // vertical speed block (right, below HDG)
  if (showVs) {
    const vs = Math.round(state.vs / 10) * 10;
    const vsCol = vs < -900 ? RED : vs > 0 ? GREEN : '#cfe0ff';
    panel(ctx, 990, 358, 272, 92, 'rgba(5,10,36,0.78)', 'rgba(120,170,240,0.45)', 14);
    glowText(ctx, 'V/S', 1006, 386, `900 19px ${FONT.ui}`, '#a9c6ff', 'left', 0);
    const vsText = `${vs > 0 ? '+' : ''}${vs}`;
    glowText(ctx, vsText, 1006, 432, `900 40px ${FONT.mono}`, vsCol, 'left', 8);
    glowText(ctx, 'ft/min', 1248, 432, `bold 17px ${FONT.ui}`, '#9bb8e8', 'right', 0);
  }
}

function drawRoundDial(ctx, cx, cy, r, label) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(5,9,32,0.9)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(110,200,250,0.6)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  const g = ctx.createRadialGradient(cx, cy - r * 0.3, 2, cx, cy, r);
  g.addColorStop(0, '#182450');
  g.addColorStop(1, '#080d2a');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
  glowText(ctx, label, cx, cy + r + 18, `900 13px ${FONT.ui}`, '#bfe0ff', 'center', 0);
}

function drawGauges(ctx, state) {
  const y = HUD.clusterY - 14;
  const [ax, alx, hx] = HUD.clusterX;
  const R = 40;
  // --- airspeed dial ---
  drawRoundDial(ctx, ax, y, R, 'AIRSPEED');
  ctx.save();
  ctx.translate(ax, y);
  const a0 = Math.PI * 0.75;
  const a1 = Math.PI * 2.25;
  const ang = (v) => a0 + (a1 - a0) * Math.max(0, Math.min(1, v / 180));
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(130,160,220,0.35)';
  ctx.beginPath();
  ctx.arc(0, 0, R - 7, a0, a1);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(93,255,154,0.9)';
  ctx.beginPath();
  ctx.arc(0, 0, R - 7, ang(70), ang(118));
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,77,94,0.9)';
  ctx.beginPath();
  ctx.arc(0, 0, R - 7, ang(158), ang(180));
  ctx.stroke();
  for (let v = 0; v <= 180; v += 20) {
    const a = ang(v);
    ctx.strokeStyle = '#d7e8ff';
    ctx.lineWidth = v % 60 === 0 ? 2.4 : 1.4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (R - 12), Math.sin(a) * (R - 12));
    ctx.lineTo(Math.cos(a) * (R - 3), Math.sin(a) * (R - 3));
    ctx.stroke();
  }
  const na = ang(state.speed);
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3.5;
  ctx.shadowColor = AMBER;
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.moveTo(-Math.cos(na) * 8, -Math.sin(na) * 8);
  ctx.lineTo(Math.cos(na) * (R - 10), Math.sin(na) * (R - 10));
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#f4f8ff';
  ctx.beginPath();
  ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  glowText(ctx, String(Math.round(state.speed)), ax, y - 14, `900 19px ${FONT.mono}`, '#ffe09a', 'center', 4);

  // --- altimeter dial ---
  drawRoundDial(ctx, alx, y, R, 'ALTIMETER');
  ctx.save();
  ctx.translate(alx, y);
  const aa0 = Math.PI * 0.75;
  const aa1 = Math.PI * 2.25;
  const aalt = (v) => aa0 + (aa1 - aa0) * Math.max(0, Math.min(1, v / 2000));
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(130,160,220,0.35)';
  ctx.beginPath();
  ctx.arc(0, 0, R - 7, aa0, aa1);
  ctx.stroke();
  for (let v = 0; v <= 2000; v += 250) {
    const a = aalt(v);
    ctx.strokeStyle = '#d7e8ff';
    ctx.lineWidth = v % 1000 === 0 ? 2.4 : 1.4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (R - 12), Math.sin(a) * (R - 12));
    ctx.lineTo(Math.cos(a) * (R - 3), Math.sin(a) * (R - 3));
    ctx.stroke();
  }
  const an = aalt(state.alt);
  ctx.strokeStyle = CYAN;
  ctx.lineWidth = 3.5;
  ctx.shadowColor = CYAN;
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.moveTo(-Math.cos(an) * 8, -Math.sin(an) * 8);
  ctx.lineTo(Math.cos(an) * (R - 10), Math.sin(an) * (R - 10));
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#f4f8ff';
  ctx.beginPath();
  ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  glowText(ctx, `${Math.round(state.alt)}`, alx, y - 14, `900 17px ${FONT.mono}`, '#c8f8ff', 'center', 4);

  // --- artificial horizon ---
  drawRoundDial(ctx, hx, y, R, 'HORIZON');
  ctx.save();
  ctx.beginPath();
  ctx.arc(hx, y, R - 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(hx, y);
  ctx.rotate((-state.bank * Math.PI) / 180);
  const off = state.pitch * 2.2;
  ctx.fillStyle = '#0a1240';
  ctx.fillRect(-R * 2, -R * 2, R * 4, R * 2 + off);
  ctx.fillStyle = '#2f6fd0';
  ctx.fillRect(-R * 2, off, R * 4, R * 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-R * 2, off);
  ctx.lineTo(R * 2, off);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 1.2;
  for (const dy of [-18, 18]) {
    ctx.beginPath();
    ctx.moveTo(-14, off + dy);
    ctx.lineTo(14, off + dy);
    ctx.stroke();
  }
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3.2;
  ctx.shadowColor = AMBER;
  ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.moveTo(hx - 20, y);
  ctx.lineTo(hx - 8, y);
  ctx.lineTo(hx - 4, y + 6);
  ctx.lineTo(hx + 4, y + 6);
  ctx.lineTo(hx + 8, y);
  ctx.lineTo(hx + 20, y);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.arc(hx, y, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // --- vertical bars: throttle, fuel, hull, cargo ---
  const bars = [
    { label: 'THR', frac: state.throttle / 100, col: '#ffb52e', text: `${Math.round(state.throttle)}` },
    { label: 'FUEL', frac: state.fuel / Math.max(1, state.fuelStart), col: state.lowFuel || !state.engineOn ? '#ff5b45' : '#57f0ff', text: `${Math.round(state.fuel)}L`, warn: state.lowFuel || !state.engineOn },
    { label: 'HULL', frac: state.hull / 100, col: state.hull < 35 ? '#ff4d5e' : state.hull < 65 ? '#ffb52e' : '#5dff9a', text: `${Math.round(state.hull)}`, warn: state.hull < 35 },
    { label: 'CARGO', frac: state.cargo / 100, col: '#b48bff', text: `${Math.round(state.cargo)}`, warn: state.cargo < 60 },
  ];
  bars.forEach((b, i) => {
    const bx = 364 + i * 54;
    const by = 594;
    const bw = 44;
    const bh = 86;
    panel(ctx, bx, by, bw, bh + 24, 'rgba(5,9,32,0.85)', b.warn ? 'rgba(255,90,90,0.8)' : 'rgba(110,200,250,0.5)', 8);
    ctx.save();
    ctx.fillStyle = 'rgba(120,150,210,0.25)';
    ctx.fillRect(bx + 10, by + 8, bw - 20, bh - 4);
    const fh = Math.max(0, Math.min(1, b.frac)) * (bh - 4);
    const pulse = b.warn ? 0.65 + 0.35 * Math.sin(state.time * 10) : 1;
    ctx.globalAlpha = pulse;
    const bg = ctx.createLinearGradient(0, by + 8, 0, by + 4 + bh);
    bg.addColorStop(0, '#ffffff');
    bg.addColorStop(0.25, b.col);
    bg.addColorStop(1, b.col);
    ctx.fillStyle = bg;
    ctx.shadowColor = b.col;
    ctx.shadowBlur = 8;
    ctx.fillRect(bx + 10, by + 4 + bh - fh, bw - 20, fh);
    ctx.restore();
    ctx.save();
    ctx.fillStyle = '#d7e8ff';
    ctx.font = `900 10px ${FONT.ui}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(b.label, bx + bw / 2, by + bh + 18);
    // tiny value above the bar
    ctx.fillStyle = b.col;
    ctx.font = `bold 12px ${FONT.mono}`;
    ctx.fillText(b.text, bx + bw / 2, by - 6);
    ctx.restore();
  });
}

function warningList(state, run) {
  const w = [];
  if (state.stalled) w.push({ text: 'STALL', color: RED, sub: 'NOSE DOWN · ADD THROTTLE' });
  if (state.overspeed) w.push({ text: 'OVERSPEED', color: AMBER, sub: 'EASE THROTTLE · AIR-BRAKE SPACE' });
  if (!state.engineOn && !state.crashed) w.push({ text: 'ENGINE OUT', color: RED, sub: 'GLIDE TO A RUNWAY' });
  else if (state.lowFuel) w.push({ text: 'LOW FUEL', color: AMBER, sub: 'LEAN THE THROTTLE' });
  if (state.hull < 35 && !state.crashed) w.push({ text: 'HULL CRITICAL', color: RED, sub: 'LAND GENTLY' });
  if (state.onGround && state.landed) {
    if (run && run.sortie && run.ringsPassed < run.sortie.rings.length) {
      const left = run.sortie.rings.length - run.ringsPassed;
      w.push({ text: 'LANDED EARLY', color: AMBER, sub: `${left} ${left === 1 ? 'RING' : 'RINGS'} LEFT · ${state.engineOn ? 'SHIFT TO TAKE OFF · ' : ''}R TO RETRY` });
    } else {
      w.push({ text: 'ROLLOUT', color: GREEN, sub: 'BRAKE WITH SPACE' });
    }
  }
  return w;
}

function drawWarnings(ctx, state, run) {
  const list = warningList(state, run);
  const blink = 0.55 + 0.45 * Math.sin(state.time * 12);
  list.forEach((w, i) => {
    const y = 132 + i * 84;
    ctx.save();
    ctx.globalAlpha = blink;
    panel(ctx, 420, y, 440, 52, 'rgba(40,6,16,0.85)', w.color, 10);
    glowText(ctx, w.text, 640, y + 36, `900 36px ${FONT.ui}`, w.color, 'center', 14);
    ctx.restore();
    if (w.sub) {
      ctx.save();
      ctx.font = `bold 15px ${FONT.ui}`;
      const sw = ctx.measureText(w.sub).width + 24;
      panel(ctx, 640 - sw / 2, y + 54, sw, 22, 'rgba(6,10,36,0.82)', null, 6);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffe6c8';
      ctx.fillText(w.sub, 640, y + 70);
      ctx.restore();
    }
  });
}

function drawGuidance(ctx, state, sortie, run, time) {
  if (!sortie || !sortie.runway || state.landed || state.onGround) return;
  const r = sortie.runway;
  const loc = runwayLocal(state, r);
  const along = r.length / 2 - Math.abs(loc.along);
  const dx = state.x - r.x;
  const dz = state.z - r.z;
  const dist = Math.hypot(dx, dz);
  if (dist > 1800) return;
  const ice = r.type === 'ice';
  const x0 = 814;
  const y0 = 512;
  const w = 448;
  const h = 192;
  panel(ctx, x0, y0, w, h, 'rgba(5,10,34,0.86)', ice ? 'rgba(95,242,255,0.85)' : 'rgba(255,181,46,0.85)', 14);
  ctx.save();
  ctx.font = `900 17px ${FONT.ui}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = ice ? CYAN : AMBER;
  ctx.shadowBlur = 6;
  ctx.fillStyle = ice ? CYAN : AMBER;
  ctx.fillText(`LANDING · ${r.name.toUpperCase()}`, x0 + 16, y0 + 28, w - 122);
  ctx.shadowBlur = 0;
  ctx.fillText(`LANDING · ${r.name.toUpperCase()}`, x0 + 16, y0 + 28, w - 122);
  ctx.restore();
  glowText(ctx, `${Math.round(dist)} m`, x0 + w - 16, y0 + 28, `900 20px ${FONT.mono}`, '#ffffff', 'right', 4);

  // --- glidepath bar (vertical sink scale) ---
  const gx = x0 + 46;
  const gy = y0 + 50;
  const gh = 104;
  const sink = Math.max(0, -state.vs);
  const sinkMax = 800;
  const s2y = (v) => gy + gh * Math.min(1, v / sinkMax);
  const goodTop = ice ? 180 : 150;
  const goodBot = ice ? 330 : 320;
  ctx.save();
  ctx.fillStyle = 'rgba(110,140,210,0.25)';
  ctx.fillRect(gx - 10, gy, 20, gh);
  ctx.fillStyle = 'rgba(93,255,154,0.55)';
  ctx.fillRect(gx - 10, s2y(goodTop), 20, s2y(goodBot) - s2y(goodTop));
  for (let v = 0; v <= sinkMax; v += 200) {
    ctx.strokeStyle = 'rgba(190,220,255,0.5)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(gx - 13, s2y(v));
    ctx.lineTo(gx - 8, s2y(v));
    ctx.stroke();
  }
  const my = s2y(sink);
  const sinkOk = sink >= goodTop && sink <= goodBot;
  ctx.fillStyle = sinkOk ? GREEN : sink > (ice ? 340 : 480) ? RED : AMBER;
  ctx.shadowColor = ctx.fillStyle;
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.moveTo(gx + 24, my);
  ctx.lineTo(gx + 10, my - 8);
  ctx.lineTo(gx + 10, my + 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  glowText(ctx, 'GLIDE', gx, gy - 6, `900 13px ${FONT.ui}`, '#bfe0ff', 'center', 0);
  glowText(ctx, `${Math.round(sink)}`, gx + 34, gy + 46, `900 22px ${FONT.mono}`, sinkOk ? GREEN : AMBER, 'left', 4);
  glowText(ctx, 'fpm sink', gx + 34, gy + 66, `bold 13px ${FONT.ui}`, '#9fb8e8', 'left', 0);
  glowText(ctx, sinkOk ? 'ON GLIDE ✓' : sink < goodTop ? 'TOO FLAT' : 'TOO STEEP', gx + 34, gy + 92, `900 16px ${FONT.ui}`, sinkOk ? GREEN : sink < goodTop ? AMBER : RED, 'left', 0);

  // --- speed band bar (horizontal) ---
  const bx = x0 + 190;
  const by = y0 + 76;
  const bw = 238;
  const bandLo = ice ? 70 : 68;
  const bandHi = ice ? 114 : 120;
  const v2x = (v) => bx + bw * Math.min(1, Math.max(0, v / 160));
  glowText(ctx, 'SPEED BAND', bx, by - 28, `900 14px ${FONT.ui}`, '#bfe0ff', 'left', 0);
  ctx.save();
  ctx.fillStyle = 'rgba(110,140,210,0.28)';
  ctx.fillRect(bx, by, bw, 22);
  ctx.fillStyle = 'rgba(93,255,154,0.65)';
  ctx.fillRect(v2x(bandLo), by, v2x(bandHi) - v2x(bandLo), 22);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(bx, by, bw, 22);
  const spdOk = state.speed >= bandLo && state.speed <= bandHi;
  const sx = v2x(state.speed);
  ctx.strokeStyle = spdOk ? '#ffffff' : RED;
  ctx.lineWidth = 4;
  ctx.shadowColor = spdOk ? GREEN : RED;
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.moveTo(sx, by - 8);
  ctx.lineTo(sx, by + 30);
  ctx.stroke();
  ctx.restore();
  const spdText = spdOk ? 'SPEED OK ✓' : state.speed > bandHi ? 'TOO FAST' : 'TOO SLOW';
  glowText(ctx, `${Math.round(state.speed)} kt`, bx + bw, by + 52, `900 22px ${FONT.mono}`, spdOk ? GREEN : RED, 'right', 4);
  glowText(ctx, spdText, bx, by + 52, `900 17px ${FONT.ui}`, spdOk ? GREEN : RED, 'left', 0);
  glowText(ctx, `band ${bandLo}–${bandHi} kt`, bx, by + 76, `bold 14px ${FONT.mono}`, '#a9c6ff', 'left', 0);

  // alignment line
  const alignOk = loc.diff <= (ice ? 14 : 12);
  glowText(ctx, `ALIGN ${Math.round(loc.diff)}°`, x0 + 16, y0 + h - 14, `900 19px ${FONT.ui}`, alignOk ? GREEN : RED, 'left', 4);
  glowText(ctx, ice ? 'ICE: GENTLE & SLOW OR IT CRACKS' : 'GRAVEL: SHORT STRIP · LAND SLOW', x0 + w - 16, y0 + h - 14, `bold 14px ${FONT.ui}`, ice ? '#9be6ff' : '#ffd28a', 'right', 0);
}

function drawCenterMessages(ctx, state, run, sortie) {
  // centre flight reticle
  ctx.save();
  ctx.strokeStyle = 'rgba(130,235,255,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(640, 388, 16, 0, Math.PI * 2);
  ctx.moveTo(640 - 28, 388);
  ctx.lineTo(640 - 18, 388);
  ctx.moveTo(640 + 18, 388);
  ctx.lineTo(640 + 28, 388);
  ctx.moveTo(640, 388 - 28);
  ctx.lineTo(640, 388 - 18);
  ctx.stroke();
  ctx.restore();

  if (run.message && run.messageTime > 0) {
    const a = Math.min(1, run.messageTime * 1.6);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `900 34px ${FONT.ui}`;
    ctx.textAlign = 'center';
    const tw = ctx.measureText(run.message).width + 44;
    panel(ctx, 640 - tw / 2, 204, tw, 52, 'rgba(6,10,36,0.86)', CYAN, 12);
    glowText(ctx, run.message, 640, 240, `900 32px ${FONT.ui}`, '#d9fffb', 'center', 12);
    ctx.restore();
  }

  // drop prompt when a camp is within release range
  if (sortie && sortie.drops && sortie.drops.length > 0 && !state.onGround) {
    let near = null;
    for (const site of sortie.drops) {
      if (site.supplied) continue;
      const d = Math.hypot(state.x - site.x, state.z - site.z);
      if (d <= 430 && (!near || d < near.d)) near = { site, d };
    }
    if (near) {
      const blink = 0.6 + 0.4 * Math.sin(state.time * 9);
      ctx.save();
      ctx.globalAlpha = blink;
      panel(ctx, 380, 266, 520, 54, 'rgba(46,24,4,0.86)', AMBER, 12);
      glowText(ctx, `PRESS  B  —  DROP PARCEL ON ${near.site.name.toUpperCase()}`, 640, 302, `900 26px ${FONT.ui}`, '#ffdf9a', 'center', 10);
      ctx.restore();
    }
  }
}

/** Draw the flight HUD. `opts.titleMode` shows only ALT/SPD/HDG + gauges/bars for the cover. */
export function drawHud(ctx, state, sortie, run, world, opts = {}) {
  if (!run || !sortie) return;
  const time = state.time ?? 0;
  if (opts.titleMode) {
    drawBigDigits(ctx, state, run, false);
    drawGauges(ctx, state);
    const vg = ctx.createRadialGradient(640, 360, 320, 640, 360, 780);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(2,4,20,0.3)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    return;
  }
  const target = nextTarget(state, sortie, run);
  drawCompass(ctx, state, target);
  drawBanner(ctx, state, sortie, run);
  drawScore(ctx, run);
  drawTimer(ctx, state, run);
  drawBigDigits(ctx, state, run, true);
  drawGauges(ctx, state);
  drawCenterMessages(ctx, state, run, sortie);
  drawWarnings(ctx, state, run);
  if (opts.guidance !== false && sortie.runway && !state.landed && !state.onGround) drawGuidance(ctx, state, sortie, run, time);
  // subtle vignette to push the eye toward the plane and instruments
  const vg = ctx.createRadialGradient(640, 360, 300, 640, 360, 760);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(2,4,20,0.36)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // small corner legend for controls during flight is kept in the pause/title screens
}

export { GRADE_COLORS };
