/**
 * "Add them" for someone the member already sees (owner beta 2026-12-05: "Why doesn't it push the information I
 * can see privately into the next screen so I can accept instead of adding redundant info"). Pure, so the checks
 * read it (scripts/test-add-confirm.mts):
 *
 *   addWhoOf       who the confirm sheet is about, from what the page already shows: their name and title, how
 *                  they relate (Decides is Decision maker), the member's OWN email and profile link for them
 *                  (Google contacts or their own uploaded file, labeled so), else the email their own Clay found
 *                  (owner decision 2026-12-05: private to them until they add it, then a typed fact like any other,
 *                  labeled "Found with your Clay"). Nothing from
 *                  another member's locked data: a record's value counts only once the member sees it, and then
 *                  it is not added again. On Merlin already: only what the record is missing.
 *   confirmRows    one row per fact, each with its checkbox and its "+1".
 *   confirmTotal   what the main button says it earns, by the server's own rules (personModel earnOf, the day's cap).
 *   confirmRequest the actions sent on the tap, and only then: addPerson for someone new, a fill per fact for a
 *                  record on file. The server validates as it always does (cleanValue, the daily cap).
 */
import { earnsOf } from "@/lib/priceWords";
import type { Action, Me, PersonRec } from "@/lib/tableTypes";
import { junkContact } from "@/lib/junkContact";
import { earnOf, type Earn, type EarnAmt } from "./personModel";

/** The facts the sheet offers, in its order. */
export const CONFIRM_FIELDS = ["name", "title", "relationship", "email", "linkedin"] as const;
export type ConfirmField = (typeof CONFIRM_FIELDS)[number];

/** Where a prefilled value came from. `own`: the member's own uploaded contacts file. `page`: what the page shows them. */
export type ConfirmSrc = "google" | "own" | "clay" | "page";

export interface AddWho {
  companyId: string;
  /** The company's name, as the member sees it. */
  company: string;
  /** A company the member added or holds a seat at (no pick-list limit there). */
  own: boolean;
  name: string;
  /** Their record on Merlin, when there is one: the sheet then adds only what it is missing. */
  recordId: string | null;
  /** The record's empty facts (a record only). */
  missing: ConfirmField[];
  /** The seat they fit, when the page knows it. */
  engagementId: string | null;
  /** Prefills, each with where it came from. */
  pre: Partial<Record<Exclude<ConfirmField, "name">, { v: string; src: ConfirmSrc }>>;
  /**
   * Someone from the member's own import with no record who reads as made up (lib/junkContact.ts: a Testcontact, an
   * example.com email): nothing about them earns, and the pages offer no "Add them" for them. They stay the member's own.
   */
  junk?: true;
}

export interface AddWhoIn {
  companyId: string;
  company: string;
  own?: boolean;
  name: string | null;
  title?: string | null;
  /** The record's relationship, where the member sees it. */
  rel?: string | null;
  /** The page's tags for them (CompanyPeople PathPerson tags): decides, top, hiring. */
  tags?: readonly string[];
  /** The member's own contact for them (KnownPersonView): their title, email and profile link as their own sources gave them. */
  known?: { title?: string | null; email?: string | null; profile?: string | null; src?: readonly string[] } | null;
  /** Their record on Merlin, as the member sees it (its cells are the server's: plan rules applied). */
  rec?: PersonRec | null;
  /** What the member's own Clay found for their email. */
  clayEmail?: string | null;
  engagementId?: string | null;
}


/** The relationship the page already shows: the record's, else Decides (or the top of the company) is Decision maker, the hiring leader is Hiring for the seat. */
export function relOf(rel: string | null | undefined, tags: readonly string[] = []): string | null {
  if (rel?.trim()) return rel.trim();
  if (tags.includes("hiring")) return "Hiring for the seat";
  if (tags.includes("decides") || tags.includes("top")) return "Decision maker";
  return null;
}

