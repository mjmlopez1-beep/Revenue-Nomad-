"use client";

import { everyWayWords } from "@/lib/countRules";
import { PageShell } from "./frames";

import { Failed } from "../states";
/**
 * Warm Paths in the new design: one page with one outcome, the member picks a company they can get into and acts on it
 * (owner, 2026-12-11: My Network and Warm Paths were two pages doing the same thing; ?p=network opens this page now).
 *
 *   home   the first view (Network.tsx WarmHome): the network strip, Your strongest warm paths with See all, the warm
 *          paths at locked companies (LockedWays, below), the past fractionals Merlin knows while there is no warm path,
 *          and People you know (N), closed.
 *   path   one company's way in, opened from a company ("Find my warmest introduction"), Home, the pipeline or ?w=: the
 *          relationship graph is the hero. "Start with Dana" and Merlin's best routes drawn (each link weighted by its
 *          relationship band, never a score; hover a person for their route, pick the other route to switch), then each
 *          step of the route, and Request an intro: the drafted note of the route's first step (Merlin's own words for it,
 *          in the member's voice), opened in their mail or copied, and the route kept as their plan. Nothing is sent from
 *          here. No odds, no timelines.
 *   all    Every way in (network/WarmPaths.tsx): every company that fits, warm or not, its map, filters and sources.
 *   plan   the step-by-step plan with No reply yet and Can't help (network/Ways.tsx).
 */
import { cappedCount } from "@/lib/priceWords";
import { HowThis } from "../HowThis";
import { CONNECT_WHAT, CONNECT_WHAT_FREE } from "./importModel";
import { GoogleFastest, SampleWarmPath } from "./SampleWarm";
import { BallArt } from "../ball";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import onDemand from "../onDemand";
import { LOCKED_WAYS_WHY, routeTextOf, type RouteText, type RouteView } from "@/lib/paths/types";
import { PATH_LEVEL_HINT, PATH_LEVEL_WORDS, routeLabel, routeLevel, type RouteType } from "@/lib/paths/rank";
import { gmailLink, mailtoLink, withSite } from "@/lib/moveNote";
import { NoEmail } from "../NoEmail";
import { useClayTarget, useRecipientEmail } from "../recipient";
import { loadKnown, loadPaths, usePaths } from "../network/usePaths";
import { personDraftKey } from "@/lib/personDrafts";
import { clearPersonDraft, flushPersonDraft, keepPersonDraft, usePersonDraft } from "../personDraftStore";
import { useApp } from "../shell/pages";
import { useLayer, useUi } from "../ui";
import { PLAN_WAYS, PlanNoteSkip, PlanNoteTop, usePlanNote } from "./planNote";
import { OtherWays } from "../send/Send";
import { asksFirst } from "@/lib/paths/ties";
import { askByName, meetWords, noteTitle, titleOf } from "@/lib/firstReplyWords";
import { shortTitle } from "@/lib/seatTitle";
import { asAsk } from "../pipelineStore";
import { COMPANY_PRICE } from "@/lib/tableFields";
import { freeCompanyNow, planStateWords } from "../display";
import { useToast } from "../../ui/shared";
import { cameFromMerlin, goBack } from "../../ui/place";
import { WAY_EVENT, useWayIn } from "../network/useWays";
import { DontMention, NoteSite } from "./LookNote";
import { markRoute, routeTo } from "./askRoute";
import { SentButtons, SentCard, SubjectBox, sentHead, useSentAsk } from "../SentAsk";
import { useUi3Head } from "./head";
import { loadWarm, loadWarmOnVisit, lockedWarm, takeWarmFocus, useTargets, useWarmShared, warmList } from "./data";
import { beforeImportWays } from "./coIntel";
import { HolderAct } from "./CompanyPeople";
import { howWords, isGoodFit, mapStateOf, routeLines, type MapState } from "./model";
import { icpEmpty } from "../model";
import { Ic } from "./icons";
import { Av, Band, Chip, CoLogo, Wait } from "./parts";
import { coFacts, coLine, coName, coTitle, initialsOf, numWord, oneRoutePerTarget } from "./model";
import { RelMap, ReachSheet, RequestsView } from "./RelMap";
import { roleSignal } from "./relmapModel";
import { WarmHome } from "./Network";
import { PersonBtn, PersonDraftSheet, useClayBack, type PersonRef } from "./PersonCard";
import type { RouteNode } from "@/lib/paths/types";
import { SendRetry } from "../send/SendRetry";
import { CoLink } from "../CoLink";

const Warm2 = onDemand((loading) => dynamic(() => import("./warm2/Warm2").then((m) => m.Warm2), { ssr: false, loading }), { wait: () => <Wait big line="Finding your warm paths" shape="list" head="Warm Paths" /> });
const LegacyWarm = onDemand((loading) => dynamic(() => import("../network/WarmPaths").then((m) => m.WarmPaths), { ssr: false, loading }), { wait: () => <Wait line="Loading every way in" shape="table" /> });
const LegacyWay = onDemand((loading) => dynamic(() => import("../network/Ways").then((m) => m.WayInPage), { ssr: false, loading }), { wait: () => <Wait line="Loading your way in" shape="list" /> });

let lastCo: string | null = null;

/** Warm Paths' terrace band: never lit, the page shows paths, not what Merlin found. */
const TERRACE = { lit: false, arches: 4 };

/** Warm Paths before any of the member's own contacts are in: an introduction needs someone they know (new-cmo-warm-intro-2). */
export const NO_OWN_TITLE = "To get introduced, connect your network.";
export const NO_OWN_LEDE = "Until then you can write to who decides.";

