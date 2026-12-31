/**
 * Starter emails (lib/starter): Merlin's starter set. An admin-only job, run on the server, that
 * finds verified work emails for decision makers at companies on file and for fractionals (seat
 * holders) on file, and stores them as contact facts by STARTER_BY. Members reveal one for CONTACT_PRICE
 * like any other email; a member who confirms or corrects one earns as usual.
 *
 * The owner's rules, each enforced in code (lib/starter/store.ts and run.ts) and checked by
 * scripts/test-starter.mts:
 *  - Only with RN_STARTER=1 and a provider key (FIRECRAWL_API_KEY). Off, nothing runs.
 *  - Who is never sent (the rules that guard Clay, lib/clay/rules.ts neverWhy): a person in
 *    California, outside the United States, or who opted out (Remove my name). Also a member whose
 *    own choice keeps them out of view, a name hidden on its seats, a fractional firm. Asked before
 *    anything leaves Merlin.
 *  - Only a verified address on the company's own domain (decision makers) or the fractional's own
 *    firm's domain, never free mail or a role mailbox (acceptEmail).
 *  - Fractionals with no firm website on file, by their public profile link (group "fp", owner,
 *    Dec 15, 2026): only a verified business address, never free mail or a role mailbox, and never at
 *    the domain of a company on file where they hold or held a seat: that is a client's address
 *    (acceptProfileEmail).
 *  - Fractionals (fr and fp, owner, Dec 15, 2026): every found address goes on the platform, a
 *    verified personal address (free mail) too; never a role mailbox, never unverified, never a
 *    client company's domain (fp), never another business domain than their firm's (fr).
 *  - Fractionals with neither, search first (group "fs", owner, Dec 16, 2026): one web search for
 *    the name, "fractional" and the seat's function; a public profile only when it is the only one
 *    whose title starts with their full name (nobody is guessed). Then the profile lookup; if that
 *    misses, the firm the profile names, its website by one more search (only a domain that matches
 *    the firm's name, never a client's, a social site or a directory), and the name and firm domain
 *    finder. Kept: verified, at the firm's domain or personal (acceptEmail with freeMail), never a
 *    client's domain, never a role mailbox. Search credits count whether they find anything or not.
 *  - Nobody with an email on file, nobody tried before (the ledger, State.starterJob.people, keyed
 *    by a one-way hash of the name and domain, or of the name and profile link).
 *  - The second pass (mode "again", owner, Dec 23, 2026, lib/starter/again.ts): fractionals an earlier run tried without
 *    keeping an address, once more, by a better way to find their profile (lib/starter/profile.ts). Every rule above holds.
 *    Someone whose own profile says California or abroad is never looked up again (StarterAttempt.p).
 *  - A credit cap per run, checked before each call at that call's listed price (LOOKUP_PRICE for a
 *    name and domain, PROFILE_PRICE for a profile link).
 *  - Every night (mode "nightly", owner, Dec 29, 2026, RN_STARTER_NIGHTLY=<credits>, lib/starter/night.ts): after the read of
 *    leadership pages, decision makers at companies, the newest leaders first, then fractionals nobody tried, who have a fifth of
 *    the night kept for them (nightForFractionals). What either can't use goes to the other. NIGHT_MAX credits
 *    a UTC day and NIGHT_MONTH_MAX a month at most. Every rule above holds.
 *  - Logs and the admin's status carry counts only: never a name, an email or a domain.
 *
 * Imports the field list alone, so lib/table.ts can read it.
 */
import { GTM_FUNCTIONS, clinicalLead } from "../tableFields";

/** Who wrote a starter email (FieldValue.by). Not a member: nobody earns for it, and it is never Merlin's records either. */
export const STARTER_BY = "starter";
/** How a member reads where it came from, on the record. */
export const STARTER_SAY = "Added by Merlin";
/** The person's source on a fractional's starter record (PersonRec.source). */
export const STARTER_SOURCE = "Merlin's starter set";
/** The source of a person Merlin's starter set added to a company (lib/starter/import.ts): a decision maker not on file before. */
export const STARTER_PERSON_SOURCE = "Added by Merlin";
/** The fractional's starter record's relationship (as a seat holder's own-site record says). */
export const STARTER_RELATIONSHIP = "Seat holder";
/** Where emails come from, as the copy says it everywhere (the plans, the credit rules, the connector, the FAQ). */
export const EMAIL_SOURCES = "fellow fractionals and Merlin's starter set";
/** A fractional's starter record id on a seat: one per seat, built from the seat id, so it holds no name. */
export const starterPersonId = (seatId: string) => `p_starter_${seatId}`;
export const isStarterPersonId = (id: string) => id.startsWith("p_starter_");

/**
 * dm: decision makers. fr: fractionals at their own firm's domain. fp: fractionals with no firm
 * website, by their public profile link. fs: fractionals with neither, search first.
 */
export type StarterGroup = "dm" | "fr" | "fp" | "fs";
export const STARTER_GROUPS: readonly StarterGroup[] = ["dm", "fr", "fp", "fs"];
export const GROUP_WORDS: Record<StarterGroup, string> = { dm: "Decision makers", fr: "Fractionals", fp: "Fractionals by profile link", fs: "Fractionals by search" };

/** One person's try, in the private ledger (State.starterJob.people, by one-way key). */
export interface StarterAttempt {
  s: "hit" | "miss" | "rejected" | "error";
  at: string;
  g: StarterGroup;
  /** Credits the call spent. */
  c: number;
  /** Their own place keeps them in Merlin: never looked up again by any path. */
  p?: 1;
}

/** One person's second try (State.starterJob.again, by one-way key: the person's, whichever path tried them first). */
export interface AgainAttempt extends StarterAttempt {
  /** The run that tried them. */
  r: string;
  /** Their profile was found. */
  m?: 1;
  /** The steps a provider failed at: such a person may be tried in a later run, AGAIN_TRIES times in all. */
  e?: string[];
  n?: number;
}
export const AGAIN_TRIES = 3;
/** The trial's size. */
export const AGAIN_TRIAL = 100;

