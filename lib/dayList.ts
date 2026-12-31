/**
 * GET /api/table?home=1[&tz=America/New_York]: the member's day, the one list Home draws (lib/dayTypes.ts has the shape and
 * the words). Everything on the page is worked out here, once, from what the rest of Merlin already reads:
 *
 *   picks     lib/movesView.ts movesFor: the same companies in the same order as Crystal Ball's top, todays_moves, the
 *             morning email and Slack. Then, on the page alone, up to DAY_PICKS in all from the companies that fit
 *             (lib/todayLadder.ts), so a day with no news is never an empty page
 *   targets   the member's pipeline at Target (lib/pipelineActions.ts), each with its best way in (lib/paths/ways.ts
 *             wayInOf, the routes the company's page and Warm Paths show)
 *   follow    the pipeline's late and due follow-ups (app/post/pipeline/model.ts, Pipeline's own test for late), the
 *             proposals and contracts out (lib/dealMoves.ts), intro asks nobody answered, case studies read (lib/caseShare)
 *   pipeline  the same entries by stage, with the money the member typed (dealMonthly) and nothing else
 *   market    Crystal Ball's own list for the last 7 days (ledBy), so "See all" opens what was counted
 *
 * A company locked for the member has no name here, only its free facts. A person from the member's own Google account is
 * named, since this goes to that member alone. Kept a minute per member and served state, so a reload or a second tab
 * works it out once; any save makes a new state, and the next read is worked out again. Server side only.
 */
import { Room } from "./room";
import { took } from "./slow";
import { movesFor, ledBy, warmFor, type MovesAnswer } from "./movesView";
import { SNOOZE_DAYS, GONE_DAYS, buildMove, moveFacts, type Move } from "./moves";
import { radarView } from "./radar";
import { companiesIn, sigAgeDays, type RadarDayCount } from "./radar/types";
import { wantDeal } from "./evbank/readers";
import { evbankFor, home3For, home4For, committedVersion, loadSeed, loadState, memberByToken, memberOwnCompanyIds, pinFreeMove, tableInternals as T, zoneOf, type Member, type Seed, type State } from "./table";
import type { CompanyRec, Me } from "./tableTypes";
import { openedFor, pipelineViewFor } from "./pipelineActions";
import { warmLayersKept } from "./paths/layers";
import { trialOver } from "./afterTrial";
import { companyInternalOf, onceOpen, wayInOf } from "./paths/ways";
import { FOLLOW_UP_BUSINESS_DAYS, LINE, backDue, dayOf, isOpen, monthlyValue, shortDay, wonActive, type PipelineEntry, type PipelineRec, type PipelineView, type Stage } from "./pipeline";
import { businessDaysSince, dealMoves } from "./dealMoves";
import { askAnswers, companyRecords } from "./company/records";
import { agoWords as ago, askLine, askOf, factOf, firstName as first, signalWords, type AskAnswer } from "./company/record";
import { dealNext, factsOf, waitsOnMember } from "./dealNext";
import { setAside } from "./pipeToday";
import { homeNetwork } from "./peers";
import { handBack } from "./radar/steps";
import { icpIsBlank } from "./idealClient";
import { localDay, realZone } from "./localDay";
import { movesIn as caseReads } from "./caseShare/store";
import { moveHead, moveLine } from "./caseShare/types";
import { soonFor } from "./soon";
import { waitOff } from "./home3";
import { homeNote } from "./homeNote";
import { personDraftsOf } from "./personDrafts";
import { isLate, nextOf } from "../app/post/pipeline/model";
import { FREE_EMAILS, LAST_DAYS, PLAN_POOL, firstReply, noteTo, reachedSteps, type PlanStep, firstReplyOn, planPicks, type ReplyPlan } from "./firstReply";
import { freeAgain, freeEmails, planTrial } from "./firstReplyServer";
import { DAY_PICKS, fillsFor, type Fill } from "./todayLadder";
import { AWAY_DAYS, TARGETS_SHOWN, addedWords, type DayAway, type DayCo, type DayDeal, type DayFollow, type DayPick, type DayPipeline, type DayTarget, type DayWay, type HomeDay } from "./dayTypes";

/** Ways in are worked out for the targets shown and a few behind them, so the next one is ready when one is written to. */
const WAYS_MAX = TARGETS_SHOWN + 3;
/** Targets whose fractionals are looked for (section 4), the latest first. */
const TIES_MAX = 30;
const KEEP_MS = 60_000;

/** The day, and the plan's steps the member's own taps show (lib/firstReply.ts reachedSteps): recorded only when their page asks. */
interface Made {
  day: HomeDay;
  reached?: { id: string; from: string; steps: PlanStep[] };
}
/** Each member's day for the commit it was worked out on, and the ones being worked out now. */
const kept = new Room<{ at: number; v: Made | null }>("Home: the day", 300, 12);
const flights = new Map<string, { at: number; v: Promise<Made | null> }>();

