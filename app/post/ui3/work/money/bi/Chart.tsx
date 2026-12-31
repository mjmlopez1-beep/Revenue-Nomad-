"use client";

/**
 * Money's chart (RN_BI; owner, Dec 29, 2026: "This is the best chart of the bunch"): twelve months from this one, a line for each
 * client and each proposal, then three totals: Committed, Best case and Gap to goal, each month its own amount (owner, Dec 31, 2026).
 * What a proposal brings after its locked months is a lighter blue.
 * A small client is as easy to read as a big one, and a gap takes one line however large it is.
 *
 * Each month is a button: it says all of its numbers (so the chart can be read with no picture), shows them under the pointer,
 * and opens the month beside the chart. The black marker says what to add to the proposals (lib/moneyAim.ts toAdd), and by when.
 */
import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CLOSE_SAY, addWords, onlySigned, shortOf, totalsOf, type toAdd } from "@/lib/moneyAim";
import type { MoneyPage, RowView } from "@/lib/moneyTypes";
import { opens } from "@/lib/moneyWords";
import { usd } from "../chart";

type Tone = "signed" | "stay" | "sign" | "after" | "once";
const INK = "#10201b", MUTE = "#5a6963", BAD = "#b8432f";
const FILL: Record<Tone, string> = { signed: "#0e6b4f", stay: "#bfe0d1", sign: "#cbd8f6", after: "#edf2fe", once: "#a9b7b1" };
/** Top, middle and bottom of a block. Its words keep 4.5 to 1 on all three. */
const DEPTH: Record<Exclude<Tone, "sign" | "after">, [string, string, string]> = { signed: ["#1d8566", "#0e6b4f", "#095540"], stay: ["#ddf1e8", "#bfe0d1", "#a6d0be"], once: ["#d3dcd8", "#bcc8c3", "#a9b7b1"] };
const ON: Record<Tone, string> = { signed: "#fff", stay: "#0b3b2c", sign: "#1c326f", after: "#1c326f", once: INK };
export const SAYS: Record<Tone, string> = { signed: "signed", stay: "if they renew", sign: "if they sign", after: "month to month", once: "once" };
/** A client still to be kept: paler than one that counts, in a broken line. */
const DRAFT = { fill: "#f0f8f4", line: "#7fb39c", ink: "#0b3b2c" };
/** This many lines of a kind are shown as they are. With more, the biggest, then "12 more", which opens. */
const LINES = { client: 7, deal: 4, draft: 7 };
type Kind = keyof typeof LINES;

