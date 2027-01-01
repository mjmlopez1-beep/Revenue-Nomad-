import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { limited } from "@/lib/rateLimit";
import { ActionError, memberForToken, shareCompany } from "@/lib/table";
import { bodyOf } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
const NO_STORE = { "cache-control": "no-store" };
const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: NO_STORE });

/**
 * POST { company }: the member shares a company card (one tap on the company page). Answers
 * { path, token }: /s/<token>?ref=<their invite code>, a random token that names nobody. Anyone with
 * the link sees the company described, never named, and never a person or a rate (lib/table.ts
 * sharePage). SHARE_DAILY new links a member a UTC day, and 30 requests a minute.
 */
export const POST = guarded(async (req: NextRequest) => {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err("You're signed out. Sign in again.", 401);
  if (limited(`share:${me.id}`, 30, 60_000)) return err("That's a lot in one minute. Give it a moment, then try again.", 429);
  if (Number(req.headers.get("content-length") ?? 0) > 4096) return err("That's too much to send at once.", 413);
  const body = (await bodyOf(req).catch(() => null)) as { company?: unknown } | null;
  try {
    return NextResponse.json(await shareCompany(token, body?.company), { headers: NO_STORE });
  } catch (e) {
    if (e instanceof ActionError) return err(e.message);
    throw e;
  }
});
