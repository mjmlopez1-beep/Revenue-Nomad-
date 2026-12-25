/**
 * Your first reply (owner, Dec 24, 2026, the approved pictures): a trial member's Home, from three notes to one real reply.
 * The plan's rules, its answers and its free emails, in process. The page has its own suite: scripts/test-first-reply-page.mts.
 *
 *   npx tsx scripts/test-first-reply.mts
 *
 * It checks: a pick needs a real signal and a real way in, the nearest way first; the states and when each comes; a follow-up
 * on the deal's own day; both reply routes (Merlin sees it, or asks); the last days; three emails free, each once, only the
 * plan's own, only in the trial, two taps at once; RN_FIRST_REPLY off leaves Home and the account as they were.
 *
 * FAULTS (scripts/firstReplyWorld.mts) are the twenty an outside reviewer found in the first version. Every one has checks of
 * its own, here or on the page, and the last line fails when one is missing. The trials are walked with the pipeline's own
 * functions, so every date is one the app would keep. Every company, person and token is made up.
 */
import { execFile } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { dice } from "./dice.mjs";
import { WORLD_UNSET, worldEnv } from "./homeLoopWorld.mts";
import { FAULTS, FR_ID as ID, FR_TOK as TOK, ONLY_ON_PAGE, OPENED, firstReplyEnv, oneDay, writeFirstReplyWorld, type FrWho as Who } from "./firstReplyWorld.mts";
import type { HomeDay } from "../lib/dayTypes";
import type { PipelineEntry, PipelineLog, PlanDo } from "../lib/pipeline";

const ROOT = path.resolve(import.meta.dirname, "..");
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 1400)}`}`);
};
const covered = new Set<number>();
const fault = (n: number, name: string, ok: boolean, detail?: unknown) => (covered.add(n), check(`fault ${n}: ${name}`, ok, detail));
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const DAY = 86_400_000;
/* eslint-disable @typescript-eslint/no-explicit-any */
// The company page's own code is read here too: its style sheets are nothing.
(Module as any)._extensions[".css"] = (m: { exports: unknown }) => void (m.exports = {});
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const dir = mkdtempSync(path.join(tmpdir(), "rn-first-reply-"));
const world = path.join(dir, "world");
mkdirSync(world);
await oneDay();
writeFirstReplyWorld(world);
Object.assign(process.env, firstReplyEnv(world));
for (const k of WORLD_UNSET) delete process.env[k];
const F = await import("../lib/firstReply");
const FW = await import("../lib/firstReplyWords");
const P = await import("../lib/pipeline");
const { localDay } = await import("../lib/localDay");

/* ---------- a made-up member's trial, walked with the pipeline's own functions ---------- */

/** Day 0 of the trial: a Monday, 3pm UTC. */
const T0 = Date.parse("2026-12-07T15:00:00Z");
const at = (d: number, h = 0) => T0 + d * DAY + h * 3_600_000;
const iso = (ms: number) => new Date(ms).toISOString();
const COS: Record<string, string | null> = { quarry: "Quarry Analytics", alder: "Alder Systems", halcyon: "Halcyon Freight", tide: "Tidewater Apps", locked: null };
/** A pick's company goes by its name. */
const coName = (id: string) => (id in COS ? COS[id] : id);
const coAt = (id: string) => ({ id: `c_${id}`, name: coName(id), locked: coName(id) === null });
const PICKS = ["Pick One", "Pick Two", "Pick Three", "Pick Four", "Pick Five"].map((name) => ({ co: coAt(name), head: `${name} raised a Series B`, sub: "Write to Ivo, the CEO", why: `${name} · raised money 2 days ago`, open: false }));
/** What the yes, the later and the no of each question save (app/post/ui3/FirstReply.tsx ANSWERS). */
const SAVES: Record<"talk" | "reply" | "intro", [PlanDo, PlanDo, PlanDo]> = { talk: ["talk", "notnow", "no"], reply: ["replied", "wait", "no"], intro: ["made", "wait", "declined"] };
/** Every headline, line and answer a walk below shows, for the words' own checks at the end. */
const SAID = new Set<string>();
const LABELS = new Set<string>();
type Plan = NonNullable<ReturnType<typeof F.firstReply>>;
const say = (p: Plan | null) => {
  if (!p) return { head: null, line: null, tab: null, note: null, bar: "" };
  const q = { ...p, free: { left: 0, people: [] } };
  const { head, line } = F.planHead(q);
  for (const v of [head, line, p.also?.head, p.also?.line, ...p.sent.flatMap((r) => [r.intro?.head, r.intro?.line])]) if (v) SAID.add(v);
  for (const a of [p.ask, p.also, ...p.sent.map((r) => r.intro)]) for (const v of [a?.yes, a?.later, a?.no]) if (v) LABELS.add(v);
  return { head, line, tab: F.planTab(q), note: F.noteTab(q), bar: F.planSteps(q).map((s) => `${s.at === "done" ? "✓ " : ""}${s.label}`).join(" > ") };
};
const asks = (p: Plan | null) => (p?.ask ? [p.ask.yes, p.ask.later, p.ask.no].filter(Boolean).join("|") : "");
const rowSays = (p: Plan | null) => p?.sent.map((r) => `${r.who} / ${r.when} / ${r.act ?? "-"}${r.waits ? " / They replied" : ""}`) ?? [];
/** Every deal the plan speaks of, wherever on it. */
const has = (p: Plan | null, id: string) => !!p && [...p.sent, ...p.talks, p.ask, p.won, p.also].some((r) => r?.entry === id);
const span = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, k) => from + k);

interface Opts { tz?: string; days?: number; paid?: boolean; gmail?: boolean; offered?: boolean; client?: boolean; aside?: boolean; /** The companies the trial opened, by the keys above. */ closes?: string[]; /** Who decides there, by name. */ decides?: Record<string, string>; picks?: number; mail?: boolean; answers?: Map<string, any>; other?: string[]; by?: string }
function walk(o: Opts = {}, log: PipelineLog = P.emptyPipeline()) {
  const by = (id: string) => log.entries.find((e) => e.id === id)!;
  const askOn = (id: string) => log.intros.find((i) => i.id === by(id).introId);
  /** The deal as the app hands it to the page (lib/pipelineActions.ts pipelineViewOf). */
  const rec = (e: PipelineEntry) => {
    const i = askOn(e.id);
    return {
      id: e.id, company: `c_${e.companyId}`, name: coName(e.companyId), stage: e.stage, channel: e.channel, to: { label: "", name: e.to.name ?? null, role: e.to.role ?? null, google: false }, dates: e.dates, via: e.via,
      due: P.isOpen(e.stage) ? e.due : null, follow: e.follow, fix: e.stage === "replied" && (e.via.replied === "gmail" || e.via.replied === "message") ? ["notReply"] : [], ...(P.isOpen(e.stage) && P.lateHidden(e) ? { lateOff: true } : {}), ...(o.other?.includes(e.id) ? { other: true } : {}), log: e.log,
      ...(i ? { intro: { id: i.id, by: o.by ?? i.introducer.name ?? (i.introducer.role ? `the ${i.introducer.role}` : "Someone you know"), status: i.status, askedAt: i.askedAt, ...(i.conversationId ? { conversation: i.conversationId } : {}), ...(P.saidYes(e, i) ? { yes: true } : {}) } } : {}), createdAt: e.createdAt, updatedAt: e.updatedAt,
    };
  };
  const plan = (d: number, h = 0, more: Opts = {}): Plan | null => {
    const x = { ...o, ...more };
    const now = at(d, h);
    const tz = x.tz ?? "UTC";
    return F.firstReply({
      nowMs: now, today: localDay(now, tz), tz, trial: { from: iso(at(0, -1)), ends: iso(at(x.days ?? 14, -1)), ...(x.paid ? { paid: true } : {}) },
      pipe: { entries: log.entries.map(rec), intros: log.intros.map((i) => ({ id: i.id, side: "asked", who: i.introducer.name ?? "", status: i.status, askedAt: i.askedAt, ...(i.madeAt ? { madeAt: i.madeAt } : {}), ...(i.declinedAt ? { declinedAt: i.declinedAt } : {}), entry: i.entryId, company: i.companyId ? `c_${i.companyId}` : null })), sees: { gmail: !!x.gmail, gmailOffered: !!x.offered } } as any,
      raw: new Map(log.entries.map((e) => [e.id, e])), answers: x.answers ?? new Map(), off: log.off ?? {},
      opened: (log.opened ?? []).filter((n) => now - Date.parse(n.at) < P.OPENED_KEEP_DAYS * DAY).map(({ companyId, ...n }) => ({ ...n, co: coAt(companyId) })),
      client: !!x.client, aside: !!x.aside, closes: (x.closes ?? []).map((k) => `c_${k}`), decides: new Map(Object.entries(x.decides ?? {}).map(([k, v]) => [`c_${k}`, v])),
      // A company with a deal is never offered again: the day's own list leaves it out.
      picks: PICKS.filter((k) => !log.entries.some((e) => e.companyId === k.co.name)).slice(0, x.picks ?? 5).map((k) => ({ ...k, ...(x.mail === undefined ? {} : { mail: x.mail }) })),
    });
  };
  const note = (id: string, companyId: string, d: number, name: string | null = "Omar Haddad", more: { h?: number; role?: string; channel?: any; conversationId?: string } = {}) =>
    P.openEntry(log, { id, companyId, channel: more.channel ?? "email", to: { ...(name ? { name } : {}), ...(more.role ? { role: more.role } : {}) }, source: "crystal", via: "note", nowMs: at(d, more.h ?? 0), ...(more.conversationId ? { conversationId: more.conversationId } : {}) }).entry;
  const askIntro = (id: string, companyId: string, d: number, introducer: { name?: string; role?: string; memberId?: string } = { name: "Dana Whitlock" }, more: { h?: number; conversationId?: string } = {}) =>
    P.askIntro(log, { introId: `i_${id}`, entryId: id, companyId, introducer, nowMs: at(d, more.h ?? 0), source: "crystal", ...(more.conversationId ? { conversationId: more.conversationId } : {}) }).entry;
  const seen = (id: string) => P.planSeen(by(id), askOn(id));
  const tap = (id: string, what: PlanDo, d: number, h = 0, key?: string) => P.planTap(log, by(id), { do: what, seen: seen(id), key }, at(d, h));
  /** One answer to the question on the card, as the page sends it: about the deal as the card had it. */
  const answer = (d: number, h: number, k: 0 | 1 | 2, a = plan(d, h)!.ask!) => P.planTap(log, by(a.entry!), { do: SAVES[a.kind as keyof typeof SAVES][k], seen: a.seen, key: a.key }, at(d, h));
  /** The one asked for an introduction answers, on Merlin. */
  const made = (id: string, status: "made" | "declined", d: number, h = 0) => (P.markIntro(askOn(id)!, status, "introducer", at(d, h)), P.introAnswered(by(id), status, at(d, h)));
  return { log, by, rec, plan, note, askIntro, seen, tap, answer, made, copy: (more: Opts = {}) => walk({ ...o, ...more }, structuredClone(log)) };
}

const askOf = (w: ReturnType<typeof walk>, id: string) => w.log.intros.find((i) => i.entryId === id);

/* ---------- the rules, pure ---------- */

