/**
 * Warm paths from your history (owner approved the mockups, Dec 19, 2026): what the member's own seats connect them to,
 * as the cards and rows the app draws. Server only. Each part only while its switch is on: investors (a history firm's
 * new company, companies that share a backer with a seat, a company's backers) with RN_INVESTOR_HISTORY=1, people moves
 * with RN_PEOPLE_MOVES=1. Both off: nothing, and no page draws anything new.
 *
 *  - Crystal Ball's cards sit beside the daily signals (owner call 1): only the ones outside the ideal client (the ones
 *    inside are daily signals already), plus the companies that share a backer. Never counted in the daily count.
 *  - Headlines (owner call 5, lib/investors/graph.ts dealHeadline): "just acquired" for a buyout, platform, add-on or control
 *    deal, "just invested in" for a minority stake, only when the source says which; else "just added ... to its portfolio".
 *  - A member's history is theirs alone (owner call 3): read only for the signed-in member, never a pod's or anyone's.
 *  - A company locked for the member is "this company", with no logo and no name anywhere in the answer.
 *  - A person a page marks as in California is never named (lib/people/moves.ts).
 */
import { firstOrFormer } from "../formerName";
import { isCommittedState, tableInternals as T, type Member, type Seed, type State } from "../table";
import { companyFacts, detectSignals, detectSignalsSliced } from "../radar/signals";
import { inIcp } from "../radar/match";
import { backersOf, dealHeadline, historyWords, investorHistoryEnabled } from "../investors/graph";
import { shortFirm } from "../investors/types";
import { peopleMovesEnabled, type PersonMove } from "../people/moves";
import { movesOf } from "../people/fromState";

const DAY = 86_400_000;
/** How far back a history card reaches. */
export const HISTORY_DAYS = 90;
/** Cards of each kind on Crystal Ball. */
export const HISTORY_CARDS_EACH = 3;

/** A company as the member may see it: a locked one has no name and no site. */
export interface HistoryCo {
  id: string;
  name: string | null;
  domain: string | null;
}
export interface HistoryPerson {
  name: string;
  first: string;
}
export interface HistoryCard {
  key: string;
  kind: "investor" | "backer" | "people-move";
  co: HistoryCo;
  outside: boolean;
  head: string;
  line: string | null;
  person: HistoryPerson | null;
  /** The member's seat company it comes through. */
  seat: HistoryCo | null;
  /** The congratulations note (people moves, named only): sent only when the member taps Send. */
  note: { toName: string; subject: string; body: string } | null;
  at: string;
}
/** One company on Your map's "From your history" and the company page's Ways in. */
export interface HistoryWay {
  co: HistoryCo;
  outside: boolean;
  kinds: ("investor" | "backer" | "worked-with")[];
  /** The map row's line. */
  line: string;
  /** The company page's rows, each a headline and a line. */
  rows: { kind: "backer" | "worked-with"; head: string; line: string; firms?: string[]; person?: HistoryPerson | null; note?: HistoryCard["note"] }[];
  at: string;
}
export interface HistoryView {
  on: { investors: boolean; moves: boolean };
  cards: HistoryCard[];
  ways: HistoryWay[];
}
export interface CompanyBackers {
  total: number;
  /** How many of them backed one of the member's seat companies. */
  fromHistory: number;
  seat: HistoryCo | null;
  rows: { name: string; since: string | null; seat: string | null }[];
}

