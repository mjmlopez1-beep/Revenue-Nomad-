/**
 * What the API answers when Merlin cannot serve: 503, never an empty or a sample table.
 *  - Unavailable (lib/table.ts): the state file is damaged and no backup could be read, or
 *    RN_REQUIRE_SEED=1 and the member seed did not load.
 *  - Busy (lib/viewQueue.ts): too many table views are being built at once.
 * Wrap every route handler under app/api/table in guarded().
 */
import { proofHost } from "./proof/host";
import { NextResponse } from "next/server";
import { looking } from "./look";
import { sayWhereItMoved } from "./oldAddress";
import { slowRequest } from "./slow";
import { ASK_HEADER, ONCE_HEADER, cleanOnceId, withOnce } from "./once";

export const DOWN_MESSAGE = "Merlin is paused while a problem is fixed. Try again in a few minutes.";
export const BUSY_MESSAGE = "Merlin is busy right now. Try again in a moment.";

const flagged = (e: unknown, flag: "unavailable" | "busy") => !!e && typeof e === "object" && (e as Record<string, unknown>)[flag] === true;
export const isDown = (e: unknown) => flagged(e, "unavailable");
export const isBusy = (e: unknown) => flagged(e, "busy");

const refuse = (message: string, retryAfter: number) =>
  NextResponse.json({ error: message }, { status: 503, headers: { "retry-after": String(retryAfter), "cache-control": "no-store" } });

/** The 503 for an error that means "not now", or null for any other error. */
export function notNow(e: unknown): NextResponse | null {
  if (isDown(e)) return refuse(DOWN_MESSAGE, 60);
  if (isBusy(e)) return refuse(BUSY_MESSAGE, 2);
  return null;
}

/** The sign-in cookie of a request that may change something (anything but GET and HEAD), or null. */
function writerToken(req: unknown): string | null {
  const r = req as { method?: string; headers?: { get?: (k: string) => string | null } } | null;
  if (!r || typeof r.method !== "string" || r.method === "GET" || r.method === "HEAD" || typeof r.headers?.get !== "function") return null;
  return cookieToken(r.headers.get("cookie"));
}
function cookieToken(cookie: string | null | undefined): string | null {
  const m = /(?:^|;\s*)rn_table=([^;]+)/.exec(cookie ?? "");
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

/**
 * The member behind `token` changed something: the answers kept for them (lib/readShare.ts) go, so their next read
 * shows their change. Loaded only when needed, so this file stays light.
 */
export async function forgetMemberReads(token: string | null): Promise<void> {
  if (!token) return;
  try {
    const [{ memberForToken }, { forgetReads }] = await Promise.all([import("./table"), import("./readShare")]);
    forgetReads((await memberForToken(token))?.id);
  } catch {
    /* nothing kept to forget */
  }
}

/** A request that took long is said in the log (lib/slow.ts): its method, path and query keys, never a value. */
function said(req: unknown, ms: number, status: number): void {
  try {
    const r = req as { method?: string; url?: string } | null;
    if (!r || typeof r.url !== "string") return;
    const u = new URL(r.url, "http://x");
    slowRequest(String(r.method ?? "GET"), u.pathname, [...u.searchParams.keys()], ms, status);
  } catch {
    /* a log line is never worth an error */
  }
}

/**
 * A page that belongs to another member than the one signed in here now (app/ui/whoseTab.ts sends whose page it is): its
 * reads would draw this member's things in the other's page, and its writes would land on the wrong account. 409, nothing
 * read and nothing changed; the page loads again. Signed out is the route's own 401, as before.
 */
async function otherMembersPage(req: unknown): Promise<Response | null> {
  const h = (req as { headers?: { get?: (k: string) => string | null } } | null)?.headers;
  if (typeof h?.get !== "function") return null;
  const page = h.get("x-rn-tab");
  if (!page) return null;
  const token = cookieToken(h.get("cookie"));
  if (!token) return null;
  const { memberForToken } = await import("./table");
  const m = await memberForToken(token);
  if (!m || m.id === page) return null;
  return NextResponse.json({ error: "Someone else is signed in to Merlin here now." }, { status: 409, headers: { "x-rn-switched": "1", "cache-control": "no-store" } });
}

/** An API route asked for on a member's own Proof address. */
function offMerlin(req: unknown): boolean {
  const r = req as { url?: string; headers?: { get?: (k: string) => string | null } } | null;
  return typeof r?.url === "string" && typeof r.headers?.get === "function" && proofHost(r as Parameters<typeof proofHost>[0]) !== null && new URL(r.url).pathname.startsWith("/api/");
}

/** The admin who sees Merlin as a member in this browser, or null (nobody else's cookie counts). */
async function lookingAdmin(req: unknown): Promise<string | null> {
  const h = (req as { headers?: { get?: (k: string) => string | null } } | null)?.headers;
  const cookie = typeof h?.get === "function" ? h.get("cookie") : null;
  if (!cookie || !/(?:^|;\s*)rn_as_member=1(?:;|$)/.test(cookie)) return null;
  const { isAdmin, memberForToken } = await import("./table");
  const m = await memberForToken(cookieToken(cookie));
  return m && isAdmin(m) ? m.id : null;
}

/** The one-time id of a tap that costs or sends something (lib/once.ts), with whose it is. Null for every other request. */
async function onceOf(req: unknown, token: string): Promise<{ id: string; by: string; ask: boolean } | null> {
  const h = (req as { headers: { get: (k: string) => string | null } }).headers;
  const id = cleanOnceId(h.get(ONCE_HEADER));
  if (!id) return null;
  const { memberForToken } = await import("./table");
  const m = await memberForToken(token);
  return m ? { id, by: m.id, ask: h.get(ASK_HEADER) === "1" } : null;
}

/**
 * A route handler that answers 503 instead of throwing when Merlin cannot serve. A request that may change something
 * forgets what was kept for its member, before it runs (a read joining a stale answer meanwhile) and after.
 */
export function guarded<A extends unknown[]>(handler: (...args: A) => Promise<Response>, onDown: (e: unknown) => Response | null = notNow) {
  return async (...args: A): Promise<Response> => {
    const writer = writerToken(args[0]);
    if (writer) await forgetMemberReads(writer);
    const t0 = performance.now();
    let status = 500;
    try {
      // On a member's own address there is no API (lib/proof/host.ts).
      if (offMerlin(args[0])) {
        status = 404;
        return NextResponse.json({ error: "Not found." }, { status, headers: { "cache-control": "no-store" } });
      }
      const other = await otherMembersPage(args[0]);
      if (other) {
        status = other.status;
        return other;
      }
      const admin = await lookingAdmin(args[0]);
      const run = () => (admin ? looking(admin, () => handler(...args)) : handler(...args));
      const once = writer ? await onceOf(args[0], writer) : null;
      const r = await sayWhereItMoved(args[0], await (once ? withOnce(once, run) : run()));
      status = r.status;
      return r;
    } catch (e) {
      const r = onDown(e);
      if (r) {
        status = r.status;
        return r;
      }
      throw e;
    } finally {
      said(args[0], performance.now() - t0, status);
      if (writer) await forgetMemberReads(writer);
    }
  };
}
