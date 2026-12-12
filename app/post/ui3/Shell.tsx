"use client";

/**
 * The new design's shell (RN_UI3, lib/ui3.ts): the forest navigation, the top bar, and on phones
 * and tablets the forest top bar, the tab bar and More. TradingPost draws these in place of the new
 * look's rail, header and tab bar while Me.ui3 is on; every page and address works as before.
 *
 *   Ui3Nav      Home, Crystal Ball and Find, then the Find group (Target Companies, Warm Paths, which
 *               holds who the member knows too, People, Seats, Hiring now, Rate benchmarks), Work (Pipeline, Your seats,
 *               Workflows, Proposals, Contracts, Evidence Bank) and Community (Fractionals, Messages),
 *               each with a count from real data. The foot is a landscape behind the account row (the
 *               account menu) and its gear (the account only: Settings, Plan and billing, Credits and
 *               usage, Agent access, Pilot metrics).
 *   Ui3Top      the breadcrumb, the search, the bell, credits and Add what you know.
 *   Ui3MobileTop, Ui3TabBar, Ui3More   phones and tablets.
 */
import { keepCount, lastCount, shownCount } from "../lastCounts";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { mapPaths } from "../growStore";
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
import { usePipeline } from "../pipelineStore";
import { Avatar } from "../../ui/Avatar";
import { compactCount, fullCount } from "@/lib/compactCount";
import { SYNTH_PAGE, UI3_GROUP_KEYS, UI3_LABEL, crumbParents, holdCount, showCrumb } from "./navGroups";
export { UI3_GROUP_KEYS, UI3_LABEL } from "./navGroups";
import "./fonts";
import "./shell.css";

const ownClick = (e: React.MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/* ---------- theme: light, dark or the system's (a per-viewer convenience) ---------- */

export type Ui3Theme = "light" | "dark" | "system";
const THEME_KEY = "rn_ui3_theme";
const RAIL_KEY = "rn_ui3_nav";
export const readTheme = (): Ui3Theme => {
  const v = store.get(THEME_KEY);
  return v === "light" || v === "dark" ? v : "system";
};
/**
 * The theme on <html> while the new design is on; taken off again when it goes.
 *
 * The brand (`light`, Me.skin) is light only: under it the page is always marked light, whatever was stored and
 * whatever the device prefers, and the menus leave the Theme control out (themeChoice). A stored "dark" darkened
 * the page's edges and nothing else before (audit 2026-12-09). The stored choice is kept for the day the brand is off.
 */
export function useUi3Theme(light = false): [Ui3Theme, (t: Ui3Theme) => void] {
  const [t, setT] = useState<Ui3Theme>("system");
  useEffect(() => setT(readTheme()), []);
  const shown = themeShown(t, light);
  useEffect(() => {
    const el = document.documentElement;
    if (shown === "system") el.removeAttribute("data-theme");
    else el.setAttribute("data-theme", shown);
    return () => el.removeAttribute("data-theme");
  }, [shown]);
  return [t, (x) => (store.set(THEME_KEY, x), setT(x))];
}
/** The theme the page is drawn in: the member's choice, or light while the brand is on. */
export const themeShown = (t: Ui3Theme, light: boolean): Ui3Theme => (light ? "light" : t);
/** Is there a theme to choose? Not under the brand, which has one. */
export const themeChoice = (light: boolean) => !light;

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
  top: U3Item[];
  find: U3Item[];
  work: U3Item[];
  community: U3Item[];
  /** Behind the gear (and in More on phones): the account's own pages. */
  more: U3Item[];
  /** Pages marked Coming soon (Proposals, Evidence Bank): one "Coming soon" line at the foot of the nav, not slots in Work. */
  soon: U3Item[];
}

