"use client";

/**
 * Home. Two states, one page:
 *
 *   early   while set-up is open (homePlan.ts): the greeting and the path with its one lime step.
 *   after   the daily loop (HomeLoop.tsx, the approved mockup of Dec 21, 2026): who to target today and why, your targets,
 *           what needs following up, your pipeline and this week's signals, drawn from the server's one list for the day
 *           (lib/dayList.ts). The path until it is walked, plan cards, firsts and your map wait under it.
 */
import { greetingAt, localHour } from "@/lib/localDay";
import { lateDeals, lateShown, memberToday } from "../pipeline/model";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { DealMoves, Firsts, FreeToday, LateMoves, useDealMoves } from "./HomeMoves";
import { useHomeNews, useLead } from "./look2/homeNew";
import { useAsks, useSlot } from "./look2/useSlot";
import { nextAsk } from "../stepAsks";
import { DayBones, HomeLoop, Requests } from "./HomeLoop";
import { useDay } from "./homeDayStore";
import { awayWords, firstTarget } from "@/lib/dayTypes";
import { withoutLead } from "@/lib/firstReply";
import { firstWaits } from "@/lib/visitors/lead";
import { FEATURE_NAME } from "@/lib/radar/types";
import { planKind } from "../display";
import type { RadarRow } from "@/lib/radar/types";
import { HomeDrive } from "../gdrive/HomeDrive";
import { useApp } from "../shell/pages";
import { sessionHome } from "../session/when";
import { openSession, openStop } from "../session/place";
import { nextAfter as sessionNext } from "@/lib/session";
import { post } from "../../ui/shared";
import { loadPipeline, usePipeline } from "../pipelineStore";
import { resultsLine, resultsOf, resultsRec } from "@/lib/results";
import { TrialEnded } from "../Today";
import { ProWelcome, TrialSummaryCard, endLine, openPlans } from "../Billing";
import { investorIn, kindLabel } from "../crystal/crystalModel";
import { Ic } from "./icons";
import { useUi3Head } from "./head";
import { openWarmMap, useWarmShared, warmTotal } from "./data";
import { JourneyPanel, PathRow } from "./Journey";
import { Fold } from "./Fold";
import { PodCard } from "./Day1";
import { AfterTrialCard } from "./AfterTrial";
import { ConfirmQueueCard } from "./ConfirmQueue";
import { SummaryBand, ownClick } from "./parts";
import { coFacts, coTitle, numWord } from "./model";
import { sinceWords } from "../todayModel";
import { hasTarget, pathLeads } from "./homePlan";
import type { CoInfo } from "../model";
import { InviteJoins } from "../HomePeers";
import { NameAsk } from "../network/NameAsk";
import { GrowTile } from "./GrowTile";
import { Num } from "../../ui/Num";
import { fullCount } from "@/lib/compactCount";
import { readHomeLine, readOf } from "@/lib/read/theRead";
import { gapWords, leaderOfRec, type LeaderStatus } from "@/lib/read/leaderStatus";
import type { MemberProof } from "@/lib/outreachStory";
import { CaseOpens } from "./work/evidence/share/CaseOpens";
import { EvHomeCards, noTop, useEvTop } from "./work/evidence/bank2/slot";
import { PageShell } from "./frames";
import { CodeMissed, Failed } from "../states";
import { Home4Bones } from "./home4/Bones";
import dynamic from "next/dynamic";
import onDemand from "../onDemand";

/** The new Home's code is on its way. */
function Waiting() {
  const again = useContext(CodeMissed);
  return (
    <PageShell template="summary">
      <div className="u3-wrap" data-home-wait>
        {again ? <Failed what="Home" retry={again} /> : <DayBones />}
      </div>
    </PageShell>
  );
}
function Waiting4() {
  const again = useContext(CodeMissed);
  return <PageShell template="summary">{again ? <Failed what="Home" retry={again} /> : <Home4Bones />}</PageShell>;
}
const firstName = (n: string) => n.trim().split(/\s+/)[0] || "there";

