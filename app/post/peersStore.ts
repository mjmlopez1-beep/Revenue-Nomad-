"use client";

/**
 * Peers in the page (lib/peersCore.ts PeersView): read from GET /api/table?peers=1 and shared by the
 * Peers page, the record's With a peer block and the sheets. Every peer action answers with the
 * whole view, which takes its place here, so each part redraws at once. A pass or a team changes the
 * pipeline and Messages too: those are read again after it.
 */
import { useEffect, useSyncExternalStore } from "react";
import { post, type Action, errorText } from "../ui/shared";
import type { InviteIntent, InviteTo, JoinInvite, PeerFindResult, PeerPicks, PeersHome, PeersView } from "@/lib/peersCore";
import { loadPipeline } from "./pipelineStore";

let view: PeersView | null = null;
let failed: string | null = null;
let loading: Promise<void> | null = null;
let loadedAt = 0;
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());
const STALE_MS = 60_000;

export function setPeers(v: PeersView | null | undefined) {
  if (!v) return;
  view = v;
  failed = null;
  loadedAt = Date.now();
  tell();
}

export function loadPeers(force = false): Promise<void> {
  if (loading) return loading;
  if (!force && view && Date.now() - loadedAt < STALE_MS) return Promise.resolve();
  loading = (async () => {
    try {
      const r = await fetch("/api/table?peers=1", { cache: "no-store" });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j) throw new Error(errorText(r.status, j?.error, "Peers didn't load. Try again."));
      setPeers(j as PeersView);
    } catch (e) {
      failed = e instanceof Error && e.message ? e.message : "Merlin couldn't be reached. Check your connection and try again.";
      tell();
    } finally {
      loading = null;
    }
  })();
  return loading;
}

const sub = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

export function usePeers(load = true): { view: PeersView | null; failed: string | null } {
  const v = useSyncExternalStore(sub, () => view, () => null);
  const f = useSyncExternalStore(sub, () => failed, () => null);
  useEffect(() => {
    if (load) void loadPeers();
  }, [load]);
  return { view: v, failed: f };
}

/** The page a referral or a team opens on: Referrals in the new design, Fractionals in the look before. */
export const referralsPage = (me: { ui2?: boolean; ui3?: boolean } | null | undefined): "referrals" | "peers" => (me?.ui3 && me.ui2 ? "referrals" : "peers");

/** Run a peer action. The answer's view takes the place of the one here; the pipeline is read again after a lead or a team. */
export async function peersAct(action: Action): Promise<{ ok: boolean; message: string }> {
  const r = await post<{ message?: string; peers?: PeersView }>({ action });
  if (r.error) return { ok: false, message: r.error };
  homeRead = null;
  setPeers(r.peers);
  if (["peer.answer", "peer.teamAnswer", "peer.teamLeave"].includes(action.type)) void loadPipeline(true);
  return { ok: true, message: r.message ?? "" };
}

