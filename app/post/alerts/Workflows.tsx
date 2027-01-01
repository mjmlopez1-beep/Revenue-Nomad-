"use client";

/**
 * Workflows (Beta, Stage 7b, behind RN_WORKFLOWS): the Alerts page's Workflows tab, from the
 * Workflows tab of Alerts.dc.html. GET /api/table?workflows=1 (lib/workflows WorkflowsAnswer); every
 * change is a POST action "workflow.*". Off ({ on: false }): the tab says Coming soon · Beta, as before.
 *
 *   the table      each workflow in plain words, its steps with what each costs, runs and credits in 30
 *                  days, its last run, its switch, Edit, and Runs: each run with its time, what set it
 *                  off (a locked company described, never named), each step done, waiting or skipped,
 *                  and what it spent; a run waiting at its monthly limit says "Say yes · N credits"
 *   recipes        starter workflows; Use this opens the builder prefilled. Nothing is on until turned on
 *   the builder    When this happens, Watching, Then do this, What a run costs (each step's price and the
 *                  most a run can spend, before it is on), the monthly limit and the warning
 *   drafts         Messages shows the notes workflows drafted (WorkflowDrafts): drafts only, never sent
 *   a call ends    (RN_CALL_TRIGGERS) the call recorders connected, which calls, "only if we agreed to
 *                  send", the template for the proposal, the transcript for Claude; a run links what it built
 * No export anywhere: nothing here downloads.
 */
import { useCallback, useEffect, useState } from "react";
import { errorText, IconX, useToast } from "../../ui/shared";
import { openPlans } from "../Billing";
import { closeHidden } from "@/lib/billing/rules";
import {
  CALL_DEFAULT, DELIVERABLES, DELIVERABLE_WORDS, RECIPES, recipeOpen, stepSoon, triggerSoon, REMIND_DAYS, STEPS, STEP_ORDER, TRIGGERS, costWords, creditWords, runCeiling, sayFlow, sortSteps,
  type CallOptions, type Deliverable, type FlowRow, type RunRow, type WfDraft, type WfScope, type WfScopeKind, type WfStep, type WfStepKey, type WfTrigger, type WorkflowsAnswer, type WorkflowsView,
} from "@/lib/workflows/types";
import { whenWords } from "./model";
import { DESK_N, deskN, isDesk } from "@/lib/workflows/desk";
import { SortHeader, useSort, type SortCol, type Sorter } from "../../ui/sortable";
import { Lane, useOver } from "../../ui/instant";
import { save } from "../instantStores";
import { YesAgain } from "../YesAgain";
import { SendLaunch, draftKey } from "../send/Send";
import { useSend } from "../send/sendStore";
import "./alerts.css";

/* ---------- the server ---------- */

