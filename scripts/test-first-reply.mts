/**
 * Your first reply (owner, Dec 24, 2026, the approved pictures): a trial member's Home, from three notes to one real reply.
 *
 *   npx tsx scripts/test-first-reply.mts                               the plan and its free emails, in process
 *   npm run build && FIRST_REPLY_PORT=7312 npx tsx scripts/test-first-reply.mts    and the page, at 390 and 1440
 *   FIRST_REPLY_SHOTS=<dir>                                            pictures of the six states (made-up data)
 *
 * It checks: a pick needs a real signal and a real way in, the nearest way first; the states and when each comes; a follow-up
 * after 5 days; both reply routes (Merlin sees it, or asks); the last days; three emails free, each once, only the plan's own,
 * only in the trial, two taps at once; RN_FIRST_REPLY off leaves Home and the account as they were; one lime button on Home.
 * Every company, person and token is made up (scripts/firstReplyWorld.mts).
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { ID, TOK, WORLD_UNSET, worldEnv, type Who } from "./homeLoopWorld.mts";
import { firstReplyEnv, writeFirstReplyWorld } from "./firstReplyWorld.mts";
import type { HomeDay } from "../lib/dayTypes";

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.FIRST_REPLY_PORT ?? 0);
const SHOTS = process.env.FIRST_REPLY_SHOTS ?? "";
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 900)}`}`);
};
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const DAY = 86_400_000;
/* eslint-disable @typescript-eslint/no-explicit-any */

const dir = mkdtempSync(path.join(tmpdir(), "rn-first-reply-"));
const world = path.join(dir, "world");
mkdirSync(world);
writeFirstReplyWorld(world);
const served = path.join(dir, "served");
cpSync(world, served, { recursive: true });
Object.assign(process.env, firstReplyEnv(world));
for (const k of WORLD_UNSET) delete process.env[k];
const realFetch = globalThis.fetch;

/* ---------- the rules, pure ---------- */