const nameKey = (n: string) => n.trim();
const firstOf = (name: string) => firstOrFormer(name, name);
/** "Acme Logistics" -> "Acme" for a button ("Open Acme"); a one-word name stays whole. */
export const shortCo = (name: string) => {
  const w = name.trim().split(/\s+/);
  return w.length > 1 && w[0].length >= 3 ? w[0] : name.trim();
};
/** The map row's short words for a deal: "Summit Growth bought Acme.", "Harbor Capital invested in Quarry.", "Pine Ridge added Tidewater." */
const mapDeal = (firm: string, co: string, inv: Parameters<typeof dealHeadline>[2]) => dealHeadline(firm, co, inv).replace(" just ", " ").replace(" to its portfolio", "");
const andList = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** The words for each part (kept here so the checks read them). */
export const HISTORY_WORDS = {
  tabInvestor: "Your investor",
  tabPerson: "Someone you worked with",
  outside: "Outside your ideal client",
  section: "From your history",
  thisCompany: "this company",
} as const;

export function congratsNote(first: string, co: string, title: string | null, seat: string, me: string): { subject: string; body: string } {
  const role = title ? ` as ${title}` : "";
  return {
    subject: `Congrats on ${co}`,
    body: `Hi ${first},\n\nCongratulations on joining ${co}${role}. It was great working with you at ${seat}.\n\nWould love to catch up and hear what you're building there.\n\n${firstOf(me)}`,
  };
}

interface Ctx {
  seed: Seed;
  s: State;
  me: Member;
  g: ReturnType<typeof T.graph>;
  fits: (companyId: string) => boolean;
  co: (companyId: string) => HistoryCo;
}
function ctxOf(seed: Seed, s: State, me: Member): Ctx {
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const tracks = T.tracksOf(seed, s);
  const icp = T.idealIcpOf(seed, s, me.id);
  return {
    seed,
    s,
    me,
    g,
    fits: (id) => {
      const f = companyFacts(g, s, id);
      return !!f && inIcp(icp, f);
    },
    co: (id) => {
      const c = g.companies.get(id);
      const hidden = !c || T.identityHidden(g, s, idx, tracks, me, id);
      const site = hidden ? null : (T.live(c, s, "website") as string | null | undefined) ?? null;
      return { id: T.pubId(id), name: hidden ? null : c!.name, domain: site ? site.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/.*$/, "").toLowerCase() : null };
    },
  };
}
const coWords = (c: HistoryCo) => c.name ?? HISTORY_WORDS.thisCompany;
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * The hour's signal pass the history reads (investorNews), worked out in steps first on a served state (lib/radar/steps.ts):
 * read at once it held the server's thread seconds on production's table. Call it, then read the history at the same `nowMs`.
 */
export async function warmHistory(seed: Seed, s: State, nowMs: number): Promise<void> {
  if (!investorHistoryEnabled() || !isCommittedState(s)) return;
  await T.prepare(seed, s);
  const hour = Math.floor(nowMs / 3_600_000) * 3_600_000;
  await detectSignalsSliced(seed, s, hour - HISTORY_DAYS * DAY, hour);
}

/** A history firm's new companies for the member (internal ids), newest first. */
function investorNews(x: Ctx, nowMs: number) {
  const hist = new Map(T.historyFirmsOf(x.seed, x.s, x.me.id).map((h) => [h.firmId, h.via] as const));
  if (!hist.size) return [];
  const own = T.memberOwnCompanyIds(x.seed, x.s, x.me.id);
  // On the hour, so every read in that hour shares one list of signals (detectSignals keeps it per state and window).
  const hour = Math.floor(nowMs / 3_600_000) * 3_600_000;
  return detectSignals(x.seed, x.s, hour - HISTORY_DAYS * DAY, hour)
    .filter((g) => (g.kind === "investor-new-company" || g.kind === "investor-add-on") && !!g.inv && hist.has(g.inv.firmId) && !own.has(g.companyId) && !g.standing)
    .map((g) => ({ g, via: hist.get(g.inv!.firmId)! }));
}

