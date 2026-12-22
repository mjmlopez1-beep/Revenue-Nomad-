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
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { FOLLOW_SHOWN, JOINS_SHOWN, LOGOS_SHOWN, NOTHING_TODAY, NO_WARM, PHONE_FOLLOW, PHONE_LOGOS, PHONE_SHOWN, TARGETS_SHOWN, awayWords, dayHead, emptyDay, emptyWords, followHead, hasPipeline, joinsHead, landsNext, landsWords, networkHead, pipelineHead, podTitle, signalsButton, stageMoney, targetMoves, targetsHead, unvalued, unvaluedLine, wonWords, type DayCo, type DayFollow, type DayNetwork, type DayPick, type DayTarget, type DayWay, type HomeDay } from "@/lib/dayTypes";
import { STAGE_WORDS, type PipelineView } from "@/lib/pipeline";
import { MORE_MOVES_LINE, buildMove } from "@/lib/moves";
import { CAPPED_SHORT, cappedCount } from "@/lib/priceWords";
import { followUpHref } from "@/lib/caseShare/types";
import type { CoInfo } from "../model";
import { useApp } from "../shell/pages";
import { CoLink } from "../CoLink";
import { useToast } from "../../ui/shared";
import { useUi } from "../ui";
import { loadPipeline, pipelineAct, usePipeline } from "../pipelineStore";
import { openPlans } from "../Billing";
import { openItem } from "../Activity";
import { openContract } from "../contracts/open";
import { useKnown } from "../network/usePaths";
import { useWayIn } from "../network/useWays";
import { relOfWarmth } from "./model";
import { CoLogo, Av } from "./parts";
import { Bone } from "../bones";
import { Ic } from "./icons";
import { DraftSheet, PersonDraftSheet, personNote, useResolved, type SentAct } from "./PersonCard";
import { ConnectButton, openConversation } from "../Messages";
import { act as podAct } from "../pods/api";
import { askedOf } from "./dealState";
import { icpIsBlank } from "@/lib/idealClient";
import { useMedia } from "../hooks";
import { openMarket } from "./Market";
import { useMarket } from "./marketData";
import { setCrystalView } from "./crystalView";
import { setDealFocus, setPipelineFilter } from "./dealFocus";
import { useOncePerSession } from "./HomeMoves";
import { loadDay, sawDay, tapDay, useDay } from "./homeDayStore";
import * as shareApi from "./work/evidence/share/api";
import "./homeLoop.css";

const FollowUpSheet = dynamic(() => import("../FollowUpSheet").then((m) => m.FollowUpSheet), { ssr: false });
const AskSheet = dynamic(() => import("./Warm").then((m) => m.AskSheet), { ssr: false });

/** The day didn't load: one line, with Try again. */
export const DAY_FAILED = "Your day didn't load.";

/** The home page's title, from the day itself (its document title and h1). */
export function HomeLoop({ since = null }: { /** The member's last visit before this one. */ since?: string | null }) {
  const c = useApp();
  const pipe = usePipeline(true).view;
  const { day, failed } = useDay(true, since);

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
      if (e?.stage === "sent") sawDay({ t: "sent", entry: t.entry });
      else if (askedOf(e)) sawDay({ t: "asked", entry: t.entry });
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

  const net = day.network;
  // The sections the page draws, numbered as they show: a day with no picks starts at 1 all the same.
  const nums = [day.picks.length > 0, day.follow.length > 0, day.targets.length > 0, !!net, hasPipeline(day.pipeline)];
  const no = (k: number) => nums.slice(0, k + 1).filter(Boolean).length;
  const away = awayWords(day.away);
  return (
    <div className="dl" data-day={day.day}>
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
      {nums[2] ? <Targets day={day} n={no(2)} /> : null}
      {net ? <Network net={net} n={no(3)} /> : null}
      {nums[4] ? <Pipeline day={day} n={no(4)} /> : null}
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

const firstOf = (n: string) => n.trim().split(/\s+/)[0] || n;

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
  return (
    <section className="dl-cb" aria-labelledby="dl-picks" data-day-picks={day.picks.length}>
      <div className="dl-line">
        <Head n={n} tab="Crystal Ball" cls="gold" id="dl-picks">
          Who to target today, and why.
        </Head>
        {signalsButton(day.market) ? (
          <button type="button" className="dl-link" data-market-all onClick={signals}>
            {signalsButton(day.market)}
          </button>
        ) : null}
      </div>
      <ul className="dl-rows">
        {day.picks.map((p) => (
          <PickRow key={p.co.id} p={p} />
        ))}
      </ul>
      {more ? (
        <div className="dl-more" data-more-moves>
          <span>{MORE_MOVES_LINE}</span>
          <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => openPlans("crystal")}>
            See Pro
          </button>
        </div>
      ) : null}
    </section>
  );
}

