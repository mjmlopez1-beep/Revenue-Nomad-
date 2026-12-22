/**
 * The two calls lib/table.ts makes into the Postgres mirror: the state it loaded, and each state it commits. Each costs
 * one flag check and an assignment on the request path; the mirror module (and `pg`) is loaded only when the mirror is
 * on, and all its work runs later, off the request path (lib/db/mirror.ts). Nothing here can throw into the caller.
 */
import { feedOn, mirrorOn } from "./env";
import { numberState, versionOf } from "./version";
import { keysChanged, noteCommit, type ChangedKeys } from "../data/own";
import type { Origin } from "./guard";
import { readsOn } from "../data/mode";
import type { State } from "../table";

type Run = Parameters<typeof keysChanged>[0];
/** What a change wrote, for reads that must see a member's own changes (lib/data/own.ts). Before the draft is finished; null with the reads off. */
export function mirrorKeys(run: Run): ChangedKeys {
  try {
    return readsOn() ? keysChanged(run) : null;
  } catch {
    return null;
  }
}
/** Number a committed state with the feed on, and remember what it changed with the reads on. */
function number(state: object, was?: object, keys?: ChangedKeys): void {
  if (!feedOn()) return;
  // Numbered already when the read models count the commit (lib/views/version.ts stampCommit): one number, both places.
  const v = versionOf(state) ?? numberState(state);
  if (readsOn() || process.env.RN_DB_BALANCES) noteCommit(state as State, v, was as State | undefined, keys);
}

type MirrorModule = typeof import("./mirror");
let mod: MirrorModule | null = null;
let loading: Promise<MirrorModule | null> | null = null;
/** The newest state handed over before the module finished loading. */
let pending: object | null = null;
/** The state loaded from the JSON file, when it was handed over before the module finished loading. */
let loadedPending: object | null = null;
let loadedFrom: Origin = "file";

function load(): Promise<MirrorModule | null> {
  loading ??= import("./mirror").then(
    (m) => {
      mod = m;
      if (loadedPending) m.noteLoaded(loadedPending, loadedFrom);
      if (pending && pending !== loadedPending) m.noteState(pending);
      pending = null;
      loadedPending = null;
      return m;
    },
    (e) => {
      console.error(`db mirror: could not start (${e instanceof Error ? e.message : String(e)})`);
      return null;
    },
  );
  return loading;
}

/**
 * The state as loaded from the JSON file: the mirror's start-up sync compares Postgres with this one, never with a
 * change committed after it (lib/db/mirror.ts noteLoaded), then catches up with the newest. `from`: its file, a first start
 * with none, or a backup: the guard (lib/db/guard.ts) lets the last two delete nothing.
 */
export function mirrorLoaded(state: object, from: Origin = "file"): void {
  try {
    if (!mirrorOn()) return;
    number(state);
    if (mod) return mod.noteLoaded(state, from);
    loadedPending = state;
    loadedFrom = from;
    pending = state;
    void load();
  } catch {
    /* the mirror never fails a request */
  }
}

/** A state committed (`was` the one before it, `keys` from mirrorKeys). The mirror catches up with the newest one in the background. */
export function mirrorNote(state: object, was?: object, keys?: ChangedKeys): void {
  try {
    if (!mirrorOn()) return;
    number(state, was, keys);
    if (mod) return mod.noteState(state);
    pending = state;
    void load();
  } catch {
    /* the mirror never fails a request */
  }
}

/** The mirror module when it is on and loaded (the admin endpoint), else null. */
export async function mirrorModule(): Promise<MirrorModule | null> {
  if (!mirrorOn()) return null;
  return mod ?? load();
}
