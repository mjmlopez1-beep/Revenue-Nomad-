import type { NextRequest } from "next/server";
import { clientAddress, limited } from "@/lib/rateLimit";
import { parseOwn } from "@/lib/ownKeys";
import { BODY_MAX, askedNotTo, cleanHit, fromHost, isBot, type Hit } from "@/lib/visitors/core";
import { visitorsOn } from "@/lib/visitors/env";
import { addressKey, noteVisit, siteByKey } from "@/lib/visitors/store";

export const dynamic = "force-dynamic";
/** Any page may read these answers: they say nothing, and carry no cookie. */
const answer = (status: number) => new Response(null, { status, headers: { "cache-control": "no-store", "access-control-allow-origin": "*" } });

/**
 * A page view on a member's website or a Revenue Nomad profile (lib/visitors/script.ts): POST { k, z, t } or { k, z, p }, as plain text. 204
 * whatever becomes of it, before anything is looked up. The sign-in cookie is never read. 404 with RN_VISITORS off.
 */
export async function POST(req: NextRequest): Promise<Response> {
  if (!visitorsOn()) return answer(404);
  if (askedNotTo((n) => req.headers.get(n)) || isBot(req.headers.get("user-agent"))) return answer(204);
  if (Number(req.headers.get("content-length") ?? 0) > BODY_MAX) return answer(413);
  const address = clientAddress(req);
  if (limited(`visitors:${addressKey(address)}`, 30, 60_000)) return answer(429);
  let hit: Hit | null;
  try {
    const text = await req.text();
    if (text.length > BODY_MAX) return answer(413);
    hit = cleanHit(parseOwn(text));
  } catch {
    return answer(400);
  }
  if (!hit) return answer(400);
  // By what the caller sent, so a made-up key can use up only its own.
  if (limited(`visitors-site:${hit.key}`, 600, 60_000)) return answer(429);
  const site = await siteByKey(hit.key).catch(() => null);
  if (!site || !fromHost(req.headers.get("origin"), site.host)) return answer(403);
  void noteVisit(site, hit, address);
  return answer(204);
}