/** The member's day, in their browser's time zone (`zone`), else the last one it sent. Null when the token is nobody's. `page`: Home itself asks, not an email or a check of ours. `look`: an admin seeing Merlin as a member, for whom nothing is kept. */
type Page = boolean | "look";
export async function homeDay(token: string | null, zone: string | null = null, nowMs = Date.now(), since: string | null = null, page: Page = false): Promise<HomeDay | null> {
  const made = await dayFor(token, zone, nowMs, since, page);
  if (page && made?.reached) tellReached(made.reached);
  return made?.day ?? null;
}
async function dayFor(token: string | null, zone: string | null, nowMs: number, since: string | null, page: Page): Promise<Made | null> {
  if (!token) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  if (!m) return null;
  const tz = realZone(zone) ?? zoneOf(s, m.id);
  // A state set aside for one email, or a change not saved yet, has no version: its day is its own and never kept.
  const ver = committedVersion(s);
  if (ver === null) return build(token, tz, nowMs, since, page);
  const k = `${ver}|${token}|${tz}|${since ?? ""}|${page === "look" ? 2 : page ? 1 : 0}`;
  const hit = flights.get(k) ?? kept.get(k);
  if (hit && Math.abs(nowMs - hit.at) < KEEP_MS && localDay(nowMs, tz) === localDay(hit.at, tz) && dayOf(nowMs) === dayOf(hit.at)) return hit.v;
  const v = build(token, tz, nowMs, since, page);
  const f = { at: nowMs, v };
  flights.set(k, f);
  try {
    const made = await v;
    kept.set(k, { at: nowMs, v: made });
    return made;
  } finally {
    if (flights.get(k) === f) flights.delete(k);
  }
}

async function build(token: string, tz: string, nowMs: number, since: string | null, page: Page): Promise<Made | null> {
  const today = localDay(nowMs, tz);
  // Each part's time, in the slow log and scripts/bench-day.mts: which part of the day is the heavy one.
  let at = performance.now();
  const lap = (part: string) => (took(`home ${part}`, at), (at = performance.now()));
  // The pipeline first: it brings the member's deals up to date with what Merlin sees, and the picks read them.
  const pipe = await pipelineViewFor(token, nowMs);
  if (!pipe) return null;
  lap("pipeline");
  const plan = firstReplyOn() ? await planFor(token, nowMs) : null;
  const mv = await movesFor(token, { nowMs, tz, ...(plan ? { pool: PLAN_POOL } : {}) });
  if (!mv) return null;
  lap("picks");
  const week = mv.radar.ready ? await radarView(token, null, new Date(nowMs).toISOString(), "7d") : null;
  lap("week");
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  if (!m) return null;
  const log = s.pipeline?.[m.id];
  const raw = new Map((log?.entries ?? []).map((e) => [e.id, e] as const));
  const listed = week ? ledBy(week, mv) : null;
  // The new Home: the first day's note comes before a target added since, until it is sent or put away.
  const held = home4For(seed, s, m) ? s.profiles[m.id]?.firstday?.to?.co : undefined;
  const waiting = ((all) => (held ? [...all.filter((t) => t.co.id === T.pubId(held)), ...all.filter((t) => t.co.id !== T.pubId(held))] : all))(targetsOf(pipe, tz, today));
  // The one answer a company (lib/company/record.ts): the person, why, and the button. Worked out for the ones shown and a few behind.
  const seen = new Map<string, CompanyRec>();
  const recs = await companyRecords(token, [...new Set([...waiting.slice(0, WAYS_MAX).map((t) => t.co.id), ...(home3For(seed, s, m) ? mv.picks.map((x) => x.wire.id) : [])])], { tz, nowMs, pipe, seen, rows: new Map(mv.picks.map((x) => [x.wire.id, x.wire.row] as const)) });
  lap("ways in");
  const home3 = home3For(seed, s, m);
  const home4 = home4For(seed, s, m);
  const targets = waiting.map((t) => ({ ...t, way: recs.get(t.co.id)?.wayIn ?? null, why: recs.get(t.co.id)?.reason?.line ?? null, ...((home3 || home4) && waitOff(log?.off, t.entry) ? { later: true as const } : {}) }));
  const answers = askAnswers(seed, s, m.id, pipe.intros);
  // Fractionals: a target or a pick the member has no warm path into, by name.
  const open = [...waiting.slice(0, TIES_MAX).map((t) => ({ id: t.co.id, target: true })), ...mv.picks.map((x) => ({ id: x.wire.id, target: false }))];
  const warm = await warmFor(token, open.map((x) => x.id), nowMs);
  lap("warm");
  const reply = plan ? await replyOf(token, mv, { plan, pipe, raw, answers, today, tz, nowMs, seed, s, m }) : null;
  if (plan) lap("first reply");
  // The thread given back before the last part: who shows in the directory is worked out once for everyone when it changed.
  await handBack();
  const network = await homeNetwork(token, {
    cos: open.filter((x) => !warm.has(x.id)),
    // Already the way in on a target card above, or in the plan: asked there, never offered again here.
    skip: [...targets.slice(0, TARGETS_SHOWN).flatMap((t) => (t.way?.nodes ?? []).filter((n) => n.role === "via").map((n) => n.label)), ...(reply?.names ?? [])],
    tz,
    nowMs,
  });
  lap("network");
  const own = { ...waysAt(seed, s, m, nowMs), ...(home3 ? { way: (id: string) => recs.get(id)?.wayIn } : {}), ...(page ? { page: true as const } : {}) };
  const news = picksOf(mv, pipe, today, own);
  // "Other" is a function too: Crystal Ball has no news for it, and Home still has companies.
  const full = page && (mv.radar.ready || mv.me.function) ? await fullDay(token, mv, pipe, news, reply?.plan ?? null, { own, today, tz, nowMs, look: page === "look" }) : null;
  if (full) lap("fill");
  // Pipeline shows it too, until their first note is out (RN_PIPE_START).
  const start = pipe.start?.act?.key === "note";
  const note = (home4 && !plan) || start ? await noteFor(targets, seen, { token, me: mv.me, seed, s, m, nowMs }) : null;
  if (home4 || start) lap("note");
  const day: HomeDay = {
    day: today,
    ready: mv.radar.ready || !!full?.picks.length,
    picks: home4 ? openedBefore(seed, s, m, nowMs, full?.picks ?? news) : full?.picks ?? news,
    more: full?.more ?? mv.wire.more ?? 0,
    targets,
    follow: followOf(pipe, raw, today, nowMs, { off: new Set(Object.keys(log?.off ?? {})), cases: soonFor("evidence", m.email) || evbankFor(seed, s, m) ? [] : caseReads(s, m.id, nowMs), tz, answers, talk: evbankFor(seed, s, m) ? wantDeal(seed, s, m) : null }),
    pipeline: stagesOf(pipe),
    market: { week: listed ? listed.total ?? listed.rows.length : 0, listed: listed ? listed.rows.length : 0 },
    network,
    away: awayOf(pipe, mv.radar.days, since, nowMs),
    ...(pipe.entries.some((e) => !LINE.includes(e.stage)) ? { closed: true as const } : {}),
    ...(reply ? { reply: reply.plan } : {}),
    ...(note ? { note } : {}),
  };
  lap("lists");
  return { day, ...(plan ? { reached: { id: m.id, from: plan.from, steps: reachedSteps(pipe, plan.from, log?.off) } } : {}) };
}

