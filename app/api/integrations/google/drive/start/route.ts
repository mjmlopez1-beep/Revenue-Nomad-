/**
 * GET /api/integrations/google/drive/start?back=/...&from=onboard|money|evidence|home|settings: "Pick from Drive" (lib/gdrive).
 * With a key: the picker's page. Without: Google's page for drive.file alone, a one-time state in memory and as an httpOnly
 * cookie. RN_GDRIVE off, or not on for this member: 404.
 */
import { NextRequest, NextResponse } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { cleanBack, DRIVE_STATE_COOKIE, driveHere, startDrive } from "@/lib/gdrive";
import { STATE_COOKIE_PATH } from "@/lib/google/config";
import { publicOrigin } from "@/lib/mcp/http";
import { ownerPage } from "@/lib/ownerFirst";
import { limited } from "@/lib/rateLimit";
import { isAdmin, memberForToken } from "@/lib/table";

export const dynamic = "force-dynamic";
const COOKIE = "rn_table";
const noStore = { "cache-control": "no-store" };

export const GET = guarded((req: NextRequest) => ownerPage(req, () => get(req)));
async function get(req: NextRequest): Promise<NextResponse> {
  if (!(await driveHere(req.cookies.get(COOKIE)?.value ?? null))) return NextResponse.json({ error: "Not found." }, { status: 404, headers: noStore });
  const origin = publicOrigin(req);
  const q = req.nextUrl.searchParams;
  const to = (url: string) => NextResponse.redirect(url, { status: 303, headers: noStore });
  const failed = `${origin}${cleanBack(q.get("back"))}#rn-drive=failed`;
  const token = req.cookies.get(COOKIE)?.value ?? null;
  const me = await memberForToken(token);
  if (!me) return to(`${origin}/`);
  // "See what members see": an admin's own Drive is not connected from there.
  if (req.cookies.get("rn_as_member")?.value === "1" && isAdmin(me)) return to(failed);
  if (limited(`drive-start:${me.id}`, 20, 10 * 60_000)) return to(failed);
  const out = await startDrive(token, origin, { back: q.get("back"), from: q.get("from") });
  if ("no" in out) return to(failed);
  const res = to(out.url.startsWith("/") ? `${origin}${out.url}` : out.url);
  if (out.state) res.cookies.set(DRIVE_STATE_COOKIE, out.state, { httpOnly: true, sameSite: "lax", secure: origin.startsWith("https://"), path: STATE_COOKIE_PATH, maxAge: 600 });
  return res;
}
