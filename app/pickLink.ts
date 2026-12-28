/**
 * A link from the member's card on Revenue Nomad (?sig=<day>&pick=<code>, lib/card/pick.ts): asked what it opens once someone
 * is signed in, before the app reads its address. The address then names the company (?sig=&c=), as any Crystal Ball link does,
 * or the member's own Crystal Ball. Signed out it is left as it is, so Sign in and its emailed link come back to it.
 */
import { yourFeature } from "@/lib/radar/types";

export const hasPick = () => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("pick");
export const PICK_ENDED = `That link has ended or is for another member, so here is ${yourFeature}.`;
export const PICK_LATER = "That company didn't open just now. Tap its link again.";
const WAIT_MS = 8_000;

/** Null: signed out, nothing changed. Else the address is settled; `say` is the one sentence to show, when there is one. */
export async function takePick(): Promise<{ say: string | null } | null> {
  const u = new URL(window.location.href);
  const code = u.searchParams.get("pick") ?? "";
  const go = (q: string) => window.history.replaceState(window.history.state, "", u.pathname + q + u.hash);
  const r = await fetch("/api/pick", { method: "POST", cache: "no-store", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }), signal: AbortSignal.timeout(WAIT_MS) }).catch(() => null);
  if (r?.status === 401) return null;
  const c = r?.ok ? ((await r.json().catch(() => null)) as { c?: string | null } | null)?.c : undefined;
  if (c) {
    u.searchParams.delete("pick");
    u.searchParams.set("c", c);
    go(u.search);
    return { say: null };
  }
  go("?p=radar");
  return { say: c === null || r?.status === 404 ? PICK_ENDED : PICK_LATER };
}
