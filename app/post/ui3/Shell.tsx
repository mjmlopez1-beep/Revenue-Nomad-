"use client";

/**
 * The new design's shell (RN_UI3, lib/ui3.ts): the forest navigation, the top bar, and on phones
 * and tablets the forest top bar, the tab bar and More. TradingPost draws these in place of the new
 * look's rail, header and tab bar while Me.ui3 is on; every page and address works as before.
 *
 *   Ui3Nav      the six places (navGroups.ts): Home, Crystal Ball, Companies, Warm Paths, Pipeline and Community, each
 *               with a count from real data, and Proposals and Contracts once the member can use them. The foot is a
 *               landscape behind the account row (the account menu) and its gear (Plan and credits, Settings).
 *   Ui3Top      the breadcrumb, the search, the bell, credits and Add what you know.
 *   Ui3MobileTop, Ui3TabBar, Ui3More   phones and tablets.
 */
import { keepCount, lastCount, shownCount } from "../lastCounts";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { mapPaths, warmNow } from "../growStore";
import type { Me } from "@/lib/tableTypes";
import type { NavItem2 } from "../navModel";
import type { Crumb } from "../shell/Header";
import { useApp } from "../shell/pages";
import { usePaths } from "../network/usePaths";
import { store } from "../hooks";
import { menuKeys, useLayer } from "../ui";
import { Art, MarkIcon } from "./illustrations";
import { Ic, type IconName } from "./icons";
import { warmPathsTotal } from "@/lib/paths/types";
import { useTargets, useWarmShared } from "./data";
import { usePeersWaiting } from "../peersStore";
import { usePipeline } from "../pipelineStore";
import { COMMUNITY_HOME } from "./communityHome";
import { crystalView, onCrystalView, setCrystalView, type CrystalView } from "./crystalView";
import { useLookCount } from "./lookCount";
import { askHalf, useHalf } from "./work/pipeline/new/tabAt";
import { Avatar } from "../../ui/Avatar";
import { compactCount, fullCount } from "@/lib/compactCount";
import { PHONE_MORE, PHONE_TABS, SYNTH_PAGE, UI3_GROUP_KEYS, UI3_LABEL, crumbParents, holdCount, mainKeys, menuKeyOf, showCrumb, splitSoon } from "./navGroups";
export { UI3_GROUP_KEYS, UI3_LABEL } from "./navGroups";
import dynamic from "next/dynamic";
import onDemand from "../onDemand";
import "./fonts";
import "./shell.css";

