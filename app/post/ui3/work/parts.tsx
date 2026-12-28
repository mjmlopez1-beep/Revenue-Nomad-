"use client";

/**
 * The work pages' shared parts (RN_UI3), in find-design/v5/work.html's classes:
 *
 *   WorkMain      the page's <main> (.w3 scopes work.css), and its breadcrumb in the top bar
 *   Band          the compact title band with the module's scene at the right
 *   Chips         filter chips with counts, one on at a time (forest when on)
 *   Tabs          tabs with counts
 *   RowActs       one visible primary action and the "..." menu
 *   Menu          the "..." menu itself (Esc and a click outside close it)
 *   Sheet, Drawer a dialog in the middle, a panel from the right (a full sheet on phones)
 *   Switch, St    an on/off switch; a status pill in the one color map (COLOR-MAP.md)
 *   CoMark, Av    a company's logo (its own, a lettered tile, or a lock), a person's initials
 *
 * Nothing here holds data: each page reads and acts through the app's own APIs.
 */
import { TerraceHead, Wait, avFs, type TerraceOpt } from "../parts";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { CompanyLogo } from "../../../ui/shared";
import { menuKeys, useLayer } from "../../ui";
import type { CoInfo } from "../../model";
import type { Crumb } from "../../shell/Header";
import { useApp } from "../../shell/pages";
import { useUi3Head } from "../head";
import { Avatar } from "../../../ui/Avatar";
import { avatarIndex, type Pic } from "@/lib/avatar";
import { WArt, type WorkArt } from "./art";
import { WIc, type WIconName } from "./icons";
import { matchLine, noMatchWords, type Noun } from "./empty";
import type { BoneShape } from "../../bones";
import { Empty as StEmpty, Failed as StFailed } from "../../states";
import { PageHead, PageShell } from "../frames";
import "./work.css";
import "./w3.css";

export const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** The page's <main> in the list template (../frames.tsx), and its crumbs (Work or Community, then the page) in the new top bar. */
export function WorkMain({ group, title, crumbs, cls, children }: { group: "Work" | "Community"; title: string; crumbs?: Crumb[]; cls?: string; children: ReactNode }) {
  const c = useApp();
  useUi3Head([{ label: group }, ...(crumbs ?? [])], title);
  return (
    <PageShell template="list" className={`w3${cls ? ` ${cls}` : ""}${c.phone ? " w3-phone" : ""}`}>
      {children}
    </PageShell>
  );
}

/**
 * A work page's heading: the template's one (../frames.tsx PageHead): the page's name on one line, one line under it,
 * and the page's actions at the right. `art`, `density`, `terrace` and `cls` are kept for the callers: the list
 * template draws no scene, so the list starts on the first screen.
 */
export function Band({ title, sub, eyebrow, extra }: { art?: WorkArt; density?: "moderate" | "minimal" | "none"; title: ReactNode; sub?: ReactNode; eyebrow?: ReactNode; extra?: ReactNode; cls?: string; terrace?: TerraceOpt }) {
  return <PageHead title={title} line={sub} eyebrow={eyebrow} actions={extra} />;
}

export interface ChipDef<K extends string> {
  k: K;
  label: string;
  n?: number;
}
/** Filter chips with counts: one on at a time. */
export function Chips<K extends string>({ items, on, set, label = "Show", cls }: { items: ChipDef<K>[]; on: K; set: (k: K) => void; label?: string; cls?: string }) {
  return (
    <div className={`m-fchips w-chiprow${cls ? ` ${cls}` : ""}`} role="group" aria-label={label}>
      {items.map((x) => (
        <button key={x.k} type="button" className="m-fchip" data-chip={x.k} aria-pressed={on === x.k} onClick={() => set(x.k)}>
          {x.label}
          {x.n != null ? ` (${x.n})` : ""}
        </button>
      ))}
    </div>
  );
}

