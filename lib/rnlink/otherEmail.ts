/**
 * "Which email do you use on Revenue Nomad?" (RN_LOOK_EMAIL, off): a member whose profile there has another email proves it is theirs.
 *
 * NOT to be switched on before the owner says yes and the Privacy Policy has a line for it: until then the sign-in email is the only one
 * Merlin sends to Revenue Nomad, and the policy says so.
 *
 *   ask    the email goes to Revenue Nomad's lookup. Only when it has the very profile the member told Merlin about is a 6-digit code sent
 *          to that email. The answer is the same words either way, before the lookup is done, so nobody can find out who has a profile.
 *   prove  the code, within CODE_MS and TRIES tries. Right: the profile is linked, as one found by the sign-in email is.
 *   kept   the code, scrambled, in this process's memory alone. The email is never saved or logged.
 */
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { sendEmail } from "../email";
import { limited } from "../rateLimit";
import { casesFor, loadSeed, loadState, memberByToken, tableInternals } from "../table";
import { lookupEmail } from "./client";
import { knownProfile, connectOn, profileEnd } from "./known";
import type { RnData } from "./model";

export const otherEmailOn = (env: Record<string, string | undefined> = process.env): boolean => env.RN_LOOK_EMAIL === "1" && connectOn(env);
export const CODE_MS = 10 * 60_000;
export const TRIES = 5;
export const ASKS_A_DAY = 5;
const DAY_MS = 86_400_000;
const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

const codes = new Map<string, { hash: Buffer; until: number; left: number; data: RnData }>();
const scramble = (memberId: string, code: string) => createHash("sha256").update(`rn-code:${memberId}:${code}`).digest();

export type Asked = { ok: true } | { ok: false; why: "email" | "limit" | "off" };
/** `sent`: for a test, when the lookup and the email are done. The page never waits for it. */
export async function askOther(token: string | null, raw: unknown, send = sendEmail, nowMs = Date.now()): Promise<(Asked & { sent?: Promise<void> }) | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const known = knownProfile(s, me.id);
  if (!otherEmailOn() || known?.by !== "told") return { ok: false, why: "off" };
  const email = String(raw ?? "").trim().toLowerCase().slice(0, 200);
  if (!EMAIL.test(email)) return { ok: false, why: "email" };
  if (limited(`rnother:${me.id}`, ASKS_A_DAY, DAY_MS)) return { ok: false, why: "limit" };
  codes.delete(me.id);
  const sent = (async () => {
    const r = await lookupEmail(email, undefined, undefined, casesFor(s, me.id));
    if (r.outcome !== "found" || !profileEnd(known.url) || profileEnd(r.data.profileUrl) !== profileEnd(known.url)) return;
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    codes.set(me.id, { hash: scramble(me.id, code), until: nowMs + CODE_MS, left: TRIES, data: r.data });
    const words = "Type this code in Merlin to connect your Revenue Nomad profile. It works for 10 minutes. If you didn't ask for it, do nothing.";
    await send(email, `${code} is your Merlin code`, `${code}\n\n${words}`, `<p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p><p>${words}</p>`);
  })().catch(() => {});
  return { ok: true, sent };
}

export async function proveOther(token: string | null, raw: unknown, nowMs = Date.now()): Promise<{ ok: boolean; again: boolean } | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const at = codes.get(me.id);
  // No code went out: the same answer as a wrong one, for as long as a code would last.
  if (!otherEmailOn() || !at || at.until < nowMs) return { ok: false, again: true };
  if (!timingSafeEqual(scramble(me.id, String(raw ?? "").replace(/\s/g, "")), at.hash)) {
    if (--at.left <= 0) codes.delete(me.id);
    return { ok: false, again: true };
  }
  codes.delete(me.id);
  const now = new Date(nowMs).toISOString();
  await tableInternals.mutate((d) => {
    // `mine`: a later "none" for the sign-in email leaves it as it is (./index.ts check).
    (d.rnlink ??= {})[me.id] = { ...d.rnlink?.[me.id], at: now, found: true, data: at.data, mine: true, imported: { at: now, seats: 0, facts: 0 }, kept: { url: at.data.profileUrl } };
  });
  return { ok: true, again: false };
}
