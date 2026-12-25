/**
 * The day's companies turn over when the member's own day does (owner, Dec 23, 2026).
 *
 *   npx tsx scripts/test-local-day.mts
 *
 * Three companies added at 9am, 8pm and 11:59pm stay in their places until the member's midnight, in their own time zone,
 * and the next morning brings the next three, never one already in the pipeline. Home, Crystal Ball's page, todays_moves,
 * Today and the morning email agree each time, though only Home has a browser to ask: the others read the last zone it
 * sent (State.zones). Eastern, Sydney (ahead of UTC), both daylight saving nights, and no zone known. In process, on
 * a clock of its own, one process a case. Every company, person and token is made up (scripts/homeLoopWorld.mts).
 *
 * And a follow-up is due on the member's own day: the morning email, Your pipeline and my_pipeline name it from their
 * midnight, not before and not a day late, and the email says it once. Sydney, Honolulu, Kolkata, and no zone known.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ID, TOK, WORLD_UNSET, deal, worldEnv, writeWorld } from "./homeLoopWorld.mts";

const ROOT = path.resolve(import.meta.dirname, "..");
const HOUR = 3_600_000;
/** [the zone Home sends, the zone the member lives by, the first day at midnight UTC of its date] */
const CASES: Record<string, { sent: string | null; zone: string; day: string; hours?: number }> = {
  eastern: { sent: "America/New_York", zone: "America/New_York", day: "2026-12-22" },
  sydney: { sent: "Australia/Sydney", zone: "Australia/Sydney", day: "2026-12-22" },
  "clocks go forward": { sent: "America/New_York", zone: "America/New_York", day: "2026-03-08", hours: 23 },
  "clocks go back": { sent: "America/New_York", zone: "America/New_York", day: "2026-11-01", hours: 25 },
  "zone not known": { sent: null, zone: "UTC", day: "2026-12-22" },
};
/** The follow-ups' cases: the zone the member lives in, null when none is known. */
const FOLLOWS: Record<string, string | null> = {
  "follow-ups in Sydney": "Australia/Sydney",
  "follow-ups in Honolulu": "Pacific/Honolulu",
  "follow-ups in Kolkata": "Asia/Kolkata",
  "follow-ups, zone not known": null,
};
/** A flight between two mornings: where the member was when the email went, and where they are next. */
const FLIGHTS: Record<string, [string, string]> = {
  "a flight east, Los Angeles to Sydney": ["America/Los_Angeles", "Australia/Sydney"],
  "a flight west, Sydney to Los Angeles": ["Australia/Sydney", "America/Los_Angeles"],
};
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 900)}`}`);
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The moment it is `hh:mm` on `day` in `zone`. */
function at(day: string, hhmm: string, zone: string): number {
  const f = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const want = Date.parse(`${day}T${hhmm}:00Z`);
  let ms = want;
  for (let k = 0; k < 3; k++) ms += want - Date.parse(`${f.format(new RealDate(ms)).replace(" ", "T")}:00Z`);
  return ms;
}
const RealDate = Date;
let shift = 0;
/** The clock every module reads. It runs on from the moment it is set to. */
function setClock(ms: number) {
  shift = ms - RealDate.now();
}
/** Every module's Date runs on that clock from here on. */
function ownClock(ms: number) {
  globalThis.Date = class extends RealDate {
    constructor(...a: unknown[]) {
      if (a.length) super(...(a as [number]));
      else super(RealDate.now() + shift);
    }
    static now() {
      return RealDate.now() + shift;
    }
  } as DateConstructor;
  setClock(ms);
}
/** The emails Merlin sends from here on. Nothing leaves the machine. */
function caughtMail() {
  const mails: { to: string[]; subject: string; html: string; text: string }[] = [];
  globalThis.fetch = (async (url: string, init?: { body?: string }) => {
    if (String(url).includes("api.resend.com") && init?.body) mails.push(JSON.parse(init.body));
    return new Response('{"id":"made-up"}', { status: 200 });
  }) as typeof fetch;
  return mails;
}
const plus = (day: string, n: number) => new RealDate(Date.parse(`${day}T00:00:00Z`) + n * 24 * HOUR).toISOString().slice(0, 10);

