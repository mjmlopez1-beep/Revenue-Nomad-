import { edgeAddress } from "./proof/host";

/** Small in-memory fixed-window rate limiter (one server instance). */
const hits = new Map<string, { n: number; reset: number }>();
const SWEEP_EVERY_MS = 10_000;
let sweptAt = 0;

export function limited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || h.reset < now) {
    hits.set(key, { n: 1, reset: now + windowMs });
    // Going through them all for each new key past 5,000 held the server: 10,000 keys took 7.9 seconds at 60,000. Every 10 seconds is enough.
    if (hits.size > 5000 && Math.abs(now - sweptAt) >= SWEEP_EVERY_MS) {
      sweptAt = now;
      for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    }
    return false;
  }
  h.n++;
  return h.n > max;
}

/** Lets go of every window that is over, whether or not anyone comes again: what it counts by can be a form of an address. */
export function sweepLimits(nowMs = Date.now()): void {
  for (const [k, v] of hits) if (v.reset < nowMs) hits.delete(k);
}
/** Windows held now, by the start of their key. For a suite. */
export const limitsHeld = (start: string): number => [...hits.keys()].filter((k) => k.startsWith(start)).length;

let loggedIpHeaders = 0;

/**
 * The client's address, as the host's proxy saw it. The client controls the start of
 * X-Forwarded-For (proxies append the address they saw), so it is read from the right:
 * RN_TRUSTED_PROXY_HOPS (default 1) entries from the end. When the host overwrites a
 * header with the real address (e.g. true-client-ip or cf-connecting-ip), name it in
 * RN_CLIENT_IP_HEADER and that header wins.
 *
 * On Railway X-Forwarded-For is "client, edge", so its last entry is Railway's own server, the same for everyone. Railway overwrites
 * x-real-ip with the real address, and lets true-client-ip through as it was sent. So there, with neither setting, x-real-ip is read.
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
  return clientAddress(req);
}

/** The same, never logged, whatever RN_LOG_IP_HEADERS says: for a request that promises its address is not kept (app/api/visitors). */
export function clientAddress(req: Request): string {
  const h = req.headers;
  // On a member's own web address the reader is one step further back (lib/proof/host.ts).
  const own = edgeAddress(req);
  if (own) return own;
  const railway = process.env.RAILWAY_ENVIRONMENT && !process.env.RN_TRUSTED_PROXY_HOPS;
  const named = process.env.RN_CLIENT_IP_HEADER?.trim().toLowerCase() || (railway ? "x-real-ip" : "");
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

/** The network an address is on: its first three numbers, or on IPv6 its first three groups (what one customer is given). */
export function networkOf(address: string): string {
  const v4 = /^(?:::ffff:)?(\d{1,3}\.\d{1,3}\.\d{1,3})\.\d{1,3}$/i.exec(address);
  if (v4) return v4[1];
  if (!address.includes(":")) return address;
  const [head, tail] = address.toLowerCase().split("::");
  const a = head ? head.split(":") : [];
  const b = tail ? tail.split(":") : [];
  const full = tail === undefined ? a : [...a, ...Array<string>(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b];
  return full.slice(0, 3).map((x) => x.replace(/^0+(?=.)/, "")).join(":");
}
