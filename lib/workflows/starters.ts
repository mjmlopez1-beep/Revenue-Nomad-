/**
 * Workflows that start free (Workflows v2, the new design's Templates): outcome templates made only
 * of steps that cost nothing on any plan, so a Free member can turn one on in a tap and see it work.
 * Free includes 1 live workflow (lib/billing/rules.ts WORKFLOW_PLAN); turning on a second says so at
 * that moment, with the upgrade (lib/workflows/v2.ts liveLimitWords).
 *
 * Each is a real graph the engine runs (graph.ts, graphRun.ts): nothing here sends anything to
 * anyone. Merlin tells the member, reminds them or lists what it found, in their bell and inbox.
 *
 *   Tell me when someone I know changes jobs   Someone I know changed jobs, then Tell me
 *   My five best opportunities every Monday    On a schedule (Mondays), My best opportunities, Notify me
 *   When a target company posts a role         New open role in my Crystal Ball, then Tell me
 *   When a warm path opens at a target company Someone I know changed jobs, a Filter (in my Crystal Ball,
 *                                              on my list or I follow), Find my way in, Tell me
 *   Remind me 7 days after I mark a note sent  I mark a note sent, then Remind me in 7 days
 *
 * Pure, relative imports only: the page and the tests read it.
 */
import type { GEdge, GNode, NodeType } from "./graph";

export interface Starter {
  k: string;
  t: string;
  say: string;
  /** The goal chip it sits under on Templates. */
  goal: "New clients" | "Crystal Ball" | "Relationships";
  /** Every step costs nothing on every plan: it works on Free, as the member's 1 live workflow. */
  plan: "free";
  /** Shown first on Free: the two that make Merlin part of the week. */
  featured?: true;
  /** What it does, one line a step, for its card. */
  shows: string[];
  /** A made-up event for the first test, so the member sees what it sends them before a real one comes. */
  sample: string | null;
  /** The made-up event's fields, so each step has what it reads (a Filter passes, Tell me names the person). */
  fields?: Record<string, string | boolean>;
  version: () => { nodes: GNode[]; edges: GEdge[] };
}

const ROW = 140;
const node = (id: string, type: NodeType, name: string, settings: Record<string, unknown>, y: number): GNode => ({ id, type, name, on: true, settings, pos: { x: 0, y } });
const chain = (...ns: GNode[]) => ({ nodes: ns, edges: ns.slice(1).map((n, i): GEdge => ({ id: `e_${ns[i].id}_${n.id}`.slice(0, 40), from: ns[i].id, out: i === 1 && ns[1].type === "logic.filter" ? "fits" : "main", to: n.id })) });

/** Mondays at 13:00 UTC: the morning in New York, the afternoon in London. */
export const MONDAY = { every: "week", weekday: 1, hourUtc: 13 } as const;

export const STARTERS: Starter[] = [
  {
    k: "known-tell",
    t: "Tell me when someone I know changes jobs",
    say: "When someone in my LinkedIn connections or Google contacts starts at a new company, tell me right away. A new job is the best moment to say hello.",
    goal: "Relationships",
    plan: "free",
    featured: true,
    shows: ["Someone I know starts at a new company", "Merlin tells me in the bell and by email"],
    sample: "Alex Rivera, someone you know, is a new Sales leader at Example Co",
    fields: { Person: "Alex Rivera", Company: "Example Co", Function: "Sales" },
    version: () => chain(node("f_trigger", "trig.known", "Someone I know changes jobs", { scope: { kind: "contacts" } }, 0), node("f_tell", "notify.tell", "Tell me", {}, ROW)),
  },
  {
    k: "best-monday",
    t: "My five best opportunities every Monday",
    say: "Every Monday morning, the five companies in my Crystal Ball most likely to hire now, each with why. A plan for the week in one look.",
    goal: "Crystal Ball",
    plan: "free",
    featured: true,
    shows: ["Every Monday morning", "Merlin picks my five best opportunities", "Merlin sends them to my bell and inbox"],
    sample: null,
    version: () =>
      chain(
        node("f_trigger", "trig.schedule", "Every Monday morning", { ...MONDAY }, 0),
        node("f_best", "find.best", "My five best opportunities", { n: 5 }, ROW),
        node("f_tell", "notify.me", "Send them to me", { text: "Your five best opportunities this week: {Best opportunities}" }, 2 * ROW),
      ),
  },
  {
    k: "role-target",
    t: "When a target company posts a role in my function",
    say: "When a company in my Crystal Ball posts a fractional role in my function, tell me the same day, while the role is fresh.",
    goal: "New clients",
    plan: "free",
    shows: ["A company in my Crystal Ball posts a role in my function", "Merlin tells me in the bell and by email"],
    sample: "Example Co posted a fractional Sales role",
    fields: { Company: "Example Co", Function: "Sales", Title: "Fractional VP of Sales" },
    version: () => chain(node("f_trigger", "trig.role", "A target company posts a role in my function", { scope: { kind: "radar" } }, 0), node("f_tell", "notify.tell", "Tell me", {}, ROW)),
  },
  {
    k: "warm-target",
    t: "When a warm path opens at a target company",
    say: "When someone I know starts at a company in my Crystal Ball, on my list or one I follow, find my way in and tell me.",
    goal: "Relationships",
    plan: "free",
    shows: ["Someone I know starts at a company I want", "Merlin finds my way in", "Merlin tells me in the bell and by email"],
    sample: "Alex Rivera, someone you know, is a new Sales leader at Example Co",
    fields: { Person: "Alex Rivera", Company: "Example Co", Function: "Sales", "In my Crystal Ball": true },
    version: () =>
      chain(
        node("f_trigger", "trig.known", "Someone I know changes jobs", { scope: { kind: "contacts" } }, 0),
        node("f_target", "logic.filter", "Only at a company I want", { conditions: [{ field: "In my Crystal Ball", op: "is", value: "yes" }, { field: "On my list", op: "is", value: "yes" }, { field: "I follow", op: "is", value: "yes" }], match: "any" }, ROW),
        node("f_way", "find.way", "Find my way in", {}, 2 * ROW),
        node("f_tell", "notify.tell", "Tell me", {}, 3 * ROW),
      ),
  },
  {
    k: "sent-remind",
    t: "Remind me to follow up 7 days after I mark a note sent",
    say: "When I mark a note as sent in my pipeline, remind me to follow up 7 days later, so no deal goes quiet by accident.",
    goal: "Relationships",
    plan: "free",
    shows: ["I mark a note as sent", "7 days later, Merlin reminds me to follow up"],
    sample: "You sent a note to Example Co",
    fields: { Company: "Example Co" },
    version: () => chain(node("f_trigger", "trig.marked", "I mark a note sent", {}, 0), node("f_remind", "act.remind", "Remind me in 7 days", { days: 7 }, ROW)),
  },
];

export const starterByKey = (k: string) => STARTERS.find((x) => x.k === k) ?? null;