const EXTRA: [string, string, string, number][] = [
  ["c_lpsablefin", "Sablefin Data", "Head of Sales", 6], ["c_lpgorsehill", "Gorsehill Cloud", "VP of Sales", 7], ["c_lpmarlowbay", "Marlowbay Apps", "Fractional CRO", 8],
  ["c_lptamarack", "Tamarackly", "Head of Sales", 9], ["c_lpvetchley", "Vetchley Systems", "VP of Sales", 10],
];

async function oneCase(name: string) {
  const c = CASES[name];
  const D = [0, 1, 2, 3, 4].map((n) => plus(c.day, n));
  const start = at(D[0], "09:00", c.zone);
  ownClock(start);

  const dir = mkdtempSync(path.join(tmpdir(), "rn-local-day-"));
  writeWorld(dir, start);
  // Ten companies with an opening for them, so three days of three can be told apart from the one left over.
  const seedFile = path.join(dir, "intel-seed.json");
  const stateFile = path.join(dir, "intel.json");
  const seed = JSON.parse(readFileSync(seedFile, "utf8"));
  const state = JSON.parse(readFileSync(stateFile, "utf8"));
  const co = seed.companies[0];
  const seat = seed.engagements[0];
  for (const [id, title, role, ago] of EXTRA) {
    seed.companies.push({ id, fields: { ...co.fields, name: title, website: `${title.toLowerCase().replace(/[^a-z]+/g, "")}.example` } });
    seed.engagements.push({ ...seat, id: `e_${id.slice(2)}`, companyId: id, fields: { ...seat.fields, role, posting: `https://jobs.example/${id}` } });
    state.scan.roles[id] = { ...Object.values(state.scan.roles as object)[0], engagementId: `e_${id.slice(2)}`, companyId: id, url: `https://jobs.example/${id}`, firstSeen: new RealDate(start - ago * 24 * HOUR).toISOString(), postedAt: new RealDate(start - ago * 24 * HOUR).toISOString() };
  }
  writeFileSync(seedFile, JSON.stringify(seed));
  writeFileSync(stateFile, JSON.stringify(state));
  Object.assign(process.env, worldEnv(dir), { RESEND_API_KEY: "re_made_up", RN_EMAIL_FROM: "Merlin <post@example.com>" });
  for (const k of WORLD_UNSET) if (k !== "RESEND_API_KEY") delete process.env[k];
  const mails = caughtMail();

  const T = await import("../lib/table");
  // The checks also run against the code from before the fix, which had none of these.
  const keepZone = (T as { keepZone?: (t: string, z: unknown) => Promise<void> }).keepZone;
  const { homeDay } = await import("../lib/dayList");
  const { dayHead } = await import("../lib/dayTypes");
  const { crystalPage, movesFor } = await import("../lib/movesView");
  const { todayView } = await import("../lib/today");
  const { todaysMoves } = await import("../lib/mcp/tools");
  const { runRadar } = await import("../lib/radar");
  const BASE = "https://post.example.com";
  const act = (a: Record<string, unknown>) => T.perform(TOK.NEW, a as never, BASE);
  const names = new Map<string, string>(seed.companies.map((x: { id: string; fields: { name: string } }) => [T.tableInternals.pubId(x.id), x.fields.name]));
  const say = (ids: string[]) => ids.map((x) => names.get(x) ?? x);

  const home = async () => {
    await keepZone?.(TOK.NEW, c.sent);
    return (await homeDay(TOK.NEW, c.sent))!;
  };
  /** Home now, and every other surface with it: the companies still open are the same ones in the same order. */
  const read = async (when: string) => {
    const d = await home();
    const open = d.picks.filter((p) => p.state === "open").map((p) => p.co.id);
    const page = (await crystalPage(TOK.NEW))!;
    const got = {
      moves: (await movesFor(TOK.NEW))!.wire.list.map((w) => w.id),
      page: page.rows.slice(0, open.length).map((r) => r.id),
      connector: ((await todaysMoves({ member: (await T.memberForToken(TOK.NEW))!, origin: BASE } as never)) as { moves: { company_id: string }[] }).moves.map((m) => m.company_id),
      today: ((await todayView(TOK.NEW))!.moves?.list ?? []).map((m: { id: string }) => m.id),
    };
    const off = Object.entries(got).filter(([, ids]) => !same(ids, open));
    check(`${when}: Crystal Ball, todays_moves and Today have Home's companies`, !off.length, { home: say(open), ...Object.fromEntries(off.map(([k, ids]) => [k, say(ids)])) });
    return { d, open, states: d.picks.map((p) => p.state) };
  };
  const add = (id: string) => act({ type: "pipeline.add", companyIds: [id], from: "crystal" });
  // The day's scan still lists every opening.
  const listed = () => T.tableInternals.mutate((s) => void Object.values(s.scan!.roles!).forEach((r) => (r.lastSeen = new Date().toISOString())));

  const one = await read("9:00am");
  check("the morning has three companies", same(one.states, ["open", "open", "open"]), one.states);
  const first = one.d.picks.map((p) => p.co.id);
  await add(first[0]);
  setClock(at(D[0], "19:01", c.zone));
  const eve = await read("7:01pm");
  check("7:01pm: the one added at 9am keeps its place and no new one slides in", same(eve.d.picks.map((p) => p.co.id), first) && same(eve.states, ["added", "open", "open"]), [say(first), say(eve.d.picks.map((p) => p.co.id)), eve.states]);
  setClock(at(D[0], "20:00", c.zone));
  await add(first[1]);
  setClock(at(D[0], "23:59", c.zone));
  await add(first[2]);
  const late = await read("11:59pm");
  check("11:59pm: all three are in their targets, and the headline says so", same(late.d.picks.map((p) => p.co.id), first) && late.states.every((s) => s === "added") && / next\.$/.test(dayHead(late.d)), [late.states, dayHead(late.d)]);
  const last = late.d.picks.find((p) => p.co.id === first[2])!;
  await act({ type: "pipeline.remove", id: last.entry! });
  const undone = await read("11:59pm, Undo");
  check("Undo the same day gives the company back in its place", same(undone.d.picks.map((p) => p.co.id), first) && same(undone.states, ["added", "added", "open"]), undone.states);
  await add(first[2]);
  check("the first day is on the page as the member's own", late.d.day === D[0], late.d.day);

  // Past midnight on their own clock, and the next morning.
  setClock(at(D[1], "00:01", c.zone));
  if (c.hours) check(`that day is ${c.hours} hours long`, Math.round((at(D[1], "00:00", c.zone) - at(D[0], "00:00", c.zone)) / HOUR) === c.hours);
  await listed();
  const night = await read("12:01am");
  check("12:01am: three new companies, none of them already in the pipeline", night.d.day === D[1] && same(night.states, ["open", "open", "open"]) && !night.open.some((id) => first.includes(id)), [night.d.day, say(night.d.picks.map((p) => p.co.id)), night.states]);
  setClock(at(D[1], "09:30", c.zone));
  await listed();
  const morning = await read("9:30am");
  check("9:30am: still the same three new ones, and a headline that counts them", same(morning.open, night.open) && dayHead(morning.d) === "3 companies to target today.", [say(night.open), say(morning.open), dayHead(morning.d)]);
  const yest = morning.d.targets.filter((t) => first.includes(t.co.id)).map((t) => t.addedWords ?? null);
  check("yesterday's three wait in Your targets with yesterday's date", yest.length === 3 && !JSON.stringify(yest).includes("today"), yest);
  await runRadar({ now: new Date().toISOString(), force: true, origin: BASE });
  const mail = mails.find((m) => m.to.includes("loop-new@example.com"));
  // The day's run lists the morning's companies, and Home reads that list: the two are read after it.
  const sent = await read("after the morning email");
  const lead = /YOUR 3 MOVES TODAY([\s\S]*?)MORE IN YOUR/.exec(mail?.text ?? "")?.[1] ?? "";
  const spots = sent.open.map((id) => lead.indexOf(names.get(id)!));
  check("the morning email's moves are Home's three, in the same order", spots.length === 3 && spots.every((n, k) => n >= 0 && (!k || n > spots[k - 1])), { spots, home: say(sent.open), lead });
  check("the morning email's moves hold none of yesterday's", !!lead && first.every((id) => !lead.includes(names.get(id)!)), lead);
  for (const id of sent.open) await add(id);

  setClock(at(D[2], "09:00", c.zone));
  await listed();
  const third = await read("two days on");
  check("two days on: three more, none seen before", third.open.length === 3 && !third.open.some((id) => [...first, ...sent.open].includes(id)), say(third.open));
  for (const id of third.open) await add(id);
  setClock(at(D[3], "09:00", c.zone));
  await listed();
  const few = await read("one company left");
  check("one company left: it stands alone, with no filler", few.d.picks.length === 1 && few.open.length === 1 && dayHead(few.d) === "1 company to target today.", [say(few.open), dayHead(few.d)]);
  for (const id of few.open) await add(id);
  setClock(at(D[4], "09:00", c.zone));
  await listed();
  const none = await read("none left");
  check("none left: the page says so and points to the targets", none.d.picks.length === 0 && dayHead(none.d) === "No new companies today. Your targets are next.", dayHead(none.d));

  if (name === "eastern") {
    // A day whose moves were all marked done stays done until the member's own midnight, then new ones come.
    setClock(at(D[4], "20:00", c.zone));
    await keepZone?.(TOK.DAY1, c.sent);
    const days = (await T.loadState()).radar!.members[ID.DAY1].days!;
    // The latest list holds three of the companies; the days before it hold the rest.
    const key = Object.keys(days).sort().at(-1)!;
    const latest = days[key].slice(0, 3).map((x) => x.c);
    await T.tableInternals.mutate((s) => {
      const m = s.radar!.members[ID.DAY1];
      m.days = { [plus(key, -1)]: m.days![key], [key]: m.days![key].slice(0, 3) };
      (s.moves ??= {})[ID.DAY1] = { ...s.moves?.[ID.DAY1], done: Object.fromEntries(latest.map((id) => [id, new Date().toISOString()])) };
    });
    const n = async () => (await movesFor(TOK.DAY1))!.wire.list.length;
    const tonight = await n();
    setClock(at(D[4], "23:58", c.zone));
    const lateNight = await n();
    setClock(at(plus(D[4], 1), "00:01", c.zone));
    await listed();
    const after = await n();
    check("a day marked done stays done until midnight, then brings new moves", latest.length === 3 && tonight === 0 && lateNight === 0 && after > 0, [latest.length, tonight, lateNight, after]);
    await kept(T);
  }
  rmSync(dir, { recursive: true, force: true });
}

