/**
 * What a Simple workflow (or a template) will do, step by step, and what each step can cost: the
 * words of a template's preview before Use template (owner review M4), and the prices the card and
 * the editor quote. Pure: no React, no I/O, so scripts/test-ui3-work.mts can check it.
 *
 * Prices come from the engine (StepPrices, filled from lib/table.ts): a step is never quoted above
 * what it would spend now on the member's plan, and "No credits" only where the step spends nothing.
 */
import { STAGE_OF, TRIGGER_SAY, kindOf, triggerLine, type SimpleCfg } from "@/lib/workflows/simple";
import { DETAIL_PRICE, type StepPrices } from "@/lib/workflows/types";
import { gmailLink } from "@/lib/moveNote";

export const creditWords = (n: number) => (n === 1 ? "1 credit" : `${n} credits`);
/** What is left of the month's limit. A limit of 0 has nothing left to count: every credit waits for the member's yes. */
export const capLeft = (spent: number, cap: number) => (cap ? `${creditWords(Math.max(0, cap - spent))} remaining this month` : "Merlin asks before spending any credit.");
/** The monthly credit limit a template starts with (an enforced cap: the run pauses and asks at it). */
export const DEFAULT_CAP = 60;

/** What each paid Simple step costs this member now, from the engine's prices. */
export function stepPrice(p: StepPrices | undefined, cfg: SimpleCfg, step: "research" | "dm" | "email"): number {
  // Find their email with My Clay spends the member's Clay credits, never Merlin's.
  if (step === "email" && cfg.emailFrom === "clay") return 0;
  if (!p) return step === "email" ? DETAIL_PRICE : 0;
  const company = cfg.scope.kind === "radar" && p.ballFree ? 0 : p.companyFull;
  if (step === "research") return company;
  if (step === "dm") return p.person + (cfg.research ? 0 : company);
  return (p.detail ?? DETAIL_PRICE) + (cfg.dm ? 0 : p.person + (cfg.research ? 0 : company));
}
/** The most a run of these stages can spend now: 0 means nothing in it costs credits on the plan. */
export const simpleCeiling = (p: StepPrices | undefined, cfg: SimpleCfg, paid: boolean) =>
  !paid || kindOf(cfg.trigger) !== "company" ? 0 : (cfg.research ? stepPrice(p, cfg, "research") : 0) + (cfg.dm ? stepPrice(p, cfg, "dm") : 0) + (cfg.email ? stepPrice(p, cfg, "email") : 0);
/** The spending line of a template, said only when one of its steps can spend. */
export const capWords = (n: number) => (n ? `Up to ${creditWords(n)} a run, and it stops at ${DEFAULT_CAP} a month unless you change it` : "Nothing in it costs credits on your plan");

/** One step of a stage, with what it costs: credits, "No credits", or "On Pro" where the plan doesn't have it. */
export interface PlanStep {
  say: string;
  cost: string | null;
}
export interface PlanStage {
  n: "01" | "02" | "03" | "04";
  cls: "g1" | "g2" | "g3" | "g4";
  kicker: string;
  head?: string;
  steps: PlanStep[];
}

const approveSteps = (cfg: SimpleCfg): PlanStep[] => [
  { say: cfg.ask.email ? "Merlin asks me in in-app notifications and email" : "Merlin asks me in in-app notifications", cost: null },
  { say: "I review, edit or skip the draft before anything is sent", cost: null },
  { say: `Skipped if I don't answer in ${cfg.ask.days} days`, cost: null },
];

/**
 * Every stage of a template in full, for its preview: when it starts, each research and drafting
 * step with its price, where the member approves (and how they are asked), and each follow-up step.
 */