async function call<T>(url: string, body?: unknown): Promise<T | { error: string }> {
  try {
    const r = await fetch(url, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    return r.ok ? (j as T) : { error: errorText(r.status, (j as { error?: string }).error, "That didn't go through. Try again.") };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}
const isErr = (x: unknown): x is { error: string } => !!x && typeof x === "object" && "error" in x;

const flowLane = new Lane<WorkflowsAnswer>("flows", "A workflow's switch");
/** The Workflows tab's data and its one action call. */
export function useWorkflows() {
  const toast = useToast();
  const [held, setV] = useState<WorkflowsAnswer | null>(null);
  const v = useOver(flowLane, held);
  const load = useCallback(() => void flowLane.read(() => call<WorkflowsAnswer>("/api/table?workflows=1")).then((r) => !isErr(r) && setV(r)), []);
  useEffect(() => load(), [load]);
  const act = useCallback(
    async (action: Record<string, unknown>) => {
      // On or off shows at once and saves behind it (app/ui/instant.ts). Everything else waits for its answer.
      if (action.type === "workflow.on") {
        const id = String(action.id);
        const on = !!action.on;
        const t = await flowLane.tap({
          key: id,
          show: (x) => (x.on ? { ...x, flows: x.flows.map((f) => (f.id === id ? { ...f, on } : f)) } : x),
          save: (leaving) => save<{ workflows?: WorkflowsAnswer }>("/api/table", { action }, leaving, (j) => (j.workflows ? setV(j.workflows) : load())),
        });
        if (t.message && !t.overtaken) toast(t.message, !t.ok);
        return t.ok;
      }
      const r = await call<{ message?: string; workflows?: WorkflowsAnswer }>("/api/table", { action });
      if (isErr(r)) {
        toast(r.error, true);
        return false;
      }
      if (r.workflows) setV(r.workflows);
      else load();
      if (r.message) toast(r.message);
      return true;
    },
    [toast, load],
  );
  return { v, on: !!v && v.on, view: v && v.on ? (v as WorkflowsView) : null, load, act };
}

/* ---------- small parts ---------- */

const COST = (paid: boolean) => `wf-cost${paid ? "" : " free"}`;
const stepLabel = (st: WfStep) => (st.key === "remind" ? `Remind me in ${st.days ?? REMIND_DAYS.default} ${(st.days ?? 2) === 1 ? "day" : "days"}` : STEPS[st.key].name);
const scopeName = (sc: WfScope, lists: { id: string; name: string }[]) =>
  sc.kind === "list"
    ? `List: ${lists.find((l) => l.id === sc.list)?.name ?? "a list you removed"}`
    : sc.kind === "radar"
      ? "Your Crystal Ball"
      : sc.kind === "follows"
        ? "Companies you follow"
        : sc.kind === "contacts"
          ? "Your own contacts"
          : sc.kind === "calls"
            ? "Calls in your call recorder"
            : "Every proposal you send";
/** The plan a step needs beyond the member's, as the pill says it. */
const planOfStep = (k: WfStepKey) => (STEPS[k].proposals || (STEPS[k].close && !closeHidden()) ? "Ultra" : STEPS[k].close ? "Pro" : STEPS[k].paid || STEPS[k].pro ? "Pro" : null);

/** The header's pills: credits workflows spent in 30 days, runs waiting for a yes. */
export function WorkflowPills({ v, onWaiting, creditsHref }: { v: WorkflowsView; onWaiting: () => void; creditsHref: () => void }) {
  return (
    <>
      {v.waiting > 0 && (
        <button type="button" className="wf-pill" onClick={onWaiting}>
          <span className="wf-hot" aria-hidden />
          <strong>{v.waiting}</strong> {v.waiting === 1 ? "run waiting for your yes" : "runs waiting for your yes"}
        </button>
      )}
      <button type="button" className="wf-pill" onClick={creditsHref}>
        <strong>{v.spent30}</strong> credits spent by workflows in 30 days
      </button>
    </>
  );
}

/* ---------- the builder's state ---------- */

export interface WfBuild {
  id: string;
  name: string;
  trigger: WfTrigger;
  scope: WfScope;
  steps: WfStep[];
  cap: number | null;
  warn: number | null;
  call?: CallOptions;
  /** Deal desk: the trigger's threshold (days, times or hours). */
  n?: number;
}
export const fromRow = (f: FlowRow): WfBuild => ({ id: f.id, name: f.name, trigger: f.trigger, scope: f.scope, steps: f.steps, cap: f.cap, warn: f.warn, ...(f.call ? { call: f.call } : {}), ...(f.n ? { n: f.n } : {}) });
const defaultScope = (t: WfTrigger, v: WorkflowsView | null, kind?: WfScopeKind): WfScope => {
  const k = kind && TRIGGERS[t].scopes.includes(kind) ? kind : TRIGGERS[t].scopes[0];
  return k === "list" ? { kind: "list", list: v?.lists[0]?.id ?? "" } : { kind: k };
};
export const fromRecipe = (key: string, v: WorkflowsView | null): WfBuild => {
  const r = RECIPES.find((x) => x.key === key) ?? RECIPES[0];
  return { id: "", name: "", trigger: r.trigger, scope: defaultScope(r.trigger, v, r.scope), steps: r.steps, cap: null, warn: null, ...(r.call ? { call: r.call } : {}) };
};
export const blankBuild = (v: WorkflowsView | null): WfBuild => fromRecipe("seat-pipe-way", v);

/* ---------- the tab ---------- */

export function WorkflowsTab({
  v,
  act,
  open,
  setOpen,
  onBuild,
  openCompany,
}: {
  v: WorkflowsView;
  act: (a: Record<string, unknown>) => Promise<boolean>;
  /** The workflow whose runs are open. */
  open: string | null;
  setOpen: (id: string | null) => void;
  onBuild: (b: WfBuild) => void;
  openCompany: (pub: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  // Click a header to sort the workflows by it, both ways.
  const wfSort = useSort(v.flows, WF_SORT, { storageKey: "workflows" });
  const run = async (a: Record<string, unknown>) => {
    setBusy(true);
    try {
      await act(a);
    } finally {
      setBusy(false);
    }
  };
  const nowMs = Date.now();
  const first = !v.flows.length;
  const nOn = v.flows.filter((f) => f.on).length;
  const spentAll = v.flows.reduce((n, f) => n + f.spent30, 0);
  const runs30 = v.flows.reduce((n, f) => n + f.runs30, 0);
  const lastAt = v.flows.map((f) => f.last).filter(Boolean).sort().pop() ?? null;
  const used = new Set(v.flows.map((f) => `${f.trigger}|${f.steps.map((s) => s.key).join(",")}`));
  const recipes = RECIPES.filter((r) => !used.has(`${r.trigger}|${sortSteps(r.steps).map((s) => s.key).join(",")}`) && (v.funding || !TRIGGERS[r.trigger].funding) && (!!v.calls || !TRIGGERS[r.trigger].calls) && (!!v.signals || !TRIGGERS[r.trigger].signals) && recipeOpen(r, v.plan.soon));
  const gallery = (
    <section className="al-gallery wf-gallery" aria-labelledby="wf-gal-h">
      <div className="al-gallery-head">
        <h2 id="wf-gal-h">{first ? "Start with a recipe" : "More recipes"}</h2>
        <span>Each says what it does and what a run costs. Nothing is on until you turn it on.</span>
      </div>
      <div className="al-cards">
        {recipes.map((r) => {
          const ceiling = runCeiling(r.steps, { kind: r.scope }, v.prices).total;
          const plan = TRIGGERS[r.trigger].plan ?? (r.steps.some((s) => planOfStep(s.key) === "Ultra") ? "Ultra" : r.steps.some((s) => planOfStep(s.key) === "Pro") ? "Pro" : null);
          const held = plan === "Ultra" ? !v.plan.proposals : plan === "Pro" ? !v.plan.paid : false;
          const say = r.title ?? sayFlow({ trigger: r.trigger, scope: { kind: r.scope }, steps: r.steps, call: r.call });
          return (
            <div key={r.key} className="al-card">
              <strong>{say}</strong>
              {r.trigger === "call" && <span className="al-sub wrap wf-card-sub">{r.steps.map((x) => STEPS[x.key].sub).join(" ")}</span>}
              <span className="al-card-foot">
                <span className="al-pill">WORKFLOW</span>
                {/* One plan label a card (features audit F37): the plan it needs while it is held, else what a run costs. Never "Free" and "Pro" at once. */}
                {plan && held ? <span className="al-gate">{plan}</span> : <span className={`al-cost${ceiling ? "" : " free"}`}>{costWords(ceiling)}</span>}
                <button type="button" className="btn btn-sm btn-outline al-use" aria-label={`Use this recipe: ${say}`} onClick={() => (held ? openPlans(plansFor(plan)) : onBuild(fromRecipe(r.key, v)))}>
                  Use this
                </button>
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
  return (
    <>
      <YesAgain has={v.flows.length > 0} />
      {!!v.paused?.length && (
        <section className="al-soon wf-paused" aria-label="Paused workflows">
          <h2>{v.paused.length === 1 ? "1 workflow from the new design is paused" : `${v.paused.length} workflows from the new design are paused`}</h2>
          <p>
            {v.paused.join(", ")}. {v.paused.length === 1 ? "It is" : "They are"} kept as you left {v.paused.length === 1 ? "it" : "them"}, but nothing runs or spends while you use the current design. Switch back to the new design from your menu and {v.paused.length === 1 ? "it carries" : "they carry"} on where {v.paused.length === 1 ? "it" : "they"} stopped.
          </p>
        </section>
      )}
      {first && gallery}
      <section aria-label="Workflows" className="wf-wrap">
        <div role="table" aria-label="Workflows" className="wf-table">
          <div role="row" className="wf-row wf-head">
            <Head s={wfSort} k="say" name="Workflow, in plain words" fill={first ? "None yet" : `${v.flows.length} ${v.flows.length === 1 ? "workflow" : "workflows"}`} />
            <Head s={wfSort} k="runs" name="Runs" fill={runs30 ? `${runs30} in 30 days` : "None yet"} />
            <Head s={wfSort} k="credits" name="Credits" fill={spentAll ? `${spentAll} spent` : "None spent"} />
            <Head s={wfSort} k="last" name="Last run" fill={lastAt ? whenWords(lastAt, nowMs) : "None yet"} />
            <Head s={wfSort} k="on" name="On" fill={`${nOn} of ${v.flows.length}`} />
            <span role="columnheader" className="al-h" />
          </div>
          {first && (
            <div role="row" className="wf-row wf-empty">
              <span role="cell">No workflow yet. Pick a recipe above, or New workflow. A workflow only spends credits on a step that shows a price, and you can set a monthly limit.</span>
            </div>
          )}
          {wfSort.rows.map((f) => (
            <FlowRowView key={f.id} f={f} v={v} busy={busy} open={open === f.id} toggle={() => setOpen(open === f.id ? null : f.id)} onEdit={() => onBuild(fromRow(f))} act={run} openCompany={openCompany} nowMs={nowMs} />
          ))}
        </div>
      </section>
      {!first && recipes.length > 0 && gallery}
    </>
  );
}

function Head({ name, fill, s, k }: { name: string; fill: string; s?: Sorter<FlowRow> | null; k?: string }) {
  return (
    <SortHeader as="span" s={s} k={k ?? name} className="al-h" extra={<span className="al-h-f">{fill}</span>}>
      <span className="al-h-n">{name}</span>
    </SortHeader>
  );
}

/** The workflows' columns as their headers sort them. */
const WF_SORT: SortCol<FlowRow>[] = [
  { key: "say", label: "Workflow", get: (f) => f.say },
  { key: "runs", label: "Runs", kind: "number", get: (f) => f.runs30 },
  { key: "credits", label: "Credits", kind: "number", get: (f) => f.spent30 },
  { key: "last", label: "Last run", kind: "date", get: (f) => f.last },
  { key: "on", label: "On", kind: "number", get: (f) => (f.on ? 1 : 0) },
];

function FlowRowView({ f, v, busy, open, toggle, onEdit, act, openCompany, nowMs }: { f: FlowRow; v: WorkflowsView; busy: boolean; open: boolean; toggle: () => void; onEdit: () => void; act: (a: Record<string, unknown>) => Promise<void>; openCompany: (pub: string) => void; nowMs: number }) {
  const ceil = runCeiling(f.steps, f.scope, v.prices);
  const runs = v.runs.filter((r) => r.wf === f.id);
  const held = f.holds.trigger ?? Object.values(f.holds.steps)[0] ?? null;
  return (
    <>
      <div role="row" className={`wf-row${f.on ? "" : " off"}`}>
        <span role="cell" className="wf-c-name">
          <span className="wf-say">
            <strong>{f.say}</strong>
            {f.waiting > 0 && <span className="al-tag wf-wait">{f.waiting} waiting</span>}
            {held && <span className="al-gate">{held}</span>}
          </span>
          <span className="al-sub">
            {scopeName(f.scope, v.lists)}
            {f.cap !== null ? ` · Stops at ${creditWords(f.cap)} a month` : ""}
            {f.warn !== null ? ` · Tells you past ${creditWords(f.warn)}` : ""}
          </span>
          <span className="wf-steps">
            {sortSteps(f.steps).map((s) => (
              <span key={s.key} className={COST(STEPS[s.key].paid && (ceil.per[s.key] ?? 0) > 0)}>
                {stepLabel(s)}
                {STEPS[s.key].paid && (ceil.per[s.key] ?? 0) > 0 ? ` · up to ${ceil.per[s.key]}` : ""}
              </span>
            ))}
          </span>
        </span>
        <span role="cell" className="wf-c-n">
          <span>{f.runs30 ? `${f.runs30} ${f.runs30 === 1 ? "run" : "runs"}` : "None"}</span>
          <span className="al-sub">in the last 30 days</span>
        </span>
        <span role="cell" className="wf-c-n">
          <span>{f.spent30 ? creditWords(f.spent30) : "None"}</span>
          <span className="al-sub">{ceil.total ? `up to ${ceil.total} a run` : "every step is free"}</span>
        </span>
        <span role="cell" className="wf-c-n">
          <span>{f.last ? whenWords(f.last, nowMs) : "Not yet"}</span>
          <span className="al-sub">{f.spentMonth ? `${creditWords(f.spentMonth)} this month` : "Nothing spent this month"}</span>
        </span>
        <span role="cell" className="wf-c-on">
          <button type="button" role="switch" aria-checked={f.on} aria-label={`${f.on ? "Turn off" : "Turn on"} the workflow: ${f.say}`} className={`al-switch${f.on ? " on" : ""}`} onClick={() => void act({ type: "workflow.on", id: f.id, on: !f.on })}>
            <span className="al-switch-track" aria-hidden>
              <span className="al-switch-knob" />
            </span>
            <span className="al-switch-l">{f.on ? "On" : "Off"}</span>
          </button>
        </span>
        <span role="cell" className="wf-c-acts">
          <button type="button" className="btn btn-sm wf-edit" aria-label={`Edit the workflow: ${f.say}`} onClick={onEdit}>
            Edit
          </button>
          <button type="button" className="btn btn-sm wf-edit" aria-expanded={open} aria-label={`Run history for: ${f.say}`} onClick={toggle}>
            Runs
          </button>
        </span>
      </div>
      {open && (
        <div role="row" className="wf-hist-row">
          <div role="cell" className="wf-hist">
            <span className="al-kicker">{runs.length ? `RUN HISTORY${runs.length >= 60 ? " · LATEST 60" : ""}` : "RUN HISTORY"}</span>
            {runs.length ? runs.map((r) => <RunLine key={r.id} r={r} busy={busy} act={act} openCompany={openCompany} nowMs={nowMs} />) : <span className="wf-none">No runs yet. The first one shows here with what it did, what it found and what it cost.</span>}
          </div>
        </div>
      )}
    </>
  );
}

const STATUS_WORDS = { done: "Done", waiting: "Waiting", skipped: "Skipped" } as const;

export function RunLine({ r, busy, act, openCompany, nowMs }: { r: RunRow; busy: boolean; act: (a: Record<string, unknown>) => Promise<void>; openCompany: (pub: string) => void; nowMs: number }) {
  const wait = !!r.ask && !r.ask.answer;
  return (
    <div className={`wf-run${wait ? " wait" : ""}`}>
      <span className="wf-run-when">{whenWords(r.at, nowMs)}</span>
      <span className="wf-run-main">
        {r.company ? (
          <button type="button" className="wf-run-line" onClick={() => openCompany(r.company!)}>
            {r.line}
          </button>
        ) : (
          <span className="wf-run-line plain">{r.line}</span>
        )}
        <span className="wf-run-steps">
          {r.steps.map((s) => (
            <span key={s.key} className={`wf-st ${s.status}`} title={s.note}>
              <span className="sr-only">{STATUS_WORDS[s.status]}: </span>
              {STEPS[s.key].name}
              {s.credits ? ` · ${creditWords(s.credits)}` : ""}
            </span>
          ))}
        </span>
        <span className="wf-run-notes">{r.steps.filter((s) => s.note).map((s) => s.note).filter((x, i, a) => a.indexOf(x) === i).slice(0, 3).join(" ")}</span>
        {r.built && (r.built.proposal || r.built.sow || r.built.followup || r.built.deck || r.built.claude) && (
          <span className="wf-run-built">
            {r.built.proposal && <a href={`/?p=proposals&pr=${encodeURIComponent(r.built.proposal)}`}>Open the proposal draft</a>}
            {r.built.sow && <a href={`/?p=proposals&pr=${encodeURIComponent(r.built.sow)}`}>Open the SOW draft</a>}
            {(r.built.followup || r.built.deck) && <a href="/?p=messages">{r.built.followup && r.built.deck ? "The follow-up email and deck outline" : r.built.followup ? "The follow-up email" : "The deck outline"}, in Messages</a>}
            {r.built.claude && (
              <a href={r.built.claude} target="_blank" rel="noopener noreferrer">
                Open in Claude
              </a>
            )}
          </span>
        )}
      </span>
      <span className="wf-run-cr">{r.spent ? creditWords(r.spent) : wait ? "Nothing yet" : "No credits"}</span>
      <span className="wf-run-act">
        {wait ? (
          <>
            <button type="button" className="btn btn-sm btn-pine" disabled={busy} onClick={() => void act({ type: "workflow.approve", run: r.id, yes: true })}>
              Say yes · {creditWords(r.ask!.credits)}
            </button>
            <button type="button" className="btn btn-sm wf-edit" disabled={busy} onClick={() => void act({ type: "workflow.approve", run: r.id, yes: false })}>
              No
            </button>
          </>
        ) : (
          <span className={`wf-st ${r.ask?.answer === "no" ? "skipped" : r.steps.some((s) => s.status === "skipped") && !r.steps.some((s) => s.status === "done") ? "skipped" : "done"}`}>
            {r.ask?.answer === "yes" ? "You said yes" : r.ask?.answer === "no" ? "You said no" : r.steps.some((s) => s.status === "done") ? "Ran" : "Nothing to do"}
          </span>
        )}
      </span>
    </div>
  );
}

/* ---------- the builder ---------- */

const CAPS: (number | null)[] = [null, 10, 25, 50];
const WARNS: (number | null)[] = [null, 5, 10, 20];

/**
 * The Plans dialog a held recipe, trigger or step opens, with the reason that fits what holds it: a Close one
 * (proposals and the Evidence Bank are on Close) opens Close's, a Pro one opens Pro's.
 */
export const plansFor = (held: string | null | undefined): "proposals" | "radar" => (held === "Ultra" ? "proposals" : "radar");

export function WorkflowBuilder({ b, set, v, busy, onClose, onSave, onRemove }: { b: WfBuild; set: (b: WfBuild) => void; v: WorkflowsView; busy: boolean; onClose: () => void; onSave: () => void; onRemove: () => void }) {
  // Remove asks first, right where it was tapped: one tap never deletes a workflow.
  const [removing, setRemoving] = useState(false);
  const info = TRIGGERS[b.trigger];
  const listName = b.scope.kind === "list" ? v.lists.find((l) => l.id === b.scope.list)?.name ?? null : null;
  // A step that needs something "Coming soon" for the member (lib/soon.ts) isn't offered.
  const fits = STEP_ORDER.filter((k) => STEPS[k].fits.includes(b.trigger) && !stepSoon(k, v.plan.soon));
  const has = (k: WfStepKey) => b.steps.some((s) => s.key === k);
  const ceil = runCeiling(b.steps, b.scope, v.prices);
  const stepHeld = (k: WfStepKey) => (STEPS[k].close && !v.plan.evidence ? (closeHidden() ? "Pro" : "Ultra") : STEPS[k].proposals && !v.plan.proposals ? "Ultra" : (STEPS[k].paid || STEPS[k].pro) && !v.plan.paid ? "Pro" : null);
  const call = b.call ?? CALL_DEFAULT;
  const setCall = (c: Partial<CallOptions>) => set({ ...b, call: { ...call, ...c } });
  const trigHeld = (t: WfTrigger) => (TRIGGERS[t].plan === "Ultra" && !v.plan.proposals ? "Ultra" : null);
  const pick = (t: WfTrigger) => {
    if (trigHeld(t)) return openPlans(plansFor(trigHeld(t)));
    const keep = b.steps.filter((s) => STEPS[s.key].fits.includes(t));
    const first: WfStep = t === "call" ? { key: v.plan.proposals && !v.plan.soon?.proposals ? "proposal" : v.plan.paid ? "followup" : "remind", ...(v.plan.paid ? {} : { days: REMIND_DAYS.default }) } : { key: "tell" };
    const dn = isDesk(t) ? DESK_N[t] : null;
    set({ ...b, trigger: t, scope: TRIGGERS[t].scopes.includes(b.scope.kind) ? b.scope : defaultScope(t, v), steps: keep.length ? keep : [first], ...(t === "call" ? { call: b.call ?? CALL_DEFAULT } : {}), n: dn ? dn.d : undefined });
  };
  const flip = (k: WfStepKey) => {
    if (stepHeld(k)) return openPlans(plansFor(stepHeld(k)));
    set({ ...b, steps: has(k) ? b.steps.filter((s) => s.key !== k) : sortSteps([...b.steps, k === "remind" ? { key: k, days: REMIND_DAYS.default } : { key: k }]) });
  };
  const days = b.steps.find((s) => s.key === "remind")?.days ?? REMIND_DAYS.default;
  const lines: string[] = [];
  if (has("open") || has("dm") || has("draft")) {
    lines.push(
      b.scope.kind === "radar" && v.prices.ballFree
        ? "A company in your Crystal Ball opens free on your plan."
        : v.prices.opensLeft > 0
          ? `Opening a company is free on your plan, ${v.prices.opensLeft} left today. After that it is ${creditWords(v.prices.companyFull)}, so most runs cost less than this.`
          : `Opening a locked company is ${creditWords(v.prices.companyFull)}. A company already open to you costs nothing.`,
    );
  }
  if (has("dm")) lines.push(`Who decides: ${creditWords(v.prices.person)} for their name and title. Nothing when nobody is on file, or you have them already.`);
  if (has("draft")) lines.push("A note is a template in your voice: no credits. It waits in Messages until you send it.");
  if (b.trigger === "call")
    lines.push(
      v.calls?.ai
        ? "No credits. Merlin reads the call and writes the drafts. A new proposal uses one of your proposals. The transcript is read for the run and never kept."
        : "No credits. Merlin's own rules read the call and fill your template. The transcript is read for the run and never kept.",
    );
  lines.push(ceil.total ? `Each run is quoted just before it spends, and spends exactly that. Merlin's daily limits still apply. You have ${creditWords(v.credits)}.` : "Every step here is free.");
  const say = sayFlow({ ...b, call: b.trigger === "call" ? call : null }, listName);
  const ready = b.steps.length > 0 && (b.scope.kind !== "list" || !!b.scope.list) && !trigHeld(b.trigger) && !b.steps.some((s) => stepHeld(s.key)) && !(info.funding && !v.funding) && !(info.calls && !v.calls);
  const recorders = v.calls?.recorders ?? [];
  const linked = recorders.filter((r) => r.connected);
  return (
    <aside id="wf-builder" className="al-b" aria-label="Workflow builder">
      <div className="al-b-top">
        <div>
          <span className="al-kicker">{b.id ? "EDIT" : "NEW"} · WORKFLOW · BETA</span>
          <strong>When this, then that</strong>
        </div>
        <button type="button" className="al-b-x" aria-label="Close the builder" onClick={onClose}>
          <IconX size={18} />
        </button>
      </div>
      <div className="al-b-sec">
        <span id="wf-b-w" className="al-b-h">
          1. When this happens
        </span>
        <div role="radiogroup" aria-labelledby="wf-b-w" className="al-b-tiles">
          {(Object.keys(TRIGGERS) as WfTrigger[])
            .filter((t) => (v.funding || !TRIGGERS[t].funding) && (!!v.calls || !TRIGGERS[t].calls) && (!!v.signals || !TRIGGERS[t].signals) && (!!v.desk || !TRIGGERS[t].desk) && !triggerSoon(t, v.plan.soon))
            .map((t) => {
              const held = trigHeld(t);
              return (
                <button key={t} type="button" role="radio" aria-checked={b.trigger === t} className={`al-tile${b.trigger === t ? " on" : ""}`} onClick={() => pick(t)}>
                  <span>{TRIGGERS[t].name}</span>
                  {held && <span className="al-gate">{held}</span>}
                </button>
              );
            })}
        </div>
        <span className="al-sub">{info.detail}</span>
      </div>
      <div className="al-b-sec">
        <span id="wf-b-l" className="al-b-h">
          2. Watching
        </span>
        {b.trigger === "call" ? (
          <div className="wf-call">
            <span className="al-sub wrap">
              {linked.length
                ? `Calls in ${linked.map((r) => r.name).join(" and ")}. Merlin looks every minute and matches the company by the email of who was on the call.`
                : `Connect ${recorders.map((r) => r.name).join(" or ") || "a call recorder"} in Settings, Connections. Until then nothing sets this off.`}
            </span>
            <div role="radiogroup" aria-label="Which calls" className="wf-chips">
              <span>Which calls</span>
              {[true, false].map((sales) => (
                <button key={String(sales)} type="button" role="radio" aria-checked={call.sales === sales} className={`al-chip${call.sales === sales ? " on" : ""}`} onClick={() => setCall({ sales })}>
                  {sales ? "Sales and discovery calls" : "Any call with a company"}
                </button>
              ))}
            </div>
            <div role="group" aria-label="Only if we agreed to send" className="wf-chips">
              <span>Only if we agreed to send</span>
              {DELIVERABLES.map((d: Deliverable) => {
                const on = call.agreed.includes(d);
                return (
                  <button key={d} type="button" role="checkbox" aria-checked={on} className={`al-chip${on ? " on" : ""}`} onClick={() => setCall({ agreed: on ? call.agreed.filter((x) => x !== d) : [...call.agreed, d] })}>
                    {DELIVERABLE_WORDS[d].short}
                  </button>
                );
              })}
            </div>
            <span className="al-sub wrap">{call.agreed.length ? "Merlin reads the call for what you said you'd send. If none of these was agreed, the run says so and builds nothing." : "None ticked: it builds after every call that matches."}</span>
          </div>
        ) : info.scopes.length === 1 && info.scopes[0] !== "list" ? (
          <>
            <span className="al-sub">{info.scopes[0] === "contacts" ? (v.sources ? "Your own contacts: your LinkedIn file, contacts file and Google. They stay yours." : "Your own contacts, once you bring them in on Warm paths.") : info.desk ? "Every proposal you share from Proposals. Your own visits and previews never count." : "Every proposal and contract you send."}</span>
            {isDesk(b.trigger) && DESK_N[b.trigger] ? (
              <label className="wf-chips">
                <span>{DESK_N[b.trigger]!.unit === "days" ? "Days after you share it" : DESK_N[b.trigger]!.unit === "hours" ? "Hours after the form opens" : b.trigger === "pricing" ? "Times back on the pricing" : "Times opened"}</span>
                <input className="input" type="number" min={DESK_N[b.trigger]!.min} max={DESK_N[b.trigger]!.max} value={deskN(b.trigger, b.n)} onChange={(e) => set({ ...b, n: Number(e.target.value) })} style={{ width: 80 }} />
              </label>
            ) : null}
          </>
        ) : (
          <div role="radiogroup" aria-labelledby="wf-b-l" className="al-b-list">
            {info.scopes.includes("list") &&
              v.lists.map((l) => {
                const on = b.scope.kind === "list" && b.scope.list === l.id;
                return (
                  <button key={l.id} type="button" role="radio" aria-checked={on} className={`al-tile${on ? " on" : ""}`} onClick={() => set({ ...b, scope: { kind: "list", list: l.id } })}>
                    <span className={`al-dot${on ? " on" : ""}`} aria-hidden />
                    <span>{l.name}</span>
                    <span className="al-sub">List</span>
                  </button>
                );
              })}
            {(["radar", "follows"] as WfScopeKind[])
              .filter((k) => info.scopes.includes(k))
              .map((k) => {
                const on = b.scope.kind === k;
                return (
                  <button key={k} type="button" role="radio" aria-checked={on} className={`al-tile${on ? " on" : ""}`} onClick={() => set({ ...b, scope: { kind: k } })}>
                    <span className={`al-dot${on ? " on" : ""}`} aria-hidden />
                    <span>{k === "radar" ? "Your Crystal Ball" : "Companies you follow"}</span>
                  </button>
                );
              })}
            {info.scopes.includes("list") && !v.lists.length && <span className="al-sub wrap">Save a list on Companies, People or Seats to watch it here.</span>}
          </div>
        )}
      </div>
      <div className="al-b-sec">
        <span className="al-b-h">3. Then do this</span>
        {fits.map((k) => {
          const on = has(k);
          const held = stepHeld(k);
          const per = ceil.per[k];
          const companyFree = (b.scope.kind === "radar" && v.prices.ballFree) || v.prices.opensLeft > 0;
          const companyWords = companyFree ? "the company opens free" : `${creditWords(v.prices.companyFull)} to open a locked company`;
          const price = held
            ? null
            : !STEPS[k].paid
              ? "Free"
              : on && per !== undefined
                ? per
                  ? `Up to ${creditWords(per)} a run`
                  : "Free on your plan"
                : k === "dm"
                  ? `${creditWords(v.prices.person)}, and ${companyWords}`
                  : k === "draft"
                    ? `No credits for the note; ${companyWords}`
                    : companyFree
                      ? "Free on your plan"
                      : `${creditWords(v.prices.companyFull)} when locked`;
          return (
            <div key={k} className="wf-b-step">
              <button type="button" role="checkbox" aria-checked={on} className={`wf-check-row${on ? " on" : ""}`} onClick={() => flip(k)}>
                <span className={`al-check${on ? " on" : ""}`} aria-hidden>
                  {on && (
                    <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  )}
                </span>
                <span className="wf-b-step-t">
                  <span>{STEPS[k].name}</span>
                  <span className="al-sub wrap">{(held && STEPS[k].subHeld) || STEPS[k].sub}</span>
                  <span className="wf-b-price">{held ? <span className="al-gate">{held}</span> : <span className={COST(STEPS[k].paid && !!per)}>{price}</span>}</span>
                </span>
              </button>
              {k === "proposal" && on && !held && v.calls && (
                <label className="wf-days wf-tpl">
                  Template
                  <select className="input" value={call.template ?? ""} onChange={(e) => setCall({ template: e.target.value || null })}>
                    <option value="">The closest one to the call</option>
                    {v.calls.templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.mine ? `Yours: ${t.title}` : t.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {k === "claude" && on && !held && (
                <button type="button" role="checkbox" aria-checked={call.transcript} className={`wf-check-row wf-sub-check${call.transcript ? " on" : ""}`} onClick={() => setCall({ transcript: !call.transcript })}>
                  <span className={`al-check${call.transcript ? " on" : ""}`} aria-hidden>
                    {call.transcript && (
                      <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12.5l4.5 4.5L19 7.5" />
                      </svg>
                    )}
                  </span>
                  <span className="wf-b-step-t">
                    <span>Include the transcript</span>
                    <span className="al-sub wrap">Claude reads it from your recorder when it asks. Merlin never keeps it. Off: the summary and what was agreed only.</span>
                  </span>
                </button>
              )}
              {k === "remind" && on && (
                <label className="wf-days">
                  In
                  <select className="input" value={days} onChange={(e) => set({ ...b, steps: b.steps.map((s) => (s.key === "remind" ? { ...s, days: Number(e.target.value) } : s)) })}>
                    {[1, 2, 3, 5, 7, 14, 30].map((d) => (
                      <option key={d} value={d}>
                        {d} {d === 1 ? "day" : "days"}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          );
        })}
      </div>
      <div className="al-b-cost">
        <span className="al-kicker">WHAT A RUN COSTS</span>
        <strong>{ceil.total ? costWords(ceil.total) : "Every step is free."}</strong>
        {lines.map((l) => (
          <span key={l}>{l}</span>
        ))}
      </div>
      {ceil.total > 0 && (
        <div className="al-b-sec">
          <span className="al-b-h">4. Credits</span>
          <span className="al-sub wrap">It spends on its own. Set a monthly limit and it stops there and asks you in the bell: Say yes, and the run goes on.</span>
          <div role="radiogroup" aria-label="Monthly limit" className="wf-chips">
            <span>Up to</span>
            {CAPS.map((c) => (
              <button key={String(c)} type="button" role="radio" aria-checked={b.cap === c} className={`al-chip${b.cap === c ? " on" : ""}`} onClick={() => set({ ...b, cap: c, warn: c !== null && b.warn !== null && b.warn >= c ? null : b.warn })}>
                {c === null ? "No limit" : c}
              </button>
            ))}
            <span>credits a month</span>
          </div>
          <div role="radiogroup" aria-label="Warning" className="wf-chips">
            <span>Tell me before it passes</span>
            {WARNS.map((w) => {
              const bad = w !== null && b.cap !== null && w >= b.cap;
              return (
                <button key={String(w)} type="button" role="radio" aria-checked={b.warn === w} disabled={bad} className={`al-chip${b.warn === w ? " on" : ""}`} onClick={() => set({ ...b, warn: w })}>
                  {w === null ? "Off" : w}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="al-b-foot">
        <strong>{say}</strong>
        <div className="al-b-go">
          <span className="al-sub">{ready ? (ceil.total ? `${costWords(ceil.total)}. Turn it off any time.` : b.trigger === "call" ? "Uses no credits and sends the client nothing." : "Free. You can turn it off any time.") : info.funding && !v.funding ? "Funding filings aren't switched on yet." : "Pick what it watches and one thing to do."}</span>
          {b.id && !removing && (
            <button type="button" className="btn btn-sm wf-edit" disabled={busy} onClick={() => setRemoving(true)}>
              Remove
            </button>
          )}
          {b.id && removing && (
            <span className="wf-remove-ask" role="group" aria-label="Please confirm" data-remove-ask>
              <span className="al-sub">Remove this workflow? It stops for good. Its runs stay in the log for 90 days.</span>
              <button type="button" className="btn btn-sm wf-edit" disabled={busy} aria-busy={busy} onClick={onRemove}>
                Remove it
              </button>
              <button type="button" className="btn btn-sm" autoFocus disabled={busy} onClick={() => setRemoving(false)}>
                Keep it
              </button>
            </span>
          )}
          <button type="button" className="btn btn-pine" disabled={busy || !ready} onClick={onSave}>
            {b.id ? "Save" : "Turn it on"}
          </button>
        </div>
      </div>
    </aside>
  );
}

/* ---------- Messages: the notes workflows drafted ---------- */

/** In Messages, above the conversations: the notes workflows drafted. Drafts only: Copy, and Remove. Nothing here sends. */
export function WorkflowDrafts({ openCompany }: { openCompany: (pub: string) => void }) {
  const toast = useToast();
  const [list, setList] = useState<(WfDraft & { name: string })[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  // Approve and send (lib/send, RN_SEND): a workflow's draft goes from the member's Gmail only on their tap.
  const send = useSend();
  const sentKeys = new Set((send.view?.items ?? []).filter((x) => x.status !== "cancelled" && x.status !== "draft" && x.status !== "failed").map((x) => x.key.split(":").slice(0, 2).join(":")));
  useEffect(() => {
    void call<{ drafts?: (WfDraft & { name: string })[] }>("/api/table?workflows=drafts").then((r) => !isErr(r) && setList(r.drafts ?? null));
  }, []);
  if (!list?.length) return null;
  const copy = async (d: WfDraft) => {
    try {
      await navigator.clipboard.writeText(`${d.subject}\n\n${d.body}`);
      toast("Copied. Paste it where you write to them.");
    } catch {
      toast("Your browser didn't let Merlin copy. Select the text and copy it.", true);
    }
  };
  const remove = async (id: string) => {
    const r = await call<unknown>("/api/table", { action: { type: "workflow.draftRemove", id } });
    if (isErr(r)) return toast(r.error, true);
    setList((x) => (x ?? []).filter((d) => d.id !== id));
  };
  return (
    <section className="wf-drafts" aria-label="Drafts from your workflows">
      <div className="wf-drafts-h">
        <strong>Drafts from your workflows</strong>
        <span className="al-sub">{send.on && send.view?.granted ? "Nothing goes until you approve it. It sends from your own Gmail." : send.on ? "Nothing goes until you approve it. Connect your Gmail to send from here, or copy one and send it yourself." : "Never sent. Copy one to use it."}</span>
      </div>
      <ul>
        {list.slice(0, 5).map((d) => (
          <li key={d.id}>
            <button type="button" className="wf-draft" aria-expanded={open === d.id} onClick={() => setOpen(open === d.id ? null : d.id)}>
              <span className="wf-draft-s">{d.subject}</span>
              <span className="al-sub">
                {d.kind === "followup" ? "Follow-up email · " : d.kind === "deck" ? "Deck outline · " : ""}
                {d.companyName} · <span className="ms2-tag">{sentKeys.has(`wf:${d.id}`) ? "Approved" : "Draft"}</span>
              </span>
            </button>
            {open === d.id && (
              <div className="wf-draft-body">
                <pre>{d.body}</pre>
                <span className="wf-draft-acts">
                  {!sentKeys.has(`wf:${d.id}`) && (
                    <SendLaunch
                      className="btn btn-sm btn-pine"
                      d={() => ({ key: draftKey(`wf:${d.id}`, d.subject, d.body), kind: "workflow", subject: d.subject, body: d.body, company: d.company, effect: { type: "pipeline.sent", companyId: d.company, from: "record", channel: "email" } })}
                    />
                  )}
                  <button type="button" className={`btn btn-sm${send.on ? "" : " btn-pine"}`} onClick={() => void copy(d)}>
                    Copy
                  </button>
                  {d.company && (
                    <button type="button" className="btn btn-sm wf-edit" onClick={() => openCompany(d.company)}>
                      Open the company
                    </button>
                  )}
                  <button type="button" className="tp-flink" onClick={() => void remove(d.id)}>
                    Remove
                  </button>
                </span>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