/** The trial ended into Free: the locked companies it had open say so. */
function openedBefore(seed: Seed, s: State, m: Member, nowMs: number, picks: DayPick[]): DayPick[] {
  const had = s.planOpens?.[m.id];
  if (!had || !trialOver(s.billing?.members?.[m.id], nowMs)) return picks;
  return picks.map((p) => {
    const co = p.co.locked && !p.co.name ? companyInternalOf(seed, s, p.co.id) : null;
    return co && had[co] ? { ...p, was: true as const } : p;
  });
}

/** The first target, as Home lists them, with a note to read. */
async function noteFor(targets: readonly DayTarget[], seen: ReadonlyMap<string, CompanyRec>, x: { token: string; me: Me; seed: Seed; s: State; m: Member; nowMs: number }): Promise<HomeDay["note"] | null> {
  const kept = personDraftsOf(x.s.personDrafts, x.m.id);
  for (const t of targets.filter((t) => !t.later).slice(0, TARGETS_SHOWN)) {
    const rec = seen.get(t.co.id);
    const inner = rec && !rec.hidden ? companyInternalOf(x.seed, x.s, t.co.id) : null;
    const n = rec && inner ? await homeNote({ entry: t.entry, rec, way: t.way, me: x.me, token: x.token, nowMs: x.nowMs, kept, routes: () => wayInOf(x.seed, x.s, x.m, inner, x.nowMs).routes }).catch((e) => (console.error("home note", e), null)) : null;
    if (n) return n;
  }
  return null;
}

/** What Warm Paths counts for this member (kept by warmFor): someone of theirs at an open company, and any held at locked ones. */
export function waysAt(seed: Seed, s: State, m: Member, nowMs: number): { held: boolean; heldAt: (id: string) => "know" | "through" | null; conn: (id: string) => boolean } {
  const layers = warmLayersKept(seed, s, m, nowMs);
  return {
    held: (layers?.counts.held ?? 0) > 0,
    heldAt: (id) => {
      const co = companyInternalOf(seed, s, id);
      return !co || !layers?.heldAt.has(co) ? null : layers.heldKnow.has(co) ? "know" : "through";
    },
    conn: (id) => {
      const co = companyInternalOf(seed, s, id);
      return !!co && !!layers?.cos.get(co)?.keys.length;
    },
  };
}

/** What changed since the member's last visit, two weeks or more ago: replies, meetings and companies Crystal Ball brought. */
export function awayOf(pipe: Pick<PipelineView, "entries">, days: readonly RadarDayCount[], since: string | null, nowMs: number): DayAway | null {
  const at = Date.parse(since ?? "");
  if (!Number.isFinite(at) || nowMs - at < AWAY_DAYS * 86_400_000) return null;
  const iso = new Date(at).toISOString();
  const n = (k: "replied" | "meeting") => pipe.entries.filter((e) => (e.dates[k] ?? "") > iso).length;
  // The same count as "new in Crystal Ball" since a visit (lib/today.ts).
  const companies = companiesIn(days, (d) => d >= iso.slice(0, 10));
  return { days: Math.floor((nowMs - at) / 86_400_000), replies: n("replied"), meetings: n("meeting"), companies };
}

/* ---------- your first reply (lib/firstReply.ts) ---------- */

