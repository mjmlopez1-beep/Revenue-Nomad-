"use client";

/**
 * "Your first reply" (lib/firstReply.ts has the plan and its words): the top of a trial member's Home until one real reply is in.
 * Everything on it comes from the day (lib/dayList.ts), and every answer is saved on the deal as its card had it, with Undo
 * (lib/pipeline.ts planTap) in a line above the card (planSaid.tsx), in the last days under it: the price keeps its place on a
 * phone's first screen. It holds the page's one lime button; what is under it is quiet (homeLoop.css).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import onDemand from "../onDemand";
import type { DayCo } from "@/lib/dayTypes";
import { PLAN_ROWS, TALK_ROWS, noteTab, numWord, pasteLine, planHead, planSaid, planSteps, planTab, planTiles, restOf, type PlanAsk, type PlanPick, type PlanSent, type ReplyPlan } from "@/lib/firstReply";
import type { PipelineView, PlanDo } from "@/lib/pipeline";
import { SNOOZE_DAYS } from "@/lib/moves";
import { localDay } from "@/lib/localDay";
import { FOUNDING_PRICE } from "@/lib/billing/founding";
import { useApp } from "../shell/pages";
import { CoLink } from "../CoLink";
import { ToastVia, useToast } from "../../ui/shared";
import { useUi } from "../ui";
import { BrandLogo } from "../../ui/BrandLogo";
import { asAsk, loadPipeline, markAsSent, markFollowed, pipelineAct, planTap } from "../pipelineStore";
import { keepName, openPlans } from "../Billing";
import { useMarkTrialShowing } from "../nudges";
import { openConversation } from "../Messages";
import { step } from "../recorder";
import { openSettings } from "../settings/at";
import { markWay } from "./askRoute";
import { setDealFocus } from "./dealFocus";
import { dayNow, holdPlan, loadDay, tapDay } from "./homeDayStore";
import { readAnew } from "./recordStore";
import { NextStepSheet, stepAhead } from "./NextStep";
import { PlanNoteCtx, type UsedNote } from "./planNote";
import { PlanSaid, planToast } from "./planSaid";
import { DayLogo } from "./HomeLoop";
import { Av } from "./parts";
import { Ic } from "./icons";

const FollowUpSheet = onDemand((loading) => dynamic(() => import("../FollowUpSheet").then((m) => m.FollowUpSheet), { ssr: false, loading }));
const PlanCall = onDemand((loading) => dynamic(() => import("./work/pipeline/new/PlanCall").then((m) => m.PlanCall), { ssr: false, loading }));

/** Once a tab: the label alone, never who or which company (lib/steps/spec.ts). */
const told = new Set<string>();
const tell = (s: "shown" | "note") => {
  if (told.has(s)) return;
  told.add(s);
  step("first_reply", { step: s });
};
/** Read when the plan is drawn, so a note opens at the tap whatever the connection does by then (onDemand.tsx says it when one can't be had). */
const readNotes = () => {
  if (typeof window !== "undefined") void Promise.allSettled([stepAhead(), import("../FollowUpSheet")]);
};
/** Between two reads of the day after an answer, when the first one failed. */
const AGAIN_MS = 1500;
/** A company just opened has its people and its free email read before its note shows; past this long the note opens anyway. */
const OPENED_WAIT_MS = 5000;
/** What the yes, the later and the no of each question save. */
const ANSWERS: Record<Exclude<PlanAsk["kind"], "sent">, [PlanDo, PlanDo, PlanDo]> = {
  talk: ["talk", "notnow", "no"],
  reply: ["replied", "wait", "no"],
  intro: ["made", "wait", "declined"],
};
/**
 * "Quarry Analytics · sent 5 days ago". On a phone the day keeps together on its own line, and the dot goes (homeLoop.css).
 * `tight`: each part has one line there, and "moved to Meeting 3 days ago" loses its day before it loses a letter.
 */
