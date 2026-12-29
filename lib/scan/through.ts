/**
 * A public job board that turns Merlin's own reader away, read through Firecrawl (owner, Dec 28, 2026; RN_JOBS_WIDE=1).
 *
 * Only inside a scan (withThrough), and only for the pages a scan reads anyway: a board's list, a company's own job feed on
 * file, and the posting of an open role. Merlin always asks by itself first. When the answer is a refusal (403, 429, or a
 * "checking your browser" page), the same address is read once more: by Firecrawl's own reader for that board when its
 * library has one that gives the posting's text (LIBRARY), else by its ordinary page read.
 *
 * Never: a page that asks for a sign-in or payment (401, 402, a login address), a LinkedIn page, a captcha worked out by
 * Merlin, a disguise of Merlin's own, or a board switched off in RN_JOBS_OFF, which is off on this route too. Company
 * websites Merlin reads for anything else never come here (lib/about/fetch.ts keeps its own rule).
 *
 * Every read is counted in the wide searches' credits (lib/scan/wideStore.ts), at most half a day's room for all boards
 * together, and per board: how often it was needed, how often it gave the page, and what it cost.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { callCapability, readPage, realCost, type Cost, type LookupOpts } from "../starter/provider";
import { isLinkedIn, type OffBoards } from "./wide";
import type { WideStore } from "./wideStore";

export interface BoardTally {
  /** Times it refused Merlin's own reader, times Firecrawl gave the page, and the credits that took. */
  needed: number;
  gave: number;
  credits: number;
}
export interface Through {
  read: (url: string) => Promise<{ status: number; url: string; text: string } | null>;
  tally: Record<string, BoardTally>;
}
const running = new AsyncLocalStorage<Through>();
export const withThrough = <T>(t: Through | null, run: () => Promise<T>): Promise<T> => (t ? running.run(t, run) : run());

