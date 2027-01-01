/**
 * Pods (lib/pods), for the signed-in member only (the app's cookie). RN_PODS only: with it off, every
 * request answers { on: false } and nothing changes.
 *
 * GET                         { list }: your pods, invites waiting, the default name for a new one
 * GET ?pod=<id>               { pod }: one pod's page. &show=<n> lists more targets, &only=adds lists what the pod adds,
 *                             &co=<id> keeps that company in the list, &since=<stamp> answers { same: true } while nothing changed
 * GET ?reach=<id>&q=&role=    { reach }: Our reach, by company (any name or website) or by role or title
 * GET ?mate=<pubId>&pod=<id>  { mate }: that pod-mate's companies and seats that fit you
 * GET ?side=<id>              { board, total }: the board's latest companies, beside the pod's conversation in Messages (RN_MSG2)
 * GET ?share=1                { share }: What you share
 * GET ?find=<text>&pod=<id>   { members }: invite by name
 * GET ?join=<id>&link=<key>   { join }: the Join screen. A link past its 14 days, turned off, or opened by a member
 *                             the leader removed answers 403 "This invite has expired. Ask <leader> for a new one."
 * Any read or change of a pod the member isn't in (never was, left, or was removed) answers 403.
 * POST { op, ... }            a change, each by the member's own tap (lib/pods/index.ts PodOp)
 * POST { op: "seen", pod }     the member looked at Companies: what the pod opened for them is no longer new
 *
 * Never an email or a phone, from any of these.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { ActionError } from "@/lib/table";
import { publicOrigin } from "@/lib/mcp/http";
import { limited } from "@/lib/rateLimit";
import { podsOn } from "@/lib/pods/core";
import { PodDenied, joinPreview, mateView, memberSearch, podAct, podPoll, podSeen, podSide, podsList, reachView, shareView, type PodOp } from "@/lib/pods";
import { parseOwn } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";
const COOKIE = "rn_table";
const noStore = { "cache-control": "no-store" };
const SIGNED_OUT = "You're signed out. Sign in again.";
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: noStore });
const ok = (v: unknown) => NextResponse.json(v, { headers: noStore });
const OPS = new Set(["start", "invite", "uninvite", "join", "decline", "leave", "remove", "rename", "share", "keepCount", "names", "source", "hide", "ask", "answer", "need", "card", "move", "archive", "help", "filter", "hideCard", "plan", "step", "stepStatus", "pitch", "rate", "shareDeal", "talk", "unsend", "read", "newLink", "linkOff", "seen"]);

const caught = (e: unknown) => {
  // Not in that pod (never, left or removed), or a link that doesn't let them in: 403, the same words whether the pod exists or not.
  if (e instanceof PodDenied) return fail(e.message, 403);
  if (e instanceof ActionError) return fail(e.message, /signed out/i.test(e.message) ? 401 : 400);
  throw e;
};

export const GET = guarded(async (req: NextRequest) => {
  if (!podsOn()) return ok({ on: false });
  const token = req.cookies.get(COOKIE)?.value ?? null;
  if (!token) return fail(SIGNED_OUT, 401);
  if (limited(`pods-read:${token.slice(-16)}`, 600, 60 * 60_000)) return fail("That's a lot at once. Give it a few minutes.", 429);
  const sp = req.nextUrl.searchParams;
  try {
    if (sp.get("pod") && sp.get("mate")) return ok({ mate: await mateView(token, sp.get("pod"), sp.get("mate")) });
    if (sp.get("pod") && sp.get("find") !== null) return ok(await memberSearch(token, sp.get("pod"), sp.get("find")));
    if (sp.get("side")) return ok(await podSide(token, sp.get("side")));
    if (sp.get("reach")) return ok({ reach: await reachView(token, sp.get("reach"), sp.get("q"), sp.get("role")) });
    if (sp.get("pod")) return ok(await podPoll(token, sp.get("pod"), sp.get("since"), { show: sp.get("show"), co: sp.get("co"), only: sp.get("only") }));
    if (sp.get("share") !== null) return ok({ share: await shareView(token) });
    if (sp.get("join")) return ok({ join: await joinPreview(token, sp.get("join"), sp.get("link")) });
    return ok({ list: await podsList(token) });
  } catch (e) {
    return caught(e);
  }
});

export const POST = guarded(async (req: NextRequest) => {
  if (!podsOn()) return ok({ on: false });
  const origin = req.headers.get("origin");
  if (origin && origin !== publicOrigin(req) && origin !== req.nextUrl.origin) return fail("That request didn't come from a Merlin page. Reload the page and try again.", 403);
  const token = req.cookies.get(COOKIE)?.value ?? null;
  if (!token) return fail(SIGNED_OUT, 401);
  const raw = await req.text();
  if (raw.length > 20_000) return fail("That's too long. Keep it shorter.", 413);
  let body: { op?: unknown } | null = null;
  try {
    body = parseOwn(raw) as { op?: unknown };
  } catch {
    body = null;
  }
  if (!body || typeof body.op !== "string" || !OPS.has(body.op)) return fail("That didn't go through. Refresh the page and try again.");
  if (limited(`pods-act:${token.slice(-16)}`, 300, 60 * 60_000)) return fail("That's a lot at once. Give it a few minutes.", 429);
  try {
    // Companies was looked at: every company the pod opened for the member counts as seen (its "new" count goes to 0).
    if (body.op === "seen") return ok(await podSeen(token, (body as { pod?: unknown }).pod));
    return ok(await podAct(token, body as PodOp));
  } catch (e) {
    return caught(e);
  }
});
