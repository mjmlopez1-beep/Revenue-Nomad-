"use client";

/**
 * The new design's shell, in the parts TradingPost places (one lazy module, loaded only with Me.ui3):
 *
 *   part "nav"     the forest navigation, and the gear's menu
 *   part "top"     the top bar: breadcrumb, search, bell, credits and Add what you know
 *   part "mtop"    phones and tablets: the forest top bar
 *   part "tabbar"  phones and tablets: the tab bar and the More sheet
 *   part "views"   the views of the place the page is in, or the way back to it (ViewBar.tsx)
 *   part "page"    one of the new design's own pages (ui3/pages.tsx), by key
 */
import { JourneyStrip } from "./Journey";
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { Me } from "@/lib/tableTypes";
import type { NavItem2 } from "../navModel";
import type { Crumb } from "../shell/Header";
import { useApp } from "../shell/pages";
import { Ui3GearMenu, Ui3More, Ui3MobileTop, Ui3Nav, Ui3TabBar, Ui3Top, useUi3Groups, useUi3Light, countsFor } from "./Shell";
import nextDynamic from "next/dynamic";
import onDemand from "../onDemand";
import type { Ui3PageKey } from "./pages";
import { retryImport } from "../retryImport";
import { Loading } from "../states";
import { PageShell } from "./frames";
// The pages load on their own: the bars and the navigation never wait for every page's code (journey R, 779px).
// While that code is on its way the page's place says so: on a slow connection it stood empty for seconds.
const PageOnItsWay = () => (
  <PageShell template="list">
    <Loading big line="Loading the page" shape="list" head pills={false} />
  </PageShell>
);
const Ui3Page = onDemand((loading) => nextDynamic(() => retryImport(() => import("./pages")).then((m) => m.Ui3Page), { ssr: false, loading }), { wait: PageOnItsWay });
import { menuCrumbs } from "./navGroups";
import { usePodNav } from "../pods/podNav";
import { PodRail } from "../pods/PodNav";
import { ViewBar } from "./ViewBar";

export interface Ui3FrameProps {
  part: "nav" | "top" | "mtop" | "tabbar" | "views" | "page";
  nav2?: NavItem2[];
  /** The key the nav marks (ui3Current). */
  current?: string | null;
  onNav?: (n: NavItem2) => void;
  me?: Me;
  onHome?: () => void;
  onAccount?: () => void;
  /** Sign out for this device, from the gear's menu. */
  onSignOut?: () => void;
  accountRef?: RefObject<HTMLButtonElement | null>;
  crumbs?: Crumb[];
  title?: string;
  search?: ReactNode;
  actions?: ReactNode;
  hosts?: ReactNode;
  moreOpen?: boolean;
  setMoreOpen?: (f: (x: boolean) => boolean) => void;
  moreRef?: RefObject<HTMLButtonElement | null>;
  page?: Ui3PageKey;
  /** The highlighted menu item and the menu's labels: the breadcrumb matches them (navGroups.ts menuCrumbs). */
  menu?: { current: string | null; label: (k: string) => string | null; /** Me.cases. */ cases?: boolean };
}

export function Ui3Frame(p: Ui3FrameProps) {
  // The "Step N of 11" banner is on Home only (owner, production audit 2026-12-07), once the path's list has folded into it (Journey.tsx).
  if (p.part === "page")
    return (
      <>
        {p.page === "home" && <StripInPage />}
        <Ui3Page k={p.page!} />
      </>
    );
  if (p.part === "top") {
    const own = (p.crumbs ?? []).filter((c) => c.label !== "Home");
    const m = p.menu ? menuCrumbs(p.menu.current, own, p.title ?? "", p.menu.label, p.menu.cases) : { crumbs: own, title: p.title ?? "" };
    return <Ui3Top crumbs={m.crumbs as Crumb[]} title={m.title} pipeline={p.menu?.current === "pipeline" && m.title === p.menu.label("pipeline")} search={p.search} actions={p.actions} hosts={p.hosts} />;
  }
  if (p.part === "mtop") return <Ui3MobileTop onHome={p.onHome!} search={p.search} actions={p.actions} onAccount={p.onAccount!} accountRef={p.accountRef!} hosts={p.hosts} />;
  return <NavParts {...p} />;
}

