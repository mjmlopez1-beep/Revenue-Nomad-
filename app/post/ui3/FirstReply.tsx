"use client";

/**
 * "Your first reply" (lib/firstReply.ts has the plan and its words): the top of a trial member's Home until one real reply is in.
 * Everything on it comes from the day (lib/dayList.ts), and every tap is one Merlin already had: the drafted note, the follow-up,
 * the pipeline's own moves. It holds the page's one lime button; what is under it is quiet (homeLoop.css).
 */
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { DayCo } from "@/lib/dayTypes";
import { PLAN_ROWS, PLAN_TAB, numWord, planHead, planSteps, planTiles, type PlanPick, type PlanSent, type ReplyPlan } from "@/lib/firstReply";
import type { PipelineView } from "@/lib/pipeline";
import { FOUNDING_PRICE } from "@/lib/billing/founding";
import { useApp } from "../shell/pages";
import { CoLink } from "../CoLink";
import { useToast } from "../../ui/shared";
import { useUi } from "../ui";
import { BrandLogo } from "../../ui/BrandLogo";
import { pipelineAct } from "../pipelineStore";
import { keepName, openPlans } from "../Billing";
import { useMarkTrialShowing } from "../nudges";
import { openConversation } from "../Messages";
import { step } from "../recorder";
import { setDealFocus } from "./dealFocus";
import { loadDay, tapDay } from "./homeDayStore";
import { NextStepSheet } from "./NextStep";
import { PlanNoteCtx } from "./planNote";
import { DayLogo } from "./HomeLoop";
import { Av } from "./parts";
import { Ic } from "./icons";

const FollowUpSheet = dynamic(() => import("../FollowUpSheet").then((m) => m.FollowUpSheet), { ssr: false });

/** Once a tab: the label alone, never who or which company (lib/steps/spec.ts). */
const told = new Set<string>();
const tell = (s: "shown" | "note") => {
  if (told.has(s)) return;
  told.add(s);
  step("first_reply", { step: s });
};

