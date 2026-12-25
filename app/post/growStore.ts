"use client";

/**
 * Growing through members, on the page (lib/grow.ts): the invite as a favor for one person, Invite the
 * fractionals you know, and your map. Each read is the member's own (GET /api/table?grow=...); each send
 * is the member's tap (POST grow.invite, grow.inviteMany).
 */
import type { GrowNote, KnownInvite, MapCard, MapView } from "@/lib/grow";
import type { MemberSeen } from "@/lib/growMine";
import type { MapCounts } from "@/lib/growCore";
import { errorText, post } from "../ui/shared";

async function get<T>(q: Record<string, string>, fallback: string): Promise<T | { error: string }> {
  try {
    const r = await fetch(`/api/table?${new URLSearchParams(q)}`, { cache: "no-store" });
    const j = await r.json().catch(() => null);
    return r.ok && j ? (j as T) : { error: errorText(r.status, j?.error, fallback) };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}

/** The favor note for one fractional from Home's search (`who`) or a typed address (`email`). */
export const loadGrowNote = (q: { who?: string; email?: string; name?: string; cand?: string; kc?: string }) =>
  get<GrowNote>({ grow: "note", ...(q.who ? { who: q.who } : {}), ...(q.cand ? { cand: q.cand } : {}), ...(q.kc ? { kc: q.kc } : {}), ...(q.email ? { email: q.email } : {}), ...(q.name ? { name: q.name } : {}) }, "Your invite didn't load. Try again.");

/** Invite the fractionals you know (lib/grow.ts knownInvite). `q`: the member's typed name or email narrows the list. */
export const loadKnownInvite = (o: { q?: string; limit?: number; pick?: string; monthly?: boolean } = {}) =>
  get<KnownInvite>({ grow: "known", ...(o.q ? { q: o.q } : {}), ...(o.limit ? { limit: String(o.limit) } : {}), ...(o.pick ? { pick: o.pick } : {}), ...(o.monthly ? { via: "monthly" } : {}) }, "The fractionals you know didn't load. Try again.");
/**
 * Warm Paths' count as its page last read it (the map's counts.paths): the sidebar badge follows it, so the badge and the
 * page body are one number from one read (data audit 2026-12-12: the badge read 1 while the page said "No warm paths yet").
 */
let mapPathsNow: number | null = null;
const mapPathsSubs = new Set<() => void>();
export const mapPaths = {
  get: () => mapPathsNow,
  sub: (f: () => void) => (mapPathsSubs.add(f), () => void mapPathsSubs.delete(f)),
};
/** Companies to go after now as Warm paths' page last read them (RN_WARM2): the sidebar badge says the same number. */
let warmNowN: number | null = null;
export const warmNow = {
  get: () => warmNowN,
  put: (n: number) => void (warmNowN !== n && ((warmNowN = n), mapPathsSubs.forEach((f) => f()))),
};
export const loadGrowMap = () =>
  get<MapView>({ grow: "map" }, "Your map didn't load. Try again.").then((r) => {
    if (!("error" in r) && r.counts && mapPathsNow !== r.counts.paths) (mapPathsNow = r.counts.paths), mapPathsSubs.forEach((f) => f());
    return r;
  });
export const loadGrowTile = () => get<{ counts: MapCounts; words: { head: string; why?: string; fr: string; paths: string; week: string | null; layers?: string | null; line: string }; card: MapCard }>({ grow: "tile" }, "Your map didn't load.");
export const loadGrowOffer = () => get<{ offer: boolean; n: number }>({ grow: "offer" }, "");

export const sendInvite = (a: { who?: string; email?: string; name?: string; cand?: string; kc?: string; how: "send" | "copy" | "linkedin" | "gmail"; note?: string; share?: boolean; monthly?: boolean }) =>
  post<{ message: string; id?: string; sent?: number; waiting?: number; bonus?: number; saved?: boolean; earned?: number; /** The address was typed: "Wrong email?" can correct it. */ fix?: true; /** They are on Merlin already: nothing went, and Connect is offered. */ member?: MemberSeen }>({ action: { type: "grow.invite", ...a } });
/** `mails`: the address the member picked for someone with several, by id. `monthly`: from the monthly email's button (lib/inviteMonthly.ts), so Admin can count what came from it. */
export const sendInvites = (ids: string[] | "all", mails: Record<string, string> = {}, monthly = false) =>
  post<{ message: string; sent?: number; waiting?: number; noAddress?: number; bonus?: number; members?: MemberSeen[] }>({ action: { type: "grow.inviteMany", ids, ...(Object.keys(mails).length ? { mails } : {}), ...(monthly ? { monthly: true } : {}) } });
export const offerSeen = () => post<{ message: string }>({ action: { type: "grow.offerSeen" } });

/** Open Invite the fractionals you know from anywhere on the page (InviteKnownHost listens), with these people ticked (Home's "Build your network"). */
export const INVITE_KNOWN_EVENT = "rn:invite-known";
export const openInviteKnown = (ticked?: string[] | unknown) => {
  // A click handler passes its event here: only a list of ids ticks anyone.
  const ids = Array.isArray(ticked) ? ticked.filter((x): x is string => typeof x === "string") : [];
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(INVITE_KNOWN_EVENT, { detail: { ticked: ids } }));
};

/** Asked after new contacts may have come in (the import picker closes): should Invite the fractionals you know open by itself? */
export const GROW_CHECK_EVENT = "rn:grow-check";
export const growCheck = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(GROW_CHECK_EVENT));
};
/** Connect with a member, on Merlin only (lib/grow.ts connectAct): a request they answer on Home. No message, and nobody is emailed. */
export const connectMember = (id: string) => post<{ message: string; connect?: "asked" | "connected" }>({ action: { type: "grow.connect", member: id } });
/** "Not now" on someone's request. */
export const connectNotNow = (id: string) => post<{ message: string }>({ action: { type: "grow.connectNo", member: id } });
/** "Wrong email?": the invite again, to the right address. */
export const fixInvite = (id: string, email: string) => post<{ message: string; id?: string; waiting?: number; fixed?: "corrected" | "review"; member?: MemberSeen }>({ action: { type: "grow.fix", id, email } });
