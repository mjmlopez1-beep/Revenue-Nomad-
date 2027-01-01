/**
 * Starter emails (lib/starter): the one call to the data provider, on the server only.
 *
 * Firecrawl's documented REST API runs an Alexandria data provider through the scrape endpoint
 * with an `alexandria` body in place of a URL (https://docs.firecrawl.dev/features/alexandria,
 * "Use it from the SDKs and API"):
 *
 *   POST https://api.firecrawl.dev/v2/scrape
 *   Authorization: Bearer <FIRECRAWL_API_KEY>
 *   x-request-id: <id>                      (idempotency: the same id is never billed twice)
 *   { "alexandria": { "provider": "findymail", "capability": "people/email-find",
 *                     "options": { "name": "<full name>", "domain": "<company domain>" } } }
 *
 * The answer wraps the SDK result in `data`: `data.alexandria[0]` holds the capability's `data`
 * (or `records`) or an `error` with a code. Findymail's people/email-find (catalogue contract,
 * /library/people/findymail/people/email-find.md) returns one verified work email under `contact`,
 * or null on a miss: 9 credits when an email comes back, a miss costs nothing.
 *
 * Fractionals with no firm website on file (group fp) go by their public profile link instead:
 * Anymail Finder's people/email-linkedin (catalogue contract, /library/companies/anymailfinder/people/email-linkedin.md),
 *
 *   { "alexandria": { "provider": "anymailfinder", "capability": "people/email-linkedin",
 *                     "options": { "linkedin_url": "<profile link>" } } }
 *
 * which returns email, email_status (valid, not_found or blacklisted), valid_email (the address
 * when valid), and person_company_name and person_job_title (the search path checks them): 2 credits when an email comes back; a miss, a blacklisted result and a repeat inside
 * 30 days cost nothing.
 *
 * Fractionals with neither, search first (group fs), through Firecrawl's web search with the same key
 * (https://docs.firecrawl.dev/api-reference/endpoint/search):
 *
 *   POST https://api.firecrawl.dev/v2/search
 *   { "query": "\"<full name>\" fractional", "limit": 5, "sources": ["web"] }
 *
 * which answers { success, data: { web: [{ url, title, description }] }, creditsUsed }: 2 credits for
 * up to 10 results, spent whether it finds anything or not. A second search for the firm's name finds
 * its website. Then the profile lookup and the name and domain finder above.
 *
 * Only a full name and a domain, or a profile link alone, or a search for a name or a firm's name, ever go out, and only for a person the rules let through (lib/starter/store.ts).
 * Nothing here logs: the caller counts outcomes, never names, emails or domains.
 */
import { LOOKUP_PRICE, PROFILE_PRICE, SEARCH_PRICE, type SearchResult } from "./types";
import { parseOwn } from "../ownKeys";

export const FIRECRAWL_SCRAPE_URL = "https://api.firecrawl.dev/v2/scrape";
export const FIRECRAWL_SEARCH_URL = "https://api.firecrawl.dev/v2/search";
/** Results asked for in one search. */
export const SEARCH_LIMIT = 5;
export const EMAIL_PROVIDER = { provider: "findymail", capability: "people/email-find" } as const;
/** The lookup by public profile link (group fp). */
export const PROFILE_PROVIDER = { provider: "anymailfinder", capability: "people/email-linkedin" } as const;

export type LookupOutcome =
  | { s: "hit"; email: string; verified: boolean; credits: number; company?: string; jobTitle?: string }
  | { s: "miss"; credits: number }
  | { s: "error"; code: "key" | "terms" | "rate" | "provider" | "network"; credits: number; /** The key's own credits are used up. */ spent?: true; /** One provider said it, not the key. */ one?: true };

export interface LookupOpts {
  apiKey: string;
  /** Tests pass a fake. */
  fetch?: typeof fetch;
  url?: string;
  /** The idempotency key for this person (no name in it). */
  requestId: string;
  timeoutMs?: number;
  /** The most of the answer that is read, for a call whose answer is a whole board (default ANSWER_MAX). */
  maxBytes?: number;
  /** Told what the call is known to have cost, once it is over (a caller that set credits aside). */
  onCost?: (c: Cost) => void;
}

const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : null);
const obj = (x: unknown): Record<string, unknown> | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null);