/** Two follow-ups due on one day and one due five days on, for a member in this zone, and no opening anywhere: the email has them to say or nothing. */
async function followUps(name: string) {
  const zone = FOLLOWS[name] ?? "UTC";
  const D = (n: number) => plus("2026-12-22", n);
  const start = at(D(-2), "09:00", zone);
  ownClock(start);
  const dir = mkdtempSync(path.join(tmpdir(), "rn-local-day-"));
  writeWorld(dir, start);
  const seedFile = path.join(dir, "intel-seed.json");
  const stateFile = path.join(dir, "intel.json");
  writeFileSync(seedFile, JSON.stringify({ ...JSON.parse(readFileSync(seedFile, "utf8")), engagements: [] }));
  const state = JSON.parse(readFileSync(stateFile, "utf8"));
  const due = (id: string, companyId: string, stage: string, day: string) => ({ ...deal(id, companyId, stage, start, { ago: 3, to: { name: "Ana Reyesmade", role: "CEO" } }), due: day });
  const entries = [due("plnewa", "c_lphalcyon", "sent", D(0)), due("plnewb", "c_lpjunipergr", "proposal", D(0)), due("plnewc", "c_lptidewater", "sent", D(5))];
  writeFileSync(stateFile, JSON.stringify({ ...state, scan: { ...state.scan, roles: {} }, radar: { ...state.radar, members: {} }, pipeline: { [ID.NEW]: { entries, intros: [] } }, ...(FOLLOWS[name] ? { zones: { [ID.NEW]: zone } } : {}) }));
  Object.assign(process.env, worldEnv(dir), { RESEND_API_KEY: "re_made_up", RN_EMAIL_FROM: "Merlin <post@example.com>" });
  for (const k of WORLD_UNSET) if (k !== "RESEND_API_KEY") delete process.env[k];
  const mails = caughtMail();
  const T = await import("../lib/table");
  const { pipelineViewFor } = await import("../lib/pipelineActions");
  const { myPipeline } = await import("../lib/mcp/tools");
  const { runRadar } = await import("../lib/radar");
  const { localDay } = await import("../lib/localDay");
  const BASE = "https://post.example.com";

  /** The morning email's run, now: what it sent the member. */
  const run = async () => {
    const n = mails.length;
    await runRadar({ now: new Date().toISOString(), force: true, origin: BASE });
    return mails.slice(n).filter((m) => m.to.includes("loop-new@example.com"));
  };
  /** The deals due now, on the page and in the connector, and what the two of that day say their next step is. */
  const lists = async () => {
    const v = (await pipelineViewFor(TOK.NEW))!;
    const c = (await myPipeline({ member: (await T.memberForToken(TOK.NEW))!, origin: BASE } as never)) as { follow_ups_due: { entry_id: string }[] };
    const ids = (xs: string[]) => xs.sort().join();
    return [ids(v.due.map((x) => x.id)), ids(c.follow_ups_due.map((x) => x.entry_id)), ...["plnewa", "plnewb"].map((id) => v.entries.find((e) => e.id === id)!.next)];
  };
  const ASKS = "No reply seen. Did they reply by email?";
  const both = "plnewa,plnewb";

  setClock(at(D(-1), "23:50", zone));
  const eve = await run();
  check("11:50pm the night before: no email, and nothing is due", !eve.length && same(await lists(), ["", "", "Follow up Dec 22", "Check in Dec 22"]), [eve.map((m) => m.subject), await lists()]);
  setClock(at(D(0), "00:10", zone));
  const on = await run();
  check("12:10am on the day: the email says both are due", on.length === 1 && /2 follow-ups due$/.test(on[0].subject) && on[0].text.includes("Halcyon Freight") && on[0].text.includes("Juniper Grid") && !on[0].text.includes("Tidewater"), on.map((m) => [m.subject, m.text.slice(0, 400)]));
  check("12:10am on the day: Your pipeline and my_pipeline say the same", same(await lists(), [both, both, ASKS, "Check in today"]), await lists());
  setClock(at(D(0), "23:50", zone));
  check("11:50pm that day: due today still, never overdue, and no second email", same(await lists(), [both, both, ASKS, "Check in today"]) && !(await run()).length, await lists());
  setClock(at(D(1), "00:10", zone));
  const next = await run();
  check("12:10am the day after: overdue, and no second email about the same two", !next.length && same(await lists(), [both, both, ASKS, "Check in, overdue"]), [next.map((m) => m.subject), await lists()]);
  // The hour the run keeps on its own (13:00 UTC), day by day.
  const came: string[] = [];
  for (let n = 1; n <= 7; n++) {
    setClock(Date.parse(`${D(n)}T13:05:00Z`));
    for (const m of await run()) came.push(`${localDay(Date.now(), zone)}: ${m.text.includes("Tidewater Apps")}`);
  }
  check("on the run's own hour, the third comes once, on its own day where they live", same(came, [`${D(5)}: true`]), came);
  rmSync(dir, { recursive: true, force: true });
}