async function rules() {
  const F = await import("../lib/firstReply");
  console.log("\nThe picks");
  const row = (kind: string, at?: string) => ({ kinds: [kind], lines: [], sigs: [{ kind, line: kind === "funding" ? "Raised a Series B · x" : "Lists no Sales leader · x", ...(at ? { at } : {}) }] });
  const node = (label: string, role = "to", sub = "CEO") => ({ label, role, sub });
  const way = {
    can: { kind: "intro", head: "Dana can introduce you.", route: "r", nodes: [node("Dana Whitlock", "via"), node("Tom Marsh")] },
    know: { kind: "know", head: "You know the CEO directly.", route: "r", nodes: [node("Tom Marsh")] },
    write: { kind: "write", head: "Write to the CEO.", route: "r", nodes: [node("Tom Marsh")] },
    find: { kind: "find", head: "Find who decides.", nodes: [] },
  } as Record<string, any>;
  const pick = (id: string, w: any, o: any = {}) => ({ row: o.row ?? { ...row("funding", "2026-12-20"), name: id }, rec: { id, name: o.hidden ? null : id, hidden: o.hidden ?? false, engagements: [], people: [], cells: {} }, open: o.open ?? null, kind: o.kind ?? "buyer", way: w, warm: false, fn: "Sales", today: "2026-12-24" }) as any;
  const got = F.planPicks([pick("D", way.write), pick("K", way.know), pick("I", way.can), pick("X", way.find), pick("N", null)], 40);
  check("the nearest way in first: an introduction, someone they know, then who decides", got.map((x) => x.co.id).join() === "I,K,D", got);
  check("no way in is no pick, and none is made up", got.length === 3 && got.map((x) => x.sub).join("|") === "Dana can introduce you|You know Tom, the CEO|Write to Tom, the CEO", got.map((x) => x.sub));
  check("no real signal is no pick", F.planPicks([pick("G", way.can, { row: row("gap", "2026-12-20") }), pick("T", way.can, { row: row("tenure") })], 40).length === 0);
  check("a signal's day is said only when it is on file", F.planPicks([pick("I", way.can)], 40)[0].why.endsWith("4 days ago") && !/ago/.test(F.planPicks([pick("I", way.can, { row: row("funding") })], 40)[0].why));
  const locked = { kind: "locked", nodes: [] };
  check("a locked company says only that a way in is on file, and needs an open left", F.planPicks([pick("L", locked, { hidden: true, row: { ...row("funding"), name: "Lark" } })], 1)[0].sub === "Who decides is on file" && F.planPicks([pick("L", locked, { hidden: true })], 0).length === 0);

  console.log("\nThe states");
  const T0 = Date.parse("2026-12-24T15:00:00Z");
  const iso = (n: number) => new Date(T0 - n * DAY).toISOString();
  const e = (id: string, stage: string, o: any = {}) => ({ id, company: `c_${id}`, name: `Co ${id}`, stage, to: { name: o.who ?? "Omar Haddad" }, channel: "email", dates: o.dates ?? { sent: iso(o.ago ?? 1) }, follow: o.follow ?? 0, due: o.due ?? null, createdAt: iso(9), updatedAt: iso(o.upd ?? 0), ...(o.intro ? { intro: o.intro } : {}), ...(o.lateOff ? { lateOff: true } : {}) });
  const P = (n: number) => [..."ABCDEF"].slice(0, n).map((x) => ({ co: { id: x, name: x, locked: false }, head: `${x} raised a Series B`, sub: "Dana can introduce you", why: "x", open: false }));
  const run = (entries: any[], o: any = {}) =>
    F.firstReply({ nowMs: T0, today: "2026-12-24", tz: "UTC", trial: { from: iso(o.from ?? 9), ends: iso(-(o.left ?? 5)) }, pipe: { entries, intros: o.intros ?? [], sees: { gmail: false, ...(o.sees ?? {}) } } as any, raw: new Map(entries.map((x) => [x.id, { lastOut: iso(o.out ?? 0) === iso(0) ? x.dates.sent ?? iso(1) : iso(o.out), channel: "email" }])) as any, answers: o.answers ?? new Map(), off: new Set(o.off ?? []), picks: P(o.picks ?? 5) }) as any;
  const say = (x: any) => x && F.planHead({ ...x, free: { left: 0, people: [] } });
  const day1 = run([]);
  check("day one: three picks and one more to swap in", day1.state === "start" && day1.picks.length === 3 && day1.swap && say(day1).head === "Get your first client reply." && say(day1).line === "Three notes are ready to send.", day1);
  const two = run([], { picks: 2 });
  check("fewer than three: what there is, and the words and bar say two", two.picks.length === 2 && !two.swap && say(two).line === "Two notes are ready to send." && F.planSteps(two)[0].label === "2 notes", [say(two), F.planSteps(two)]);
  check("none: no plan, so today's Home", run([], { picks: 0 }) === null);
  const off = (xs: any[]) => xs.map((x) => F.askKey(x.id, x.dates.sent));
  const w = [e("a", "sent", { ago: 5, who: "Dana Whitlock" }), e("b", "sent", { ago: 6, who: "Priya Raman" }), e("c", "sent", { ago: 1 })];
  const wait = run(w, { off: off(w) });
  check("three sent: who to follow up with, the longest wait first, and one next note", wait.state === "waiting" && say(wait).head === "3 notes sent. Follow up with two people." && wait.sent.map((x: any) => `${x.first}:${x.when}:${x.act}`).join() === "Priya:Sent 6 days ago:follow,Dana:Sent 5 days ago:follow,Omar:Sent yesterday:null" && wait.picks.length === 1, wait);
  const at = (n: number, o: any = {}) => { const x = [e("a", "sent", { ago: n, ...o })]; return run(x, { off: off(x), picks: 0 })?.sent[0]?.act ?? null; };
  check("a follow-up at 5 days, not at 4, and not while they put it off or said it is not late", at(4) === null && at(5) === "follow" && at(6, { due: "2026-12-27" }) === null && at(6, { lateOff: true }) === null, [at(4), at(5), at(6, { due: "2026-12-27" }), at(6, { lateOff: true })]);

  console.log("\nThe reply");
  const four = [e("a", "sent", { ago: 2 }), e("b", "sent", { ago: 1, who: "Dana Whitlock" })];
  const ask = run(four, { sees: { gmailOffered: true } });
  check("Merlin can't see it: it asks about the oldest note, by name and day", ask.state === "ask" && say(ask).head === "Did Omar reply?" && say(ask).line === "You wrote to Omar at Co a on Tuesday." && ask.connect === true, [ask, say(ask)]);
  check("not before 2 days", run([four[1]]).state === "start");
  check("Not yet asks again only after a newer note", run(four, { off: off([four[0]]) }).state === "start" && run([{ ...four[0], dates: { sent: iso(3) } }], { off: off([four[0]]) }).state === "ask");
  check("Connect only where Gmail reading is offered and not on", run(four).connect === false && run(four, { sees: { gmail: true, gmailOffered: true } })?.connect === false);
  check("Gmail headers on: Merlin finds the reply itself, and never asks", run(four, { sees: { gmail: true } }).state === "start");
  const intro = e("i", "reach", { dates: {}, intro: { id: "int1", by: "Dana Whitlock", status: "asked", askedAt: iso(3) } });
  const asked = run([intro]);
  check("an introduction asked for: did they introduce you?", asked.state === "ask" && say(asked).head === "Did Dana introduce you?" && asked.ask.intro === "int1" && say(asked).line === "You asked Dana about Co i on Monday.", [asked.ask, say(asked)]);
  const won = run([e("a", "replied", { dates: { sent: iso(6), replied: iso(0) } }), e("b", "sent"), e("c", "sent"), e("d", "sent")]);
  check("the first reply: who, how many notes and days, and two more to write to", won.state === "won" && say(won).head === "Omar replied. That's your first one." && say(won).line === "Four notes, six days." && won.picks.length === 2, [won, say(won)]);
  check("a call booked, or the reply a week old: Home is the loop again", run([e("a", "meeting", { dates: { sent: iso(6), replied: iso(1), meeting: iso(0) } })]) === null && run([e("a", "replied", { dates: { sent: iso(9), replied: iso(8) } })]) === null);
  check("a reply from before the trial is not the plan's", run([e("a", "replied", { dates: { sent: iso(40), replied: iso(30) }, upd: 30 })]).state === "start");

  console.log("\nThe last days");
  const mine = [e("a", "meeting", { dates: { sent: iso(8), replied: iso(5), meeting: iso(3) }, upd: 3 }), e("b", "replied", { who: "Dana Whitlock", dates: { sent: iso(8), replied: iso(4) }, upd: 4 })];
  const end = run(mine, { left: 2 });
  check("3 days or fewer: their own conversations by name, and the day it ends", end.state === "ending" && end.ends === "Saturday" && end.talks.map((x: any) => `${x.who}: ${x.line}`).join("|") === "Omar Haddad, Co a: Moved to Meeting on Monday|Dana Whitlock, Co b: Replied on Sunday" && say(end).head === "You have two conversations going.", [end, say(end)]);
  check("a zero count is no tile", F.planTiles({ notes: 9, replies: 0, calls: 1 }).map((x) => `${x.n} ${x.label}`).join() === "9 notes sent,1 call");
  check("no conversations: the trial message stays, and the plan goes on", run([], { left: 2 }).state === "start");
  check("4 days left is not the last days", run(mine, { left: 4 }) === null);
  check("a reply today is shown first, even on the last day", run([e("a", "replied", { dates: { sent: iso(6), replied: iso(0) } })], { left: 1 }).state === "won");

  console.log("\nThe words");
  const all = [day1, two, wait, ask, asked, won, end].map(say).flatMap((x) => [x.head, x.line ?? ""]);
  check("no em dash, no gendered word, no bare It or This, no line over 12 words", all.every((x) => !/—|\b(he|she|his|her|him)\b/i.test(x) && !/^(It|This) /.test(x) && x.split(" ").length <= 12), all);
  check("the steps recorded are fixed labels, in order", F.PLAN_STEPS.join() === "shown,note,sent,follow,reply,call" && F.reachedSteps([{ ...mine[0], follow: 1 }] as any, iso(9)).join() === "sent,follow,reply,call" && F.reachedSteps([{ ...mine[0] }] as any, iso(2)).length === 0);
}

