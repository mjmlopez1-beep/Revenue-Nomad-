"use client";

/**
 * The top of a page that lives inside one of the menu's places (navGroups.ts): the place's views side by side (Companies,
 * People and Seats; Messages, Fractionals and Pods; Plan, Credits and usage), or the way back to it (Settings, Pipeline). It
 * goes in as the page's own first line, inside the page's <main>, so it scrolls with the page and lines up with it.
 */
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { NavItem2 } from "../navModel";
import { compactCount, fullCount } from "@/lib/compactCount";
import { ownClick } from "./parts";
import { Ic } from "./icons";
import { backOf, viewsFor } from "./navGroups";
import { setActHost } from "./viewsAct";
import type { U3Groups, U3Item } from "./Shell";

export function ViewBar({ groups, current, onNav, cases }: { groups: U3Groups; current: string | null; onNav: (n: NavItem2) => void; /** Me.cases (navGroups.ts mainKeys). */ cases?: boolean }) {
  const views = viewsFor(current, (k) => groups.all.has(k));
  const up = backOf(current, cases);
  const back = up ? groups.all.get(up) ?? null : null;
  const on = views.length > 0 || !!back;
  const anchor = useRef<HTMLSpanElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const col = anchor.current?.parentElement;
    if (!col || !on) return setHost(null);
    const place = () => {
      const main = [...col.querySelectorAll<HTMLElement>(":scope main")].find((m) => !m.parentElement?.closest("main"));
      if (!main) return setHost(null);
      let el = main.querySelector<HTMLElement>(":scope > .u3-views");
      if (!el) {
        el = document.createElement("div");
        el.className = "u3-views u3";
        main.prepend(el);
      }
      setHost((h) => (h === el ? h : el));
    };
    place();
    // A page that swaps its <main> (loading, then the page) gets the bar again.
    const mo = new MutationObserver(place);
    mo.observe(col, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      col.querySelectorAll("main > .u3-views").forEach((e) => e.remove());
    };
  }, [on]);
  // On a narrow phone the row scrolls: the page's own tab is in view.
  const row = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const r = row.current;
    const at = r?.querySelector<HTMLElement>('[aria-current="page"]');
    if (r && at && r.scrollWidth > r.clientWidth) r.scrollLeft = at.offsetLeft - r.offsetLeft - (r.clientWidth - at.offsetWidth) / 2;
  }, [host, current]);
  const link = (it: U3Item, label: string, cur: boolean, icon?: "back") => (
    <a
      key={it.key}
      className={icon ? "u3-views-back" : "u3-view"}
      href={it.href}
      aria-current={cur ? "page" : undefined}
      data-view={it.key}
      onClick={(e) => {
        if (!ownClick(e)) return;
        e.preventDefault();
        if (!cur) onNav(it.nav);
      }}
    >
      {icon ? <Ic n={icon} /> : null}
      {label}
      {it.badge ? (
        <span className="m-badge" aria-label={`${fullCount(it.badge)} new`} title={fullCount(it.badge)}>
          {compactCount(it.badge)}
        </span>
      ) : null}
    </a>
  );
  return (
    <>
      <span ref={anchor} hidden />
      {host && on
        ? createPortal(
            back ? (
              <nav aria-label="Back">{link(back, back.label, false, "back")}</nav>
            ) : (
              <>
              <nav className="u3-views-l" aria-label="Views" ref={row}>
                {views.map((v) => link(groups.all.get(v.key)!, v.label, v.key === current))}
              </nav>
              {/* The page's own button, at the right of its tabs (viewsAct.tsx). */}
              <span className="u3-views-act" ref={setActHost} />
              </>
            ),
            host,
          )
        : null}
    </>
  );
}
