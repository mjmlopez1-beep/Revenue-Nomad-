/**
 * Where everything on a Money chart goes, worked out without a browser (Months.tsx draws it as SVG).
 *
 *   skyOf     twelve months as one skyline: a block is as tall as the money and as long as the months it stays the same.
 *             Committed is solid. Renewals and Pipeline are tints with a solid 2px top edge. Up to five agreements get a block
 *             each; more than that, one shape per kind, so 40 clients read as easily as three.
 *   barsOf    one stacked bar a month (Money's six months, a client's twelve).
 *   stripOf   one client's year as one bar: a piece for as long as what they pay, and how sure it is, stays the same.
 *
 * Every word is measured before it is placed (`measure`, a canvas in the browser, a table of widths in the tests): a name goes
 * inside a block only when it fits, and a number goes on the skyline only where the level changes. What found no room comes
 * back in `below`, to be said in a line under the chart. Money is whole cents. Heights run up from the ground; the drawing
 * turns them over.
 */
import type { RowView } from "@/lib/moneyTypes";

/** Committed, Renewals, Pipeline, and a one-time project. */
export type Tone = "c" | "r" | "p" | "o";
export type Measure = (text: string, size: number, weight: number) => number;

/** One month as a chart needs it (MoneyPage.months has more). */
export interface ChartMonth {
  month: string;
  short: string;
  year: number;
  committed: number;
  renewals: number;
  pipeline: number;
  best: number;
  goal: number | null;
}
export type ChartRow = Pick<RowView, "id" | "kind" | "cells" | "once"> & { face: { name: string; short: string } };

export interface Txt {
  x: number;
  y: number;
  t: string;
  size: number;
  weight: number;
  /** ink: the page's own; hot: brown, for what is short; else the ink of the block it stands on. */
  ink: "ink" | "hot" | "c" | "r" | "p";
}
export interface Rect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
export interface Block extends Rect {
  tone: Tone;
  /** Rounded at the top left and the top right. */
  rl: number;
  rr: number;
}
export interface SkyShape {
  w: number;
  /** The drawing's whole height, room for "Now" and its number included. */
  h: number;
  /** One month's width. */
  cw: number;
  blocks: Block[];
  risers: (Rect & { tone: Tone })[];
  /** Where the best case is under the goal. */
  gaps: Rect[];
  goals: { x0: number; x1: number; y: number }[];
  now: { x: number; w: number; y: number } | null;
  texts: Txt[];
  /** Agreements with no room for their name: said under the chart. */
  below: { tone: Tone; line: string }[];
  once: { x: number; line: string } | null;
}

export const usd = (cents: number): string => `${cents < 0 ? "-" : ""}$${Math.abs(Math.round(cents / 100)).toLocaleString("en-US")}`;
/** "$12.5k", "$250k", "$1.2m": the short form over a bar. */
export const usdShort = (cents: number): string => {
  const n = Math.round(cents / 100);
  const cut = (x: number) => String(Math.round(x * 10) / 10);
  return n >= 999_950 ? `$${cut(n / 1_000_000)}m` : n >= 1000 ? `$${cut(n / 1000)}k` : `$${n}`;
};
const daysIn = (month: string): number => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
/** Letter spacing of the chart's 12px words (money.css .mo-t12). */
export const TIGHT = -0.2;
const NOW = 22;

export interface SkyOpts {
  w: number;
  /** The tallest month's height. */
  h: number;
  /** "kind": one shape per kind however few the clients (the schedule, whose rows say who). */
  by?: "auto" | "kind";
  measure: Measure;
  /** Leave out "Now" (a chart that is not about today). */
  now?: boolean;
  /** Size of the numbers and names. */
  num?: number;
  /** Leave out the projects' own line. */
  lane?: boolean;
}

