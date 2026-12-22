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
import { FOLLOW_SHOWN, LOGOS_SHOWN, NO_WARM, TARGETS_SHOWN, dayHead, followHead, hasPipeline, landsNext, landsWords, marketButton, marketHead, pipelineHead, stageMoney, targetsHead, unvalued, unvaluedLine, wonWords, type DayCo, type DayFollow, type DayPick, type DayTarget, type HomeDay } from "@/lib/dayTypes";
import { STAGE_WORDS, type PipelineView } from "@/lib/pipeline";
import { MORE_MOVES_LINE, buildMove } from "@/lib/moves";
import { CAPPED_SHORT, cappedCount } from "@/lib/priceWords";
import { followUpHref } from "@/lib/caseShare/types";
import type { CoInfo } from "../model";
import { useApp } from "../shell/pages";
import { useToast } from "../../ui/shared";
import { useUi } from "../ui";
import { loadPipeline, pipelineAct, usePipeline } from "../pipelineStore";
import { openPlans } from "../Billing";
import { openItem } from "../Activity";
import { openContract } from "../contracts/open";
import { openConversation } from "../Messages";
import { useKnown } from "../network/usePaths";
import { useWayIn } from "../network/useWays";
import { relOfWarmth } from "./model";
import { CoLogo, Av } from "./parts";
import { Bone } from "../bones";
import { Ic } from "./icons";
import { DraftSheet, PersonDraftSheet, personNote, useResolved } from "./PersonCard";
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
export function HomeLoop() {
  const c = useApp();
  const pipe = usePipeline(true).view;
  const { day, failed } = useDay(true);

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
    for (const t of dayRef.current?.targets ?? []) if (pipe.entries.some((e) => e.id === t.entry && e.stage === "sent")) sawDay({ t: "sent", entry: t.entry });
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

  const wide = day.picks.length > 0 || day.targets.length > 0;
  const side = day.follow.length > 0 || day.market.week > 0;
  // The sections the page draws, numbered as they show: a day with no picks starts at 1 all the same.
  const nums = [day.picks.length > 0, day.targets.length > 0, day.follow.length > 0, hasPipeline(day.pipeline)];
  const no = (k: number) => nums.slice(0, k + 1).filter(Boolean).length;
  return (
    <div className="dl" data-day={day.day}>
      <h1 className="dl-h1" data-day-head>
        {dayHead(day)}
      </h1>
      {!day.ready ? (
        <button type="button" className="m-btn m-btn-primary dl-start" onClick={c.openProfile}>
          Set your function
          <Ic n="arrow" />
        </button>
      ) : null}
      <div className={`dl-top${wide && side ? "" : " one"}`}>
        {wide ? (
          <div className="dl-wide">
            {nums[0] ? <Picks day={day} n={no(0)} /> : null}
            {nums[1] ? <Targets day={day} n={no(1)} /> : null}
          </div>
        ) : null}
        {side ? (
          <div className="dl-side">
            {nums[2] ? <Follow day={day} pipe={pipe} n={no(2)} /> : null}
            {day.market.week ? <Market day={day} /> : null}
          </div>
        ) : null}
        {nums[3] ? <Pipeline day={day} n={no(3)} /> : null}
      </div>
    </div>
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
  const more = useOncePerSession("moves", day.more > 0);
  return (
    <section className="dl-cb" aria-labelledby="dl-picks" data-day-picks={day.picks.length}>
      <Head n={n} tab="Crystal Ball" cls="gold" id="dl-picks">
        Who to target today, and why.
      </Head>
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
      <button type="button" className="dl-logo" aria-label={p.co.name ? `Open ${p.co.name}` : "See this company"} onClick={() => c.openCompany(id)}>
        <DayLogo co={p.co} s={44} />
      </button>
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
            Note sent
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

/* ---------- 2. Your targets ---------- */

function Targets({ day, n }: { day: HomeDay; n: number }) {
  const c = useApp();
  const xs = day.targets;
  return (
    <section className="dl-sec" aria-labelledby="dl-targets" data-day-targets={xs.length}>
      <Head n={n} tab="Your targets" id="dl-targets">
        {targetsHead(xs.length)}
      </Head>
      <ul className="dl-cards">
        {xs.slice(0, TARGETS_SHOWN).map((t) => (
          <TargetCard key={t.co.id} t={t} />
        ))}
      </ul>
      {xs.length > TARGETS_SHOWN ? (
        <button type="button" className="m-btn m-btn-ghost dl-all" data-targets-all onClick={() => c.openPage("pipeline")}>
          See all {xs.length} targets
          <Ic n="arrow" />
        </button>
      ) : null}
    </section>
  );
}

function TargetCard({ t }: { t: DayTarget }) {
  const c = useApp();
  const ui = useUi();
  const [ask, setAsk] = useState(false);
  const name = t.co.name ?? "This company";
  const w = t.way;
  const see = () => c.openCompany(t.co.id);
  const go = () => {
    // Day 1's draft step is done the moment the note is open, wherever it opens.
    if (c.start.journey.next?.key === "draft") void c.act({ type: "journeyMark", what: "draft" }, { quiet: true, silentError: true });
    setAsk(true);
  };
  return (
    <li className="m-panel dl-card" data-target={t.co.id} data-target-way={w?.kind ?? "wait"}>
      <div className="dl-card-h">
        <button type="button" className="dl-co" onClick={see} aria-label={`Open ${name}`}>
          <DayLogo co={t.co} s={36} />
          <b>{name}</b>
        </button>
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
      <div className="dl-card-go">
        {!w ? (
          <button type="button" className="m-btn m-btn-secondary" onClick={see}>
            Open the company
          </button>
        ) : w.route || w.kind === "held" ? (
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
      {ask && w?.route ? <WaySheet co={t.co} route={w.route} onClose={() => setAsk(false)} /> : null}
      {ask && w?.kind === "held" ? <HeldSheet co={t.co} onClose={() => setAsk(false)} /> : null}
    </li>
  );
}

/** The note to a fractional who held a seat there: the one the company's page drafts, with every way to reach them. */
function HeldSheet({ co, onClose }: { co: DayCo; onClose: () => void }) {
  const c = useApp();
  const i = c.byId.get(co.id) ?? null;
  const draft = useMemo(() => {
    const row = { id: co.id, kinds: [], lines: [] };
    return i && !i.c.hidden ? { m: buildMove(i.c, row, undefined, c.me), row } : null;
  }, [i, co.id, c.me]);
  const to = draft?.m.way.kind === "holder" && draft.m.way.name ? { name: draft.m.way.name, role: draft.m.way.role } : null;
  return draft && to ? <DraftSheet draft={draft} to={to} hideWarmth onClose={onClose} onAgent={() => (onClose(), c.openPage("agent"))} /> : null;
}

/**
 * The drafted note for a target's way in: Merlin's own sheets, the same note the company's page and Warm Paths open for
 * that person. Using it (sent from Merlin, opened in their mail, copied, or Mark as sent) is what moves the deal to Sent;
 * opening and closing it moves nothing.
 */
function WaySheet({ co, route: id, onClose }: { co: DayCo; route: string; onClose: () => void }) {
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
  if (warm && k) return <DraftSheet draft={warm} to={{ name: k.name, role: k.title }} hideWarmth={!relOfWarmth(k.warmth)} intro onClose={onClose} onAgent={() => (onClose(), c.openPage("agent"))} />;
  if (!via && !plain && i && !last.locked && !last.company) return <PersonDraftSheet r={{ companyId: co.id, label: last.label, named: true, sub: last.sub, how: [route.chain] }} onClose={onClose} onNone={() => setPlain(true)} />;
  const who = via ?? last;
  // Someone from the member's own Google account stays on their own screens (lib/pipeline.ts PipelineTo.google).
  const google = !!via && /google|calendar|gmail/i.test(route.links[0]?.from ?? "");
  return (
    <AskSheet
      route={route}
      company={co.name ?? "this company"}
      companyId={co.id}
      onClose={onClose}
      onUsed={() =>
        void pipelineAct({ type: "pipeline.sent", companyId: co.id, from: "network", intro: !!via, to: { name: who.locked || who.company ? null : who.label, role: who.sub, ...(google ? { google: true } : {}) } }).then((r) => toast(r.ok ? "Moved to Sent." : r.message, !r.ok))
      }
    />
  );
}

/* ---------- 3. Follow up ---------- */

function Follow({ day, pipe, n }: { day: HomeDay; pipe: PipelineView | null; n: number }) {
  const [all, setAll] = useState(false);
  const xs = day.follow;
  const shown = all ? xs : xs.slice(0, FOLLOW_SHOWN);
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
        <button type="button" className="dl-link" data-follow-hide disabled={busy} aria-label={`Hide: ${f.title}`} onClick={() => void hide()}>
          Hide
        </button>
        <button type="button" className="m-btn m-btn-secondary dl-f-go" data-follow-go disabled={busy} onClick={() => void go()}>
          {f.button}
        </button>
      </div>
      {note && rec ? (
        <FollowUpSheet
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

/* ---------- 4. Your pipeline ---------- */

function Pipeline({ day, n }: { day: HomeDay; n: number }) {
  const c = useApp();
  const p = day.pipeline;
  const next = landsNext(p);
  const none = unvalued(p).filter((x) => !!x.name);
  const won = wonWords(p);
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
                {s.deals.slice(0, s.deals.length > LOGOS_SHOWN ? LOGOS_SHOWN - 1 : LOGOS_SHOWN).map((d) => (
                  <button key={d.entry} type="button" className="dl-logo" title={d.name ?? undefined} aria-label={`Open ${d.name ?? "this company"}`} onClick={() => c.openCompany(d.id)}>
                    <DayLogo co={d} s={30} />
                  </button>
                ))}
                {s.deals.length > LOGOS_SHOWN ? <span className="dl-plus">+{s.deals.length - LOGOS_SHOWN + 1}</span> : null}
                {next?.stage === s.key ? <span className="dl-next">{landsWords(next.name)}</span> : null}
              </div>
              {money ? <span className="dl-mut">{money}</span> : null}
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

/* ---------- 5. Signals in your market ---------- */

function Market({ day }: { day: HomeDay }) {
  const c = useApp();
  const go = () => {
    setCrystalView("signals");
    // The page first (it opens on its default range), then the seven days counted here.
    c.openPage("radar");
    c.shell.setRadarRange("7d");
  };
  return (
    <section className="m-panel dl-box" aria-labelledby="dl-market" data-day-market={day.market.week}>
      <Head tab="Signals in your market" cls="gold" id="dl-market">
        {marketHead(day.market.week)}
      </Head>
      <button type="button" className="m-btn m-btn-secondary dl-all" data-market-all onClick={go}>
        {marketButton(day.market)}
      </button>
    </section>
  );
}

/* ---------- on its way ---------- */

/** The page's own shape while the day loads: no number, no "nothing". */
function DayBones() {
  return (
    <div className="dl" role="status" aria-busy="true" aria-label="Loading your day" data-day-loading>
      <Bone w="min(420px, 80%)" h={40} />
      <div className="dl-top">
        <div className="dl-wide">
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
        </div>
        <div className="dl-side">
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
    </div>
  );
}
