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
 * The lists come from an index (lib/list/targets.ts), kept for every member who asked lately (LISTS), so Show more, a filter, a search
 * and the next visit answer in milliseconds. A change by the member, or one that gates privacy or money, is in the next answer; another
 * member's change within a few seconds (lib/fresh.ts). Ways in are the slow part (a member's Warm paths, a third of a second
 * each after any change to a company): the ones from before stand for up to WAYS_STALE_MS while new ones are worked out behind the page.
 *
 * RN_LIST_INDEX=off: worked out as before, each time from every row, six members' kept (the check compares the two).
 */
import { buildView, loadState, memberForToken, recordsAlone, stateVersion, tableHolds } from "./table";
import { pathsView } from "./paths";
import { warmView } from "./paths/ways";
import { needNow } from "./needSigns";
import type { RadarSigView } from "./radar/types";
import type { Sig } from "@/app/post/ui3/companies/filters";
import { detectNow, pipelineStagesFor, pipelineViewFor } from "./pipelineActions";
import { isOpen } from "./pipeline";
import { packCompany, packedOwn } from "./viewWire";
import type { CompanyRec, Me, View } from "./tableTypes";
import type { WarmRow } from "./paths/types";
import { heavyLoad, lastWrite } from "./readShare";
import { roughBytes } from "./room";
import {forcedVersion, mayServe } from "./fresh";
import { askSteps, listAsk, sigAt, listBytes, memberListSteps, waysBytes, rowAt, type ListInput, type MemberList } from "./list/targets";
import { inOrder, inTurn, ordered, runSliced } from "./radar/steps";
import { timed } from "./slow";
import { viewLoad } from "./viewQueue";
import { deriveAll, type CoInfo } from "@/app/post/model";
import { askKey, baseRows, memberCounts, rowSig, targetLists, targetRows, targetsCounts, targetsList, type TargetLists, type TargetsAsk, type TargetsCounts } from "@/app/post/ui3/targetsModel";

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
  ways: { n: number; first: number; at?: number } | null;
  warm: WarmRow | null;
  lockedWay: boolean;
  inPipe: boolean;
  open: boolean;
  /** What Crystal Ball sees there for the member (RN_NEED, lib/needSigns.ts). */
  said?: RadarSigView;
  /** The kind of signal its card is about (companies/filters.ts), on the new page's ask. */
  sig?: Sig;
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
    /** How long ago these ways in were worked out, in ms, when something has changed since: the page asks again until they are from this visit. Left out when they are current. */
    waysAge?: number;
  };
  /** The rows' companies, packed as the full view packs them (unpackCompany puts the empty cells back). */
  companies: CompanyRec[];
}

type Said = ReadonlyMap<string, RadarSigView> | null;
type Bought = ReadonlyMap<string, string> | null;
/** A row with what Crystal Ball sees there. A locked company never says whom it acquired: that would name it. */
const withSaid = (w: TargetsRowWire, c: CompanyRec, said: Said, bought: Bought): TargetsRowWire => {
  const x = said?.get(w.id);
  const co = c.hidden ? undefined : bought?.get(w.id);
  return x ? { ...w, said: co ? { ...x, say: { ...x.say, co } } : x } : w;
};
type Kept = { member: string; version: number; day: number; at: number; me: Me; infos: CoInfo[]; lists: TargetLists; pathsOn: boolean; viewVersion: string; said: Said; bought: Bought };
const kept = new Map<string, Kept>();
const flights = new Map<string, Promise<Kept>>();
const dayOf = (ms: number) => Math.floor(ms / 86_400_000);

