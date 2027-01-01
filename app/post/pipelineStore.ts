"use client";

/**
 * Your pipeline in the page (lib/pipeline.ts PipelineView): read once from GET /api/table?pipeline=1
 * and shared by Home's follow-ups, the Your pipeline page, the record's Your pipeline block and an
 * intro's line in Messages. Every pipeline action answers with the whole view, which takes its
 * place here, so each of them redraws at once. The member's own, from their own session only.
 */
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { calmFetch, post, type Action } from "../ui/shared";
import { CHANGED, isOpen, type PipelineDealAction, type PipelineRec, type PipelineView } from "@/lib/pipeline";
import { localDay } from "@/lib/localDay";
import { Lane } from "../ui/instant";

let view: PipelineView | null = null;
let failed = false;
let loading: Promise<void> | null = null;
let again: Promise<void> | null = null;
let loadedAt = 0;
/** Counts what took the view's place: a read asked before a change that landed since is older than what is shown. */
let turn = 0;
const subs = new Set<() => void>();
/** A stage picked shows at once and saves behind it (app/ui/instant.ts): `view` is the server's, `shown` is it with those picks on it. */
const pipeLane = new Lane<PipelineView>("pipeline", "A deal's stage");
let shown: PipelineView | null = null;
const tell = () => {
  shown = view && pipeLane.over(view);
  subs.forEach((f) => f());
};
pipeLane.subscribe(tell);
pipeLane.elsewhere(() => view && void loadPipeline(true));
type Move = Extract<Action, { type: "pipeline.move" }>;
/** The stage a deal is moved to, on the page at once. Sent as moved from the stage the server last said, so picks in a row are never refused for each other. */
const moveNow = <R extends { ok: boolean; message: string; land?: () => void }>(a: Move, send: (a: Move) => Promise<R>) =>
  pipeLane.tap<R>({
    key: a.id,
    show: (v) => ({ ...v, entries: v.entries.map((e) => (e.id === a.id ? { ...e, stage: a.stage } : e)) }),
    save: () => send({ ...a, ...(a.from ? { from: view?.entries.find((e) => e.id === a.id)?.stage ?? a.from } : {}) }),
  });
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
      const r = await calmFetch("/api/table?pipeline=1", { cache: "no-store" }, undefined, true);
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

