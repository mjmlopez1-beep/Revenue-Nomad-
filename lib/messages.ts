/**
 * Messages between members. After a member unlocks who held a seat (or it was free to see),
 * they can write to that seat holder inside Merlin, as long as the seat holder is a
 * member who has signed in. The conversation is about that seat. Replies are open inside it.
 *
 * Two more ways a conversation starts (StoredConversation.kind): Connect on Referral partners
 * (message.connect, about no seat), and by itself when a seat holder claims their seat through a
 * member's invite link (lib/table.ts connectInvite, Invite to connect). That one opens with the
 * inviter's note, and the inviter hears about it as they would about a message (afterConnect).
 *
 * Limits: 5 new conversations per member in any 24 hours, 30 open at once, 2,000 characters a
 * message, 60 messages sent in any 24 hours. A member can close a conversation ("Not now"),
 * block the other member (they can no longer start one with them), and report a message (it
 * goes to the admins' review list, alone: admins never read the rest).
 *
 * Neither side's email or phone ever leaves the server here. With email on, the other side
 * gets one email per conversation per hour at most, unless they turned message emails off.
 */
import { FORMER_NAME, keptWithoutName } from "./formerName";
import { publicBase } from "./links";
import { createHash, randomBytes } from "crypto";
import { onceId, onceReplay } from "./once";
import { ActionError, AdminOnlyError, isAdmin, loadSeed, loadState, memberByToken, msg2For, tableInternals as T, type Member, type Seed, type State } from "./table";
import { SHARED_SAY, shareable, sharedCo, sharedSay } from "./shareCo";
import { ownTitle } from "./memberName";
import { photoShows, picFor } from "./pictureCore";
import { HIDDEN_COMPANY, functionOf } from "./tableFields";
import { MAIL, emailEnabled, escHtml, footerNote, mailAsk, mailFace, mailShell, oneLine, sendEmail } from "./email";
import { sideOf, unreadCount, unreadIn, type StoredConversation } from "./messageState";
import { addSignIn } from "./signin";
import { NOTIFICATIONS_PATH, emailLinker } from "./emailIn";
import type { Action, ActionResult, ConversationRec, FoundMessage, MessageRec } from "./tableTypes";
import { FIND_FROM, around, isReaction, moreFor, reactTo, repliesIn, rootOf, type TalkMore } from "./talk2";
import { emptyPipeline, openEntry } from "./pipeline";
import { askedShows } from "./pods/asked";
import { podAskTitle, podsOn } from "./pods/core";
import { namesOut, stillShares } from "./policy/agree";
import { dropAsks } from "./growCore";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
export const MESSAGE_LIMITS = { newPerDay: 5, open: 30, chars: 2000, sentPerDay: 60, emailEvery: HOUR } as const;

const SIGNED_OUT = "You're signed out. Sign in again to send a message.";
const GONE = "That conversation isn't there anymore. Open Messages again.";
export const NOT_TAKING = "They're not taking intros right now.";

type MessageAction = Action;

const newId = (p: string) => `${p}${randomBytes(8).toString("hex")}`;

/**
 * Your pipeline (lib/pipeline.ts): a message the member started about a seat went out on Merlin,
 * so the seat's company is in their pipeline at Sent (a later one is a follow-up there). The other
 * side's reply in this conversation moves it to Replied when Merlin next reads the pipeline.
 */
function pipelineSent(seed: Seed, s: State, meId: string, c: StoredConversation, holder: Member, role: string | null, nowMs: number) {
  if (!c.about.companyId || c.a !== meId) return;
  openEntry(((s.pipeline ??= {})[meId] ??= emptyPipeline()), {
    id: newId("pl"),
    companyId: c.about.companyId,
    channel: "merlin",
    to: { memberId: holder.id, name: T.memberNameFor(seed, s, holder, null), ...(role ? { role } : {}), ...(c.about.engagementId ? { seatId: c.about.engagementId } : {}) },
    source: "message",
    via: "message",
    nowMs,
    conversationId: c.id,
  });
}

