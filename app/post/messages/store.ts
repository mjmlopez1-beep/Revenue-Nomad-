/**
 * The member's conversations, kept while the app is open: coming back to Messages shows them at once and checks for
 * anything new behind them. One copy for the page and for every record's "Open conversation". A signed-out answer
 * empties it, and a tab that changes member loads again (ui/whoseTab.ts), so nobody sees anyone else's.
 *
 * An answer that left before the member's own send or read never puts the older version back.
 */
import type { ConversationRec, MessageRec } from "@/lib/tableTypes";

export interface Kept {
  /** Null until the first answer. Newest first. */
  list: ConversationRec[] | null;
  /** The whole list was read, not only a conversation put here by a record. */
  loaded: boolean;
  failed: string | null;
  at: number;
  /** A message and everything that answers it, read when its replies are opened (the new Messages), by "conversation|message". */
  replies?: Record<string, MessageRec[]>;
}
let kept: Kept = { list: null, loaded: false, failed: null, at: 0 };
const subs = new Set<() => void>();
export const getKept = () => kept;
export const onKept = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
const set = (p: Partial<Kept>) => {
  kept = { ...kept, ...p };
  subs.forEach((f) => f());
};

const sameNote = (a: MessageRec, b: MessageRec) => a.id === b.id && a.text === b.text && a.removed === b.removed && a.reported === b.reported && a.cid === b.cid && a.mate === b.mate && a.re === b.re && JSON.stringify([a.co, a.th, a.rx, a.men]) === JSON.stringify([b.co, b.th, b.rx, b.men]);
/**
 * The newer version of a conversation, using the old one's own objects wherever nothing changed, so nothing is drawn twice.
 * Merlin answers with the last messages only (`earlier`: how many it left out); the older ones read before stay in front.
 * Null when there is a hole between the two: more is needed to join them.
 */
export function joined(old: ConversationRec | undefined, c: ConversationRec): ConversationRec | null {
  if (!old) return c;
  const was = new Map(old.messages.map((m, i) => [m.id, i]));
  const at = c.messages.length ? was.get(c.messages[0]!.id) : undefined;
  if (c.earlier && at === undefined && old.messages.length && !c.messages.some((m) => m.id === old.messages[0]!.id)) return null;
  const front = c.earlier && at ? old.messages.slice(0, at) : [];
  const messages = [
    ...front,
    ...c.messages.map((m) => {
      const o = was.get(m.id);
      return o !== undefined && sameNote(old.messages[o]!, m) ? old.messages[o]! : m;
    }),
  ];
  const earlier = Math.max(0, (c.earlier ?? 0) - front.length);
  const next: ConversationRec = { ...c, messages: messages.length === old.messages.length && messages.every((m, i) => m === old.messages[i]) ? old.messages : messages };
  if (earlier) next.earlier = earlier;
  else delete next.earlier;
  const bare = (x: ConversationRec) => JSON.stringify(Object.entries({ ...x, messages: 0 }).sort(([a], [b]) => (a < b ? -1 : 1)));
  return next.messages === old.messages && bare(next) === bare(old) ? old : next;
}

const sorted = (l: ConversationRec[]) => l.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
/** Counts what the member did here; a check that left before it doesn't overwrite it. */
let step = 0;
const did = new Map<string, number>();
export const startCheck = () => step;

/**
 * The list as Merlin answered it. `from`: startCheck() when it was asked for. Says whether every conversation was taken
 * as it came, and which ones have a hole to fill (they stay as they were until then).
 */
export function keepList(l: ConversationRec[], from: number): { whole: boolean; holes: string[] } {
  const old = new Map((kept.list ?? []).map((c) => [c.id, c]));
  const holes: string[] = [];
  let whole = true;
  const next = l.map((c) => {
    const o = old.get(c.id);
    if (o && (did.get(c.id) ?? 0) > from) {
      whole = false;
      return o;
    }
    const j = joined(o, c);
    if (!j) holes.push(c.id);
    return j ?? o!;
  });
  // One started here while the check was on its way.
  const has = new Set(next.map((c) => c.id));
  for (const [id, n] of did)
    if (n > from && !has.has(id) && old.has(id)) {
      whole = false;
      next.push(old.get(id)!);
    }
  sorted(next);
  const same = kept.loaded && kept.list?.length === next.length && next.every((c, i) => c === kept.list![i]);
  set({ list: same ? kept.list : next, loaded: true, failed: null, at: Date.now() });
  return { whole: whole && !holes.length, holes };
}
/** Nothing changed since the last answer. */
export const keepSame = () => set({ failed: null, at: Date.now() });
export const oneOf = (id: string) => kept.list?.find((x) => x.id === id);

/** One conversation's new state: the answer to what the member did, or its last messages. */
export function keepOne(c: ConversationRec) {
  did.set(c.id, ++step);
  set({ list: sorted([joined(oneOf(c.id), c) ?? c, ...(kept.list ?? []).filter((x) => x.id !== c.id)]) });
}
export const changedSince = (id: string, from: number) => (did.get(id) ?? 0) > from;

/** Older messages, in front of the first one read so far. */
export function keepOlder(id: string, page: ConversationRec, before: string) {
  const c = oneOf(id);
  if (!c || c.messages[0]?.id !== before) return;
  const { earlier: _, ...rest } = c;
  const next = { ...rest, messages: [...page.messages, ...c.messages], ...(page.earlier ? { earlier: page.earlier } : {}) };
  set({ list: kept.list!.map((x) => (x.id === id ? next : x)) });
}

/** One message as it now is (a reaction): where it stands in its conversation, and among the replies that are open. */
export function keepNote(id: string, note: string, p: Partial<MessageRec>) {
  did.set(id, ++step);
  const put = (l: MessageRec[]) => l.map((m) => (m.id === note ? { ...m, ...p } : m));
  set({
    list: kept.list && kept.list.map((c) => (c.id === id ? { ...c, messages: put(c.messages) } : c)),
    ...(kept.replies ? { replies: Object.fromEntries(Object.entries(kept.replies).map(([k, l]) => [k, k.startsWith(`${id}|`) ? put(l) : l])) } : {}),
  });
}
export const keepReplies = (id: string, root: string, l: MessageRec[]) => set({ replies: { ...kept.replies, [`${id}|${root}`]: l } });

export const keepFailed = (failed: string) => set({ failed });
/** Signed out: nothing of theirs stays. */
export function forget(failed: string | null = null) {
  did.clear();
  kept = { list: null, loaded: false, failed, at: 0 };
  subs.forEach((f) => f());
}
