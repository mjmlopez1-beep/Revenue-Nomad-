/**
 * Money on the server (RN_MONEY=1, on top of RN_PIPE2): one member's own record, State.money[memberId].
 *
 *   moneyFor(token)         GET /api/money: the whole of Money in one answer
 *   moneyTap(token, body)   POST /api/money: one tap inside the lock, and the page as it is after it
 *   moneyTick(now)          by the clock (lib/jobs.ts): what was removed is gone the same day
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
import { monthOf, plusDays } from "./money";
import { driveKept, driveOf, type WithDrive } from "./gdrive/types";
import { driveUnkept, isDriveDraft, staleDrive, tidyDrive } from "./gdrive/drop";
import { applyMoney, besideTyped, oneRow, type MoneyCtx } from "./moneyBook";
import { freshDrafts, sweepDrafts } from "./moneyDrafts";
import { freshHeard, sweepHeard } from "./moneyHeard";
import { dropWrong, nameAnew, ownCompany, putCompany, type Fixed } from "./companyFix";
import { finder, paysThen, sameName, type Named } from "./moneyLook";
import { cardsOf, moneyPage } from "./moneyPage";
import { renewalPlan } from "./moneyPlan";
import { hiddenInCases, namedToday, staleNamed, sweepNamed, tallyNamed } from "./cases/named";
import { moneySowOn } from "./moneySow/flag";
import { sowState } from "./moneySow/reads";
import { isLooking } from "./look";
import { nameIn, siteIn, typedText } from "./moneyTyped";
import type { Agreed, BookClient, BookTerm, MoneyAnswer, MoneyBook, MoneyOp, MoneyPage, MoneySource, MoneyTap, SourceClient, SourceDeal, SowState, Suggestion, TermInput, SowDraft } from "./moneyTypes";
import { booked, dealFrom, dropTakenBack, hasTakenBack, markTakenBack, saysOf, signedAs, signingOf, stampOf, wonAt, type OnFile } from "./moneyWins";
import { CLIENT, LOCKED, MONEY_LIMITS, NO, SAY, START, planNote } from "./moneyWords";
import { plainNote } from "./moveNote";
import { parseOwn } from "./ownKeys";
import { byTheirRules } from "./ownerFirst";
import * as P from "./pipeline";
import { parseRate } from "./rates";
import { companyKey } from "./scan/clean";
import { goingNow } from "./seatNow";
import { seatTitle } from "./seatTitle";
import { getsOwners, loadSeed, loadState, memberByToken, tableInternals as T, zoneOf, type Member, type Seed, type State } from "./table";

/** How long a tap can be taken back, and how many are kept for it. */
const UNDO_MS = 10 * 60_000;
const TAPS_KEPT = 50;
/** A tap that comes again is known by its key for a day, long after its words are gone. */
const KEY_MS = 86_400_000;
const KEYS_KEPT = 500;
/** The very same request with no key of its own, sent again this soon, is a double tap. */
const TWICE_MS = 60_000;
/** Suggestions said not to be clients: the newest this many. */
const NOT_KEPT = 500;

/** What reading SOWs adds to the page. Nothing while RN_MONEY_SOW is off. */
const sowOf = (s: State, memberId: string, nowMs: number): SowState | undefined => (moneySowOn() ? sowState(s, memberId, nowMs) : undefined);

/** The member's own record, made when they have none. Only inside a change. */
export const bookIn = (s: State, memberId: string): MoneyBook => ((s.money ??= {})[memberId] ??= { clients: [] });
/** The member's own record to read, for the rest of Money on the server (lib/moneyAimStore.ts); and everyone who has one, for the clock. */
export const bookOf = (s: State, memberId: string): MoneyBook | undefined => s.money?.[memberId];
export const booksIn = (s: State): string[] => Object.keys(s.money ?? {});
const plainCopy = <V>(v: V): V => parseOwn(JSON.stringify(v)) as V;
const plain = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const omit = <V extends object, K extends string>(v: V, ...keys: K[]): Omit<V, K> => {
  const out = { ...v } as Record<string, unknown>;
  for (const k of keys) delete out[k];
  return out as Omit<V, K>;
};

