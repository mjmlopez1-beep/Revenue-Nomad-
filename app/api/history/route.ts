/**
 * Warm paths from your history (lib/history/view.ts), for the signed-in member only (never a pod's, never anyone else's).
 *
 * GET              { on, cards, ways }: Crystal Ball's "From your history" cards and Your map's rows
 * GET ?co=<id>     { way, backers }: one company's ways in from the member's history, and its backers
 *
 * With RN_INVESTOR_HISTORY and RN_PEOPLE_MOVES both off: { on: { investors: false, moves: false } } and nothing else, so
 * no page draws anything new. A bearer token (the connector, an agent) is refused: this is the app's page only.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { loadSeed, loadState, memberByToken, tableInternals as T, type Seed, type State } from "@/lib/table";
import { companyHistoryOf, historyViewOf, warmHistory } from "@/lib/history/view";
import { investorHistoryEnabled } from "@/lib/investors/graph";
import { peopleMovesEnabled } from "@/lib/people/moves";
import { limited } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";
const COOKIE = "rn_table";
const noStore = { "cache-control": "no-store" };
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: noStore });

export const GET = guarded(async (req: NextRequest) => {
  const on = { investors: investorHistoryEnabled(), moves: peopleMovesEnabled() };
  if (!on.investors && !on.moves) return NextResponse.json({ on }, { headers: noStore });
  if (req.headers.get("authorization")) return fail("Your history is in the Merlin app only.", 403);
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, req.cookies.get(COOKIE)?.value ?? null, s);
  if (!me) return fail("You're signed out. Sign in again.", 401);
  if (limited(`history:${me.id}`, 120, 60_000)) return fail("That's a lot of reads in a minute. Give it a moment.", 429);
  const nowMs = Date.now();
  await warmHistory(seed, s, nowMs);
  const co = req.nextUrl.searchParams.get("co");
  if (co !== null) {
    const id = /^[a-z]_[\w-]{1,40}$/i.test(co) ? companyIdOfPub(seed, s, co) : null;
    const one = id ? companyHistoryOf(seed, s, me, id, nowMs) : null;
    return NextResponse.json({ on, way: one?.way ?? null, backers: one?.backers ?? null }, { headers: noStore });
  }
  return NextResponse.json(historyViewOf(seed, s, me, nowMs), { headers: noStore });
});

const byPub = new WeakMap<State, Map<string, string>>();
function companyIdOfPub(seed: Seed, s: State, pub: string): string | null {
  let m = byPub.get(s);
  if (!m) {
    m = new Map();
    for (const id of T.graph(seed, s).companies.keys()) m.set(T.pubId(id), id);
    byPub.set(s, m);
  }
  return m.get(pub) ?? null;
}
