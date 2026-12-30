/**
 * Pods, the pure half (lib/pods/index.ts is the server's half): the stored shape, the limits, the
 * words, the closest-path levels and the sharing rule. No Node imports and no table, so lib/table.ts
 * (account purge), the pages and the tests read it as it is.
 *
 * A pod is a small named group of fractionals built around one ideal client. Any member can start
 * one (they lead it). Up to POD_MAX people; a member is in up to PODS_PER_MEMBER pods.
 *
 * Sharing. A pod-mate's contacts (name, title, company; never an email or a phone) reach another pod-mate only from the
 * sources the owner left on (What you share), minus anyone they hid. The rule is applied when a page is served, from the
 * pod as it stands then, so a removal, a no or a leave stops it at once, whatever is cached.
 *
 * Two levels (owner, Dec 23, 2026). Names: the owner agreed to that as they joined (Privacy 1.8), or, having joined before,
 * turned Names in my pods on themselves (lib/policy/agree.ts), and neither this pod nor their one switch is off (givesNames).
 * It rests on the owner's own yes alone, whoever else is in the pod. A count: how many people, never who, on a yes to a pod
 * from anyone else. That yes said "Never who", so it stays a count until they turn names on.
 *
 * Flags: RN_PODS turns pods on (off by default: nothing changes). RN_POD_REACH lets names pass (podReachOn). Off, a pod sees
 * counts only.
 */
import type { Icp } from "../tableTypes";
import { FUNCTIONS } from "../tableFields";
import { forgetIn, type TalkMore } from "../talk2";
import { LINE, MANUAL_STAGES, STAGE_WORDS, type ManualStage, type Stage } from "../pipeline";

const envOn = (name: string): boolean => /^(1|on|true|yes)$/i.test((typeof process !== "undefined" ? process.env[name] ?? "" : "").trim());
export const podsOn = (): boolean => envOn("RN_PODS");
/** May names pass now, for a member who said yes to that? */
export const podReachOn = (): boolean => podsOn() && envOn("RN_POD_REACH");

/** What a pod may see, as Privacy 1.8 and Where your data goes say it: true for a member who joined with 1.8 and for one from before. */
export const POD_SEES = "The people in your pods see the name, title and company of people you know, how well you know them, and where you know a fractional who worked there. That covers the files you upload and Google (your contacts, calendar and Gmail headers, whichever you connected when Merlin said so). Pod-mates never see an email address or phone number, and nothing leaves the pod. The name stays hidden for someone at a company in California or outside the US, and someone who asked to be removed never shows. You can turn names off at any time in Settings or your pod, say no to one pod, or hide anyone in What you share.";
/** The same, for a member who joined before 1.8: counts, unless they turn names on. */
export const POD_BEFORE = "If you joined Merlin before version 1.9 of the Privacy Policy, none of those names show unless you turn on Names in my pods yourself. A pod you said yes to sees how many people you know at each company, and where you know a fractional who worked there, never who.";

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
/** Archived cards kept: past this, the oldest archived card goes. */
export const ARCHIVE_KEEP = 500;
/** Pod targets listed at first, and added by each "Show more". */
export const TARGETS_PAGE = 60;
export const TALK_MAX = 2000;
/**
 * Messages a pod keeps. A full pod of ordinary messages (about 100 letters) is 1.1 MB on disk and 1.5 MB in memory; of the
 * longest ones it would be 10 MB, so a pod's messages also stop at 2 MB: whichever comes first, the oldest go (keepTalk).
 * Near either one the pod is told, before its first one goes (talkNearFull).
 */
export const TALK_KEEP = 5000;
export const TALK_TELL = TALK_KEEP - 100;
export const TALK_BYTES_MAX = 2_000_000;
const sizes = new WeakMap<PodTalkMessage, number>();
const utf8 = new TextEncoder();
/** What one message takes as it is stored. */
const sizeOf = (m: PodTalkMessage): number => {
  let n = sizes.get(m);
  if (n === undefined) sizes.set(m, (n = utf8.encode(JSON.stringify(m)).length + 1));
  return n;
};
const talkSize = (l: readonly PodTalkMessage[]): number => l.reduce((n, m) => n + sizeOf(m), 0);
/** The newest messages that fit, oldest first: the same list when they all do. */
export function keepTalk(l: PodTalkMessage[]): PodTalkMessage[] {
  let from = Math.max(0, l.length - TALK_KEEP);
  let size = talkSize(from ? l.slice(from) : l);
  // The one just written always stays.
  while (size > TALK_BYTES_MAX && from < l.length - 1) size -= sizeOf(l[from++]!);
  return from ? l.slice(from) : l;
}
export const talkNearFull = (l: readonly PodTalkMessage[]): boolean => l.length >= TALK_TELL || talkSize(l) >= TALK_BYTES_MAX * 0.9;

