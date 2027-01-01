import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { ActionError, health, isAdmin, memberForToken } from "@/lib/table";
import { NOT_ADMIN_PORTAL, detailFor, portalFor } from "@/lib/adminPortal";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
/** "See it as a member" (app/api/table): an admin looking as a member doesn't see the portal. */
const AS_MEMBER_COOKIE = "rn_as_member";
const NO_STORE = { "cache-control": "no-store" };
const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: NO_STORE });

/**
 * The admin portal's numbers (lib/adminPortal.ts, app/post/admin2), admins only. Read only, nothing logged.
 * Every test account is left out of the numbers and listed on its own.
 *
 * GET                   the report, and whether the site, saved data and the disk answer (lib/table.ts health).
 * GET ?member=<id>      one member: plan, joined, counted or a test account and why, what they did, credits.
 */
export const GET = guarded(async (req: NextRequest) => {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = token ? await memberForToken(token) : null;
  if (!me || !isAdmin(me)) return err(NOT_ADMIN_PORTAL, 403);
  if (req.cookies.get(AS_MEMBER_COOKIE)?.value === "1" || req.nextUrl.searchParams.get("as") === "member")
    return err("You're seeing Merlin as a member. Switch back to the admin view to see the admin portal.", 403);
  try {
    const member = req.nextUrl.searchParams.get("member");
    if (member) return NextResponse.json({ member: await detailFor(token, member) }, { headers: NO_STORE });
    const [report, h] = await Promise.all([portalFor(token), health().catch(() => ({ ok: false }))]);
    return NextResponse.json({ report, up: !!h.ok }, { headers: NO_STORE });
  } catch (e) {
    if (e instanceof ActionError) return err(e.message, e.message === NOT_ADMIN_PORTAL ? 403 : 400);
    throw e;
  }
});
