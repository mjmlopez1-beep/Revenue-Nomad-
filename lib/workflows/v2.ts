/**
 * Workflows v2, the server's half for /api/workflows2 (RN_WORKFLOWS_V2; with it off the route
 * answers 404 to everything and nothing here is called).
 *
 *   list, get            the member's workflows (saved graphs, and today's converted to a line), with the catalog, the checks and the credit ceilings
 *   save                 save a draft: shapes and settings checked, then the rules (graph.ts checkGraph); refused in plain words
 *   live                 Make live: the draft becomes the live version (the old one is kept for runs in flight)
 *   on, node             the workflow's switch, a node's switch
 *   test                 a test run on sample data: never spends, never sends
 *   runs, run            runs of a workflow (newest first), one run's nodes
 *   retry, answer        Retry from the failed node; a tap on a waiting run
 *   run now, remove, describe (a sentence to a draft, never live)
 *   hook                 an incoming webhook: the workflow's own secret is its only key
 *
 * Everything is the member's own: a workflow or a run is found in their own state or refused.
 */
import { timingSafeEqual, randomBytes } from "node:crypto";
import { ActionError, loadSeed, loadState, memberByToken, tableInternals as T, type Member } from "../table";
import * as G from "./graph";
import { RunAnswer, answerRunFull, fireOne, graphsOf, monthSpentV2, retryRun, testRun, v2On } from "./graphRun";
import { planFor, wfIn, workflowsOn } from "./run";
import { newWfId } from "./steps";
import { onOffWords } from "./types";
import { describe } from "./describe";
import { emailsFrom, v2Of } from "./v2mode";
import { TRIAL_OPENS_DAILY } from "../tableFields";
import { signalsFor } from "../signals/flag";
import { WORKFLOW_PLAN } from "../billing/rules";
import { ultraOn } from "../soon";

export { v2On };
export class V2Problem extends Error {
  constructor(message: string, readonly status = 400, readonly data?: Record<string, unknown>) {
    super(message);
  }
}
/** Free keeps this many workflows saved (drafts and paused ones), so a second template can wait, off, beside the live one. */
export const FREE_SAVED = 5;
/** The limit said at the moment it applies: turning on one more workflow than the plan's live workflows. */
export const liveLimitWords = (flows: number, other: string | null) =>
  flows === 1
    ? other
      ? `Free includes 1 live workflow. ${other} is on now. Turn it off to use this one, or see Pro for up to ${WORKFLOW_PLAN.pro.flows} live workflows.`
      : `Free includes 1 live workflow. See Pro for up to ${WORKFLOW_PLAN.pro.flows} live workflows.`
    : `Your plan includes ${flows} live workflows.${other ? ` Turn one off first, like ${other}.` : " Turn one off first."}`;
const SIGNED_OUT = "You're signed out. Sign in again to change your workflows.";
const GONE = "That workflow is gone.";
/** Simple mode saves only with a monthly credit limit: the runner stops spending at it and asks first (graphRun.ts, the cap). */
export const SIMPLE_NEEDS_CAP = "Set a monthly credit limit. A Simple workflow stops spending at it and asks you before going past it.";

async function who(token: string | null): Promise<Member> {
  if (!token) throw new V2Problem(SIGNED_OUT, 401);
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  if (!m) throw new V2Problem(SIGNED_OUT, 401);
  // RN_WORKFLOWS_V2=optin: v2 is only for members with the new design on. Everyone else: as if it were off.
  if (!v2Of(s, emailsFrom(seed, s))(m.id)) throw new V2Problem("Not found.", 404);
  return m;
}
const gatesOf = (s: Awaited<ReturnType<typeof loadState>>, m: Pick<Member, "id" | "email">, nowMs: number) => {
  const p = planFor(s, m.id, nowMs, m.email);
  return { gates: { tier: p.tier, paid: p.paid, proposals: p.proposals, evidence: p.evidence, ...(p.soon ? { soon: p.soon } : {}) } as G.PlanGates, flows: p.flows };
};
const switches = async (s: Awaited<ReturnType<typeof loadState>>, memberId: string): Promise<G.SwitchesOn> => ({ funding: process.env.RN_FUNDING === "1", calls: (await import("../calls")).callTriggersOn(), send: (await import("../send")).sendFor(s, memberId), desk: (await import("../proposals/p3/flag")).p3Mode() !== "off" });
const listsOf = (s: Awaited<ReturnType<typeof loadState>>, memberId: string) => (s.connector?.alerts?.[memberId] ?? []).map((v) => v.id);

