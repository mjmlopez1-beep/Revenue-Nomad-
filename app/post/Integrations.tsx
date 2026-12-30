"use client";

/**
 * Integrations: alerts in Slack (and other tools by webhook), and the Claude connector.
 * Page key `integrations`; the old `?p=claude` opens it at the Claude section.
 *
 * Slack connects with "Add to Slack" (Revenue Nomad's Merlin Alerts app, incoming-webhook scope
 * only, /api/integrations/slack/start) when the server has SLACK_CLIENT_ID and
 * SLACK_CLIENT_SECRET, or with an incoming webhook the member makes in their own workspace and
 * pastes. Either way the URL is sent a test message before it's saved, and the page only ever
 * gets it back masked. Reads and writes /api/integrations.
 */
import { planShow } from "@/lib/soon";
import { untilTrialEnds } from "@/lib/trialEnd";
import { Loading } from "./states";
import { SLACK } from "@/lib/externalSteps";
import { ServiceIcon } from "../ui/ServiceIcon";
import { SlackConnect } from "../ui/SlackConnect";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { IconChevron, useToast, errorText } from "../ui/shared";
import { useCopy } from "./Credits";
import { UseInClaude } from "./UseInClaude";
import { ProRow, UpgradeNote } from "./Billing";
import { useUi } from "./ui";
import type { DestView, IntegrationsView } from "@/lib/notify/types";
import { ClaudeNetworkPrompt, GoogleG, GoogleSection } from "./network/Network"; // [google network]
import { useNetwork } from "./network/useNetwork";
import { ConnectedApps } from "./ConnectedApps";
import { GranolaMark, GranolaSection } from "./GranolaSection";
import { ClayCard } from "./clay/Clay";
import { useGranola } from "./granolaClient";
import { claudePick, googlePick, granolaPick, slackPick, type AppGrant, type PickStatus } from "./integrationsModel";
import { VoicePrompt } from "./Voice";
import "./connect.css";
import "./pages.css";
import "./integrations.css";
import { Prop } from "../ui/fractions/lazy";
import { FEATURE_NAME } from "@/lib/radar/types";
import { Chip, PageHead } from "../ui/system";

const WEBHOOK_EXAMPLE = JSON.stringify(
  {
    source: "Merlin",
    event: "message",
    count: 1,
    title: "Ana sent you a message about your seat at Acme",
    lines: ["“Saw you led marketing at Acme. Could we trade notes on their board?”"],
    url: "https://…/?p=messages&m=…",
    sentAt: "2026-11-17T15:04:05.000Z",
  },
  null,
  2,
);

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(new Date(iso).getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });

type Answer = { message?: string; view?: IntegrationsView; error?: string };

/**
 * ?slack=connected|denied|failed from the "Add to Slack" callback. Read when this file loads,
 * before the page rewrites its address, and shown once.
 */
type SlackNotice = "connected" | "confirm" | "denied" | "failed";
let slackNotice: SlackNotice | null = (() => {
  if (typeof window === "undefined") return null;
  const v = new URLSearchParams(window.location.search).get("slack");
  return v === "connected" || v === "confirm" || v === "denied" || v === "failed" ? v : null;
})();
const NOTICE_WORDS: Record<SlackNotice, string> = {
  connected: "Merlin sent a test message to your Slack channel.",
  confirm: "Check the channel below, then say yes. Nothing has been posted yet.",
  denied: "You cancelled in Slack, so nothing was connected. Try again whenever you like.",
  failed: "Merlin couldn't connect Slack, so nothing was saved. Try Add to Slack again, or connect a webhook URL yourself.",
};

/**
 * A shared channel the member picked on Slack's page, shown by name before anything is posted
 * there (owner QA audit 2026-12-10, REL-1). Yes sends the test message and turns alerts on for
 * it. Used by this page and by Settings (settings/Connections.tsx).
 */
