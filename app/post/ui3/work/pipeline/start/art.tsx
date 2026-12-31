"use client";

/** What the start pages and the one designed action are drawn with: the way up to Won, and a picture of what Merlin does at each stage. */
import type { ReactNode } from "react";
import type { DealAct, MoneyAct } from "@/lib/pipeStart";
import { pine, spark } from "../../../../session/art";

const LINE = "#c9d3ce";
const bar = (x: number, y: number, w: number, h = 5, fill = LINE) => <rect key={`${x}.${y}`} x={x} y={y} width={w} height={h} rx={h / 2} fill={fill} />;
const PICS = {
  note: (
    <g transform="rotate(-6)">
      <rect x="-42" y="-54" width="84" height="104" rx="9" fill="#fff" />
      <circle cx="-24" cy="-36" r="9" fill="#f7a07c" />
      {bar(-9, -41, 38, 6, "#0b1d18")}
      {bar(-32, -16, 62)}
      {bar(-32, -5, 56)}
      {bar(-32, 6, 62)}
      {bar(-32, 24, 40, 14, "#c9f24d")}
    </g>
  ),
  day: (
    <g transform="rotate(4)">
      <rect x="-44" y="-46" width="88" height="92" rx="11" fill="#fff" />
      <path d="M-44-22v-13a11 11 0 0 1 11-11h66a11 11 0 0 1 11 11v13z" fill="#e2502b" />
      <rect x="-26" y="-54" width="6" height="15" rx="3" fill="#0b1d18" />
      <rect x="20" y="-54" width="6" height="15" rx="3" fill="#0b1d18" />
      {Array.from({ length: 12 }, (_, c) => (
        <circle key={c} cx={-28 + 18.6 * (c % 4)} cy={-8 + 17 * Math.floor(c / 4)} r={c === 6 ? 8.5 : 4} fill={c === 6 ? "#c9f24d" : LINE} />
      ))}
      <path d="m5.5 9 2.8 2.8 5-5.6" fill="none" stroke="#0b1d18" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  ),
  call: (
    <g transform="rotate(-4)">
      <rect x="-44" y="-48" width="88" height="98" rx="11" fill="#fff" />
      <rect x="-18" y="-56" width="36" height="15" rx="6" fill="#f2b63a" />
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <circle cx="-24" cy={-20 + 20 * i} r="7" fill="#c9f24d" />
          <path d={`m-27.5 ${-20 + 20 * i} 2.5 2.5 4.5-5`} fill="none" stroke="#0b1d18" strokeWidth="2.2" strokeLinecap="round" />
          {bar(-11, -23 + 20 * i, 40 - 7 * i, 6)}
        </g>
      ))}
    </g>
  ),
  proposal: (
    <g transform="rotate(5)">
      <rect x="-40" y="-54" width="80" height="104" rx="9" fill="#fff" />
      {bar(-28, -40, 36, 8, "#4a35c9")}
      {bar(-28, -22, 56)}
      {bar(-28, -11, 48)}
      <path d="M-28 28c8-16 12 6 18-6s8 8 14 2 8-3 14-4" fill="none" stroke="#0b1d18" strokeWidth="3" strokeLinecap="round" />
      <circle cx="38" cy="-48" r="15" fill="#f2b63a" stroke="#fff" strokeWidth="3" />
      <path d="M38-56v8h6" fill="none" stroke="#0b1d18" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  ),
  won: (
    <g>
      <rect x="-50" y="-52" width="100" height="100" rx="12" fill="#fff" />
      {([[18, "#0e6b4f"], [26, "#0e6b4f"], [38, "#0e6b4f"], [52, "#1d8566"], [68, "#c9f24d"]] as const).map(([h, c], i) => (
        <rect key={h} x={-38 + 16 * i} y={34 - h} width="11" height={h} rx="3" fill={c} />
      ))}
    </g>
  ),
  company: (
    <g>
      <rect x="-40" y="-50" width="80" height="100" rx="11" fill="#fff" />
      {[-30, -10].map((y) => [-22, 4].map((x) => <rect key={`${x}${y}`} x={x} y={y} width="18" height="12" rx="3" fill={x < 0 && y < -20 ? "#c9f24d" : LINE} />))}
      <rect x="-11" y="18" width="22" height="32" rx="4" fill="#0e6b4f" />
      <circle cx="38" cy="-46" r="16" fill="#e2502b" stroke="#fff" strokeWidth="3" />
      <path d="M38-54v16M30-46h16" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" />
    </g>
  ),
  goal: (
    <g>
      <path d="M-26 50V-48" stroke="#0b1d18" strokeWidth="7" strokeLinecap="round" />
      <path d="M-26-46 40-22-26 4Z" fill="#fff" stroke="#0b1d18" strokeWidth="5" strokeLinejoin="round" />
    </g>
  ),
  upload: (
    <g>
      <rect x="-34" y="-50" width="68" height="100" rx="11" fill="#fff" />
      <path d="M0 26V-20m-17 17L0-20l17 17" fill="none" stroke="#0b1d18" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  ),
} satisfies Record<string, ReactNode>;
type PicName = keyof typeof PICS;
export const Pic = ({ k, s = 100 }: { k: PicName; s?: number }) => (
  <svg className="ps-pic" width={s} height={s} viewBox="-62 -66 124 124" aria-hidden="true">
    {PICS[k]}
  </svg>
);
export const PIC_OF: Record<DealAct | Exclude<MoneyAct, "build">, PicName> = { first: "company", note: "note", follow: "day", call: "call", proposal: "proposal", client: "won", goal: "goal", upload: "upload" };

