/**
 * A signal dated the day of a delivery shows on that day (owner decision, Dec 22, 2026), in process on the made-up
 * world of Home's daily loop (scripts/homeLoopWorld.mts), with a delivery kept for today and one for three days ago:
 *
 *   1. the ranges, the days and every other reader list what was sent first, then the day's other signals, no company twice
 *   2. a day opened from an email's or Slack's link is exactly what was sent
 *   3. Free gains nothing: its one company for 0 credits stays the same, and an added row is described, never named
 *   4. Home's picks and Today's moves stay as they were
 *   5. the counts agree: Crystal Ball's badge, "See all N signals" on Home, and the page
 *
 * Every company, person and token here is made up.
 *
 *   npx tsx scripts/test-same-day.mts      exits 1 on any failure
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DEALS, ID, PICKABLE, TOK, WORLD_UNSET, worldEnv, writeWorld, type Who } from "./homeLoopWorld.mts";

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 900)}`}`);
};

const dir = mkdtempSync(path.join(tmpdir(), "rn-same-day-"));
const DAY = 86_400_000;
// Noon UTC, so a day's signals never fall on the next one while the checks run.
const t0 = Date.parse(`${new Date().toISOString().slice(0, 10)}T12:00:00.000Z`);
const iso = (daysAgo = 0) => new Date(t0 - daysAgo * DAY).toISOString();
const day = (daysAgo = 0) => iso(daysAgo).slice(0, 10);
writeWorld(dir, t0);
const file = path.join(dir, "intel.json");
const state = JSON.parse(readFileSync(file, "utf8"));
const WHO: Who[] = ["NEW", "FREE", "TRIAL"];
/** What went out: three companies this morning, one three days ago. */
const sentRow = (c: string, title: string, d: number) => ({ k: `hire:sent-${c}:${d}`, c, kind: "adjacent", l: `Hired a fractional ${title}`, b: "High", w: "why", a: day(d) });
const SENT0 = PICKABLE.slice(0, 3).map(([c]) => c);
const SENT3 = "c_lpredcliff";
for (const w of WHO)
  state.radar.members[ID[w]] = { sent: {}, lastAt: iso(0), days: { [day(0)]: SENT0.map((c) => sentRow(c, "CMO", 0)), [day(3)]: [sentRow(SENT3, "CMO", 3)] } };
writeFileSync(file, JSON.stringify(state));
// A weaker signal Merlin saw three days ago, that no morning sends: a fractional Finance hire, a likely Sales one only later.
const seedFile = path.join(dir, "intel-seed.json");
const seed = JSON.parse(readFileSync(seedFile, "utf8"));
const WEAK = "c_lpstonebrdg";
seed.engagements.push({ id: "e_sdweak", companyId: WEAK, verified: false, addedAt: `${day(3)}T06:00:00.000Z`, fields: { source: "Seat scan", operator: "Una Seatmade", role: "Fractional CFO", function: "Finance", type: "Fractional", start: day(32).slice(0, 7), status: "Active", end: "Ongoing" } });
writeFileSync(seedFile, JSON.stringify(seed));
Object.assign(process.env, worldEnv(dir), { RN_VIEWS: "" });
for (const k of WORLD_UNSET) delete process.env[k];

/** The signals that come in after the deliveries, each dated the day of one: a weaker one and a strong one, and one at a company already sent. */
const LATE = { strong3: "c_lpoakhaven", today: "c_lpbirchwood" };
const NAME = Object.fromEntries([...PICKABLE.map(([id, n]) => [id, n]), ...DEALS]) as Record<string, string>;
const gone = (companyId: string, fn: string, d: number) => ({ companyId, fn, kind: "full-time", level: "VP", at: `${day(d)}T06:00:00.000Z`, seenAt: iso(d + 40) });
const LATE_ROWS = [gone(LATE.strong3, "Sales", 3), gone(LATE.today, "Sales", 0), gone(SENT3, "Sales", 3), gone(SENT0[0], "Sales", 0)];