/** The catalog as the builder shows it: each node's words, group, outputs, plan hold and whether it is connected yet. */
export function catalogFor(gates: G.PlanGates) {
  return G.NODE_TYPES.map((t) => {
    const i = G.info(t);
    return { type: t, group: i.group, name: i.name, sub: i.sub, paid: !!i.paid, sends: !!i.sends, pauses: !!i.pauses, hold: G.holdOf(t, gates), stub: i.stub ?? null, outs: G.outsOf({ type: t, settings: {} }) };
  });
}

/* ---------- reading ---------- */

export async function list(token: string | null, nowMs = Date.now()) {
  const m = await who(token);
  const s = await loadState();
  const w = s.workflows?.[m.id];
  const { gates } = gatesOf(s, m, nowMs);
  const prices = (await import("./index")).pricesFor(s, m.id, nowMs);
  const runs = w?.graphRuns ?? [];
  const month = new Date(nowMs - 30 * 86_400_000).toISOString();
  return {
    on: true as const,
    // Merlin's runner (RN_WORKFLOWS): off, nothing runs or spends, so the page never says Live.
    running: workflowsOn(),
    plan: gates,
    // What each paid step costs this member now (the new design's Simple mode says it on each step).
    prices,
    // How companies open for this member: Pro and Close open every one; the trial, up to its daily count, then the usual price (which counts toward a workflow's limit).
    opens: { access: T.accessFor(s, m.id, nowMs), trialDaily: TRIAL_OPENS_DAILY, left: T.trialOpensLeft(s, m.id, nowMs) },
    // "Enters my Act now list" only for a member My signals is on for (RN_SIGNALS).
    // A node that needs a feature "Coming soon" for the member (RN_SOON) is left out of the catalog: saving one is refused (checkGraph).
    // So is a node that isn't connected yet (a stub): a tile that can only be disabled is a dead end (owner, rel40).
    catalog: catalogFor(gates).filter((x) => (x.type !== "trig.actnow" || signalsFor(m.email)) && !G.nodeSoon(x.type, gates) && !x.stub),
    // Merlin's own switches a template may need (funding filings, call triggers, sending from Gmail, My signals): a template says so before Use template.
    // Deal desk's templates are offered with the new Proposals on for this member, and never while Proposals is coming soon for them.
    switches: { ...(await switches(s, m.id)), signals: signalsFor(m.email), desk: (await import("../proposals/p3/flag")).p3For(m.email) && !gates.soon?.proposals },
    // Ultra on sale (RN_ULTRA): off, what needs Ultra reads Coming soon, never a plan nobody can buy.
    ultra: ultraOn(),
    // How many workflows can be on at once (Free: 1), said before the member turns one on.
    liveLimit: gatesOf(s, m, nowMs).flows,
    // Sending from the member's own Gmail (RN_SEND): on for Merlin, and whether this member has connected it.
    gmail: (await import("../send")).sendStateFor(s, m.id),
    workflows: graphsOf(w).map(({ g, stored }) => {
      // Live runs only: a test spends and sends nothing, and is counted apart (tests30), so the list never reads a test as a lost run.
      const mine = runs.filter((r) => r.wf === g.id && !r.test);
      const tests = runs.filter((r) => r.wf === g.id && r.test);
      return {
        id: g.id,
        name: g.name,
        on: g.on,
        stored,
        from: g.from ?? null,
        mode: g.mode ?? null,
        live: g.live?.v ?? null,
        draft: g.draft?.v ?? null,
        notLive: !!g.draft,
        trigger: g.live ? G.triggerOf(g.live)?.type ?? null : g.draft ? G.triggerOf(g.draft)?.type ?? null : null,
        steps: (g.live ?? g.draft)?.nodes.length ?? 0,
        ceiling: g.live ? G.graphCeiling(g.live, prices, gates) : 0,
        cap: g.cap,
        warn: g.warn,
        spentMonth: monthSpentV2(w, g.id, nowMs),
        runs30: mine.filter((r) => r.at >= month).length,
        tests30: tests.filter((r) => r.at >= month).length,
        waiting: mine.filter((r) => r.status === "waiting").length,
        failed: mine.filter((r) => r.status === "failed").length,
      };
    }),
  };
}

