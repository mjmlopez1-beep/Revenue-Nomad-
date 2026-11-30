/**
 * Deal desk (owner go-ahead 2026-11-30): what a client does on a shared proposal of the new
 * Proposals (RN_PROPOSALS3) as workflow triggers, and the five Deal desk templates. Pure, relative
 * imports only (types only): lib/workflows/types.ts and graph.ts name the triggers, lib/close/desk.ts
 * says when each one happens, and the Workflows page offers the templates.
 *
 *   unopened    N days after Share and never opened (default 3)
 *   reopened    opened N times (default 3) and not accepted
 *   pricing     back on the pricing block N times (default 2) and not accepted
 *   newreader   opened by someone new: a browser that isn't the first one on the link (a forward)
 *   addonoff    an add-on ticked, then unticked
 *   stalled     the accept form opened, not finished within N hours (default 24)
 *
 * Each runs a workflow once per proposal (the event's key is "<trigger>:<proposal id>"). Nothing here
 * ever writes to a client: a workflow drafts, tells and reminds the member, and a note waits for their tap.
 */
import type { GEdge, GNode, NodeType } from "./graph";

export const DESK_TRIGGERS = ["unopened", "reopened", "pricing", "newreader", "addonoff", "stalled"] as const;
export type DeskTrigger = (typeof DESK_TRIGGERS)[number];
export const isDesk = (t: unknown): t is DeskTrigger => (DESK_TRIGGERS as readonly unknown[]).includes(t);

/** The threshold each takes: its unit, its bounds and its default. Null: none (it happens once). */
export const DESK_N: Record<DeskTrigger, { unit: "days" | "times" | "hours"; min: number; max: number; d: number } | null> = {
  unopened: { unit: "days", min: 1, max: 30, d: 3 },
  reopened: { unit: "times", min: 2, max: 20, d: 3 },
  pricing: { unit: "times", min: 1, max: 20, d: 2 },
  newreader: null,
  addonoff: null,
  stalled: { unit: "hours", min: 1, max: 168, d: 24 },
};
/** A threshold as the builder sent it, inside its bounds. */
export function deskN(t: DeskTrigger, v: unknown): number {
  const r = DESK_N[t];
  if (!r) return 1;
  const n = Math.round(Number(v));
  return Number.isFinite(n) && v !== null && v !== "" && v !== undefined ? Math.max(r.min, Math.min(r.max, n)) : r.d;
}
const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
const unitWords = (n: number, u: "days" | "hours") => (n === 1 ? `1 ${u.slice(0, -1)}` : `${n} ${u}`);

/** The trigger after "When", with its threshold. */
export function deskWords(t: DeskTrigger, nRaw?: unknown): string {
  const n = deskN(t, nRaw);
  switch (t) {
    case "unopened":
      return `a proposal I shared isn't opened in ${unitWords(n, "days")}`;
    case "reopened":
      return `a client opens my proposal ${times(n)} and hasn't accepted`;
    case "pricing":
      return `a client is back on the pricing ${times(n)} and hasn't accepted`;
    case "newreader":
      return "someone new opens my proposal";
    case "addonoff":
      return "a client ticks an add-on, then unticks it";
    case "stalled":
      return `a client opens the accept form and doesn't finish in ${unitWords(n, "hours")}`;
  }
}

/** The builder's tile: a name and one line. */
export const DESK_INFO: Record<DeskTrigger, { name: string; detail: string }> = {
  unopened: { name: "Proposal not opened", detail: "Some days after you share it, and it has never been opened." },
  reopened: { name: "Proposal opened again", detail: "Opened a number of times, and not accepted yet." },
  pricing: { name: "Back on pricing", detail: "They went back to the pricing a number of times, and haven't accepted." },
  newreader: { name: "Opened by someone new", detail: "A new person opened the link, say a forward. Merlin never says or guesses who." },
  addonoff: { name: "Add-on unticked", detail: "They ticked an add-on, then unticked it." },
  stalled: { name: "Accept form not finished", detail: "They opened the accept form and didn't finish within some hours." },
};

