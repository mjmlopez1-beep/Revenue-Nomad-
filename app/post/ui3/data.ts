"use client";

/**
 * The new design's data, read once and shared by the nav and the pages: every company with its
 * fit, open role, ways in and lists (useTargets), Warm paths' list (useWarmShared), the member's
 * Saved and Hidden companies (lib/ui3.ts) and the actions on them. All of it comes from what the
 * app already loads: the table (AppCtx.infos), GET /api/paths (ways in) and the pipeline.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { WarmView } from "@/lib/paths/types";
import { ui3Action } from "@/lib/ui3";
import { useApp } from "../shell/pages";
import { onPathsChanged, usePaths } from "../network/usePaths";
import { addTargets, useOpenDealIds, useTargetIds } from "../pipelineStore";
import { baseRows, targetLists, targetRows } from "./targetsModel";
import { useToast, type ToastFn } from "../../ui/shared";
import { setCompanyIntent } from "./companyIntent";

/* ---------- Warm paths' list, fetched once a visit ---------- */

type WarmSnap = { data: WarmView | null; off: boolean; failed: boolean };
let wsnap: WarmSnap = { data: null, off: false, failed: false };
let wloading: Promise<void> | null = null;
const wsubs = new Set<(s: WarmSnap) => void>();
let wAt = 0;
/** A visit to Warm Paths reads the list again, unless it was read this recently: a full page load reads it once, not twice (PERF-2). */
export const WARM_FRESH_MS = 5_000;
export const loadWarmOnVisit = (): Promise<void> => (wloading ?? (Date.now() - wAt < WARM_FRESH_MS ? Promise.resolve() : loadWarm(true)));
/** Each read of the list, numbered: only the newest one's answer lands (an older read finishing last never puts back the list from before an open). */
let wSeq = 0;
export function loadWarm(force = false): Promise<void> {
  if (wloading && !force) return wloading;
  const seq = ++wSeq;
  const run = fetch("/api/paths?warm=1", { cache: "no-store", headers: { accept: "application/json" } })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((j: { warm?: WarmView | { on: false } }) => {
      if (seq !== wSeq) return;
      const m = j.warm;
      wsnap = m && m.on ? { data: m, off: false, failed: false } : { data: null, off: true, failed: false };
      wAt = Date.now();
    })
    .catch(() => {
      if (seq === wSeq) wsnap = { ...wsnap, failed: true };
    })
    .finally(() => {
      if (seq !== wSeq) return;
      wloading = null;
      wsubs.forEach((f) => f(wsnap));
    });
  wloading = run;
  return run;
}
// A file imported or removed anywhere (My Network, Warm Paths, Settings): the list is read again, so every warm-path count
// (warmTotal: Home, My Network, Warm Paths) moves together; the sidebar's layered number reloads with ways in.
onPathsChanged(() => void loadWarm(true));

export function useWarmShared(): WarmSnap {
  const [s, setS] = useState(wsnap);
  useEffect(() => {
    wsubs.add(setS);
    setS(wsnap);
    if (!wsnap.data && !wsnap.off && !wloading) void loadWarm();
    return () => {
      wsubs.delete(setS);
    };
  }, []);
  return s;
}

// The warm list and the ask live in model.ts (pure, so the checks read them); re-exported here for the pages.
export { askOf, isWarm, knownCount, lockedWarm, warmList, warmPathCount, warmTotal } from "./model";


/* ---------- every company, as the new design reads it ---------- */

// The lists and their order are pure (targetsModel.ts), so the server's paged read works them out the same way.
export type { TRow } from "./targetsModel";

/** The last answer, while it is asked for again with the very same things (each component that calls useTargets asks). */
function keepLast<A extends readonly unknown[], R>(f: (...a: A) => R): (...a: A) => R {
  let last: { a: A; r: R } | null = null;
  return (...a: A) => {
    if (last && last.a.length === a.length && last.a.every((x, k) => x === a[k])) return last.r;
    const r = f(...a);
    last = { a, r };
    return r;
  };
}
const sharedBase = keepLast(baseRows);
type PathsNow = ReturnType<typeof usePaths>["view"];
type WarmNow = ReturnType<typeof useWarmShared>["data"];
const sharedLists = keepLast((base: ReturnType<typeof baseRows>, me: Parameters<typeof targetRows>[1], paths: PathsNow, warm: WarmNow, inPipe: ReadonlySet<string>, open: ReadonlySet<string>) =>
  targetLists(targetRows(base, me, { counts: paths?.counts ?? null, warm: warm?.rows ?? null, lockedAt: warm?.lockedAt ?? null, signs: paths?.signs ?? null, off: paths?.off ?? null, picks: paths?.picks ?? null, inPipe, open })),
);

/** Companies' base rows (fit, own, hiring) for the member's companies: the very rows Companies counts with, shared. */
export function useTargetBase() {
  const c = useApp();
  return useMemo(() => sharedBase(c.infos, c.me), [c.infos, c.me]);
}