function ownGraph(w: ReturnType<typeof wfIn> | undefined, id: unknown) {
  const e = graphsOf(w).find((x) => x.g.id === String(id ?? ""));
  if (!e) throw new V2Problem(GONE, 404);
  return e;
}

export async function getOne(token: string | null, id: unknown, origin = "", nowMs = Date.now()) {
  const m = await who(token);
  const s = await loadState();
  const { g } = ownGraph(s.workflows?.[m.id], id);
  const { gates } = gatesOf(s, m, nowMs);
  const prices = (await import("./index")).pricesFor(s, m.id, nowMs);
  const sw = await switches(s, m.id);
  const lists = listsOf(s, m.id);
  const chk = (v: G.GraphVersion | null) => (v ? G.checkGraph(v, gates, prices, sw, lists) : null);
  const { hook: secret, ...rest } = g;
  const hookOn = [g.live, g.draft].some((v) => v && G.triggerOf(v)?.type === "trig.webhook");
  return { workflow: rest, liveCheck: chk(g.live), draftCheck: chk(g.draft), ...(hookOn && secret ? { hook: `${origin.replace(/\/$/, "")}/api/workflows2?hook=${encodeURIComponent(`${g.id}.${secret}`)}` } : {}) };
}

/* ---------- saving ---------- */

