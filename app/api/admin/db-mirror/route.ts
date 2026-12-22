/**
 * The Postgres mirror (phase A, lib/db/README.md), admins only. Counts and collection names only: never a record.
 *
 * GET                     the mirror's state: on or off, caught up or not, rows, failures, write and diff times, the last match check;
 *                         with RN_DB_FEED the commit version and the one Postgres holds; with RN_DB_READS each question's counts (lib/data/ask.ts);
 *                         with RN_DB_CLAIMS what was claimed (lib/db/claims.ts)
 * POST { op: "check" }    run the match check now (after the mirror has caught up) and answer with its result
 * POST { op: "resync" }   a full resync now, then the match check
 *
 * POST { op: "confirm", rows: N }   the guard refuses to delete N rows (GET `refusing`, lib/db/guard.ts): delete them, on purpose
 *
 * POST { op: "forget-money", keys: N }   after an older file was put back on purpose (docs/RESTORE-RUNBOOK.md): the N payments and credit
 *                         lines Postgres knows were given and the state does not hold (GET `claims.missing`) may be given again
 *
 * With the mirror off (RN_DB_MIRROR unset or no DATABASE_URL) it answers { on: false } and touches nothing.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { limited } from "@/lib/rateLimit";
import { isAdmin, memberForToken } from "@/lib/table";
import { mirrorModule } from "@/lib/db/hook";
import { readsStatus } from "@/lib/data/ask";
import { claimsOn, claimsStatus, forgetMoney, moneyBehind } from "@/lib/db/claims";
import { moneyInState } from "@/lib/billing/server";
import { writesStatus } from "@/lib/db/writes";
import { balancesStatus } from "@/lib/db/balances";
import { bodyOf } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
const AS_MEMBER_COOKIE = "rn_as_member";
const NO_STORE = { "cache-control": "no-store" };
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });

async function admin(req: NextRequest): Promise<{ token: string } | Response> {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = token ? await memberForToken(token) : null;
  if (!token || !me) return fail("You're signed out. Sign in again.", 401);
  if (!isAdmin(me)) return fail("Only admins can see the database mirror.", 403);
  if (req.cookies.get(AS_MEMBER_COOKIE)?.value === "1" || req.nextUrl.searchParams.get("as") === "member")
    return fail("You're seeing Merlin as a member. Switch back to the admin view first.", 403);
  return { token };
}

export const GET = guarded(async (req: NextRequest) => {
  const a = await admin(req);
  if (a instanceof Response) return a;
  if (limited(`dbmirror:${a.token}`, 240, 60 * 60_000)) return fail("That's 240 in an hour, which is the limit. Try again later.", 429);
  const m = await mirrorModule();
  const reads = readsStatus();
  const status = claimsStatus();
  const claims = status && { ...status, ...(claimsOn("money") ? { missing: await moneyBehind(moneyInState).catch(() => null) } : {}) };
  const writes = writesStatus();
  const balances = balancesStatus();
  return NextResponse.json(m ? { ...m.mirrorStatus(), ...(reads.on ? { reads } : {}), ...(claims ? { claims } : {}), ...(writes ? { writes } : {}), ...(balances ? { balances } : {}) } : { on: false, ...(claims ? { claims } : {}) }, { headers: NO_STORE });
});

export const POST = guarded(async (req: NextRequest) => {
  const a = await admin(req);
  if (a instanceof Response) return a;
  if (limited(`dbmirror-run:${a.token}`, 60, 60 * 60_000)) return fail("That's 60 in an hour, which is the limit. Try again later.", 429);
  const body = (await bodyOf(req).catch(() => null)) as { op?: unknown; rows?: unknown; keys?: unknown } | null;
  const op = body?.op;
  if (op === "forget-money") {
    if (!claimsOn("money")) return NextResponse.json({ on: false }, { headers: NO_STORE });
    try {
      return NextResponse.json({ forgotten: await forgetMoney(body?.keys, moneyInState) }, { headers: NO_STORE });
    } catch (e) {
      return e instanceof Error && e.message.startsWith("The count is") ? fail(e.message, 409) : fail("Postgres did not answer. Nothing changed.", 503);
    }
  }
  if (op !== "check" && op !== "resync" && op !== "confirm") return fail('Send { "op": "check" }, { "op": "resync" } or { "op": "confirm", "rows": N }.');
  const m = await mirrorModule();
  if (!m) return NextResponse.json({ on: false }, { headers: NO_STORE });
  try {
    const result = op === "check" ? await m.checkNow() : op === "confirm" ? await m.confirmHold(body?.rows) : await m.resyncNow();
    return NextResponse.json({ on: true, result, status: m.mirrorStatus() }, { headers: NO_STORE });
  } catch (e) {
    if (e instanceof m.Held) return NextResponse.json({ on: true, error: e.message, status: m.mirrorStatus() }, { status: 409, headers: NO_STORE });
    return NextResponse.json({ on: true, error: e instanceof Error && e.message.startsWith("The mirror") ? e.message : "The check could not run: Postgres did not answer.", status: m.mirrorStatus() }, { status: 503, headers: NO_STORE });
  }
});
