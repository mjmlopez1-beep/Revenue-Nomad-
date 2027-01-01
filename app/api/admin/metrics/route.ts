import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { adminMetrics } from "@/lib/table";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
/** "See it as a member" (app/api/table): an admin looking as a member doesn't see the portal. */
const AS_MEMBER_COOKIE = "rn_as_member";
const NO_STORE = { "cache-control": "no-store" };
const err = (message: string, status: number) => NextResponse.json({ error: message }, { status, headers: NO_STORE });

/**
 * An admin's Pilot metrics (lib/table.ts adminMetrics), admins only. Read by the page that shows them: the table no longer
 * carries them. Read only, never kept: the answer is no-store and is built for this request.
 *
 * GET   { admin, version }: AdminStats (lib/tableTypes.ts), and the version of the saved data it was counted on (View.version).
 */
export const GET = guarded(async (req: NextRequest) => {
  if (req.cookies.get(AS_MEMBER_COOKIE)?.value === "1" || req.nextUrl.searchParams.get("as") === "member")
    return err("You're seeing Merlin as a member. Switch back to the admin view to see the admin numbers.", 403);
  const m = await adminMetrics(req.cookies.get(COOKIE)?.value ?? null);
  return m ? NextResponse.json(m, { headers: NO_STORE }) : err("Only admins can see the admin numbers.", 403);
});
