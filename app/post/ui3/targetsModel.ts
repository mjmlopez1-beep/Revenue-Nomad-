/**
 * Companies' lists as pure functions (no browser, no Node imports), so the page (useTargets in data.ts) and the
 * server's paged read (lib/targetsPage.ts, GET /api/table?targets=…) work them out the same way: every company with
 * its fit, open role, ways in and lists; Opportunities, All Companies, In pipeline and Watching; the two question
 * tiles, the quick filters and the search; and every count the page shows, on every company.
 */
import type { Me } from "@/lib/tableTypes";
import type { WarmRow } from "@/lib/paths/types";
import { chipCount, hiringFit, hiringNowTest, hiringOf, hiringScoped } from "@/lib/countRules";
import { ownCompanyIds } from "@/lib/matchRules";
import { startMs as msOf } from "@/lib/hired";
import { raisedWithin } from "@/lib/funding/types";
import { HIRE_KINDS, fracHires, hiredLike, type HireKind } from "@/lib/fracHires";
import { FUNCTIONS } from "@/lib/tableFields";
import type { RadarSigView } from "@/lib/radar/types";
import { coFitFacts, icpEmpty, icpFitCount, isFirm, roleDay, type CoInfo } from "../model";
import { byOrder, choicesOf, coFactsOf, coFilters, dayOf, mixed, narrows, passesFacts, sigOf, SIGS, type CoChoices, type CoFilters, type Sig } from "./companies/filters";
import { fit7, isGoodFit, isWarm, numWord, openRole, type Fit7, type OpenRole } from "./model";

export interface TRow {
  i: CoInfo;
  fit: Fit7;
  role: OpenRole | null;
  /**
   * Hiring for the member's expertise now: an open role in their function (any open role while they
   * have no function set). The one test behind "Who's hiring for my expertise?", the Hiring now chip,
   * My Network's gold Hiring now and the Opportunities list, so every count agrees (acceptance F17).
   */
  hire: boolean;
  /** Crystal Ball sees a dated sign there that they need the member's function (TargetsInput.signs), and it fits their ideal client. */
  sign?: true;
  /** What that sign says, on the page (lib/targetsPage.ts sends it). */
  said?: RadarSigView | null;
  /** The kind of signal its card is about, as the server says it (the new page). */
  sig?: Sig;
  /** The member said Not now, and it is not back yet (RN_NEED). */
  notNow?: true;
  /**
   * The member's own: a client now or before (a seat they hold or held, a former employer), or a deal they
   * won (lib/matchRules.ts ownCompanyIds). Never a prospect: not in Opportunities, never "hiring for my expertise".
   */
  own: boolean;
  /** Ways in there through people the member knows (GET /api/paths counts), or null. */
  ways: { n: number; first: number; at?: number } | null;
  /** Warm paths' row: who the best way in goes through. */
  warm: WarmRow | null;
  /**
   * A way in from the member's own file waits here until the company is opened (WarmView.lockedAt): who stays hidden,
   * but it counts as a way in (Companies' "Ways in"), and the row says to open it.
   */
  lockedWay: boolean;
  /** Where Merlin's picks put it (TargetsInput.picks). */
  rank?: number;
  /** One of the best fits, there because too little else is (OPPS_LEAST). */
  fill?: true;
  saved: boolean;
  hidden: boolean;
  inPipe: boolean;
  /** Its deal is open (Target to Proposal): what "Your pipeline" lists, as Pipeline's board counts it. */
  open: boolean;
}

