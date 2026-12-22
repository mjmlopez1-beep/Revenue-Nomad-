/**
 * The Revenue Nomad link (lib/rnlink): what Merlin keeps from a member's own Revenue Nomad operator profile, and the review
 * a member taps through before anything is saved. Pure and shared by the server and the page (no Node imports, no key).
 *
 *   readLookup     the Operator Lookup API's 200 answer, cut down to what Merlin uses (never the name, the location, the
 *                  availability, fit tags, work samples, portfolio or reviews), with null fields and empty arrays handled.
 *                  With `one` (RN_RN_ONE, the one-tap set-up) it also keeps each engagement's results and the ideal client.
 *   planReview     the rows of the review: each engagement as a seat of the member's own (an anonymous one skipped and
 *                  counted; one the member already has, same company and overlapping months, never added twice), then
 *                  the function, the industries, the hourly rate, the one line and the badge. Every row
 *                  is on by default except one that is ambiguous (a guess, or one that would replace what they wrote).
 *
 * Words a member reads live here too (RN_WORDS), so the copy checks read them.
 */
import { badgeOf, type RnBadgeOf } from "./badge";
import { FUNCTIONS, RN_EMPLOYEES, RN_REVENUE, functionOf } from "../tableFields";
import { industryOf } from "../industryMap";

/** One engagement as Merlin keeps it: the client, the title, months (YYYY-MM), current, and whether the company was withheld. */
export interface RnEngagement {
  company: string | null;
  role: string | null;
  start: string | null;
  end: string | null;
  current: boolean;
  anon: boolean;
  /** What changed there, in their words (the one-tap set-up only): their own drafts in Evidence Bank. */
  results?: string[];
}
/** The ideal client Revenue Nomad states, as Merlin's own pick lists say it. Only the parts Merlin has. */
export interface RnIcp {
  industries: string[];
  employees: string[];
  revenue: string[];
  motion: string[];
}
export interface RnData {
  roleCategory: string | null;
  headline: string | null;
  industries: string[];
  rate: { amount: number; currency: string } | null;
  /** Score and badge together, as Revenue Nomad returns them; null when either is null. */
  reputation: { score: number; badge: string } | null;
  profileUrl: string | null;
  engagements: RnEngagement[];
  /** The one-tap set-up only (RN_RN_ONE). */
  icp?: RnIcp;
}

const str = (v: unknown, max = 200): string | null => {
  if (typeof v !== "string") return null;
  const t = v
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return t ? t.slice(0, max) : null;
};
const month = (v: unknown): string | null => {
  const m = /^(\d{4})-(\d{2})(?:-\d{2})?/.exec(String(v ?? ""));
  return m && Number(m[2]) >= 1 && Number(m[2]) <= 12
    ? `${m[1]}-${m[2]}`
    : null;
};
/** A company Revenue Nomad withholds (an anonymous engagement): no name, or a placeholder for one. */
const WITHHELD =
  /^(?:anonymous|confidential|undisclosed|withheld|private|hidden|stealth|n\/?a|none|unknown|-+)(?:\s+(?:company|client|startup))?$|^(?:a |an )?(?:confidential|anonymous|undisclosed|stealth)\b/i;
/** Only a Revenue Nomad page is ever linked from the badge. */
export const rnProfileUrl = (v: unknown): string | null => {
  const t = str(v, 300);
  if (!t) return null;
  try {
    const u = new URL(t);
    return u.protocol === "https:" &&
      /(^|\.)revenuenomad\.com$/i.test(u.hostname)
      ? u.toString()
      : null;
  } catch {
    return null;
  }
};

/* ---------- the ideal client: Revenue Nomad's stored codes as Merlin's lists ---------- */

const words = (v: unknown): string[] =>
  (Array.isArray(v) ? v : [])
    .slice(0, 40)
    .map((x) => str(typeof x === "string" ? x : (x as { slug?: unknown; name?: unknown })?.slug ?? (x as { name?: unknown })?.name, 60))
    .filter((x): x is string => !!x)
    .map((x) => x.toLowerCase().replace(/[$,]/g, "").replace(/[\s\u2013-]+/g, "_"));