/** The most of one answer that is read. Real ones are a few thousand bytes; one that never ends must not fill the server's memory. */
export const ANSWER_MAX = 1_000_000;
/** An answer's JSON, read in pieces. null: it is not JSON, it broke off, or it is longer than ANSWER_MAX (the rest is never read). */
async function answerOf(res: Response, max = ANSWER_MAX): Promise<unknown> {
  const reader = res.body?.getReader();
  if (!reader) return null;
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (let r = await reader.read(); !r.done; r = await reader.read()) {
      size += r.value.length;
      if (size > max) {
        void reader.cancel().catch(() => {});
        return null;
      }
      parts.push(r.value);
    }
    return parseOwn(new TextDecoder().decode(Buffer.concat(parts)));
  } catch {
    return null;
  }
}

/** The contact record in one capability result, however it is wrapped. */
function contactOf(r: Record<string, unknown>): Record<string, unknown> | null {
  const d = obj(r.data);
  const rec = obj(r.records);
  const list = Array.isArray(r.records) ? r.records : null;
  return obj(d?.contact) ?? obj(rec?.contact) ?? obj(list?.[0]) ?? (d && typeof d.email === "string" ? d : null);
}
/** A record that says the address is not verified (a status or flag), else verified: the capability returns verified work emails only. */
function verifiedOf(c: Record<string, unknown>): boolean {
  if (c.verified === false || c.is_verified === false) return false;
  const st = String(c.status ?? c.verification ?? c.verification_status ?? "").toLowerCase();
  if (st && /(risky|catch[_ -]?all|unverified|invalid|unknown|accept[_ -]?all|guess)/.test(st)) return false;
  return true;
}
/** Credits the call says it spent, else the listed price for a hit (a miss is free). */
export function creditsOf(top: Record<string, unknown> | null, r: Record<string, unknown> | null, hit: boolean, price = LOOKUP_PRICE): number {
  const meta = obj(top?.metadata) ?? obj(r?.metadata);
  const said = num(r?.creditsUsed) ?? num(r?.credits) ?? num(meta?.creditsUsed) ?? num(top?.creditsUsed);
  return said ?? (hit ? price : 0);
}

/**
 * What a paid call is known to have cost. `said`: the credits its answer states. `refused`: it was plainly turned down before
 * any work (401, 402, 403, 429, or a code that says the same), so it cost nothing. `lost`: no answer that can be read came
 * back, so nobody knows. A caller that sets credits aside puts them back only for the first two.
 */
export interface Cost {
  said?: number;
  refused?: true;
  lost?: true;
}
/** The credits an answer states, wherever it states them; undefined when it does not. */
function saidOf(...places: (Record<string, unknown> | null | undefined)[]): number | undefined {
  for (const p of places) for (const k of ["creditsUsed", "creditsCost"]) {
    const n = num(p?.[k]) ?? num(obj(p?.metadata)?.[k]);
    if (n !== null) return n;
  }
  return undefined;
}
/** The credits to count for a call `held` credits were set aside for. */
export const realCost = (c: Cost, held: number): number => c.said ?? (c.refused ? 0 : held);
const REFUSED = new Set([401, 402, 403, 429]);

export type Called = ({ ok: true; top: Record<string, unknown>; r: Record<string, unknown> } | { ok: false; out: LookupOutcome }) & { cost: Cost };

