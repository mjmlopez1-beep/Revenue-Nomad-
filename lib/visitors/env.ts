/**
 * Companies looking at fractionals (lib/visitors): RN_VISITORS=1 with a DATABASE_URL, in the web process, never while `next build`
 * runs, and only once the Privacy Policy that names it is in force (lib/policy/visitors.ts). Off by default: the routes answer 404, and
 * nothing is recorded, looked up or worked out.
 */
import { visitorsInForce } from "../policy/visitors";
import { inWorker } from "../worker/role";

type Env = Record<string, string | undefined>;
/** A member adding their own website: a second switch, off for the first release (revenuenomad.com alone). */
export const visitorSitesOn = (env: Env = process.env): boolean => visitorsOn(env) && env.RN_VISITORS_SITES === "1";
/** Merlin's own public pages too, for the owner alone (store.ts noteSelf): RN_VISITORS_SELF=1 beside RN_VISITORS=1. Off by default. */
export const selfOn = (env: Env = process.env): boolean => visitorsOn(env) && env.RN_VISITORS_SELF === "1";
/** Days Home keeps quiet after Not now on the first card (HomeLook.tsx). On the later ones it is for good (home.ts mayOffer). */
export const LOOK_LATER_DAYS = 30;
/**
 * The new Who's looking page, its set-up with three places and its card on Home (app/post/ui3/look2): RN_LOOK2=1 beside RN_VISITORS=1. Off by
 * default, and any other value is off: every answer and page is then as it was.
 */
export const look2On = (env: Env = process.env): boolean => visitorsOn(env) && env.RN_LOOK2 === "1";
/**
 * Who's looking on Home (one card, HomeLook.tsx), "Fits your ideal client", the visits counted by day, leads and visits to the member's
 * own Proof page (RN_CASE_PAGES): RN_LOOK_HOME=1 beside RN_LOOK2=1. Off by default, and any other value is off: nothing new is kept, shown or sent.
 */
export const lookHomeOn = (env: Env = process.env): boolean => look2On(env) && env.RN_LOOK_HOME === "1";
/**
 * The new way to put Merlin on a member's own website, and its live page (app/post/ui3/look2/site): RN_LOOK_SITE beside RN_LOOK_HOME=1 and
 * RN_VISITORS_SITES=1. "1" is for everyone, "owner" for the owner and the test members the owner made. Off by default, and any other value is off:
 * nothing new is read, kept or shown, and the script a website loads is as it was. It also waits for the Privacy Policy, member by member (siteFor.ts).
 */
export const lookSiteEnv = (env: Env = process.env): "1" | "owner" | null => (lookHomeOn(env) && visitorSitesOn(env) && (env.RN_LOOK_SITE === "1" || env.RN_LOOK_SITE === "owner") ? env.RN_LOOK_SITE : null);
/**
 * What a member may see of it: nothing at all until revenuenomad.com's line was first heard from (State.flags.siteHeard, set once by
 * store.ts), since the line can only be added after the switch is on. Members who add their own website (RN_VISITORS_SITES) have a line without it.
 */
export const visitorsSeen = (s: { flags?: { siteHeard?: boolean } }, env: Env = process.env): boolean => visitorsOn(env) && (visitorSitesOn(env) || s.flags?.siteHeard === true);
export const visitorsOn = (env: Env = process.env): boolean => env.RN_VISITORS === "1" && !!env.DATABASE_URL && env.NEXT_PHASE !== "phase-production-build" && !inWorker(env) && (visitorsInForce() || aheadOfPolicy(env));
/** A suite's way round the policy: RN_VISITORS_POLICY=draft, with a database on this very machine. Nobody's real visits are ever in one. */
export const aheadOfPolicy = (env: Env): boolean => {
  if (env.RN_VISITORS_POLICY !== "draft") return false;
  try {
    const u = new URL(env.DATABASE_URL!);
    return /^postgres(ql)?:$/.test(u.protocol) && ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) && !u.searchParams.has("host");
  } catch {
    return false;
  }
};
/**
 * Whether Who's looking is there for a member: they have a place to look at, or can add one. `link`: their Revenue Nomad profile as Merlin
 * has it (State.rnlink). Someone Revenue Nomad has no profile for would open a page they can do nothing on, so there is no tab. An old
 * answer that was let go (lib/rnlink/expire.ts) keeps no `at`: that is not asked, never a no.
 * With the new page (look2On) they can create one from it, so their tab stays.
 */
export const lookingOpen = (link: { at?: string; found: boolean; imported?: unknown } | null | undefined, canLink: boolean, env: Env = process.env): boolean =>
  visitorsOn(env) && (visitorSitesOn(env) || !!link?.imported || (canLink && (look2On(env) || !(link?.at && !link.found))));

/** Migration 2100. No column holds an address, a browser, a full page address or, once 2101 has run, a time finer than the day. */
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

