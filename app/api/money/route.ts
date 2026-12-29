import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { readText } from "@/lib/mcp/http";
import { moneyFor, moneyTap } from "@/lib/moneyStore";
import { NO } from "@/lib/moneyWords";
import { ownerPage } from "@/lib/ownerFirst";
import { parseOwn } from "@/lib/ownKeys";
import { moneyOn } from "@/lib/pipeline";
import { limited } from "@/lib/rateLimit";
import { AS_MEMBER_SAY, isAdmin, memberForToken } from "@/lib/table";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
const MAX_BODY = 256 * 1024;
const NO_STORE = { "cache-control": "no-store" };
const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: NO_STORE });
const SIGNED_OUT = "You're signed out. Sign in again.";
const TOO_MUCH = "That's too much to send at once.";
const A_LOT = "That's a lot in one minute. Give it a moment, then try again.";
/** Nobody has a Money page while the switch is off. */
const OFF = "This page isn't here.";

/**
 * Money (RN_MONEY=1, on top of RN_PIPE2; lib/moneyStore.ts): the member's own clients and what they pay, from their own session
 * only. 404 for everyone while the switch is off. Every shape is in lib/moneyTypes.ts.
 *
 * GET  ?today=YYYY-MM-DD       MoneyPage: the whole of Money in one answer. `today` is the day on the member's screen.
 * POST { op, key?, dry?, ... }  MoneyRequest: one tap. MoneyAnswer: what was done and the page as it is now, or one plain sentence.
 */
export const GET = guarded((req: NextRequest) => ownerPage(req, () => get(req)));
async function get(req: NextRequest): Promise<NextResponse> {
  if (!moneyOn()) return err(OFF, 404);
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err(SIGNED_OUT, 401);
  if (limited(`money-page:${me.id}`, 240, 60_000)) return err(A_LOT, 429);
  const page = await moneyFor(token, { today: req.nextUrl.searchParams.get("today") });
  return page ? NextResponse.json(page, { headers: NO_STORE }) : err(SIGNED_OUT, 401);
}

export const POST = guarded((req: NextRequest) => ownerPage(req, () => post(req)));
async function post(req: NextRequest): Promise<NextResponse> {
  if (!moneyOn()) return err(OFF, 404);
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err(SIGNED_OUT, 401);
  // "See what members see": an admin's own Money shows to them there, as their Pipeline does, and nothing changes from it.
  if (req.cookies.get("rn_as_member")?.value === "1" && isAdmin(me)) return err(AS_MEMBER_SAY, 403);
  if (limited(`money:${me.id}`, 240, 60_000)) return err(A_LOT, 429);
  // Counted as it comes in, whatever length it said it has.
  const text = await readText(req, MAX_BODY);
  if (text === null) return err(TOO_MUCH, 413);
  let body: unknown;
  try {
    body = parseOwn(text);
  } catch {
    return err(NO.op);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return err(NO.op);
  const done = await moneyTap(token, body);
  // Refused in words is an expected answer, so it is a 200 with ok: false, never an error in the browser's log.
  return done ? NextResponse.json(done, { headers: NO_STORE }) : err(SIGNED_OUT, 401);
}
