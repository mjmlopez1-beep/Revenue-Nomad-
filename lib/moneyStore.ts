/**
 * Money on the server (RN_MONEY=1, on top of RN_PIPE2): one member's own record, State.money[memberId].
 *
 *   moneyFor(token)         GET /api/money: the whole of Money in one answer
 *   moneyTap(token, body)   POST /api/money: one tap inside the lock, and the page as it is after it
 *   bookIn(s, memberId)     the record itself, for a change already inside the lock (lib/moneySow/)
 *
 * What a tap does is lib/moneyBook.ts and what a page says is lib/moneyPage.ts, both pure and shared with the browser. Here is
 * only what they can't know: who is asking, which companies on file this member may see, their deals (the Pipeline) and their
 * own seats, the lock, Undo, and a tap that arrives twice.
 *
 * Private: read from the member's own session and from nowhere else. A client typed here is never added to the exchange, and
 * linked to a company on file only when the member can see that company already, so a name typed here never says what is locked.
 * Closing the account deletes it (purgeMember). Server only.
 */
import { createHash, randomBytes } from "crypto";
import { hostOf } from "./companyDirectory";
import { peek } from "./cow";
import { localDay } from "./localDay";
import { monthOf, monthsApart, plusDays, plusMonths } from "./money";
import { applyMoney, sameName, type MoneyCtx } from "./moneyBook";
import { freshDrafts, sweepDrafts } from "./moneyDrafts";
import { lookAt } from "./moneyLook";
import { moneyPage } from "./moneyPage";
import { renewalPlan } from "./moneyPlan";
import { moneySowOn } from "./moneySow/flag";
import { sowState } from "./moneySow/reads";
import type { BookClient, BookTerm, MoneyAnswer, MoneyBook, MoneyOp, MoneyPage, MoneySource, MoneyTap, SourceClient, SourceDeal, SowState, Suggestion, TermInput } from "./moneyTypes";
import { LOCKED, NO, SAY, START, planNote } from "./moneyWords";
import { plainNote } from "./moveNote";
import * as P from "./pipeline";
import { parseRate } from "./rates";
import { companyKey } from "./scan/clean";
import { goingNow } from "./seatNow";
import { seatTitle } from "./seatTitle";
import { loadSeed, loadState, memberByToken, tableInternals as T, zoneOf, type Member, type Seed, type State } from "./table";

/**
 * Waiting for the owner's yes: a deal that passed its month twice is out of Best case until "Still real". `true` turns it on;
 * the pages and the words are ready (lib/moneyPage.ts).
 */
const LEAVE_OUT_SLIPPED = false;
/** How long a tap can be taken back, and how many are kept for it. */
const UNDO_MS = 10 * 60_000;
const TAPS_KEPT = 20;
/** The very same request with no key of its own, sent again this soon, is a double tap. */
const TWICE_MS = 60_000;
/** Suggestions said not to be clients: the newest this many. */
const NOT_KEPT = 500;

/** What reading SOWs adds to the page. Nothing while RN_MONEY_SOW is off. */
const sowOf = (s: State, memberId: string, nowMs: number): SowState | undefined => (moneySowOn() ? sowState(s, memberId, nowMs) : undefined);

/** The member's own record, made when they have none. Only inside a change. */
export const bookIn = (s: State, memberId: string): MoneyBook => ((s.money ??= {})[memberId] ??= { clients: [] });
const plainCopy = <V>(v: V): V => JSON.parse(JSON.stringify(v)) as V;
const plain = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const omit = <V extends object, K extends string>(v: V, ...keys: K[]): Omit<V, K> => {
  const out = { ...v } as Record<string, unknown>;
  for (const k of keys) delete out[k];
  return out as Omit<V, K>;
};

/* ---------- what Merlin has on file, as this member may see it ---------- */

interface OnFile {
  name: string;
  site?: string;
  /** Its public id. */
  company: string;
  hidden?: true;
}
/** One of the member's own seats that is going now. */
interface Seat {
  id: string;
  companyId: string;
  start: string;
  line: string;
  term: TermInput | null;
  shared: boolean;
}
interface Merlin {
  /** A company as this member sees it: a locked one keeps its page and shows no name. Null: not on file. */
  face(companyId: string): OnFile | null;
  /** The company on file with this website, or this name, when the member can see it. */
  find(name: string | undefined, site: string | undefined): string | null;
  /** The company behind a public id, when the member can see it. */
  open(company: unknown): string | null;
  seats: Seat[];
}

