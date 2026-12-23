/**
 * GET /api/table?targets=1&tab=&tile=&q=&qf=&from=: Companies, 50 rows at a time (rel19).
 *
 * The server works the lists out on every company, exactly as the page does (app/post/ui3/targetsModel.ts, the same
 * functions): the member's view as buildView builds it (every lock and plan rule already applied), their ways in
 * (lib/paths pathsView counts), Warm paths (warmView) and the pipeline. The page gets the rows from `from` on, their
 * companies packed as the full view packs them (lib/viewWire.ts), and every count on the whole list: the tabs, the
 * quick filters, the question tiles and the list's own count. Never All Companies' own count, nor its list's with
 * nothing on (targetsModel memberCounts): a member never learns how many companies Merlin holds.
 *
 * The lists are kept a short while for the member (TARGETS_KEEP_MS, while the state is unchanged and on the same UTC
 * day), so Show more and the next scroll answer in milliseconds instead of building the table again.
 */
import { buildView, memberForToken, stateVersion } from "./table";
import { pathsView } from "./paths";
import { warmView } from "./paths/ways";
import { pipelineViewFor } from "./pipelineActions";
import { isOpen } from "./pipeline";
import { packCompany } from "./viewWire";
import type { CompanyRec, Me } from "./tableTypes";
import type { WarmRow } from "./paths/types";
import { lastWrite } from "./readShare";
import { deriveAll, type CoInfo } from "@/app/post/model";
import { askKey, baseRows, memberCounts, targetLists, targetRows, targetsCounts, targetsList, type TargetLists, type TargetsAsk, type TargetsCounts } from "@/app/post/ui3/targetsModel";

/** Rows a page carries. */
export const TARGETS_PAGE = 50;
/** The most rows one read may ask for (`n`): a page drawn again after a change asks for what it had, up to this. */
export const TARGETS_ROWS_MAX = 200;
/** How long a member's lists are kept for the next page. */
export const TARGETS_KEEP_MS = 90_000;
/** Members whose lists are kept at once (each holds references into their view, not copies). */
const KEEP_MEMBERS = 6;

/** One row as the page needs it beside its company: what the company record alone can't say. */
export interface TargetsRowWire {
  id: string;
  own: boolean;
  ways: { n: number; first: number } | null;
  warm: WarmRow | null;
  lockedWay: boolean;
  inPipe: boolean;
  open: boolean;
}

export interface TargetsAnswer {
  targets: {
    /** The ask this answers (askKey), so the page never draws an answer for a list it has left. */
    key: string;
    from: number;
    /** Where the next page starts, or null at the end of the list. */
    next: number | null;
    rows: TargetsRowWire[];
    counts: TargetsCounts;
    /** Ways in and Warm paths are on for the member (the row's way-in column reads them). */
    pathsOn: boolean;
    version: string;
  };
  /** The rows' companies, packed as the full view packs them (unpackCompany puts the empty cells back). */
  companies: CompanyRec[];
}

type Kept = { member: string; version: number; day: number; at: number; me: Me; infos: CoInfo[]; lists: TargetLists; pathsOn: boolean; viewVersion: string };
const kept = new Map<string, Kept>();
const flights = new Map<string, Promise<Kept>>();
const dayOf = (ms: number) => Math.floor(ms / 86_400_000);

async function build(token: string, member: string, nowMs: number): Promise<Kept> {
  const version = stateVersion();
  // When it started: a change of the member's own made while it was worked out leaves it stale.
  const startedAt = Date.now();
  // The pipeline is a list here: a read of it that fails fails the page's (it says so, with Try again), never "0 in your pipeline".
  const [view, paths, warm, pipe] = await Promise.all([buildView(token, { metrics: false }), pathsView(token, nowMs).catch(() => null), warmView(token, nowMs).catch(() => null), pipelineViewFor(token, nowMs)]);
  if (!view.me) throw new Error("signed out");
  const me = view.me;
  const infos = deriveAll(view.companies);
  const p = paths && paths.on ? paths : null;
  const w = warm && warm.on ? warm : null;
  const inPipe = new Set((pipe?.entries ?? []).filter((e) => !["lost", "notnow"].includes(e.stage)).map((e) => e.company));
  const open = new Set((pipe?.entries ?? []).filter((e) => isOpen(e.stage)).map((e) => e.company));
  const lists = targetLists(targetRows(baseRows(infos, me), me, { counts: p?.counts ?? null, warm: w?.rows ?? null, lockedAt: w?.lockedAt ?? null, inPipe, open }));
  return { member, version, day: dayOf(nowMs), at: startedAt, me, infos, lists, pathsOn: !!p, viewVersion: view.version ?? "" };
}

/** The member's lists: kept, joined while being worked out, else worked out. */
async function listsFor(token: string, member: string, nowMs: number): Promise<Kept> {
  const k = kept.get(member);
  // Not past a change of the member's own that leaves the state's version alone (the pipeline, through lib/apiGuard.ts).
  if (k && k.version === stateVersion() && k.day === dayOf(nowMs) && Date.now() - k.at < TARGETS_KEEP_MS && lastWrite(member) < k.at) return k;
  const fk = `${member}\u0000${stateVersion()}\u0000${lastWrite(member)}`;
  let f = flights.get(fk);
  if (!f) {
    f = build(token, member, nowMs).finally(() => flights.delete(fk));
    flights.set(fk, f);
  }
  const got = await f;
  kept.delete(member);
  kept.set(member, got);
  // One of a state before, or past its time, is never read again.
  for (const [k, x] of kept) if (x.version !== stateVersion() || Date.now() - x.at >= TARGETS_KEEP_MS) kept.delete(k);
  while (kept.size > KEEP_MEMBERS) kept.delete(kept.keys().next().value!);
  return got;
}

/** A member changed something: their kept lists go (a write by anyone moves the state's version too). */
export const forgetTargets = (member: string | null | undefined) => void (member && kept.delete(member));

/** One page of Companies for `token`'s member, or null when the token is nobody's. */
export async function targetsPage(token: string | null, ask: TargetsAsk, from = 0, n = TARGETS_PAGE, nowMs = Date.now()): Promise<TargetsAnswer | null> {
  if (!token) return null;
  const m = await memberForToken(token);
  if (!m) return null;
  const k = await listsFor(token, m.id, nowMs);
  const { base, rows } = targetsList(k.lists, ask, nowMs);
  const start = Math.max(0, Math.min(Math.floor(from) || 0, rows.length));
  const size = Math.max(1, Math.min(Math.floor(n) || TARGETS_PAGE, TARGETS_ROWS_MAX));
  const page = rows.slice(start, start + size);
  return {
    targets: {
      key: askKey(ask),
      from: start,
      next: start + page.length < rows.length ? start + page.length : null,
      rows: page.map((r) => ({ id: r.i.c.id, own: r.own, ways: r.ways, warm: r.warm, lockedWay: r.lockedWay, inPipe: r.inPipe, open: r.open })),
      // Never every company's count (All Companies' tab, or its list with nothing on): memberCounts.
      counts: memberCounts(targetsCounts(k.lists, base, rows.length, k.infos, k.me, nowMs), ask, k.me),
      pathsOn: k.pathsOn,
      version: k.viewVersion,
    },
    companies: page.map((r) => packCompany(r.i.c)),
  };
}
