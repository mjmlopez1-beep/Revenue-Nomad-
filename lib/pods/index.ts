/**
 * Pods, the server's half (lib/pods/core.ts has the stored shape, the limits and the rules).
 *
 *   podsList(token)             Your pods, invites waiting, the start screen's default name
 *   podView(token, id)          one pod's page: who is in it, For you, who covers what, Pod targets with each
 *                               pod-mate's closest path, the board, plans, Talk, Give and take and the map's numbers
 *   reachView(token, id, q, r)  Our reach: the people pod-mates know at companies, by company or by role or title
 *   mateView(token, id, mate)   Explore a pod-mate's network: their companies and seats that fit the viewer
 *   shareView(token)            What you share: each source's switch, a preview and the people hidden
 *   memberSearch(token, q)      Invite by name
 *   podAct(token, op)           every change, each by the member's own tap
 *   podThreads / podTalk        the pod's thread in Messages (under Teams)
 *
 * Privacy (owner spec, Dec 2026). A pod-mate's contacts reach another pod-mate only from the sources the owner left on,
 * never anyone they hid, never anyone who opted out, and never an email or a phone. Names, titles and how well someone is
 * known pass once the owner said yes to that (namesFlow, lib/policy/agree.ts), with RN_POD_REACH on.
 * Before that a count passes between two who both said yes in that pod. Names of people in California or outside the US
 * stay hidden as they are everywhere else. A locked company stays described, never named: a pod-mate's path opens
 * nothing for anyone else. The rules are applied as each page is served, from the pod as it stands then.
 *
 * The heavy part (each pod-mate's contacts and seats by company) is built off the request's hot path in slices
 * (giveWay) and kept per pod, keyed by the pod's version and the state's.
 */
import { formerLine } from "../formerName";
import { goingNow } from "../seatNow";
import { createHash, randomBytes } from "crypto";
import { MENTION, pushInbox } from "../inbox";
import { moreFor, namedIn, repliesIn, rootOf } from "../talk2";
import { ActionError, loadSeed, loadState, memberByToken, msg2For, stateVersion, tableInternals as T, type Member, type Seed, type State } from "../table";
import { giveWay } from "../stateCopy";
import { comm3On } from "../ui3";
import { contactsReady, filesContactsReady, type contactsOf } from "../paths";
import { contactEvidence, tieLabelOf, tieRank, type TieLabel } from "../paths/tieLabel";
import { neverWhy } from "../clay/rules";
import { crystalFits } from "../idealClient";
import { HIDDEN_COMPANY, functionOf } from "../tableFields";
import { ownTitle } from "../memberName";
import { nameKey } from "../personName";
import { hostOf } from "../companyDirectory";
import { picFor, photoShows } from "../pictureCore";
import type { Pic } from "../avatar";
import type { ConversationRec, Icp } from "../tableTypes";
import { NOT_TAKING } from "../messages";
import { SHARED_SAY, shareable, sharedCo, sharedSay } from "../shareCo";
import { STAGE_WORDS, entryAt } from "../pipeline";
import { agreementOf, coverGoogle, googleCovered, namesLive, namesOut, setNames } from "../policy/agree";
import { NAMES_SWITCH } from "../policy/words";
import { removalKeys } from "../personName";
import type { StoredConversation } from "../messageState";
import {
  ARCHIVE_KEEP, CARDS_FULL, CARDS_MAX, countTalk, keepTalk, LEVEL_RANK, LOCKED_COMPANY, NEED_FUNCTIONS, NEEDS_PICK, NOTE_MAX, PITCH_PICK, POD_FULL, POD_MAX, PODS_FULL, PODS_PER_MEMBER, REACH_MAX,
  SEEN_KEEP, STEP_MAX, STEPS_MAX, TALK_MAX, talkNearFull, TARGETS_PAGE,
  archivedCards, cleanName, cleanText, closeLabel, columnLabel, columnOf, contactsFlow, NAMES_HERE, coverageOf, describeCompany, givesNames, giveTake, isBoardClose, isBoardColumn, isMember, joinedLine, leavePod, liveCards, migrateBoard, namesFlow,
  newPod, pathLabel, podNameOf, podsOf, podsOn, roomLeft, shareCopy, shareOf,
  isRateUnit, RATE_MAX, LINK_DAYS, NO_LINK, currentLink, endedLink, podCountSay, expiredLine, invitedNow, keepLinks, linkCheck, linkExp, linkOff, logPush, removeFromPod,
  type PodLogEntry, type PitchRate, type BoardCard, type BoardClose, type BoardColumn, type BoardFilter, type NamesOut, type PathLabel, type PodLevel, type PodPitch, type PodStore, type PodTalkMessage, type ShareSettings, type ShareSource, type StepStatus, type StoredPod,
} from "./core";

const SIGNED_OUT = "You're signed out. Sign in again.";
const GONE = "That pod isn't there anymore.";
/**
 * Not a member of that pod (never was, left, or was removed), or a link that doesn't let them in: app/api/pods answers
 * 403. The same words whether the pod exists or not.
 */
export class PodDenied extends ActionError {}
const DAY = 86_400_000;
const newId = (p: string) => `${p}${randomBytes(9).toString("base64url")}`;
type Graph = ReturnType<typeof T.graph>;

/** May names pass between pod-mates now. */
export const namesOn = (): boolean => namesLive();

/* ---------- the raw reach, per pod ---------- */

interface RawContact {
  key: string;
  /** Every key this person has had, whichever source led them: hidden or set aside under one is under all. */
  keys: string[];
  name: string;
  nameKey: string | null;
  title: string | null;
  companyId: string;
  src: ShareSource[];
  /** The contact is a member on Merlin: the companies where they hold or held a seat (2 steps). */
  member: string | null;
  label: TieLabel;
}
interface Known {
  /** Their contacts at companies, by company. */
  byCo: Map<string, RawContact[]>;
  /** Their contacts who are members with seats: company -> contact keys. */
  twoBy: Map<string, RawContact[]>;
}
interface RawMate {
  id: string;
  /** Companies where the member holds (inside) or held (worked) a seat. */
  seats: Map<string, "inside" | "worked">;
  /** Everyone they know. */
  all: Known;
  /** With their Google switch off, or Google not in what they agreed to, all a pod-mate may read: nothing from Google, not even a title or how warm it is. */
  files: Known;
}
interface RawPod {
  key: string;
  mates: Map<string, RawMate>;
}
const cache = new Map<string, RawPod>();
const building = new Map<string, Promise<RawPod>>();

const srcOf = (src: readonly string[]): ShareSource[] => {
  const out: ShareSource[] = [];
  if (src.includes("google")) out.push("google");
  if (src.includes("linkedin") || src.includes("csv")) out.push("file");
  return out;
};

/** Every key a person has, and their name at their company, so someone hidden stays hidden whichever source has them later. */
const keysOf = (c: { key: string; aliases?: string[]; nameKey?: string | null; companyId?: string | null }) => [c.key, ...(c.aliases ?? []), ...(c.nameKey && c.companyId ? [`n:${c.nameKey}|${c.companyId}`] : [])];

function seatsOf(g: Graph, s: State, id: string): Map<string, "inside" | "worked"> {
  const out = new Map<string, "inside" | "worked">();
  for (const seat of T.memberSeatIds(g, s, id)) {
    const e = g.engagements.get(seat);
    if (!e) continue;
    const active = goingNow(T.live(e, s, "status"), T.live(e, s, "start"), T.live(e, s, "end"));
    if (active) out.set(e.companyId, "inside");
    else if (!out.has(e.companyId)) out.set(e.companyId, "worked");
  }
  return out;
}

/** A member on Merlin a pod may count a path through: on Merlin, not hiding, not closed. */
function memberShows(s: State, idx: ReturnType<typeof T.memberIndex>, id: string): boolean {
  if (!idx.byId.has(id) || idx.test.has(id)) return false;
  const p = s.profiles[id];
  if (p && (p.fractionals === false || p.partnersOff)) return false;
  return !(s.namesHidden ?? []).includes(id);
}

/** A member someone blocked (in Messages) can't invite them to a pod, and what they write in Talk doesn't show to that someone. */
const blockedBy = (s: State, owner: string, other: string): boolean => (s.blocks?.[owner] ?? []).includes(other);
/** What was said in the member's pods, newest first, each with the words this reader sees: the new Messages' Find (RN_MSG2). A pitch notice is Merlin's own line, so it is left out. */
export function* podSaid(seed: Seed, s: State, me: Member): Generator<{ m: PodTalkMessage; text: string; pod: string; name: string }> {
  const say = new Map<string, string>();
  const words = (co: string) => (say.has(co) ? say : say.set(co, sharedSay(sharedCo(seed, s, me, co)))).get(co)!;
  for (const p of podsOf(s.pods, me.id)) {
    const all = talkFor(s, p, me.id);
    const name = nameOf({ seed, s, me }, p);
    for (let i = all.length - 1; i >= 0; i--) {
      const m = all[i]!;
      if (!m.pitch && !/^I started a pod proposal for /.test(m.text)) yield { m, text: m.co ? words(m.co) : m.text, pod: p.id, name };
    }
  }
}
/** Its name as they read it, and when they last read it. */
export const podNamed = (seed: Seed, s: State, me: Member, id: string): { name: string; readAt?: string } | null => {
  const p = podsOf(s.pods, me.id).find((x) => x.id === id);
  return p ? { name: nameOf({ seed, s, me }, p), readAt: p.talk.readAt[me.id] } : null;
};
/** A pod of the member's and what is said in it, as they read it. */
export const podTalkOf = (s: State, me: string, id: string): PodTalkMessage[] | null => {
  const p = podsOf(s.pods, me).find((x) => x.id === id);
  return p ? talkFor(s, p, me) : null;
};
/** A pod's Talk as `viewer` reads it. A pitch notice stays: Merlin words it, and it carries the viewer's own part in the pitch. */
function talkFor(s: State, p: StoredPod, viewer: string): PodTalkMessage[] {
  if (!s.blocks?.[viewer]?.length) return p.talk.messages;
  return p.talk.messages.filter((m) => !!m.pitch || !blockedBy(s, viewer, m.by));
}

async function knownFrom(s: State, g: Graph, idx: ReturnType<typeof T.memberIndex>, m: Member, nowMs: number, read: () => Promise<ReturnType<typeof contactsOf>["contacts"]>): Promise<Known> {
  const out: Known = { byCo: new Map(), twoBy: new Map() };
  let contacts: ReturnType<typeof contactsOf>["contacts"] = [];
  try {
    contacts = await read();
  } catch (e) {
    if (process.env.PODS_DEBUG) console.error("pods: contacts failed", e);
  }
  const away = new Set<string>(((s as State & { paths?: Record<string, { away?: string[] }> }).paths?.[m.id]?.away ?? []) as string[]);
  let n = 0;
  for (const c of contacts) {
    if (++n % 500 === 0) await giveWay(20);
    const keys = keysOf(c);
    if (keys.some((k) => away.has(k))) continue;
    const src = srcOf(c.src);
    if (!src.length) continue;
    const label = tieLabelOf(contactEvidence(c), nowMs);
    const rc: RawContact = { key: c.key, keys, name: c.name, nameKey: c.nameKey, title: c.title, companyId: c.companyId ?? "", src, member: c.member && c.member !== m.id ? c.member : null, label };
    if (c.companyId && g.companies.has(c.companyId)) out.byCo.set(c.companyId, [...(out.byCo.get(c.companyId) ?? []), rc]);
    if (rc.member && memberShows(s, idx, rc.member))
      for (const co of seatsOf(g, s, rc.member).keys()) out.twoBy.set(co, [...(out.twoBy.get(co) ?? []), rc]);
  }
  return out;
}

async function buildRaw(seed: Seed, s: State, p: StoredPod, key: string, nowMs: number): Promise<RawPod> {
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const mates = new Map<string, RawMate>();
  for (const pm of p.members) {
    await giveWay(20);
    const m = idx.byId.get(pm.id);
    if (!m) continue;
    const all = await knownFrom(s, g, idx, m, nowMs, async () => (await contactsReady(seed, s, m, nowMs)).contacts);
    const files = shareOf(s.pods, m.id).google && (!agreementOf(s, m.id) || googleCovered(s, m.id)) ? all : await knownFrom(s, g, idx, m, nowMs, () => filesContactsReady(seed, s, m, nowMs));
    mates.set(m.id, { id: m.id, seats: seatsOf(g, s, m.id), all, files });
  }
  return { key, mates };
}

async function rawFor(seed: Seed, s: State, p: StoredPod, nowMs: number): Promise<RawPod> {
  const key = `${p.version}:${stateVersion()}:${p.members.map((m) => m.id).join(",")}`;
  const hit = cache.get(p.id);
  if (hit && hit.key === key) return hit;
  const on = building.get(`${p.id}|${key}`);
  if (on) return on;
  const job = buildRaw(seed, s, p, key, nowMs).then((r) => {
    if (cache.size > 500) cache.clear();
    cache.set(p.id, r);
    building.delete(`${p.id}|${key}`);
    return r;
  }, (e) => {
    building.delete(`${p.id}|${key}`);
    throw e;
  });
  building.set(`${p.id}|${key}`, job);
  return job;
}
/** Tests: forget the kept reach. */
export const podCacheReset = () => cache.clear();

/* ---------- what a viewer may see ---------- */

interface Ctx {
  seed: Seed;
  s: State;
  me: Member;
  g: Graph;
  idx: ReturnType<typeof T.memberIndex>;
  tracks: ReturnType<typeof T.tracksOf>;
  nowMs: number;
  /** Whose names may show to their pods now. */
  out: NamesOut;
}
async function ctxOf(token: string | null): Promise<Ctx> {
  if (!podsOn()) throw new ActionError("Pods aren't on yet.");
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) throw new ActionError(SIGNED_OUT);
  const nowMs = Date.now();
  return { seed, s, me, g: T.graph(seed, s), idx: T.memberIndex(seed, s), tracks: T.tracksOf(seed, s), nowMs, out: namesOut(s) };
}
const podById = (s: State, id: unknown) => (s.pods?.list ?? []).find((p) => p.id === String(id ?? ""));
function myPod(x: Ctx, id: unknown): StoredPod {
  const p = podById(x.s, id);
  if (!p || !isMember(p, x.me.id)) throw new PodDenied(GONE);
  return p;
}

