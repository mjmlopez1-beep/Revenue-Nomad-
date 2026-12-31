"use client";

/**
 * Companies from the server, 50 rows at a time (rel19, lib/targetsPage.ts GET /api/table?targets=1): the
 * first screen draws its rows without waiting for the member's whole table, Show more and scrolling ask for the next
 * 50, and a new tab, question, quick filter or search asks the server again. Every count is the server's, on every
 * company.
 *
 * The server says which rows, in which order, with what only it knows (ways in, Warm paths, the pipeline, whether the
 * company is the member's own). Each row's company is the freshest the page has: the whole table's record once it is
 * here (an unlock, a follow or a fact shows at once), else the record the page came with.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CompanyRec, Me } from "@/lib/tableTypes";
import { unpackCompany } from "@/lib/viewWire";
import type { TargetsAnswer, TargetsRowWire } from "@/lib/targetsPage";
import { deriveAll, namedFn, type CoInfo } from "../model";
import { fit7, openRole } from "./model";
import { askKey, askOfKey, type TargetsAsk, type TargetsCounts, type TRow } from "./targetsModel";

/** Rows a page asks for (lib/targetsPage.ts TARGETS_PAGE). */
export const TARGETS_PAGE = 50;
/** The most rows one read asks for when the page draws its list again (lib/targetsPage.ts TARGETS_ROWS_MAX). */
const AGAIN_MAX = 200;
/** A search waits this long after the last key before it asks. */
const TYPE_WAIT_MS = 250;
/** A change on the page (an unlock, a follow, the whole table landing) asks for the rows again after this. */
const AGAIN_WAIT_MS = 600;
/**
 * Ways in worked out before this visit (TargetsAnswer waysAge) are drawn at once and replaced on it: the page asks again behind
 * the rows after each of these, until the ones it has were worked out since it asked first. The server works them out again at
 * most once a minute a member (lib/targetsPage.ts WAYS_AGAIN_MS), which these outlast.
 */
export const WAYS_WAITS_MS = [3_000, 7_000, 15_000, 25_000, 30_000];
/** Whether ways in of this age are from before a visit that has lasted `visitMs`. */
export const waysFromBefore = (waysAge: number | undefined, visitMs: number): boolean => waysAge !== undefined && waysAge > visitMs;

export type TargetsPage = TargetsAnswer["targets"] & { companies: CompanyRec[] };

const query = (a: TargetsAsk, from: number, n: number) => {
  const q = new URLSearchParams({ targets: "1", tab: a.tab, tile: a.tile, from: String(from) });
  if (a.q) q.set("q", a.q);
  if (a.qf) q.set("qf", a.qf);
  if (a.hired?.repeat) q.set("repeat", "1");
  if (a.hired?.fn) q.set("fn", a.hired.fn);
  if (a.hired?.kind) q.set("kind", a.hired.kind);
  if (a.hired?.months) q.set("months", String(a.hired.months));
  if (a.f) q.set("f", JSON.stringify(a.f));
  if (n !== TARGETS_PAGE) q.set("n", String(n));
  return `/api/table?${q}`;
};

/** One page, or null on any answer without one (signed out, busy, offline). */
export async function fetchTargets(a: TargetsAsk, from = 0, n = TARGETS_PAGE): Promise<TargetsPage | null> {
  try {
    const r = await fetch(query(a, from, n), { cache: "no-store", headers: { accept: "application/json" } });
    const j = (await r.json().catch(() => null)) as TargetsAnswer | null;
    return r.ok ? pageOf(j) : null;
  } catch {
    return null;
  }
}

/**
 * A read that fails (busy, offline, a deploy) is asked again before the page says so: after 3, 8 and 12 seconds, so a
 * slow moment on the server never flashes Try again (perf plan 7: Try again only once reads over 20 seconds failed).
 */
const RETRY_WAITS_MS = [3000, 8000, 12000];
async function fetchTargetsPatient(a: TargetsAsk, from: number, n: number, still: () => boolean): Promise<TargetsPage | null> {
  let p = await fetchTargets(a, from, n);
  for (const ms of RETRY_WAITS_MS) {
    if (p || !still()) break;
    await new Promise((r) => setTimeout(r, ms));
    if (!still()) break;
    p = await fetchTargets(a, from, n);
  }
  return p;
}

/**
 * The last answer of each list this member opened in this tab (newest LIST_KEEP): coming back to Companies draws it at
 * once and asks the server again behind it, instead of an empty list while the read runs (Back to Companies took
 * seconds). Kept by member and list, in memory only, for LIST_KEEP_MS.
 */
