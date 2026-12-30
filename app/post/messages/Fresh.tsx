"use client";

/** A new message to someone, and the first visit: three people worth a first note. */
import { useId, type ReactNode } from "react";
import type { Pic } from "@/lib/avatar";
import type { DraftReason } from "@/lib/messagesDraft";
import { Avatar } from "../../ui/Avatar";
import type { CoInfo } from "../model";
import { Face } from "./m2/parts2";
import { useApp } from "../shell/pages";
import { Ic } from "../ui3/icons";
import { CoMark } from "../ui3/work/parts";

export type Reason = "intro" | "lead" | "q";
/** A fractional to write to: a member on Merlin, why they are suggested, and a seat of theirs to write about. */
export interface Pick {
  pic?: Pic;
  memberId: string;
  name: string;
  first: string;
  title: string;
  fn: string | null;
  why: string;
  seat: { engagementId: string; companyId: string } | null;
}
export interface SeatFacts {
  info: CoInfo | null;
  named: boolean;
  words: string;
  role: string | null;
  fn: string | null;
  now: boolean;
  /** No start, end or status on file: said as past, and asked for nothing (lib/seatNow.ts). */
  undated: boolean;
}

const STARTERS: { key: Reason; t: string }[] = [
  { key: "intro", t: "Ask for an intro" },
  { key: "lead", t: "Refer a company" },
  { key: "q", t: "Ask a question" },
];
/** The one fact that makes them worth a note. */
function factOf(p: Pick, s: SeatFacts | null): string {
  if (s?.named) return `${p.first} ${s.now ? "is at" : "worked at"} ${s.info!.c.name}${s.now ? " now" : ""}.`;
  const w = p.why.replace(/\.?$/, ".");
  // "Works with your kind of company" gets its subject; "You both know Acme." has one.
  return /^(Works|Serves|Covers|Knows|Helps|Sells|Runs|Was|Is)\b/.test(w) ? `${p.first} ${w[0]!.toLowerCase()}${w.slice(1)}` : w === "A fractional on Merlin." ? `${p.first} is a fractional on Merlin.` : w;
}

export function NewThread({ to, seat, reason, onReason, onBack, composer, m2 }: { to: Pick; seat: SeatFacts | null; reason: DraftReason; onReason: (r: Reason) => void; onBack?: () => void; composer: ReactNode; /** The new Messages (RN_MSG2). */ m2?: boolean }) {
  const id = useId();
  const locked = (reason === "intro" || reason === "q") && !!to.seat && !!seat && !seat.named;
  const starters = (
    <div className="ms2-starts">
      {STARTERS.map((s) => (
        <button key={s.key} type="button" className={m2 ? "m2-btn soft" : "m-btn m-btn-sm m-btn-secondary"} onClick={() => onReason(s.key)}>
          {s.t}
        </button>
      ))}
    </div>
  );
  const lockline = locked && <p className="ms2-small ms2-lockline">This company opens first, because your note is about {to.first}&apos;s seat there.</p>;
  if (m2) {
    const fact = factOf(to, seat);
    return (
      <section className="m2-th" aria-labelledby={`${id}-h`}>
        <header className="m2-head">
          {onBack && (
            <button type="button" className="m2-ib" aria-label="Back to your messages" onClick={onBack}>
              <Ic n="back" size={21} />
            </button>
          )}
          <Face p={{ name: to.name, id: to.memberId, pic: to.pic }} s={40} />
          <div className="m2-who">
            <h2 id={`${id}-h`}>{to.name}</h2>
            {to.title && <small>{to.title}</small>}
          </div>
        </header>
        <div className="m2-hello">
          <Face p={{ name: to.name, id: to.memberId, pic: to.pic }} s={72} />
          <h3>Say hello to {to.first}.</h3>
          {!/ is a fractional on Merlin\.$/.test(fact) && <p>{fact}</p>}
          {starters}
        </div>
        <div className="m2-cp">
          {lockline}
          {composer}
        </div>
      </section>
    );
  }
  return (
    <section className="ms2-th" aria-labelledby={`${id}-h`}>
      <header className="ms2-th-h">
        {onBack && (
          <button type="button" className="ms2-ib ms2-back" aria-label="Back to your messages" onClick={onBack}>
            <Ic n="back" />
          </button>
        )}
        <Avatar className="ms2-av" name={to.name} id={to.memberId} pic={to.pic} px={44} label="" />
        <div className="ms2-who">
          <h2 id={`${id}-h`}>{to.name}</h2>
          <span>{to.title}</span>
        </div>
      </header>
      <div className="ms2-sc">
        <div className="ms2-blank">
          <Avatar className="ms2-av" name={to.name} id={to.memberId} pic={to.pic} px={72} label="" />
          <h3>Say hello to {to.first}.</h3>
          <span>{factOf(to, seat)}</span>
        </div>
      </div>
      <div className="ms2-cp">
        {starters}
        {lockline}
        {composer}
      </div>
    </section>
  );
}

export function FirstNote({ picks, seatOf, onWrite, onAll }: { picks: Pick[] | null; seatOf: (p: Pick) => SeatFacts | null; onWrite: (p: Pick) => void; onAll: () => void }) {
  const { me } = useApp();
  return (
    <div className="ms2-first">
      <h1>Write your first note.</h1>
      <div className="ms2-first-g">
        {picks === null
          ? [0, 1, 2].map((i) => <div key={i} className="ms2-first-c ms2-bone" style={{ height: 300 }} />)
          : picks
              .map((p) => ({ p, s: seatOf(p) }))
              // Someone at a company the member can see comes first: there is something to write about.
              .sort((a, b) => Number(!!b.s?.named) - Number(!!a.s?.named))
              .slice(0, 3)
              .map(({ p, s }, i) => {
              return (
                <section key={p.memberId} className="ms2-first-c">
                  <span className={`ms2-tab${s?.named ? "" : " moss"}`}>{s?.named ? "Knows the company" : "Fellow fractional"}</span>
                  <h2>{factOf(p, s)}</h2>
                  <ol className="ms2-chain">
                    <li>
                      <Avatar className="ms2-av" name={me.name} id={me.id} pic={me.picture} px={44} label="" />
                      <b>You</b>
                    </li>
                    <li>
                      <Avatar className="ms2-av" name={p.name} id={p.memberId} pic={p.pic} px={44} label="" />
                      <b>{p.first}</b>
                      <small>{p.title}</small>
                    </li>
                    {s?.named && (
                      <li>
                        <CoMark i={s.info} s={44} />
                        <b>{s.info!.c.name}</b>
                      </li>
                    )}
                  </ol>
                  <button type="button" className={`m-btn ${i ? "m-btn-secondary" : "m-btn-primary"}`} onClick={() => onWrite(p)}>
                    Message {p.first}
                  </button>
                </section>
              );
            })}
      </div>
      <button type="button" className="m-btn m-btn-ghost" onClick={onAll}>
        See all fractionals <Ic n="right" />
      </button>
    </div>
  );
}