/** Members out of view, as name keys: out of the directory or closed (T.privateMemberKeys), and those who hide their name on their seats. */
function keptBack(seed: Seed, s: State): Set<string> {
  const out = T.privateMemberKeys(seed, s);
  const hide = new Set(s.namesHidden ?? []);
  if (hide.size) for (const m of [...seed.members, ...s.members]) if (hide.has(m.id)) for (const k of removalKeys(m.name)) out.add(k);
  return out;
}
/** A person's name may show: their company's place allows it, they never opted out, and they aren't a member keeping out of view. */
function personShows(x: Ctx, c: RawContact, priv: Set<string>): "name" | "hidden" | "never" {
  const node = x.g.companies.get(c.companyId);
  if (!node) return "never";
  const optedOut = T.nameKeptOff(x.g, x.s, c.companyId, c.name);
  if (optedOut) return "never";
  if (T.keepsOut(priv, c.name)) return "never";
  const geo = T.namesGeo(node, x.s);
  return neverWhy({ companyCountry: geo.country ?? null, companyRegion: geo.region ?? null, optedOut: false }) ? "hidden" : "name";
}

/**
 * What `owner` shares with pod `p` as it stands: their sources and who they hid. By name, Google counts only when what they
 * agreed to covers the connection they have now (lib/policy/agree.ts googleCovered).
 */
function sharesIn(s: State, p: StoredPod, owner: string, out: NamesOut): ShareSettings {
  const sh = shareOf(s.pods, owner);
  return sh.google && givesNames(p, owner, out) && !googleCovered(s, owner) ? { ...sh, google: false } : sh;
}
/** The contacts of `owner` that reach the viewer in pod `p`: from the sources left on, none hidden, none opted out. */
function visibleContacts(x: Ctx, p: StoredPod, owner: string, list: readonly RawContact[] | undefined, priv: Set<string>): RawContact[] {
  if (!list?.length || !contactsFlow(p, x.me.id, owner, x.out)) return [];
  const sh = sharesIn(x.s, p, owner, x.out);
  const hidden = new Set(owner === x.me.id ? [] : sh.hidden);
  return list.filter((c) => (owner === x.me.id || c.src.some((k) => sh[k])) && !c.keys.some((k) => hidden.has(k)) && personShows(x, c, priv) !== "never");
}
/** A person's key as a pod-mate holds it, to ask for an intro with: their own keys can hold an address. */
const askKey = (owner: string, key: string) => T.pubId(`pk_${owner}|${key}`);
/** What the viewer reads of a pod-mate's contacts: their own in full, anyone else's as that member's Google switch says. */
const knownOf = (x: Ctx, p: StoredPod, r: RawMate): Known => (r.id === x.me.id || sharesIn(x.s, p, r.id, x.out).google ? r.all : r.files);

interface CoFacts {
  internal: string;
  id: string;
  name: string;
  locked: boolean;
  letter: string;
  industry: string | null;
  employees: string | null;
}
function coFacts(x: Ctx, internal: string): CoFacts | null {
  const node = x.g.companies.get(internal);
  if (!node) return null;
  const locked = T.identityHidden(x.g, x.s, x.idx, x.tracks, x.me, internal);
  const industry = T.live(node, x.s, "industry") ?? null;
  const employees = T.live(node, x.s, "employees") ?? null;
  const name = locked ? describeCompany(industry, employees) : node.name;
  return { internal, id: T.pubId(internal), name, locked, letter: locked ? "?" : (node.name.trim()[0] ?? "?").toUpperCase(), industry, employees };
}
/** A company named inside a sentence: its name, or described ("a SaaS company of 51 to 200 people") while it is locked for the viewer. */
const coWord = (c: { name: string; locked: boolean }) => (!c.locked ? c.name : /^A company/.test(c.name) ? `a${c.name.slice(1)}` : `${/^[aeiou]/i.test(c.name) ? "an" : "a"} ${c.name}`);

/* ---------- views ---------- */

/**
 * The pod's name as the viewer reads it. A pod nobody named carries its ideal client's description, which is long: in the new
 * Messages (RN_MSG2) it reads "Vera's pod", after the one who leads it, and "Vera's pod 2" for their next one. A name a member
 * chose stays as they wrote it.
 */
function nameOf(x: Pick<Ctx, "seed" | "s" | "me">, p: StoredPod): string {
  const auto = (y: StoredPod) => y.name === podNameOf(y.icp);
  if (!msg2For(x.me) || !auto(p)) return p.name;
  const theirs = (x.s.pods?.list ?? []).filter((y) => y.leader === p.leader && auto(y)).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const n = theirs.indexOf(p) + 1;
  return `${T.firstName(T.memberNameById(x.seed, x.s, p.leader, x.me.id))}'s pod${n > 1 ? ` ${n}` : ""}`;
}

export interface MateView {
  id: string;
  name: string;
  first: string;
  title: string;
  fn: string | null;
  pic: Pic;
  leader: boolean;
  me: boolean;
  /** Their contacts reach the viewer in this pod, by name or as a count. */
  sharing: boolean;
  give: { intros: number; passed: number; received: number };
}
export interface TieView {
  mate: string;
  level: PodLevel;
  /** People they know there (counted, never named here). */
  n: number;
}
export interface TargetView {
  id: string;
  name: string;
  locked: boolean;
  letter: string;
  label: PathLabel;
  warmest?: boolean;
  level: PodLevel;
  line: string;
  ties: TieView[];
  together: number;
  board: BoardColumn | null;
  /** Pod-mates inside now, by public id: they can tell the pod what the company needs. */
  inside: string[];
}
export interface CardView {
  id: string;
  company: { id: string; name: string; locked: boolean; letter: string };
  column: BoardColumn;
  by: string;
  for: string[];
  helping: string[];
  fromInside: boolean;
  fns: string[];
  note: string;
  mine: boolean;
  helpingMe: boolean;
  /** The viewer's own pipeline stage for this company, in the pipeline's words, when it is theirs and differs from the card's. */
  own: string | null;
  /** Off the board: who archived it, when, and the reason in words (Lost, Not now or Archived). */
  archived: { by: string; at: string; why: string } | null;
  /** The look of Dec 28, 2026 (RN_COMM3) only: the day it was added, the day it last moved, and who by and who for, by public id. */
  at?: string;
  movedAt?: string;
  byId?: string | null;
  forIds?: string[];
}
export interface PlanView {
  company: { id: string; name: string; locked: boolean; letter: string };
  best: string;
  steps: { id: string; n: number; text: string; owner: string; ownerName: string; status: StepStatus }[];
  done: number;
  brings: { mate: string; fn: string | null; level: PodLevel }[];
}
export interface PodPageView {
  id: string;
  name: string;
  leader: string;
  me: string;
  isLeader: boolean;
  size: number;
  max: number;
  room: number;
  /** The invite link's secret, for the leader only, while it works ("" for everyone else, and while it is off). */
  link: string;
  /** When the leader's link stops working, or null when there is none on. */
  linkUntil: string | null;
  /** The day the leader's link ended by itself (not one they turned off), else null. */
  linkEnded: string | null;
  /** Who joined, left, was removed or invited, and the links made and turned off, newest first. The leader's only: [] for anyone else. */
  log: { at: string; text: string }[];
  /** The viewer's own answer to this pod: yes to a count, no, or null: not asked yet. */
  myShare: boolean | null;
  /** This pod sees names of people the viewer knows. */
  myNames: boolean;
  /** The viewer's one switch for names, every pod at once. */
  namesOn: boolean;
  /** They said yes to a count here and their names show elsewhere: ask once whether this pod sees names too. */
  askNames: boolean;
  /** Names may pass in pods now, so the question is the one about names. */
  reach: boolean;
  /** Changes whenever the stored pod does: a poll that sends it back gets { same: true } while nothing changed. */
  stamp: string;
  members: MateView[];
  invited: { id: string; name: string }[];
  forYou: { text: string; tone: "ask" | "info"; go: string }[];
  coverage: { covered: { fn: string; ids: string[] }[]; gaps: string[] };
  /** The targets listed: the first `listed.shown` of `listed.total` (every total and count below comes from the full set, never from this list). */
  targets: TargetView[];
  listed: { only: "adds" | null; total: number; shown: number; page: number };
  withPath: number;
  paths: { inside: number; worked: number; knows: number; two: number; none: number; three: number };
  map: {
    alone: { companies: number; ways: number };
    together: { companies: number; ways: number };
    three: number;
    /** Companies the pod reaches that the viewer doesn't reach alone: together.companies minus alone.companies. */
    adds: number;
    /** Each pod-mate's reach across every target with a path. */
    byMate: { mate: string; companies: number }[];
    /** The companies most of the pod can get into (2 or more), most first, from every target with a path. */
    together2: TargetView[];
  };
  board: { cards: CardView[]; archived: CardView[]; live: number; max: number; filter: BoardFilter; hidden: string[] };
  plans: PlanView[];
  talk: { id: string; who: string; mate: string; mine: boolean; at: string; text: string; pitch: MyPitch | null }[];
  /** How many came before `talk`, which holds the newest 200. Left out at none. Messages reads them all. */
  talkEarlier?: number;
  /** The closest few targets with a path, for the pod's first screen (whatever list is asked for). */
  top: TargetView[];
  pitches: { id: string; company: string; team: { name: string; seat: string; hours: number }[]; at: string; proposal: boolean }[];
  needFns: { fn: string; ids: string[] }[];
  /** Talk messages from pod-mates since the viewer last read Talk. */
  talkNew: number;
  /**
   * The companies the pod opened for the viewer: a pod-mate has a path in and the viewer has none of their own (no seat,
   * nobody they know, no second step). The closest few, for Overview; the count of all of them is map.adds.
   */
  opened: TargetView[];
  /** Of every company the pod opened for the viewer, how many they haven't seen on Companies yet. */
  companiesNew: number;
  /** What changed in the pod lately, newest first: who joined, cards added and moved, pitches, Talk. */
  changed: { at: string; mate: string | null; kind: "join" | "card" | "move" | "pitch" | "talk"; text: string }[];
}

const firstOf = (x: Ctx, id: string) => (id === x.me.id ? "You" : T.firstName(T.memberNameById(x.seed, x.s, id, x.me.id)));
const fnOfMember = (s: State, m: Member) => (s.profiles[m.id] as { function?: string | null } | undefined)?.function ?? functionOf(ownTitle(s.profiles[m.id]) || (m as Member & { title?: string }).title || "");

