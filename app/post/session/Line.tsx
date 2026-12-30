"use client";

/** The five stops, where the member is, and the card that brings them back from any page. */
import "./session.css";
import { STOP_GETS, STOP_WORDS, type SessionMe, type Stop } from "@/lib/session";
import { Spin, Tick, TrailArt } from "./art";
import { openStop } from "./place";

export function StopLine({ me, at, won, busy }: { me: SessionMe; at: Stop | null; won?: Stop; busy?: boolean }) {
  return (
    <ol className="gsn-line" aria-label="Your first session">
      {me.stops.map((x, i) => {
        const t = x.k === won ? { ...x, s: "done" as const } : x;
        const is = busy && t.k === "people" && at !== "people" ? "busy" : t.k === at ? "now" : t.s === "done" ? "did" : t.s === "wait" ? "wait" : "";
        return (
          <li key={t.k} className={is} aria-current={t.k === at ? "step" : undefined}>
            <i aria-hidden="true">{is === "busy" ? <Spin /> : is === "did" ? <Tick /> : i + 1}</i>
            <b>{STOP_WORDS[t.k]}</b>
            {t.s === "done" ? <span className="gsn-sr">Done</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

const dots = (me: SessionMe) => me.stops.map((t) => (t.s === "done" ? ("done" as const) : t.k === me.next ? ("now" as const) : ("todo" as const)));
/** In the side menu, on every page but Home. */
export function TrailCard({ me }: { me: SessionMe }) {
  if (me.done || !me.next) return null;
  return (
    <section className="gsn-trail" aria-label="Your first session" data-session-trail>
      <TrailArt stops={dots(me)} />
      <div>
        <b>{STOP_GETS[me.next]}</b>
        <button type="button" className="m-btn m-btn-primary" onClick={() => openStop(me.next)}>
          Keep going
        </button>
      </div>
    </section>
  );
}
/** The same on a phone, over the tab bar. */
export function TrailBar({ me }: { me: SessionMe }) {
  if (me.done || !me.next) return null;
  return (
    <section className="gsn-trailbar" aria-label="Your first session" data-session-trail>
      <span aria-hidden="true">
        {dots(me).map((d, i) => (
          <i key={i} className={d} />
        ))}
      </span>
      <b>{STOP_GETS[me.next]}</b>
      <button type="button" className="m-btn m-btn-primary" onClick={() => openStop(me.next)}>
        Keep going
      </button>
    </section>
  );
}