async function rules() {
  console.log("\nThe picks");
  const row = (kind: string, day?: string) => ({ kinds: [kind], lines: [], sigs: [{ kind, line: kind === "funding" ? "Raised a Series B · x" : "Lists no Sales leader · x", ...(day ? { at: day } : {}) }] });
  const node = (label: string, role = "to", sub = "CEO") => ({ label, role, sub });
  const way = {
    can: { kind: "intro", head: "Dana can introduce you.", route: "r", nodes: [node("Dana Whitlock", "via"), node("Tom Marsh")] },
    know: { kind: "know", head: "You know the CEO directly.", route: "r", nodes: [node("Tom Marsh")] },
    write: { kind: "write", head: "Write to the CEO.", route: "r", nodes: [node("Tom Marsh")] },
    find: { kind: "find", head: "Find who decides.", nodes: [] },
  } as Record<string, any>;
  const pick = (id: string, w: any, o: any = {}) => ({ row: o.row ?? { ...row("funding", "2026-12-20"), name: id }, rec: { id, name: o.hidden ? null : id, hidden: o.hidden ?? false, engagements: [], people: [], cells: {} }, open: o.open ?? null, kind: o.kind ?? "buyer", way: w, client: o.client, warm: !!o.warm, once: o.once, mail: o.mail, fresh: o.fresh, fn: "Sales", today: "2026-12-24" }) as any;
  const order = (...xs: any[]) => F.planPicks(xs, 40).map((x) => x.co.id).join();
  const got = F.planPicks([pick("D", way.write), pick("K", way.know), pick("I", way.can), pick("X", way.find), pick("N", null)], 40);
  check("the nearest way in first: an introduction, someone they know, then who decides", got.map((x) => x.co.id).join() === "I,K,D", got);
  check("no way in is no pick, and none is made up", got.length === 3 && got.map((x) => x.sub).join("|") === "Dana can introduce you|You know Tom, the CEO|Write to Tom, the CEO", got.map((x) => x.sub));
  check("no real signal is no pick", F.planPicks([pick("G", way.can, { row: row("gap", "2026-12-20") }), pick("T", way.can, { row: row("tenure") })], 40).length === 0);
  {
    const whyOf = (o: any = {}) => F.planPicks([pick("I", way.can, o)], 40)[0].why;
    const role = { kind: "role", seatId: "s1", title: "Head of Sales", fn: "Sales", since: "2026-12-20", posting: null };
    check("beside \"Note 1 of 3\": the company and why now, in a few words", whyOf() === "I · raised money 4 days ago" && whyOf({ row: row("departure", "2026-12-23") }) === "I · leader left yesterday" && whyOf({ open: role }) === "I · posted 4 days ago", [whyOf(), whyOf({ row: row("departure", "2026-12-23") }), whyOf({ open: role })]);
    check("a signal's day is said only when it is on file", whyOf({ row: row("funding") }) === "I · raised money" && whyOf({ open: { ...role, since: null }, row: row("role") }) === "I · open now", [whyOf({ row: row("funding") }), whyOf({ open: { ...role, since: null }, row: row("role") })]);
  }
  check("the note's title says who it goes to and their job, whole or not at all", F.noteTitle("Tom", "CEO") === "A note to Tom, the CEO" && F.noteTitle("Tom", "Chief Marketing Officer") === "A note to Tom" && F.noteTitle("Tom", null) === "A note to Tom" && F.noteTitle("Tom", "Works with clients") === "A note to Tom", [F.noteTitle("Tom", "Chief Marketing Officer"), F.noteTitle("Tom", "Works with clients")]);
  const shut = { kind: "locked", nodes: [] };
  const locked = (id: string, o: any = {}) => pick(id, shut, { hidden: true, once: o.warm ? "warm" : "named", row: { ...row("funding", "2026-12-20"), name: id }, ...o });
  const lark = F.planPicks([locked("Lark"), locked("Wren", { warm: true })], 1);
  fault(18, "a locked company says what Merlin knows, in plain words, never a name", lark.map((x) => x.sub).join("|") === "You have a warm path in|Merlin knows who to write to" && lark.every((x) => x.to === null && x.open), lark);
  check("a locked company needs a free open left", F.planPicks([locked("Lark")], 0).length === 0);
  {
    // A fractional works there now: the company's own page says hello to them, and the plan's note is to the client.
    const hello = { kind: "intro", head: "Owen Blake works there now.", route: "o", catchUp: true, nodes: [node("Owen Blake", "via"), node("Tom Marsh", "decides")] };
    const past = F.planPicks([pick("H", hello, { client: way.write })], 40);
    check("past a fractional who works there now, to who decides, with that way kept on the pick", past.length === 1 && past[0].sub === "Write to Tom, the CEO" && past[0].to === "Tom Marsh" && past[0].way === (way.write as any), past);
    check("nobody else to write to there: no pick", !F.planPicks([pick("H", hello), pick("J", hello, { client: way.find }), pick("K", hello, { client: hello })], 40).length);
    check("every other pick is as its own page has it", got.every((x) => !("way" in x)));
    const none = F.planPicks([locked("Lark", { once: null }), locked("Wren", { warm: true, once: null }), locked("Moth", { kind: "find" }), locked("Finch", { kind: "holder" })], 40);
    check("a locked company is offered only when the tap will find someone to write to", !none.length, none);
    const peer = F.planPicks([locked("Wren", { warm: true, once: "named" }), locked("Finch", { once: "warm" })], 40);
    check("a warm path is said only where it leads to the client, and a match in their own files is never told early", peer.map((x) => x.sub).join("|") === "Merlin knows who to write to|Merlin knows who to write to", peer.map((x) => x.sub));
  }
  fault(18, "people with an email come first, within each kind of way in", order(pick("A", way.write), pick("B", way.write, { mail: true }), pick("C", way.know), pick("E", way.know, { mail: true }), pick("I", way.can)) === "I,E,C,B,A" && order(locked("L"), pick("W", way.write, { mail: false }), locked("M", { mail: true })) === "M,W,L", [order(locked("L"), pick("W", way.write, { mail: false }), locked("M", { mail: true }))]);
  check("a company opened today keeps its place on the card", order(pick("A", way.write, { mail: true }), pick("B", way.write, { fresh: true })) === "B,A");

  console.log("\nThe states");
  const day1 = walk().plan(0);
  check("day one: three picks and one more to swap in", day1!.state === "start" && day1!.picks.length === 3 && day1!.swap && say(day1).head === "Get your first client reply." && say(day1).line === "Three notes are ready to send." && say(day1).tab === "Your first reply", [say(day1), day1]);
  fault(18, "\"ready to send\" is said only when everyone on the card has an email", say(walk({ mail: false }).plan(0)).line === "Merlin drafts each note, and you send it.", say(walk({ mail: false }).plan(0)));
  const two = walk({ picks: 2 }).plan(0)!;
  check("fewer than three: what there is, and the words and the bar say two", two.picks.length === 2 && !two.swap && say(two).line === "Two notes are ready to send." && say(two).bar === "2 notes > Reply > Call" && say(two).note === "Note 1 of 2", say(two));
  check("none: no plan, so today's Home", walk({ picks: 0 }).plan(0) === null);
  {
    const w = walk();
    w.note("a", "quarry", 0);
    w.note("b", "alder", 1, "June Park");
    w.note("c", "halcyon", 5, "Marisol Vega");
    for (const d of [2, 3]) w.answer(d, 1, 1);
    const p = w.plan(6);
    check("three sent: who to follow up with, the longest wait first, and one next note", p!.state === "waiting" && say(p).head === "Follow up with two people." && p!.picks.length === 1, [say(p), p]);
    fault(20, "each row names the person, their company and the day", rowSays(p).join("; ") === "Omar Haddad / Quarry Analytics · sent 6 days ago / follow / They replied; June Park / Alder Systems · sent 5 days ago / follow / They replied; Marisol Vega / Halcyon Freight · sent yesterday / - / They replied", rowSays(p));
  }

  console.log("\nThe reply");
  {
    const w = walk({ offered: true });
    w.note("a", "quarry", 0);
    w.note("b", "alder", 1, "June Park");
    const q = w.plan(2, 1);
    check("Merlin can't see it: it asks about the oldest note, by name and day", q!.state === "ask" && say(q).head === "Did Omar reply?" && say(q).line === "You wrote to Omar at Quarry Analytics on Monday." && asks(q) === "Yes, Omar replied|Not yet|Omar said no" && q!.connect, [say(q), asks(q)]);
    check("not before 2 days", w.plan(1, 2)!.state === "start");
    check("Connect only where Gmail reading is offered and not on", !walk({}, w.log).plan(2, 1)!.connect && !walk({ gmail: true, offered: true }, w.log).plan(2, 1)!.connect);
    check("Gmail headers on: Merlin finds the reply itself, and never asks", span(2, 13).every((d) => !walk({ gmail: true }, w.log).plan(d)!.ask));
    w.answer(2, 1, 1);
    // June's note is next, a day later. Omar's comes round again two days after a follow-up to him went out, and no sooner.
    check("Not yet asks again only after a newer note", span(2, 13).every((d) => w.plan(d, 2)!.ask?.entry !== "a") && ((c) => (c.answer(3, 1, 1), P.followedUp(c.by("a"), "note", at(5), at(5)), span(3, 6).every((d) => !c.plan(d, 2)!.ask) && c.plan(7, 1)!.ask?.entry === "a"))(w.copy()), span(2, 13).map((d) => w.plan(d, 2)!.ask?.entry));
  }
  {
    const w = walk();
    w.askIntro("i", "quarry", 0);
    const q = w.plan(3);
    check("an introduction asked for: did they introduce you?", say(q).head === "Did Dana introduce you?" && q!.ask!.kind === "intro" && say(q).line === "You asked Dana about Quarry Analytics on Monday." && asks(q) === "Yes, Dana did|Not yet|Dana said no", [say(q), asks(q)]);
  }

  console.log("\n1. A no");
  {
    const w = walk();
    w.note("a", "quarry", 0);
    w.note("b", "alder", 0, "June Park", { h: 1 });
    const q = w.plan(2, 2);
    w.answer(2, 2, 0);
    const t = w.plan(2, 3);
    fault(1, "after \"Yes, Omar replied\" it asks one thing, and celebrates nothing yet", q!.ask!.kind === "reply" && t!.state === "ask" && say(t).head === "Does Omar want to talk?" && say(t).line === "Omar at Quarry Analytics replied." && asks(t) === "Yes, Omar does|Omar said not now|Omar said no" && !t!.won, [say(t), asks(t)]);
    for (const k of [1, 2] as const) {
      const c = w.copy();
      c.answer(2, 3, k);
      const ps = span(2, 13).map((d) => c.plan(d, 4));
      fault(1, `"${asks(t).split("|")[k]}" is never celebrated, and the plan goes on to June every day`, ps.every((p) => p && p.state !== "won" && p.state !== "ending" && has(p, "b") && !has(p, "a")), ps.map((p) => say(p).head));
    }
    const yes = w.copy();
    yes.answer(2, 3, 0);
    const v = yes.plan(2, 4);
    check("a yes: the first reply, who, how many notes, and two more to write to", v!.state === "won" && say(v).head === "You got your first reply from Omar." && say(v).line === null && v!.picks.length === 2 && say(v).bar === "✓ 2 notes > ✓ Reply > Call", say(v));
    const lost = yes.copy();
    P.closeEntry(lost.by("a"), "lost", at(3));
    fault(1, "that deal lost later on Pipeline: the plan is still here every day", span(3, 13).every((d) => ((p) => !!p && !p.won && has(p, "b"))(lost.plan(d, 1))), span(3, 13).map((d) => say(lost.plan(d, 1)).head));
    // Omar's no came first, then June replies: June's reply gets its own card.
    const june = w.copy();
    june.answer(2, 3, 2);
    june.tap("b", "replied", 4);
    june.answer(4, 1, 0);
    fault(1, "after a no, the next one's reply has its card", june.plan(4, 2)!.won?.first === "June" && say(june.plan(4, 2)).head === "June wants to talk.", say(june.plan(4, 2)));
    // Two open replies: the newest leads, and the older one keeps a row with its answer button.
    const both = yes.copy();
    both.tap("b", "replied", 5);
    const p5 = both.plan(5, 1);
    fault(1, "two replies open: the newest leads, the older keeps its button", p5!.ask?.kind === "talk" && p5!.ask.first === "June" && p5!.sent.some((r) => r.entry === "a" && r.act === "reply"), [say(p5), rowSays(p5)]);
    const noes = walk();
    for (const [k, id] of ["a", "b", "c"].entries()) (noes.note(id, ["quarry", "alder", "halcyon"][k], 0, ["Omar Haddad", "June Park", "Marisol Vega"][k], { h: k }), P.closeEntry(noes.by(id), "lost", at(2, k)));
    fault(1, "three no's: three more companies, every day to the last", span(2, 13).every((d) => ((p) => p?.state === "start" && p.picks.length === 3)(noes.plan(d, 4))) && say(noes.plan(2, 4)).head === "Here are three more companies.", say(noes.plan(2, 4)));
    check("a call booked, or a week after the reply: Home is the loop again", ((c) => (c.tap("a", "booked", 3), c.plan(3, 1) === null))(yes.copy()) && !!yes.plan(9) && yes.plan(10) === null);
  }

  console.log("\n2. Deals from before");
  {
    for (const stage of ["replied", "meeting", "proposal", "won"] as const) {
      const w = walk();
      P.addDeal(w.log, { id: "x", companyId: "quarry", nowMs: at(1), stage });
      const ps = span(1, 10).map((d) => w.plan(d, 1));
      fault(2, `a deal added by hand at ${stage}: the plan goes on, counts nothing of it, and never says "first"`, ps.every((p) => p?.state === "start" && !p.won && !p.win && !p.n.notes && !p.n.replies && !p.n.calls && say(p).head === "Get your next client reply." && say(p).tab === "Your next reply" && say(p).bar === "3 notes > Reply > Call"), ps.map((p) => [p?.state, p?.n, say(p)]));
    }
    const old = walk();
    old.note("old", "quarry", -20);
    P.moveEntry(old.by("old"), "replied", at(3));
    const p = old.plan(3, 1);
    fault(2, "a note from before the trial, answered in it, is not the plan's doing", p?.state === "start" && !p.won && !p.n.notes && !p.n.replies && say(p).head === "Get your next client reply.", [say(p), p?.n]);
    old.note("b", "alder", 3, "June Park", { h: 2 });
    old.tap("b", "replied", 5);
    old.answer(5, 1, 0);
    fault(2, "with a reply on file from before, the next one isn't called the first", old.plan(5, 2)!.state === "won" && !old.plan(5, 2)!.won!.only && say(old.plan(5, 2)).head === "June wants to talk.", say(old.plan(5, 2)));
    fault(2, "nor with a client or a seat of theirs on file", say(walk({ client: true }).plan(0)).head === "Get your next client reply.");
    // A reply dated before the note that went out is not an answer to it.
    const back = walk();
    P.addDeal(back.log, { id: "a", companyId: "quarry", nowMs: at(0), stage: "replied" });
    back.by("a").dates.sent = iso(at(1));
    fault(2, "an answer has to come after the note", back.plan(1, 1)!.n.replies === 0 && !back.plan(1, 1)!.won && back.plan(1, 1)!.ask?.kind !== "talk", back.plan(1, 1));
  }

  console.log("\n3. \"They replied\"");
  {
    const w = walk({ gmail: true, offered: true });
    w.note("a", "quarry", 0);
    w.note("l", "alder", 0, "June Park", { channel: "linkedin", h: 1 });
    w.askIntro("i", "halcyon", 0);
    const every = (c: ReturnType<typeof walk>) => span(0, 13).every((d) => ((p) => !!p && ["a", "l", "i"].every((id) => (p.ask?.entry === id ? p.ask.kind !== "sent" : p.sent.some((r) => r.entry === id && r.waits))))(c.plan(d, 2)));
    fault(3, "every day, on every note still waiting, Gmail connected or not, LinkedIn and introductions too", every(w) && every(walk({}, w.log)), span(0, 13).map((d) => rowSays(w.plan(d, 2))));
    fault(3, "with Gmail on, an introduction and a note sent on LinkedIn are still asked about, the oldest first, and the email never", w.plan(2, 2)!.ask?.entry === "i" && ((c) => (c.answer(2, 2, 1), c.plan(3, 2)!.ask?.entry === "l" && (c.answer(3, 2, 1), span(4, 10).every((d) => !c.plan(d, 2)!.ask))))(w.copy()), w.plan(2, 2)!.ask);
    w.tap("a", "replied", 3);
    fault(3, "one tap: Merlin asks if they want to talk", say(w.plan(3, 1)).head === "Does Omar want to talk?", say(w.plan(3, 1)));
    fault(3, "on an introduction asked for, it asks whether they made it", w.plan(1)!.sent.find((r) => r.entry === "i")!.intro?.head === "Did Dana introduce you?");
    fault(3, "no row says only \"Sent\"", !/>\s*(✓\s*)?Sent\s*</.test(src("app/post/ui3/FirstReply.tsx")));
  }

  console.log("\n4. A note opened");
  {
    const w = walk({ days: 30 });
    const priya = { companyId: "Pick One", to: { name: "Priya Raman", role: "Account Manager" }, channel: "intro" as const, intro: true, route: "r1" };
    P.noteOpened(w.log, priya, at(0));
    const p = w.plan(1);
    fault(4, "Home asks about it first, by name, with a yes and a not yet", p!.state === "ask" && p!.ask!.kind === "sent" && say(p).head === "Did you send the note to Priya?" && say(p).line === "You opened the note about Pick One yesterday." && asks(p) === "Yes, I sent it|Not yet", [say(p), asks(p)]);
    fault(4, "every day until it is answered, for 14 days, then it is forgotten", span(0, 13).every((d) => w.plan(d, 1)?.ask?.kind === "sent") && !w.plan(14, 1)!.ask && w.plan(14, 1)!.picks[0].co.name === "Pick One", span(0, 14).map((d) => w.plan(d, 1)?.ask?.kind));
    fault(4, "meanwhile that company isn't offered again, and the bar still says three", span(0, 13).every((d) => !w.plan(d, 1)!.picks.some((x) => x.co.name === "Pick One")) && say(p).bar === "3 notes > Reply > Call" && p!.n.notes === 0, [p!.picks, say(p).bar]);
    fault(4, "what goes with \"Yes, I sent it\" is the note as it was opened", JSON.stringify(p!.ask!.note) === JSON.stringify({ to: priya.to, channel: "intro", intro: true, route: "r1" }), p!.ask!.note);
    const sent = w.copy();
    sent.askIntro("n", "Pick One", 1, { name: "Priya Raman" });
    fault(4, "once it went out, the row says so and nothing is asked", sent.plan(1, 1)!.ask === null && sent.plan(1, 1)!.sent[0]?.who === "Priya Raman", rowSays(sent.plan(1, 1)));
    const no = w.copy();
    no.log.opened![0].no = iso(at(1));
    fault(4, "\"Not yet\" puts it back among the notes to send", no.plan(1, 1)!.state === "start" && no.plan(1, 1)!.picks[0].co.name === "Pick One");
    P.noteOpened(no.log, priya, at(2));
    fault(4, "opened again, it is asked about again, once a company", no.log.opened!.length === 1 && no.plan(2, 1)!.ask?.kind === "sent");
    const f = walk();
    f.note("a", "quarry", 0);
    P.noteOpened(f.log, { companyId: "quarry", to: { name: "Omar Haddad" }, follow: "a" }, at(3));
    const q = f.plan(3, 1);
    fault(4, "a follow-up opened is asked about as one", say(q).head === "Did you send the follow-up to Omar?" && q!.ask!.note!.follow === "a", say(q));
    P.followedUp(f.by("a"), "note", at(3, 2), at(3, 2));
    fault(4, "and not once it is counted", f.plan(3, 3)!.ask?.kind !== "sent");
    // Its deal gone or closed: nothing asks about that follow-up anymore, so it goes with the deal.
    const deal = walk();
    deal.note("a", "quarry", 0);
    P.noteOpened(deal.log, { companyId: "quarry", to: { name: "Omar Haddad" }, follow: "a" }, at(1));
    P.noteOpened(deal.log, { companyId: "alder", to: { name: "June Park" } }, at(1));
    const lives = (d: number) => deal.log.opened!.map((o) => P.openedLives(deal.log, o, at(d))).join();
    const [soon, long] = [lives(2), lives(16)];
    P.closeEntry(deal.by("a"), "lost", at(2));
    fault(4, "a follow-up's note lives as long as its deal is open, and any note 14 days at most", soon === "true,true" && long === "false,false" && lives(2) === "false,true", [soon, long, lives(2)]);
    fault(4, "only who and how is kept, never the words", Object.keys(w.log.opened![0]).sort().join() === "at,channel,companyId,intro,route,to", w.log.opened);
  }

  console.log("\n6. What comes first");
  {
    const w = walk();
    w.askIntro("i", "halcyon", 0);
    w.note("b", "alder", 0, "June Park", { h: 1 });
    w.note("c", "quarry", 0, "Omar Haddad", { h: 2 });
    w.made("i", "made", 6);
    const p = w.plan(6, 1);
    fault(6, "an introduction made today leads two notes nobody asked about, and both stay in view", p!.state === "waiting" && p!.sent[0].act === "write" && say(p).head === "Dana introduced you." && p!.sent.length === 3 && p!.sent.slice(1).every((r) => r.act === "follow") && p!.picks.length === 1, [say(p), rowSays(p)]);
    check("a title is not a first name", ["Dr. Dana Whitlock", "Dana Whitlock", "Dr. Whitlock", "Dana", "Mx Dana Whitlock"].map(FW.callName).join() === "Dana,Dana,Dr. Whitlock,Dana,Dana" && !/T\.firstName|firstName\(/.test(src("lib/firstReply.ts")));
    const ana = w.plan(6, 1, { decides: { halcyon: "Ana Reyesmade" } });
    fault(6, "an introduction made: the row is the client's, by the name on file or the company's, and says They replied", rowSays(p)[0] === "Halcyon Freight / Introduced today / write / They replied" && !p!.sent[0].named && rowSays(ana)[0] === "Ana Reyesmade / Halcyon Freight · introduced today / write / They replied" && ana!.sent[0].named && ana!.sent[0].first === "Halcyon Freight" && [p, ana].every((x) => x!.sent[0].by === "Dana" && say(x).head === say(p).head), [rowSays(p)[0], rowSays(ana)[0], ana!.sent[0]]);
    check("whoever introduced them is never the one that note is to, even when they turn out to decide", rowSays(w.plan(6, 1, { decides: { halcyon: "Dana Whitlock" } }))[0] === rowSays(p)[0], rowSays(w.plan(6, 1, { decides: { halcyon: "Dana Whitlock" } })));
    const wrote = w.copy();
    P.noteOpened(wrote.log, { companyId: "halcyon", to: { name: "Ana Reyesmade", role: "CEO" }, channel: "email" }, at(6, 2));
    const o = wrote.plan(6, 3, { decides: { halcyon: "Ana Reyesmade" } });
    fault(4, "the first note after an introduction is asked about too, and its row waits for the answer", o!.ask?.kind === "sent" && say(o).head === "Did you send the note to Ana?" && o!.ask.entry === "i" && !F.restOf(o!, "i").some((r) => r.entry === "i") && o!.goal === p!.goal, [say(o), rowSays(o), o!.goal, p!.goal]);
    P.openEntry(wrote.log, { id: "x", companyId: "halcyon", channel: "email", to: { name: "Ana Reyesmade", role: "CEO" }, source: "network", via: "note", nowMs: at(6, 4) });
    fault(4, "and once it went out the row waits on Ana", wrote.plan(6, 5)!.ask?.kind !== "sent" && !wrote.log.opened!.length && rowSays(wrote.plan(6, 5)).includes("Ana Reyesmade / Halcyon Freight · sent today / - / They replied"), rowSays(wrote.plan(6, 5)));
    const m = walk({ by: "Dana Whitlock", answers: new Map([["i_i", { at: iso(at(5)), conversation: "cv1", waiting: true }]]) });
    m.askIntro("i", "halcyon", 0, { memberId: "m1" }, { conversationId: "cv1" });
    m.note("b", "alder", 0, "June Park", { h: 1 });
    const r = m.plan(5, 1);
    fault(6, "so does an answer to read", r!.state === "waiting" && r!.sent[0].act === "read" && r!.sent[0].chat === "cv1" && say(r).head === "Dana wrote back.", [say(r), rowSays(r)]);
    const q = walk();
    for (const [k, id] of ["a", "b", "c"].entries()) q.note(id, ["quarry", "alder", "halcyon"][k], 0, ["Omar Haddad", "June Park", "Marisol Vega"][k], { h: k });
    const day = q.plan(4, 3);
    fault(6, "a question hides nobody: the other two rows, their follow-ups and the next note stay", day!.ask?.entry === "a" && day!.sent.length === 2 && day!.sent.every((x) => x.act === "follow" && x.waits) && day!.picks.length === 1, [say(day), rowSays(day)]);
    for (const k of [1, 2] as const) {
      const c = q.copy();
      c.answer(4, 3, k);
      fault(6, `one question a day: after "${asks(day).split("|")[k]}" the next one waits for tomorrow`, !c.plan(4, 4)!.ask && c.plan(5, 1)!.ask?.entry === "b", [c.plan(4, 4)!.ask, c.plan(5, 1)!.ask]);
    }
    const no = walk();
    no.askIntro("i", "halcyon", 0);
    no.note("b", "alder", 0, "June Park", { h: 1 });
    no.answer(3, 1, 2);
    fault(6, "a no to an introduction counts as today's question too", !no.plan(3, 2)!.ask && no.plan(4, 1)!.ask?.entry === "b", [no.plan(3, 2)!.ask, no.plan(4, 1)!.ask]);
  }

  console.log("\n7. Undo");
  {
    const setup: Record<PlanDo, (w: ReturnType<typeof walk>) => string | undefined> = {
      replied: (w) => (w.note("a", "quarry", 0), P.followedUp(w.by("a"), "note", at(3), at(3)), undefined),
      wait: (w) => F.askKey("a", w.note("a", "quarry", 0).lastOut),
      later: (w) => (w.note("a", "quarry", 0), undefined),
      talk: (w) => (w.note("a", "quarry", 0), w.tap("a", "replied", 3), `talk:a|${w.by("a").dates.replied}`),
      notnow: (w) => (w.note("a", "quarry", 0), w.tap("a", "replied", 3), undefined),
      no: (w) => (w.note("a", "quarry", 0), undefined),
      booked: (w) => (w.note("a", "quarry", 0), w.tap("a", "replied", 3), undefined),
      notReply: (w) => (P.detectEntry(w.note("a", "quarry", 0), { outAt: iso(at(0)), outFirstAt: iso(at(0)), inAt: iso(at(3)) }, at(3), { gmail: true }), undefined),
      made: (w) => (w.askIntro("a", "quarry", 0), undefined),
      declined: (w) => (w.askIntro("a", "quarry", 0), undefined),
    };
    // A deal taken back is a deal touched now: its last change is not part of it. The same with the new Pipeline on.
    const flat = (w: ReturnType<typeof walk>) => JSON.stringify({ e: w.log.entries.map((e) => ({ ...e, markUndo: undefined, updatedAt: 0 })), i: w.log.intros, off: w.log.off ?? {} });
    for (const pipe2 of [false, true]) {
      const rows = P.PLAN_DOS.map((what) => {
        const w = walk();
        const key = setup[what](w);
        const [was, seen] = [flat(w), w.seen("a")];
        const did = P.planTap(w.log, w.by("a"), { do: what, seen, key, sig: { inAt: iso(at(3)) } }, at(4), pipe2 ? localDay(at(4)) : null);
        const now = flat(w);
        const back = P.undoMark(w.log, w.by("a"), at(4) + 5 * 60_000);
        return { what, did, moved: now !== was, back: !!back && typeof back === "object" && flat(w) === was, was, now: flat(w) };
      });
      fault(7, `every answer's Undo puts the deal, its dates, the introduction and the question back exactly${pipe2 ? ", with the new Pipeline on too" : ""}`, rows.length === 10 && rows.every((r) => r.did && r.moved && r.back), rows.filter((r) => !r.did || !r.moved || !r.back));
    }
    {
      // The new Pipeline is switched off between a tap and its Undo: what it kept is only what the tap changed, never the whole deal, so it is too late and the deal stands as the tap left it.
      const back = P.PLAN_DOS.map((what) => {
        const w = walk();
        const key = setup[what](w);
        const [was, seen] = [flat(w, true), w.seen("a")];
        P.planTap(w.log, w.by("a"), { do: what, seen, key, sig: { inAt: iso(at(3)) } }, at(4), localDay(at(4)));
        const left = flat(w, true);
        const e = P.undoMark(w.log, w.by("a"), at(4) + 5 * 60_000);
        return { what, ok: e === null && left !== was && flat(w, true) === left, now: flat(w, true) };
      });
      fault(7, "the new Pipeline switched off before the Undo: too late is the answer, and the deal is never half taken back", back.every((x) => x.ok), back.filter((x) => !x.ok));
    }
    {
      // With the new Pipeline on, what came in between the tap and its Undo stays: a note they typed, an answer the introducer gave.
      const w = walk();
      w.askIntro("a", "quarry", 0);
      const e = w.by("a");
      P.planTap(w.log, e, { do: "wait", seen: w.seen("a"), key: F.askKey("a", e.lastOut) }, at(4), localDay(at(4)));
      P.addNote(e, "Met her at a dinner", at(4, 1));
      P.markIntro(askOf(w, "a")!, "made", "introducer", at(4) + 60_000);
      const back = P.undoMark(w.log, e, at(4) + 5 * 60_000) === e;
      fault(7, "with the new Pipeline on, Undo keeps what came in since: a note, and the introducer's own answer", back && e.notes.length === 1 && askOf(w, "a")!.status === "made" && !Object.keys(w.log.off ?? {}).length, [back, e.notes, askOf(w, "a"), w.log.off]);
    }
    const w = walk();
    w.note("a", "quarry", 0);
    const laptop = w.plan(2, 1)!.ask!;
    w.answer(2, 2, 0);
    w.answer(2, 3, 0);
    w.tap("a", "booked", 2, 4);
    const was = flat(w);
    fault(7, "a card left open on a laptop can't erase the call booked on the phone", ([0, 1, 2] as const).every((k) => !w.answer(2, 5, k, laptop)) && flat(w) === was && !!w.by("a").dates.meeting, w.by("a"));
    fault(7, "too late to undo is said, and changes nothing", P.undoMark(w.log, w.by("a"), at(2, 4) + P.MARK_UNDO_MS + 1000) === null && flat(w) === was);
    const gone = walk();
    P.openEntry(gone.log, { id: "n", companyId: "quarry", channel: "email", to: { name: "Omar Haddad" }, source: "crystal", via: "note", nowMs: at(1) }).entry.markUndo = { at: iso(at(1)), prev: null };
    fault(7, "Undo on the note that made the deal takes the deal out", P.undoMark(gone.log, gone.by("n"), at(1) + 60_000) === "gone" && !gone.log.entries.length);
    // Only what that tap changed goes back. Everything that happened since stays, whoever did it.
    const since = (what: import("../lib/pipeline").PlanDo, key: string | undefined, then: (w: ReturnType<typeof walk>) => void) => {
      const w = walk();
      w.askIntro("a", "quarry", 0);
      P.planTap(w.log, w.by("a"), { do: what, seen: w.seen("a"), key }, at(4));
      then(w);
      const said = P.undoMark(w.log, w.by("a"), at(4) + 5 * 60_000);
      return { said: typeof said === "string" ? said : !!said, e: w.by("a"), i: w.log.intros[0], off: w.log.off ?? {} };
    };
    const byDana = (w: ReturnType<typeof walk>) => (P.markIntro(w.log.intros[0], "made", "introducer", at(4) + 60_000), P.introAnswered(w.by("a"), "made", at(4) + 60_000));
    const later = since("later", undefined, byDana);
    fault(7, "an introduction made after the tap stays when the tap is taken back", later.i.status === "made" && !!later.i.madeAt && later.i.markedBy === "introducer", later);
    const wait = since("wait", "reply:a|x", byDana);
    fault(7, "the same after \"Not yet\": the question may come back, the introduction stays", wait.i.status === "made" && !wait.off["reply:a|x"], wait);
    const no = since("declined", undefined, (w) => (w.log.intros[0].repliedAt = iso(at(4) + 60_000)));
    fault(7, "an answer the introducer gave meanwhile stays, and the ask waits again", no.i.status === "asked" && !!no.i.repliedAt && !no.i.declinedAt, no);
    const two = walk();
    two.note("a", "quarry", 0);
    P.planTap(two.log, two.by("a"), { do: "wait", seen: two.seen("a"), key: "reply:a|x" }, at(3));
    const first = P.undoAtOf(two.by("a").markUndo!);
    P.planTap(two.log, two.by("a"), { do: "wait", seen: two.seen("a"), key: "reply:a|x" }, at(3) + 60_000);
    fault(7, "\"Not yet\" said twice is one answer, with the first tap's Undo", P.undoAtOf(two.by("a").markUndo!) === first);
  }

  console.log("\nThe second review's points");
  {
    const day = (s: string | null | undefined) => s?.slice(0, 10);
    // a1-8, a6-3: what Dana was asked is no note to Omar.
    const w = walk();
    w.note("a", "quarry", 0);
    w.askIntro("a", "quarry", 5);
    w.made("a", "declined", 6);
    check("asking for an introduction is no note to the one written to: the row keeps the note's own day", rowSays(w.plan(6, 2))[0]?.includes("sent 6 days ago") && day(P.lastSend(w.by("a"))) === day(iso(at(0))), rowSays(w.plan(6, 2)));
    const ask = walk();
    ask.askIntro("a", "quarry", 0);
    P.followedUp(ask.by("a"), "note", at(3), at(3), "nudge");
    check("a nudge is the last word to whoever was asked, and no note to the company", day(P.lastSend(ask.by("a"), true)) === day(iso(at(3))) && P.noteOut(ask.by("a")) === null && rowSays(ask.plan(4))[0]?.includes("asked yesterday"), rowSays(ask.plan(4)));
    // a2-2: "Yes, I sent it" minutes after a reopen, or an introduction, is a note.
    const re = walk();
    re.note("a", "quarry", 0);
    P.closeEntry(re.by("a"), "lost", at(4));
    P.reopenEntry(re.by("a"), at(5));
    re.note("a", "quarry", 5, "Omar Haddad", { h: 0.1 });
    check("a note minutes after the deal was reopened counts", re.by("a").follow === 1 && P.lastSend(re.by("a")) === iso(at(5, 0.1)), re.by("a"));
    const yes = walk();
    yes.note("a", "quarry", 0);
    yes.askIntro("a", "quarry", 4);
    yes.made("a", "made", 5);
    yes.note("a", "quarry", 5, "Omar Haddad", { h: 0.1 });
    check("a note minutes after the introduction counts, and the row is no longer the introduction's", yes.by("a").follow === 1 && yes.plan(5, 1)!.sent[0].act !== "write", [yes.by("a"), rowSays(yes.plan(5, 1))]);
    yes.note("a", "quarry", 5, "Omar Haddad", { h: 0.2 });
    check("the same note said twice in half an hour is still one", yes.by("a").follow === 1, yes.by("a").follow);
    // a1-6: it went quiet long before the trial.
    const old = walk();
    old.note("a", "quarry", -40);
    P.detectEntry(old.by("a"), { inAt: undefined } as never, at(-5), { gmail: true });
    const quiet = old.by("a").stage;
    old.note("a", "quarry", 1);
    const counted = old.plan(1, 2)!.n.notes;
    old.tap("a", "replied", 2);
    check("a company that went quiet before the trial and is written to again counts, and so does its answer", quiet === "quiet" && counted === 1 && old.plan(2, 1)!.ask?.kind === "talk", [quiet, counted, old.plan(2, 1)?.state]);
    // a1-7: nothing to do before its day.
    const said = walk();
    said.note("a", "quarry", 0);
    said.note("b", "alder", 0, "June Park");
    said.tap("a", "replied", 1);
    said.answer(1, 1, 0);
    said.tap("b", "replied", 2);
    said.answer(2, 1, 0);
    P.followedUp(said.by("a"), "note", at(2, 2), at(2, 2));
    const on = (d: number) => said.plan(d, 3)!.sent.find((r) => r.entry === "a")?.act;
    check("a deal answered says See deal until its day, then Follow up", on(2) === "open" && on(7) === "follow", [on(2), on(7), said.by("a").due]);
    // a1-9: one question a day.
    const q = walk();
    q.note("a", "quarry", 0);
    P.noteOpened(q.log, { companyId: "northwind", to: { name: "Priya Raman" } }, at(3));
    const first = q.plan(4)!.ask!.kind;
    q.log.opened![0].no = iso(at(4, 1));
    check("\"Not yet\" on a note is the day's one question", first === "sent" && q.plan(4, 2)!.state !== "ask" && q.plan(5, 2)!.ask?.kind === "reply", [first, q.plan(4, 2)?.state, q.plan(5, 2)?.ask?.kind]);
    const m = walk();
    m.note("a", "quarry", 0);
    m.askIntro("b", "halcyon", 1);
    P.markIntro(askOf(m, "b")!, "made", "asker", at(5));
    P.introAnswered(m.by("b"), "made", at(5));
    m.note("b", "halcyon", 5, "Ana Reyesmade", { h: 1 });
    check("so is an introduction the member said was made", m.plan(5, 2)!.state !== "ask" && m.plan(6, 2)!.ask?.kind === "reply", [m.plan(5, 2)?.state, m.plan(6, 2)?.ask]);
    // a1-12: one place a deal.
    const twice = walk();
    twice.note("a", "quarry", 0);
    twice.tap("a", "replied", 2);
    P.noteOpened(twice.log, { companyId: "quarry", to: { name: "Omar Haddad" }, follow: "a" }, at(2, 1));
    const lead = twice.plan(2, 2)!;
    check("\"Does Omar want to talk?\" has no \"Did you send the follow-up to Omar?\" beside it", lead.ask?.kind === "talk" && !lead.also, [lead.ask, lead.also]);
    const last = (n: number) => {
      const e = walk({ days: 8 });
      e.note("a", "quarry", 0);
      e.tap("a", "replied", 1);
      e.answer(1, 1, 0);
      if (n > 1) (e.note("b", "alder", 0, "June Park"), e.tap("b", "replied", 2), e.answer(2, 1, 0));
      P.noteOpened(e.log, { companyId: "quarry", to: { name: "Omar Haddad" }, follow: "a" }, at(2, 2));
      return e.plan(6, 3)!;
    };
    const [one, two] = [last(1), last(2)];
    check("in the last days a deal is a conversation or a question, never both, and the only one stays a conversation", one.state === "ending" && one.talks.map((r) => r.entry).join() === "a" && !one.also && two.talks.map((r) => r.entry).join() === "b" && two.also?.entry === "a", [one.talks, one.also, two.talks, two.also]);
  }

  console.log("\n8. Who wrote");
  {
    const G = await import("../lib/google/compute");
    const msg = (from: string, to: string, ms: number, more: object = {}) => ({ internalDate: String(ms), labelIds: ["INBOX"], headers: { from, to, date: new Date(ms).toUTCString(), ...more } });
    const me = "Me Mymade <me@mymade.example>";
    const hosts = { bySite: new Map([["quarryanalytics.example", "quarry"]]), byName: new Map() };
    const read = (...ms: any[]) => G.gmailSource(ms, new Set(["me@mymade.example"]), hosts, new Set(["mymade.example"]), at(3)).companies.quarry;
    const first = msg(me, "Omar Haddad <omar@quarryanalytics.example>", at(0));
    const lena = read(first, msg("Lena Foxmade <lena@quarryanalytics.example>", me, at(1)));
    const omar = read(first, msg("Lena Foxmade <lena@quarryanalytics.example>", me, at(1)), msg("Omar Haddad <omar@quarryanalytics.example>", me, at(2)));
    fault(8, "Merlin keeps which of them wrote last", lena.inBy === "lena@quarryanalytics.example" && omar.inBy === "omar@quarryanalytics.example", [lena, omar]);
    const crowd = read(first, ...span(1, 9).flatMap((k) => [msg(me, `P${k} Mademate <p${k}@quarryanalytics.example>`, at(0, k)), msg(`P${k} Mademate <p${k}@quarryanalytics.example>`, me, at(1, k))]), msg("Lena Foxmade <lena@quarryanalytics.example>", me, at(2)));
    fault(8, "someone Merlin counts and doesn't keep leaves no address behind", crowd.people.length === 8 && !crowd.people.some((p) => p.key.startsWith("lena")) && crowd.inBy === "", [crowd.people.map((p) => p.key), crowd.inBy]);
    delete process.env.RN_FIRST_REPLY;
    fault(8, "with the flag off nothing new is kept", !("inBy" in read(first, msg("Lena Foxmade <lena@quarryanalytics.example>", me, at(1)))));
    process.env.RN_FIRST_REPLY = "1";
    const w = walk({ gmail: true, other: ["a"] });
    P.detectEntry(w.note("a", "quarry", 0), { outAt: iso(at(0)), outFirstAt: iso(at(0)), inAt: iso(at(1)) }, at(1), { gmail: true });
    const p = w.plan(1, 1);
    fault(8, "someone else wrote: no name is put to it, and \"That wasn't a reply\" is there", say(p).head === "Someone at Quarry Analytics wrote back today." && say(p).line === "Do they want to talk?" && say(w.plan(3, 1)).head === "Someone at Quarry Analytics wrote back on Tuesday." && asks(p) === "Yes, they do|They said not now|They said no" && p!.ask!.fix === true && !/Omar/.test(JSON.stringify([p!.ask, p!.won])), [say(p), p!.ask]);
    fault(8, "\"That wasn't a reply\": the note is waiting again, and the same email never comes back as one", ((c) => P.planTap(c.log, c.by("a"), { do: "notReply", seen: c.seen("a"), sig: { inAt: iso(at(1)) } }, at(1, 2)) && c.plan(1, 3)!.sent[0]?.waits === true && !P.detectEntry(c.by("a"), { outAt: iso(at(0)), outFirstAt: iso(at(0)), inAt: iso(at(1)) }, at(1, 4), { gmail: true }))(w.copy()));
    w.answer(1, 1, 0);
    const v = w.plan(1, 2);
    fault(8, "nor on the card after a yes", say(v).head === "You got your first reply from Quarry Analytics." && !v!.won!.named, [say(v), v!.won]);
    check("their own reply is still put down to them, with the same way out", ((c) => say(c.plan(1, 1)).head === "Does Omar want to talk?" && c.plan(1, 1)!.ask!.fix === true)(((c) => (P.detectEntry(c.note("a", "quarry", 0), { outAt: iso(at(0)), outFirstAt: iso(at(0)), inAt: iso(at(1)) }, at(1), { gmail: true }), c))(walk({ gmail: true }))));
  }

  console.log("\n10. The counts");
  {
    const w = walk();
    const seen: string[] = [];
    const look = (d: number, h: number) => ((p) => (seen.push(`${p!.n.notes}: ${say(p).bar} · ${say(p).note}`), p!))(w.plan(d, h));
    look(0, 0);
    w.note("a", "Pick One", 0, "Omar Haddad", { h: 1 });
    for (const d of [0, 1, 2]) look(d, 2);
    w.answer(2, 2, 1);
    for (const d of [2, 3, 4, 5]) look(d, 3);
    P.followedUp(w.by("a"), "note", at(5, 4), at(5, 4));
    look(5, 5);
    fault(10, "one note out is \"1 of 3 notes\" every day: a question, a not yet and a follow-up tick nothing", seen[0] === "0: 3 notes > Reply > Call · Note 1 of 3" && seen.slice(1).every((x) => x === "1: 1 of 3 notes > Reply > Call · Note 2 of 3"), seen);
    w.note("b", "Pick Two", 6, "June Park");
    w.note("c", "Pick Three", 6, "Marisol Vega", { h: 1 });
    fault(10, "the first step is ticked when three went out", say(w.plan(6, 2)).bar === "✓ 3 notes > Reply > Call", say(w.plan(6, 2)));
    fault(10, "the note's own number is how many went out, whichever company is tapped", /tab: noteTab\(now\)/.test(src("app/post/ui3/FirstReply.tsx")) && F.noteTab({ goal: 3, n: { notes: 0, replies: 0, calls: 0 } }) === "Note 1 of 3");
    for (const id of ["a", "b", "c"]) P.closeEntry(w.by(id), "lost", at(7));
    const p = w.plan(7, 1);
    fault(10, "past three it says how many more there are, and never \"Note 4 of 3\"", say(p).head === "Here are two more companies." && say(p).note === "Next note" && say(p).bar === "✓ 3 notes > Reply > Call", say(p));
    const i = walk();
    i.askIntro("i", "Pick One", 0);
    i.note("b", "Pick Two", 0, "June Park", { h: 1 });
    i.note("c", "Pick Three", 0, "Marisol Vega", { h: 2 });
    i.made("i", "declined", 2);
    fault(10, "an introduction turned down was still asked for", i.plan(2, 1)!.n.notes === 3 && say(i.plan(2, 1)).bar.startsWith("✓ 3 notes"), [i.plan(2, 1)!.n, say(i.plan(2, 1))]);
  }

  console.log("\n12, 13, 17. The last days");
  {
    const EIGHT = ["quarry", "halcyon", "alder", "x1", "x2", "x3", "x4", "x5"];
    const w = walk({ closes: EIGHT });
    w.note("a", "quarry", 3);
    w.note("b", "halcyon", 4, "Marisol Vega");
    w.note("c", "alder", 5, "June Park");
    w.note("d", "tide", 11, "Eli Novak");
    P.moveEntry(w.by("a"), "replied", at(6));
    P.moveEntry(w.by("a"), "meeting", at(9));
    P.moveEntry(w.by("b"), "replied", at(8));
    P.moveEntry(w.by("c"), "replied", at(10));
    const p = w.plan(12);
    check("3 days or fewer: their own conversations by name, and the day it ends", p!.state === "ending" && p!.ends === "Monday" && say(p).head === "You have three conversations going.", [p!.ends, say(p)]);
    fault(12, "everyone on the card has a button, those who wait for an answer first", p!.talks.map((r) => `${r.who} / ${r.when} / ${r.act}`).join("; ") === "Marisol Vega / Halcyon Freight · replied 4 days ago / reply; June Park / Alder Systems · replied 2 days ago / reply; Omar Haddad / Quarry Analytics · moved to Meeting 3 days ago / open", p!.talks);
    const under = F.underPlan({ picks: [], follow: ["a", "b", "c", "d"].map((entry) => ({ entry, kind: "replied" })), reply: { ...p!, free: { left: 0, people: [] } } } as any).follow as { entry: string }[];
    fault(12, "nobody on the card is said again in Follow up, and one next note is under it", !under.length && p!.picks.length === 1, under);
    fault(3, "in the last days whoever still waits is there too, with They replied", rowSays(p).join("; ") === "Eli Novak / Tidewater Apps · sent yesterday / - / They replied" && F.restOf(p!).length === 1 && !p!.talks.some((r) => r.entry === "d"), rowSays(p));
    const lock = (closes: string[]) => say(w.plan(12, 0, { closes })).line;
    fault(13, "one line on what locks again, with the people named under it", say(p).line === "8 companies you opened will lock again, these three included." && lock(["halcyon", "x1"]) === "2 companies you opened will lock again, Halcyon Freight included." && lock(["halcyon", "alder", "x1"]) === "3 companies you opened will lock again, two of these included." && lock(["x1", "x2"]) === "2 companies you opened will lock again." && lock(["halcyon"]) === "The company you opened will lock again." && lock([]) === "After the trial, a company costs 3 credits to open.", [say(p).line, lock(["halcyon", "x1"]), lock(["halcyon", "alder", "x1"]), lock(["x1", "x2"]), lock(["halcyon"]), lock([])]);
    P.moveEntry(w.by("a"), "won", at(11));
    const v = w.plan(12);
    fault(13, "a client won leads", say(v).head === "You won Quarry Analytics." && v!.win?.name === "Quarry Analytics" && !v!.talks.some((r) => r.entry === "a"), [say(v), v!.win]);
    // The client stays open whatever the plan, so it is not among the ones that lock (lib/table.ts knownCompanies).
    fault(13, "and the first thing to know is that the client stays open", lock(EIGHT.slice(1)) === "Your client stays open, and 7 other companies will lock again." && lock(["halcyon"]) === "Your client stays open, and 1 other company will lock again." && lock([]) === "Your client stays open, and another company will cost 3 credits.", [lock(EIGHT.slice(1)), lock(["halcyon"]), lock([])]);
    const many = walk();
    for (const [k, id] of ["quarry", "halcyon", "alder", "tide"].entries()) (many.note(id, id, 5, `P${k} Mademate`), P.moveEntry(many.by(id), "replied", at(7, k)));
    const m4 = many.plan(12, 0, { closes: EIGHT });
    fault(12, "three fit over the price, and Follow up keeps whoever is behind \"See all\"", F.TALK_ROWS === 3 && m4!.talks.length === 4 && [...F.spokenFor(m4!)].length === 3 && say(m4).line === "8 companies you opened will lock again, these three included.", [say(m4), [...F.spokenFor(m4!)]]);
    const old = walk();
    old.note("o", "quarry", -30);
    P.moveEntry(old.by("o"), "won", at(-5));
    old.note("b", "alder", 9, "June Park");
    P.moveEntry(old.by("b"), "replied", at(10));
    fault(13, "a client won before the trial is not its doing", old.plan(12)!.state === "ending" && old.plan(12)!.win === null && say(old.plan(12)).head === "You have one conversation going.", say(old.plan(12)));
    fault(17, "paid: the same people, with no card on the trial's end", span(11, 13).every((d) => ((q) => !q || (q.state !== "ending" && q.ends === null))(w.plan(d, 0, { paid: true }))) && ((c) => span(11, 13).every((d) => ((q) => !!q && q.state !== "ending" && has(q, "b"))(c.plan(d, 0, { paid: true }))))(old));
    check("a zero count is no tile", F.planTiles({ notes: 9, replies: 0, calls: 1 }).map((x) => `${x.n} ${x.label}`).join() === "9 notes sent,1 call");
    check("no conversations: the trial message stays, and the plan goes on", walk().plan(12)!.state === "start");
    check("4 days left is not the last days", w.plan(10)?.state !== "ending");
    const late = walk();
    late.note("a", "quarry", 8);
    late.tap("a", "replied", 13);
    check("a reply today is shown first, even on the last day", late.plan(13, 1)!.ask?.kind === "talk", say(late.plan(13, 1)));
  }

  console.log("\n14 to 16. Set aside, no names, the day");
  {
    const last = walk({ picks: 0, aside: true });
    fault(14, "the last company set aside keeps the card, and says why it is empty", last.plan(0)!.state === "start" && say(last.plan(0)).head === "Get your first client reply." && say(last.plan(0)).line === "No more companies fit today.", say(last.plan(0)));
    last.note("a", "quarry", 0);
    P.closeEntry(last.by("a"), "lost", at(1));
    fault(14, "the same after notes went out", ((c) => say(c.plan(2)).head === "1 note sent." && say(c.plan(2)).line === "No more companies fit today.")(last.copy({ aside: false })), say(last.plan(2)));
    fault(14, "the message names the company and the days, and nothing says swapped", /is set aside for \$\{SNOOZE_DAYS\} days\./.test(src("app/post/ui3/FirstReply.tsx")) && !/Swapped/.test(src("app/post/ui3/FirstReply.tsx")));

    const q = walk();
    q.note("a", "quarry", 0, null);
    const d2 = q.plan(2, 1);
    fault(15, "nobody named: the whole company replies", say(d2).head === "Did Quarry Analytics reply?" && say(d2).line === "Your note went out on Monday." && asks(d2) === "Yes, they did|Not yet|They said no", [say(d2), asks(d2)]);
    q.answer(2, 1, 1);
    fault(15, "and is followed up with", say(q.plan(4)).head === "Follow up with Quarry Analytics." && rowSays(q.plan(4))[0] === "Quarry Analytics / Sent 4 days ago / follow / They replied" && !q.plan(4)!.sent[0].named, [say(q.plan(4)), rowSays(q.plan(4))]);
    const l = walk();
    l.note("a", "locked", 0, null);
    const l2 = l.plan(2, 1);
    l.answer(2, 1, 1);
    fault(15, "a locked company is \"this company\"", say(l2).head === "Did this company reply?" && say(l.plan(4)).head === "Follow up with this company." && l.plan(4)!.sent[0].who === "This company", [say(l2), say(l.plan(4))]);
    const c = walk();
    c.note("a", "quarry", 0, null, { role: "Head of Sales" });
    const c2 = c.plan(2, 1);
    fault(15, "a role is said in full, and its buttons stay short", say(c2).head === "Did the Head of Sales reply?" && say(c2).line === "You wrote to the Head of Sales at Quarry Analytics on Monday." && asks(c2) === "Yes, they did|Not yet|They said no", [say(c2), asks(c2)]);
    const i = walk();
    i.askIntro("i", "quarry", 0, { role: "CFO" });
    fault(15, "so is an introducer kept by role alone", say(i.plan(3)).head === "Did the CFO introduce you?" && say(i.plan(3)).line === "You asked the CFO about Quarry Analytics on Monday." && i.plan(1)!.sent[0].who === "The CFO", [say(i.plan(3)), rowSays(i.plan(1))]);
    const s = walk();
    s.askIntro("i", "quarry", 0, {});
    fault(15, "and one with neither", say(s.plan(3)).head === "Did someone you know introduce you?" && asks(s.plan(3)) === "Yes, they did|Not yet|They said no", [say(s.plan(3)), asks(s.plan(3))]);
    check("a person called An is still a person", ((w) => (w.note("a", "quarry", 0, "An Nguyen"), say(w.plan(2, 1)).head === "Did An reply?" && asks(w.plan(2, 1)) === "Yes, An replied|Not yet|An said no"))(walk()));

    const wrong: unknown[] = [];
    for (const tz of ["UTC", "America/Los_Angeles", "Asia/Tokyo"])
      for (const start of span(0, 6))
        for (const h of [-8, 0, 8]) {
          // A note from before the trial's first minute is not the plan's.
          if (at(start, h) < at(0, -1)) continue;
          const w = walk({ tz, days: 30 });
          w.note("a", "quarry", start, "Omar Haddad", { h });
          w.log.off = { [F.askKey("a", w.by("a").lastOut)]: iso(at(start, h)) };
          const due = w.by("a").due!;
          for (const d of span(start + 1, start + 9)) {
            const [r, today] = [w.plan(d)!.sent.find((x) => x.entry === "a"), localDay(at(d), tz)];
            if ((r?.act === "follow") !== due <= today) wrong.push([tz, start, h, today, due, r?.act]);
          }
        }
    fault(16, "a follow-up shows from the deal's own due day, whatever day the note went out", !wrong.length, wrong.slice(0, 5));
    const z = walk();
    z.note("a", "quarry", 0);
    z.answer(2, 1, 1);
    z.tap("a", "later", 5);
    fault(16, "\"Not now\" on it moves that day, in the plan as on Pipeline", span(5, 13).every((d) => (z.plan(d, 1)!.sent[0].act === "follow") === (z.by("a").due! <= localDay(at(d, 1), "UTC"))) && z.by("a").due! > "2026-12-12", z.by("a").due);
    const hid = walk();
    hid.note("a", "quarry", 0);
    hid.answer(2, 1, 1);
    hid.by("a").lateOff = P.lateSig(hid.by("a"));
    check("nor once they hid that reminder on Home", span(5, 9).every((d) => hid.plan(d, 1)!.sent[0].act === null));
    // A deal's silence starts again when it is reopened or moved back by hand. The day on its row is still the day the note went out.
    const when = (w: ReturnType<typeof walk>, d: number) => w.plan(d, 1)!.sent.find((x) => x.entry === "a")?.when.replace("Quarry Analytics · ", "");
    const again = walk();
    again.note("a", "quarry", 0);
    again.note("b", "alder", 0, "June Park");
    P.closeEntry(again.by("a"), "lost", at(2));
    P.reopenEntry(again.by("a"), at(4));
    fault(16, "a deal closed and reopened says the day the note went out, never \"sent today\"", when(again, 4) === "sent 4 days ago" && when(again, 6) === "sent 6 days ago" && again.by("a").lastOut === iso(at(4)), [when(again, 4), when(again, 6)]);
    P.followedUp(again.by("a"), "note", at(7), at(7));
    fault(16, "and after the next follow-up, that one's day", when(again, 8) === "followed up yesterday", when(again, 8));
    const back = walk();
    back.note("a", "quarry", 0);
    back.note("b", "alder", 0, "June Park");
    back.tap("a", "replied", 1);
    P.moveEntry(back.by("a"), "sent", at(3));
    fault(16, "so does one moved back to Sent by hand", when(back, 3) === "sent 3 days ago", when(back, 3));
    const hand = walk();
    P.addDeal(hand.log, { id: "a", companyId: "quarry", nowMs: at(1), stage: "reach" });
    P.moveEntry(hand.by("a"), "sent", at(2));
    check("one the member only ever moved to Sent went out that day, as they say", P.lastSend(hand.by("a")) === iso(at(2)), P.lastSend(hand.by("a")));
  }

  console.log("\nWhere a note goes when Merlin has no email");
  {
    const [mine, theirs] = [F.pasteLine("Marisol", false), F.pasteLine("Omar", true)];
    SAID.add(mine), SAID.add(theirs);
    fault(11, "someone already written to: paste it where they wrote last, by name", mine === "Paste the note where you wrote to Marisol." && theirs === "Paste the note where Omar wrote to you.", [mine, theirs]);
  }

  console.log("\n19. Who to meet");
  {
    const node = (label: string, more: object = {}) => ({ label, ...more });
    const via = node("Priya Raman", { at: "works" });
    const [you, tom] = [node("You"), node("Tom Marshmade", { sub: "CEO · decides" })];
    const intro = "Hi Priya,\n\nWould you be open to introducing us? I can send a short note.";
    const point = "Would you be open to pointing me to the person who leads Sales there?";
    fault(19, "it asks for the one who decides, by name: \"your CEO\" to someone who works there, their title to anyone else", F.meetWords([you, via, tom], "Northwind Labs") === "Tom, your CEO" && F.meetWords([you, { ...via, at: "knows" }, tom], "Northwind Labs") === "Tom Marshmade, the CEO at Northwind Labs", F.meetWords([you, via, tom], "Northwind Labs"));
    fault(19, "with nobody named it asks for the right person, never for the seat that is empty", F.meetWords([you, via, node("Whoever leads Sales")], "Northwind Labs") === null && F.meetWords([you, via, { ...tom, locked: true }], "Northwind Labs") === null && F.askByName(point, null, "Northwind Labs") === "Would you be open to introducing me to the right person at Northwind Labs?");
    fault(19, "the note's own ask is the line that changes, and nothing else", F.askByName(intro, "Tom, your CEO", "Northwind Labs") === intro.replace("introducing us?", "introducing me to Tom, your CEO?") && F.askByName(point, "Tom, your CEO", "Northwind Labs") === "Would you be open to introducing me to Tom, your CEO?");
  }

  console.log("\nThree hundred made-up trials, two weeks each");
  {
    // The same numbers every run: a trial that fails is named by its seed.
    const NAMES = ["Omar Haddad", "June Park", "Marisol Vega", "Eli Novak", null];
    const bad: Record<string, unknown[]> = {};
    const no = (rule: string, detail: unknown) => (bad[rule] ??= []).push(detail);
    let looked = 0;
    const states = new Set<string>();
    for (let seed = 1; seed <= 300; seed++) {
      const r = dice(seed);
      const any = <X,>(xs: readonly X[]): X => xs[Math.floor(r() * xs.length)];
      const w = walk({ gmail: r() < 0.3, offered: r() < 0.5, paid: r() < 0.1, tz: any(["UTC", "America/New_York", "Australia/Sydney"]) });
      let [most, k] = [0, 0];
      for (let d = 0; d < 14; d++)
        for (const h of [0, 3, 6]) {
          const p = w.plan(d, h);
          looked++;
          const here = [seed, d, h, p?.state ?? null, p ? say(p) : null];
          states.add(p?.state ?? "none");
          const answered = (e: PipelineEntry) => !!e.dates.meeting || !!e.dates.proposal || !!e.dates.won;
          const wonOld = w.log.entries.some((e) => e.stage === "replied" && w.log.off?.[`talk:${e.id}|${e.dates.replied}`]);
          if (!p) {
            if (!w.log.entries.some(answered) && !wonOld) no("the plan stays until a call is booked", here);
          } else {
            if (p.n.notes < most) no("the notes sent never fall", [...here, most, p.n]);
            most = Math.max(most, p.n.notes);
            const m = /^Note (\d+) of (\d+)$/.exec(say(p).note!);
            if (m && +m[1] > +m[2]) no("\"Note 4 of 3\" is never said", here);
            if (p.state === "won" && !w.log.off?.[`talk:${p.won!.entry}|${w.by(p.won!.entry).dates.replied}`]) no("only a yes is celebrated", here);
            if (p.state === "won" && w.by(p.won!.entry).stage !== "replied") no("only an open deal is celebrated", here);
            const said = [...p.sent, ...p.talks, p.won, ...(p.ask?.kind === "sent" ? [] : [p.ask])].flatMap((x) => x?.entry ?? []);
            const asksOf = [p.ask, p.also].flatMap((x) => x?.entry ?? []);
            if (new Set(said).size !== said.length) no("nobody is on the card twice", [...here, said]);
            const out = w.log.entries.filter((e) => e.stage === "sent" || e.stage === "replied" || (e.stage === "reach" && askOf(w, e.id)?.status === "asked"));
            const missing = out.filter((e) => !said.includes(e.id) && !asksOf.includes(e.id));
            if (missing.length) no("everyone waiting is on it", [...here, missing.map((e) => [e.id, e.stage])]);
            if (p.also?.entry && p.sent.some((v) => v.waits && v.entry === p.also!.entry)) no("a follow-up asked about has no row beside its question", [...here, p.also.head, rowSays(p)]);
            if (p.picks.some((x) => w.log.entries.some((e) => `c_${e.companyId}` === x.co.id && P.isOpen(e.stage)))) no("a company with a deal is never a pick", here);
            const mute = out.filter((e) => e.stage !== "replied" && !w.log.intros.some((i) => i.entryId === e.id && i.status === "made") && !p.sent.some((v) => v.entry === e.id && v.waits) && !asksOf.includes(e.id));
            if (mute.length) no("everyone waiting has a \"They replied\"", [...here, mute.map((e) => [e.id, e.stage]), rowSays(p)]);
          }
          // One thing the member, or someone they wrote to, does now.
          const x = r();
          const fresh = PICKS.map((v) => v.co.name!).filter((n) => !w.log.entries.some((e) => e.companyId === n));
          if (p?.ask && x < 0.45) {
            const a = p.ask;
            if (a.kind === "sent") {
              if (r() < 0.5) w.note(`e${++k}`, a.co.name!, d, a.note!.to.name ?? null, { h: h + 1 });
              else w.log.opened!.find((o) => o.companyId === a.co.name)!.no = iso(at(d, h + 1));
            } else {
              const which = any([0, 1, 2] as const);
              if (!w.answer(d, h + 1, which, a)) no("an answer to the card as it is, is taken", here);
              else if (r() < 0.2 && P.undoMark(w.log, w.by(a.entry!), at(d, h + 1) + 60_000) === null) no("and can be undone", here);
              else if (a.kind !== "talk" && a.key in (w.log.off ?? {}) && w.plan(d, h + 2)?.ask?.key === a.key) no("a \"Not yet\" isn't asked again the same day", here);
            }
          } else if (fresh.length && x < 0.6) {
            const co = any(fresh);
            if (r() < 0.3) w.askIntro(`e${++k}`, co, d, any([{ name: "Dana Whitlock" }, { role: "CFO" }, {}]), { h: h + 1 });
            else if (r() < 0.3) P.noteOpened(w.log, { companyId: co, to: { name: any(NAMES) ?? undefined }, channel: "email" }, at(d, h + 1));
            else w.note(`e${++k}`, co, d, any(NAMES), { h: h + 1, channel: any(["email", "linkedin"]) });
          } else if (w.log.entries.length && x < 0.72) {
            const e = any(w.log.entries);
            const what = r();
            if (what < 0.4 && e.stage === "sent") P.followedUp(e, "note", at(d, h + 1), at(d, h + 1));
            else if (what < 0.6 && P.isOpen(e.stage)) P.closeEntry(e, any(["lost", "notnow"] as const), at(d, h + 1));
            else if (what < 0.68 && e.stage === "replied") P.moveEntry(e, "meeting", at(d, h + 1));
            else if (askOf(w, e.id)?.status === "asked") w.made(e.id, any(["made", "declined"] as const), d, h + 1);
          }
        }
    }
    for (const rule of ["the plan stays until a call is booked", "the notes sent never fall", "\"Note 4 of 3\" is never said", "only a yes is celebrated", "only an open deal is celebrated", "nobody is on the card twice", "everyone waiting is on it", "a follow-up asked about has no row beside its question", "a company with a deal is never a pick", "everyone waiting has a \"They replied\"", "an answer to the card as it is, is taken", "and can be undone", "a \"Not yet\" isn't asked again the same day"])
      check(`every day of them: ${rule}`, !bad[rule], [bad[rule]?.length, bad[rule]?.[0]]);
    check("they went through every state", ["start", "ask", "waiting", "won", "ending", "none"].every((s) => states.has(s)) && looked === 300 * 14 * 3, [...states]);
  }
}

/* ---------- the server ---------- */

async function server() {
  globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
  const T = await import("../lib/table");
  const { homeDay } = await import("../lib/dayList");
  const PA = await import("../lib/pipelineActions");
  const S = await import("../lib/firstReplyServer");
  const { companyRecords } = await import("../lib/company/records");
  const { dealLines } = await import("../lib/inbox");
  const { dealStep } = await import("../app/post/ui3/dealState");
  const { gmailSource, makeDirectory } = await import("../lib/google/compute");
  const tools = await import("../lib/mcp/tools");
  const { ledgerLine } = await import("../app/post/ledger");
  const { creditRules, kindOf } = await import("../app/post/credits/creditsModel");
  const BASE = "https://post.example.com";
  const { pubId: pub, mutate, purgeMember } = T.tableInternals;
  const day = async (k: Who) => (await homeDay(TOK[k], "UTC"))!;
  const plan = async (k: Who) => (await day(k)).reply ?? null;
  const act = (k: Who, a: Record<string, unknown>) => (String(a.type).startsWith("pipeline.") ? PA.performPipeline(TOK[k], a as never) : T.perform(TOK[k], a as never, BASE)).then((r: any) => ({ ...r, ok: !r?.refused && r?.ok !== false }), (e: Error) => ({ ok: false, message: e.message })) as Promise<any>;
  /** One answer, about the deal as its card had it. */
  const tap = (k: Who, what: PlanDo, a: { entry: string | null; seen: string; key?: string }) => act(k, { type: "pipeline.plan", id: a.entry, do: what, seen: a.seen, ...(a.key ? { key: a.key } : {}) });
  const undo = (k: Who, id: string) => act(k, { type: "pipeline.unsent", id });
  const logOf = async (k: Who) => (await T.loadState()).pipeline![ID[k]];
  const change = (f: (s: any) => void) => mutate((s: any) => (f(s), "") as never);
  const lines = async (k: Who) => (await T.loadState()).ledger.filter((l: any) => l.memberId === ID[k]);
  const credits = async (k: Who) => (await T.buildView(TOK[k]))!.me!.credits;
  const all = Object.keys(TOK) as Who[];

  console.log("\nWho sees it");
  const days = Object.fromEntries(await Promise.all(all.map(async (k) => [k, await day(k)]))) as Record<Who, HomeDay>;
  const WANT: Record<Who, string> = { NEW: "start", TRIAL: "start", SENT: "ask:sent", LONG: "waiting", CAL: "ask:reply", TALK: "ask:talk", SEEN: "ask:talk", MADE: "waiting", AWAY: "won", DAY1: "ending", WIN: "ending", PAID: "ask:talk", CALM: "-", FREE: "-" };
  const is = (d: HomeDay) => (d.reply ? `${d.reply.state}${d.reply.ask ? `:${d.reply.ask.kind}` : ""}` : "-");
  check("one state each, and none for Free or with nothing real to say", all.every((k) => is(days[k]) === WANT[k]), all.map((k) => [k, is(days[k])]));
  for (const k of all) say(days[k].reply as any);
  check("the day is whole for the emails, and the page leaves out what the plan says", days.NEW.picks.length === 3 && F.underPlan(days.NEW).picks.length === 0 && days.AWAY.follow.length > 0 && F.underPlan(days.AWAY).follow.length === 0);
  const left = all.flatMap((k) => (days[k].reply ? F.underPlan(days[k]).follow.filter((f) => f.entry && has(days[k].reply as any, f.entry)).map((f) => [k, f.key]) : []));
  fault(6, "nobody on the card is said again under it, a reply asked about included, and the emails still have them", !left.length && days.TALK.follow.some((f) => f.entry === days.TALK.reply!.ask!.entry), left);
  fault(6, "the row after an introduction is who decides there, by name", rowSays(days.MADE.reply as any)[0] === "Ana Reyesmade / Halcyon Freight · introduced today / write / They replied" && days.MADE.reply!.sent[0].by === "Dana", rowSays(days.MADE.reply as any));
  fault(6, "an introduction comes before older notes nobody asked about", days.MADE.reply!.sent[0].act === "write" && !days.MADE.reply!.ask && days.MADE.reply!.sent.length === 3, rowSays(days.MADE.reply as any));
  fault(17, "paid in the trial: the plan goes on, and never says the trial's end", !!days.PAID.reply && days.PAID.reply.ends === null && days.PAID.reply.state !== "ending");
  check("a locked company's people are never in the plan", !/Marshmade|Brandmade|Frostmade|Haydenmade|Priya|Noor|@madeup/.test(JSON.stringify(days.TRIAL)));
  check("no email address is in any day", Object.values(days).every((d) => !/@/.test(JSON.stringify(d))), Object.values(days).map((d) => /.{20}@.{20}/.exec(JSON.stringify(d))?.[0]).filter(Boolean));
  const off = (k: Who, id: string, due: string | null | undefined) => days[k].reply!.sent.filter((r) => r.entry === id).every((r) => (r.act === "follow") === (!!due && due <= days[k].day));
  const wrongDay = (await Promise.all(all.filter((k) => days[k].reply).map(async (k) => (await PA.pipelineViewFor(TOK[k]))!.entries.filter((e) => e.stage === "sent" && e.intro?.status !== "made" && !off(k, e.id, e.due)).map((e) => [k, e.id, e.due])))).flat();
  fault(16, "a row says Follow up on the day Pipeline and the morning email do, for everyone", !wrongDay.length, wrongDay);

  console.log("\nSet aside");
  {
    // One after another, to the last: a company set aside goes, the next takes its place, and the last one keeps the card.
    const first = (await plan("NEW"))!.picks[2].co;
    await act("NEW", { type: "move", id: first.id, op: "snooze" });
    const v = (await plan("NEW"))!;
    check("that company goes and the next one takes its place", v.picks.length === 3 && !v.picks.some((x) => x.co.id === first.id), v.picks.map((x) => x.co.name));
    await act("NEW", { type: "move", id: first.id, op: "undo" });
    check("Undo: it is back in its place", (await plan("NEW"))!.picks[2].co.id === first.id);
    const gone: string[] = [];
    for (let p = await plan("NEW"); p?.picks.length && gone.length < 12; p = await plan("NEW")) (gone.push(p.picks[0].co.id), await act("NEW", { type: "move", id: p.picks[0].co.id, op: "snooze" }));
    const end = await plan("NEW");
    fault(14, "the last one set aside keeps the card, and says so", gone.length >= 5 && end?.state === "start" && !end.picks.length && say(end as any).line === "No more companies fit today.", [gone.length, end && say(end as any)]);
    for (const id of gone) await act("NEW", { type: "move", id, op: "undo" });
  }

  console.log("\nA note opened");
  {
    const p0 = (await plan("NEW"))!;
    const [north, fern] = p0.picks.map((x) => x.co);
    const words = "Hi Priya, these very words are mine";
    const r = await act("NEW", { type: "pipeline.opened", companyId: north.id, to: { name: "Priya Raman", role: "Account Manager" }, channel: "intro", intro: true, route: "r1", body: words, subject: words, note: words });
    const kept = (await logOf("NEW")).opened!;
    fault(4, "kept on the server: who, how and when, never a word of it", r.ok && r.message === "" && kept.length === 1 && Object.keys(kept[0]).sort().join() === "at,channel,companyId,intro,route,to" && !JSON.stringify(await T.loadState()).includes(words), [r, kept]);
    const p1 = (await plan("NEW"))!;
    fault(4, "Home asks whether it went out, and the company is no pick meanwhile", p1.ask?.kind === "sent" && say(p1 as any).head === "Did you send the note to Priya?" && say(p1 as any).line === "You opened the note about Northwind Labs today." && !p1.picks.some((x) => x.co.id === north.id), [say(p1 as any), p1.picks]);
    const no = await act("NEW", { type: "pipeline.opened", companyId: north.id, no: true, seen: p1.ask!.seen });
    const p2 = (await plan("NEW"))!;
    fault(4, "Not yet: the question goes, and the company is a pick again", no.ok && p2.state === "start" && p2.picks.some((x) => x.co.id === north.id), [no, p2.state]);
    await act("NEW", { type: "pipeline.opened", companyId: north.id, no: false });
    fault(4, "Undo: asked again", (await plan("NEW"))!.ask?.key === p1.ask!.key);
    await act("NEW", { type: "pipeline.opened", companyId: fern.id, to: { name: "Noor Aziz" }, channel: "intro", intro: true });
    const p3 = (await plan("NEW"))!;
    check("two opened: the last one is asked about first, one question at a time", say(p3 as any).head === "Did you send the note to Noor?" && !p3.also, say(p3 as any));
    const yes = await act("NEW", { type: "pipeline.sent", companyId: fern.id, from: "network", to: { name: "Noor Aziz" }, channel: "intro", intro: true, mark: true, seen: p3.ask!.seen });
    const p4 = (await plan("NEW"))!;
    fault(4, "Yes, I sent it: the introduction waits on Noor, and the other note is asked about", yes.ok && /^Moved to Sent\./.test(yes.message) && p4.sent.some((x) => x.first === "Noor" && x.waits && x.intro?.head === "Did Noor introduce you?") && say(p4 as any).head === "Did you send the note to Priya?", [yes.message, rowSays(p4 as any), say(p4 as any)]);
    const late = await act("NEW", { type: "pipeline.sent", companyId: fern.id, from: "network", to: { name: "Noor Aziz" }, channel: "intro", intro: true, mark: true, seen: p3.ask!.seen });
    const lateNo = await act("NEW", { type: "pipeline.opened", companyId: fern.id, no: true, seen: p3.ask!.seen });
    fault(7, "the same card answered again elsewhere is refused, and says where the deal is", [late, lateNo].every((x) => !x.ok && x.message === "Fernhill Data is already at Sent, so nothing changed.") && (await logOf("NEW")).entries.filter((e: any) => e.companyId === "c_lpfernhill").length === 1, [late.message, lateNo.message]);
    // The introduction asked for: its three answers, each taken back.
    const row = p4.sent.find((x) => x.first === "Noor")!;
    for (const [what, ok] of [["made", (v: any) => v.sent[0].act === "write" && say(v).head.endsWith("Noor introduced you.")], ["declined", (v: any) => !v.sent.some((x: any) => x.first === "Noor")], ["wait", (v: any) => v.sent.some((x: any) => x.first === "Noor" && x.waits)]] as const) {
      const was = JSON.stringify(await plan("NEW"));
      const t = await tap("NEW", what, row.intro!);
      const v = (await plan("NEW"))!;
      const u = await undo("NEW", row.entry);
      fault(7, `an introduction, "${what}": saved, and Undo puts everything back`, t.ok && ok(v) && u.ok && JSON.stringify(await plan("NEW")) === was, [t.message, say(v as any), rowSays(v as any), u.message]);
    }
    // "Yes, I sent it": nothing of the note stays behind but what its Undo needs, and that names nobody.
    const mine = await logOf("NEW");
    const noor = mine.entries.find((e: any) => e.companyId === "c_lpfernhill");
    fault(4, "a note that went out is forgotten, and its Undo asks again with the name the deal has", !mine.opened!.some((o: any) => o.companyId === "c_lpfernhill") && !/Noor/.test(JSON.stringify(noor.markUndo?.opened ?? "")), [mine.opened, noor.markUndo]);
    const asksNoor = await act("NEW", { type: "pipeline.sent", companyId: north.id, from: "network", to: { name: "Priya Raman" }, channel: "intro", intro: true, mark: true });
    const priya = (await logOf("NEW")).entries.find((e: any) => e.companyId === "c_lpnorthwind");
    fault(4, "the same for Priya's", asksNoor.ok && !(await logOf("NEW")).opened!.length && !!priya.markUndo.opened && !/Priya/.test(JSON.stringify(priya.markUndo.opened)), [asksNoor.message, priya.markUndo]);
    const undone = await undo("NEW", priya.id);
    fault(4, "taken back: asked about again, by name", undone.ok && say((await plan("NEW")) as any).head === "Did you send the note to Priya?" && (await logOf("NEW")).opened![0].to.name === "Priya Raman", [undone.message, (await logOf("NEW")).opened]);
    const past = (o: any) => (o.at = new Date(Date.now() - 15 * DAY).toISOString());
    await change((s) => s.pipeline[ID.NEW].opened.forEach(past));
    check("after 14 days a note is not asked about anymore", (await plan("NEW"))!.ask?.kind !== "sent");
    // The day's own work (lib/jobs.ts) deletes it, with the switch off too: nobody has to open Home for that.
    delete process.env.RN_FIRST_REPLY;
    const swept = [(await logOf("NEW")).opened!.length, await PA.sweepOpened(), (await logOf("NEW")).opened!.length, await PA.sweepOpened()];
    process.env.RN_FIRST_REPLY = "1";
    fault(4, "and it is deleted that day, switch or no switch", swept[0] === 1 && swept[1] >= 1 && swept[2] === 0 && swept[3] === 0 && /part\("opened notes", async \(\) => \(await import\("\.\/pipelineActions"\)\)\.sweepOpened\(nowMs\)\)/.test(src("lib/jobs.ts")), swept);
    for (const [k, id, why] of [["TRIAL", north.id, "a company still locked"], ["FREE", north.id, "someone the plan isn't for"], ["NEW", "nowhere", "a company that isn't on Merlin"]] as [Who, string, string][]) {
      const n0 = (await logOf(k))?.opened?.length ?? 0;
      const x = await act(k, { type: "pipeline.opened", companyId: id, to: { name: "Priya Raman" } });
      check(`${why}: nothing is kept, and nothing is said`, x.ok && x.message === "" && ((await logOf(k))?.opened?.length ?? 0) === n0, [x, (await logOf(k))?.opened]);
    }
    // The server says who comes from Google alone: a page that leaves the mark off keeps none of them past Google (a5-5).
    await change((s) => (s.network[ID.NEW].cal.companies.c_lpfernhill.people.push({ key: "ida@fernhilldata.example", email: "ida@fernhilldata.example", name: "Ida Calmade", meetings: 1, months: 1, first: iso(Date.now() - 9 * DAY).slice(0, 10), last: iso(Date.now() - 9 * DAY).slice(0, 10), src: ["calendar"] })));
    const markOf = async (name: string) => (await act("NEW", { type: "pipeline.opened", companyId: fern.id, to: { name, role: "Advisor" }, channel: "email" }), (await logOf("NEW")).opened!.find((o: any) => o.companyId === "c_lpfernhill")!.to);
    const [ida, noorS] = [await markOf("Ida Calmade"), await markOf("Noor Salem")];
    fault(4, "someone only their Google knows is kept as Google's, whatever the page sent; someone in their own file is not", ida.google === true && ida.name === "Ida Calmade" && !noorS.google, [ida, noorS]);
    // Someone who asked to be removed is asked about by role, and nothing keeps their name (a5-4).
    const others = structuredClone((await logOf("SENT")).opened!);
    const open = () => act("NEW", { type: "pipeline.opened", companyId: north.id, to: { name: "Priya Raman", role: "Account Manager" }, channel: "intro", intro: true });
    const asked = async () => [say((await plan("NEW")) as any).head, (await logOf("NEW")).opened!.find((o: any) => o.companyId === "c_lpnorthwind")!.to] as [string, any];
    await open();
    const [h0] = await asked();
    await T.nameOffByName("Priya Raman", "Northwind Labs");
    const [h1, to1] = await asked();
    await open();
    const [h2, to2] = await asked();
    await change((s) => (s.pipeline[ID.NEW].opened.find((o: any) => o.companyId === "c_lpnorthwind").to.name = "Priya Raman"));
    const [h3] = await asked();
    fault(4, "someone who asked to be removed: the question goes by role, and their name is off the note kept", h0 === "Did you send the note to Priya?" && [h1, h2, h3].every((h) => h === "Did you send the note to the Account Manager?") && [to1, to2].every((x) => !("name" in x) && x.role === "Account Manager"), [h0, h1, h2, h3, to1, to2]);
    fault(4, "nor is their name anywhere else in the question", !/Priya/.test(JSON.stringify((await plan("NEW"))!.ask)), (await plan("NEW"))!.ask);
    fault(4, "and it is off every other member's note to them there too", others.some((o: any) => o.companyId === "c_lpnorthwind" && /^Priya /.test(o.to.name)) && !/Priya/.test(JSON.stringify((await logOf("SENT")).opened)), [others, (await logOf("SENT")).opened]);
    await change((s) => (delete s.leadersRemoved.c_lpnorthwind, (s.pipeline[ID.NEW].opened = []), (s.pipeline[ID.SENT].opened = others)));
    // One set aside is not asked about; a person from Google goes with Google; the account's purge takes all of it.
    const log = P.emptyPipeline();
    P.noteOpened(log, { companyId: "c1", to: { name: "Ann Lee", google: true }, channel: "email" }, Date.now());
    P.noteOpened(log, { companyId: "c2", to: { name: "Bea Moss" }, channel: "email" }, Date.now());
    // "Ann introduced me", minutes ago: the deal keeps the introduction as it was, for Undo.
    const { entry: d } = P.askIntro(log, { introId: "i3", entryId: "d3", companyId: "c3", introducer: { name: "Ann Lee", google: true }, source: "network", nowMs: Date.now() });
    const told = P.planTap(log, d, { do: "made", seen: P.planSeen(d, log.intros[0]) }, Date.now()) && !!d.markUndo?.intro?.includes("Ann Lee");
    P.forgetGoogle(log, { gmail: true, calendar: true, google: true, names: new Set(["bea moss"]), emails: new Set() });
    check("Google disconnected: nobody from Google is left in a note kept", log.opened!.every((o) => !o.to.name && !o.to.google), log.opened);
    check("nor in what a deal keeps for Undo, and the answer given stands", told && !/Ann Lee|Bea Moss/.test(JSON.stringify(log)) && log.intros[0].status === "made" && !P.undoTap(d, Date.now()) && P.undoMark(log, d, Date.now()) === null, [told, log]);
    // Disconnected before this release: the name was left behind, and goes on no page.
    {
      const s0 = await T.loadState(), seed0 = await T.loadSeed(), mem = { id: ID.SENT } as never;
      const was = structuredClone(s0) as any;
      was.pipeline[ID.SENT].opened = [{ at: new Date().toISOString(), companyId: "c_lpnorthwind", to: { name: "Ann Leemade", google: true }, channel: "email" }];
      const names = (net: any) => ((was.network = { ...was.network, [ID.SENT]: net }), PA.openedFor(seed0, was, mem, Date.now()).map((o: any) => o.to.name ?? null).join());
      check("a name from Google left behind by an older release is never shown once Google is gone", names(undefined) === "" && names({ google: { at: "" } }) === "Ann Leemade", [names(undefined), names({ google: { at: "" } })]);
    }
    const s = structuredClone(await T.loadState());
    purgeMember(s, await T.loadSeed(), ID.SENT, new Date().toISOString());
    check("an account closed: its notes and its answers are gone", !s.pipeline?.[ID.SENT] && JSON.stringify((await logOf("SENT")).opened).includes("Priya"));
  }

  console.log("\nThe answers");
  {
    /** The answers are given twice: on today's Pipeline, and with the new one on (RN_PIPE2), whose Undo keeps only what a tap changed. */
    let on = "";
    /** Every answer a card has, one after another: what it saves, what the card says then, and Undo. */
    const each = async (k: Who, xs: [PlanDo, (v: NonNullable<HomeDay["reply"]>, e: any) => boolean][], at = (v: NonNullable<HomeDay["reply"]>): any => v.ask) => {
      for (const [what, ok] of xs) {
        const p0 = (await plan(k))!;
        const a = at(p0);
        const t = await tap(k, what, a);
        const v = await plan(k);
        const e = (await logOf(k)).entries.find((x: any) => x.id === a.entry);
        const again = await tap(k, what, a);
        if (["wait", "talk", "later"].includes(what)) fault(7, `${on}${k}: "${what}" twice, on two screens, is the same answer once`, again.ok && again.message === t.message && JSON.stringify(await plan(k)) === JSON.stringify(v), [t.message, again.message]);
        const u = await undo(k, a.entry);
        const back = await plan(k);
        fault(7, `${on}${k}: "${what}" is saved, and Undo puts it all back`, t.ok && ok(v as any, e) && u.ok && JSON.stringify(back) === JSON.stringify(p0), [t.message, is({ reply: v } as any), v && say(v as any), e?.stage, u.message]);
        if (!["wait", "talk", "later"].includes(what)) fault(7, `${on}${k}: "${what}" twice is taken once, and says where the deal is`, !again.ok && /^[A-Z][\w ]+ is already at [A-Z][\w ]+, so nothing changed\.$/.test(again.message), again.message);
      }
    };
    for (const pipe2 of [false, true]) {
    if (pipe2) process.env.RN_PIPE2 = "1";
    on = pipe2 ? "the new Pipeline on, " : "";
    await each("CAL", [
      ["replied", (v, e) => v.state === "ask" && say(v as any).head === "Does Omar want to talk?" && e.stage === "replied"],
      ["wait", (v, e) => v.state === "waiting" && v.sent.length === 3 && e.stage === "sent"],
      ["no", (v, e) => v.state !== "won" && e.stage === "lost" && !v.sent.some((r) => r.entry === e.id) && v.n.notes === 3],
    ]);
    await each("TALK", [
      ["talk", (v, e) => v.state === "won" && say(v as any).head === "You got your first reply from Omar." && e.stage === "replied"],
      ["notnow", (v, e) => v.state === "waiting" && !v.won && e.stage === "notnow" && !v.sent.some((r) => r.entry === e.id) && v.sent.length === 2],
      ["no", (v, e) => v.state === "waiting" && !v.won && e.stage === "lost" && v.sent.length === 2],
    ]);
    fault(1, "a no keeps the plan: what is out still waits, and it never says a reply was won", (await (async () => {
      const a = (await plan("TALK"))!.ask!;
      await tap("TALK", "no", a);
      const v = (await plan("TALK"))!;
      await undo("TALK", a.entry!);
      return v.state === "waiting" && !!v.sent.length && !/reply/i.test(say(v as any).tab ?? "") === false && !v.won;
    })()));
    await each("SEEN", [["notReply", (v, e) => v.state === "start" && e.stage === "sent" && v.n.notes === 2 && v.sent.some((r) => r.first === "Omar" && r.waits)]]);
    await each("AWAY", [["booked", (v, e) => v === null && e.stage === "meeting"]], (v) => v.won);
    await each("LONG", [["later", (v, e) => v.sent.some((r) => r.entry === e.id && r.act === null)], ["replied", (v) => v.state === "ask" && v.ask!.kind === "talk"]], (v) => v.sent.find((r) => r.act === "follow"));
    }
    {
      // The new Pipeline is on: a deal a "no" closes gets its day to check back, as any other way to close it does, and Undo takes that off too.
      for (const what of ["notnow", "no"] as const) {
        const a = (await plan("TALK"))!.ask!;
        await tap("TALK", what, a);
        const e = (await logOf("TALK")).entries.find((x: any) => x.id === a.entry);
        const back = e.backOn;
        await undo("TALK", a.entry!);
        const e2 = (await logOf("TALK")).entries.find((x: any) => x.id === a.entry);
        check(`the new Pipeline on: "${what}" says when to check back, and Undo takes that off`, /^\d{4}-\d\d-\d\d$/.test(back ?? "") && !("backOn" in e2) && e2.stage === "replied", [back, e2]);
      }
      // "Call booked already" asks for the day of the call first: both are one tap, so one Undo takes back both.
      const won = (await plan("AWAY"))!.won!;
      const at = async () => (await logOf("AWAY")).entries.find((x: any) => x.id === won.entry);
      const flat = (e: any) => JSON.stringify({ ...e, markUndo: undefined, updatedAt: "" });
      const book = (more: object) => act("AWAY", { type: "pipeline.plan", id: won.entry, do: "booked", seen: won.seen, today: localDay(), ...more });
      const was = flat(await at());
      const [p0, tomorrow] = [JSON.stringify(await plan("AWAY")), localDay(Date.now() + DAY)];
      const over = await book({ day: localDay(Date.now() - 2 * DAY) });
      const odd = await book({ day: tomorrow, time: "25:99" });
      check("the new Pipeline on: a day that is over or a time that isn't one is said, and nothing is saved", !over.ok && over.message === "Pick a day from today on." && !odd.ok && odd.message === "Pick a time, like 2:30 PM." && flat(await at()) === was, [over.message, odd.message]);
      const t = await book({ day: tomorrow, time: "14:30" });
      const e = await at();
      const card = (await PA.pipelineViewFor(TOK.AWAY))!.entries.find((x) => x.id === won.entry)!;
      fault(7, "the new Pipeline on: \"Call booked already\" with its day is one tap: the deal is at Meeting and the call is on that day", t.ok && t.message === "Call set for tomorrow at 2:30 PM." && e.stage === "meeting" && e.meet?.day === tomorrow && e.meet?.time === "14:30" && e.due === tomorrow && card.meet?.day === tomorrow && (await plan("AWAY")) === null, [t.message, e.stage, e.meet, e.due]);
      const u = await undo("AWAY", won.entry);
      fault(7, "...and one Undo takes back the call and the move, and the card is back", u.ok && flat(await at()) === was && JSON.stringify(await plan("AWAY")) === p0, [u.message, await at()]);
      const skip = await book({});
      const e1 = await at();
      check("\"Skip for now\": the call is booked, and no day is made up", skip.ok && skip.message === "Moved to Meeting." && e1.stage === "meeting" && !e1.meet, [skip.message, e1.stage, e1.meet]);
      await undo("AWAY", won.entry);
      // Home's "Did Omar reply?", answered "Not yet": Pipeline doesn't ask the same thing again until another note goes out.
      const q = (await plan("CAL"))!.ask!;
      const asked = async () => (await PA.pipelineViewFor(TOK.CAL))!.entries.find((x) => x.id === q.entry)!;
      const before = await asked();
      await tap("CAL", "wait", q);
      const after = await asked();
      await undo("CAL", q.entry!);
      fault(5, "the new Pipeline on: \"Not yet\" on Home is not asked again in Pipeline, which says to follow up", !!before.ask && !after.ask && [before.next, after.next].every((x) => /^Follow up/.test(x ?? "")) && (await asked()).ask === true, [before.next, after.next]);
      delete process.env.RN_PIPE2;
      const off = await book({ day: tomorrow, time: "14:30" });
      const e2 = await at();
      check("the new Pipeline off: a day sent with it is left alone, as ever", off.ok && off.message === "Moved to Meeting." && e2.stage === "meeting" && !e2.meet, [off.message, e2.meet]);
      await undo("AWAY", won.entry);
      on = "";
    }
    const a = (await plan("CAL"))!.ask!;
    await tap("CAL", "replied", a);
    await change((s) => (s.pipeline[ID.CAL].entries.find((e: any) => e.id === a.entry).markUndo.tap = new Date(Date.now() - P.MARK_UNDO_MS - 1000).toISOString()));
    const late = await undo("CAL", a.entry!);
    fault(7, "after ten minutes Undo is refused, and says what to do", !late.ok && late.message === "That can't be undone anymore. Move the deal by hand.", late.message);
    const stale = await tap("CAL", "no", a);
    fault(7, "an answer about a deal that moved on is refused, and the deal keeps its place", !stale.ok && stale.message === "Quarry Analytics is already at Replied, so nothing changed." && (await logOf("CAL")).entries.find((e: any) => e.id === a.entry)!.stage === "replied", stale.message);
    check("an answer that isn't one is refused", !(await act("CAL", { type: "pipeline.plan", id: a.entry, do: "sell", seen: "replied|" })).ok && !(await act("CAL", { type: "pipeline.plan", id: "nobody's", do: "no", seen: "sent|" })).ok);
    check("nobody else's deal can be answered", !(await act("LONG", { type: "pipeline.plan", id: a.entry, do: "no", seen: "replied|" })).ok);
    // The message with Undo stays on the page for minutes. What they did on the deal since, here or on the phone, is never taken back with it.
    const viewed = async (k: Who, id: string) => (await PA.pipelineViewFor(TOK[k]))!.entries.find((e) => e.id === id)!;
    const own = async () => (await logOf("CAL")).entries.find((e: any) => e.id === a.entry)! as PipelineEntry;
    const steps: [string, Record<string, unknown>, string, (e: PipelineEntry) => boolean][] = [
      ["a note", { type: "pipeline.note", text: "They ask about the start date" }, "The deal is back at Sent.", (e) => e.stage === "sent" && e.notes.length === 1],
      ["its value and the seat pitched", { type: "pipeline.value", value: 6000, pitch: "Fractional VP Sales" }, "The deal is back at Sent.", (e) => e.stage === "sent" && e.value?.amount === 6000 && !!e.pitch],
      ["a call booked", { type: "pipeline.move", stage: "meeting" }, "That deal has moved on since, so nothing changed.", (e) => e.stage === "meeting"],
      ["a follow-up", { type: "pipeline.followed" }, "That can't be undone anymore. Move the deal by hand.", (e) => e.stage === "replied" && e.follow > 0],
    ];
    for (const [what, more, says, stays] of steps) {
      await change((s) => (s.pipeline[ID.CAL].entries.find((e: any) => e.id === a.entry).stage !== "sent" && (P.moveEntry(s.pipeline[ID.CAL].entries.find((e: any) => e.id === a.entry), "sent", Date.now() - 60_000))));
      const did = await tap("CAL", "replied", { entry: a.entry, seen: "sent|" });
      const at = (await viewed("CAL", a.entry!)).undoAt;
      const phone = await act("CAL", { ...more, id: a.entry });
      const u = await act("CAL", { type: "pipeline.unsent", id: a.entry, at });
      fault(7, `an old message's Undo after ${what} on the phone: only its own tap goes back, and nothing newer is lost`, did.ok && !!at && phone.ok && u.message === says && stays(await own()), [did.message, phone.message, u.message, await own()]);
    }
    await change((s) => P.moveEntry(s.pipeline[ID.CAL].entries.find((e: any) => e.id === a.entry), "sent", Date.now() - 60_000));
    await tap("CAL", "replied", { entry: a.entry, seen: "sent|" });
    const right = await act("CAL", { type: "pipeline.unsent", id: a.entry, at: (await viewed("CAL", a.entry!)).undoAt });
    fault(7, "with nothing done since, the same Undo works", right.ok && right.message === "The deal is back at Sent.", right.message);
    check("what Undo keeps is never in the member's view, only when the tap was", !/markUndo|"post"|"prev"/.test(JSON.stringify(await PA.pipelineViewFor(TOK.CAL))));
  }

  console.log("\nWho wrote");
  const omar = (k: Who) => (k === "SEEN" ? "fre1" : "frt1");
  const wordsAt = async (k: Who) => {
    const v = (await PA.pipelineViewFor(TOK[k]))!;
    const e = v.entries.find((x) => x.id === omar(k))!;
    // Home's day is kept for a while under one switch: another time zone is another day, so each switch is read for itself.
    const d = (await homeDay(TOK[k], process.env.RN_PIPE2 === "1" ? "Atlantic/Reykjavik" : "UTC"))!;
    return {
      other: !!e.other, row: d.follow.find((f) => f.entry === e.id)?.title, button: d.follow.find((f) => f.entry === e.id)?.button, deal: dealStep(e), step: (await companyRecords(TOK[k], [e.company])).get(e.company)?.nextStep.label,
      bell: dealLines({ items: [{ id: "x", at: "", kind: "reply", line: "", href: null, deal: e.id, read: false } as any], unread: 1 }, v).items[0]?.line,
    };
  };
  const seen = await wordsAt("SEEN");
  fault(8, "someone else there wrote: the row, the button, the deal, the company's page and the bell name nobody", seen.other && seen.row === "Someone at Quarry Analytics wrote back" && [seen.button, seen.deal, seen.step].every((x) => x === "Write back") && seen.bell === "They wrote back at Quarry Analytics", seen);
  {
    // The same reply with the new Pipeline on: its own Today, its board and the deal's page read the one step (lib/dealNext.ts), so they name nobody either.
    const { factsOf, stepCard } = await import("../lib/dealNext");
    process.env.RN_PIPE2 = "1";
    const w = await wordsAt("SEEN");
    const e = (await PA.pipelineViewFor(TOK.SEEN))!.entries.find((x) => x.id === omar("SEEN"))!;
    const card = [false, true].map((own) => stepCard(factsOf(e), "Quarry Analytics", { own }));
    const t = await wordsAt("TALK");
    delete process.env.RN_PIPE2;
    const asks = "Quarry Analytics is waiting for you to write back.";
    fault(8, "the new Pipeline on, the same: nobody is named, on its own cards too", w.other && w.row === asks && [w.button, w.deal, w.step].every((x) => x === "Write back") && !/Omar/.test(JSON.stringify([w, card])), [w, card]);
    fault(8, "the new Pipeline on: Omar wrote, so the deal, the company's page and the bell name Omar, and Home asks what Pipeline's Today asks", !t.other && t.row === asks && [t.button, t.deal, t.step].every((x) => x === "Reply to Omar") && t.bell === "Omar Haddad wrote back from Quarry Analytics", t);
  }
  const talk = await wordsAt("TALK");
  fault(8, "Omar wrote, as the member said: every one of them names Omar", !talk.other && talk.row === "Omar Haddad at Quarry Analytics replied" && [talk.button, talk.deal, talk.step].every((x) => x === "Reply to Omar") && talk.bell === "Omar Haddad wrote back from Quarry Analytics", talk);
  const at = Date.now();
  const msg = (id: number, from: string, to: string, daysAgo: number) => ({ id: `m${id}`, internalDate: String(at - daysAgo * DAY), labelIds: [], headers: { from, to, date: new Date(at - daysAgo * DAY).toUTCString() } }) as any;
  const mail = () => gmailSource([msg(1, "me@example.com", "Omar Haddad <omar@quarryanalytics.example>", 3), msg(2, "Lena Foxmade <lena@quarryanalytics.example>", "me@example.com", 1)], new Set(["me@example.com"]), makeDirectory([{ id: "c_lpquarryan", website: "quarryanalytics.example", name: "Quarry Analytics" }]), new Set(["example.com"]), at).companies.c_lpquarryan;
  const on = mail();
  delete process.env.RN_FIRST_REPLY;
  const without = mail();
  process.env.RN_FIRST_REPLY = "1";
  fault(8, "Gmail keeps who wrote last, and only with the switch on", on?.inBy === "lena@quarryanalytics.example" && !("inBy" in without) && JSON.stringify({ ...on, inBy: undefined }) === JSON.stringify(without), [on, without]);

  console.log("\nThree emails free");
  {
    const t = (await plan("TRIAL"))!;
    check("nothing is free while the company is locked", t.free.left === 3 && t.free.people.length === 0);
    const [tom, ivo, uma, rae, gil] = ["p_tom", "p_ivo", "p_fern", "p_cob", "p_map"].map((x) => pub(x));
    {
      // Still locked, and the only one on file there leads another function, or has no name: once open there would be no note to see.
      const { onceOpen } = await import("../lib/paths/ways");
      const at = async (c: string) => ((s) => onceOpen(s[0], s[1], T.memberByToken(s[0], TOK.TRIAL, s[1])!, c))([await T.loadSeed(), await T.loadState()] as const);
      const names = async () => (await plan("TRIAL"))!.picks.map((x) => x.co.name);
      const as = (field: string, value: string) => change((s) => (s.values[`p_ivo.${field}`] = { value, by: "seed", at: new Date().toISOString(), status: "live" }));
      const back = (field: string) => change((s) => delete s.values[`p_ivo.${field}`]);
      const was = [await names(), await at("c_lpbrightline")];
      await as("title", "CFO");
      const other = [await names(), await at("c_lpbrightline")];
      await back("title");
      await change((s) => (s.values["p_ivo.name"] = { value: "", by: "seed", at: new Date().toISOString(), status: "removed" }));
      const gone = [await names(), await at("c_lpbrightline")];
      await back("name");
      check("a locked company with nobody the member could write to once it is open is not offered, and the next one takes its place", was[0]!.includes("Brightline Health" as never) && was[1] === "named" && [other, gone].every(([p, o]) => (p as string[]).length === 3 && !p!.includes("Brightline Health" as never) && o === null), [was, other, gone]);
      check("put right, it is back", (await names()).join() === (was[0] as string[]).join());
    }
    fault(18, "someone with no email on file is not among the three ready to send", t.picks.map((x) => x.co.name).join() === "Northwind Labs,Brightline Systems,Mapleton Health" || !t.picks.some((x) => x.co.name === "Fernhill Data"), t.picks.map((x) => x.co.name));
    const added = await act("LONG", { type: "fill", entity: "contact", id: uma, field: "email", value: "uma@fernhilldata.example" });
    check("another member adds that person's email", added.ok, added.message);
    const t0 = (await plan("TRIAL"))!;
    {
      // g1-4: with the day's companies all opened, no locked one is offered: its button could do nothing.
      const mine = structuredClone((await T.loadState()).planOpens?.[ID.TRIAL]);
      await change((s) => (((s.planOpens ??= {})[ID.TRIAL] = { ...mine, ...Object.fromEntries(Array.from({ length: 40 }, (_, k) => [`c_spent${k}`, new Date().toISOString()])) })));
      const left = (await T.buildView(TOK.TRIAL))!.me!.proOpens!.left;
      const none = await plan("TRIAL");
      check("the day's companies are all opened: the plan offers none that is still locked", left === 0 && t0.picks.some((x) => x.open) && !(none?.picks ?? []).some((x) => x.open), [left, none?.picks]);
      await change((s) => (mine ? (s.planOpens[ID.TRIAL] = mine) : delete s.planOpens[ID.TRIAL]));
      // Said in the last days: exactly the companies that are hidden once the trial is over.
      const shown = async () => new Set((await T.buildView(TOK.DAY1))!.companies.filter((c: any) => !c.hidden).map((c: any) => c.id));
      const [now, said] = [await shown(), (await plan("DAY1"))!.closes.n];
      const bill = structuredClone((await T.loadState()).billing!.members[ID.DAY1]);
      await change((s) => Object.assign(s.billing.members[ID.DAY1], { trialEndsAt: new Date(Date.now() - 60_000).toISOString() }));
      const after = await shown();
      await change((s) => (s.billing.members[ID.DAY1] = bill));
      const lost = [...now].filter((id) => !after.has(id)).length;
      check("the companies it says will lock again are the ones that do", said > 0 && said === lost, [said, lost, now.size, after.size]);
    }
    for (const p of t0.picks) await act("TRIAL", { type: "unlock", entity: "company", id: p.co.id, field: "identity", from: "crystal" });
    const t1 = (await plan("TRIAL"))!;
    check("opened: the three stay, and the ones their notes go to are the free ones, nobody else", t1.picks.map((x) => x.co.id).sort().join() === t0.picks.map((x) => x.co.id).sort().join() && t1.free.people.length === 3 && t1.free.people.every((x) => [tom, ivo, uma, rae, gil].includes(x)), [t0.picks.map((x) => x.co.name), t1.picks.map((x) => x.co.name), t1.free]);
    {
      // Brightline has a fractional in a seat there now, as a client of theirs. Its page says hello to them. The plan goes to its CEO.
      const bright = t1.picks.find((x) => x.co.name === "Brightline Health")!;
      const own = (await companyRecords(TOK.TRIAL, [bright.co.id])).get(bright.co.id)!;
      check("a fractional works there now: opened, the company stays, and its note is to who decides", bright.sub === "Write to Ivo, the CEO" && t1.free.people.includes(ivo) && bright.way?.button === "Write to Ivo" && !!bright.way.route, bright);
      check("its own page still says hello to the fractional, and carries nothing of the plan's", own.wayIn.button === "Say hello to Owen" && !!own.wayIn.catchUp && !("client" in own), own);
      check("no other pick carries a way of its own", t1.picks.every((x) => x === bright || !("way" in x)));
    }
    {
      // "Open all" on a company's page leaves the email that opens free out, and out of its price (a4-4). With nothing else locked there is no such button.
      const { planOf } = await import("../app/post/company/sections/Unlock");
      const { deriveAll } = await import("../app/post/model");
      const rows = await Promise.all(t1.picks.map(async (x) => ((i) => [planOf(i, false, t1.free.people), planOf(i)] as const)(deriveAll((await T.viewPatch(TOK.TRIAL, [x.co.id]))!.companies as never)[0])));
      const free = (t: { field: string; id: string }) => t.field === "email" && t1.free.people.includes(t.id);
      check("\"Open all\" on a company's page leaves the free email out, and out of its price", rows.length === 3 && rows.every(([a, b]) => !a.items.some(free) && b.items.filter(free).length === 1 && b.cost - a.cost === 3 && b.items.length - a.items.length === 1), rows);
      check("with nothing else locked there, there is nothing to open and no button", rows.some(([a]) => !a.items.length && !a.cost) && /if \(!plan\.items\.length\) return null;/.test(src("app/post/company/sections/Unlock.tsx")), rows.map(([a]) => a.items));
    }
    // The one a member added goes first: an admin can take that email down later.
    const [one, two, three] = [...t1.free.people].sort((a, b) => Number(b === uma) - Number(a === uma));
    const c0 = await credits("TRIAL");
    const email = (id: string, more: object = {}) => ({ type: "unlock", entity: "contact", id, field: "email", contactPrice: 3, ...more });
    for (const c of OPENED) await act("TRIAL", { type: "unlock", entity: "company", id: pub(c), field: "identity", from: "crystal" });
    await act("TRIAL", { type: "unlock", entity: "company", id: pub("c_lpmapleton"), field: "identity", from: "crystal" });
    const t2 = (await plan("TRIAL"))!;
    const other = [tom, ivo, uma, rae, gil].find((x) => !t2.free.people.includes(x))!;
    const no = await act("TRIAL", email(other, { free: true }));
    check("someone the plan doesn't show is never free, whatever the page says: refused, nothing spent", !no.ok && no.message === FW.FREE_EMAIL_GONE && (await credits("TRIAL")) === c0, no);
    // Bought with others, by a page that hasn't read the plan or an older one: the free one is left out and stays free (a4-4).
    const mail = (id: string) => ({ entity: "contact", id, field: "email" });
    const alone = await act("TRIAL", { type: "unlockMany", contactPrice: 3, items: [mail(one), mail(two)] });
    check("free emails asked for in one go are never charged: nothing is spent, and they are still free", alone.ok && alone.message === "2 emails were left out because they open free on their own, so nothing was spent." && (await credits("TRIAL")) === c0 && (await plan("TRIAL"))!.free.people.includes(one), alone.message);
    const mixed = await T.perform(TOK.TRIAL, { type: "unlockMany", contactPrice: 3, items: [mail(one), mail(other)] } as never, undefined, { dryRun: true });
    check("beside one that costs credits, only that one is paid for", mixed.spent === 3 && /1 email was left out because it opens free on its own\.$/.test(mixed.message), [mixed.spent, mixed.message]);
    const room = (await T.buildView(TOK.TRIAL))!.me!.unlocksLeft;
    const both = await Promise.all([act("TRIAL", email(one, { free: true })), act("TRIAL", email(one, { free: true }))]);
    const free = async () => (await lines("TRIAL")).filter((l: any) => l.why === "reply");
    fault(5, "two taps at once open one email, for 0 credits", both.some((r) => r.ok) && (await free()).length === 1 && (await free())[0].delta === 0 && (await credits("TRIAL")) === c0, [both.map((r) => r.message), await free()]);
    check("and it uses none of the day's unlocks", room! > 0 && (await T.buildView(TOK.TRIAL))!.me!.unlocksLeft === room, room);
    const history = async (k: Who) => (await T.buildView(TOK[k]))!.ledger.filter((h: any) => h.reason === FW.FREE_EMAIL_LINE);
    const [line] = await history("TRIAL");
    check("the ledger and the member's history call it free", line?.delta === 0);
    check("Credits and usage has it under the facts unlocked, and says whose email it is, and where", kindOf(line) === "facts" && ledgerLine(line, 25).text === `Unlocked ${line.who}'s email at ${line.company}, free in your trial` && /^\S+ \S+made$/.test(line.who!) && !!line.company, [kindOf(line), ledgerLine(line, 25).text]);
    check("it counts as an email opened: Getting started's step is done", (await T.buildView(TOK.TRIAL))!.me!.contactsUnlocked === 1);
    check("it earns nobody a credit", !(await T.loadState()).ledger.some((l: any) => l.delta > 0 && l.ref === (l.ref.match(/^p_\w+\.email$/) ? l.ref : "") && l.reason !== "fill" && l.memberId !== ID.LONG));
    const phone = await act("TRIAL", { ...email(two), field: "phone" });
    check("a phone is never free", !(await lines("TRIAL")).some((l: any) => l.why === "reply" && /phone/.test(l.ref)), phone.message);
    await act("TRIAL", email(two, { free: true }));
    check("two used, one left", (await plan("TRIAL"))!.free.left === 1, (await plan("TRIAL"))!.free);
    // A free one that was wrong: they say so, an admin takes it down, a member adds the right one. It opens free for them again, and uses none of the three.
    const admin = (await T.loadSeed()).members.find((m: any) => m.id === ID.CALM)!.email;
    const down = async (k: Who, id: string) => {
      const said = await act(k, { type: "report", entity: "contact", id, field: "email" });
      process.env.RN_ADMIN_EMAILS = admin;
      const r = await act("CALM", { type: "review", entity: "contact", id, field: "email", decision: "remove" });
      delete process.env.RN_ADMIN_EMAILS;
      return { ok: said.ok && r.ok, message: `${said.message} ${r.message}` };
    };
    let news = 0;
    // The member who adds the right ones sees every company they are at.
    await act("LONG", { type: "unlock", entity: "company", id: pub("c_lpmapleton"), field: "identity", from: "crystal" });
    const right = (id: string) => act("LONG", { type: "fill", entity: "contact", id, field: "email", value: `right${++news}@madeup.example` });
    const wrong = async (k: Who, id: string, left: number, used: number) => {
      const c = await credits(k);
      const off = await down(k, id);
      const none = (await plan(k))!.free;
      const on = await right(id);
      const p1 = (await plan(k))!.free;
      const twice = await Promise.all([act(k, email(id, { free: true })), act(k, email(id, { free: true }))]);
      const p2 = (await plan(k))!.free;
      const once = await act(k, email(id, { free: true }));
      check(
        `a wrong free email replaced, ${used} of the three used: the new one opens free for them, and none of the three goes`,
        off.ok && on.ok && (await credits(k)) === c && !none.people.includes(id) && p1.people.includes(id) && p1.left === left && twice.filter((r) => r.ok).length === 1 && twice.some((r: any) => r.freeEmail?.again && r.freeEmail.left === left) && p2.left === left && !p2.people.includes(id) && !once.ok && (await credits(k)) === c,
        [off.message, on.message, none, p1, twice.map((r) => r.message), p2, once.message, c, await credits(k)],
      );
    };
    await wrong("TRIAL", two, 1, 2);
    // Paid in the trial: the free emails left are still theirs. Companies are set aside until one goes to someone Merlin has an email for.
    let payer = (await plan("PAID"))!;
    for (let k = 0; k < 4 && payer.picks.length && !payer.free.people.length; k++) (await act("PAID", { type: "move", id: payer.picks[0].co.id, op: "snooze" }), (payer = (await plan("PAID"))!));
    const p0 = await credits("PAID");
    const kept = await act("PAID", email(payer.free.people[0], { free: true }));
    fault(17, "paid: the free emails left are still theirs, for 0 credits", payer.free.left === 3 && kept.ok && (await credits("PAID")) === p0 && (await plan("PAID"))!.free.left === 2, [payer.picks.map((x) => x.co.name), payer.free, kept.message, (await plan("PAID"))!.free]);
    await wrong("PAID", payer.free.people[0], 2, 1);
    const says = async (k: Who) => creditRules((await T.buildView(TOK[k]))!.me as never)[0].s;
    check("paid: How credits work says how many are left, and until when", /You still have 2 free emails from your trial, until [A-Z][a-z]{2} \d+, at companies Merlin picks for you\.$/.test(await says("PAID")), await says("PAID"));
    check("in the trial it says the rule, and how many are left once one is used", (await says("TRIAL")).endsWith(`${FW.FREE_EMAILS_SAY} You have 1 left.`) && (await says("NEW")).endsWith(FW.FREE_EMAILS_SAY), [await says("TRIAL"), await says("NEW")]);
    check("on Free nothing is said about them", !/free email|emails open free/.test(await says("FREE")), await says("FREE"));
    // A swap brings another person in while one is left: two different people at once, one free email.
    await act("TRIAL", { type: "move", id: (await plan("TRIAL"))!.picks[0].co.id, op: "snooze" });
    const t3 = (await plan("TRIAL"))!;
    const pair = t3.free.people;
    check("a swapped-in person is offered the one left", pair.length === 2 && t3.free.left === 1, [t3.free, t3.picks.map((x) => x.co.name)]);
    const ctx = { member: (await T.memberForToken(TOK.TRIAL))!, origin: BASE };
    const viaTool = (id: string, field = "email", more: object = {}) => tools.unlock(ctx as never, { entity: "person", id, field, ...more } as never).then((r: any) => r, (e: Error) => ({ refused: e.message }));
    const [quoted] = await Promise.all(pair.map((id) => viaTool(id)));
    check("the connector's quote says it is free, and uses one of the three", quoted.would_spend === 0 && quoted.message === `This costs nothing. It uses one of the member's 3 free emails, and none is left after it. Nothing was spent.`, quoted);
    check("everything about that person, when that email is all there is: free too", (await viaTool(pair[0], "everything")).message === quoted.message);
    await act("LONG", { type: "fill", entity: "contact", id: pair[0], field: "phone", value: "+1 415 555 0100" });
    const whole = await viaTool(pair[0], "everything");
    check("with a phone on file it is the phone that is paid for, and the free email is left out and named", whole.would_spend === 3 && !/one of the member's 3 free emails/.test(whole.message) && /Left out: 1 email that opens free on its own \(field: email\)\./.test(whole.message), whole);
    const race = await Promise.all(pair.map((id) => act("TRIAL", email(id, { free: true }))));
    check("two people at once with one left: one opens, one is refused, nothing is spent", race.filter((r) => r.ok).length === 1 && race.some((r) => r.message === FW.FREE_EMAIL_GONE) && new Set((await free()).map((l: any) => l.ref)).size === 3 && (await credits("TRIAL")) === c0, race.map((r) => r.message));
    const t4 = (await plan("TRIAL"))!;
    check("three used: none is offered", t4.free.people.length === 0 && t4.free.left === 0);
    // Both were quoted free a moment ago, and one of them no longer is: the connector opens nothing for credits it did not name.
    const lost = pair.find((_, k) => !race[k].ok)!;
    const priced = await viaTool(lost, "email", { confirm: true });
    check("the connector: quoted free and free no more, so it says the price first and spends nothing", priced.confirmed === false && priced.would_spend === 3 && /^That email isn't free anymore\. This would spend 3 credits\./.test(priced.message) && (await credits("TRIAL")) === c0, priced);
    check("the first of them is the email a member added", one === uma);
    await wrong("TRIAL", uma, 0, 3);
    const many = await act("TRIAL", { type: "unlockMany", items: [{ entity: "contact", id: lost, field: "email" }], free: true });
    check("several at once are never free, whatever the page says: refused, nothing spent", !many.ok && many.message === FW.FREE_EMAIL_GONE && (await credits("TRIAL")) === c0, many.message);
    const opened = new Set([one, two, ...pair.filter((_, k) => race[k].ok)]);
    const paid = await act("TRIAL", email([three, tom, ivo, rae, gil].find((x) => !opened.has(x))!));
    check("the fourth costs 3 credits", paid.ok && (await credits("TRIAL")) === c0 - 3, [paid.message, c0, await credits("TRIAL")]);
    const proNo = await act("FREE", email(tom, { free: true }));
    check("never outside the trial", !proNo.ok && !(await lines("FREE")).some((l: any) => l.why === "reply"), proNo.message);
  }

  console.log("\nThe trial's end");
  {
    const was = days.DAY1.reply!;
    await change((s) => (s.billing.members[ID.DAY1].trialEndsAt = new Date(Date.now() - 60_000).toISOString()));
    const d = await day("DAY1");
    fault(13, "over: the plan steps back, and today's Home is theirs", was.state === "ending" && !d.reply && d.day === days.DAY1.day);
    await change((s) => (s.billing.members[ID.PAID].trialEndsAt = new Date(Date.now() - 60_000).toISOString()));
    fault(17, "paid: the plan ends with the trial's own days", !(await day("PAID")).reply);
    // As with an email they paid for, the company it is at stays open to them when the trial ends: the plan never counts it among those that lock.
    const ends = (await T.loadState()).billing!.members[ID.TRIAL].trialEndsAt;
    await change((s) => (s.billing.members[ID.TRIAL].trialEndsAt = new Date(Date.now() - 60_000).toISOString()));
    const after = (await T.buildView(TOK.TRIAL))!.ledger.filter((h: any) => h.reason === FW.FREE_EMAIL_LINE);
    check("after the trial an email opened free is still theirs, and its line in Credits and usage still says whose", after.length >= 3 && after.every((h: any) => !!h.who && ledgerLine(h, 25).text === `Unlocked ${h.who}'s email at ${h.company}, free in your trial`), after.map((h: any) => ledgerLine(h, 25).text));
    check("at a company they can't see, the line names neither", ledgerLine({ at: "", delta: 0, reason: FW.FREE_EMAIL_LINE, company: "Locked company", field: "" } as never, 25).text === "Unlocked a person's email at a locked company, free in your trial", ledgerLine({ at: "", delta: 0, reason: FW.FREE_EMAIL_LINE, company: "Locked company", field: "" } as never, 25).text);
    await change((s) => (s.billing.members[ID.TRIAL].trialEndsAt = ends));
  }

  console.log("\nThe steps recorded");
  {
    // A visit is a member's own page asking for Home. An email that reads the same day records nothing (a5-2).
    Object.assign(process.env, { RN_EVENTS: "1", DATABASE_URL: "postgres://nobody@127.0.0.1:1/none" });
    const { stepsStatus } = await import("../lib/steps/store");
    const waiting = () => ((globalThis as any).__merlinSteps.queue as any[]).filter((r) => r.name === "first_reply").map((r) => `${r.member === ID.LONG ? "LONG" : r.member} ${r.data.step}`);
    const soon = () => new Promise((r) => setTimeout(r, 60));
    const ask = async (page: boolean, m: number) => (await homeDay(TOK.LONG, "UTC", Date.now() + m * 61_000, null, page), await soon(), waiting());
    const from = Date.parse((await T.loadState()).billing!.members[ID.LONG].trialStartedAt!);
    const mail = await ask(false, 5);
    const page = await ask(true, 6);
    const again = await ask(true, 7);
    const once = ((globalThis as any).__merlinSteps.queue as any[]).filter((r) => r.name === "first_reply").every((r) => r.once === from);
    (globalThis as any).__merlinSteps.queue.length = 0;
    delete process.env.RN_EVENTS;
    delete process.env.DATABASE_URL;
    check("an email that reads Home's day records no step of theirs", stepsStatus() === null && !mail.length, mail);
    check("their own page records each step once, however often Home is asked for", page.join() === "LONG sent" && again.join() === page.join() && once, [page, again, once]);
    check("the emails' way to the day is the one that records nothing", /const day = await homeDay\(token, tz, nowMs\);/.test(src("lib/cadence/run.ts")) && /homeDay\(token, tz, Date\.now\(\), [^\n]*, true\)/.test(src("app/api/table/route.ts")));
  }

  console.log("\nThe prizes for signing up");
  {
    // Nothing lies over the one thing to do: what they won by signing up is on their shelf, and pops up once their first note is out.
    const prizes = { e: { founding: iso(Date.now() - 3 * DAY), quill: iso(Date.now() - 2 * DAY) }, r: 0 };
    process.env.RN_KEEPSAKES = "1";
    await change((s) => (s.keepsakes = { v: 0, at: iso(Date.now()), since: iso(Date.now() - 80 * DAY), m: { [ID.TRIAL]: prizes, [ID.FREE]: structuredClone(prizes) } }));
    const shelf = async (k: Who) => ((await T.buildView(TOK[k]))!.me as any).keepsakes as { fresh: { k: string }[]; items: unknown[] };
    const pops = async (k: Who) => (await shelf(k)).fresh.map((x) => x.k).join();
    delete process.env.RN_FIRST_REPLY;
    const off = await pops("TRIAL");
    process.env.RN_FIRST_REPLY = "1";
    const [wait, has, free] = [await pops("TRIAL"), (await shelf("TRIAL")).items.length, await pops("FREE")];
    check("a member with the plan and no note out: they are on the shelf and don't pop up; off, or with no plan, they do", off === "founding,quill" && wait === "" && has === 2 && free === "founding,quill", [off, wait, has, free]);
    const s = await T.loadState();
    const asked = { ...s, pipeline: { [ID.TRIAL]: { entries: [], intros: [{ askedAt: iso(Date.now()) }] } } } as any;
    check("an introduction asked for is a first note too", S.prizesWait(s, ID.TRIAL, Date.now()) && !S.prizesWait(asked, ID.TRIAL, Date.now()));
    const sent = await act("TRIAL", { type: "pipeline.sent", companyId: pub("c_lpmapleton"), from: "network", to: { name: "Rae Longmade" }, channel: "email", mark: true });
    check("the first note is out: they pop up", sent.ok && (await pops("TRIAL")) === "founding,quill", [sent.message, await pops("TRIAL")]);
    await change((x) => delete x.keepsakes);
    delete process.env.RN_KEEPSAKES;
  }

  console.log("\nWhat it costs");
  {
    const s = await T.loadState();
    const big = { billing: { members: Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`m${i}`, s.billing!.members[ID.NEW]])) }, profiles: Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`m${i}`, s.profiles[ID.NEW]])) } as any;
    const t0 = performance.now();
    const n = Array.from({ length: 1000 }, (_, i) => S.planTrial(big, `m${i}`, Date.now())).filter(Boolean).length;
    check("whom it is for, at 1,000 members, takes no time", n === 1000 && performance.now() - t0 < 50, performance.now() - t0);
    const pipe = (await PA.pipelineViewFor(TOK.LONG))!;
    // The fastest of ten short rounds: a busy machine can't make it look slow.
    const one = Math.min(...Array.from({ length: 10 }, () => {
      const t9 = performance.now();
      for (let i = 0; i < 100; i++) F.firstReply({ nowMs: Date.now(), today: "2026-12-24", tz: "UTC", trial: { from: new Date(Date.now() - 8 * DAY).toISOString(), ends: new Date(Date.now() + 6 * DAY).toISOString() }, pipe, raw: new Map(), answers: new Map(), off: {}, picks: [] });
      return (performance.now() - t9) / 100;
    }));
    console.log(`  one member's plan: ${one.toFixed(3)} ms`);
    check("one member's plan is well under 5 ms", one < 5, one);
  }

  console.log("\nThe switch off");
  {
    delete process.env.RN_FIRST_REPLY;
    check("off unless it is set to 1", !F.firstReplyOn());
    const at = Date.now() + 61_000;
    const offDays = Object.fromEntries(await Promise.all(all.map(async (k) => [k, (await homeDay(TOK[k], "UTC", at))!]))) as Record<Who, HomeDay>;
    check("no plan in anyone's day, and no free emails in the account", all.every((k) => !("reply" in offDays[k])) && !("freeEmails" in (await T.buildView(TOK.TRIAL))!.me!.plan!));
    check("the note opened before is not asked about anywhere", !/Did you send/.test(JSON.stringify(offDays)));
    {
      // On, the plan has said these people already: Home offers the next ones to connect with (docs/feedback-trace.md, first reply 13).
      const said = (k: Who, p: { name: string; first: string }) => ((v) => !!v && (JSON.stringify(v).includes(p.name) || v.picks.some((x) => x.sub?.startsWith(`${p.first} can introduce you`)) || v.sent.some((x) => x.by === p.first)))(days[k].reply);
      const both = all.filter((k) => days[k].reply).map((k) => ({ k, off: offDays[k].network?.connect ?? [], on: days[k].network?.connect ?? [] }));
      const twice = both.flatMap((x) => x.on.filter((p) => said(x.k, p)).map((p) => [x.k, p.name]));
      const gone = both.flatMap((x) => x.off.filter((p) => !x.on.some((q) => q.id === p.id)).map((p) => [x.k, p.name, said(x.k, p)]));
      check("nobody the plan names is offered again as someone to connect with, and nobody else goes", !twice.length && gone.length > 0 && gone.every((x) => x[2]), [twice, gone]);
    }
    check("a reply from someone else is not put down to the one written to, with the switch off too", offDays.SEEN.follow.some((f) => f.title === "Someone at Quarry Analytics wrote back" && f.button === "Write back"), offDays.SEEN.follow);
    const refused = await act("NEW", { type: "unlock", entity: "contact", id: pub("p_lena"), field: "email", contactPrice: 3, free: true });
    check("a page that still says free is refused, never charged", !refused.ok && refused.message === FW.FREE_EMAIL_GONE, refused.message);
    // "Mark as sent" and its Undo, from a page of an older release too (it doesn't say which tap).
    await act("LONG", { type: "pipeline.sent", companyId: pub("c_lptidewater"), from: "network", to: { name: "Eli Novak" }, channel: "email", mark: true });
    const put = (await logOf("LONG")).entries.find((e: any) => e.companyId === "c_lptidewater");
    const undone = await act("LONG", { type: "pipeline.unsent", id: put?.id });
    check("Mark as sent's own Undo is the one it was", undone.ok && undone.message === "The deal is out of your pipeline." && !(await logOf("LONG")).entries.some((e: any) => e.companyId === "c_lptidewater"), [put, undone.message]);
    const before = JSON.stringify((await T.loadState()).pipeline);
    const two = [await act("LONG", { type: "pipeline.plan", id: "frl1", do: "no", seen: "sent|" }), await act("LONG", { type: "pipeline.opened", companyId: pub("c_lpnorthwind"), to: { name: "Priya Raman" } })];
    check("its two actions are refused as any unknown one is, and nothing is saved", two.every((r) => !r.ok && r.message === "That isn't something Merlin can do yet. Reload the page and try again.") && JSON.stringify((await T.loadState()).pipeline) === before, two);
    process.env.RN_FIRST_REPLY = "1";
  }
}

