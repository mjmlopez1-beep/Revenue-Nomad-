/** The lines over Messages and a pod's tabs in the look of Dec 28, 2026 (RN_COMM3). Pure, so the checks read them (scripts/test-comm3.mts). */
import type { ConversationRec } from "@/lib/tableTypes";
import { formerLine } from "@/lib/formerName";
import type { PodPageView } from "../../../../pods/api";
import { wroteLine } from "../../../../messages/lines";
import { daysAgo } from "../heads";

const dayNo = (d: Date) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60_000) / 86_400_000);
/** "this morning", "yesterday", "on Monday", "on Dec 9". */
export function wroteWhen(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const ago = dayNo(now) - dayNo(d);
  if (ago <= 0) return d.getHours() < 12 ? "this morning" : d.getHours() < 17 ? "this afternoon" : "this evening";
  if (ago === 1) return "yesterday";
  return `on ${ago < 7 ? d.toLocaleDateString("en-US", { weekday: "long" }) : d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
}

/** Messages: who is waiting for an answer. One person is named, with when. */
export function messagesLine(all: readonly Pick<ConversationRec, "unread" | "messages" | "with" | "pod">[], now = new Date()): string {
  const waiting = all.filter((c) => c.unread > 0);
  if (waiting.length !== 1) return wroteLine(waiting.length);
  const c = waiting[0];
  const m = [...c.messages].reverse().find((x) => !x.mine);
  if (!m) return wroteLine(1);
  return formerLine(c.pod ? `${m.who || "Someone"} wrote to your pod ${wroteWhen(m.at, now)}.` : `${c.with.first || c.with.name} wrote to you ${wroteWhen(m.at, now)}.`);
}

const co = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "company" : "companies"}`;
type PodLineView = Pick<PodPageView, "size" | "map" | "withPath" | "changed" | "talk" | "invited" | "isLeader" | "members"> & { board: Pick<PodPageView["board"], "live"> };
/** The one sentence under a pod's name, for the tab that is open. */
export function podLine(pod: PodLineView, tab: string, now = new Date()): string {
  if (tab === "settings") {
    const l = pod.members.find((m) => m.leader);
    return pod.isLeader ? "You lead this pod." : `${l?.first ?? "A pod-mate"} leads this pod.`;
  }
  if (pod.size < 2) return "You are the only person in this pod.";
  if (tab === "companies") return pod.withPath ? `Your pod's connections lead to ${co(pod.withPath)}.` : "Your pod doesn't know anyone at a company yet.";
  if (tab === "board") {
    const x = pod.changed.find((c) => c.kind === "move") ?? null;
    return x ? `${x.text}.` : pod.board.live ? `${co(pod.board.live)} ${pod.board.live === 1 ? "is" : "are"} on the board.` : "The board is empty so far.";
  }
  if (tab === "talk") {
    const m = [...pod.talk].reverse().find((x) => !x.mine);
    return m ? formerLine(`${m.who} wrote to your pod ${wroteWhen(m.at, now)}.`) : "Nobody else has written to your pod yet.";
  }
  if (tab === "members") return pod.invited.length ? `${pod.size} people are in this pod, and ${pod.invited.length} ${pod.invited.length === 1 ? "has" : "have"} an invite.` : `${pod.size} people are in this pod.`;
  return pod.map.adds > 0 ? `Your pod opened ${co(pod.map.adds)} you couldn't reach alone.` : "Your pod hasn't opened a new company for you yet.";
}

/** The line on a card of the board: who suggested it, else how long ago it last moved, else how long ago it was added. Only days that are stored. */
export function cardLine(c: { column: string; by: string; at?: string; movedAt?: string }, now = Date.now()): { text: string; said: string } | null {
  if (c.column === "suggested") return { text: `From ${c.by === "You" ? "you" : c.by}`, said: "" };
  const at = c.movedAt ?? c.at;
  if (!at) return null;
  const d = daysAgo(at, now);
  return { text: d[0].toUpperCase() + d.slice(1), said: c.movedAt ? "Moved" : "Added" };
}

/** What setting up a pod still asks for. Say hello waits until somebody has joined (owner, Dec 28, 2026). */
export function setupSteps(pod: { size: number; talk: readonly unknown[]; board: { live: number } }): { invite: boolean; company: boolean; hello: "later" | "now" | "done"; show: boolean } {
  const hello = pod.talk.length ? "done" : pod.size > 1 ? "now" : "later";
  return { invite: pod.size > 1, company: pod.board.live > 0, hello, show: pod.size < 2 || hello === "now" };
}