/** What the rows read besides the table: ways in, Warm paths, the pipeline, and the member's Saved and Hidden. */
export interface TargetsInput {
  counts: Record<string, { n: number; first: number; at?: number }> | null;
  warm: readonly WarmRow[] | null;
  lockedAt: readonly string[] | null;
  /** The companies with a dated sign of need in the member's function (lib/needSigns.ts, RN_NEED). Null while it is off. */
  signs?: readonly string[] | null;
  /** What the sign at each says (RN_NEED). */
  said?: ReadonlyMap<string, RadarSigView> | null;
  /** The companies they said Not now to (RN_NEED). */
  off?: readonly string[] | null;
  /** Where Merlin's picks put a company (lib/needSigns.ts readNeed): higher first, 0 for the rest, -1 for one they put away. Null while RN_NEED is off. */
  picks?: Readonly<Record<string, number>> | null;
  inPipe: ReadonlySet<string>;
  /** Of those, the ones whose deal is open. Left out: every one of them. */
  open?: ReadonlySet<string>;
}

type MeLike = Me;

/** The part of a row that comes from the company and the member alone (fit, role, own, hiring). */
export function baseRows(infos: readonly CoInfo[], me: MeLike) {
  const own = ownCompanyIds({ clients: me.clients, yours: infos.filter((i) => i.engs.some((e) => e.yours)).map((i) => i.c.id) });
  return infos.map((i) => {
    const role = openRole(i, me.function ?? null);
    const mine = own.has(i.c.id);
    // Hiring for the member's expertise: the one test every "hiring now" count reads (lib/countRules.ts hiringNowTest), so
    // the tile, the chip and Opportunities agree with Home and onboarding. Outside the ideal client is not "hiring for you".
    return { i, fit: fit7(i, me), role, own: mine, hire: !mine && hiringNowTest(i, me) === "fit" };
  });
}

/** Every row, with ways in, Warm paths, the pipeline and the member's lists. */
export function targetRows(base: ReturnType<typeof baseRows>, me: MeLike, x: TargetsInput): TRow[] {
  const saved = new Set(me.ui3Saved ?? []);
  const hidden = new Set(me.ui3Hidden ?? []);
  const warmBy = new Map((x.warm ?? []).map((r) => [r.id, r]));
  const lockedAt = new Set(x.lockedAt ?? []);
  const signs = new Set(x.signs ?? []);
  const off = new Set(x.off ?? []);
  const rows: TRow[] = base.map((b) => ({
    ...b,
    ...(x.picks?.[b.i.c.id] ? { rank: x.picks[b.i.c.id] } : {}),
    // The sign is Crystal Ball's; the ideal client is the lists' own, as for a company hiring now.
    ...(signs.has(b.i.c.id) && !b.own && !isFirm(b.i.c) && hiringFit(me.icp, coFitFacts(b.i.c)) === "fit" ? { sign: true as const, ...((v) => (v ? { said: v } : {}))(x.said?.get(b.i.c.id)) } : {}),
    ...(off.has(b.i.c.id) ? { notNow: true as const } : {}),
    ways: x.counts?.[b.i.c.id] ?? null,
    warm: warmBy.get(b.i.c.id) ?? null,
    lockedWay: lockedAt.has(b.i.c.id) && !!b.i.c.hidden,
    saved: saved.has(b.i.c.id),
    hidden: hidden.has(b.i.c.id),
    inPipe: x.inPipe.has(b.i.c.id),
    open: (x.open ?? x.inPipe).has(b.i.c.id),
  }));
  if (x.picks && !icpEmpty(me.icp)) {
    const n = rows.filter(TAB_HAS.opps).length;
    if (n < OPPS_LEAST)
      for (const r of rows.filter((r) => !TAB_HAS.opps(r) && !r.hidden && !r.fit.client && !r.own && !r.notNow && !((r.rank ?? 0) < 0) && !r.inPipe && !isFirm(r.i.c) && hiringFit(me.icp, coFitFacts(r.i.c)) === "fit").sort(byFit).slice(0, OPPS_LEAST - n)) r.fill = true;
  }
  return rows;
}
/** Opportunities never holds fewer than this while companies fit the member's ideal client (owner, Dec 31, 2026: 3 to 5 always stand out). */
export const OPPS_LEAST = 5;
const byFit = (a: TRow, b: TRow) => b.fit.order - a.fit.order || Number(!!b.role) - Number(!!a.role) || a.i.c.name.localeCompare(b.i.c.name);