/** Tabs with counts. */
export function Tabs<K extends string>({ items, on, set, label }: { items: ChipDef<K>[]; on: K; set: (k: K) => void; label: string }) {
  return (
    <div className="m-tabs w-tabs" role="tablist" aria-label={label}>
      {items.map((x) => (
        <button key={x.k} type="button" role="tab" className="m-tab" aria-selected={on === x.k} onClick={() => set(x.k)}>
          {x.label}
          {x.n != null && <span className="m-tc">{x.n}</span>}
        </button>
      ))}
    </div>
  );
}

export type MenuItem = { t: string; icon?: WIconName; go: () => void; danger?: boolean; sub?: string } | "-";

/** The "..." menu: opens under its button, Esc or a click outside closes it. */
export function Menu({ anchor, items, onClose, within }: { anchor: HTMLElement; items: MenuItem[]; onClose: () => void; /** It never opens to the left of this. */ within?: HTMLElement | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect();
    const w = 248;
    const hgt = ref.current?.offsetHeight ?? 200;
    const left = Math.max(within?.getBoundingClientRect().left ?? 8, Math.min(window.innerWidth - w - 8, r.right - w));
    const below = r.bottom + 6 + hgt < window.innerHeight;
    setPos({ top: below ? r.bottom + 6 : Math.max(8, r.top - hgt - 6), left });
  }, [anchor, within]);
  // On the one overlay system: focus on its first item, Escape and Tab close it, focus back on its button.
  useLayer(ref, { onEscape: onClose, tab: "close", first: (root) => root.querySelector<HTMLElement>('[role^="menuitem"]:not([disabled])'), restore: () => anchor });
  useEffect(() => {
    const down = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node) && !anchor.contains(e.target as Node)) onClose();
    };
    document.addEventListener("mousedown", down);
    return () => document.removeEventListener("mousedown", down);
  }, [anchor, onClose]);
  return (
    <>
    <div className="m-menu-scrim" onClick={onClose} />
    <div ref={ref} className="m-menu w-menu" role="menu" onKeyDown={menuKeys} style={{ position: "fixed", top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}>
      {items.map((x, i) =>
        x === "-" ? (
          <hr key={i} />
        ) : (
          <button key={i} type="button" role="menuitem" className={x.danger ? "w-btn-danger" : undefined} onClick={() => (onClose(), x.go())}>
            {x.icon && <WIc n={x.icon} />}
            <span>
              {x.t}
              {x.sub && <small>{x.sub}</small>}
            </span>
          </button>
        ),
      )}
    </div>
    </>
  );
}

/** A "..." button and its menu. */
export function More({ items, label }: { items: MenuItem[] | (() => MenuItem[]); label: string }) {
  const [at, setAt] = useState<HTMLElement | null>(null);
  return (
    <>
      <button type="button" className="m-more" aria-label={label} aria-haspopup="menu" aria-expanded={!!at} onClick={(e) => (e.stopPropagation(), setAt((a) => (a ? null : e.currentTarget)))}>
        <WIc n="more" />
      </button>
      {at && <Menu anchor={at} items={typeof items === "function" ? items() : items} onClose={() => setAt(null)} />}
    </>
  );
}

/** One visible primary action and the "..." menu. */
export function RowActs({ primary, kind = "secondary", onPrimary, busy, items, label }: { primary?: string | null; kind?: "primary" | "secondary"; onPrimary?: () => void; busy?: boolean; items?: MenuItem[] | (() => MenuItem[]); label: string }) {
  return (
    <div className="m-rowact w-racts m-ph-z" role="cell" onClick={(e) => e.stopPropagation()}>
      {primary && (
        <button type="button" className={`m-btn m-btn-sm ${kind === "primary" ? "m-btn-primary" : "m-btn-secondary"}`} aria-busy={busy || undefined} disabled={busy} onClick={onPrimary}>
          {primary}
        </button>
      )}
      {items && <More items={items} label={`More for ${label}`} />}
    </div>
  );
}

/**
 * Esc closes, focus moves in and back, Tab stays inside: the new design's dialogs and drawers on the one
 * overlay system (app/post/ui.tsx useLayer). A dialog opened over this one is the top layer and keeps the keys.
 */
