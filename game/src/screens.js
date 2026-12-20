// Full-screen interface panels for Aurora Freight: Polar Night — title, sortie briefing,
// pause, sortie debrief, campaign victory and crash/fail. Each draws over the live world and
// registers clickable buttons (id + logical 1280x720 rect) for mouse and keyboard confirm.

import { COLORS, FONT, GRADE_COLORS, VIEW } from './config.js';
import { MISSIONS, campaignGrade } from './missions.js';
import { fmt } from './hud.js';

const AMBER = COLORS.amber;
const CYAN = COLORS.cyan;
const GREEN = COLORS.green;
const RED = COLORS.red;

function panel(ctx, x, y, w, h, fill = 'rgba(6,10,36,0.9)', stroke = COLORS.panelEdge, radius = 18, lineWidth = 2.5) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
  ctx.restore();
}

function text(ctx, str, x, y, font, color, align = 'left', glow = 0, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  if (glow > 0) {
    ctx.shadowColor = color;
    ctx.shadowBlur = glow;
  }
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  ctx.restore();
}

function wrapLines(ctx, str, maxWidth, font) {
  ctx.save();
  ctx.font = font;
  const words = str.split(' ');
  const lines = [];
  let line = '';
  for (const wd of words) {
    const test = line ? `${line} ${wd}` : wd;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = wd;
    } else line = test;
  }
  if (line) lines.push(line);
  ctx.restore();
  return lines;
}

function addButton(buttons, id, x, y, w, h, label, primary = true) {
  buttons.push({ id, x, y, w, h, label, primary });
}

export function buttonAt(buttons, x, y) {
  for (let i = buttons.length - 1; i >= 0; i -= 1) {
    const b = buttons[i];
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
  }
  return null;
}

function drawButton(ctx, b, pulse = 1) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, 12);
  if (b.primary) {
    const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
    g.addColorStop(0, '#ffd06a');
    g.addColorStop(1, '#ff9f1c');
    ctx.fillStyle = g;
    ctx.shadowColor = AMBER;
    ctx.shadowBlur = 18 * pulse;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#fff0c8';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#261500';
    ctx.font = `900 ${Math.round(b.h * 0.42)}px ${FONT.ui}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
  } else {
    ctx.fillStyle = 'rgba(8,14,44,0.88)';
    ctx.fill();
    ctx.strokeStyle = CYAN;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#d6f8ff';
    ctx.font = `900 ${Math.round(b.h * 0.4)}px ${FONT.ui}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
  }
  ctx.restore();
}

