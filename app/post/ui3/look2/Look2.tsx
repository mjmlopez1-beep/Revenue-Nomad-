"use client";

/**
 * The new "Who's looking" (RN_LOOK2; owner, Dec 28, 2026), in place of Looking.tsx: one list of the companies that looked at the member,
 * with the time, the place, the filters and the order they pick, and one company beside it, or on a screen of its own on a phone.
 *
 * Every number is days or companies, worked out from the rows on the page (model.ts), and what is picked is kept in the address.
 * Beside a company is the person to write to there, who may never have looked: nothing here says or hints that they did. The one person it
 * names as a reader opened a private link this member sent them, by the name the member typed (lib/visitors/people.ts).
 * Free sees the same page with no names: the server sends none.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { toTop, useMore, usePlace, usePlaceOf } from "../../../ui/place";
import { Spoken, useToast } from "../../../ui/shared";
import { menuKeys, useLayer } from "../../../ui/layer";
import type { CompanyRecord } from "@/lib/company/record";
import { shortDay } from "@/lib/pipeline";
import { picTitle } from "@/lib/paths/ties";
import type { LookingRow, LookingView } from "@/lib/visitors/read";
import { dayWord, isNews, monthWords, namesUsed, newNames, othersWords, peersWord, seeNames, sizePlace, wayTag } from "@/lib/visitors/words";
import { MoreNames, openPlans } from "../../Billing";
import { useMedia } from "../../hooks";
import { fitsIcp } from "../../model";
import { openEvidence } from "../../evidence/open";
import { addTargets, pipelineAct, UNDO_MS, usePipeline } from "../../pipelineStore";
import { lookOpenedDone, useApp } from "../../shell/pages";
import { useUi } from "../../ui";
import { icpIsBlank } from "@/lib/idealClient";
import { lookView, onLookView, setLookView, takeLookSetup } from "../crystalView";
import { Fits } from "./HomeCard";
import { pipeAddedToast, useCoActs } from "../data";
import { dealOf, dealWord, pastTarget, stepWords } from "../dealState";
import { ui3Action } from "@/lib/ui3";
import { PageShell } from "../frames";
import { Ic } from "../icons";
import { FromVisit } from "../LookNote";
import { setLookCount } from "../lookCount";
import { AskFunction, Back, CLIENT_WORDS, Card, Hidden, Logo, Names, NamesUsed, One, fullWords, ask, isAt, nameOf, personAt, useScreen, useStill, whole } from "../Looking";
import { useNextStep } from "../NextStep";
import { Av, Wait } from "../parts";
import { useDialog } from "../work/parts";
import { SetUp2 } from "./SetUp2";
import { Tick } from "./ExampleList";
import { Alerts, HostTab, LiveHero, LivePage, LiveRowBtn, LiveTop, Told, liveSites, useSite } from "./site/LivePage";
import { ADD_ALL, CHART_FROM, EXTRA_WORDS, ORDERS, ORDER_WORDS, PLACES, PLACE_WORDS, START, TIMES, addable, byOther, chartOf, dayCount, daysOf, dotWords, extrasFor, firstWords, headWords, lastWords, lookCode, lookFrom, noneWords, openedWords, otherWords, ownSeen, readOf, rowsOf, showWords, shownRows, sinceWords, mainRead, timeWords, visitWords, type Extra, type Facts, type Place, type Row, type Show, type Shown } from "./model";
import { titleInLine } from "@/lib/roleWork";
import { pageShort, siteColor } from "./site/model";
import "../looking.css";
import "./look2.css";

/** Rows drawn at first, and added by each Show more. */
const LIST_PAGE = 25;
const LEGEND: Record<Place, string> = { ...PLACE_WORDS, profile: "Revenue Nomad profile" };