function PickRow({ p }: { p: DayPick }) {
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
        toast(r.ok ? `${name} is in your targets.` : r.message, !r.ok);
        return r.ok;
      });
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
        const r = await ui.act({ type: "move", id, op: "snooze" }, { quiet: true, silentError: true });
        toast(r.ok ? "Not now. Merlin can show it again in 7 days." : r.message || "That didn't save. Try again.", !r.ok, r.ok ? { action: { label: "Undo", onClick: () => void ui.act({ type: "move", id, op: "undo" }, { quiet: true, silentError: true }).then(() => loadDay()) } } : undefined);
        return r.ok;
      });
    });
  const waiting = !!p.entry?.startsWith("new:");
  return (
    <li className={`dl-pick${p.state === "open" ? "" : " in"}`} data-pick={id} data-pick-state={p.state}>
      <CoLink id={id} className="dl-logo" label={p.co.name ? `Open ${p.co.name}` : "See this company"}>
        <DayLogo co={p.co} s={44} />
      </CoLink>
      <div className="dl-pick-t">
        <h3 className="dl-h3">{p.head}</h3>
        {p.facts ? <span className="dl-mut">{p.facts}</span> : null}
        <ul className="dl-chips" aria-label="Why this company">
          {p.fits ? <Check>Fits you</Check> : null}
          <Check>{p.signal}</Check>
          {p.warm ? <Check>Warm path</Check> : <li className="dl-chip off">{NO_WARM}</li>}
        </ul>
      </div>
      <div className="dl-acts">
        {p.state === "added" ? (
          <>
            <span className="dl-in" role="status">
              <Ic n="check" />
              In your targets
            </span>
            <button type="button" className="dl-link" data-pick-undo disabled={busy || waiting} onClick={() => void undo()}>
              Undo
            </button>
          </>
        ) : p.state === "moved" ? (
          <span className="dl-in" role="status">
            <Ic n="check" />
            {p.asked ? "Intro asked" : "Note sent"}
          </span>
        ) : (
          <>
            {p.can === "add" || p.can === "open-add" ? (
              <button type="button" className="m-btn m-btn-primary" data-pick-add disabled={busy} aria-label={`Add ${name} to targets`} onClick={() => void add()}>
                Add to targets
              </button>
            ) : p.can === "open-free" ? (
              <button type="button" className="m-btn m-btn-primary" data-pick-open disabled={busy} onClick={() => void run(async () => void ((await open!()) && (await loadDay())))}>
                <Ic n="lock" />
                Open it free
              </button>
            ) : p.can === "capped" ? (
              <button type="button" className="m-btn m-btn-secondary" disabled title={cappedCount(c.me.proOpens?.of)} aria-label={cappedCount(c.me.proOpens?.of)} data-capped>
                <Ic n="lock" />
                {CAPPED_SHORT}
              </button>
            ) : (
              <button type="button" className="m-btn m-btn-primary" onClick={() => c.openCompany(id)}>
                See the company
              </button>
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
  const [all, setAll] = useState(false);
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

function TargetCard({ t }: { t: DayTarget }) {
  const c = useApp();
  const toast = useToast();
  const ui = useUi();
  const [ask, setAsk] = useState(false);
  const { maybe, setMaybe, clear } = useMaybe(t.entry);
  const name = t.co.name ?? "This company";
  const w = t.way;
  const moves = targetMoves(t.co.name, w);
  const see = () => c.openCompany(t.co.id);
  const go = () => {
    // Day 1's draft step is done the moment the note is open, wherever it opens.
    if (c.start.journey.next?.key === "draft") void c.act({ type: "journeyMark", what: "draft" }, { quiet: true, silentError: true });
    setAsk(true);
  };
  return (
    <li className="m-panel dl-card" data-target={t.co.id} data-target-way={w?.kind ?? "wait"}>
      <div className="dl-card-h">
        <CoLink id={t.co.id} className="dl-co" label={`Open ${name}`}>
          <DayLogo co={t.co} s={36} />
          <b>{name}</b>
        </CoLink>
        <span className={`dl-when${t.added === "Added today" ? " new" : ""}`}>{t.added}</span>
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
              {x.sub ? <small>{x.sub}</small> : null}
            </li>
          ))}
        </ol>
      ) : null}
      <h3 className="dl-h3 sm">{w ? w.head : "Finding your best way in."}</h3>
      {maybe ? (
        <DidSend
          who={w?.button.replace(/^(Ask|Write to) /, "") ?? null}
          onYes={async () => {
            const r = await pipelineAct({ ...maybe, mark: true } as SentAct);
            toast(r.message, !r.ok);
            if (r.ok) (clear(), sawDay({ t: "intro" in maybe && maybe.intro ? "asked" : "sent", entry: t.entry }), void loadDay());
          }}
          onNo={clear}
        />
      ) : null}
      {moves && !maybe ? (
        <p className="dl-moves">
          <b>
            <Ic n="check" />
            In your targets.
          </b>{" "}
          {moves}
        </p>
      ) : null}
      <div className="dl-card-go" hidden={!!maybe}>
        {!w ? (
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
              Add who you find
            </button>
          </>
        ) : (
          <button type="button" className="m-btn m-btn-primary" data-target-go onClick={see}>
            {w.button}
          </button>
        )}
      </div>
      {ask && w?.route ? <WaySheet co={t.co} route={w.route} onClose={() => setAsk(false)} onMaybe={setMaybe} /> : null}
      {ask && w?.record ? <RecordSheet co={t.co} way={w} onClose={() => setAsk(false)} onMaybe={setMaybe} /> : null}
    </li>
  );
}

