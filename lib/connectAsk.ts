/**
 * Connect with a member, on Merlin only (owner, Dec 23, 2026: "it should just connect them on platform").
 *
 *   POST grow.connect    { member: public id }   ask, or say yes to theirs -> connect: "asked" | "connected"
 *   POST grow.connectNo  { member: public id }   "Not now" to theirs
 *
 * One tap keeps a request (State.grow.connects, lib/growCore.ts ConnectAsk) that waits for the other member; their yes connects
 * the two (lib/paths/links.ts linksOf, why "asked"). Nothing opens for either before it. No message, no email, no Slack.
 *
 * "Not now" is never told to the one who asked: the answer here, the counts, the limits and what blocking, hiding or closing does
 * are the same as for a request nobody answered (askOf, asksBy, askRoom, dropAsks). Asking again reaches nobody.
 */
import { firstOrFormer } from "./formerName";
import { ActionError, loadSeed, loadState, memberByToken, tableInternals as T, type Member, type Seed, type State } from "./table";
import { MESSAGE_LIMITS } from "./messages";
import { askBellId, askOf, askRoom, dropAskBell, growOf } from "./growCore";
import { blockedWith, hiddenMember, isTest, linksOf, pairOk } from "./paths/links";

/**
 * Whether this member may be told that `id` is on Merlin, and could write to them: signed in, in view, no test account,
 * neither blocked the other. Anyone else is never given away.
 */
export function mayKnow(seed: Seed, s: State, me: Pick<Member, "id">, id: string): boolean {
  const idx = T.memberIndex(seed, s);
  return id !== me.id && idx.byId.has(id) && !s.closures?.[id] && !hiddenMember(s, id) && isTest(seed, s, id) === isTest(seed, s, me.id) && !blockedWith(s, me.id).has(id) && T.signedIn(s, idx, id);
}

export interface ConnectDone {
  message: string;
  connect?: "asked" | "connected";
}

const SIGNED_OUT = "You're signed out. Sign in again.";

/** `ask`: Connect, which is also the yes to a request from them. Else "Not now". `pub`: the other member's public id. */
export async function connectAct(token: string | null, ask: boolean, pub: string, nowMs = Date.now()): Promise<ConnectDone> {
  const { pushInbox } = await import("./inbox");
  const [seed0, s0] = await Promise.all([loadSeed(), loadState()]);
  const me0 = memberByToken(seed0, token, s0);
  if (!me0) throw new ActionError(SIGNED_OUT);
  const id = [...T.memberIndex(seed0, s0).byId.keys()].find((x) => T.pubId(x) === pub);
  const linked = !!id && linksOf(seed0, s0, me0).has(id);
  return T.mutate((s, seed): ConnectDone => {
    const me = memberByToken(seed, token, s);
    if (!me) throw new ActionError(SIGNED_OUT);
    const g = growOf(s);
    const now = new Date(nowMs).toISOString();
    const bell = (to: string, e: { id: string; line: string; href: string }) => pushInbox(s as Parameters<typeof pushInbox>[0], to, [{ ...e, at: now, kind: "known", alert: "grow" }]);
    const theirs = id ? askOf(g, id, me.id) : undefined;
    if (!ask) {
      if (id && theirs && !theirs.yes && !theirs.no) {
        theirs.no = now;
        dropAskBell(s, me.id, T.pubId(id));
      }
      return { message: "" };
    }
    if (hiddenMember(s, me.id)) throw new ActionError("You're hidden from other members. Show yourself in Fractionals to connect.");
    if (!id || !mayKnow(seed, s, me, id) || !pairOk(seed, s, me.id, id)) throw new ActionError("Merlin can't connect you with them from here.");
    const first = firstOrFormer(T.memberNameById(seed, s, id, me.id), "them");
    const mine = askOf(g, me.id, id);
    if (linked || theirs?.yes || mine?.yes) return { message: `You and ${first} are connected.`, connect: "connected" };
    if (theirs) {
      theirs.yes = now;
      delete theirs.no;
      g.connects = g.connects!.filter((x) => !(x.by === me.id && x.to === id));
      dropAskBell(s, me.id, T.pubId(id));
      dropAskBell(s, id, T.pubId(me.id));
      bell(id, { id: `connect-yes:${T.pubId(me.id)}`, line: `You and ${T.memberNameById(seed, s, me.id, null)} are connected now`, href: `/?p=network&hi=${encodeURIComponent(T.pubId(me.id))}` });
      return { message: `You and ${first} are connected.`, connect: "connected" };
    }
    if (!mine) {
      const full = askRoom(g, me.id, nowMs, { perDay: MESSAGE_LIMITS.newPerDay, open: MESSAGE_LIMITS.open });
      if (full === "day") throw new ActionError(`You can ask ${MESSAGE_LIMITS.newPerDay} people a day to connect. Ask ${first} tomorrow.`);
      if (full) throw new ActionError(`${MESSAGE_LIMITS.open} of your requests are waiting, which is the limit.`);
      // They said "Not now" before, and the request was taken back since: it waits again for the one who asks, and reaches nobody.
      const had = (g.connects ??= []).find((x) => x.by === me.id && x.to === id);
      if (had) {
        had.at = now;
        delete had.off;
      } else {
        g.connects.push({ by: me.id, to: id, at: now });
        bell(id, { id: askBellId(T.pubId(me.id)), line: `${T.memberNameById(seed, s, me.id, id)} wants to connect`, href: "/?p=peers&conn=1" });
      }
    }
    return { message: `${first} sees your request on Merlin.`, connect: "asked" };
  });
}