/** The morning email of someone who flew since the last one: each follow-up is listed on its own day there, and none sends an email twice. */
async function flies(name: string) {
  const [from, to] = FLIGHTS[name];
  const D = (n: number) => plus("2026-12-22", n);
  const start = at(D(-2), "09:00", from);
  ownClock(start);
  const dir = mkdtempSync(path.join(tmpdir(), "rn-local-day-"));
  writeWorld(dir, start);
  const seedFile = path.join(dir, "intel-seed.json");
  const stateFile = path.join(dir, "intel.json");
  writeFileSync(seedFile, JSON.stringify({ ...JSON.parse(readFileSync(seedFile, "utf8")), engagements: [] }));
  const state = JSON.parse(readFileSync(stateFile, "utf8"));
  const due = (id: string, companyId: string, day: string) => ({ ...deal(id, companyId, "sent", start, { ago: 3, to: { name: "Ana Reyesmade", role: "CEO" } }), due: day });
  const entries = [due("plnewa", "c_lphalcyon", D(0)), due("plnewb", "c_lpjunipergr", D(1))];
  writeFileSync(stateFile, JSON.stringify({ ...state, scan: { ...state.scan, roles: {} }, radar: { ...state.radar, members: {} }, pipeline: { [ID.NEW]: { entries, intros: [] } }, zones: { [ID.NEW]: from } }));
  Object.assign(process.env, worldEnv(dir), { RESEND_API_KEY: "re_made_up", RN_EMAIL_FROM: "Merlin <post@example.com>" });
  for (const k of WORLD_UNSET) if (k !== "RESEND_API_KEY") delete process.env[k];
  const mails = caughtMail();
  const T = await import("../lib/table");
  const { runRadar } = await import("../lib/radar");
  const run = async () => {
    const n = mails.length;
    await runRadar({ now: new Date().toISOString(), force: true, origin: "https://post.example.com" });
    return mails.slice(n).filter((m) => m.to.includes("loop-new@example.com")).map((m) => [m.text.includes("Halcyon Freight"), m.text.includes("Juniper Grid")]);
  };
  const east = to === "Australia/Sydney";
  // The email goes on the 22nd where they are: 9am in Los Angeles is the 23rd in Sydney already.
  setClock(at(D(0), east ? "09:00" : "08:00", from));
  check("the first email lists the one due that day", same(await run(), [[true, false]]));
  await T.keepZone(TOK.NEW, to);
  if (east) {
    setClock(at(D(1), "10:00", to));
    check("the 23rd in Sydney: the email comes, with the one due that day", same(await run(), [[true, true]]));
  } else {
    setClock(at(D(0), "08:00", to));
    check("still the 22nd in Los Angeles: no second email about the same one", same(await run(), []));
    setClock(at(D(1), "08:00", to));
    check("the 23rd in Los Angeles: the email comes, with the one due that day", same(await run(), [[true, true]]));
  }
  setClock(at(D(1), "23:00", to));
  check("later that day: no second email", same(await run(), []));
  rmSync(dir, { recursive: true, force: true });
}

