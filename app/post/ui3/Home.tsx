"use client";

import { post } from "../../ui/shared";
import { PageShell } from "./frames";

/**
 * Home in the new design (find-design/v5 flagship, Home): the greeting and the day's line, Crystal
 * Ball's newest companies with their fit, your next move (the warmest path Merlin found), what
 * needs you today (Today's moves and the pipeline's follow-ups due), and your practice at a glance
 * (the pipeline by stage, people you know, companies to talk to, warm ways in). Every number is a
 * count of real things. The one-time trial and Pro cards and Getting started stay, as on Home today.
 */
import { greetingAt, localHour } from "@/lib/localDay";
import { lateDeals, memberToday } from "../pipeline/model";
import { useEffect, useMemo, useRef, useState } from "react";
import { hiringLine, hiringOf, hiringScoped } from "@/lib/countRules";
import { MORE_MOVES_LINE, buildMove, type MovesWire } from "@/lib/moves";
import { oppRank } from "@/lib/opportunity";
import { OppStrip, SkipCard } from "./Opp";
import { oppOfMove } from "./oppView";
import { setCompanyIntent } from "./companyIntent";
import { DealMoves, FirstMove, Firsts, FreeToday, LateMoves, leadMove, useDealMoves, useOncePerSession } from "./HomeMoves";
import { lockedMoveLine, warmPathsAt } from "./homeMovesModel";
import { UnlockCoButton } from "./UnlockCoButton";
import { openPlans } from "../Billing";
import { FEATURE_NAME, heldWords } from "@/lib/radar/types";
import { planKind } from "../display";
import type { RadarRow } from "@/lib/radar/types";
import { useApp } from "../shell/pages";
import { usePipeline } from "../pipelineStore";
import { STAGE_WORDS } from "@/lib/pipeline";
import { resultsLine, resultsOf, resultsRec } from "@/lib/results";
import { useKnown } from "../network/usePaths";
import { TrialStarted } from "../Home";
import { TrialEnded } from "../Today";
import { ProWelcome, TrialSummaryCard, endLine } from "../Billing";
import { kindLabel } from "../crystal/crystalModel";
import { useCrystalClick } from "../CrystalOpen";
import { useUi3Head } from "./head";
import { setDealFocus } from "./dealFocus";
import { askOf, goTargets, knownCount, useCoActs, useTargets, useWarmShared, setWarmFocus, warmList, warmTotal } from "./data";
import { Art } from "./illustrations";
import { Ic } from "./icons";
import { JourneyPanel } from "./Journey";
import { Day1Warm, PodCard } from "./Day1";
import { AfterTrialCard } from "./AfterTrial";
import { ConfirmQueueCard } from "./ConfirmQueue";
import { Chip, CoLogo, FitRing, SummaryBand, ownClick } from "./parts";
import { coFacts, coTitle, fit7, numWord, plural, predicted, readyPath } from "./model";
import { crystalButton, crystalFresh, sinceWords } from "../todayModel";
import { Picks, type HomePick } from "./Picks";
import { MarketCard } from "./Market";
import { homePlan } from "./homePlan";
import { stepOf } from "../journey";
import { marketFunnel } from "./marketData";
import { networkPayoff } from "@/lib/marketFunnel";
import type { CoInfo } from "../model";
import { InviteJoins } from "../HomePeers";
import { GrowTile } from "./GrowTile";
import { Num } from "../../ui/Num";
import { fullCount } from "@/lib/compactCount";
import { CoLink } from "../CoLink";
import { readHomeLine, readOf } from "@/lib/read/theRead";
import { gapWords, leaderOfRec, type LeaderStatus } from "@/lib/read/leaderStatus";
import type { MemberProof } from "@/lib/outreachStory";
import { CaseOpens } from "./work/evidence/share/CaseOpens";

const firstName = (n: string) => n.trim().split(/\s+/)[0] || "there";

/** An open Crystal Ball row's line: the read's Situation (lib/read/theRead.ts), the same words as the company page's card. */
function readLineOf(i: CoInfo, row: RadarRow, fn: string | null, proof: MemberProof | null | undefined): string | null {
  const r = readOf({ c: i.c, name: i.c.name, fn, me: { proof: proof ?? null }, row, now: Date.now() });
  // Nothing checked and nothing open says less than Crystal Ball's own title: that stays.
  return r && !(r.leader.state === "unchecked" && r.hiring === "none") ? readHomeLine(r) : null;
}

/** A Crystal Ball row's headline: the kind of opening its strongest signal points at, never a claim beyond it. */
export function oppTitle(row: Pick<RadarRow, "kinds">, fn: string | null, lead?: LeaderStatus | null): string {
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
      return "A new owner just bought in";
    case "investor-add-on":
      return "Two companies coming together";
    case "sales-build":
    case "team-build":
      return "Building the team";
    default:
      return emerging;
  }
}

