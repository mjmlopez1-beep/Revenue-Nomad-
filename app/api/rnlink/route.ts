/**
 * The Revenue Nomad link (lib/rnlink), for the signed-in member only (the app's cookie). Never an email in the request:
 * the server looks up the member's own verified addresses, and the key never leaves the server.
 *
 * GET                          RnLinkWire: { on: false } while the link is off (nothing fetched), else their own status,
 *                              review and badge. A lookup older than 7 days is asked for here.
 * POST { op: "check" }         Check again (at most once a day).
 * POST { op: "find" }          Find my profile on the new Who's looking (RN_LOOK2): a "none" is asked again after a minute.
 * POST { op: "later" }         Not now on the set-up card.
 * POST { op: "page", link, yes? } Set-up: the profile page behind the link they pasted, opened once (lib/rnlink/pasted.ts). Its own switch,
 *                              and only the link is saved, once the page is theirs. `yes`: they said a name that only fits is them.
 * POST { op: "add", seats, facts }   Add to Merlin: only the rows the member left on.
 *
 * Errors from Revenue Nomad are never shown: the member sees nothing, or the card as it was.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { publicOrigin } from "@/lib/mcp/http";
import { limited } from "@/lib/rateLimit";
import { memberForToken } from "@/lib/table";
import { rnDismiss, rnImport, rnLinkFor, rnLinkOn } from "@/lib/rnlink";
import { readPasted } from "@/lib/rnlink/pasted";
import { rnPasteOn } from "@/lib/rnlink/pasteGate";
import { RN_WORDS, doneLine } from "@/lib/rnlink/model";
import { bodyOf } from "@/lib/ownKeys";
import { look2On } from "@/lib/visitors/env";
import { connectProfile } from "@/lib/rnlink/connect";
import { connectOn } from "@/lib/rnlink/known";
import { askOther, proveOther } from "@/lib/rnlink/otherEmail";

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
  if (!token || !(await memberForToken(token))) return fail(SIGNED_OUT, 401);
  const body = (await bodyOf(req).catch(() => null)) as {
    link?: unknown;
    op?: unknown;
    seats?: unknown;
    facts?: unknown;
    email?: unknown;
    code?: unknown;
    seen?: unknown;
    yes?: unknown;
  } | null;
  const op = body?.op;
  if (op === "page" && rnPasteOn()) {
    if (limited(`rnlink:page:${token.slice(-16)}`, 30, 60 * 60_000))
      return fail("That's a lot at once. Give it a few minutes.", 429);
    const page = await readPasted(token, body?.link, body?.yes === true);
    return page ? NextResponse.json({ page }, { headers: noStore }) : fail(SIGNED_OUT, 401);
  }
  if ((op === "connect" || op === "other" || op === "code") && connectOn()) {
    if (limited(`rnlink:connect:${token.slice(-16)}`, 30, 60 * 60_000))
      return fail("That's a lot at once. Give it a few minutes.", 429);
    if (op === "connect") {
      const connect = await connectProfile(token, origin ?? req.nextUrl.origin);
      return connect ? NextResponse.json({ connect }, { headers: noStore }) : fail(SIGNED_OUT, 401);
    }
    if (op === "other") {
      const r = await askOther(token, body?.email);
      return r ? NextResponse.json({ asked: r.ok ? "sent" : r.why }, { headers: noStore }) : fail(SIGNED_OUT, 401);
    }
    const r = await proveOther(token, body?.code);
    return r ? NextResponse.json({ proved: r.ok }, { headers: noStore }) : fail(SIGNED_OUT, 401);
  }
  if (!rnLinkOn())
    return NextResponse.json({ rnlink: { on: false } }, { headers: noStore });
  const find = op === "find" && look2On();
  if (!find && op !== "check" && op !== "later" && op !== "add")
    return fail("That didn't go through. Refresh the page and try again.");
  if (limited(`rnlink:post:${token.slice(-16)}`, 30, 60 * 60_000))
    return fail("That's a lot at once. Give it a few minutes.", 429);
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
        ...(Array.isArray(body?.seen)
          ? { seen: body.seen.slice(0, 200).map(String) }
          : {}),
      },
      origin ?? req.nextUrl.origin,
    );
    if (!r) return fail(SIGNED_OUT, 401);
    message = r.ok
      ? doneLine(r.added, r.facts)
      : r.changed
        ? RN_WORDS.changed
        : "That didn't go through. Try again.";
    if (r.notes.length)
      message += ` Not added: ${r.notes.slice(0, 3).join(" ")}`;
  }
  const w = await rnLinkFor(token, { again: op === "check", find });
  if (!w) return fail(SIGNED_OUT, 401);
  return NextResponse.json(
    { rnlink: w, ...(message ? { message } : {}) },
    { headers: noStore },
  );
});
