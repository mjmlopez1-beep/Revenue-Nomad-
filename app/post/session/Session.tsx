"use client";

/**
 * The guided first session (owner, Dec 30, 2026; lib/session.ts, RN_SESSION): the whole screen, one stop at a time, in place of the app
 * (app/Root.tsx) while the address says so (?session=people). Each stop asks once beside what it gets them, then shows what they got, with
 * the next stop as the one lime button. A reload, Back and a second tab keep the place. Google and Slack come back here whatever they
 * answered. A stop done elsewhere shows its result, never its ask. "Later" is on every ask.
 */
import "../ui3/fonts";
import "./session.css";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { BrandMark } from "@/app/ui/BrandMark";
import { BrandLogo } from "@/app/ui/BrandLogo";
import { nextAfter, sittingMinutes, type SessionMe, type SessionScreen, type Stop } from "@/lib/session";
import type { SessionView } from "@/lib/sessionTypes";
import type { Me } from "@/lib/tableTypes";
import type { Act } from "../../ui/shared";
import { GoogleAskHost } from "../network/GoogleAsk";
import { startGoogle } from "../network/googleStart";
import { setCompanyIntent } from "../ui3/companyIntent";
import { Arrow, Coin, CoMap, Face, Logo, MyFace, Night, Pipe, SlackPost, Spin, Split, Tick, coWords, openCo } from "./art";
import { AlertsAsk, Both, FileButton, InviteAsk, LinkedInAsk, Oops, PeopleAsk, leadLine } from "./Asks";
import { StopLine } from "./Line";
import { leaveSession, openSession, openStop, takeAnswer, usePeopleRead, useSessionView, writeTo } from "./store";

const NEXT: Record<Stop | "all", string> = { company: "Go to Home", note: "See your first note", people: "See who you know", alerts: "Get alerts next", invite: "Invite a fractional", all: "See what you've got" };
const STOP_AT: Record<SessionScreen, Stop | null> = { note: null, people: "people", linkedin: "people", found: null, alerts: "alerts", posted: null, invite: "invite", sent: null, all: null };
/** The stop whose result is on screen: ticked with it, before the server's own answer is back. */
const WON: Partial<Record<SessionScreen, Stop>> = { found: "people", posted: "alerts", sent: "invite" };
const first = (n: string) => n.trim().split(/\s+/)[0];
/** Google was connected in this sitting, and who it found was not shown yet. */
const FRESH = "rn-session-found";
const fresh = {
  get: () => {
    try {
      return sessionStorage.getItem(FRESH) === "1";
    } catch {
      return false;
    }
  },
  put: (on: boolean) => {
    try {
      if (on) sessionStorage.setItem(FRESH, "1");
      else sessionStorage.removeItem(FRESH);
    } catch {}
  },
};

function Win({ h, tag, p, children, foot, party = true, low = false, map }: { h: string; tag?: string | null; p?: string | null; children?: ReactNode; foot: ReactNode; party?: boolean; low?: boolean; map?: ReactNode }) {
  const top = (
    <>
      {tag ? <span className="gsn-tag">{tag}</span> : null}
      <h1 className="gsn-h" tabIndex={-1}>
        {h}
      </h1>
      {p ? <p className="gsn-p">{p}</p> : null}
    </>
  );
  return (
    <div className="gsn-win">
      <Night party={party} low={low} />
      {map ? (
        <div className="gsn-two">
          <div className="gsn-wl">
            {top}
            {children}
            <div className="gsn-foot">{foot}</div>
          </div>
          {map}
        </div>
      ) : (
        <>
          <div className="gsn-wh">{top}</div>
          <div className="gsn-wb">{children}</div>
          <div className="gsn-foot">{foot}</div>
        </>
      )}
    </div>
  );
}
const Go = ({ t, go, brand }: { t: string; go: () => void; brand?: "linkedin" | "google" }) => (
  <button type="button" className="m-btn m-btn-primary gsn-b" onClick={go} data-session-next>
    {brand ? <BrandLogo brand={brand} size={26} named /> : null}
    {t}
    {brand ? null : <Arrow />}
  </button>
);
const Link = ({ t, go }: { t: string; go: () => void }) => (
  <button type="button" className="gsn-link" onClick={go}>
    {t}
  </button>
);