const LIST_KEEP = 24;
const LIST_KEEP_MS = 30 * 60_000;
const listKept = new Map<string, { at: number; s: State }>();
const keptList = (k: string): State | null => {
  const hit = listKept.get(k);
  if (!hit || Date.now() - hit.at > LIST_KEEP_MS) return null;
  return hit.s;
};
const keepList = (k: string, s: State) => {
  if (!s.key) return;
  listKept.delete(k);
  listKept.set(k, { at: Date.now(), s });
  while (listKept.size > LIST_KEEP) listKept.delete(listKept.keys().next().value!);
};

/** The answer of GET ?targets=1, read: its rows and counts, its companies with their empty cells put back. */
const pageOf = (j: TargetsAnswer | null): TargetsPage | null => (j?.targets ? { ...j.targets, companies: (j.companies ?? []).map(unpackCompany) } : null);

/** The first page app/Root.tsx asked for while the app's code downloaded, taken once by the page that wants that list. */
type Early = { key: string; p: Promise<unknown> };
const takeEarly = (a: TargetsAsk): Promise<TargetsPage | null> | null => {
  const g = globalThis as { __merlinTargetsEarly?: Early };
  const e = g.__merlinTargetsEarly;
  g.__merlinTargetsEarly = undefined;
  return e && e.key === askKey(a) ? e.p.then((j) => pageOf(j as TargetsAnswer | null)) : null;
};

type State = { key: string; rows: TargetsRowWire[]; cos: Map<string, CompanyRec>; counts: TargetsCounts | null; next: number | null; pathsOn: boolean; version: string; /** Ways in from before the visit, and when this answer came. */ waysAge?: number; at?: number };
const EMPTY: State = { key: "", rows: [], cos: new Map(), counts: null, next: null, pathsOn: false, version: "" };

/**
 * The list on screen once its first rows were read again. One read answers AGAIN_MAX rows: the ones the page had past them stay as
 * they were read, so a member far down keeps their place. A row the answer no longer has either left the list, and goes, or moved
 * further down, and stays: the list's own count says how many left.
 */
export function readAgain(cur: State, p: TargetsPage): State {
  const cos = new Map(p.companies.map((c) => [c.id, c]));
  const now = { key: p.key, rows: p.rows, cos, counts: p.counts, next: p.next, pathsOn: p.pathsOn, version: p.version, waysAge: p.waysAge, at: Date.now() };
  if (cur.key !== p.key || p.next == null || cur.rows.length <= p.rows.length) return now;
  const was = new Map(cur.rows.map((r, i) => [r.id, i]));
  const have = new Set(p.rows.map((r) => r.id));
  const left = cur.rows.filter((r) => !have.has(r.id));
  const last = p.rows.reduce((m, r) => Math.max(m, was.get(r.id) ?? -1), -1);
  // All Companies with nothing on never says its count (memberCounts). There only a company the member hid leaves, and those are counted.
  const size = (c: TargetsCounts | null) => c?.n ?? -(c?.hiddenN ?? 0);
  const gone = size(cur.counts) + p.rows.filter((r) => !was.has(r.id)).length - size(p.counts);
  const rest = left.slice(Math.max(0, Math.min(gone, left.filter((r) => was.get(r.id)! < last).length)));
  if (!rest.length) return now;
  for (const r of rest) if (!cos.has(r.id) && cur.cos.has(r.id)) cos.set(r.id, cur.cos.get(r.id)!);
  const rows = [...p.rows, ...rest];
  return { ...now, rows, next: cur.next == null ? null : rows.length };
}

/**
 * The list `ask` names, a page at a time. `byId`: the whole table's companies when they are here. `changed`: the table's
 * version as the page has it; a version the rows were not read at makes the page ask again (the whole table arriving at
 * the version the first page was read at does not). `pipe`: the member's pipeline as the page has it; a change after it
 * first arrives (an add or a move, which leave the version alone) asks again too. `inPipe`: the pipeline as the page knows it now.
 */