/**
 * A note copied or opened in the member's own mail is not a note sent: the page asks, and only a yes moves the deal. What a
 * yes saves is kept while they are away in their mail (this visit only).
 */
const maybes = new Map<string, SentAct>();
function useMaybe(key: string) {
  const [maybe, set] = useState<SentAct | null>(() => maybes.get(key) ?? null);
  return { maybe, setMaybe: (a: SentAct) => (maybes.set(key, a), set(a)), clear: () => (maybes.delete(key), set(null)) };
}
function DidSend({ who, onYes, onNo }: { who: string | null; onYes: () => Promise<void>; onNo: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="dl-sent" data-did-send role="group" aria-label="Did you send it?">
      <b>Did you send your note{who ? ` to ${who}` : ""}?</b>
      <span>
        <button type="button" className="m-btn m-btn-secondary" data-did-send-yes disabled={busy} onClick={() => (setBusy(true), void onYes().finally(() => setBusy(false)))}>
          Yes, sent
        </button>
        <button type="button" className="dl-link" data-did-send-no onClick={onNo}>
          Not yet
        </button>
      </span>
    </div>
  );
}

/** The note written from the company's own record: to who decides, or to a fractional who held a seat there (lib/company/record.ts). */
function RecordSheet({ co, way, onClose, onMaybe }: { co: DayCo; way: DayWay; onClose: () => void; onMaybe: (a: SentAct) => void }) {
  const c = useApp();
  const i = c.byId.get(co.id) ?? null;
  const draft = useMemo(() => {
    const row = { id: co.id, kinds: [], lines: [] };
    return i && !i.c.hidden ? { m: buildMove(i.c, row, undefined, c.me, true), row } : null;
  }, [i, co.id, c.me]);
  const w = draft?.m.way;
  const to = w && (w.kind === "holder" || w.kind === "buyer") && w.name ? { name: w.name, role: w.kind === "holder" ? w.role : w.title } : null;
  return draft && to && way.button.endsWith(firstOf(to.name)) ? <DraftSheet draft={draft} to={to} hideWarmth intro={way.kind === "held"} onMaybe={onMaybe} onClose={onClose} onAgent={() => (onClose(), c.openPage("agent"))} /> : null;
}

