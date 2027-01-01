import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { limited } from "@/lib/rateLimit";
import { memberForToken } from "@/lib/table";
import { signalsFor, SIGNALS_OFF } from "@/lib/signals/flag";
import { SignalsProblem, actNowView, bringBack, draftFor, hideCompany, saveSignals } from "@/lib/signals";
import { parseOwn } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
const MAX_BODY = 16 * 1024;
const NO_STORE = { "cache-control": "no-store" };
const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: NO_STORE });

async function answer(work: () => Promise<unknown>) {
  try {
    return NextResponse.json(await work(), { headers: NO_STORE });
  } catch (e) {
    if (e instanceof SignalsProblem) return err(e.message, e.status);
    throw e;
  }
}

/**
 * My signal engine (RN_SIGNALS, lib/signals). The member's cookie, and only their own settings and
 * list. 404 while the switch is off for them (unset, or optin and not an admin). Nothing here sends
 * anything to a company or a person: a drafted note comes back to the member and is not kept.
 *
 * GET                                       ActNowView: My signals and the Act now list.
 * POST { op: "prefs", prefs }              Save My signals (a preset, each kind's switch and fresh days, the rules).
 * POST { op: "hide", id, r }               r "notnow" | "nofit" on one company (its public id).
 * POST { op: "back", id? }                 Bring back the companies marked Not a fit (or one).
 * POST { op: "draft", id }                 A note to the company in the member's voice, for them to send themselves.
 */
export const GET = guarded(async (req: NextRequest) => {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err("You're signed out. Sign in again.", 401);
  if (!signalsFor(me.email)) return err(SIGNALS_OFF, 404);
  return answer(() => actNowView(token));
});

export const POST = guarded(async (req: NextRequest) => {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err("You're signed out. Sign in again.", 401);
  if (!signalsFor(me.email)) return err(SIGNALS_OFF, 404);
  if (limited(`signals:${me.id}`, 120, 60_000)) return err("That's a lot in one minute. Give it a moment, then try again.", 429);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return err("That's too much to send at once.", 413);
  const text = await req.text();
  if (text.length > MAX_BODY) return err("That's too much to send at once.", 413);
  let b: Record<string, unknown>;
  try {
    b = parseOwn(text);
  } catch {
    return err("That didn't go through. Refresh the page and try again.");
  }
  if (!b || typeof b !== "object" || Array.isArray(b)) return err("That didn't go through. Refresh the page and try again.");
  switch (b.op) {
    case "prefs":
      return answer(() => saveSignals(token, b.prefs));
    case "hide":
      return answer(() => hideCompany(token, b.id, b.r));
    case "back":
      return answer(() => bringBack(token, b.id));
    case "draft":
      if (limited(`signals-draft:${me.id}`, 60, 60 * 60_000)) return err("That's a lot of drafts at once. Give it a few minutes.", 429);
      return answer(() => draftFor(token, b.id));
    default:
      return err("That didn't go through. Refresh the page and try again.");
  }
});
