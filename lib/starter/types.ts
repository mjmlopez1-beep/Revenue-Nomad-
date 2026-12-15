/**
 * Starter emails (lib/starter): Merlin's starter set. An admin-only job, run on the server, that
 * finds verified work emails for decision makers at companies on file and for fractionals (seat
 * holders) on file, and stores them as contact facts by STARTER_BY. Members reveal one for 1 credit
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
 *  - Nobody with an email on file, nobody tried before (the ledger, State.starterJob.people, keyed
 *    by a one-way hash of the name and domain, or of the name and profile link).
 *  - A credit cap per run, checked before each call at that call's listed price (LOOKUP_PRICE for a
 *    name and domain, PROFILE_PRICE for a profile link).
 *  - Logs and the admin's status carry counts only: never a name, an email or a domain.
 *
 * No imports here, so lib/table.ts can read it.
 */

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

/** dm: decision makers. fr: fractionals at their own firm's domain. fp: fractionals with no firm website, by their public profile link. */
export type StarterGroup = "dm" | "fr" | "fp";
export const STARTER_GROUPS: readonly StarterGroup[] = ["dm", "fr", "fp"];
export const GROUP_WORDS: Record<StarterGroup, string> = { dm: "Decision makers", fr: "Fractionals", fp: "Fractionals by profile link" };

/** One person's try, in the private ledger (State.starterJob.people, by one-way key). */
export interface StarterAttempt {
  s: "hit" | "miss" | "rejected" | "error";
  at: string;
  g: StarterGroup;
  /** Credits the call spent. */
  c: number;
}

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
}
export const emptyCounts = (): StarterCounts => ({ companies: 0, sent: 0, found: 0, rejected: 0, errors: 0, credits: 0 });

/** pilot, full, or fractionals: fractionals only (profile link first, then firm site) until `target` emails are found or the cap is hit. */
export type StarterMode = "pilot" | "full" | "fractionals";
export type StarterStop = "done" | "cap" | "error" | "terms" | "key" | "off" | "target";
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
  /** Fractionals only: stop once this many fractional emails are found in the run. */
  target?: number;
}

/** State.starterJob. */
export interface StarterState {
  people: Record<string, StarterAttempt>;
  /** Seats whose starter email came by profile link (group fp), for the admin's counts. Seat ids only, never a name. */
  profileSeats?: string[];
  current: StarterRun | null;
  last: StarterRun | null;
}
export const emptyStarter = (): StarterState => ({ people: {}, current: null, last: null });

/** The pilot: 100 companies, 100 fractionals (75 at their firm's domain, 25 by profile link), 3,000 credits at most. */
export const PILOT = { companies: 100, fractionals: 75, profiles: 25, maxCredits: 3000 } as const;
/** The most one full run may take. */
export const FULL_MAX = { companies: 20_000, fractionals: 20_000, profiles: 20_000, maxCredits: 500_000 } as const;
/** Decision makers per company: the CEO or founder and the head of each function it hires fractionals for. */
export const PER_COMPANY = 3;
/** The highest price of one email lookup (the provider's listed price per hit; a miss is free). The cap is checked against it. */
export const LOOKUP_PRICE = 9;
/** The listed price of one email lookup by profile link (a hit; a miss is free). The cap is checked against it for that path. */
export const PROFILE_PRICE = 2;
/** The listed price of one lookup for a group. */
export const priceOf = (g: StarterGroup) => (g === "fp" ? PROFILE_PRICE : LOOKUP_PRICE);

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
export const isHeadOf = (fn: string, title: string | null | undefined) => !!FN_HEADS[fn] && FN_HEADS[fn].test(String(title ?? ""));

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
export type RejectWhy = "not verified" | "not an address" | "another domain" | "free mail" | "role mailbox" | "a client's domain";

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

/* ---------- the admin's status line: counts only ---------- */

const n0 = (n: number) => n.toLocaleString("en-US");
const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : "0%");
/** One group's counts in one line. Counts only. */
export function groupWords(g: StarterGroup, c: StarterCounts): string {
  const first = g === "dm" ? `${n0(c.companies)} companies tried` : `${n0(c.companies)} fractionals checked`;
  return `${GROUP_WORDS[g]}: ${first}, ${n0(c.sent)} people sent, ${n0(c.found)} emails found, ${pct(c.found, c.sent)} hit rate, ${n0(c.credits)} credits spent`;
}
/** A run's counts, both groups, in one line, with how it stopped. Counts only: never a name, an email or a domain. */
export function runWords(r: StarterRun): string {
  const by = countsOf(r);
  const spent = by.dm.credits + by.fr.credits + by.fp.credits;
  const stop = r.endedAt ? STOP_WORDS[r.stopped ?? "done"] : "Running";
  const mode = r.mode === "pilot" ? "Pilot" : r.mode === "fractionals" ? `Fractionals only (${n0(by.fr.found + by.fp.found)} of ${n0(r.target ?? FRACTIONAL_TARGET)} found)` : "Full run";
  return `${mode} (${n0(spent)} of ${n0(r.maxCredits)} credits). ${STARTER_GROUPS.map((g) => `${groupWords(g, by[g])}.`).join(" ")} ${stop}.`;
}
/** A run's counts for every group (a run recorded before the profile path has none for it). */
export const countsOf = (r: StarterRun): Record<StarterGroup, StarterCounts> => ({ dm: r.by.dm ?? emptyCounts(), fr: r.by.fr ?? emptyCounts(), fp: r.by.fp ?? emptyCounts() });
export const STOP_WORDS: Record<StarterStop, string> = {
  done: "Finished",
  cap: "Stopped at the credit cap",
  error: "Stopped: the provider kept failing",
  terms: "Stopped: the provider's data terms need accepting in its dashboard",
  key: "Stopped: the provider key is missing or was refused",
  off: "Stopped: RN_STARTER is off",
  target: "Reached the target",
};

export interface StarterProgress {
  running: boolean;
}
export const starterProgress: StarterProgress = ((globalThis as { __merlinStarter?: StarterProgress }).__merlinStarter ??= { running: false });
