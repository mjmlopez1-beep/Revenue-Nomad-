/**
 * A member's agreement to the Privacy Policy, and what it turns on (owner, Dec 22, 2026): agreeing to 1.8 shows their pods
 * the names of people they know. At sign-up, on one screen on their next visit, or with the switch itself; each says so
 * beside its button (lib/policy/words.ts). A notice sent, or no answer, is never an agreement.
 *
 *   - Kept: when, to which version, how, and each Google connection it covers. Google connected later is covered only when
 *     its button said so (GOOGLE_POD_LINE); otherwise nothing from it shows by name until they agree to that.
 *   - Not now: Merlin opens, no name shows, and they are asked at most once more.
 *   - What was off stays off: a pod they said no to, a person they hid, a source, and the one switch for names.
 *   - Nothing is asked, kept or shown before names may pass (podReachOn).
 */
import { growOf, type GrowState } from "../growCore";
import { networkOn, type MemberNetwork } from "../google/types";
import { podReachOn, podsOf, shareOf, type PodStore } from "../pods/core";
import { POLICY, policyLive } from "./core";

export type AgreeHow = "join" | "screen" | "switch" | "connect";
export interface Agreement {
  /** The version they agreed to. */
  v: string;
  at: string;
  how: AgreeHow;
  /** The Google connections it covers (GoogleLink.connectedAt), and when each was. */
  google?: { link: string; at: string }[];
}
type Has = { grow?: GrowState; pods?: PodStore };
const DAY = 86_400_000;
/** Asked again this long after Not now, once. */
export const AGAIN_DAYS = 7;
export const ASKS = 2;

const linksOf = (s: Has, id: string): string[] => {
  const n = networkOn() ? (s as { network?: Record<string, MemberNetwork> }).network?.[id] : undefined;
  return [n?.google?.connectedAt, n?.gmail?.connectedAt].filter((x): x is string => !!x);
};
/** Names may pass in pods now. */
export const namesLive = (s: Has, nowMs: number): boolean => podReachOn(policyLive(s.grow, nowMs));
/** Their agreement to the version in effect, or null. */
export const agreementOf = (s: Has, id: string): Agreement | null => {
  const a = s.grow?.agreed?.[id];
  return a?.v === POLICY.version ? a : null;
};
/** Everything they connected at Google is covered by what they agreed to. Nothing connected: covered. */
export const googleCovered = (s: Has, id: string): boolean => {
  const has = new Set((agreementOf(s, id)?.google ?? []).map((x) => x.link));
  return linksOf(s, id).every((x) => has.has(x));
};
/** Whose names may show to their pods: they agreed, and their switch isn't off. Each pod's own no is lib/pods/core.ts givesNames. */
export function namesOut(s: Has, nowMs: number): (id: string) => boolean {
  if (!namesLive(s, nowMs)) return () => false;
  return (id) => !!agreementOf(s, id) && shareOf(s.pods, id).names !== false;
}
/** The line beside Connect Google is true for them: what they connect there shows by name. */
export const googleLine = (s: Has, id: string, nowMs: number): boolean => namesOut(s, nowMs)(id) && shareOf(s.pods, id).google;

export interface AgreeAsk {
  v: string;
  /** Google is connected, so the line says its contacts are included. */
  google?: true;
  /** They agreed before connecting Google: only Google is asked about. */
  only?: "google";
}
/** Me.agree: what the screen asks, or null. */
export function agreeAsk(s: Has, id: string, nowMs: number): AgreeAsk | null {
  if (!namesLive(s, nowMs)) return null;
  const agreed = !!agreementOf(s, id);
  if (agreed && (!googleLine(s, id, nowMs) || googleCovered(s, id))) return null;
  const l = s.grow?.later?.[id];
  if (l && (l.n >= ASKS || nowMs - Date.parse(l.at) < AGAIN_DAYS * DAY)) return null;
  const google = linksOf(s, id).length > 0 && shareOf(s.pods, id).google;
  return { v: POLICY.version, ...(google ? { google: true as const } : {}), ...(agreed ? { only: "google" as const } : {}) };
}

const bump = (d: Has, id: string) => podsOf(d.pods, id).forEach((p) => void p.version++);
/** Keep their agreement, in a draft state (inside T.mutate). False: nothing to agree to now, or `v` isn't the version in effect. */
export function agreeTo(d: Has, id: string, v: unknown, how: AgreeHow, nowMs: number): boolean {
  if (v !== POLICY.version || !namesLive(d, nowMs)) return false;
  const at = new Date(nowMs).toISOString();
  const was = agreementOf(d, id);
  const old = was?.google ?? [];
  const google = linksOf(d, id).map((link) => old.find((x) => x.link === link) ?? { link, at });
  const g = growOf(d);
  (g.agreed ??= {})[id] = { ...(was ?? { v: POLICY.version, at, how }), google };
  if (g.later) delete g.later[id];
  bump(d, id);
  return true;
}
/** Not now: nothing changes but when they may be asked again. */
export function agreeLater(d: Has, id: string, nowMs: number): boolean {
  if (!agreeAsk(d, id, nowMs)) return false;
  const l = (growOf(d).later ??= {});
  l[id] = { n: (l[id]?.n ?? 0) + 1, at: new Date(nowMs).toISOString() };
  return true;
}
/** The one switch (Settings and the pod). Off works whatever else is true. On is an agreement: its words say what it shows. */
export function setNames(d: Has, id: string, on: boolean, nowMs: number): boolean {
  if (on && !agreeTo(d, id, POLICY.version, "switch", nowMs)) return false;
  const st = (d.pods ??= { list: [], share: {} });
  const { names: _was, ...rest } = shareOf(st, id);
  st.share[id] = on ? rest : { ...rest, names: false };
  bump(d, id);
  return true;
}
/** Connected Google from a button that said its line: covered, for a member who agreed and still shows names. */
export function coverGoogle(d: Has, id: string, nowMs: number): void {
  if (googleLine(d, id, nowMs)) agreeTo(d, id, POLICY.version, "connect", nowMs);
}
