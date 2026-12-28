/**
 * POST /api/v1/integrations/members/card { email }, with X-API-Key: the card Revenue Nomad's server shows its signed-in
 * operator on their Overview page (lib/card, RN_CARD, off by default: 404). Server to server: no cookie is read and no
 * other site's page may call it.
 *
 *   200  the card (member: true) or not a member (member: false)
 *   400  no address, or not one         401  no key, or a wrong one
 *   429  too many on this key, with Retry-After in seconds
 *   503  Merlin can't answer now, with Retry-After in seconds
 *
 * The test key (RN_CARD_TEST_KEY) is answered from made-up samples before anything that reads a member is loaded. The key,
 * the address and the answer are never logged.
 */
import type { NextRequest } from "next/server";
import { cardOn, keyKind, takeTurn } from "@/lib/card/keys";
import { sampleFor } from "@/lib/card/samples";
import { publicBase } from "@/lib/links";
import { parseOwn } from "@/lib/ownKeys";

export const dynamic = "force-dynamic";

const BODY_MAX_BYTES = 2_000;
/** The partner stops waiting after 3 seconds. Past this Merlin says "not now", and the answer being worked out is ready sooner next time. */
const ANSWER_MS = 2_500;
/** No answer comes sooner, so a quick "not a member" says nothing by its speed. */
const LEAST_MS = 250;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const say = (status: number, body: unknown, retryAfter?: number) =>
  Response.json(body, { status, headers: { "cache-control": "private, no-store", ...(retryAfter ? { "retry-after": String(retryAfter) } : {}) } });
const not = (status: number, error: string, retryAfter?: number) => say(status, { error }, retryAfter);
const NOT_NOW = "Merlin can't answer right now.";

/** The address asked about, or null. */
async function addressOf(req: NextRequest): Promise<string | null> {
  if (Number(req.headers.get("content-length") ?? 0) > BODY_MAX_BYTES) return null;
  const text = await req.text().catch(() => "");
  if (text.length > BODY_MAX_BYTES) return null;
  let b: { email?: unknown } | null = null;
  try {
    b = parseOwn(text) as { email?: unknown } | null;
  } catch {
    return null;
  }
  const v = b && typeof b === "object" && !Array.isArray(b) && typeof b.email === "string" ? b.email.trim() : "";
  return v.length <= 254 && EMAIL.test(v) ? v : null;
}

export async function POST(req: NextRequest): Promise<Response> {
  if (!cardOn()) return not(404, "Not found.");
  const kind = keyKind(req.headers.get("x-api-key"));
  if (!kind) return not(401, "The key is missing or wrong.");
  const wait = takeTurn(kind);
  if (wait) return not(429, "Too many requests.", wait);
  const t0 = Date.now();
  const address = await addressOf(req);
  if (!address) return not(400, "Send one email address.");
  const base = publicBase();
  if (!base) return not(503, NOT_NOW, 60);
  if (kind === "test") {
    const x = sampleFor(address, base, t0);
    return x.status === 200 ? say(200, x.card) : not(x.status, x.status === 429 ? "Too many requests." : NOT_NOW, x.retryAfter);
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const [card] = await Promise.all([
      Promise.race([
        import("@/lib/card").then((m) => m.cardFor(address, base)),
        new Promise<null>((done) => (timer = setTimeout(() => done(null), ANSWER_MS))),
      ]),
      new Promise((done) => setTimeout(done, LEAST_MS)),
    ]);
    return card ? say(200, card) : not(503, NOT_NOW, 60);
  } catch (e) {
    // Its kind alone: what an error says may hold an address or a company.
    console.error(`card: not answered (${e instanceof Error ? e.name : "error"})`);
    return not(503, NOT_NOW, 60);
  } finally {
    clearTimeout(timer);
  }
}
