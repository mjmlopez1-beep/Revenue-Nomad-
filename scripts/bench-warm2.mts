/**
 * How long Warm paths (RN_WARM2) takes and how long it holds the server's one thread, on a made-up world:
 *
 *   PERF_COMPANIES=24000 PERF_ROWS=15000 npx tsx scripts/bench-warm2.mts
 *
 * One member with PERF_ROWS connections, 24 with 600. Each answer cold, then warm, then 25 members at once.
 */
import { rmSync } from "node:fs";
import { makeWorld, productionShape } from "./perf-world.mts";

const w = makeWorld({ companies: Number(process.env.PERF_COMPANIES ?? 24_000) });
productionShape(w);
Object.assign(process.env, w.env("http://127.0.0.1:6170"), { RN_WARM2: process.env.OFF ? "" : "1", RN_STRICT_PASSES: "log" });
/** The longest stretch no other request could have started in, while `f` runs. */
async function held<T>(name: string, f: () => Promise<T>): Promise<T> {
  let max = 0;
  let at = performance.now();
  let on = true;
  const tick = () => {
    const now = performance.now();
    max = Math.max(max, now - at);
    at = now;
    if (on) setImmediate(tick);
  };
  setImmediate(tick);
  const t0 = performance.now();
  const r = await f();
  const ms = performance.now() - t0;
  await new Promise((x) => setImmediate(x));
  on = false;
  console.log(`${name.padEnd(34)} ${String(Math.round(ms)).padStart(6)} ms   thread held ${String(Math.round(max)).padStart(5)} ms at most   ${Math.round(JSON.stringify(r ?? null).length / 1024)} KB`);
  return r;
}
try {
  const P = await import("../lib/paths/index.ts");
  const W = await import("../lib/paths/warm2.ts");
  const Y = await import("../lib/paths/ways.ts");
  await P.importConnections(w.ME.token, w.linkedIn(Number(process.env.PERF_ROWS ?? 15_000), "me"));
  for (const m of w.ACTIVE.slice(1)) await P.importConnections(m.token, w.linkedIn(600, m.id));
  await held("the shared passes, first read", () => P.who(w.ME.token).then(() => 0));
  if (process.env.OLD) await held("today's Warm paths, cold", () => Y.warmView(w.ME.token));
  const h = (await held("home, cold", () => W.w2Home(w.ME.token))) as import("../lib/paths/warm2Core.ts").W2Home;
  await held("home, again", () => W.w2Home(w.ME.token));
  for (const k of ["now", "keep", "find", "meet", "wait"]) await held(`list ${k}`, () => W.w2List(w.ME.token, k, 0));
  await held("map", () => W.w2Map(w.ME.token));
  await held("search, a person", () => W.w2Search(w.ME.token, "Conn"));
  await held("search, a company", () => W.w2Search(w.ME.token, "Perfco 12"));
  const c = [...h.cards, ...h.leadCards].find((x) => x.way);
  if (c) await held("company", () => W.w2Company(w.ME.token, c.co.id));
  if (c?.way) await held("person", () => W.w2Person(w.ME.token, c.way!.who.id));
  await held("25 members at once, home", () => Promise.all(w.ACTIVE.map((m) => W.w2Home(m.token))).then(() => 0));
  await held("25 members at once, again", () => Promise.all(w.ACTIVE.map((m) => W.w2Home(m.token))).then(() => 0));
  console.log(JSON.stringify({ now: h.now, known: h.known, fits: h.fits, locked: h.locked, rows: h.rows.map((r) => [r.k, r.n]) }));
} finally {
  rmSync(w.dir, { recursive: true, force: true });
}
process.exit(0);
