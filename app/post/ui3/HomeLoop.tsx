"use client";

/**
 * Home, the daily loop (owner, Dec 21, 2026, from the approved mockup): who to target today and why, the targets waiting
 * for a first note, what needs following up, the pipeline, this week's signals. One list from the server (lib/dayList.ts),
 * in its order, with its counts: a section with nothing in it isn't drawn, a day still on its way is bones, never a zero,
 * and a day that failed is one line with Try again.
 *
 * Every button does the one thing it names. A draft opens Merlin's own note sheets, where nothing goes out without the
 * member's tap, and a target moves to Sent only when they say the note is out or it was sent there.
 */
import { firstOrFormer } from "@/lib/formerName";
import { draftOpen } from "../journey";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePlace } from "../../ui/place";
import dynamic from "next/dynamic";
import onDemand from "../onDemand";
import { FOLLOW_SHOWN, JOINS_SHOWN, LOGOS_SHOWN, NOTHING_TODAY, NO_WARM, CONN_WARM, HELD_WARM, IN_WARM, PHONE_FOLLOW, PHONE_LOGOS, PHONE_PICKS, PHONE_SHOWN, TARGETS_SHOWN, awayWords, dayHead, emptyDay, emptyWords, firstTarget, moreLine, morePicks, nextWords, picksHead, openPicks, followHead, hasPipeline, joinsHead, landsNext, landsWords, networkHead, pipelineHead, podTitle, signalsButton, stageMoney, targetMoves, targetsHead, unvalued, unvaluedLine, wonWords, type DayCo, type DayFollow, type DayNetwork, type DayPick, type DayTarget, type DayWay, type HomeDay } from "@/lib/dayTypes";
import { underPlan, withoutLead, type ReplyPlan } from "@/lib/firstReply";
import { STAGE_WORDS, type PipelineView } from "@/lib/pipeline";
import { picTitle } from "@/lib/paths/ties";
import { CAPPED_SHORT, cappedCount } from "@/lib/priceWords";
import { followUpHref } from "@/lib/caseShare/types";
import type { CoInfo } from "../model";
import { useApp } from "../shell/pages";
import { CoLink } from "../CoLink";
import { useToast } from "../../ui/shared";
import { trySave } from "../../ui/tryAgain";
import { SlackConnect } from "../../ui/SlackConnect";
import { useUi } from "../ui";
import { loadPipeline, pipelineAct, pipelineNow, undoAll, usePipeline } from "../pipelineStore";
import { openPlans } from "../Billing";
import { openItem } from "../Activity";
import { openContract } from "../contracts/open";
import { CoLogo, Av, ownClick } from "./parts";
import { Bone } from "../bones";
import { Ic } from "./icons";
import { MemberConnect } from "../InviteOne";
import { ConnectButton, openConversation } from "../Messages";
import { act as podAct } from "../pods/api";
import { askedOf } from "./dealState";
import { connectMember, connectNotNow } from "../growStore";
import { NextStepSheet } from "./NextStep";
import { FITS_WORDS } from "@/lib/visitors/words";
import { icpIsBlank } from "@/lib/idealClient";
import { useMedia } from "../hooks";
import { openMarket } from "./Market";
import { useMarket } from "./marketData";
import { setCrystalView } from "./crystalView";
import { setDealFocus, setPipelineFilter } from "./dealFocus";
import { useOncePerSession } from "./HomeMoves";
import { UnlockCoButton } from "./UnlockCoButton";
import { loadDay, sawDay, tapDay, useDay, useHeldPlan } from "./homeDayStore";
import { FirstReply } from "./FirstReply";
import { PlanSaid } from "./planSaid";
import * as shareApi from "./work/evidence/share/api";
import "./homeLoop.css";

const FollowUpSheet = onDemand((loading) => dynamic(() => import("../FollowUpSheet").then((m) => m.FollowUpSheet), { ssr: false, loading }));

/** The day didn't load: one line, with Try again. */
export const DAY_FAILED = "Your day didn't load.";

