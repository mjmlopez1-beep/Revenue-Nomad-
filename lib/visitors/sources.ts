/**
 * Whose network an address is, asked of two sources through Firecrawl's Alexandria with the key Merlin already has (FIRECRAWL_API_KEY).
 *
 *  1. ipinfo-io network-intelligence/lookup_ip { ip }: free, IPv4 and IPv6. The network's owner, the address's own name, the country.
 *  2. ipinfo-io network-intelligence/get_asn { asn }: 1 credit. What kind of network it is ("isp", "business", "hosting", "education") and
 *     its owner's website. Sent the network's public number, never an address.
 *  3. moltsets companies/ip { ip_address }: IPv4 only, 5 credits when it finds something and nothing when not. Its percentage is not
 *     read: it has named a university at the top of its scale for a home address.
 *
 * Whether an address's own name points back to it is asked of the internet's own directory of names (DNS), by this server.
 * Nothing here logs, and no answer is ever thrown. A third source goes in `Sources` beside these. lib/visitors/owner.ts says when each is asked.
 */
import { randomUUID } from "node:crypto";
import { Resolver } from "node:dns/promises";
import { callCapability, creditsOf } from "../starter/provider";
import { fullAddress, type Kind, type Network } from "./owner";

/** null: the source did not answer. */
export interface Sources {
  network(address: string): Promise<Network | null>;
  kind(asn: string): Promise<(Kind & { credits: number }) | null>;
  company(address: string): Promise<{ sites: string[]; credits: number } | null>;
  pointsBack(hostname: string, address: string): Promise<boolean>;
}
export const HIT_PRICE = 5;
export const KIND_PRICE = 1;
const TIMEOUT_MS = 6_000;
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, 300) : null);
const record = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
/** The one record of an answer, however it is wrapped. */
const only = (r: Record<string, unknown>) => record(r.data) ?? record(r.records) ?? record((r.records as unknown[] | undefined)?.[0]);

/** The name leads to that very address. A name that leads nowhere, or an answer that does not come in 2 seconds, is a no. */
async function pointsBack(hostname: string, address: string): Promise<boolean> {
  try {
    const dns = new Resolver({ timeout: 2_000, tries: 1 });
    const said = address.includes(":") ? await dns.resolve6(hostname) : await dns.resolve4(hostname);
    return said.some((x) => fullAddress(x) === fullAddress(address));
  } catch {
    return false;
  }
}

export function firecrawl(apiKey: string, o: { fetch?: typeof fetch } = {}): Sources {
  const call = (provider: string, capability: string, options: Record<string, string | number>, price: number) =>
    callCapability({ provider, capability, options }, { apiKey, fetch: o.fetch, requestId: randomUUID(), timeoutMs: TIMEOUT_MS }, price);
  return {
    async network(address) {
      const c = await call("ipinfo-io", "network-intelligence/lookup_ip", { ip: address }, 0);
      if (!c.ok) return c.out.s === "miss" ? { org: null, hostname: null, country: null, region: null } : null;
      const d = only(c.r);
      return d ? { org: text(d.org), hostname: text(d.hostname), country: text(d.country), region: text(d.region) } : null;
    },
    async kind(asn) {
      const c = await call("ipinfo-io", "network-intelligence/get_asn", { asn, max_ranges: 1 }, KIND_PRICE);
      if (!c.ok) return c.out.s === "miss" ? { kind: null, site: null, credits: c.out.credits } : null;
      const d = only(c.r);
      return d ? { kind: text(d.as_type), site: text(d.domain), credits: creditsOf(c.top, c.r, true, KIND_PRICE) } : null;
    },
    async company(address) {
      const c = await call("moltsets", "companies/ip", { ip_address: address }, HIT_PRICE);
      if (!c.ok) return c.out.s === "miss" ? { sites: [], credits: c.out.credits } : null;
      const list = record(record(c.r.data)?.results)?.companies;
      const sites = Array.isArray(list) ? list.slice(0, 20).flatMap((x) => text(record(x)?.domain) ?? []) : [];
      return { sites, credits: creditsOf(c.top, c.r, sites.length > 0, HIT_PRICE) };
    },
    pointsBack,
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
