/**
 * Keepsakes, the server's half (RN_KEEPSAKES, off by default; lib/keepsakes/compute.ts has the rules).
 *
 * Nothing is worked out on a request. The tick (keepsakeTick, on the scheduler's tick in lib/jobs.ts
 * runDueJobs, at most every KEEP_EVERY_MS) works every member's keepsakes out in one pass and stores
 * them per member with the version (State.keepsakes: { v, at, m }); a request reads the stored record
 * (Me.keepsakes in lib/table.ts, a card in lib/fractionals.ts). A write happens only when a record
 * changed. Each keepsake newly earned brings one line to the member's bell (lib/inbox.ts, kind
 * "keepsake", id "keepsake:<key>", so never twice). The first time a member's record is made, the
 * keepsakes earned more than BACKFILL_QUIET_MS before are put on the shelf without a line, so turning
 * keepsakes on does not ring every bell at once.
 *
 * The first-earn overlay (app/post/keepsakes/Overlay.tsx) shows each keepsake earned after keepsakes
 * arrived (KeepsakesState.since, set on the first run) once per member, on any device: Me.keepsakes.fresh,
 * until the member taps it away (the keepsakeSeen action, compute.ts seeKeepsakes). On the first run
 * every keepsake already earned is marked seen, so the backfill pops nothing.
 *
 * The Reputation Index (lib/keepsakes/reputation.ts): reputationTick reads linked profiles
 * (RN_REPUTATION_SYNC), and setReputation is the admins' override (app/api/admin/reputation).
 */
import { loadState, tableInternals as T, type State } from "../table";
import { pushInbox } from "../inbox";
import { noticeLine } from "./catalog";
import { KEEPSAKES_VERSION, computeAll, keepsakesOn, type KeepRec, type KeepsakesState, type RepRec } from "./compute";
import { podFounderAt } from "./pods";
import { REP_GAP_MS, dueReads, readProfile, repSyncOn } from "./reputation";

export const KEEP_EVERY_MS = 10 * 60_000;
export const BACKFILL_QUIET_MS = 30 * 86_400_000;
export const NOTICE_HREF = "/?p=settings&sec=profile";

type Rt = { last: number; running: boolean; repLast: number; repRunning: boolean };
const rt: Rt = ((globalThis as { __merlinKeepsakes?: Rt }).__merlinKeepsakes ??= { last: 0, running: false, repLast: 0, repRunning: false });

const sameRec = (a: KeepRec | undefined, b: { e: Record<string, string>; r: number }) => {
  if (!a || a.r !== b.r) return false;
  const ka = Object.keys(a.e);
  const kb = Object.keys(b.e);
  return ka.length === kb.length && kb.every((k) => a.e[k] === b.e[k]);
};

/** What changed since the stored records: members whose record differs, and members whose record is gone. */
function changes(s: State, nowMs: number) {
  // The seal waits for the Revenue Nomad integration (owner, Dec 2026): no reputation read while RN_REPUTATION_SYNC is off.
  const now = computeAll(repSyncOn() ? s : { ...s, reputation: undefined }, nowMs, (id) => podFounderAt(s, id));
  const stored = s.keepsakes;
  const fresh = !stored || stored.v !== KEEPSAKES_VERSION;
  const diff = [...now].filter(([id, r]) => fresh || !sameRec(stored?.m[id], r));
  const gone = Object.keys(stored?.m ?? {}).filter((id) => !now.has(id));
  return { now, diff, gone, fresh };
}

/**
 * Work every member's keepsakes out and store what changed, with one bell line for each newly earned.
 * At most every KEEP_EVERY_MS unless `force`. Nothing while RN_KEEPSAKES is off. Never throws.
 */
