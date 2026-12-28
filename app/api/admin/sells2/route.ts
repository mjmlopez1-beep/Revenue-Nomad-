/**
 * The second reader of how a company sells (lib/sells2), admins only: a run with RN_SELLS2=1, the test with RN_SELLS2_TEST=1.
 *
 * GET                          how it stands: the run, its cost so far, and the last test with each model's answers side by side
 * GET ?list=1                  the test's 100 companies, as a file, before or after it runs. Sends nothing
 * GET ?answers=1               the test's counts and answers, as a file
 * POST { op: "run" }           start a run. It stops at RN_SELLS2_USD ($5), or when every company due was read
 * POST { op: "test", sites?, again? }  read 100 companies once with each model, $5 at most for every test there will ever be. Nothing is written to a
 *                              company. It runs once: a second one needs again: true
 * POST { op: "stop" }          send nothing more. What is out is still taken in
 *
 * Neither starts before Privacy 1.11 has started for everyone (lib/sells2/start.ts).
 *
 * With both switches off this address is not there.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { bodyOf } from "@/lib/ownKeys";
import { limited } from "@/lib/rateLimit";
import { askFor, sells2Report, testList } from "@/lib/sells2/admin";
import { sells2Any } from "@/lib/sells2/config";
import { isAdmin, memberForToken } from "@/lib/table";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
const AS_MEMBER_COOKIE = "rn_as_member";
const NO_STORE = { "cache-control": "no-store" };
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });

async function refused(req: NextRequest) {
  if (!sells2Any()) return fail("Not found.", 404);
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = token ? await memberForToken(token) : null;
  if (!me) return fail("You're signed out. Sign in again.", 401);
  if (!isAdmin(me)) return fail("Only admins can see this reader.", 403);
  if (req.cookies.get(AS_MEMBER_COOKIE)?.value === "1") return fail("You're seeing Merlin as a member. Switch back to the admin view first.", 403);
  if (limited(`sells2:${token}`, 60, 60 * 60_000)) return fail("That's 60 in an hour, which is the limit. Try again later.", 429);
  return null;
}

export const GET = guarded(async (req: NextRequest) => {
  const no = await refused(req);
  if (no) return no;
  const q = req.nextUrl.searchParams;
  const file = (name: string, x: unknown) => new NextResponse(JSON.stringify(x, null, 1), { headers: { ...NO_STORE, "content-type": "application/json", "content-disposition": `attachment; filename="${name}"` } });
  if (q.get("list")) return file("sells-to-test-list.json", await testList());
  const report = await sells2Report();
  return q.get("answers") ? file("sells-to-test-answers.json", { test: report.test }) : NextResponse.json(report, { headers: NO_STORE });
});

export const POST = guarded(async (req: NextRequest) => {
  const no = await refused(req);
  if (no) return no;
  const b = (await bodyOf(req)) as { op?: unknown; sites?: unknown; again?: unknown } | null;
  if (b?.op !== "run" && b?.op !== "test" && b?.op !== "stop") return fail("Say what to do: run, test or stop.");
  const sites = Array.isArray(b.sites) ? b.sites.filter((x): x is string => typeof x === "string").slice(0, 200) : undefined;
  const why = await askFor(b.op, sites, b.again === true);
  return why ? fail(why, 409) : NextResponse.json({ ok: true, ...(await sells2Report()) }, { headers: NO_STORE });
});
