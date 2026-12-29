"use client";

/**
 * Money's charts, drawn as SVG from chart.ts:
 *
 *   Sky      the next 12 months as one skyline: a band for each client, the goal's dashed line, and where it is missed
 *   Strip    one client's year as one bar, with the days that matter under it
 *   Squares  a proposal's months as twelve squares, before and after it moved
 *   Legend   the colors in words
 *
 * Every chart of months answers a tap, a pointer and the arrow keys the same way: the month under it is marked, and its parts
 * are said, in a small card over the chart or by the page itself (`onPick`). The same numbers are a list for a screen reader.
 * Time runs left to right, always. Colors are money.css's --mo-*, and words are never in a chart color.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { MonthView } from "@/lib/moneyTypes";
import { TIGHT, skyOf, staysOf, stripOf, topOf, twoLines, usd, usdShort, type Block, type ChartMonth, type ChartRow, type Measure, type Tone, type Txt } from "./chart";

const useIsoLayout = typeof window === "undefined" ? useEffect : useLayoutEffect;

/* ---------- measuring ---------- */

let pen: CanvasRenderingContext2D | null | undefined;
const FONT = '"Plus Jakarta Sans Variable", "Plus Jakarta Sans", system-ui, sans-serif';
const inCanvas: Measure = (t, size, weight) => {
  if (pen === undefined) pen = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (!pen) return t.length * size * 0.56;
  pen.font = `${weight} ${size}px ${FONT}`;
  return pen.measureText(t).width;
};
/** Widths of words in the page's own font: measured again once the font has arrived. */
function useMeasure(): Measure {
  const [, again] = useState(0);
  useEffect(() => {
    const fonts = document.fonts;
    if (!fonts || fonts.status === "loaded") return;
    let on = true;
    void fonts.ready.then(() => on && again((n) => n + 1));
    return () => void (on = false);
  }, []);
  return inCanvas;
}
/** The box's width now, and whenever it changes. The first paint already has it. */
function useWidth(ref: React.RefObject<HTMLElement | null>): number {
  const [w, setW] = useState(0);
  useIsoLayout(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setW(Math.round(el.clientWidth * 2) / 2);
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [ref]);
  return w;
}

/** A name on two lines at most, cut after a whole word. A screen reader, and a pointer on it, get all of it. */
export function Cut({ t, size = 16 }: { t: string; size?: 14 | 16 }) {
  const ref = useRef<HTMLSpanElement>(null);
  const w = useWidth(ref);
  const measure = useMeasure();
  const s = w ? twoLines(t, w, size, 700, measure) : t;
  return (
    <span className="mo-cut" ref={ref} title={s === t ? undefined : t}>
      {s === t ? (
        t
      ) : (
        <>
          <span aria-hidden="true">{s}</span>
          <span className="w-sr">{t}</span>
        </>
      )}
    </span>
  );
}
/** One of the totals that stand side by side (`all`), in big letters. Where one of them has no room for that, each is a size smaller. */
export function Total({ cents, all }: { cents: number; all: number[] }) {
  const ref = useRef<HTMLElement>(null);
  const w = useWidth(ref);
  const measure = useMeasure();
  // 28px, drawn 0.8px a letter closer (money.css .mo-n.big).
  const tight = !!w && all.some((n) => measure(usd(n), 28, 700) - 0.8 * usd(n).length > w);
  return (
    <b className={`mo-n${tight ? "" : " big"}`} ref={ref}>
      {usd(cents)}
    </b>
  );
}
/** How far a month's best case is from the goal: "+$4,500", "−$7,500". */
export const vsGoal = (over: number): string => `${over < 0 ? "−" : over ? "+" : ""}${usd(Math.abs(over))}`;

/* ---------- small drawing helpers ---------- */

