/**
 * The Revenue Nomad link (lib/rnlink), for the signed-in member only (the app's cookie). Never an email in the request:
 * the server looks up the member's own verified addresses, and the key never leaves the server.
 *
 * GET                          RnLinkWire: { on: false } while the link is off (nothing fetched), else their own status,
 *                              review and badge. A lookup older than 7 days is asked for here.
 * POST { op: "check" }         Check again (at most once a day).
 * POST { op: "later" }         Not now on the set-up card.
 * POST { op: "add", seats, facts }   Add to Merlin: only the rows the member left on.
 * One system with Revenue Nomad (RN_RN_ONE; refused while it is off):
 * POST { op: "use" }           Set-up's Use my profile: everything the review would tick, in one tap.
 * POST { op: "results" }       After set-up is saved: their results as their own drafts in Evidence Bank.
 * POST { op: "badge", on }     Settings: their badge on their card.
 * A `who` sent with any of them must be the member signed in, so a page left open as someone else changes nothing.
 *
 * Errors from Revenue Nomad are never shown: the member sees nothing, or the card as it was.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { publicOrigin } from "@/lib/mcp/http";
import { limited } from "@/lib/rateLimit";
import { loadState, memberForToken } from "@/lib/table";
import { rnCardBadge, rnDismiss, rnImport, rnLinkFor, rnLinkOn, rnOneOn, rnResults, rnUse } from "@/lib/rnlink";
import { doneLine } from "@/lib/rnlink/model";
import { bodyOf } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";
const COOKIE = "rn_table";
const noStore = { "cache-control": "no-store" };
const SIGNED_OUT = "You're signed out. Sign in again.";
const fail = (error: string, status = 400) =>
  NextResponse.json({ error }, { status, headers: noStore });

export const GET = guarded(async (req: NextRequest) => {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  if (!token || !(await memberForToken(token))) return fail(SIGNED_OUT, 401);
  if (!rnLinkOn())
    return NextResponse.json({ rnlink: { on: false } }, { headers: noStore });
  if (limited(`rnlink:get:${token.slice(-16)}`, 60, 60 * 60_000))
    return fail("That's a lot at once. Give it a few minutes.", 429);
  const w = await rnLinkFor(token);
  if (!w) return fail(SIGNED_OUT, 401);
  return NextResponse.json({ rnlink: w }, { headers: noStore });
});

export const POST = guarded(async (req: NextRequest) => {
  const origin = req.headers.get("origin");
  if (origin && origin !== publicOrigin(req) && origin !== req.nextUrl.origin)
    return fail(
      "That request didn't come from a Merlin page. Reload the page and try again.",
      403,
    );
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = token ? await memberForToken(token) : null;
  if (!token || !me) return fail(SIGNED_OUT, 401);
  if (!rnLinkOn())
    return NextResponse.json({ rnlink: { on: false } }, { headers: noStore });
  const body = (await bodyOf(req).catch(() => null)) as {
    op?: unknown;
    seats?: unknown;
    facts?: unknown;
    on?: unknown;
    who?: unknown;
  } | null;
  const op = body?.op;
  const one = op === "use" || op === "results" || op === "badge";
  if (op !== "check" && op !== "later" && op !== "add" && !(one && rnOneOn(await loadState())))
    return fail("That didn't go through. Refresh the page and try again.");
  if (limited(`rnlink:post:${token.slice(-16)}`, 30, 60 * 60_000))
    return fail("That's a lot at once. Give it a few minutes.", 429);
  if (typeof body?.who === "string" && body.who !== me.id)
    return fail("Someone else is signed in here now. Reload the page.", 409);
  if (op === "use") {
    const used = await rnUse(token, origin ?? req.nextUrl.origin);
    if (!used) return fail(SIGNED_OUT, 401);
    if (!used.ok) return fail("That didn't go through. Try again.");
    return NextResponse.json({ used }, { headers: noStore });
  }
  if (op === "results")
    return NextResponse.json(
      { results: await rnResults(token, origin ?? req.nextUrl.origin) },
      { headers: noStore },
    );
  if (op === "badge" && !(await rnCardBadge(token, body?.on === true)))
    return fail("That didn't go through. Try again.");
  if (op === "later") await rnDismiss(token);
  let message: string | undefined;
  if (op === "add") {
    const r = await rnImport(
      token,
      {
        seats: Array.isArray(body?.seats)
          ? body.seats.slice(0, 60).map(String)
          : [],
        facts: Array.isArray(body?.facts)
          ? (body.facts.slice(0, 10).map(String) as never)
          : [],
      },
      origin ?? req.nextUrl.origin,
    );
    if (!r) return fail(SIGNED_OUT, 401);
    message = r.ok
      ? doneLine(r.added, r.facts)
      : "That didn't go through. Try again.";
    if (r.notes.length)
      message += ` Not added: ${r.notes.slice(0, 3).join(" ")}`;
  }
  const w = await rnLinkFor(token, { again: op === "check" });
  if (!w) return fail(SIGNED_OUT, 401);
  return NextResponse.json(
    { rnlink: w, ...(message ? { message } : {}) },
    { headers: noStore },
  );
});