function mateViews(x: Ctx, p: StoredPod): MateView[] {
  const out: MateView[] = [];
  for (const pm of p.members) {
    const m = x.idx.byId.get(pm.id);
    if (!m) continue;
    const name = T.memberNameFor(x.seed, x.s, m, x.me.id);
    out.push({
      id: T.pubId(m.id),
      name,
      first: T.firstName(name),
      title: ownTitle(x.s.profiles[m.id]),
      fn: fnOfMember(x.s, m),
      pic: picFor(x.s.profiles[m.id]?.picture, m.id, true, T.pubId),
      leader: p.leader === m.id,
      me: m.id === x.me.id,
      sharing: m.id !== x.me.id && contactsFlow(p, x.me.id, m.id, x.out),
      give: giveTake(p, m.id),
    });
  }
  // Sorted by name: no ranking.
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

interface Levels {
  co: CoFacts;
  ties: { id: string; level: PodLevel; n: number; best: RawContact | null }[];
}
/** Each pod-mate's closest path into each company, as the viewer may see it. */
function levelsFor(x: Ctx, p: StoredPod, raw: RawPod): Map<string, Levels> {
  const priv = keptBack(x.seed, x.s);
  const out = new Map<string, Levels>();
  const at = (co: string) => {
    let l = out.get(co);
    if (!l) {
      const f = coFacts(x, co);
      if (!f) return null;
      out.set(co, (l = { co: f, ties: [] }));
    }
    return l;
  };
  for (const pm of p.members) {
    const r = raw.mates.get(pm.id);
    if (!r) continue;
    const per = new Map<string, { level: PodLevel; n: number; best: RawContact | null }>();
    const lift = (co: string, level: PodLevel, n: number, best: RawContact | null) => {
      const was = per.get(co);
      if (!was) return void per.set(co, { level, n, best });
      was.n += n;
      if (LEVEL_RANK[level] < LEVEL_RANK[was.level]) {
        was.level = level;
        was.best = best ?? was.best;
      }
    };
    // A member hiding their name on seats keeps those seats out unless they share with the viewer.
    const seatsShow = pm.id === x.me.id || !(x.s.namesHidden ?? []).includes(pm.id) || contactsFlow(p, x.me.id, pm.id, x.out);
    if (seatsShow) for (const [co, l] of r.seats) lift(co, l, 1, null);
    for (const [co, list] of knownOf(x, p, r).byCo) {
      const v = visibleContacts(x, p, pm.id, list, priv);
      if (v.length) lift(co, "knows", v.length, [...v].sort((a, b) => tieRank(a.label) - tieRank(b.label))[0]);
    }
    for (const [co, list] of knownOf(x, p, r).twoBy) {
      const v = visibleContacts(x, p, pm.id, list, priv);
      if (v.length) lift(co, "two", v.length, null);
    }
    for (const [co, t] of per) {
      const l = at(co);
      if (l) l.ties.push({ id: pm.id, ...t });
    }
  }
  return out;
}

/** Whose people the viewer may read by name in this pod. */
const namedBy = (x: Ctx, p: StoredPod) => (mate: string) => namesFlow(p, x.me.id, mate, x.out) || (mate === x.me.id && namesOn());
function lineFor(x: Ctx, level: PodLevel, mate: string | null, best: RawContact | null, named: (mate: string) => boolean, locked: boolean): string {
  if (!mate || level === "none") return "Fits your ideal client";
  const f = firstOf(x, mate);
  const you = mate === x.me.id;
  if (level === "inside") return you ? "You work there now" : `${f} works there now`;
  if (level === "worked") return you ? "You worked there" : `${f} worked there`;
  if (level === "knows") {
    // A title gives a company away: none while it is locked for the viewer.
    const t = !locked && named(mate) && best?.title && best.title.split(/\s+/).length <= 4 ? best.title : null;
    return t ? `${f} ${you ? "know" : "knows"} their ${t}` : `${f} ${you ? "know" : "knows"} someone there`;
  }
  return `${f} ${you ? "know" : "knows"} a fractional who worked there`;
}

function sortTies(x: Ctx, ties: Levels["ties"]) {
  return [...ties].sort((a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level] || b.n - a.n || (a.id === x.me.id ? -1 : b.id === x.me.id ? 1 : 0));
}

function targetsOf(x: Ctx, p: StoredPod, raw: RawPod): { all: TargetView[]; withPath: number; levels: Map<string, Levels> } {
  const levels = levelsFor(x, p, raw);
  const named = namedBy(x, p);
  const icp = p.icp;
  const blank = !icp || ![...(icp.industries ?? []), ...(icp.employees ?? []), ...(icp.revenue ?? []), ...(icp.countries ?? [])].length;
  const fits = (co: string) => blank || crystalFits(icp, T.fitFactsOf(x.g.companies.get(co), x.s));
  const boardAt = new Map(liveCards(p).map((c) => [c.companyId, columnOf(c)] as const));
  const rows: TargetView[] = [];
  const order = new Map(p.members.map((m, i) => [m.id, i] as const));
  for (const [co, l] of levels) {
    const node = x.g.companies.get(co);
    if (!node || T.isFirmNode(node, x.s) || !fits(co)) continue;
    const ties = sortTies(x, l.ties);
    const top = ties[0];
    rows.push({
      id: l.co.id,
      name: l.co.name,
      locked: l.co.locked,
      letter: l.co.letter,
      label: pathLabel(top.level),
      level: top.level,
      line: lineFor(x, top.level, top.id, top.best, named, l.co.locked),
      ties: [...l.ties].sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)).map((t) => ({ mate: T.pubId(t.id), level: t.level, n: t.n })),
      together: l.ties.length,
      board: boardAt.get(co) ?? null,
      inside: l.ties.filter((t) => t.level === "inside").map((t) => T.pubId(t.id)),
    });
  }
  rows.sort((a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level] || b.together - a.together || a.name.localeCompare(b.name));
  const withPath = rows.length;
  if (rows[0]) rows[0].warmest = true;
  // A few that fit with no path yet: up to 5, only when the pod has an ideal client.
  if (!blank) {
    let added = 0;
    for (const node of x.g.companies.values()) {
      if (added >= 5) break;
      if (levels.has(node.id) || T.isFirmNode(node, x.s) || !fits(node.id)) continue;
      const f = coFacts(x, node.id);
      if (!f) continue;
      rows.push({ id: f.id, name: f.name, locked: f.locked, letter: f.letter, label: "No path yet", level: "none", line: "Fits your ideal client", ties: [], together: 0, board: boardAt.get(node.id) ?? null, inside: [] });
      added++;
    }
  }
  return { all: rows, withPath, levels };
}

function companyRef(x: Ctx, internal: string) {
  const f = coFacts(x, internal);
  return f ? { id: f.id, name: f.name, locked: f.locked, letter: f.letter } : { id: T.pubId(internal), name: LOCKED_COMPANY, locked: true, letter: "?" };
}

function planViews(x: Ctx, p: StoredPod, levels: Map<string, Levels>): PlanView[] {
  const named = namedBy(x, p);
  const out: PlanView[] = [];
  for (const [co, pl] of Object.entries(p.plans)) {
    const l = levels.get(co);
    const ties = l ? sortTies(x, l.ties) : [];
    const top = ties[0];
    const fnOf = (id: string) => {
      const m = x.idx.byId.get(id);
      return m ? fnOfMember(x.s, m) : null;
    };
    out.push({
      company: companyRef(x, co),
      best: top ? lineFor(x, top.level, top.id, top.best, named, !!l?.co.locked) : "No path yet",
      steps: pl.steps.map((st, i) => ({ id: st.id, n: i + 1, text: st.text, owner: T.pubId(st.owner), ownerName: firstOf(x, st.owner), status: st.status })),
      done: pl.steps.filter((st) => st.status === "done").length,
      brings: p.members.filter((m) => x.idx.byId.has(m.id)).map((m) => ({ mate: T.pubId(m.id), fn: fnOf(m.id), level: ties.find((t) => t.id === m.id)?.level ?? "none" })),
    });
  }
  return out;
}

export async function podsList(token: string | null) {
  const x = await ctxOf(token);
  const st = x.s.pods;
  const mine = podsOf(st, x.me.id);
  const icp = T.idealFor(x.seed, x.s, x.me.id).icp;
  const invites = (st?.list ?? []).filter((p) => invitedNow(p, x.me.id) && !isMember(p, x.me.id) && !blockedBy(x.s, x.me.id, p.invites.find((i) => i.to === x.me.id)!.by));
  return {
    max: POD_MAX,
    perMember: PODS_PER_MEMBER,
    reach: namesOn(),
    defaultName: podNameOf(icp),
    pods: mine.map((p) => {
      const mates = mateViews(x, p);
      const readAt = p.talk.readAt[x.me.id] ?? "";
      return {
        id: p.id,
        name: nameOf(x, p),
        isLeader: p.leader === x.me.id,
        leader: firstOf(x, p.leader),
        size: p.members.length,
        room: roomLeft(p),
        members: mates.map((m) => ({ id: m.id, name: m.name, pic: m.pic })),
        myShare: p.members.find((m) => m.id === x.me.id)?.share ?? null,
        // Unread Talk, for the switcher's dot, and the pod's last activity, for which pod opens first.
        talkNew: talkFor(x.s, p, x.me.id).filter((m) => m.by !== x.me.id && m.at > readAt).length,
        lastAt: lastActivity(p, talkFor(x.s, p, x.me.id)),
      };
    }),
    invites: invites.map((p) => ({ id: p.id, name: nameOf(x, p), from: firstOf(x, p.invites.find((i) => i.to === x.me.id)!.by), fromName: T.memberNameById(x.seed, x.s, p.invites.find((i) => i.to === x.me.id)!.by, x.me.id), size: p.members.length, room: roomLeft(p) })),
  };
}

/** When anything last happened in a pod: a message, a card added or moved, a join, a plan, a pitch, or its start. */
function lastActivity(p: StoredPod, talk: PodTalkMessage[]): string {
  let at = p.createdAt;
  const see = (t: string | undefined) => void (t && t > at && (at = t));
  for (const m of talk) see(m.at);
  for (const c of p.board.cards) (see(c.at), see(c.moved?.at), see(c.archived?.at));
  for (const e of p.events) see(e.at);
  for (const pl of Object.values(p.plans)) see(pl.at);
  for (const pt of p.pitches) see(pt.at);
  return at;
}

/** The pod a join link names, for the Join screen: its name and leader only. */
export async function joinPreview(token: string | null, id: unknown, link: unknown) {
  const x = await ctxOf(token);
  const p = podById(x.s, id);
  if (!p) throw new PodDenied(NO_LINK);
  if (!isMember(p, x.me.id) && !invitedNow(p, x.me.id)) {
    const c = linkCheck(p, link, x.nowMs, x.me.id);
    if (c === "unknown") throw new PodDenied(NO_LINK);
    if (c === "expired") throw new PodDenied(expiredLine(firstOf(x, p.leader)));
  }
  return { id: p.id, name: nameOf(x, p), leader: firstOf(x, p.leader), size: p.members.length, max: POD_MAX, already: isMember(p, x.me.id), reach: x.out(x.me.id) };
}

/**
 * The reader's own part in a pitch, on its notice in Talk: their role (when they are on the team) and their own rate.
 * A rate is private to the member who wrote it: this is the only place one is ever served, and only `rates[reader]`.
 * Nobody else's rate, no count of rates and no total leaves the server.
 */
export interface MyPitch {
  id: string;
  role: { seat: string; hours: number } | null;
  rate: PitchRate | null;
}
function myPitch(x: Ctx, pt: PodPitch | undefined): MyPitch | null {
  if (!pt) return null;
  const role = pt.team.find((t) => t.id === x.me.id);
  if (!role && pt.by !== x.me.id) return null;
  const rate = pt.rates?.[x.me.id];
  return { id: pt.id, role: role ? { seat: role.seat, hours: role.hours } : null, rate: rate ? { amount: rate.amount, unit: rate.unit } : null };
}
const pitchOf = (p: StoredPod, m: PodTalkMessage) => (m.pitch ? p.pitches.find((y) => y.id === m.pitch) : /^I started a pod proposal for /.test(m.text) ? p.pitches.find((y) => y.by === m.by && y.at === m.at) : undefined);

/** A pitch's notice in Talk, worded for this reader: the company named only if it is open to them, else described. */
function pitchText(x: Ctx, pt: PodPitch): string {
  const team = pt.team.map((t) => `${firstOf(x, t.id)} as ${t.seat || "a pod-mate"}, ${t.hours} hours a week`).join("; ");
  return `I started a pod proposal for ${coWord(companyRef(x, pt.companyId))}: ${team}. Please review.`;
}
/** A Talk message's words for this reader. A pitch notice (also one stored before notices were made per reader) is rebuilt, so a locked company's name never rides in it. */
function talkText(x: Ctx, p: StoredPod, m: PodTalkMessage): string {
  if (m.co) return sharedSay(sharedCo(x.seed, x.s, x.me, m.co));
  const pt = pitchOf(p, m);
  if (pt) return pitchText(x, pt);
  // A notice whose pitch is gone: its company can't be checked for this reader, so it is described no further.
  if (m.pitch || /^I started a pod proposal for /.test(m.text)) return "I started a pod proposal. Please review.";
  return m.text;
}

/** One line of the leader's membership log, the member named. */
function logText(x: Ctx, e: PodLogEntry): string {
  const by = firstOf(x, e.by);
  const who = e.who ? (e.who === x.me.id ? "you" : firstOf(x, e.who)) : "";
  const Who = e.who ? firstOf(x, e.who) : "";
  switch (e.kind) {
    case "joined":
      return e.via === "link" ? `${Who} joined with the link` : `${Who} joined`;
    case "left":
      return `${Who} left`;
    case "removed":
      return `${by} removed ${who}`;
    case "invited":
      return `${by} invited ${who}`;
    case "uninvited":
      return `${by} took back the invite to ${who}`;
    case "linkMade":
      return `${by} made a new invite link`;
    case "linkOff":
      return e.who ? `The invite link ${Who} used is off` : `${by} turned off the invite link`;
  }
}

/**
 * What stands behind the names in a pod and isn't in the pod itself: who still has an account and keeps in view, the Google and
 * the files each one brought in, and who asked to be taken off. A page left open sees these change as it sees the pod change.
 */
function behind(x: Ctx, p: StoredPod): string {
  const s = x.s as State & { network?: Record<string, { google?: { connectedAt?: string }; gmail?: { connectedAt?: string } } | undefined>; paths?: Record<string, { linkedin?: { at?: string }; csv?: { at?: string }; away?: string[] } | undefined> };
  const mates = p.members.map(({ id }) => {
    const n = s.network?.[id];
    const f = s.paths?.[id];
    return [x.idx.byId.has(id), n?.google?.connectedAt, n?.gmail?.connectedAt, f?.linkedin?.at, f?.csv?.at, f?.away?.length];
  });
  const asked = Object.values(s.leadersRemoved ?? {}).reduce((n, v) => n + v.length, 0);
  return JSON.stringify([mates, asked, Object.keys(s.closures ?? {}).length, keptBack(x.seed, x.s).size]);
}
/** Changes with every change to the stored pod, to whose names show in it, and to what stands behind them. */
const stampOf = (x: Ctx, p: StoredPod) => createHash("sha256").update(`${namesOn() ? 1 : 0}|${p.members.map((m) => (x.out(m.id) ? (googleCovered(x.s, m.id) ? 2 : 1) : 0)).join("")}|${behind(x, p)}|${JSON.stringify(p)}`).digest("base64url").slice(0, 16);

export interface PodViewOpts {
  /** How many targets to list (TARGETS_PAGE at least). Totals never depend on it. */
  show?: unknown;
  /** A company (public id) the list must carry, wherever it ranks: Who's closest opened by its address. */
  co?: unknown;
  /** "adds": only the companies the pod reaches that the viewer doesn't reach alone. */
  only?: unknown;
}
/** A gentle poll: { same: true } while the stored pod hasn't changed since `since`, else the page. */
export async function podPoll(token: string | null, id: unknown, since: unknown, opts: PodViewOpts = {}): Promise<{ same: true } | { pod: PodPageView }> {
  if (since) {
    const x = await ctxOf(token);
    if (stampOf(x, myPod(x, id)) === String(since)) return { same: true };
  }
  return { pod: await podView(token, id, opts) };
}

