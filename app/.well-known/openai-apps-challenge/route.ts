/**
 * The domain check for ChatGPT's app directory: the portal shows a token, and this answers it as
 * plain text at /.well-known/openai-apps-challenge. The token is RN_OPENAI_APPS_CHALLENGE, read per
 * request, so it is set on the host without a release. Unset (or not a plain token): 404.
 */
export const dynamic = "force-dynamic";

export function GET() {
  const token = String(process.env.RN_OPENAI_APPS_CHALLENGE ?? "").trim();
  if (!/^[A-Za-z0-9._~:+/=-]{8,512}$/.test(token)) return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  return new Response(token, { status: 200, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}
