/**
 * The card Revenue Nomad shows a Merlin member on its Overview page (RN_CARD, off by default): the shape of the answer to
 * POST /api/v1/integrations/members/card. The shape is promised to the partner that draws it: a field is never renamed or
 * taken away here without them, and a new one may be added (they ignore what they don't know).
 */
export interface NotMember {
  version: 1;
  member: false;
  join_url: string;
}
export interface CardLogo {
  url: string;
  /** The color to put behind it. */
  background: string;
}
/** The first company, named. */
export interface OpenCompany {
  view: "open";
  url: string;
  logo: CardLogo | null;
  name: string;
  description: string | null;
  facts: string[];
  signal: string;
  /** Always null in this version: who a member knows stays in Merlin. */
  connection: string | null;
}
/** The other two, described and never named. */
export interface DescribedCompany {
  view: "described";
  /** Opens it for this member alone, signed in, until 06:00 UTC the next day (lib/card/pick.ts). */
  url: string;
  /** Always null: a logo beside the words would name the company. */
  logo: null;
  description: string;
  detail: string;
}
export type CardCompany = OpenCompany | DescribedCompany;
export interface MemberCard {
  version: 1;
  member: true;
  /** The UTC day the picks are for, YYYY-MM-DD. */
  day: string;
  /** Ask again after this time (UTC). */
  refresh_after: string;
  today_url: string;
  companies: CardCompany[];
}
export type Card = NotMember | MemberCard;

/** The longest each text may be, in characters. Longer is cut at a word (lib/card/words.ts cutWords). */
export const TEXT = { name: 60, description: 110, fact: 28, signal: 60, detail: 90 } as const;
/** At most this many facts, and this many companies. */
export const FACTS = 4;
export const COMPANIES = 3;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/**
 * When to ask again: an hour from now, or at 00:00 UTC when that comes first, as "2026-12-24T00:00:00Z". An hour, so a company
 * the member set aside is soon off the partner's saved copy too; midnight, since Merlin's day (and Free's free move) ends then.
 */
export function refreshAfter(nowMs: number): string {
  const at = Math.min(nowMs + HOUR, (Math.floor(nowMs / DAY) + 1) * DAY);
  return new Date(at).toISOString().replace(/\.\d+Z$/, "Z");
}