/** The four lists, each in its own order. */
export function targetLists(rows: TRow[]) {
  const visible = rows.filter((r) => !r.hidden);
  /**
   * Opportunities: hiring for the member's function now, or a good fit for their practice that is
   * hiring or has a warm way in (someone between the member and the company). Best fit first, then hiring.
   * Kept as built for the owner's review (coordinator, 2026-11-25): a thin ideal client gives few
   * traits, so hiring in the member's own function always counts.
   */
  const opps = visible
    // The member's own client is not an opportunity to win: it shows under All companies, marked as theirs.
    .filter(TAB_HAS.opps)
    // Best fit first, then hiring in the member's own function (owner audit 2026-12-03: the top row is a top fit).
    .sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0) || b.fit.order - a.fit.order || Number(b.hire) - Number(a.hire) || (b.ways?.n ?? 0) - (a.ways?.n ?? 0) || a.i.c.name.localeCompare(b.i.c.name));
  const all = [...visible].sort(byFit);
  // Saved is folded into the pipeline (competitive audit section 7: one "keep this" list): the In pipeline tab lists the
  // pipeline's companies and any saved before the fold (Profile ui3Saved is kept as it was, nothing is moved or lost).
  const saved = rows.filter(TAB_HAS.saved);
  // Watching: the companies the member follows (the table's "following" view), hidden from the lists or not.
  const watching = rows.filter(TAB_HAS.watching);
  // Hired a fractional before (lib/fracHires.ts): the most hires first, then the latest.
  const hires = (r: TRow) => fracHires(r.i.c);
  const friendly = visible.filter(TAB_HAS.friendly).sort((a, b) => hires(b).n - hires(a).n || startMs(hires(b).last) - startMs(hires(a).last) || a.i.c.name.localeCompare(b.i.c.name));
  const hiring = visible.filter(TAB_HAS.hiring).sort((a, b) => b.fit.order - a.fit.order || (b.ways?.n ?? 0) - (a.ways?.n ?? 0) || a.i.c.name.localeCompare(b.i.c.name));
  return { rows, opps, all, saved, watching, friendly, hiring, hiddenN: rows.length - visible.length };
}
/** A hire's month in ms; none on file is the oldest. */
export const startMs = (m: string | null): number => ((x) => (Number.isFinite(x) ? x : 0))(msOf(m));
export type TargetLists = ReturnType<typeof targetLists>;

/** The row says a way in (its own, one waiting at a locked company, or one through a contact never in touch): what the "Ways in" chip counts and lists. */
export const hasWayIn = (r: Pick<TRow, "ways" | "warm" | "lockedWay"> | null | undefined): boolean => !!r && (!!r.ways?.n || isWarm(r.warm) || r.lockedWay);
/**
 * What every row of a tab has, whatever chip, question or search is on (QA audit FUNC-6): a tab applies its own scope
 * first, then the filters, so no filter can put a row under a tab it does not belong to.
 *   opps      not the member's own, and hiring for their expertise or a good fit with a way in, or (RN_NEED) a dated sign there
 *             that they need the member's function, hired a fractional before or not; the best fits when fewer than OPPS_LEAST are left
 *   all       not hidden from the lists
 *   saved     an open deal in the pipeline, or saved before Saved was folded into it. A won client left the targets: it is
 *             the member's own now, never in this list (owner's experience audit, Dec 22, 2026)
 *   watching  the member follows it
 *   friendly  a confirmed fractional hire is on file (lib/fracHires.ts), and it is not the member's own
 *   hiring    hiring for their expertise now
 */
