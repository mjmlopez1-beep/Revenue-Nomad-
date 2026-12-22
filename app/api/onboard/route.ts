import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { limited } from "@/lib/rateLimit";
import { memberForToken } from "@/lib/table";
import { AuditProblem, auditAiState, extractRoles } from "@/lib/onboardAudit";
import { parseOwn } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";

const COOKIE = "rn_table";
const MAX_BODY = 96 * 1024;
const NO_STORE = { "cache-control": "no-store" };
const err = (message: string, status = 400, upgrade?: string) => NextResponse.json({ error: message, ...(upgrade ? { upgrade } : {}) }, { status, headers: NO_STORE });

async function answer(work: () => Promise<unknown>) {
  try {
    return NextResponse.json(await work(), { headers: NO_STORE });
  } catch (e) {
    if (e instanceof AuditProblem) return err(e.message, e.status, e.upgrade);
    throw e;
  }
}

/**
 * "Set it up for me" (lib/onboardAudit.ts). Signed in only. The audit itself runs in the member's
 * browser on the table they already have, and saves nothing here.
 *
 * GET                               { on, agreed, consent }: whether Merlin can read a file, and the words to agree to.
 * POST { op: "extract", text, agree? }   { roles }: employers, titles and dates in the text of a resume or profile PDF
 *                                   (switch on, agreed, AI usage left). 409 off, 428 to agree first, 402 used up, 429 a few a day.
 */
export const GET = guarded(async (req: NextRequest) => {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err("You're signed out. Sign in again.", 401);
  if (limited(`ob-get:${me.id}`, 60, 60_000)) return err("That's a lot in one minute. Give it a moment, then try again.", 429);
  return answer(() => auditAiState(token));
});

export const POST = guarded(async (req: NextRequest) => {
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err("You're signed out. Sign in again.", 401);
  if (limited(`ob-post:${me.id}`, 12, 60 * 60_000)) return err("That's a lot of files at once. Give it a few minutes, then try again.", 429);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return err("That file has too much text to read at once. Try a shorter one.", 413);
  const text = await req.text();
  if (text.length > MAX_BODY) return err("That file has too much text to read at once. Try a shorter one.", 413);
  let b: Record<string, unknown>;
  try {
    b = parseOwn(text);
  } catch {
    return err("That didn't go through. Refresh the page and try again.");
  }
  if (!b || typeof b !== "object" || Array.isArray(b)) return err("That didn't go through. Refresh the page and try again.");
  if (b.op === "extract") return answer(() => extractRoles(token, { text: b.text, agree: b.agree }));
  return err("That didn't go through. Refresh the page and try again.");
});
