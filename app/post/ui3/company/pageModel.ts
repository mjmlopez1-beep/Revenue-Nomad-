/**
 * The company page's own rules (owner, Dec 22, 2026: "Company page don't do tabs. Clean up what's on the page but keep it
 * one scroll"), pure, so a check reads them without a page. Status, person and next step come from the company record
 * (lib/company/record.ts) and are never worked out here:
 *
 *   topOf          the top card's words and its one button, for every stage and a locked company
 *   chainOf        You > person > decision maker, as names under circles
 *   peopleRows     one list of everyone, once each: who decides, who can introduce them, fractionals now and before
 *   timelineOf     one history: deal steps, signals, seats, newest first
 *   factOrder      the facts on file, then the ones to add
 *   sectionFor     where an old tab, anchor or focus lands on the one scroll
 */
import type { CompanyRecord } from "@/lib/company/record";
import { dayAt } from "@/lib/localDay";
import { agoWords, firstName } from "@/lib/company/record";
import type { DayNode, DayWay } from "@/lib/dayTypes";
import { metFirst, wayLine, youKnowFirst } from "@/lib/paths/ties";
import type { RouteView } from "@/lib/paths/types";
import { dealNext, factsOf, stepCard, type NextKey } from "@/lib/dealNext";
import { LINE, STAGE_WORDS, isOpen, shortDay, type PipelineRec, type Stage } from "@/lib/pipeline";
import type { Cell, ClientMark } from "@/lib/tableTypes";
import { addWords } from "../coActs";
import { nameKey, seatDates, type CoPerson, type SeatLine, peerLine } from "../coIntel";

/** Rows a list shows before "See all N". */
export const PEOPLE_SHOWN = 5;
export const HISTORY_SHOWN = 4;
export const FACTS_SHOWN = 7;
export const ROLES_SHOWN = 2;

/** A list's first rows, and all of it when "See all" would hide only one. `keep`: a row that shows wherever it is. */
export const firstOf = <T,>(xs: readonly T[], n: number, keep = -1): T[] => (xs.length <= n + 1 ? [...xs] : xs.filter((_, k) => k < n || k === keep));

/* ---------- where an old address lands ---------- */