export function SlackWaiting({ w, busy, onYes, onNo }: { w: { channel: string | null; team: string | null }; busy: boolean; onYes: () => void; onNo: () => void }) {
  const ch = w.channel ?? "the channel you picked";
  return (
    <div className="in-wait" role="group" aria-label={`Post your alerts to ${ch}?`}>
      <strong className="in-wait-h">
        Post your alerts to {ch}
        {w.team ? ` in ${w.team}` : ""}?
      </strong>
      <span>Everyone in {ch} will see every alert Merlin posts there. Nothing has been posted yet. For alerts only you see, pick a direct message to yourself in Slack.</span>
      <span className="in-wait-acts">
        <button type="button" className="btn btn-pine btn-sm" disabled={busy} aria-busy={busy} onClick={onYes}>
          {busy ? "Connecting" : `Yes, post to ${ch}`}
        </button>
        <a className="btn btn-sm" href="/api/integrations/slack/start">
          Pick another channel
        </a>
        <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={onNo}>
          Do not connect
        </button>
      </span>
    </div>
  );
}

async function call(body: Record<string, unknown>): Promise<Answer> {
  try {
    const r = await fetch("/api/integrations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = (await r.json().catch(() => ({}))) as Answer;
    return r.ok ? j : { error: errorText(r.status, j.error, "That didn't go through. Try again.") };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}

export function SlackMark() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden focusable="false">
      <path fill="#E01E5A" d="M5.04 15.12a2.52 2.52 0 1 1-2.52-2.52h2.52v2.52Zm1.27 0a2.52 2.52 0 1 1 5.04 0v6.36a2.52 2.52 0 1 1-5.04 0v-6.36Z" />
      <path fill="#36C5F0" d="M8.83 5.04a2.52 2.52 0 1 1 2.52-2.52v2.52H8.83Zm0 1.27a2.52 2.52 0 1 1 0 5.04H2.52a2.52 2.52 0 1 1 0-5.04h6.31Z" />
      <path fill="#2EB67D" d="M18.96 8.83a2.52 2.52 0 1 1 2.52 2.52h-2.52V8.83Zm-1.27 0a2.52 2.52 0 1 1-5.04 0V2.52a2.52 2.52 0 1 1 5.04 0v6.31Z" />
      <path fill="#ECB22E" d="M15.17 18.96a2.52 2.52 0 1 1-2.52 2.52v-2.52h2.52Zm0-1.27a2.52 2.52 0 1 1 0-5.04h6.31a2.52 2.52 0 1 1 0 5.04h-6.31Z" />
    </svg>
  );
}
/** Slack's four-color mark for the "Add to Slack" button, drawn here (Slack's own assets aren't hotlinked). */
export function SlackGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden focusable="false" className="in-addslack-g">
      <path fill="#E01E5A" d="M5.04 15.12a2.52 2.52 0 1 1-2.52-2.52h2.52v2.52Zm1.27 0a2.52 2.52 0 1 1 5.04 0v6.36a2.52 2.52 0 1 1-5.04 0v-6.36Z" />
      <path fill="#36C5F0" d="M8.83 5.04a2.52 2.52 0 1 1 2.52-2.52v2.52H8.83Zm0 1.27a2.52 2.52 0 1 1 0 5.04H2.52a2.52 2.52 0 1 1 0-5.04h6.31Z" />
      <path fill="#2EB67D" d="M18.96 8.83a2.52 2.52 0 1 1 2.52 2.52h-2.52V8.83Zm-1.27 0a2.52 2.52 0 1 1-5.04 0V2.52a2.52 2.52 0 1 1 5.04 0v6.31Z" />
      <path fill="#ECB22E" d="M15.17 18.96a2.52 2.52 0 1 1-2.52 2.52v-2.52h2.52Zm0-1.27a2.52 2.52 0 1 1 0-5.04h6.31a2.52 2.52 0 1 1 0 5.04h-6.31Z" />
    </svg>
  );
}
function ClaudeMark() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden focusable="false">
      <g stroke="#D97757" strokeWidth="2.6" strokeLinecap="round">
        <path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4" />
      </g>
    </svg>
  );
}
function HookMark() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 7a3 3 0 1 1 4.5 2.6L10 16" />
      <path d="M6.5 13.5A3 3 0 1 0 10 18h7" />
      <path d="M17 12a3 3 0 1 1 0 6" />
    </svg>
  );
}

