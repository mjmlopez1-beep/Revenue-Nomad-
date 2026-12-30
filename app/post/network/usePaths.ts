"use client";

/**
 * The member's smart ways in (GET /api/paths), read once per page load and shared by every part that
 * shows them: Your network's LinkedIn card and "Your hidden paths", the record's "Smart ways in" and
 * Crystal Ball's chip. With Your network off the answer is { on: false } and none of them render.
 */
import { useEffect, useState } from "react";
import type { CompanyPathsView, KnownView, PathsAnswer, PathsView } from "@/lib/paths/types";
import type { IntroPlanView } from "@/lib/paths/intro";
import { errorText } from "../../ui/shared";

type Snap = { answer: PathsAnswer | null; failed: boolean; version: number };
let snap: Snap = { answer: null, failed: false, version: 0 };
let loading: Promise<void> | null = null;
const subs = new Set<(s: Snap) => void>();
const companyCache = new Map<string, CompanyPathsView>();

function set(answer: PathsAnswer | null, failed = false) {
  if (answer && answer !== snap.answer) companyCache.clear();
  snap = { answer, failed, version: snap.version + (answer !== snap.answer ? 1 : 0) };
  subs.forEach((f) => f(snap));
}

/** Each read numbered: only the newest one's answer lands (an older read finishing last never puts back what was there before an open or an import). */
let pSeq = 0;
export function loadPaths(force = false): Promise<void> {
  if (loading && !force) return loading;
  const seq = ++pSeq;
  const run: Promise<void> = fetch("/api/paths", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((j: { view: PathsAnswer }) => {
      if (seq === pSeq) set(j.view);
    })
    .catch(() => {
      if (seq === pSeq) set(snap.answer, true);
    })
    .finally(() => {
      if (loading === run) loading = null;
    });
  loading = run;
  return run;
}

/**
 * Upload the member's own Connections.csv (its text) or contacts CSV (only the columns they picked:
 * lib/paths/csv.ts pickColumns), or delete either. The answer replaces the view, and who they know
 * (useKnown) is read again.
 */
/**
 * Run when the member's own sources change (a file imported or removed): every count of warm paths is read again at once,
 * so Home, the nav, My Network and Warm Paths never show the number from before the file (gate audit 2026-12-06: Home
 * stayed 0 after an upload on My Network). ui3/data.ts listens and reads Warm Paths' list again.
 */
const changed = new Set<() => void>();
export const onPathsChanged = (f: () => void) => (changed.add(f), () => void changed.delete(f));

/**
 * The member's own file or set-aside people changed, and with them which companies a warm path opens (lib/paths/opens.ts):
 * the table is owed again, so a company the file just opened shows open at once, never locked until the next visit.
 * app/Root.tsx listens for this event by its name (it does not load this module).
 */
/**
 * A company opened (unlocked, or opened on the trial): the member's people there and their ways in change with it, so each
 * of these reads already on the page is read again at once (outside test 2026-12-12: a company showed "Network 3 there"
 * beside "No warm contact yet", and Warm Paths' list stayed as it was, until a reload). TradingPost fires it by its name.
 */
export const COMPANY_OPENED = "merlin:company-opened";
if (typeof window !== "undefined")
  window.addEventListener(COMPANY_OPENED, () => {
    if (ksnap.known || kloading) void loadKnown(true);
    if (snap.answer || loading) void loadPaths(true);
    changed.forEach((f) => f());
  });

export const tableOwed = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("merlin:paths-changed"));
};

/**
 * Who the member knows changed, from any source: a file added or removed, Google read or disconnected, their own app's
 * save, a person set aside. The one call for it: every page on screen that says who they know or their way in reads
 * again at once (Home's day, Warm Paths, the records, the plans, the table). `has`: what the save's own answer brought.
 */
export function networkChanged(has: { known?: boolean; paths?: boolean } = {}) {
  if (!has.known) void loadKnown(true);
  if (!has.paths && (snap.answer || loading)) void loadPaths(true);
  changed.forEach((f) => f());
  tableOwed();
}

export async function pathsAct(op: "import" | "delete" | "importCsv" | "deleteCsv", csv?: string): Promise<{ message?: string; error?: string; view?: PathsAnswer }> {
  try {
    const r = await fetch("/api/paths", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(op === "import" || op === "importCsv" ? { op, csv } : { op }) });
    const j = (await r.json().catch(() => ({}))) as { view?: PathsAnswer; message?: string; error?: string };
    if (j.view) set(j.view);
    if (r.ok) networkChanged({ paths: !!j.view });
    return r.ok ? { message: j.message, view: j.view } : { error: errorText(r.status, j.error, "That didn't go through. Try again.") };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}

/** The member's ways in, or null while loading, signed out, or with the feature off. `ready`: the answer (or its failure) is in. */
export function usePaths(): { view: PathsView | null; failed: boolean; version: number; ready: boolean } {
  const [s, setS] = useState<Snap>(snap);
  useEffect(() => {
    subs.add(setS);
    setS(snap);
    if (!snap.answer && !loading) void loadPaths();
    return () => {
      subs.delete(setS);
    };
  }, []);
  const a = s.answer;
  return { view: a && a.on ? a : null, failed: s.failed, version: s.version, ready: !!a || s.failed };
}

/** How many ways in the member has at a company (its public id): { n, first }, or null. */
export function usePathCount(id: string | null | undefined): { n: number; first: number } | null {
  const { view } = usePaths();
  return (id && view?.counts[id]) || null;
}

