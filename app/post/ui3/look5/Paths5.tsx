"use client";

/**
 * Warm Paths as the owner approved it on Dec 31, 2026 (RN_LOOK5, lib/look5.ts): who can introduce the member, the best one large
 * with the note ready, the next ones as cards, then what opens more companies. Warm2.tsx keeps the data, the order, the map, the
 * sheets and every other view; this file only draws its first page, from the one answer that page already asks for.
 */
import type { ReactNode } from "react";
import { needSay, noteLines, waySay } from "@/lib/look5/paths";
import { coSay, factOf, foundHead, knownLine, meetLine, plural, wayStep, type W2Card, type W2Home, type W2Meet, type W2Way, type W2Co } from "@/lib/paths/warm2Core";
import { LOCKED_WAYS_WHY } from "@/lib/paths/types";
import { BrandLogo } from "../../../ui/BrandLogo";
import { HistoryCards } from "../../history/History";
import { HowThis } from "../../HowThis";
import { startGoogle } from "../../network/googleStart";
import { useApp } from "../../shell/pages";
import { LockedWays } from "../Warm";
import { Ic } from "../icons";
import { RowMenu } from "../parts";
import { SourceLogo } from "../SourceLogo";
import { Face, Logo, Search } from "../warm2/bits";
import type { Nav } from "../warm2/Warm2";
import { Art5, Card5, Strip } from "./parts";

const TONES = ["peach", "sky", "lilac", "gold", "lime", "mint"];

/** A person with the company they lead to, and how the member knows them, with the logo of where they came from. */
function Pers({ way, co, s, nav }: { way: W2Way; co: W2Co; s: number; nav: Nav }) {
  const w = way.who;
  return (
    <button type="button" className="l5-per" onClick={() => nav.person(w.id)} aria-label={`See ${w.name}`}>
      <span className="l5-duo">
        <Face w={w} s={s} />
        <Logo co={co} s={s > 60 ? 36 : 28} />
      </span>
      <span className="l5-per-t">
        <b>{w.name}</b>
        {w.proof || w.marks?.length ? (
          <small>
            {w.proof}
            {w.marks?.length ? <SourceLogo marks={w.marks} /> : null}
          </small>
        ) : w.title ? (
          <small>{w.title}</small>
        ) : null}
      </span>
    </button>
  );
}

/** The step's button; what is done already is said, never asked again. */
function Go({ way, co, google, nav, className }: { way: W2Way; co: W2Co; google: boolean; nav: Nav; className: string }) {
  const step = wayStep(way, google);
  if (!step)
    return (
      <button type="button" className={className} onClick={() => nav.co(co.id)}>
        See options
      </button>
    );
  return step.still ? (
    <p className="l5-still" role="status">
      <Ic n="check" />
      {step.label}
    </p>
  ) : (
    <button type="button" className={className} data-w2-step={step.kind} onClick={() => nav.act(way, co)}>
      {step.label}
    </button>
  );
}

function Hero({ card, google, nav, note }: { card: W2Card & { way: W2Way }; google: boolean; nav: Nav; note: string }) {
  const c = useApp();
  const { way, co } = card;
  const lines = noteLines(note);
  return (
    <section className="l5-hero l5-path" data-hero={co.id} data-w2-co={co.id}>
      <div className="l5-say">
        <Pers way={way} co={co} s={80} nav={nav} />
        <h2>{waySay(way, co, google)}</h2>
        <div className="l5-acts">
          <Go way={way} co={co} google={google} nav={nav} className="l5-go" />
          <button type="button" className="l5-ln" onClick={() => c.openCompany(co.id)}>
            See the company
          </button>
        </div>
      </div>
      <Art5>
        <div className="l5-paper" data-note>
          <p className="l5-paper-h">
            <Face w={way.who} s={48} />
            <span>
              <b>{way.who.name}</b>
              {way.who.title || co.name ? <small>{[way.who.title, /^(works|decides) there$/.test(way.there) ? co.name : null].filter(Boolean).join(", ")}</small> : null}
            </span>
          </p>
          <div className="l5-paper-b">
            {lines.map((x, k) => (
              <p key={k}>{x}</p>
            ))}
          </div>
        </div>
      </Art5>
    </section>
  );
}

