/**
 * Target Companies' lists as pure functions (no browser, no Node imports), so the page (useTargets in data.ts) and the
 * server's paged read (lib/targetsPage.ts, GET /api/table?targets=…) work them out the same way: every company with
 * its fit, open role, ways in and lists; Opportunities, All Companies, In pipeline and Watching; the two question
 * tiles, the quick filters and the search; and every count the page shows, on every company.
 */
import type { Me } from "@/lib/tableTypes";
import type { WarmRow } from "@/lib/paths/types";
import { hiringOf } from "@/lib/countRules";
import { ownCompanyIds } from "@/lib/matchRules";
import { raisedWithin } from "@/lib/funding/types";
import { icpFitCount, namedFn, type CoInfo } from "../model";
import { fit7, isGoodFit, isWarm, openRole, type Fit7, type OpenRole } from "./model";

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
  /**
   * The member's own: a client now or before (a seat they hold or held, a former employer), or a deal they
   * won (lib/matchRules.ts ownCompanyIds). Never a prospect: not in Opportunities, never "hiring for my expertise".
   */
  own: boolean;
  /** Ways in there through people the member knows (GET /api/paths counts), or null. */
  ways: { n: number; first: number } | null;
  /** Warm paths' row: who the best way in goes through. */
  warm: WarmRow | null;
  /**
   * A way in from the member's own file waits here until the company is opened (WarmView.lockedAt): who stays hidden,
   * but it counts as a warm way in (Target Companies' "Warm ways in"), and the row says to open it.
   */
  lockedWay: boolean;
  saved: boolean;
  hidden: boolean;
  inPipe: boolean;
}

/** What the rows read besides the table: ways in, Warm paths, the pipeline, and the member's Saved and Hidden. */
export interface TargetsInput {
  counts: Record<string, { n: number; first: number }> | null;
  warm: readonly WarmRow[] | null;
  lockedAt: readonly string[] | null;
  inPipe: ReadonlySet<string>;
}

type MeLike = Me;

/** The part of a row that comes from the company and the member alone (fit, role, own, hiring). */
export function baseRows(infos: readonly CoInfo[], me: MeLike) {
  const myFn = namedFn(me.function ?? null);
  const own = ownCompanyIds({ clients: me.clients, yours: infos.filter((i) => i.engs.some((e) => e.yours)).map((i) => i.c.id) });
  return infos.map((i) => {
    const role = openRole(i, me.function ?? null);
    const mine = own.has(i.c.id);
    return { i, fit: fit7(i, me), role, own: mine, hire: !mine && !!role && (role.mine || !myFn) };
  });
}

/** Every row, with ways in, Warm paths, the pipeline and the member's lists. */
export function targetRows(base: ReturnType<typeof baseRows>, me: MeLike, x: TargetsInput): TRow[] {
  const saved = new Set(me.ui3Saved ?? []);
  const hidden = new Set(me.ui3Hidden ?? []);
  const warmBy = new Map((x.warm ?? []).map((r) => [r.id, r]));
  const lockedAt = new Set(x.lockedAt ?? []);
  return base.map((b) => ({
    ...b,
    ways: x.counts?.[b.i.c.id] ?? null,
    warm: warmBy.get(b.i.c.id) ?? null,
    lockedWay: lockedAt.has(b.i.c.id) && !!b.i.c.hidden,
    saved: saved.has(b.i.c.id),
    hidden: hidden.has(b.i.c.id),
    inPipe: x.inPipe.has(b.i.c.id),
  }));
}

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
    .filter((r) => !r.fit.client && !r.own && (r.hire || (isGoodFit(r.fit) && (!!r.ways?.n || isWarm(r.warm) || r.lockedWay))))
    // Best fit first, then hiring in the member's own function (owner audit 2026-12-03: the top row is a top fit).
    .sort((a, b) => b.fit.order - a.fit.order || Number(b.hire) - Number(a.hire) || (b.ways?.n ?? 0) - (a.ways?.n ?? 0) || a.i.c.name.localeCompare(b.i.c.name));
  const all = [...visible].sort((a, b) => b.fit.order - a.fit.order || Number(!!b.role) - Number(!!a.role) || a.i.c.name.localeCompare(b.i.c.name));
  // Saved is folded into the pipeline (competitive audit section 7: one "keep this" list): the In pipeline tab lists the
  // pipeline's companies and any saved before the fold (Profile ui3Saved is kept as it was, nothing is moved or lost).
  const saved = rows.filter((r) => r.inPipe || r.saved);
  // Watching: the companies the member follows (the table's "following" view), hidden from the lists or not.
  const watching = rows.filter((r) => r.i.c.following);
  return { rows, opps, all, saved, watching, hiddenN: rows.length - visible.length };
}
export type TargetLists = ReturnType<typeof targetLists>;