/** The text of a message, checked: something to say, and at most 2,000 characters. */
function cleanText(raw: unknown): string {
  const text = String(raw ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
  if (!text) throw new ActionError("Write a message first.");
  if ([...text].length > MESSAGE_LIMITS.chars) throw new ActionError(`Keep it to 2,000 characters. This one is ${[...text].length.toLocaleString("en-US")}.`);
  return text;
}

/** A note's own id, from the page it was written on: letters, digits, - and _, 8 to 40 of them. Anything else counts as none. */
export const noteId = (raw: unknown): string | undefined => (typeof raw === "string" && /^[A-Za-z0-9_-]{8,40}$/.test(raw) ? raw : undefined);

const lastAt = (c: StoredConversation) => c.messages[c.messages.length - 1]?.at ?? c.createdAt;
const year = (v: string | null | undefined) => (v && /^\d{4}/.test(v) ? v.slice(0, 4) : null);

/** The conversation as `me` sees it. Public ids only, no email addresses, no member ids. */
export function conversationRec(seed: Seed, s: State, me: Member, c: StoredConversation): ConversationRec {
  return recFor(seed, s, me, c);
}
function recFor(seed: Seed, s: State, me: Member, c: StoredConversation): ConversationRec {
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const tracks = T.tracksOf(seed, s);
  const otherId = c.a === me.id ? c.b : c.a;
  const other = idx.byId.get(otherId);
  // In full when they chose it or the two are connected, else first name and last initial (lib/memberName.ts).
  const name = other ? T.memberNameFor(seed, s, other, me.id) : FORMER_NAME;
  const e = g.engagements.get(c.about.engagementId);
  // Connect on Referral partners is about no seat: no company, no seat.
  const hidden = !!c.about.companyId && T.identityHidden(g, s, idx, tracks, me, c.about.companyId);
  // The seat holder sees their own seat free. The member who started it sees what they unlocked.
  const free = me.id === c.b;
  const seen = (key: string) => {
    if (!e) return null;
    const cell = T.cellOf(s, me, e, "engagement", key, idx, free);
    return cell.s === "value" ? cell.v : null;
  };
  const seat = e ? seen("role") ?? T.live(e, s, "function") ?? functionOf(T.live(e, s, "role")) ?? null : null;
  const from = year(seen("start"));
  const to = year(seen("end")) ?? (seen("status") === "Active" ? "now" : null);
  const reportedByMe = new Set((s.messageReports ?? []).filter((r) => r.by === me.id && r.conversationId === c.id).map((r) => r.messageId));
  const iBlocked = (s.blocks?.[me.id] ?? []).includes(otherId);
  const msg2 = msg2For(me);
  const shared = (co: string) => sharedCo(seed, s, me, co);
  const replies = msg2 ? repliesIn(c.messages) : null;
  const messages: MessageRec[] = c.messages.map((m) => ({
    id: m.id,
    mine: m.by === me.id,
    at: m.at,
    // A company shared: named only for a reader who may name it (lib/shareCo.ts).
    ...(m.co && !m.removed && msg2 ? { co: shared(m.co) ?? undefined } : {}),
    // The first message of an invite is Merlin's own line about who sent it: once they left, it names nobody.
    text: m.removed ? "" : m.co ? sharedSay(shared(m.co)) : !other && c.kind === "invite" && m.by === otherId ? keptWithoutName(m.text) : m.text,
    ...(m.cid && m.by === me.id ? { cid: m.cid } : {}),
    ...(reportedByMe.has(m.id) ? { reported: true } : {}),
    ...(m.removed ? { removed: true } : {}),
    ...(replies ? moreFor(m.removed ? { ...m, rx: undefined, men: undefined } : m, replies, { me: me.id, pub: T.pubId, first: () => T.firstName(name) }) : {}),
  }));
  const canSend = !!other && !c.blockedBy && !iBlocked && (c.status === "open" || c.closedBy === me.id);
  return {
    id: c.id,
    started: c.a === me.id,
    ...(c.kind ? { kind: c.kind } : {}),
    ...(c.teamId ? { teamId: c.teamId } : {}),
    // An intro ask from a pod-mate (lib/pods): the person's title and the company as the viewer sees it, never a name.
    ...(c.podAsk ? { podAsk: { line: `Intro ask from your pod: ${hidden && c.a === me.id ? "Someone" : podAskTitle(s.pods, c, me.id, namesOut(s), stillShares(s), askedShows(seed, s, g))} at ${hidden ? "This company" : g.companies.get(c.about.companyId)?.name ?? "This company"}`, status: c.podAsk.status, mine: c.a === me.id } } : {}),
    // Their picture: a headshot or logo only where their name shows to `me` (lib/pictureCore.ts photoShows).
    with: { ...(other ? { id: T.pubId(otherId), pic: picFor(s.profiles[otherId]?.picture, otherId, photoShows(s, otherId, me.id), T.pubId) } : {}), name, first: T.firstName(name), title: other ? ownTitle(s.profiles[otherId]) : "" },
    about: {
      companyId: c.about.companyId ? T.pubId(c.about.companyId) : "",
      engagementId: c.about.engagementId ? T.pubId(c.about.engagementId) : "",
      company: hidden ? HIDDEN_COMPANY : g.companies.get(c.about.companyId)?.name ?? "",
      seat,
      years: from ? (to && to !== from ? `${from} to ${to}` : from) : null,
    },
    messages,
    unread: unreadIn(c, me.id),
    status: c.status,
    ...(c.closedBy ? { closedBy: c.closedBy === me.id ? ("you" as const) : ("them" as const) } : {}),
    ...(iBlocked ? { blocked: true } : {}),
    canSend,
    updatedAt: lastAt(c),
  };
}

/** Messages in one part of a conversation, and the most a page can ask for. */
export const THREAD_PAGE = 40;
export const THREAD_PAGE_MAX = 200;
/** A conversation with only its last `n` messages, or the `n` before one of them. */
export function partOf(c: ConversationRec, n: number, before?: string | null): ConversationRec {
  const size = Math.min(THREAD_PAGE_MAX, Math.max(1, Math.floor(n) || THREAD_PAGE));
  const to = before ? c.messages.findIndex((m) => m.id === before) : c.messages.length;
  if (to < 0) return { ...c, messages: [], earlier: 0 };
  const from = Math.max(0, to - size);
  // One already cut (a pod's thread is) says how many were left out before it.
  const earlier = from + (c.earlier ?? 0);
  return from || to < c.messages.length ? { ...c, messages: c.messages.slice(from, to), ...(earlier ? { earlier } : {}) } : c;
}

/**
 * GET /api/table?messages=1: the viewer's conversations, newest first, whole. The Messages page asks for less (`part`):
 * the last `tail` messages of each, the last THREAD_PAGE of the newest `warm` and of any with something unread; and
 * with the last answer's `tag`, only { same } when nothing changed.
 */
export async function listConversations(token: string | null, part?: { tail: number; warm: number; tag?: string | null }): Promise<{ conversations: ConversationRec[]; unread: number; tag?: string } | { same: true; unread: number } | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  // A real member never sees a conversation a test made (lib/testRecords.ts).
  const shown = T.conversationShown(seed, s, me.id);
  const mine = (s.conversations ?? []).filter((c) => (c.a === me.id || c.b === me.id) && shown(c)).sort((x, y) => lastAt(y).localeCompare(lastAt(x)));
  const convs = mine.map((c) => recFor(seed, s, me, c));
  // Pods (lib/pods, RN_PODS): each pod's group thread, under Teams.
  if (podsOn()) {
    const { podThreads } = await import("./pods");
    convs.push(...podThreads(seed, s, me, part ? { n: Math.max(THREAD_PAGE, part.tail) } : undefined));
    convs.sort((x, y) => y.updatedAt.localeCompare(x.updatedAt));
  }
  const unread = unreadCount(s, me.id, shown);
  if (!part) return { conversations: convs, unread };
  const few = convs.map((c, i) => partOf(c, i < part.warm || c.unread ? THREAD_PAGE : part.tail));
  const tag = createHash("sha1").update(JSON.stringify([few, unread])).digest("base64url").slice(0, 16);
  return tag === part.tag ? { same: true, unread } : { conversations: few, unread, tag };
}

