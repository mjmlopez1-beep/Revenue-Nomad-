/**
 * Test members, for admins (Pilot metrics, Test members): try Merlin as a brand-new member
 * without an inbox. Each one joins as a new sign-up does (lib/table.ts addTestMember, the same
 * record joinMember makes), on a reserved .invalid address that can never receive mail, and signs
 * in with a one-time link (lib/signin.ts, purpose "signin", 15 minutes) that opens onboarding.
 *
 * Plans: Free (the trial never starts), Trial (starts when onboarding is done, as a real new
 * member's does) or Pro (a year of Pro as a test comp, PlanRecord.comp, with no subscription).
 *
 * A test member is on no list (lib/table.ts memberIndex): not in the metrics, the weekly email,
 * Peers, the Fractionals directory or invite credit, and it can't write to real members. Delete
 * takes off what it added (adminRemoveMember), then the account-deletion path (purgeMember),
 * at once, so nothing is left. Nothing here sends an email or calls another service.
 */
import { randomBytes, randomInt } from "crypto";
import { ActionError, isAdmin, loadSeed, loadState, memberByToken, perform, tableInternals as T, type Member, type Seed, type State } from "./table";
import { addSignIn } from "./signin";
import { tidy } from "./tableFields";
import { planOf } from "./plan";
import { publicBase } from "./links";
import { afterPurge } from "./account";
import { forgetGranolaIn } from "./granola";
import { forgetClayIn } from "./clay";
import { forgetFathomIn } from "./calls/fathom";

export type TestPlan = "free" | "trial" | "pro";
export const TEST_PLANS: TestPlan[] = ["free", "trial", "pro"];
/** Test members one admin can have at once. */
export const TEST_MAX = 20;
export const NOT_ADMIN = "Only admins can manage test members.";

export interface TestMemberRow {
  memberId: string;
  name: string;
  email: string;
  /** The plan it was made on. */
  plan: TestPlan;
  /** The plan it is on now (lib/plan.ts planOf): "free" while billing is off. */
  now: "free" | "trial" | "pro";
  at: string;
  onboarded: boolean;
}

const base = (origin?: string) => (publicBase() ?? origin ?? "").replace(/\/$/, "");
const linkOf = (origin: string | undefined, token: string) => `${base(origin)}/?k=${encodeURIComponent(token)}`;

function adminOf(seed: Seed, s: State, token: string | null): Member {
  const me = memberByToken(seed, token, s);
  if (!me || !isAdmin(me)) throw new ActionError(NOT_ADMIN);
  return me;
}

const testsOf = (s: State) => s.members.filter((m) => m.test);

function rowOf(s: State, m: State["members"][number], nowMs: number): TestMemberRow {
  return {
    memberId: T.pubId(m.id),
    name: s.profiles[m.id]?.displayName || m.name,
    email: m.email,
    plan: m.test!.plan,
    now: planOf(s.billing?.members[m.id], nowMs),
    at: m.at,
    onboarded: !!s.profiles[m.id]?.onboarded,
  };
}

/** The test member this admin asked for, by its public id. */
function testById(s: State, memberId: unknown) {
  const m = testsOf(s).find((x) => T.pubId(x.id) === String(memberId ?? ""));
  if (!m) throw new ActionError("That test member isn't there anymore. Refresh the list.");
  return m;
}