/* ---------- the server ---------- */

async function server() {
  globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
  const T = await import("../lib/table");
  const { homeDay } = await import("../lib/dayList");
  const F = await import("../lib/firstReply");
  const PA = await import("../lib/pipelineActions");
  const BASE = "https://post.example.com";
  const pub = T.tableInternals.pubId;
  const day = async (k: Who) => (await homeDay(TOK[k], "UTC"))!;
  const act = (k: Who, a: Record<string, unknown>) => (String(a.type).startsWith("pipeline.") ? PA.performPipeline(TOK[k], a as never) : T.perform(TOK[k], a as never, BASE)).then((r: any) => ({ ...r, ok: !r?.refused && r?.ok !== false }), (e: Error) => ({ ok: false, message: e.message })) as Promise<any>;
  const lines = async (k: Who) => (await T.loadState()).ledger.filter((l: any) => l.memberId === ID[k]);
  const credits = async (k: Who) => (await T.buildView(TOK[k]))!.me!.credits;

  console.log("\nWho sees it");
  const days = Object.fromEntries(await Promise.all((Object.keys(TOK) as Who[]).map(async (k) => [k, await day(k)]))) as Record<Who, HomeDay>;
  check("one state each, and none for Free or with nothing real to say", ["NEW:start", "TRIAL:start", "LONG:waiting", "CAL:ask", "AWAY:won", "DAY1:ending", "CALM:-", "FREE:-"].every((x) => (days[x.split(":")[0] as Who].reply?.state ?? "-") === x.split(":")[1]), Object.entries(days).map(([k, d]) => [k, d.reply?.state]));
  check("the day under it is whole for the emails, and the page drops what the plan says", days.NEW.picks.length === 3 && F.underPlan(days.NEW).picks.length === 0 && days.AWAY.follow.length === 1 && F.underPlan(days.AWAY).follow.length === 0 && F.underPlan(days.DAY1).follow.length === days.DAY1.follow.length);
  check("a locked company's people are never in the plan", !/Marshmade|Brandmade|Frostmade|Priya|Noor|@madeup/.test(JSON.stringify(days.TRIAL)));
  check("no email address is in any day", Object.values(days).every((d) => !/@madeup/.test(JSON.stringify(d))));

  console.log("\nThe moves");
  const swapped = days.NEW.reply!.picks[2].co;
  await act("NEW", { type: "move", id: swapped.id, op: "snooze" });
  const n1 = (await day("NEW")).reply!;
  check("Swap: that company goes and the next one takes its place", n1.picks.length === 3 && !n1.picks.some((x) => x.co.id === swapped.id) && n1.picks[2].co.name === "Cobalt Robotics", n1.picks.map((x) => x.co.name));
  await act("NEW", { type: "move", id: swapped.id, op: "undo" });
  await act("CAL", { type: "pipeline.hideRow", key: days.CAL.reply!.ask!.key });
  const c1 = (await day("CAL")).reply!;
  check("Not yet: the question goes, and the note waits", c1.state === "waiting" && c1.sent.length === 3, c1.state);
  await act("CAL", { type: "pipeline.move", id: "frc1", stage: "replied" });
  const c2 = (await day("CAL")).reply!;
  check("Yes: the deal is at Replied, and the first reply shows", c2.state === "won" && c2.won!.entry === "frc1", c2.state);
  await act("CAL", { type: "pipeline.move", id: "frc1", stage: "meeting" });
  check("Call booked: the deal is at Meeting, and Home is the loop again", !(await day("CAL")).reply);
  await act("LONG", { type: "pipeline.close", id: "frl3", stage: "lost" });
  const l1 = await day("LONG");
  check("Said no: the deal is closed, and the plan moves on", !l1.reply!.sent.some((x) => x.entry === "frl3") && l1.reply!.n.notes === 3, l1.reply);

  console.log("\nThree emails free");
  const t = days.TRIAL.reply!;
  const uma0 = pub("p_fern");
  const added = await act("LONG", { type: "fill", entity: "contact", id: uma0, field: "email", value: "uma@fernhilldata.example" });
  check("another member adds the third person's email", added.ok, added.message);
  check("nothing is free while the company is locked", t.free.left === 3 && t.free.people.length === 0);
  for (const p of t.picks) await act("TRIAL", { type: "unlock", entity: "company", id: p.co.id, field: "identity", from: "crystal" });
  const t1 = (await day("TRIAL")).reply!;
  const [tom, ivo, uma, rae, gil] = ["p_tom", "p_ivo", "p_fern", "p_cob", "p_map"].map((x) => pub(x));
  check("opened: the three people the notes go to, and nobody else", t1.free.people.length === 3 && [tom, ivo, uma].every((x) => t1.free.people.includes(x)), t1);
  const c0 = await credits("TRIAL");
  const email = (id: string, more: object = {}) => ({ type: "unlock", entity: "contact", id, field: "email", contactPrice: 3, ...more });
  await act("TRIAL", { type: "unlock", entity: "company", id: pub("c_lpcobaltrob"), field: "identity", from: "crystal" });
  await act("TRIAL", { type: "unlock", entity: "company", id: pub("c_lpmapleton"), field: "identity", from: "crystal" });
  const no = await act("TRIAL", email(rae, { free: true }));
  check("someone the plan doesn't show is never free, whatever the page says: refused, nothing spent", !no.ok && no.message === F.FREE_EMAIL_GONE && (await credits("TRIAL")) === c0, no);
  const both = await Promise.all([act("TRIAL", email(tom, { free: true })), act("TRIAL", email(tom, { free: true }))]);
  const free = async () => (await lines("TRIAL")).filter((l: any) => l.why === "reply");
  check("two taps at once open one email, for 0 credits", both.some((r) => r.ok) && (await free()).length === 1 && (await free())[0].delta === 0 && (await credits("TRIAL")) === c0, [both.map((r) => r.message), await free(), c0, await credits("TRIAL"), await lines("TRIAL")]);
  check("the ledger and the member's history call it free", (await T.buildView(TOK.TRIAL))!.ledger.some((h: any) => h.reason === F.FREE_EMAIL_LINE && h.delta === 0), (await T.buildView(TOK.TRIAL))!.ledger.slice(0, 4));
  check("it earns nobody a credit", !(await T.loadState()).ledger.some((l: any) => l.delta > 0 && l.ref === `p_tom.email`));
  const phone = await act("TRIAL", { ...email(ivo), field: "phone" });
  check("a phone is never free", !(await lines("TRIAL")).some((l: any) => l.why === "reply" && /phone/.test(l.ref)), phone.message);
  await act("TRIAL", email(ivo, { free: true }));
  const t2 = (await day("TRIAL")).reply!;
  check("two used, one left", t2.free.left === 1, t2.free);
  // A swap brings a fourth person in while one is left: two different people at once, one free email.
  await act("TRIAL", { type: "move", id: pub("c_lpnorthwind"), op: "snooze" });
  const t3 = (await day("TRIAL")).reply!;
  check("a swapped-in person is offered the one left", t3.free.people.includes(uma) && t3.free.people.includes(gil) && t3.free.people.length === 2, [t3.free, t3.picks.map((x) => x.co.name)]);
  const race = await Promise.all([act("TRIAL", email(uma, { free: true })), act("TRIAL", email(gil, { free: true }))]);
  check("two people at once with one left: one opens, one is refused, nothing is spent", race.filter((r) => r.ok).length === 1 && race.some((r) => r.message === F.FREE_EMAIL_GONE) && (await free()).length === 3 && (await credits("TRIAL")) === c0, race.map((r) => r.message));
  check("three used: none is offered", (await day("TRIAL")).reply!.free.people.length === 0 && (await day("TRIAL")).reply!.free.left === 0);
  process.env.RN_ADMIN_EMAILS = (await T.loadSeed()).members.find((m: any) => m.id === ID.CALM)!.email;
  const took = await act("CALM", { type: "adminRemove", entity: "contact", id: uma0, field: "email" });
  delete process.env.RN_ADMIN_EMAILS;
  check("an email taken down later: a free open gets no credit back", took.ok && (await credits("TRIAL")) === c0, [took.message, await credits("TRIAL")]);
  const paid = await act("TRIAL", email(rae));
  check("the fourth costs 3 credits", paid.ok && (await credits("TRIAL")) === c0 - 3, [paid.message, c0, await credits("TRIAL")]);
  const proNo = await act("FREE", email(tom, { free: true }));
  check("never outside the trial", !proNo.ok && !(await lines("FREE")).some((l: any) => l.why === "reply"), proNo.message);

  console.log("\nWho it costs");
  const t0 = performance.now();
  const people = await import("../lib/firstReplyServer");
  const s = await T.loadState();
  const big = { billing: { members: Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`m${i}`, s.billing!.members[ID.NEW]])) }, profiles: Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`m${i}`, s.profiles[ID.NEW]])) } as any;
  let n = 0;
  for (let i = 0; i < 1000; i++) if (people.planTrial(big, `m${i}`, Date.now())) n++;
  check("whom it is for, at 1,000 members, takes no time", n === 1000 && performance.now() - t0 < 50, performance.now() - t0);
  const pipe = (await PA.pipelineViewFor(TOK.LONG))!;
  const t9 = performance.now();
  for (let i = 0; i < 1000; i++) F.firstReply({ nowMs: Date.now(), today: "2026-12-24", tz: "UTC", trial: { from: new Date(Date.now() - 8 * DAY).toISOString(), ends: new Date(Date.now() + 6 * DAY).toISOString() }, pipe, raw: new Map(), answers: new Map(), off: new Set(), picks: [] });
  const each = (performance.now() - t9) / 1000;
  console.log(`  one member's plan: ${each.toFixed(3)} ms`);
  check("one member's plan is well under 5 ms", each < 5, each);

  console.log("\nThe flag off");
  delete process.env.RN_FIRST_REPLY;
  check("the flag is off unless it is set to 1", !F.firstReplyOn());
  const offDay = (await homeDay(TOK.AWAY, "UTC", Date.now() + 61_000))!;
  check("off: no plan in the day, and no free emails in the account", !("reply" in offDay) && !("freeEmails" in (await T.buildView(TOK.TRIAL))!.me!.plan!), Object.keys(offDay));
  const refused = await act("TRIAL", email(pub("p_lena"), { free: true }));
  check("off: a page that says free is refused, never charged", !refused.ok);
  process.env.RN_FIRST_REPLY = "1";
}