/** GET /api/table?thread=ID: one of the viewer's conversations, its last messages or the ones before `before`. Null signed out, "gone" when it isn't theirs. */
export async function readThread(token: string | null, id: string, n: number, before?: string | null): Promise<{ conversation: ConversationRec; unread: number } | "gone" | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const shown = T.conversationShown(seed, s, me.id);
  const unread = unreadCount(s, me.id, shown);
  if (id.startsWith("pod_")) {
    const p = podsOn() ? (await import("./pods")).podThreads(seed, s, me, { pod: id.slice(4), n: Math.min(THREAD_PAGE_MAX, Math.max(1, Math.floor(n) || THREAD_PAGE)), before })[0] : undefined;
    return p ? { conversation: p, unread } : "gone";
  }
  const c = (s.conversations ?? []).find((x) => x.id === id && (x.a === me.id || x.b === me.id) && shown(x));
  return c ? { conversation: partOf(recFor(seed, s, me, c), n, before), unread } : "gone";
}

/** GET /api/table?thread=ID&re=MESSAGE: one message and everything that answers it (RN_MSG2). */
export async function readReplies(token: string | null, id: string, re: string): Promise<{ messages: MessageRec[] } | "gone" | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  if (!msg2For(me)) return "gone";
  const mine = (m: { id: string; re?: string }) => m.id === re || m.re === re;
  const shown = T.conversationShown(seed, s, me.id);
  const c = id.startsWith("pod_") ? undefined : (s.conversations ?? []).find((x) => x.id === id && (x.a === me.id || x.b === me.id) && shown(x));
  const messages = c ? recFor(seed, s, me, c).messages.filter(mine) : id.startsWith("pod_") && podsOn() ? (await import("./pods")).podThreads(seed, s, me, { pod: id.slice(4), n: 1, pick: mine })[0]?.messages ?? [] : [];
  return messages.some((m) => m.id === re) ? { messages } : "gone";
}

/** Messages Find shows at most. */
const FOUND = 20;
/** What was said with these words in it, newest first: only conversations and pods the member is in, as they read them, and never kept or told to anyone. */
async function findSaid(token: string | null, raw: unknown): Promise<FoundMessage[]> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) throw new ActionError(SIGNED_OUT);
  const q = String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, 100);
  if (!msg2For(me) || [...q].length < FIND_FROM) return [];
  const out: FoundMessage[] = [];
  const shown = T.conversationShown(seed, s, me.id);
  for (const c of s.conversations ?? []) {
    if ((c.a !== me.id && c.b !== me.id) || !shown(c)) continue;
    const rec = recFor(seed, s, me, c);
    let n = 0;
    for (let i = rec.messages.length - 1; i >= 0 && n < FOUND; i--) {
      const m = rec.messages[i]!;
      const text = m.removed ? null : around(m.text, q);
      if (!text) continue;
      n++;
      out.push({ conv: c.id, id: m.id, ...(m.re ? { re: m.re } : {}), who: m.mine ? "You" : rec.with.name, ...(m.mine ? {} : { mate: rec.with.id, pic: rec.with.pic }), at: m.at, text });
    }
  }
  if (podsOn()) {
    const P = await import("./pods");
    const n = new Map<string, number>();
    for (const x of P.podSaid(seed, s, me)) {
      if ((n.get(x.pod) ?? 0) >= FOUND) continue;
      const text = around(x.text, q);
      if (!text) continue;
      n.set(x.pod, (n.get(x.pod) ?? 0) + 1);
      const mine = x.m.by === me.id;
      out.push({ conv: `pod_${x.pod}`, id: x.m.id, ...(x.m.re ? { re: x.m.re } : {}), who: mine ? "You" : T.memberNameById(seed, s, x.m.by, me.id), ...(mine ? {} : { mate: T.pubId(x.m.by), pic: picFor(s.profiles[x.m.by]?.picture, x.m.by, true, T.pubId) }), pod: x.name, at: x.m.at, text });
    }
  }
  const top = out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, FOUND);
  // An answer to a message that is gone stands on its own.
  for (const f of top) {
    if (!f.re) continue;
    const all: { id: string }[] = f.conv.startsWith("pod_") ? (await import("./pods")).podTalkOf(s, me.id, f.conv.slice(4)) ?? [] : [];
    if (f.conv.startsWith("pod_") && !all.some((m) => m.id === f.re)) delete f.re;
  }
  return top;
}

