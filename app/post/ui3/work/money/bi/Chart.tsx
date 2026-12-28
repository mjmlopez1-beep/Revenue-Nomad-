"use client";

/**
 * Money's chart (RN_BI): twelve months from this one, each client a block, what every month comes to as one line, the goal as a
 * dashed one, and every month under it hatched with how much it is short. Each month is a button: it says all of its numbers
 * (so the chart can be read with no picture), shows them under the pointer, and opens the month beside the chart.
 *
 * Soft depth (owner, Dec 28, 2026: "Go with option 1"): the view is flat and to scale. A block goes from light to dark, has a thin
 * light on its top edge and a soft shadow, and rises a little under the pointer or the keyboard. A gap stays flat and hatched.
 */
import { useId, useLayoutEffect, useRef, useState } from "react";
import { shortOf, type StartBy, dayFull } from "@/lib/moneyAim";
import type { MoneyPage } from "@/lib/moneyTypes";
import { many } from "@/lib/moneyWords";
import { usd } from "../chart";

type Tone = "signed" | "stay" | "sign" | "once";
const INK = "#10201b", MUTE = "#5a6963", BAD = "#b8432f";
const FILL: Record<Tone, string> = { signed: "#0e6b4f", stay: "#bfe0d1", sign: "#cbd8f6", once: "#a9b7b1" };
/** Top, middle and bottom of a block. Its words keep 4.5 to 1 on all three. */
const DEPTH: Record<Tone, [string, string, string]> = { signed: ["#1d8566", "#0e6b4f", "#095540"], stay: ["#ddf1e8", "#bfe0d1", "#a6d0be"], sign: ["#e6edfd", "#cbd8f6", "#b2c4f0"], once: ["#d3dcd8", "#bcc8c3", "#a9b7b1"] };
const ON: Record<Tone, string> = { signed: "#fff", stay: "#0b3b2c", sign: "#1c326f", once: INK };
export const SAYS: Record<Tone, string> = { signed: "signed", stay: "if they stay", sign: "if they sign", once: "once" };
/** This many clients are a block of their own, and only one who pays this much of it all; the rest are one together. */
const OWN = 5;
const BIG = 0.06;

interface Block {
  a: number;
  z: number;
  lo: number;
  cents: number;
  tone: Tone;
  name: string;
}
/** A quarter's pay in whole dollars leaves one month a dollar off: the same pay all the same. */
const near = (a: number, b: number) => Math.abs(a - b) <= 100;
/** The blocks, bottom up: one for as long as a client pays the same, stands on the same and is as sure. */
function blocksOf(page: MoneyPage, onlyOnce: boolean): Block[] {
  type Row = { name: string; cells: Record<Tone, number>[] };
  const rows: Row[] = page.rows
    .filter((r) => (onlyOnce ? r.once > 0 : r.sum > 0))
    .map((r) => ({
      name: r.face.short,
      cells: r.cells.map((c) => {
        const sign = r.kind === "deal" ? c.forecast : (c.signs ?? 0);
        return onlyOnce ? { signed: 0, stay: 0, sign: 0, once: c.once } : { signed: c.committed, stay: c.forecast - sign, sign, once: 0 };
      }),
    }));
  const paid = (r: Row) => r.cells.reduce((n, c) => n + c.signed + c.stay + c.sign + c.once, 0);
  const all12 = rows.reduce((n, r) => n + paid(r), 0);
  const own = rows.length > OWN ? rows.slice(0, OWN - 1).filter((r) => paid(r) >= all12 * BIG) : rows;
  const rest = rows.slice(own.length);
  const all = rest.length ? [...own, { name: own.length ? `${rest.length} more` : many(rest.length, "client", page.rows.some((r) => r.kind === "deal" && (onlyOnce ? r.once : r.sum) > 0) ? "clients and deals" : "clients"), cells: page.months.map((_, i) => rest.reduce((n, r) => ({ signed: n.signed + r.cells[i].signed, stay: n.stay + r.cells[i].stay, sign: n.sign + r.cells[i].sign, once: n.once + r.cells[i].once }), { signed: 0, stay: 0, sign: 0, once: 0 })) }] : own;
  const base = page.months.map(() => 0);
  const out: Block[] = [];
  for (const r of all) {
    const live: Partial<Record<Tone, Block>> = {};
    r.cells.forEach((c, i) => {
      for (const tone of ["signed", "stay", "sign", "once"] as const) {
        if (!c[tone]) continue;
        const had = live[tone];
        if (had && had.z === i && near(had.lo, base[i]) && near(had.cents, c[tone])) had.z = i + 1;
        else out.push((live[tone] = { a: i, z: i + 1, lo: base[i], cents: c[tone], tone, name: r.name }));
        base[i] += c[tone];
      }
    });
  }
  return out;
}
/** A round step that makes about five lines. */
function stepOf(max: number): number {
  const raw = max / 6;
  const ten = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 2.5, 5, 10].find((k) => k * ten >= raw) ?? 10) * ten;
}
const scale = (cents: number): string => {
  const d = cents / 100;
  const say = (n: number, k: string) => `$${Number(n.toFixed(1)).toLocaleString("en-US")}${k}`;
  return d === 0 ? "0" : d >= 1_000_000 ? say(d / 1_000_000, "M") : d >= 1000 ? say(d / 1000, "k") : say(d, "");
};
const wide = (t: string, px: number) => t.length * px * 0.56;

