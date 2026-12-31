"use client";

/**
 * Home (RN_HOME3; owner, Dec 30, 2026, drawing B): one company leads with why now, the way in drawn and one lime button. Next up
 * under it, one ask with its picture (Ask.tsx), and two small tiles. A part with nothing to say is not drawn. Which company leads and
 * what each part says is plan.ts, from the server's one list for the day (lib/dayList.ts).
 */
import { AddWord, useAddWords } from "../AddWord";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { DayPick, DayTarget, HomeDay } from "@/lib/dayTypes";
import { emptyWords } from "@/lib/dayTypes";
import { withoutLead } from "@/lib/firstReply";
import { waitKey } from "@/lib/home3";
import { icpIsBlank } from "@/lib/idealClient";
import type { W2Map } from "@/lib/paths/warm2Core";
import type { PipelineView } from "@/lib/pipeline";
import { homeWords, kindWords } from "@/lib/visitors/words";
import { useToast } from "../../../ui/shared";
import { endLine, openPlans } from "../../Billing";
import { InviteJoins } from "../../HomePeers";
import { draftOpen } from "../../journey";
import { loadPipeline, pipelineAct, usePipeline } from "../../pipelineStore";
import { useApp } from "../../shell/pages";
import { nextAsk } from "../../stepAsks";
import { crystalFresh } from "../../todayModel";
import { useUi } from "../../ui";
import { askLookSetup, setCrystalView, setLookView } from "../crystalView";
import { openWarmMap } from "../data";
import { askedOf } from "../dealState";
import { PageShell } from "../frames";
import { DAY_FAILED, DayBones, DayLogo, Requests, useFollow, usePick } from "../HomeLoop";
import { loadDay, sawDay, tapDay, useDay } from "../homeDayStore";
import { hasTarget, pathLeads } from "../homePlan";
import { Ic, type IconName } from "../icons";
import { HomeLead } from "../look2/HomeCard";
import { useHomeNews, useLead, type HomeNews } from "../look2/homeNew";
import { useAsks } from "../look2/useSlot";
import { openMarket } from "../Market";
import { useMarket } from "../marketData";
import { NextStepSheet } from "../NextStep";
import { useW2 } from "../warm2/data";
import { StepAskCard, TheAsk } from "./Ask";
import { Chain, SOMEONE, Row, Soft, YOU, coDot, wayDots } from "./bits";
import { addedLine, ageLine, hasWay, isCold, leadOf, netWords, newWords, nextOf, pipeWords, sayRole, skipOf, wayLine, wayOf, type Lead } from "./plan";
import "../homeLoop.css";
import "./home3.css";

const Lock = () => (
  <span className="h3-lock" aria-hidden="true">
    <Ic n="lock" />
  </span>
);
const Mark = ({ n }: { n: IconName }) => (
  <span className="h3-lock" aria-hidden="true">
    <Ic n={n} />
  </span>
);

/* ---------- the lead ---------- */

function Card({ tab, tone = "", logo, head, line, acts, side, ...rest }: { tab: string; tone?: string; logo?: ReactNode; head: string; line?: ReactNode; acts: ReactNode; side?: ReactNode } & { [k: `data-${string}`]: string | undefined }) {
  return (
    <section className={`h3-pn h3-lead${side ? " h3-g2" : ""}`} aria-labelledby="h3-lead" {...rest}>
      <div className="h3-l">
        <p className="h3-top">
          {logo}
          <span className={`h3-tab ${tone}`}>{tab}</span>
        </p>
        <h1 id="h3-lead" data-day-head>
          {head}
        </h1>
        {line ? <p>{line}</p> : null}
        <div className="h3-acts">{acts}</div>
      </div>
      {side}
    </section>
  );
}
const Quiet = ({ children, onClick, disabled, label }: { children: ReactNode; onClick: () => void; disabled?: boolean; label?: string }) => (
  <button type="button" className="h3-q" onClick={onClick} disabled={disabled} aria-label={label} data-lead-notnow>
    {children}
  </button>
);