/** The five stages after Target: what Merlin does at each, and how high up the hill it is (percent of the scene). */
export const STAGES: readonly { name: string; says: string; /** For a member who can open Proposals (lib/soon.ts). */ open?: string; pic: PicName; at: number }[] = [
  { name: "Sent", says: "Merlin writes your note.", pic: "note", at: 88.8 },
  { name: "Replied", says: "Merlin picks the day to follow up.", pic: "day", at: 82.7 },
  { name: "Meeting", says: "Merlin gets you ready for the call.", pic: "call", at: 75 },
  { name: "Proposal", says: "Merlin reminds you to check in.", open: "Merlin builds your proposal and tracks engagement.", pic: "proposal", at: 67 },
  { name: "Won", says: "See what you earn all year.", pic: "won", at: 57.7 },
];

/** Behind the first card. */
export const Teal = () => (
  <svg className="h4-sky" viewBox="0 0 580 280" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="580" height="280" fill="#1d6a7a" />
    <circle cx="330" cy="150" r="240" fill="#22727f" />
    <circle cx="330" cy="150" r="165" fill="#2b7d8b" />
    <circle cx="330" cy="150" r="96" fill="#3b8d9a" />
    {spark(52, 58, 13)}
    {spark(530, 52, 9, "#f8d27c")}
    {spark(78, 222, 8, "#c9f24d")}
    {spark(520, 226, 12)}
  </svg>
);

/** The land the stages stand on, dawn at Won. It stretches with the page: what must not stretch stands over it. */
export function Land() {
  const [x, y] = [1014, 226];
  const pts: [number, number][] = [[410, 476], ...STAGES.map((s, k): [number, number] => [420 + 132 * (k + 0.5), s.at * 5.2])];
  const way = pts.slice(1).reduce((d, [x1, y1], i) => {
    const [x0, y0] = pts[i];
    const m = (x0 + x1) / 2;
    return `${d}C${m} ${y0 - 3} ${m} ${y1 + 3} ${x1} ${y1}`;
  }, `M${pts[0].join(" ")}`);
  return (
    <svg className="ps-land" viewBox="0 0 1080 520" preserveAspectRatio="none" aria-hidden="true">
      <rect width="1080" height="520" fill="#24503a" />
      <circle cx={x} cy={y} r="430" fill="#2b5a43" />
      <circle cx={x} cy={y} r="270" fill="#356b50" />
      <circle cx={x} cy={y} r="116" fill="#f2b63a" />
      <circle cx={x} cy={y} r="84" fill="#f8d27c" />
      {spark(444, 196, 9)}
      {spark(646, 214, 8, "#f8d27c")}
      {spark(772, 196, 10)}
      <path d="M0 470C160 430 300 452 470 418S760 340 1080 252V520H0Z" fill="#1b4633" />
      <path d="M0 500C200 470 420 492 640 440S960 380 1080 330V520H0Z" fill="#0f2c21" />
      {pine(438, 468, 1, "#0a211a")}
      {pine(1052, 360, 1.1, "#0a211a")}
      {pine(1026, 370, 0.75, "#0a211a")}
      <path d={way} fill="none" stroke="#fff" strokeWidth="4" strokeDasharray="1 11" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
/** The same land on a phone, under a list. */
export const LandTall = () => (
  <svg className="ps-land" viewBox="0 0 358 560" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
    <rect width="358" height="560" fill="#24503a" />
    <circle cx="60" cy="500" r="300" fill="#2b5a43" />
    <circle cx="60" cy="500" r="190" fill="#356b50" />
    <circle cx="58" cy="505" r="54" fill="#f2b63a" />
    <circle cx="58" cy="505" r="40" fill="#f8d27c" />
    {spark(330, 40, 10)}
    {spark(320, 210, 8, "#f8d27c")}
  </svg>
);