/** One capability call through the scrape endpoint: its result, or the outcome when there is none to read (an error, a miss by code). */
export async function callCapability(alexandria: Record<string, unknown>, o: LookupOpts, price: number): Promise<Called> {
  const f = o.fetch ?? fetch;
  let res: Response;
  try {
    res = await f(o.url ?? FIRECRAWL_SCRAPE_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${o.apiKey}`, "Content-Type": "application/json", "x-request-id": o.requestId },
      body: JSON.stringify({ alexandria }),
      signal: AbortSignal.timeout(o.timeoutMs ?? 60_000),
    });
  } catch {
    return { ok: false, out: { s: "error", code: "network", credits: 0 }, cost: { lost: true } };
  }
  const body = obj(await answerOf(res, o.maxBytes));
  const said = saidOf(body);
  const cost: Cost = { ...(said !== undefined ? { said } : {}), ...(REFUSED.has(res.status) ? { refused: true as const } : {}) };
  if (res.status === 402) return { ok: false, out: { s: "error", code: "key", credits: 0, spent: true }, cost };
  if (res.status === 401 || res.status === 403) return { ok: false, out: { s: "error", code: "key", credits: 0 }, cost };
  if (res.status === 429) return { ok: false, out: { s: "error", code: "rate", credits: 0 }, cost };
  if (!res.ok || !body) return { ok: false, out: { s: "error", code: "provider", credits: 0 }, cost: said === undefined ? { lost: true } : cost };
  const top = obj(body.data) ?? body;
  const results = Array.isArray(top.alexandria) ? top.alexandria : null;
  const r = obj(results?.[0]);
  const told = saidOf(r, top, body);
  if (told !== undefined) cost.said = told;
  if (!r) return { ok: false, out: { s: "error", code: "provider", credits: 0 }, cost: told === undefined ? { lost: true } : cost };
  const err = r.error;
  if (err) {
    const code = String(obj(err)?.code ?? err);
    if (/THIRD_PARTY_DATA_TERMS_REQUIRED/i.test(code)) return { ok: false, out: { s: "error", code: "terms", credits: 0 }, cost: { ...cost, refused: true } };
    if (/NOT_FOUND|NO_RESULT|MISS/i.test(code)) return { ok: false, out: { s: "miss", credits: creditsOf(top, r, false, price) }, cost };
    if (/RATE/i.test(code)) return { ok: false, out: { s: "error", code: "rate", credits: 0 }, cost: { ...cost, refused: true } };
    if (/AUTH|CREDIT|PAYMENT|UNAUTHORI[ZS]ED/i.test(code)) return { ok: false, out: { s: "error", code: "key", credits: 0, one: true }, cost: { ...cost, refused: true } };
    return { ok: false, out: { s: "error", code: "provider", credits: creditsOf(top, r, false, price) }, cost };
  }
  return { ok: true, top, r, cost };
}

export type PageRead = ({ ok: true; status: number; url: string; text: string; credits: number } | { ok: false; code: "key" | "rate" | "provider" | "network"; credits: number; spent?: true }) & { cost: Cost };
/**
 * One public page or feed through Firecrawl's ordinary page read, as the site sent it: its own choice of connection
 * (`proxy: "auto"`), nothing cached, no sign-in, no profile, no actions on the page. 1 credit, more when its harder read was
 * needed; the answer says how many. Never throws.
 */
export async function readPage(page: string, o: LookupOpts): Promise<PageRead> {
  let res: Response;
  try {
    res = await (o.fetch ?? fetch)(o.url ?? FIRECRAWL_SCRAPE_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${o.apiKey}`, "Content-Type": "application/json", "x-request-id": o.requestId },
      body: JSON.stringify({ url: page, formats: ["rawHtml"], proxy: "auto", maxAge: 0 }),
      signal: AbortSignal.timeout(o.timeoutMs ?? 60_000),
    });
  } catch {
    return { ok: false, code: "network", credits: 0, cost: { lost: true } };
  }
  const body = obj(await answerOf(res, o.maxBytes));
  const data = obj(body?.data);
  const said = saidOf(data, body);
  const cost: Cost = { ...(said !== undefined ? { said } : body ? {} : { lost: true as const }), ...(REFUSED.has(res.status) ? { refused: true as const } : {}) };
  if (res.status === 402) return { ok: false, code: "key", credits: 0, spent: true, cost };
  if (res.status === 401 || res.status === 403) return { ok: false, code: "key", credits: 0, cost };
  if (res.status === 429) return { ok: false, code: "rate", credits: 0, cost };
  const meta = obj(data?.metadata);
  const credits = num(meta?.creditsUsed) ?? num(body?.creditsUsed) ?? (data ? 1 : 0);
  if (!res.ok || !data || typeof data.rawHtml !== "string") return { ok: false, code: "provider", credits, cost };
  return { ok: true, status: num(meta?.statusCode) ?? 200, url: typeof meta?.url === "string" ? meta.url : page, text: data.rawHtml, credits, cost };
}

/** The search record in a profile lookup's result, however it is wrapped. */
function searchOf(r: Record<string, unknown>): Record<string, unknown> | null {
  const d = obj(r.data);
  const list = Array.isArray(r.records) ? r.records : Array.isArray(d?.records) ? (d.records as unknown[]) : null;
  const rec = obj(r.records);
  for (const c of [d, obj(list?.[0]), rec, obj(d?.data)]) if (c && ("email_status" in c || "email" in c || "valid_email" in c)) return c;
  return null;
}

/**
 * One fractional's email from their public profile link (group fp). Never throws. A hit is verified
 * only when email_status is "valid" and valid_email is the address; not_found and blacklisted are misses.
 */
