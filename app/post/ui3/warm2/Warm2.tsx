"use client";

/**
 * Warm Paths (RN_WARM2): who to go after now, and the first step with the person who can get the member in. The answers come
 * from lib/paths/warm2.ts; the words and which step fits whom from lib/paths/warm2Core.ts. Views:
 *   home     the companies to go after now, one search box, List or Map, one ask for a missing source, More ways to look
 *   person   who they can help with, and the first step with them
 *   co       every way into one company, warmest first
 *   nobody   a company nobody the member knows is at
 *   list     one row of More ways to look, whole
 *   plan     the step-by-step plan (network/Ways.tsx), as before
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import onDemand from "../../onDemand";
import {
  REL_WORDS, W2_PAGE, addedHead, companyHead, coSay, factOf, homeHead, knownLine, knowsThere, meetLine, nobodyHead, personHead, personLead, plural, statusOf, stepOf, waitingLine, wayStep, waysHead, waysTitle,
  type Rel, type W2Added, type W2Card, type W2Co, type W2Company, type W2Help, type W2Home, type W2List, type W2Meet, type W2Person, type W2Row, type W2Way, type W2Who,
  lookedLine,
} from "@/lib/paths/warm2Core";
import { warmNow } from "../../growStore";
import { LOCKED_WAYS_WHY } from "@/lib/paths/types";
import { Avatar } from "../../../ui/Avatar";
import { BrandLogo } from "../../../ui/BrandLogo";
import { goBack, openHere, toTop, usePlace } from "../../../ui/place";
import { useToast } from "../../../ui/shared";
import { SiteAsk } from "../../../ui/SiteAsk";
import { sharedName, siteSay } from "@/lib/clientNames";
import { startGoogle } from "../../network/googleStart";
import { WAY_EVENT, useWayIn } from "../../network/useWays";
import { TeamSheet } from "../../PeerSheets";
import { setPeopleStart } from "../../people/start";
import { HowThis } from "../../HowThis";
import { takeOpenedGrow, useApp } from "../../shell/pages";
import { Failed } from "../../states";
import { AskSheet, LockedWays } from "../Warm";
import { markRoute } from "../askRoute";
import { WARM_MAP, takeWarmFocus, warmMapDone, warmMapOwed, warmSeeOwed, useCoActs, type WarmSee } from "../data";
import { PageHead, PageShell } from "../frames";
import { useUi3Head } from "../head";
import { Ic } from "../icons";
import { Av, Wait } from "../parts";
import { CoCard, Face, Fan, Logo, Search, type Act, type FanNode } from "./bits";
import { staleW2, useW2 } from "./data";
import { DeeperCard, FoundCard, KeepSheet } from "./Deeper";
import { MapView, type Fresh } from "./Map2";
import { JobSheet, startOf, useSame, type Job } from "./Notes";
import { MeetCards, PathCards, Paths5 } from "../look5/Paths5";
import { SourceLogo } from "../SourceLogo";
import "../auditPages.css";
import "./warm2.css";

const ImportPicker = onDemand((loading) => dynamic(() => import("../ImportPicker").then((m) => m.ImportPicker), { ssr: false, loading }));
const LegacyWay = onDemand((loading) => dynamic(() => import("../../network/Ways").then((m) => m.WayInPage), { ssr: false, loading }), { wait: () => <Wait line="Loading your way in" shape="list" /> });
const LegacyAll = onDemand((loading) => dynamic(() => import("../../network/WarmPaths").then((m) => m.WarmPaths), { ssr: false, loading }), { wait: () => <Wait line="Loading every company" shape="table" /> });

type ListK = W2Row["k"] | "now";
/** The view on screen as the history keeps it (ui/place.ts): "co:<id>", "list:now", "home". */
type View = { v: "home" } | { v: "person"; id: string } | { v: "co"; id: string } | { v: "nobody"; name: string } | { v: "list"; k: ListK } | { v: "plan"; id: string } | { v: "all" };

const keyOf = (v: View): string => (v.v === "list" ? `list:${v.k}` : v.v === "nobody" ? `nobody:${v.name}` : "id" in v ? `${v.v}:${v.id}` : v.v);
function viewOf(key: string): View {
  const at = key.indexOf(":");
  const [v, id] = at < 0 ? [key, ""] : [key.slice(0, at), key.slice(at + 1)];
  if (v === "all") return { v };
  if (!id) return { v: "home" };
  if (v === "list") return { v, k: id as ListK };
  if (v === "nobody") return { v, name: id };
  return v === "person" || v === "co" || v === "plan" ? { v, id } : { v: "home" };
}

/** What the map opened on, as the history keeps it. */
const seeOf = (x: WarmSee): string => (!x ? "" : "meet" in x ? "meet" : `${x.co.id}|${x.co.name}`);
const seenAt = (k: string): WarmSee => ((at) => (k === "meet" ? { meet: true } : at > 0 ? { co: { id: k.slice(0, at), name: k.slice(at + 1) } } : null))(k.indexOf("|"));

