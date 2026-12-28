/**
 * Who's looking (RN_VISITORS, lib/visitors), admins only: the two tests' scorecard, one row a day of counts for everyone together, and the
 * line revenuenomad.com adds. No member and no person, ever. The owner alone (lib/table.ts isOwner) also gets the companies Merlin
 * named, how each was found, and says Right or Wrong; and, with RN_VISITORS_SELF, the companies at Merlin's own public pages (selfScore). 404 while it is off.
 *
 * GET                                          the counts.
 * POST { website, mark: "right" | "wrong" | null }   the owner's word on a name. It settles it for everyone.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { baseOf } from "@/lib/notify";
import { bodyOf } from "@/lib/ownKeys";
import { limited } from "@/lib/rateLimit";
import { isAdmin, isOwner, loadState, memberForToken, type Member } from "@/lib/table";
import { hostOf } from "@/lib/visitors/core";
import { visitorsOn } from "@/lib/visitors/env";
import { plainLine, siteLine } from "@/lib/visitors/script";
import { creditLimits, markCompany, namedCompanies, profilesKey, selfScore, uncheckedNames, visitorScore } from "@/lib/visitors/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: NO_STORE });

/** The database with the visits is away. */
const AWAY = "The visits couldn't be read. Try again.";
async function admin(req: NextRequest): Promise<Member | Response> {
  if (!visitorsOn()) return new NextResponse(null, { status: 404 });
  const token = req.cookies.get("rn_table")?.value ?? null;
  const me = token ? await memberForToken(token) : null;
  if (!me) return fail("You're signed out. Sign in again.", 401);
  if (!isAdmin(me)) return fail("Only admins can see this.", 403);
  if (req.cookies.get("rn_as_member")?.value === "1") return fail("You're seeing Merlin as a member. Switch back to the admin view first.", 403);
  if (limited(`advisitors:${me.id}`, 240, 60 * 60_000)) return fail("That's 240 in an hour, which is the limit. Try again later.", 429);
  return me;
}
async function answer(req: NextRequest, me: Member) {
  const [score, key, s, names, unchecked, self] = await Promise.all([visitorScore(30), profilesKey(), loadState(), isOwner(me) ? namedCompanies() : null, isOwner(me) ? uncheckedNames() : 0, isOwner(me) ? selfScore(30) : null]);
  const origin = baseOf(s) || req.nextUrl.origin;
  const lines = key ? { line: siteLine(origin, key, true), plain: plainLine(origin, key, true) } : { line: null, plain: null };
  return NextResponse.json({ ...score, limits: creditLimits(), ...lines, ...(names ? { names, unchecked } : {}), ...(self ? { self } : {}) }, { headers: NO_STORE });
}

export const GET = guarded(async (req: NextRequest) => {
  const me = await admin(req);
  return me instanceof Response ? me : answer(req, me).catch(() => fail(AWAY, 503));
});

export const POST = guarded(async (req: NextRequest) => {
  const me = await admin(req);
  if (me instanceof Response) return me;
  if (!isOwner(me)) return fail("Only the owner can say if a name is right.", 403);
  if (Number(req.headers.get("content-length") ?? 0) > 1_000) return fail("That didn't go through. Try again.", 413);
  const b = (await bodyOf(req).catch(() => null)) as { website?: unknown; mark?: unknown } | null;
  const company = hostOf(typeof b?.website === "string" ? b.website.slice(0, 300) : null);
  const mark = b?.mark === "right" || b?.mark === "wrong" || b?.mark === null ? b.mark : undefined;
  if (!company || mark === undefined) return fail("That didn't go through. Try again.", 400);
  try {
    return (await markCompany(company, mark)) ? await answer(req, me) : fail("That didn't go through. Try again.", 400);
  } catch {
    return fail(AWAY, 503);
  }
});