/** One shape on the skyline: what it is a month at a time, and where it stands. */
interface Part {
  tone: "c" | "r" | "p";
  v: number[];
  lo: number[];
  hi: number[];
  words: string[][] | ((level: number) => string[][]);
  who: string;
  line: string;
}

export function skyOf(months: ChartMonth[], rows: ChartRow[], today: string, o: SkyOpts): SkyShape {
  const num = o.num ?? 14;
  const SUB = 12;
  const N = months.length;
  const W = o.w;
  const cw = W / N;
  const showNow = o.now !== false;
  // Room for "Now" above the tallest block, and as much again for that block's number.
  const H = NOW * 2 + o.h;
  const wide = (t: string, size: number, weight: number) => o.measure(t, size, weight) + (size <= 12 ? TIGHT * t.length : 0);
  const top = Math.max(...months.map((m) => Math.max(m.best, m.goal ?? 0)), 1);
  const Y = (cents: number) => (cents * o.h) / top;
  const goals = months.map((m) => m.goal);
  const best = months.map((m) => m.best);
  const paid = rows.filter((r) => r.cells.some((c) => c.committed || c.forecast));
  const byKind = o.by === "kind" || paid.length > 5;
  const same = (a: number, b: number) => Math.abs(a - b) < 50;

  /* ---- the shapes, from the ground up ---- */
  const parts: Part[] = [];
  const base = Array<number>(N).fill(0);
  const stack = (tone: Part["tone"], v: number[], words: Part["words"], who: string = tone, line = "") => {
    const lo = [...base];
    v.forEach((x, i) => (base[i] += x));
    if (v.some(Boolean)) parts.push({ tone, v, lo, hi: [...base], words, who, line });
  };
  if (byKind) {
    const named = o.by === "kind";
    const out = paid.filter((r) => r.kind === "deal");
    stack("c", months.map((m) => m.committed), [["Committed"]]);
    stack("r", months.map((m) => m.renewals), named ? [["Renewals"]] : [["Your clients", "If they stay"], ["If they stay"]]);
    const one = out.length === 1 ? out[0] : null;
    const a = one ? Math.max(...one.cells.map((c) => c.forecast)) : 0;
    stack(
      "p",
      months.map((m) => m.pipeline),
      named ? [["Pipeline"]] : one ? [[one.face.name, `${usd(a)} if they sign`], [`${one.face.name} ${usd(a)}`], [one.face.short]] : [[`${out.length} proposals`, "If they sign"], [`${out.length} proposals`]],
      "p",
      named ? "" : one ? `${one.face.name}, ${usd(a)} if they sign` : `${out.length} proposals, if they sign`,
    );
  } else {
    const lastSure = (r: ChartRow) => r.cells.reduce((n, c, i) => (c.committed ? i : n), -1);
    const size = (r: ChartRow) => Math.max(...r.cells.map((c) => c.committed + c.forecast));
    const first = (r: ChartRow) => r.cells.findIndex((c) => c.forecast);
    const clients = paid.filter((r) => r.kind === "client").sort((a, b) => lastSure(b) - lastSure(a) || size(b) - size(a));
    const deals = paid.filter((r) => r.kind === "deal").sort((a, b) => first(a) - first(b) || size(b) - size(a));
    for (const r of [...clients, ...deals]) {
      const { name, short } = r.face;
      const say = (cond: string) => (level: number) => [
        [name, `${usd(level)} ${cond}`],
        [name, usd(level)],
        [`${name} ${usd(level)} ${cond}`],
        [`${name} ${usd(level)}`],
        ...(cond === "committed" ? [["Committed", usd(level)], ["Committed"]] : []),
        [short, usd(level)],
        [short],
      ];
      const line = `${name}, ${usd(size(r))} ${r.kind === "deal" ? "if they sign" : r.cells.some((c) => c.forecast) ? "if they stay" : "committed"}`;
      stack("c", r.cells.map((c) => c.committed), say("committed"), r.id, line);
      stack(r.kind === "deal" ? "p" : "r", r.cells.map((c) => c.forecast), say(r.kind === "deal" ? "if they sign" : "if they stay"), r.id, line);
    }
  }

  /* ---- where the goal is missed ---- */
  const missed: { i: number; j: number; by: number[] }[] = [];
  const gaps: Rect[] = [];
  for (let i = 0; i < N; i++) {
    const goal = goals[i];
    if (goal === null || best[i] >= goal) continue;
    const g = missed[missed.length - 1];
    if (g && g.j === i - 1) {
      g.j = i;
      g.by.push(goal - best[i]);
    } else missed.push({ i, j: i, by: [goal - best[i]] });
    gaps.push({ x0: i * cw, x1: (i + 1) * cw, y0: Y(best[i]), y1: Y(goal) });
  }

  /* ---- the blocks ---- */
  const blocks: Block[] = [];
  const risers: SkyShape["risers"] = [];
  for (const p of parts) {
    // The same shape going on at another level keeps no gap; anything else beside it does.
    const joins = (a: number, b: number) => a >= 0 && b < N && !!p.v[a] && !!p.v[b] && Math.min(p.hi[a], p.hi[b]) - Math.max(p.lo[a], p.lo[b]) > 0;
    for (let i = 0; i < N; ) {
      if (!p.v[i]) {
        i++;
        continue;
      }
      let j = i;
      while (j + 1 < N && p.v[j + 1] && same(p.lo[j + 1], p.lo[i]) && same(p.hi[j + 1], p.hi[i])) j++;
      const lift = p.lo[i] > 0 ? 2 : 0;
      const tall = Math.max(3, Y(p.hi[i] - p.lo[i]) - lift);
      const free = (a: number) => a < 0 || a >= N || best[a] < p.hi[i] - 50;
      const x0 = i * cw + (i === 0 || joins(i - 1, i) ? 0 : 1);
      // Where the shape goes on, the two halves overlap a little: edges that only meet show a hairline between them.
      const x1 = (j + 1) * cw - (j === N - 1 ? 0 : joins(j, j + 1) ? -0.6 : 1);
      const y0 = Y(p.lo[i]) + lift;
      blocks.push({ tone: p.tone, x0, x1, y0, y1: y0 + tall, rl: free(i - 1) && !joins(i - 1, i) ? 4 : 0, rr: free(j + 1) && !joins(j, j + 1) ? 4 : 0 });
      // The riser between two levels of one shape, so its top reads as one line.
      if (p.tone !== "c" && joins(j, j + 1)) {
        const [a, b] = [Y(p.hi[j]), Y(p.hi[j + 1])].sort((m, n) => m - n);
        const at = (j + 1) * cw;
        if (b - a > 2) risers.push({ tone: p.tone, x0: at - 1, x1: at + 1, y0: a, y1: b });
      }
      i = j + 1;
    }
  }

  /* ---- the goal ---- */
  const goalY = goals.map((g) => (g === null ? null : Y(g)));
  const dashes: SkyShape["goals"] = [];
  for (let i = 0; i < N; ) {
    const y = goalY[i];
    if (y === null) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < N && goalY[j + 1] === y) j++;
    dashes.push({ x0: i * cw, x1: (j + 1) * cw, y });
    i = j + 1;
  }

  /* ---- today ---- */
  const placed: Rect[] = [];
  const texts: Txt[] = [];
  const nowX = showNow ? ((Number(today.slice(8, 10)) - 0.5) / daysIn(today.slice(0, 7))) * cw : -99;
  const hits = (a: Rect, list: Rect[], m = 2) => list.some((b) => a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.y0 < b.y1 + m && a.y1 > b.y0 - m);
  const text = (x: number, y: number, t: string, size: number, weight: number, ink: Txt["ink"]) => {
    texts.push({ x, y, t, size, weight, ink });
    placed.push({ x0: x, x1: x + wide(t, size, weight), y0: y, y1: y + size + 4 });
  };
  const runs: { i: number; j: number; n: number }[] = [];
  best.forEach((n, i) => {
    const r = runs[runs.length - 1];
    if (r && same(r.n, n)) r.j = i;
    else runs.push({ i, j: i, n });
  });
  const wn = (n: number) => wide(usd(n), num, 700);
  const firstFits = runs[0].n > 0 && (runs[0].j + 1) * cw >= wn(runs[0].n) + 10;
  let now: SkyShape["now"] = null;
  if (showNow) {
    const w = wide("Now", 12, 700) + 14;
    now = { x: Math.max(1, nowX), w, y: o.h + NOW };
    placed.push({ x0: 0, x1: w, y0: o.h + NOW, y1: H });
    if (!firstFits) text(w + 7, o.h + NOW + (NOW - num - 4) / 2, usd(runs[0].n), num, 700, "ink");
  }

  /* ---- words inside the blocks ---- */
  const named = new Set<string>();
  const unnamed: Part[] = [];
  for (const p of parts) {
    let done = false;
    const spans: Rect[] = [];
    for (let i = 0; i < N; i++)
      for (let j = i; j < N && p.v[j]; j++) {
        const y0 = Math.max(...p.lo.slice(i, j + 1).map(Y)) + (p.lo[i] > 0 ? 2 : 0);
        const y1 = Math.min(...p.hi.slice(i, j + 1).map(Y)) - (p.tone === "c" ? 0 : 2);
        const g = goalY.slice(i, j + 1).filter((v): v is number => v !== null && v > y0 && v < y1);
        const cuts = g.length ? [[y0, Math.min(...g) - 2], [Math.max(...g) + 2, y1]] : [[y0, y1]];
        for (const [a, b] of cuts) if (b > a) spans.push({ x0: i * cw + (i ? 1 : 0), x1: (j + 1) * cw - 1, y0: a, y1: b });
      }
    const levels = p.v.filter(Boolean).sort((a, b) => a - b);
    const tries = typeof p.words === "function" ? p.words(levels[Math.floor(levels.length / 2)]) : p.words;
    for (const lines of tries) {
      const one = lines.length === 1;
      for (const [a, b] of [[num, SUB], [12, 12]]) {
        const s0 = one ? 12 : a;
        const tw = Math.max(wide(lines[0], s0, 700), one ? 0 : wide(lines[1], b, 600));
        const th = one ? 15 : s0 + 4 + b + 4;
        const from = (q: Rect) => Math.max(q.x0 + 8, q.x0 < nowX + 1 ? nowX + 6 : 0);
        const fit = spans
          .filter((q) => q.x1 - from(q) >= tw + 4 && q.y1 - q.y0 >= (one ? 14.5 : th + 4))
          .sort((m, n) => (n.x1 - n.x0) * (n.y1 - n.y0) - (m.x1 - m.x0) * (m.y1 - m.y0))[0];
        if (!fit) continue;
        const room = fit.y1 - fit.y0;
        const yTop = room > th * 2.1 ? fit.y1 - 9 : fit.y1 - (room - th) / 2;
        const x = from(fit);
        if (one) text(x, yTop - 15.5, lines[0], 12, 700, p.tone);
        else {
          text(x, yTop - s0 - 4, lines[0], s0, 700, p.tone);
          text(x, yTop - th, lines[1], b, 600, p.tone);
        }
        named.add(p.who);
        done = true;
        break;
      }
      if (done) break;
    }
    // A thin band on top of a wide chart carries its name on its own roof.
    if (!done && o.by === "kind") {
      const roof = p.v.map((v, i) => v > 0 && same(p.hi[i], best[i]));
      const i = roof.indexOf(true);
      let j = i;
      while (i >= 0 && j + 1 < N && roof[j + 1] && Math.abs(best[j + 1] - best[i]) < best[i] * 0.03) j++;
      const w = wide(tries[0][0], 12, 700);
      if (i >= 0 && (j - i + 1) * cw > w + 90) {
        text((j + 1) * cw - w - 2, Y(Math.max(...best.slice(i, j + 1))) + 4, tries[0][0], 12, 700, p.tone);
        done = true;
      }
    }
    if (!done) unnamed.push(p);
  }

  /* ---- a number where the level changes ---- */
  const most = Math.max(...best);
  const struck = (t: Rect) => goalY.some((g, i) => g !== null && (i + 1) * cw > t.x0 && i * cw < t.x1 && g > t.y0 + 1 && g < t.y1 - 1);
  const near = (m: number, n: number) => Math.abs(m - n) <= most * 0.03;
  const wants = runs
    .map((r, q) => ({ ...r, q, a: r.i, b: r.j, step: q ? Math.abs(r.n - runs[q - 1].n) : Infinity, peak: same(r.n, most), last: q === runs.length - 1 }))
    .filter((r) => (r.q ? r.n > 0 : firstFits || !showNow) && (r.peak || r.last || r.step >= most * 0.1))
    .sort((m, n) => Number(n.peak) - Number(m.peak) || Number(n.last) - Number(m.last) || n.step - m.step);
  // The top number and the last one may lean over neighbours that are all but level with them.
  for (const r of wants) {
    if (r.peak) while (r.b + 1 < N && near(best[r.b + 1], r.n)) r.b++;
    if (r.last) while (r.a > 0 && near(best[r.a - 1], r.n)) r.a--;
  }
  let left = 4;
  for (const r of wants) {
    if (!left) break;
    const w = wn(r.n);
    const [a, b] = [r.a * cw, (r.b + 1) * cw];
    const xs = (r.last && r.a < r.i ? [b - w - 8, (a + b - w) / 2] : b - a >= w + 8 ? [(a + b - w) / 2, a + 6, b - w - 2] : [(a + b - w) / 2, a + 3, b - w - 1]).map((q) => Math.min(Math.max(q, 0), W - w));
    const at = (x: number, y: number): Rect => ({ x0: x, x1: x + w, y0: y, y1: y + num + 4 });
    const y = Math.max(...best.slice(r.a, r.b + 1).map(Y)) + 4;
    const clear = (t: Rect, v: number) => !hits(t, blocks, -2) && !struck(t) && !placed.some((q) => t.x0 < q.x1 + 4 && t.x1 > q.x0 - 4 && t.y0 + v < q.y1 + 4 - v && t.y1 - v > q.y0 - 4 + v) && !(showNow && t.x0 < nowX + 3 && y < o.h + NOW);
    let x = xs.find((q) => clear(at(q, y), 0)) ?? (r.peak ? [...xs].sort((m, n) => n - m).find((q) => clear(at(q, y), 4)) : undefined);
    if (x !== undefined) {
      text(x, y, usd(r.n), num, 700, "ink");
      left--;
      continue;
    }
    // No clean air above: just under the edge, in the block's own ink.
    const under = Math.min(...best.slice(r.a, r.b + 1).map(Y)) - num - 9;
    let ink: Txt["ink"] = "ink";
    x = xs.find((q) => {
      const t = at(q, under);
      if (struck(t) || hits(t, placed, 4)) return false;
      const over = best.map((_, i) => i).filter((i) => (i + 1) * cw > t.x0 && i * cw < t.x1);
      return parts.some((p) => {
        ink = p.tone;
        return over.every((i) => p.v[i] && Y(p.lo[i]) <= t.y0 && Y(p.hi[i]) >= t.y1);
      });
    });
    if (x === undefined) continue;
    text(x, under, usd(r.n), num, 700, ink);
    left--;
  }

  /* ---- the goal's name, then the gap's ---- */
  const lastGoal = [...goals].reverse().find((g) => g !== null) ?? null;
  if (lastGoal !== null) {
    const t = `Goal ${usd(lastGoal)}`;
    const w = wide(t, 12, 700);
    const y = Y(lastGoal);
    const spots = [[W - w, y + 5], [W - w, y - 22], [10, y + 5], [(W - w) / 2, y + 5]];
    const free = spots.find(([x, b]) => !hits({ x0: x, x1: x + w, y0: b, y1: b + 16 }, [...blocks, ...placed], 0));
    if (free) text(free[0], free[1], t, 12, 700, "ink");
    else {
      const on = spots.find(([x, b]) => !hits({ x0: x - 6, x1: x + w, y0: b, y1: b + 16 }, placed, 2)) ?? spots[1];
      const p = parts.find((q) => q.v.some((v, i) => v && i * cw < on[0] + w && (i + 1) * cw > on[0] && Y(q.lo[i]) < on[1] + 14 && Y(q.hi[i]) > on[1] + 2));
      text(on[0] - 6, on[1], t, 12, 700, p?.tone ?? "ink");
    }
  }
  const g = [...missed].sort((a, b) => b.j - b.i - (a.j - a.i))[0];
  if (g) {
    const by = Math.max(...g.by);
    const t = `${g.by.every((n) => same(n, by)) ? "" : "Up to "}${usd(by)} short`;
    const [a, b] = [g.i * cw, (g.j + 1) * cw];
    const floor = Math.max(...best.slice(g.i, g.j + 1).map(Y));
    const roof = Math.min(...goalY.slice(g.i, g.j + 1).map((v) => v ?? Infinity));
    fit: for (const s of [num, 12]) {
      const w = wide(t, s, 700);
      const size = s + 4;
      const mid = floor + (roof - floor - size) / 2;
      for (const x of [Math.max((a + b - w) / 2, a + 4), b - w - 10, a + 10])
        for (const y of [mid, roof - size - 3, roof - size - 1])
          if (y >= floor + 2 && y + size <= roof && b - a >= w + 8 && !hits({ x0: x, x1: x + w, y0: y, y1: y + size }, placed, 1)) {
            text(x, y, t, s, 700, "hot");
            break fit;
          }
    }
  }

  /* ---- what found no room, and projects: in their month, in no total ---- */
  const below = [...new Map(unnamed.filter((p) => p.line && !named.has(p.who)).map((p) => [p.who, { tone: p.tone as Tone, line: p.line }])).values()];
  const projects = rows.filter((r) => r.once);
  let once: SkyShape["once"] = null;
  if (o.lane !== false && projects.length) {
    const at = projects[0].cells.findIndex((c) => c.once);
    const line = `${projects.length === 1 ? projects[0].face.name : `${projects.length} projects`}, ${usd(projects.reduce((n, r) => n + r.once, 0))} once`;
    if (at >= 0) once = { x: at * cw + cw / 2 - 5, line };
  }
  return { w: W, h: H, cw, blocks, risers, gaps, goals: dashes, now, texts, below, once };
}

