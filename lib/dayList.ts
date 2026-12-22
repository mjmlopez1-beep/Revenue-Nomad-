/**
 * GET /api/table?home=1[&tz=America/New_York]: the member's day, the one list Home draws (lib/dayTypes.ts has the shape and
 * the words). Everything on the page is worked out here, once, from what the rest of Merlin already reads:
 *
 *   picks     lib/movesView.ts movesFor: the same companies in the same order as Crystal Ball's top, todays_moves, the
 *             morning email and Slack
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
import { movesFor, ledBy, type MovesAnswer } from "./movesView";
import { buildMove, linkedInPeopleSearch, moveFacts, wayIn, type Move } from "./moves";
import { radarView } from "./radar";
import { sigAgeDays, sigRuleAge, type RadarRow, type RadarSigView } from "./radar/types";
import { loadSeed, loadState, memberByToken, viewPatch } from "./table";
import type { CompanyRec, Me } from "./tableTypes";
import { pipelineViewFor } from "./pipelineActions";
import { FOLLOW_UP_BUSINESS_DAYS, LINE, dayOf, isOpen, monthlyValue, shortDay, wonActive, type PipelineEntry, type PipelineRec, type PipelineView, type Stage } from "./pipeline";
import { businessDaysSince, dealMoves } from "./dealMoves";
import { companyInternalOf, isWarmRoute, wayInOf } from "./paths/ways";
import { pathsOn } from "./paths";
import type { RouteNode, RouteView, WayInView } from "./paths/types";
import { icpIsBlank } from "./idealClient";
import { gapWords, leaderOfRec } from "./read/leaderStatus";
import { localDay } from "./localDay";
import { movesIn as caseReads } from "./caseShare/store";
import { moveHead, moveLine } from "./caseShare/types";
import { shortSeatRole } from "./seatTitle";
import { soonFor } from "./soon";
import { isLate, nextOf } from "../app/post/pipeline/model";
import { TARGETS_SHOWN, addedWords, type DayCo, type DayDeal, type DayFollow, type DayPick, type DayPipeline, type DayTarget, type DayWay, type HomeDay } from "./dayTypes";

/** Ways in are worked out for the targets shown and a few behind them, so the next one is ready when one is written to. */
const WAYS_MAX = TARGETS_SHOWN + 3;
const KEEP_MS = 60_000;

const kept = new WeakMap<object, Map<string, { at: number; v: Promise<HomeDay | null> }>>();

/** The member's day. Null when the token is nobody's. */
export async function homeDay(token: string | null, tz: string | null = null, nowMs = Date.now()): Promise<HomeDay | null> {
  if (!token) return null;
  const s = await loadState();
  let per = kept.get(s);
  if (!per) kept.set(s, (per = new Map()));
  const k = `${token}|${tz ?? ""}`;
  const hit = per.get(k);
  if (hit && Math.abs(nowMs - hit.at) < KEEP_MS && localDay(nowMs, tz ?? "UTC") === localDay(hit.at, tz ?? "UTC") && dayOf(nowMs) === dayOf(hit.at)) return hit.v;
  const v = build(token, tz ?? "UTC", nowMs);
  if (per.size > 500) per.clear();
  per.set(k, { at: nowMs, v });
  v.catch(() => per.delete(k));
  return v;
}

