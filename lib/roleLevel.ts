/**
 * An open role's level against a fractional leader's own (owner request, Dec 21, 2026: an outside stress test found a
 * new fractional VP of Sales shown Account Executive, Sales Executive and field sales consultant openings as their best
 * three). Every open role in the member's function is one of three things:
 *
 *   lead      a leadership opening: a fractional, interim, head, VP, director, CXO or chief-level title, or a fractional
 *             or interim leader with no level named ("Fractional Sales Leader", "Interim Marketing")
 *   support   an individual contributor or first-line hire in the function: AE, SDR, BDR, rep, executive, consultant,
 *             manager, specialist, analyst, engineer and the like. A supporting signal that the function is growing,
 *             never an "open role in your ideal client" or a flagship opportunity on its own
 *   expired   the posting may be closed: closed, or not seen in the latest scan (EngagementRec.unseen), the scan's own
 *             staleness rules, listed for more than 180 days, or an open application that is no job (lib/openings.ts)
 *
 * The level reads the title the same way for every function (sales, marketing, RevOps, customer success, finance,
 * technology, people, operations, product): ROLE_LEVEL_TABLE in scripts/test-first-three.mts holds the patterns checked.
 * A title that says nothing either way (no title, "Sales") is null: never counted as leadership.
 *
 * Where the role is: a title that names a place outside the member's chosen countries ("Sales Executive, UK&I",
 * "Fractional VP Sales, EMEA") is not an opening for them (roleGeoOk). A title that names no place leaves it to the
 * company's HQ, which the ideal client already checks.
 *
 * Pure: no I/O, relative imports only. lib/moves.ts re-exports RECRUITER_ROLE and openRoleSeat from here.
 */
import type { EngagementRec } from "./tableTypes";
import { TEACHING_WORK, juniorPay, seniorityOf } from "./seniority";
import { evergreenTitle, postingOld } from "./openings";

export type RoleLevel = "lead" | "support";
export type RoleClass = RoleLevel | "expired";

const cellV = (c: { s: string; v?: string } | undefined): string | null => (c && c.s === "value" && typeof c.v === "string" && c.v ? c.v : null);

/** A recruiter, sourcer or talent acquisition title: a posting to hire for a company, not a fractional GTM seat. */
export const RECRUITER_ROLE = /\b(recruit(er|ing)?|sourcer|talent acquisition|talent partner)\b/i;
/** An open role nobody holds yet (app/post/model.ts isOpenRole, kept the same). */
export const openRoleSeat = (e: EngagementRec) => (e.opened ? !e.closed : !e.closed && (e.source === "Demand scan" || cellV(e.cells.status) === "Open role"));


/** Individual contributor and first-line titles, in every function. Checked before the arrangement words, so "Fractional Account Executive" is support. */
const SUPPORT =
  /\b(?:account executives?|aes?|sdrs?|bdrs?|adrs?|sales development|business development rep\w*|reps?|representatives?|(?<!(?:fractional|interim|part[\s-]time|chief|c-level)\s)executives?|consultants?|specialists?|coordinators?|analysts?|associates?|assistants?|managers?|engineers?|developers?|programmers?|designers?|writers?|copywriters?|editors?|marketers?|recruiters?|sourcers?|accountants?|bookkeepers?|admins?|administrators?|csms?|closers?|setters?|agents?|interns?|generalists?|officers?|technicians?|strategists?|partners? manager|account manager|success manager|ambassadors?|evangelists?|scientists?|architects?)\b/i;
/** Leaders named without a level: a fractional, interim or part-time seat, a leader, a general manager. */
const LEAD_WORDS = /\b(?:fractional|interim|part[\s-]time|leader|leadership|general manager|gm|cxo)\b/i;
/** "Assistant Director", "Associate VP": a level below. */
const UNDER = /\b(?:assistant|associate|asst\.?|assoc\.?|deputy)\s+(?:to\s+)?(?:director|controller|comptroller|vp|vice[\s-]president|head|general counsel)\b/i;

