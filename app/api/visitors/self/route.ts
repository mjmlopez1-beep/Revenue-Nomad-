import type { NextRequest } from "next/server";
import { clientAddress, limited } from "@/lib/rateLimit";
import { publicOrigin } from "@/lib/mcp/http";
import { parseOwn } from "@/lib/ownKeys";
import { bodyUpTo } from "@/lib/visitors/body";
import { BODY_MAX, askedNotTo, blockOf, cleanSelf, isBot, networkOf, publicAddress, type SelfHit } from "@/lib/visitors/core";
import { selfOn } from "@/lib/visitors/env";
import { addressKey, noteSelf, noteSelfAsked } from "@/lib/visitors/store";

export const dynamic = "force-dynamic";
const answer = (status: number) => new Response(null, { status, headers: { "cache-control": "no-store" } });

/**
 * Someone opened one of Merlin's own public pages (app/SelfLine.tsx, RN_VISITORS_SELF): POST { t, z }, the kind of page and the browser's
 * time zone, or "0" from a browser that asks not to be tracked, which is counted and nothing about it read. Only from Merlin's own
 * page. A browser with the sign-in cookie is never counted or looked up: that it is there is all that is read of it. 204 whatever
 * becomes of it. 404 while it is off.
 */
export async function POST(req: NextRequest): Promise<Response> {
  if (!selfOn()) return answer(404);
  if (req.headers.get("origin") !== publicOrigin(req)) return answer(403);
  if (req.cookies.has("rn_table") || isBot(req.headers.get("user-agent"))) return answer(204);
  const asked = () => (limited("visitors-self-asked", 600, 60_000) || noteSelfAsked(), answer(204));
  if (askedNotTo((n) => req.headers.get(n))) return asked();
  const address = clientAddress(req);
  const from = publicAddress(address);
  if (limited(`visitors:${addressKey(from ? networkOf(from) : address)}`, 30, 60_000) || limited(`visitors-block:self:${addressKey(blockOf(from ?? address))}`, 60, 60_000) || limited("visitors-self", 600, 60_000)) return answer(429);
  let hit: SelfHit | null;
  try {
    const text = await bodyUpTo(req, BODY_MAX);
    if (text === null) return answer(413);
    if (text === "0") return asked();
    hit = cleanSelf(parseOwn(text));
  } catch {
    return answer(400);
  }
  if (!hit) return answer(400);
  void noteSelf(hit, address);
  return answer(204);
}
