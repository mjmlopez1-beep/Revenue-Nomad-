/**
 * Proposals, rebuilt (RN_PROPOSALS3): what a proposal keeps beside the existing StoredProposal
 * (StoredProposal.p3), and what the client's page is given (Client3, frozen into the send's
 * document so its SHA-256 covers it). No imports from lib/table.ts.
 *
 * Private to the member, never in a client response: `quotes`, `src`, `log`, `flags`, `removed`,
 * `audit`, a block's `notes`, a money row's `source`, and why a case was picked. The client's
 * payload is built field by field in client.ts from an allow-list; nothing is copied whole.
 */
import type { Cadence, Discount, Money, MoneyPick, MoneyRow, MoneySection, QuoteColumn } from "./money";

export const BLOCK_KINDS = ["cover", "summary", "heard", "outcomes", "plan", "how", "operator", "proof", "investment", "terms", "accept", "custom"] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];
export const KIND_TITLE: Record<BlockKind, string> = { cover: "Cover", summary: "Summary", heard: "What we heard", outcomes: "Outcomes", plan: "30/60/90 plan", how: "How we'll work", operator: "Meet your operator", proof: "Proof", investment: "Investment", terms: "Terms", accept: "Accept", custom: "Section" };
/** Blocks whose words come from code (the money rows, the cases, the member's terms), never from the model. */
export const CODE_KINDS: readonly BlockKind[] = ["proof", "investment", "accept"];

export interface OutlineSection {
  id: string;
  kind: BlockKind;
  title: string;
  /** One line on what it will say. */
  line: string;
}
export interface P3Quote {
  /** The call's timestamp, when the line had one. */
  at: string;
  who: string;
  text: string;
}
export interface P3Block {
  id: string;
  kind: BlockKind;
  /** The small label above ("WHAT WE HEARD"). */
  title: string;
  /** The block's headline. */
  heading: string;
  /** Plain text. A line starting "- " is a bullet. */
  body: string;
  quotes?: { text: string; who: string }[];
  /** Presenter notes: the member's own, never sent to a client. */
  notes?: string;
  /** How the words are laid out: plain text, an accordion of steps, the operator's bio, or a three-column grid. Absent: by kind (layoutOf). */
  layout?: BlockLayout;
  /** The block's look, set from its style button. Absent: paper, normal width, normal spacing. */
  style?: BlockStyle;
}
export const BLOCK_LAYOUTS = ["text", "title", "timeline", "bio", "features"] as const;
export type BlockLayout = (typeof BLOCK_LAYOUTS)[number];
export interface BlockStyle {
  /** "accent": the client's colour. "image": the member's uploaded picture (a data URL, kept small). */
  bg?: "paper" | "accent" | "dark" | "image";
  image?: string;
  width?: "narrow" | "normal" | "wide";
  space?: "s" | "m" | "l";
}
export const layoutOf = (b: { kind: BlockKind; layout?: BlockLayout }): BlockLayout => b.layout ?? (b.kind === "plan" ? "timeline" : b.kind === "operator" ? "bio" : b.kind === "how" ? "features" : "text");
/** A block the member saved to their library, or one block of a saved template: structure and the member's own words. */
export interface SavedBlock {
  id: string;
  name: string;
  kind: BlockKind;
  title: string;
  heading: string;
  body: string;
  layout?: BlockLayout;
  style?: BlockStyle;
  at: string;
}
/** A saved template: the page's structure (titles, layouts, looks), never a client's name, fees, dates or words. */
export interface SavedTemplate {
  id: string;
  name: string;
  blocks: { kind: BlockKind; title: string; layout?: BlockLayout; style?: BlockStyle }[];
  at: string;
}
export interface P3Library {
  blocks: SavedBlock[];
  templates: SavedTemplate[];
}
/** A success story chosen from the member's Evidence Bank, as the page will show it. */
export interface P3Proof {
  id: string;
  title: string;
  /** The client's name only when the case is marked named; else how the case describes them. */
  client: string;
  named: boolean;
  story: string;
  outs: { k: string; was: string; now: string }[];
  /** Why it was picked ("Same industry, same motion"). The member's own. */
  why: string;
}
export interface Brand {
  /** The client's own site the look was read from, or null for Merlin's neutral. */
  domain: string | null;
  source: "site" | "neutral";
  /** The cover's background and the words on it. */
  cover: string;
  onCover: string;
  /** Buttons and marks, and the words on them. */
  accent: string;
  onAccent: string;
  /** Headings on the page's paper. */
  ink: string;
  paper: string;
  /** The client's logo as a data URL (their own site's icon), or null. */
  logo: string | null;
  /** What was found, for the member: "theme-color", "manifest", "CSS variables", "logo". */
  from: string[];
  at: string;
}
export interface P3Flag {
  id: string;
  block: string;
  /** What to settle, in a few words. */
  text: string;
  /** What was not found in the sources. Absent on drafts checked before names and claims were: a figure. */
  kind?: "figure" | "name" | "quote" | "claim";
  /** The words it stood for, for the member alone. */
  words?: string;
  /** "title": in the section's own title, left as it was. "option": a pricing option's name (`block` is the option's id), a plain one until the member names it. Everything else reads "[to confirm]" in the page. */
  at?: "title" | "option";
}
export interface P3Accepted {
  at: string;
  sendId: string | null;
  by: string;
  how: "signed" | "by hand";
  pick: MoneyPick;
  /** The money as accepted, kept whole: never recomputed from rows edited later. */
  money: Money;
  lines: string[];
}
export interface P3Contract {
  /** "ct_" and 12 characters. */
  id: string;
  title: string;
  createdAt: string;
  /** Numbered clauses built from the accepted option and the member's terms. */
  clauses: { title: string; text: string }[];
}
export type P3State = "draft" | "live" | "accepted" | "awaiting_countersignature" | "executed" | "deposit_paid" | "started" | "declined" | "expired";
export const STATE_SAY: Record<P3State, string> = {
  draft: "Draft",
  live: "Live",
  accepted: "Accepted",
  awaiting_countersignature: "Awaiting countersignature",
  executed: "Contract executed",
  deposit_paid: "Deposit paid",
  started: "Engagement started",
  declined: "Declined",
  expired: "Expired",
};

