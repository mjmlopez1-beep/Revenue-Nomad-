/**
 * Workflows, Simple mode (the new design, RN_UI3, on the v2 engine RN_WORKFLOWS_V2): a workflow said
 * as four stages, compiled to a real graph the engine runs (graph.ts, graphRun.ts). Pure, relative
 * imports only: the page and scripts/test-ui3-work.mts read it.
 *
 *   01 When this happens      one of today's company triggers, watching the member's Crystal Ball, a
 *                             saved list, or the companies they follow
 *   02 Merlin does this       research the company (opens it, at the app's price), find the decision
 *                             maker (opens who decides), find their email (off by default: CONTACT_PRICE
 *                             on every plan, the one step that spends on Pro and Close), find my
 *                             warmest way in, draft an introduction in my voice (always on: the
 *                             approval needs a note)
 *   03 I approve              Approve, then send: the note waits for the member's tap, asked in the
 *                             bell and, when they choose, by email; skipped when not answered in N
 *                             days. Nothing goes out without it (the engine refuses any other path).
 *   04 Merlin follows through after the tap: add it to the pipeline, watch for a reply (moves the deal
 *                             to Replied), and, with no reply, a follow-up drafted for another tap
 *
 * A Simple workflow always has a monthly credit limit (v2.ts refuses one without): at the limit its
 * runs stop spending and wait for the member's yes in the bell (graphRun.ts, the cap).
 *
 * Two more kinds say the same four stages with other steps (the templates' own, wf3):
 *   opened   01 a client opens my proposal and doesn't answer in N days (Proposal opened, a Wait, Check the
 *            proposal, and a Filter: only while it is still unanswered)   02 draft a follow-up in my voice
 *            03 I approve   04 remind me if there is still no answer. Close: proposals are Close.
 *   call     01 a call with a company in my pipeline ends (A call ends, RN_CALL_TRIGGERS, and a Filter on
 *            the pipeline)   02 draft the recap and next step from the call   03 I approve   04 remind me of
 *            the next step. Nothing in either costs credits.
 *
 * Node ids are fixed (s_*), so parseSimple reads a saved version back; a graph changed in Advanced
 * past what Simple can say reads as null and opens in Advanced.
 */
import type { WfScope, WfTrigger } from "./types";
import type { GEdge, GNode, GraphVersion, NodeType } from "./graph";

export type SimpleTrigger = Extract<WfTrigger, "seat" | "role" | "hire" | "funding" | "known" | "leader" | "fact" | "opened" | "call" | "actnow">;
export const SIMPLE_TRIGGERS: SimpleTrigger[] = ["seat", "role", "hire", "funding", "leader", "known", "fact", "opened", "call", "actnow"];
/** The company triggers (research, who decides, a way in, an introduction), and the two with steps of their own. */
export type SimpleKind = "company" | "opened" | "call";
export const kindOf = (t: SimpleTrigger): SimpleKind => (t === "opened" ? "opened" : t === "call" ? "call" : "company");

export interface SimpleCfg {
  trigger: SimpleTrigger;
  scope: WfScope;
  /** 02: research the company (open it), find the decision maker, find my warmest way in. The draft is always on. */
  research: boolean;
  dm: boolean;
  /** Find their email: who decides' email, DETAIL_PRICE on every plan. Off unless the member turns it on. */
  email: boolean;
  /** Where Find their email looks: Merlin credits (a member's added email, counted in the monthly limit) or My Clay (the member's own Clay, never counted). */
  emailFrom?: "merlin" | "clay";
  way: boolean;
  /** 03: how the member is asked (the bell always; email too when on), and the days before an unanswered draft is skipped. */
  ask: { email: boolean; days: number };
  /** 04: add to the pipeline after the tap, watch for a reply (and move the deal), prepare a follow-up for another tap. */
  follow: { pipe: boolean; reply: boolean; replyDays: number; followup: boolean };
  /** opened: the days a proposal stays unanswered after it is opened before Merlin drafts the follow-up. */
  quiet?: { days: number };
  /** opened and call, stage 04: remind me in N days (the next step), after my tap. */
  next?: { remind: boolean; days: number };
}

export const SIMPLE_DEFAULT: SimpleCfg = {
  trigger: "seat",
  scope: { kind: "radar" },
  research: true,
  dm: true,
  email: false,
  way: true,
  ask: { email: true, days: 7 },
  follow: { pipe: true, reply: true, replyDays: 4, followup: true },
};

