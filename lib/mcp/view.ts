/**
 * The table as one member sees it, for the connector's tools. It is the app's own view
 * (buildView in lib/table.ts, built inside the view queue in lib/viewQueue.ts), so gating, hidden
 * companies and the seat-holder rules are exactly the app's. An admin gets the member's view
 * (asMember), so what Claude says is what members see. A view is kept for a few seconds
 * while the state has not changed, so a model's burst of calls costs one build.
 */
import { buildView, isAdmin, loadSeed, loadState, stateVersion, tableHolds, type Member } from "../table";
import type { View } from "../tableTypes";
import { shared } from "../viewQueue";
import { each, type Steps } from "../stepping";
import { opensReady } from "../paths/opens";
import { deriveAll, type CoInfo } from "@/app/post/model";
import { connFast, inSteps } from "./fast";

export interface MemberView {
  view: View;
  infos: CoInfo[];
  byId: Map<string, CoInfo>;
  /** Engagement id -> its company's info. */
  bySeat: Map<string, CoInfo>;
  /** Person id -> its company's info. */
  byPerson: Map<string, CoInfo>;
  /**
   * Trial and Pro (Me.crystal "all"): the public ids of the companies in the member's Crystal Ball,
   * each of which opens free (lib/radar crystalCompanyIds; the server checks it again on the unlock). Empty otherwise.
   */
  ball: Set<string>;
}

const KEEP_MS = 15_000;
/** Members whose table is kept at once. */
const KEEP_MEMBERS = 30;
const kept = new Map<string, { version: number; at: number; mv: MemberView }>();
const flights = new Map<string, { p: Promise<MemberView>; started: number | null }>();
/** A view built on commit `version` is the one the state now would give: nothing changed, or nothing any table of this member's reads (tableHolds). */
const standsNow = (memberId: string, version: number) => version === stateVersion() || (connFast() && tableHolds(memberId, version));

/** What the tools read each company by, and the ids they look one up by. */
function* indexSteps(view: View): Steps<Pick<MemberView, "infos" | "byId" | "bySeat" | "byPerson">> {
  const infos: CoInfo[] = [];
  const byId = new Map<string, CoInfo>();
  const bySeat = new Map<string, CoInfo>();
  const byPerson = new Map<string, CoInfo>();
  yield* each(view.companies, (c) => {
    const [i] = deriveAll([c]);
    infos.push(i);
    byId.set(i.c.id, i);
    for (const e of i.engs) bySeat.set(e.id, i);
    for (const { p } of i.people) byPerson.set(p.id, i);
  });
  return { infos, byId, bySeat, byPerson };
}

export async function memberView(member: Member, opts: { asSeen?: boolean } = {}): Promise<MemberView> {
  // asSeen (Find with Clay, lib/clay): the table exactly as the app shows this member. For an admin
  // that is the whole table unless they switched on "See what members see"; for anyone else it is the member's view.
  const whole = !!opts.asSeen && isAdmin(member);
  const key = whole ? `${member.id}|seen` : member.id;
  const hit = kept.get(key);
  if (hit && standsNow(member.id, hit.version) && Date.now() - hit.at < KEEP_MS) return hit.mv;
  return shared(flights, `mcp:${key}`, stateVersion, async () => {
    const version = stateVersion();
    // The companies the member's own file opens, in steps: their table asks for them at once.
    if (connFast()) await opensReady(await loadSeed(), await loadState(), member);
    // An admin's connector answers as a member sees the table ("See it as a member" in the app): hidden companies stay hidden.
    const view = await buildView(member.token, { asMember: !whole, metrics: false });
    const { infos, byId, bySeat, byPerson } = await inSteps(indexSteps(view), "mcp.view");
    // Loaded here, so the connector and the radar don't import each other at start.
    const ball = view.me?.crystal === "all" ? await (await import("../radar")).crystalPublicIds(member.token) : new Set<string>();
    const mv = { view, infos, byId, bySeat, byPerson, ball };
    kept.set(key, { version, at: Date.now(), mv });
    // Each is a member's whole table (over a megabyte): one past its 15 seconds, or of a state before, is never read again.
    for (const [k, x] of kept) if (!standsNow(k.split("|")[0], x.version) || Date.now() - x.at >= KEEP_MS) kept.delete(k);
    while (kept.size > KEEP_MEMBERS) kept.delete(kept.keys().next().value!);
    return mv;
  });
}

/** Forget a member's kept view (after they change something, so the next call reads it fresh). */
export const forgetView = (memberId: string) => (kept.delete(memberId), kept.delete(`${memberId}|seen`));
