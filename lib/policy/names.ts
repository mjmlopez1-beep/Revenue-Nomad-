/**
 * "Can Merlin's emails name people you know?" (owner, Dec 22, 2026): the member's own answer, asked once for each time they
 * connect Google, and only of a member the policy that says so covers (lib/policy/agree.ts covered). Until they say yes, nothing from
 * their Google account is in a scheduled email (lib/cadence/own.ts). The answer belongs to the connection it was given on:
 * disconnected, or taken away at Google, it is gone, and a new connection is asked anew. Settings › Connections turns it on
 * and off.
 */
import { cadenceOn } from "../cadence/core";
import { growOf, type GrowState } from "../growCore";
import { hasContacts } from "../google/config";
import { networkOn, type MemberNetwork } from "../google/types";
import { monthlyOn } from "../inviteMonthlyCore";
import { covered } from "./agree";
import { POLICY } from "./core";

export interface NameAnswer {
  ok: boolean;
  at: string;
  /** The version of the policy it was answered under. */
  v: string;
  /** GoogleLink.connectedAt of the connection it is about. */
  link: string;
}
type Has = { grow?: GrowState };
const netOf = (s: Has, id: string) => (s as { network?: Record<string, MemberNetwork> }).network?.[id];
/** Google is connected with the member's contacts: null when it isn't, or was taken away at Google. */
const linkOf = (s: Has, id: string) => {
  const g = networkOn() ? netOf(s, id)?.google : undefined;
  return g && g.status !== "reconnect" && !g.goneAt && hasContacts(g.scopes) ? g : null;
};

/** Their answer about the Google account connected now, or null: not asked yet. */
export function nameAnswer(s: Has, id: string): NameAnswer | null {
  const a = s.grow?.nameOk?.[id];
  const g = linkOf(s, id);
  return a && g && a.link === g.connectedAt ? a : null;
}
export const nameYes = (s: Has, id: string): boolean => nameAnswer(s, id)?.ok === true;

/** Me.names: absent while there is nothing to answer. `ask`: not answered yet, so Home and the page after connecting ask. */
export function namesFor(s: Has, id: string, proven: boolean): { on: boolean; ask?: true } | null {
  if (!(cadenceOn() || monthlyOn()) || !covered(s, id) || !proven || !linkOf(s, id)) return null;
  const a = nameAnswer(s, id);
  return { on: !!a?.ok, ...(a ? {} : { ask: true as const }) };
}

/** A No here is a Not now on Home (lib/visitors/asks.ts): nothing else is asked for that day. */
export const namesAway = (s: Has, id: string): Record<string, string> => {
  const a = nameAnswer(s, id);
  return a && !a.ok ? { names: a.at } : {};
};

/** Keep their answer, in a draft state (inside T.mutate). False: nothing to answer now. */
export function answerNames(d: Has, id: string, ok: boolean, proven: boolean, nowMs: number): boolean {
  if (!namesFor(d, id, proven)) return false;
  (growOf(d).nameOk ??= {})[id] = { ok, at: new Date(nowMs).toISOString(), v: POLICY.version, link: linkOf(d, id)!.connectedAt };
  return true;
}
/** Google disconnected, or taken away there: their answer goes with it. */
export function forgetNames(d: Has, id: string): void {
  if (d.grow?.nameOk?.[id]) delete d.grow.nameOk[id];
}
