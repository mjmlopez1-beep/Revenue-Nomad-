import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { ActionError, isAdmin, memberForToken } from "@/lib/table";
import { NOT_ADMIN_MEMBERS, membersList } from "@/lib/adminMembers";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
/** "See it as a member" (app/api/table): an admin looking as a member doesn't see the list. */
const AS_MEMBER_COOKIE = "rn_as_member";
const NO_STORE = { "cache-control": "no-store" };
const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: NO_STORE });

/**
 * The Members list, for admins (lib/adminMembers.ts, app/post/AdminMembers.tsx). Read only, nothing logged.
 *
 * GET    every member: name, email, joined, how, plan, onboarding, last visit and status; closed accounts with the close date only.
 */
export const GET = guarded(async (req: NextRequest) => {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = token ? await memberForToken(token) : null;
  if (!me || !isAdmin(me)) return err(NOT_ADMIN_MEMBERS, 403);
  if (req.cookies.get(AS_MEMBER_COOKIE)?.value === "1" || req.nextUrl.searchParams.get("as") === "member")
    return err("You're seeing Merlin as a member. Switch back to the admin view to see the members list.", 403);
  try {
    return NextResponse.json(await membersList(token), { headers: NO_STORE });
  } catch (e) {
    if (e instanceof ActionError) return err(e.message, 403);
    throw e;
  }
});