export function useTargetsPages(ask: TargetsAsk, o: { /** Rows the page had when it was left: a reload asks for that many at once. */ first?: number; me: Me; byId: ReadonlyMap<string, CoInfo>; changed: string | null | undefined; pipe: unknown; inPipe: ReadonlySet<string> }) {
  const key = askKey(ask);
  const keepKey = (k: string) => `${o.me.id}\u0000${k}`;
  const [s, setS0] = useState<State>(() => keptList(keepKey(key)) ?? EMPTY);
  const meRef = useRef(o.me.id);
  meRef.current = o.me.id;
  /** Every answer on screen is kept for this member and list (listKept). */
  const setS = useCallback((next: State | ((cur: State) => State)) => {
    setS0((cur) => {
      const s2 = typeof next === "function" ? next(cur) : next;
      if (s2 !== cur) keepList(`${meRef.current}\u0000${s2.key}`, s2);
      return s2;
    });
  }, []);
  const [busy, setBusy] = useState(false);
  /** The read that failed last: of the list itself, or of its next rows. */
  const [failed, setFailed] = useState<"list" | "more" | null>(null);
  const askRef = useRef(ask);
  askRef.current = ask;
  const keyRef = useRef(key);
  keyRef.current = key;
  const loaded = useRef(0);
  loaded.current = s.key === key ? s.rows.length : 0;
  const gen = useRef(0);

  /** Rows [0, n) of the list on screen, asked again (a new list, or the same one after a change). */
  const load = useCallback((n: number, early: Promise<TargetsPage | null> | null = null) => {
    const g = ++gen.current;
    const a = askRef.current;
    const read = () => fetchTargetsPatient(a, 0, Math.min(Math.max(n, TARGETS_PAGE), AGAIN_MAX), () => g === gen.current);
    setBusy(true);
    // Whatever failed before is not said of this read.
    setFailed(null);
    // The early read asks once: a busy moment then is asked again here, as patiently as any other.
    void (early ? early.then((p) => p ?? read()) : read()).then((p) => {
      if (g !== gen.current) return;
      setBusy(false);
      if (!p || p.key !== askKey(a)) return setFailed("list");
      setS((cur) => readAgain(cur, p));
    });
  }, []);

  // A new list: at once, or after the last key of a search.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      // Back to Companies: the list kept from the last visit is on screen already (useState above); ask again behind it.
      const n = Math.max(s.key === key ? s.rows.length : 0, o.first ?? 0, TARGETS_PAGE);
      const early = takeEarly(askRef.current);
      return load(n, n > TARGETS_PAGE ? null : early);
    }
    // A list opened before in this tab: drawn at once from what was kept, then asked again behind it.
    const kept = keptList(keepKey(key));
    if (kept) setS(kept);
    const t = setTimeout(() => load(kept ? Math.max(kept.rows.length, TARGETS_PAGE) : TARGETS_PAGE), ask.q ? TYPE_WAIT_MS : 0);
    return () => clearTimeout(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // The same list after a change on the page: the rows it had, asked again.
  const seen = useRef(o.changed);
  const readAt = useRef("");
  readAt.current = s.version;
  useEffect(() => {
    if (seen.current === o.changed) return;
    seen.current = o.changed;
    if (!o.changed || o.changed === readAt.current) return;
    const t = setTimeout(() => load(loaded.current), AGAIN_WAIT_MS);
    return () => clearTimeout(t);
  }, [o.changed, load]);
  const seenPipe = useRef(o.pipe);
  useEffect(() => {
    const was = seenPipe.current;
    seenPipe.current = o.pipe;
    if (was === o.pipe || !was) return;
    const t = setTimeout(() => load(loaded.current), AGAIN_WAIT_MS);
    return () => clearTimeout(t);
  }, [o.pipe, load]);

  // Ways in from before this visit: asked again behind the rows, which stay as they are until the new ones are here.
  const visit = useRef(Date.now());
  const waysTry = useRef(0);
  useEffect(() => {
    if (s.key !== key || s.at === undefined || s.at < visit.current || !waysFromBefore(s.waysAge, s.at - visit.current) || waysTry.current >= WAYS_WAITS_MS.length) return;
    let on = true;
    const t = setTimeout(() => {
      waysTry.current++;
      const g = gen.current;
      const n = Math.min(Math.max(loaded.current, TARGETS_PAGE), AGAIN_MAX);
      void fetchTargets(askRef.current, 0, n).then((p) => {
        // Another list, or a newer answer of this one, came meanwhile.
        if (!on || g !== gen.current || keyRef.current !== key) return;
        setS((cur) => (cur.key !== key ? cur : !p || p.key !== key ? { ...cur, at: Date.now() } : readAgain(cur, p)));
      });
    }, WAYS_WAITS_MS[waysTry.current]);
    return () => ((on = false), clearTimeout(t));
  }, [key, s.key, s.at, s.waysAge]);

  /** The next 50 (Show more, or the end of the list scrolled into view). */
  const more = useCallback(() => {
    if (busy || s.key !== keyRef.current || s.next == null) return;
    const g = gen.current;
    const a = askRef.current;
    setBusy(true);
    setFailed(null);
    void fetchTargetsPatient(a, s.next, TARGETS_PAGE, () => g === gen.current).then((p) => {
      if (g !== gen.current) return;
      setBusy(false);
      if (!p || p.key !== askKey(a)) return setFailed("more");
      setS((cur) => {
        if (cur.key !== p.key) return cur;
        const have = new Set(cur.rows.map((r) => r.id));
        const cos = new Map(cur.cos);
        for (const c of p.companies) cos.set(c.id, c);
        return { ...cur, rows: [...cur.rows, ...p.rows.filter((r) => !have.has(r.id))], cos, counts: p.counts, next: p.next };
      });
    });
  }, [busy, s.key, s.next]);

  const myFn = namedFn(o.me.function ?? null);
  const hidden = useMemo(() => new Set(o.me.ui3Hidden ?? []), [o.me.ui3Hidden]);
  const saved = useMemo(() => new Set(o.me.ui3Saved ?? []), [o.me.ui3Saved]);
  const rows: TRow[] = useMemo(() => {
    // A newer list on its way: the last one's rows stay until it lands (stale), never an empty list in between.
    const out: TRow[] = [];
    for (const w of s.rows) {
      // Hidden just now: it goes at once (the next answer leaves it out too).
      if (hidden.has(w.id) && askRef.current.tab !== "watching" && askRef.current.tab !== "saved") continue;
      const rec = s.cos.get(w.id);
      const i = o.byId.get(w.id) ?? (rec ? deriveAll([rec])[0] : null);
      if (!i) continue;
      const role = openRole(i, o.me.function ?? null);
      out.push({ i, fit: fit7(i, o.me), role, own: w.own, hire: !w.own && !!role && (role.mine || !myFn), ways: w.ways, warm: w.warm, lockedWay: w.lockedWay && !!i.c.hidden, ...(w.sig ? { sig: w.sig } : {}), saved: saved.has(w.id), hidden: hidden.has(w.id), inPipe: w.inPipe || o.inPipe.has(w.id), open: w.open, ...(w.said ? { said: w.said } : {}) });
    }
    return out;
  }, [s, o.byId, o.me, o.inPipe, hidden, saved, myFn]);

  const ready = s.key === key;
  /**
   * The rows on screen may stay while the next answer is on its way only when it is the same tab, question and quick
   * filter with other search words (typing narrows the list in place). A new tab, question or quick filter never
   * shows the last list's rows under its own name (QA audit FUNC-6: "16 companies in your pipeline, hiring now" over
   * All Companies' rows, for as long as the read took, and for good when it failed).
   */
  const was = ready ? null : askOfKey(s.key);
  const sameList = ready || (!!was && was.tab === ask.tab && was.tile === ask.tile && was.qf === ask.qf && JSON.stringify([was.hired, was.f]) === JSON.stringify([ask.hired, ask.f]));
  return {
    rows: sameList ? rows : [],
    /** The tabs' and the question tiles' counts are of every company, whatever list is on screen: they stay. */
    counts: s.counts,
    /** Every row of the list on screen, on the server. Null until that list's own answer is here. */
    total: ready ? (s.counts?.n ?? null) : null,
    next: ready ? s.next : null,
    more,
    /** Nothing to draw for this list yet: no answer at all, or the answer on screen is of another list. */
    loading: !s.counts || !sameList,
    /** This list's own answer is here (its rows, its count and its quick filters' counts are its own). */
    ready,
    /** Another list was asked for and its answer is not here yet (FUNC-9): no count, heading or empty state of the new list until it is known. */
    pending: !!s.counts && !ready,
    /** A newer list is on its way (the rows on screen are the last one's until it lands). */
    stale: !ready || busy,
    busy,
    /** The read of the list on screen failed: the page says so with Try again, never the last list's rows. */
    failed: failed === "list" && (!s.counts || !ready),
    /** The next rows didn't load (Show more): said by the button, which asks again. */
    moreFailed: failed === "more" && ready,
    retry: () => load(Math.max(loaded.current, TARGETS_PAGE)),
    pathsOn: s.pathsOn,
  };
}