/** Who the confirm sheet is about, or null with no name to add them by (the caller opens the plain form). */
export function addWhoOf(x: AddWhoIn): AddWho | null {
  const rec = x.rec ?? null;
  const recName = rec?.cells.name?.s === "value" ? rec.cells.name.v : null;
  // A record whose name the member doesn't see: nothing to confirm here (its name opens with an unlock).
  if (rec && !recName) return null;
  const name = (recName ?? x.name ?? "").trim();
  if (!name) return null;
  const k = x.known ?? null;
  const ownSrc: ConfirmSrc = k?.src?.includes("google") ? "google" : "own";
  const missing: ConfirmField[] = rec ? CONFIRM_FIELDS.filter((f) => f !== "name" && rec.cells[f]?.s === "empty") : [...CONFIRM_FIELDS];
  const pre: AddWho["pre"] = {};
  const put = (f: Exclude<ConfirmField, "name">, v: string | null | undefined, src: ConfirmSrc) => {
    if (v?.trim() && missing.includes(f) && !pre[f]) pre[f] = { v: v.trim(), src };
  };
  put("title", k?.title, ownSrc);
  // A title the page shows (never a record's: on a record a title shown is not missing).
  if (!rec) put("title", x.title, "page");
  put("relationship", relOf(rec?.cells.relationship?.s === "value" ? rec.cells.relationship.v : x.rel, x.tags), "page");
  // The member's own: their Google contacts or their own uploaded file first, else what their own Clay found (private to
  // them until this tap). Never another member's.
  put("email", k?.email, ownSrc);
  put("email", x.clayEmail, "clay");
  put("linkedin", k?.profile, ownSrc);
  const junk = !rec && junkContact({ name, email: k?.email ?? null });
  return {
    companyId: x.companyId,
    company: x.company,
    own: !!x.own,
    name,
    recordId: rec?.id ?? null,
    missing,
    engagementId: x.engagementId ?? null,
    pre,
    ...(junk ? { junk: true as const } : {}),
  };
}

export interface ConfirmRow {
  field: ConfirmField;
  /** The value as it stands (editable). */
  v: string;
  on: boolean;
  src: ConfirmSrc | null;
  /** The name of someone new: always added (it is what the rest hangs on). */
  fixed?: boolean;
}

/** The sheet's rows as it opens: each prefill checked, every other offered fact empty and unchecked. */
export function confirmRows(w: AddWho): ConfirmRow[] {
  const rows: ConfirmRow[] = [];
  if (!w.recordId) rows.push({ field: "name", v: w.name, on: true, src: "page", fixed: true });
  for (const f of CONFIRM_FIELDS) {
    if (f === "name" || !w.missing.includes(f)) continue;
    const p = w.pre[f];
    rows.push({ field: f, v: p?.v ?? "", on: !!p, src: p?.src ?? null });
  }
  return rows;
}

/** The rows that will be sent: checked and not blank. */
export const sentRows = (rows: readonly ConfirmRow[]) => rows.filter((r) => r.on && r.v.trim());

export type ConfirmMe = Pick<Me, "earned24h" | "earnCap" | "earnResetsAt" | "sellEarnLeft" | "waitCos">;

/** What one row earns now (personModel earnOf), or null when nothing today. */
export const rowEarn = (me: ConfirmMe, w: AddWho, field: ConfirmField): Earn | null => (w.junk ? null : earnOf(me, { entity: "contact", field, companyId: w.companyId, own: w.own }));

/** What the main button says: how many facts, and how many credits they earn today (never past the day's cap). */
export function confirmTotal(me: ConfirmMe, w: AddWho, rows: readonly ConfirmRow[]): { n: number; credits: number; later: boolean; room: number } {
  const sent = sentRows(rows);
  const room = me.earnResetsAt ? 0 : Math.max(0, me.earnCap - me.earned24h);
  const earning = sent.reduce((n, r) => n + (rowEarn(me, w, r.field) !== null ? earnsOf(r.field) : 0), 0);
  return { n: sent.length, credits: Math.min(earning, room), later: !!me.waitCos?.includes(w.companyId), room };
}

