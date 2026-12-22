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
