// Every number that shapes how the drought-born fight. Damage is what a normal-difficulty player takes: player.js scales it by difficulty, enemies scale their own health, tempo and numbers.
// Times in seconds, distances in metres, angles in degrees, damage against 100 prana.
//
// An attack runs on one clock, `u`:  0..1 wind-up (the telegraph)   1..2 the blow   2..3 recovery.   Clips are sampled on the same clock, so what you see is what hits.
//   wind     telegraph = tier.telegraph x wind, clamped to 0.45..0.9     live  how long the blow can hurt     rest  recovery (the player's turn)
//   min,max  distance to start from     lunge  metres covered during the blow     turn  how fast it may still turn while winding up (degrees per second) and until which u it tracks
//   shape    arc {reach, arc} | ring {r0, r1, high} | sphere {reach, r}   heights are relative to the feet     link  next blow in a combo and its (shorter) wind-up
//   armour   it cannot be flinched or staggered from u=armour[0] to armour[1]     cost  attack tokens     cool  own cooldown     weight  how often it is picked
export const TIERS = {
  katha:     { telegraph: 0.88, tokens: 1, ranged: 1, gap: 1.30, hp: 0.75, speed: 0.90, recover: 1.30, patience: 2.4, combo: 0.35, stagger: 0.75 },
  kshatriya: { telegraph: 0.64, tokens: 2, ranged: 1, gap: 0.70, hp: 1.00, speed: 1.00, recover: 1.00, patience: 1.3, combo: 0.70, stagger: 1.00 },
  tapas:     { telegraph: 0.47, tokens: 3, ranged: 2, gap: 0.38, hp: 1.25, speed: 1.12, recover: 0.82, patience: 0.6, combo: 0.95, stagger: 1.25 },
};
export const TELEGRAPH_MIN = 0.45, TELEGRAPH_MAX = 0.9, OFFSCREEN_TELEGRAPH = 1.25, OFFSCREEN_WAIT = 1.6;
export const MAX_ACTIVE = 10, GRAVITY = -24, NAV_CELLS = 72; // cells of the walking map laid per tick: an arena of 14 m is ready in about half a second