export const TAB_HAS: Record<TabK, (r: TRow) => boolean> = {
  opps: (r) => !r.hidden && !r.fit.client && !r.own && !r.notNow && (r.hire || !!r.sign || !!r.fill || (isGoodFit(r.fit) && hasWayIn(r))),
  all: (r) => !r.hidden,
  saved: (r) => r.open || (r.saved && !r.own),
  watching: (r) => !!r.i.c.following,
  friendly: (r) => !r.hidden && !r.fit.client && !r.own && fracHires(r.i.c).n > 0,
  hiring: (r) => !r.hidden && r.hire,
};

export type TabK = "opps" | "all" | "saved" | "watching" | "friendly" | "hiring";
export type Tile = "all" | "hiring" | "ideal";
export type QF = "fit" | "hiring" | "warm" | "new" | "raised12" | "raised36";
export const TABS: readonly TabK[] = ["opps", "all", "saved", "watching", "friendly", "hiring"];
export const TILES: readonly Tile[] = ["all", "hiring", "ideal"];

/** The quick filters' tests, in the page's order (Targets.tsx draws their labels and icons). */
export const QF_TESTS: { k: QF; f: (r: TRow, nowMs: number) => boolean }[] = [
  // The same fit as the page's headline count ("54 companies match ... your ideal client"): one definition, one number
  // on the page (fresh-eyes trial-decider-email-2).
  { k: "fit", f: (r) => isGoodFit(r.fit) },
  { k: "hiring", f: (r) => r.hire },
  // A way in waiting at a locked company counts too (TRow.lockedWay): who it is shows once the company is open.
  { k: "warm", f: (r) => hasWayIn(r) },
  { k: "new", f: (r) => r.hire && !!r.role?.fresh },
  // Raises from SEC filings (CompanyRec.funding): a public-source fact, free.
  { k: "raised12", f: (r, now) => raisedWithin(r.i.c.funding, 12, now) },
  { k: "raised36", f: (r, now) => raisedWithin(r.i.c.funding, 36, now) },
];
export const QFS_KEYS = QF_TESTS.map((x) => x.k);

/** What the page lists: a tab, a question tile, a search and a quick filter. */
export interface TargetsAsk {
  tab: TabK;
  tile: Tile;
  q: string;
  qf: QF | null;
  /** Fractional Friendly's own filters. Left out with none on, and on every other tab. */
  hired?: HiredAsk;
  /** The new page's filters and order (RN_NEED). There even with none on: its answer carries the signals' counts and the filters' choices. */
  f?: CoFilters;
}
/** Hired more than one, and a hire of this function, this kind of work, started in the last so many months, all of the same seat. */
export type HiredAsk = {
  repeat?: true;
  fn?: string;
  kind?: HireKind;
  months?: number;
};
export const HIRED_MONTHS = [3, 6, 12] as const;
/** Whether a company passes them. */
export const hiredPass = (c: TRow["i"]["c"], a: HiredAsk, nowMs: number): boolean =>
  (!a.repeat || fracHires(c, nowMs).n > 1) && (!(a.fn || a.kind || a.months) || hiredLike(c, { ...(a.kind ? { kinds: [a.kind] } : {}), ...(a.fn ? { fns: [a.fn] } : {}), ...(a.months ? { months: a.months } : {}) }, nowMs));

/** The ask, read from text (the address's query of the paged read), each part kept only when it is one the page has. */
export function targetsAsk(o: { tab?: string | null; tile?: string | null; q?: string | null; qf?: string | null; repeat?: string | null; fn?: string | null; kind?: string | null; months?: string | null; f?: unknown }): TargetsAsk {
  const months = HIRED_MONTHS.find((m) => String(m) === o.months);
  const kind = HIRE_KINDS.find((k) => k === o.kind);
  const hired: HiredAsk = { ...(o.repeat === "1" ? { repeat: true as const } : {}), ...((FUNCTIONS as readonly string[]).includes(o.fn ?? "") ? { fn: o.fn! } : {}), ...(kind ? { kind } : {}), ...(months ? { months } : {}) };
  return {
    ...(o.tab === "friendly" && Object.keys(hired).length ? { hired } : {}),
    ...(o.f ? { f: coFilters(o.f) } : {}),
    tab: (TABS as readonly string[]).includes(o.tab ?? "") ? (o.tab as TabK) : "opps",
    tile: (TILES as readonly string[]).includes(o.tile ?? "") ? (o.tile as Tile) : "all",
    q: String(o.q ?? "").trim().toLowerCase().slice(0, 200),
    qf: (QFS_KEYS as readonly string[]).includes(o.qf ?? "") ? (o.qf as QF) : null,
  };
}
/**
 * "Who fits my ideal client?" in one line: how many match most of it, and how many of those fit every part (the
 * number set-up and Find call "fit"). Two different counts, each named for what it is.
 */