/** Made-up names for a test member nobody named: first and last, as a real sign-up has, so every check set-up makes on a name passes. */
const FIRSTS = ["Avery", "Blair", "Casey", "Devon", "Ellis", "Frankie", "Harper", "Jules", "Kendall", "Logan", "Morgan", "Noel", "Parker", "Quinn", "Reese", "Sasha", "Tatum", "Wren"];
const LASTS = ["Ashgrove", "Brightwater", "Coldbrook", "Dunfield", "Eastmoor", "Fernsby", "Greyfell", "Hollowell", "Kingsmere", "Larkmoor", "Marlowe", "Northgate", "Oakhurst", "Pemberly", "Ravenhill", "Stonebridge", "Thornbury", "Westerly"];
/** A name to show: one line, at most 80 characters. Empty: a made-up first and last name no member has. */
function nameFor(s: State, raw: unknown): string {
  const name = tidy(raw, 80);
  if (name) return name;
  const taken = new Set(s.members.map((m) => m.name));
  const all = LASTS.length * FIRSTS.length;
  // 37 has no factor in common with the count, so every pair comes up once before any comes up again.
  const from = randomInt(all);
  for (let k = 0; k < all; k++) {
    const n = (from + k * 37) % all;
    const made = `${FIRSTS[n % FIRSTS.length]} ${LASTS[Math.floor(n / FIRSTS.length)]}`;
    if (!taken.has(made)) return made;
  }
  return `${FIRSTS[from % FIRSTS.length]} ${LASTS[0]}`;
}

export async function listTestMembers(token: string | null, nowMs = Date.now()): Promise<TestMemberRow[]> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  adminOf(seed, s, token);
  return testsOf(s)
    .map((m) => rowOf(s, m, nowMs))
    .sort((a, b) => b.at.localeCompare(a.at));
}

/** A new test member and its one-time sign-in link (15 minutes, once). */
export async function createTestMember(
  token: string | null,
  o: { name?: unknown; plan?: unknown; origin?: string },
  nowMs = Date.now(),
): Promise<{ member: TestMemberRow; link: string }> {
  const plan = String(o.plan ?? "") as TestPlan;
  if (!TEST_PLANS.includes(plan)) throw new ActionError("Pick Free, Trial or Pro.");
  return T.mutate((s, seed) => {
    const me = adminOf(seed, s, token);
    if (testsOf(s).length >= TEST_MAX) throw new ActionError(`There are ${TEST_MAX} test members already. Delete one first.`);
    const email = `test+${randomBytes(6).toString("hex")}@test.invalid`;
    const m = T.addTestMember(s, nameFor(s, o.name), email, { plan, by: me.id }, nowMs);
    const { token: once } = addSignIn(s, m.id, "signin", nowMs);
    return { member: rowOf(s, m, nowMs), link: linkOf(o.origin, once) };
  });
}

/** A fresh one-time link for a test member (the oldest waiting one goes past 3, as for anyone). */
export async function newTestLink(token: string | null, memberId: unknown, origin?: string, nowMs = Date.now()): Promise<{ link: string }> {
  return T.mutate((s, seed) => {
    adminOf(seed, s, token);
    const m = testById(s, memberId);
    const { token: once } = addSignIn(s, m.id, "signin", nowMs);
    return { link: linkOf(origin, once) };
  });
}

/**
 * Delete a test member now: what it added to the table first (with its credits, as Remove
 * everything this member added does), then everything else it has (purgeMember), the account
 * record included. No closure is kept and no email goes.
 */
export async function deleteTestMember(token: string | null, memberId: unknown, origin?: string): Promise<{ message: string }> {
  const [seed0, s0] = await Promise.all([loadSeed(), loadState()]);
  adminOf(seed0, s0, token);
  const target = testById(s0, memberId);
  await perform(token, { type: "adminRemoveMember", memberId: T.pubId(target.id) }, origin ?? "");
  const out = await T.mutate((s, seed) => {
    adminOf(seed, s, token);
    const m = testById(s, memberId);
    forgetGranolaIn(s, m.id);
    forgetClayIn(s, m.id);
    forgetFathomIn(s, m.id);
    const done = T.purgeMember(s, seed, m.id, new Date().toISOString());
    if (s.closures) delete s.closures[m.id];
    T.memberIndexReset();
    return { done, name: m.name };
  });
  await afterPurge([out.done]);
  return { message: `Deleted ${out.name}.` };
}
