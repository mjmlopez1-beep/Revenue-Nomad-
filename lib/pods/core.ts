/**
 * Pods, the pure half (lib/pods/index.ts is the server's half): the stored shape, the limits, the
 * words, the closest-path levels and the sharing rule. No Node imports and no table, so lib/table.ts
 * (account purge), the pages and the tests read it as it is.
 *
 * A pod is a small named group of fractionals built around one ideal client. Any member can start
 * one (they lead it). Up to POD_MAX people; a member is in up to PODS_PER_MEMBER pods.
 *
 * Sharing. A pod-mate's contacts (name, title, company; never an email or a phone) show to another
 * pod-mate only while BOTH said yes for that pod, and only from the sources the owner left on (What
 * you share), minus anyone they hid. The rule is applied when a page is served, from the pod as it
 * stands then, so a removal, a no or a leave stops it at once, whatever is cached.
 *
 * Flags: RN_PODS turns pods on (off by default: nothing changes). RN_POD_REACH lets names pass between
 * pod-mates; with it off, a pod sees counts only.
 */
import type { Icp } from "../tableTypes";
import { FUNCTIONS } from "../tableFields";

const envOn = (name: string): boolean => /^(1|on|true|yes)$/i.test((typeof process !== "undefined" ? process.env[name] ?? "" : "").trim());
export const podsOn = (): boolean => envOn("RN_PODS");
export const podReachOn = (): boolean => podsOn() && envOn("RN_POD_REACH");

export const POD_MAX = 8;
export const PODS_PER_MEMBER = 3;
export const NEEDS_PICK = 2;
export const PITCH_PICK = 4;
export const REACH_MAX = 50;
export const MAP_N = 12;
export const NAME_MAX = 80;
export const NOTE_MAX = 400;
export const STEP_MAX = 200;
export const STEPS_MAX = 20;
export const CARDS_MAX = 200;
export const TALK_MAX = 2000;
export const TALK_KEEP = 500;

export const POD_MAX_SAY = `Up to ${POD_MAX} people`;
export const POD_FULL = `A pod holds up to ${POD_MAX} people. This pod is full.`;
export const PODS_FULL = `You can be in up to ${PODS_PER_MEMBER} pods. Leave one to join another.`;
export const ONLY_POD = "Only your pod sees this";

export type PodLevel = "inside" | "worked" | "knows" | "two" | "none";
export const LEVEL_RANK: Record<PodLevel, number> = { inside: 0, worked: 1, knows: 2, two: 3, none: 4 };
/** The closest path, as Pod targets labels it. Worked there and Knows someone are both one step. */
export type PathLabel = "Inside" | "1 step" | "2 steps" | "No path yet";
export const pathLabel = (l: PodLevel): PathLabel => (l === "inside" ? "Inside" : l === "worked" || l === "knows" ? "1 step" : l === "two" ? "2 steps" : "No path yet");
export const WARMEST = "Warmest";
/** Who's closest: the columns, farthest first. */
export const CLOSEST_COLUMNS: { level: Exclude<PodLevel, "none">; label: string }[] = [
  { level: "two", label: "2 steps" },
  { level: "knows", label: "Knows someone" },
  { level: "worked", label: "Worked there" },
  { level: "inside", label: "Inside now" },
];
export const bestLevel = (ls: readonly PodLevel[]): PodLevel => ls.reduce<PodLevel>((b, l) => (LEVEL_RANK[l] < LEVEL_RANK[b] ? l : b), "none");

/** Every function a pod can ask for: every function on the platform but AI GTM and Other. */
export const NEED_FUNCTIONS: readonly string[] = FUNCTIONS.filter((f) => f !== "AI GTM" && f !== "Other");

export type ShareSource = "google" | "file";
export interface ShareSettings {
  google: boolean;
  file: boolean;
  /** Contact keys the member hid from their pods. */
  hidden: string[];
}
export const SHARE_DEFAULT: ShareSettings = { google: true, file: true, hidden: [] };

