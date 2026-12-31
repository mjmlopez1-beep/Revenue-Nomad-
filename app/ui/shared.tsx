"use client";

/**
 * Shared client pieces for Merlin: the API client, toasts, company logos,
 * the locked cell and the add pill, value formatting and a small icon set.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Action, Cell, CompanyRec, LedgerRow, Me, PersonRec, View } from "@/lib/tableTypes";
import { fieldDef, type Entity } from "@/lib/tableFields";
import { webLink } from "@/lib/links";
import { unpackCompany, unpackView, unpackViewInSlices, type TodayView } from "@/lib/viewWire";
import type { FirstList } from "@/app/post/place";
import type { MovesWire } from "@/lib/moves";
import { logoIdFor } from "./logoIds";
import { busyFor, installNetGuard, spreadMs, tooManyFor } from "./netGuard";

// Every read from Merlin's API in this tab: one at a time per address, given up after 10 seconds, no retry storms (app/ui/netGuard.ts).
installNetGuard();

export type { Action, Cell, View } from "@/lib/tableTypes";
export type ActResult = {
  ok: boolean;
  message: string;
  /** A newer tap on the same switch or choice came after this one: say nothing about it (app/ui/instant.ts). */
  overtaken?: boolean;
  id?: string;
  capped?: boolean;
  /** The "move" action: today's moves as they now stand. */
  moves?: MovesWire;
  /** An unlock that spent credits: what undoUnlock takes back, its time and its own id (ActionResult.undo, undoId). */
  undo?: string;
  undoId?: string;
  /** seatAsk's code (ActionResult.seatCode). */
  seatCode?: import("@/lib/tableTypes").ActionResult["seatCode"];
};
/**
 * Run an action. `quiet`: no toast for the success message (the caller says it). `silentError`:
 * no toast for a refusal either, for a caller that shows the error in place (a form under its
 * button). The result carries the message either way.
 */
export type ActOpts = { quiet?: boolean; silentError?: boolean };
export type Act = (a: Action, opts?: ActOpts) => Promise<ActResult>;

/** One cell an action changed. */
export type CellPatch = { id: string; field: string; cell: Cell; entity?: string };
/**
 * What a POST may return besides its message: the changed cells (a list, or keyed "id.field"),
 * the member's new numbers (the whole Me on a current server), and the records the action
 * touched as the member now sees them, with the credit history rows it wrote (ActionResult in
 * lib/tableTypes.ts). `version` and `partial` say whether the page should load the table again.
 */
export type ActPatch = {
  cells?: CellPatch[] | Record<string, Cell> | null;
  me?: Partial<Me> | null;
  companies?: CompanyRec[] | null;
  ledgerNew?: LedgerRow[] | null;
  benchmarks?: View["benchmarks"];
  scan?: View["scan"];
  reported?: View["reported"];
  version?: string;
  partial?: boolean;
};

/** The order the server sends companies in: best fit first, then by name. */
const before = (a: CompanyRec, b: CompanyRec) => b.friendly.score - a.friendly.score || a.name.localeCompare(b.name);

/**
 * Apply an action's changes to the view without a refetch. Only the companies that own a
 * changed cell get new objects (along the path to the cell), and a company the answer sent
 * whole takes the place of the one on screen (a new one goes where the server would list it);
 * every other company keeps its identity, so memoized rows can skip rendering.
 */
export function patchView(v: View, r: ActPatch): View {
  const next = patchCells(v, r);
  // A company named for one search only (CompanyRec.found) never goes into the tables.
  const recs = r.companies?.filter((c) => c && c.id && !c.found) ?? [];
  if (!recs.length && !r.ledgerNew?.length && !r.benchmarks && !r.scan && !r.reported) return next;
  let companies = next.companies;
  if (recs.length) {
    const sent = new Map(recs.map((c) => [c.id, c]));
    const placed = new Set<string>();
    companies = companies.map((c) => {
      const n = sent.get(c.id);
      if (!n) return c;
      placed.add(c.id);
      return n;
    });
    for (const c of recs) {
      if (placed.has(c.id)) continue;
      const at = companies.findIndex((x) => before(c, x) < 0);
      companies = at < 0 ? [...companies, c] : [...companies.slice(0, at), c, ...companies.slice(at)];
    }
  }
  return {
    ...next,
    companies,
    ...(r.ledgerNew?.length ? { ledger: [...r.ledgerNew, ...next.ledger] } : {}),
    ...(r.benchmarks ? { benchmarks: r.benchmarks } : {}),
    ...(r.scan ? { scan: r.scan } : {}),
    ...(r.reported ? { reported: r.reported } : {}),
  };
}

/** The changed cells and the member's numbers, applied in place of the old ones. */
function patchCells(v: View, r: ActPatch): View {
  const me = r.me && v.me ? { ...v.me, ...r.me } : v.me;
  const list: CellPatch[] = Array.isArray(r.cells)
    ? r.cells
    : r.cells
      ? Object.entries(r.cells).map(([k, cell]) => {
          const dot = k.lastIndexOf(".");
          return { id: k.slice(0, dot), field: k.slice(dot + 1), cell };
        })
      : [];
  const byId = new Map<string, CellPatch[]>();
  for (const c of list) {
    if (!c || !c.id || !c.field || !c.cell) continue;
    const l = byId.get(c.id);
    if (l) l.push(c);
    else byId.set(c.id, [c]);
  }
  if (!byId.size) return me === v.me ? v : { ...v, me };
  const setCells = (cells: Record<string, Cell>, id: string) => {
    const ch = byId.get(id);
    if (!ch) return cells;
    const next = { ...cells };
    for (const c of ch) next[c.field] = c.cell;
    return next;
  };
  const personHit = (p: PersonRec) => byId.has(p.id);
  const patchPerson = (p: PersonRec) => (personHit(p) ? { ...p, cells: setCells(p.cells, p.id) } : p);
  let changed = false;
  const companies = v.companies.map((c) => {
    const engHit = c.engagements.some((e) => byId.has(e.id) || e.people.some(personHit));
    const pplHit = c.people.some(personHit);
    if (!byId.has(c.id) && !engHit && !pplHit) return c;
    changed = true;
    return {
      ...c,
      cells: setCells(c.cells, c.id),
      people: pplHit ? c.people.map(patchPerson) : c.people,
      engagements: engHit
        ? c.engagements.map((e) =>
            byId.has(e.id) || e.people.some(personHit)
              ? { ...e, cells: setCells(e.cells, e.id), people: e.people.some(personHit) ? e.people.map(patchPerson) : e.people }
              : e,
          )
        : c.engagements,
    };
  });
  return { ...v, me, companies: changed ? companies : v.companies };
}

