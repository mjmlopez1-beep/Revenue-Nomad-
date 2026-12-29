import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { publicOrigin } from "@/lib/mcp/http";
import { siteConnectOn } from "@/lib/site/flag";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Where Webflow sends the member after its yes page (lib/site/webflow.ts). Back to the Evidence Bank with ?site=connected, denied or failed. */
export const GET = guarded(async (req: NextRequest) => {
  if (!siteConnectOn()) return new NextResponse(null, { status: 404, headers: { "cache-control": "no-store" } });
  const S = await import("@/lib/site/store");
  const origin = publicOrigin(req);
  const out = await S.finishSite(req.cookies.get("rn_table")?.value ?? null, "webflow", req.nextUrl.searchParams, req.cookies.get(S.COOKIE)?.value ?? null, origin);
  const res = NextResponse.redirect(`${origin}/?p=evidence&site=${out}`, { status: 303, headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  res.cookies.set(S.COOKIE, "", { httpOnly: true, sameSite: "lax", secure: origin.startsWith("https://"), path: S.COOKIE_PATH, maxAge: 0 });
  return res;
});