/** A company with a first step: one of the day's, or a target still waiting for its note. */
function CompanyLead({ l, lime }: { l: Extract<Lead, { is: "pick" | "target" }>; lime: string }) {
  return l.is === "pick" ? <PickLead key={l.p.co.id} p={l.p} t={l.t} lime={lime} /> : <TargetLead key={l.t.entry} t={l.t} lime={lime} />;
}
/** What to do there, and the way in beside it. */
function useStep(co: DayPick["co"], w: ReturnType<typeof wayOf>, lime: string) {
  const c = useApp();
  const ui = useUi();
  const [note, setNote] = useState(false);
  const [looked, setLooked] = useState(false);
  const name = co.name ?? "This company";
  const write = () => {
    if (draftOpen(c.start.journey)) void c.act({ type: "journeyMark", what: "draft" }, { quiet: true, silentError: true });
    setNote(true);
  };
  const map = (
    <button type="button" className="m-btn m-btn-secondary" onClick={() => openWarmMap(c, { co: { id: co.id, name } })} data-h3-map>
      Explore network
    </button>
  );
  const known = hasWay(w);
  const cold = isCold(w);
  const acts = known ? (
    <>
      <button type="button" className={`m-btn ${lime}`} onClick={write} data-target-go>
        {w!.button}
      </button>
      {cold ? map : null}
    </>
  ) : w?.href ? (
    <>
      <a className={`m-btn ${lime}`} href={w.href} target="_blank" rel="noopener noreferrer" onClick={() => setLooked(true)} aria-label={`Find who decides at ${name} on LinkedIn`} data-target-go>
        {w.button}
      </a>
      {looked ? (
        <button type="button" className="m-btn m-btn-secondary" onClick={() => ui.openAdd({ companyId: co.id, mode: "person" })}>
          Add who you find
        </button>
      ) : (
        map
      )}
    </>
  ) : (
    <>
      <button type="button" className={`m-btn ${lime}`} onClick={() => c.openCompany(co.id)} data-target-go>
        {w?.nodes.length ? w.button : "See the company"}
      </button>
      {map}
    </>
  );
  const side = known ? (
    <Soft title={cold ? "Who decides there" : "Your way in"}>
      <Chain dots={cold ? wayDots(w!).map((d, k) => (k ? { ...d, open: true } : d)) : wayDots(w!)} label={cold ? `Who decides at ${name}` : `Your way into ${name}`} />
    </Soft>
  ) : (
    <Soft title="You know nobody there yet">
      <Chain dots={[YOU, SOMEONE, { ...coDot(co), open: true }]} />
    </Soft>
  );
  return { acts, side, sheet: note ? <NextStepSheet id={co.id} rec={null} onClose={() => setNote(false)} /> : null };
}
function PickLead({ p, t, lime }: { p: DayPick; t: DayTarget | null; lime: string }) {
  const words = useAddWords();
  const { busy, waiting, add, undo, notNow, openFree } = usePick(p);
  const { acts, side, sheet } = useStep(p.co, wayOf({ is: "pick", p, t }), lime);
  const shut = p.can === "open-free" || p.can === "open-add";
  const added = p.state === "added";
  return (
    <>
      <Card
        data-h3-lead={p.co.id}
        data-h3-kind={added ? "added" : shut ? "locked" : "pick"}
        tab={added ? words.in : "Start here"}
        tone={added ? "moss" : ""}
        logo={p.co.name ? <DayLogo co={p.co} s={48} /> : <Lock />}
        head={sayRole(p.head)}
        line={p.co.name ? ageLine(p.signal) : p.facts}
        acts={
          <>
            {!shut || added ? (
              acts
            ) : p.can === "open-free" ? (
              <button type="button" className={`m-btn ${lime}`} disabled={busy} onClick={() => void openFree()} data-pick-open>
                Open it free
              </button>
            ) : (
              <button type="button" className={`m-btn ${lime}`} disabled={busy} onClick={() => void add()} data-pick-add>
                <AddWord />
              </button>
            )}
            {added ? (
              <Quiet onClick={() => void undo()} disabled={busy || waiting}>
                Undo
              </Quiet>
            ) : (
              <Quiet onClick={() => void notNow()} disabled={busy} label={`Not now: ${p.co.name ?? "this company"}`}>
                Not now
              </Quiet>
            )}
          </>
        }
        side={shut && !added ? <Opens named={!!p.co.name} /> : side}
      />
      {sheet}
    </>
  );
}
const Opens = ({ named }: { /** The trial names it already. */ named: boolean }) => (
  <Soft title="What opens">
    <ul className="h3-opens">
      {["Company name", "Who decides", "Who you know there"].slice(named ? 1 : 0).map((x, k) => (
        <li key={x}>
          <span>{x}</span>
          <i style={{ width: `${[46, 38, 42][k]}%` }} aria-hidden="true" />
        </li>
      ))}
    </ul>
  </Soft>
);
function TargetLead({ t, lime }: { t: DayTarget; lime: string }) {
  const toast = useToast();
  const { acts, side, sheet } = useStep(t.co, t.way, lime);
  const name = t.co.name ?? "This company";
  const later = () => {
    const say = (undo?: true) => pipelineAct({ type: "pipeline.hideRow", key: waitKey(t.entry), ...(undo ? { undo } : {}) } as never);
    void tapDay({ t: "later", entry: t.entry }, async () => {
      const r = await say();
      toast(r.ok ? `${name} stays on Pipeline.` : r.message, !r.ok, r.ok ? { action: { label: "Undo", onClick: () => void say(true).then(() => loadDay()) } } : undefined);
      return r.ok;
    });
  };
  return (
    <>
      <Card data-h3-lead={t.co.id} data-h3-kind="target" tab="Still waiting" tone="gold" logo={<DayLogo co={t.co} s={48} />} head={`${name} is waiting for your first note.`} line={addedLine(t.day)} acts={<>{acts}<Quiet onClick={later} disabled={t.entry.startsWith("new:")} label={`Not now: ${name}`}>Not now</Quiet></>} side={side} />
      {sheet}
    </>
  );
}