/** Messages one member can write in all their pods in a UTC day, and in any one minute: far past a busy conversation, so only a flood meets them. */
export const TALK_DAILY = 300;
export const TALK_MINUTE_MAX = 30;
export const TALK_DAY_FULL = "You can write again tomorrow.";
export const TALK_SLOW = "Slow down for a minute.";
/** What a member wrote today: how many, and the times within the last minute. Counted here, not from the messages, so taking one back never makes room. */
export interface Wrote {
  day: string;
  n: number;
  last: string[];
}
/** One more message by them now. The words to refuse it with, or null and it is counted. */
export function countTalk(st: PodStore, id: string, now: string): string | null {
  const was = st.wrote?.[id];
  const day = now.slice(0, 10);
  const n = was?.day === day ? was.n : 0;
  const last = (was?.last ?? []).filter((x) => Math.abs(Date.parse(now) - Date.parse(x)) < 60_000);
  if (n >= TALK_DAILY) return TALK_DAY_FULL;
  if (last.length >= TALK_MINUTE_MAX) return TALK_SLOW;
  st.wrote = { ...st.wrote, [id]: { day, n: n + 1, last: [...last, now] } };
  return null;
}

/** Who a member starting a pod can invite: they hold a place themselves. */
export const POD_INVITE_SAY = `Up to ${POD_MAX - 1} more people`;
export const POD_FULL = `A pod holds up to ${POD_MAX} people. This pod is full.`;
export const PODS_FULL = `You can be in up to ${PODS_PER_MEMBER} pods. Leave one to join another.`;
export const ONLY_POD = "Only your pod sees this";
export const CARDS_FULL = `The board holds up to ${CARDS_MAX} cards. Archive a card to make room.`;

/**
 * What sharing means, said as it is. `names`: the member agreed and their switch is on, so a pod-mate sees a person's name,
 * title and company. Else it is a count: how many people a member knows at a company, and nothing about who they are.
 */
export interface ShareCopy {
  ask: string;
  line: string;
  /** The box under a count question. */
  sampleLead?: string;
  sampleRest?: string;
  yes: string;
  /** Joining without it, where that needs its own words. */
  no?: string;
  how: string;
  switchLabel: string;
  saidYes: string;
  saidNo: string;
  reachNote: string;
  previewNone: string;
}
export const shareCopy = (names: boolean): ShareCopy =>
  names
    ? {
        ask: "This pod will see names of people you know",
        line: "Turn it off any time.",
        yes: "Join the pod",
        no: "Join without sharing",
        how: "Pod-mates see a name, title and company, and how well you know someone. Never an email or phone. Names stay hidden for people in California and outside the US. Hide anyone in What you share.",
        switchLabel: "Share who I know with this pod",
        saidYes: "This pod sees names of people you know.",
        saidNo: "This pod sees nobody you know.",
        reachNote: "",
        previewNone: "Nobody yet. Connect Google or upload your connections in Warm Paths.",
      }
    : {
        ask: "Show your pod how many people you know?",
        line: "Pod-mates see a number at each company, Google contacts included. They don't see who.",
        sampleLead: "3 people",
        sampleRest: "you know at one company",
        yes: "Yes, show how many",
        how: "Change it any time in What you share. A number shows only when you and the pod-mate both said yes. Who you know stays private.",
        switchLabel: "Show my pod how many people I know",
        saidYes: "Your pod sees how many people you know at each company, but not who.",
        saidNo: "Your pod sees nobody you know.",
        reachNote: "Your pod shares numbers here. Who each pod-mate knows stays private.",
        previewNone: "Nothing yet. Connect Google or upload your connections in Warm Paths.",
      };
