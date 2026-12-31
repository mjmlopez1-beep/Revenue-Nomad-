/**
 * One company, as every page says it (owner's experience audit, Dec 21, 2026): its status, why now, the one way in (the
 * person, why them, the button) and the one next step. Pure: the caller hands it what the member can already see (their
 * record of the company, its routes, its deal), so a page, a note and the connector never decide for themselves.
 *
 *   companyRecord(input)            all four
 *   statusOf(deal, ask, ...)        Target, Sent, Replied, Meeting, Proposal, Won, Lost, Not now; an intro ask says "Asked Dana, 6 days ago"
 *   reasonOf / factOf / signalWords why now, and the signal's real age
 *   wayInTo(input)                  the person, why, the button
 *   nextStepOf(status, way, ...)    one step, its label and its day (a deal's own step: lib/dealNext.ts)
 *
 * The way in, in order: someone the member knows who decides; someone they know at the company or in its seat (a fractional in
 * their seat now is someone to catch up with, never asked for an introduction); someone who can introduce them, on evidence
 * (lib/paths/ties.ts), never a long shot through two people; a fractional who works there now; who decides, named; who decides, not named yet; and only then a fractional who held a
 * seat there. A past holder is never first while someone who decides or can introduce them is on file.
 *
 * lib/company/records.ts builds the input on the server, with the member's own locks. scripts/test-company-record.mts.
 */
import { hireSay } from "../roleWork";
import { firstOrFormer, formerLine } from "../formerName";
import type { CompanyRec } from "../tableTypes";
import { linkedInPeopleSearch, wayIn, type KnowPerson, type Move, type MoveMe } from "../moves";
import { canIntroduce, catchUpRoute, followAct, headlineRoute, helloRoute, metFirst, peerAct, thereNow, wayLine } from "../paths/ties";
import type { RouteNode, RouteView, WayInView } from "../paths/types";
import { STAGE_WORDS, isOpen, shortDay, type IntroRec, type PipelineRec, type Stage } from "../pipeline";
import { dealNext, factsOf, type NextFacts } from "../dealNext";
import { sigAgeDays, sigRuleAge, type RadarRow, type RadarSigView } from "../radar/types";
import { gapWords, leaderOfRec } from "../read/leaderStatus";
import { shortTitle } from "../seatTitle";
import { isLate, nextOf } from "../../app/post/pipeline/model";
import type { DayWay } from "../dayTypes";

/** A route through someone the member knows: never a cold note, never a fellow fractional they are not connected with. */
const isWarmRoute = (r: Pick<RouteView, "src" | "type" | "links">): boolean => !r.links[0]?.none && r.src !== "direct" && r.src !== "fellow" && r.type !== "Direct outreach";

/* ---------- the status ---------- */

