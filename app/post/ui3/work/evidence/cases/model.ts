/** What the case study screens share: the words for a row's state, the request their Claude or ChatGPT gets, months. Pure. */
import type { CaseRow, CasesView } from "@/lib/cases/store";
import { paperOf, possess, type PaperDoc, type PaperIn } from "@/lib/cases/paper";
import type { CaseSource, CaseStudy, Gap } from "@/lib/cases/types";
import { SOURCE_PICKS } from "@/lib/cases/types";
import type { CaseChart } from "@/lib/cases/types";
import { CHATGPT_ASK, CLAUDE_ASK } from "@/lib/agentAsk";
import type { App } from "../../../../../onboard/connectApps";

export type Me = CasesView["me"];
/** The request, filled in for the member to send in their own app. */
export const REQUEST = "Using Merlin, build my case studies from my past client work. Get the steps from Merlin first, and save each case study there as a draft.";
export const openWith = (a: App) => `${a === "claude" ? CLAUDE_ASK : CHATGPT_ASK}${encodeURIComponent(REQUEST)}`;

export const EMPTY: PaperIn & { fn: string; page: CaseStudy } = { clientNamed: false, clientName: "", clientSite: "", clientLabel: "A client company", title: "", role: "", fn: "", start: "", end: "", industry: "", revenue: "", size: "", answers: { problem: "", did: "", numbers: "" } as PaperIn["answers"], outcomes: [], took: "", page: {} };

/** The client as its own member reads it. */
export const nameOf = (c: PaperIn) => c.clientName || c.clientLabel;
export const docOf = (c: PaperIn, me: Me, named?: boolean): PaperDoc => paperOf(c, { me, ...(named === undefined ? {} : { named }) });
export const theirs = possess;

const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
export const questionsLeft = (r: CaseRow) => n(r.gaps.length, "question");
/** Under a client's name while the page itself does not say it. */
export const HID = "Name hidden on the page";
export const hidden = (c: PaperIn) => !c.clientNamed && !!c.clientName;
/** The one line under a case in the bank: what happened with it last. */
export function lineOf(r: CaseRow): string {
  const u = r.used;
  if (u.opened) return u.opened.asked ? `${u.opened.name} asked to talk` : `${u.opened.name} opened the link${u.opened.opens > 1 ? (u.opened.opens === 2 ? " twice" : ` ${u.opened.opens} times`) : ""}`;
  if (u.proposals) return `In ${n(u.proposals, "proposal")}`;
  if (u.drafts) return `In ${n(u.drafts, "draft")} this week`;
  if (u.links) return `${n(u.links, "link")} made, not opened yet`;
  return "Not sent yet";
}

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthName = (m: string) => (/^\d{4}-\d{2}$/.test(m) ? `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}` : m);
export function monthsAgo(m: string, k: number): string {
  const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + k, 1));
  return d.toISOString().slice(0, 7);
}
export const pickWords = (s: CaseSource | undefined) => SOURCE_PICKS.find((x) => x.k === s?.kind)?.t;

/** A chart to start from: the years or months around the work, nothing filled in. */
export function chartStart(kind: CaseChart["kind"], c: PaperIn, now: string): { l: string; t: string }[] {
  if (kind === "share") return [{ l: "Before", t: "" }, { l: "After", t: "" }];
  const end = /^\d{4}/.test(c.end) ? c.end : now;
  if (kind === "year") {
    const y = Number(end.slice(0, 4));
    return [y - 2, y - 1, y].map((x) => ({ l: String(x), t: "" }));
  }
  const m = end.length >= 7 ? end.slice(0, 7) : `${end.slice(0, 4)}-12`;
  return [-5, -4, -3, -2, -1, 0].map((k) => ({ l: monthsAgo(m, k), t: "" }));
}
/** The dated list Merlin starts: the member's own start and end, nothing between. */
export function stepsStart(c: PaperIn, first: string): { date: string; what: string }[] {
  const role = `${first} starts${c.role ? ` as ${c.role}` : ""}`;
  return [...(c.start ? [{ date: c.start, what: role }] : []), ...(c.end && c.end !== "Ongoing" ? [{ date: c.end, what: "The engagement ends" }] : [])];
}

export type StepKey = "client" | "when" | "wrong" | "did" | "nums" | "quote" | "name" | "chart" | "owned" | "steps" | "quote2" | "still" | "quoteBy" | "result" | `before:${number}` | `source:${number}`;
export const ASK: StepKey[] = ["client", "when", "wrong", "did", "nums", "quote", "name"];
export const DETAIL: StepKey[] = ["chart", "owned", "steps", "quote2", "still"];
export const gapSteps = (gs: Gap[]): StepKey[] => gs.map((g) => (g.k === "before" || g.k === "source" ? (`${g.k}:${g.i}` as StepKey) : g.k === "result" ? "result" : g.k));
