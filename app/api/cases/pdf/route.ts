import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { SOON_STATUS, soonFor, soonRefusal } from "@/lib/soon";
import { limited } from "@/lib/rateLimit";
import { casesFor, loadState, memberForToken } from "@/lib/table";
import { casesOn } from "@/lib/cases/flag";
import { pdfOf } from "@/lib/cases/store";
import { parseOwn } from "@/lib/ownKeys";
import { EvidenceProblem } from "@/lib/evidence/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" };
const err = (error: string, status: number, upgrade?: string) => NextResponse.json({ error, ...(upgrade ? { upgrade } : {}) }, { status, headers: NO_STORE });

const MAX = 1_200_000;
/**
 * POST { id, photo?, logo? }: the member's own checked case study as a PDF, one or two letter pages (lib/cases/pdf.ts, RN_CASES).
 * `photo` and `logo` are PNGs their browser made of the pictures already on the page. 30 an hour.
 */
export const POST = guarded(async (req: NextRequest) => {
  if (!casesOn()) return err("Not found.", 404);
  const token = req.cookies.get("rn_table")?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return err("You're signed out. Sign in again to download your case study.", 401);
  if (soonFor("evidence", me.email)) return err(soonRefusal("evidence"), SOON_STATUS);
  if (!casesFor(await loadState(), me.id)) return err("Not found.", 404);
  if (limited(`cases-pdf:${me.id}`, 30, 60 * 60_000)) return err("That's a lot of downloads in one hour. Try again later.", 429);
  const text = Number(req.headers.get("content-length") ?? 0) > MAX ? "" : await req.text();
  let b: Record<string, unknown> | null = null;
  try {
    b = text && text.length <= MAX ? parseOwn(text) : null;
  } catch {
    b = null;
  }
  if (!b || typeof b !== "object") return err("That didn't go through. Refresh the page and try again.", 400);
  try {
    const { bytes, name } = await pdfOf(token, b.id, { photo: b.photo, logo: b.logo });
    return new NextResponse(new Uint8Array(bytes), { headers: { ...NO_STORE, "content-type": "application/pdf", "content-length": String(bytes.length), "content-disposition": `attachment; filename="${name}"`, "x-content-type-options": "nosniff" } });
  } catch (e) {
    if (e instanceof EvidenceProblem) return err(e.message, e.status, e.upgrade);
    throw e;
  }
});