/** What one month comes to, in one sentence after another. */
export function monthWords(page: MoneyPage, i: number): string {
  const m = page.months[i];
  const part = [m.committed && `${usd(m.committed)} signed`, m.renewals && `${usd(m.renewals)} if they stay`, m.pipeline && `${usd(m.pipeline)} if they sign`].filter(Boolean).join(", ");
  const by = shortOf(m);
  return [`${m.name} ${m.year}: ${usd(m.best)} in all.`, part && `${part}.`, m.once || m.onceMaybe ? `${usd(m.once + m.onceMaybe)} once, not in the total.` : "", m.goal === null ? "" : by ? `${usd(by)} short of ${usd(m.goal)}.` : `Reaches ${usd(m.goal)}.`].filter(Boolean).join(" ");
}

export function BiChart({ page, h, start, goal = true, sel, onMonth }: { page: MoneyPage; h: number; start?: StartBy | null; goal?: boolean; sel?: string | null; onMonth?: (month: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const [tab, setTab] = useState(0);
  /** What rises: the block under the pointer, or a month's blocks while the keyboard is on it. */
  const [up, setUp] = useState<{ block?: number; month?: number } | null>(null);
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setW(Math.floor(el.clientWidth));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const onlyOnce = page.sum.best === 0 && page.sum.once + page.sum.onceMaybe > 0;
  const flag = start?.k === "by" || start?.k === "now" ? start : null;
  const small = w < 560;
  const L = 48, T = flag ? 42 : 20, B = 30, H = h - T - B;
  const goals = goal && page.months.some((m) => m.goal !== null);
  const most = Math.max(0, ...page.months.map((m) => (onlyOnce ? m.once + m.onceMaybe : m.best)), ...(goals ? page.months.map((m) => m.goal ?? 0) : []));
  // Nobody pays yet: a scale of the usual size.
  const top = (most ? Math.max(100_000, most) : 1_000_000) * 1.13;
  const step = stepOf(top);
  const X = (m: number) => L + (m * (w - L)) / 12;
  const Y = (v: number) => T + H - (v / top) * H;
  // The marker: on the first of its month, or at today in this one.
  const [year, month, date] = page.today.split("-").map(Number);
  const sx = !flag ? null : flag.k === "by" ? X(page.months.findIndex((m) => m.month === flag.day.slice(0, 7))) : X((date - 1) / new Date(Date.UTC(year, month, 0)).getUTCDate());
  const goalLine = goals ? page.months.map((m, i) => (m.goal === null ? "" : `${i === 0 || page.months[i - 1].goal === null ? "M" : "L"}${X(i)} ${Y(m.goal)}L${X(i + 1)} ${Y(m.goal)}`)).join("") : "";
  const last = [...page.months].reverse().find((m) => m.goal !== null);
  // Months short by the same, side by side, are one hatched stretch.
  const gaps: { a: number; z: number; best: number; by: number }[] = [];
  if (goals)
    page.months.forEach((m, i) => {
      const by = shortOf(m);
      const had = gaps[gaps.length - 1];
      if (by && had && had.z === i && near(had.best, m.best) && near(had.by, by)) had.z = i + 1;
      else if (by) gaps.push({ a: i, z: i + 1, best: m.best, by });
    });
  const label = (b: Block, k: number) => {
    const x0 = X(b.a), x1 = X(b.z), y0 = Y(b.lo + b.cents) + 1, q = Y(b.lo) - Y(b.lo + b.cents) - 2;
    const val = `${usd(b.cents)}${b.tone === "once" ? " once" : ` ${SAYS[b.tone]}`}`;
    // The words start after the marker when it runs through the block, and keep clear of the goal's line.
    let x = x0 + 13;
    const [two, one] = [Math.max(wide(b.name, 14.6), wide(val, 13)), wide(b.name, 14.6) + 10 + wide(val, 13)];
    let c = y0 + q / 2;
    let tall = q;
    if (goals && page.months[b.a].goal !== null) {
      const g = Y(page.months[b.a].goal!);
      if (g > y0 && g < y0 + q) {
        const [up, down] = [g - y0, y0 + q - g];
        tall = Math.max(up, down) - 4;
        c = up > down ? y0 + up / 2 : g + down / 2;
      }
    }
    const need = tall > 50 ? two : one;
    if (sx !== null && sx >= x0 - 1 && sx < x + need) x = sx + 13;
    const room = x1 - x - 8;
    const ink = ON[b.tone];
    if (tall > 50 && room >= two) return (<g key={k} fill={ink}><text x={x} y={c - 3} fontSize="14" fontWeight="700">{b.name}</text><text x={x} y={c + 16} fontSize="13" fontWeight="500">{val}</text></g>); // prettier-ignore
    if (tall > 19 && room >= one) return (<text key={k} x={x} y={c + 5} fontSize="14" fontWeight="700" fill={ink}>{b.name}<tspan dx="9" fontSize="13" fontWeight="500">{val}</tspan></text>); // prettier-ignore
    if (tall > 19 && room >= wide(b.name, 14.6) + 6) return (<text key={k} x={x} y={c + 5} fontSize="14" fontWeight="700" fill={ink}>{b.name}</text>); // prettier-ignore
    return null;
  };
  const blocks = blocksOf(page, onlyOnce);
  const over = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const [x, y] = [e.clientX - r.left, e.clientY - r.top];
    const k = blocks.findIndex((b) => x >= X(b.a) && x < X(b.z) && y <= Y(b.lo) && y >= Y(b.lo + b.cents));
    if (up?.block !== (k < 0 ? undefined : k) || up?.month !== undefined) setUp(k < 0 ? null : { block: k });
  };
  const line = page.months.map((m, i) => `${i ? "V" : `M${X(0)} `}${Y(m.best)}H${X(i + 1)}`).join("");
  const word = !flag ? "" : flag.k === "by" ? `Start by ${dayFull(flag.day, page.today)}` : "Start now";
  const fw = wide(word, 13) + 34;
  const fx = sx === null ? 0 : Math.min(Math.max(sx - fw / 2, 0), w - fw);
  const tip = at === null ? null : page.months[at];
  return (
    <div className="bi-chart" ref={box} style={{ height: h }} onPointerMove={over} onPointerLeave={() => (setAt(null), setUp(null))}>
      {w > 0 && (
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
          <defs>
            <pattern id={id} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="7" height="7" fill="#fdf3f0" />
              <rect width="1.6" height="7" fill="#e9b4a8" />
            </pattern>
            {(Object.keys(DEPTH) as Tone[]).map((k) => (
              <linearGradient key={k} id={`${id}${k}`} x1="0" x2="0" y1="0" y2="1">
                <stop stopColor={DEPTH[k][0]} />
                <stop offset=".55" stopColor={DEPTH[k][1]} />
                <stop offset="1" stopColor={DEPTH[k][2]} />
              </linearGradient>
            ))}
            <filter id={`${id}low`} filterUnits="userSpaceOnUse" x="0" y="0" width={w} height={h}>
              <feDropShadow dx="0" dy="5" stdDeviation="5" floodColor="#10201b" floodOpacity=".2" />
            </filter>
          </defs>
          {Array.from({ length: Math.floor(top / step) + 1 }, (_, k) => (
            <g key={k}>
              <line x1={L} x2={w} y1={Y(k * step)} y2={Y(k * step)} stroke={k ? "#e9eeeb" : "#b9c5bf"} />
              <text x={L - 10} y={Y(k * step) + 4} textAnchor="end" fontSize="12" fontWeight="500" fill={MUTE}>
                {scale(k * step)}
              </text>
            </g>
          ))}
          {page.months.map((m, i) => (m.month === sel || at === i ? <rect key={m.month} x={X(i)} y={T - 6} width={X(1) - X(0)} height={H + 6} rx="4" fill="#10201b" opacity={m.month === sel ? 0.07 : 0.035} /> : null))}
          {gaps.map((g) => (
            <rect key={g.a} x={X(g.a) + 1} y={Y(g.best + g.by)} width={X(g.z) - X(g.a) - 2} height={Math.max(2, Y(g.best) - Y(g.best + g.by) - 1)} rx="6" fill={`url(#${id})`} />
          ))}
          {blocks.map((b, k) => {
            const [x, y] = [X(b.a) + 2, Y(b.lo + b.cents) + 2];
            const [bw, bh] = [Math.max(2, X(b.z) - X(b.a) - 4), Math.max(1.5, Y(b.lo) - Y(b.lo + b.cents) - 3)];
            const r = Math.min(7, bw / 2, bh / 2);
            const lift = up?.block === k || (up?.month !== undefined && b.a <= up.month && up.month < b.z);
            return (
              <g key={k} className={lift ? "bi-block up" : "bi-block"}>
                <rect x={x} y={y} width={bw} height={bh} rx={r} fill={`url(#${id}${b.tone})`} filter={`url(#${id}low)`} />
                {bh > 9 && bw > 18 && <path d={`M${x + r} ${y + 1}H${x + bw - r}`} stroke="#fff" strokeOpacity={b.tone === "signed" ? 0.4 : 0.9} strokeWidth="1.6" strokeLinecap="round" />}
                {label(b, k)}
              </g>
            );
          })}
          {!onlyOnce && page.sum.best > 0 && <path d={line} fill="none" stroke={INK} strokeWidth="2" strokeLinejoin="round" />}
          {goalLine && <path d={goalLine} fill="none" stroke={INK} strokeWidth="1.4" strokeDasharray="3 4" />}
          {gaps.map((g) => {
            const [gw, gh] = [X(g.z) - X(g.a), Y(g.best) - Y(g.best + g.by)];
            const t = [`${usd(g.by)} short`, usd(g.by)].find((s) => wide(s, 14) + 16 <= gw);
            if (!t || gh < 26) return null;
            const [pw, cy] = [Math.min(gw - 4, wide(t, 14) + 26), Y(g.best + g.by / 2)];
            // Beside the marker, never under it.
            let cx = X((g.a + g.z) / 2);
            if (sx !== null && Math.abs(cx - sx) < pw / 2 + 6) cx = sx + pw / 2 + 10 <= X(g.z) ? sx + pw / 2 + 10 : cx;
            return (
              <g key={g.a}>
                <rect x={cx - pw / 2} y={cy - 13} width={pw} height="26" rx="8" fill="#fff" stroke="#e9b4a8" />
                <text x={cx} y={cy + 5} textAnchor="middle" fontSize={pw < 60 ? 12 : 14} fontWeight="700" fill={BAD}>
                  {t}
                </text>
              </g>
            );
          })}
          {last && goals && (
            <g>
              {/* Over a block its words have a ground of their own. */}
              {last.best > last.goal! && <rect x={w - wide(`Goal ${usd(last.goal!)}`, 13.6) - 16} y={Y(last.goal!) - 27} width={wide(`Goal ${usd(last.goal!)}`, 13.6) + 14} height="22" rx="7" fill="#fff" stroke="#d6deda" />}
              <text x={w - (last.best > last.goal! ? 9 : 2)} y={Y(last.goal!) - (last.best > last.goal! ? 11 : 8)} textAnchor="end" fontSize="13" fontWeight="700" fill={INK}>
                Goal {usd(last.goal!)}
              </text>
            </g>
          )}
          {sx !== null && (
            <>
              <line x1={sx} x2={sx} y1="26" y2={T + H} stroke={INK} strokeWidth="1.6" />
              <circle cx={sx} cy={T + H} r="4" fill={INK} />
              <rect x={fx} y="0" width={fw} height="28" rx="8" fill={INK} />
              <text x={fx + fw / 2} y="19" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff">
                {word}
              </text>
            </>
          )}
          {page.months.map((m, i) => {
            // The year is said where it changes.
            const turn = i > 0 && m.year !== page.months[i - 1].year;
            return (
              <text key={m.month} x={X(i + 0.5)} y={h - 8} textAnchor="middle" fontSize={small ? 12 : 13} fontWeight={turn || m.month === sel ? 700 : 500} fill={turn || m.month === sel ? INK : MUTE}>
                {small ? (turn ? `’${String(m.year).slice(2)}` : m.short[0]) : turn ? `${m.short} ${m.year}` : m.short}
              </text>
            );
          })}
        </svg>
      )}
      <div className="bi-months" role="group" aria-label="The next 12 months" style={{ left: L }}>
        {page.months.map((m, i) => (
          <button
            key={m.month}
            type="button"
            data-month={m.month}
            aria-label={monthWords(page, i)}
            aria-pressed={onMonth ? sel === m.month : undefined}
            tabIndex={i === tab ? 0 : -1}
            onPointerEnter={() => setAt(i)}
            onFocus={(e) => (setAt(i), setTab(i), e.currentTarget.matches(":focus-visible") && setUp({ month: i }))}
            onBlur={() => (setAt(null), setUp(null))}
            onClick={() => onMonth?.(m.month)}
            onKeyDown={(e) => {
              const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: 11 }[e.key];
              if (to === undefined || to < 0 || to > 11) return;
              e.preventDefault();
              (e.currentTarget.parentElement!.children[to] as HTMLElement).focus();
            }}
          />
        ))}
      </div>
      {tip && w > 0 && (
        <div className="bi-tip" aria-hidden="true" style={at! < 6 ? { left: X(at! + 1) + 6 } : { right: w - X(at!) + 6 }}>
          <b>
            {tip.name} {tip.year}
          </b>
          {(
            [
              ["signed", "Signed", tip.committed],
              ["stay", "If they stay", tip.renewals],
              ["sign", "If they sign", tip.pipeline],
              ["once", "Once", tip.once + tip.onceMaybe],
            ] as const
          )
            .filter((r) => r[2] > 0)
            .map(([k, t, v]) => (
              <span key={k}>
                <i style={{ background: FILL[k] }} />
                {t}
                <em>{usd(v)}</em>
              </span>
            ))}
          <span className="sum">
            Best case<em>{usd(tip.best)}</em>
          </span>
          {goals && shortOf(tip) > 0 && (
            <span className="bad">
              Short<em>{usd(shortOf(tip))}</em>
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/** What the colors stand for: only the ones the chart has. */
export function Legend({ page, goal = true }: { page: MoneyPage; goal?: boolean }) {
  const { sum } = page;
  const on = [
    { k: "signed", t: "Signed", c: FILL.signed, is: sum.committed > 0 },
    { k: "stay", t: "If they stay", c: FILL.stay, is: sum.renewals > 0 },
    { k: "sign", t: "If they sign", c: FILL.sign, is: sum.pipeline > 0 },
    { k: "once", t: "One-time project", c: FILL.once, is: sum.best === 0 && sum.once + sum.onceMaybe > 0 },
    { k: "short", t: "Short of goal", c: "repeating-linear-gradient(45deg,#e9b4a8 0 2px,#fdf3f0 2px 5px)", is: goal && page.months.some((m) => shortOf(m) > 0) },
  ].filter((x) => x.is);
  return (
    <div className="bi-leg">
      <b>Next 12 months</b>
      <p>
        {on.map((x) => (
          <span key={x.k}>
            <i style={{ background: x.c }} />
            {x.t}
          </span>
        ))}
      </p>
    </div>
  );
}
