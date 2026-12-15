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
 * which returns email, email_status (valid, not_found or blacklisted) and valid_email (the address
 * when valid): 2 credits when an email comes back; a miss, a blacklisted result and a repeat inside
 * 30 days cost nothing.
 *
 * Only a full name and a domain, or a profile link alone, ever go out, and only for a person the rules let through (lib/starter/store.ts).
 * Nothing here logs: the caller counts outcomes, never names, emails or domains.
 */
import { LOOKUP_PRICE, PROFILE_PRICE } from "./types";

export const FIRECRAWL_SCRAPE_URL = "https://api.firecrawl.dev/v2/scrape";
export const EMAIL_PROVIDER = { provider: "findymail", capability: "people/email-find" } as const;
/** The lookup by public profile link (group fp). */
export const PROFILE_PROVIDER = { provider: "anymailfinder", capability: "people/email-linkedin" } as const;

export type LookupOutcome =
  | { s: "hit"; email: string; verified: boolean; credits: number }
  | { s: "miss"; credits: number }
  | { s: "error"; code: "key" | "terms" | "rate" | "provider" | "network"; credits: number };

export interface LookupOpts {
  apiKey: string;
  /** Tests pass a fake. */
  fetch?: typeof fetch;
  url?: string;
  /** The idempotency key for this person (no name in it). */
  requestId: string;
  timeoutMs?: number;
}

const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : null);
const obj = (x: unknown): Record<string, unknown> | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null);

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
function creditsOf(top: Record<string, unknown> | null, r: Record<string, unknown> | null, hit: boolean, price = LOOKUP_PRICE): number {
  const meta = obj(top?.metadata) ?? obj(r?.metadata);
  const said = num(r?.creditsUsed) ?? num(r?.credits) ?? num(meta?.creditsUsed) ?? num(top?.creditsUsed);
  return said ?? (hit ? price : 0);
}

type Called = { ok: true; top: Record<string, unknown>; r: Record<string, unknown> } | { ok: false; out: LookupOutcome };

/** One capability call through the scrape endpoint: its result, or the outcome when there is none to read (an error, a miss by code). */
async function callCapability(alexandria: Record<string, unknown>, o: LookupOpts, price: number): Promise<Called> {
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
    return { ok: false, out: { s: "error", code: "network", credits: 0 } };
  }
  const body = obj(await res.json().catch(() => null));
  if (res.status === 401 || res.status === 402 || res.status === 403) return { ok: false, out: { s: "error", code: "key", credits: 0 } };
  if (res.status === 429) return { ok: false, out: { s: "error", code: "rate", credits: 0 } };
  if (!res.ok || !body) return { ok: false, out: { s: "error", code: "provider", credits: 0 } };
  const top = obj(body.data) ?? body;
  const results = Array.isArray(top.alexandria) ? top.alexandria : null;
  const r = obj(results?.[0]);
  if (!r) return { ok: false, out: { s: "error", code: "provider", credits: 0 } };
  const err = r.error;
  if (err) {
    const code = String(obj(err)?.code ?? err);
    if (/THIRD_PARTY_DATA_TERMS_REQUIRED/i.test(code)) return { ok: false, out: { s: "error", code: "terms", credits: 0 } };
    if (/NOT_FOUND|NO_RESULT|MISS/i.test(code)) return { ok: false, out: { s: "miss", credits: creditsOf(top, r, false, price) } };
    if (/RATE/i.test(code)) return { ok: false, out: { s: "error", code: "rate", credits: 0 } };
    if (/AUTH|CREDIT|PAYMENT|UNAUTHORI[ZS]ED/i.test(code)) return { ok: false, out: { s: "error", code: "key", credits: 0 } };
    return { ok: false, out: { s: "error", code: "provider", credits: creditsOf(top, r, false, price) } };
  }
  return { ok: true, top, r };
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
  if (!c.ok) return c.out;
  const rec = searchOf(c.r);
  const status = String(rec?.email_status ?? "").toLowerCase();
  const valid = typeof rec?.valid_email === "string" ? rec.valid_email.trim() : "";
  const any = valid || (typeof rec?.email === "string" ? rec.email.trim() : "");
  if (!rec || !any || status === "not_found" || status === "blacklisted") return { s: "miss", credits: creditsOf(c.top, c.r, false, PROFILE_PRICE) };
  return { s: "hit", email: any, verified: status === "valid" && !!valid, credits: creditsOf(c.top, c.r, true, PROFILE_PRICE) };
}

/** One person's work email at one domain. Never throws. */
export async function findWorkEmail(name: string, domain: string, o: LookupOpts): Promise<LookupOutcome> {
  const called = await callCapability({ ...EMAIL_PROVIDER, options: { name, domain } }, o, LOOKUP_PRICE);
  if (!called.ok) return called.out;
  const { top, r } = called;
  const c = contactOf(r);
  const email = typeof c?.email === "string" ? c.email.trim() : "";
  if (!c || !email) return { s: "miss", credits: creditsOf(top, r, false) };
  return { s: "hit", email, verified: verifiedOf(c), credits: creditsOf(top, r, true) };
}