/* ---------- what Merlin has on file, as this member may see it ---------- */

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
  /** The company a client typed here is, when there is no doubt: its website, or its exact name when one company alone has it. */
  sure(name: string, site: string | undefined): string | null;
  /** The company behind a public id, when the member can see it. */
  open(company: unknown): string | null;
  /** Their own seats that are going now, and whether one of theirs is over. */
  seats: Seat[];
  over(seatId: string): boolean;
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
export function merlinFor(seed: Seed, s: State, me: Member): Merlin {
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
  const over = new Set<string>();
  for (const id of T.memberSeatIds(g, s, me.id)) {
    const e = g.engagements.get(id);
    if (!e || !g.companies.has(e.companyId)) continue;
    // On file for everyone, or added by this member and still waiting for a check.
    const read = (field: string) => ((v) => (v && (v.status === "live" || v.by === me.id) ? v.value : null))(T.valueOf(e, s, field));
    const start = read("start");
    if (!goingNow(read("status"), start, read("end"))) {
      over.add(e.id);
      continue;
    }
    // What it says and pays is what the company's own page shows this member: a rate, or a role, that is locked for them there stays out of Money too.
    const own = T.ownsSeat(seed, s, me, e);
    const seen = (field: string) => (T.cellOf(s, me, e, "engagement", field, idx, own).s === "value" ? read(field) : null);
    seats.push({ id: `seat:${T.pubId(id)}`, companyId: e.companyId, start: start ?? "", line: seatTitle(seen("role"), read("function")), ...seatPay(seen("rate"), read("pricing"), Number(read("hours")) || 0, start) });
  }
  seats.sort((a, b) => b.start.localeCompare(a.start) || a.id.localeCompare(b.id));
  return {
    face,
    find(name, site) {
      const on = T.sitesAndNames(seed, s);
      const key = name && name !== LOCKED ? companyKey(name) : "";
      const named = key ? on.name.get(key) : undefined;
      const theirs = named && face(named)?.site;
      // The same name with another website is another company. A name two companies have says neither.
      const id = (site && (on.site.get(site) ?? on.host.get(site))) || (named && !on.twins.has(key) && !(site && theirs && theirs !== site) ? named : null);
      return id && !face(id)?.hidden ? id : null;
    },
    sure(name, site) {
      const on = T.sitesAndNames(seed, s);
      const key = name && name !== LOCKED ? companyKey(name) : "";
      const [byName, bySite] = [key ? on.name.get(key) : undefined, site && !on.twins.has(site) ? on.site.get(site) : undefined];
      const theirs = byName && face(byName)?.site;
      const id = bySite ?? (byName && !on.twins.has(key) && !(site && theirs !== site) ? byName : null);
      return id && !face(id)?.hidden ? id : null;
    },
    open(company) {
      const id = typeof company === "string" ? T.companyOf(g, company) : null;
      return id && T.pubId(id) === company && !face(id)?.hidden ? id : null;
    },
    seats,
    over: (seatId) => over.has(seatId),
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
/** A page's source, its suggestions with what they stand for, the agreements that count nowhere since their signature was taken back, and the ones on file for deals still on their way. */
interface Seen {
  source: MoneySource;
  offers: Offer[];
  away: Map<string, BookTerm[]>;
  signed: Map<string, string>;
}
/**
 * Everything one member's Money is worked out from, nothing internal in it but what `outside` takes off. Their won deals are
 * agreements with their clients by then (lib/moneyWins.ts), whether anybody has looked at them here or not.
 */
function sourceOf(h: Here): Seen {
  const { book, entries, merlin, today } = h;
  // One that was typed before its company was on file is that company all the same, when there is no doubt. Nothing saved changes.
  const taken = new Set(book.clients.map((c) => c.companyId));
  const listed = book.clients.map((c): SourceClient => {
    const sure = c.companyId ? null : merlin.sure(c.name, c.site);
    const id = c.companyId ?? (sure && !taken.has(sure) ? (taken.add(sure), sure) : null);
    const on = id ? merlin.face(id) : null;
    const site = c.site ?? on?.site;
    return { ...omit(c, "companyId", "seatId", "made"), name: c.name === LOCKED && on ? on.name : c.name, ...(on ? { company: on.company } : {}), ...(site ? { site } : {}) };
  });
  const { clients, away, wins } = booked(book, listed, entries, merlin.face, merlin.over, today);
  const clientAt = finder(clients);

  // Clients without pay: deals they won that miss something, then their own seats that are going now.
  const not = new Set(book.not);
  const offers: Offer[] = [];
  const at = new Map<string, Offer>();
  const offer = (companyId: string, f: OnFile, more: Omit<Offer, "client" | "face" | "companyId">) => {
    const o: Offer = { client: false, face: { name: f.name, short: f.name, company: f.company, site: f.site ?? null }, companyId, ...more };
    offers.push(o);
    if (!at.has(companyId)) at.set(companyId, o);
  };
  for (const { e, term, plan, client } of wins) {
    const instead = client && !book.agreed?.[e.id]?.extra ? paysThen(client, { id: "", kind: term.kind ?? "retainer", ...(typeof term.start === "string" ? { start: `${term.start}-01`.slice(0, 10) } : {}) }, today) : null;
    offer(e.companyId, merlin.face(e.companyId)!, { id: e.id, from: "won", line: wonAt(e) ? START.won(monthAt(wonAt(e), h.zone), today) : null, term, shared: false, ...(instead ? { replaces: { words: CLIENT.replaces(instead) } } : {}), ...(plan ? { plan } : {}) });
  }
  for (const seat of merlin.seats) {
    const face = not.has(seat.id) ? null : merlin.face(seat.companyId);
    if (!face || clientAt(face)?.terms.length) continue;
    const had = at.get(seat.companyId);
    if (!had) offer(seat.companyId, face, { id: seat.id, from: "seat", line: seat.line, term: seat.term, shared: seat.shared, seatId: seat.id });
    else {
      // One company, one line. A deal with no price on file takes what their own seat says.
      if (!(Number(had.term?.amount) > 0) && seat.term) (had.term = { ...seat.term, ...(had.term?.start ? { start: had.term.start } : {}) }), (had.shared = seat.shared);
      had.seatId ??= seat.id;
    }
  }

  const pageOf = (e: P.PipelineEntry) => ((f) => (f ? clientAt(f) : undefined))(merlin.face(e.companyId));
  const signed = clients.length ? signedAs(entries, book, pageOf, today) : new Map<string, string>();
  const hide = new Set(book.hide);
  const proposals = entries.flatMap((e) => (e.stage === "proposal" && !signed.has(e.id) ? (dealFrom(e, book.agreed?.[e.id], merlin.face(e.companyId), clientAt, today) ?? []) : []));
  // Taken out of Money by the member: the deal itself stays as it is in Pipeline.
  const deals = proposals.filter((d) => !hide.has(d.id));
  // A project that was won stays in its month until its last day is known.
  for (const { e, term } of wins) {
    const d = term.kind === "project" && Number(term.amount) > 0 && term.start ? dealFrom(e, book.agreed?.[e.id], merlin.face(e.companyId), clientAt, today) : null;
    if (d) deals.push({ ...d, won: true });
  }

  return {
    offers,
    away,
    signed,
    source: oneRow({
      today,
      clients,
      deals,
      hide: entries.filter((e) => hide.has(e.id) && P.isOpen(e.stage)).map((e) => e.id),
      hidden: proposals.filter((d) => hide.has(d.id)),
      ...(book.before ? { before: book.before } : {}),
      ...(book.got ? { got: book.got } : {}),
      ...(book.payers ? { payers: book.payers.map((p) => omit(p, "made")) } : {}),
      ...(P.moneyBuildOn() && book.heard ? { heard: freshHeard(book.heard, h.nowMs) } : {}),
      goal: book.goal ?? [],
      suggestions: offers.map((o) => omit(o, "companyId", "seatId")),
      later: Object.fromEntries(Object.entries(book.later ?? {}).filter(([, day]) => day > today)),
      drafts: freshDrafts(book, h.nowMs).filter((d) => !d.told || P.moneyBuildOn()),
      ...(h.sow ? { sow: h.sow } : {}),
      ...(P.moneyBuildOn() ? { build: true as const } : {}),
    }),
  };
}
/** The clients on a member's own list, by name: what their own search finds (lib/ownNames.ts). */
export const clientNames = (seed: Seed, s: State, me: Member, nowMs: number): { id: string; name: string; site?: string; company?: string }[] =>
  sourceOf(hereOf(seed, s, me, undefined, nowMs)).source.clients.flatMap((c) => (c.name === LOCKED ? [] : [{ id: c.id, name: c.name, ...(c.site ? { site: c.site } : {}), ...(c.company ? { company: c.company } : {}) }]));
/** A member's page as the clock's own look has it (lib/moneyAimStore.ts). */
export const pageOf = (seed: Seed, s: State, me: Member, nowMs: number): MoneyPage => moneyPage(outside(sourceOf(hereOf(seed, s, me, undefined, nowMs)).source));
/** The same with nothing internal left in it: what a page is made from and sent with. */
const outside = (x: MoneySource): MoneySource => ({
  ...x,
  clients: x.clients.map((c) => {
    const bare = "companyId" in c || "made" in c ? (omit(c, "companyId", "made") as SourceClient) : c;
    return bare.terms.some((t) => t.won !== undefined || t.saw !== undefined || t.paper !== undefined || t.revoked) ? { ...bare, terms: bare.terms.map((t) => omit(t, "won", "saw", "paper", "revoked") as BookTerm) } : bare;
  }),
  drafts: x.drafts.map((d) => omit(d, "companyId", "key")),
});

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
  // An admin who looks as a member changes nothing (lib/look.ts): their own view, or the hourly look, does it.
  if (!isLooking(me.id) && stale(h.book, h.entries, nowMs)) void T.mutate((d) => sweepMoney(d, me.id, nowMs)).catch(() => {});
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
  /** "Change company": the wrong company as it was, and the deals that went with the client. */
  fixed?: Fixed;
  moved?: { id: string; was: string; now: string }[];
  /** The deal it changed in the Pipeline, that change's own Undo, and a print of the deal as the tap left it: two taps on one deal can both be taken back, the newest first. */
  deal?: { id: string; mark: NonNullable<P.PipelineEntry["markUndo"]>; now: string };
}
/** The record as separate parts, so an Undo never takes back what another tab saved. */
function partsOf(b: MoneyBook): Map<string, unknown> {
  const out = new Map<string, unknown>();
  for (const c of b.clients) out.set(`c:${c.id}`, c);
  if (b.goal?.length) out.set("goal", b.goal);
  for (const d of b.drafts ?? []) out.set(`d:${d.id}`, d);
  for (const [k, v] of Object.entries(b.later ?? {})) out.set(`l:${k}`, v);
  for (const k of b.not ?? []) out.set(`n:${k}`, true);
  for (const k of b.hide ?? []) out.set(`h:${k}`, true);
  for (const [k, v] of Object.entries(b.before ?? {})) out.set(`b:${k}`, v);
  for (const [k, v] of Object.entries(b.got ?? {})) out.set(`e:${k}`, v);
  for (const p of b.payers ?? []) out.set(`p:${p.id}`, p);
  for (const x of b.heard ?? []) out.set(`s:${x.id}`, x);
  for (const [k, v] of Object.entries(b.agreed ?? {})) out.set(`a:${k}`, v);
  return out;
}
/** The same facts read the same, whatever order they were written in. */
const sorted = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(sorted)
    : v && typeof v === "object"
      ? Object.fromEntries(
          Object.entries(v)
            // A signature taken back since, on the Pipeline, is no change of the record's own.
            .filter(([k, x]) => x !== undefined && k !== "revoked")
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
  else if (p.k.startsWith("a:")) b.agreed = into(b.agreed);
  else if (p.k.startsWith("b:")) b.before = into(b.before);
  else if (p.k.startsWith("e:")) b.got = into(b.got);
  else if (p.k.startsWith("h:")) b.hide = p.was === null ? (b.hide ?? []).filter((x) => x !== id) : [...(b.hide ?? []), id];
  else if (p.k.startsWith("n:")) b.not = p.was === null ? (b.not ?? []).filter((x) => x !== id) : [...(b.not ?? []), id];
  else {
    const list = (p.k.startsWith("c:") ? b.clients : p.k.startsWith("p:") ? (b.payers ??= []) : p.k.startsWith("s:") ? (b.heard ??= []) : (b.drafts ??= [])) as { id: string }[];
    const at = list.findIndex((x) => x.id === id);
    if (p.was === null) at >= 0 && list.splice(at, 1);
    else if (at >= 0) list[at] = p.was as { id: string };
    else list.splice(Math.min(p.i ?? list.length, list.length), 0, p.was as { id: string });
  }
}
/** Lists with nothing in them are not kept, and what has had its day goes. */
function tidied(b: MoneyBook, entries: readonly P.PipelineEntry[], today: string, nowMs: number): MoneyBook {
  sweepDrafts(b, nowMs);
  sweepHeard(b, nowMs);
  markTakenBack(b, entries);
  dropTakenBack(b, entries, nowMs);
  if (b.later) b.later = Object.fromEntries(Object.entries(b.later).filter(([, day]) => day > today));
  if (b.not) b.not = b.not.slice(-NOT_KEPT);
  if (b.hide) b.hide = b.hide.filter((id) => entries.some((e) => e.id === id && P.isOpen(e.stage)));
  if (b.taps) b.taps = b.taps.filter((t) => nowMs - Date.parse(t.at) < UNDO_MS).slice(-TAPS_KEPT);
  if (b.keys) b.keys = b.keys.filter((t) => nowMs - Date.parse(t.at) < KEY_MS).slice(-KEYS_KEPT);
  for (const k of ["goal", "drafts", "not", "hide", "taps", "keys", "payers", "heard"] as const) if (!b[k]?.length) delete b[k];
  for (const k of ["later", "before", "got"] as const) if (!Object.keys(b[k] ?? {}).length) delete b[k];
  return b;
}
/** An Undo past its minutes holds a copy of a client, a draft past its days a client's own words, and a signature that was taken back its agreement. None of them is kept. */
const stale = (b: MoneyBook, entries: readonly P.PipelineEntry[], nowMs: number): boolean =>
  !!b.taps?.some((t) => t.prev && !(nowMs - Date.parse(t.at) < UNDO_MS)) || freshDrafts(b, nowMs).length !== (b.drafts?.length ?? 0) || freshHeard(b.heard, nowMs).length !== (b.heard?.length ?? 0) || hasTakenBack(b, entries, nowMs);
export function sweepMoney(s: State, memberId: string, nowMs: number): boolean {
  const held = peek(s.money)?.[memberId];
  const entries = peek(peek(peek(s.pipeline)?.[memberId])?.entries) ?? [];
  if (!held || !stale(held, entries, nowMs)) return false;
  s.money![memberId] = tidied(plainCopy(held), entries, "", nowMs);
  tidyDrive(s, memberId, nowMs);
  return true;
}

/** A deal's own Undo past its minutes. It holds what the tap changed, and on the new Pipeline only the member's next tap there clears it. */
const lateUndo = (e: P.PipelineEntry, nowMs: number): boolean =>
  !!e.markUndo && (P.pipe2On() || e.markUndo.post !== undefined) && !(nowMs - Date.parse(P.undoAtOf(e.markUndo)) <= P.MARK_UNDO_MS);
/** When Merlin began to add the companies of clients typed in Money, as the Privacy Policy says. One typed before was typed on other words. */
const SHARED_FROM = Date.parse("2026-12-29T03:16:02Z");
/**
 * Clients an admin typed in Money that never got a company (Dec 30, 2026: their own account was taken for a made-up one). Each
 * gets it now, by the rules of any other day. Never one typed before SHARED_FROM, one from a file, or one hidden in a case study:
 * those wait for their member's own tap. Nobody else's: theirs were added the day they were typed, and one missing since was
 * refused or taken off. Once, for good, so a company an admin took off is not put back every hour. The log has a count and no name.
 */
export async function nameLost(nowMs: number): Promise<number> {
  const [s, { members }] = await Promise.all([loadState(), loadSeed()]);
  if (s.flags.lostNamed) return 0;
  const passed = T.testAccountIds(members, s);
  const lost = (d: State, id: string) => {
    const hidden = hiddenInCases(d, id);
    return (peek(d.money?.[id]?.clients) ?? []).filter((c) => !c.companyId && !c.drive && c.name !== LOCKED && Date.parse(c.at) >= SHARED_FROM && !hidden(c.name, c.site));
  };
  let [n, theirs] = [0, false];
  // One member a change: each is a short one, and everyone's pages are answered in between.
  for (const id of Object.keys(s.money ?? {})) {
    if (!passed.has(id) || !T.namesForReal(members, s, id)) continue;
    theirs = true;
    if (!lost(s, id).length) continue;
    await T.warmSiteNames();
    n += await T.mutate((d, seed) => {
      if (!T.namesForReal(seed.members, d, id)) return 0;
      const clients = lost(d, id);
      const put = T.nameCompanies(seed, d, id, clients.map((c) => ({ name: c.name, ...(c.site ? { site: c.site } : {}) })), nowMs, namedToday(d, id, nowMs));
      tallyNamed(d, id, put.n, nowMs);
      for (const [i, made] of put.made.entries()) if (made) Object.assign(d.money![id].clients.find((x) => x.id === clients[i].id)!, { companyId: made, made });
      return put.made.filter(Boolean).length;
    });
  }
  // No admin has a list yet: there is nothing to put right and nothing to write down.
  if (theirs) await T.mutate((d) => void (d.flags.lostNamed = true));
  if (n) console.log(`companies members named that had no record: ${n} added`);
  return n;
}

const SWEEP_MS = 60 * 60_000;
let sweptAt = 0;
/**
 * The look by the clock (lib/jobs.ts dueTicks), whether Money is switched on or not: what was removed is gone the same day, even
 * when its member never opens Money again, and so out of every backup by the day the Privacy Policy says. At most hourly; how
 * many records it cleaned.
 */
export async function moneyTick(nowMs: number): Promise<number> {
  if (nowMs >= sweptAt && nowMs - sweptAt < SWEEP_MS) return 0;
  sweptAt = nowMs;
  await nameLost(nowMs);
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const logs = s.pipeline ?? {};
  // By the rules each member's own pages have (lib/ownerFirst.ts).
  const late = (id: string, e: P.PipelineEntry) => byTheirRules(id, getsOwners(seed, s, T.memberIndex(seed, s).byId.get(id) ?? null), () => lateUndo(e, nowMs));
  const books = Object.keys(s.money ?? {}).filter((id) => stale(s.money![id], logs[id]?.entries ?? [], nowMs));
  const deals = Object.keys(logs).filter((id) => logs[id]?.entries?.some((e) => late(id, e)));
  const named = staleNamed(s, nowMs);
  // Whose list of Google Drive files still says a client nobody kept (lib/gdrive/drop.ts).
  const files = Object.keys((s as WithDrive).gdrive ?? {}).filter((id) => staleDrive(s, id, nowMs));
  if (books.length + deals.length + named.length + files.length)
    await T.mutate((d) => {
      sweepNamed(d, named, nowMs);
      for (const id of books) sweepMoney(d, id, nowMs);
      for (const id of files) tidyDrive(d, id, nowMs);
      for (const id of deals) for (const e of d.pipeline?.[id]?.entries ?? []) if (late(id, e)) delete e.markUndo;
    });
  return books.length + deals.length;
}

/* ---------- a tap ---------- */

type Done = { ok: true; say: string; id?: string; undo?: string; deals?: true } | { ok: false; say: string; field?: Extract<MoneyAnswer, { ok: false }>["field"] };

/** One tap on the change's own draft of the state. Refused: nothing is written. */
function tapIn(seed: Seed, d: State, me: Member, op: MoneyOp, key: string | null, merlin: Merlin, day: unknown, nowMs: number): Done {
  const held = peek(d.money)?.[me.id];
  const book: MoneyBook = held ? plainCopy(held) : { clients: [] };
  const iso = new Date(nowMs).toISOString();
  const zone = zoneOf(d, me.id);
  const today = P.cleanToday(day, localDay(nowMs, zone), nowMs);
  const dealsNow = () => peek(d.pipeline?.[me.id]?.entries) ?? [];

  // Sent twice: done once, and answered as it was the first time.
  const taps = (book.taps ?? []).filter((t) => nowMs - Date.parse(t.at) < UNDO_MS);
  const last = taps[taps.length - 1];
  const mark = key ?? `=${printOf(op)}`;
  const twice = key ? taps.find((t) => t.key === key) : last?.key === mark && nowMs - Date.parse(last.at) < TWICE_MS ? last : undefined;
  if (twice) return { ok: true, say: twice.say, ...(twice.made ? { id: twice.made } : {}), ...(twice.prev ? { undo: twice.id } : {}) };
  // Later than that, its words are gone, and still it is done once: by its key for a day, by what it made for good.
  const seenKey = key ? book.keys?.find((x) => x.k === key && nowMs - Date.parse(x.at) < KEY_MS) : undefined;
  const made = key ? (seenKey?.id ?? book.clients.find((c) => c.id === `mc_${key}` || c.terms.some((t) => t.id === `mt_${key}`))?.id) : undefined;
  if (seenKey || made) return { ok: true, say: op.op === "undo" ? SAY.undone : SAY.saved(), ...(made ? { id: made } : {}) };
  /** The draft this tap is about came from the member's Google Drive. */
  const drive = (op.op === "keepDraft" || op.op === "dropDraft") && isDriveDraft(d, me.id, op.id);
  const save = (next: MoneyBook, id?: string) => {
    next.since ??= today;
    if (key) next.keys = [...(next.keys ?? []), { k: key, at: iso, ...(id ? { id } : {}), ...(drive ? { drive: true as const } : {}) }];
    (d.money ??= {})[me.id] = tidied(next, dealsNow(), today, nowMs);
  };

  // The role read with it is on the file alone, and goes from there with the draft. An Undo has it from here.
  const role = op.op === "dropDraft" && drive ? driveOf(d, me.id)?.files?.find((f) => f.draft === op.id)?.role : undefined;
  if (role && op.op === "dropDraft") book.drafts = book.drafts?.map((x) => (x.id === op.id ? { ...x, role: x.role ?? role } : x));

  const h: Here = { book, entries: dealsNow(), merlin, zone, today, nowMs };
  const seen = sourceOf(h);
  if (op.op === "undo") {
    const t = taps.find((x) => x.id === op.id);
    if (!t) return { ok: false, say: NO.undoLate };
    const did: Done = { ok: true, say: SAY.undone, ...(t.made ? { id: t.made } : {}) };
    if (t.undone) return did;
    const changed: Done = { ok: false, say: NO.undoChanged };
    if (!t.prev) return changed;
    const was = parseOwn(t.prev) as Before;
    const now = partsOf(book);
    if (was.parts.some((p) => printOf(now.get(p.k)) !== p.now)) return changed;
    // Never a second client: they may have been typed in again since.
    for (const p of was.parts) {
      const c = p.k.startsWith("c:") ? (p.was as BookClient | null) : null;
      const on = c && (now.get(p.k) as BookClient | undefined);
      if (!c || (on && sameName(on.name) === sameName(c.name) && on.site === c.site && on.companyId === c.companyId)) continue;
      const face = c.companyId ? merlin.face(c.companyId) : null;
      const who: Named = { name: c.name === LOCKED && face ? face.name : c.name, ...(c.site ? { site: c.site } : {}), ...(face ? { company: face.company } : {}) };
      if (finder(seen.source.clients.filter((x) => x.id !== c.id))(who)) return { ok: false, say: NO.undoClient(who.name) };
    }
    const log = d.pipeline?.[me.id];
    const e = was.deal && log?.entries.find((x) => x.id === was.deal!.id);
    if (was.deal) {
      // The deal as the tap left it, or changed since only beside what the tap did.
      if (!e || (printOf(dealNow(e)) !== was.deal.now && (!e.markUndo || P.undoAtOf(e.markUndo) !== P.undoAtOf(was.deal.mark)))) return changed;
      const [prev, post] = [was.deal.mark.prev, was.deal.mark.post].map((v) => (v ? (parseOwn(v) as { stage?: P.Stage }) : {}));
      if (post.stage && post.stage !== e.stage) return changed;
      if (prev.stage && P.isOpen(prev.stage) && !P.isOpen(e.stage) && P.otherOpen(log!, e)) return { ok: false, say: NO.undoDeal(merlin.face(e.companyId)?.name ?? LOCKED) };
    }
    // A company this tap put on the shared list goes with it, while nobody else has used it.
    const put = was.parts.flatMap((p) => ((id) => (id && id !== (p.was as { made?: string } | null)?.made && ownCompany(d, seed, me.id, id, true) ? [id] : []))(/^[cp]:/.test(p.k) ? (now.get(p.k) as { made?: string } | undefined)?.made : undefined));
    for (const p of was.parts) putBack(book, p);
    if (was.fixed) putCompany(d, was.fixed);
    for (const m of was.moved ?? []) ((x) => x?.companyId === m.now && (x.companyId = m.was))(log?.entries.find((x) => x.id === m.id));
    if (e && was.deal) (e.markUndo = was.deal.mark), P.undoTap(e, nowMs);
    book.taps = taps.map((x) => (x === t ? { ...omit(x, "prev"), undone: true as const } : x));
    save(book, t.made);
    for (const id of put) dropWrong(d, me.id, id);
    for (const p of was.parts) if (p.k.startsWith("d:") && p.was) driveUnkept(d, me.id, p.was as SowDraft);
    return { ...did, ...(was.deal || was.moved ? { deals: true as const } : {}) };
  }

  if (op.op === "hideDeal" && !h.entries.some((e) => e.id === op.deal && P.isOpen(e.stage))) return { ok: false, say: NO.deal };
  const ctx: MoneyCtx = { id: key && !h.entries.some((e) => e.id === key) ? key : randomBytes(8).toString("hex"), at: iso };
  const from = op.op === "wonTerms" || op.op === "dealExtra" ? withDeal(seen, op.deal, h) : seen.source;
  const r = applyMoney(from, op, ctx);
  if (!r.ok) return r;

  const next = keptOf(h, { ...seen, source: from }, r.source, op);
  // A client whose name or website now links them to a company takes in what was won there: a month typed on either has both.
  if (NAMING.has(op.op) && (op.op === "rename" || Object.keys(next.got ?? {}).length)) {
    const left = new Set(sourceOf({ ...h, book: next }).source.clients.map((c) => c.id));
    const gone = new Set(r.source.clients.flatMap((c) => (left.has(c.id) ? [] : [c.id])));
    // A new name changes no pay: they were two pays and stay two, as when two copies of a company are made one (`mergedWins`).
    const kept = new Set(next.clients.flatMap((c) => c.terms.map((t) => t.deal)));
    const own = op.op === "rename" ? r.source.clients.flatMap((c) => (gone.has(c.id) ? c.terms.flatMap((t) => (t.deal && !kept.has(t.deal) ? [t.deal] : [])) : [])) : [];
    if (own.length) next.agreed = { ...next.agreed, ...Object.fromEntries(own.map((id) => [id, { ...next.agreed?.[id], extra: true as const }])) };
    if (gone.size && Object.keys(next.got ?? {}).length) next.got = { ...next.got, ...besideTyped(next.got, r.source.clients, gone, today) };
  }
  const won = op.op === "wonTerms" ? undefined : winWith(d, me.id, h, seen.source, r.source, next);
  const deal = op.op === "wonTerms" ? tellPipeline(d, me.id, op.deal, r.source, today, nowMs) : op.op === "stillReal" && "deal" in op && op.deal ? keepDeal(d, me.id, op.deal, today, nowMs) : won;
  // The deal's own words as they are now: what is typed on it later is told from them.
  const deals = new Map(dealsNow().map((e) => [e.id, e]));
  if (op.op === "wonTerms" || op.op === "dealExtra") {
    const [on, e] = [r.source.deals.find((x) => x.id === op.deal), deals.get(op.deal)];
    const agreed: Agreed | null = on && e && !on.won && (on.extra || on.term) ? { ...(on.extra ? { extra: true } : {}), ...(on.term ? { term: on.term, saw: saysOf(e).join("|"), days: true as const } : {}) } : null;
    next.agreed = agreed ? { ...next.agreed, [op.deal]: agreed } : omit(next.agreed ?? {}, op.deal);
  }
  const [raw, waits] = [new Set(book.clients), new Set([...seen.away.values()].flat())];
  next.clients = next.clients.map((c) => (raw.has(c) || !c.terms.some((t) => t.deal) ? c : { ...c, terms: c.terms.map((t) => ((e) => (e?.stage === "won" && !waits.has(t) ? { ...t, ...stampOf(e) } : t))(deals.get(t.deal ?? ""))) }));

  // One from a file in their Google Drive is the member's alone, now and whatever is changed on it later (Google's rules: nothing of it is shared).
  if (drive && r.id) {
    const had = book.clients.find((c) => c.id === r.id);
    next.clients = next.clients.map((c) => (c.id === r.id && (!had || had.name !== c.name || had.site !== c.site) ? { ...c, drive: true as const } : c));
  }
  // "Change company" on a client whose company their own tap put on Merlin: it takes the right name, unless anyone else uses it.
  const real = NAMING.has(op.op) && T.namesForReal(seed.members, d, me.id);
  const wrong = op.op === "rename" ? wrongOf(seed, d, me.id, h, op.client, next) : null;
  /** Hidden in a case study of theirs: the name stays their own here too. */
  const hidden = hiddenInCases(d, me.id);
  let fixed: Fixed | null = null;
  if (wrong?.own && real && !hidden(wrong.now.name, wrong.now.site) && !wrong.now.companyId && !wrong.now.drive && (fixed = nameAnew(seed, d, wrong.id, wrong.now.name, wrong.now.site)))
    next.clients = next.clients.map((c) => (c.id === wrong.now.id ? { ...c, companyId: wrong.id, ...(wrong.made ? { made: wrong.id } : {}) } : c));
  // A client Merlin has no company for is added there by name and website, and nothing there says whose client it is.
  if (real) {
    const was = new Map(book.clients.map((c) => [c.id, c]));
    /** Its company is on file with no website yet: it takes the one that was typed. */
    const bare = (c: BookClient) => !!c.site && ((f) => !!f && !f.hidden && !f.site)(c.companyId ? merlin.face(c.companyId) : null);
    const typed = next.clients.filter((c) => (!c.companyId || bare(c)) && !c.drive && !hidden(c.name, c.site) && c.name !== LOCKED && ((w) => !w || w.name !== c.name || w.site !== c.site)(was.get(c.id)));
    const paid = new Set((book.payers ?? []).map((p) => p.id));
    const all = [...typed, ...(next.payers ?? []).filter((p) => !paid.has(p.id) && !hidden(p.name))];
    // One day's limit for every place a member names a client (lib/cases/named.ts): this one, a case study, and the facts they add.
    const put = T.nameCompanies(seed, d, me.id, all.map((c) => ({ name: c.name, ...(c.site ? { site: c.site } : {}) })), nowMs, namedToday(d, me.id, nowMs));
    tallyNamed(d, me.id, put.n, nowMs);
    // Its row here opens it from the first moment, and so does their own search.
    const made = new Map(typed.flatMap((c, i) => (put.made[i] ? [[c.id, put.made[i]!] as const] : [])));
    if (made.size) next.clients = next.clients.map((c) => ((id) => (id ? { ...c, companyId: id, made: id } : c))(made.get(c.id)));
    const madeFor = new Map(all.slice(typed.length).flatMap((p, i) => ((id) => (id ? [[p.id, id] as const] : []))(put.made[typed.length + i])));
    if (madeFor.size) next.payers = next.payers?.map((p) => ((id) => (id ? { ...p, made: id } : p))(madeFor.get(p.id)));
  }
  // The deals the client was won with go with it. Then the wrong company goes, once nothing of theirs is left there.
  const moved = wrong && !fixed ? moveWins(d, me.id, wrong, next) : [];

  if (wrong?.own && !fixed) {
    (d.money ??= {})[me.id] = next;
    fixed = dropWrong(d, me.id, wrong.id);
  }

  const parts = changesOf(book, next);
  const id = r.id ? { id: r.id } : {};
  if (!parts.length && !deal) return { ok: true, say: r.say, ...id };
  const undo = randomBytes(8).toString("hex");
  const before: Before = { parts, ...(fixed ? { fixed } : {}), ...(moved.length ? { moved } : {}), ...(deal ? { deal } : {}) };
  const say = won ? SAY.dealWon(r.say) : r.say;
  next.taps = [...taps, { key: mark, id: undo, at: iso, say, ...(r.id ? { made: r.id } : {}), ...(drive ? { drive: true as const } : {}), prev: JSON.stringify(before) }];
  save(next, r.id);
  if (op.op === "keepDraft") driveKept(d, me.id, op.id);
  if (drive) tidyDrive(d, me.id, nowMs);
  return { ok: true, say, ...id, undo, ...(deal || moved.length || fixed ? { deals: true as const } : {}) };
}
/** "Change company" on a client: the company it was, whether this member alone put it on Merlin and uses it, and the client as it is now. Null: the company is the same. */
interface Wrong {
  id: string;
  own: boolean;
  made: boolean;
  now: BookClient;
  deals: Set<string>;
}
function wrongOf(seed: Seed, d: State, memberId: string, h: Here, client: string, next: MoneyBook): Wrong | null {
  const now = next.clients.find((c) => c.id === client);
  const was = h.book.clients.find((c) => c.id === client);
  const deals = new Set([was?.dealId, now?.dealId, ...(was?.terms ?? []).map((t) => t.deal), ...(now?.terms ?? []).map((t) => t.deal)].filter((x): x is string => !!x));
  const id = was?.companyId ?? (was ? h.merlin.sure(was.name, was.site) : h.entries.find((e) => deals.has(e.id))?.companyId);
  if (!now || !id || now.companyId === id) return null;
  const made = was?.made === id;
  return { id, made, own: ownCompany(d, seed, memberId, id, made), now, deals };
}
/** The deals a client was won with are at the company it is now. A signed paper keeps the words it was signed with. */
function moveWins(d: State, memberId: string, w: Wrong, next: MoneyBook): NonNullable<Before["moved"]> {
  const to = next.clients.find((c) => c.id === w.now.id)?.companyId;
  if (!to) return [];
  const out: NonNullable<Before["moved"]> = [];
  for (const e of d.pipeline?.[memberId]?.entries ?? [])
    if (w.deals.has(e.id) && e.companyId === w.id) {
      e.companyId = to;
      out.push({ id: e.id, was: w.id, now: to });
    }
  return out;
}
/** "They signed" about a deal still on its way: it is a proposal for this tap. `own`: the agreement on file it was signed as. */
function withDeal({ source, signed }: Seen, id: string, h: Here): MoneySource {
  const e = h.entries.find((x) => x.id === id);
  if (!e || source.deals.some((x) => x.id === id) || !(P.isOpen(e.stage) || e.stage === "quiet")) return source;
  const deal = dealFrom(e, h.book.agreed?.[id], h.merlin.face(e.companyId), finder(source.clients), h.today);
  const own = signed.get(id);
  return deal ? { ...source, deals: [...source.deals, own ? { ...deal, own } : deal] } : source;
}

/** The record after a tap. Every client it did not touch stays as it is on file, internal ids and all; a won deal nobody touched here is not in it at all. */
function keptOf(h: Here, seen: Seen, now: MoneySource, op: MoneyOp): MoneyBook {
  const { book, merlin } = h;
  const { offers, away, source: was } = seen;
  const shown = new Map(was.clients.map((c) => [c.id, c]));
  const after = new Map(now.clients.map((c) => [c.id, c]));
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
    // A website typed on it says which company it is.
    if (op.op === "rename" && c && n.site && n.site !== c.site) {
      const there = merlin.find(undefined, n.site);
      if (there && !linked.has(there)) companyId = there;
    }
    const seatId = companyId ? (c?.seatId ?? offers.find((o) => o.seatId && o.companyId === companyId)?.seatId) : undefined;
    // An agreement whose signature was taken back waits here for as long as that can be undone. Signed again, it has no more to wait for, nor has what went on from it.
    const signed = new Set(n.terms.map((t) => t.deal));
    const waits: BookTerm[] = [];
    const gone = new Set<string>();
    for (const t of away.get(n.id) ?? []) {
      if ((t.deal && signed.has(t.deal)) || (!t.deal && t.replaces && gone.has(t.replaces)) || n.terms.some((x) => x.id === t.id)) gone.add(t.id);
      else waits.push(t);
    }
    const known = shown.get(n.id);
    const dealId = n.dealId ?? (known && !known.dealId ? c?.dealId : undefined);
    const made = companyId && c?.made === companyId ? { made: companyId } : {};
    return { ...rest, terms: waits.length ? [...n.terms, ...waits] : n.terms, ...(dealId ? { dealId } : {}), ...(companyId ? { companyId, ...made } : {}), ...(seatId ? { seatId } : {}) };
  };
  const clients: BookClient[] = [];
  const find = finder(now.clients);
  for (const c of book.clients) {
    const [w, n] = [shown.get(c.id), after.get(c.id)];
    if (n) clients.push(n === w ? c : back(n, c));
    // Only what waits for an Undo is left of them. Typed in again meanwhile, they are the client that was typed.
    else if (!w && !find({ name: c.name, ...(c.site ? { site: c.site } : {}), ...(c.companyId ? { company: T.pubId(c.companyId) } : {}) })) clients.push(c);
  }
  const had = new Set(book.clients.map((c) => c.id));
  for (const n of now.clients) if (!had.has(n.id) && n !== shown.get(n.id)) clients.push(back(n));

  const drafts = new Set(now.drafts.map((d) => d.id));
  const gone = new Set(was.drafts.filter((d) => !drafts.has(d.id)).map((d) => d.id));

  // Said not to be a client, or off the list: that seat, and that signing of that deal. Won again, it counts again.
  const not = new Set(book.not);
  const won = new Map(h.entries.filter((e) => e.stage === "won").map((e) => [e.id, e]));
  const drop = (id: string | undefined) => ((e) => e && not.add(signingOf(e)))(won.get(id ?? ""));
  const dealsOf = (list: readonly SourceClient[]) => new Set(list.flatMap((c) => c.terms.map((t) => t.deal)));
  const left = dealsOf(now.clients);
  for (const id of dealsOf(was.clients)) if (id && !left.has(id)) drop(id);
  const said = op.op === "notClient" ? offers.find((o) => o.id === op.suggestion) : undefined;
  if (said) {
    drop(said.id);
    if (said.seatId) not.add(said.seatId);
  }
  if (op.op === "removeClient") {
    const c = shown.get(op.client);
    const page = book.clients.find((x) => x.id === op.client)?.companyId;
    const same = (companyId: string) => companyId === page || (!!c && !!finder([c])({ ...merlin.face(companyId) ?? { name: LOCKED } }));
    drop(c?.dealId);
    for (const e of won.values()) if (same(e.companyId)) drop(e.id);
    for (const s of merlin.seats) if (same(s.companyId)) not.add(s.id);
    for (const t of away.get(op.client) ?? []) if (t.deal && t.won) not.add(`${t.deal}|${t.won}`);
  }
  // A won deal that turned out to be on the list already is not asked about again.
  if (op.op === "addClient" && op.term && op.suggestion && !left.has(op.suggestion)) drop(op.suggestion);
  return {
    ...book,
    clients,
    goal: now.goal,
    drafts: (book.drafts ?? []).filter((d) => !gone.has(d.id)),
    later: now.later,
    not: [...not],
    hide: now.hide ?? [],
    before: now.before ?? {},
    got: now.got ?? {},
    payers: (now.payers ?? []).map((p) => ((id) => (id ? { ...p, made: id } : p))(book.payers?.find((x) => x.id === p.id)?.made)),
    // With the switch off they are not on the page, so no tap there takes one away.
    heard: was.heard ? (now.heard ?? []) : (book.heard ?? []),
  };
}

