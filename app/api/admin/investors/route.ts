/**
 * The investor graph (lib/investors/graph.ts), admins only. Counts only: never a firm or a company.
 *
 * GET                                           the counts: firms by source, portfolios found, companies with one backer or more.
 * POST ?op=import, a CSV as the body (2 MB)     the starter list: firm name and website, one a line. Each firm once (by
 *                                               domain, else name), added as "import". Counts back.
 *
 * Only with RN_INVESTOR_GRAPH=1. The list itself is never in the repository: the owner uploads it here.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { limited } from "@/lib/rateLimit";
import { importInvestorFirms, isAdmin, loadState, memberForToken } from "@/lib/table";
import { publicOrigin } from "@/lib/mcp/http";
import { IMPORT_MAX_CHARS, graphAdminStats, investorGraphEnabled } from "@/lib/investors/graph";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
const AS_MEMBER_COOKIE = "rn_as_member";
const NO_STORE = { "cache-control": "no-store" };
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });

async function admin(req: NextRequest) {
  const me = await memberForToken(req.cookies.get(COOKIE)?.value ?? null);
  if (!me) return { error: fail("You're signed out. Sign in again.", 401) };
  if (!isAdmin(me)) return { error: fail("Only admins can see or import investor firms.", 403) };
  if (req.cookies.get(AS_MEMBER_COOKIE)?.value === "1") return { error: fail("You're seeing Merlin as a member. Switch back to the admin view first.", 403) };
  if (!investorGraphEnabled()) return { error: fail("Set RN_INVESTOR_GRAPH=1 in Railway first.", 409) };
  return { me };
}

export const GET = guarded(async (req: NextRequest) => {
  const a = await admin(req);
  if (a.error) return a.error;
  return NextResponse.json({ graph: graphAdminStats((await loadState()).investors) }, { headers: NO_STORE });
});

export const POST = guarded(async (req: NextRequest) => {
  const origin = req.headers.get("origin");
  if (origin && origin !== publicOrigin(req) && origin !== req.nextUrl.origin) return fail("That request didn't come from a Merlin page. Reload the page and try again.", 403);
  const a = await admin(req);
  if (a.error) return a.error;
  if (limited(`investors-import:${a.me.id}`, 10, 60_000)) return fail("That's a lot in a minute. Give it a moment.", 429);
  if (req.nextUrl.searchParams.get("op") !== "import") return fail("That didn't go through. Refresh the page and try again.");
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > IMPORT_MAX_CHARS * 2) return fail("That file is over 2 MB. Split it and import each part.", 413);
  const text = await req.text().catch(() => "");
  const r = await importInvestorFirms(req.cookies.get(COOKIE)?.value ?? null, text);
  if (!r.ok) return fail(r.error);
  return NextResponse.json({ result: r, graph: graphAdminStats((await loadState()).investors) }, { headers: NO_STORE });
});
