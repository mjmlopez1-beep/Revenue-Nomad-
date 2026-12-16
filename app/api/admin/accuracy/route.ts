/**
 * The owner's data accuracy report, admins only. Counts only: never a company's name, website or
 * About. Also 40 company ids picked at random (ids only) for a manual spot-check.
 *
 * GET   companies labeled IT Services whose About reads as software; companies whose industry the
 *       company's own words would change; companies with a website and no About; websites that are
 *       login pages; companies with no Sells to; About coverage and the days left at the daily limit; generic tech
 *       industries before and after the company's own words are read again; websites that disagree with the
 *       company's LinkedIn page; logos found, missing and not looked up yet; and each key fact on file.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { limited } from "@/lib/rateLimit";
import { logoCounts } from "@/lib/logo";
import { accuracyReport, isAdmin, memberForToken } from "@/lib/table";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
/** "See it as a member" (app/api/table): an admin looking as a member gets no admin report. */
const AS_MEMBER_COOKIE = "rn_as_member";
const NO_STORE = { "cache-control": "no-store" };
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });

export const GET = guarded(async (req: NextRequest) => {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = token ? await memberForToken(token) : null;
  if (!me) return fail("You're signed out. Sign in again.", 401);
  if (!isAdmin(me)) return fail("Only admins can see the accuracy report.", 403);
  if (req.cookies.get(AS_MEMBER_COOKIE)?.value === "1" || req.nextUrl.searchParams.get("as") === "member")
    return fail("You're seeing Merlin as a member. Switch back to the admin view first.", 403);
  if (limited(`accuracy:${token}`, 30, 60 * 60_000)) return fail("That's 30 in an hour, which is the limit. Try again later.", 429);
  return NextResponse.json({ report: await accuracyReport(Date.now(), 40, Math.random, logoCounts) }, { headers: NO_STORE });
});