const TrailCard = onDemand((loading) => dynamic(() => import("../session/Line").then((m) => m.TrailCard), { ssr: false, loading }), { wait: null });
const ownClick = (e: React.MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/* ---------- the theme: the brand is light only ---------- */

const RAIL_KEY = "rn_ui3_nav";

/**
 * The page is marked light while the design is on (docs/brand.md: the product is light), whatever the device prefers,
 * and the mark is taken off again when it goes. There is no Theme control. A dark choice stored before the brand
 * (rn_ui3_theme) is left alone and never read.
 */
export function useUi3Light(): void {
  useEffect(() => {
    const el = document.documentElement;
    el.setAttribute("data-theme", "light");
    return () => el.removeAttribute("data-theme");
  }, []);
}

/* ---------- the items ---------- */

export interface U3Item {
  key: string;
  label: string;
  icon: IconName;
  href: string;
  count?: number | null;
  badge?: number | null;
  pill?: string | null;
  current: boolean;
  /** The new look's item it opens (navTo2), or a page key for the new design's own. */
  nav: NavItem2;
}
export interface U3Groups {
  /** The six places. */
  main: U3Item[];
  /** Proposals and Contracts, once the member can use them. */
  work: U3Item[];
  /** Behind the gear: the account's own pages. */
  more: U3Item[];
  /** Every page the member has, by its key: the phone's More and the view bar draw from it. */
  all: Map<string, U3Item>;
}

const ICON: Record<string, IconName> = {
  today: "home", radar: "sparkle", network: "network", companies: "building", warm: "route", pipeline: "pipe", alerts: "flow", proposals: "doc",
  contracts: "contract", evidence: "vault", fractionals: "team", messages: "chat", people: "person", engagements: "seat", hiring: "brief",
  agent: "bolt", rates: "trend", credits: "coin", settings: "gear", metrics: "trend", yourseats: "pin", billing: "diamond", pods: "team",
  community: "chat", plan: "coin",
};
const LABEL = UI3_LABEL;

/**
 * The counts last shown, kept for the whole visit (a part drawn again, or the full table on its way,
 * shows these instead of a partial count).
 */
let held: { companies: number | null; warm: number | null } = { companies: null, warm: null };
/** The member whose counts `held` started from (the ones kept in this browser from the page before: lastCounts.ts). */
let heldFor: string | null = null;
/**
 * Who the counts are for and whether everything the badges are worked out from has loaded (the whole table): the frame
 * says so as it draws, just before useUi3Groups (countsFor). Until settled, a badge with no number yet shows the one
 * last shown.
 */
let countsMember: string | null = null;
let countsSettled = true;
export const countsFor = (member: string | null, settled: boolean) => ((countsMember = member), (countsSettled = settled));

/**
 * The nav's counts, from real data: people the member knows, Opportunities, companies with a way in.
 * Each has one source, the same list its page shows, and is worked out only once everything it reads
 * has loaded (the whole table, ways in, Warm Paths' list, the pipeline). Until then the last count
 * shown holds (holdCount), so a badge never reads 1, then 7, then 1 on one visit (owner audit 2026-12-03).
 */
function useCounts() {
  const member = countsMember;
  // A full page load starts from the counts the page before last showed, so the sidebar never goes blank and fills in
  // again (owner audit 2026-12-10, UX-5). Each is replaced the moment its own read lands.
  if (member && heldFor !== member) {
    heldFor = member;
    held = { companies: lastCount(member, "companies"), warm: lastCount(member, "warm") };
  }
  const t = useTargets();
  const warm = useWarmShared();
  const paths = usePaths();
  const pipe = usePipeline(true);
  const mapRead = useSyncExternalStore(mapPaths.sub, mapPaths.get, () => null);
  const nowRead = useSyncExternalStore(mapPaths.sub, warmNow.get, () => null);
  // Warm paths that starts with who to go after now (RN_WARM2) has its own number; else the map's.
  const mapN = paths.view?.now !== undefined ? nowRead : mapRead;
  const warmReady = !!warm.data || warm.off || warm.failed;
  const targetsReady = !t.loading && paths.ready && warmReady && (!!pipe.view || pipe.failed);
  const next = {
    companies: holdCount(held.companies, targetsReady, t.opps.length),
    // The one warm-paths number in layers (rel21): the same your map, Home's tile, the weekly email and the bell show
    // (lib/paths/layers.ts, over GET /api/paths' `warm`). Counts only, never a locked company's name.
    // Once Warm Paths' page has read its map, its own count (growStore mapPaths): the badge and the page body never disagree.
    warm: holdCount(held.warm, paths.ready, mapN ?? warmPathsTotal(paths.view)),
  };
  useEffect(() => {
    held = next;
    keepCount(member, "companies", next.companies);
    keepCount(member, "warm", next.warm);
  });
  return next;
}

export function useUi3Groups(nav2: NavItem2[], current: string | null, hrefOf: (k: string) => string, billing = false, cases = false): U3Groups {
  const member = countsMember;
  const settled = countsSettled;
  const counts = useCounts();
  const radarLive = nav2.find((n) => n.key === "radar")?.count ?? null;
  const msgLive = nav2.find((n) => n.key === "messages")?.count ?? null;
  // A badge is known once the table is in, or as soon as its own read gave a number.
  const radarBadge = shownCount(settled || radarLive != null, radarLive, lastCount(member, "radarBadge"));
  const msgBadge = shownCount(settled || msgLive != null, msgLive, lastCount(member, "msgBadge"));
  // Referrals and team-ups waiting for the member (peersStore.ts), on the Referrals tab and in Community's own number.
  const refLive = usePeersWaiting();
  const refBadge = shownCount(refLive != null, refLive, lastCount(member, "refBadge"));
  useEffect(() => {
    if (refLive != null) keepCount(member, "refBadge", refLive);
  }, [member, refLive]);
  useEffect(() => {
    if (settled || radarLive != null) keepCount(member, "radarBadge", radarLive);
    if (settled || msgLive != null) keepCount(member, "msgBadge", msgLive);
  }, [member, settled, radarLive, msgLive]);
  return useMemo(() => {
    const by = new Map(nav2.map((n) => [n.key, n]));
    const synth = (key: string, page: string): NavItem2 => ({ key, label: LABEL[key] ?? key, group: "top", icon: "home", href: hrefOf(page), page: page as NavItem2["page"], current: false });
    // Each item's count where the menu shows one, from real data. Nothing else has a number.
    const extra: Record<string, Partial<U3Item>> = {
      radar: { badge: radarBadge },
      companies: { count: counts.companies },
      warm: { count: counts.warm },
      pipeline: { count: by.get("pipeline")?.count ?? null },
      // New messages and referrals waiting show on Community as one number, and each on its own tab inside it.
      community: { badge: (msgBadge ?? 0) + (refBadge ?? 0) || null },
      messages: { badge: msgBadge },
      referrals: { badge: refBadge },
    };
    const on = menuKeyOf(current, cases);
    const mk = (key: string): U3Item | null => {
      // The plan is listed only while billing is live; Plan and credits then opens on Credits and usage.
      if (key === "billing" && !billing) return null;
      const page = key === "plan" && !billing ? "credits" : SYNTH_PAGE[key];
      const n = by.get(key) ?? (page ? synth(key, page) : null);
      if (!n) return null;
      return { key, label: LABEL[key] ?? n.label, icon: ICON[key] ?? "home", href: n.href, count: null, pill: n.pill?.kind === "plan" || n.pill?.text === "Coming soon" ? n.pill.text : null, current: current === key || on === key, nav: n, ...extra[key] };
    };
    // Coming soon pages are not in the menu at all (owner, Dec 22, 2026): each comes back the day the member can use it.
    const group = (keys: readonly string[]) => splitSoon(keys.map(mk).filter((x): x is U3Item => !!x)).live;
    const all = new Map(group([...new Set([...Object.keys(LABEL), ...nav2.map((n) => n.key)])]).map((x) => [x.key, x]));
    return { main: cases ? group(mainKeys(true)) : group(UI3_GROUP_KEYS.main), work: group(UI3_GROUP_KEYS.work), more: group(UI3_GROUP_KEYS.more), all };
  }, [nav2, current, hrefOf, billing, cases, counts.companies, counts.warm, radarBadge, msgBadge, refBadge]);
}

/** What is new in a place, in the menu: the short number, the exact one in its label. */
function NewBadge({ it }: { it: U3Item }) {
  return it.badge ? <span className="m-badge" aria-label={`${fullCount(it.badge)} new`} title={fullCount(it.badge)}>{compactCount(it.badge)}</span> : null;
}

function NavLink({ it, onNav, cls }: { it: U3Item; onNav: (n: NavItem2) => void; cls: string }) {
  return (
    <a
      className={cls}
      href={it.href}
      title={it.label}
      aria-current={it.current ? "page" : undefined}
      data-nav={it.key}
      onClick={(e) => {
        if (!ownClick(e)) return;
        e.preventDefault();
        onNav(it.nav);
      }}
    >
      <Ic n={it.icon} />
      <span className="u3-nl">{it.label}</span>
      {it.badge ? <NewBadge it={it} /> : it.pill ? <span className="u3-pill">{it.pill}</span> : it.count != null && it.count > 0 ? <span className="m-count" title={fullCount(it.count)}>{compactCount(it.count)}</span> : null}
    </a>
  );
}

/** Deals and Money under Pipeline, in the look of Dec 28, 2026 (RN_BI): nothing while it is off, and only Pipeline's own line without Money. */
function Halves({ it, onNav }: { it: U3Item; onNav: (n: NavItem2) => void }) {
  const { view } = usePipeline(false);
  const at = useHalf();
  if (!view?.bi || !view.money) return null;
  return (
    <>
      {(["deals", "money"] as const).map((k) => (
        <a
          key={k}
          className="m-nav-item u3-half"
          href={it.href}
          data-half={k}
          aria-current={it.current && at === k ? "true" : undefined}
          onClick={(e) => {
            if (!ownClick(e)) return;
            e.preventDefault();
            askHalf(k);
            if (!it.current) onNav(it.nav);
          }}
        >
          <span className="u3-nl">{k === "deals" ? "Deals" : "Money"}</span>
        </a>
      ))}
    </>
  );
}

/** Signals, Lookalikes and Visitors under Crystal Ball (RN_CRYSTAL_MENU), there whenever Pipeline's two are. A number stands at the one it counts, never at Crystal Ball too. */
const CRYSTAL_LINES: readonly { key: CrystalView; label: string }[] = [{ key: "signals", label: "Signals" }, { key: "lookalikes", label: "Lookalikes" }, { key: "looking", label: "Visitors" }];
function CrystalLines({ it, visitors, onNav }: { it: U3Item; visitors: boolean; onNav: (n: NavItem2) => void }) {
  const view = useSyncExternalStore(onCrystalView, crystalView, () => "signals" as const);
  const at = view === "looking" && !visitors ? "signals" : view;
  // Read while they are in Crystal Ball, as its tab does: the count also decides which companies this month's names go to.
  const seen = useLookCount(visitors && it.current);
  return (
    <>
      {CRYSTAL_LINES.filter((x) => x.key !== "looking" || visitors).map((x) => (
        <a
          key={x.key}
          className="m-nav-item u3-half"
          href={x.key === "looking" ? `${it.href}${it.href.includes("?") ? "&" : "?"}look=1` : it.href}
          data-crystal-line={x.key}
          aria-current={it.current && at === x.key ? "true" : undefined}
          onClick={(e) => {
            if (!ownClick(e)) return;
            e.preventDefault();
            setCrystalView(x.key);
            if (!it.current) onNav(it.nav);
          }}
        >
          <span className="u3-nl">{x.label}</span>
          {x.key === "signals" ? <NewBadge it={it} /> : x.key === "looking" && seen ? (
            <span className="m-badge" aria-label={`${fullCount(seen)} ${seen === 1 ? "company" : "companies"} looked at you`} title={fullCount(seen)}>{compactCount(seen)}</span>
          ) : null}
        </a>
      ))}
    </>
  );
}

/** Messages, Fractionals, Referrals and Pods under Community while the member is in it (RN_COMM3): the same places, addresses and numbers as the tabs over the page (ViewBar.tsx). */
const COMMUNITY_LINES = ["messages", "fractionals", "referrals", "pods"];
function CommunityLines({ groups, onNav }: { groups: U3Groups; onNav: (n: NavItem2) => void }) {
  return (
    <>
      {COMMUNITY_LINES.map((k) => groups.all.get(k)).map((it) =>
        it ? (
          <a
            key={it.key}
            className="m-nav-item u3-half"
            href={it.href}
            data-line={it.key}
            aria-current={it.current ? "true" : undefined}
            onClick={(e) => {
              if (!ownClick(e)) return;
              e.preventDefault();
              // On a page inside it (a pod, Referral partners): back to where the line itself opens.
              if (it.current) window.dispatchEvent(new CustomEvent(COMMUNITY_HOME, { detail: it.key }));
              else onNav(it.nav);
            }}
          >
            <span className="u3-nl">{it.label}</span>
            {it.badge ? <NewBadge it={it} /> : null}
          </a>
        ) : null,
      )}
    </>
  );
}

/* ---------- the navigation ---------- */

export function Ui3Nav({
  groups,
  me,
  onNav,
  onHome,
  onAccount,
  accountRef,
  onGear,
  gearRef,
  folded = false,
}: {
  groups: U3Groups;
  me: Me;
  onNav: (n: NavItem2) => void;
  onHome: () => void;
  onAccount: () => void;
  accountRef: RefObject<HTMLButtonElement | null>;
  onGear: () => void;
  gearRef: RefObject<HTMLButtonElement | null>;
  /** Folded to its icons for now, whatever the member's own choice: inside a pod, the pod rail sits beside it. */
  folded?: boolean;
}) {
  const sub = me.title || (me.function ? `Fractional ${me.function}` : "Member");
  // The sidebar folds to a 72px icon rail only when the member folds it (kept in this browser). It is the same on every
  // page: it never folds by itself on Pipeline (owner audit 2026-12-03, fix 14).
  const [pref, setPref] = useState<string | null>(null);
  useEffect(() => {
    setPref(store.get(RAIL_KEY));
  }, []);
  const rail = pref === "rail" || folded;
  // The list scrolls on a short screen (its bar is hidden): a fade at
  // the foot says there is more below, so nothing sits clipped under the account row (audit 2026-12-04).
  const listRef = useRef<HTMLElement>(null);
  const [below, setBelow] = useState(false);
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const look = () => setBelow(el.scrollHeight - el.scrollTop - el.clientHeight > 4);
    look();
    el.addEventListener("scroll", look, { passive: true });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(look);
    ro?.observe(el);
    return () => (el.removeEventListener("scroll", look), ro?.disconnect());
  }, [groups.main.length, groups.work.length]);
  useEffect(() => {
    document.documentElement.classList.toggle("u3-railed", rail);
    return () => document.documentElement.classList.remove("u3-railed");
  }, [rail]);
  const flip = () => {
    const v = rail ? "full" : "rail";
    store.set(RAIL_KEY, v);
    setPref(v);
  };
  return (
    <aside className={`m-nav u3${rail ? " u3-rail" : ""}`} aria-label="Main">
      <Art name="navLand" className="m-nav-art" />
      <a
        className="m-brand"
        aria-label="Merlin, home"
        href="/"
        onClick={(e) => {
          if (!ownClick(e)) return;
          e.preventDefault();
          onHome();
        }}
      >
        <MarkIcon color="#f6f2e8" />
        <span className="u3-bw">Merlin</span>
      </a>
      {folded ? null : (
        <button type="button" className="u3-railbtn" onClick={flip} aria-label={rail ? "Expand the sidebar" : "Collapse the sidebar"} title={rail ? "Expand the sidebar" : "Collapse the sidebar"}>
          <Ic n="panel" />
        </button>
      )}
      <nav className={`u3-navlist${below ? " u3-below" : ""}`} aria-label="Pages" ref={listRef}>
        {[...groups.main, ...groups.work].map((it) => {
          const lines = !!me.comm3 && it.key === "community" && it.current && !rail;
          const crystal = !!me.crystalMenu && it.key === "radar" && !rail;
          return (
            <Fragment key={it.key}>
              <NavLink it={lines || crystal ? { ...it, badge: null } : it} onNav={onNav} cls="m-nav-item" />
              {crystal && <CrystalLines it={it} visitors={!!me.visitors} onNav={onNav} />}
              {it.key === "pipeline" && !rail && <Halves it={it} onNav={onNav} />}
              {lines && <CommunityLines groups={groups} onNav={onNav} />}
            </Fragment>
          );
        })}
      </nav>
      {me.session && !rail && !groups.main.some((it) => it.key === "today" && it.current) ? <TrailCard me={me.session} /> : null}
      <div className="m-nav-foot m-account">
        <button type="button" className="m-user" ref={accountRef} onClick={onAccount} aria-haspopup="menu" aria-label={`Your account: ${me.name || "you"}${sub ? ` ${sub}` : ""}`}>
          <Avatar className="m-av" name={me.name || "You"} id={me.id} pic={me.picture} px={38} label="" />
          <span className="u3-ellip">
            <b>{me.name}</b>
            <small>{sub}</small>
          </span>
        </button>
        <button type="button" className="m-gear" ref={gearRef} onClick={onGear} aria-label="Your account and settings" aria-haspopup="menu">
          <Ic n="gear" />
        </button>
      </div>
    </aside>
  );
}