/** A reaction on or off (message.react). It is no message: nothing is unread for it, and nobody is told. */
async function react(token: string | null, a: { conversationId?: unknown; messageId?: unknown; e?: unknown; on?: unknown }): Promise<ActionResult> {
  const { podTalkOf } = await import("./pods");
  const id = String(a.conversationId ?? "");
  const NOT_THERE = "That message isn't there anymore.";
  await T.mutate((s, seed) => {
    const me = memberByToken(seed, token, s);
    if (!me) throw new ActionError(SIGNED_OUT);
    if (!msg2For(me) || !isReaction(a.e)) throw new ActionError("That didn't go through. Refresh the page and try again.");
    let m: (TalkMore & { id: string }) | undefined;
    if (id.startsWith("pod_")) {
      const all = podsOn() ? podTalkOf(s, me.id, id.slice(4)) : null;
      if (!all) throw new ActionError(GONE);
      const x = all.find((y) => y.id === String(a.messageId ?? ""));
      if (x && !x.pitch) m = x;
    } else {
      const c = (s.conversations ?? []).find((x) => x.id === id);
      if (!c || !sideOf(c, me.id)) throw new ActionError(GONE);
      const other = c.a === me.id ? c.b : c.a;
      // As writing is: not in one that is over, nor to somebody blocked.
      if (c.status !== "open" || c.blockedBy || (s.blocks?.[other] ?? []).includes(me.id) || (s.blocks?.[me.id] ?? []).includes(other) || !T.memberIndex(seed, s).byId.has(other)) throw new ActionError(NOT_TAKING);
      const x = c.messages.find((y) => y.id === String(a.messageId ?? ""));
      if (x && !x.removed) m = x;
    }
    if (!m) throw new ActionError(NOT_THERE);
    reactTo(m, me.id, a.e, a.on === true);
  });
  const r = await readMessage(token, id, String(a.messageId ?? ""));
  return { message: "", id, rx: r?.rx ?? [] };
}
async function readMessage(token: string | null, conv: string, id: string): Promise<MessageRec | undefined> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return undefined;
  if (conv.startsWith("pod_")) return (await import("./pods")).podThreads(seed, s, me, { pod: conv.slice(4), n: 1, pick: (m) => m.id === id })[0]?.messages[0];
  const c = (s.conversations ?? []).find((x) => x.id === conv);
  return c && recFor(seed, s, me, c).messages.find((m) => m.id === id);
}

/** GET /api/table?unread=1: just the count, for the badge. */
export async function unreadFor(token: string | null): Promise<number | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const { ask } = await import("./data/ask");
  return unreadCount({ conversations: await ask("conversations", { memberId: me.id }, s) }, me.id, T.conversationShown(seed, s, me.id));
}

/* ---------- the email ---------- */

/**
 * "Ana wrote to you on Merlin about your seat at Acme": the first 200 characters
 * and a link. Never either member's email address. `holder`: the reader held the seat.
 */
export function messageEmail(o: { from: string; company: string; holder: boolean; text: string; link: string; about?: string; settingsUrl?: string }) {
  const first = oneLine(o.from).slice(0, 40) || "A member";
  const company = oneLine(o.company).slice(0, 80) || "a company";
  // A conversation from Referral partners is about no seat: `about` says what it is about instead.
  const about = o.about ?? (o.holder ? `your seat at ${company}` : `the seat at ${company}`);
  const flat = oneLine(o.text);
  const snippet = [...flat].length > 200 ? `${[...flat].slice(0, 200).join("").trimEnd()}…` : flat;
  const link = oneLine(o.link);
  const subject = about ? `${first} wrote to you on Merlin about ${about}` : `${first} wrote to you on Merlin`;
  const why = "You get at most one of these an hour for each conversation. Turn them off in Notifications on Merlin.";
  const settings = oneLine(o.settingsUrl);
  const noReply = "Replies to this email don't reach them. Reply on Merlin.";
  const from = "Merlin, from Revenue Nomad.";
  const note = footerNote();
  const text = [
    about ? `${first} wrote to you about ${about}.` : `${first} wrote to you on Merlin.`,
    "",
    snippet,
    "",
    `Read it and reply on Merlin with this link. It signs you in once and works for 7 days.`,
    link,
    "",
    noReply,
    "",
    "--",
    why,
    ...(settings ? ["Notifications", settings] : []),
    from,
    ...(note ? [note] : []),
  ].join("\n");
  const body = mailAsk({ top: mailFace({ name: first, line: about ? `About ${about}` : null }), head: `${first} wrote to you`, quote: snippet, href: link, button: "Read and reply", under: noReply });
  const html = mailShell({ title: subject, preheader: snippet.slice(0, 120), body, link, art: "letter", footer: [escHtml(why), settingsLink(settings), escHtml(from), note ? escHtml(note) : ""] });
  return { subject, text, html };
}

