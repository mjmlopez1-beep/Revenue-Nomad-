/**
 * Merlin's old address. The host gives the service an address of its own (…up.railway.app), and it keeps answering after
 * Merlin moved to RN_PUBLIC_URL: health checks and callbacks from Slack and Stripe may still use it. A page opened there
 * would have its requests refused (every route compares Origin with RN_PUBLIC_URL), so:
 *  - a page asked for there is sent to the same path and query on RN_PUBLIC_URL (middleware.ts);
 *  - a tab already open there is told where to go when a request is refused (lib/apiGuard.ts).
 * Where to go is only ever RN_PUBLIC_URL, never anything the request says. Without RN_PUBLIC_URL, or with one that is not
 * https or is itself a railway.app address, nothing here does anything.
 */
type Headed = { headers: { get(name: string): string | null }; url: string };

/** A host without its port or a last dot, lower case. */
const bare = (host: string | null | undefined): string => (host ?? "").split(",")[0].trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");

/** Merlin's public address when it is one to send people to, or null. */
function publicUrl(): URL | null {
  try {
    const u = new URL((process.env.RN_PUBLIC_URL ?? "").trim());
    return u.protocol === "https:" && !/(^|\.)railway\.app$/.test(bare(u.hostname)) ? u : null;
  } catch {
    return null;
  }
}

/** The public address when this request came in on the host's own address, else null. The host is read as publicOrigin (lib/mcp/http.ts) reads it. */
export function movedTo(req: Headed): URL | null {
  const to = publicUrl();
  if (!to) return null;
  const h = req.headers;
  // Whichever header says it is there already, it stays: never a loop.
  if ([h.get("x-forwarded-host"), h.get("host")].some((x) => bare(x) === bare(to.hostname))) return null;
  const host = bare(h.get("x-forwarded-host")) || bare(h.get("host")) || bare(new URL(req.url).host);
  return host.endsWith(".up.railway.app") ? to : null;
}

/** What a route says when a request came from another site's page. */
export const NOT_FROM_MERLIN = "That request didn't come from a Merlin page. Reload the page and try again.";
export const openAt = (to: URL): string => `Open Merlin at ${to.host}, then try again.`;

/** That refusal, on the old address: the same answer, saying where Merlin is now. Any other answer is returned as it came. */
export async function sayWhereItMoved(req: unknown, r: Response): Promise<Response> {
  if (r.status !== 403) return r;
  const q = req as Partial<Headed> | null;
  if (typeof q?.headers?.get !== "function" || typeof q.url !== "string") return r;
  const to = movedTo(q as Headed);
  if (!to || !(r.headers.get("content-type") ?? "").includes("json")) return r;
  const text = await r.clone().text();
  if (!text.includes(NOT_FROM_MERLIN)) return r;
  const headers = new Headers(r.headers);
  headers.delete("content-length");
  return new Response(text.replace(NOT_FROM_MERLIN, openAt(to)), { status: r.status, headers });
}
