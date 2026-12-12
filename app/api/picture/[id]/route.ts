import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { clientIp, limited } from "@/lib/rateLimit";
import { PictureProblem, photoFor } from "@/lib/picture";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/picture/<public member id>: a member's uploaded headshot (lib/picture.ts), to a signed-in
 * member who sees that member's name (lib/pictureCore.ts photoShows). Anyone else, or no headshot:
 * 404, the same answer either way, so the address says nothing about who has one.
 */
const none = (status = 404) => new NextResponse(null, { status, headers: { "cache-control": "no-store" } });

export const GET = guarded(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  if (limited(`picture-get:${clientIp(req)}`, 600, 60_000)) return none(429);
  const token = req.cookies.get("rn_table")?.value ?? null;
  if (!token) return none(401);
  const id = String((await ctx.params).id ?? "").slice(0, 80);
  try {
    const bytes = await photoFor(token, id);
    if (!bytes) return none();
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "content-type": "image/webp",
        "content-length": String(bytes.length),
        // Private: a shared cache never keeps it. The address changes with each upload (?v=), so the browser may keep it a day.
        "cache-control": "private, max-age=86400",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'",
        "x-robots-tag": "noindex",
      },
    });
  } catch (e) {
    if (e instanceof PictureProblem) return none(e.status);
    throw e;
  }
});