/* ---------- the five Deal desk templates (Workflows v2) ---------- */

export interface DeskPreset {
  k: string;
  t: string;
  say: string;
  /** One of Merlin's own switches it needs: the call triggers (RN_CALL_TRIGGERS). */
  needs: "calls" | null;
  /** The graph, as the builder saves it (Advanced). */
  version: () => { nodes: GNode[]; edges: GEdge[] };
}
const node = (id: string, type: NodeType, name: string, settings: Record<string, unknown>, y: number): GNode => ({ id, type, name, on: true, settings, pos: { x: 0, y } });
const line = (ns: GNode[]): GEdge[] => ns.slice(1).map((n, i) => ({ id: `e_${ns[i].id}_${n.id}`.slice(0, 40), from: ns[i].id, out: "main", to: n.id }));
const chain = (...ns: GNode[]) => ({ nodes: ns, edges: line(ns) });
const ROW = 140;
const PROPOSALS = { kind: "proposals" };

export const DESK_PRESETS: DeskPreset[] = [
  {
    k: "desk-unopened",
    t: "Not opened in 3 days",
    say: "When a proposal I shared isn't opened in 3 days, draft a short re-send in my voice and ask me before anything goes.",
    needs: null,
    version: () => chain(node("d_trigger", "trig.unopened", "Not opened in 3 days", { scope: PROPOSALS, n: 3 }, 0), node("d_nudge", "ai.nudge", "Draft a short re-send", {}, ROW), node("d_ask", "logic.ask", "Ask me", { question: "The re-send is a draft in Messages. Send it?", days: 7 }, 2 * ROW)),
  },
  {
    k: "desk-pricing",
    t: "Back on pricing twice",
    say: "When a client goes back to the pricing twice and hasn't accepted, tell me and draft a note offering a call about price, then ask me.",
    needs: null,
    version: () => chain(node("d_trigger", "trig.pricing", "Back on pricing twice", { scope: PROPOSALS, n: 2 }, 0), node("d_tell", "notify.tell", "Tell me", {}, ROW), node("d_nudge", "ai.nudge", "Draft a note offering a call about price", {}, 2 * ROW), node("d_ask", "logic.ask", "Ask me", { question: "The note is a draft in Messages. Send it?", days: 7 }, 3 * ROW)),
  },
  {
    k: "desk-newreader",
    t: "Opened by someone new",
    say: "When someone new opens my proposal, tell me. Merlin never writes to someone it doesn't know.",
    needs: null,
    version: () => chain(node("d_trigger", "trig.newreader", "Opened by someone new", { scope: PROPOSALS }, 0), node("d_tell", "notify.tell", "Tell me", {}, ROW)),
  },
  {
    k: "desk-stalled",
    t: "Accept form not finished",
    say: "When a client opens the accept form and doesn't finish it, remind me tomorrow.",
    needs: null,
    version: () => chain(node("d_trigger", "trig.stalled", "Accept form not finished", { scope: PROPOSALS, n: 24 }, 0), node("d_remind", "act.remind", "Remind me tomorrow", { days: 1 }, ROW)),
  },
  {
    k: "desk-stories",
    t: "Success stories after a sales call",
    say: "2 days after a sales call, draft a short email with my closest success stories for the people on the call, and ask me. It stops if they already accepted a proposal.",
    needs: "calls",
    version: () =>
      chain(
        node("d_trigger", "trig.call", "A sales call ends", { scope: { kind: "calls" }, call: { sales: true, agreed: [], template: null, transcript: false } }, 0),
        node("d_wait", "logic.wait", "Wait 2 days", { days: 2, hours: 0 }, ROW),
        node("d_stories", "ai.stories", "Draft the success stories email", {}, 2 * ROW),
        node("d_ask", "logic.ask", "Ask me", { question: "The success stories email is a draft in Messages. Send it?", days: 7 }, 3 * ROW),
      ),
  },
];