const TRACK = [["reach", "Target"], ["sent", "Sent"], ["replied", "Replied"], ["meeting", "Meeting"], ["proposal", "Proposal"]] as const;
/** Something to follow up: what happened, and the deal's place on the way to a client. */
function FollowLead({ f, pipe, lime }: { f: Extract<Lead, { is: "follow" }>["f"]; pipe: PipelineView | null; lime: string }) {
  const { busy, go, away, sheet } = useFollow(f, pipe);
  const at = TRACK.findIndex(([k]) => k === pipe?.entries.find((e) => e.id === f.entry)?.stage);
  const who = sayRole(f.title).replace(/^This company$/, "this company");
  const plain = f.kind === "late" || (f.kind === "due" && !/ has not answered /.test(f.title));
  const head = plain ? `Follow up with ${who}.` : /[.?]$/.test(f.title) ? sayRole(f.title) : `${sayRole(f.title)}.`;
  return (
    <>
      <Card
        data-h3-lead={f.entry ?? f.key}
        data-h3-kind="follow"
        tab="Follow up"
        tone={f.tone === "good" ? "moss" : "gold"}
        logo={f.co ? <DayLogo co={f.co} s={48} /> : undefined}
        head={head}
        line={`${sayRole(f.why).replace(/\.$/, "")}.`}
        acts={
          <>
            <button type="button" className={`m-btn ${lime}`} disabled={busy} onClick={go} data-follow-go>
              {f.button}
            </button>
            <Quiet onClick={away} disabled={busy} label={`Not now: ${f.title}`}>
              Not now
            </Quiet>
          </>
        }
        side={
          at < 0 ? undefined : (
            <Soft title="Where you are">
              <ol className="h3-track">
                {TRACK.map(([k, w], n) => (
                  <li key={k} className={n < at ? "past" : n === at ? "now" : ""} aria-current={n === at ? "step" : undefined}>
                    <i aria-hidden="true">{n < at ? <Ic n="check" /> : null}</i>
                    {w}
                  </li>
                ))}
              </ol>
            </Soft>
          )
        }
      />
      {sheet}
    </>
  );
}
/** Nothing to start with: the true reason, and the one thing to do about it. */
function NoLead({ day, lime }: { day: HomeDay; lime: string }) {
  const c = useApp();
  const { funnel, failed } = useMarket();
  if (!day.ready) return <Card data-h3-kind="none" tab="Start here" head="What do you do?" line="Merlin picks companies for your function." acts={<button type="button" className={`m-btn ${lime}`} onClick={c.openProfile}>Set your function</button>} />;
  if (!funnel && !failed) return <DayBones />;
  const w = emptyWords(icpIsBlank(c.me.icp ?? null) ? null : (funnel?.target.length ?? 0));
  if (!funnel) return <Card data-h3-kind="none" tab="Today" tone="pale" head={newWords(0)} acts={<button type="button" className={`m-btn ${lime}`} onClick={() => c.openPage("radar")}>Open Crystal Ball</button>} />;
  return (
    <Card
      data-h3-kind="none"
      tab="Start here"
      head={w.head}
      line={w.line}
      acts={
        <button type="button" className={`m-btn ${lime}`} onClick={() => (w.go === "fit" ? openMarket(c, { at: "target", why: null }) : c.openProfile())} data-empty-go={w.go}>
          {w.button}
        </button>
      }
    />
  );
}