function cardView(x: Ctx, p: StoredPod, c: BoardCard): CardView {
  const mine = c.by === x.me.id || c.for.includes(x.me.id);
  const column = columnOf(c);
  const stage = mine ? entryAt(x.s.pipeline?.[x.me.id], c.companyId)?.stage : undefined;
  const own = stage && STAGE_WORDS[stage] !== columnLabel(column) ? STAGE_WORDS[stage] : null;
  return {
    id: c.id,
    company: companyRef(x, c.companyId),
    column,
    by: firstOf(x, c.by),
    for: c.for.filter((id) => isMember(p, id)).map((id) => firstOf(x, id)),
    helping: c.helping.filter((id) => isMember(p, id)).map((id) => T.pubId(id)),
    fromInside: !!c.fromInside,
    fns: c.fns ?? [],
    note: c.note ?? "",
    mine,
    helpingMe: c.helping.includes(x.me.id),
    own,
    archived: c.archived ? { by: firstOf(x, c.archived.by), at: c.archived.at, why: closeLabel(c.archived.why) } : null,
    ...(comm3On() ? { at: c.at, ...(c.moved ? { movedAt: c.moved.at } : {}), byId: isMember(p, c.by) ? T.pubId(c.by) : null, forIds: c.for.filter((id) => isMember(p, id)).map((id) => T.pubId(id)) } : {}),
  };
}

export async function podView(token: string | null, id: unknown, opts: PodViewOpts = {}): Promise<PodPageView> {
  const x = await ctxOf(token);
  const p = myPod(x, id);
  const reach = namesOn();
  const raw = await rawFor(x.seed, x.s, p, x.nowMs);
  const { all, withPath, levels } = targetsOf(x, p, raw);
  const members = mateViews(x, p);
  // For you: what is asked of the viewer and theirs, with status.
  const forYou: PodPageView["forYou"] = [];
  for (const a of p.asks.filter((a) => a.to === x.me.id && a.status === "open")) forYou.push({ text: `${firstOf(x, a.by)} asked you for an intro at ${coWord(companyRef(x, a.companyId))}`, tone: "ask", go: "messages" });
  for (const a of p.asks.filter((a) => a.by === x.me.id).slice(-5)) {
    const co = coWord(companyRef(x, a.companyId));
    forYou.push({ text: a.status === "made" ? `${firstOf(x, a.to)} made your intro at ${co}` : a.status === "no" ? `${firstOf(x, a.to)} can't make your intro at ${co} now` : `Your intro ask at ${co} is with ${firstOf(x, a.to)}`, tone: "info", go: "messages" });
  }
  for (const [co, pl] of Object.entries(p.plans))
    pl.steps.forEach((st, i) => {
      if (st.owner === x.me.id && st.status !== "done") forYou.push({ text: `Step ${i + 1} of the plan for ${coWord(companyRef(x, co))} is yours`, tone: "ask", go: `plan:${T.pubId(co)}` });
    });
  for (const c of liveCards(p).filter((c) => c.fromInside && c.for.includes(x.me.id) && columnOf(c) === "suggested")) forYou.push({ text: `${firstOf(x, c.by)} says ${coWord(companyRef(x, c.companyId))} needs ${(c.fns ?? []).join(" and ")}`, tone: "ask", go: "board" });
  // Everyone who joined lately, in one line (newest first), so the targets sit higher.
  const joined = p.events.filter((e) => e.kind === "joined" && e.who !== x.me.id && x.nowMs - Date.parse(e.at) < 14 * DAY && isMember(p, e.who)).map((e) => firstOf(x, e.who)).reverse();
  if (joined.length) forYou.push({ text: joinedLine(joined), tone: "info", go: "" });
  for (const f of forYou) f.text = formerLine(f.text);

  const fns: Record<string, string | null> = {};
  for (const m of members) fns[m.id] = m.fn;
  const coverage = coverageOf(fns);
  const needFns = NEED_FUNCTIONS.map((fn) => ({ fn, ids: members.filter((m) => m.fn === fn).map((m) => m.id) }));

  // The paths panel and the map's numbers: real counts from the targets shown to the viewer.
  const paths = { inside: 0, worked: 0, knows: 0, two: 0, none: 0, three: 0 };
  for (const t of all) {
    paths[t.level]++;
    if (t.ties.filter((y) => y.level !== "none").length >= 3) paths.three++;
  }
  const meId = T.pubId(x.me.id);
  let aloneCo = 0;
  let aloneWays = 0;
  let togetherWays = 0;
  // Every total below is counted across every target with a path, never the listed page.
  const reached = all.slice(0, withPath);
  const perMate = new Map<string, number>(members.map((m) => [m.id, 0] as const));
  for (const t of reached) {
    const mine = t.ties.find((y) => y.mate === meId);
    if (mine) {
      aloneCo++;
      aloneWays += mine.n;
    }
    togetherWays += t.ties.reduce((n, y) => n + y.n, 0);
    for (const y of t.ties) if (perMate.has(y.mate)) perMate.set(y.mate, perMate.get(y.mate)! + 1);
  }
  const together2 = reached.filter((t) => t.together >= 2).sort((a, b) => b.together - a.together).slice(0, 5);
  // The list asked for: every target, or only what the pod adds for the viewer.
  const only = opts.only === "adds" ? ("adds" as const) : null;
  const pool = only ? reached.filter((t) => !t.ties.some((y) => y.mate === meId)) : all;
  const show = Math.max(TARGETS_PAGE, Math.min(pool.length, Math.floor(Number(opts.show)) || 0));
  const listedRows = pool.slice(0, show);
  const want = String(opts.co ?? "");
  if (want && !listedRows.some((t) => t.id === want)) {
    const extra = all.find((t) => t.id === want);
    if (extra) listedRows.push(extra);
  }
  const prefs = p.board.prefs[x.me.id] ?? { filter: "all" as BoardFilter, hidden: [] };
  const live = liveCards(p);
  const board: PodPageView["board"] = {
    filter: prefs.filter,
    hidden: prefs.hidden,
    live: live.length,
    max: CARDS_MAX,
    cards: live.map((c) => cardView(x, p, c)),
    // Newest archived first.
    archived: archivedCards(p).sort((a, b) => b.archived!.at.localeCompare(a.archived!.at)).slice(0, 100).map((c) => cardView(x, p, c)),
  };
  const said = talkFor(x.s, p, x.me.id);
  const talk = said.slice(-200).map((m) => ({ id: m.id, who: firstOf(x, m.by), mate: T.pubId(m.by), mine: m.by === x.me.id, at: m.at, text: talkText(x, p, m), pitch: myPitch(x, pitchOf(p, m)) }));
  const pitches = p.pitches.map((pt) => ({ id: pt.id, company: coWord(companyRef(x, pt.companyId)), team: pt.team.filter((t) => isMember(p, t.id)).map((t) => ({ name: firstOf(x, t.id), seat: t.seat, hours: t.hours })), at: pt.at, proposal: !!pt.proposalId }));
  // Opened for the viewer: companies a pod-mate reaches and the viewer doesn't, at any step. Never one of the viewer's own.
  const openedAll = reached.filter((t) => t.together > 0 && !t.ties.some((y) => y.mate === meId));
  const seenSet = new Set(p.seenCos?.[x.me.id] ?? []);
  const readAt = p.talk.readAt[x.me.id] ?? "";
  return {
    id: p.id,
    name: nameOf(x, p),
    leader: T.pubId(p.leader),
    me: meId,
    isLeader: p.leader === x.me.id,
    size: p.members.length,
    max: POD_MAX,
    room: roomLeft(p),
    link: p.leader === x.me.id ? currentLink(p, x.nowMs)?.key ?? "" : "",
    linkUntil: p.leader === x.me.id ? currentLink(p, x.nowMs)?.exp ?? null : null,
    linkEnded: p.leader === x.me.id ? endedLink(p, x.nowMs) : null,
    log: p.leader === x.me.id ? (p.log ?? []).slice(-50).reverse().map((e) => ({ at: e.at, text: formerLine(logText(x, e)) })) : [],
    myShare: p.members.find((m) => m.id === x.me.id)?.share ?? null,
    myNames: givesNames(p, x.me.id, x.out),
    namesOn: x.out(x.me.id),
    askNames: x.out(x.me.id) && p.members.some((m) => m.id === x.me.id && m.share === true && m.named === undefined),
    reach,
    stamp: stampOf(x, p),
    members,
    invited: p.leader === x.me.id ? p.invites.map((i) => ({ id: T.pubId(i.to), name: T.memberNameById(x.seed, x.s, i.to, x.me.id) })) : [],
    forYou: forYou.slice(0, 8),
    coverage: { covered: coverage.covered, gaps: coverage.gaps },
    targets: listedRows,
    top: reached.slice(0, 3),
    listed: { only, total: pool.length, shown: Math.min(show, pool.length), page: TARGETS_PAGE },
    withPath,
    paths,
    map: {
      alone: { companies: aloneCo, ways: aloneWays },
      together: { companies: withPath, ways: togetherWays },
      three: paths.three,
      adds: Math.max(0, withPath - aloneCo),
      byMate: members.map((m) => ({ mate: m.id, companies: perMate.get(m.id) ?? 0 })),
      together2,
    },
    board,
    plans: planViews(x, p, levels),
    talk,
    ...(said.length > 200 ? { talkEarlier: said.length - 200 } : {}),
    pitches,
    needFns,
    talkNew: talkFor(x.s, p, x.me.id).filter((m) => m.by !== x.me.id && m.at > readAt).length,
    opened: openedAll.slice(0, 6),
    companiesNew: openedAll.filter((t) => !seenSet.has(t.id)).length,
    changed: changedOf(x, p).map((c) => ({ ...c, text: formerLine(c.text) })),
  };
}

/** What changed in the pod lately, newest first, up to 8: each line names who did it and the company (described when locked). */
function changedOf(x: Ctx, p: StoredPod): PodPageView["changed"] {
  const out: PodPageView["changed"] = [];
  const by = (id: string) => (isMember(p, id) ? T.pubId(id) : null);
  for (const e of p.events) if (e.kind === "joined" && isMember(p, e.who)) out.push({ at: e.at, mate: by(e.who), kind: "join", text: `${firstOf(x, e.who)} joined the pod` });
  for (const c of p.board.cards) {
    const co = coWord(companyRef(x, c.companyId));
    out.push({ at: c.at, mate: by(c.by), kind: "card", text: `${firstOf(x, c.by)} added ${co} to the board` });
    if (c.moved && !c.archived) out.push({ at: c.moved.at, mate: by(c.moved.by), kind: "move", text: `${firstOf(x, c.moved.by)} moved ${co} to ${columnLabel(columnOf(c))}` });
  }
  for (const pt of p.pitches) out.push({ at: pt.at, mate: by(pt.by), kind: "pitch", text: `${firstOf(x, pt.by)} started a pod proposal for ${coWord(companyRef(x, pt.companyId))}` });
  // Talk: the newest message of each pod-mate, never its words (they are in Talk).
  const lastBy = new Map<string, PodTalkMessage>();
  for (const m of talkFor(x.s, p, x.me.id)) if (m.by !== x.me.id && !m.pitch) lastBy.set(m.by, m);
  for (const m of lastBy.values()) out.push({ at: m.at, mate: by(m.by), kind: "talk", text: `${firstOf(x, m.by)} wrote in Messages` });
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
}

/** The member looked at Companies: every company the pod opened for them now counts as seen. */
export async function podSeen(token: string | null, id: unknown): Promise<{ message: string; pod: string }> {
  const x = await ctxOf(token);
  const p0 = myPod(x, id);
  const raw = await rawFor(x.seed, x.s, p0, x.nowMs);
  const { all, withPath } = targetsOf(x, p0, raw);
  const meId = T.pubId(x.me.id);
  const ids = all.slice(0, withPath).filter((t) => !t.ties.some((y) => y.mate === meId)).map((t) => t.id);
  await T.mutate((s) => {
    const p = s.pods?.list.find((q) => q.id === p0.id);
    if (!p || !isMember(p, x.me.id)) return;
    const was = p.seenCos?.[x.me.id] ?? [];
    (p.seenCos ??= {})[x.me.id] = [...new Set([...ids, ...was])].slice(0, SEEN_KEEP);
  });
  return { message: "", pod: p0.id };
}

/* ---------- Our reach ---------- */

export interface ReachPerson {
  name: string;
  hidden: boolean;
  title: string;
  /** Everyone in the pod who knows them, each with the key to ask that pod-mate for this person. */
  knowers: { mate: string; first: string; label: TieLabel; key: string }[];
  /** The best pod-mate to ask, and the contact key to ask about. */
  ask: { mate: string; first: string; key: string } | null;
}
export interface ReachCompany {
  id: string;
  name: string;
  locked: boolean;
  letter: string;
  /** From the pod-mates who share names with the viewer. */
  people: ReachPerson[];
  /** How many people the pod-mates who share a count with the viewer know here, apart from `people`. */
  count: number;
  /** Locked for the viewer: the pod-mates who share names and know someone here. Never a name, a title or how many. */
  knows?: { mate: string; first: string }[];
}

const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** A company typed any way: a name, "salesforce.com", "www.salesforce.com" or a full address. Locked companies match by nothing they would give away. */
function companyMatches(x: Ctx, internal: string, q: string, locked: boolean): boolean {
  if (!q) return true;
  if (locked) return false;
  const node = x.g.companies.get(internal);
  if (!node) return false;
  const host = hostOf(q);
  const site = T.live(node, x.s, "website");
  if (host && site && hostOf(site) === host) return true;
  const nq = norm(host ? host.replace(/\.[a-z]+$/, "") : q);
  return !!nq && norm(node.name).includes(nq);
}