/** One way in, or a company nobody the member knows is at yet. */
export function PathCard({ card, tone, google, nav }: { card: W2Card; tone: string; google: boolean; nav: Nav }) {
  const c = useApp();
  const { co, way } = card;
  const need = needSay(co.need);
  return (
    <Card5 tone={tone} data-w2-co={co.id} data-zone={co.zone ?? ""}>
      <header>
        {way ? (
          <Pers way={way} co={co} s={56} nav={nav} />
        ) : (
          <button type="button" className="l5-co" onClick={() => c.openCompany(co.id)} aria-label={`See ${coSay(co)}`}>
            <Logo co={co} s={48} />
            <b>{co.name ?? "Locked company"}</b>
          </button>
        )}
        <RowMenu
          label={`More for ${co.name ?? "this company"}`}
          title={co.name ?? "Locked company"}
          className="l5-dots"
          items={[
            { icon: "eye", label: "See the company", onClick: () => c.openCompany(co.id) },
            { icon: "route", label: "See every way in", onClick: () => nav.co(co.id) },
            ...(way ? [{ icon: "user" as const, label: `See ${way.who.first}`, onClick: () => nav.person(way.who.id) }] : []),
          ]}
        />
      </header>
      <h3>{way ? waySay(way, co, google) : factOf(co)}</h3>
      {way && need ? <p>{need}</p> : !way && co.facts ? <p>{co.facts}</p> : null}
      {way ? (
        <Go way={way} co={co} google={google} nav={nav} className="l5-bt" />
      ) : (
        <button type="button" className="l5-bt" onClick={() => nav.co(co.id)}>
          {co.name ? "See options" : "See the company"}
        </button>
      )}
    </Card5>
  );
}
export const PathCards = ({ cards, google, nav, from = 0 }: { cards: W2Card[]; google: boolean; nav: Nav; from?: number }) => (
  <div className="l5-gr" data-cards={cards.length}>
    {cards.map((x, k) => (
      <PathCard key={x.co.id} card={x} tone={TONES[(k + from) % TONES.length]} google={google} nav={nav} />
    ))}
  </div>
);

function MeetCard({ m, tone, bare, nav }: { m: W2Meet; tone: string; bare: boolean; nav: Nav }) {
  const c = useApp();
  return (
    <Card5 tone={tone} data-w2-meet={m.why}>
      <header>
        <button type="button" className="l5-per" onClick={() => nav.person(m.who.id)} aria-label={`See ${m.who.name}`}>
          <Face w={m.who} s={56} />
          <span className="l5-per-t">
            <b>{m.who.name}</b>
            {m.who.title ? <small>{m.who.title}</small> : null}
          </span>
        </button>
      </header>
      <h3>{bare && m.why !== "now" ? `${m.who.first} knows ${plural(m.n, "company that fits", "companies that fit")} you.` : meetLine(m)}</h3>
      <div className="l5-two">
        <button type="button" className="l5-bt" onClick={() => nav.job({ kind: "connect", who: m.who, help: m.help })}>
          Connect
        </button>
        {m.why === "none" ? (
          <button type="button" className="l5-bt soft" onClick={() => nav.person(m.who.id)}>
            See who
          </button>
        ) : (
          <button type="button" className="l5-bt soft" onClick={() => c.openCompany(m.co.id)}>
            See company
          </button>
        )}
      </div>
    </Card5>
  );
}
export const MeetCards = ({ list, nav, bare = false }: { list: W2Meet[]; nav: Nav; bare?: boolean }) => (
  <div className="l5-gr">
    {list.map((m, k) => (
      <MeetCard key={m.who.id} m={m} tone={TONES[k % TONES.length]} bare={bare} nav={nav} />
    ))}
  </div>
);

/** What a connected source looks like, drawn with made-up people and marked as an example. */
function Example() {
  const p = [["PR", 33, 40, "#a53a5c"], ["TA", 66, 38, "#1b6ab0"], ["DW", 34, 64, "#4a35c8"], ["RO", 67, 62, "#1d6a7a"]] as const;
  const at = [[17, 28, "#7a9a1f"], [82, 25, "#4a35c8"], [20, 79, "#128a5f"], [84, 76, "#0b6f93"]] as const;
  return (
    <div className="l5-ex" role="img" aria-label="An example: you, the people you know, and the companies they lead to">
      <span className="l5-ex-l">Example</span>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {p.map(([k, x, y], i) => (
          <path key={k} d={`M50 51 L${x} ${y} L${at[i][0]} ${at[i][1]}`} />
        ))}
      </svg>
      <i className="you" style={{ left: "50%", top: "51%" }}>
        You
      </i>
      {p.map(([k, x, y, bg]) => (
        <i key={k} style={{ left: `${x}%`, top: `${y}%`, background: bg }}>
          {k}
        </i>
      ))}
      {at.map(([x, y, bg]) => (
        <i key={bg} className="co" style={{ left: `${x}%`, top: `${y}%`, background: bg }}>
          <Ic n="building" />
        </i>
      ))}
    </div>
  );
}