/** "51_200", "5m_20m", "1000_plus", "under_1m": the range a code names, or null. */
function rangeOf(code: string): [number, number] | null {
  const num = (d: string, u = "") => Number(d) * (u === "b" ? 1e9 : u === "m" ? 1e6 : u === "k" ? 1e3 : 1);
  let m = /^(?:under|less_than|lt|up_to|below)_(\d+(?:\.\d+)?)([kmb])?$/.exec(code);
  if (m) return [0, num(m[1], m[2])];
  m = /^(?:over|more_than|gt|above)_(\d+(?:\.\d+)?)([kmb])?$/.exec(code) ?? /^(\d+(?:\.\d+)?)([kmb])?(?:_plus|_?\+|_and_up|_or_more)$/.exec(code);
  if (m) return [num(m[1], m[2]), Infinity];
  m = /^(\d+(?:\.\d+)?)([kmb])?(?:_to)?_(\d+(?:\.\d+)?)([kmb])?$/.exec(code);
  if (!m) return null;
  const a = num(m[1], m[2] ?? m[4]);
  const b = num(m[3], m[4]);
  return b > a ? [a, b] : null;
}
const EMPLOYEE_BANDS: [number, number][] = [[1, 10], [11, 50], [51, 200], [201, 500], [501, 1000], [1001, Infinity]];
const REVENUE_BANDS: [number, number][] = [[0, 0], [0, 1e6], [1e6, 5e6], [5e6, 20e6], [20e6, 50e6], [50e6, Infinity]];
/** Every band of Merlin's the range covers part of (a shared edge alone is not a part). */
const bandsIn = (list: readonly string[], bands: [number, number][], r: [number, number]) =>
  list.filter((_, i) => Math.max(bands[i][0], r[0]) < Math.min(bands[i][1], r[1]));
/** How they sell, where Merlin has the same thing (lib/tableFields.ts RN_MOTIONS and "Sales-led"). Anything else is dropped. */
const MOTION_OF: Record<string, string> = {
  sales_led: "Sales-led",
  product_led: "PLG",
  product_led_growth: "PLG",
  plg: "PLG",
  product_led_sales: "PLG to sales",
  inside_sales: "Inside sales",
  enterprise_sales: "Enterprise sales",
  channel: "Channel",
  channel_led: "Channel",
  channel_partner: "Channel",
  partner_led: "Channel",
};
/** The ideal client a profile states. A code Merlin has no value for is left out, never guessed. */
export function icpOfProfile(p: Record<string, unknown>, industries: string[]): RnIcp {
  const uniq = (x: string[]) => [...new Set(x)];
  return {
    industries: uniq(industries.map((x) => industryOf(x)).filter((x): x is string => !!x)).slice(0, 10),
    employees: uniq(words(p.employee_count_ranges).flatMap((c) => ((r) => (r ? bandsIn(RN_EMPLOYEES, EMPLOYEE_BANDS, r) : []))(rangeOf(c)))),
    revenue: uniq(words(p.revenue_size_ranges).flatMap((c) => (/^pre_?revenue$/.test(c) ? [RN_REVENUE[0]] : ((r) => (r ? bandsIn(RN_REVENUE, REVENUE_BANDS, r) : []))(rangeOf(c))))),
    motion: uniq(words(p.go_to_market_types).map((c) => MOTION_OF[c]).filter((x): x is string => !!x)),
  };
}
/** Results an engagement names, as short plain lines. */
const resultsOf = (v: unknown): string[] =>
  (Array.isArray(v) ? v : [])
    .map((x) => str(typeof x === "string" ? x : (x as { text?: unknown })?.text, 300))
    .filter((x): x is string => !!x)
    .slice(0, 10);