export interface ReachResult {
  reach: boolean;
  companies: ReachCompany[];
  showing: "search" | "targets";
  /** Everything that matched, before the list was cut to REACH_MAX people. `people`: those named. */
  total: { companies: number; people: number };
  shown: { companies: number; people: number };
}
export async function reachView(token: string | null, id: unknown, q: unknown, role: unknown): Promise<ReachResult> {
  const x = await ctxOf(token);
  const p = myPod(x, id);
  const named = namedBy(x, p);
  const raw = await rawFor(x.seed, x.s, p, x.nowMs);
  const priv = keptBack(x.seed, x.s);
  // The viewer reads some pod-mate by name. Everyone else who said yes is a count.
  const reach = p.members.some((m) => m.id !== x.me.id && named(m.id));
  const qs = String(q ?? "").trim().slice(0, 120);
  const rs = norm(String(role ?? "").slice(0, 80));
  const searching = !!qs || !!rs;
  // With no search: the viewer's targets (their pipeline's companies) and their ideal client.
  const icp: Icp | null = T.idealFor(x.seed, x.s, x.me.id).icp;
  const pipe = new Set((x.s.pipeline?.[x.me.id]?.entries ?? []).map((d) => d.companyId));
  const by = new Map<string, Map<string, ReachPerson & { rank: number }>>();
  // Counted apart, so nobody named here is ever told to be one of the people counted.
  const counted = new Map<string, Set<string>>();
  // A company locked for the viewer: which pod-mates know someone there, and nothing about whom (a name or a title gives the company away).
  const vague = new Map<string, { mate: string; first: string }[]>();
  for (const pm of p.members) {
    if (pm.id === x.me.id) continue;
    const r = raw.mates.get(pm.id);
    if (!r) continue;
    for (const [co, list] of knownOf(x, p, r).byCo) {
      const v = visibleContacts(x, p, pm.id, list, priv);
      if (!v.length) continue;
      const f = coFacts(x, co);
      if (!f) continue;
      if (searching ? !companyMatches(x, co, qs, f.locked) : !(pipe.has(co) || crystalFits(icp, T.fitFactsOf(x.g.companies.get(co), x.s)))) continue;
      if (!named(pm.id)) {
        // A count says nothing about titles, so a search by title never finds one.
        if (rs) continue;
        const n = counted.get(co) ?? new Set<string>();
        for (const c of v) n.add(c.nameKey ?? c.key);
        counted.set(co, n);
        continue;
      }
      if (f.locked) {
        // Nor does a search by title find it.
        if (!rs) vague.set(co, [...(vague.get(co) ?? []), { mate: T.pubId(pm.id), first: firstOf(x, pm.id) }]);
        continue;
      }
      const people = by.get(co) ?? new Map();
      by.set(co, people);
      for (const c of v) {
        if (rs && !norm(c.title ?? "").includes(rs)) continue;
        const show = personShows(x, c, priv);
        const k = c.nameKey ?? c.key;
        const was = people.get(k);
        const knower = { mate: T.pubId(pm.id), first: firstOf(x, pm.id), label: c.label, key: askKey(pm.id, c.key) };
        if (was) {
          was.knowers.push(knower);
          if (tieRank(c.label) < was.rank) {
            was.rank = tieRank(c.label);
            was.ask = { mate: knower.mate, first: knower.first, key: knower.key };
          }
        } else
          people.set(k, { name: show === "name" ? c.name : "Name hidden", hidden: show !== "name", title: c.title ?? "", knowers: [knower], ask: { mate: knower.mate, first: knower.first, key: knower.key }, rank: tieRank(c.label) });
      }
      if (!people.size) by.delete(co);
    }
  }
  const out: ReachCompany[] = [];
  for (const co of new Set([...by.keys(), ...vague.keys(), ...counted.keys()])) {
    const f = coFacts(x, co)!;
    const list = [...(by.get(co)?.values() ?? [])].sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title));
    out.push({
      id: f.id,
      name: f.name,
      locked: f.locked,
      letter: f.letter,
      count: counted.get(co)?.size ?? 0,
      ...(vague.has(co) ? { knows: vague.get(co)!.sort((a, b) => a.first.localeCompare(b.first)) } : {}),
      people: list.map(({ rank: _r, ...pp }) => ({ ...pp, knowers: pp.knowers.sort((a, b) => a.first.localeCompare(b.first)) })),
    });
  }
  const size = (c: ReachCompany) => c.people.length + c.count + (c.knows?.length ?? 0);
  out.sort((a, b) => size(b) - size(a) || a.name.localeCompare(b.name));
  // Up to 50 people in all.
  let left = REACH_MAX;
  const capped: ReachCompany[] = [];
  let shownPeople = 0;
  for (const c of out) {
    if (left <= 0) break;
    const people = c.people.slice(0, left);
    left -= Math.min(left, size({ ...c, people }));
    shownPeople += people.length;
    capped.push({ ...c, people });
  }
  return {
    reach,
    companies: capped,
    showing: searching ? "search" : "targets",
    total: { companies: out.length, people: out.reduce((n, c) => n + c.people.length, 0) },
    shown: { companies: capped.length, people: shownPeople },
  };
}

/* ---------- a pod-mate's network ---------- */

export interface MateRow {
  company: { id: string; name: string; locked: boolean; letter: string };
  industry: string | null;
  fns: string[];
  tie: { kind: "seat" | "person"; title: string; label: TieLabel | null; line: string };
  why: string;
  key: string | null;
  fits: boolean;
}
export async function mateView(token: string | null, id: unknown, matePub: unknown) {
  const x = await ctxOf(token);
  const p = myPod(x, id);
  const mate = p.members.find((m) => T.pubId(m.id) === String(matePub ?? ""))?.id;
  if (!mate || mate === x.me.id) throw new ActionError("That pod-mate isn't in this pod anymore.");
  const reach = namesFlow(p, x.me.id, mate, x.out);
  const raw = await rawFor(x.seed, x.s, p, x.nowMs);
  const r = raw.mates.get(mate);
  const priv = keptBack(x.seed, x.s);
  const icp = T.idealFor(x.seed, x.s, x.me.id).icp;
  const myFn = fnOfMember(x.s, x.me);
  const first = firstOf(x, mate);
  const sharing = contactsFlow(p, x.me.id, mate, x.out);
  const rows: MateRow[] = [];
  const fnsAt = (co: string) => {
    const out = new Set<string>();
    for (const e of x.g.engagements.values()) if (e.companyId === co) {
      const f = T.live(e, x.s, "function");
      if (f) out.add(f);
    }
    return [...out];
  };
  const fitOf = (co: string) => crystalFits(icp, T.fitFactsOf(x.g.companies.get(co), x.s));
  const whyOf = (co: string, fns: string[], fits: boolean) => {
    if (myFn && fns.includes(myFn)) return `Hired a fractional in ${myFn} before`;
    if (fits) return "Fits your ideal client";
    return fns.length ? `Hires fractionals in ${fns.slice(0, 2).join(" and ")}` : "On Merlin";
  };
  if (r) {
    const seatsShow = !(x.s.namesHidden ?? []).includes(mate) || sharing;
    if (seatsShow)
      for (const [co, l] of r.seats) {
        const f = coFacts(x, co);
        if (!f) continue;
        const fns = fnsAt(co);
        const fits = fitOf(co);
        rows.push({ company: { id: f.id, name: f.name, locked: f.locked, letter: f.letter }, industry: f.industry, fns, tie: { kind: "seat", title: l === "inside" ? "Works there now" : "Worked there", label: null, line: l === "inside" ? `${first} holds a seat there` : `${first} held a seat there` }, why: whyOf(co, fns, fits), key: null, fits });
      }
    for (const [co, list] of knownOf(x, p, r).byCo) {
      const v = visibleContacts(x, p, mate, list, priv);
      if (!v.length) continue;
      const f = coFacts(x, co);
      if (!f) continue;
      const fns = fnsAt(co);
      const fits = fitOf(co);
      // A count: one row a company, a count and nothing about who or how (no name, no title, no tie, no key to ask with).
      if (!reach) {
        const n = v.length;
        rows.push({ company: { id: f.id, name: f.name, locked: f.locked, letter: f.letter }, industry: f.industry, fns, tie: { kind: "person", title: `${n.toLocaleString("en-US")} ${n === 1 ? "person" : "people"}`, label: null, line: `${first} knows ${n === 1 ? "someone" : "people"} there` }, why: whyOf(co, fns, fits), key: null, fits });
        continue;
      }
      // Locked for the viewer: a name or a title gives the company away, so one row says only that they know someone.
      if (f.locked) {
        rows.push({ company: { id: f.id, name: f.name, locked: f.locked, letter: f.letter }, industry: f.industry, fns, tie: { kind: "person", title: "Someone", label: null, line: `${first} knows someone there` }, why: whyOf(co, fns, fits), key: null, fits });
        continue;
      }
      for (const c of v.slice(0, 5)) {
        const show = personShows(x, c, priv);
        const who = show === "name" ? c.name : "Name hidden";
        rows.push({ company: { id: f.id, name: f.name, locked: f.locked, letter: f.letter }, industry: f.industry, fns, tie: { kind: "person", title: [who, c.title].filter(Boolean).join(", "), label: c.label, line: `${first} knows ${who}` }, why: whyOf(co, fns, fits), key: askKey(mate, c.key), fits });
      }
    }
  }
  rows.sort((a, b) => Number(b.fits) - Number(a.fits) || tieRank(a.tie.label) - tieRank(b.tie.label) || a.company.name.localeCompare(b.company.name));
  const industries = [...new Set(rows.map((r) => r.industry).filter((v): v is string => !!v))].sort();
  return { mate: T.pubId(mate), first, sharing, reach, myFn, rows: rows.slice(0, 200), total: rows.length, industries };
}

/* ---------- What you share ---------- */

export async function shareView(token: string | null) {
  const x = await ctxOf(token);
  const mine = shareOf(x.s.pods, x.me.id);
  // Google they connected without its line shows as off until they turn it on here: nothing from it leaves by name.
  const sh = x.out(x.me.id) && !googleCovered(x.s, x.me.id) ? { ...mine, google: false } : mine;
  let contacts: ReturnType<typeof contactsOf>["contacts"] = [];
  let files: typeof contacts | null = null;
  try {
    contacts = (await contactsReady(x.seed, x.s, x.me, x.nowMs)).contacts;
    if (!sh.google) files = await filesContactsReady(x.seed, x.s, x.me, x.nowMs);
  } catch {
    contacts = [];
  }
  const priv = keptBack(x.seed, x.s);
  let google = 0;
  let file = 0;
  const on = namesOn();
  interface Person { key: string; keys: string[]; name: string; title: string; company: string; src: ShareSource[]; co: string; coSay: string }
  const personOf = (c: (typeof contacts)[number]): Person | null => {
    if (!c.companyId) return null;
    const src = srcOf(c.src);
    const f = coFacts(x, c.companyId);
    if (!f) return null;
    const rc: RawContact = { key: c.key, keys: keysOf(c), name: c.name, nameKey: c.nameKey, title: c.title, companyId: c.companyId, src, member: null, label: "Connected" };
    if (personShows(x, rc, priv) === "never") return null;
    return { key: c.key, keys: rc.keys, name: c.name, title: c.title ?? "", company: f.locked ? LOCKED_COMPANY : f.name, src, co: f.id, coSay: coWord(f) };
  };
  for (const c of contacts) {
    if (!c.companyId) continue;
    const src = srcOf(c.src);
    if (src.includes("google")) google++;
    if (src.includes("file")) file++;
  }
  const people = contacts.map(personOf).filter((p): p is Person => !!p);
  const hidden = new Set(sh.hidden);
  const isHidden = (p: Person) => p.keys.some((k) => hidden.has(k));
  const pods = podsOf(x.s.pods, x.me.id).map((p) => ({ id: p.id, name: nameOf(x, p), share: p.members.find((m) => m.id === x.me.id)?.share ?? null, names: givesNames(p, x.me.id, x.out) }));
  const strip = ({ keys: _keys, src: _src, co: _co, coSay: _say, ...p }: Person) => p;
  // The preview is what leaves: nothing while the member shares with no pod, only the sources left on, nobody hidden.
  const sharing = pods.some((p) => p.share === true || p.names);
  const reach = pods.some((p) => p.names);
  const leaves = sharing ? (sh.google ? people : (files ?? []).map(personOf).filter((p): p is Person => !!p)).filter((p) => !isHidden(p) && p.src.some((k) => sh[k])) : [];
  // On a yes to a count alone a pod-mate sees a count at a company, so the preview is counts.
  const byCo = new Map<string, { company: string; n: number }>();
  for (const p of leaves) byCo.set(p.co, { company: p.coSay, n: (byCo.get(p.co)?.n ?? 0) + 1 });
  const previewCounts = [...byCo.values()].sort((a, b) => b.n - a.n || a.company.localeCompare(b.company)).slice(0, 3);
  return {
    /** Names may pass in pods now: the switch for them shows, on when they agreed and left it on. */
    on,
    names: x.out(x.me.id),
    /** The preview is people: names are on in at least one pod. */
    reach,
    sharing,
    google: sh.google,
    file: sh.file,
    counts: { google, file },
    pods,
    hidden: people.filter(isHidden).map(strip),
    people: people.filter((p) => !isHidden(p)).slice(0, 400).map(strip),
    preview: reach ? leaves.slice(0, 3).map(strip) : [],
    previewCounts: reach ? [] : previewCounts,
  };
}

export async function memberSearch(token: string | null, id: unknown, q: unknown) {
  const x = await ctxOf(token);
  const p = myPod(x, id);
  const t = norm(String(q ?? "").slice(0, 60));
  if (t.length < 2) return { members: [] };
  const out: { id: string; name: string; title: string; fn: string | null; pic: Pic; state: "in" | "invited" | "free" }[] = [];
  for (const m of x.idx.all) {
    if (out.length >= 8) break;
    if (m.id === x.me.id || !memberShows(x.s, x.idx, m.id) || blockedBy(x.s, m.id, x.me.id)) continue;
    const name = T.memberNameFor(x.seed, x.s, m, x.me.id);
    if (!norm(name).includes(t)) continue;
    out.push({ id: T.pubId(m.id), name, title: ownTitle(x.s.profiles[m.id]), fn: fnOfMember(x.s, m), pic: picFor(x.s.profiles[m.id]?.picture, m.id, photoShows(x.s, m.id, x.me.id), T.pubId), state: isMember(p, m.id) ? "in" : p.invites.some((i) => i.to === m.id) ? "invited" : "free" });
  }
  return { members: out };
}