/** A button's words and what the tap pays, shown as its coin ("Add to Merlin" with "+3 credits"). */
export interface EarnLabel {
  words: string;
  amt: EarnAmt | null;
}

/** The main button: "Add to Merlin" with its coin, "+3 credits" (owner 2026-12-05: the coin carries the reward). */
export function confirmButton(t: { n: number; credits: number; later: boolean }): EarnLabel {
  return { words: "Add to Merlin", amt: t.n && t.credits ? { credits: t.credits, later: t.later } : null };
}


/** Where a prefill came from, in the member's words. */
export const SRC_WORDS: Record<ConfirmSrc, string> = { google: "From your Google contacts", own: "From your own contacts", clay: "Found with your Clay", page: "" };

/**
 * The actions the tap sends: someone new is one addPerson (the server merges a name already on file); a record on
 * file gets one fill per fact. Only the rows the member left ticked.
 */
export function confirmRequest(w: AddWho, rows: readonly ConfirmRow[]): { actions: Action[] } | { error: string; field: ConfirmField } {
  const sent = sentRows(rows);
  if (!w.recordId) {
    const person: Record<string, string> = { name: w.name };
    for (const r of sent) person[r.field] = r.field === "name" ? r.v.trim() || w.name : r.v.trim();
    return { actions: [{ type: "addPerson", companyId: w.companyId, engagementId: w.engagementId, person }] };
  }
  return { actions: sent.filter((r) => r.field !== "name" && w.missing.includes(r.field)).map((r) => ({ type: "fill", entity: "contact", id: w.recordId!, field: r.field, value: r.v.trim() }) as Action) };
}

/**
 * The "Add them" button, from the same total the sheet opens with (its ticked defaults, capped by what the member can
 * still earn today), so the two never drift: "Add them" with a "+4 credits" coin, or "Add them to Merlin" when nothing
 * earns today.
 */
export function addThemLabel(me: ConfirmMe, w: AddWho): EarnLabel {
  const t = confirmTotal(me, w, confirmRows(w));
  if (!t.credits) return { words: "Add them to Merlin", amt: null };
  return { words: "Add them", amt: { credits: t.credits, later: t.later } };
}

/** The button's words for someone the page shows, or null with no name to add them by (the caller keeps its own words). */
export const addThemWords = (me: ConfirmMe, x: AddWhoIn): EarnLabel | null => {
  const w = addWhoOf(x);
  return w ? addThemLabel(me, w) : null;
};

/**
 * One tap from the box that shows what the member's own Clay found, for someone with no record on Merlin yet (owner
 * decision 2026-12-05): their name and that email, nothing else, through the same request and total as the sheet.
 * Null when there is no Clay email to add.
 */
export function clayQuickAdd(me: ConfirmMe, w: AddWho): { actions: Action[]; credits: number; later: boolean; label: EarnLabel } | null {
  if (w.recordId || w.pre.email?.src !== "clay") return null;
  const rows = confirmRows(w).map((r) => (r.field === "name" || r.field === "email" ? r : { ...r, on: false }));
  const req = confirmRequest(w, rows);
  if (!("actions" in req)) return null;
  const t = confirmTotal(me, w, rows);
  return { actions: req.actions, credits: t.credits, later: t.later, label: confirmButton(t) };
}

/** The toast after an add: "Added. +1 credit". */
export const addedWords = (credits: number, later: boolean) => (credits ? (later ? `Added. ${credits === 1 ? "It earns 1 credit" : `They earn ${credits} credits`} once it's checked.` : `Added. +${credits} ${credits === 1 ? "credit" : "credits"}`) : "Added to Merlin.");