async function build(token: string, tz: string, nowMs: number): Promise<HomeDay | null> {
  const today = localDay(nowMs, tz);
  // The pipeline first: it brings the member's deals up to date with what Merlin sees, and the picks read them.
  const pipe = await pipelineViewFor(token, nowMs);
  if (!pipe) return null;
  const mv = await movesFor(token, { nowMs });
  if (!mv) return null;
  const week = mv.radar.ready ? await radarView(token, null, new Date(nowMs).toISOString(), "7d") : null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  if (!m) return null;
  const log = s.pipeline?.[m.id];
  const raw = new Map((log?.entries ?? []).map((e) => [e.id, e] as const));
  const listed = week ? ledBy(week, mv) : null;
  const wayAt = (pub: string): WayInView | null => {
    if (!pathsOn()) return null;
    const id = companyInternalOf(seed, s, pub);
    return id ? wayInOf(seed, s, m, id, nowMs) : null;
  };
  const targets = targetsOf(pipe, mv.me.function ?? null, tz, today, wayAt);
  await withHolders(targets, token);
  return {
    day: today,
    ready: mv.radar.ready,
    picks: picksOf(mv, pipe, nowMs),
    more: mv.wire.more ?? 0,
    targets,
    follow: followOf(pipe, raw, today, nowMs, { off: new Set(Object.keys(log?.off ?? {})), cases: soonFor("evidence", m.email) ? [] : caseReads(s, m.id, nowMs), tz }),
    pipeline: stagesOf(pipe),
    market: { week: listed ? listed.total ?? listed.rows.length : 0, listed: listed ? listed.rows.length : 0 },
  };
}

/* ---------- 1. the picks ---------- */

const an = (w: string) => (/^[aeiou]/i.test(w) && !/^(one|uni|use|eu)/i.test(w) ? "an" : "a");
const lowerFirst = (v: string) => (/^[A-Z](?![A-Z])/.test(v) ? v.charAt(0).toLowerCase() + v.slice(1) : v);

/** The signal a pick's headline and chip are about: the open role in the member's function, else the strongest. */
export function leadSignal(row: Pick<RadarRow, "sigs" | "kinds">, hiring: boolean): RadarSigView | null {
  const sigs = row.sigs ?? [];
  return (hiring ? sigs.find((g) => g.kind === "role") : sigs.find((g) => g.kind !== "role")) ?? sigs[0] ?? null;
}

/**
 * What happened, as one sentence with the company in it, from the record and the Crystal Ball row the member already sees.
 * A company they can't name reads "This company".
 */
export function factOf(name: string | null, rec: CompanyRec | null, row: Pick<RadarRow, "sigs" | "kinds" | "lines">, open: Move["open"], fn: string | null): string {
  const who = name ?? "This company";
  const f = fn && fn !== "Other" && fn !== "Executive" ? fn : null;
  if (open) {
    const t = open.title.replace(/\s+/g, " ").trim();
    return t && t.length <= 60 ? `${who} is hiring ${an(t)} ${t}.` : `${who} is hiring${f ? ` a ${f} leader` : ""} now.`;
  }
  const g = leadSignal(row, false);
  const line = (g?.line ?? row.lines[0] ?? "").split(" · ").filter((x) => x && x !== "Still a good time")[0]?.replace(/\.$/, "") ?? "";
  if (!line) return `${who} fits your ideal client.`;
  // A gap is said only in the read's words (lib/read/leaderStatus.ts): "no leader" never without the check behind it.
  if (g?.kind === "gap") {
    const w = gapWords(rec ? leaderOfRec(rec, fn) : null, fn);
    return /not checked/i.test(w.title) ? `${who} may need ${f ? `${an(f)} ${f} leader` : "a leader"}.` : `${who} ${lowerFirst(line)}.`;
  }
  if (/^A fractional .+ seat just ended$/.test(line)) return `${line} at ${name ?? "this company"}.`;
  if (/^Its /.test(line)) return `${name ? `${name}'s` : "This company's"} ${line.slice(4)}.`;
  if (/^Added to /.test(line)) return `${who} was ${lowerFirst(line)}.`;
  if (/^(New open|Open) role: /.test(line)) return `${who} is hiring: ${line.replace(/^(New open|Open) role: /, "")}.`;
  return `${who} ${lowerFirst(line)}.`;
}

