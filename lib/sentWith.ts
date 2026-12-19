/**
 * "Sent with Merlin": one small line, with a tagged link to Merlin, at the foot of what a member sends a client
 * (owner plan, rel18): a proposal's page (src=proposal), a contract's signing page (src=contract) and a signed copy
 * (src=sign). On by default; a member on Close can turn it off in Settings, Signature (Profile.sentWithOff).
 *
 * The link carries only where it was (`ref=sent&src=<where>`): never the member, the client or the document. A
 * visit through it and a sign-up that came from it are counted for Admin Health (State.sentLinks), counts only.
 * Nothing else is sent anywhere. Pure: the signing pages and the server both read it.
 */
export const SENT_SRCS = ["proposal", "contract", "sign"] as const;
export type SentSrc = (typeof SENT_SRCS)[number];
export const SENT_WORDS = "Sent with Merlin";
/** The `ref` value of the tagged link. Root keeps it out of the invite code (tp_ref). */
export const SENT_REF = "sent";

export const cleanSentSrc = (v: unknown): SentSrc | null => (SENT_SRCS as readonly string[]).includes(String(v ?? "")) ? (v as SentSrc) : null;

/** The tagged link: Merlin's home with ?ref=sent&src=<where>. `base` "" keeps it relative (the page's own site). */
export const sentHref = (src: SentSrc, base = "") => `${String(base ?? "").replace(/\/+$/, "")}/?ref=${SENT_REF}&src=${src}`;

/** What a visit through the link left in the address, or null: ?ref=sent with a known src. */
export function sentFromUrl(search: string): SentSrc | null {
  const q = new URLSearchParams(search);
  return q.get("ref") === SENT_REF ? cleanSentSrc(q.get("src")) : null;
}

/** Admin Health's counts: visits and sign-ups through the link, by where it was. */
export interface SentLinks {
  visits: Partial<Record<SentSrc, number>>;
  joins: Partial<Record<SentSrc, number>>;
}
export function sentHealth(x: SentLinks | undefined): { visits: number; joins: number; by: { src: SentSrc; visits: number; joins: number }[] } {
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  const by = SENT_SRCS.map((src) => ({ src, visits: n(x?.visits?.[src]), joins: n(x?.joins?.[src]) }));
  return { visits: by.reduce((a, b) => a + b.visits, 0), joins: by.reduce((a, b) => a + b.joins, 0), by };
}
