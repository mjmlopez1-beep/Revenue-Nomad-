/**
 * The Revenue Nomad link (lib/rnlink): what Merlin keeps from a member's own Revenue Nomad operator profile, and the review
 * a member taps through before anything is saved. Pure and shared by the server and the page (no Node imports, no key).
 *
 *   readLookup     the Operator Lookup API's 200 answer, cut down to what the review uses (never the name, the location,
 *                  fit tags, results, work samples, portfolio or reviews), with null fields and empty arrays handled.
 *   planReview     the rows of the review: each engagement as a seat of the member's own (an anonymous one skipped and
 *                  counted; one the member already has, same company and overlapping months, never added twice), then
 *                  the function, the industries, the hourly rate, the availability, the one line and the badge. Every row
 *                  is on by default except one that is ambiguous (a guess, or one that would replace what they wrote).
 *
 * Words a member reads live here too (RN_WORDS), so the copy checks read them.
 */
import { FUNCTIONS, functionOf } from "../tableFields";
import { industryOf } from "../industryMap";

/** One engagement as Merlin keeps it: the client, the title, months (YYYY-MM), current, and whether the company was withheld. */
export interface RnEngagement {
  company: string | null;
  role: string | null;
  start: string | null;
  end: string | null;
  current: boolean;
  anon: boolean;
}
export interface RnData {
  roleCategory: string | null;
  headline: string | null;
  industries: string[];
  rate: { amount: number; currency: string } | null;
  availability: {
    status: string | null;
    from: string | null;
    hours: number | null;
  } | null;
  /** Score and badge together, as Revenue Nomad returns them; null when either is null. */
  reputation: { score: number; badge: string } | null;
  profileUrl: string | null;
  engagements: RnEngagement[];
  /** How many reviews the profile has, kept only for the two-page case studies (RN_CASES): the count alone. */
  reviews?: number;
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
export const WITHHELD =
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

/**
 * The profile a pasted link opens (set-up's "Use your Revenue Nomad profile"): revenuenomad.com/operators/<id or name>, with or
 * without https:// and www. `end` is that last part. Null for any other address, Merlin's own among them.
 */
export function rnOperatorLink(v: unknown): { url: string; end: string } | null {
  const m = /^(?:https?:\/\/)?((?:www\.)?revenuenomad\.com)\/operators?\/([a-z0-9][a-z0-9_-]{1,79})\/?(?:[?#]\S*)?$/i.exec(String(v ?? "").trim());
  return m ? { url: `https://${m[1].toLowerCase()}/operators/${m[2]}`, end: m[2].toLowerCase() } : null;
}

/** The lookup's 200 answer as Merlin keeps it, or null when it isn't a found operator. `reviewCount`: also how many reviews it has, only for a member with the two-page case studies (lib/table.ts casesFor). */
export function readLookup(raw: unknown, reviewCount = false): RnData | null {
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
  const av = p.availability as
    | { status?: unknown; available_from?: unknown; hours_per_week?: unknown }
    | null
    | undefined;
  const rep = p.reputation_index as
    | { score?: unknown; badge?: unknown }
    | null
    | undefined;
  const score =
    typeof rep?.score === "number" && Number.isFinite(rep.score)
      ? rep.score
      : null;
  const badge = str(rep?.badge, 40);
  const hours = Number(av?.hours_per_week);
  const engs = Array.isArray(j.engagements) ? j.engagements : [];
  const reviews = Number((j.review_summary as { count?: unknown } | null | undefined)?.count);
  return {
    roleCategory: str(p.role_category, 60),
    headline: str(p.headline, 300),
    industries: (Array.isArray(p.industries) ? p.industries : [])
      .map((x) => str((x as { name?: unknown })?.name, 80))
      .filter((x): x is string => !!x)
      .slice(0, 20),
    rate:
      rate && Number.isFinite(amount) && amount > 0 && amount < 100_000
        ? {
            amount: Math.round(amount),
            currency: str(rate.currency, 6)?.toUpperCase() ?? "USD",
          }
        : null,
    availability:
      av &&
      (str(av.status) ||
        month(av.available_from) ||
        (Number.isFinite(hours) && hours > 0))
        ? {
            status: str(av.status, 40),
            from: /^\d{4}-\d{2}-\d{2}/.test(String(av.available_from ?? ""))
              ? String(av.available_from).slice(0, 10)
              : null,
            hours:
              Number.isFinite(hours) && hours > 0 && hours <= 80
                ? Math.round(hours)
                : null,
          }
        : null,
    reputation: score !== null && badge ? { score, badge } : null,
    profileUrl: rnProfileUrl(p.profile_url),
    ...(reviewCount && Number.isInteger(reviews) && reviews > 0 && reviews < 1000 ? { reviews } : {}),
    engagements: engs.slice(0, 50).map((e) => {
      const x = (e && typeof e === "object" ? e : {}) as Record<
        string,
        unknown
      >;
      const company = str(x.company, 120);
      const current = x.is_current === true;
      return {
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

export const AVAILABILITY_WORDS: Record<string, string> = {
  available_now: "Available now",
  available_soon: "Available soon",
  open_to_offers: "Open to offers",
  limited: "Limited availability",
  not_available: "Not available",
  unavailable: "Not available",
};
export function availabilityWords(a: RnData["availability"]): string | null {
  if (!a) return null;
  const st = a.status
    ? (AVAILABILITY_WORDS[a.status] ??
      a.status.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()))
    : null;
  const from = a.from ? `from ${monthName(a.from.slice(0, 7))}` : null;
  const hrs = a.hours ? `${a.hours} hours a week` : null;
  return [st, from, hrs].filter(Boolean).join(", ") || null;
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
  availability?: string | null;
  badge?: string | null;
}

export type RowKey =
  | "fn"
  | "industries"
  | "rate"
  | "availability"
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
/** A row as the member read it: Add to Merlin sends these, and a row that reads otherwise now is not added. */
export const seatSeen = (s: Pick<SeatRow, "key" | "company" | "role" | "fn" | "start" | "end">) =>
  [s.key, s.company, s.role ?? s.fn, s.start, s.end].join("|");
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
  const aw = availabilityWords(d.availability);
  if (aw && aw !== have.availability)
    facts.push({
      key: "availability",
      label: "Your availability",
      value: aw,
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
  /** Case studies made from their public profile page (lib/evidence/fromRn.ts): when it was last read, and the jobs already read, so one they removed never comes back. */
  read?: {
    at: string;
    keys: string[];
    /** The clients on the profile that read has dealt with (scrambled), and how many reviews there were (RN_CASES). */
    seen?: string[];
    reviews?: number;
  };
  /** What they chose to keep for themselves alone: the words, the badge and its link. */
  kept?: {
    rate?: string;
    availability?: string;
    badge?: string;
    score?: number;
    url?: string | null;
  };
}

/** What the page reads from GET /api/rnlink. Only ever the signed-in member's own. */
export interface RnLinkWire {
  /** False: the link is off (RN_PLATFORM and the key), and the page shows nothing. */
  on: boolean;
  /** found: a Revenue Nomad operator; none: not one; later: Revenue Nomad didn't answer, nothing to show; ask: Merlin hasn't looked, and does only when they tap (a member from before Privacy 1.8). */
  status?: "found" | "none" | "later" | "ask";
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
  /** What linking kept for them alone (shown behind How this works): their rate and availability. */
  kept?: { rate: string | null; availability: string | null } | null;
}

/**
 * Set-up's "Use your Revenue Nomad profile" tile (owner, 2026-12-19): found, not linked yet, with something to review. The
 * tile then opens the review sheet directly, with nothing to paste, and says RN_FOUND_LINE. Otherwise it asks for the link.
 */
export const rnFound = (w: RnLinkWire | null | undefined): w is RnLinkWire & { review: Review } => !!w?.on && w.status === "found" && !w.linked && !!w.review;
/** The tile's line while rnFound. */
/** Where someone with no profile makes one. */
export const RN_SIGNUP = "https://www.revenuenomad.com/signup";
export const RN_FOUND_LINE = "Merlin found your profile. Check it and add it.";

/** Every word the cards and the review show (CLAUDE.md: short cards, no em dashes, name the subject). */
export const RN_WORDS = {
  tab: "Revenue Nomad",
  headline: "Bring in your Revenue Nomad profile",
  linked: "Linked to Revenue Nomad",
  add: "Review and add",
  later: "Not now",
  changed: "Your Revenue Nomad profile changed. Check the list again.",
  check: "Check again",
  find: "Find my profile",
  findLine: "Merlin looks it up with the email you sign in with.",
  noneYet: "No Revenue Nomad profile has the email you sign in with.",
  checked: "Checked today. Check again tomorrow.",
  sheet: "Your Revenue Nomad profile",
  save: "Add to Merlin",
  saving: "Adding to Merlin",
  seats: "Your seats",
  about: "About you",
  dupe: "Already in your seats",
  nothing: "Your Revenue Nomad profile is all on Merlin.",
  how: "Merlin looks up your sign-in email on Revenue Nomad. Nothing goes on your Merlin profile until you tap Add to Merlin. Your rate, availability and badge show only to you.",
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
