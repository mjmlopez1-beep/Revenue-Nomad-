import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { publicOrigin } from "@/lib/mcp/http";
import { limited } from "@/lib/rateLimit";
import { bodyOf } from "@/lib/ownKeys";
import { loadState, memberForToken, type Member } from "@/lib/table";
import { visitorsSeen } from "@/lib/visitors/env";
import { lookingCount, lookingHome, lookingView } from "@/lib/visitors/read";
import { clientAddress } from "@/lib/rateLimit";
import { addWebsite, noteOwn, removeWebsite, rightCompany, setPlace, syncProfiles, wrongCompany } from "@/lib/visitors/store";
import { ownFor } from "@/lib/visitors/siteFor";
import { liveView, saidBuilt, saidTold, siteAdded, startTest } from "@/lib/visitors/liveView";
import { SITES_MAX, hostOf } from "@/lib/visitors/core";
import { companySiteWords, notTheirsWords } from "@/lib/visitors/words";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" };
const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: NO_STORE });
const AGAIN = "That didn't go through. Try again.";

async function member(req: NextRequest): Promise<Member | Response> {
  if (!visitorsSeen(await loadState())) return new Response(null, { status: 404, headers: NO_STORE });
  return (await memberForToken(req.cookies.get("rn_table")?.value ?? null)) ?? err("You're signed out. Sign in again.", 401);
}
const answer = async (req: NextRequest, me: Member) => NextResponse.json(await lookingView(me, publicOrigin(req)), { headers: NO_STORE });

/**
 * Crystal Ball's "Who's looking" (lib/visitors/read.ts lookingView): the signed-in member's own, and only theirs. 404 with RN_VISITORS off, and until
 * Revenue Nomad's site was first heard from.
 *
 * GET                                  the companies, and the places Merlin looks.
 * GET ?count=1                         { n }: the number on the tab.
 * GET ?home=1                          Home's card (RN_LOOK2, else 404).
 * GET ?live=<id>                       one of their websites as it happens (RN_LOOK_SITE, else 404).
 * POST { op: "built", id, b }          what it is built with, as they say (null: they don't know). RN_LOOK_SITE.
 * POST { op: "told", id }              they have the statement's new sentence. RN_LOOK_SITE.
 * POST { op: "test", id, mark }        Test connection: { ok }, never the view. RN_LOOK_SITE.
 * POST { op: "place", id, on }         one of their places on or off.
 * POST { op: "wrong", website }        "Wrong company?": they don't see it until they show it again, and it is one vote.
 * POST { op: "right", ref }            Undo of that, and "Show again": `ref` is the hidden one's own.
 * POST { op: "site", website, id?, mine? }  their own website (RN_VISITORS_SITES). `id`: in place of this one, typed wrong and never heard from.
 *                                      400 says why it can't be theirs.
 *                                      409 with { firm }: a company on file has it, and `mine` says that firm is their own.
 * POST { op: "unsite", id }            one of their websites taken off, with its visits.
 * Each POST answers with the view as it is now.
 */
export const GET = guarded(async (req: NextRequest) => {
  const me = await member(req);
  if (me instanceof Response) return me;
  if (limited(`looking:${me.id}`, 120, 60_000)) return err("That's a lot in one minute. Give it a moment, then try again.", 429);
  // Where the member uses Merlin from: their own visits are nobody's news. Only once Privacy says so for them.
  if (await ownFor(me)) noteOwn(me.id, clientAddress(req));
  if (req.nextUrl.searchParams.get("count") === "1") return lookingCount(me).then((n) => NextResponse.json({ n }, { headers: NO_STORE }), () => err(AGAIN, 503));
  const live = req.nextUrl.searchParams.get("live");
  if (live !== null) return liveView(me, live).then((v) => (v ? NextResponse.json(v, { headers: NO_STORE }) : new Response(null, { status: 404, headers: NO_STORE })), () => err(AGAIN, 503));
  if (req.nextUrl.searchParams.get("home") === "1") return lookingHome(me, publicOrigin(req)).then((h) => (h ? NextResponse.json(h, { headers: NO_STORE }) : new Response(null, { status: 404, headers: NO_STORE })), () => err(AGAIN, 503));
  return answer(req, me).catch(() => err(AGAIN, 503));
});

export const POST = guarded(async (req: NextRequest) => {
  const me = await member(req);
  if (me instanceof Response) return me;
  if (limited(`looking-set:${me.id}`, 60, 60_000)) return err("That's a lot in one minute. Give it a moment, then try again.", 429);
  if (Number(req.headers.get("content-length") ?? 0) > 2_000) return err(AGAIN, 413);
  const b = (await bodyOf(req).catch(() => null)) as { op?: unknown; id?: unknown; on?: unknown; website?: unknown; ref?: unknown; mine?: unknown; mark?: unknown; b?: unknown } | null;
  const site = typeof b?.website === "string" ? b.website.trim().slice(0, 300) : "";
  try {
    if (b?.op === "place" && typeof b.id === "string" && typeof b.on === "boolean") {
      // A profile linked a moment ago is not on the list yet: the list is made, then it is set.
      if (!(await setPlace(me.id, b.id, b.on))) {
        if (b.id === "profile") await syncProfiles();
        if (b.id !== "profile" || !(await setPlace(me.id, b.id, b.on))) return err(AGAIN);
      }
    } else if (b?.op === "wrong" && site) {
      // Only one they see by name. Any other gets the same answer, so a guess never says which company a locked one is.
      const v = await lookingView(me, publicOrigin(req));
      if (!v || ![...v.mine, ...v.others].some((r) => r.website === hostOf(site)) || !(await wrongCompany(me.id, site))) return err(AGAIN);
    } else if (b?.op === "right" && typeof b.ref === "string") {
      if (!(await rightCompany(me.id, b.ref))) return err(AGAIN);
    } else if (b?.op === "unsite" && typeof b.id === "string") {
      if (!(await removeWebsite(me.id, b.id))) return err(AGAIN);
    } else if (b?.op === "test" && typeof b.id === "string") {
      if (limited(`looking-test:${me.id}`, 12, 60_000)) return err("That's a lot of tests in one minute. Give it a moment.", 429);
      return (await startTest(me, b.id, b.mark)) ? NextResponse.json({ ok: true }, { headers: NO_STORE }) : err(AGAIN);
    } else if (b?.op === "built" && typeof b.id === "string") {
      if (!(await saidBuilt(me, b.id, b.b ?? null))) return err(AGAIN);
    } else if (b?.op === "told" && typeof b.id === "string") {
      if (!(await saidTold(me, b.id))) return err(AGAIN);
    } else if (b?.op === "site") {
      const r = await addWebsite(me.id, site, Date.now(), typeof b.id === "string" ? b.id : null, b.mine === true);
      // Asked, never refused, while it may be their own firm: `firm` is its name.
      if (!r.ok && r.why === "company" && !r.tie) return NextResponse.json({ error: companySiteWords(r.company, null), firm: r.company }, { status: 409, headers: NO_STORE });
      if (r.ok) await siteAdded(me, r.key);
      if (!r.ok) return err(r.why === "company" ? companySiteWords(r.company, r.tie) : r.why === "heard" ? "Merlin already hears from that website." : r.why === "off" ? "Your own website comes later." : r.why === "full" ? `You can add up to ${SITES_MAX} websites.` : notTheirsWords(r));
    } else return err(AGAIN);
    return await answer(req, me);
  } catch {
    return err(AGAIN, 503);
  }
});
