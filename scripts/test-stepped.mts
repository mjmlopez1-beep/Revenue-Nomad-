/**
 * Long work gives the server's thread back as it goes (lib/stepping.ts, lib/radar/steps.ts runSliced). The answer must be the
 * one worked out in one go: the same members ask for the same pages twice, each time in a server of its own.
 *
 *  - "whole": one member and one page at a time, no step ever given back;
 *  - "steps": every member at once, given back at every chance there is, so the pages' work is mixed as finely as it can be.
 *
 * In between, saves: a follow, a fact, a hidden name. Every page of every member must read the same. Made-up world, no server.
 *
 *   npx tsx scripts/test-stepped.mts
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const how = process.env.STEPPED;
if (how) {
  // One moment for both, so nothing hangs on when each ran.
  const at = Number(process.env.STEPPED_AT);
  const RealDate = Date;
  let now = at;
  globalThis.Date = class extends RealDate {
    constructor(...a: unknown[]) {
      super(...((a.length ? a : [now]) as []));
    }
    static now() {
      return now;
    }
  } as DateConstructor;
  Math.random = () => 0.42;
  const T = await import("../lib/table");
  const F = await import("../lib/firstPage");
  const P = await import("../lib/paths");
  const W = await import("../lib/paths/ways");
  const G = await import("../lib/targetsPage");
  const D = await import("../lib/dayList");
  const R = await import("../lib/radar");
  const Fr = await import("../lib/fractionals");
  const { targetsAsk } = await import("../app/post/ui3/targetsModel");
  const S = await import("../lib/radar/steps");
  const people = JSON.parse(process.env.STEPPED_MEMBERS!) as { id: string; token: string }[];
  const out: Record<string, string> = {};
  const print = (v: unknown) => createHash("sha256").update(JSON.stringify(v, (k, x) => (k === "version" || k === "waysAge" ? undefined : x)) ?? "none").digest("hex").slice(0, 16);
  const pages = (t: string): [string, () => Promise<unknown>][] => [
    ["Home", () => D.homeDay(t, "America/New_York")],
    ["Companies' first answer", () => F.firstPage(t, "?p=companies", { since: new Date(at - 2 * 86_400_000).toISOString() })],
    ["People's first answer", () => F.firstPage(t, "?p=people")],
    ["Companies' list", () => G.targetsPage(t, targetsAsk({ tab: "all" }))],
    ["Companies' opportunities", () => G.targetsPage(t, targetsAsk({ tab: "opps", qf: "hiring" }))],
    ["a search", () => G.targetsPage(t, targetsAsk({ tab: "all", q: "labs" }))],
    ["ways in", () => P.pathsView(t)],
    ["warm paths", () => W.warmView(t)],
    ["who you know", () => P.knownView(t)],
    ["Crystal Ball", () => R.radarView(t, null)],
    ["Fractionals", () => Fr.fractionalsView(t)],
    ["the whole table", () => T.buildView(t)],
  ];
  const ask = async (round: string) => {
    const one = async (m: { id: string; token: string }, n: string, f: () => Promise<unknown>) => {
      const v = await f().then((x) => x, (e: unknown) => `failed: ${e instanceof Error ? e.message : e}`);
      out[`${round}: ${n}, member ${people.indexOf(m)}`] = print(v);
    };
    if (how === "whole") for (const m of people) for (const [n, f] of pages(m.token)) await one(m, n, f);
    else await Promise.all(people.flatMap((m, i) => { const p = pages(m.token); return [...p.slice(i), ...p.slice(0, i)].map(([n, f]) => one(m, n, f)); }));
    // The next round is ten minutes on: nothing from before may still be given (lib/targetsPage.ts WAYS_STALE_MS).
    now += 11 * 60_000;
  };
  // A Free member's move for the day is stored the first time their Home is drawn, and their table names it: drawn before the first round.
  for (const m of people) await D.homeDay(m.token, "America/New_York");
  await ask("after the start");
  const v = await T.buildView(people[0].token);
  const open = v.companies.filter((c) => !c.hidden);
  await T.perform(people[0].token, { type: "follow", companyId: open[3].id, on: true } as never);
  await ask("after a follow");
  const { seed, state } = { seed: await T.loadSeed(), state: await T.loadState() };
  const co = [...T.tableInternals.graph(seed, state).companies.keys()][5];
  await T.tableInternals.mutate((d) => void (d.values[`${co}.industry`] = { value: "Fintech", by: people[1].id, at: new Date().toISOString(), status: "live" } as never));
  await ask("after a fact");
  await T.tableInternals.mutate((d) => void (d.profiles = { ...d.profiles, [people[2].id]: { ...d.profiles[people[2].id], nameHidden: true } as never }));
  await ask("after a name was hidden");
  console.log(`OUT ${JSON.stringify({ out, stretches: Object.keys(S.stretchStats()).length })}`);
  process.exit(0);
}

const { makeWorld, productionShape } = await import("./perf-world.mts");
let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, more?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || more === undefined ? "" : `: ${JSON.stringify(more).slice(0, 700)}`}`);
};
const W = makeWorld({ companies: 1200, history: true });
productionShape(W);
const kits = mkdtempSync(path.join(tmpdir(), "rn-stepped-"));
process.once("exit", () => [W.dir, kits].forEach((d) => rmSync(d, { recursive: true, force: true })));
const members = JSON.stringify(W.ACTIVE.slice(0, 5).map((m) => ({ id: m.id, token: m.token })));
const at = String(Math.floor(Date.now() / 86_400_000) * 86_400_000 - 12 * 3_600_000);
const run = (h: string, slice: string) => {
  const dir = path.join(kits, h);
  cpSync(W.dataDir, dir, { recursive: true });
  const env = { ...process.env, ...W.env("http://127.0.0.1:1"), RN_DATA_DIR: dir, RN_SLOW: "off", RN_KEPT_CHECK_MS: "0", RN_PASS_STALE_MIN_MS: "100000000", RN_SLICE_MS: slice, STEPPED: h, STEPPED_AT: at, STEPPED_MEMBERS: members };
  const r = spawnSync(process.execPath, ["--import", "tsx", new URL(import.meta.url).pathname], { env, encoding: "utf8", maxBuffer: 1 << 26 });
  const line = /^OUT (.*)$/m.exec(r.stdout ?? "");
  if (!line) throw new Error(`${h}: ${(r.stderr || r.stdout || "").slice(-1500)}`);
  return JSON.parse(line[1]) as { out: Record<string, string>; stretches: number };
};
const whole = run("whole", "1000000000");
const steps = run("steps", "0.001");
const names = Object.keys(whole.out);
check(`the same ${names.length} answers were asked for`, names.length >= 200 && names.length === Object.keys(steps.out).length, [names.length, Object.keys(steps.out).length]);
check("work really ran in steps", steps.stretches > 5, steps.stretches);
for (const page of [...new Set(names.map((n) => n.replace(/^[^:]*: /, "").replace(/, member \d+$/, "")))]) {
  const mine = names.filter((n) => n.includes(`: ${page}, member`));
  const off = mine.filter((n) => whole.out[n] !== steps.out[n]);
  check(`${page}: in steps and all at once, as in one go (${mine.length} answers)`, !off.length, off);
}
const say = (n: string) => new Set(Object.keys(whole.out).filter((k) => k.startsWith(n)).map((k) => whole.out[k])).size;
check("the answers are answers, not one empty thing", say("after a fact") > 30, say("after a fact"));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
