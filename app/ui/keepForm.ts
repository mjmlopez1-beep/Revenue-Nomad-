/**
 * A long form keeps what was typed through a reload: an update of Merlin, a phone that dropped the tab, a refresh by accident. The same form,
 * opened again in this tab, has the words back.
 *
 *   const [text, setText] = useKept("deal", "text", "")     useState, its typed words kept
 *   useFormEnd("deal")                                      closing the form lets go of it. A reload closes nothing.
 *   dropForm("deal")                                        saved: let go
 *
 * Only what was typed. Words that were pasted, dropped in, or read from a call or a file are never kept, and nor is what Merlin filled in from
 * them (notTyped): after a reload those boxes are as the form opened. A box made for pasting has plain useState.
 *
 * Only for a member the policy that says so is for (keepsTyped, lib/policy/keeps.ts). For anyone else it is plain useState.
 *
 * In this tab only (sessionStorage), at most KEEP_MS from the first word, however long the member goes on typing, never sent anywhere. Gone at Sign out and when another member signs in (whoseTab.ts, keptText.ts).
 * Each form carries its member's mark: one that is somebody else's, or nobody's, is let go and never read.
 */
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { keepsNoMore, markOf, mine } from "./keptText";

export const FORMS_KEY = "tp_forms";
const KEEP_MS = 12 * 3_600_000;
/** Gone a little before, since a page looks once a minute. */
const GONE_MS = KEEP_MS - 5 * 60_000;
const MOST = 40_000;
type Forms = Record<string, { w: string; at: number; v: Record<string, unknown> }>;

/** This member's typed words may be kept (Me.keepsTyped). Until the view says so, nothing is kept or read. */
let on = false;
export function keepsTyped(yes: boolean): void {
  on = yes;
  write(all());
  // A page left open lets go of them too.
  if (yes) clock ??= setInterval(() => write(all()), 60_000);
}
let clock: ReturnType<typeof setInterval> | null = null;

const all = (): Forms => {
  if (!on) return {};
  try {
    const j = JSON.parse(window.sessionStorage.getItem(FORMS_KEY) ?? "{}") as Forms;
    for (const [k, f] of Object.entries(j)) if (!f?.v || !mine(f.w) || !(Date.now() - f.at < GONE_MS)) delete j[k];
    return j;
  } catch {
    return {};
  }
};
const write = (j: Forms) => {
  // Signed out in this page: a form on its way out keeps nothing.
  if (keepsNoMore()) return;
  try {
    if (Object.keys(j).length) window.sessionStorage.setItem(FORMS_KEY, JSON.stringify(j));
    else window.sessionStorage.removeItem(FORMS_KEY);
  } catch {}
};
export const keptIn = (form: string): Record<string, unknown> | null => (typeof window === "undefined" ? null : all()[form]?.v ?? null);
export function keepIn(form: string, field: string, value: unknown): void {
  if (!on) return;
  const j = all();
  const v = { ...(j[form]?.v ?? {}) };
  if (value === undefined || JSON.stringify(value).length > MOST) delete v[field];
  else v[field] = value;
  if (Object.keys(v).length) j[form] = { w: markOf(), at: j[form]?.at ?? Date.now(), v };
  else delete j[form];
  write(j);
}
export function dropForm(form: string): void {
  const j = all();
  if (!j[form]) return;
  delete j[form];
  write(j);
}

/** The same kind of thing as the form opens with. The page after an update may be a newer one, whose fields have changed: words from the older one are then left. */
const alike = (had: unknown, start: unknown): boolean => {
  if (start === null || start === undefined) return typeof had === "object";
  if (had === null) return false;
  if (typeof had !== typeof start || Array.isArray(had) !== Array.isArray(start)) return false;
  if (Array.isArray(start)) return !start.length || (had as unknown[]).every((x) => alike(x, start[0]));
  if (typeof start !== "object") return true;
  return Object.entries(start as object).every(([k, v]) => v === undefined || v === null || (k in (had as object) && alike((had as Record<string, unknown>)[k], v)));
};

/* ---------- typed, or not ---------- */