export function idealTileWords(most: number, fit: number | null): string {
  const n = (x: number) => x.toLocaleString("en-US");
  // Never "of all N companies": a member never learns how many companies Merlin holds (owner decision 2026-12-13).
  const of = `${n(most)} ${most === 1 ? "company matches" : "companies match"}`;
  const a = `${of} most of your ideal client, from the facts on file.`;
  return fit == null ? a : `${a} ${fit === 0 ? "None fits" : fit === 1 ? "1 fits" : `${n(fit)} fit`} every part.`;
}

export const askKey = (a: TargetsAsk) => JSON.stringify([a.tab, a.tile, a.q, a.qf, ...(a.hired || a.f ? [a.hired ?? null] : []), ...(a.f ? [a.f] : [])]);
/** The ask a key stands for (the list an answer is of), or null for a key that is none. */
export function askOfKey(key: string): TargetsAsk | null {
  try {
    const [tab, tile, q, qf, h, f] = JSON.parse(key) as [string, string, string, string | null, HiredAsk | null | undefined, CoFilters | undefined];
    return targetsAsk({ tab, tile, q, qf, ...(h ? { repeat: h.repeat ? "1" : null, fn: h.fn, kind: h.kind, months: h.months ? String(h.months) : null } : {}), f });
  } catch {
    return null;
  }
}

/** The quick filters' words: the chip's label, and how a sentence says a company passes it ("are hiring now"). */
export const QF_WORDS: Record<QF, { l: string; is: string; are: string }> = {
  fit: { l: "Matches most of your ideal client", is: "matches most of your ideal client", are: "match most of your ideal client" },
  hiring: { l: "Hiring now", is: "is hiring now", are: "are hiring now" },
  warm: { l: "Ways in", is: "has a way in", are: "have a way in" },
  new: { l: "New this week", is: "has a new role this week", are: "have a new role this week" },
  raised12: { l: "Raised in 12 months", is: "raised money in the last 12 months", are: "raised money in the last 12 months" },
  raised36: { l: "Raised in 3 years", is: "raised money in the last 3 years", are: "raised money in the last 3 years" },
};

const num = (n: number) => n.toLocaleString("en-US");

/** A tab's own companies in a sentence: "your 7 watched companies", "the 3 companies in your pipeline". */
export function tabOwnWords(tab: TabK, own: number | null): string {
  // All Companies is every company on Merlin: never counted (owner decision 2026-12-13).
  if (tab === "all" || own == null) return "the companies here";
  const cos = own === 1 ? "company" : "companies";
  if (tab === "watching") return `your ${num(own)} watched ${cos}`;
  if (tab === "saved") return `the ${num(own)} ${cos} in your pipeline`;
  return `your ${num(own)} ${own === 1 ? "opportunity" : "opportunities"}`;
}

/** The list is scoped: a tab of the member's own (Opportunities, In pipeline, Watching) or All with a question, chip or search on. */
export const targetsScoped = (a: TargetsAsk) => a.tab !== "all" || a.tile !== "all" || !!a.q || !!a.qf || narrows(a.f);
/** Each tab's list. */
const LIST_OF: Record<TabK, (l: TargetLists) => TRow[]> = { opps: (l) => l.opps, all: (l) => l.all, saved: (l) => l.saved, watching: (l) => l.watching, friendly: (l) => l.friendly, hiring: (l) => l.hiring };