const CHALLENGE = /<title>\s*(?:just a moment|attention required|access denied|checking your browser|verify you are human|pardon our interruption)|\bcf-chl-|\b_cf_chl_opt\b|challenge-platform\/h\//i;
/** The answer is the site turning a reader away, not a page of its own. */
export const refused = (status: number, text = ""): boolean => status === 403 || status === 429 || ((status === 503 || status === 200) && CHALLENGE.test(text.slice(0, 20_000)));
const SIGN_IN = /\/(?:log[-_]?in|sign[-_]?in|signup|sign[-_]?up|register|auth|account|checkout|subscribe)(?:[/?#]|$)/i;

/** The page through Firecrawl when a refused read is inside a scan that may, else null. */
export async function throughScan(url: string, status: number, text = ""): Promise<{ status: number; url: string; text: string } | null> {
  const t = running.getStore();
  return t && refused(status, text) ? t.read(url) : null;
}

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj => (x && typeof x === "object" && !Array.isArray(x) ? (x as Obj) : {});
const arr = (x: unknown): Obj[] => (Array.isArray(x) ? x.map(obj) : []);
const str = (x: unknown): string => (typeof x === "string" ? x : typeof x === "number" ? String(x) : "");
const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

interface Library {
  provider: string;
  capability: string;
  options: (m: RegExpMatchArray) => Obj;
  credits: number;
  match: RegExp;
  /** Its answer written as the board's own feed says it, so the scan's reader of that feed reads both. Null: not a full list. */
  feed: (d: Obj) => string | null;
}
/**
 * Firecrawl's own readers that give a posting's text, which the screen needs. Its others leave the text out (Greenhouse,
 * Ashby, Workable, SmartRecruiters) or there is none (fractionaljobs.io, findfractionaljobs.com, We Work Remotely, Remote OK,
 * Recruitee, Personio): those go by the page read, which gives the same feed Merlin reads.
 */
export const LIBRARY: Library[] = [
  {
    provider: "remotive-com", capability: "jobs/search_jobs", credits: 5,
    match: /^https:\/\/remotive\.com\/api\/remote-jobs$/i,
    options: () => ({ include_html: true }),
    feed: (d) => (Array.isArray(d.jobs) ? JSON.stringify({ jobs: arr(d.jobs).map((j) => ({ ...j, description: str(j.description_html) || str(j.description_text) || str(j.description) })) }) : null),
  },
  {
    provider: "lever-co", capability: "jobs/postings", credits: 1,
    match: /^https:\/\/api\.lever\.co\/v0\/postings\/([^/?]+)\?mode=json$/i,
    options: (m) => ({ company: decodeURIComponent(m[1]), include_body: true, limit: 100 }),
    feed: (d) =>
      Array.isArray(d.postings) && d.has_more !== true
        ? JSON.stringify(arr(d.postings).map((j) => ({ text: str(j.title), hostedUrl: str(j.hosted_url), createdAt: j.created_at_ms, descriptionPlain: str(obj(j.body).full_text) || str(obj(j.body).description_text), categories: { commitment: str(j.commitment), department: str(j.department), team: str(j.team), location: str(j.location) } })))
        : null,
  },
  {
    provider: "teamtailor-com", capability: "jobs/jobs", credits: 5,
    match: /^https:\/\/([a-z0-9-]+)\.teamtailor\.com\/jobs\.rss$/i,
    options: (m) => ({ tenant: m[1], include_description: true }),
    feed: (d) =>
      Array.isArray(d.items)
        ? `<rss><channel>${arr(d.items).map((j) => `<item><title>${xml(str(j.title))}</title><link>${xml(str(j.url))}</link><pubDate>${xml(str(j.date_published))}</pubDate><description>${xml(str(j.description_html))}</description><department>${xml(str(j.department) || str(obj(j.department).name))}</department></item>`).join("")}</channel></rss>`
        : null,
  },
  {
    provider: "breezy-hr", capability: "jobs/list_positions", credits: 5,
    match: /^https:\/\/([a-z0-9-]+)\.breezy\.hr\/json$/i,
    options: (m) => ({ slug: m[1], include_description: true, limit: 200 }),
    feed: (d) => (Array.isArray(d.items) ? JSON.stringify(arr(d.items).map((j) => ({ name: str(j.title), url: str(j.url), published_date: j.published_date, department: str(j.department), description: str(j.description_html), type: obj(j.employment_type), location: obj(j.location), salary: str(j.salary) }))) : null),
  },
];

/** A page read's most credits: 1, or 5 when the site needs Firecrawl's harder read. */
const PAGE_MOST_CREDITS = 5;
const BYTES = 12_000_000;

/** The reader of refused boards for one scan. `store` holds the credits, `off` the boards that asked Merlin to stop. */
export function throughFirecrawl(o: { store: WideStore; off: OffBoards; apiKey: string; fetch?: typeof fetch; url?: string }): Through {
  const tally: Through["tally"] = {};
  /** Half of what the day had left when the scan began, so the searches always have the rest. */
  let left = Math.floor(o.store.room() / 2);
  const asked = new Map<string, Promise<{ status: number; url: string; text: string } | null>>();
  const opts = (key: string): LookupOpts => ({ apiKey: o.apiKey, fetch: o.fetch, url: o.url, requestId: `jobs-through-${key}`, timeoutMs: 90_000, maxBytes: BYTES });
  const id = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  let stopped = false;
  /** Readers that lost an answer in this run: what it cost is not known, so they are not asked again. */
  const lost = new Set<string>();
  const read: Through["read"] = async (url) => {
    let host: string;
    try {
      const u = new URL(url);
      if (!/^https?:$/.test(u.protocol) || SIGN_IN.test(u.pathname)) return null;
      host = u.hostname.toLowerCase().replace(/^www\./, "");
    } catch {
      return null;
    }
    if (isLinkedIn(url) || o.off.link(url)) return null;
    // One line a board: a company's own address on a hiring system counts under the system.
    const board = host.split(".").slice(-2).join(".");
    const n = (tally[board] ??= { needed: 0, gave: 0, credits: 0 });
    n.needed++;
    const pay = async <T extends { cost: Cost }>(who: string, hold: number, go: () => Promise<T>): Promise<T | null> => {
      if (stopped || lost.has(who) || hold > left) return null;
      left -= hold;
      if (!(await o.store.take(hold, "boards"))) return (left += hold), null;
      const r = await go();
      // Set aside before the read, and put back only when the answer says what it cost or was a plain refusal.
      const real = realCost(r.cost, hold);
      if (r.cost.lost) lost.add(who);
      o.store.settle(hold, real, "boards");
      left += hold - real;
      n.credits += real;
      await o.store.save();
      return r;
    };
    for (const l of LIBRARY) {
      const m = url.match(l.match);
      if (!m) continue;
      const got = await pay(l.provider, l.credits, async () => {
        const c = await callCapability({ provider: l.provider, capability: l.capability, options: l.options(m) }, opts(id()), l.credits);
        if (!c.ok) {
          if (c.out.s === "error" && c.out.spent) stopped = true;
          return { cost: c.cost, text: null };
        }
        return { cost: c.cost, text: l.feed(obj(c.r.data)) };
      });
      if (got?.text) {
        n.gave++;
        return { status: 200, url, text: got.text };
      }
    }
    const p = await pay("page", PAGE_MOST_CREDITS, () => readPage(url, opts(id())));
    if (!p) return null;
    if (!p.ok) {
      if (p.spent) stopped = true;
      return null;
    }
    // Refused there too, or sent to a sign-in: the board stays unread.
    if (refused(p.status, p.text) || p.status === 401 || p.status === 402 || SIGN_IN.test(p.url)) return null;
    n.gave++;
    return { status: p.status, url: p.url, text: p.text };
  };
  return {
    tally,
    read: (url) => {
      let p = asked.get(url);
      if (!p) asked.set(url, (p = read(url).catch(() => null)));
      return p;
    },
  };
}
