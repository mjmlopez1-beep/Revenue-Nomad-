"use client";

/**
 * Money before the first client (RN_PIPE_START, the page the owner approved on Dec 31, 2026): what it will show, on numbers of no one's,
 * and every way to start. It is there on every visit until something on it is tapped, or there is a client, a deal or a goal; then it
 * is Money itself, with the next thing they have not done as its one designed action (MoneyStart).
 */
import type { MoneyAct } from "@/lib/pipeStart";
import { useToast } from "../../../../../ui/shared";
import { pine, spark } from "../../../../session/art";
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
    { k: "goal", b: "Set your goal", s: "Merlin shows the short months.", go: "Set my goal" },
  ];
  return (
    <div>
      {tabs}
      <div className="pm" data-start="money">
        <section className="pm-card" aria-labelledby="pm-h">
          <div className="pm-top">
            <h1 id="pm-h" tabIndex={-1}>
              See an income drop months before it happens.
            </h1>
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
  goal: { h: "Set your goal to see the short months.", go: "Set my goal" },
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

const [W, H, X, BASE] = [1080, 470, 36, 424];
const STEP = (W - 2 * X) / 12;
const K = 320 / 19;
/** In thousands: one client all year, a second from March, a project from May to September, and a goal of 17. */
const GOAL = 17;
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const PARTS: { c: string; at: (m: number) => number; label: string; first: number }[] = [
  { c: "#c9f24d", at: () => 8, label: "$8,000", first: 0 },
  { c: "#8cc6ce", at: (m) => (m > 1 ? 5 : 0), label: "$5,000", first: 2 },
  { c: "#f7c9a6", at: (m) => (m > 3 && m < 9 ? 6 : 0), label: "$6,000", first: 4 },
];
function Months() {
  const line = BASE - GOAL * K;
  return (
    <div className="pm-art">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" role="img" aria-label="An example year: one client, a second client, a project, and the months still to fill">
        <rect width={W} height={H} fill="#24503a" />
        <circle cx={W - 120} cy="96" r="330" fill="#2b5a43" />
        <circle cx={W - 120} cy="96" r="215" fill="#356b50" />
        <circle cx={W - 120} cy="58" r="72" fill="#f2b63a" />
        <circle cx={W - 120} cy="58" r="52" fill="#f8d27c" />
        {spark(605, 60, 12)}
        {spark(756, 34, 8, "#f8d27c")}
        <path d={`M0 ${H - 120}c216-60 432-20 648 0s324-10 432-50v170H0Z`} fill="#183f2e" />
        {pine(1062, 420, 0.9)}
        <rect y={BASE} width={W} height={H - BASE} fill="#0f2c21" />
        {MONTHS_SHORT.map((name, m) => {
          const x = X + m * STEP + 5;
          const w = STEP - 10;
          let y = BASE;
          const bars = PARTS.map((p) => {
            const v = p.at(m) * K;
            if (!v) return null;
            y -= v;
            return (
              <g key={p.c}>
                <rect x={x} y={y} width={w} height={v - 3} rx="6" fill={p.c} />
                {p.first === m ? (
                  <text x={x + w / 2} y={y + 26} textAnchor="middle" fontSize="16" fill="#0b1d18">
                    {p.label}
                  </text>
                ) : null}
              </g>
            );
          });
          return (
            <g key={name}>
              {bars}
              {y > line ? <rect x={x + 1.5} y={line} width={w - 3} height={y - line - 4} rx="6" fill="#7d2f22" stroke="#ffb39c" strokeWidth="2" strokeDasharray="5 5" /> : null}
              <text x={x + w / 2} y={H - 17} textAnchor="middle" fontSize="14" fill="#fff">
                {name}
              </text>
            </g>
          );
        })}
        <path d={`M${X - 6} ${line}H${W - X + 6}`} stroke="#fff" strokeWidth="3" strokeDasharray="2 8" strokeLinecap="round" />
        <g transform={`translate(${X} ${line - 34})`}>
          <rect width="158" height="28" rx="9" fill="#fff" />
          <text x="79" y="19" textAnchor="middle" fontSize="14" fill="#0b1d18">
            Your goal: $17,000
          </text>
        </g>
      </svg>
      <ul className="pm-key">
        <li><i style={{ background: "#c9f24d" }} />One client</li>
        <li><i style={{ background: "#8cc6ce" }} />A second client</li>
        <li><i style={{ background: "#f7c9a6" }} />A 5-month project</li>
        <li><i className="gap" />Still to fill</li>
      </ul>
    </div>
  );
}