/** The signal's chip: "Signal this week" only when it is one, else its real age. */
export function signalWords(row: Pick<RadarRow, "sigs" | "kinds">, open: Move["open"], today: string): string {
  const g = leadSignal(row, !!open);
  // An open role: the day it was posted, else the day Merlin first saw it.
  const day = open?.since?.slice(0, 10) ?? g?.at ?? g?.seen ?? null;
  const age = sigAgeDays(day, today);
  if (day && age !== null && age >= 0) {
    if (age < 7) return "Signal this week";
    // Known by its month alone (kept as the 1st).
    if (!open && day.slice(8, 10) === "01" && sigRuleAge(day, today) !== age) return `Signal in ${shortDay(day).split(" ")[0]}`;
    return age < 60 ? `Signal ${age} days ago` : `Signal ${Math.round(age / 30)} months ago`;
  }
  if (g?.checked) return (sigAgeDays(g.checked, today) ?? 99) < 7 ? "Signal this week" : `Still true ${shortDay(g.checked)}`;
  return g?.ongoing ? "Signal still true" : "Signal, day not known";
}

function picksOf(mv: MovesAnswer, pipe: PipelineView, nowMs: number): DayPick[] {
  const me: Me = mv.me;
  const recs = new Map(mv.recs.map((c) => [c.id, c] as const));
  const free = me.crystal === "one" || me.crystal === "used";
  const capped = !!me.proOpens && me.proOpens.left <= 0;
  const utc = dayOf(nowMs);
  return mv.picks.flatMap(({ wire: w, added }): DayPick[] => {
    const rec = recs.get(w.id) ?? null;
    const deal = added ? pipe.entries.find((e) => e.company === w.id && e.source === "crystal") ?? null : null;
    if (added && !deal) return [];
    const hidden = rec ? !!rec.hidden : false;
    const name = rec ? (rec.hidden ? w.row.name ?? rec.shownName ?? null : rec.name) : (deal?.name ?? null);
    // Free's day is its one free move. Once that is opened, another company still locked is Crystal Ball's to describe.
    if (free && !added && hidden && me.freeMove !== w.id) return [];
    const move = rec ? buildMove(rec, w.row, w.know, me) : null;
    const can: DayPick["can"] = !hidden ? "add" : free ? "open-free" : me.crystal === "all" ? (capped ? "capped" : "open-add") : "open-page";
    return [
      {
        co: { id: w.id, name, locked: hidden },
        facts: name ? null : (rec && moveFacts(rec)) || null,
        head: factOf(name, rec, w.row, move?.open ?? null, me.function ?? null),
        fits: !icpIsBlank(me.icp ?? null),
        signal: signalWords(w.row, move?.open ?? null, utc),
        warm: !!w.warm,
        state: !added ? "open" : deal!.stage === "reach" ? "added" : "moved",
        can,
        ...(deal ? { entry: deal.id } : {}),
      },
    ];
  });
}

/* ---------- 2. the targets ---------- */

const first = (n: string) => n.trim().split(/\s+/)[0] || n;
/** "CRO · decides" reads "CRO"; "Decides" says nothing the node's place doesn't. */
const subOf = (n: RouteNode): string | null => shortTitle(n.sub?.replace(/\s*·\s*decides\b.*$/i, "").replace(/^(decides|whoever decides)\b.*$/i, "").trim() || null);
/** "Chief Revenue Officer" reads "CRO", as it does everywhere a card is small (lib/seatTitle.ts). */
const shortTitle = (t: string | null): string | null => (t && /^(chief|vice president)\b/i.test(t) ? shortSeatRole(t) || t : t);
const isNamed = (n: RouteNode | undefined): boolean => !!n && !n.locked && !n.company;
const lc = (v: string) => (/^(Their|The|A|An|Whoever)\b/.test(v) ? v.charAt(0).toLowerCase() + v.slice(1) : v);

/**
 * The best way in, in the owner's order: someone the member knows who decides, then an introduction (someone they know,
 * then a fractional there), then who decides to write to, then finding out who does. `null` way: ways in are off.
 */