/** The lookup's 200 answer as Merlin keeps it, or null when it isn't a found operator. */
export function readLookup(raw: unknown, one = false): RnData | null {
  if (!raw || typeof raw !== "object") return null;
  const j = raw as Record<string, unknown>;
  if (j.found !== true) return null;
  const p = (
    j.profile && typeof j.profile === "object" ? j.profile : {}
  ) as Record<string, unknown>;
  const rate = p.hourly_rate as
    | { amount?: unknown; currency?: unknown }
    | null
    | undefined;
  const amount = Number(rate?.amount);
  const rep = p.reputation_index as
    | { score?: unknown; badge?: unknown }
    | null
    | undefined;
  const score =
    typeof rep?.score === "number" && Number.isFinite(rep.score)
      ? rep.score
      : null;
  const badge = str(rep?.badge, 40);
  const engs = Array.isArray(j.engagements) ? j.engagements : [];
  const industries = (Array.isArray(p.industries) ? p.industries : [])
    .map((x) => str((x as { name?: unknown })?.name, 80))
    .filter((x): x is string => !!x)
    .slice(0, 20);
  return {
    roleCategory: str(p.role_category, 60),
    headline: str(p.headline, 300),
    industries,
    ...(one ? { icp: icpOfProfile(p, industries) } : {}),
    rate:
      rate && Number.isFinite(amount) && amount > 0 && amount < 100_000
        ? {
            amount: Math.round(amount),
            currency: str(rate.currency, 6)?.toUpperCase() ?? "USD",
          }
        : null,
    reputation: score !== null && badge ? { score, badge } : null,
    profileUrl: rnProfileUrl(p.profile_url),
    engagements: engs.slice(0, 50).map((e) => {
      const x = (e && typeof e === "object" ? e : {}) as Record<
        string,
        unknown
      >;
      const company = str(x.company, 120);
      const current = x.is_current === true;
      const results = one ? resultsOf(x.results) : [];
      return {
        ...(results.length && company && !WITHHELD.test(company) ? { results } : {}),
        company: company && !WITHHELD.test(company) ? company : null,
        role: str(x.role, 120),
        start: month(x.start_date),
        end: current ? null : month(x.end_date),
        current,
        anon: !company || WITHHELD.test(company),
      };
    }),
  };
}

/** Revenue Nomad's role categories as Merlin's functions (every one on FUNCTIONS); anything else is read like a title. */
const CATEGORY: Record<string, string> = {
  sales: "Sales",
  sales_leadership: "Sales",
  marketing: "Marketing",
  revenue_operations: "RevOps",
  revops: "RevOps",
  sales_operations: "RevOps",
  marketing_operations: "RevOps",
  customer_success: "Customer Success",
  customer_experience: "Customer Success",
  partnerships: "Partnerships",
  business_development: "Partnerships",
  growth: "Growth",
  demand_generation: "Growth",
  product_marketing: "Product Marketing",
  enablement: "Enablement",
  sales_enablement: "Enablement",
  ai_gtm: "AI GTM",
  gtm_engineering: "AI GTM",
  technology: "Technology",
  engineering: "Technology",
  finance: "Finance",
  operations: "Operations",
  people: "People",
  hr: "People",
  human_resources: "People",
  product: "Product",
  legal: "Legal",
  executive: "Executive",
  general_management: "Executive",
};
/** The function for a role category: { fn, sure } (sure: Revenue Nomad's category names it; else read from its words). */
export function fnOfCategory(
  cat: string | null,
): { fn: string; sure: boolean } | null {
  if (!cat) return null;
  const k = cat
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  const hit = CATEGORY[k];
  if (hit && FUNCTIONS.includes(hit)) return { fn: hit, sure: true };
  const guess = functionOf(k.replace(/_/g, " "));
  return guess && FUNCTIONS.includes(guess) ? { fn: guess, sure: false } : null;
}

/** A company name as two names compare: lower case, letters and digits, legal endings aside. */
export const coFold = (n: string) =>
  n
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(
      /\b(?:inc|llc|ltd|limited|corp|corporation|co|gmbh|plc|sa|bv|ag|pty)\b\.?/g,
      "",
    )
    .replace(/[^\p{L}\p{N}]+/gu, "");