export function useTargets() {
  const c = useApp();
  const { view: paths } = usePaths();
  const warm = useWarmShared().data;
  // On the target list, and on its way there (pipelineStore addTargets: added the moment it is tapped).
  const inPipe = useTargetIds(true);
  const open = useOpenDealIds();
  // The sidebar's counts and the page on screen both read these, from the same table: worked out once for both (sharedBase,
  // sharedLists), never once each (a few thousand companies, sorted four ways, twice on every change froze the page).
  const base = useMemo(() => sharedBase(c.infos, c.me), [c.infos, c.me]);
  const lists = useMemo(() => sharedLists(base, c.me, paths, warm, inPipe, open), [base, c.me, paths, warm, inPipe, open]);
  return { ...lists, loading: c.waiting, pathsOn: !!paths };
}

/* ---------- the actions on a company ---------- */

/** The confirmation after Watch is turned on or off: "Watching Acme." or "Stopped watching Acme." */
export function watchWords(message: string | undefined, on: boolean): string {
  const m = /^(?:Following|Stopped following) (.+?)\.?$/.exec(message ?? "");
  const name = m?.[1] ?? "this company";
  return on ? `Watching ${name}.` : `Stopped watching ${name}.`;
}

export function useCoActs() {
  const c = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const save = useCallback((id: string, on: boolean) => c.act(ui3Action({ ui3Save: { id, on } })), [c]);
  const hide = useCallback((id: string, on: boolean) => c.act(ui3Action({ ui3Hide: { id, on } })), [c]);
  const toast = useToast();
  // Watch on or off: a short confirmation in the words the page uses (Watch, not Follow).
  const follow = useCallback(
    async (id: string, on: boolean) => {
      const r = await c.act({ type: "follow", companyId: id, on }, { quiet: true });
      if (r.ok !== false) toast(watchWords(r.message, on));
      return r;
    },
    [c, toast],
  );
  /** Add to pipeline: a company the member can see goes in as Target. */
  const addPipe = useCallback(
    async (id: string) => {
      // Optimistic: the company reads as on the target list at once, and comes off again on a refusal.
      setBusy(id);
      try {
        const r = await addTargets([id]);
        return r.ok ? r : { ...r, message: `${r.message || "That didn't go through."} It is not in your pipeline yet.` };
      } finally {
        setBusy(null);
      }
    },
    [],
  );
  return { save, hide, follow, addPipe, busy };
}

/**
 * The one answer to Add to pipeline, on every surface (competitive audit section 7: one verb, and the next step offered
 * right after): "Added to your pipeline. Next: write to them." with Write a note, which opens the company with
 * its note drafted (or `draft` when the caller has the note in place, as the company page does). A refusal says why.
 */
export function pipeAddedToast(toast: ToastFn, res: { ok: boolean; message?: string }, go: { id: string; openCompany: (id: string) => void; draft?: () => void; /** Under a sheet that opens while it shows. */ behind?: boolean }) {
  if (!res.ok) return toast(res.message || "That didn't go through. Try again.", true);
  const said = res.message || "Added to your pipeline.";
  if (/already/i.test(said)) return toast(said);
  toast(`${said} Next: write to them.`, false, {
    ms: 9000,
    behind: go.behind,
    action: { label: "Write a note", onClick: () => (go.draft ? go.draft() : (setCompanyIntent(go.id, "draft"), go.openCompany(go.id))) },
  });
}

/* ---------- where Warm Paths opens, and Companies ---------- */

let warmFocus: { id: string; ask: boolean } | null = null;
/** Warm Paths opens at this company (and with "Request an intro" open when `ask`). Read once. */
export const setWarmFocus = (id: string, ask = false) => void (warmFocus = { id, ask });
export const takeWarmFocus = () => {
  const f = warmFocus;
  warmFocus = null;
  return f;
};

/** "See your map": Warm Paths opens on its map. Said to the page too, when it is already up. */
export const WARM_MAP = "merlin:warm-map";
let warmMap = false;
/** What the map opens on (the new Home, RN_HOME3): the people to meet, or one company with everyone who leads there. Null: as usual. */
export type WarmSee = { meet: true } | { co: { id: string; name: string } } | null;
let warmSee: WarmSee = null;
export const warmSeeOwed = (): WarmSee => warmSee;
export function openWarmMap(c: Pick<ReturnType<typeof useApp>, "openPage">, see: WarmSee = null) {
  warmMap = true;
  warmSee = see;
  c.openPage("warm");
  window.dispatchEvent(new Event(WARM_MAP));
}
/** Is the map owed? `link`: the page was opened by an email's or the bell's "See your map". */
export const warmMapOwed = (link = false) => (warmMap ||= link);
export const warmMapDone = () => void ((warmMap = false), (warmSee = null));

/** Companies: the companies list, on its default view. */
export function goTargets(c: ReturnType<typeof useApp>) {
  c.table.setRecordType("companies");
  if (c.table.tab === "hiring") c.table.setTab("all");
  c.openPage("table");
}
