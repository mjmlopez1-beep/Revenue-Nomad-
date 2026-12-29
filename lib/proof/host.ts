/**
 * Which address a request came in on (RN_PROOF_DOMAINS). A member's own address (proof.theirsite.com) reaches this same server, so
 * everything that is not one of Merlin's own hosts gets the public pages and nothing else: no app, no API (middleware.ts, lib/apiGuard.ts).
 *
 * Cloudflare holds the addresses, and a worker there asks Merlin's own address and says which one it was for and who asked, with a key only
 * the two have (RN_PROOF_EDGE_KEY; docs/proof-worker.js). The same two headers without that key are read by nothing.
 * No data is read here.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { proofDomainsOn } from "./flag";

type Headed = { headers: { get(name: string): string | null } };
const bare = (h: string | null | undefined) => (h ?? "").split(",")[0].trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
const scramble = (x: string) => createHash("sha256").update(x).digest();

/** The request came through the worker in front: its key is right. */
function fromEdge(req: Headed): boolean {
  const key = process.env.RN_PROOF_EDGE_KEY?.trim() ?? "";
  const said = req.headers.get("x-merlin-key") ?? "";
  return key.length >= 24 && !!said && timingSafeEqual(scramble(said), scramble(key));
}
/** The member's own address this request is for, or null on Merlin's own. Without the key nothing in a request can say so. */
export const proofHost = (req: Headed): string | null => (proofDomainsOn() && fromEdge(req) ? bare(req.headers.get("x-merlin-host")) || "none" : null);
/** The reader's own address behind the worker (lib/rateLimit.ts). "unknown": it came through there and didn't say. Null: not through there. */
export function edgeAddress(req: Headed): string | null {
  if (!proofDomainsOn() || !fromEdge(req)) return null;
  const ip = req.headers.get("x-merlin-ip")?.trim() ?? "";
  return isIP(ip) ? ip : "unknown";
}
/** What the member points their address at: a name of Merlin's own, one for each member, so what is behind it can change without them. */
export const targetFor = (code: string): string | null => ((t) => (/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(t) ? `m${code}.${t}` : null))((process.env.RN_PROOF_TARGET ?? "").trim().toLowerCase());
/** Where this server says that an address reaches it. */
export const CHECK = "merlin-check";
/** The first part of the path middleware.ts gives a request on a member's own address. No member's address can be it. */
export const HOSTED = "~host";
