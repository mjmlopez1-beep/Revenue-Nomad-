"use client";

/**
 * The new Home (RN_HOME4; the owner's drawing of Dec 30, 2026), one page for every plan:
 *
 *   1. what is ready for the member, large: a real note on paper, an answer, a company (plan.ts leadOf);
 *   2. the day's companies in color, one button each;
 *   3. their steps up the mountain, and once they are done, their pipeline on it;
 *   4. the companies they have a way into.
 *
 * It reads what Home read before it and nothing more. Everything else Home held opens from one of the four: "See 4 more for today",
 * the steps, the fractionals under the map. A part with nothing true to say isn't drawn.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { calmFetch, useToast } from "../../../ui/shared";
import { trySave } from "../../../ui/tryAgain";
import { localDay, memberTimeZone } from "@/lib/localDay";
import { awayWords, inPlay, joinsHead, pipelineHead, podTitle, signalsButton, type DayCo, type DayPick, type DayTarget, type HomeDay } from "@/lib/dayTypes";
import type { Me } from "@/lib/tableTypes";
import type { FirstdayHome, FirstdayLead } from "@/lib/firstdayTypes";
import { waitKey } from "@/lib/home3";
import { firstWaits } from "@/lib/visitors/lead";
import { withoutLead } from "@/lib/firstReply";
import { CAPPED_SHORT, cappedCount } from "@/lib/priceWords";
import { icpIsBlank } from "@/lib/idealClient";
import { STAGE_WORDS, type PipelineView } from "@/lib/pipeline";
import { STOP_GETS } from "@/lib/session";
import { ProWelcome, TrialSummaryCard, openPlans } from "../../Billing";
import { CoLink } from "../../CoLink";
import { HomeDrive } from "../../gdrive/HomeDrive";
import { InviteJoins } from "../../HomePeers";
import { draftOpen } from "../../journey";
import { NameAsk } from "../../network/NameAsk";
import { addTargets, pipelineAct, usePipeline } from "../../pipelineStore";
import { Arrow, Logo, MyFace } from "../../session/art";
import { NextAsk, SiteAsk } from "../../session/SessionHome";
import { openSession, openStop, useSessionView } from "../../session/store";
import { askOf } from "../../stepAsks";
import { sessionHome } from "../../session/when";
import { useApp } from "../../shell/pages";
import { Sheet, useUi } from "../../ui";
import { AfterTrialCard } from "../AfterTrial";
import { CoCard, CoCards, Shut } from "../CoCards";
import { ConfirmQueueCard } from "../ConfirmQueue";
import { setCrystalView } from "../crystalView";
import { openWarmMap, useWarmShared } from "../data";
import { PodCard } from "../Day1";
import { askedOf } from "../dealState";
import { PageShell } from "../frames";
import { loadDay, sawDay, tapDay, useDay } from "../homeDayStore";
import { DAY_FAILED, DayLogo, FollowRow, Network, TargetCard, useFollow, usePick } from "../HomeLoop";
import { Firsts } from "../HomeMoves";
import { Ic } from "../icons";
import { JourneyPanel } from "../Journey";
import { HomeCard, HomeLead } from "../look2/HomeCard";
import { useHomeNews, useLead, type HomeNews } from "../look2/homeNew";
import { useAsks, useNotNow, useSlot } from "../look2/useSlot";
import { openMarket } from "../Market";
import { lockedWarm, warmList, warmTotal } from "../model";
import { NextStepSheet } from "../NextStep";
import { PlanSaid } from "../planSaid";
import { UnlockCoButton } from "../UnlockCoButton";
import { CaseOpens } from "../work/evidence/share/CaseOpens";
import { EvHomeCards, useEvTop } from "../work/evidence/bank2/slot";
import { Mountain, Next, Paper, Poster, Reach, Sky, type Stone } from "./art";
import { cardsHead, dayName, firstOf, followWords, kindOf, leadCo, leadOf, isNow, mapWords, moreToday, networkAway, OWN_DEALS, reasonOf, restOf, sayWay, stepsHead, stepsLeft, stepsLink, whoOf, type Lead, type Sent } from "./plan";
import { Home4Bones } from "./Bones";
import "../homeLoop.css";
import "../../session/session.css";
import "./home4.css";

/** How long the first card waits for who looked at them, once the day is in: then it is chosen without it, and never swapped after. */
const NEWS_WAIT_MS = 900;

