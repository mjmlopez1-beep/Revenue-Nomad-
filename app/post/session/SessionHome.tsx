"use client";

/**
 * Home while the guided first session runs (lib/session.ts, RN_SESSION): the five stops, the next one asked for as large as on its own
 * screen, and the companies they already have. From the second day on, once it is done: the website, once. After that Home is today's Home.
 */
import "./session.css";
import "../ui3/look2/homeCard.css";
import { useEffect, type ReactNode } from "react";
import type { SessionMe, Stop } from "@/lib/session";
import type { SessionView } from "@/lib/sessionTypes";
import { PageShell } from "../ui3/frames";
import { useApp } from "../shell/pages";
import { setCompanyIntent } from "../ui3/companyIntent";
import { askLookSetup, setCrystalView } from "../ui3/crystalView";
import { Example } from "../ui3/look2/HomeCard";
import { useHomeNews } from "../ui3/look2/homeNew";
import { Arrow, Logo, Split, coWords, underName } from "./art";
import { Later, askOf } from "./Asks";
import { StopLine } from "./Line";
import { openSession, useSessionView } from "./store";
import { sessionHome } from "./when";

const TINT = ["#d9ecc0", "#f7c9a4", "#bfe0e4", "#f8d27c", "#e6d3e8"];
const first = (n: string) => n.trim().split(/\s+/)[0];

/** The next stop, for Home and for the first day's Home (ui3/firstday/FirstHome.tsx): the line, then its ask. */
export function NextAsk({ s, v, again }: { s: SessionMe; v: SessionView; /** One put off on an earlier day. */ again?: boolean }) {
  const c = useApp();
  const k = again ? (s.back ?? null) : s.next;
  if (!k) return null;
  const later = () => void c.act({ type: "session", op: again ? "never" : "later", stop: k }, { quiet: true, silentError: true });
  const won = (to: "found" | "posted" | "sent") => async () => {
    await c.act({ type: "session", op: "back", stop: k }, { quiet: true, silentError: true });
    openSession(to);
  };
  const Ask = askOf[k];
  return (
    <div className="gsn-next" data-session-ask={k}>
      {again ? null : <StopLine me={s} at={k} />}
      {k === "note" ? <NoteAsk v={v} later={later} again={again} /> : Ask ? <Ask home again={again} onCo={c.openCompany} me={c.me} v={v} act={c.act} later={later} won={won(k === "people" ? "found" : k === "alerts" ? "posted" : "sent")} /> : null}
    </div>
  );
}
function NoteAsk({ v, later, again }: { v: SessionView; later: () => void; again?: boolean }) {
  const c = useApp();
  const l = v.lead;
  if (!l?.name || !l.note || l.sent) return null;
  return (
    <Split
      c="sun"
      l={
        <>
          <h2 className="gsn-h">{again ? "Send your first note." : "Next, send your first note."}</h2>
          <p className="gsn-p">{l.head}</p>
          <button type="button" className="m-btn m-btn-primary gsn-b" onClick={() => (setCompanyIntent(l.id, "draft"), c.openCompany(l.id))}>
            Read my note
            <Arrow />
          </button>
          <div className="gsn-q">
            <Later go={later} again={again} />
          </div>
        </>
      }
      r={
        <article className="gsn-letter">
          <small>To {l.who?.name ?? l.name}</small>
          <b>{l.note.subject}</b>
          <p>{l.note.body.split("\n").filter((x) => x.trim()).slice(0, 3).join(" ")}</p>
        </article>
      }
    />
  );
}

function Five({ v }: { v: SessionView }) {
  const c = useApp();
  if (!v.five.length) return null;
  const copied = !!c.me.session?.stops.some((x) => x.k === "note" && x.s === "done");
  return (
    <section aria-labelledby="gsn-five">
      <h2 className="gsn-h2" id="gsn-five">
        {v.five.length === 1 ? "Your first company" : `Your ${v.five.length} companies`}
      </h2>
      <ul className="gsn-five">
        {v.five.map((co, i) => (
          <li key={co.id}>
            <button type="button" style={{ background: TINT[i % TINT.length] }} onClick={() => c.openCompany(co.id)}>
              <Logo co={co} s={48} />
              <b>{coWords(co)}</b>
              <small>{co.sent ? "Your note is sent" : co.deal && v.lead?.id === co.id && v.lead.note ? (copied ? "Note copied" : "Your note is ready") : underName(co)}</small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The website, offered once from the second day on. */
export function SiteAsk() {
  const c = useApp();
  return (
    <Split
      c="mint"
      l={
        <>
          <h2 className="gsn-h">See which companies visit your website.</h2>
          <button type="button" className="m-btn m-btn-primary gsn-b" onClick={() => (askLookSetup(), setCrystalView("looking"), c.openPage("radar"))} data-session-site>
            Add my website
            <Arrow />
          </button>
          <div className="gsn-q">
            <button type="button" className="gsn-link" onClick={() => void c.act({ type: "session", op: "noSite" }, { quiet: true, silentError: true })}>
              Not now
            </button>
          </div>
        </>
      }
      r={
        <>
          <small className="gsn-eg">Example</small>
          <Example free={c.me.plan?.name === "free"} />
        </>
      }
    />
  );
}

/** A stop they put off, back the next day: its own card on top of today's Home, one at a time, until it is done or "Not now". */
export function SessionBack({ fallback }: { fallback: ReactNode }) {
  const c = useApp();
  const s = c.me.session!;
  const { v } = useSessionView(s.back ?? "");
  // The note went out, or there is none to offer: nothing is asked for that isn't there.
  const none = !!v && s.back === "note" && !(v.lead?.name && v.lead.note && !v.lead.sent);
  useEffect(() => {
    if (none) void c.act({ type: "session", op: "never", stop: "note" }, { quiet: true, silentError: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [none]);
  return (
    <>
      {v && !none ? (
        <div className="u3 gsn-home gsn-back" data-session-back={s.back}>
          <NextAsk s={s} v={v} again />
        </div>
      ) : null}
      {fallback}
    </>
  );
}

export function SessionHome({ fallback }: { fallback: ReactNode }) {
  const c = useApp();
  const at = sessionHome(c.me);
  const { v, failed } = useSessionView(c.me.session?.next ?? "");
  const news = useHomeNews();
  const s = c.me.session!;
  const site = !!at && "site" in at;
  // No note to offer: the stop is left out, so nothing is asked for that isn't there.
  const none = !!v && s.next === "note" && !(v.lead?.name && v.lead.note);
  useEffect(() => {
    if (none) void c.act({ type: "session", op: "noNote" }, { quiet: true, silentError: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [none]);
  const canSite = news?.next.offer?.is === "site";
  if (!at || failed || (site && news !== undefined && !canSite)) return <>{fallback}</>;
  if (!v || (site && news === undefined))
    return (
      <PageShell template="summary" className="gsn-home" busy>
        <h1 className="gsn-hh">Good to see you, {first(c.me.name)}.</h1>
        {site ? null : <StopLine me={s} at={s.next} />}
        <div className="gsn-hold" />
      </PageShell>
    );
  return (
    <PageShell template="summary" className="gsn-home">
      <h1 className="gsn-hh">Good to see you, {first(c.me.name)}.</h1>
      {site ? (
        <SiteAsk />
      ) : (
        <NextAsk s={s} v={v} />
      )}
      <Five v={v} />
    </PageShell>
  );
}