/** To a member who said yes to a count here, and whose names show in their other pods: asked once, on the pod. */
export const NAMES_HERE = { ask: "Let this pod see who you know?", line: "They would see names, titles and companies, Google contacts included.", yes: "Show names", no: "Just show how many", kept: "Your pod still sees a number, never who." } as const;
/** The preview when the member shares with no pod: nothing leaves, and the screen says so. */
export const PREVIEW_OFF = "Nothing. Your pod sharing is off.";

/** Several pod-mates joined: one line. "Rita joined the pod", "Rita and Nell joined the pod", "Rita, Nell and 2 others joined the pod". */
export function joinedLine(firsts: readonly string[]): string {
  const xs = [...new Set(firsts.filter(Boolean))];
  if (!xs.length) return "";
  if (xs.length === 1) return `${xs[0]} joined the pod`;
  if (xs.length === 2) return `${xs[0]} and ${xs[1]} joined the pod`;
  const rest = xs.length - 2;
  return `${xs[0]}, ${xs[1]} and ${rest} ${rest === 1 ? "other" : "others"} joined the pod`;
}

export type PodLevel = "inside" | "worked" | "knows" | "two" | "none";
export const LEVEL_RANK: Record<PodLevel, number> = { inside: 0, worked: 1, knows: 2, two: 3, none: 4 };
/** The closest path, as Pod targets labels it. Worked there and Knows someone are both one step. */
export type PathLabel = "Inside" | "1 step" | "2 steps" | "No path yet";
export const pathLabel = (l: PodLevel): PathLabel => (l === "inside" ? "Inside" : l === "worked" || l === "knows" ? "1 step" : l === "two" ? "2 steps" : "No path yet");
export const WARMEST = "Warmest";
/** A pod-mate's closest path into a company, in words. */
export const LEVEL_SAY: Record<PodLevel, string> = { inside: "Inside now", worked: "Worked there", knows: "Knows someone inside", two: "2 steps away", none: "No path yet" };
/** The room beside the company for a pod-mate's name and words on one line, on a phone (px). Past it they take two lines. */
export const CLOSEST_ROOM = 200;
/** About how wide a name (16px bold) and its words (14px) run on one line. */
export const closestLine = (first: string, l: PodLevel): number => first.length * 9 + 5 + LEVEL_SAY[l].length * 7.2;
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
  /** The one switch for names, every pod at once. Only ever false: off (lib/policy/agree.ts setNames). */
  names?: false;
}
export const SHARE_DEFAULT: ShareSettings = { google: true, file: true, hidden: [] };

export interface PodMember {
  id: string;
  at: string;
  /** This pod's own answer. true: yes to a count, null: never answered, false: no, so this pod sees nothing, names included. Never read as a yes to names. */
  share: boolean | null;
  /**
   * A yes to a count (`share: true`) said "They don't see who", so it stays a count whatever they agreed to as they joined Merlin,
   * until they answer for names: true shows them here, false keeps the count and stops asking. Nothing: not asked since.
   */
  named?: boolean;
}
export interface PodInvite {
  to: string;
  by: string;
  at: string;
}
/**
 * The board's stages are the member's pipeline's (lib/pipeline.ts LINE and STAGE_WORDS), so a fractional has one
 * funnel: Suggested (the pod's own, before anyone takes the card), then Target, Sent, Replied, Meeting, Proposal, Won.
 * Lost and Not now take a card off the columns into the archived list, with that reason.
 */