export function Ui3Warm() {
  // Warm paths that starts with who to go after now (RN_WARM2, warm2/Warm2.tsx); off, the page below exactly as it is.
  return useApp().me.warm2 ? <Warm2 /> : <Ui3Warm1 />;
}
function Ui3Warm1() {
  const c = useApp();
  const me = c.me;
  const toast = useToast();
  const warm = useWarmShared();
  // Read again on every visit to the page: the shared list is fetched once a visit, so a file imported since
  // (My Network, Settings) would otherwise show the page from before it ("Find your first warm introduction").
  // (Not when it was read seconds ago, as on a full page load: loadWarmOnVisit.)
  useEffect(() => {
    void loadWarmOnVisit();
  }, []);
  // And again when the member comes back to the tab (owner beta 2026-12-04: Google connected in another tab, a file added
  // in Settings): never the page from before a source was connected. At most once every 20 seconds.
  useEffect(() => {
    let last = Date.now();
    const back = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 20_000) return;
      last = Date.now();
      void loadWarm(true);
      void loadKnown(true);
    };
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => (window.removeEventListener("focus", back), document.removeEventListener("visibilitychange", back));
  }, []);
  // A file imported or removed on this page (the Connect your network picker): the ways in changed, so the list is read again.
  const pathsNow = usePaths();
  const pathsV = pathsNow.version;
  // On Free a company the member has a warm path into opens with no credit (owner decision 2026-12-10): said before the work.
  const freePlan = !c.me.openAll && !c.me.proOpens;
  // The ways in arriving for the first time is not a change: counted as one, a full page load read the list twice (PERF-2).
  const firstV = useRef<number | null>(pathsNow.ready ? pathsV : null);
  useEffect(() => {
    if (!pathsNow.ready) return;
    if (firstV.current === null) {
      firstV.current = pathsV;
      return;
    }
    if (pathsV !== firstV.current) void loadWarm(true);
  }, [pathsV, pathsNow.ready]);
  const [focus] = useState(() => takeWarmFocus());
  const [co, setCoRaw] = useState<string | null>(() => focus?.id ?? c.shell.wayCo ?? lastCo);
  const setCo = (id: string) => ((lastCo = id), setCoRaw(id), setAlt(0));
  // The first view is the list (home); one company's way in opens when something named the company (focus, ?w=).
  const [view, setView] = useState<"home" | "path" | "all" | "plan" | "requests">(() => (focus?.id || c.shell.wayCo ? "path" : "home"));
  // Where the step-by-step plan goes back to: the path, or Every way in when it was opened from there.
  const [planBack, setPlanBack] = useState<"path" | "all">("path");
  // The menu's Warm Paths (the shell drops ?w=) brings the first view back.
  const hadWay = useRef(!!c.shell.wayCo);
  useEffect(() => {
    if (c.shell.wayCo) hadWay.current = true;
    else if (hadWay.current) (hadWay.current = false), setView("home");
  }, [c.shell.wayCo]);
  // Opened on a company from another page ("See the route" on a deal): Back is that page, until they look at the list here.
  const named = useRef(focus?.id ?? c.shell.wayCo ?? null);
  if (view === "home") named.current = null;
  const cameHere = !!named.current && named.current === co && cameFromMerlin();
  const viewNow = useRef(view);
  viewNow.current = view;
  // Your way into a company opened while this page shows (openWay: Every way in's "Open your plan", "See your way in"):
  // the shell keeps the same page, so it is this page that opens that company's plan.
  useEffect(() => {
    const on = (e: Event) => {
      const to = (e as CustomEvent<string>).detail;
      if (typeof to !== "string" || !to) return;
      setPlanBack(viewNow.current === "all" ? "all" : "path");
      setCo(to);
      setView("plan");
    };
    window.addEventListener(WAY_EVENT, on);
    return () => window.removeEventListener(WAY_EVENT, on);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [alt, setAlt] = useState(0);
  const [pick, setPick] = useState(false);
  const [ask, setAsk] = useState(!!focus?.ask);
  // "Who do you want to reach?": search first, a person or a company with a warm way in (RelMap.tsx ReachSheet).
  const [reach, setReach] = useState(false);
  // The one list (data.ts warmList) behind the nav's count, Home and My Network: companies that need the member first.
  const rows = useMemo(() => warmList(warm.data), [warm.data]);
  const lockedN = lockedWarm(warm.data);
  /** Every company that fits, warm or cold, locked or open (WarmCount.fitting): Every way in says its best ones of these. */
  const allN = warm.data?.warmCount?.fitting ?? warm.data?.total ?? warm.data?.rows.length ?? rows.length;
  // Before any import: the past fractionals Merlin already knows at the companies that fit the member's ideal client
  // (best fit first), as ways in, by the name rules (coIntel.ts beforeImportWays). With no ideal client set, the best
  // fits Merlin can tell; with one set and none of its fits holding a past fractional, the nearest, said so.
  const targets = useTargets();
  const myFn = me.function && me.function !== "Other" ? me.function : null;
  const hasIcp = !icpEmpty(me.icp);
  const past = useMemo(() => {
    if (rows.length) return { ways: [], tier: "fit" as const };
    const fits = targets.all.filter((r) => isGoodFit(r.fit) && !r.fit.client);
    const fromFits = hasIcp ? beforeImportWays(fits.map((r) => r.i), myFn, 5) : [];
    if (fromFits.length) return { ways: fromFits, tier: "fit" as const };
    return { ways: beforeImportWays(targets.all.filter((r) => !r.fit.client).map((r) => r.i), myFn, 5), tier: hasIcp ? ("near" as const) : ("noIcp" as const) };
  }, [rows.length, targets.all, myFn, hasIcp]);
  const pastRoutes = past.ways;
  // No company's way in is read while the list shows.
  const id = view === "home" || view === "requests" ? null : co ?? rows[0]?.id ?? null;
  const i = id ? c.byId.get(id) ?? null : null;
  const way = useWayIn(id);
  // One route a person: never "Direct connection" and "Direct outreach" to the same person side by side.
  const routes: RouteView[] = useMemo(() => oneRoutePerTarget(way.data?.routes ?? []), [way.data]);
  const a = Math.min(alt, Math.max(0, routes.length - 1));
  const route = routes[a] ?? null;
  const known = i ? coName(i) : way.data?.name ?? rows.find((r) => r.id === id)?.name ?? null;
  const name = known ?? "this company";
  // The picker while the company loads says so (owner audit 2026-12-03), never a lowercase "this company".
  const pickName = known ?? (id && !way.off && !way.failed ? "Loading the company" : "Pick a company");
  useUi3Head([{ label: "Explore" }], view === "all" ? "Warm Paths · Every way in" : view === "plan" || view === "path" ? `Warm Paths · ${name}` : "Warm Paths");
  useClayBack();
  /** A person on the path, for their card: someone at the company is the target; anyone in between is found by name in the member's own contacts. */
  const nodeRef = (n: RouteNode): PersonRef => ({ companyId: n.role === "target" && !n.company ? id : null, label: n.label, named: !n.locked && !n.company, sub: n.sub, how: route ? [route.chain] : [] });
  useEffect(() => {
    if (!co && rows[0]) lastCo = rows[0].id;
  }, [co, rows]);
  // Nobody in between and the person at the company is named: "Discuss opportunity" (here, or from the company page)
  // opens the same note as the company page's Draft a note to them, not the route's own draft.
  const [noteTo, setNoteTo] = useState(false);
  const noneRef = useRef(false);
  const tail = route?.nodes[route.nodes.length - 1] ?? null;
  const t0 = route ? route.type ?? (route.between === 0 ? "Direct connection" : route.way) : null;
  const directNamed = (t0 === "Direct connection" || t0 === "Direct outreach") && !!tail && !tail.locked && !tail.company;
  useEffect(() => {
    if (ask && directNamed && !noneRef.current) (setAsk(false), setNoteTo(true));
  }, [ask, directNamed]);
  // The drawing waits on the company's way in (GET /api/paths?way=): past MAP_SLOW_MS the page says so, the route in words still up.
  const [slow, setSlow] = useState(false);
  const waiting = !!id && !way.data && !way.failed && !way.off;
  useEffect(() => {
    setSlow(false);
    if (!waiting) return;
    const t = setTimeout(() => setSlow(true), MAP_SLOW_MS);
    return () => clearTimeout(t);
  }, [waiting, id]);
  // "Draft a note" from the route in words, before the drawing is here: the person's own note (PersonCard.tsx PersonDraftSheet).
  const [textNote, setTextNote] = useState<PersonRef | null>(null);

  if (view === "all" || view === "plan")
    return (
      <>
        <div className="u3 u3-backbar">
          <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => setView(view === "plan" ? planBack : "home")}>
            <Ic n="back" />
            {view === "plan" && planBack === "all" ? "Back to every way in" : view === "plan" ? "Back to the path" : "Back to your warm paths"}
          </button>
        </div>
        <PageShell template="list" legacy className={view === "all" ? "wp-main" : undefined}>{view === "all" ? <LegacyWarm /> : <LegacyWay company={id!} phone={c.phone} infos={c.infos} onBack={() => setView(planBack)} />}</PageShell>
      </>
    );

  // Requests: the member's asks, each with who it waits on (their plans), and Explore a target when there are none.
  const reachSheet = reach ? (
    <ReachSheet rows={rows} onClose={() => setReach(false)} onEvery={() => (setReach(false), setView("all"))} onPick={(to) => (setReach(false), setCo(to), setView("path"))} />
  ) : null;
  if (view === "requests")
    return (
      <>
        <div className="u3 u3-backbar">
          <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => setView(id || co ? "path" : "home")}>
            <Ic n="back" />
            Back to your warm paths
          </button>
        </div>
        <PageShell template="list">
          <div className="u3-wrap">
            <Band title="Requests" lede="The introductions you asked for, and who each one waits on." />
            <RequestsView onOpen={(to) => (setCo(to), setView("path"))} onExplore={() => setReach(true)} />
          </div>
          {reachSheet}
        </PageShell>
      </>
    );

  // The first view: the network strip, Your strongest warm paths, the warm paths at locked companies and People you know.
  if (view === "home") {
    const lockedIds = warm.data?.lockedAt ?? [];
    // Nothing of their own brought in yet (no Google, no file) and nothing waiting at a locked company: the lede says the
    // way to an introduction, and what they can do until then (Every way in: write to who decides).
    const ownNone = !!warm.data && !warm.data.own?.google && !warm.data.own?.linkedin && !warm.data.own?.csv && !lockedN;
    return (
      <WarmHome
        onEvery={() => setView("all")}
        every={warm.data ? allN : null}
        lede={ownNone ? `${NO_OWN_TITLE} ${NO_OWN_LEDE}` : undefined}
        locked={(lime) =>
          lockedN > 0 && lockedIds.length > 0 ? (
            <section className="m-panel wp-locked" aria-label="Ways in at locked companies">
              <div className="m-panel-b">
                <b>{`${lockedN === 1 ? "A way in waits" : `${numWord(lockedN)} ways in wait`} at ${lockedN === 1 ? "a locked company" : "locked companies"}.`}</b>
                <LockedWays ids={lockedIds} n={lockedN} lime={lime} />
              </div>
            </section>
          ) : null
        }
        past={
          !lockedN && pastRoutes.length > 0 ? (
          <section className="m-panel m-tabbed wp-past" aria-labelledby="wp-past-h" data-past-routes={pastRoutes.length}>
            <div className="m-panel-h">
              <div>
                <p className="m-eyebrow tab gold">Past fractionals Merlin knows</p>
                <h2 className="m-h3" id="wp-past-h" style={{ marginTop: 8 }}>
                  {`${pastRoutes.length === 1 ? "1 company" : `${numWord(pastRoutes.length)} companies`}${past.tier === "fit" ? " that fit you" : ""} with a past fractional`}
                </h2>
                <p className="m-sub" style={{ marginTop: 6 }} data-past-tier={past.tier}>
                  {past.tier === "fit" ? "They may know who decides there. Merlin drafts the note." : past.tier === "near" ? "The nearest fits to your ideal client." : "Set your ideal client and this list follows it."}
                </p>
                <HowThis>
                  {past.tier === "fit"
                    ? "Open the company, then write to the fractional: ask someone who left what it was like, and say hello to someone who is there now."
                    : past.tier === "near"
                      ? "None of the companies that fit your ideal client has a past fractional on file yet. These are the nearest fits."
                      : "Fellow fractionals who held a seat at companies on Merlin."}
                  {pastRoutes.some((x) => x.locked) ? " Who held each seat opens with the company." : ""} Merlin drafts any note in your voice. Nothing goes out until you send it yourself.
                </HowThis>
              </div>
            </div>
            <div className="m-panel-b">
            <ul className="wp-past-list">
              {pastRoutes.map(({ i: pi, way: pw, locked }) => (
                <li key={pi.c.id} data-past-way={locked ? "locked" : "named"}>
                  <CoLink id={pi.c.id} className="wp-past-co" label={locked ? "Open this company" : `Open ${coName(pi)}`}>
                    <CoLogo i={pi} s={34} />
                    <span className="wp-past-t">
                      <b>{locked ? coTitle(pi) : coName(pi)}</b>
                    {/* Each row leads with what differs (the seat and when), never the same sentence five times (new-cmo-warm-intro-12). */}
                    <small>{locked ? `${pw.s.what.charAt(0).toUpperCase()}${pw.s.what.slice(1)}${pw.s.active ? ", there now" : pw.s.endYear ? `, until ${pw.s.endYear}` : ""}` : pw.line}</small>
                    </span>
                  </CoLink>
                  <span className="wp-past-acts">
                    {!locked && <HolderAct i={pi} w={pw} onRecord={() => c.openCompany(pi.c.id)} />}
                    <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => c.openCompany(pi.c.id)}>
                      {locked ? "See the company" : "See the way in"}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
            </div>
          </section>
          ) : null
        }
        empty={(connect, google) =>
          lockedN ? null : (
            <>
            {/* Payoff before the work (data audit 2026-12-12): one made-up warm path marked Example, then the fastest real way in. */}
            <SampleWarmPath />
            {google ? <GoogleFastest go={google} /> : null}
            {/* No warm path yet, and none waiting at a locked company: three painted arches, You, Mutual contact and
                Introduction on the gold path (live labels, never baked into the picture), then the one way to start. */}
            <section className="m-panel wp-garden" aria-labelledby="wp-g-h" data-grow-map="empty">
              <div className="wp-g-art" aria-hidden="true">
                <span className="wp-g-lab you">You</span>
                <span className="wp-g-lab mid">Mutual contact</span>
                <span className="wp-g-lab top">Introduction</span>
              </div>
              {/* Merlin speaks here (owner, 2026-12-11): the crystal ball, its gold path up to the door, then the story as chips. */}
              <span className="wp-g-door wp-g-ball" aria-hidden="true">
                <BallArt size={160} />
              </span>
              {/* The story as UI: shown by default and in most treatments (?art=a and c label the picture instead). */}
              <ol className="wp-g-steps" aria-label="How a warm introduction works">
                <li className="you">You</li>
                <li className="mid">Mutual contact</li>
                <li className="top">Introduction</li>
              </ol>
              <div className="wp-g-b">
                <h2 className="m-h2" id="wp-g-h">
                  {pastRoutes.length ? "Your own contacts aren't here yet." : "Merlin doesn't know who you know yet."}
                </h2>
                {/* One line (short cards): what to bring in, by name, and on Free the payoff before the work (said with the sources). */}
                {freePlan && (
                  <p className="m-sub" data-warm-opens>
                    {CONNECT_WHAT_FREE}
                  </p>
                )}
                {!freePlan && <p className="m-sub">{CONNECT_WHAT}</p>}
                <button type="button" className={`m-btn ${google ? "m-btn-secondary" : "m-btn-primary"}`} onClick={connect} data-empty-connect>
                  <Ic n="plus" />
                  Connect your network
                </button>
                {/* Until then: every company that fits, and who decides there to write to. */}
                <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => setView("all")}>
                  <span data-every-way={warm.data ? allN : undefined}>{warm.data ? everyWayWords(allN) : "Every way in"}</span>
                  <Ic n="arrow" />
                </button>
              </div>
            </section>
            </>
          )
        }
      />
    );
  }

  if (!warm.data && !warm.off && !warm.failed)
    return (
      <PageShell template="list">
        <Wait big line="Finding your warm paths" shape="list" head="Warm Paths" />
      </PageShell>
    );

  const target = route?.nodes[route.nodes.length - 1] ?? null;
  const first = route?.nodes.find((n) => n.role === "person") ?? null;
  const between = route?.between ?? 0;
  // One route type (lib/paths routeTypeOf) for the summary, the graph and the badge: nobody in between is a
  // Direct connection (someone the member knows) or Direct outreach (a cold note), never a Warm intro.
  const type: RouteType | null = route ? route.type ?? (between === 0 ? (route.src === "direct" || !!route.links[0]?.none ? "Direct outreach" : "Direct connection") : route.way) : null;
  const cold = type === "Direct outreach";
  const direct = type === "Direct connection" || cold;
  // One label scheme for one path (owner audit 2026-12-03): the chip names the kind of way in, the same words as
  // Companies (routeTypeWord), and how warm each hand-off is stays on its step ("Good relationship").
  // Never "Long shot" beside "Good relationship" for the same path. The band still orders the routes.
  // FUNC-4: the three named levels (warm, known, cold) from the one function (rank.ts routeLevel). A path through
  // someone the member has not met is never called a Warm intro or a Direct connection.
  const level = route ? (cold ? "cold" : routeLevel(route)) : null;
  const kindWord: string | null = type && level ? routeLabel({ between, level }) : null;
  // A decider whose name is still locked: "whoever decides", never "Write to their decision maker".
  const targetFirst = target ? (target.locked && !target.company ? "whoever decides" : target.company ? target.label.charAt(0).toLowerCase() + target.label.slice(1) : target.label.split(" ")[0]) : "them";
  const rowOf = rows.find((r) => r.id === id) ?? null;
  // None of the member's own contacts are in (fresh-eyes new-cmo-warm-intro-2): an introduction needs someone they know,
  // so the page says that first, and what they can do meanwhile. Never a promise of ways in that end in a cold note.
  const own = warm.data?.own;
  const noOwn = !!warm.data && !own?.google && !own?.linkedin && !own?.csv && !lockedN;
  const title = noOwn && (!route || cold) ? NO_OWN_TITLE : !route ? "You're closer than you think." : cold ? "Start with a direct note." : direct ? "One note away." : "You're closer than you think.";
  const whoAt = target?.company || target?.locked ? name : `${target?.label}${target?.sub && !target.sub.startsWith("Decides") ? `, ${target.sub.replace(/ · decides$/, "").replace(/^decides$/, "")}` : ""}`.replace(/, $/, "");
  const lede = noOwn && !route ? (
    NO_OWN_LEDE
  ) : !route ? (
    lockedN && !rows.length ? (
      // Their own contacts are in, at companies not opened yet (owner beta 2026-12-04): never "Connect your network" again.
      "Your contacts and connections are at these companies. Open them to see who."
    ) : pastRoutes.length && !rows.length && !id ? (
      "Connect your network to see who can introduce you."
    ) : (
      "Connect your network, and Merlin shows who can get you in the room."
    )
  ) : direct ? (
    cold ? (
      noOwn ? (
        <>Until then you can write to {target?.locked || target?.company ? targetFirst : target?.label}, who decides.</>
      ) : (
        <>Nobody you know is in between yet. You can write to {target?.locked || target?.company ? targetFirst : target?.label} directly.</>
      )
    ) : (
      <>
        {target?.label} at {name} is in your {level === "known" ? "contacts" : "network"}
        {route.decides ? ", and decides on fractional hires" : ""}.{level === "known" ? " You have not met yet." : ""}
      </>
    )
  ) : (
    <>
      <b>
        {numWord(between)} {between === 1 ? "introduction" : "introductions"}
      </b>{" "}
      away from {target?.company || target?.locked ? name : `${whoAt} at ${name}`}.
    </>
  );
  /**
   * The route in words, before any drawing: from the route itself once it is here, else from Warm paths' own list
   * (WarmRow.route, loaded with the page and the row Home's "ready" reads), so who to approach shows even while the
   * drawing is slow or failed.
   */
  const text: RouteText | null = route ? routeTextOf(route) : rowOf?.route ?? null;
  const mapState: MapState = mapStateOf(way, slow);

  return (
    <>
    <div className="u3 u3-backbar">
      <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => (cameHere ? goBack(() => setView("home")) : setView("home"))} data-back-home>
        <Ic n="back" />
        {cameHere ? "Back" : "Back to your warm paths"}
      </button>
    </div>
    <PageShell template="list">
      <div className="u3-wrap">
        <Band title="Warm Paths" lede={title === NO_OWN_TITLE ? <>{title} {lede}</> : lede} />

            <div className="wp-bar">
              <div className="wp-pickbox">
                <button type="button" className="wp-pick" aria-haspopup="listbox" aria-expanded={pick} onClick={() => setPick((x) => !x)}>
                  {i ? <CoLogo i={i} s={34} /> : <span />}
                  <span>
                    <b>{pickName}</b>
                    <small>{i ? coLine(i) : way.data?.facts ?? ""}</small>
                  </span>
                  <Ic n="down" />
                </button>
                {pick && (
                  <>
                    <div className="m-menu-scrim" onClick={() => setPick(false)} />
                    <div className="m-menu wp-menu" role="listbox" aria-label={`Companies with a way in: ${rows.length}`}>
                      {rows.map((r) => {
                        const ri = c.byId.get(r.id);
                        return (
                          <button key={r.id} type="button" role="option" aria-selected={r.id === id} onClick={() => (setCo(r.id), setPick(false))}>
                            {ri ? <CoLogo i={ri} s={28} /> : <Ic n="building" />}
                            <span>
                              <b>{r.name}</b>
                              <small>{r.via}</small>
                            </span>
                          </button>
                        );
                      })}
                      {!rows.length && <p className="m-small" style={{ padding: 10 }}>No other company has a way in through someone yet.</p>}
                    </div>
                  </>
                )}
              </div>
              <div className="m-toolbar">
                {route && type && kindWord && (
                  <Chip kind={cold ? "soft" : "gold"} sm title={PATH_LEVEL_HINT[level ?? "cold"]}>
                    <span className="wp-type" data-route-type={type} data-path-level={level ?? undefined} data-level-word={level ? PATH_LEVEL_WORDS[level] : undefined}>
                      {kindWord}
                    </span>
                  </Chip>
                )}
                <span className="wp-tools">
                  <button type="button" className="m-btn m-btn-secondary" onClick={() => setReach(true)} data-rm-search>
                    <Ic n="search" />
                    Find someone
                  </button>
                  <button type="button" className="m-btn m-btn-secondary" onClick={() => setView("requests")} data-rm-requests-open>
                    Requests
                  </button>
                </span>
              </div>
            </div>

            {/* Gmail was busy with a note to this company: Merlin tries again, and the page says so (audit b7). */}
            <SendRetry company={id} />

            {/* The route in words while the drawing is on its way (or failed): once the map is here, its panel says the same. */}
            {text && id && (!route || mapState !== "ready") && (
              <TextRoute
                t={text}
                company={name}
                act={
                  route
                    ? // The button says what it opens, a note drafted to the person ("Draft a note to Pat"), in the same words as
                      // before the drawing is here: never "Discuss opportunity" for a draft (owner release gate 2026-12-04).
                      { label: routeLines(text, name).act, icon: "send", go: () => (directNamed && !noneRef.current ? setNoteTo(true) : setAsk(true)) }
                    : {
                        label: routeLines(text, name).act,
                        icon: "send",
                        go: () => {
                          const p = text.through ?? (text.decider.company ? null : text.decider);
                          if (!p) return c.openCompany(id);
                          const at = !text.through;
                          setTextNote({ companyId: at ? id : null, label: p.label, named: !p.locked, sub: p.sub, how: [howWords(text.how) ?? ""] });
                        },
                      }
                }
              />
            )}
            {mapState === "loading" || mapState === "slow" || mapState === "failed" ? (
              <MapWait state={mapState} hasText={!!text} onRetry={() => void way.reload()} />
            ) : route ? (
              <>
                {/* The relationship map (RelMap.tsx): Map or Compare, Top path only or Show all, the selected introduction's evidence and its one button. */}
                <div data-map-state="ready">
                  <RelMap
                    routes={routes}
                    way={way.data}
                    companyId={id!}
                    company={name}
                    i={i}
                    sel={a}
                    onSel={setAlt}
                    onAsk={(r) => {
                      const k = routes.indexOf(r);
                      if (k >= 0) setAlt(k);
                      setAsk(true);
                    }}
                    rows={rows}
                    onCompany={(to) => setCo(to)}
                    onSignal={i ? () => c.openCompany(i.c.id) : undefined}
                    signal={roleSignal(targets.rows.find((r) => r.i.c.id === id)?.role ?? null)}
                  />
                </div>
                {(way.data?.peers ?? 0) > 0 && (
                  <p className="m-sub wp-fellows">
                    <Ic n="info" />
                    {way.data!.peers} fellow fractional{way.data!.peers > 1 ? "s" : ""} on Merlin {way.data!.peers > 1 ? "serve" : "serves"} companies like this one. Only members who opted in are counted.
                  </p>
                )}
              </>
            ) : (
              <section className="m-panel">
                <div className="empty">
                  <b>No warm path to {name} yet.</b>
                  <span className="m-sub">Pick another company, or see every company&apos;s way in.</span>
                </div>
              </section>
            )}
            <p className="wp-co">
              {i && (
                <button type="button" className="m-btn m-btn-ghost" onClick={() => c.openCompany(i.c.id)}>
                  Everything Merlin knows about {name}
                  <Ic n="arrow" />
                </button>
              )}
              {route && (
                <button type="button" className="m-btn m-btn-ghost" onClick={() => (setPlanBack("path"), setView("plan"))}>
                  The step-by-step plan
                  <Ic n="arrow" />
                </button>
              )}
              <button type="button" className="m-btn m-btn-ghost" onClick={() => setView("all")}>
                {/* Not the warm-path count: every company that fits, warm or not, and the button says so (QA audit DATA-6). */}
                <span data-every-way={allN}>{everyWayWords(allN)}</span>
                <Ic n="arrow" />
              </button>
            </p>
      </div>
      {/* Someone named at the company, nobody in between: the same note as the company page's Draft a note to them. */}
      {noteTo && target && <PersonDraftSheet r={nodeRef(target)} onClose={() => setNoteTo(false)} onNone={() => ((noneRef.current = true), setNoteTo(false), setAsk(true))} />}
      {/* Before the drawing: the note to the first person on the route in words. With no note to draft, their company's page has every way to reach them. */}
      {textNote && !route && <PersonDraftSheet r={textNote} onClose={() => setTextNote(null)} onNone={() => (setTextNote(null), id ? c.openCompany(id) : undefined)} />}
      {reachSheet}
      {ask && route && id && (
        <AskSheet
          route={route}
          company={name}
          companyId={id}
          onClose={() => setAsk(false)}
          onSent={() => void markRoute(toast, id, route)}
        />
      )}
    </PageShell>
    </>
  );
}