/* ---------- API ---------- */

/** The raw answer of GET /api/table. It can be an error body ({ error }): prefer fetchView. */
export async function getView(): Promise<View> {
  const r = await fetch("/api/table?compact=1", { cache: "no-store" });
  const j = await r.json();
  return j && Array.isArray(j.companies) ? unpackView(j) : j;
}

/**
 * GET /api/table, read safely. Any answer without a table in it (a 503 while the server is
 * busy or paused, a 429, a page from a proxy) comes back as `error`, never as a view, with the
 * seconds the server asked us to wait (Retry-After) when it sent them. Throws only when the
 * network is down.
 */
export type ViewResult =
  | { view: View; error?: undefined; notModified?: undefined; etag?: string | null }
  | { view: null; error: string; status: number; retryAfter: number | null; notModified?: undefined }
  /** The table the page holds is still the member's table (304): only its version moved, or nothing did. */
  | { view: null; notModified: true; version: string | null; error?: undefined };
/**
 * `etag`: the ETag of the table the page holds (the last one it drew). Unchanged, the server answers 304 with the
 * version in x-view-version, not the whole table again (rel19: the minute's refresh downloaded megabytes for nothing).
 */
/**
 * Before the whole table is read on a page load: let the small reads the page draws from land and paint. Reading a big
 * table holds the page for about a second, and once an unchanged table comes back at once (a 304) that second fell on
 * top of the page's first content: Warm Paths drew later than when the table took a second to download (qa-perf PERF-1).
 * At most SMALL_READS_FIRST_MS, then one more moment for the page to draw them.
 */
export const SMALL_READS_FIRST_MS = 800;
async function smallReadsFirst(): Promise<void> {
  const f = (typeof window === "undefined" ? null : window.fetch) as (typeof fetch & { inFlight?: () => number }) | null;
  if (!f?.inFlight) return;
  const t0 = Date.now();
  while (f.inFlight() > 0 && Date.now() - t0 < SMALL_READS_FIRST_MS) await new Promise((r) => setTimeout(r, 25));
  await new Promise((r) => setTimeout(r, 50));
}

export async function fetchView(etag?: string | null): Promise<ViewResult> {
  // Without its empty cells on the wire (lib/viewWire.ts), put back here.
  // Holding the table (etag): asked by hand as "unless it is still this one", so an unchanged table is a 304 this code
  // sees and nothing is read again. Not holding it (a page load, a reload): the browser asks the same way from the copy
  // it kept ("no-cache": check with the server first, the route's VIEW_HEADERS), so a reload of an unchanged table sends
  // no body either (qa-perf PERF-2: it was megabytes on every reload).
  const r = await fetch("/api/table?compact=2", etag ? { cache: "no-store", headers: { "if-none-match": etag } } : { cache: "no-cache" });
  if (r.status === 304) return { view: null, notModified: true, version: r.headers.get("x-view-version") };
  if (!etag && r.ok) await smallReadsFirst();
  const j = (await r.json().catch(() => null)) as (View & { error?: string }) | null;
  // The whole table: its empty cells go back a slice at a time, so the page is never frozen on it (lib/viewWire.ts).
  if (r.ok && j && j.stats) {
    // A table the browser kept and the server said is still good (its 304 never reaches this code): the body's version is
    // from when it was kept, the answer's header is the server's now.
    const now = r.headers.get("x-view-version");
    if (now && j.me) j.version = now;
    return { view: Array.isArray(j.companies) ? await unpackViewInSlices(j) : j, etag: r.headers.get("etag") };
  }
  const wait = Number(r.headers.get("Retry-After"));
  return {
    view: null,
    error: errorText(r.status, j?.error, "Merlin did not load. Check your connection and try again."),
    status: r.status,
    retryAfter: Number.isFinite(wait) && wait > 0 ? wait : null,
  };
}

/**
 * A read of a page's first data. A server that is busy or has just started answers 503 with Retry-After: the page keeps
 * its loading screen and asks again, for a little over a minute (a member's reads are counted by the minute), instead of drawing an empty page.
 * Any other answer comes back. `limited`: "too many requests" (a 429) is waited out too, once its time is over. For one part of a page only:
 * when the app itself can't open, Merlin says it is busy at once (app/Root.tsx).
 */
export async function calmFetch(url: string, init: RequestInit = {}, forMs = 75_000, limited = false): Promise<Response> {
  const until = Date.now() + forMs;
  for (;;) {
    const r = await fetch(url, init);
    const many = tooManyFor(r);
    const wait = many ?? busyFor(r);
    if (wait === null || (many !== null && !limited) || wait > 30 || Date.now() + wait * 1000 > until || init.signal?.aborted) return r;
    // Spread out, so everyone told to come back does not come back at once. After a 429 never early: an early ask is refused too.
    await new Promise((go) => setTimeout(go, many !== null ? wait * 1000 + spreadMs() : wait * 1000 * (0.75 + Math.random() / 2)));
  }
}

/**
 * GET /api/table?today=1 (TodayView in lib/viewWire.ts): what Today draws before the full view,
 * its companies' empty cells put back. `since`: the previous visit (ISO), for the "Since Tuesday"
 * counts. Null on any answer without it (signed out, busy, offline): Today then waits for the view.
 */
export async function fetchToday(since?: string | null): Promise<TodayView | null> {
  try {
    const r = await calmFetch(`/api/table?today=1${since ? `&since=${encodeURIComponent(since)}` : ""}`, { cache: "no-store" }, undefined, true);
    const j = (await r.json().catch(() => null)) as TodayView | null;
    if (!r.ok || !j?.me || !j.radar) return null;
    j.companies = (j.companies ?? []).map(unpackCompany);
    return j;
  } catch {
    return null;
  }
}

/**
 * GET /api/table?first=1 (lib/firstPage.ts): the first screen before the full view. `search` is
 * the address's query: Today's address gets Today's answer, any other the list's first rows' companies
 * with `first`, the counts the table's first screen shows. Either way a View the app can draw from
 * until the full view lands (only the first screen's companies in it). Signed out (a sign-in cookie
 * that is nobody's) the server answers with the signed-out view itself, as GET /api/table does: it
 * comes back as `view`, its `me` null, so the page need not ask again. Null on any other answer
 * without one (busy, offline, an older server): the page then waits for the full view.
 */