/** The same amount from month `a` up to `z`. */
interface Run {
  a: number;
  z: number;
  cents: number;
  /** Of the gap: there is none only if a proposal signs. */
  maybe?: boolean;
}
interface Block extends Run {
  tone: Tone | "all";
  /** Of a draft: it is in no total. */
  draft?: true;
  /** A project that is only proposed. */
  maybe?: boolean;
  /** It renews after its locked months, and does not run month to month. */
  renews?: boolean;
  /** Of a client with no end day: nothing to renew. */
  rolling?: boolean;
}
interface Line {
  key: string;
  name: string;
  blocks: Block[];
  /** Whose it is. */
  row?: RowView;
  /** Opens the lines it stands for, or closes them again. */
  more?: Kind;
}
/** A quarter's pay in whole dollars leaves one month a dollar off: the same pay all the same. */
const near = (a: number, b: number) => Math.abs(a - b) <= 100;
/** Months side by side with the same amount are one stretch. Months with none are left out. */
function runs(list: readonly number[]): Run[] {
  const out: Run[] = [];
  list.forEach((cents, i) => {
    const had = out[out.length - 1];
    if (cents > 0 && had && had.z === i && near(had.cents, cents)) had.z = i + 1;
    else if (cents > 0) out.push({ a: i, z: i + 1, cents });
  });
  return out;
}
/** The same over all twelve months, those with nothing too: a total says $0. Months with no amount at all (no goal yet) are left out. */
function stretches(list: readonly (number | null)[], maybe: readonly boolean[] = []): Run[] {
  const out: Run[] = [];
  list.forEach((cents, i) => {
    const had = out[out.length - 1];
    if (cents === null) return;
    if (had && had.z === i && !had.cents === !cents && !!had.maybe === !!maybe[i] && near(had.cents, cents)) had.z = i + 1;
    else out.push({ a: i, z: i + 1, cents, ...(maybe[i] ? { maybe: true } : {}) });
  });
  return out;
}
const pays = (r: RowView) => r.cells.reduce((n, c) => n + c.committed + c.forecast + c.once, 0);
/** The lines of the chart: who pays, a block for as long as they pay the same and are as sure, and who may. Projects have a line of their own. */
function linesOf(page: MoneyPage): { client: Line[]; deal: Line[]; sum: (k: "client" | "deal", from: number) => Block[] } {
  const won = new Set(page.source.deals.filter((d) => d.won).map((d) => d.id));
  const out: Record<"client" | "deal", { line: Line; total: number[] }[]> = { client: [], deal: [] };
  for (const r of [...page.rows].sort((a, b) => pays(b) - pays(a))) {
    const name = opens(r.face.short);
    const put = (k: "client" | "deal", key: string, label: string, blocks: Block[]) => {
      if (!blocks.length) return;
      const total = page.months.map((_, i) => blocks.reduce((n, b) => n + (b.tone !== "once" && b.a <= i && i < b.z ? b.cents : 0), 0));
      out[k].push({ line: { key, name: label, row: r, blocks: blocks.sort((a, b) => a.a - b.a) }, total });
    };
    const of = (f: (c: RowView["cells"][number]) => number, tone: Tone, maybe = false): Block[] => runs(r.cells.map(f)).map((x) => ({ ...x, tone, ...(maybe ? { maybe } : {}) }));
    /** Waits for a signature: the months it would be locked, then what comes after them. */
    const waits = (f: (c: RowView["cells"][number]) => number): Block[] => [...of((c) => f(c) - (c.after ?? 0), "sign"), ...of((c) => c.after ?? 0, "after").map((b) => (r.renews ? { ...b, renews: true } : b))];
    const client = r.kind === "client" || won.has(r.id);
    const steady = client ? [...of((c) => c.committed, "signed"), ...of((c) => c.forecast - (c.signs ?? 0), "stay").map((b) => (r.rolling ? { ...b, rolling: true } : b))] : waits((c) => c.forecast);
    put(client ? "client" : "deal", r.id, name, steady);
    if (client) put("deal", `${r.id}:sign`, name, waits((c) => c.signs ?? 0));
    put(client ? "client" : "deal", `${r.id}:once`, steady.length ? `${name} project` : name, of((c) => c.once, "once", !client));
  }
  return {
    client: out.client.map((x) => x.line),
    deal: out.deal.map((x) => x.line),
    sum: (k, from) => runs(page.months.map((_, i) => out[k].slice(from).reduce((n, x) => n + x.total[i], 0))).map((x) => ({ ...x, tone: k === "client" ? ("all" as const) : ("sign" as const) })),
  };
}
/** The drafts as lines of their own, drawn paler. None is a client yet, so a name opens nothing. */
function draftsOf(page: MoneyPage | null | undefined) {
  const l = page?.rows.length ? linesOf(page) : null;
  const pale = (b: Block): Block => ({ ...b, draft: true });
  return { list: (l?.client ?? []).map(({ row: _kept, ...x }): Line => ({ ...x, blocks: x.blocks.map(pale) })), sum: (from: number) => (l?.sum("client", from) ?? []).map(pale) };
}
/** What the drafts come to in a month, beside its numbers and in none of them. */
const inDrafts = (page: MoneyPage | null | undefined, i: number) => (page?.rows ?? []).reduce((n, r) => n + r.cells[i].committed + r.cells[i].forecast + r.cells[i].once, 0);
const wide = (t: string, px: number) => t.length * px * 0.56;
/** A name in the room there is, cut with an ellipsis. */
const fit = (t: string, px: number, room: number) => (wide(t, px) <= room ? t : `${t.slice(0, Math.max(1, Math.floor(room / (px * 0.56)) - 1)).trimEnd()}…`);