const snap = () => shown;
/** The pipeline as it is this moment, right after a tap was saved. */
export const pipelineNow = snap;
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
export async function addTargets(ids: string[]): Promise<{ ok: boolean; message: string; made?: string[] }> {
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

/** Who the deal goes to, in words. Null with nobody named: a line says the company then, never "them". */
export const labelOf = (r: Pick<PipelineRec, "to">): string | null => (["them", "nobody yet", ""].includes(r.to.label) ? null : r.to.label);
/** Run a pipeline action. The answer's view takes the place of the one here. `leaving`: see post(). `made`: the deals an add made, and nothing that was there before: what its Undo takes out. */
export function pipelineAct(action: Action, leaving = false): Promise<PipeAnswer> {
  if (action.type === "pipeline.move") return moveNow(action, (a) => sendPipe(a, leaving));
  // Behind a stage still being saved, else at once: a page being left has no later.
  const sent = pipeLane.waiting && !leaving ? pipeLane.settled().then(() => sendPipe(action, leaving)) : sendPipe(action, leaving);
  return sent.then(({ land, ...r }) => (land?.(), r));
}
type PipeAnswer = { ok: boolean; message: string; /** A newer pick for the same deal came after it: say nothing. */ overtaken?: boolean; made?: string[]; tap?: TapDone };
async function sendPipe(action: Action, leaving: boolean): Promise<PipeAnswer & { land?: () => void }> {
  const r = await post<{ message?: string; pipeline?: PipelineView; made?: string[]; tap?: TapDone }>({ action }, leaving);
  if (r.error) {
    // Changed on another device: read again, so the next tap is about the deal as it is now.
    if (r.error === CHANGED) void loadPipeline(true);
    return { ok: false, message: r.error };
  }
  return { ok: true, message: r.message ?? "", land: () => setPipeline(r.pipeline), ...(r.made ? { made: r.made } : {}), ...(r.tap ? { tap: r.tap } : {}) };
}

/** This deal as it was last read. */
export const dealNow = (id: string): PipelineRec | undefined => shown?.entries.find((e) => e.id === id);

/** What a value form changed, with what it showed for that: an old page never puts an old price back over a newer one. */
export const valueChange = (r: Pick<PipelineRec, "id" | "value" | "pitch">, value: string, pitch: string) => {
  const [v0, p0] = [r.value ? String(r.value) : "", r.pitch ?? ""];
  const [v, p] = [value.trim(), pitch.trim()];
  const [money, seat] = [v !== v0, p !== p0];
  return { type: "pipeline.value" as const, id: r.id, ...(money ? { value: v || null } : {}), ...(seat ? { pitch: p || null } : {}), was: { ...(money ? { value: r.value ?? null } : {}), ...(seat ? { pitch: r.pitch ?? null } : {}) } };
};

/** The tap an action was, and the deals it changed (lib/tableTypes.ts ActionResult): what its Undo takes back, and nothing else. */
export type TapDone = { at: string; ids: string[] };
/** What Merlin says when the connection is gone (app/ui/shared.tsx post): the tap can be tried again as it was. */
const OFFLINE = /^Merlin (?:couldn't be reached|is taking too long)/;
const undoOf = (toast: Toast, tap: TapDone | undefined, undone?: () => void) => (tap?.ids.length ? { action: { label: "Undo", onClick: () => undoTap(toast, tap, undone) } } : {});
export const takeBack = (tap: TapDone): Action => ({ type: "pipeline.unsent", id: tap.ids[0], ids: tap.ids, at: tap.at }) as never;
/** Take back one tap on the deals it changed. With no connection the button stays: that change can still be taken back. */
const undoTap = (toast: Toast, tap: TapDone, undone?: () => void) =>
  void pipelineAct(takeBack(tap)).then((u) => {
    if (u.ok) undone?.();
    toast(u.message || (u.ok ? "Undone." : "That didn't go through. Try again."), !u.ok, u.ok || !OFFLINE.test(u.message) ? undefined : { ms: UNDO_MS, ...undoOf(toast, tap, undone) });
  });
/** Undo of one tap of the member, or of many deals they moved with one: the last one first. What moved on since stays, and is said. */
export function undoAll(toast: Toast, taps: TapDone[], undone?: () => void): { ms?: number; action?: { label: string; onClick: () => void } } {
  if (!taps.length) return {};
  if (taps.length === 1) return { ms: UNDO_MS, ...undoOf(toast, taps[0], undone) };
  const back = async (left: TapDone[], went: number) => {
    let wrong = "";
    while (left.length) {
      const u = await pipelineAct(takeBack(left[left.length - 1]));
      if (!u.ok) wrong = u.message;
      if (!u.ok && OFFLINE.test(u.message)) return toast(u.message, true, { ms: UNDO_MS, action: { label: "Undo", onClick: () => void back(left, went) } });
      left = left.slice(0, -1);
      if (u.ok) went++;
    }
    if (went) undone?.();
    toast(wrong || `Moved ${went} deals back.`, !!wrong);
  };
  return { ms: UNDO_MS, action: { label: "Undo", onClick: () => void back(taps, 0) } };
}
/** A save with no answer after this long is said to have failed. Sent again it is the same note, call or price: the form's own id goes with it. */
const PATIENCE_MS = 20_000;
const orLate = <T extends { error?: string }>(answer: Promise<T>): Promise<T | { error: string }> =>
  new Promise((done, fail) => {
    const t = setTimeout(() => done({ error: "Merlin is taking too long to answer. Try again." }), PATIENCE_MS);
    answer.then(done, fail).finally(() => clearTimeout(t));
  });
/** How long Undo stays up. */
export const UNDO_MS = 9000;
/**
 * A tap on the new Pipeline (RN_PIPE2): sent with the member's own day, said in the server's words, with Undo for every deal
 * that one tap changed. `quiet`: a page that says a refusal itself, where the member is looking. `undone`: what the page does once it is taken back.
 */
export async function tapDeal(toast: Toast, action: Action | PipelineDealAction, quiet = false, undone?: () => void): Promise<{ ok: boolean; message: string }> {
  type Answer = { message?: string; pipeline?: PipelineView; tap?: TapDone; error?: string };
  const send = (a: Action | PipelineDealAction) => orLate(post<Answer>({ action: { ...a, today: localDay() } as never })) as Promise<Answer>;
  if (action.type === "pipeline.move") {
    const m = await moveNow(action as Move, async (a) => ((x: Answer) => ({ ok: !x.error, message: x.error ?? x.message ?? "", tap: x.tap, land: () => setPipeline(x.pipeline) }))(await send(a)));
    // The same deal was moved again since: the newer pick speaks for both.
    if (m.overtaken) return { ok: false, message: "" };
    return m.ok ? said({ message: m.message, tap: m.tap }) : said({ error: m.message });
  }
  await pipeLane.settled();
  return said(await send(action), true);

  function said(r: Answer, put = false): { ok: boolean; message: string } {
  if (r.error) {
    if (!quiet) toast(r.error, true);
    // A page that says it itself reads the deal again too (new/Ask.tsx).
    if (!quiet && r.error === CHANGED) void loadPipeline(true);
    return { ok: false, message: r.error };
  }
  if (put) setPipeline(r.pipeline);
  toast(r.message || "Saved.", false, { ms: UNDO_MS, ...undoOf(toast, r.tap, undone) });
  return { ok: true, message: r.message ?? "" };
  }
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

type Toast = (text: string, err?: boolean, opts?: { action?: { label: string; onClick: () => void }; ms?: number; behind?: boolean; keep?: { do: Action; way?: string } }) => void;
/**
 * A drafted note's "Mark as sent": the deal moves to Sent (made at Sent when there is none) and the touch is
 * logged (pipeline.sent with `mark`), then "Moved to Sent." with Undo (pipeline.unsent puts it back as it was).
 */
export async function markAsSent(toast: Toast, a: Extract<Action, { type: "pipeline.sent" }>, undone?: () => void, way?: string): Promise<boolean> {
  return withUndo(toast, { ...a, mark: true }, undone, undefined, way);
}
/** A follow-up or a nudge the member says went out (pipeline.followed), with the same Undo. `seen`: the deal as Home's plan had it (lib/pipeline.ts noteSeen). */
export const markFollowed = (toast: Toast, id: string, undone?: () => void, seen?: string): Promise<boolean> => withUndo(toast, { type: "pipeline.followed", id, ...(seen ? { seen } : {}) }, undone);
/**
 * An answer on Home's "Your first reply" (lib/pipeline.ts planTap), about the deal as its card had it, with the same Undo. When the
 * deal has moved on since, the server says where it is, nothing changes, and it is read again.
 */
export async function planTap(toast: Toast, a: Omit<Extract<PipelineDealAction, { type: "pipeline.plan" }>, "type">, say: string | ((due: string | null) => string), undone: () => void): Promise<boolean> {
  const ok = await withUndo(toast, { ...a, type: "pipeline.plan" } as never, undone, say);
  if (!ok) await loadPipeline(true);
  return ok;
}
async function withUndo(toast: Toast, action: Action, undone?: () => void, say?: string | ((due: string | null) => string), way?: string): Promise<boolean> {
  const r = await post<{ message?: string; pipeline?: PipelineView; tap?: TapDone }>({ action });
  if (r.error) return toast(r.error, true), false;
  setPipeline(r.pipeline);
  // Undo only for what this tap did: the same note said twice changed nothing. An answer given twice has the first one's.
  const plan = (action.type as string) === "pipeline.plan" ? r.pipeline?.entries.find((x) => x.id === (action as unknown as { id: string }).id) : undefined;
  const tap = r.tap?.ids.length ? r.tap : plan?.undoAt ? { at: plan.undoAt, ids: [plan.id] } : undefined;
  toast(typeof say === "function" ? say(plan?.due ?? null) : say ?? (r.message || "Moved to Sent."), false, { ms: UNDO_MS, ...(tap ? { keep: { do: takeBack(tap), ...(way ? { way } : {}) } } : {}), ...undoOf(toast, tap, undone) });
  return true;
}