/**
 * The level a title shows, or null when it shows none. `type`: the seat's type, for a role posted with no title
 * (an untitled Fractional or Interim posting is a leadership seat, as the scan files it).
 */
export function roleLevel(title: string | null | undefined, type?: string | null): RoleLevel | null {
  const t = String(title ?? "").replace(/[()[\]]/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return type && /^(fractional|interim)$/i.test(type.trim()) ? "lead" : null;
  if (UNDER.test(t) || TEACHING_WORK.test(t)) return "support";
  const s = seniorityOf(t);
  if (s === "C-level" || s === "VP" || s === "Head" || s === "Director") return "lead";
  if (/\bmanaging director\b|\bgeneral manager\b/i.test(t)) return "lead";
  if (SUPPORT.test(t)) return "support";
  if (LEAD_WORDS.test(t)) return "lead";
  if (s) return "support";
  return null;
}

/* ---------- where a role is ---------- */

const US = ["United States"];
const CANADA = ["Canada"];
const UKI = ["United Kingdom", "Ireland"];
const EUROPE = [
  ...UKI, "Germany", "France", "Spain", "Italy", "Netherlands", "Belgium", "Luxembourg", "Switzerland", "Austria", "Sweden", "Norway", "Denmark",
  "Finland", "Iceland", "Poland", "Portugal", "Czech Republic", "Czechia", "Romania", "Hungary", "Greece", "Estonia", "Latvia", "Lithuania", "Croatia",
  "Slovakia", "Slovenia", "Bulgaria", "Serbia", "Ukraine", "Cyprus", "Malta",
];
const MIDEAST = ["United Arab Emirates", "Saudi Arabia", "Israel", "Qatar", "Bahrain", "Kuwait", "Oman", "Jordan", "Egypt", "Turkey"];
const AFRICA = ["South Africa", "Nigeria", "Kenya", "Egypt", "Morocco", "Ghana"];
const APAC = ["Australia", "New Zealand", "Singapore", "India", "Japan", "China", "Hong Kong", "South Korea", "Korea", "Taiwan", "Philippines", "Indonesia", "Malaysia", "Thailand", "Vietnam", "Pakistan"];
const LATAM = ["Mexico", "Brazil", "Argentina", "Colombia", "Chile", "Peru", "Uruguay", "Costa Rica", "Ecuador", "Venezuela"];

/** Place words a title can carry, each with the countries it covers. Case-sensitive entries are the short codes. */
const PLACES: { re: RegExp; label: string; countries: readonly string[] }[] = [
  { re: /\b(?:U\.S\.A?\.?|USA|US)(?![a-z])/, label: "US", countries: US },
  { re: /\bunited states\b|\bamerica\b(?!s)/i, label: "US", countries: US },
  { re: /\bnorth america\b|\bNAM\b|\bNORAM\b/i, label: "North America", countries: [...US, ...CANADA, "Mexico"] },
  { re: /\bAMER\b|\bamericas\b/i, label: "Americas", countries: [...US, ...CANADA, ...LATAM] },
  { re: /\bcanada\b|\btoronto\b|\bvancouver\b|\bmontr[eé]al\b|\bcalgary\b|\bottawa\b/i, label: "Canada", countries: CANADA },
  { re: /\bUK\s?&\s?I\b|\bUKI\b|\bU\.?K\.?(?![a-z])|\bunited kingdom\b|\bbritain\b|\bengland\b|\bscotland\b|\bwales\b|\blondon\b|\bmanchester\b|\bedinburgh\b/i, label: "UK and Ireland", countries: UKI },
  { re: /\bireland\b|\bdublin\b/i, label: "Ireland", countries: ["Ireland"] },
  { re: /\bEMEA\b/i, label: "EMEA", countries: [...EUROPE, ...MIDEAST, ...AFRICA] },
  { re: /\beurope\b|\beuropean\b|\bEU\b|\bDACH\b|\bnordics?\b|\bbenelux\b|\bgermany\b|\bfrance\b|\bspain\b|\bitaly\b|\bnetherlands\b|\bberlin\b|\bparis\b|\bamsterdam\b|\bmunich\b|\bmadrid\b|\bstockholm\b/i, label: "Europe", countries: EUROPE },
  { re: /\bAPAC\b|\bAPJ\b|\bANZ\b|\basia\b|\baustralia\b|\bsydney\b|\bmelbourne\b|\bnew zealand\b|\bsingapore\b|\bindia\b|\bbangalore\b|\bbengaluru\b|\bjapan\b|\btokyo\b|\bhong kong\b/i, label: "Asia Pacific", countries: APAC },
  { re: /\bLATAM\b|\blatin america\b|\bbrazil\b|\bmexico\b|\bargentina\b|\bcolombia\b|\bs[aã]o paulo\b/i, label: "Latin America", countries: LATAM },
  { re: /\bmiddle east\b|\bMENA\b|\bGCC\b|\bdubai\b|\bUAE\b|\bisrael\b|\btel aviv\b|\bsaudi\b|\briyadh\b/i, label: "Middle East", countries: MIDEAST },
  { re: /\bafrica\b|\blagos\b|\bnairobi\b|\bcape town\b|\bjohannesburg\b/i, label: "Africa", countries: AFRICA },
];

/** The places a title names (none: it names no place). */
export function rolePlaces(title: string | null | undefined): { label: string; countries: readonly string[] }[] {
  const t = String(title ?? "");
  if (!t.trim()) return [];
  const out: { label: string; countries: readonly string[] }[] = [];
  for (const p of PLACES) if (p.re.test(t) && !out.some((o) => o.label === p.label)) out.push({ label: p.label, countries: p.countries });
  return out;
}

/** The role can be for this member: the member chose no country, the title names no place, or a place it names covers one of theirs. */
export function roleGeoOk(title: string | null | undefined, countries: readonly string[] | null | undefined): boolean {
  const want = (countries ?? []).map((c) => c.trim().toLowerCase()).filter(Boolean);
  if (!want.length) return true;
  const places = rolePlaces(title);
  if (!places.length) return true;
  return places.some((p) => p.countries.some((c) => want.includes(c.toLowerCase())));
}

/* ---------- an open role as the member reads it ---------- */

/**
 * The posting may be closed, by the scan's own staleness rules: its posting came down (closed), or a clean scan of its
 * board ran since it was last seen and did not list it (EngagementRec.unseen, "Not seen in the last scan"). Listed for more
 * than OPEN_DAYS and not seen lately, or an open application rather than a job (lib/openings.ts): on file, and no sign of
 * hiring now.
 */
export function roleExpired(e: Pick<EngagementRec, "closed" | "unseen"> & Partial<Pick<EngagementRec, "posted" | "opened" | "lastSeen" | "cells">>, nowMs: number): boolean {
  return !!e.closed || !!e.unseen || postingOld(e.posted ?? e.opened, nowMs, e.lastSeen) || evergreenTitle(cellV(e.cells?.role));
}

/** The role's class for a member: expired first, then its level (null when the title says neither). */
export function roleClass(e: Pick<EngagementRec, "cells" | "closed" | "unseen"> & Partial<Pick<EngagementRec, "posted" | "opened" | "lastSeen">>, nowMs: number): RoleClass | null {
  if (roleExpired(e, nowMs)) return "expired";
  return roleLevel(cellV(e.cells.role), cellV(e.cells.type));
}

/**
 * A leadership opening for this member: a lead-level title, still listed, and where they work (`countries`: their ideal
 * client's countries). The one test behind every "open role in your function" for a leader: the need on a company's
 * evidence, Today's moves, First win and the hiring counts.
 */
export function isLeadOpening(e: Pick<EngagementRec, "cells" | "closed" | "unseen"> & Partial<Pick<EngagementRec, "posted" | "opened" | "lastSeen">>, nowMs: number, countries?: readonly string[] | null): boolean {
  return roleClass(e, nowMs) === "lead" && roleGeoOk(cellV(e.cells.role), countries);
}