/* ---------- the gear's menu: the rest of Merlin ---------- */

/** `onSignOut`: Sign out for this device, last in the menu (owner QA audit 2026-12-10, SEC-2: this menu had none). */
export function Ui3GearMenu({ groups, anchor, onNav, onClose, onSignOut }: { groups: U3Groups; anchor: HTMLElement; onNav: (n: NavItem2) => void; onClose: () => void; onSignOut?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; bottom: number } | null>(null);
  useEffect(() => {
    const r = anchor.getBoundingClientRect();
    setPos({ left: Math.max(8, r.left), bottom: window.innerHeight - r.top + 8 });
    const out = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && !anchor.contains(e.target as Node) && onClose();
    document.addEventListener("mousedown", out);
    return () => document.removeEventListener("mousedown", out);
  }, [anchor, onClose]);
  // On the one overlay system: focus on its first item, Escape and Tab close it, focus back on the gear.
  useLayer(ref, { onEscape: onClose, tab: "close", first: (root) => root.querySelector<HTMLElement>("button"), restore: () => anchor });
  return (
    <div className="m-menu u3 u3-gear" role="menu" ref={ref} onKeyDown={menuKeys} style={pos ? { position: "fixed", left: pos.left, bottom: pos.bottom } : { visibility: "hidden" }}>
      {groups.more.map((it) => (
        <button key={it.key} type="button" role="menuitem" onClick={() => (onClose(), onNav(it.nav))} aria-current={it.current ? "page" : undefined}>
          <Ic n={it.icon} />
          <span>
            <b>{it.label}</b>
          </span>
        </button>
      ))}
      {onSignOut && (
        <>
          <div className="u3-menu-sec u3-menu-rule" aria-hidden="true" />
          <button type="button" role="menuitem" onClick={() => (onClose(), onSignOut())}>
            <Ic n="logout" />
            <span>
              <b>Sign out</b>
            </span>
          </button>
        </>
      )}
    </div>
  );
}

