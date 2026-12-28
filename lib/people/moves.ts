/**
 * People moves (owner, Dec 19, 2026): someone the member worked with at one of their seats moved to another company.
 * That company is on the member's radar as a warm way in, even outside their ideal client. Off unless RN_PEOPLE_MOVES=1.
 *
 *  - workedWith(member): people at companies where the member held a seat, with whether their time there overlapped the
 *    seat when Merlin knows both. From what Merlin already keeps: the leaders a company's own team page listed (and the
 *    ones it listed before, State.peopleSeen), the people on file at the company, and the member's own connections file,
 *    contacts CSV and Google contacts whose company is the seat's company. The member's own: never anyone else's.
 *  - Moves, three ways: (i) the member's own connections file, upload to upload (lib/radar/wave1.ts movedBetween, with
 *    the old company kept while this is on), for any title in any function; (ii) a team page shows a known person at a
 *    new company (matched by name and prior company); (iii) a Google contact whose saved company is the seat's company
 *    now writes from another company's domain.
 *  - Never a LinkedIn message's words, never a Sales Navigator id. A person a page marks as in California is never named
 *    (lib/california.ts): "Someone you worked with at Northwind Health". Counts only in logs.
 *  - A person only the member's Google account knows (googleOnly) is named on that member's own screens (lib/history/view.ts)
 *    and in no signal: a signal goes by email, Slack, webhook, workflow and connector.
 *
 * Pure: no I/O, nothing from lib/table.ts, so the signals, the warm paths and the checks all read it.
 */
import { californian } from "../california";

/** The switch. Off by default; with it off nothing here runs and nothing it would keep is kept. */
export const peopleMovesEnabled = (env: Record<string, string | undefined> = process.env) => env.RN_PEOPLE_MOVES === "1";

/** A move counts as news for this many days. */
export const MOVE_DAYS = 90;
/** A person a team page listed before and no longer does is remembered this long (State.peopleSeen). */
export const SEEN_KEEP_DAYS = 730;
/** At most this many people left-the-page rows are kept in all. */
export const SEEN_MAX = 20_000;
const DAY = 86_400_000;

