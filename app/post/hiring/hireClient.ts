"use client";

/**
 * Hiring now's reads (GET /api/hiring, lib/hiringNow.ts) and what the page keeps of them in this tab, so Back draws the
 * page as it was at once: the rows shown, the ask (search, functions, sort, quick filters) and the scroll, per member.
 * The server is asked again behind it, and the rows follow its answer.
 *
 * A read that fails (busy, offline, a deploy) is asked again after 2 and 5 seconds before the page shows its Try again.
 */
import type { HireAnswer, HireAsk, HireRow } from "./hireList";
import { HIRE_PAGE, askKey, askQuery } from "./hireList";
import type { HireCompany } from "@/lib/hiringNow";

export type { HireCompany };

const RETRY_WAITS_MS = [2000, 5000];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url, { cache: "no-store", headers: { accept: "application/json" } });
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}
async function patient<T>(url: string, still: () => boolean): Promise<T | null> {
  let got = await getJson<T>(url);
  for (const ms of RETRY_WAITS_MS) {
    if (got || !still()) break;
    await wait(ms);
    if (!still()) break;
    got = await getJson<T>(url);
  }
  return got;
}

export const hireUrl = (a: HireAsk, from = 0, n = HIRE_PAGE) => {
  const q = askQuery(a);
  if (from) q.set("from", String(from));
  if (n !== HIRE_PAGE) q.set("n", String(n));
  const s = q.toString();
  return `/api/hiring${s ? `?${s}` : ""}`;
};
export const fetchHiring = (a: HireAsk, from: number, n: number, still: () => boolean = () => true) => patient<HireAnswer>(hireUrl(a, from, n), still);
export const fetchCompany = (pub: string, still: () => boolean = () => true) => patient<HireCompany>(`/api/hiring?company=${encodeURIComponent(pub)}`, still);

/* ---------- kept in this tab, for Back ---------- */

/** What the page had: the answer's counts, every row shown so far, and the scroll. */
export interface HireKept {
  ask: HireAsk;
  ans: HireAnswer;
  rows: HireRow[];
  scroll: number;
  at: number;
}
const KEEP = 16;
const KEEP_MS = 30 * 60_000;
const kept = new Map<string, HireKept>();
/** The ask each member last had open. */
const lastAsk = new Map<string, HireAsk>();

export const keptKey = (member: string, a: HireAsk) => `${member}\u0000${askKey(a)}`;
export function keptFor(member: string, a: HireAsk): HireKept | null {
  const k = kept.get(keptKey(member, a));
  return k && Date.now() - k.at < KEEP_MS ? k : null;
}
export function keep(member: string, k: Omit<HireKept, "at">) {
  const key = keptKey(member, k.ask);
  kept.delete(key);
  kept.set(key, { ...k, at: Date.now() });
  lastAsk.set(member, k.ask);
  while (kept.size > KEEP) kept.delete(kept.keys().next().value!);
}
export const lastAskOf = (member: string) => lastAsk.get(member) ?? null;
export const setLastAsk = (member: string, a: HireAsk) => void lastAsk.set(member, a);
/** For the checks: forget everything kept. */
export const forgetKept = () => (kept.clear(), lastAsk.clear());

/** The drawer's details, kept a while per member and company (opening the same company again draws at once). */
const companies = new Map<string, { at: number; d: HireCompany }>();
export const keptCompany = (member: string, pub: string) => {
  const hit = companies.get(`${member}\u0000${pub}`);
  return hit && Date.now() - hit.at < 5 * 60_000 ? hit.d : null;
};
export const keepCompany = (member: string, d: HireCompany) => {
  companies.set(`${member}\u0000${d.id}`, { at: Date.now(), d });
  while (companies.size > 40) companies.delete(companies.keys().next().value!);
};