/** How long the drawing may take before the page says so (the route in words stays up). */
export const MAP_SLOW_MS = 4000;
export const MAP_SLOW_TEXT = "The map is still loading. Your way in is below.";
export const MAP_SLOW_NO_TEXT = "The map is taking a while.";

/**
 * The route in words, above the drawing: who to go through, how the member knows them, who decides, and the one next
 * action. It never waits on the drawing. Nothing is sent from here: the action drafts a note the member sends themself.
 */
export function TextRoute({ t, company, act }: { t: RouteText; company: string; act: { label: string; icon: "send" | "cal"; go: () => void } }) {
  const l = routeLines(t, company);
  return (
    <section className="m-panel wp-text" aria-label={`Your warm path at ${company}`} data-text-route={l.to}>
      <ol className="wp-text-l">
        <li>
          <span className="m-eyebrow muted">Who to approach</span>
          <b data-route-who>{l.who}</b>
          {l.whoSub ? <span className="m-small">{l.whoSub}</span> : null}
        </li>
        <li>
          <span className="m-eyebrow muted">How you know them</span>
          <span data-route-how>{l.how}</span>
        </li>
        <li>
          <span className="m-eyebrow muted">Decision maker</span>
          <span data-route-decider>{l.decider}</span>
        </li>
      </ol>
      <button type="button" className="m-btn m-btn-primary" data-route-act onClick={act.go}>
        <Ic n={act.icon} />
        {act.label}
      </button>
    </section>
  );
}