export function useDialog(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useLayer(ref, { onEscape: onClose, tab: "trap", first: (root) => root.querySelector<HTMLElement>("[data-autofocus], input, textarea, button") });
  return ref;
}

/** A dialog in the middle. */
export function Sheet({ title, onClose, children, foot, lg, label }: { title: ReactNode; onClose: () => void; children: ReactNode; foot?: ReactNode; lg?: boolean; label?: string }) {
  const ref = useDialog(onClose);
  return (
    <div className="m-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`m-sheet${lg ? " w-lg" : ""}`} role="dialog" aria-modal="true" aria-label={label ?? (typeof title === "string" ? title : "Dialog")}>
        <div className="w-sh-h">
          <h2 className="m-h3">{title}</h2>
          <button type="button" className="m-iconbtn sm plain" aria-label="Close" onClick={onClose}>
            <WIc n="x" />
          </button>
        </div>
        <div className="w-stack">{children}</div>
        {foot && <div className="m-acts">{foot}</div>}
      </div>
    </div>
  );
}

/** A panel from the right (a full sheet on phones). */
export function Drawer({ head, onClose, children, foot, wide, label }: { head: ReactNode; onClose: () => void; children: ReactNode; foot?: ReactNode; wide?: boolean; label: string }) {
  const ref = useDialog(onClose);
  return (
    <>
      <div className="w-drawer-scrim" onClick={onClose} />
      <div ref={ref} className={`w-drawer${wide ? " wide" : ""}`} role="dialog" aria-modal="true" aria-label={label}>
        <div className="w-dh">
          <div style={{ flex: 1, minWidth: 0 }}>{head}</div>
          <button type="button" className="m-iconbtn sm plain" aria-label="Close" onClick={onClose}>
            <WIc n="x" />
          </button>
        </div>
        <div className="w-db">{children}</div>
        {foot && <div className="w-df">{foot}</div>}
      </div>
    </>
  );
}

