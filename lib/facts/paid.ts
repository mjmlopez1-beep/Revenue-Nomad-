/**
 * The paid page reader (RN_PAID_READER=1, on top of RN_SITE_FACTS=1 and FIRECRAWL_API_KEY; off by default): one page of a
 * company's own site that Merlin's own fetcher came back from with nothing, because the site turned it away or because the
 * page is drawn by script. Firecrawl's scrape endpoint returns the page as a browser gets it:
 *
 *   POST https://api.firecrawl.dev/v2/scrape
 *   { "url": "https://acme.com/team", "formats": ["rawHtml"] }
 *
 * and answers { success, data: { rawHtml, metadata: { creditsUsed, statusCode } } }: 1 credit a page (41 pages, 41 credits,
 * Dec 2026).
 *
 * What never goes out: an address robots.txt closes (the caller asked that first), the page of one person or an address that
 * names one, anything about a person. The address alone is sent.
 *
 * What it may cost: PAID_PAGES_NIGHT pages a run, PAID_PAGES_COMPANY a company, only while the month's budget allows paid work
 * of the lowest priority (lib/worker/runs.ts paidOk). Every page is counted on the run (lib/worker/meter.ts notePaid). It
 * stops for the run when the key's credits are used up, the key is refused, or the service asks it three times to slow down.
 */
import { ownKeys } from "../ownKeys";
import { FIRECRAWL_SCRAPE_URL } from "../starter/provider";
import { notePaid } from "../worker/meter";
import { usdOfCredits } from "../worker/spend";
import { onePersonsPage } from "../leaders/wide";

/** Pages bought in one run, at most: at 1 credit a page and the price in lib/worker/spend.ts, 20 cents a night. */
export const PAID_PAGES_NIGHT = 200;
/** Pages bought for one company in one run, at most: its home page, its team page and one more. */
export const PAID_PAGES_COMPANY = 3;
const TIMEOUT_MS = 60_000;
/** A page larger than this is cut there, as Merlin's own fetcher does (lib/leaders/types.ts LEADERS_MAX_BYTES). */
const MAX_CHARS = 3_000_000;
/** Price of a page when the answer does not say. */
const PAGE_CREDITS = 1;

/** What Merlin's own fetcher says of a page the site keeps from it, after robots.txt allowed it. */
const BLOCKED = /^(?:bot challenge|access denied|http (?:401|403|406|429|503))$/;
export const blockedPage = (reason: string | null | undefined): boolean => !!reason && BLOCKED.test(reason);

/** A page as a browser gets it, and the address it ended at. */
export interface PaidPage {
  url: string;
  html: string;
}
export interface PaidReader {
  /** The page, or null (not bought, not there, or no answer). */
  read: (url: string) => Promise<PaidPage | null>;
  /** What the run bought so far. */
  used: { asked: number; read: number; credits: number };
}
export interface PaidOpts {
  apiKey: string;
  /** Whether the month's budget still allows it, asked before each page. */
  allowed: () => Promise<boolean>;
  /** Tests pass a fake. */
  fetch?: typeof fetch;
  most?: number;
}

const obj = (x: unknown): Record<string, unknown> | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null);
const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : null);

export function paidReader(o: PaidOpts): PaidReader {
  const used = { asked: 0, read: 0, credits: 0 };
  let stopped = false;
  let slow = 0;
  const read = async (url: string): Promise<PaidPage | null> => {
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      return null;
    }
    if (stopped || used.asked >= (o.most ?? PAID_PAGES_NIGHT) || !/^https?:$/.test(u.protocol) || u.username || u.password || onePersonsPage(url)) return null;
    // Counted before the first wait, so four companies at a time never go over the night's number together.
    used.asked++;
    if (!(await o.allowed().catch(() => false))) {
      stopped = true;
      return null;
    }
    // The address alone: no query, no fragment.
    const address = `${u.origin}${u.pathname}`;
    let res: Response;
    try {
      res = await (o.fetch ?? fetch)(FIRECRAWL_SCRAPE_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${o.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ url: address, formats: ["rawHtml"] }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      return null;
    }
    // Credits used up, or the key refused: nothing more this run.
    if (res.status === 402 || res.status === 401 || res.status === 403) stopped = true;
    if (res.status === 429 && ++slow >= 3) stopped = true;
    const body = obj(ownKeys(await res.json().catch(() => null)));
    if (!res.ok || !body) return null;
    const data = obj(body.data) ?? body;
    const meta = obj(data.metadata);
    const credits = num(meta?.creditsUsed) ?? num(body.creditsUsed) ?? PAGE_CREDITS;
    used.credits += credits;
    notePaid(credits, usdOfCredits(credits));
    // A page that is not there is paid for all the same, and says nothing.
    const status = num(meta?.statusCode);
    const html = typeof data.rawHtml === "string" ? data.rawHtml.slice(0, MAX_CHARS) : "";
    if ((status !== null && (status < 200 || status >= 300)) || !/<[a-z]/i.test(html)) return null;
    let ended = address;
    try {
      ended = new URL(typeof meta?.url === "string" ? meta.url : address).href;
    } catch {
      /* the address asked for */
    }
    used.read++;
    return { url: ended, html };
  };
  return { read, used };
}