/** The plan's steps the member's own taps show, once a trial, restarts included (`once`): a fixed label alone. Whether it may be stored is asked when it is written. Nobody waits for it. */
const told = new Map<string, Set<PlanStep>>();
function tellReached({ id, from, steps }: NonNullable<Made["reached"]>): void {
  const key = `${from}|${id}`;
  const had = told.get(key) ?? new Set<PlanStep>();
  const fresh = steps.filter((x) => !had.has(x));
  if (!fresh.length) return;
  if (told.size > 20_000) told.clear();
  told.set(key, new Set([...had, ...fresh]));
  void import("./steps/store").then((m) => fresh.forEach((step) => m.noteStep(id, { name: "first_reply", data: { step } }, { once: Date.parse(from) })), () => undefined);
}
async function planFor(token: string, nowMs: number) {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  return m ? planTrial(s, m.id, nowMs) : null;
}
const named = (v: string) => v.toLowerCase().replace(/\s+/g, " ").trim();
/** The person the note goes to, when their email is on file and still locked for the member. */
function lockedEmailOf(rec: CompanyRec | undefined, name: string | null): string | null {
  if (!rec || rec.hidden || !name) return null;
  const all = [...rec.people, ...rec.engagements.flatMap((e) => e.people)];
  return all.find((p) => p.cells.name?.s === "value" && named(p.cells.name.v) === named(name) && p.cells.email?.s === "locked")?.id ?? null;
}
/** The one the note goes to can be reached from here: their email is the member's own or on file, or they are a member the note reaches on Merlin. */
function hasMail(rec: CompanyRec, way: DayWay | null, move: Move, first: () => { note: { email: string | null } | null; act: { kind: string } | null } | undefined): boolean {
  if (rec.hidden) return move.way.kind === "buyer" ? !!move.way.email : move.way.kind === "know" && !!move.way.person.email;
  const to = noteTo(way);
  if (to && [...rec.people, ...rec.engagements.flatMap((e) => e.people)].some((p) => p.cells.name?.s === "value" && named(p.cells.name.v) === named(to) && (p.cells.email?.s === "value" || p.cells.email?.s === "locked"))) return true;
  const step = way?.route ? first() : undefined;
  return !!step?.note?.email || step?.act?.kind === "message";
}
async function replyOf(token: string, mv: MovesAnswer, x: { plan: NonNullable<ReturnType<typeof planTrial>>; pipe: PipelineView; raw: ReadonlyMap<string, PipelineEntry>; answers: ReadonlyMap<string, AskAnswer>; today: string; tz: string; nowMs: number; seed: Seed; s: State; m: Member }): Promise<{ plan: ReplyPlan; /** Everyone it names, in full. */ names: string[] } | null> {
  const { plan: trial, seed, s, m, nowMs, today, tz } = x;
  const pool = mv.pool ?? [];
  const recs = new Map(mv.recs.map((c) => [c.id, c] as const));
  const rows = new Map(pool.map((p) => [p.wire.id, p.wire.row] as const));
  // An introduction made: the note goes to who decides there, the person the company's own page names.
  const met = x.pipe.entries.filter((e) => e.intro?.yes).map((e) => e.company);
  const ways = await companyRecords(token, [...pool.map((p) => p.wire.id), ...met], { tz, nowMs, pipe: x.pipe, rows, client: true });
  const decides = new Map(met.flatMap((id) => ((who) => (who && !/^(Who decides$|Whoever |Their )/.test(who) ? [[id, who] as const] : []))((ways.get(id)?.client ?? ways.get(id)?.wayIn)?.nodes.find((n) => n.role === "decides")?.label)));
  const opens = s.planOpens?.[m.id] ?? {};
  const picks = planPicks(
    pool.flatMap(({ wire, move }) => {
      const rec = recs.get(wire.id);
      if (!rec) return [];
      const id = companyInternalOf(seed, s, wire.id);
      const { wayIn: way = null, client } = ways.get(wire.id) ?? {};
      const to = client ?? way;
      const mail = hasMail(rec, to, move, () => (id ? wayInOf(seed, s, m, id, nowMs).routes.find((r) => r.id === to!.route)?.steps[0] : undefined));
      const once = rec.hidden && id ? onceOpen(seed, s, m, id, nowMs) : null;
      return [{ row: wire.row, rec, open: move.open, kind: move.way.kind, way, client, warm: !!wire.warm, once, mail, fresh: !!id && !!opens[id] && localDay(Date.parse(opens[id]), tz) === today, fn: mv.me.function ?? null, today }];
    }),
    mv.me.proOpens ? mv.me.proOpens.left : Infinity,
  );
  // Companies the trial opened that nothing else keeps open: they lock again with it. Said in its last days alone.
  const closing = () => {
    const known = T.knownCompanies(T.graph(seed, s), s, T.memberIndex(seed, s), m);
    return Object.keys(opens).filter((id) => T.graph(seed, s).companies.has(id) && !known.has(id)).map((id) => T.pubId(id));
  };
  const opened = openedFor(seed, s, m, nowMs);
  const p = firstReply({
    nowMs, today, tz, trial, pipe: x.pipe, raw: x.raw, answers: x.answers, off: s.pipeline?.[m.id]?.off ?? {}, picks,
    opened, decides,
    client: memberOwnCompanyIds(seed, s, m.id).size > 0,
    aside: Object.values(s.moves?.[m.id]?.snoozed ?? {}).some((until) => [SNOOZE_DAYS, GONE_DAYS].some((d) => localDay(Date.parse(until) - d * 86_400_000, tz) === today)),
    closes: Date.parse(trial.ends) - nowMs < (LAST_DAYS + 1) * 86_400_000 ? closing() : [],
  });
  if (!p) return null;
  // Whose email opens free: the ones the plan shows now, and the new one of a person whose free email was wrong. No others
  // (lib/table.ts "unlock" asks for this very list).
  const used = freeEmails(s.ledger, m.id);
  const left = Math.max(0, FREE_EMAILS - used.length);
  const shown = picks.filter((k) => p.picks.some((q) => q.co.id === k.co.id));
  const people = [...new Set([...(left ? shown.flatMap((k) => lockedEmailOf(recs.get(k.co.id), k.to) ?? []) : []), ...freeAgain(s, m.id, used).map((id) => T.pubId(id))])];
  const said = new Set([...p.sent, ...p.talks, p.ask, p.also, p.won].flatMap((v) => v?.entry ?? []));
  const names = [
    ...shown.flatMap((k) => k.to ?? []),
    ...x.pipe.entries.filter((e) => said.has(e.id)).flatMap((e) => [e.to.name, e.intro?.by, decides.get(e.company)]),
    ...opened.filter((o) => [p.ask, p.also].some((a) => a?.kind === "sent" && a.co.id === o.co.id)).map((o) => o.to.name),
  ].flatMap((v) => v ?? []);
  return { plan: { ...p, free: { left, people } }, names };
}

/* ---------- 1. the picks ---------- */