export async function findEmailByProfile(link: string, o: LookupOpts): Promise<LookupOutcome> {
  const c = await callCapability({ ...PROFILE_PROVIDER, options: { linkedin_url: link } }, o, PROFILE_PRICE);
  o.onCost?.(c.cost);
  if (!c.ok) return c.out;
  const rec = searchOf(c.r);
  const status = String(rec?.email_status ?? "").toLowerCase();
  const valid = typeof rec?.valid_email === "string" ? rec.valid_email.trim() : "";
  const any = valid || (typeof rec?.email === "string" ? rec.email.trim() : "");
  if (!rec || !any || status === "not_found" || status === "blacklisted") return { s: "miss", credits: creditsOf(c.top, c.r, false, PROFILE_PRICE) };
  const company = typeof rec?.person_company_name === "string" ? rec.person_company_name.slice(0, 120) : undefined;
  const jobTitle = typeof rec?.person_job_title === "string" ? rec.person_job_title.slice(0, 160) : undefined;
  return { s: "hit", email: any, verified: status === "valid" && !!valid, credits: creditsOf(c.top, c.r, true, PROFILE_PRICE), ...(company ? { company } : {}), ...(jobTitle ? { jobTitle } : {}) };
}

/** One person's work email at one domain. Never throws. */
export async function findWorkEmail(name: string, domain: string, o: LookupOpts): Promise<LookupOutcome> {
  const called = await callCapability({ ...EMAIL_PROVIDER, options: { name, domain } }, o, LOOKUP_PRICE);
  o.onCost?.(called.cost);
  if (!called.ok) return called.out;
  const { top, r } = called;
  const c = contactOf(r);
  const email = typeof c?.email === "string" ? c.email.trim() : "";
  if (!c || !email) return { s: "miss", credits: creditsOf(top, r, false) };
  return { s: "hit", email, verified: verifiedOf(c), credits: creditsOf(top, r, true) };
}

export type SearchOutcome = { s: "ok"; results: SearchResult[]; credits: number } | { s: "error"; code: "key" | "terms" | "rate" | "provider" | "network"; credits: number };

/**
 * One web search (group fs). Never throws. The credits the answer says it spent, else the listed
 * price: a search is paid for whether it finds anything or not, once the provider answered it.
 */
export async function webSearch(query: string, o: LookupOpts & { searchUrl?: string }): Promise<SearchOutcome> {
  const f = o.fetch ?? fetch;
  let res: Response;
  try {
    res = await f(o.searchUrl ?? FIRECRAWL_SEARCH_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${o.apiKey}`, "Content-Type": "application/json", "x-request-id": o.requestId },
      body: JSON.stringify({ query, limit: SEARCH_LIMIT, sources: ["web"] }),
      signal: AbortSignal.timeout(o.timeoutMs ?? 60_000),
    });
  } catch {
    o.onCost?.({ lost: true });
    return { s: "error", code: "network", credits: 0 };
  }
  const body = obj(await answerOf(res));
  const said = saidOf(body, obj(body?.data));
  o.onCost?.(said !== undefined ? { said } : REFUSED.has(res.status) ? { refused: true } : !res.ok || !body ? { lost: true } : {});
  if (res.status === 401 || res.status === 402 || res.status === 403) return { s: "error", code: "key", credits: 0 };
  if (res.status === 429) return { s: "error", code: "rate", credits: 0 };
  if (!res.ok || !body || body.success === false) return { s: "error", code: "provider", credits: 0 };
  const d = body.data;
  const list = Array.isArray(d) ? d : Array.isArray(obj(d)?.web) ? (obj(d)!.web as unknown[]) : [];
  const results: SearchResult[] = [];
  for (const x of list.slice(0, 10)) {
    const r = obj(x);
    const url = typeof r?.url === "string" ? r.url : "";
    if (!url) continue;
    const meta = obj(r?.metadata);
    const title = typeof r?.title === "string" ? r.title : typeof meta?.title === "string" ? meta.title : "";
    const description = typeof r?.description === "string" ? r.description : typeof meta?.description === "string" ? meta.description : "";
    results.push({ url, title: title.slice(0, 300), description: description.slice(0, 600) });
  }
  return { s: "ok", results, credits: num(body.creditsUsed) ?? num(obj(d)?.creditsUsed) ?? SEARCH_PRICE };
}