const QUIET = { min: 1, max: 14, d: 3 } as const;
const NEXT = { min: 1, max: 30, d: 3 } as const;
const within = (v: unknown, r: { min: number; max: number; d: number }) => Math.max(r.min, Math.min(r.max, Math.round(Number(v)) || r.d));
const OFF = { research: false, dm: false, email: false, way: false, follow: { pipe: false, reply: false, replyDays: 4, followup: false } } as const;
/** "A proposal is viewed but not answered in 3 days: draft a follow-up." */
export const SIMPLE_OPENED: SimpleCfg = { trigger: "opened", scope: { kind: "proposals" }, ...OFF, follow: { ...OFF.follow }, ask: { email: true, days: 7 }, quiet: { days: QUIET.d }, next: { remind: true, days: NEXT.d } };
/** "A call with a pipeline contact ends: draft the recap and next step." */
export const SIMPLE_CALL: SimpleCfg = { trigger: "call", scope: { kind: "calls" }, ...OFF, follow: { ...OFF.follow }, ask: { email: true, days: 3 }, next: { remind: true, days: NEXT.d } };

/** The four stages' own words, as the page says them. */
export const TRIGGER_SAY: Record<SimpleTrigger, { head: string; line: string }> = {
  seat: { head: "An ideal client needs someone like me.", line: "A fractional seat ends at a company" },
  role: { head: "A client is hiring for my expertise.", line: "A company posts a fractional role in my function" },
  hire: { head: "A company just started using fractionals.", line: "A company hires a fractional" },
  funding: { head: "A client just raised money.", line: "A company files a funding round" },
  leader: { head: "A new leader is building a team.", line: "A new leader shows at a company" },
  known: { head: "Someone I know just moved.", line: "A person in my contacts starts at a new company" },
  fact: { head: "Something changed at a company I watch.", line: "A member adds or changes a fact at a company" },
  opened: { head: "A client read my proposal and went quiet.", line: "A client opens my proposal and doesn't answer" },
  call: { head: "A call with someone in my pipeline just ended.", line: "A call ends with a company in my pipeline" },
  // My signal engine (RN_SIGNALS): the member's own rules decide who is on the list.
  actnow: { head: "A company I should approach now.", line: "A company enters my Act now list" },
};
/** Stage 01 in one line, with what it watches or how long it waits. */
export function triggerLine(c: SimpleCfg): string {
  const say = TRIGGER_SAY[c.trigger].line;
  if (c.trigger === "opened") {
    const d = within(c.quiet?.days, QUIET);
    return `${say} in ${d === 1 ? "1 day" : `${d} days`}`;
  }
  if (c.trigger === "call" || c.trigger === "known" || c.trigger === "actnow") return say;
  return `${say} ${SCOPE_SAY[c.scope.kind] ?? ""}`.trim();
}
export const SCOPE_SAY: Record<string, string> = { radar: "in my Crystal Ball", list: "on my saved list", follows: "I follow", contacts: "where I know someone" };

const node = (id: string, type: NodeType, name: string, settings: Record<string, unknown>, x: number, y: number, on = true): GNode => ({ id, type, name, on, settings, pos: { x, y } });
const edge = (from: string, out: string, to: string): GEdge => ({ id: `e_${from}_${out}_${to}`.slice(0, 40), from, out, to });

/** The approval and, after the tap, the reminder: the last two stages of the opened and call kinds. */
function approveThenRemind(c: SimpleCfg, nodes: GNode[], edges: GEdge[], after: string, y: number) {
  const days = Math.max(1, Math.min(14, Math.round(c.ask.days) || 7));
  nodes.push(node("s_send", "act.send", "I approve", { days, email: c.ask.email }, 0, y));
  edges.push(edge(after, "main", "s_send"));
  if (c.next?.remind) {
    const rd = within(c.next.days, NEXT);
    nodes.push(node("s_remind", "act.remind", c.trigger === "call" ? "Remind me of the next step" : "Remind me if there is still no answer", { days: rd }, 0, y + 140));
    edges.push(edge("s_send", "sent", "s_remind"));
  }
}

