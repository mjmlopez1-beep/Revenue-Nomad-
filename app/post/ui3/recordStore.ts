"use client";

/**
 * The company record in the page (lib/company/record.ts): its status, why now, the one way in and the one next step, as the
 * server works them out for the member (GET /api/table?record=<ids>, lib/company/records.ts). Every page that names a
 * company's person or its next step reads it here, so they all say the same (owner's experience audit, Dec 22, 2026).
 *
 * Asked for in batches: the companies a page draws at once are one read. A change to the member's pipeline (a note sent, an
 * intro asked, a reply seen) reads the ones on screen again.
 */
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { CompanyRecord } from "@/lib/company/record";
import { usePipeline } from "../pipelineStore";
import { onPathsChanged } from "../network/usePaths";

/** The most companies one read asks for (the server's own cap). */
export const RECORDS_MAX = 50;
const recs = new Map<string, CompanyRecord>();
let version = 0;
const subs = new Set<() => void>();
const tell = () => (version++, subs.forEach((f) => f()));
const sub = (f: () => void) => (subs.add(f), () => void subs.delete(f));
const want = new Set<string>();
const asked = new Set<string>();
/** The newest read of each company: an older one that answers late never replaces it. */
const newest = new Map<string, number>();
let reads = 0;
/** The companies whose last read did not come back, and that have no record to show. */
const failed = new Set<string>();
/** A read that failed (a busy server, a dropped connection) is asked for again after these waits. */
const RETRY_MS = [2000, 6000, 15_000];
let tries = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
/** Who waits for a company's next answer (readAnew). */
const waits = new Map<string, (() => void)[]>();
const answered = (ids: readonly string[]) => {
  for (const id of ids) {
    const fs = waits.get(id);
    waits.delete(id);
    fs?.forEach((f) => f());
  }
};

async function flush() {
  timer = null;
  const ids = [...want].slice(0, RECORDS_MAX);
  for (const id of ids) want.delete(id), asked.add(id);
  if (want.size) timer = setTimeout(() => void flush(), 0);
  if (!ids.length) return;
  const n = ++reads;
  for (const id of ids) newest.set(id, n);
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const r = await fetch(`/api/table?record=${encodeURIComponent(ids.join(","))}${tz ? `&tz=${encodeURIComponent(tz)}` : ""}`, { cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    const j = (await r.json()) as { records: CompanyRecord[] };
    tries = 0;
    for (const x of j.records) if (newest.get(x.id) === n) recs.set(x.id, x);
    // Asked for and not answered: the page that needs one says so (company/Top.tsx).
    for (const id of ids) void (recs.has(id) ? failed.delete(id) : failed.add(id));
    tell();
    answered(ids);
  } catch {
    // Asked again a little later, a few times; until then each page keeps its own words, and the company page offers Try again.
    // After that, the next page that draws it asks.
    for (const id of ids) {
      asked.delete(id);
      if (!recs.has(id)) failed.add(id);
    }
    tell();
    answered(ids);
    if (tries < RETRY_MS.length) setTimeout(() => ask(ids), RETRY_MS[tries++]);
  }
}
function ask(ids: readonly string[], again = false) {
  for (const id of ids) if (again || !asked.has(id)) want.add(id);
  if (want.size && !timer) timer = setTimeout(() => void flush(), 30);
}

// Who the member knows changed (a file, or "Yes, that's them"): every record on hand names its way in from it.
onPathsChanged(() => ask([...recs.keys()].slice(-RECORDS_MAX), true));

/** Read this company again now: the member changed something on it, or tapped Try again. */
export function askAgain(id: string): void {
  failed.delete(id);
  tell();
  ask([id], true);
}
/** Forget this company's record and read it again: it was just opened, so the one on hand still has it locked. Done when the answer is in, or the read failed. */
export function readAnew(id: string): Promise<void> {
  recs.delete(id);
  askAgain(id);
  return new Promise((done) => waits.set(id, [...(waits.get(id) ?? []), done]));
}
/** The last read of this company did not come back, and there is no record to show. */
export const useRecordFailed = (id: string): boolean => useSyncExternalStore(sub, () => failed.has(id), () => false);

/** The records of these companies as they arrive (a company with none yet is simply not in the map). */
export function useRecords(ids: readonly string[]): ReadonlyMap<string, CompanyRecord> {
  const v = useSyncExternalStore(sub, () => version, () => 0);
  const { view: pipe } = usePipeline(false);
  const key = ids.join(",");
  const was = useRef(pipe);
  useEffect(() => {
    const changed = was.current !== pipe && was.current !== null;
    was.current = pipe;
    if (key) ask(key.split(","), changed);
  }, [key, pipe]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => new Map(recs), [v]);
}
/** One company's record, or null until it is here (or while there is none). */
export function useRecord(id: string | null | undefined): CompanyRecord | null {
  const ids = useMemo(() => (id ? [id] : []), [id]);
  const m = useRecords(ids);
  return id ? m.get(id) ?? null : null;
}
