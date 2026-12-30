"use client";

/**
 * Step 4 of 11, Connect Slack (owner, Dec 21, 2026: "add connect Slack as a part of the onboarding steps to ensure they
 * start getting daily company recommendation alerts ... Think RB2B. Should be an early step"; mockups S1 and S2).
 *
 *   S1  "Get your daily picks in Slack": what they get on their plan, the real Slack logo, one lime Connect Slack (the
 *       existing Add to Slack, lib/notify/slackApp.ts, started with ?from=setup so Slack sends them back here), and the
 *       quiet "Not on Slack? Get them by email", which turns on the daily email (journeyMark slackEmail) and counts as done.
 *   S2  "Slack is connected": the welcome with today's top pick is already in their Slack (lib/notify/welcome.ts), and
 *       See your picks opens Home.
 *
 * A shared channel picked in Slack posts nothing until the member says yes here (lib/notify confirmSlack), and gets no
 * welcome. No webhook address, code or token ever reaches this page.
 */
import { useEffect, useState, type RefObject } from "react";
import { BrandLogo } from "@/app/ui/BrandLogo";
import { Ic } from "@/app/post/ui3/icons";
import { PathBar } from "@/app/post/ui3/PathBar";
import { PATH_OF } from "@/app/post/journey";
import type { Act } from "../ui/shared";
import type { Me } from "@/lib/tableTypes";

/** Where Connect Slack goes: Add to Slack, from set-up. */
export const SLACK_START = "/api/integrations/slack/start?from=setup";
/** S1's line, by plan (owner: Free's daily picks are one move, not three). */
export const SLACK_LINE_PAID = "Three companies that fit you, every morning.";
export const SLACK_LINE_FREE = "Your top company that fits you, every morning.";

/** Free after set-up: one daily pick. A trial that starts on Looks right, Pro and Ultra: three. No billing: three. */
export function slackLine(plan: Me["plan"] | undefined): string {
  const free = !!plan && plan.tier === "free" && !(plan.name === "free" && !plan.hadTrial);
  return free ? SLACK_LINE_FREE : SLACK_LINE_PAID;
}

interface IntegrationsBits {
  slackApp: boolean;
  slack: { channel: string | null; broken: boolean } | null;
  slackWaiting: { channel: string | null } | null;
}

const done4 = new Set([1, 2, 3, 4]);
const before4 = new Set([1, 2, 3]);