function Connect({ h, onLinkedin }: { h: W2Home; onLinkedin: () => void }) {
  const { has } = h;
  const g = has.canGoogle && !has.google;
  return (
    <section className="l5-hero l5-path" data-hero="connect" data-w2-src={has.signedOut ? "signedout" : "none"}>
      <div className="l5-say">
        <h2>{has.signedOut ? "Sign in again to see everyone you know." : h.fits ? `See who you know at the ${plural(h.fits, "company that fits", "companies that fit")} you.` : "See who can introduce you."}</h2>
        <div className="l5-acts">
          {has.signedOut || g ? (
            <button type="button" className="l5-go" onClick={() => startGoogle()}>
              <BrandLogo brand="google" size={20} named />
              {has.signedOut ? "Reconnect Google" : "Connect Google"}
            </button>
          ) : null}
          {!has.linkedin && !has.signedOut ? (
            <button type="button" className={g ? "l5-go dark" : "l5-go"} onClick={onLinkedin}>
              <BrandLogo brand="linkedin" size={20} named />
              Add LinkedIn
            </button>
          ) : null}
        </div>
      </div>
      <Art5>
        <Example />
      </Art5>
    </section>
  );
}

/** The one source still missing, as a card. Both added: no card. */
function SourceCard({ h, onLinkedin }: { h: W2Home; onLinkedin: () => void }) {
  const google = !h.has.google && h.has.canGoogle && !h.has.signedOut && !h.has.reading;
  if (!google && h.has.linkedin) return null;
  const name = google ? "Google" : "LinkedIn";
  return (
    <Card5 tone="mint" data-w2-src={google ? "google" : "linkedin"}>
      <span className="l5-tile">
        <BrandLogo brand={google ? "google" : "linkedin"} size={28} named />
      </span>
      <h3>{`See who you know from ${name}.`}</h3>
      <button type="button" className="l5-bt" onClick={google ? () => startGoogle() : onLinkedin}>
        {google ? "Connect Google" : "Add LinkedIn"}
      </button>
    </Card5>
  );
}

