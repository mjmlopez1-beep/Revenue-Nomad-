/**
 * Messages as they land (RN_CHAT_LIVE, off unless set): one open line per tab (app/api/table/live), which carries only
 * that member's own events, each the id of a conversation and what kind of change, never a word of it. The page then
 * reads the conversation through the usual checks. Off, or when the line is down, the page's slow check does the work.
 *
 * Kept in memory on the web process, the one writer: lib/table.ts tells noteChats of every commit, so whatever writes
 * in a conversation (Messages, a referral, a pod, the connector) is told here without saying so itself.
 */
import type { StoredConversation } from "./messageState";
import type { StoredPod } from "./pods/core";

export const chatLiveOn = (): boolean => /^(1|on|true|yes)$/i.test((process.env.RN_CHAT_LIVE ?? "").trim());

/** Lines one member may have open (tabs and devices), and all of them together. Past it the page keeps its slow check. */
export const LINES_EACH = 6;
export const LINES_ALL = 3000;
/** How often the sign-in is checked again, and the line kept warm. */
export const BEAT_MS = 25_000;

/** new: words came or changed. sent: only the member's own came (from any tab). read: the member read it (on another tab). state: closed, opened again or blocked, or a reaction. */
export interface ChatEvent {
  id: string;
  /** state, for a reaction: how many messages back it is, so the page reads no more than it needs. */
  back?: number;
  kind: "new" | "sent" | "read" | "state";
}
export interface Line {
  token: string;
  send: (e: ChatEvent) => void;
  close: () => void;
}
const lines = new Map<string, Set<Line>>();
let open = 0;

/** Null when the member, or Merlin, has as many lines as may be open. Else the way to take it off. */
export function openLine(member: string, l: Line): (() => void) | null {
  const mine = lines.get(member) ?? new Set<Line>();
  if (mine.size >= LINES_EACH || open >= LINES_ALL) return null;
  mine.add(l);
  lines.set(member, mine);
  open++;
  return () => {
    if (!mine.delete(l)) return;
    open--;
    if (!mine.size && lines.get(member) === mine) lines.delete(member);
  };
}
export const linesOpen = (member?: string) => (member ? lines.get(member)?.size ?? 0 : open);
/** Signed out: every line opened with that sign-in closes. */
export function closeLines(token: string | null | undefined) {
  if (token) for (const mine of [...lines.values()]) for (const l of [...mine]) if (l.token === token) l.close();
}
/** The process is ending (a deploy): each page opens a line to the next one, at a moment of its own. */
export function closeAllLines() {
  for (const mine of [...lines.values()]) for (const l of [...mine]) l.close();
}

interface Chats {
  conversations?: StoredConversation[];
  pods?: { list: StoredPod[] };
  closures?: Record<string, unknown>;
}
const wordsBy = (member: string, was: { by: string }[] | undefined, now: { by: string }[]): "new" | "sent" => {
  // After the last one there was: a pod at the most messages it keeps is as long as before when one comes.
  const last = was?.length ? now.lastIndexOf(was[was.length - 1]!) : -1;
  const came = now.slice(last >= 0 ? last + 1 : was?.length ?? 0);
  return came.length && came.every((m) => m.by === member) ? "sent" : "new";
};
type Words = { id: string; text: string; removed?: boolean };
/** Only reactions changed: how far back the first of them is. Else null. */
const reacted = (was: Words[] | undefined, now: Words[]): number | null => {
  if (!was?.length || was.length !== now.length) return null;
  let first = -1;
  for (let i = 0; i < now.length; i++) {
    const [a, b] = [was[i]!, now[i]!];
    if (a === b) continue;
    if (a.id !== b.id || a.text !== b.text || a.removed !== b.removed) return null;
    if (first < 0) first = i;
  }
  return first < 0 ? null : now.length - first;
};
/** What each side of a changed conversation is told. The side that was blocked is told nothing, and nobody that the other one read it. */
function* changes(was: Chats, now: Chats): Generator<[member: string, e: ChatEvent]> {
  if (was.conversations !== now.conversations) {
    const old = new Map((was.conversations ?? []).map((c) => [c.id, c]));
    for (const c of now.conversations ?? []) {
      const o = old.get(c.id);
      if (o === c) continue;
      const back = o && o.messages !== c.messages ? reacted(o.messages, c.messages) : null;
      for (const side of ["a", "b"] as const) {
        if (c.blockedBy && c.blockedBy !== c[side]) continue;
        if (back) {
          yield [c[side], { id: c.id, kind: "state", back }];
          continue;
        }
        const kind = !o || o.messages !== c.messages ? wordsBy(c[side], o?.messages, c.messages) : o.status !== c.status || o.blockedBy !== c.blockedBy || o.podAsk?.status !== c.podAsk?.status ? "state" : o.readAt[side] !== c.readAt[side] ? "read" : null;
        if (kind) yield [c[side], { id: c.id, kind }];
      }
    }
  }
  if (was.pods !== now.pods) {
    const old = new Map((was.pods?.list ?? []).map((p) => [p.id, p]));
    for (const p of now.pods?.list ?? []) {
      const o = old.get(p.id);
      if (!o || o === p) continue;
      const back = o.talk.messages !== p.talk.messages ? reacted(o.talk.messages, p.talk.messages) : null;
      for (const m of p.members) {
        if (back) {
          yield [m.id, { id: `pod_${p.id}`, kind: "state", back }];
          continue;
        }
        const kind = o.talk.messages !== p.talk.messages ? wordsBy(m.id, o.talk.messages, p.talk.messages) : o.talk.readAt[m.id] !== p.talk.readAt[m.id] ? "read" : null;
        if (kind) yield [m.id, { id: `pod_${p.id}`, kind }];
      }
    }
  }
}
/** Every commit (lib/table.ts flush): nothing is compared while nobody listens or no conversation was touched. Never throws. */
export function noteChats(was: object, now: object, touched: ReadonlySet<string> | null) {
  if (!open || !touched || !(touched.has("conversations") || touched.has("pods") || touched.has("closures"))) return;
  try {
    // An account just closed: its lines end now, not at the next beat.
    const shut = (now as Chats).closures;
    if (shut !== (was as Chats).closures) for (const id of [...lines.keys()]) if (shut?.[id]) for (const l of [...lines.get(id)!]) l.close();
    for (const [member, e] of changes(was as Chats, now as Chats)) for (const l of [...(lines.get(member) ?? [])]) l.send(e);
  } catch (err) {
    console.error(`live messages skipped on a save (${err instanceof Error ? err.name : "error"})`);
  }
}
