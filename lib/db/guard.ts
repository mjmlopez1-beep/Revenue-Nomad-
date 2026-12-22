/**
 * The guard on the mirror: Postgres is never emptied by a state that lost what it holds (lib/db/mirror.ts asks before it
 * deletes anything; lib/db/README.md "The guard"). Pure: no `pg` here.
 *
 * The JSON file is the source of truth, so a start makes Postgres match it. When the volume is lost, half a file is read or
 * an older backup is put in place, Postgres is the newer copy, and matching would delete it. So a pass that would delete a
 * large share is refused, and nothing is written until an admin confirms (POST /api/admin/db-mirror) or a start finds the
 * right file.
 *
 * What counts as large. A start removes rows on purpose only in ones and tens: on 2026-12-21 the most was 5 of 58,545 (one
 * company that reads as a fractional firm and its 4 facts), and a process killed before its last write loses at most the
 * changes of about a second. Account closures, firm cleanups and a member's own deletes are commits, not starts. So:
 *  - a state that came from a backup, or began empty: any row Postgres holds and it does not;
 *  - a key collection (what members made, bought or were promised): over 5% of its rows and over 10 of them, or all of
 *    them when there were 3 or more. 5% of one kind is far past a cleanup, and small enough to catch half a file whichever
 *    half is missing;
 *  - more than 2 members with a plan (a plan leaves only with a deleted account, and those are not counted);
 *  - a key singleton (billing, closures, connections) that is gone;
 *  - every collection together: over 2% and over 100 rows (1,171 of production's), hundreds of times the most seen.
 * A running process's own commits pass, however many rows they remove (one member's deletes, a purge, a trimmed history),
 * short of half of everything or a key collection of 100 rows or more emptied at once.
 *
 * Rows are matched by id, so new rows never hide missing ones.
 */
import { KV, KV_TABLE, TARGET_BY_KEY } from "./collections";
import type { Change } from "./mirror";

/** Where the loaded state came from (lib/table.ts stateFrom). */
export type Origin = "file" | "new" | "backup";
export interface Lost {
  collection: string;
  /** Rows Postgres holds that the state does not, and the rows Postgres holds. */
  missing: number;
  held: number;
}
export interface Hold {
  at: string;
  why: "new" | "backup" | "missing" | "commit";
  missing: number;
  held: number;
  lost: Lost[];
}

export const KEY_COLLECTIONS: ReadonlySet<string> = new Set([
  "companies", "engagements", "contacts", "members", "values", "unlocks", "verifications", "ledger", "profiles", "follows",
  "pipeline", "conversations", "proposals", "documents", "tokens",
]);
/** Singletons the state never drops: gone means the file is not the one Postgres was copied from. */
export const KEY_SINGLETONS: ReadonlySet<string> = new Set(["billing", "closures", "connector", "integrations", "network", "paths", "outbox", "evidence", "close", "peers"]);

const KEY_SHARE = 0.05;
const KEY_ROWS = 10;
const KEY_ALL = 3;
const PAID_ROWS = 2;
const ALL_SHARE = 0.02;
const ALL_ROWS = 100;

/**
 * What a pass would delete, by collection, largest first. A singleton that is a collection of its own now (or the other way
 * round: the feed switched on or off) moves; it is not lost.
 */
export function lostIn(changes: Change[], held: (collection: string) => number, state: Record<string, unknown>): { lost: Lost[]; singletons: string[] } {
  const lost: Lost[] = [];
  const singletons: string[] = [];
  for (const ch of changes) {
    if (!ch.deletes.length) continue;
    if (ch.table === KV_TABLE) {
      const gone = ch.deletes.filter((id) => state[id] === undefined);
      singletons.push(...gone);
      if (gone.length) lost.push({ collection: KV, missing: gone.length, held: held(KV) });
      continue;
    }
    const name = ch.collection ?? [...TARGET_BY_KEY.values()].find((t) => t.table === ch.table)?.key ?? ch.table;
    if (ch.collection && !TARGET_BY_KEY.has(ch.collection) && state[ch.collection] !== undefined) continue;
    lost.push({ collection: name, missing: ch.deletes.length, held: held(name) });
  }
  return { lost: lost.sort((a, b) => b.missing - a.missing), singletons };
}

/** Null: go ahead. `total`: every row Postgres holds. `before`: the hold an earlier start left. `paid`: members with a plan, in Postgres and gone. */
export function startHold(x: { lost: Lost[]; singletons: string[]; total: number; origin: Origin; before: Hold | null; paid: Lost | null }): Hold | null {
  const lost = x.paid?.missing ? [...x.lost, x.paid] : x.lost;
  // A member with a plan is part of the billing row, not a row: counted only when no row says anything is missing.
  const rows = x.lost.reduce((n, l) => n + l.missing, 0);
  const missing = rows || lost.reduce((n, l) => n + l.missing, 0);
  const hold = (why: Hold["why"]): Hold => ({ at: new Date().toISOString(), why, missing, held: x.total, lost });
  if (!lost.length) return null;
  if (x.origin !== "file") return hold(x.origin);
  // An earlier start began empty or from a backup and nobody confirmed: the file it wrote since is no better.
  if (x.before && x.before.why !== "missing" && x.before.why !== "commit") return hold(x.before.why);
  const large = (l: Lost) => (l.missing > KEY_ROWS && l.missing > l.held * KEY_SHARE) || (l.held >= KEY_ALL && l.missing >= l.held);
  if (x.singletons.some((k) => KEY_SINGLETONS.has(k))) return hold("missing");
  if (lost.some((l) => (l === x.paid && l.missing > PAID_ROWS) || (KEY_COLLECTIONS.has(l.collection) && large(l)))) return hold("missing");
  if (missing > ALL_ROWS && missing > x.total * ALL_SHARE) return hold("missing");
  return null;
}

/** A running process's commit: only the loss of about everything is refused. */
export function commitHold(lost: Lost[], total: number): Hold | null {
  const missing = lost.reduce((n, l) => n + l.missing, 0);
  const all = missing >= ALL_ROWS && missing > total / 2;
  const emptied = lost.some((l) => KEY_COLLECTIONS.has(l.collection) && l.held >= ALL_ROWS && l.missing >= l.held);
  return all || emptied ? { at: new Date().toISOString(), why: "commit", missing, held: total, lost } : null;
}

const WHY: Record<Hold["why"], string> = {
  new: "the state began empty (no file on the volume)",
  backup: "the state came from a backup",
  missing: "the state loaded is missing a large share",
  commit: "one change removes about everything",
};
/** The one loud line: counts and collection names only. */
export const holdLine = (h: Hold): string =>
  `db mirror: REFUSING TO DELETE FROM POSTGRES: ${WHY[h.why]}. Missing ${h.missing} of the ${h.held} rows Postgres holds (${h.lost.map((l) => `${l.collection} ${l.missing} of ${l.held}`).join(", ")}). ` +
  `Postgres is left exactly as it is and nothing is copied to it. Put the right file back (docs/RESTORE-RUNBOOK.md), or confirm the loss: POST /api/admin/db-mirror { "op": "confirm", "rows": ${h.missing} }`;