export function Look2({ head, open }: { head: ReactNode; /** The address, or a Slack post: this company, its note open, and what the page showed. */ open: { id: string | null; write: boolean; show: string } | null }) {
  const c = useApp();
  const acts = useCoActs();
  const toast = useToast();
  const [view, setView] = useState<LookingView | null>(null);
  const [failed, setFailed] = useState(false);
  const [sel, setSel] = usePlace<string | null>("look.sel", open?.id ?? null, { home: null });
  const [at, setAt] = usePlace<"list" | "setup" | "others">("look.at", "list");
  // Asked for from Home. In an effect, so it is read once however often React starts the page.
  useEffect(() => void (takeLookSetup() && setAt("setup")), []);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(false);
  const code = usePlaceOf<string>("look.show", "", { get: lookView, set: setLookView, on: onLookView });
  const [more, setMore] = useMore("look.more", code, LIST_PAGE);
  // The address's choice, before the first paint.
  useLayoutEffect(() => void (open?.show && setLookView(lookCode(lookFrom(open.show)))), []); // eslint-disable-line react-hooks/exhaustive-deps
  const show = useMemo(() => lookFrom(code), [code]);
  const setShow = (s: Show) => setLookView(lookCode(s));
  const load = useCallback(() => {
    setFailed(false);
    void ask().then((r) => (r.view ? setView(r.view) : setFailed(true)));
  }, []);
  // Read again when what shows by name could have changed: their function, their plan, a company opened in the trial, or one just added to Merlin.
  const opened = useMemo(() => [...(view?.mine ?? []), ...(view?.others ?? [])].filter((r) => r.id && r.shut && c.byId.get(r.id) && !c.byId.get(r.id)!.c.hidden).length > 0, [view, c.byId]);
  const filed = useMemo(() => {
    const sites = new Set((view?.mine ?? []).flatMap((r) => (!r.id && r.website ? [r.website] : [])));
    return sites.size ? [...c.byId.values()].flatMap((i) => (i.domain && sites.has(i.domain) ? [i.domain] : [])).sort().join() : "";
  }, [view, c.byId]);
  useEffect(load, [load, c.me.function, c.me.plan?.name, c.me.plan?.tier, c.me.plan?.lookPlus?.state, opened, filed]);

  const not = useMemo(() => new Set(c.me.ui3Hidden ?? []), [c.me.ui3Hidden]);
  useEffect(() => void (view && (lookOpenedDone(), setLookCount(view.mine.filter((r) => isNews(r) && !(r.id && not.has(r.id))).length))), [view, not]);
  const rows = useMemo(() => (view ? rowsOf(view, not) : []), [view, not]);
  const still = useStill(useMemo(() => [...rows.map((x) => x.key), ...(view?.others ?? []).map((r) => r.key)], [rows, view]));
  const ids = useMemo(() => [...new Set([...rows.map((x) => x.r), ...(view?.others ?? [])].flatMap((r) => (r?.id && !r.shut ? [r.id] : [])))], [rows, view]);
  const step = useNextStep(ids);
  const pipe = usePipeline(true).view;
  const inPipe = useMemo(() => new Set((pipe?.entries ?? []).map((e) => e.company)), [pipe]);
  const facts: Facts = useMemo(
    () => ({
      fits: (r) => { if (c.me.look2?.home) return !!r.fits; const i = r.id ? c.byId.get(r.id) : null; return !!i && fitsIcp(c.me.icp, i.c); },
      warm: (r) => !!r.id && !!wayTag(step.records.get(r.id)),
      known: (r) => !!r.id && inPipe.has(r.id),
    }),
    [c.byId, c.me.icp, step.records, inPipe],
  );
  const shown = useMemo(() => (view ? shownRows(rows, show, view.today, facts) : []), [view, rows, show, facts]);
  // Slack's link names one company, which may have looked before the days picked.
  const [led, setLed] = useState(!open?.id);
  useEffect(() => {
    if (led || !view) return;
    setLed(true);
    if (rows.some((x) => x.r && isAt(x.r, open!.id)) && !shown.some((x) => x.r && isAt(x.r, open!.id))) setLookView(lookCode({ ...START, time: 60 }));
  }, [led, view, rows, shown, open]);
  const [wrote, setWrote] = useState(false);
  useEffect(() => {
    if (wrote || !open?.write || !open.id || !ids.includes(open.id)) return;
    setWrote(true);
    step.go(open.id);
  }, [wrote, open, ids, step]);

  const on = (x: Row) => x.key === sel || (!!x.r && isAt(x.r, sel));
  const picked = shown.find(on) ?? null;
  const row = picked ?? shown[0] ?? null;
  const phone = useMedia("(max-width: 999px)");
  useScreen(at !== "list", () => setAt("list"));
  useScreen(phone && at === "list" && !!picked, () => setSel(null));
  const listAt = useRef(0);
  const alone = phone && !!picked;
  useLayoutEffect(() => void (alone || !listAt.current || (window.scrollTo(0, listAt.current), (listAt.current = 0))), [alone]);
  const go = (to: typeof at) => (setAt(to), toTop());
  const live = useSite(at === "list" ? view : null, load);
  // Back to a tab left open: what was done on another device, or since, is on it.
  const onNew = !!view?.look2?.site;
  useEffect(() => {
    if (!onNew) return;
    const seen = () => document.visibilityState === "visible" && void ask().then((r) => r.view && setView(r.view));
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, [onNew]);
  // A company the live page just saw is in the list at once: the first one takes the place of the companies to send the website to.
  const came = live.v?.rows.filter((r) => r.who === "company").length ?? 0;
  useEffect(() => void (came && load()), [came, load]);

  if (!view)
    return (
      <PageShell template="list">
        <div className="u3-wrap">
          {head}
          {failed ? (
            <div className="lk-none" role="status">
              <h1 className="lk-h1">Your visitors didn&apos;t load.</h1>
              <button type="button" className="m-btn m-btn-primary" onClick={load}>
                Try again
              </button>
            </div>
          ) : (
            <Wait line="Loading your visitors" shape="cards" />
          )}
        </div>
      </PageShell>
    );

  const others = view.others.length ? (
    <button type="button" className="lk-text" onClick={() => go("others")} data-look-others>
      {view.others.length === 1 ? "1 company" : `${view.others.length} companies`} looked at other {peersWord(view.peers)}
    </button>
  ) : null;
  if (at === "others" && view.others.length) return <Others view={view} step={step} set={setView} still={still} back={() => setAt("list")} />;
  if (at !== "setup" && !rows.length && live.site)
    return (
      <PageShell template="list">
        <div className="u3-wrap" data-looking="live" onClickCapture={still}>
          {head}
          <LivePage view={view} set={setView} live={live} find={() => c.openPage("find")} />
          <div className="lk-set l2-under">
            {view.fn ? null : <AskFunction />}
            {others}
            <Hidden rows={view.hidden} set={setView} />
            <button type="button" className="lk-text" onClick={() => go("setup")}>
              Where Merlin looks
            </button>
          </div>
        </div>
      </PageShell>
    );
  if (at === "setup" || !rows.length)
    return (
      <PageShell template="list">
        <div className="u3-wrap" data-looking="setup" onClickCapture={still}>
          {rows.length || (view.look2?.site && liveSites(view).length) ? <Back onClick={() => setAt("list")} /> : head}
          <SetUp2 view={view} set={setView} none={!rows.length} />
          {rows.length ? null : (
            <div className="lk-set">
              {others}
              <Hidden rows={view.hidden} set={setView} />
            </div>
          )}
        </div>
      </PageShell>
    );

  const free = view.plan?.name === "free";
  // The first company on their own website: the page is that company, with no list of one beside it.
  const first = live.site && rows.length === 1 && shown.length === 1 ? shown[0].r : null;
  const extras = extrasFor(view.plan, !icpIsBlank(c.me.icp));
  // The places there is anything to pick between: set up, or looked at before.
  const places = PLACES.filter((p) => rows.some((x) => x.seen.some((e) => e.place === p)) || view.places.some((w) => w.linked && (w.kind === "profile" ? p === "profile" && !!view.look2?.rn : p === "site")));
  const unnamed = shown.filter((x) => x.r?.locked).length;
  const full = !!view.plan && !free && view.plan.used >= view.plan.most && unnamed > 0;
  const since = sinceWords(view.look2?.since ?? null, show, view.today);
  const add = pipe ? addable(shown, inPipe) : [];
  const chart = !phone && shown.reduce((n, x) => n + x.n, 0) >= CHART_FROM;
  const waiting = show.only.includes("warm") && ids.some((id) => !step.records.has(id));
  const longer = !shown.length && !show.place && !show.only.length && show.time < 60 ? TIMES.find((t) => t > show.time && shownRows(rows, { ...show, time: t }, view.today, facts).length > 0) : undefined;

  const addAll = async () => {
    setBusy(true);
    const r = await addTargets(add);
    setBusy(false);
    if (!r.ok) return toast(r.message || "That didn't go through. Try again.", true);
    const deals = r.made ?? [];
    toast(r.message || "Added to your targets.", false, {
      ms: UNDO_MS,
      ...(deals.length ? { action: { label: "Undo", onClick: () => void pipelineAct({ type: "pipeline.remove", id: deals[0], ids: deals }).then((u) => toast(u.message, !u.ok)) } } : {}),
    });
  };
  const notFit = async (r: LookingRow, name: string) => {
    const hide = (off: boolean) => c.act(ui3Action({ ui3Hide: { id: r.id!, on: off } }), { quiet: true });
    if (!(await hide(true)).ok) return;
    setSel(null);
    toast(`${name} is off your lists.`, false, { action: { label: "Undo", onClick: () => void hide(false) } });
  };
  const addBtn = (cls: string) =>
    add.length > 1 ? (
      <button type="button" className={`m-btn ${cls}`} disabled={busy} aria-busy={busy} onClick={() => void addAll()} data-look-addall>
        {add.length === ADD_ALL && shown.length > ADD_ALL ? `Add ${ADD_ALL} to targets` : "Add all to targets"}
      </button>
    ) : null;

  // On their own website: one page for every plan. The plan changes a name, a logo, who to write to, and the words of two buttons.
  if (live.site) {
    const site = live.site;
    const fits = shown.filter((x) => x.r?.fits).length;
    const says = (r: LookingRow) => nameOf(r, r.id ? c.byId.get(r.id) ?? null : null);
    // The month's names are used and more can be had: the way to them is beside that line, and Add all keeps its place.
    const buy = full && (c.me.plan?.lookPlus?.sells || c.me.plan?.lookPlus?.state === "failed") ? <MoreNames plan={c.me.plan} /> : null;
    const p = buy ? <Spoken>{fullWords(view.plan!, c.me.plan, view.today)}</Spoken> : first ? (first.locked ? null : "This is the first company Merlin could name.") : full ? newNames(view.plan!, view.today) : fits ? `${fits === shown.length ? (fits === 1 ? "The company fits" : "All of them fit") : fits === 1 ? "1 of them fits" : `${fits} of them fit`} you.` : null;
    const pro = (words: string) => (
      <button type="button" className="m-btn m-btn-primary" onClick={() => openPlans("looking")}>
        {words}
      </button>
    );
    const main = free && unnamed ? pro(seeNames(unnamed)) : first?.id && !first.locked ? (
      <button type="button" className="m-btn m-btn-primary" onClick={() => c.openCompany(first.id!)}>
        See the company
      </button>
    ) : addBtn(buy ? "m-btn-secondary" : "m-btn-primary");
    return (
      <PageShell template="list">
        <div className={`u3-wrap lk l2 sl-list${picked && !first ? " picked" : ""}`} data-looking="list" data-look2 data-look-live onClickCapture={still}>
          <div className="lk-top">
            {head}
            <div className="sl-page">
              <LiveHero tab={<HostTab host={site.website!} />} h={waiting ? "Finding your warm paths" : first ? firstWords(first, says(first)) : shown.length ? headWords(shown) : noneWords(show)} p={p} more={buy}>
                {main}
              </LiveHero>
              <Told site={site} set={setView} />
              <LiveTop sites={live.sites} id={site.id} pick={live.setPick} v={live.v} failed={live.failed} again={live.again} open={(key) => (setSel(key), !first && document.querySelector("[data-looking-one]")?.scrollIntoView({ block: "nearest" }))} />
            </div>
          </div>
          <div className={`sl-row sl-cos${first ? " one" : ""}`}>
            {first ? null : (
              <div className="lk-list">
                <section className="sl-c sl-rows" aria-label="Companies that looked at you">
                  {shown.length ? (
                    <ul>
                      {shown.slice(0, more).map((x) => (
                        <li key={x.key}>
                          <LiveRowBtn x={x} name={rowName(x, x.r?.id ? c.byId.get(x.r.id) ?? null : null)} today={view.today} on={x === row} logo={<Tile x={x} s={44} />} onClick={() => ((listAt.current = phone ? window.scrollY : 0), setSel(x.key), phone && toTop())} />
                        </li>
                      ))}
                    </ul>
                  ) : longer ? (
                    <button type="button" className="m-btn m-btn-primary" onClick={() => setShow({ ...show, time: longer })}>
                      Show {longer} days
                    </button>
                  ) : null}
                  {shown.length > more ? (
                    <button type="button" className="m-btn m-btn-secondary" onClick={() => setMore(more + LIST_PAGE)}>
                      Show more
                    </button>
                  ) : null}
                  <button type="button" className="sl-q" aria-haspopup="dialog" onClick={() => setSheet(true)} data-look-choose>
                    Choose what to show{picks(show) ? ` · ${picks(show)}` : ""}
                  </button>
                </section>
              </div>
            )}
            <div className="lk-one">
              <div className="lk-phone">
                <Back onClick={() => setSel(null)} />
              </div>
              {row ? (
                <Panel
                  key={row.key}
                  x={row}
                  plan={view.plan}
                  live={first ? "wide" : "side"}
                  rec={row.r?.id ? step.records.get(row.r.id) ?? null : null}
                  today={view.today}
                  go={step.go}
                  hold={() => setSel(row.key)}
                  notFit={notFit}
                  set={(v) => (setView(v), setSel(null))}
                  adding={!!row.r?.id && acts.busy === row.r.id}
                  add={(id, draft) => void acts.addPipe(id).then((y) => pipeAddedToast(toast, y, { id, openCompany: c.openCompany, draft, behind: true }))}
                />
              ) : null}
            </div>
          </div>
          <div className="lk-list lk-set l2-under">
            {!first && view.look2!.site!.slack.state === "on" ? null : <Alerts view={view} set={setView} />}
            {view.fn ? null : <AskFunction />}
            {shown.length && view.plan && !free && !full && view.plan.used ? (
              <p className="l2-used">
                {namesUsed(view.plan)} used in {monthWords(view.today).month}
              </p>
            ) : null}
            {others}
            <Hidden rows={view.hidden} set={setView} />
            <button type="button" className="lk-text" onClick={() => go("setup")}>
              Where Merlin looks
            </button>
          </div>
        </div>
        {sheet ? <ShowSheet show={show} places={places} extras={extras} count={(s) => showWords(shownRows(rows, s, view.today, facts))} onClose={() => setSheet(false)} pick={(s) => (setSheet(false), setShow(s))} /> : null}
        <FromVisit.Provider value>{step.sheet}</FromVisit.Provider>
      </PageShell>
    );
  }

  return (
    <PageShell template="list">
      <div className={`u3-wrap lk l2${picked ? " picked" : ""}`} data-looking="list" data-look2 onClickCapture={still}>
        <div className="lk-top">
          {head}
          <h1 className="lk-h1" aria-live="polite">
            {waiting ? "Finding your warm paths" : shown.length ? headWords(shown).replace(/(\d) /g, "$1\u00a0") : noneWords(show)}
          </h1>
          {since ? <p className="lk-line" data-look-since>{since}</p> : null}
          {full || (free && unnamed) ? <Names plan={view.plan!} today={view.today} full={full} unnamed={unnamed} /> : null}
          <div className="l2-bar" role="group" aria-label="Choose what to show">
            <span className="l2-wide">
              <Pick label="Time" cls="time" value={show.time} items={TIMES.map((t) => [t, timeWords(t)] as const)} pick={(time) => setShow({ ...show, time })} />
              {places.length > 1 ? <Pick label="Place" cls={show.place ? "on" : ""} value={show.place ?? ""} items={[["", "All places"] as const, ...places.map((p) => [p, LEGEND[p]] as const)]} pick={(p) => setShow({ ...show, place: (p || null) as Place | null })} /> : null}
              {extras.map((x) => (
                <button key={x} type="button" className="l2-chip" aria-pressed={show.only.includes(x)} onClick={() => setShow({ ...show, only: flip(show.only, x) })}>
                  {EXTRA_WORDS[x]}
                </button>
              ))}
              <i className="l2-push" />
              <Pick label="Order" cls="" value={show.order} items={ORDERS.map((o) => [o, ORDER_WORDS[o]] as const)} pick={(order) => setShow({ ...show, order })} />
              {addBtn("m-btn-primary l2-all")}
            </span>
            <span className="l2-phone">
              <button type="button" className="l2-pick time" aria-haspopup="dialog" onClick={() => setSheet(true)}>
                {timeWords(show.time)}
                <Ic n="down" />
              </button>
              <button type="button" className={`l2-pick${picks(show) ? " on" : ""}`} aria-haspopup="dialog" onClick={() => setSheet(true)}>
                Filter{picks(show) ? `\u00a0· ${picks(show)}` : ""}
                <Ic n="down" />
              </button>
            </span>
          </div>
          {shown.length ? (
            <ul className="l2-legend" aria-label="What the colors mean">
              {PLACES.filter((p) => shown.some((x) => ownSeen(x.seen).some((e) => e.place === p))).map((p) => (
                <li key={p}>
                  <i className={`l2-c ${p}`} aria-hidden />
                  {phone ? PLACE_WORDS[p] : LEGEND[p]}
                </li>
              ))}
            </ul>
          ) : null}
          {chart ? <Chart rows={shown} show={show} today={view.today} /> : null}
        </div>
        {!shown.length ? (
          <div className="lk-none l2-none">
            {longer ? (
              <button type="button" className="m-btn m-btn-primary" onClick={() => setShow({ ...show, time: longer })}>
                Show {longer} days
              </button>
            ) : null}
            {show.place || show.only.length ? (
              <button type="button" className="m-btn m-btn-primary" onClick={() => setShow({ ...START, time: show.time })}>
                Clear filters
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="lk-cols">
          <div className="lk-list">
            {shown.length ? (
              <ul className="l2-rows">
                {shown.slice(0, more).map((x) => (
                  <li key={x.key}>
                    <RowBtn x={x} show={show} today={view.today} on={x === row} logo={(s) => <Tile x={x} s={s} />} onClick={() => ((listAt.current = phone ? window.scrollY : 0), setSel(x.key), phone && toTop())} />
                  </li>
                ))}
              </ul>
            ) : null}
            {shown.length > more ? (
              <button type="button" className="m-btn m-btn-secondary l2-more" onClick={() => setMore(more + LIST_PAGE)}>
                Show more
              </button>
            ) : null}
            <div className="l2-phone">{addBtn("m-btn-secondary l2-more")}</div>
            {shown.length > 1 ? <Reads rows={shown} /> : null}
            {view.fn ? null : <AskFunction />}
            {shown.length && view.plan && !free && !full && view.plan.used ? (
              <p className="l2-used">
                {namesUsed(view.plan)} used in {monthWords(view.today).month}
              </p>
            ) : null}
            {others}
            <Hidden rows={view.hidden} set={setView} />
            <button type="button" className={`lk-text${shown.length ? "" : " l2-left"}`} onClick={() => go("setup")}>
              Where Merlin looks
            </button>
          </div>
          <div className="lk-one">
            <div className="lk-phone">
              <Back onClick={() => setSel(null)} />
            </div>
            {row ? (
              <Panel
                key={row.key}
                x={row}
                plan={view.plan}
                rec={row.r?.id ? step.records.get(row.r.id) ?? null : null}
                today={view.today}
                go={step.go}
                hold={() => setSel(row.key)}
                notFit={notFit}
                set={(v) => (setView(v), setSel(null))}
                adding={!!row.r?.id && acts.busy === row.r.id}
                add={(id, draft) => void acts.addPipe(id).then((y) => pipeAddedToast(toast, y, { id, openCompany: c.openCompany, draft, behind: true }))}
              />
            ) : null}
          </div>
        </div>
      </div>
      {sheet ? <ShowSheet show={show} places={places} extras={extras} count={(s) => showWords(shownRows(rows, s, view.today, facts))} onClose={() => setSheet(false)} pick={(s) => (setSheet(false), setShow(s))} /> : null}
      <FromVisit.Provider value>{step.sheet}</FromVisit.Provider>
    </PageShell>
  );
}
const flip = (xs: readonly Extra[], x: Extra): Extra[] => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);
/** How many choices beside the time are not as they start. */
const picks = (s: Show): number => (s.place ? 1 : 0) + s.only.length + (s.order === START.order ? 0 : 1);

/* ---------- the controls ---------- */

/** One choice of several behind a button: a menu, with the arrow keys, Escape and a check on the one picked. */
function Pick<T extends string | number>({ label, value, items, pick, cls }: { label: string; value: T; items: readonly (readonly [T, string])[]; pick: (v: T) => void; cls: string }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const now = items.find(([v]) => v === value) ?? items[0];
  return (
    <span className="l2-pickbox">
      <button ref={btn} type="button" className={`l2-pick ${cls}`} aria-haspopup="menu" aria-expanded={open} aria-label={`${label}: ${now[1]}`} onClick={() => setOpen(!open)}>
        {now[1]}
        <Ic n="down" />
      </button>
      {open ? <PickMenu label={label} value={value} items={items} btn={btn} close={() => setOpen(false)} pick={pick} /> : null}
    </span>
  );
}
function PickMenu<T extends string | number>({ label, value, items, btn, close, pick }: { label: string; value: T; items: readonly (readonly [T, string])[]; btn: React.RefObject<HTMLButtonElement | null>; close: () => void; pick: (v: T) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayer(ref, { onEscape: close, tab: "close", first: (root) => root.querySelector<HTMLElement>('[aria-checked="true"]'), restore: () => btn.current });
  const shut = useRef(close);
  shut.current = close;
  useEffect(() => {
    const down = (e: globalThis.MouseEvent) => void (ref.current?.contains(e.target as Node) || btn.current?.contains(e.target as Node) || shut.current());
    document.addEventListener("mousedown", down);
    return () => document.removeEventListener("mousedown", down);
  }, [btn]);
  return (
    <div ref={ref} className="l2-menu" role="menu" aria-label={label} onKeyDown={menuKeys}>
      {items.map(([v, t]) => (
        <button key={String(v)} type="button" role="menuitemradio" aria-checked={v === value} onClick={() => (close(), pick(v))}>
          {t}
          {v === value ? <Ic n="check" /> : null}
        </button>
      ))}
    </div>
  );
}
/** On a phone, everything there is to pick, on one sheet. Nothing changes until its button, which says how many will show. */
function ShowSheet({ show, places, extras, count, onClose, pick }: { show: Show; places: readonly Place[]; extras: readonly Extra[]; count: (s: Show) => string; onClose: () => void; pick: (s: Show) => void }) {
  const [s, setS] = useState(show);
  const ref = useDialog(onClose);
  const group = (name: string, items: readonly { t: string; on: boolean; go: () => void }[]) => (
    <div className="l2-g" role="group" aria-label={name}>
      <b>{name}</b>
      <div>
        {items.map((x) => (
          <button key={x.t} type="button" className="l2-chip" aria-pressed={x.on} onClick={x.go}>
            {x.t}
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <div className="m-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="m-sheet l2-sheet" role="dialog" aria-modal="true" aria-labelledby="l2-sheet-h" data-look-sheet>
        <div className="l2-sh">
          <h2 className="m-h3" id="l2-sheet-h">
            Choose what to show
          </h2>
          <button type="button" className="m-iconbtn plain" aria-label="Close" onClick={onClose}>
            <Ic n="x" />
          </button>
        </div>
        {group("Time", TIMES.map((t) => ({ t: `${t} days`, on: s.time === t, go: () => setS({ ...s, time: t }) })))}
        {places.length > 1 ? group("Place", [{ t: "All", on: !s.place, go: () => setS({ ...s, place: null }) }, ...places.map((p) => ({ t: PLACE_WORDS[p], on: s.place === p, go: () => setS({ ...s, place: p }) }))]) : null}
        {extras.length ? group("Company", extras.map((x) => ({ t: EXTRA_WORDS[x], on: s.only.includes(x), go: () => setS({ ...s, only: flip(s.only, x) }) }))) : null}
        {group("Order", ORDERS.map((o) => ({ t: ORDER_WORDS[o], on: s.order === o, go: () => setS({ ...s, order: o }) })))}
        <button type="button" className="m-btn m-btn-primary l2-go" onClick={() => pick(s)}>
          <span aria-live="polite">{count(s)}</span>
        </button>
      </div>
    </div>
  );
}

/* ---------- the list ---------- */

const rowName = (x: Row, i: Parameters<typeof nameOf>[1]): string => (x.r ? nameOf(x.r, i) : byOther(x) ? otherWords(x.seen[0].who!.name) : (x.people[0].company ?? x.people[0].name));
/** The company's logo; a company the member typed, by its letters; a person alone, by theirs. */
function Tile({ x, s }: { x: Row; s: number }) {
  const c = useApp();
  if (x.r) return <Logo r={x.r} i={x.r.id ? c.byId.get(x.r.id) ?? null : null} s={s} />;
  const p = x.people[0];
  if (byOther(x)) return <Av name="Someone" s={s} hid />;
  if (!p.company) return <Av name={p.name} s={s} />;
  const typed = { id: null, name: p.company, website: null, locked: false } as unknown as LookingRow;
  return <Logo r={typed} i={null} s={s} />;
}
function RowBtn({ x, show, today, on, logo, onClick }: { x: Shown; show: Show; today: string; on: boolean; logo: (s: number) => ReactNode; onClick: () => void }) {
  const c = useApp();
  const name = rowName(x, x.r?.id ? c.byId.get(x.r.id) ?? null : null);
  const sub = x.r?.locked ? sizePlace(x.r.about) : null;
  return (
    <button type="button" className={`l2-row${on ? " on" : ""}`} aria-current={on || undefined} onClick={onClick} data-looking-row>
      {logo(46)}
      <span className="l2-t">
        <b>
          {name}
          {x.r?.client ? <> <i className="l2-client">{CLIENT_WORDS[x.r.client]}</i></> : null}
        </b>
        <small>{sub ? `${sub} · ${lastWords(x)}` : lastWords(x)}</small>
        {c.me.look2?.home && x.r?.fits ? <Fits /> : null}
      </span>
      <Dots x={x} show={show} today={today} />
      <span className="l2-n">
        {x.n}
        <span> {x.n === 1 ? "day" : "days"}</span>
      </span>
      <span className="sr-only">{dotWords(ownSeen(x.seen))}</span>
    </button>
  );
}
/** A square a day and place, the oldest at the left. Two places on one day sit one over the other. */
function Dots({ x, show, today }: { x: Shown; show: Show; today: string }) {
  const days = daysOf(show.time, today);
  const seen = ownSeen(x.seen);
  return (
    <span className={`l2-dots t${show.time}`} aria-hidden>
      {days.flatMap((d, i) => {
        const at = PLACES.filter((p) => seen.some((e) => e.day === d && e.place === p));
        return at.map((p, k) => <i key={d + p} className={`l2-c ${p}`} style={{ left: `${((i + 0.5) / days.length) * 100}%`, top: `calc(50% + ${(k - (at.length - 1) / 2) * 11}px)` }} />);
      })}
    </span>
  );
}
/** Companies by day, by the place they looked at. On a computer only, and only once there is enough to see. */
function Chart({ rows, show, today }: { rows: readonly Shown[]; show: Show; today: string }) {
  const days = chartOf(rows, show.time, today);
  const sum = (d: (typeof days)[number]) => d.n.site + d.n.profile + d.n.case;
  const top = Math.max(2, ...days.map(sum));
  const max = top + (top % 2);
  const every = show.time > 30 ? 7 : show.time > 14 ? 3 : 1;
  const best = days.reduce((a, b) => (b.rows > a.rows ? b : a));
  return (
    <figure className="l2-chart" role="img" aria-label={`Companies by day, ${timeWords(show.time).toLowerCase()}. The most on one day: ${best.rows}, on ${shortDay(best.day)}.`} data-look-chart>
      <div className="l2-grid" aria-hidden>
        {[max, max / 2, 0].map((n) => (
          <span key={n}>{n}</span>
        ))}
      </div>
      <div className="l2-bars" aria-hidden>
        {days.map((d, i) => (
          <span key={d.day} title={sum(d) ? `${dayWord(d.day, today)}: ${PLACES.filter((p) => d.n[p]).map((p) => `${LEGEND[p]} ${d.n[p]}`).join(", ")}` : undefined}>
            <i>
              {PLACES.map((p) => (d.n[p] ? <b key={p} className={`l2-c ${p}`} style={{ height: `${(d.n[p] / max) * 100}%` }} /> : null))}
            </i>
            <small className={d.day === today ? "now" : undefined}>{d.day === today ? "Today" : (days.length - 1 - i) % every ? "" : i < every || d.day.endsWith("-01") || every > 1 ? shortDay(d.day) : String(Number(d.day.slice(8)))}</small>
          </span>
        ))}
      </div>
    </figure>
  );
}
/** What they looked at, by how many looked. */
function Reads({ rows }: { rows: readonly Shown[] }) {
  const xs = readOf(rows).slice(0, 6);
  const all = rows.every((x) => x.r || (x.people[0].company && !byOther(x)));
  return (
    <section className="l2-reads" aria-labelledby="l2-reads-h" data-look-reads>
      <h2 id="l2-reads-h">What they looked at</h2>
      <ul>
        {xs.map((x) => (
          <li key={x.place + x.what}>
            <span>{x.what}</span>
            <i aria-hidden>
              <i className={`l2-c ${x.place}`} style={{ width: `${(x.n / xs[0].n) * 100}%` }} />
            </i>
            <small>{all ? (x.n === 1 ? "1 company" : `${x.n} companies`) : `${x.n} looked`}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- one company ---------- */

/** What it looked at in the days picked, the last three to start with: the way in and its button stay in sight. */
const SEEN = 3;
const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
function Panel({ x, plan, rec, live, today, go, hold, notFit, set, add, adding }: { x: Shown; plan: LookingView["plan"]; rec: CompanyRecord | null; /** On the live page of their own website: the same card on every plan, across the page for the first company. */ live?: "side" | "wide"; today: string; go: (id: string) => void; hold: () => void; notFit: (r: LookingRow, name: string) => Promise<void>; set: (v: LookingView) => void; add: (id: string, draft: () => void) => void; adding: boolean }) {
  const c = useApp();
  const ui = useUi();
  const toast = useToast();
  const pipe = usePipeline(false).view;
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const r = x.r;
  const i = r?.id ? c.byId.get(r.id) ?? null : null;
  const name = rowName(x, i);
  const shut = !!plan && !!r?.locked;
  const deal = r?.id ? dealOf(pipe?.entries, r.id) : null;
  const line = r ? sizePlace(r.about) : x.people[0].company && !byOther(x) ? [...new Set(x.seen.flatMap((e) => (e.who && !e.who.other ? [e.who.name] : [])))].join(", ") : null;
  const why = r ? (r.locked ? (r.about.hiring ? `This company is hiring a ${titleInLine(r.about.hiring)}.` : null) : (rec?.reason?.line ?? null)) : null;
  const write = x.people.find((p) => p.write);
  const read = mainRead(x);
  const wrong = async () => {
    setBusy(true);
    const y = await ask({ op: "wrong", website: r!.website });
    setBusy(false);
    if (!y.view) return toast(y.error!, true);
    set(y.view);
    const ref = y.view.hidden.find((h) => h.website === r!.website)?.ref;
    const action = { label: "Undo", onClick: () => void ask({ op: "right", ref }).then((z) => (z.view ? set(z.view) : toast(z.error!, true, { action }))) };
    toast(`${name} is hidden.`, false, { action });
  };
  if (live)
    return (
      <article className={`lk-detail l2-panel sl-c sl-co ${live}`} data-looking-one data-live-card>
        <div>
      <div className="lk-who">
        <Tile x={x} s={56} />
        <div>
          <h2>{whole(name)}</h2>
          {line ? <small>{line}</small> : null}
          {live === "wide" && c.me.look2?.home && r?.fits ? (
            <span className="sl-fits">
              <Tick /> Fits you
            </span>
          ) : null}
          {r?.client ? (
            <span className="lk-tags">
              <i className="client">{CLIENT_WORDS[r.client]}</i>
            </span>
          ) : null}
        </div>
      </div>
          {why ? (
            <>
              <small className="sl-k">Why now</small>
              <h3>{why}</h3>
            </>
          ) : null}
        </div>
        <div>
          <small className="sl-k">Looked at</small>
          {read ? <h3 data-look-read>{`Someone at ${r!.locked ? "this company" : name} ${lower(visitWords(read))}.`}</h3> : null}
      <ul className="l2-seen" aria-label={`What they looked at, ${dayCount(x.n)}`}>
        {(all ? x.seen : x.seen.slice(0, SEEN)).map((e, n) => (
          <li key={n}>
            <i className={`l2-c ${e.place}`} style={e.place === "site" ? { background: siteColor(e.what) } : undefined} aria-hidden />
            <span>
              {e.who ? openedWords(e.who, e.what) : (e.read ?? (e.place === "site" ? pageShort(e.what) : e.what))}
              {e.who?.forwarded ? <small>{e.who.forwarded}</small> : null}
            </span>
            <time dateTime={e.day}>{dayWord(e.day, today)}</time>
          </li>
        ))}
      </ul>
      {x.seen.length > SEEN && !all ? (
        <button type="button" className="lk-text" onClick={() => setAll(true)}>
          Show all {x.seen.length}
        </button>
      ) : null}
        </div>
        <div>
          {shut ? (
            r!.opens?.person ? (
              <div data-live-who>
                <small className="sl-k">Best person to write to</small>
                {/* A bar and nothing else: who it is never leaves the server (lib/visitors/about.ts). */}
                <i className="sl-blur" role="img" aria-label="Hidden name" />
              </div>
            ) : null
          ) : r && !r.locked && !r.client ? (
            <LiveWay rec={rec} deal={deal} />
          ) : null}
          {shut ? (
            plan!.name === "free" ? (
              <button type="button" className="m-btn m-btn-primary" onClick={() => openPlans("looking")}>
                {seeNames(1)}
              </button>
            ) : (
              <NamesUsed plan={plan!} today={today} />
            )
          ) : !r ? (
        write ? (
          <a className="m-btn m-btn-primary" href={write.write!}>
            Write to {write.name.trim().split(/\s+/)[0]}
          </a>
        ) : (
          <button type="button" className="m-btn m-btn-primary" onClick={() => openEvidence(c)}>
            See the link
          </button>
        )
      ) : r.locked || r.client || r.shut ? (
        r.id ? (
          <button type="button" className={`m-btn ${r.shut ? "m-btn-primary" : "m-btn-secondary"}`} onClick={() => c.openCompany(r.id!)}>
            Open the company
          </button>
        ) : null
      ) : r.id ? (
        <>
          <button type="button" className="m-btn m-btn-primary" onClick={() => (mainOpens(rec, deal) ? c.openCompany(r.id!) : go(r.id!))} data-look-main>
            {mainOpens(rec, deal) ? "Open the company" : stepWords(rec, deal) ?? "Write a note"}
          </button>
          {deal ? (
            <p className="lk-in">{dealWord(deal)}</p>
          ) : (
            <button type="button" className="m-btn m-btn-secondary" disabled={adding} aria-busy={adding} onClick={() => add(r.id!, () => go(r.id!))}>
              Add to targets
            </button>
          )}
        </>
      ) : (
        <button type="button" className="m-btn m-btn-primary" onClick={() => (hold(), ui.openAdd({ query: r.website ?? "", mode: "company" }))}>
          Add this company
        </button>
      )}
      {r && write ? (
        <a className="lk-text l2-write" href={write.write!}>
          Write to {write.name.trim().split(/\s+/)[0]}
        </a>
      ) : null}
      {r && !r.locked && (r.website || (r.id && !r.client)) ? (
        <div className="l2-no">
          {r.id && !r.client ? (
            <button type="button" onClick={() => void notFit(r, name)}>
              Not a fit
            </button>
          ) : null}
          {r.website ? (
            <button type="button" disabled={busy} onClick={() => void wrong()}>
              Wrong company
            </button>
          ) : null}
        </div>
      ) : null}
        </div>
      </article>
    );
  return (
    <article className="lk-detail l2-panel" data-looking-one>
      <div className="lk-who">
        <Tile x={x} s={56} />
        <div>
          <h2>{whole(name)}</h2>
          {line ? <small>{line}</small> : null}
          {c.me.look2?.home && r?.fits ? <Fits /> : null}
          {r?.client ? (
            <span className="lk-tags">
              <i className="client">{CLIENT_WORDS[r.client]}</i>
            </span>
          ) : null}
        </div>
      </div>
      {why ? (
        <>
          <span className="lk-tab">Why now</span>
          <h3>{why}</h3>
        </>
      ) : null}
      {read ? (
        <>
          <span className="lk-tab gold">What they read</span>
          <h3 data-look-read>{`Someone at ${r!.locked ? "this company" : name} ${lower(visitWords(read))}.`}</h3>
        </>
      ) : null}
      <ul className="l2-seen" aria-label={`What they looked at, ${dayCount(x.n)}`}>
        {(all ? x.seen : x.seen.slice(0, SEEN)).map((e, n) => (
          <li key={n}>
            <i className={`l2-c ${e.place}`} aria-hidden />
            <span>
              {e.who ? openedWords(e.who, e.what) : (e.read ?? e.what)}
              {e.who?.forwarded ? <small>{e.who.forwarded}</small> : null}
            </span>
            <time dateTime={e.day}>{dayWord(e.day, today)}</time>
          </li>
        ))}
      </ul>
      {x.seen.length > SEEN && !all ? (
        <button type="button" className="lk-text" onClick={() => setAll(true)}>
          Show all {x.seen.length}
        </button>
      ) : null}
      {r && !r.locked && !r.client ? <WayIn rec={rec} deal={deal} /> : null}
      {shut ? (
        <>
          <ul className="lk-blur" aria-hidden>
            {["Company", r!.opens?.person ? "Who to write to" : null, r!.opens?.way ? "Your way in" : null].filter((t): t is string => !!t).map((t, n) => (
              <li key={t}>
                {t}
                <i style={{ width: [148, 112, 128][n] }} />
              </li>
            ))}
          </ul>
          {plan!.name === "free" ? (
            <button type="button" className={"m-btn m-btn-primary"} onClick={() => openPlans("looking")}>
              {seeNames(1)}
            </button>
          ) : (
            <NamesUsed plan={plan!} today={today} />
          )}
        </>
      ) : !r ? (
        write ? (
          <a className="m-btn m-btn-primary" href={write.write!}>
            Write to {write.name.trim().split(/\s+/)[0]}
          </a>
        ) : (
          <button type="button" className="m-btn m-btn-primary" onClick={() => openEvidence(c)}>
            See the link
          </button>
        )
      ) : r.locked || r.client || r.shut ? (
        r.id ? (
          <button type="button" className={`m-btn ${r.shut ? "m-btn-primary" : "m-btn-secondary"}`} onClick={() => c.openCompany(r.id!)}>
            Open the company
          </button>
        ) : null
      ) : r.id ? (
        <>
          <button type="button" className="m-btn m-btn-primary" onClick={() => (mainOpens(rec, deal) ? c.openCompany(r.id!) : go(r.id!))} data-look-main>
            {mainOpens(rec, deal) ? "Open the company" : stepWords(rec, deal) ?? "Write a note"}
          </button>
          {deal ? (
            <p className="lk-in">{dealWord(deal)}</p>
          ) : (
            <button type="button" className="m-btn m-btn-secondary" disabled={adding} aria-busy={adding} onClick={() => add(r.id!, () => go(r.id!))}>
              Add to targets
            </button>
          )}
        </>
      ) : (
        <button type="button" className="m-btn m-btn-primary" onClick={() => (hold(), ui.openAdd({ query: r.website ?? "", mode: "company" }))}>
          Add this company
        </button>
      )}
      {r && write ? (
        <a className="lk-text l2-write" href={write.write!}>
          Write to {write.name.trim().split(/\s+/)[0]}
        </a>
      ) : null}
      {r && !r.locked && (r.website || (r.id && !r.client)) ? (
        <div className="l2-no">
          {r.id && !r.client ? (
            <button type="button" onClick={() => void notFit(r, name)}>
              Not a fit
            </button>
          ) : null}
          {r.website ? (
            <button type="button" disabled={busy} onClick={() => void wrong()}>
              Wrong company
            </button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
/** Nobody to ask and nobody to write to is on file: the company's page is the next step. */
export const mainOpens = (rec: Pick<CompanyRecord, "wayIn"> | null, deal: Parameters<typeof pastTarget>[0]): boolean => !pastTarget(deal) && !!rec && (rec.wayIn.kind === "find" || rec.wayIn.kind === "locked");

/** The same on the live page: one label, who, and their title. Someone never in touch is a connection, never someone who can introduce them (lib/paths/ties.ts). */
function LiveWay({ rec, deal }: { rec: CompanyRecord | null; deal: Parameters<typeof personAt>[1] }) {
  const past = pastTarget(deal);
  const w = rec?.wayIn;
  const tag = past ? null : wayTag(rec);
  const node = tag && w ? (w.kind === "intro" ? w.nodes[1] : w.nodes[w.nodes.length - 1]) : null;
  const other = personAt(rec, deal);
  const who = node ?? other;
  if (!who) return null;
  const label = tag ? (tag.startsWith("You're connected") || w!.linked ? "You're connected with" : tag.startsWith("You know") ? "You know" : INTRO) : other!.is === "Who decides there" ? "Best person to write to" : past ? other!.is : INTRO;
  return (
    <div data-live-who>
      <small className="sl-k">{label}</small>
      <b className="sl-person">{who.label}</b>
      {who.sub ? <small>{who.sub.split(" · ")[0]}</small> : null}
    </div>
  );
}
const INTRO = "Who can introduce you";
/** The way in the company's one record names: the path when someone can open the door, else who decides there. Never who visited. */
function WayIn({ rec, deal }: { rec: CompanyRecord | null; deal: Parameters<typeof personAt>[1] }) {
  const w = rec?.wayIn;
  const past = pastTarget(deal);
  if (!past && w && wayTag(rec) && w.nodes.length > 1)
    return (
      <>
        <span className="lk-tab gold">Warm path</span>
        <h3>{w.head}</h3>
        <ol className="l2-chain" aria-label="Your way in">
          {w.nodes.map((n, k) => (
            <li key={k}>
              <Av name={n.role === "you" ? "You" : n.label} s={42} hid={n.role !== "you" && /^(Who decides|Their )/.test(n.label)} />
              <b>{n.role === "you" ? "You" : n.label}</b>
              {n.sub ? <small>{picTitle(n.sub)}</small> : null}
            </li>
          ))}
        </ol>
      </>
    );
  const who = personAt(rec, deal);
  if (!who) return null;
  return (
    <>
      <span className="lk-tab gold">{who.is}</span>
      <div className="lk-person">
        <Av name={who.label} s={42} hid={/^Their /.test(who.label)} />
        <div>
          <b>{who.label}</b>
          {who.sub ? <small>{who.sub.split(" · ")[0]}</small> : null}
        </div>
      </div>
    </>
  );
}

/* ---------- at other fractionals ---------- */

/** The companies that looked at others of their function: a list of its own, one tap from the page. */
function Others({ view, step, set, still, back }: { view: LookingView; step: ReturnType<typeof useNextStep>; set: (v: LookingView) => void; still: ReturnType<typeof useStill>; back: () => void }) {
  const c = useApp();
  const [sel, setSel] = usePlace<string | null>("look.other", null);
  const phone = useMedia("(max-width: 999px)");
  const picked = view.others.find((r) => r.key === sel) ?? null;
  const row = picked ?? view.others[0];
  useScreen(phone && !!picked, () => setSel(null));
  const rec = (r: LookingRow) => (r.id ? step.records.get(r.id) ?? null : null);
  const unnamed = view.others.filter((r) => r.locked).length;
  return (
    <PageShell template="list">
      <div className={`u3-wrap lk${picked ? " picked" : ""}`} data-looking="others" onClickCapture={still}>
        <div className="lk-top">
          <Back onClick={back} />
          <h1 className="lk-h1">{othersWords(view.others.length, view.peers)}</h1>
          {view.plan?.name === "free" ? <Names plan={view.plan} today={view.today} full={false} unnamed={unnamed} /> : null}
        </div>
        <div className="lk-cols">
          <ul className="lk-cards lk-list">
            {view.others.map((r) => (
              <li key={r.key}>
                <Card r={r} i={r.id ? c.byId.get(r.id) ?? null : null} rec={rec(r)} today={view.today} on={r === row} onClick={() => setSel(r.key)} />
              </li>
            ))}
          </ul>
          <div className="lk-one">
            <div className="lk-phone">
              <Back onClick={() => setSel(null)} />
            </div>
            <One key={row.key} plan={view.plan} r={row} rec={rec(row)} today={view.today} fn={view.peers} go={step.go} hold={() => setSel(row.key)} set={(v) => (set(v), setSel(null))} />
          </div>
        </div>
      </div>
      <FromVisit.Provider value>{step.sheet}</FromVisit.Provider>
    </PageShell>
  );
}