/** One card on the top row: the mark, the name, what it does, its honest status, and a tap that goes to its section. */
function PickCard({ mark, name, desc, st, onClick }: { mark: ReactNode; name: string; desc: string; st: PickStatus; onClick: () => void }) {
  return (
    <button type="button" className="tp-card in-pick" onClick={onClick} data-pick={name.toLowerCase()} data-status={st.chip}>
      <span className="in-mark" aria-hidden>
        {mark}
      </span>
      <span className="in-pick-t">
        <span className="in-pick-h">{name}</span>
        <span className="in-pick-d">{desc}</span>
        {st.line && <span className="in-pick-s">{st.line}</span>}
      </span>
      <Chip tone={st.tone}>{st.chip}</Chip>
    </button>
  );
}

/** A connected URL: where it goes, when, and Send a test and Remove (Remove asks once, inline). */
function Connected({ d, label, onTest, onRemove, busy }: { d: DestView; label: string; onTest: () => void; onRemove: () => void; busy: string | null }) {
  const [asking, setAsking] = useState(false);
  const trouble = d.broken || !!d.problem;
  return (
    <div className="in-conn">
      <div className="in-conn-top">
        <Chip tone={trouble ? "outline" : "mint"}>{d.broken ? "Stopped" : trouble ? "Last try failed" : "Connected"}</Chip>
        <code className="raw in-masked" title="Only the end of the URL is shown. The rest stays on Merlin's side.">
          {d.masked}
        </code>
      </div>
      {d.channel && (
        <p className="in-conn-where">
          Posting to <strong>{d.channel}</strong>
          {d.team ? (
            <>
              {" "}
              in <strong>{d.team}</strong>
            </>
          ) : null}
        </p>
      )}
      <p className="in-conn-meta">
        {label} since {day(d.addedAt)}
        {d.lastOkAt ? `. Last post went through ${day(d.lastOkAt)}.` : "."}
      </p>
      {d.problem && (
        <p className="in-problem" role="status">
          {d.problem}
          {d.broken ? " Alerts to it have stopped. Remove it and connect a new URL." : ""}
        </p>
      )}
      {asking ? (
        <div className="in-ask" role="group" aria-label={`Remove ${label}`}>
          <span>Remove it? Alerts stop at once.</span>
          <button type="button" className="btn btn-pine" onClick={onRemove} aria-busy={busy === "remove"} disabled={!!busy}>
            {busy === "remove" ? "Removing" : "Remove"}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setAsking(false)} disabled={!!busy}>
            Keep it
          </button>
        </div>
      ) : (
        <div className="in-actions">
          <button type="button" className="btn" onClick={onTest} aria-busy={busy === "test"} disabled={!!busy || d.broken}>
            {busy === "test" ? "Sending" : "Send a test"}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setAsking(true)} disabled={!!busy}>
            Remove
          </button>
        </div>
      )}
    </div>
  );
}

/** Tools people name instead of pasting their webhook, and where that tool's URL starts. */
const TOOL_HOOKS: Record<string, [string, string]> = {
  zapier: ["Zapier", "https://hooks.zapier.com/"],
  make: ["Make", "https://hook."],
  slack: ["Slack", "https://hooks.slack.com/"],
  n8n: ["n8n", "https://"],
};

/**
 * What's wrong with a pasted URL before the server sees it, in the app's words (the browser's
 * own "Please enter a URL" bubble is off). Null when it looks like a URL worth trying.
 */
