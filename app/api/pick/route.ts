/**
 * POST /api/pick { code }: the company a link from the member's card on Revenue Nomad opens (lib/card/pick.ts), asked by the
 * app when it opens at ?pick= (app/pickLink.ts). The member's cookie decides: { c: "<public id>" } for the member the code was
 * made for, { c: null } for anyone else, a code that ended, or one that is none, all three alike. 401 signed out, 404 with
 * RN_CARD off. It opens and changes nothing, and nothing about it is kept or logged.
 */
import type { NextRequest } from "next/server";
import { guarded } from "@/lib/apiGuard";
import { cardOn } from "@/lib/card/keys";
import { openPick } from "@/lib/card/pick";
import { bodyOf } from "@/lib/ownKeys";
import { companyInternalOf } from "@/lib/paths/ways";
import { limited } from "@/lib/rateLimit";
import { loadSeed, loadState, memberForToken } from "@/lib/table";

export const dynamic = "force-dynamic";
const say = (status: number, body: unknown) => Response.json(body, { status, headers: { "cache-control": "private, no-store" } });

export const POST = guarded(async (req: NextRequest) => {
  if (!cardOn()) return say(404, { error: "Not found." });
  const me = await memberForToken(req.cookies.get("rn_table")?.value ?? null);
  if (!me) return say(401, { error: "Sign in first." });
  if (limited(`pick:${me.id}`, 60, 60_000)) return say(429, { error: "Try again in a minute." });
  if (Number(req.headers.get("content-length") ?? 0) > 1_000) return say(200, { c: null });
  const b = (await bodyOf(req).catch(() => null)) as { code?: unknown } | null;
  const id = openPick(b?.code, me.id, Date.now());
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  return say(200, { c: id && companyInternalOf(seed, s, id) ? id : null });
});
