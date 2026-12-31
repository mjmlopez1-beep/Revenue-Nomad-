"use client";

/** What the guided first session is drawn with: its night sky, the credit, the member's map, Slack's message, the pipeline. No words of its own beyond labels. */
import type { CSSProperties, ReactNode } from "react";
import { Avatar } from "@/app/ui/Avatar";
import { CompanyLogo } from "../../ui/shared";
import { tileColor } from "../ui3/work/tileColor";
import type { SessionCo } from "@/lib/sessionTypes";
import { leaveSession } from "./place";
import type { Me } from "@/lib/tableTypes";

export const Tick = ({ s = 16 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);
export const Arrow = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);
export const Spin = () => (
  <svg className="gsn-spin" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" opacity=".25" />
    <path d="M12 3a9 9 0 0 1 9 9" />
  </svg>
);
export const Coin = ({ s = 46 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="11.4" fill="#d99a1c" />
    <circle cx="12" cy="11.3" r="11" fill="#f2b63a" />
    <circle cx="12" cy="11.3" r="8.6" fill="#f8d27c" />
    <path transform="translate(0 -.4)" d="M12 4.6 6.6 18.2c1.9-.3 3-1.5 3.6-3.2L12 10l1.8 5c.6 1.7 1.7 2.9 3.6 3.2Z" fill="#7a540c" />
  </svg>
);

export const spark = (x: number, y: number, r: number, c = "#f2b63a") => (
  <path key={`${x}.${y}`} d={`M${x} ${y - r}q${r * 0.14} ${r * 0.86} ${r} ${r}q${-r * 0.86} ${r * 0.14} ${-r} ${r}q${-r * 0.14} ${-r * 0.86} ${-r} ${-r}q${r * 0.86} ${-r * 0.14} ${r} ${-r}Z`} fill={c} />
);
export const pine = (x: number, y: number, k: number, c = "#0f2c21") => (
  <g transform={`translate(${x} ${y}) scale(${k})`} fill={c}>
    <path d="M0-46 13-20H-13ZM0-32 17-4H-17Z" />
    <rect x="-2" y="-5" width="4" height="7" />
  </g>
);
/** Around the sun, never over the words: the same ones every time, so the server and the browser draw alike. */
const CONFETTI = Array.from({ length: 46 }, (_, i) => {
  const a = i * 2.4;
  const d = 135 + ((i * 61) % 170);
  const x = Math.round(990 + Math.cos(a) * d * 1.15);
  const y = Math.round(165 + Math.sin(a) * d * 0.95);
  return { i, x, y, c: ["#f2b63a", "#c9f24d", "#8cc6ce", "#ffffff"][i % 4] };
}).filter(({ x, y }) => !(x > 1190 || x < 720 || y < 8 || (y > 240 && x > 740)));
export function Night({ party = false, low = false }: { party?: boolean; /** The sun sits behind the map. */ low?: boolean }) {
  const [x, y] = low ? [905, 330] : [990, 150];
  return (
    <svg className="gsn-night" viewBox="0 0 1200 660" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="1200" height="660" fill="#24503a" />
      <circle cx={x} cy={y} r="260" fill="#2b5a43" />
      <circle cx={x} cy={y} r="185" fill="#356b50" />
      <circle cx={x} cy={y} r="112" fill="#f2b63a" />
      <circle cx={x} cy={y} r="74" fill="#f8d27c" />
      {party ? CONFETTI.map((k) => (k.i % 3 ? <rect key={k.i} x={k.x} y={k.y} width="12" height="8" rx="2" fill={k.c} transform={`rotate(${(k.i * 47) % 180} ${k.x} ${k.y})`} /> : spark(k.x, k.y, 9, k.c))) : null}
      <path d="M0 420c200-110 420-60 620 0s380 40 580-60v300H0Z" fill="#183f2e" />
      <path d="M0 520c240-60 500-40 760-10s300 10 440-10v160H0Z" fill="#0f2c21" />
      {pine(1130, 470, 1.7)}
      {pine(1080, 476, 1.1)}
    </svg>
  );
}

/** A company's own logo, or a lock where the member can't see which one it is. */
export function Logo({ co, s = 48 }: { co: Pick<SessionCo, "id" | "name">; s?: number }) {
  const n = co.name;
  // The company's own color, as on Home and in the pipeline (CoTile).
  const tint = n ? { background: tileColor(n, s), color: "#fff" } : undefined;
  const letter = (n?.match(/[\p{L}\p{N}]/u)?.[0] ?? "?").toUpperCase();
  return (
    <span
      className={`gsn-logo${n ? "" : " locked"}`}
      data-initials={n ? letter : undefined}
      style={{ "--s": `${s}px`, "--fs": s > 44 ? "var(--m-fs-16)" : "var(--m-fs-14)", ...(tint ? { "--mt-bg": tint.background, "--mt-fg": tint.color } : {}) } as CSSProperties}
      aria-hidden="true"
    >
      <CompanyLogo name={n ?? "Locked company"} domain={null} hidden={!n} seed={co.id} letters={1} tint={tint} />
    </span>
  );
}
/** What a company did, under its own name: "Hiring a fractional CRO.", not the name once more. */
export const underName = (co: Pick<SessionCo, "name"> & { head: string }): string => {
  const it = co.name ?? "This company";
  if (!co.head.startsWith(`${it} `)) return co.head;
  const t = co.head.slice(it.length + 1).replace(/^is (?=\w+ing\b)/, "");
  return t.charAt(0).toUpperCase() + t.slice(1);
};
export const coWords = (co: Pick<SessionCo, "name" | "kind">) => co.name ?? (co.kind ? `${co.kind} company` : "Locked company");
export const Face = ({ name, s = 46 }: { name: string; s?: number }) => <Avatar className="m-av gsn-face" name={name} s={s} label="" />;
export const MyFace = ({ me, s = 80 }: { me: Pick<Me, "name" | "id" | "picture">; s?: number }) => <Avatar className="m-av gsn-face" name={me.name || "You"} id={me.id} pic={me.picture} s={s} label="" />;

/** A company, from a session screen that stands in place of the app. On Home the app opens it itself. */
export const openCo = (id: string) => leaveSession(`/?c=${encodeURIComponent(id)}`);

/** The member in the middle, their companies around. `who`: the person that links the two. */
const SPOTS: [number, number][] = [[90, 84], [410, 84], [440, 300], [60, 300], [250, 440]];
export interface MapNode {
  co: SessionCo;
  who?: string | null;
}
export function CoMap({ me, nodes, how, onCo = openCo }: { onCo?: (id: string) => void; me: Pick<Me, "name" | "id" | "picture">; nodes: MapNode[]; /** ask: a question on each line. look: being looked at. knows: they know the person. past: a fractional who worked there. */ how: "ask" | "look" | "knows" | "past" }) {
  const at = nodes.slice(0, SPOTS.length).map((n, i) => ({ ...n, x: SPOTS[i][0], y: SPOTS[i][1] }));
  const pct = (x: number, y: number): CSSProperties => ({ left: `${x / 5}%`, top: `${y / 5.2}%` });
  const won = how === "knows" || how === "past";
  return (
    <div className={`gsn-map ${how}`}>
      <svg viewBox="0 0 500 520" aria-hidden="true">
        {won ? null : (
          <>
            <circle cx="250" cy="250" r="190" fill="#fff" opacity=".22" />
            <circle cx="250" cy="250" r="118" fill="#fff" opacity=".28" />
          </>
        )}
        {at.map((n) => (
          <path key={n.co.id} d={`M250 250 ${n.x} ${n.y}`} stroke={n.who ? (how === "knows" ? "#c9f24d" : "#f2b63a") : "#fff"} strokeWidth={n.who ? 9 : 4} strokeDasharray={n.who && how === "knows" ? undefined : "3 14"} strokeLinecap="round" />
        ))}
      </svg>
      {at.map((n) => (
        <button key={n.co.id} type="button" className={`gsn-nd${n.who ? " lit" : won ? " dim" : ""}`} style={pct(n.x, n.y)} onClick={() => onCo(n.co.id)} aria-label={`Open ${coWords(n.co)}`} data-session-co={n.co.id}>
          <Logo co={n.co} s={64} />
          <b>{n.co.name ?? n.co.kind ?? "Locked"}</b>
        </button>
      ))}
      {at.map((n) =>
        n.who || !won ? (
          <div key={n.co.id} className="gsn-mid" aria-hidden="true" style={pct(250 + (n.x - 250) * 0.5, 250 + (n.y - 250) * 0.5)}>
            {n.who ? <Face name={n.who} s={46} /> : <i className="gsn-ask">?</i>}
          </div>
        ) : null,
      )}
      <div className="gsn-you" aria-hidden="true" style={pct(250, 250)}>
        <MyFace me={me} s={84} />
      </div>
    </div>
  );
}

/** Slack's window with Merlin's post in it. */
export function SlackPost({ co, line, when }: { /** Null: Merlin's hello, no company. */ co: Pick<SessionCo, "id" | "name"> | null; line: string; when: string | null }) {
  return (
    <div className="gsn-slk">
      <div className="gsn-slk-side" aria-hidden="true">
        <s />
        <s />
        <s className="on" />
        <s />
      </div>
      <div className="gsn-slk-msg">
        <div className="gsn-slk-by">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <span className="gsn-slk-mk"><img src="/brand/skin/mark-on-dark.svg" alt="" width={24} height={24} /></span>
          <b>Merlin</b>
          <em>APP</em>
          {when ? <small>{when}</small> : null}
        </div>
        {co ? (
          <>
            <p>Your first company alert</p>
            <div className="gsn-slk-co">
              <Logo co={co} s={52} />
              <div>
                <b>{co.name ?? "A company that fits you"}</b>
                <span>{line}</span>
              </div>
            </div>
          </>
        ) : (
          <p>{line}</p>
        )}
      </div>
    </div>
  );
}

export function Pipe({ co, line, note, at = "Target" }: { co: Pick<SessionCo, "id" | "name">; line: string | null; note: string | null; /** The column it is in. */ at?: "Target" | "Sent" }) {
  return (
    <div className="gsn-pipe" data-session-pipe={at}>
      {["Target", "Sent", "Replied", "Meeting", "Proposal", "Won"].map((t) =>
        t === at ? (
          <div key={t} className="gsn-col hit">
            <b>{t}</b>
            <button type="button" className="gsn-deal" onClick={() => openCo(co.id)} aria-label={`Open ${co.name ?? "this company"}`}>
              <Logo co={co} s={46} />
              <strong>{co.name}</strong>
              {line ? <small>{line}</small> : null}
              {note ? <span>{note}</span> : null}
            </button>
          </div>
        ) : (
          <div key={t} className="gsn-col" aria-hidden="true">
            <b>{t}</b>
            <s />
          </div>
        ),
      )}
    </div>
  );
}

/** The path on the card that brings them back: one dot a stop. */
export function TrailArt({ stops }: { stops: ("done" | "now" | "todo")[] }) {
  const P: [number, number][] = [[26, 68], [74, 50], [124, 60], [174, 42], [224, 26]];
  const at = stops.length === 4 ? [P[0], P[1], P[3], P[4]] : P;
  return (
    <svg className="gsn-trail-art" viewBox="0 0 252 86" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="252" height="86" fill="#f9dca0" />
      <circle cx="205" cy="34" r="26" fill="#f2b63a" />
      <path d="M0 60 40 24l34 26 40-32 50 40 88-14v42H0Z" fill="#d98a4a" />
      <path d="M0 72c70-22 160-20 252-30v44H0Z" fill="#24503a" />
      <path d="M26 68 74 50 124 60 174 42 224 26" fill="none" stroke="#fff" strokeWidth="3" strokeDasharray="1 7" strokeLinecap="round" />
      {stops.map((t, i) => {
        const [x, y] = at[i];
        return t === "done" ? (
          <g key={i}>
            <circle cx={x} cy={y} r="9" fill="#c9f24d" stroke="#0b1d18" strokeWidth="2" />
            <path d={`m${x - 4} ${y} 3 3 5-6`} fill="none" stroke="#0b1d18" strokeWidth="2.2" strokeLinecap="round" />
          </g>
        ) : t === "now" ? (
          <g key={i}>
            <circle cx={x} cy={y} r="12" fill="#0b1d18" stroke="#fff" strokeWidth="3" />
            <circle cx={x} cy={y} r="4" fill="#c9f24d" />
          </g>
        ) : (
          <circle key={i} cx={x} cy={y} r="8" fill="#fffdf7" stroke="#0b1d18" strokeWidth="2" />
        );
      })}
    </svg>
  );
}
export const Split = ({ l, r, c = "" }: { l: ReactNode; r: ReactNode; c?: string }) => (
  <div className={`gsn-card ${c}`}>
    <div className="gsn-l">{l}</div>
    <div className="gsn-r">{r}</div>
  </div>
);