function moveCard(x: Ctx, m: PersonMove): Omit<HistoryCard, "key" | "kind"> {
  const co = x.co(m.toCompanyId);
  const seat = x.co(m.fromCompanyId);
  const seatName = x.g.companies.get(m.fromCompanyId)?.name ?? "";
  const person = m.name ? { name: m.name, first: firstOf(m.name) } : null;
  const role = m.title ? ` as ${m.title}` : "";
  const head = person ? `${person.name} joined ${coWords(co)}${role}.` : `Someone you worked with joined ${coWords(co)}${role}.`;
  const note = person ? { toName: person.name, ...congratsNote(person.first, co.name ?? "the new company", m.title ?? null, seatName, x.me.name) } : null;
  return { co, outside: !x.fits(m.toCompanyId), head, line: `You worked together at ${seatName}.`, person, seat, note, at: m.at };
}

/** The member's history: Crystal Ball's cards and the map's rows. Theirs alone. */
export function historyViewOf(seed: Seed, s: State, me: Member, nowMs = Date.now()): HistoryView {
  const on = { investors: investorHistoryEnabled(), moves: peopleMovesEnabled() };
  const out: HistoryView = { on, cards: [], ways: [] };
  if (!on.investors && !on.moves) return out;
  const x = ctxOf(seed, s, me);
  const own = T.memberOwnCompanyIds(seed, s, me.id);
  const ways = new Map<string, HistoryWay>();
  const way = (id: string, at: string) => {
    let w = ways.get(id);
    if (!w) ways.set(id, (w = { co: x.co(id), outside: !x.fits(id), kinds: [], line: "", rows: [], at }));
    if (at > w.at) w.at = at;
    return w;
  };
  const lines = new Map<string, string[]>();
  const addLine = (id: string, t: string) => lines.set(id, [...(lines.get(id) ?? []), t]);

  if (on.moves) {
    for (const m of movesOf(seed, s, me.id, nowMs)) {
      if (own.has(m.toCompanyId) || !x.g.companies.has(m.toCompanyId)) continue;
      const c = moveCard(x, m);
      if (c.outside) out.cards.push({ key: `pm:${c.co.id}:${m.key}`, kind: "people-move", ...c });
      const w = way(m.toCompanyId, m.at);
      if (!w.kinds.includes("worked-with")) w.kinds.push("worked-with");
      const who = c.person?.name ?? "Someone you worked with";
      w.rows.push({ kind: "worked-with", head: `${who} works here now`, line: c.line ?? "", person: c.person, note: c.note });
      addLine(m.toCompanyId, `${who} joined${m.title ? ` as ${m.title}` : ""}.`);
    }
  }
  if (on.investors) {
    for (const { g, via } of investorNews(x, nowMs)) {
      const co = x.co(g.companyId);
      const seatName = x.g.companies.get(via[0])?.name ?? "";
      const outside = !x.fits(g.companyId);
      const head = cap(dealHeadline(g.inv!.firm, coWords(co), g.inv!));
      if (outside) out.cards.push({ key: `iv:${g.key}`, kind: "investor", co, outside, head, line: historyWords(shortFirm(g.inv!.firm), seatName), person: null, seat: x.co(via[0]), note: null, at: g.at });
      const w = way(g.companyId, g.at);
      if (!w.kinds.includes("investor")) w.kinds.push("investor");
      addLine(g.companyId, mapDeal(g.inv!.firm, co.name ? shortCo(co.name) : "this company", g.inv!));
    }
    const firms = s.investors?.firms ?? {};
    const sisters = T.sisterCompaniesOf(seed, s, me.id).filter((c) => !own.has(c.companyId) && x.g.companies.has(c.companyId));
    for (const c of sisters) {
      const names = c.firmIds.map((id) => firms[id]?.name).filter((n): n is string => !!n).map(nameKey);
      if (!names.length) continue;
      const seatName = x.g.companies.get(c.via[0])?.name ?? "";
      const co = x.co(c.companyId);
      const at = backersOf(s.investors, c.companyId).map((b) => b.firstSeen).sort().pop() ?? new Date(nowMs).toISOString();
      const w = way(c.companyId, at);
      if (!w.kinds.includes("backer")) w.kinds.push("backer");
      w.rows.push({ kind: "backer", head: `Shares a backer with ${shortCo(seatName)}`, line: `You held a seat at ${seatName}.`, firms: names.slice(0, 3) });
      addLine(c.companyId, `Shares a backer with ${seatName}.`);
      out.cards.push({
        key: `sb:${co.id}`,
        kind: "backer",
        co,
        outside: w.outside,
        head: `${cap(coWords(co))} and ${seatName} share a backer.`,
        line: names.length > 1 ? `${andList(names.slice(0, 2))} back both.` : `${names[0]} backs both.`,
        person: null,
        seat: x.co(c.via[0]),
        note: null,
        at,
      });
    }
  }
  const byNew = <X extends { at: string }>(a: X, b: X) => b.at.localeCompare(a.at);
  // One card a company: a person first, then a deal (a stated one before "added"), then a shared backer.
  const seen = new Set<string>();
  const rank = (c: HistoryCard) => (c.kind === "people-move" ? 0 : c.kind === "investor" ? (/ to its portfolio\.$/.test(c.head) ? 2 : 1) : 3);
  const one = [...out.cards].sort((a, b) => rank(a) - rank(b) || byNew(a, b)).filter((c) => !seen.has(c.co.id) && (seen.add(c.co.id), true));
  const each = (k: HistoryCard["kind"]) => one.filter((c) => c.kind === k).sort(byNew).slice(0, HISTORY_CARDS_EACH);
  out.cards = [...each("people-move"), ...each("investor"), ...each("backer")];
  // The map's line: its two strongest facts, short.
  out.ways = [...ways.entries()].map(([id, w]) => ({ ...w, line: (lines.get(id) ?? []).slice(0, 2).join(" ") })).sort((a, b) => b.kinds.length - a.kinds.length || byNew(a, b));
  return out;
}

