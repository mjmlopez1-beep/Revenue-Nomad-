import { NextRequest, NextResponse } from "next/server";
import { noteClaimOpen } from "@/lib/claimPilot";
import { clientIp, limited } from "@/lib/rateLimit";
import { bodyOf } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * The claim page, opened in a browser from a "Claim your seat" email (?cm=<the pilot's key>), says so: POST { t, cm }.
 * First-party only, from the page's own script (a mail scanner that only fetches the link never counts). The key must
 * name the link's own seat; only the first open is kept. Answers { ok } and nothing else.
 */
export async function POST(req: NextRequest) {
  if (limited(`claimseen:${clientIp(req)}`, 30, 60_000)) return NextResponse.json({ ok: false }, { status: 429 });
  const body = (await bodyOf(req).catch(() => null)) as { t?: unknown; cm?: unknown } | null;
  const ok = await noteClaimOpen(body?.t, body?.cm).catch(() => false);
  return NextResponse.json({ ok }, { headers: { "cache-control": "no-store" } });
}
