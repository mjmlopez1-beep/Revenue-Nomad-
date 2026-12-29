/**
 * Public pages somebody reported (lib/proof, RN_CASE_PAGES), admins only. Which page, why and when: never by whom.
 *
 * GET                                          { reports: [{ id, path, why, at, status, up }] }
 * GET ?sites=1                                 { members, rows, others }: website builders Merlin can't connect, counts only (RN_SITE_CONNECT)
 * POST { id, op: "keep" | "remove" | "back" }  leave the page up, take it down so its member can't put it back, or let it back
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { bodyOf } from "@/lib/ownKeys";
import { limited } from "@/lib/rateLimit";
import { isAdmin, memberForToken } from "@/lib/table";
import { publicOrigin } from "@/lib/mcp/http";
import { casePagesOn } from "@/lib/proof/flag";
import { siteConnectOn } from "@/lib/site/flag";
import { reports, settle } from "@/lib/proof/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" };
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });
async function admin(req: NextRequest) {
  const me = await memberForToken(req.cookies.get("rn_table")?.value ?? null);
  if (!me) return { error: fail("You're signed out. Sign in again.", 401) };
  if (!isAdmin(me)) return { error: fail("Only admins can see this.", 403) };
  if (req.cookies.get("rn_as_member")?.value === "1") return { error: fail("You're seeing Merlin as a member. Switch back to the admin view first.", 403) };
  return { me };
}
export const GET = guarded(async (req: NextRequest) => {
  const a = await admin(req);
  if (a.error) return a.error;
  if (!casePagesOn()) return fail("Not found.", 404);
  if (req.nextUrl.searchParams.get("sites") === "1") return siteConnectOn() ? NextResponse.json(await (await import("@/lib/site/built")).counts(), { headers: NO_STORE }) : fail("Not found.", 404);
  return NextResponse.json({ reports: await reports() }, { headers: NO_STORE });
});
export const POST = guarded(async (req: NextRequest) => {
  const origin = req.headers.get("origin");
  if (origin && origin !== publicOrigin(req) && origin !== req.nextUrl.origin) return fail("That request didn't come from a Merlin page. Reload the page and try again.", 403);
  const a = await admin(req);
  if (a.error) return a.error;
  if (!casePagesOn()) return fail("Not found.", 404);
  if (limited(`proof-admin:${a.me.id}`, 60, 60_000)) return fail("That's a lot in a minute. Give it a moment.", 429);
  const b = (await bodyOf(req).catch(() => null)) as { id?: unknown; op?: unknown } | null;
  if (b?.op !== "keep" && b?.op !== "remove" && b?.op !== "back") return fail('op is "keep", "remove" or "back".');
  if (!(await settle(b.id, b.op))) return fail("That report is gone.", 404);
  return NextResponse.json({ reports: await reports() }, { headers: NO_STORE });
});
