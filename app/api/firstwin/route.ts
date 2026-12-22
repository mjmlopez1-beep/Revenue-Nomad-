/**
 * First win (PMF F1, lib/firstWin.ts and lib/firstWinView.ts), for the signed-in member only (the app's cookie).
 *
 * GET                     FirstWinWire: the reveal (counts, the rows, the three best with their evidence, the next step)
 * POST { op: "seen" }     the reveal seen with today's sources (it shows again when a new source is connected)
 * POST { op: "open" }     Show my 3 best: the first time on the account opens the three in full, for no credit
 *
 * Every answer is { firstWin } or { error }. An admin, or a test server (RN_SCAN_TEST=1), also gets each count's company
 * list (firstWin.trace), so every number traces to real companies.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { publicOrigin } from "@/lib/mcp/http";
import { limited } from "@/lib/rateLimit";
import { memberRead } from "@/lib/usageGuard";
import { memberForToken } from "@/lib/table";
import { firstWinAct, firstWinView } from "@/lib/firstWinView";
import { bodyOf } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";
const COOKIE = "rn_table";
const noStore = { "cache-control": "no-store" };
const SIGNED_OUT = "You're signed out. Sign in again.";
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: noStore });

export const GET = guarded(async (req: NextRequest) => {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const who = token ? (await memberForToken(token))?.id : undefined;
  if (!who) return fail(SIGNED_OUT, 401);
  const slow = memberRead(who, "people");
  if (slow) return fail(slow, 429);
  const fw = await firstWinView(token);
  if (!fw) return fail(SIGNED_OUT, 401);
  return NextResponse.json({ firstWin: fw }, { headers: { ...noStore, "server-timing": `firstwin;dur=${fw.ms}` } });
});

export const POST = guarded(async (req: NextRequest) => {
  const origin = req.headers.get("origin");
  if (origin && origin !== publicOrigin(req) && origin !== req.nextUrl.origin)
    return fail("That request didn't come from a Merlin page. Reload the page and try again.", 403);
  const token = req.cookies.get(COOKIE)?.value ?? null;
  if (!token) return fail(SIGNED_OUT, 401);
  const body = (await bodyOf(req).catch(() => null)) as { op?: unknown } | null;
  const op = body?.op === "open" ? "open" : body?.op === "seen" ? "seen" : null;
  if (!op) return fail("That didn't go through. Refresh the page and try again.");
  if (limited(`firstwin:${token.slice(-16)}`, 60, 60 * 60_000)) return fail("That's a lot at once. Give it a few minutes.", 429);
  const fw = await firstWinAct(token, op);
  if (!fw) return fail(SIGNED_OUT, 401);
  return NextResponse.json({ firstWin: fw }, { headers: noStore });
});