/** Where the drawing goes while it isn't here: on its way, slow (the route in words stays above), or failed with Try again. */
export function MapWait({ state, hasText, onRetry }: { state: "loading" | "slow" | "failed"; hasText: boolean; onRetry: () => void }) {
  if (state === "failed")
    return (
      <section className="wp-mapwait" data-map-state="failed">
        <Failed what="The map" line={hasText ? "Your warm path is above. Check your connection and try again." : "Check your connection and try again."} retry={onRetry} />
      </section>
    );
  return (
    <section className="m-panel wp-mapwait" data-map-state={state} aria-live="polite">
      {state === "slow" ? (
        <div className="empty">
          <b>{hasText ? MAP_SLOW_TEXT : MAP_SLOW_NO_TEXT}</b>
          <span className="m-sub">The drawing shows here when it is ready.</span>
        </div>
      ) : (
        <Wait line="Drawing your way in" shape="lines" rows={4} />
      )}
    </section>
  );
}

/** The drafted ask (the route's first step), editable, opened in the member's own mail or copied. Never sent from here. */
export function AskSheet({ route, company, companyId, onClose, onSent }: { route: RouteView; company: string; companyId: string; onClose: () => void; /** The member says the note went out (asked in the sheet once it is copied or opened in their mail). */ onSent: () => void }) {
  const step = route.steps.find((s) => s.note) ?? route.steps[0];
  // From Home's plan: the note first, one way to send it, and an ask that names who to meet, never the seat that may be empty.
  const plan = usePlanNote();
  const routeNote = step?.note ? (plan && route.between > 0 ? { ...step.note, body: askByName(step.note.body, meetWords(route.nodes, company), company) } : step.note) : null;
  // Their address: the route's own, else the member's own for them from any source (app/post/recipient.ts).
  const noteName = routeNote && !/^(their|whoever)\b/i.test(routeNote.to) ? routeNote.to : null;
  // From Home's plan a note straight to them has the title every such note has (MoveNote.tsx); an ask keeps its own.
  const planTitle = plan && noteName && route.between === 0 ? noteTitle(noteName.split(" ")[0], shortTitle(titleOf(route.nodes[route.nodes.length - 1]))) : null;
  // Enrich with Clay for them where there is no address: their record, or the member's own contact (app/post/recipient.ts).
  const clayAt = useClayTarget({ companyId, name: noteName });
  const own = useRecipientEmail({ given: routeNote?.email, companyId, name: noteName, clayAt });
  const site = useContext(NoteSite);
  const note = routeNote ? { ...routeNote, body: withSite(routeNote.body, site), email: own?.email ?? null } : null;
  // One note a person (lib/personDrafts.ts): the same note to them wherever the member opens it, as they left it.
  const key = note ? personDraftKey(companyId, note.to) : null;
  const kept = usePersonDraft(key);
  const [subject, setSubject] = useState(kept.draft?.subject ?? note?.subject ?? "");
  const [body, setBody] = useState(kept.draft ? withSite(kept.draft.body, site) : note?.body ?? "");
  const keptSeen = useRef(!!kept.draft || !key);
  useEffect(() => {
    if (keptSeen.current || !kept.ready) return;
    keptSeen.current = true;
    if (kept.draft && subject === (note?.subject ?? "") && body === (note?.body ?? "")) (setSubject(kept.draft.subject), setBody(withSite(kept.draft.body, site)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kept.ready, kept.draft]);
  useEffect(() => () => (key ? flushPersonDraft(key) : undefined), [key]);
  const change = (s: string, b: string) => {
    setSubject(s);
    setBody(b);
    if (!key) return;
    if (s === (note?.subject ?? "") && b === (note?.body ?? "")) void clearPersonDraft(key);
    else keepPersonDraft(key, s, b);
  };
  const ownWords = !!key && (subject !== (note?.subject ?? "") || body !== (note?.body ?? ""));
  const toast = useToast();
  // On the one overlay system: focus goes in, Tab stays inside, Escape closes it, focus goes back.
  const sheetRef = useRef<HTMLDivElement>(null);
  const sentAsk = useSentAsk(() => (onSent(), onClose()), onClose, plan);
  const close = sentAsk.close;
  useLayer(sheetRef, { onEscape: close, tab: "trap", first: (root) => root.querySelector<HTMLElement>("h2") });
  const gmail = note ? gmailLink(note.email, subject, body) : null;
  // Copied or opened in their mail: the sheet asks whether it went, each time.
  const use = (before = "") => (plan?.used({ to: routeTo(route), ...asAsk(asksFirst(route)), route: route.id }), sentAsk.ask(before));
  const copy = () => void navigator.clipboard?.writeText(`${subject}\n\n${body}`).then(() => use("Note copied."), () => toast("That didn't copy. Select the note and copy it yourself.", true));
  const noteBox = <textarea value={body} maxLength={2000} onChange={(e) => change(subject, e.target.value)} aria-label="Message" />;
  const subjectBox = <SubjectBox className="wp-subj" value={subject} onChange={(v) => change(v, body)} label="Subject" />;
  const inGmail = gmail ? (
    <a className="m-btn m-btn-primary" href={gmail} target="_blank" rel="noreferrer" onClick={() => use()}>
      <Ic n="send" />
      Open in Gmail
    </a>
  ) : null;
  const copyBtn = (
    <button type="button" className={`m-btn ${gmail ? "m-btn-secondary" : "m-btn-primary"}`} onClick={copy}>
      <Ic n="copy" />
      Copy note
    </button>
  );
  const otherMail = gmail ? (
    <a className="m-btn m-btn-secondary" href={mailtoLink(note!.email, subject, body)} onClick={() => use()}>
      Another mail app
    </a>
  ) : null;
  const noMail = note && !gmail ? (
    // Their address isn't on file for the member: say so; Copy note is the way to send it.
    <div className="wp-ask-ne">
      <NoEmail first={note.to.split(" ")[0]} look="ui3" clayAt={clayAt} />
    </div>
  ) : null;
  const ownNote = ownWords && note ? (
    <p className="m-small" data-note-kept style={{ marginTop: 8 }}>
      Your version of this note is kept.{plan ? "" : ` It opens the same way wherever you write to ${note.to.split(" ")[0]}.`}{" "}
      <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => change(note.subject, note.body)}>
        Use Merlin&apos;s draft again
      </button>
    </p>
  ) : null;
  return (
    <div className="m-scrim" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div ref={sheetRef} className="m-sheet wp-ask" role="dialog" aria-modal="true" aria-labelledby="wp-ask-h">
        {sentAsk.open && note ? (
          <div className="sa-m">
            <p className="m-small">{company}</p>
            <h2 className="m-h2" id="wp-ask-h" tabIndex={-1}>
              {sentHead(note.to.split(" ")[0])}
            </h2>
            <SentCard name={note.to} sub={routeTo(route).role} body={body} said={sentAsk.said} />
            <SentButtons look="m" onYes={sentAsk.yes} onNotYet={sentAsk.notYet} />
          </div>
        ) : (
        <>
        {plan ? (
          <div className="rp-ask-top">
            <h2 className="m-h2" id="wp-ask-h" tabIndex={-1}>
              {planTitle ?? step?.title ?? `A note about ${company}`}
            </h2>
            <button type="button" className="m-iconbtn sm plain" aria-label="Close" onClick={onClose}>
              <Ic n="x" />
            </button>
          </div>
        ) : (
          <>
            <p className="m-eyebrow cobalt">{route.chain}</p>
            <h2 className="m-h2" id="wp-ask-h" tabIndex={-1} style={{ marginTop: 8 }}>
              {step?.title ?? `A note about ${company}`}
            </h2>
          </>
        )}
        {note && plan ? (
          <>
            <PlanNoteTop />
            <DontMention />
            {noteBox}
            {ownNote}
            <p className="m-small rp-to">
              To {note.to}
              {note.email ? ` · ${note.email}` : null}
            </p>
            {subjectBox}
            <div className="m-acts wp-acts rp-ways">
              {inGmail ?? copyBtn}
              <OtherWays tuck label={PLAN_WAYS}>
                {noMail}
                {gmail ? copyBtn : null}
                {otherMail}
                <button type="button" className="m-btn m-btn-secondary" data-plan-marksent onClick={() => (onSent(), onClose())}>
                  Mark as sent
                </button>
                <PlanNoteSkip />
                <p className="m-small">Nothing goes out until you press Send in your own mail.</p>
              </OtherWays>
            </div>
          </>
        ) : note ? (
          <>
            <p className="m-small" style={{ marginTop: 8 }}>
              To {note.to}
              {note.email ? ` · ${note.email}` : `. No email yet for ${note.to.split(" ")[0]}: copy the note and send it where you reach them.`} Drafted by Merlin from what you both have on file. Change anything.
            </p>
            <DontMention />
            {subjectBox}
            {noteBox}
            {ownNote}
            {noMail}
            <div className="m-acts wp-acts">
              {inGmail}
              {copyBtn}
              {otherMail}
              <button type="button" className="m-btn m-btn-ghost" onClick={onClose}>
                Close
              </button>
            </div>
            <p className="m-small" style={{ marginTop: 12 }}>
              Nothing goes out until you press Send in your own mail.
            </p>
          </>
        ) : (
          <>
            <p className="m-sub" style={{ marginTop: 10 }}>
              {step?.detail ?? route.why}
            </p>
            <div className="m-acts">
              <button type="button" className="m-btn m-btn-ghost" onClick={onClose}>
                Close
              </button>
            </div>
          </>
        )}
        </>
        )}
      </div>
    </div>
  );
}

/**
 * Which locked companies hold a way in from the member's own file (WarmView.lockedAt), described the way the member's
 * plan describes a locked company (the trial names it, CompanyRec.shownName; Free gives its industry, size and region,
 * never its name), and one action that opens them: free on the trial within the day's opens, 3 credits each on Free,
 * and Merlin asks before it spends. Who the way in is shows once a company is open. Nothing is sent from here.
 */
/** The limit at the moment it applies (CLAUDE.md): "Pick up to 12." */
export const pickWords = (n: number) => `Pick up to ${n}.`;

export function LockedWays({ ids, n, lime = true, brief }: { ids: string[]; n: number; /** The card around it already says why they are locked (warm2). */ brief?: boolean; /** Its open button is the page's one lime (else the secondary: the page has another main action). */ lime?: boolean }) {
  const c = useApp();
  const ui = useUi();
  const [busy, setBusy] = useState(false);
  const [allShown, setAllShown] = useState(false);
  /** Which ones to open, when the member can't open them all now (null: the first ones they can). */
  const [pick, setPick] = useState<string[] | null>(null);
  const me = c.me;
  const cos = ids.map((id) => c.byId.get(id)).filter((i): i is NonNullable<typeof i> => !!i && !!i.c.hidden);
  const shownCos = allShown ? cos : cos.slice(0, 5);
  if (!cos.length)
    return <span className="m-sub">Open the company to see who can introduce you. Companies lists it, and says what opening it costs before anything is spent.</span>;
  const trialLeft = me.proOpens ? me.proOpens.left : null;
  const free = trialLeft !== null || me.openAll;
  // Never offer a bulk open above what the member has (gate audit: "Open all 23 · 46 credits" to a member with 25): on Free
  // as many as the credits open now, on the trial as many as today's opens. Past that the member picks which, up to N.
  const freeOne = !free && freeCompanyNow(me) ? 1 : 0;
  const limit = trialLeft !== null ? Math.max(0, trialLeft) : free ? cos.length : freeOne + Math.floor(Math.max(0, me.credits ?? 0) / COMPANY_PRICE);
  // A company with nothing on file opens for nothing and takes no open: it never counts toward what they can open now.
  const priced = cos.filter((i) => !i.c.empty);
  const short = limit < priced.length;
  const first = () => priced.slice(0, limit).map((x) => x.c.id);
  const picked = short ? priced.filter((i) => (pick ?? first()).includes(i.c.id)).slice(0, limit) : priced;
  const take = short ? cos.filter((i) => i.c.empty || picked.includes(i)) : cos;
  const cost = free ? 0 : Math.max(0, (picked.length - freeOne) * COMPANY_PRICE);
  const label = take.length === 1 ? (cost === 0 ? "Open it free" : `Open it · ${cost} credits`) : cost === 0 ? `Open ${short ? "" : "all "}${take.length} free` : short ? `Open ${take.length} · ${cost} credits` : `Open all ${take.length} · ${cost} credits`;
  const toggle = (id: string, on: boolean) =>
    setPick((x) => {
      const cur = x ?? first();
      return on ? (cur.includes(id) || cur.length >= limit ? cur : [...cur, id]) : cur.filter((k) => k !== id);
    });
  const go = async () => {
    if (busy || !take.length) return;
    setBusy(true);
    try {
      await ui.unlockMany(
        take.map((i) => ({ entity: "company" as const, id: i.c.id, field: "identity" })),
        { cost },
      );
      // Every read that names the companies just opened, again, so the list, the people there and each company's way in
      // move at once, never only after a reload (outside test 2026-12-12: "opened" said, the list unchanged until reload).
      void loadWarm(true);
      // The member's own contacts at those companies show (and their addresses fill notes) once they are open.
      void loadKnown(true);
      void loadPaths(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {!brief && <span className="m-sub">Open {cos.length === 1 ? "it" : "them"} to see who is there.</span>}
      {!brief && !free && (
        <span className="m-small" data-locked-why>
          {LOCKED_WAYS_WHY}
        </span>
      )}
      {short && limit > 0 ? (
        <span className="m-small wp-pick-limit" data-pick-limit={limit}>
          {pickWords(limit)}
          {trialLeft !== null ? ` ${trialLeft === 1 ? "One open is" : `${trialLeft} opens are`} left today.` : ` You have ${me.credits ?? 0} ${(me.credits ?? 0) === 1 ? "credit" : "credits"}, and each company opens for ${COMPANY_PRICE}.`}
        </span>
      ) : null}
      <ul className="wp-locked-list" data-locked-shown={shownCos.length}>
        {shownCos.map((i) => {
          const on = take.some((x) => x.c.id === i.c.id);
          return (
            <li key={i.c.id}>
              {short && limit > 0 && !i.c.empty ? (
                // More than the member can open now: they pick which, up to the limit, said above the list ("Pick up to 12").
                <label className="wp-locked-pick">
                  <input type="checkbox" checked={on} disabled={!on && picked.length >= limit} onChange={(e) => toggle(i.c.id, e.target.checked)} />
                  <b>{coTitle(i)}</b>
                  {coFacts(i) ? <span className="m-small">{brief ? "" : " · "}{coFacts(i)}</span> : null}
                </label>
              ) : (
                <>
                  <b>{coTitle(i)}</b>
                  {coFacts(i) ? <span className="m-small">{brief ? "" : " · "}{coFacts(i)}</span> : null}
                </>
              )}
            </li>
          );
        })}
        {n > cos.length ? <li className="m-small">and {n - cos.length} more in Companies, under Ways in</li> : null}
      </ul>
      {/* Every one of them, in place (owner beta 2026-12-04: never a list cut at five with nowhere to see the rest). */}
      {cos.length > 5 ? (
        <button type="button" className="m-btn m-btn-secondary m-btn-sm" aria-expanded={allShown} onClick={() => setAllShown((x) => !x)} data-see-all-locked>
          {allShown ? "Show fewer" : `Show all ${cos.length.toLocaleString("en-US")}`}
          <Ic n="down" />
        </button>
      ) : null}
      {/* The member's plan, beside what opening them takes: "Trial: 38 opens left today". */}
      <span className="wp-plan3" data-plan-state>
        {planStateWords(me)}
      </span>
      {take.length ? (
        <button type="button" className={`m-btn ${lime ? "m-btn-primary" : "m-btn-secondary"} m-btn-sm`} disabled={busy} aria-busy={busy || undefined} onClick={() => void go()}>
          <Ic n="building" />
          {busy ? "Opening" : label}
        </button>
      ) : trialLeft !== null ? (
        <span className="m-small">{cappedCount(me.proOpens?.of)}</span>
      ) : null}
      {short && !free && limit === 0 ? (
        <span className="m-small" data-balance-note>
          {`Opening a company costs ${COMPANY_PRICE} credits. You have ${me.credits ?? 0}. Add a fact Merlin doesn't have to earn 1 credit.`}
        </span>
      ) : null}
    </>
  );
}
