/**
 * What a member agreed to about their data, and what it turns on (owner, Dec 23, 2026).
 *
 *   - Privacy 1.8 covers a member who joined beside its line (lib/policy/words.ts JOIN_AGREE), and nobody else (covered).
 *     The time, the version and the Google connections it covers are kept.
 *   - A member who joined before is never asked and never treated as having agreed: their pods, counts and settings stay as
 *     they are. Names in my pods is theirs to turn on, with its words beside it. That is a yes to names in pods alone, not
 *     to 1.8, and turning it off takes it back whole.
 *   - Google connected later is covered only when its button said so (GOOGLE_POD_LINE); otherwise nothing from it shows by
 *     name until they turn it on.
 *   - What was off stays off: a pod they said no to, a person they hid, a source.
 *
 * Joining is recorded whatever RN_POD_REACH says; names show in a pod only while it is on.
 */
import { growOf, type GrowState } from "../growCore";
import { networkOn, type MemberNetwork } from "../google/types";
import { podReachOn, podsOf, podsOn, shareOf, type PodStore, type ShareSource } from "../pods/core";
import { JOINED_WITH, POLICY, atLeast } from "./core";

/** The version that says names show in pods. A yes to it holds under every later one. */
const NAMES_SINCE = "1.8";

export type AgreeHow = "join" | "switch";
export interface Agreement {
  /** The policy version in effect when they said it. */
  v: string;
  at: string;
  /** join: agreed to the policy as they joined. switch: turned names on in their pods, and agreed to nothing else. */
  how: AgreeHow;
  /** The Google connections it covers (GoogleLink.connectedAt), and when each was. */
  google?: { link: string; at: string }[];
}
type Has = { grow?: GrowState; pods?: PodStore; closures?: Record<string, unknown> };

const linksOf = (s: Has, id: string): string[] => {
  const n = networkOn() ? (s as { network?: Record<string, MemberNetwork> }).network?.[id] : undefined;
  return [n?.google?.connectedAt, n?.gmail?.connectedAt].filter((x): x is string => !!x);
};
/** Names may show in pods now (RN_PODS and RN_POD_REACH). */
export const namesLive = (): boolean => podReachOn();
/** Their yes to names in pods, however they gave it, or null. */
export const agreementOf = (s: Has, id: string): Agreement | null => {
  const a = s.grow?.agreed?.[id];
  return a && atLeast(a.v, NAMES_SINCE) ? a : null;
};
/** Privacy 1.8, or a later one, is the policy this member agreed to, as they joined. Everything 1.8 newly allows asks this, member by member. */
export const covered = (s: Has, id: string): boolean => agreementOf(s, id)?.how === "join";
/** Everything they connected at Google is covered by what they said yes to. Nothing connected: covered. */
export const googleCovered = (s: Has, id: string): boolean => {
  const has = new Set((agreementOf(s, id)?.google ?? []).map((x) => x.link));
  return linksOf(s, id).every((x) => has.has(x));
};
const saysNames = (s: Has, id: string): boolean => !!agreementOf(s, id) && shareOf(s.pods, id).names !== false;
/** Whose names may show to their pods: they said yes, their switch isn't off and their account isn't closed. Each pod's own no is lib/pods/core.ts givesNames. */
export function namesOut(s: Has): (id: string) => boolean {
  if (!namesLive()) return () => false;
  return (id) => saysNames(s, id) && !s.closures?.[id];
}
/** Whether someone `owner` had from `src` may still show by name: one of those sources is there now, on, and covered. */
export function stillShares(s: Has): (owner: string, src: readonly ShareSource[]) => boolean {
  return (owner, src) => {
    const sh = shareOf(s.pods, owner);
    const files = (s as { paths?: Record<string, { linkedin?: unknown; csv?: unknown }> }).paths?.[owner];
    return src.some((k) => sh[k] && (k === "google" ? linksOf(s, owner).length > 0 && googleCovered(s, owner) : !!(files?.linkedin || files?.csv)));
  };
}
/**
 * The line in Connect Google's pop-up is true for them: what they connect there shows by name. Only while names pass at all
 * (namesLive). A Google connected while they don't is not covered: if names pass later, it stays out until the member says so.
 */
export const googleLine = (s: Has, id: string): boolean => namesLive() && saysNames(s, id) && shareOf(s.pods, id).google;
/**
 * That line is true for them, and still they said no before: to a pod they are in ("Just show how many", or nothing at all), or to showing
 * the Google they have connected now. The pop-up's switch starts off. Their one switch off, or Google off as a source, and there is no line at all.
 */
export const googleNo = (s: Has, id: string): boolean => !googleCovered(s, id) || podsOf(s.pods, id).some((p) => p.members.some((m) => m.id === id && (m.share === false || m.named === false)));

const bump = (d: Has, id: string) => podsOf(d.pods, id).forEach((p) => void p.version++);
/** Keep their yes and the Google accounts connected now, in a draft state (inside T.mutate). A member covered by 1.8 stays so. */
function keep(d: Has, id: string, how: AgreeHow, nowMs: number, v: string = POLICY.version): void {
  const at = new Date(nowMs).toISOString();
  const was = agreementOf(d, id);
  const old = was?.google ?? [];
  const google = linksOf(d, id).map((link) => old.find((x) => x.link === link) ?? { link, at });
  (growOf(d).agreed ??= {})[id] = { ...(was ?? { v, at, how }), google };
  bump(d, id);
}
/** A new member joined beside the line. A form opened before 1.11 came out names 1.10 or 1.9, and that is what they agreed to. False, and nothing kept: it named no version, or another one. */
export function agreeAtJoin(d: Has, id: string, v: unknown, nowMs: number): boolean {
  if (typeof v !== "string" || (v !== POLICY.version && !JOINED_WITH.includes(v))) return false;
  keep(d, id, "join", nowMs, v);
  return true;
}
/**
 * The one switch, Names in my pods (Settings and the pod). On: its words say what shows, Google included. Off works whatever
 * else is true; for a member who joined before 1.8 it takes their whole yes back, so they are as they were.
 */
export function setNames(d: Has, id: string, on: boolean, nowMs: number): boolean {
  if (on && !namesLive()) return false;
  if (on) {
    keep(d, id, "switch", nowMs);
    // Its words speak of every pod: one that sees a count sees names too.
    for (const p of podsOf(d.pods, id)) for (const m of p.members) if (m.id === id && m.share === true) m.named = true;
  }
  else if (agreementOf(d, id)?.how === "switch") delete d.grow!.agreed![id];
  const st = (d.pods ??= { list: [], share: {} });
  const { names: _was, ...rest } = shareOf(st, id);
  st.share[id] = on ? rest : { ...rest, names: false };
  bump(d, id);
  return true;
}
/** Connected Google from a button that said its line, or turned it on in What you share: covered, for a member whose names show. */
export function coverGoogle(d: Has, id: string, nowMs: number): void {
  if (googleLine(d, id)) keep(d, id, agreementOf(d, id)!.how, nowMs);
}
