/**
 * Merlin's own dated history (lib/past, RN_HISTORY), admins only. It reads only.
 *
 * GET              how much is kept, and how each Monday's list did so far: counts, never a company
 * GET ?company=id  one company's dated facts, the newest first
 * GET ?week=day    that Monday's frozen lists, as a file
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { timeline } from "@/lib/past/facts";
import { countWeeks, readWeek } from "@/lib/past/lists";
import { RULES } from "@/lib/past/rules";
import { pastOf, pastStatus } from "@/lib/past/store";
import { lastFold } from "@/lib/past/tick";
import { limited } from "@/lib/rateLimit";
import { isAdmin, loadSeed, loadState, memberForToken, tableInternals as T } from "@/lib/table";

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
  if (limited(`past:${token}`, 60, 60 * 60_000)) return fail("That's 60 in an hour, which is the limit. Try again later.", 429);
  const week = req.nextUrl.searchParams.get("week");
  if (week) {
    const w = await readWeek(week);
    if (!w) return fail("No list was made that Monday.", 404);
    return new NextResponse(JSON.stringify(w), { headers: { ...NO_STORE, "content-type": "application/json", "content-disposition": `attachment; filename="lists-${w.week}.json"` } });
  }
  const pub = req.nextUrl.searchParams.get("company");
  if (pub) {
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    const id = T.companyOf(await T.graphSliced(seed, s), pub);
    const c = id && (await pastOf(id));
    if (!c) return fail("Nothing is kept for that company yet.", 404);
    return NextResponse.json({ looks: c.looks, facts: timeline(c) }, { headers: NO_STORE });
  }
  return NextResponse.json({ now: pastStatus(), last: await lastFold(), rules: RULES, lists: await countWeeks() }, { headers: NO_STORE });
});