export async function keepsakeTick(nowMs = Date.now(), force = false): Promise<{ changed: number; told: number }> {
  const out = { changed: 0, told: 0 };
  if (!keepsakesOn() || rt.running || (!force && nowMs - rt.last < KEEP_EVERY_MS)) return out;
  rt.running = true;
  rt.last = nowMs;
  try {
    const first = changes(await loadState(), nowMs);
    if (!first.diff.length && !first.gone.length) return out;
    await T.mutate((s) => {
      const { diff, gone, fresh } = changes(s, nowMs);
      const at = new Date(nowMs).toISOString();
      const st: KeepsakesState = s.keepsakes && !fresh ? s.keepsakes : { v: KEEPSAKES_VERSION, at, ...(s.keepsakes?.since ? { since: s.keepsakes.since } : {}), m: { ...(s.keepsakes?.m ?? {}) } };
      // The first run: everything earned so far is the backfill, on the shelf with no overlay.
      const backfill = !st.since;
      if (backfill) st.since = at;
      st.v = KEEPSAKES_VERSION;
      st.at = at;
      st.m = { ...st.m };
      for (const id of gone) delete st.m[id];
      for (const [id, r] of diff) {
        const was = st.m[id];
        const told = new Set(was?.told ?? []);
        const lines: { id: string; at: string; kind: "keepsake"; line: string; href: string }[] = [];
        for (const [k, when] of Object.entries(r.e)) {
          if (told.has(k)) continue;
          told.add(k);
          // A member's first record: what was earned long ago goes on the shelf quietly.
          if (!was && nowMs - Date.parse(when) > BACKFILL_QUIET_MS) continue;
          const line = noticeLine(k, k === "seal" ? s.reputation?.[id]?.score : undefined);
          if (line) lines.push({ id: `keepsake:${k}`, at, kind: "keepsake", line, href: NOTICE_HREF });
        }
        // A grown keepsake tells only its newest tier: three tiers crossed at once ring once.
        const top = new Map<string, (typeof lines)[number]>();
        for (const l of lines) top.set(l.id.replace(/:\d+$/, ""), l);
        out.told += pushInbox(s, id, [...top.values()]);
        const seen = backfill ? Object.keys(r.e) : (was?.seen ?? []);
        st.m[id] = { e: { ...r.e }, r: r.r, told: [...told], ...(seen.length ? { seen: [...seen] } : {}) };
        out.changed++;
      }
      s.keepsakes = st;
    });
  } catch (e) {
    console.error("keepsakes tick failed", e instanceof Error ? e.message : "error");
  } finally {
    rt.running = false;
  }
  return out;
}

/** Tests: forget when the tick last ran. */
export function resetKeepsakeClock(): void {
  rt.last = 0;
  rt.repLast = 0;
}

/** Store a member's Reputation Index (0 to 100) with its date, or take it off (null). `src` admin pins it against the sync. */
export async function setReputation(memberId: string, score: number | null, src: RepRec["src"], nowMs = Date.now()): Promise<RepRec | null> {
  if (score !== null && !(Number.isInteger(score) && score >= 0 && score <= 100)) throw new Error("A score is a whole number from 0 to 100.");
  return T.mutate((s) => {
    if (!s.members.some((m) => m.id === memberId)) throw new Error("No member with that id.");
    const rep = { ...(s.reputation ?? {}) };
    if (score === null) delete rep[memberId];
    else rep[memberId] = { score, at: new Date(nowMs).toISOString(), src };
    s.reputation = rep;
    return rep[memberId] ?? null;
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Read the linked Revenue Nomad profiles that are due (lib/keepsakes/reputation.ts dueReads): one at
 * a time, `gapMs` apart. Each read is written down (success or not) so a profile is read at most once
 * a day. Nothing while RN_REPUTATION_SYNC or RN_KEEPSAKES is off. Never throws.
 */
export async function reputationTick(nowMs = Date.now(), o: { force?: boolean; gapMs?: number; fetch?: typeof fetch } = {}): Promise<{ read: number; stored: number; failed: number }> {
  const out = { read: 0, stored: 0, failed: 0 };
  if (!repSyncOn() || !keepsakesOn() || rt.repRunning || (!o.force && nowMs - rt.repLast < KEEP_EVERY_MS)) return out;
  rt.repRunning = true;
  rt.repLast = nowMs;
  try {
    const s0 = await loadState();
    const due = dueReads(s0.profiles, s0.reputation, s0.repSync?.tried, nowMs);
    for (let i = 0; i < due.length; i++) {
      if (i) await sleep(o.gapMs ?? REP_GAP_MS);
      const { memberId, op } = due[i];
      const got = await readProfile(op, o.fetch ?? fetch);
      out.read++;
      const at = new Date(Date.now()).toISOString();
      await T.mutate((s) => {
        s.repSync = { tried: { ...(s.repSync?.tried ?? {}), [memberId]: at } };
        // The link changed or an admin pinned a score while this was read: leave it.
        if (s.profiles[memberId]?.rnOperator !== op || s.reputation?.[memberId]?.src === "admin") return;
        if ("score" in got) {
          s.reputation = { ...(s.reputation ?? {}), [memberId]: { score: got.score, at, src: "sync" } };
          out.stored++;
        } else out.failed++;
      });
    }
  } catch (e) {
    console.error("reputation sync failed", e instanceof Error ? e.message : "error");
  } finally {
    rt.repRunning = false;
  }
  return out;
}
