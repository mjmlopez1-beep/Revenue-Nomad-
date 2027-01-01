/**
 * What kind of work an open role is, said wherever the role is shown (owner's outside audit, Dec 30, 2026: a fractional VP of
 * Sales read sales jobs with nothing saying which were fractional): Fractional, Interim, Contract, Advisory or Full-time.
 *
 * The title's own word first ("Interim CRO"), then the type on file (the scan's, or a member's). With neither, nothing is
 * claimed. Lists put fractional and advisory work first, then interim and contract, then full-time (workRank).
 *
 * Pure: no I/O.
 */
import { isFullTimeRole } from "./matchRules";
import type { EngagementRec } from "./tableTypes";

export type RoleWork = "Fractional" | "Advisory" | "Interim" | "Contract" | "Full-time";

const BY_TYPE: Record<string, RoleWork> = { fractional: "Fractional", advisory: "Advisory", interim: "Interim", project: "Contract", "full-time": "Full-time" };

export function roleWork(title: string | null | undefined, type?: string | null): RoleWork | null {
  const t = String(title ?? "");
  if (isFullTimeRole({ title: t, type })) return "Full-time";
  if (/\bfractional\b/i.test(t)) return "Fractional";
  if (/\binterim\b/i.test(t)) return "Interim";
  return BY_TYPE[String(type ?? "").trim().toLowerCase()] ?? null;
}

/** Fractional first, then interim, then a role that doesn't say, then full-time. */
export const workRank = (w: RoleWork | null | undefined): number => (w === "Fractional" || w === "Advisory" ? 0 : w === "Interim" || w === "Contract" ? 1 : w === "Full-time" ? 3 : 2);

type Rec = Pick<EngagementRec, "cells">;
const cellV = (c: { s: string; v?: string } | undefined): string | null => (c && c.s === "value" && typeof c.v === "string" && c.v ? c.v : null);
/** A record's work, by its title where the reader sees it and its type. */
export const workOfRec = (e: Rec): RoleWork | null => roleWork(cellV(e.cells.role as { s: string; v?: string } | undefined), cellV(e.cells.type as { s: string; v?: string } | undefined));
/** Roles in that order, each kind in the order it came. */
export const byWork = <E extends Rec>(xs: readonly E[]): E[] => [...xs].sort((a, b) => workRank(workOfRec(a)) - workRank(workOfRec(b)));

const says = (title: string, w: RoleWork) => new RegExp(`\\b${w.replace("-", "[\\s-]?")}\\b`, "i").test(title);
/** The word to put beside a title, or null when the title says it already or nobody knows. */
export const workBeside = (title: string | null | undefined, w: RoleWork | null | undefined): RoleWork | null => (w && !says(String(title ?? ""), w) ? w : null);

/** A role whose title nobody sees, by its work and its function: "Fractional Sales role", "Contract Sales role". Fractional when the type is not known, as before. */
export const untitledRole = (fn: string | null | undefined, w?: RoleWork | null): string => `${w ?? "Fractional"} ${fn && fn !== "Other" ? `${fn} ` : ""}role`;

/** "an open Fractional CRO role", "a contract Head of Sales role", "a full-time VP Sales role", "an open role". */
export function openRoleSay(title: string | null | undefined, w?: RoleWork | null): string {
  const t = String(title ?? "").trim();
  const beside = workBeside(t, w);
  if (!beside) return t ? `an open ${t} role` : "an open role";
  return `${/^[AI]/.test(beside) ? "an" : "a"} ${beside.toLowerCase()} ${t ? `${t} ` : ""}role`;
}
/** A posted title inside a sentence: "Fractional CRO" reads "fractional CRO", as "a fractional Head of Sales" does (owner, Dec 30, 2026). */
export const titleInLine = (title: string): string => title.replace(/^(Fractional|Interim|Contract|Part[- ]time|Full[- ]time)\b/i, (w) => w.toLowerCase());
/** "a contract Head of Sales", "a fractional CRO" after "is hiring". `an`: the caller's own a or an for a title. */
export function hireSay(title: string, w: RoleWork | null | undefined, an: (t: string) => string): string {
  const beside = workBeside(title, w);
  return beside ? `${/^[AI]/.test(beside) ? "an" : "a"} ${beside.toLowerCase()} ${title}` : `${an(title)} ${titleInLine(title)}`;
}
/** What comes before a title in a line: "Open role", "Fractional role", "New contract role". */
export function roleLabel(title: string | null | undefined, w: RoleWork | null | undefined, fresh = false): string {
  // "3 Sales roles": a team being hired (lib/radar/signals.ts openRolesSteps).
  if (/^\d+ .+ roles$/.test(String(title ?? ""))) return "Open now";
  const beside = workBeside(title, w);
  const word = beside ? beside.toLowerCase() : "open";
  return fresh ? `New ${word} role` : `${word.charAt(0).toUpperCase()}${word.slice(1)} role`;
}
