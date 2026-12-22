/**
 * The read models (lib/views/README.md), admins only. Counts, ages and times by kind: never a member, a company or a document.
 *
 * GET   what this web process served since it started (hits, stale, misses by reason, shadow matches), and what the store
 *       and its queue hold now
 *
 * With RN_VIEWS unset it answers { on: false } and touches nothing.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { limited } from "@/lib/rateLimit";
import { isAdmin, loadSeed, memberForToken } from "@/lib/table";
import { viewsMode } from "@/lib/views/env";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
const AS_MEMBER_COOKIE = "rn_as_member";
const NO_STORE = { "cache-control": "no-store" };
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });

export const GET = guarded(async (req: NextRequest) => {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = token ? await memberForToken(token) : null;
  if (!token || !me) return fail("You're signed out. Sign in again.", 401);
  if (!isAdmin(me)) return fail("Only admins can see the read models.", 403);
  if (req.cookies.get(AS_MEMBER_COOKIE)?.value === "1" || req.nextUrl.searchParams.get("as") === "member")
    return fail("You're seeing Merlin as a member. Switch back to the admin view first.", 403);
  if (limited(`views:${token}`, 240, 60 * 60_000)) return fail("That's 240 in an hour, which is the limit. Try again later.", 429);
  const mode = viewsMode();
  if (mode === "off") return NextResponse.json({ on: false }, { headers: NO_STORE });
  const [{ metricsNow }, { storeStats }, { schemaOf }] = await Promise.all([import("@/lib/views/metrics"), import("@/lib/views/store"), import("@/lib/views/kinds")]);
  const store = await Promise.race([
    loadSeed().then((seed) => storeStats(schemaOf(seed))).catch(() => null),
    new Promise<null>((r) => setTimeout(() => r(null), 3_000)),
  ]);
  return NextResponse.json({ on: true, mode, served: metricsNow(), store: store ?? "Postgres did not answer" }, { headers: NO_STORE });
});