/* ---------- the deal, in the Pipeline ---------- */

const dealNow = (e: P.PipelineEntry) => omit(e, "markUndo", "updatedAt");
/** What a tap changed on a deal, as the Pipeline itself keeps it for Undo. */
function undoOf(e: P.PipelineEntry, before: string, nowMs: number): Before["deal"] {
  P.keepUndo(e, before, nowMs);
  return e.markUndo && P.undoAtOf(e.markUndo) === new Date(nowMs).toISOString() ? { id: e.id, mark: plainCopy(e.markUndo), now: printOf(dealNow(e)) } : undefined;
}

/**
 * "Did Larkfield Energy sign?" in the member's own Pipeline, in the same change: signed, the deal is won; said yes, it waits at
 * Proposal. The deal is told that, and the month work starts. What they pay, typed here, stays here: the deal keeps its own
 * price, and nothing of it is written in its history. A deal that is won already is never changed from here. Returns that
 * change's own Undo.
 */
function tellPipeline(d: State, memberId: string, id: string, now: MoneySource, today: string, nowMs: number): Before["deal"] {
  const e = d.pipeline?.[memberId]?.entries.find((x) => x.id === id);
  if (!e || e.stage === "won") return undefined;
  const before = P.beforeTap(e);
  const deal = now.deals.find((x) => x.id === id);
  if (deal) {
    // Still a deal: said yes, not signed.
    if (e.stage !== "proposal") P.moveEntry(e, "proposal", nowMs);
    if (!deal.noStart) P.setTerms(e, { start: deal.start }, nowMs, today);
    e.saidYes = deal.saidYes ?? today;
  } else {
    const t = now.clients.flatMap((c) => c.terms).find((x) => x.deal === id);
    if (!t) return undefined;
    P.signDeal(e, monthOf(t.start ?? t.next ?? today), nowMs);
  }
  return undoOf(e, before, nowMs);
}

