"use client";
/**
 * The activation journey on screen (app/post/journey.ts, CLAUDE.md "Activation is designed"). Home leads with the
 * whole path, framed by what finishing it gets the member. Each step says what it gets them first, then the ask in
 * plain words, a clear done or to-do mark, and the same button on every step not done yet (one size, one shape, one
 * width). The next step is lit and its button is the panel's one lime primary (QUALITY-BAR: one primary per panel).
 *
 * A step done says what changed because of it, from real counts only ("Google added 49 people and 7 warm paths"),
 * and the first time Home shows it done it gets a short moment of its own (the step lit, its mark popping in). Which
 * steps Home has shown done is kept on this device: nothing to lose if it is cleared, the moment just shows again.
 *
 * The network step knows LinkedIn's file takes about a day: "I asked LinkedIn for my data" is kept on the member's
 * profile, the step says it is waiting and the path moves on; after a day it asks for the file with Upload.
 *
 * Once all but one step is done the list folds into a slim strip on Home ("10 of 11 done", journeyFolded), at the page's
 * own width. The member can close the strip; it stays closed for that step on this device, and the next step brings it back.
 */
import { useEffect, useState } from "react";
import { FINISH_SETUP, isSetupKey, journeyCount, journeyFolded, stepWords, type Journey, type JourneyKey, type JourneyStep } from "../journey";
import { PathBar } from "./PathBar";
import { Fold } from "./Fold";
import { networkPayoff } from "@/lib/marketFunnel";
import { useMarket } from "./marketData";
import { hasTarget, pathLeads } from "./homePlan";
import { useApp } from "../shell/pages";
import { SlackConnect } from "../../ui/SlackConnect";
import { LINKEDIN } from "@/lib/externalSteps";
import { Ic } from "./icons";
import { HowThis } from "../HowThis";
import "./journey.css";

/** LinkedIn's own page to ask for your data (lib/externalSteps.ts). */
export const LINKEDIN_EXPORT_URL = LINKEDIN.page;

const SEEN = (id: string) => `tp_journey_shown_${id}`;
/** The steps Home has shown done on this device, or null when it never has. Never throws. */
function shownDone(id: string): Set<string> | null {
  try {
    const raw = localStorage.getItem(SEEN(id));
    return raw === null ? null : new Set(JSON.parse(raw) as string[]);
  } catch {
    return null;
  }
}
function keepShown(id: string, keys: string[]) {
  try {
    localStorage.setItem(SEEN(id), JSON.stringify(keys));
  } catch {}
}

/**
 * Steps that became done since Home last showed the path: each gets its moment once, for as long as Home stays open.
 * The first time Home ever shows the path, nothing done before it is celebrated (it was done before this was here).
 */
