/**
 * What the live page of a member's own website holds (RN_LOOK_SITE, lib/visitors/env.ts): each visit as it happens, in this process's
 * memory only, and the number of visits by day and kind of page that waits to be written (store.ts flushVisitors).
 *
 * The time of a visit is nowhere else: not in Postgres, a log or a file. It goes when the day ends (forgetLive, on the scheduler's tick and
 * before anything is read) and when the server restarts. A browser that asks not to be tracked never gets here (app/api/visitors/route.ts).
 */
import { dayOf } from "./core";

export const LIVE_PAGES = ["home", "pricing", "about", "other"] as const;
export type LivePage = (typeof LIVE_PAGES)[number];
const livePage = (p: string): LivePage => LIVE_PAGES.find((x) => x === p) ?? "other";
/** Visits one website's page lists. */
export const LIVE_ROWS = 30;
/** The same network on the same kind of page within this long is one visit. */
export const SAME_VISIT_MS = 30 * 60_000;
/** Networks and websites remembered in a day, at most. */
const HELD = 20_000;
/** How long a test's one-time mark works. */
export const MARK_MS = 10 * 60_000;
export const MARK_RE = /^[A-Za-z0-9_-]{22,43}$/;

interface Seen {
  hash: string;
  at: number;
  page: LivePage;
  you: boolean;
  company: string | null;
}
interface SiteLive {
  member: string;
  rows: Seen[];
  /** By network and kind of page: when last, and how many were counted today. */
  by: Map<string, { at: number; n: number }>;
}
export interface Look {
  /** "on": Merlin's code is on the page. "off": it isn't. "cant": the page can't be read from here. */
  r: "on" | "off" | "cant";
}
interface Live {
  day: string;
  sites: Map<string, SiteLive>;
  marks: Map<string, { key: string; till: number }>;
  /** What a look at the website's public page found, when the member last tested. */
  looks: Map<string, Look["r"]>;
  /** Visits that wait to be written, by day, website and kind of page. */
  wait: Map<string, { day: string; key: string; page: LivePage; n: number }>;
}
const g = globalThis as { __merlinLive?: Live };
const mem: Live = (g.__merlinLive ??= { day: "", sites: new Map(), marks: new Map(), looks: new Map(), wait: new Map() });