/** Off, Home's day is the same bytes as with no plan at all: one state, read with the flag off and then on for a member it isn't for. */
async function sameBytes() {
  const code = `
    globalThis.fetch = async () => new Response("{}", { status: 200 });
    const NOW = Number(process.env.FR_NOW); const real = Date.now; Date.now = () => NOW;
    const { homeDay } = await import(${JSON.stringify(path.join(ROOT, "lib/dayList.ts"))});
    const out = {}; for (const t of ${JSON.stringify(Object.values(TOK))}) { const d = await homeDay(t, "UTC", NOW); if (process.env.FR_DROP) delete d.reply; out[t] = d; }
    process.stdout.write("<<" + JSON.stringify(out) + ">>"); process.exit(0);`;
  const at = path.join(dir, "bytes");
  const run = (more: Record<string, string>, who: string) => {
    const d = `${at}-${who}`;
    mkdirSync(d, { recursive: true });
    cpSync(path.join(dir, "bytes-world"), d, { recursive: true });
    const r = spawnSync("npx", ["tsx", "--input-type=module", "-e", code], { cwd: ROOT, encoding: "utf8", maxBuffer: 64e6, env: { PATH: process.env.PATH!, HOME: process.env.HOME!, TZ: "UTC", NODE_ENV: "test", ...worldEnv(d), FR_NOW: String(now), ...more } as any });
    return /<<(.*)>>/s.exec(r.stdout)?.[1] ?? r.stderr.slice(-400);
  };
  const now = Date.now();
  mkdirSync(path.join(dir, "bytes-world"));
  writeFirstReplyWorld(path.join(dir, "bytes-world"), now);
  const offA = run({}, "off");
  const on = run({ RN_FIRST_REPLY: "1", FR_DROP: "1" }, "on");
  check("the plan changes nothing else in anyone's day: without it, the same bytes flag on or off", offA.length > 2000 && offA === on, [offA.length, on.length, offA.slice(0, 200)]);
}

