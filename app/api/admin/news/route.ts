/**
 * What the reader of companies' own news pages found (lib/news, RN_NEWS), admins only.
 *
 * GET           the last run's counts, and the dry run's list: website, what happened, its day and its page, or why it was dropped; never a headline
 * GET ?file=1   the same list as a file
 *
 * The list is deleted 14 days after the dry run began. It reads only: a run starts by itself with the switch.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { newsReport } from "@/lib/news/store";
import { limited } from "@/lib/rateLimit";
import { isAdmin, memberForToken } from "@/lib/table";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: NO_STORE });

export const GET = guarded(async (req: NextRequest) => {
  const token = req.cookies.get("rn_table")?.value ?? null;
  const me = token ? await memberForToken(token) : null;
  if (!me) return fail("You're signed out. Sign in again.", 401);
  if (!isAdmin(me)) return fail("Only admins can see this list.", 403);
  if (req.cookies.get("rn_as_member")?.value === "1") return fail("You're seeing Merlin as a member. Switch back to the admin view first.", 403);
  if (limited(`news:${token}`, 60, 60 * 60_000)) return fail("That's 60 in an hour, which is the limit. Try again later.", 429);
  const report = await newsReport();
  if (!req.nextUrl.searchParams.get("file")) return NextResponse.json(report, { headers: NO_STORE });
  return new NextResponse(JSON.stringify(report.dry, null, 1), { headers: { ...NO_STORE, "content-type": "application/json", "content-disposition": 'attachment; filename="news-dry-run.json"' } });
});
