export function makeRng(seed = 1) {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (lo, hi) => lo + (hi - lo) * f(); f.int = (lo, hi) => Math.floor(f.range(lo, hi + 1)); f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  f.chance = (p) => f() < p; f.gauss = () => Math.sqrt(-2 * Math.log(1 - f())) * Math.cos(6.283185307 * f()); f.fork = (s) => makeRng((seed * 2654435761 + s * 40503) >>> 0);
  return f;
}