/**
 * To the inviter, when a fractional they invited to connect claimed their seat through the link:
 * "Ana claimed her seat on Merlin through your invite". Their note is the conversation's first
 * message, so the email says that and links to it. Never an email address. With no company, the seat
 * isn't proven to be theirs yet: "Ana joined Merlin through your invite".
 */
export function connectEmail(o: { partner: string; company: string; link: string; settingsUrl?: string }) {
  const first = oneLine(o.partner).slice(0, 40) || "A fractional";
  const company = oneLine(o.company).slice(0, 80);
  // No company: they came through the invite, and the seat isn't proven to be theirs yet.
  const did = company ? `${first} claimed their seat at ${company}` : `${first} joined Merlin`;
  const subject = `${did} through your invite`;
  const lead = "You're connected now.";
  const why = "You get at most one of these an hour for each conversation. Turn them off in Notifications on Merlin.";
  const from = "Merlin, from Revenue Nomad.";
  const note = footerNote();
  const link = oneLine(o.link);
  const settings = oneLine(o.settingsUrl);
  const text = [
    `${subject}.`,
    "",
    lead,
    "",
    "Open the conversation with this link. It signs you in once and works for 7 days.",
    link,
    "",
    "--",
    why,
    ...(settings ? ["Notifications", settings] : []),
    from,
    ...(note ? [note] : []),
  ].join("\n");
  const body = mailAsk({ top: mailFace({ name: first }), head: did, line: lead, href: link, button: "Open the conversation" });
  const html = mailShell({ title: subject, preheader: lead.slice(0, 120), body, link, art: "letter", footer: [escHtml(why), settingsLink(settings), escHtml(from), note ? escHtml(note) : ""] });
  return { subject, text, html };
}