/** What their own seat pays, as a form would send it: only what is on file. A range is not a price, so only its kind is taken. */
function seatPay(rate: string | null, pricing: string | null, hoursAWeek: number, start: string | null): { term: TermInput | null; shared: boolean } {
  const from = start && /^\d{4}-\d{2}/.test(start) ? { start: start.slice(0, 7) } : {};
  const r = rate ? parseRate(rate, pricing) : null;
  const dollars = r?.ok && r.high === null && !/[€£]/.test(rate!) ? r.amount : null;
  const unit = r?.ok ? r.unit : pricing === "Hourly" ? "hour" : pricing === "Monthly retainer" ? "month" : pricing === "Project fee" ? "project" : null;
  if (!unit) return { term: null, shared: false };
  if (unit === "hour") return { term: { kind: "hourly", ...(dollars ? { amount: dollars } : {}), ...(hoursAWeek > 0 ? { hours: Math.round((hoursAWeek * 52) / 12) } : {}), ...from }, shared: !!dollars };
  if (unit === "project") return { term: { kind: "project", ...(dollars ? { amount: dollars } : {}), ...from }, shared: !!dollars };
  const month = !dollars || unit === "day" ? null : unit === "year" ? Math.round(dollars / 12) : unit === "week" ? Math.round((dollars * 52) / 12) : dollars;
  return { term: { kind: "retainer", ...(month ? { amount: month } : {}), ...from }, shared: !!month };
}

/** Read from the served state, whose graph and lists are made once and kept: never from inside a change. */
function merlinFor(seed: Seed, s: State, me: Member): Merlin {
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const tracks = T.tracksOf(seed, s);
  const faces = new Map<string, OnFile | null>();
  const face = (id: string): OnFile | null => {
    let f = faces.get(id);
    if (f === undefined) {
      const c = g.companies.get(id);
      if (!c) f = null;
      else if (T.identityHidden(g, s, idx, tracks, me, id)) f = { name: LOCKED, company: T.pubId(id), hidden: true };
      else {
        const site = hostOf(T.live(c, s, "website") ?? "");
        f = { name: c.name, company: T.pubId(id), ...(site ? { site } : {}) };
      }
      faces.set(id, f);
    }
    return f;
  };
  const seats: Seat[] = [];
  for (const id of T.memberSeatIds(g, s, me.id)) {
    const e = g.engagements.get(id);
    if (!e || !g.companies.has(e.companyId)) continue;
    // On file for everyone, or added by this member and still waiting for a check.
    const read = (field: string) => ((v) => (v && (v.status === "live" || v.by === me.id) ? v.value : null))(T.valueOf(e, s, field));
    const start = read("start");
    if (!goingNow(read("status"), start, read("end"))) continue;
    seats.push({ id: `seat:${T.pubId(id)}`, companyId: e.companyId, start: start ?? "", line: seatTitle(read("role"), read("function")), ...seatPay(read("rate"), read("pricing"), Number(read("hours")) || 0, start) });
  }
  seats.sort((a, b) => b.start.localeCompare(a.start) || a.id.localeCompare(b.id));
  return {
    face,
    find(name, site) {
      const on = T.sitesAndNames(seed, s);
      const key = name && name !== LOCKED ? companyKey(name) : "";
      const named = key ? on.name.get(key) : undefined;
      const theirs = named && face(named)?.site;
      // The same name with another website is another company.
      const id = (site && (on.site.get(site) ?? on.host.get(site))) || (named && !(site && theirs && theirs !== site) ? named : null);
      return id && !face(id)?.hidden ? id : null;
    },
    open(company) {
      const id = typeof company === "string" ? T.companyOf(g, company) : null;
      return id && T.pubId(id) === company && !face(id)?.hidden ? id : null;
    },
    seats,
  };
}

/* ---------- what a page is worked out from ---------- */

/** A suggestion, with what it stands for on file. */
interface Offer extends Suggestion {
  companyId: string;
  seatId?: string;
}
interface Here {
  book: MoneyBook;
  entries: readonly P.PipelineEntry[];
  merlin: Merlin;
  zone: string;
  today: string;
  nowMs: number;
  sow?: SowState;
}
/** The month it was on their calendar. Only a day on a month's edge has to ask the zone. */
function monthAt(iso: string, zone: string): string {
  const ms = Date.parse(iso);
  const [a, b] = [-14, 14].map((h) => new Date(ms + h * 3_600_000).toISOString().slice(0, 7));
  return a === b ? a : monthOf(localDay(ms, zone));
}
/** An agreement that came with a deal is named after it. */
const dealOf = (termId: string): string => (termId.startsWith("mt_") ? termId.slice(3) : "");

/** Won, as a form would send it: a project's price, an hour's, or a month's with the steps its proposal had. */
function wonPay(e: P.PipelineEntry): TermInput | null {
  const w = e.won;
  const start = w?.start ?? e.start ?? null;
  const from = start ? { start } : {};
  if (e.once) return { kind: "project", amount: e.once, ...from };
  if (w?.pricing === "hourly") return { kind: "hourly", amount: w.rate, ...(w.hours ? { hours: Math.round((w.hours * 52) / 12) } : {}), ...from, ...(w.months ? { months: w.months } : {}) };
  const amount = w?.rate ?? e.value?.amount;
  if (!amount) return null;
  const months = w?.months ?? e.months ?? null;
  const steps = start && w?.schedule ? w.schedule.filter((x) => x.from > 1).map((x) => ({ from: plusMonths(start, x.from - 1), amount: x.amount })) : [];
  // Ongoing only when they were asked: the start month and the length are asked together. Otherwise the form asks.
  return { kind: "retainer", amount, ...from, ...(months ? { months } : e.start ? { months: null } : {}), ...(steps.length ? { steps } : {}) };
}

