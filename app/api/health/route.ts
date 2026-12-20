import { NextResponse } from "next/server";
import { health, warmTables } from "@/lib/table";
import { loopProbe } from "@/lib/slow";

export const dynamic = "force-dynamic";

/**
 * GET /api/health: 200 with { ok: true } only when the real member seed loaded, the state loaded
 * and the data folder takes writes. Anything else is 503, with which part failed (no member data).
 * The host's health check points here (railway.json), so a deploy with a missing seed key, a
 * damaged state file or a volume that is not mounted never goes live. No rate limit, and it
 * never writes the state. The first good answer starts building the members' tables' shared part (warmTables).
 */
export async function GET(req: Request) {
  // The perf suite's probe of the thread's pauses (lib/slow.ts loopProbe), on a test server only.
  if (process.env.RN_LOOP_PROBE === "1" && new URL(req.url).searchParams.get("loop") !== null) return NextResponse.json({ loop: loopProbe() }, { headers: { "cache-control": "no-store" } });
  const h = await health().catch(() => ({ ok: false as const, seed: "missing" as const, state: "down" as const, disk: "failed" as const }));
  // Up: the shared part of the members' tables is built now, in the background, once (lib/table.ts warmTables).
  if (h.ok && process.env.RN_HIRING_FEED === "1") {
    // Concurrent readiness probes wait on the same build. Retry on the next probe.
    try { await warmTables(); }
    catch {
      return NextResponse.json({...h,ok:false,hiring:"unavailable"},{status:503,headers:{"cache-control":"no-store"}});
    }
  } else if (h.ok) void warmTables();
  return NextResponse.json(h, { status: h.ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