/** Who to pass a company to, or team up with (GET ?peers=picks). */
export async function loadPicks(company: string, role: string | null, forTeam: boolean): Promise<PeerPicks | { error: string }> {
  try {
    const q = new URLSearchParams({ peers: "picks", c: company, ...(role ? { role } : {}), ...(forTeam ? { for: "team" } : {}) });
    const r = await fetch(`/api/table?${q}`, { cache: "no-store" });
    const j = await r.json().catch(() => null);
    return r.ok && j ? (j as PeerPicks) : { error: errorText(r.status, j?.error, "That didn't load. Try again.") };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}

/**
 * Home's "From your peers" (GET ?peers=home), one read for every part that mounts with the page (the two Home cards and
 * the nav's badge asked for it one after another: qa-perf PERF-2). The answer is shared while it is on its way and for
 * HOME_KEEP_MS after; a peer action (peersAct) or `fresh` asks again.
 */
const HOME_KEEP_MS = 5_000;
let homeRead: { p: Promise<PeersHome | null>; at: number } | null = null;
export function loadPeersHome(fresh = false): Promise<PeersHome | null> {
  if (!fresh && homeRead && Date.now() - homeRead.at < HOME_KEEP_MS) return homeRead.p;
  const p = (async () => {
    try {
      const r = await fetch("/api/table?peers=home", { cache: "no-store" });
      if (r.ok) return (await r.json()) as PeersHome;
    } catch {}
    return null;
  })();
  const mine = { p, at: Date.now() };
  homeRead = mine;
  // A read that failed is not kept: the next part to ask reads again.
  void p.then((h) => {
    if (!h && homeRead === mine) homeRead = null;
  });
  return p;
}

/** Where the next Community page opens: a team's space, a referral, or the Connected view of Fractionals. */
type PeersWant = { team?: string; lead?: string; view?: "connected" };
/**
 * A team or a lead to open when the Peers page draws (an email's link, Home's card). Taken once.
 * The address the app opened with is read when this file loads (the table rewrites the address
 * before the Peers page's own code arrives): ?p=peers&team= or &lead= from an email's link.
 */
let want: PeersWant | null = (() => {
  if (typeof window === "undefined") return null;
  const q = new URLSearchParams(window.location.search);
  if (q.get("p") !== "peers" && q.get("p") !== "referrals") return null;
  // The bell's "wants to connect" and Warm Paths' number open the Connected list.
  if (q.get("conn")) return { view: "connected" };
  return q.get("team") ? { team: q.get("team")! } : q.get("lead") ? { lead: q.get("lead")! } : null;
})();
let wants = 0;
export const openPeersAt = (w: PeersWant | null) => {
  want = w;
  wants++;
  tell();
};
/** Counts up each time a place is asked for, so a page already on screen goes there too. */
export const useWants = () => useSyncExternalStore(sub, () => wants, () => 0);
export const takePeersWant = () => {
  const w = want;
  want = null;
  return w;
};

/**
 * Peers' badge in the sidebar: leads passed to the member and team-up asks waiting on them. Read
 * from Home's small answer once, a moment after the app paints, then from the Peers view whenever
 * it is here.
 */
export const usePeersNew = (): number => usePeersWaiting() ?? 0;
/** Referrals waiting for the member's answer in the full view: referrals to take or leave, and team-ups to join or not. */
export const peersWaiting = (v: Pick<PeersView, "inbox" | "teams">): number => v.inbox.filter((l) => l.status === "new").length + v.teams.filter((t) => !t.invited && t.status === "invited").length;
let homeWaiting: number | null = null;
/** The same count, or null until it is known: the menu's badge and the Referrals tab both read it (ui3/Shell.tsx), so they always agree. */
export function usePeersWaiting(): number | null {
  const v = useSyncExternalStore(sub, () => view, () => null);
  const home = useSyncExternalStore(sub, () => homeWaiting, () => null);
  useEffect(() => {
    if (homeWaiting !== null) return;
    const t = setTimeout(() => {
      void loadPeersHome().then((h) => {
        if (!h) return;
        homeWaiting = h.leads.filter((l) => l.side === "to-you").length + h.teams.length;
        tell();
      });
    }, 2500);
    return () => clearTimeout(t);
  }, []);
  return v ? peersWaiting(v) : home;
}

/** A search in the Team up or Refer it sheet (GET ?peers=find): members, and fractionals not on Merlin yet, at most FIND_MAX. */
export async function findPeers(company: string, q: string, intent: InviteIntent, role: string | null): Promise<PeerFindResult | { error: string }> {
  try {
    const p = new URLSearchParams({ peers: "find", c: company, q, for: intent, ...(role ? { role } : {}) });
    const r = await fetch(`/api/table?${p}`, { cache: "no-store" });
    const j = await r.json().catch(() => null);
    return r.ok && j ? (j as PeerFindResult) : { error: errorText(r.status, j?.error, "That search didn't load. Try again.") };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}

/** Home's invite search (GET ?peers=join): any fractional by name, on Merlin or not yet. */
export async function findToInvite(q: string): Promise<PeerFindResult | { error: string }> {
  try {
    const r = await fetch(`/api/table?${new URLSearchParams({ peers: "join", q })}`, { cache: "no-store" });
    const j = await r.json().catch(() => null);
    return r.ok && j ? (j as PeerFindResult) : { error: errorText(r.status, j?.error, "That search didn't load. Try again.") };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}

/** One fractional from Home's invite search, ready to invite (GET ?peers=joinTo). */
export async function loadJoinInvite(who: string): Promise<JoinInvite | { error: string }> {
  try {
    const r = await fetch(`/api/table?${new URLSearchParams({ peers: "joinTo", who })}`, { cache: "no-store" });
    const j = await r.json().catch(() => null);
    return r.ok && j ? (j as JoinInvite) : { error: errorText(r.status, j?.error, "That fractional can't be invited from here.") };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}

/** What the invite step needs for one fractional not on Merlin yet (GET ?peers=invite). */
export async function loadInviteTo(company: string, who: string, intent: InviteIntent, role: string | null): Promise<InviteTo | { error: string }> {
  try {
    const p = new URLSearchParams({ peers: "invite", c: company, who, for: intent, ...(role ? { role } : {}) });
    const r = await fetch(`/api/table?${p}`, { cache: "no-store" });
    const j = await r.json().catch(() => null);
    return r.ok && j ? (j as InviteTo) : { error: errorText(r.status, j?.error, "That fractional can't be invited from here.") };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}