export function Switch({ on, set, label, sm, disabled }: { on: boolean; set: (v: boolean) => void; label: string; sm?: boolean; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className={`w-switch${sm ? " sm" : ""}`} onClick={(e) => (e.stopPropagation(), set(!on))} />;
}

/** The one color map (COLOR-MAP.md): hot = your move now, forest = done or live, co = out with someone, am = Merlin made it, gold = new or not sent, plain = off or ended. */
export type Tone = "hot" | "forest" | "co" | "am" | "gold" | "";
export function St({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`w-st${tone ? ` ${tone}` : ""}`}>{children}</span>;
}

/** A company's logo: its own (through /api/logo), a lettered tile, or a lock while it is locked. */
export function CoMark({ i, name, s = 40 }: { i?: CoInfo | null; name?: string; s?: number }) {
  // A company the table keeps locked that this page can name (Crystal Ball's trial and Pro names) shows its logo too.
  const hidden = !!i?.c.hidden && !i.c.shownName;
  const nm = hidden ? "Locked company" : (i?.c.hidden ? i.c.shownName : i?.c.name) ?? name ?? "";
  return (
    <span className={`m-logo${hidden ? " locked" : ""}`} style={{ "--s": `${s}px`, "--fs": avFs(s) } as CSSProperties} aria-hidden="true">
      <CompanyLogo name={nm || "?"} domain={i?.domain ?? null} hidden={hidden} seed={i?.c.id ?? nm} letters={s < 24 ? 1 : 2} />
    </span>
  );
}

/** A person's picture (app/ui/Avatar.tsx): the Nomad for them, or a photo where the person or the member added one, or the picture a member chose. */
export function Av({ name, s = 40, photo, id, pic, hid }: { name: string; s?: number; photo?: string | null; id?: string | null; pic?: Pic | null; hid?: boolean }) {
  const p = photo ? { n: pic?.n ?? avatarIndex(id || name || "?"), src: photo } : pic;
  return <Avatar className="m-av" name={name || "?"} id={id} pic={p} s={s} hid={hid} style={{ "--fs": avFs(s) } as CSSProperties} />;
}

/** A company the member can see, by id or by exact name (for a logo next to a row that only has a name). */
export function useCoFinder() {
  const c = useApp();
  return (id?: string | null, name?: string | null): CoInfo | null => {
    if (id) {
      const i = c.byId.get(id);
      if (i) return i;
    }
    // A client typed by name finds its company however it was written ("Buildinglink", "BuildingLink, Inc."), never a
    // locked one (a locked company is described, never named).
    const nm = coKey(name);
    return nm ? c.infos.find((i) => !i.c.hidden && coKey(i.c.name) === nm) ?? null : null;
  };
}
/** A company name as one key: lowercase letters and digits, without a trailing Inc, LLC, Ltd, Co or Corp. */
export const coKey = (name: string | null | undefined): string =>
  String(name ?? "")
    .toLowerCase()
    .replace(/[,.]?\s+(inc|llc|ltd|limited|co|corp|corporation|company|gmbh|plc)\.?$/, "")
    .replace(/[^a-z0-9]+/g, "");

/** An empty state: the app's one (states.tsx Empty), a heading, a line and one action. `art` is kept for the callers. */
export function Empty({ art: _art, title, children, act }: { art?: WorkArt; title: string; children?: ReactNode; act?: ReactNode }) {
  return <StEmpty className="w-empty" title={title} line={children} action={act} />;
}

/** A page that didn't load: the app's one error state (states.tsx Failed), with Try again. `error`: its own words, else why reads fail now. */
export function Failed({ what, error, retry }: { what: string; error?: string; retry: () => void }) {
  return <StFailed what={what} line={error} retry={retry} />;
}

/** A plan gate: the feature is named, never hidden, with the way to get it. */
export function Gate({ title, children, onPlans, cta = "See plans" }: { title: string; children: ReactNode; onPlans: () => void; cta?: string }) {
  return (
    <div className="w3-gate" role="note">
      <span className="w3-gate-i" aria-hidden="true">
        <WIc n="lock" />
      </span>
      <div>
        <b>{title}</b>
        <p>{children}</p>
      </div>
      <button type="button" className="m-btn m-btn-sm m-btn-primary" onClick={onPlans}>
        {cta}
      </button>
    </div>
  );
}

/** Loading a work page: the new design's loader (../parts.tsx Wait), a list of `rows` row cards unless the page says another shape. */
export const Skel = ({ rows = 4, shape = "list", line = "Loading" }: { rows?: number; shape?: BoneShape; line?: string }) => <Wait line={line} shape={shape} rows={shape === "list" ? rows : undefined} />;

/**
 * A filter (or a search) that matches nothing in a list that has rows (owner review L1): a heading
 * that names the filter, a line that says the rows are still there, and Show all, which clears the
 * filter and puts focus on the chip that shows everything (`chipAll`), so the keyboard is never lost.
 */
export function NoMatch({ noun, filter, q, total, onShowAll, chipAll = "all" }: { noun: Noun; filter: string | null; q?: string; total: number; onShowAll: () => void; chipAll?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const w = noMatchWords({ noun, filter, q, total });
  const show = () => {
    // The chip lives in the same page: found from here, so another page's chips are never taken.
    const root = ref.current?.closest(".w3, main") ?? document;
    onShowAll();
    setTimeout(() => root.querySelector<HTMLElement>(`[data-chip="${chipAll}"]`)?.focus(), 30);
  };
  return (
    <div ref={ref} className="pr3-empty w-nomatch" data-empty="filtered">
      <b className="w-h4">{w.head}</b>
      <p className="w-help">{w.line}</p>
      <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={show}>
        {w.button}
      </button>
    </div>
  );
}

/** Read out (never shown) when the filter or the search changes how many rows match. */
export function MatchCount({ shown, total, noun, filter, q }: { shown: number; total: number; noun: Noun; filter: string | null; q?: string }) {
  return (
    <p className="w-sr" aria-live="polite" aria-atomic="true">
      {matchLine(shown, total, noun, filter, q)}
    </p>
  );
}