export const TYPES = {
  husk: {
    model: 'enemy_husk', nameKey: 'enemy.husk', rig: 'humanoid', set: 'Husk', height: 1.72, radius: 0.34, hp: 60, poise: 30, weight: 1,
    walk: 1.15, run: 3.5, accel: 9, turn: 260, ring: [3.4, 4.8], keep: 1.0, sight: 18, fov: 130, hearing: 1, cost: 1, crawl: 0.38, riseTime: 1.9, dieTime: 0.8, crumble: 1.9, staggerTime: 1.9, downTime: 1.0, weapon: 'blade',
    attacks: {
      slash: { clip: 'Husk_Atk_A', wind: 1.0, live: 0.16, rest: 0.75, min: 0, max: 2.3, lunge: 0.6, turn: 260, track: 0.8, shape: { type: 'arc', reach: 2.0, arc: 110, y0: 0.2, y1: 1.9 }, dmg: 11, poise: 16, kind: 'slash', link: null, cool: 0.6, weight: 1 },
      combo: { clip: 'Husk_Atk_B', wind: 1.05, live: 0.15, rest: 0.42, min: 0, max: 2.4, lunge: 0.58, turn: 260, track: 0.8, shape: { type: 'arc', reach: 2.0, arc: 120, y0: 0.2, y1: 1.9 }, dmg: 9, poise: 14, kind: 'slash', link: { id: 'comboEnd', wind: 0.42 }, cool: 2.2, weight: 0.8 },
      comboEnd: { clip: 'Husk_Atk_A', wind: 0.7, live: 0.16, rest: 0.95, min: 0, max: 3, lunge: 0.75, turn: 200, track: 0.6, shape: { type: 'arc', reach: 2.1, arc: 100, y0: 0.2, y1: 2.1 }, dmg: 12, poise: 20, kind: 'slash', link: null, cool: 0, weight: 0 },
      lunge: { clip: 'Husk_Lunge', wind: 1.2, live: 0.34, rest: 1.05, min: 3.0, max: 5.0, lunge: 3.7, turn: 200, track: 0.86, shape: { type: 'arc', reach: 1.8, arc: 70, y0: 0.2, y1: 1.8 }, dmg: 16, poise: 26, kind: 'pierce', link: null, cool: 5, weight: 1.1 },
      crawlSwipe: { clip: 'Husk_CrawlAtk', wind: 1.1, live: 0.16, rest: 0.9, min: 0, max: 1.55, lunge: 0.35, turn: 120, track: 0.7, shape: { type: 'arc', reach: 1.5, arc: 90, y0: 0, y1: 0.8 }, dmg: 7, poise: 8, kind: 'slash', link: null, cool: 0.8, weight: 0 },
    },
  },
  brute: {
    model: 'enemy_brute', nameKey: 'enemy.brute', rig: 'humanoid', set: 'Brute', height: 2.6, radius: 0.72, hp: 330, poise: 100, weight: 3,
    walk: 1.25, run: 2.5, accel: 5, turn: 120, ring: [4.6, 6.2], keep: 1.7, sight: 22, fov: 120, hearing: 0.8, cost: 2, crawl: 0, riseTime: 2.6, dieTime: 2.1, crumble: 2.8, staggerTime: 3.4, downTime: 1.6, weapon: 'gada',
    attacks: {
      slam: { clip: 'Brute_Slam', wind: 1.4, live: 0.14, rest: 1.35, min: 0, max: 3.6, lunge: 0.8, turn: 110, track: 0.82, shape: { type: 'sphere', reach: 2.1, r: 1.55, y0: -0.5, y1: 1.6 }, dmg: 30, poise: 75, kind: 'blunt', armour: [0.25, 2.1], cost: 2, link: null, cool: 2.5, weight: 1.2, shock: { r: 7, speed: 11, dmg: 13, high: 0.45, poise: 25 }, unblockable: true },
      sweep: { clip: 'Brute_Sweep', wind: 1.2, live: 0.26, rest: 1.0, min: 0, max: 3.4, lunge: 1.1, turn: 130, track: 0.7, shape: { type: 'arc', reach: 3.3, arc: 230, y0: 0.2, y1: 2.0 }, dmg: 22, poise: 45, kind: 'blunt', armour: [0.35, 2], cost: 2, link: null, cool: 1.2, weight: 1 },
      charge: { clip: 'Brute_Charge', wind: 1.4, live: 1.9, rest: 1.1, min: 6, max: 15, lunge: 0, turn: 140, track: 0.95, shape: { type: 'arc', reach: 1.7, arc: 120, y0: 0, y1: 2.2 }, dmg: 28, poise: 70, kind: 'blunt', armour: [0.2, 2], cost: 2, link: null, cool: 9, weight: 2.2, charge: { speed: 8.6, steer: 38, past: 3.5, stun: 3.2, hurt: 60 }, unblockable: true },
    },
  },
  spitter: {
    model: 'enemy_spitter', nameKey: 'enemy.spitter', rig: 'serpent', set: 'Spitter', height: 1.45, radius: 0.34, hp: 46, poise: 20, weight: 0.9, length: 3,
    walk: 1.7, run: 4.0, accel: 7, turn: 200, ring: [8.5, 12], keep: 6, sight: 24, fov: 200, hearing: 1.3, cost: 1, crawl: 0, riseTime: 1.5, dieTime: 0.9, crumble: 1.8, staggerTime: 2.0, downTime: 0.9, weapon: null,
    attacks: {
      spit: { clip: 'Spit', wind: 1.35, live: 0.1, rest: 0.8, min: 3.6, max: 17, lunge: 0, turn: 260, track: 0.96, shape: null, dmg: 13, poise: 18, kind: 'pierce', ranged: true, link: null, cool: 2.6, weight: 1, glob: { speed: 10.5, r: 0.24, splash: 1.25, splashDmg: 7 } },
      bite: { clip: 'Bite', wind: 1.0, live: 0.13, rest: 0.95, min: 0, max: 2.3, lunge: 0.5, turn: 260, track: 0.8, shape: { type: 'arc', reach: 2.2, arc: 60, y0: 0, y1: 1.7 }, dmg: 12, poise: 14, kind: 'pierce', link: null, cool: 1.8, weight: 1 },
    },
  },
};
export const ELITE = { hp: 1.6, poise: 1.4, dmg: 1.15, scale: 1.07, ember: 1.6 };
/** How far each noise carries (metres) for ears of 1. */
export const NOISE = { 'player:step': 3.2, 'player:land': 8, 'player:attack': 7, 'player:dodge': 4, 'player:jump': 4, 'vajra:stick': 13, 'vajra:throw': 6, 'combat:hit': 13, 'player:parry': 14, 'astra:cast': 22 };
/** Damage multipliers by element (read by combat.js). Baked clay barely minds fire; dry snakeskin does. Wet clay goes soft: combat adds conduction, agent.js slows it and strips its armour. */
export const RESIST = { husk: { fire: 0.85, water: 1.2 }, brute: { fire: 0.7, water: 1.15 }, spitter: { fire: 1.35, water: 0.9 } };
export const telegraphTime = (tier, atk, offscreen = false) => Math.min(TELEGRAPH_MAX, Math.max(TELEGRAPH_MIN, tier.telegraph * atk.wind * (offscreen ? OFFSCREEN_TELEGRAPH : 1)));