/** A person's name folded for matching: two words at least ("Dana Kim"), case, accents and punctuation aside. "" for one word. */
export function personKey(name: string | null | undefined): string {
  const words = String(name ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z' -]+/g, " ")
    .replace(/['-]/g, "")
    .split(/\s+/)
    .filter((w) => w && !/^(?:mr|mrs|ms|dr|jr|sr|ii|iii|iv|phd|mba|cpa)$/.test(w));
  return words.length >= 2 ? `${words[0]} ${words[words.length - 1]}` : "";
}
const flat = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();

/* ---------- what comes in ---------- */

/** One of the member's own seats: the company, and its months when on file (YYYY-MM, or a year). */
export interface SeatSpan {
  companyId: string;
  from?: string | null;
  to?: string | null;
}
/** A leader a company's own team page lists now (State.leaders). */
export interface LeaderNow {
  companyId: string;
  name: string;
  title?: string;
  since?: string;
  /** When they joined, where the page tells of other jobs there since. */
  joined?: string;
  /** Not a leader on file: only that this company's page names them, so they have not left (LeadersRecord.more and aside). */
  still?: true;
  seenAt: string;
  california?: boolean;
}
/** State.peopleSeen: a named leader a team page listed before and no longer does. Public names only, kept where names may be. */
export interface PeopleSeenRow {
  /** personKey of the name. */
  k: string;
  /** The name as the page gave it. */
  n: string;
  companyId: string;
  title?: string;
  /** First and last seen on that page (ISO). */
  seenAt: string;
  goneAt: string;
  /** The page marked them in California: never named. */
  ca?: true;
}
/** Someone on file at a company (Merlin's people records). */
export interface PersonOnFile {
  companyId: string;
  name: string;
  title?: string;
  location?: string;
  california?: boolean;
}
/** A row of the member's own connections file, as kept (lib/paths/types.ts LinkedInRow). */
export interface ConnectionRow {
  f: string;
  l: string;
  c?: string;
  p?: string;
  u?: string;
}
/** A connection whose company changed between two of the member's files (MovedRow), with the old company (`w`) when kept. */
export interface MovedConnection {
  k: string;
  c: string;
  p: string;
  at: string;
  w?: string;
}
/** A person in the member's own Google network, at the company their address matched (internal id). */
export interface NetworkPersonAt {
  companyId: string;
  name?: string;
  title?: string;
  /** The company on their saved contact (the member's own words). */
  org?: string;
  /** When the source was read (ISO). */
  at: string;
}

/**
 * What every member's answer reads the same, by company and by name: the leaders team pages list, those they no longer list,
 * the people on file. Worked out once for a table (publicPeople) and read by each member's, never written to. Nothing a member
 * gave (connections, contacts, Google) is ever in it: those are read inside that member's own call.
 */
export interface PublicPeople {
  leadersAt: ReadonlyMap<string, readonly Placed<LeaderNow>[]>;
  leadersBy: ReadonlyMap<string, readonly Placed<LeaderNow>[]>;
  seenAt: ReadonlyMap<string, readonly Placed<PeopleSeenRow>[]>;
  peopleAt: ReadonlyMap<string, readonly Placed<PersonOnFile>[]>;
  /** The companies whose team page lists a name now. */
  nowAt: ReadonlyMap<string, ReadonlySet<string>>;
}
/** A row, its name's key, and its place in the table's own order (kept, so an answer never depends on how it was found). */
interface Placed<X> {
  x: X;
  k: string;
  i: number;
}
/** Steps run to the end, at once: the plain function each of them is. */
function whole<T>(g: Generator<void, T>): T {
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}
export const publicPeople = (x: PublicRows): PublicPeople => whole(publicPeopleSteps(x));
type PublicRows = { leaders: readonly LeaderNow[]; seen: readonly PeopleSeenRow[]; people: readonly PersonOnFile[] };
/** publicPeople in steps: a stop every 128 rows, for the shared pass to give the thread back at (lib/radar/steps.ts). */
export function* publicPeopleSteps(x: PublicRows): Generator<void, PublicPeople> {
  let n = 0;
  const add = <V>(m: Map<string, V[]>, k: string, v: V) => {
    const l = m.get(k);
    if (l) l.push(v);
    else m.set(k, [v]);
  };
  const leadersAt = new Map<string, Placed<LeaderNow>[]>();
  const leadersBy = new Map<string, Placed<LeaderNow>[]>();
  const nowAt = new Map<string, Set<string>>();
  for (const [i, l] of x.leaders.entries()) {
    if ((++n & 127) === 0) yield;
    const p = { x: l, k: personKey(l.name), i };
    if (l.still) {
      if (p.k) nowAt.set(p.k, (nowAt.get(p.k) ?? new Set()).add(l.companyId));
      continue;
    }
    add(leadersAt, l.companyId, p);
    if (!p.k) continue;
    add(leadersBy, p.k, p);
    nowAt.set(p.k, (nowAt.get(p.k) ?? new Set()).add(l.companyId));
  }
  const seenAt = new Map<string, Placed<PeopleSeenRow>[]>();
  for (const [i, r] of x.seen.entries()) {
    if ((++n & 127) === 0) yield;
    add(seenAt, r.companyId, { x: r, k: r.k, i });
  }
  const peopleAt = new Map<string, Placed<PersonOnFile>[]>();
  for (const [i, p] of x.people.entries()) {
    if ((++n & 127) === 0) yield;
    add(peopleAt, p.companyId, { x: p, k: personKey(p.name), i });
  }
  return { leadersAt, leadersBy, seenAt, peopleAt, nowAt };
}
/** The rows under these keys, in the table's own order. */
const under = <X>(m: ReadonlyMap<string, readonly Placed<X>[]>, keys: Iterable<string>): Placed<X>[] => [...keys].flatMap((k) => m.get(k) ?? []).sort((a, b) => a.i - b.i);

export interface MovesInput {
  seats: SeatSpan[];
  leaders: LeaderNow[];
  seen: PeopleSeenRow[];
  people: PersonOnFile[];
  /** publicPeople of the three above, when the caller has it (one for every member); else worked out here. */
  shared?: PublicPeople;
  connections: ConnectionRow[];
  moved: MovedConnection[];
  /** The one-way key a moved row carries for a profile link (lib/radar/wave1.ts). */
  movedKey: (profile: string) => string;
  csv: { n: string; c?: string; t?: string }[];
  google: NetworkPersonAt[];
  /** A company on Merlin by the name a file gives (one company of that name only), else null. */
  companyByName: (name: string) => string | null;
  /** A company's name. */
  nameOf: (companyId: string) => string;
  nowMs: number;
  /** The latest a move's own date may be, when that is later than nowMs (the hour's pass, lib/radar/signals.ts hourEnd). */
  hiMs?: number;
}

/* ---------- worked with ---------- */

/** Someone the member worked with: at one of their seat companies. Theirs alone. */
export interface WorkedWith {
  key: string;
  name: string;
  companyId: string;
  title?: string;
  /** Where Merlin knows them from. */
  src: "team-page" | "people" | "connections" | "csv" | "google";
  /** Their time there overlapped the seat: true, false, or null when Merlin doesn't know both. */
  overlap: boolean | null;
  /** Never named (California). */
  hidden: boolean;
}

/** "2024-03" or "2024" as a month number, the end of the year for a year alone when it closes a span. */
function monthNo(v: string | null | undefined, end: boolean): number | null {
  const m = /^(\d{4})(?:-(\d{2}))?/.exec(flat(v));
  if (!m) return null;
  return Number(m[1]) * 12 + (m[2] ? Number(m[2]) - 1 : end ? 11 : 0);
}
const isoMonth = (iso: string) => monthNo(iso.slice(0, 7), false);
/** Two spans overlap, when both are known (an open end is now). */
function overlaps(seat: SeatSpan, from: number | null, to: number | null, nowMs: number): boolean | null {
  const a = monthNo(seat.from, false);
  const b = /ongoing|present|active/i.test(flat(seat.to)) || !seat.to ? isoMonth(new Date(nowMs).toISOString()) : monthNo(seat.to, true);
  if (a === null || b === null || (from === null && to === null)) return null;
  return (from ?? -Infinity) <= b && (to ?? Infinity) >= a;
}

/**
 * The people the member worked with: everyone Merlin knows at one of their seat companies, each person once per
 * company (the source that knows most first). Pure.
 */
export const workedWith = (x: MovesInput): WorkedWith[] => whole(workedWithSteps(x));
/** workedWith in steps: a stop every 128 rows of the member's own files (30,000 rows at most, lib/paths/types.ts). */
function* workedWithSteps(x: MovesInput): Generator<void, WorkedWith[]> {
  let n = 0;
  const seats = new Map<string, SeatSpan[]>();
  for (const s of x.seats) seats.set(s.companyId, [...(seats.get(s.companyId) ?? []), s]);
  const out = new Map<string, WorkedWith>();
  const put = (w: WorkedWith) => {
    if (!w.key) return;
    const k = `${w.companyId}|${w.key}`;
    const had = out.get(k);
    if (!had) return void out.set(k, w);
    if (had.overlap === null && w.overlap !== null) had.overlap = w.overlap;
    had.title ??= w.title;
    if (w.hidden) had.hidden = true;
  };
  const over = (companyId: string, from: number | null, to: number | null) => {
    const vals = (seats.get(companyId) ?? []).map((s) => overlaps(s, from, to, x.nowMs));
    return vals.includes(true) ? true : vals.includes(false) && !vals.includes(null) ? false : null;
  };
  const pub = x.shared ?? (yield* publicPeopleSteps(x));
  for (const { x: l, k } of under(pub.leadersAt, seats.keys())) {
    put({ key: k, name: flat(l.name), companyId: l.companyId, ...(l.title ? { title: flat(l.title) } : {}), src: "team-page", overlap: over(l.companyId, monthNo(l.since, false), null), hidden: !!l.california });
  }
  for (const { x: r } of under(pub.seenAt, seats.keys())) {
    put({ key: r.k, name: r.n, companyId: r.companyId, ...(r.title ? { title: r.title } : {}), src: "team-page", overlap: over(r.companyId, isoMonth(r.seenAt), isoMonth(r.goneAt)), hidden: !!r.ca });
  }
  for (const { x: p, k } of under(pub.peopleAt, seats.keys())) {
    put({ key: k, name: flat(p.name), companyId: p.companyId, ...(p.title ? { title: flat(p.title) } : {}), src: "people", overlap: null, hidden: californian(p) });
  }
  for (const r of x.connections) {
    if ((++n & 127) === 0) yield;
    const companyId = r.c ? x.companyByName(r.c) : null;
    if (!companyId || !seats.has(companyId)) continue;
    const name = flat(`${r.f} ${r.l}`);
    put({ key: personKey(name), name, companyId, ...(r.p ? { title: flat(r.p) } : {}), src: "connections", overlap: null, hidden: false });
  }
  for (const r of x.csv) {
    if ((++n & 127) === 0) yield;
    const companyId = r.c ? x.companyByName(r.c) : null;
    if (!companyId || !seats.has(companyId)) continue;
    put({ key: personKey(r.n), name: flat(r.n), companyId, ...(r.t ? { title: flat(r.t) } : {}), src: "csv", overlap: null, hidden: false });
  }
  for (const p of x.google) {
    if ((++n & 127) === 0) yield;
    // At the seat company by their address now, or by the company on their saved contact.
    const at = seats.has(p.companyId) ? p.companyId : p.org ? x.companyByName(p.org) : null;
    if (!at || !seats.has(at) || !p.name) continue;
    put({ key: personKey(p.name), name: flat(p.name), companyId: at, ...(p.title ? { title: flat(p.title) } : {}), src: "google", overlap: null, hidden: false });
  }
  return [...out.values()];
}

/* ---------- moves ---------- */

/** Someone the member worked with at a seat company, now at another company on Merlin. */
export interface PersonMove {
  key: string;
  /** Null when they may not be named (California). */
  name: string | null;
  fromCompanyId: string;
  toCompanyId: string;
  title?: string;
  /** When Merlin saw the move (ISO). */
  at: string;
  how: "connections" | "team-page" | "contacts";
  /** Only the member's Google account knows them: named on the member's own screens alone, never in what leaves Merlin. */
  googleOnly?: true;
}

/**
 * The people Merlin may name to the member beyond their own screens: in a file they uploaded, or listed at one of their
 * seat companies by its team page or on file there (never one a page marks as in California). By personKey. Pure.
 */
export const namedBeyondGoogle = (x: MovesInput): Set<string> => whole(namedBeyondGoogleSteps(x));
function* namedBeyondGoogleSteps(x: MovesInput): Generator<void, Set<string>> {
  let n = 0;
  const out = new Set((yield* workedWithSteps({ ...x, connections: [], csv: [], google: [] })).filter((w) => !w.hidden).map((w) => w.key));
  for (const r of x.connections) {
    if ((++n & 127) === 0) yield;
    out.add(personKey(`${r.f} ${r.l}`));
  }
  for (const r of x.csv) {
    if ((++n & 127) === 0) yield;
    out.add(personKey(r.n));
  }
  out.delete("");
  return out;
}

/**
 * The moves of people the member worked with, in the last MOVE_DAYS: each person once (their latest move), never to
 * one of the member's own seat companies. Pure.
 */
export const detectMoves = (input: MovesInput): PersonMove[] => whole(detectMovesSteps(input));
/** detectMoves in steps, for the pass over every member (fromState.ts): one member's files at the limit are no hold of the thread. */
export function* detectMovesSteps(input: MovesInput): Generator<void, PersonMove[]> {
  let n = 0;
  const pub = input.shared ?? (yield* publicPeopleSteps(input));
  const x = { ...input, shared: pub };
  const seatIds = new Set(x.seats.map((s) => s.companyId));
  const known = yield* workedWithSteps(x);
  const byKey = new Map<string, WorkedWith[]>();
  for (const w of known) byKey.set(w.key, [...(byKey.get(w.key) ?? []), w]);
  const fresh = (iso: string) => {
    const ms = Date.parse(iso);
    return Number.isFinite(ms) && ms <= (x.hiMs ?? x.nowMs) && x.nowMs - ms <= MOVE_DAYS * DAY;
  };
  const out = new Map<string, PersonMove>();
  const put = (m: PersonMove) => {
    if (seatIds.has(m.toCompanyId) || m.toCompanyId === m.fromCompanyId) return;
    const had = out.get(m.key);
    if (!had || had.at < m.at) out.set(m.key, m);
  };

  // (i) The member's own connections file, upload to upload: the old company is a seat company, the new one is on Merlin.
  const nameOfMoved = new Map<string, ConnectionRow>();
  if (x.moved.some((m) => m.w && fresh(m.at)))
    for (const r of x.connections) {
      if ((++n & 127) === 0) yield;
      if (r.u) nameOfMoved.set(x.movedKey(r.u), r);
    }
  for (const m of x.moved) {
    if ((++n & 127) === 0) yield;
    if (!m.w || !fresh(m.at)) continue;
    const from = x.companyByName(m.w);
    const to = x.companyByName(m.c);
    if (!from || !to || !seatIds.has(from)) continue;
    const row = nameOfMoved.get(m.k);
    const name = row ? flat(`${row.f} ${row.l}`) : "";
    put({ key: personKey(name) || `k:${m.k}`, name: name || null, fromCompanyId: from, toCompanyId: to, ...(m.p ? { title: flat(m.p) } : {}), at: m.at, how: "connections" });
  }

  // (ii) A team page lists a known person at another company, and they are no longer listed at the seat company.
  for (const { x: l, k } of under(pub.leadersBy, byKey.keys())) {
    const was = byKey.get(k);
    if (!was || seatIds.has(l.companyId) || !fresh(l.seenAt)) continue;
    // A new leader there (not one who has been there over a year by the page's own words).
    const since = monthNo(l.since ?? l.joined, false);
    if (since !== null && (isoMonth(new Date(x.nowMs).toISOString()) ?? 0) - since > 12) continue;
    for (const w of was) {
      if (w.src !== "team-page" && w.src !== "people") continue;
      // Still listed at the seat company: the same name at two companies is no move.
      if (pub.nowAt.get(k)?.has(w.companyId)) continue;
      const left = pub.seenAt.get(w.companyId)?.find((r) => r.k === k)?.x;
      if (left && left.goneAt > l.seenAt) continue;
      put({ key: k, name: w.hidden || l.california ? null : flat(l.name), fromCompanyId: w.companyId, toCompanyId: l.companyId, ...(l.title ? { title: flat(l.title) } : {}), at: l.seenAt, how: "team-page" });
    }
  }

  // (iii) A Google contact saved at a seat company now writes from another company's address.
  // Who may be named is read once, and only when someone moved: it goes through the whole of their connections file.
  let beyond: Set<string> | null = null;
  for (const p of x.google) {
    if ((++n & 127) === 0) yield;
    if (!p.org || !p.name || !fresh(p.at)) continue;
    const from = x.companyByName(p.org);
    if (!from || !seatIds.has(from) || p.companyId === from) continue;
    const k = personKey(p.name);
    if (!k) continue;
    beyond ??= yield* namedBeyondGoogleSteps(x);
    put({ key: k, name: flat(p.name), fromCompanyId: from, toCompanyId: p.companyId, ...(p.title ? { title: flat(p.title) } : {}), at: p.at, how: "contacts", ...(beyond.has(k) ? {} : { googleOnly: true as const }) });
  }
  return [...out.values()].sort((a, b) => b.at.localeCompare(a.at) || a.key.localeCompare(b.key));
}

/* ---------- what changes on a team page ---------- */

/**
 * The named leaders a team page listed before and no longer does: kept as State.peopleSeen rows (an earlier row for
 * the same person and company is replaced), oldest let go after SEEN_KEEP_DAYS. Only names the page gave, kept where
 * names may be (the caller passes the names it keeps). Pure: returns the new list.
 */
export function noteLeftPage(
  seen: readonly PeopleSeenRow[],
  companyId: string,
  before: readonly { name?: string; title?: string; seenAt?: string; california?: boolean }[],
  after: readonly { name?: string }[],
  nowIso: string,
): PeopleSeenRow[] {
  const nowMs = Date.parse(nowIso);
  const still = new Set(after.map((a) => personKey(a.name)).filter(Boolean));
  let out = seen.filter((r) => nowMs - Date.parse(r.goneAt) <= SEEN_KEEP_DAYS * DAY);
  for (const b of before) {
    const k = personKey(b.name);
    if (!k || still.has(k)) continue;
    out = out.filter((r) => !(r.k === k && r.companyId === companyId));
    out.push({ k, n: flat(b.name), companyId, ...(b.title ? { title: flat(b.title).slice(0, 120) } : {}), seenAt: b.seenAt ?? nowIso, goneAt: nowIso, ...(b.california ? { ca: true as const } : {}) });
  }
  return out.slice(-SEEN_MAX);
}

/* ---------- words (the signal now, the cards later) ---------- */

/** "Dana Kim, who you worked with at Northwind Health, joined Acme Logistics as VP Sales." Unnamed: "Someone you worked with at ...". */
export function moveWords(m: Pick<PersonMove, "name" | "title">, from: string, to: string): string {
  const who = m.name ? `${m.name}, who you worked with at ${from},` : `Someone you worked with at ${from}`;
  return `${who} joined ${to}${m.title ? ` as ${m.title}` : ""}.`;
}
/** moveWords' line inside a signal, as kept with a delivery or waiting to go: who, their seat company, and where it was read. */
const NAMED_LINE = /^(Still a good time · )?(.+?), who you worked with at (.+?), joined(?: as .*?)?( · From (?:your own contacts|your own connections file|their team page).*)?$/;
/**
 * A line kept from before, without a name only Google knows (and without the title beside it). `may`: the person may
 * still be named (namedBeyondGoogle). Any other line stays as it is. `lead`: the company's name in front of the line. Pure.
 */
export function unnamedLine(line: string, may: (key: string) => boolean, lead = ""): string {
  if (!line.includes(", who you worked with at ")) return line;
  const front = lead && line.startsWith(`${lead} `) ? `${lead} ` : "";
  const m = NAMED_LINE.exec(line.slice(front.length));
  // Read from their uploaded file or a team page: it stands as it was said.
  if (!m || (m[4] && !m[4].startsWith(" · From your own contacts")) || may(personKey(m[2]))) return line;
  return `${front}${m[1] ?? ""}Someone you worked with at ${m[3]} joined${m[4] ?? ""}`;
}
/** The warm path's label. */
export const WORKED_WITH_HERE = "Someone you worked with works here now";
