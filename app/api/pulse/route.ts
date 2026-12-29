import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { SOON_STATUS, soonFor, soonRefusal } from "@/lib/soon";
import { limited } from "@/lib/rateLimit";
import { memberForToken } from "@/lib/table";
import { EvidenceProblem } from "@/lib/evidence/types";
import { GranolaProblem } from "@/lib/granola";
import { parseOwn } from "@/lib/ownKeys";
import { pulseOn } from "@/lib/pulse/flags";
import * as P from "@/lib/pulse/store";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const COOKIE = "rn_table";
const MAX_BODY = 8 * 1024;
const NO_STORE = { "cache-control": "no-store" };
const AGAIN = "That didn't go through. Refresh the page and try again.";
const origin = (req: NextRequest) =>
  process.env.RN_PUBLIC_URL?.replace(/\/$/, "") ||
  `${req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "")}://${req.headers.get("x-forwarded-host") ?? req.headers.get("host")}`;
const err = (message: string, status = 400, upgrade?: string) => NextResponse.json({ error: message, ...(upgrade ? { upgrade } : {}) }, { status, headers: NO_STORE });

/**
 * The weekly pulse (lib/pulse/store.ts, RN_PULSE): the member's own, signed in only, on the plan with Evidence Bank. 404 while
 * off. Every answer is the member's whole view of it.
 *
 * POST { op: "list" }
 * POST { op: "yes", company?, client }  { op: "off" | "forget", id }     Merlin reads this client's calls every week, or stops
 * POST { op: "read", id }                                                this week's calls, now
 * POST { op: "call", id, week, call, yes }                               "Was this Coppervale Health?"
 * POST { op: "line" | "add" | "in" | "praise", id, week, ... }           the week's lines
 * POST { op: "goal" | "how" | "person" | "unperson", id, ... }           what they work toward, who gets the email and how
 * POST { op: "send", id, week, to: [person id] }                         the email, now, to the people tapped
 * POST { op: "hold", id, week }                                          it doesn't go by itself this week (RN_PULSE_AUTO)
 * POST { op: "keep", id, week }                                          no email: the wins are kept
 */
export const POST = guarded(async (req: NextRequest) => {
  if (!pulseOn()) return new NextResponse(null, { status: 404, headers: NO_STORE });
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err("You're signed out. Sign in again to work on your Evidence Bank.", 401);
  if (soonFor("evidence", me.email)) return err(soonRefusal("evidence"), SOON_STATUS);
  if (limited(`pulse:${me.id}`, 120, 60_000)) return err("That's a lot in one minute. Give it a moment, then try again.", 429);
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
  // Reading and sending cost money or reach someone: far fewer of them.
  if ((b.op === "read" || (b.op === "call" && b.yes === true)) && limited(`pulse-read:${me.id}`, 20, 3_600_000)) return err("Merlin has read a lot of calls for you this hour. Try again in an hour.", 429);
  if (b.op === "send" && limited(`pulse-send:${me.id}`, 30, 3_600_000)) return err("That's a lot of emails in one hour. Try again in an hour.", 429);
  const run = (): Promise<object> | null => {
    switch (b.op) {
      case "list":
        return P.pulseView(token, o);
      case "yes":
        return P.sayYes(token, b, o);
      case "off":
        return P.turnOff(token, b.id, o);
      case "forget":
        return P.forgetClient(token, b.id, o);
      case "read":
        return P.readNow(token, b.id, o);
      case "call":
        return P.thisCall(token, b, o);
      case "line":
        return P.changeLine(token, b, o);
      case "add":
        return P.addLine(token, b, o);
      case "in":
        return P.putIn(token, b, o);
      case "praise":
        return P.whoSaid(token, b, o);
      case "goal":
        return P.setGoal(token, b.id, b.goal, o);
      case "how":
        return P.setHow(token, b.id, b.how, { ...o, to: b.to });
      case "hold":
        return P.holdWeek(token, b, o);
      case "person":
        return P.addPerson(token, b.id, b, o);
      case "unperson":
        return P.removePerson(token, b.id, b.person, o);
      case "send":
        return P.sendWeek(token, b, o);
      case "keep":
        return P.keepWeek(token, b, o);
    }
    return null;
  };
  try {
    const r = await run();
    if (r) return NextResponse.json(r, { headers: NO_STORE });
  } catch (e) {
    if (e instanceof EvidenceProblem) return err(e.message, e.status, e.upgrade);
    if (e instanceof GranolaProblem) return err(e.message, e.status === 424 ? 502 : e.status);
    throw e;
  }
  return err(AGAIN);
});