function useJustDone(memberId: string, j: Journey): ReadonlySet<string> {
  const [just, setJust] = useState<ReadonlySet<string>>(new Set());
  const doneKeys = j.steps.filter((s) => s.done).map((s) => s.key);
  const sig = doneKeys.join(",");
  useEffect(() => {
    const seen = shownDone(memberId);
    if (seen) {
      const fresh = doneKeys.filter((k) => !seen.has(k));
      if (fresh.length) setJust((x) => new Set([...x, ...fresh]));
    }
    keepShown(memberId, [...new Set([...(seen ?? []), ...doneKeys])]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberId, sig]);
  return just;
}

export function JourneyPanel({ why = {}, all = false, j: shown, onNotNow }: { /** The new Home: the steps they still have, and each one's Not now. */ j?: Journey; onNotNow?: (k: JourneyKey) => void; /** Opened from Home's one row (PathRow): every step, even with one left. */ all?: boolean; why?: Partial<Record<JourneyKey, string>> } = {}) {
  const c = useApp();
  const j = shown ?? c.start.journey;
  const just = useJustDone(c.me.id, j);
  if (!j.next && !just.size) return null;
  // All but one step done: the list folds into Home's strip (JourneyStrip).
  if (journeyFolded(j) && !all) return null;
  // One counter (PathBar.tsx): set-up's three, then Day 1's eight. Set-up folds into one row on Home, done or not (mockups
  // A2, A3, D2): done reads "3 of 3 done", put off (Not now) is the one step Finish set-up.
  const setup = j.steps.filter((s) => isSetupKey(s.key));
  const setupDone = setup.every((s) => s.done);
  const setupNow = !!j.next && isSetupKey(j.next.key);
  const rest = j.steps.filter((s) => !isSetupKey(s.key));
  // The first day's members (RN_FIRSTDAY): each step in its colour, numbered as they stand on the page.
  const day1 = !!(c.me.firstday || c.me.session || shown);
  const finish: JourneyStep | null = setupDone ? null : { key: "start", n: 1, gets: setup[0]?.gets ?? "", label: c.me.asks ? (setup.find((s) => !s.done) ?? setup[0]).label : FINISH_SETUP.label, why: c.me.asks ? (setup.find((s) => !s.done) ?? setup[0]).why : FINISH_SETUP.why, go: FINISH_SETUP.go, done: false, result: null };
  return (
    <section className={`m-panel m-tabbed jr${day1 ? " jr-day1" : ""}`} {...(shown ? { "aria-label": "Your steps" } : { "aria-labelledby": "jr-h" })} data-journey>
      {/* The new Home opens this under "Your steps": the title is there already. */}
      {shown ? null : (
        <div className="jr-head">
          <div className="jr-head-t">
            <p className="m-eyebrow tab forest">Your path</p>
            <h2 className="jr-t" id="jr-h">
              {j.next ? "Your path to your next client" : "Every step done"}
            </h2>
          </div>
        </div>
      )}
      {finish ? (
        <PathBar done={new Set(rest.flatMap((s, i) => (s.done ? [i + 2] : [])))} next={setupNow ? 1 : j.next ? rest.indexOf(j.next) + 2 : null} title={shown ? null : false} of={rest.length + 1} />
      ) : (
        <PathBar done={new Set(j.steps.filter((s) => s.done).map((s) => s.n))} next={j.next?.n ?? null} title={shown ? null : false} of={setup.length && !shown ? undefined : j.of} />
      )}
      <ol className="jr-steps">
        {finish ? (
          <StepRow key="setup" s={finish} now={setupNow} just={false} onNotNow={onNotNow} />
        ) : !setup.length ? null : (
          <li className="jr-step quiet done jr-setup" data-step="setup" data-done="1">
            <span className="jr-mark" aria-hidden>
              <Ic n="check" />
            </span>
            <div className="jr-tx">
              <h3 className="jr-l">Set up</h3>
            </div>
            <div className="jr-act">
              <span className="jr-tag-ok">{setup.length} of {setup.length} done</span>
            </div>
          </li>
        )}
        {rest.map((s, i) => {
          const x = why[s.key] ? { ...s, why: why[s.key]! } : s;
          // Set-up put off is one row, step 1: what follows counts on from it.
          const shown = finish ? { ...x, n: i + 2 } : x;
          return <StepRow key={s.key} s={shown} now={s === j.next} just={just.has(s.key)} onNotNow={onNotNow} />;
        })}
      </ol>
      {/* Beside the path (journey.ts JOURNEY_EXTRAS): share a seat you held earns credits, never counted on the path. */}
      {(j.extras ?? []).filter((x) => !x.done).map((x) => (
        <div key={x.key} className="jr-extra" data-journey-extra={x.key}>
          <button type="button" className="m-btn m-btn-secondary m-btn-sm jr-go" aria-label={x.label} onClick={() => c.start.runJourney(x.key)}>
            Share a seat
          </button>
        </div>
      ))}
    </section>
  );
}

function StepRow({ s, now, just, onNotNow }: { onNotNow?: (k: JourneyKey) => void; s: JourneyStep; now: boolean; just: boolean }) {
  const c = useApp();
  const [busy, setBusy] = useState(false);
  // The same "I asked for it" as Settings, Connections (the linkedinRequested action, Me.linkedinRequestedAt); the view is read
  // again so the step waits at once.
  const asked = () => {
    setBusy(true);
    void c
      .act({ type: "linkedinRequested" })
      .then((r) => (r.ok ? c.refresh() : undefined))
      .finally(() => setBusy(false));
  };
  // Short cards (mockups A2, D2): only the next step is open, with what it gets, its why and its button. Every other step is
  // one line, its number and its label; a done step adds what changed only on the moment it was done.
  const quiet = !now && !just;
  const cls = `jr-step${quiet ? " quiet" : ""}${s.done ? " done" : ""}${now ? " now" : ""}${just ? " just" : ""}${s.wait ? ` wait-${s.wait}` : ""}`;
  // Network, not connected yet: LinkedIn's file takes about a day, so asking for it is a step of its own that counts.
  const linkedinAsk = now && s.key === "network" && !s.done && !s.wait && c.me.started?.filesOn;
  const file = (
    <p className="jr-ask">
      Using your LinkedIn connections? LinkedIn emails the file in about a day.{" "}
      <a href={LINKEDIN_EXPORT_URL} target="_blank" rel="noopener noreferrer">
        Ask LinkedIn for it
      </a>
      , then tell Merlin.
    </p>
  );
  return (
    <li className={cls} data-step={s.key} data-done={s.done ? "1" : "0"} data-wait={s.wait ?? undefined} data-just={just ? "1" : undefined}>
      <span className="jr-mark" aria-hidden>
        {s.done ? <Ic n="check" /> : s.wait === "waiting" ? <Ic n="cal" /> : s.n}
      </span>
      <div className="jr-tx">
        {now ? <span className="jr-next">{s.wait === "due" ? "Your file should be in" : "Next"}</span> : s.wait === "waiting" ? <span className="jr-next jr-wait">Waiting for LinkedIn</span> : null}
        {!s.done && !quiet && !onNotNow && <p className="jr-gets">{s.gets}</p>}
        <h3 className="jr-l">
          {/* A later step is one line, and still one tap: the member can do a step before its turn. */}
          {quiet && !s.done && !s.wait ? (
            <button type="button" className="jr-l-go" onClick={() => c.start.runJourney(s.key)} data-step-go={s.key}>
              {s.label}
            </button>
          ) : (
            s.label
          )}
        </h3>
        {s.done && !quiet ? (
          <p className="jr-result" data-result>
            {just ? <b>Step {s.n} done. </b> : null}
            {s.result}
          </p>
        ) : now ? (
          // Short cards: the how of a step shows on the step that is next, never on all of them at once.
          <p className="jr-why">{s.why}</p>
        ) : null}
        {/* The new Home's panel: a headline, one line and the buttons; how LinkedIn sends the file is one tap away. */}
        {linkedinAsk ? onNotNow ? <HowThis>{file}</HowThis> : file : null}
      </div>
      <div className="jr-act">
        {quiet ? null : s.done ? (
          <span className={`jr-done${just ? " jr-done-just" : ""}`} aria-label={`${s.label}: done`}>
            <Ic n="check" />
            Done
          </span>
        ) : (
          <>
            <button type="button" className={`m-btn ${now ? "m-btn-primary" : "m-btn-secondary"} m-btn-sm jr-go`} onClick={() => c.start.runJourney(s.key)} aria-label={`${s.go}: ${s.label}`}>
              {s.key === "slack" ? <SlackConnect size={16} /> : s.go}
              <Ic n="arrow" />
            </button>
            {linkedinAsk && (
              <button type="button" className="m-btn m-btn-secondary m-btn-sm jr-go jr-asked" disabled={busy} onClick={asked} data-linkedin-asked>
                I asked LinkedIn for my data
              </button>
            )}
          </>
        )}
        {onNotNow && !s.done ? (
          <button type="button" className="h4-link jr-not" onClick={() => onNotNow(s.key)} aria-label={`Not now: ${s.label}`} data-step-notnow={s.key}>
            Not now
          </button>
        ) : null}
      </div>
    </li>
  );
}

const CLOSED = (id: string) => `tp_journey_strip_closed_${id}`;
/** The step whose strip the member closed on this device, or null. Never throws. */
function closedStep(id: string): string | null {
  try {
    return localStorage.getItem(CLOSED(id));
  } catch {
    return null;
  }
}

/** Every step, opened from the row while the network step is next: it says how many companies it could reach (read from the whole table, so only then). */
function PathAll() {
  const { funnel } = useMarket();
  return <JourneyPanel all why={{ network: networkPayoff(funnel?.target.length ?? 0) }} />;
}

/** Under the daily loop: the path as one quiet row, "9 of 11 done", the next step and its button. See all steps opens the list in place. Every step names its next and has its button, whatever the day holds. */
export function PathRow({ carded = false }: { /** The next step has its own card above, with the count and See all steps on it (RN_LOOK_HOME). */ carded?: boolean } = {}) {
  const c = useApp();
  const j = c.start.journey;
  const [opened, setOpened] = useState(false);
  if (!j.next || carded) return null;
  const k = j.next.key;
  // RN_LOOK_HOME: a step is asked for on its own card or not at all, so the row keeps the count and See all steps.
  const next = c.me.asks ? null : k === "pipeline" ? "add your first target" : k === "sent" ? "send your note to the decision maker" : j.next.label.replace(/^./, (x) => x.toLowerCase());
  return (
    <Fold
      name="path"
      more="See all steps"
      onOpen={() => setOpened(true)}
      act={next ? { label: k === "slack" ? <SlackConnect size={16} /> : j.next.go, go: () => c.start.runJourney(k) } : null}
      title={
        <>
          <b data-journey-count={`${j.done}/${j.of}`}>{journeyCount(j)}</b>
          {next ? <span>Next: {next}</span> : null}
        </>
      }
    >
      {opened && k === "network" ? <PathAll /> : <JourneyPanel all />}
    </Fold>
  );
}

/** Home, once the list folds (journeyFolded): the last step, one tap away, at the page's own width. The member can close it. */
export function JourneyStrip() {
  const c = useApp();
  const j = c.start.journey;
  // The daily loop has the path in one row of its own (PathRow).
  const looped = !pathLeads({ next: j.next?.key ?? null, afterTrial: !!c.me.plan?.afterTrial, target: hasTarget(j), off: !!c.me.asks });
  const [closed, setClosed] = useState<string | null>(null);
  useEffect(() => setClosed(closedStep(c.me.id)), [c.me.id]);
  if (looped || !j.next || !journeyFolded(j) || closed === j.next.key) return null;
  const close = () => {
    const k = j.next!.key;
    setClosed(k);
    try {
      localStorage.setItem(CLOSED(c.me.id), k);
    } catch {}
  };
  return (
    <div className="jr-strip" role="region" aria-label="Your next step">
      <span className="jr-strip-t">
        {/* The journey's one counter, as Settings says it ("10 of 11 done"), then which step is open: never "Step 11 of 11" here beside "10 of 11 done" there (QA audit DATA-1). */}
        <span className="jr-strip-n" data-journey-count={`${j.done}/${j.of}`}>
          {journeyCount(j)}. Still open: {stepWords(j, j.next.key) || "next"}.
        </span>
        <strong>{j.next.label}</strong>
      </span>
      <button type="button" className="m-btn m-btn-secondary m-btn-sm jr-strip-go" onClick={() => c.start.runJourney(j.next!.key)}>
        {j.next.key === "slack" ? <SlackConnect size={16} /> : j.next.go}
        <Ic n="arrow" />
      </button>
      <button type="button" className="m-btn m-btn-ghost m-btn-sm jr-strip-x" aria-label="Close this step for now" onClick={close} data-journey-close>
        <span aria-hidden>×</span>
      </button>
    </div>
  );
}
