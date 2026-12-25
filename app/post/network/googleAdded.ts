/**
 * What Google added, counted one way for every screen that says it (fresh-eyes google-what-changed-1): Home's
 * network step, Settings › Connections' Google card, Warm Paths' source line and My Network's summary. Four screens
 * gave four numbers for the same result (8 warm paths, 3, 2, 0); now each reads these counts and these words.
 *
 *   people     people Google found at companies on Merlin (the ones it keeps, plus those counted past PEOPLE_MAX),
 *              never one the member set aside or hid
 *   companies  those companies, the ones Merlin did not set aside (a vendor, a recruiter, an investor)
 *   fit        of those companies, the ones in the member's ideal client (NetCompanyView.fit), or null with no
 *              ideal client set
 *
 * Pure: no React, no I/O, so the checks read it directly (scripts/test-fresh-a.mts).
 */
import type { NetworkView } from "@/lib/google/types";

export interface KnownCounts {
  people: number;
  companies: number;
  /** Null: no ideal client to fit, so nothing is said about fit. */
  fit: number | null;
}

/** What Google added, from the member's own network view; null before it is read or without Google connected. */
export function googleAdded(v: Pick<NetworkView, "companies" | "google"> | null | undefined): KnownCounts | null {
  if (!v || !v.google) return null;
  const cos = v.companies.filter((c) => !c.set);
  const people = cos.reduce((n, c) => n + c.people.filter((p) => !p.hidden).length + (c.more ?? 0), 0);
  const any = cos.some((c) => c.fit != null);
  return { people, companies: cos.length, fit: any ? cos.filter((c) => c.fit === true).length : null };
}

const num = (n: number) => n.toLocaleString("en-US");

/** "8 people you know at 8 companies on Merlin. 2 of those companies fit you." The one sentence for these counts. */
export function knownWords(n: KnownCounts): string {
  const p = `${num(n.people)} ${n.people === 1 ? "person" : "people"} you know`;
  if (!n.companies) return `${p}. None of them is at a company on Merlin yet.`;
  const at = `${p} at ${num(n.companies)} ${n.companies === 1 ? "company" : "companies"} on Merlin.`;
  if (n.fit == null) return at;
  if (!n.fit) return `${at} None of ${n.companies === 1 ? "it fits" : "those companies fits"} your ideal client yet.`;
  if (n.companies === 1) return `${at} It fits you.`;
  return `${at} ${num(n.fit)} of those companies ${n.fit === 1 ? "fits" : "fit"} you.`;
}

/** "Google added 8 people you know at 8 companies on Merlin. 2 of those companies fit you." */
export function googleAddedWords(n: KnownCounts): string {
  if (!n.people) return "Google is connected, and nobody in your contacts or calendar is at a company on Merlin yet.";
  return `Google added ${knownWords(n)}`;
}

/** Where Google's people come from, in every list and filter: what Merlin reads, never "mail". */
export const GOOGLE_FROM = "your Google contacts and calendar";
/** My Network's filter for them. */
export const GOOGLE_FILTER = "Contacts and calendar";
