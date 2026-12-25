import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { clientIp, limited } from "@/lib/rateLimit";
import { READER_COOKIE, recordBeacon } from "@/lib/caseShare/store";
import { isShareToken } from "@/lib/caseShare/types";
import { parseOwn } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store", "x-robots-tag": "noindex" };
const MAX_BODY = 4 * 1024;
const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: NO_STORE });
const SLOW = "That's a lot in one minute.";

/**
 * A shared case study's reading beacons (/c/<token>, lib/caseShare/store.ts recordBeacon), signed
 * out: the page's token is the only key, and only a valid, live one is counted.
 *
 * POST { token, events: [{ t: "open" } | { t: "sec", ms } | { t: "reach", id }] }
 *
 * The reader is told apart by a random id in a first-party cookie set here (HttpOnly, sent only to
 * this path), never by IP address and never by a third-party script. The IP is used for the rate
 * limits only, and not kept. The body may come as text (navigator.sendBeacon) or JSON.
 */
export const POST = guarded(async (req: NextRequest) => {
  const ip = clientIp(req);
  if (limited(`cs-ip:${ip}`, 120, 60_000)) return err(SLOW, 429);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return err("That's too much to send at once.", 413);
  const text = await req.text();
  if (text.length > MAX_BODY) return err("That's too much to send at once.", 413);
  let b: Record<string, unknown>;
  try {
    b = parseOwn(text);
  } catch {
    return err("That didn't go through.");
  }
  if (!b || typeof b !== "object" || Array.isArray(b)) return err("That didn't go through.");
  if (!isShareToken(b.token)) return err("That link isn't shared.", 404);
  if (limited(`cs-link:${b.token}`, 60, 60_000)) return err(SLOW, 429);
  const cookie = req.cookies.get(READER_COOKIE)?.value ?? null;
  if (cookie && limited(`cs-dev:${cookie.slice(0, 43)}`, 40, 60_000)) return err(SLOW, 429);
  const r = await recordBeacon({ token: b.token, events: b.events, cookie, ua: (req.headers.get("user-agent") ?? "").slice(0, 300), memberToken: req.cookies.get("rn_table")?.value ?? null });
  const res = NextResponse.json(r.body, { status: r.status, headers: NO_STORE });
  if (r.cookie)
    res.cookies.set(READER_COOKIE, r.cookie, {
      httpOnly: true,
      sameSite: "lax",
      secure: req.nextUrl.protocol === "https:" || req.headers.get("x-forwarded-proto") === "https",
      path: "/api/c",
      maxAge: 180 * 86_400,
    });
  return res;
});
