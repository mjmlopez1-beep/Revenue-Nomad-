/** Pods' calls to /api/pods (lib/pods). Every change is one tap's POST; reads are GETs. */
import type { PodPageView, ReachCompany, ReachResult, MateRow } from "@/lib/pods";
import type { Pic } from "@/lib/avatar";
import type { TieLabel } from "@/lib/paths/tieLabel";

export type { PodPageView, ReachCompany, ReachResult, MateRow };
export type CardView = PodPageView["board"]["cards"][number];
export type TargetView = PodPageView["targets"][number];
export type MateView = PodPageView["members"][number];

export interface PodsListView {
  max: number;
  perMember: number;
  /** Names may pass in pods now. Off: counts only. */
  reach: boolean;
  defaultName: string;
  pods: { id: string; name: string; isLeader: boolean; leader: string; size: number; room: number; members: { id: string; name: string; pic: Pic }[]; myShare: boolean | null; talkNew: number; lastAt: string }[];
  invites: { id: string; name: string; from: string; fromName: string; size: number; room: number }[];
}
export interface ShareViewData {
  /** Names may pass in pods now: their switch shows. */
  on: boolean;
  /** Their one switch for names: they agreed, and left it on. */
  names: boolean;
  reach: boolean;
  /** The member shares with at least one pod. Off: nothing leaves, and the preview is empty. */
  sharing: boolean;
  previewCounts: { company: string; n: number }[];
  google: boolean;
  file: boolean;
  counts: { google: number; file: number };
  pods: { id: string; name: string; share: boolean | null; names: boolean }[];
  hidden: { key: string; name: string; title: string; company: string }[];
  people: { key: string; name: string; title: string; company: string }[];
  preview: { key: string; name: string; title: string; company: string }[];
}
export interface MateNetwork {
  mate: string;
  first: string;
  sharing: boolean;
  reach: boolean;
  myFn: string | null;
  rows: MateRow[];
  total: number;
  industries: string[];
}
export interface FoundMember {
  id: string;
  name: string;
  title: string;
  fn: string | null;
  pic: Pic;
  state: "in" | "invited" | "free";
}
export type { TieLabel };

async function read<T>(q: string): Promise<T> {
  const r = await fetch(`/api/pods?${q}`, { headers: { accept: "application/json" }, cache: "no-store" });
  const j = (await r.json().catch(() => ({}))) as { error?: string } & T;
  if (!r.ok || j.error) throw new Error(j.error || "Merlin couldn't load that. Try again.");
  return j;
}
export const getList = () => read<{ list: PodsListView }>("").then((j) => j.list);
export interface PodAsk {
  show?: number;
  co?: string | null;
  only?: "adds" | null;
  /** The stamp of the pod on screen: the answer is { same: true } while nothing changed. */
  since?: string | null;
}
export const getPod = (id: string, o: PodAsk = {}) =>
  read<{ pod?: PodPageView; same?: boolean }>(
    `pod=${encodeURIComponent(id)}${o.show ? `&show=${o.show}` : ""}${o.co ? `&co=${encodeURIComponent(o.co)}` : ""}${o.only ? `&only=${o.only}` : ""}${o.since ? `&since=${encodeURIComponent(o.since)}` : ""}`,
  ).then((j) => (j.pod ? j.pod : null));
export const getReach = (id: string, q: string, role: string) => read<{ reach: ReachResult }>(`reach=${encodeURIComponent(id)}&q=${encodeURIComponent(q)}&role=${encodeURIComponent(role)}`).then((j) => j.reach);
export const getMate = (id: string, mate: string) => read<{ mate: MateNetwork }>(`pod=${encodeURIComponent(id)}&mate=${encodeURIComponent(mate)}`).then((j) => j.mate);
export const getShare = () => read<{ share: ShareViewData }>("share=1").then((j) => j.share);
export const findMembers = (id: string, q: string) => read<{ members: FoundMember[] }>(`pod=${encodeURIComponent(id)}&find=${encodeURIComponent(q)}`).then((j) => j.members);
export const getJoin = (id: string, link: string) => read<{ join: { id: string; name: string; leader: string; size: number; max: number; already: boolean; reach: boolean } }>(`join=${encodeURIComponent(id)}&link=${encodeURIComponent(link)}`).then((j) => j.join);

export interface ActResult {
  message: string;
  pod?: string;
  proposal?: string;
  /** The card changed under the member: nothing was applied, and `fresh` is the pod as it stands. */
  stale?: boolean;
  fresh?: PodPageView;
}
export async function act(body: Record<string, unknown>): Promise<ActResult> {
  const r = await fetch("/api/pods", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as { error?: string } & Partial<ActResult>;
  if (!r.ok || j.error) throw new Error(j.error || "That didn't go through. Try again.");
  return { message: j.message ?? "", pod: j.pod, proposal: j.proposal, stale: j.stale, fresh: j.fresh };
}