export function SlackStep({ me, act, back, headRef, onDone }: { me: Me; act: Act; back: string | null; headRef: RefObject<HTMLHeadingElement | null>; /** `to`: Me.arrive.more's place, instead of Home. */ onDone: (to?: string) => void }) {
  const [iv, setIv] = useState<IntegrationsBits | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(back === "denied" || back === "failed" ? "Slack didn't connect. Try again, or get them by email." : null);
  useEffect(() => {
    let live = true;
    void fetch("/api/integrations", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => live && j?.view && setIv({ slackApp: !!j.view.slackApp, slack: j.view.slack ?? null, slackWaiting: j.view.slackWaiting ?? null }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const [mailed, setMailed] = useState(false);
  // RN_LANDING: set-up ends on one screen, its button to Home's companies, or to the lead they came for (Me.arrive).
  const last = me.arrive;
  const companies = { label: "Show me companies", go: () => onDone() };
  const more = last?.more ? { label: last.more.label, go: () => onDone(last.more!.href) } : null;
  const [main, quiet] = more && last?.lead ? [more, companies] : [last ? companies : { label: "See your picks", go: () => onDone() }, more];
  const connected = !!iv?.slack && !iv.slack.broken;
  const waiting = !connected && !!iv?.slackWaiting;
  const byEmail = async () => {
    setBusy("Turning on the email");
    setErr(null);
    const r = await act({ type: "journeyMark", what: "slackEmail" }, { quiet: true, silentError: true });
    setBusy(null);
    if (!r.ok) return setErr(r.message || "That didn't save. Try again.");
    if (last) return setMailed(true);
    onDone();
  };
  const yesChannel = async () => {
    setBusy("Connecting");
    setErr(null);
    const j = await fetch("/api/integrations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "confirmSlack" }) })
      .then((r) => r.json())
      .catch(() => null);
    setBusy(null);
    if (!j?.view) return setErr(j?.error || "Slack didn't connect. Try again, or get them by email.");
    setIv({ slackApp: !!j.view.slackApp, slack: j.view.slack ?? null, slackWaiting: j.view.slackWaiting ?? null });
  };

  if (connected || mailed)
    return (
      <main className="as-ai as-step as-slack" data-slack={mailed ? "mailed" : "connected"}>
        {me.setup3 === "done" ? null : <PathBar done={done4} next={5} />}
        <span className="m-eyebrow forest">Daily picks</span>
        <h1 className="m-display as-h1 sm" tabIndex={-1} ref={headRef}>
          {mailed ? "Your picks come by email" : "Slack is connected"}
        </h1>
        {mailed ? null : <p className="m-lede">{back === "connected" ? "Today's top pick is in your Slack now." : "Your daily picks post to your Slack."}</p>}
        <section className="as-card as-slack-card">
          <span className="as-slack-ic ok" aria-hidden>
            <Ic n="check" />
          </span>
          <span className="as-slack-t">
            <b>{mailed ? "Your daily email is on" : <>Posting to {iv?.slack?.channel ?? "your Slack"}</>}</b>
            <span>Every morning, with today&apos;s picks.</span>
          </span>
        </section>
        <button type="button" className="m-btn m-btn-primary as-wide" onClick={main.go}>
          {main.label}
        </button>
        {quiet ? (
          <button type="button" className="as-link as-slack-email" onClick={quiet.go} data-arrive>
            {quiet.label}
          </button>
        ) : null}
        {last || me.setup3 === "done" ? null : <p className="m-small as-fine">Next on Home: Day 1, step 5 of {PATH_OF}</p>}
      </main>
    );

  return (
    <main className="as-ai as-step as-slack" data-slack={waiting ? "confirm" : "connect"}>
      {me.setup3 === "done" ? null : <PathBar done={before4} next={4} step={4} />}
      <span className="m-eyebrow forest">Daily picks</span>
      <h1 className="m-display as-h1 sm" tabIndex={-1} ref={headRef}>
        Get your daily picks in Slack
      </h1>
      <p className="m-lede">{slackLine(me.plan)}</p>
      <section className="as-card as-slack-card">
        <span className="as-slack-ic" aria-hidden>
          <BrandLogo brand="slack" size={30} named />
        </span>
        <span className="as-slack-t">
          <b>{waiting ? `Post to ${iv?.slackWaiting?.channel ?? "that channel"}?` : "Merlin in your Slack"}</b>
          <span>{waiting ? "Everyone in that channel sees your picks." : "Only you see it."}</span>
        </span>
        {waiting ? (
          <button type="button" className="m-btn m-btn-primary as-wide" onClick={() => void yesChannel()} disabled={!!busy} aria-busy={!!busy}>
            {busy ?? "Post there"}
          </button>
        ) : iv && !iv.slackApp ? null : (
          <a className="m-btn m-btn-primary as-wide" href={SLACK_START} data-slack-connect aria-disabled={!!busy || undefined}>
            Connect Slack
          </a>
        )}
      </section>
      {err ? (
        <p className="as-warn" role="alert">
          {err}
        </p>
      ) : null}
      {/* Slack isn't set up for Merlin on this server: the email is the way, and the one lime. */}
      {iv && !iv.slackApp && !waiting ? (
        <button type="button" className="m-btn m-btn-primary as-wide" onClick={() => void byEmail()} disabled={!!busy} aria-busy={!!busy} data-slack-email>
          {busy ?? "Get them by email"}
        </button>
      ) : (
        <button type="button" className="as-link as-slack-email" onClick={() => void byEmail()} disabled={!!busy} data-slack-email>
          {waiting ? "Not that channel? Get them by email" : "Not on Slack? Get them by email"}
        </button>
      )}
      {/* Neither, for now: nothing is marked done, so Home keeps the step open. */}
      <button type="button" className="as-link as-slack-email" onClick={() => onDone()} disabled={!!busy} data-slack-later>
        Not now
      </button>
    </main>
  );
}