export type FirstResult = { view: View; first?: FirstList; today?: TodayView };
export async function fetchFirst(search: string): Promise<FirstResult | null> {
  try {
    const q = new URLSearchParams({ first: "1", place: search });
    try {
      // The onboarding presets taken off in this browser (TradingPost presetsOff), and the previous visit ("since your last visit").
      const off = new Set<string>();
      for (let k = 0; k < localStorage.length; k++) {
        const key = localStorage.key(k);
        if (key?.startsWith("tp_preset_off_")) for (const x of (localStorage.getItem(key) ?? "").split(",")) if (x) off.add(x);
      }
      if (off.size) q.set("off", [...off].join(","));
      const since = localStorage.getItem("tp_last_visit");
      if (since) q.set("since", since);
    } catch {}
    // After a 429 the page says Merlin is busy, with Try now (app/Root.tsx): never a minute of loading with no word.
    const r = await calmFetch(`/api/table?${q}`, { cache: "no-store" });
    const j = (await r.json().catch(() => null)) as { today?: TodayView; view?: View; first?: FirstList; stats?: View["stats"]; me?: null } | null;
    if (!r.ok || !j) return null;
    if (j.stats && j.me === null) {
      const v = j as unknown as View;
      return { view: Array.isArray(v.companies) ? unpackView(v) : v };
    }
    const t = j.today;
    if (t?.me && t.radar) {
      const companies = (t.companies ?? []).map(unpackCompany);
      const stats = { companies: 0, engagements: 0, people: 0, fractionalFriendly: 0, openRoles: 0, members: 0, facts: 0, starter: t.starter ?? 0 };
      return { today: { ...t, companies }, view: { demo: false, me: t.me, companies, stats, ledger: [], reported: [], email: !!t.email, contact: t.contact, version: t.version } };
    }
    if (j.view?.me && Array.isArray(j.view.companies) && j.first) return { view: unpackView(j.view), first: j.first };
    return null;
  } catch {
    return null;
  }
}

/**
 * POST to /api/table. Returns the JSON body, with `error` set on failure. It asks for soft answers (x-rn-answer:
 * soft): a wrong sign-in code or link comes back as 200 { ok: false, error }, an expected answer the form shows, never
 * a failed request in the console.
 */
/** Any answer of 500 or above, in plain words: a server's own error text never reaches a member. */
export const SERVER_PROBLEM = "Something went wrong in Merlin. Try again.";
/** What a failed answer says to the member: plain words for a server problem (500 and up), else its own sentence, else `fallback`. */
export const errorText = (status: number, error: unknown, fallback: string): string => (status >= 500 ? SERVER_PROBLEM : typeof error === "string" && error.trim() ? error : fallback);

