/**
 * GET ?k=<key>: the button of Free's Slack post (lib/radar/one.ts), whose company has no name there. For the member it was
 * posted to, signed in, it opens that company. Signed out: Merlin's front page keeps the key and comes back here after sign-in.
 * Anyone else (a channel is shared): their own Crystal Ball, and nothing about the company.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { clientIp, limited } from "@/lib/rateLimit";
import { publicOrigin } from "@/lib/mcp/http";
import { oneOpened } from "@/lib/radar";
import { memberForToken } from "@/lib/table";

export const dynamic = "force-dynamic";

export const GET = guarded(
  async (req: NextRequest) => {
    const k = req.nextUrl.searchParams.get("k");
    const token = req.cookies.get("rn_table")?.value ?? null;
    const busy = limited(`radar-one:${clientIp(req)}`, 60, 60_000);
    const to = busy ? null : await oneOpened(token, k);
    const out = to ?? (!busy && k && /^[\w-]{22}$/.test(k) && !(await memberForToken(token)) ? `/?one=${k}` : "/?p=radar");
    return NextResponse.redirect(`${publicOrigin(req)}${out}`, { status: 302, headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  },
  () => new NextResponse(null, { status: 302, headers: { location: "/" } }),
);