/** Save a draft. New: a workflow off, nothing live yet. Today's workflow: saved as a graph (same id) that takes its place. */
export async function save(token: string | null, raw: Record<string, unknown>, nowMs = Date.now()) {
  const m = await who(token);
  const s = await loadState();
  const { gates, flows } = gatesOf(s, m, nowMs);
  const at = new Date(nowMs).toISOString();
  const w0 = s.workflows?.[m.id];
  const id = typeof raw.id === "string" && raw.id ? raw.id : null;
  const cur = id ? ownGraph(w0, id) : null;
  const nextV = cur ? Math.max(cur.g.live?.v ?? 0, cur.g.draft?.v ?? 0, ...cur.g.versions.map((x) => x.v)) + (cur.g.draft ? 0 : 1) : 1;
  let version: G.GraphVersion;
  let cw: { cap: number | null; warn: number | null };
  try {
    version = G.cleanVersion(raw.version, nextV, at);
    cw = G.cleanCapWarn(raw.cap === undefined ? cur?.g.cap : raw.cap, raw.warn === undefined ? cur?.g.warn : raw.warn);
  } catch (e) {
    throw new V2Problem(e instanceof Error ? e.message : "That didn't save.");
  }
  // Simple mode (lib/workflows/simple.ts): the monthly credit limit is not optional. It is the cap the runner enforces.
  const mode: "simple" | undefined = raw.mode === "simple" ? "simple" : raw.mode === "advanced" ? undefined : cur?.g.mode;
  if (mode === "simple" && (cw.cap === null || cw.cap < 1)) throw new V2Problem(SIMPLE_NEEDS_CAP);
  if (G.triggerOf(version)?.type === "trig.actnow" && !signalsFor(m.email)) throw new V2Problem("My signals isn't switched on for you yet, so nothing would set this off.");
  const prices = (await import("./index")).pricesFor(s, m.id, nowMs);
  const check = G.checkGraph(version, gates, prices, await switches(s, m.id), listsOf(s, m.id));
  if (!check.ok) throw new V2Problem(check.problems[0]);
  const name = String(raw.name ?? cur?.g.name ?? "").replace(/\s+/g, " ").trim().slice(0, G.V2_LIMITS.name);
  return T.mutate((d) => {
    const w = wfIn(d, m.id);
    w.graphs ??= [];
    const had = cur ? w.graphs.find((x) => x.id === cur.g.id) : undefined;
    // Free: one live workflow, and a few saved beside it (off) to switch to. Turning one on is where the live limit is said.
    const keeps = flows === 1 ? FREE_SAVED : flows;
    if (!cur && graphsOf(w).length >= keeps) throw new V2Problem(flows === 1 ? `Free keeps ${FREE_SAVED} workflows, with 1 live. Remove one you don't use, or see what Pro includes.` : `Your plan keeps ${flows} workflows. Remove one first.`);
    if (had) {
      Object.assign(had, { draft: version, name: name || had.name, ...cw, updatedAt: at, ...(raw.notifyOnFail === undefined ? {} : { notifyOnFail: raw.notifyOnFail !== false }) });
      if (mode) had.mode = mode;
      else delete had.mode;
      return { id: had.id, message: had.live ? "Saved. Changes not live yet: Make live when you're ready." : "Saved as a draft. Make it live to turn it on." };
    }
    if (cur) {
      // Today's workflow, saved as a graph for the first time: it keeps its id, switch and live version.
      const g = { ...cur.g, draft: version, name: name || cur.g.name, ...cw, ...(mode ? { mode } : {}), updatedAt: at };
      w.graphs.push(g);
      return { id: g.id, message: "Saved. Changes not live yet: Make live when you're ready." };
    }
    // Two workflows never share a name (UX-8): a second one from the same template is numbered.
    const taken = new Set(graphsOf(w).map((x) => x.g.name.toLowerCase()));
    let fresh = name || "A new workflow";
    for (let n = 2; taken.has(fresh.toLowerCase()) && n < 100; n++) fresh = `${(name || "A new workflow").slice(0, G.V2_LIMITS.name - 4)} ${n}`;
    const g: G.GraphWorkflow = { id: newWfId("wf"), name: fresh, on: false, live: null, draft: version, versions: [], ...cw, ...(mode ? { mode } : {}), notifyOnFail: raw.notifyOnFail !== false, createdAt: at, updatedAt: at };
    w.graphs.push(g);
    return { id: g.id, message: "Saved as a draft, and off. Make it live, then turn it on." };
  });
}

/**
 * Turn a starter template on in one tap: saved, made live and switched on. At the plan's live
 * workflows (Free: 1) nothing is saved and the limit is said, with the workflow that is on; with
 * `swap` that one is turned off first (the member's own choice, on the same screen).
 */
export async function start(token: string | null, raw: Record<string, unknown>, nowMs = Date.now()) {
  const m = await who(token);
  const s = await loadState();
  const { flows } = gatesOf(s, m, nowMs);
  const w = s.workflows?.[m.id];
  const swap = typeof raw.swap === "string" ? raw.swap : null;
  const others = graphsOf(w).filter((x) => x.g.on && x.g.live && x.g.id !== raw.id && x.g.id !== swap);
  if (others.length >= flows) throw new V2Problem(liveLimitWords(flows, others[0]?.g.name ?? null), 409, { code: "live_limit", limit: flows, other: others[0] ? { id: others[0].g.id, name: others[0].g.name } : null });
  // Check it before anything changes: a template that can't be saved changes nothing, the swap included.
  const at = new Date(nowMs).toISOString();
  if (!(typeof raw.id === "string" && raw.id)) {
    let probe: G.GraphVersion;
    try {
      probe = G.cleanVersion(raw.version, 1, at);
    } catch (e) {
      throw new V2Problem(e instanceof Error ? e.message : "That didn't save.");
    }
    const check = G.checkGraph(probe, gatesOf(s, m, nowMs).gates, (await import("./index")).pricesFor(s, m.id, nowMs), await switches(s, m.id), listsOf(s, m.id));
    if (!check.ok) throw new V2Problem(check.problems[0]);
  }
  if (swap) await setOn(token, swap, false);
  const id = typeof raw.id === "string" && raw.id ? raw.id : (await save(token, { ...raw, op: "save" }, nowMs)).id;
  const cur = ownGraph((await loadState()).workflows?.[m.id], id).g;
  if (cur.draft) await makeLive(token, id, nowMs);
  await setOn(token, id, true);
  return { id, message: `${cur.name} is on. Merlin watches for it now.` };
}

