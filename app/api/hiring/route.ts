/**
 * Hiring now (lib/hiringNow.ts), a member's alone:
 *
 * GET /api/hiring?q=&fn=Sales,RevOps&sort=newest&quick=fresh,warm&from=0&n=50
 *     One page of the list: the rows from `from` on (50, at most 400), "Showing 50 of N", the number in every function
 *     and in all with this search and these quick filters. n=0 is the counts alone (the function sheet's "Show N roles").
 * GET /api/hiring?company=<public id>
 *     One company's drawer: its open roles, ways in, hiring history and who decides. 404 when the id names no company.
 *
 * Neither builds the member's table. Signed out is 401. "See it as a member" (the rn_as_member cookie) reads as the
 * member for an admin, as the table does.
 */
import { NextResponse, type NextRequest } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { HIRE_ROWS_MAX, hiringCompany, hiringPage } from "@/lib/hiringNow";
import { HIRE_PAGE, askOf } from "@/app/post/hiring/hireList";

export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" };
const err = (message: string, status: number) => NextResponse.json({ error: message }, { status, headers: NO_STORE });

export const GET = guarded(async (req: NextRequest) => {
  const token = req.cookies.get("rn_table")?.value ?? null;
  if (!token) return err("You're signed out. Sign in again to see Hiring now.", 401);
  const q = req.nextUrl.searchParams;
  const asMember = req.cookies.get("rn_as_member")?.value === "1" || q.get("as") === "member";
  const t0 = performance.now();
  const company = q.get("company");
  if (company !== null) {
    const d = await hiringCompany(token, company, { asMember });
    if (d === null) return err("You're signed out. Sign in again to see Hiring now.", 401);
    if (d === undefined) return err("That company is not on Merlin.", 404);
    return NextResponse.json(d, { headers: { ...NO_STORE, "server-timing": `drawer;dur=${Math.round(performance.now() - t0)}` } });
  }
  const n = q.get("n") === null ? HIRE_PAGE : Math.max(0, Math.min(Number(q.get("n")) || 0, HIRE_ROWS_MAX));
  const page = await hiringPage(token, askOf(q), Number(q.get("from") ?? 0) || 0, n, { asMember });
  if (!page) return err("You're signed out. Sign in again to see Hiring now.", 401);
  return NextResponse.json(page, { headers: { ...NO_STORE, "server-timing": `hiring;dur=${Math.round(performance.now() - t0)}` } });
});
