import { NextRequest, NextResponse } from "next/server";
import { publicOrigin } from "../mcp/http";
import { siteConnectOn } from "./flag";
import type { BuilderKey } from "./types";

/** Where a builder sends the member after its yes page. Back to the Evidence Bank with ?site=connected, denied or failed: what came in the address goes no further. */
export async function backFrom(builder: BuilderKey, req: NextRequest): Promise<NextResponse> {
  if (!siteConnectOn()) return new NextResponse(null, { status: 404, headers: { "cache-control": "no-store" } });
  const S = await import("./store");
  const origin = publicOrigin(req);
  const out = await S.finishSite(req.cookies.get("rn_table")?.value ?? null, builder, req.nextUrl.searchParams, req.cookies.get(S.COOKIE)?.value ?? null, origin);
  const res = NextResponse.redirect(`${origin}/?p=evidence&site=${out}`, { status: 303, headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  res.cookies.set(S.COOKIE, "", { httpOnly: true, sameSite: "lax", secure: origin.startsWith("https://"), path: S.COOKIE_PATH, maxAge: 0 });
  return res;
}