function drawDiamondDivider(ctx, cx, y, half = 180) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,181,46,0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - half, y);
  ctx.lineTo(cx - 12, y);
  ctx.moveTo(cx + 12, y);
  ctx.lineTo(cx + half, y);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(cx, y - 8);
  ctx.lineTo(cx + 9, y);
  ctx.lineTo(cx, y + 8);
  ctx.lineTo(cx - 9, y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function gradeBadge(ctx, grade, cx, cy, r, label = 'GRADE') {
  const col = GRADE_COLORS[grade] ?? '#ffffff';
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(6,10,36,0.92)';
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = col;
  ctx.shadowColor = col;
  ctx.shadowBlur = 24;
  ctx.stroke();
  ctx.restore();
  text(ctx, grade, cx, cy + r * 0.38, `900 ${Math.round(r * 1.25)}px ${FONT.ui}`, col, 'center', 18);
  if (label) text(ctx, label, cx, cy + r + 26, `900 16px ${FONT.ui}`, '#bfe0ff', 'center', 0);
}

function controlsCard(ctx, x, y, w) {
  const rows = [
    ['◀ ▶ / A D', 'bank & turn'],
    ['▲ ▼ / W S', 'climb / dive'],
    ['SHIFT / CTRL', 'throttle'],
    ['SPACE', 'air-brake'],
    ['B', 'drop parcel'],
    ['P / M', 'pause / mute'],
  ];
  const h = 24 + rows.length * 22;
  panel(ctx, x, y, w, h, 'rgba(6,10,36,0.84)', 'rgba(120,180,245,0.55)', 12, 2);
  rows.forEach(([k, v], i) => {
    text(ctx, k, x + 14, y + 25 + i * 22, `900 14px ${FONT.mono}`, '#ffe09a', 'left');
    text(ctx, v, x + w - 14, y + 25 + i * 22, `bold 14px ${FONT.ui}`, '#cfe0ff', 'right');
  });
}

// ------------------------------------------------------------------ title

export function drawTitle(ctx, game, buttons) {
  const time = game.time ?? 0;
  const pulse = 0.75 + 0.25 * Math.sin(time * 4);

  // compact upper-centre title card so the aurora, glowing ring, plane and runway shine clearly
  panel(ctx, 310, 22, 660, 152, 'rgba(4,7,28,0.72)', 'rgba(255,181,46,0.78)', 18, 2.5);
  text(ctx, 'AURORA FREIGHT', 640, 88, `900 66px ${FONT.ui}`, '#fff4dc', 'center', 20);
  text(ctx, 'P O L A R   N I G H T', 640, 122, `900 24px ${FONT.ui}`, AMBER, 'center', 10);
  drawDiamondDivider(ctx, 640, 136, 200);
  text(ctx, 'Night cargo runs under the aurora — four sorties, one bush plane', 640, 160, `bold 17px ${FONT.ui}`, '#cfe6ff', 'center', 0, 0.95);

  addButton(buttons, 'start', 640 - 172, 188, 344, 50, 'START CAMPAIGN  ▶', true);
  const startBtn = buttons[buttons.length - 1];
  drawButton(ctx, startBtn, pulse);
  ctx.save();
  ctx.font = `bold 14px ${FONT.ui}`;
  ctx.textAlign = 'center';
  const hint = 'or click here · ENTER';
  const hw = ctx.measureText(hint).width + 20;
  panel(ctx, 640 - hw / 2, 245, hw, 22, 'rgba(4,7,28,0.68)', null, 6, 0);
  text(ctx, hint, 640, 261, `bold 14px ${FONT.ui}`, '#ffe9c0', 'center', 0, 0.95);
  ctx.restore();

  // clean controls card (bottom-right, clear of HDG, bars and plane)
  controlsCard(ctx, 966, 536, 296);
}

// ------------------------------------------------------------------ briefing

export function drawBriefing(ctx, game, buttons) {
  const run = game.run;
  const m = run.mission;
  const idx = run.missionIndex;
  const time = game.time ?? 0;
  ctx.fillStyle = 'rgba(3,6,24,0.68)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  const x = 200;
  const y = 72;
  const w = 880;
  const h = 576;
  panel(ctx, x, y, w, h, 'rgba(6,10,38,0.93)', 'rgba(255,181,46,0.8)', 22, 3);
  ctx.fillStyle = AMBER;
  ctx.fillRect(x, y, w, 8);

  text(ctx, `SORTIE ${idx + 1} OF 4  ·  BRIEFING`, x + 44, y + 52, `900 22px ${FONT.ui}`, AMBER, 'left', 6);
  text(ctx, m.name.toUpperCase(), x + 44, y + 128, `900 66px ${FONT.ui}`, '#ffffff', 'left', 16);
  text(ctx, m.tagline, x + 46, y + 164, `bold 23px ${FONT.ui}`, CYAN, 'left', 4);

  // goal box
  panel(ctx, x + 40, y + 186, w - 80, 76, 'rgba(16,26,72,0.85)', 'rgba(87,240,255,0.55)', 12, 2);
  text(ctx, 'GOAL', x + 58, y + 214, `900 16px ${FONT.ui}`, CYAN, 'left', 4);
  const goalLines = wrapLines(ctx, m.goal, w - 150, `bold 20px ${FONT.ui}`);
  goalLines.slice(0, 2).forEach((ln, i) => text(ctx, ln, x + 58, y + 242 + i * 22, `bold 19px ${FONT.ui}`, '#eef6ff', 'left'));

  // briefing paragraph
  const paraFont = `18px ${FONT.ui}`;
  const lines = wrapLines(ctx, m.briefing, w - 110, paraFont);
  lines.slice(0, 4).forEach((ln, i) => text(ctx, ln, x + 46, y + 298 + i * 26, paraFont, '#c9dbfb', 'left'));

  // stat tiles
  const stats = [
    ['PAR TIME', `${m.parTime}s`],
    ['HARD LIMIT', `${m.timeLimit}s`],
    ['FUEL', `${m.fuel} L`],
    ['WIND', `${m.wind.kt} kt${m.wind.gust > 0.3 ? ' GUSTING' : ''}`],
    [m.land ? 'LAND ON' : 'TARGETS', m.land ? (m.land === 'ice' ? 'ICE RUNWAY' : 'GRAVEL STRIP') : `${m.rings.length} ${m.drops.length ? 'GATES' : 'RINGS'}`],
  ];
  const tw = (w - 80 - 4 * 10) / 5;
  stats.forEach(([label, val], i) => {
    const tx = x + 40 + i * (tw + 10);
    const ty = y + 400;
    panel(ctx, tx, ty, tw, 64, 'rgba(14,22,64,0.85)', 'rgba(110,180,240,0.45)', 10, 2);
    text(ctx, label, tx + tw / 2, ty + 22, `900 13px ${FONT.ui}`, '#8fb4e8', 'center');
    text(ctx, val, tx + tw / 2, ty + 50, `900 21px ${FONT.ui}`, '#ffe09a', 'center', 4);
  });

  // controls reminder
  text(ctx, '◀ ▶ bank   ▲ ▼ pitch   SHIFT / CTRL throttle   SPACE air-brake   B drop parcel   P pause   M mute', x + w / 2, y + 496, `bold 16px ${FONT.ui}`, '#a8c6f2', 'center');

  addButton(buttons, 'takeoff', x + w / 2 - 190, y + 512, 380, 50, `TAKE OFF  ▶  (ENTER)`, true);
  drawButton(ctx, buttons[buttons.length - 1], 0.8 + 0.2 * Math.sin(time * 4));
}

// ------------------------------------------------------------------ pause

export function drawPause(ctx, game, buttons) {
  ctx.fillStyle = 'rgba(3,6,24,0.66)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const x = 360;
  const y = 122;
  const w = 560;
  const h = 476;
  panel(ctx, x, y, w, h, 'rgba(6,10,38,0.94)', 'rgba(87,240,255,0.8)', 22, 3);
  text(ctx, 'PAUSED', 640, y + 78, `900 62px ${FONT.ui}`, '#ffffff', 'center', 16);
  text(ctx, `Sortie ${game.run.missionIndex + 1} · ${game.run.mission.name}`, 640, y + 114, `bold 20px ${FONT.ui}`, AMBER, 'center');
  controlsCard(ctx, x + 50, y + 134, w - 100);
  addButton(buttons, 'resume', 640 - 200, y + 312, 400, 52, 'RESUME  ▶  (ENTER / P)', true);
  drawButton(ctx, buttons[0], 1);
  addButton(buttons, 'restart-sortie', 640 - 200, y + 374, 400, 46, 'RETRY SORTIE  (R)', false);
  drawButton(ctx, buttons[1], 1);
  text(ctx, game.audioMuted ? 'SOUND: MUTED (M)' : 'SOUND: ON (M)', 640, y + h - 18, `bold 15px ${FONT.ui}`, '#9fb8e8', 'center');
}

// ------------------------------------------------------------------ debrief

export function drawDebrief(ctx, game, buttons) {
  const run = game.run;
  const res = run.result;
  const m = run.mission;
  if (!res) return;
  // keep the snowfield visible around the panel
  const vg = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  vg.addColorStop(0, 'rgba(3,6,24,0.42)');
  vg.addColorStop(0.5, 'rgba(3,6,24,0.3)');
  vg.addColorStop(1, 'rgba(3,6,24,0.55)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  const x = 250;
  const y = 56;
  const w = 780;
  const h = 608;
  panel(ctx, x, y, w, h, 'rgba(6,10,38,0.92)', 'rgba(93,255,154,0.8)', 22, 3);
  ctx.fillStyle = GREEN;
  ctx.fillRect(x, y, w, 8);

  text(ctx, game.run.missionIndex === MISSIONS.length - 1 && game.campaignComplete ? 'SORTIE COMPLETE · FINAL' : 'SORTIE COMPLETE', x + 40, y + 50, `900 22px ${FONT.ui}`, GREEN, 'left', 8);
  text(ctx, `SORTIE ${run.missionIndex + 1} · ${m.name.toUpperCase()}`, x + 40, y + 92, `900 34px ${FONT.ui}`, '#ffffff', 'left', 8);
  const chips = [];
  chips.push(`${Math.floor(run.elapsed)}s elapsed`);
  chips.push(`fuel ${Math.round(run.fuelLeft)}L`);
  if (run.landed) chips.push(`landing ${run.landingQuality}/100`);
  chips.push(`hull ${Math.round(run.hull)}%`);
  text(ctx, chips.join('  ·  '), x + 40, y + 122, `bold 17px ${FONT.mono}`, '#a9c8f2', 'left');

  // score breakdown rows
  let ry = y + 152;
  const rowW = w - 260;
  for (let i = 0; i < res.breakdown.length; i += 1) {
    const row = res.breakdown[i];
    const ryRow = ry + i * 46;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(22,34,86,0.55)' : 'rgba(14,22,62,0.4)';
    ctx.fillRect(x + 34, ryRow, rowW, 40);
    text(ctx, row.label, x + 50, ryRow + 27, `900 19px ${FONT.ui}`, '#d7e8ff', 'left');
    if (row.detail) text(ctx, row.detail, x + 290, ryRow + 26, `15px ${FONT.mono}`, '#93b4e6', 'left');
    text(ctx, `+${fmt(row.value)}`, x + 34 + rowW - 18, ryRow + 28, `900 25px ${FONT.mono}`, '#ffe09a', 'right', 4);
  }
  const totalY = ry + res.breakdown.length * 46 + 16;
  ctx.fillStyle = 'rgba(255,181,46,0.18)';
  ctx.fillRect(x + 34, totalY, rowW, 62);
  ctx.strokeStyle = 'rgba(255,181,46,0.8)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(x + 34, totalY, rowW, 62);
  text(ctx, 'TOTAL SCORE', x + 52, totalY + 41, `900 25px ${FONT.ui}`, AMBER, 'left', 4);
  text(ctx, fmt(res.total), x + 20 + rowW + 12, totalY + 48, `900 48px ${FONT.mono}`, '#fff2cf', 'right', 14);

  // grade badge right
  gradeBadge(ctx, res.grade, x + w - 110, y + 250, 70, 'SORTIE GRADE');
  text(ctx, `${Math.round(res.ratio * 100)}%`, x + w - 110, y + 372, `900 23px ${FONT.mono}`, '#cfe6ff', 'center');
  text(ctx, 'of sortie max', x + w - 110, y + 396, `bold 14px ${FONT.ui}`, '#8fb4e8', 'center');
  if (run.mission.drops.length > 0) {
    const drops = run.dropResults;
    const dropTxt = drops.length === 0 ? 'no parcels dropped' : drops.map((d) => `${d.site}: ${d.distance}m +${d.points}`).join('\n');
    const dl = dropTxt.split('\n');
    dl.forEach((ln, i) => text(ctx, ln, x + w - 110, y + 436 + i * 20, `bold 14px ${FONT.mono}`, '#ffd28a', 'center'));
  }

  const nextBtn = run.missionIndex < MISSIONS.length - 1;
  const by = y + h - 78;
  addButton(buttons, nextBtn ? 'next-sortie' : 'victory', x + w / 2 - 200, by, 400, 52, nextBtn ? 'NEXT SORTIE  ▶  (ENTER)' : 'SEE CAMPAIGN RESULT  ▶  (ENTER)', true);
  drawButton(ctx, buttons[buttons.length - 1], 0.85 + 0.15 * Math.sin((game.time ?? 0) * 4));
}

// ------------------------------------------------------------------ victory

export function drawVictory(ctx, game, buttons) {
  ctx.fillStyle = 'rgba(3,6,26,0.74)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const camp = game.campaign;
  const x = 250;
  const y = 54;
  const w = 780;
  const h = 612;
  panel(ctx, x, y, w, h, 'rgba(6,10,38,0.94)', 'rgba(255,200,90,0.9)', 22, 3);
  ctx.fillStyle = AMBER;
  ctx.fillRect(x, y, w, 8);
  text(ctx, 'CAMPAIGN COMPLETE', 640, y + 74, `900 58px ${FONT.ui}`, '#fff2cf', 'center', 20);
  text(ctx, 'AURORA FREIGHT · POLAR NIGHT — every sortie flown home', 640, y + 108, `bold 21px ${FONT.ui}`, AMBER, 'center', 4);
  drawDiamondDivider(ctx, 640, y + 130, 260);

  // per-sortie rows
  const rows = camp.results;
  rows.forEach((r, i) => {
    const ry = y + 152 + i * 60;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(22,34,86,0.6)' : 'rgba(14,22,62,0.45)';
    ctx.fillRect(x + 60, ry, 450, 50);
    text(ctx, `${i + 1}`, x + 82, ry + 35, `900 24px ${FONT.mono}`, '#8fb4e8', 'center');
    text(ctx, r.name.toUpperCase(), x + 112, ry + 34, `900 23px ${FONT.ui}`, '#eef6ff', 'left');
    text(ctx, fmt(r.score), x + 496, ry + 35, `900 28px ${FONT.mono}`, '#ffe09a', 'right', 4);
    const col = GRADE_COLORS[r.grade] ?? '#ffffff';
    text(ctx, r.grade, x + 540, ry + 36, `900 32px ${FONT.ui}`, col, 'center', 8);
  });

  // totals block
  const ty = y + 402;
  panel(ctx, x + 60, ty, 450, 96, 'rgba(255,181,46,0.16)', 'rgba(255,181,46,0.8)', 12, 2.5);
  text(ctx, 'CAMPAIGN SCORE', x + 82, ty + 32, `900 18px ${FONT.ui}`, AMBER, 'left', 4);
  if (camp.newBest) {
    text(ctx, 'NEW BEST SCORE!', x + 82, ty + 59, `900 17px ${FONT.ui}`, GREEN, 'left', 6);
  } else {
    text(ctx, 'BEST', x + 82, ty + 59, `bold 15px ${FONT.ui}`, '#9fb8e8', 'left');
    text(ctx, fmt(game.best || 0), x + 132, ty + 59, `bold 17px ${FONT.mono}`, '#ffe09a', 'left');
  }
  text(ctx, `PAR MAX ${fmt(camp.maxTotal)}`, x + 82, ty + 82, `bold 14px ${FONT.ui}`, '#9fb8e8', 'left');
  text(ctx, fmt(camp.total), x + 496, ty + 66, `900 48px ${FONT.mono}`, '#fff2cf', 'right', 14);

  gradeBadge(ctx, camp.grade, x + w - 120, y + 230, 78, 'CAMPAIGN GRADE');
  text(ctx, `${Math.round((camp.total / Math.max(1, camp.maxTotal)) * 100)}%`, x + w - 120, y + 360, `900 25px ${FONT.mono}`, '#cfe6ff', 'center');
  text(ctx, 'of maximum', x + w - 120, y + 384, `bold 15px ${FONT.ui}`, '#8fb4e8', 'center');

  addButton(buttons, 'fly-again', 640 - 190, y + h - 78, 380, 52, 'FLY AGAIN  ▶  (ENTER)', true);
  drawButton(ctx, buttons[buttons.length - 1], 0.85 + 0.15 * Math.sin((game.time ?? 0) * 4));
}

// ------------------------------------------------------------------ crash / fail

export function drawCrash(ctx, game, buttons) {
  const run = game.run;
  const reason = run.failReason;
  ctx.fillStyle = 'rgba(24,3,10,0.68)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const x = 300;
  const y = 118;
  const w = 680;
  const h = 462;
  panel(ctx, x, y, w, h, 'rgba(20,6,18,0.92)', 'rgba(255,77,94,0.9)', 22, 3.5);
  ctx.fillStyle = RED;
  ctx.fillRect(x, y, w, 8);

  const bigWord = reason === 'icebreak' ? 'ICE BROKE THROUGH' : reason === 'timeout' ? 'TIME EXPIRED' : 'CRASHED';
  text(ctx, bigWord, 640, y + 102, `900 ${bigWord.length > 14 ? 54 : 76}px ${FONT.ui}`, RED, 'center', 22);
  text(ctx, run.failTitle && run.failTitle !== bigWord ? run.failTitle : `SORTIE ${run.missionIndex + 1} · ${run.mission.name.toUpperCase()}`, 640, y + 146, `900 24px ${FONT.ui}`, '#ffd0d6', 'center');

  const lines = wrapLines(ctx, run.failDetail || 'The sortie is over.', w - 120, `bold 21px ${FONT.ui}`);
  lines.slice(0, 3).forEach((ln, i) => text(ctx, ln, 640, y + 194 + i * 28, `bold 20px ${FONT.ui}`, '#ffe6ea', 'center'));

  // quick progress summary
  const cleared = `${run.ringsPassed} / ${run.sortie.rings.length} ${run.mission.drops.length > 0 ? 'gates' : 'rings'}  ·  ${Math.floor(run.elapsed)}s flown`;
  text(ctx, cleared, 640, y + 292, `900 21px ${FONT.mono}`, '#ffb3bd', 'center');

  addButton(buttons, 'retry-sortie', 640 - 190, y + 324, 380, 52, 'RETRY SORTIE  ▶  (ENTER)', true);
  drawButton(ctx, buttons[buttons.length - 1], 0.85 + 0.15 * Math.sin((game.time ?? 0) * 5));
  addButton(buttons, 'restart-campaign', 640 - 190, y + 386, 380, 46, 'RESTART CAMPAIGN  (R)', false);
  drawButton(ctx, buttons[buttons.length - 1], 1);
  text(ctx, run.missionIndex > 0 ? 'R also restarts the whole campaign from sortie 1' : 'Good luck, pilot.', 640, y + h - 12, `bold 14px ${FONT.ui}`, '#e0a0aa', 'center');
}

export { campaignGrade };
