/**
 * Proposals, rebuilt (RN_PROPOSALS3): what a proposal keeps beside the existing StoredProposal
 * (StoredProposal.p3), and what the client's page is given (Client3, frozen into the send's
 * document so its SHA-256 covers it). No imports from lib/table.ts.
 *
 * Private to the member, never in a client response: `quotes`, `src`, `log`, `flags`, `removed`,
 * `audit`, a block's `notes`, a money row's `source`, and why a case was picked. The client's
 * payload is built field by field in client.ts from an allow-list; nothing is copied whole.
 */
import type { KeptLook, OwnBrand, PageBrand, Whose } from "../brand/types";
import type { Cadence, Discount, Money, MoneyPick, MoneySection, QuoteColumn } from "./money";
import type { OwnAmount, PriceRead } from "../reader/price";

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
  /** The headline stands alone: a section of the member's own that needs no small label. `title` still names it in the editor. */
  bare?: true;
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
/** Where a template block's words come from next time: the member's own, written new for each client, the case study that fits best, or signing. */
export const TPL_FROM = ["yours", "new", "match", "sign"] as const;
export type TplFrom = (typeof TPL_FROM)[number];
/** What a template sells. */
export const TPL_SELLS = ["retainer", "audit", "project", "advisory", "cover", "sprint"] as const;
export type TplSells = (typeof TPL_SELLS)[number];
export const SELLS_NAME: Record<TplSells, string> = { retainer: "Monthly retainer", audit: "Audit, then monthly", project: "Project", advisory: "Advisory hours", cover: "Cover for a leader", sprint: "90 day sprint" };
export type { PriceRead };
/** One block of a saved template. `body`: the member's own words, with [client], [date] and the like where the old client's were. Never an old client's name. */
export interface TemplateBlock {
  kind: BlockKind;
  title: string;
  layout?: BlockLayout;
  style?: BlockStyle;
  from?: TplFrom;
  body?: string;
  /** The small label over it on the page, when the page has no name for its kind. None: its title stands alone. */
  label?: string;
  groups?: TplGroups;
}
/** One of the packages they sell, by their own name for it. `pick`: the one they recommend. */
export interface TplPack {
  name: string;
  price: PriceRead;
  pick?: true;
  /** What they say of it, and what is in it, in their words. */
  about?: string;
  has?: string[];
}
/** A saved template: the page's structure (titles, layouts, looks), never a client's name, fees, dates or words. From a file or one of Merlin's kinds, the member's own words too. */
export interface SavedTemplate {
  id: string;
  name: string;
  blocks: TemplateBlock[];
  at: string;
  /** What it sells, what they usually charge for it, and the seat it is for ("Fractional CFO"). */
  sells?: TplSells;
  price?: PriceRead;
  /** Two or three packages the client picks from. Then `price` is the one they recommend, if any. */
  packs?: TplPack[];
  role?: string;
  /** Where it came from: a page in Merlin, a file they uploaded, or one of Merlin's kinds. */
  source?: "page" | "file" | "merlin";
  /** The member's own firm, as their file says it: known the next time they upload one. */
  firm?: string;
}
/**
 * Which blanks stood for the same words: a number for each blank, in the order they stand. Blanks with one number are one question, and
 * one answer fills them all. The words themselves are kept nowhere. 0, or none: that blank is asked for by itself.
 */