/**
 * The list's heading and its empty state, from the ask and the server's counts (QA audit FUNC-6). A tab's own count
 * (`own`, TargetsCounts.tabs) never moves with a chip, a question or a search; `n` is the rows listed with them on.
 * An empty list caused by a filter says which filter and how many companies the tab still holds, and offers to clear
 * it ("None of your 7 watched companies are hiring now. Clear filter"), never the words of a tab that holds nothing.
 */
export function targetsWords(a: TargetsAsk, x: { n: number | null; own: number | null; hasIcp: boolean; savedOnly?: number }): { head: string; empty: { kind: "icp" | "filter" | "tab"; b: string; s: string; l: string } | null; filters: string[] } {
  // All Companies unfiltered has no count (the server sends none): it is never empty while Merlin holds a company.
  const n = x.n ?? (a.tab === "all" ? 1 : 0);
  const own = a.tab === "all" ? (x.own ?? null) : (x.own ?? 0);
  const has = own == null || own > 0;
  const chip = a.qf ? QF_WORDS[a.qf] : null;
  // Every filter on, as a sentence says it of several companies.
  const filters = [a.tile === "hiring" ? "are hiring for your expertise" : a.tile === "ideal" ? "match most of your ideal client" : "", chip ? chip.are : "", a.q ? `match \u201c${a.q}\u201d` : ""].filter(Boolean);
  const filtered = filters.length > 0;
  const join = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs[0] ?? "");
  const tail = chip ? `, ${chip.l.toLowerCase()}` : "";
  let head: string;
  if (a.tile === "ideal" && !x.hasIcp) head = "Say who your ideal client is first.";
  else if (!n && filtered && has) head = `None of ${tabOwnWords(a.tab, own)} ${join(filters)}.`;
  else if (a.tab === "saved") head = n ? `${numWord(n)} ${n === 1 ? "company" : "companies"} in your pipeline${tail}.` : "Nothing in your pipeline yet.";
  else if (a.tab === "watching") head = n ? `Watching ${numWord(n).toLowerCase()} ${n === 1 ? "company" : "companies"}${tail}. Merlin tells you when ${n === 1 ? "it moves" : "one moves"}.` : "You're not watching any companies yet.";
  else if (a.tab === "all") head = x.n == null || !filtered ? `Every company on Merlin you could talk to${tail}.` : n ? `${num(n)} ${n === 1 ? "company" : "companies"} you could talk to${tail}.` : "No companies match this yet.";
  else head = n ? `${n === 1 ? "One company is" : `${numWord(n)} companies are`} hiring for your expertise or ${n === 1 ? "fits" : "fit"} well with a way in${tail}.` : "No opportunities yet.";
  if (n) return { head, empty: null, filters };
  const empty: { kind: "icp" | "filter" | "tab"; b: string; s: string; l: string } =
    a.tile === "ideal" && !x.hasIcp
      ? { kind: "icp", b: "No ideal client yet.", s: "Say who you want as clients and Merlin finds the companies that match.", l: "Set your ideal client" }
      : filtered && has
        ? { kind: "filter", b: `No match with ${filters.length === 1 ? "this filter" : "these filters"} on.`, s: `${own == null ? "Every company here is" : own === 1 ? "The 1 company here is" : `All ${num(own)} companies here are`} still on this tab. Clear the ${filters.length === 1 ? "filter" : "filters"} to see ${own === 1 ? "it" : "them"}.`, l: filters.length === 1 ? "Clear filter" : "Clear filters" }
        : a.tab === "saved"
          ? { kind: "tab", b: "Nothing in your pipeline yet.", s: "Tap Add to pipeline on a company's row, and it waits for you here.", l: "See all companies" }
          : a.tab === "watching"
            ? { kind: "tab", b: "Not watching any companies yet.", s: "Watch a company with the \u2026 menu on its row, and Merlin tells you when it hires or changes.", l: "See all companies" }
            : a.tab === "opps"
              ? { kind: "tab", b: "No opportunities yet.", s: "See every company, or bring in who you know so more of them have a way in.", l: "See all companies" }
              : { kind: "tab", b: "No companies yet.", s: "Add a company you know, and Merlin keeps it here.", l: "Add a company" };
  return { head, empty, filters };
}

