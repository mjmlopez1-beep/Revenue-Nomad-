/**
 * The worker in front of members' own addresses on Cloudflare (docs/proof-domains.md). It asks Merlin for the page and says which
 * address it is for. MERLIN: https://merlin.revenuenomad.com. KEY: the same words as RN_PROOF_EDGE_KEY on Merlin (a secret).
 */
export default {
  async fetch(req, env) {
    const from = new URL(req.url);
    const headers = new Headers(req.headers);
    for (const k of ["cookie", "authorization", "x-merlin-key", "x-merlin-host", "x-merlin-ip"]) headers.delete(k);
    headers.set("x-merlin-key", env.KEY);
    headers.set("x-merlin-host", from.hostname);
    headers.set("x-merlin-ip", req.headers.get("cf-connecting-ip") ?? "");
    return fetch(new URL(from.pathname + from.search, env.MERLIN), { method: req.method, headers, body: req.body, redirect: "manual" });
  },
};
