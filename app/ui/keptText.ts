/**
 * Everything a member typed and has not saved that this browser keeps, and the one limit on it. The privacy policy says it
 * (lib/policy/uses.ts FORM_115): up to 30 days, from the first word, however long the member goes on typing.
 *
 *   keepTyped / readTyped / dropTyped   words kept whole under one key. The day they were first kept is beside them (DAYS).
 *   keepDated                           a list whose entries carry their own day (message drafts, notes on their way).
 *   sweepTyped                          what is past its time goes: as Merlin opens (ui/whoseTab.ts) and once an hour while it stays
 *                                       open, whether or not the screen that kept it is opened again.
 *   forgetTyped                         Sign out: the ones marked `out` go at once, and this page keeps no more.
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
  { key: "rn_ev_handoff", what: "a proposal's words on their way to the case study form", out: true },
  { key: "rn_clay_pending", what: "the page to come back to from Clay, whose address can hold search words", out: true },
  { key: "tp_place", what: "where the member was on each page, search words among it", out: true },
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
/** Past its time. A day that is no day, or still to come, is not one to count from. */
const past = (at: unknown, now: number) => typeof at !== "number" || !Number.isFinite(at) || at > now + HOUR || now - at >= GONE_MS;

/** Signed out in this page: a screen on its way out keeps nothing more. */
let closed = false;

export function keepTyped(w: Where, key: string, value: string, now = Date.now()): void {
  const s = storage(w);
  const kind = kindOf(key);
  if (!s || closed || !kind || kind.dated) return;
  try {
    const d = daysOf(s);
    if (s.getItem(key) === null || typeof d[key] !== "number" || past(d[key], now)) d[key] = now;
    // The day first: words are never there without one.
    putDays(s, d);
    s.setItem(key, value);
  } catch {}
}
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
    const at = daysOf(s)[key];
    if (typeof at === "number" && at <= now + HOUR && past(at, now)) return dropTyped(w, key), null;
    return s.getItem(key);
  } catch {
    return null;
  }
}

type Entry = { from?: number; at?: number | string } | null;
/** An entry's first day: `from`, else the day it carries. */
export const oldEntry = (e: unknown, now = Date.now()): boolean => {
  const x = e as Entry;
  const at = x && typeof x === "object" ? x.from ?? x.at : undefined;
  return past(typeof at === "string" ? Date.parse(at) : at, now);
};
const young = (j: unknown, now: number): unknown[] | Record<string, unknown> => (Array.isArray(j) ? j.filter((e) => !oldEntry(e, now)) : Object.fromEntries(Object.entries(j && typeof j === "object" ? j : {}).filter(([, e]) => !oldEntry(e, now))));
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
          else if (Object.keys(keep).length !== Object.keys(j as object).length) s.setItem(key, JSON.stringify(keep));
        } else if (typeof d[key] === "number" && past(d[key], now) && d[key] <= now + HOUR) s.removeItem(key);
        // No day yet, or one still to come (a clock put right since): from now.
        else next[key] = typeof d[key] === "number" && !past(d[key], now) ? d[key] : now;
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
    } catch {}
  }
}

if (typeof window !== "undefined") {
  sweepTyped();
  const t = setInterval(() => sweepTyped(), HOUR) as unknown as { unref?: () => void };
  // The checks run this file outside a browser: it must not hold them open.
  t.unref?.();
}