/** The list before the quick filter (the chips count on it), and with it. */
export function targetsList(l: TargetLists, a: TargetsAsk, nowMs = Date.now()) {
  let xs = LIST_OF[a.tab](l);
  if (a.hired) xs = xs.filter((r) => hiredPass(r.i.c, a.hired!, nowMs));
  if (a.tile === "hiring") xs = xs.filter((r) => r.hire);
  if (a.tile === "ideal") xs = xs.filter((r) => isGoodFit(r.fit) && !r.own);
  if (a.q) xs = xs.filter((r) => r.i.hay.toLowerCase().includes(a.q));
  const f = a.f;
  if (f) xs = xs.filter((r) => passesFacts(f, coFactsOf(r.i.c), hasWayIn(r), r.ways?.at ?? 0));
  const chip = a.qf ? QF_TESTS.find((x) => x.k === a.qf) : null;
  let rows = chip ? xs.filter((r) => chip.f(r, nowMs)) : xs;
  if (f?.sig) rows = rows.filter((r) => rowSig(r) === f.sig);
  if (f?.sort) {
    const turn = f.rev ? -1 : 1;
    const by =
      f.sort === "fit" ? (x: TRow, y: TRow) => turn * (y.fit.order - x.fit.order)
      : f.sort === "name" ? (x: TRow, y: TRow) => turn * x.i.c.name.localeCompare(y.i.c.name)
      : byOrder<TRow>(f.sort, !!f.rev, { day: rowDay, facts: (r) => coFactsOf(r.i.c) })!;
    rows = [...rows].sort(by);
  } else if (f && a.tab === "opps" && !f.sig) rows = mixed(rows, rowSig, (r) => r.fit.order, (r) => r.rank ?? 0);
  return { base: xs, rows };
}
/** The kind of signal a row's card is about, and its day. */
export const rowSig = (r: TRow): Sig | null => sigOf(r.hire, r.said, TAB_HAS.opps(r));
export const rowDay = (r: TRow): string => dayOf({ hire: r.hire, since: r.role && roleDay(r.role.e), said: r.said, fits: !!r.ways?.at && TAB_HAS.opps(r) });

/** Every number the page shows, on every company (never only the rows on screen). */
export interface TargetsCounts {
  /** Each tab's own companies. All Companies is null on what the server sends (memberCounts): every company on Merlin is never counted. */
  tabs: Record<Exclude<TabK, "all" | "friendly" | "hiring">, number> & Record<"all" | "friendly" | "hiring", number | null>;
  /** Each quick filter's companies. Null on what the server sends for a chip that would say close to Merlin's size (memberCounts). */
  qf: Record<QF, number | null>;
  /**
   * Companies that match most of the ideal client, of the facts on file (isGoodFit), the member's own left out
   * ("Who fits my ideal client?"). Wider than `fit`: a part not on file never counts against a company here.
   */
  ideal: number;
  /**
   * Companies that fit every part of the ideal client (app/post/model.ts fitsIcp): the one count set-up, Home,
   * Settings and Find call "fit". Null with no ideal client. Said beside `ideal`, so the two never read as one number.
   */
  fit: number | null;
  /** Companies hiring in the member's function (lib/countRules.ts hiringOf): the "Who's hiring" tile. Null with no function and no ideal client. */
  hiring: number | null;
  hiddenN: number;
  /** Rows in the list on screen. Null on what the server sends for All Companies with nothing on (memberCounts). */
  n: number | null;
  /** Companies under In pipeline that were saved before Saved was folded into the pipeline and are not in it. */
  savedOnly?: number;
  /** The new page's (TargetsAsk.f): each kind of signal among the rows its other filters leave, and what those filters offer. Null on what the server sends for All: it has some, never how many. */
  sigs?: Record<Sig, number | null>;
  choices?: CoChoices;
}