/** A box from y0 up to y1 (heights from the ground, H the ground's line), each corner with its own radius: tl, tr, br, bl. */
const boxPath = (x0: number, x1: number, top: number, bottom: number, [tl, tr, br, bl]: number[]) => {
  const most = Math.max(0, Math.min((x1 - x0) / 2, bottom - top));
  const [a, b, c, d] = [tl, tr, br, bl].map((r) => Math.min(r, most));
  return `M${x0 + a} ${top}H${x1 - b}${b ? `A${b} ${b} 0 0 1 ${x1} ${top + b}` : ""}V${bottom - c}${c ? `A${c} ${c} 0 0 1 ${x1 - c} ${bottom}` : ""}H${x0 + d}${d ? `A${d} ${d} 0 0 1 ${x0} ${bottom - d}` : ""}V${top + a}${a ? `A${a} ${a} 0 0 1 ${x0 + a} ${top}` : ""}Z`;
};
/** The 2px along a box's top, round corners and all. */
const edgePath = (x0: number, x1: number, top: number, bottom: number, [tl, tr]: number[]) => {
  const most = Math.max(0, Math.min((x1 - x0) / 2, bottom - top - 2));
  const [a, b] = [Math.min(tl, most), Math.min(tr, most)];
  const arc = (r: number, turn: 0 | 1, x: number, y: number) => (r ? `A${r} ${r} 0 0 ${turn} ${x} ${y}` : "");
  return `M${x0} ${top + a}${arc(a, 1, x0 + a, top)}H${x1 - b}${arc(b, 1, x1, top + b)}V${top + b + 2}${arc(b, 0, x1 - b, top + 2)}H${x0 + a}${arc(a, 0, x0, top + a + 2)}Z`;
};
/** A tint keeps a solid 2px edge along its top; Committed is solid, and so is a strip too thin for both. The edge is laid over the tint, never under it: under it, it showed as a hairline between two months. */
function Shape({ tone, x0, x1, top, bottom, r }: { tone: Tone; x0: number; x1: number; top: number; bottom: number; r: number[] }) {
  if (tone === "c" || tone === "o" || bottom - top <= 5) return <path className={`mo-f-${tone}`} d={boxPath(x0, x1, top, bottom, r)} />;
  return (
    <>
      <path className={`mo-f-${tone}t`} d={boxPath(x0, x1, top, bottom, r)} />
      <path className={`mo-f-${tone}`} d={edgePath(x0, x1, top, bottom, r)} />
    </>
  );
}
/** A word's baseline sits this far over the foot of its line. */
const FOOT = 3.2;
const Word = ({ t, H }: { t: Txt; H: number }) => (
  <text className={`mo-t${t.size} mo-w${t.weight} mo-i-${t.ink}`} x={t.x} y={H - t.y - FOOT}>
    {t.t}
  </text>
);

/* ---------- one month, picked ---------- */

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const whole = (m: { month: string }) => MONTHS[Number(m.month.slice(5, 7)) - 1];

type PickMonth = ChartMonth & Partial<Pick<MonthView, "once" | "onceMaybe" | "over">>;
const offGoal = (m: PickMonth): number => (m.goal === null ? 0 : (m.over ?? m.best - m.goal));
/** A month's parts as one spoken line: what the arrow keys read out, and one row of the list. */
export const monthLine = (m: PickMonth): string =>
  [
    `${whole(m)} ${m.year}: ${m.committed ? `${usd(m.committed)} committed` : "nothing committed"}`,
    m.renewals ? `${usd(m.renewals)} if clients stay` : "",
    `${usd(m.best)} best case`,
    m.pipeline ? `${usd(m.pipeline)} more if proposals sign` : "",
    offGoal(m) < 0 ? `${usd(-offGoal(m))} under your goal` : "",
    m.once ? `${usd(m.once)} once, not in the totals` : "",
  ]
    .filter(Boolean)
    .join(", ") + ".";

interface Picked {
  /** The month marked now, or null. */
  at: number | null;
  /** The month whose card is open, or null. */
  card: number | null;
  box: Record<string, unknown>;
}
/**
 * Tap, pointer and arrow keys on a row of months. `sel` with `onPick`: the page keeps the month and says its parts (a pill marks
 * it). Without: the chart keeps it, and a card over the chart says them; a second tap, Escape or leaving puts it away.
 */
