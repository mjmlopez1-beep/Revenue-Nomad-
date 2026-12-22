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
import { buildView, loadState, memberForToken, stateVersion, tableHolds } from "./table";
import { pathsView } from "./paths";
import { warmView } from "./paths/ways";
import { detectNow, pipelineStagesFor, pipelineViewFor } from "./pipelineActions";
import { isOpen } from "./pipeline";
import { packCompany, packedOwn } from "./viewWire";
import type { CompanyRec, Me, View } from "./tableTypes";
import type { WarmRow } from "./paths/types";
import { heavyLoad, lastWrite } from "./readShare";
import { forcedVersion, mayServe } from "./fresh";
import { listAsk, memberList, rowAt, type ListInput, type MemberList } from "./list/targets";
import { inTurn } from "./radar/steps";
import { viewLoad } from "./viewQueue";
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
  const [view, paths, warm, pipe] = await Promise.all([buildView(token), pathsView(token, nowMs).catch(() => null), warmView(token, nowMs).catch(() => null), pipelineViewFor(token, nowMs)]);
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
  while (kept.size > KEEP_MEMBERS) kept.delete(kept.keys().next().value!);
  return got;
}

/** A member changed something: their kept lists go (a write by anyone moves the state's version too). */
export const forgetTargets = (member: string | null | undefined) => void (member && (kept.delete(member), lists.delete(member), waysKept.delete(member)));

/* ---------- from the index ---------- */
const indexOn = () => process.env.RN_LIST_INDEX !== "off";
/** Members whose lists are kept: each is a list of references and a few numbers a company, under a megabyte at 24,000 companies. */
const LISTS = 300;
/**
 * Ways in from before stand after somebody else's change while new ones are worked out behind the page, as Crystal Ball's passes do
 * (owner decision, 2026-12-22: nobody waits on them), for a member who asked in the last WAYS_STALE_MS. Never past a change of
 * the member's own, or one that gates privacy or money.
 */
export const WAYS_STALE_MS = 10 * 60_000;
type Ways = { version: number; startedAt: number; at: number; day: number; x: Pick<ListInput, "counts" | "warm" | "lockedAt">; pathsOn: boolean };
type Lists = { version: number; startedAt: number; at: number; day: number; me: Me; list: MemberList; ways: Ways; mail: boolean; /** The member's pipeline as it was read (the very object: a change makes another). */ pipe: unknown; viewVersion: string; codes: View["codes"] };
const lists = new Map<string, Lists>();
const making = new Map<string, Promise<Lists>>();
const waysMaking = new Map<string, Promise<Ways>>();
const waysKept = new Map<string, Ways>();
/** For the checks: lists worked out, and answered from one kept. */
let listsMade = 0;
let listsKept = 0;
export const targetsStats = () => ({ made: listsMade, kept: listsKept, members: lists.size });
const keepList = (member: string, l: Lists) => {
  lists.delete(member);
  lists.set(member, l);
  while (lists.size > LISTS) lists.delete(lists.keys().next().value!);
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
      const p = paths && paths.on ? paths : null;
      const w = warm && warm.on ? warm : null;
      const ways: Ways = { version, startedAt, at: Date.now(), day: dayOf(nowMs), x: { counts: p?.counts ?? null, warm: w?.rows ?? null, lockedAt: w?.lockedAt ?? null }, pathsOn: !!p };
      const now = waysKept.get(member);
      if (!now || now.startedAt <= startedAt) {
        waysKept.delete(member);
        waysKept.set(member, ways);
        while (waysKept.size > LISTS) waysKept.delete(waysKept.keys().next().value!);
      }
      return ways;
    })().finally(() => waysMaking.delete(fk));
    waysMaking.set(fk, f);
  }
  return f;
}
/** The member's ways in: this state's, or the ones before while they may stand. */
async function waysFor(token: string, member: string, nowMs: number): Promise<Ways> {
  const was = waysKept.get(member);
  if (was && was.day === dayOf(nowMs) && Date.now() - was.at < WAYS_STALE_MS && was.version >= forcedVersion(member) && lastWrite(member) < was.startedAt) return was;
  return waysNow(token, member, nowMs);
}