export type LineStage = Exclude<Stage, ManualStage | "quiet">;
export type BoardColumn = "suggested" | LineStage;
export const BOARD_COLUMNS: { key: BoardColumn; label: string }[] = [{ key: "suggested", label: "Suggested" }, ...LINE.map((k) => ({ key: k as LineStage, label: STAGE_WORDS[k] }))];
export const isBoardColumn = (v: unknown): v is BoardColumn => BOARD_COLUMNS.some((c) => c.key === v);
export const columnLabel = (k: BoardColumn) => BOARD_COLUMNS.find((c) => c.key === k)!.label;
/** Why a card left the columns: Lost or Not now (the pipeline's own two), or plainly archived. */
export type BoardClose = ManualStage;
export const BOARD_CLOSES: { key: BoardClose; label: string }[] = MANUAL_STAGES.map((k) => ({ key: k, label: STAGE_WORDS[k] }));
export const isBoardClose = (v: unknown): v is BoardClose => (MANUAL_STAGES as readonly unknown[]).includes(v);
export const closeLabel = (why: BoardClose | undefined) => (why ? STAGE_WORDS[why] : "Archived");
/** The stages a board had before it took the pipeline's: Targets, Active and In. */
const OLD_COLUMN: Record<string, BoardColumn> = { targets: "reach", active: "sent", in: "won" };
/** A stored card's column as it reads today: an old stage maps to the pipeline's, anything unknown is a Target. */
export const columnOf = (c: { column: string }): BoardColumn => (isBoardColumn(c.column) ? c.column : OLD_COLUMN[c.column] ?? "reach");
/** Rewrite every stored card's old stage in place (on the next change to the pod). Nothing is dropped. Says how many changed. */
export function migrateBoard(p: { board: { cards: { column: string }[] } }): number {
  let n = 0;
  for (const c of p.board?.cards ?? []) {
    const k = columnOf(c);
    if (c.column !== k) {
      c.column = k;
      n++;
    }
  }
  return n;
}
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
  /** Who moved it last, so a pod-mate acting on the old stage is told who changed it. */
  moved?: { by: string; at: string };
  /** Off the board and out of the count (CARDS_MAX counts live cards only). Any pod-mate brings it back. */
  archived?: { by: string; at: string; why?: BoardClose };
}
/** The cards on the board: every card that isn't archived. Only these count against CARDS_MAX. */
export const liveCards = (p: StoredPod): BoardCard[] => p.board.cards.filter((c) => !c.archived);
export const archivedCards = (p: StoredPod): BoardCard[] => p.board.cards.filter((c) => !!c.archived);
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
  /** Where `to` had them from. The title goes from the ask once every one of these is off or gone. */
  src?: ShareSource[];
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
  /**
   * Each member's own rate for their own part in this pitch, by member id. Private: a rate is only ever served back to
   * the member who wrote it (lib/pods/index.ts myPitch). Never to a pod-mate, never in Talk, never summed.
   */
  rates?: Record<string, PitchRate>;
}
export const RATE_UNITS = ["hour", "day", "month"] as const;
export type RateUnit = (typeof RATE_UNITS)[number];
export interface PitchRate {
  amount: number;
  unit: RateUnit;
}
export const RATE_MAX = 1_000_000;
export const isRateUnit = (v: unknown): v is RateUnit => (RATE_UNITS as readonly unknown[]).includes(v);
/** "$150 an hour", "$1,200 a day", "$8,000 a month". */
export const rateSay = (r: PitchRate) => `$${r.amount.toLocaleString("en-US")} ${r.unit === "hour" ? "an" : "a"} ${r.unit}`;
export const ONLY_YOU_RATE = "Only you see your rate";
export interface PodTalkMessage extends TalkMore {
  id: string;
  by: string;
  at: string;
  text: string;
  /** The id Messages gave the note: a retry with the same id is the same note. */
  cid?: string;
  /** A company shared (its internal id, lib/shareCo.ts). `text` never names it. */
  co?: string;
  /** A pitch's notice (PodPitch.id): its words are made for each reader, so a locked company is never named. */
  pitch?: string;
}
export interface PodEvent {
  kind: "joined" | "left" | "started";
  who: string;
  at: string;
}
/** How long a pod's invite link works. */
export const LINK_DAYS = 14;
const DAY_MS = 86_400_000;
/**
 * One invite link the leader made. It works until `exp`, or until it is turned off (`off`). `used` lists who joined
 * through it, so removing one of them turns it off.
 */