/* ---------- bars ---------- */

/** A bar is this wide at most, however much room its month has. */
export const BAR = 24;

export interface Bar {
  x0: number;
  x1: number;
  /** The month's whole column, for a tap. */
  c0: number;
  c1: number;
  parts: { tone: "c" | "r" | "p"; y0: number; y1: number; top: boolean }[];
  best: number;
}
export interface BarsShape {
  w: number;
  h: number;
  cw: number;
  bars: Bar[];
  goals: { x0: number; x1: number; y: number }[];
  /** The number over the first bar, and over the first of the tallest. */
  texts: (Txt & { mid: number })[];
  /** Where "Goal $20k" stands on its line. Null: no clean room for it, so the legend says it. */
  goal: { x: number; y: number; t: string } | null;
}
const tallest = (months: ChartMonth[]) => Math.max(...months.map((m) => Math.max(m.best, m.goal ?? 0)), 1);
/** The room over the plot, known before its width is: for the numbers, or for the goal's name when its line runs near the top. */
export function barsHead(months: ChartMonth[], o: { h: number; labels?: boolean; goalWords?: string }): number {
  if (o.labels !== false) return 26;
  const last = [...months].reverse().find((m) => m.goal !== null)?.goal;
  return o.goalWords && last ? Math.max(6, Math.ceil((last * o.h) / tallest(months) + 22 - o.h)) : 6;
}
/** One stacked bar a month: Committed on the ground, then Renewals, then Pipeline. `bar`: the widest a bar may be. */
export function barsOf(months: ChartMonth[], o: { w: number; h: number; measure: Measure; bar?: number; labels?: boolean; goalWords?: string }): BarsShape {
  const N = months.length;
  const cw = o.w / N;
  const bw = Math.min(o.bar ?? BAR, cw - Math.min(12, cw * 0.25));
  const head = barsHead(months, o);
  const top = tallest(months);
  const Y = (cents: number) => (cents * o.h) / top;
  const bars = months.map((m, i): Bar => {
    const x0 = i * cw + (cw - bw) / 2;
    const parts: Bar["parts"] = [];
    let at = 0;
    for (const [tone, v] of [["c", m.committed], ["r", m.renewals], ["p", m.pipeline]] as const) {
      if (v <= 0) continue;
      const y0 = Y(at) + (at > 0 ? 2 : 0);
      at += v;
      parts.push({ tone, y0, y1: Math.max(y0 + 3, Y(at)), top: false });
    }
    if (parts.length) parts[parts.length - 1].top = true;
    return { x0, x1: x0 + bw, c0: i * cw, c1: (i + 1) * cw, parts, best: m.best };
  });
  const goals: BarsShape["goals"] = [];
  for (let i = 0; i < N; ) {
    const g = months[i].goal;
    if (g === null) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < N && months[j + 1].goal === g) j++;
    goals.push({ x0: i * cw, x1: (j + 1) * cw, y: Y(g) });
    i = j + 1;
  }
  const texts: BarsShape["texts"] = [];
  if (o.labels !== false) {
    const peak = months.reduce((n, m, i) => (m.best > months[n].best ? i : n), 0);
    // Only the tallest and the first, and the tallest alone when they would touch.
    for (const i of [...new Set([peak, 0])].filter((q) => months[q].best > 0)) {
      const t = usdShort(months[i].best);
      const w = o.measure(t, 14, 700);
      const mid = Math.min(Math.max((i + 0.5) * cw, w / 2), o.w - w / 2);
      let y = Y(months[i].best) + 6;
      // Never struck through by the goal's line: over it when it would be.
      for (const g of goals) if (g.x1 > mid - w / 2 && g.x0 < mid + w / 2 && g.y > y - 4 && g.y < y + 14) y = g.y + 6;
      // Nor across a taller bar beside it: the first month's number gives way.
      if (bars.some((b, q) => q !== i && b.x1 > mid - w / 2 - 1 && b.x0 < mid + w / 2 + 1 && Y(b.best) > y - 4)) continue;
      if (texts.some((q) => Math.abs(q.mid - mid) < (w + o.measure(q.t, 14, 700)) / 2 + 4 && Math.abs(q.y - y) < 18)) continue;
      texts.push({ x: mid - w / 2, mid, y, t, size: 14, weight: 700, ink: "ink" });
    }
  }
  // The goal's name stands on its line at the right end, else at the left one, wherever no bar and no number is in its way.
  let goal: BarsShape["goal"] = null;
  if (o.goalWords && goals.length) {
    const w = o.measure(o.goalWords, 12, 700) + TIGHT * o.goalWords.length;
    for (const [x, y] of [[o.w - w, goals[goals.length - 1].y], [0, goals[0].y]] as const) {
      const free = (q: { x0: number; x1: number; y0: number; y1: number }) => q.x1 <= x - 3 || q.x0 >= x + w + 3 || q.y1 <= y + 2 || q.y0 >= y + 20;
      const one = goals.every((g) => g.x1 <= x || g.x0 >= x + w || g.y === y);
      if (one && bars.every((b) => free({ x0: b.x0, x1: b.x1, y0: 0, y1: Y(b.best) })) && texts.every((t) => free({ x0: t.x, x1: t.x + o.measure(t.t, 14, 700), y0: t.y - 3, y1: t.y + 12 }))) {
        goal = { x, y, t: o.goalWords };
        break;
      }
    }
  }
  return { w: o.w, h: o.h + head, cw, bars, goals, texts, goal };
}