/** The client on file for a company: its page first, then its website, then its name when neither says otherwise (lib/moneyBook.ts findClient, for many at once). */
function finder(clients: readonly SourceClient[]): (v: OnFile) => SourceClient | undefined {
  const [pages, sites, names] = [new Map<string, SourceClient>(), new Map<string, SourceClient>(), new Map<string, SourceClient>()];
  for (const c of [...clients].reverse()) {
    if (c.company) pages.set(c.company, c);
    if (c.site) sites.set(c.site, c);
    if (c.name !== LOCKED) names.set(sameName(c.name), c);
  }
  const apart = (a: string | undefined, b: string | undefined) => !!a && !!b && a !== b;
  return (v) => {
    const page = pages.get(v.company);
    if (page || v.hidden) return page;
    const site = v.site ? sites.get(v.site) : undefined;
    if (site && !apart(site.company, v.company)) return site;
    const name = names.get(sameName(v.name));
    return name && !apart(name.company, v.company) && !apart(name.site, v.site) ? name : undefined;
  };
}

/** A deal as Money counts it: its price, the month work starts and for how long, as the member last set them. */
function dealFrom(e: P.PipelineEntry, merlin: Merlin, clientAt: (v: OnFile) => SourceClient | undefined, today: string): SourceDeal | null {
  const face = merlin.face(e.companyId);
  if (!face) return null;
  const c = clientAt(face);
  return {
    id: e.id,
    name: face.name,
    cents: Math.round((e.once ?? e.value?.amount ?? 0) * 100),
    ...(e.once ? { once: true } : {}),
    start: e.start ?? monthOf(today),
    ...(e.start ? {} : { noStart: true as const }),
    ...(e.months && !e.once ? { months: e.months } : {}),
    ...(e.moved ? { moved: e.moved } : {}),
    // Offered to a client who pays by the month: in place of what they pay now, from its first month.
    ...(!e.once && c?.terms.some((t) => t.kind !== "project") && !lookAt(c, today).over ? { replaces: c.id } : {}),
    company: face.company,
    ...(face.site ? { site: face.site } : {}),
    ...(e.saidYes ? { saidYes: e.saidYes } : {}),
  };
}

/**
 * Everything one member's Money is worked out from, nothing internal in it but what the drafts carry (`outside` takes that off),
 * and the suggestions with what they stand for.
 *
 * An agreement that came with a deal counts only while that deal is won. Taken back in the Pipeline (Undo, or moved by hand), the
 * deal is a proposal again, and its agreement waits in the record, untouched, for the day it is won after all.
 */