/** Migration 2102: what a plan holds. */
export const schemaVisitorsPlans = (): string[] => [
  // One row: this member was given this company's name, and it counts in this month. `last`: the latest day it looked.
  `CREATE TABLE IF NOT EXISTS visitor_names (member text NOT NULL, company text NOT NULL, month date NOT NULL, last date NOT NULL, PRIMARY KEY (member, company, month))`,
  // Credits the visits to a member's places used in a month. Never on which company.
  `CREATE TABLE IF NOT EXISTS visitor_spent (member text NOT NULL, month date NOT NULL, n int NOT NULL, PRIMARY KEY (member, month))`,
];

/** Migration 2103: companies at Merlin's own public pages, apart from everything a member is shown. */
export const schemaVisitorsSelf = (): string[] => [
  // One row: a company opened this kind of page that day, and what named it. Never how often, or when.
  `CREATE TABLE IF NOT EXISTS visitor_self (day date NOT NULL, company text NOT NULL, page text NOT NULL, how text NOT NULL, PRIMARY KEY (day, company, page))`,
  // The owner's word on a company seen only there: it settles the name, and is no part of the first test.
  `ALTER TABLE visitor_marks ADD COLUMN IF NOT EXISTS self boolean NOT NULL DEFAULT false`,
];

/** Migration 2104: the day a member said that a company on file whose website they added is their own firm. It goes with the website. */
export const schemaVisitorsOwn = (): string[] => [`ALTER TABLE visitor_sites ADD COLUMN IF NOT EXISTS own date`];

/** Migration 2105 (lookHomeOn): how many visits a member's places had each day, and what a company read on their public pages. */
export const schemaVisitorsHome = (): string[] => [
  // One row: this member's visits at this kind of place that day, and how many of them a company was named for. A number, never an address or a time.
  `CREATE TABLE IF NOT EXISTS visitor_views (day date NOT NULL, member text NOT NULL, place text NOT NULL, n int NOT NULL DEFAULT 0, named int NOT NULL DEFAULT 0, PRIMARY KEY (day, member, place))`,
  // One row: what this company read on this member's public pages that day: "proof", the case study's own id, or "pdf:" and that id for a download, and for how many seconds in all.
  `CREATE TABLE IF NOT EXISTS visitor_reads (day date NOT NULL, member text NOT NULL, company text NOT NULL, what text NOT NULL, secs int NOT NULL DEFAULT 0, talk boolean NOT NULL DEFAULT false, PRIMARY KEY (day, member, company, what))`,
];

/** Migration 2106 (lookSiteEnv): visits to a member's own website by day and kind of page, and what is known of the website itself. */
export const schemaVisitorsSite = (): string[] => [
  // One row: how many visits this website had on this kind of page that day. A number, never an address, a time or a company.
  `CREATE TABLE IF NOT EXISTS visitor_kinds (day date NOT NULL, key text NOT NULL, page text NOT NULL, n int NOT NULL DEFAULT 0, PRIMARY KEY (day, key, page))`,
  // What the website is built with, as its page or the member says, and the day the member had the statement that names the counts.
  `CREATE TABLE IF NOT EXISTS visitor_built (key text PRIMARY KEY, built text, told date)`,
];

/** Migration 2101: what others are told is saved once a day (lib/visitors/pool.ts), a changed function waits, and nothing at all is finer than the day. */
export const schemaVisitorsSaved = (): string[] => [
  // One row: a company that looked at enough fractionals of a function (or "all"), the last day each kind of reader is told, and the functions in which a member works there. Never whom it looked at.
  `CREATE TABLE IF NOT EXISTS visitor_pool (company text NOT NULL, fn text NOT NULL, until date NOT NULL, linked date, seen date, held text[] NOT NULL DEFAULT '{}', PRIMARY KEY (company, fn))`,
  // The function each member goes by here and one that waits, and the day their place was last taken away with its days.
  `CREATE TABLE IF NOT EXISTS visitor_members (member text PRIMARY KEY, fn text NOT NULL DEFAULT '', next text, since date, lost date)`,
  // One of the SHOWN_MAX places; false: it looked at the member themselves, which takes none.
  `ALTER TABLE visitor_shown ADD COLUMN IF NOT EXISTS place boolean NOT NULL DEFAULT true`,
  // The owner's word on a name, right or wrong, by the company's fingerprint under a key that is not in Postgres: the name goes, the word stays.
  `CREATE TABLE IF NOT EXISTS visitor_marks (print text PRIMARY KEY, mark text NOT NULL)`,
  `ALTER TABLE visitor_named DROP COLUMN IF EXISTS marked`,
  // The day a profile was linked, or last switched on: for others only days from then on count.
  `ALTER TABLE visitor_pages ADD COLUMN IF NOT EXISTS since date NOT NULL DEFAULT '2000-01-01'`,
  `DO $$ BEGIN
     IF (SELECT data_type FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'visitor_sites' AND column_name = 'heard') <> 'date' THEN
       ALTER TABLE visitor_sites ALTER COLUMN heard TYPE date USING ((heard - interval '5 hours') AT TIME ZONE 'America/New_York')::date,
         ALTER COLUMN since TYPE date USING ((since - interval '5 hours') AT TIME ZONE 'America/New_York')::date;
     END IF;
   END $$`,
];