/** In the place of words that are not kept. A reload puts there what the form opened with. */
const LEFT_OUT = "\u0000";
/** More than this at once is no typing, however it got there. */
const AT_ONCE = 60;
const PASTE_MS = 100;
/** What came from somewhere else since the page loaded. In memory only. */
const outside: string[] = [];
let pastedAt = -Infinity;
const flat = (x: string) => x.replace(/\s+/g, " ").trim();
/** Words Merlin put in a box from a call, a file or a pasted text: never kept, although the box is one for typing. */
export function notTyped(...words: (string | null | undefined)[]): void {
  for (const w of words) if (w && flat(w)) outside.push(flat(w));
  outside.splice(0, Math.max(0, outside.length - 200));
}
const isOutside = (x: string) => ((y) => !!y && outside.some((w) => y === w || (w.length >= 4 && y.includes(w))))(flat(x));
if (typeof window !== "undefined") {
  const came = (text: string | null | undefined) => ((pastedAt = performance.now()), notTyped(text));
  window.addEventListener("paste", (e) => came(e.clipboardData?.getData("text/plain")), true);
  window.addEventListener("drop", (e) => came(e.dataTransfer?.getData("text/plain")), true);
  window.addEventListener("input", (e) => /^insertFrom/.test((e as InputEvent).inputType ?? "") && came(null), true);
}

type Obj = Record<string, unknown>;
const at = (x: unknown, k: string): unknown => (x && typeof x === "object" ? (x as Obj)[k] : undefined);
/** Every string in `v`, beside the one that was in its place in `was`. */
function strings(v: unknown, was: unknown, each: (now: string, was: string) => void): void {
  if (typeof v === "string") each(v, typeof was === "string" ? was : "");
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) strings(x, at(was, k), each);
}
const map = (v: unknown, start: unknown, f: (x: string, start: unknown) => unknown): unknown =>
  typeof v === "string" ? f(v, start) : Array.isArray(v) ? v.map((x, k) => map(x, at(start, String(k)), f)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, map(x, at(start, k), f)])) : v;
/** What of `v` is kept: the words typed since the form opened. Undefined: nothing. Exported for its checks. */
export function typedOf(v: unknown, start: unknown, came: ReadonlySet<string>): unknown {
  let typed = 0;
  const out = map(v, start, (x, was) => {
    if (x === was || came.has(x) || isOutside(x)) return LEFT_OUT;
    if (x) typed++;
    return x;
  });
  if (JSON.stringify(putBack(out, start)) === JSON.stringify(start)) return undefined;
  return !typed && (start === null || start === undefined || typeof start === "string") ? undefined : out;
}
export const putBack = (kept: unknown, start: unknown): unknown => map(kept, start, (x, was) => (x === LEFT_OUT ? was ?? "" : x));

/** useState whose typed words a reload keeps. `field` is the form's own name for it. What is kept only counts when it is alike, or `fits` says so. */
export function useKept<T>(form: string, field: string, init: T | (() => T), fits?: (x: unknown) => boolean): [T, Dispatch<SetStateAction<T>>] {
  const first = useRef<{ v: T } | null>(null);
  const [v, set] = useState<T>(() => {
    const start = typeof init === "function" ? (init as () => T)() : init;
    first.current = { v: start };
    const kept = keptIn(form)?.[field];
    if (kept === undefined) return start;
    const had = putBack(kept, start);
    return (fits ?? ((x: unknown) => alike(x, start)))(had) ? (had as T) : start;
  });
  const seen = useRef<string | null>(null);
  const was = useRef<T>(v);
  const came = useRef(new Set<string>());
  useEffect(() => {
    const pasted = performance.now() - pastedAt < PASTE_MS;
    strings(v, was.current, (now, old) => {
      // Pasted words that were changed since are pasted words still, until the box is empty.
      if (now && now !== old && (pasted || now.length - old.length > AT_ONCE || came.current.has(old))) came.current.add(now);
    });
    was.current = v;
    // The first look only reads. The same screen moved on to another form (the next case study): what it opened with is that one's start.
    if (seen.current !== form) {
      if (seen.current !== null) first.current = { v };
      return void (seen.current = form);
    }
    keepIn(form, field, typedOf(v, first.current?.v, came.current));
  }, [form, field, v]);
  return [v, set];
}

export function useFormEnd(form: string): void {
  useEffect(() => () => dropForm(form), [form]);
}
