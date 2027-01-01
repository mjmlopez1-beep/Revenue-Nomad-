/**
 * The company page's people, fractional seats and ways in, as data (pure, so the checks read them).
 * Both views of a company read these, so what one shows the other shows too:
 *
 *   coPeople      one list of the people at the company: Merlin's record of them (CoInfo.people, by
 *                 the server's plan, lock and California rules), and the member's own contacts who
 *                 work there and have no record yet (theirs alone, never anyone else's). The full
 *                 record's People tab and the Intelligence view's People list are both this list.
 *   reportLine    who decides there, and who a fractional in the member's function would report to:
 *                 from leadership titles already on file, the CEO for a small company or a C-level
 *                 seat, else the head of the member's function when one is on file. Null when
 *                 nobody with a leadership title is on file (the page says so, never a guess).
 *   seatsOf       the fractional seats on file, current and past: role, dates, and who held each as
 *                 the server lets the member see it (a name only where the cell holds one: public
 *                 names on United States seats only, never California, a locked company's holders
 *                 open with it, a fractional who hides their name stays hidden).
 *   seatWays      those seat holders as ways in: "Ana was their Fractional CTO" (the dates on the line
 *                 under it), with Message on Merlin for a member, Invite to connect where the seat has a
 *                 claim link, else their public profile. Never the member's own seat, and never a
 *                 current fractional in the member's own function (their client, owner rule F4).
 *   noPathSteps   no warm path: the three next steps (the leader, the company's own pages, a note).
 */
import { firstOrFormer } from "@/lib/formerName";
import { seatTitle } from "@/lib/seatTitle";
import { seatGoing, seatUndated } from "@/lib/seatNow";
import { wayInKind, type WayInKind } from "@/lib/wayIn";
import type { Cell, CompanyRec, EngagementRec, PersonRec } from "@/lib/tableTypes";
import type { CoInfo } from "../model";
import type { KnownPersonView } from "@/lib/paths/types";
import { FN_HEADS, calledDecider, cooDecides, decidesByTitle, deciderRank, isTopTitle, largeCompany, mayDecide, sizeOnFile, smallCompany } from "@/lib/decidesTitle";
import { namesOtherCompany } from "@/lib/titleCompany";
import { companyHiringNow, openOnFile, openRoleNow } from "@/lib/openNow";
import { byWork, untitledRole, workOfRec } from "@/lib/roleWork";
import { withCommas } from "@/lib/withCommas";

/** What these read of a company (CoInfo's own fields). */
export interface CoLike {
  c: Pick<CompanyRec, "id" | "hidden" | "cells" | "name"> & { leads?: CompanyRec["leads"] };
  people: { p: PersonRec; e: EngagementRec | null }[];
  engs: EngagementRec[];
}