const ICON: Record<string, IconName> = {
  today: "home", radar: "sparkle", network: "network", companies: "building", warm: "route", pipeline: "pipe", alerts: "flow", proposals: "doc",
  contracts: "contract", evidence: "vault", fractionals: "team", messages: "chat", find: "search", people: "person", engagements: "seat", hiring: "brief",
  agent: "bolt", rates: "trend", credits: "coin", settings: "gear", metrics: "trend", yourseats: "pin", billing: "diamond",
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
  const mapN = useSyncExternalStore(mapPaths.sub, mapPaths.get, () => null);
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

export function useUi3Groups(nav2: NavItem2[], current: string | null, hrefOf: (k: string) => string, billing = false): U3Groups {
  const member = countsMember;
  const settled = countsSettled;
  const counts = useCounts();
  const radarLive = nav2.find((n) => n.key === "radar")?.count ?? null;
  const msgLive = nav2.find((n) => n.key === "messages")?.count ?? null;
  // A badge is known once the table is in, or as soon as its own read gave a number.
  const radarBadge = shownCount(settled || radarLive != null, radarLive, lastCount(member, "radarBadge"));
  const msgBadge = shownCount(settled || msgLive != null, msgLive, lastCount(member, "msgBadge"));
  useEffect(() => {
    if (settled || radarLive != null) keepCount(member, "radarBadge", radarLive);
    if (settled || msgLive != null) keepCount(member, "msgBadge", msgLive);
  }, [member, settled, radarLive, msgLive]);
  return useMemo(() => {
    const by = new Map(nav2.map((n) => [n.key, n]));
    const synth = (key: string, page: string): NavItem2 => ({ key, label: LABEL[key] ?? key, group: "top", icon: "home", href: hrefOf(page), page: page as NavItem2["page"], current: false });
    const mk = (key: string, extra: Partial<U3Item> = {}): U3Item | null => {
      // Plan and billing is listed only while billing is live (Credits and usage is, either way).
      if (key === "billing" && !billing) return null;
      const n = by.get(key) ?? (SYNTH_PAGE[key] ? synth(key, SYNTH_PAGE[key]) : null);
      if (!n) return null;
      return { key, label: LABEL[key] ?? n.label, icon: ICON[key] ?? "home", href: n.href, count: n.count ?? null, pill: n.pill?.kind === "plan" || n.pill?.text === "Coming soon" ? n.pill.text : null, current: current === key, nav: n, ...extra };
    };
    const list = (xs: (U3Item | null)[]) => xs.filter((x): x is U3Item => !!x);
    // Each item's count where the sidebar shows one (null: none drawn), from real data.
    const extra: Record<string, Partial<U3Item>> = {
      today: { count: null },
      radar: { count: null, badge: radarBadge },
      companies: { count: counts.companies },
      warm: { count: counts.warm },
      people: { count: null },
      engagements: { count: null },
      hiring: { pill: null },
      alerts: { count: null },
      contracts: { count: null },
      evidence: { count: null },
      fractionals: { count: null },
      messages: { count: null, badge: msgBadge },
      find: { count: null },
      settings: { count: null },
      billing: { count: null },
    };
    const group = (keys: readonly string[]) => list(keys.map((k) => mk(k, extra[k])));
    // Coming soon pages stay in their group, by name, with a small "Coming soon" tag (owner, 2026-12-12: "Proposals in the
    // nav shows a small Coming soon tag"; this replaces the one line at the foot, owner audit 2026-12-03 fix 15).
    return {
      top: group(UI3_GROUP_KEYS.top),
      find: group(UI3_GROUP_KEYS.find),
      work: group(UI3_GROUP_KEYS.work),
      community: group(UI3_GROUP_KEYS.community),
      more: group(UI3_GROUP_KEYS.more),
      soon: [] as U3Item[],
    };
  }, [nav2, current, hrefOf, billing, counts.companies, counts.warm, radarBadge, msgBadge]);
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
      {it.badge ? <span className="m-badge" aria-label={`${fullCount(it.badge)} new`} title={fullCount(it.badge)}>{compactCount(it.badge)}</span> : it.pill ? <span className={it.pill === SOON_LINE ? "u3-pill u3-soon-tag" : "u3-pill"} data-soon-tag={it.pill === SOON_LINE ? "" : undefined}>{it.pill}</span> : it.count != null && it.count > 0 ? <span className="m-count" title={fullCount(it.count)}>{compactCount(it.count)}</span> : null}
    </a>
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
}: {
  groups: U3Groups;
  me: Me;
  onNav: (n: NavItem2) => void;
  onHome: () => void;
  onAccount: () => void;
  accountRef: RefObject<HTMLButtonElement | null>;
  onGear: () => void;
  gearRef: RefObject<HTMLButtonElement | null>;
}) {
  const sec = (title: string, items: U3Item[]) =>
    items.length ? (
      <>
        <div className="m-nav-sec">{title}</div>
        {items.map((it) => (
          <NavLink key={it.key} it={it} onNav={onNav} cls="m-nav-item" />
        ))}
      </>
    ) : null;
  const sub = me.title || (me.function ? `Fractional ${me.function}` : "Member");
  // The sidebar folds to a 72px icon rail only when the member folds it (kept in this browser). It is the same on every
  // page: it never folds by itself on Pipeline (owner audit 2026-12-03, fix 14).
  const [pref, setPref] = useState<string | null>(null);
  useEffect(() => {
    setPref(store.get(RAIL_KEY));
  }, []);
  const rail = pref === "rail";
  const soonOn = groups.soon.some((x) => x.current);
  const [soonOpen, setSoonOpen] = useState(soonOn);
  useEffect(() => {
    if (soonOn) setSoonOpen(true);
  }, [soonOn]);
  // The list scrolls on a short screen (its bar is hidden): opening Coming soon brings its pages into view, and a fade at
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
  }, [soonOpen, groups.soon.length]);
  const soonOpened = useRef(false);
  useEffect(() => {
    if (!soonOpen) return void (soonOpened.current = false);
    if (soonOpened.current) return;
    soonOpened.current = true;
    // Coming soon is the list's foot: the list scrolls to its end, so its last page shows whole and the fade goes.
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [soonOpen]);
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
      <button type="button" className="u3-railbtn" onClick={flip} aria-label={rail ? "Expand the sidebar" : "Collapse the sidebar"} title={rail ? "Expand the sidebar" : "Collapse the sidebar"}>
        <Ic n="panel" />
      </button>
      <nav className={`u3-navlist${below ? " u3-below" : ""}`} aria-label="Pages" ref={listRef}>
        {groups.top.map((it) => (
          <NavLink key={it.key} it={it} onNav={onNav} cls="m-nav-item" />
        ))}
        {sec("Explore", groups.find)}
        {sec("Work", groups.work)}
        {sec("Community", groups.community)}
        {groups.soon.length > 0 && (
          <>
            <button type="button" className="m-nav-item u3-soon" aria-expanded={soonOpen} onClick={() => setSoonOpen((x) => !x)} title={SOON_LINE}>
              <Ic n="sprout" />
              <span className="u3-nl">{SOON_LINE}</span>
              <span className="m-count">{groups.soon.length}</span>
            </button>
            {soonOpen && groups.soon.map((it) => <NavLink key={it.key} it={{ ...it, pill: null }} onNav={onNav} cls="m-nav-item u3-soon-item" />)}
          </>
        )}
      </nav>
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

/** The one line Coming soon pages sit under, at the foot of the nav and in More. */
const SOON_LINE = "Coming soon";

/* ---------- the gear's menu: the rest of Merlin, and the theme ---------- */

/** `onSignOut`: Sign out for this device, last in the menu (owner QA audit 2026-12-10, SEC-2: this menu had none). */
export function Ui3GearMenu({ groups, anchor, onNav, onClose, theme, setTheme, onSignOut }: { groups: U3Groups; anchor: HTMLElement; onNav: (n: NavItem2) => void; onClose: () => void; theme?: Ui3Theme; setTheme?: (t: Ui3Theme) => void; onSignOut?: () => void }) {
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
      {theme && setTheme && (
        <>
          <div className="u3-menu-sec">Theme</div>
          <div className="m-seg u3-theme" role="group" aria-label="Theme">
            {(["light", "dark", "system"] as const).map((t) => (
              <button key={t} type="button" aria-pressed={theme === t} onClick={() => setTheme(t)}>
                {t === "system" ? "Auto" : t === "light" ? "Light" : "Dark"}
              </button>
            ))}
          </div>
        </>
      )}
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

export function Ui3Top({ crumbs, title, search, actions, hosts }: { crumbs: Crumb[]; title: string; search?: ReactNode; actions?: ReactNode; hosts?: ReactNode }) {
  return (
    <header className="m-top u3">
      <Crumbs crumbs={crumbs} title={title} />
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

const TABS = ["today", "radar", "companies", "warm"] as const;
const TAB_LABEL: Record<string, string> = { today: "Home", radar: "Crystal Ball", companies: "Targets", warm: "Paths" };

export function Ui3TabBar({ groups, onNav, onMore, moreOpen, moreRef }: { groups: U3Groups; onNav: (n: NavItem2) => void; onMore: () => void; moreOpen: boolean; moreRef: RefObject<HTMLButtonElement | null> }) {
  const all = [...groups.top, ...groups.find];
  const tabs = TABS.map((k) => all.find((x) => x.key === k)).filter((x): x is U3Item => !!x);
  const onTab = tabs.some((t) => t.current);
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
          {TAB_LABEL[t.key]}
          {t.badge ? <span className="bd" aria-label={`${fullCount(t.badge)} new`} title={fullCount(t.badge)}>{compactCount(t.badge)}</span> : null}
        </a>
      ))}
      <button type="button" ref={moreRef} aria-expanded={moreOpen} aria-current={!onTab && !moreOpen ? "page" : undefined} onClick={onMore}>
        <span className="ti">
          <Ic n="grid" />
        </span>
        More
      </button>
    </nav>
  );
}