/** One company's ways in, fetched when the member has any there. */
export function useCompanyPaths(id: string | null | undefined): CompanyPathsView | null {
  const { view, version } = usePaths();
  const has = !!(id && view?.counts[id]?.n);
  const [got, setGot] = useState<CompanyPathsView | null>(() => (id ? companyCache.get(id) ?? null : null));
  useEffect(() => {
    if (!id || !has) {
      setGot(null);
      return;
    }
    const hit = companyCache.get(id);
    if (hit) {
      setGot(hit);
      return;
    }
    let live = true;
    fetch(`/api/paths?company=${encodeURIComponent(id)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { company?: CompanyPathsView } | null) => {
        if (!live || !j?.company || !("paths" in j.company)) return;
        companyCache.set(id, j.company);
        setGot(j.company);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [id, has, version]);
  return has ? got : null;
}

/** Everyone with a specific ask (lib/paths/intro.ts), by each of their keys. */
const planMemo = new WeakMap<PathsView, Map<string, IntroPlanView>>();
export function plansOf(view: PathsView | null): Map<string, IntroPlanView> {
  if (!view) return new Map();
  let m = planMemo.get(view);
  if (!m) {
    m = new Map();
    for (const p of view.people ?? []) for (const k of p.keys) if (!m.has(k)) m.set(k, p);
    planMemo.set(view, m);
  }
  return m;
}
/** The specific ask for someone the member knows, by any of their keys ("g:<email>" for a Google contact, "l:<slug>", "m:<id>"), or null. */
export function usePlan(...keys: (string | null | undefined)[]): IntroPlanView | null {
  const { view } = usePaths();
  const m = plansOf(view);
  for (const k of keys) if (k && m.has(k)) return m.get(k)!;
  return null;
}

/* ---------- who the member knows (GET /api/paths?known=1): People I know and the person bubble ---------- */

type KnownSnap = { known: KnownView | null; off: boolean; failed: boolean; version: number };
let ksnap: KnownSnap = { known: null, off: false, failed: false, version: 0 };
let kloading: Promise<void> | null = null;
const ksubs = new Set<(s: KnownSnap) => void>();
function kset(x: Partial<KnownSnap>) {
  ksnap = { ...ksnap, ...x, version: ksnap.version + 1 };
  ksubs.forEach((f) => f(ksnap));
}

/** Each read numbered: only the newest one's answer lands (the people at a company just opened never vanish again until a reload). */
let kSeq = 0;
export function loadKnown(force = false): Promise<void> {
  if (kloading && !force) return kloading;
  const seq = ++kSeq;
  const run: Promise<void> = fetch("/api/paths?known=1", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((j: { known: KnownView | { on: false } }) => {
      if (seq === kSeq) kset("people" in j.known ? { known: j.known, off: false, failed: false } : { known: null, off: true, failed: false });
    })
    .catch(() => {
      if (seq === kSeq) kset({ failed: true });
    })
    .finally(() => {
      if (kloading === run) kloading = null;
    });
  kloading = run;
  return run;
}

/** Everyone the member knows at companies on Merlin, merged across their own sources; null while loading or with ways in off (`off`). */
export function useKnown(on = true): KnownSnap {
  const [s, setS] = useState<KnownSnap>(ksnap);
  useEffect(() => {
    ksubs.add(setS);
    // What arrived between the first render and this subscription.
    setS(ksnap);
    if (on && !ksnap.known && !kloading && !ksnap.off) void loadKnown();
    return () => {
      ksubs.delete(setS);
    };
  }, [on]);
  return s;
}

/** The addresses the member brought themselves, by the person's record on Merlin (KnownPersonView.record), kept for the answer in hand. */
let ownOf: { from: KnownView | null; by: Map<string, string> } = { from: null, by: new Map() };
/**
 * The member's own address for this person, from their own files or Google, or null. It is theirs and free: no surface offers
 * it for credits, no run buys it, and the server never charges for it (lib/ownContacts.ts).
 */
export function ownEmailNow(record: string | null | undefined): string | null {
  if (!record || !ksnap.known) return null;
  if (ownOf.from !== ksnap.known) {
    const by = new Map<string, string>();
    for (const p of ksnap.known.people) if (p.record && p.email && !by.has(p.record)) by.set(p.record, p.email);
    ownOf = { from: ksnap.known, by };
  }
  return ownOf.by.get(record) ?? null;
}
/** ownEmailNow, drawn again when who they know is read. */
export function useOwnEmail(record: string | null): string | null {
  useKnown(!!record);
  return ownEmailNow(record);
}

/** "Not a relationship" on someone the member knows (on), or its Undo. The answer replaces who they know; ways in are read again. */
export async function awayAct(key: string, on: boolean): Promise<{ message?: string; error?: string }> {
  try {
    const r = await fetch("/api/paths", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "away", key, on }) });
    const j = (await r.json().catch(() => ({}))) as { known?: KnownView | { on: false }; message?: string; error?: string };
    if (j.known && "people" in j.known) kset({ known: j.known });
    if (r.ok) networkChanged({ known: true });
    return r.ok ? { message: j.message } : { error: errorText(r.status, j.error, "That didn't go through. Try again.") };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}

/**
 * The member's answer to "Is this your contact?" (lib/paths/same.ts): the option's token for yes, null for no, or `undo`.
 * Who they know comes back with it; their ways in and every company record on screen are read again, since both follow it.
 */
export async function sameAct(seat: string, pick: string | null, undo = false): Promise<{ message?: string; error?: string }> {
  try {
    const r = await fetch("/api/paths", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "same", seat, pick, ...(undo ? { on: false } : {}) }) });
    const j = (await r.json().catch(() => ({}))) as { known?: KnownView | { on: false }; message?: string; error?: string };
    if (j.known && "people" in j.known) kset({ known: j.known });
    if (r.ok) networkChanged({ known: true });
    return r.ok ? { message: j.message } : { error: errorText(r.status, j.error, "That didn't go through. Try again.") };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}