/**
 * The counts as a member may see them (owner decision 2026-12-13, lib/countRules.ts scopedCount): All Companies' own
 * count is never sent, and nor is the list's while it is All Companies with no question, chip or search on.
 */
export function memberCounts(c: TargetsCounts, a: TargetsAsk, me?: MeLike): TargetsCounts {
  // A chip counts the tab's rows. On All Companies with no question or search those are every company, so a chip over
  // half of them says none (lib/countRules.ts chipCount), and Hiring now says none for a member with no function and no
  // ideal client (hiringScoped).
  const total = c.tabs.all ?? 0;
  const baseScoped = a.tab !== "all" || a.tile !== "all" || !!a.q;
  const hireOk = !me || hiringScoped(me);
  const qf = Object.fromEntries(
    Object.entries(c.qf).map(([k, v]) => [k, v === null ? null : !baseScoped && !hireOk && (k === "hiring" || k === "new") ? null : chipCount(v, total, baseScoped)]),
  ) as Record<QF, number | null>;
  // Fractional Friendly is of every company too: over half of them says none, and nor does its list with nothing else on.
  const friendly = c.tabs.friendly === null ? null : chipCount(c.tabs.friendly, total, false);
  const bare = !a.hired && a.tile === "all" && !a.q && !a.qf && !narrows(a.f);
  // The new page's filters could take every size or place in turn. All never counts there, and nor does what is over half of every company.
  const wide = !!a.f && (a.tab === "all" || (a.tab === "friendly" && c.n !== null && chipCount(c.n, total, false) === null));
  const noSigs = wide || (a.tab === "friendly" && friendly === null);
  const sigs = c.sigs && noSigs ? (Object.fromEntries(Object.entries(c.sigs).map(([k, v]) => [k, v ? null : 0])) as Record<Sig, number | null>) : c.sigs;
  const hidden = bare && ((a.tab === "friendly" && friendly === null) || (a.tab === "hiring" && !hireOk));
  return { ...c, ...(sigs ? { sigs } : {}), qf, hiring: hireOk ? c.hiring : null, tabs: { ...c.tabs, all: null, friendly, hiring: hireOk ? c.tabs.hiring : null }, n: targetsScoped(a) && !hidden && !wide ? c.n : null };
}

export function targetsCounts(l: TargetLists, base: TRow[], n: number, infos: readonly CoInfo[], me: MeLike, nowMs = Date.now(), a?: TargetsAsk): TargetsCounts {
  const qf = {} as Record<QF, number>;
  for (const x of QF_TESTS) qf[x.k] = base.filter((r) => x.f(r, nowMs)).length;
  return {
    tabs: { opps: l.opps.length, all: l.all.length, saved: l.saved.length, watching: l.watching.length, friendly: l.friendly.length, hiring: l.hiring.length },
    qf,
    ideal: l.all.filter((r) => isGoodFit(r.fit) && !r.own).length,
    // Of the ones the tile counts: a company of the member's own, or one they hid, is in neither, so "fit every part" is never above "match most".
    fit: icpFitCount(l.all.filter((r) => isGoodFit(r.fit) && !r.own).map((r) => r.i), me.icp),
    hiring: hiringOf(infos, me).companies,
    hiddenN: l.hiddenN,
    n,
    savedOnly: l.saved.filter((r) => !r.open).length,
    ...(a?.f ? { sigs: Object.fromEntries(SIGS.map((k) => [k, base.filter((r) => rowSig(r) === k).length])) as Record<Sig, number>, choices: choicesOf(LIST_OF[a.tab](l).map((r) => coFactsOf(r.i.c))) } : {}),
  };
}