function sourceOf(h: Here): { source: MoneySource; offers: Offer[] } {
  const { book, entries, merlin, today } = h;
  const deals = new Map(entries.map((e) => [e.id, e]));
  const off = (id: string | undefined): boolean => {
    const e = id ? deals.get(id) : undefined;
    return !!e && e.stage !== "won";
  };

  const clients: SourceClient[] = [];
  const taken = new Set<string>();
  for (const c of book.clients) {
    if (c.dealId) taken.add(c.dealId);
    for (const t of c.terms) taken.add(dealOf(t.id));
    const terms = c.terms.some((t) => off(dealOf(t.id))) ? c.terms.filter((t) => !off(dealOf(t.id))) : c.terms;
    if (!terms.length && c.from === "won" && (c.terms.length > 0 || off(c.dealId))) continue;
    const on = c.companyId ? merlin.face(c.companyId) : null;
    const site = c.site ?? on?.site;
    clients.push({ ...(off(c.dealId) ? omit(c, "companyId", "seatId", "dealId") : omit(c, "companyId", "seatId")), terms, name: c.name === LOCKED && on ? on.name : c.name, ...(on ? { company: on.company } : {}), ...(site ? { site } : {}) });
  }
  const clientAt = finder(clients);

  // Clients without pay: deals they won, then their own seats that are going now.
  const not = new Set(book.not);
  const offers: Offer[] = [];
  const at = new Map<string, Offer>();
  const offer = (companyId: string, f: OnFile, more: Pick<Offer, "id" | "from" | "line" | "term" | "shared" | "seatId">) => {
    const o: Offer = { client: false, face: { name: f.name, short: f.name, company: f.company, site: f.site ?? null }, companyId, ...more };
    offers.push(o);
    if (!at.has(companyId)) at.set(companyId, o);
  };
  const wonAt = (e: P.PipelineEntry) => e.dates.won ?? e.won?.at ?? "";
  for (const e of entries.filter((x) => x.stage === "won").sort((a, b) => wonAt(b).localeCompare(wonAt(a)))) {
    const face = taken.has(e.id) || not.has(e.id) || !P.wonActive(e.won, h.nowMs) ? null : merlin.face(e.companyId);
    if (!face) continue;
    // With pay since the day it was won, it is this very work, typed by hand. Won after that, it is more work with them.
    const c = clientAt(face);
    if (c?.terms.length && c.at >= wonAt(e)) continue;
    offer(e.companyId, face, { id: e.id, from: "won", line: wonAt(e) ? START.won(monthAt(wonAt(e), h.zone), today) : null, term: wonPay(e), shared: false });
  }
  for (const seat of merlin.seats) {
    const face = not.has(seat.id) ? null : merlin.face(seat.companyId);
    if (!face || clientAt(face)?.terms.length) continue;
    const had = at.get(seat.companyId);
    if (!had) offer(seat.companyId, face, { id: seat.id, from: "seat", line: seat.line, term: seat.term, shared: seat.shared, seatId: seat.id });
    else {
      // One company, one line. A deal with no price on file takes what their own seat says.
      if (!had.term && seat.term) (had.term = seat.term), (had.shared = seat.shared);
      had.seatId ??= seat.id;
    }
  }

  return {
    offers,
    source: {
      today,
      clients,
      deals: entries.flatMap((e) => (e.stage === "proposal" ? (dealFrom(e, merlin, clientAt, today) ?? []) : [])),
      goal: book.goal ?? [],
      suggestions: offers.map((o) => omit(o, "companyId", "seatId")),
      later: Object.fromEntries(Object.entries(book.later ?? {}).filter(([, day]) => day > today)),
      real: book.real ?? {},
      drafts: freshDrafts(book, h.nowMs),
      ...(h.sow ? { sow: h.sow } : {}),
      ...(LEAVE_OUT_SLIPPED ? { leaveOut: true as const } : {}),
      ...(process.env.RN_MONEY_SKY === "1" ? { sky: true as const } : {}),
    },
  };
}
/** The same with nothing internal left in it: what a page is made from and sent with. */
const outside = (x: MoneySource): MoneySource => ({ ...x, clients: x.clients.map((c) => ("companyId" in c ? (omit(c, "companyId") as SourceClient) : c)), drafts: x.drafts.map((d) => omit(d, "companyId", "key")) });

/** One member's Money as the served state has it. */
function hereOf(seed: Seed, s: State, me: Member, day: unknown, nowMs: number): Here {
  const zone = zoneOf(s, me.id);
  const sow = sowOf(s, me.id, nowMs);
  return { book: s.money?.[me.id] ?? { clients: [] }, entries: s.pipeline?.[me.id]?.entries ?? [], merlin: merlinFor(seed, s, me), zone, today: P.cleanToday(day, localDay(nowMs, zone), nowMs), nowMs, ...(sow ? { sow } : {}) };
}
/** The served state, with the lists every page reads first made ready in steps, never all at once inside a request. */
async function served(): Promise<{ seed: Seed; s: State }> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  await T.prepare(seed, s);
  return { seed, s };
}

/** GET /api/money. `today`: the day on the member's own screen. Null: signed out. */
export async function moneyFor(token: string | null, o: { today?: unknown } = {}): Promise<MoneyPage | null> {
  const { seed, s } = await served();
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const nowMs = Date.now();
  const h = hereOf(seed, s, me, o.today, nowMs);
  if (stale(h.book, nowMs)) void T.mutate((d) => sweepMoney(d, me.id, nowMs)).catch(() => {});
  return moneyPage(outside(sourceOf(h).source));
}

/* ---------- Undo ---------- */

/** What a tap changed in the member's record: each part as it was, and a print of how the tap left it. */
interface Part {
  k: string;
  was: unknown;
  now: string;
  /** A client's place in the list. */
  i?: number;
}
interface Before {
  parts: Part[];
  /** The deal it changed in the Pipeline, and that change's own Undo. */
  deal?: { id: string; at: string };
}
/** The record as separate parts, so an Undo never takes back what another tab saved. */
function partsOf(b: MoneyBook): Map<string, unknown> {
  const out = new Map<string, unknown>();
  for (const c of b.clients) out.set(`c:${c.id}`, c);
  if (b.goal?.length) out.set("goal", b.goal);
  for (const d of b.drafts ?? []) out.set(`d:${d.id}`, d);
  for (const [k, v] of Object.entries(b.later ?? {})) out.set(`l:${k}`, v);
  for (const [k, v] of Object.entries(b.real ?? {})) out.set(`r:${k}`, v);
  for (const k of b.not ?? []) out.set(`n:${k}`, true);
  return out;
}
/** The same facts read the same, whatever order they were written in. */
const sorted = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(sorted)
    : v && typeof v === "object"
      ? Object.fromEntries(
          Object.entries(v)
            .filter(([, x]) => x !== undefined)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([k, x]) => [k, sorted(x)]),
        )
      : v;
const printOf = (v: unknown): string => createHash("sha256").update(JSON.stringify(sorted(v)) ?? "").digest("base64url").slice(0, 16);

