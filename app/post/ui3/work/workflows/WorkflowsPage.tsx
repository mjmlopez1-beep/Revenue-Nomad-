"use client";

/**
 * Workflows in the new design (RN_UI3, on the v2 engine RN_WORKFLOWS_V2; find-design/v5/work.html,
 * Workflows, rounds 8 and 9). Merlin should feel like hiring a business development assistant, not
 * learning to build one. With RN_WORKFLOWS_V2 off, today's Alerts and workflows draws inside the page.
 *
 *   Simple (default)   the four stages, the signature pattern: 01 When this happens (gold), 02 Merlin
 *                      does this (purple), 03 I approve (forest), 04 Merlin follows through
 *                      (terracotta). It compiles to a real graph (lib/workflows/simple.ts) that the
 *                      engine runs: research and the decision maker at the app's prices, the way in,
 *                      a draft in the member's voice, then Approve, then send, which waits for the
 *                      member's tap (asked in-app and by email, skipped after N days), then the
 *                      pipeline, the reply watch and a follow-up for another tap.
 *   Spending           up to N credits a run (the engine's own ceiling), the monthly credit limit as
 *                      an enforced cap: at it, runs stop spending and wait for the member's yes.
 *   One status         Live, Unpublished changes, Paused (or Draft before the first publish).
 *                      "Publish changes" appears only with unpublished changes.
 *   Test workflow      a sample opportunity through all four stages: what it would cost and the
 *                      draft the member would approve. Nothing is spent or sent (op "test").
 *   Advanced           the canvas on the same graph: select a step for its settings, switch it off,
 *                      add one after it, remove it. Phones get the step list.
 *   Runs, Templates, Your workflows   waiting runs answered (yes, no), failed runs retried; templates
 *                      as four-stage cards; every workflow with its switch, runs and spend.
 */
import { CONTACT_SAY } from "@/lib/priceWords";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Lane, useLane, useOver } from "../../../../ui/instant";
import { useToast } from "../../../../ui/shared";
import { usePlace } from "../../../../ui/place";
import { YesAgain } from "../../../YesAgain";
import { pageDef, useApp } from "../../../shell/pages";
import { DESK_PRESETS, type DeskPreset } from "@/lib/workflows/desk";
import { compileSimple, kindOf, parseSimple, SIMPLE_CALL, SIMPLE_DEFAULT, SIMPLE_OPENED, STAGE_OF, TRIGGER_SAY, triggerLine, type SimpleCfg, type SimpleTrigger } from "@/lib/workflows/simple";
import type { GraphVersion, GraphWorkflow, GraphCheck, GraphRun, GNode, NodeType } from "@/lib/workflows/graph";
import type { StepPrices } from "@/lib/workflows/types";
import { Band, Chips, Failed, Gate, MatchCount, More, NoMatch, Sheet, Skel, St, Switch, Tabs, WorkMain, type Tone } from "../parts";
import { openPlans } from "../../../Billing";
import { WIc, type WIconName } from "../icons";
import { Canvas, type OnScreen } from "./Canvas";
import { COMING_SOON, DEFAULT_CAP, hiddenWhileCallsOff, madeFrom, nameKeyOf, uniqueByName, ultraReady, RUNS_LIST_LINE, RUNS_RULE, capLeft, capWords, creditWords, gmailComposeUrl, planSpendLine, planStages, runSummary, runTimeline, runsCell, simpleCeiling, stepPrice, templateGate, type Launch, type TemplateGate } from "./plan";
import { STARTERS, type Starter } from "@/lib/workflows/starters";
import { ClayIcon, ClaySource } from "../../../clay/Clay";
import { useClay } from "../../../clayClient";
import "./workflows.css";
import { NoEmail, noEmailWords } from "../../../NoEmail";

/* ---------------- the API ---------------- */

