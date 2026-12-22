import { NextResponse } from "next/server";
import { health } from "@/lib/table";
import { warmedUp } from "@/lib/warm";
import { loopProbe } from "@/lib/slow";

export const dynamic = "force-dynamic";

/**
 * GET /api/health: 200 with { ok: true } only when the real member seed loaded, the state loaded
 * and the data folder takes writes. Anything else is 503, with which part failed (no member data).
 * The host's health check points here (railway.json), so a deploy with a missing seed key, a
 * damaged state file or a volume that is not mounted never goes live. No rate limit, and it
 * never writes the state. The first good answer starts building what every member's table shares (lib/warm.ts), and until
 * that is done, for a bounded time, the answer is 503 with `warming`: a deploy goes live with its tables built.
 */
export async function GET(req: Request) {
  // The perf suite's probe of the thread's pauses (lib/slow.ts loopProbe), on a test server only.
  if (process.env.RN_LOOP_PROBE === "1" && new URL(req.url).searchParams.get("loop") !== null) return NextResponse.json({ loop: loopProbe() }, { headers: { "cache-control": "no-store" } });
  const h = await health().catch(() => ({ ok: false as const, seed: "missing" as const, state: "down" as const, disk: "failed" as const }));
  // Up: what every member's table shares is built now, once, and the server says ready when it is (lib/warm.ts).
  if (h.ok && !warmedUp()) return NextResponse.json({ ...h, ok: false, warming: true }, { status: 503, headers: { "cache-control": "no-store", "retry-after": "1" } });
  return NextResponse.json(h, { status: h.ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