/**
 * Off, everyone's day, pipeline and account are the same bytes as with the switch on and the plan taken out. Taken out with it, on
 * purpose: the mark that lets the note writer use its newer words (proof.newer), and, for whoever has a plan, the fractionals to connect with, who are never people the plan names already
 * ("Who sees it" has that check). (version: a stamp of each start.)
 */
async function sameBytes() {
  console.log("\nThe same bytes, off and on");
  const code = `
    globalThis.fetch = async () => new Response("{}", { status: 200 });
    const NOW = Number(process.env.FR_NOW); Date.now = () => NOW;
    const { homeDay } = await import(${JSON.stringify(path.join(ROOT, "lib/dayList.ts"))});
    const { pipelineViewFor } = await import(${JSON.stringify(path.join(ROOT, "lib/pipelineActions.ts"))});
    const { buildView } = await import(${JSON.stringify(path.join(ROOT, "lib/table.ts"))});
    const out = {}; for (const [k, t] of ${JSON.stringify(Object.entries(TOK))}) {
      const d = await homeDay(t, "UTC", NOW); delete d.reply; if (${JSON.stringify(Object.keys(TOK).filter((k) => k !== "CALM" && k !== "FREE"))}.includes(k)) delete d.network;
      const v = await buildView(t); delete v.me?.plan?.freeEmails; delete v.me?.proof?.newer; delete v.version;
      out[k] = [d, await pipelineViewFor(t, NOW), v];
    }
    process.stdout.write("<<" + JSON.stringify(out) + ">>", () => process.exit(0));`;
  const now = Date.now();
  const from = path.join(dir, "bytes-world");
  mkdirSync(from);
  writeFirstReplyWorld(from, now);
  const run = (who: string, more: Record<string, string>) =>
    new Promise<string>((done) => {
      const d = path.join(dir, `bytes-${who}`);
      cpSync(from, d, { recursive: true });
      execFile("npx", ["tsx", "--input-type=module", "-e", code], { cwd: ROOT, encoding: "utf8", maxBuffer: 256e6, env: { PATH: process.env.PATH!, HOME: process.env.HOME!, TZ: "UTC", NODE_ENV: "test", ...worldEnv(d), FR_NOW: String(now), ...more } as any }, (_e, out, err) => done(/<<(.*)>>/s.exec(out)?.[1] ?? err.slice(-600)));
    });
  const [offA, onA] = await Promise.all([run("off", {}), run("on", { RN_FIRST_REPLY: "1" })]);
  const at = [...offA].findIndex((c, i) => c !== onA[i]);
  check("nothing else in anyone's day, pipeline or account changes with the switch", offA.length > 20_000 && offA === onA, [offA.length, onA.length, offA.slice(Math.max(0, at - 200), at + 200), onA.slice(Math.max(0, at - 200), at + 200)]);
  // The terms name the free emails. Off, that page is to the last mark the one it was, not only in its words.
  const React = (await import("react")).default;
  (globalThis as any).React = React;
  const { renderToString } = await import("react-dom/server");
  const { TermsView } = await import("../app/terms/Terms");
  const terms = (on: string) => {
    const was = process.env.RN_FIRST_REPLY;
    process.env.RN_FIRST_REPLY = on;
    const html = renderToString(React.createElement(TermsView, { support: null, starter: null }));
    if (was === undefined) delete process.env.RN_FIRST_REPLY;
    else process.env.RN_FIRST_REPLY = was;
    return html;
  };
  const [off, on] = [terms(""), terms("1")];
  check("the terms name the free emails with the switch on, and off keep no mark of it", on.includes(` ${FW.FREE_EMAILS_SAY}`) && off === on.replace(` ${FW.FREE_EMAILS_SAY}`, "") && off.includes(", once their company is open to you. On Free, opening a company costs "), off.slice(off.indexOf("once their company is open") - 60).slice(0, 200));
}