/** A Crystal Ball row's headline: the kind of opening its strongest signal points at, never a claim beyond it. */
const HomeLook = onDemand((loading) => dynamic(() => import("./look2/HomeLook").then((m) => m.HomeLook), { ssr: false, loading }), { wait: null });
const HomeSlot = onDemand((loading) => dynamic(() => import("./look2/HomeSlot").then((m) => m.HomeSlot), { ssr: false, loading }), { wait: null });
const SessionBack = onDemand((loading) => dynamic(() => import("../session/SessionHome").then((m) => m.SessionBack), { ssr: false, loading }), { wait: Waiting });
const SessionHome = onDemand((loading) => dynamic(() => import("../session/SessionHome").then((m) => m.SessionHome), { ssr: false, loading }), { wait: Waiting });
const Home3 = onDemand((loading) => dynamic(() => import("./home3/Home3").then((m) => m.Home3), { ssr: false, loading }), { wait: Waiting });
const Home4 = onDemand((loading) => dynamic(() => import("./home4/Home4").then((m) => m.Home4), { ssr: false, loading }), { wait: Waiting4 });
const FirstHome = onDemand((loading) => dynamic(() => import("./firstday/FirstHome").then((m) => m.FirstHome), { ssr: false, loading }), { wait: Waiting });
const HomeLead = onDemand((loading) => dynamic(() => import("./look2/HomeCard").then((m) => m.HomeLead), { ssr: false, loading }), { wait: null });

export function oppTitle(row: Pick<RadarRow, "kinds"> & Partial<Pick<RadarRow, "lines" | "whole">>, fn: string | null, lead?: LeaderStatus | null): string {
  const f = fn && fn !== "Other" && fn !== "Executive" ? fn : null;
  const emerging = f ? `An emerging ${f} opportunity` : "An emerging opportunity";
  switch (row.kinds[0]) {
    case "role":
      return f ? `Hiring for ${f} now` : "Hiring a fractional now";
    case "seat":
      return "A fractional seat opening up";
    case "tenure":
      return "A fractional seat a year in";
    case "departure":
      return f ? `A ${f} leadership gap` : "A leadership gap";
    case "gap":
      // Never "no leader" unless the read checked and found nobody: the read's own words (lib/read/leaderStatus.ts gapWords).
      return gapWords(lead ?? null, fn).title;
    case "arrival":
      return "A new leader will need a plan";
    case "rehire":
      return "A company that hires fractionals again";
    case "funding":
      return "Growing after a raise";
    case "investor-new-company":
      return investorIn(row);
    case "investor-add-on":
      return "Two companies coming together";
    case "sales-build":
    case "team-build":
      return "Building the team";
    default:
      return emerging;
  }
}