function usePick(months: PickMonth[], label: string, sel: number | null | undefined, onPick?: (i: number) => void): Picked {
  const n = months.length;
  const own = !onPick;
  const [mine, setMine] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const ref = useRef<HTMLElement | null>(null);
  const from = (e: PointerEvent<HTMLElement> | React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - r.left) / Math.max(1, r.width)) * n)));
  };
  const put = useCallback((i: number | null) => (own ? setMine(i) : i !== null && onPick!(i)), [own, onPick]);
  // A tap anywhere else puts the card away.
  useEffect(() => {
    if (!own || mine === null) return;
    const away = (e: Event) => !ref.current?.contains(e.target as Node) && setMine(null);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [own, mine]);
  const picked = own ? mine : (sel ?? null);
  const at = over ?? picked;
  const said = at ?? 0;
  return {
    at,
    card: own ? at : null,
    box: {
      ref: (el: HTMLElement | null) => void (ref.current = el),
      role: "slider",
      tabIndex: 0,
      "aria-label": label,
      "aria-orientation": "horizontal",
      "aria-valuemin": 1,
      "aria-valuemax": n,
      "aria-valuenow": (picked ?? said) + 1,
      "aria-valuetext": monthLine(months[picked ?? said]),
      onPointerMove: (e: PointerEvent<HTMLElement>) => e.pointerType === "mouse" && setOver(from(e)),
      onPointerLeave: () => setOver(null),
      onClick: (e: React.MouseEvent<HTMLElement>) => {
        const i = from(e);
        // A mouse already sees the card while it is over the month: the click keeps it, and a second one lets it go.
        put(own && mine === i ? null : i);
      },
      onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
        const go = (i: number) => (e.preventDefault(), setOver(null), put(Math.min(n - 1, Math.max(0, i))));
        const now = picked ?? -1;
        if (e.key === "ArrowRight" || e.key === "ArrowUp") go(now + 1);
        else if (e.key === "ArrowLeft" || e.key === "ArrowDown") go(picked === null ? 0 : now - 1);
        else if (e.key === "Home") go(0);
        else if (e.key === "End") go(n - 1);
        else if (e.key === "Escape" && own && mine !== null) (e.preventDefault(), e.stopPropagation(), put(null));
      },
      onBlur: () => own && setMine(null),
    },
  };
}

/** The month's parts in a small card: beside the month it is about, or over the chart where a phone has no room beside it (under it, when there is none above). */
function Tip({ m, i, cw, w, once }: { m: PickMonth; i: number; cw: number; w: number; once?: string }) {
  const TW = 228;
  const ref = useRef<HTMLDivElement>(null);
  const [under, setUnder] = useState(false);
  const [a, b] = [i * cw - 10 - TW, (i + 1) * cw + 10];
  const beside = b + TW <= w ? b : a >= 0 ? a : null;
  useIsoLayout(() => {
    if (beside === null && !under && (ref.current?.getBoundingClientRect().top ?? 99) < 64) setUnder(true);
  }, [beside, under, i]);
  const at = beside !== null ? { left: beside, top: 0 } : { left: Math.min(Math.max((i + 0.5) * cw - TW / 2, 0), Math.max(0, w - TW)) };
  const row = (cls: string, k: string, v: number, t = usd(v)) => (
    <span className={cls}>
      <span>{k}</span>
      <b>{t}</b>
    </span>
  );
  return (
    <div className={`mo-tip${beside !== null ? "" : under ? " under" : " over"}`} ref={ref} style={{ ...at, width: TW }} aria-hidden="true">
      <b className="mo-tip-h">{`${whole(m)} ${m.year}`}</b>
      {row("c", "Committed", m.committed)}
      {m.renewals > 0 && row("r", "Renewals", m.renewals)}
      {row("all", "Best case", m.best)}
      {m.pipeline > 0 && row("p", "If proposals sign", m.pipeline, `+${usd(m.pipeline)}`)}
      {m.goal !== null && row("goal", "Best case vs goal", 0, vsGoal(offGoal(m)))}
      {!!m.once && row("o", once ?? "Projects, once", m.once)}
    </div>
  );
}

