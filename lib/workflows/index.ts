/**
 * Workflows, the server's half (Stage 7b, Beta, behind RN_WORKFLOWS; off by default, and then the
 * Workflows tab says "Coming soon · Beta" and nothing here runs or saves):
 *
 *   GET  /api/table?workflows=1         workflowsFor: the member's workflows, runs, prices and plan (WorkflowsAnswer)
 *   GET  /api/table?workflows=drafts    draftsFor: the notes workflows drafted (Messages shows them, drafts only)
 *   POST { action: { type: "workflow.save" | "workflow.on" | "workflow.remove" | "workflow.approve" | "workflow.draftRemove" } }
 *
 * Where runs come from: the watch pass (lib/notify/events.ts afterWatch, every 15 minutes at most)
 * hands this file what it found (watchEvents: the same signals, facts and new leaders its alerts
 * use: no second watcher), and Close's alert dispatch (lib/close/server.ts) hands it a proposal
 * opened or signed (afterProposal). The scheduler's tick sends due reminders (workflowTick).
 */
import { ledgerOf } from "../ledger";
import { loadSeed, loadState, ActionError, tableInternals as T, memberByToken, type Member, type Seed, type State } from "../table";
import { COMPANY_PRICE } from "../tableFields";
import {
  RECIPES, SOON_HOLD, STEPS, TRIGGERS, WF_LIMITS, WfProblem, cleanFlow, planHolds, runCeiling, sayFlow, triggerWords,
  DETAIL_PRICE, type FlowRow, type StepPrices, type WfDraft, type WfTrigger, type Workflow, type WorkflowsAnswer,
  onOffWords,
} from "./types";
import { WfAnswer, approveRun, capWorkflows, monthSpent, planFor, remindersDue, runEvents, wfIn, workflowsOn, type WfEvent } from "./run";
import { newWfId } from "./steps";
import { hasKnownSources } from "../notify/knownView";
import { watchingOf } from "./graph";
import { emailsFrom, runnerOf, v2Any, v2Of } from "./v2mode";
import { callTriggersOn, callsInfo } from "../calls";
import { signalsFor } from "../signals/flag";
import { p3For } from "../proposals/p3/flag";
import { peek } from "../cow";

export { workflowsOn, runEvents, approveRun, remindersDue, type WfEvent };

const DAY = 86_400_000;
const SIGNED_OUT = "You're signed out. Sign in again to change your workflows.";
const OFF = "Workflows aren't switched on yet. They are in Beta and come soon.";

/** A person's name and title: 1 credit with billing off (the pilot); on Free they open with their company (owner decision, Dec 16, 2026). */
const PERSON_PRICE = 1;

/** What a paid step costs this member now, from the app's own rules. */
export function pricesFor(s: State, memberId: string, nowMs = Date.now()): StepPrices {
  // Pro and Close open everything: nothing a workflow opens costs a credit (an email or phone it unlocks still does). The trial: companies free, up to its daily count.
  // Free: the company (COMPANY_PRICE) opens everything on it, its people included; an email or phone is DETAIL_PRICE once it is open.
  if (T.openPlan(s, memberId, nowMs)) return { company: 0, companyFull: 0, ballFree: true, opensLeft: 0, person: 0, detail: DETAIL_PRICE };
  const opensLeft = T.freeCompaniesLeft(s, memberId, nowMs);
  const trial = T.accessFor(s, memberId, nowMs) === "trial";
  return { company: opensLeft > 0 ? 0 : COMPANY_PRICE, companyFull: trial ? 0 : COMPANY_PRICE, ballFree: T.crystalOf(s, memberId, nowMs) === "all", opensLeft, person: trial || T.freeNow(s, memberId, nowMs) ? 0 : PERSON_PRICE, detail: DETAIL_PRICE };
}

const listsOf = (s: State, memberId: string) => (s.connector?.alerts?.[memberId] ?? []).map((v) => ({ id: v.id, name: v.name }));

