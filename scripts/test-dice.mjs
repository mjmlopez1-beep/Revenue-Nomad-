/**
 * The tests' random numbers (scripts/dice.mjs): no going round within a million, even at every size a test draws from, the same
 * again from a seed; no script with a generator of its own; and no suite that draws at random without its seed in the log.
 *
 *   node scripts/test-dice.mjs
 */
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { dice, diceInt } from "./dice.mjs";

let passed = 0;
let failed = 0;
const check = (name, ok, got) => {
  ok ? passed++ : failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `: ${JSON.stringify(got)}`}`);
};
const MANY = 1_000_000;
/**
 * Whether the numbers go round within MANY. One number may come twice by chance (a million out of four thousand million); a
 * ring repeats the eight before it as well, so the end is looked for earlier on, eight at a time.
 */
const goesRound = (next) => {
  const xs = Float64Array.from({ length: MANY }, next);
  for (let i = 7; i < MANY - 1; i++) {
    let k = 0;
    while (k < 8 && xs[i - k] === xs[MANY - 1 - k]) k++;
    if (k === 8) return MANY - 1 - i;
  }
  return 0;
};
/** How far from even n sizes come out, over what chance would give (chi-square a degree of freedom: about 1 when fair). */
const uneven = (int, n, draws = 200_000) => {
  const c = Array(n).fill(0);
  for (let i = 0; i < draws; i++) c[int(n)]++;
  return c.reduce((a, x) => a + (x - draws / n) ** 2 / (draws / n), 0) / (n - 1);
};

const SEEDS = [0, 1, 3, 7, 11, 42, 12345, 577146, 20261214, -5, 2 ** 31 - 1];
const round = SEEDS.map((s) => [s, goesRound(dice(s))]).filter(([, r]) => r);
check(`from ${SEEDS.length} seeds, no going round within ${MANY.toLocaleString("en-US")} numbers`, !round.length, round);
const SIZES = [2, 3, 4, 7, 8, 10, 12, 16, 60, 100];
const off = SEEDS.flatMap((s) => SIZES.map((n) => [s, n, uneven(diceInt(s), n)])).filter(([, , u]) => u > 8);
check("each size comes out even: twos, tens and the rest", !off.length, off);
// One number then the next: every pair of ten by ten is as likely.
const pairs = SEEDS.map((s) => ((int) => uneven(() => int(10) * 10 + int(10), 100))(diceInt(s))).filter((u) => u > 3);
check("and no number says what the next one is", !pairs.length, pairs);
check("the same seed gives the same numbers, another seed others", dice(7)() === dice(7)() && dice(7)() !== dice(8)());
check("always from 0 up to 1, 1 left out", ((d) => Array.from({ length: 200_000 }, d).every((x) => x >= 0 && x < 1))(dice(9)));
/** The line the tests had, so this is known to find the fault it is here for. */
const old = (x) => () => (x = (x * 1103515245 + 12345) % 2 ** 31); // dice-ok: what the checks above must catch
check("the old line fails both ways", goesRound(old(12345)) > 0 && uneven(((next) => (n) => next() % n)(old(12345)), 2) > 8);

/** A generator's own numbers, or a value multiplied and cut back into itself. */
const OWN = [/1103515245|\b48271\b|\b16807\b|1664525|22695477|\b69069\b|0x6d2b79f5|0x9e3779b9|\b9301\b/i, /\b(\w+) = \(?\(?\1 \* [\d_]+(?: \+ [\d_]+)?\) %/]; // dice-ok: what is looked for
const lines = readdirSync("scripts", { recursive: true }).map(String).filter((f) => /\.(mts|mjs|ts|js|cjs)$/.test(f) && f !== "dice.mjs")
  .flatMap((f) => readFileSync(`scripts/${f}`, "utf8").split("\n").flatMap((l, i) => (l.includes("dice-ok:") ? [] : [[`${f}:${i + 1}`, l]])));
const own = lines.filter(([, l]) => OWN.some((r) => r.test(l))).map(([at]) => at);
check("no script makes random numbers its own way (use dice or diceInt)", !own.length, own);

const env = { ...process.env };
delete env.MADE_UP_SEED;
const say = (more) => spawnSync(process.execPath, ["--input-type=module", "-e", 'import { seedOf } from "./scripts/dice.mjs"; seedOf("MADE_UP_SEED");'], { encoding: "utf8", env: { ...env, ...more } }).stdout;
check("a suite's seed is said on a line of its own, and is the one given to it", /^seed MADE_UP_SEED=\d+\n$/.test(say({})) && say({ MADE_UP_SEED: "483920" }) === "seed MADE_UP_SEED=483920\n" && say({ MADE_UP_SEED: "0" }) === "seed MADE_UP_SEED=0\n", [say({}), say({ MADE_UP_SEED: "0" })]);
// A made-up name or id may be anything: only what a test does must be repeatable.
const lost = lines.filter(([at, l]) => /^test-/.test(at) && (/Math\.random\(\)(?!\.toString\(36\))/.test(l) || /Date\.now\(\) % 1_?000_?000\b/.test(l))).map(([at]) => at); // dice-ok: what is looked for
check("no suite draws at random without its seed in the log (use dice(seedOf(...)))", !lost.length, lost);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