export function Ui3More({ groups, onNav, onClose, theme, setTheme }: { groups: U3Groups; onNav: (n: NavItem2) => void; onClose: () => void; theme?: Ui3Theme; setTheme?: (t: Ui3Theme) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // On the one overlay system: focus on its first page, Tab stays inside, Escape closes it, focus back on More.
  useLayer(ref, { onEscape: onClose, tab: "trap", first: (root) => root.querySelector<HTMLElement>("a,button") });
  const sec = (title: string, items: U3Item[]) =>
    items.length ? (
      <section className="u3-more-sec">
        <h2 className="m-nav-sec">{title}</h2>
        <div className="u3-more-grid">
          {items.map((it) => (
            <a
              key={it.key}
              href={it.href}
              aria-current={it.current ? "page" : undefined}
              onClick={(e) => {
                if (!ownClick(e)) return;
                e.preventDefault();
                onClose();
                onNav(it.nav);
              }}
            >
              <Ic n={it.icon} />
              {it.pill === SOON_LINE && !it.badge ? (
                // A Coming soon page: its name whole, the small tag under it (never cut to "Prop...").
                <span className="u3-more-soon">
                  <span>{it.label}</span>
                  <span className="u3-pill u3-soon-tag" data-soon-tag="">{it.pill}</span>
                </span>
              ) : (
                <span>{it.label}</span>
              )}
              {it.badge ? <span className="m-badge" aria-label={`${fullCount(it.badge)} new`} title={fullCount(it.badge)}>{compactCount(it.badge)}</span> : it.pill && it.pill !== SOON_LINE ? <span className="u3-pill">{it.pill}</span> : null}
            </a>
          ))}
        </div>
      </section>
    ) : null;
  const find = [...groups.top, ...groups.find].filter((x) => !(TABS as readonly string[]).includes(x.key));
  return (
    <div className="m-scrim u3" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="m-sheet u3-more" role="dialog" aria-modal="true" aria-label="More" ref={ref}>
        {sec("Explore", find)}
        {sec("Work", groups.work)}
        {sec("Community", groups.community)}
        {sec("Account", groups.more)}
        {sec(SOON_LINE, groups.soon.map((it) => ({ ...it, pill: null })))}
        {theme && setTheme && (
          <div className="u3-more-sec">
            <h2 className="m-nav-sec">Theme</h2>
            <div className="m-seg u3-theme" role="group" aria-label="Theme">
              {(["light", "dark", "system"] as const).map((t) => (
                <button key={t} type="button" aria-pressed={theme === t} onClick={() => setTheme(t)}>
                  {t === "system" ? "Auto" : t === "light" ? "Light" : "Dark"}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** For pages: the new design's AppCtx, plus the shell's own hooks. */
export { useApp };