function changesOf(was: MoneyBook, now: MoneyBook): Part[] {
  const [a, b] = [partsOf(was), partsOf(now)];
  const place = new Map(was.clients.map((c, i) => [`c:${c.id}`, i]));
  const out: Part[] = [];
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const [x, y] = [a.get(k), b.get(k)];
    if (x === y || JSON.stringify(x) === JSON.stringify(y)) continue;
    out.push({ k, was: x ?? null, now: printOf(y), ...(place.has(k) ? { i: place.get(k) } : {}) });
  }
  return out;
}
function putBack(b: MoneyBook, p: Part): void {
  const id = p.k.slice(2);
  const into = <V>(o: Record<string, V> | undefined): Record<string, V> => {
    const rest = Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => k !== id));
    return p.was === null ? rest : { ...rest, [id]: p.was as V };
  };
  if (p.k === "goal") b.goal = (p.was as MoneyBook["goal"]) ?? [];
  else if (p.k.startsWith("l:")) b.later = into(b.later);
  else if (p.k.startsWith("r:")) b.real = into(b.real);
  else if (p.k.startsWith("n:")) b.not = p.was === null ? (b.not ?? []).filter((x) => x !== id) : [...(b.not ?? []), id];
  else {
    const list = (p.k.startsWith("c:") ? b.clients : (b.drafts ??= [])) as { id: string }[];
    const at = list.findIndex((x) => x.id === id);
    if (p.was === null) at >= 0 && list.splice(at, 1);
    else if (at >= 0) list[at] = p.was as { id: string };
    else list.splice(Math.min(p.i ?? list.length, list.length), 0, p.was as { id: string });
  }
}
/** Lists with nothing in them are not kept, and what has had its day goes. */
function tidied(b: MoneyBook, today: string, nowMs: number): MoneyBook {
  sweepDrafts(b, nowMs);
  if (b.later) b.later = Object.fromEntries(Object.entries(b.later).filter(([, day]) => day > today));
  if (b.not) b.not = b.not.slice(-NOT_KEPT);
  if (b.taps) b.taps = b.taps.filter((t) => nowMs - Date.parse(t.at) < UNDO_MS).slice(-TAPS_KEPT);
  for (const k of ["goal", "drafts", "not", "taps"] as const) if (!b[k]?.length) delete b[k];
  for (const k of ["later", "real"] as const) if (!Object.keys(b[k] ?? {}).length) delete b[k];
  return b;
}
/** An Undo past its minutes holds a copy of a client, and a draft past its days a client's own words. Neither is kept. */
const stale = (b: MoneyBook, nowMs: number): boolean => !!b.taps?.some((t) => t.prev && !(nowMs - Date.parse(t.at) < UNDO_MS)) || freshDrafts(b, nowMs).length !== (b.drafts?.length ?? 0);
export function sweepMoney(s: State, memberId: string, nowMs: number): boolean {
  const held = peek(s.money)?.[memberId];
  if (!held || !stale(held, nowMs)) return false;
  s.money![memberId] = tidied(plainCopy(held), "", nowMs);
  return true;
}

/* ---------- a tap ---------- */

type Done = { ok: true; say: string; id?: string; undo?: string } | { ok: false; say: string; field?: Extract<MoneyAnswer, { ok: false }>["field"] };