/* ---------- the top bar ---------- */

/**
 * The breadcrumb. Home has none. A parent with no room is left out whole (the page's own title stays),
 * never cut to a letter: the parents' full width is measured, and they come back when the bar is wide
 * enough again (owner audit 2026-12-03, fix 14).
 */
export function Crumbs({ crumbs, title }: { crumbs: Crumb[]; title: string }) {
  const ref = useRef<HTMLElement>(null);
  const [room, setRoom] = useState(true);
  /** The width the whole breadcrumb needs with its parents, measured while they show. */
  const need = useRef(0);
  const key = crumbs.map((c) => c.label).join("\u0001") + "\u0002" + title;
  useLayoutEffect(() => {
    setRoom(true);
    need.current = 0;
  }, [key]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !crumbs.length || typeof ResizeObserver === "undefined") return;
    const fit = () => {
      if (room) {
        const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
        const kids = [...el.children] as HTMLElement[];
        need.current = kids.reduce((n, k) => n + k.scrollWidth, 0) + gap * Math.max(0, kids.length - 1);
      }
      const ok = need.current <= el.clientWidth + 1;
      if (ok !== room) setRoom(ok);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [room, key, crumbs.length]);
  if (!showCrumb(crumbs, title)) return <div className="m-crumb" aria-hidden />;
  return (
    <nav className="m-crumb" aria-label="Breadcrumb" ref={ref}>
      {crumbParents(crumbs, title, room).map((c) => (
        <span key={c.label} className="u3-cr">
          {c.href && c.go ? (
            <a
              href={c.href}
              onClick={(e) => {
                if (!ownClick(e)) return;
                e.preventDefault();
                c.go!();
              }}
            >
              {c.label}
            </a>
          ) : (
            <span>{c.label}</span>
          )}
          <Ic n="right" />
        </span>
      ))}
      <b aria-current="page">{title}</b>
    </nav>
  );
}