export interface P3 {
  v: 3;
  /** "outline": the short outline the member corrects. "page": the block page is built. */
  stage: "outline" | "page";
  /** Who wrote it: Merlin, or the labelled manual outline (AI off or failed). */
  by: "merlin" | "manual";
  /** Why it is manual, in plain words. */
  manualWhy?: string;
  /** The Terms text as Merlin's code last wrote it: while the block still reads so, it follows the fees. */
  termsText?: string;
  role: string;
  outline: OutlineSection[];
  /** The change log: "Section created: Pricing". Newest last. */
  log: { at: string; text: string }[];
  money: Money;
  /** When the work starts, as said ("Monday, January 11"). Null: to confirm. */
  start: string | null;
  daysAWeek: string | null;
  blocks: P3Block[];
  proof: P3Proof[];
  /** The member removed Proof on purpose: no "add one" chip. */
  proofOff?: boolean;
  /** Lines from the call worth quoting. The member's alone; never the whole transcript. */
  quotes: P3Quote[];
  /** What a figure or a quote may trace to: every number said on the call, in the member's cases and terms and typing, and the lines a quote may come from (normalised). `facts`, `names`, `self`: numbers with what they count, the names heard, the writer (check.ts knownTo). */
  src: { figures: number[]; lines: string[]; used: string[]; from: string; facts?: string[]; names?: string[]; self?: string[]; /** A price heard on the call and not sure enough to fill in: "Is this your price?". Gone once the member sets a price. */ ask?: { rows: MoneyRow[]; quote?: string; at?: string }; /** Amounts the call named that are not the price: a budget, a refusal. Never a fee unless the member types it. */ notPrice?: number[] };
  flags: P3Flag[];
  /** What the check took out, for the member. */
  removed: string[];
  brand: Brand | null;
  /** The client's site, as typed or found. */
  site: string | null;
  marks: { depositPaidAt?: string; startedAt?: string; hand?: { state: "accepted" | "declined"; at: string; note: string }; caseLater?: string };
  accepted?: P3Accepted;
  contract?: P3Contract;
  /** This one amends an accepted proposal; that one was amended by this. */
  amends?: { id: string; title: string; acceptedAt: string };
  amendedBy?: { id: string; at: string };
  audit: { at: string; kind: string; note: string }[];
  /** The Accept block's settings: other people named on the agreement beside the signer, and whether the signer must tick the member's terms. E-signature is always on. */
  acceptCfg?: P3AcceptCfg;
  /**
   * The record of what was served from the Evidence Bank: which cases (by id, with the case's own
   * updated-at as its version) were given to Merlin when the page was written, and which were shown
   * to the client when it went live. The member's alone.
   */
  served?: { given: { id: string; title: string; version: string }[]; shown: { id: string; title: string; version: string }[] };
  /** Set aside from the list by the member. Nothing else changes. */
  archivedAt?: string;
  /** Offered on Won, on the member's tap: a case study's start from the accepted proposal, results left blank. Nothing is added to the bank from here. */
  caseDraft?: { client: string; problem: string; scope: string; term: string; results: "" };
}

export interface P3AcceptCfg {
  /** Named on the agreement beside the signer. They are shown, not asked to sign: one person signs for the client. */
  others: { name: string; email: string }[];
  /** The signer ticks "I agree to the terms" (the member's standing terms on the page) as well as the e-signature consent. On unless turned off. */
  agreeTerms: boolean;
}

/* ---------- the client's page ---------- */

/** Everything the client's page gets. Built in client.ts from an allow-list. */
export interface Client3 {
  v: 3;
  role: string;
  company: string;
  /** `email`: the member's own address, so the client can write back (the mail icon on the sender card). */
  author: { name: string; title: string; initials: string; firm: string; email?: string };
  brand: Omit<Brand, "from" | "at" | "domain">;
  start: string | null;
  daysAWeek: string | null;
  /** `layout` and `style` are the block's look as the member set it (fixed choices only; a picture is the member's own upload). Absent on pages frozen before they existed. */
  blocks: { id: string; kind: BlockKind; title: string; heading: string; body: string; quotes: { text: string; who: string }[]; layout?: BlockLayout; style?: BlockStyle }[];
  proof: { title: string; client: string; story: string; outs: { k: string; was: string; now: string }[] }[];
  money: {
    rows: { id: string; label: string; amount: number; cadence: Cadence; fromMonth?: number; toMonth?: number; optional?: boolean; defaultOn?: boolean; credit?: boolean; option?: string; qty?: number; discount?: Discount; section?: string }[];
    termMonths: number | null;
    noticeDays: number | null;
    options?: { id: string; name: string; about?: string; recommended?: boolean; features?: string[] }[];
    sections?: MoneySection[];
    discount?: Discount;
    hide?: QuoteColumn[];
    tabNames?: { recurring?: string; once?: string };
    plan?: { name?: string; features?: string[] };
  };
  /** The Accept block: names beside the signer (names only, never an email), and whether the terms are ticked. Absent on pages frozen before it existed. */
  accept?: { also: string[]; agreeTerms: boolean; hasTerms: boolean };
}