export default function Session({ me, act, screen, onDrawn }: { me: Me; act: Act; screen: SessionScreen; /** The first screen is drawn: the whole table can come behind it. */ onDrawn: () => void }) {
  const s = me.session!;
  useEffect(() => onDrawn(), [onDrawn]);
  const { v, failed, again, read } = useSessionView(screen);
  // Google's or Slack's answer: read as the page opens, then taken out of the address, so a reload never says it twice.
  const [said, setSaid] = useState<{ google?: string | null; slack?: string | null }>({});
  const root = useRef<HTMLDivElement>(null);
  const reading = v?.people.google === "reading";
  const ready = !!v;
  useEffect(() => {
    const google = takeAnswer("google");
    const slack = takeAnswer("slack");
    if (google === "connected") fresh.put(true);
    if (google || slack) setSaid({ google, slack });
  }, [screen]);
  // The ticks come with the light answer of the session's own mark, never with the whole table again.
  const fetchAll = useCallback(async (k: Stop) => void (await Promise.all([act({ type: "session", op: "back", stop: k }, { quiet: true, silentError: true }), again()])), [act, again]);
  usePeopleRead(!!reading, () => void fetchAll("people").then(() => screen === "people" && openSession("found", true)));

  const later = (k: Stop) => () => {
    void act({ type: "session", op: "later", stop: k }, { quiet: true, silentError: true });
    openStop(nextAfter(s, k));
  };
  const won = (k: Stop, to: SessionScreen) => async () => {
    await fetchAll(k);
    openSession(to);
  };
  const p = v?.people;
  const met = !!p && !reading && (p.google === "on" || p.file);
  const alerts = v?.slack.state === "on" ? "slack" : me.started?.slack === "email" ? "email" : null;
  const deal = v?.five.find((c) => c.deal) ?? null;
  const noteDone = !!deal?.sent || s.stops.some((x) => x.k === "note" && x.s === "done");
  // A stop that is done shows its result, and a result that isn't there its ask.
  const at: SessionScreen | "home" | null = !v
    ? null
    : (screen === "people" || screen === "linkedin") && met && (screen === "people" || p!.file || !p!.files)
      ? "found"
      : screen === "found" && !met
        ? "people"
        : screen === "alerts" && alerts
          ? "posted"
          : screen === "posted" && !alerts
            ? "alerts"
            : screen === "sent" && !v.invited
              ? "invite"
              : screen === "note" && !deal
                ? read === "note"
                  ? "home"
                  : null
                : screen;
  useEffect(() => {
    if (at === "home") leaveSession();
    else if (at && at !== screen) openSession(at, true);
  }, [at, screen]);
  // A new screen starts at its headline, for the eyes and for a screen reader.
  useEffect(() => {
    if (at) root.current?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
  }, [at]);
  useEffect(() => {
    if (at === "found") fresh.put(false);
    // The note went out on Home a moment ago: its tick comes with the light answer. One put off stays put off.
    if (at === "note" && deal?.sent && s.stops.some((x) => x.k === "note" && x.s !== "done")) void act({ type: "session", op: "back", stop: "note" }, { quiet: true, silentError: true });
    if (at === "all" && !s.done) void act({ type: "session", op: "done" }, { quiet: true, silentError: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at]);

  const next = (k: Stop) => ((n) => <Go t={NEXT[n ?? "all"]} go={() => openStop(n)} />)(nextAfter(s, k));
  const canGoogle = p?.google === "ask" || p?.google === "again";
  let body: ReactNode = null;
  if (!v || !at)
    body = failed ? (
      <div className="gsn-wait" role="alert">
        <h1 className="gsn-h" tabIndex={-1}>
          This page didn&apos;t load.
        </h1>
        <button type="button" className="m-btn m-btn-primary gsn-b" onClick={() => void again()}>
          Try again
        </button>
      </div>
    ) : (
      <div className="gsn-wait" role="status" aria-label="Loading">
        <Spin />
      </div>
    );
  else if (at === "note" && deal)
    body = (
      <Win h={deal.sent ? `Your note to ${deal.who ? first(deal.who.name) : deal.name} is sent.` : "Your first deal is in your pipeline."} tag={noteDone ? "Done" : null} foot={next("note")}>
        <Pipe at={deal.sent ? "Sent" : "Target"} co={deal} line={deal.who ? [deal.who.name, deal.who.title].filter(Boolean).join(", ") : null} note={deal.sent ? null : noteDone ? "Note copied" : "Your note is ready"} />
      </Win>
    );
  else if (at === "people" && reading) body = <Looking v={v} me={me} foot={nextAfter(s, "people") === "alerts" ? <Go t={NEXT.alerts} go={() => openSession("alerts")} /> : <Link t="Go to Home" go={() => leaveSession()} />} />;
  // Google hasn't checked Merlin's app, or can't be used here: what is true with nothing connected comes first, LinkedIn second.
  else if (at === "people" && p!.asked !== "due" && p!.past && !(canGoogle && p!.googleFirst && said.google !== "blocked"))
    body = <Past key={said.google} v={v} me={me} said={said.google ?? null} won={won("people", "found")} next={nextAfter(s, "people")} later={later("people")} />;
  else if (at === "people") body = <PeopleAsk key={said.google} me={me} v={v} act={act} later={later("people")} won={won("people", "found")} said={said.google} />;
  else if (at === "linkedin") body = <LinkedInAsk me={me} v={v} act={act} won={won("people", "found")} onAsked={() => openStop(nextAfter(s, "people"))} later={later("people")} />;
  else if (at === "found") body = <Found v={v} me={me} foot={next("people")} />;
  else if (at === "alerts") body = <AlertsAsk key={said.slack} me={me} v={v} act={act} later={later("alerts")} won={won("alerts", "posted")} said={said.slack} />;
  else if (at === "posted") {
    // Said only when Slack took that post (Session.alert).
    const told = alerts === "slack" && v.slack.posted;
    const ch = v.slack.channel;
    body = (
      <Win
        h={told ? "Your first alert is in Slack." : alerts === "email" ? "You'll get company alerts by email." : `You'll get company alerts in ${ch && !ch.startsWith("@") ? ch : "Slack"}.`}
        tag="Done"
        foot={
          reading ? (
            <>
              <span className="gsn-pill" role="status">
                <Spin />
                Finding people you know
              </span>
              {nextAfter(s, "alerts") === "invite" ? <Link t="Invite a fractional" go={() => openSession("invite")} /> : null}
            </>
          ) : fresh.get() && met ? (
            <Go t={NEXT.people} go={() => openSession("found")} />
          ) : (
            next("alerts")
          )
        }
      >
        {alerts === "email" ? (
          <div className="gsn-letter">
            <small>From Merlin</small>
            <b>{v.lead?.head ?? "A company might need you."}</b>
          </div>
        ) : (
          <SlackPost co={told ? v.lead : null} line={told ? leadLine(v) : "Merlin will post here when a company might need you."} when={null} />
        )}
      </Win>
    );
  } else if (at === "invite") body = <InviteAsk me={me} v={v} act={act} later={later("invite")} won={won("invite", "sent")} />;
  else if (at === "sent" && v.invited) {
    const n = v.invited.first;
    body = (
      <Win h={v.invited.sent ? (n ? `${n}'s invite is on its way.` : "Your invite is on its way.") : "Your invite is copied."} p={v.invited.sent ? null : "Paste it into a message."} tag={v.invited.sent ? "Done" : null} foot={next("invite")}>
        <Both me={me} name={n} bonus={v.bonus} />
      </Win>
    );
  } else if (at === "all") body = <All v={v} me={me} s={s} alerts={alerts} />;
  return (
    <div className="ui3 u3 gsn" data-skin="merlin" ref={root} data-session={at ?? "loading"}>
      <header className="gsn-top">
        <button type="button" className="gsn-brand" aria-label="Merlin, home" onClick={() => leaveSession()}>
          <BrandMark />
        </button>
        <StopLine me={s} at={at && at !== "home" ? STOP_AT[at] : null} won={at && at !== "home" && (at !== "note" || noteDone) ? WON[at] : undefined} busy={!!reading} />
        <span className="gsn-me">
          <MyFace me={me} s={36} />
          <b>{me.name}</b>
        </span>
      </header>
      <main>{body}</main>
      {/* This screen stands in place of the app, whose own pop-up is not here. */}
      <GoogleAskHost from="session" onFile={() => openSession("linkedin")} />
    </div>
  );
}

const STAGES = [["calendar", "Your calendar"], ["contacts", "Your contacts"], ["matching", "Your companies"]] as const;
function Looking({ v, me, foot }: { v: SessionView; me: Me; foot: ReactNode }) {
  const on = v.people.stage === "gmail" ? 1 : Math.max(0, STAGES.findIndex(([k]) => k === v.people.stage));
  return (
    <Split
      c="teal"
      l={
        <>
          <h1 className="gsn-h" tabIndex={-1}>
            Merlin is looking for people you know.
          </h1>
          <ul className="gsn-steps look" role="status">
            {STAGES.map(([k, t], i) => (
              <li key={k} className={i < on ? "ok" : i === on ? "on" : ""}>
                <i aria-hidden="true">{i < on ? <Tick /> : i === on ? <Spin /> : null}</i>
                {t}
              </li>
            ))}
          </ul>
          <p className="gsn-p">Google usually takes a minute or two.</p>
          {foot}
        </>
      }
      r={<CoMap me={me} nodes={v.five.map((co) => ({ co }))} how="look" />}
    />
  );
}

/** Who worked at their companies: true with nothing connected, so this stop gives something at once. */
const pastAt = (v: SessionView) => (v.people.past!.at === "clients" ? "with your clients" : v.five.length === 1 ? "at this company" : v.people.past!.n === 1 ? "at one of these companies" : "at these companies");
const pastHead = (v: SessionView) => {
  const x = v.people.past!;
  return `${x.n === 1 ? "A fractional has" : `${x.n} fractionals have`} worked ${pastAt(v)}${x.at === "clients" ? " too" : ""}.`;
};
const pastMap = (v: SessionView) => {
  const x = v.people.past!;
  const who = new Map([...x.rows].reverse().map((r) => [r.co.id, r] as const));
  return x.at === "five" ? v.five.map((co) => ({ co, who: who.get(co.id)?.who })) : [...who.values()].map((r) => ({ co: r.co, who: r.who }));
};
/** A person at a company: the row opens the company at its people. */
const openPeople = (id: string) => (setCompanyIntent(id, "email"), openCo(id));
function PastRows({ v }: { v: SessionView }) {
  const [all, setAll] = useState(false);
  const x = v.people.past!;
  return (
    <>
      <ul className="gsn-rows">
        {(all ? x.rows : x.rows.slice(0, 3)).map((r) => (
          <li key={r.co.id + r.who}>
            <button type="button" className="gsn-row" onClick={() => openPeople(r.co.id)}>
              <Logo co={r.co} s={48} />
              <span className="gsn-row-t">
                <small>{coWords(r.co)}</small>
                <b>{r.who}</b>
                <span>{r.seat}</span>
              </span>
              <Face name={r.who} s={44} />
            </button>
          </li>
        ))}
      </ul>
      {x.rows.length > 3 ? <Link t={all ? "Show fewer" : `See all ${x.rows.length}`} go={() => setAll(!all)} /> : null}
    </>
  );
}
function Past({ v, me, said, won, next, later }: { v: SessionView; me: Me; said: string | null; won: () => Promise<void>; next: Stop | null; later: () => void }) {
  const [err, setErr] = useState<string | null>(said === "blocked" ? "Google didn't let Merlin connect. Try LinkedIn instead." : said && said !== "connected" ? "Google isn't connected yet." : null);
  const p = v.people;
  const wait = p.asked === "wait";
  const google = (p.google === "ask" || p.google === "again") && said !== "blocked";
  return (
    <Win
      h={pastHead(v)}
      p={wait ? "LinkedIn will email your file in about a day." : p.files ? "LinkedIn can show you who you know there." : null}
      low
      party={false}
      map={<CoMap me={me} nodes={pastMap(v)} how="past" />}
      foot={
        <>
          {wait ? <Go t={NEXT[next ?? "all"]} go={() => openStop(next)} /> : p.files ? <Go t="Use LinkedIn" brand="linkedin" go={() => openSession("linkedin")} /> : google ? <Go t="Connect Google" brand="google" go={() => startGoogle({ from: "session" })} /> : <Go t={NEXT[next ?? "all"]} go={later} />}
          <div className="gsn-q">
            {p.files && p.asked ? <FileButton won={won} onErr={setErr} /> : null}
            {google && p.files ? <Link t="Use Google instead" go={() => startGoogle({ from: "session" })} /> : null}
            <Link t="Later" go={later} />
          </div>
        </>
      }
    >
      <PastRows v={v} />
      <Oops t={err} />
    </Win>
  );
}

function Found({ v, me, foot }: { v: SessionView; me: Me; foot: ReactNode }) {
  const [more, setMore] = useState(false);
  const p = v.people;
  const k = p.known;
  if (k.n) {
    const who = new Map(k.rows.map((r) => [r.co.id, r.who] as const));
    const all = k.n === v.five.length;
    return (
      <Win
        tag="Done"
        h={k.five ? `You know ${k.n === 1 ? "someone" : "people"} at ${all ? (k.n === 1 ? "this company" : `all ${k.n} companies`) : `${k.n} of these ${v.five.length} companies`}.` : `You know someone at ${k.n.toLocaleString("en-US")} ${k.n === 1 ? "company" : "companies"}.`}
        low
        party={false}
        map={<CoMap me={me} nodes={k.five ? v.five.map((co) => ({ co, who: who.get(co.id) })) : k.rows.map((r) => ({ co: r.co, who: r.who }))} how="knows" />}
        foot={foot}
      >
        <ul className="gsn-rows">
          {(more ? k.rows : k.rows.slice(0, 3)).map((r) => (
            <li key={r.co.id}>
              <button type="button" className="gsn-row" onClick={() => openPeople(r.co.id)}>
                <Logo co={r.co} s={48} />
                <span className="gsn-row-t">
                  <small>{coWords(r.co)}</small>
                  <b>{r.who}</b>
                  <span>{r.how || r.title}</span>
                </span>
              </button>
              <button type="button" className="gsn-write" onClick={() => writeTo(r.co.id, "found")} aria-label={`Write to ${r.who}`}>
                Write
              </button>
            </li>
          ))}
        </ul>
        {k.five && k.rows.length > 3 ? <Link t={more ? "Show fewer" : `See all ${k.rows.length}`} go={() => setMore(!more)} /> : k.five || k.n <= 3 ? null : <Link t={`See all ${k.n.toLocaleString("en-US")}`} go={() => leaveSession("/?p=warm")} />}
      </Win>
    );
  }
  const none = `Nobody in your ${p.google === "on" ? (p.file ? "Google or LinkedIn contacts" : "Google contacts") : "LinkedIn connections"} works there yet.`;
  const add = p.files && !p.file ? <Link t="Add LinkedIn too" go={() => openSession("linkedin")} /> : p.google === "ask" && p.googleFirst ? <Link t="Add Google too" go={() => startGoogle({ from: "session" })} /> : null;
  const feet = (
    <>
      {foot}
      {add}
    </>
  );
  if (p.past)
    return (
      <Win h={pastHead(v)} p={p.past.at === "five" ? none : null} low party={false} map={<CoMap me={me} nodes={pastMap(v)} how="past" />} foot={feet}>
        <PastRows v={v} />
      </Win>
    );
  return <Win h={none.replace("works there", "works at these companies")} low party={false} map={<CoMap me={me} nodes={v.five.map((co) => ({ co }))} how="past" />} foot={feet} />;
}

/** The last page: what they have now. Only what is true, so a stop put off is not on it. */
function All({ v, me, s, alerts }: { v: SessionView; me: Me; s: SessionMe; alerts: "slack" | "email" | null }) {
  const n = v.five.length;
  const min = sittingMinutes(s);
  const k = v.people.known;
  const past = v.people.past;
  const l = v.lead;
  // Copied: it may be out already, so nobody is asked to send it again.
  const copied = s.stops.some((x) => x.k === "note" && x.s === "done");
  const mine = l?.note && l.name && !l.sent ? l : null;
  const to = copied ? null : mine;
  const gone = v.five.find((c) => c.sent && c.name) ?? null;
  const names = k.rows.slice(0, 3).map((r) => first(r.who));
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  const tile = (c: string, big: ReactNode, t: string, d?: string | null) => (
    <li key={c} className={c}>
      {big}
      <b>{t}</b>
      {d ? <small>{d}</small> : null}
    </li>
  );
  return (
    <Win
      h={`Here's what you've got, ${first(me.name)}.`}
      tag={min ? `${min} ${min === 1 ? "minute" : "minutes"} in` : null}
      foot={
        to ? (
          <>
            <Go t="Send my first note" go={() => writeTo(to.id)} />
            <Link t="Go to Home" go={() => leaveSession()} />
          </>
        ) : (
          <Go t="Go to Home" go={() => leaveSession()} />
        )
      }
    >
      <ul className="gsn-tiles">
        {n ? tile("a", <strong>{n}</strong>, n === 1 ? "company that fits you" : "companies that fit you", "With a reason for each") : null}
        {k.n
          ? tile("b", <strong>{k.n.toLocaleString("en-US")}</strong>, k.n === 1 ? "company where you know someone" : "companies where you know someone", k.n <= 3 ? list : null)
          : past
            ? tile("b", <strong>{past.n}</strong>, `${past.n === 1 ? "fractional has" : "fractionals have"} worked ${pastAt(v)}`)
            : null}
        {to ? tile("c", <Logo co={to} s={60} />, "note ready to send", to.who ? `To ${first(to.who.name)} at ${to.name}` : `To ${to.name}`) : gone ? tile("c", <Logo co={gone} s={60} />, "note sent", gone.who ? `To ${first(gone.who.name)} at ${gone.name}` : `To ${gone.name}`) : mine ? tile("c", <Logo co={mine} s={60} />, "note copied", mine.who ? `To ${first(mine.who.name)} at ${mine.name}` : `To ${mine.name}`) : null}
        {alerts ? tile("d", alerts === "slack" ? <BrandLogo brand="slack" size={54} named /> : <span className="gsn-at" aria-hidden="true">@</span>, "alerts on", alerts === "slack" ? "In Slack" : "By email") : null}
        {tile("e", <Coin s={60} />, `${v.credits.toLocaleString("en-US")} ${v.credits === 1 ? "credit" : "credits"}`, v.invited && !v.invited.joined ? `${v.bonus} more when ${v.invited.first ? `${v.invited.first} joins` : "they join"}` : null)}
      </ul>
    </Win>
  );
}