/** Make live: the draft runs from now on. Runs in flight finish on the version they started with. */
export async function makeLive(token: string | null, id: unknown, nowMs = Date.now()) {
  const m = await who(token);
  const s = await loadState();
  const { g } = ownGraph(s.workflows?.[m.id], id);
  if (!g.draft) throw new V2Problem("Nothing new to make live.");
  const { gates } = gatesOf(s, m, nowMs);
  const check = G.checkGraph(g.draft, gates, (await import("./index")).pricesFor(s, m.id, nowMs), await switches(s, m.id), listsOf(s, m.id));
  if (!check.ok) throw new V2Problem(check.problems[0]);
  const at = new Date(nowMs).toISOString();
  return T.mutate((d) => {
    const w = wfIn(d, m.id);
    const x = (w.graphs ??= []).find((y) => y.id === g.id);
    if (!x || !x.draft) throw new V2Problem(GONE, 404);
    if (x.live) x.versions = [x.live, ...x.versions].slice(0, G.V2_LIMITS.versions);
    // On, and now set off by something else: it starts watching for that now.
    if (x.on && (!x.live || G.triggerOf(x.live)?.type !== G.triggerOf(x.draft)?.type)) x.onAt = at;
    x.live = { ...x.draft, savedAt: at };
    x.draft = null;
    x.updatedAt = at;
    if (G.triggerOf(x.live)?.type === "trig.webhook" && !x.hook) x.hook = randomBytes(18).toString("base64url");
    return { id: x.id, message: x.on ? "Live. New runs use it now." : "Live. Turn it on to start." };
  });
}

export async function setOn(token: string | null, id: unknown, on: boolean) {
  const m = await who(token);
  const s = await loadState();
  const { g, stored } = ownGraph(s.workflows?.[m.id], id);
  if (on && !g.live) throw new V2Problem("Make it live first.");
  const at = new Date().toISOString();
  const { flows } = gatesOf(s, m, Date.now());
  return T.mutate((d) => {
    const w = wfIn(d, m.id);
    if (on && !g.on) {
      // The plan's live workflows (Free: 1), said at the moment the member turns one more on, with what they can do.
      const others = graphsOf(w).filter((x) => x.g.id !== g.id && x.g.on && x.g.live);
      if (others.length >= flows) throw new V2Problem(liveLimitWords(flows, others[0]?.g.name ?? null), 409, { code: "live_limit", limit: flows, other: others[0] ? { id: others[0].g.id, name: others[0].g.name } : null });
    }
    // Today's workflow not saved as a graph: its own switch, exactly as Alerts turns it.
    const x = stored ? w.graphs?.find((y) => y.id === g.id) : w.flows.find((y) => y.id === g.id);
    if (!x) throw new V2Problem(GONE, 404);
    if (on && !x.on) x.onAt = at;
    x.on = on;
    x.updatedAt = at;
    if (stored && on) (x as G.GraphWorkflow).fails = 0;
    return { id: g.id, message: onOffWords(g.name, on) };
  });
}