/** `all`: set-up's first companies (lib/firstPicks.ts), where Free sees the locked ones described too, and only today's free one opens. */
export function picksOf(mv: MovesAnswer, pipe: PipelineView, today: string, own: { held: boolean; heldAt?: (id: string) => "know" | "through" | null; conn: (id: string) => boolean; all?: true; /** Home itself: the facts in a member's words. */ page?: true; /** The new Home: each one's way in, and Free's next one described. */ way?: (id: string) => DayWay | undefined }): DayPick[] {
  const me: Me = mv.me;
  const recs = new Map(mv.recs.map((c) => [c.id, c] as const));
  const free = me.crystal === "one" || me.crystal === "used";
  const capped = !!me.proOpens && me.proOpens.left <= 0;
  const after = own.way && mv.after && !mv.picks.some((x) => x.wire.id === mv.after!.id) && recs.get(mv.after.id)?.hidden ? mv.after : null;
  return [...mv.picks, ...(after ? [{ wire: after, added: false }] : [])].flatMap(({ wire: w, added }): DayPick[] => {
    const rec = recs.get(w.id) ?? null;
    const deal = added ? pipe.entries.find((e) => e.company === w.id && e.source === "crystal") ?? null : null;
    if (added && !deal) return [];
    const hidden = rec ? !!rec.hidden : false;
    const name = rec ? (rec.hidden ? w.row.name ?? rec.shownName ?? null : rec.name) : (deal?.name ?? null);
    // Free's day is its one free move. Once that is opened, another company still locked is Crystal Ball's to describe.
    if (free && !added && hidden && me.freeMove !== w.id && w !== after && !own.all) return [];
    const move = rec ? buildMove(rec, w.row, w.know, me) : null;
    const can: DayPick["can"] = w === after ? "pro" : !hidden ? "add" : free && own.all && (me.crystal !== "one" || me.freeMove !== w.id) ? "open-page" : free ? "open-free" : me.crystal === "all" ? (capped ? "capped" : "open-add") : "open-page";
    return [
      {
        co: { id: w.id, name, locked: hidden },
        facts: name ? null : (rec && (own.page ? dayFacts(rec) : moveFacts(rec))) || null,
        head: factOf(name, rec, w.row, move?.open ?? null, me.function ?? null),
        fits: !icpIsBlank(me.icp ?? null),
        signal: signalWords(w.row, move?.open ?? null, today),
        warm: !!w.warm,
        ...(w.warm ? {} : hidden ? (name && own.heldAt ? ((at) => (at ? { inside: at } : {}))(own.heldAt(w.id)) : own.held ? { held: true as const } : {}) : own.conn(w.id) ? { conn: true as const } : {}),
        state: !added ? "open" : deal!.stage === "reach" && deal!.intro?.status !== "asked" ? "added" : "moved",
        ...(deal && (deal.stage === "reach" || deal.stage === "sent") && deal.intro?.status === "asked" ? { asked: true as const } : {}),
        can,
        ...(deal ? { entry: deal.id } : {}),
        ...((v) => (v && !hidden && v.kind !== "locked" ? { way: v } : {}))(own.way?.(w.id)),
      },
    ];
  });
}

/**
 * The news, then the companies that fill the day (lib/todayLadder.ts). Free: its one free move, from the news or the first of
 * these still locked, and the rest described and never named. Null when nothing is added and the news stands as it is.
 * While "Your first reply" is up it asks for three companies itself: these come under it only when it has fewer.
 */