/* ---------- next up ---------- */

function NextUp({ day, lead, news }: { day: HomeDay; lead: Lead; news: HomeNews | null | undefined }) {
  const c = useApp();
  const hp = c.legacy.homeProps;
  const { fresh } = crystalFresh(hp.data);
  const picks = nextOf(day, lead);
  const plan = c.me.plan;
  const btn = (label: string, go: () => void, aria?: string) => (
    <button type="button" className="m-btn m-btn-secondary" onClick={go} aria-label={aria}>
      {label}
    </button>
  );
  const rows: ReactNode[] = [];
  // A plan that changed says so on that day, once.
  const note = (k: string, title: string, sub: string | null, label: string, go: () => void, seen?: () => void) =>
    rows.push(
      <Row key={k} pic={<Mark n="spark" />} title={title} sub={sub} data-h3-row={k}>
        {btn(label, go)}
        {seen ? (
          <button type="button" className="h3-q" onClick={seen}>
            Got it
          </button>
        ) : null}
      </Row>,
    );
  if (plan) {
    if (hp.trialEnded) note("trial-ended", "Your trial ended.", "You're on Free now.", "See Pro", () => hp.onSeePro(), hp.onTrialSeen);
    else if (hp.proWelcome) note("pro", "Welcome to Pro.", "Every company is open.", "Open Crystal Ball", () => c.openPage("radar"), hp.onProSeen);
    else if (plan.name === "trial" && plan.ending) note("trial-ending", endLine(plan), null, "See Pro", () => openPlans("trial"));
    else if (plan.name === "trial" && hp.trialStarted) note("trial", "Your trial started.", endLine(plan), "See Pro", () => openPlans("trial"), hp.onTrialStartSeen);
  }
  // Someone looked at them: a company Merlin can name, or a website that went quiet.
  const card = news?.next.card;
  if (card?.is === "company") {
    const r = card.row;
    const who = r.locked ? kindWords(r.about) : (r.id && c.byId.get(r.id)?.c.name) || r.name || r.website || kindWords(r.about);
    rows.push(
      <Row key="look" pic={<Mark n="eye" />} title={`${who} ${homeWords({ days: r.days ?? [], dayCount: r.dayCount ?? 0, latest: r.latest ?? news!.today, back: r.back ?? false }, news!.today)}`} data-h3-row="look">
        {btn("See who", () => (setCrystalView("looking"), setLookView("30"), c.openPage("radar")), "See who looked at you")}
      </Row>,
    );
  } else if (card?.is === "silent") {
    rows.push(
      <Row key="silent" pic={<Mark n="globe" />} title={`${card.website} stopped sending visits.`} data-h3-row="silent">
        {btn("Check my website", () => (askLookSetup(), setCrystalView("looking"), c.openPage("radar")))}
      </Row>,
    );
  }
  for (const p of picks)
    rows.push(
      p.co.name ? (
        <Row key={p.co.id} pic={<DayLogo co={p.co} s={48} />} title={sayRole(p.head)} sub={wayLine(p.way) ?? p.facts} data-h3-row="pick" data-pick={p.co.id}>
          {btn("Open", () => c.openCompany(p.co.id), `Open ${p.co.name}`)}
        </Row>
      ) : (
        <Row key={p.co.id} pic={<Lock />} title={sayRole(p.head)} sub={p.can === "pro" ? "Pro opens every company." : p.facts} data-h3-row="locked">
          {p.can === "pro" ? btn("See Pro", () => openPlans("crystal")) : btn("Open", () => c.openCompany(p.co.id), "Open this company")}
        </Row>
      ),
    );
  // No company of today's is on the page: what Crystal Ball's own badge says.
  const shown = picks.length + (lead.is === "pick" ? 1 : 0);
  if (!shown && day.ready && (lead.is !== "none" || fresh))
    rows.push(
      <Row key="none" pic={<Mark n="orb" />} title={newWords(fresh)} data-h3-row="new" data-n={`${fresh}`}>
        {btn("Open Crystal Ball", () => c.openPage("radar"))}
      </Row>,
    );
  if (!rows.length) return null;
  return (
    <section className="h3-pn h3-next" aria-labelledby="h3-next">
      <div className="h3-next-h">
        <h2 id="h3-next">Next up</h2>
        {shown && fresh > shown ? (
          <button type="button" className="h3-q" onClick={() => c.openPage("radar")} data-h3-all>
            {`See all ${fresh} new`}
          </button>
        ) : null}
      </div>
      <ul>{rows}</ul>
    </section>
  );
}