/** The home page's title, from the day itself (its document title and h1). */
export function HomeLoop({ since = null, look = null, lead = null }: { /** The deal of the lead whose card is over the day: it is said there alone. */ lead?: string | null; /** The member's last visit before this one. */ since?: string | null; /** Who's looking (look2/HomeCard.tsx), between Today and Your targets. Never on the first target's own page. */ look?: ReactNode }) {
  const c = useApp();
  const pipe = usePipeline(true).view;
  const { day: whole, failed } = useDay(true, since);
  const day = useMemo(() => whole && withoutLead(whole, lead), [whole, lead]);
  const held = useHeldPlan();

  // A deal changed anywhere (a note marked sent in its sheet, a move on Pipeline): the day follows. A target whose note
  // went out leaves Your targets the moment the pipeline says so, before the day is read again.
  const was = useRef<PipelineView | null>(null);
  const dayRef = useRef(day);
  dayRef.current = day;
  useEffect(() => {
    if (!pipe) return;
    const before = was.current;
    was.current = pipe;
    if (!before || before === pipe) return;
    for (const t of dayRef.current?.targets ?? []) {
      const e = pipe.entries.find((x) => x.id === t.entry);
      if (askedOf(e)) sawDay({ t: "asked", entry: t.entry });
      else if (e?.stage === "sent") sawDay({ t: "sent", entry: t.entry });
    }
    void loadDay();
  }, [pipe]);

  if (!day)
    return failed ? (
      <section className="dl-fail" role="alert" data-day-failed>
        <h1 className="dl-h1">{DAY_FAILED}</h1>
        <button type="button" className="m-btn m-btn-primary" onClick={() => void loadDay()}>
          Try again
        </button>
      </section>
    ) : (
      <DayBones />
    );

  // In the trial, until the first reply: the plan leads, and what is left of the loop waits quietly under it.
  const plan = day.reply ?? held;
  if (plan) return <PlanHome day={underPlan({ ...day, reply: plan })} plan={plan} pipe={pipe} look={look} />;
  const one = firstTarget(day);
  if (one) return <FirstTarget day={day} t={one} />;

  const net = day.network;
  // The sections the page draws, numbered as they show: a day with no picks starts at 1 all the same.
  const nums = [day.picks.length > 0, day.follow.length > 0, day.targets.length > 0, !!net, hasPipeline(day.pipeline)];
  const no = (k: number) => nums.slice(0, k + 1).filter(Boolean).length;
  const away = awayWords(day.away);
  return (
    <div className={`dl${c.me.look2?.home ? " dl-low" : ""}`} data-day={day.day}>
      {/* The plan's last answer ended it: its Undo is still here. */}
      <PlanSaid />
      <div className="dl-title">
        {away ? (
          <p className="dl-away" data-day-away>
            {away}
          </p>
        ) : null}
        {emptyDay(day) ? (
          <EmptyDay />
        ) : (
          <h1 className="dl-h1" data-day-head>
            {dayHead(day)}
          </h1>
        )}
      </div>
      {!day.ready ? (
        <button type="button" className="m-btn m-btn-primary dl-start" onClick={c.openProfile}>
          Set your function
          <Ic n="arrow" />
        </button>
      ) : null}
      {nums[0] || nums[1] ? (
        <div className={`dl-top${nums[0] && nums[1] ? "" : " one"}`}>
          {nums[0] ? <Picks day={day} n={no(0)} /> : null}
          {nums[1] ? <Follow day={day} pipe={pipe} n={no(1)} /> : null}
        </div>
      ) : null}
      {look}
      {nums[2] ? <Targets day={day} n={no(2)} /> : null}
      {net ? <Network net={net} n={no(3)} /> : null}
      {nums[4] ? <Pipeline day={day} n={no(4)} /> : null}
    </div>
  );
}

/** Your first reply (FirstReply.tsx) at the top, then the loop's own sections that have something in them: no numbers, no lime. */
function PlanHome({ day, plan, pipe, look }: { day: HomeDay; plan: ReplyPlan; pipe: PipelineView | null; look: ReactNode }) {
  const away = awayWords(day.away);
  return (
    <div className="dl" data-day={day.day}>
      {away ? (
        <p className="dl-away" data-day-away>
          {away}
        </p>
      ) : null}
      <FirstReply plan={plan} pipe={pipe} />
      <div className="dl dl-quiet">
        {day.follow.length ? (
          <div className="dl-top one">
            <Follow day={day} pipe={pipe} n={0} />
          </div>
        ) : null}
        {look}
        {day.picks.length ? <Picks day={day} n={0} /> : null}
        {day.targets.length ? <Targets day={day} n={0} /> : null}
        {day.network ? <Network net={day.network} n={0} /> : null}
        {hasPipeline(day.pipeline) ? <Pipeline day={day} n={0} /> : null}
      </div>
    </div>
  );
}

/** The first target was on this page before (kept on this device): "Your first target is Acme" is said once, then the page asks for the note. */
function useAgain(entry: string): boolean {
  const [again] = useState(() => {
    try {
      const was = localStorage.getItem("tp_first_target") === entry;
      if (!was) localStorage.setItem("tp_first_target", entry);
      return was;
    } catch {
      return false;
    }
  });
  return again;
}

