/**
 * Fixed-window rate limits, counted in memory. With RN_DB_CLAIMS=limits (lib/db/claims.ts) every process's counts are added
 * together in Postgres (lib/db/limits.ts):
 *   limited()      answers at once from what this process knows; the others' counts reach it within about a quarter of a second
 *   limitedNow()   asks first, for the few where one more try matters (sign-in, codes, emails, sign-ups)
 * Postgres silent: never no limit. This process's own count still holds, against its share of the limit (the limit over the
 * processes last seen; half when that is not known).
 */
import { claimsOn } from "./db/claims";

interface Hit {
  /** This process's hits in the window, how many of them the others know of, and the others' (as last heard). */
  n: number;
  told: number;
  others: number;
  reset: number;
  window: number;
}
const g = globalThis as { __merlinHits?: Map<string, Hit>; __merlinShare?: { alive: boolean; processes: number } };
const hits: Map<string, Hit> = (g.__merlinHits ??= new Map());
/** lib/db/limits.ts keeps it: whether Postgres answered last time, and how many processes share the limits. */
export const share = (g.__merlinShare ??= { alive: true, processes: 0 });
export const hitsNow = (): ReadonlyMap<string, Hit> => hits;

/** One more hit: its window, and which one of this process's it is. */
function count(key: string, windowMs: number): [Hit, number] {
  const now = Date.now();
  const h = hits.get(key);
  if (h && h.reset >= now) return [h, ++h.n];
  const fresh = { n: 1, told: 0, others: 0, reset: now + windowMs, window: windowMs };
  hits.set(key, fresh);
  if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  return [fresh, 1];
}
const over = ([h, nth]: [Hit, number], max: number) => {
  if (!claimsOn("limits")) return nth > max;
  if (share.alive) return nth + h.others > max;
  return nth + h.others > max || nth > Math.max(1, Math.ceil(max / (share.processes || 2)));
};

export function limited(key: string, max: number, windowMs: number): boolean {
  const h = count(key, windowMs);
  if (claimsOn("limits")) void import("./db/limits").then((m) => m.tellSoon()).catch(() => {});
  return over(h, max);
}
export async function limitedNow(key: string, max: number, windowMs: number): Promise<boolean> {
  const h = count(key, windowMs);
  if (claimsOn("limits")) await import("./db/limits").then((m) => m.tellNow()).catch(() => {});
  return over(h, max);
}

let loggedIpHeaders = 0;

/**
 * The client's address, as the host's proxy saw it. The client controls the start of
 * X-Forwarded-For (proxies append the address they saw), so it is read from the right:
 * RN_TRUSTED_PROXY_HOPS (default 1) entries from the end. When the host overwrites a
 * header with the real address (e.g. true-client-ip or cf-connecting-ip), name it in
 * RN_CLIENT_IP_HEADER and that header wins.
 *
 * To find out which header the platform controls, set RN_LOG_IP_HEADERS=1, send one
 * request with a forged "X-Forwarded-For: 1.2.3.4", and read the log (first 20 requests).
 */
export function clientIp(req: Request): string {
  const h = req.headers;
  if (process.env.RN_LOG_IP_HEADERS === "1" && loggedIpHeaders < 20) {
    loggedIpHeaders++;
    console.log(
      "ip headers",
      JSON.stringify({
        "x-forwarded-for": h.get("x-forwarded-for"),
        "x-real-ip": h.get("x-real-ip"),
        "true-client-ip": h.get("true-client-ip"),
        "cf-connecting-ip": h.get("cf-connecting-ip"),
      }),
    );
  }
  const named = process.env.RN_CLIENT_IP_HEADER?.trim().toLowerCase();
  if (named) {
    const v = h.get(named)?.split(",")[0].trim();
    if (v) return v;
  }
  const xff = (h.get("x-forwarded-for") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  if (xff.length) {
    const hops = Math.max(1, Number(process.env.RN_TRUSTED_PROXY_HOPS ?? 1) || 1);
    return xff[Math.max(0, xff.length - hops)];
  }
  return h.get("x-real-ip")?.trim() || "local";
}
