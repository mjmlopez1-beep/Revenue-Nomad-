/** What GET /api/table?firstday=step and ?firstday=home answer (lib/firstdayPage.ts). Pure: the pages and the checks read it. */

export interface FirstdayCo {
  id: string;
  /** Null: locked for this member. Never named, and nothing here names it. */
  name: string | null;
  /** "Birchwell Software is hiring a fractional Head of RevOps." A locked one reads "This company". */
  head: string;
  /** "SaaS · 51 to 200 people · Colorado" */
  facts: string;
  /** "Posted Dec 28", for an open role with its day. */
  when?: string;
}
/** Someone on file who decides, by name. */
export interface FirstdayWho {
  name: string;
  title: string | null;
  linkedin?: string;
  /** From the member's own Google or LinkedIn: how they know each other. Nobody at the company is on file. */
  known?: string;
}
/** One question about the member's own client. An answer is the ordinary fact, and earns 1 credit. */
export interface FirstdayAsk {
  entity: "company" | "engagement";
  id: string;
  field: string;
  ask: string;
  options: string[];
  /** The client it is about. */
  co: { id: string; name: string };
}
export interface FirstdayStep {
  /** Nothing to unlock (no company, too few credits, all open already): Home, with no more words. */
  skip?: true;
  picks: FirstdayCo[];
  price: number;
  credits: number;
  /** The company they opened: `spent` is what their own credit history says. */
  opened?: FirstdayCo & { who?: FirstdayWho; role?: string; spent: number };
  asks: FirstdayAsk[];
  /** Credits these answers earned so far, from their credit history. */
  earned: number;
  /** They named no client yet, and could still earn. */
  addClient?: true;
  /** Nothing is known of who they look for: the companies are open roles, and nothing says they fit. */
  plain?: true;
  /** Closing the step starts their trial. */
  trial: boolean;
}

/** Said with enough people behind it, and only then (lib/rates.ts). Dollars a month. */
export interface FirstdayPay {
  median: number;
  p25?: number;
  p75?: number;
}
export interface FirstdayPick extends FirstdayCo {
  who?: FirstdayWho;
  /** A LinkedIn search for who decides there: a link out. Left out for a locked one, whose name it would hold. */
  find?: string;
  /** Today's free company, still closed: it opens for no credits. */
  free?: true;
  /** It is in their pipeline: the deal. */
  deal?: string;
  /** Their note went out: the deal is at Sent or past it. */
  sent?: true;
}
export interface FirstdayLead extends FirstdayPick {
  /** Rates are on Pro. */
  payPro?: true;
  pay?: FirstdayPay;
  /** The latest thing that happened there, when there is one with a day. */
  changed?: { what: string; when: string };
  /** Like a client of theirs, else what of their ideal client it meets (`fits`), else the functions it hired fractionals for. */
  why?: { client: string | null; clientId?: string; fits?: true; ticks: string[] };
  note?: { subject: string; body: string };
}
export interface FirstdayHome {
  /** Best first. The first is worked out in full. Never empty while Merlin holds a company they can be shown. */
  lead: FirstdayLead | null;
  more: FirstdayPick[];
  /** From this member's own ideal client. A count of none is left out. */
  counts: { fit?: number; roles?: number; people?: number };
  fn: string | null;
  price: number;
  credits: number;
  slack: "off" | "ask" | "on";
}

export const firstHeading = (n: number, first: string): string => (n === 1 ? `Your first company, ${first}.` : n ? `Your first ${n} companies, ${first}.` : `Welcome, ${first}.`);
export const earnedWords = (n: number): string => `You earned ${n} ${n === 1 ? "credit" : "credits"} back.`;
export const whyWords = (w: NonNullable<FirstdayLead["why"]>): string => (w.client ? `They're a lot like ${w.client}` : w.fits ? "They match what you're looking for" : w.ticks.some((t) => /^Hiring for /.test(t)) ? "They need what you do" : "They've hired fractionals before");
export const pickedWords = (n: number): string => (n === 1 ? "Here's a company for you." : `Here are ${n} companies hiring now.`);
export const fitWords = (n: number): string => (n === 1 ? "Here's a company that fits you." : `Here are ${n} companies that fit you.`);
