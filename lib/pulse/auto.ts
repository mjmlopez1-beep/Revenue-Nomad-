/**
 * "Send it by itself" (RN_PULSE_AUTO): on a client the member turned it on for, to the people they picked then. On Friday
 * afternoon, once the week is read, one look decides: with every line sure and nothing left to answer, the member is told, and
 * the email goes an hour later unless they stop it. A week with a doubt, a member who couldn't be told, or an hour that went by
 * while Merlin was down waits for the member's own tap, and is never picked up again by itself.
 */
import { emailEnabled, sendEmail } from "../email";
import { pushInbox } from "../inbox";
import { localDay, localHour } from "../localDay";
import { linkOf } from "../granola";
import { publicBase } from "../links";
import { loadSeed, loadState, tableInternals as T, zoneOf, type State } from "../table";
import { pulseAutoOn } from "./flags";
import { goesEmail } from "./mail";
import { autoPeople, pulseOf, sendTo } from "./store";
import { and, firstName, goingAt, nothingLeft, weekOf, type PulseClient, type PulseWeek } from "./types";

export const PULSE_AUTO = { fromHour: 14, toHour: 18, warnMs: 60 * 60_000, lateMs: 3 * 60 * 60_000 } as const;

interface Hit {
  memberId: string;
  clientId: string;
  weekId: string;
}
const at = (s: State, h: Hit): { c: PulseClient; w: PulseWeek } | null => {
  const c = pulseOf(s, h.memberId).find((x) => x.id === h.clientId);
  const w = c?.weeks.at(-1);
  return c && w?.id === h.weekId ? { c, w } : null;
};
/** This week, read by Merlin, still waiting, on a client that sends by itself. */
const open = (c: PulseClient, w: PulseWeek | undefined): w is PulseWeek => c.on && c.send === "auto" && !!w && w.state === "ready" && w.by === "merlin" && !w.held;
/** May it go with no tap: a week with a call in it, nothing to answer, and someone to get it. */
export const sureToGo = (c: PulseClient, w: PulseWeek | undefined): boolean => pulseAutoOn() && emailEnabled() && open(c, w) && w.calls.length > 0 && nothingLeft(w) && autoPeople(c).length > 0;

function hold(s: State, memberId: string, c: PulseClient, w: PulseWeek, nowMs: number, line = `Your week at ${c.name} is ready`): void {
  delete w.goesAt;
  delete w.told;
  w.held = true;
  pushInbox(s, memberId, [{ id: `pulse-held:${w.id}`, at: new Date(nowMs).toISOString(), kind: "case", line, href: "/?p=evidence" }]);
}

/** Never throws. The emails that went. */
export async function autoLook(nowMs: number, origin?: string): Promise<number> {
  if (!pulseAutoOn()) return 0;
  const s = await loadState();
  const first: Hit[] = [];
  const due: Hit[] = [];
  for (const memberId of Object.keys(s.pulse ?? {})) {
    if (s.closures?.[memberId]) continue;
    const tz = zoneOf(s, memberId);
    const day = localDay(nowMs, tz);
    const hour = localHour(nowMs, tz);
    const wk = weekOf(day);
    for (const c of pulseOf(s, memberId)) {
      const w = c.weeks.at(-1);
      if (!open(c, w)) continue;
      const h = { memberId, clientId: c.id, weekId: w.id };
      if (w.goesAt) {
        if (nowMs >= Date.parse(w.goesAt)) due.push(h);
        continue;
      }
      // Only on Friday afternoon, and only a week read then: one read on Wednesday is read again first.
      const read = Date.parse(w.readAt);
      if (day === wk.end && w.start === wk.start && hour >= PULSE_AUTO.fromHour && localDay(read, tz) === day && localHour(read, tz) >= PULSE_AUTO.fromHour) first.push(h);
    }
  }
  let sent = 0;
  for (const h of [...due, ...first])
    try {
      if (due.includes(h)) sent += await goNow(h, nowMs, origin);
      else await tellFirst(h, nowMs, origin);
    } catch (e) {
      // A code or a kind only: never a client or a member.
      console.error(`pulse: a week wasn't sent by itself (${(e as { code?: string })?.code ?? (e as { status?: number })?.status ?? "error"})`);
    }
  return sent;
}

/** The one look: the hour starts and the member is told, or the week waits for them. */
async function tellFirst(h: Hit, nowMs: number, origin?: string): Promise<void> {
  const goesAt = new Date(nowMs + PULSE_AUTO.warnMs).toISOString();
  const go = await T.mutate((s, seed) => {
    const x = at(s, h);
    const me = T.memberIndex(seed, s).byId.get(h.memberId);
    if (!x || !me || !open(x.c, x.w) || x.w.goesAt || !T.closeNow(s, h.memberId, nowMs)) return null;
    const tz = zoneOf(s, h.memberId);
    if (!sureToGo(x.c, x.w) || !linkOf(s, h.memberId) || localHour(nowMs, tz) >= PULSE_AUTO.toHour) return hold(s, h.memberId, x.c, x.w, nowMs), null;
    x.w.goesAt = goesAt;
    const to = and(autoPeople(x.c).map((p) => firstName(p.name)));
    const time = new Date(goesAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz, timeZoneName: "short" });
    return { email: String(me.email ?? ""), client: x.c.name, to, time };
  });
  if (!go) return;
  const base = (publicBase() ?? origin ?? "").replace(/\/$/, "");
  const m = goesEmail({ ...go, url: `${base}/?p=evidence` });
  const ok = await sendEmail(go.email, m.subject, m.text, m.html, { onceKey: `pulse-goes:${h.weekId}` }).catch(() => false);
  await T.mutate((s) => {
    const x = at(s, h);
    // Stopped, or sent by hand, while the email to the member was on its way.
    if (!x || x.w.goesAt !== goesAt) return;
    if (!ok) return hold(s, h.memberId, x.c, x.w, nowMs);
    x.w.told = true;
    pushInbox(s, h.memberId, [{ id: `pulse-goes:${h.weekId}`, at: new Date(nowMs).toISOString(), kind: "case", line: m.subject, href: "/?p=evidence" }]);
  });
}

/** The hour is over: everything is looked at again, inside the same write that marks it sent (store.ts sendTo). */
async function goNow(h: Hit, nowMs: number, origin?: string): Promise<number> {
  const [, s] = await Promise.all([loadSeed(), loadState()]);
  const x = at(s, h);
  if (!x) return 0;
  const late = nowMs > Date.parse(x.w.goesAt ?? "") + PULSE_AUTO.lateMs;
  if (!late && goingAt(x.c, x.w) && sureToGo(x.c, x.w) && linkOf(s, h.memberId))
    try {
      const names = await sendTo(h.memberId, h.clientId, h.weekId, autoPeople(x.c).map((p) => p.id), { origin, alone: true }, nowMs);
      await T.mutate((d) => void pushInbox(d, h.memberId, [{ id: `pulse-went:${h.weekId}`, at: new Date(nowMs).toISOString(), kind: "case", line: `${and(names.map(firstName))} got your week at ${x.c.name}`, href: "/?p=evidence" }]));
      return names.length;
    } catch (e) {
      console.error(`pulse: a week wasn't sent by itself (${(e as { status?: number })?.status ?? "error"})`);
    }
  await T.mutate((d) => {
    const y = at(d, h);
    if (y && open(y.c, y.w)) hold(d, h.memberId, y.c, y.w, nowMs, `Your week at ${y.c.name} didn't go out, and waits for you`);
  });
  return 0;
}