/**
 * A signed agreement came on file that a deal was waiting for: a SOW that was kept, a client typed by hand, "They signed" on one
 * that had not. That deal is won in the same change, whatever stage it was at, so no page shows it as still open, and one Undo
 * takes back both. Only an agreement this tap brought or signed does that: never a new price, a name or a last day. No deal, or
 * one that is won already: nothing in the Pipeline moves.
 */
function winWith(d: State, memberId: string, h: Here, was: MoneySource, now: MoneySource, next: MoneyBook): Before["deal"] {
  const signed = (list: readonly SourceClient[]) => new Map(list.flatMap((c) => c.terms.flatMap((t) => (t.unsigned ? [] : [[t.id, t] as const]))));
  const [before, after] = [signed(was.clients), signed(now.clients)];
  if (![...after.keys()].some((id) => !before.has(id))) return undefined;
  const at = finder(now.clients);
  const own = signedAs(h.entries, next, (e) => ((f) => (f ? at(f) : undefined))(h.merlin.face(e.companyId)), h.today);
  const [id, term] = [...own].find(([, t]) => after.has(t) && !before.has(t)) ?? [];
  const e = id && d.pipeline?.[memberId]?.entries.find((x) => x.id === id);
  if (!e) return undefined;
  const t = after.get(term!)!;
  const prev = P.beforeTap(e);
  // Pay typed in Money stays in Money: the deal is won at its own price, and learns only the month work starts.
  P.signDeal(e, monthOf(t.start ?? t.next ?? h.today), h.nowMs);
  // One deal, one agreement. It keeps its own id: moved back or lost, the deal leaves it on file as the member's own.
  next.clients = next.clients.map((c) => (c.terms.some((x) => x.id === term) ? { ...c, dealId: c.dealId ?? id, terms: c.terms.map((x) => (x.id === term ? { ...x, deal: id } : x)) } : c));
  if (next.agreed) next.agreed = omit(next.agreed, id!);
  return undoOf(e, prev, h.nowMs);
}