/** One company's part: its ways in from the member's history, and its backers (RN_INVESTOR_HISTORY). Null when locked or unknown. */
export function companyHistoryOf(seed: Seed, s: State, me: Member, companyId: string, nowMs = Date.now()): { way: HistoryWay | null; backers: CompanyBackers | null } | null {
  const on = { investors: investorHistoryEnabled(), moves: peopleMovesEnabled() };
  if (!on.investors && !on.moves) return null;
  const x = ctxOf(seed, s, me);
  const co = x.co(companyId);
  if (!co.name) return null;
  const way = historyViewOf(seed, s, me, nowMs).ways.find((w) => w.co.id === co.id) ?? null;
  let backers: CompanyBackers | null = null;
  if (on.investors) {
    const list = backersOf(s.investors, companyId).filter((b) => !b.past);
    const firms = s.investors?.firms ?? {};
    const hist = new Map(T.historyFirmsOf(seed, s, me.id).map((h) => [h.firmId, h.via] as const));
    const rows = list
      .filter((b) => firms[b.firmId])
      .map((b) => {
        const via = hist.get(b.firmId);
        const seatName = via ? (x.g.companies.get(via.find((v) => v !== companyId) ?? via[0])?.name ?? null) : null;
        const day = b.dealDate ?? (b.source === "portfolio" ? b.firstSeen : null);
        return { name: firms[b.firmId].name, since: day ? day.slice(0, 4) : null, seat: via && !via.every((v) => v === companyId) ? seatName : null };
      })
      .sort((a, b) => Number(!!b.seat) - Number(!!a.seat) || a.name.localeCompare(b.name));
    if (rows.length) {
      const seatRow = rows.find((r) => r.seat);
      const seatId = seatRow ? [...hist.entries()].find(([id]) => firms[id]?.name === seatRow.name)?.[1].find((v) => v !== companyId) : undefined;
      backers = { total: rows.length, fromHistory: rows.filter((r) => r.seat).length, seat: seatId ? x.co(seatId) : null, rows };
    }
  }
  return { way, backers };
}
