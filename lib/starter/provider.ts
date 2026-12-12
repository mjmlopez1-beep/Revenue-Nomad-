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
 * Only a full name and a domain ever go out, and only for a person the rules let through (lib/starter/store.ts).
 * Nothing here logs: the caller counts outcomes, never names, emails or domains.
 */
import { LOOKUP_PRICE } from "./types";

export const FIRECRAWL_SCRAPE_URL = "https://api.firecrawl.dev/v2/scrape";
export const EMAIL_PROVIDER = { provider: "findymail", capability: "people/email-find" } as const;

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
function creditsOf(top: Record<string, unknown> | null, r: Record<string, unknown> | null, hit: boolean): number {
  const meta = obj(top?.metadata) ?? obj(r?.metadata);
  const said = num(r?.creditsUsed) ?? num(r?.credits) ?? num(meta?.creditsUsed) ?? num(top?.creditsUsed);
  return said ?? (hit ? LOOKUP_PRICE : 0);
}

/** One person's work email at one domain. Never throws. */
export async function findWorkEmail(name: string, domain: string, o: LookupOpts): Promise<LookupOutcome> {
  const f = o.fetch ?? fetch;
  let res: Response;
  try {
    res = await f(o.url ?? FIRECRAWL_SCRAPE_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${o.apiKey}`, "Content-Type": "application/json", "x-request-id": o.requestId },
      body: JSON.stringify({ alexandria: { ...EMAIL_PROVIDER, options: { name, domain } } }),
      signal: AbortSignal.timeout(o.timeoutMs ?? 60_000),
    });
  } catch {
    return { s: "error", code: "network", credits: 0 };
  }
  const body = obj(await res.json().catch(() => null));
  if (res.status === 401 || res.status === 402 || res.status === 403) return { s: "error", code: "key", credits: 0 };
  if (res.status === 429) return { s: "error", code: "rate", credits: 0 };
  if (!res.ok || !body) return { s: "error", code: "provider", credits: 0 };
  const top = obj(body.data) ?? body;
  const results = Array.isArray(top.alexandria) ? top.alexandria : null;
  const r = obj(results?.[0]);
  if (!r) return { s: "error", code: "provider", credits: 0 };
  const err = r.error;
  if (err) {
    const code = String(obj(err)?.code ?? err);
    if (/THIRD_PARTY_DATA_TERMS_REQUIRED/i.test(code)) return { s: "error", code: "terms", credits: 0 };
    if (/NOT_FOUND|NO_RESULT|MISS/i.test(code)) return { s: "miss", credits: creditsOf(top, r, false) };
    if (/RATE/i.test(code)) return { s: "error", code: "rate", credits: 0 };
    if (/AUTH|CREDIT|PAYMENT|UNAUTHORI[ZS]ED/i.test(code)) return { s: "error", code: "key", credits: 0 };
    return { s: "error", code: "provider", credits: creditsOf(top, r, false) };
  }
  const c = contactOf(r);
  const email = typeof c?.email === "string" ? c.email.trim() : "";
  if (!c || !email) return { s: "miss", credits: creditsOf(top, r, false) };
  return { s: "hit", email, verified: verifiedOf(c), credits: creditsOf(top, r, true) };
}