async function fullDay(token: string, mv: MovesAnswer, pipe: PipelineView, news: DayPick[], plan: Pick<ReplyPlan, "state" | "picks" | "sent"> | null, x: { own: { held: boolean; heldAt?: (id: string) => "know" | "through" | null; conn: (id: string) => boolean }; today: string; tz: string; nowMs: number; look: boolean }): Promise<{ picks: DayPick[]; more: number } | null> {
  if (plan && !(plan.state === "start" && plan.picks.length + plan.sent.length < TARGETS_SHOWN)) return null;
  const me = mv.me;
  const free = me.crystal === "one" || me.crystal === "used";
  // Free's other moves of the day, in the news too: described here, where the page once only counted them.
  const rest = free && !plan ? mv.best.filter((id) => !news.some((p) => p.co.id === id)).flatMap((id) => mv.rows.find((r) => r.id === id) ?? []) : [];
  const told = rest.length ? picksOf({ ...mv, after: undefined, picks: rest.map((row) => ({ wire: { id: row.id, row }, added: false })) }, pipe, x.today, { ...x.own, all: true }).filter((p) => p.state === "open") : [];
  const first = plan ? [...plan.picks.map((p) => p.co.id), ...plan.sent.map((p) => p.co.id)] : [...news, ...told].map((p) => p.co.id);
  const deals = new Map(pipe.entries.filter((e) => ((at) => Number.isFinite(at) && localDay(at, x.tz) === x.today)(Date.parse(e.createdAt))).map((e) => [e.company, e] as const));
  const { fills, keep } = await fillsFor(token, { me, tz: x.tz, today: x.today, nowMs: x.nowMs, shown: first, added: new Set(deals.keys()) });
  if (keep && !x.look) await keep().catch((e) => console.error("today's companies not kept", e));
  // Free's one free move of the day: the news keeps it, else the first locked company here.
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  const had = m ? T.freeMoveOf(s, m.id, x.nowMs) : null;
  const locked = fills.filter((f) => f.rec.hidden && !deals.has(f.id));
  let gift = me.crystal === "one" && !news.some((p) => p.can === "open-free") ? (locked.find((f) => f.id === had) ?? (news.length && had ? undefined : locked[0]))?.id ?? null : null;
  if (gift && gift !== had && !x.look) await pinFreeMove(token, gift, x.nowMs).catch(() => (gift = null));
  const picks = fills.map((f) => pickOf(f, deals.get(f.id) ?? null, me, x.own, gift));
  const lead = picks.filter((p) => p.co.id === gift);
  const all = plan ? [...news, ...picks] : [...news, ...lead, ...told, ...picks.filter((p) => !lead.includes(p))].slice(0, Math.max(DAY_PICKS, news.length));
  return { picks: all, more: free ? all.filter((p) => p.state === "open" && p.can === "open-page").length : 0 };
}
/** What everyone may know of it, in a member's words: "SaaS · 501–1,000 people · Texas". The emails keep their own (moveFacts). */
function dayFacts(c: Fill["rec"]): string | null {
  const v = (k: string) => ((x) => (x && x.s === "value" ? x.v : null))(c.cells[k]);
  const size = v("employees");
  return [v("industry"), size && `${size} people`, c.region ?? c.country ?? v("hq")].filter(Boolean).join(" · ") || null;
}
function pickOf(f: Fill, deal: PipelineRec | null, me: Me, own: { held: boolean; heldAt?: (id: string) => "know" | "through" | null; conn: (id: string) => boolean }, gift: string | null): DayPick {
  const hidden = !!f.rec.hidden;
  const name = hidden ? f.rec.shownName ?? null : f.rec.name;
  const capped = !!me.proOpens && me.proOpens.left <= 0;
  return {
    co: { id: f.id, name, locked: hidden },
    facts: name && f.stand.line ? null : dayFacts(f.rec),
    head: f.stand.head,
    ...(f.stand.line ? { why: f.stand.line } : {}),
    fill: true,
    ...(f.rec.empty ? { empty: true as const } : {}),
    fits: f.stand.fits,
    signal: "",
    warm: f.warm,
    ...(f.warm ? {} : hidden ? (name && own.heldAt ? ((at) => (at ? { inside: at } : {}))(own.heldAt(f.id)) : own.held ? { held: true as const } : {}) : own.conn(f.id) ? { conn: true as const } : {}),
    state: !deal ? "open" : deal.stage === "reach" && deal.intro?.status !== "asked" ? "added" : "moved",
    ...(deal && (deal.stage === "reach" || deal.stage === "sent") && deal.intro?.status === "asked" ? { asked: true as const } : {}),
    can: !hidden ? "add" : f.id === gift ? "open-free" : me.crystal === "all" ? (capped ? "capped" : "open-add") : "open-page",
    ...(deal ? { entry: deal.id } : {}),
  };
}

/* ---------- 2. the targets ---------- */

const coOf = (r: Pick<PipelineRec, "company" | "name">): DayCo => ({ id: r.company, name: r.name, locked: r.name === null });

function targetsOf(pipe: PipelineView, tz: string, today: string): DayTarget[] {
  const at = (r: PipelineRec) => r.dates.reach ?? r.createdAt;
  return pipe.entries
    // An intro asked for is not waiting for a first note: it waits on the one asked, and Follow up says when to nudge them.
    .filter((r) => r.stage === "reach" && r.intro?.status !== "asked")
    .sort((a, b) => at(b).localeCompare(at(a)) || a.id.localeCompare(b.id))
    .map((r) => {
      const day = localDay(Date.parse(at(r)), tz);
      return { co: coOf(r), entry: r.id, day, added: addedWords(day, today), way: null };
    });
}

/* ---------- 3. what needs them ---------- */

/** Whole days from the member's own day it happened to their today. */
const agoDaysIn = (tz: string) => (iso: string, today: string) => Math.max(0, sigAgeDays(iso.length > 10 ? localDay(Date.parse(iso), tz) : iso, today) ?? 0);
const lateWords = (n: number) => `${n} ${n === 1 ? "day" : "days"} overdue`;
/** "Marisol Vega at Alder Systems", "Marisol Vega" where the company is locked, or the company alone. */
const whoAt = (r: Pick<PipelineRec, "to" | "name" | "other">) => {
  const co = r.name ?? "This company";
  return r.to.name && !r.other ? `${r.to.name}${r.name ? ` at ${r.name}` : ""}` : co;
};

