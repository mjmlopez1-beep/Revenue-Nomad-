import type { NextRequest } from "next/server";
import { clientAddress, limited } from "@/lib/rateLimit";
import { parseOwn } from "@/lib/ownKeys";
import { BODY_MAX, askedNotTo, cleanHit, fromHost, isBot, blockOf, networkOf, publicAddress, type Hit } from "@/lib/visitors/core";
import { visitorsOn } from "@/lib/visitors/env";
import { addressKey, noteVisit, siteByKey } from "@/lib/visitors/store";

export const dynamic = "force-dynamic";
/** Any page may read these answers: they say nothing, and carry no cookie. */
const answer = (status: number) => new Response(null, { status, headers: { "cache-control": "no-store", "access-control-allow-origin": "*" } });

/** The body as text, read up to `max` bytes and no further, whatever the request says of its length. Null: more than that. */
async function bodyUpTo(req: NextRequest, max: number): Promise<string | null> {
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  for (let r = await reader?.read(); reader && r && !r.done; r = await reader.read()) {
    size += r.value.length;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    parts.push(r.value);
  }
  return Buffer.concat(parts).toString("utf8");
}
/**
 * A page view on a member's website or a Revenue Nomad profile (lib/visitors/script.ts): POST { k, z, t } or { k, z, p }, as plain text. 204
 * whatever becomes of it, before anything is looked up. The sign-in cookie is never read. 404 with RN_VISITORS off.
 */
export async function POST(req: NextRequest): Promise<Response> {
  if (!visitorsOn()) return answer(404);
  if (askedNotTo((n) => req.headers.get(n)) || isBot(req.headers.get("user-agent"))) return answer(204);
  if (Number(req.headers.get("content-length") ?? 0) > BODY_MAX) return answer(413);
  const address = clientAddress(req);
  // One IPv6 network has more addresses than anyone can count, so it is one visitor.
  const from = publicAddress(address);
  if (limited(`visitors:${addressKey(from ? networkOf(from) : address)}`, 30, 60_000)) return answer(429);
  let hit: Hit | null;
  try {
    const text = await bodyUpTo(req, BODY_MAX);
    if (text === null) return answer(413);
    hit = cleanHit(parseOwn(text));
  } catch {
    return answer(400);
  }
  if (!hit) return answer(400);
  const site = await siteByKey(hit.key).catch(() => null);
  if (!site || !fromHost(req.headers.get("origin"), site.host)) return answer(403);
  // After the website's own check, so only views from its pages use up its minute. A browser can be made to name any page, so one
  // block of addresses has a tenth of it at most.
  if (limited(`visitors-block:${site.key}:${addressKey(blockOf(from ?? address))}`, 60, 60_000)) return answer(429);
  if (limited(`visitors-site:${site.key}`, 600, 60_000)) return answer(429);
  void noteVisit(site, hit, address);
  return answer(204);
}
