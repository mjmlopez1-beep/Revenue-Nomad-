/**
 * What a read from Postgres needs to know about the commits in this process (RN_DB_READS): the last version that changed
 * each member's own records, so a member always reads their own change (lib/data/ask.ts waits for that version, or memory
 * answers), and the newest few states by version, so a shadow read is compared with memory at the very version Postgres
 * answered at. Fed by lib/db/hook.ts at each commit; does nothing with the reads off.
 */
import type { State } from "../table";
import { membersOf } from "../db/affects";

/** The collections some question reads. */
const READ = ["ledger", "follows", "profiles", "pipeline", "inbox", "conversations", "unlocks", "verifications", "values", "companies", "engagements", "contacts"] as const;
/** The keys a change wrote in each collection it touched, taken while its draft is open (lib/cow.ts changedUnder); null: not known. */
export type ChangedKeys = Map<string, ReadonlySet<string> | null> | null;

interface Shared {
  /** Member -> the last version that changed a record of theirs. */
  last: Map<string, number>;
  /** A commit whose rows are not known: every member waits for this version. */
  floor: number;
  recent: { version: number; state: State }[];
}
const g = globalThis as { __merlinOwnWrites?: Shared };
const own: Shared = (g.__merlinOwnWrites ??= { last: new Map(), floor: 0, recent: [] });
const KEPT_STATES = 6;
const KEPT_MEMBERS = 5000;

export function keysChanged(run: { touched: () => ReadonlySet<string> | null; changed: (key: string) => ReadonlySet<string> | null }): ChangedKeys {
  const t = run.touched();
  if (!t) return null;
  const out = new Map<string, ReadonlySet<string> | null>();
  for (const k of READ) if (t.has(k)) out.set(k, run.changed(k));
  return out;
}

/** A state was served as `version`. `was` and `keys`: the state before it and what changed (absent: the state as loaded). */
export function noteCommit(now: State, version: number, was?: State, keys?: ChangedKeys): void {
  own.recent.push({ version, state: now });
  if (own.recent.length > KEPT_STATES) own.recent.shift();
  if (!was || !keys) {
    own.floor = version;
    own.last.clear();
    return;
  }
  for (const [name, changed] of keys) {
    const a = (was as unknown as Record<string, unknown>)[name] as Record<string, unknown> | undefined;
    const b = (now as unknown as Record<string, unknown>)[name] as Record<string, unknown> | undefined;
    if (!changed) {
      if (a !== b) own.floor = version;
      continue;
    }
    for (const k of changed) {
      if (k === "length" || a?.[k] === b?.[k]) continue;
      const who = name === "inbox" ? [k] : membersOf(name, false, k, a?.[k], b?.[k]);
      if (!who) own.floor = version;
      else for (const m of who) own.last.set(m, version);
    }
  }
  if (own.last.size > KEPT_MEMBERS) {
    own.floor = version;
    own.last.clear();
  }
}
/** The version Postgres must hold before it answers this member. */
export const mustHold = (memberId: string): number => Math.max(own.floor, own.last.get(memberId) ?? 0);
export const stateAt = (version: number): State | null => own.recent.find((x) => x.version === version)?.state ?? null;
export const newest = (): { version: number; state: State } | null => own.recent.at(-1) ?? null;
/** The newest state took another number (lib/db/mirror.ts: a repair, or a start under a larger version in Postgres). */
export function renumbered(state: object, version: number): void {
  const x = own.recent.find((r) => r.state === state);
  if (x) x.version = version;
}
