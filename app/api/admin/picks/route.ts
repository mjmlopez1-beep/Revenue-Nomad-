/**
 * Merlin's picks (lib/picks), admins only. It reads only, and it works with RN_NEED off: the count that comes before anything goes on.
 *
 * GET              whole picks today by function, over every member with an ideal client (counts, never a member or a company), and the
 *                  admin's own ten best with their parts
 * GET ?learned=1   what came of the picks a member acted on, by rule (RN_PICK_LEARN): counts, none under 20 people
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { dryPicks } from "@/lib/picks/dry";
import { learnOn } from "@/lib/picks/learn";
import { limited } from "@/lib/rateLimit";
import { suggestionCounts } from "@/lib/steps/read";
import { isAdmin, memberForToken } from "@/lib/table";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: NO_STORE });

export const GET = guarded(async (req: NextRequest) => {
  const token = req.cookies.get("rn_table")?.value ?? null;
  const me = token ? await memberForToken(token) : null;
  if (!me) return fail("You're signed out. Sign in again.", 401);
  if (!isAdmin(me)) return fail("Only admins can see this.", 403);
  if (req.cookies.get("rn_as_member")?.value === "1") return fail("You're seeing Merlin as a member. Switch back to the admin view first.", 403);
  if (limited(`picks:${token}`, 12, 60 * 60_000)) return fail("That's 12 in an hour, which is the limit. Try again later.", 429);
  if (req.nextUrl.searchParams.get("learned")) return NextResponse.json({ on: learnOn(), rows: await suggestionCounts() }, { headers: NO_STORE });
  return NextResponse.json(await dryPicks(me.id), { headers: NO_STORE });
});
