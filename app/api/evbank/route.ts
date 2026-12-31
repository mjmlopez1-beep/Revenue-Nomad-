import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { ShareProblem } from "@/lib/caseShare/types";
import { evbankEnv } from "@/lib/evbank/flag";
import { dealLink, evHome, evView, oneLink, shareView } from "@/lib/evbank/store";
import { EvidenceProblem } from "@/lib/evidence/types";
import { parseOwn } from "@/lib/ownKeys";
import { limited } from "@/lib/rateLimit";
import { SOON_STATUS, soonFor, soonRefusal } from "@/lib/soon";
import { memberForToken } from "@/lib/table";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
const MAX_BODY = 4 * 1024;
const NO_STORE = { "cache-control": "no-store" };
const SLOW = "That's a lot in one minute. Try again in a minute.";
const BAD = "That didn't go through. Refresh the page and try again.";
const origin = (req: NextRequest) =>
  process.env.RN_PUBLIC_URL?.replace(/\/$/, "") ||
  `${req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "")}://${req.headers.get("x-forwarded-host") ?? req.headers.get("host")}`;
const err = (message: string, status = 400, upgrade?: string) => NextResponse.json({ error: message, ...(upgrade ? { upgrade } : {}) }, { status, headers: NO_STORE });

async function answer(work: () => Promise<unknown>) {
  try {
    return NextResponse.json(await work(), { headers: NO_STORE });
  } catch (e) {
    if (e instanceof EvidenceProblem || e instanceof ShareProblem) return err(e.message, e.status, e.upgrade);
    throw e;
  }
}

/**
 * Evidence Bank's results and who to share with (RN_EVBANK, lib/evbank): the member's own, signed in only. 404 for anyone it is not on for.
 * Nothing here is sent to anyone.
 *
 * GET                                       EvView: who read their case studies, the numbers of the last 30 days, and the companies each one fits.
 * GET ?home=1                              EvHome: the one who asked to talk, and the newest reader, for Home.
 * GET ?share=<caseId>                       ShareView: those companies with the note for each.
 * GET ?link=<id>                            LinkView: one of their links, for the note that follows up on it.
 * POST { op: "link", caseId, deal }         LinkView: the link for that deal's note, made on the tap, or the one there is.
 */
export const GET = guarded(async (req: NextRequest) => {
  if (!evbankEnv()) return err("Not found.", 404);
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err("You're signed out. Sign in again to see your Evidence Bank.", 401);
  if (soonFor("evidence", me.email)) return err(soonRefusal("evidence"), SOON_STATUS);
  if (limited(`evbank-get:${me.id}`, 120, 60_000)) return err(SLOW, 429);
  const q = req.nextUrl.searchParams;
  const share = q.get("share");
  const link = q.get("link");
  return answer(() => (share ? shareView(token, share) : link ? oneLink(token, link, { origin: origin(req) }) : q.get("home") ? evHome(token) : evView(token)));
});

export const POST = guarded(async (req: NextRequest) => {
  if (!evbankEnv()) return err("Not found.", 404);
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err("You're signed out. Sign in again to share a case study.", 401);
  if (soonFor("evidence", me.email)) return err(soonRefusal("evidence"), SOON_STATUS);
  if (limited(`evbank-post:${me.id}`, 60, 60_000)) return err(SLOW, 429);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return err(BAD, 413);
  const text = await req.text();
  if (text.length > MAX_BODY) return err(BAD, 413);
  let b: Record<string, unknown>;
  try {
    b = parseOwn(text);
  } catch {
    return err(BAD);
  }
  if (!b || typeof b !== "object" || b.op !== "link" || typeof b.caseId !== "string" || typeof b.deal !== "string") return err(BAD);
  const a = { caseId: b.caseId, deal: b.deal };
  return answer(() => dealLink(token, a, { origin: origin(req) }));
});
