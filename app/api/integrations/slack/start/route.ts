/**
 * GET /api/integrations/slack/start: the "Add to Slack" button (lib/notify/slackApp.ts).
 *
 * For the signed-in member only: makes a one-time state (10 minutes), sets it as an httpOnly
 * cookie on /api/integrations/slack, and sends the browser to Slack's authorize page with the
 * `incoming-webhook` scope. Signed out, not set up, or not on the plan: back to Integrations.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { connectStep, noteStepFor } from "@/lib/steps/store";
import { publicOrigin } from "@/lib/mcp/http";
import { limited } from "@/lib/rateLimit";
import { sessionBack } from "@/lib/session";
import { FROM_COOKIE, STATE_COOKIE, STATE_COOKIE_PATH, STATE_TTL_MS, startSlackApp } from "@/lib/notify/slackApp";

export const dynamic = "force-dynamic";
const COOKIE = "rn_table";
const noStore = { "cache-control": "no-store" };

export const GET = guarded(async (req: NextRequest) => {
  const origin = publicOrigin(req);
  // ?from=setup: set-up's step 4 (Connect Slack). Slack sends the member back to that step (the callback reads FROM_COOKIE).
  const fromSetup = req.nextUrl.searchParams.get("from") === "setup";
  // ?from=look: the live page of their own website (RN_LOOK_SITE). Slack sends the member back to it.
  const fromLook = req.nextUrl.searchParams.get("from") === "look";
  // ?from=session: the guided first session (lib/session.ts), back on its alerts stop the same way.
  const session = req.nextUrl.searchParams.get("from") === "session";
  // ?from=home: the first Home's Connect (lib/firstdayPage.ts). Slack sends the member back to Home.
  const fromHome = req.nextUrl.searchParams.get("from") === "home";
  const back = (q: string) => NextResponse.redirect(fromLook ? `${origin}/?p=radar&look=1&lookSlack=failed` : session ? `${origin}${sessionBack("alerts", "slack", "failed")}` : fromSetup ? `${origin}/?setupSlack=${q.includes("failed") ? "failed" : "off"}` : fromHome ? `${origin}/?homeSlack=failed` : `${origin}/?p=integrations${q}`, { status: 303, headers: noStore });
  const token = req.cookies.get(COOKIE)?.value ?? null;
  if (!token) return back("");
  if (limited(`slack-start:${token.slice(-16)}`, 10, 10 * 60_000)) return back("&slack=failed");
  const out = await startSlackApp(token, origin);
  if (!out.ok) return back(out.why === "signed_out" || out.why === "not_configured" ? "" : "&slack=failed");
  noteStepFor(token, connectStep("slack", "started"));
  const res = NextResponse.redirect(out.url, { status: 302, headers: noStore });
  res.cookies.set(STATE_COOKIE, out.state, {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https://"),
    path: STATE_COOKIE_PATH,
    maxAge: Math.floor(STATE_TTL_MS / 1000),
  });
  if (fromLook || fromSetup || session || fromHome) res.cookies.set(FROM_COOKIE, fromLook ? "look" : session ? "session" : fromSetup ? "setup" : "home", { httpOnly: true, sameSite: "lax", secure: origin.startsWith("https://"), path: STATE_COOKIE_PATH, maxAge: Math.floor(STATE_TTL_MS / 1000) });
  return res;
});