/** The footer's Notifications link (signed in, lib/emailIn.ts), or nothing. */
export const settingsLink = (url: string) => (/^https?:\/\//i.test(url) ? `<a href="${escHtml(url)}" style="color:${MAIL.muted};text-decoration:underline">Notifications</a>` : "");

/**
 * After an invite's conversation opened (lib/table.ts connectInvite): the inviter hears that the
 * partner is in, the way they hear about a message. An email (email on, message emails on, at most
 * one an hour for the conversation) and an alert in Slack or a webhook (lib/notify).
 */
export async function afterConnect(conversationId: string, origin?: string): Promise<void> {
  const s0 = await loadState();
  const c0 = (s0.conversations ?? []).find((x) => x.id === conversationId);
  if (!c0 || c0.kind !== "invite") return;
  // Slack or a webhook, if the inviter connected one (lib/notify).
  void import("./notify/events").then((n) => n.afterConnectAlert(conversationId)).catch((e) => console.error("connect alert failed", e));
  if (!emailEnabled()) return;
  const base = (publicBase() || origin || "").replace(/\/$/, "");
  const mail = await T.mutate((s, seed) => {
    const c = (s.conversations ?? []).find((x) => x.id === conversationId);
    if (!c) return null;
    const idx = T.memberIndex(seed, s);
    const inviter = idx.byId.get(c.a);
    const partner = idx.byId.get(c.b);
    const nowMs = Date.now();
    const last = Date.parse(c.notifiedAt?.a ?? "");
    if (!inviter?.email || !partner || s.profiles[inviter.id]?.messageEmailOff || (Number.isFinite(last) && nowMs - last < MESSAGE_LIMITS.emailEvery)) return null;
    const g = T.graph(seed, s);
    const hidden = !!c.about.companyId && T.identityHidden(g, s, idx, T.tracksOf(seed, s), inviter, c.about.companyId);
    const company = !c.about.companyId ? "" : hidden ? "a company that is hiring" : g.companies.get(c.about.companyId)?.name || "their company";
    c.notifiedAt = { ...(c.notifiedAt ?? {}), a: new Date(nowMs).toISOString() };
    // The button signs them in once (7 days) and opens this conversation, as a message email's does.
    const { token: once } = addSignIn(s, inviter.id, "message", nowMs);
    const settingsUrl = emailLinker(seed, s, inviter.id, base, nowMs)(NOTIFICATIONS_PATH);
    return { to: inviter.email, ...connectEmail({ partner: T.firstName(partner.name), company, link: `${base}/?k=${encodeURIComponent(once)}&p=messages&m=${encodeURIComponent(c.id)}`, settingsUrl }) };
  });
  if (mail) void sendEmail(mail.to, mail.subject, mail.text, mail.html).catch((e) => console.error("connect email failed", e));
}

/* ---------- the actions ---------- */

type Outcome = { message: string; convId?: string; /** The same note again (a retry): it landed before, so nothing is written, emailed or announced. */ again?: true; notify?: { to: string; subject: string; text: string; html: string } };

export async function performMessage(token: string | null, a: MessageAction, origin?: string): Promise<ActionResult> {
  if (a.type === "message.find") return { message: "", said: await findSaid(token, a.q) };
  if (a.type === "message.react") return react(token, a);
  // A note from a screen that gives it no id of its own takes its tap's (lib/once.ts): sent again, it is the same note.
  onceReplay();
  const tapId = noteId((a as { cid?: unknown }).cid) ? null : onceId();
  if (tapId && (a.type === "message.start" || a.type === "message.send" || a.type === "message.connect")) a = { ...a, cid: tapId } as MessageAction;
  // A pod's group thread (lib/pods): written and read there.
  const podConv = "conversationId" in a && typeof a.conversationId === "string" && a.conversationId.startsWith("pod_") ? a.conversationId.slice(4) : null;
  if (podConv && podsOn() && (a.type === "message.send" || a.type === "message.read")) {
    const P = await import("./pods");
    await P.podAct(token, a.type === "message.send" ? { op: "talk", pod: podConv, text: (a as { text?: unknown }).text, cid: noteId((a as { cid?: unknown }).cid), share: (a as { share?: unknown }).share, re: (a as { re?: unknown }).re } : { op: "read", pod: podConv });
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    const me = memberByToken(seed, token, s);
    const rec = me ? P.podThreads(seed, s, me, { pod: podConv, n: THREAD_PAGE_MAX })[0] : undefined;
    return { message: "", id: a.conversationId, ...(rec ? { conversation: rec } : {}), unread: me ? unreadCount(s, me.id, T.conversationShown(seed, s, me.id)) : 0 };
  }
  const base = (publicBase() || origin || "").replace(/\/$/, "");
  const out = await T.mutate((s, seed): Outcome & { rec?: ConversationRec; unread: number } => {
    const me = memberByToken(seed, token, s);
    if (!me) throw new ActionError(SIGNED_OUT);
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    s.conversations ??= [];
    const convs = s.conversations;
    const idx = T.memberIndex(seed, s);
    const g = T.graph(seed, s);
    const first = (id: string) => T.firstName(idx.byId.get(id)?.name ?? "They");
    const mineConv = (id: unknown) => {
      const c = convs.find((x) => x.id === String(id ?? ""));
      if (!c || !sideOf(c, me.id)) throw new ActionError(GONE);
      return c;
    };
    const sentToday = () => {
      let n = 0;
      for (const c of convs) for (const m of c.messages) if (m.by === me.id && nowMs - Date.parse(m.at) < DAY) n++;
      return n;
    };
    /**
     * Room for one more new conversation: 5 started in any 24 hours, 30 open at once. An invite's
     * conversation opened when the partner claimed their seat, so it isn't one the inviter started today.
     */
    const roomForOne = () => {
      const started = convs.filter((c) => c.a === me.id && c.kind !== "invite" && nowMs - Date.parse(c.createdAt) < DAY).length;
      if (started >= MESSAGE_LIMITS.newPerDay) throw new ActionError("You can start 5 conversations a day. Reply in the ones you have, or start this one tomorrow.");
      const open = convs.filter((c) => c.status === "open" && (c.a === me.id || c.b === me.id)).length;
      if (open >= MESSAGE_LIMITS.open) throw new ActionError("You have 30 open conversations, which is the limit. Close one with Not now first.");
    };
    /** Write one message from me into `c`, with the limits and the email to the other side. */
    const cid = "cid" in a ? noteId(a.cid) : undefined;
    const write = (c: StoredConversation, raw: unknown): Outcome => {
      const share = "share" in a && a.share && msg2For(me) ? shareable(seed, s, me, a.share) : undefined;
      const text = share ? SHARED_SAY : cleanText(raw);
      const re = "re" in a && a.re && msg2For(me) ? rootOf(c.messages, a.re) : undefined;
      if ("re" in a && a.re && msg2For(me) && (!re || re.removed)) throw new ActionError("That message isn't there anymore.");
      if (sentToday() >= MESSAGE_LIMITS.sentPerDay) throw new ActionError("That's 60 messages today, which is the limit. Send more tomorrow.");
      const side = sideOf(c, me.id)!;
      const otherId = side === "a" ? c.b : c.a;
      if (!idx.byId.has(otherId)) throw new ActionError("This member isn't on Merlin anymore.");
      // A test member (lib/testMembers.ts) never writes to a real member, nor a real member to one.
      if (idx.test.has(me.id) !== idx.test.has(otherId)) throw new ActionError("A test member can't write to real members.");
      if ((s.blocks?.[me.id] ?? []).includes(otherId)) throw new ActionError(`You blocked ${first(otherId)}. Unblock them to write again.`);
      // The block itself, not only its mark on the conversation (both may have blocked, and one lifted theirs since).
      if ((c.blockedBy && c.blockedBy !== me.id) || (s.blocks?.[otherId] ?? []).includes(me.id)) throw new ActionError(NOT_TAKING);
      if (c.status === "closed") {
        // The side that said "Not now" can change their mind by writing. The other side can't.
        if (c.closedBy !== me.id) throw new ActionError(NOT_TAKING);
        c.status = "open";
        delete c.closedBy;
      }
      c.messages.push({ id: newId("m"), by: me.id, at: now, text, ...(cid ? { cid } : {}), ...(share ? { co: share } : {}), ...(re ? { re: re.id } : {}) });
      c.readAt[side] = now;
      // The email to the other side: one per conversation per hour, never with an address in it.
      let notify: Outcome["notify"];
      const otherSide = side === "a" ? "b" : "a";
      const other = idx.byId.get(otherId)!;
      const last = Date.parse(c.notifiedAt?.[otherSide] ?? "");
      if (emailEnabled() && other.email && !s.profiles[otherId]?.messageEmailOff && !(Number.isFinite(last) && nowMs - last < MESSAGE_LIMITS.emailEvery)) {
        c.notifiedAt = { ...(c.notifiedAt ?? {}), [otherSide]: now };
        const tracks = T.tracksOf(seed, s);
        const hidden = T.identityHidden(g, s, idx, tracks, other, c.about.companyId);
        const company = hidden ? "a company that is hiring" : g.companies.get(c.about.companyId)?.name ?? "";
        // The button signs them in once (7 days) and opens this conversation, as a sign-in email's link does.
        const { token: once } = addSignIn(s, otherId, "message", nowMs);
        const mail = messageEmail({
          from: T.firstName(me.name),
          company,
          holder: otherId === c.b,
          text,
          link: `${base}/?k=${encodeURIComponent(once)}&p=messages&m=${encodeURIComponent(c.id)}`,
          settingsUrl: emailLinker(seed, s, otherId, base, nowMs)(NOTIFICATIONS_PATH),
          ...(!c.about.companyId ? { about: "" } : c.kind === "team" ? { about: `teaming up on ${company}` } : {}),
        });
        notify = { to: other.email, ...mail };
      }
      return { message: "Sent.", convId: c.id, notify };
    };

    const run = (): Outcome => {
      // A retry of a note that landed (the answer was lost on the way back): the same answer, and nothing twice.
      if (cid) {
        const had = convs.find((c) => sideOf(c, me.id) && c.messages.some((m) => m.cid === cid && m.by === me.id));
        if (had) return { message: "Sent.", convId: had.id, again: true };
      }
      switch (a.type) {
        case "message.start": {
          const engId = [...g.engagements.keys()].find((id) => T.pubId(id) === String(a.engagementId ?? ""));
          const e = engId ? g.engagements.get(engId) : undefined;
          if (!e) throw new ActionError("That seat isn't on Merlin anymore.");
          const holder = T.seatHolder(s, idx, e.id, T.valueOf(e, s, "operator"));
          if (!holder) throw new ActionError("Nobody on Merlin is linked to this seat, so there's no one to write to here.");
          if (holder.id === me.id) throw new ActionError("That's your own seat.");
          if (T.holderNameHidden(s, e, me.id, idx)) throw new ActionError("This fractional keeps their name private, so there's no one to write to here.");
          if (T.cellOf(s, me, e, "engagement", "operator", idx).s !== "value") throw new ActionError("Unlock who held this seat first. Then you can write to them.");
          const name = T.firstName(holder.name);
          if (!T.signedIn(s, idx, holder.id)) throw new ActionError(`${name} hasn't signed in to Merlin yet, so a message here wouldn't reach them. Try LinkedIn instead.`);
          if ((s.blocks?.[holder.id] ?? []).includes(me.id)) throw new ActionError(NOT_TAKING);
          if ((s.blocks?.[me.id] ?? []).includes(holder.id)) throw new ActionError(`You blocked ${name}. Unblock them in Messages to write again.`);
          // One conversation per pair and seat: writing again goes into the one there is.
          const existing = convs.find((c) => c.about.engagementId === e.id && ((c.a === me.id && c.b === holder.id) || (c.a === holder.id && c.b === me.id)));
          const seatRole = T.live(e, s, "role");
          if (existing) {
            const r0 = write(existing, a.text);
            pipelineSent(seed, s, me.id, existing, holder, seatRole ? String(seatRole) : null, nowMs);
            return r0;
          }
          roomForOne();
          const c: StoredConversation = { id: newId("cv"), a: me.id, b: holder.id, about: { companyId: e.companyId, engagementId: e.id }, messages: [], readAt: {}, status: "open", createdAt: now };
          convs.push(c);
          const r = write(c, a.text);
          pipelineSent(seed, s, me.id, c, holder, seatRole ? String(seatRole) : null, nowMs);
          // A conversation opened: in a Close trial's last days it runs a week longer, once (lib/billing).
          T.valueMoment(s, me.id, nowMs);
          return { ...r, message: `Sent to ${name} in Messages.` };
        }
        case "message.connect": {
          // Message from Fractionals (Connect on Referral partners before it): a member in the directory, in a conversation about no seat. One per pair.
          const them = idx.all.find((m) => T.pubId(m.id) === String(a.memberId ?? ""));
          if (!them) throw new ActionError("That member isn't on Merlin anymore.");
          if (them.id === me.id) throw new ActionError("That's you.");
          const name = T.firstName(them.name);
          if (!T.signedIn(s, idx, them.id)) throw new ActionError(`${name} hasn't signed in to Merlin yet, so a message here wouldn't reach them.`);
          if ((s.blocks?.[them.id] ?? []).includes(me.id)) throw new ActionError(NOT_TAKING);
          if ((s.blocks?.[me.id] ?? []).includes(them.id)) throw new ActionError(`You blocked ${name}. Unblock them in Messages to write again.`);
          const pair = (c: StoredConversation) => (c.a === me.id && c.b === them.id) || (c.a === them.id && c.b === me.id);
          const existing = convs.find((c) => c.kind === "partners" && pair(c));
          if (existing) return write(existing, a.text);
          if (s.profiles[them.id]?.partnersOff || s.profiles[them.id]?.fractionals === false) throw new ActionError(`${name} isn't in the Fractionals directory right now.`);
          roomForOne();
          const c: StoredConversation = { id: newId("cv"), a: me.id, b: them.id, about: { companyId: "", engagementId: "" }, kind: "partners", messages: [], readAt: {}, status: "open", createdAt: now };
          convs.push(c);
          const r = write(c, a.text);
          // A conversation opened: in a Close trial's last days it runs a week longer, once (lib/billing).
          T.valueMoment(s, me.id, nowMs);
          return { ...r, message: `Sent to ${name} in Messages.` };
        }
        case "message.send":
          return write(mineConv(a.conversationId), a.text);
        case "message.close": {
          const c = mineConv(a.conversationId);
          if (c.status === "closed") return { message: "This conversation is already closed.", convId: c.id };
          c.status = "closed";
          c.closedBy = me.id;
          c.readAt[sideOf(c, me.id)!] = now;
          return { message: `Closed. ${first(c.a === me.id ? c.b : c.a)} will see you're not taking intros right now.`, convId: c.id };
        }
        case "message.block": {
          const c = mineConv(a.conversationId);
          const otherId = c.a === me.id ? c.b : c.a;
          s.blocks ??= {};
          const list = new Set(s.blocks[me.id] ?? []);
          const name = first(otherId);
          if (a.on === false) {
            list.delete(otherId);
            s.blocks[me.id] = [...list];
            // Theirs still stands when they blocked the member too. Else what the block closed opens again; what someone closed with Not now stays closed.
            const theirs = (s.blocks[otherId] ?? []).includes(me.id);
            for (const x of convs) {
              if (!((x.a === me.id && x.b === otherId) || (x.b === me.id && x.a === otherId))) continue;
              if (theirs) {
                x.blockedBy = otherId;
                continue;
              }
              delete x.blockedBy;
              if (!x.shutByBlock) continue;
              delete x.shutByBlock;
              x.status = "open";
              delete x.closedBy;
            }
            return { message: `Unblocked ${name}.`, convId: c.id };
          }
          list.add(otherId);
          s.blocks[me.id] = [...list];
          dropAsks(s, me.id, T.pubId, otherId);
          // Every open conversation with them closes. They see that you're not taking intros.
          for (const x of convs) {
            if (!((x.a === me.id && x.b === otherId) || (x.b === me.id && x.a === otherId))) continue;
            x.blockedBy = me.id;
            x.everBlocked = true;
            if (x.status === "open") {
              x.status = "closed";
              x.closedBy = me.id;
              x.shutByBlock = true;
            }
          }
          return { message: `Blocked ${name}. They can't start a conversation with you anymore.`, convId: c.id };
        }
        case "message.report": {
          const c = mineConv(a.conversationId);
          const m = c.messages.find((x) => x.id === String(a.messageId ?? ""));
          if (!m) throw new ActionError("That message isn't there anymore.");
          if (m.by === me.id) throw new ActionError("You can report a message someone else sent, not your own.");
          s.messageReports ??= [];
          if (s.messageReports.some((r) => r.messageId === m.id && r.by === me.id)) return { message: "You already reported this message.", convId: c.id };
          s.messageReports.push({ id: newId("mr"), conversationId: c.id, messageId: m.id, by: me.id, at: now, status: "open" });
          return { message: "An admin will read this message and nothing else in the conversation.", convId: c.id };
        }
        case "message.read": {
          const c = mineConv(a.conversationId);
          c.readAt[sideOf(c, me.id)!] = now;
          return { message: "", convId: c.id };
        }
        case "message.review": {
          if (!isAdmin(me)) throw new AdminOnlyError("Only admins can review reported messages.");
          const r = (s.messageReports ?? []).find((x) => x.id === String(a.reportId ?? ""));
          if (!r || r.status !== "open") throw new ActionError("That report was already handled.");
          const m = convs.find((c) => c.id === r.conversationId)?.messages.find((x) => x.id === r.messageId);
          const decision = a.decision === "remove" ? "removed" : "kept";
          for (const x of s.messageReports ?? []) if (x.messageId === r.messageId && x.status === "open") x.status = decision;
          if (decision === "removed" && m) {
            m.removed = true;
            m.text = "";
            delete m.co;
            delete m.rx;
            delete m.men;
            return { message: "Both members can see that an admin removed this message." };
          }
          return { message: "The message stays up." };
        }
        default:
          throw new ActionError("That didn't go through. Refresh the page and try again.");
      }
    };
    const res = run();
    const c = res.convId ? convs.find((x) => x.id === res.convId) : undefined;
    return { ...res, rec: c && sideOf(c, me.id) ? recFor(seed, s, me, c) : undefined, unread: unreadCount(s, me.id, T.conversationShown(seed, s, me.id)) };
  });
  if (out.notify) {
    const n = out.notify;
    void sendEmail(n.to, n.subject, n.text, n.html).catch((e) => console.error("message email failed", e));
  }
  // Alerts in Slack for the other side (lib/notify), when a message was written.
  if (out.convId && !out.again && (a.type === "message.start" || a.type === "message.send" || a.type === "message.connect")) {
    const id = out.convId;
    void import("./notify/events").then((n) => n.afterMessage(id)).catch((e) => console.error("message alert failed", e));
  }
  // A reply in a conversation the other member started: their pipeline moves to Replied (lib/pipelineActions.ts).
  if (out.convId && !out.again && a.type === "message.send") {
    const id = out.convId;
    void (async () => {
      const c = (await loadState()).conversations?.find((x) => x.id === id);
      if (c) await (await import("./pipelineActions")).detectNow(c.a);
    })().catch((e) => console.error("pipeline detect failed", e));
  }
  return { message: out.message, ...(out.convId ? { id: out.convId } : {}), ...(out.rec ? { conversation: out.rec } : {}), unread: out.unread };
}
