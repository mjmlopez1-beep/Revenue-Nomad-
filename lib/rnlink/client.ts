/**
 * The Revenue Nomad Operator Lookup API, server side only (GET /api/v1/integrations/operators/lookup?email=…, header
 * X-API-Key from REVENUE_NOMAD_API_KEY). Never imported by a page: the key stays in the server's environment.
 *
 *   on        RN_PLATFORM=1 and the key set. Otherwise nothing here runs and nothing is fetched.
 *   limits    60 requests a minute and 10,000 a UTC day across this process, the integration's shared limits; a 429
 *             pauses every lookup for its Retry-After. Past a limit a lookup answers "limited" without a request.
 *   answers   200 found; 404 with the API's own body, {"message":"not found"}, none; 401, 403, 503, a 404 from anything
 *             else (a service starting up) and an answer that can't be read "error" (never shown to a member).
 *   logs      one line a lookup, `rnlink outcome=<found|none|error|limited>`: never the email, the key or the answer.
 *
 * Tests only: RN_PLATFORM_BASE points it at a local mock (http on 127.0.0.1 or localhost), or another https host of
 * revenuenomad.com. Any other value is ignored, so the key never goes anywhere else.
 */
import { readLookup, type RnData } from "./model";
import { rnPolicyLive } from "./policy";
import { ownKeys } from "../ownKeys";

export const RN_BASE = "https://api.revenuenomad.com";
export const RN_PATH = "/api/v1/integrations/operators/lookup";
export const PER_MINUTE = 60;
export const PER_DAY = 10_000;
export const TIMEOUT_MS = 15_000;
/** The longest Retry-After honored (a bigger one is read as this). */
export const RETRY_MAX_MS = 60 * 60_000;

type Env = Record<string, string | undefined>;
const key = (env: Env = process.env) => {
  const k = (env.REVENUE_NOMAD_API_KEY ?? "").trim();
  return k.length >= 16 && !/\s/.test(k) ? k : null;
};
/** The link is on: the flag and the key. */
export const rnLinkOn = (env: Env = process.env): boolean =>
  /^(1|on|true)$/i.test(env.RN_PLATFORM ?? "") && !!key(env);

/** One system with Revenue Nomad (RN_RN_ONE, off by default, only while the link is on): Use my profile in set-up, the badge on the card, the prompt for a member with no profile. */
export const rnOneSet = (env: Env = process.env): boolean =>
  /^(1|on|true)$/i.test(env.RN_RN_ONE ?? "") && rnLinkOn(env);
/** It is on for members: the switch, and the Privacy Policy that says so in effect (policy.ts). `s`: the state. */
export const rnOneOn = (s: unknown, nowMs = Date.now(), env: Env = process.env): boolean =>
  rnOneSet(env) && (rnPolicyLive(s, nowMs) || env.NODE_ENV !== "production" || rnBase(env).startsWith("http://"));

/** Where lookups go: the API, or a test base that can't send the key anywhere else. */
export function rnBase(env: Env = process.env): string {
  const t = (env.RN_PLATFORM_BASE ?? "").trim().replace(/\/+$/, "");
  if (!t) return RN_BASE;
  try {
    const u = new URL(t);
    if (u.protocol === "http:" && /^(127\.0\.0\.1|localhost)$/.test(u.hostname))
      return u.origin;
    if (u.protocol === "https:" && /(^|\.)revenuenomad\.com$/i.test(u.hostname))
      return u.origin;
  } catch {}
  return RN_BASE;
}

export type Outcome = "found" | "none" | "error" | "limited";
export type LookupResult =
  | { outcome: "found"; data: RnData }
  | { outcome: "none" }
  | { outcome: "error" }
  | { outcome: "limited" };

/* ---------- the process's limits ---------- */
let minute: number[] = [];
let day = "";
let dayCount = 0;
let pausedUntil = 0;
/** A request may go now (and is counted), or not. */
export function takeSlot(nowMs = Date.now()): boolean {
  if (nowMs < pausedUntil) return false;
  const d = new Date(nowMs).toISOString().slice(0, 10);
  if (d !== day) ((day = d), (dayCount = 0));
  minute = minute.filter((t) => nowMs - t < 60_000);
  if (minute.length >= PER_MINUTE || dayCount >= PER_DAY) return false;
  minute.push(nowMs);
  dayCount++;
  return true;
}
/** Retry-After as milliseconds: seconds, or an HTTP date. A missing or bad one pauses a minute. */
export function retryAfterMs(h: string | null, nowMs = Date.now()): number {
  const t = (h ?? "").trim();
  let ms = 60_000;
  if (/^\d+$/.test(t)) ms = Number(t) * 1000;
  else if (t && Number.isFinite(Date.parse(t))) ms = Date.parse(t) - nowMs;
  return Math.min(RETRY_MAX_MS, Math.max(1000, ms));
}
export const limiterState = () => ({
  minute: minute.length,
  day: dayCount,
  pausedUntil,
});
/** Tests: start the limits over. */
export function resetLimits() {
  minute = [];
  day = "";
  dayCount = 0;
  pausedUntil = 0;
}

const say = (o: Outcome) => console.log(`rnlink outcome=${o}`);

/** Look up one verified email of the signed-in member. Never throws, never logs the email or the answer. */
export async function lookupEmail(
  email: string,
  f: typeof fetch = fetch,
  nowMs = Date.now(),
  /** The one-tap set-up is on: keep the results and the ideal client too. */
  full = false,
): Promise<LookupResult> {
  const k = key();
  if (!rnLinkOn() || !k) return { outcome: "error" };
  if (!takeSlot(nowMs)) {
    say("limited");
    return { outcome: "limited" };
  }
  try {
    const url = new URL(rnBase() + RN_PATH);
    url.searchParams.set("email", email.trim());
    const res = await f(url, {
      headers: { "X-API-Key": k, Accept: "application/json" },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 404) {
      // Only the API's own "not found" is a no: a host that isn't ready answers 404 too, and must never read as no profile.
      const j = (await res.json().catch(() => null)) as { message?: unknown } | null;
      const none = typeof j?.message === "string" && /^not found$/i.test(j.message.trim());
      say(none ? "none" : "error");
      return { outcome: none ? "none" : "error" };
    }
    if (res.status === 429) {
      pausedUntil = Date.now() + retryAfterMs(res.headers.get("Retry-After"));
      await res.body?.cancel().catch(() => {});
      say("limited");
      return { outcome: "limited" };
    }
    if (res.status !== 200) {
      await res.body?.cancel().catch(() => {});
      say("error");
      return { outcome: "error" };
    }
    const j = ownKeys(await res.json().catch(() => null)) as { found?: unknown } | null;
    const data = readLookup(j, full);
    if (!data) {
      const none = !!j && typeof j === "object" && j.found === false;
      say(none ? "none" : "error");
      return { outcome: none ? "none" : "error" };
    }
    say("found");
    return { outcome: "found", data };
  } catch {
    say("error");
    return { outcome: "error" };
  }
}
