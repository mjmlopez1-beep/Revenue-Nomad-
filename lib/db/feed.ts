/**
 * The change feed (lib/db/README.md): what changed in Merlin's state, by commit version. With RN_DB_FEED=1 the mirror
 * writes it to Postgres in the same transaction as the rows (lib/db/mirror.ts writeCommit), so a version it names is one
 * whose rows are there, and a crash leaves both or neither.
 *
 *   currentVersion()       the newest committed version in this process (memory; null with the feed off)
 *   versionOf(state)       the version of a committed state in hand
 *   heldVersion()          the version Postgres holds whole, as this process wrote it
 *   whenHeld(v, ms)        wait for Postgres to hold v
 *   changesSince(n)        everything that changed after version n, up to the version Postgres holds
 *   onHeld(fn)             in this process: called with each version once Postgres holds it
 *   listenFeed(fn)         in any process: the same, over LISTEN merlin_changes
 *
 * Commits a few milliseconds apart reach Postgres together, under the newest one's version: asking for changes since an
 * earlier one still gives them all, never fewer. A version never seen on its own is not an error.
 */
import { EVERYTHING, type Touched } from "./affects";
import { feedOn } from "./env";
import { mirrorModule } from "./hook";
import { bareClient, getPool } from "./pool";

export { currentVersion, versionOf } from "./version";
export { EVERYTHING } from "./affects";
export type { Touched } from "./affects";

export interface Feed {
  /** The version asked from, and the one Postgres holds: ask from `to` next time. */
  from: number;
  to: number;
  /** False: the feed no longer reaches back to `from` (older than RN_DB_FEED_KEEP_HOURS). Take everything as changed. */
  complete: boolean;
  /** By collection (the state's top-level key; "(kv)" for the singletons, whose ids are the keys). */
  changed: Map<string, Touched>;
}
/** What `changes` holds since a version, as one row a collection. */
export function mergeTouched(rows: Touched[]): Map<string, Touched> {
  const acc = new Map<string, { ids: Set<string>; deleted: Set<string>; members: Set<string> | null; whole: boolean }>();
  for (const r of rows) {
    let a = acc.get(r.collection);
    if (!a) acc.set(r.collection, (a = { ids: new Set(), deleted: new Set(), members: new Set(), whole: false }));
    if (r.whole) a.whole = true;
    // The last thing that happened to a row is what it is now: written, or gone.
    for (const id of r.deleted ?? []) {
      a.ids.delete(id);
      a.deleted.add(id);
    }
    for (const id of r.ids ?? []) {
      a.deleted.delete(id);
      a.ids.add(id);
    }
    if (!r.members) a.members = null;
    else if (a.members) for (const m of r.members) a.members.add(m);
  }
  return new Map([...acc].map(([collection, a]) => [collection, { collection, whole: a.whole, ids: a.whole ? null : [...a.ids], deleted: a.whole ? null : [...a.deleted], members: a.whole || !a.members ? null : [...a.members] }]));
}

/** Everything that changed after version `n`. Rejects when Postgres does not answer or holds no version yet; null with the feed off. */
export async function changesSince(n: number): Promise<Feed | null> {
  if (!feedOn()) return null;
  const r = await (await getPool()).query<{ version: string; horizon: string; rows: Touched[] | null }>({
    name: "feed_since",
    text: `SELECT m.version::text, m.horizon::text, (SELECT json_agg(json_build_object('collection', c.collection, 'whole', c.whole, 'ids', c.ids, 'deleted', c.deleted, 'members', c.members) ORDER BY c.seq) FROM changes c WHERE c.version > $1 AND c.version <= m.version) AS rows
           FROM mirror_version m WHERE m.id = 1 AND m.version > 0`,
    values: [n],
  });
  const x = r.rows[0];
  if (!x) throw new Error("Postgres holds no version yet");
  const changed = mergeTouched(x.rows ?? []);
  return { from: n, to: Math.max(n, Number(x.version)), complete: n >= Number(x.horizon), changed };
}
/** Whether a change to `collection` may have reached this member's own records. */
export function mayTouch(f: Feed, collection: string, memberId?: string): boolean {
  if (!f.complete || f.changed.has(EVERYTHING)) return true;
  const t = f.changed.get(collection);
  if (!t) return false;
  return memberId === undefined || t.members === null || t.members.includes(memberId);
}

export async function heldVersion(): Promise<number> {
  return feedOn() ? ((await mirrorModule())?.heldVersion() ?? 0) : 0;
}
export async function whenHeld(version: number, ms: number): Promise<boolean> {
  return feedOn() ? ((await mirrorModule())?.whenHeld(version, ms) ?? false) : false;
}
export async function onHeld(fn: (version: number) => void): Promise<() => void> {
  return (feedOn() && (await mirrorModule())?.onHeld(fn)) || (() => {});
}

/**
 * LISTEN from another process (a second web instance, the worker): `fn` gets each version as Postgres commits it. A
 * connection that drops is made again after a second; versions committed meanwhile are not repeated, so `fn` is called
 * with `null` after each connect: ask changesSince from the last version you handled.
 */
export const listenFeed = (fn: (n: { v: number; prev: number; c: string[] } | null) => void): Promise<() => Promise<void>> => listen("merlin_changes", fn);

/** The same for any channel whose payloads are JSON. */
export async function listen<N>(channel: string, fn: (n: N | null) => void): Promise<() => Promise<void>> {
  let stopped = false;
  let client: Awaited<ReturnType<typeof bareClient>> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const again = () => {
    client = null;
    if (stopped || timer) return;
    timer = setTimeout(() => {
      timer = null;
      void connect();
    }, 1000);
    timer.unref?.();
  };
  const connect = async () => {
    if (stopped) return;
    const c = await bareClient("merlin-listen");
    let over = false;
    const lost = () => {
      if (over) return;
      over = true;
      void c.end().catch(() => {});
      again();
    };
    c.on("error", lost);
    c.on("end", lost);
    c.on("notification", (m) => {
      if (m.channel !== channel || !m.payload) return;
      try {
        fn(JSON.parse(m.payload) as N);
      } catch {
        /* not ours */
      }
    });
    try {
      await c.connect();
      await c.query(`LISTEN ${channel}`);
      client = c;
      if (stopped) return void c.end().catch(() => {});
      fn(null);
    } catch {
      lost();
    }
  };
  await connect();
  return async () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    await client?.end().catch(() => {});
  };
}