export function Ui3Top({ crumbs, title, pipeline, search, actions, hosts }: { crumbs: Crumb[]; title: string; /** Pipeline itself, not a view inside it: the bar names the half that is open, Deals or Money, as the menu does. */ pipeline?: boolean; search?: ReactNode; actions?: ReactNode; hosts?: ReactNode }) {
  const { view } = usePipeline(false);
  const half = useHalf();
  const named = pipeline && view?.bi && view.money ? (half === "money" ? "Money" : "Deals") : title;
  return (
    <header className="m-top u3">
      <Crumbs crumbs={crumbs} title={named} />
      <div className="m-sp" />
      {search && <div className="m-search u3-search">{search}</div>}
      {actions && <div className="u3-acts">{actions}</div>}
      {hosts}
    </header>
  );
}

/* ---------- phones and tablets ---------- */

export function Ui3MobileTop({ onHome, search, actions, onAccount, accountRef, hosts }: { onHome: () => void; search: ReactNode; actions?: ReactNode; onAccount: () => void; accountRef: RefObject<HTMLButtonElement | null>; hosts?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) box.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, [open]);
  return (
    <>
      <header className="m-mtop u3">
        <a
          className="m-brand"
          aria-label="Merlin, home"
          href="/"
          onClick={(e) => {
            if (!ownClick(e)) return;
            e.preventDefault();
            onHome();
          }}
        >
          <MarkIcon color="#f6f2e8" />
          Merlin
        </a>
        <div className="m-sp" />
        <button type="button" className="m-iconbtn u3-msbtn" aria-label={open ? "Close search" : "Search"} aria-expanded={open} onClick={() => setOpen((x) => !x)}>
          <Ic n={open ? "x" : "search"} />
        </button>
        {actions && <div className="u3-macts">{actions}</div>}
        <button type="button" className="m-iconbtn" aria-label="Your account" aria-haspopup="menu" ref={accountRef} onClick={onAccount}>
          <Ic n="user" />
        </button>
        {hosts}
      </header>
      {open && (
        <div
          className="u3-msearch u3"
          ref={box}
          // A match picked, or Enter (the results page): the layer closes, so the record or the results show. Look up and Try again stay open for their answer.
          onClickCapture={(e) => {
            const opt = (e.target as HTMLElement).closest(".gs-opt");
            if (opt && !opt.hasAttribute("data-stay")) setTimeout(() => setOpen(false), 0);
          }}
          onKeyDownCapture={(e) => {
            if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
            const input = e.target;
            const on = input.getAttribute("aria-activedescendant");
            const opt = on ? document.getElementById(on) : null;
            if (input.value.trim().length >= 2 && !opt?.hasAttribute("data-stay")) setTimeout(() => setOpen(false), 0);
          }}
        >
          <div className="m-search u3-search">{search}</div>
        </div>
      )}
    </>
  );
}

