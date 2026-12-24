/**
 * The tests' random numbers, the same again from the same seed: the only generator in scripts/ (scripts/test-dice.mjs fails on
 * another). mulberry32, in whole 32-bit steps. The line most tests had before, x * 1103515245 + 12345 in ordinary numbers,
 * passes 2^53 and loses its last digits: it went round after some ten thousand numbers, and its remainder by 2 was 0 nearly
 * every time, so a test that drew "one of ten kinds" hardly ever drew an odd one.
 */

/** Numbers from 0 up to 1. @param {number} seed @returns {() => number} */
export function dice(seed) {
  let x = seed | 0;
  return () => {
    x = (x + 0x6d2b79f5) | 0;
    let t = Math.imul(x ^ (x >>> 15), x | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Whole numbers from 0 up to n, n left out. @param {number} seed @returns {(n: number) => number} */
export function diceInt(seed) {
  const roll = dice(seed);
  return (n) => Math.floor(roll() * n);
}

/**
 * A seed of its own each run, for a test that draws something new every time. It is said in the log on a line of its own, "seed
 * LIST_SEED=483920", which scripts/test-all.sh puts beside the suite's result: with LIST_SEED=483920 set, the suite draws the
 * same again. No test draws at random any other way (scripts/test-dice.mjs): a failure whose seed is lost can't be looked into.
 * @param {string} name @returns {number}
 */
export function seedOf(name) {
  const seed = Number(process.env[name] || Date.now() % 1_000_000);
  console.log(`seed ${name}=${seed}`);
  return seed;
}

/**
 * A number as letters ("aab"), to tell made-up people apart by name: Merlin reads a name by its letters alone (lib/table.ts normName),
 * so "Ana Perf1" and "Ana Perf17" are one name, and a seat under a name two members share is neither's.
 * @param {number} i @returns {string}
 */
export const letters = (i) => [676, 26, 1].map((d) => String.fromCharCode(97 + (Math.floor(i / d) % 26))).join("");
