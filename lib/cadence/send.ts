/**
 * The one way a scheduled email goes out (lib/cadence/run.ts, lib/inviteMonthly.ts): never twice, whatever happens.
 *
 *   1. RN_DB_CLAIMS=leases: a key in Postgres for this member, email and slot, so of two processes one sends it. Postgres
 *      silent: the state's own mark decides, as with this off.
 *   2. The mark is kept on the member, and only once it is on the disk does anything go. A process that ends in between
 *      leaves that one unsent.
 *   3. `still` is asked again right before it goes (Google still connected, for an email that names a contact).
 *   4. lib/grow.ts sendCapped: the member's switch, closed, hidden and test accounts, 3 in 7 days. The same key at the mailer.
 *      A notice, not marketing (lib/policy): `post` sends it instead, outside the cap and the switches.
 *   5. Sent: marked so. Refused by the mailer: may be tried again (`free` says when). Never answered: it may have gone, so it
 *      stays marked. Anything else (the cap, a switch): the mark goes, as if it was never tried.
 */
import { createHash } from "crypto";
import { loadSeed, loadState, tableInternals as T, type Seed, type State } from "../table";
import { sendCapped } from "../grow";
import type { CapKind } from "../growCore";
import type { SendOutcome } from "../email";
import { claimsOn, once, unclaim } from "../db/claims";

export interface SendOnce {
  id: string;
  kind: CapKind | null;
  /** The email's name in every key: "toinvite", "crystal". */
  what: string;
  slot: string;
  mail: { subject: string; text: string; html: string };
  stopUrl?: string;
  nowMs: number;
  /** Not marked yet (or refused and due again). */
  free: (d: State) => boolean;
  mark: (d: State, at: string) => void;
  /** The member's own mark, once it is known what happened. "gone": take it off. */
  settle: (d: State, at: string, how: "sent" | "again" | "gone") => void;
  still?: (seed: Seed, s: State) => boolean;
  /** With no `kind`: sends it itself, with this key at the mailer. */
  post?: (onceKey: string) => Promise<SendOutcome>;
  /**
   * The key was taken by a process that ended, or got no answer: from `afterMs` on it is asked again under the same key at the
   * mailer, which drops a second one, until `untilMs` (inside the mailer's 24 hours). Then it is marked, never sent.
   */
  retake?: { afterMs: number; untilMs: number };
}

export async function sendOnce(o: SendOnce): Promise<boolean> {
  const key = `${createHash("sha256").update(o.id).digest("hex").slice(0, 24)}:${o.slot}`;
  if (claimsOn("leases")) {
    const mine = await once("leases", o.what, key, 45 * 86_400_000);
    if (mine !== "down" && !mine.first) {
      const age = Date.now() - mine.at;
      if (!o.retake || age < o.retake.afterMs) return false;
      if (age >= o.retake.untilMs) {
        await T.mutate((d) => void (o.free(d) && o.mark(d, new Date(mine.at).toISOString())), { durable: true });
        return false;
      }
    }
  }
  const at = new Date(o.nowMs).toISOString();
  const marked = await T.mutate(
    (d, seed): "yes" | "had" | "no" => {
      if (!o.free(d)) return "had";
      if (o.still && !o.still(seed, d)) return "no";
      o.mark(d, at);
      return "yes";
    },
    { durable: true },
  );
  if (marked !== "yes") {
    if (marked === "no" && claimsOn("leases")) await unclaim("leases", o.what, key);
    return false;
  }
  let silent = false;
  const ok = !o.still || o.still(await loadSeed(), await loadState());
  const send = async () => {
    if (o.kind) return sendCapped(o.id, o.kind, o.mail, { unsubscribeUrl: o.stopUrl, onceKey: `${o.what}:${key}`, tell: (r) => (silent = r.outcome === "error") }, o.nowMs);
    const r = await o.post!(`${o.what}:${key}`);
    silent = r.outcome === "error";
    return r.ok ? "sent" : r.outcome === "blocked" ? "gone" : "failed";
  };
  const how = ok ? await send() : "gone";
  if (how === "failed" && silent) return false;
  if (how !== "sent" && claimsOn("leases")) await unclaim("leases", o.what, key);
  await T.mutate((d) => o.settle(d, at, how === "sent" ? "sent" : how === "failed" ? "again" : "gone"));
  return how === "sent";
}
