"use client";

/**
 * Money's charts, drawn as SVG from chart.ts:
 *
 *   Sky      the next 12 months as one skyline, with the goal's dashed line and where it is missed
 *   Bars     one stacked bar a month (Money's six months, "By month", one client's year)
 *   Strip    one client's year as one bar, with the days that matter under it
 *   Squares  one client's year as twelve squares ("By client")
 *   Legend   the colors in words
 *
 * Every chart of months answers a tap, a pointer and the arrow keys the same way: the month under it is marked, and its parts
 * are said, in a small card over the chart or by the page itself (`onPick`). The same numbers are a list for a screen reader.
 * Time runs left to right, always. Colors are money.css's --mo-*, and words are never in a chart color.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { MonthView } from "@/lib/moneyTypes";
import { BAR, barsHead, barsOf, skyOf, stripOf, usd, type Block, type ChartMonth, type ChartRow, type Measure, type Tone, type Txt } from "./chart";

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

/* ---------- small drawing helpers ---------- */

/** A box from y0 up to y1 (heights from the ground, H the ground's line), each corner with its own radius: tl, tr, br, bl. */
const boxPath = (x0: number, x1: number, top: number, bottom: number, [tl, tr, br, bl]: number[]) => {
  const most = Math.max(0, Math.min((x1 - x0) / 2, bottom - top));
  const [a, b, c, d] = [tl, tr, br, bl].map((r) => Math.min(r, most));
  return `M${x0 + a} ${top}H${x1 - b}${b ? `A${b} ${b} 0 0 1 ${x1} ${top + b}` : ""}V${bottom - c}${c ? `A${c} ${c} 0 0 1 ${x1 - c} ${bottom}` : ""}H${x0 + d}${d ? `A${d} ${d} 0 0 1 ${x0} ${bottom - d}` : ""}V${top + a}${a ? `A${a} ${a} 0 0 1 ${x0 + a} ${top}` : ""}Z`;
};
/** A tint keeps a solid 2px edge along its top, round corners and all; Committed is solid. */
function Shape({ tone, x0, x1, top, bottom, r }: { tone: Tone; x0: number; x1: number; top: number; bottom: number; r: number[] }) {
  if (tone === "c" || tone === "o") return <path className={`mo-f-${tone}`} d={boxPath(x0, x1, top, bottom, r)} />;
  return (
    <>
      <path className={`mo-f-${tone}`} d={boxPath(x0, x1, top, bottom, r)} />
      {bottom - top > 2 && <path className={`mo-f-${tone}t`} d={boxPath(x0, x1, top + 2, bottom, r)} />}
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
/** A month's parts as one spoken line: what the arrow keys read out, and one row of the list. */
export const monthLine = (m: PickMonth): string =>
  [
    `${whole(m)} ${m.year}: ${m.committed ? `${usd(m.committed)} committed` : "nothing committed"}`,
    m.renewals ? `${usd(m.renewals)} if clients stay` : "",
    m.pipeline ? `${usd(m.pipeline)} if proposals sign` : "",
    `${usd(m.best)} best case`,
    m.goal !== null && m.best < m.goal ? `${usd(m.goal - m.best)} under your goal` : "",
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
 * `open`: the page keeps the month and the card is the chart's all the same (the computer's schedule, where a month in the page's
 * own row opens it too). Then only the month whose card is open is marked on the chart.
 */
function usePick(months: PickMonth[], label: string, sel: number | null | undefined, onPick?: (i: number) => void, open?: { on: boolean; set: (on: boolean) => void }): Picked {
  const n = months.length;
  const own = !onPick;
  const [mine, setMine] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const ref = useRef<HTMLElement | null>(null);
  const from = (e: PointerEvent<HTMLElement> | React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - r.left) / Math.max(1, r.width)) * n)));
  };
  const put = useCallback((i: number | null) => (own ? setMine(i) : i === null ? open?.set(false) : (onPick!(i), open?.set(true))), [own, onPick, open]);
  // A tap anywhere else puts the card away.
  useEffect(() => {
    if (!own || mine === null) return;
    const away = (e: Event) => !ref.current?.contains(e.target as Node) && setMine(null);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [own, mine]);
  const picked = own ? mine : (sel ?? null);
  const card = over ?? (own ? mine : open?.on ? picked : null);
  const at = open ? card : (over ?? picked);
  const said = at ?? 0;
  return {
    at,
    card: own || open ? card : null,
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
        put((own ? mine : open?.on ? sel : null) === i ? null : i);
      },
      onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
        const go = (i: number) => (e.preventDefault(), setOver(null), put(Math.min(n - 1, Math.max(0, i))));
        const now = picked ?? -1;
        if (e.key === "ArrowRight" || e.key === "ArrowUp") go(now + 1);
        else if (e.key === "ArrowLeft" || e.key === "ArrowDown") go(picked === null ? 0 : now - 1);
        else if (e.key === "Home") go(0);
        else if (e.key === "End") go(n - 1);
        else if (e.key === "Escape" && (own ? mine !== null : open?.on)) (e.preventDefault(), e.stopPropagation(), put(null));
      },
      onBlur: () => own && setMine(null),
    },
  };
}

