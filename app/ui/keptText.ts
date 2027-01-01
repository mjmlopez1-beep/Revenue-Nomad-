/**
 * Everything a member typed and has not saved that this browser keeps, and the one limit on it. The privacy policy says it
 * (lib/policy/uses.ts FORM_115): up to 30 days, from the first word, however long the member goes on typing.
 *
 *   keepTyped / readTyped / dropTyped   words kept whole under one key. The day they were first kept is beside them (DAYS).
 *   keepDated                           a list whose entries carry their own day (message drafts, notes on their way).
 *   sweepTyped                          what is past its time goes: as Merlin opens (ui/whoseTab.ts) and once an hour while it stays
 *                                       open, whether or not the screen that kept it is opened again.
 *   forgetTyped                         Sign out: the ones marked `out` go at once, and this page keeps no more.
 *   tabIsFor / mine                     whose words a tab holds. A phone puts a tab away: it hears no Sign out and no new member, and its
 *                                       own storage waits for it. So the tab's storage carries its member's mark, and a tab that opens
 *                                       with another mark lets go of everything in it (ui/whoseTab.ts). An entry can carry the mark too.
 *
 * Words with no day beside them, kept before this file, count from the first time it sees them.
 * A new place that keeps what a member types is a line in TYPED. scripts/test-kept-text.mts fails for one that is not.
 */
export const KEEP_DAYS = 30;
const HOUR = 3_600_000;
/** Gone a little before, since an open page looks once an hour. */
export const GONE_MS = KEEP_DAYS * 24 * HOUR - 2 * HOUR;
/** The day each key was first kept, in the same storage as the words. */
export const DAYS = "tp_typed";

type Kind = {
  /** The key, or how it starts when it ends in ":". */
  key: string;
  what: string;
  /** Each entry has its own day. */
  dated?: true;
  /** Gone at Sign out. The others name their member in the key, and wait for them. */
  out?: true;
};
export const TYPED: readonly Kind[] = [
  { key: "tp_auto", what: "set-up answers", out: true },
  { key: "rn-proposal-unsaved:", what: "proposal edits that never reached Merlin", out: true },
  { key: "rn_p3_newcase", what: "the title of a case study just saved, on its way back to the proposal", out: true },
  { key: "rn_ev_handoff", what: "a proposal's words on their way to the case study form", out: true },
  { key: "rn_clay_pending", what: "the page to come back to from Clay, whose address can hold search words", out: true },
  { key: "tp_place", what: "where the member was on each page, search words among it", out: true },
  { key: "tp_forms", what: "what was typed in a form, for half a day (ui/keepForm.ts has its own, shorter limit)", out: true },
  { key: "tp_once", what: "ids of taps, for a day, and no words (ui/onceId.ts)", out: true },
  { key: "rn-msg-drafts:", what: "message drafts", dated: true },
  { key: "rn-msg-outbox:", what: "messages not sent yet", dated: true },
];
const kindOf = (key: string) => TYPED.find((t) => (t.key.endsWith(":") ? key.startsWith(t.key) : key === t.key));

export type Where = "local" | "session";
const storage = (w: Where): Storage | null => {
  try {
    return w === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
};
const daysOf = (s: Storage): Record<string, number> => {
  try {
    const j = JSON.parse(s.getItem(DAYS) ?? "{}");
    return j && typeof j === "object" && !Array.isArray(j) ? j : {};
  } catch {
    return {};
  }
};
const putDays = (s: Storage, d: Record<string, number>) => (Object.keys(d).length ? s.setItem(DAYS, JSON.stringify(d)) : s.removeItem(DAYS));
/** A day to count from. One that is no day, or still to come (this device's clock ran ahead and was put right), is not: those words stay, and count from now. */
const isDay = (at: unknown, now: number): at is number => typeof at === "number" && Number.isFinite(at) && at <= now + HOUR;
const past = (at: unknown, now: number) => isDay(at, now) && now - at >= GONE_MS;

/** Who is signed in in this browser now, as every open tab hears it ("" for nobody, "-" after Sign out). */
export const NOW = "tp_tab";
/** How many times someone signed out in this browser. */
const OUTS = "tp_outs";
export const OURS: readonly string[] = [NOW, OUTS];
/** In a tab's own storage: whose tab it is. */
const TAB = "tp_tab_of";
/** This page's member, with the count of Sign outs when it opened: signed out and in again, they are someone new to a tab that was away. */
let me: { id: string; mark: string } | null = null;
const said = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};
/**
 * This page is this member's, before it reads or draws anything. What the tab holds of anybody else's goes, and so do words with no name on
 * them. Null: the tab was theirs, or new. Else whose it was, by id: "" for their own from before a Sign out.
 */
