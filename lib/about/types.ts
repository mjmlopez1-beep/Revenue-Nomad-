/**
 * About texts from company websites: what the state keeps (State.about) and the live progress
 * of a run. No imports, so lib/table.ts and lib/about/run.ts can both use it.
 */

/** Who an About text from a company's website is written by (FieldValue.by). A system value like "seed" and "scan": nobody earns a credit for it. */
export const ABOUT_BY = "website";
/** How the record names that source. */
export const ABOUT_SOURCE = "Company website";

/** Companies one scheduled read takes (lib/about/run.ts DAILY_LIMIT). 20,000 companies with a website: 40 days for a full pass. */
export const ABOUT_DAILY_LIMIT = 500;
/** A company is tried again this long after a skip or a failure. */
export const RETRY_DAYS = 30;
/** A filled About text is read again after this long, and replaced only if the site's text changed. */
export const REFRESH_DAYS = 90;

/**
 * One company's last try. `why`: the reason for a skip or failure. `hash`: of the text read (to tell a change). `host`: where the page was read.
 * `sellsAt`: when the site was last tried for how the company sells (lib/about/sells.ts), `sellsOk` when its pages were read then
 * (the day "checked" names). Read again REFRESH_DAYS after a read, RETRY_DAYS after a try that did not reach the site.
 */
export interface AboutStatus {
  s: "filled" | "skipped" | "failed";
  why?: string;
  at: string;
  hash?: string;
  host?: string;
  sellsAt?: string;
  sellsOk?: true;
  /** The sales motion read from the website changed from one known value to another (lib/table.ts saveAbout): what Crystal Ball's product-led signal reads. */
  motionWas?: { from: string; to: string; at: string };
  /** The marketing tools and ad tags its homepage loads, as of the last read that reached it (lib/about/stack.ts). */
  stack?: { tools: import("./stack").StackTool[]; at: string };
  /** The homepage's marks (a "contact sales" call to action, short names), as of the last read. */
  marks?: import("./stack").SiteMarks;
  /** The site was last read with the company's own facts on (RN_SITE_FACTS): a company hiring now without them is read once more. */
  facts?: true;
  /** The newest change between two reads (siteDiff), kept a year. */
  diff?: import("./stack").SiteDiff;
  /** The website on file led to a login page (lib/about/run.ts loginReason). */
  login?: true;
  /**
   * The company's own marketing site, found because the website on file (`of`) is a login page: a
   * system suggestion only, never written over the website. `url` is the page read, `from` how it was
   * found (the LinkedIn page's website, the login page's canonical address, or the same name on .io, .co
   * or .com). Read in place of the website for as long as the website on file stays `of`.
   */
  site?: AboutSite & { of: string };
}

/** How a company's marketing site was found when its website on file is a login page. */
export type AboutSiteFrom = "linkedin" | "canonical" | "tld";
export interface AboutSite {
  domain: string;
  url: string;
  from: AboutSiteFrom;
}

/** The company facts read from its own website (lib/about/sells.ts), each one value on its pick list. Deal size and sales cycle are never read. */
export const SITE_SELL_FIELDS = ["sellsTo", "customerSize", "businessModel", "motion"] as const;
export type SiteSellField = (typeof SITE_SELL_FIELDS)[number];
export interface SellFacts {
  sellsTo: string[];
  customerSize: string | null;
  businessModel: string | null;
  motion: string | null;
}

export interface AboutRunSummary {
  startedAt: string;
  endedAt: string | null;
  total: number;
  done: number;
  filled: number;
  /** Refreshed and still the same text (no change written). */
  unchanged: number;
  skipped: number;
  failed: number;
}

/** State.about. */
export interface AboutState {
  /** By internal company id. */
  companies: Record<string, AboutStatus>;
  lastRun: AboutRunSummary | null;
}

/** A company to read: internal id, name, website host, and its last status if any. `sells`: also read how it sells (sellsEnabled, and due). */
export interface AboutTarget {
  companyId: string;
  name: string;
  domain: string;
  prev: AboutStatus | null;
  sells?: boolean;
  /** The website the company's LinkedIn page lists (seed field linkedinWebsite), when on file and not the website itself. */
  linkedinSite?: string;
  /** The marketing site found before, read in place of a website that is a login page. */
  site?: { domain: string; from: AboutSiteFrom };
  /** The company's tier (lib/worker/tiers.ts), with RN_TIERS on. */
  tier?: number;
  /** A headquarters is on file (RN_SITE_FACTS=1): the contact page is not read for one. */
  placed?: true;
}

/** What one company's try came to. `text` only when filled. */
export interface AboutOutcome {
  companyId: string;
  s: AboutStatus["s"];
  why?: string;
  text?: string;
  hash?: string;
  host?: string;
  /** The read was also for how the company sells (AboutTarget.sells). */
  sellsTried?: true;
  /** What its pages say, when they were read (empty values where the site doesn't say). Left out when the site was not reached. */
  sells?: SellFacts;
  /** The website led to a login page. */
  login?: true;
  /** The marketing site read in its place, when one was found. */
  site?: AboutSite;
  /** The homepage's title, when the page was reached: read for the industry only (lib/industryMap.ts industryFromWords), never kept. */
  title?: string;
  /** The homepage's tools and marks (lib/about/stack.ts), when the page was reached. */
  stack?: import("./stack").StackTool[];
  marks?: import("./stack").SiteMarks;
  /** The investor graph (RN_INVESTOR_GRAPH=1) only: the backers the page names (lib/investors/graph.ts backersOnSite), and the page. */
  backers?: import("../investors/graph").SiteBacker[];
  backersUrl?: string;
  /** What its pages say of the company itself: where it is, its size, the year founded, the money raised (RN_SITE_FACTS=1, lib/facts). */
  facts?: import("../facts/types").SiteRead;
  /** What the homepage and the pricing page say for the company's dated history (RN_HISTORY=1, lib/past). */
  past?: import("../past/looks").PagePast;
}

/** The run under way in this process (one at a time), for Pilot metrics. */
export const aboutProgress: { running: boolean; run: AboutRunSummary | null } = ((globalThis as { __merlinAbout?: { running: boolean; run: AboutRunSummary | null } }).__merlinAbout ??= {
  running: false,
  run: null,
});

/** On when RN_ABOUT=1: the admin button works and a run follows each weekly scan. */
export const aboutEnabled = () => process.env.RN_ABOUT === "1";

/**
 * Reading how a company sells (who it sells to, customer size, business model, motion) from the
 * same daily read: on with RN_ABOUT=1, unless RN_ABOUT_SELLS=0 turns just this part off. Off, the
 * read is for About texts only and no such fact is written.
 */
export const sellsEnabled = (env: Record<string, string | undefined> = process.env) => env.RN_ABOUT === "1" && env.RN_ABOUT_SELLS !== "0";
