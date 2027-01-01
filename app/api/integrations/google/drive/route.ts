/**
 * Client agreements from Google Drive (lib/gdrive, RN_GDRIVE; off, or not on for this member: 404). The member's own cookie only.
 *
 * GET   DriveView: connected, the files they picked and what each became. Asked while files are read, so it reads what is in memory.
 * POST  { op: "picked", k, ids }        from the picker's page. { back }: where to go now
 *       { op: "read", file, agree?, way? }  one file. `agree`: "Yes, read them". way "rules": "No, ask me more"
 *       { op: "later" }                 "Not now"
 *       { op: "disconnect" }            the key, the list and the unchecked drafts go
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { disconnectDrive, driveHere, driveView, later, picked, readDrive } from "@/lib/gdrive";
import { DRIVE_NO, DRIVE_SAY, READ_ASK } from "@/lib/gdrive/words";
import { publicOrigin } from "@/lib/mcp/http";
import { ownerPage } from "@/lib/ownerFirst";
import { ownKeys, parseOwn } from "@/lib/ownKeys";
import { limited } from "@/lib/rateLimit";
import { ActionError, AS_MEMBER_SAY, isAdmin, memberForToken } from "@/lib/table";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const COOKIE = "rn_table";
const noStore = { "cache-control": "no-store" };
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: noStore });
const ok = (v: unknown) => NextResponse.json(v, { headers: noStore });
/** As for uploads (app/api/money/sow): a pick of ten, each asked again after the yes, and two more. */
const FILES_PER_10_MIN = 40;

export const GET = guarded((req: NextRequest) => ownerPage(req, () => get(req)));
async function get(req: NextRequest): Promise<NextResponse> {
  if (!(await driveHere(req.cookies.get(COOKIE)?.value ?? null))) return fail("Not found.", 404);
  const view = await driveView(req.cookies.get(COOKIE)?.value ?? null);
  return view ? ok({ view }) : fail(DRIVE_NO.signin, 401);
}

export const POST = guarded((req: NextRequest) => ownerPage(req, () => post(req)));
async function post(req: NextRequest): Promise<NextResponse> {
  if (!(await driveHere(req.cookies.get(COOKIE)?.value ?? null))) return fail("Not found.", 404);
  const origin = req.headers.get("origin");
  if (origin && origin !== publicOrigin(req) && origin !== req.nextUrl.origin) return fail("That request didn't come from a Merlin page. Reload the page and try again.", 403);
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return fail(DRIVE_NO.signin, 401);
  if (req.cookies.get("rn_as_member")?.value === "1" && isAdmin(me)) return fail(AS_MEMBER_SAY, 403);
  const raw = await req.text();
  if (raw.length > 8192) return fail("That's too much to send.", 413);
  let b: Record<string, unknown> = {};
  try {
    const j = ownKeys(parseOwn(raw));
    if (j && typeof j === "object" && !Array.isArray(j)) b = j as Record<string, unknown>;
  } catch {
    /* the answer below */
  }
  try {
    switch (b.op) {
      case "picked":
        if (limited(`drive-pick:${me.id}`, 20, 10 * 60_000)) return fail(DRIVE_NO.many, 429);
        return ok(await picked(token, b.k, b.ids));
      case "read":
        if (limited(`drive-read:${me.id}`, FILES_PER_10_MIN, 10 * 60_000)) return fail(DRIVE_NO.many, 429);
        return ok(await readDrive(token, b.file, { agree: b.agree === READ_ASK.id, rules: b.way === "rules", again: b.again === true }));
      case "later":
        await later(token);
        return ok({ view: await driveView(token) });
      case "disconnect": {
        const { revoked } = await disconnectDrive(token);
        return ok({ view: await driveView(token), message: DRIVE_SAY.off, revoked });
      }
      default:
        return fail("That didn't go through. Refresh the page and try again.");
    }
  } catch (e) {
    if (e instanceof ActionError) return fail(e.message, e.message === DRIVE_NO.signin ? 401 : 400);
    throw e;
  }
}