/** Two month ranges overlap (an open end is now; a range with no start overlaps anything at the same company). */
export function monthsOverlap(
  a: { start: string | null; end: string | null },
  b: { start: string | null; end: string | null },
  nowMonth: string,
): boolean {
  if (!a.start || !b.start) return true;
  const aEnd = a.end ?? nowMonth;
  const bEnd = b.end ?? nowMonth;
  return a.start <= bEnd && b.start <= aEnd;
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
export const monthName = (m: string | null) =>
  m && /^\d{4}-\d{2}$/.test(m)
    ? `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`
    : "";
export const rateWords = (r: RnData["rate"]) =>
  r
    ? `${r.currency === "USD" ? "$" : `${r.currency} `}${r.amount.toLocaleString("en-US")} an hour`
    : null;
/** The months of a seat as the review says them: "Mar 2023 to now", "Jan 2021 to Jun 2022". */
export const monthsWords = (
  e: Pick<RnEngagement, "start" | "end" | "current">,
) =>
  e.start
    ? `${monthName(e.start)} to ${e.current || !e.end ? "now" : monthName(e.end)}`
    : e.current
      ? "Current"
      : "";

/** A seat the member already has on Merlin, for the duplicate check. */
export interface MySeat {
  company: string;
  start: string | null;
  end: string | null;
  /** A seat they claimed (done, or an admin still checks it): the client alone makes it the same one, for a found seat's months are rough. */
  claimed?: true;
}
/** What the member has now that a row would change. */
export interface HaveNow {
  fn: string | null;
  industries: string[];
  headline: string | null;
  /** What linking kept before (the words the review shows), so a row already added never asks again. */
  rate?: string | null;
  badge?: string | null;
}

export type RowKey =
  | "fn"
  | "industries"
  | "rate"
  | "headline"
  | "badge";
export interface SeatRow {
  key: string;
  company: string;
  role: string | null;
  fn: string | null;
  start: string | null;
  end: string | null;
  current: boolean;
  /** On by default. */
  on: boolean;
  /** Already one of the member's seats (same company, overlapping months): shown, never added. */
  dupe: boolean;
}
export interface FactRow {
  key: RowKey;
  label: string;
  value: string;
  on: boolean;
}
export interface Review {
  seats: SeatRow[];
  /** Engagements whose company Revenue Nomad withholds: never added, counted. */
  skipped: number;
  facts: FactRow[];
  /** The function a seat takes when its title names none. */
  fn: string | null;
  industries: string[];
  /** The badge, while its row is in the review. */
  badge: string | null;
}

/** The review's rows, on by default unless ambiguous. Pure: the same data and the same seats give the same rows. */
export function planReview(
  d: RnData,
  mine: MySeat[],
  have: HaveNow,
  nowMonth: string,
): Review {
  const cat = fnOfCategory(d.roleCategory);
  const seats: SeatRow[] = [];
  let skipped = 0;
  const taken: MySeat[] = [...mine];
  d.engagements.forEach((e, i) => {
    if (e.anon || !e.company) {
      skipped++;
      return;
    }
    const k = coFold(e.company);
    if (!k) {
      skipped++;
      return;
    }
    const dupe = taken.some(
      (m) => coFold(m.company) === k && (!!m.claimed || monthsOverlap(m, e, nowMonth)),
    );
    const fn = functionOf(e.role) ?? cat?.fn ?? null;
    seats.push({
      key: `e${i}`,
      company: e.company,
      role: e.role,
      fn,
      start: e.start,
      end: e.end,
      current: e.current,
      dupe,
      on: !dupe && !!(e.role || fn) && !!e.start,
    });
    if (!dupe) taken.push({ company: e.company, start: e.start, end: e.end });
  });
  const facts: FactRow[] = [];
  if (cat && cat.fn !== have.fn)
    facts.push({
      key: "fn",
      label: "Your function",
      value: cat.fn,
      on: cat.sure && !have.fn,
    });
  const inds = [
    ...new Set(
      d.industries.map((x) => industryOf(x)).filter((x): x is string => !!x),
    ),
  ]
    .filter((x) => !have.industries.includes(x))
    .slice(0, 10);
  if (inds.length)
    facts.push({
      key: "industries",
      label: "Industries for your ideal client",
      value: inds.join(", "),
      on: true,
    });
  const rw = rateWords(d.rate);
  if (rw && rw !== have.rate)
    facts.push({
      key: "rate",
      label: "Your hourly rate, only you see it",
      value: rw,
      on: true,
    });
  const line =
    d.headline && !headlineRefused(d.headline)
      ? d.headline.slice(0, 120)
      : null;
  if (line && line !== have.headline)
    facts.push({
      key: "headline",
      label: "One line about you",
      value: line,
      on: !have.headline,
    });
  if (d.reputation && d.reputation.badge !== have.badge)
    facts.push({
      key: "badge",
      label: "Your badge, only you see it",
      value: `Revenue Nomad ${d.reputation.badge}`,
      on: true,
    });
  return {
    seats,
    skipped,
    facts,
    fn: cat?.fn ?? null,
    industries: inds,
    badge: facts.some((f) => f.key === "badge") ? d.reputation!.badge : null,
  };
}
/** The card's one line refuses these (lib/table.ts settings: no email, link or phone). */
export const headlineRefused = (v: string) =>
  /[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(v) ||
  /https?:\/\/|www\./i.test(v) ||
  /(\+?\d[\d ().-]{8,}\d)/.test(v);

/** State.rnlink[memberId]: the member's last lookup (kept 7 days, not found too) and what they added from it. */
export interface RnLinkRec {
  /** 2: looked up with the one-tap set-up on (its results and ideal client kept, and "none" only from a true not found). */
  v?: 2;
  /** When Merlin last looked their sign-in email up (ISO). Empty: not asked yet (signin.ts), only Not now or Check again is kept. */
  at: string;
  found: boolean;
  /** Only while found: what the review reads. */
  data?: RnData;
  /** The last Check again (ISO): once a day. */
  manualAt?: string;
  /** Not now on the card (ISO). */
  dismissed?: string;
  /** Add to Merlin: when, and how many seats it added in all. */
  imported?: { at: string; seats: number; facts: number };
  /** A link they made before Dec 22, 2026 (signin.ts): a "none" leaves it alone. Gone once the sign-in email finds a profile. */
  mine?: true;
  /** What they chose to keep for themselves alone: the words, the badge and its link. */
  kept?: {
    rate?: string;
    badge?: string;
    score?: number;
    url?: string | null;
  };
  /** Use my profile (the one-tap set-up): when, and what it added in all, for the summary. */
  one?: { at: string; clients: number; results: number };
  /**
   * Their badge shows on their card, to other members. Set only by Use my profile (its summary says "Shows on your card")
   * or by the member in Settings. Absent for everyone who linked before it: they were told only they see it.
   */
  cardBadge?: boolean;
}

/** What Use my profile would bring in, for "Welcome, Sam." and the set-up behind it. The member's own only. */
export interface RnOne {
  clients: number;
  rate: string | null;
  /** Their badge, level and score together: said before the tap, for the tap puts it on their card. */
  badge: RnBadgeOf | null;
  icp: RnIcp;
}

/** What the page reads from GET /api/rnlink. Only ever the signed-in member's own. */
export interface RnLinkWire {
  /** False: the link is off (RN_PLATFORM and the key), and the page shows nothing. */
  on: boolean;
  /** found: a Revenue Nomad operator; none: not one; later: Revenue Nomad didn't answer, nothing to show. */
  status?: "found" | "none" | "later";
  /** Linked: the member added their profile (tapped Add to Merlin). */
  linked?: boolean;
  /** Not now was tapped on this card. */
  dismissed?: boolean;
  /** Check again is open (once a day). */
  canCheck?: boolean;
  /** The badge as stored when linked, only for the member. */
  badge?: { badge: string; url: string | null } | null;
  /** The review, while there is something new to add. */
  review?: Review | null;
  /** What linking kept for them alone (shown behind How this works): their rate. */
  kept?: { rate: string | null } | null;
  /** The one-tap set-up (RN_RN_ONE): what the profile holds, while found. */
  one?: RnOne | null;
  /** Whose answer this is (Me.id): a page open as another member never shows it. */
  who?: string;
  /** Their badge, level and score (RN_RN_ONE), and whether it shows on their card. Absent with no badge: nothing to turn on. */
  seal?: RnBadgeOf;
  cardBadge?: boolean;
}

/**
 * Set-up's "Use your Revenue Nomad profile" tile (owner, 2026-12-19): found, not linked yet, with something to review. The
 * tile then opens the review sheet directly, with nothing to paste, and says RN_FOUND_LINE. Otherwise it asks for the link.
 */
export const rnFound = (w: RnLinkWire | null | undefined): w is RnLinkWire & { review: Review } => !!w?.on && w.status === "found" && !w.linked && !!w.review;
/** The tile's line while rnFound. */
export const RN_FOUND_LINE = "Merlin found your profile. Review and add.";

/** Every word the cards and the review show (CLAUDE.md: short cards, no em dashes, name the subject). */
export const RN_WORDS = {
  tab: "Revenue Nomad",
  headline: "Bring in your Revenue Nomad profile",
  linked: "Linked to Revenue Nomad",
  add: "Review and add",
  later: "Not now",
  check: "Check again",
  checked: "Checked today. Check again tomorrow.",
  sheet: "Your Revenue Nomad profile",
  save: "Add to Merlin",
  saving: "Adding to Merlin",
  seats: "Your seats",
  about: "About you",
  dupe: "Already in your seats",
  nothing: "Your Revenue Nomad profile is all on Merlin.",
  how: "Merlin looks up your sign-in email on Revenue Nomad. Nothing is saved until you tap Add to Merlin. Your rate and badge show only to you.",
} as const;

/** "4 past engagements are ready to add." The card's one line, 12 words or fewer. The badge is never named here. */
export function readyLine(r: Review): string {
  const n = r.seats.filter((s) => !s.dupe).length;
  if (n) return `${n} past ${n === 1 ? "engagement is" : "engagements are"} ready to add.`;
  return "Your profile details are ready to add.";
}
/** "Skipped 1 engagement with a hidden company." */
export const skippedLine = (n: number) =>
  n
    ? `Skipped ${n} ${n === 1 ? "engagement" : "engagements"} with a hidden company.`
    : null;
/** What Add to Merlin did, said once. */
export function doneLine(seats: number, facts: number): string {
  const a = seats ? `${seats} ${seats === 1 ? "seat" : "seats"}` : null;
  const b = facts ? `${facts} ${facts === 1 ? "detail" : "details"}` : null;
  return a || b
    ? `Added ${[a, b].filter(Boolean).join(" and ")} from Revenue Nomad.`
    : "Nothing new to add from Revenue Nomad.";
}

/* ---------- one system with Revenue Nomad (RN_RN_ONE) ---------- */

/** Where a member creates a Revenue Nomad profile, in a new tab (owner, 2026-12-22). A new profile answers the lookup only once it is verified, published and searchable, under the same email. */
export const RN_CREATE_URL = "https://www.revenuenomad.com/signup";
/** The industries, sizes, revenue and motion of an ideal client, any of them set. */
export const rnIcpAny = (x: RnIcp | null | undefined) => !!x && [x.industries, x.employees, x.revenue, x.motion].some((l) => l.length);

export const RN_ONE = {
  use: "Use my profile",
  using: "Setting you up",
  hand: "Set up by hand",
  tile: "Merlin found your profile. One tap sets you up.",
  ask: "What do you do as a fractional?",
  ready: "Your Merlin is ready.",
  change: "Change something",
  go: "Show me companies",
  clients: "Each one opens warm paths",
  ideal: "Your ideal client",
  rate: "Only you see your rate",
  badgeSub: "Shows on your card",
  fn: "Your function",
  results: "Drafts in your Evidence Bank",
  how: "Merlin adds your past clients, results, ideal client, one line and hourly rate from Revenue Nomad. Only you see your rate and results. Your past clients and one line show on your card.",
  privateHow: "Merlin looks up your sign-in email on Revenue Nomad. Nothing is saved until you tap Add to Merlin. Your rate shows only to you. Your badge and its score show on your card only while the switch is on.",
  open: "Open my profile",
  switch: "Show my badge and score on my card",
  noneHead: "Create your Revenue Nomad profile",
  noneLine: "Merlin found no Revenue Nomad profile for your email.",
  noneGo: "Create my profile",
  noneHow: "Sign up with the same email you use on Merlin. Once your profile is verified, published and searchable on Revenue Nomad, Check again in Settings finds it. That can take time.",
  stillNone: "Merlin found no Revenue Nomad profile yet.",
  dismiss: "Not now",
} as const;
export const helloWords = (first: string) => `Welcome, ${first}. Your Revenue Nomad profile is here.`;
export const clientsWords = (n: number) => `${n} past ${n === 1 ? "client" : "clients"}`;
export const resultsWords = (n: number) => `${n} ${n === 1 ? "result" : "results"}`;
/** Behind How this works on the first screen, only while there is a badge: what the tap shows to others, before the tap. */
export const badgeHow = (b: RnBadgeOf) => `Your ${b.level} badge and its score, ${b.score}, show there too. Settings turns them off.`;
export const badgeWords = (b: RnBadgeOf) => `Your ${b.level} badge, ${b.score}`;
/** "4 past clients, your rate, ideal client and Elite badge, 85": only what the profile really holds. Null when it holds none of them. */
export function helloLine(o: RnOne): string | null {
  const own = [o.rate ? "rate" : "", rnIcpAny(o.icp) ? "ideal client" : "", o.badge ? `${o.badge.level} badge, ${o.badge.score}` : ""].filter(Boolean);
  if (own.length) own[0] = `your ${own[0]}`;
  const parts = [o.clients ? `${o.clients} past ${o.clients === 1 ? "client" : "clients"}` : "", ...own].filter(Boolean);
  if (!parts.length) return null;
  const t = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return t.replace(/^./, (c) => c.toUpperCase());
}

const DAY_MS = 86_400_000;
/** Me.rnOne: `none` a true "no profile", for the one prompt to create one: never on day one, during set-up, or after they closed it. */
export function rnOneMe(rec: RnLinkRec | undefined, joinedAt: string | null | undefined, setUp: boolean, nowMs: number): { none?: true } {
  const day2 = !!joinedAt && nowMs - Date.parse(joinedAt) >= DAY_MS;
  return {
    ...(setUp && day2 && rec?.v === 2 && !rec.found && !rec.imported && !rec.dismissed ? { none: true as const } : {}),
  };
}
/** The badge on their card, as other members see it: linked, still found on Revenue Nomad, and switched on by them. */
export const cardBadgeOf = (rec: RnLinkRec | undefined): RnBadgeOf | null => (rec?.found && rec.imported && rec.cardBadge === true ? badgeOf(rec.kept?.badge, rec.kept?.score) : null);

/** The answer to Use my profile (lib/rnlink rnUse). */
export interface UseResult {
  ok: boolean;
  /** Seats added now: the page waits for its table to hold them. */
  ids: string[];
  notes: string[];
  /** What the tap added in all (a second tap after a dropped connection keeps the first one's count). */
  clients: number;
  rate: string | null;
  /** The badge, only when it now shows on their card. */
  badge: RnBadgeOf | null;
  icp: RnOne["icp"];
  /** Their function after the tap, and whether their one line went on their card with it. */
  fn: string | null;
  line: boolean;
}