/** The day ended: every time and network goes. What waits to be written holds neither, and stays. */
export function forgetLive(nowMs = Date.now()): void {
  const day = dayOf(nowMs);
  if (mem.day !== day) {
    mem.day = day;
    mem.sites.clear();
    mem.looks.clear();
  }
  for (const [m, x] of mem.marks) if (x.till <= nowMs) mem.marks.delete(m);
}
const add = (day: string, key: string, page: LivePage, n: number) => {
  const k = `${day} ${key} ${page}`;
  const had = mem.wait.get(k) ?? mem.wait.set(k, { day, key, page, n: 0 }).get(k)!;
  had.n += n;
  if (!had.n) mem.wait.delete(k);
};
/** A visit to a member's website. `you`: from a network the member uses Merlin from today, so it is shown and never counted. True: it was counted. */
export function noteLive(site: { key: string; member: string }, hash: string, page: string, you: boolean, nowMs = Date.now()): boolean {
  forgetLive(nowMs);
  if (!mem.sites.has(site.key) && mem.sites.size >= HELD) mem.sites.delete(mem.sites.keys().next().value!);
  const x = mem.sites.get(site.key) ?? mem.sites.set(site.key, { member: site.member, rows: [], by: new Map() }).get(site.key)!;
  const p = livePage(page);
  const k = `${p} ${hash}`;
  const last = x.by.get(k);
  const same = !!last && nowMs - last.at < SAME_VISIT_MS;
  if (x.by.size >= HELD) x.by.clear();
  const counted = !you && !same;
  x.by.set(k, { at: nowMs, n: (last?.n ?? 0) + (counted ? 1 : 0) });
  // One seen again moves up: the list never fills with one person's clicks.
  const old = same ? x.rows.find((r) => r.hash === hash && r.page === p) : undefined;
  x.rows = [{ hash, at: nowMs, page: p, you, company: x.rows.find((r) => r.hash === hash)?.company ?? null }, ...x.rows.filter((r) => r !== old)].slice(0, LIVE_ROWS);
  if (counted) add(dayOf(nowMs), site.key, p, 1);
  return counted;
}
/** The company this network turned out to be, once Merlin could tell. */
export function nameLive(key: string, hash: string, company: string): void {
  for (const r of mem.sites.get(key)?.rows ?? []) if (r.hash === hash) r.company = company;
}
/** The member opened Merlin from this network: today's visits from it were their own, so they are taken back out of the numbers. */
export function ownLive(member: string, hash: string, nowMs = Date.now()): boolean {
  forgetLive(nowMs);
  let changed = false;
  for (const [key, x] of mem.sites) {
    if (x.member !== member) continue;
    for (const r of x.rows) if (r.hash === hash) r.you = true;
    for (const p of LIVE_PAGES) {
      const had = x.by.get(`${p} ${hash}`);
      if (!had?.n) continue;
      add(dayOf(nowMs), key, p, -had.n);
      had.n = 0;
      changed = true;
    }
  }
  return changed;
}
export interface LiveHit {
  who: "you" | "company" | "someone";
  /** The company's website: only for the server, which looks up whether the member may see its name (liveView.ts). */
  company: string | null;
  page: LivePage;
  /** Seconds ago. */
  ago: number;
}
export function liveRows(key: string, nowMs = Date.now()): LiveHit[] {
  forgetLive(nowMs);
  return (mem.sites.get(key)?.rows ?? []).map((r) => ({ who: r.you ? "you" : r.company ? "company" : "someone", company: r.you ? null : r.company, page: r.page, ago: Math.max(0, Math.round((nowMs - r.at) / 1000)) }));
}

/* ---------- the test ---------- */
/** The member pressed Test connection: the tab that opens their website carries this mark after the #, which no server is sent. */
export function markFor(key: string, mark: string, nowMs = Date.now()): boolean {
  if (!MARK_RE.test(mark)) return false;
  forgetLive(nowMs);
  // One test at a time for each website.
  for (const [m, x] of mem.marks) if (x.key === key) mem.marks.delete(m);
  if (mem.marks.size >= HELD) mem.marks.clear();
  mem.marks.set(mark, { key, till: nowMs + MARK_MS });
  mem.looks.delete(key);
  return true;
}
/** Once, for its own website, while it lasts. */
export function takeMark(mark: string, key: string, nowMs = Date.now()): boolean {
  forgetLive(nowMs);
  if (mem.marks.get(mark)?.key !== key) return false;
  return mem.marks.delete(mark);
}
export const noteLook = (key: string, r: Look["r"], nowMs = Date.now()): void => (forgetLive(nowMs), void mem.looks.set(key, r));
export const lookOf = (key: string, nowMs = Date.now()): Look["r"] | null => (forgetLive(nowMs), mem.looks.get(key) ?? null);

/* ---------- what waits, and what goes ---------- */
export function takeLive(): { day: string; key: string; page: LivePage; n: number }[] {
  const out = [...mem.wait.values()];
  mem.wait.clear();
  return out;
}
export const liveWaiting = (key: string) => [...mem.wait.values()].filter((x) => x.key === key);
/** A website taken off, or an account closed: everything held for it goes now. */
export function dropLive(member: string | null, keys: readonly string[] = []): void {
  const out = new Set(keys);
  for (const [key, x] of mem.sites) if (x.member === member) out.add(key);
  for (const key of out) (mem.sites.delete(key), mem.looks.delete(key));
  for (const [m, x] of mem.marks) if (out.has(x.key)) mem.marks.delete(m);
  for (const [k, x] of mem.wait) if (out.has(x.key)) mem.wait.delete(k);
}
/** For a suite. */
export const liveHeld = () => ({ sites: mem.sites.size, marks: mem.marks.size, wait: mem.wait.size });
