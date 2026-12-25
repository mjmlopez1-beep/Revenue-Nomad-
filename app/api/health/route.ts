import { NextResponse } from "next/server";
import { health } from "@/lib/table";
import { loadCode, startWarm } from "@/lib/warm";
import { loopProbe } from "@/lib/slow";

export const dynamic = "force-dynamic";

/**
 * GET /api/health: 200 with { ok: true } only when the real member seed loaded, the state loaded
 * and the data folder takes writes. Anything else is 503, with which part failed (no member data).
 * The host's health check points here (railway.json), so a deploy with a missing seed key, a
 * damaged state file or a volume that is not mounted never goes live. No rate limit, and it
 * never writes the state. It says ok as soon as they and the pages' code (lib/warm.ts loadCode) are loaded: what the pages share is worked out in the background
 * (lib/warm.ts, started with the server), and is never waited for here, since the server before this one has stopped.
 */
export async function GET(req: Request) {
  // The perf suite's probe of the thread's pauses (lib/slow.ts loopProbe), on a test server only.
  if (process.env.RN_LOOP_PROBE === "1" && new URL(req.url).searchParams.get("loop") !== null) return NextResponse.json({ loop: loopProbe() }, { headers: { "cache-control": "no-store" } });
  const h = await health().catch(() => ({ ok: false as const, seed: "missing" as const, state: "down" as const, disk: "failed" as const }));
  if (h.ok) {
    // Once a process: the pages' code is in before the host sends anyone here.
    await loadCode();
    startWarm();
  }
  return NextResponse.json(h, { status: h.ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
