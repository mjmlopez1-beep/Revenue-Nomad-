"use client";

/** The new design's small parts, shared by its pages: the title band, a company's logo, the fit ring, chips, the row menu. */
import "./loader.css";
import "./fixes.css";
import type { BoneShape } from "../bones";
import { Loading } from "../states";
import { PageHead } from "./frames";
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CompanyLogo, coTint, companyInitials } from "../../ui/shared";
import { menuKeys, useLayer } from "../ui";
import type { CoInfo } from "../model";
import { Art, type ArtName } from "./illustrations";
import { TerraceBand, archesWidth } from "./terrace";
import { Ic, type IconName } from "./icons";
import { fitCountWords } from "@/lib/idealClient";
import { Avatar } from "../../ui/Avatar";
import type { Pic } from "@/lib/avatar";
import { FITS_IDEAL, FIT_FOOT, NOT_IN_FIT, NOT_ON_FILE, fitCls, relCls, type RelBand } from "./model";

export const ownClick = (e: React.MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/** The bone terrace band's settings for a page header (terrace.tsx): lit when the page has a finding, and how many arches. */
export type TerraceOpt = { lit: boolean; arches: number };

/**
 * The compact title band: eyebrow, the display heading, a line, and a small scene at the right.
 * `terrace` (the brand's "Terraces in daylight"): the eyebrow, heading and line stand on
 * a bone band with arches cut into its lower edge; anything in `extra` sits below it, on the page.
 */
/**
 * A list or record page's heading: the template's one (frames.tsx PageHead): the page's name on one line, one line under
 * it, and the page's actions. `art`, `tight` and `terrace` are kept for the callers; the list template draws no scene.
 */
export function Band({ eyebrow, ec, title, lede, extra }: { art?: ArtName; eyebrow?: ReactNode; ec?: string; title: ReactNode; lede?: ReactNode; extra?: ReactNode; tight?: boolean; terrace?: TerraceOpt }) {
  return <PageHead title={title} line={lede} eyebrow={eyebrow ? <p className={`m-eyebrow${ec ? ` ${ec}` : ""}`}>{eyebrow}</p> : undefined} actions={extra} />;
}

/** The summary page's (Home's) title band: eyebrow, the greeting, a line, and a small scene at the right. */
export function SummaryBand({ art, eyebrow, ec, title, lede, extra, tight, terrace }: { art?: ArtName; eyebrow?: ReactNode; ec?: string; title: ReactNode; lede?: ReactNode; extra?: ReactNode; tight?: boolean; terrace?: TerraceOpt }) {
  const head = (
    <>
      {eyebrow && <p className={`m-eyebrow${ec ? ` ${ec}` : ""}`}>{eyebrow}</p>}
      <h1 className="m-display m-h1">{title}</h1>
      {lede && <p className="m-lede">{lede}</p>}
    </>
  );
  return (
    <header className={`m-band${tight ? " tight" : ""}`}>
      {art && <Art name={art} className="m-band-art" />}
      {terrace ? <TerraceHead t={terrace}>{head}</TerraceHead> : head}
      {extra}
    </header>
  );
}

/** A header's words on the terrace band (Band here and in work/parts.tsx): the band's width beside them is the arches'. */
export function TerraceHead({ t, children }: { t: TerraceOpt; children: ReactNode }) {
  return (
    <div className="m-band-head m-terraced" style={{ "--t-w": `${archesWidth(t.arches)}px` } as CSSProperties}>
      <TerraceBand lit={t.lit} arches={t.arches} />
      {children}
    </div>
  );
}

/** A company's logo at a size: its own (through /api/logo), a lettered tile, or a lock while it is locked. */
/**
 * A company's logo at a size: its own (through /api/logo), else a lettered tile; a lock only while the member can't name
 * it. `name`: the name a page shows for a company the table keeps locked (Crystal Ball on the trial, Pro and Close names
 * every company), so it reads with its logo like any named one (owner, 2026-12-01: logos everywhere a company shows).
 */
export function CoLogo({ i, s = 40, name }: { i: CoInfo; s?: number; name?: string | null }) {
  const shown = i.c.hidden ? (name ?? i.c.shownName ?? null) : i.c.name;
  const locked = i.c.hidden && !shown;
  return (
    // data-initials: what the tile shows while its picture is on its way (shell.css), so the space is never a blank square.
    <span
      className={`m-logo${locked ? " locked" : ""}`}
      data-initials={locked ? undefined : companyInitials(shown!).slice(0, s < 24 ? 1 : 2)}
      style={{ "--s": `${s}px`, "--fs": avFs(s), ...(locked ? {} : { "--mt-bg": coTint(shown!).background, "--mt-fg": coTint(shown!).color }) } as CSSProperties}
      aria-hidden="true"
    >
      <CompanyLogo name={locked ? "Locked company" : shown!} domain={i.domain} hidden={locked} seed={i.c.id} letters={s < 24 ? 1 : 2} />
    </span>
  );
}

/**
 * What a fit ring counts: criteria matched out of the ones the ideal client names (or traits shared,
 * for a lookalike), each named. A trait marked `unknown` is "Not on file": not matched yet, never a miss.
 * `signals`: the buying signals, listed apart. `client`: the member's own client, never scored.
 */
export interface FitLike {
  n: number;
  of?: number;
  traits: { label: string; on: boolean; unknown?: boolean; value?: string }[];
  signals?: { label: string; on: boolean; value?: string }[];
  band?: string;
  client?: { words: string; current: boolean } | null;
  /** Criteria the ideal client has at all (0: none set, "Set your ideal client to see fit"). */
  asked?: number;
  /** What is counted, in the list's heading ("Fits your ideal client"; a lookalike says "traits match"). */
  what?: "practice" | "traits";
}
const fitWords = (f: FitLike) => {
  const of = f.of ?? f.traits.filter((t) => !t.unknown).length;
  const practice = f.what !== "traits";
  const on = f.traits.filter((t) => t.on).map((t) => t.label);
  const off = f.traits.filter((t) => !t.on && !t.unknown).map((t) => t.label);
  const none = f.traits.filter((t) => t.unknown).map((t) => t.label);
  const sig = (f.signals ?? []).filter((t) => t.on).map((t) => t.label);
  // No ideal client set at all: said the same on the ring, the company page and the record (model.ts fitCount).
  const noIcp = practice && !of && f.asked === 0;
  // DATA-2: the one wording (lib/idealClient.ts fitCountWords), the same on the list, the table and this hover text:
  // out of every part asked, and `list` below names the parts not on file (shown on hover, focus or a tap).
  const count = practice ? (of ? fitCountWords({ matched: f.n, known: 1, asked: Math.max(f.asked ?? of, of) }) : noIcp ? "set your ideal client to see fit" : "nothing on file to compare yet") : `${f.n} of ${of} traits match`;
  const head = noIcp ? "Set your ideal client to see fit." : `${practice ? FITS_IDEAL : "Fit"}: ${count}${f.band && of ? `, ${f.band.toLowerCase()}` : ""}.`;
  const list = [on.length ? `Matched: ${on.join(", ")}.` : "", off.length ? `Not matched: ${off.join(", ")}.` : "", none.length ? `Not on file: ${none.join(", ")}.` : "", sig.length ? `Buying signals: ${sig.join(", ")}.` : ""].filter(Boolean).join(" ");
  return { of, head, list, practice, count, noIcp };
};

/** The member's own client: said in words where a fit would be, never scored. */
export function ClientTag({ client, sm }: { client: { words: string; current: boolean }; sm?: boolean }) {
  return (
    <span className={`m-chip m-client ${client.current ? "forest" : "soft"}${sm ? " sm" : ""}`} title="Your own client. Fit is for companies you could win, so it isn't shown here.">
      <Ic n="check" />
      {client.words}
    </span>
  );
}

/**
 * Criteria matched out of the ones on file (never a chance of winning): forest for a strong fit,
 * gold for a good one, quiet below. A small "fit" caption sits under the ring, and hover, focus or
 * a tap shows which criteria match, which don't, which are not on file, and the buying signals
 * apart. The member's own client shows its words instead of a ring. `inside`: the ring sits in another control (a row that is a button), so it
 * is not a button itself; the row's name carries the whole count and list.
 */
export function FitRing({ fit, lg, am, inside, cap = !lg }: { fit: FitLike; lg?: boolean; am?: boolean; inside?: boolean; cap?: boolean }) {
  const { of, head, list, practice, count, noIcp } = fitWords(fit);
  const [show, setShow] = useState<"hover" | "pin" | null>(null);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number } | null>(null);
  const ref = useRef<HTMLSpanElement>(null);
  const descId = useId();
  useEffect(() => {
    if (!show) return setPos(null);
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const w = 280;
    const vw = document.documentElement.clientWidth;
    const left = Math.max(12, Math.min(r.left + r.width / 2 - w / 2, vw - w - 12));
    const up = window.innerHeight - r.bottom < 330 && r.top > 330;
    setPos(up ? { bottom: window.innerHeight - r.top + 8, left } : { top: r.bottom + 8, left });
    const key = (e: KeyboardEvent) => e.key === "Escape" && setShow(null);
    const away = () => setShow(null);
    const out = (e: MouseEvent) => !el.contains(e.target as Node) && setShow(null);
    document.addEventListener("keydown", key);
    document.addEventListener("mousedown", out);
    window.addEventListener("resize", away);
    window.addEventListener("scroll", away, true);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("mousedown", out);
      window.removeEventListener("resize", away);
      window.removeEventListener("scroll", away, true);
    };
  }, [show]);
  // "9/10" and "10/10" are set smaller, so the count never touches its ring.
  const long = !lg && of > 0 && `${fit.n}/${of}`.length > 3;
  const ringCls = `m-fit${lg ? " lg" : ""}${long ? " long" : ""}${am ? " am" : fitCls(fit.band)}${of ? "" : " none"}`;
  const style = { "--n": (fit.n / Math.max(1, of)) * 7 } as CSSProperties;
  const ring = (
    <span className={ringCls} style={style} aria-hidden="true">
      {!of ? (
        "–"
      ) : lg ? (
        <>
          {fit.n}
          <small>/{of}</small>
        </>
      ) : (
        `${fit.n}/${of}`
      )}
    </span>
  );
  const body = (
    <>
      {ring}
      {cap && <small className="m-fit-cap">fit</small>}
    </>
  );
  const hover = {
    onMouseEnter: () => setShow((x) => x ?? "hover"),
    onMouseLeave: () => setShow((x) => (x === "hover" ? null : x)),
  };
  const root = typeof document !== "undefined" ? (ref.current?.closest(".ui3") ?? document.body) : null;
  const pop =
    show && pos && root
      ? createPortal(
          <div className="m-fitpop" style={pos} aria-hidden="true">
            <p className="m-fitpop-h">
              {/* No ideal client yet: the ring is a bare "–", so its tap says what fills it (button audit #39). */}
              <b>{noIcp ? NO_FIT_SAY : practice ? FITS_IDEAL : count}</b>
              {fit.band && of > 0 && <small>{fit.band}</small>}
            </p>
            {practice && !noIcp && <p className="m-fitpop-n">{count.charAt(0).toUpperCase() + count.slice(1)}</p>}
            <ul>
              {fit.traits.map((t) => (
                <li key={t.label} className={t.on ? "on" : t.unknown ? "none" : undefined}>
                  <Ic n={t.on ? "check" : t.unknown ? "plus" : "x"} />
                  <span>
                    <b>{t.label}</b>
                    <small>{t.unknown ? (practice ? `${NOT_ON_FILE}. ${NOT_IN_FIT}` : NOT_ON_FILE) : t.value}</small>
                  </span>
                </li>
              ))}
            </ul>
            {!!fit.signals?.length && (
              <>
                <p className="m-fitpop-s">Buying signals</p>
                <ul>
                  {fit.signals.map((t) => (
                    <li key={t.label} className={t.on ? "on" : undefined}>
                      <Ic n={t.on ? "check" : "x"} />
                      <span>
                        <b>{t.label}</b>
                        {t.value && <small>{t.value}</small>}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p className="m-fitpop-f">{practice ? FIT_FOOT : "Fit counts traits matched from facts on file. Fit is not a chance of winning."}</p>
          </div>,
          root,
        )
      : null;
  if (fit.client) return <ClientTag client={fit.client} sm={!lg} />;
  if (inside)
    return (
      <span ref={ref} className={`m-fitw${lg ? " lg" : ""}`} role="img" aria-label={`${head} ${list}`} {...hover}>
        {body}
        {pop}
      </span>
    );
  return (
    <span ref={ref} className={`m-fitw${lg ? " lg" : ""}`} {...hover}>
      <button
        type="button"
        className="m-fitb"
        aria-label={head}
        title={of ? undefined : head}
        aria-describedby={descId}
        onFocus={() => setShow((x) => x ?? "hover")}
        onBlur={() => setShow((x) => (x === "hover" ? null : x))}
        onClick={(e) => {
          e.stopPropagation();
          setShow((x) => (x === "pin" ? null : "pin"));
        }}
      >
        {body}
      </button>
      <span id={descId} className="m-sr">
        {list}
      </span>
      {pop}
    </span>
  );
}

/** The fit ring with nothing to count yet. */
export const NO_FIT_SAY = "Set your ideal client to see fit";

/** Seven segments, `n` on. */
export function Traits({ n, of = 7, am }: { n: number; of?: number; am?: boolean }) {
  return (
    <span className={`m-traits${am ? " am" : ""}`} role="img" aria-label={`${n} of ${of} traits`}>
      {Array.from({ length: of }, (_, k) => (
        <i key={k} className={k < n ? "on" : undefined} />
      ))}
    </span>
  );
}

export function Chip({ kind, icon, dot, children, sm, title }: { kind?: "gold" | "am" | "forest" | "cobalt" | "soft"; icon?: IconName; dot?: boolean; children: ReactNode; sm?: boolean; title?: string }) {
  return (
    <span className={`m-chip${kind ? ` ${kind}` : ""}${sm ? " sm" : ""}`} title={title}>
      {dot && <i className="dot" />}
      {icon && <Ic n={icon} />}
      {children}
    </span>
  );
}

/** A relationship band (never a score), with where it came from. */
export function RelChip({ band, from }: { band: RelBand; from: string }) {
  return (
    <span className={`m-rel ${relCls(band)}`} title={from} tabIndex={0} aria-label={`${band} relationship. ${from}`}>
      {band}
    </span>
  );
}

/** The type scale's size for initials in a circle of `s` px (12, 14, 16 or 20: the six sizes only). */
export const avFs = (s: number) => `${s < 36 ? 12 : s < 48 ? 14 : s < 64 ? 16 : 20}px`;

/** A person's picture (app/ui/Avatar.tsx): the Nomad for them, or the picture they chose where their name shows; a lock while it is hidden. */
export function Av({ name, s = 40, you, hid, id, pic }: { name: string; s?: number; you?: boolean; hid?: boolean; id?: string | null; pic?: Pic | null }) {
  return <Avatar className={`m-av${you ? " you" : ""}`} name={name} id={id} pic={pic} s={s} hid={hid} style={{ "--fs": avFs(s) } as CSSProperties} />;
}

/* ---------- the row's "..." menu: a popover on wider screens, a sheet on phones ---------- */

export interface MenuItem {
  icon: IconName;
  label: string;
  sub?: string;
  disabled?: boolean;
  onClick: () => void;
  /** The company action this item is (coActs.ts), carried as data-co-act so a check reads the order off the page. */
  act?: string;
}
export function RowMenu({ label, items, title, className }: { label: string; items: MenuItem[]; title?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number } | null>(null);
  useEffect(() => {
    if (!open) return;
    const r = btn.current!.getBoundingClientRect();
    const w = 290;
    const left = Math.max(12, Math.min(r.right - w, document.documentElement.clientWidth - w - 12));
    const below = window.innerHeight - r.bottom > 300;
    setPos(below ? { top: r.bottom + 6, left } : { bottom: window.innerHeight - r.top + 6, left });
    const out = (e: MouseEvent) => !box.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node) && setOpen(false);
    const away = () => setOpen(false);
    document.addEventListener("mousedown", out);
    window.addEventListener("resize", away);
    return () => {
      document.removeEventListener("mousedown", out);
      window.removeEventListener("resize", away);
    };
  }, [open]);
  // On the one overlay system: focus on its first item, Escape and Tab close it, focus back on its button.
  useLayer(box, { on: open, onEscape: () => setOpen(false), tab: "close", first: (root) => root.querySelector<HTMLElement>('[role^="menuitem"]:not([disabled])'), restore: () => btn.current });
  return (
    <>
      <button type="button" className={className ? `m-more ${className}` : "m-more"} ref={btn} aria-haspopup="menu" aria-expanded={open} aria-label={label} onClick={() => setOpen((x) => !x)}>
        <Ic n="dots" />
      </button>
      {open && (
        <>
          <div className="m-menu-scrim" onClick={() => setOpen(false)} />
          <div className="m-menu" role="menu" ref={box} onKeyDown={menuKeys} style={pos ? { position: "fixed", ...pos } : { position: "fixed", visibility: "hidden" }}>
            {title && <p className="u3-menu-t">{title}</p>}
            {items.map((it) => (
              <button
                key={it.label}
                type="button"
                role="menuitem"
                disabled={it.disabled}
                data-co-act={it.act}
                onClick={() => {
                  setOpen(false);
                  it.onClick();
                }}
              >
                <Ic n={it.icon} />
                <span>
                  <b>{it.label}</b>
                  {it.sub && <small>{it.sub}</small>}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}

/** The new design's loading state is the app's one (states.tsx Loading): the page's shape in bones, named by `line`. `big`: a page's own first load. */
export function Wait({ line = "Loading", big, retry, shape, rows, head, pills }: { line?: string; big?: boolean; retry?: (() => void) | null; shape?: BoneShape; rows?: number; head?: string | boolean; pills?: boolean }) {
  return <Loading line={line} big={big} retry={retry} shape={shape} rows={rows} head={head} pills={pills} />;
}