type Row = DayFollow & { rank: number; at: string };
/** One list over open deals, papers out, intro asks and case studies read. One row a deal. */
export function followOf(pipe: PipelineView, raw: ReadonlyMap<string, PipelineEntry>, today: string, nowMs: number, x: { off: ReadonlySet<string>; cases: ReturnType<typeof caseReads>; tz?: string; /** The deal Home already says wants to talk (lib/evbank). */ talk?: string | null; /** Who wrote back about an intro ask (lib/company/records.ts askAnswers). */ answers?: ReadonlyMap<string, AskAnswer> }): DayFollow[] {
  const agoDays = agoDaysIn(x.tz ?? "UTC");
  const out: Row[] = [];
  const papers = new Map(dealMoves(pipe.entries, nowMs, Infinity).map((d) => [d.id, d] as const));
  const askAt = (r: PipelineRec) => ((k) => (k && (r.stage === "sent" || r.stage === "reach") ? k : null))(askOf(pipe.intros.filter((i) => i.entry === r.id), r.company, r.id, x.answers));
  const seen = new Set<string>();
  for (const r of pipe.entries) {
    // The day the member asked to be reminded has come (RN_PIPE2): a target or a client has no follow-up of its own, so the reminder is the row.
    const back = r.remind && r.remind.day <= today ? r.remind : null;
    if (back && ((r.stage === "reach" && r.intro?.status !== "asked") || r.stage === "won") && !x.off.has(`remind:${r.id}|${back.at}`))
      out.push({ entry: r.id, co: coOf(r), key: `remind:${r.id}|${back.at}`, hide: "row", kind: "due", title: whoAt(r), why: back.text ?? "You asked to be reminded", tone: "quiet", late: 0, act: "deal", button: "Open the deal", rank: 3, at: back.day });
    // A closed deal's day to check back has come (RN_PIPE2), as on Pipeline's Today.
    const again = raw.get(r.id);
    if (again && r.backOn && backDue({ entries: [...raw.values()] }, again, today) && !x.off.has(`back:${r.id}|${r.backOn}`))
      out.push({ entry: r.id, co: coOf(r), key: `back:${r.id}|${r.backOn}`, hide: "row", kind: "due", title: `Check back with ${r.name ?? "this company"}`, why: "The day you picked", tone: "quiet", late: 0, act: "deal", button: "Open the deal", rank: 3, at: r.backOn });
    if (!isOpen(r.stage) || (r.stage === "reach" && r.intro?.status !== "asked")) continue;
    const e = raw.get(r.id);
    const base = { entry: r.id, co: coOf(r), hide: "deal" as const, key: `deal:${r.id}` };
    const n = nextOf(r, today);
    const paper = papers.get(r.id);
    // Hidden here (Hide) it is still late on Pipeline, and still counts there: only this list leaves it out.
    const late = isLate(r, today) && !r.lateOff ? n.late : 0;
    // The deal's one next step, as every page says it (lib/dealNext.ts). A paper has its own rows here, so the deal's own step leaves it out.
    const facts = { ...factsOf(r, { lastOut: e?.lastOut ?? null, today }), paper: null };
    const next = dealNext(facts);
    const step = next.button ?? "Follow up";
    // "Pick a day": the member put it away until then. Something new, or the day of its call, brings it back.
    if (setAside(r, today) && next.key !== "call") continue;
    // A call ahead, or one to log, is on the deal itself: never a drafted note.
    const act = next.key === "call" || next.key === "log" ? "deal" : "note";
    // Their signature is in and the member's is not: it waits on the member alone.
    if (paper?.kind === "countersign" && !x.off.has(`paper:${r.id}|${paper.kind}|${paper.at}`)) {
      out.push({ ...base, key: `paper:${r.id}|${paper.kind}|${paper.at}`, hide: "row", kind: "sign", title: `${r.name ?? "This company"} signed your ${r.paper!.kind}`, why: `Signed ${ago(agoDays(paper.at, today))}`, tone: "good", late, act: "paper", button: r.paper!.kind === "contract" ? "Sign the contract" : "Countersign it", ref: r.paper!.id, paper: r.paper!.kind, rank: 2, at: paper.at });
      seen.add(r.id);
      continue;
    }
    const replied = r.dates.replied;
    // They wrote last: nothing went out from the member since the reply came in.
    const waiting = waitsOnMember(r, e?.lastOut ?? null) && !r.lateOff;
    const met = !pipe.sees.calendar && r.stage === "replied" && !waiting && !r.lateOff && !!r.due && r.due <= today;
    const ask = ((k) => (k?.state === "asked" ? k : null))(askAt(r));
    const made = pipe.intros.find((i) => i.side === "asked" && i.byThem && i.madeAt && i.entry === r.id);
    const said = ((k) => (k?.waiting ? k : null))(askAt(r));
    if (said && !x.off.has(`answer:${said.id}|${said.at}`)) {
      // The one asked wrote back on Merlin: the member reads it. Merlin never calls it a yes.
      out.push({ ...base, key: `answer:${said.id}|${said.at}`, hide: "row", kind: "intro", title: `${said.who} answered your intro ask`, why: `Answered ${ago(agoDays(said.at, today))}`, tone: "good", late, act: "chat", button: "Read the answer", ref: said.conversation, rank: 1, at: said.at });
    } else if (made && r.stage === "sent" && !x.off.has(`made:${made.id}`) && !(e && Date.parse(e.lastOut) > Date.parse(made.madeAt!) + 60_000)) {
      out.push({ ...base, key: `made:${made.id}`, hide: "row", kind: "intro", title: `${made.who} introduced you${r.name ? ` at ${r.name}` : ""}`, why: `Introduced ${ago(agoDays(made.madeAt!, today))}`, tone: "good", late, act: "note", button: "Follow up", rank: 1, at: made.madeAt! });
    } else if (met) {
      // Merlin can't see the member's calendar, and the deal's next step was the meeting: only they know.
      out.push({ ...base, kind: "meet", title: r.other ? `Did you meet someone at ${r.name ?? "this company"}?` : `Did you meet ${whoAt(r).replace(/^This company$/, "this company")}?`, why: `They replied ${ago(agoDays(replied!, today))}`, tone: "quiet", late: 0, act: "met", button: "Yes, we met", rank: 4, at: r.due! });
    } else if (waiting && r.id === x.talk) {
      seen.add(r.id);
    } else if (waiting) {
      out.push({ ...base, kind: "replied", title: r.other ? `Someone at ${r.name ?? "this company"} wrote back` : `${whoAt(r)} replied`, why: late ? lateWords(late) : `Replied ${ago(agoDays(replied!, today))}`, tone: late ? "late" : "good", late, act: "note", button: step, rank: 0, at: replied! });
    } else if (late && ask) {
      out.push({ ...base, kind: "intro", title: `${ask.who} has not answered your intro ask`, why: askLine(ask, agoDays(ask.askedAt, today)), tone: "late", late, hide: "later", act: ask.conversation ? "chat" : "note", button: `Nudge ${first(ask.who)}`, ...(ask.conversation ? { ref: ask.conversation } : {}), rank: 2, at: r.due! });
    } else if (late) {
      out.push({ ...base, kind: "late", title: whoAt(r), why: back?.text ?? lateWords(late), tone: "late", late, hide: "later", act, button: step, rank: 2, at: r.due! });
    } else if (r.due === today && !r.lateOff) {
      out.push({ ...base, kind: ask ? "intro" : "due", title: ask ? `${ask.who} has not answered your intro ask` : whoAt(r), why: ask ? askLine(ask, agoDays(ask.askedAt, today)) : next.key === "call" ? `Your call is ${facts.call!.when}` : back?.text ?? "Due today", tone: "quiet", late: 0, hide: "later", act: ask?.conversation ? "chat" : act, button: ask ? `Nudge ${first(ask.who)}` : step, ...(ask?.conversation ? { ref: ask.conversation } : {}), rank: 3, at: r.due });
    } else if (paper && !(e && e.follow > 0 && Date.parse(e.lastOut) > Date.parse(paper.at) + 60_000)) {
      // A proposal or contract that was opened, signed or has sat: until it is hidden or followed up.
      const key = `paper:${r.id}|${paper.kind}|${paper.at}`;
      if (x.off.has(key)) continue;
      const what = r.paper!.kind;
      const d = agoDays(paper.at, today);
      const co = r.name ?? "This company";
      const w =
        paper.kind === "signed"
          ? { title: `Your ${what} with ${r.name ?? "this company"} is signed`, why: `Signed ${ago(d)}`, button: "Open the deal", act: "deal" as const, tone: "good" as const }
          : paper.kind === "opened"
            ? { title: `${co} opened your ${what}`, why: `Opened ${ago(d)}`, button: "Follow up", act: "note" as const, tone: "good" as const }
            : { title: paper.kind === "stalled" ? `${co} has not signed your ${what}` : `${co} has not opened your ${what}`, why: `${paper.kind === "stalled" ? "Opened" : "Sent"} ${ago(d)}`, button: "Follow up", act: "note" as const, tone: "quiet" as const };
      out.push({ ...base, key, hide: "row", kind: "event", late: 0, paper: what, ref: r.paper!.id, rank: 5, at: paper.at, ...w });
    } else continue;
    seen.add(r.id);
  }
  for (const i of pipe.intros) {
    // An ask with no open deal of its own above. The member asked, and nobody has said yes or no.
    if (i.side !== "asked" || i.status !== "asked" || (i.entry && (seen.has(i.entry) || pipe.entries.some((e) => e.id === i.entry && isOpen(e.stage))))) continue;
    const back = x.answers?.get(i.id);
    if (back?.waiting) {
      if (!x.off.has(`answer:${i.id}|${back.at}`)) out.push({ key: `answer:${i.id}|${back.at}`, kind: "intro", title: `${i.who} answered your intro ask`, why: `Answered ${ago(agoDays(back.at, today))}`, tone: "good", late: 0, act: "chat", button: "Read the answer", hide: "row", entry: null, ref: back.conversation, co: i.company ? { id: i.company, name: i.name, locked: i.name === null } : null, rank: 1, at: back.at });
      continue;
    }
    if (businessDaysSince(i.askedAt, nowMs) < FOLLOW_UP_BUSINESS_DAYS || x.off.has(`intro:${i.id}`)) continue;
    out.push({ key: `intro:${i.id}`, kind: "intro", title: `${i.who} has not answered your intro ask`, why: `Asked ${ago(agoDays(i.askedAt, today))}`, tone: "quiet", late: 0, act: i.conversation ? "chat" : "deal", button: i.conversation ? `Nudge ${first(i.who)}` : "Open the ask", hide: "row", entry: null, ...(i.conversation ? { ref: i.conversation } : {}), co: i.company ? { id: i.company, name: i.name, locked: i.name === null } : null, rank: 5, at: i.askedAt });
  }
  for (const c of x.cases) {
    const key = `case:${c.linkId}|${c.lastAt}`;
    if (x.off.has(key)) continue;
    out.push({ key, kind: "case", title: moveHead(c).replace(/\.$/, ""), why: moveLine(c, nowMs), tone: "good", late: 0, act: "case", button: "Follow up", hide: "row", entry: null, ref: c.linkId, co: null, mail: { email: c.email, caseTitle: c.caseTitle }, rank: 5, at: c.lastAt });
  }
  // A reply first, then an answer about an intro, then late (the most days first), then today's, then the rest, the newest first.
  out.sort((a, b) => a.rank - b.rank || b.late - a.late || (a.rank <= 2 ? a.at.localeCompare(b.at) : b.at.localeCompare(a.at)) || a.key.localeCompare(b.key));
  return out.map(({ rank: _r, at: _a, ...row }) => row); // eslint-disable-line @typescript-eslint/no-unused-vars
}

/* ---------- 4. the pipeline ---------- */

export function stagesOf(pipe: Pick<PipelineView, "entries">, nowMs = Date.now()): DayPipeline {
  const at = (r: PipelineRec) => r.dates[r.stage] ?? r.updatedAt;
  return LINE.map((key: Stage) => ({
    key,
    deals: pipe.entries
      .filter((r) => r.stage === key)
      .sort((a, b) => at(b).localeCompare(at(a)) || a.id.localeCompare(b.id))
      // A won deal counts its own terms and nothing else; one whose term is over brings in nothing now.
      .map((r): DayDeal => ({ ...coOf(r), entry: r.id, value: key === "won" ? (r.won ? (wonActive(r.won, nowMs) ? monthlyValue(r.won) : 0) : null) : r.value })),
  }));
}

/** One rule for a company's words and its way in, wherever they are drawn (lib/company/record.ts). */
export { factOf, signalWords };