/** The Alerts page's Workflows tab. */
export function viewOf(seed: Seed, s: State, m: Member, nowMs = Date.now()): WorkflowsAnswer {
  if (!workflowsOn()) return { on: false };
  const w = s.workflows?.[m.id];
  const plan = planFor(s, m.id, nowMs, m.email);
  const prices = pricesFor(s, m.id, nowMs);
  const lists = listsOf(s, m.id);
  const month = new Date(nowMs - 30 * DAY).toISOString();
  const runs = w?.runs ?? [];
  const names = new Map((w?.flows ?? []).map((f) => [f.id, f.name]));
  const flows: FlowRow[] = (w?.flows ?? []).map((f) => {
    const mine = runs.filter((r) => r.wf === f.id);
    const recent = mine.filter((r) => r.at >= month);
    return {
      id: f.id,
      name: f.name,
      say: sayFlow(f, f.scope.kind === "list" ? lists.find((l) => l.id === f.scope.list)?.name ?? null : null),
      on: f.on,
      trigger: f.trigger,
      scope: f.scope,
      steps: f.steps,
      cap: f.cap,
      warn: f.warn,
      ...(f.call ? { call: f.call } : {}),
      ...(f.n ? { n: f.n } : {}),
      runs30: recent.length,
      spent30: recent.reduce((n, r) => n + r.spent, 0),
      spentMonth: monthSpent(w, f.id, nowMs),
      last: mine[0]?.at ?? null,
      waiting: mine.filter((r) => r.ask && !r.ask.answer).length,
      ceiling: runCeiling(f.steps, f.scope, prices).total,
      holds: planHolds(f, plan),
    };
  });
  // From the credit history itself: every line a workflow spent carries its name.
  const spent30 = ledgerOf(s).filter((l) => l.memberId === m.id && l.wf && l.at >= month).reduce((n, l) => n + Math.max(0, -l.delta), 0);
  return {
    on: true,
    plan: { tier: plan.tier, flows: plan.flows, paid: plan.paid, proposals: plan.proposals, evidence: plan.evidence, ...(plan.soon ? { soon: plan.soon } : {}) },
    flows,
    runs: runs.slice(0, 60).map((r) => ({ ...r, name: names.get(r.wf) ?? "A workflow you removed" })),
    prices,
    lists,
    funding: fundingOn(),
    sources: hasKnownSources(s, m.id),
    spent30,
    waiting: runs.filter((r) => r.ask && !r.ask.answer).length,
    drafts: w?.drafts.length ?? 0,
    credits: T.balance(s, m.id),
    ...(callTriggersOn() ? { calls: callsInfo(s, m, nowMs) } : {}),
    // My signal engine (RN_SIGNALS): "A company enters my Act now list" is offered.
    ...(signalsFor(m.email) ? { signals: true as const } : {}),
    // Deal desk's proposal triggers: offered with the new Proposals (RN_PROPOSALS3) on for this member.
    ...(p3For(m.email) && !plan.soon?.proposals ? { desk: true } : {}),
    ...(runnerOf(v2Of(s, emailsFrom(seed, s))(m.id), w) === "paused" ? { paused: (w?.graphs ?? []).map((g) => g.name).slice(0, 20) } : {}),
  };
}
const fundingOn = () => process.env.RN_FUNDING === "1";

/** GET ?workflows=1. Null when signed out. */
export async function workflowsFor(token: string | null, nowMs = Date.now()): Promise<WorkflowsAnswer | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  return m ? viewOf(seed, s, m, nowMs) : null;
}

/** GET ?workflows=drafts: the notes workflows drafted, newest first. Drafts only: nothing here was sent. */
export async function draftsFor(token: string | null): Promise<{ drafts: (WfDraft & { name: string })[] } | { on: false } | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  if (!m) return null;
  if (!workflowsOn()) return { on: false };
  const w = s.workflows?.[m.id];
  const names = new Map((w?.flows ?? []).map((f) => [f.id, f.name]));
  return { drafts: (w?.drafts ?? []).map((d) => ({ ...d, name: names.get(d.wf) ?? "A workflow" })) };
}

