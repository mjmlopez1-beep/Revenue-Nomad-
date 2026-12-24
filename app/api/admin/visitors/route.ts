/**
 * Who's looking (RN_VISITORS, lib/visitors), admins only: the 30 day test's scorecard, one row a day of counts for everyone together, and
 * the line revenuenomad.com adds. Never a company, a member or a person. 404 while it is off.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { baseOf } from "@/lib/notify";
import { limited } from "@/lib/rateLimit";
import { isAdmin, loadState, memberForToken } from "@/lib/table";
import { visitorsOn } from "@/lib/visitors/env";
import { siteLine } from "@/lib/visitors/read";
import { paidLimits, profilesKey, visitorCounts } from "@/lib/visitors/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: NO_STORE });

export const GET = guarded(async (req: NextRequest) => {
  if (!visitorsOn()) return new NextResponse(null, { status: 404 });
  const token = req.cookies.get("rn_table")?.value ?? null;
  const me = token ? await memberForToken(token) : null;
  if (!me) return fail("You're signed out. Sign in again.", 401);
  if (!isAdmin(me)) return fail("Only admins can see this.", 403);
  if (req.cookies.get("rn_as_member")?.value === "1") return fail("You're seeing Merlin as a member. Switch back to the admin view first.", 403);
  if (limited(`advisitors:${me.id}`, 240, 60 * 60_000)) return fail("That's 240 in an hour, which is the limit. Try again later.", 429);
  const [days, key, s] = await Promise.all([visitorCounts(30), profilesKey(), loadState()]);
  return NextResponse.json({ days, limits: paidLimits(), line: key ? siteLine(baseOf(s) || req.nextUrl.origin, key, true) : null }, { headers: NO_STORE });
});
