import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { NOT_ADMIN_PORTAL } from "@/lib/adminPortal";
import { admin3On, peopleFor, personFor } from "@/lib/admin3";
import { ActionError, health, isAdmin, memberForToken } from "@/lib/table";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" };
const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: NO_STORE });

/**
 * The new admin's people and counts (lib/admin3.ts, RN_ADMIN3), admins only. Read only, nothing logged, 404 with the flag off.
 *
 * GET              everyone and every count, and whether the site, saved data and the disk answer.
 * GET ?id=<id>     one person's page.
 */
export const GET = guarded(async (req: NextRequest) => {
  if (!admin3On()) return err("Nothing here.", 404);
  const token = req.cookies.get("rn_table")?.value ?? null;
  const me = token ? await memberForToken(token) : null;
  if (!me || !isAdmin(me)) return err(NOT_ADMIN_PORTAL, 403);
  if (req.cookies.get("rn_as_member")?.value === "1") return err("You're seeing Merlin as a member. Switch back to the admin view to see the admin portal.", 403);
  try {
    const id = req.nextUrl.searchParams.get("id");
    if (id) return NextResponse.json({ person: await personFor(token, id) }, { headers: NO_STORE });
    const [all, h] = await Promise.all([peopleFor(token), health().catch(() => ({ ok: false }))]);
    return NextResponse.json({ all, up: !!h.ok }, { headers: NO_STORE });
  } catch (e) {
    if (e instanceof ActionError) return err(e.message, e.message === NOT_ADMIN_PORTAL ? 403 : 400);
    throw e;
  }
});
