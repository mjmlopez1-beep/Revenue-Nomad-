/**
 * The new Home (RN_HOME4, lib/home4.ts, app/post/ui3/home4; the owner's drawing of Dec 30, 2026), in every state of scripts/home4World.mts:
 *
 *   npx tsx scripts/test-home4.mts                                      who has it, the day on the server, which card leads, the words
 *   npm run build && HOME4_PORT=4862 npx tsx scripts/test-home4.mts      and then the page, in Chromium at 1440 and 390
 */
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { TOK, WORLD_UNSET, worldEnv } from "./homeLoopWorld.mts";
import { STATES, id4, tok4, writeHome4, type Plan4, type State4 } from "./home4World.mts";
import { oneDay } from "./oneDay.mjs";
import { findPlaywright } from "./perf-pages.mts";

await oneDay(3);
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `\n     got ${JSON.stringify(got)?.slice(0, 900)}`}`);
};
const ROOT = path.join(import.meta.dirname, "..");
const PORT = Number(process.env.HOME4_PORT ?? 0);
const dir = mkdtempSync(path.join(tmpdir(), "rn-home4-"));
const world = (name: string) => {
  const d = path.join(dir, name);
  mkdirSync(d);
  writeHome4(d);
  return d;
};
const LOOK = { RN_UI2: "on", RN_WARM2: "1", RN_LOOK2: "1", RN_LOOK_HOME: "1", RN_JOBS: "0" };
Object.assign(process.env, worldEnv(world("a")), LOOK, { RN_ADMIN_EMAILS: "loop-new@example.com,loop-long@example.com" });
const UNSET = [...WORLD_UNSET, "RN_HOME3", "RN_HOME4", "RN_SETUP3", "RN_FIRST_REPLY", "RN_FIRSTDAY", "RN_SESSION", "DATABASE_URL"];
for (const k of UNSET) delete process.env[k];

const T = await import("../lib/table");
const D = await import("../lib/dayList");
const P = await import("../app/post/ui3/home4/plan");
const now = Date.now();
const me = async (tok: string) => (await T.buildView(tok)).me as Any;
const dayOf = async (tok: string): Promise<Any> => D.homeDay(tok, "UTC", now, null, "look");
/** Which card leads in each state, on Pro and on Free (where the company is locked until it is opened). */
const LEADS: Record<State4, [string | null, string]> = {
  target: ["best", "best"], note: ["note", "note"], way: ["note", "best"], nobody: ["way", "best"], asked: ["sent", "sent"], sent: ["sent", "sent"], reply: ["follow", "follow"],
  late: ["follow", "follow"], done: ["done", "done"], steps: ["follow", "follow"], alone: ["best", "best"], empty: ["empty", "empty"], week4: ["follow", "follow"], away: ["best", "best"], stop: ["follow", "follow"], first: ["best", "best"], ended: [null, "best"], endedgave: [null, "note"], endedaha: [null, "best"],
};
const has = (s: State4, p: Plan4) => LEADS[s][p === "pro" ? 0 : 1] !== null;
const every = STATES.flatMap((s) => (["pro", "free"] as const).filter((p) => has(s, p)).map((p) => [s, p] as const));

try {
  console.log("\n1. Who has it");
  check("off: Me says nothing of it", !("home4" in (await me(TOK.NEW))));
  const was = await dayOf(tok4("note", "pro"));
  check("off: the day carries no note and nothing put away", !("note" in was) && !was.targets.some((t: Any) => "later" in t), was);
  process.env.RN_HOME4 = "owner";
  const { createTestMember } = await import("../lib/testMembers");
  await createTestMember(TOK.NEW, { plan: "free" });
  const mine = (await T.loadState()).members.at(-1)!.token;
  check("owner: the owner and the test members the owner made", (await me(TOK.NEW)).home4 === true && (await me(mine)).home4 === true);
  check("owner: nobody else, another admin included", ![await me(TOK.LONG), await me(TOK.FREE)].some((m) => m.home4));
  process.env.RN_HOME4 = "1";
  check("everyone at 1", (await me(TOK.FREE)).home4 === true);

  console.log("\n2. What leads, in every state");
  const { loadSeed, loadState } = T;
  const seed = (await loadSeed()) as Any;
  const names = new Map<string, string>(seed.companies.map((c: Any) => [c.id, c.fields.name]));
  for (const [s, p] of every) {
    const day = await dayOf(tok4(s, p));
    const pipe = ((await loadState()) as Any).pipeline?.[`mem_h4_${s}_${p}`]?.entries ?? [];
    const l = P.leadOf(day, pipe.map((e: Any) => ({ ...e, company: e.companyId, name: names.get(e.companyId) })), (e: Any) => (e.dates.sent ? new Date(e.dates.sent).toISOString().slice(0, 10) : null));
    check(`${s}, ${p}: ${LEADS[s][p === "pro" ? 0 : 1]} leads`, l.k === LEADS[s][p === "pro" ? 0 : 1], l);
    if (l.k === "note") check(`${s}, ${p}: the note is a whole one, to a person`, /^Hi \w+,/.test(l.note.body) && l.note.body.length > 80 && !!l.note.to && !/undefined|null/.test(l.note.body), l.note);
    else check(`${s}, ${p}: no card says a note is ready`, !day.note || l.k === "follow", day.note);
    if (l.k === "best") check(`${s}, ${p}: that company has no second card`, day.picks.filter((x: Any) => x.co.id !== P.leadCo(l)).length === day.picks.length - 1);
    if (p === "free") {
      const open = new Set<string>([...day.picks, ...day.targets].map((x: Any) => x.co.name).filter(Boolean));
      const shut = day.picks.filter((x: Any) => !x.co.name).length;
      const said = JSON.stringify([day.picks, day.note]);
      const told = [...names.values()].filter((n) => said.includes(n) && !open.has(n));
      check(`${s}, free: a locked company's name is nowhere in the cards (${shut} locked)`, told.length === 0, told);
    }
  }

  for (const [s, p] of every) {
    const n = (await dayOf(tok4(s, p))).picks.length;
    check(`${s}, ${p}: five companies${s === "empty" ? ", unless Merlin has none for them" : ""}`, s === "empty" ? n === 0 : n >= 5, n);
  }

  console.log("\n3. The words");
  check("how people say it", P.sayWay("Marcus Bell decides there.") === "Marcus is the decision maker." && P.sayWay("You know the CRO directly.") === "You know the CRO directly." && P.followWords({ kind: "late", act: "note", title: "Marcus Bell", why: "6 days overdue", co: null } as Any).p === "6 days overdue.");
  const back = (why: string) => P.followWords({ kind: "replied", act: "deal", title: "Marcus Bell replied", why, co: null } as Any).p;
  check("someone wrote back: the headline says so, and the line says when", back("Replied 3 days ago") === "3 days ago" && back("Replied yesterday") === "Yesterday" && back("Replied today") === "Today", back("Replied today"));
  const row = (level: string, direct = true) => ({ level, direct, via: "x" }) as Any;
  const own = { google: true, linkedin: true, csv: false };
  const map = (rows: Any[], locked = 0, o = own) => P.mapWords({ rows, locked, total: rows.length + locked, own: o });
  check("everyone counted has been in touch", map([row("warm"), row("warm"), row("warm")]).h === "You know people at 3 companies." && map([row("warm")]).button === "See who you know");
  check("one connection never in touch: connections, and the button too", map([row("warm"), row("cold"), row("warm")]).h === "You have connections at 3 companies." && map([row("cold")]).button === "See your connections");
  check("a locked one can't be checked: connections", map([row("warm")], 2).h === "You have connections at 3 companies.", map([row("warm")], 2));
  check("someone who works somewhere else is never at the company", !/ at /.test(map([row("cold", false)]).h) && /introduce you to/.test(map([row("warm", false)]).h));
  check("nothing connected: an example, and Google", map([], 0, { google: false, linkedin: false, csv: false }).kind === "example" && map([], 0, { google: false, linkedin: false, csv: false }).button === "Connect Google");
  check("Google is in: LinkedIn is what is left", map([], 0, { google: true, linkedin: false, csv: false }).button === "Add LinkedIn");
  check("steps put away: the headline says the count the mountain draws", P.stepsHead(7, 11, 1) === "You've done 7 of 11 steps.");
  check("the steps left", P.stepsHead(8, 11) === "Only 3 steps left." && P.stepsHead(10, 11) === "Only 1 step left." && P.stepsHead(5, 11) === "You've done 5 of 11 steps.");
  const pick = (x: Any) => ({ co: { id: "c", name: null, locked: true }, head: "", fits: true, facts: "SaaS · 51–200 people · Colorado", ...x }) as Any;
  check("a locked card says what it is, then why, and never twice", P.kindOf(pick({})) === "SaaS company" && P.reasonOf(pick({ head: "This company matches your ideal client on size." })) === "51–200 people · Colorado");
  const said = (head: string) => P.reasonOf(pick({ co: { id: "c", name: "Kestrel Bio" }, head: `Kestrel Bio ${head}` }));
  check("a reason reads on its own, and one fact is said one way", said("is similar to your client Northwind Labs.") === "Similar to your client Northwind Labs" && said("is hiring for Sales now.") === "Hiring for Sales" && said("is hiring for Sales.") === "Hiring for Sales", [said("is similar to your client Northwind Labs."), said("is hiring for Sales now.")]);
  {
    const { STEP_ASK } = await import("../app/post/stepAsks");
    const heads = Object.values(STEP_ASK).map((a) => a.head);
    check("who can introduce them is the map's line alone, and no two steps say the same", !heads.some((h) => /introduce you/.test(h)) && STEP_ASK.network.head === "Connect your network" && new Set(heads).size === heads.length, heads);
  }
  check("the name stands above the reason, not in it", P.reasonOf(pick({ co: { id: "c", name: "Kestrel Bio" }, head: "Kestrel Bio is hiring a fractional CRO." })) === "Hiring a fractional CRO");
  {
    // The lines the owner's review replaced: none is left on a page, in an email or in an answer.
    const files = ["app", "lib"].flatMap((d) => (readdirSync(path.join(ROOT, d), { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)).map((f) => path.join(ROOT, d, f)));
    const GONE = /Add who you find|New companies come in tomorrow|Then you get new companies|finds companies from your function|Finding who you know|become your warm ways in|See your best way into a company|acquired a stake|was open in your trial|(Here is|Here's) what your trial gave|conversations? opened"|a month in play[^"]*`|\} in play\.`|"Intro asked"|for an intro at |`An intro(duction)? at |about your intro at |is off Home\.|is off your lists?\.["`]|the day they visit\."|one more way to be found\."|Merlin line\."|days"\} late`|Late by \$|They've had a fractional \$|New owners usually bring in operators\$/;
    const left = files.flatMap((f) => readFileSync(f, "utf8").split("\n").filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l) && GONE.test(l)).map((l) => `${path.relative(ROOT, f)}: ${l.trim().slice(0, 120)}`));
    check("the old lines are gone everywhere", files.length > 500 && !left.length, left);
    check("someone at a locked company is named alone", /\$\{r\.to\.name\}\$\{r\.name \? ` at \$\{r\.name\}` : ""\}/.test(readFileSync(path.join(ROOT, "lib/dayList.ts"), "utf8")));
  }
  check("one is one company", P.cardsHead([pick({})], true) === "1 more company that fits you" && P.cardsHead([pick({ fits: undefined })], true) === "1 more company to go after");
  check("5 that fit, and 5 that don't all", P.cardsHead([pick({}), pick({})], true) === "2 more companies that fit you" && P.cardsHead([pick({}), pick({ fits: undefined })], false) === "2 companies to go after");

  console.log("\n3b. Done or put away stays that way (owner, Dec 31, 2026)");
  {
    const J = await import("../app/post/journey");
    const tok = tok4("away", "pro");
    const act = (a: Any) => T.perform(tok, a as never);
    const steps = (m: Any) => J.journeySteps(m, new Set(), { targets: 0 }).steps;
    let m = await me(tok);
    check("a deal that was lost doesn't bring back Add your first company to Pipeline", steps(m).find((x: Any) => x.key === "pipeline")!.done);
    const J2 = (off: string[]) => P.stepsLeft({ steps: steps(m), next: null }, off);
    check("every step left was put away: the path gives way to the pipeline", J2(m.asks.off).next === null && !!steps(m).find((x: Any) => !x.done), J2(m.asks.off));
    const four = J2([]).of - J2([]).done;
    check("a step put away isn't left, the path keeps its length, and the rest are numbered in a row", four === 4 && ((x) => x.left === 3 && x.of === J2([]).of && x.next?.key === "network" && x.steps.every((y, k) => y.n === k + 1))(J2(["slack"])), J2(["slack"]));
    check("the small link", P.stepsLink(2) === "2 steps left" && P.stepsLink(1) === "1 step left");
    check("their network put away: no example map", P.networkAway(m.asks.off, undefined) && !P.networkAway(["invite"], undefined) && P.networkAway([], { rest: ["people"] }) && !P.networkAway([], { rest: ["alerts"] }) && !P.networkAway([], {}));
    Object.assign(process.env, { RN_FIRSTDAY: "1", RN_SESSION: "1" });
    m = await me(tok);
    check("put away on one card, put away on every card: nothing comes back", m.session?.next === null && !m.session.back && m.session.site === true, m.session);
    // As the next day: what was put off is put a day further back.
    const id = id4("away", "pro");
    const nextDay = () => T.tableInternals.mutate((d: Any) => ((x) => { for (const k of Object.keys(x.laterAt ?? {})) x.laterAt[k] = new Date(Date.parse(x.laterAt[k]) - 86_400_000).toISOString(); })(d.profiles[id].session));
    await T.tableInternals.mutate((d: Any) => void (d.profiles[id].lookOffers = {}));
    m = await me(tok);
    check("LinkedIn's file is ready: asked for, also after an older Later", m.session?.next === "people", m.session);
    await act({ type: "session", op: "later", stop: "people" });
    m = await me(tok);
    check("Later: not asked again today", m.session?.next === null && m.session.back !== "people" && m.session.rest.includes("people"), m.session);
    await act({ type: "session", op: "later", stop: "alerts" }), await act({ type: "session", op: "later", stop: "invite" });
    check("nothing comes back the same day", !(await me(tok)).session.back);
    await nextDay();
    m = await me(tok);
    check("Later: back tomorrow, one at a time", m.session.back === "people" && !m.session.rest.length, m.session);
    await act({ type: "session", op: "never", stop: "people" });
    m = await me(tok);
    check("Not now: gone, on the steps too, and the next one comes back", m.session.back === "alerts" && m.session.rest.join() === "people" && m.asks.off.includes("network"), m.session);
    await act({ type: "session", op: "later", stop: "alerts" });
    check("Later a second time: tomorrow again", (await me(tok)).session.back === "invite");
    await nextDay();
    check("and it is back", (await me(tok)).session.back === "alerts");
    delete process.env.RN_HOME4;
    check("the new Home off: the same stop comes back, and nothing more is said", ((x) => x.back === "alerts" && !("rest" in x))((await me(tok)).session));
    process.env.RN_HOME4 = "1";
    await T.tableInternals.mutate((d: Any) => void (d.profiles[id].lookOffers = {}));
    await act({ type: "linkedinRequested" });
    await act({ type: "session", op: "noSite" });
    m = await me(tok);
    check("the website put away in the guided card is put away on every card", !m.session?.site && m.asks.off.includes("site"), m.asks);
    await act({ type: "session", op: "back", stop: "people" });
    check("taken back, it is asked for", (await me(tok)).session?.stops.find((x: Any) => x.k === "people").s !== "later");
    // The first day's company, five days on.
    const ft = tok4("first", "pro");
    const { firstdayHome } = await import("../lib/firstdayPage");
    const used = (op: string) => T.perform(ft, { type: "firstday", op } as never);
    check("the first company still waits five days on", (await me(ft)).firstday === "home" && !!(await firstdayHome(ft))?.lead);
    delete process.env.RN_HOME4;
    check("the new Home off: it left the day after, as before", (await me(ft)).firstday === undefined);
    process.env.RN_HOME4 = "1";
    await used("used");
    check("used or put away: gone for good", (await me(ft)).firstday === undefined && (await firstdayHome(ft)) === null);
    await used("back");
    check("and back with Undo", (await me(ft)).firstday === "home");
    // Day 1 and day 2 name one person at one company, in one note, until it goes out or is put away.
    const fid = id4("first", "pro");
    const pin = async () => (await T.loadState() as Any).profiles[fid].firstday.to;
    const lead = (await firstdayHome(ft))!.lead!;
    check("the first note's person is kept", (await pin())?.name === lead.who?.name && !!lead.note, [await pin(), lead.who]);
    // Not now on the first day's card puts the company away, not the card alone: it led again on Pro, and stood in the row below on Free.
    for (const plan of ["pro", "free"] as const) {
      const [tok, id] = [tok4("first", plan), id4("first", plan)];
      const co = (await firstdayHome(tok))!.lead!.id;
      const seen = async (zone: string) => (await D.homeDay(tok, zone, now, null, "look"))!.picks.some((x: Any) => x.co.id === co);
      const zones = plan === "pro" ? ["Europe/Rome", "Europe/Oslo", "Europe/Vienna"] : ["Europe/Berlin", "Europe/Prague", "Europe/Warsaw"];
      const before = await seen(zones[0]);
      await T.perform(tok, { type: "firstday", op: "away", id: co } as never);
      const away = await seen(zones[1]);
      const kept = Object.values((await T.loadState() as Any).moves?.[id]?.snoozed ?? {}) as string[];
      await T.perform(tok, { type: "firstday", op: "back", id: co } as never);
      check(`${plan}: Not now on the first day's card puts its company away for good, and Undo brings it back`, before && !away && kept.length === 1 && Date.parse(kept[0]) > now + 50 * 365 * 86_400_000 && (await seen(zones[2])) && (await me(tok)).firstday === "home", [before, away, kept]);
    }
    await T.perform(ft, { type: "firstday", op: "away", id: "nobody" } as never), await used("back"), await firstdayHome(ft);
    check("a company that isn't on file puts away the card alone", !Object.keys((await T.loadState() as Any).moves?.[fid]?.snoozed ?? {}).length);
    await T.perform(ft, { type: "pipeline.add", companyIds: [lead.id] } as never);
    await used("used");
    const day2 = async (zone: string) => (await D.homeDay(ft, zone, now, null, "look"))! as Any;
    const two = await day2("UTC");
    check("the next day: the same company, person and note", two.targets[0].co.id === lead.id && two.note?.to === lead.who?.name && two.note.body === lead.note!.body && two.note.subject === lead.note!.subject && lead.who?.name === "Renee Oduya", [lead.who, two.note]);
    check("a target added since doesn't take its place", ((await T.perform(ft, { type: "pipeline.add", companyIds: [two.picks.find((x: Any) => !x.co.locked && x.co.id !== lead.id).co.id] } as never)), (await day2("Europe/Paris")).targets[0].co.id === lead.id));
    await T.tableInternals.mutate((d: Any) => void (d.profiles[fid].session ??= { at: d.profiles[fid].firstday.at }));
    await T.perform(ft, { type: "pipeline.hideRow", key: `wait:${two.targets[0].entry}` } as never);
    check("and the guided session doesn't ask for that note again", (await T.loadState() as Any).profiles[fid].session.never.includes("note"));
    const three = await day2("Europe/London");
    check("Not now on it: gone, and the next target leads", three.targets.find((x: Any) => x.co.id === lead.id)?.later === true && three.note?.to !== lead.who?.name, three.note);
    await T.tableInternals.mutate((d: Any) => ((off) => { for (const k of Object.keys(off)) off[k] = new Date(now - 200 * 86_400_000).toISOString(); })(d.pipeline[fid].off));
    await T.perform(ft, { type: "pipeline.hideRow", key: "x:1" } as never);
    check("still gone after 200 days", (await day2("Europe/Madrid")).targets.find((x: Any) => x.co.id === lead.id)?.later === true);
    await T.tableInternals.mutate((d: Any) => void (d.profiles[fid].session ??= { at: d.profiles[fid].firstday.at }));
    await used("back"), await used("away");
    check("Not now on the first card: the person is let go, and the guided note with it", !(await pin()) && ((await T.loadState() as Any).profiles[fid].session.never ?? []).includes("note"));
    // Not now on a company: for good, and Undo brings it back.
    const pick = three.picks.find((x: Any) => !x.co.locked)!.co.id;
    const until = async () => Object.values((await T.loadState() as Any).moves[fid].snoozed)[0] as string | undefined;
    await T.perform(ft, { type: "move", id: pick, op: "snooze", gone: true } as never);
    check("Not now on a company: it doesn't come back by itself", Date.parse((await until())!) > now + 50 * 365 * 86_400_000, await until());
    await T.perform(ft, { type: "move", id: pick, op: "undo" } as never);
    check("and Undo brings it back", !(await until()));
    // The steps: one length, and the number left never grows.
    const count = async (live: Any) => ((m: Any) => P.stepsLeft(J.journeySteps(m, new Set(), live), m.asks.off))(await me(ft));
    const a = await count({ targets: 1, mail: true });
    await T.perform(ft, { type: "journeyMark", what: "mail" } as never);
    const b = await count({ targets: 0, mail: null });
    const none = await count({ targets: 1, mail: null, noMail: true });
    check("no email to get anywhere: the path keeps its length, and that step is never the next one", none.of === a.of && none.next?.key !== "unlock", none);
    check("day 2: the same path, and never more steps left", b.of === a.of && b.left <= a.left, [a.left, a.of, b.left, b.of]);
    delete process.env.RN_FIRSTDAY, delete process.env.RN_SESSION;
    // The website: "Not now" on the older card is final here too.
    const { awayOf } = await import("../lib/visitors/asks");
    const long = { lookLater: new Date(now - 60 * 86_400_000).toISOString() };
    check("the website stays away after 30 days, on the new Home alone", !!awayOf(long, now, true).site && !awayOf(long, now).site);
    const one = await me(tok4("target", "pro"));
    const mail = (x: Any) => J.journeySteps({ ...one, started: { ...one.started, sent: false }, contactsUnlocked: 1, ...x }, new Set(), { targets: 1, mail: false }).steps.find((y) => y.key === "unlock")!.done;
    check("an email they opened stays done when their next company changes", mail({}) && !mail({ home4: undefined }));
    // A company their trial opened, locked again.
    const picks = async (st: Any, p: Any) => (await D.homeDay(tok4(st, p), "UTC", now, null, "look"))!.picks;
    const shut = await picks("ended", "free");
    check("after the trial: the 2 it opened say so, never by name, and no other does", shut.filter((x) => x.was).length === 2 && shut.every((x) => !x.was || (x.co.locked && x.co.name === null)), shut.map((x) => [x.co.id, x.was, x.head]));
    check("nobody else is told that", ![...(await picks("target", "free")), ...(await picks("target", "pro"))].some((x) => x.was));
    delete process.env.RN_HOME4;
    check("the new Home off: the day is as before", !(await D.homeDay(tok4("ended", "free"), "Europe/Paris", now, null, "look"))!.picks.some((x) => x.was));
    process.env.RN_HOME4 = "1";
    const f = (kind: string) => P.isNow({ k: "follow", f: { kind } } as Any);
    check("a reply, a late follow-up and a call today can't wait", f("replied") && f("late") && f("due") && !f("case") && !P.isNow({ k: "done", next: null }));
    check("the trial's card can be put away", (await T.perform(tok4("ended", "free"), { type: "settings", lookOffer: { id: "trial", on: true } } as never)).message !== "" && (await me(tok4("ended", "free"))).asks.off.includes("trial") && !!(await me(tok4("ended", "free"))).plan.afterTrial);
  }

  const pw = PORT ? findPlaywright() : null;
  if (!pw) console.log("\nSKIP the page is not opened here: HOME4_PORT is not set, or no browser");
  else {
    console.log("\n4. The page");
    const base = `http://localhost:${PORT}`;
    const serve = async (flag: Record<string, string>) => {
      const env: Any = { ...process.env, ...worldEnv(world(`p${Object.keys(flag).join("")}`), base), ...LOOK };
      for (const k of UNSET) delete env[k];
      const sv: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env: { ...env, ...flag }, stdio: "ignore" });
      for (let i = 0; i < 150; i++) {
        await new Promise((r) => setTimeout(r, 400));
        if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) break;
      }
      return async () => {
        const gone = new Promise((r) => sv.once("exit", r));
        sv.kill("SIGTERM");
        await gone;
      };
    };
    const br = await pw.chromium.launch();
    const open = async (tok: string, width: number, reads?: string[]) => {
      const ctx = await br.newContext({ viewport: { width, height: 900 }, timezoneId: "UTC", reducedMotion: "reduce" });
      await ctx.addCookies([{ name: "rn_table", value: tok, url: base }]);
      await ctx.route((x: URL) => !x.href.startsWith(base) && !/^(data|blob):/.test(x.href), (r: Any) => r.abort());
      await ctx.addInitScript("globalThis.__name = (f) => f");
      const page = await ctx.newPage();
      const errors: string[] = [];
      page.on("pageerror", (e: Any) => errors.push(String(e).slice(0, 200)));
      if (reads) page.on("request", (r: Any) => r.url().includes("/api/") && reads.push(`${r.method()} ${new URL(r.url()).pathname}?${[...new URL(r.url()).searchParams.keys()].sort().join("&")}`));
      await page.goto(base, { waitUntil: "domcontentloaded" });
      return { ctx, page, errors };
    };
    let stop = await serve({ RN_HOME4: "1" });
    const reads4: string[] = [];
    let first4: string[] = [];
    try {
      for (const width of [1440, 390])
        for (const [s, p] of every) {
          const at = `${width} ${s}, ${p}`;
          const { ctx, page, errors } = await open(tok4(s, p), width, width === 1440 && s === "note" && p === "pro" ? reads4 : undefined);
          await page.locator(".h4[data-home4]").waitFor({ timeout: 25_000 });
          if (s === "away") {
            // Put away on another device last week: neither the map's example nor the steps are here, and a reload doesn't bring them back.
            for (const n of [1, 2]) {
              await page.waitForTimeout(1500);
              const t = await page.locator(".h4").innerText();
              check(`${at}: no example map and no steps${n > 1 ? ", after a reload too" : ""}`, (await page.locator("[data-home4-map]").count()) === 0 && !/\bsteps?\b|Connect Google|Example/.test(t) && /See your pipeline/.test(t), t);
              if (n < 2) await page.reload({ waitUntil: "domcontentloaded" }), await page.locator(".h4[data-home4]").waitFor({ timeout: 25_000 });
            }
          } else await page.locator("[data-home4-map]:not([data-home4-map=wait])").waitFor();
          await page.waitForTimeout(500);
          const x: Any = await page.evaluate(() => {
            const el = document.querySelector(".h4") as HTMLElement;
            const lines = [...el.querySelectorAll("h1,h2,p,small,button,a")].filter((e) => !e.closest("[data-home4-cards] li,[aria-hidden]") && (e as HTMLElement).offsetParent).map((e) => (e as HTMLElement).innerText.trim()).filter((t) => t.split(/\s+/).length > 3);
            const small = [...el.querySelectorAll("button:not([tabindex='-1']),a")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 43.5 || r.width < 40) && !e.closest(".h-firsts,.at-card"); }).map((e) => (e as HTMLElement).innerText || e.getAttribute("aria-label"));
            const box = (q: string) => el.querySelector(q)?.getBoundingClientRect();
            const h = box(".map h2"), b = box(".h4-w"), n = box(".h4-net");
            return { lead: el.dataset.home4, text: el.innerText, lines, small, pro: [...el.querySelectorAll("button")].filter((e) => /\bPro\b/.test(e.innerText)).length, lime: el.querySelectorAll(".h4-hero .m-btn-primary").length, wide: document.documentElement.scrollWidth - innerWidth, over: !!(h && b && b.top < h.bottom - 1) || !!(b && n && n.top < b.bottom - 1), h1: document.querySelectorAll("main h1, .h4 h1").length };
          });
          const want = LEADS[s][p === "pro" ? 0 : 1];
          check(`${at}: ${want} leads, one lime button, nothing off the side`, x.lead === want && x.lime === 1 && x.wide <= 0 && !errors.length, { ...x, text: 0, errors });
          check(`${at}: nothing said twice`, new Set(x.lines).size === x.lines.length, x.lines.filter((l: string, i: number) => x.lines.indexOf(l) !== i));
          check(`${at}: ${p === "pro" ? "no ask" : "at most one ask"} for Pro`, x.pro <= (p === "pro" ? 0 : 1), x.pro);
          check(`${at}: every tap is large enough, and the map's words don't meet`, !x.small.length && !x.over, { small: x.small, over: x.over });
          if (width === 1440 && s === "note" && p === "pro") first4 = [...reads4];
          if (/^note$/.test(s)) {
            const paper = (await page.locator("[data-home4-paper] p").allInnerTexts()).map((t: string) => t.trim()).join("\n\n");
            await page.locator("[data-home4-read]").click();
            const box = page.getByRole("dialog").locator("textarea").first();
            await box.waitFor();
            const said: string[] = await page.getByRole("dialog").locator("textarea").evaluateAll((l: Any[]) => l.map((e) => e.value.trim()));
            const sheet = said.sort((a, b) => b.length - a.length)[0];
            check(`${at}: the paper is the note the button opens`, sheet.replace(/\s+/g, " ") === paper.replace(/\s+/g, " "), { paper, sheet });
          }
          if (s === "week4") {
            const t = await page.locator("[data-home4-trail]").innerText();
            check(`${at}: their own pipeline is on the mountain, the steps one small link`, (await page.locator("[data-home4-trail]").getAttribute("data-home4-trail")) === "pipeline" && /in your pipeline/.test(t) && /^2 steps left$/m.test(t) && !/Only/.test(t), t);
            if (width === 390) {
              await page.locator("[data-home4-left]").click();
              const before = await page.locator("[data-step-notnow]").count();
              await page.locator("[data-step-notnow]").first().click();
              await page.locator("[data-home4-left]", { hasText: "1 step left" }).waitFor();
              await page.locator("[data-step-notnow]").first().click();
              await page.locator("[data-home4-left]").waitFor({ state: "detached" });
              await page.waitForTimeout(800);
              await page.reload({ waitUntil: "domcontentloaded" });
              await page.locator("[data-home4-trail=pipeline]").waitFor({ timeout: 25_000 });
              check(`${at}: each step put away in the steps, and still away after a reload`, before === 2 && (await page.locator("[data-home4-left]").count()) === 0, before);
            }
          }
          {
            const net = await page.evaluate(() => {
              const e = document.querySelector<HTMLElement>(".h4-t.map .h4-net");
              if (!e) return null;
              const r = document.createRange();
              r.selectNodeContents(e);
              const b = r.getBoundingClientRect(), box = e.closest(".h4-t")!.getBoundingClientRect();
              return { say: e.innerText, lines: Math.round(b.height / parseFloat(getComputedStyle(e).lineHeight)), room: box.bottom - b.bottom, on: [...document.querySelectorAll(".h4-me, .h4-n, .h4-eg, .h4-w, .h4-mnot")].filter((x) => ((n) => n.left < b.right && b.left < n.right && n.top < b.bottom && b.top < n.bottom)(x.getBoundingClientRect())).length };
            });
            if (net) check(`${at}: the link under the map is one line with room under it, over nothing`, net.lines === 1 && net.room >= 14 && !net.on && !/\.$/.test(net.say), net);
            const tops = await page.evaluate(() => [...document.querySelectorAll(".h4-c")].map((c) => ((x) => ({ y: Math.round(x.top), logo: Math.round((c.querySelector(".m-logo, .h4-shut")?.getBoundingClientRect().top ?? 0) - x.top), name: Math.round((c.querySelector(".h4-c-t > b")?.getBoundingClientRect().top ?? 0) - x.top) }))(c.getBoundingClientRect())));
            if (width === 1440) check(`${at}: logos and names stand in one line across the cards`, tops.every((t) => t.logo === tops[0].logo && t.name === tops[0].name), tops);
            const order = await page.evaluate(() => ["[data-home4-more]", "[data-home4-plan=ended]", ".h4-hero"].map((q) => document.querySelector(q)?.getBoundingClientRect().top ?? null));
            if (order[0] !== null && order[1] !== null && order[2] !== null && order[2] < order[1]) check(`${at}: the rest of today stands right under the first card`, order[0] < order[1], order);
          }
          {
            // Every word on the note's paper shows whole: the last line ends above the card's edge.
            const cut = await page.evaluate(() => {
              const d = document.querySelector<HTMLElement>("[data-home4-paper] > div");
              if (!d) return null;
              const art = d.closest(".h4-art")!.getBoundingClientRect(), box = d.getBoundingClientRect();
              const y = [...d.children].flatMap((p) => { const lh = parseFloat(getComputedStyle(p).lineHeight), t = (p as HTMLElement).offsetTop - d.offsetTop; return Array.from({ length: Math.round((p as HTMLElement).offsetHeight / lh) }, (_, k) => [t + k * lh, t + (k + 1) * lh]); });
              return { half: y.filter(([a, b]) => a < d.clientHeight - 1 && b > d.clientHeight + 1).length, over: Math.round(box.bottom - art.bottom), lines: y.filter(([, b]) => b <= d.clientHeight + 1).length };
            });
            if (cut) check(`${at}: the note ends on a whole line`, cut.half === 0 && cut.over <= 0 && cut.lines >= 2, cut);
          }
          if (s === "alone" || s === "ended") {
            const hits = await page.evaluate(() => {
              const box = (q: string) => [...document.querySelectorAll(q)].map((e) => e.getBoundingClientRect());
              const not = box("[data-home4-map-notnow]");
              return not.length === 1 ? box(".h4-me, .h4-n, .h4-t.map .h4-w, .h4-t.map .h4-eg").filter((b) => not.some((n) => n.left < b.right && b.left < n.right && n.top < b.bottom && b.top < n.bottom)).length : -1;
            });
            check(`${at}: Not now on the example map touches nothing else`, hits === 0, hits);
          }
          if (s === "alone" && width === 390) {
            const was = await page.locator("[data-home4-trail]").innerText();
            await page.locator("[data-home4-map-notnow]").click();
            await page.locator("[data-home4-map]").waitFor({ state: "detached" });
            await page.waitForTimeout(800);
            await page.reload({ waitUntil: "domcontentloaded" });
            await page.locator(".h4[data-home4]").waitFor({ timeout: 25_000 });
            await page.waitForTimeout(1500);
            check(`${at}: the example map put away, and its step not counted, after a reload too`, (await page.locator("[data-home4-map]").count()) === 0 && (await page.locator("[data-home4-trail] h2").innerText()) === P.stepsHead(...((m) => [Number(m[1]), 11, 10 - Number(m[1])] as const)(/You've done (\d+) of 11/.exec(was)!)), was);
            check(`${at}: with no map, the fractionals to connect with stand in the steps card`, (await page.locator("[data-home4-net]").count()) === (await page.locator("[data-home4-trail] [data-home4-net]").count()) && (await page.locator("[data-home4-net]").count()) === 1);
          }
          if (s.startsWith("ended") || (s === "late" && p === "free")) {
            const o = await page.evaluate(() => {
              const top = (q: string) => document.querySelector(q)?.getBoundingClientRect().top ?? -1;
              const h4 = document.querySelector<HTMLElement>(".h4")!;
              return { plan: top("[data-home4-plan=ended]"), hero: top(".h4-hero"), cards: top("[data-home4-cards]"), grey: h4.querySelectorAll(".td-trial, .hm-trial").length, pro: [...h4.querySelectorAll("button, a")].filter((e) => /\bPro\b/.test((e as HTMLElement).innerText)).length, was: (h4.innerText.match(/during your trial\.?$/gim) ?? []).length };
            });
            const first = o.hero >= 0 && o.hero < o.cards && o.cards < o.plan;
            check(`${at}: the trial's card stands under the companies, one ask for Pro, no second box`, first && o.pro === 1 && !o.grey, o);
            if (s === "ended") check(`${at}: the 2 companies the trial opened say it once each`, o.was === 2, o);
            if (s !== "late") {
              const chips = (await page.evaluate(() => { const see = (e: Any) => ((c) => [c.backgroundColor, c.color, c.borderTopStyle])(getComputedStyle(e)); return { b: see(document.querySelector(".h4-plan :is(.m-btn-primary,.m-btn-secondary)") ?? [...document.querySelectorAll(".h4 button")].find((e) => /Pro$/.test((e as HTMLElement).innerText.trim()))), all: [...document.querySelectorAll(".h4-plan .at-facts .add")].map((e) => ({ s: see(e), h: e.getBoundingClientRect().height })) }; })) as Any;
              check(`${at}: the facts to add look like the other buttons`, chips.all.length === (s === "endedgave" ? 3 : 0) && chips.all.every((x: Any) => x.s[0] === chips.b[0] && x.s[1] === "rgb(255, 255, 255)" && x.s[2] === "none" && x.h >= 43.5), chips);
            }
          }
          if (s === "ended" && width === 390) {
            check(`${at}: six weeks on, the trial's card is still up`, (await page.locator("[data-home4-plan=ended]").count()) === 1);
            await page.locator(".h4-plan .at-not").click();
            await page.locator("[data-home4-plan]").waitFor({ state: "detached" });
            await page.waitForTimeout(800);
            await page.reload({ waitUntil: "domcontentloaded" });
            await page.locator(".h4[data-home4]").waitFor({ timeout: 25_000 });
            await page.waitForTimeout(1200);
            check(`${at}: put away, no card about the trial takes its place`, (await page.locator(".h4-plan").count()) === 0);
          }
          if (s === "late" && width === 1440) {
            await page.locator("[data-home4-more]").click();
            check(`${at}: the rest of today is one tap away`, (await page.getByRole("dialog").locator(".dl-rows > li, .dl-cards > li").count()) === 2);
          }
          if (s === "alone" && p === "free" && width === 1440) {
            // A locked company's button is the same on every page: Unlock free, or Unlock with the coin and the price.
            await page.goto(`${base}/?p=radar`, { waitUntil: "domcontentloaded" });
            await page.locator(".op-acts").first().waitFor();
            await page.waitForTimeout(1500);
            const said = (await page.locator(".op-acts > .m-btn-primary").allInnerTexts()).map((t: string) => t.replace(/\s+/g, " ").trim());
            check(`${at}: Crystal Ball says Unlock, as Home does`, said[0] === "Unlock free" && said.includes("Unlock 3") && !said.some((t: string) => /^Open/.test(t)), said);
            await page.locator(".op [data-card-open]").nth(1).click();
            await page.locator(".cop-top-t").waitFor();
            const top = (await page.locator(".cop-top-t").innerText()).replace(/\s+/g, " ").trim();
            check(`${at}: and so does the company's page`, /Unlock this company to see its name\. Unlock 3$/.test(top), top);
          }
          if (s === "target" && width === 1440) {
            const [n0, h0] = [await page.locator("[data-home4-cards]").getAttribute("data-home4-cards"), x.lead];
            await page.locator("[data-home4-trail] .h4-all").click();
            check(`${at}: the steps open from the mountain`, /Your steps/.test(await page.getByRole("dialog").innerText()), [n0, h0]);
            // The panel stands outside the page, so it brings the page's own look with it.
            const panel = await page.evaluate(() => {
              const d = document.querySelector<HTMLElement>("[role=dialog]")!, rows = [...d.querySelectorAll<HTMLElement>(".jr-step")];
              return { rows: rows.length, mark: Math.max(...[...d.querySelectorAll(".jr-mark")].map((e) => e.getBoundingClientRect().height)), tall: Math.max(...rows.map((e) => e.getBoundingClientRect().height)), ink: ((e) => e && getComputedStyle(e).backgroundColor)(d.querySelector(".jr-step.now")), pale: rows.filter((e) => /rgba\(0, 0, 0, 0\)|rgb\(255, 255, 255\)/.test(getComputedStyle(e).backgroundColor)).length, twice: (d.innerText.match(/Your (path|next steps)/g) ?? []).length };
            });
            check(`${at}: the steps are colored rows with small marks, under one title`, panel.rows > 3 && panel.mark < 60 && panel.tall < 260 && !panel.pale && panel.ink !== undefined && (panel.ink === null || panel.ink === "rgb(36, 80, 58)") && !panel.twice, panel);
            const say = await page.getByRole("dialog").innerText();
            check(`${at}: the next step says one line, and how LinkedIn sends the file is one tap away`, !/easiest warm ways|emails the file/.test(say), say);
            await page.keyboard.press("Escape");
            if (p === "pro") {
              await page.locator("[data-home4-cards] [data-pick-add]").first().click();
              await page.locator(".h4-hero [data-pick-undo]:enabled").waitFor();
              const lead1 = await page.locator(".h4").getAttribute("data-home4");
              check(`${at}: added, it leads, with its Undo`, ["note", "way", "adding"].includes(lead1!), lead1);
              const saved = page.waitForResponse((r: Any) => r.request().method() === "POST" && r.url().includes("/api/table"));
              await page.locator(".h4-hero [data-pick-undo]").click();
              await saved;
              await page.locator(".h4[data-home4=best]").waitFor();
              check(`${at}: Undo puts it back in its row`, (await page.locator("[data-home4-cards]").getAttribute("data-home4-cards")) === n0);
            }
          }
          await ctx.close();
        }
      // The page keeps its place from the first paint: the bones are the page's own shapes.
      const { ctx, page } = await open(tok4("target", "pro"), 1440);
      const bones = await page.locator(".h4.wait .h4-hero").boundingBox({ timeout: 15_000 }).catch(() => null);
      await page.locator(".h4[data-home4] .h4-hero").waitFor();
      const hero = await page.locator(".h4[data-home4] .h4-hero").boundingBox();
      check("the first card lands where it was waited for", !bones || (Math.abs(bones.y - hero!.y) < 2 && Math.abs(bones.height - hero!.height) < 2), { bones, hero });
      await ctx.close();
    } finally {
      await stop();
    }
    // The guided session and the first day.
    stop = await serve({ RN_HOME4: "1", RN_FIRSTDAY: "1", RN_SESSION: "1" });
    try {
      for (const width of [1440, 390])
        for (const p of ["pro", "free"] as const) {
          const at = `${width} ${p}`;
          const a = await open(tok4("stop", p), width);
          await a.page.locator(".h4[data-home4]").waitFor({ timeout: 25_000 });
          const kind = () => a.page.locator(".h4").getAttribute("data-home4");
          check(`${at}: a reply leads above an unfinished stop, which stays on the mountain`, (await kind()) === "follow" && (await a.page.locator("[data-home4-trail=session]").count()) === 1, await kind());
          if (width === 390) {
            await a.page.locator(".h4-hero .h4-link").click();
            await a.page.locator(".h4[data-home4=guided]").waitFor({ timeout: 15_000 }).catch(() => {});
            check(`${at}: the reply put away, the stop leads`, (await kind()) === "guided", await kind());
          }
          check(`${at}: no page error`, !a.errors.length, a.errors);
          await a.ctx.close();
          const b = await open(tok4("first", p), width);
          await b.page.locator(".h4[data-home4]").waitFor({ timeout: 25_000 });
          check(`${at}: the first day's company leads five days on`, (await b.page.locator(".h4").getAttribute("data-home4")) === "first");
          if (width === 390) {
            await b.page.locator(".h4-hero .h4-link").click();
            await b.page.locator(".h4:not([data-home4=first])").waitFor();
            await b.page.waitForTimeout(800);
            await b.page.reload({ waitUntil: "domcontentloaded" });
            await b.page.locator(".h4[data-home4]").waitFor({ timeout: 25_000 });
            check(`${at}: put away, it stays away after a reload`, (await b.page.locator(".h4").getAttribute("data-home4")) === "best");
          }
          await b.ctx.close();
        }
    } finally {
      await stop();
    }
    stop = await serve({});
    try {
      const reads0: string[] = [];
      const { ctx, page } = await open(tok4("note", "pro"), 1440, reads0);
      await page.locator("[data-day]").first().waitFor({ timeout: 25_000 });
      await page.waitForTimeout(1500);
      check("off: Home as it was", (await page.locator(".h4").count()) === 0);
      // Their contacts are read for the email step by the shell, for any Home with Me.asks (RN_LOOK_HOME, which needs a database and is off in this world).
      const extra = [...new Set(first4)].filter((r) => r.startsWith("GET") && !r.includes("/api/logo/") && r !== "GET /api/paths?known" && !reads0.includes(r));
      check("the new Home reads nothing today's Home doesn't", !extra.length, { extra, was: reads0 });
      await ctx.close();
    } finally {
      await stop();
      await br.close();
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
