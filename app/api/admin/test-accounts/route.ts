import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { limited } from "@/lib/rateLimit";
import { ActionError, isAdmin, memberForToken } from "@/lib/table";
import { NOT_ADMIN_MARK, setTestMark } from "@/lib/adminPortal";
import { bodyOf } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
/** "See it as a member" (app/api/table): an admin looking as a member can't mark accounts. */
const AS_MEMBER_COOKIE = "rn_as_member";
const NO_STORE = { "cache-control": "no-store" };
const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: NO_STORE });

/**
 * Mark an account as a test account, or unmark it (lib/adminPortal.ts setTestMark, State.testMarks), admins only.
 * It leaves every admin number at once and comes back on unmark. Nothing else about the account changes.
 *
 * POST { memberId, mark: true | false }   the member's detail as it is now.
 */
export const POST = guarded(async (req: NextRequest) => {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = token ? await memberForToken(token) : null;
  if (!me || !isAdmin(me)) return err(NOT_ADMIN_MARK, 403);
  if (req.cookies.get(AS_MEMBER_COOKIE)?.value === "1" || req.nextUrl.searchParams.get("as") === "member")
    return err("You're seeing Merlin as a member. Switch back to the admin view to mark test accounts.", 403);
  if (limited(`testmark:${token}`, 60, 60 * 60_000)) return err("That's 60 in an hour, which is the limit. Try again later.", 429);
  const body = (await bodyOf(req).catch(() => null)) as { memberId?: unknown; mark?: unknown } | null;
  if (!body || typeof body !== "object" || typeof body.mark !== "boolean") return err("That didn't go through. Refresh the page and try again.");
  try {
    return NextResponse.json({ member: await setTestMark(token, body.memberId, body.mark) }, { headers: NO_STORE });
  } catch (e) {
    if (e instanceof ActionError) return err(e.message, e.message === NOT_ADMIN_MARK ? 403 : 400);
    throw e;
  }
});
