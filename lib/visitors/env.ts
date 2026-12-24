/**
 * Companies looking at fractionals (lib/visitors): RN_VISITORS=1 with a DATABASE_URL, in the web process, never while `next build`
 * runs. Off by default: the routes answer 404, and nothing is recorded, looked up or worked out.
 */
import { inWorker } from "../worker/role";

type Env = Record<string, string | undefined>;
/** A member adding their own website: a second switch, off for the first release (revenuenomad.com alone). */
export const visitorSitesOn = (env: Env = process.env): boolean => visitorsOn(env) && env.RN_VISITORS_SITES === "1";
export const visitorsOn = (env: Env = process.env): boolean => env.RN_VISITORS === "1" && !!env.DATABASE_URL && env.NEXT_PHASE !== "phase-production-build" && !inWorker(env);

/** Migration 2100. No column holds an address, a browser, a full page address or a time finer than the day. */
export const schemaVisitors = (): string[] => [
  `CREATE TABLE IF NOT EXISTS visitor_sites (key text PRIMARY KEY, kind text NOT NULL, member text NOT NULL, host text NOT NULL, live boolean NOT NULL DEFAULT true, since timestamptz NOT NULL, heard timestamptz)`,
  `CREATE INDEX IF NOT EXISTS visitor_sites_member_idx ON visitor_sites (member)`,
  `CREATE TABLE IF NOT EXISTS visitor_pages (key text NOT NULL, slug text NOT NULL, fn text NOT NULL, live boolean NOT NULL DEFAULT true, PRIMARY KEY (key, slug))`,
  `CREATE TABLE IF NOT EXISTS visitor_days (day date NOT NULL, company text NOT NULL, key text NOT NULL, slug text NOT NULL, fn text NOT NULL, page text NOT NULL, n int NOT NULL, PRIMARY KEY (day, company, key, slug, fn, page))`,
  `CREATE INDEX IF NOT EXISTS visitor_days_key_idx ON visitor_days (key, slug, day)`,
  `CREATE TABLE IF NOT EXISTS visitor_wrong (member text NOT NULL, company text NOT NULL, day date NOT NULL, PRIMARY KEY (member, company))`,
  `CREATE TABLE IF NOT EXISTS visitor_told (member text NOT NULL, company text NOT NULL, day date NOT NULL, PRIMARY KEY (member, company))`,
  // The scorecard, everyone together: visits, why a visit named no company, lookups and credits. Never whose.
  `CREATE TABLE IF NOT EXISTS visitor_counts (day date NOT NULL, what text NOT NULL, n int NOT NULL, PRIMARY KEY (day, what))`,
];