export async function post<T = Record<string, unknown>>(body: unknown, /** The same tap opens another app: the save goes through even if this page is put away. */ leaving = false): Promise<T & { error?: string }> {
  try {
    const r = await fetch("/api/table", { method: "POST", headers: { "Content-Type": "application/json", "x-rn-answer": "soft" }, body: JSON.stringify(body), ...(leaving ? { keepalive: true } : {}) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? j : { ...j, error: errorText(r.status, j.error, "That didn't go through. Try again.") };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." } as T & { error: string };
  }
}

/**
 * The member's own permanent sign-in link, read only at the moment they ask for it (POST { myLink: "settings" }). The table
 * never carries the token (owner QA audit 2026-12-10, SEC-1), so no page holds the link until then. Null when it
 * could not be read. Whoever opens the link is signed in as the member, so it is for Settings' Copy alone and leaves this
 * file only on the clipboard: an invite or a note carries inviteUrl (app/post/earnBack.ts).
 */
async function myLink(): Promise<string | null> {
  const r = await post<{ link?: string }>({ myLink: "settings" });
  return typeof r.link === "string" && r.link ? r.link : null;
}

/**
 * Copy that link. The clipboard is handed a promise where the browser takes one, so the copy still belongs to the
 * member's tap while the link is on its way (Safari refuses a copy that starts after an answer arrives).
 */
export async function copyMyLink(): Promise<boolean> {
  const link = myLink();
  try {
    if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      const blob = link.then((l) => {
        if (!l) throw new Error("no link");
        return new Blob([l], { type: "text/plain" });
      });
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
      return true;
    }
  } catch {}
  const l = await link.catch(() => null);
  if (!l) return false;
  try {
    await navigator.clipboard.writeText(l);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = l;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/* ---------- toasts ---------- */

/** What counts as an open drawer, sheet, menu or dialog: the toast never covers a control inside one. */
const OVERLAYS =
  '[role="dialog"], [aria-modal="true"], dialog[open], .m-menu, [class$="-drawer"], [class*="-drawer "], [class$="-sheet"], [class*="-sheet "], [class$="-rsheet"], [class*="-rsheet "]';
const CONTROLS = 'button, a[href], input, select, textarea, [role="button"], [role="menuitem"]';
const hits = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
/**
 * Place the toast stack where it covers no control of an open drawer, sheet or dialog: its own place (the CSS), else
 * the first free band from the bottom up, else the top. `reset`: back to the CSS place.
 */
export function placeToasts(el: HTMLElement, reset = false) {
  el.style.top = "";
  el.style.bottom = "";
  if (reset || typeof document === "undefined") return;
  const box = el.getBoundingClientRect();
  if (!box.height) return;
  const controls: DOMRect[] = [];
  document.querySelectorAll(OVERLAYS).forEach((o) => {
    if (o === el || o.contains(el)) return;
    o.querySelectorAll(CONTROLS).forEach((c) => {
      const r = (c as HTMLElement).getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight) controls.push(r);
    });
  });
  const clear = (top: number) => !controls.some((r) => hits(new DOMRect(box.left, top, box.width, box.height), r));
  if (clear(box.top)) return;
  const gap = 12;
  for (let top = window.innerHeight - box.height - 16; top >= 16; top -= 8) {
    if (clear(top) && clear(top - gap) && clear(top + gap)) {
      el.style.top = `${Math.round(top)}px`;
      el.style.bottom = "auto";
      return;
    }
  }
  el.style.top = "16px";
  el.style.bottom = "auto";
}

import { stepHook } from "./stepHook";
import { useRef } from "react"; // [ux ws3] toasts from one action merge
import { TOAST_MERGE_MS, mergeToastText } from "../post/nudges"; // [ux ws3]

/**
 * A toast can carry one action ("Undo") and its own time on screen. The action closes the
 * toast when tapped. Without opts a toast is text only, as before.
 */
export type ToastOpts = { action?: { label: string; onClick: () => void }; ms?: number; /** The action its Undo runs, where it works for ten minutes: Home's plan keeps it that long, over a reload too (post/ui3/planSaid.tsx). */ keep?: { do: Action; /** The company whose way in the same tap started, dropped with it. */ way?: string }; /** A small picture before the words (a first unlock): the caller draws it, so nothing is loaded for it here. */ art?: ReactNode; /** Never over an open sheet: hidden while one is up, back when it closes (globals.css .toast-behind). */ behind?: boolean; /** This toast alone: the ones still up go (the design switch says one thing at a time). */ only?: boolean; /** At the top of the page, pushing it down, so it can never cover a button (the ask about another device). */ flow?: boolean };
type Toast = { id: number; text: string; err?: boolean; action?: ToastOpts["action"]; art?: ReactNode; behind?: boolean; flow?: boolean };
export type ToastFn = (text: string, err?: boolean, opts?: ToastOpts) => void;
const ToastCtx = createContext<ToastFn>(() => {});
/** Words as a screen reader should say them: many skip a plus sign, and "Visitors+" (lib/billing/lookPlus.ts) is not the page Visitors. */
export const spoken = (s: string): string => s.replace(/Visitors\+/g, "Visitors Plus");
/** The same words, read as they should be heard. */
export const Spoken = ({ children }: { children: string }) =>
  spoken(children) === children ? (
    <>{children}</>
  ) : (
    <>
      <span aria-hidden>{children}</span>
      <span className="sr-only">{spoken(children)}</span>
    </>
  );
export const useToast = () => useContext(ToastCtx);
/** Around a part of a page whose messages show somewhere else on it (post/ui3/planSaid.tsx). */
export const ToastVia = ToastCtx.Provider;

/** A toast younger than this survives a page change: it is the answer to the tap that changed the page. */
export const TOAST_KEEP_ON_LEAVE_MS = 900;
/** Every way a toast can be taken down at once (the provider's toast, the Undo toast), for a page change. */
const leaveHooks = new Set<() => void>();
export const onToastsLeave = (f: () => void) => (leaveHooks.add(f), () => void leaveHooks.delete(f));
/**
 * The member moved to another page: what a toast said was about the page they left, so it goes now rather than
 * following them (a fresh-account test, 2026-12-12: a toast stayed up across pages). One that just appeared stays.
 */
export function leavePageToasts() {
  leaveHooks.forEach((f) => f());
}

/** The toast's own close: a small X, its name said, never in the toast's words. */
function ToastClose({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="toast-x" aria-label="Dismiss" onClick={onClick}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  );
}
export { ToastClose };

/**
 * How long a toast stays up. Toasts are whole sentences now, so the time grows with the words:
 * 4.2 seconds at least (6 for an error), about a quarter of a second more per word, 10 at most.
 */
export const toastMs = (text: string, err?: boolean) =>
  Math.min(10_000, Math.max(err ? 6000 : 4200, 2400 + text.trim().split(/\s+/).length * 230 + (err ? 1200 : 0)));

/**
 * One toast at a time: a new one takes the place of the one on screen (never a stack), and its words
 * are read out once, from one live region that holds only the newest words (a toast that merges with
 * the one before it says only what is new). The toast on screen is not a live region of its own, so
 * nothing is announced twice; its button (Undo) is still there to reach.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const [said, setSaid] = useState<{ id: number; text: string } | null>(null);
  const drop = useCallback((id: number) => setToast((t) => (t && t.id === id ? null : t)), []);
  // A page change takes the toast down, unless it came with the tap that changed the page (the ids are their start times).
  useEffect(() => onToastsLeave(() => setToast((t) => (t && Date.now() - t.id > TOAST_KEEP_ON_LEAVE_MS ? null : t))), []);
  /** The last plain toast (no error, no action) and when it came: the next one within TOAST_MERGE_MS joins it (one action, one sentence). */
  const lastPlain = useRef<{ id: number; text: string; at: number } | null>(null);
  const push = useCallback<ToastFn>(
    (text, err, opts) => {
      const id = Date.now() + Math.random();
      const plain = !err && !opts?.action;
      const prev = lastPlain.current;
      setSaid({ id, text: spoken(text) });
      if (err) stepHook.step?.("error_shown", { code: "message" });
      if (opts?.only) {
        lastPlain.current = null;
        setToast({ id, text, err, action: opts.action, flow: opts.flow });
        setTimeout(() => drop(id), opts?.ms ?? toastMs(text, err));
        return;
      }
      if (plain && prev && Date.now() - prev.at < TOAST_MERGE_MS) {
        const merged = mergeToastText(prev.text, text);
        lastPlain.current = { id, text: merged, at: Date.now() };
        setToast({ id, text: merged });
        setTimeout(() => drop(id), opts?.ms ?? toastMs(merged));
        return;
      }
      lastPlain.current = plain ? { id, text, at: Date.now() } : null;
      setToast({ id, text, err, action: opts?.action, art: opts?.art, behind: opts?.behind });
      setTimeout(() => drop(id), opts?.ms ?? toastMs(text, err));
    },
    [drop],
  );
  const t = toast;
  // The words read out go once the toast has gone (a moment later, so a screen reader has said them): no old toast's
  // words stay in the page after it (tester 2026-12-12: "Added at Target" was still in the page pages later).
  useEffect(() => {
    if (t) return;
    const id = window.setTimeout(() => setSaid(null), 1500);
    return () => window.clearTimeout(id);
  }, [t]);
  const stack = useRef<HTMLDivElement>(null);
  // Never over an open drawer's or sheet's buttons (audit 2026-12-04): while a toast is up, it moves to the first
  // free band if its place covers one (placeToasts), and looks again as drawers open and close.
  useEffect(() => {
    const el = stack.current;
    if (!el) return;
    if (!t) return void placeToasts(el, true);
    placeToasts(el);
    const again = () => placeToasts(el);
    const iv = window.setInterval(again, 250);
    window.addEventListener("resize", again);
    return () => (window.clearInterval(iv), window.removeEventListener("resize", again));
  }, [t]);
  // A toast with an action has the same look as the Undo toast (globals.css .toast-act, .toast-btn).
  const card = t ? (
    <div key={t.id} className={`toast toast-act${t.err ? " toast-err" : ""}${t.behind ? " toast-behind" : ""}`}>
      {t.art ? <span className="toast-art">{t.art}</span> : null}
      <span className="toast-t">{t.text}</span>
      {t.action && (
        <button
          type="button"
          className="toast-btn"
          onClick={() => {
            drop(t.id);
            t.action!.onClick();
          }}
        >
          {t.action.label}
        </button>
      )}
      <ToastClose onClick={() => drop(t.id)} />
    </div>
  ) : null;
  return (
    <ToastCtx.Provider value={push}>
      {t?.flow ? (
        <div className="toast-flow" data-toast-flow>
          {card}
        </div>
      ) : null}
      {children}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true" data-toast-live>
        {said ? <span key={said.id}>{said.text}</span> : null}
      </div>
      <div className="toasts" ref={stack}>
        {t?.flow ? null : card}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- formatting ---------- */

/**
 * A figure in the number face: the text face with digits that line up in a column (.num in
 * globals.css). Commas, periods and colons keep their own width, so "$7.5k" and "1,024" read
 * as they should.
 */
export function Num({ children }: { children: ReactNode }) {
  return <span className="num">{children}</span>;
}

import { companyInitials, initials } from "@/lib/initials";
export { companyInitials, initials };
/**
 * The tiles a monogram (a company with no logo, a person with no picture) can take: brand tints
 * only, each with pine or ink letters. Never a hue of its own (no violet, no pink, nothing near
 * ember, which means an open role here). The same name always gets the same tile.
 */
export const MONO_TINTS = [
  { background: "var(--pine-8)", color: "var(--pine)" },
  { background: "var(--volt-soft)", color: "var(--pine)" },
  { background: "var(--sand)", color: "var(--pine)" },
  { background: "var(--saffron-hi)", color: "var(--ink)" },
  { background: "var(--ink-6)", color: "var(--ink)" },
] as const;
export type MonoTint = (typeof MONO_TINTS)[number];
const monoIndex = (s: string) => [...s].reduce((a, c) => a + c.charCodeAt(0), 0) % MONO_TINTS.length;
/** A name's monogram tile: its background and letter colour, as a style object. */
export const monoTint = (s: string): MonoTint => MONO_TINTS[monoIndex(s)];
/** A company's lettered tile: a brand tint, never the plain grey one (owner, Dec 16, 2026: "not a bare grey B"). */
export const coTint = (s: string): MonoTint => MONO_TINTS[monoIndex(s) % (MONO_TINTS.length - 1)];

/** "2024-03" -> "Mar 2024", "2024" -> "2024", "Ongoing" stays. */
/** "2025-03" as "Mar 2025". Kept once worked out: a table of a few thousand seats asks for the same months over and over. */
const monthText = new Map<string, string>();
export const fmtMonth = (m: string) => {
  if (/^\d{4}$/.test(m)) return m;
  let out = monthText.get(m);
  if (out === undefined) {
    const [y, mo] = m.split("-").map(Number);
    out = y && mo ? new Date(y, mo - 1).toLocaleString("en-US", { month: "short", year: "numeric" }) : m;
    if (monthText.size < 5000) monthText.set(m, out);
  }
  return out;
};

/** Display text for a visible value. */
export function fmtValue(entity: Entity, key: string, v: string): string {
  const f = fieldDef(entity, key);
  if (!f) return v;
  if (f.kind === "month" || f.kind === "monthOrOngoing") return fmtMonth(v);
  if (key === "hours") return `${v} hrs/wk`;
  return v;
}

/** Link target for a visible URL/email/phone value, else null. */
export function hrefFor(entity: Entity, key: string, v: string): string | null {
  const f = fieldDef(entity, key);
  if (!f) return null;
  // https:// added to a stored "acme.com/jobs/1"; javascript:, data: and anything else that is not a web address is no link.
  if (f.kind === "url") return webLink(v);
  if (f.kind === "email") return `mailto:${v}`;
  if (f.kind === "phone") return `tel:${v.replace(/[^\d+]/g, "")}`;
  return null;
}

/** The visible value of a cell, or null. */
export const val = (c: Cell | undefined) => (c && c.s === "value" ? c.v : null);

export const timeAgo = (iso: string | null | undefined) => {
  if (!iso) return "";
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
};

/* ---------- a locked company ---------- */

/*
 * A company the member has not unlocked (every company is locked until they know it). The server
 * never sends its name, site or logo, only HIDDEN_COMPANY and an opaque public id. What the member sees is made up
 * here from that id alone: letters of a plausible length, blurred, so the row reads as a real
 * company they can't see yet. Each id gets its own shape, so a page of them doesn't repeat.
 */
const ONSET = ["b", "br", "c", "cl", "d", "dr", "f", "fl", "g", "gr", "h", "j", "k", "l", "m", "n", "p", "pr", "r", "s", "st", "t", "tr", "v", "w", "z"];
const VOWEL = ["a", "e", "i", "o", "u", "a", "e", "o", "ai", "ea", "io", "y"];
const CODA = ["", "", "", "n", "r", "l", "s", "x", "m", "nd", "st", "k"];

/** A small seeded random source (FNV-1a over the seed, then a 32-bit mix). */
function seeded(seed: string) {
  let h = 2166136261;
  for (let k = 0; k < seed.length; k++) h = Math.imul(h ^ seed.charCodeAt(k), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

type LockedLook = { name: string; site: string; hue: number; mark: string };
const lockedCache = new Map<string, LockedLook>();
/** A made-up name, site, tile color and two letters for a locked company, from its public id. */
export function lockedLook(seed: string): LockedLook {
  const hit = lockedCache.get(seed);
  if (hit) return hit;
  const r = seeded(seed || "locked");
  const pick = (xs: string[]) => xs[Math.floor(r() * xs.length)];
  const word = (min: number, max: number) => {
    const want = min + Math.floor(r() * (max - min + 1));
    let w = "";
    while (w.length < want - 1) w += pick(ONSET) + pick(VOWEL);
    w = (w + pick(CODA)).slice(0, max);
    return w[0].toUpperCase() + w.slice(1);
  };
  const first = word(4, 10);
  const name = r() < 0.3 ? `${first} ${word(3, 6)}` : first;
  // The site under the blur is plainly not an address: dots of about the name's length, never a domain anyone could own.
  const look = { name, site: `${"•".repeat(Math.min(10, first.length))}.${"•".repeat(pick(["3", "2", "3"]) === "2" ? 2 : 3)}`, hue: Math.floor(r() * 360), mark: initials(name) };
  lockedCache.set(seed, look);
  return look;
}

/** What a screen reader hears in place of a locked company's name. Its price is said beside it (free on Trial, Pro and Close while opens are left). */
export const LOCKED_SAY = "Locked company";

/**
 * A locked company's name: made-up letters, blurred, that nobody can select or read aloud,
 * and a visually hidden label for screen readers. `seed` is the company's public id.
 */
export function LockedName({ seed, className, shown }: { seed: string; className?: string; shown?: string }) {
  // Trial and Pro on the Crystal Ball day: the name is free to read there (CompanyRec.shownName), the company still locked.
  if (shown)
    return (
      <span className={`locked-name locked-name-shown${className ? ` ${className}` : ""}`}>
        {shown}
        <span className="sr-only">. Locked. Free to open.</span>
      </span>
    );
  return (
    <span className={`locked-name${className ? ` ${className}` : ""}`}>
      <span className="locked-blur" aria-hidden>
        {lockedLook(seed).name}
      </span>
      <span className="sr-only">{LOCKED_SAY}</span>
    </span>
  );
}

/** A locked company's website line: a made-up domain, blurred. Silent for screen readers (the name already says it). */
export function LockedSite({ seed, className }: { seed: string; className?: string }) {
  return (
    <span className={`locked-site raw${className ? ` ${className}` : ""}`} aria-hidden>
      <span className="locked-blur">{lockedLook(seed).site}</span>
    </span>
  );
}

/* ---------- company logo ---------- */

/**
 * What GET /api/logo/<id> takes: a company's public id (lib/table.ts pubId), or a landing page logo
 * id ("lp_" and a preview row's seed, lib/preview.ts PreviewCompanyOut.logoId).
 */
const COMPANY_ID = /^(c_[\w-]{6,40}|lp_[\w-]{14})$/;
/**
 * The logo addresses that answered with no logo (a 204, which the browser reports as a load error
 * without a word in the console) or a blank icon, on this page, and when: not asked for again for
 * NO_LOGO_MS, so a list that redraws its rows draws the tile at once. After that a row drawn again
 * asks again (a site that was down this morning may have its icon now); the browser's own cache
 * answers a lasting "no logo" without asking the server.
 */
const NO_LOGO = new Map<string, number>();
const NO_LOGO_MS = 10 * 60 * 1000;
export const noLogoAt = (src: string | undefined) => {
  if (src) NO_LOGO.set(src, Date.now());
};
/** Whether `src` answered "no logo" within NO_LOGO_MS. */
export const isNoLogo = (src: string) => {
  const at = NO_LOGO.get(src);
  if (at === undefined) return false;
  if (Date.now() - at < NO_LOGO_MS) return true;
  NO_LOGO.delete(src);
  return false;
};
/** How many times a logo that failed for a passing reason has been asked again, by address. */
const LOGO_TRIES = new Map<string, number>();
/** Asks again for a logo that was busy or still being looked up, at most. */
const LOGO_RETRIES = 3;
/**
 * A logo didn't load. The browser can't tell "no logo" (a 204, final) from "busy" (the server's queue was full, it is
 * still reading the company's site, or the address asked too fast: a 503 or 429 that is never cached), and a page that
 * shows many new companies at once (Crystal Ball) used to keep every busy answer as "no logo" for as long as it was open
 * (owner, 2026-12-01: logos missing there). So ask what it was (the browser answers a 204 from its cache): no logo, keep
 * the tile; busy, try again shortly, up to LOGO_RETRIES times; the logo itself (it was found while we waited), draw it
 * now. Out of tries, the tile, and the logo is asked for again after NO_LOGO_MS: never locked in for good.
 * `again(n)` redraws with a fresh address.
 */
export function logoFailed(src: string, again: (n: number) => void) {
  const n = LOGO_TRIES.get(src) ?? 0;
  if (n >= LOGO_RETRIES || typeof fetch === "undefined") return (LOGO_TRIES.delete(src), noLogoAt(src));
  fetch(src, { cache: "force-cache" })
    .then((r) => {
      LOGO_TRIES.set(src, n + 1);
      if (r.status === 503 || r.status === 429) setTimeout(() => again(n + 1), 1500 * 2 ** n + Math.round(Math.random() * 1500));
      else if (r.status === 200 && (r.headers.get("content-type") ?? "").startsWith("image/") && r.headers.get("x-logo") !== "none") again(n + 1);
      else noLogoAt(src);
    })
    .catch(() => noLogoAt(src));
}
/** The address of a logo on its `n`th try: the same address first, then one the browser hasn't cached a busy answer for. */
export const logoSrc = (src: string, n: number) => (n ? `${src}?t=${n}` : src);

/**
 * Every logo comes from our own GET /api/logo/<public id> (lib/logo.ts): the server reads the
 * icon from the company's own website and sends only its bytes. The browser never asks an icon
 * service, so no outside service learns which companies a member looks at. `seed` is the
 * company's public id (or, on the landing page, the preview's logo id); without one, a known
 * company's id is found by its domain (rememberLogo).
 *
 * `hidden`: a locked company's logo. With no logo (a 204, or a blank icon) it is a plain soft tile
 * in a color from the id, with a quiet building in it: never letters, which would read as a real
 * mark. `noLogo`: the tile only (the landing page's blurred rows, which have no company). A company the member
 * can name with no logo (no id, no website, or a 204) gets its lettered tile. `bySite`: a company the member is naming,
 * or named themselves, with no id here: its logo comes by its website (GET /api/logo/site/<website>).
 */
/**
 * A company's own logo laid over a page's hand-made letter tile (Find, Warm paths, Proposals,
 * Contracts). The tile stays underneath: a company with no usable icon, a locked one or a bad id
 * keeps its letters. Put it inside the tile; the tile needs `position: relative`.
 */
export function TileLogo({ seed, locked }: { seed?: string | null; locked?: boolean }) {
  const src = !locked && seed && COMPANY_ID.test(seed) ? `/api/logo/${encodeURIComponent(seed)}` : null;
  const [bad, setBad] = useState(false);
  const [n, setN] = useState(0);
  useEffect(() => (setBad(false), setN(0)), [src]);
  if (!src || bad || isNoLogo(src)) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={n}
      className="tile-logo"
      src={logoSrc(src, n)}
      alt=""
      aria-hidden
      loading="lazy"
      decoding="async"
      onLoad={(e) => e.currentTarget.naturalWidth < 16 && (noLogoAt(src), setBad(true))}
      onError={() => (setBad(true), logoFailed(src, (k) => (setN(k), setBad(false))))}
    />
  );
}

export function CompanyLogo({
  name,
  domain,
  size = "md",
  hidden,
  seed,
  noLogo,
  letters = 2,
  tint,
  bySite,
}: {
  name: string;
  domain: string | null;
  size?: "md" | "lg";
  hidden?: boolean;
  seed?: string;
  noLogo?: boolean;
  /** How many initials a lettered tile shows: 1 on a tile too small for two wide letters ("QA", "WM"). */
  letters?: 1 | 2;
  /** Only where the member types a company, or on one they named: never on a hidden one, nor where Merlin's own list is shown. */
  bySite?: boolean;
  /** The lettered tile's own colors, where a page has a rule for them (app/post/ui3/work/CoTile.tsx). */
  tint?: { background: string; color: string };
}) {
  const sources = useMemo(() => {
    if (noLogo) return [];
    const id = seed && COMPANY_ID.test(seed) ? seed : !hidden ? logoIdFor(domain) : undefined;
    const src = id ? `/api/logo/${encodeURIComponent(id)}` : bySite && !hidden && domain ? `/api/logo/site/${encodeURIComponent(domain)}` : null;
    return src && !isNoLogo(src) ? [src] : [];
  }, [domain, hidden, seed, noLogo, bySite]);
  const [idx, setIdx] = useState(0);
  const [tries, setTries] = useState(0);
  // The picture is in: until then its tile shows the company's initials (the new design's .m-logo, shell.css), never a blank square (UX-5).
  const [loaded, setLoaded] = useState(false);
  useEffect(() => (setIdx(0), setTries(0), setLoaded(false)), [domain, hidden, seed]);
  const cls = `logo${size === "lg" ? " logo-lg" : ""}`;
  const failed = () => {
    const src = sources[idx];
    setIdx(sources.length);
    if (src) logoFailed(src, (k) => (setTries(k), setIdx(0)));
  };
  if (hidden) {
    if (idx < sources.length)
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={tries}
          className={cls}
          src={logoSrc(sources[idx], tries)}
          alt=""
          aria-hidden
          loading="lazy"
          decoding="async"
          // A blank or tiny icon is no logo: the tile instead. So is no logo at all (a 204); a busy answer is asked again.
          onLoad={(e) => e.currentTarget.naturalWidth < 16 && (noLogoAt(sources[idx]), setIdx(sources.length))}
          onError={failed}
        />
      );
    return (
      <span className={`${cls} logo-locked`} aria-hidden>
        <span className="logo-locked-in">
          <IconLock size={size === "lg" ? 18 : 13} />
        </span>
      </span>
    );
  }
  if (idx >= sources.length)
    return (
      <span className={cls} aria-hidden data-co-initials style={{ ...coTint(name), ...tint, borderColor: "transparent" }}>
        {letters === 1 ? companyInitials(name).slice(0, 1) : companyInitials(name)}
      </span>
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={tries}
      className={cls}
      src={logoSrc(sources[idx], tries)}
      alt=""
      loading="lazy"
      decoding="async"
      data-loaded={loaded || undefined}
      onLoad={(e) => (e.currentTarget.naturalWidth < 16 ? (noLogoAt(sources[idx]), setIdx(sources.length)) : setLoaded(true))}
      onError={failed}
    />
  );
}

/* ---------- pills ---------- */

/**
 * A locked fact. It never shows the value. At rest: a small lock and a masked bar. On hover
 * and focus (always, on touch screens): "Unlock · 1 credit". One click or tap spends the credit.
 * `what` names the fact for the tooltip and screen readers ("the role", "this company").
 * `noun` is added to the label where one lock stands for more ("Unlock company"). A tight
 * spot can hide it (.lock-noun). `later`: today's unlocks are used up (credits left), so it reads
 * "Unlocks again tomorrow" and a click does nothing. `broke`: 0 credits, so it reads "Earn a credit
 * to unlock" (the click still runs, to show how to earn one). The same states as the app's Lock.
 */
export function LockPill({
  onUnlock,
  ver,
  what,
  noun,
  busy,
  from,
  later,
  broke,
}: {
  onUnlock: () => void;
  ver?: number;
  what?: string;
  noun?: string;
  busy?: boolean;
  /** Where a fact with no member confirmations came from (Cell.from). */
  from?: "records" | "posting";
  later?: boolean;
  broke?: boolean;
}) {
  const say = later ? "You've used today's unlocks. Unlocks again tomorrow" : broke ? `Earn a credit to unlock ${what ?? "this"}` : `Unlock ${what ?? "this"} for 1 credit`;
  const source = from === "records" ? "From Merlin's own research." : from === "posting" ? "From the job posting." : "";
  return (
    <button
      type="button"
      className={`lock${busy ? " busy" : ""}${later ? " later" : ""}${broke ? " broke" : ""}`}
      title={ver ? `${say}. Confirmed by ${ver} ${ver === 1 ? "member" : "members"}.` : source ? `${say}. ${source}` : say}
      aria-label={busy ? "Unlocking" : say}
      aria-disabled={later || undefined}
      disabled={busy}
      onClick={(e) => (e.stopPropagation(), !later && onUnlock())}
    >
      {/* At rest the price shows too (never on hover alone). */}
      <span className="lock-rest" aria-hidden>
        <IconLock />
        {later ? <span className="lock-mask" /> : broke ? <span className="lock-price">Earn a credit</span> : <span className="lock-price" data-spend="1 credit">1 credit</span>}
      </span>
      <span className="lock-cta" aria-hidden>
        <IconLock />
        {later ? (
          <span>Unlocks again tomorrow</span>
        ) : broke && !busy ? (
          <span>Earn a credit to unlock</span>
        ) : (
          <>
            <span>
              {busy ? "Unlocking" : "Unlock"}
              {!busy && noun && <span className="lock-noun"> {noun}</span>}
            </span>
            {!busy && (
              <span className="lock-cost">
                · <span data-spend="1 credit">1 credit</span>
              </span>
            )}
          </>
        )}
      </span>
    </button>
  );
}

/**
 * A missing fact. Adding it earns 1 credit, or `earn` credits (no badge once today's earning cap is reached).
 * `what` names the fact for screen readers ("the HQ"): "Add the HQ. Earns 1 credit."
 */
export function AddPill({ onAdd, label = "Add", earn = true, what }: { onAdd: () => void; label?: string; earn?: boolean | number; what?: string }) {
  const n = earn === true ? 1 : earn || 0;
  return (
    <button type="button" className="add" aria-label={what ? `Add ${what}.${n ? ` Earns ${n} ${n === 1 ? "credit" : "credits"}.` : ""}` : undefined} onClick={(e) => (e.stopPropagation(), onAdd())}>
      + {label}
      {n > 0 && <span className="plus1">+{n}</span>}
    </button>
  );
}

/* ---------- brand ---------- */

/**
 * The Merlin logo: the Revenue Nomad mark, MERLIN, and REVENUE NOMAD set under it. "wordmark" and
 * "lockup" are the same logo (kept as two names for the places that use them), "mark" is the square
 * icon (the tightest phone bar). `dark` is the all-white version for pine. `size` is the CSS height.
 */
const BRAND_RATIO = { wordmark: 811 / 240, lockup: 811 / 240, mark: 1 } as const;
export function Brand({ dark, size = 28, kind = "wordmark", className, lazy }: { dark?: boolean; size?: number; kind?: keyof typeof BRAND_RATIO; className?: string; lazy?: boolean }) {
  const src = kind === "mark" ? "/brand/merlin-icon-512.png" : `/brand/merlin-${kind}${dark ? "-on-dark" : ""}.png`;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={className}
      src={src}
      alt="Merlin by Revenue Nomad"
      width={Math.round(size * BRAND_RATIO[kind])}
      height={size}
      // `lazy`: far down a long page (the landing's footer), so it loads when the visitor gets near it.
      loading={lazy ? "lazy" : undefined}
      decoding={lazy ? "async" : undefined}
      style={{ height: size, width: "auto", display: "block" }}
    />
  );
}

/* ---------- icons (16px, stroke = currentColor) ---------- */

const svg = (d: ReactNode, size = 14) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);
export const IconLock = ({ size = 12 }: { size?: number }) => svg(<><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>, size);
export const IconSearch = ({ size = 16 }: { size?: number }) => svg(<><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>, size);
export const IconX = ({ size = 16 }: { size?: number }) => svg(<path d="M18 6 6 18M6 6l12 12" />, size);
export const IconCheck = ({ size = 14 }: { size?: number }) => svg(<path d="m5 12 5 5L20 7" />, size);
export const IconPlus = ({ size = 14 }: { size?: number }) => svg(<path d="M12 5v14M5 12h14" />, size);
export const IconFilter = ({ size = 16 }: { size?: number }) => svg(<path d="M3 5h18l-7 8v6l-4 2v-8z" />, size);
export const IconChevron = ({ size = 14, dir = "down" }: { size?: number; dir?: "down" | "right" | "left" | "up" }) =>
  svg(<path d={{ down: "m6 9 6 6 6-6", right: "m9 6 6 6-6 6", left: "m15 6-6 6 6 6", up: "m6 15 6-6 6 6" }[dir]} />, size);
export const IconStar = ({ size = 16, filled }: { size?: number; filled?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={2} strokeLinejoin="round" aria-hidden>
    <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z" />
  </svg>
);
export const IconLink = ({ size = 14 }: { size?: number }) => svg(<><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1" /><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" /></>, size);
export const IconUsers = ({ size = 14 }: { size?: number }) => svg(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6" /></>, size);
export const IconBriefcase = ({ size = 14 }: { size?: number }) => svg(<><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" /></>, size);
export const IconBuilding = ({ size = 14 }: { size?: number }) =>
  svg(<><path d="M5 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16" /><path d="M15 10h3a1 1 0 0 1 1 1v10" /><path d="M3 21h18" /><path d="M9 8h2M9 12h2M9 16h2" /></>, size);
export const IconCoin =({ size = 14 }: { size?: number }) => svg(<><circle cx="12" cy="12" r="9" /><path d="M12 7v10M9 9.5c0-1 1.3-1.8 3-1.8s3 .8 3 1.8-1.3 1.6-3 2-3 1-3 2 1.3 1.8 3 1.8 3-.8 3-1.8" /></>, size);
export const IconMenu = ({ size = 18 }: { size?: number }) => svg(<path d="M4 7h16M4 12h16M4 17h16" />, size);
export const IconExternal = ({ size = 12 }: { size?: number }) => svg(<><path d="M14 4h6v6" /><path d="M20 4 10 14" /><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" /></>, size);
export const IconPencil = ({ size = 12 }: { size?: number }) => svg(<><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></>, size);

/**
 * The server's answer to an unlock of something this member can already see: unlocked on another
 * device or tab since this page last downloaded the table (lib/table.ts). Nothing went wrong.
 */
export const alreadyOpen = (msg: string) => /^Nothing here is locked, so no credit was spent|^You can already see (?:who this is|all of these)/.test(msg);
/** A sign-in link (?k=) that was used or expired, opened where the member is signed in already (app/Root.tsx). */
export const SIGNED_IN_LINK_USED = "That sign-in link was used or expired. You're still signed in here.";
/** What the member reads then, as the table comes back with it open. */
export const ALREADY_OPEN = "That's already unlocked for you, maybe on another device, so no credit was spent. It's showing now.";
/**
 * A refusal that is not a mistake: a limit (today's unlocks are used up) or something already
 * unlocked elsewhere (alreadyOpen). A calm notice, never a red toast.
 */
export const calmRefusal = (msg: string) =>
  /^An email or phone is \d+ credits now|^You've unlocked \d+ facts today|^You've reached today's unlock limit|^You can unlock \d+ more today/.test(msg) || alreadyOpen(msg) || msg === ALREADY_OPEN;