/**
 * The drafted note for a target's way in: Merlin's own sheets, the same note the company's page and Warm Paths open for
 * that person. Using it (sent from Merlin, opened in their mail, copied, or Mark as sent) is what moves the deal to Sent;
 * opening and closing it moves nothing.
 */
function WaySheet({ co, route: id, onClose, onMaybe }: { co: DayCo; route: string; onClose: () => void; onMaybe: (a: SentAct) => void }) {
  const c = useApp();
  const toast = useToast();
  const { data, failed, off } = useWayIn(co.id);
  const route = data?.routes.find((r) => r.id === id) ?? data?.routes[0] ?? null;
  const known = useKnown().known;
  const via = route && route.between > 0 ? route.nodes[1] : null;
  const last = route ? route.nodes[route.nodes.length - 1] : null;
  const { k } = useResolved({ companyId: null, label: via?.label ?? null, named: !!via && !via.locked && !via.company });
  const i = c.byId.get(co.id) ?? null;
  // An introduction from someone they know: the warm ask (lib/warmNote.ts), as Warm Paths writes it.
  const warm = useMemo(() => (via && k && i && !i.c.hidden ? personNote(c.me, i, null, k, null, { intro: true, recent: known?.recent ?? null, signal: null }) : null), [via, k, i, c.me, known?.recent]);
  const [plain, setPlain] = useState(false);
  useEffect(() => {
    if (!failed && !off && !(data && !route)) return;
    toast("Your way in didn't load. Try again.", true);
    onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failed, off, data, route]);
  if (!route || !last) return null;
  if (warm && k) return <DraftSheet draft={warm} to={{ name: k.name, role: k.title }} hideWarmth={!relOfWarmth(k.warmth)} intro onMaybe={onMaybe} onClose={onClose} onAgent={() => (onClose(), c.openPage("agent"))} />;
  if (!via && !plain && i && !last.locked && !last.company) return <PersonDraftSheet r={{ companyId: co.id, label: last.label, named: true, sub: last.sub, how: [route.chain] }} onMaybe={onMaybe} onClose={onClose} onNone={() => setPlain(true)} />;
  const who = via ?? last;
  // Someone from the member's own Google account stays on their own screens (lib/pipeline.ts PipelineTo.google).
  const google = !!via && /google|calendar|gmail/i.test(route.links[0]?.from ?? "");
  return (
    <AskSheet
      route={route}
      company={co.name ?? "this company"}
      companyId={co.id}
      onClose={onClose}
      onUsed={() => onMaybe({ type: "pipeline.sent", companyId: co.id, from: "network", intro: !!via, to: { name: who.locked || who.company ? null : who.label, role: who.sub, ...(google ? { google: true } : {}) } })}
    />
  );
}

/* ---------- 2. Follow up ---------- */