/* ---------- the tiles ---------- */

function Tiles({ day, lead }: { day: HomeDay; lead: Lead }) {
  const c = useApp();
  // The number is the map's own, so what the tile says is what the map shows.
  const map = useW2<W2Map>("map");
  const pipe = pipeWords(day, lead);
  const net = map.data ? netWords(map.data.people.filter((p) => p.isNew).length, map.data.counts.go) : null;
  if (!pipe && !net) return null;
  return (
    <div className="h3-tiles">
      {pipe ? (
        <section className="h3-pn" data-h3-tile="pipeline">
          <span className="h3-tab pale">Pipeline</span>
          <h3>{pipe}</h3>
          <button type="button" className="m-btn m-btn-secondary" onClick={() => c.openPage("pipeline")}>
            Open pipeline
          </button>
        </section>
      ) : null}
      {net ? (
        <section className="h3-pn" data-h3-tile="network">
          <span className="h3-tab pale">Your network</span>
          <h3>{net.say}</h3>
          <button type="button" className="m-btn m-btn-secondary" onClick={() => openWarmMap(c, net.meet ? { meet: true } : null)} data-h3-map>
            Explore network
          </button>
        </section>
      ) : null}
    </div>
  );
}

/* ---------- the page ---------- */

export function Home3() {
  const c = useApp();
  const pipe = usePipeline(true).view;
  const { day: whole, failed } = useDay(true, c.legacy.homeProps.sinceAt);
  const news = useHomeNews();
  const talk = useLead(news);
  const day = useMemo(() => whole && withoutLead(whole, talk.deal), [whole, talk.deal]);
  const asks = useAsks();
  // A note marked sent in its sheet, or a move on Pipeline: the day follows at once, then is read again.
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

  const j = c.start.journey;
  const setup = pathLeads({ next: j.next?.key ?? null, afterTrial: !!c.me.plan?.afterTrial, target: hasTarget(j) || !!pipe?.entries.length, off: !!asks?.off.includes("setup") });
  const step = setup && asks ? nextAsk(j, { ...asks, quiet: false }) : null;
  const lime = talk.lead ? "m-btn-secondary" : "m-btn-primary";
  const lead = day && leadOf(day);
  return (
    <PageShell template="summary">
      <div className="u3-wrap h3" data-home3 data-day={day?.day}>
        {/* Someone wants to talk to the member: above everything, on every kind of day. */}
        {talk.lead ? <HomeLead v={talk.lead} onGone={talk.gone} /> : null}
        {step ? (
          <>
            <StepAskCard step={step} lead={!talk.lead} />
            <InviteJoins />
            <Requests />
          </>
        ) : !day || !lead ? (
          failed ? (
            <section className="h3-pn" role="alert" data-day-failed>
              <h1>{DAY_FAILED}</h1>
              <div className="h3-acts">
                <button type="button" className="m-btn m-btn-primary" onClick={() => (void loadDay(), void loadPipeline(true))}>
                  Try again
                </button>
              </div>
            </section>
          ) : (
            <DayBones />
          )
        ) : (
          <>
            {lead.is === "follow" ? <FollowLead key={lead.f.key} f={lead.f} pipe={pipe} lime={lime} /> : lead.is === "none" ? <NoLead day={day} lime={lime} /> : <CompanyLead l={lead} lime={lime} />}
            <NextUp day={day} lead={lead} news={news} />
            {/* Who joined from an invite, and who wants to connect: the bell leads here, so the answer is here. */}
            <InviteJoins />
            <Requests />
            <TheAsk news={news} skip={skipOf(lead)} />
            <Tiles day={day} lead={lead} />
          </>
        )}
      </div>
    </PageShell>
  );
}