/** The four stages as a graph version (v and savedAt are the server's). */
export function compileSimple(c: SimpleCfg): Pick<GraphVersion, "nodes" | "edges"> {
  const X = 340;
  if (c.trigger === "opened") {
    const d = within(c.quiet?.days, QUIET);
    const nodes: GNode[] = [
      node("s_trigger", "trig.opened", "A client opens my proposal", { scope: { kind: "proposals" } }, 0, 0),
      node("s_quiet", "logic.wait", `Wait ${d === 1 ? "1 day" : `${d} days`} for an answer`, { days: d, hours: 0 }, 0, 140),
      node("s_check", "find.proposal", "Check the proposal", {}, 0, 280),
      node("s_still", "logic.filter", "Only if it is still unanswered", { conditions: [{ field: "Proposal status", op: "is", value: "Unanswered" }], match: "all" }, 0, 420),
      node("s_nudge", "ai.nudge", "Draft a follow-up in my voice", {}, 0, 560),
    ];
    const edges: GEdge[] = [edge("s_trigger", "main", "s_quiet"), edge("s_quiet", "main", "s_check"), edge("s_check", "main", "s_still"), edge("s_still", "fits", "s_nudge")];
    approveThenRemind(c, nodes, edges, "s_nudge", 700);
    return { nodes, edges };
  }
  if (c.trigger === "call") {
    const nodes: GNode[] = [
      // Every call with a company in the pipeline, not only the ones that read as a sales call: a client's call needs its recap too.
      node("s_trigger", "trig.call", "A call ends", { scope: { kind: "calls" }, call: { sales: false, agreed: [], template: null, transcript: false } }, 0, 0),
      node("s_known", "logic.filter", "Only a company in my pipeline", { conditions: [{ field: "Pipeline stage", op: "has", value: "" }], match: "all" }, 0, 140),
      node("s_recap", "ai.followup", "Draft the recap and next step in my voice", {}, 0, 280),
    ];
    const edges: GEdge[] = [edge("s_trigger", "main", "s_known"), edge("s_known", "fits", "s_recap")];
    approveThenRemind(c, nodes, edges, "s_recap", 420);
    return { nodes, edges };
  }
  const trigType = `trig.${c.trigger}` as NodeType;
  const scope = c.trigger === "known" ? { kind: "contacts" } : c.scope.kind === "list" ? { kind: "list", list: c.scope.list ?? "" } : { kind: c.scope.kind };
  const days = Math.max(1, Math.min(14, Math.round(c.ask.days) || 7));
  // One step under the other, the same distance apart (Find their email takes its own row, so nothing overlaps on the canvas).
  const ROW = 140;
  const E = c.email ? ROW : 0;
  const nodes: GNode[] = [
    node("s_trigger", trigType, TRIGGER_SAY[c.trigger].line, { scope }, 0, 0),
    node("s_open", "find.open", "Research the company", {}, 0, ROW, c.research),
    node("s_dm", "find.dm", "Find the decision maker", {}, 0, 2 * ROW, c.dm),
    // Find their email is in the graph only when it is on, so a workflow saved before it reads back the same.
    ...(c.email ? [node("s_email", "find.email", "Find their email", c.emailFrom === "clay" ? { source: "clay" } : {}, 0, 3 * ROW)] : []),
    node("s_way", "find.way", "Find my best warm path", {}, 0, 3 * ROW + E, c.way),
    node("s_draft", "ai.draft", "Draft an introduction in my voice", {}, 0, 4 * ROW + E),
    node("s_send", "act.send", "I approve", { days, email: c.ask.email }, 0, 5 * ROW + E),
  ];
  const edges: GEdge[] = [edge("s_trigger", "main", "s_open"), edge("s_open", "main", "s_dm"), ...(c.email ? [edge("s_dm", "main", "s_email"), edge("s_email", "main", "s_way")] : [edge("s_dm", "main", "s_way")]), edge("s_way", "main", "s_draft"), edge("s_draft", "main", "s_send")];
  let after = "s_send";
  let out = "sent";
  if (c.follow.pipe) {
    nodes.push(node("s_pipe", "act.pipe", "Update my pipeline", {}, 0, 840 + E));
    edges.push(edge(after, out, "s_pipe"));
    after = "s_pipe";
    out = "main";
  }
  if (c.follow.reply) {
    const rd = Math.max(1, Math.min(30, Math.round(c.follow.replyDays) || 4));
    nodes.push(node("s_reply", "logic.waitreply", "Watch for a reply", { days: rd, loops: 0 }, 0, 980 + E));
    edges.push(edge(after, out, "s_reply"));
    nodes.push(node("s_move", "act.move", "Move the deal to Replied", { stage: "replied" }, -X / 2, 1120 + E));
    edges.push(edge("s_reply", "replied", "s_move"));
    if (c.follow.followup) {
      nodes.push(node("s_fdraft", "ai.draft", "Prepare a follow-up", {}, X / 2, 1120 + E));
      nodes.push(node("s_fsend", "act.send", "I approve the follow-up", { days, email: c.ask.email }, X / 2, 1260 + E));
      edges.push(edge("s_reply", "none", "s_fdraft"), edge("s_fdraft", "main", "s_fsend"));
    }
  }
  return { nodes, edges };
}