/** The first note is in the pipeline: the guided session shows it there, then its next stop. */
const noteUsed = () => openSession("note");
export function Ui3Home() {
  const c = useApp();
  const me = c.me;
  // "Later": the note keeps, and the next stop opens. One that is in the pipeline already is shown there first.
  const noteLater = () => {
    void c.act({ type: "session", op: "later", stop: "note" }, { quiet: true, silentError: true });
    if (pipe?.entries.length) noteUsed();
    else openStop(sessionNext(me.session!, "note"));
  };
  useUi3Head([], "Home");
  // The session's own pages are ready before the first tap, so a stop opens at once.
  const guide = !!me.session && !me.session.done;
  useEffect(() => {
    if (guide) void Promise.all([import("../session/Session"), import("../session/store").then((x) => x.loadSession())]).catch(() => {});
  }, [guide]);
  const warm = useWarmShared().data;
  const pipe = usePipeline(true).view;
  // Day 1's "before" (the Day 1 done card), once, as the path starts: the warm count is this page's.
  const startSent = useRef(false);
  useEffect(() => {
    // After the whole table is in: a write while it is on its way makes the page ask for it again (app/ui/netGuard.ts).
    if (startSent.current || c.waiting || me.day1?.start || me.plan?.afterTrial || !c.start.journey.next || !warm) return;
    startSent.current = true;
    // Straight to the server, never through act: a mark nobody sees on this page must not load the table again (PERF-2).
    void post({ action: { type: "journeyMark", what: "start", warm: warmTotal(warm) } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!warm, !!me.day1?.start, c.waiting]);

  // The path leads while set-up is open (homePlan.ts); the daily loop from there on.
  // A target saved on this page counts at once (the pipeline as the page has it), before the server's own tick comes back.
  const target = hasTarget(c.start.journey) || !!pipe?.entries.length;
  const off = !!useAsks()?.off.includes("setup");
  // Your first reply (RN_FIRST_REPLY) is a Home of its own while it runs.
  // The new Home's day is asked for here, while its code is still on its way (Home4.tsx only reads it).
  const plan = !!useDay(!!me.home4, c.legacy.homeProps.sinceAt).day?.reply;
  const [noFirst, setNoFirst] = useState(false);
  // Their note is open on the first Home: copying it ticks the stop at once, and the page stays under the note until it closes.
  const [noteOpen, setNoteOpen] = useState(false);
  const onNone = useCallback(() => setNoFirst(true), []);
  // The guided first session (RN_SESSION, post/session): its next stop leads Home until it is done.
  const guided = sessionHome(me);
  // The Home the owner approved (RN_HOME4): one for every plan, before, during and after the guided session. Your first reply keeps its own.
  if (me.home4 && !plan) return <Home4 />;
  // The first day's own Home (RN_FIRSTDAY): nothing to lead with there, and this one shows. In the guided session it is the note's stop.
  if (me.firstday === "home" && !noFirst && !guided) return <FirstHome onNone={onNone} />;
  const again = !!guided && "ask" in guided && !!guided.again;
  if (me.firstday === "home" && !noFirst && guided && "ask" in guided && (guided.ask === "note" || noteOpen) && !again) return <FirstHome onNone={onNone} slack={false} onNoteUsed={noteUsed} onNoteOpen={setNoteOpen} onLater={noteLater} />;
  const home = me.home3 && !plan ? <Home3 /> : pathLeads({ next: c.start.journey.next?.key ?? null, afterTrial: !!me.plan?.afterTrial, target, off }) ? <EarlyHome /> : <LoopHome />;
  // A stop put off on an earlier day: its card, over today's Home.
  if (again) return <SessionBack fallback={me.firstday === "home" && !noFirst ? <FirstHome onNone={onNone} /> : home} />;
  return guided ? <SessionHome fallback={home} /> : home;
}

/** Home while the path leads (homePlan.ts pathLeads). */
function EarlyHome() {
  const c = useApp();
  const hp = c.legacy.homeProps;
  const me = c.me;
  const data = hp.data;
  const { view: pipe, failed: noPipe } = usePipeline(true);
  const fn = me.function ?? null;
  const hello = useMemo(() => greetingAt(localHour()), []);
  const today = useMemo(() => new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }), []);
  const jNext = c.start.journey.next?.key ?? null;
  // What is late or moved on a deal still shows first. The count is every late deal, as Pipeline's cards say; a hidden one leaves the rows.
  const localToday = memberToday();
  // A new lead has its card: its deal is said there alone.
  const news = useHomeNews();
  const lead = useLead(news);
  const entries = pipe ? pipe.entries.filter((r) => r.id !== lead.deal) : [];
  const lateAll = lateDeals(entries, localToday);
  const late = lateShown(entries, localToday);
  const lateIds = new Set(lateAll.map((r) => r.id));
  const deals = useDealMoves(pipe).filter((d) => !lateIds.has(d.id));
  const asks = useAsks();
  const step = asks ? nextAsk(c.start.journey, { ...asks, quiet: false }) : null;

  return (
    <PageShell template="summary">
      <div className="u3-wrap" data-home-early={jNext ?? ""}>
        <SummaryBand art="titleHome" eyebrow={planKind(me) === "free" ? `${today} · Free plan` : today} ec="muted" title={`${hello}, ${firstName(me.name)}.`} lede="Your path to your next client is below." terrace={{ lit: false, arches: 3 }} />
        {lead.lead ? <HomeLead v={lead.lead} onGone={lead.gone} /> : null}
        {me.evbank ? <EvHomeCards lead={!!lead.lead} onTop={noTop} /> : null}
        {noPipe && !pipe ? (
          <p className="dl-lost" role="alert" data-pipe-failed>
            Your deals didn&apos;t load.
            <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => void loadPipeline(true)}>
              Try again
            </button>
          </p>
        ) : null}
        <LateMoves late={late} total={lateAll.length} today={localToday} pipe={pipe} />
        <InviteJoins />
        {/* A member who wants to connect: the bell leads here. */}
        <Requests />
        {/* A prospect who read a shared case, or a deal that moved: real events show on the first screen too. */}
        <DealMoves moves={deals} pipe={pipe} />
        {me.evbank ? null : <CaseOpens />}
        {/* The trial's end is a limit at the moment it applies: said on the first screen too. */}
        <TrialSummaryCard plan={me.plan} />
        {hp.trialEnded ? <TrialEnded onSeePro={hp.onSeePro} onSeen={hp.onTrialSeen} /> : null}
        {/* RN_LOOK_HOME: Finish set-up alone, with its picture. Every step is under See all steps. */}
        {asks ? <HomeSlot slot={step ? { is: "step", step } : me.names?.ask && !asks.quiet ? { is: "names" } : null} news={null} /> : <JourneyPanel />}
        {asks ? null : <NameAsk at="home" c={c} />}
      </div>
    </PageShell>
  );
}

