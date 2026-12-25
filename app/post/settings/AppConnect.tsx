"use client";

/**
 * Settings › Connections: what opens under Claude's card and under ChatGPT's (owner beta, 2026-12-04).
 * Each app is its own card with its own status: connecting one never turns the other off.
 *
 *   Not connected  three short steps in the app's own words (agent/kinds.ts APP_STEPS): copy the Merlin
 *                  link, add it in the app (Open Claude or Open ChatGPT), allow it. While the card waits
 *                  it asks every few seconds whether the app is connected (GET /api/oauth/apps, only
 *                  while the page is in view), and Check the connection, the one bright button, pulses.
 *   Connected      connecting adds no one by itself, so the next step is right here: Copy this request
 *                  (save_my_network, and set_up_my_merlin before set-up is done), then what it added,
 *                  read live from the member's own network (people, companies, warm paths), never a
 *                  number Merlin doesn't have.
 *   Claude Code and Cursor: one small line under Claude's card, for developers.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useToast } from "../../ui/shared";
import { copyText } from "../hooks";
import { load as loadNetwork, useNetwork } from "../network/useNetwork";
import { loadKnown, useKnown } from "../network/usePaths";
import { useApp } from "../shell/pages";
import { APP_NAME, APP_PAGE, APP_POLL_FOR_MS, APP_POLL_MS, APP_STEPS, CLAUDE_ALREADY, DEV_LINE, appRequest, type AppKind } from "../agent/kinds";
import { appsOf, dayWords } from "./model";

type App = { id: string; name: string; connectedAt: string; lastUsedAt: string };
const n = (x: number) => x.toLocaleString("en-US");
/** "today", "yesterday", "on Nov 18". */
const dayPhrase = (iso: string) => ((w) => (w === "Today" || w === "Yesterday" ? w.toLowerCase() : `on ${w}`))(dayWords(iso, Date.now()));

/** While `on`, call `f` every `ms` (paused while the page is hidden, run again the moment it shows), for at most `forMs` after `since`. */
function usePoll(on: boolean, f: () => void, ms: number, forMs: number, since: number) {
  const fn = useRef(f);
  fn.current = f;
  useEffect(() => {
    if (!on) return;
    let t: ReturnType<typeof setInterval> | null = null;
    const tick = () => {
      if (Date.now() - since > forMs) return stop();
      if (document.visibilityState === "visible") fn.current();
    };
    const stop = () => {
      if (t) clearInterval(t);
      t = null;
    };
    const start = () => {
      stop();
      t = setInterval(tick, ms);
    };
    const vis = () => (document.visibilityState === "visible" ? (tick(), start()) : stop());
    start();
    document.addEventListener("visibilitychange", vis);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", vis);
    };
  }, [on, ms, forMs, since]);
}

export function AppDetail({ kind, apps, reloadApps, flash, side }: { kind: AppKind; apps: App[] | null; reloadApps: () => Promise<unknown>; flash: (t: string, err?: boolean) => void; /** What the card shows beside the steps (what it reads, never does and feeds). */ side?: ReactNode }) {
  const c = useApp();
  const toast = useToast();
  const name = APP_NAME[kind];
  const mine = appsOf(apps ?? [], kind);
  const on = mine.length > 0;
  const addr = `${typeof window === "undefined" ? "" : window.location.origin}/api/mcp`;
  const [since, setSince] = useState(() => Date.now());
  const [checking, setChecking] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  // Waiting for the app: ask every few seconds, so the card turns on by itself.
  usePoll(!on && apps !== null, () => void reloadApps(), APP_POLL_MS, APP_POLL_FOR_MS, since);
  // It turned on while the card was open: said once.
  const was = useRef(on);
  useEffect(() => {
    if (!was.current && on) flash(`${name} is connected. Next, copy the request below into ${name}.`);
    was.current = on;
  }, [on, name, flash]);

  const check = async () => {
    setChecking(true);
    setSince(Date.now());
    await reloadApps();
    setChecking(false);
    setSaid(`${name} isn't connected yet. Finish the steps in ${name}, pick Allow, and this card turns on by itself.`);
  };

  if (!on)
    return (
      <div className="st-detail st-app">
        <div className="st-detail-main">
          <strong className="st-detail-h">Connect {name} in three steps</strong>
          <ol className="st-app-steps">
            <li>
              <span className="st-app-n" aria-hidden>
                1
              </span>
              <span className="st-app-b">
                <strong>Copy your Merlin link</strong>
                <span className="st-app-code">
                  <code aria-label="Your Merlin link">{addr}</code>
                  <CopyBtn text={addr} done={`Link copied. Paste it in ${name}.`} label="Copy link" />
                </span>
              </span>
            </li>
            <li>
              <span className="st-app-n" aria-hidden>
                2
              </span>
              <span className="st-app-b">
                <strong>Add it in {name}</strong>
                <span>
                  {APP_STEPS[kind][0]} {APP_STEPS[kind][1]}
                </span>
                <a className="btn btn-sm st-app-open" href={APP_PAGE[kind]} target="_blank" rel="noreferrer">
                  Open {name}
                </a>
              </span>
            </li>
            <li>
              <span className="st-app-n" aria-hidden>
                3
              </span>
              <span className="st-app-b">
                <strong>{APP_STEPS[kind][2]}</strong>
                {kind === "claude" && <span className="st-faint">{CLAUDE_ALREADY}</span>}
              </span>
            </li>
          </ol>
          <span className="st-app-wait">
            <button type="button" className="btn st-volt st-pulse" onClick={() => void check()} aria-busy={checking} disabled={checking}>
              {checking ? "Checking" : "Check the connection"}
            </button>
            <span className="st-faint" role="status">
              {said ?? `This card turns on by itself once ${name} connects.`}
            </span>
          </span>
          {kind === "claude" && <DevLine />}
        </div>
        {side}
      </div>
    );

  const used = [...mine].sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt))[0];
  return (
    <div className="st-detail st-app">
      <div className="st-detail-main">
        <strong className="st-detail-h">{name} is connected</strong>
        <span>
          Connected {dayPhrase(mine[0].connectedAt)}
          {used ? `, last used ${dayPhrase(used.lastUsedAt)}` : ""}. It acts as you, and it asks before it spends a credit or sends anything.
        </span>
        <Payoff kind={kind} />
        <span className="st-acts">
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => c.openPage("agent")}>
            Switches and limits in Agent access
          </button>
        </span>
        {kind === "claude" && <DevLine />}
      </div>
      {side}
    </div>
  );
  function CopyBtn({ text, done, label }: { text: string; done: string; label: string }) {
    return (
      <button
        type="button"
        className="btn btn-sm"
        onClick={async () => {
          const ok = await copyText(text);
          toast(ok ? done : "That didn't copy. Select it and copy it yourself.", !ok);
        }}
      >
        {label}
      </button>
    );
  }
}

