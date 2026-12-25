/**
 * The weekly pulse's own look (RN_PULSE), on the job scheduler's tick: from 2 pm on Friday where the member is, each client
 * they said yes to is read once for the week, so it waits for them at 3. A week that couldn't be read is tried again every
 * half hour until Sunday ends. The member's bell says the week is ready, and nothing is sent, unless they turned on "Send it by
 * itself" (auto.ts, RN_PULSE_AUTO).
 *
 * Cheap when nothing is due: the state in memory is looked at, and nothing else.
 */
import { loadState, tableInternals as T, zoneOf, type State } from "../table";
import { pushInbox } from "../inbox";
import { linkOf } from "../granola";
import { localDay, localHour } from "../localDay";
import { recordedRun } from "../worker/runs";
import { autoLook, sureToGo } from "./auto";
import { pulseAutoOn, pulseOn } from "./flags";
import { pulseOf, readClient } from "./store";
import { weekOf, type PulseClient } from "./types";

export const PULSE_TICK = { fromHour: 14, retryMs: 30 * 60_000, perLook: 6 } as const;
const tried = new Map<string, number>();
let going = false;
export const _pulseTick = { clear: () => (tried.clear(), void (going = false)) };

/** Is this client's week due to be read now: Friday from two, or the weekend after it, and not read since. */
export function dueNow(c: PulseClient, tz: string, nowMs: number): boolean {
  if (!c.on) return false;
  const day = localDay(nowMs, tz);
  const wk = weekOf(day);
  if (day < wk.end || (day === wk.end && localHour(nowMs, tz) < PULSE_TICK.fromHour)) return false;
  const w = c.weeks.find((x) => x.start === wk.start);
  if (!w) return true;
  if (w.state === "sent" || w.state === "kept" || w.by === "agent") return false;
  const at = Date.parse(w.readAt);
  const read = localDay(at, tz);
  return read < wk.end || (read === wk.end && localHour(at, tz) < PULSE_TICK.fromHour);
}
function dueIn(s: State, nowMs: number): { memberId: string; clientId: string; name: string }[] {
  const out: { memberId: string; clientId: string; name: string }[] = [];
  for (const memberId of Object.keys(s.pulse ?? {})) {
    if (s.closures?.[memberId] || !linkOf(s, memberId) || !T.closeNow(s, memberId, nowMs)) continue;
    const tz = zoneOf(s, memberId);
    for (const c of pulseOf(s, memberId)) if (dueNow(c, tz, nowMs) && nowMs - (tried.get(`${memberId}|${c.id}`) ?? -Infinity) >= PULSE_TICK.retryMs) out.push({ memberId, clientId: c.id, name: c.name });
  }
  return out;
}

/** Never throws. The clients read. */
export async function pulseTick(nowMs = Date.now(), origin?: string): Promise<number> {
  if (!pulseOn() || going) return 0;
  const due = dueIn(await loadState(), nowMs).slice(0, PULSE_TICK.perLook);
  if (!due.length && !pulseAutoOn()) return 0;
  going = true;
  let done = 0;
  let failed = 0;
  try {
    if (due.length) await recordedRun(
      "pulse",
      async () => {
        for (const d of due) {
          tried.set(`${d.memberId}|${d.clientId}`, nowMs);
          try {
            const r = await readClient(d.memberId, d.clientId, { origin }, nowMs);
            done++;
            if (r.state === "ready")
              await T.mutate((s) => {
                const c = pulseOf(s, d.memberId).find((x) => x.id === d.clientId);
                const w = c?.weeks.at(-1);
                // One that goes by itself has its own words, in the look below.
                if (c && w && !(c.send === "auto" && pulseAutoOn())) pushInbox(s, d.memberId, [{ id: `pulse:${w.id}`, at: new Date(nowMs).toISOString(), kind: "case", line: `Your week at ${d.name} is ready`, href: "/?p=evidence" }]);
              });
          } catch (e) {
            failed++;
            // A code or a kind only: never a client, a call or a member.
            console.error(`pulse: a week wasn't read (${(e as { code?: string })?.code ?? (e as { status?: number })?.status ?? "error"})`);
          }
        }
      },
      () => ({ done, failed }),
    );
    if (pulseAutoOn()) await autoLook(nowMs, origin);
  } finally {
    going = false;
  }
  return done;
}