/** "Still real" on Money is the very tap of the Pipeline's own card: one record, on the deal itself. Returns that change's own Undo. */
function keepDeal(d: State, memberId: string, id: string, today: string, nowMs: number): Before["deal"] {
  const e = d.pipeline?.[memberId]?.entries.find((x) => x.id === id);
  if (!e) return undefined;
  const before = P.beforeTap(e);
  return P.keepReal(e, today, nowMs) ? undoOf(e, before, nowMs) : undefined;
}

/* ---------- POST /api/money ---------- */

/** What was asked, its company read on file. A locked one is not said back: only what the member typed is kept. */
function asked(raw: Record<string, unknown>, merlin: Merlin): MoneyOp {
  const op = omit(raw, "key", "dry", "today") as Record<string, unknown>;
  const known = (v: unknown): Record<string, unknown> => {
    const { company, ...x } = plain(v);
    const typed = nameIn(x.name);
    const alone = siteIn(typed);
    // An ending nobody would take for a website ("millbrook.example") is looked up on file as one all the same.
    const site = (x.site ? hostOf(typedText(x.site, 300)) : null) ?? alone ?? (/\s/.test(typed) ? null : hostOf(typed)) ?? undefined;
    // A name too long to keep is not looked up either.
    const id = company ? merlin.open(company) : x.suggestion || typed.length > MONEY_LIMITS.name ? null : merlin.find(alone ? undefined : typed, site);
    const on = id ? merlin.face(id) : null;
    return on ? { ...x, name: on.name, ...(on.site ? { site: on.site } : {}), company: on.company } : x;
  };
  if (op.op === "addClient" || op.op === "addPayer") return known(op) as unknown as MoneyOp;
  // The one that was picked, as it is on file. Its website alone changes nothing about who it is.
  if (op.op === "rename") return (op.name === undefined ? omit(op, "company") : known(op)) as unknown as MoneyOp;
  if (op.op === "addClients") return { ...op, clients: Array.isArray(op.clients) ? op.clients.map(known) : [] } as unknown as MoneyOp;
  return op as unknown as MoneyOp;
}
/** Cards that are done, by the day another one of theirs may come. */
function putAway(d: State, memberId: string, later: Record<string, string>, today: string): void {
  const b = ((d.money ??= {})[memberId] ??= { clients: [], since: today });
  b.later = { ...b.later, ...later };
}
/** Taps that name a client: the companies on file are looked up by name and website. */
const NAMING = new Set<unknown>(["addClient", "addClients", "rename", "keepDraft", "addPayer"]);
/** A tap is a few levels deep. One with a thousand would run every reader out of room, so nothing of it is read. */
const tooDeep = (v: unknown, left = 12): boolean => !!v && typeof v === "object" && (left === 0 || Object.values(v).some((x) => tooDeep(x, left - 1)));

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
  const raw = tooDeep(body) ? {} : plain(body);
  if (NAMING.has(raw.op)) await T.warmSiteNames();
  const { seed, s } = await served();
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const nowMs = Date.now();
  const h = hereOf(seed, s, me, raw.today, nowMs);
  const op = asked(raw, h.merlin);

  if (op.op === "renewalPlan") {
    const { source } = sourceOf(h);
    const r = renewalPlan(source, op);
    if (!r.ok) return { ...r, page: moneyPage(outside(source)) };
    const [c, kept] = [source.clients.find((x) => x.id === op.client)!, h.book.clients.find((x) => x.id === op.client)];
    const greet = () => personAt(h, c.dealId ?? c.terms.find((t) => t.deal)?.deal, kept?.companyId ?? (h.merlin.open(c.company) ?? undefined));
    const note = r.note && { to: null, ...plainNote({ to: greet(), me: { first: T.firstName(me.name), name: me.name }, ...planNote(r.note) }, s.voice?.[me.id]) };
    // The note is written: its card has done its work, and the next one comes when the next day to act on does.
    const done = note ? cardsOf(source, c.id).filter((m) => ["opt-out", "renew", "project"].includes(m.kind)) : [];
    const later = Object.fromEntries(done.map((m) => [m.id, plusDays(m.until ?? h.today, 1)] as const).filter(([id, day]) => !(source.later[id] >= day)));
    if (Object.keys(later).length) await T.mutate((d) => void putAway(d, me.id, later, h.today));
    return { ok: true, say: SAY.plan, page: moneyPage(outside({ ...source, later: { ...source.later, ...later } })), id: op.client, plan: { ...r.plan, note } };
  }
  if (raw.dry) {
    const seen = sourceOf(h);
    const r = op.op === "undo" ? ({ ok: false, say: NO.op } as const) : applyMoney(op.op === "wonTerms" || op.op === "dealExtra" ? withDeal(seen, op.deal, h) : seen.source, op, { id: "dry", at: new Date(nowMs).toISOString() });
    return r.ok ? { ok: true, say: r.say, page: moneyPage(outside(r.source)), dry: true, ...(r.id ? { id: r.id } : {}) } : r;
  }

  const key = typeof raw.key === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(raw.key) ? raw.key : null;
  const done = await T.mutate((d, sd): Done | null => {
    const who = memberByToken(sd, token, d);
    return who && tapIn(sd, d, who, op, key, h.merlin, raw.today, nowMs);
  });
  if (!done) return null;
  // The page as it is now, for a tap that was refused too: what it was about may have changed in another tab.
  const after = await served();
  return { ...done, page: moneyPage(outside(sourceOf(hereOf(after.seed, after.s, me, raw.today, nowMs)).source)) };
}