/* ---------- the actions ---------- */

export async function performWorkflow(token: string | null, a: { type: string } & Record<string, unknown>, origin?: string): Promise<{ message: string; workflows?: WorkflowsAnswer }> {
  const [seed0, s0] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed0, token, s0);
  if (!m) throw new ActionError(SIGNED_OUT);
  if (!workflowsOn()) throw new ActionError(OFF);
  const nowMs = Date.now();
  const at = new Date(nowMs).toISOString();
  const answer = async (message: string) => {
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    return { message, workflows: viewOf(seed, s, m, nowMs) };
  };
  try {
    switch (a.type) {
      case "workflow.save": {
        const c = cleanFlow(a);
        const plan = planFor(s0, m.id, nowMs, m.email);
        const holds = planHolds(c, plan);
        if (holds.trigger === SOON_HOLD) throw new ActionError(`${TRIGGERS[c.trigger].name} is coming soon, with Proposals.`);
        if (holds.trigger) throw new ActionError(`${TRIGGERS[c.trigger].name} is part of Ultra, as proposals are.`);
        const held = Object.entries(holds.steps)[0] as [keyof typeof STEPS, string] | undefined;
        if (held?.[1] === SOON_HOLD) throw new ActionError(`${STEPS[held[0]].name} is coming soon.`);
        if (held) throw new ActionError(`${STEPS[held[0]].name} is ${held[1].toLowerCase()}. On your plan a workflow runs the free steps.`);
        if (TRIGGERS[c.trigger].funding && !fundingOn()) throw new ActionError("Funding filings aren't switched on yet, so nothing would set this off.");
        if (TRIGGERS[c.trigger].calls && !callTriggersOn()) throw new ActionError("Calls aren't switched on for Merlin yet, so nothing would set this off.");
        if (TRIGGERS[c.trigger].signals && !signalsFor(m.email)) throw new ActionError("My signals isn't switched on for you yet, so nothing would set this off.");
        const lists = listsOf(s0, m.id);
        if (c.scope.kind === "list" && !lists.some((l) => l.id === c.scope.list)) throw new ActionError("That list isn't one of yours anymore. Pick another.");
        const listName = c.scope.kind === "list" ? lists.find((l) => l.id === c.scope.list)?.name ?? null : null;
        const id = typeof a.id === "string" ? a.id : "";
        const recipe = c.trigger === "call" ? RECIPES.find((r) => r.trigger === "call" && r.title && r.steps.map((x) => x.key).join() === c.steps.map((x) => x.key).join()) : undefined;
        const name = c.name || recipe?.title || sayFlow(c, listName);
        const on = a.on !== false;
        const msg = await T.mutate((d) => {
          const w = wfIn(d, m.id);
          const cur = id ? w.flows.find((f) => f.id === id) : undefined;
          if (id && !cur) throw new ActionError("That workflow is gone. Make it again from a recipe.");
          if (!cur && w.flows.length >= plan.flows)
            throw new ActionError(plan.flows === 1 ? "Free keeps one workflow. Change the one you have, or see what Pro includes." : `Your plan keeps ${plan.flows} workflows. Remove one first.`);
          if (cur) {
            Object.assign(cur, { ...c, name, on, updatedAt: at });
            if (c.trigger !== "call") delete cur.call;
            if (c.n === undefined) delete cur.n;
            if (cur.warn !== c.warn) delete cur.warned;
            return `Saved. ${on ? "It is on." : "It is off."}`;
          }
          w.flows.push({ id: newWfId("wf"), ...c, name, on, createdAt: at, updatedAt: at } as Workflow);
          capWorkflows(w, nowMs);
          return on ? "It is on. Each run shows in Runs with what it did and what it cost." : "Saved, and off until you turn it on.";
        });
        return answer(msg);
      }
      case "workflow.on": {
        const on = a.on === true;
        const msg = await T.mutate((d) => {
          const f = wfIn(d, m.id).flows.find((x) => x.id === a.id);
          if (!f) throw new ActionError("That workflow is gone.");
          f.on = on;
          f.updatedAt = at;
          return onOffWords(f.name, on);
        });
        return answer(msg);
      }
      case "workflow.remove": {
        const msg = await T.mutate((d) => {
          const w = wfIn(d, m.id);
          const k = w.flows.findIndex((x) => x.id === a.id);
          if (k < 0) throw new ActionError("That workflow is gone already.");
          const [f] = w.flows.splice(k, 1);
          w.reminders = w.reminders.filter((r) => r.wf !== f.id);
          return "Removed. Its runs stay in the log for 90 days, and what it spent stays in your credit history.";
        });
        return answer(msg);
      }
      case "workflow.approve": {
        const run = typeof a.run === "string" ? a.run : "";
        const msg = await approveRun(m.id, run, a.yes === true, origin, nowMs);
        return answer(msg);
      }
      case "workflow.draftRemove": {
        await T.mutate((d) => {
          const w = wfIn(d, m.id);
          w.drafts = w.drafts.filter((x) => x.id !== a.id);
        });
        return answer("Draft removed.");
      }
    }
  } catch (e) {
    if (e instanceof WfProblem || e instanceof WfAnswer) throw new ActionError(e.message);
    throw e;
  }
  throw new ActionError("That didn't go through. Refresh the page and try again.");
}

