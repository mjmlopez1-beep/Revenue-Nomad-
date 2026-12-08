"use client";

/**
 * The new design's data, read once and shared by the nav and the pages: every company with its
 * fit, open role, ways in and lists (useTargets), Warm paths' list (useWarmShared), the member's
 * Saved and Hidden companies (lib/ui3.ts) and the actions on them. All of it comes from what the
 * app already loads: the table (AppCtx.infos), GET /api/paths (ways in) and the pipeline.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { WarmRow, WarmView } from "@/lib/paths/types";
import { ui3Action } from "@/lib/ui3";
import { useApp } from "../shell/pages";
import { onPathsChanged, usePaths } from "../network/usePaths";
import { addTargets, useTargetIds } from "../pipelineStore";
import type { CoInfo } from "../model";
import { fit7, openRole, type Fit7, type OpenRole } from "./model";
import { namedFn } from "../model";
import { useToast, type ToastFn } from "../../ui/shared";
import { setCompanyIntent } from "./companyIntent";
import { ownCompanyIds } from "@/lib/matchRules";

/* ---------- Warm paths' list, fetched once a visit ---------- */

type WarmSnap = { data: WarmView | null; off: boolean; failed: boolean };
let wsnap: WarmSnap = { data: null, off: false, failed: false };
let wloading: Promise<void> | null = null;
const wsubs = new Set<(s: WarmSnap) => void>();
export function loadWarm(force = false): Promise<void> {
  if (wloading && !force) return wloading;
  const run = fetch("/api/paths?warm=1", { cache: "no-store", headers: { accept: "application/json" } })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((j: { warm?: WarmView | { on: false } }) => {
      const m = j.warm;
      wsnap = m && m.on ? { data: m, off: false, failed: false } : { data: null, off: true, failed: false };
    })
    .catch(() => {
      wsnap = { ...wsnap, failed: true };
    })
    .finally(() => {
      wloading = null;
      wsubs.forEach((f) => f(wsnap));
    });
  wloading = run;
  return run;
}
// A file imported or removed anywhere (My Network, Warm Paths, Settings): the list is read again, so every warm-path count
// (warmTotal: Home, the nav, My Network, Warm Paths) moves together.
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
import { isGoodFit, isWarm } from "./model";

/* ---------- every company, as the new design reads it ---------- */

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

