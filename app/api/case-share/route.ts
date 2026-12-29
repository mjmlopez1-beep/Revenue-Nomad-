import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { SOON_STATUS, soonFor, soonRefusal } from "@/lib/soon";
import { limited } from "@/lib/rateLimit";
import { memberForToken } from "@/lib/table";
import { ShareProblem, changeLink, createLink, listLinks, pagePreview, removeLink, shareMoves } from "@/lib/caseShare/store";
import { parseOwn } from "@/lib/ownKeys";
import { pulseCaseOn } from "@/lib/pulse/flags";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
const MAX_BODY = 8 * 1024;
const NO_STORE = { "cache-control": "no-store" };
const SLOW = "That's a lot in one minute. Give it a moment, then try again.";
const origin = (req: NextRequest) =>
  process.env.RN_PUBLIC_URL?.replace(/\/$/, "") ||
  `${req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "")}://${req.headers.get("x-forwarded-host") ?? req.headers.get("host")}`;
const err = (message: string, status = 400, upgrade?: string) => NextResponse.json({ error: message, ...(upgrade ? { upgrade } : {}) }, { status, headers: NO_STORE });

async function answer(work: () => Promise<unknown>) {
  try {
    return NextResponse.json(await work(), { headers: NO_STORE });
  } catch (e) {
    if (e instanceof ShareProblem) return err(e.message, e.status, e.upgrade);
    throw e;
  }
}

/**
 * Case share (lib/caseShare/store.ts): the member's links to a ready case study, one per prospect.
 * Signed in only. Pro (the trial and Ultra count) with Evidence Bank open: otherwise 403 with
 * `upgrade`. Turning a link off always works. Nothing here sends anything to anyone.
 *
 * GET ?caseId=<id>                    ShareList: the links on that case, newest first, with their opens.
 * GET ?moves=1                        { moves }: Home's Follow up now moves.
 * POST { op: "create", caseId, name, company?, email?, hideClient? }   LinkView (its url is the page to send).
 * POST { op: "change", id, on?, hideClient?, done? }                     LinkView.
 * POST { op: "remove", id }                                              a link already turned off.
 * POST { op: "page", caseId, hideClient? }                               CasePage: the page as a buyer reads it, before there is a link (RN_PULSE_CASE).
 */
export const GET = guarded(async (req: NextRequest) => {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err("You're signed out. Sign in again to share a case study.", 401);
  const homeMoves = req.nextUrl.searchParams.get("moves") === "1";
  // Home asks on every load: while Evidence Bank is not open to this member, there are simply no moves (never an error in the console).
  if (soonFor("evidence", me.email)) return homeMoves ? NextResponse.json({ moves: [] }, { headers: NO_STORE }) : err(soonRefusal("evidence"), SOON_STATUS);
  if (limited(`cs-get:${me.id}`, 120, 60_000)) return err(SLOW, 429);
  if (homeMoves) return answer(() => shareMoves(token));
  return answer(() => listLinks(token, req.nextUrl.searchParams.get("caseId") ?? "", { origin: origin(req) }));
});

export const POST = guarded(async (req: NextRequest) => {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err("You're signed out. Sign in again to share a case study.", 401);
  if (soonFor("evidence", me.email)) return err(soonRefusal("evidence"), SOON_STATUS);
  if (limited(`cs-post:${me.id}`, 60, 60_000)) return err(SLOW, 429);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return err("That's too much to save at once.", 413);
  const text = await req.text();
  if (text.length > MAX_BODY) return err("That's too much to save at once.", 413);
  let b: Record<string, unknown>;
  try {
    b = parseOwn(text);
  } catch {
    return err("That didn't go through. Refresh the page and try again.");
  }
  if (!b || typeof b !== "object" || Array.isArray(b)) return err("That didn't go through. Refresh the page and try again.");
  const o = { origin: origin(req) };
  switch (b.op) {
    case "create":
      return answer(() => createLink(token, b, o));
    case "change":
      return answer(() => changeLink(token, b.id, { on: b.on, hideClient: b.hideClient, done: b.done }, o));
    case "remove":
      return answer(() => removeLink(token, b.id));
    case "page":
      if (!pulseCaseOn()) return err("That didn't go through. Refresh the page and try again.");
      return answer(() => pagePreview(token, b, o));
    default:
      return err("That didn't go through. Refresh the page and try again.");
  }
});