export function tabIsFor(id: string): string | null {
  me = { id, mark: `${id}/${said(OUTS) ?? "0"}` };
  const s = storage("session");
  if (!s) return null;
  try {
    const was = s.getItem(TAB);
    if (was === me.mark) return null;
    if (was === null) {
      // Where they were (ui/place.ts) has a name on every line, and shows for nobody else.
      for (const key of Object.keys(s)) if (kindOf(key) && key !== "tp_place") dropTyped("session", key);
    } else s.clear();
    s.setItem(TAB, me.mark);
    if (was === null || s.getItem(TAB) !== me.mark) return null;
    const last = was.slice(0, was.lastIndexOf("/"));
    return last === id ? "" : last;
  } catch {
    return null;
  }
}
/** The mark an entry is kept with, and whether the one it has is this page's member's. No mark is nobody's. */
export const markOf = (): string => me?.mark ?? "";
export const mine = (mark: unknown): boolean => !!me && mark === me.mark;
/** Sign out: a tab that is away finds out by the count when it opens again. */
export function countOut(): void {
  try {
    window.localStorage.setItem(OUTS, String((Number(said(OUTS)) || 0) + 1));
  } catch {}
}

/** Signed out in this page: a screen on its way out keeps nothing more. Nor does a page whose member is not the one signed in here now. */
let closed = false;
export const keepsNoMore = (): boolean => closed || (!!me && ![null, "", me.id].includes(said(NOW)));

export function keepTyped(w: Where, key: string, value: string, now = Date.now()): void {
  const s = storage(w);
  const kind = kindOf(key);
  if (!s || keepsNoMore() || !kind || kind.dated) return;
  try {
    const d = daysOf(s);
    if (s.getItem(key) === null || !isDay(d[key], now) || past(d[key], now)) d[key] = now;
    // The day first: words are never there without one.
    putDays(s, d);
    s.setItem(key, value);
  } catch {}
}
/** What a page holds in memory of words kept here: it lets go of them when their time is up, so it never keeps them again as new. */
const atEnd = new Map<string, () => void>();
export const onEnd = (key: string, f: () => void): void => void atEnd.set(key, f);
/** The words kept under this key are past their time, though nothing has looked yet. */
export const ended = (w: Where, key: string, now = Date.now()): boolean => {
  const s = storage(w);
  return !!s && past(daysOf(s)[key], now);
};
export function dropTyped(w: Where, key: string): void {
  const s = storage(w);
  if (!s) return;
  try {
    s.removeItem(key);
    const d = daysOf(s);
    if (key in d) (delete d[key], putDays(s, d));
  } catch {}
}
export function readTyped(w: Where, key: string, now = Date.now()): string | null {
  const s = storage(w);
  if (!s) return null;
  try {
    if (past(daysOf(s)[key], now)) return dropTyped(w, key), null;
    return s.getItem(key);
  } catch {
    return null;
  }
}

/** An entry's first day: `from`, else the day it carries. */
const dayOf = (e: unknown): unknown => {
  const x = (e && typeof e === "object" ? e : {}) as { from?: number; at?: number | string };
  const at = x.from ?? x.at;
  return typeof at === "string" ? Date.parse(at) : at;
};
export const oldEntry = (e: unknown, now = Date.now()): boolean => past(dayOf(e), now);
/** The entry with a day to count from: its own, or now when it has none that counts. */
export const withDay = <T>(e: T, now = Date.now()): T => (e && typeof e === "object" && !isDay(dayOf(e), now) ? { ...e, from: now } : e);
const young = (j: unknown, now: number): unknown[] | Record<string, unknown> =>
  Array.isArray(j)
    ? j.filter((e) => !oldEntry(e, now)).map((e) => withDay(e, now))
    : Object.fromEntries(Object.entries(j && typeof j === "object" ? j : {}).flatMap(([k, e]) => (oldEntry(e, now) ? [] : [[k, withDay(e, now)]])));
const none = (j: object) => !Object.keys(j).length;

export function keepDated(key: string, entries: unknown[] | Record<string, unknown>, now = Date.now()): void {
  const s = storage("local");
  if (!s || closed || !kindOf(key)?.dated) return;
  try {
    const keep = young(entries, now);
    if (none(keep)) s.removeItem(key);
    else s.setItem(key, JSON.stringify(keep));
  } catch {}
}

export function sweepTyped(now = Date.now()): void {
  for (const w of ["local", "session"] as const) {
    const s = storage(w);
    if (!s) continue;
    try {
      const d = daysOf(s);
      const next: Record<string, number> = {};
      for (const key of Object.keys(s)) {
        const kind = kindOf(key);
        if (!kind) continue;
        if (kind.dated) {
          let j: unknown = null;
          try {
            j = JSON.parse(s.getItem(key) ?? "null");
          } catch {}
          const keep = young(j, now);
          if (none(keep)) s.removeItem(key);
          else if (JSON.stringify(keep) !== JSON.stringify(j)) s.setItem(key, JSON.stringify(keep));
        } else if (past(d[key], now)) (s.removeItem(key), atEnd.get(key)?.());
        else next[key] = isDay(d[key], now) ? d[key] : now;
      }
      if (JSON.stringify(next) !== JSON.stringify(d)) putDays(s, next);
    } catch {}
  }
}

export function forgetTyped(): void {
  closed = true;
  for (const w of ["local", "session"] as const) {
    const s = storage(w);
    if (!s) continue;
    try {
      for (const key of Object.keys(s)) if (kindOf(key)?.out) dropTyped(w, key);
      if (w === "session") s.removeItem(TAB);
    } catch {}
  }
}

if (typeof window !== "undefined") {
  sweepTyped();
  const t = setInterval(() => sweepTyped(), HOUR) as unknown as { unref?: () => void };
  // The checks run this file outside a browser: it must not hold them open.
  t.unref?.();
}