async function main() {
  const T = await import("../lib/table");
  const R = await import("../lib/radar");
  const M = await import("../lib/movesView");
  const D = await import("../lib/dayList");
  const Y = await import("../lib/today");
  const pub = T.tableInternals.pubId;
  const now = iso();
  const view = (w: Who, range: string | null, d: string | null = null) => R.radarView(TOK[w], d, now, range);
  const ids = (v: { rows: { id: string }[] } | null) => (v?.rows ?? []).map((r) => r.id);
  const added = [WEAK, LATE.strong3, LATE.today].map(pub);
  const sentToday = SENT0.map(pub);
  type Row = { id: string; band?: string; day?: string; lines: string[]; name?: string };
  const rows = (v: { rows: unknown[] } | null) => (v?.rows ?? []) as Row[];
  const link = async (w: Who) => JSON.stringify(await Promise.all([day(0), day(3)].flatMap((d) => [view(w, null, d), view(w, "auto", d)]).map(async (v) => rows(await v).map((r) => [r.id, r.band, r.lines, r.day]))));
  const home = async (w: Who) => {
    const [d, t, m] = [await D.homeDay(TOK[w], "UTC", t0), await Y.todayView(TOK[w], null, t0), await M.movesFor(TOK[w], { nowMs: t0 })];
    return { d: d!, t: t!, m: m!, picks: JSON.stringify(d!.picks.map((p) => [p.co.id, p.co.name, p.head, p.signal, p.can, p.state])), moves: JSON.stringify([m!.wire.list.map((x) => [x.id, x.row.band, x.row.lines]), m!.best, m!.wire.free ?? null, t!.moves!.list.map((x) => x.id)]) };
  };
  const was = Object.fromEntries(await Promise.all(WHO.map(async (w) => [w, { link: await link(w), home: await home(w) }] as const)));
  check("before they come in, today's and the strong one are not listed", ![LATE.strong3, LATE.today].map(pub).some((id) => ids(was.NEW.home.m.radar).includes(id)));
  await T.tableInternals.mutate((s) => void (s.leaderDepartures = [...(s.leaderDepartures ?? []), ...LATE_ROWS] as never));

  console.log("\n1. The ranges and the other readers");
  const v = await view("NEW", "30d");
  const rowOf = (c: string) => rows(v).find((r) => r.id === pub(c));
  check("the weaker signal of a delivery's day is listed on that day", rowOf(WEAK)?.day === day(3) && rowOf(WEAK)?.band === "Low", rowOf(WEAK));
  check("the strong one of that day, and this morning's after its delivery", rowOf(LATE.strong3)?.day === day(3) && rowOf(LATE.today)?.day === day(0));
  check("no company is listed twice", new Set(ids(v)).size === ids(v).length);
  check("a company already sent keeps what was sent first, then its own new signal, on the day it was sent", rowOf(SENT3)?.lines[0] === "Hired a fractional CMO" && (rowOf(SENT3)?.lines.length ?? 0) > 1 && rowOf(SENT3)?.day === day(3), rowOf(SENT3));
  const seedNow = await T.loadSeed();
  const s = await T.loadState();
  const me = T.memberByToken(seedNow, TOK.NEW, s)!;
  const days = R.crystalModel(seedNow, s, me, "range", t0).byDay;
  for (const d of [0, 3]) {
    const l = days.get(day(d)) ?? [];
    const first = l.findIndex((x) => x.u);
    check(`${d ? "three days ago" : "today"}: what was sent comes first, then the rest`, first === (d ? 1 : SENT0.length) && l.slice(0, first).every((x) => x.k.startsWith("hire:sent-")), l.map((x) => [x.k, x.u]));
  }
  check("no signal is listed twice", ((ks) => new Set(ks).size === ks.length)([...days.values()].flat().map((x) => x.k)));
  const latest = await view("NEW", null);
  check("the latest day lists today's after what was sent", ids(latest).slice(0, 3).join() === sentToday.join() && ids(latest).includes(pub(LATE.today)), ids(latest));
  const ball = await R.crystalPublicIds(TOK.NEW, t0);
  check("each company listed is one of the member's Crystal Ball companies", ids(v).every((id) => ball.has(id)) && added.every((id) => ball.has(id)));
  const by = R.crystalRowsOf(seedNow, s, me, t0);
  check("a company sent is spoken for by what was sent", by.get(SENT3)?.l === "Hired a fractional CMO" && !by.get(SENT3)?.u && !!by.get(WEAK)?.u);
  check("nothing of it is kept in the state", !JSON.stringify(s.radar).includes('"u":1'));
  check("Why not calls none of them held back", !(v!.out ?? []).some((o) => added.includes(o.id)), v!.out);

  console.log("\n2. A day opened from a link");
  for (const w of WHO) check(`${w}: exactly what was sent, word for word`, (await link(w)) === was[w].link);

  for (const w of WHO) {
    const h = await home(w);
    console.log(`\n3 to 5. ${w}`);
    check("Home's picks are the ones already seen", h.picks === was[w].home.picks && h.d.picks.length > 0, [was[w].home.picks, h.picks]);
    check("Today's moves too, with the same words", h.moves === was[w].home.moves, [was[w].home.moves, h.moves]);
    const page = (await M.crystalPage(TOK[w], null, "auto", t0))!;
    const week = (await M.crystalPage(TOK[w], null, "7d", t0))!;
    check("the badge is the page's count", h.t.radar!.listed === page.rows.length, [h.t.radar!.listed, page.rows.length]);
    check("See all N signals is the 7 days' count", h.d.market.listed === week.rows.length && h.d.market.week === ((week as { total?: number }).total ?? week.rows.length), [h.d.market, week.rows.length]);
    check("the page counts them", added.every((id) => ids(page).includes(id)) && page.ranges!.find((r) => r.range === "30d")!.companies === page.rows.length, [page.ranges, ids(page)]);
    if (w !== "FREE") continue;
    check("Free: its one company for 0 credits is the same one", !!h.m.wire.free && h.m.wire.free === was[w].home.m.wire.free);
    const told = JSON.stringify([page, week, h.d, h.t, await R.radarView(TOK[w], null, now)]);
    check("Free: an added row is described, never named", ![WEAK, LATE.strong3, LATE.today].some((c) => told.includes(NAME[c])) && added.every((id) => !(rows(page).find((r) => r.id === id)?.name)));
    for (const c of [WEAK, LATE.today]) {
      const r = await T.perform(TOK[w], { type: "unlock", entity: "company", id: pub(c), field: "identity", from: "crystal" } as never, "https://post.example.com").then(() => "opened", (e) => String((e as Error).message));
      check("Free: an added company does not open for 0 credits", r !== "opened" && !(await T.loadState()).unlocks?.[ID.FREE], r);
    }
  }
}

main()
  .catch((e) => check("the suite ran to its end", false, String((e as Error)?.stack ?? e)))
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passes} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
  });
