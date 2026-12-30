/**
 * GET /api/integrations/google/start[?gmail=1][&from=onboard][&pods=1]: "Connect Google" (lib/google).
 *
 * For the signed-in member only: a one-time state (10 minutes) in memory and as an httpOnly cookie
 * on /api/integrations/google, then Google's consent page. Calendar and Contacts read-only, or, with
 * gmail=1 and only for a member on RN_GOOGLE_GMAIL_TESTERS, Gmail headers (gmail.metadata) added
 * to the same grant (include_granted_scopes). Off, signed out or not set up: back to the page.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { connectStep, noteStepFor } from "@/lib/steps/store";
import { publicOrigin } from "@/lib/mcp/http";
import { limited } from "@/lib/rateLimit";
import { startConnect } from "@/lib/google";
import { FROM_COOKIE, STATE_COOKIE, STATE_COOKIE_PATH } from "@/lib/google/config";
import { sessionBack } from "@/lib/session";

export const dynamic = "force-dynamic";
const COOKIE = "rn_table";
const noStore = { "cache-control": "no-store" };

export const GET = guarded(async (req: NextRequest) => {
  const origin = publicOrigin(req);
  // ?from=session: the guided first session (lib/session.ts). Every way back lands on its people stop, also when Google never answered.
  const session = req.nextUrl.searchParams.get("from") === "session";
  const back = (q: string) => NextResponse.redirect(session ? `${origin}${sessionBack("people", "google", "failed")}` : `${origin}/?p=network${q}`, { status: 303, headers: noStore });
  const token = req.cookies.get(COOKIE)?.value ?? null;
  if (!token) return NextResponse.redirect(`${origin}/`, { status: 303, headers: noStore });
  if (limited(`google-start:${token.slice(-16)}`, 10, 10 * 60_000)) return back("&google=failed");
  const kind = req.nextUrl.searchParams.get("gmail") === "1" ? "gmail" : "google";
  const out = await startConnect(token, origin, kind, req.nextUrl.searchParams.get("from") ?? "", req.nextUrl.searchParams.get("pods") === "1");
  if (!out.ok) return out.why === "off" ? NextResponse.redirect(`${origin}/`, { status: 303, headers: noStore }) : back(out.why === "signed_out" || out.why === "not_configured" ? "" : "&google=failed");
  noteStepFor(token, connectStep("google", "started"));
  const res = NextResponse.redirect(out.url, { status: 302, headers: noStore });
  res.cookies.set(STATE_COOKIE, out.state, { httpOnly: true, sameSite: "lax", secure: origin.startsWith("https://"), path: STATE_COOKIE_PATH, maxAge: 600 });
  // Kept apart from the state, which can be used up or lost. Any other start clears it.
  if (session || req.cookies.get(FROM_COOKIE)) res.cookies.set(FROM_COOKIE, session ? "session" : "", { httpOnly: true, sameSite: "lax", secure: origin.startsWith("https://"), path: STATE_COOKIE_PATH, maxAge: session ? 600 : 0 });
  return res;
});