/* ---------- changes ---------- */

export type PodOp =
  | { op: "start"; name?: unknown }
  | { op: "invite"; pod: unknown; member: unknown }
  | { op: "uninvite"; pod: unknown; member: unknown }
  | { op: "join"; pod: unknown; link?: unknown; share: unknown; names?: unknown }
  | { op: "decline"; pod: unknown }
  | { op: "leave"; pod: unknown }
  | { op: "remove"; pod: unknown; member: unknown }
  | { op: "rename"; pod: unknown; name: unknown }
  | { op: "share"; pod: unknown; on: unknown; names?: unknown; google?: unknown }
  | { op: "keepCount"; pod: unknown }
  | { op: "names"; pod: unknown; on: unknown }
  | { op: "source"; source: unknown; on: unknown }
  | { op: "hide"; key: unknown; on: unknown }
  | { op: "ask"; pod: unknown; mate: unknown; key: unknown; company: unknown }
  | { op: "answer"; conv: unknown; answer: unknown }
  | { op: "need"; pod: unknown; company: unknown; fns: unknown; note?: unknown }
  | { op: "card"; pod: unknown; company: unknown }
  | { op: "move"; pod: unknown; card: unknown; column: unknown; from?: unknown }
  | { op: "archive"; pod: unknown; card: unknown; on: unknown; why?: unknown; from?: unknown }
  | { op: "help"; pod: unknown; card: unknown; on: unknown }
  | { op: "filter"; pod: unknown; filter: unknown }
  | { op: "hideCard"; pod: unknown; card: unknown; on: unknown }
  | { op: "plan"; pod: unknown; company: unknown }
  | { op: "step"; pod: unknown; company: unknown; text: unknown; owner: unknown }
  | { op: "stepStatus"; pod: unknown; company: unknown; step: unknown; status: unknown }
  | { op: "pitch"; pod: unknown; company: unknown; team: unknown }
  | { op: "rate"; pod: unknown; pitch: unknown; amount: unknown; unit?: unknown }
  | { op: "shareDeal"; pod: unknown; company: unknown }
  | { op: "talk"; pod: unknown; text: unknown; cid?: unknown; share?: unknown; re?: unknown }
  | { op: "unsend"; pod: unknown; id: unknown }
  | { op: "read"; pod: unknown }
  | { op: "newLink"; pod: unknown }
  | { op: "linkOff"; pod: unknown };

const store = (s: State): PodStore => (s.pods ??= { list: [], share: {} });

/** A company's internal id from its public id, among what the viewer's pod can reach or any company on Merlin. */
function companyOf(g: Graph, pub: unknown): string {
  const want = String(pub ?? "").slice(0, 80);
  for (const id of g.companies.keys()) if (T.pubId(id) === want) return id;
  throw new ActionError("That company isn't on Merlin anymore.");
}
const memberOfPub = (p: StoredPod, pub: unknown) => p.members.find((m) => T.pubId(m.id) === String(pub ?? ""))?.id ?? null;