/** The second pass's steps. "domain", "name", "match" and "enrich" find the profile; the rest find the address. */
export type AgainStep = "domain" | "name" | "match" | "enrich" | "blitzapi" | "anymailfinder" | "trykitt" | "enrow" | "aiark" | "findymail";
export interface StepCounts {
  asked: number;
  answered: number;
  kept: number;
  credits: number;
}
/** How each step reads on the admin's card. */
export const STEP_WORDS: Record<AgainStep, string> = {
  domain: "Profile by client website", name: "Profile by client name", match: "Profile by link", enrich: "Profile by link, second source",
  blitzapi: "Email by link (BlitzAPI)", anymailfinder: "Email by link (Anymail Finder)", trykitt: "Email at their firm (Kitt)", enrow: "Email at their firm (Enrow)", aiark: "Email by link (AI Ark)", findymail: "Email at their firm (Findymail)",
};
/** A step is judged once the trial asked it this often; it is left out of the full run when it kept fewer than this share. */
export const STEP_MIN_ASKED = 20;
export const STEP_MIN_SHARE = 0.02;
/** The steps a trial shows find almost nothing. Finding the profile by the client's website is the pass itself: never left out. */
export const weakSteps = (a: AgainCounts | null | undefined): AgainStep[] =>
  (Object.entries(a?.steps ?? {}) as [AgainStep, StepCounts][]).filter(([k, c]) => k !== "domain" && c.asked >= STEP_MIN_ASKED && c.kept / c.asked < STEP_MIN_SHARE).map(([k]) => k);

/** The second pass's counts. Never a name, an email or a domain. */
export interface AgainCounts {
  /** People to try at most. */
  limit: number;
  trial: boolean;
  tried: number;
  /** Their own profile was found. */
  matched: number;
  found: number;
  /** An address came back, none could be kept. */
  rejected: number;
  credits: number;
  /** Nobody by that name at their client. */
  noMatch: number;
  /** The name is at the client as a regular employee. */
  weak: number;
  /** Two or more people it could be. */
  several: number;
  /** Their profile says California or abroad. */
  place: number;
  /** Their profile was found and shows no firm of their own to look at. */
  noFirm: number;
  /** People no provider could answer for: they can be tried later. */
  failed: number;
  /** Failed calls by provider, and the providers given up on in this run. */
  errors: Record<string, number>;
  down: string[];
  /** Each step: people asked for, answers, emails kept (a profile step: profiles that were theirs), credits. */
  steps: Partial<Record<AgainStep, StepCounts>>;
  /** Steps left out because the trial found almost nothing by them. */
  skipped: AgainStep[];
  /** The admin typed a cap: the run may go on when the balance can't be read. */
  capTyped: boolean;
  reserve: number;
  /** Credits left at the provider when last read, less what was spent since. Null when it can't be read. */
  left: number | null;
  /** Credits this month's budget still allows (lib/worker/spend.ts). */
  budgetLeft: number | null;
}
/** Credits spent for each email found, or null with none found. */
export const costPerEmail = (a: AgainCounts): number | null => (a.found ? Math.round((10 * a.credits) / a.found) / 10 : null);

export interface StarterCounts {
  /** Companies tried (decision makers) or people considered (fractionals: one each). */
  companies: number;
  /** People sent to the provider. */
  sent: number;
  /** Verified emails kept. */
  found: number;
  /** Found, but not kept: not verified, another domain, free mail or a role mailbox. */
  rejected: number;
  errors: number;
  credits: number;
  /** fs only: public profiles found by search, firms named, firm websites found. */
  profiles?: number;
  firms?: number;
  domains?: number;
  /** fs only: profile lookups kept (their own firm), profile lookups not kept (an employer or a client), emails found at the firm's domain. */
  profileOwn?: number;
  profileClient?: number;
  firmHits?: number;
  /** fs only: firm websites guessed as <name>.com, people the snippets placed in California or abroad (skipped before paying). */
  guessed?: number;
  placeSkipped?: number;
}
export const emptyCounts = (): StarterCounts => ({ companies: 0, sent: 0, found: 0, rejected: 0, errors: 0, credits: 0 });

/** pilot, full, again (the second pass for fractionals), nightly (by itself, lib/starter/night.ts), or fractionals: fractionals only (profile link first, then firm site) until `target` emails are found or the cap is hit. */
export type StarterMode = "pilot" | "full" | "fractionals" | "again" | "nightly";
export type StarterStop = "done" | "cap" | "error" | "terms" | "key" | "off" | "target" | "budget" | "credits" | "balance" | "month" | "midnight" | "nightOff" | "count";
/** Fractionals only: the default number of emails to find (owner, Dec 15, 2026). */
export const FRACTIONAL_TARGET = 1000;

export interface StarterRun {
  id: string;
  mode: StarterMode;
  maxCredits: number;
  /** Companies to try for decision makers, fractionals to try at their firm's domain, and fractionals to try by profile link. */
  companyLimit: number;
  fractionalLimit: number;
  /** Absent on a run recorded before the profile path: none. */
  profileLimit?: number;
  startedAt: string;
  endedAt: string | null;
  stopped?: StarterStop;
  by: Record<StarterGroup, StarterCounts>;
  /** Internal company ids tried in this run, so a restart carries on. Never a name. */
  companiesDone: string[];
  /** Fractionals (one-way keys) considered in this run. */
  fractionalsDone: string[];
  /** Fractionals by profile link (one-way keys) considered in this run. */
  profilesDone?: string[];
  /** Fractionals to try by search (fs). Absent on a run recorded before that path: none. */
  searchLimit?: number;
  /** Fractionals by search (one-way keys) considered in this run. */
  searchesDone?: string[];
  /** Fractionals only: stop once this many fractional emails are found in the run. */
  target?: number;
  /** The second pass only. */
  again?: AgainCounts;
}

/** State.starterJob. */
export interface StarterState {
  people: Record<string, StarterAttempt>;
  /** Everyone the second pass tried, by one-way key. */
  again?: Record<string, AgainAttempt>;
  /** The last trial of the second pass, for its cost per email and the steps the full run leaves out. */
  trial?: StarterRun;
  /** Seats whose starter email came by profile link (group fp), for the admin's counts. Seat ids only, never a name. */
  profileSeats?: string[];
  /** Seats whose starter email came by search (group fs), for the admin's counts. Seat ids only. */
  searchSeats?: string[];
  current: StarterRun | null;
  last: StarterRun | null;
  /** The nightly run (mode "nightly"): the UTC day the last one started on, and how it went. */
  nightly?: { day: string; last?: StarterRun };
}
export const emptyStarter = (): StarterState => ({ people: {}, current: null, last: null });

