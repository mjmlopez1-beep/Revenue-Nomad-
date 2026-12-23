import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { bodyOf } from "@/lib/ownKeys";
import { limited } from "@/lib/rateLimit";
import { ActionError, isAdmin, memberForToken } from "@/lib/table";
import { NOT_ADMIN_STEPS, stepsNoticeLook, stepsNoticeSend, stepsNoticeTest } from "@/lib/stepsNotice";
import { publicOrigin } from "@/lib/mcp/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" };
const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: NO_STORE });

/**
 * The email about recording steps (lib/stepsNotice.ts), admins only, not while seeing Merlin as a member.
 *
 * POST { op: "look" }           { look }: who it goes to now, as counts, and the email itself.
 * POST { op: "test" }           the email, to the admin's own address only.
 * POST { op: "send", count }    to the next members. `count` is the number the page showed.
 */
export const POST = guarded(async (req: NextRequest) => {
  const token = req.cookies.get("rn_table")?.value ?? null;
  const me = token ? await memberForToken(token) : null;
  if (!me || !isAdmin(me)) return err(NOT_ADMIN_STEPS, 403);
  if (req.cookies.get("rn_as_member")?.value === "1") return err("You're seeing Merlin as a member. Switch back to the admin view first.", 403);
  if (limited(`steps-notice:${me.id}`, 60, 60 * 60_000)) return err("That's 60 in an hour, which is the limit. Try again later.", 429);
  const body = (await bodyOf(req).catch(() => null)) as { op?: unknown; count?: unknown } | null;
  try {
    if (body?.op === "look") return NextResponse.json({ look: await stepsNoticeLook(token, publicOrigin(req)) }, { headers: NO_STORE });
    if (body?.op === "test") return NextResponse.json(await stepsNoticeTest(token, publicOrigin(req)), { headers: NO_STORE });
    if (body?.op === "send") return NextResponse.json({ sent: await stepsNoticeSend(token, body.count, { origin: publicOrigin(req) }) }, { headers: NO_STORE });
    return err("That didn't go through. Refresh the page and try again.");
  } catch (e) {
    if (e instanceof ActionError) return err(e.message, e.message === NOT_ADMIN_STEPS ? 403 : 400);
    throw e;
  }
});