export interface PodActResult {
  message: string;
  pod?: string;
  proposal?: string;
  /** The card changed under the member: nothing was applied, and `fresh` is the pod as it stands. */
  stale?: boolean;
  fresh?: PodPageView;
}
export async function podAct(token: string | null, a: PodOp): Promise<PodActResult> {
  if (!podsOn()) throw new ActionError("Pods aren't on yet.");
  const pitchAfter: { company?: string; title?: string } = {};
  // An intro ask reads the pod-mate's contacts and Hide the member's own, which read their Crystal Ball: warmed here, before
  // the write, never worked out inside it.
  type People = ReturnType<typeof contactsOf>["contacts"];
  let warmed: { to: string; all: People; files: People } | null = null;
  if (a.op === "hide" || a.op === "ask") {
    const [seed0, s0] = await Promise.all([loadSeed(), loadState()]);
    const me0 = memberByToken(seed0, token, s0);
    const p0 = me0 && a.op === "ask" ? podById(s0, a.pod) : undefined;
    const to0 = a.op === "hide" ? me0?.id : p0 && me0 && isMember(p0, me0.id) ? memberOfPub(p0, a.mate) : null;
    const m0 = to0 ? T.memberIndex(seed0, s0).byId.get(to0) : undefined;
    if (m0) warmed = { to: m0.id, all: (await contactsReady(seed0, s0, m0)).contacts, files: a.op === "ask" ? await filesContactsReady(seed0, s0, m0) : [] };
  }
  const out = await T.mutate((s, seed): { message: string; pod?: string; stale?: boolean } => {
    const me = memberByToken(seed, token, s);
    if (!me) throw new ActionError(SIGNED_OUT);
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const st = store(s);
    // A board stored with the old stages (Targets, Active, In) takes the pipeline's on the next change. Nothing is dropped.
    for (const p of st.list) migrateBoard(p);
    const idx = T.memberIndex(seed, s);
    const g = T.graph(seed, s);
    const first = (id: string) => T.firstName(T.memberNameById(seed, s, id, me.id));
    const mine = (id: unknown) => {
      const p = st.list.find((x) => x.id === String(id ?? ""));
      if (!p || !isMember(p, me.id)) throw new PodDenied(GONE);
      return p;
    };
    const lead = (p: StoredPod) => {
      if (p.leader !== me.id) throw new ActionError(`Only ${first(p.leader)} can do that. ${first(p.leader)} leads this pod.`);
    };
    const on = namesOn();
    const out = namesOut(s);
    const who = (id: string | undefined) => (!id ? "A pod-mate" : id === me.id ? "You" : first(id));
    /** The stage the member acted on, when their screen said one (an old screen may still say Targets, Active or In). */
    const seen = (v: unknown): BoardColumn | null => (typeof v === "string" && v ? columnOf({ column: v }) : null);
    /** The card isn't where the member's screen showed it: nothing is applied, and they are told what changed. */
    const changedUnder = (p: StoredPod, c: BoardCard, from: BoardColumn | null): { message: string; pod: string; stale: true } | null => {
      if (c.archived && from) return { message: `${who(c.archived.by)} archived this card first. Nothing changed. Bring it back from Archived.`, pod: p.id, stale: true };
      if (from && columnOf(c) !== from) return { message: `${who(c.moved?.by)} moved this card to ${columnLabel(columnOf(c))} first. Nothing changed.`, pod: p.id, stale: true };
      return null;
    };
    const archive = (p: StoredPod, c: BoardCard, why: BoardClose | undefined) => {
      c.archived = { by: me.id, at: now, ...(why ? { why } : {}) };
      // The oldest archived cards go past ARCHIVE_KEEP.
      const old = archivedCards(p).sort((x, y) => x.archived!.at.localeCompare(y.archived!.at));
      const drop = new Set(old.slice(0, Math.max(0, old.length - ARCHIVE_KEEP)).map((x) => x.id));
      if (drop.size) p.board.cards = p.board.cards.filter((x) => !drop.has(x.id));
      p.version++;
      return { message: why ? `Marked ${closeLabel(why).toLowerCase()}. The card is in Archived.` : "You can bring it back any time from Archived.", pod: p.id };
    };
    switch (a.op) {
      case "start": {
        if (podsOf(st, me.id).length >= PODS_PER_MEMBER) throw new ActionError(PODS_FULL);
        const icp = T.idealFor(seed, s, me.id).icp;
        const name = cleanName(a.name) || podNameOf(icp);
        const p = newPod(newId("pod"), name, me.id, icp, randomBytes(12).toString("base64url"), now);
        st.list.push(p);
        return { message: `${name} is started.`, pod: p.id };
      }
      case "invite": {
        const p = mine(a.pod);
        lead(p);
        const m = idx.all.find((x) => T.pubId(x.id) === String(a.member ?? ""));
        if (!m || !memberShows(s, idx, m.id)) throw new ActionError("That member isn't on Merlin.");
        if (isMember(p, m.id)) return { message: `${first(m.id)} is in the pod already.`, pod: p.id };
        if (p.invites.some((i) => i.to === m.id)) return { message: `${first(m.id)} is invited already.`, pod: p.id };
        // They blocked this leader: refused in the words of any member who can't be invited, so the block isn't told.
        if (blockedBy(s, m.id, me.id)) throw new ActionError("That member isn't on Merlin.");
        if (roomLeft(p) <= 0) throw new ActionError(POD_FULL);
        p.invites.push({ to: m.id, by: me.id, at: now });
        logPush(p, { kind: "invited", who: m.id, by: me.id, at: now });
        p.version++;
        return { message: `Invite sent to ${first(m.id)}.`, pod: p.id };
      }
      case "uninvite": {
        const p = mine(a.pod);
        lead(p);
        for (const i of p.invites.filter((i) => T.pubId(i.to) === String(a.member ?? ""))) logPush(p, { kind: "uninvited", who: i.to, by: me.id, at: now });
        p.invites = p.invites.filter((i) => T.pubId(i.to) !== String(a.member ?? ""));
        p.version++;
        return { message: "Invite taken back.", pod: p.id };
      }
      case "join": {
        const p = st.list.find((x) => x.id === String(a.pod ?? ""));
        if (!p) throw new PodDenied(NO_LINK);
        if (isMember(p, me.id)) return { message: "You're in this pod already.", pod: p.id };
        // A member's own invite lets them in. Else a link that works, and never for a member the leader removed.
        const invited = invitedNow(p, me.id);
        if (!invited) {
          const c = linkCheck(p, a.link, nowMs, me.id);
          if (c === "unknown") throw new PodDenied(NO_LINK);
          if (c === "expired") throw new PodDenied(expiredLine(first(p.leader)));
        }
        if (podsOf(st, me.id).length >= PODS_PER_MEMBER) throw new ActionError(PODS_FULL);
        p.invites = p.invites.filter((i) => i.to !== me.id);
        if (p.members.length + p.invites.length >= POD_MAX) throw new ActionError(POD_FULL);
        p.members.push({ id: me.id, at: now, share: a.share === true ? true : a.share === false ? false : null });
        p.events.push({ kind: "joined", who: me.id, at: now });
        if (invited) {
          if (p.removed) delete p.removed[me.id];
        } else {
          const l = keepLinks(p).find((x) => x.key === String(a.link));
          if (l && !l.used.includes(me.id)) l.used.push(me.id);
        }
        logPush(p, { kind: "joined", who: me.id, by: me.id, at: now, via: invited ? "invite" : "link" });
        p.version++;
        return { message: `You joined ${nameOf({ seed, s, me }, p)}.`, pod: p.id };
      }
      case "decline": {
        const p = st.list.find((x) => x.id === String(a.pod ?? ""));
        if (p?.invites.some((i) => i.to === me.id)) {
          p.invites = p.invites.filter((i) => i.to !== me.id);
          p.version++;
        }
        return { message: "Invite turned down." };
      }
      case "leave": {
        const p = mine(a.pod);
        leavePod(p, me.id, now);
        logPush(p, { kind: "left", who: me.id, by: me.id, at: now });
        st.list = st.list.filter((x) => x.members.length > 0);
        return { message: `You left ${nameOf({ seed, s, me }, p)}.` };
      }
      case "remove": {
        const p = mine(a.pod);
        lead(p);
        const id = memberOfPub(p, a.member);
        if (!id || id === me.id) throw new ActionError("That pod-mate isn't in this pod.");
        removeFromPod(p, id, me.id, now);
        return { message: `${first(id)} is out of the pod. You no longer see who they know.`, pod: p.id };
      }
      case "newLink": {
        const p = mine(a.pod);
        lead(p);
        keepLinks(p);
        const was = currentLink(p, nowMs);
        if (was) linkOff(p, was, now);
        const key = randomBytes(12).toString("base64url");
        keepLinks(p).push({ key, by: me.id, at: now, exp: linkExp(now), used: [] });
        if (p.links!.length > 50) p.links = p.links!.slice(-50);
        p.link = key;
        logPush(p, { kind: "linkMade", who: "", by: me.id, at: now });
        p.version++;
        return { message: `Your new link works for ${LINK_DAYS} days.`, pod: p.id };
      }
      case "linkOff": {
        const p = mine(a.pod);
        lead(p);
        keepLinks(p);
        const was = currentLink(p, nowMs);
        if (!was) return { message: "The invite link is off.", pod: p.id };
        linkOff(p, was, now);
        logPush(p, { kind: "linkOff", who: "", by: me.id, at: now });
        p.version++;
        return { message: "The invite link no longer works.", pod: p.id };
      }
      case "rename": {
        const p = mine(a.pod);
        lead(p);
        const name = cleanName(a.name);
        if (!name) throw new ActionError("Give the pod a name.");
        p.name = name;
        p.version++;
        return { message: "Renamed.", pod: p.id };
      }
      case "share": {
        const p = mine(a.pod);
        const m = p.members.find((x) => x.id === me.id)!;
        // Names only when the words they tapped said names: a page left open from before still says a count, and gets one.
        const byName = a.on === true && a.names === true && out(me.id);
        m.share = a.on === true;
        if (byName) m.named = true;
        else delete m.named;
        // The card on the pod names Google too, so its yes covers the Google they have now.
        if (byName && a.google === true) coverGoogle(s, me.id, nowMs);
        p.version++;
        const say = shareCopy(a.on === true ? byName : out(me.id));
        return { message: m.share ? say.saidYes : say.saidNo, pod: p.id };
      }
      case "keepCount": {
        const p = mine(a.pod);
        const m = p.members.find((x) => x.id === me.id)!;
        if (m.share === true && m.named !== true) m.named = false;
        p.version++;
        return { message: NAMES_HERE.kept, pod: p.id };
      }
      case "names": {
        // The one switch, every pod at once. Off, a yes to a count stays as it was.
        if (!setNames(s, me.id, a.on === true, nowMs)) throw new ActionError("Names can't show in pods yet.");
        return { message: a.on === true ? NAMES_SWITCH.on : NAMES_SWITCH.off };
      }
      case "source": {
        const k = a.source === "google" ? "google" : a.source === "file" ? "file" : null;
        if (!k) throw new ActionError("That didn't go through. Refresh the page and try again.");
        st.share[me.id] = { ...shareOf(st, me.id), [k]: a.on === true };
        // Their own yes to Google, for a member who agreed: it covers the connection they have now.
        if (k === "google" && a.on === true) coverGoogle(s, me.id, nowMs);
        for (const p of podsOf(st, me.id)) p.version++;
        return { message: a.on === true ? "Shown to your pods again." : "Hidden from your pods." };
      }
      case "hide": {
        const key = String(a.key ?? "").slice(0, 200);
        if (!key) throw new ActionError("That didn't go through. Refresh the page and try again.");
        const sh = shareOf(st, me.id);
        const hidden = new Set(sh.hidden);
        // Every key this person has, so hiding them holds whichever source leads them later, and Show again undoes all of it.
        const same = warmed?.to === me.id ? warmed.all.find((c) => keysOf(c).includes(key)) : undefined;
        for (const k of new Set([key, ...(same ? keysOf(same) : [])])) {
          if (a.on === false) hidden.delete(k);
          else hidden.add(k);
        }
        st.share[me.id] = { ...sh, hidden: [...hidden].slice(-2000) };
        for (const p of podsOf(st, me.id)) p.version++;
        return { message: a.on === false ? "Shown to your pods again." : "Hidden from your pods." };
      }
      case "ask": {
        if (!on) throw new ActionError("Intro asks open when names show in pods.");
        const p = mine(a.pod);
        const to = memberOfPub(p, a.mate);
        if (!to || to === me.id) throw new ActionError("That pod-mate isn't in this pod.");
        if (!contactsFlow(p, me.id, to, out)) throw new ActionError(`${first(to)} isn't sharing who they know with you.`);
        if (!namesFlow(p, me.id, to, out)) throw new ActionError(`${first(to)} shares a count with you, never who.`);
        // Someone the pod-mate blocked opens no conversation with them: the words of any conversation that isn't taken.
        if (blockedBy(s, to, me.id)) throw new ActionError(NOT_TAKING);
        const co = companyOf(g, a.company);
        // A company locked for the member: who is there is never said, so there is nobody to ask for yet.
        if (T.identityHidden(g, s, idx, T.tracksOf(seed, s), me, co)) throw new ActionError("Open this company first, then ask.");
        const key = String(a.key ?? "").slice(0, 200);
        const sh = sharesIn(s, p, to, out);
        if (warmed?.to !== to) throw new ActionError("That didn't go through. Try again in a moment.");
        // Google gone since: the file's people only.
        const google = sh.google && !!(s as State & { network?: Record<string, unknown> }).network?.[to];
        const c = (google ? warmed.all : warmed.files).find((x) => (askKey(to, x.key) === key || x.key === key) && x.companyId === co);
        if (!c || keysOf(c).some((k) => sh.hidden.includes(k)) || !srcOf(c.src).some((k) => sh[k])) throw new ActionError(`${first(to)} doesn't show that person anymore.`);
        if (p.asks.filter((x) => x.by === me.id && x.status === "open").length >= 20) throw new ActionError("You have 20 intro asks waiting. Wait for answers first.");
        if (p.asks.some((x) => x.by === me.id && x.to === to && x.key === c.key && x.status === "open")) return { message: `You asked ${first(to)} already.`, pod: p.id };
        const askId = newId("pa");
        const conv: StoredConversation = { id: newId("cv"), a: me.id, b: to, about: { companyId: co, engagementId: "" }, kind: "pod", podAsk: { pod: p.id, ask: askId, title: cleanText(c.title || "Someone", 80), status: "open" }, messages: [], readAt: { a: now }, status: "open", createdAt: now };
        (s.conversations ??= []).push(conv);
        p.asks.push({ id: askId, by: me.id, to, companyId: co, key: c.key, conv: conv.id, at: now, status: "open", src: srcOf(c.src) });
        p.version++;
        return { message: `Asked ${first(to)} for an intro in Messages.`, pod: p.id };
      }
      case "answer": {
        const conv = (s.conversations ?? []).find((c) => c.id === String(a.conv ?? ""));
        if (!conv?.podAsk || conv.b !== me.id) throw new ActionError("That ask isn't there anymore.");
        const p = st.list.find((x) => x.id === conv.podAsk!.pod);
        const ask = p?.asks.find((x) => x.id === conv.podAsk!.ask);
        const ans = a.answer === "made" ? "made" : "no";
        conv.podAsk.status = ans;
        if (ask) ask.status = ans;
        if (p) p.version++;
        if (ans === "no") {
          conv.status = "closed";
          conv.closedBy = me.id;
        }
        return { message: ans === "made" ? `${first(conv.a)} can see you made the intro.` : "The ask is closed." };
      }
      case "need": {
        const p = mine(a.pod);
        const co = companyOf(g, a.company);
        // Only a pod-mate inside the client (a seat held or holding there) tells the pod what it needs.
        const seats = seatsOf(g, s, me.id);
        if (!seats.has(co)) throw new ActionError("Only a pod-mate with a seat there can say what the company needs.");
        const fns = (Array.isArray(a.fns) ? a.fns : []).map(String).filter((f) => NEED_FUNCTIONS.includes(f));
        if (!fns.length) throw new ActionError("Pick a function.");
        if (fns.length > NEEDS_PICK) throw new ActionError(`Pick up to ${NEEDS_PICK}.`);
        const note = cleanText(a.note, NOTE_MAX);
        const forIds = p.members.filter((m) => m.id !== me.id && fns.includes(fnOfMember(s, idx.byId.get(m.id) ?? me) ?? "")).map((m) => m.id);
        // The same member raising the same function at the same company gets the card that is there, never a second one.
        const mineHere = p.board.cards.filter((c) => c.fromInside && c.by === me.id && c.companyId === co);
        const raised = new Set(mineHere.flatMap((c) => c.fns ?? []));
        const fresh = fns.filter((f) => !raised.has(f));
        if (!fresh.length) {
          const back = mineHere.find((c) => c.archived && fns.some((f) => (c.fns ?? []).includes(f)));
          if (back && !mineHere.some((c) => !c.archived && fns.some((f) => (c.fns ?? []).includes(f)))) {
            if (liveCards(p).length >= CARDS_MAX) throw new ActionError(CARDS_FULL);
            delete back.archived;
            p.version++;
            return { message: "The card is back on the board.", pod: p.id };
          }
          return { message: "The card is already on the board.", pod: p.id };
        }
        if (liveCards(p).length >= CARDS_MAX) throw new ActionError(CARDS_FULL);
        const freshFor = p.members.filter((m) => m.id !== me.id && fresh.includes(fnOfMember(s, idx.byId.get(m.id) ?? me) ?? "")).map((m) => m.id);
        p.needs.push({ id: newId("pn"), by: me.id, companyId: co, fns: fresh, note, at: now });
        p.board.cards.push({ id: newId("bc"), companyId: co, column: "suggested", by: me.id, at: now, for: freshFor, helping: [me.id], fromInside: true, fns: fresh, note });
        p.version++;
        return { message: freshFor.length ? `It's on the board for ${freshFor.map(first).join(" and ")}.` : "It's on the board, but nobody in the pod covers that yet.", pod: p.id };
      }
      case "card": {
        const p = mine(a.pod);
        const co = companyOf(g, a.company);
        if (liveCards(p).some((c) => c.companyId === co)) return { message: "On the board already.", pod: p.id };
        if (liveCards(p).length >= CARDS_MAX) throw new ActionError(CARDS_FULL);
        // An archived card for this company comes back, so one company never has two cards for the same thing.
        const back = archivedCards(p).filter((c) => c.companyId === co && !c.fromInside).sort((x, y) => y.archived!.at.localeCompare(x.archived!.at))[0];
        if (back) {
          delete back.archived;
          p.version++;
          return { message: `Back on the board, in ${columnLabel(columnOf(back))}.`, pod: p.id };
        }
        p.board.cards.push({ id: newId("bc"), companyId: co, column: "reach", by: me.id, at: now, for: [me.id], helping: [] });
        p.version++;
        return { message: "Added to the board.", pod: p.id };
      }
      case "move": {
        const p = mine(a.pod);
        const c = p.board.cards.find((x) => x.id === String(a.card ?? ""));
        const to = typeof a.column === "string" ? a.column : "";
        const col = isBoardColumn(to) ? to : !isBoardClose(to) && ["targets", "active", "in"].includes(to) ? columnOf({ column: to }) : null;
        if (!c || (!col && !isBoardClose(to))) throw new ActionError("That card isn't there anymore.");
        const under = changedUnder(p, c, seen(a.from));
        if (under) return under;
        if (c.archived) throw new ActionError("That card is archived. Bring it back first.");
        // Lost and Not now take the card off the columns, into Archived, with that reason.
        if (isBoardClose(to)) return archive(p, c, to);
        if (columnOf(c) === col) return { message: "", pod: p.id };
        c.column = col!;
        c.moved = { by: me.id, at: now };
        p.version++;
        return { message: `Moved to ${columnLabel(col!)}.`, pod: p.id };
      }
      case "archive": {
        const p = mine(a.pod);
        const c = p.board.cards.find((x) => x.id === String(a.card ?? ""));
        if (!c) throw new ActionError("That card isn't there anymore.");
        if (a.on === false) {
          if (!c.archived) return { message: "On the board already.", pod: p.id };
          if (liveCards(p).length >= CARDS_MAX) throw new ActionError(CARDS_FULL);
          delete c.archived;
          p.version++;
          return { message: `Back on the board, in ${columnLabel(columnOf(c))}.`, pod: p.id };
        }
        const under = changedUnder(p, c, seen(a.from));
        if (under) return under;
        if (c.archived) return { message: "Archived already.", pod: p.id };
        return archive(p, c, isBoardClose(a.why) ? a.why : undefined);
      }
      case "help": {
        const p = mine(a.pod);
        const c = p.board.cards.find((x) => x.id === String(a.card ?? ""));
        if (!c) throw new ActionError("That card isn't there anymore.");
        c.helping = a.on === false ? c.helping.filter((x) => x !== me.id) : [...new Set([...c.helping, me.id])];
        p.version++;
        return { message: a.on === false ? "You're off this one." : "You're helping on this one.", pod: p.id };
      }
      case "filter": {
        const p = mine(a.pod);
        const f = a.filter === "mine" || a.filter === "helping" ? a.filter : "all";
        p.board.prefs[me.id] = { hidden: p.board.prefs[me.id]?.hidden ?? [], filter: f };
        return { message: "", pod: p.id };
      }
      case "hideCard": {
        const p = mine(a.pod);
        const id = String(a.card ?? "");
        const pr = (p.board.prefs[me.id] ??= { filter: "all", hidden: [] });
        pr.hidden = a.on === false ? pr.hidden.filter((x) => x !== id) : [...new Set([...pr.hidden, id])];
        return { message: a.on === false ? "Back on your board." : "Hidden from your board.", pod: p.id };
      }
      case "plan": {
        const p = mine(a.pod);
        const co = companyOf(g, a.company);
        // One plan per company: opening it again (a second tap, a retry, a plan link) reuses the plan and changes nothing.
        if (!p.plans[co]) {
          p.plans[co] = { steps: [], at: now };
          p.version++;
        }
        return { message: "", pod: p.id };
      }
      case "step": {
        const p = mine(a.pod);
        const co = companyOf(g, a.company);
        const pl = (p.plans[co] ??= { steps: [], at: now });
        const text = cleanText(a.text, STEP_MAX);
        if (!text) throw new ActionError("Write the step.");
        if (pl.steps.length >= STEPS_MAX) throw new ActionError(`A plan holds up to ${STEPS_MAX} steps.`);
        const owner = memberOfPub(p, a.owner) ?? me.id;
        pl.steps.push({ id: newId("ps"), text, owner, status: "todo" });
        p.version++;
        return { message: "Step added.", pod: p.id };
      }
      case "stepStatus": {
        const p = mine(a.pod);
        const co = companyOf(g, a.company);
        const step = p.plans[co]?.steps.find((x) => x.id === String(a.step ?? ""));
        const status: StepStatus | null = a.status === "todo" || a.status === "doing" || a.status === "done" ? a.status : null;
        if (!step || !status) throw new ActionError("That step isn't there anymore.");
        step.status = status;
        p.version++;
        return { message: "", pod: p.id };
      }
      case "pitch": {
        const p = mine(a.pod);
        const co = companyOf(g, a.company);
        const team = (Array.isArray(a.team) ? a.team : [])
          .map((t: { id?: unknown; seat?: unknown; hours?: unknown }) => ({ id: memberOfPub(p, t?.id), seat: cleanText(t?.seat, 60), hours: Math.max(1, Math.min(40, Math.round(Number(t?.hours) || 0))) }))
          .filter((t): t is { id: string; seat: string; hours: number } => !!t.id && t.id !== me.id);
        if (!team.length) throw new ActionError("Pick at least one pod-mate.");
        if (team.length > PITCH_PICK) throw new ActionError(`Pick up to ${PITCH_PICK}.`);
        const pt = { id: newId("pp"), by: me.id, companyId: co, team, at: now };
        p.pitches.push(pt);
        // The notice's words are made for each reader (talkText): nothing about the company is stored in it, so a locked
        // company's name never reaches a pod-mate who can't see it.
        const node = g.companies.get(co);
        const lockedForMe = !node || T.identityHidden(g, s, idx, T.tracksOf(seed, s), me, co);
        const mineName = lockedForMe ? coWord({ locked: true, name: describeCompany(node ? T.live(node, s, "industry") : null, node ? T.live(node, s, "employees") : null) }) : node!.name;
        p.talk.messages.push({ id: newId("pm"), by: me.id, at: now, text: "I started a pod proposal. Please review.", pitch: pt.id });
        p.talk.messages = keepTalk(p.talk.messages);
        p.version++;
        pitchAfter.company = T.pubId(co);
        pitchAfter.title = `Pod proposal for ${mineName}`;
        (pitchAfter as { id?: string }).id = pt.id;
        return { message: "Sent to the pod to review.", pod: p.id };
      }
      case "rate": {
        // A member's own rate for their own part in a pitch. Private: stored by member, served back to that member only.
        const p = mine(a.pod);
        const pt = p.pitches.find((y) => y.id === String(a.pitch ?? ""));
        if (!pt || (pt.by !== me.id && !pt.team.some((t) => t.id === me.id))) throw new ActionError("That pitch isn't yours to add a rate to.");
        const amount = Math.round(Number(a.amount));
        if (a.amount === null || a.amount === "" || amount === 0) {
          if (pt.rates) pt.rates = Object.fromEntries(Object.entries(pt.rates).filter(([k]) => k !== me.id));
          return { message: "Your rate is off this pitch.", pod: p.id };
        }
        if (!Number.isFinite(amount) || amount < 1 || amount > RATE_MAX) throw new ActionError("Type your rate as a number of dollars, like 150.");
        (pt.rates ??= {})[me.id] = { amount, unit: isRateUnit(a.unit) ? a.unit : "hour" };
        return { message: "Only you see your rate.", pod: p.id };
      }
      case "shareDeal": {
        // A deal from the member's own pipeline, onto the pod's board at the deal's stage, with the member as owner.
        const p = mine(a.pod);
        const co = companyOf(g, a.company);
        const entry = entryAt(s.pipeline?.[me.id], co);
        if (!entry) throw new ActionError("That company isn't in your pipeline.");
        const col: BoardColumn | null = entry.stage === "quiet" ? "sent" : isBoardColumn(entry.stage) ? entry.stage : null;
        if (!col) throw new ActionError("That deal is closed. Share a deal that is still open.");
        // A company already on the board is never added twice.
        const there = liveCards(p).find((c) => c.companyId === co);
        if (there) return { message: `On ${nameOf({ seed, s, me }, p)}'s board already, in ${columnLabel(columnOf(there))}.`, pod: p.id };
        if (liveCards(p).length >= CARDS_MAX) throw new ActionError(CARDS_FULL);
        const back = archivedCards(p).filter((c) => c.companyId === co && !c.fromInside).sort((x, y) => y.archived!.at.localeCompare(x.archived!.at))[0];
        if (back) {
          back.archived = undefined;
          back.column = col;
          back.moved = { by: me.id, at: now };
          back.for = [...new Set([...back.for, me.id])];
        } else p.board.cards.push({ id: newId("bc"), companyId: co, column: col, by: me.id, at: now, for: [me.id], helping: [] });
        p.version++;
        return { message: `${nameOf({ seed, s, me }, p)} can see it on the board, in ${columnLabel(col)}.`, pod: p.id };
      }
      case "talk": {
        const p = mine(a.pod);
        const share = a.share && msg2For(me) ? shareable(seed, s, me, a.share) : undefined;
        const text = share ? SHARED_SAY : cleanText(a.text, TALK_MAX);
        if (!text) throw new ActionError("Write a message first.");
        // The same words from the same member within 10 seconds are one message (a double tap, a retry): stored once.
        const nowMs = Date.parse(now);
        // A note with its own id (Messages) is told apart by that id instead, whenever it comes again.
        const cid = typeof a.cid === "string" ? a.cid : undefined;
        const twin = p.talk.messages.find((m) => m.by === me.id && !m.pitch && (cid ? m.cid === cid : m.text === text && m.co === share && nowMs - Date.parse(m.at) < 10_000));
        // An answer goes under the first message, whichever one of them was answered (RN_MSG2).
        const root = a.re && msg2For(me) ? rootOf(talkFor(s, p, me.id), a.re) : undefined;
        if (a.re && msg2For(me) && !twin && (!root || root.pitch)) throw new ActionError("That message isn't there anymore.");
        if (twin) {
          p.talk.readAt[me.id] = now;
          return { message: "", pod: p.id };
        }
        // A flood stops here, whichever way it comes in: this pod's own Talk, or Messages (lib/messages.ts). A retry of one that landed is not another.
        const full = countTalk(st, me.id, now);
        if (full) throw new ActionError(full);
        const id = newId("pm");
        const men = msg2For(me) && !share ? namedIn(text, p.members.filter((m) => m.id !== me.id).map((m) => ((name) => ({ id: m.id, name, first: T.firstName(name) }))(T.memberNameById(seed, s, m.id, me.id)))) : [];
        p.talk.messages.push({ id, by: me.id, at: now, text, ...(cid ? { cid } : {}), ...(share ? { co: share } : {}), ...(root ? { re: root.id } : {}), ...(men.length ? { men } : {}) });
        // Whoever is named hears it in the bell, and nowhere else. Who wrote it, and in which pod, is put in as they read the bell (lib/inbox.ts).
        for (const { id: to } of men) {
          const them = T.memberIndex(seed, s).byId.get(to);
          if (!them || !msg2For(them) || blockedBy(s, to, me.id)) continue;
          // One line a pod: the newest.
          if (s.inbox?.[to]) s.inbox[to] = s.inbox[to].filter((x) => !x.id.startsWith(`${MENTION}${p.id}:`));
          pushInbox(s, to, [{ id: `${MENTION}${p.id}:${id}`, at: now, kind: "mention", line: "You were mentioned in a pod", href: "/?p=messages" }]);
        }
        p.talk.messages = keepTalk(p.talk.messages);
        p.talk.readAt[me.id] = now;
        return { message: "", pod: p.id };
      }
      case "unsend": {
        const p = mine(a.pod);
        const i = p.talk.messages.findIndex((m) => m.id === String(a.id ?? ""));
        // Gone already (a second tap, or someone on another screen): nothing to do. Never another member's, never a pitch notice.
        if (i < 0) return { message: "", pod: p.id };
        const m = p.talk.messages[i]!;
        if (m.by !== me.id) throw new ActionError("You can only delete your own messages.");
        if (m.pitch || /^I started a pod proposal for /.test(m.text)) throw new ActionError("A pitch notice can't be deleted.");
        p.talk.messages.splice(i, 1);
        return { message: "Message deleted.", pod: p.id };
      }
      case "read": {
        const p = mine(a.pod);
        p.talk.readAt[me.id] = now;
        return { message: "", pod: p.id };
      }
      default:
        throw new ActionError("That didn't go through. Refresh the page and try again.");
    }
  });
  // Pitch as a pod: the joint proposal starts from the member's own Proposals (lib/proposals/store.ts createProposal), when their plan builds one.
  if (a.op === "pitch" && pitchAfter.company) {
    try {
      const { createProposal } = await import("../proposals/store");
      const rec = await createProposal(token, { companyId: pitchAfter.company, title: pitchAfter.title, source: "pod" });
      const pid = (pitchAfter as { id?: string }).id;
      await T.mutate((s) => {
        for (const p of s.pods?.list ?? []) for (const pt of p.pitches) if (pt.id === pid) pt.proposalId = rec.id;
      });
      return { ...out, message: "Your pod can review it now. The draft is in Proposals.", proposal: rec.id };
    } catch {
      return { ...out, message: "Sent to the pod to review." };
    }
  }
  // The card changed under the member: hand back the pod as it stands, so their screen is right at once.
  if (out.stale && out.pod) return { ...out, fresh: await podView(token, out.pod) };
  return out;
}