/** A node's switch, in the live version and the draft. Off: skipped, and what came in carries on (an off approval stops its path). */
export async function setNodeOn(token: string | null, id: unknown, node: unknown, on: boolean) {
  const m = await who(token);
  const s = await loadState();
  const { g } = ownGraph(s.workflows?.[m.id], id);
  const nid = String(node ?? "");
  if (![g.live, g.draft].some((v) => v?.nodes.some((n) => n.id === nid))) throw new V2Problem("That step isn't in this workflow anymore.");
  if ([g.live, g.draft].some((v) => v && G.triggerOf(v)?.id === nid)) throw new V2Problem("The trigger stays on. Turn the workflow off instead.");
  return T.mutate((d) => {
    const w = wfIn(d, m.id);
    w.graphs ??= [];
    let x = w.graphs.find((y) => y.id === g.id);
    if (!x) {
      x = structuredClone(g);
      w.graphs.push(x);
    }
    for (const v of [x.live, x.draft]) for (const n of v?.nodes ?? []) if (n.id === nid) n.on = on;
    x.updatedAt = new Date().toISOString();
    return { id: x.id, message: on ? "Step on." : "Step off: skipped, and what came in carries on." };
  });
}

/** A new name, and nothing else: the draft, the live version and the switch stay as they are (UX-8). */
export async function rename(token: string | null, id: unknown, raw: unknown) {
  const m = await who(token);
  const s = await loadState();
  const { g } = ownGraph(s.workflows?.[m.id], id);
  const name = String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, G.V2_LIMITS.name);
  if (!name) throw new V2Problem("Give it a name.");
  return T.mutate((d) => {
    const w = wfIn(d, m.id);
    if (graphsOf(w).some((x) => x.g.id !== g.id && x.g.name.toLowerCase() === name.toLowerCase())) throw new V2Problem("Another workflow has that name. Pick a different one.");
    const had = (w.graphs ?? []).find((x) => x.id === g.id);
    // Today's workflow, not saved as a graph yet: it becomes one, as it is, under its new name.
    if (had) Object.assign(had, { name, updatedAt: new Date().toISOString() });
    else (w.graphs ??= []).push({ ...g, name, updatedAt: new Date().toISOString() });
    return { message: `Renamed to ${name}.` };
  });
}

export async function remove(token: string | null, id: unknown) {
  const m = await who(token);
  const s = await loadState();
  const { g } = ownGraph(s.workflows?.[m.id], id);
  return T.mutate((d) => {
    const w = wfIn(d, m.id);
    w.graphs = (w.graphs ?? []).filter((x) => x.id !== g.id);
    w.flows = w.flows.filter((x) => x.id !== g.id);
    w.reminders = w.reminders.filter((r) => r.wf !== g.id);
    return { message: "Removed. Its runs stay in the log for 90 days, and what it spent stays in your credit history." };
  });
}

/* ---------- runs ---------- */

/** Which version a test ran, in the words the page says above the result. */
export const TEST_WHICH = {
  unsaved: "Testing your unsaved changes",
  unpublished: "Testing your changes, not published yet",
  draft: "Testing your draft, not live yet",
  live: "Testing the live version",
} as const;
export type TestWhich = keyof typeof TEST_WHICH;
const sameGraph = (a: Pick<G.GraphVersion, "nodes" | "edges">, b: Pick<G.GraphVersion, "nodes" | "edges"> | null) =>
  !!b && JSON.stringify({ n: a.nodes.map((x) => [x.id, x.type, x.name, x.on, x.settings, x.onError ?? "stop"]), e: a.edges.map((x) => [x.from, x.out, x.to]) }) === JSON.stringify({ n: b.nodes.map((x) => [x.id, x.type, x.name, x.on, x.settings, x.onError ?? "stop"]), e: b.edges.map((x) => [x.from, x.out, x.to]) });