/** Claude Code and Cursor: one line, for developers, with the way to their steps. */
function DevLine() {
  const c = useApp();
  return (
    <span className="st-dev">
      <strong>For developers.</strong> {DEV_LINE}{" "}
      <button type="button" className="tp-flink" onClick={() => c.openPage("agent")}>
        See their steps
      </button>
    </span>
  );
}

/**
 * The payoff once the app is connected: the request that brings in who the member knows, one tap to
 * copy, then what it added, read live from their own network. Only real counts: nothing shows as
 * added until Merlin has it.
 */
function Payoff({ kind }: { kind: AppKind }) {
  const c = useApp();
  const toast = useToast();
  const net = useNetwork();
  const known = useKnown();
  const name = APP_NAME[kind];
  const network = !net.off && !!net.view;
  const fnWords = (c.me.title || "").replace(/^fractional\s+/i, "") || (c.me.function ? `${c.me.function} leader` : "leader");
  const ask = appRequest({ network, setUp: !!c.me.onboarded, firstQ: `Which companies are hiring a fractional ${fnWords} right now, and what is my best way in at each?` });
  const counts = {
    people: (known.known?.people ?? []).filter((p) => !p.away && p.company).length,
    companies: net.view?.companies.length ?? 0,
    warm: net.view?.warm.length ?? 0,
    saved: net.view?.claude?.companies ?? 0,
    at: net.view?.claude?.at ?? null,
  };
  // What the member had when they copied the request: the numbers since then are what it added.
  const [base, setBase] = useState<typeof counts | null>(null);
  const [copiedAt, setCopiedAt] = useState(0);
  const landed = !!base && counts.at !== base.at;
  usePoll(!!base && !landed && network, () => void Promise.all([loadNetwork(true), loadKnown(true)]), 5000, APP_POLL_FOR_MS, copiedAt);
  const copy = async () => {
    const ok = await copyText(ask);
    toast(ok ? `Copied. Paste it in a new chat in ${name}.` : "That didn't copy. Select it and copy it yourself.", !ok);
    if (ok) (setBase(counts), setCopiedAt(Date.now()));
  };
  const more = (k: "people" | "companies" | "warm") => (base ? Math.max(0, counts[k] - base[k]) : 0);
  return (
    <div className="st-payoff">
      <span className="st-kicker">NEXT</span>
      <strong className="st-payoff-h">{network ? `Ask ${name} to bring in who you know` : `Ask ${name} your first question`}</strong>
      <span>{network ? `Connecting adds no one by itself. Paste this in ${name}: it looks through your email on its side and saves who you know at each company, never what anyone wrote.` : `Paste this in ${name}. It answers from Merlin, as you.`}</span>
      <blockquote className="st-payoff-q">{ask}</blockquote>
      <span className="st-acts">
        <button type="button" className="btn st-volt" onClick={() => void copy()}>
          {base ? "Copy it again" : "Copy this request"}
        </button>
        <a className="btn" href={kind === "claude" ? "https://claude.ai/new" : "https://chatgpt.com/"} target="_blank" rel="noreferrer">
          Open a new chat in {name}
        </a>
      </span>
      {network && (base || counts.at) ? (
        <div className="st-payoff-counts" role="status" aria-live="polite">
          {base && !landed ? <span className="st-faint">Waiting for {name}, and the numbers update here by themselves.</span> : null}
          <dl>
            <div>
              <dt>Contacts and connections at companies on Merlin</dt>
              <dd>
                {n(counts.people)}
                {more("people") ? <em> {n(more("people"))} new</em> : null}
              </dd>
            </div>
            <div>
              <dt>Companies they are at</dt>
              <dd>
                {n(counts.companies)}
                {more("companies") ? <em> {n(more("companies"))} new</em> : null}
              </dd>
            </div>
            <div>
              <dt>Warm paths</dt>
              <dd>
                {n(counts.warm)}
                {more("warm") ? <em> {n(more("warm"))} more</em> : null}
              </dd>
            </div>
          </dl>
          {counts.at ? (
            <span className="st-faint">
              Saved from your email: {n(counts.saved)} {counts.saved === 1 ? "company" : "companies"}, {dayPhrase(counts.at)}.{" "}
              <button type="button" className="tp-flink" onClick={() => c.openPage("warm")}>
                See your warm paths
              </button>
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