/** The member's pipeline on the state now. Their table never shows it (tableHolds), and their lists do. */
const pipelineOf = async (member: string): Promise<unknown> => (await loadState()).pipeline?.[member] ?? null;
async function makeLists(token: string, member: string, nowMs: number, was: Lists | undefined): Promise<Lists> {
  const version = stateVersion();
  const startedAt = Date.now();
  const pipeWas = await pipelineOf(member);
  // The pipeline is a list here: a read of it that fails fails the page's (it says so, with Try again), never "0 in your pipeline".
  const [view, ways, pipe] = await Promise.all([buildView(token, { sharedCodes: true, lists: true }), waysFor(token, member, nowMs), pipelineStagesFor(member, nowMs)]);
  if (!view.me) throw new Error("signed out");
  const inPipe = new Set(pipe.entries.filter((e) => !["lost", "notnow"].includes(e.stage)).map((e) => e.company));
  const open = new Set(pipe.entries.filter((e) => isOpen(e.stage)).map((e) => e.company));
  await inTurn();
  listsMade++;
  const list = memberList(view.companies, view.me, { ...ways.x, inPipe, open }, was?.list ?? null, nowMs);
  return { version, startedAt, at: Date.now(), day: dayOf(nowMs), me: view.me, list, ways, mail: pipe.later, pipe: pipeWas, viewVersion: view.version ?? "", codes: view.codes };
}
/** Worked out once however many ask, and kept unless a newer one is. */
function freshLists(token: string, member: string, nowMs: number): Promise<Lists> {
  const fk = `${member}\u0000${stateVersion()}\u0000${lastWrite(member)}`;
  let f = making.get(fk);
  if (!f) {
    f = makeLists(token, member, nowMs, lists.get(member))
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
async function listsOf(token: string, member: string, nowMs: number): Promise<Lists> {
  const k = lists.get(member);
  if (k && k.day === dayOf(nowMs) && lastWrite(member) < k.startedAt && k.pipe === (await pipelineOf(member))) {
    const now = Date.now();
    const holds = k.version === stateVersion() || tableHolds(member, k.version);
    const may = holds ? { ok: true, refresh: false } : mayServe(member, k.version, k.startedAt, lastWrite(member), now);
    if (may.ok) {
      listsKept++;
      keepList(member, k);
      // Older than TARGETS_KEEP_MS (a role's age moves with the clock), or somebody else's change: behind the page. Ways in from before too, at most every WAYS_AGAIN_MS.
      const oldWays = k.ways.version < stateVersion() && !tableHolds(member, k.ways.version) && now - k.ways.at > WAYS_AGAIN_MS;
      if (may.refresh || now - k.at > TARGETS_KEEP_MS || oldWays) refreshLater(token, member, oldWays);
      return k;
    }
  }
  return freshLists(token, member, nowMs);
}
/** A member's ways in are worked out again behind the page at most this often: about a fifth of a second of the thread each. */
const WAYS_AGAIN_MS = 60_000;
/** The members whose lists are worked out again behind the page, one at a time, when no page is being drawn: whether their ways in are too. */
const behind = new Map<string, { token: string; ways: boolean }>();
let running = false;
function refreshLater(token: string, member: string, ways: boolean): void {
  behind.set(member, { token, ways: ways || !!behind.get(member)?.ways });
  if (!running) void runBehind();
}
async function runBehind(): Promise<void> {
  running = true;
  try {
    for (;;) {
      const next = behind.entries().next();
      if (next.done) return;
      const [member, x] = next.value;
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
async function pageFromIndex(token: string, member: string, ask: TargetsAsk, from: number, n: number, nowMs: number): Promise<TargetsAnswer> {
  const k = await listsOf(token, member, nowMs);
  const { rows, counts } = listAsk(k.list, k.me, ask, nowMs);
  const start = Math.max(0, Math.min(Math.floor(from) || 0, rows.length));
  const size = Math.max(1, Math.min(Math.floor(n) || TARGETS_PAGE, TARGETS_ROWS_MAX));
  const page = Array.from(rows.subarray(start, start + size), (x) => rowAt(k.list, x));
  return {
    targets: {
      key: askKey(ask),
      from: start,
      next: start + page.length < rows.length ? start + page.length : null,
      rows: page.map((r) => r.wire),
      // Never every company's count (All Companies' tab, or its list with nothing on): memberCounts.
      counts: memberCounts(counts, ask, k.me),
      pathsOn: k.ways.pathsOn,
      version: k.viewVersion,
    },
    companies: page.map((r) => packedOwn(packCompany(r.c), k.codes)),
  };
}

/** One page of Companies for `token`'s member, or null when the token is nobody's. */
export async function targetsPage(token: string | null, ask: TargetsAsk, from = 0, n = TARGETS_PAGE, nowMs = Date.now()): Promise<TargetsAnswer | null> {
  if (!token) return null;
  const m = await memberForToken(token);
  if (!m) return null;
  if (indexOn()) return pageFromIndex(token, m.id, ask, from, n, nowMs);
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