/** Home's pipeline at a glance: the board's stages, each with its own colour. */
export const HOME_STAGES = [
  { s: "reach", col: "var(--m-cobalt)" },
  { s: "sent", col: "var(--m-forest-3)" },
  { s: "replied", col: "var(--m-forest-2)" },
  { s: "meeting", col: "var(--m-forest)" },
  { s: "proposal", col: "var(--m-gold)" },
  { s: "won", col: "var(--m-amethyst)" },
] as const;

export function Ui3Home() {
  const c = useApp();
  const hp = c.legacy.homeProps;
  const me = c.me;
  useUi3Head([], "Home");
  const data = hp.data;
  const pipe = usePipeline(true).view;
  // What Merlin got the member this year, real events only (lib/results.ts): no line while everything is zero.
  const results = useMemo(() => (pipe ? resultsLine(resultsOf(pipe.entries.map(resultsRec))) : null), [pipe]);
  const known = useKnown().known;
  const { opps } = useTargets();
  const warm = useWarmShared().data;
  const fn = me.function ?? null;
  // Crystal Ball's own open: free on Trial and Pro, today's first move on Free, else the record with its price.
  const crystalClick = useCrystalClick();

  const hello = useMemo(() => greetingAt(localHour()), []);
  const today = useMemo(() => new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }), []);

  /* Crystal Ball's newest three, with their fit: predicted demand only (a posted role is Hiring now, in gold, never here) */
  const ball = useMemo(() => predicted(data?.rows ?? []).map((row) => ({ row, i: c.byId.get(row.id) })).filter((x): x is { row: RadarRow; i: CoInfo } => !!x.i).slice(0, 3), [data, c.byId]);
  // Free: a click on today's first move opens it free, so that row says so (todayModel.ts crystalHere).
  const freeOpenAt = (id: string) => crystalButton(me, undefined, id);
  // One number with the nav's badge: Crystal Ball's companies new this week (TodayData.fresh, TradingPost radarN), and what
  // it holds from before when none is new (crystalFresh).
  const { fresh: newN, held: heldN } = crystalFresh(data);
  // Home's one count (lib/radar/types.ts homeCounts): the heading and the Crystal Ball card read the same rows, so the
  // heading never says companies may need you while the card says nothing is new. A posted role is Hiring now.
  const earlyN = data?.predicted ?? 0;
  // Fit and hiring in the member's function now, the one count (lib/countRules.ts hiringOf): onboarding, Companies,
  // Hiring now and the connector say the same number in the same words (hiringLine).
  const hiring = useMemo(() => hiringOf(c.infos, me), [c.infos, me]);
  // No function and no ideal client: the count would be every open role on Merlin, so the lede names none (hiringScoped).
  const hiringAny = hiring.companies > 0;
  const hiringN = hiringScoped(me) ? hiring.companies : 0;
  const nfn = fn && fn !== "Other" && fn !== "Executive" ? fn : null;
  const hiringWords = (n: number) => hiringLine({ ...hiring, companies: n }, numWord);
  const since = useSinceStrip(hp, nfn, { href: c.hrefOf("notifications"), go: () => c.openPage("notifications") });

  /* your next move: the warm path to a company that needs the member most (data.ts warmList: the nav's and Warm Paths' one list) */
  const wl = useMemo(() => warmList(warm), [warm]);
  const next = wl[0] ?? null;
  // Open and locked together: the count Warm Paths and the import show (model.ts warmTotal).
  const warmN = warmTotal(warm);
  const nextAsk = next ? askOf(next, next.person?.name.split(" ")[0] ?? null) : null;
  // "Is ready" only for the path Warm Paths shows in words the moment it opens (model.ts readyPath: the same row).
  const ready = readyPath(warm);

  /* Today's moves as the server picked them, then as it answered a note sent from Home (the first move's). */
  const [after, setAfter] = useState<MovesWire | null>(null);
  const wire = after ?? data?.moves ?? null;
  const built = useMemo(
    () =>
      (wire?.list ?? []).flatMap((w) => {
        const i = c.byId.get(w.id);
        return i ? [{ w, i, m: buildMove(i.c, w.row, w.know, me) }] : [];
      }),
    [wire, c.byId, me],
  );
  /* Each move's evidence (lib/opportunity.ts): the five parts, and whether Merlin says skip. A company with a filled seat
     never leads and is never listed as a move; the rest go best first (Strong parts, then Timing, then Way in). */
  // The day's own Crystal Ball row where Home has it (its signals carry their days), so Home and the company page agree.
  const scored = useMemo(() => built.map((x) => ({ ...x, opp: oppOfMove(x.i, (data?.rows ?? []).find((r) => r.id === x.w.id) ?? x.w.row, x.m, me) })), [built, me, data]);
  const open = useMemo(() => oppRank(scored.filter((x) => !x.opp.skip), (x) => x.opp), [scored]);
  const skipped = useMemo(() => scored.find((x) => !!x.opp.skip && !x.i.c.engagements.some((e) => e.yours)) ?? null, [scored]);
  const coActs = useCoActs();
  const seeEvidence = (id: string) => (setCompanyIntent(id, "evidence"), c.openCompany(id));
  /* Home leads with one move: the best company for this member with its note drafted (HomeMoves.tsx FirstMove). */
  // Free: Home shows one move, today's first, the one that opens free (MovesWire.free); Trial and Pro, the best of the three.
  const freePlan = me.crystal === "one" || me.crystal === "used";
  const lead = useMemo(() => (freePlan ? scored.find((x) => x.w.id === wire?.free) : null) ?? leadMove(open, me), [freePlan, scored, open, me, wire]);
  const pipeFirst = !!pipe && !pipe.entries.length && !(wire?.month ?? 0);
  // Today's moves failed to load (Today's data, or the whole table after its retries): Home says so with Try again, never
  // "No company fits" (audit b5). Try again loads the table again, else the page.
  const movesFailed = (!data && hp.failed) || (!!c.fullFailed && !built.length);
  const leadLoading = !movesFailed && ((!data && !hp.failed) || (!!wire?.list.length && !built.length && c.waiting));
  /* the next moves on open deals, from the member's proposal and contract events (lib/dealMoves.ts) */
  const dealsAll = useDealMoves(pipe);

  /* what needs you today: the rest of today's moves, then the follow-ups due */
  const moves = useMemo(() => {
    // `find`: the move is "Find who runs Marketing", so its button is the search that finds them (lib/moves.ts findBuyer).
    const out: { id: string; i: CoInfo; title: string; line: string; find?: string | null; unlock?: boolean; opp: (typeof open)[number]["opp"] }[] = [];
    // Free gets one move (owner, Dec 16, 2026): the lead, open in full, and no previews of the others.
    if (freePlan) return out;
    for (const { w, i, m, opp } of open) {
      if (lead && w.id === lead.w.id) continue;
      // A locked move is described by its free facts, never named, with its own unlock (Free's moves 2 and 3).
      if (m.hidden) {
        // "Open the company: a SaaS company" lower-cases the description; a name shown on the trial keeps its own capital.
        const t = coTitle(i);
        out.push({ id: w.id, i, title: `${m.title}: ${i.c.shownName ? t : t.replace(/^./, (x) => x.toLowerCase())}`, line: lockedMoveLine(m, warmPathsAt(warm, w.id)), unlock: true, opp });
        continue;
      }
      out.push({ id: w.id, i, title: m.name ? `${m.title} at ${m.name}`.replace(/ at (.+) at \1$/, " at $1") : m.title, line: m.line, opp, ...(m.do === "find" && m.find ? { find: m.find.linkedin } : {}) });
    }
    // Today's 3 moves, the lead among them, plus Pro's new moves as signals arrive during the day (MovesWire.live).
    return out.slice(0, Math.max(0, 2 + (wire?.live ?? 0)));
  }, [open, lead, warm, wire, freePlan]);
  // Free, with more moves today than its one: "Pro opens all 3 moves every morning", at most once a session (HomeMoves.tsx useOncePerSession).
  const moreMoves = useOncePerSession("moves", freePlan && (wire?.more ?? 0) > 0);
  // Due on the member's own calendar day (pipeline/model.ts memberToday), the day the Pipeline page's cards read too.
  const localToday = memberToday();
  // Every late move on an open deal leads the page (audit d1, QA retest Dec 17, 2026): the most days late first, then the
  // biggest deal. One test for late (pipeline/model.ts lateDeals), so the count here is Pipeline's late count. Hidden rows
  // (Hide this, Clear all) stay off both until their next move changes.
  const late = pipe ? lateDeals(pipe.entries, localToday) : [];
  const lateIds = new Set(late.map((r) => r.id));
  // A late deal is on the Late card, never also on Next moves on your deals.
  const deals = dealsAll.filter((d) => !lateIds.has(d.id));
  const dealCos = new Set(deals.map((d) => d.company));
  const dueAll = (pipe?.due ?? []).filter((d) => !dealCos.has(d.company) && !lateIds.has(d.id) && (!d.due || d.due <= localToday));
  const due = dueAll.slice(0, Math.max(0, 4 - moves.length));
  const todoN = moves.length + dueAll.length + late.length;

  /* the practice at a glance */
  // The board's own stage names (lib/pipeline STAGE_WORDS), in its order: never a bucket the board doesn't have.
  const stages = pipe ? HOME_STAGES.map((x) => ({ k: STAGE_WORDS[x.s], n: pipe.counts[x.s], col: x.col })) : [];
  const pipeN = stages.reduce((a, s) => a + s.n, 0);
  const knownN = knownCount(known);

  /* Home's first screens (owner, Dec 21, 2026, homePlan.ts): the picks and the path first while the path's next step comes
     before the pipeline step, the four numbers from that step on, one lime and one network ask at every step. */
  const jNext = c.start.journey.next?.key ?? null;
  // Merlin's first three as lib/firstThree.ts ranked them for Today's moves (the wire's order), the ones Merlin would not
  // skip; Free: its one. Never padded.
  const picks: HomePick[] = useMemo(() => {
    const keep = scored.filter((x) => !x.opp.skip && (!freePlan || x.w.id === wire?.free)).slice(0, freePlan ? 1 : 3);
    return keep.map(({ w, i, m }) => {
      const row = (data?.rows ?? []).find((r) => r.id === w.id) ?? w.row;
      const shownName = i.c.hidden ? (m.name ?? null) : i.c.name;
      const subject = shownName ?? "This company";
      const title = oppTitle(row, fn, leaderOfRec(i.c, fn));
      const read = shownName && !i.c.hidden ? readLineOf(i, row, fn, me.proof) : null;
      const why = (m.why.split(/(?<=\.)\s/)[0] ?? "").trim();
      return {
        id: w.id,
        i,
        tab: kindLabel(row.kinds[0], fn, leaderOfRec(i.c, fn)),
        name: shownName ?? coTitle(i),
        meta: m.facts || coFacts(i),
        head: read ?? `${subject}: ${title.replace(/^./, (x) => x.toLowerCase())}`,
        line: why,
        shown: shownName,
      };
    });
  }, [scored, freePlan, wire, data, fn, me.proof]);
  const plan = homePlan({ next: jNext, picks: picks.length, afterTrial: !!me.plan?.afterTrial });
  const savedIds = useMemo(() => new Set((pipe?.entries ?? []).map((e) => e.company)), [pipe]);
  // The four numbers (lib/marketFunnel.ts), from one set: the page's companies. A move today is a signal by definition.
  const funnel = useMemo(() => {
    const moveIds = (wire?.list ?? []).map((w) => w.id);
    const sig = new Set([...(data?.rows ?? []).map((r) => r.id), ...moveIds]);
    return marketFunnel(c.infos, me, sig, moveIds);
  }, [c.infos, me, data, wire]);
  const pathWhy = { network: networkPayoff(funnel.target.length) };

  const lede = [
    earlyN > 0
      ? `${numWord(earlyN)} ${earlyN === 1 ? "company" : "companies"} may need you soon`
      : hiringN > 0
        ? hiringWords(hiringN)
        : newN === 0 && heldN > 0
          ? `Your ${FEATURE_NAME} holds ${heldWords(heldN)}`
          : null,
    ready ? `a warm path to ${ready.name} is ready` : null,
  ].filter(Boolean);
  // From the pipeline step on, the four numbers hold Home's counts: the lede says only what is ready today.
  const ledeText = plan.funnel
    ? ready
      ? `A warm path to ${ready.name} is ready.`
      : todoN
        ? `${numWord(todoN)} ${todoN === 1 ? "move" : "moves"} for today.`.replace(/^./, (x) => x.toUpperCase())
        : "Your market and your moves are below."
    : lede.length ? `${lede.join(", and ")}.`.replace(/^./, (x) => x.toUpperCase()) : todoN ? `${numWord(todoN)} ${todoN === 1 ? "move" : "moves"} for today.` : "Your lists and your Crystal Ball are below.";

  const firstMoveProps = { lead, loading: leadLoading, failed: movesFailed ? (c.fullFailed ?? (() => window.location.reload())) : null, first: pipeFirst, done: !lead && (wire?.month ?? 0) > 0 && newN > 0, wire, onWire: setAfter, onClaude: hp.onClaude, talkN: opps.length, opp: lead?.opp ?? null, onEvidence: seeEvidence };
  /** The journey's next step is Pick your first target: Home's first move goes inside it, and today's other moves wait. */
  // Only a company to start with (or one on its way): with none, the step keeps its own button and the card stays apart.
  const firstInStep = !me.plan?.afterTrial && c.start.journey.next?.key === "pipeline" && (!!lead || leadLoading);
  /**
   * The first steps of the path (owner 2026-12-19: connect your network, then invite fractionals from it) lead Home above the
   * best move, so a new member starts at step 1. Pick your first target comes next, with the first move inside it.
   */
  const journeyFirst = !me.plan?.afterTrial && !firstInStep && ["network", "invite", "explore"].includes(c.start.journey.next?.key ?? "");
  // Day 1's step 3 (lib/day1.ts): the warm ways in lead Home, in place of the list of steps.
  const day1Warm = journeyFirst && c.start.journey.next?.key === "explore";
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

  /** A best move to show (or one on its way) leads the page; an empty one waits under the journey. */
  const bestTop = !!lead || leadLoading;
  const journeyEl = me.plan?.afterTrial ? <AfterTrialCard after={me.plan.afterTrial} /> : <JourneyPanel first={firstInStep ? <FirstMove {...firstMoveProps} /> : null} why={pathWhy} />;
  /** Drawn once: above the best move while journeyFirst, else where it always was. */
  const journey = journeyFirst ? null : journeyEl;

  const goRadar = () => c.openPage("radar");
  const radarHref = c.hrefOf("radar");

  if (plan.early)
    return (
      <PageShell template="summary">
        <div className="u3-wrap" data-home-early={jNext ?? ""}>
          <SummaryBand art="titleHome" eyebrow={planKind(me) === "free" ? `${today} · Free plan` : today} ec="muted" title={`${hello}, ${firstName(me.name)}.`} lede={picks.length && plan.picksOn ? (picks.length === 1 ? "Your top company today is below." : `Your ${numWord(picks.length).toLowerCase()} best companies today are below.`) : "Your path to your next client is below."} terrace={{ lit: false, arches: 3 }} />
          <LateMoves late={late} today={localToday} pipe={pipe} />
          <InviteJoins />
          {/* A prospect who read a shared case, or a deal that moved: real events show on the first screen too. */}
          <DealMoves moves={deals} pipe={pipe} />
          <CaseOpens />
          {/* The trial's end is a limit at the moment it applies: said on the first screen too. */}
          <TrialSummaryCard plan={me.plan} />
          {hp.trialEnded ? <TrialEnded onSeePro={hp.onSeePro} onSeen={hp.onTrialSeen} /> : null}
          {plan.picksOn ? <Picks picks={picks} saved={savedIds} netAsk={plan.netOnPick} free={freePlan} /> : null}
          <JourneyPanel why={pathWhy} mode={plan.pathMode} />
          {/* Your map opens once the network step is done (it was on the list below until then). */}
          {plan.mapOn ? <GrowTile /> : null}
          {plan.shut.length ? (
          <section className="fp-shut" aria-labelledby="fp-shut-h" data-home-shut>
            <h3 id="fp-shut-h">More of Home opens as you go</h3>
            <ul>
              {plan.shut.map((x) => (
                <li key={x.what}>
                  <Ic n="lock" />
                  {x.what}
                  <span>{stepOf(c.start.journey, x.after) ? `After step ${stepOf(c.start.journey, x.after)!.n}` : "Soon"}</span>
                </li>
              ))}
            </ul>
          </section>
          ) : null}
        </div>
      </PageShell>
    );

  return (
    <PageShell template="summary">
      <div className="u3-wrap">
        {/* The terrace band: a door lit while Crystal Ball shows companies below. */}
        <SummaryBand art="titleHome" eyebrow={planKind(me) === "free" ? `${today} · Free plan` : today} ec="muted" title={`${hello}, ${firstName(me.name)}.`} lede={ledeText} terrace={{ lit: ball.length > 0, arches: 3 }} />
        {/* Late next moves on deals come first (QA retest Dec 17, 2026): every one, most days late first, the count Pipeline shows. */}
        <LateMoves late={late} today={localToday} pipe={pipe} />
        {/* Fractionals the member invited from a Team up or Refer it sheet who joined: the team-up or referral waiting for them. */}
        <InviteJoins />
        {/* The next moves on open deals: a proposal opened, signed, or stalled (lib/dealMoves.ts). */}
        <DealMoves moves={deals} pipe={pipe} />
        {/* A prospect read a case study the member shared (lib/caseShare): Follow up now. */}
        <CaseOpens />

        {/* Home leads with the single best company for this member, its note drafted, one clear next tap (owner audit
            2026-12-11: the best move at the top, its button the page's one lime). While Pick your first target is next, the journey holds it. */}
        {/* The path's first steps lead Home, the best move right under them (journeyFirst). */}
        {journeyFirst ? (day1Warm ? <Day1Warm /> : journeyEl) : null}
        {/* Day 3: the fractionals who joined from the member's invites, Build your pod (Day1.tsx PodCard). */}
        <PodCard />
        {firstInStep ? journey : bestTop ? <FirstMove {...firstMoveProps} /> : null}
        {/* A company from today's list that is not open after all (a full-time leader, a seat still held): one line why, and Watch instead. */}
        {!freePlan && skipped?.opp.skip ? <SkipCard skip={skipped.opp.skip} watching={!!skipped.i.c.following} busy={coActs.busy === skipped.i.c.id} onWatch={() => void coActs.follow(skipped.i.c.id, true)} onOpen={() => seeEvidence(skipped.i.c.id)} /> : null}

        {/* Your map (lib/grow.ts growTile): the fractionals the member knows, the strongest as faces with Build your network, See your map, and Find more. */}
        <GrowTile />

        {/* Since your last visit: real counts only (new roles in their function, alerts, follows with news, Crystal Ball, conversations), each opening its place; hidden when all are zero. */}
        {since.length ? (
          <nav className="h-since" aria-label="Since your last visit">
            <span className="m-eyebrow">{hp.sinceAt ? sinceWords(hp.sinceAt) : "Since your last visit"}</span>
            <ul>
              {since.map((x) => (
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

        {/* The activation journey (CLAUDE.md): the actions that make Merlin part of the member's week, until each is done. */}
        {/* The trial ended into Free: the card for the member's lane takes the journey's place (AfterTrial.tsx, lib/afterTrial.ts). */}
        {/* While the next step is Pick your first target, the first move is that step's one action, drawn inside it: one clear
            next step on the first visit (fresh-eyes new-cmo-warm-intro-9). */}
        {firstInStep ? null : journey}

        {/* Your market (Market.tsx, mockup B1): the four numbers, from the pipeline step on. Its button is the page's lime
            only once the path has no next step. */}
        {plan.funnel ? <MarketCard f={funnel} lime={false} more={{ known: knownN, talk: opps.length, warm: warm ? warmN : null }} onMoves={() => document.getElementById("h-today")?.scrollIntoView({ behavior: "smooth", block: "start" })} /> : null}

        {/* No company to lead with today: that card says so under the journey, which leads instead. */}
        {firstInStep || bestTop ? null : <FirstMove {...firstMoveProps} />}

        {/* Free: facts fellow fractionals added on companies the member knows, Yes or No (ConfirmQueue.tsx). Hidden when there is nothing. */}
        <ConfirmQueueCard />

        {/* A first: the member's first note sent, first reply or first win, marked once (lib/milestones.ts). */}
        <Firsts me={me} pipe={pipe} />

        <TrialSummaryCard plan={me.plan} />
        {hp.trialStarted && me.plan?.name === "trial" ? <TrialStarted m founding={!!me.plan.founding} days={me.plan.trialDaysLeft} ends={endLine(me.plan)} opens={me.proOpens} crystal={newN} held={heldN} radar={hp.radar} onSeen={hp.onTrialStartSeen} /> : null}
        {hp.trialEnded ? <TrialEnded onSeePro={hp.onSeePro} onSeen={hp.onTrialSeen} /> : null}
        {hp.proWelcome && me.plan ? <ProWelcome plan={me.plan} onSeen={hp.onProSeen} /> : null}


        {/* Free: what is open to them today from their own numbers, and what the trial or Pro opens (HomeMoves.tsx FreeToday). */}
        <FreeToday me={me} />


        {/* The panels: two rows of two up to a laptop, one row on a wide screen (pages.css, wide screens). */}
        <div className="h-cols">
          <div className="h-grid">
            <section className="m-panel m-tabbed cbprev" aria-labelledby="h-cb">
              <div className="m-panel-h">
                <div>
                  <p className="m-eyebrow tab">
                    <Ic n="sparkle" />
                    Crystal Ball
                  </p>
                  <h2 className="m-h2" id="h-cb" style={{ marginTop: 8 }}>
                    Companies that
                    <br />
                    may need you soon.
                  </h2>
                </div>
                <a className="m-btn m-btn-secondary m-btn-sm ph-hide" href={radarHref} onClick={(e) => ownClick(e) && (e.preventDefault(), goRadar())}>
                  Open Crystal Ball
                  <Ic n="arrow" />
                </a>
              </div>
              {ball.length ? (
                <ul className="cbp-rows">
                  {ball.map(({ row, i }) => {
                    const fit = fit7(i, me);
                    const lead = leaderOfRec(i.c, fn);
                    return (
                      <li key={row.id}>
                        <button type="button" className="cbp-row" onClick={() => void crystalClick(row.id, !!i.c.hidden, () => c.openCompany(row.id))}>
                          <CoLogo i={i} s={44} />
                          <span className="cbp-t">
                            <b>{row.name ?? coTitle(i)}</b>
                            <span>{i.c.hidden && !row.name ? [coFacts(i), oppTitle(row, fn, lead)].filter(Boolean).join(" · ") : (!i.c.hidden && readLineOf(i, row, fn, me.proof)) || oppTitle(row, fn, lead)}</span>
                            <Chip kind="am" sm dot>
                              {kindLabel(row.kinds[0], fn, lead)}
                            </Chip>
                            {i.c.hidden && !row.name && me.crystal === "one" && freeOpenAt(row.id)?.kind === "crystal" && (
                              <small className="m-small" style={{ marginLeft: 10 }}>
                                {freeOpenAt(row.id)?.label}
                              </small>
                            )}
                          </span>
                          <FitRing fit={fit} inside />
                          <span className="m-row-go">
                            <Ic n="right" />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="m-panel-b">
                  <p className="m-sub">
                    {(!data && !hp.failed) || (earlyN > 0 && !ball.length)
                      ? "Reading your Crystal Ball."
                      : hiringAny
                        ? `No early signals this week.`
                        : newN === 0 && heldN > 0
                          ? `Nothing new this week. ${heldWords(heldN).replace(/^./, (x) => x.toUpperCase())}.`
                          : "Nothing new this week."}
                  </p>
                  {hiringAny && !ball.length ? (
                    <button type="button" className="m-btn m-btn-secondary m-btn-sm" style={{ marginTop: 10 }} onClick={() => hp.roles.go()}>
                      See Hiring now
                      <Ic n="arrow" />
                    </button>
                  ) : null}
                </div>
              )}
              <div className="m-panel-b ph-only">
                <a className="m-btn m-btn-secondary" style={{ width: "100%" }} href={radarHref} onClick={(e) => ownClick(e) && (e.preventDefault(), goRadar())}>
                  Open Crystal Ball
                  <Ic n="arrow" />
                </a>
              </div>
            </section>

            <section className="m-panel m-tabbed nextmove" aria-labelledby="h-nm">
              <p className="m-eyebrow tab forest">Warm Paths</p>
              <div className="nm-art">
                <Art name="signpost" />
              </div>
              <div className="nm-b">
                {next ? (
                  <>
                    <h2 className="m-h2" id="h-nm">
                      {next.direct ? `Who decides at ${next.name} is in your network.` : `A warm path to ${next.name}.`}
                    </h2>
                    <p className="m-sub">
                      {next.via}.{next.hiringNow ? " They're hiring for your expertise." : ""}
                    </p>
                    <div className="nm-acts">
                      <button type="button" className="m-btn m-btn-primary" onClick={() => (setWarmFocus(next.id, true), c.openPage("warm"))}>
                        <Ic n={nextAsk?.k === "discuss" || nextAsk?.k === "reconnect" ? "cal" : "send"} />
                        {nextAsk?.k === "intro" ? "Request an intro" : nextAsk?.l}
                      </button>
                      <button type="button" className="m-btn m-btn-ghost" onClick={() => (setWarmFocus(next.id), c.openPage("warm"))}>
                        See the path
                        <Ic n="arrow" />
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h2 className="m-h2" id="h-nm">
                      Turn your network into opportunity.
                    </h2>
                    <p className="m-sub">Find the right mutual connections and get introduced.</p>
                    <div className="nm-acts">
                      <button type="button" className="m-btn m-btn-primary" onClick={() => c.openPage("warm")}>
                        Find your warm intros
                        <Ic n="arrow" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            </section>
          </div>

          <div className="h-grid two">
            <section className="m-panel" aria-labelledby="h-today">
              <div className="m-panel-h">
                <h2 className="m-h3" id="h-today">
                  Needs you today
                </h2>
                <span className="m-small">{todoN && !firstInStep ? plural(todoN, "move") : ""}</span>
              </div>
              {firstInStep && !due.length ? (
                <div className="m-panel-b" data-today-wait>
                  <p className="m-sub">Start with step {c.start.journey.next?.n ?? 1} above.</p>
                </div>
              ) : (firstInStep ? 0 : moves.length) || due.length ? (
                <ul className="moves">
                  {(firstInStep ? [] : moves).map((m) => (
                    <li key={m.id}>
                      {m.unlock ? (
                        // A locked move: its one action is its unlock button, so the logo is no second, small tap target.
                        <span aria-hidden>
                          <CoLogo i={m.i} s={40} />
                        </span>
                      ) : (
                        <CoLink id={m.id} label={m.i.c.hidden ? "Open this company" : `Open ${m.i.c.name}`}>
                          <CoLogo i={m.i} s={40} />
                        </CoLink>
                      )}
                      <div>
                        <b>{m.title}</b>
                        <small>{m.line}</small>
                        <OppStrip opp={m.opp} sm onOpen={() => seeEvidence(m.id)} href={`?c=${encodeURIComponent(m.id)}`} />
                      </div>
                      {m.unlock ? (
                        <UnlockCoButton i={m.i} crystal className="m-btn m-btn-secondary m-btn-sm" />
                      ) : m.find ? (
                        <a className="m-btn m-btn-secondary m-btn-sm" href={m.find} target="_blank" rel="noopener noreferrer" aria-label={`Search LinkedIn for ${m.title.replace(/^Find /, "")}`}>
                          <Ic n="search" />
                          Search LinkedIn
                        </a>
                      ) : (
                        <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => c.openCompany(m.id)}>
                          Open
                        </button>
                      )}
                    </li>
                  ))}
                  {due.map((d) => {
                    const i = c.byId.get(d.company);
                    return (
                      <li key={d.id}>
                        {i ? (
                          <CoLink id={i.c.id} label={i.c.hidden ? "Open this company" : `Open ${i.c.name}`}>
                            <CoLogo i={i} s={40} />
                          </CoLink>
                        ) : (
                          <span />
                        )}
                        <div>
                          <b>{d.title}</b>
                          <small>{d.line}</small>
                        </div>
                        <button type="button" className="m-btn m-btn-secondary m-btn-sm" data-follow-up={d.id} onClick={() => (setDealFocus(d.id), c.openPage("pipeline"))}>
                          Follow up
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="m-panel-b">
                  <p className="m-sub">{!data && !hp.failed ? "Finding your moves for today." : late.length ? "Only your late follow-ups above need you today." : "Nothing is due today."}</p>
                  {data || hp.failed ? (
                    // What Home suggests comes with the button that does it (owner beta feedback).
                    <div className="nm-acts" style={{ marginTop: 10 }}>
                      <a className="m-btn m-btn-secondary m-btn-sm" href={radarHref} onClick={(e) => ownClick(e) && (e.preventDefault(), goRadar())}>
                        Open Crystal Ball
                      </a>
                      <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => goTargets(c)}>
                        Open Companies
                      </button>
                    </div>
                  ) : null}
                </div>
              )}
              {moreMoves && !firstInStep ? (
                <div className="m-panel-b" data-more-moves>
                  <p className="m-sub">{MORE_MOVES_LINE}</p>
                  <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => openPlans("crystal")}>
                    See Pro
                  </button>
                </div>
              ) : null}
            </section>

            <section className="m-panel kpis" aria-labelledby="h-glance">
              <div className="m-panel-h">
                <h2 className="m-h3" id="h-glance">
                  Your practice at a glance
                </h2>
              </div>
              <div className="m-panel-b">
                <div className="pipe">
                  {pipe ? <Num n={pipeN} className="m-bignum" /> : <span className="m-bignum">·</span>}
                  <span className="m-sub">{pipeN === 1 ? "company" : "companies"} in your pipeline</span>
                </div>
                {pipeN > 0 && (
                  <div className="pipe-bar" role="img" aria-label={stages.map((s) => `${s.n} ${s.k}`).join(", ")}>
                    {stages.filter((s) => s.n > 0).map((s) => (
                      <span key={s.k} style={{ flex: s.n, background: s.col }} />
                    ))}
                  </div>
                )}
                <ul className="pipe-leg">
                  {stages.map((s) => (
                    <li key={s.k}>
                      <span>
                        <i style={{ background: s.col }} />
                        {s.k}
                      </span>
                      <b>
                        <Num n={s.n} />
                      </b>
                    </li>
                  ))}
                </ul>
                {/* Three tiles: a big number (1.2K past 999, lib/compactCount.ts) and a short label; the button says the exact count.
                    Once Your market shows, these counts live in its drill-down (Market.tsx), never twice on Home. */}
                {plan.funnel ? null : <div className="findx">
                  <button type="button" onClick={() => c.openPage("warm")} aria-label={knownN == null ? "People you already know" : `${fullCount(knownN)} ${knownN === 1 ? "person you already know" : "people you already know"}`}>
                    {knownN == null ? <span className="m-bignum">·</span> : <Num n={knownN} className="m-bignum" style={{ color: "var(--m-forest-ink)" }} />}
                    <span>{knownN === 1 ? "person you already know" : "people you already know"}</span>
                  </button>
                  <button type="button" onClick={() => goTargets(c)} aria-label={`${fullCount(opps.length)} ${opps.length === 1 ? "company" : "companies"} to talk to`}>
                    <Num n={opps.length} className="m-bignum" style={{ color: "var(--m-co-ink)" }} />
                    <span>{opps.length === 1 ? "company to talk to" : "companies to talk to"}</span>
                  </button>
                  <button type="button" onClick={() => c.openPage("warm")} aria-label={warm ? `${fullCount(warmN)} ${warmN === 1 ? "company with a warm way in" : "companies with a warm way in"}` : "Companies with a warm way in"}>
                    {warm ? <Num n={warmN} className="m-bignum" style={{ color: "var(--m-am-ink)" }} /> : <span className="m-bignum">·</span>}
                    <span>{warmN === 1 ? "warm way in" : "warm ways in"}</span>
                  </button>
                </div>}
              </div>
            </section>
          </div>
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
