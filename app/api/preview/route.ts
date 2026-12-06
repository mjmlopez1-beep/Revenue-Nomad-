import { NextRequest, NextResponse } from "next/server";
import { clientIp, limited } from "@/lib/rateLimit";
import { PreviewError, describedPreview } from "@/lib/preview";

export const dynamic = "force-dynamic";

/**
 * GET /api/preview?fn=Sales: the live landing page's preview (app/landing/skin/LandingPreview.tsx),
 * signed out. Counts for one function and a few companies described by their free facts (industry,
 * size, revenue, region, the functions they hired fractionals for, how many open roles), never
 * named, never a person, a domain, a role title, a posting or a rate (lib/preview.ts
 * describedPreview). 400 on a function not on the list, 429 past 60 a minute from one address.
 */
export async function GET(req: NextRequest) {
  if (limited(`preview-d:${clientIp(req)}`, 60, 60_000)) return NextResponse.json({ error: "Too many requests. Try again in a minute." }, { status: 429 });
  try {
    const a = await describedPreview(req.nextUrl.searchParams.get("fn"));
    return NextResponse.json(a, { headers: { "cache-control": "public, max-age=120" } });
  } catch (e) {
    if (e instanceof PreviewError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error("preview failed", e);
    return NextResponse.json({ error: "Merlin couldn't load the numbers just now." }, { status: 503 });
  }
}
