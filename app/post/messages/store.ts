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

const sameNote = (a: MessageRec, b: MessageRec) => a.id === b.id && a.text === b.text && a.removed === b.removed && a.reported === b.reported && a.cid === b.cid;
/** The newer version of a conversation, using the old one's own objects wherever nothing changed, so nothing is drawn twice. */
export function newer(old: ConversationRec | undefined, c: ConversationRec): ConversationRec {
  if (!old) return c;
  const was = new Map(old.messages.map((m) => [m.id, m]));
  let same = old.messages.length === c.messages.length;
  const messages = c.messages.map((m, i) => {
    const o = was.get(m.id);
    if (o && sameNote(o, m)) {
      if (old.messages[i] !== o) same = false;
      return o;
    }
    same = false;
    return m;
  });
  const all = same ? old.messages : messages;
  const { messages: _a, ...x } = old;
  const { messages: _b, ...y } = c;
  return same && JSON.stringify(x) === JSON.stringify(y) ? old : { ...c, messages: all };
}

const sorted = (l: ConversationRec[]) => l.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
/** Counts what the member did here; a check that left before it doesn't overwrite it. */
let step = 0;
const did = new Map<string, number>();
export const startCheck = () => step;

/** The list as Merlin answered it. `from`: startCheck() when it was asked for. */
export function keepList(l: ConversationRec[], from: number) {
  const old = new Map((kept.list ?? []).map((c) => [c.id, c]));
  const next = l.map((c) => ((did.get(c.id) ?? 0) > from && old.has(c.id) ? old.get(c.id)! : newer(old.get(c.id), c)));
  // One started here while the check was on its way.
  const has = new Set(next.map((c) => c.id));
  for (const [id, n] of did) if (n > from && !has.has(id) && old.has(id)) next.push(old.get(id)!);
  sorted(next);
  const same = kept.loaded && kept.list?.length === next.length && next.every((c, i) => c === kept.list![i]);
  set({ list: same ? kept.list : next, loaded: true, failed: null, at: Date.now() });
}

/** One conversation's new state: the answer to what the member did. */
export function keepOne(c: ConversationRec) {
  did.set(c.id, ++step);
  const old = kept.list?.find((x) => x.id === c.id);
  set({ list: sorted([newer(old, c), ...(kept.list ?? []).filter((x) => x.id !== c.id)]) });
}

export const keepFailed = (failed: string) => set({ failed });
/** Signed out: nothing of theirs stays. */
export function forget(failed: string | null = null) {
  did.clear();
  kept = { list: null, loaded: false, failed, at: 0 };
  subs.forEach((f) => f());
}