/** What one month comes to, in one sentence after another. */
export function monthWords(page: MoneyPage, i: number): string {
  const m = page.months[i];
  const part = [m.committed && `${usd(m.committed)} signed`, m.renewals && `${usd(m.renewals)} if they renew`, m.pipeline && `${usd(m.pipeline)} if they sign`].filter(Boolean).join(". ");
  const by = shortOf(m);
  return [
    `${m.name} ${m.year}: ${usd(m.best)} best case.`,
    part && `${part}.`,
    m.once || m.onceMaybe ? `${usd(m.once + m.onceMaybe)} once.` : "",
    m.goal === null ? "" : by ? `${usd(by)} short of ${usd(m.goal)}.` : `Reaches ${usd(m.goal)}${onlySigned(m) ? " if they sign" : ""}.`,
  ]
    .filter(Boolean)
    .join(" ");
}

/** A month at its goal or over it. */
const GOAL_MET = "Goal reached";
/** The same, but only if a proposal that is out is signed. */
const GOAL_MAYBE = "No gap if they sign";
const ROW = 34, PHONE_ROW = 50, BAR = 25;

export function BiChart({ page, add: ask, goal = true, sel, onMonth, onAdd, nameGo, onGoal, drafts }: { page: MoneyPage; /** Opens the goal, where the page asks for one. */ onGoal?: () => void; /** The clients still to be kept (lib/gdrive/found.ts draftsPage). */ drafts?: MoneyPage | null; /** What the marker says. */ add?: ReturnType<typeof toAdd>; goal?: boolean; sel?: string | null; onMonth?: (month: string) => void; /** The marker was tapped. */ onAdd?: () => void; /** What a tap on a name does: its company's page. Null: the name is plain text. */ nameGo?: (r: RowView) => (() => void) | null }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const [tab, setTab] = useState(0);
  const [open, setOpen] = useState<Partial<Record<Kind, boolean>>>({});
  /** What rises: the block under the pointer, or a month's blocks while the keyboard is on it. */
  const [up, setUp] = useState<{ block?: string; month?: number } | null>(null);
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
  const lines = useMemo(() => {
    const l = linesOf(page);
    const d = draftsOf(drafts);
    return { client: l.client, deal: l.deal, draft: d.list, sum: (k: Kind, from: number) => (k === "draft" ? d.sum(from) : l.sum(k, from)) };
  }, [page, drafts]);
  const small = w < 560;
  const add = goal && ask ? ask : null;
  const goals = goal && page.months.some((m) => m.goal !== null);

  /* ---- the lines, from the top ---- */
  const some = (k: Kind): Line[] => {
    const all = lines[k];
    if (all.length <= LINES[k]) return all;
    if (open[k]) return [...all, { key: `${k}:less`, name: "Show fewer", blocks: [], more: k }];
    const own = all.slice(0, LINES[k] - 1);
    return [...own, { key: `${k}:more`, name: `${all.length - own.length} more`, blocks: lines.sum(k, own.length), more: k }];
  };
  const [clients, deals, waits] = [some("client"), some("deal"), some("draft")];
  const totals = totalsOf(page);
  const [committed, best, gaps] = [stretches(totals.committed), stretches(totals.best), goals ? stretches(totals.gap, totals.maybe) : []];
  const short = gaps.filter((g) => g.cents > 0);
  /** With no goal the line asks for one. */
  const asks = goal && !goals && !!onGoal;
  const none = !clients.length && !deals.length && !waits.length;
  const names = [...clients, ...deals, ...waits].map((l) => l.name);
  const L = small ? 0 : Math.min(168, Math.max(goals || asks ? 100 : 92, ...names.map((n) => wide(n, 14.6) + 18)));
  const H = small ? PHONE_ROW : ROW;
  const T = add ? 38 : 6;
  let y = T;
  const row = () => ((y += H), y - H);
  const clientY = clients.map(row);
  if (none) for (let i = 0; i < 3; i++) row();
  const rule2 = deals.length && clients.length ? (y += 5) : null;
  if (rule2) y += 5;
  const dealY = deals.map(row);
  const rule1 = clients.length || deals.length ? (y += 5) : null;
  if (rule1) y += 5;
  const sums = clients.length > 0 || deals.length > 0 || goals;
  const signedY = sums ? row() : null;
  const bestY = sums ? row() : null;
  const gapY = goals || (asks && sums) ? row() + 3 : null;
  if (gapY !== null) y += 3;
  const rule3 = waits.length && y > T ? (y += 5) : null;
  if (rule3) y += 5;
  const waitY = waits.map(row);
  const end = y + 4;
  const h = end + 28;
  const barY = (top: number) => (small ? top + 21 : top + 4);
  const X = (m: number) => L + (m * (w - L)) / 12;

  /* ---- the marker: on the first of its month, or at today in this one ---- */
  const [year, month, date] = page.today.split("-").map(Number);
  const sx = !add ? null : add.day ? X(page.months.findIndex((m) => m.month === add.day!.slice(0, 7))) : X((date - 1) / new Date(Date.UTC(year, month, 0)).getUTCDate());
  const long = add ? addWords(add, page.today) : "";
  const word = add && wide(long, 14.6) + 32 > w ? addWords(add, page.today, true) : long;
  const fw = Math.min(w, wide(word, 14.6) + 32);
  const note = add?.cents ? CLOSE_SAY : "";
  const nw = wide(note, 13.4) + 14;
  // Its words lie beside the label. Where the two don't fit side by side, they go under the chart.
  const beside = !!note && !small && fw + nw <= w;
  const fx = sx === null ? 0 : Math.max(0, Math.min(Math.max(sx - fw / 2, 0), w - fw, beside ? Math.max(w - fw - nw, sx - fw + 12) : w));
  const right = beside && fx + fw + nw <= w;

  /** What a line says at its end on a narrow page: its months in one amount, or from the least to the most. */
  const amount = (list: readonly Run[], after = "") => {
    if (!list.length) return "";
    const [lo, hi] = [Math.min(...list.map((b) => b.cents)), Math.max(...list.map((b) => b.cents))];
    return `${near(lo, hi) ? usd(hi) : `${usd(lo)} to ${usd(hi)}`}${after}`;
  };
  const saysOf = (l: Line) => (l.blocks.every((b) => b.tone === "once") ? amount(l.blocks, " once") : amount(l.blocks, " a month"));
  const inks = (key: string) => up?.block === key;
  const bar = (key: string, b: Block, top: number) => {
    const [x, by, bw] = [X(b.a) + 2, barY(top), Math.max(3, X(b.z) - X(b.a) - 4)];
    const dash = b.draft || b.tone === "sign" || b.tone === "after" || b.maybe;
    const pale = b.draft ? DRAFT : b.maybe ? { fill: "#eef2f0", line: "#8a9893" } : b.tone === "after" ? { fill: FILL.after, line: "#a9bdec" } : { fill: FILL.sign, line: "#6f8fdc" };
    const lift = inks(key) || (up?.month !== undefined && b.a <= up.month && up.month < b.z);
    const say = b.tone === "all" || (b.draft && b.tone === "signed") ? "a month" : b.maybe ? "once if they sign" : b.rolling ? "month to month" : b.renews ? "if they renew" : SAYS[b.tone];
    const t = [`${usd(b.cents)} ${say}`, usd(b.cents)].find((s) => wide(s, 13) + 20 <= bw);
    // One month is too narrow for a project's price: it stands beside its block.
    const out = !t && !small && b.tone === "once" ? `${usd(b.cents)} ${say}` : null;
    const left = out !== null && x + bw + 8 + wide(out, 13) > w;
    const tone = b.tone === "all" ? null : b.tone;
    return (
      <g key={key} className={lift ? "bi-block up" : "bi-block"}>
        {dash ? (
          <rect x={x} y={by} width={bw} height={BAR} rx="7" fill={pale.fill} stroke={pale.line} strokeWidth="1.4" strokeDasharray="5 4" />
        ) : (
          <>
            <rect x={x} y={by} width={bw} height={BAR} rx="7" fill={tone ? `url(#${id}${tone})` : "#d5e6de"} filter={tone ? `url(#${id}low)` : undefined} />
            {tone && bw > 18 && <path d={`M${x + 7} ${by + 1}H${x + bw - 7}`} stroke="#fff" strokeOpacity={tone === "signed" ? 0.4 : 0.9} strokeWidth="1.6" strokeLinecap="round" />}
          </>
        )}
        {t && !small && (
          <text x={x + 12} y={by + 17.5} fontSize="13" fontWeight="600" fill={b.draft ? DRAFT.ink : tone && !b.maybe ? ON[tone] : INK}>
            {t}
          </text>
        )}
        {out && (
          <text x={left ? x - 8 : x + bw + 8} y={by + 17.5} textAnchor={left ? "end" : "start"} fontSize="13" fontWeight="600" fill={INK}>
            {out}
          </text>
        )}
      </g>
    );
  };
  /** A line's name: beside it, or over it on a narrow page with what it comes to. */
  const label = (name: string, top: number, says = "", ink = INK) => (
    <>
      <text x="0" y={top + (small ? 15 : 21)} fontSize="14" fontWeight="700" fill={ink} {...(small ? { stroke: "#fff", strokeWidth: 7, paintOrder: "stroke" } : {})}>
        {fit(name, 14.6, small ? w - wide(says, 13) - 20 : L - 10)}
      </text>
      {small && says && (
        <text x={w} y={top + 15} textAnchor="end" fontSize="13" fontWeight="600" fill={ink}>
          {says}
        </text>
      )}
    </>
  );
  const drawn = (l: Line, top: number) => (
    <g key={l.key}>
      {(small || !l.more) && label(l.more || (l.row && nameGo?.(l.row)) ? "" : l.name, top, saysOf(l))}
      {l.blocks.map((b, k) => bar(`${l.key}:${k}`, b, top))}
    </g>
  );
  /** One stretch of Committed or of Best case. Months with nothing say $0. */
  const total = (b: Run, k: number, top: number, signed: boolean) => {
    const [x, bw, on] = [X(b.a) + 2, X(b.z) - X(b.a) - 4, signed && b.cents > 0];
    const t = small ? null : (b.cents ? [`${usd(b.cents)} a month`, usd(b.cents)] : ["$0"]).find((s) => wide(s, 14.6) + 18 <= bw);
    return (
      <g key={k}>
        <rect x={x} y={barY(top) - 1} width={bw} height={BAR + 3} rx="7" fill={on ? FILL.signed : b.cents ? "#e4ece8" : "#f3f6f5"} />
        {t && (
          <text x={x + 12} y={barY(top) + 18} fontSize="14" fontWeight="700" fill={on ? "#fff" : b.cents ? INK : MUTE}>
            {t}
          </text>
        )}
      </g>
    );
  };
  const pill = (g: Run, k: number) => {
    const met = g.maybe ? GOAL_MAYBE : GOAL_MET;
    const top = barY(gapY!);
    const [x, gw] = [X(g.a) + 2, X(g.z) - X(g.a) - 4];
    if (!g.cents)
      return (
        <g key={k}>
          <rect x={x} y={top - 1} width={gw} height={BAR + 3} rx="7" fill={g.maybe ? FILL.sign : FILL.stay} />
          {!small && wide(met, 14.6) + 18 <= gw && (
            <text x={x + 12} y={top + 18} fontSize="14" fontWeight="700" fill={g.maybe ? ON.sign : ON.stay}>
              {met}
            </text>
          )}
        </g>
      );
    const t = small ? null : [`${usd(g.cents)} a month`, usd(g.cents)].find((s) => wide(s, 14.6) + 26 <= gw - 4);
    const pw = t ? wide(t, 14.6) + 26 : 0;
    // Clear of the marker's line, when there is room.
    const px = sx !== null && sx > x - 4 && sx < x + 12 + pw && sx + 8 + pw < x + gw ? sx + 8 : x + Math.min(12, (gw - pw) / 2);
    return (
      <g key={k}>
        <rect x={x} y={top - 2} width={gw} height={BAR + 5} rx="7" fill={`url(#${id})`} />
        {t && (
          <>
            <rect x={px} y={top} width={pw} height={BAR + 1} rx="8" fill="#fff" stroke="#e9b4a8" />
            <text x={px + pw / 2} y={top + 18} textAnchor="middle" fontSize="14" fontWeight="700" fill={BAD}>
              {t}
            </text>
          </>
        )}
      </g>
    );
  };
  const over = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const [x, py] = [e.clientX - r.left, e.clientY - r.top];
    let hit: string | undefined;
    for (const [list, tops] of [[clients, clientY], [deals, dealY], [waits, waitY]] as const)
      list.forEach((l, i) => l.blocks.forEach((b, k) => x >= X(b.a) && x < X(b.z) && py >= barY(tops[i]) && py <= barY(tops[i]) + BAR && (hit = `${l.key}:${k}`)));
    if (up?.block !== hit || up?.month !== undefined) setUp(hit ? { block: hit } : null);
  };
  const tip = at === null ? null : page.months[at];
  const toggles = [...clients.map((l, i) => [l, clientY[i]] as const), ...deals.map((l, i) => [l, dealY[i]] as const), ...waits.map((l, i) => [l, waitY[i]] as const)].filter(([l]) => l.more);
  return (
    <>
      <div className="bi-chart" ref={box} style={{ height: h }} onPointerMove={over} onPointerLeave={() => (setAt(null), setUp(null))}>
        {w > 0 && (
          <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
            <defs>
              <pattern id={id} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="7" height="7" fill="#fdf3f0" />
                <rect width="1.6" height="7" fill="#e9b4a8" />
              </pattern>
              {(Object.keys(DEPTH) as (keyof typeof DEPTH)[]).map((k) => (
                <linearGradient key={k} id={`${id}${k}`} x1="0" x2="0" y1="0" y2="1">
                  <stop stopColor={DEPTH[k][0]} />
                  <stop offset=".55" stopColor={DEPTH[k][1]} />
                  <stop offset="1" stopColor={DEPTH[k][2]} />
                </linearGradient>
              ))}
              <filter id={`${id}low`} filterUnits="userSpaceOnUse" x="0" y="0" width={w} height={h}>
                <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#10201b" floodOpacity=".18" />
              </filter>
            </defs>
            {Array.from({ length: 13 }, (_, m) => (
              <line key={m} x1={X(m)} x2={X(m)} y1={T} y2={end} stroke="#eef2f0" />
            ))}
            {page.months.map((m, i) => (m.month === sel || at === i ? <rect key={m.month} x={X(i)} y={T - 4} width={X(1) - X(0)} height={end - T + 4} rx="4" fill="#10201b" opacity={m.month === sel ? 0.07 : 0.035} /> : null))}
            {sx !== null && <line x1={sx} x2={sx} y1="26" y2={end} stroke={INK} strokeWidth="1.6" />}
            {none && [0, 1, 2].map((k) => <rect key={k} x={X(0) + 2} y={barY(T + k * H)} width={Math.max(0, w - L - 4)} height={BAR} rx="7" fill="#f3f6f5" />)}
            {rule1 && <line x1="0" x2={w} y1={rule1} y2={rule1} stroke="#b9c5bf" />}
            {rule2 && <line x1="0" x2={w} y1={rule2} y2={rule2} stroke="#dfe6e2" />}
            {clients.map((l, i) => drawn(l, clientY[i]))}
            {signedY !== null && (
              <g data-total="committed">
                {label("Committed", signedY, amount(committed, " a month"))}
                {committed.map((b, k) => total(b, k, signedY, true))}
              </g>
            )}
            {bestY !== null && (
              <g data-total="best">
                {label("Best case", bestY, amount(best, " a month"))}
                {best.map((b, k) => total(b, k, bestY, false))}
              </g>
            )}
            {gapY !== null && (
              <g data-total="gap">
                {label("Gap to goal", gapY, asks ? "" : short.length ? amount(gaps, " a month") : gaps.some((g) => g.maybe) ? GOAL_MAYBE : GOAL_MET, short.length ? BAD : INK)}
                {gaps.map(pill)}
              </g>
            )}
            {deals.map((l, i) => drawn(l, dealY[i]))}
            {rule3 && <line x1="0" x2={w} y1={rule3} y2={rule3} stroke="#dfe6e2" />}
            {waits.map((l, i) => drawn(l, waitY[i]))}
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
              aria-label={[monthWords(page, i), inDrafts(drafts, i) ? `${usd(inDrafts(drafts, i))} in drafts.` : ""].filter(Boolean).join(" ")}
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
        {w > 0 &&
          toggles.map(([l, top]) => (
            <button key={l.key} type="button" className="bi-lk bi-morerow" style={{ top: small ? top - 3 : top + 6, ...(small ? { background: "#fff", paddingRight: 6 } : {}) }} aria-expanded={!!open[l.more!]} onClick={() => setOpen({ ...open, [l.more!]: !open[l.more!] })}>
              {l.name}
            </button>
          ))}
        {nameGo &&
          w > 0 &&
          [...clients.map((l, i) => [l, clientY[i]] as const), ...deals.map((l, i) => [l, dealY[i]] as const)].map(
            ([l, top]) =>
              l.row &&
              nameGo(l.row) && (
                <button key={l.key} type="button" className="bi-rowname" data-of={l.row.id} data-co={l.row.face.company} aria-label={`Open ${l.row.face.name}`} style={{ top: small ? top - 1 : top + 5, ...(small ? { background: "#fff", paddingRight: 6 } : {}) }} onClick={nameGo(l.row)!}>
                  {fit(l.name, 14.6, small ? w - wide(saysOf(l), 13) - 20 : L - 10)}
                </button>
              ),
          )}
        {asks && gapY !== null && w > 0 && (
          <button type="button" className="bi-lk bi-setgoal" style={small ? { right: 0, top: gapY - 3 } : { left: X(0) + 14, top: gapY + 6 }} onClick={onGoal}>
            Set your goal
          </button>
        )}
        {add && w > 0 && (
          <div className="bi-mark" style={{ left: fx }}>
            {onAdd ? (
              <button type="button" style={{ width: fw }} onClick={onAdd}>
                {word}
              </button>
            ) : (
              <span style={{ width: fw }}>{word}</span>
            )}
            {right && <small>{note}</small>}
          </div>
        )}
        {tip && w > 0 && (
          <div className="bi-tip" aria-hidden="true" style={at! < 6 ? { left: X(at! + 1) + 6 } : { right: w - X(at!) + 6 }}>
            <b>
              {tip.name} {tip.year}
            </b>
            {(
              [
                ["signed", "Signed", tip.committed],
                ["stay", "If they renew", tip.renewals],
                ["sign", "If they sign", tip.pipeline],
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
            {goals && tip.goal !== null && (
              <span>
                Goal<em>{usd(tip.goal)}</em>
              </span>
            )}
            {goals && shortOf(tip) > 0 && (
              <span className="bad">
                Gap<em>{usd(shortOf(tip))}</em>
              </span>
            )}
            {goals && tip.goal !== null && !shortOf(tip) && <span>{onlySigned(tip) ? GOAL_MAYBE : GOAL_MET}</span>}
            {tip.once + tip.onceMaybe > 0 && (
              <span>
                <i style={{ background: FILL.once }} />
                Once<em>{usd(tip.once + tip.onceMaybe)}</em>
              </span>
            )}
            {inDrafts(drafts, at!) > 0 && (
              <span>
                <i style={{ background: DRAFT.line }} />
                Drafts<em>{usd(inDrafts(drafts, at!))}</em>
              </span>
            )}
          </div>
        )}
      </div>
      {note && w > 0 && !right && <small className="bi-half">{note}</small>}
    </>
  );
}

/** What the colors stand for: only the ones the chart has. */
export function Legend({ page, goal = true, drafts, title = "Next 12 months" }: { title?: string; page: MoneyPage; drafts?: MoneyPage | null; goal?: boolean }) {
  const { sum } = page;
  const on = [
    { k: "signed", t: "Signed", c: FILL.signed, is: sum.committed > 0 },
    { k: "stay", t: "If they renew", c: FILL.stay, is: sum.renewals > 0 },
    { k: "sign", t: "If they sign", c: FILL.sign, is: sum.pipeline > 0 },
    { k: "after", t: "After the contract ends", c: FILL.after, is: page.rows.some((r) => r.cells.some((c) => c.after)) },
    { k: "once", t: "One-time project", c: FILL.once, is: sum.once + sum.onceMaybe > 0 },
    { k: "short", t: "Below goal", c: "repeating-linear-gradient(45deg,#e9b4a8 0 2px,#fdf3f0 2px 5px)", is: goal && page.months.some((m) => shortOf(m) > 0) },
    { k: "draft", t: "Draft", c: DRAFT.fill, line: DRAFT.line, is: !!drafts?.rows.length },
  ].filter((x) => x.is);
  return (
    <div className="bi-leg">
      <b>{title}</b>
      <p>
        {on.map((x) => (
          <span key={x.k}>
            <i style={{ background: x.c, ...("line" in x ? { border: `1.5px dashed ${x.line}` } : x.k === "after" ? { boxShadow: "inset 0 0 0 1px #a9bdec" } : {}) }} />
            {x.t}
          </span>
        ))}
      </p>
    </div>
  );
}