/** The same numbers, one row a month, for a screen reader. */
export const MonthList = ({ months, label }: { months: PickMonth[]; label: string }) => (
  <ul className="w-sr" aria-label={label}>
    {months.map((m) => (
      <li key={m.month}>{monthLine(m)}</li>
    ))}
  </ul>
);

/** The months under a chart. The year stands under January and under the first month, but not under a December right before one. On a very narrow phone every second one is named, January among them. */
function Axis({ months, cw, at, big }: { months: ChartMonth[]; cw: number; at?: number | null; big?: boolean }) {
  const s = big ? 14 : 12;
  const H = s + 26;
  if (!cw) return <svg className="mo-axis" height={H} aria-hidden="true" />;
  const tight = cw < s * 2;
  const odd = Math.max(0, months.findIndex((m, i) => i > 0 && m.month.endsWith("-01"))) % 2;
  const named = (i: number) => !tight || i === at || ((i === 0 || (i > 1 && i % 2 === odd)) && Math.abs(i - (at ?? 99)) !== 1);
  return (
    <svg className="mo-axis" width={cw * months.length} height={H} aria-hidden="true">
      {months.map((m, i) => {
        if (!named(i)) return null;
        const on = at === i;
        const pw = tight ? 30 : Math.min(cw - 1, s === 14 ? 44 : 30);
        const mid = tight ? Math.min((i + 0.5) * cw, cw * months.length - pw / 2) : (i + 0.5) * cw;
        return (
          <g key={m.month}>
            {on && <rect className="mo-f-ink" x={mid - pw / 2} y={2} width={pw} height={s + 8} rx={6} />}
            <text className={`mo-t${s} ${on ? "mo-w700 mo-i-white" : i === 0 ? "mo-w800 mo-i-ink" : "mo-w600 mo-i-mute"}`} x={mid} y={s + 5} textAnchor="middle">
              {m.short}
            </text>
            {(m.month.endsWith("-01") || (i === 0 && !months[1]?.month.endsWith("-01"))) && (
              <text className="mo-t12 mo-w600 mo-i-mute" x={mid} y={s + 21} textAnchor="middle">
                {m.year}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

const Goals = ({ goals, H }: { goals: { x0: number; x1: number; y: number }[]; H: number }) => (
  <>
    {goals.map((g) => (
      <line key={`${g.x0}`} className="mo-goal" x1={g.x0} x2={g.x1} y1={H - g.y} y2={H - g.y} />
    ))}
  </>
);

/* ---------- the skyline ---------- */

export function Sky({
  months,
  rows,
  today,
  h = 160,
  by = "auto",
  num,
  label = "Next 12 months",
  sel,
  onPick,
  axis = true,
  lane = true,
  bare,
  onceWords,
}: {
  months: PickMonth[];
  rows: ChartRow[];
  today: string;
  /** The tallest month, in pixels. */
  h?: number;
  by?: "auto" | "kind";
  num?: number;
  label?: string;
  sel?: number | null;
  onPick?: (i: number) => void;
  axis?: boolean | "big";
  lane?: boolean;
  /** A small one in a row of its own (several clients together): shapes only, nothing to press. */
  bare?: boolean;
  onceWords?: (i: number) => string | undefined;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const w = useWidth(ref);
  const measure = useMeasure();
  const pick = usePick(months, label, sel, onPick);
  const font = typeof document !== "undefined" && document.fonts?.status === "loaded";
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `font`: drawn again once the words can be measured in their own font
  const d = useMemo(() => (w ? skyOf(months, rows, today, { w, h, by, num, measure, lane }) : null), [months, rows, today, w, h, by, num, measure, lane, font]);
  const full = bare ? h : h + 44;
  const H = full;
  if (bare)
    return (
      <div className="mo-chart" ref={ref} role="img" aria-label={label}>
        <svg width={w} height={h + 1} style={{ height: h + 1 }} aria-hidden="true">
          {d?.blocks.map((b, i) => <Shape key={i} tone={b.tone} x0={b.x0} x1={b.x1} top={h - b.y1} bottom={h - b.y0} r={[b.rl, b.rr, 0, 0]} />)}
          <rect className="mo-f-line" x={0} y={h} width={w} height={1} />
        </svg>
      </div>
    );
  return (
    <div className="mo-chart" ref={ref}>
      <div className="mo-plot" {...pick.box}>
        {/* The room is kept before the width is known, so nothing under the chart moves. */}
        <svg width={w} height={full + 1} style={{ height: full + 1 }} aria-hidden="true">
          {d && (
            <>
              {d.gaps.map((g) => (
                <rect key={g.x0} className="mo-f-gap" x={g.x0} width={g.x1 - g.x0 + 0.3} y={H - g.y1} height={g.y1 - g.y0} />
              ))}
              {d.blocks.map((b: Block, i) => (
                <Shape key={i} tone={b.tone} x0={b.x0} x1={b.x1} top={H - b.y1} bottom={H - b.y0} r={[b.rl, b.rr, 0, 0]} />
              ))}
              {d.risers.map((r, i) => (
                <rect key={i} className={`mo-f-${r.tone}`} x={r.x0} width={r.x1 - r.x0} y={H - r.y1} height={r.y1 - r.y0} />
              ))}
              {/* One band over the month's own blocks, from just above the tallest one to the ground. */}
              {pick.at !== null && <path className="mo-mark-on" d={boxPath(pick.at * d.cw, (pick.at + 1) * d.cw, H - Math.max(d.tops[pick.at], 20) - 4, H, [6, 6, 0, 0])} />}
              <rect className="mo-f-line" x={0} y={full} width={w} height={1} />
              <Goals goals={d.goals} H={H} />
              {d.now && (
                <>
                  <rect className="mo-f-ink" x={d.now.x - 1} y={18} width={2} height={full - 18} />
                  <rect className="mo-f-ink" x={0} y={0} width={d.now.w} height={22} rx={6} />
                  <text className="mo-t12 mo-w700 mo-i-white" x={d.now.w / 2} y={15.3} textAnchor="middle">
                    Now
                  </text>
                </>
              )}
              {/* While a month's card lies over the chart, it does the talking: half a word beside it says nothing. */}
              {pick.card === null && d.texts.map((t, i) => <Word key={i} t={t} H={H} />)}
            </>
          )}
        </svg>
        {axis && <Axis months={months} cw={w / months.length} at={pick.at} big={axis === "big"} />}
        {pick.card !== null && w > 0 && <Tip m={months[pick.card]} i={pick.card} cw={w / months.length} w={w} once={onceWords?.(pick.card)} />}
      </div>
      {!!d?.below.length && (
        <ul className="mo-below">
          {d.below.map((b) => (
            <li key={b.line} className={b.tone}>
              {b.line}
            </li>
          ))}
        </ul>
      )}
      {d?.once && (
        <p className="mo-once" style={{ paddingLeft: d.below.length ? 0 : Math.min(d.once.x, Math.max(0, w - 17 - measure(d.once.line, 12, 600) - 2)) }}>
          {d.once.line}
        </p>
      )}
      <MonthList months={months} label={label} />
    </div>
  );
}

/** What each month comes to, in a row under the chart. In full ("$12,500") where every amount of `all` rows has air beside it, else all of them short ("$12.5k"). */
export function Amounts({ values, all }: { values: number[]; all: number[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const w = useWidth(ref);
  const measure = useMeasure();
  const full = !w || all.every((v) => measure(usd(v), 12, 700) + TIGHT * usd(v).length + 8 <= w / values.length);
  return (
    <div className="mo-m12" ref={ref}>
      {values.map((v, i) => (
        <span key={i} className={v ? undefined : "z"}>
          {full ? usd(v) : usdShort(v)}
        </span>
      ))}
    </div>
  );
}

/* ---------- one client's year ---------- */

/** One bar, with the days that matter under it. `line`: what a screen reader hears in its place. */
export function Strip({ row, months, marks, h = 32, size = 14, line, axis, legend }: { row: Pick<ChartRow, "kind" | "cells" | "more">; months: ChartMonth[]; marks?: { day: string; text: string }[]; h?: number; size?: 12 | 14; line: string; axis?: boolean; /** Under the bar, on the client's own page: what its colors say, and an amount that had no room in it. */ legend?: { tone: Tone; t: string }[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const w = useWidth(ref);
  const measure = useMeasure();
  const font = typeof document !== "undefined" && document.fonts?.status === "loaded";
  // eslint-disable-next-line react-hooks/exhaustive-deps -- as in Sky
  const d = useMemo(() => (w ? stripOf(row, months, { w, h, size, measure, marks }) : null), [row, months, w, h, size, measure, marks, font]);
  const under = marks?.length ? 20 : 0;
  const notch = Math.max(4, (h - size) / 2 - 5);
  const more = legend && d && !d.pieces.some((p) => p.tone === "p" && p.t) ? topOf(row) : 0;
  const words = [...(more ? [{ tone: "p" as const, t: `${usd(more)} more if they sign` }] : []), ...(legend ?? [])];
  return (
    <>
      <div className="mo-chart mo-strip" ref={ref} role="img" aria-label={line}>
        <svg width={w} height={h + under} style={{ height: h + under }} aria-hidden="true">
          {d && (
            <>
              <rect className="mo-f-none" x={0} y={0} width={w} height={h} rx={6} />
              {d.pieces.map((p, i) => (
                <g key={i}>
                  <Shape tone={p.tone} x0={p.x0} x1={p.x1} top={h - p.y1} bottom={h - p.y0} r={p.r} />
                  {p.t && (
                    <text className={`mo-t${p.size} mo-w700 mo-i-${p.tone}`} x={p.x0 + 9} y={h - (p.y0 + p.y1) / 2 + p.size * 0.36}>
                      {p.t}
                    </text>
                  )}
                </g>
              ))}
              {d.marks.map((m) => (
                <g key={m.text}>
                  <rect className="mo-f-ink" x={m.x - 1} y={h - notch} width={2} height={notch + 9} />
                  <text className="mo-t12 mo-w700 mo-i-ink" x={m.side === "after" ? m.x + 6 : m.x - 6} y={h + 15} textAnchor={m.side === "after" ? "start" : "end"}>
                    {m.text}
                  </text>
                </g>
              ))}
            </>
          )}
        </svg>
        {axis && <Axis months={months} cw={w / months.length} />}
      </div>
      {words.length > 0 && <Legend items={words} />}
    </>
  );
}

/** Twelve squares and their letters: what is committed, what is a forecast, and what is empty. */
export function Squares({ row, months, line, letters = true, faint }: { row: Pick<ChartRow, "kind" | "cells">; months: string[]; line: string; letters?: boolean; faint?: boolean }) {
  return (
    <div className={`mo-sq${faint ? " faint" : ""}`} role="img" aria-label={line}>
      {row.cells.map((c, i) => (
        <i key={months[i]} className={c.committed ? "c" : c.forecast ? (staysOf(row, i) ? "r" : "p") : c.once ? "o" : undefined} />
      ))}
      {letters && months.map((m) => <span key={m}>{MONTHS[Number(m.slice(5, 7)) - 1][0]}</span>)}
    </div>
  );
}

/** A client with a one-time project beside monthly pay: their bar has the project's color in it, which then needs its words. */
export const beside = (r: Pick<ChartRow, "cells">): boolean => r.cells.some((c) => c.once) && r.cells.some((c) => c.committed || c.forecast);
export const ONCE: { tone: Tone; t: string } = { tone: "o", t: "One-time project" };
/** The colors in words. */
export const Legend = ({ items }: { items: { tone: Tone; t: ReactNode }[] }) => (
  <ul className="mo-legend">
    {items.map((x) => (
      <li key={x.tone} className={x.tone}>
        {x.t}
      </li>
    ))}
  </ul>
);
