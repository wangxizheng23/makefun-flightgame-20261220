// Aurora Freight: Polar Night — every tuning number and colour in one place.
// The canvas is a fixed 1280x720 logical view; the renderer scales it to the window.

export const VIEW = { width: 1280, height: 720 };
export const STEP = 1 / 60;

/** Perspective camera shared by sky, terrain, plane and HUD guidance. */
export const CAMERA = {
  focal: 540,
  horizonY: 296,
  back: 16,
  up: 5,
  rollFactor: 0.5,
  lag: 3.2,
};

/** Flight model tuning. Speeds in kt, altitudes in ft, vertical speed in ft/min. */
export const FLIGHT = {
  stallSpeed: 70,
  recoverSpeed: 76,
  overspeed: 160,
  maxSpeed: 190,
  maxBank: 36,
  bankRate: 95,
  bankReturn: 62,
  maxPitch: 14,
  pitchRate: 30,
  pitchReturn: 22,
  throttleRate: 46,
  thrust: 26,
  thrustCeiling: 230,
  dragBase: 3.0,
  dragSlope: 0.03,
  brakeDrag: 9,
  stallDrag: 1.6,
  bankBleedStart: 25,
  bankBleed: 0.4,
  gravityPitch: 0.36,
  stallPitch: -13,
  fuelIdle: 0.05,
  fuelFull: 0.36,
  engineDrag: 1.0,
  rolloutDecelGravel: 13,
  rolloutDecelIce: 6.5,
  stopSpeed: 26,
  maxSink: 720,
  landMinSpeed: 52,
  landMaxSpeed: 150,
  alignMax: 20,
  iceSoftSink: 340,
  iceSoftSpeed: 118,
  iceSoftAlign: 14,
  iceSoftCentre: 0.82,
  gravelSoftSink: 330,
  gravelSoftSpeed: 120,
  gravelSoftAlign: 12,
  gravelHardSink: 600,
  gravelHardSpeed: 150,
  ringClipFactor: 1.42,
  ringPassFactor: 0.82,
  scrapeAlt: 85,
  scrapeDamage: 24,
};

export const COLORS = {
  skyTop: '#020412',
  skyMid: '#070c2a',
  skyHorizon: '#141c50',
  skyLow: '#182156',
  auroraTeal: '#3df5c8',
  auroraGreen: '#6dff8f',
  auroraMagenta: '#ff5ecb',
  star: '#eaf3ff',
  moon: '#f6f3e2',
  snow: '#3c5694',
  snowAlt: '#314980',
  snowDark: '#263a6c',
  snowShadow: '#1a2856',
  violet: '#5a4fc4',
  ice: '#c6f3ff',
  iceDark: '#7fcbe8',
  iceGlow: '#5ff2ff',
  water: '#081434',
  waterMid: '#0f2852',
  waterTeal: '#1c7e99',
  pine: '#0c2436',
  pineMid: '#123a4c',
  pineSnow: '#c9e8f7',
  amber: '#ffb52e',
  amberBright: '#ffe09a',
  cyan: '#57f0ff',
  green: '#5dff9a',
  red: '#ff4d5e',
  white: '#f4f8ff',
  muted: '#93a6d8',
  panel: 'rgba(7,11,36,0.8)',
  panelEdge: 'rgba(120,220,255,0.55)',
  ink: '#040718',
};

export const HUD = {
  bigAltX: 34,
  bigSpdX: 34,
  bigHdgX: 1280 - 34,
  bigDigitSize: 86,
  gaugeR: 44,
  clusterY: 652,
  clusterX: [78, 190, 302],
  barX: 386,
  barY: 612,
  barW: 34,
  barH: 96,
};

export const FONT = {
  ui: '"Trebuchet MS", "Segoe UI", Verdana, sans-serif',
  mono: '"Consolas", "Courier New", monospace',
};

export const PALETTE_TERRAIN = ['#3c5694', '#314980', '#2b4074', '#4662a0', '#364f8a', '#283d70'];

/** localStorage key for the best campaign score only. */
export const BEST_KEY = 'aurora-freight-polar-night.best';

export const GRADE_COLORS = { S: '#ffe27a', A: '#6dff9a', B: '#57f0ff', C: '#ffb52e', D: '#ff6b7a' };
