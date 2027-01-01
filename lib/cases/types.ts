/**
 * The two-page case study (RN_CASES): what a case keeps on top of lib/evidence/types.ts EvidenceCase, in `page`.
 *
 * Rules every reader keeps:
 *  - Each figure and each quote says where it comes from (CaseSource). Never an email's words or an address.
 *  - A hidden client is out of every part here too (./paper.ts takes `t`, the scrub, for all of them).
 *  - Private to the member like the case itself. Nothing here is in a log, an email, admin or another member's answer.
 *
 * Pure: no imports with an outside package.
 */

/** Where a figure or a quote comes from. */
export const SOURCE_KINDS = ["crm", "books", "report", "estimate", "member", "chat", "file", "email"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];
export interface CaseSource {
  kind: SourceKind;
  /** A few words on it ("Your wrap-up email"). Never an address or a link. */
  what?: string;
  /** "2025-09" or "2025". */
  when?: string;
}
/** The four a member picks from. */
export const SOURCE_PICKS: { k: SourceKind; t: string }[] = [
  { k: "crm", t: "Their CRM" },
  { k: "books", t: "Their books" },
  { k: "report", t: "A report I ran" },
  { k: "estimate", t: "My best estimate" },
];

/** A number that changed. Before and after as typed; `change` when only the change is known ("up 45%"). */
export interface CaseNum {
  k: string;
  before: string;
  after: string;
  unit?: string;
  change?: string;
  src?: CaseSource;
  /** The member said they don't know the before. */
  noBefore?: true;
  /** The date said with the before ("in late June"), and with the after ("by Nov 28, 2022") or the whole change ("Q1 to Q3 2026"). */
  was?: string;
  when?: string;
  /** Its own two dates ("2024", "2025-06"), when they are not the work's start and end. Shown on the public page (lib/proof). */
  on?: [string, string];
}
export type ChartKind = "year" | "month" | "share";
export interface CaseChart {
  kind: ChartKind;
  /** What the figures show ("New-client revenue"). */
  label: string;
  /** l: "2023", "2025-03" or "Before". t: as typed ("$1.9M"). v: the number behind it (a share: 0 to 100, the first key's). */
  points: { l: string; t: string; v: number }[];
  /** A share's two sides ("The owner", "The team"). */
  keys?: [string, string];
  src?: CaseSource;
}
export interface PageQuote {
  text: string;
  by: string;
  title: string;
  /** Where the person is based, when known: only for the California rule, never shown to others. */
  where?: string;
  src?: CaseSource;
}
export const LOOKS = [
  { k: "full", t: "Full color" },
  { k: "light", t: "Light" },
  { k: "classic", t: "Classic" },
] as const;
export type Look = (typeof LOOKS)[number]["k"];

export interface CaseStudy {
  /** The question the interview is on (1 to 7). Gone once the page is made. */
  at?: number;
  /** What the client does, one line. */
  does?: string;
  /** The member's own headline. Without one, the first number writes it. */
  head?: string;
  /** The picks and words behind "The situation" and "What <first> built", as clauses. Gone once either is written as prose. */
  wrong?: string[];
  did?: string[];
  /** What is different now, when there is no number. */
  now?: string;
  nums?: CaseNum[];
  chart?: CaseChart;
  owned?: { name: string; detail: string }[];
  steps?: { date: string; what: string }[];
  quote2?: PageQuote;
  still?: string[];
  /** What the member did for them, in a few words each, and who worked on it with them: the public page (lib/proof). */
  services?: string[];
  team?: { name: string; title: string }[];
  /** Where the case's first quote comes from. */
  qsrc?: CaseSource;
  look?: Look;
  /** The member's own color (PALETTE key). */
  color?: string;
  /** The client's color and logo, read from the client's own website while the client shows by name. */
  brand?: { domain: string; c: string; a: string; logo: string | null; at: string };
  /** The client's website was looked at for its color and logo, or the member hid the client. Absent before that. */
  asked?: true;
  /** Kept out of the notes Merlin drafts. */
  notes?: false;
  /** The member typed or picked their own title here: it is shown as they wrote it. */
  titled?: true;
  /** "Not now" on Add the detail. */
  later?: true;
}

export const CASE_LIMITS = {
  does: 120,
  head: 120,
  wrong: 3,
  did: 5,
  clause: 120,
  now: 90,
  nums: 3,
  numLabel: 60,
  num: 20,
  change: 40,
  when: 40,
  chartLabel: 60,
  years: 6,
  months: 12,
  owned: 8,
  ownedName: 40,
  ownedDetail: 80,
  steps: 8,
  step: 90,
  still: 5,
  stillItem: 50,
  services: 3,
  service: 40,
  team: 2,
  quote: 300,
  srcWhat: 80,
  link: 300,
} as const;

/** What a case still needs before it can be shown to anyone: Merlin asks these, and nothing else. */
export type Gap = { k: "client" | "wrong" | "did" | "result" | "quoteBy" } | { k: "before" | "source"; i: number };