/** One tap on the change's own draft of the state. Refused: nothing is written. */
function tapIn(d: State, me: Member, op: MoneyOp, key: string | null, merlin: Merlin, day: unknown, nowMs: number): Done {
  const held = peek(d.money)?.[me.id];
  const book: MoneyBook = held ? plainCopy(held) : { clients: [] };
  const iso = new Date(nowMs).toISOString();
  const zone = zoneOf(d, me.id);
  const today = P.cleanToday(day, localDay(nowMs, zone), nowMs);

  // Sent twice: done once, and answered as it was the first time.
  const taps = (book.taps ?? []).filter((t) => nowMs - Date.parse(t.at) < UNDO_MS);
  const last = taps[taps.length - 1];
  const mark = key ?? `=${printOf(op)}`;
  const twice = key ? taps.find((t) => t.key === key) : last?.key === mark && nowMs - Date.parse(last.at) < TWICE_MS ? last : undefined;
  if (twice) return { ok: true, say: twice.say, ...(twice.made ? { id: twice.made } : {}), ...(twice.prev ? { undo: twice.id } : {}) };
  const save = (next: MoneyBook, t: Omit<MoneyTap, "id" | "at" | "key">): string => {
    const id = randomBytes(8).toString("hex");
    next.taps = [...(next.taps ?? []), { key: mark, id, at: iso, ...t }];
    (d.money ??= {})[me.id] = tidied(next, today, nowMs);
    return id;
  };

  if (op.op === "undo") {
    const t = taps.find((x) => x.id === op.id);
    if (!t) return { ok: false, say: NO.undoLate };
    const made = t.made ? { made: t.made } : {};
    if (t.undone) return { ok: true, say: SAY.undone, ...(t.made ? { id: t.made } : {}) };
    if (!t.prev) return { ok: false, say: NO.undoChanged };
    const was = JSON.parse(t.prev) as Before;
    const now = partsOf(book);
    if (was.parts.some((p) => printOf(now.get(p.k)) !== p.now)) return { ok: false, say: NO.undoChanged };
    if (was.deal) {
      const e = d.pipeline?.[me.id]?.entries.find((x) => x.id === was.deal!.id);
      if (!e || e.markUndo?.at !== was.deal.at || !P.undoTap(e, nowMs)) return { ok: false, say: NO.undoChanged };
    }
    for (const p of was.parts) putBack(book, p);
    book.taps = taps.map((x) => (x === t ? { ...omit(x, "prev"), undone: true as const } : x));
    save(book, { say: SAY.undone, ...made });
    return { ok: true, say: SAY.undone, ...(t.made ? { id: t.made } : {}) };
  }

  const entries = peek(d.pipeline?.[me.id]?.entries) ?? [];
  const h: Here = { book, entries, merlin, zone, today, nowMs };
  const { source, offers } = sourceOf(h);
  const ctx: MoneyCtx = { id: key && isFree(key, book, entries) ? key : randomBytes(8).toString("hex"), at: iso };
  const r = applyMoney(op.op === "wonTerms" ? withDeal(source, op.deal, h) : source, op, ctx);
  if (!r.ok) return r;

  const next = keptOf(h, source, r.source, op, offers);
  const deal = op.op === "wonTerms" ? tellPipeline(d, me.id, op.deal, next, r.source, today, nowMs) : undefined;
  const parts = changesOf(book, next);
  const id = r.id ? { id: r.id } : {};
  if (!parts.length && !deal) return { ok: true, say: r.say, ...id };
  const before: Before = { parts, ...(deal ? { deal } : {}) };
  return { ok: true, say: r.say, ...id, undo: save(next, { say: r.say, ...(r.id ? { made: r.id } : {}), prev: JSON.stringify(before) }) };
}
/** What a tap makes is named after its key, so the page in the browser and the record agree. A key already in use names nothing new. */
const isFree = (key: string, b: MoneyBook, entries: readonly P.PipelineEntry[]): boolean =>
  !entries.some((e) => e.id === key) && !b.clients.some((c) => c.id === `mc_${key}` || c.id.startsWith(`mc_${key}_`) || c.terms.some((t) => t.id === `mt_${key}` || t.id === `mt_${key}_2`));
/** "They signed" about a deal still on its way: it is a proposal for this tap. */
function withDeal(source: MoneySource, id: string, h: Here): MoneySource {
  const e = h.entries.find((x) => x.id === id);
  if (!e || source.deals.some((x) => x.id === id) || !(P.isOpen(e.stage) || e.stage === "quiet")) return source;
  const deal = dealFrom(e, h.merlin, finder(source.clients), h.today);
  return deal ? { ...source, deals: [...source.deals, deal] } : source;
}