/* ---------- from the watch pass ---------- */

/** Members with a workflow on, and the triggers they watch. Empty while RN_WORKFLOWS is off. */
export function workflowWatchers(s: State, seed?: Seed): Map<string, Set<WfTrigger>> {
  const out = new Map<string, Set<WfTrigger>>();
  if (!workflowsOn()) return out;
  const isV2 = v2Of(s, emailsFrom(seed, s));
  for (const [id, w] of Object.entries(s.workflows ?? {})) {
    if (s.closures?.[id]) continue;
    // Workflows v2 for this member: its live graphs watch too (watchingOf is today's flows exactly otherwise).
    const t = new Set(watchingOf(w, runnerOf(isV2(id), w)).map((f) => f.trigger).filter((x): x is WfTrigger => x in TRIGGERS));
    if (t.size) out.set(id, t);
  }
  return out;
}

/** What the watch pass found in its window, as it found it (lib/notify/events.ts). */
export interface WatchFound {
  /** detectSignals' rows (the radar's): role, adjacent (a recent hire), seat, arrival (a new leader), funding. */
  signals: { key: string; kind: string; at: string; companyId: string; fn: string | null; amount?: string | null; round?: string | null; fundNote?: string | null; arrived?: { level?: string | null } | null }[];
  /** Facts that changed, by company: what, and who wrote them. */
  facts: Map<string, { says: Set<string>; by: Set<string> }>;
  /** New leaders (lib/notify/knownView.ts newLeadersIn), for Someone you know changed jobs. */
  leaders: import("../notify/known").NewLeader[];
}

