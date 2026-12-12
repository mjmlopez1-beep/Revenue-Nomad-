"use client";

/**
 * Growing through members, on the page (lib/grow.ts): the invite as a favor for one person, Invite the
 * fractionals you know, and your map. Each read is the member's own (GET /api/table?grow=...); each send
 * is the member's tap (POST grow.invite, grow.inviteMany).
 */
import type { GrowNote, KnownInvite, MapView } from "@/lib/grow";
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
export const loadGrowNote = (q: { who?: string; email?: string; name?: string; cand?: string }) =>
  get<GrowNote>({ grow: "note", ...(q.who ? { who: q.who } : {}), ...(q.cand ? { cand: q.cand } : {}), ...(q.email ? { email: q.email } : {}), ...(q.name ? { name: q.name } : {}) }, "Your invite didn't load. Try again.");

export const loadKnownInvite = () => get<KnownInvite>({ grow: "known" }, "The fractionals you know didn't load. Try again.");
export const loadGrowMap = () => get<MapView>({ grow: "map" }, "Your map didn't load. Try again.");
export const loadGrowTile = () => get<{ counts: MapCounts; words: { head: string; why?: string; fr: string; paths: string; week: string | null; layers?: string | null; line: string } }>({ grow: "tile" }, "Your map didn't load.");
export const loadGrowOffer = () => get<{ offer: boolean; n: number }>({ grow: "offer" }, "");

export const sendInvite = (a: { who?: string; email?: string; name?: string; cand?: string; how: "send" | "copy" | "linkedin" | "gmail" }) =>
  post<{ message: string; id?: string }>({ action: { type: "grow.invite", ...a } });
export const sendInvites = (ids: string[] | "all") => post<{ message: string; sent?: number; waiting?: number }>({ action: { type: "grow.inviteMany", ids } });
export const offerSeen = () => post<{ message: string }>({ action: { type: "grow.offerSeen" } });

/** Open Invite the fractionals you know from anywhere on the page (InviteKnownHost listens). */
export const INVITE_KNOWN_EVENT = "rn:invite-known";
export const openInviteKnown = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(INVITE_KNOWN_EVENT));
};

/** Asked after new contacts may have come in (the import picker closes): should Invite the fractionals you know open by itself? */
export const GROW_CHECK_EVENT = "rn:grow-check";
export const growCheck = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(GROW_CHECK_EVENT));
};