export function FirstReply({ plan: p, pipe }: { plan: ReplyPlan; pipe: PipelineView | null }) {
  const c = useApp();
  const ui = useUi();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  // The note open now, by company: it stays open while the day is read again under it.
  const [note, setNote] = useState<{ co: DayCo; tab: string; why: string } | null>(null);
  const [follow, setFollow] = useState<string | null>(null);
  const [swap, setSwap] = useState(false);
  useEffect(() => tell("shown"), []);
  useMarkTrialShowing(p.state === "ending");
  const w = planHead(p);
  const heading = useRef<HTMLHeadingElement>(null);

  const once = async (f: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      await f();
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "That didn't save. Try again.", true);
    } finally {
      setBusy(false);
    }
  };
  const see = (x: PlanPick, k: number) =>
    once(async () => {
      // A company locked in the trial opens with one of the day's free opens first. A refusal there says why itself.
      if (x.open && (await ui.unlock({ entity: "company", id: x.co.id, field: "identity" }, { from: "crystal", quiet: true })) !== true) return;
      tell("note");
      if (c.start.journey.next?.key === "draft") void c.act({ type: "journeyMark", what: "draft" }, { quiet: true, silentError: true });
      setNote({ co: x.co, tab: p.state === "start" ? `Note ${p.n.notes + k + 1} of ${p.goal}` : "Next note", why: x.why });
    });
  const skip = (co: DayCo) =>
    once(async () => {
      setSwap(false);
      setNote(null);
      await tapDay({ t: "notNow", id: co.id }, async () => {
        const r = await ui.act({ type: "move", id: co.id, op: "snooze" }, { quiet: true, silentError: true });
        toast(r.ok ? "Swapped. Merlin can show it again in 7 days." : r.message || "That didn't save. Try again.", !r.ok, r.ok ? { action: { label: "Undo", onClick: () => void ui.act({ type: "move", id: co.id, op: "undo" }, { quiet: true, silentError: true }).then(() => loadDay()) } } : undefined);
        return r.ok;
      });
    });
  /** One of the pipeline's own moves, then the day again. */
  const move = (a: Record<string, unknown>, say = true) =>
    once(async () => {
      const r = await pipelineAct(a as never);
      if (say || !r.ok) toast(r.message, !r.ok);
      if (r.ok) (await loadDay(), heading.current?.focus());
    });
  const rowGo = (r: PlanSent) => {
    if (r.act === "read") return openConversation(c.openPage, r.chat!);
    if (r.act === "write") return setNote({ co: r.co, tab: "", why: "" });
    if (pipe?.entries.some((e) => e.id === r.entry)) return setFollow(r.entry);
    setDealFocus(r.entry);
    c.openPage("pipeline");
  };
  const fRec = follow ? (pipe?.entries.find((e) => e.id === follow) ?? null) : null;
  const picks = (lime: boolean) => (
    <ul className="rp-rows">
      {p.picks.map((x, k) => (
        <li key={x.co.id} data-plan-pick={x.co.id}>
          <CoLink id={x.co.id} className="dl-logo" label={x.co.name ? `Open ${x.co.name}` : "See this company"}>
            <DayLogo co={x.co} s={44} />
          </CoLink>
          <span className="rp-t">
            <b>{x.head}</b>
            <small>{x.sub}</small>
          </span>
          {swap ? (
            <button type="button" className="m-btn m-btn-secondary" data-plan-swap disabled={busy} aria-label={`Swap ${x.co.name ?? "this company"}`} onClick={() => void skip(x.co)}>
              Swap
            </button>
          ) : (
            <button type="button" className={`m-btn ${lime && !k ? "m-btn-primary" : "m-btn-secondary"}`} data-plan-see disabled={busy} aria-label={`See the note for ${x.co.name ?? "this company"}`} onClick={() => void see(x, k)}>
              See note
            </button>
          )}
        </li>
      ))}
    </ul>
  );
  const sentRows = (lime: boolean) => (
    <ul className="rp-rows">
      {p.sent.slice(0, PLAN_ROWS).map((r, k) => (
        <li key={r.entry} data-plan-sent={r.act ?? "wait"}>
          <Av name={r.who} s={44} />
          <span className="rp-t">
            <b>{r.who}</b>
            <small>{r.when}</small>
          </span>
          {r.act ? (
            <button type="button" className={`m-btn ${lime && !k ? "m-btn-primary" : "m-btn-secondary"}`} data-plan-go={r.act} onClick={() => rowGo(r)} aria-label={r.act === "follow" ? `Follow up with ${r.who}` : r.act === "write" ? `See the next note, after ${r.first}'s introduction` : `Read ${r.first}'s answer`}>
              {r.act === "follow" ? "Follow up" : r.act === "write" ? "See note" : "Read it"}
            </button>
          ) : (
            <span className="rp-sent">
              <Ic n="check" />
              Sent
            </span>
          )}
        </li>
      ))}
    </ul>
  );
  const more = p.sent.length > PLAN_ROWS || p.talks.length > PLAN_ROWS;

  return (
    <section className="fr" aria-labelledby="rp-h" data-first-reply={p.state}>
      <article className={`rp-card${p.state === "won" ? " won" : ""}`}>
        <span className={`rp-tab${p.state === "won" ? " gold" : ""}`}>{p.state === "won" ? "First reply" : p.state === "ending" ? `Trial ends ${p.ends}` : PLAN_TAB}</span>
        <h1 className="rp-h" id="rp-h" ref={heading} tabIndex={-1} data-day-head>
          {w.head}
        </h1>
        {w.line ? <p className="rp-p">{w.line}</p> : null}
        {p.state === "ending" ? null : (
          <ol className="rp-steps" aria-label="Your steps">
            {planSteps(p).map((s, k) => (
              <li key={s.label} className={s.at} aria-current={s.at === "now" ? "step" : undefined}>
                <i aria-hidden="true">{s.at === "done" ? <Ic n="check" /> : k + 1}</i>
                <span>{s.label}</span>
                {s.at === "done" ? <span className="sr-only">done</span> : null}
              </li>
            ))}
          </ol>
        )}
        {p.state === "start" ? (
          <>
            {picks(true)}
            {p.swap ? (
              <button type="button" className="rp-link" data-plan-swap-on aria-pressed={swap} onClick={() => setSwap((v) => !v)}>
                {swap ? "Keep these" : "Swap a company"}
              </button>
            ) : null}
          </>
        ) : p.state === "waiting" ? (
          sentRows(true)
        ) : p.state === "ask" ? (
          <div className="rp-asks">
            <button type="button" className="m-btn m-btn-primary" data-plan-yes disabled={busy} onClick={() => void move(p.ask!.intro ? { type: "pipeline.introMark", id: p.ask!.intro, status: "made" } : { type: "pipeline.move", id: p.ask!.entry, stage: "replied" }, !!p.ask!.intro)}>
              {p.ask!.intro ? `Yes, ${p.ask!.first} did` : `Yes, ${p.ask!.first} replied`}
            </button>
            <button type="button" className="m-btn m-btn-secondary" data-plan-notyet disabled={busy} onClick={() => void move({ type: "pipeline.hideRow", key: p.ask!.key }, false)}>
              Not yet
            </button>
            <button type="button" className="rp-link" data-plan-no disabled={busy} onClick={() => void move(p.ask!.intro ? { type: "pipeline.introMark", id: p.ask!.intro, status: "declined" } : { type: "pipeline.close", id: p.ask!.entry, stage: "lost" })}>
              {p.ask!.first} said no
            </button>
          </div>
        ) : p.state === "won" ? (
          <div className="rp-asks">
            <button type="button" className="m-btn m-btn-primary" data-plan-ready title={p.won!.co.name ?? undefined} onClick={() => c.openCompany(p.won!.co.id)}>
              <span className="rp-open">Open {p.won!.co.name ?? "this company"}</span>
            </button>
            <button type="button" className="rp-link" data-plan-booked disabled={busy} onClick={() => void move({ type: "pipeline.move", id: p.won!.entry, stage: "meeting" })}>
              Call booked already
            </button>
          </div>
        ) : (
          <Ending p={p} />
        )}
        {more ? (
          <button type="button" className="rp-link" onClick={() => c.openPage("pipeline")}>
            See them all
          </button>
        ) : null}
      </article>

      {p.state === "start" && p.sent.length ? (
        <article className="rp-card" data-plan-out>
          <h2 className="rp-h2">Waiting for a reply</h2>
          {sentRows(false)}
        </article>
      ) : null}
      {p.state === "waiting" && p.picks[0] ? (
        <article className="rp-card" data-plan-next>
          <span className="rp-tab gold">Next note</span>
          <h2 className="rp-h2">{p.picks[0].head}.</h2>
          <p className="rp-p">{p.picks[0].sub}.</p>
          <button type="button" className="m-btn m-btn-secondary rp-wide" data-plan-see disabled={busy} onClick={() => void see(p.picks[0], 0)}>
            See note
          </button>
        </article>
      ) : null}
      {p.state === "won" && p.picks.length ? (
        <article className="rp-card" data-plan-more>
          <h2 className="rp-h2">{numWord(p.picks.length)} more to write to today</h2>
          {picks(false)}
        </article>
      ) : null}
      {p.state === "ask" && p.connect ? (
        <article className="rp-card rp-con" data-plan-connect>
          <BrandLogo brand="gmail" size={28} named />
          <span className="rp-t">
            <b>Let Merlin spot replies</b>
            <small>Reads who wrote and when. Never the words.</small>
          </span>
          <button type="button" className="m-btn m-btn-secondary" onClick={() => c.openPage("integrations")}>
            Connect
          </button>
        </article>
      ) : null}

      {note ? (
        <PlanNoteCtx.Provider value={note.tab ? { tab: note.tab, why: note.why, skip: () => void skip(note.co) } : null}>
          <NextStepSheet key={note.co.id} id={note.co.id} rec={null} onClose={() => (setNote(null), void loadDay())} />
        </PlanNoteCtx.Provider>
      ) : null}
      {fRec ? (
        <FollowUpSheet
          f={pipe?.due.find((x) => x.id === fRec.id) ?? null}
          rec={fRec}
          me={c.me}
          onClose={() => setFollow(null)}
          onLater={() => (setFollow(null), void move({ type: "pipeline.snooze", id: fRec.id }))}
          onReplied={fRec.ask ? () => (setFollow(null), void move({ type: "pipeline.move", id: fRec.id, stage: "replied" }, false)) : undefined}
        />
      ) : null}
    </section>
  );
}

/** The trial's last days: their own conversations, their own counts, and what keeps them. */
function Ending({ p }: { p: ReplyPlan }) {
  const c = useApp();
  const plan = c.me.plan;
  const pay = plan ? (plan.keep === "close" ? plan.prices.closeMonth : plan.founding ? FOUNDING_PRICE : plan.prices.month) : null;
  const tiles = planTiles(p.n);
  return (
    <>
      <ul className="rp-rows">
        {p.talks.slice(0, PLAN_ROWS).map((t) => (
          <li key={t.entry} data-plan-talk={t.entry}>
            <Av name={t.who} s={44} />
            <span className="rp-t">
              <b>{t.who}</b>
              <small>{t.line}</small>
            </span>
          </li>
        ))}
      </ul>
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
          <button type="button" className="rp-link" onClick={() => openPlans("trial")}>
            See what stays on Free
          </button>
        </div>
      ) : null}
    </>
  );
}
