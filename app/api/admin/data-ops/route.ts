/**
 * Data operations, admins only, read only (lib/worker/runs.ts): the background job runs, newest first (job, which
 * process ran it, start, end, items done and failed, pages fetched, paid calls and their dollars, items by tier), the
 * month's spend against the budget with its brake, and the worker's last beat. Counts only: never a company, a person
 * or an address.
 *
 * GET ?limit=N   at most N runs (default 100, at most 400)
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { limited } from "@/lib/rateLimit";
import { isAdmin, memberForToken } from "@/lib/table";
import { dataOps } from "@/lib/worker/runs";
import { workerStatus } from "@/lib/worker/status";
import { tiersOn } from "@/lib/worker/tiers";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
const AS_MEMBER_COOKIE = "rn_as_member";
const NO_STORE = { "cache-control": "no-store" };
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });

export const GET = guarded(async (req: NextRequest) => {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = token ? await memberForToken(token) : null;
  if (!me) return fail("You're signed out. Sign in again.", 401);
  if (!isAdmin(me)) return fail("Only admins can see data operations.", 403);
  if (req.cookies.get(AS_MEMBER_COOKIE)?.value === "1" || req.nextUrl.searchParams.get("as") === "member")
    return fail("You're seeing Merlin as a member. Switch back to the admin view first.", 403);
  if (limited(`dataops:${token}`, 120, 60 * 60_000)) return fail("That's 120 in an hour, which is the limit. Try again later.", 429);
  const n = Number.parseInt(req.nextUrl.searchParams.get("limit") ?? "", 10);
  const ops = await dataOps(Number.isFinite(n) && n > 0 ? Math.min(400, n) : 100);
  return NextResponse.json({ ...ops, worker: workerStatus(), tiers: tiersOn() }, { headers: NO_STORE });
});