export function Ui3TabBar({ groups, onNav, onMore, moreOpen, moreRef }: { groups: U3Groups; onNav: (n: NavItem2) => void; onMore: () => void; moreOpen: boolean; moreRef: RefObject<HTMLButtonElement | null> }) {
  const tabs = PHONE_TABS.map((k) => groups.main.find((x) => x.key === k)).filter((x): x is U3Item => !!x);
  const onTab = tabs.some((t) => t.current);
  // What waits behind More shows on it (an unread message), so it is never missed on a phone.
  const waits = groups.main.filter((x) => !PHONE_TABS.includes(x.key)).reduce((n, x) => n + (x.badge ?? 0), 0);
  return (
    <nav className="m-tabbar u3" aria-label="Main">
      {tabs.map((t) => (
        <a
          key={t.key}
          href={t.href}
          aria-current={t.current ? "page" : undefined}
          data-nav={t.key}
          onClick={(e) => {
            if (!ownClick(e)) return;
            e.preventDefault();
            onNav(t.nav);
          }}
        >
          <span className="ti">
            <Ic n={t.icon} />
          </span>
          {t.label}
          {t.badge ? <span className="bd" aria-label={`${fullCount(t.badge)} new`} title={fullCount(t.badge)}>{compactCount(t.badge)}</span> : null}
        </a>
      ))}
      <button type="button" ref={moreRef} aria-expanded={moreOpen} aria-current={!onTab && !moreOpen ? "page" : undefined} onClick={onMore} data-nav="more">
        <span className="ti">
          <Ic n="grid" />
        </span>
        More
        {waits ? <span className="bd" aria-label={`${fullCount(waits)} new`} title={fullCount(waits)}>{compactCount(waits)}</span> : null}
      </button>
    </nav>
  );
}