export interface Paths5Props {
  h: W2Home;
  nav: Nav;
  map: boolean;
  setMap: (on: boolean) => void;
  /** The map, when it is what the page shows. */
  theMap: ReactNode;
  title: string | null;
  line: string | null;
  /** The note a tap on the button would open for this way in. */
  note: (way: W2Way, co: W2Co) => string;
  onLinkedin: () => void;
  onFound: () => void;
  /** "Go deeper": the member's own Claude or ChatGPT. */
  deeper: ReactNode;
}
export function Paths5({ h, nav, map, setMap, theMap, title, line, note, onLinkedin, onFound, deeper }: Paths5Props) {
  const { me } = useApp();
  const { has } = h;
  const google = has.google;
  const bare = !has.google && !has.linkedin && !has.csv && !has.signedOut && !has.reading;
  const cards = h.lead === "now" ? h.cards : h.leadCards;
  const n = h.lead === "now" ? h.now : (h.rows.find((x) => x.k === h.lead)?.n ?? 0);
  // The first one there is something to do with, in the order they come; one that waits for an answer never leads.
  const best = cards.find((x): x is W2Card & { way: W2Way } => !!x.way && !!wayStep(x.way, google) && !wayStep(x.way, google)!.still) ?? null;
  const rest = cards.filter((x) => x !== best).slice(0, best ? 3 : 6);
  const ask = bare || has.signedOut || (!best && !has.reading && ((!has.google && has.canGoogle) || !has.linkedin));
  const src = !ask && !has.reading ? <SourceCard h={h} onLinkedin={onLinkedin} /> : null;
  const hasSrc = !!src && ((!has.google && has.canGoogle) || !has.linkedin);
  const meets = h.meet.slice(0, hasSrc ? 2 : 3);
  // Hiring now and nobody the member knows is there: the one line of the page before anything is connected.
  const hiring = bare ? h.rows.find((x) => x.k === "find" && x.line === "Hiring now") : undefined;
  const PILL: Partial<Record<W2Home["rows"][number]["k"], string>> = { find: "No warm path yet" };
  const rows = h.rows.filter((x) => x.title && x !== hiring && !(x.k === "meet" && x.n <= meets.length));
  const shown = rest.length + (best ? 1 : 0);
  return (
    <>
      <header className="l5-ph">
        <h1 tabIndex={-1}>{title ?? "Who can introduce you"}</h1>
        <div className="l5-ph-r">
          <Search onPerson={nav.person} onCo={nav.co} onNobody={nav.nobody} />
          {cards.length ? (
            <div className="l5-face" role="group" aria-label="How to see them">
              <button type="button" className={map ? "" : "on"} aria-pressed={!map} onClick={() => setMap(false)}>
                List
              </button>
              <button type="button" className={map ? "on" : ""} aria-pressed={map} onClick={() => setMap(true)}>
                Map
              </button>
            </div>
          ) : null}
        </div>
      </header>
      {line ? <p className="l5-sub">{line}</p> : null}
      {has.reading ? (
        <div className="l5-bar mint" aria-live="polite" data-w2-src="reading">
          <b>Merlin is reading your Google contacts.</b>
        </div>
      ) : null}
      {theMap ?? (
        <>
          {ask && !(best && !has.signedOut) ? <Connect h={h} onLinkedin={onLinkedin} /> : null}
          {best && !has.signedOut ? <Hero card={best} google={google} nav={nav} note={note(best.way, best.co)} /> : null}
        </>
      )}
      {!theMap && (rest.length || (has.signedOut && best)) ? (
        <section className="l5-more" data-more-people>
          <div className="l5-hd">
            <h2 className="l5-h2">{h.lead === "find" ? "They have a need now" : best && !has.signedOut ? "More people to ask" : rest.length && rest.every((x) => !x.co.name) ? "Companies to unlock" : "People to ask"}</h2>
            {n > shown ? (
              <button type="button" className="l5-ln" onClick={() => nav.list(h.lead as Parameters<Nav["list"]>[0])}>
                {`See all ${plural(n, "company", "companies")}`}
              </button>
            ) : null}
          </div>
          <PathCards cards={has.signedOut && best ? [best, ...rest] : rest} google={google} nav={nav} />
        </section>
      ) : null}
      {meets.length || h.found || hasSrc || deeper || h.lockedIds.length ? (
        <section className="l5-more" data-reach>
          <h2 className="l5-h2">{bare && meets.length ? "These fractionals already know some of them" : "Reach more companies"}</h2>
          <div className="l5-gr">
            {h.found ? (
              <Card5 tone="peach" data-w2-found={String(h.found)}>
                <span className="l5-tile">{h.foundBy ? <BrandLogo brand={h.foundBy} size={28} named /> : <Ic n="user" />}</span>
                <h3>{foundHead(h.found, h.foundBy)}</h3>
                <button type="button" className="l5-bt" onClick={onFound}>
                  Check them
                </button>
              </Card5>
            ) : null}
            {meets.map((m, k) => (
              <MeetCard key={m.who.id} m={m} tone={(bare ? ["peach", "sky", "lilac"] : ["gold", "lime", "sky"])[k]} bare={bare} nav={nav} />
            ))}
            {src}
            {h.lockedIds.length ? (
              <Card5 tone="rose" data-w2-locked={String(h.locked)}>
                <h3>{`${plural(h.locked, "more company has", "more companies have")} a way in.`}</h3>
                <LockedWays ids={h.lockedIds} n={h.locked} lime={false} brief />
                {!me.proOpens && !me.openAll ? <HowThis>{LOCKED_WAYS_WHY}</HowThis> : null}
              </Card5>
            ) : null}
            {deeper}
          </div>
        </section>
      ) : null}
      <HistoryCards />
      {hiring ? (
        <Strip k="hiring" button="See them" onClick={() => nav.list("find")}>
          {hiring.n >= h.fits ? `${plural(hiring.n, "company", "companies")} that fit you are hiring now.` : `${hiring.n.toLocaleString("en-US")} of the ${h.fits.toLocaleString("en-US")} companies ${hiring.n === 1 ? "is" : "are"} hiring now.`}
        </Strip>
      ) : null}
      {rows.length || !bare ? (
        <div className="l5-pills" data-more-ways>
          {rows.map((x) => (
            <button key={x.k} type="button" data-w2-row={x.k} onClick={() => (x.k === "moved" && x.who ? nav.person(x.who) : nav.list(x.k))}>
              {PILL[x.k] ?? x.title}
              {x.k === "moved" ? null : <em>{x.n > 999 ? "999+" : x.n}</em>}
            </button>
          ))}
          {!bare ? (
            <button type="button" data-w2-all onClick={nav.all}>
              Every company that fits you
            </button>
          ) : null}
        </div>
      ) : null}
      <HowThis>
        {bare ? "Merlin matches the people you know to the companies that fit you. Nothing is sent until you send it." : `${knownLine(h) ?? "Merlin matches the people you know to the companies that fit you."} Nothing is sent until you send it.`}
      </HowThis>
    </>
  );
}