export function bestWay(name: string | null, v: Pick<WayInView, "routes" | "locked"> | null, fn: string | null): DayWay {
  const you = { label: "You", sub: null, role: "you" as const };
  if (!name || v?.locked) return { kind: "locked", nodes: [], head: "The ways in open with the company.", button: "Open the company", route: null };
  const routes = v?.routes ?? [];
  const last = (r: RouteView) => r.nodes[r.nodes.length - 1];
  const nodes = (r: RouteView): DayWay["nodes"] => [you, ...r.nodes.slice(1).map((n, k, all) => ({ label: n.company ? "Who decides" : n.label, sub: n.company ? null : subOf(n), role: k === all.length - 1 ? ("decides" as const) : ("via" as const) }))];

  const know = routes.find((r) => r.between === 0 && isWarmRoute(r) && isNamed(last(r)));
  if (know) {
    const p = last(know);
    const t = subOf(p);
    return { kind: "know", nodes: nodes(know), head: t && t.length <= 24 && !/\b(hired|managed)\b/i.test(t) ? `You know the ${t} directly.` : `You know ${first(p.label)} directly.`, button: `Write to ${first(p.label)}`, route: know.id };
  }
  const through = (r: RouteView) => r.between > 0 && isNamed(r.nodes[1]);
  // Someone they know first, and the fewest people in between; a fractional there after.
  const near = (xs: RouteView[]) => xs.find((r) => r.between === 1) ?? xs[0];
  const intro = near(routes.filter((r) => through(r) && isWarmRoute(r))) ?? near(routes.filter((r) => through(r) && !isWarmRoute(r) && r.src === "fellow"));
  if (intro) {
    const p = intro.nodes[1];
    const there = /^(Holds|Works there)\b|\bthere$|\bholds their\b/i.test(p.sub ?? "");
    const was = /\bheld\b/i.test(p.sub ?? "");
    return { kind: "intro", nodes: nodes(intro), // Someone they know can ask for them; a fractional they have not met is said by what they are there.
    head: isWarmRoute(intro) ? `${p.label} can introduce you.` : there && !was ? `${p.label} works there now.` : was ? `${p.label} worked there.` : `${p.label} can introduce you.`, button: `Ask ${first(p.label)}`, route: intro.id };
  }
  const cold = routes.find((r) => r.between === 0 && !last(r).company);
  if (cold) {
    const p = last(cold);
    if (isNamed(p)) return { kind: "write", nodes: nodes(cold), head: `${p.label} decides there.`, button: `Write to ${first(p.label)}`, route: cold.id };
    return { kind: "write", nodes: nodes(cold), head: `Merlin has ${lc(p.label)} on file.`, button: "See who decides", route: null };
  }
  return { kind: "find", nodes: [you, { label: "Who decides", sub: null, role: "decides" }], head: "Nobody who decides is on file yet.", button: "Find who decides", route: null, href: linkedInPeopleSearch(name, fn && fn !== "Other" && fn !== "Executive" ? fn : null) };
}

const coOf = (r: Pick<PipelineRec, "company" | "name">): DayCo => ({ id: r.company, name: r.name, locked: r.name === null });

function targetsOf(pipe: PipelineView, fn: string | null, tz: string, today: string, wayAt: (pub: string) => WayInView | null): DayTarget[] {
  const at = (r: PipelineRec) => r.dates.reach ?? r.createdAt;
  return pipe.entries
    .filter((r) => r.stage === "reach")
    .sort((a, b) => at(b).localeCompare(at(a)) || a.id.localeCompare(b.id))
    .map((r, k) => {
      const day = localDay(Date.parse(at(r)), tz);
      return { co: coOf(r), entry: r.id, day, added: addedWords(day, today), way: k < WAYS_MAX ? bestWay(r.name, r.name ? wayAt(r.company) : null, fn) : null };
    });
}