const capFirst = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);
const listWords = (xs: string[]) => (xs.length <= 1 ? xs[0] ?? "" : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/**
 * The events for each member's workflows from what the watch found, each line as that member sees
 * Merlin (lib/notify/events.ts says them the same): a company they haven't opened is described by
 * its industry and size, never named; Someone you know names nobody at a locked company, nor a
 * Californian, and a name from their Google account stays out of email and Slack (lineOut).
 */
export async function watchEvents(seed: Seed, s: State, found: WatchFound, nowMs: number, nowIso: string): Promise<WfEvent[]> {
  const who = workflowWatchers(s, seed);
  const isV2 = v2Of(s, emailsFrom(seed, s));
  if (!who.size) return [];
  const [{ listCompanies }, { crystalCompanyIds, warmCrystal }, kv, { knownMoves, knownLine }, { personKey }, { functionFor }] = await Promise.all([
    import("../hireAlerts"),
    import("../radar"),
    import("../notify/knownView"),
    import("../notify/known"),
    import("../paths/match"),
    import("../notify/index"),
  ]);
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const tracks = T.tracksOf(seed, s);
  const out: WfEvent[] = [];
  for (const [memberId, triggers] of who) {
    const m = idx.byId.get(memberId);
    if (!m) continue;
    const flows = watchingOf(s.workflows![memberId], runnerOf(isV2(memberId), s.workflows![memberId]));
    const named = (companyId: string) => (T.identityHidden(g, s, idx, tracks, m, companyId) ? null : g.companies.get(companyId)?.name || null);
    const coWords = (companyId: string) => named(companyId) ?? kv.lockedWords(g, s, companyId);
    const href = (companyId: string) => `/?c=${encodeURIComponent(T.pubId(companyId))}`;
    const listIds = new Set(flows.filter((f) => f.scope.kind === "list" && f.scope.list).map((f) => f.scope.list!));
    const views = T.alertViewsOf(s, m.id, s.connector?.alerts?.[m.id] ?? [], nowMs).filter((v) => listIds.has(v.id));
    const companyTriggers = [...triggers].some((t) => t !== "known" && TRIGGERS[t].company);
    const listCos = views.length && companyTriggers && (found.signals.length || found.facts.size) ? await listCompanies(m, views).catch(() => new Map<string, Map<string, unknown>>()) : new Map<string, Map<string, unknown>>();
    // Someone you know changed jobs reads it too: a workflow can check whether it is at a company in my Crystal Ball.
    const wantsBall = flows.some((f) => f.scope.kind === "radar" || f.trigger === "known");
    if (wantsBall) await warmCrystal(seed, s, m, nowMs);
    const ball = wantsBall ? crystalCompanyIds(seed, s, m, nowMs) : new Set<string>();
    const follows = new Set(s.follows[m.id] ?? []);
    const where = (companyId: string) => {
      const pub = T.pubId(companyId);
      return { lists: [...listCos].filter(([, mp]) => mp.has(pub)).map(([id]) => id), radar: ball.has(companyId), follows: follows.has(companyId) };
    };
    const inScope = (w: ReturnType<typeof where>) => w.lists.length > 0 || w.radar || w.follows;
    const myFn = functionFor(s, m);
    for (const x of found.signals) {
      const trig: WfTrigger | null = x.kind === "role" ? "role" : x.kind === "adjacent" ? "hire" : x.kind === "seat" ? "seat" : x.kind === "arrival" ? "leader" : x.kind === "funding" ? "funding" : null;
      if (!trig || !triggers.has(trig)) continue;
      if (trig === "role" && myFn && myFn !== "Other" && x.fn && x.fn !== myFn) continue;
      const w = where(x.companyId);
      if (!inScope(w)) continue;
      const co = coWords(x.companyId);
      const fn = x.fn && x.fn !== "Other" ? `${x.fn} ` : "";
      const line =
        trig === "role"
          ? `${capFirst(co)} posted a fractional ${fn}role`
          : trig === "hire"
            ? `${capFirst(co)} hired a fractional ${fn}leader`
            : trig === "seat"
              ? `A fractional ${fn}seat ended at ${co}`
              : trig === "leader"
                ? `A new ${fn}leader${x.arrived?.level ? ` (${x.arrived.level})` : ""} on the website of ${co}`
                : `${capFirst(co)} raised ${x.amount ?? "money"}${x.round ? ` (${x.round})` : ""} · ${x.fundNote ?? "SEC filing"}`;
      out.push({ memberId, key: x.key, trigger: trig, at: x.at, companyId: x.companyId, line: capFirst(line), href: href(x.companyId), fn: x.fn, ...w });
    }
    if (triggers.has("fact"))
      for (const [companyId, f] of found.facts) {
        if ([...f.by].every((b) => b === m.id)) continue;
        const w = where(companyId);
        if (!inScope(w)) continue;
        out.push({ memberId, key: `fact:${T.pubId(companyId)}:${nowIso.slice(0, 16)}`, trigger: "fact", at: nowIso, companyId, line: `New at ${coWords(companyId)}: ${listWords([...f.says].slice(0, 3))}`, href: href(companyId), fn: null, ...w });
      }
    if (triggers.has("known") && found.leaders.length && kv.hasKnownSources(s, m.id)) {
      for (const mv of knownMoves(kv.knownPeopleOf(s, m, g), found.leaders, personKey(m.name), kv.companyByName(g))) {
        const name = named(mv.leader.companyId);
        const locked = name ? null : kv.lockedWords(g, s, mv.leader.companyId);
        const line = knownLine(mv, name, locked);
        // A name from the member's Google account stays on their own screens: email and Slack read "Someone you know".
        const lineOut = mv.person.src === "google" ? knownLine({ ...mv, leader: { ...mv.leader, californian: true } }, name, locked) : undefined;
        // Who it is, for a reconnect note to them alone (Reconnect at the right time): named only where the line names them.
        const person = name && !mv.leader.californian && mv.person.name ? mv.person.name : null;
        out.push({ memberId, key: `known:${mv.leader.key}`, trigger: "known", at: mv.leader.at, companyId: mv.leader.companyId, line, ...(lineOut ? { lineOut } : {}), href: href(mv.leader.companyId), fn: mv.leader.fn, ...where(mv.leader.companyId), ...(person ? { fields: { Person: person } } : {}) });
      }
    }
  }
  return out;
}

/* ---------- from Close (a client opened or signed) ---------- */

/**
 * The run's line. A title that already starts with the noun ("Proposal for Acme") isn't given it twice:
 * "A client opened your Proposal for Acme", never "your proposal Proposal for Acme".
 */
export function proposalLine(trig: "opened" | "signed", what: "proposal" | "document", title: string): string {
  const named = title ? (new RegExp(`^${what}\\b`, "i").test(title) ? title : `${what} ${title}`) : what;
  return trig === "opened" ? `A client opened your ${named}` : `Your ${named} is signed`;
}

/** Close's dispatch told the member about their proposal: a first open, or fully signed. Their workflows on those run. */
export function afterProposal(memberId: string, f: { kind: string; item: string; title: string; what: string; signed?: unknown; declined?: unknown }, nowMs = Date.now()): Promise<number> {
  if (!workflowsOn()) return Promise.resolve(0);
  const trig: WfTrigger | null = f.kind === "open" ? "opened" : f.kind === "signed" && f.signed && !f.declined ? "signed" : null;
  if (!trig) return Promise.resolve(0);
  const what = f.what === "document" ? "document" : "proposal";
  const title = String(f.title ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const line = proposalLine(trig, what, title);
  const href = "/?p=proposals";
  return runEvents([{ memberId, key: `${trig}:${f.item}`, trigger: trig, at: new Date(nowMs).toISOString(), companyId: null, line, href, title }], undefined, nowMs);
}

/* ---------- the scheduler's tick ---------- */

/** Reminders that are due go to the bell. Never throws. */
export async function workflowTick(nowMs = Date.now()): Promise<number> {
  if (!workflowsOn()) return 0;
  let n = 0;
  try {
    n = await remindersDue(nowMs);
  } catch (e) {
    console.error("workflows: reminders failed", e instanceof Error ? e.message : "error");
  }
  // Workflows v2 (RN_WORKFLOWS_V2): waits that are due, taps given in the outbox, schedules. Nothing while off.
  if (v2Any()) n += await (await import("./graphRun")).graphTick(nowMs);
  return n;
}

export const recipeList = () => RECIPES;
export { triggerWords, WF_LIMITS };
