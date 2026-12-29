/**
 * Which address a request came in on (RN_PROOF_DOMAINS). A member's own address (proof.theirsite.com) reaches this same server, so
 * everything that is not one of Merlin's own hosts gets the public pages and nothing else: no app, no API (middleware.ts, lib/apiGuard.ts).
 *
 * Two ways in, and the server doesn't care which: the host itself passes the member's address on (Railway's own domains), or a worker
 * in front asks Merlin's address and says which one it was for, with a key only it and Merlin have (RN_PROOF_EDGE_KEY; docs/proof-domains.md).
 * No data is read here.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { proofDomainsOn } from "./flag";

type Headed = { headers: { get(name: string): string | null }; url: string };
const bare = (h: string | null | undefined) => (h ?? "").split(",")[0].trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
const scramble = (x: string) => createHash("sha256").update(x).digest();

/** The request came through the worker in front: its key is right. */
function fromEdge(req: Headed): boolean {
  const key = process.env.RN_PROOF_EDGE_KEY?.trim() ?? "";
  const said = req.headers.get("x-merlin-key") ?? "";
  return key.length >= 24 && !!said && timingSafeEqual(scramble(said), scramble(key));
}
/** The member's own address this request is for, or null on any of Merlin's. */
export function proofHost(req: Headed): string | null {
  if (!proofDomainsOn()) return null;
  if (fromEdge(req)) return bare(req.headers.get("x-merlin-host")) || null;
  let mine = "";
  try {
    mine = bare(new URL((process.env.RN_PUBLIC_URL ?? "").trim()).hostname);
  } catch {}
  if (!mine) return null;
  const all = [bare(req.headers.get("x-forwarded-host")), bare(req.headers.get("host"))].filter(Boolean);
  if (!all.length || all.includes(mine)) return null;
  const h = all[0];
  return !h.includes(".") || /^[\d.]+$/.test(h) || h.includes("[") || /(^|\.)(railway\.app|railway\.internal|localhost)$/.test(h) ? null : h;
}
/** The reader's own address, when the worker in front says it. Null: read it as anywhere else (lib/rateLimit.ts). */
export const edgeAddress = (req: Headed): string | null => (proofDomainsOn() && fromEdge(req) ? req.headers.get("x-merlin-ip")?.trim() || null : null);
/** What the member points their address at: a name of Merlin's own, one for each member, so what is behind it can change without them. */
export const targetFor = (code: string): string | null => ((t) => (/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(t) ? `m${code}.${t}` : null))((process.env.RN_PROOF_TARGET ?? "").trim().toLowerCase());
/** Where this server says that an address reaches it. */
export const CHECK = "merlin-check";
/** The first part of the path middleware.ts gives a request on a member's own address. No member's address can be it. */
export const HOSTED = "~host";
