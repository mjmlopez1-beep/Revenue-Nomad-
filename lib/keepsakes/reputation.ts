/**
 * The Reputation Index from Revenue Nomad (the seal on a member's shelf).
 *
 * Each operator has a public profile at https://www.revenuenomad.com/operators/<slug-or-uuid>,
 * which reads "<score> <Tier>, Reputation Index <score>". A member gives "Your Revenue Nomad
 * profile link" in Settings (Profile.rnOperator keeps the operator id only, parseOperatorId).
 *
 * The sync (RN_REPUTATION_SYNC, off by default) runs on the scheduler's tick (lib/jobs.ts
 * runDueJobs) and reads each linked profile at most once a day (REP_EVERY_MS since its last read,
 * success or not), one at a time with REP_GAP_MS between requests, a REP_TIMEOUT_MS timeout and a
 * user agent that names no person. It stores the score with its date (State.reputation). A score an
 * admin set (app/api/admin/reputation, src "admin") is an override: the sync leaves it alone until
 * an admin clears it. The tier and its line come from the score (lib/keepsakes/catalog.ts REP_TIERS).
 *
 * Tests only: with RN_SCAN_TEST=1 and RN_REPUTATION_TEST_PORT=<port>, profiles are read over http
 * from 127.0.0.1 on that port (as RN_ABOUT_TEST_PORT does for About texts). Nothing else is fetched.
 */
import type { RepRec } from "./compute";

export const REP_HOST = "www.revenuenomad.com";
export const REP_EVERY_MS = 24 * 60 * 60_000;
export const REP_GAP_MS = 2_000;
export const REP_TIMEOUT_MS = 10_000;
/** Profiles read in one tick at most; the rest wait for the next. */
export const REP_BATCH = 50;
export const REP_UA = "MerlinReputationSync/1.0 (+https://www.revenuenomad.com)";
const MAX_BYTES = 512 * 1024;

export const repSyncOn = (env: Record<string, string | undefined> = process.env): boolean => /^(1|on|true)$/i.test(env.RN_REPUTATION_SYNC ?? "");

/** The test server's port (RN_SCAN_TEST=1 and RN_REPUTATION_TEST_PORT), or null. */
function testPort(env: Record<string, string | undefined> = process.env): number | null {
  if (env.RN_SCAN_TEST !== "1") return null;
  const port = Number.parseInt(env.RN_REPUTATION_TEST_PORT ?? "", 10);
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : null;
}
/** Where an operator's profile is read. */
export function profileUrl(id: string, env: Record<string, string | undefined> = process.env): string {
  const port = testPort(env);
  return port ? `http://127.0.0.1:${port}/operators/${encodeURIComponent(id)}` : `https://${REP_HOST}/operators/${encodeURIComponent(id)}`;
}

const ID_RE = /^[a-z0-9](?:[a-z0-9-]{0,98}[a-z0-9])?$/;
/**
 * The operator id from "Your Revenue Nomad profile link", in any form: with or without https:// or
 * www., a trailing slash, a query or a fragment, in any case; or the bare slug or uuid. Null for
 * anything else (another site, another path).
 */
export function parseOperatorId(raw: unknown): string | null {
  let t = String(raw ?? "").trim();
  if (!t) return null;
  t = t.replace(/[?#].*$/, "").replace(/\/+$/, "");
  const m = /^(?:https?:\/\/)?(?:www\.)?revenuenomad\.com\/operators\/([^/\s]+)$/i.exec(t);
  const id = (m ? m[1] : /[/.:\s]/.test(t) ? "" : t).toLowerCase();
  let dec = id;
  try {
    dec = decodeURIComponent(id);
  } catch {
    return null;
  }
  return ID_RE.test(dec) ? dec : null;
}

/** The score on a profile page: "Reputation Index <score>", 0 to 100. Null when the page doesn't say. */
export function parseScore(html: string): number | null {
  const text = html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/\s+/g, " ");
  const m = /Reputation Index\s*:?\s*(\d{1,3})(?![\d.])/i.exec(text);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 0 && n <= 100 ? n : null;
}

/** Read one profile politely: GET, the user agent, the timeout, no redirects followed, a size cap. Never throws. */
export async function readProfile(id: string, f: typeof fetch = fetch): Promise<{ score: number } | { error: string }> {
  try {
    const res = await f(profileUrl(id), { headers: { "user-agent": REP_UA, accept: "text/html" }, redirect: "manual", signal: AbortSignal.timeout(REP_TIMEOUT_MS) });
    if (res.status !== 200) return { error: `status ${res.status}` };
    const buf = await res.arrayBuffer();
    const html = new TextDecoder().decode(buf.byteLength > MAX_BYTES ? buf.slice(0, MAX_BYTES) : buf);
    const score = parseScore(html);
    return score === null ? { error: "no score" } : { score };
  } catch (e) {
    return { error: e instanceof Error ? e.name : "failed" };
  }
}

/** Who is due a read: a linked profile, no admin override, and no read in the last REP_EVERY_MS. Oldest first. */
export function dueReads(profiles: Record<string, { rnOperator?: string } | undefined>, rep: Record<string, RepRec> | undefined, tried: Record<string, string> | undefined, nowMs: number): { memberId: string; op: string }[] {
  const out: { memberId: string; op: string; last: string }[] = [];
  for (const [memberId, p] of Object.entries(profiles)) {
    const op = p?.rnOperator;
    if (!op) continue;
    if (rep?.[memberId]?.src === "admin") continue;
    const last = tried?.[memberId] ?? "";
    if (last && nowMs - Date.parse(last) < REP_EVERY_MS) continue;
    out.push({ memberId, op, last });
  }
  return out.sort((a, b) => a.last.localeCompare(b.last)).slice(0, REP_BATCH).map(({ memberId, op }) => ({ memberId, op }));
}