export interface PodMember {
  id: string;
  at: string;
  /** Let your pod see who you know: null until they answer. */
  share: boolean | null;
}
export interface PodInvite {
  to: string;
  by: string;
  at: string;
}
export type BoardColumn = "suggested" | "targets" | "active" | "in";
export const BOARD_COLUMNS: { key: BoardColumn; label: string }[] = [
  { key: "suggested", label: "Suggested" },
  { key: "targets", label: "Targets" },
  { key: "active", label: "Active" },
  { key: "in", label: "In" },
];
export type BoardFilter = "all" | "mine" | "helping";
export const BOARD_FILTERS: { key: BoardFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "mine", label: "Mine" },
  { key: "helping", label: "I'm helping" },
];
export interface BoardCard {
  id: string;
  companyId: string;
  column: BoardColumn;
  by: string;
  at: string;
  /** The pod-mates it is for (a need from inside: those in the picked functions). */
  for: string[];
  helping: string[];
  /** Made by a pod-mate inside the client ("<Company> needs..."). */
  fromInside?: boolean;
  fns?: string[];
  note?: string;
}
export type StepStatus = "todo" | "doing" | "done";
export const STEP_SAY: Record<StepStatus, string> = { todo: "Not started", doing: "In progress", done: "Done" };
export interface PlanStep {
  id: string;
  text: string;
  owner: string;
  status: StepStatus;
}
export interface PodPlan {
  steps: PlanStep[];
  at: string;
}
export interface PodAsk {
  id: string;
  by: string;
  to: string;
  companyId: string;
  /** The contact's key in `to`'s own contacts. */
  key: string;
  conv: string;
  at: string;
  status: "open" | "made" | "no";
}
export interface PodNeed {
  id: string;
  by: string;
  companyId: string;
  fns: string[];
  note: string;
  at: string;
}
export interface PodPitch {
  id: string;
  by: string;
  companyId: string;
  team: { id: string; seat: string; hours: number }[];
  at: string;
  proposalId?: string;
}
export interface PodTalkMessage {
  id: string;
  by: string;
  at: string;
  text: string;
}
export interface PodEvent {
  kind: "joined" | "left" | "started";
  who: string;
  at: string;
}
export interface StoredPod {
  id: string;
  name: string;
  leader: string;
  icp: Icp | null;
  createdAt: string;
  /** The join link's secret. */
  link: string;
  members: PodMember[];
  invites: PodInvite[];
  board: { cards: BoardCard[]; prefs: Record<string, { filter: BoardFilter; hidden: string[] }> };
  plans: Record<string, PodPlan>;
  asks: PodAsk[];
  needs: PodNeed[];
  pitches: PodPitch[];
  talk: { messages: PodTalkMessage[]; readAt: Record<string, string> };
  events: PodEvent[];
  version: number;
}
export interface PodStore {
  list: StoredPod[];
  share: Record<string, ShareSettings>;
}

export const newPod = (id: string, name: string, leader: string, icp: Icp | null, link: string, now: string): StoredPod => ({
  id,
  name,
  leader,
  icp,
  createdAt: now,
  link,
  members: [{ id: leader, at: now, share: null }],
  invites: [],
  board: { cards: [], prefs: {} },
  plans: {},
  asks: [],
  needs: [],
  pitches: [],
  talk: { messages: [], readAt: {} },
  events: [{ kind: "started", who: leader, at: now }],
  version: 1,
});

export const isMember = (p: StoredPod, id: string) => p.members.some((m) => m.id === id);
export const podsOf = (st: PodStore | undefined, id: string) => (st?.list ?? []).filter((p) => isMember(p, id));
export const seatsTaken = (p: StoredPod) => p.members.length + p.invites.length;
export const roomLeft = (p: StoredPod) => Math.max(0, POD_MAX - seatsTaken(p));
export const shareOf = (st: PodStore | undefined, id: string): ShareSettings => ({ ...SHARE_DEFAULT, ...(st?.share?.[id] ?? {}) });

/**
 * Whether `viewer` sees `owner`'s contacts in pod `p`: both are in it and both said yes. A member always
 * sees their own. Nothing else opens them: not the leader, not a plan.
 */
export function contactsFlow(p: StoredPod, viewer: string, owner: string): boolean {
  const v = p.members.find((m) => m.id === viewer);
  const o = p.members.find((m) => m.id === owner);
  if (!v || !o) return false;
  if (viewer === owner) return true;
  return v.share === true && o.share === true;
}

/** "51–200" reads "51 to 200"; "1,001+" reads "1,001 or more". */
export const sizeWords = (band: string): string => band.replace(/\s*[–-]\s*/, " to ").replace(/\+$/, " or more");
const andList = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
/** A pod's default name from the starter's ideal client: "SaaS and Fintech, 51 to 200 people". */
export function podNameOf(icp: Icp | null | undefined, fallback = "My pod"): string {
  const inds = (icp?.industries ?? []).filter(Boolean).slice(0, 2);
  const sizes = (icp?.employees ?? []).filter(Boolean);
  const size = sizes.length === 1 ? `${sizeWords(sizes[0])} people` : sizes.length > 1 ? `${sizeWords(sizes[0]).split(" to ")[0]} to ${sizeWords(sizes[sizes.length - 1]).split(" to ").pop()!.replace(" or more", "+")} people` : "";
  const out = [andList(inds), size].filter(Boolean).join(", ");
  return (out || fallback).slice(0, NAME_MAX);
}
/** A locked company, described and never named: "SaaS company of 51 to 200 people". */
export function describeCompany(industry: string | null | undefined, employees: string | null | undefined): string {
  const ind = industry?.trim();
  const size = employees?.trim() ? ` of ${sizeWords(employees.trim())} people` : "";
  return ind ? `${ind} company${size}` : `A company${size}`;
}
export const LOCKED_COMPANY = "This company";