async function build(token: string, member: string, nowMs: number): Promise<Kept> {
  const version = stateVersion();
  // When it started: a change of the member's own made while it was worked out leaves it stale.
  const startedAt = Date.now();
  // The pipeline is a list here: a read of it that fails fails the page's (it says so, with Try again), never "0 in your pipeline".
  const [view, paths, warm, pipe, need] = await Promise.all([buildView(token, { metrics: false }), pathsView(token, nowMs).catch(() => null), warmView(token, nowMs).catch(() => null), pipelineViewFor(token, nowMs), needNow(token, nowMs).catch(() => null)]);
  if (!view.me) throw new Error("signed out");
  const me = view.me;
  const infos = deriveAll(view.companies);
  const p = paths && paths.on ? paths : null;
  const w = warm && warm.on ? warm : null;
  const inPipe = new Set((pipe?.entries ?? []).filter((e) => !["lost", "notnow"].includes(e.stage)).map((e) => e.company));
  const open = new Set((pipe?.entries ?? []).filter((e) => isOpen(e.stage)).map((e) => e.company));
  const lists = targetLists(targetRows(baseRows(infos, me), me, { counts: p?.counts ?? null, warm: w?.rows ?? null, lockedAt: w?.lockedAt ?? null, signs: need?.signs ?? null, said: need?.said ?? null, off: need?.off ?? null, picks: need?.picks ?? null, inPipe, open }));
  return { member, version, day: dayOf(nowMs), at: startedAt, me, infos, lists, pathsOn: !!p, viewVersion: view.version ?? "", said: need?.said ?? null, bought: need?.bought ?? null };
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
export const forgetTargets = (member: string | null | undefined) => void (member && (kept.delete(member), lists.delete(member), waysKept.delete(member), weights.delete(member), asked.delete(member)));

/* ---------- from the index ---------- */
const indexOn = () => process.env.RN_LIST_INDEX !== "off";
/** Members whose lists are kept, at most: about a megabyte each at 24,000 companies, more for one with many companies of their own (weightOf). */
const LISTS = 300;
/**
 * And at most this much memory for all of them together (RN_LIST_MB). The ones not asked for longest go first. 256 MB since what a member's
 * own records hold is counted (Dec 25, 2026): 64 would be some 64 ordinary members, or 15 with many companies of their own, and all that a
 * server keeps levels off near 930 MB of its 8,192.
 */
const listsMax = () => ((n) => (Number.isFinite(n) && n > 0 ? n : 256))(Number(process.env.RN_LIST_MB)) * 1_000_000;
/**
 * Ways in from before stand after somebody else's change while new ones are worked out behind the page, as Crystal Ball's passes do
 * (owner decision, 2026-12-22: nobody waits on them), for a member who asked in the last WAYS_STALE_MS. Never past a change of
 * the member's own, or one that gates privacy or money.
 */
export const WAYS_STALE_MS = 10 * 60_000;
type Ways = { version: number; startedAt: number; at: number; day: number; x: Pick<ListInput, "counts" | "warm" | "lockedAt" | "signs" | "said" | "off" | "picks">; pathsOn: boolean; said: Said; bought: Bought };
type Lists = { version: number; startedAt: number; at: number; day: number; me: Me; list: MemberList; /** What the records built for this member alone weigh, in bytes. */ alone: number; ways: Ways; mail: boolean; /** The member's pipeline as it was read (the very object: a change makes another). */ pipe: unknown; viewVersion: string; codes: View["codes"] };
const lists = new Map<string, Lists>();
const making = new Map<string, Promise<Lists>>();
const waysMaking = new Map<string, Promise<Ways>>();
const waysKept = new Map<string, Ways>();
/** For the checks: lists worked out, and answered from one kept. */
let listsMade = 0;
let listsKept = 0;
export const targetsStats = () => ({ made: listsMade, kept: listsKept, members: lists.size, bytes: bytesKept() });
/** What records weigh, from at most 32 of them, evenly taken: 500 read whole would hold the thread for some 10 ms. */
const weightOf = (recs: readonly CompanyRec[]): number => {
  const some = recs.filter((_, i) => i % Math.ceil(recs.length / 32) === 0);
  return some.length ? (some.reduce((n, c) => n + roughBytes(c), 0) / some.length) * recs.length : 0;
};
/** What each member's kept lists and ways in weigh. */
const weights = new Map<string, number>();
const weigh = (member: string): void => {
  const l = lists.get(member);
  const w = waysKept.get(member);
  if (!l && !w) return void weights.delete(member);
  weights.set(member, (l ? listBytes(l.list, l.alone) + waysBytes(l.ways.x) : 0) + (w && w !== l?.ways ? waysBytes(w.x) : 0));
};
const bytesKept = () => [...weights.values()].reduce((a, b) => a + b, 0);
const drop = (m: string): void => void (lists.delete(m), waysKept.delete(m), weights.delete(m));
/** Lists nobody asked for in this long go: they hold on to records as they were. */
const IDLE_MS = 30 * 60_000;
/** Room for `member`'s: the others go, the ones that asked longest ago first. */
function makeRoom(member: string): void {
  weigh(member);
  for (const m of weights.keys()) if (m !== member && Date.now() - (asked.get(m)?.at ?? 0) > IDLE_MS) drop(m);
  let bytes = bytesKept();
  if (weights.size <= LISTS && bytes <= listsMax()) return;
  const order = [...weights.keys()].sort((a, b) => (asked.get(a)?.at ?? 0) - (asked.get(b)?.at ?? 0));
  for (const m of order) {
    if (weights.size <= LISTS && bytes <= listsMax()) return;
    if (m === member) continue;
    bytes -= weights.get(m)!;
    drop(m);
  }
}
const keepList = (member: string, l: Lists) => {
  lists.set(member, l);
  makeRoom(member);
};

function waysNow(token: string, member: string, nowMs: number): Promise<Ways> {
  const fk = `${member}\u0000${stateVersion()}\u0000${lastWrite(member)}`;
  let f = waysMaking.get(fk);
  if (!f) {
    const version = stateVersion();
    const startedAt = Date.now();
    f = (async () => {
      const paths = await pathsView(token, nowMs).catch(() => null);
      await inTurn();
      const warm = await warmView(token, nowMs).catch(() => null);
      const need = await needNow(token, nowMs).catch(() => null);
      const p = paths && paths.on ? paths : null;
      const w = warm && warm.on ? warm : null;
      const ways: Ways = { version, startedAt, at: Date.now(), day: dayOf(nowMs), x: { counts: p?.counts ?? null, warm: w?.rows ?? null, lockedAt: w?.lockedAt ?? null, signs: need?.signs ?? null, said: need?.said ?? null, off: need?.off ?? null, picks: need?.picks ?? null }, pathsOn: !!p, said: need?.said ?? null, bought: need?.bought ?? null };
      const now = waysKept.get(member);
      if (!now || now.startedAt <= startedAt) {
        waysKept.set(member, ways);
        makeRoom(member);
      }
      return ways;
    })().finally(() => waysMaking.delete(fk));
    waysMaking.set(fk, f);
  }
  return f;
}
/** The member's ways in from before, while they may stand. */
function waysStand(member: string, nowMs: number): Ways | null {
  const was = waysKept.get(member);
  return was && was.day === dayOf(nowMs) && Date.now() - was.at < WAYS_STALE_MS && was.version >= forcedVersion(member) && lastWrite(member) < was.startedAt ? was : null;
}

/** The member's pipeline on the state now. Their table never shows it (tableHolds), and their lists do. */
const pipelineOf = async (member: string): Promise<unknown> => (await loadState()).pipeline?.[member] ?? null;
async function makeLists(token: string, member: string, nowMs: number, was: Lists | undefined): Promise<Lists> {
  const version = stateVersion();
  const startedAt = Date.now();
  const pipeWas = await pipelineOf(member);
  // The pipeline is a list here: a read of it that fails fails the page's (it says so, with Try again), never "0 in your pipeline".
  const [view, ways, pipe] = await Promise.all([buildView(token, { sharedCodes: true, lists: true, metrics: false }), waysStand(member, nowMs) ?? waysNow(token, member, nowMs), pipelineStagesFor(member, nowMs)]);
  if (!view.me) throw new Error("signed out");
  const inPipe = new Set(pipe.entries.filter((e) => !["lost", "notnow"].includes(e.stage)).map((e) => e.company));
  const open = new Set(pipe.entries.filter((e) => isOpen(e.stage)).map((e) => e.company));
  await inTurn();
  listsMade++;
  const me = view.me;
  const list = await timed("list.index:all", () => runSliced(memberListSteps(view.companies, me, { ...ways.x, inPipe, open }, was?.list ?? null, nowMs), "list"));
  return { version, startedAt, at: Date.now(), day: dayOf(nowMs), me: view.me, list, alone: weightOf(recordsAlone(view.companies)), ways, mail: pipe.later, pipe: pipeWas, viewVersion: view.version ?? "", codes: view.codes };
}
/** Worked out once however many ask, and kept unless a newer one is. */
function freshLists(token: string, member: string, nowMs: number): Promise<Lists> {
  const fk = `${member}\u0000${stateVersion()}\u0000${lastWrite(member)}`;
  let f = making.get(fk);
  if (!f) {
    const was = lists.get(member);
    // A first list is long, and many come at once after a start: one after another. One made again from the last is short.
    f = (was ? makeLists(token, member, nowMs, was) : inOrder(() => makeLists(token, member, nowMs, undefined)))
      .then((l) => {
        const now = lists.get(member);
        if (!now || now.version < l.version || now.startedAt <= l.startedAt) keepList(member, l);
        return l;
      })
      .finally(() => making.delete(fk));
    making.set(fk, f);
  }
  return f;
}
/** Something these ways in may read has changed since. */
const waysBehind = (member: string, w: Ways): boolean => w.version < stateVersion() && !tableHolds(member, w.version);
/** The member's lists as they are kept, while they may be served as they are; null when they must be worked out first. */
async function readyLists(token: string, member: string, nowMs: number): Promise<Lists | null> {
  asked.delete(member);
  asked.set(member, { token, at: Date.now() });
  while (asked.size > LISTS) asked.delete(asked.keys().next().value!);
  const k = lists.get(member);
  if (!k || k.day !== dayOf(nowMs) || lastWrite(member) >= k.startedAt || k.pipe !== (await pipelineOf(member))) return null;
  const now = Date.now();
  const holds = k.version === stateVersion() || tableHolds(member, k.version);
  const may = holds ? { ok: true, refresh: false } : mayServe(member, k.version, k.startedAt, lastWrite(member), now);
  if (!may.ok) return null;
  listsKept++;
  // Older than TARGETS_KEEP_MS (a role's age moves with the clock), or somebody else's change: behind the page. Ways in from before too, at most every WAYS_AGAIN_MS.
  const oldWays = waysBehind(member, k.ways) && now - k.ways.at > WAYS_AGAIN_MS;
  if (may.refresh || now - k.at > TARGETS_KEEP_MS || oldWays) refreshLater(token, member, oldWays);
  return k;
}
async function listsOf(token: string, member: string, nowMs: number): Promise<Lists> {
  const k = await readyLists(token, member, nowMs);
  if (k) return k;
  const l = await freshLists(token, member, nowMs);
  if (waysBehind(member, l.ways) && Date.now() - l.ways.at > WAYS_AGAIN_MS) refreshLater(token, member, true);
  return l;
}
/** A member's ways in are worked out again behind the page at most this often: about a fifth of a second of the thread each. */
const WAYS_AGAIN_MS = 60_000;
/** The members whose lists are worked out again behind the page, one at a time, when no page is being drawn: whether their ways in are too. */
const behind = new Map<string, { token: string; ways: boolean }>();
let running = false;
/** Who asked for a page of Companies last, newest at the end. */
const asked = new Map<string, { token: string; at: number }>();
function refreshLater(token: string, member: string, ways: boolean): void {
  behind.set(member, { token, ways: ways || !!behind.get(member)?.ways });
  if (!running) void runBehind();
}
async function runBehind(): Promise<void> {
  running = true;
  try {
    for (;;) {
      const next = behind.entries().next().value;
      if (!next) return;
      const [member, x] = next;
      for (let i = 0; i < 100 && heavyLoad() + viewLoad() > 0; i++) await new Promise((r) => setTimeout(r, 100));
      behind.delete(member);
      try {
        const nowMs = Date.now();
        if (x.ways) {
          await waysNow(x.token, member, nowMs);
          // A deal their own email opened or moved (lib/pipelineActions.ts): read here, never in front of the page.
          if (lists.get(member)?.mail) await detectNow(member, nowMs);
        }
        await inTurn();
        await freshLists(x.token, member, nowMs);
      } catch {
        /* the next ask works it out */
      }
    }
  } finally {
    running = false;
  }
}
async function pageFrom(k: Lists, member: string, ask: TargetsAsk, from: number, n: number, nowMs: number): Promise<TargetsAnswer> {
  await runSliced(askSteps(k.list, k.me, ask, nowMs), "ask");
  // Many may ask at once from what is kept, and what is left is one piece: each at a turn of its own.
  await inTurn();
  return timed("list.ask", () => pageOf(k, member, ask, from, n, nowMs));
}
function pageOf(k: Lists, member: string, ask: TargetsAsk, from: number, n: number, nowMs: number): TargetsAnswer {
  const { rows, counts } = listAsk(k.list, k.me, ask, nowMs);
  const start = Math.max(0, Math.min(Math.floor(from) || 0, rows.length));
  const size = Math.max(1, Math.min(Math.floor(n) || TARGETS_PAGE, TARGETS_ROWS_MAX));
  const page = Array.from(rows.subarray(start, start + size), (x) => ((r) => ((g) => (ask.f && g ? { c: r.c, wire: { ...r.wire, sig: g } as TargetsRowWire } : (r as { c: CompanyRec; wire: TargetsRowWire })))(ask.f ? sigAt(k.list, x) : null))(rowAt(k.list, x)));
  return {
    targets: {
      key: askKey(ask),
      from: start,
      next: start + page.length < rows.length ? start + page.length : null,
      rows: page.map((r) => withSaid(r.wire, r.c, k.ways.said, k.ways.bought)),
      // Never every company's count (All Companies' tab, or its list with nothing on): memberCounts.
      counts: memberCounts(counts, ask, k.me),
      pathsOn: k.ways.pathsOn,
      version: k.viewVersion,
      ...(waysBehind(member, k.ways) ? { waysAge: Math.max(1, Date.now() - k.ways.startedAt) } : {}),
    },
    companies: page.map((r) => packedOwn(packCompany(r.c), k.codes)),
  };
}

/**
 * The same page from the member's kept lists, while they may be served as they are (readyLists). When they must be worked out
 * first the member's table is built, so targetsPage waits in the view queue, and this one never does (lib/viewQueue.ts
 * besideSlots). "again": they are made again from the ones before, a short piece of work (inSlot `short`). Null: from nothing, or
 * with every way in worked out anew (after a save of their own), which is as long as a first list and waits in line like one.
 * Null too with RN_LIST_ORDER or RN_LIST_INDEX off: every page waits in one line, as before.
 */
export async function targetsKept(token: string | null, ask: TargetsAsk, from = 0, n = TARGETS_PAGE, nowMs = Date.now()): Promise<TargetsAnswer | "again" | null> {
  const m = token && indexOn() && ordered() ? await memberForToken(token) : null;
  if (!token || !m) return null;
  const k = await readyLists(token, m.id, nowMs);
  return k ? pageFrom(k, m.id, ask, from, n, nowMs) : lists.has(m.id) && waysStand(m.id, nowMs) ? "again" : null;
}

/** One page of Companies for `token`'s member, or null when the token is nobody's. */
export async function targetsPage(token: string | null, ask: TargetsAsk, from = 0, n = TARGETS_PAGE, nowMs = Date.now()): Promise<TargetsAnswer | null> {
  if (!token) return null;
  const m = await memberForToken(token);
  if (!m) return null;
  if (indexOn()) return pageFrom(await listsOf(token, m.id, nowMs), m.id, ask, from, n, nowMs);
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
      rows: page.map((r) => withSaid({ id: r.i.c.id, own: r.own, ways: r.ways, warm: r.warm, lockedWay: r.lockedWay, inPipe: r.inPipe, open: r.open, ...((g) => (ask.f && g ? { sig: g } : {}))(rowSig(r)) }, r.i.c, k.said, k.bought)),
      // Never every company's count (All Companies' tab, or its list with nothing on): memberCounts.
      counts: memberCounts(targetsCounts(k.lists, base, rows.length, k.infos, k.me, nowMs, ask), ask, k.me),
      pathsOn: k.pathsOn,
      version: k.viewVersion,
    },
    companies: page.map((r) => packCompany(r.i.c)),
  };
}
