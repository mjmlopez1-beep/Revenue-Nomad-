/**
 * The one rule for "hiring now" (owner's outside test, Dec 27, 2026: the public page said companies were hiring where a
 * member's search found none, and roles their board no longer listed read as open).
 *
 *   listedNow       the posting is up: open on file, seen by the last clean scan of its board, not over 180 days old
 *                   unless their board still lists it (lib/openings.ts), and a job, not an open application
 *   roleNow         an open fractional role: listed now, at a direct client or through an intermediary for a client it does
 *                   not name (lib/oppKind.ts countsAsDemand). Lists and counts of roles use this one
 *   companyNow      the company is hiring: listed now, at a direct client only (lib/oppKind.ts companyHiring). Counts and
 *                   lists of companies use this one
 *
 * The server asks it of its own nodes (lib/table.ts liveRole, demandRole, hiringRole), the pages and the connector of the
 * member's records (openRoleNow, companyHiringNow, through app/post/model.ts). Both read the same facts, so the public
 * page, a member's search, Hiring now, the emails and the connector give one answer. A full-time job, a big employer's
 * level name ("Advisory Solution Consultant") and a contract below the bar are kinds (lib/oppKind.ts), so a locked
 * company's role, whose title stays on the server, reads the same everywhere.
 *
 * openOnFile is not this rule: it says a posting is on file and not closed, for what a purchase opens and what is not a
 * seat somebody held. It never means hiring. scripts/test-hiring-truth.mts fails when a file uses it for more than that.
 *
 * Pure: no I/O.
 */
import { companyHiring, countsAsDemand, kindLabel, type OppKind } from "./oppKind";
import { FUNDING_NEW_DAYS } from "./funding/types";
import { evergreenTitle, postingOld } from "./openings";
import type { EngagementRec } from "./tableTypes";

export interface OpenFacts {
  /** On file and not closed. */
  open: boolean;
  /** Its board answered since and did not list it. */
  unseen: boolean;
  /** The day the board gives, else the day Merlin first saw it. */
  day: string | null | undefined;
  /** When the board last listed it. */
  seen: string | null | undefined;
  /** The title, where the reader may see it. A hidden one still has its kind. */
  title: string | null | undefined;
  kind: OppKind | null | undefined;
}

export const listedNow = (x: Omit<OpenFacts, "kind">, nowMs: number): boolean =>
  x.open && !x.unseen && !postingOld(x.day, nowMs, x.seen) && !evergreenTitle(x.title);
export const roleNow = (x: OpenFacts, nowMs: number): boolean => countsAsDemand(x.kind) && listedNow(x, nowMs);
export const companyNow = (x: OpenFacts, nowMs: number): boolean => companyHiring(x.kind) && listedNow(x, nowMs);

/* ---------- a record's own facts ---------- */

type Rec = Pick<EngagementRec, "cells" | "source"> & Partial<Pick<EngagementRec, "opened" | "closed" | "unseen" | "posted" | "lastSeen" | "kind" | "through">>;
const cellV = (c: { s: string; v?: string } | undefined): string | null => (c && c.s === "value" && typeof c.v === "string" && c.v ? c.v : null);

/** A posting on file that has not closed. A role the scan follows is open until it closes; any other by its status. */
export const openOnFile = (e: Rec): boolean => (e.opened ? !e.closed : !e.closed && (e.source === "Demand scan" || cellV(e.cells.status as { s: string; v?: string } | undefined) === "Open role"));
const factsOf = (e: Rec): OpenFacts => ({ open: openOnFile(e), unseen: !!e.unseen, day: e.posted ?? e.opened, seen: e.lastSeen, title: cellV(e.cells.role as { s: string; v?: string } | undefined), kind: e.kind });
export const postingUp = (e: Rec, nowMs = Date.now()): boolean => listedNow(factsOf(e), nowMs);
export const openRoleNow = (e: Rec, nowMs = Date.now()): boolean => roleNow(factsOf(e), nowMs);
export const companyHiringNow = (e: Rec, nowMs = Date.now()): boolean => companyNow(factsOf(e), nowMs);

/** What a posting on file says for its state: open by the one rule, a listed posting that is no fractional opening by its kind, else closed. */
export const roleStateWords = (e: Rec, nowMs = Date.now()): string => (openRoleNow(e, nowMs) ? "Open" : postingUp(e, nowMs) && e.kind ? kindLabel(e.kind, e.through) : "Posting closed");

/**
 * Still news on the day the note is written: the app's own limit for a new raise (FUNDING_NEW_DAYS), for a leader gone,
 * growth and sales hiring too. A month with no day counts from its first. An open role has its own rule (openRoleNow).
 */
export function isNews(day: string | null | undefined, nowMs: number): boolean {
  const m = /^(\d{4}-\d{2})(-\d{2})?/.exec(String(day ?? "").trim());
  const age = m ? Math.floor(nowMs / 86_400_000) - Date.parse(`${m[1]}${m[2] ?? "-01"}T00:00:00Z`) / 86_400_000 : NaN;
  return age >= -1 && age <= FUNDING_NEW_DAYS;
}
