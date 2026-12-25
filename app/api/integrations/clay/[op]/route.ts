/**
 * Enrich with Clay (lib/clay), for the signed-in member only (the app's cookie). Off (404) unless
 * RN_CLAY=1 (everyone) or RN_CLAY=optin and the member is an admin (RN_ADMIN_EMAILS), except status,
 * which says { on: false }.
 *
 * GET  status                       { status: ClayStatus, mine: ClayMine }: connected or not, whether Connect Clay
 *                                   can be offered, the masked workspace, and the member's own results (only theirs)
 * GET  start?back=<path>            Connect Clay: to Clay's consent page (OAuth 2.1 with PKCE, lib/clay/oauth.ts), with
 *                                   a sealed one-time state cookie bound to the member's session
 * GET  callback                     Clay's answer: the code swapped for tokens, kept sealed, then back to <path> with
 *                                   ?clay=connected|denied|failed|unavailable. The redirect address registered with Clay:
 *                                   `${RN_PUBLIC_URL}/api/integrations/clay/callback`.
 * GET  result?key=<p:id|f:id>&field=email
 *                                   a lookup still running ("finding"), or how it ended
 * POST find { kind: "p"|"f"|"k", id, field: "email" } (email only: "phone" is refused, nothing sent)
 *                                   one person, looked up with the member's own Clay (waits ~20s, then "finding")
 * POST disconnect                   Merlin ends its access at Clay and deletes the tokens
 *
 * Every answer is JSON with no-store. Errors are { error, code } in the member's words. One person
 * per request; lookups are capped per member a minute and a day (lib/clay/types.ts).
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { connectStep, noteStepFor } from "@/lib/steps/store";
import { publicOrigin } from "@/lib/mcp/http";
import { limited } from "@/lib/rateLimit";
import { ClayProblem, backPath, backWith, clayStatus, disconnectClay, findForToken, finishSignIn, resultForToken, startSignIn } from "@/lib/clay";
import { OAUTH_COOKIE, OAUTH_COOKIE_PATH } from "@/lib/clay/oauth";
import { parseOwn } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const COOKIE = "rn_table";
const noStore = { "cache-control": "no-store" };
const SIGNED_OUT = "You're signed out. Sign in again.";
const SLOW = "That's a lot of tries in a few minutes. Give it a moment, then try again.";
const fail = (error: string, status = 400, code = "") => NextResponse.json({ error, ...(code ? { code } : {}) }, { status, headers: noStore });
type Ctx = { params: Promise<{ op: string }> };

async function answer(work: () => Promise<unknown>) {
  try {
    return NextResponse.json(await work(), { headers: noStore });
  } catch (e) {
    if (e instanceof ClayProblem) return fail(e.message, e.status, e.code);
    throw e;
  }
}

export const GET = guarded(async (req: NextRequest, ctx: Ctx) => {
  const { op } = await ctx.params;
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const q = req.nextUrl.searchParams;
  if (op === "status") {
    const st = await clayStatus(token);
    return st ? NextResponse.json(st, { headers: noStore }) : fail(SIGNED_OUT, 401, "signed_out");
  }
  if (op === "start" || op === "callback") {
    const origin = publicOrigin(req);
    const secure = origin.startsWith("https://");
    const go = (path: string, status = 303) => NextResponse.redirect(`${origin}${path}`, { status, headers: { ...noStore, "referrer-policy": "no-referrer" } });
    if (op === "start") {
      if (!token) return go("/");
      if (limited(`clay-start:${token.slice(-16)}`, 10, 10 * 60_000)) return go(backWith(backPath(q.get("back")), "failed"));
      const out = await startSignIn(token, q.get("back"));
      if (!out.ok) return out.why === "unavailable" ? go(backWith(out.back, "unavailable")) : go("/");
      noteStepFor(token, connectStep("clay", "started"));
      const res = NextResponse.redirect(out.url, { status: 302, headers: { ...noStore, "referrer-policy": "no-referrer" } });
      res.cookies.set(OAUTH_COOKIE, out.cookie, { httpOnly: true, sameSite: "lax", secure, path: OAUTH_COOKIE_PATH, maxAge: 600 });
      return res;
    }
    const { outcome, back } = await finishSignIn(token, { state: q.get("state"), code: q.get("code"), error: q.get("error") }, req.cookies.get(OAUTH_COOKIE)?.value ?? null);
    noteStepFor(token, connectStep("clay", outcome));
    const res = go(backWith(back, outcome));
    res.cookies.set(OAUTH_COOKIE, "", { httpOnly: true, sameSite: "lax", secure, path: OAUTH_COOKIE_PATH, maxAge: 0 });
    // The outcome alone (no secret), for the page: the app may rewrite its address before it reads ?clay= (clayClient.ts).
    res.cookies.set("rn_clay_back", outcome, { httpOnly: false, sameSite: "lax", secure, path: "/", maxAge: 120 });
    return res;
  }
  if (!token) return fail(SIGNED_OUT, 401, "signed_out");
  if (op === "result") {
    if (limited(`clay-result:${token.slice(-16)}`, 120, 60_000)) return fail(SLOW, 429, "slow");
    return answer(() => resultForToken(token, { key: q.get("key"), field: q.get("field") }));
  }
  return fail("Nothing here.", 404);
});

export const POST = guarded(async (req: NextRequest, ctx: Ctx) => {
  const { op } = await ctx.params;
  const origin = req.headers.get("origin");
  if (origin && origin !== publicOrigin(req) && origin !== req.nextUrl.origin) return fail("That request didn't come from a Merlin page. Reload the page and try again.", 403);
  const token = req.cookies.get(COOKIE)?.value ?? null;
  if (!token) return fail(SIGNED_OUT, 401, "signed_out");
  const raw = await req.text();
  if (raw.length > 1024) return fail("That's too much to send.", 413);
  let body: Record<string, unknown> = {};
  try {
    body = raw ? (parseOwn(raw) as Record<string, unknown>) : {};
  } catch {
    return fail("That didn't go through. Refresh the page and try again.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) body = {};
  // One person per request: a list is refused outright.
  if (op === "find") {
    if (Array.isArray(body.id) || Array.isArray(body.ids)) return fail("Clay looks up one person at a time.", 400, "one_person");
    // An admin seeing the table as a member ("See what members see"): Clay reads it the same way.
    const asMember = req.cookies.get("rn_as_member")?.value === "1";
    return answer(() => findForToken(token, { kind: body.kind, id: body.id, field: body.field }, { asMember }));
  }
  if (op === "disconnect") return answer(() => disconnectClay(token));
  return fail("Nothing here.", 404);
});