/** A fractional who held a seat there, named on its record, when nobody else is a way in: the one the company's page asks. */
export const heldWay = (name: string, fn: string | null): DayWay => ({
  kind: "held",
  nodes: [
    { label: "You", sub: null, role: "you" },
    { label: name, sub: fn && fn !== "Other" ? `Held their ${fn} seat` : "Held a seat there", role: "via" },
    { label: "Who decides", sub: null, role: "decides" },
  ],
  head: `${name} held a seat there.`,
  button: `Ask ${first(name)}`,
  route: null,
});
async function withHolders(targets: DayTarget[], token: string): Promise<void> {
  const none = targets.filter((t) => t.way?.kind === "find");
  if (!none.length) return;
  const patch = await viewPatch(token, none.map((t) => t.co.id));
  if (!patch) return;
  const byId = new Map((patch.companies ?? []).map((c) => [c.id, c] as const));
  for (const t of none) {
    const rec = byId.get(t.co.id);
    const w = rec && !rec.hidden ? wayIn(rec, { id: rec.id, kinds: [], lines: [] }, undefined, patch.me) : null;
    if (w?.kind === "holder" && w.name) t.way = heldWay(w.name, w.fn);
  }
}

/* ---------- 3. what needs them ---------- */

/** Whole days from the member's own day it happened to their today. */
const agoDaysIn = (tz: string) => (iso: string, today: string) => Math.max(0, sigAgeDays(iso.length > 10 ? localDay(Date.parse(iso), tz) : iso, today) ?? 0);
const ago = (n: number) => (n === 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`);
const lateWords = (n: number) => `Late by ${n} ${n === 1 ? "day" : "days"}`;
/** "Marisol Vega at Alder Systems", or the company alone. */
const whoAt = (r: Pick<PipelineRec, "to" | "name">) => {
  const co = r.name ?? "This company";
  return r.to.name ? `${r.to.name} at ${r.name ?? "this company"}` : co;
};

type Row = DayFollow & { rank: number; at: string };
/** One list over open deals, papers out, intro asks and case studies read. One row a deal. */
export function followOf(pipe: PipelineView, raw: ReadonlyMap<string, PipelineEntry>, today: string, nowMs: number, x: { off: ReadonlySet<string>; cases: ReturnType<typeof caseReads>; tz?: string }): DayFollow[] {
  const agoDays = agoDaysIn(x.tz ?? "UTC");
  const out: Row[] = [];
  const papers = new Map(dealMoves(pipe.entries, nowMs, Infinity).map((d) => [d.id, d] as const));
  const asks = new Map(pipe.intros.filter((i) => i.side === "asked" && i.status === "asked" && i.entry).map((i) => [i.entry!, i] as const));
  const seen = new Set<string>();
  for (const r of pipe.entries) {
    if (!isOpen(r.stage) || r.stage === "reach") continue;
    const e = raw.get(r.id);
    const base = { entry: r.id, co: coOf(r), hide: "deal" as const, key: `deal:${r.id}` };
    const n = nextOf(r, today);
    const paper = papers.get(r.id);
    // Hidden here (Hide) it is still late on Pipeline, and still counts there: only this list leaves it out.
    const late = isLate(r, today) && !r.lateOff ? n.late : 0;
    const who = r.to.name ? first(r.to.name) : null;
    // Their signature is in and the member's is not: it waits on the member alone.
    if (paper?.kind === "countersign" && !x.off.has(`paper:${r.id}|${paper.kind}|${paper.at}`)) {
      out.push({ ...base, key: `paper:${r.id}|${paper.kind}|${paper.at}`, hide: "row", kind: "sign", title: `${r.name ?? "This company"} signed your ${r.paper!.kind}`, why: `Signed ${ago(agoDays(paper.at, today))}`, tone: "good", late, act: "paper", button: r.paper!.kind === "contract" ? "Sign the contract" : "Countersign it", ref: r.paper!.id, paper: r.paper!.kind, rank: 0, at: paper.at });
      seen.add(r.id);
      continue;
    }
    const replied = r.dates.replied;
    // They wrote last: nothing went out from the member since the reply came in.
    const waiting = r.stage === "replied" && !r.lateOff && !!replied && !(e && e.follow > 0 && e.lastOut > replied);
    const met = !pipe.sees.calendar && r.stage === "replied" && !waiting && !r.lateOff && !!r.due && r.due <= today;
    const ask = asks.get(r.id);
    if (met) {
      // Merlin can't see the member's calendar, and the deal's next step was the meeting: only they know.
      out.push({ ...base, kind: "meet", title: `Did you meet ${whoAt(r).replace(/^This company$/, "this company")}?`, why: `They replied ${ago(agoDays(replied!, today))}`, tone: "quiet", late: 0, act: "met", button: "Yes, we met", rank: 2, at: r.due! });
    } else if (waiting) {
      out.push({ ...base, kind: "replied", title: `${whoAt(r)} replied`, why: late ? lateWords(late) : `Replied ${ago(agoDays(replied!, today))}`, tone: late ? "late" : "good", late, act: "note", button: who ? `Reply to ${who}` : "Write back", rank: 0, at: replied! });
    } else if (late && ask) {
      out.push({ ...base, kind: "intro", title: `${ask.who} has not answered your intro ask`, why: lateWords(late), tone: "late", late, act: ask.conversation ? "chat" : "note", button: `Nudge ${first(ask.who)}`, ...(ask.conversation ? { ref: ask.conversation } : {}), rank: 0, at: r.due! });
    } else if (late) {
      out.push({ ...base, kind: "late", title: whoAt(r), why: lateWords(late), tone: "late", late, act: "note", button: "Follow up", rank: 0, at: r.due! });
    } else if (r.due === today && !r.lateOff) {
      out.push({ ...base, kind: ask ? "intro" : "due", title: ask ? `${ask.who} has not answered your intro ask` : whoAt(r), why: ask ? `Asked ${ago(agoDays(ask.askedAt, today))}` : "Due today", tone: "quiet", late: 0, act: ask?.conversation ? "chat" : "note", button: ask ? `Nudge ${first(ask.who)}` : "Follow up", ...(ask?.conversation ? { ref: ask.conversation } : {}), rank: 1, at: r.due });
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
      out.push({ ...base, key, hide: "row", kind: "event", late: 0, paper: what, ref: r.paper!.id, rank: 3, at: paper.at, ...w });
    } else continue;
    seen.add(r.id);
  }
  for (const i of pipe.intros) {
    // An ask with no open deal of its own above. The member asked, and nobody has said yes or no.
    if (i.side !== "asked" || i.status !== "asked" || (i.entry && (seen.has(i.entry) || pipe.entries.some((e) => e.id === i.entry && isOpen(e.stage))))) continue;
    if (businessDaysSince(i.askedAt, nowMs) < FOLLOW_UP_BUSINESS_DAYS || x.off.has(`intro:${i.id}`)) continue;
    out.push({ key: `intro:${i.id}`, kind: "intro", title: `${i.who} has not answered your intro ask`, why: `Asked ${ago(agoDays(i.askedAt, today))}`, tone: "quiet", late: 0, act: i.conversation ? "chat" : "deal", button: i.conversation ? `Nudge ${first(i.who)}` : "Open the ask", hide: "row", entry: null, ...(i.conversation ? { ref: i.conversation } : {}), co: i.company ? { id: i.company, name: i.name, locked: i.name === null } : null, rank: 3, at: i.askedAt });
  }
  for (const c of x.cases) {
    const key = `case:${c.linkId}|${c.lastAt}`;
    if (x.off.has(key)) continue;
    out.push({ key, kind: "case", title: moveHead(c).replace(/\.$/, ""), why: moveLine(c, nowMs), tone: "good", late: 0, act: "case", button: "Follow up", hide: "row", entry: null, ref: c.linkId, co: null, mail: { email: c.email, caseTitle: c.caseTitle }, rank: 3, at: c.lastAt });
  }
  // Late first, the most days first, then replies waiting (the longest first), then today's, then the rest, the newest first.
  out.sort((a, b) => a.rank - b.rank || b.late - a.late || (a.rank === 0 ? a.at.localeCompare(b.at) : b.at.localeCompare(a.at)) || a.key.localeCompare(b.key));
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
