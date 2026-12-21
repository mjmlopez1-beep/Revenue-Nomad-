/**
 * The two calls lib/table.ts makes into the Postgres mirror: the state it loaded, and each state it commits. Each costs
 * one flag check and an assignment on the request path; the mirror module (and `pg`) is loaded only when the mirror is
 * on, and all its work runs later, off the request path (lib/db/mirror.ts). Nothing here can throw into the caller.
 */
import { mirrorOn } from "./env";

type MirrorModule = typeof import("./mirror");
let mod: MirrorModule | null = null;
let loading: Promise<MirrorModule | null> | null = null;
/** The newest state handed over before the module finished loading. */
let pending: object | null = null;

function load(): Promise<MirrorModule | null> {
  loading ??= import("./mirror").then(
    (m) => {
      mod = m;
      if (pending) m.noteState(pending);
      pending = null;
      return m;
    },
    (e) => {
      console.error(`db mirror: could not start (${e instanceof Error ? e.message : String(e)})`);
      return null;
    },
  );
  return loading;
}

/** A state now served (the one loaded, or one committed). The mirror catches up with the newest one in the background. */
export function mirrorNote(state: object): void {
  try {
    if (!mirrorOn()) return;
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