export interface PodLink {
  key: string;
  by: string;
  at: string;
  exp: string;
  off?: string;
  used: string[];
}
/** The pod's membership log, for the leader only. */
export type PodLogKind = "joined" | "left" | "removed" | "invited" | "uninvited" | "linkMade" | "linkOff";
export interface PodLogEntry {
  kind: PodLogKind;
  /** The member it is about ("" for a link). */
  who: string;
  /** Who did it. */
  by: string;
  at: string;
  via?: "link" | "invite";
}
export const LOG_KEEP = 200;
export interface StoredPod {
  id: string;
  name: string;
  leader: string;
  icp: Icp | null;
  createdAt: string;
  /** The current invite link's secret ("" while the leader has none on). Every link made is in `links`. */
  link: string;
  links?: PodLink[];
  /** Members the leader removed, with when: no link lets them back, only a new invite from the leader. */
  removed?: Record<string, string>;
  log?: PodLogEntry[];
  members: PodMember[];
  invites: PodInvite[];
  board: { cards: BoardCard[]; prefs: Record<string, { filter: BoardFilter; hidden: string[] }> };
  plans: Record<string, PodPlan>;
  asks: PodAsk[];
  needs: PodNeed[];
  pitches: PodPitch[];
  talk: { messages: PodTalkMessage[]; readAt: Record<string, string> };
  /** Each member's companies the pod opened that they have looked at on Companies (public ids), so the rest count as new. */
  seenCos?: Record<string, string[]>;
  events: PodEvent[];
  version: number;
}
export interface PodStore {
  list: StoredPod[];
  share: Record<string, ShareSettings>;
  /** What each member wrote in their pods today (countTalk). */
  wrote?: Record<string, Wrote>;
}