export function planStages(cfg: SimpleCfg, prices: StepPrices | undefined, paid: boolean): PlanStage[] {
  const say = TRIGGER_SAY[cfg.trigger];
  const kind = kindOf(cfg.trigger);
  const price = (step: "research" | "dm" | "email") => (!paid ? "On Pro" : stepPrice(prices, cfg, step) ? creditWords(stepPrice(prices, cfg, step)) : "No credits");
  const free = "No credits";
  const does: PlanStep[] = [];
  const dayWords = (n: number) => (n === 1 ? "1 day" : `${n} days`);
  if (kind === "opened") does.push({ say: "Check the proposal is still unanswered: not signed, not declined", cost: free }, { say: "Draft a follow-up in my voice, to who signs", cost: free });
  if (kind === "call") does.push({ say: "Read what was agreed on the call (the transcript is never kept)", cost: free }, { say: "Draft the recap and next step in my voice", cost: free });
  if (kind !== "company") {
    const after: PlanStep[] = cfg.next?.remind ? [{ say: kind === "call" ? `Remind me of the next step in ${dayWords(cfg.next.days)}` : `Remind me in ${dayWords(cfg.next.days)} if there is still no answer`, cost: free }] : [{ say: "Nothing more after I approve", cost: null }];
    return [
      { n: "01", cls: "g1", kicker: "When this happens", head: say.head, steps: [{ say: triggerLine(cfg), cost: null }] },
      { n: "02", cls: "g2", kicker: "Merlin does this", steps: does },
      { n: "03", cls: "g3", kicker: "I approve", head: "Nothing goes out without me.", steps: approveSteps(cfg) },
      { n: "04", cls: "g4", kicker: "Merlin follows through", steps: after },
    ];
  }
  if (cfg.research) does.push({ say: "Research the company", cost: price("research") });
  if (cfg.dm) does.push({ say: "Find the decision maker", cost: price("dm") });
  if (cfg.email) does.push({ say: "Find their email", cost: cfg.emailFrom === "clay" ? "Your Clay credits" : price("email") });
  if (cfg.way) does.push({ say: "Find my best warm path", cost: free });
  does.push({ say: "Draft an introduction in my voice", cost: paid ? free : "On Pro" });
  const follows: PlanStep[] = [];
  if (cfg.follow.pipe) follows.push({ say: "Update my pipeline", cost: free });
  if (cfg.follow.reply) follows.push({ say: `Watch for a reply for ${cfg.follow.replyDays} days`, cost: free });
  if (cfg.follow.followup) follows.push({ say: "Prepare a follow-up, which waits for my approval too", cost: free });
  if (!follows.length) follows.push({ say: "Nothing more after I approve", cost: null });
  return [
    { n: "01", cls: "g1", kicker: "When this happens", head: say.head, steps: [{ say: triggerLine(cfg), cost: null }] },
    { n: "02", cls: "g2", kicker: "Merlin does this", steps: does },
    { n: "03", cls: "g3", kicker: "I approve", head: "Nothing goes out without me.", steps: approveSteps(cfg) },
    { n: "04", cls: "g4", kicker: "Merlin follows through", steps: follows },
  ];
}

/** The preview's spending line: the most a run can cost and the monthly limit that stops it. */
export function planSpendLine(cfg: SimpleCfg, prices: StepPrices | undefined, paid: boolean): string {
  if (kindOf(cfg.trigger) !== "company" && paid) return "Expected cost: no credits.";
  if (!paid) return "Research and drafting are on Pro. Your approval stays yours on every plan.";
  const n = simpleCeiling(prices, cfg, paid);
  if (!n) return "Nothing in it costs credits on your plan.";
  return `Expected cost: up to ${creditWords(n)} a run. Monthly credit limit ${DEFAULT_CAP}: Merlin pauses spending at the limit and asks before continuing. You can change it before it goes live.`;
}

/* ---------- run counts (owner review L2) ---------- */

/** "0 live · 1 test": the live runs the list counts, and the tests beside them, never in them. */
export const runsCell = (live: number, tests: number) => (tests ? `${live} live · ${tests} ${tests === 1 ? "test" : "tests"}` : String(live));
/** The counting rule, said under Your workflows. */
export const RUNS_RULE = "Live runs counts what ran for real in the last 30 days. Tests show beside it and are never counted: a test spends and sends nothing. Every run, tests included, is under Runs.";
/** Said above a workflow's Runs: this list has every run, tests too. */
export const RUNS_LIST_LINE = "Every run of this workflow, tests included (marked Test). Your workflows counts live runs only.";

/* ---------- a template's gate (wf3) ---------- */

export interface TemplateGate {
  /** ok: Use template. pro, close: the plan it needs. off: one of Merlin's own switches isn't on yet. soon: Coming soon, said plainly. */
  kind: "ok" | "pro" | "close" | "off" | "soon";
  /** The button's words when it can't be used, and the line that says why. */
  label: string;
  why: string;
}
/**
 * Whether a template can be used now, said before the member taps Use template: the plan it needs
 * (research and drafting are Pro; a proposal's follow-up is Close) and Merlin's own switches (funding
 * filings, call triggers). A template never offers a button that would only answer with an error.
 */
export function templateGate(cfg: SimpleCfg, plan: { paid: boolean; proposals: boolean }, sw: { funding: boolean; calls: boolean; signals?: boolean } | undefined, launch?: Launch): TemplateGate {
  if (cfg.trigger === "opened" && launch && !ultraReady(launch)) return COMING_SOON;
  if (cfg.trigger === "actnow" && sw && !sw.signals) return { kind: "off", label: "Not available yet", why: "My signals isn't switched on for you yet, so nothing would set this off." };
  if (cfg.trigger === "funding" && sw && !sw.funding) return { kind: "off", label: "Not available yet", why: "Funding filings aren't switched on for Merlin yet, so nothing would set this off." };
  if (cfg.trigger === "call" && sw && !sw.calls) return { kind: "off", label: "Not available yet", why: "Call triggers aren't switched on for Merlin yet, so nothing would set this off." };
  if (cfg.trigger === "opened" && !plan.proposals) return { kind: "close", label: "On Ultra", why: "Proposals, and what a client does with one, are part of Ultra." };
  if (!plan.paid) return { kind: "pro", label: "On Pro", why: "Research and drafting are on Pro" };
  return { kind: "ok", label: "Use template", why: "" };
}