/**
 * The journey's next step at the top of the page itself, inside the page's own scrolling <main>, so it
 * scrolls away with the page and never sits over what the member scrolled to (beta audit: placed beside
 * the scroller it stayed pinned and covered the top of the content). Each page draws its own <main>, so
 * the strip goes in as that <main>'s first child once it is there, and again if the page swaps it.
 */
function StripThere() {
  const anchor = useRef<HTMLSpanElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const col = anchor.current?.parentElement;
    if (!col) return;
    const place = () => {
      const main = col.querySelector<HTMLElement>(":scope > main");
      if (!main) return setHost(null);
      let el = main.querySelector<HTMLElement>(":scope > .jr-strip-wrap");
      if (!el) {
        el = document.createElement("div");
        el.className = "jr-strip-wrap";
        main.prepend(el);
      }
      setHost((h) => (h === el ? h : el));
    };
    place();
    // A page that swaps its <main> (loading, then the page) gets the strip again.
    const mo = new MutationObserver(place);
    mo.observe(col, { childList: true });
    return () => {
      mo.disconnect();
      col.querySelectorAll(":scope > main > .jr-strip-wrap").forEach((e) => e.remove());
    };
  }, []);
  return (
    <>
      <span ref={anchor} hidden />
      {host && createPortal(<JourneyStrip />, host)}
    </>
  );
}

const TrailBar = onDemand((loading) => nextDynamic(() => import("../session/Line").then((m) => m.TrailBar), { ssr: false, loading }), { wait: null });
/** Not for a member of the guided first session (RN_SESSION): its five stops are their path. */
function StripInPage() {
  return useApp().me.session ? null : <StripThere />;
}

function NavParts(p: Ui3FrameProps) {
  const c = useApp();
  const hrefOf = useCallback((k: string) => c.hrefOf(k as never), [c]);
  // Plan and billing is listed while billing is live (Me.plan).
  countsFor(c.me.id, !c.waiting);
  const groups = useUi3Groups(p.nav2 ?? [], p.current ?? null, hrefOf, !!c.me.plan, !!c.me.cases);
  // The brand is light only: the page is always marked light, and there is no Theme control (Shell.tsx useUi3Light).
  useUi3Light();
  const [gear, setGear] = useState<HTMLButtonElement | null>(null);
  const [gearRef] = useState<{ current: HTMLButtonElement | null }>({ current: null });
  // Inside a pod the sidebar folds to its icons and the pod rail opens beside it (pods/PodNav.tsx); leaving the pod unfolds it.
  // In the look of Dec 28, 2026 (RN_COMM3) the menu stays as it is and the pod has its tabs on the page.
  const inPod = usePodNav();
  const pn = c.me.comm3 ? null : inPod;
  // Inside a pod its own rail leads: no views over it.
  if (p.part === "views") return pn ? null : <ViewBar cases={!!c.me.cases} groups={groups} current={p.current ?? null} onNav={p.onNav!} />;
  if (p.part === "nav")
    return (
      <>
        <Ui3Nav groups={groups} me={p.me!} onNav={p.onNav!} onHome={p.onHome!} onAccount={p.onAccount!} accountRef={p.accountRef!} onGear={() => setGear((g) => (g ? null : gearRef.current))} gearRef={gearRef} folded={!!pn} />
        {pn && <PodRail pod={pn.pod} list={pn.list} screen={pn.screen} go={pn.go} onHome={p.onHome!} />}
        {gear && <Ui3GearMenu groups={groups} anchor={gear} onNav={p.onNav!} onClose={() => setGear(null)} onSignOut={p.onSignOut} />}
      </>
    );
  return (
    <>
      {c.me.session && p.current !== "today" ? <TrailBar me={c.me.session} /> : null}
      <Ui3TabBar groups={groups} onNav={p.onNav!} onMore={() => p.setMoreOpen?.((x) => !x)} moreOpen={!!p.moreOpen} moreRef={p.moreRef!} />
      {p.moreOpen && <Ui3More groups={groups} onNav={p.onNav!} onClose={() => p.setMoreOpen?.(() => false)} />}
    </>
  );
}
