/**
 * The two calls lib/table.ts makes into the Postgres mirror: the state it loaded, and each state it commits. Each costs
 * one flag check and an assignment on the request path; the mirror module (and `pg`) is loaded only when the mirror is
 * on, and all its work runs later, off the request path (lib/db/mirror.ts). Nothing here can throw into the caller.
 */
import { feedOn, mirrorOn } from "./env";
import { numberState, versionOf } from "./version";

type MirrorModule = typeof import("./mirror");
let mod: MirrorModule | null = null;
let loading: Promise<MirrorModule | null> | null = null;
/** The newest state handed over before the module finished loading. */
let pending: object | null = null;
/** The state loaded from the JSON file, when it was handed over before the module finished loading. */
let loadedPending: object | null = null;

function load(): Promise<MirrorModule | null> {
  loading ??= import("./mirror").then(
    (m) => {
      mod = m;
      if (loadedPending) m.noteLoaded(loadedPending);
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
 * change committed after it (lib/db/mirror.ts noteLoaded), then catches up with the newest.
 */
export function mirrorLoaded(state: object): void {
  try {
    if (!mirrorOn()) return;
    if (feedOn()) numberState(state);
    if (mod) return mod.noteLoaded(state);
    loadedPending = state;
    pending = state;
    void load();
  } catch {
    /* the mirror never fails a request */
  }
}

/** A state committed. The mirror catches up with the newest one in the background. */
export function mirrorNote(state: object): void {
  try {
    if (!mirrorOn()) return;
    // Numbered already when the read models count the commit (lib/views/version.ts stampCommit): one number, both places.
    if (feedOn() && versionOf(state) === null) numberState(state);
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
