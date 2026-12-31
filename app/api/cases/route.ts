import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { SOON_STATUS, soonFor, soonRefusal } from "@/lib/soon";
import { limited } from "@/lib/rateLimit";
import { casesFor, loadState, memberForToken } from "@/lib/table";
import { casesOn } from "@/lib/cases/flag";
import { approveStudy, listCases, nameClient, readyStudy, removeStudy, saveStudy, setBooking } from "@/lib/cases/store";
import { readFromRn } from "@/lib/evidence/fromRn";
import { EvidenceProblem } from "@/lib/evidence/types";
import { parseOwn } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE = "rn_table";
const MAX_BODY = 32 * 1024;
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
    if (e instanceof EvidenceProblem) return e.ask ? NextResponse.json({ error: e.message, ask: e.ask }, { status: e.status, headers: NO_STORE }) : err(e.message, e.status, e.upgrade);
    throw e;
  }
}

/**
 * The two-page case studies (lib/cases/store.ts, RN_CASES): the member's own, signed in only. Off, 404. Free makes one, by
 * answering the questions; Pro, Ultra and the trial make as many as the bank holds. Nothing here is sent to anyone.
 *
 * GET                                        CasesView: their cases, past clients, what their plan makes.
 * POST { op: "save", id?, ...fields }        A new case (no id) or changes: CaseRow. Fields: client { seatId } or { name, site?, companyId? },
 *                                            role, fn, start, end, wrong, did, nums, now, does, head, sit, built, quote, chart, owned, steps,
 *                                            quote2, still, look, color, at, notes, later. Sent empty, a part is taken off.
 *                                            409 { error, ask } when a new client name would end links already sent and nothing on file says whether
 *                                            it is the same company: sent again with sameClient true or false.
 * POST { op: "ready", id }                   Looks right: CaseRow. 409 while a question is left.
 * POST { op: "approve", id, on? }            Approve it, or (on: false) its Undo: CaseRow. 409 while a blank or a part is left.
 * POST { op: "name", id, named }             The client is fine with being named (their website is read once), or hidden everywhere.
 * POST { op: "remove", id }                  Gone, with its links.
 * POST { op: "booking", url, email? }        Where Talk to <first name> goes. Empty: an email. And the email their pages show.
 * POST { op: "reviews" }                     Their own Revenue Nomad profile, read once, now, into case studies: { ids, line }.
 */
export const GET = guarded(async (req: NextRequest) => {
  if (!casesOn()) return err("Not found.", 404);
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err("You're signed out. Sign in again to see your Evidence Bank.", 401);
  if (soonFor("evidence", me.email)) return err(soonRefusal("evidence"), SOON_STATUS);
  if (!casesFor(await loadState(), me.id)) return err("Not found.", 404);
  if (limited(`cases-get:${me.id}`, 120, 60_000)) return err(SLOW, 429);
  return answer(() => listCases(token, { origin: origin(req) }));
});

export const POST = guarded(async (req: NextRequest) => {
  if (!casesOn()) return err("Not found.", 404);
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err("You're signed out. Sign in again to work on your Evidence Bank.", 401);
  if (soonFor("evidence", me.email)) return err(soonRefusal("evidence"), SOON_STATUS);
  if (!casesFor(await loadState(), me.id)) return err("Not found.", 404);
  if (limited(`cases-post:${me.id}`, 120, 60_000)) return err(SLOW, 429);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return err("That's too much to save at once. Try a shorter text.", 413);
  const text = await req.text();
  if (text.length > MAX_BODY) return err("That's too much to save at once. Try a shorter text.", 413);
  let b: Record<string, unknown>;
  try {
    b = parseOwn(text);
  } catch {
    return err(BAD);
  }
  if (!b || typeof b !== "object" || Array.isArray(b)) return err(BAD);
  const o = { origin: origin(req) };
  switch (b.op) {
    case "save":
      return answer(() => saveStudy(token, b, o));
    case "ready":
      return answer(() => readyStudy(token, b.id, o));
    case "approve":
      return answer(() => approveStudy(token, b.id, b.on !== false, o));
    case "name":
      if (b.named === true && limited(`cases-name:${me.id}`, 30, 60 * 60_000)) return err("That’s a lot of websites for one hour. Try again later.", 429);
      return answer(() => nameClient(token, b.id, b.named === true, o));
    case "remove":
      return answer(() => removeStudy(token, b.id));
    case "reviews":
      if (limited(`ev-rn:${me.id}`, 6, 60 * 60_000)) return err("Merlin can read your profile again in an hour.", 429);
      return answer(() => readFromRn(token, o));
    case "booking":
      return answer(() => setBooking(token, b.url, b.email));
    default:
      return err(BAD);
  }
});