function Follow({ day, pipe, n }: { day: HomeDay; pipe: PipelineView | null; n: number }) {
  const [all, setAll] = useState(false);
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

function FollowRow({ f, pipe }: { f: DayFollow; pipe: PipelineView | null }) {
  const c = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(false);
  const { maybe, setMaybe, clear } = useMaybe(f.key);
  const later = async () => {
    if (busy || !f.entry) return;
    setNote(false);
    setBusy(true);
    await tapDay({ t: "followed", key: f.key }, async () => ((r) => (toast(r.message, !r.ok), r.ok))(await pipelineAct({ type: "pipeline.snooze", id: f.entry! })));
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
      toast(r.message, !r.ok, r.ok ? { action: { label: "Undo", onClick: () => void act(true).then(() => loadDay()) } } : undefined);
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
        await tapDay({ t: "followed", key: f.key, to: "meeting" }, async () => {
          const r = await pipelineAct({ type: "pipeline.move", id: f.entry!, stage: "meeting" });
          toast(r.message, !r.ok);
          return r.ok;
        });
        setBusy(false);
      }
    }
  };
  return (
    <li className="dl-f" data-follow={f.kind} data-follow-key={f.key}>
      <button type="button" className="dl-f-t" onClick={toDeal}>
        {f.title}
      </button>
      <div className="dl-f-b">
        <span className={`dl-why ${f.tone}`}>{f.why}</span>
        <button type="button" className="dl-link" data-follow-hide disabled={busy} aria-label={`${f.hide === "later" ? "Not now" : "Hide"}: ${f.title}`} onClick={() => void (f.hide === "later" ? later() : hide())}>
          {f.hide === "later" ? "Not now" : "Hide"}
        </button>
        <button type="button" className="m-btn m-btn-secondary dl-f-go" data-follow-go disabled={busy} onClick={() => void go()}>
          {f.button}
        </button>
      </div>
      {maybe && f.entry ? (
        <DidSend
          who={rec?.to.name ? firstOf(rec.to.name) : null}
          onYes={async () => {
            const ok = await tapDay({ t: "followed", key: f.key }, async () => ((r) => (toast(r.message, !r.ok), r.ok))(await pipelineAct(maybe)));
            if (ok) clear();
          }}
          onNo={clear}
        />
      ) : null}
      {note && rec ? (
        <FollowUpSheet
          nudge
          onMaybe={() => setMaybe({ type: "pipeline.followed", id: rec.id })}
          onLater={f.hide === "later" ? () => void later() : undefined}
          f={pipe?.due.find((x) => x.id === rec.id) ?? null}
          rec={rec}
          me={c.me}
          {...(f.kind === "event" && f.paper ? { paper: f.paper } : {})}
          onClose={() => setNote(false)}
          onReplied={rec.ask ? () => (setNote(false), void tapDay({ t: "followed", key: f.key, to: "replied" }, async () => ((r) => (toast(r.message, !r.ok), r.ok))(await pipelineAct({ type: "pipeline.move", id: rec.id, stage: "replied" })))) : undefined}
        />
      ) : null}
    </li>
  );
}

/* ---------- 4. Your Fractional Network ---------- */

function Network({ net, n }: { net: DayNetwork; n: number }) {
  const c = useApp();
  const [all, setAll] = useState(false);
  const { connect, joins, pod } = net;
  const lead = connect.length ? "connect" : joins.length ? "joins" : "pod";
  const small = useMedia(PHONE);
  const [more, setMore] = useState(false);
  const people = small && !more ? connect.slice(0, PHONE_SHOWN) : connect;
  const shown = all ? joins : joins.slice(0, small ? PHONE_SHOWN : JOINS_SHOWN);
  return (
    <section className="m-panel dl-box dl-net" aria-labelledby="dl-net" data-day-network={connect.length}>
      <div className="dl-line">
        <Head n={n} tab="Your Fractional Network" cls="moss" id="dl-net">
          {lead === "connect" ? networkHead(connect.length) : lead === "joins" ? joinsHead(joins) : podTitle(pod!)}
        </Head>
        <button type="button" className="m-btn m-btn-secondary" data-net-invite onClick={() => c.start.runJourney("invite")}>
          Invite someone you know
        </button>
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
              <ConnectButton member={{ id: p.id, first: p.first }} className="m-btn m-btn-primary" shared={p.shared.length ? { names: p.shared } : null} />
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
              {lead === "joins" ? null : <h3 className="dl-h3 big">{joinsHead(joins)}</h3>}
              <ul className="dl-rows">
                {shown.map((j) => (
                  <li key={j.key} data-join={j.kind}>
                    <Av name={j.name} s={38} />
                    <span>
                      <b>
                        {j.name} {j.kind === "accepted" ? "accepted" : "wants to connect"}
                      </b>
                      <small>{j.sub}</small>
                    </span>
                    <ConnectButton member={{ id: j.id, first: j.first }} label={j.kind === "accepted" ? "Say hello" : "Accept"} className="m-btn m-btn-secondary" opener={j.kind === "accepted" ? `Hi ${j.first}, good to see you on Merlin. What kind of clients are you looking for?` : `Hi ${j.first}, happy to connect. What kind of clients are you looking for?`} />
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
    </section>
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
    toast(lost.length ? `Your pod is started. The invite to ${lost.join(" and ")} didn't go.` : `Your pod is started. ${names} got your invite.`, lost.length > 0);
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
    if (id.startsWith("new:")) return toast("One moment. That deal is still saving.", true);
    await tapDay({ t: "value", id, amount }, async () => {
      const r = await pipelineAct({ type: "pipeline.value", id, value: amount } as never);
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
function DayBones() {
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
