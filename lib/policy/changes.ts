/**
 * What is new in a member's privacy settings (owner, Dec 23, 2026): one small card on Home, never an email. A new change is
 * one more line in SETTING_CHANGES; the card, its buttons and what is kept stay as they are (app/post/ChangesCard.tsx).
 *
 *   - One card holds every change the member hasn't closed yet, a line each. See settings, Not now and the X all close the
 *     ones it showed, for good and on every device.
 *   - Someone who joined with the policy version that says it agreed to it then: no card.
 *   - `shown` is the first moment the card was really on their screen, sent by the page, never by asking for the page. What a
 *     change does may wait for it: recording a member's steps does (lib/policy/steps.ts).
 */
import { growOf, type GrowState } from "../growCore";
import { POLICY, POLICY_19, atLeast } from "./core";

export interface SettingChange {
  id: "steps" | "policy";
  /** The day it was released. No card before it, and the newest leads the card. */
  day: string;
  /** The policy version that says it. */
  version: string;
  /** The change, named: 12 words or fewer. */
  line: string;
  /** Where See settings goes: the section of Settings, and the id of the switch in it. */
  sec: "priv";
  row: string;
  /** They answered it in Settings already. */
  answered: (s: Has, id: string) => boolean;
  /** Only for these members. Left out: everyone who joined before it. */
  only?: (s: Has, id: string) => boolean;
}
type Has = { grow?: GrowState };
/** One member's: change id -> when it first showed on their screen, and when they closed it. */
export interface ChangesSeen {
  shown?: Record<string, string>;
  closed?: Record<string, string>;
}

export const SETTING_CHANGES: readonly SettingChange[] = [
  { id: "steps", day: POLICY_19.starts, version: POLICY_19.version, line: "New: choose if Merlin records the steps you take.", sec: "priv", row: "steps", answered: (s, id) => !!s.grow?.steps?.off?.[id] },
  // Privacy 1.11 (owner, Dec 28, 2026): told once, never asked. Whoever joined before 1.9 has the steps card, and the note above 1.7.
  { id: "policy", day: POLICY.starts, version: "1.11", line: "New: the privacy policy says more. Nothing to agree to.", sec: "priv", row: "yeses", answered: () => false, only: (s, id) => joinedWith(s, id, POLICY_19.version) },
];

/** Joined with a version that says it. */
export const joinedWith = (s: Has, id: string, version: string): boolean => {
  const a = s.grow?.agreed?.[id];
  return !!a && a.how === "join" && atLeast(a.v, version);
};
export const shownAt = (s: Has, id: string, change: SettingChange["id"]): string | null => s.grow?.changes?.[id]?.shown?.[change] ?? null;

/** Me.changes: what the card on Home says, newest first. Empty: no card. */
export type MeChange = Pick<SettingChange, "id" | "line" | "sec" | "row">;
export function changesFor(s: Has, id: string, nowMs: number, list = SETTING_CHANGES): MeChange[] {
  const closed = s.grow?.changes?.[id]?.closed;
  return list
    .filter((c) => nowMs >= Date.parse(c.day) && !closed?.[c.id] && !joinedWith(s, id, c.version) && (!c.only || c.only(s, id)) && !c.answered(s, id))
    .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0))
    .map(({ id, line, sec, row }) => ({ id, line, sec, row }));
}
/** The card was on their screen, or they closed it (so it was). Only changes they have a card for, and the first time counts. */
export function markChanges(d: Has, id: string, ids: unknown, closed: boolean, nowMs: number, list = SETTING_CHANGES): void {
  if (!Array.isArray(ids)) return;
  const at = new Date(nowMs).toISOString();
  for (const c of changesFor(d, id, nowMs, list)) {
    if (!ids.includes(c.id)) continue;
    const mine = ((growOf(d).changes ??= {})[id] ??= {});
    (mine.shown ??= {})[c.id] ??= at;
    if (closed) (mine.closed ??= {})[c.id] ??= at;
  }
}
