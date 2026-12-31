"use client";

/**
 * Money before the first client (RN_PIPE_START, the page the owner approved on Dec 31, 2026): what it will show, on numbers of no one's,
 * and every way to start. It is there on every visit until something on it is tapped, or there is a client, a deal or a goal; then it
 * is Money itself, with the next thing they have not done as its one designed action (MoneyStart).
 */
import type { MoneyAct } from "@/lib/pipeStart";
import { useToast } from "../../../../../ui/shared";
import { spark } from "../../../../session/art";
import { pass, passOpening, pickFiles } from "../../pipeline/start/begin";
import { StartAct } from "../../pipeline/start/Act";
import { PIC_OF, Pic } from "../../pipeline/start/art";
import { useMo } from "../nav";
import { SOW_FILES, addFiles } from "../sowStore";

const Duo = () => (
  <span className="pm-duo" aria-hidden="true">
    <img src="/brands/claude.png" alt="" />
    <img src="/brands/chatgpt.png" alt="" />
  </span>
);
/** What each way in opens. */
export function useWaysIn() {
  const { page, go } = useMo();
  const { sow, build } = page.start.ways;
  const run: Record<MoneyAct, () => void> = {
    client: () => go({ k: "add" }),
    goal: () => go({ k: "aim" }),
    upload: () => pickFiles(SOW_FILES, (files) => (addFiles(files), go({ k: "sow" }))),
    build: () => go({ k: "build" }),
  };
  return { sow, build, run };
}

