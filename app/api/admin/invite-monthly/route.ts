import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { limited } from "@/lib/rateLimit";
import { ActionError, isAdmin, memberForToken } from "@/lib/table";
import { schedDry, sendSchedTest } from "@/lib/cadence/run";
import { SCHED_KINDS, type SchedKind } from "@/lib/cadence/core";
import { NOT_ADMIN_MONTHLY, monthlyDry, sendMonthlyTest } from "@/lib/inviteMonthly";
import { policyCount, sendPolicyTest } from "@/lib/policy/notice";
import { publicOrigin } from "@/lib/mcp/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" };
const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: NO_STORE });

/**
 * "Fractionals to invite" (lib/inviteMonthly.ts), admins only, not while seeing Merlin as a member.
 *
 * POST { op: "test" }   the admin's own email, to their own address only.
 * POST { op: "test", kind: "crystal" | "weekly" | "podpicks" | "toinvite" }   the same for any scheduled email (lib/cadence).
 * POST { op: "plan" }   { plan }: the next 4 weeks, by day: how many members would get each, and meet the cap. Counts only.
 * POST { op: "dry" }    { dry }: how many members would get it now and how many people each lists. Counts only.
 * POST { op: "policy-test" }   the notice that the Privacy Policy changes (lib/policy), to the admin's own address only.
 * POST { op: "policy-count" }  { count }: how many members would be told, and how many not, by why. Counts only.
 */
export const POST = guarded(async (req: NextRequest) => {
  const token = req.cookies.get("rn_table")?.value ?? null;
  const me = token ? await memberForToken(token) : null;
  if (!me || !isAdmin(me)) return err(NOT_ADMIN_MONTHLY, 403);
  if (req.cookies.get("rn_as_member")?.value === "1") return err("You're seeing Merlin as a member. Switch back to the admin view first.", 403);
  if (limited(`invite-monthly:${me.id}`, 20, 60 * 60_000)) return err("That's 20 in an hour, which is the limit. Try again later.", 429);
  const body = (await req.json().catch(() => null)) as { op?: unknown; kind?: unknown } | null;
  try {
    if (body?.op === "test" && SCHED_KINDS.includes(body.kind as SchedKind)) return NextResponse.json(await sendSchedTest(token, body.kind as SchedKind, publicOrigin(req)), { headers: NO_STORE });
    if (body?.op === "policy-test") return NextResponse.json(await sendPolicyTest(token, publicOrigin(req)), { headers: NO_STORE });
    if (body?.op === "policy-count") return NextResponse.json({ count: await policyCount(token) }, { headers: NO_STORE });
    if (body?.op === "plan") return NextResponse.json({ plan: await schedDry(token) }, { headers: NO_STORE });
    if (body?.op === "test") return NextResponse.json(await sendMonthlyTest(token, publicOrigin(req)), { headers: NO_STORE });
    if (body?.op === "dry") return NextResponse.json({ dry: await monthlyDry(token) }, { headers: NO_STORE });
    return err("That didn't go through. Refresh the page and try again.");
  } catch (e) {
    if (e instanceof ActionError) return err(e.message, e.message === NOT_ADMIN_MONTHLY ? 403 : 400);
    throw e;
  }
});
