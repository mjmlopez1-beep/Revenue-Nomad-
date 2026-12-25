import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { SOON_STATUS, soonFor, soonRefusal } from "@/lib/soon";
import { limited } from "@/lib/rateLimit";
import { memberForToken } from "@/lib/table";
import { EvidenceProblem } from "@/lib/evidence/types";
import { parseOwn } from "@/lib/ownKeys";
import { pulseWinsOn } from "@/lib/pulse/flags";
import { addWin, buildCase, changeWin, removeWin, winsView } from "@/lib/wins/store";

export const dynamic = "force-dynamic";

const COOKIE = "rn_table";
const MAX_BODY = 12 * 1024;
const NO_STORE = { "cache-control": "no-store" };
const AGAIN = "That didn't go through. Refresh the page and try again.";
const origin = (req: NextRequest) =>
  process.env.RN_PUBLIC_URL?.replace(/\/$/, "") ||
  `${req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "")}://${req.headers.get("x-forwarded-host") ?? req.headers.get("host")}`;
const err = (message: string, status = 400, upgrade?: string) => NextResponse.json({ error: message, ...(upgrade ? { upgrade } : {}) }, { status, headers: NO_STORE });

/**
 * The record of wins (lib/wins/store.ts, RN_PULSE_WINS): the member's own, signed in only, on the plan with Evidence Bank.
 * 404 while off. Every answer carries { clients }: the record as it is now, newest first.
 *
 * POST { op: "list" }
 * POST { op: "add", company?, client, day, what, detail?, see? }   company: a public id; see: "you" or "client".
 * POST { op: "change", id, day?, what?, detail?, see? }
 * POST { op: "remove", id }
 * POST { op: "build", client, wins: [id] }   the picked wins as a case study; answers { study }, a private draft
 */
export const POST = guarded(async (req: NextRequest) => {
  if (!pulseWinsOn()) return new NextResponse(null, { status: 404, headers: NO_STORE });
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err("You're signed out. Sign in again to work on your Evidence Bank.", 401);
  if (soonFor("evidence", me.email)) return err(soonRefusal("evidence"), SOON_STATUS);
  if (limited(`wins:${me.id}`, 120, 60_000)) return err("That's a lot in one minute. Give it a moment, then try again.", 429);
  const text = await req.text();
  if (text.length > MAX_BODY) return err("That's too much to save at once. Shorten it, then try again.", 413);
  let b: Record<string, unknown>;
  try {
    b = parseOwn(text);
  } catch {
    return err(AGAIN);
  }
  if (!b || typeof b !== "object" || Array.isArray(b)) return err(AGAIN);
  const o = { origin: origin(req) };
  try {
    if (b.op === "list") return NextResponse.json(await winsView(token, o), { headers: NO_STORE });
    if (b.op === "add") return NextResponse.json(await addWin(token, b, o), { headers: NO_STORE });
    if (b.op === "change") return NextResponse.json(await changeWin(token, b.id, b, o), { headers: NO_STORE });
    if (b.op === "build") return NextResponse.json(await buildCase(token, b, o), { headers: NO_STORE });
    if (b.op === "remove") return NextResponse.json(await removeWin(token, b.id, o), { headers: NO_STORE });
  } catch (e) {
    if (e instanceof EvidenceProblem) return err(e.message, e.status, e.upgrade);
    throw e;
  }
  return err(AGAIN);
});