export function Warm2() {
  const c = useApp();
  const [focus] = useState(() => takeWarmFocus());
  const named = focus?.id ?? c.shell.wayCo;
  // Each view is an entry of its own, so Back, Forward and a reload find it (ui/place.ts).
  const [key, setKey] = usePlace<string>("warm.view", named ? `co:${named}` : "home", { home: "home" });
  const view = useMemo(() => viewOf(key), [key]);
  const go = (v: View) => {
    const to = keyOf(v);
    if (to === nowKey.current) return;
    openHere();
    setKey(to);
  };
  const nowKey = useRef(key);
  nowKey.current = key;
  const back = () => goBack(() => go({ v: "home" }));
  // "See your way in" pressed while this page is up: the shell keeps the page, so it opens the company here.
  useEffect(() => {
    const on = (e: Event) => {
      const to = (e as CustomEvent<string>).detail;
      if (typeof to === "string" && to) go({ v: "co", id: to });
    };
    window.addEventListener(WAY_EVENT, on);
    return () => window.removeEventListener(WAY_EVENT, on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Each view starts at its top, with its heading read out.
  const box = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  const at = JSON.stringify(view);
  useEffect(() => {
    if (first.current) return void (first.current = false);
    toTop();
    const el = box.current;
    if (!el) return;
    const head = () => el.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
    head();
    // The heading shown while it loads goes when the answer comes, and the focus with it: put it on the real one, unless the member has moved on.
    const seen = new MutationObserver(() => (document.activeElement === document.body || !document.activeElement) && head());
    seen.observe(el, { childList: true, subtree: true });
    const stop = () => seen.disconnect();
    // After this tap or key has finished: the one that opened the view must not count as moving on.
    const t = setTimeout(() => {
      window.addEventListener("pointerdown", stop, { once: true });
      window.addEventListener("keydown", stop, { once: true });
    }, 0);
    return () => {
      clearTimeout(t);
      stop();
      window.removeEventListener("pointerdown", stop);
      window.removeEventListener("keydown", stop);
    };
  }, [at]);
  useUi3Head([{ label: "Explore" }], "Warm Paths");

  // Kept here, so Back from a company opened on the map is the map again.
  // "See your map" (Home, the weekly email, the bell) opens the map itself.
  const [map, setMap] = usePlace<boolean>("warm.map", () => warmMapOwed(takeOpenedGrow("map") === "1"), { home: false });
  // Home's "Explore network" opens it on the people to meet, or on one company.
  const [seeKey, setSeeKey] = usePlace<string>("warm.see", () => seeOf(warmSeeOwed()), { home: "" });
  const see = useMemo(() => seenAt(seeKey), [seeKey]);
  const setSee = (x: WarmSee) => setSeeKey(seeOf(x));
  const [seeLit, setSeeLit] = useState(true);
  useEffect(() => {
    // It holds through a remount while the app settles, then it is over: the next visit opens the list.
    const t = setTimeout(warmMapDone, 1500);
    const on = () => (setSee(warmSeeOwed()), setSeeLit(true), (bring.current = warmSeeOwed() ? "top" : bring.current), setIsJust(false), warmMapDone(), go({ v: "home" }), setMap(true));
    window.addEventListener(WARM_MAP, on);
    return () => {
      clearTimeout(t);
      window.removeEventListener(WARM_MAP, on);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** The map of people just added takes the focus, once it is drawn: from the page's top after "Explore network", and where they left it after Back (ui/place.ts). */
  const bring = useRef<Fresh["bring"]["current"]>(warmSeeOwed() ? "top" : false);
  const wasOn = useRef(view.v);
  if (wasOn.current !== "home" && view.v === "home" && !bring.current) bring.current = "keep";
  wasOn.current = view.v;
  // People just added: the headline and the map say what they opened, for this visit.
  const [just, setAdded] = useState<{ a: W2Added; lit: boolean } | null>(null);
  // Off again when the menu opens the page fresh, and after a reload.
  const [isJust, setIsJust] = usePlace<boolean>("warm.added", false, { home: false });
  const added = isJust ? just : null;
  const toast = useToast();
  const onAdded = (a: W2Added) => {
    // None of them leads to a company the map can draw: the list that has them.
    if (a.show === "people") {
      toast(a.message);
      setPeopleStart({ view: "known" });
      c.table.setRecordType("people");
      return c.openPage("table");
    }
    bring.current = "top";
    setSee(null);
    setAdded({ a, lit: true });
    setIsJust(true);
    if (a.show === "map") setMap(true);
    else requestAnimationFrame(() => box.current?.querySelector<HTMLElement>("h1")?.scrollIntoView({ block: "nearest" }));
  };
  const [job, setJob] = useState<Job | null>(null);
  const [team, setTeam] = useState<{ id: string; first: string; company: string | null } | null>(null);
  const nav: Nav = {
    person: (id) => go({ v: "person", id }),
    co: (id) => go({ v: "co", id }),
    nobody: (name) => go({ v: "nobody", name }),
    list: (k) => go({ v: "list", k }),
    plan: (id) => go({ v: "plan", id }),
    all: () => go({ v: "all" }),
    job: setJob,
    team: setTeam,
    act: (way, co) => setJob(jobOf(way, co)),
  };
  const legacy = view.v === "plan" || view.v === "all";
  return (
    <>
      {view.v !== "home" && (
        <div className="u3 u3-backbar w2-back">
          <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={back}>
            <Ic n="back" />
            Back
          </button>
        </div>
      )}
      <PageShell template="list" legacy={legacy} className={legacy ? (view.v === "all" ? "wp-main" : undefined) : c.me.look5 && (view.v === "home" || view.v === "list") ? "w2 l5" : "w2"}>
        <div ref={box} className={legacy ? undefined : "u3-wrap"} data-w2-view={view.v} data-w2-fresh={(view.v === "home" && added?.a.show === "map") || undefined}>
          {view.v === "home" ? <Home nav={nav} map={map} setMap={setMap} added={added && { ...added, bring, usual: () => setAdded((x) => x && { ...x, lit: false }) }} onAdded={onAdded} see={see && { ...see, lit: seeLit, bring, usual: () => setSeeLit(false) }} /> : null}
          {view.v === "person" ? <Person key={view.id} id={view.id} nav={nav} /> : null}
          {view.v === "co" ? <Company key={view.id} id={view.id} nav={nav} /> : null}
          {view.v === "nobody" ? <Nobody name={view.name} nav={nav} /> : null}
          {view.v === "list" ? <List key={view.k} k={view.k} nav={nav} /> : null}
          {view.v === "plan" ? <LegacyWay company={view.id} phone={c.phone} infos={c.infos} onBack={back} /> : null}
          {view.v === "all" ? <LegacyAll /> : null}
        </div>
        {job ? <JobSheet key={`${job.kind}${job.who.id}${job.co?.id ?? ""}`} job={job} onClose={() => setJob(null)} onOther={job.co ? () => (view.v === "co" && view.id === job.co!.id ? undefined : nav.co(job.co!.id)) : undefined} /> : null}
        {team ? <TeamSheet company={team.company} to={{ id: team.id, first: team.first }} infos={c.infos} onClose={() => (setTeam(null), staleW2())} /> : null}
      </PageShell>
    </>
  );
}

export interface Nav {
  person: (id: string) => void;
  co: (id: string) => void;
  nobody: (name: string) => void;
  list: (k: ListK) => void;
  plan: (id: string) => void;
  all: () => void;
  job: (j: Job) => void;
  team: (t: { id: string; first: string; company: string | null }) => void;
  act: Act;
}

/** The first step with someone, as the sheet that does it. */
export function jobOf(way: W2Way, co: W2Co): Job {
  const kind: Record<Rel, Job["kind"]> = { connected: "ask", known: "connect", new: "connect", requested: "connect", contact: "note", quiet: "catchup", closed: "note" };
  if (wayStep(way)?.kind === "follow") return { kind: "follow", who: way.who, co: way.wrote ? co : null };
  return { kind: (way.peer || way.hello) && (way.who.rel === "connected" || way.who.rel === "contact") ? "peer" : kind[way.who.rel], who: way.who, way, co };
}

/* ---------- connect a source ---------- */

/** The one ask for a source that is missing, below the answers (above them only when Google signed out). */
function Source({ h, onLinkedin }: { h: W2Home; onLinkedin: () => void }) {
  const { has } = h;
  const g = (label: string, lime = true) => (
    <button type="button" className={`m-btn ${lime ? "m-btn-primary" : "m-btn-secondary"}`} onClick={() => startGoogle()}>
      <BrandLogo brand="google" size={18} named />
      {label}
    </button>
  );
  const li = (lime: boolean) => (
    <button type="button" className={`m-btn ${lime ? "m-btn-primary" : "m-btn-secondary"}`} onClick={onLinkedin}>
      <BrandLogo brand="linkedin" size={18} named />
      Add LinkedIn connections
    </button>
  );
  if (has.reading)
    return (
      <section className="m-panel m-panel-b w2-src warm" aria-live="polite" data-w2-src="reading">
        <p className="w2-tab gold">Connecting</p>
        <h2 className="m-h3">Merlin is reading your Google contacts.</h2>
        <p className="m-sub">Usually a minute or two. You can keep working.</p>
      </section>
    );
  if (has.signedOut)
    return (
      <section className="m-panel m-panel-b w2-src warm" data-w2-src="signedout">
        <p className="w2-tab gold">Google signed out</p>
        <h2 className="m-h3">Sign in again to see everyone you know.</h2>
        <div className="w2-btns">{g("Reconnect Google")}</div>
      </section>
    );
  if (!has.google && !has.linkedin && !has.csv)
    return (
      <section className="m-panel m-panel-b w2-src warm" data-w2-src="none">
        <p className="w2-tab gold">Start here</p>
        <h2 className="m-h3">Find the people you already know.</h2>
        <div className="w2-btns">
          {has.canGoogle ? g("Connect Google") : null}
          {li(!has.canGoogle)}
        </div>
      </section>
    );
  if (!has.google && has.canGoogle)
    return (
      <section className="m-panel m-panel-b w2-src" data-w2-src="google">
        <p className="w2-tab gold">Add Google</p>
        <h2 className="m-h3">See who you know best.</h2>
        <p className="m-sub">Google shows who you met lately.</p>
        <div className="w2-btns">{g("Connect Google", false)}</div>
      </section>
    );
  if (!has.linkedin)
    return (
      <section className="m-panel m-panel-b w2-src" data-w2-src="linkedin">
        <p className="w2-tab gold">Add LinkedIn</p>
        <h2 className="m-h3">Find more people you know.</h2>
        <p className="m-sub">LinkedIn shows where everyone works now.</p>
        <div className="w2-btns">{li(false)}</div>
      </section>
    );
  return null;
}
const sourceMissing = (h: W2Home) => h.has.reading || h.has.signedOut || (!h.has.google && h.has.canGoogle) || !h.has.linkedin;

/* ---------- home ---------- */

type Just = { a: W2Added; lit: boolean } & Pick<Fresh, "bring" | "usual">;
function Home({ nav, map, setMap, added, onAdded, see }: { nav: Nav; map: boolean; setMap: (on: boolean) => void; added: Just | null; onAdded: (a: W2Added) => void; see: (NonNullable<WarmSee> & Pick<Fresh, "lit" | "bring" | "usual">) | null }) {
  const { me } = useApp();
  const r = useW2<W2Home>("home");
  const [li, setLi] = useState(false);
  const [found, setFound] = useState(false);
  const h = r.data;
  // The sidebar's number is this page's own.
  const now = h?.now;
  useEffect(() => void (now !== undefined && warmNow.put(now)), [now]);
  const reading = !!h?.has.reading;
  useEffect(() => {
    if (!reading) return;
    const t = setInterval(staleW2, 8000);
    return () => clearInterval(t);
  }, [reading]);
  if (!h) return r.failed ? <Failed what="Your warm paths" line={r.failed} retry={r.reload} /> : <Wait big line="Finding your warm paths" shape="list" head="Warm Paths" />;
  const bare = !h.has.google && !h.has.linkedin && !h.has.csv && !h.has.signedOut && !h.has.reading;
  const cards = h.lead === "now" ? h.cards : h.leadCards;
  const n = h.lead === "now" ? h.now : (h.rows.find((x) => x.k === h.lead)?.n ?? 0);
  // Few strong ways in: the people who could open more come up onto the page, so it never ends at one card.
  const meetHere = h.meet.length > 0 && (bare || h.lead === "meet" || cards.length < 3);
  const rows = h.rows.filter((x) => x.title && !(x.k === "meet" && meetHere && x.n <= h.meet.length));
  // One lime button on the screen: a source that must come first, else the first card.
  const srcFirst = bare || h.has.signedOut;
  const fresh = added?.a.show === "map" ? { people: added.a.people, cos: added.a.cos, say: addedHead(added.a), lit: added.lit, usual: added.usual, bring: added.bring } : null;
  const seeCo = see && "co" in see ? see.co : null;
  const opened: Fresh | null = see ? { people: [], cos: seeCo ? [seeCo.id] : [], say: seeCo ? `${seeCo.name} on your map` : "People to meet", lit: !!seeCo && see.lit, usual: see.usual, bring: see.bring } : null;
  // Just after "Explore network" the map comes first, and the ask for a source waits under it.
  const source = <Source h={h} onLinkedin={() => setLi(true)} />;
  const theMap = <MapView key={see ? (seeCo?.id ?? "see") : fresh ? "added" : "all"} onPerson={nav.person} onCo={nav.co} onAll={() => (cards.length && n > cards.length ? nav.list(h.lead as ListK) : nav.all())} added={fresh ?? opened} see={see ? (seeCo ? { co: seeCo } : { meet: true }) : undefined} />;
  if (me.look5)
    return (
      <>
        <Paths5
          h={h}
          nav={nav}
          map={map}
          setMap={setMap}
          theMap={(map && cards.length) || added?.a.show === "map" || (see && map) ? theMap : null}
          title={added ? addedHead(added.a) : seeCo && (map || !cards.length) ? `${seeCo.name} on your map` : null}
          line={added?.a.kept && added.a.left ? `The other ${added.a.left} can be added tomorrow.` : null}
          note={(way, co) => startOf(jobOf(way, co), { name: me.name ?? "", title: me.title ?? null }).body}
          onLinkedin={() => setLi(true)}
          onFound={() => setFound(true)}
          deeper={!h.found && !srcFirst && !sourceMissing(h) && h.deeper ? <DeeperCard on={h.deeper} look5 /> : null}
        />
        {found ? <KeepSheet onClose={() => setFound(false)} onAdded={onAdded} /> : null}
        {li ? <ImportPicker start="linkedin" onClose={() => (setLi(false), staleW2())} backLabel="Back to Warm Paths" /> : null}
      </>
    );
  return (
    <>
      {added ? (
        <PageHead title={addedHead(added.a)} line={added.a.kept && added.a.left ? `The other ${added.a.left} can be added tomorrow.` : undefined} />
      ) : seeCo && (map || !cards.length) ? (
        <PageHead title={`${seeCo.name} on your map`} />
      ) : (
        <PageHead title={homeHead(h)} line={bare ? undefined : knownLine(h)} />
      )}
      {srcFirst && !fresh && !see ? source : null}
      <Search onPerson={nav.person} onCo={nav.co} onNobody={nav.nobody} />
      {cards.length ? (
        <>
          <div className="w2-bar">
            <p>{h.lead === "find" ? "They have a need now" : waysHead((h.has.google || h.has.signedOut) && h.cards.every((x) => !x.way || x.way.who.met))}</p>
            <div className="w2-seg" role="group" aria-label="How to see them">
              <button type="button" aria-pressed={!map} onClick={() => setMap(false)}>
                List
              </button>
              <button type="button" aria-pressed={map} onClick={() => setMap(true)}>
                Map
              </button>
            </div>
          </div>
          {map ? (
            theMap
          ) : (
            <>
              <Cards cards={cards} google={h.has.google} nav={nav} lime={!srcFirst} />
              {n > cards.length ? (
                <button type="button" className="m-btn m-btn-secondary w2-all" onClick={() => nav.list(h.lead as ListK)}>
                  {`See all ${n.toLocaleString("en-US")}`}
                </button>
              ) : null}
            </>
          )}
        </>
      ) : added?.a.show === "map" || (see && map) ? (
        theMap
      ) : null}
      {srcFirst && (fresh || see) ? source : null}
      {meetHere ? (
        <section className="w2-meets" aria-labelledby="w2-meet-h">
          <h2 className="m-h3" id="w2-meet-h">
            {bare ? "These fractionals already know some of them." : h.lead === "meet" ? "Not in your network yet" : "Meet someone who opens more doors."}
          </h2>
          <Meets list={h.meet} nav={nav} bare={bare} />
        </section>
      ) : null}
      {h.lockedIds.length ? (
        <section className="m-panel m-panel-b w2-src wp-locked" aria-label="Warm paths at locked companies" data-w2-locked={h.locked}>
          {/* The trial names them, so "locked" would not be true to who reads it (RN_SESSION). */}
          <p className="w2-tab gold">{me.session && me.plan?.name === "trial" ? "Yours to open" : "Locked for now"}</p>
          <h2 className="m-h3">{`${plural(h.locked, "more company has", "more companies have")} a way in.`}</h2>
          <LockedWays ids={h.lockedIds} n={h.locked} lime={!cards.length && !srcFirst} brief />
          {!me.proOpens && !me.openAll ? <HowThis>{LOCKED_WAYS_WHY}</HowThis> : null}
        </section>
      ) : null}
      {h.found ? <FoundCard n={h.found} by={h.foundBy} names={h.foundNames} lime={!cards.length && !srcFirst && !h.lockedIds.length} onOpen={() => setFound(true)} /> : !srcFirst && sourceMissing(h) ? <Source h={h} onLinkedin={() => setLi(true)} /> : !srcFirst && h.deeper ? <DeeperCard on={h.deeper} /> : null}
      {rows.length ? (
        <section className="m-panel m-panel-b w2-rows" aria-labelledby="w2-rows-h">
          <h2 className="m-h3" id="w2-rows-h">
            More ways to look
          </h2>
          <ul>
            {rows.map((x) => (
              <li key={x.k}>
                <button type="button" data-w2-row={x.k} onClick={() => (x.k === "moved" && x.who ? nav.person(x.who) : nav.list(x.k))}>
                  <span className={`w2-n ${x.k}`} aria-hidden="true">
                    {x.k === "moved" ? <Ic n="user" /> : x.n > 999 ? "999+" : x.n}
                  </span>
                  <span>
                    <b>{x.title}</b>
                    <small>{x.line}</small>
                  </span>
                  <Ic n="right" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {!bare ? (
        <button type="button" className="m-btn m-btn-ghost w2-every" onClick={nav.all}>
          Every company that fits you
          <Ic n="arrow" />
        </button>
      ) : null}
      {found ? <KeepSheet onClose={() => setFound(false)} onAdded={onAdded} /> : null}
      {li ? <ImportPicker start="linkedin" onClose={() => (setLi(false), staleW2())} backLabel="Back to Warm Paths" /> : null}
    </>
  );
}

function Cards({ cards, google, nav, lime }: { cards: W2Card[]; google: boolean; nav: Nav; lime: boolean }) {
  const { me } = useApp();
  const x = cards[0];
  // One way in alone, in the guided first session (RN_SESSION): the way itself is drawn beside it, so the page has no empty half.
  if (me.session && cards.length === 1 && x.way)
    return (
      <div className="w2-cards one full">
        <CoCard card={x} lead={lime} google={google} onAct={nav.act} onCo={nav.co} />
        <div className="w2-drawn" aria-hidden="true">
          <Avatar className="m-av" name={me.name} id={me.id} pic={me.picture} s={64} label="" />
          <i />
          <Face w={x.way.who} s={64} />
          <i />
          <Logo co={x.co} s={64} />
        </div>
      </div>
    );
  return (
    <div className={`w2-cards${cards.length === 4 || cards.length === 2 ? " two" : cards.length === 1 ? " one" : ""}`}>
      {cards.map((x, k) => (
        <CoCard key={x.co.id} card={x} lead={lime && k === 0} google={google} onAct={nav.act} onCo={nav.co} />
      ))}
    </div>
  );
}

function Meets({ list, nav, bare }: { list: W2Meet[]; nav: Nav; bare?: boolean }) {
  return (
    <div className="w2-cards">
      {list.map((m) => (
        <article key={m.who.id} className="m-panel w2-card" data-w2-meet={m.why}>
          <p className="w2-via">
            <Face w={m.who} s={44} />
            <span>
              <b>{m.who.name}</b>
              {m.who.title ? <small>{m.who.title}</small> : null}
            </span>
          </p>
          <h3 className="m-h3">{bare && m.why !== "now" ? `${m.who.first} knows ${plural(m.n, "company that fits", "companies that fit")} you.` : meetLine(m)}</h3>
          <div className="w2-pair">
            <button type="button" className="m-btn m-btn-secondary" onClick={() => nav.person(m.who.id)}>
              See who
            </button>
            <button type="button" className="m-btn m-btn-secondary" onClick={() => nav.job({ kind: "connect", who: m.who, help: m.help })}>
              Connect
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}

/* ---------- one list, whole ---------- */

const LIST_LINE: Partial<Record<ListK, string>> = { keep: "They fit you and you have a way in.", find: "They have a need now." };
function List({ k, nav }: { k: ListK; nav: Nav }) {
  const { me } = useApp();
  const [from, setFrom] = usePlace<number>(`warm.from.${k}`, 0);
  const r = useW2<W2List>(`list&k=${k}&from=${from}`);
  const home = useW2<W2Home>("home");
  const d = r.data;
  if (!d) return r.failed ? <Failed what="This list" line={r.failed} retry={r.reload} /> : <Wait big line="Loading the list" shape="list" head="Warm Paths" />;
  const head = k === "wait" ? `${plural(d.n, "person has", "people have")} your note.` : homeHead({ lead: k === "moved" ? "now" : k, now: d.n, rows: [{ k, n: d.n, title: "", line: "" } as W2Row], fits: 0, has: { google: false, linkedin: true, csv: false, signedOut: false, canGoogle: false, reading: false } });
  const last = from + W2_PAGE >= d.n;
  return (
    <>
      <PageHead title={d.n ? head : "Nothing is left on this list."} line={d.n ? LIST_LINE[k] : undefined} />
      {d.cards.length && me.look5 ? <PathCards cards={d.cards} google={!!home.data?.has.google} nav={nav} /> : d.cards.length ? <Cards cards={d.cards} google={!!home.data?.has.google} nav={nav} lime /> : null}
      {d.meet.length ? me.look5 ? <MeetCards list={d.meet} nav={nav} /> : <Meets list={d.meet} nav={nav} /> : null}
      {d.waiting.length ? (
        <section className="m-panel m-panel-b w2-ppl" aria-label="Waiting for an answer">
          <ul>
            {d.waiting.map((w) => (
              <li key={`${w.kind}${w.who?.id ?? ""}${w.co?.id ?? ""}`}>
                {w.who ? <Face w={w.who} /> : w.co ? <Logo co={w.co} /> : null}
                <span>
                  <b>{waitingLine(w, Date.now())}</b>
                  <small>{w.co ? `About ${coSay(w.co)}` : "To connect on Merlin"}</small>
                </span>
                <button type="button" className="m-btn m-btn-secondary" onClick={() => (w.co ? nav.co(w.co.id) : w.who ? nav.person(w.who.id) : undefined)}>
                  {w.quiet && w.co ? "Try another way" : w.co ? "See company" : `See ${w.who?.first ?? "them"}`}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {from > 0 || !last ? (
        <nav className="w2-pages" aria-label="Pages">
          <button type="button" className="m-btn m-btn-secondary" disabled={!from} onClick={() => (setFrom(Math.max(0, from - W2_PAGE)), toTop())}>
            Previous
          </button>
          <span className="m-small">{`${from + 1} to ${Math.min(d.n, from + W2_PAGE)} of ${d.n.toLocaleString("en-US")}`}</span>
          <button type="button" className="m-btn m-btn-secondary" disabled={last} onClick={() => (setFrom(from + W2_PAGE), toTop())}>
            Next
          </button>
        </nav>
      ) : null}
    </>
  );
}

/* ---------- one person ---------- */

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const Who = ({ pic, name, line, onName, mark }: { mark?: ReactNode; pic: ReactNode; name: string; line: string | null; onName?: () => void }) => (
  <div className="w2-who">
    {pic}
    <span>
      {onName ? (
        <button type="button" onClick={onName}>
          {name}
        </button>
      ) : (
        <b>
          {name}
          {mark ? <> {mark}</> : null}
        </b>
      )}
      {line ? <small>{line}</small> : null}
    </span>
  </div>
);

function HelpCard({ who, help, nav }: { who: W2Who; help: W2Help; nav: Nav }) {
  if (!help.co && !help.kind) return null;
  const on = who.rel === "connected" && !!who.member;
  return (
    <section className="m-panel m-panel-b w2-src" data-w2-help>
      <p className="w2-tab dark">{`You could help ${who.first}`}</p>
      <h2 className="m-h3">{help.co ? `You know ${help.co.name}.` : `You both serve ${help.kind} companies.`}</h2>
      {help.co ? <p className="m-sub">{`Fits the clients ${who.first} serves`}</p> : null}
      {on ? (
        <div className="w2-btns">
          <button type="button" className="m-btn m-btn-secondary" onClick={() => nav.team({ id: who.member!, first: who.first, company: help.co?.id ?? null })}>
            Team up
          </button>
          {help.co ? (
            <button type="button" className="m-btn m-btn-secondary" onClick={() => nav.job({ kind: "offer", who, help })}>
              Offer an intro
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function Person({ id, nav }: { id: string; nav: Nav }) {
  const r = useW2<W2Person>(`person&id=${encodeURIComponent(id)}`);
  const home = useW2<W2Home>("home");
  const google = !!home.data?.has.google;
  const p = r.data;
  const same = useSame(p?.who ?? null);
  if (r.gone) return <PageHead title="Merlin can't show this person now." line="Go back and pick someone else." />;
  if (!p) return r.failed ? <Failed what="This person" line={r.failed} retry={r.reload} /> : <Wait big line="Loading who they can help with" shape="list" head="Warm Paths" />;
  const w = p.who;
  const step = stepOf(w, { google });
  const ask = w.rel === "connected";
  const best = p.cos[0] ?? null;
  const act = () => {
    if (follow) return nav.job({ kind: "follow", who: w });
    if (w.rel === "quiet" || p.moved) return nav.job({ kind: "catchup", who: w, joined: p.moved?.name ?? null });
    if (w.rel === "contact") return nav.job(best ? { ...jobOf(best.way, best.co), who: w } : { kind: "catchup", who: w });
    nav.job({ kind: "connect", who: w, help: p.help, co: best?.co ?? null });
  };
  // Connected: the ask is on each company's row. Anyone else: the one first step, above the companies it could open.
  // A note of theirs is out: its follow-up is the step.
  const follow = !p.moved && !!w.wrote && (w.rel === "contact" || w.rel === "quiet");
  const main = follow ? `Follow up with ${w.first}` : p.moved && w.rel !== "requested" ? "Say congrats" : w.rel === "known" || w.rel === "new" ? `Connect with ${w.first}` : w.rel === "contact" && (!best || best.way.peer || best.way.hello) ? (best?.way.asked ? null : w.met ? "Catch up" : "Say hello") : ask || !step || step.still ? null : step.label;
  const invite = !w.member && !!w.askable && w.fractional && (w.rel === "contact" || w.rel === "quiet");
  const end: FanNode[] = p.cos.slice(0, 3).map((x) => ({ key: x.co.id, label: coSay(x.co), pic: <Logo co={x.co} s={34} />, tone: x.co.zone ?? "keep" }));
  return (
    <>
      <Who pic={<Face w={w} />} name={w.name} line={statusOf(w)} mark={w.marks?.length ? <SourceLogo marks={w.marks} /> : null} />
      <PageHead title={personHead(p)} line={personLead(p, google)} />
      <div className={end.length || w.rel === "requested" ? "w2-split" : undefined}>
        {end.length || w.rel === "requested" ? <Fan mid={[{ key: w.id, label: w.first, pic: <Face w={w} s={40} />, tone: w.rel === "new" || w.rel === "requested" ? "new" : w.met ? "warm" : "own" }]} end={end} /> : null}
        <div className="w2-side">
          {same}
          {main || invite || p.cos.length ? (
            <section className="m-panel m-panel-b w2-ppl" aria-label={`What ${w.first} could open`}>
              {main ? (
                <button type="button" className={`m-btn ${same ? "m-btn-secondary" : "m-btn-primary"} w2-wide`} data-w2-step={follow ? "follow" : step?.kind} onClick={act}>
                  {main}
                </button>
              ) : null}
              {invite ? (
                <button type="button" className={`m-btn ${main || same ? "m-btn-secondary" : "m-btn-primary"} w2-wide`} data-w2-invite onClick={() => nav.job({ kind: "invite", who: w })}>
                  Invite to Merlin
                </button>
              ) : null}
              <ul>
                {p.cos.map((x, k) => {
                  const s = wayStep(x.way, google);
                  return (
                    <li key={x.co.id}>
                      <button type="button" className="w2-pic" onClick={() => nav.co(x.co.id)} aria-label={`See ${coSay(x.co)}`}>
                        <Logo co={x.co} />
                      </button>
                      <span>
                        <b>{x.co.name ?? "Locked company"}</b>
                        <small>{cap(x.way.there)}</small>
                      </span>
                      {s?.kind === "asked" ? (
                        <span className="w2-done" role="status">
                          <Ic n="check" />
                          {s.label}
                        </span>
                      ) : ask && s && x.way.route ? (
                        <button type="button" className={`m-btn ${k || same ? "m-btn-secondary" : "m-btn-primary"}`} onClick={() => nav.act(x.way, x.co)}>
                          {s.label}
                        </button>
                      ) : w.rel === "closed" ? (
                        <button type="button" className="m-btn m-btn-secondary" onClick={() => nav.co(x.co.id)}>
                          See other ways
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              {p.n > p.cos.length ? <p className="m-small">{`And ${plural(p.n - p.cos.length, "more company", "more companies")}.`}</p> : null}
            </section>
          ) : null}
          {p.next?.way ? (
            <section className="w2-next" aria-labelledby="w2-next-h">
              <h2 className="m-h3" id="w2-next-h">
                {w.rel === "requested" ? "Go after this one meanwhile." : "Another company to go after."}
              </h2>
              <CoCard card={p.next} lead google={google} onAct={nav.act} onCo={nav.co} />
            </section>
          ) : null}
          {p.help ? <HelpCard who={w} help={p.help} nav={nav} /> : null}
        </div>
      </div>
    </>
  );
}

/* ---------- one company ---------- */

function WatchCard({ co, name, nav, meet }: { co: { id: string } | null; name: string; nav: Nav; meet: boolean }) {
  const { follow } = useCoActs();
  const c = useApp();
  const toast = useToast();
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  /** A person's name or a number is on no list: the website says which company it is (lib/clientNames.ts). */
  const [asks, setAsks] = useState(false);
  const watch = async (theirs?: string): Promise<string | null | void> => {
    if (busy) return;
    if (!co && !theirs && !sharedName(name, null)) return setAsks(true);
    if (!co && theirs && !sharedName(name, theirs)) return siteSay(theirs);
    setBusy(true);
    let id = co?.id ?? null;
    if (!id) {
      // A company Merlin doesn't have yet: the member says it exists, so it is added, then watched.
      const site = theirs ?? (/\.[a-z]{2,}$/i.test(name) ? name : null);
      const r = await c.act({ type: "add", company: name, ...(site ? { website: site } : {}) }, { quiet: true, silentError: true });
      id = r.id ?? null;
      if (!id) {
        setBusy(false);
        if (theirs) return r.message || "That didn't go through. Try again.";
        return toast(r.message || "That didn't go through. Try again.", true);
      }
    }
    const f = await follow(id, true);
    setBusy(false);
    if (f.ok !== false) (setOn(true), setAsks(false), staleW2());
  };
  return (
    <section className="m-panel m-panel-b w2-src" data-w2-watch={on ? "on" : "off"}>
      <h2 className="m-h3">{on ? "You'll hear when a way in opens." : "Hear about the first way in."}</h2>
      {asks && !on && <SiteAsk name={name} autoFocus onSave={watch} />}
      <div className="w2-btns">
        {on || asks ? null : (
          <button type="button" className="m-btn m-btn-primary" disabled={busy} onClick={() => void watch()}>
            {`Watch ${name}`}
          </button>
        )}
        {meet ? (
          <button type="button" className="m-btn m-btn-secondary" onClick={() => nav.list("meet")}>
            Meet more fractionals
          </button>
        ) : null}
      </div>
    </section>
  );
}

function Nobody({ name, nav }: { name: string; nav: Nav }) {
  const home = useW2<W2Home>("home");
  return (
    <>
      <PageHead title={nobodyHead(name)} line={lookedLine(home.data?.known ?? 0, !!home.data?.loose)} />
      <WatchCard co={null} name={name} nav={nav} meet={!!home.data?.rows.some((r) => r.k === "meet")} />
    </>
  );
}

function WayRow({ w, co, lime, google, nav, help }: { w: W2Way; co: W2Co; lime: boolean; google: boolean; nav: Nav; help?: W2Help | null }) {
  const s = wayStep(w, google);
  // How they know the place, then how the member knows them: the proof, else whether they are on Merlin.
  const line = [cap(w.there), w.who.proof && w.who.rel !== "new" ? w.who.proof : w.who.member || w.who.askable ? REL_WORDS[w.who.rel] : null].filter(Boolean).join(". ");
  return (
    <li data-w2-way={w.who.rel}>
      <button type="button" className="w2-pic" onClick={() => nav.person(w.who.id)} aria-label={`See ${w.who.name}`}>
        <Face w={w.who} />
      </button>
      <span>
        <b>
          {w.who.name} {w.who.marks?.length ? <SourceLogo marks={w.who.marks} /> : null}
        </b>
        <small>{line}</small>
      </span>
      {!s ? null : s.still ? (
        <span className="w2-done" role="status">
          <Ic n="check" />
          {s.label}
        </span>
      ) : (
        <button type="button" className={`m-btn ${lime ? "m-btn-primary" : "m-btn-secondary"}`} data-w2-step={s.kind} onClick={() => nav.job({ ...jobOf(w, co), help })}>
          {s.label}
        </button>
      )}
    </li>
  );
}

function Company({ id, nav }: { id: string; nav: Nav }) {
  const c = useApp();
  const toast = useToast();
  const r = useW2<W2Company>(`co&id=${encodeURIComponent(id)}`);
  const home = useW2<W2Home>("home");
  const v = r.data;
  const [cold, setCold] = useState(false);
  const google = !!home.data?.has.google;
  if (r.gone) return <PageHead title="Merlin can't show this company now." line="Go back and pick another one." />;
  if (!v) return r.failed ? <Failed what="This company" line={r.failed} retry={r.reload} /> : <Wait big line="Looking for every way in" shape="list" head="Warm Paths" />;
  const co = v.co;
  // Who decides is said only when Merlin may name them, and never twice when the member knows them.
  const decides = v.decider?.named && !v.ways.some((w) => w.decides) ? `Decides: ${[v.decider.label, v.decider.sub].filter(Boolean).join(", ")}` : co.facts || null;
  const open = () => c.openCompany(co.id);
  if (v.locked)
    return (
      <>
        <Who pic={<Logo co={co} />} name="Locked company" line={co.facts || null} />
        <PageHead title={companyHead(v)} line="Who can get you in shows once the company is open." />
        <button type="button" className="m-btn m-btn-primary" onClick={open}>
          See the company
        </button>
      </>
    );
  const mid: FanNode[] = [...v.ways.map((w) => ({ w, t: w.who.met ? ("warm" as const) : ("own" as const) })), ...v.meet.map((w) => ({ w, t: "new" as const }))].slice(0, 3).map(({ w, t }) => {
    const next = knowsThere(w.there);
    return { key: w.who.id, label: w.who.first, pic: <Face w={w.who} s={40} />, tone: t, ...(next === null ? {} : { next: { label: next || "Someone there", pic: <Av name={next || "?"} s={40} /> } }) };
  });
  const none = !v.ways.length && !v.meet.length;
  const asked = v.ways.some((w) => w.asked);
  // The first one there is something to do with wears the page's one lime.
  const limeAt = v.ways.findIndex((w) => stepOf(w.who, { asked: w.asked })?.still === undefined && w.who.rel !== "closed");
  const needSrc = none && !!home.data && !home.data.has.google && home.data.has.canGoogle;
  return (
    <>
      <Who pic={<Logo co={co} />} name={co.name ?? "This company"} line={decides} onName={open} />
      <PageHead title={companyHead(v)} line={none ? (lookedLine(v.known, v.loose) ?? (co.need ? factOf(co) : undefined)) : co.need ? factOf(co) : undefined} />
      <div className={mid.length ? "w2-split" : undefined}>
        {mid.length ? <Fan mid={mid} end={[{ key: co.id, label: coSay(co), pic: <Logo co={co} s={44} />, tone: co.zone ?? "keep" }]} /> : null}
        <div className="w2-side">
          {!none || v.direct ? (
            <section className="m-panel m-panel-b w2-ppl" aria-label="Ways in">
              {!none ? <h2 className="m-h3">{v.ways.length ? waysTitle(v) : "Your way in"}</h2> : null}
              {!none ? (
                <ul>
                  {v.ways.map((w, k) => (
                    <WayRow key={w.route} w={w} co={co} lime={k === limeAt} google={google} nav={nav} />
                  ))}
                  {v.meet.map((w, k) => (
                    <WayRow key={w.route} w={w} co={co} lime={limeAt < 0 && !k} google={google} nav={nav} help={w.help} />
                  ))}
                </ul>
              ) : null}
              {v.more ? <p className="m-small">{`And ${v.more.toLocaleString("en-US")} more ${v.more === 1 ? "person" : "people"}.`}</p> : null}
              {v.direct ? (
                <button type="button" className="m-btn m-btn-secondary w2-wide" data-w2-step="cold" onClick={() => setCold(true)}>
                  {`Write to ${v.direct.first}`}
                </button>
              ) : null}
              {asked ? (
                <button type="button" className="m-btn m-btn-ghost w2-wide" onClick={() => nav.plan(co.id)}>
                  See your plan
                </button>
              ) : null}
            </section>
          ) : null}
          {needSrc ? (
            <section className="m-panel m-panel-b w2-src" data-w2-src="google">
              <p className="w2-tab gold">Add Google</p>
              <h2 className="m-h3">Google may show someone you know there.</h2>
              <div className="w2-btns">
                <button type="button" className="m-btn m-btn-secondary" onClick={() => startGoogle()}>
                  <BrandLogo brand="google" size={18} named />
                  Connect Google
                </button>
              </div>
            </section>
          ) : null}
          {none && !v.watching ? <WatchCard co={co} name={co.name!} nav={nav} meet={!!home.data?.rows.some((x) => x.k === "meet")} /> : none ? <p className="m-panel m-panel-b w2-pad">You&apos;ll hear when a way in opens.</p> : null}
        </div>
      </div>
      {cold && v.direct ? <Cold id={co.id} name={co.name!} route={v.direct.route} onClose={() => setCold(false)} onSent={(route) => void markRoute(toast, co.id, route, true).then(staleW2)} /> : null}
    </>
  );
}

/** The note straight to who decides: Your way in's own draft (Warm.tsx AskSheet), unchanged. */
function Cold({ id, name, route, onClose, onSent }: { id: string; name: string; route: string; onClose: () => void; onSent: (r: Parameters<typeof markRoute>[2]) => void }) {
  const way = useWayIn(id);
  const toast = useToast();
  const r = useMemo(() => way.data?.routes.find((x) => x.id === route) ?? null, [way.data, route]);
  const lost = way.failed || way.off || (!!way.data && !r);
  useEffect(() => {
    if (lost) (toast("That note isn't ready. Try again.", true), onClose());
  }, [lost]); // eslint-disable-line react-hooks/exhaustive-deps
  return r ? <AskSheet route={r} company={name} companyId={id} onClose={onClose} onSent={() => onSent(r)} /> : null;
}
