"use client";

/** What the new Home is drawn with (RN_HOME4), on the guided session's own shapes: its night, its sparks and pines, its faces. */
import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { DayCo, DayNote } from "@/lib/dayTypes";
import type { Me } from "@/lib/tableTypes";
import { Face, MyFace, pine, spark } from "../../session/art";
import { DayLogo } from "../HomeLoop";

export function Sky({ party = false }: { party?: boolean }) {
  return (
    <svg className="h4-sky" viewBox="0 0 560 400" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <rect width="560" height="400" fill="#24503a" />
      <circle cx="438" cy="120" r="190" fill="#2b5a43" />
      <circle cx="438" cy="120" r="135" fill="#356b50" />
      <circle cx="438" cy="120" r="84" fill="#f2b63a" />
      <circle cx="438" cy="120" r="56" fill="#f8d27c" />
      {spark(40, 60, 13)}
      {spark(22, 156, 8, "#f8d27c")}
      {party ? [[92, 40, "#c9f24d"], [150, 96, "#8cc6ce"], [224, 44, "#f2b63a"], [286, 108, "#c9f24d"], [120, 160, "#f7c9a6"], [330, 38, "#fff"], [208, 150, "#f8d27c"], [60, 220, "#8cc6ce"]].map(([x, y, c], i) => <rect key={i} x={x as number} y={y as number} width="13" height="8" rx="2" fill={c as string} transform={`rotate(${i * 47} ${x} ${y})`} />) : null}
      <path d="M0 258c110-54 220-28 330 6s170 18 230-34v170H0Z" fill="#183f2e" />
      <path d="M0 326c130-34 250-20 380-2s130 4 180-6v82H0Z" fill="#0f2c21" />
      {pine(528, 326, 1.1)}
      {pine(498, 330, 0.7)}
    </svg>
  );
}

/** The paper runs off the picture's edge: the words stop at the last line that shows whole. */
function useWholeLines(text: string) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const art = el?.closest<HTMLElement>(".h4-art");
    if (!el || !art) return;
    const fit = () => {
      el.style.maxHeight = "none";
      const paper = el.parentElement!;
      // The paper is tilted: its lower corner hangs below its middle.
      const room = Math.min(art.clientHeight - paper.offsetTop, paper.offsetHeight) - el.offsetTop - 16;
      let end = 0;
      for (const p of el.children as unknown as Iterable<HTMLElement>) {
        const line = parseFloat(getComputedStyle(p).lineHeight);
        const top = p.offsetTop - el.offsetTop;
        const n = Math.min(Math.round(p.offsetHeight / line), Math.floor((room - top) / line));
        if (n > 0) end = top + n * line;
      }
      el.style.maxHeight = `${end}px`;
    };
    fit();
    const seen = new ResizeObserver(fit);
    seen.observe(art);
    return () => seen.disconnect();
  }, [text]);
  return ref;
}