const val = (c: Cell | undefined): string | null => (c?.s === "value" && c.v ? c.v : null);
/** A name compared loosely: case, accents and spacing aside. */
export const nameKey = (s: string | null | undefined) =>
  String(s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/* ---------- one list of the people there ---------- */

export interface CoPerson {
  /** "r:<record id>" or "k:<the member's own key>". */
  key: string;
  /** Merlin's record of them, when there is one. */
  p: PersonRec | null;
  e: EngagementRec | null;
  /** The member's own contact, when they know them. */
  k: KnownPersonView | null;
  /** Their name where the member may see it, else null. */
  name: string | null;
  title: string | null;
  rel: string | null;
  /** A decision maker, the hiring exec, or a leadership title, by Merlin's record only. */
  leader: boolean;
  /** `title` is the member's own word for them (their import), not the record's: it never makes them a decider. */
  titleMine?: true;
}

/** The title Merlin's record gives them, for who decides: never the member's own word for them. */
const recTitle = (x: CoPerson): string => (x.titleMine ? "" : (x.title ?? ""));

/** Relationships that make someone on file a decider. */
const DECIDES = /^(decision maker|hiring for the seat)$/i;
/** Leadership titles: who is listed as a leader. Never who decides for the member (lib/decidesTitle.ts). */
const LEAD_TITLE = /\b(ceo|cfo|coo|cro|cmo|cto|cpo|cio|cco|chro|chief|founder|co-?founder|owner|president|managing (director|partner)|general manager|gm|vp|svp|evp|vice president|head of|partner|principal)\b/i;
const NOT_LEAD = /\bassistant|\bexecutive assistant|\bea to\b|\bintern\b/i;
export const isLeaderTitle = (t: string | null | undefined) => !!t && LEAD_TITLE.test(t) && !NOT_LEAD.test(t);
/** Whom My Network calls a decision maker while the member has no function set. */
const DM_TITLE = /\b(ceo|cfo|cro|coo|cmo|cto|chief|founder|co-founder|president|owner|managing director|general manager|vp|vice president|head of|partner)\b/i;
const FRACTIONAL_TITLE = /\b(fractional|interim|advisor|consultant)\b/i;
/** My Network's "Decision makers": a contact who decides for the member's function where they work (lib/decidesTitle.ts calledDecider). */
export const contactDecides = (title: string | null | undefined, i: CoLike | null, fn: string | null | undefined): boolean =>
  calledDecider(title, fn, i && !i.c.hidden ? i.c.name : null, i ? sizeOnFile(i.c) : null, (t) => !!t && DM_TITLE.test(t) && !FRACTIONAL_TITLE.test(t));

/**
 * Everyone at the company the member can see a row for: each record on file (in the record's order),
 * then each of the member's own contacts who works there with no record (not one they set aside).
 * A contact matches a record by the record's id, else by the name the record shows.
 */
export function coPeople(i: CoLike, known: readonly KnownPersonView[] | null | undefined): CoPerson[] {
  const mine = (known ?? []).filter((k) => k.company === i.c.id && !k.away);
  const used = new Set<string>();
  const out: CoPerson[] = i.people.map(({ p, e }) => {
    const name = val(p.cells.name);
    const k = mine.find((x) => !used.has(x.key) && (x.record === p.id || (!!name && nameKey(x.name) === nameKey(name)))) ?? null;
    if (k) used.add(k.key);
    const title = val(p.cells.title) ?? (name ? k?.title ?? null : null);
    const titleMine = !val(p.cells.title) && !!title;
    const rel = val(p.cells.relationship);
    // A leader by the record only, and of this company ("CEO, Other Co" leads the other one: lib/titleCompany.ts): the member's own title for them (their import) never makes a record a decider.
    return { key: `r:${p.id}`, p, e, k, name, title, rel, leader: ((!!rel && DECIDES.test(rel)) || isLeaderTitle(val(p.cells.title))) && !namesOtherCompany(val(p.cells.title), i.c.name), ...(titleMine ? { titleMine: true as const } : {}) };
  });
  if (i.c.hidden) return out;
  for (const k of mine) {
    if (used.has(k.key) || out.some((x) => x.name && nameKey(x.name) === nameKey(k.name))) continue;
    used.add(k.key);
    // Someone only in the member's own contacts is a warm path, never a leader: an imported connection never fills
    // who decides, the likely hiring manager or who the role reports to on its own (outside test 2026-12-12: made-up
    // contacts in a LinkedIn file became a company's "likely hiring manager").
    out.push({ key: `k:${k.key}`, p: null, e: null, k, name: k.name, title: k.title, rel: null, leader: false, ...(k.title ? { titleMine: true as const } : {}) });
  }
  return out;
}

/** Leaders first (the top of the company first), then people the member knows, then the rest; otherwise as listed. */
export function leadersFirst(list: CoPerson[]): CoPerson[] {
  const rank = (x: CoPerson) => (x.leader ? (isTopTitle(recTitle(x)) ? 0 : 1) : x.k ? 2 : 3) * 10 + (x.name ? 0 : 1);
  return list
    .map((x, n) => ({ x, n }))
    .sort((a, b) => rank(a.x) - rank(b.x) || a.n - b.n)
    .map((y) => y.x);
}

/* ---------- who decides, and who the role reports to ---------- */

/** The top of the company, best first: the CEO, then the president, then a founder or owner (isTopTitle says who is one). */
const TOP_RANK = [/\b(ceo|chief executive)\b/i, /\bpresident\b/i, /\b(co-?founder|founder)\b/i, /\b(owner|managing director)\b/i];
/** The best head of `fn` on file, by the one list Warm Paths' routes use (lib/decidesTitle.ts FN_HEADS) (a CMO before a VP of Marketing before a CRO, for Marketing), never the top of the company. */
const headOf = (leaders: CoPerson[], fn: string | null): CoPerson | null => {
  const list = fn ? FN_HEADS[fn] : undefined;
  if (!list) return null;
  const rank = (x: CoPerson) => list.findIndex((r) => r.test(recTitle(x)));
  return leaders.filter((x) => rank(x) >= 0 && !isTopTitle(recTitle(x))).sort((p, q) => rank(p) - rank(q))[0] ?? null;
};
/** The COO, who decides for every function at a company of up to 200 people on file (lib/decidesTitle.ts cooDecides). */
const cooOf = (leaders: CoPerson[], size: string | null): CoPerson | null => leaders.find((x) => cooDecides(recTitle(x), size)) ?? null;
/** A C-level or top title: someone in it reports to the CEO. */
const C_LEVEL = /\b(c[a-z]{1,2}o|chief)\b/i;
/** Sizes where the CEO hires and manages a fractional directly: up to 50 people. */
const smallCo = (size: string | null) => smallCompany(size);

export interface ReportLine {
  /** Who decides there: the top of the company where it is on file, else the first leader. */
  top: CoPerson | null;
  /** Who a fractional in the member's function would report to, when it can be told from what is on file. */
  to: CoPerson | null;
  /** Why that person, in words: "the CEO, at a company of 11–50", "the head of Sales". */
  why: string | null;
}

/**
 * Who decides, and who the member's role would report to, from leaders on file only. `fn` is the
 * member's function, `title` their own title ("Fractional CTO"), `size` the company's employees.
 */
export function reportLine(list: CoPerson[], fn: string | null, title: string | null, size: string | null): ReportLine | null {
  const leaders = list.filter((x) => x.leader);
  if (!leaders.length) return null;
  const tops = leaders.filter((x) => isTopTitle(recTitle(x)));
  const topOf = (re: RegExp) => tops.find((x) => re.test(recTitle(x))) ?? null;
  const top = TOP_RANK.map(topOf).find(Boolean) ?? tops[0] ?? null;
  const head = headOf(leaders, fn);
  const cLevel = !!title && C_LEVEL.test(title.replace(/\bfractional\b|\binterim\b/gi, ""));
  const small = smallCo(size);
  let to: CoPerson | null = null;
  let why: string | null = null;
  if (cLevel || small) {
    to = top;
    why = top ? (small ? `the top of the company, at ${withCommas(size!.trim())} people` : "a C-level seat reports to the top of the company") : null;
  } else if (head) {
    to = head;
    why = `the head of ${fn} on file`;
  } else if (top) {
    to = top;
    why = `the top of the company, with no head of ${fn ?? "your function"} on file`;
  }
  // Nobody at the top on file, nor the head of the function: the COO, where the COO decides for it.
  const coo = cooOf(leaders, size);
  if (!to && coo) {
    to = coo;
    why = "the COO, at a company of up to 200 people";
  }
  return { top: top ?? coo ?? leaders.find((x) => !!x.name) ?? leaders[0], to, why };
}

/** Who decides at a company, from what is on file: the person the member's seat reports to, else the top. Never a leader the one rule says doesn't decide for them (lib/decidesTitle.ts). */
export function deciderOf(i: CoInfo, fn: string | null, title: string | null): CoPerson | null {
  const size = sizeOnFile(i.c);
  const r = reportLine(coPeople(i, undefined), fn, title, size);
  const p = r?.to ?? r?.top ?? null;
  return p && p.name && (p === r?.to || mayDecide(recTitle(p) || null, fn, i.c.name, size)) ? p : null;
}

/* ---------- the fractional seats on file ---------- */

/** "A fractional (name hidden)" (lib/tableFields NAME_HIDDEN): a fractional who keeps their name off their seats. */
export const NAME_HIDDEN_WORDS = "A fractional (name hidden)";

export interface SeatLine {
  id: string;
  e: EngagementRec;
  fn: string | null;
  role: string | null;
  /** "fractional CTO", "fractional Sales lead". */
  what: string;
  /**
   * Who held it as the member may see it. named: the name shows. locked: who held it is a fact they
   * can open (Merlin quotes it first). company: it opens with the company. hidden: the fractional
   * keeps their name off their seats. nobody: no name on file.
   */
  holder: "named" | "locked" | "company" | "hidden" | "nobody";
  name: string | null;
  active: boolean;
  /** No dates on file (lib/seatNow.ts): said as past, and its holder is still a peer (peerLine). */
  undated?: true;
  start: string | null;
  end: string | null;
  /** It ended and its end month is a locked fact (the member may open it): never "not on file". */
  endLocked?: boolean;
  endYear: string | null;
  /** A member on Merlin now (Message on Merlin). */
  member: boolean;
  /** The member's own seat. */
  you: boolean;
  /** Connect: the join link with the member's code, their sends and whether they joined (lib/connectCore.ts). */
  invite: { path: string; at?: string; n?: number; connected?: true } | null;
  /** A current fractional in the member's own function: their client, never a way in. */
  rival: boolean;
  /** Nobody has confirmed it yet (EngagementRec.unconfirmed): reads "Unconfirmed" and is left out of the seat count. */
  unconfirmed?: true;
}

/** Open roles there, counted apart from the seats on file (both views say "Plus 1 open role"). */
export const openRolesN = (i: Pick<CoLike, "engs">) => i.engs.filter((e) => openRoleNow(e)).length;
/** "Plus 1 open role, counted apart in Open roles.", or null with none. */
export const openRolesApart = (n: number) => (n ? `Plus ${n === 1 ? "1 open role" : `${withCommas(n)} open roles`}, counted apart in Open roles.` : null);
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2024-03" as "Mar 2024", "2024" as "2024". */
export const monthWords = (v: string | null) => {
  if (!v) return null;
  const m = /^(\d{4})(?:-(\d{2}))?/.exec(v);
  if (!m) return v;
  return m[2] && +m[2] >= 1 && +m[2] <= 12 ? `${MON[+m[2] - 1]} ${m[1]}` : m[1];
};
/** "Fractional CMO", from the role the member can see, else the function: one title everywhere (lib/seatTitle.ts). */
export function seatWhat(role: string | null, fn: string | null): string {
  return seatTitle(role, fn);
}

/** Every fractional seat on file there (open roles and firms' services left out), current first, then by when it ended. */
export function seatsOf(i: CoLike, myFn: string | null): SeatLine[] {
  const out: SeatLine[] = [];
  for (const e of i.engs) {
    if (openOnFile(e) || e.service) continue;
    const op = e.cells.operator;
    const fn = val(e.cells.function);
    const role = val(e.cells.role);
    const status = val(e.cells.status);
    const endRaw = val(e.cells.end);
    const endLocked = e.cells.end?.s === "locked";
    // Past where it ended (an end month, shown or locked, or the record says Ended) and where no dates are on file. A start
    // with no end is going, never "Past ... from Jun 2026" (owner, Dec 4 and Dec 23, 2026: lib/seatNow.ts).
    const active = seatGoing(e);
    const end = endRaw && endRaw !== "Ongoing" ? endRaw : null;
    const opV = op?.s === "value" ? op.v.trim() : "";
    const you = !!e.yours || (op?.s === "value" && !!op.member?.you);
    const holder: SeatLine["holder"] =
      op?.s === "value" && opV && opV !== NAME_HIDDEN_WORDS ? "named" : op?.s === "value" && opV === NAME_HIDDEN_WORDS ? "hidden" : op?.s === "locked" ? (i.c.hidden ? "company" : "locked") : "nobody"; // no holder cell at all is nobody on file: a way in is never promised without one
    const name = holder === "named" && !i.c.hidden ? opV : null;
    out.push({
      id: e.id,
      e,
      fn,
      role,
      what: seatWhat(role, fn),
      holder: holder === "named" && !name ? "company" : holder,
      name,
      active,
      ...(seatUndated(e) ? { undated: true as const } : {}),
      start: val(e.cells.start),
      end,
      ...(!active && !end && endLocked ? { endLocked: true } : {}),
      endYear: end ? (/^(\d{4})/.exec(end)?.[1] ?? null) : null,
      member: !!name && op?.s === "value" && !!op.member && !op.member.you,
      you,
      invite: name && !(op?.s === "value" && op.member) && e.invite ? e.invite : null,
      rival: (active || seatUndated(e)) && !!myFn && fn === myFn,
      ...(e.unconfirmed ? { unconfirmed: true as const } : {}),
    });
  }
  const key = (x: SeatLine) => (x.active ? "9999" : (x.end ?? x.start ?? "0000"));
  return out.sort((a, b) => key(b).localeCompare(key(a)));
}

/**
 * The seats panel's headline: "2 seats on file", counting only confirmed seats (audit b9). With only unconfirmed ones:
 * "1 unconfirmed seat".
 */
export function seatCountWords(seats: readonly Pick<SeatLine, "unconfirmed">[]): string {
  const n = seats.filter((x) => !x.unconfirmed).length;
  const u = seats.length - n;
  if (!n && u) return u === 1 ? "1 unconfirmed seat" : `${withCommas(u)} unconfirmed seats`;
  return `${n === 1 ? "1 seat" : `${withCommas(n)} seats`} on file`;
}

/** "Mar 2024 to Jun 2026", "since Mar 2024", "until 2026". */
export function seatDates(x: Pick<SeatLine, "start" | "end" | "active"> & { endLocked?: boolean }): string | null {
  const s = monthWords(x.start);
  const e = monthWords(x.end);
  if (x.active) return s ? `since ${s}` : "now";
  // One year or month at both ends ("2025 to 2025") reads as that year alone (owner audit 2026-12-03).
  if (s && e) return s === e ? s : `${s} to ${e}`;
  if (e) return `until ${e}`;
  // It ended with no end month to show: say so, never a bare "from Jun 2026" under Past.
  const noEnd = x.endLocked ? "end date locked" : "end date not on file";
  return s ? `from ${s}, ${noEnd}` : noEnd.charAt(0).toUpperCase() + noEnd.slice(1);
}

const firstWord = (n: string) => firstOrFormer(n, n);

/** The line under a fractional way in: when, as a sentence ("Since May 2026", "2024 to 2025"), and On Merlin. Never the title again. */
export function seatWayDates(s: Pick<SeatLine, "start" | "end" | "active" | "member"> & { endLocked?: boolean }): string | null {
  const d = seatDates(s);
  const when = d ? d.charAt(0).toUpperCase() + d.slice(1) : null;
  return [when, s.member ? "On Merlin" : null].filter(Boolean).join(" · ") || null;
}

export type SeatAct = "merlin" | "invite" | "profile" | "see" | "company";
export interface SeatWay {
  s: SeatLine;
  /** "Ana was their Fractional CTO", "Their current Fractional CMO works there now." */
  line: string;
  act: SeatAct;
}

/**
 * The company page's way in, by the one decision every page shares (lib/wayIn.ts): the best route found for the member
 * (someone they know who decides, an introduction, or a note straight to who decides) and the fractionals who held seats.
 */
export function companyWayKind(best: { between: number; src?: string } | null | undefined, seatWaysN: number, thereNow = false): WayInKind {
  return wayInKind({ know: !!best && best.between === 0 && best.src !== "direct", intro: !!best && best.between > 0, buyer: !!best && best.between === 0 && best.src === "direct", holder: seatWaysN > 0, thereNow });
}

/**
 * The fractionals who held seats there, as ways in: one a person, a named one first (a member on
 * Merlin, then one with a claim link, then a public profile), then the most recent. Never the
 * member's own seat, never a current fractional in their own function, never a seat with nobody
 * on file, and never a name the record doesn't show.
 */
/** The picture of whoever goes by this name at the company, from their seat there: every page draws the same one. */
export function picOf(i: CoInfo, name: string | null | undefined): EngagementRec["holderPic"] | null {
  if (!name) return null;
  const k = nameKey(name);
  for (const e of i.c.engagements) {
    const op = e.cells.operator as { s: string; v?: string } | undefined;
    if (e.holderPic && op?.s === "value" && op.v && nameKey(op.v) === k) return e.holderPic;
  }
  return null;
}

/** Its holder is a peer to catch up with, never asked for an introduction there: in the seat now, or no dates say they left (lib/seatNow.ts seatPeer). */
export const peerLine = (s: Pick<SeatLine, "active" | "undated"> | null | undefined): boolean => !!s && (s.active || !!s.undated);

/** The seat a name holds there now, else the latest they held: a fractional's note is a peer's (lib/outreachStory.ts peerNote). */
export function seatOfName(i: CoInfo, name: string | null | undefined, myFn: string | null = null): SeatLine | null {
  if (!name || i.c.hidden) return null;
  const k = nameKey(name);
  const mine = seatsOf(i, myFn).filter((s) => !s.you && s.name && nameKey(s.name) === k);
  return mine.find((s) => s.active) ?? mine[0] ?? null;
}

export function seatWays(seats: SeatLine[], /** The People list: a fractional there now in the member's own function is on it too, to catch up with. Never a way in. */ peers = false): SeatWay[] {
  const out: SeatWay[] = [];
  const seen = new Set<string>();
  for (const s of seats) {
    if (s.you || (s.rival && !(peers && s.name)) || s.holder === "nobody" || s.holder === "hidden") continue;
    // Named, but not someone the member can turn to (they asked not to be invited, or a block): the seat reads, with no button.
    if (s.name && !s.member && !s.invite && !s.e.askable) continue;
    if (s.name) {
      const k = nameKey(s.name);
      if (seen.has(k)) continue;
      seen.add(k);
    }
    // Short (owner, Dec 16, 2026): "Joshua is their Fractional CMO", the dates on the line under it (seatWayDates).
    const line = s.name
      ? `${firstWord(s.name)} ${s.active ? "is" : "was"} their ${s.what}`
      : s.active
        ? `Their current ${s.what} works there now.`
        : `Their former ${s.what}${s.endYear ? ` (until ${s.endYear})` : ""} may know who decides.`;
    const act: SeatAct = s.name ? (s.member ? "merlin" : s.invite ? "invite" : "profile") : s.holder === "locked" ? "see" : "company";
    out.push({ s, line, act });
  }
  const rank = (w: SeatWay) => ({ merlin: 0, invite: 1, profile: 2, see: 3, company: 4 })[w.act] * 2 + (w.s.active ? 0 : 1);
  return out.map((w, n) => ({ w, n })).sort((a, b) => rank(a.w) - rank(b.w) || a.n - b.n).map((x) => x.w);
}

/**
 * Warm Paths before any import: the past fractionals Merlin already knows, one way in a company
 * (its best named seat holder, as seatWays ranks them), in the order given (best fit first), at
 * most `max`. Only names the record shows; a locked company's holders open with it, so it has none here.
 */
export function pastFractionalRoutes<C extends CoLike>(cos: readonly C[], myFn: string | null, max = 5): { i: C; way: SeatWay }[] {
  const out: { i: C; way: SeatWay }[] = [];
  for (const i of cos) {
    if (out.length >= max) break;
    if (i.c.hidden) continue;
    const way = seatWays(seatsOf(i, myFn)).find((w) => !!w.s.name);
    if (way) out.push({ i, way });
  }
  return out;
}

/** A way in before any import (Warm Paths): a named past fractional at a company the member can see, or one described at a locked company. */
export interface BeforeWay<C> {
  i: C;
  way: SeatWay;
  /** The company is locked: the way in is described ("Their former fractional CTO may know who decides"), and who it is opens with the company. */
  locked: boolean;
}

/**
 * Warm Paths before any import, by the name rules: first the named past fractionals at companies the
 * member can see (pastFractionalRoutes: a United States seat's public name only, never a Californian,
 * never a fractional who hides their name, never the member's own seat or a current fractional in their
 * own function), then, to fill up to `max`, the ones at locked companies, described and never named
 * (the company itself is described by its free facts, never named, wherever it is shown). One a company,
 * in the order given (best fit first).
 */
export function beforeImportWays<C extends CoLike>(cos: readonly C[], myFn: string | null, max = 5): BeforeWay<C>[] {
  const out: BeforeWay<C>[] = pastFractionalRoutes(cos, myFn, max).map((x) => ({ ...x, locked: false }));
  for (const i of cos) {
    if (out.length >= max) break;
    if (!i.c.hidden) continue;
    const way = seatWays(seatsOf(i, myFn)).find((w) => !w.s.name && w.act === "company");
    if (way) out.push({ i, way, locked: true });
  }
  return out;
}

/** A LinkedIn people search for a name (Find them on LinkedIn, as the record's seat rows have it). A link out; nothing is read back. */
export const profileSearch = (name: string, company?: string | null) =>
  `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent([name, company].filter(Boolean).join(" "))}`;

/* ---------- no warm path: three next steps ---------- */

export interface NoPathSteps {
  /** Step 1: the leader the role would report to (or who decides), or null when nobody with a leadership title is on file. */
  leader: CoPerson | null;
  leaderWhy: string | null;
  /** Step 2: the company's own pages to look on. */
  team: { href: string; label: string } | null;
  site: { href: string; label: string } | null;
  page: { href: string; label: string } | null;
  /** Step 3: a note to the leader by name, else to whoever decides. */
  draftTo: CoPerson | null;
}

/** A plain web address as an https link, else null. */
export function webLink(raw: string | null | undefined): string | null {
  const v = String(raw ?? "").trim();
  if (!v || /[\s<>"'`\\]/.test(v)) return null;
  const full = /^https?:\/\//i.test(v) ? v : `https://${v.replace(/^\/\//, "")}`;
  try {
    const u = new URL(full);
    return (u.protocol === "https:" || u.protocol === "http:") && /\.[a-z]{2,}$/i.test(u.hostname) && !u.username && !u.password ? u.toString() : null;
  } catch {
    return null;
  }
}

/** The company's LinkedIn company page, as given (never a person's page), else null. */
export function linkedInCompany(raw: string | null | undefined): string | null {
  const li = webLink(raw);
  const m = li ? /^(https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/company\/[^/?#]+)/i.exec(li) : null;
  return m ? m[1] : null;
}
/** The company's people on LinkedIn, narrowed to a function's words when given ("marketing"). A link out; nothing is read back. */
export function linkedInPeople(raw: string | null | undefined, words?: string | null): string | null {
  const co = linkedInCompany(raw);
  if (!co) return null;
  return `${co}/people/${words ? `?keywords=${encodeURIComponent(words.toLowerCase())}` : ""}`;
}

/* ---------- the open roles behind the signal ---------- */

export interface OpenRoleLine {
  id: string;
  title: string;
  fn: string | null;
  /** How the work is done: Fractional, Interim, Contract. */
  type?: string | null;
  /** The day the posting says it was posted, else the day Merlin first saw it (YYYY-MM-DD), else null. */
  posted: string | null;
  /** True when `posted` is the day the board gave (not the day Merlin first saw it). */
  boardDay: boolean;
  /** The posting, when the member can see it (an https link). */
  href: string | null;
  rate: string | null;
  /** The company's own opening, not one it lists for a client (lib/openNow.ts companyHiringNow). */
  own: boolean;
}

/** Every open role there now: title, function, when, the posting link, newest first. A role the member can't see yet keeps its link closed. */
export function openRolesOf(i: Pick<CoLike, "engs">): OpenRoleLine[] {
  // Fractional first (lib/roleWork.ts), each kind newest first.
  const day = (e: CoLike["engs"][number]) => String(e.posted ?? e.opened ?? "").slice(0, 10);
  return byWork(i.engs.filter((e) => openRoleNow(e)).sort((a, b) => day(b).localeCompare(day(a))))
    .map((e) => {
      const fn = val(e.cells.function);
      const posted = (e.posted ?? e.opened ?? null)?.slice(0, 10) ?? null;
      return { id: e.id, title: val(e.cells.role) ?? (fn && fn !== "Other" ? untitledRole(fn, workOfRec(e)) : "An open fractional role"), fn, posted, boardDay: !!e.posted, href: webLink(val(e.cells.posting)), rate: val(e.cells.rate), type: val(e.cells.type), own: companyHiringNow(e) };
    });
}

/**
 * The function the signals point to: the function most of the company's own open roles are in (the member's own first when it is one of
 * them), else the member's function. Who decides for that function is the likely hiring manager.
 */
export function hireFnOf(i: Pick<CoLike, "engs">, myFn: string | null): string | null {
  const n = new Map<string, number>();
  for (const r of openRolesOf(i)) if (r.own && r.fn && r.fn !== "Other") n.set(r.fn, (n.get(r.fn) ?? 0) + 1);
  if (myFn && n.has(myFn)) return myFn;
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? myFn;
}

export interface HiringManager {
  /** The person on file who most likely hires for `fn`: its head, else the top of the company. Null when neither is on file. */
  person: CoPerson | null;
  /** Who that is, in words, whether on file or not: "the head of Marketing", "the CEO". */
  role: string;
  /** Why: "Their open roles are in Marketing." */
  why: string | null;
}

/** The likely hiring manager for the function the signals point to, from leaders on file only (never a guess at a name). */
export function hiringManager(list: CoPerson[], fn: string | null, size: string | null, fromRoles: boolean): HiringManager {
  const leaders = list.filter((x) => x.leader);
  const head = headOf(leaders, fn);
  const top = TOP_RANK.map((re) => leaders.find((x) => isTopTitle(recTitle(x)) && re.test(recTitle(x)))).find(Boolean) ?? null;
  const small = smallCo(size);
  // With no head or top of the company by title: who is on file as hiring for the seat or as a decision maker, the same
  // people Warm Paths' routes end on (lib/paths/ways.ts deciderAt), so this page never says Merlin doesn't know who hires
  // while a route there names their decision maker (owner release gate 2026-12-04).
  // Never the head of another function (a CTO marked as a decision maker, for a Marketing fractional: owner beta 2026-12-04).
  const stand = (x: CoPerson) => deciderRank(recTitle(x) || null, fn, small, largeCompany(size), size);
  const fits = (x: CoPerson) => stand(x) !== null;
  // Best first, as the routes rank them (lib/decidesTitle.ts pickDecider).
  const stands = (x: CoPerson) => stand(x) ?? 99;
  const onFile = leaders.find((x) => /^hiring for the seat$/i.test(x.rel ?? "") && fits(x)) ?? leaders.filter((x) => /^decision maker$/i.test(x.rel ?? "") && fits(x)).sort((a, b) => stands(a) - stands(b))[0] ?? cooOf(leaders, size);
  // At a small company (up to 50 people) the CEO first: they hire and manage the fractional (lib/decidesTitle.ts deciderRank).
  // Elsewhere the head of the member's function first, then the CEO where the company is not an enterprise (owner beta
  // 2026-12-04: at a company of 1,000+, a Marketing fractional writes to the CMO, never the CEO or the CTO).
  const large = largeCompany(size);
  const person = (small ? (top ?? head) : (head ?? (large ? null : top))) ?? onFile;
  const role = person ? (person === head ? `the head of ${fn}` : person === top ? "the top of the company" : person && cooDecides(recTitle(person), size) ? "the COO" : "their decision maker on file") : fn && large ? `the head of ${fn}` : fn && !small ? `the head of ${fn}, or the CEO` : "the CEO or founder";
  const why = fn ? (fromRoles ? `Their open roles are in ${fn}.` : `You work in ${fn}.`) : null;
  return { person, role, why };
}

/** The three steps when there is no warm path, from what is on file only. */
export function noPathSteps(i: CoLike, line: ReportLine | null): NoPathSteps {
  const leader = line?.to ?? line?.top ?? null;
  const teamUrl = webLink(i.c.leads?.fns.find((l) => l.how === "team page" && l.url)?.url);
  const site = webLink(val(i.c.cells.website));
  // A LinkedIn company page opens on its people; anything else on LinkedIn is never called their company page (owner beta
  // 2026-12-03: "that's not their company page, that's their LinkedIn page"): it is labelled LinkedIn.
  const liPeople = linkedInPeople(val(i.c.cells.linkedin));
  return {
    leader,
    leaderWhy: line?.to && line.why ? line.why : null,
    team: teamUrl ? { href: teamUrl, label: "Team page" } : null,
    site: site ? { href: site, label: "Website" } : null,
    page: liPeople ? { href: liPeople, label: "LinkedIn: their people" } : null,
    draftTo: leader?.name ? leader : null,
  };
}

/* ---------- the people to target: warm paths in and direct paths in ---------- */

/** One person in a group, with the short tags the row shows ("You know them", "Decides", "Your role reports here"). */
export interface PathPerson {
  x: CoPerson;
  tags: ("known" | "decides" | "hiring" | "reports" | "top")[];
}

/**
 * The company page's people, grouped (both views): who could be a warm path in or a direct path in.
 *
 *   warm     people the member knows there (their own sources), then the fellow fractionals who held seats there
 *            (seatWays: never the member's own seat, never a current fractional in their function, named only
 *            where the record shows the name)
 *   direct   who decides: decision makers and leaders by title, the hiring leader for the seat, and who a
 *            fractional in the member's function would report to (reportLine), the top of the company first
 *   rest     everyone else on file
 *
 * Someone the member knows who also decides by Merlin's record is a warm path (tagged Decides). Someone only in the
 * member's own contacts is never tagged Decides, Top or Your role reports here. From what is on file only.
 */
export function pathsIn(list: CoPerson[], line: ReportLine | null, ways: SeatWay[], fn: string | null = null, size: string | null = null): { warm: PathPerson[]; seats: SeatWay[]; direct: PathPerson[]; rest: CoPerson[] } {
  const tagsOf = (x: CoPerson): PathPerson["tags"] => {
    const t: PathPerson["tags"] = [];
    if (x.k) t.push("known");
    if (line?.top?.key === x.key && isTopTitle(recTitle(x))) t.push("top");
    if (/^hiring for the seat$/i.test(x.rel ?? "")) t.push("hiring");
    // Someone the member knows decides only by Merlin's own rule (lib/decidesTitle.ts, the one Warm Paths' routes use):
    // a Head of Operations they know, for a Sales fractional, is a way in, never tagged Decides.
    // Only by what Merlin's record says: someone only in the member's own contacts is "You know them", never Decides.
    else if (x.k ? !!x.p && ((!!x.rel && DECIDES.test(x.rel) && mayDecide(recTitle(x) || null, fn, null, size)) || decidesByTitle(val(x.p.cells.title), fn, null, size)) : x.leader && mayDecide(recTitle(x) || null, fn, null, size)) t.push("decides");
    if (line?.to?.key === x.key) t.push("reports");
    return t;
  };
  const warm: PathPerson[] = [];
  const direct: PathPerson[] = [];
  const rest: CoPerson[] = [];
  for (const x of list) {
    const tags = tagsOf(x);
    if (x.k) warm.push({ x, tags });
    else if (tags.some((t) => t !== "known")) direct.push({ x, tags });
    else rest.push(x);
  }
  // Who the role reports to, then the top of the company, then the hiring leader, then other deciders; named first.
  const rank = (p: PathPerson) => (p.tags.includes("reports") ? 0 : p.tags.includes("top") ? 1 : p.tags.includes("hiring") ? 2 : 3) * 2 + (p.x.name ? 0 : 1);
  direct.sort((a, b) => rank(a) - rank(b));
  return { warm, seats: ways, direct, rest };
}