/** The pilot: 100 companies, 125 fractionals (75 at their firm's domain, 25 by profile link, 25 by search), 3,000 credits at most. */
export const PILOT = { companies: 100, fractionals: 75, profiles: 25, searches: 25, maxCredits: 3000 } as const;
/** The most one full run may take. */
export const FULL_MAX = { companies: 20_000, fractionals: 20_000, profiles: 20_000, searches: 20_000, maxCredits: 500_000 } as const;
/** The most one night may spend (owner, Dec 29, 2026), whatever RN_STARTER_NIGHTLY says, and the most all nights of a calendar month may. */
export const NIGHT_MAX = 500;
export const NIGHT_MONTH_MAX = 15_500;
/** Companies, and people of each kind of fractional, one night looks at. A miss is free, so the credits alone don't bound a night. */
export const NIGHT_PEOPLE_MAX = 500;
/** RN_STARTER_NIGHTLY: the credits one night may spend, NIGHT_MAX at most. Unset, 0 or anything but a whole number: 0, off. */
export const nightlyCredits = (env: Record<string, string | undefined> = process.env): number => {
  const v = env.RN_STARTER_NIGHTLY?.trim() ?? "";
  return /^\d{1,9}$/.test(v) ? Math.min(NIGHT_MAX, Number(v)) : 0;
};
/** The part of a night kept for fractionals nobody tried: 100 of 500, a fifth of a lower cap (owner, Dec 29, 2026: people and fractionals every day). */
export const nightForFractionals = (credits: number): number => Math.floor(credits / 5);
/** Decision makers per company: the CEO or founder and the head of each function it hires fractionals for. */
export const PER_COMPANY = 3;
/** The highest price of one email lookup (the provider's listed price per hit; a miss is free). The cap is checked against it. */
export const LOOKUP_PRICE = 9;
/** The listed price of one email lookup by profile link (a hit; a miss is free). The cap is checked against it for that path. */
export const PROFILE_PRICE = 2;
/** The listed price of one web search (5 results). Spent whether it finds anything or not. */
export const SEARCH_PRICE = 2;
/** The listed price of a group's first call (fs: the search; its later steps are checked at their own prices). */
export const priceOf = (g: StarterGroup) => (g === "fp" ? PROFILE_PRICE : g === "fs" ? SEARCH_PRICE : LOOKUP_PRICE);

/**
 * A public profile link as one form, "https://www.linkedin.com/in/<slug>", whatever form it was
 * pasted in; null for anything else (a company page, a Sales Navigator link, a bare id).
 */
