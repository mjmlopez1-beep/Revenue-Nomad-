import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { limited } from "@/lib/rateLimit";
import { ActionError, isAdmin, memberForToken } from "@/lib/table";
import { createTestMember, deleteTestMember, listTestMembers, newTestLink } from "@/lib/testMembers";
import { bodyOf } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
/** "See it as a member" (app/api/table): an admin looking as a member can't manage test members. */
const AS_MEMBER_COOKIE = "rn_as_member";
const NO_STORE = { "cache-control": "no-store" };
const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: NO_STORE });
const originOf = (req: NextRequest) =>
  process.env.RN_PUBLIC_URL?.replace(/\/$/, "") || `${req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "")}://${req.headers.get("x-forwarded-host") ?? req.headers.get("host")}`;

/** The admin's token, or the refusal: 403 for anyone else, and for an admin seeing it as a member. */
async function adminToken(req: NextRequest): Promise<string | NextResponse> {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = token ? await memberForToken(token) : null;
  if (!me || !isAdmin(me)) return err("Only admins can manage test members.", 403);
  if (req.cookies.get(AS_MEMBER_COOKIE)?.value === "1" || req.nextUrl.searchParams.get("as") === "member")
    return err("You're seeing Merlin as a member. Switch back to the admin view to manage test members.", 403);
  return token!;
}

/**
 * Test members (lib/testMembers.ts), admins only. Never sends an email or calls another service.
 *
 * GET                                   the test members.
 * POST { op: "create", name?, plan }    a new one (plan "free" | "trial" | "pro") and its one-time sign-in link.
 * POST { op: "link", memberId }         a new one-time sign-in link.
 * POST { op: "delete", memberId }       delete it now, with everything it added.
 */
export const GET = guarded(async (req: NextRequest) => {
  const token = await adminToken(req);
  if (typeof token !== "string") return token;
  return NextResponse.json({ members: await listTestMembers(token) }, { headers: NO_STORE });
});

export const POST = guarded(async (req: NextRequest) => {
  const token = await adminToken(req);
  if (typeof token !== "string") return token;
  if (limited(`testmembers:${token}`, 30, 60 * 60_000)) return err("That's 30 in an hour, which is the limit. Try again later.", 429);
  const body = (await bodyOf(req).catch(() => null)) as { op?: unknown; name?: unknown; plan?: unknown; memberId?: unknown } | null;
  if (!body || typeof body !== "object") return err("That didn't go through. Refresh the page and try again.");
  try {
    if (body.op === "create") return NextResponse.json(await createTestMember(token, { name: body.name, plan: body.plan, origin: originOf(req) }), { headers: NO_STORE });
    if (body.op === "link") return NextResponse.json(await newTestLink(token, body.memberId, originOf(req)), { headers: NO_STORE });
    if (body.op === "delete") return NextResponse.json(await deleteTestMember(token, body.memberId, originOf(req)), { headers: NO_STORE });
    return err("Unknown request.");
  } catch (e) {
    if (e instanceof ActionError) return err(e.message, 400);
    throw e;
  }
});