export function MoneyBegin() {
  const { tabs, addDeal } = useMo();
  const toast = useToast();
  const { sow, build, run } = useWaysIn();
  const open = (k: MoneyAct) => () => (passOpening("money", k), run[k]());
  const notNow = async () => {
    const r = await pass("money");
    if (!r.ok) toast(r.message || "That didn't save. Try again.", true);
  };
  const ways: { k: MoneyAct; b: string; s: string; go: string }[] = [
    ...(sow ? [{ k: "upload" as const, b: "Upload your agreements", s: "Merlin finds the pay and the dates.", go: "Choose files" }] : []),
    ...(build ? [{ k: "build" as const, b: "Use Claude or ChatGPT", s: "You check every client first.", go: "Build my list" }] : []),
    { k: "goal", b: "Set your goal", s: "See how far you have to go.", go: "Set my goal" },
  ];
  return (
    <div>
      {tabs}
      <div className="pm" data-start="money">
        <section className="pm-card" aria-labelledby="pm-h">
          <div className="pm-top">
            <div>
              <h1 id="pm-h" tabIndex={-1}>
                Close the gap to your income goal.
              </h1>
              <p>See how much to add and when each contract ends.</p>
            </div>
            <div className="pm-acts">
              <button type="button" className="pm-go lime" onClick={open("client")} data-money-go="client">
                Add a client
              </button>
              <button type="button" className="pm-go" onClick={() => (passOpening("money"), addDeal())} data-money-go="deal">
                Add a deal
              </button>
              <button type="button" className="pm-not" onClick={() => void notNow()} data-start-not>
                Not now
              </button>
            </div>
          </div>
          <Months />
        </section>
        <ul className="pm-ways" style={{ "--n": ways.length } as React.CSSProperties}>
          {ways.map((w) => (
            <li key={w.k} className={w.k}>
              {w.k === "build" ? <Duo /> : <Pic k={PIC_OF[w.k]} s={56} />}
              <b>{w.b}</b>
              <small>{w.s}</small>
              <button type="button" onClick={open(w.k)} data-money-go={w.k}>
                {w.go}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const SAYS: Record<MoneyAct, { h: string; go: string }> = {
  client: { h: "Add your first client to see your year.", go: "Add a client" },
  goal: { h: "Set a goal to see which months fall short.", go: "Set my goal" },
  upload: { h: "Merlin finds the pay in your agreements.", go: "Choose files" },
  build: { h: "Claude or ChatGPT can build your list.", go: "Build my list" },
};
/** The next one they have not done, on the working page. */
export function MoneyStart({ k }: { k: MoneyAct }) {
  const { run } = useWaysIn();
  return (
    <div className="ps-wide">
      <StartAct k={k} h={SAYS[k].h} button={SAYS[k].go} onGo={run[k]} pic={k === "build" ? <Duo /> : <Pic k={PIC_OF[k]} s={64} />} />
    </div>
  );
}

/* ---------- twelve months of nobody's ---------- */

/** In thousands: one client all year, a second from March, a third from May to September, and a goal of 17. */
const GOAL = 17;
const TOP = 19;
const NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const GOLD = "#ffc32b";
const PARTS: { c: string; at: (m: number) => number }[] = [
  { c: "#c9f24d", at: () => 8 },
  { c: "#8cc6ce", at: (m) => (m > 1 ? 5 : 0) },
  { c: GOLD, at: (m) => (m > 3 && m < 9 ? 6 : 0) },
];
const sum = (m: number) => PARTS.reduce((n, p) => n + p.at(m), 0);
/** The chart drawn for its width, so its words never shrink: a phone shows April to October, where the goal is reached and the contract ends. */
interface Look {
  k: "wide" | "mid" | "small";
  w: number;
  h: number;
  x: number;
  /** How tall the best month stands. */
  tall: number;
  from: number;
  to: number;
  fs: number;
}
const LOOKS: Look[] = [
  { k: "wide", w: 1080, h: 470, x: 36, tall: 320, from: 0, to: 11, fs: 16 },
  { k: "mid", w: 720, h: 400, x: 24, tall: 290, from: 0, to: 11, fs: 12 },
  { k: "small", w: 358, h: 336, x: 10, tall: 205, from: 3, to: 9, fs: 12 },
];
const STAR = "m22 8 2.5 5.3 5.7.7-4.2 3.9 1.1 5.7-5.1-2.8-5.1 2.8 1.1-5.7-4.2-3.9 5.7-.7z";

function Flag({ x, y, w, to, at, children }: { x: number; y: number; w: number; /** How far down its point goes, and where along it. */ to?: number; at?: number; children: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {to !== undefined && at !== undefined ? <path d={`M${at - 8} 27L${at} ${to - y}L${at + 8} 27Z`} fill="#fff" /> : null}
      <rect width={w} height="28" rx="9" fill="#fff" />
      <text x={w / 2} y="19" textAnchor="middle" fontSize="14" fill="#0b1d18">
        {children}
      </text>
    </g>
  );
}

function Chart({ k, w: W, h: H, x: X, tall, from, to, fs }: Look) {
  const small = k === "small";
  const BASE = H - 46;
  const K = tall / TOP;
  const step = (W - 2 * X) / (to - from + 1);
  const gap = small ? 3 : k === "mid" ? 6 : 10;
  const w = step - gap;
  const line = BASE - GOAL * K;
  const best = BASE - TOP * K;
  const left = (m: number) => X + (m - from) * step;
  const mid = (m: number) => left(m) + step / 2;
  const gold = (left(4) + left(9)) / 2;
  const sun = small ? [W - 32, 23, 22] : k === "mid" ? [W - 46, 34, 34] : [W - 120, 58, 72];
  // A narrow page has no room between the goal's line and the best months: there the two flags stand over them and point down.
  const over = best - 38;
  return (
    <svg className={k} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <circle cx={sun[0]} cy={sun[1] + 38} r={sun[2] * 4.6} fill="#2b5a43" />
      <circle cx={sun[0]} cy={sun[1] + 38} r={sun[2] * 3} fill="#356b50" />
      <circle cx={sun[0]} cy={sun[1]} r={sun[2]} fill="#f2b63a" />
      <circle cx={sun[0]} cy={sun[1]} r={sun[2] * 0.72} fill="#f8d27c" />
      {k === "wide" ? spark(756, 34, 8, "#f8d27c") : null}
      <path d={`M-900 ${H - 90}H0c${W * 0.2}-60 ${W * 0.4}-20 ${W * 0.6}-20s${W * 0.3}-10 ${W * 0.4}-40h900v200H-900Z`} fill="#183f2e" />
      <rect x="-900" y={BASE} width={W + 1800} height={H - BASE} fill="#0f2c21" />
      {NAMES.slice(from, to + 1).map((name, n) => {
        const m = n + from;
        const x = left(m) + gap / 2;
        const go = GOAL - sum(m);
        let y = BASE;
        const bars = PARTS.map((p) => {
          const v = p.at(m);
          if (!v) return null;
          y -= v * K;
          return (
            <g key={p.c}>
              <rect x={x} y={y} width={w} height={v * K - 3} rx="6" fill={p.c} />
              {n === 0 || !p.at(m - 1) ? (
                <text x={mid(m)} y={y + (!small ? (fs > 12 ? 26 : 20) : p.c === GOLD ? line - best + 17 : 20)} textAnchor="middle" fontSize={fs} letterSpacing={fs > 12 ? undefined : "-.03em"} fill="#0b1d18">
                  ${v},000
                </text>
              ) : null}
            </g>
          );
        });
        const at = (y + line) / 2;
        return (
          <g key={name}>
            {bars}
            {go > 0 ? <rect x={x + 1.5} y={line} width={w - 3} height={y - line - 4} rx="6" fill="#fff" fillOpacity=".1" stroke="#fff" strokeOpacity=".75" strokeWidth="2" strokeDasharray="5 5" /> : null}
            {go > 0 && (n === 0 || sum(m - 1) !== sum(m)) ? (
              <text x={mid(m)} y={at - 3} textAnchor="middle" fontSize={fs} letterSpacing={fs > 12 ? undefined : "-.03em"} fill="#fff">
                ${go},000
                <tspan x={mid(m)} dy={fs > 12 ? 18 : 14} fontSize={fs > 12 ? 14 : 12} fontWeight="600">
                  to go
                </tspan>
              </text>
            ) : null}
            <text x={mid(m)} y={H - 17} textAnchor="middle" fontSize={small ? 12 : 14} fill="#fff">
              {name}
            </text>
          </g>
        );
      })}
      <path d={`M${X - 6} ${line}H${W - X + 6}`} stroke="#fff" strokeWidth="3" strokeDasharray="2 8" strokeLinecap="round" />
      {small ? (
        <>
          <Flag x={X} y={over} w={148} to={line - 3} at={step / 2}>Your goal: $17,000</Flag>
          <Flag x={W - X - 112} y={over} w={112} to={line - 3} at={112 - step / 2}>Contract ends</Flag>
        </>
      ) : (
        <>
          <Flag x={X} y={line - 34} w={158}>Your goal: $17,000</Flag>
          <Flag x={left(9) + 6} y={line - 44} w={128} to={line - 5} at={30}>Contract ends</Flag>
        </>
      )}
      <g transform={`translate(${gold - 75} ${small ? over - 40 : best - 42})`}>
        <rect width="150" height="32" rx="16" fill="#ffd23f" />
        <path d={STAR} fill="#0b1d18" />
        <text x="40" y="21" fontSize="14" fill="#0b1d18">
          Goal reached
        </text>
      </g>
      {spark(small ? gold - 94 : left(4) + 24, small ? over - 24 : best - 26, 9, "#ffe04a")}
      {spark(small ? gold + 96 : left(9) - 22, small ? over - 22 : best - 24, 11, "#ffe04a")}
    </svg>
  );
}
function Months() {
  return (
    <div className="pm-art" role="group" aria-label="An example year with three clients, the months that reach the goal and the gap in the others">
      <ul className="pm-key">
        <li><i style={{ background: "#c9f24d" }} />First client</li>
        <li><i style={{ background: "#8cc6ce" }} />Second client</li>
        <li><i style={{ background: GOLD }} />Third client</li>
        <li><i className="gap" />Gap to goal</li>
        <li className="eg">Example</li>
      </ul>
      {LOOKS.map((l) => (
        <Chart key={l.k} {...l} />
      ))}
    </div>
  );
}