export function useTargets() {
  const c = useApp();
  const { view: paths } = usePaths();
  const warm = useWarmShared().data;
  // On the target list, and on its way there (pipelineStore addTargets: added the moment it is tapped).
  const inPipe = useTargetIds(true);
  const saved = useMemo(() => new Set(c.me.ui3Saved ?? []), [c.me.ui3Saved]);
  const hidden = useMemo(() => new Set(c.me.ui3Hidden ?? []), [c.me.ui3Hidden]);
  const warmBy = useMemo(() => new Map((warm?.rows ?? []).map((r) => [r.id, r])), [warm]);
  const lockedAt = useMemo(() => new Set(warm?.lockedAt ?? []), [warm]);
  const myFn = namedFn(c.me.function ?? null);
  const own = useMemo(() => ownCompanyIds({ clients: c.me.clients, yours: c.infos.filter((i) => i.engs.some((e) => e.yours)).map((i) => i.c.id) }), [c.infos, c.me.clients]);
  const base = useMemo(
    () =>
      c.infos.map((i) => {
        const role = openRole(i, c.me.function ?? null);
        const mine = own.has(i.c.id);
        return { i, fit: fit7(i, c.me), role, own: mine, hire: !mine && !!role && (role.mine || !myFn) };
      }),
    [c.infos, c.me, myFn, own],
  );
  const rows: TRow[] = useMemo(
    () =>
      base.map((b) => ({
        ...b,
        ways: paths?.counts[b.i.c.id] ?? null,
        warm: warmBy.get(b.i.c.id) ?? null,
        lockedWay: lockedAt.has(b.i.c.id) && !!b.i.c.hidden,
        saved: saved.has(b.i.c.id),
        hidden: hidden.has(b.i.c.id),
        inPipe: inPipe.has(b.i.c.id),
      })),
    [base, paths, warmBy, lockedAt, saved, hidden, inPipe],
  );
  const visible = useMemo(() => rows.filter((r) => !r.hidden), [rows]);
  /**
   * Opportunities: hiring for the member's function now, or a good fit for their practice that is
   * hiring or has a warm way in (someone between the member and the company). Best fit first, then hiring.
   * Kept as built for the owner's review (coordinator, 2026-11-25): a thin ideal client gives few
   * traits, so hiring in the member's own function always counts.
   */
  const opps = useMemo(
    () =>
      visible
        // The member's own client is not an opportunity to win: it shows under All companies, marked as theirs.
        .filter((r) => !r.fit.client && !r.own && (r.hire || (isGoodFit(r.fit) && (!!r.ways?.n || isWarm(r.warm) || r.lockedWay))))
        // Best fit first, then hiring in the member's own function (owner audit 2026-12-03: the top row is a top fit).
        .sort((a, b) => b.fit.order - a.fit.order || Number(b.hire) - Number(a.hire) || (b.ways?.n ?? 0) - (a.ways?.n ?? 0) || a.i.c.name.localeCompare(b.i.c.name)),
    [visible],
  );
  const all = useMemo(() => [...visible].sort((a, b) => b.fit.order - a.fit.order || Number(!!b.role) - Number(!!a.role) || a.i.c.name.localeCompare(b.i.c.name)), [visible]);
  // Saved is folded into the pipeline (competitive audit section 7: one "keep this" list): the In pipeline tab lists the
  // pipeline's companies and any saved before the fold (Profile ui3Saved is kept as it was, nothing is moved or lost).
  const savedRows = useMemo(() => rows.filter((r) => r.inPipe || r.saved), [rows]);
  // Watching: the companies the member follows (the table's "following" view), hidden from the lists or not.
  const watching = useMemo(() => rows.filter((r) => r.i.c.following), [rows]);
  return { rows, opps, all, saved: savedRows, watching, hiddenN: rows.length - visible.length, loading: c.waiting, pathsOn: !!paths };
}

/* ---------- the actions on a company ---------- */

/** The confirmation after Watch is turned on or off: "Watching Acme." or "Stopped watching Acme." */
export function watchWords(message: string | undefined, on: boolean): string {
  const m = /^(?:Following|Stopped following) (.+?)\.?$/.exec(message ?? "");
  const name = m?.[1] ?? "this company";
  return on ? `Watching ${name}. You hear when it moves.` : `Stopped watching ${name}.`;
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
 * right after): "Added to your pipeline as a target. Next: draft a note." with Draft a note, which opens the company with
 * its note drafted (or `draft` when the caller has the note in place, as the company page does). A refusal says why.
 */
export function pipeAddedToast(toast: ToastFn, res: { ok: boolean; message?: string }, go: { id: string; openCompany: (id: string) => void; draft?: () => void }) {
  if (!res.ok) return toast(res.message || "That didn't go through. Try again.", true);
  const said = res.message || "Added to your pipeline as a target.";
  if (/already/i.test(said)) return toast(said);
  toast(`${said} Next: draft a note.`, false, {
    ms: 9000,
    action: { label: "Draft a note", onClick: () => (go.draft ? go.draft() : (setCompanyIntent(go.id, "draft"), go.openCompany(go.id))) },
  });
}

/* ---------- where Warm Paths opens, and Target Companies ---------- */

let warmFocus: { id: string; ask: boolean } | null = null;
/** Warm Paths opens at this company (and with "Request an intro" open when `ask`). Read once. */
export const setWarmFocus = (id: string, ask = false) => void (warmFocus = { id, ask });
export const takeWarmFocus = () => {
  const f = warmFocus;
  warmFocus = null;
  return f;
};

/** Target Companies: the companies list, on its default view. */
export function goTargets(c: ReturnType<typeof useApp>) {
  c.table.setRecordType("companies");
  if (c.table.tab === "hiring") c.table.setTab("all");
  c.openPage("table");
}