function When({ say, tight }: { say: string; tight?: boolean }) {
  const k = say.lastIndexOf(" · ");
  if (k < 0) return <small>{say}</small>;
  const day = say.slice(k + 3);
  const to = tight ? /^(moved to \S+) (.+)$/.exec(day) : null;
  return (
    <small className="rp-when">
      <span>
        <span>{say.slice(0, k)}</span>
        <span>
          <i> · </i>
          {to ? (
            <>
              <span>{to[1]}</span> <span>{to[2]}</span>
            </>
          ) : (
            day
          )}
        </span>
      </span>
    </small>
  );
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** A row's own button. `tight`: every row's is the same width, so no name is on it. */
function rowSay(r: PlanSent, tight = false): { label: string; say: string } | null {
  switch (r.act) {
    case "reply":
      return r.named && !tight ? { label: `Reply to ${r.first}`, say: `Reply to ${r.first}` } : { label: "Write back", say: `Write back to ${r.first}` };
    case "write":
      return { label: "See note", say: `See note, after ${r.by}'s introduction` };
    case "read":
      return { label: "Read it", say: `Read it: ${r.first}'s answer` };
    case "follow":
      return { label: "Follow up", say: `Follow up with ${r.first}` };
    case "open":
      return { label: "See deal", say: `See deal: ${r.co.name ?? "this company"}` };
    default:
      return null;
  }
}

export function FirstReply({ plan: p, pipe }: { plan: ReplyPlan; pipe: PipelineView | null }) {
  const c = useApp();
  const ui = useUi();
  const oops = useToast();
  // What an answer did stays with its Undo beside the card, from here and from the sheets it opens.
  const toast = useMemo(() => planToast(oops, c.me.id), [oops, c.me.id]);
  const cRef = useRef(c);
  cRef.current = c;
  const root = useRef<HTMLElement>(null);
  const [busy, setBusy] = useState(false);
  /** The company being opened for its note. */
  const [opening, setOpening] = useState<string | null>(null);
  // The note open now, by company: it stays open while the day is read again under it.
  const [note, setNote] = useState<{ co: DayCo; tab: string; why: string; /** After an introduction: who the row named. */ to?: string; /** The row it was opened from. */ from?: string; way?: PlanPick["way"]; swap?: true } | null>(null);
  const [follow, setFollow] = useState<{ entry: string; title: string; why: string; paste: string } | null>(null);
  const [swap, setSwap] = useState(false);
  // "They replied" on a row that waits on an introduction: its own question first.
  const [asking, setAsking] = useState<string | null>(null);
  // "Call booked already" with the new Pipeline on: the day of the call first (PlanCall), about the deal as its card had it.
  const [booking, setBooking] = useState<NonNullable<ReplyPlan["won"]> | null>(null);
  useEffect(() => (tell("shown"), readNotes()), []);
  // Away from Home with a note open: nothing is held for a note that is gone.
  useEffect(() => () => holdPlan(null), []);
  useMarkTrialShowing(p.state === "ending");
  const heading = useRef<HTMLHeadingElement>(null);
  const intro = (asking && p.sent.find((r) => r.entry === asking)?.intro) || null;
  const q = intro ?? p.ask;
  const state = intro ? "ask" : p.state;
  const w = intro ? { head: intro.head, line: intro.line } : planHead(p);

  const once = async (f: () => Promise<unknown>) => {
    if (busy || opening) return;
    setBusy(true);
    try {
      await f();
    } catch (e) {
      setOpening(null);
      toast(e instanceof Error && e.message ? e.message : "That didn't save. Try again.", true);
    } finally {
      setBusy(false);
    }
  };
  /** A sheet closed: the page has the focus where it was, on the row that opened it, or on the headline when that row is gone. */
  const closed = (id: string) => {
    setOpening(null);
    holdPlan(null);
    const back = () => {
      const on = document.activeElement;
      if (on && on !== document.body) return;
      (root.current?.querySelector<HTMLElement>(`[data-plan-for="${id}"]:not(:disabled)`) ?? heading.current)?.focus({ preventScroll: true });
    };
    setTimeout(back, 0);
    void loadDay().then(() => setTimeout(back, 0));
  };
  /** The day as it is after an answer, and its headline said again. */
  const next = async (ok = true) => {
    setAsking(null);
    // The answer is in; the card for what comes next may take a second ask on a weak connection.
    if (!(await loadDay()) && !(await new Promise((r) => setTimeout(r, AGAIN_MS)).then(loadDay)) && ok) toast("Your answer is saved. Reload the page to see what's next.");
    // The line that says what it did brings itself into view.
    if (ok) heading.current?.focus({ preventScroll: true });
  };
  const again = () => void loadDay();

  /* ----- answers ----- */
  /** The follow-up day a card had: "Not now" said twice puts it off once. */
  const due = (entry: string) => pipe?.entries.find((e) => e.id === entry)?.due ?? null;
  const tap = (r: { entry: string | null; seen: string; first: string; co: DayCo; key?: string }, what: PlanDo) =>
    once(async () => next(await planTap(toast, { id: r.entry!, do: what, seen: r.seen, ...(r.key ? { key: r.key } : {}), ...(what === "later" && due(r.entry!) ? { due: due(r.entry!) } : {}) }, (day) => planSaid(what, r.first, r.co.name, day), again)));
  /** A booked call: its day and its move are one tap, so one Undo takes back both. Without a day it is the move alone. */
  const book = (won: NonNullable<ReplyPlan["won"]>, meet: { day: string; time: string | null } | null) =>
    once(async () => {
      const ok = await planTap(toast, { id: won.entry, do: "booked", seen: won.seen, ...(meet ?? {}), today: localDay() }, meet ? null : planSaid("booked", won.first, won.co.name), again);
      setBooking(null);
      await next(ok);
    });
  const callRec = booking ? (pipe?.entries.find((e) => e.id === booking.entry) ?? null) : null;
  /** A note opened from here is kept until they say whether it went out (lib/pipeline.ts noteOpened): Home can ask on any device. */
  const opened = (companyId: string, n: UsedNote | { no: boolean; seen?: string }) => pipelineAct({ type: "pipeline.opened", companyId, ...n } as never, true);
  const sentIt = (a: PlanAsk) =>
    once(async () => {
      const n = a.note!;
      const ok = n.follow
        ? await markFollowed(toast, n.follow, again, a.seen)
        : n.route
          ? await markWay(toast, a.co.id, { id: n.route, help: !!n.intro, to: n.to }, false, a.seen)
          : await markAsSent(toast, { type: "pipeline.sent", companyId: a.co.id, from: "network", to: n.to, ...(n.channel ? { channel: n.channel } : {}), ...asAsk(n.intro), seen: a.seen }, again);
      if (!ok) await loadPipeline(true);
      await next(ok);
    });
  const notYet = (a: PlanAsk) =>
    once(async () => {
      const r = await opened(a.co.id, { no: true, seen: a.seen });
      toast(r.ok ? `The ${a.note?.follow ? "follow-up" : "note"} to ${a.first} is still here.` : r.message, !r.ok, r.ok ? { keep: { do: { type: "pipeline.opened", companyId: a.co.id, no: false } as never } } : undefined);
      if (!r.ok) await loadPipeline(true);
      await next(r.ok);
    });
  const answer = (a: PlanAsk, k: 0 | 1 | 2) => void (a.kind !== "sent" ? tap(a, ANSWERS[a.kind][k]) : k ? notYet(a) : sentIt(a));
  const replied = (r: PlanSent) => void (r.intro ? setAsking(r.entry) : tap(r, "replied"));
  useEffect(() => {
    if (asking) heading.current?.focus();
  }, [asking]);

  /* ----- the notes ----- */
  /** Opened in another tab: this page's own record of the company follows a moment later. */
  const isOpen = async (id: string) => {
    for (let k = 0; k < 25 && cRef.current.byId.get(id)?.c.hidden; k++) await new Promise((r) => setTimeout(r, 200));
  };
  const see = (x: PlanPick) =>
    once(async () => {
      // The button says so until the note is on the screen.
      setOpening(x.co.id);
      const ends = c.me.plan?.trialEndsAt ?? null;
      if (x.open) {
        // In the trial's last days the tap can add a week, and with it the plan's last card goes: it stays until the note is closed.
        if (p.state === "ending") holdPlan(p);
        // A company locked in the trial opens with one of the day's free opens first. A refusal there says why itself, and the day is read again.
        if ((await ui.unlock({ entity: "company", id: x.co.id, field: "identity" }, { from: "crystal", quiet: true, plan: true })) !== true) return setOpening(null), holdPlan(null), void loadDay();
        // Who is there, and whose email is free, come with it: both are read before the note is drawn.
        await Promise.race([Promise.all([loadDay(), readAnew(x.co.id), isOpen(x.co.id)]), new Promise((r) => setTimeout(r, OPENED_WAIT_MS))]);
        const later = cRef.current.me.plan?.trialEndsAt;
        if (ends && later && later > ends) toast("Your trial is a week longer.", false, { behind: true });
      }
      const day = dayNow();
      // Nothing the plan can write there after all, and no other company left: what they opened shows, never a tap that does nothing.
      if (day && !day.reply && p.state !== "ending") return setOpening(null), c.openCompany(x.co.id);
      const now = day?.reply ?? p;
      // The last days' own card, kept for this note, had the company still locked: it is named now.
      const name = cRef.current.byId.get(x.co.id)?.c.hidden === false ? cRef.current.byId.get(x.co.id)!.c.name : null;
      const y = now.picks.find((v) => v.co.id === x.co.id && !v.co.locked) ?? (name ? { ...x, co: { ...x.co, name, locked: false }, why: x.why.replace(/^This company(?= · )/, name) } : x);
      tell("note");
      if (c.start.journey.next?.key === "draft") void c.act({ type: "journeyMark", what: "draft" }, { quiet: true, silentError: true });
      setNote({ co: y.co, tab: noteTab(now), why: y.why, way: y.way, swap: true });
    });
  const skip = (co: DayCo) =>
    once(async () => {
      setSwap(false);
      setNote(null);
      holdPlan(null);
      await tapDay({ t: "notNow", id: co.id }, async () => {
        const r = await ui.act({ type: "move", id: co.id, op: "snooze" }, { quiet: true, silentError: true });
        toast(r.ok ? `${co.name ?? "This company"} is set aside for ${SNOOZE_DAYS} days.` : r.message || "That didn't save. Try again.", !r.ok, r.ok ? { keep: { do: { type: "move", id: co.id, op: "undo" } } } : undefined);
        return r.ok;
      });
    });
  const goDeal = (entry: string) => (setDealFocus(entry), c.openPage("pipeline"));
  /** The deal's drafted note, or its card on Pipeline while the deal itself is not read yet. `back`: they wrote last. */
  const goFollow = (entry: string, title: string, why: string, first: string, back: boolean) => (pipe?.entries.some((e) => e.id === entry) ? setFollow({ entry, title, why, paste: pasteLine(first, back) }) : goDeal(entry));
  const rowGo = (r: PlanSent) => {
    if (r.act === "read") return openConversation(c.openPage, r.chat!);
    if (r.act === "write") return setNote({ from: r.entry, co: r.co, tab: "Next note", why: `${r.co.name ?? "This company"} · ${cap(r.by!)} introduced you`, ...(r.named ? { to: r.who } : {}) });
    if (r.act === "open") return goDeal(r.entry);
    goFollow(r.entry, rowSay(r)!.say, r.when, r.first, r.act === "reply");
  };
  const fRec = follow ? (pipe?.entries.find((e) => e.id === follow.entry) ?? null) : null;
  const fRow = follow ? (p.sent.find((r) => r.entry === follow.entry) ?? null) : null;

  /* ----- the parts ----- */
  const seeBtn = (x: PlanPick, lime: boolean, wide = false) => (
    <button type="button" className={`m-btn ${lime ? "m-btn-primary" : "m-btn-secondary"}${wide ? " rp-wide" : ""}`} data-plan-see data-plan-for={x.co.id} disabled={busy || !!opening} aria-busy={opening === x.co.id} aria-label={opening === x.co.id ? undefined : `See note for ${x.co.name ?? "this company"}`} onClick={() => void see(x)}>
      {opening === x.co.id ? "Opening" : "See note"}
    </button>
  );
  const picks = (lime: boolean) => (
    <ul className="rp-rows">
      {p.picks.map((x, k) => (
        <li key={x.co.id} data-plan-pick={x.co.id}>
          <CoLink id={x.co.id} className="dl-logo" label={x.co.name ? `Open ${x.co.name}` : "See this company"}>
            <DayLogo co={x.co} s={44} />
          </CoLink>
          <span className="rp-t">
            <b>{whole(x.head, x.co.name)}</b>
            {x.sub ? <small>{x.sub}</small> : null}
          </span>
          <span className="rp-do">
            {swap ? (
              <button type="button" className="m-btn m-btn-secondary" data-plan-swap disabled={busy} aria-label={`Swap ${x.co.name ?? "this company"}`} onClick={() => void skip(x.co)}>
                Swap
              </button>
            ) : (
              seeBtn(x, lime && !k)
            )}
          </span>
        </li>
      ))}
    </ul>
  );
  /** `tight`: the last days' conversations. Each has its one button beside it, so the price under them is on a phone's first screen. */
  const rows = (rs: PlanSent[], lime: boolean, tight = false) => (
    <>
      <ul className={`rp-rows${tight ? " rp-tight" : ""}`}>
        {rs.slice(0, tight ? TALK_ROWS : PLAN_ROWS).map((r, k) => {
          const g = rowSay(r, tight);
          const waits = r.waits && !tight;
          return (
            <li key={r.entry} {...{ [tight ? "data-plan-talk" : "data-plan-sent"]: r.act ?? "wait" }}>
              {r.named ? <Av name={r.who} s={44} /> : <DayLogo co={r.co} s={44} />}
              <span className="rp-t">
                <b title={tight ? r.who : undefined}>{r.who}</b>
                <When say={r.when} tight={tight} />
              </span>
              <span className={`rp-do${g && !tight && (waits || r.act === "reply") ? " under" : ""}`}>
                {g ? (
                  <button type="button" className={`m-btn ${lime && !k ? "m-btn-primary" : "m-btn-secondary"}`} data-plan-go={r.act} data-plan-for={r.entry} aria-label={g.say} onClick={() => rowGo(r)}>
                    {g.label}
                  </button>
                ) : null}
                {waits ? (
                  <button type="button" className="m-btn m-btn-secondary" data-plan-replied disabled={busy} aria-label={`They replied: ${r.who}`} onClick={() => replied(r)}>
                    They replied
                  </button>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
      {rs.length > (tight ? TALK_ROWS : PLAN_ROWS) ? (
        <button type="button" className="rp-link" data-plan-all onClick={() => c.openPage("pipeline")}>
          See all {rs.length}
        </button>
      ) : null}
    </>
  );
  /** A question's answers: the yes is lime only on the card that leads. */
  const answers = (a: PlanAsk, lime: boolean) => (
    <div className="rp-asks" data-plan-ask={a.kind}>
      <button type="button" className={`m-btn ${lime ? "m-btn-primary" : "m-btn-secondary"}`} data-plan-yes disabled={busy} onClick={() => answer(a, 0)}>
        {a.yes}
      </button>
      <button type="button" className="m-btn m-btn-secondary" data-plan-notyet disabled={busy} onClick={() => answer(a, 1)}>
        {a.later}
      </button>
      {a.no ? (
        <button type="button" className="rp-link" data-plan-no disabled={busy} onClick={() => answer(a, 2)}>
          {a.no}
        </button>
      ) : null}
      {a.fix ? (
        <button type="button" className="rp-link" data-plan-fix disabled={busy} onClick={() => void tap(a, "notReply")}>
          That wasn&apos;t a reply
        </button>
      ) : null}
    </div>
  );
  // What waits under the card that leads: the same rows and the next note, whatever it asks.
  const under = restOf(p, intro?.entry);
  const one = state === "waiting" || state === "ask" || state === "ending" ? p.picks[0] : undefined;
  const steps = planSteps(p);

  return (
    <section className="fr" aria-labelledby="rp-h" data-first-reply={state} ref={root}>
      {state === "ending" ? null : <PlanSaid live />}
      <article className={`rp-card${state === "won" ? " won" : ""}`}>
        <span className={`rp-tab${state === "won" ? " gold" : ""}`}>{state === "won" ? (p.won!.only ? "First reply" : "New reply") : state === "ending" ? `Trial ends ${p.ends}` : planTab(p)}</span>
        <h1 className="rp-h" id="rp-h" ref={heading} tabIndex={-1} data-day-head>
          {w.head}
        </h1>
        {w.line ? <p className="rp-p">{w.line}</p> : null}
        {state === "ending" ? null : (
          <ol className="rp-steps" aria-label="Your steps" data-wide={/ of /.test(steps[0].label) ? "" : undefined}>
            {steps.map((s, k) => (
              <li key={k} className={s.at} aria-current={s.at === "now" ? "step" : undefined}>
                <i aria-hidden="true">{s.at === "done" ? <Ic n="check" /> : k + 1}</i>
                <span>{s.label}</span>
                {s.at === "done" ? <span className="sr-only">done</span> : null}
              </li>
            ))}
          </ol>
        )}
        {state === "start" && p.picks.length ? (
          <>
            {picks(true)}
            {p.swap ? (
              <button type="button" className="rp-link" data-plan-swap-on aria-pressed={swap} onClick={() => setSwap((v) => !v)}>
                {swap ? "Keep these" : "Swap a company"}
              </button>
            ) : null}
          </>
        ) : null}
        {state === "waiting" ? rows(p.sent, true) : null}
        {state === "ask" ? answers(q!, true) : null}
        {state === "won" ? (
          <div className="rp-asks">
            {/* Answered: what is left is the call. A follow-up on it is here too, since Follow up below leaves this deal out. */}
            {p.won!.waits ? (
              <button type="button" className="m-btn m-btn-primary" data-plan-reply onClick={() => goFollow(p.won!.entry, `${p.won!.named ? "Reply" : "Write back"} to ${p.won!.first}`, p.won!.co.name ?? "", p.won!.first, true)}>
                {p.won!.named ? `Reply to ${p.won!.first}` : "Write back"}
              </button>
            ) : null}
            <button type="button" className={`m-btn ${p.won!.waits ? "m-btn-secondary" : "m-btn-primary"}`} data-plan-booked disabled={busy} onClick={() => (pipe?.pipe2 && pipe.entries.some((e) => e.id === p.won!.entry) ? setBooking(p.won!) : void tap(p.won!, "booked"))}>
              Call booked already
            </button>
            {p.won!.waits ? null : (
              <button type="button" className="m-btn m-btn-secondary" data-plan-again onClick={() => goFollow(p.won!.entry, `Follow up with ${p.won!.first}`, p.won!.co.name ?? "", p.won!.first, false)}>
                Follow up
              </button>
            )}
            <button type="button" className="rp-link" data-plan-open title={p.won!.co.name ?? undefined} onClick={() => c.openCompany(p.won!.co.id)}>
              <span className="rp-open">Open {p.won!.co.name ?? "this company"}</span>
            </button>
          </div>
        ) : null}
        {state === "ending" ? <Ending p={p}>{p.talks.length ? rows(p.talks, false, true) : null}</Ending> : null}
      </article>
      {state === "ending" ? <PlanSaid live /> : null}

      {p.also && !intro ? (
        <article className="rp-card" data-plan-also>
          <h2 className="rp-h2">{p.also.head}</h2>
          {p.also.line ? <p className="rp-p">{p.also.line}</p> : null}
          {answers(p.also, false)}
        </article>
      ) : null}
      {/* The next two notes come right after a win, and whoever still waits after them. */}
      {state === "won" && p.picks.length ? (
        <article className="rp-card" data-plan-more>
          <h2 className="rp-h2">{numWord(p.picks.length)} more to write to today</h2>
          {picks(false)}
        </article>
      ) : null}
      {under.length ? (
        <article className="rp-card" data-plan-out>
          <h2 className="rp-h2">{under.every((r) => r.waits && r.act !== "write") ? "Waiting for a reply" : "Your other notes"}</h2>
          {rows(under, false)}
        </article>
      ) : null}
      {one ? (
        <article className="rp-card" data-plan-next>
          <span className="rp-tab gold">Next note</span>
          <h2 className="rp-h2">{whole(one.head, one.co.name)}.</h2>
          {one.sub ? <p className="rp-p">{one.sub}.</p> : null}
          {/* Nobody to write to above: this note is the one main action. */}
          {seeBtn(one, state === "waiting" && !p.sent[0]?.act, true)}
        </article>
      ) : null}
      {state === "ask" && p.connect && q!.kind !== "sent" ? (
        <article className="rp-card rp-con" data-plan-connect>
          <BrandLogo brand="gmail" size={28} named />
          <span className="rp-t">
            <b>Let Merlin spot replies</b>
            <small>Reads who wrote and when, never the words.</small>
          </span>
          <button type="button" className="m-btn m-btn-secondary" onClick={() => openSettings(c.openPage, "conn", "google")}>
            Connect Gmail
          </button>
        </article>
      ) : null}

      <ToastVia value={toast}>
        {note ? (
          <PlanNoteCtx.Provider value={{ tab: note.tab, why: note.why, skip: note.swap ? () => void skip(note.co) : null, used: (n) => void opened(note.co.id, n), notYet: () => void opened(note.co.id, { no: true }), drawn: () => setOpening(null) }}>
            <NextStepSheet key={note.co.id} id={note.co.id} rec={null} to={note.to} way={note.way} onClose={() => (setNote(null), closed(note.from ?? note.co.id))} />
          </PlanNoteCtx.Provider>
        ) : null}
        {fRec ? (
          <PlanNoteCtx.Provider value={{ title: follow!.title, tab: "", why: follow!.why, paste: follow!.paste, skip: null, used: (n) => void opened(fRec.company, n), notYet: () => void opened(fRec.company, { no: true }) }}>
            <FollowUpSheet
              f={pipe?.due.find((x) => x.id === fRec.id) ?? null}
              rec={fRec}
              me={c.me}
              onClose={() => (setFollow(null), closed(fRec.id))}
              onLater={fRow?.act === "follow" ? () => (setFollow(null), void tap(fRow, "later")) : undefined}
              onReplied={fRow?.waits ? () => (setFollow(null), replied(fRow)) : undefined}
            />
          </PlanNoteCtx.Provider>
        ) : null}
      </ToastVia>
      {callRec ? <PlanCall r={callRec} busy={busy} onClose={() => setBooking(null)} onSave={(meet) => void book(booking!, meet)} /> : null}
    </section>
  );
}

/** A company's name at the start of a line stays in one piece where the line wraps on a phone. */
const whole = (line: string, co: string | null) =>
  co && line.startsWith(`${co} `) ? (
    <>
      <span className="rp-co">{co}</span>
      {line.slice(co.length)}
    </>
  ) : (
    line
  );

/** The trial's last days: their own conversations, their own counts, what closes, and what keeps it. */
function Ending({ p, children }: { p: ReplyPlan; children: ReactNode }) {
  const c = useApp();
  const plan = c.me.plan;
  const pay = plan ? (plan.keep === "close" ? plan.prices.closeMonth : plan.founding ? FOUNDING_PRICE : plan.prices.month) : null;
  const tiles = planTiles(p.n);
  return (
    <>
      {children}
      {tiles.length ? (
        <ul className="rp-tiles" data-n={tiles.length}>
          {tiles.map((t) => (
            <li key={t.label}>
              <b>{t.n}</b>
              <span>{t.label}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {plan ? (
        <div className="rp-asks">
          <button type="button" className="m-btn m-btn-primary" data-plan-keep={pay ?? undefined} onClick={() => openPlans("trial")}>
            Keep {keepName(plan)} · ${pay} a month
          </button>
          <button type="button" className="rp-link" data-plan-free onClick={() => openPlans("trial", { free: true })}>
            See what stays on Free
          </button>
        </div>
      ) : null}
    </>
  );
}