/** The note itself, on paper. */
export function Paper({ note, role }: { note: Pick<DayNote, "to" | "body">; role: string | null }) {
  const body = useWholeLines(note.body);
  return (
    <div className="h4-paper" data-home4-paper>
      <header>
        <Face name={note.to} s={48} />
        <span>
          <b>{note.to}</b>
          {role ? <small>{role}</small> : null}
        </span>
      </header>
      <div ref={body}>
        {note.body.split(/\n{2,}/).map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>
    </div>
  );
}

/** One company, large: its logo and what is on file. */
export function Poster({ co, facts, lines }: { co: DayCo; facts: string | null; lines: readonly string[] }) {
  return (
    <div className="h4-poster">
      <DayLogo co={co} s={84} />
      {facts ? <ul>{facts.split(" · ").map((x) => <li key={x}>{x}</li>)}</ul> : null}
      {lines.map((x) => (
        <p key={x}>
          <Tick />
          {x}
        </p>
      ))}
    </div>
  );
}
const Tick = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="11" fill="#c9f24d" />
    <path d="m7 12.4 3.4 3.4L17 9" fill="none" stroke="#0b1d18" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** From the member to the person: `who` null is a question mark. */
export function Reach({ me, who, co, badge }: { me: Pick<Me, "name" | "id" | "picture">; who: string | null; co: DayCo | null; badge?: ReactNode }) {
  return (
    <div className="h4-reach">
      <svg viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden="true">
        <path d="M60 130Q200 20 340 100" fill="none" stroke="#c9f24d" strokeWidth="5" strokeLinecap="round" strokeDasharray={who ? undefined : "2 13"} vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="me">
        <MyFace me={me} s={92} />
      </span>
      <span className="who">
        {who ? <Face name={who} s={116} /> : <i>?</i>}
        {co ? (
          <em>
            <DayLogo co={co} s={44} />
          </em>
        ) : null}
      </span>
      {badge ? <strong>{badge}</strong> : null}
    </div>
  );
}

/** A note that is out: what comes next, and when. */
export function Next({ steps }: { steps: readonly { h: string; p: string | null; s: "did" | "now" | "todo" }[] }) {
  return (
    <ol className="h4-nexts">
      {steps.map((x) => (
        <li key={x.h} className={x.s}>
          <i aria-hidden="true">{x.s === "did" ? <Tick /> : null}</i>
          <span>
            <b>{x.h}</b>
            {x.p ? <small>{x.p}</small> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

/* ---------- the mountain ---------- */

const PATH: readonly [number, number][] = [[46, 214], [96, 194], [142, 206], [196, 190], [250, 168], [304, 178], [358, 158], [412, 132], [470, 104], [528, 78], [588, 46]];
/** `n` places on the way up, the last at the top. */
export function spots(n: number): [number, number][] {
  if (n === PATH.length) return PATH.map((p) => [...p]);
  return Array.from({ length: n }, (_, i) => {
    const at = n === 1 ? PATH.length - 1 : (i * (PATH.length - 1)) / (n - 1);
    const a = Math.floor(at);
    const b = Math.min(PATH.length - 1, a + 1);
    return [PATH[a][0] + (PATH[b][0] - PATH[a][0]) * (at - a), PATH[a][1] + (PATH[b][1] - PATH[a][1]) * (at - a)];
  });
}
export interface Stone {
  s: "done" | "now" | "todo";
  /** What it says: its step's number, or how many companies are there. */
  n: number;
}
export function Mountain({ stones, flag = true, labels }: { /** Under each place: a stage of the pipeline. */ labels?: readonly string[]; stones: readonly Stone[]; /** The last one is the flag at the top. */ flag?: boolean }) {
  const at = spots(stones.length);
  return (
    <svg className="h4-mt up" viewBox="0 -70 660 340" aria-hidden="true">
      <rect y="-70" width="660" height="340" fill="#f9dca0" />
      <circle cx="588" cy="66" r="134" fill="#f6cc77" />
      <circle cx="588" cy="66" r="100" fill="#f2b63a" />
      <path d="M-720 240-470 186-300 216-160 196 0 214 120 176 230 184 360 136 470 104 588 40 660 84v186H-720Z" fill="#c0743a" />
      <path d="M-720 236c240-40 480 34 720 2 120-34 260-20 380-22s200-34 280-26v80H-720Z" fill="#7d4524" />
      {pine(620, 206, 0.9, "#5d3219")}
      {pine(644, 208, 0.6, "#5d3219")}
      <path d={`M${PATH.map((p) => p.join(" ")).join(" ")}`} fill="none" stroke="#fff" strokeWidth="4" strokeDasharray="1 11" strokeLinecap="round" strokeLinejoin="round" />
      {stones.map((t, i) => {
        const [x, y] = at[i];
        if (flag && i === stones.length - 1)
          return (
            <g key={i} transform={`translate(${x} ${y})`}>
              <path d="M0 0V-38" stroke="#0b1d18" strokeWidth="3" strokeLinecap="round" />
              <path d="M0-38 28-29 0-19Z" fill="#c9f24d" stroke="#0b1d18" strokeWidth="2" strokeLinejoin="round" />
              <circle r={t.s === "now" ? 13 : 8} fill={t.s === "todo" ? "#fff" : t.s === "now" ? "#0b1d18" : "#c9f24d"} stroke={t.s === "now" ? "#c9f24d" : "#0b1d18"} strokeWidth="2.5" />
            </g>
          );
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <circle r={t.s === "now" ? 17 : t.s === "done" ? 14 : 13} fill={t.s === "done" ? "#c9f24d" : t.s === "now" ? "#0b1d18" : "#fff"} stroke={t.s === "now" ? "#c9f24d" : "#0b1d18"} strokeWidth={t.s === "now" ? 4 : 2.5} />
            {t.s === "done" ? (
              <path d="m-5.5 .5 3.7 3.7 7.3-8" fill="none" stroke="#0b1d18" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
            ) : (
              <text y="5" textAnchor="middle" fill={t.s === "now" ? "#c9f24d" : "#0b1d18"}>
                {t.n}
              </text>
            )}
            {labels ? (
              <text className="l" y="34" textAnchor={i === stones.length - 1 ? "end" : i ? "middle" : "start"} dx={i ? (i === stones.length - 1 ? 24 : 0) : -16}>
                {labels[i]}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}