interface ListItem {
  id: string;
  name: string;
  on: boolean;
  stored: boolean;
  from: string | null;
  mode: "simple" | null;
  live: number | null;
  draft: number | null;
  notLive: boolean;
  trigger: string | null;
  steps: number;
  ceiling: number;
  cap: number | null;
  warn: number | null;
  spentMonth: number;
  /** Live runs in the last 30 days; tests are counted apart (tests30), never in it. */
  runs30: number;
  tests30?: number;
  waiting: number;
  failed: number;
}
export interface CatItem {
  type: NodeType;
  group: string;
  name: string;
  sub: string;
  paid: boolean;
  sends: boolean;
  pauses: boolean;
  hold: string | null;
  stub: string | null;
  outs: string[];
}
interface ListView {
  on: true;
  /** Merlin's runner is on (RN_WORKFLOWS). Off: nothing runs or spends, so nothing says Live. */
  running?: boolean;
  plan: { tier: string; paid: boolean; proposals: boolean; evidence: boolean; soon?: { proposals?: boolean; evidence?: boolean } };
  prices?: StepPrices;
  opens?: { access: "open" | "trial" | "credits"; trialDaily: number; left: number };
  catalog: CatItem[];
  /** Merlin's own switches a template may need, and sending from the member's Gmail (RN_SEND). */
  switches?: { funding: boolean; calls: boolean; send: boolean; signals?: boolean; desk?: boolean };
  gmail?: GmailState;
  workflows: ListItem[];
  /** Ultra is on sale (RN_ULTRA): its templates say Coming soon until it is. */
  ultra?: boolean;
  /** How many workflows can be live at once on the member's plan (Free: 1). */
  liveLimit?: number;
}
interface GmailState {
  on: boolean;
  granted: boolean;
  from: string | null;
}
/** A run's own note (Approve, then send): the exact text while it waits, where it stands, when it goes. */
interface RunNote {
  id: string;
  node: string;
  status: string;
  to: string;
  toName: string | null;
  subject: string | null;
  body: string | null;
  sendAt: string | null;
  sentAt: string | null;
  expiresAt: string | null;
  note: string | null;
}
interface RunView {
  run: GraphRun;
  names: Record<string, string>;
  notes: RunNote[];
  gmail: GmailState;
}
interface OneView {
  workflow: Omit<GraphWorkflow, "hook">;
  liveCheck: GraphCheck | null;
  draftCheck: GraphCheck | null;
}
type RunRow = { id: string; at: string; test: boolean; status: GraphRun["status"]; line: string; quote: number; estimate: number; spent: number; waiting: string | null; failedAt: string | null; notSent?: boolean };
/** Undo and the outbox's own taps (lib/send, app/api/send): the app's header marks a tap from Merlin's own page. */
async function sendApi<T>(body: unknown): Promise<T & { error?: string }> {
  try {
    const r = await fetch("/api/send", { method: "POST", headers: { accept: "application/json", "content-type": "application/json", "x-rn-tap": "1" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? j : { ...j, error: j.error || "That didn't go through. Try again." };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." } as T & { error: string };
  }
}

async function wf<T>(method: "GET" | "POST", q = "", body?: unknown): Promise<T & { error?: string; status?: number }> {
  try {
    const r = await fetch(`/api/workflows2${q}`, { method, headers: { accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { ...j, status: r.status, error: j.error || "That didn't go through. Try again." };
    return j;
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." } as T & { error: string };
  }
}

/* ---------------- templates: four-stage strategies ---------------- */

const TEMPLATES: { k: string; t: string; say: string; goal: string; cfg: SimpleCfg }[] = [
  { k: "first", t: "Be first in the door", say: "When a fractional seat ends at an ideal client, get a warm introduction ready before anyone else.", goal: "New clients", cfg: { ...SIMPLE_DEFAULT, trigger: "seat", scope: { kind: "radar" } } },
  { k: "hiring", t: "Who's hiring for my expertise", say: "When a company in my Crystal Ball posts a fractional role in my function, research it and draft my note.", goal: "New clients", cfg: { ...SIMPLE_DEFAULT, trigger: "role", scope: { kind: "radar" } } },
  { k: "money", t: "Follow the money", say: "When an ideal client files a funding round, find the decision maker and my best warm path.", goal: "New clients", cfg: { ...SIMPLE_DEFAULT, trigger: "funding", scope: { kind: "radar" } } },
  { k: "fresh", t: "Act on Crystal Ball", say: "When a company in my Crystal Ball hires its first fractionals, reach out while the door is open.", goal: "Crystal Ball", cfg: { ...SIMPLE_DEFAULT, trigger: "hire", scope: { kind: "radar" } } },
  { k: "leader", t: "A new leader is building", say: "When a new leader shows at a company I follow, introduce myself with the right case study.", goal: "Relationships", cfg: { ...SIMPLE_DEFAULT, trigger: "leader", scope: { kind: "follows" }, dm: false } },
  // To the person who changed jobs, and only them: no one else at the company, no automatic follow-up, nothing sent without the member's tap.
  { k: "reconnect", t: "Reconnect at the right time", say: "When someone I know starts at a new company, draft a warm note to them, for my tap. Nothing goes out without me, and nothing follows it automatically.", goal: "Relationships", cfg: { ...SIMPLE_DEFAULT, trigger: "known", scope: { kind: "contacts" }, research: false, dm: false, way: false, follow: { pipe: false, reply: false, replyDays: 4, followup: false } } },
  { k: "follow-role", t: "A company I follow is hiring", say: "When a company I follow posts a fractional role in my function, research it, find who decides and draft my note.", goal: "New clients", cfg: { ...SIMPLE_DEFAULT, trigger: "role", scope: { kind: "follows" } } },
  { k: "follow-hire", t: "A company I follow brings in a fractional", say: "When a company I follow hires a fractional, find my best warm path and draft a note while the team is taking shape.", goal: "Relationships", cfg: { ...SIMPLE_DEFAULT, trigger: "hire", scope: { kind: "follows" } } },
  { k: "quiet-proposal", t: "Follow up on a quiet proposal", say: "When a client opens my proposal and doesn't answer in 3 days, draft a follow-up for my approval.", goal: "Proposals and calls", cfg: SIMPLE_OPENED },
  { k: "call-recap", t: "Recap every pipeline call", say: "When a call with a company in my pipeline ends, draft the recap and the next step for my approval.", goal: "Proposals and calls", cfg: SIMPLE_CALL },
  // My signal engine (RN_SIGNALS): shown only to a member it is on for.
  { k: "act-now", t: "Act on my signals", say: "When a company enters my Act now list, find my way in, draft a note for my approval, then add it to my targets.", goal: "Crystal Ball", cfg: { ...SIMPLE_DEFAULT, trigger: "actnow", scope: { kind: "radar" }, research: false, dm: false, follow: { pipe: true, reply: false, replyDays: 4, followup: false } } },
];
const GOALS = ["All", "New clients", "Crystal Ball", "Relationships", "Proposals and calls", "Deal desk"] as const;

/* ---------------- words ---------------- */

const statusOf = (w: { live: unknown; draft: unknown; on: boolean }, running = true): { words: string; tone: Tone } =>
  !w.live ? { words: "Draft", tone: "gold" } : w.draft ? { words: "Unpublished changes", tone: "gold" } : !w.on ? { words: "Paused", tone: "" } : running ? { words: "Live", tone: "forest" } : { words: "Ready, not running yet", tone: "gold" };
/** Said once on the page while Merlin's runner is off (RN_WORKFLOWS): honest, never Live. */
const NOT_RUNNING = "Merlin isn't running workflows yet. You can build and test them now; nothing runs or spends until it starts, and the page will say Live then.";
// The prices and the template preview's words (pure, checked in scripts/test-ui3-work.mts).

/* ---------------- the page ---------------- */

type Tab = "editor" | "runs" | "templates" | "mine";

export function Ui3Workflows() {
  const c = useApp();
  const [list, setList] = useState<ListView | null>(null);
  // Workflows v2 off for this member (Me.wf2 left out): today's Alerts and workflows, and /api/workflows2 never asked (it answers 404).
  const [off, setOff] = useState(!c.me.wf2);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = usePlace<Tab>("workflows.tab", "mine");
  const [id, setId] = usePlace<string | null>("workflows.open", null, { ok: (x) => !list || !x || list.workflows.some((w) => w.id === x) });
  const v2 = !!c.me.wf2;
  const load = useCallback(async () => {
    if (!v2) return setOff(true);
    const r = await wf<ListView>("GET");
    if (r.status === 404) return setOff(true);
    if (r.error) return setErr(r.error);
    setErr(null);
    setList(r);
    return r;
  }, [v2]);
  useEffect(() => {
    void load().then((r) => r && setTab((t) => (t === "mine" && !r.workflows.length ? "templates" : t)));
  }, [load]);

  if (off) {
    // Workflows v2 is off for Merlin: today's Alerts and workflows, inside the new page.
    const Legacy = pageDef("alerts")?.component;
    return (
      <WorkMain group="Work" title="Workflows" cls="w3-wf">
        <Band title="Workflows" sub="Tell Merlin what to watch and what to do. You approve anything it sends." />
        <div className="w3-host">{Legacy ? <Legacy /> : null}</div>
      </WorkMain>
    );
  }
  const cur = id ? list?.workflows.find((x) => x.id === id) ?? null : null;
  const waitingN = list?.workflows.reduce((n, x) => n + x.waiting, 0) ?? 0;
  return (
    <WorkMain group="Work" title={tab === "editor" && cur ? cur.name : "Workflows"} crumbs={tab === "editor" && cur ? [{ label: "Workflows", go: () => setTab("mine") }] : []} cls="w3-wf">
      {/* Every screen has its title (UX-21): the list's, or the name of the workflow open in the editor. */}
      {tab !== "editor" ? (
        <Band title="Workflows" sub="Tell Merlin what to watch and what to do. You approve anything it sends." />
      ) : (
        <Band title={cur?.name ?? "Workflow"} />
      )}
      <YesAgain has={!!list?.workflows.length} />
      <div className="wf3-tabs">
        <Tabs
          label="Workflows"
          on={tab}
          set={(t) => setTab(t)}
          items={[
            ...(id ? [{ k: "editor" as Tab, label: "Editor" }, { k: "runs" as Tab, label: "Runs", n: cur?.waiting || undefined }] : []),
            { k: "templates", label: "Templates" },
            { k: "mine", label: "Your workflows", n: list?.workflows.length },
          ]}
        />
        {waitingN > 0 && tab !== "runs" && <span className="w-st hot">{waitingN === 1 ? "1 run waits for you" : `${waitingN} runs wait for you`}</span>}
      </div>
      {list && list.running === false && (
        <p className="wf3-notrun" role="status">
          {NOT_RUNNING}
        </p>
      )}
      {err && !list ? (
        <p className="w3-err">{err}</p>
      ) : !list ? (
        <Skel rows={4} line="Loading your workflows" />
      ) : tab === "templates" ? (
        <Templates list={list} reload={load} onMade={async (nid) => (await load(), setId(nid), setTab("editor"))} />
      ) : tab === "mine" ? (
        <Mine list={list} reload={load} open={(nid, t) => (setId(nid), setTab(t))} onTemplates={() => setTab("templates")} />
      ) : tab === "runs" && id ? (
        <Runs id={id} reload={load} catalog={list.catalog} />
      ) : id ? (
        <Editor key={id} id={id} list={list} item={cur} reload={load} onGone={() => (setId(null), setTab("mine"), void load())} />
      ) : null}
    </WorkMain>
  );
}

/* ---------------- the four-stage block (the signature pattern) ---------------- */

function stageRows(cfg: SimpleCfg): { n: string; cls: string; kicker: string; head?: string; lines: string[] }[] {
  const say = TRIGGER_SAY[cfg.trigger];
  const kind = kindOf(cfg.trigger);
  const does = kind === "opened" ? ["Check the proposal is still unanswered", "Draft a follow-up in my voice"] : kind === "call" ? ["Read what was agreed on the call", "Draft the recap and next step in my voice"] : ([cfg.research && "Research the company", cfg.dm && "Find the decision maker", cfg.email && "Find their email", cfg.way && "Find my best warm path", "Draft an introduction in my voice"].filter(Boolean) as string[]);
  const after = kind === "company" ? ([cfg.follow.pipe && "Update my pipeline", cfg.follow.reply && "Watch for a reply", cfg.follow.followup && "Prepare a follow-up for approval"].filter(Boolean) as string[]) : cfg.next?.remind ? [kind === "call" ? "Remind me of the next step" : "Remind me if there is still no answer"] : [];
  return [
    { n: "01", cls: "g1", kicker: "When this happens", head: say.head, lines: [triggerLine(cfg)] },
    { n: "02", cls: "g2", kicker: "Merlin does this", lines: does },
    { n: "03", cls: "g3", kicker: "I approve", head: "Nothing goes out without me.", lines: [`Skipped if I don't answer in ${cfg.ask.days} days`] },
    { n: "04", cls: "g4", kicker: "Merlin follows through", lines: after },
  ];
}
/** One short phrase a stage, for a template card. The whole stage is in the template's preview. */
const TRIGGER_SHORT: Record<SimpleTrigger, string> = {
  seat: "A fractional seat ends",
  role: "A role opens in my function",
  hire: "A fractional is hired",
  funding: "A funding round is filed",
  leader: "A new leader shows up",
  known: "A contact starts somewhere new",
  fact: "A fact changes",
  opened: "A proposal is opened, then no answer",
  call: "A pipeline call ends",
  actnow: "A company enters Act now",
};
function shortOf(n: string, cfg: SimpleCfg): string {
  if (n === "01") return TRIGGER_SHORT[cfg.trigger];
  if (kindOf(cfg.trigger) !== "company") return n === "02" ? (cfg.trigger === "call" ? "Drafts the recap and next step" : "Checks it, drafts my follow-up") : n === "03" ? "Nothing goes out without me" : cfg.next?.remind ? "Reminds me of the next step" : "Nothing more";
  if (n === "02") return cfg.research ? "Researches, then drafts my note" : cfg.dm ? "Finds who decides, drafts my note" : cfg.way ? "Finds a way in, drafts my note" : "Drafts my note";
  if (n === "03") return "Nothing goes out without me";
  return cfg.follow.reply ? "Watches for a reply" : cfg.follow.pipe ? "Updates my pipeline" : cfg.follow.followup ? "Prepares a follow-up" : "Nothing more";
}
function MiniStages({ cfg }: { cfg: SimpleCfg }) {
  return (
    <ol className="wf3-mini">
      {stageRows(cfg).map((s) => (
        <li key={s.n} className={s.cls}>
          <span className="wf3-mn">{s.n}</span>
          <span>
            <b>{s.kicker}</b>
            <small>{shortOf(s.n, cfg)}</small>
          </span>
        </li>
      ))}
    </ol>
  );
}
/**
 * A template in full, before Use template (owner review M4): every stage with each step it takes and
 * what each step can cost, where the member approves and how they are asked, and the most a run can
 * spend with the monthly limit. A dialog: Tab moves through it, Esc closes it, focus goes back to Preview.
 */
/** Use template, or why not yet: the plan it needs, or one of Merlin's own switches (said on the card, never an error after the tap). */
function TemplateUse({ gate, busy, sm, onUse }: { gate: TemplateGate; busy: boolean; sm?: boolean; onUse: () => void }) {
  const size = sm ? " m-btn-sm" : "";
  if (gate.kind === "ok")
    return (
      <button type="button" className={`m-btn${size} m-btn-primary`} disabled={busy} aria-busy={busy || undefined} onClick={onUse}>
        Use template
      </button>
    );
  if (gate.kind === "off" || gate.kind === "soon")
    return (
      <button type="button" className={`m-btn${size} m-btn-secondary`} disabled title={gate.why}>
        {gate.label}
      </button>
    );
  return (
    <button type="button" className={`m-btn${size} m-btn-secondary`} onClick={() => openPlans("billing")}>
      <WIc n="lock" /> {gate.label}
    </button>
  );
}
/** The line under a template's stages: what a run can cost, or why it can't be used yet. */
const gateLine = (gate: TemplateGate, cfg: SimpleCfg, prices: StepPrices | undefined) => (gate.kind === "ok" ? capWords(simpleCeiling(prices, cfg, true)) : gate.why);

function TemplatePreview({ t, paid, gate, prices, busy, onUse, onClose }: { t: (typeof TEMPLATES)[number]; paid: boolean; gate: TemplateGate; prices?: StepPrices; busy: boolean; onUse: () => void; onClose: () => void }) {
  return (
    <Sheet
      title={t.t}
      label={`${t.t}: every step`}
      onClose={onClose}
      foot={
        <>
          <span className="m-small wf3-prev-cap">{gateLine(gate, t.cfg, prices).replace(/\.$/, "")}.</span>
          <TemplateUse gate={gate} busy={busy} onUse={onUse} />
        </>
      }
    >
      <p className="w-help">{t.say}</p>
      <ol className="wf3-prev" aria-label="Every step">
        {planStages(t.cfg, prices, paid).map((s) => (
          <li key={s.n} className={s.cls}>
            <span className="wf3-mn" aria-hidden>
              {s.n}
            </span>
            <div>
              <b>
                <span className="sr-only">Stage {s.n}: </span>
                {s.kicker}
              </b>
              {s.head && <p>{s.head}</p>}
              <ul>
                {s.steps.map((l) => (
                  <li key={l.say} className="wf3-prev-step">
                    <span>{l.say}</span>
                    {l.cost && <span className="wf3-prev-cost">{l.cost}</span>}
                  </li>
                ))}
              </ul>
            </div>
          </li>
        ))}
      </ol>
      <p className="wf3-prev-spend">{planSpendLine(t.cfg, prices, paid)}</p>
      <p className="m-small">Nothing runs until you make it live, and you can change any step first.</p>
    </Sheet>
  );
}

/** What a live-limit refusal carries (lib/workflows/v2.ts liveLimitWords): the words, and the workflow on now. */
interface LiveLimit {
  message: string;
  other: { id: string; name: string } | null;
}
const liveLimitOf = (r: { status?: number; error?: string; code?: string; other?: { id: string; name: string } | null }): LiveLimit | null => (r.status === 409 && r.code === "live_limit" ? { message: r.error ?? "Free includes 1 live workflow.", other: r.other ?? null } : null);

/**
 * Turning on a second workflow on Free: the limit said at that moment, with the way through. Turn off
 * the one that is on and turn this on, see what Pro includes, or keep things as they are. Never a dead end.
 */
function LiveLimitSheet({ limit, busy, onSwap, onClose }: { limit: LiveLimit; busy: boolean; onSwap: () => void; onClose: () => void }) {
  const free = /^Free includes 1 live workflow\./.test(limit.message);
  return (
    <Sheet title={free ? "Free includes 1 live workflow" : "Your live workflows are all on"} onClose={onClose}>
      {/* The title says the limit; the line under it says what is on now and the way through. */}
      <p className="w-help">{limit.message.replace(/^Free includes 1 live workflow\.\s*/, "")}</p>
      <div className="wf3-limit-acts">
        {limit.other && (
          <button type="button" className="m-btn m-btn-primary" data-autofocus disabled={busy} aria-busy={busy || undefined} onClick={onSwap}>
            Turn off {limit.other.name} and turn this on
          </button>
        )}
        {free && (
          <button type="button" className="m-btn m-btn-secondary" onClick={() => (onClose(), openPlans("billing"))}>
            See Pro: up to 10 live workflows
          </button>
        )}
        <button type="button" className="m-btn m-btn-ghost" onClick={onClose}>
          Not now
        </button>
      </div>
    </Sheet>
  );
}

/** Right after Turn it on: a sample through it, so the member sees what Merlin sends them before a real one comes. */
function SawItWork({ st, run, onOpen, onClose }: { st: Starter; run: GraphRun | null; onOpen: () => void; onClose: () => void }) {
  const best = run?.nodes.find((n) => n.type === "find.best");
  const bestLines = best?.output ? Object.keys(best.output).filter((k) => /^Best \d+$/.test(k)).map((k) => String(best.output![k])) : [];
  const told = run?.nodes.find((n) => /^notify\./.test(n.type) && n.output?.Line);
  const remind = run?.nodes.find((n) => n.type === "act.remind");
  return (
    <Sheet
      title={`${st.t} is on`}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="m-btn m-btn-secondary" onClick={onOpen}>
            See its steps
          </button>
          <button type="button" className="m-btn m-btn-primary" data-autofocus onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <p className="w-help">Merlin watches for it now. Here is what it sends you, tried with made-up details:</p>
      {!run ? (
        <Skel rows={2} line="Trying it with a sample" />
      ) : (
        <div className="wf3-saw" role="status">
          {best ? (
            <>
              <b>{bestLines.length ? "Your five best opportunities this week:" : best.note}</b>
              {bestLines.length > 0 && (
                <ul>
                  {bestLines.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
              )}
            </>
          ) : remind ? (
            <b>{remind.note}</b>
          ) : told ? (
            <b>{String(told.output!.Line)}</b>
          ) : (
            <b>{run.line}</b>
          )}
        </div>
      )}
      <p className="m-small">A sample only: nothing was spent or sent. It comes to your bell and your inbox when the real thing happens.</p>
    </Sheet>
  );
}

/** Turning a workflow on or off, with Free's live limit said at that moment (Your workflows, the editor, its settings). */
/** On or off, for one workflow, on every list and page that shows it. */
const onLane = new Lane<{ id: string; on: boolean }>("flow-on", "A workflow's switch");
function useTurnOn(reload: () => unknown) {
  const toast = useToast();
  useLane(onLane);
  const [limit, setLimit] = useState<(LiveLimit & { id: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const turn = async (id: string, on: boolean, o: { swap?: string; quiet?: boolean } = {}): Promise<boolean> => {
    // The switch shows the tap at once. Its tap comes off once the page has read the list with it on.
    if (!o.swap) {
      type Turned = { message: string; code?: string; other?: { id: string; name: string } | null; error?: string };
      let got: Turned | null = null;
      const t = await onLane.tap({
        key: id,
        show: (x) => (x.id === id ? { ...x, on } : x),
        save: async () => {
          const r = (got = (await wf<Turned>("POST", "", { op: "on", id, on })) as Turned);
          if (!r.error) await reload();
          return { ok: !r.error, message: r.error ?? r.message };
        },
      });
      if (t.overtaken) return t.ok;
      const lim = on && got ? liveLimitOf(got) : null;
      if (lim) return setLimit({ ...lim, id }), false;
      if (!t.ok) return toast(t.message, true), false;
      if (!o.quiet) toast(t.message);
      return true;
    }
    setBusy(true);
    if (o.swap) {
      const off = await wf<{ message: string }>("POST", "", { op: "on", id: o.swap, on: false });
      if (off.error) return setBusy(false), toast(off.error, true), false;
    }
    const r = await wf<{ message: string; code?: string; other?: { id: string; name: string } | null }>("POST", "", { op: "on", id, on });
    setBusy(false);
    const lim = on ? liveLimitOf(r) : null;
    if (lim) return setLimit({ ...lim, id }), false;
    if (r.error) return toast(r.error, true), false;
    setLimit(null);
    if (!o.quiet) toast(r.message);
    void reload();
    return true;
  };
  const sheet = limit ? <LiveLimitSheet limit={limit} busy={busy} onSwap={() => void turn(limit.id, true, { swap: limit.other?.id })} onClose={() => setLimit(null)} /> : null;
  return { turn, sheet };
}

function Templates({ list, onMade, reload }: { list: ListView; onMade: (id: string) => void; reload: () => Promise<unknown> }) {
  const toast = useToast();
  const [goal, setGoal] = usePlace<(typeof GOALS)[number]>("workflows.goal", "All", { ok: (g) => GOALS.includes(g) });
  const [busy, setBusy] = useState<string | null>(null);
  const [prev, setPrev] = useState<(typeof TEMPLATES)[number] | null>(null);
  const [limit, setLimit] = useState<(LiveLimit & { st: Starter }) | null>(null);
  const [saw, setSaw] = useState<{ st: Starter; id: string; run: GraphRun | null } | null>(null);
  const use = async (t: (typeof TEMPLATES)[number]) => {
    // One workflow a template: one made from it already opens, never a second of the same name.
    const had = madeFrom(list.workflows, t.t);
    if (had) {
      setPrev(null);
      toast(`You already had ${t.t}. Here it is.`);
      return onMade(had.id);
    }
    setBusy(t.k);
    const r = await wf<{ id: string; message: string }>("POST", "", { op: "save", name: t.t, mode: "simple", cap: DEFAULT_CAP, warn: null, version: compileSimple(t.cfg) });
    setBusy(null);
    if (r.error) return toast(r.error, true);
    setPrev(null);
    toast(`${t.t} is ready. Make it live to start it.`);
    onMade(r.id);
  };
  /** Turn it on: made (or the one made before), live and on in one tap; then a sample through it. */
  const turnOn = async (st: Starter, swap?: string) => {
    const had = madeFrom(list.workflows, st.t);
    setBusy(st.k);
    const r = await wf<{ id: string; message: string; code?: string; other?: { id: string; name: string } | null }>("POST", "", { op: "start", ...(had ? { id: had.id } : {}), name: st.t, mode: "advanced", cap: null, warn: null, version: st.version(), ...(swap ? { swap } : {}) });
    setBusy(null);
    const lim = liveLimitOf(r);
    if (lim) return setLimit({ ...lim, st });
    if (r.error) return toast(r.error, true);
    setLimit(null);
    toast(r.message);
    void reload();
    setSaw({ st, id: r.id, run: null });
    const t = await wf<{ run: GraphRun }>("POST", "", { op: "test", id: r.id, ...(st.sample ? { sample: { line: st.sample, fields: st.fields ?? {} } } : {}) });
    setSaw((x) => (x && x.id === r.id ? { ...x, run: t.run ?? ({ line: st.sample ?? st.t, nodes: [] } as unknown as GraphRun) } : x));
  };
  const launch = { proposalsSoon: !!list.plan.soon?.proposals, ultra: !!list.ultra };
  const calls = list.switches?.calls !== false;
  // My signals only where it is on; the call templates stay out while call triggers are off (nothing would set them off).
  // Proposals not out yet, or Ultra not on sale: a template that needs them stays out of the list (no teaser, no lock that leads nowhere).
  const gateOf = (t: (typeof TEMPLATES)[number]) => templateGate(t.cfg, list.plan, list.switches, launch);
  const tpls = uniqueByName(
    TEMPLATES.filter((t) => (t.cfg.trigger !== "actnow" || !!list.switches?.signals) && !hiddenWhileCallsOff(t.cfg.trigger, null, calls) && gateOf(t).kind !== "soon"),
    (t) => t.t,
  );
  const shown = tpls.filter((t) => goal === "All" || t.goal === goal);
  const starters = STARTERS.filter((x) => !tpls.some((t) => nameKeyOf(t.t) === nameKeyOf(x.t)));
  const startShown = starters.filter((x) => goal === "All" || x.goal === goal);
  // Deal desk (lib/workflows/desk.ts): drafts, tells and reminders only, nothing goes to a client without the member's tap.
  // Left out until the new Proposals and Ultra are out. Each template once by name: a Deal desk one never repeats a strategy above.
  const desk = uniqueByName([...tpls.map((t) => ({ k: "", t: t.t })), ...DESK_PRESETS.filter((p) => !hiddenWhileCallsOff("", p.needs, calls))], (p) => p.t).filter((p): p is DeskPreset => p.k !== "").filter((p) => deskGate(p, list, launch).kind !== "soon");
  const deskShown = goal === "All" || goal === "Deal desk" ? desk : [];
  const useDesk = async (p: DeskPreset) => {
    setBusy(p.k);
    const r = await wf<{ id: string; message: string }>("POST", "", { op: "save", name: p.t, mode: "advanced", cap: null, warn: null, version: p.version() });
    setBusy(null);
    if (r.error) return toast(r.error, true);
    toast(`${p.t} is ready. Make it live to start it.`);
    onMade(r.id);
  };
  const liveN = list.workflows.filter((x) => x.on && x.live).length;
  const leadK = startShown.find((st) => {
    const had = madeFrom(list.workflows, st.t);
    return !(had && had.on && had.live !== null);
  })?.k;
  return (
    <>
      <p className="w-help wf3-lead">Ready-made business development strategies. Each sets up in under a minute, and nothing runs until you make it live.</p>
      <Chips items={GOALS.filter((g) => g === "All" || (g === "Deal desk" ? desk.length > 0 : tpls.some((t) => t.goal === g) || starters.some((x) => x.goal === g))).map((g) => ({ k: g, label: g, n: g === "All" ? tpls.length + desk.length + starters.length : g === "Deal desk" ? desk.length : tpls.filter((t) => t.goal === g).length + starters.filter((x) => x.goal === g).length }))} on={goal} set={setGoal} label="Goals" />
      {startShown.length > 0 && (
        <section className="wf3-start" aria-labelledby="wf3-start-h">
          <h2 id="wf3-start-h" className="w-h4">
            Start free
          </h2>
          <p className="w-help">{list.plan.paid ? "Merlin tells you, reminds you or sends you a list. Nobody else gets anything." : `On every plan. Free includes 1 live workflow${liveN ? ", and you have 1 on now" : ""}. Turn one on in a tap.`}</p>
          <div className="wf-tgrid">
            {startShown.map((st) => {
              const had = madeFrom(list.workflows, st.t);
              const isOn = !!had && had.on && had.live !== null;
              // One main button a view: the first starter not on yet leads; the rest turn on with the same tap, in the quiet button.
              const lead = st.k === leadK;
              return (
                <div key={st.k} className={`wf-tcard wf3-scard${st.featured ? " featured" : ""}${lead ? " lead" : ""}`} data-starter={st.k}>
                  <span className="wf3-free">Free</span>
                  <h3>{st.t}</h3>
                  <p>{st.say}</p>
                  <ol aria-label="What it does">
                    {st.shows.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ol>
                  <div className="wf3-tfoot">
                    {isOn ? (
                      <div className="w-row">
                        <St tone="forest">On</St>
                        <span className="w-sp" />
                        <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => onMade(had!.id)}>
                          See its steps
                        </button>
                      </div>
                    ) : (
                      <button type="button" className={`m-btn ${lead ? "m-btn-primary" : "m-btn-secondary"} wf3-on`} disabled={!!busy} aria-busy={busy === st.k || undefined} onClick={() => void turnOn(st)}>
                        {busy === st.k ? "Turning it on" : "Turn it on"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
      {!list.plan.paid && shown.length > 0 && (
        <Gate title="Research and drafting are on Pro" onPlans={() => openPlans("billing")}>
          These workflows open the company and who decides, and draft your note: steps that are part of Pro. Your approval stays yours on every plan.
        </Gate>
      )}
      <h2 className="w-sr">Templates</h2>
      <div className="wf-tgrid">
        {shown.map((t) => (
          <div key={t.k} className="wf-tcard">
            <h3>{t.t}</h3>
            <p>{t.say}</p>
            <MiniStages cfg={t.cfg} />
            <div className="wf3-tfoot">
              <span className="m-small">{gateLine(gateOf(t), t.cfg, list.prices)}</span>
              <div className="w-row">
                <button type="button" className="m-btn m-btn-sm m-btn-ghost wf3-prevbtn" aria-haspopup="dialog" aria-label={`Preview every step of ${t.t}, with its cost and where you approve`} onClick={() => setPrev(t)}>
                  Preview all steps
                </button>
                <span className="w-sp" />
                {/* Use template, or why it can't be used yet (the plan, or a switch of Merlin's own). */}
                <TemplateUse gate={gateOf(t)} busy={!!busy} sm onUse={() => void use(t)} />
              </div>
            </div>
          </div>
        ))}
      </div>
      {deskShown.length ? (
        <section className="wf3-desk" aria-labelledby="wf3-desk-h">
          <h2 id="wf3-desk-h" className="w-h4">Deal desk</h2>
          <p className="w-help">After you share a proposal: Merlin watches what the client does on the page and drafts, tells or reminds you. Nothing goes to a client without your tap.</p>
          <div className="wf-tgrid">
            {deskShown.map((p) => {
              const gate = deskGate(p, list, launch);
              const v = p.version();
              return (
                <div key={p.k} className="wf-tcard" data-desk={p.k}>
                  <h3>{p.t}</h3>
                  <p>{p.say}</p>
                  <ol className="wf3-mini">
                    {v.nodes.map((n, i) => {
                      const st = deskStage(n.type, i);
                      return (
                        <li key={n.id} className={st.cls}>
                          <span className="wf3-mn">{String(i + 1).padStart(2, "0")}</span>
                          <span>
                            <b>{st.kicker}</b>
                            <small>{n.name}</small>
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                  <div className="wf3-tfoot">
                    <span className="m-small">{gate.kind === "ok" ? "Free: no credits. Drafts and reminders only." : gate.why}</span>
                    <div className="w-row">
                      <span className="w-sp" />
                      <TemplateUse gate={gate} busy={!!busy} sm onUse={() => void useDesk(p)} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
      {prev && <TemplatePreview t={prev} paid={list.plan.paid} gate={gateOf(prev)} prices={list.prices} busy={!!busy} onUse={() => void use(prev)} onClose={() => setPrev(null)} />}
      {limit && <LiveLimitSheet limit={limit} busy={!!busy} onSwap={() => void turnOn(limit.st, limit.other?.id)} onClose={() => setLimit(null)} />}
      {saw && <SawItWork st={saw.st} run={saw.run} onOpen={() => (setSaw(null), onMade(saw.id))} onClose={() => setSaw(null)} />}
    </>
  );
}

/** A Deal desk template's gate: Coming soon until the new Proposals and Ultra are out, then the plan (proposals are Close) and the call triggers. */
function deskGate(p: DeskPreset, list: ListView, launch: Launch): TemplateGate {
  if (!list.switches?.desk || !ultraReady(launch)) return COMING_SOON;
  if (p.needs === "calls" && list.switches && !list.switches.calls) return { kind: "off", label: "Not available yet", why: "Call triggers aren't switched on for Merlin yet, so nothing would set this off." };
  if (!list.plan.proposals) return { kind: "close", label: "On Ultra", why: "Proposals, and what a client does with one, are part of Ultra." };
  return { kind: "ok", label: "Use template", why: "" };
}
/** Which of the four stages a Deal desk step reads as on its card (the same colours as the templates above). */
function deskStage(type: string, i: number): { cls: string; kicker: string } {
  if (i === 0 || type.startsWith("trig.")) return { cls: "g1", kicker: "When this happens" };
  if (type === "logic.ask" || type === "act.send") return { cls: "g3", kicker: "I approve" };
  if (type.startsWith("ai.") || type === "logic.wait") return { cls: "g2", kicker: "Merlin does this" };
  return { cls: "g4", kicker: "Merlin tells me" };
}

function Mine({ list, reload, open, onTemplates }: { list: ListView; reload: () => Promise<unknown>; open: (id: string, t: Tab) => void; onTemplates: () => void }) {
  const toast = useToast();
  const onOff = useTurnOn(reload);
  const nowOn = (x: ListItem) => onLane.over(x).on;
  const flip = (x: ListItem, on: boolean) => onOff.turn(x.id, on);
  const [renaming, setRenaming] = useState<ListItem | null>(null);
  const [deleting, setDeleting] = useState<ListItem | null>(null);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const rename = async () => {
    if (!renaming) return;
    setBusy(true);
    const r = await wf<{ message: string }>("POST", "", { op: "rename", id: renaming.id, name: newName.trim() });
    setBusy(false);
    if (r.error) return toast(r.error, true);
    toast(r.message);
    setRenaming(null);
    void reload();
  };
  const del = async () => {
    if (!deleting) return;
    setBusy(true);
    const r = await wf<{ message: string }>("POST", "", { op: "remove", id: deleting.id });
    setBusy(false);
    if (r.error) return toast(r.error, true);
    toast(r.message);
    setDeleting(null);
    void reload();
  };
  if (!list.workflows.length)
    return (
      <div className="pr3-empty">
        <b className="w-h4">No workflows yet</b>
        <p className="w-help">Start from a template: Merlin watches for the moment, does the research, drafts your note and waits for your tap. You set the monthly credit limit.</p>
        <button type="button" className="m-btn m-btn-sm m-btn-primary" onClick={onTemplates}>
          See templates
        </button>
      </div>
    );
  return (
    <>
    <div className="m-table wf-mine" role="table" aria-label="Your workflows" aria-describedby="wf3-runs-rule">
      <div className="m-thead" role="row">
        <span role="columnheader">Workflow</span>
        <span role="columnheader">Status</span>
        <span role="columnheader">Live runs, 30 days</span>
        <span role="columnheader">This month</span>
        <span role="columnheader">On</span>
        <span role="columnheader">
          <span className="sr-only">Actions</span>
        </span>
      </div>
      {list.workflows.map((x) => {
        const st = statusOf({ live: x.live, draft: x.draft, on: x.on }, list.running !== false);
        return (
          <div key={x.id} className="m-tr" role="row" onClick={() => open(x.id, "editor")}>
            <div className="m-co" role="cell">
              <span className={`wf-gi ${x.mode === "simple" ? "g-trigger" : "g-logic"}`} aria-hidden="true">
                <WIc n={x.mode === "simple" ? "bolt" : "canvas"} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="m-name">
                  <span>{x.name}</span>
                </div>
                <small>{x.mode === "simple" ? "Simple" : "Advanced"} · {x.ceiling ? `up to ${creditWords(x.ceiling)} a run` : "no credits a run"}</small>
              </div>
            </div>
            <span role="cell" className="m-ph-hide">
              <St tone={x.waiting ? "hot" : st.tone}>{x.waiting ? `${x.waiting} waiting for you` : x.failed ? "Needs attention" : st.words}</St>
            </span>
            <span role="cell" className="m-small m-ph-hide">
              {runsCell(x.runs30, x.tests30 ?? 0)}
            </span>
            <span role="cell" className="m-small m-ph-hide">
              {!x.ceiling && !x.spentMonth ? "Nothing spent" : x.cap !== null ? `${x.spentMonth} of ${x.cap} credits` : `${creditWords(x.spentMonth)}, no limit`}
            </span>
            <span role="cell" onClick={(e) => e.stopPropagation()}>
              <Switch sm on={nowOn(x)} disabled={!x.live} label={`${x.name} on`} set={(v) => void flip(x, v)} />
            </span>
            <div className="m-rowact w-racts m-ph-z" role="cell" onClick={(e) => e.stopPropagation()}>
              <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => open(x.id, "editor")}>
                Edit
              </button>
              <button type="button" className="m-btn m-btn-sm m-btn-ghost" onClick={() => open(x.id, "runs")}>
                Runs
              </button>
              {/* Rename and Delete, two taps from the list (UX-8). */}
<More label={`More for ${x.name}`} items={[{ t: "Rename", icon: "pen", go: () => (setNewName(x.name), setRenaming(x)) }, { t: "Delete", icon: "trash", danger: true, go: () => setDeleting(x) }]} />
            </div>
          </div>
        );
      })}
    </div>
    <p className="m-small wf3-runs-rule" id="wf3-runs-rule">
      {RUNS_RULE}
    </p>
    {onOff.sheet}
    {renaming && (
      <Sheet
        title="Rename workflow"
        onClose={() => setRenaming(null)}
        foot={
          <>
            <button type="button" className="m-btn m-btn-secondary" onClick={() => setRenaming(null)}>
              Cancel
            </button>
            <button type="button" className="m-btn m-btn-primary" disabled={busy || !newName.trim() || newName.trim() === renaming.name} onClick={() => void rename()}>
              {busy ? "Saving" : "Save name"}
            </button>
          </>
        }
      >
        <label className="w-field">
          <span>Workflow name</span>
          <input className="w-in" data-autofocus aria-label="Workflow name" value={newName} maxLength={80} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && newName.trim() && newName.trim() !== renaming.name && void rename()} />
        </label>
      </Sheet>
    )}
    {deleting && (
      <Sheet
        title={`Delete ${deleting.name}?`}
        onClose={() => setDeleting(null)}
        foot={
          <>
            <button type="button" className="m-btn m-btn-secondary" data-autofocus onClick={() => setDeleting(null)}>
              Keep it
            </button>
            <button type="button" className="m-btn m-btn-primary w-btn-danger" disabled={busy} onClick={() => void del()}>
              {busy ? "Deleting" : "Delete workflow"}
            </button>
          </>
        }
      >
        <p className="w-help">It stops running and leaves this list. Its runs stay in the log for 90 days.</p>
      </Sheet>
    )}
    </>
  );
}

/* ---------------- the editor ---------------- */

const cfgLane = new Lane<SimpleCfg>("flow-steps", "A workflow's steps");
function Editor({ id, list, item, reload, onGone }: { id: string; list: ListView; item: ListItem | null; reload: () => Promise<unknown>; onGone: () => void }) {
  const c = useApp();
  const toast = useToast();
  const [one, setOne] = useState<OneView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [cfgHeld, setCfg] = useState<SimpleCfg | null>(null);
  // A step switched on or off shows at once, and each save sends them all (app/ui/instant.ts).
  const cfg = useOver(cfgLane, cfgHeld);
  const clayLink = useClay().status;
  // Each workflow keeps the mode the member chose: Runs and back is still Advanced.
  const [mode, setMode] = usePlace<"simple" | "advanced">(`workflows.mode.${id}`, "simple");
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<null | "live" | "spend" | "settings" | "test">(null);
  const [tested, setTested] = useState<{ run: GraphRun; label: string; version: GraphVersion | null } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  // What the canvas shows now, saved or not: Test workflow runs exactly this.
  const [screen, setScreen] = useState<OnScreen | null>(null);
  const onOff = useTurnOn(async () => (await get(), void reload()));
  const get = useCallback(async () => {
    const r = await wf<OneView>("GET", `?id=${encodeURIComponent(id)}`);
    if (r.error) return setErr(r.error);
    setOne(r);
    const ver = r.workflow.draft ?? r.workflow.live;
    const p = parseSimple(ver);
    setCfg(p);
    setMode((m) => (p ? m : "advanced"));
  }, [id]);
  useEffect(() => {
    void get();
  }, [get]);
  if (err) return <p className="w3-err">{err}</p>;
  if (!one) return <Skel rows={5} />;
  const w = onLane.over(one.workflow);
  const ver = (w.draft ?? w.live) as GraphVersion | null;
  const check = w.draft ? one.draftCheck : one.liveCheck;
  const running = list.running !== false;
  const st = statusOf({ live: w.live, draft: w.draft, on: w.on }, running);
  const cap = w.cap;
  const spent = item?.spentMonth ?? 0;
  const ceiling = check?.ceiling ?? 0;

  /** Save the four stages as the draft (Unpublished changes), with the cap it keeps. */
  const saveCfg = async (next: SimpleCfg, more: Record<string, unknown> = {}) => {
    // Where the member put each step on the canvas stays, as long as the steps are the same ones.
    const fresh = compileSimple(next);
    const was = new Map((ver?.nodes ?? []).map((n) => [n.id, n.pos]));
    const sameSteps = fresh.nodes.length === was.size && fresh.nodes.every((n) => was.has(n.id));
    const version = sameSteps ? { ...fresh, nodes: fresh.nodes.map((n) => ({ ...n, pos: was.get(n.id) ?? n.pos })) } : fresh;
    const t = await cfgLane.tap({
      key: `cfg:${Object.keys(more).sort().join()}`,
      show: () => next,
      save: () => wf<{ message: string }>("POST", "", { op: "save", id, mode: "simple", cap: w.cap ?? DEFAULT_CAP, version, ...more }).then((r) => ({ ok: !r.error, message: r.error ?? "", land: () => !r.error && setCfg(next) })),
    });
    if (t.overtaken) return;
    if (!t.ok) toast(t.message, true);
    await get();
    void reload();
  };
  const saveGraph = async (v: Pick<GraphVersion, "nodes" | "edges">, more: Record<string, unknown> = {}) => {
    setBusy(true);
    // Steps only moved (or renamed) on the canvas: it is still the same four stages, so it stays a Simple workflow with its limit.
    const still = w.mode === "simple" && !!parseSimple(v);
    const r = await wf<{ message: string }>("POST", "", { op: "save", id, mode: still ? "simple" : "advanced", ...(still ? { cap: w.cap ?? DEFAULT_CAP } : {}), version: v, ...more });
    setBusy(false);
    if (r.error) return toast(r.error, true);
    await get();
    void reload();
  };
  const publish = async () => {
    setBusy(true);
    // The steps as they show are the ones that go live.
    if (!(await cfgLane.settled())) return setBusy(false);
    const r = await wf<{ message: string }>("POST", "", { op: "live", id });
    setBusy(false);
    setSheet(null);
    if (r.error) return toast(r.error, true);
    // Live for the first time: on too, or Free's live limit said now, with the way through.
    if (!w.on && !w.live && !(await onOff.turn(id, true, { quiet: true }))) return void (await get(), reload());
    toast(!running ? "It will run once Merlin starts running workflows." : w.live ? "New runs will use your changes." : "Your workflow is live.");
    await get();
    void reload();
  };
  const runTest = async () => {
    setBusy(true);
    if (!(await cfgLane.settled())) return setBusy(false);
    // A sample opportunity: a company in your Crystal Ball, else one you can see.
    const sample = c.shell.radar.rows?.[0]?.i.c.id ?? c.infos.find((i) => !i.c.hidden)?.c.id ?? null;
    // A call workflow's sample is a call with a company in the pipeline (the stage it checks), never a real call.
    const fields = cfg?.trigger === "call" ? { "Pipeline stage": "meeting" } : undefined;
    // Advanced with changes not saved yet: the test runs what is on the screen, and says so.
    const onScreen = mode === "advanced" && screen?.dirty ? { version: { nodes: screen.nodes, edges: screen.edges } } : {};
    const r = await wf<{ run: GraphRun; label: string; version: GraphVersion | null; message: string }>("POST", "", { op: "test", id, ...onScreen, ...(sample || fields ? { sample: { ...(sample ? { company: sample } : {}), ...(fields ? { fields } : {}) } } : {}) });
    setBusy(false);
    if (r.error) return toast(r.error, true);
    setTested({ run: r.run, label: r.label, version: r.version ?? ver });
    setSheet("test");
  };

  const bar = (
    <div className="wf3-bar">
      <h2 className="wf3-name">{w.name}</h2>
      <St tone={st.tone}>{st.words}</St>
      <span className="w-sp" />
      <span className="m-seg wf-modeseg" role="group" aria-label="Mode">
        <button type="button" aria-pressed={mode === "simple"} disabled={!cfg} title={cfg ? undefined : "This workflow has branches Simple can't show. It opens in Advanced."} onClick={() => setMode("simple")}>
          Simple
        </button>
        <button type="button" aria-pressed={mode === "advanced"} onClick={() => setMode("advanced")}>
          Advanced
        </button>
      </span>
      <button type="button" className="m-iconbtn sm" aria-label="Workflow settings" onClick={() => setSheet("settings")}>
        <WIc n="gear" />
      </button>
      <button type="button" className="m-btn m-btn-sm m-btn-secondary" disabled={busy || !ver} onClick={() => void runTest()}>
        <WIc n="play" /> Test workflow
      </button>
      {(!w.live || w.draft) && (
        <button type="button" className="m-btn m-btn-sm m-btn-primary" disabled={busy} onClick={() => setSheet("live")}>
          {w.live ? "Publish changes" : "Make live"}
        </button>
      )}
    </div>
  );

  const planWords = list.opens?.access === "trial" ? "in your trial" : list.plan.tier === "close" ? "on Ultra" : list.plan.paid ? "on Pro" : "on your plan";
  // The monthly limit shows only where a step can spend: on Pro and Close today that is Find their email (CONTACT_PRICE).
  const spending = (
    <section className="m-panel wfs-card wf3-spend" aria-label="Workflow spending">
      <div className="w-kicker">Workflow spending</div>
      <div className="wfs-big">
        {ceiling ? (
          <>
            Up to {creditWords(ceiling)}
            <small> per run</small>
          </>
        ) : (
          <>
            Nothing runs up credits
          </>
        )}
      </div>
      {cfg?.email && cfg.emailFrom === "clay" && (
        <p className="cy-claynote">
          <ClayIcon size={22} />
          <span>
            <b>Find their email uses your Clay credits.</b> Not counted in this limit.
          </span>
        </p>
      )}
      {!ceiling && list.opens?.access === "trial" && <p className="w-help">Within your trial&apos;s {list.opens.trialDaily} company opens a day. Past them, Merlin skips the company steps until tomorrow and spends nothing.</p>}
      {ceiling ? (
        <>
          <div className="wf3-cap">
            <div className="w-row">
              <span className="m-small">Monthly credit limit</span>
              <span className="w-sp" />
              <b>{cap === null ? "None set" : cap ? `${spent} / ${cap}` : "0 credits"}</b>
            </div>
            {!!cap && (
              <div className="wf3-bar-track" role="progressbar" aria-label="Credits used this month" aria-valuemin={0} aria-valuemax={cap} aria-valuenow={Math.min(spent, cap)} aria-valuetext={`${spent} of ${creditWords(cap)}`}>
                <i style={{ width: `${Math.min(100, (spent / cap) * 100)}%` }} />
              </div>
            )}
            <span className="m-small">{cap !== null ? capLeft(spent, cap) : "Set a limit: Simple workflows need one."}</span>
          </div>
          <p className="w-help">Merlin pauses spending at your monthly limit and asks before continuing.</p>
          <button type="button" className="w-link" onClick={() => setSheet("spend")}>
            Manage spending limit
          </button>
        </>
      ) : (
        <p className="w-help">{list.plan.paid && (!cfg || kindOf(cfg.trigger) === "company") && !(cfg?.email && cfg.emailFrom === "clay") ? `Nothing runs up credits unless you switch on Find their email (${CONTACT_SAY} each). Your monthly limit then keeps it in check.` : `Nothing this workflow does costs credits ${planWords}, so there is no limit to watch.`}</p>
      )}
    </section>
  );
  const checks = (
    <section className="m-panel wfs-card">
      <div className="w-kicker">Before it goes live</div>
      <ul className="wf-checks">
        {check && !check.ok ? (
          check.problems.map((p) => (
            <li key={p}>
              <span className="m-check no" aria-hidden="true">
                <WIc n="x" />
              </span>
              <span>{p}</span>
            </li>
          ))
        ) : (
          ["One trigger, and every step connected", "Your tap comes before anything is sent", "Every step is on your plan", !ceiling ? "Nothing it does costs credits on your plan" : cap !== null ? `Up to ${creditWords(ceiling)} a run, within your ${cap} a month` : `Up to ${creditWords(ceiling)} a run`].map((t) => (
            <li key={t}>
              <span className="m-check" aria-hidden="true">
                <WIc n="check" />
              </span>
              <span>{t}</span>
            </li>
          ))
        )}
        {/* Find their email from My Clay: whether the member's Clay is connected, said before it goes live. */}
        {cfg?.email && cfg.emailFrom === "clay" && (
          <li>
            <span className={`m-check${clayLink?.connected && !clayLink.broken ? "" : " no"}`} aria-hidden="true">
              <WIc n={clayLink?.connected && !clayLink.broken ? "check" : "x"} />
            </span>
            <span>{clayLink?.connected && !clayLink.broken ? "Clay is connected" : "Connect Clay on Integrations, or Find their email finds nothing"}</span>
          </li>
        )}
      </ul>
    </section>
  );

  return (
    <div className="wf3-ed">
      {bar}
      {mode === "simple" && cfg ? (
        <div className="wfs">
          <Simple cfg={cfg} prices={list.prices} paid={list.plan.paid} busy={busy} save={(n) => void saveCfg(n)} open={open} setOpen={setOpen} lists={(c.me.savedViews ?? []).map((v) => ({ id: v.id, name: v.name }))} holds={check?.holds ?? {}} toAdvanced={() => setMode("advanced")} signals={!!list.switches?.signals} />
          <aside className="wfs-side">
            {spending}
            {checks}
          </aside>
        </div>
      ) : ver ? (
        <Canvas ver={ver} catalog={list.catalog} prices={list.prices} holds={check?.holds ?? {}} busy={busy} save={(v) => void saveGraph(v)} phone={c.phone} side={<>{spending}{checks}</>} onScreen={setScreen} />
      ) : (
        <p className="w-help">This workflow has no steps yet.</p>
      )}
      {sheet === "live" && (
        <Sheet
          title={w.live ? "Publish changes" : "Make it live"}
          onClose={() => setSheet(null)}
          foot={
            <>
              <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => setSheet(null)}>
                Not yet
              </button>
              <button type="button" className="m-btn m-btn-primary m-btn-sm" disabled={busy || !!(check && !check.ok)} onClick={() => void publish()}>
                {w.live ? "Publish changes" : "Make live"}
              </button>
            </>
          }
        >
          <div className="wfs-cap">
            <WIc n="lock" className="w-ic" />
            <span>
              {ceiling ? (
                <>
                  <b>
                    Up to {creditWords(ceiling)} a run.{cap !== null ? ` Stops at ${cap} credits this month` : ""}
                  </b>
                  {cap !== null ? ` (${spent} used). At the limit, runs wait for your yes instead of spending.` : ""} Each run quotes before it spends and never goes past the quote.
                </>
              ) : (
                <b>Nothing it does costs credits {planWords}.</b>
              )}
            </span>
          </div>
          {check && !check.ok && <p className="w3-err">{check.problems[0]}</p>}
          <p className="w-help">{!running ? NOT_RUNNING : w.live ? "Runs already in flight finish on the version they started with." : "It starts with the next event Merlin sees."}</p>
        </Sheet>
      )}
      {sheet === "spend" && <SpendSheet w={w} spent={spent} ver={ver} simple={mode === "simple" && !!cfg} onClose={() => setSheet(null)} onSaved={async () => (setSheet(null), await get(), void reload())} />}
      {sheet === "settings" && <SettingsSheet w={w} id={id} turn={onOff.turn} onClose={() => setSheet(null)} onGone={onGone} onChanged={async () => (await get(), void reload())} />}
      {sheet === "test" && tested && <TestSheet run={tested.run} label={tested.label} ver={tested.version} cfg={tested.version ? parseSimple(tested.version) : cfg} onClose={() => setSheet(null)} />}
      {onOff.sheet}
    </div>
  );
}

/* ---------------- Simple mode ---------------- */

const TRIG_ORDER: SimpleTrigger[] = ["seat", "role", "hire", "funding", "leader", "known", "fact"];
const TRIG_LABEL: Record<SimpleTrigger, string> = { opened: "A proposal is opened and not answered", call: "A pipeline call ends",  seat: "A fractional seat ends", role: "A fractional role is posted", hire: "A company hires a fractional", funding: "A funding round is filed", leader: "A new leader shows", known: "Someone I know changes jobs", fact: "A fact changes", actnow: "A company enters my Act now list" };

function Simple({ cfg, prices, paid, busy, save, open, setOpen, lists, holds, toAdvanced, signals }: { cfg: SimpleCfg; prices?: StepPrices; paid: boolean; busy: boolean; save: (c: SimpleCfg) => void; open: string | null; setOpen: (k: string | null) => void; lists: { id: string; name: string }[]; holds: Record<string, string>; toAdvanced: () => void; signals?: boolean }) {
  const say = TRIGGER_SAY[cfg.trigger];
  const price = (k: "research" | "dm" | "email") => stepPrice(prices, cfg, k);
  const { status: clay } = useClay();
  const clayOn = !!clay?.on;
  const clayConnected = !!clay?.connected;
  const row = (k: string, on: boolean, label: string, set: ((v: boolean) => void) | null, more: { cost?: number; sub?: string; hold?: string; pill?: ReactNode; detail?: ReactNode }) => (
    <li key={k} className={on ? "" : "off"}>
      <div className="wfs-row">
        {set ? <Switch sm on={on} label={label} set={set} /> : <span className="wf3-lockon" title="Always on: your approval needs a note">On</span>}
        <button type="button" className="wfs-txt" aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)}>
          <span>{label}</span>
          {more.sub && <small>{more.sub}</small>}
        </button>
        {more.hold ? <span className="wf-pill plan">{more.hold}</span> : more.pill ? more.pill : more.cost !== undefined ? <span className="wf-pill cr">{more.cost ? creditWords(more.cost) : "Free"}</span> : null}
        <WIc n="down" className="wfs-chev" />
      </div>
      {open === k && more.detail && <div className="wfs-detail">{more.detail}</div>}
    </li>
  );
  const stage = (num: string, cls: string, kicker: string, body: ReactNode) => (
    <section className={`wfs-step ${cls}`}>
      <span className={`wfs-n wf3-n${num}`}>
        <b>{num}</b>
      </span>
      <div className="wfs-b">
        <div className="w-kicker">{kicker}</div>
        {body}
      </div>
    </section>
  );
  const scopeSel =
    cfg.trigger === "known" ? (
      <b className="wfs-sel">in my contacts</b>
    ) : (
      <select
        className="wfs-sel"
        aria-label="Watching"
        disabled={busy}
        value={cfg.scope.kind === "list" ? `list:${cfg.scope.list}` : cfg.scope.kind}
        onChange={(e) => {
          const v = e.target.value;
          save({ ...cfg, scope: v.startsWith("list:") ? { kind: "list", list: v.slice(5) } : { kind: v as "radar" | "follows" } });
        }}
      >
        <option value="radar">in my Crystal Ball</option>
        <option value="follows">I follow</option>
        {lists.map((l) => (
          <option key={l.id} value={`list:${l.id}`}>
            on my list {l.name}
          </option>
        ))}
      </select>
    );
  const kind = kindOf(cfg.trigger);
  const approve = stage(
    "03",
    "wfs-approve",
    "I approve",
    <>
      <h3 className="wfs-head">Nothing goes out without me.</h3>
      <p className="wfs-say2">
        I review, edit or skip each draft before it is sent. Ask me in{" "}
        <select className="wfs-sel" aria-label="Where to ask" disabled={busy} value={cfg.ask.email ? "both" : "app"} onChange={(e) => save({ ...cfg, ask: { ...cfg.ask, email: e.target.value === "both" } })}>
          <option value="both">In-app notifications and email</option>
          <option value="app">In-app notifications only</option>
        </select>
        ; if I don&apos;t answer in{" "}
        <select className="wfs-sel" aria-label="Skipped after" disabled={busy} value={cfg.ask.days} onChange={(e) => save({ ...cfg, ask: { ...cfg.ask, days: Number(e.target.value) } })}>
          {[3, 7, 14].map((d) => (
            <option key={d} value={d}>
              {d} days
            </option>
          ))}
        </select>
        , it&apos;s skipped.
      </p>
    </>,
  );
  if (kind !== "company") {
    const next = cfg.next ?? { remind: true, days: 3 };
    const call = kind === "call";
    return (
      <div className="wfs-main">
        {stage(
          "01",
          "",
          "When this happens",
          <>
            <h3 className="wfs-head">{say.head}</h3>
            {call ? (
              <>
                <p className="wfs-say">When a call ends with a company in my pipeline</p>
                <p className="w-help">In Granola or Fathom, once it is connected in Settings. A call with a company that isn&apos;t in my pipeline, or with nobody from outside, is left alone.</p>
              </>
            ) : (
              <p className="wfs-say">
                When a client opens my proposal and doesn&apos;t answer in{" "}
                <select className="wfs-sel" aria-label="Days without an answer" disabled={busy} value={cfg.quiet?.days ?? 3} onChange={(e) => save({ ...cfg, quiet: { days: Number(e.target.value) } })}>
                  {[2, 3, 5, 7].map((d) => (
                    <option key={d} value={d}>
                      {d} days
                    </option>
                  ))}
                </select>
              </p>
            )}
          </>,
        )}
        {stage(
          "02",
          "",
          "Merlin does this",
          <ul className="wfs-rows">
            {call
              ? [
                  row("read", true, "Read what was agreed on the call", null, { cost: 0, detail: <p className="w-help">The transcript is read for this run and never kept.</p> }),
                  row("recap", true, "Draft the recap and next step in my voice", null, { sub: "Using my voice", hold: holds.s_recap, detail: <p className="w-help">What was agreed and the next step, as a draft. It goes nowhere until you approve it below.</p> }),
                ]
              : [
                  row("check", true, "Check the proposal is still unanswered", null, { cost: 0, hold: holds.s_check, detail: <p className="w-help">A proposal that was signed, declined or withdrawn in the meantime is left alone: nothing is drafted.</p> }),
                  row("nudge", true, "Draft a follow-up in my voice", null, { sub: "To who signs", hold: holds.s_nudge, detail: <p className="w-help">A short follow-up on the proposal you sent. It goes nowhere until you approve it below.</p> }),
                ]}
          </ul>,
        )}
        {approve}
        {stage(
          "04",
          "",
          "Merlin follows through",
          <ul className="wfs-rows">
            {row("remind", next.remind, call ? `Remind me of the next step in ${next.days} days` : `Remind me in ${next.days} days if there is still no answer`, (v) => save({ ...cfg, next: { ...next, remind: v } }), {
              detail: (
                <label className="w-field">
                  <span>Days until the reminder</span>
                  <select className="w-sel" value={next.days} onChange={(e) => save({ ...cfg, next: { ...next, days: Number(e.target.value) } })}>
                    {[2, 3, 5, 7].map((d) => (
                      <option key={d} value={d}>
                        {d} days
                      </option>
                    ))}
                  </select>
                </label>
              ),
            })}
          </ul>,
        )}
        <p className="m-small wfs-adv">
          Need branches, conditions or another tool?{" "}
          <button type="button" className="w-link" onClick={toAdvanced}>
            Open the Advanced canvas <WIc n="arrow" />
          </button>
        </p>
      </div>
    );
  }
  return (
    <div className="wfs-main">
      {stage(
        "01",
        "",
        "When this happens",
        <>
          <h3 className="wfs-head">{say.head}</h3>
          <p className="wfs-say">
            When{" "}
            <select className="wfs-sel" aria-label="What sets it off" disabled={busy} value={cfg.trigger} onChange={(e) => save({ ...cfg, trigger: e.target.value as SimpleTrigger, scope: e.target.value === "known" ? { kind: "contacts" } : e.target.value === "actnow" || cfg.scope.kind === "contacts" ? { kind: "radar" } : cfg.scope })}>
              {(signals || cfg.trigger === "actnow" ? [...TRIG_ORDER, "actnow" as const] : TRIG_ORDER).map((t) => (
                <option key={t} value={t}>
                  {TRIG_LABEL[t].charAt(0).toLowerCase() + TRIG_LABEL[t].slice(1)}
                </option>
              ))}
            </select>{" "}
            {cfg.trigger === "known" || cfg.trigger === "actnow" ? "" : "at a company "}
            {cfg.trigger === "actnow" ? null : scopeSel}
          </p>
        </>,
      )}
      {stage(
        "02",
        "",
        "Merlin does this",
        <ul className="wfs-rows">
          {row("research", cfg.research, "Research the company", (v) => save({ ...cfg, research: v }), { cost: price("research"), hold: holds.s_open, detail: <p className="w-help">{holds.s_open ? "Opens the company: its name, website and open roles." : "Opens the company at the app's price: its name, website and open roles. A company already open costs nothing."}</p> })}
          {row("dm", cfg.dm, "Find the decision maker", (v) => save({ ...cfg, dm: v }), { cost: price("dm"), hold: holds.s_dm, detail: <p className="w-help">Opens who decides there: their name and title. Their email or phone stays a separate choice.</p> })}
          {row("email", cfg.email, "Find their email", (v) => save({ ...cfg, email: v }), {
            cost: price("email"),
            hold: paid ? undefined : "On Pro",
            ...(clayOn ? { sub: cfg.emailFrom === "clay" ? "With my Clay" : "With Merlin credits", pill: cfg.emailFrom === "clay" ? <span className="cy-chip"><ClayIcon size={14} /> Your Clay credits</span> : undefined } : {}),
            detail: !paid ? (
              <p className="w-help">Opens the email of who decides, where a fellow fractional or Merlin&apos;s starter set added it.</p>
            ) : clayOn ? (
              <>
                <span className="w-label">Where to look</span>
                <div className="cy-srcs" role="radiogroup" aria-label="Where to look">
                  <button type="button" role="radio" aria-checked={cfg.emailFrom !== "clay"} className="cy-srcopt" disabled={busy} onClick={() => save({ ...cfg, emailFrom: "merlin" })}>
                    <span className="cy-radio" aria-hidden />
                    <span className="cy-so-t">
                      <b>Merlin credits</b>
                      <small>{CONTACT_SAY} for their email, where one is on file. Counts toward your monthly limit.</small>
                      <span className="wf-pill cr">{CONTACT_SAY}</span>
                    </span>
                  </button>
                  <button type="button" role="radio" aria-checked={cfg.emailFrom === "clay"} className="cy-srcopt" disabled={busy} onClick={() => save({ ...cfg, emailFrom: "clay" })}>
                    <span className="cy-radio" aria-hidden />
                    <span className="cy-so-t">
                      <b>My Clay</b>
                      <small>Uses your Clay credits. Not counted in Merlin&apos;s monthly limit.{clayConnected ? "" : " Connect Clay on Integrations first."}</small>
                      <span className="cy-chip"><ClayIcon size={14} /> Clay</span>
                    </span>
                  </button>
                </div>
                <p className="w-help">What your Clay finds is private to you until you add it. It fills this draft.</p>
              </>
            ) : (
              <p className="w-help">Opens the email of who decides, where a fellow fractional or Merlin's starter set added it: {CONTACT_SAY} on every plan. Off until you turn it on. Your monthly limit stops it, and asks you first.</p>
            ),
          })}
          {row("way", cfg.way, "Find my best warm path", (v) => save({ ...cfg, way: v }), { cost: 0, detail: <p className="w-help">Your ways in there, strongest first, from people you know. Free.</p> })}
          {row("draft", true, "Draft an introduction in my voice", null, { sub: "Using my voice", hold: holds.s_draft, detail: <p className="w-help">A draft from your voice. It goes nowhere until you approve it below.</p> })}
        </ul>,
      )}
      {approve}
      {stage(
        "04",
        "",
        "Merlin follows through",
        <ul className="wfs-rows">
          {row("pipe", cfg.follow.pipe, "Update my pipeline", (v) => save({ ...cfg, follow: { ...cfg.follow, pipe: v } }), { detail: <p className="w-help">After your tap, the company goes in your pipeline and moves to Replied when they write back.</p> })}
          {row("reply", cfg.follow.reply, `Watch for a reply for ${cfg.follow.replyDays} days`, (v) => save({ ...cfg, follow: { ...cfg.follow, reply: v, followup: v ? cfg.follow.followup : false } }), {
            detail: (
              <label className="w-field">
                <span>Days to wait for a reply</span>
                <select className="w-sel" value={cfg.follow.replyDays} onChange={(e) => save({ ...cfg, follow: { ...cfg.follow, replyDays: Number(e.target.value) } })}>
                  {[2, 4, 7, 14].map((d) => (
                    <option key={d} value={d}>
                      {d} days
                    </option>
                  ))}
                </select>
              </label>
            ),
          })}
          {row("followup", cfg.follow.followup, "Prepare a follow-up for approval", cfg.follow.reply ? (v) => save({ ...cfg, follow: { ...cfg.follow, followup: v } }) : null, { detail: <p className="w-help">With no reply, Merlin drafts a short follow-up. It waits for your tap like the first note.</p> })}
        </ul>,
      )}
      <p className="m-small wfs-adv">
        Need branches, conditions or another tool?{" "}
        <button type="button" className="w-link" onClick={toAdvanced}>
          Open the Advanced canvas <WIc n="arrow" />
        </button>
      </p>
    </div>
  );
}

/* ---------------- sheets ---------------- */

function SpendSheet({ w, spent, ver, simple, onClose, onSaved }: { w: OneView["workflow"]; spent: number; ver: GraphVersion | null; simple: boolean; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [cap, setCap] = useState(String(w.cap ?? DEFAULT_CAP));
  const [warn, setWarn] = useState(w.warn !== null ? String(w.warn) : "");
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!ver) return;
    setBusy(true);
    const r = await wf<{ message: string }>("POST", "", { op: "save", id: w.id, mode: simple ? "simple" : "advanced", cap: cap === "" ? null : Number(cap), warn: warn === "" ? null : Number(warn), version: { nodes: ver.nodes, edges: ver.edges } });
    setBusy(false);
    if (r.error) return toast(r.error, true);
    toast("Spending limit saved. Publish changes to use it.");
    onSaved();
  };
  return (
    <Sheet
      title="Spending limit"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="m-btn m-btn-primary m-btn-sm" disabled={busy || (simple && !(Number(cap) >= 1))} onClick={() => void go()}>
            Save
          </button>
        </>
      }
    >
      <p className="w-help">This workflow has spent {creditWords(spent)} this month. At the limit it stops spending and asks you first, in your in-app notifications.</p>
      <label className="w-field">
        <span>Monthly credit limit</span>
        <input className="w-in" type="number" min={simple ? 1 : 0} max={500} value={cap} onChange={(e) => setCap(e.target.value)} />
      </label>
      <label className="w-field">
        <span>Tell me when it passes (optional)</span>
        <input className="w-in" type="number" min={0} max={499} value={warn} placeholder="No warning" onChange={(e) => setWarn(e.target.value)} />
      </label>
    </Sheet>
  );
}

function SettingsSheet({ w, id, turn, onClose, onGone, onChanged }: { w: OneView["workflow"]; id: string; turn: (id: string, on: boolean) => Promise<boolean>; onClose: () => void; onGone: () => void; onChanged: () => void }) {
  const toast = useToast();
  const post = async (body: Record<string, unknown>) => {
    const r = await wf<{ message: string }>("POST", "", body);
    if (r.error) return toast(r.error, true), false;
    toast(r.message);
    return true;
  };
  return (
    <Sheet title="Workflow settings" onClose={onClose}>
      <div className="w-row">
        <span style={{ flex: 1 }}>
          <b>{w.on ? "On" : "Paused"}</b>
          <span className="w-help" style={{ display: "block" }}>
            {w.live ? "Paused, nothing runs or spends." : "Make it live first."}
          </span>
        </span>
        <Switch on={w.on} disabled={!w.live} label="Workflow on" set={(v) => void turn(id, v).then((ok) => ok && onChanged())} />
      </div>
      <div className="w-row">
        <span style={{ flex: 1 }}>Tell me when a run fails</span>
        <span className="m-small">{w.notifyOnFail ? "On" : "Off"}</span>
      </div>
      <p className="w-help">Three failed runs in a row turn it off, and your in-app notifications say so. The last {w.versions.length ? `${w.versions.length + 1} versions are` : "version is"} kept.</p>
      <button type="button" className="m-btn m-btn-sm m-btn-ghost w-btn-danger" onClick={() => window.confirm("Remove this workflow? Its runs stay in the log for 90 days.") && void post({ op: "remove", id }).then((ok) => ok && onGone())}>
        <WIc n="trash" /> Remove workflow
      </button>
    </Sheet>
  );
}

/** A sample opportunity through all four stages: what it would cost, and the draft to approve. Nothing spent or sent. */
function TestSheet({ run, label, ver, cfg, onClose }: { run: GraphRun; label?: string; ver: GraphVersion | null; cfg: SimpleCfg | null; onClose: () => void }) {
  const byNode = new Map(run.nodes.map((n) => [n.node, n]));
  // Each step under its own stage (Find their email is stage 02 with the rest of the research).
  const stageOf = (id: string): number => STAGE_OF[id] ?? 2;
  // Who the note is to, as the approval has it (with My Clay: the address the member's Clay found, private to them).
  const sendOut = run.nodes.find((n) => n.node === "s_send")?.output;
  const nodes = (ver?.nodes ?? []).filter((n) => byNode.has(n.id));
  const wouldSpend = run.nodes.reduce((s, n) => s + (typeof n.output?.["Would spend"] === "number" ? (n.output["Would spend"] as number) : 0), 0);
  const draft = run.nodes.find((n) => n.output && typeof n.output["Draft body"] === "string");
  const stages = cfg ? stageRows(cfg) : null;
  const icon = (s: string): WIconName => (s === "done" ? "check" : s === "waiting" ? "clock" : s === "failed" ? "x" : "stop");
  const groups = [1, 2, 3, 4].map((k) => nodes.filter((n) => (cfg ? stageOf(n.id) === k : k === 2)));
  return (
    <Sheet title="Test run" onClose={onClose} lg>
      {/* Which version ran: the one on the screen, unsaved changes included, said first. */}
      {label && (
        <p className="wf3-testwhich" role="status">
          {label}
        </p>
      )}
      <div className="wfs-cap wf3-testcap">
        <WIc n="check" className="w-ic" />
        <span>
          <b>A sample opportunity, through every stage. Nothing was spent or sent.</b> {wouldSpend ? `A live run would spend ${creditWords(wouldSpend)} here.` : "A live run would spend nothing here."}
        </span>
      </div>
      <ol className="wf3-test">
        {(stages ?? [{ n: "", cls: "g2", kicker: "Steps", lines: [] }]).map((s, i) => (
          <li key={s.n || i} className={s.cls}>
            <span className="wf3-mn">{s.n || "·"}</span>
            <div>
              <b>{s.kicker}</b>
              <ul>
                {(cfg ? groups[i] : nodes).map((n: GNode) => {
                  const r = byNode.get(n.id);
                  if (!r) return null;
                  return (
                    <li key={n.id} className={`wf3-ts ${r.status}`}>
                      <WIc n={icon(r.status)} />
                      <span>
                        <b>{n.name}</b> {r.note}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {cfg && s.n === "04" && !groups[3].length && (
                <ul>
                  {s.lines.map((l) => (
                    <li key={l} className="wf3-ts skipped">
                      <WIc n="clock" />
                      <span>
                        <b>{l}</b> After your tap. A test stops at the approval.
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {s.n === "03" && draft && (
                <div className="wf3-draft">
                  <span className="w-kicker">The draft you would approve</span>
                  {sendOut && (sendOut.To || sendOut["To name"]) ? (
                    <p className="wf3-to">
                      <span className="w-kicker">To</span> <b>{[sendOut["To name"], sendOut.To].filter(Boolean).map(String).join(", ")}</b>
                      {sendOut["Email from"] ? <ClaySource /> : null}
                    </p>
                  ) : null}
                  <b>{String(draft.output!["Draft subject"] ?? "")}</b>
                  <p>{String(draft.output!["Draft body"] ?? "")}</p>
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
    </Sheet>
  );
}

/* ---------------- runs ---------------- */

const RUN_NOUN = ["run", "runs"] as const;
const RUN_FILTER = { all: "All", waiting: "Waiting for you", failed: "Failed", done: "Done" } as const;

function Runs({ id, reload, catalog }: { id: string; reload: () => Promise<unknown>; catalog: CatItem[] }) {
  const toast = useToast();
  const c = useApp();
  const [rows, setRows] = useState<RunRow[] | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [filter, setFilter] = usePlace<"all" | "waiting" | "failed" | "done">(`workflows.runs.${id}`, "all");
  const [runId, setRunId] = usePlace<string | null>(`workflows.run.${id}`, null, { sheet: true });
  const [open, setOpen] = useState<RunView | null>(null);
  const load = useCallback(async () => {
    const r = await wf<{ runs: RunRow[] }>("GET", `?id=${encodeURIComponent(id)}&runs=1`);
    // A failed read is its own state (trust audit, 2026-12-04): Try again, never a skeleton that waits for ever, never "No runs yet".
    if (r.error) return setLoadErr(r.error), toast(r.error, true);
    setLoadErr(null);
    setRows(r.runs);
  }, [id, toast]);
  useEffect(() => {
    void load();
  }, [load]);
  const act = async (body: Record<string, unknown>) => {
    const r = await wf<{ message: string }>("POST", "", body);
    toast(r.error ?? r.message, !!r.error);
    await load();
    void reload();
  };
  const show = useCallback(
    async (runId: string) => {
      const x = await wf<RunView>("GET", `?id=${encodeURIComponent(id)}&run=${encodeURIComponent(runId)}`);
      if (x.error) return toast(x.error, true);
      setRunId(runId);
      setOpen({ run: x.run, names: x.names ?? {}, notes: x.notes ?? [], gmail: x.gmail ?? { on: false, granted: false, from: null } });
    },
    [id, toast, setRunId],
  );
  // The run that was open is open again: only read, nothing in it is answered.
  useEffect(() => {
    if (!runId) setOpen(null);
    else if (open?.run.id !== runId && rows?.some((r) => r.id === runId)) void show(runId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, !!rows]);
  const list = useMemo(() => (rows ?? []).filter((r) => filter === "all" || (filter === "waiting" ? r.status === "waiting" : filter === "failed" ? r.status === "failed" : r.status === "done")), [rows, filter]);
  if (!rows && loadErr) return <Failed what="The runs" error={loadErr} retry={() => void load()} />;
  if (!rows) return <Skel rows={3} />;
  if (!rows.length) return <div className="pr3-empty"><b className="w-h4">No runs yet</b><p className="w-help">Runs show here once it is live and Merlin sees the moment, or when you test it.</p></div>;
  const TONE: Record<string, Tone> = { waiting: "hot", failed: "hot", done: "forest", running: "co", stopped: "" };
  return (
    <>
      <p className="m-small wf3-runs-rule">{RUNS_LIST_LINE}</p>
      <Chips items={[{ k: "all", label: "All", n: rows.length }, { k: "waiting", label: "Waiting for you", n: rows.filter((r) => r.status === "waiting").length }, { k: "failed", label: "Failed", n: rows.filter((r) => r.status === "failed").length }, { k: "done", label: "Done", n: rows.filter((r) => r.status === "done").length }]} on={filter} set={setFilter} label="Show runs" />
      <MatchCount shown={list.length} total={rows.length} noun={RUN_NOUN} filter={filter === "all" ? null : RUN_FILTER[filter]} />
      {!list.length && <NoMatch noun={RUN_NOUN} filter={RUN_FILTER[filter]} total={rows.length} onShowAll={() => setFilter("all")} />}
      <div className="m-table wf-runs-t" role="table" aria-label="Runs" hidden={!list.length}>
        {list.map((r) => (
          <div key={r.id} className="m-tr" role="row" onClick={() => void show(r.id)}>
            <div className="m-co" role="cell">
              <div style={{ minWidth: 0 }}>
                <div className="m-name">
                  <span>{r.line}</span>
                </div>
                <small>
                  {new Date(r.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                  {r.test ? " · Test" : ""} · spent {creditWords(r.spent)}
                </small>
              </div>
            </div>
            <span role="cell">
              <St tone={TONE[r.status] ?? ""}>{r.status === "waiting" ? (r.waiting === "send" ? (r.notSent ? "Your move now: not sent yet" : "Waiting for your tap") : r.waiting === "cap" ? "At your monthly limit" : r.waiting === "limit" ? "At your daily limit" : r.waiting === "ask" ? "Asks you" : "Waiting") : r.status === "failed" ? "Failed" : r.status === "done" ? "Done" : r.status === "stopped" ? "Stopped" : "Running"}</St>
            </span>
            <div className="m-rowact w-racts m-ph-z" role="cell" onClick={(e) => e.stopPropagation()}>
              {r.status === "waiting" && (r.waiting === "cap" || r.waiting === "limit" || r.waiting === "ask") && (
                <>
                  <button type="button" className="m-btn m-btn-sm m-btn-primary" onClick={() => void act({ op: "answer", run: r.id, yes: true })}>
                    {r.waiting === "ask" ? "Yes" : "Say yes"}
                  </button>
                  <button type="button" className="m-btn m-btn-sm m-btn-ghost" onClick={() => void act({ op: "answer", run: r.id, yes: false })}>
                    {r.waiting === "ask" ? "No" : "Skip"}
                  </button>
                </>
              )}
              {r.status === "waiting" && r.waiting === "send" && (
                <button type="button" className="m-btn m-btn-sm m-btn-primary" aria-haspopup="dialog" onClick={() => void show(r.id)}>
                  {r.notSent ? "Finish connecting Gmail" : "Review and approve"}
                </button>
              )}
              {r.status === "failed" && (
                <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => void act({ op: "retry", id, run: r.id })}>
                  Retry from here
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      {open && (
        <RunSheet
          key={open.run.id}
          wfId={id}
          view={open}
          catalog={catalog}
          onClose={() => setRunId(null)}
          refresh={async () => {
            await show(open.run.id);
            await load();
            void reload();
          }}
          openMessages={() => c.openPage("messages")}
        />
      )}
    </>
  );
}

/* ---------------- one run: what happened, what waits on me, why it stopped ---------------- */

const STAGE_HEAD = ["", "When this happened", "Merlin did this", "I approve", "Merlin follows through"] as const;
const timeWords = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const NOTE_SAY = (n: RunNote): string | null =>
  n.status === "sent" || n.status === "replied"
    ? `Sent from your Gmail to ${n.to}${n.sentAt ? `, ${timeWords(n.sentAt)}` : ""}.`
    : n.status === "queued" || n.status === "sending"
      ? `Your note goes to ${n.to} in a moment.`
      : n.status === "grant"
        ? "Your note goes once you let Merlin send from your Gmail."
        : n.status === "held" || n.status === "failed" || n.status === "unsure"
          ? n.note || "It didn't go out."
          : null;

/**
 * One run as a timeline: its one state and why, the credits it was quoted and spent, what waits on
 * the member (a note to approve, a yes to credits, a question, a retry), then every step in the
 * order it happened. A note that waits is shown exactly as it would go (who it is to, the subject,
 * the text), sent with one tap from the member's own Gmail, with 30 seconds to undo.
 */
function RunSheet({ wfId, view, catalog, onClose, refresh, openMessages }: { wfId: string; view: RunView; catalog: CatItem[]; onClose: () => void; refresh: () => Promise<void>; openMessages: () => void }) {
  const toast = useToast();
  const { run, notes, gmail } = view;
  const names = useMemo(() => ({ ...Object.fromEntries(run.nodes.map((n) => [n.node, catalog.find((x) => x.type === n.type)?.name ?? "A step"])), ...view.names }), [run, catalog, view.names]);
  const sum = runSummary(run, names);
  const tl = runTimeline(run, names);
  const staged = tl.length > 0 && tl.every((e) => e.stage !== null);
  const waitingNote = run.wait?.kind === "send" ? notes.find((n) => (n.status === "draft" || n.status === "grant") && n.node === run.wait?.node) ?? null : null;
  const going = notes.find((n) => n.status === "queued") ?? null;
  const [busy, setBusy] = useState(false);
  const act = async (body: Record<string, unknown>) => {
    setBusy(true);
    const r = await wf<{ message: string }>("POST", "", body);
    setBusy(false);
    toast(r.error ?? r.message, !!r.error);
    await refresh();
  };
  return (
    <Sheet title="Run" label="One run: what happened, and what waits on you" onClose={onClose} lg>
      <div className="wf3-run-head">
        <St tone={sum.tone}>{sum.state}</St>
        <span className="m-small">
          {run.line} · {timeWords(run.at)}
          {run.test ? " · Test" : ""}
        </span>
      </div>
      <p className="wf3-run-why">{sum.why}</p>
      <p className="m-small wf3-run-cr">{sum.credits}</p>
      {going && <UndoBar note={going} onDone={refresh} />}
      {waitingNote && <ApproveNote runId={run.id} note={waitingNote} gmail={gmail} onDone={refresh} />}
      {sum.ask === "send" && !waitingNote && !run.test && (
        <div className="w-row">
          <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={openMessages}>
            Open the note in Messages
          </button>
        </div>
      )}
      {(sum.ask === "credits" || sum.ask === "question") && (
        <div className="w-row wf3-run-acts">
          <button type="button" className="m-btn m-btn-sm m-btn-primary" disabled={busy} onClick={() => void act({ op: "answer", run: run.id, yes: true })}>
            {sum.ask === "question" ? "Yes" : `Say yes · ${creditWords(run.wait?.credits ?? 0)}`}
          </button>
          <button type="button" className="m-btn m-btn-sm m-btn-ghost" disabled={busy} onClick={() => void act({ op: "answer", run: run.id, yes: false })}>
            {sum.ask === "question" ? "No" : "Skip, spend nothing"}
          </button>
        </div>
      )}
      {sum.ask === "retry" && (
        <div className="w-row wf3-run-acts">
          <button type="button" className="m-btn m-btn-sm m-btn-primary" disabled={busy} onClick={() => void act({ op: "retry", id: wfId, run: run.id })}>
            Retry from the step that failed
          </button>
        </div>
      )}
      <h3 className="w-kicker wf3-tl-h">What happened</h3>
      <ol className="wf3-tl" aria-label="The run, step by step">
        {tl.map((e, i) => {
          const n = run.nodes[i];
          const note = n.type === "act.send" ? notes.find((x) => x.node === e.node) ?? null : null;
          const noteSay = note ? NOTE_SAY(note) : null;
          // Sending isn't on, or the note was skipped: the text is still here, to send by hand.
          const preview = n.type === "act.send" && e.status === "skipped" && typeof n.output?.["Draft body"] === "string" ? { to: typeof n.output.To === "string" ? n.output.To : "", subject: String(n.output.Subject ?? ""), body: String(n.output["Draft body"]) } : null;
          return (
            <li key={i} className={`wf3-tl-i ${e.status}`}>
              {staged && (i === 0 || tl[i - 1].stage !== e.stage) && (
                <div className={`wf3-tl-stage g${e.stage}`}>
                  <span className="wf3-mn" aria-hidden>
                    0{e.stage}
                  </span>
                  <b>{STAGE_HEAD[e.stage ?? 0]}</b>
                </div>
              )}
              <div className="wf3-tl-row">
                <span className="wf3-tl-dot" aria-hidden>
                  <WIc n={e.status === "done" ? "check" : e.status === "waiting" ? "clock" : e.status === "failed" ? "x" : "stop"} />
                </span>
                <div className="wf3-tl-b">
                  <div className="wf3-tl-top">
                    <b>{e.name}</b>
                    <span className={`wf3-tl-st ${e.status}`}>{e.out && e.status === "done" ? e.out : e.words}</span>
                    {e.credits > 0 && <span className="wf-pill cr">{creditWords(e.credits)}</span>}
                    <time dateTime={e.at}>{timeWords(e.at)}</time>
                  </div>
                  {e.note && <p>{e.note}</p>}
                  {noteSay && <p className="wf3-tl-note">{noteSay}</p>}
                  {preview &&
                    (gmailComposeUrl(preview.to, preview.subject, preview.body) ? (
                      <a className="w-link" href={gmailComposeUrl(preview.to, preview.subject, preview.body)!} target="_blank" rel="noreferrer">
                        Open in Gmail to send it yourself <WIc n="ext" />
                      </a>
                    ) : (
                      <p className="w-help">{noEmailWords(null)} Merlin found no address for this note, so it wasn&apos;t opened in Gmail.</p>
                    ))}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </Sheet>
  );
}

const EMAIL_OK = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * The note a run asks about, exactly as it would go: who it is from and to, the subject, the text.
 * One tap approves it and it goes from the member's own Gmail (lib/send: the address, the daily
 * limit and one send per note are checked there, and there are 30 seconds to undo). Without Gmail
 * connected for sending, the tap asks Google once and comes back; Open in Gmail works once To has their address.
 */
function ApproveNote({ runId, note, gmail, onDone }: { runId: string; note: RunNote; gmail: GmailState; onDone: () => Promise<void> }) {
  const toast = useToast();
  const [to, setTo] = useState(note.to);
  const [subject, setSubject] = useState(note.subject ?? "");
  const [body, setBody] = useState(note.body ?? "");
  const [busy, setBusy] = useState(false);
  const toOk = EMAIL_OK.test((note.to || to).trim());
  const ready = toOk && subject.trim().length > 0 && body.trim().length > 0;
  const stuck = note.status === "grant";
  const tap = async (yes: boolean, myself = false) => {
    if (busy) return;
    setBusy(true);
    const r = await wf<{ message: string; grant?: string | null }>("POST", "", { op: "answer", run: runId, yes, ...(myself ? { myself: true } : yes ? { to: to.trim(), subject, body } : {}) });
    if (r.error) {
      setBusy(false);
      return toast(r.error, true);
    }
    // Google's permission to send, asked once: there and back to this page, and the note goes.
    if (yes && r.grant) return void (window.location.href = `${r.grant}&back=${encodeURIComponent("/?p=alerts")}`);
    toast(yes && !myself ? "Your note goes from your Gmail in 30 seconds." : r.message);
    await onDone();
    setBusy(false);
  };
  return (
    <section className="wf3-approve" aria-label="The note you are approving">
      <div className="w-kicker">The note you are approving</div>
      <dl className="wf3-ap-meta">
        <div>
          <dt>From</dt>
          <dd>{gmail.granted ? gmail.from ?? "Your Gmail" : "Your Gmail, once it is connected"}</dd>
        </div>
        <div>
          <dt>To</dt>
          <dd>{note.to ? (note.toName ? `${note.toName} <${note.to}>` : note.to) : <input className="w-in" type="email" inputMode="email" autoComplete="off" aria-label="Who it is to: their email address" placeholder="Their email address" value={to} onChange={(e) => setTo(e.target.value)} />}</dd>
        </div>
      </dl>
      {!note.to && <p className="w-help">Merlin has no address open for who decides here. Type it, and it is used for this note only.</p>}
      <label className="w-field">
        <span>Subject</span>
        <input className="w-in" value={subject} maxLength={160} onChange={(e) => setSubject(e.target.value)} />
      </label>
      <label className="w-field">
        <span>Note</span>
        <textarea className="w-ta wf3-ap-body" value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      {stuck && (
        <p className="wf3-notsent" role="status">
          <b>Not sent yet: finish connecting Gmail.</b> You approved this note, but Google hasn&apos;t given Merlin the permission to send, so nothing went out and nothing follows it.
        </p>
      )}
      {!gmail.granted && !stuck && (
        <p className="wf3-gmail-off" role="status">
          Gmail isn&apos;t connected for sending yet. Google asks you once to let Merlin send from your Gmail, then you come back here and it sends. Or open the note in Gmail and send it yourself.
        </p>
      )}
      <div className="w-row wf3-ap-acts">
        <button type="button" className="m-btn m-btn-sm m-btn-primary" disabled={busy || !ready} aria-busy={busy || undefined} onClick={() => void tap(true)}>
          <WIc n="send" /> {gmail.granted ? "Approve and send" : stuck ? "Finish connecting Gmail" : "Connect Gmail and send"}
        </button>
        <button type="button" className="m-btn m-btn-sm m-btn-ghost" disabled={busy} onClick={() => void tap(false)}>
          Skip
        </button>
        <span className="w-sp" />
        {gmailComposeUrl(note.to || to, subject, body) ? (
          <a className="m-btn m-btn-sm m-btn-secondary" href={gmailComposeUrl(note.to || to, subject, body)!} target="_blank" rel="noreferrer">
            Open in Gmail <WIc n="ext" />
          </a>
        ) : (
          <NoEmail first={note.toName ? note.toName.split(" ")[0] : null} name={note.toName} look="ui3" />
        )}
        <button type="button" className="m-btn m-btn-sm m-btn-ghost" disabled={busy} title="You sent it from your own Gmail: Merlin sends nothing and carries on" onClick={() => void tap(true, true)}>
          I sent it myself
        </button>
      </div>
      <p className="m-small">
        {/* "From your own Gmail" only once Gmail is connected for sending (features audit F33/17); the line above says how otherwise. */}
        {!toOk ? "Add their email address to send it." : gmail.granted ? "Merlin sends only what you approve, from your own Gmail. You have 30 seconds to undo it." : "Nothing goes out until you approve it."}
        {note.expiresAt ? ` Skipped if you don't answer by ${timeWords(note.expiresAt)}.` : ""}
      </p>
    </section>
  );
}

/** The 30 seconds after Approve and send: when it goes, and Undo. After Undo nothing was sent and the run stops there. */
function UndoBar({ note, onDone }: { note: RunNote; onDone: () => Promise<void> }) {
  const toast = useToast();
  const due = note.sendAt ? Date.parse(note.sendAt) : 0;
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const left = Math.max(0, Math.ceil((due - now) / 1000));
  useEffect(() => {
    if (left <= 0) {
      // It is with Gmail now: read the run again, so it says Sent.
      const t = setTimeout(() => void onDone(), 1800);
      return () => clearTimeout(t);
    }
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [left <= 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const undo = async () => {
    setBusy(true);
    const r = await sendApi<{ message: string }>({ op: "cancel", id: note.id });
    toast(r.error ?? r.message, !!r.error);
    await onDone();
    setBusy(false);
  };
  return (
    <div className="wf3-undo" role="status">
      <span>{left > 0 ? `Sending to ${note.to} from your Gmail in ${left} ${left === 1 ? "second" : "seconds"}.` : `Sending to ${note.to} from your Gmail now.`}</span>
      {left > 0 && (
        <button type="button" className="m-btn m-btn-sm m-btn-secondary" disabled={busy} onClick={() => void undo()}>
          <WIc n="undo" /> Undo
        </button>
      )}
    </div>
  );
}