/** Right after the first target (owner's mockup H, day 1): that company and the one next step, the day's others one tap away, Slack last. */
function FirstTarget({ day, t }: { day: HomeDay; t: DayTarget }) {
  const c = useApp();
  const [all, setAll] = usePlace<boolean>("home.first", false);
  const more = morePicks(day.picks);
  const slack = c.start.journey.steps.find((x) => x.key === "slack");
  const again = useAgain(t.entry);
  return (
    <div className="dl dl-one" data-day={day.day} data-day-first>
      <PlanSaid />
      <div className="dl-title">
        <h1 className="dl-h1" data-day-head>
          {dayHead(day, again)}
        </h1>
      </div>
      <ul className="dl-cards" data-n={1} data-day-targets={1}>
        <TargetCard t={t} first again={again} />
      </ul>
      {more && !all ? (
        <div className="m-panel dl-row1" data-more-picks>
          <b>{more}</b>
          <button type="button" className="m-btn m-btn-secondary" onClick={() => setAll(true)}>
            See them
          </button>
        </div>
      ) : null}
      {all && more ? <Picks day={openPicks(day)} n={0} /> : null}
      <Requests />
      {/* The path's own row under this names Slack while it is the next step: once on the page is enough. */}
      {slack && !slack.done && c.start.journey.next?.key !== "slack" ? (
        <div className="dl-row1 quiet" data-first-slack>
          <span>Get company alerts in Slack</span>
          <button type="button" className="m-btn m-btn-secondary" onClick={() => c.start.runJourney("slack")} aria-label="Connect Slack">
            <SlackConnect />
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** Nothing to target, write to or follow up: the true reason, from the member's own data, and the one thing to do about it. */
function EmptyDay() {
  const c = useApp();
  const { funnel, failed } = useMarket();
  const icp = c.me.icp ?? null;
  if (!funnel && !failed) return <Bone w={300} h={40} />;
  const w = emptyWords(icpIsBlank(icp) ? null : (funnel?.target.length ?? 0));
  // The companies didn't load: no reason is claimed.
  if (!funnel)
    return (
      <h1 className="dl-h1" data-day-head>
        {NOTHING_TODAY}
      </h1>
    );
  return (
    <>
      <h1 className="dl-h1" data-day-head>
        {w.head}
      </h1>
      {w.line ? <p className="dl-away">{w.line}</p> : null}
      <button type="button" className="m-btn m-btn-primary dl-start" data-empty-go={w.go} data-empty-n={w.go === "fit" ? funnel.target.length : undefined} onClick={() => (w.go === "fit" ? openMarket(c, { at: "target", why: null }) : c.openProfile())}>
        {w.button}
        <Ic n="arrow" />
      </button>
    </>
  );
}

/* ---------- pieces ---------- */

function Head({ n, tab, cls = "", id, children }: { n?: number; tab: string; cls?: string; id: string; children: ReactNode }) {
  return (
    <header className="dl-head">
      <p className="dl-tabs">
        {n ? (
          <span className="dl-num" aria-hidden="true">
            {n}
          </span>
        ) : null}
        <span className={`dl-tab ${cls}`}>{tab}</span>
      </p>
      <h2 className="dl-h2" id={id}>
        {children}
      </h2>
    </header>
  );
}

/** A company's logo from the day's own row: its picture, else its initials; a lock for one the member can't name (its picture is never asked for). */
export function DayLogo({ co, s }: { co: DayCo; s: number }) {
  const i = useMemo(() => ({ c: { id: co.name ? co.id : "", name: co.name ?? "", hidden: !co.name }, domain: null }) as unknown as CoInfo, [co.id, co.name]);
  return <CoLogo i={i} s={s} />;
}

const firstOf = (n: string) => firstOrFormer(n, n);

/* ---------- 1. Crystal Ball ---------- */

function Picks({ day, n }: { day: HomeDay; n: number }) {
  const c = useApp();
  const signals = () => {
    setCrystalView("signals");
    // The page first (it opens on its default range), then the seven days counted here.
    c.openPage("radar");
    c.shell.setRadarRange("7d");
  };
  const more = useOncePerSession("moves", day.more > 0);
  const words = picksHead(day.picks);
  const small = useMedia(PHONE);
  const [all, setAll] = usePlace<boolean>("home.picks", false);
  const rest = small && !all ? day.picks.length - PHONE_PICKS : 0;
  return (
    <section className="dl-cb" aria-labelledby="dl-picks" data-day-picks={day.picks.length}>
      <div className="dl-line">
        <Head n={n} tab={words.tab} cls="gold" id="dl-picks">
          {words.head}
        </Head>
        {signalsButton(day.market) ? (
          <button type="button" className="dl-link" data-market-all onClick={signals}>
            {signalsButton(day.market)}
          </button>
        ) : null}
      </div>
      <ul className="dl-rows">
        {(rest > 0 ? day.picks.slice(0, PHONE_PICKS) : day.picks).map((p) => (
          <PickRow key={p.co.id} p={p} />
        ))}
      </ul>
      {rest > 0 ? (
        <button type="button" className="m-btn m-btn-ghost dl-all" data-picks-all onClick={() => setAll(true)}>
          See {rest} more
          <Ic n="down" />
        </button>
      ) : null}
      {more ? (
        <div className="dl-more" data-more-moves>
          <span>{moreLine(day)}</span>
          <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => openPlans("crystal")}>
            See Pro
          </button>
        </div>
      ) : null}
    </section>
  );
}

/** What a pick's buttons do, on this page, on the new Home (home3/Home3.tsx) and on Pipeline (`deals`: a company added there leaves the list, so its Undo comes with the toast). */
export function usePick(p: DayPick, deals = false) {
  const c = useApp();
  const ui = useUi();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const id = p.co.id;
  const name = p.co.name ?? "This company";
  const open = p.can === "open-add" || p.can === "open-free" ? async () => (await ui.unlock({ entity: "company", id, field: "identity" }, { from: "crystal", quiet: true })) === true : null;
  const run = async (f: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await f();
    } finally {
      setBusy(false);
    }
  };
  const add = () =>
    run(async () => {
      await tapDay({ t: "add", id }, async () => {
        // The trial: opened with one of the day's opens first, then added. A refusal there says why itself.
        if (p.can === "open-add" && !(await open!())) return false;
        const r = await pipelineAct({ type: "pipeline.add", companyIds: [id], from: "crystal" });
        const entry = deals && r.ok ? pipelineNow()?.entries.find((e) => e.company === id)?.id : undefined;
        toast(r.ok ? `${name} is in your pipeline.` : r.message, !r.ok, entry ? { action: { label: "Undo", onClick: () => void out(entry) } } : undefined);
        return r.ok;
      });
    });
  const out = (entry: string) =>
    tapDay({ t: "undo", id }, async () => {
      const r = await pipelineAct({ type: "pipeline.remove", id: entry });
      toast(r.ok ? `${name} is out of your pipeline.` : r.message, !r.ok);
      return r.ok;
    });
  const undo = () =>
    run(async () => {
      await tapDay({ t: "undo", id }, async () => {
        const r = await pipelineAct({ type: "pipeline.remove", id: p.entry! });
        toast(r.ok ? `${name} is back in your picks.` : r.message, !r.ok);
        return r.ok;
      });
    });
  const notNow = () =>
    run(async () => {
      await tapDay({ t: "notNow", id }, async () => {
        // Not now is for good, on every Home.
        const r = await ui.act({ type: "move", id, op: "snooze", gone: true }, { quiet: true, silentError: true });
        toast(r.ok ? "Removed from Home." : r.message || "That didn't save. Try again.", !r.ok, r.ok ? { action: { label: "Undo", onClick: () => void trySave(toast, () => ui.act({ type: "move", id, op: "undo" }, { quiet: true, silentError: true })).then(() => loadDay()) } } : undefined);
        return r.ok;
      });
    });
  const openFree = () =>
    run(async () => {
      if (!(await open!())) return;
      void loadDay();
      // In the first days, what was unlocked is what they came to see.
      if (c.me.firstday || c.me.session) c.openCompany(p.co.id);
    });
  return { name, busy, waiting: !!p.entry?.startsWith("new:"), add, undo, notNow, openFree };
}
function PickRow({ p }: { p: DayPick }) {
  const c = useApp();
  const id = p.co.id;
  const { name, busy, waiting, add, undo, notNow, openFree } = usePick(p);
  const low = !!c.me.look2?.home;
  // The headline has said it already.
  const says = p.head.includes("your ideal client");
  const line = p.warm ? "You have a warm path there" : p.why ?? (p.fits && !says ? FITS_WORDS : p.signal);
  return (
    <li className={`dl-pick${p.state === "open" ? "" : " in"}`} data-pick={id} data-pick-state={p.state}>
      <CoLink id={id} className="dl-logo" label={p.co.name ? `Open ${p.co.name}` : "See this company"}>
        <DayLogo co={p.co} s={44} />
      </CoLink>
      <div className="dl-pick-t">
        <h3 className="dl-h3">{p.head}</h3>
        {p.facts && !(low && p.co.name && p.warm) ? <span className="dl-mut">{p.facts}</span> : null}
        {low ? (
          // One small line: the way in, else that the company fits, else how old the news is. A company with no name has its facts there already.
          (p.facts && !(p.co.name && p.warm)) || !line ? null : <span className="dl-mut">{line}</span>
        ) : p.fill ? (
          // Nothing new there this week: what is on file, and only what speaks for it.
          <>
            {p.why && !p.facts ? <span className="dl-mut">{p.why}</span> : null}
            {(p.fits && !says) || p.warm || p.conn || p.inside ? (
              <ul className="dl-chips" aria-label="Why this company">
                {p.fits && !says ? <Check>Fits you</Check> : null}
                {p.warm ? <Check>Warm path</Check> : p.conn ? <Check>{CONN_WARM}</Check> : p.inside ? <Check>{IN_WARM[p.inside]}</Check> : null}
              </ul>
            ) : null}
          </>
        ) : (
          <ul className="dl-chips" aria-label="Why this company">
            {p.fits ? <Check>Fits you</Check> : null}
            <Check>{p.signal}</Check>
            {p.warm ? <Check>Warm path</Check> : p.conn ? <Check>{CONN_WARM}</Check> : p.inside ? <Check>{IN_WARM[p.inside]}</Check> : <li className="dl-chip off">{p.held ? HELD_WARM : NO_WARM}</li>}
          </ul>
        )}
      </div>
      <div className="dl-acts">
        {p.state === "added" ? (
          <>
            <span className="dl-in" role="status">
              <Ic n="check" />
              In your pipeline
            </span>
            <button type="button" className="dl-link" data-pick-undo disabled={busy || waiting} onClick={() => void undo()}>
              Undo
            </button>
          </>
        ) : p.state === "moved" ? (
          <span className="dl-in" role="status">
            <Ic n="check" />
            {p.asked ? "Intro requested" : "Note sent"}
          </span>
        ) : (
          <>
            {p.can === "add" || p.can === "open-add" ? (
              <button type="button" className="m-btn m-btn-primary" data-pick-add disabled={busy} aria-label={`Add ${name} to pipeline`} onClick={() => void add()}>
                Add to pipeline
              </button>
            ) : p.can === "open-free" ? (
              <button type="button" className="m-btn m-btn-primary" data-pick-open disabled={busy} onClick={() => void openFree()}>
                <Ic n="lock" />
                Open it free
              </button>
            ) : p.can === "capped" ? (
              <button type="button" className="m-btn m-btn-secondary" disabled title={cappedCount(c.me.proOpens?.of)} aria-label={cappedCount(c.me.proOpens?.of)} data-capped>
                <Ic n="lock" />
                {CAPPED_SHORT}
              </button>
            ) : (
              <UnlockCoButton i={{ c: { id, empty: p.empty } }} className="m-btn m-btn-secondary" named onOpened={c.me.firstday || c.me.session ? () => c.openCompany(id) : undefined} />
            )}
            <button type="button" className="dl-link" data-pick-notnow disabled={busy} aria-label={`Not now: ${name}`} onClick={() => void notNow()}>
              Not now
            </button>
          </>
        )}
      </div>
    </li>
  );
}
const Check = ({ children }: { children: ReactNode }) => (
  <li className="dl-chip">
    <Ic n="check" />
    {children}
  </li>
);

/** One column, a thumb's width (homeLoop.css). */
const PHONE = "(max-width: 640px)";

/* ---------- 3. Your targets ---------- */

function Targets({ day, n }: { day: HomeDay; n: number }) {
  const c = useApp();
  const small = useMedia(PHONE);
  const [all, setAll] = usePlace<boolean>("home.targets", false);
  const xs = day.targets;
  const shown = small ? (all ? xs.length : PHONE_SHOWN) : TARGETS_SHOWN;
  return (
    <section className="dl-sec" aria-labelledby="dl-targets" data-day-targets={xs.length}>
      <Head n={n} tab="Your targets" id="dl-targets">
        {targetsHead(xs.length)}
      </Head>
      <ul className="dl-cards" data-n={Math.min(xs.length, TARGETS_SHOWN)}>
        {xs.slice(0, shown).map((t) => (
          <TargetCard key={t.co.id} t={t} />
        ))}
      </ul>
      {xs.length > shown ? (
        // On a phone the rest open in place; beside three cards, on Pipeline.
        <button type="button" className="m-btn m-btn-ghost dl-all" data-targets-all onClick={() => (small ? setAll(true) : c.openPage("pipeline"))}>
          See all {xs.length} targets
          <Ic n={small ? "down" : "arrow"} />
        </button>
      ) : null}
    </section>
  );
}

/** `first`: the first target, the card that is the page: why now is its title, and the next step says "Next". `again`: the page's headline asks for that step already. */
export function TargetCard({ t, first = false, again = false, row = false }: { t: DayTarget; first?: boolean; again?: boolean; /** One row among the follow-ups (the new Home's More for today): its name, when it was added, its buttons. */ row?: boolean }) {
  const c = useApp();
  const toast = useToast();
  const ui = useUi();
  const [ask, setAsk] = useState(false);
  const name = t.co.name ?? "This company";
  const w = t.way;
  const moves = targetMoves(t.co.name, w);
  const see = () => c.openCompany(t.co.id);
  const go = () => {
    // Day 1's draft step is done the moment the note is open, wherever it opens.
    if (draftOpen(c.start.journey)) void c.act({ type: "journeyMark", what: "draft" }, { quiet: true, silentError: true });
    setAsk(true);
  };
  const go1 = !w ? (
      <button type="button" className="m-btn m-btn-secondary" onClick={see}>
        Open the company
      </button>
    ) : w.route || w.record ? (
      <button type="button" className="m-btn m-btn-primary" data-target-go onClick={go}>
        {w.button}
      </button>
    ) : w.href ? (
      <>
        <a className="m-btn m-btn-primary" data-target-go href={w.href} target="_blank" rel="noopener noreferrer" aria-label={`Find who decides at ${name} on LinkedIn`}>
          {w.button}
        </a>
        <button type="button" className="dl-link" onClick={() => ui.openAdd({ companyId: t.co.id, mode: "person" })}>
          Add a contact
        </button>
      </>
    ) : (
      <button type="button" className="m-btn m-btn-primary" data-target-go onClick={see}>
        {w.button}
      </button>
    );
  if (row)
    return (
      <li className="dl-f" data-target={t.co.id} data-target-way={w?.kind ?? "wait"}>
        <button type="button" className="dl-f-t" onClick={see}>
          {name}
        </button>
        <div className="dl-f-b">
          <span className="dl-why">{t.added}</span>
          {go1}
        </div>
        {ask ? <NextStepSheet id={t.co.id} rec={null} onClose={() => setAsk(false)} /> : null}
      </li>
    );
  return (
    <li className="m-panel dl-card" data-target={t.co.id} data-target-way={w?.kind ?? "wait"}>
      <div className="dl-card-h">
        <CoLink id={t.co.id} className="dl-co" label={`Open ${name}`}>
          <DayLogo co={t.co} s={36} />
          <b>{(first && t.why) || name}</b>
        </CoLink>
        {first ? null : <span className={`dl-when${t.added === "Added today" ? " new" : ""}`}>{t.added}</span>}
      </div>
      {!w ? (
        <div className="dl-chain" aria-hidden="true">
          <Bone w="80%" h={38} />
        </div>
      ) : w.nodes.length ? (
        <ol className="dl-chain" aria-label={`Your way into ${name}`}>
          {w.nodes.map((x, k) => (
            <li key={k} className={x.role}>
              {x.role === "you" ? <span className="dl-you">You</span> : <Av name={x.label} s={38} hid={/^(Who decides|Their )/.test(x.label)} />}
              <b>{x.label}</b>
              {x.sub ? <small>{picTitle(x.sub)}</small> : null}
            </li>
          ))}
        </ol>
      ) : null}
      <h3 className="dl-h3 sm">{!w ? "Checking who you know there." : first && !again ? nextWords(w) : w.head}</h3>
      {moves && !first ? (
        <p className="dl-moves">
          <b>
            <Ic n="check" />
            In your pipeline.
          </b>{" "}
          {moves}
        </p>
      ) : null}
      <div className="dl-card-go">
        {go1}
      </div>
      {/* The one next step every page opens (NextStepSheet.tsx): the same person, note and "Did you send the note to Dana?". */}
      {ask ? <NextStepSheet id={t.co.id} rec={null} onClose={() => setAsk(false)} /> : null}
    </li>
  );
}

/* ---------- 2. Follow up ---------- */

function Follow({ day, pipe, n }: { day: HomeDay; pipe: PipelineView | null; n: number }) {
  const [all, setAll] = usePlace<boolean>("home.follow", false);
  const xs = day.follow;
  const small = useMedia(PHONE);
  const shown = all ? xs : xs.slice(0, small ? PHONE_FOLLOW : FOLLOW_SHOWN);
  return (
    <section className="m-panel dl-box" aria-labelledby="dl-follow" data-day-follow={xs.length}>
      <Head n={n} tab="Follow up" cls="rust" id="dl-follow">
        {followHead(xs)}
      </Head>
      <ul className="dl-rows">
        {shown.map((f) => (
          <FollowRow key={f.key} f={f} pipe={pipe} />
        ))}
      </ul>
      {xs.length > shown.length ? (
        <button type="button" className="m-btn m-btn-ghost dl-all" data-follow-all onClick={() => setAll(true)}>
          See all {xs.length}
          <Ic n="down" />
        </button>
      ) : null}
    </section>
  );
}

/** What a follow-up's buttons do, and the note it opens, on this page and on the new Home (home3/Home3.tsx). */
export function useFollow(f: DayFollow, pipe: PipelineView | null) {
  const c = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(false);
  /** What a tap did to the deal, with its Undo: the row comes back with the deal. */
  const said = (r: Awaited<ReturnType<typeof pipelineAct>>) => (toast(r.message, !r.ok, r.ok && r.tap ? undoAll(toast, [r.tap], () => void loadDay()) : undefined), r.ok);
  const later = async () => {
    if (busy || !f.entry) return;
    setNote(false);
    setBusy(true);
    await tapDay({ t: "followed", key: f.key }, async () => said(await pipelineAct({ type: "pipeline.snooze", id: f.entry!, tomorrow: true })));
    setBusy(false);
  };
  const rec = f.entry ? (pipe?.entries.find((e) => e.id === f.entry) ?? null) : null;
  const toDeal = () => {
    if (f.entry) setDealFocus(f.entry);
    else if (f.kind === "intro") setPipelineFilter("intros");
    c.openPage("pipeline");
  };
  const hide = async () => {
    if (busy) return;
    setBusy(true);
    const act = (undo?: true) => (f.hide === "deal" && f.entry ? pipelineAct({ type: "pipeline.hideLate", ids: [f.entry], ...(undo ? { undo } : {}) }) : pipelineAct({ type: "pipeline.hideRow", key: f.key, ...(undo ? { undo } : {}) } as never));
    await tapDay({ t: "followed", key: f.key }, async () => {
      const r = await act();
      toast(r.message, !r.ok, r.ok ? { action: { label: "Undo", onClick: () => void trySave(toast, () => act(true)).then(() => loadDay()) } } : undefined);
      return r.ok;
    });
    setBusy(false);
  };
  const go = async () => {
    switch (f.act) {
      case "note":
        return rec ? setNote(true) : toDeal();
      case "paper":
        return f.paper === "contract" ? openContract(c, f.ref!) : openItem(c, { pr: f.ref! });
      case "deal":
        return toDeal();
      case "chat":
        return openConversation(c.openPage, f.ref!);
      case "case": {
        const href = followUpHref({ email: f.mail?.email ?? null, caseTitle: f.mail?.caseTitle ?? "" });
        await tapDay({ t: "followed", key: f.key }, async () => !shareApi.failed(await shareApi.changeLink(f.ref!, { done: true })));
        return href ? void window.location.assign(href) : c.openPage("evidence");
      }
      case "met": {
        if (busy) return;
        setBusy(true);
        await tapDay({ t: "followed", key: f.key, to: "meeting" }, async () => said(await pipelineAct({ type: "pipeline.move", id: f.entry!, stage: "meeting", from: "replied" })));
        setBusy(false);
      }
    }
  };
  // Back tomorrow, on every Home.
  const laterWord = "Later";
  const away = () => void (f.hide === "later" ? later() : hide());
  const sheet =
    note && rec ? (
        <FollowUpSheet
          onLater={f.hide === "later" ? () => void later() : undefined}
          f={pipe?.due.find((x) => x.id === rec.id) ?? null}
          rec={rec}
          me={c.me}
          {...(f.kind === "event" && f.paper ? { paper: f.paper } : {})}
          onClose={() => setNote(false)}
          onReplied={rec.ask ? () => (setNote(false), void tapDay({ t: "followed", key: f.key, to: "replied" }, async () => said(await pipelineAct({ type: "pipeline.move", id: rec.id, stage: "replied", from: rec.stage })))) : undefined}
        />
    ) : null;
  return { busy, toDeal, go: () => void go(), away, sheet, awayWord: f.hide === "later" ? laterWord : "Hide" };
}
export function FollowRow({ f, pipe }: { f: DayFollow; pipe: PipelineView | null }) {
  const c = useApp();
  const { busy, toDeal, go, away, sheet, awayWord } = useFollow(f, pipe);
  return (
    <li className="dl-f" data-follow={f.kind} data-follow-key={f.key}>
      <button type="button" className="dl-f-t" onClick={toDeal}>
        {f.title}
      </button>
      <div className="dl-f-b">
        <span className={`dl-why ${f.tone}`}>{f.why}</span>
        <button type="button" className="dl-link" data-follow-hide disabled={busy} title={awayWord} aria-label={`${awayWord}: ${f.title}`} onClick={away}>
          {c.me.look2?.home ? <Ic n="x" /> : awayWord}
        </button>
        <button type="button" className="m-btn m-btn-secondary dl-f-go" data-follow-go disabled={busy} onClick={go}>
          {f.button}
        </button>
      </div>
      {sheet}
    </li>
  );
}

/* ---------- 4. Your Fractional Network ---------- */

export function Network({ net, n }: { net: DayNetwork; n: number }) {
  const c = useApp();
  const [all, setAll] = usePlace<boolean>("home.joins", false);
  const { connect, joins, pod } = net;
  // Said yes to here: the headline stops saying they want to connect the moment they are connected.
  const [met, setMet] = useState<string[]>([]);
  const open = joins.filter((j) => !met.includes(j.key));
  const last = joins.find((j) => j.key === met[met.length - 1]);
  const joinWords = open.length || !last ? joinsHead(open.length ? open : joins) : `You and ${last.first} are connected.`;
  const lead = connect.length ? "connect" : joins.length ? "joins" : "pod";
  const small = useMedia(PHONE);
  const [more, setMore] = usePlace<boolean>("home.connect", false);
  const people = small && !more ? connect.slice(0, PHONE_SHOWN) : connect;
  const shown = all ? joins : joins.slice(0, small ? PHONE_SHOWN : JOINS_SHOWN);
  return (
    <section className="m-panel dl-box dl-net" aria-labelledby="dl-net" data-day-network={connect.length}>
      <div className="dl-line">
        <Head n={n} tab="Your Fractional Network" cls="moss" id="dl-net">
          {lead === "connect" ? networkHead(connect.length) : lead === "joins" ? joinWords : podTitle(pod!)}
        </Head>
      </div>
      {connect.length ? (
        <ul className="dl-people">
          {people.map((p) => (
            <li key={p.id} data-connect={p.id}>
              <span className="dl-who">
                <Av name={p.name} s={38} />
                <span>
                  <b>{p.name}</b>
                  <small>{p.title}</small>
                </span>
              </span>
              <h3 className="dl-h3">{p.head}</h3>
              {p.sub ? <p className="dl-mut">{p.sub}</p> : null}
              <MemberConnect m={p} className="m-btn m-btn-primary" />
            </li>
          ))}
        </ul>
      ) : null}
      {connect.length > people.length ? (
        <button type="button" className="m-btn m-btn-ghost dl-all" data-connect-all onClick={() => setMore(true)}>
          See all {connect.length} fractionals
          <Ic n="down" />
        </button>
      ) : null}
      {joins.length || pod ? (
        <div className="dl-net-b">
          {joins.length ? (
            <div className="dl-joins" data-day-joins={joins.length}>
              {lead === "joins" ? null : <h3 className="dl-h3 big">{joinWords}</h3>}
              <ul className="dl-rows">
                {shown.map((j) => j.kind === "request" ? <RequestRow key={j.key} j={j} yes={() => setMet((m) => [...m, j.key])} /> : (
                  <li key={j.key} data-join={j.kind}>
                    <Av name={j.name} s={38} />
                    <span>
                      <b>
                        {j.name} {j.kind === "accepted" ? "accepted" : "wrote to you"}
                      </b>
                      <small>{j.sub}</small>
                    </span>
                    <ConnectButton member={{ id: j.id, first: j.first }} className="m-btn m-btn-secondary" conversationId={j.chat ?? null} opener={`Hi ${j.first}, good to see you on Merlin. What kind of clients are you looking for?`} />
                  </li>
                ))}
              </ul>
              {joins.length > shown.length ? (
                <button type="button" className="m-btn m-btn-ghost dl-all" onClick={() => setAll(true)}>
                  See all {joins.length}
                  <Ic n="down" />
                </button>
              ) : null}
            </div>
          ) : null}
          {pod ? <PodPick pod={pod} title={lead !== "pod"} /> : null}
        </div>
      ) : null}
      <div className="dl-net-go">
        {/* Every fractional, messages and pods live in Community (navGroups.ts). */}
        <a className="dl-link" href={c.hrefOf("fractionals")} data-net-community onClick={(e) => ownClick(e) && (e.preventDefault(), c.openPage("fractionals"))}>
          See Community
        </a>
        <button type="button" className="m-btn m-btn-secondary" data-net-invite onClick={() => c.start.runJourney("invite")}>
          Invite someone you know
        </button>
      </div>
    </section>
  );
}

/** Who wants to connect, where Home isn't the full day yet (set-up, the first target): the bell leads here, so the answer is here. */
export function Requests() {
  const [open] = useState(() => new Set<string>());
  const day = useDay(true).day;
  const rows = (day?.network?.joins ?? []).filter((j) => j.kind === "request");
  // Answered with a yes, a row stays as "Connected" until Home is opened again: the day read after it no longer has it.
  const [seen, setSeen] = useState<DayNetwork["joins"]>([]);
  useEffect(() => {
    const add = rows.filter((j) => !open.has(j.key));
    add.forEach((j) => open.add(j.key));
    if (add.length) setSeen((s) => [...s, ...add]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day]);
  if (!seen.length) return null;
  return (
    <section className="m-panel dl-box dl-net" aria-label={joinsHead(seen)} data-day-requests={seen.length}>
      <div className="dl-joins">
        <ul className="dl-rows">
          {seen.map((j) => (
            <RequestRow key={j.key} j={j} gone={() => setSeen((s) => s.filter((x) => x.key !== j.key))} />
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Someone on Merlin tapped Connect: one tap connects the two, and "Not now" takes the row away for good. They are never told. */
function RequestRow({ j, gone, yes: met }: { j: DayNetwork["joins"][number]; gone?: () => void; yes?: () => void }) {
  const toast = useToast();
  const [st, setSt] = useState<"open" | "busy" | "connected" | "gone">("open");
  const answer = async (yes: boolean) => {
    if (st === "busy") return;
    setSt("busy");
    const r = await (yes ? connectMember(j.id) : connectNotNow(j.id));
    if (r.error) return setSt("open"), toast(r.error, true);
    setSt(yes ? "connected" : "gone");
    if (yes) met?.();
    // "Connected" stays on the row until Home is opened again.
    if (!yes) gone?.(), void loadDay();
  };
  if (st === "gone") return null;
  return (
    <li data-join="request" data-request={st}>
      <Av name={j.name} s={38} />
      <span>
        <b>
          {j.name}
          {st === "connected" ? null : " wants to connect"}
        </b>
        <small>{j.sub}</small>
      </span>
      {st === "connected" ? (
        <strong className="dl-yes" role="status">
          Connected
        </strong>
      ) : (
        <span className="dl-ans">
          <button type="button" className="dl-link" disabled={st === "busy"} onClick={() => void answer(false)} aria-label={`Not now, ${j.first}`}>
            Not now
          </button>
          <button type="button" className="m-btn m-btn-primary" disabled={st === "busy"} onClick={() => void answer(true)} aria-label={`Connect with ${j.first}`}>
            Connect
          </button>
        </span>
      )}
    </li>
  );
}

function PodPick({ pod, title }: { pod: NonNullable<DayNetwork["pod"]>; title: boolean }) {
  const c = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const names = pod.who.map((x) => x.first).join(" and ");
  const start = async () => {
    if (busy) return;
    setBusy(true);
    // The pod, then each invite: the member's one tap, and both are asked on Merlin (Pods). They join only if they say yes.
    const say = (e: unknown) => (e instanceof Error ? e.message : "Your pod didn't start. Try again.");
    const r = await podAct({ op: "start" }).catch((e: unknown) => (toast(say(e), true), null));
    if (!r?.pod) return setBusy(false);
    const sent = await Promise.all(pod.who.map((x) => podAct({ op: "invite", pod: r.pod, member: x.id }).then(() => true, () => false)));
    const lost = pod.who.filter((_, k) => !sent[k]).map((x) => x.first);
    toast(lost.length ? `Your pod is started, but Merlin couldn't invite ${lost.join(" and ")}.` : `${names} got your pod invite.`, lost.length > 0);
    void loadDay();
    c.openPage("pods");
  };
  return (
    <div className="dl-pod" data-day-pod>
      {title ? <h3 className="dl-h3 big">{podTitle(pod)}</h3> : null}
      <ol className="dl-chain" aria-label={`You, ${names}`}>
        <li>
          <span className="dl-you">You</span>
          <b>You</b>
          <small>{pod.fn}</small>
        </li>
        {pod.who.map((x) => (
          <li key={x.id}>
            <Av name={x.name} s={38} />
            <b>{x.name}</b>
            <small>{x.fn}</small>
          </li>
        ))}
      </ol>
      <p className="dl-mut">{pod.line}</p>
      <div className="dl-acts">
        <button type="button" className="m-btn m-btn-primary" data-pod-start disabled={busy} onClick={() => void start()}>
          Start this pod
        </button>
        <button type="button" className="dl-link" onClick={() => c.openPage("fractionals")}>
          See other matches
        </button>
      </div>
    </div>
  );
}

/* ---------- 5. Your pipeline ---------- */

function Pipeline({ day, n }: { day: HomeDay; n: number }) {
  const c = useApp();
  const p = day.pipeline;
  const next = landsNext(p);
  const none = unvalued(p).filter((x) => !!x.name);
  const won = wonWords(p);
  const logos = useMedia(PHONE) ? PHONE_LOGOS : LOGOS_SHOWN;
  const [adding, setAdding] = useState(false);
  return (
    <section className="m-panel dl-box dl-pipe" aria-labelledby="dl-pipe" data-day-pipeline>
      <div className="dl-pipe-h">
        <Head n={n} tab="Your pipeline" id="dl-pipe">
          {pipelineHead(p)}
        </Head>
        {won ? <span className="dl-won">{won}</span> : null}
      </div>
      <ul className="dl-stages">
        {p.map((s) => {
          const money = stageMoney(s);
          return (
            <li key={s.key} data-stage={s.key} data-stage-n={s.deals.length}>
              <button type="button" className="dl-stage-t" onClick={() => c.openPage("pipeline")} aria-label={`${STAGE_WORDS[s.key]}: ${s.deals.length}. Open your pipeline`}>
                <b>{STAGE_WORDS[s.key]}</b>
                <span>{s.deals.length}</span>
              </button>
              <div className="dl-logos">
                {s.deals.slice(0, s.deals.length > logos ? logos - 1 : logos).map((d) => (
                  <CoLink key={d.entry} id={d.id} className="dl-logo" label={`Open ${d.name ?? "this company"}`}>
                    <DayLogo co={d} s={30} />
                  </CoLink>
                ))}
                {s.deals.length > logos ? <span className="dl-plus">+{s.deals.length - logos + 1}</span> : null}
                {next?.stage === s.key ? <span className="dl-next">{landsWords(next.name)}</span> : null}
              </div>
              {money ? (
                <span className="dl-mut dl-stage-m">
                  {money.split(", ")[0]}
                  {money.includes(", ") ? <i>, {money.split(", ")[1]}</i> : null}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      {none.length ? (
        adding ? (
          <AddValue key={none[0].entry} id={none[0].entry} name={none[0].name!} onClose={() => setAdding(false)} />
        ) : (
          <div className="dl-value">
            <span>{unvaluedLine(none.length)}</span>
            <button type="button" className="m-btn m-btn-secondary m-btn-sm" data-add-value onClick={() => setAdding(true)}>
              Add value
            </button>
          </div>
        )
      ) : null}
    </section>
  );
}

/** What one deal is worth a month, in the member's own number. Saved, the next one without a value asks. */
function AddValue({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const toast = useToast();
  const [v, setV] = useState("");
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => box.current?.focus(), []);
  const digits = v.replace(/\D/g, "").slice(0, 6);
  const save = async () => {
    const amount = Number(digits);
    if (!amount) return box.current?.focus();
    if (id.startsWith("new:")) return toast("That deal is still saving.", true);
    await tapDay({ t: "value", id, amount }, async () => {
      const r = await pipelineAct({ type: "pipeline.value", id, value: amount, was: { value: null } } as never);
      toast(r.message, !r.ok);
      return r.ok;
    });
  };
  return (
    <form className="dl-value" data-value-form onSubmit={(e) => (e.preventDefault(), void save())}>
      <label htmlFor="dl-v">What is {name} worth a month?</label>
      <span className="dl-money">
        <span aria-hidden="true">$</span>
        <input ref={box} id="dl-v" inputMode="numeric" autoComplete="off" placeholder="9,000" value={digits ? Number(digits).toLocaleString("en-US") : ""} onChange={(e) => setV(e.target.value)} />
      </span>
      <button type="submit" className="m-btn m-btn-secondary" disabled={!Number(digits)}>
        Save value
      </button>
      <button type="button" className="dl-link" onClick={onClose}>
        Not now
      </button>
    </form>
  );
}

/* ---------- on its way ---------- */

/** The page's own shape while the day loads: no number, no "nothing". */
export function DayBones() {
  return (
    <div className="dl" role="status" aria-busy="true" aria-label="Loading your day" data-day-loading>
      <Bone w={300} h={40} />
      <div className="dl-top">
          <div className="dl-cb">
            {[0, 1, 2].map((k) => (
              <div key={k} className="dl-pick">
                <Bone w={44} h={44} />
                <div className="dl-pick-t">
                  <Bone w="70%" h={18} />
                  <Bone w="50%" h={14} soft />
                </div>
              </div>
            ))}
          </div>
          <div className="m-panel dl-box">
            {[0, 1, 2].map((k) => (
              <div key={k} className="dl-f">
                <Bone w="75%" h={16} />
                <Bone w="45%" h={14} soft />
              </div>
            ))}
          </div>
      </div>
    </div>
  );
}
