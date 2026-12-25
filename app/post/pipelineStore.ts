"use client";

/**
 * Your pipeline in the page (lib/pipeline.ts PipelineView): read once from GET /api/table?pipeline=1
 * and shared by Home's follow-ups, the Your pipeline page, the record's Your pipeline block and an
 * intro's line in Messages. Every pipeline action answers with the whole view, which takes its
 * place here, so each of them redraws at once. The member's own, from their own session only.
 */
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { post, type Action } from "../ui/shared";
import { dealAs, isOpen, type PipelineDealAction, type PipelineView } from "@/lib/pipeline";
import { localDay } from "@/lib/localDay";

let view: PipelineView | null = null;
let failed = false;
let loading: Promise<void> | null = null;
let again: Promise<void> | null = null;
let loadedAt = 0;
/** Counts what took the view's place: a read asked before a change that landed since is older than what is shown. */
let turn = 0;
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());
/** Read again after this long, when a part that shows it is drawn. */
const STALE_MS = 60_000;

export function setPipeline(v: PipelineView | null | undefined) {
  if (!v) return;
  turn++;
  view = v;
  failed = false;
  loadedAt = Date.now();
  tell();
}

/** Read the pipeline from the server (one request at a time). */
export function loadPipeline(force = false): Promise<void> {
  // Asked again after a change while an older read is under way: that one may not have it, so read once more after it.
  if (loading) return force ? (again ??= loading.then(() => ((again = null), loadPipeline(true)))) : loading;
  if (!force && view && Date.now() - loadedAt < STALE_MS) return Promise.resolve();
  const asked = turn;
  loading = (async () => {
    try {
      const r = await fetch("/api/table?pipeline=1", { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const v = (await r.json()) as PipelineView;
      // On a slow connection a change's own answer can come first: this older read never puts the old value back.
      if (asked === turn) setPipeline(v);
    } catch {
      if (asked !== turn) return;
      failed = true;
      tell();
    } finally {
      loading = null;
    }
  })();
  return loading;
}

const snap = () => view;
const failSnap = () => failed;
const sub = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

/** The pipeline as last read. `load`: read it when this part is drawn (and again once it is a minute old). */
export function usePipeline(load = true): { view: PipelineView | null; failed: boolean } {
  const v = useSyncExternalStore(sub, snap, () => null);
  const f = useSyncExternalStore(sub, failSnap, () => false);
  useEffect(() => {
    if (load) void loadPipeline();
  }, [load]);
  return { view: v, failed: f };
}

/* ---------- Add to pipeline, at once ---------- */

/**
 * Companies on their way onto the target list: shown as added the moment the member taps (beta
 * feedback: the button felt dead while the server answered, so it was tapped three times). A
 * company here can't be added twice. On a refusal it leaves again and the caller says why.
 */
let adding: ReadonlySet<string> = new Set();
const addingSnap = () => adding;
const emptySet: ReadonlySet<string> = new Set();

/** The companies being added to the target list right now (before the server answers). */
export function useAddingTargets(): ReadonlySet<string> {
  return useSyncExternalStore(sub, addingSnap, () => emptySet);
}

/** Every company on the target list (an open deal), and those on their way there: what "Added" buttons read. */
export function useTargetIds(load = false): ReadonlySet<string> {
  const { view: v } = usePipeline(load);
  const a = useAddingTargets();
  return useMemo(() => targetIdsOf(v, a), [v, a]);
}
/** The companies whose deal is open (Target to Proposal), and those on their way there: Your pipeline on Companies, as Pipeline's board counts. */
let openKept: { v: unknown; a: ReadonlySet<string>; ids: ReadonlySet<string> } | null = null;
export function useOpenDealIds(): ReadonlySet<string> {
  const { view: v } = usePipeline(false);
  const a = useAddingTargets();
  return useMemo(() => {
    if (openKept && openKept.v === v && openKept.a === a) return openKept.ids;
    const ids = new Set([...(v?.entries ?? []).filter((e) => isOpen(e.stage)).map((e) => e.company), ...a]);
    openKept = { v, a, ids };
    return ids;
  }, [v, a]);
}
/** The stages a company can be added again from. With the new Pipeline on, one that went quiet too: adding it wakes its deal (lib/pipelineActions.ts). */
const backIn = (v: { pipe2?: true } | null | undefined): readonly string[] => (v?.pipe2 ? ["lost", "notnow", "quiet"] : ["lost", "notnow"]);
/** One set for the same pipeline and the same companies on their way, whoever asks: lists built from it are then built once (ui3/data.ts sharedLists). */
let idsKept: { v: unknown; a: ReadonlySet<string>; ids: ReadonlySet<string> } | null = null;
function targetIdsOf(v: { entries: { stage: string; company: string }[]; pipe2?: true } | null | undefined, a: ReadonlySet<string>): ReadonlySet<string> {
  if (idsKept && idsKept.v === v && idsKept.a === a) return idsKept.ids;
  const ids = new Set([...(v?.entries ?? []).filter((e) => !backIn(v).includes(e.stage)).map((e) => e.company), ...a]);
  idsKept = { v, a, ids };
  return ids;
}

/**
 * Add companies to the target list, optimistically: they read as added at once, a company already
 * on its way is never sent twice, and on a refusal they come off again with the server's reason.
 */
export async function addTargets(ids: string[]): Promise<{ ok: boolean; message: string }> {
  const on = new Set((view?.entries ?? []).filter((e) => !backIn(view).includes(e.stage)).map((e) => e.company));
  const fresh = [...new Set(ids)].filter((id) => !adding.has(id) && !on.has(id));
  if (!fresh.length) return { ok: true, message: "Already in your pipeline." };
  adding = new Set([...adding, ...fresh]);
  tell();
  try {
    return await pipelineAct({ type: "pipeline.add", companyIds: fresh });
  } finally {
    const left = new Set(adding);
    for (const id of fresh) left.delete(id);
    adding = left;
    tell();
  }
}

/** Run a pipeline action. The answer's view takes the place of the one here. `leaving`: see post(). */
export async function pipelineAct(action: Action, leaving = false): Promise<{ ok: boolean; message: string }> {
  const r = await post<{ message?: string; pipeline?: PipelineView }>({ action }, leaving);
  if (r.error) return { ok: false, message: r.error };
  setPipeline(r.pipeline);
  return { ok: true, message: r.message ?? "" };
}

/** Take back one tap on the deals it changed. `at`: which tap (PipelineRec.undoAt), so an old button never undoes a newer one. */
const undoTap = (toast: Toast, ids: string[], at: string | undefined, undone?: () => void) =>
  void pipelineAct({ type: "pipeline.unsent", ids, ...(at ? { at } : {}) } as never).then((u) => (u.ok && undone?.(), toast(u.message || (u.ok ? "Undone." : "That didn't go through. Try again."), !u.ok)));
/** How long Undo stays up. */
export const UNDO_MS = 9000;
/**
 * A tap on the new Pipeline (RN_PIPE2): sent with the member's own day, said in the server's words, with Undo for every deal
 * that one tap changed. `quiet`: a page that says a refusal itself, where the member is looking.
 */
export async function tapDeal(toast: Toast, action: Action | PipelineDealAction, quiet = false, undone?: () => void): Promise<{ ok: boolean; message: string }> {
  const was = new Map((view?.entries ?? []).map((e) => [e.id, e.undoAt]));
  const r = await post<{ message?: string; pipeline?: PipelineView }>({ action: { ...action, today: localDay() } as never });
  if (r.error) {
    if (!quiet) toast(r.error, true);
    return { ok: false, message: r.error };
  }
  setPipeline(r.pipeline);
  // Another tab may have changed a deal since the last read: this tap's are the ones with the newest mark.
  const fresh = (r.pipeline?.entries ?? []).filter((e) => e.undoAt && e.undoAt !== was.get(e.id));
  const at = fresh.map((e) => e.undoAt!).sort().pop();
  const ids = fresh.filter((e) => e.undoAt === at).map((e) => e.id);
  toast(r.message || "Saved.", false, { ms: UNDO_MS, ...(ids.length ? { action: { label: "Undo", onClick: () => undoTap(toast, ids, at, undone) } } : {}) });
  return { ok: true, message: r.message ?? "" };
}

/** A note that asks someone for an intro (lib/moveNote.ts noteAsks), as its sent action carries it: the deal waits on them. */
export const asAsk = (help?: boolean): { intro?: true; channel?: "intro" } => (help ? { intro: true, channel: "intro" } : {});

/** After a note is copied or opened in the member's mail: nothing is recorded until they say it went out. */
export const ASK_SENT = "Did you send it?";
export const ASK_SENT_YES = "Mark as sent";
/** How long the question stays up: the member is in their mail, writing. */
export const ASK_SENT_MS = 10 * 60_000;
/**
 * The bar at the bottom, once the note's sheet is closed (the sheet asks it itself while it is open: SentAsk.tsx).
 * "Did you send it?" with one tap to mark it sent (owner audit, Dec 22, 2026: copying a note never changes a stage). `before`:
 * what just happened ("Note copied."). Only the tap records it (`yes`: the page's own Mark as sent, which keeps its Undo).
 */
export function askSent(toast: Toast, yes: () => unknown, before = ""): void {
  toast(before ? `${before} ${ASK_SENT}` : ASK_SENT, false, { ms: ASK_SENT_MS, behind: true, action: { label: ASK_SENT_YES, onClick: () => void yes() } });
}

type Toast = (text: string, err?: boolean, opts?: { action?: { label: string; onClick: () => void }; ms?: number; behind?: boolean }) => void;
/**
 * A drafted note's "Mark as sent": the deal moves to Sent (made at Sent when there is none) and the touch is
 * logged (pipeline.sent with `mark`), then "Moved to Sent." with Undo (pipeline.unsent puts it back as it was).
 */
export async function markAsSent(toast: Toast, a: Extract<Action, { type: "pipeline.sent" }>, undone?: () => void): Promise<boolean> {
  return withUndo(toast, { ...a, mark: true }, (e) => e.company === a.companyId && !["won", "lost", "notnow"].includes(e.stage), undone);
}
/** A follow-up or a nudge the member says went out (pipeline.followed), with the same Undo. `seen`: the deal as Home's plan had it (lib/pipeline.ts noteSeen). */
export const markFollowed = (toast: Toast, id: string, undone?: () => void, seen?: string): Promise<boolean> => withUndo(toast, { type: "pipeline.followed", id, ...(seen ? { seen } : {}) }, (e) => e.id === id, undone);
/**
 * An answer on Home's "Your first reply" (lib/pipeline.ts planTap), about the deal as its card had it, with the same Undo. When the
 * deal has moved on since, the server says where it is, nothing changes, and it is read again. `say`: what is said when it is
 * saved, or null for the server's own words (the day of a call).
 */
export async function planTap(toast: Toast, a: Omit<Extract<PipelineDealAction, { type: "pipeline.plan" }>, "type">, say: string | null, undone: () => void): Promise<boolean> {
  const ok = await withUndo(toast, { ...a, type: "pipeline.plan" } as never, (e) => e.id === a.id, undone, say ?? undefined);
  if (!ok) await loadPipeline(true);
  return ok;
}
async function withUndo(toast: Toast, action: Action, find: (e: PipelineView["entries"][number]) => boolean, undone?: () => void, say?: string): Promise<boolean> {
  const r = await post<{ message?: string; pipeline?: PipelineView }>({ action });
  if (r.error) return toast(r.error, true), false;
  setPipeline(r.pipeline);
  const e = r.pipeline?.entries.find(find);
  toast(say ?? (r.message || "Moved to Sent."), false, {
    ms: 9000,
    ...(e
      ? {
          keep: true,
          action: {
            label: "Undo",
            onClick: () => (e.undoAt ? undoTap(toast, [e.id], e.undoAt, undone) : void pipelineAct({ type: "pipeline.unsent", id: e.id, as: dealAs(e) } as never).then((u) => (u.ok && undone?.(), toast(u.message || (u.ok ? "Undone." : "That didn't go through. Try again."), !u.ok)))),
          },
        }
      : {}),
  });
  return true;
}
