import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { EvidenceProblem } from "@/lib/evidence/types";
import { publicOrigin } from "@/lib/mcp/http";
import { bodyOf } from "@/lib/ownKeys";
import { clientAddress, limited } from "@/lib/rateLimit";
import { siteConnectOn } from "@/lib/site/flag";
import { memberForToken } from "@/lib/table";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" };
const err = (error: string, status = 400, why?: string) => NextResponse.json({ error, ...(why ? { why } : {}) }, { status, headers: NO_STORE });
const SLOW = "That's a lot in one minute. Try again in a minute.";
const READS = "Merlin read your website a lot this hour. Try again in an hour.";
const body = async (req: NextRequest) => ((await bodyOf(req).catch(() => null)) as Record<string, unknown> | null) ?? {};
const AGAIN = "That didn't go through. Refresh the page and try again.";
type Ctx = { params: Promise<{ op: string }> };

async function answer(work: () => Promise<unknown>) {
  try {
    return NextResponse.json(await work(), { headers: NO_STORE });
  } catch (e) {
    if (e instanceof EvidenceProblem) return err(e.message, e.status, (e as { why?: string }).why);
    throw e;
  }
}
/**
 * A member's own website (lib/site/store.ts, RN_SITE_CONNECT). Signed in only, but for `seen`; off, 404.
 *
 * GET  view                SiteView: the builders Merlin can connect, and where theirs stands
 * GET  start?builder=&site=  to the builder's own page for their yes, with a sealed one-time cookie
 * POST pick { id }         which website, when several came back
 * POST put                 the menu link goes to the builder. Not public yet
 * POST publish             the member's own press: the website is published
 * POST draft               whether the change the builder was asked for is written, and its lines
 * POST accept { yes }      their yes or no to those lines
 * POST out                 the builder is asked to take the lines out again
 * POST later               they publish it themselves
 * POST look                { open }: their website's address with a code used once
 * POST spot { site }        what a homepage was made with, and its menu's words. Nothing is kept
 * POST built { b, site }    what they say it is built on, for one Merlin can't connect
 * POST alert { on }         one alert when Merlin can connect it
 * POST check                a look at the public page for the link and the line
 * POST said                 the menu can't be read from here, and they say the link is there
 * POST off                 everything Merlin added is taken out, the website published without it, the access ended
 * POST seen { c, r, v }    their public website says what the script did. Anyone: the code says whose it is. Always 204
 */
export const GET = guarded(async (req: NextRequest, ctx: Ctx) => {
  if (!siteConnectOn()) return err("Not found.", 404);
  const { op } = await ctx.params;
  const token = req.cookies.get("rn_table")?.value ?? null;
  const me = await memberForToken(token);
  const S = await import("@/lib/site/store");
  const origin = publicOrigin(req);
  if (op === "view") {
    if (!me) return err("You're signed out. Sign in again.", 401);
    if (limited(`site-get:${me.id}`, 120, 60_000)) return err(SLOW, 429);
    return answer(() => S.siteView(token, origin));
  }
  if (op !== "start") return err("Not found.", 404);
  const go = (url: string) => NextResponse.redirect(url, { status: 303, headers: { ...NO_STORE, "referrer-policy": "no-referrer" } });
  if (!me) return go(`${origin}/`);
  if (limited(`site-start:${me.id}`, 10, 10 * 60_000)) return go(`${origin}/?p=evidence&site=failed`);
  try {
    const r = await S.startSite(token, req.nextUrl.searchParams.get("builder"), req.nextUrl.searchParams.get("site"), origin);
    const res = go(r.url);
    res.cookies.set(S.COOKIE, r.cookie, { httpOnly: true, sameSite: "lax", secure: origin.startsWith("https://"), path: S.COOKIE_PATH, maxAge: S.STATE_MS / 1000 });
    return res;
  } catch (e) {
    if (e instanceof EvidenceProblem) return go(`${origin}/?p=evidence&site=${(e as { why?: string }).why === "refused" ? "cant" : "failed"}`);
    throw e;
  }
});

export const POST = guarded(async (req: NextRequest, ctx: Ctx) => {
  if (!siteConnectOn()) return err("Not found.", 404);
  const { op } = await ctx.params;
  const S = await import("@/lib/site/store");
  if (op === "seen") {
    const done = new NextResponse(null, { status: 204, headers: { ...NO_STORE, "access-control-allow-origin": "*" } });
    if (limited(`site-seen:${clientAddress(req)}`, 30, 60_000) || Number(req.headers.get("content-length") ?? 0) > 400) return done;
    await S.seenSite((await bodyOf(req).catch(() => null)) as Record<string, unknown> | null);
    return done;
  }
  const origin = publicOrigin(req);
  const from = req.headers.get("origin");
  if (from && from !== origin && from !== req.nextUrl.origin) return err("That request didn't come from a Merlin page. Reload the page and try again.", 403);
  const token = req.cookies.get("rn_table")?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err("You're signed out. Sign in again.", 401);
  // A page asks every few seconds whether a change is written: that never uses up the member's own presses.
  if (limited(op === "draft" ? `site-draft:${me.id}` : `site-post:${me.id}`, 30, 60_000)) return err(SLOW, 429);
  if (Number(req.headers.get("content-length") ?? 0) > 1000) return err(AGAIN, 413);
  switch (op) {
    case "pick": {
      const b = await body(req);
      return answer(() => S.pickSite(token, b.id, origin));
    }
    case "spot": {
      if (limited(`site-spot:${me.id}`, 20, 60 * 60_000)) return err(READS, 429);
      const b = await body(req);
      return answer(async () => (await import("@/lib/site/built")).spotSite(token, b.site));
    }
    case "built": {
      const b = await body(req);
      return answer(async () => (await import("@/lib/site/built")).saveBuilt(token, b, origin));
    }
    case "alert": {
      const b = await body(req);
      return answer(async () => (await import("@/lib/site/built")).alertBuilt(token, b.on, origin));
    }
    case "check":
      if (limited(`site-read:${me.id}`, 20, 60 * 60_000)) return err(READS, 429);
      return answer(async () => (await import("@/lib/site/built")).checkBuilt(token, origin));
    case "said":
      return answer(async () => (await import("@/lib/site/built")).saidBuilt(token, origin));
    case "put":
      return answer(() => S.putSite(token, origin));
    case "publish":
      return answer(() => S.publishSite(token, origin));
    case "draft":
      return answer(() => S.draftSite(token, origin));
    case "accept": {
      const b = await body(req);
      return answer(() => S.acceptSite(token, b.yes, origin));
    }
    case "out":
      return answer(() => S.outSite(token, origin));
    case "later":
      return answer(() => S.laterSite(token, origin));
    case "look":
      return answer(() => S.lookSite(token, origin));
    case "off":
      return answer(() => S.offSite(token, origin));
    default:
      return err(AGAIN, 404);
  }
});