/* ---------- one client's year ---------- */

export interface StripPiece {
  tone: Tone;
  x0: number;
  x1: number;
  t: string;
  /** Rounded at that end: nothing before it, or nothing after. */
  first: boolean;
  last: boolean;
}
export interface StripShape {
  w: number;
  cw: number;
  pieces: StripPiece[];
  marks: { x: number; text: string; side: "after" | "before"; tw: number }[];
}
/** One bar: a piece for as long as the amount, and how sure it is, stays the same. `marks` are days that matter ("Opt out by Mar 1"). */
/** `once`: the color of a one-time project's own piece (gray, unless the page draws what is signed in green). */
export function stripOf(row: Pick<ChartRow, "kind" | "cells">, months: { month: string }[], o: { w: number; size?: number; measure: Measure; marks?: { day: string; text: string }[]; once?: Tone }): StripShape {
  const size = o.size ?? 14;
  const N = months.length;
  const cw = o.w / N;
  const wide = (t: string, s: number, weight: number) => o.measure(t, s, weight) + (s <= 12 ? TIGHT * t.length : 0);
  const pieces: StripPiece[] = [];
  const paid = (i: number) => i >= 0 && i < N && !!(row.cells[i].committed || row.cells[i].forecast);
  const forecast: Tone = row.kind === "deal" ? "p" : "r";
  for (const [kind, key] of [["c", "committed"], [forecast, "forecast"], ["o", "once"]] as const) {
    const tone = kind === "o" ? (o.once ?? "o") : kind;
    const v = row.cells.map((c) => c[key]);
    for (let i = 0; i < N; ) {
      if (!v[i]) {
        i++;
        continue;
      }
      let j = i;
      while (j + 1 < N && v[j + 1] === v[i]) j++;
      const x0 = i * cw + (i ? 1 : 0);
      const x1 = (j + 1) * cw - (j < N - 1 ? 1 : 0);
      const a = usd(v[i]);
      const say = { c: [`${a} a month`, a], r: [`${a} a month if they stay`, `${a} if they stay`, "If they stay", a], p: [`${a} a month if they sign`, `${a} if they sign`, a], o: [`${a} once`, a] }[kind];
      pieces.push({ tone, x0, x1, t: say.find((s) => wide(s, size, 700) + 16 <= x1 - x0) ?? "", first: !paid(i - 1), last: !paid(j + 1) });
      i = j + 1;
    }
  }
  const marks: StripShape["marks"] = [];
  let end = -Infinity;
  for (const m of [...(o.marks ?? [])].sort((a, b) => a.day.localeCompare(b.day))) {
    const i = months.findIndex((x) => x.month === m.day.slice(0, 7));
    if (i < 0) continue;
    const x = (i + (Number(m.day.slice(8, 10)) - 1) / daysIn(m.day.slice(0, 7))) * cw;
    const tw = wide(m.text, 12, 700);
    const side = x + 6 + tw <= o.w ? "after" : "before";
    const x0 = side === "after" ? x : x - 6 - tw;
    // Two days too close to say side by side: the first one is said.
    if (x0 < end + 8) continue;
    end = side === "after" ? x + 6 + tw : x;
    marks.push({ x, text: m.text, side, tw });
  }
  return { w: o.w, cw, pieces, marks };
}