export async function test(token: string | null, id: unknown, sample: unknown, origin?: string, screen?: unknown) {
  const m = await who(token);
  const s0 = await loadState();
  const { g: cur } = ownGraph(s0.workflows?.[m.id], id);
  // The version on the member's screen, unsaved changes included: a test runs what they see, checked the same way a save is.
  let ver: G.GraphVersion | null = null;
  if (screen && typeof screen === "object") {
    try {
      ver = G.cleanVersion(screen, (cur.draft ?? cur.live)?.v ?? 0, new Date().toISOString());
    } catch (e) {
      throw new V2Problem(e instanceof Error ? e.message : "That didn't test.");
    }
  }
  const saved = cur.draft ?? cur.live;
  const which: TestWhich = ver && !sameGraph(ver, saved) ? "unsaved" : cur.draft ? (cur.live ? "unpublished" : "draft") : "live";
  const r = (sample && typeof sample === "object" ? sample : {}) as { fields?: unknown; company?: unknown; line?: unknown };
  const fields: G.Fields = {};
  if (r.fields && typeof r.fields === "object")
    for (const [k, v] of Object.entries(r.fields as Record<string, unknown>).slice(0, 20)) {
      const key = G.fieldName(k);
      if (key) fields[key] = typeof v === "number" || typeof v === "boolean" ? v : String(v ?? "").slice(0, G.V2_LIMITS.field);
    }
  const run = await wrap(() => testRun(m.id, String(id ?? ""), { fields, company: typeof r.company === "string" ? r.company : null, line: typeof r.line === "string" ? r.line.slice(0, 200) : null }, origin, Date.now(), ver && which === "unsaved" ? ver : null));
  return { run, which, label: TEST_WHICH[which], version: ver && which === "unsaved" ? ver : saved, message: `${TEST_WHICH[which]}. Nothing was spent or sent.` };
}

export async function runs(token: string | null, id: unknown) {
  const m = await who(token);
  const s = await loadState();
  const { g } = ownGraph(s.workflows?.[m.id], id);
  const send = await import("../send");
  return {
    runs: (s.workflows?.[m.id]?.graphRuns ?? [])
      .filter((r) => r.wf === g.id)
      .map((r) => ({
        // Approved, but Google's permission to send isn't given: not sent yet.
        notSent: r.wait?.kind === "send" && !r.test && send.workflowNoteStatus(s, m.id, r.wait.outbox ?? "")?.status === "grant", id: r.id, at: r.at, test: r.test, status: r.status, line: r.line, quote: r.quote, estimate: r.estimate, spent: r.spent, waiting: r.wait?.kind ?? null, failedAt: r.failedAt ?? null, v: r.v, endedAt: r.endedAt ?? null, due: r.wait?.due ?? null, expires: r.wait && r.wait.expires < "9999" ? r.wait.expires : null, ask: r.wait?.credits ?? null })),
  };
}
export async function runOf(token: string | null, id: unknown, runId: unknown) {
  const m = await who(token);
  const s = await loadState();
  const { g } = ownGraph(s.workflows?.[m.id], id);
  const run = s.workflows?.[m.id]?.graphRuns?.find((r) => r.id === String(runId ?? "") && r.wf === g.id);
  if (!run) throw new V2Problem("That run is gone.", 404);
  // What the member reads: never the steps still to run as ids alone, never a webhook's secret.
  const { frontier: _f, visits: _v, ...view } = run; // eslint-disable-line @typescript-eslint/no-unused-vars
  // The run's own notes (Approve, then send): the exact recipient, subject and text while one waits, and where each stands.
  const send = await import("../send");
  const ver = [g.live, g.draft, ...g.versions].find((x) => x?.v === run.v) ?? g.live ?? g.draft;
  return { run: view, names: Object.fromEntries((ver?.nodes ?? []).map((n) => [n.id, n.name])), notes: run.test ? [] : send.workflowNotes(s, m.id, run.id), gmail: send.sendStateFor(s, m.id) };
}
const wrap = async <R>(work: () => Promise<R>): Promise<R> => {
  try {
    return await work();
  } catch (e) {
    if (e instanceof RunAnswer) throw new V2Problem(e.message);
    // lib/send's own refusals at the tap (the address, the daily cap, an expired note), in its plain words.
    if (e instanceof ActionError && e.message) throw new V2Problem(e.message);
    throw e;
  }
};
export async function retry(token: string | null, id: unknown, runId: unknown, origin?: string) {
  const m = await who(token);
  const s = await loadState();
  ownGraph(s.workflows?.[m.id], id);
  return { message: await wrap(() => retryRun(m.id, String(runId ?? ""), origin)) };
}
export async function answer(token: string | null, runId: unknown, yes: boolean, origin?: string, edit: { to?: unknown; subject?: unknown; body?: unknown; myself?: unknown } = {}) {
  const m = await who(token);
  const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : undefined);
  // The member's own edits at the tap: who it is to (only used when Merlin had no address), the subject, the text. lib/send checks them all.
  return wrap(() => answerRunFull(m.id, String(runId ?? ""), yes, origin, Date.now(), { to: str(edit.to, 320), subject: str(edit.subject, 400), body: str(edit.body, 20_000), myself: edit.myself === true }));
}
export async function runNow(token: string | null, id: unknown, origin?: string) {
  const m = await who(token);
  const s = await loadState();
  const { g } = ownGraph(s.workflows?.[m.id], id);
  if (g.live && G.triggerOf(g.live)?.type !== "trig.manual") throw new V2Problem("Run now is for a workflow that starts with Run now. Use Test to try this one.");
  const n = await wrap(() => fireOne(m.id, g.id, "manual", {}, origin));
  return { message: n ? "It ran. See it in Runs." : "It didn't run: it already ran 25 times today, or it is off." };
}