/* ---------- Messages: the pod's thread under Teams, and intro asks ---------- */

/**
 * The member's pods as group threads in Messages (kind team, `pod` set). `part`: only the last `n` messages of each (or of the one
 * `pod` named), or the `n` before one of them; `earlier` then says how many are left out. The rest is never made, so a long
 * conversation costs a read no more than a short one.
 */
export function podThreads(seed: Seed, s: State, me: Member, part?: { n: number; before?: string | null; pod?: string; /** Only these messages, all of them (RN_MSG2: one message, or it and its replies). */ pick?: (m: PodTalkMessage) => boolean }): ConversationRec[] {
  if (!podsOn()) return [];
  const out: ConversationRec[] = [];
  const msg2 = msg2For(me);
  let x: Ctx | null = null;
  const nowMs = Date.now();
  const ctx = () => (x ??= { seed, s, me, g: T.graph(seed, s), idx: T.memberIndex(seed, s), tracks: T.tracksOf(seed, s), nowMs, out: namesOut(s) });
  for (const p of podsOf(s.pods, me.id)) {
    if (part?.pod && p.id !== part.pod) continue;
    const read = p.talk.readAt[me.id] ?? "";
    const firsts = new Map<string, string>();
    const first = (id: string) => (firsts.has(id) ? firsts : firsts.set(id, T.firstName(T.memberNameById(seed, s, id, me.id)))).get(id)!;
    const names = p.members.filter((m) => m.id !== me.id).map((m) => first(m.id));
    const all = talkFor(s, p, me.id);
    const last = all[all.length - 1];
    const to = part?.before ? all.findIndex((m) => m.id === part.before) : all.length;
    const from = part ? Math.max(0, to - part.n) : 0;
    const talk = part?.pick ? all.filter(part.pick) : to < 0 ? [] : all.slice(from, to);
    const replies = msg2 ? repliesIn(all) : null;
    const seen = { me: me.id, pub: T.pubId, first, hides: (id: string) => blockedBy(s, me.id, id) };
    const name = nameOf({ seed, s, me }, p);
    const keeps = talkNearFull(p.talk.messages) ? { keeps: true as const } : {};
    const people = () => mateViews(ctx(), p).map((m) => ({ id: m.id, name: m.name, first: m.first, title: m.title, fn: m.fn, pic: m.pic, ...(m.me ? { me: true as const } : {}) }));
    out.push({
      id: `pod_${p.id}`,
      started: p.leader === me.id,
      kind: "team",
      pod: { id: p.id, members: names, ...keeps, ...(msg2 ? { people: people(), ...(p.leader === me.id ? { lead: true as const } : {}) } : {}) },
      with: { name, first: name, title: podCountSay({ size: p.members.length, room: roomLeft(p) }) },
      about: { companyId: "", engagementId: "", company: "", seat: null, years: null },
      messages: talk.map((m) => {
        const co = m.co && msg2 ? sharedCo(seed, s, me, m.co) : null;
        return { id: m.id, mine: m.by === me.id, at: m.at, ...(m.cid && m.by === me.id ? { cid: m.cid } : {}), ...(co ? { co } : {}), ...(replies ? moreFor(m, replies, seen) : {}), ...(msg2 && (m.pitch || /^I started a pod proposal for /.test(m.text)) ? { sys: true as const } : {}), text: m.co || m.pitch || /^I started a pod proposal for /.test(m.text) ? talkText(ctx(), p, m) : m.text, who: m.by === me.id ? "You" : first(m.by), mate: T.pubId(m.by), pic: picFor(s.profiles[m.by]?.picture, m.by, true, T.pubId) };
      }),
      ...(from > 0 ? { earlier: from } : {}),
      unread: all.filter((m) => m.by !== me.id && m.at > read).length,
      status: "open",
      canSend: true,
      updatedAt: last?.at ?? p.createdAt,
    });
  }
  return out;
}

/* ---------- Messages: what the pod is after, beside its conversation (RN_MSG2) ---------- */

export interface PodSideRow {
  id: string;
  name: string;
  locked?: true;
  /** Who in the pod has a way in, by today's rules for this viewer (lineFor). "" when nobody does. */
  line: string;
  stage: BoardColumn;
}
/** Companies of the board the panel shows. */
export const SIDE_ROWS = 4;
export interface PodSide {
  board: PodSideRow[];
  /** Companies on the board now, and the public ids of all of them: a shared company's card says it is there. */
  total: number;
  on: string[];
  /** For the one who leads it: who is invited and has not answered (public ids), and the link while it works. */
  invited: string[];
  link?: string;
}
/** GET ?side=<pod>: the board's companies furthest along, for the panel beside the pod's conversation. */
export async function podSide(token: string | null, id: unknown): Promise<PodSide> {
  const x = await ctxOf(token);
  if (!msg2For(x.me)) throw new PodDenied(GONE);
  const p = myPod(x, id);
  const live = liveCards(p);
  const lead = p.leader === x.me.id;
  const link = lead ? currentLink(p, x.nowMs)?.key : undefined;
  const rest = { total: live.length, on: live.map((c) => T.pubId(c.companyId)), invited: lead ? p.invites.filter((i) => memberShows(x.s, x.idx, i.to)).map((i) => T.pubId(i.to)) : [], ...(link ? { link } : {}) };
  if (!live.length) return { board: [], ...rest };
  const levels = levelsFor(x, p, await rawFor(x.seed, x.s, p, x.nowMs));
  const named = namedBy(x, p);
  const at = (c: BoardCard) => c.moved?.at ?? c.at;
  // Newest first: a company somebody just added or moved is what the pod is talking about.
  const rows = [...live].sort((a, b) => at(b).localeCompare(at(a))).slice(0, SIDE_ROWS);
  return {
    ...rest,
    board: rows.map((c) => {
      const f = companyRef(x, c.companyId);
      const top = sortTies(x, levels.get(c.companyId)?.ties ?? [])[0];
      return { id: f.id, name: f.locked ? HIDDEN_COMPANY : f.name, ...(f.locked ? { locked: true as const } : {}), line: top && top.level !== "none" ? lineFor(x, top.level, top.id, top.best, named, f.locked) : "", stage: columnOf(c) };
    }),
  };
}
