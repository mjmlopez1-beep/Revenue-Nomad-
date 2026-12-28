/**
 * The card's switch and its keys (lib/card). Off unless RN_CARD=1 and at least one key is set:
 *   RN_CARD_KEY       the live key: answers about real members
 *   RN_CARD_KEY_NEXT  the live key that takes its place, accepted beside it while the partner changes over
 *   RN_CARD_TEST_KEY  the test key: answers from fixed made-up samples alone (lib/card/samples.ts), never from a member
 * A key under 24 characters or with a space in it counts as not set. A key is never logged, nor is the email or the answer.
 */
import { createHash, timingSafeEqual } from "node:crypto";

type Env = Record<string, string | undefined>;
const KEY_MIN_LENGTH = 24;
const keyOf = (v: string | undefined) => {
  const k = (v ?? "").trim();
  return k.length >= KEY_MIN_LENGTH && !/\s/.test(k) ? k : null;
};
const flag = (env: Env) => env.RN_CARD === "1";
export const cardOn = (env: Env = process.env): boolean => flag(env) && [env.RN_CARD_KEY, env.RN_CARD_KEY_NEXT, env.RN_CARD_TEST_KEY].some((k) => !!keyOf(k));
/** It can answer about real members: a live key is set. */
export const cardLive = (env: Env = process.env): boolean => flag(env) && [env.RN_CARD_KEY, env.RN_CARD_KEY_NEXT].some((k) => !!keyOf(k));

const sha = (v: string) => createHash("sha256").update(v).digest();
export type KeyKind = "live" | "next" | "test";
/** Which key this is, or null. Every key is compared, each in constant time. One set as both test and live is the test key. */
export function keyKind(given: string | null, env: Env = process.env): KeyKind | null {
  const g = sha(given ?? "");
  let hit: KeyKind | null = null;
  for (const [kind, v] of [["live", env.RN_CARD_KEY], ["next", env.RN_CARD_KEY_NEXT], ["test", env.RN_CARD_TEST_KEY]] as const) {
    const k = keyOf(v);
    const same = timingSafeEqual(g, sha(k ?? "not set"));
    if (k && given && same) hit = kind;
  }
  return hit;
}

export const CARD_PER_MINUTE = 60;
export const CARD_PER_DAY = 10_000;
const MINUTE = 60_000;
const DAY = 86_400_000;
const used = new Map<KeyKind, { minute: { at: number; n: number }; day: { at: number; n: number } }>();
/**
 * One request on this key: 0 when it may go on, else the seconds to wait. A refused one uses nothing up. Counted in memory
 * (Merlin is one server), by the clock's minute and the UTC day.
 */
export function takeTurn(kind: KeyKind, nowMs = Date.now()): number {
  const m = Math.floor(nowMs / MINUTE);
  const d = Math.floor(nowMs / DAY);
  let u = used.get(kind);
  if (!u) used.set(kind, (u = { minute: { at: m, n: 0 }, day: { at: d, n: 0 } }));
  if (u.minute.at !== m) u.minute = { at: m, n: 0 };
  if (u.day.at !== d) u.day = { at: d, n: 0 };
  const left = (end: number) => Math.max(1, Math.ceil((end - nowMs) / 1000));
  if (u.day.n >= CARD_PER_DAY) return left((d + 1) * DAY);
  if (u.minute.n >= CARD_PER_MINUTE) return left((m + 1) * MINUTE);
  u.day.n++;
  u.minute.n++;
  return 0;
}
/** For the checks. */
export const forgetTurns = () => used.clear();
