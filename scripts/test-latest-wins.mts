/**
 * One build per key at a time, latest wins (lib/viewQueue.ts shared). In process, no server.
 *
 *   npx tsx scripts/test-latest-wins.mts      exits 1 on any failure
 *
 *  - Ten asks on one state: one build, every caller gets it.
 *  - Asks across five writes while a build runs: the running build finishes for its callers, then exactly one more
 *    build starts, on the newest state, and every later caller gets that one (read-your-writes: never older than the
 *    state they asked on).
 *  - Never two builds of one key at the same time; other keys still run side by side.
 *  - A failed build does not block the next.
 */
import { shared, type Flight } from "../lib/viewQueue";

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let version = 0;
const ver = () => version;
const flights = new Map<string, Flight<number>>();
let builds = 0;
let running = new Map<string, number>();
let overlap = 0;
const build = (key: string, ms = 40) => async () => {
  builds++;
  const n = (running.get(key) ?? 0) + 1;
  running.set(key, n);
  if (n > 1) overlap++;
  const v = version;
  await sleep(ms);
  running.set(key, (running.get(key) ?? 1) - 1);
  return v;
};

{
  builds = 0;
  const got = await Promise.all(Array.from({ length: 10 }, () => shared(flights, "a", ver, build("a"))));
  check("ten asks on one state: one build", builds === 1, builds);
  check("every caller gets it", got.every((v) => v === 0), got);
}
{
  builds = 0;
  overlap = 0;
  const asks: { askedOn: number; p: Promise<number> }[] = [];
  asks.push({ askedOn: version, p: shared(flights, "a", ver, build("a", 80)) });
  for (let i = 0; i < 5; i++) {
    await sleep(10);
    version++;
    asks.push({ askedOn: version, p: shared(flights, "a", ver, build("a", 80)) });
  }
  const got = await Promise.all(asks.map((a) => a.p));
  check("asks across five writes during a build: two builds, not six", builds === 2, builds);
  check("never two builds of one key at once", overlap === 0, overlap);
  check("every caller gets a build of the state they asked on or newer", asks.every((a, i) => got[i] >= a.askedOn || i === 0), { got, asked: asks.map((a) => a.askedOn) });
  check("the follow-up build is on the newest state", got[got.length - 1] === version, got);
}
{
  builds = 0;
  overlap = 0;
  const t0 = Date.now();
  await Promise.all([shared(flights, "x", ver, build("x", 60)), shared(flights, "y", ver, build("y", 60))]);
  check("other keys still run side by side", Date.now() - t0 < 110 && builds === 2, Date.now() - t0);
}
{
  const bad = shared(flights, "f", ver, async () => {
    await sleep(20);
    throw new Error("made-up failure");
  });
  version++;
  const next = shared(flights, "f", ver, build("f", 10));
  const failed = await bad.then(() => false, () => true);
  check("a failed build fails its own callers", failed);
  check("and the next build still runs", (await next) === version);
}
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
