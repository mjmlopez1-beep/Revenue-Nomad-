/**
 * The second reader of how a company sells (lib/sells2, RN_SELLS2=1), admins only.
 *
 * GET                          how it stands: the run, its cost so far, and the last test with each model's answers side by side
 * POST { op: "run" }           start a run. It stops at RN_SELLS2_USD ($5), or when every company due was read
 * POST { op: "test", sites? }  read 100 companies once with each model. Nothing is written to a company
 * POST { op: "stop" }          send nothing more. What is out is still taken in
 *
 * With the switch off this address is not there.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { bodyOf } from "@/lib/ownKeys";
import { limited } from "@/lib/rateLimit";
import { askFor, sells2Report } from "@/lib/sells2/admin";
import { sells2On } from "@/lib/sells2/config";
import { isAdmin, memberForToken } from "@/lib/table";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
const AS_MEMBER_COOKIE = "rn_as_member";
const NO_STORE = { "cache-control": "no-store" };
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });

async function refused(req: NextRequest) {
  if (!sells2On()) return fail("Not found.", 404);
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = token ? await memberForToken(token) : null;
  if (!me) return fail("You're signed out. Sign in again.", 401);
  if (!isAdmin(me)) return fail("Only admins can see this reader.", 403);
  if (req.cookies.get(AS_MEMBER_COOKIE)?.value === "1") return fail("You're seeing Merlin as a member. Switch back to the admin view first.", 403);
  if (limited(`sells2:${token}`, 60, 60 * 60_000)) return fail("That's 60 in an hour, which is the limit. Try again later.", 429);
  return null;
}

export const GET = guarded(async (req: NextRequest) => (await refused(req)) ?? NextResponse.json(await sells2Report(), { headers: NO_STORE }));

export const POST = guarded(async (req: NextRequest) => {
  const no = await refused(req);
  if (no) return no;
  const b = (await bodyOf(req)) as { op?: unknown; sites?: unknown } | null;
  if (b?.op !== "run" && b?.op !== "test" && b?.op !== "stop") return fail("Say what to do: run, test or stop.");
  const sites = Array.isArray(b.sites) ? b.sites.filter((x): x is string => typeof x === "string").slice(0, 200) : undefined;
  const why = await askFor(b.op, sites);
  return why ? fail(why, 409) : NextResponse.json({ ok: true, ...(await sells2Report()) }, { headers: NO_STORE });
});