export function pasteProblem(raw: string, field: "slack" | "webhook"): string | null {
  const t = raw.trim();
  const start = field === "slack" ? "https://hooks.slack.com/" : "https://";
  const from = field === "slack" ? "Slack" : "your tool";
  if (!t) return `Paste the webhook URL from ${from}. It starts with ${start}.`;
  if (/^https?:\/\//i.test(t)) return null;
  const tool = TOOL_HOOKS[t.toLowerCase()];
  if (tool && (field === "webhook" || tool[0] === "Slack")) return `That's the name of the tool. Paste the webhook URL ${tool[0]} gives you. It starts with ${tool[1]}${tool[1].endsWith("/") ? "" : "…"}`;
  return `That isn't a webhook URL. Paste the whole URL from ${from}. It starts with ${start}.`;
}

/** Paste a URL and connect it. A problem shows under the field and stays until the URL changes. */
export function ConnectForm({
  id,
  label,
  placeholder,
  button,
  busy,
  onConnect,
  hint,
  field,
}: {
  id: string;
  label: string;
  placeholder: string;
  button: string;
  busy: boolean;
  /** Resolves to the server's error, or null once it connected. */
  onConnect: (url: string) => Promise<string | null>;
  hint?: ReactNode;
  field: "slack" | "webhook";
}) {
  const [url, setUrl] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const describedBy = [err ? `${id}-err` : null, hint ? `${id}-hint` : null].filter(Boolean).join(" ") || undefined;
  return (
    <form
      className="in-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        const bad = pasteProblem(url, field);
        if (bad) {
          setErr(bad);
          input.current?.focus();
          return;
        }
        void onConnect(url.trim()).then((problem) => {
          if (problem) {
            setErr(problem);
            input.current?.focus();
          } else {
            setErr(null);
            setUrl("");
          }
        });
      }}
    >
      <label className="in-label" htmlFor={id}>
        {label}
      </label>
      <div className="in-row">
        <input
          ref={input}
          id={id}
          className={`input raw in-input${err ? " bad" : ""}`}
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            if (err) setErr(null);
          }}
          aria-invalid={!!err}
          aria-describedby={describedBy}
        />
        <button type="submit" className="btn btn-pine" aria-busy={busy} disabled={busy} aria-label={busy ? undefined : button}>
          {busy ? "Checking" : field === "slack" ? <SlackConnect /> : button}
        </button>
      </div>
      {err && (
        <p className="in-err" id={`${id}-err`} role="alert">
          {err}
        </p>
      )}
      {hint && (
        <p className="in-hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
    </form>
  );
}

/** The paste-a-webhook steps: open when there's no "Add to Slack", folded under it when there is. */
function ManualSlack({ open, children }: { open: boolean; children: ReactNode }) {
  if (open) return <>{children}</>;
  return (
    <details className="in-details in-manual">
      <summary>Or connect a webhook URL yourself</summary>
      {children}
    </details>
  );
}