/** The record after a tap. Every client it did not touch stays as it is on file, internal ids and all. */
function keptOf(h: Here, was: MoneySource, now: MoneySource, op: MoneyOp, offers: readonly Offer[]): MoneyBook {
  const { book, merlin } = h;
  const shown = new Map(was.clients.map((c) => [c.id, c]));
  const left = new Map(now.clients.map((c) => [c.id, c]));
  const pages = new Map([...h.entries.map((e) => e.companyId), ...offers.map((o) => o.companyId)].map((id) => [T.pubId(id), id]));
  const linked = new Set(book.clients.map((c) => c.companyId));

  const back = (n: SourceClient & { companyId?: string }, c?: BookClient): BookClient => {
    const { company, companyId: read, ...rest } = n;
    let companyId = read ?? (!company ? undefined : c?.companyId && T.pubId(c.companyId) === company ? c.companyId : (pages.get(company) ?? merlin.open(company) ?? undefined));
    // Typed by name or website: linked to the company on file when the member can see it there, and no other client is it.
    if (!companyId && n.name !== LOCKED && (!c || op.op === "rename")) {
      const found = merlin.find(n.name, n.site);
      if (found && !linked.has(found)) companyId = found;
    }
    const seatId = companyId ? (c?.seatId ?? offers.find((o) => o.seatId && o.companyId === companyId)?.seatId) : undefined;
    // What the page left out (its deal is not won now) stays on file.
    const known = shown.get(n.id);
    const waiting = (c?.terms ?? []).filter((t) => !n.terms.some((x) => x.id === t.id) && !known?.terms.some((x) => x.id === t.id));
    const dealId = n.dealId ?? (known && !known.dealId ? c?.dealId : undefined);
    return { ...rest, terms: waiting.length ? [...n.terms, ...waiting] : n.terms, ...(dealId ? { dealId } : {}), ...(companyId ? { companyId } : {}), ...(seatId ? { seatId } : {}) };
  };
  const clients: BookClient[] = [];
  for (const c of book.clients) {
    const [w, n] = [shown.get(c.id), left.get(c.id)];
    if (n === w) clients.push(c);
    else if (n) clients.push(back(n, c));
  }
  const had = new Set(book.clients.map((c) => c.id));
  for (const n of now.clients) if (!had.has(n.id)) clients.push(back(n));

  const drafts = new Set(now.drafts.map((d) => d.id));
  const gone = new Set(was.drafts.filter((d) => !drafts.has(d.id)).map((d) => d.id));
  const not = new Set(book.not);
  if (op.op === "notClient" && offers.some((o) => o.id === op.suggestion)) not.add(op.suggestion);
  if (op.op === "removeClient") for (const id of offersOf(book.clients.find((c) => c.id === op.client), h)) not.add(id);
  // A won deal that turned out to be on the list already is not asked about again.
  if (op.op === "addClient" && op.term && offers.some((o) => o.id === op.suggestion && o.from === "won") && !clients.some((c) => c.dealId === op.suggestion || c.terms.some((t) => dealOf(t.id) === op.suggestion))) not.add(op.suggestion!);
  const deals = new Set(now.deals.map((d) => d.id));
  return {
    ...book,
    clients,
    goal: now.goal,
    drafts: (book.drafts ?? []).filter((d) => !gone.has(d.id)),
    later: now.later,
    // A deal that is gone or closed has nothing to be still real about.
    real: Object.fromEntries(Object.entries(now.real).filter(([id]) => deals.has(id))),
    not: [...not],
  };
}
/** Everything that would suggest this client again once it is off the list. */
function offersOf(c: BookClient | undefined, h: Here): string[] {
  if (!c) return [];
  const name = c.name === LOCKED ? null : sameName(c.name);
  const same = (companyId: string) => companyId === c.companyId || (!!name && sameName(h.merlin.face(companyId)?.name ?? "") === name);
  return [...(c.dealId ? [c.dealId] : []), ...h.entries.filter((e) => e.stage === "won" && same(e.companyId)).map((e) => e.id), ...h.merlin.seats.filter((s) => same(s.companyId)).map((s) => s.id)];
}

/* ---------- the deal, in the Pipeline ---------- */

/** A price the Pipeline can hold. Another stays in Money alone. */
const priceOf = (amount: number, once: boolean): P.DealTerms => (amount < 1 || amount > P.DEAL_VALUE_MAX ? {} : once ? { once: amount, value: null } : { value: { amount, per: "month" }, once: null });

/** What an agreement comes to on a won deal: a project's price, an hour's with the hours of a usual week, or a month's, in whole dollars. */
function wonOf(t: BookTerm, today: string): Pick<P.WonTerms, "pricing" | "rate" | "hours" | "start" | "months"> {
  const start = monthOf(t.start ?? t.next ?? today);
  const long = t.until ? Math.max(1, monthsApart(start, monthOf(plusDays(t.until, 1)))) : null;
  const months = t.kind === "project" ? 1 : long && long <= P.DEAL_MONTHS_MAX ? long : null;
  if (t.kind === "hourly") return { pricing: "hourly", rate: Math.round(t.cents / 100), hours: Math.round(((t.hours ?? 0) * 12 * 10) / 52) / 10, start, months };
  return { pricing: "monthly", rate: Math.round(t.cents / (t.every ?? 1) / 100), hours: null, start, months };
}

/**
 * "Did Larkfield Energy sign?" in the member's own Pipeline, in the same change: signed, the deal is won on the terms that were
 * signed; said yes, it waits at Proposal with what was agreed. Returns that change's own Undo.
 */
function tellPipeline(d: State, memberId: string, id: string, book: MoneyBook, now: MoneySource, today: string, nowMs: number): Before["deal"] {
  const e = d.pipeline?.[memberId]?.entries.find((x) => x.id === id);
  if (!e) return undefined;
  const before = P.beforeTap(e);
  const deal = now.deals.find((x) => x.id === id);
  if (deal) {
    // Still a deal: said yes, not signed.
    if (e.stage !== "proposal") P.moveEntry(e, "proposal", nowMs);
    P.setTerms(e, { ...priceOf(Math.round(deal.cents / 100), !!deal.once), ...(deal.noStart ? {} : { start: deal.start }), ...(deal.once ? {} : { months: deal.months ?? null }) }, nowMs, today);
    e.saidYes = deal.saidYes ?? today;
  } else {
    const c = book.clients.find((x) => x.terms.some((t) => dealOf(t.id) === id)) ?? book.clients.find((x) => x.dealId === id);
    const t = c?.terms.find((x) => dealOf(x.id) === id) ?? c?.terms[c.terms.length - 1];
    if (!t) return undefined;
    const won = wonOf(t, today);
    const month = Math.round(P.monthlyValue(won));
    if (e.stage !== "won") {
      P.setTerms(e, { ...priceOf(month, t.kind === "project"), start: won.start!, ...(t.kind === "project" ? {} : { months: won.months }) }, nowMs, today);
      P.moveEntry(e, "won", nowMs);
      e.start = won.start!;
    }
    // The terms Won shows are the ones that were signed.
    const same = e.won && (["pricing", "rate", "hours", "start", "months"] as const).every((k) => (won[k] ?? null) === (e.won![k] ?? null));
    if (!same && month >= 1 && month <= P.DEAL_VALUE_MAX) P.setWonTerms(e, { ...won, merlin: e.won?.merlin ?? P.merlinByDefault(e) }, nowMs);
  }
  P.keepUndo(e, before, nowMs);
  return e.markUndo?.at === new Date(nowMs).toISOString() ? { id, at: e.markUndo.at } : undefined;
}

