/**
 * Whose network an address is, asked of two sources through Firecrawl's Alexandria with the key Merlin already has (FIRECRAWL_API_KEY).
 *
 *  1. ipinfo-io network-intelligence/lookup_ip { ip }: free, IPv4 and IPv6. The network's owner, the address's own name, the country.
 *  2. moltsets companies/ip { ip_address }: IPv4 only, 5 credits when it finds something and nothing when not. Asked only when the
 *     first names a business it can't place. Its percentage is not read: it has named a university at the top of its scale for a home address.
 *
 * Only the address goes out. Nothing here logs, and no answer is ever thrown. A third source goes in `Sources` beside these two.
 */
import { randomUUID } from "node:crypto";
import { callCapability, creditsOf } from "../starter/provider";
import type { Network } from "./core";

/** null: the source did not answer. */
export interface Sources {
  network(address: string): Promise<Network | null>;
  company(address: string): Promise<{ sites: string[]; credits: number } | null>;
}
export const HIT_PRICE = 5;
const TIMEOUT_MS = 6_000;
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, 300) : null);
const record = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

export function firecrawl(apiKey: string, o: { fetch?: typeof fetch } = {}): Sources {
  const call = (provider: string, capability: string, options: Record<string, string>, price: number) =>
    callCapability({ provider, capability, options }, { apiKey, fetch: o.fetch, requestId: randomUUID(), timeoutMs: TIMEOUT_MS }, price);
  return {
    async network(address) {
      const c = await call("ipinfo-io", "network-intelligence/lookup_ip", { ip: address }, 0);
      if (!c.ok) return c.out.s === "miss" ? { org: null, hostname: null, country: null, region: null } : null;
      const d = record(c.r.data) ?? record(c.r.records) ?? record((c.r.records as unknown[] | undefined)?.[0]);
      return d ? { org: text(d.org), hostname: text(d.hostname), country: text(d.country), region: text(d.region) } : null;
    },
    async company(address) {
      const c = await call("moltsets", "companies/ip", { ip_address: address }, HIT_PRICE);
      if (!c.ok) return c.out.s === "miss" ? { sites: [], credits: c.out.credits } : null;
      const d = record(c.r.data);
      const list = record(d?.results)?.companies;
      const sites = Array.isArray(list) ? list.slice(0, 20).flatMap((x) => text(record(x)?.domain) ?? []) : [];
      return { sites, credits: creditsOf(c.top, c.r, sites.length > 0, HIT_PRICE) };
    },
  };
}

let forTests: Sources | null = null;
export const useSources = (s: Sources | null): void => void (forTests = s);
/** What this server may ask, or null: with no key, no address goes anywhere. */
export function sourcesNow(env: Record<string, string | undefined> = process.env): Sources | null {
  if (forTests) return forTests;
  const key = env.FIRECRAWL_API_KEY?.trim();
  return key ? firecrawl(key) : null;
}
