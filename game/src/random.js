// Seeded randomness: mulberry32 with small helpers. The same seed always yields the same
// terrain scatter, wind phase and aurora drift, so screenshot scenes and tests repeat exactly.

export function createRandom(seed) {
  let state = (seed | 0) + 0x9e3779b9;
  function next() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    next,
    range(min, max) {
      return min + (max - min) * next();
    },
    int(min, max) {
      return Math.floor(min + (max - min + 1) * next());
    },
    pick(list) {
      return list[Math.floor(next() * list.length) % list.length];
    },
    chance(p) {
      return next() < p;
    },
  };
}

/** Cheap deterministic hash of two integers to [0, 1): used for per-cell terrain tints. */
export function hash2(x, y, seed = 1) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth 0..1 noise from a hash, useful for silhouette ridges. */
export function valueNoise(x, seed = 1) {
  const i = Math.floor(x);
  const f = x - i;
  const a = hash2(i, 17, seed);
  const b = hash2(i + 1, 17, seed);
  const s = f * f * (3 - 2 * f);
  return a + (b - a) * s;
}
