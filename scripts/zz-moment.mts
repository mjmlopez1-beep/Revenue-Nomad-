/**
 * The slow moment of 22:45:51 on the live app, again: an admin with a full account comes back, nothing of theirs is kept, nine
 * reads land together while a save is written. Through the route handlers, in process. Usage (in a tree): npx tsx moment.mts <world> [--why]
 */
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import path from "node:path";
import { ROOT, has, holdWords, profiled, watch } from "./zz-momworld.mts";
const wd = process.argv[2];
const meta = JSON.parse(readFileSync(path.join(wd, "meta.json"), "utf8"));
const own = `${wd}-${process.pid}`;
cpSync(path.join(wd, "data"), own, { recursive: true });
process.once("exit", () => rmSync(own, { recursive: true, force: true }));
Object.assign(process.env, meta.env, { RN_DATA_DIR: own, RN_WORKFLOWS: "off", RN_WARM2: "1", RN_PODS: "1", RN_SLOW_SECTION_MS: "250", ...(process.env.STRICT ? { RN_PASS_STALE_MIN_MS: "1000000" } : {}), RN_PAGE_WAIT_MS: "1000000000", RN_KEPT_CHECK_MS: process.env.RN_KEPT_CHECK_MS ?? "1" });
const RD = Date; let now = meta.at;
globalThis.Date = class extends RD { constructor(...a: []) { super(...((a.length ? a : [now]) as [])); } static now() { return now; } } as DateConstructor;
let rn = 7; Math.random = () => ((rn = (rn * 16807) % 2147483647), rn / 2147483647);
globalThis.fetch = (async () => { throw new Error("no network here"); }) as typeof fetch;
const L = (x: string) => import(path.join(ROOT, x));
const T = await L("lib/table.ts");
const Sl = await L("lib/slow.ts");
const Sch = await L("lib/schedule.ts");
const { NextRequest } = await import(path.join(ROOT, "node_modules/next/server.js"));
Sch.jobsRuntime.look = { since: Infinity, on: "held", run: new Promise(() => {}) };
const mods: Record<string, { GET: (q: unknown) => Promise<Response> }> = {};
for (const r of ["table", "paths", "activity"]) mods[r] = await L(`app/api/${r}/route.ts`);
const get = async (m: { token: string }, at: string) => {
  const t0 = performance.now();
  const u = new URL("http://127.0.0.1:5999/api/" + at);
  const res = await mods[u.pathname.slice(5)].GET(new NextRequest(u, { headers: { cookie: `rn_table=${m.token}`, "x-forwarded-for": "10.1.1.7", ...(at.includes("compact=2") ? { "accept-encoding": "gzip" } : {}) } }));
  let b = Buffer.from(await res.arrayBuffer());
  if (res.headers.get("content-encoding") === "gzip") b = gunzipSync(b);
  const ms = Math.round(performance.now() - t0);
  const text = b.toString("utf8");
  let v: unknown = text;
  try { v = JSON.parse(text); } catch { /* as text */ }
  const strip = (k: string, y: unknown) => (k === "version" || k === "waysAge" ? undefined : y);
  return { at, ms, status: res.status, kb: Math.round(b.length / 1000), h: createHash("sha256").update(JSON.stringify(v, strip) ?? "").digest("hex").slice(0, 12) };
};
const light = meta.active[5];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Other members were here: what everyone shares is made, on this state.
for (const at of ["table?home=1&tz=UTC", "table?compact=2", "paths"]) await get(light, at);
await wait(300);
const NINE = ["paths", "table?grow=1", "activity", "table?pipeline=1", "table?inbox=1", "table?peers=1", "paths?warm=1", "table?compact=2", "table?home=1&tz=America%2FNew_York"];
Sl.slowReset?.();
const all = async () => {
  // A fact somebody adds: the state is written while the nine are worked out.
  const save = T.tableInternals.mutate((d: any) => void (d.values[`${meta.first}.industry`] = { value: "Fintech", by: meta.writer.id, at: new Date().toISOString(), status: "live" }));
  await save;
  const xs = await Promise.all(NINE.map((at) => get(meta.admin, at)));
  await T.tableInternals.saved?.();
  return xs;
};
const r = has("--why") ? await profiled(all, 8) : { ...(await watch(all)), why: [] as string[] };
await wait(1500);
console.log(`nine reads ${Math.round(r.wall)} ms, thread ${Math.round(r.cpu)} ms, longest turns ${holdWords(r.holds, 8)}`);
for (const x of r.v) console.log(`  ${x.at}: ${x.ms} ms, ${x.status}, ${x.kb} KB, ${x.h}`);
if (r.why.length) console.log(r.why.join("\n"));
console.log(Object.entries(Sl.slowTotals()).sort((a: any, b: any) => b[1].ms - a[1].ms).slice(0, 26).map(([k, t]: any) => `${k} ${t.ms}ms x${t.n} max ${t.max}`).join("; "));
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify({ wall: r.wall, cpu: r.cpu, holds: r.holds.slice(0, 12), reads: r.v }));
console.log(`rss ${Math.round(process.memoryUsage().rss / 1e6)} MB`);
process.exit(0);