/* ---------- the privacy policy (a5-7) ---------- */

async function policy() {
  console.log("\nThe privacy policy");
  const React = (await import("react")).default;
  (globalThis as any).React = React;
  const { renderToString } = await import("react-dom/server");
  const { LATEST_LINE, OPENED_LINE, PrivacyView } = await import("../app/privacy/Privacy");
  const html = (more: object) => renderToString(React.createElement(PrivacyView, { support: null, ...more })).replace(/<!-- -->/g, "");
  const [off, on, old, oldOn] = [html({}), html({ firstReply: true }), html({ next: false }), html({ next: false, firstReply: true })];
  const LATEST = `${LATEST_LINE}, `;
  const line = `<li>${OPENED_LINE.replace(/'/g, "&#x27;")}.</li>`;
  check("on, the policy has one line on the notes opened: what is kept, what for, never the words, and how long", on.split(line).length === 2 && on.replace(line, "").replace(LATEST, "") === off && on.split(LATEST).length === 2 && /^Notes you open from Your first reply: the company, who the note is to, how it goes out and when you opened it/.test(OPENED_LINE) && /Never what the note says\./.test(OPENED_LINE) && OPENED_LINE.endsWith(`after ${P.OPENED_KEEP_DAYS} days if you don't`), OPENED_LINE);
  check("the version from before stays as it was published, on or off", old === oldOn && !old.includes("Your first reply"));
  check("the page asks the switch, and the data flows say the same", /<PrivacyView [^\n]*firstReply=\{firstReplyOn\(\)\}/.test(src("app/privacy/page.tsx")) && /deleted when they say it went out, when the deal it follows up closes or goes, and 14 days after it was opened at the latest/.test(src("docs/data-flows.md")));
}