/** Everything the bar does not hold, by name, so no page is more than two taps away. */
export function Ui3More({ groups, onNav, onClose }: { groups: U3Groups; onNav: (n: NavItem2) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // On the one overlay system: focus on its first page, Tab stays inside, Escape closes it, focus back on More.
  useLayer(ref, { onEscape: onClose, tab: "trap", first: (root) => root.querySelector<HTMLElement>("a,button") });
  return (
    <div className="m-scrim u3" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="m-sheet u3-more" role="dialog" aria-modal="true" aria-label="More" ref={ref}>
        {PHONE_MORE.map((g) => {
          const items = g.keys.map((k) => groups.all.get(k)).filter((x): x is U3Item => !!x);
          return items.length ? (
            <section key={g.title} className="u3-more-sec">
              <h2 className="m-nav-sec">{g.title}</h2>
              <div className="u3-more-grid">
                {items.map((it) => (
                  <a
                    key={it.key}
                    href={it.href}
                    aria-current={it.current ? "page" : undefined}
                    data-nav={it.key}
                    onClick={(e) => {
                      if (!ownClick(e)) return;
                      e.preventDefault();
                      onClose();
                      onNav(it.nav);
                    }}
                  >
                    <Ic n={it.icon} />
                    <span>{it.label}</span>
                    {it.badge ? <span className="m-badge" aria-label={`${fullCount(it.badge)} new`} title={fullCount(it.badge)}>{compactCount(it.badge)}</span> : it.pill ? <span className="u3-pill">{it.pill}</span> : null}
                  </a>
                ))}
              </div>
            </section>
          ) : null;
        })}
      </div>
    </div>
  );
}

/** For pages: the new design's AppCtx, plus the shell's own hooks. */
export { useApp };
