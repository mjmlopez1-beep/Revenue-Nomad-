/**
 * Companies looking at fractionals (lib/visitors): RN_VISITORS=1 with a DATABASE_URL, in the web process, never while `next build`
 * runs. Off by default: the routes answer 404, and nothing is recorded, looked up or worked out.
 */
import { inWorker } from "../worker/role";

type Env = Record<string, string | undefined>;
/** A member adding their own website: a second switch, off for the first release (revenuenomad.com alone). */
export const visitorSitesOn = (env: Env = process.env): boolean => visitorsOn(env) && env.RN_VISITORS_SITES === "1";
export const visitorsOn = (env: Env = process.env): boolean => env.RN_VISITORS === "1" && !!env.DATABASE_URL && env.NEXT_PHASE !== "phase-production-build" && !inWorker(env);
/**
 * Whether Who's looking is there for a member: they have a place to look at, or can add one. `link`: their Revenue Nomad profile as Merlin
 * has it (State.rnlink). Someone Revenue Nomad has no profile for would open a page they can do nothing on, so there is no tab. An old
 * answer that was let go (lib/rnlink/expire.ts) keeps no `at`: that is not asked, never a no.
 */
export const lookingOpen = (link: { at?: string; found: boolean; imported?: unknown } | null | undefined, canLink: boolean, env: Env = process.env): boolean =>
  visitorsOn(env) && (visitorSitesOn(env) || !!link?.imported || (canLink && !(link?.at && !link.found)));

/** Migration 2100. No column holds an address, a browser, a full page address or a time finer than the day. */
export const schemaVisitors = (): string[] => [
  `CREATE TABLE IF NOT EXISTS visitor_sites (key text PRIMARY KEY, kind text NOT NULL, member text NOT NULL, host text NOT NULL, live boolean NOT NULL DEFAULT true, since timestamptz NOT NULL, heard timestamptz)`,
  `CREATE INDEX IF NOT EXISTS visitor_sites_member_idx ON visitor_sites (member)`,
  // The profiles members linked to Merlin themselves, and whose each is.
  `CREATE TABLE IF NOT EXISTS visitor_pages (key text NOT NULL, slug text NOT NULL, fn text NOT NULL, member text NOT NULL, live boolean NOT NULL DEFAULT true, PRIMARY KEY (key, slug))`,
  // One row: a company looked at this kind of page of this place that day. Never how often, or when.
  `CREATE TABLE IF NOT EXISTS visitor_days (day date NOT NULL, company text NOT NULL, key text NOT NULL, slug text NOT NULL, fn text NOT NULL, page text NOT NULL, PRIMARY KEY (day, company, key, slug, fn, page))`,
  `CREATE INDEX IF NOT EXISTS visitor_days_key_idx ON visitor_days (key, slug, day)`,
  // Every company a visit was named with, how, and the owner's word on it ("right" or "wrong").
  `CREATE TABLE IF NOT EXISTS visitor_named (company text PRIMARY KEY, how text NOT NULL, first date NOT NULL, last date NOT NULL, owner text, marked date)`,
  // "Wrong company?": hidden for that member, and their vote.
  `CREATE TABLE IF NOT EXISTS visitor_wrong (member text NOT NULL, company text NOT NULL, day date NOT NULL, PRIMARY KEY (member, company))`,
  // Who was shown a company (SHOWN_MAX), and told of it.
  `CREATE TABLE IF NOT EXISTS visitor_shown (company text NOT NULL, member text NOT NULL, first date NOT NULL, last date NOT NULL, PRIMARY KEY (company, member))`,
  `CREATE TABLE IF NOT EXISTS visitor_told (member text NOT NULL, company text NOT NULL, day date NOT NULL, PRIMARY KEY (member, company))`,
  // The scorecard: a member who acted on a company they were shown, the day they first did, and never which company.
  `CREATE TABLE IF NOT EXISTS visitor_acted (member text PRIMARY KEY, day date NOT NULL)`,
  // Everyone together: visits, why a visit named no company, lookups and credits. Never whose.
  `CREATE TABLE IF NOT EXISTS visitor_counts (day date NOT NULL, what text NOT NULL, n int NOT NULL, PRIMARY KEY (day, what))`,
  // What kind of network a public number is ("AS64500"). Nothing here says who came from it.
  `CREATE TABLE IF NOT EXISTS visitor_networks (asn text PRIMARY KEY, kind text, site text, day date NOT NULL)`,
];
