import { NextRequest, NextResponse } from "next/server";
import { forgetMemberReads, guarded } from "@/lib/apiGuard";
import { clientIp, limited } from "@/lib/rateLimit";
import { PHOTO_MAX_BYTES, PIC_WORDS, PictureProblem, getMyPicture, pickAvatar, removeMyPicture, uploadHeadshot, useCompanyLogo } from "@/lib/picture";
import { bodyOf } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * The member's own picture (lib/picture.ts), signed in by the rn_table cookie:
 *
 *   GET                              what it is now, and the companies whose logo they may use
 *   POST   (the image as the body)   upload a headshot; the x-merlin-upload: 1 header is required
 *   PUT    {"avatar": n | null}      pick a Nomad variant (null: the one their id picks)
 *   PUT    {"logo": "<company id>"}  use the logo of a company they hold a seat at
 *   DELETE                           remove it
 */
const COOKIE = "rn_table";
const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: { "cache-control": "no-store" } });
const ok = (body: unknown) => NextResponse.json(body, { headers: { "cache-control": "private, no-store" } });
const tokenOf = (req: NextRequest) => req.cookies.get(COOKIE)?.value ?? null;

async function run(req: NextRequest, f: (token: string | null) => Promise<unknown>, writes = true) {
  const token = tokenOf(req);
  if (!token) return err(PIC_WORDS.signedOut, 401);
  if (limited(`picture-api:${clientIp(req)}`, 120, 60_000)) return err("That's a lot in one minute. Give it a moment, then try again.", 429);
  try {
    const out = await f(token);
    if (writes) await forgetMemberReads(token);
    return ok(out);
  } catch (e) {
    if (e instanceof PictureProblem) return err(e.message, e.status);
    throw e;
  }
}

/** The body, read up to `max` bytes: past it, null (the whole of a too-big upload is never held). */
async function bodyUpTo(req: NextRequest, max: number): Promise<Uint8Array | null> {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > max) return null;
  const reader = req.body?.getReader();
  if (!reader) return new Uint8Array();
  const parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export const GET = guarded(async (req: NextRequest) => run(req, (t) => getMyPicture(t), false));

export const POST = guarded(async (req: NextRequest) => {
  // A custom header a page on another site can't send without asking first: the upload comes from Merlin's own page.
  if (req.headers.get("x-merlin-upload") !== "1") return err("Upload it from Settings, Your picture.", 400);
  return run(req, async (t) => {
    const bytes = await bodyUpTo(req, PHOTO_MAX_BYTES);
    if (!bytes) throw new PictureProblem(PIC_WORDS.big, 413);
    return uploadHeadshot(t, bytes);
  });
});

export const PUT = guarded(async (req: NextRequest) => {
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) return err("Send it as JSON.", 415);
  const a = (await bodyOf(req).catch(() => null)) as { avatar?: unknown; logo?: unknown } | null;
  if (!a || typeof a !== "object") return err("Pick an avatar, or a company's logo.");
  if ("logo" in a) return run(req, (t) => useCompanyLogo(t, String(a.logo ?? "").slice(0, 80)));
  if ("avatar" in a) return run(req, (t) => pickAvatar(t, a.avatar === null ? null : typeof a.avatar === "number" ? a.avatar : -1));
  return err("Pick an avatar, or a company's logo.");
});

export const DELETE = guarded(async (req: NextRequest) => run(req, (t) => removeMyPicture(t)));