export interface TplGroups {
  title?: number[];
  body?: number[];
}
/** A line that came out because Merlin could not tell whose a name in it is: it goes back with one tap. The name itself is not kept here: "[name]" stands for it. */
export interface PendingLine {
  text: string;
  /** Which line of the part it stood before, and how many sentences of that line come before it. */
  at: number;
  s?: number;
  mark?: string;
  /** How many names are blank in it that may be the member's own. 0: the line goes back with its blanks. */
  n: number;
  /** The groups of its blanks, in their order (TplGroups). */
  groups?: number[];
}
export interface PendingPart {
  title: string;
  /** What the part is called when its own title can't stay. */
  called: string;
  /** The small label over it on the page: the file's own, or what the part is. "" for a title that stands alone. */
  label: string;
  kind: BlockKind;
  from: TplFrom;
  body: string;
  /** Written new each time, but these words of theirs are free of the old client: there if they would rather keep them. */
  spare?: string;
  /** Their own amounts for the [amount] blanks of `body`, in order: an extra day, a share, a cap. */
  rates?: OwnAmount[];
  lines?: PendingLine[];
  /** The price stands in this part, and the file has no part of its own for it: on the page it comes right after. */
  priced?: true;
  groups?: TplGroups & { spare?: number[] };
}
/** One upload waiting for "Looks right". Scrubbed words only: no file, no file name, no old client's name. Replaced by the next upload, gone once saved, and after 7 days. */
export interface PendingTemplate {
  id: string;
  at: string;
  source: "file" | "merlin";
  name: string;
  role?: string;
  sells: TplSells;
  price: PriceRead | null;
  packs?: TplPack[];
  /** The file gave no price, or more than one amount that could be it: nothing is saved until the member said which. */
  unpriced?: true;
  parts: PendingPart[];
  /** The work they have done for others, as the file tells it: saved to their Evidence Bank with the template. */
  stories: { title: string; body: string; quote?: string; said?: string; client?: string }[];
  firm?: string;
  /** The old client's names as salted hashes: a name put back is checked against them, and nobody can read them here. */
  salt: string;
  marks: string[];
}
export interface P3Library {
  blocks: SavedBlock[];
  templates: SavedTemplate[];
  pending?: PendingTemplate;
  /** The member's own firm's look (RN_P3_BRAND). Never in a library answer: the Look panel gets it (./look.ts). */
  own?: OwnBrand;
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

/** An answer to a blank is a name, a date or an amount, never a paragraph. The field stops there. */
export const ANSWER_LONG = 120;
/** One place of a blank in a block's words (its heading, a line break, its body): where it starts, how long it is, and its group. Answered, it still knows its group, so the answer can be changed everywhere at once. */
export type BlankSpot = [at: number, len: number, group: number];

export interface P3 {
  v: 3;
  /** "outline": the short outline the member corrects. "page": the block page is built. */
  stage: "outline" | "page";
  /** Who wrote it: Merlin, or the labelled manual outline (AI off or failed). */
  by: "merlin" | "manual";
  /** Why it is manual, in plain words. */
  manualWhy?: string;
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
  /** What a figure or a quote may trace to: every number said on the call, in the member's cases and terms and typing, and the lines a quote may come from (normalised). */
  src: { figures: number[]; lines: string[]; used: string[]; from: string };
  flags: P3Flag[];
  /** What the check took out, for the member. */
  removed: string[];
  brand: Brand | null;
  /** The look the page wears and what the member changed (RN_P3_BRAND, ./look.ts). `brand` then holds the same colors for older code. */
  look?: KeptLook;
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
  /** Started from one of the member's templates that holds words: its blanks are answered before the page is shared. */
  tpl?: {
    id: string;
    name: string;
    sells?: TplSells;
    /** The template's price where their own words say it too ("What we charge: $9,000 a month"). When the page's price changes, those words are asked about. */
    fees?: number[];
    /**
     * Their paper charges in pounds, euros or francs, and the page writes dollars. `rows`: each fee row that waits for an amount
     * in dollars, with what the paper says. `words`: amounts in that money in their rules on paying. The member's alone.
     */
    asks?: { rows: Record<string, string>; words: string[] };
    /** Where the template's blanks stand in each block, by the block's id (blanks.ts). */
    spots?: Record<string, BlankSpot[]>;
    /** What each group is a blank for, by its number: "[your tool]". It still says so when it is answered. */
    kinds?: Record<string, string>;
    /** What "Take these out" took a moment ago, so that one tap puts it back. Gone with the next change. */
    last?: { blocks: Record<string, { title: string; heading: string; body: string; spots: BlankSpot[] }> };
  };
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
  /**
   * RN_P3_BRAND: `page` is the whole finished look the page wears, and `whose` it is. Absent without the switch, and on pages
   * frozen before it. A frozen one points at its logo (../brand/logos.ts); an answered one has it.
   */
  brand: Omit<Brand, "from" | "at" | "domain"> & { page?: PageBrand; whose?: Whose };
  start: string | null;
  daysAWeek: string | null;
  /** `layout` and `style` are the block's look as the member set it (fixed choices only; a picture is the member's own upload). Absent on pages frozen before they existed. */
  blocks: { id: string; kind: BlockKind; title: string; heading: string; body: string; quotes: { text: string; who: string }[]; layout?: BlockLayout; style?: BlockStyle; bare?: true }[];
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