export const SECTIONS = ["top", "why", "fit", "people", "facts", "notes"] as const;
export type SectionKey = (typeof SECTIONS)[number];
export const sectionId = (k: SectionKey) => `co-${k}`;
/** Every old tab, anchor and card of the page, and the section that holds it now. */
const OLD: Record<string, SectionKey> = {
  overview: "facts", details: "facts", record: "facts", facts: "facts", panel: "facts", about: "facts", backers: "facts", funding: "facts",
  seats: "people", people: "people", ways: "people", way: "people", email: "people", who: "people",
  roles: "why", evidence: "why", need: "why", why: "why",
  fit: "fit", ideal: "fit", proof: "fit",
  notes: "notes", activity: "notes", history: "notes",
  deal: "top", stage: "top", day1: "top", draft: "top", top: "top", gates: "top",
};
/** "#co-tab-seats", "#co-record", "#evidence", "seats": the section that holds it now, or null for one the page never had. */
export function sectionFor(anchor: string | null | undefined): SectionKey | null {
  const k = String(anchor ?? "").replace(/^#/, "").replace(/^co-(tab-)?/, "").replace(/-h$/, "").toLowerCase();
  return Object.prototype.hasOwnProperty.call(OLD, k) ? OLD[k] : null;
}

/* ---------- the top card ---------- */

/** Steps with words of their own on the deal. */
const OWN_STEPS = new Set<NextKey>(["call", "log", "again", "signed", "moved"]);
export type TopAct =
  /** Its own page on Pipeline, where the step is. */
  | "deal"
  /** Unlock the company, with its price on the button. */
  | "unlock"
  | "add"
  /** The way in's own note or ask, or a search for who decides. */
  | "way"
  | "nudge"
  | "answer"
  | "follow"
  /** The client signed: the member's own signature. */
  | "sign"
  /** Won: the terms and the member's seat. */
  | "terms"
  | "reopen"
  /** Their client: Money, at that client. */
  | "money"
  /** Nothing to tap. */
  | "none";
export interface TopCard {
  tab: string;
  head: string;
  act: TopAct;
  button: string;
  /** Not now: closes a target ("close"), or moves the next step a few days on ("later"). Null: nothing to put off. */
  notNow: "close" | "later" | null;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Where a client of theirs is said to be one: no deal there, or one that is over. */
const CLIENT_AT: ReadonlySet<Stage | "none"> = new Set(["none", "won", "lost", "notnow", "quiet"]);
/** The top card says they are a client of theirs, so no other card on the page says it again. */
export const saysClient = (key: Stage | "none", client: Pick<ClientMark, "current"> | null | undefined): boolean => key === "won" || (!!client?.current && CLIENT_AT.has(key));

/** The top card for a company, from its record and its deal. `today`: the member's own day. */
export function topOf(x: { name: string | null; locked: boolean; /** Nothing is on file there (CompanyRec.empty): its card never promises who decides. */ empty?: boolean; record: Pick<CompanyRecord, "status" | "wayIn" | "nextStep">; deal: PipelineRec | null; /** Their client now (Me.clients). */ client?: Pick<ClientMark, "current" | "words" | "money"> | null; today?: string; /** Me.pipeStart. */ pipe?: boolean; daysSince: (iso: string) => number }): TopCard {
  const who = x.name ?? "This company";
  const { status, wayIn, nextStep } = x.record;
  if (x.locked) return { tab: "Locked", head: x.name ? (x.empty ? `Open ${x.name} to add what you know.` : `Open ${x.name} to see who decides.`) : "Open this company to see its name.", act: "unlock", button: "", notNow: null };
  const deal = x.deal;
  // Their client now, on Money or by a seat: never a target to add, or a deal to open again. A deal that is open is the next piece of work there.
  if (x.client?.current && saysClient(status.key, x.client)) {
    const since = x.client.words.match(/ since (.+)$/)?.[1];
    const won = status.key === "won" && !x.client.money ? (deal?.seat ? "See the terms" : deal?.won ? "Add your seat" : "Add the terms") : null;
    return { tab: "Your client", head: since ? `${who} has been your client since ${since}.` : `${who} is your client.`, act: won ? "terms" : x.client.money ? "money" : "none", button: won ?? (x.client.money ? "Open in Money" : ""), notNow: null };
  }
  if (status.key === "none") return { tab: "Not a target yet", head: `Add ${who} to your ${x.pipe ? "pipeline" : "targets"}.`, act: "add", button: addWords(x.pipe).add, notNow: null };
  if (status.key === "won") return { tab: "Your client", head: `${who} is your client.`, act: "terms", button: deal?.seat ? "See the terms" : deal?.won ? "Add your seat" : "Add the terms", notNow: null };
  if (status.key === "lost" || status.key === "notnow" || status.key === "quiet") {
    const on = status.at ? ` on ${shortDay(dayAt(status.at))}` : "";
    const head = status.key === "lost" ? `You lost ${who}${on}.` : status.key === "notnow" ? `You said not now to ${who}${on}.` : `${who} went quiet${on}.`;
    // The day the member set to check back is here: said before what happened last.
    if (deal?.backOn && !deal.never && x.today && deal.backOn <= x.today) return { tab: STAGE_WORDS[status.key], head: `Check back with ${who}.`, act: "reopen", button: "Reopen it", notNow: null };
    return { tab: STAGE_WORDS[status.key], head, act: "reopen", button: "Reopen it", notNow: null };
  }
  if (status.key === "reach" && !status.ask) return { tab: "Next step", head: wayIn.head, act: "way", button: nextStep.label, notNow: "close" };
  const button = nextStep.label;
  if (nextStep.key === "sign") return { tab: "Next step", head: `${who} signed your ${deal?.paper?.kind ?? "proposal"}.`, act: "sign", button, notNow: "later" };
  // The intro they asked for is the last thing that happened: the record's own line, as a sentence.
  if (status.ask) {
    const line = status.line.replace(/^Asked /, "You asked ").replace(", ", " ");
    return { tab: "Next step", head: `${line}.`, act: nextStep.key === "answer" ? "answer" : nextStep.key === "nudge" ? "nudge" : status.key === "reach" && nextStep.key !== "follow" ? "way" : "follow", button, notNow: status.key === "reach" ? "close" : "later" };
  }
  // A step of its own on the deal (a call, a yes, a start month that passed): the sentence Pipeline says.
  const facts = deal && x.today && isOpen(deal.stage) ? factsOf(deal, { today: x.today }) : null;
  const step = facts ? dealNext(facts).key : null;
  if (facts && step && OWN_STEPS.has(step)) return { tab: "Next step", head: stepCard(facts, x.name).title, act: step === "again" ? "follow" : "deal", button: step === "again" ? button : step === "log" ? "Log the call" : "Open the deal", notNow: step === "call" ? null : "later" };
  // Someone else there answered: the meeting and the proposal are with the company, not with the one first written to.
  const to = deal?.to.name && !deal.other ? firstName(deal.to.name) : null;
  const at = status.at ? agoWords(x.daysSince(status.at)) : null;
  const when = at ? ` ${at}` : "";
  const head =
    status.key === "sent"
      ? `You wrote to ${to ?? who}${when}.`
      : status.key === "replied"
        ? deal?.other
          ? `Someone at ${who} wrote back${when}.`
          : `${to ?? who} replied${when}.`
        : status.key === "meeting"
          ? `You are meeting ${to ?? who}.`
          : `Your proposal is with ${to ?? who}.`;
  return { tab: "Next step", head: cap(head), act: "follow", button, notNow: "later" };
}

/** The stage strip: the six stages, the ones behind, and where the company is. Null for one not in the pipeline. */
export function stagesOf(key: Stage | "none"): { key: Stage; word: string; at: "past" | "on" | "next" }[] | null {
  const k = LINE.indexOf(key as Stage);
  if (k < 0) return null;
  return LINE.map((s, n) => ({ key: s, word: STAGE_WORDS[s], at: n < k ? "past" : n === k ? "on" : "next" }));
}

/**
 * You > person > decision maker. Once the note is out the person is the one it went to: a way in nobody took is not said
 * over a live deal (audit finding 15).
 */
export function chainOf(way: Pick<DayWay, "nodes">, status: Pick<CompanyRecord["status"], "key" | "ask">, to: PipelineRec["to"] | null): DayNode[] {
  const nodes = way.nodes;
  if (status.key === "none" || status.key === "reach" || status.ask || !to?.name) return nodes;
  const at = nodes.findIndex((n) => nameKey(n.label) === nameKey(to.name));
  // Written to the person in between: they still lead to who decides. Straight to who decides: nobody is in between.
  if (at > 0 && at < nodes.length - 1) return nodes;
  if (at > 0) return [nodes[0], nodes[at]];
  return [{ label: "You", sub: null, role: "you" }, { label: to.name, sub: to.role ?? null, role: "decides" }];
}

/* ---------- people: one list, once each ---------- */

export interface PageRow {
  key: string;
  /** "person": on file there, or the member's own contact there. "via": can introduce them, works elsewhere. "seat": a fractional there now or before. */
  kind: "person" | "via" | "seat";
  name: string | null;
  label: string;
  /** One line: why they matter. */
  why: string;
  x: CoPerson | null;
  seat: SeatLine | null;
  /** The route that goes through them, for "Ask Priya". */
  route: string | null;
  /** They hold a seat there now: "Catch up with Robin", never "Ask Robin". */
  catchUp?: true;
  /** With `catchUp`: the member has been in touch with them ("Catch up with"), else "Say hello to". */
  met?: boolean;
}
const first = (n: string) => n.trim().split(/\s+/)[0] || n;
const shortDates = (s: SeatLine) => (s.active ? "there now" : seatDates(s) ?? "before");
/** "$9500" as "$9,500 a month"; anything typed in words stays as it is. */
export const rateWords = (v: string): string => (/^\$?[\d,]+$/.test(v) ? `$${Number(v.replace(/[$,]/g, "")).toLocaleString("en-US")} a month` : v);
/** "Fractional VP Sales, Mar 2025 to Nov 2026, $9,500 a month": the seat facts on the row, the rate only where the plan shows it. */
export function seatLineWords(s: SeatLine, more: number, named = true): string {
  const rate = s.e.cells.rate;
  const r = rate?.s === "value" && rate.v ? rateWords(rate.v) : null;
  // A row that is called by the seat ("Their former Fractional CFO") does not say the seat again.
  return [named ? (s.role || s.fn ? s.what : "Fractional seat") : null, shortDates(s), r, s.unconfirmed ? "unconfirmed" : null, more ? `${more} more ${more === 1 ? "seat" : "seats"}` : null].filter(Boolean).join(", ");
}

export interface PeopleIn {
  /** Everyone at the company the member can see a row for, leaders first (coIntel.ts coPeople, leadersFirst). */
  all: readonly CoPerson[];
  /** Who most likely decides on this hire (coIntel.ts hiringManager). */
  decides: CoPerson | null;
  seats: readonly SeatLine[];
  routes: readonly RouteView[];
  /** The record's way in: its person comes first among those who can introduce them. */
  way: Pick<DayWay, "nodes" | "route">;
  /** Who the open or won deal is with, once something went out. */
  with?: { name?: string | null; role?: string | null } | null;
  hidden: boolean;
}
/** Everyone, once each: a name on two of the page's lists is one row with both reasons. */
export function peopleRows(x: PeopleIn): PageRow[] {
  const out: PageRow[] = [];
  const by = new Map<string, PageRow>();
  const put = (r: PageRow) => {
    out.push(r);
    if (r.name) by.set(nameKey(r.name), r);
  };
  const personOf = (p: CoPerson): PageRow => {
    const locked = !p.name;
    const title = p.title ?? p.rel;
    const why = locked
      ? x.hidden
        ? "Opens with the company"
        : "Name and title: 1 credit opens both"
      : p === x.decides
        ? `${title ? `${title}, ` : ""}decides on this hire`
        : p.k
          ? [title, p.k.why || "you know them"].filter(Boolean).join(", ")
          : (title ?? "On file");
    return { key: p.key, kind: "person", name: p.name, label: p.name ?? `${p.rel ?? (p.leader ? "A leader" : "Someone")} there`, why: cap(why), x: p, seat: null, route: null };
  };
  if (x.decides) put(personOf(x.decides));
  for (const p of x.all) if (p !== x.decides && p.leader && !(p.name && by.has(nameKey(p.name)))) put(personOf(p));

  // Who the deal is with, when the record has nobody by that name: named on the top card, so never "nobody" here.
  const w = x.with;
  if (w?.name && !by.has(nameKey(w.name)) && !x.all.some((p) => p.name && nameKey(p.name) === nameKey(w.name!))) put({ key: `d:${nameKey(w.name)}`, kind: "via", name: w.name, label: w.name, why: [w.role, "your contact on this deal"].filter(Boolean).map((v, k) => (k ? v : cap(v as string))).join(", "), x: null, seat: null, route: null });

  // Who can introduce them: the route's first person, when someone stands in between.
  const via = x.routes.filter((r) => r.between > 0 && r.nodes[1] && !r.nodes[1].locked && !r.nodes[1].company);
  via.sort((a, b) => Number(b.id === x.way.route) - Number(a.id === x.way.route));
  const seatNames = new Set(x.seats.flatMap((s) => (s.name ? [nameKey(s.name)] : [])));
  const there = new Map(x.all.flatMap((p) => (p.name ? [[nameKey(p.name), p] as const] : [])));
  const routeOf = new Map<string, RouteView>();
  for (const r of via) if (!routeOf.has(nameKey(r.nodes[1].label))) routeOf.set(nameKey(r.nodes[1].label), r);
  const rank = (s: SeatLine) => (s.active ? 0 : 2) + (s.name ? 0 : 1);
  const seats = x.seats.filter((s) => !s.you && s.holder !== "nobody").map((s, n) => ({ s, n })).sort((a, b) => rank(a.s) - rank(b.s) || a.n - b.n).map((y) => y.s);
  const metOf = (k: string | null) => !!k && !!routeOf.get(k) && metFirst(routeOf.get(k)!);
  const putSeats = (some: readonly SeatLine[], known = false) => {
    for (const s of some) {
      const k = s.name ? nameKey(s.name) : null;
      const had = k ? by.get(k) : null;
      if (had) {
        if (!had.seat) {
          had.seat = s;
          if (peerLine(s)) Object.assign(had, { catchUp: true, met: metOf(k) });
          had.why = `${had.why}, ${seatLineWords(s, 0)}`;
        }
        continue;
      }
      const more = k ? seats.filter((o) => o !== s && o.name && nameKey(o.name) === k).length : 0;
      const role = s.role || s.fn ? s.what : "fractional";
      put({ key: `s:${s.id}`, kind: "seat", name: s.name, label: s.name ?? (s.holder === "hidden" ? "A fractional, name hidden" : `Their ${s.active ? "current" : "former"} ${role}`), why: `${known && (!s.active || metOf(k)) ? "You know them. " : ""}${cap(seatLineWords(s, more, !!s.name || s.holder === "hidden"))}`, x: null, seat: s, route: k ? routeOf.get(k)?.id ?? null : null, ...(peerLine(s) ? { catchUp: true as const, met: metOf(k) } : {}) });
    }
  };
  // A seat holder the member knows themself comes before anyone who only leads to them.
  putSeats(seats.filter((s) => s.name && ((r) => !!r && youKnowFirst(r))(routeOf.get(nameKey(s.name)))), true);
  for (const [k, r] of routeOf) {
    const had = by.get(k);
    if (had) {
      had.route ??= r.id;
      continue;
    }
    // A fractional who held a seat there is said by their seat, below; the ask is on that row.
    if (seatNames.has(k)) continue;
    const n = r.nodes[1];
    put({ key: `v:${k}`, kind: "via", name: n.label, label: n.label, // Names the next person on the route only, and says "knows" only on evidence (lib/paths/ties.ts).
      why: r.src === "fellow" ? n.sub ?? "A fellow fractional" : wayLine(r).replace(/\.$/, ""), x: there.get(k) ?? null, seat: null, route: r.id });
  }

  // Someone the member knows there who does not decide.
  for (const p of x.all) if (!p.leader && p !== x.decides && p.k && !(p.name && by.has(nameKey(p.name)))) put(personOf(p));

  // Fractionals there now, then before: one row a person, their other seats counted on it.
  putSeats(seats);

  for (const p of x.all) if (!out.some((r) => r.x === p) && !(p.name && by.has(nameKey(p.name)))) put(personOf(p));
  return out;
}
/** "4 people to know at Northwind Labs." */
export const peopleHead = (n: number, name: string | null, hidden: boolean): string => {
  const at = name ?? "this company";
  if (!n) return `Nobody is on file at ${at} yet.`;
  return hidden ? `${n} ${n === 1 ? "person opens" : "people open"} with the company.` : `${n} ${n === 1 ? "person" : "people"} to know at ${at}.`;
};

/* ---------- facts ---------- */

/** The facts, the ones on file first in their own order, then the missing ones; the first screen always shows two to add. */
export function factOrder(keys: readonly string[], cells: Record<string, Cell | undefined>): { all: string[]; on: number; first: string[] } {
  const rows = keys.filter((k) => cells[k]);
  const has = rows.filter((k) => cells[k]!.s !== "empty");
  const none = rows.filter((k) => cells[k]!.s === "empty");
  const all = [...has, ...none];
  if (all.length <= FACTS_SHOWN + 1) return { all, on: has.length, first: all };
  const add = none.slice(0, Math.max(2, FACTS_SHOWN - has.length));
  return { all, on: has.length, first: [...has.slice(0, FACTS_SHOWN - add.length), ...add] };
}

/* ---------- one history ---------- */

export interface HistoryItem {
  /** YYYY-MM-DD, or YYYY-MM for a month alone. */
  at: string;
  /** For the order inside a day (an ISO time, else the day). */
  sort: string;
  text: string;
}
/** The deal log's words as the member reads them: "Target: you added it from a list" is "You added Northwind Labs". */
export function logWords(text: string, name: string | null): string {
  const co = name ?? "this company";
  const t = text.replace(/\.$/, "");
  const how = /(\s\([^)]*\))$/.exec(t)?.[1] ?? "";
  const said = how ? t.slice(0, -how.length) : t;
  const WORDS: [RegExp, string][] = [
    [/^Target: you added it/, `You added ${co}`],
    [/^Target: you chose a route in|^Chose a route in/, `You picked your way into ${co}`],
    [/^Target: a peer referred this to you/, `A fractional referred ${co} to you`],
    [/^Target$/, `You moved ${co} back to Target`],
    [/^Sent through an intro$/, "You asked for an intro"],
    [/^Sent (?=by|on)/, "You wrote "],
    [/^Followed up$/, "You followed up"],
    [/^Meeting$/, "Meeting on file"],
    [/^(You )?moved it (back )?to /i, `You moved ${co} $2to `],
    [/^Won$/, `You won ${co}`],
    [/^Marked lost$/, `You marked ${co} lost`],
    [/^Marked not now$/, `You said not now to ${co}`],
    [/^Went quiet$/, `${cap(co)} went quiet`],
  ];
  const w = WORDS.find(([re]) => re.test(said));
  return `${w ? said.replace(w[0], w[1]).replace(/^(You added .+?) from (a list|your Crystal Ball)$/, "$1") : cap(said)}${how}`;
}
const words = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Newest first; the same thing said twice on one day (a posting on the seat and in Crystal Ball) is one line. */
export function mergeHistory(items: readonly HistoryItem[], today: string): HistoryItem[] {
  const seen = new Set<string>();
  return items
    .filter((x) => /^\d{4}-\d{2}/.test(x.at) && x.at.slice(0, 7) <= today.slice(0, 7))
    .slice()
    .sort((a, b) => b.sort.localeCompare(a.sort))
    .filter((x) => {
      const k = `${x.at}|${words(x.text)}`;
      return seen.has(k) ? false : (seen.add(k), true);
    });
}
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Today", "Dec 18", "Jun 2025": a day this year by its day, anything older or known by its month alone by its month. */
export function historyDay(at: string, today: string): string {
  if (at === today) return "Today";
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(at);
  if (!m) return "";
  const mon = MON[Number(m[2]) - 1] ?? "";
  return m[3] && (m[1] === today.slice(0, 4) || Date.parse(today) - Date.parse(at) < 200 * 86_400_000) ? `${mon} ${Number(m[3])}` : `${mon} ${m[1]}`;
}
/** The card's headline: the last thing that happened, as a sentence. */
export const historyHead = (items: readonly HistoryItem[], today: string, name: string | null): string => {
  const x = items[0];
  if (!x) return `Nothing has happened at ${name ?? "this company"} yet.`;
  const d = historyDay(x.at, today);
  return `${x.text}${d === "Today" ? " today" : /\d{4}$/.test(d) ? ` in ${d}` : ` on ${d}`}.`;
};

/* ---------- a client's new opening ---------- */

/**
 * At a client, an old signal is not news: the member is in. Only a role posted after they won, in the member's own function,
 * is a reason to talk again. With no posting day, or no function, nothing is claimed.
 */
export function newOpenings<R extends { day?: string | null; dayKind?: string; fn?: string | null }>(roles: readonly R[], wonAt: string | null, fn: string | null): R[] {
  const won = wonAt?.slice(0, 10);
  if (!won || !fn) return [];
  return roles.filter((r) => r.dayKind === "posted" && !!r.day && /^\d{4}-\d{2}-\d{2}/.test(r.day) && r.day.slice(0, 10) > won && r.fn === fn);
}
