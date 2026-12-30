/**
 * A long form keeps what was typed through a reload: an update of Merlin, a phone that dropped the tab, a refresh by accident. The same form,
 * opened again in this tab, has the words back.
 *
 *   const [text, setText] = useKept("deal", "text", "")     useState, kept while it differs from how the form opened
 *   useFormEnd("deal")                                      closing the form lets go of it. A reload closes nothing.
 *   dropForm("deal")                                        saved: let go
 *
 * In this tab only (sessionStorage), at most KEEP_MS, never sent anywhere. Gone at Sign out and when another member signs in (whoseTab.ts).
 */
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";

export const FORMS_KEY = "tp_forms";
const KEEP_MS = 12 * 3_600_000;
/** A pasted transcript fits; more than this is a file, and stays where it came from. */
const MOST = 400_000;
type Forms = Record<string, { at: number; v: Record<string, unknown> }>;

const all = (): Forms => {
  try {
    const j = JSON.parse(window.sessionStorage.getItem(FORMS_KEY) ?? "{}") as Forms;
    for (const [k, f] of Object.entries(j)) if (!f?.v || !(Date.now() - f.at < KEEP_MS)) delete j[k];
    return j;
  } catch {
    return {};
  }
};
const write = (j: Forms) => {
  try {
    if (Object.keys(j).length) window.sessionStorage.setItem(FORMS_KEY, JSON.stringify(j));
    else window.sessionStorage.removeItem(FORMS_KEY);
  } catch {}
};
export const keptIn = (form: string): Record<string, unknown> | null => (typeof window === "undefined" ? null : all()[form]?.v ?? null);
export function keepIn(form: string, field: string, value: unknown): void {
  const j = all();
  const v = { ...(j[form]?.v ?? {}) };
  if (value === undefined || JSON.stringify(value).length > MOST) delete v[field];
  else v[field] = value;
  if (Object.keys(v).length) j[form] = { at: Date.now(), v };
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

/** useState whose value a reload keeps. `field` is the form's own name for it. What is kept only counts when it is alike, or `fits` says so. */
export function useKept<T>(form: string, field: string, init: T | (() => T), fits?: (x: unknown) => boolean): [T, Dispatch<SetStateAction<T>>] {
  const first = useRef<{ json: string } | null>(null);
  const [v, set] = useState<T>(() => {
    const start = typeof init === "function" ? (init as () => T)() : init;
    first.current = { json: JSON.stringify(start) };
    const had = keptIn(form)?.[field];
    const ok = had !== undefined && (fits ?? ((x: unknown) => alike(x, start)))(had);
    return ok ? (had as T) : start;
  });
  const seen = useRef<string | null>(null);
  useEffect(() => {
    // The first look only reads. The same screen moved on to another form (the next case study): what it opened with is that one's start.
    if (seen.current !== form) {
      if (seen.current !== null) first.current = { json: JSON.stringify(v) };
      return void (seen.current = form);
    }
    keepIn(form, field, JSON.stringify(v) === first.current?.json ? undefined : v);
  }, [form, field, v]);
  return [v, set];
}

export function useFormEnd(form: string): void {
  useEffect(() => () => dropForm(form), [form]);
}
