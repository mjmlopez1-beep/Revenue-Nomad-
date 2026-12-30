/**
 * What a message carries beside its words in the new Messages (RN_MSG2, step 2): reactions, the message it answers and the people
 * it names with @. The same for a pod and for two people. Pure, so the server, the page and the tests share it.
 *
 *   re    the id of the message it answers: always a first one, never another reply. When that one is gone, or the reader
 *         can't see it, the reply stands on its own among the others.
 *   rx    who reacted, by reaction. Never a message: it marks nothing unread, moves no conversation up and tells nobody.
 *   men   who in the pod is named, and with which words.
 */
import type { MessageRec } from "./tableTypes";

/** Every reaction there is, in the order they are offered. */
export const REACTIONS = ["👍", "🎉", "👏", "❤️", "👀", "✅"] as const;
export type Reaction = (typeof REACTIONS)[number];
export const isReaction = (v: unknown): v is Reaction => (REACTIONS as readonly unknown[]).includes(v);
export const REACTION_NAME: Record<Reaction, string> = { "👍": "Thumbs up", "🎉": "Celebrate", "👏": "Clap", "❤️": "Heart", "👀": "Looking", "✅": "Done" };

export interface TalkMore {
  /** The first message it answers (its id). */
  re?: string;
  /** Member ids by reaction. */
  rx?: Record<string, string[]>;
  /** Who it names, and the words that name them ("@Vera"). */
  men?: { id: string; w: string }[];
}
type Said = TalkMore & { id: string; by: string; at: string };

export interface Replies {
  n: number;
  at: string;
  by: string[];
}
const NO_REPLIES: ReadonlyMap<string, Replies> = new Map();
/** Of a conversation as one reader sees it, whole: each message with replies, how many, who wrote them (the last three) and when the last came. */
export function repliesIn(all: readonly Said[]): ReadonlyMap<string, Replies> {
  if (!all.some((m) => m.re)) return NO_REPLIES;
  const ids = new Set(all.map((m) => m.id));
  const out = new Map<string, Replies>();
  for (const m of all) {
    if (!m.re || !ids.has(m.re)) continue;
    const r = out.get(m.re);
    out.set(m.re, { n: (r?.n ?? 0) + 1, at: m.at, by: [...(r?.by ?? []).filter((x) => x !== m.by), m.by].slice(-3) });
  }
  return out;
}
/** The message a reply goes under: the one named, or the one that one answers. Undefined when it isn't there. */
export function rootOf<M extends Said>(all: readonly M[], id: unknown): M | undefined {
  const m = all.find((x) => x.id === String(id ?? ""));
  return (m?.re && all.find((x) => x.id === m.re)) || m;
}
/** What the reader's page gets of it: public ids and first names only. `hides`: someone the reader blocked. */
export function moreFor(m: Said, replies: ReadonlyMap<string, Replies>, x: { me: string; pub: (id: string) => string; first: (id: string) => string; hides?: (id: string) => boolean }): Pick<MessageRec, "re" | "th" | "rx" | "men"> {
  const th = replies.get(m.id);
  const rx = REACTIONS.flatMap((e) => {
    const who = (m.rx?.[e] ?? []).filter((id) => !x.hides?.(id));
    return who.length ? [{ e, n: who.length, ...(who.includes(x.me) ? { mine: true as const } : {}), who: who.map((id) => (id === x.me ? "You" : x.first(id))) }] : [];
  });
  return {
    ...(m.re && replies.has(m.re) ? { re: m.re } : {}),
    ...(th ? { th: { n: th.n, at: th.at, by: th.by.map(x.pub) } } : {}),
    ...(rx.length ? { rx } : {}),
    ...(m.men?.length ? { men: m.men.map((a) => ({ w: a.w, ...(a.id === x.me ? { me: true as const } : {}) })) } : {}),
  };
}
/** One person's reaction on or off. True when it changed. */
export function reactTo(m: TalkMore, who: string, e: Reaction, on: boolean): boolean {
  const had = m.rx?.[e] ?? [];
  if (had.includes(who) === on) return false;
  const next = on ? [...had, who] : had.filter((x) => x !== who);
  const rx = { ...m.rx, [e]: next };
  if (!next.length) delete rx[e];
  if (Object.keys(rx).length) m.rx = rx;
  else delete m.rx;
  return true;
}
/** Someone closed their account: their reactions and the marks that named them go. */
export function forgetIn(list: TalkMore[], who: string): void {
  for (const m of list) {
    if (m.rx) for (const e of REACTIONS) reactTo(m, who, e, false);
    if (m.men?.some((a) => a.id === who)) {
      m.men = m.men.filter((a) => a.id !== who);
      if (!m.men.length) delete m.men;
    }
  }
}

/* ---------- naming someone ---------- */

export interface Named {
  id: string;
  name: string;
  first: string;
}
const low = (s: string) => s.toLocaleLowerCase("en-US");
/** What the box writes for them: "@Vera", or their whole name when someone else there has the same first name. */
export const atWords = (p: Named, all: readonly Named[]): string => `@${all.some((x) => x.id !== p.id && low(x.first) === low(p.first)) ? p.name : p.first}`;
/** Who a message names among `all`: each person once, with the words as they were written. A first name two of them share names nobody. */
export function namedIn(text: string, all: readonly Named[]): { id: string; w: string }[] {
  if (!text.includes("@")) return [];
  const t = low(text);
  const out: { id: string; w: string }[] = [];
  // The longest first, so "@Dana Whit" is never taken for "@Dana".
  const ways = all.flatMap((p) => [...new Set([`@${p.name}`, atWords(p, all)])].map((w) => ({ id: p.id, w: low(w) }))).filter((x) => x.w.length > 1).sort((a, b) => b.w.length - a.w.length);
  const taken: [number, number][] = [];
  for (const x of ways)
    for (let i = t.indexOf(x.w); i >= 0; i = t.indexOf(x.w, i + 1)) {
      const end = i + x.w.length;
      const alone = (i === 0 || /[^\p{L}\p{N}_.@-]/u.test(t[i - 1]!)) && (end === t.length || /[^\p{L}\p{N}_@-]/u.test(t[end]!));
      if (!alone || taken.some(([a, b]) => i < b && end > a)) continue;
      taken.push([i, end]);
      if (!out.some((y) => y.id === x.id)) out.push({ id: x.id, w: text.slice(i, end) });
    }
  return out;
}

/* ---------- finding a word ---------- */

/** Letters asked for before what was said is looked through. */
export const FIND_FROM = 2;
/** The words around the first place `q` stands, on one line. Null when it isn't there. */
export function around(text: string, q: string, wide = 90): string | null {
  const flat = text.replace(/\s+/g, " ").trim();
  const i = low(flat).indexOf(low(q));
  if (i < 0) return null;
  // Kept near the start of the line, so a narrow one still shows it.
  let from = Math.max(0, i - 24);
  if (from > 0) from = flat.indexOf(" ", from) + 1 || from;
  if (from > i) from = i;
  const said = flat.slice(from, Math.max(i + q.length, from + wide));
  return `${from > 0 ? "…" : ""}${said.trimEnd()}${from + said.length < flat.length ? "…" : ""}`;
}
