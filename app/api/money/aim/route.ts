import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { readText } from "@/lib/mcp/http";
import { aimFor, aimSet } from "@/lib/moneyAimStore";
import { NO } from "@/lib/moneyWords";
import { ownerPage } from "@/lib/ownerFirst";
import { parseOwn } from "@/lib/ownKeys";
import { biOn, moneyOn } from "@/lib/pipeline";
import { limited } from "@/lib/rateLimit";
import { AS_MEMBER_SAY, isAdmin, memberForToken } from "@/lib/table";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
const MAX_BODY = 4 * 1024;
const NO_STORE = { "cache-control": "no-store" };
const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: NO_STORE });
const SIGNED_OUT = "You're signed out. Sign in again.";
const A_LOT = "That's a lot in one minute. Give it a moment, then try again.";
const off = () => !moneyOn() || !biOn();

/**
 * How long winning a client takes the member, the day to be reminded, and how far they got in setting Money up (RN_BI,
 * lib/moneyAimStore.ts). The member's own, from their own session only; 404 while a switch is off.
 */
export const GET = guarded((req: NextRequest) => ownerPage(req, () => get(req)));
async function get(req: NextRequest): Promise<NextResponse> {
  if (off()) return err("This page isn't here.", 404);
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err(SIGNED_OUT, 401);
  if (limited(`money-page:${me.id}`, 240, 60_000)) return err(A_LOT, 429);
  const had = await aimFor(token);
  return had ? NextResponse.json(had, { headers: NO_STORE }) : err(SIGNED_OUT, 401);
}

export const POST = guarded((req: NextRequest) => ownerPage(req, () => post(req)));
async function post(req: NextRequest): Promise<NextResponse> {
  if (off()) return err("This page isn't here.", 404);
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err(SIGNED_OUT, 401);
  if (req.cookies.get("rn_as_member")?.value === "1" && isAdmin(me)) return err(AS_MEMBER_SAY, 403);
  if (limited(`money:${me.id}`, 240, 60_000)) return err(A_LOT, 429);
  const text = await readText(req, MAX_BODY);
  if (text === null) return err("That's too much to send at once.", 413);
  let body: unknown;
  try {
    body = parseOwn(text);
  } catch {
    return err(NO.op);
  }
  const done = await aimSet(token, body);
  return done ? NextResponse.json(done, { headers: NO_STORE }) : err(SIGNED_OUT, 401);
}
