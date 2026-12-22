/**
 * The Reputation Index from Revenue Nomad (lib/keepsakes), admins only: the manual override of the
 * sync (lib/keepsakes/reputation.ts). A score set here is pinned: the sync leaves it alone until it
 * is cleared. The tier and its line come from the score (lib/keepsakes/catalog.ts REP_TIERS).
 *
 * POST { op: "set", email | memberId, score }   store a score (a whole number, 0 to 100) with today's date
 * POST { op: "clear", email | memberId }        take it off: no seal, and the sync reads the linked profile again
 * POST { op: "recompute" }                      work every shelf out now (the tick's work, at once)
 *
 * Only with RN_KEEPSAKES on. Answers with the member's record only, never a list of members.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { limited } from "@/lib/rateLimit";
import { isAdmin, memberByEmail, memberById, memberForToken } from "@/lib/table";
import { publicOrigin } from "@/lib/mcp/http";
import { keepsakesOn } from "@/lib/keepsakes/compute";
import { bodyOf } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
const AS_MEMBER_COOKIE = "rn_as_member";
const NO_STORE = { "cache-control": "no-store" };
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });

async function admin(req: NextRequest) {
  const me = await memberForToken(req.cookies.get(COOKIE)?.value ?? null);
  if (!me) return { error: fail("You're signed out. Sign in again.", 401) };
  if (!isAdmin(me)) return { error: fail("Only admins can set a Reputation Index.", 403) };
  if (req.cookies.get(AS_MEMBER_COOKIE)?.value === "1") return { error: fail("You're seeing Merlin as a member. Switch back to the admin view first.", 403) };
  return { me };
}

export const POST = guarded(async (req: NextRequest) => {
  const origin = req.headers.get("origin");
  if (origin && origin !== publicOrigin(req) && origin !== req.nextUrl.origin) return fail("That request didn't come from a Merlin page. Reload the page and try again.", 403);
  const a = await admin(req);
  if (a.error) return a.error;
  if (!keepsakesOn()) return fail("Keepsakes are off. Set RN_KEEPSAKES=1 on the server to turn them on.", 409);
  if (limited(`reputation:${a.me.id}`, 30, 60_000)) return fail("That's a lot in a minute. Give it a moment.", 429);
  const body = (await bodyOf(req).catch(() => null)) as { op?: unknown; email?: unknown; memberId?: unknown; score?: unknown } | null;
  if (!body || typeof body !== "object") return fail("Send { op, email or memberId, score }.");
  const { keepsakeTick, setReputation } = await import("@/lib/keepsakes");
  if (body.op === "recompute") return NextResponse.json(await keepsakeTick(Date.now(), true), { headers: NO_STORE });
  if (body.op !== "set" && body.op !== "clear") return fail('op is "set", "clear" or "recompute".');
  const member = typeof body.memberId === "string" && body.memberId ? await memberById(body.memberId) : typeof body.email === "string" && body.email ? await memberByEmail(body.email) : null;
  if (!member) return fail("No member with that email or id.", 404);
  let score: number | null = null;
  if (body.op === "set") {
    score = typeof body.score === "number" ? body.score : typeof body.score === "string" && /^\d{1,3}$/.test(body.score.trim()) ? Number(body.score) : NaN;
    if (!(Number.isInteger(score) && score >= 0 && score <= 100)) return fail("A score is a whole number from 0 to 100.");
  }
  try {
    const rec = await setReputation(member.id, score, "admin");
    await keepsakeTick(Date.now(), true);
    return NextResponse.json({ memberId: member.id, reputation: rec }, { headers: NO_STORE });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "That didn't go through.");
  }
});
