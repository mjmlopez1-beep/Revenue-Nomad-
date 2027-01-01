import { NextRequest, NextResponse } from "next/server";
import { clientIp, limited } from "@/lib/rateLimit";
import { noteSentVisit } from "@/lib/table";
import { bodyOf } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";

/**
 * A visit to Merlin through "Sent with Merlin" (lib/sentWith.ts): POST { src } from the home page, once per browser
 * (Root keeps the mark). Counted for Admin Health, a count by where the line was and nothing else: no member, no
 * client, no address. A few a minute from one network at most.
 */
export async function POST(req: NextRequest) {
  if (limited(`sent:${clientIp(req)}`, 5, 60_000)) return NextResponse.json({ ok: false }, { status: 429, headers: { "cache-control": "no-store" } });
  let src: unknown = null;
  try {
    src = ((await bodyOf(req)) as { src?: unknown } | null)?.src ?? null;
  } catch {}
  const ok = await noteSentVisit(src).catch(() => false);
  return NextResponse.json({ ok }, { status: ok ? 200 : 400, headers: { "cache-control": "no-store" } });
}