export function profileLink(raw: unknown): string | null {
  const v = typeof raw === "string" ? raw.trim().slice(0, 300) : "";
  if (!v || /\/sales\//i.test(v) || /sales_?nav|lead\//i.test(v)) return null;
  const m = /^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([A-Za-z0-9%_-]{2,100})\/?(?:[?#].*)?$/i.exec(v);
  return m ? `https://www.linkedin.com/in/${m[1]}` : null;
}

/** On with RN_STARTER=1. */
export const starterEnabled = (env: Record<string, string | undefined> = process.env) => env.RN_STARTER === "1";
/** The provider key is set (never read out). */
export const starterKeySet = (env: Record<string, string | undefined> = process.env) => !!env.FIRECRAWL_API_KEY?.trim();

/* ---------- titles: who decides ---------- */

const TOP = /\b(ceo|chief executive|co-?founder|founder|founding partner|owner|president|managing director|managing partner)\b/i;
/** Heads of each function, as titles say it. A vice president, head of, chief or senior vice president of the function. */
const LEAD = String.raw`(?:chief|head|vp|svp|evp|vice president|senior vice president|executive vice president|global head|director)`;
const FN_HEADS: Record<string, RegExp> = {
  Sales: new RegExp(String.raw`\b(cro|cso|chief revenue|chief sales|chief commercial)\b|\b${LEAD}\b[^,]{0,25}\b(sales|revenue)\b`, "i"),
  Marketing: new RegExp(String.raw`\b(cmo|chief marketing|chief growth)\b|\b${LEAD}\b[^,]{0,25}\b(marketing|growth|demand)\b`, "i"),
  RevOps: new RegExp(String.raw`\b${LEAD}\b[^,]{0,25}\b(revenue operations|revops|sales operations|go[- ]to[- ]market operations)\b`, "i"),
  "Customer Success": new RegExp(String.raw`\b(chief customer)\b|\b${LEAD}\b[^,]{0,25}\b(customer success|customer experience|client success)\b`, "i"),
  Partnerships: new RegExp(String.raw`\b${LEAD}\b[^,]{0,25}\b(partnerships?|alliances|channel|business development)\b`, "i"),
  Growth: new RegExp(String.raw`\b(chief growth)\b|\b${LEAD}\b[^,]{0,25}\bgrowth\b`, "i"),
  "Product Marketing": new RegExp(String.raw`\b${LEAD}\b[^,]{0,25}\bproduct marketing\b`, "i"),
  Finance: new RegExp(String.raw`\b(cfo|chief financial|chief finance)\b|\b${LEAD}\b[^,]{0,25}\b(finance|financial)\b`, "i"),
  Technology: new RegExp(String.raw`\b(cto|cio|chief technology|chief information|chief technical)\b|\b${LEAD}\b[^,]{0,25}\b(engineering|technology|it)\b`, "i"),
  Operations: new RegExp(String.raw`\b(coo|chief operating|chief operations)\b|\b${LEAD}\b[^,]{0,25}\boperations\b`, "i"),
  People: new RegExp(String.raw`\b(chro|chief people|chief human|chief talent)\b|\b${LEAD}\b[^,]{0,25}\b(people|human resources|hr|talent)\b`, "i"),
  Product: new RegExp(String.raw`\b(cpo|chief product)\b|\b${LEAD}\b[^,]{0,25}\bproduct\b`, "i"),
  Legal: new RegExp(String.raw`\b(general counsel|chief legal|clo)\b|\b${LEAD}\b[^,]{0,25}\blegal\b`, "i"),
};
/** The title reads as the company's top leader: CEO, founder, president, owner. */
export const isTopTitle = (title: string | null | undefined) => TOP.test(String(title ?? ""));
/** The title reads as the head of this function. */
export const isHeadOf = (fn: string, title: string | null | undefined) => !!FN_HEADS[fn] && FN_HEADS[fn].test(String(title ?? "")) && !(GTM_FUNCTIONS.includes(fn) && clinicalLead(title));

/**
 * Who to ask for at one company: the top leader first, then the head of each function the company
 * hires fractionals for (most hired first), at most PER_COMPANY, each person once.
 */
export function pickDecisionMakers<T extends { title: string | null }>(people: T[], fns: string[], max = PER_COMPANY): T[] {
  const out: T[] = [];
  const top = people.find((p) => isTopTitle(p.title));
  if (top) out.push(top);
  for (const fn of fns) {
    if (out.length >= max) break;
    const head = people.find((p) => !out.includes(p) && isHeadOf(fn, p.title));
    if (head) out.push(head);
  }
  return out.slice(0, max);
}

/* ---------- which emails are kept ---------- */

const FREE_MAIL = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "ymail.com", "rocketmail.com", "hotmail.com", "outlook.com", "live.com", "msn.com", "aol.com", "icloud.com", "me.com", "mac.com",
  "proton.me", "protonmail.com", "pm.me", "gmx.com", "gmx.net", "mail.com", "yandex.com", "zoho.com", "zohomail.com", "fastmail.com", "hey.com", "comcast.net", "att.net",
  "verizon.net", "sbcglobal.net", "bellsouth.net", "cox.net", "charter.net", "earthlink.net", "optonline.net", "frontier.com", "windstream.net", "juno.com", "tutanota.com",
]);
export const isFreeMail = (domain: string) => FREE_MAIL.has(domain.toLowerCase()) || /^(yahoo|hotmail|outlook|live|gmx|aol)\.[a-z.]{2,6}$/i.test(domain);
const ROLE_LOCAL = new Set([
  "info", "hello", "hi", "contact", "contactus", "sales", "support", "help", "admin", "administrator", "office", "team", "hr", "jobs", "careers", "recruiting", "billing",
  "accounts", "accounting", "ap", "ar", "invoices", "press", "media", "pr", "marketing", "enquiries", "inquiries", "enquiry", "inquiry", "noreply", "no-reply", "donotreply",
  "mail", "email", "general", "founders", "partners", "partnerships", "ops", "operations", "finance", "legal", "privacy", "security", "webmaster", "postmaster", "abuse",
  "service", "services", "customerservice", "customersuccess", "success", "care", "feedback", "orders", "booking", "bookings", "reception", "frontdesk", "investors", "ir",
  "newsletter", "news", "events", "community", "studio", "hello.team", "all", "everyone", "staff",
]);
export const isRoleMailbox = (local: string) => ROLE_LOCAL.has(local.toLowerCase()) || ROLE_LOCAL.has(local.toLowerCase().replace(/[._-]?\d+$/, ""));

/** Why a found address is not kept, or null when it is. */
export type RejectWhy = "not verified" | "not an address" | "another domain" | "free mail" | "role mailbox" | "a client's domain" | "not their own firm";

/**
 * Keep an address only when the provider says it is verified, it is on the domain asked for (or a
 * subdomain of it), it is no free mail and no role mailbox. `domain` is the company's own website
 * domain (decision makers) or the fractional's own firm's (fractionals). A fractional's verified
 * personal address (free mail) is kept too (`freeMail`, owner, Dec 15, 2026).
 */
export function acceptEmail(email: unknown, domain: string, verified: boolean, o: { freeMail?: boolean } = {}): { ok: true; email: string } | { ok: false; why: RejectWhy } {
  if (!verified) return { ok: false, why: "not verified" };
  const e = String(email ?? "").trim().toLowerCase();
  const m = /^([a-z0-9!#$%&'*+/=?^_`{|}~.-]{1,64})@([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})$/.exec(e);
  if (!m || m[1].startsWith(".") || m[1].endsWith(".") || m[1].includes("..")) return { ok: false, why: "not an address" };
  const want = domain.toLowerCase().replace(/^www\./, "");
  const got = m[2].replace(/^www\./, "");
  if (isFreeMail(got)) {
    if (!o.freeMail) return { ok: false, why: "free mail" };
  } else if (got !== want && !got.endsWith(`.${want}`)) return { ok: false, why: "another domain" };
  if (isRoleMailbox(m[1])) return { ok: false, why: "role mailbox" };
  return { ok: true, email: e };
}

/** A person's address: well-formed, no role mailbox. Its domain, or why not. */
function personalAddress(email: unknown): { ok: true; email: string; domain: string } | { ok: false; why: RejectWhy } {
  const e = String(email ?? "").trim().toLowerCase();
  const m = /^([a-z0-9!#$%&'*+/=?^_`{|}~.-]{1,64})@([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})$/.exec(e);
  if (!m || m[1].startsWith(".") || m[1].endsWith(".") || m[1].includes("..")) return { ok: false, why: "not an address" };
  const got = m[2].replace(/^www\./, "");
  if (isRoleMailbox(m[1])) return { ok: false, why: "role mailbox" };
  return { ok: true, email: e, domain: got };
}

/**
 * A fractional's address found by their profile link (group fp): kept only when the provider says it
 * is verified, it is no role mailbox, and it is not at the domain of any company on file where they
 * hold or held a seat (`clients`): an address there is the client's, wrong for us. A domain matches
 * when one is the other or a subdomain of it. Any other domain is fine, a personal address (free
 * mail) too (owner, Dec 15, 2026).
 */
export function acceptProfileEmail(email: unknown, clients: Iterable<string>, verified: boolean): { ok: true; email: string } | { ok: false; why: RejectWhy } {
  if (!verified) return { ok: false, why: "not verified" };
  const b = personalAddress(email);
  if (!b.ok) return b;
  for (const raw of clients) {
    const c = String(raw ?? "").toLowerCase().replace(/^www\./, "");
    if (c && (b.domain === c || b.domain.endsWith(`.${c}`) || c.endsWith(`.${b.domain}`))) return { ok: false, why: "a client's domain" };
  }
  return { ok: true, email: b.email };
}

/** What a member's own sign-up address is, for their record (lib/practiceEmail.ts). */
export type PracticeVerdict = "practice" | "personal" | "client" | "role mailbox" | "not an address";

/**
 * A fractional's sign-up address (owner, Dec 16, 2026), read with the rules the starter set keeps a
 * fractional's email by (acceptEmail, acceptProfileEmail): "practice" (their own firm's) is the only
 * one written to their record.
 *  - personal: free mail. It stays admin-only, as every member's sign-up address does.
 *  - client: the domain (or a subdomain either way) of a company where they hold or held a seat or
 *    another tie of theirs (`clients`), which no firm website overrides; else of any company on file
 *    (`onFile`: every company on file is a client company), unless it is their firm's own website
 *    on file (`firms`, a strong yes).
 *  - role mailbox, or not an address: never.
 * Anything else is their own firm's.
 */
export function practiceVerdict(email: unknown, o: { clients: Iterable<string>; onFile: (domain: string) => boolean; firms?: Iterable<string> }): PracticeVerdict {
  const b = personalAddress(email);
  if (!b.ok) return b.why === "role mailbox" ? "role mailbox" : "not an address";
  if (isFreeMail(b.domain)) return "personal";
  if (!acceptProfileEmail(b.email, o.clients, true).ok) return "client";
  const firm = !acceptProfileEmail(b.email, o.firms ?? [], true).ok;
  if (firm) return "practice";
  // A company on file at this domain, or at the domain it is a subdomain of.
  const parts = b.domain.split(".");
  for (let i = 0; i < parts.length - 1; i++) if (o.onFile(parts.slice(i).join("."))) return "client";
  return "practice";
}

/* ---------- search first (fs): reading the results ---------- */

/** One web search result. */
export interface SearchResult {
  url: string;
  title: string;
  description: string;
}

/** Lowercase, accents off, one space between words: how names are compared. */
export const plainWords = (x: unknown) =>
  String(x ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9&]+/g, " ")
    .trim();
/** Letters and digits only, lowercase, accents off. */
const compact = (x: unknown) => plainWords(x).replace(/[^a-z0-9]/g, "");

/**
 * The person's public profile among search results: a linkedin.com/in/ link whose title starts with
 * their full name (any case, any accents), and only when it is the only such profile. Two different
 * profiles might be two people: none is picked, nobody is guessed.
 */
export function pickProfile(results: SearchResult[], fullName: string): { link: string; title: string; description: string } | null {
  const want = plainWords(fullName);
  if (!want || want.split(" ").length < 2) return null;
  const found = new Map<string, SearchResult>();
  for (const r of results) {
    const link = profileLink(r.url);
    if (!link) continue;
    const t = plainWords(r.title);
    if (t !== want && !t.startsWith(`${want} `)) continue;
    const k = link.toLowerCase();
    if (!found.has(k)) found.set(k, r);
  }
  if (found.size !== 1) return null;
  const [[, r]] = [...found];
  return { link: profileLink(r.url)!, title: r.title, description: r.description };
}

/** Words that name no firm. */
const NOT_A_FIRM = /^(various|various companies|self[- ]?employed|freelance|freelancer|independent|independent consultant|consultant|consulting|stealth|stealth mode|stealth startup|confidential|n\/?a|none|linkedin|multiple|multiple clients|clients|my own firm|retired)$/i;
const ROLE = String.raw`(?:co-?founder|founder|owner|principal|ceo|chief executive officer|managing partner|managing director|(?<!vice\s)president)`;
const SEP = String.raw`\s*(?:,|\bof\b|\bat\b|@|\||-|\u2013|\u2014)\s*`;
const FIRM_PATTERNS = [
  new RegExp(String.raw`\b${ROLE}(?:\s*(?:,|&|\band\b|/)\s*${ROLE})*${SEP}(.+)`, "i"),
  new RegExp(String.raw`\bfractional\s+[A-Za-z]+(?:\s+(?:of\s+)?[A-Za-z]+)?\s*(?:\bat\b|@|\||,)\s*(.+)`, "i"),
  new RegExp(String.raw`(?:^|\s)@\s*(.+)`, "i"),
];

/** The firm's name as written: cut at the next separator, short, no trailing site words. */
function cleanFirm(raw: string): string {
  const cut = raw.split(/\s[-\u2013\u2014|·]\s|[|·,(;:]|\.\.\.|…|\.\s|\bLinkedIn\b/)[0] ?? "";
  const words = cut.replace(/[.\s]+$/, "").trim().split(/\s+/).filter(Boolean);
  return words.length && words.length <= 6 ? words.join(" ").slice(0, 60) : "";
}

/**
 * The person's own firm from a profile result's title and description: "Founder, X", "Founder of X",
 * "Owner, X", "Principal at X", "CEO, X", "Fractional CMO at X", "Fractional CRO | X", "@ X". Never
 * "Various", "Self-employed", "Freelance", "Independent", and never a client company's name on file
 * (`clients`): a fractional at a client says that client's name. The person's own name is no firm either.
 */
export function firmFromProfile(title: string, description: string, fullName: string, clients: Iterable<string>): string | null {
  const banned = new Set([...clients].map(compact).filter(Boolean));
  const own = compact(fullName);
  // The title opens with the name: what follows is the headline.
  const want = plainWords(fullName);
  const t = String(title ?? "");
  const head = plainWords(t).startsWith(want) ? t.replace(/^[^-\u2013\u2014|]*[-\u2013\u2014|]\s*/, "") : t;
  for (const text of [head, String(description ?? "")])
    for (const re of FIRM_PATTERNS) {
      const m = re.exec(text);
      if (!m) continue;
      const firm = cleanFirm(m[1]);
      const c = compact(firm);
      if (!firm || !c || c.length < 2 || NOT_A_FIRM.test(plainWords(firm)) || banned.has(c) || c === own) continue;
      return firm;
    }
  return null;
}

/** Sites that are never a firm's own: social, directories, link-in-bio pages, job boards, site builders, free mail. */
const NOT_A_FIRM_SITE = new Set([
  "linkedin.com", "facebook.com", "instagram.com", "twitter.com", "x.com", "youtube.com", "tiktok.com", "threads.net", "pinterest.com", "reddit.com", "quora.com",
  "crunchbase.com", "zoominfo.com", "apollo.io", "rocketreach.co", "pitchbook.com", "bloomberg.com", "dnb.com", "opencorporates.com", "manta.com", "bizapedia.com",
  "signalhire.com", "contactout.com", "lusha.com", "clutch.co", "g2.com", "glassdoor.com", "indeed.com", "ziprecruiter.com", "wellfound.com", "angel.co", "upwork.com",
  "fiverr.com", "toptal.com", "yelp.com", "bbb.org", "wikipedia.org", "medium.com", "substack.com", "github.com", "google.com", "linktr.ee", "beacons.ai", "bio.link",
  "about.me", "carrd.co", "wixsite.com", "squarespace.com", "godaddysites.com", "webflow.io", "notion.site", "calendly.com", "eventbrite.com", "meetup.com",
  "forbes.com", "inc.com", "entrepreneur.com", "techcrunch.com", "businessinsider.com", "prnewswire.com", "businesswire.com", "globenewswire.com", "fastcompany.com",
  "podbean.com", "spotify.com", "apple.com", "buzzsprout.com", "anchor.fm", "slideshare.net", "issuu.com", "scribd.com", "yahoo.com", "msn.com",
]);
const SECOND_LEVEL = new Set(["co", "com", "org", "net", "ac", "gov", "edu"]);
/** The name part of a domain: "mktvelocity" for www.mktvelocity.com or mktvelocity.co.uk. */
function domainLabel(host: string): { root: string; label: string } {
  const parts = host.split(".");
  const n = parts.length >= 3 && SECOND_LEVEL.has(parts[parts.length - 2]) && parts[parts.length - 1].length === 2 ? 3 : 2;
  const root = parts.slice(-n).join(".");
  return { root, label: parts[parts.length - n] ?? "" };
}
const LEGAL_SUFFIX = /\b(llc|l l c|inc|incorporated|ltd|limited|co|company|corp|corporation|pllc|lp|llp)\b/g;
const GENERIC_WORDS = /\b(the|and|group|partners|consulting|consultants|advisors|advisory|solutions|strategies|strategy)\b/g;

/**
 * The firm's own website domain from the top result of a search for its name: only when the domain's
 * name is the firm's name (letters and digits, with or without "LLC", "Group", "Consulting" and the
 * like), never a client company's domain, a social site, a directory or free mail. Null otherwise.
 */
export function firmDomainFrom(topUrl: string | null | undefined, firm: string, clients: Iterable<string>): string | null {
  let host = "";
  try {
    host = new URL(String(topUrl ?? "")).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
  if (!host || !host.includes(".")) return null;
  const { root, label } = domainLabel(host);
  if (NOT_A_FIRM_SITE.has(root) || isFreeMail(root)) return null;
  for (const raw of clients) {
    const c = String(raw ?? "").toLowerCase().replace(/^www\./, "");
    if (c && (root === c || root.endsWith(`.${c}`) || c.endsWith(`.${root}`))) return null;
  }
  const name = compact(label);
  const full = compact(firm);
  const legal = plainWords(firm).replace(/&/g, " and ").replace(LEGAL_SUFFIX, " ").replace(/[^a-z0-9]/g, "");
  const short = plainWords(firm).replace(/&/g, " and ").replace(LEGAL_SUFFIX, " ").replace(GENERIC_WORDS, " ").replace(/[^a-z0-9]/g, "");
  // Without its generic words the name must still be distinctive: 5 letters or more.
  if (!name || !(name === full || name === legal || (short.length >= 5 && name === short))) return null;
  return root;
}

/** The search for a person: their full name in quotes and "fractional" (no function words: they cut good results, owner's test, Dec 16, 2026). */
export const searchQuery = (fullName: string) => `"${fullName.replace(/"/g, "").trim()}" fractional`;
/** The search for a firm's website: its name in quotes. */
export const firmQuery = (firm: string) => `"${firm.replace(/"/g, "").trim()}"`;

/** The firm's website guessed from its name when nothing resolves: "<name, letters and digits>.com" (hit 4 of 7 in the stress test; a finder miss is free). Never a client's. */
export function guessFirmDomain(firm: string | null | undefined, clients: string[]): string | null {
  const c = compact(firm);
  if (c.length < 3) return null;
  return firmDomainFrom(`https://${c}.com`, firm!, clients);
}

/** The profile title reads "Fractional <role> at <a client on file>": the lookup would return the client's address. */
export function clientTitled(title: string, description: string, fullName: string, clientNames: string[]): boolean {
  if (!/fractional/i.test(title)) return false;
  const raw = firmFromProfile(title, description, fullName, []);
  const banned = new Set(clientNames.map(compact).filter(Boolean));
  return !!raw && banned.has(compact(raw));
}

/** Words that say a function on a profile (the namesake guard): a profile must share one with the person's function on Merlin. */
const FUNCTION_WORDS: Record<string, string[]> = {
  Sales: ["sales", "revenue", "cro", "gtm", "go to market", "business development"],
  Marketing: ["marketing", "cmo", "growth", "brand", "demand", "gtm", "go to market"],
  RevOps: ["revops", "revenue operations", "sales operations", "operations", "revenue", "gtm"],
  "Customer Success": ["customer success", "customer experience", "cco", "cx", "success"],
  Partnerships: ["partnerships", "alliances", "channel", "business development"],
  Growth: ["growth", "marketing", "revenue", "gtm"],
  "Product Marketing": ["product marketing", "marketing", "pmm", "gtm"],
  Finance: ["finance", "financial", "cfo", "accounting", "controller", "fp a"],
  Technology: ["technology", "cto", "cio", "engineering", "tech"],
  Operations: ["operations", "coo", "ops"],
  People: ["people", "hr", "chro", "talent", "human resources"],
  Product: ["product", "cpo"],
  Legal: ["legal", "counsel"],
};
/**
 * The namesake guard: a profile whose title and description share no word with the person's
 * function on Merlin and name no firm is someone else's (a coach, an actor, a senator). A function
 * Merlin doesn't know lets it through.
 */
export function namesakeOk(p: { title: string; description: string }, fn: string | null | undefined, firm: string | null): boolean {
  const words = FUNCTION_WORDS[String(fn ?? "")];
  if (!words) return true;
  if (firm) return true;
  const text = ` ${plainWords(`${p.title} ${p.description}`)} `;
  return words.some((w) => text.includes(` ${w} `));
}

const US_PLACE = /\b(california|bay area|san francisco|los angeles|san diego|silicon valley|san jose|oakland|sacramento)\b/i;
/**
 * Places the search's snippets give for the person (results that name them): "Location: X", the
 * "City, Region, Country" segment profiles show, and the California places snippets use. The run
 * asks neverWhy of each before any paid lookup.
 */
export function snippetPlaces(results: SearchResult[], fullName: string): string[] {
  const want = plainWords(fullName);
  const out: string[] = [];
  for (const r of results) {
    const text = `${r.title} | ${r.description}`;
    if (!plainWords(text).includes(want)) continue;
    for (const m of text.matchAll(/Location:\s*([^·|\n]{2,80})/gi)) out.push(m[1].trim());
    for (const seg of text.split(/[·|\n]/)) {
      const t = seg.trim();
      if (/^[A-Z][A-Za-z.' -]{1,40},\s*[A-Z][A-Za-z.' -]{1,40},\s*[A-Z][A-Za-z.' -]{1,40}$/.test(t)) out.push(t);
      const ca = US_PLACE.exec(t);
      if (ca) out.push(`${ca[1]}, California`);
    }
  }
  return [...new Set(out)];
}

/** Seat holder names that are page headings or groups, never a person: "Meet the Team", "Austin Sales Club". */
export const junkName = (name: string) =>
  /\b(club|team|group|meet|our|about|contact|home|leadership|services|solutions|careers|news|blog|board|staff|members|welcome|llc|inc|company|partners|association|committee|department)\b/i.test(name);

/** A result's own site, when it can be a firm's: not social, not a directory, not free mail, not a client's. */
export function ownSiteOf(url: string, clients: string[]): string | null {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
  if (!host.includes(".")) return null;
  const { root } = domainLabel(host);
  if (NOT_A_FIRM_SITE.has(root) || isFreeMail(root)) return null;
  for (const raw of clients) {
    const c = String(raw ?? "").toLowerCase().replace(/^www\./, "");
    if (c && (root === c || root.endsWith(`.${c}`) || c.endsWith(`.${root}`))) return null;
  }
  return root;
}

const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A title next to a name: one of these words in it. */
const TITLE_WORD = /\b(founder|co-?founder|owner|principal|ceo|president|partner|fractional|consultant|advisor|director|head|vp|cmo|cro|cfo|coo|cto|chief|lead|officer)\b/i;
const RUNS = String.raw`(?:co-?founder|founder|owner|principal|ceo|managing partner|managing director|president)`;

/**
 * The person's firm and, when a result shows it, the firm's website, from one search's results:
 *  - the firm on their profile's headline first (firmFromProfile), when one profile was picked;
 *  - else "<Full Name>, founder of <Firm>", or "<Title> at <Firm>" / "<Title>, <Firm>" right after
 *    their name in any result;
 *  - a result that says "Founded by <Full Name>" on a site named in its own title: that site is the
 *    firm's website (no second search needed);
 *  - else a result whose own site looks like the firm's name (firmDomainFrom).
 * Never "Various", "Self-employed" and the like, never a client's name, never a client's, social or
 * directory site.
 */
export function firmFromResults(
  results: SearchResult[],
  fullName: string,
  profile: { title: string; description: string } | null,
  clientNames: string[],
  clients: string[],
): { firm: string | null; domain: string | null } {
  const banned = new Set(clientNames.map(compact).filter(Boolean));
  const own = compact(fullName);
  const okFirm = (raw: string | undefined) => {
    const firm = cleanFirm(raw ?? "");
    const c = compact(firm);
    return firm && c.length >= 2 && !NOT_A_FIRM.test(plainWords(firm)) && !banned.has(c) && c !== own ? firm : null;
  };
  let firm = profile ? firmFromProfile(profile.title, profile.description, fullName, clientNames) : null;
  let domain: string | null = null;
  const nm = esc(fullName.trim()).replace(/\s+/g, "\\s+");
  const founded = new RegExp(String.raw`\b(?:founded|run|led|owned)\s+by\s+${nm}\b`, "i");
  const founderOf = new RegExp(String.raw`${nm}\s*,?\s*(?:the\s+|a\s+)?${RUNS}\s+(?:of|at)\s+(.+)`, "i");
  const titleAt = new RegExp(String.raw`${nm}\s*(?:,|-|–|\||is)\s*(?:a\s+|an\s+|the\s+)?([A-Za-z][A-Za-z &/]{1,50}?)\s+(?:at|@)\s+(.+)`, "i");
  const titleComma = new RegExp(String.raw`${nm}\s*(?:,|-|–|\|)\s*([A-Za-z][A-Za-z &/]{1,50}?)\s*,\s*(.+)`, "i");
  for (const r of results) {
    if (profileLink(r.url)) continue;
    const text = `${r.title} ${r.description}`;
    if (!firm) {
      const m = founderOf.exec(text);
      if (m) firm = okFirm(m[1]);
    }
    if (!firm) {
      const m = titleAt.exec(r.description) ?? titleComma.exec(r.description);
      if (m && TITLE_WORD.test(m[1])) firm = okFirm(m[2]);
    }
    // "Founded by <Full Name>" on a page whose own site is the page's subject (its name in the page's title): their firm's website.
    if (!domain && founded.test(text)) {
      const site = ownSiteOf(r.url, clients);
      const label = site ? compact(domainLabel(site).label) : "";
      if (site && label.length >= 4 && compact(r.title).includes(label)) domain = site;
    }
  }
  // A site named for the person (firstlast.test) among the results: theirs.
  const me = compact(fullName);
  if (!domain)
    for (const r of results) {
      const site = profileLink(r.url) ? null : ownSiteOf(r.url, clients);
      if (site && compact(domainLabel(site).label) === me) {
        domain = site;
        break;
      }
    }
  if (!domain && firm) for (const r of results) if (!profileLink(r.url) && (domain = firmDomainFrom(r.url, firm, clients))) break;
  // A firm's domain written in a result's words ("Brightpath (brightpath.com) helps..."): no search needed.
  if (!domain && firm)
    for (const r of results)
      for (const m of `${r.title} ${r.description}`.toLowerCase().matchAll(/\b((?:[a-z0-9-]+\.)+[a-z]{2,})\b/g))
        if (!domain && !m[1].includes("linkedin")) domain = firmDomainFrom(`https://${m[1]}`, firm, clients);
  return { firm, domain };
}

/**
 * A profile lookup's address (group fs, owner's tests, Dec 16, 2026): the lookup returns the address
 * at whatever company the profile lists as current, an employer or a client as often as their own
 * firm. Kept only when it is verified, no role mailbox, not at any client company's domain on file
 * for them, and either the provider's company is the firm the search found, or the provider's job
 * title says founder, co-founder, owner, principal, CEO or managing partner. "Fractional" alone never
 * does (it was a client's address 3 times in the stress test). A personal address (free mail) is
 * theirs. Otherwise "not their own firm": the firm path goes on.
 */
export function acceptProfileHit(
  email: unknown,
  verified: boolean,
  clients: string[],
  o: { company?: string | null; jobTitle?: string | null; firm?: string | null },
): { ok: true; email: string } | { ok: false; why: RejectWhy } {
  const b = acceptProfileEmail(email, clients, verified);
  if (!b.ok) return b;
  if (isFreeMail(b.email.split("@")[1] ?? "")) return b;
  const co = compact(o.company);
  const firm = compact(o.firm);
  if (co && firm && co === firm) return b;
  if (/\b(founder|co-?founder|owner|principal|ceo|chief executive officer|managing partner)\b/i.test(String(o.jobTitle ?? ""))) return b;
  return { ok: false, why: "not their own firm" };
}

/* ---------- the admin's status line: counts only ---------- */

const n0 = (n: number) => n.toLocaleString("en-US");
const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : "0%");
/** One group's counts in one line. Counts only. */
export function groupWords(g: StarterGroup, c: StarterCounts): string {
  const first = g === "dm" ? `${n0(c.companies)} companies tried` : `${n0(c.companies)} fractionals checked`;
  const extra =
    g === "fs"
      ? `, ${n0(c.profiles ?? 0)} profiles found, ${n0(c.firms ?? 0)} firms found, ${n0(c.domains ?? 0)} firm websites found, ${n0(c.profileOwn ?? 0)} profile hits at their own firm, ${n0(c.profileClient ?? 0)} profile hits not kept (an employer or client), ${n0(c.firmHits ?? 0)} firm-domain hits, ${n0(c.guessed ?? 0)} firm websites guessed, ${n0(c.placeSkipped ?? 0)} skipped by place`
      : "";
  return `${GROUP_WORDS[g]}: ${first}, ${n0(c.sent)} people sent, ${n0(c.found)} emails found, ${pct(c.found, c.sent)} hit rate, ${n0(c.credits)} credits spent${extra}`;
}
/** A run's counts, both groups, in one line, with how it stopped. Counts only: never a name, an email or a domain. */
export function runWords(r: StarterRun): string {
  if (r.again) return againWords(r, r.again);
  const by = countsOf(r);
  const spent = by.dm.credits + by.fr.credits + by.fp.credits + by.fs.credits;
  const stop = r.endedAt ? STOP_WORDS[r.stopped ?? "done"] : "Running";
  const mode = r.mode === "pilot" ? "Pilot" : r.mode === "fractionals" ? `Fractionals only (${n0(by.fr.found + by.fp.found + by.fs.found)} of ${n0(r.target ?? FRACTIONAL_TARGET)} found)` : r.mode === "nightly" ? "Nightly" : "Full run";
  return `${mode} (${n0(spent)} of ${n0(r.maxCredits)} credits). ${STARTER_GROUPS.map((g) => `${groupWords(g, by[g])}.`).join(" ")} ${stop}.`;
}
/** The second pass's counts in words. */
export function againWords(r: StarterRun, a: AgainCounts): string {
  const errs = Object.entries(a.errors).filter(([, n]) => n);
  return [
    `Second pass${a.trial ? " trial" : ""}.`,
    `Tried ${n0(a.tried)}, matched ${n0(a.matched)}, emails found ${n0(a.found)} (${pct(a.found, a.tried)}).`,
    `Credits used ${n0(a.credits)} of ${n0(r.maxCredits)}, credits left ${a.left === null ? "unknown" : n0(a.left)}, budget left ${a.budgetLeft === null ? "unknown" : n0(a.budgetLeft)}. ${costPerEmail(a) === null ? "No email found yet" : `${costPerEmail(a)} credits an email found`}.`,
    `Not matched: no profile ${n0(a.noMatch)}, an employee by that name ${n0(a.weak)}, two or more people ${n0(a.several)}, California or abroad ${n0(a.place)}, failed ${n0(a.failed)}.`,
    `Matched without an email kept: no firm of their own ${n0(a.noFirm)}, address not kept ${n0(a.rejected)}.`,
    ...(errs.length ? [`Failed calls: ${errs.map(([p, n]) => `${p} ${n0(n)}${a.down.includes(p) ? " (skipped for the rest of the run)" : ""}`).join(", ")}.`] : []),
    `${r.endedAt ? STOP_WORDS[r.stopped ?? "done"] : "Running"}.`,
  ].join(" ");
}
/** A run's counts for every group (a run recorded before the profile path has none for it). */
export const countsOf = (r: StarterRun): Record<StarterGroup, StarterCounts> => ({ dm: r.by.dm ?? emptyCounts(), fr: r.by.fr ?? emptyCounts(), fp: r.by.fp ?? emptyCounts(), fs: r.by.fs ?? emptyCounts() });
export const STOP_WORDS: Record<StarterStop, string> = {
  done: "Finished",
  cap: "Stopped at the credit cap",
  error: "Stopped: the provider kept failing",
  terms: "Stopped: the provider's data terms need accepting in its dashboard",
  key: "Stopped: the provider key is missing or was refused",
  off: "Stopped: RN_STARTER is off",
  target: "Reached the target",
  budget: "Stopped by this month's spending limit, not by the credits left (spend brakes)",
  credits: "Stopped by the credits left: they are down to the reserve",
  balance: "Stopped: the credits left can't be read",
  month: "Stopped at the monthly cap",
  midnight: "Stopped at midnight UTC",
  nightOff: "Switched off",
  count: "The night's count can't be saved",
};
/** The last nightly run on the admin's card: one short statement a line. Counts only. */
export function nightWords(r: StarterRun): string[] {
  const by = countsOf(r);
  const all = (k: "sent" | "found" | "credits") => STARTER_GROUPS.reduce((n, g) => n + by[g][k], 0);
  return [
    new Date(r.startedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }),
    `${n0(all("sent"))} people asked for`,
    `${n0(by.dm.found)} decision maker emails found`,
    `${n0(all("found") - by.dm.found)} fractional emails found`,
    `${n0(all("credits"))} of ${n0(r.maxCredits)} credits used`,
    r.endedAt ? STOP_WORDS[r.stopped ?? "done"] : "Running",
  ];
}

export interface StarterProgress {
  running: boolean;
}
export const starterProgress: StarterProgress = ((globalThis as { __merlinStarter?: StarterProgress }).__merlinStarter ??= { running: false });