/** The month's parts in a small card, over the chart and beside the month it is about. */
function Tip({ m, x, w, once }: { m: PickMonth; x: number; w: number; once?: string }) {
  const TW = 196;
  const left = Math.min(Math.max(x - TW / 2, 0), Math.max(0, w - TW));
  const row = (cls: string, k: string, v: number) => (
    <span className={cls}>
      <span>{k}</span>
      <b>{usd(v)}</b>
    </span>
  );
  return (
    <div className="mo-tip" style={{ left, width: TW }} aria-hidden="true">
      <b className="mo-tip-h">{`${whole(m)} ${m.year}`}</b>
      {row("c", "Committed", m.committed)}
      {m.renewals > 0 && row("r", "Renewals", m.renewals)}
      {m.pipeline > 0 && row("p", "Pipeline", m.pipeline)}
      {row("all", "Best case", m.best)}
      {m.goal !== null && row("goal", m.best < m.goal ? "Short of your goal" : "Over your goal", Math.abs(m.best - m.goal))}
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

/** The months under a chart. `letters`: one letter each. The year stands under January and under the first month. */
function Axis({ months, cw, at, letters, years, big, first = true }: { months: ChartMonth[]; cw: number; at?: number | null; letters?: boolean; years?: boolean; big?: boolean; first?: boolean }) {
  const s = big ? 14 : 12;
  const H = years ? s + 26 : big ? 26 : 22;
  if (!cw) return <svg className="mo-axis" height={H} aria-hidden="true" />;
  return (
    <svg className="mo-axis" width={cw * months.length} height={H} aria-hidden="true">
      {months.map((m, i) => {
        const mid = (i + 0.5) * cw;
        const t = letters ? m.short[0] : m.short;
        const on = at === i;
        const pw = Math.min(cw - 1, letters ? 22 : s === 14 ? 44 : 30);
        return (
          <g key={m.month}>
            {on && <rect className="mo-f-ink" x={mid - pw / 2} y={2} width={pw} height={s + 8} rx={6} />}
            <text className={`mo-t${s} ${on ? "mo-w700 mo-i-white" : i === 0 && first && !letters ? "mo-w800 mo-i-ink" : "mo-w600 mo-i-mute"}`} x={mid} y={s + 5} textAnchor="middle">
              {t}
            </text>
            {years && (i === 0 || m.month.endsWith("-01")) && (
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
const Mark = ({ i, cw, h }: { i: number; cw: number; h: number }) => <rect className="mo-mark" x={i * cw} y={0} width={cw} height={h} rx={6} />;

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
              {/* One band over the whole month, colors and all. */}
              {pick.at !== null && <rect className="mo-mark-on" x={pick.at * d.cw} y={0} width={d.cw} height={full} rx={6} />}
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
              {d.texts.map((t, i) => (
                <Word key={i} t={t} H={H} />
              ))}
            </>
          )}
        </svg>
        {axis && <Axis months={months} cw={w / months.length} at={pick.at} years big={axis === "big"} />}
        {pick.card !== null && <Tip m={months[pick.card]} x={(pick.card + 0.5) * (w / months.length)} w={w} once={onceWords?.(pick.card)} />}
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
        <p className="mo-once" style={{ paddingLeft: Math.min(d.once.x, Math.max(0, w - 17 - measure(d.once.line, 12, 600) - 2)) }}>
          {d.once.line}
        </p>
      )}
      <MonthList months={months} label={label} />
    </div>
  );
}

/* ---------- bars ---------- */

export function Bars({
  months,
  h,
  label,
  bar = BAR,
  sel,
  onPick,
  open,
  letters,
  labels = true,
  axis = true,
  goalWords,
  onceWords,
  legend,
}: {
  months: PickMonth[];
  h: number;
  label: string;
  bar?: number;
  sel?: number | null;
  onPick?: (i: number) => void;
  /** The page keeps the month, and the chart still shows its card. */
  open?: { on: boolean; set: (on: boolean) => void };
  letters?: boolean;
  labels?: boolean;
  /** False: the months stand in the page's own row under the chart (the computer's schedule). */
  axis?: boolean;
  /** "Goal $20k", on the dashed line where there is room for it. */
  goalWords?: string;
  onceWords?: (i: number) => string | undefined;
  /** The colors in words, right under the chart. The goal's line joins them when its name found no room on the chart. */
  legend?: { tone: Tone; t: ReactNode }[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const w = useWidth(ref);
  const measure = useMeasure();
  const pick = usePick(months, label, sel, onPick, open);
  const font = typeof document !== "undefined" && document.fonts?.status === "loaded";
  // eslint-disable-next-line react-hooks/exhaustive-deps -- as in Sky
  const d = useMemo(() => (w ? barsOf(months, { w, h, measure, bar, labels, goalWords }) : null), [months, w, h, measure, bar, labels, goalWords, font]);
  const full = h + barsHead(months, { h, labels, goalWords });
  // Without its own row of months the page draws the ground's line, and the bars stand right on it.
  const tall = axis ? full + 1 : full;
  return (
    <div className="mo-chart" ref={ref}>
      <div className="mo-plot" {...pick.box}>
        <svg width={w} height={tall} style={{ height: tall }} aria-hidden="true">
          {d && (
            <>
              {pick.at !== null && <Mark i={pick.at} cw={d.cw} h={full} />}
              {d.bars.map((b, i) => (
                <g key={months[i].month}>
                  {b.parts.map((p) => (
                    <path key={p.tone} className={`mo-f-${p.tone}`} d={boxPath(b.x0, b.x1, full - p.y1, full - p.y0, p.top ? [4, 4, 0, 0] : [0, 0, 0, 0])} />
                  ))}
                </g>
              ))}
              {axis && <rect className="mo-f-line" x={0} y={full} width={w} height={1} />}
              <Goals goals={d.goals} H={full} />
              {d.goal && (
                <text className="mo-t12 mo-w700 mo-i-ink" x={d.goal.x} y={full - d.goal.y - 7}>
                  {d.goal.t}
                </text>
              )}
              {d.texts.map((t) => (
                <text key={t.t + t.mid} className="mo-t14 mo-w700 mo-i-ink" x={t.mid} y={full - t.y} textAnchor="middle">
                  {t.t}
                </text>
              ))}
            </>
          )}
        </svg>
        {axis && <Axis months={months} cw={w / months.length} at={pick.at} letters={letters} big={!letters && months.length <= 6} first={false} />}
        {pick.card !== null && <Tip m={months[pick.card]} x={(pick.card + 0.5) * (w / months.length)} w={w} once={onceWords?.(pick.card)} />}
      </div>
      {legend && <Legend items={d && goalWords && d.goals.length && !d.goal ? [...legend, { tone: "g", t: goalWords }] : legend} />}
      <MonthList months={months} label={label} />
    </div>
  );
}

/* ---------- one client's year ---------- */

/** One bar, with the days that matter under it. `line`: what a screen reader hears in its place. */
export function Strip({ row, months, marks, h = 32, size = 14, line, axis, once }: { row: Pick<ChartRow, "kind" | "cells">; months: ChartMonth[]; marks?: { day: string; text: string }[]; h?: number; size?: 12 | 14; line: string; axis?: boolean; once?: Tone }) {
  const ref = useRef<HTMLDivElement>(null);
  const w = useWidth(ref);
  const measure = useMeasure();
  const font = typeof document !== "undefined" && document.fonts?.status === "loaded";
  // eslint-disable-next-line react-hooks/exhaustive-deps -- as in Sky
  const d = useMemo(() => (w ? stripOf(row, months, { w, size, measure, marks, once }) : null), [row, months, w, size, measure, marks, once, font]);
  const under = marks?.length ? 20 : 0;
  const notch = Math.max(4, (h - size) / 2 - 5);
  return (
    <div className="mo-chart mo-strip" ref={ref} role="img" aria-label={line}>
      <svg width={w} height={h + under} style={{ height: h + under }} aria-hidden="true">
        {d && (
          <>
            <rect className="mo-f-none" x={0} y={0} width={w} height={h} rx={6} />
            {d.pieces.map((p, i) => {
              const r = [p.first ? 6 : 2, p.last ? 6 : 2, p.last ? 6 : 2, p.first ? 6 : 2];
              return (
                <g key={i}>
                  <Shape tone={p.tone} x0={p.x0} x1={p.x1} top={0} bottom={h} r={r} />
                  {p.t && (
                    <text className={`mo-t${size} mo-w700 mo-i-${p.tone}`} x={p.x0 + 9} y={h / 2 + size * 0.36}>
                      {p.t}
                    </text>
                  )}
                </g>
              );
            })}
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
      {axis && <Axis months={months} cw={w / months.length} years />}
    </div>
  );
}

/** Twelve squares and their letters: what is committed, what is a forecast, and what is empty. */
export function Squares({ row, months, line, letters = true, faint }: { row: Pick<ChartRow, "kind" | "cells">; months: ChartMonth[]; line: string; letters?: boolean; faint?: boolean }) {
  return (
    <div className={`mo-sq${faint ? " faint" : ""}`} role="img" aria-label={line}>
      {row.cells.map((c, i) => (
        <i key={months[i].month} className={c.committed ? "c" : c.forecast ? (row.kind === "deal" ? "p" : "r") : c.once ? "o" : undefined} />
      ))}
      {letters && months.map((m) => <span key={m.month}>{m.short[0]}</span>)}
    </div>
  );
}

/** The colors in words. */
export const Legend = ({ items, tint }: { items: { tone: Tone | "g"; t: ReactNode }[]; tint?: boolean }) => (
  <ul className={`mo-legend${tint ? " tint" : ""}`}>
    {items.map((x) => (
      <li key={x.tone} className={x.tone}>
        {x.t}
      </li>
    ))}
  </ul>
);
