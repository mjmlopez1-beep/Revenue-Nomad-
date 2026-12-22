import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { limited } from "@/lib/rateLimit";
import { ActionError, isAdmin, memberForToken } from "@/lib/table";
import { adminRestore } from "@/lib/account";
import { NOT_ADMIN, adminCloseAccount, closePreview, recentClosures, searchMembers } from "@/lib/adminClose";
import { bodyOf } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
/** "See it as a member" (app/api/table): an admin looking as a member can't close accounts. */
const AS_MEMBER_COOKIE = "rn_as_member";
const NO_STORE = { "cache-control": "no-store" };
const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: NO_STORE });
const originOf = (req: NextRequest) =>
  process.env.RN_PUBLIC_URL?.replace(/\/$/, "") || `${req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "")}://${req.headers.get("x-forwarded-host") ?? req.headers.get("host")}`;

/** The admin's token, or the refusal: 403 for anyone else, and for an admin seeing it as a member. */
async function adminToken(req: NextRequest): Promise<string | NextResponse> {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = token ? await memberForToken(token) : null;
  if (!me || !isAdmin(me)) return err(NOT_ADMIN, 403);
  if (req.cookies.get(AS_MEMBER_COOKIE)?.value === "1" || req.nextUrl.searchParams.get("as") === "member")
    return err("You're seeing Merlin as a member. Switch back to the admin view to close accounts.", 403);
  return token!;
}

/**
 * Close an account, for admins (lib/adminClose.ts). Never the admin's own, never another admin's.
 *
 * GET ?q=<email or name>                     the members that match, with plan, join date and seats.
 * GET                                        the accounts closed in the last 30 days.
 * POST { op: "preview", memberId }           the confirm step: the member, and the companies only they added.
 * POST { op: "close", memberId, confirm: true, removeCompanies? }   close it now.
 * POST { op: "restore", memberId }           bring one back within its 30 days.
 */
export const GET = guarded(async (req: NextRequest) => {
  const token = await adminToken(req);
  if (typeof token !== "string") return token;
  const q = req.nextUrl.searchParams.get("q");
  try {
    if (q !== null) return NextResponse.json({ members: await searchMembers(token, q) }, { headers: NO_STORE });
    return NextResponse.json({ closed: await recentClosures(token) }, { headers: NO_STORE });
  } catch (e) {
    if (e instanceof ActionError) return err(e.message, 403);
    throw e;
  }
});

export const POST = guarded(async (req: NextRequest) => {
  const token = await adminToken(req);
  if (typeof token !== "string") return token;
  if (limited(`adminclose:${token}`, 60, 60 * 60_000)) return err("That's 60 in an hour, which is the limit. Try again later.", 429);
  const body = (await bodyOf(req).catch(() => null)) as { op?: unknown; memberId?: unknown; confirm?: unknown; removeCompanies?: unknown } | null;
  if (!body || typeof body !== "object") return err("That didn't go through. Refresh the page and try again.");
  try {
    if (body.op === "preview") return NextResponse.json(await closePreview(token, body.memberId), { headers: NO_STORE });
    if (body.op === "close") {
      if (body.confirm !== true) return err("Confirm that you want to close the account.");
      return NextResponse.json(await adminCloseAccount(token, { memberId: body.memberId, removeCompanies: body.removeCompanies, origin: originOf(req) }), { headers: NO_STORE });
    }
    if (body.op === "restore") return NextResponse.json(await adminRestore(token, body.memberId), { headers: NO_STORE });
    return err("Unknown request.");
  } catch (e) {
    if (e instanceof ActionError) return err(e.message, 403);
    throw e;
  }
});
