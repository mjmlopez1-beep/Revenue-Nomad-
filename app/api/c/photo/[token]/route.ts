import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { pagePhoto } from "@/lib/caseShare/store";
import { clientIp, limited } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/c/photo/<page address>: the headshot of the member who sent a case study page, signed out (RN_PULSE_CASE).
 * Only while that page is on, and only a headshot they uploaded. Otherwise 404, always the same.
 */
const none = (status = 404) => new NextResponse(null, { status, headers: { "cache-control": "no-store" } });

export const GET = guarded(async (req: NextRequest, ctx: { params: Promise<{ token: string }> }) => {
  if (limited(`cs-photo:${clientIp(req)}`, 120, 60_000)) return none(429);
  const bytes = await pagePhoto(String((await ctx.params).token ?? "").slice(0, 90));
  if (!bytes) return none();
  return new NextResponse(new Uint8Array(bytes), {
    // Never kept: a link turned off stops its picture at once.
    headers: { "content-type": "image/webp", "content-length": String(bytes.length), "cache-control": "no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'", "x-robots-tag": "noindex" },
  });
});
