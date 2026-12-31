/**
 * Home always has companies to show (owner, Dec 30, 2026; lib/todayLadder.ts): a member for every function, with a usual, a
 * narrow and an odd ideal client, on each plan, in a week with no news. Every company and person is made up.
 *
 *   npx tsx scripts/test-never-empty.mts            and once more at each hour of HOURS, the reasons of a day alone (--reasons)
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ICPS, WHO, neverEnv, writeNever, type Who } from "./neverEmptyWorld.mts";
import { oneDay } from "./oneDay.mjs";

if (!process.env.RN_TEST_NOW) await oneDay(3);
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `\n     got ${JSON.stringify(got)?.slice(0, 900)}`}`);
};
const SMALL = process.argv.includes("--small");
const EIGHT = process.argv.includes("--eight");
const TAKEN = process.argv.includes("--taken");
const DAY = 86_400_000;
const now = Date.now();
const dir = mkdtempSync(path.join(tmpdir(), "rn-never-"));
process.once("exit", () => rmSync(dir, { recursive: true, force: true }));
const seed = writeNever(dir, now, SMALL ? 4 : EIGHT ? 8 : TAKEN ? 120 : 640);
if (TAKEN) {
  // 27 companies fit, all hired a fractional before and nothing more; every other one has a full-time leader in Sales. Nobody has a client.
  const at = new Date(now - 5 * DAY).toISOString();
  const old = new Date(Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth() - 40, 15)).toISOString().slice(0, 7);
  seed.companies.forEach((c, i) => Object.assign(c.fields, { industry: i < 27 ? "SaaS" : "Education", employees: "51–200", revenue: "$5M–$20M", hq: "Austin, TX" }));
  seed.engagements = seed.companies.slice(0, 27).map((c, i) => ({ id: `e_t${i}`, companyId: c.id, verified: true, fields: { source: "Seat scan", role: "Fractional Finance lead", function: "Finance", type: "Fractional", status: "Ended", start: old, end: old } }));
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
  const f = path.join(dir, "intel.json");
  const s = JSON.parse(readFileSync(f, "utf8"));
  s.leaders = Object.fromEntries(seed.companies.slice(27).map((c) => [c.id, { checkedAt: at, page: `https://${c.fields.website}/team`, functions: { Sales: { name: "Pat Quillmade", title: "VP Sales", kind: "full-time", at, url: `https://${c.fields.website}/team` } } }]));
  writeFileSync(f, JSON.stringify(s));
}
for (const k of ["RN_HOME3", "RN_SETUP3", "RN_FIRST_REPLY", "RN_LOOK2", "RN_LOOK_HOME", "DATABASE_URL"]) delete process.env[k];
Object.assign(process.env, neverEnv(dir));
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

const T = await import("../lib/table");
const D = await import("../lib/dayList");
const W = await import("../lib/dayTypes");
const pub = T.tableInternals.pubId;
const home = async (w: Who, at = now): Promise<Any> => D.homeDay(w.token, "UTC", at, null, true);
const ids = (d: Any): string[] => d.picks.map((p: Any) => p.co.id);
const act = (w: Who, a: Any): Promise<Any> => T.perform(w.token, a).then((r: Any) => ({ ok: true, ...r }), (e: Error) => ({ ok: false, message: e.message }));
const some = (xs: unknown[]) => xs.slice(0, 4);

if (EIGHT) {
  const short = [];
  for (const w of WHO) ((d) => d.picks.length === 5 || short.push([w.id, d.picks.map((p: Any) => p.head)]))(await home(w));
  check("eight companies in all: five every day, whatever the reasons", !short.length, [short.length, ...some(short)]);
  process.exit(failed ? 1 : 0);
}
if (TAKEN) {
  const w = WHO.find((x) => x.fn === "Sales" && x.icp === "usual" && x.plan === "pro")!;
  const d = await home(w);
  check("every fit says the same and the rest have a full-time leader in Sales: all five are fits", d.picks.length === 5 && d.picks.every((p: Any) => p.fits && / hired /.test(p.head)), d.picks.map((p: Any) => [p.fits, p.head, p.why]));
  process.exit(failed ? 1 : 0);
}
if (SMALL) {
  const t = spawnSync(process.execPath, [...process.execArgv, process.argv[1], "--taken"], { encoding: "utf8" });
  check("every fit says the same and the rest have a full-time leader in Sales: all five are fits", t.status === 0, `${t.stdout}${t.stderr}`.slice(-900));
  const r = spawnSync(process.execPath, [...process.execArgv, process.argv[1], "--eight"], { encoding: "utf8" });
  check("eight companies in all: five every day, whatever the reasons", r.status === 0, `${r.stdout}${r.stderr}`.slice(-600));
  console.log("\nFour companies in all");
  const w = WHO.find((x) => x.icp === "narrow" && x.plan === "pro" && !["c_ne0"].includes(x.own))!;
  const v = WHO.find((x) => x.icp === "narrow" && x.plan === "trial" && x.fn === w.fn && x.own !== "c_ne0")!;
  const [a, b, c] = [await home(v), await home(v, now + DAY), await home(v, now + 2 * DAY)];
  check("the first day: all four", ids(await home(w)).length === 4);
  check("all four show, and again the next days when no other is left", [a, b, c].every((d) => ids(d).length === 4), [a, b, c].map(ids));
  const put = [];
  for (const id of ids(await home(w))) put.push(await act(w, { type: "move", id, op: "snooze" }));
  const none = await home(w);
  check("put away, every one: only now nothing stands out", none.picks.length === 0 && W.dayHead(none) === W.NOTHING_TODAY && W.emptyDay(none), [put.map((x: Any) => x.message), none.picks]);
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

const co = new Map(seed.companies.map((c) => [pub(c.id), c] as const));
const seats = new Map<string, Any[]>();
for (const e of seed.engagements) seats.set(pub(e.companyId), [...(seats.get(pub(e.companyId)) ?? []), e.fields]);

console.log("\n1. Every function, every ideal client, every plan");
const days = new Map<string, Any>();
for (const w of WHO) days.set(w.id, await home(w));
const all = WHO.map((w) => ({ w, d: days.get(w.id)! }));
const bad = (f: (x: { w: Who; d: Any }) => boolean) => some(all.filter((x) => !f(x)).map((x) => [x.w.id, x.d.picks.map((p: Any) => [p.head, p.why, p.can])]));
const each = (name: string, f: (x: { w: Who; d: Any }) => boolean) => check(`${name} (${WHO.length} members)`, all.every(f), bad(f));
each("3 to 5 companies today", ({ d }) => d.picks.length >= 3 && d.picks.length <= 5);
each("never \"all caught up\" while a company is left", ({ d }) => W.dayHead(d) !== W.NOTHING_TODAY && !W.emptyDay(d));
each("each company once, and never the member's own client", ({ w, d }) => new Set(ids(d)).size === d.picks.length && !ids(d).includes(pub(w.own)));
each("every one has its own headline that names it or says This company", ({ d }) => d.picks.every((p: Any) => p.head.startsWith(p.co.name ?? "This company") && /\.$/.test(p.head)));
each("under it at most one line of 12 words, never the headline again", ({ d }) => d.picks.every((p: Any) => !p.why || (p.why.split(" ").length <= 12 && !p.head.includes(p.why.replace(/\.$/, "")))));

if (failed) {
  // The page as it was before the ladder: nothing more to read from it.
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(1);
}

console.log("\n2. Every reason is on file");
const wrong: unknown[] = [];
let read = 0;
const kinds: Record<string, number> = {};
for (const { w, d } of all)
  for (const p of d.picks.filter((x: Any) => x.fill)) {
    const c = co.get(p.co.id)!;
    const held = (seats.get(p.co.id) ?? []).filter((e) => e.type === "Fractional");
    const say = p.head.slice((p.co.name ?? "This company").length + 1);
    let m: RegExpExecArray | null;
    let ok = false;
    let kind = "";
    if ((m = /^hired a fractional (.+) leader in (\w+)( \d{4})?\.$/.exec(say))) {
      kind = "signs";
      const at = held.filter((e) => e.function.toLowerCase() === m![1].toLowerCase()).map((e) => new Date(`${e.start}-15`));
      ok = at.some((x) => x.toLocaleString("en-US", { month: "long", timeZone: "UTC" }) === m![2]);
    } else if ((m = /^has hired a fractional(?: (.+))? leader\.$/.exec(say))) (kind = "hired"), (ok = held.some((e) => !m![1] || e.function.toLowerCase() === m![1].toLowerCase()));
    else if ((m = /^has hired (\w+) fractional leaders\.$/.exec(say))) (kind = "hired"), (ok = held.length >= ["", "", "two", "three", "four", "five"].indexOf(m[1]) && m[1] !== "");
    else if (/^is similar to your client .+\.$/.test(say)) (kind = "like"), (ok = say.includes(co.get(pub(w.own))!.fields.name));
    else if (/^fits your ideal client\.$/.test(say)) {
      kind = "fits";
      const i = ICPS[w.icp];
      ok = p.fits && i.employees.includes(c.fields.employees) && (!c.fields.revenue || i.revenue.includes(c.fields.revenue)) && !/Toronto/.test(c.fields.hq);
    } else if ((m = /^matches your ideal client on (.+)\.$/.exec(say))) {
      kind = "near";
      const i = ICPS[w.icp];
      ok = !p.fits && (!m[1].includes("industry") || i.industries.some((x) => x === c.fields.industry || x === "SaaS")) && (!m[1].includes("size") || i.employees.includes(c.fields.employees)) && (!m[1].includes("revenue") || i.revenue.includes(c.fields.revenue));
    } else if (/^You haven't added .+ yet\.$/.test(p.head)) (kind = "bare"), (ok = !held.length);
    if (/on file/.test(`${p.head} ${p.why ?? ""}`)) ok = false;
    if ((m = /^They've hired a fractional (.+?) leader (?:before|too)\.$/.exec(p.why ?? ""))) ok = ok && held.some((e) => e.function.toLowerCase() === m![1].toLowerCase());
    if (/stands out/.test(p.head)) ok = false;
    if ([p.head, p.why ?? ""].some((x) => x.split(/\s+/).length > 12)) ok = false;
    kinds[kind] = (kinds[kind] ?? 0) + 1;
    read++;
    if (!ok) wrong.push([w.id, p.head, p.why, c.fields, held.map((e) => [e.function, e.start])]);
  }
check(`${read} reasons read against the made-up records, none invented`, !wrong.length && read > 400, some(wrong));
console.log(`     ${JSON.stringify(kinds)}`);
check("more than one kind of reason is used", Object.keys(kinds).length >= 4, kinds);
{
  const says = (p: Any) => (!p.fill ? "news" : / hired /.test(p.head) ? "hired" : / is similar to /.test(p.head) ? "like" : / matches /.test(p.head) ? "near" : "other");
  const one = all.filter(({ d }) => new Set(d.picks.map(says)).size < 2);
  console.log(`     ${one.length} of ${all.length} days have one kind of reason: ${JSON.stringify(some(one.map((x) => x.w.id)))}`);
  // The odd ideal client matches nobody here, so who was hired is all there is to say.
  check("a day has two different reasons for a usual or narrow ideal client", one.every((x) => x.w.icp === "odd"), one.map((x) => [x.w.id, x.d.picks.map((p: Any) => p.head)]));
  check("a row says its industry, size in people and state, unless it has a better line", all.every(({ d }) => d.picks.filter((p: Any) => p.fill).every((p: Any) => (p.co.name && p.why ? p.facts === null : / · [\d,–+]+ people · [A-Z][a-z]+/.test(p.facts ?? "")))), some(all.flatMap(({ d }) => d.picks.filter((p: Any) => p.fill && !p.why).map((p: Any) => p.facts))));
}

if (process.argv.includes("--reasons")) {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
{
  // A sign known by its month alone is 30 days old at noon UTC on the 31st and stops being the day's news: the companies on file must carry
  // the day. Hours on both sides of that, a month's end, a year's end and the days after.
  const HOURS = ["2026-12-31T11:30:00Z", "2026-12-31T12:50:00Z", "2026-12-31T23:30:00Z", "2027-01-01T00:30:00Z", "2027-01-31T18:00:00Z", "2027-02-28T21:00:00Z", "2027-07-15T06:00:00Z"];
  for (const at of HOURS) {
    const r = spawnSync(process.execPath, [...process.execArgv, "--require", path.join(import.meta.dirname, "shiftClock.cjs"), process.argv[1], "--reasons"], { env: { ...process.env, RN_TEST_NOW: at }, encoding: "utf8" });
    check(`the same at ${at.slice(0, 16).replace("T", " ")} UTC`, r.status === 0, `${r.stdout}${r.stderr}`.split("\n").filter((l) => /FAIL|got|Error/.test(l)).slice(0, 3));
  }
}

console.log("\n3. Set-up's number is what Home can show");
{
  const { deriveAll } = await import("../app/post/model");
  const { firstView } = await import("../app/onboard/firstView");
  const L = await import("../lib/todayLadder");
  const M = await import("../lib/radar/match");
  const [sd, st] = [await T.loadSeed(), await T.loadState()];
  const off: unknown[] = [];
  let shown = 0;
  let counted = 0;
  for (const w of WHO.filter((x) => x.plan === "trial" && x.icp !== "odd")) {
    const v: Any = await T.buildView(w.token);
    const p = M.profileOf(sd, st, w.id, w.fn);
    const view = firstView(deriveAll(v.companies), v.me, { fn: w.fn, icp: v.me.icp, before: v.me.before ?? [], suggested: p.before.length ? p.before : M.beforeSuggested(sd, st, w.fn) });
    if (view.widened.includes("icp")) continue;
    counted++;
    const book = await L.bookOf(sd, st, now);
    const { runSync } = await import("../lib/stepping");
    const rung = runSync(L.placesSteps(book, { fn: w.fn, icp: v.me.icp, before: p.before.length ? p.before : M.beforeSuggested(sd, st, w.fn) }, now)).by.get("signs")!.map((c) => pub(c.id)).sort();
    const rows = view.rows.map((r: Any) => r.i.c.id).sort();
    if (JSON.stringify(rung) !== JSON.stringify(rows)) off.push([w.id, rows.length, rung.length]);
    const can = rows.filter((id: string) => id !== pub(w.own)).length;
    const got = days.get(w.id)!.picks.filter((p: Any) => rows.includes(p.co.id)).length;
    // Crystal Ball's news, where there is any, comes before them.
    const news = days.get(w.id)!.picks.filter((p: Any) => !p.fill && !rows.includes(p.co.id)).length;
    // Three at most have the same kind of reason while there is another (SAME, lib/todayLadder.ts).
    if (got < Math.min(5 - news, 3, can)) off.push([w.id, "shows", got, "of", can, days.get(w.id)!.picks.filter((p: Any) => !rows.includes(p.co.id)).map((p: Any) => [p.fill, p.head, p.why])]);
    shown += got;
  }
  check(`the same companies as set-up's list, first on Home (${counted} members, ${shown} companies)`, !off.length && counted >= 8 && shown > 20, off);
}

console.log("\n4. The same all day, new ones tomorrow");
{
  const mine = WHO.filter((w) => w.icp !== "odd").filter((_, i) => i % 5 === 0);
  const same: unknown[] = [];
  const again: unknown[] = [];
  for (const w of mine) {
    const first = ids(days.get(w.id));
    const later = ids(await home(w, now + 61_000));
    if (JSON.stringify(first) !== JSON.stringify(later)) same.push([w.id, first, later]);
    const seen = new Set(first);
    for (let k = 1; k <= 4; k++) {
      const d = await home(w, now + k * DAY);
      if (d.picks.length < 3 || d.picks.some((p: Any) => p.fill && seen.has(p.co.id))) again.push([w.id, k, d.picks.length, d.picks.filter((p: Any) => seen.has(p.co.id)).map((p: Any) => [p.fill, p.head])]);
      ids(d).forEach((id) => seen.add(id));
    }
  }
  check(`the same companies in the same order later that day (${mine.length} members)`, !same.length, some(same));
  check("the next four days bring companies not shown yet (news may come back)", !again.length, some(again));
}

console.log("\n5. What the member taps");
for (const plan of ["pro", "trial"] as const) {
  const w = WHO.find((x) => x.fn === "Finance" && x.icp === "usual" && x.plan === plan)!;
  const at = Date.now();
  const d0 = await home(w, at);
  const [a, b] = ids(d0);
  const no = await act(w, { type: "move", id: a, op: "snooze" });
  const d1 = await home(w, at);
  check(`${plan}: Not now takes it off and the next one comes last`, no.ok && !ids(d1).includes(a) && d1.picks.length === d0.picks.length && JSON.stringify(ids(d1).slice(0, 4)) === JSON.stringify(ids(d0).slice(1)), [no.message, ids(d0), ids(d1)]);
  const back = await act(w, { type: "move", id: a, op: "undo" });
  check(`${plan}: Undo puts it back where it was`, back.ok && JSON.stringify(ids(await home(w, at))) === JSON.stringify(ids(d0)), back.message);
  if (d0.picks[1].can === "open-add") check(`${plan}: it opens from here with one of the day's opens, for 0 credits`, (await act(w, { type: "unlock", entity: "company", id: b, field: "identity", from: "crystal" })).ok);
  const add = await act(w, { type: "pipeline.add", companyIds: [b], from: "crystal" });
  const d2 = await home(w, at);
  const p = d2.picks.find((x: Any) => x.co.id === b);
  check(`${plan}: added, it keeps its place as added and is a target`, add.ok && p?.state === "added" && !!p.entry && ids(d2).indexOf(b) === 1 && d2.picks.length === d0.picks.length && d2.targets.some((t: Any) => t.co.id === b), [add.message, d2.picks.map((x: Any) => [x.co.id, x.state])]);
  check(`${plan}: and it is never picked again`, !ids(await home(w, at + DAY)).includes(b) && !ids(await home(w, at + 2 * DAY)).includes(b));
}

console.log("\n6. Free");
{
  const free = all.filter((x) => x.w.plan === "free");
  check("one company opens free, the rest are described", free.every(({ d }) => d.picks.filter((p: Any) => p.can === "open-free").length <= 1 && d.picks.every((p: Any) => ["open-free", "open-page", "add"].includes(p.can))) && free.filter(({ d }) => d.picks[0].can === "open-free").length > free.length * 0.8, free.slice(0, 5).map(({ d }) => d.picks.map((p: Any) => p.can)));
  check("a locked company is never named, anywhere in the day", free.every(({ d }) => { const text = JSON.stringify({ ...d, targets: [], pipeline: [] }); return d.picks.filter((p: Any) => p.co.locked).every((p: Any) => p.co.name === null && !text.includes(co.get(p.co.id)!.fields.name) && !!p.facts); }));
  const w = WHO.find((x) => x.fn === "Finance" && x.icp === "usual" && x.plan === "free")!;
  const at = Date.now();
  const d = await home(w, at);
  const other = await act(w, { type: "unlock", entity: "company", id: ids(d)[1], field: "identity", from: "crystal" });
  check("a second one does not open free", !other.ok, other.message);
  const out = [...co.keys()].find((id) => !ids(d).includes(id) && id !== pub(w.own))!;
  check("nor does a company Home never showed", !(await act(w, { type: "unlock", entity: "company", id: out, field: "identity", from: "crystal" })).ok && !(await act(w, { type: "move", id: out, op: "snooze" })).ok);
  const one = await act(w, { type: "unlock", entity: "company", id: ids(d)[0], field: "identity", from: "crystal" });
  const now2 = await home(w, at);
  check("the free one opens in full, and stays today's first, by name", one.ok && ids(now2)[0] === ids(d)[0] && now2.picks[0].can === "add" && now2.picks[0].co.name === co.get(ids(d)[0])!.fields.name && now2.picks.filter((p: Any) => p.can === "open-free").length === 0, [one.message, now2.picks[0]]);
  check("nothing was charged for it", (await T.buildView(w.token)).ledger.every((l: Any) => l.delta >= 0));
}

console.log("\n6b. Unlock company, then Undo");
{
  const w = WHO.find((x) => x.fn === "Sales" && x.icp === "usual" && x.plan === "free")!;
  const at = Date.now();
  const d = await home(w, at);
  const row = d.picks.find((p: Any) => p.fill && p.can === "open-page");
  const paid: Any = await act(w, { type: "unlock", entity: "company", id: row.co.id, field: "identity" });
  const open = (await home(w, at)).picks.find((p: Any) => p.co.id === row.co.id);
  check("unlocked for credits, the row keeps its place, named, to add", paid.ok && !!paid.undo && open?.can === "add" && open.co.name === co.get(row.co.id)!.fields.name, [paid, open]);
  const back = await act(w, { type: "undoUnlock", at: paid.undo, undoId: paid.undoId });
  const d2 = await home(w, at);
  check("Undo: the day is as it was, the row locked and without its name", back.ok && JSON.stringify(d2.picks) === JSON.stringify(d.picks), [back.message, d2.picks.find((p: Any) => p.co.id === row.co.id)]);
  const src = (f: string) => readFileSync(path.join(import.meta.dirname, "..", f), "utf8");
  check("and Home reads the day again once an unlock is taken back", /type: "undoUnlock"[^\n]*\.then\(\(x\) => \(x\.ok && dayChanged\(\), x\)\)/.test(src("app/post/TradingPost.tsx")));
}

console.log("\n7. What the emails, Slack and the connector read is untouched");
{
  const off: unknown[] = [];
  for (const { w } of all.filter((_, i) => i % 9 === 0)) {
    const mail: Any = await D.homeDay(w.token, "UTC", now + 5 * 60_000);
    if (mail.picks.some((p: Any) => p.fill)) off.push(w.id);
  }
  check("a day asked for by anything but the page has no company of these", !off.length, off);
  const src = (f: string) => readFileSync(path.join(import.meta.dirname, "..", f), "utf8");
  check("only Home's day reads them", ["lib/mcp/tools.ts", "lib/movesView.ts", "lib/cadence/run.ts", "lib/firstPicks.ts"].every((f) => !/todayLadder|, true\)\)\?\.picks/.test(src(f))) && /homeDay\([^\n]*\? "look" : true\)/.test(src("app/api/table/route.ts")));
}

console.log("\n8. A deal with no date, no ideal client");
{
  const w = WHO.find((x) => x.plan === "pro" && x.fn === "Legal")!;
  await (T.tableInternals as Any).mutate((s: Any) => void (s.pipeline = { ...s.pipeline, [w.id]: { entries: [{ id: "plold1", companyId: "c_ne3", stage: "reach", channel: "email", to: {}, source: "record", dates: { reach: new Date(now - 9 * DAY).toISOString() }, via: { reach: "you" }, due: null, follow: 0, lastOut: new Date(now - 9 * DAY).toISOString(), updatedAt: new Date(now - 9 * DAY).toISOString(), seen: { seats: [] }, notes: [], log: [] }], intros: [] } }));
  const d = await home(w, Date.now() + 61_000).catch((e: Error) => e.message);
  check("an old deal saved without its date never stops Home", (d as Any).picks?.length === 5, d);
}
{
  const { mutate } = T.tableInternals as Any;
  const [w] = WHO.filter((x) => x.plan === "pro" && x.fn === "People");
  await mutate((s: Any) => {
    s.profiles[w.id].icp = { industries: [], employees: [], revenue: [], countries: [] };
  });
  const d = await home(w, Date.now() + 6 * DAY);
  check("an ideal client left blank: none of these companies", d.picks.every((p: Any) => !p.fill), d.picks.length);
}

console.log("\n9. The first day in Merlin");
{
  const src = (f: string) => readFileSync(path.join(import.meta.dirname, "..", f), "utf8");
  const { mutate, firstDayIn } = { mutate: T.tableInternals.mutate as Any, firstDayIn: T.firstDayIn };
  const w = WHO.find((x) => x.plan === "trial" && x.fn === "Sales")!;
  // The switches as Merlin runs them. The database is only named: nothing here opens it.
  const on = { RN_LOOK2: "1", RN_VISITORS: "1", RN_VISITORS_SITES: "1", RN_VISITORS_POLICY: "draft", DATABASE_URL: "postgres://nobody@127.0.0.1:1/none" };
  const later = async () => {
    Object.assign(process.env, on);
    try {
      return ((await T.buildView(w.token)).me as Any).look2?.later;
    } finally {
      for (const k of Object.keys(on)) delete process.env[k];
    }
  };
  check("two days in, the website card shows", (await later()) === false, await later());
  await mutate((s: Any) => void (s.billing.members[w.id].trialStartedAt = new Date(Date.now() - 3600_000).toISOString()));
  check("an hour after the trial starts, it waits", (await later()) === true);
  const s = await T.loadState();
  check("and shows from 24 hours on", firstDayIn(s, w.id, Date.now()) && !firstDayIn(s, w.id, Date.now() + DAY));
  check("Home no longer opens with when the trial ends, and nothing on it reads New, free", !src("app/post/ui3/Home.tsx").includes('"trial-started"') && !src("app/post/ui3/look2/HomeLook.tsx").includes("New, free"));
  const { SUMMARY_DAYS } = await import("../lib/billing/rules");
  check("the trial's end shows from 5 days before", SUMMARY_DAYS === 5);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