export function Integrations({
  onBack,
  onCredits,
  section,
  onNetwork,
  onNotifications,
  onAgent,
}: {
  onBack: () => void;
  onCredits: () => void;
  section?: "claude" | "slack";
  onNetwork?: () => void;
  /** Notifications: what goes to Slack, and how often, is chosen there (one place for every email and post). */
  onNotifications?: () => void;
  /**
   * The new look (Settings): the member's agents, connecting one, the tools' switches and the daily
   * limit live on Agent access (agent/AgentAccess.tsx), so the Claude section points there and keeps
   * only the prompts for the member's network and writing voice. Left out: the old look's section.
   */
  onAgent?: () => void;
}) {
  const toast = useToast();
  const copy = useCopy();
  // Billing live only (Me.plan): Pro's alerts locked on Free, marked in the trial.
  const plan = useUi().me.plan;
  const [view, setView] = useState<IntegrationsView | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const claudeRef = useRef<HTMLElement>(null);
  const slackRef = useRef<HTMLElement>(null);
  // The top row's other statuses: assistants with an active grant (GET /api/oauth/apps), Google (RN_GOOGLE), Granola (RN_GRANOLA).
  const [apps, setApps] = useState<AppGrant[] | null>(null);
  const net = useNetwork();
  const gr = useGranola();
  const [notice, setNotice] = useState<SlackNotice | null>(null);
  // The "Add to Slack" answer: shown once, and taken off the address so a reload doesn't show it again.
  useEffect(() => {
    if (!slackNotice) return;
    setNotice(slackNotice);
    slackNotice = null;
    try {
      const u = new URL(window.location.href);
      if (u.searchParams.has("slack")) {
        u.searchParams.delete("slack");
        window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
      }
    } catch {}
  }, []);

  useEffect(() => {
    let live = true;
    fetch("/api/oauth/apps", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { apps: [] }))
      .then((j: { apps?: AppGrant[] }) => live && setApps(j.apps ?? []))
      .catch(() => live && setApps([]));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    let live = true;
    fetch("/api/integrations", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: { view: IntegrationsView }) => live && setView(j.view))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);
  // The old "Use it in Claude" link opens here at the Claude section, once the Slack part above it has its height.
  const jumped = useRef(false);
  const ready = view !== null || failed;
  useEffect(() => {
    if (section !== "claude" || !ready || jumped.current) return;
    jumped.current = true;
    requestAnimationFrame(() => claudeRef.current?.scrollIntoView({ block: "start" }));
  }, [section, ready]);

  const run = async (key: string, body: Record<string, unknown>) => {
    setBusy(key);
    const r = await call(body);
    setBusy(null);
    if (r.view) setView(r.view);
    if (r.error) toast(r.error, true);
    else if (r.message && r.message !== "Saved.") toast(r.message);
    return !r.error;
  };
  /** Connecting: a refusal goes under the field (ConnectForm), not in a toast that covers it. */
  const connect = async (key: string, body: Record<string, unknown>): Promise<string | null> => {
    setBusy(key);
    const r = await call(body);
    setBusy(null);
    if (r.view) setView(r.view);
    if (r.error) return r.error;
    if (r.message && r.message !== "Saved.") toast(r.message);
    return null;
  };
  const jump = (el: HTMLElement | null) => el?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });

  const slack = view?.slack ?? null;
  const hook = view?.webhook ?? null;
  const anyOn = !!(slack || hook);
  const googleSt = googlePick(net.off ? { on: false } : net.view, net.failed);
  const granolaSt = granolaPick(gr.status, gr.failed);
  const jumpTo = (id: string) => jump(document.getElementById(id));

  return (
    <div className="page-narrow in-page">
      <PageHead title="Integrations" lead="Get a Slack post when something needs you, and ask the table from Claude in your own words." art={<Prop name="join" height={72} on="bg" />} />

      <div className="in-picks">
        <PickCard
          mark={<ServiceIcon service="slack" size={24} fallback={<SlackMark />} />}
          name="Slack"
          desc="Alerts for new open roles in your function, new messages, and fractionals who engage your seats."
          st={slackPick(view)}
          onClick={() => jump(slackRef.current)}
        />
        <PickCard mark={<ServiceIcon service="claude" size={24} fallback={<ClaudeMark />} />} name="Claude" desc="Ask the table from Claude, ChatGPT, Claude Code or Cursor. It asks before it spends a credit." st={claudePick(apps)} onClick={() => (onAgent ? onAgent() : jump(claudeRef.current))} />
        {googleSt && <PickCard mark={<ServiceIcon service="google" size={22} />} name="Google" desc="Who you already know at companies on Merlin, from your calendar and contacts." st={googleSt} onClick={() => jumpTo("google")} />}
        {granolaSt && <PickCard mark={<GranolaMark />} name="Granola" desc="Start a proposal from a call Granola recorded." st={granolaSt} onClick={() => jumpTo("granola")} />}
      </div>

      {/* Enrich with Clay (RN_CLAY): the member's own Clay, connected here only. */}
      <ClayCard />

      <section className="in-section" id="slack" ref={slackRef} aria-labelledby="in-slack-h">
        <h2 className="in-h" id="in-slack-h">
          Alerts in Slack
        </h2>
        <UpgradeNote from="slack" trial={untilTrialEnds(plan) ? `Every alert in Slack is Pro, yours ${untilTrialEnds(plan)}. On Free, Slack gets the weekly post of new roles.` : undefined}>
          {planShow().freeSlack ? "On Free, Slack gets one company a day, name hidden. Pro sends every company, with names." : "On Free, Slack gets the weekly post of new roles. Pro sends every alert: messages, your seats, and roles as they open."}
        </UpgradeNote>
        {notice && (
          <div className={`in-notice${notice === "connected" || notice === "confirm" ? " ok" : ""}`} role="status">
            <p>{NOTICE_WORDS[notice]}</p>
            <button type="button" className="btn btn-ghost in-notice-x" onClick={() => setNotice(null)} aria-label="Dismiss">
              OK
            </button>
          </div>
        )}
        {failed ? (
          <p className="in-problem">Merlin couldn&apos;t load your alerts. Refresh the page to try again.</p>
        ) : !view ? (
          <Loading line="Loading your alerts" shape="lines" />
        ) : !view.allowed ? (
          <section className="tp-card">
            <p className="cr-note">Alerts in Slack aren&apos;t part of your plan.</p>
          </section>
        ) : (
          <>
            <section className="tp-card in-card" aria-labelledby="in-slack-card">
              <div className="in-card-h">
                <span className="in-mark in-mark-sm" aria-hidden>
                  <SlackMark />
                </span>
                <h3 className="tp-card-h" id="in-slack-card">
                  Slack
                </h3>
              </div>
              {view.slackWaiting && (
                <SlackWaiting
                  w={view.slackWaiting}
                  busy={busy === "slack:confirm"}
                  onYes={() => void run("slack:confirm", { op: "confirmSlack" })}
                  onNo={() => void run("slack:drop", { op: "dropSlack" })}
                />
              )}
              {slack ? (
                <Connected
                  d={slack}
                  label={slack.kind === "workflow" ? "Posting to a Slack workflow" : slack.channel ? "Connected" : "Posting to Slack"}
                  busy={busy?.startsWith("slack:") ? busy.slice(6) : null}
                  onTest={() => void run("slack:test", { op: "test", field: "slack" })}
                  onRemove={() => void run("slack:remove", { op: "remove", field: "slack" })}
                />
              ) : (
                <>
                  {view.slackApp && (
                    <div className="in-addslack-wrap">
                      <a className="btn btn-pine in-addslack" href="/api/integrations/slack/start">
                        <SlackGlyph />
                        Add to Slack
                      </a>
                      <p className="in-hint">Slack asks which channel Merlin can post to. It can't do anything else.</p>
                    </div>
                  )}
                  <ManualSlack open={!view.slackApp}>
                  <p className="cr-note">It takes about three minutes. You make a small app in your own Slack, so the alerts go to the channel or DM you pick, and nobody at Merlin can read your Slack.</p>
                  <ol className="uc-steps in-steps">
                    {SLACK.steps.map((t, k) => (
                      <li key={k}>
                        <SlackStep text={t} />
                      </li>
                    ))}
                  </ol>
                  <ConnectForm
                    id="in-slack-url"
                    label="Slack webhook URL"
                    placeholder="https://hooks.slack.com/services/…"
                    button="Connect Slack"
                    busy={busy === "slack:connect"}
                    field="slack"
                    onConnect={(url) => connect("slack:connect", { op: "connect", field: "slack", url })}
                    hint="Workflow Builder webhooks work too. They start with https://hooks.slack.com/workflows/."
                  />
                  <p className="uc-tip in-alt">
                    {SLACK.shortWay}
                  </p>
                  </ManualSlack>
                </>
              )}
            </section>

            {anyOn && (
              <section className="tp-card in-card in-to-nt" aria-labelledby="in-alerts-h">
                <div>
                  <h3 className="tp-card-h" id="in-alerts-h">
                    What you get alerts for
                  </h3>
                  <p className="cr-note">Choose which alerts come to Slack, and {FEATURE_NAME} apart from its email, in {onAgent ? "Alerts" : "Notifications"}.</p>
                </div>
                {onNotifications && (
                  <button type="button" className="btn" onClick={onNotifications}>
                    {onAgent ? "Open Alerts" : "Open Notifications"}
                  </button>
                )}
              </section>
            )}

            <section className="tp-card in-card" aria-labelledby="in-hook-h">
              <div className="in-card-h">
                <span className="in-mark in-mark-sm in-mark-hook" aria-hidden>
                  <HookMark />
                </span>
                <h3 className="tp-card-h" id="in-hook-h">
                  Other tools
                </h3>
              </div>
              {hook ? (
                <Connected
                  d={hook}
                  label="Posting to your webhook"
                  busy={busy?.startsWith("webhook:") ? busy.slice(8) : null}
                  onTest={() => void run("webhook:test", { op: "test", field: "webhook" })}
                  onRemove={() => void run("webhook:remove", { op: "remove", field: "webhook" })}
                />
              ) : (
                <>
                  <p className="cr-note">Send the same alerts to Zapier, Make or any tool that takes a webhook. Make a webhook trigger there, then paste its URL here.</p>
                  <ConnectForm
                    id="in-hook-url"
                    label="Webhook URL"
                    placeholder="https://hooks.zapier.com/hooks/catch/…"
                    button="Connect webhook"
                    busy={busy === "webhook:connect"}
                    field="webhook"
                    onConnect={(url) => connect("webhook:connect", { op: "connect", field: "webhook", url })}
                    hint="It has to start with https://. Merlin sends a test post first."
                  />
                </>
              )}
              <details className="in-details">
                <summary>What Merlin sends</summary>
                <p className="in-hint">One JSON post for each alert, with content-type application/json. A 2xx answer counts as delivered. Merlin doesn&apos;t follow redirects and wait at most 5 seconds.</p>
                <pre className="uc-code uc-block raw">{WEBHOOK_EXAMPLE}</pre>
                <dl className="in-fields">
                  <div>
                    <dt className="raw">event</dt>
                    <dd>roles, message, seat or test</dd>
                  </div>
                  <div>
                    <dt className="raw">count</dt>
                    <dd>How many events the post covers. More than one when they came within 15 minutes.</dd>
                  </div>
                  <div>
                    <dt className="raw">title</dt>
                    <dd>The headline, one sentence</dd>
                  </div>
                  <div>
                    <dt className="raw">lines</dt>
                    <dd>One to three short lines of detail</dd>
                  </div>
                  <div>
                    <dt className="raw">url</dt>
                    <dd>The exact place in Merlin. It opens for whoever is signed in, so it&apos;s safe to share.</dd>
                  </div>
                  <div>
                    <dt className="raw">sentAt</dt>
                    <dd>When Merlin sent it, in UTC</dd>
                  </div>
                </dl>
              </details>
            </section>
            <p className="in-hint in-secret">A webhook URL works like a password for its channel. Merlin keeps it on its side and only shows its last four characters.</p>
          </>
        )}
      </section>

      {/* [google network] Google Calendar and Contacts (nothing with RN_GOOGLE off). */}
      <GoogleSection onNetwork={onNetwork ?? onBack} />

      {/* Granola: Connect Granola (or a personal API key as the fallback), for starting a proposal from a call (nothing with RN_GRANOLA off). */}
      <GranolaSection />

      {onAgent ? (
        <section className="in-section" id="claude" ref={claudeRef} aria-labelledby="in-claude-h">
          <h2 className="in-h" id="in-claude-h">
            Your agents
          </h2>
          <section className="tp-card in-card in-to-nt" aria-labelledby="in-agent-h">
            <div>
              <h3 className="tp-card-h" id="in-agent-h">
                Agent access
              </h3>
              <p className="cr-note">Connect Claude, ChatGPT, Claude Code or Cursor, switch their tools on or off, set a daily spend limit and see what they did.</p>
            </div>
            <button type="button" className="btn" onClick={onAgent}>
              Open Agent access
            </button>
          </section>
          {/* [google network] the prompt for adding a Gmail network through the member's own Claude. */}
          <ClaudeNetworkPrompt />
          {/* Your writing voice: the prompt for a member's own Claude to learn it from their sent mail (Voice.tsx). */}
          <VoicePrompt />
        </section>
      ) : (
        <section className="in-section" id="claude" ref={claudeRef} aria-labelledby="in-claude-h">
          <h2 className="in-h" id="in-claude-h">
            Use it in Claude
          </h2>
          <ProRow
            from="claude"
            title="No daily cap"
            free="On Free, Claude can ask Merlin 20 times a day. Pro has no daily cap."
            desc={untilTrialEnds(plan) ? `Claude can ask Merlin as often as you need ${untilTrialEnds(plan)}. On Free it's 20 times a day.` : "Claude can ask Merlin as often as you need."}
          />
          {/* The assistants connected now, each with Disconnect (the top row's Claude chip follows this list). */}
          <ConnectedApps onApps={setApps} />
          <UseInClaude embedded onBack={onBack} onCredits={onCredits} />
          {/* [google network] the prompt for adding a Gmail network through the member's own Claude. */}
          <ClaudeNetworkPrompt />
          {/* Your writing voice: the prompt for a member's own Claude to learn it from their sent mail (Voice.tsx). */}
          <VoicePrompt />
        </section>
      )}
    </div>
  );
}

/** One of Slack's steps (lib/externalSteps.ts), with api.slack.com/apps as a link and the scope's name in code type. */
function SlackStep({ text }: { text: string }) {
  return (
    <>
      {text.split(/(api\.slack\.com\/apps|incoming-webhook(?=\s))/).map((p, k) =>
        p === SLACK.appsLabel ? (
          <a key={k} href={SLACK.appsUrl} target="_blank" rel="noreferrer" className="in-link">
            {p}
          </a>
        ) : p === "incoming-webhook" ? (
          <span key={k} className="raw">
            {p}
          </span>
        ) : (
          p
        ),
      )}
    </>
  );
}
