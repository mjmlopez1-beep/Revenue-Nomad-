/**
 * "Rows that are not companies" (lib/notCompaniesAdmin.ts), admins only: what a start's pass sets aside, or would.
 *
 * GET                          the number of each kind, and how many stay.
 * GET ?list=sale&page=2        the same, with 50 rows of that list.
 * POST { id, keep }            "Keep it": the row stays for good. keep: false takes that back.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { publicOrigin } from "@/lib/mcp/http";
import { keepOdd, ODD_LISTS, oddView, type OddList } from "@/lib/notCompaniesAdmin";
import { bodyOf } from "@/lib/ownKeys";
import { limited } from "@/lib/rateLimit";
import { AS_MEMBER_SAY, isAdmin, memberForToken, type Member } from "@/lib/table";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" };
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });

async function admin(req: NextRequest): Promise<Member | Response> {
  const me = await memberForToken(req.cookies.get("rn_table")?.value ?? null);
  if (!me) return fail("You're signed out. Sign in again.", 401);
  if (!isAdmin(me)) return fail("Only admins can see this.", 403);
  if (req.cookies.get("rn_as_member")?.value === "1") return fail(AS_MEMBER_SAY, 403);
  if (limited(`notcompanies:${me.id}`, 120, 60_000)) return fail("That's a lot in a minute. Give it a moment.", 429);
  return me;
}

export const GET = guarded(async (req: NextRequest) => {
  const me = await admin(req);
  if (me instanceof Response) return me;
  const of = req.nextUrl.searchParams.get("list");
  if (of !== null && !(ODD_LISTS as readonly string[]).includes(of)) return fail("There is no such list.", 404);
  return NextResponse.json(await oddView((of as OddList | null) ?? undefined, Number(req.nextUrl.searchParams.get("page") ?? 1)), { headers: NO_STORE });
});

export const POST = guarded(async (req: NextRequest) => {
  const origin = req.headers.get("origin");
  if (origin && origin !== publicOrigin(req) && origin !== req.nextUrl.origin) return fail("That request didn't come from a Merlin page. Reload the page and try again.", 403);
  const me = await admin(req);
  if (me instanceof Response) return me;
  const b = (await bodyOf(req).catch(() => null)) as { id?: unknown; keep?: unknown } | null;
  if (typeof b?.id !== "string" || typeof b.keep !== "boolean") return fail("That didn't go through. Try again.");
  const r = await keepOdd(b.id, b.keep);
  return r.ok ? NextResponse.json({ kept: r.kept }, { headers: NO_STORE }) : fail(r.error);
});
