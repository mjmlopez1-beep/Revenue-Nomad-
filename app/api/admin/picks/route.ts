/**
 * Merlin's picks (lib/picks), admins only. It reads only, and it works with RN_NEED off: the count that comes before anything goes on.
 *
 * GET              a page to read: the admin's own ten best with their parts, and whole picks today by function, over every member with
 *                  an ideal client (counts, never a member or a company), counted once an hour in the background (lib/picks/dry.ts)
 * GET ?json        the same as raw data
 * GET ?learned=1   what came of the picks members acted on, by week and rule (RN_PICK_LEARN): under 5 reads "fewer than 5"
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { dryPicks } from "@/lib/picks/dry";
import { dryError, dryHtml } from "@/lib/picks/dryPage";
import { learnOn } from "@/lib/picks/learn";
import { limited } from "@/lib/rateLimit";
import { suggestionCounts } from "@/lib/steps/read";
import { isAdmin, memberForToken } from "@/lib/table";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" };
const page = (html: string, status = 200) => new NextResponse(html, { status, headers: { ...NO_STORE, "content-type": "text/html; charset=utf-8" } });

export const GET = guarded(async (req: NextRequest) => {
  const q = req.nextUrl.searchParams;
  const raw = q.has("json") || q.has("learned");
  const fail = (error: string, status: number) => (raw ? NextResponse.json({ error }, { status, headers: NO_STORE }) : page(dryError(error), status));
  const token = req.cookies.get("rn_table")?.value ?? null;
  const me = token ? await memberForToken(token) : null;
  if (!me) return fail("You're signed out. Sign in again.", 401);
  if (!isAdmin(me)) return fail("Only admins can see this.", 403);
  if (req.cookies.get("rn_as_member")?.value === "1") return fail("You're seeing Merlin as a member. Switch back to the admin view first.", 403);
  if (limited(`picks:${token}`, 12, 60 * 60_000)) return fail("That's 12 in an hour, which is the limit. Try again later.", 429);
  if (q.get("learned")) return NextResponse.json({ on: learnOn(), rows: await suggestionCounts() }, { headers: NO_STORE });
  const d = await dryPicks(me.id);
  return raw ? NextResponse.json(d, { headers: NO_STORE }) : page(dryHtml(d));
});