export const newPod = (id: string, name: string, leader: string, icp: Icp | null, link: string, now: string): StoredPod => ({
  id,
  name,
  leader,
  icp,
  createdAt: now,
  link,
  links: [{ key: link, by: leader, at: now, exp: linkExp(now), used: [] }],
  removed: {},
  log: [],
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

/** When a link made at `at` stops working. */
export const linkExp = (at: string) => new Date(Date.parse(at) + LINK_DAYS * DAY_MS).toISOString();
/**
 * The pod's links. A pod stored before links were kept has one: read as made when the pod started, and as used by
 * everyone in it but the leader (who joined through it can't be told), so removing any of them turns it off.
 */
export function linksOf(p: StoredPod): PodLink[] {
  if (p.links) return p.links;
  return p.link ? [{ key: p.link, by: p.leader, at: p.createdAt, exp: linkExp(p.createdAt), used: p.members.map((m) => m.id).filter((id) => id !== p.leader) }] : [];
}
/** The same, written into the pod (on a change). */
export const keepLinks = (p: StoredPod): PodLink[] => (p.links ??= linksOf(p));
/** The leader is told a link ends this many days before it does, with the button that renews it. */
export const LINK_SOON_DAYS = 3;
export const linkEndsSoon = (until: string | null, nowMs: number) => !!until && Date.parse(until) - nowMs <= LINK_SOON_DAYS * DAY_MS;
const linkLive = (l: PodLink, nowMs: number) => !l.off && Date.parse(l.exp) > nowMs;
/** The link the leader can share now, or null when it is off or past its date. */
export const currentLink = (p: StoredPod, nowMs: number): PodLink | null => {
  const l = p.link ? linksOf(p).find((x) => x.key === p.link) : undefined;
  return l && linkLive(l, nowMs) ? l : null;
};
/** The day the leader's link ended by itself, or null: it still works, was turned off, or there is none. */
export const endedLink = (p: StoredPod, nowMs: number): string | null => {
  const l = p.link ? linksOf(p).find((x) => x.key === p.link) : undefined;
  return l && !l.off && Date.parse(l.exp) <= nowMs ? l.exp : null;
};
/**
 * Whether `who` may join through link `key`: "ok", "expired" (off, past its date, or `who` was removed from the pod:
 * no link lets a removed member back), or "unknown" (no such link).
 */
export function linkCheck(p: StoredPod, key: unknown, nowMs: number, who: string): "ok" | "expired" | "unknown" {
  const k = String(key ?? "");
  const l = k ? linksOf(p).find((x) => x.key === k) : undefined;
  if (!l) return "unknown";
  if (!linkLive(l, nowMs) || p.removed?.[who]) return "expired";
  return "ok";
}
/** An invite addressed to `who` that still stands: made after any removal. */
export const invitedNow = (p: StoredPod, who: string): boolean => {
  const out = p.removed?.[who];
  return p.invites.some((i) => i.to === who && (!out || i.at > out));
};
export const expiredLine = (leaderFirst: string) => `This invite has expired. Ask ${leaderFirst} for a new one.`;
export const NO_LINK = "That invite link doesn't work anymore. Ask for a new one.";
export function logPush(p: StoredPod, e: PodLogEntry): void {
  const log = (p.log ??= []);
  log.push(e);
  if (log.length > LOG_KEEP) p.log = log.slice(-LOG_KEEP);
}
/** Turn a link off (it stays in the list, off). The current link goes blank until the leader makes a new one. */
export function linkOff(p: StoredPod, l: PodLink, now: string): void {
  if (!l.off) l.off = now;
  if (p.link === l.key) p.link = "";
}

export const isMember = (p: StoredPod, id: string) => p.members.some((m) => m.id === id);
export const podsOf = (st: PodStore | undefined, id: string) => (st?.list ?? []).filter((p) => isMember(p, id));
export const seatsTaken = (p: StoredPod) => p.members.length + p.invites.length;
export const roomLeft = (p: StoredPod) => Math.max(0, POD_MAX - seatsTaken(p));
/** A pod's size, said the same everywhere: "1 member, 2 invited, 5 spots left". A part with none is left out, and no spots left is "full". */
export function podCountSay(o: { size: number; room: number; max?: number }): string {
  const invited = Math.max(0, (o.max ?? POD_MAX) - o.size - o.room);
  return [memberSay(o.size), invited ? `${invited} invited` : "", o.room > 0 ? `${o.room} ${plural(o.room, "spot", "spots")} left` : "full"].filter(Boolean).join(", ");
}
/** The same where there is room for the members alone (the rail): "1 member". */
export const memberSay = (n: number) => count(n, "member", "members");
/**
 * Who has a way into a company, to the member reading: "You have a way in", "1 pod-mate has a way in", "You and 2
 * pod-mates have a way in". The reader is never one of their own pod-mates.
 */
export function wayInSay(ties: readonly { mate: string; level?: PodLevel }[], me: string): string {
  const ids = new Set(ties.filter((t) => t.level !== "none").map((t) => t.mate));
  const you = ids.delete(me);
  const n = ids.size;
  if (you) return n ? `You and ${n} ${plural(n, "pod-mate", "pod-mates")} have a way in` : "You have a way in";
  return `${n} ${plural(n, "pod-mate has", "pod-mates have")} a way in`;
}
export const shareOf = (st: PodStore | undefined, id: string): ShareSettings => ({ ...SHARE_DEFAULT, ...(st?.share?.[id] ?? {}) });

/** Whose names may show to their pods now: lib/policy/agree.ts namesOut (they agreed, their switch is on, names may pass at all). */
export type NamesOut = (id: string) => boolean;

/** Whether `id` shows names to pod `p`: their own agreement, no "no" to this pod, and no yes to a count that said "not who" (PodMember.named). */
export function givesNames(p: StoredPod, id: string, out: NamesOut): boolean {
  const m = p.members.find((x) => x.id === id);
  return !!m && m.share !== false && (m.share !== true || m.named === true) && out(id);
}
/** Whether `viewer` sees names, titles and how well they are known from `owner` in pod `p`. It rests on the owner alone. */
export function namesFlow(p: StoredPod, viewer: string, owner: string, out: NamesOut): boolean {
  return isMember(p, viewer) && givesNames(p, owner, out);
}
/**
 * Whether anything of who `owner` knows reaches `viewer` in pod `p`, by name or as a count. A count passes between two who
 * both said yes to one (showing names is a yes to more). A member always sees their own. Nothing else opens them: not the
 * leader, not a plan.
 */
export function contactsFlow(p: StoredPod, viewer: string, owner: string, out: NamesOut): boolean {
  const v = p.members.find((m) => m.id === viewer);
  const o = p.members.find((m) => m.id === owner);
  if (!v || !o) return false;
  if (viewer === owner || namesFlow(p, viewer, owner, out)) return true;
  return o.share === true && (v.share === true || givesNames(p, viewer, out));
}

/**
 * The title an intro ask carries, for this reader: the one asked always reads it (they know the person). The one who asked
 * reads it only while names still pass between the two, the person isn't hidden since, and where they came from is still there
 * and on (`still`: lib/policy/agree.ts stillShares), and they may still be read about at all (`shows`: lib/pods askedShows, which
 * knows who asked to be taken off). Else "Someone".
 */
export function podAskTitle(st: PodStore | undefined, c: { b: string; podAsk?: { pod: string; ask: string; title: string } }, reader: string, out: NamesOut, still: (owner: string, src: readonly ShareSource[]) => boolean, shows: (owner: string, key: string, companyId: string) => boolean): string {
  if (!c.podAsk || reader === c.b) return c.podAsk?.title || "Someone";
  const p = st?.list.find((x) => x.id === c.podAsk!.pod);
  const ask = p?.asks.find((a) => a.id === c.podAsk!.ask);
  const key = ask?.key;
  const open = !!p && !!key && namesFlow(p, reader, c.b, out) && !shareOf(st, c.b).hidden.includes(key) && still(c.b, ask?.src ?? []) && shows(c.b, key, ask!.companyId);
  return open ? c.podAsk.title || "Someone" : "Someone";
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
/** How many companies the pod opened a member keeps as seen, newest first. */
export const SEEN_KEEP = 2000;
/** A pod's badge: the first letters of its first two words, or the first two letters ("Harbor Five" HF, "Pod" PO). */
export function podBadge(name: string): string {
  const w = name.replace(/[^\p{L}\p{N} ]+/gu, " ").trim().split(/\s+/).filter(Boolean);
  if (!w.length) return "P";
  if (w.length === 1) return w[0].slice(0, 2).toUpperCase();
  return (w[0][0] + w[1][0]).toUpperCase();
}
/** A count and its word: "1 company", "16 companies", "1,204 people". */
export const count = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${plural(n, one, many)}`;
const REACH_WHO = ["", "", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight"];
/**
 * The Network map's headline. Alone in the pod: "You reach 80 companies" (never "One of you reach"). Two or more:
 * "Three of you reach 3 times more companies" when together is at least double, else "Three of you reach 80 companies".
 */
export function reachHead(members: number, alone: number, together: number): string {
  if (members <= 1) return `You reach ${count(together, "company", "companies")}`;
  const who = `${REACH_WHO[members] ?? members.toLocaleString("en-US")} of you`;
  return alone > 0 && together >= 2 * alone ? `${who} reach ${Math.floor(together / alone)} times more companies` : `${who} reach ${count(together, "company", "companies")}`;
}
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
  // Their private rates go with them.
  for (const pt of p.pitches) if (pt.rates) pt.rates = Object.fromEntries(Object.entries(pt.rates).filter(([k]) => k !== id));
  if (p.leader === id && p.members.length) p.leader = [...p.members].sort((a, b) => a.at.localeCompare(b.at))[0].id;
  p.events.push({ kind: "left", who: id, at: now });
  if (p.events.length > 200) p.events = p.events.slice(-200);
  p.version++;
}
/**
 * The leader removes a member: they are out at once, every invite addressed to them goes, every link they joined
 * through is turned off, and they are kept as removed so no old link or code lets them back. Only a new invite the
 * leader sends them after this does.
 */
export function removeFromPod(p: StoredPod, id: string, by: string, now: string): void {
  for (const l of keepLinks(p)) if (l.used.includes(id) && !l.off) {
    linkOff(p, l, now);
    logPush(p, { kind: "linkOff", who: id, by, at: now });
  }
  p.invites = p.invites.filter((i) => i.to !== id);
  leavePod(p, id, now);
  (p.removed ??= {})[id] = now;
  logPush(p, { kind: "removed", who: id, by, at: now });
}
/** Account purge (lib/table.ts purgeMember): every trace of the member in pods, their share settings and what they wrote. */
export function podsForget(st: PodStore | undefined, id: string, now: string): void {
  if (!st) return;
  for (const p of st.list) {
    if (isMember(p, id) || p.invites.some((i) => i.to === id)) leavePod(p, id, now);
    p.talk.messages = p.talk.messages.filter((m) => m.by !== id);
    forgetIn(p.talk.messages, id);
    p.events = p.events.filter((e) => e.who !== id);
    if (p.log) p.log = p.log.filter((e) => e.who !== id && e.by !== id);
    if (p.removed) delete p.removed[id];
    for (const l of p.links ?? []) l.used = l.used.filter((x) => x !== id);
    p.board.cards = p.board.cards.filter((c) => c.by !== id);
    p.needs = p.needs.filter((n) => n.by !== id);
    p.asks = p.asks.filter((a) => a.by !== id && a.to !== id);
    p.pitches = p.pitches.filter((x) => x.by !== id);
    for (const pl of Object.values(p.plans)) pl.steps = pl.steps.filter((s) => s.owner !== id);
  }
  st.list = st.list.filter((p) => p.members.length > 0);
  delete st.share[id];
  if (st.wrote) delete st.wrote[id];
}