/** Home from the end of set-up on: the daily loop, and what waits quietly under it. */
function LoopHome() {
  const c = useApp();
  const hp = c.legacy.homeProps;
  const me = c.me;
  const pipe = usePipeline(true).view;
  // What Merlin got the member this year, real events only (lib/results.ts): no line while everything is zero.
  // Only what the stages above don't already say: replies and meetings since moved on. Clients are the Won stage's own count.
  const results = useMemo(() => {
    if (!pipe) return null;
    const got = resultsOf(pipe.entries.map(resultsRec));
    return got.conversations > pipe.counts.replied || got.meetings > pipe.counts.meeting ? resultsLine({ ...got, clients: 0 }) : null;
  }, [pipe]);
  const nfn = me.function && me.function !== "Other" && me.function !== "Executive" ? me.function : null;
  const since = useSinceStrip(hp, nfn, { href: c.hrefOf("notifications"), go: () => c.openPage("notifications") });
  // The roles, Crystal Ball's new companies, alerts and messages are above it or on the menu's own badges.
  const followed = since.filter((x) => x.key === "follows");
  const whole = useDay(false).day;
  // A new lead shows once, on its card (withoutLead): the rest of Home says it again when the card is gone.
  const news = useHomeNews();
  const lead = useLead(news);
  const ev = useEvTop();
  const day = useMemo(() => whole && withoutLead(whole, lead.deal), [whole, lead.deal]);
  // Right after the first target the page is that company and nothing else waiting (HomeLoop.tsx FirstTarget).
  const first = !!day && !day.reply && !!firstTarget(day);
  // Your first reply's last days say the trial's end themselves: its card and its first-day card step back.
  const said = day?.reply?.state === "ending";
  const network = day?.network ?? null;
  const slot = useSlot(news, { plan: !!day?.reply });
  const [mapHead, setMapHead] = useState<string | null>(null);
  // From the end of set-up on, Home is the daily loop (HomeLoop.tsx): one list from the server, drawn as it came. What
  // else Home holds waits under it, quietly: the path until it is walked, plan cards, firsts, the map.
  return (
    <PageShell template="summary">
      <div className="u3-wrap" data-home-loop>
        {/* Who looked at them this week, or how to see it: one small card, never while the page is their first target alone. */}
        {me.look2 && !me.look2.home && !first ? <HomeLook /> : null}
        {/* Someone wants to talk to the member: above everything, on every kind of day. */}
        {lead.lead ? <HomeLead v={lead.lead} onGone={lead.gone} /> : null}
        {me.evbank ? <EvHomeCards lead={!!lead.lead} onTop={ev.onTop} /> : null}
        <HomeLoop since={hp.sinceAt} lead={lead.deal} look={slot ? <HomeSlot slot={slot} news={news} /> : null} />
        <div className="dl-under">
          {/* Fractionals the member invited from a Team up or Refer it sheet who joined: the team-up or referral waiting for them. */}
          <InviteJoins />
          {/* Google is connected: may the emails name people they know? Asked once (NameAsk.tsx). RN_LOOK_HOME: in Home's one place for a card. */}
          {me.asks ? null : <NameAsk at="home" c={c} />}
          {/* The trial's end is a limit at the moment it applies: said from its last days on (SUMMARY_DAYS), never as it starts. */}
          {hp.trialEnded ? <TrialEnded onSeePro={hp.onSeePro} onSeen={hp.onTrialSeen} /> : null}
          {/* Every other card waits as one quiet row and opens in place (Fold.tsx, owner Dec 22, 2026): the loop has the page. */}
          {first || said ? null : (
          <Fold name="trial" title={me.plan ? endLine(me.plan) : ""}>
            <TrialSummaryCard plan={me.plan} />
          </Fold>
          )}
          {/* The activation journey (CLAUDE.md): the actions that make Merlin part of the member's week, until each is done.
              The trial ended into Free: the card for the member's lane takes its place (AfterTrial.tsx). */}
          {me.plan?.afterTrial ? (
            // One row for both: the trial ended, and what is open on Free now.
            <Fold name="free" title="You're on Free now that your trial ended." act={{ label: "See Pro", go: () => openPlans("trial") }}>
              <AfterTrialCard after={me.plan.afterTrial} step={slot?.is === "step" ? slot.step.key : null} />
              <FreeToday me={me} />
            </Fold>
          ) : day?.reply ? null : (
            // Your first reply is the guide while it is on the page: one at a time.
            <PathRow carded={slot?.is === "step"} />
          )}
          {me.gdrive && !me.asks && !first && !day?.reply ? <HomeDrive on /> : null}
          {/* Day 3: the fractionals who joined from the member's invites, Build your pod (Day1.tsx PodCard). */}
          {/* The pod Home suggests above (Your Fractional Network) takes its place: one pod card at a time. */}
          <Fold name="pod" title="Your first pod" act={{ label: "Build your pod", go: () => c.openPage("pods") }}>
            <PodCard unless={!!network?.pod} />
          </Fold>
          {/* A first: the member's first note sent, first reply or first win, marked once (lib/milestones.ts). */}
          {/* Your first reply says these itself while it is on the page. */}
          {day?.reply ? null : <Firsts me={me} pipe={pipe} wait={ev.wait || firstWaits(news, lead.deal, me.milestone, pipe?.entries)} />}
          {/* Free: facts fellow fractionals added on companies the member knows, Yes or No (ConfirmQueue.tsx). Hidden when there is nothing. */}
          <Fold name="confirm" title="Confirm facts for credits">
            <ConfirmQueueCard />
          </Fold>
          {/* Your map (lib/grow.ts growTile): the fractionals the member knows, with Build your network, See your map and Find more. */}
          {/* With no one in Your Fractional Network above, this row is where the member invites their first fractional. */}
          <Fold name="map" title={mapHead ?? "Your map"} act={day && !day.network ? { label: "Invite a fractional", go: () => c.start.runJourney("invite") } : { label: "See your map", go: () => openWarmMap(c) }}>
            <GrowTile onHead={setMapHead} onlyNew={!day || !!day.network} />
          </Fold>
          {hp.proWelcome && me.plan ? (
            <Fold name="pro" title="Welcome to Pro">
              <ProWelcome plan={me.plan} onSeen={hp.onProSeen} />
            </Fold>
          ) : null}
          {/* Free: what is open to them today from their own numbers, and what the trial or Pro opens (HomeMoves.tsx FreeToday). */}
          {me.plan?.afterTrial ? null : (
            <Fold name="free" title="You're on Free" act={{ label: "See Pro", go: () => openPlans("locked") }}>
              <FreeToday me={me} />
            </Fold>
          )}
          {/* Since your last visit: real counts only, each opening its place; hidden when all are zero, and while the page opens with
              "While you were away" (HomeLoop.tsx), which says it once. */}
          {followed.length && !awayWords(day?.away ?? null) ? (
            <nav className="h-since" aria-label="Since your last visit">
              <span className="m-eyebrow">{hp.sinceAt ? sinceWords(hp.sinceAt) : "Since your last visit"}</span>
              <ul>
                {followed.map((x) => (
                  <li key={x.key}>
                    <a className="m-btn m-btn-ghost m-btn-sm" href={x.href} onClick={(e) => ownClick(e) && (e.preventDefault(), x.go())} aria-label={`${fullCount(x.n)} ${x.text}`}>
                      <Num n={x.n} className="m-num" /> {x.text}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
          {/* What Merlin got the member this year (lib/results.ts): replies detected, calendar meetings on deals, wins through Merlin. */}
          {results && (
            <p className="h-results" data-results>
              {results}
            </p>
          )}
        </div>
      </div>
    </PageShell>
  );
}

/**
 * Home's "Since your last visit" strip: only real counts since the member was last here (TodayData.since, worked out
 * on the server from the previous visit), unread alerts that arrived since then (the bell's inbox, lib/inbox.ts), and
 * unread conversations. Each opens its place. Nothing on a first visit, and nothing at all when every count is zero.
 */
function useSinceStrip(hp: ReturnType<typeof useApp>["legacy"]["homeProps"], fn: string | null, alertsGo: { href: string; go: () => void }) {
  const at = hp.sinceAt;
  const s = hp.data?.since ?? null;
  const [alerts, setAlerts] = useState(0);
  useEffect(() => {
    if (!at) return;
    let gone = false;
    void fetch("/api/table?inbox=1", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { items?: { at?: string; read?: boolean }[] } | null) => {
        if (gone || !j?.items) return;
        setAlerts(j.items.filter((x) => !x.read && (x.at ?? "") > at).length);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [at]);
  if (!at) return [];
  const rows = [
    { key: "roles", n: s?.roles ?? 0, text: `new ${fn ?? "open"} ${(s?.roles ?? 0) === 1 ? "role" : "roles"}`, href: hp.roles.href, go: hp.roles.go },
    { key: "alerts", n: alerts, text: alerts === 1 ? "alert" : "alerts", href: alertsGo.href, go: alertsGo.go },
    { key: "follows", n: s?.follows ?? 0, text: `${(s?.follows ?? 0) === 1 ? "company" : "companies"} you follow changed`, href: hp.follows.href, go: hp.follows.go },
    { key: "radar", n: s?.radar ?? 0, text: `new in ${FEATURE_NAME}`, href: hp.radar.href, go: hp.radar.go },
    { key: "unread", n: hp.unread, text: hp.unread === 1 ? "unread conversation" : "unread conversations", href: hp.messages.href, go: hp.messages.go },
  ];
  return rows.filter((x) => x.n > 0);
}