/** A sentence to a draft workflow (saved as a draft, off, nothing live). */
export async function describeFor(token: string | null, text: unknown, nowMs = Date.now()) {
  const m = await who(token);
  const t = String(text ?? "").replace(/\s+/g, " ").trim();
  if (t.length < 4) throw new V2Problem("Say what should happen, in a sentence.");
  const s = await loadState();
  const d = await describe(m.id, t, listsOf(s, m.id), nowMs);
  const { gates } = gatesOf(s, m, nowMs);
  const check = G.checkGraph({ ...d.version, v: 1 }, gates, (await import("./index")).pricesFor(s, m.id, nowMs), await switches(s, m.id), listsOf(s, m.id));
  return { name: d.name, version: d.version, via: d.via, notes: d.notes, check };
}

/* ---------- an incoming webhook ---------- */

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
/** POST ?hook=<workflow id>.<secret>: the workflow's own secret is the only key. Fields: up to 20 flat values. */
export async function hookCall(key: string, body: unknown): Promise<{ ok: boolean; message: string }> {
  const [id, secret] = String(key ?? "").split(".");
  if (!id || !secret) throw new V2Problem("Not found.", 404);
  const s = await loadState();
  for (const [memberId, w] of Object.entries(s.workflows ?? {})) {
    const g = w.graphs?.find((x) => x.id === id);
    if (!g) continue;
    if (!g.hook || !same(g.hook, secret) || s.closures?.[memberId]) break;
    if (!g.on || !g.live || G.triggerOf(g.live)?.type !== "trig.webhook") return { ok: false, message: "That workflow is off." };
    if (!v2Of(s, emailsFrom(await loadSeed(), s))(memberId)) return { ok: false, message: "That workflow is paused." };
    const fields: G.Fields = {};
    if (body && typeof body === "object" && !Array.isArray(body))
      for (const [k, v] of Object.entries(body as Record<string, unknown>).slice(0, 20)) {
        const kk = G.fieldName(k);
        if (kk && (typeof v === "string" || typeof v === "number" || typeof v === "boolean")) fields[kk] = typeof v === "string" ? v.replace(/\s+/g, " ").slice(0, G.V2_LIMITS.field) : v;
      }
    const n = await fireOne(memberId, id, "webhook", fields).catch(() => 0);
    return { ok: n > 0, message: n ? "Received." : "Not run: it ran 25 times today, or it is off." };
  }
  throw new V2Problem("Not found.", 404);
}