export type TabK = "opps" | "all" | "saved" | "watching";
export type Tile = "all" | "hiring" | "ideal";
export type QF = "fit" | "hiring" | "warm" | "new" | "raised12" | "raised36";
export const TABS: readonly TabK[] = ["opps", "all", "saved", "watching"];
export const TILES: readonly Tile[] = ["all", "hiring", "ideal"];

/** The quick filters' tests, in the page's order (Targets.tsx draws their labels and icons). */
export const QF_TESTS: { k: QF; f: (r: TRow, nowMs: number) => boolean }[] = [
  // The same fit as the page's headline count ("54 companies match ... your ideal client"): one definition, one number
  // on the page (fresh-eyes trial-decider-email-2).
  { k: "fit", f: (r) => isGoodFit(r.fit) },
  { k: "hiring", f: (r) => r.hire },
  // A way in waiting at a locked company counts too (TRow.lockedWay): who it is shows once the company is open.
  { k: "warm", f: (r) => isWarm(r.warm) || r.lockedWay },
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
}

/** The ask, read from text (the address's query of the paged read), each part kept only when it is one the page has. */
export function targetsAsk(o: { tab?: string | null; tile?: string | null; q?: string | null; qf?: string | null }): TargetsAsk {
  return {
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
  const a = `${n(most)} ${most === 1 ? "company matches" : "companies match"} most of your ideal client, from the facts on file.`;
  return fit == null ? a : `${a} ${fit === 0 ? "None fits" : fit === 1 ? "1 fits" : `${n(fit)} fit`} every part.`;
}

export const askKey = (a: TargetsAsk) => JSON.stringify([a.tab, a.tile, a.q, a.qf]);

/** The list before the quick filter (the chips count on it), and with it. */
export function targetsList(l: TargetLists, a: TargetsAsk, nowMs = Date.now()) {
  let xs = a.tab === "opps" ? l.opps : a.tab === "saved" ? l.saved : a.tab === "watching" ? l.watching : l.all;
  if (a.tile === "hiring") xs = xs.filter((r) => r.hire);
  if (a.tile === "ideal") xs = xs.filter((r) => isGoodFit(r.fit) && !r.own);
  if (a.q) xs = xs.filter((r) => r.i.hay.toLowerCase().includes(a.q));
  const chip = a.qf ? QF_TESTS.find((x) => x.k === a.qf) : null;
  return { base: xs, rows: chip ? xs.filter((r) => chip.f(r, nowMs)) : xs };
}

/** Every number the page shows, on every company (never only the rows on screen). */
export interface TargetsCounts {
  tabs: Record<TabK, number>;
  qf: Record<QF, number>;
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
  /** Companies hiring in the member's function (lib/countRules.ts hiringOf): the "Who's hiring" tile. */
  hiring: number;
  hiddenN: number;
  /** Rows in the list on screen. */
  n: number;
}

export function targetsCounts(l: TargetLists, base: TRow[], n: number, infos: readonly CoInfo[], me: MeLike, nowMs = Date.now()): TargetsCounts {
  const qf = {} as Record<QF, number>;
  for (const x of QF_TESTS) qf[x.k] = base.filter((r) => x.f(r, nowMs)).length;
  return {
    tabs: { opps: l.opps.length, all: l.all.length, saved: l.saved.length, watching: l.watching.length },
    qf,
    ideal: l.all.filter((r) => isGoodFit(r.fit) && !r.own).length,
    fit: icpFitCount(infos as CoInfo[], me.icp),
    hiring: hiringOf(infos, me).companies,
    hiddenN: l.hiddenN,
    n,
  };
}