/* ---------- what only the code can say ---------- */

function sources() {
  console.log("\nThe code");
  const home = src("app/post/ui3/HomeLoop.tsx");
  const card = src("app/post/ui3/FirstReply.tsx");
  check("the page draws the plan as it came: no sort and no rank", !/\.sort\(|\.filter\(/.test(card) && /const plan = day\.reply \?\? held;[\s\S]*if \(plan\) return <PlanHome/.test(home));
  check("the note, its sheet and its price are the app's own: the plan writes no note", !/draftFollowUp|personNote|buildMove/.test(card));
  fault(9, "one lime button on the card that leads: Reply, else Call booked", /p\.won!\.waits \? \(\s*<button type="button" className="m-btn m-btn-primary" data-plan-reply/.test(card) && /className=\{`m-btn \$\{p\.won!\.waits \? "m-btn-secondary" : "m-btn-primary"\}`\} data-plan-booked/.test(card));
  fault(5, "the button and the To line read the same list the server checks", /useFreeEmail\(field === "email" \? id : null\)/.test(src("app/post/ui.tsx")) && /freeEmailWords\(first\)/.test(src("app/post/MoveNote.tsx")));
  fault(11, "from the plan every sheet puts the note first, and who it goes to under it", /\{plan \? null : address\}[\s\S]*mn-body[\s\S]*\{plan \? address : null\}/.test(src("app/post/MoveNote.tsx")) && /\{plan \? null : address\}[\s\S]*mn-body[\s\S]*\{plan && !paste \? address : null\}/.test(src("app/post/FollowUpSheet.tsx")));
  fault(11, "with nowhere to send it, To and Subject wait under Other ways, and the one lime button copies the note", /data-plan-paste/.test(src("app/post/FollowUpSheet.tsx")) && /const paste = !!plan\?\.paste && /.test(src("app/post/FollowUpSheet.tsx")));
}

/* ---------- the words, over everything the walks and the server said ---------- */

function words() {
  console.log("\nThe words");
  const dos = P.PLAN_DOS.flatMap((d) => [F.planSaid(d, "Omar", "Quarry Analytics"), F.planSaid(d, "this company", null), F.planSaid(d, "the CFO", "Halcyon Freight")]);
  check("every message says who answered, or which company moved", P.PLAN_DOS.every((d) => /Omar|Quarry Analytics/.test(F.planSaid(d, "Omar", "Quarry Analytics"))), P.PLAN_DOS.map((d) => F.planSaid(d, "Omar", "Quarry Analytics")));
  const said = [...SAID, ...dos];
  check("no em dash, no gendered word, no bare It or This, no line over 12 words", said.length > 60 && said.every((x) => !/—|\b(he|she|his|her|him)\b/i.test(x) && !/^(It|This)\b(?! company\b)/.test(x) && x.split(" ").length <= 12), said.filter((x) => /—|\b(he|she|his|her|him)\b/i.test(x) || /^(It|This)\b(?! company\b)/.test(x) || x.split(" ").length > 12));
  check("no line trips over a missing name: no \"null\", no \"the the\", no \"the introduce\", no \"with This\"", said.every((x) => !/null|undefined|\bthe the\b|\bthe (introduce|reply|want)\b|\b(with|to|did|does|about) (This|The)\b|  /.test(x)), said.filter((x) => /null|undefined|\bthe the\b|\bthe (introduce|reply|want)\b|\b(with|to|did|does|about) (This|The)\b|  /.test(x)));
  check("every answer is 2 to 4 words", [...LABELS].every((x) => ((n) => n >= 2 && n <= 4)(x.split(" ").length)), [...LABELS]);
  {
    // What Google shows Merlin moves the deal, and is never a step of the member's (a5-2).
    const g = walk({ gmail: true });
    const steps = () => F.reachedSteps({ entries: g.log.entries.map(g.rec), intros: [] } as any, iso(at(0, -1)), g.log.off).join();
    P.openEntry(g.log, { id: "g", companyId: "tide", channel: "email", to: { name: "Eli Novak" }, source: "gmail", via: "gmail", nowMs: at(0) });
    const none = steps();
    g.note("a", "quarry", 0);
    P.detectEntry(g.by("a"), { outAt: iso(at(0)), outFirstAt: iso(at(0)), inAt: iso(at(1)) }, at(1), { gmail: true });
    const seen = steps();
    P.detectEntry(g.by("a"), { metDay: iso(at(2)).slice(0, 10) } as never, at(3), { gmail: true });
    const met = steps();
    // Disconnected, what Google saw has no mark left: it is still no step of theirs.
    P.forgetGoogle(g.log, { gmail: true, calendar: true, google: true, names: new Set(), emails: new Set() } as never);
    const after = steps();
    P.followedUp(g.by("a"), "gmail", at(4), at(4));
    P.forgetGoogle(g.log, { gmail: true, calendar: true, google: true, names: new Set(), emails: new Set() } as never);
    check("after Disconnect and delete everything, what Google saw is still not recorded", after === "sent" && steps() === "sent", [after, steps(), g.by("a").log]);
    check("a step is the member's own tap: what only Gmail or the calendar saw is never recorded", none === "" && seen === "sent" && met === "sent" && g.by("a").stage === "meeting", [none, seen, met, g.by("a")]);
  }
  check("the steps recorded are fixed labels, in order, by the plan's own rule", ((w) => {
    const steps = () => F.reachedSteps({ entries: w.log.entries.map(w.rec), intros: [] } as any, iso(at(0, -1)), w.log.off).join();
    const got = [steps()];
    w.note("a", "quarry", 0);
    got.push(steps());
    P.followedUp(w.by("a"), "note", at(3), at(3), "you");
    w.tap("a", "replied", 4);
    got.push(steps());
    w.answer(4, 1, 0);
    got.push(steps());
    w.tap("a", "booked", 5);
    got.push(steps());
    return got.join("|") === "|sent|sent,follow|sent,follow,reply|sent,follow,reply,call" && F.PLAN_STEPS.join() === "shown,note,sent,follow,reply,call";
  })(walk()));
}

const began = Date.now();
try {
  await rules();
  await server();
  await sameBytes();
  await policy();
  sources();
  words();
  // 9 and 11 are read off the code here too; a page is what shows them.
  check("every fault has checks of its own, here or on the page", Object.keys(FAULTS).map(Number).every((n) => covered.has(n) || (ONLY_ON_PAGE as readonly number[]).includes(n)), Object.keys(FAULTS).map(Number).filter((n) => !covered.has(n)).map((n) => `${n}: ${FAULTS[n]}`));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed, ${Math.round((Date.now() - began) / 1000)} s`);
process.exit(failed ? 1 : 0);