export function cleanName(raw: unknown): string {
  return String(raw ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
}
export function cleanText(raw: unknown, max: number): string {
  return String(raw ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, max);
}

/** The functions a pod covers (each pod-mate's), and the ones it asks for most that nobody covers. */
export function coverageOf(fns: Record<string, string | null>, wanted: readonly string[] = ["Sales", "Marketing", "RevOps", "Customer Success", "Finance", "Product"]): { covered: { fn: string; ids: string[] }[]; gaps: string[] } {
  const by = new Map<string, string[]>();
  for (const [id, fn] of Object.entries(fns)) if (fn) by.set(fn, [...(by.get(fn) ?? []), id]);
  const covered = [...by.entries()].map(([fn, ids]) => ({ fn, ids })).sort((a, b) => NEED_FUNCTIONS.indexOf(a.fn) - NEED_FUNCTIONS.indexOf(b.fn));
  return { covered, gaps: wanted.filter((f) => !by.has(f)) };
}
export const gapLine = (fn: string) => `No ${fn} leader yet. Invite one.`;

/** Give and take: real counts from the pod's own record, by member. */
export function giveTake(p: StoredPod, id: string): { intros: number; passed: number; received: number } {
  return {
    intros: p.asks.filter((a) => a.to === id && a.status === "made").length,
    passed: p.board.cards.filter((c) => c.fromInside && c.by === id).length,
    received: p.board.cards.filter((c) => c.fromInside && c.for.includes(id)).length,
  };
}

/**
 * A smooth line from a pod-mate's avatar into a company node: a cubic bezier that leaves the avatar
 * horizontally and eases into the node, never straight segments.
 */
export function curve(x1: number, y1: number, x2: number, y2: number): string {
  // Both control points sit between the two ends on the x axis, so the line never loops or overshoots the node, however
  // close the two ends are. Callers keep the ends apart on both axes (bend), so the line is never straight.
  const dx = (x2 - x1) * 0.5;
  const r = (n: number) => Math.round(n * 10) / 10;
  return `M${r(x1)},${r(y1)} C${r(x1 + dx)},${r(y1)} ${r(x2 - dx)},${r(y2)} ${r(x2)},${r(y2)}`;
}
/** Where a line should end so it bends: at least `gap` away from the start on both axes (the end moves, never the start). */
export function bend(x1: number, y1: number, x2: number, y2: number, gap: number): { x: number; y: number } {
  const x = Math.abs(x2 - x1) < gap ? x1 + (x2 >= x1 ? gap : -gap) : x2;
  const y = Math.abs(y2 - y1) < gap ? y1 + (y2 >= y1 ? gap : -gap) : y2;
  return { x, y };
}
/** The word for a count: "company" for 1, "companies" for any other number. */
export const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
/** A count and its word: "1 company", "16 companies", "1,204 people". */
export const count = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${plural(n, one, many)}`;
/** Line thickness for 1, 2, or 3 or more of you. */
export const strokeFor = (n: number) => (n >= 3 ? 6 : n === 2 ? 4 : 2);

/** One member leaves every pod (or their account is purged): their contacts stop showing at once. */
export function leavePod(p: StoredPod, id: string, now: string): void {
  p.members = p.members.filter((m) => m.id !== id);
  p.invites = p.invites.filter((i) => i.to !== id);
  delete p.board.prefs[id];
  delete p.talk.readAt[id];
  for (const c of p.board.cards) {
    c.for = c.for.filter((x) => x !== id);
    c.helping = c.helping.filter((x) => x !== id);
  }
  for (const a of p.asks) if ((a.by === id || a.to === id) && a.status === "open") a.status = "no";
  if (p.leader === id && p.members.length) p.leader = [...p.members].sort((a, b) => a.at.localeCompare(b.at))[0].id;
  p.events.push({ kind: "left", who: id, at: now });
  if (p.events.length > 200) p.events = p.events.slice(-200);
  p.version++;
}
/** Account purge (lib/table.ts purgeMember): every trace of the member in pods, their share settings and what they wrote. */
export function podsForget(st: PodStore | undefined, id: string, now: string): void {
  if (!st) return;
  for (const p of st.list) {
    if (isMember(p, id) || p.invites.some((i) => i.to === id)) leavePod(p, id, now);
    p.talk.messages = p.talk.messages.filter((m) => m.by !== id);
    p.events = p.events.filter((e) => e.who !== id);
    p.board.cards = p.board.cards.filter((c) => c.by !== id);
    p.needs = p.needs.filter((n) => n.by !== id);
    p.asks = p.asks.filter((a) => a.by !== id && a.to !== id);
    p.pitches = p.pitches.filter((x) => x.by !== id);
    for (const pl of Object.values(p.plans)) pl.steps = pl.steps.filter((s) => s.owner !== id);
  }
  st.list = st.list.filter((p) => p.members.length > 0);
  delete st.share[id];
}