/** What isn't on sale yet: proposals still coming (RN_PROPOSALS) or Ultra not offered (RN_ULTRA). */
export interface Launch {
  proposalsSoon: boolean;
  ultra: boolean;
}
export const ultraReady = (l: Launch) => !l.proposalsSoon && l.ultra;
/** A template that needs what isn't out yet: shown, said plainly, never a locked or broken button. */
export const COMING_SOON: TemplateGate = { kind: "soon", label: "Coming soon", why: "Proposals and the deal desk are coming soon. This one opens when they do." };
/** The call templates stay out of the list while call triggers are off: nothing would ever set them off. */
export const hiddenWhileCallsOff = (trigger: string, needs: string | null | undefined, calls: boolean) => !calls && (trigger === "call" || needs === "calls");

/* ---------- a run, said plainly (wf3: the run timeline) ---------- */

export interface RunLike {
  status: "running" | "waiting" | "done" | "failed" | "stopped";
  test: boolean;
  at: string;
  quote: number;
  spent: number;
  endedAt?: string;
  failedAt?: string;
  wait?: { kind: string; node: string; due?: string; expires: string; credits?: number };
  nodes: { node: string; type: string; status: string; out?: string; note: string; credits: number; at: string }[];
}
const whenWords = (iso: string | undefined | null) => (iso && iso < "9999" ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
const OUT_SAY: Record<string, string> = { fits: "It fits", no: "No", yes: "Yes", replied: "They replied", none: "No reply", sent: "Approved", skipped: "Skipped", expired: "Expired", unsure: "Unsure", other: "Other" };
/** A step's status in the member's words. */
export const stepStatusWords = (status: string, waitKind?: string | null) =>
  status === "done" ? "Done" : status === "waiting" ? (waitKind === "wait" || waitKind === "reply" ? "Waiting" : "Waiting on you") : status === "failed" ? "Failed" : status === "stopped" ? "Stopped" : "Skipped";

export interface RunSummary {
  /** One state, in a few words: Waiting on you, Waiting, Done, Failed, Stopped, Running. */
  state: string;
  tone: "hot" | "forest" | "gold" | "";
  /** What happened, or why it stopped, in a sentence. */
  why: string;
  /** What the member can do now: approve a note, say yes to credits, answer a question, retry. Null: nothing waits on them. */
  ask: "send" | "credits" | "question" | "retry" | null;
  /** "Quoted up to 3 credits, spent 1 credit." */
  credits: string;
}
export const NOT_SENT = /^Not sent yet: finish connecting Gmail/;
/** A run in one state and one sentence: what happened, what waits on the member, why it stopped. Pure. */
export function runSummary(run: RunLike, names: Record<string, string> = {}): RunSummary {
  const nameOf = (id: string | undefined) => (id && names[id]) || "a step";
  const credits = run.test ? "A test: nothing was spent or sent." : run.quote || run.spent ? `Quoted up to ${creditWords(run.quote)}, spent ${creditWords(run.spent)}.` : "No credits: nothing in this run cost any.";
  const last = run.nodes[run.nodes.length - 1];
  if (run.status === "waiting" && run.wait) {
    const w = run.wait;
    const by = whenWords(w.expires);
    // Approved, but Google's permission to send isn't given: nothing went. The member's move.
    const at = run.nodes.find((x) => x.node === w.node && x.status === "waiting");
    if (w.kind === "send" && at && NOT_SENT.test(at.note)) return { state: "Your move now", tone: "hot", why: `Not sent yet: finish connecting Gmail. You approved the note, but nothing has gone out, so nothing follows it: no pipeline update, no reply watch, no follow-up${by ? `. It is skipped if it hasn't gone by ${by}` : ""}.`, ask: "send", credits };
    if (w.kind === "send") return { state: "Waiting on you", tone: "hot", why: `${nameOf(w.node)}: a note waits for your tap. Nothing goes out without it${by ? `, and it is skipped if you don't answer by ${by}` : ""}.`, ask: "send", credits };
    if (w.kind === "cap") return { state: "Waiting on you", tone: "hot", why: `Paused at this workflow's monthly credit limit. A yes spends ${creditWords(w.credits ?? 0)}; a no spends nothing.`, ask: "credits", credits };
    if (w.kind === "limit") return { state: "Waiting on you", tone: "hot", why: `Paused at your daily spending limit. A yes spends ${creditWords(w.credits ?? 0)}; a no spends nothing.`, ask: "credits", credits };
    if (w.kind === "ask") return { state: "Waiting on you", tone: "hot", why: `${nameOf(w.node)} asks for your yes or no${by ? `. It takes No if you don't answer by ${by}` : ""}.`, ask: "question", credits };
    if (w.kind === "reply") return { state: "Waiting", tone: "gold", why: `Watching for a reply${whenWords(w.due) ? ` until ${whenWords(w.due)}` : ""}. It carries on by itself.`, ask: null, credits };
    return { state: "Waiting", tone: "gold", why: `Waiting${whenWords(w.due) ? ` until ${whenWords(w.due)}` : ""}, then it carries on by itself.`, ask: null, credits };
  }
  if (run.status === "failed") {
    const f = [...run.nodes].reverse().find((x) => x.status === "failed" && (!run.failedAt || x.node === run.failedAt));
    return { state: "Failed", tone: "hot", why: `Stopped at ${nameOf(f?.node ?? run.failedAt)}: ${f?.note || "it didn't go through."} What ran before it is kept; Retry carries on from that step.`, ask: "retry", credits };
  }
  if (run.status === "stopped") {
    // Why: the approval that was undone says it; else the step it stopped at.
    const st = [...run.nodes].reverse().find((x) => x.type === "act.send" && x.out === "skipped") ?? [...run.nodes].reverse().find((x) => x.status === "stopped");
    return { state: "Stopped", tone: "", why: st?.note || "It stopped before the end.", ask: null, credits };
  }
  if (run.status === "done") {
    if (run.test) return { state: "Done", tone: "forest", why: "The test is done.", ask: null, credits };
    // Where it ended: the last approval that didn't send says why nothing went out.
    const send = [...run.nodes].reverse().find((x) => x.type === "act.send");
    if (send && send.status !== "waiting" && send.out !== "sent") return { state: "Done", tone: "forest", why: `Finished without sending. ${nameOf(send.node)}: ${send.note}`, ask: null, credits };
    const filt = last && last.type === "logic.filter" && last.out === "no" ? last : null;
    if (filt) return { state: "Done", tone: "forest", why: `Finished at ${nameOf(filt.node)}: it didn't match, so nothing more ran.`, ask: null, credits };
    return { state: "Done", tone: "forest", why: `Finished${whenWords(run.endedAt) ? ` ${whenWords(run.endedAt)}` : ""}. ${last ? `Last step: ${nameOf(last.node)}.` : ""}`.trim(), ask: null, credits };
  }
  return { state: "Running", tone: "", why: "Running now.", ask: null, credits };
}

export interface TimelineEntry {
  node: string;
  name: string;
  status: string;
  words: string;
  note: string;
  credits: number;
  at: string;
  /** The branch it left by, in words, when it isn't the plain next step. */
  out: string | null;
  stage: 1 | 2 | 3 | 4 | null;
}
/** The run's steps in the order they happened, each with its name, what it did, its credits and its stage (Simple). */
export function runTimeline(run: RunLike, names: Record<string, string> = {}): TimelineEntry[] {
  return run.nodes.map((n) => ({
    node: n.node,
    name: names[n.node] || "A step",
    status: n.status,
    words: stepStatusWords(n.status, run.wait?.node === n.node ? run.wait.kind : null),
    note: n.note,
    credits: n.credits,
    at: n.at,
    out: n.out && n.out !== "main" ? (OUT_SAY[n.out] ?? n.out.replace(/^(case|label):/, "")) : null,
    stage: STAGE_OF[n.node] ?? null,
  }));
}

/**
 * Gmail's own compose window with To, the subject and the note filled in: the fallback when Merlin can't send it
 * (the member sends it themselves). Null without their address: never a bare Gmail (lib/moveNote.ts gmailLink).
 */
export const gmailComposeUrl = (to: string | null | undefined, subject: string, body: string): string | null => gmailLink(to, subject, body);

/** A name as two lists compare it: case, spaces and punctuation aside. */
export const nameKeyOf = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Each name once, the first kept (production audit 2026-12-07: "Be first in the door" listed twice). */
export function uniqueByName<T>(items: readonly T[], nameOf: (t: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((t) => {
    const k = nameKeyOf(nameOf(t));
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
/** The member's workflow already made from a template of this name, or null: Use template opens it instead of making a second. */
export const madeFrom = <W extends { id: string; name: string }>(workflows: readonly W[], name: string): W | null => workflows.find((w) => nameKeyOf(w.name) === nameKeyOf(name)) ?? null;
