import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { NOT_ADMIN_PORTAL } from "@/lib/adminPortal";
import { admin3On, peopleFor, personFor } from "@/lib/admin3";
import { bodyOf } from "@/lib/ownKeys";
import { limited } from "@/lib/rateLimit";
import { problemFor, productFor, setFixed, stepsSince, timeFor, visitsFor } from "@/lib/steps/read";
import { ActionError, health, isAdmin, memberForToken } from "@/lib/table";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" };
const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: NO_STORE });

/** The admin asking, or the answer that says no. */
async function gate(req: NextRequest): Promise<{ token: string } | { no: NextResponse }> {
  if (!admin3On()) return { no: err("Nothing here.", 404) };
  const token = req.cookies.get("rn_table")?.value ?? null;
  const me = token ? await memberForToken(token) : null;
  if (!token || !me || !isAdmin(me)) return { no: err(NOT_ADMIN_PORTAL, 403) };
  if (req.cookies.get("rn_as_member")?.value === "1") return { no: err("You're seeing Merlin as a member. Switch back to the admin view to see the admin portal.", 403) };
  return { token };
}
const said = (e: unknown) => {
  if (e instanceof ActionError) return err(e.message, e.message === NOT_ADMIN_PORTAL ? 403 : 400);
  throw e;
};
/** The steps' own database didn't answer: this part says so, and the rest of the admin stands. */
const steps = async <T,>(ask: Promise<T>): Promise<T> =>
  ask.catch((e: unknown) => {
    if (e instanceof ActionError) throw e;
    console.error(`admin steps: ${(e as { code?: string })?.code ?? "error"}`);
    throw new ActionError("The steps didn't load. Try again in a minute.");
  });

/**
 * The new admin's people and counts (lib/admin3.ts, RN_ADMIN3), admins only. Nothing logged, 404 with the flag off.
 *
 * GET               everyone and every count, whether the site, saved data and the disk answer, and since when steps are on file.
 * GET ?id=<id>      one person's page.
 * GET ?visits=<id>  their visits and time in Merlin (lib/steps/read.ts). Empty while their steps may not be seen.
 * GET ?product=1    the Product page.
 * GET ?problem=<k>  one problem on it.
 * POST { problem, fixed: true | false }  mark it fixed, or not.
 */
export const GET = guarded(async (req: NextRequest) => {
  const g = await gate(req);
  if ("no" in g) return g.no;
  const q = req.nextUrl.searchParams;
  try {
    const id = q.get("id");
    if (id) return NextResponse.json({ person: await personFor(g.token, id) }, { headers: NO_STORE });
    const visits = q.get("visits");
    if (visits) {
      const [list, time] = await steps(Promise.all([visitsFor(visits), timeFor(visits)]));
      return NextResponse.json({ visits: list, time }, { headers: NO_STORE });
    }
    if (q.get("product")) return NextResponse.json({ product: await steps(productFor()) }, { headers: NO_STORE });
    const problem = q.get("problem");
    if (problem) return NextResponse.json({ problem: await steps(problemFor(problem)) }, { headers: NO_STORE });
    const [all, h, since] = await Promise.all([peopleFor(g.token), health().catch(() => ({ ok: false })), stepsSince()]);
    return NextResponse.json({ all, up: !!h.ok, steps: since }, { headers: NO_STORE });
  } catch (e) {
    return said(e);
  }
});
export const POST = guarded(async (req: NextRequest) => {
  const g = await gate(req);
  if ("no" in g) return g.no;
  if (limited(`stepfix:${g.token}`, 60, 60 * 60_000)) return err("That's 60 in an hour, which is the limit. Try again later.", 429);
  const body = (await bodyOf(req).catch(() => null)) as { problem?: unknown; fixed?: unknown } | null;
  if (!body || typeof body !== "object" || typeof body.fixed !== "boolean") return err("That didn't go through. Refresh the page and try again.");
  try {
    await setFixed(body.problem, body.fixed);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (e) {
    return said(e);
  }
});