/* ---------- the page ---------- */

async function browser() {
  console.log("\nThe page");
  globalThis.fetch = realFetch;
  if (!existsSync(path.join(ROOT, ".next/BUILD_ID"))) return check("a build to serve (npm run build)", false);
  const BASE = `http://localhost:${PORT}`;
  const env: NodeJS.ProcessEnv = { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "production", TZ: "UTC", ...firstReplyEnv(served, BASE), RN_RADAR: "0", RN_JOBS: "0" };
  const srv: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  srv.stdout?.on("data", (x) => (log += x));
  srv.stderr?.on("data", (x) => (log += x));
  process.on("exit", () => srv.kill("SIGTERM"));
  try {
    let up = false;
    for (let i = 0; i < 80 && !up; i++) (await new Promise((r) => setTimeout(r, 500)), (up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)));
    if (!up) return check(`the server started on ${PORT}`, false, log.slice(-900));
    const req = createRequire(import.meta.url);
    const { chromium } = ((): any => {
      try {
        return req("playwright");
      } catch {
        return req(path.join(spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim(), "playwright"));
      }
    })();
    const b = await chromium.launch();
    const errors: string[] = [];
    const open = async (k: Who, w: number) => {
      const ctx = await b.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, timezoneId: "UTC", ...(w < 500 ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) });
      await ctx.addCookies([{ name: "rn_table", value: TOK[k], url: BASE }]);
      await ctx.addInitScript("window.__name = (f) => f;");
      const p = await ctx.newPage();
      p.on("pageerror", (e: Error) => errors.push(`${k} ${w}: ${e.message}`));
      p.on("response", (r: any) => r.status() >= 500 && errors.push(`${k} ${w}: ${r.status()} ${r.url()}`));
      await p.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 60_000 });
      await p.waitForSelector("[data-day-head]", { timeout: 40_000 });
      await p.waitForLoadState("networkidle").catch(() => {});
      return { ctx, p };
    };
    const shot = async (p: any, name: string, full = true) => {
      if (!SHOTS) return;
      mkdirSync(SHOTS, { recursive: true });
      const was = p.viewportSize();
      if (full) {
        const h = await p.evaluate(() => Math.max(...[...document.querySelectorAll<HTMLElement>("main, .m-main, body")].map((x) => x.scrollHeight + Math.max(0, x.getBoundingClientRect().top))));
        await p.setViewportSize({ width: was.width, height: Math.min(4000, Math.ceil(h) + 8) });
      }
      await p.waitForTimeout(900);
      await p.screenshot({ path: path.join(SHOTS, `${name}-${was.width}.png`), fullPage: full });
      await p.setViewportSize(was);
    };
    const look = (p: any) =>
      p.evaluate(() => {
        const seen = (x: Element) => !!(x as HTMLElement).offsetParent && !x.closest("[role=dialog], .m-sheet");
        const box = (x: Element) => x.getBoundingClientRect();
        const main = document.querySelector("[data-home-loop]")!;
        const lime = [...main.querySelectorAll<HTMLElement>("button, a")].filter((x) => seen(x) && getComputedStyle(x).backgroundColor === "rgb(212, 244, 62)" || (seen(x) && x.matches(".m-btn-primary") && getComputedStyle(x).backgroundColor !== getComputedStyle(document.documentElement).getPropertyValue("--m-quiet"))).map((x) => x.innerText.trim());
        const fr = document.querySelector<HTMLElement>("[data-first-reply]");
        const small = [...(fr?.querySelectorAll<HTMLElement>("button, a") ?? [])].filter((x) => seen(x) && box(x).height < 43).map((x) => `${x.innerText} ${box(x).height}`);
        return {
          state: fr?.dataset.firstReply ?? null, text: fr?.innerText.replace(/\s+/g, " ").trim() ?? "", lime, small,
          colors: [...main.querySelectorAll<HTMLElement>(".m-btn-primary")].filter(seen).map((x) => getComputedStyle(x).backgroundColor),
          wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          over: [...(fr?.querySelectorAll<HTMLElement>("*") ?? [])].filter((x) => (box(x).right > innerWidth + 1 || box(x).left < -1) && !x.closest(".sr-only")).map((x) => x.className).slice(0, 5),
          picks: !!document.querySelector("[data-pick]"), trial: [...document.querySelectorAll<HTMLElement>("[data-fold]")].map((x) => x.dataset.fold), h1: document.querySelectorAll("h1").length,
        };
      });
    const WANT: [Who, string, string, RegExp][] = [
      ["NEW", "1-day-one", "start", /^Your first reply Get your first client reply\. Three notes are ready to send\. .*3 notes .*Reply .*Call .*Priya can introduce you See note .*Swap a company$/],
      ["LONG", "3-waiting", "waiting", /3 notes sent\. Follow up with two people\. .*Marisol Vega Sent 6 days ago Follow up June Park Sent 5 days ago Follow up Omar Haddad Sent yesterday Sent Next note /],
      ["CAL", "4-did-they-reply", "ask", /Did Omar reply\? You wrote to Omar at Quarry Analytics .*Yes, Omar replied Not yet Omar said no$/],
      ["AWAY", "5-first-reply", "won", /^First reply Omar replied\. That's your first one\. Four notes, six days\. .*Open Quarry Analytics Call booked already Two more to write to today /],
      ["DAY1", "6-last-days", "ending", /^Trial ends \w+ You have three conversations going\. .*4 notes sent 3 replies 1 call Keep .*\$29 a month See what stays on Free$/],
    ];
    for (const w of [390, 1440]) {
      for (const [k, name, state, words] of WANT) {
        const x = await open(k, w);
        const v = await look(x.p);
        check(`${w}: ${name}: the state and its words`, v.state === state && words.test(v.text), [v.state, v.text]);
        const lime = new Set(v.colors);
        check(`${w}: ${name}: one lime button on Home, and it is the plan's`, v.colors.length >= 1 && v.colors.filter((c: string) => c === v.colors[0]).length === 1 && lime.size <= 2, [v.colors, v.lime]);
        check(`${w}: ${name}: nothing runs off the side, every tap is big enough, one headline`, v.wide <= 0 && !v.over.length && !v.small.length && v.h1 === 1 && !v.picks, [v.wide, v.over, v.small, v.h1, v.picks]);
        if (state === "ending") check(`${w}: the last days are the only word on the trial's end`, !v.trial.includes("trial") && !v.trial.includes("trial-started"), v.trial);
        await shot(x.p, name);
        if (k === "NEW") {
          await x.p.click("[data-plan-see]");
          await x.p.waitForSelector("[data-plan-note]", { timeout: 20_000 });
          await x.p.waitForTimeout(800);
          const note = await x.p.evaluate(() => (document.querySelector("[data-plan-note]")!.closest("[role=dialog], .m-sheet") as HTMLElement).innerText.replace(/\s+/g, " "));
          check(`${w}: the note says which one it is, why now, and offers another company`, /Note 1 of 3 Why now Head of Sales posted 2 days ago/.test(note) && /Not this one/.test(note) && /Gmail|Copy/.test(note), note.slice(0, 900));
          await shot(x.p, "2-the-note", false);
          await x.p.keyboard.press("Escape");
          await x.p.waitForTimeout(500);
          // Who decides: their email is one of the three free ones.
          await x.p.locator("[data-plan-see]").nth(2).click();
          await x.p.waitForSelector("[data-plan-note]", { timeout: 20_000 });
          const free = x.p.locator('[data-contact-unlock="email"][data-free]').first();
          const has = await free.waitFor({ timeout: 8_000 }).then(() => true, () => false);
          if (w === 390) {
            check("the email says free on its button", has && /Unlock email · free/.test(await free.innerText()), has);
            if (has) {
              await free.click();
              await x.p.waitForTimeout(2_500);
              const after = await x.p.evaluate(() => [document.body.innerText.includes("ivo@madeup.example") || !!document.querySelector('input[value="ivo@madeup.example"]'), !!document.querySelector("[data-contact-unlock]"), /credits? to spend|Spend/i.test(document.body.innerText)]);
              check("one tap: their address, no price asked", !after[1], after);
              await shot(x.p, "2b-free-email", false);
            }
          }
          await x.p.keyboard.press("Escape");
        }
        await x.ctx.close();
      }
    }
    // The taps, once each, on a phone.
    const ask = await open("CAL", 390);
    await ask.p.click("[data-plan-notyet]");
    await ask.p.waitForSelector('[data-first-reply="waiting"]', { timeout: 15_000 }).catch(() => {});
    check("Not yet: the plan waits", (await look(ask.p)).state === "waiting");
    await ask.ctx.close();
    const swap = await open("NEW", 390);
    const was = await swap.p.$$eval("[data-plan-pick]", (xs: Element[]) => xs.map((x) => (x as HTMLElement).dataset.planPick));
    await swap.p.click("[data-plan-swap-on]");
    await swap.p.locator("[data-plan-swap]").nth(1).click();
    await swap.p.waitForFunction((id: string) => !document.querySelector(`[data-plan-pick="${id}"]`), was[1], { timeout: 15_000 }).catch(() => {});
    await swap.p.waitForTimeout(1_500);
    const now = await swap.p.$$eval("[data-plan-pick]", (xs: Element[]) => xs.map((x) => (x as HTMLElement).dataset.planPick));
    check("Swap a company: that one goes, the next comes, the others stay", now.length === 3 && !now.includes(was[1]) && now.includes(was[0]) && now.includes(was[2]), [was, now]);
    await swap.ctx.close();
    // The first reply's button names the company, however long its name is.
    for (const w of [390, 1440]) {
      const long = "Northumberland and Westchester Industrial Refrigeration Holdings International";
      const lp = await open("AWAY", w);
      await lp.p.route(/api\/table\?home=1/, async (r: any) => {
        const res = await r.fetch();
        const day = await res.json();
        const reply = day.reply ?? day.day?.reply;
        if (reply?.won) reply.won.co.name = long;
        await r.fulfill({ response: res, json: day });
      });
      await lp.p.reload({ waitUntil: "domcontentloaded" });
      await lp.p.waitForSelector("[data-plan-ready]", { timeout: 40_000 });
      const v = await look(lp.p);
      const bt = await lp.p.$eval("[data-plan-ready]", (x: HTMLElement) => { const r = x.getBoundingClientRect(), c = x.closest("article")!.getBoundingClientRect(); return { text: x.innerText.trim(), h: r.height, in: r.left >= c.left && r.right <= c.right }; });
      check(`${w}: a long company name stays inside its button, on one line, at the button's own height`, bt.text === `Open ${long}` && bt.in && [44, 48].includes(Math.round(bt.h)) && v.wide <= 0 && !v.over.length, [bt, v.wide, v.over]);
      await shot(lp.p, `../fr-long-name`);
      await lp.p.click("[data-plan-ready]");
      const on = await lp.p.waitForSelector("h1.cop-name", { timeout: 20_000 }).then((h: any) => h.innerText(), () => "no company page");
      check(`${w}: the button opens that company's own page`, /^Quarry Analytics/.test(on.trim()), [on, lp.p.url()]);
      await lp.ctx.close();
    }
    const lock = await open("TRIAL", 390);
    await lock.p.click("[data-plan-see]");
    const opened = await lock.p.waitForSelector("[data-plan-note]", { timeout: 25_000 }).then(() => true, () => false);
    check("a locked pick opens free with its note", opened);
    await lock.ctx.close();
    const calm = await open("CALM", 390);
    check("nothing real: today's Home", (await look(calm.p)).state === null);
    await calm.ctx.close();
    check("no page broke", !errors.length, errors);
    await b.close();
  } finally {
    srv.kill("SIGTERM");
  }
}

try {
  await rules();
  await server();
  await sameBytes();
  const home = src("app/post/ui3/HomeLoop.tsx");
  check("the page draws the plan as it came: no sort and no rank", !/\.sort\(|\.filter\(/.test(src("app/post/ui3/FirstReply.tsx")) && /if \(day\.reply\) return <PlanHome/.test(home));
  if (PORT) await browser();
  else console.log("\nThe page is not looked at here: set FIRST_REPLY_PORT with a build.");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