export function Home4() {
  const c = useApp();
  const me = c.me;
  const hp = c.legacy.homeProps;
  const pipe = usePipeline(true).view;
  const { day: whole, failed } = useDay(false);
  const news = useHomeNews();
  const lead = useLead(news);
  const ev = useEvTop();
  const day = useMemo(() => whole && withoutLead(whole, lead.deal), [whole, lead.deal]);
  const slot = useSlot(news);
  const asked = sessionHome(me);
  const notNow = useNotNow();
  const toast = useToast();
  const off = useAsks()?.off ?? [];
  const warm = useWarmShared().data;
  // The first day's company stays until they use it or put it away: here, or until tomorrow with Later on the guided session's note.
  const [firstGone, setFirstGone] = useState(false);
  const firstOn = me.firstday === "home" && !firstGone && !me.session?.rest?.includes("note") && (!asked || "site" in asked || asked.ask === "note");
  const { d: first, wait: firstWait, read: readFirst } = useFirst(firstOn);

  const firstAct = (op: "used" | "away" | "back", id?: string) => c.act({ type: "firstday", op, ...(id ? { id } : {}) }, { quiet: true, silentError: true });
  const firstUsed = !!first?.lead?.deal;
  useEffect(() => {
    if (firstUsed) void firstAct("used");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstUsed]);
  // The company goes with its card, from the day in hand too, so it never comes straight back as the next one.
  const firstAway = () => {
    const id = first?.lead?.id;
    if (!id) return;
    setFirstGone(true);
    void tapDay({ t: "notNow", id }, async () => {
      const r = await firstAct("away", id);
      if (r.ok) toast("Removed from Home.", false, { action: { label: "Undo", onClick: () => (setFirstGone(false), void firstAct("back", id).then(() => loadDay())) } });
      else setFirstGone(false);
      return r.ok;
    });
  };

  // A note marked sent in its sheet, or a move on Pipeline: the day follows at once (HomeLoop.tsx does the same).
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

  const [late, setLate] = useState(false);
  const has = !!day;
  useEffect(() => {
    if (!has) return;
    const t = setTimeout(() => setLate(true), NEWS_WAIT_MS);
    return () => clearTimeout(t);
  }, [has]);
  // Chosen once: what looked at them never takes the place of a card that is up.
  const looked = useRef<{ news: HomeNews | null } | null>(null);
  if (day && !looked.current && (news !== undefined || late)) looked.current = { news: news ?? null };

  const mark = useRef<Me["milestone"]>(null);
  mark.current ??= me.milestone ?? null;
  const ms = me.milestone?.kind;
  const says = !!day && !!pipe && !lead.lead && marks(me.milestone, leadOf(day, pipe.entries, (e) => (e.dates.sent ? localDay(Date.parse(e.dates.sent), memberTimeZone()) : null)));
  useEffect(() => {
    if (says && ms) void c.act({ type: "milestoneSeen", kind: ms }, { quiet: true, silentError: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [says, ms]);

  if (!day && failed)
    return (
      <PageShell template="summary">
        <div className="h4" role="alert" data-day-failed>
          <Card kind="failed" h={DAY_FAILED} acts={<Go onClick={() => void loadDay()}>Try again</Go>} art={null} />
        </div>
      </PageShell>
    );
  if (!day || !pipe || !looked.current) return <PageShell template="summary"><Home4Bones /></PageShell>;

  // The website: only while it is still offered (not added, not put away on any card).
  const guided = asked && "site" in asked && looked.current.news?.next.offer?.is !== "site" ? null : asked;
  const zone = memberTimeZone();
  const sentDay = (e: Sent) => (e.dates.sent ? localDay(Date.parse(e.dates.sent), zone) : null);
  const said = leadOf(day, pipe.entries, sentDay);
  // What can't wait leads, whatever is still being read or left to teach.
  const now = isNow(said);
  if (firstWait && !now) return <PageShell template="summary"><Home4Bones /></PageShell>;
  const best = said.k === "best" || said.k === "done" || said.k === "empty" || said.k === "sent" || said.k === "way";
  const fl = first?.lead && !first.lead.deal ? first.lead : null;
  const card = slot?.is === "news" || slot?.is === "offer" ? slot.card : null;
  const showLook = !!looked.current.news && !!card && (card.is === "company" ? said.k !== "follow" && said.k !== "note" : best);
  let hero: ReactNode;
  let kind: string = said.k;
  let over: string | null = null;
  if (lead.lead) (kind = "talk"), (hero = <HomeLead v={lead.lead} onGone={lead.gone} />);
  else if (fl && !now) (kind = "first"), (over = fl.id), (hero = <FirstCard l={fl} d={first!} read={readFirst} guided={!!guided && "ask" in guided} onNotNow={firstAway} />);
  // Their first note is on their pipeline and not out yet: the card with that note asks for it, never two.
  else if (guided && "ask" in guided && !now && !(guided.ask === "note" && said.k === "note")) (kind = "guided"), (hero = <Stop again={guided.again} />);
  else if (guided && "site" in guided && best) (kind = "guided"), (hero = <div className="gsn-home h4-stop"><SiteAsk /></div>);
  else if (showLook) (kind = "looked"), (hero = <div className="h4-look"><LookCard news={looked.current.news!} card={card!} /></div>);
  else (over = leadCo(said)), (hero = <Hero l={said} day={day} pipe={pipe} party={marks(mark.current, said) ? mark.current!.kind : null} />);

  const ps = day.picks.filter((p) => p.co.id !== over);
  const ended = !!me.plan?.afterTrial && !off.includes("trial");
  const plan = ended ? (
    <div className="h4-plan" data-home4-plan="ended"><AfterTrialCard after={me.plan!.afterTrial!} step={mapAsks(me) ? "network" : null} onNotNow={() => notNow("trial")} /></div>
  ) : hp.proWelcome && me.plan ? (
    <ProWelcome plan={me.plan} onSeen={hp.onProSeen} />
  ) : me.plan?.name === "trial" && me.plan.summary && !me.plan.notLooking ? (
    <div className="h4-plan"><TrialSummaryCard plan={me.plan} /></div>
  ) : null;
  // One ask for Pro on the page: the card that says the trial ended has it already.
  const asksPro = ended && ["aha", "halfway"].includes(me.plan!.afterTrial!.lane);
  const away = awayWords(day.away);
  // The first note out and the first reply: the card that says so has the party, and no second line about it.
  const marked = marks(mark.current, said);
  // No example map while the first card asks for their network, or once they put that away.
  const noMap = (kind === "guided" && !!guided && "ask" in guided && guided.ask === "people") || (!!warm && !warmTotal(warm) && networkAway(off, me.session));
  return (
    <PageShell template="summary">
      <div className="h4" data-home4={kind} data-day={day.day}>
        <PlanSaid />
        {away ? <p className="h4-away" data-day-away>{away}</p> : null}
        {/* Someone who asked to talk, and who read a case study, come before the day's companies. */}
        {me.evbank && !lead.lead ? <EvHomeCards lead={false} onTop={ev.onTop} /> : null}
        {hero}
        {me.evbank && lead.lead ? <EvHomeCards lead onTop={ev.onTop} /> : null}
        <Today day={day} pipe={pipe} lead={said} names={!!me.names?.ask} led={kind === said.k} />
        {marked ? null : <Firsts home4 me={me} pipe={pipe} wait={ev.wait || firstWaits(news, lead.deal, me.milestone, pipe.entries)} />}
        <Cards ps={ps} day={day} more={!!over} pro={!asksPro} />
        {plan}
        <div className="h4-two">
          <Trail day={day} net={noMap ? <Net day={day} /> : null} />
          {noMap ? null : <Map day={day} />}
        </div>
      </div>
    </PageShell>
  );
}

/** The first day's own company and its note (RN_FIRSTDAY), from the read its Home makes. */
function useFirst(on: boolean): { d: FirstdayHome | null; wait: boolean; read: () => Promise<void> } {
  const [d, setD] = useState<FirstdayHome | null | undefined>(undefined);
  const read = useCallback(async () => {
    const r = await calmFetch(`/api/table?firstday=home&tz=${encodeURIComponent(memberTimeZone())}`, { cache: "no-store" }).catch(() => null);
    const j = r?.ok ? ((await r.json().catch(() => null)) as FirstdayHome | null) : null;
    setD((had) => j ?? had ?? null);
  }, []);
  useEffect(() => void (on && read()), [on, read]);
  return { d: on ? d ?? null : null, wait: on && d === undefined, read };
}
/** The first card is the first note or the first reply Merlin has to mark. */
const marks = (m: Me["milestone"], l: Lead): boolean => (m?.kind === "sent" ? l.k === "sent" && l.e.company === m.company : m?.kind === "replied" && l.k === "follow" && l.f.kind === "replied" && l.f.co?.id === m.company);
const mapAsks = (me: ReturnType<typeof useApp>["me"]) => !me.started?.network;

/* ---------- 1. what is ready ---------- */

function Go({ onClick, href, disabled, children, ...data }: { onClick?: () => void; href?: string; disabled?: boolean; children: ReactNode; [k: `data-${string}`]: string | boolean | undefined }) {
  return href ? (
    <a className="m-btn m-btn-primary h4-go" href={href} target="_blank" rel="noopener noreferrer" {...data}>
      {children}
    </a>
  ) : (
    <button type="button" className="m-btn m-btn-primary h4-go" onClick={onClick} disabled={disabled} {...data}>
      {children}
    </button>
  );
}
const Quiet = ({ onClick, children, ...x }: { onClick: () => void; children: ReactNode; disabled?: boolean; "aria-label"?: string }) => (
  <button type="button" className="h4-link" onClick={onClick} {...x}>
    {children}
  </button>
);
function Card({ kind, co, h, p, acts, art, party = kind === "done" }: { kind: string; party?: boolean; co?: DayCo | null; h: ReactNode; p?: string | null; acts: ReactNode; art: ReactNode }) {
  return (
    <section className="h4-hero" aria-labelledby="h4-h" data-home4-hero={kind}>
      <div className="h4-say">
        {co?.name ? (
          <CoLink id={co.id} className="h4-co" label={`Open ${co.name}`}>
            <DayLogo co={co} s={44} />
            <b>{co.name}</b>
          </CoLink>
        ) : null}
        <h1 id="h4-h">{h}</h1>
        {p ? <p>{p}</p> : null}
        <div className="h4-acts">{acts}</div>
      </div>
      <div className="h4-art">
        <Sky party={party} />
        {art}
      </div>
    </section>
  );
}

function Hero({ l, day, pipe, party }: { l: Lead; day: HomeDay; pipe: PipelineView; /** A first of theirs to mark. */ party: string | null }) {
  const c = useApp();
  switch (l.k) {
    case "follow":
      return <Follow key={l.f.key} l={l} pipe={pipe} party={party === "replied" && l.f.kind === "replied"} />;
    case "note":
    case "way":
    case "adding":
      return <Target key={l.t.entry} l={l} added={day.picks.find((p) => p.co.id === l.t.co.id && p.state === "added")} />;
    case "best":
      return <Best key={l.p.co.id} p={l.p} />;
    case "sent": {
      const e = l.e;
      const asked = e.intro?.status === "asked";
      const who = firstOf(whoOf(e));
      const when = e.due ? dayName(e.due, day.day) : null;
      return (
        <Card
          kind="sent"
          party={party === "sent"}
          co={{ id: e.company, name: e.name, locked: !e.name }}
          h={asked ? `You asked ${who} for an intro.` : `Your note to ${who} is sent.`}
          p={when ? `Follow up ${when} if ${who} hasn't answered.` : null}
          acts={<Go onClick={() => c.openPage("pipeline")}>See your pipeline</Go>}
          art={<Next steps={[{ h: asked ? "Intro requested" : party === "sent" ? "Your first note" : "Note sent", p: party === "sent" ? "Sent today" : "Today", s: "did" }, ...(when ? [{ h: "Follow up", p: when.replace(/^on /, "").replace(/^./, (x) => x.toUpperCase()), s: "now" as const }] : []), { h: `${who} answers`, p: null, s: "todo" }]} />}
        />
      );
    }
    case "done": {
      const n = l.next;
      return (
        <Card
          kind="done"
          h="You're all caught up today."
          p={n?.due ? `Follow up with ${firstOf(whoOf(n))} ${dayName(n.due, day.day)}.` : "You'll get new companies tomorrow."}
          acts={<Go onClick={() => openMarket(c, { at: "target", why: null })}>Find more companies</Go>}
          art={<span className="h4-top"><MyFace me={c.me} s={132} /></span>}
        />
      );
    }
    case "fn":
      return <Card kind="fn" h="What do you do for your clients?" p="Merlin uses your function to find companies." acts={<Go onClick={c.openProfile}>Set your function</Go>} art={<Reach me={c.me} who={null} co={null} />} />;
    case "empty": {
      const blank = icpIsBlank(c.me.icp ?? null);
      return (
        <Card
          kind="empty"
          h={blank ? "Tell Merlin who your best clients are." : "Let's find your next client."}
          p={blank ? "You'll get new companies every day." : "Search every company on Merlin."}
          acts={blank ? <Go onClick={c.openProfile}>Set ideal client</Go> : <Go onClick={() => openMarket(c, { at: "target", why: null })}>Find companies</Go>}
          art={<Reach me={c.me} who={null} co={null} />}
        />
      );
    }
  }
}

function Follow({ l: { f }, pipe, party }: { l: Extract<Lead, { k: "follow" }>; pipe: PipelineView; party: boolean }) {
  const c = useApp();
  const { busy, go, away, sheet, awayWord } = useFollow(f, pipe);
  const w = followWords(f);
  const rec = f.entry ? pipe.entries.find((e) => e.id === f.entry) : null;
  const who = rec?.intro?.status === "asked" ? rec.intro.by : rec && !rec.other ? rec.to.name : null;
  return (
    <>
      <Card
        kind={`follow-${f.kind}`}
        party={party}
        co={f.co}
        h={w.h}
        p={w.p}
        acts={<><Go onClick={go} disabled={busy} data-follow-go>{f.button}</Go><Quiet onClick={away} disabled={busy} aria-label={`${awayWord}: ${f.title}`}>{awayWord}</Quiet></>}
        art={<Reach me={c.me} who={who ?? f.co?.name ?? null} co={f.co ?? null} badge={party ? "Your first reply" : f.kind === "replied" ? "Replied" : f.kind === "sign" ? "Signed" : null} />}
      />
      {sheet}
    </>
  );
}

/** The company they just added leads now, so its Undo comes with it. */
function UndoAdd({ p }: { p: DayPick }) {
  const { busy, waiting, undo } = usePick(p);
  return <Quiet disabled={busy || waiting} onClick={() => void undo()} data-pick-undo>Undo</Quiet>;
}

function Target({ l, added }: { l: Extract<Lead, { k: "note" | "way" | "adding" }>; added?: DayPick }) {
  const c = useApp();
  const ui = useUi();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const t: DayTarget = l.t;
  const name = t.co.name ?? "This company";
  const w = t.way;
  const read = () => {
    // The path's draft step is done the moment the note is open, wherever it opens.
    if (draftOpen(c.start.journey)) void c.act({ type: "journeyMark", what: "draft" }, { quiet: true, silentError: true });
    setOpen(true);
  };
  const later = () => {
    const say = (undo?: true) => pipelineAct({ type: "pipeline.hideRow", key: waitKey(t.entry), ...(undo ? { undo } : {}) } as never);
    void tapDay({ t: "later", entry: t.entry }, async () => {
      const r = await say();
      toast(r.ok ? `${name} stays in your pipeline.` : r.message, !r.ok, r.ok ? { action: { label: "Undo", onClick: () => void trySave(toast, () => say(true)).then(() => loadDay()) } } : undefined);
      return r.ok;
    });
  };
  const not = added ? <UndoAdd p={added} /> : <Quiet onClick={later} aria-label={`Not now: ${name}`}>Not now</Quiet>;
  const sheet = open ? <NextStepSheet id={t.co.id} rec={null} onClose={() => setOpen(false)} /> : null;
  if (l.k === "adding") return <Card kind="adding" co={t.co} h={`${name} is in your pipeline.`} p="Checking who you know there." acts={<><Go onClick={() => c.openCompany(t.co.id)}>Open the company</Go>{not}</>} art={<Reach me={c.me} who={null} co={t.co} />} />;
  if (l.k === "note") {
    const n = l.note;
    return (
      <>
        <Card kind="note" co={t.co} h={`Your note to ${firstOf(n.to)} is ready.`} p={t.why ?? sayWay(w!.head)} acts={<><Go onClick={read} data-home4-read>Read the note</Go>{not}</>} art={<Paper note={n} role={n.role} />} />
        {sheet}
      </>
    );
  }
  const via = w!.nodes.find((x) => x.role === "via") ?? w!.nodes.find((x) => x.role === "decides");
  const who = via && !/^(Who decides|Whoever|Their )/.test(via.label) ? via.label : null;
  const find = !!w!.href;
  return (
    <>
      <Card
        kind={find ? "find" : "way"}
        co={t.co}
        h={t.why ?? (find ? `Who makes the call at ${name}?` : sayWay(w!.head))}
        p={t.why ? sayWay(w!.head) : null}
        acts={
          <>
            {find ? <Go href={w!.href}>{w!.button}</Go> : <Go onClick={w!.route || w!.record ? read : () => c.openCompany(t.co.id)}>{w!.button}</Go>}
            {find ? <Quiet onClick={() => ui.openAdd({ companyId: t.co.id, mode: "person" })}>Add a contact</Quiet> : null}
            {not}
          </>
        }
        art={<Reach me={c.me} who={who} co={t.co} />}
      />
      {sheet}
    </>
  );
}

const Unlock = ({ p, cls }: { p: { id: string; empty?: true }; cls: string }) => <UnlockCoButton i={{ c: { id: p.id, empty: p.empty } }} className={cls} coin />;

function Best({ p }: { p: DayPick }) {
  const { name, busy, add, notNow, openFree } = usePick(p);
  const warm = p.warm ? "You have a warm path there" : p.conn ? "You have a connection there" : null;
  return (
    <Card
      kind="best"
      co={p.co}
      h={p.head}
      p={p.was ? "You unlocked this company during your trial." : p.why}
      acts={
        <>
          {p.can === "add" || p.can === "open-add" ? (
            <Go onClick={() => void add()} disabled={busy} data-pick-add>Add to pipeline</Go>
          ) : p.can === "open-free" ? (
            <Go onClick={() => void openFree()} disabled={busy} data-pick-open>Unlock free</Go>
          ) : (
            <Unlock p={{ id: p.co.id, empty: p.empty }} cls="m-btn m-btn-primary h4-go" />
          )}
          <Quiet onClick={() => void notNow()} disabled={busy} aria-label={`Not now: ${name}`}>Not now</Quiet>
        </>
      }
      art={<Poster co={p.co} facts={p.facts} lines={[...(p.fits ? ["Fits your ideal client"] : []), ...(warm ? [warm] : [])]} />}

    />
  );
}

/** The first company of a new member, its note with it, before anything is in their pipeline. */
function FirstCard({ l, d, read, guided, onNotNow }: { onNotNow: () => void; l: FirstdayLead; d: FirstdayHome; read: () => Promise<void>; guided: boolean }) {
  const c = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const co: DayCo = { id: l.id, name: l.name, locked: !l.name };
  const not = <Quiet onClick={onNotNow} disabled={busy} aria-label={`Not now: ${l.name ?? "This company"}`}>Not now</Quiet>;
  const use = async () => {
    if (busy) return;
    setBusy(true);
    const r = await addTargets([l.id]);
    setBusy(false);
    if (!r.ok) return toast(r.message || "That didn't save. Try again.", true);
    if (guided) return openSession("note");
    setOpen(true);
    void loadDay();
  };
  if (!l.name) {
    const free = async () => {
      setBusy(true);
      await c.act({ type: "unlock", entity: "company", id: l.id, field: "identity", from: "crystal", free: true }, { quiet: true, silentError: true });
      await read();
      setBusy(false);
    };
    return <Card kind="first" h={l.head} acts={<>{l.free ? <Go onClick={() => void free()} disabled={busy}>Unlock for free</Go> : <Unlock p={{ id: l.id }} cls="m-btn m-btn-primary h4-go" />}{not}</>} art={<Poster co={co} facts={l.facts} lines={[]} />} />;
  }
  const to = l.who?.name ?? null;
  return (
    <>
      <Card
        kind="first"
        co={co}
        h={l.note ? `Your note to ${to ? firstOf(to) : l.name} is ready.` : l.head}
        p={l.note ? l.head : null}
        acts={<><Go onClick={() => void use()} disabled={busy} data-first-use>{l.note ? "Read the note" : "Add to pipeline"}</Go>{not}</>}
        art={l.note ? <Paper note={{ to: to ?? l.name, body: l.note.body }} role={l.who?.title ?? null} /> : <Poster co={co} facts={l.facts} lines={[]} />}
      />
      {open ? <NextStepSheet id={l.id} rec={null} onClose={() => (setOpen(false), void read())} /> : null}
    </>
  );
}

/** The guided first session's next stop, asked for as large as on its own screen. Its place on the way is the mountain below. */
function Stop({ again }: { /** One put off on an earlier day. */ again?: boolean }) {
  const c = useApp();
  const s = c.me.session!;
  const k = again ? s.back : s.next;
  const { v, failed } = useSessionView(k ?? "");
  const none = !!v && k === "note" && !(v.lead?.name && v.lead.note && !v.lead.sent);
  useEffect(() => {
    if (none) void c.act({ type: "session", op: "noNote" }, { quiet: true, silentError: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [none]);
  if (failed) return null;
  return <div className="gsn-home h4-stop">{v ? <NextAsk s={s} v={v} again={again} /> : <div className="h4-hero" aria-busy="true"><div className="h4-say" /><div className="h4-art"><Sky /></div></div>}</div>;
}
function LookCard({ news, card }: { news: HomeNews; card: NonNullable<HomeNews["next"]["card"]> }) {
  const notNow = useNotNow();
  return <HomeCard v={news} card={card} notNow={notNow} />;
}

/** Everything else for today, one tap away: the rows Home listed one under the other. */
function Today({ day, pipe, lead, names, led }: { day: HomeDay; pipe: PipelineView; lead: Lead; names: boolean; /** The first card is the day's own. */ led: boolean }) {
  const c = useApp();
  const [open, setOpen] = useState(false);
  const r = led ? restOf(day, lead) : { follow: day.follow, targets: day.targets };
  const n = r.follow.length + r.targets.length + (names ? 1 : 0);
  if (!n && !open) return null;
  return (
    <>
      {n ? (
        <button type="button" className="h4-more" onClick={() => setOpen(true)} data-home4-more={n}>
          {moreToday(n)}
          <Arrow />
        </button>
      ) : null}
      {open ? (
        <Sheet title="More for today" onClose={() => setOpen(false)} className="h4-sheet">
          <div className="ui3 u3 dl">
            {names ? <NameAsk at="home" c={c} /> : null}
            {r.follow.length || r.targets.length ? (
              <ul className="dl-rows">
                {r.follow.map((f) => <FollowRow key={f.key} f={f} pipe={pipe} />)}
                {r.targets.map((t) => <TargetCard key={t.co.id} t={t} row />)}
              </ul>
            ) : null}
            {c.me.evbank ? null : <CaseOpens />}
            <ConfirmQueueCard />
          </div>
        </Sheet>
      ) : null}
    </>
  );
}

/* ---------- 2. the companies ---------- */

function Cards({ ps, day, more, pro }: { ps: DayPick[]; day: HomeDay; more: boolean; pro: boolean }) {
  const c = useApp();
  if (!ps.length) return null;
  const closed = ps.some((p) => p.state === "open" && (p.can === "open-page" || p.can === "pro") && !p.co.name);
  const news = signalsButton(day.market);
  return (
    <section aria-labelledby="h4-cos" data-home4-cards={ps.length}>
      <div className="h4-head">
        <h2 id="h4-cos">{cardsHead(ps, more)}</h2>
        {closed && pro ? (
          <button type="button" className="h4-pro" onClick={() => openPlans("locked")} data-home4-pro>
            See all their names with Pro
          </button>
        ) : news && !closed ? (
          <Quiet onClick={() => (setCrystalView("signals"), c.openPage("radar"), c.shell.setRadarRange("7d"))}>{day.market.listed < day.market.week ? news : `See ${day.market.week} ${day.market.week === 1 ? "company" : "companies"} with news`}</Quiet>
        ) : null}
      </div>
      <CoCards n={ps.length}>
        {ps.map((p) => (
          <Company key={p.co.id} p={p} />
        ))}
      </CoCards>
    </section>
  );
}
function Company({ p }: { p: DayPick }) {
  const c = useApp();
  const { name, busy, waiting, add, undo, notNow, openFree } = usePick(p);
  return (
    <CoCard co={p.co} kind={kindOf(p)} why={reasonOf(p)} was={p.was ? "Unlocked during your trial" : null} data-pick={p.co.id} data-pick-state={p.state}>
      {p.state === "open" ? (
        <>
          <button type="button" className="h4-x" disabled={busy} onClick={() => void notNow()} aria-label={`Not now: ${name}`} title="Not now" data-pick-notnow>
            <Ic n="x" />
          </button>
          {p.can === "add" || p.can === "open-add" ? (
            <button type="button" className="h4-b" disabled={busy} onClick={() => void add()} aria-label={`Add ${name} to pipeline`} data-pick-add>
              Add to pipeline
            </button>
          ) : p.can === "open-free" ? (
            <button type="button" className="h4-b w" disabled={busy} onClick={() => void openFree()} data-pick-open>
              Unlock free
            </button>
          ) : p.can === "capped" ? (
            <button type="button" className="h4-b w" disabled title={cappedCount(c.me.proOpens?.of)} aria-label={cappedCount(c.me.proOpens?.of)} data-capped>
              {CAPPED_SHORT}
            </button>
          ) : (
            <Unlock p={{ id: p.co.id, empty: p.empty }} cls="h4-b w" />
          )}
        </>
      ) : (
        <span className="h4-in" role="status">
          <Ic n="check" />
          {p.state === "added" ? "In your pipeline" : p.asked ? "Intro requested" : "Note sent"}
          {p.state === "added" ? (
            <button type="button" disabled={busy || waiting} onClick={() => void undo()} data-pick-undo>
              Undo
            </button>
          ) : null}
        </span>
      )}
    </CoCard>
  );
}
/* ---------- 3. the way up ---------- */

function Trail({ day, net }: { day: HomeDay; /** The fractionals to connect with, while no map holds them. */ net: ReactNode }) {
  const c = useApp();
  const [open, setOpen] = useState(false);
  const s = c.me.session;
  const off = useAsks()?.off ?? [];
  const notNow = useNotNow();
  const j = stepsLeft(c.start.journey, off);
  // The email step counts what is known of one company, and the next may have no email on file: once done, it stays done.
  const mailed = c.me.started && !c.me.started.mail && c.start.journey.steps.some((x) => x.key === "unlock" && x.done);
  useEffect(() => {
    if (mailed) void c.act({ type: "journeyMark", what: "mail" }, { quiet: true, silentError: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mailed]);
  const guided = !!s && !s.done && !!s.next;
  // One count from the first day on, the guided session's stops in it.
  const { of, done, left } = j;
  const go = () => (guided ? openStop(s!.next) : setOpen(true));
  const own = inPlay(day.pipeline) >= OWN_DEALS;
  const sheet = open ? (
    <Sheet title="Your steps" onClose={() => setOpen(false)} className="h4-sheet">
      <div className="ui3 u3">
        <JourneyPanel all j={j} onNotNow={(k) => notNow(askOf(k), "Removed from your list.")} />
        {c.me.gdrive ? <HomeDrive on /> : null}
      </div>
    </Sheet>
  ) : null;
  if (left && !own)
    return (
      <>
        <Way h={stepsHead(done, of, left)} go={guided ? STOP_GETS[s!.next!] : "See the steps"} onGo={go} stones={climb(of, done)} data={guided ? "session" : `${done}/${of}`} net={net} />
        {guided ? null : sheet}
      </>
    );
  // Every step done or put away, or deals of their own: the way up is the member's pipeline.
  const deals = day.pipeline.some((x) => x.deals.length);
  const every = !deals && !c.start.journey.next;
  const top = [...day.pipeline].reverse().find((x) => x.deals.length)?.key;
  const stones: Stone[] = day.pipeline.map((x) => ({ n: x.deals.length, s: x.key === top ? "now" : "todo" }));
  return (
    <>
      <Way
        h={deals ? pipelineHead(day.pipeline) : every ? "You've done every step." : "Your pipeline"}
        go="See your pipeline"
        onGo={() => c.openPage("pipeline")}
        stones={every ? j.steps.map((x) => ({ n: x.n, s: "done" })) : stones}
        labels={every ? undefined : day.pipeline.map((x) => STAGE_WORDS[x.key])}
        flag={!deals}
        data="pipeline"
        more={left ? { say: stepsLink(left), go } : null}
        net={net}
      />
      {left && !guided ? sheet : null}
    </>
  );
}
/** As far up as they are: what is done behind them, the next one lit. Steps are done in any order, so a place is how many, not which. */
const climb = (of: number, done: number): Stone[] => Array.from({ length: of }, (_, i) => ({ n: i + 1, s: i < done ? "done" : i === done ? "now" : "todo" }));
function Way({ h, go, onGo, stones, labels, flag = true, data, more = null, net = null }: { net?: ReactNode; /** The steps left, under their pipeline. */ more?: { say: string; go: () => void } | null; h: string; go: string; onGo: () => void; stones: Stone[]; labels?: string[]; flag?: boolean; data: string }) {
  return (
    <section className={`h4-t trail`} data-home4-trail={data}>
      <Mountain stones={stones} flag={flag} labels={labels} />
      <h2>{h}</h2>
      <span className="h4-hit" aria-hidden="true" onClick={onGo} />
      <button type="button" className="h4-all" onClick={onGo}>
        {go}
      </button>
      {more ? (
        <button type="button" className="h4-all h4-left" onClick={more.go} data-home4-left>
          {more.say}
        </button>
      ) : null}
      {net}
    </section>
  );
}

/* ---------- 4. who they know ---------- */

const EX: { name: string; at: string }[] = [
  { name: "Birchwell Software", at: "Renee Oduya" },
  { name: "Harborline Data", at: "Marcus Bell" },
  { name: "Juniper Field", at: "Dana Whitfield" },
];
/** The fractionals to connect with: under the map, or under the path when there is no map. */
function Net({ day }: { day: HomeDay }) {
  const [net, setNet] = useState(false);
  const n = day.network;
  const link = !n ? null : n.joins.length ? joinsHead(n.joins) : n.connect.length ? `Connect with ${n.connect.length} ${n.connect.length === 1 ? "fractional" : "fractionals"}` : n.pod ? podTitle(n.pod) : null;
  return (
    <>
      {link ? (
        <button type="button" className="h4-net" onClick={() => setNet(true)} data-home4-net>
          {link.replace(/\.$/, "")}
        </button>
      ) : null}
      {net ? (
        <Sheet title="Your Fractional Network" onClose={() => setNet(false)} className="h4-sheet">
          <div className="ui3 u3 dl">
            <InviteJoins />
            {n ? <Network net={n} n={0} /> : null}
            <PodCard unless={!!n?.pod} />
          </div>
        </Sheet>
      ) : null}
    </>
  );
}

function Map({ day }: { day: HomeDay }) {
  const c = useApp();
  const notNow = useNotNow();
  const v = useWarmShared().data;
  const rows = useMemo(() => warmList(v), [v]);
  if (!v) return <section className="h4-t map" aria-busy="true" data-home4-map="wait" />;
  const locked = lockedWarm(v);
  const w = mapWords({ rows, locked, total: warmTotal(v), own: v.own });
  // A locked company here is a lock and nothing else: no kind, no size, nothing a card above could be matched by.
  const nodes: { id: string; name: string | null }[] = w.kind === "example" ? EX.map((x) => ({ id: x.name, name: x.name })) : [...rows.slice(0, 3).map((r) => ({ id: r.id, name: r.name })), ...(rows.length < 3 && locked ? Array.from({ length: Math.min(3 - rows.length, locked) }, (_, i) => ({ id: `lock${i}`, name: null })) : [])];
  return (
    <section className="h4-t map" data-home4-map={w.kind}>
      <svg className="h4-mt" viewBox="0 0 480 270" preserveAspectRatio="none" aria-hidden="true">
        <rect width="480" height="270" fill="#1d6a7a" />
        <circle cx="326" cy="151" r="210" fill="#2a7a8a" />
        <circle cx="326" cy="151" r="130" fill="#3a8a99" />
        {[[422, 52], [413, 206], [288, 46]].slice(0, nodes.length).map(([x, y]) => <path key={x} d={`M326 151 ${x} ${y}`} stroke="#c9f24d" strokeWidth="5" strokeLinecap="round" strokeDasharray={w.kind === "example" ? "2 11" : undefined} />)}
      </svg>
      <h2>{w.h}</h2>
      <button type="button" className="h4-w" onClick={() => (w.go === "network" ? c.start.runJourney("network") : openWarmMap(c))} data-home4-map-go>
        {w.button}
      </button>
      {w.kind === "example" ? (
        <button type="button" className="h4-link h4-mnot" onClick={() => notNow("network")} aria-label="Not now: See who can introduce you" data-home4-map-notnow>
          Not now
        </button>
      ) : null}
      {w.kind === "example" ? <small className="h4-eg">Example</small> : null}
      {nodes.map((x, i) => {
        const inner = (
          <>
            {x.name ? w.kind === "example" ? <Logo co={{ id: x.id, name: x.name }} s={50} /> : <DayLogo co={{ id: x.id, name: x.name, locked: false }} s={50} /> : <Shut />}
            {x.name ? <b>{x.name}</b> : null}
          </>
        );
        return x.name && w.kind !== "example" ? (
          <CoLink key={x.id} id={x.id} className={`h4-n n${i}`} label={`Open ${x.name}`}>
            {inner}
          </CoLink>
        ) : (
          <span key={x.id} className={`h4-n n${i}`} aria-hidden="true">
            {inner}
          </span>
        );
      })}
      <span className="h4-me">
        <MyFace me={c.me} s={66} />
      </span>
      <Net day={day} />
    </section>
  );
}