/* ---------- POST /api/money ---------- */

/** What was asked, its company read on file. A locked one is not said back: only what the member typed is kept. */
function asked(raw: Record<string, unknown>, merlin: Merlin): MoneyOp {
  const op = omit(raw, "key", "dry", "today") as Record<string, unknown>;
  const known = (v: unknown): Record<string, unknown> => {
    const { company, ...x } = plain(v);
    const typed = String(x.name ?? "").trim();
    const site = hostOf(String(x.site || typed)) ?? undefined;
    const id = company ? merlin.open(company) : x.suggestion ? null : merlin.find(hostOf(typed) ? undefined : typed, site);
    const on = id ? merlin.face(id) : null;
    return on ? { ...x, name: on.name, ...(on.site ? { site: on.site } : {}), company: on.company } : x;
  };
  if (op.op === "addClient") return known(op) as unknown as MoneyOp;
  if (op.op === "addClients") return { ...op, clients: Array.isArray(op.clients) ? op.clients.map(known) : [] } as unknown as MoneyOp;
  return op as unknown as MoneyOp;
}
/** Taps that name a client: the companies on file are looked up by name and website. */
const NAMING = new Set(["addClient", "addClients", "rename", "keepDraft"]);

/** Who the note greets: the person who decides on their deal with this client, else whom it is with. Never another fractional, and never a guess. */
function personAt(h: Here, dealId: string | undefined, companyId: string | undefined): { name: string } | null {
  const own = (e: P.PipelineEntry) => Number(e.id === dealId);
  const deals = h.entries.filter((e) => own(e) || (companyId && e.companyId === companyId)).sort((a, b) => own(b) - own(a) || b.updatedAt.localeCompare(a.updatedAt));
  for (const e of deals) {
    const all = [...(e.to.name && !e.to.memberId && !e.to.seatId ? [{ name: e.to.name, decides: e.to.decides }] : []), ...(e.people ?? [])];
    const who = all.find((p) => p.decides) ?? all[0];
    if (who) return { name: who.name };
  }
  return null;
}

/** POST /api/money. `body` is a MoneyRequest, and may carry `today`, the day on the member's own screen. Null: signed out. */
export async function moneyTap(token: string | null, body: unknown): Promise<MoneyAnswer | null> {
  const raw = plain(body);
  if (NAMING.has(String(raw.op))) await T.warmSiteNames();
  const { seed, s } = await served();
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const nowMs = Date.now();
  const h = hereOf(seed, s, me, raw.today, nowMs);
  const op = asked(raw, h.merlin);

  if (op.op === "renewalPlan") {
    const { source } = sourceOf(h);
    const page = moneyPage(outside(source));
    const r = renewalPlan(source, op);
    if (!r.ok) return { ...r, page };
    const c = h.book.clients.find((x) => x.id === op.client);
    const note = r.note && { to: null, ...plainNote({ to: personAt(h, c?.dealId, c?.companyId), me: { first: T.firstName(me.name), name: me.name }, ...planNote(r.note) }, s.voice?.[me.id]) };
    return { ok: true, say: SAY.plan, page, id: op.client, plan: { ...r.plan, note } };
  }
  if (raw.dry) {
    const { source } = sourceOf(h);
    const r = op.op === "undo" ? ({ ok: false, say: NO.op } as const) : applyMoney(op.op === "wonTerms" ? withDeal(source, op.deal, h) : source, op, { id: "dry", at: new Date(nowMs).toISOString() });
    return r.ok ? { ok: true, say: r.say, page: moneyPage(outside(r.source)), dry: true, ...(r.id ? { id: r.id } : {}) } : r;
  }

  const key = typeof raw.key === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(raw.key) ? raw.key : null;
  const done = await T.mutate((d, sd): Done | null => {
    const who = memberByToken(sd, token, d);
    return who && tapIn(d, who, op, key, h.merlin, raw.today, nowMs);
  });
  if (!done) return null;
  // The page as it is now, for a tap that was refused too: what it was about may have changed in another tab.
  const after = await served();
  return { ...done, page: moneyPage(outside(sourceOf(hereOf(after.seed, after.s, me, raw.today, nowMs)).source)) };
}
