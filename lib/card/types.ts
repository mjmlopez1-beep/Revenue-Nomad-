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
  url: string;
  logo: CardLogo | null;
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

/** When the morning's companies are out: 13:30 UTC, half an hour after Crystal Ball's run starts (lib/radar). */
const READY_AT_MIN = 13 * 60 + 30;
/** The next 13:30 UTC after `nowMs`, as "2026-12-24T13:30:00Z". */
export function refreshAfter(nowMs: number): string {
  const d = new Date(nowMs);
  let at = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, READY_AT_MIN);
  if (at <= nowMs) at += 86_400_000;
  return new Date(at).toISOString().replace(".000Z", "Z");
}
