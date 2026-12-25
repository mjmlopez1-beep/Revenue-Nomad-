/**
 * A plan that ends by the clock (lib/planTurn.ts): nobody saves anything at that moment, and still the very first answer
 * after it shows no more than one worked out fresh. On the real pages (Companies, a search, the whole table, Warm paths,
 * a way in, ways in, Home, Crystal Ball), for a trial that ends, Pro that was cancelled, a pause that starts and ends,
 * and Pro that goes on. In process, on a made-up world, with a clock that is moved.
 */
import { rmSync } from "node:fs";
import { brotliDecompressSync } from "node:zlib";
import { makeWorld, productionShape } from "./perf-world.mts";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok || got === undefined ? "" : `\n     got ${JSON.stringify(got)}`}`);
};
const W = makeWorld({ companies: 400, history: false });
productionShape(W);
Object.assign(process.env, W.env("http://127.0.0.1:1"), { RN_DATA_DIR: W.dataDir, RN_SLOW: "off", RN_RADAR: "0", RN_KEPT_CHECK_MS: "0", RN_WARM2: "1" });
process.once("exit", () => rmSync(W.dir, { recursive: true, force: true }));
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
const RealDate = Date;
const real0 = RealDate.now();
let off = Math.floor(real0 / 86_400_000) * 86_400_000 + 12 * 3_600_000 - real0;
const now = () => RealDate.now() + off;
globalThis.Date = class extends RealDate {
  constructor(...a: unknown[]) {
    super(...((a.length ? a : [now()]) as []));
  }
  static now() {
    return now();
  }
} as DateConstructor;
const MIN = 60_000;
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

const T = await import("../lib/table");
const P = await import("../lib/paths");
const { planOf } = await import("../lib/plan");
const { NextRequest } = await import("next/server");
const TR = await import("../app/api/table/route");
const PR = await import("../app/api/paths/route");
type M = { id: string; token: string };
const [trial, pro, stays, pauses] = [W.ACTIVE[1], W.ACTIVE[2], W.ACTIVE[5], W.ACTIVE[8]] as M[];
const all: [string, M][] = [["a trial that ended", trial], ["Pro that ended", pro], ["Pro that goes on", stays], ["a pause that started", pauses]];

const read = async (m: M, url: string) => {
  const req = new NextRequest(`http://127.0.0.1:1${url}`, { headers: { cookie: `rn_table=${m.token}`, "accept-encoding": "br", "x-forwarded-for": "10.7.7.7" } });
  const r = await (url.startsWith("/api/paths") ? PR.GET(req) : TR.GET(req));
  const b = Buffer.from(await r.arrayBuffer());
  return { status: r.status, text: (r.headers.get("content-encoding") === "br" ? brotliDecompressSync(b) : b).toString("utf8") };
};
const PAGES: [string, string][] = [
  ["Companies", "/api/table?targets=1&tab=all"],
  ["a search", "/api/table?targets=1&tab=all&q=labs"],
  ["the whole table", "/api/table"],
  ["Warm paths", "/api/paths?warm=1"],
  ["a way in", "/api/paths?way="],
  ["ways in", "/api/paths"],
  ["Home", "/api/table?home=1&tz=America/New_York"],
  ["Crystal Ball", "/api/table?radar=1&range=auto"],
];
const ways = new Map<string, string>();
/** What each page shows by name, and its rates. */
const ask = async (m: M) => {
  const out: Record<string, string> = {};
  for (const [n, u] of PAGES) {
    const r = await read(m, n === "a way in" ? u + ways.get(m.id) : u);
    out[n] = r.status === 200 ? `${new Set(r.text.match(/Perfco \d+ Labs/g) ?? []).size} names, ${(r.text.match(/\$9k\/mo/g) ?? []).length} rates` : `HTTP ${r.status}`;
  }
  return out;
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const bill = (f: (members: Record<string, Record<string, unknown>>) => void) => T.tableInternals.mutate((s) => f((s.billing ??= { members: {}, events: [], payments: [], ended: [] }).members as never));
/** The same reads after a save that forces each of them: what is right now. */
const right = async () => {
  await bill((b) => {
    for (const [, m] of all) b[m.id] = { ...b[m.id], checked: now() };
  });
  const out = new Map<string, Record<string, string>>();
  for (const [, m] of all) {
    await ask(m);
    await wait(300);
    out.set(m.id, await ask(m));
  }
  return out;
};
const same = (a: Record<string, string>, b: Record<string, string>) => PAGES.filter(([n]) => a[n] !== b[n]).map(([n]) => `${n}: ${a[n]}, right is ${b[n]}`);
const plans = async () => {
  const s = await T.loadState();
  return all.map(([, m]) => planOf(s.billing?.members[m.id], now())).join();
};

const end = now() + 20 * MIN;
const back = end + 3 * 60 * MIN;
await bill((b) => {
  b[trial.id] = { trialStartedAt: iso(now() - 13 * DAY), trialEndsAt: iso(end) };
  b[pro.id] = { ...b[pro.id], proUntil: iso(end), cancelAt: iso(end) };
  b[pauses.id] = { ...b[stays.id], pausedFrom: iso(end), pausedUntil: iso(back) };
});
for (const [, m] of all) await P.importConnections(m.token, W.linkedIn(400, m.id));
for (const [, m] of all) ways.set(m.id, (JSON.parse((await read(m, "/api/paths?warm=1")).text).rows ?? []).find((r: { name?: string }) => r.name)?.id ?? "none");
off += 18 * MIN;
const during = new Map<string, Record<string, string>>();
for (const [, m] of all) {
  await ask(m);
  await wait(300);
  during.set(m.id, await ask(m));
}
check("before the end: the trial and both Pros open companies, on Companies and on the whole table", (await plans()) === "trial,pro,pro,pro" && all.every(([, m]) => /^50 /.test(during.get(m.id)!.Companies) && /^400 /.test(during.get(m.id)!["the whole table"])), [await plans(), ...during.values()]);
await wait(1500);

const v0 = T.stateVersion();
off += 3 * MIN;
const after = new Map<string, Record<string, string>>();
for (const [, m] of all) after.set(m.id, await ask(m));
const v1 = T.stateVersion();
check("one minute after the end: the trial, the cancelled Pro and the paused one are on Free, by the clock alone", (await plans()) === "free,free,pro,free", await plans());
const truth = await right();
for (const [what, m] of all) check(`${what}: the first answer of every page is the right one`, !same(after.get(m.id)!, truth.get(m.id)!).length, same(after.get(m.id)!, truth.get(m.id)!));
check("each of those that ended shows less than before", [trial, pro, pauses].every((m) => truth.get(m.id)!.Companies !== during.get(m.id)!.Companies), [...truth.values()]);
check("Pro that goes on shows what it did", !same(during.get(stays.id)!, truth.get(stays.id)!).length, same(during.get(stays.id)!, truth.get(stays.id)!));
const marks = (await T.loadState()).billing!.members as Record<string, { turned?: string }>;
check("only those whose plan turned were saved", !!marks[trial.id].turned && !!marks[pro.id].turned && !!marks[pauses.id].turned && !Object.entries(marks).some(([id, r]) => r.turned && ![trial.id, pro.id, pauses.id].includes(id)), v1 - v0);

// The pause ends: Pro is back at once too.
off += back - now() + MIN;
const again = await ask(pauses);
const truth2 = await right();
check("a pause that ended: the first answer has everything again", /^50 /.test(again.Companies) && !same(again, truth2.get(pauses.id)!).length, same(again, truth2.get(pauses.id)!));

// Nobody asks for a page: the server saves the turn by itself, and nothing more.
await bill((b) => {
  b[stays.id] = { ...b[stays.id], proUntil: iso(now() + 2500), cancelAt: iso(now() + 2500), turned: undefined };
});
await read(stays, "/api/paths");
const turned = async () => ((await T.loadState()).billing!.members[stays.id] as { turned?: string }).turned;
const early = await turned();
await wait(5000);
check("with no page asked for, the turn is saved at its moment", !early && !!(await turned()), [early, await turned()]);
const v2 = T.stateVersion();
for (let i = 0; i < 20; i++) await read(stays, "/api/paths");
await wait(500);
check("and pages after it save nothing", T.stateVersion() === v2, [v2, T.stateVersion()]);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