/** The zone the member's browser sends: kept, checked, private and gone with the account. */
async function kept(T: typeof import("../lib/table")) {
  const { stateVersion } = T;
  const zones = async () => (await T.loadState()).zones ?? {};
  check("the member's last zone is kept", same((await zones())[ID.NEW], "America/New_York"), await zones());
  const v = stateVersion();
  await Promise.all([1, 2, 3].map(() => T.keepZone(TOK.NEW, "America/New_York")));
  check("the same zone again writes nothing", stateVersion() === v, [v, stateVersion()]);
  for (const bad of ["Mars/Olympus", "+05:00", "../../etc", "", null, undefined, 7, "A".repeat(65), "__proto__"]) await T.keepZone(TOK.NEW, bad);
  await T.keepZone("tok-nobody-made-up", "Europe/Paris");
  await T.keepZone(null, "Europe/Paris");
  check("a zone that is not one, or from nobody, writes nothing", stateVersion() === v && !JSON.stringify(await zones()).includes("Paris"), await zones());
  const { realZone } = await import("../lib/localDay");
  check("an older name for a zone is kept as the zone", realZone("US/Eastern") === "America/New_York" && realZone("UTC") === "UTC", [realZone("US/Eastern"), realZone("UTC")]);

  // Through the page's own request, as Home sends it.
  const { GET } = await import("../app/api/table/route");
  const { NextRequest } = await import("next/server");
  const ask = (tok: string, q: string) => GET(new NextRequest(`https://post.example.com/api/table?${q}`, { headers: { cookie: `rn_table=${tok}` } }), undefined as never) as Promise<Response>;
  const r = await ask(TOK.LONG, "home=1&tz=Asia%2FTokyo");
  for (let k = 0; k < 40 && !(await zones())[ID.LONG]; k++) await new Promise((f) => setTimeout(f, 50));
  check("Home's own read keeps the zone it came with", r.status === 200 && (await zones())[ID.LONG] === "Asia/Tokyo", [r.status, await zones()]);
  check("Home answers in that zone's day", ((await r.json()) as { day: string }).day === new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(new Date()));

  const seen = [JSON.stringify(await T.buildView(TOK.NEW)), JSON.stringify(await T.buildView(TOK.LONG))].join();
  check("nobody's table carries a time zone", !/Asia\/Tokyo|America\/New_York/.test(seen));
  // Closed: the zone goes with the account.
  await T.tableInternals.mutate((s, seed) => T.tableInternals.purgeMember(s, seed, ID.LONG, new Date().toISOString()));
  check("closing the account removes the zone", !(await zones())[ID.LONG] && !!(await zones())[ID.NEW], await zones());

  // A page left open: the clock turning over asks once, not every time it looks.
  const { dayTurned } = await import("../app/post/ui3/homeDayStore");
  const t = Date.now();
  check("a page left open reads the new day once", !dayTurned("2026-12-22", "2026-12-22", t) && !dayTurned(null, "2026-12-23", t) && dayTurned("2026-12-22", "2026-12-23", t) && !dayTurned("2026-12-22", "2026-12-23", t + 20_000) && !dayTurned("2026-12-23", "2026-12-23", t + 40_000));
  let more = 0;
  for (let k = 1; k <= 24 * 180; k++) if (dayTurned("2026-12-22", "2026-12-23", t + k * 20_000)) more++;
  check("a read that failed is asked again a few times and no more", more >= 2 && more <= 6, more);
}

const mine = process.argv[2];
if (mine) {
  await (mine in FLIGHTS ? flies(mine) : mine in FOLLOWS ? followUps(mine) : oneCase(mine)).catch((e) => check(`${mine} ran`, false, String((e as Error).stack ?? e)));
  console.log(`COUNT ${passed} ${failed}`);
  process.exit(failed ? 1 : 0);
}
for (const name of [...Object.keys(CASES), ...Object.keys(FOLLOWS), ...Object.keys(FLIGHTS)]) {
  console.log(`\n${name}`);
  const r = spawnSync(process.execPath, [...process.execArgv, path.join(ROOT, "scripts/test-local-day.mts"), name], { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, env: process.env });
  const n = /^COUNT (\d+) (\d+)$/m.exec(r.stdout);
  console.log((r.stdout + (n && !Number(n[2]) ? "" : r.stderr.slice(-3000))).split("\n").filter((l) => /^(PASS|FAIL) /.test(l) || (!n && l)).join("\n"));
  passed += Number(n?.[1] ?? 0);
  failed += Number(n?.[2] ?? 1);
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
