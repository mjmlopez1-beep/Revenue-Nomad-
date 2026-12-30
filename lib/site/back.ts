import { NextRequest, NextResponse } from "next/server";
import { publicOrigin } from "../mcp/http";
import { siteConnectOn } from "./flag";
import type { BuilderKey } from "./types";

/** What came in the address stays out of every Referer: WordPress puts the password made for Merlin there. */
const HEAD = { "cache-control": "no-store", "referrer-policy": "no-referrer" };
/** Where a builder sends the member after its yes page. Back to the Evidence Bank with ?site=connected, denied, failed or first, whatever happens: what came in the address goes no further. */
export async function backFrom(builder: BuilderKey, req: NextRequest): Promise<NextResponse> {
  if (!siteConnectOn()) return new NextResponse(null, { status: 404, headers: HEAD });
  const S = await import("./store");
  const origin = publicOrigin(req);
  const out = await S.finishSite(req.cookies.get("rn_table")?.value ?? null, builder, req.nextUrl.searchParams, req.cookies.get(S.COOKIE)?.value ?? null, origin).catch((e) => {
    // Never the error itself: it could hold what came in the address.
    console.error(`website: a yes at ${builder} could not be kept (${e instanceof Error ? e.name : "unknown"})`);
    return "failed" as const;
  });
  const res = NextResponse.redirect(`${origin}/?p=evidence&site=${out}`, { status: 303, headers: HEAD });
  res.cookies.set(S.COOKIE, "", { httpOnly: true, sameSite: "lax", secure: origin.startsWith("https://"), path: S.COOKIE_PATH, maxAge: 0 });
  return res;
}