/** A saved version back as the four stages, or null when it holds more than Simple can say. */
export function parseSimple(v: Pick<GraphVersion, "nodes" | "edges"> | null | undefined): SimpleCfg | null {
  if (!v) return null;
  const by = new Map(v.nodes.map((n) => [n.id, n]));
  const t = by.get("s_trigger");
  const send = by.get("s_send");
  if (!t || !send || send.type !== "act.send") return null;
  const trigger = t.type.replace(/^trig\./, "") as SimpleTrigger;
  if (!SIMPLE_TRIGGERS.includes(trigger)) return null;
  const same = (a: Pick<GraphVersion, "nodes" | "edges">) => {
    const key = (x: Pick<GraphVersion, "edges">) => x.edges.map((e) => `${e.from}>${e.out}>${e.to}`).sort().join("|");
    const shape = (x: Pick<GraphVersion, "nodes">) => x.nodes.map((n) => `${n.id}:${n.type}:${n.on ? 1 : 0}`).sort().join("|");
    return key(a) === key(v) && shape(a) === shape(v);
  };
  if (trigger === "opened" || trigger === "call") {
    const remind = by.get("s_remind");
    const cfg: SimpleCfg = {
      ...(trigger === "opened" ? SIMPLE_OPENED : SIMPLE_CALL),
      follow: { ...OFF.follow },
      ask: { email: send.settings.email === true, days: Number(send.settings.days ?? 7) },
      ...(trigger === "opened" ? { quiet: { days: within(by.get("s_quiet")?.settings.days, QUIET) } } : {}),
      next: { remind: !!remind, days: within(remind?.settings.days, NEXT) },
    };
    return same(compileSimple(cfg)) ? cfg : null;
  }
  if (!by.get("s_draft")) return null;
  const known = new Set(["s_trigger", "s_open", "s_dm", "s_email", "s_way", "s_draft", "s_send", "s_pipe", "s_reply", "s_move", "s_fdraft", "s_fsend"]);
  if (v.nodes.some((n) => !known.has(n.id))) return null;
  const sc = (t.settings.scope ?? { kind: "radar" }) as WfScope;
  const reply = by.get("s_reply");
  const cfg: SimpleCfg = {
    trigger,
    scope: sc.kind === "list" ? { kind: "list", list: sc.list } : { kind: sc.kind },
    research: by.get("s_open")?.on ?? false,
    dm: by.get("s_dm")?.on ?? false,
    email: by.get("s_email")?.on === true,
    ...(by.get("s_email")?.settings?.source === "clay" ? { emailFrom: "clay" as const } : {}),
    way: by.get("s_way")?.on ?? false,
    ask: { email: send.settings.email === true, days: Number(send.settings.days ?? 7) },
    follow: { pipe: by.has("s_pipe"), reply: !!reply, replyDays: Number(reply?.settings.days ?? 4), followup: by.has("s_fsend") },
  };
  // The same graph again: anything else (a line moved, a step added) belongs to Advanced.
  const again = compileSimple(cfg);
  const key = (x: Pick<GraphVersion, "edges">) => x.edges.map((e) => `${e.from}>${e.out}>${e.to}`).sort().join("|");
  return key(again) === key(v) && again.nodes.length === v.nodes.length ? cfg : null;
}

/** Credits a run of these four stages can spend, in words for each paid step: what the app's prices say. */
/** Which of the four stages each Simple step belongs to (the test and a run's timeline group by it). */
export const STAGE_OF: Record<string, 1 | 2 | 3 | 4> = {
  s_trigger: 1, s_quiet: 1, s_check: 1, s_still: 1, s_known: 1,
  s_open: 2, s_dm: 2, s_email: 2, s_way: 2, s_draft: 2, s_nudge: 2, s_recap: 2,
  s_send: 3,
  s_pipe: 4, s_reply: 4, s_move: 4, s_fdraft: 4, s_fsend: 4, s_remind: 4,
};

export const SIMPLE_PAID: { id: string; what: "company" | "person" | "detail" }[] = [
  { id: "s_open", what: "company" },
  { id: "s_dm", what: "person" },
  { id: "s_email", what: "detail" },
];