/** An introduction the member asked for: who, when, and whether they answered. */
export interface AskState {
  id: string;
  who: string;
  askedAt: string;
  /** asked: no answer yet. answered: they wrote back on Merlin. made: they made the introduction. */
  state: "asked" | "answered" | "made";
  at: string;
  conversation?: string;
  /** Their answer is the last word: the member has not written back. */
  waiting?: true;
}
export interface CompanyStatus {
  /** "none": not in the member's pipeline. */
  key: Stage | "none";
  /** "Target", "Sent": the one word every page prints. "" for none. */
  word: string;
  /** The word, or where the ask stands: "Asked Dana, 6 days ago". */
  line: string;
  /** Since when (ISO), when known. */
  at: string | null;
  ask: AskState | null;
}
const days = (iso: string, today: string) => Math.max(0, sigAgeDays(iso.slice(0, 10), today) ?? 0);
export const agoWords = (n: number) => (n === 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`);
export const firstName = (n: string) => firstOrFormer(n, n);
/** "Asked Dana, 6 days ago". `n`: whole days since, in the member's own days when the caller has them. */
export const askLine = (a: Pick<AskState, "who" | "state">, n: number): string =>
  formerLine(a.state === "made" ? `${firstName(a.who)} introduced you ${agoWords(n)}` : a.state === "answered" ? `${firstName(a.who)} answered ${agoWords(n)}` : `Asked ${firstName(a.who)} ${agoWords(n)}`.replace(/ (\d+ days ago)$/, ", $1"));

/** An introducer wrote back on Merlin since the ask. */
export interface AskAnswer {
  at: string;
  conversation: string;
  waiting: boolean;
  /** RN_PIPE2: the member opened the conversation since. */
  read?: true;
}
/** The ask on a company: the latest one the member made there that was not declined. `answers`: intro id -> when they last wrote back since. */
export function askOf(intros: readonly IntroRec[], companyId: string, entry: string | null, answers: ReadonlyMap<string, AskAnswer> = new Map()): AskState | null {
  const mine = intros.filter((i) => i.side === "asked" && i.status !== "declined" && (i.company === companyId || (!!entry && i.entry === entry))).sort((a, b) => b.askedAt.localeCompare(a.askedAt))[0];
  if (!mine) return null;
  // Their answer as the member's own conversations have it, else as Merlin saw it come in (IntroRec.repliedAt).
  const said = answers.get(mine.id) ?? (mine.repliedAt ? { at: mine.repliedAt, conversation: mine.conversation ?? "", waiting: true } : undefined);
  // The member answered them since (a message, or a follow-up they marked): nothing is left to read.
  const waiting = !!said?.waiting && !mine.back;
  const conversation = mine.conversation || said?.conversation;
  return {
    id: mine.id,
    who: mine.who,
    askedAt: mine.askedAt,
    ...(mine.status === "made" ? { state: "made" as const, at: mine.madeAt ?? mine.askedAt } : said ? { state: "answered" as const, at: said.at } : { state: "asked" as const, at: mine.askedAt }),
    ...(conversation ? { conversation } : {}),
    ...(mine.status === "asked" && waiting ? { waiting: true as const } : {}),
  };
}

export function statusOf(deal: Pick<PipelineRec, "stage" | "dates" | "updatedAt"> | null, ask: AskState | null, today: string): CompanyStatus {
  if (!deal) return { key: "none", word: "", line: "", at: null, ask: null };
  const live = deal.stage === "reach" || deal.stage === "sent" ? ask : null;
  const word = STAGE_WORDS[deal.stage];
  return { key: deal.stage, word, line: live ? askLine(live, days(live.at, today)) : word, at: deal.dates[deal.stage] ?? deal.updatedAt, ask: live };
}

/* ---------- why now ---------- */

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
    return t && t.length <= 60 ? `${who} is hiring ${hireSay(t, open.work, an)}.` : `${who} is hiring${f ? ` a ${f} leader` : ""} now.`;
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

/** A sentence of factOf's written before the reader's own name for the company was known (found by its exact name): with the name. */
export const withName = (line: string, name: string | null): string => (name ? line.replace(/^This company(?='s | )/, () => name).replace(/ at this company\.$/, () => ` at ${name}.`) : line);

/** The signal's chip: "Signal this week" only when it is one, else its real age. */
export function signalWords(row: Pick<RadarRow, "sigs" | "kinds">, open: Move["open"], today: string): string {
  const g = leadSignal(row, !!open);
  // A locked company's, where the day would name it (RN_LOOK5): its month.
  if (g?.month) return g.fresh ? "Signal this week" : `Signal in ${shortDay(`${g.month}-01`).split(" ")[0]}`;
  // An open role: the day it was posted, else the day Merlin first saw it.
  const day = open?.since?.slice(0, 10) ?? g?.at ?? g?.seen ?? null;
  const age = sigAgeDays(day, today);
  // Signals are kept by UTC day and `today` is the member's own: in their evening one from today can carry tomorrow's date.
  if (day && age !== null && age >= -1) {
    if (age < 7) return "Signal this week";
    // Known by its month alone (kept as the 1st).
    if (!open && day.slice(8, 10) === "01" && sigRuleAge(day, today) !== age) return `Signal in ${shortDay(day).split(" ")[0]}`;
    return age < 60 ? `Signal ${age} days ago` : `Signal ${Math.round(age / 30)} months ago`;
  }
  if (g?.checked) return (sigAgeDays(g.checked, today) ?? 99) < 7 ? "Signal this week" : `Still true ${shortDay(g.checked)}`;
  return g?.ongoing ? "Signal still true" : "Signal, day not known";
}

/* ---------- the way in ---------- */

/** "CRO · decides" reads "CRO"; "Decides" says nothing the node's place doesn't. */
const subOf = (n: RouteNode): string | null => (n.seat ? (n.at === "held" ? n.seat.replace(/^Fractional\b/, "Past") : n.seat) : null) ?? shortTitle(n.sub?.replace(/\s*·\s*decides\b.*$/i, "").replace(/^(decides|whoever decides)\b.*$/i, "").trim() || null);
const isNamed = (n: RouteNode | undefined): boolean => !!n && !n.locked && !n.company;
const lc = (v: string) => (/^(Their|The|A|An|Whoever)\b/.test(v) ? v.charAt(0).toLowerCase() + v.slice(1) : v);

/** The way in from the routes alone (lib/paths/ways.ts), in the order above. `find`: they name no one. */
export function routeWay(name: string | null, v: Pick<WayInView, "routes" | "locked"> | null, fn: string | null): DayWay {
  const you = { label: "You", sub: null, role: "you" as const };
  if (!name || v?.locked) return { kind: "locked", nodes: [], head: "Open this company to check who you know there.", button: "Open the company", route: null };
  const routes = v?.routes ?? [];
  const last = (r: RouteView) => r.nodes[r.nodes.length - 1];
  // Someone who left, with nothing on file that ties them to who decides now: the picture ends with them.
  const shown = (r: RouteView) => (r.nodes[r.nodes.length - 2]?.at === "held" && !r.links[r.links.length - 1]?.knows ? r.nodes.slice(1, -1) : r.nodes.slice(1));
  const nodes = (r: RouteView): DayWay["nodes"] => [you, ...shown(r).map((n, k, all) => ({ label: n.company ? "Who decides" : n.label, sub: n.company ? null : subOf(n), role: k === all.length - 1 && all.length === r.nodes.length - 1 ? ("decides" as const) : ("via" as const), ...(n.marks ? { marks: n.marks } : {}) }))];

  // A note already went out there: its follow-up comes before any other way in.
  const wrote = routes.find((r) => r.wrote && isNamed(r.nodes[1]));
  if (wrote) {
    const p = wrote.nodes[1];
    const f = firstName(p.label);
    const at = wrote.wrote!.at;
    return { kind: wrote.between > 0 ? "intro" : "write", nodes: nodes(wrote), head: wrote.wrote!.back ? `You and ${p.label} are already talking.` : `You wrote to ${p.label}${at ? ` ${shortDay(at)}` : ""}.`, button: followAct(f), route: wrote.id };
  }

  const know = routes.find((r) => r.between === 0 && isWarmRoute(r) && isNamed(last(r)));
  if (know) {
    const p = last(know);
    const t = subOf(p);
    return { kind: "know", nodes: nodes(know), head: t && t.length <= 24 && !/\b(hired|managed)\b|^(a leader|decision maker)$/i.test(t) ? `You know the ${t} directly.` : `You know ${firstName(p.label)} directly.`, button: `Write to ${firstName(p.label)}`, route: know.id };
  }
  const through = (r: RouteView) => r.between > 0 && isNamed(r.nodes[1]);
  const past = (r: RouteView) => r.nodes[1]?.at === "held";
  const introBy = (r: RouteView): DayWay => {
    const p = r.nodes[1];
    const f = firstName(p.label);
    // No dates on their seat (lib/seatNow.ts): "held a seat there", and still caught up with, never asked.
    const where = thereNow(r) ? "works there now" : "held a seat there";
    if (catchUpRoute(r)) return { kind: isWarmRoute(r) || !past(r) ? "intro" : "held", nodes: nodes(r), head: isWarmRoute(r) && metFirst(r) ? `You know ${p.label}, who ${where}.` : `${p.label} ${where}.`, button: peerAct(f, metFirst(r)), route: r.id, catchUp: true };
    if (helloRoute(r)) return { kind: "intro", nodes: nodes(r), head: wayLine(r), button: peerAct(f, false), route: r.id };
    // "Can introduce you" only where the two know each other, on evidence; else what they are there.
    const head = canIntroduce(r) ? (r.between > 1 ? wayLine(r) : `${p.label} can introduce you.`) : isWarmRoute(r) ? wayLine(r) : `${p.label} ${past(r) ? "held a seat there" : "works there now"}.`;
    return { kind: isWarmRoute(r) || !past(r) ? "intro" : "held", nodes: nodes(r), head, button: `Ask ${f}`, route: r.id };
  };
  // Someone they know first, and the fewest people in between; a fractional who is there now after.
  const near = (xs: RouteView[]) => xs.find((r) => r.between === 1) ?? xs[0];
  const intro = near(routes.filter((r) => through(r) && isWarmRoute(r) && headlineRoute(r))) ?? near(routes.filter((r) => through(r) && (r.src === "fellow" || helloRoute(r)) && (r.src === "fellow" ? !past(r) : catchUpRoute(r))));
  if (intro) return introBy(intro);
  const cold = routes.filter((r) => r.between === 0 && !last(r).company);
  const named = cold.find((r) => isNamed(last(r)));
  if (named) return { kind: "write", nodes: nodes(named), head: `${last(named).label} decides there.`, button: `Write to ${firstName(last(named).label)}`, route: named.id, ...(named.src === "linkedin" ? { linked: true as const } : {}) };
  if (cold[0]) return { kind: "write", nodes: nodes(cold[0]), head: `Merlin has ${lc(last(cold[0]).label)} on file.`, button: "See who decides", route: null };
  // Someone who held a seat there and left: only when nobody who decides and nobody nearer is on file.
  const held = near(routes.filter((r) => through(r) && r.src === "fellow"));
  if (held) return introBy(held);
  // Only connected on LinkedIn, never in touch: the last way in, still theirs to greet.
  const hello = near(routes.filter((r) => through(r) && helloRoute(r)));
  if (hello) return introBy(hello);
  return { kind: "find", nodes: [you, { label: "Who decides", sub: null, role: "decides" }], head: "Nobody who decides is on file yet.", button: "Find who decides", route: null, href: linkedInPeopleSearch(name, fn && fn !== "Other" && fn !== "Executive" ? fn : null) };
}

/** Everything one company's record is worked out from: what the member can already see, never more. */
export interface RecordInput {
  /** Its public id, and its name or null while it is locked for the member. */
  id: string;
  name: string | null;
  /** What the member's own view calls it while it is locked (CompanyRec.shownName): for the sentence alone, it opens nothing. */
  called?: string | null;
  rec?: CompanyRec | null;
  row?: RadarRow | null;
  /** Someone the member knows there, from their own sources (lib/movesView.ts). */
  know?: KnowPerson | null;
  /** The ways in (lib/paths/ways.ts wayInOf), or null while they are off. */
  ways?: Pick<WayInView, "routes" | "locked"> | null;
  deal?: PipelineRec | null;
  ask?: AskState | null;
  me: MoveMe;
  /** The member's own day (YYYY-MM-DD). */
  today: string;
}

/** The record's own answer, when no route has one: who decides, else who held a seat there. Null when neither is on file. */
function recordWay(x: RecordInput): DayWay | null {
  const rec = x.rec;
  if (!rec || rec.hidden) return null;
  const w = wayIn(rec, { id: rec.id, kinds: [], lines: [] }, undefined, x.me, true);
  const you = { label: "You", sub: null, role: "you" as const };
  if (w.kind === "buyer") {
    const t = shortTitle(w.title);
    if (!w.name) return { kind: "write", nodes: [you, { label: "Who decides", sub: t, role: "decides" }], head: "Merlin has who decides on file.", button: "See who decides", route: null };
    return { kind: "write", nodes: [you, { label: w.name, sub: t, role: "decides" }], head: `${w.name} decides there.`, button: `Write to ${firstName(w.name)}`, route: null, record: true };
  }
  if (w.kind === "holder" && w.name)
    return {
      kind: "held",
      nodes: [you, { label: w.name, sub: `${w.now ? "Holds" : "Held"} ${w.fn && w.fn !== "Other" ? `their ${w.fn} seat` : "a seat there"}`, role: "via" }, { label: "Who decides", sub: null, role: "decides" }],
      head: w.now ? `${w.name} works there now.` : `${w.name} held a seat there.`,
      button: w.now || w.undated ? peerAct(firstName(w.name), false) : `Ask ${firstName(w.name)}`,
      route: null,
      record: true,
      ...(w.now || w.undated ? { catchUp: true as const } : {}),
    };
  return null;
}

/** The one way in: the person, why them, and the button. */
export function wayInTo(x: RecordInput): DayWay {
  const r = routeWay(x.name, x.ways ?? null, x.me.function ?? null);
  // The routes named no one: what the company's own record says, before "find out who decides".
  if (r.kind === "find" || r.kind === "held") {
    const own = recordWay(x);
    if (own && (r.kind === "find" || own.kind === "write")) return own;
  }
  return r;
}
/**
 * The way to the client itself: the same rule without the fractionals in a seat there now. Home's plan asks a client for a reply,
 * so at a company where the way in is a hello to a fellow fractional, its note goes to whoever decides, or can bring them in.
 */
export function clientWay(x: RecordInput): DayWay {
  return wayInTo(x.ways ? { ...x, ways: { ...x.ways, routes: x.ways.routes.filter((r) => !catchUpRoute(r)) } } : x);
}

/* ---------- the next step ---------- */

export interface NextStep {
  key: "open" | "add" | "write" | "ask" | "find" | "nudge" | "answer" | "reply" | "follow" | "sign" | "none";
  /** The button, two to four words. "" for none. */
  label: string;
  /** The day it is due (YYYY-MM-DD), and how many days late it is. */
  due: string | null;
  late: number;
}
const NONE: NextStep = { key: "none", label: "", due: null, late: 0 };

/** The ask as the one next step reads it (lib/dealNext.ts). */
const askFact = (a: AskState): NextFacts["intro"] => ({ by: firstName(a.who), state: a.waiting ? "answered" : a.state === "answered" ? "back" : a.state === "made" ? "yes" : "asked" });

/** One step for the company: what the member does next, whatever page they are on. A deal's own step is lib/dealNext.ts's. */
export function nextStepOf(x: { name: string | null; status: CompanyStatus; way: DayWay; deal?: PipelineRec | null; today: string; lastOut?: string | null }): NextStep {
  if (x.status.key === "none") return x.name ? { ...NONE, key: "add", label: "Add to pipeline" } : { ...NONE, key: "open", label: "Open the company" };
  const deal = x.deal ?? null;
  const ask = x.status.ask;
  // Nothing out yet (or the introduction was made and the first note is theirs to write): the way in's own button.
  if (x.status.key === "reach" && (!ask || ask.state === "made")) return { key: x.way.catchUp ? "write" : x.way.kind === "intro" || x.way.kind === "held" ? "ask" : x.way.kind === "find" ? "find" : x.way.kind === "locked" ? "open" : "write", label: x.way.button, due: null, late: 0 };
  if (!isOpen(x.status.key)) return NONE;
  const n = dealNext({ ...(deal ? factsOf(deal, { lastOut: x.lastOut, today: x.today }) : {}), stage: x.status.key, ...(ask ? { intro: askFact(ask) } : {}) });
  return {
    key: n.key === "nudge" ? (ask?.state === "asked" ? "nudge" : "follow") : n.key === "answer" || n.key === "reply" || n.key === "sign" ? n.key : "follow",
    label: n.button ?? "Follow up",
    due: deal?.due ?? null,
    late: deal && isLate(deal, x.today) ? nextOf(deal, x.today).late : 0,
  };
}

/* ---------- the record ---------- */

export interface CompanyRecord {
  id: string;
  name: string | null;
  status: CompanyStatus;
  reason: { line: string; signal: string } | null;
  wayIn: DayWay;
  /** Where `wayIn` is a fractional in their seat there: the way to the client itself. Only for Home's plan, which asks for it. */
  client?: DayWay;
  nextStep: NextStep;
}
/** Why now, in one sentence, with its signal's age. Null with no signal and no open role on file. */
export function reasonOf(x: Pick<RecordInput, "name" | "called" | "rec" | "row" | "me" | "today">, open: Move["open"] = null): CompanyRecord["reason"] {
  if (!open && !(x.row && (x.row.sigs?.length || x.row.lines.length))) return null;
  const row = x.row ?? { sigs: [], kinds: [], lines: [] };
  return { line: factOf(x.name ?? x.called ?? null, x.rec ?? null, row, open, x.me.function ?? null), signal: signalWords(row, open, x.today) };
}
export function companyRecord(x: RecordInput, open: Move["open"] = null, lastOut: string | null = null): CompanyRecord {
  const status = statusOf(x.deal ?? null, x.ask ?? null, x.today);
  const way = wayInTo(x);
  return { id: x.id, name: x.name, status, reason: reasonOf(x, open), wayIn: way, nextStep: nextStepOf({ name: x.name, status, way, deal: x.deal ?? null, today: x.today, lastOut }) };
}
