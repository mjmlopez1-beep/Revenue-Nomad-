"use client";

/**
 * The new admin (owner, Dec 23, 2026, the approved design; RN_ADMIN3): Today, People, Journey, Growth, Data and Controls, in a frame
 * of its own over the app. Every number opens the people behind it, and every person opens their page, when they may be named
 * (lib/admin3.ts decides, on the server). What Merlin doesn't record is left out, never drawn empty.
 *
 *   Today      people who moved a deal, this week's counts, three people to talk to, what works and what doesn't.
 *   People     everyone, by stage; one person: where they are, the steps they took, what to do next.
 *   Product    what people find, try and use again, and where they get stuck (Steps3.tsx). Only once steps are on file.
 *   Journey    sign-up to paying, who came back, what the ones who stayed did, value reached.
 *   Growth     where people come from, invites, plans, who is close to paying, the Crystal Ball email.
 *   Data       is it fresh, what to clean, the jobs and how full it is (Data3.tsx).
 *   Controls   every tool and report the portal before had, as its own page (app/post/admin2 draws them).
 *
 * Where you are is the address's hash (#/people, #/p/<id>, #/n/<number>, #/c/<control>), so Back and a copied link work.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Admin3, DoneKey, Person, PersonPage, SignKind, SignSpan } from "@/lib/admin3";
import type { PortalReport } from "@/lib/adminPortal";
import { FEATURES, problemWords, type Product } from "@/lib/steps/words";
import type { AdminStats, View } from "@/lib/tableTypes";
import { Avatar } from "../../ui/Avatar";
import { MonthlyInviteCard, ScheduledCard } from "../admin2/MonthlyInvite";
import { OLD_PARTS, OldCards, healthy, type MakeSlots, type SlotKey, type Slots } from "../admin2/Portal";
import { Ic, type IconName } from "../ui3/icons";
import { MarkIcon } from "../ui3/illustrations";
import { AppsCard, InvitedCard, LinksCard, balanced, type Card } from "./Has3";
import { PersonVisits, ProblemPage, ProductPage, StuckCard, TimeCard, UsesCard, VisitPage, stepsTaken, useVisits } from "./Steps3";
import { day, nyWall, when } from "@/lib/nyTime";
import { goTo, useHash } from "./place";
import { Data, Reported } from "./Data3";
import { NotCompanies } from "./Odd3";
import { Builders, PagesReported } from "./Pages3";
import { DONE_WORDS, SIGN_WORDS, SPAN_WORDS, STAGES, nextFor } from "./words";
import "./admin3.css";

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
export const firstOf = (name: string) => name.split(/\s+/)[0] || name;
const people = (n: number) => (n === 1 ? "person" : "people");

/* ---------- small parts ---------- */

export const Face = ({ p, s = 40 }: { p: Pick<Person, "id" | "pic">; s?: number }) => <Avatar name="" id={p.id} pic={{ n: p.pic }} s={s} label="" className="a3-av" />;
export function Faces({ list, n = list.length, max = 4, s = 32 }: { list: Person[]; /** Everyone counted, named here or not: the faces and the number after them make it. */ n?: number; max?: number; s?: number }) {
  if (!list.length) return null;
  const more = n - Math.min(list.length, max);
  return (
    <span className="a3-faces" aria-hidden="true">
      {list.slice(0, max).map((p) => (
        <Face key={p.id} p={p} s={s} />
      ))}
      {more > 0 ? (
        <span className="a3-av a3-more" style={{ "--s": `${s}px` } as React.CSSProperties}>{`+${more}`}</span>
      ) : null}
    </span>
  );
}
export const Tab = ({ tone = "", children }: { tone?: "" | "gold" | "moss" | "rust"; children: ReactNode }) => <span className={`a3-tab${tone ? ` a3-${tone}` : ""}`}>{children}</span>;
export const Chev = () => <Ic n="right" className="a3-i a3-chev" />;
export const Head = ({ title, line }: { title: string; line?: string }) => (
  <header className="a3-ph">
    <h1>{title}</h1>
    {line ? <p className="a3-mut">{line}</p> : null}
  </header>
);
/** One line that opens what is under it, closed at first. */
export const Fold = ({ label, children }: { label: string; children: ReactNode }) => (
  <details className="a3-what">
    <summary>{label}</summary>
    {children}
  </details>
);
export const What = ({ children }: { children: ReactNode }) => (
  <Fold label="How this works">
    <p>{children}</p>
  </Fold>
);
/** A stage: five pips when their pipeline may be read, three (New, Set up, Paying) when it may not. */
function StageMark({ p }: { p: Person }) {
  const steps = p.open ? [0, 1, 2, 3, 4] : [0, 1, 4];
  return (
    <span className="a3-stg">
      <span className="a3-pips" aria-hidden="true">
        {steps.map((i) => (
          <i key={i} className={i <= p.stage ? "a3-on" : ""} />
        ))}
      </span>
      {STAGES[p.stage]}
    </span>
  );
}
export function PersonRow({ p, line, now, right }: { p: Person; line?: string; now: number; right?: ReactNode }) {
  return (
    <li>
      <a className="a3-row" href={`#/p/${p.id}`} data-a3-person={p.id}>
        <Face p={p} s={44} />
        <span className="a3-g">
          <b>{p.name}</b>
          <span className="a3-mut">
            {line ?? p.line}
            {!line && p.role ? <span className="a3-role">{` · ${p.role}`}</span> : null}
          </span>
        </span>
        {right !== undefined ? (
          right
        ) : (
          <span className="a3-rr">
            <span className="a3-ls">{when(p.seen, now)}</span>
            <StageMark p={p} />
          </span>
        )}
        <Chev />
      </a>
    </li>
  );
}
/** A line with a number. It opens its people when they may be named; else it is the number alone. */
function NumRow({ k, icon, title, sub, a }: { k: string; icon: IconName; title: string; sub?: string; a: Admin3 }) {
  const c = a.counts[k];
  return <Line href={c?.who?.length ? `#/n/${k}` : undefined} icon={icon} title={title} sub={sub} n={c?.n ?? 0} />;
}
export function Line({ href, icon, mark, title, sub, n }: { href?: string; icon?: IconName; /** In the icon's place: a tool's real logo. */ mark?: ReactNode; title: string; sub?: string; n?: ReactNode }) {
  const inner = (
    <>
      {icon || mark ? (
        <span className="a3-ib2">
          {mark ?? <Ic n={icon!} className="a3-i" />}
        </span>
      ) : null}
      <span className="a3-g">
        <b>{title}</b>
        {sub ? <span className="a3-mut">{sub}</span> : null}
      </span>
      {n !== undefined ? <span className="a3-num">{n}</span> : null}
      {href ? <Chev /> : null}
    </>
  );
  return (
    <li>
      {href ? (
        <a className="a3-row" href={href}>
          {inner}
        </a>
      ) : (
        <div className="a3-row a3-flat">{inner}</div>
      )}
    </li>
  );
}
function Write({ p, className = "a3-btn a3-p" }: { p: Pick<PersonPage, "name" | "email">; className?: string }) {
  if (!p.email) return null;
  return (
    <a className={className} href={`mailto:${p.email}`}>
      <Ic n="mail" className="a3-i" />
      {`Write to ${firstOf(p.name)}`}
    </a>
  );
}
/** A bar row of a ladder. */
export function Bar({ label, n, of, href, unit = "" }: { label: string; n: number; of: number; href?: string; unit?: string }) {
  const inner = (
    <>
      <span className="a3-fl">{label}</span>
      <span className="a3-fb">
        <i className={n ? "" : "a3-z"} style={{ width: `${of ? Math.min(100, (n / of) * 100) : 0}%` }} />
      </span>
      <b className="a3-num">{`${n.toLocaleString("en-US")}${unit}`}</b>
    </>
  );
  return href ? (
    <a className="a3-fr" href={href}>
      {inner}
    </a>
  ) : (
    <div className="a3-fr a3-flat">{inner}</div>
  );
}

/* ---------- the numbers that open their people ---------- */

const NUMBERS: Record<string, { title: string; what: string }> = {
  new: { title: "Joined this week", what: "Signed up since Monday." },
  here: { title: "Visited this week", what: "Last visit was Monday or later." },
  quiet: { title: "No visit in two weeks", what: "Joined over two weeks ago, and no visit since." },
  talk: { title: "Worth talking to", what: "Just joined, out of credits, a trial ending, or gone quiet." },
  wall: { title: "Ran out of credits", what: "Reached 0 credits at an unlock, and on Free now." },
  nothing: { title: "Signed up, opened nothing", what: "Has never opened a company." },
  invited: { title: "Joined from an invite this week", what: "Signed up from a member's invite since Monday." },
  ready: { title: "Close to paying", what: "Out of credits on Free, or a trial that ends within 3 days." },
  paying: { title: "Paying", what: "A live paid plan." },
  trial: { title: "On a trial", what: "A trial that has not ended." },
  free: { title: "On Free", what: "No trial and no paid plan." },
  paused: { title: "Paused", what: "A plan on pause." },
  st0: { title: "Joined", what: "Signed up, or on the first member list with at least one visit." },
  st1: { title: "Finished set-up", what: "Finished set-up." },
  st2: { title: "Saved a first company", what: "Put a first company in their pipeline." },
  st3: { title: "Made it a habit", what: "Moved a deal in 3 of the last 4 weeks." },
  st4: { title: "Paying", what: "A live paid plan." },
};
const SIGN_WHAT: Record<SignKind, string> = {
  standard: "Started the free trial from the normal sign-up page or an invite.",
  founding: "Took the founding member offer.",
  beta: "Joined through the beta link.",
  none: "Merlin kept nothing about how they signed up.",
};
function numberOf(k: string, a: Admin3): { title: string; what: string } | null {
  if (NUMBERS[k]) return NUMBERS[k];
  if (k === "moved") return { title: "Moved a deal this week", what: "Moved a deal on in their pipeline since Monday." };
  if (k.startsWith("did:")) return { title: DONE_WORDS[k.slice(4) as DoneKey] ?? "A step", what: "Everyone who took this step, at any time." };
  if (k.startsWith("src:")) return { title: a.sources.find((x) => x.key === k)?.label ?? "Where they came from", what: "How each person first reached the sign-up page." };
  const [how, kind, span] = k.split(":") as [string, SignKind, SignSpan];
  if (how === "sign" && SIGN_WORDS[kind] && SPAN_WORDS[span]) return { title: `${SIGN_WORDS[kind]}${span === "all" ? "" : `, ${SPAN_WORDS[span].toLowerCase()}`}`, what: SIGN_WHAT[kind] };
  if (how === "paid" && SIGN_WORDS[kind]) return { title: `${SIGN_WORDS[kind]}, paying now`, what: `${SIGN_WHAT[kind]} A live paid plan.` };
  if (k.startsWith("by:")) return { title: `Invited by ${a.inviters.find((x) => `by:${x.id}` === k)?.name ?? "a member"}`, what: "Joined from this person's invite." };
  return null;
}
const whoOf = (k: string, a: Admin3, by: Map<string, Person>) => (a.counts[k]?.who ?? []).map((id) => by.get(id)).filter((p): p is Person => !!p);

type C = { a: Admin3; by: Map<string, Person>; now: number; view: View; stats: AdminStats; up: boolean };

/* ---------- Today ---------- */

const TONE: Record<string, { tag: string; tone: "" | "gold" | "rust" }> = {
  trialEnding: { tag: "Trial ending", tone: "gold" },
  wall: { tag: "Out of credits", tone: "gold" },
  openedQuiet: { tag: "Gone quiet", tone: "rust" },
  proQuiet: { tag: "Paying, and quiet", tone: "rust" },
  nothingOpened: { tag: "Not started", tone: "rust" },
  new: { tag: "New", tone: "" },
};
/** Three to talk to: one of each kind first, in this order. */
function three(list: Person[]): Person[] {
  const order = ["trialEnding", "wall", "proQuiet", "new", "openedQuiet", "nothingOpened"];
  const firsts = order.map((k) => list.find((p) => p.talk!.kind === k)).filter((p): p is Person => !!p);
  return [...firsts, ...list.filter((p) => !firsts.includes(p))].slice(0, 3);
}
const waitingOn = (x: AdminStats) => {
  return (x.pendingSeats?.length ?? 0) + (x.names?.claims.length ?? 0) + (x.names?.forget?.length ?? 0);
};
/** What is wrong with Merlin now, a sentence each. Empty when all is well (healthy, in admin2/Portal). */
export function wrongWith(x: AdminStats, answers: boolean): string[] {
  if (healthy(x, answers)) return [];
  const failed = x.errors?.now.errors ?? 0;
  const full = x.storage?.warn ? x.storage.volume : null;
  return [
    ...(answers ? [] : ["Merlin isn't answering."]),
    ...(failed ? [`Merlin failed to answer ${plural(failed, "time", "times")} in the last 5 minutes.`] : []),
    ...(full ? [`Merlin's disk is ${Math.round(full.usedPct)}% full.`] : []),
  ];
}
function Today({ a, by, now, view, stats, up: answers }: C) {
  const wrong = wrongWith(stats, answers);
  const up = !wrong.length;
  const w = a.week;
  const moved = w.moved[w.moved.length - 1]?.n ?? 0;
  const top = Math.max(1, ...w.moved.map((x) => x.n));
  const talk = whoOf("talk", a, by);
  const movers = whoOf("moved", a, by);
  const tile = (label: string, n: number, k: string | null, before: number | null) => {
    const who = k ? whoOf(k, a, by) : [];
    const d = before === null ? null : n - before;
    const inner = (
      <>
        <span className="a3-lbl">{label}</span>
        <span className="a3-nf0">
          <b className="a3-big">{n.toLocaleString("en-US")}</b>
          <Faces list={who} max={2} />
        </span>
        {d === null ? null : (
          <span className={`a3-up${d > 0 ? "" : " a3-no"}`}>
            {d > 0 ? <Ic n="trend" className="a3-i" /> : null}
            {d > 0 ? `Up ${d}` : d < 0 ? `Down ${-d}` : "Same as last week"}
          </span>
        )}
      </>
    );
    return who.length ? (
      <a className="a3-tile" href={`#/n/${k}`}>
        {inner}
      </a>
    ) : (
      <div className="a3-tile">{inner}</div>
    );
  };
  const h = new Date(nyWall(now)).getUTCHours();
  const waits = waitingOn(stats);
  return (
    <>
      <Head title={`Good ${h < 12 ? "morning" : h < 18 ? "afternoon" : "evening"}, ${firstOf(view.me?.name ?? "")}.`} line={new Date(nyWall(now)).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })} />
      <section className="a3-hero" data-a3-hero>
        <div>
          <span className="a3-big a3-xl">{moved.toLocaleString("en-US")}</span>
          <h2>{moved === 1 ? "person moved a deal this week." : "people moved a deal this week."}</h2>
          {movers.length ? (
            <a className="a3-movers" href="#/n/moved" aria-label="Who moved a deal this week">
              <Faces list={movers} n={moved} max={6} s={40} />
            </a>
          ) : null}
        </div>
        <div className="a3-bars" role="img" aria-label={`People who moved a deal, by week: ${w.moved.map((x) => x.n).join(", ")}`}>
          {w.moved.map((x, i) => (
            <span key={x.week}>
              <em>{x.n}</em>
              <i style={{ height: `${Math.max(2, (x.n / top) * 99)}px` }} className={i === w.moved.length - 1 ? "a3-on" : ""} />
              <small>{i === w.moved.length - 1 ? "Now" : day(x.week)}</small>
            </span>
          ))}
        </div>
      </section>
      <div className="a3-sh">
        <h2>This week</h2>
        <span className="a3-mut">Compared with last week, same days</span>
      </div>
      <section className="a3-tiles a3-t3">
        {tile("New", a.counts.new.n, "new", w.newBefore)}
        {tile("Saved a first company", w.first, null, w.firstBefore)}
        {tile("Visited", a.counts.here.n, "here", null)}
      </section>
      {talk.length ? (
        <>
          <div className="a3-sh">
            <h2>{talk.length < 3 ? "Worth talking to" : "Talk to these three"}</h2>
            <a className="a3-more" href="#/n/talk">{`All ${talk.length}`}</a>
          </div>
          <section className="a3-c3">
            {three(talk).map((p) => {
              const t = TONE[p.talk!.kind];
              return (
                <article key={p.id} className="a3-card a3-talk" data-a3-talk={p.talk!.kind}>
                  <Tab tone={t.tone}>{t.tag}</Tab>
                  <div className="a3-who">
                    <Face p={p} s={56} />
                    <div>
                      <b>{p.name}</b>
                      <span className="a3-mut">{p.role}</span>
                    </div>
                  </div>
                  <h2>{`${p.talk!.why}.`}</h2>
                  <p className="a3-mut">{`Last visit: ${when(p.seen, now).toLowerCase().replace(/^([a-z]{3}) (\d)/, (_, m: string, d: string) => `${m[0].toUpperCase()}${m.slice(1)} ${d}`)}`}</p>
                  <div className="a3-acts">
                    <a className="a3-btn a3-p" href={`#/p/${p.id}`}>
                      Open story
                    </a>
                  </div>
                </article>
              );
            })}
          </section>
        </>
      ) : null}
      <section className="a3-c2">
        <div className="a3-card">
          <Tab tone="moss">Working</Tab>
          <ul className="a3-list">
            <NumRow a={a} k="invited" icon="team" title="Joined from an invite this week" />
            <NumRow a={a} k="paying" icon="star" title="Paying now" />
            {stats.radar?.clicks7 ? <Line icon="mail" title="Clicks from the Crystal Ball email" sub="Last 7 days" n={stats.radar.clicks7} href="#/c/ball" /> : null}
          </ul>
        </div>
        <div className="a3-card">
          <Tab tone="rust">Not working</Tab>
          <ul className="a3-list">
            <NumRow a={a} k="nothing" icon="flag" title="Signed up, opened nothing" />
            <NumRow a={a} k="wall" icon="coin" title="Ran out of credits" />
            <NumRow a={a} k="quiet" icon="moon" title="No visit in two weeks" />
          </ul>
        </div>
      </section>
      <a className="a3-row a3-strip" href={up ? "#/controls" : "#/c/health"} data-a3-strip>
        <Ic n={up ? "check2" : "info"} className="a3-i" />
        <span className="a3-g">
          <b>{[wrong.length > 1 ? `${wrong.length} things in Merlin need a look.` : wrong[0] ?? "Merlin is running.", waits ? `${plural(waits, "request waits", "requests wait")} on you.` : up ? "Nothing waits on you." : ""].join(" ").trim()}</b>
        </span>
        <Chev />
      </a>
    </>
  );
}

/* ---------- People ---------- */

const PAGE = 100;
function People({ a, now, seg, setSeg, q, setQ, focus }: C & { seg: string; setSeg: (s: string) => void; q: string; setQ: (s: string) => void; focus: boolean }) {
  const [more, setMore] = useState(PAGE);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focus) input.current?.focus();
  }, [focus]);
  const quiet = useMemo(() => new Set(a.counts.quiet.who ?? []), [a]);
  const segs: [string, string, (p: Person) => boolean][] = [
    ["all", "Everyone", () => true],
    ["talk", "Worth talking to", (p) => !!p.talk],
    ...STAGES.map((s, i): [string, string, (p: Person) => boolean] => [`s${i}`, s, (p) => p.stage === i]).filter((x) => (x[0] !== "s2" && x[0] !== "s3") || a.allOpen),
    ["quiet", "No visit in two weeks", (p) => quiet.has(p.id)],
  ];
  const on = segs.find((x) => x[0] === seg) ?? segs[0];
  const find = q.trim().toLowerCase();
  const list = a.people.filter((p) => on[2](p) && (!find || `${p.name} ${p.role}`.toLowerCase().includes(find)));
  return (
    <>
      <Head title={`${plural(a.people.length, "person", "people")}.`} />
      <div className="a3-card a3-pad0">
        <label className="a3-find">
          <Ic n="search" className="a3-i" />
          <input ref={input} value={q} onChange={(e) => (setQ(e.target.value), setMore(PAGE))} placeholder="Name or role" aria-label="Find a person" data-a3-find />
        </label>
        <div className="a3-chips" role="group" aria-label="Show">
          {segs.map((x) => (
            <button key={x[0]} type="button" aria-pressed={x[0] === on[0]} onClick={() => (setSeg(x[0]), setMore(PAGE))} data-a3-seg={x[0]}>
              {x[1]} <b>{a.people.filter(x[2]).length}</b>
            </button>
          ))}
        </div>
        <div className="a3-cols" aria-hidden="true">
          <span>Person</span>
          <span className="a3-ls">Last visit</span>
          <span className="a3-stg">Stage</span>
        </div>
        {list.length ? (
          <ul className="a3-list a3-people">
            {list.slice(0, more).map((p) => (
              <PersonRow key={p.id} p={p} now={now} line={seg === "talk" && p.talk ? p.talk.why : undefined} />
            ))}
          </ul>
        ) : (
          <p className="a3-none">{find ? `No one matches “${q.trim()}”.` : "No one has joined yet."}</p>
        )}
        {list.length > more ? (
          <div className="a3-acts">
            <button type="button" className="a3-btn" onClick={() => setMore(more + PAGE)}>{`Show ${Math.min(PAGE, list.length - more)} more`}</button>
          </div>
        ) : null}
      </div>
      <What>
        {`Test and team accounts are left out: ${a.hidden} now. `}
        A member&apos;s pipeline, network and notes show by name only once Merlin may record their steps. Until then their stage says New, Set up or Paying.
      </What>
    </>
  );
}
function NumberPage({ k, a, by, now }: C & { k: string }) {
  const n = numberOf(k, a);
  const who = whoOf(k, a, by);
  if (!n) return <Head title="That number is gone." />;
  const all = Math.max(a.counts[k]?.n ?? 0, who.length);
  return (
    <>
      <Head title={`${n.title}.`} />
      <div className="a3-card a3-pad0">
        <div className="a3-cnt">
          <b className="a3-big">{all}</b>
          <span>{people(all)}</span>
          {all > who.length ? <span className="a3-mut">{`${who.length} shown by name`}</span> : null}
        </div>
        {who.length ? (
          <ul className="a3-list a3-people">
            {who.map((p) => (
              <PersonRow key={p.id} p={p} now={now} line={(k === "talk" || k === "ready" || k === "wall") && p.talk ? p.talk.why : undefined} />
            ))}
          </ul>
        ) : (
          <p className="a3-none">No one yet.</p>
        )}
      </div>
      <What>{`${n.what}${all > who.length ? " The others stay a number until Merlin may show their steps by name." : ""}`}</What>
    </>
  );
}

/* ---------- one person ---------- */

export const asked = async <T,>(url: string): Promise<T> => {
  const r = await fetch(url, { headers: { accept: "application/json" } }).catch(() => null);
  const j = (await r?.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!r?.ok || !j) throw new Error(j?.error ?? "Admin didn't load. Check your connection and refresh the page.");
  return j;
};
const mins = (n: number): [string, string] => (n < 90 ? [`${n} min`, "to opening a first company"] : n < 2880 ? [`${Math.round(n / 60)} hours`, "to opening a first company"] : [`${Math.round(n / 1440)} days`, "to opening a first company"]);
function PersonP({ id, now, steps, by }: { id: string; now: number; steps: boolean; by: Map<string, Person> }) {
  const [p, setP] = useState<PersonPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setP(null);
    setError(null);
    asked<{ person: PersonPage }>(`/api/admin/people?id=${encodeURIComponent(id)}`).then((j) => live && setP(j.person), (e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [id]);
  // Asked only for someone whose steps may be seen: anyone else's page is what it was.
  const visits = useVisits(steps && p?.open ? p.id : null);
  if (error) return <Head title="This page didn't open." line={error} />;
  if (!p) return <p className="a3-mut" role="status">Loading this person</p>;
  const f = firstOf(p.name);
  const t = p.talk ? TONE[p.talk.kind] : p.stage === 4 ? { tag: "Paying", tone: "moss" as const } : { tag: "On the way", tone: "moss" as const };
  const track = p.open ? [0, 1, 2, 3, 4] : [0, 1, 4];
  const facts: [string, string][] = [...(p.firstOpen !== null ? [mins(p.firstOpen)] : []), [p.credits.now.toLocaleString("en-US"), `credits now, ${p.credits.spent.toLocaleString("en-US")} spent`], ...(p.facts ? [[p.facts.toLocaleString("en-US"), p.facts === 1 ? "fact added" : "facts added"] as [string, string]] : []), ...(p.dealsMoved !== null ? [[String(p.dealsMoved), "steps in the pipeline"] as [string, string]] : [])];
  const taken = stepsTaken(p, visits.list);
  const step = (k: DoneKey, at: string | null, yes: boolean, off = false) => (
    <li key={k} className={yes ? "a3-y" : ""}>
      <Ic n={yes ? "check" : "dots"} className="a3-i" />
      <span>{DONE_WORDS[k]}</span>
      <span className="a3-mut">{[at ? day(at) : "", off ? "removed since" : ""].filter(Boolean).join(", ")}</span>
    </li>
  );
  const card = (k: Card) => (k === "uses" ? <UsesCard key={k} visits={visits.list} now={now} /> : k === "apps" ? <AppsCard key={k} apps={p.apps} /> : k === "links" ? <LinksCard key={k} p={p} by={by} now={now} /> : <InvitedCard key={k} p={p} by={by} now={now} />);
  // Someone whose steps may not show yet has little to say: their steps go under their credits, so both columns end together.
  const stepsCard = (
    <article className="a3-card">
      <Tab tone="moss">Steps taken</Tab>
      {taken.done.length ? <ul className="a3-done">{taken.done.map((d) => step(d.key, d.at, true, d.off))}</ul> : <p>{`${f} has only signed up so far.`}</p>}
      {taken.todo.length ? (
        <details className="a3-what">
          <summary>{`${plural(taken.todo.length, "step")} not taken`}</summary>
          <ul className="a3-done">{taken.todo.map((k) => step(k, null, false))}</ul>
        </details>
      ) : null}
      {p.open ? null : <What>{`${f}'s apps, connections, time in Merlin, pipeline, network and notes stay out of this list until Merlin may record their steps.`}</What>}
    </article>
  );
  const { left, right } = balanced(p, taken.done.length, facts.length, visits.list, now);
  return (
    <>
      <section className="a3-pcard" data-a3-page={p.id}>
        <div className="a3-ptop">
          <Face p={p} s={88} />
          <div className="a3-g">
            <h1>{p.name}</h1>
            <p className="a3-mut">{p.role}</p>
          </div>
          <div className="a3-pbw">
            <div className="a3-pbtn">
              <Write p={p} />
              <a className="a3-btn" href={`#/account/${p.id}`}>
                <Ic n="sliders" className="a3-i" />
                Account
              </a>
            </div>
            {p.email ? <p className="a3-mut">Opens a draft in your email. Nothing is sent.</p> : null}
          </div>
        </div>
        <dl className="a3-meta">
          <div>
            <dt>Joined</dt>
            <dd>{p.joined ? when(p.joined, now) : "First member list"}</dd>
          </div>
          <div>
            <dt>Plan</dt>
            <dd>{p.trialEnds ? `Trial, ends ${day(p.trialEnds)}` : p.plan}</dd>
          </div>
          {p.joined ? (
            <div>
              <dt>Came from</dt>
              <dd>{p.by ? <a href={`#/p/${p.by.id}`}>{`Invite from ${p.by.name}`}</a> : p.src}</dd>
            </div>
          ) : null}
          <div>
            <dt>Signed up as</dt>
            <dd>{SIGN_WORDS[p.kind]}</dd>
          </div>
          <div>
            <dt>Last visit</dt>
            <dd>{when(visits.list?.[0]?.from ?? p.seen, now)}</dd>
          </div>
        </dl>
        <ol className="a3-track" style={{ gridTemplateColumns: `repeat(${track.length}, 1fr)` }} aria-label={`Stage: ${STAGES[p.stage]}`}>
          {track.map((i) => (
            <li key={i} className={i < p.stage ? "a3-on" : i === p.stage ? "a3-on a3-at" : ""}>
              <i />
              <span>{STAGES[i]}</span>
            </li>
          ))}
        </ol>
      </section>
      <section className="a3-c21 a3-even">
        <div className="a3-stack">
          <article className="a3-card a3-story">
            <Tab tone={t.tone}>{t.tag}</Tab>
            <h2 className="a3-h2">{p.talk ? `${p.talk.why}.` : `Last step: ${p.line.charAt(0).toLowerCase()}${p.line.slice(1)}.`}</h2>
            <div className="a3-next">
              <span className="a3-mut">Next step for you</span>
              <b>{nextFor(p.talk?.kind ?? null, p.stage, f)}</b>
            </div>
          </article>
          {p.open ? stepsCard : null}
          {left.map(card)}
        </div>
        <div className="a3-stack">
          <article className="a3-card a3-facts">
            {facts.map((x) => (
              <div key={x[1]}>
                <b className="a3-big">{x[0]}</b>
                <span className="a3-mut">{x[1]}</span>
              </div>
            ))}
          </article>
          {p.open ? null : stepsCard}
          <TimeCard time={visits.time} />
          <StuckCard id={p.id} visits={visits.list} now={now} />
          {right.map(card)}
        </div>
      </section>
      <PersonVisits id={p.id} visits={visits.list} error={visits.error} now={now} />
    </>
  );
}

/* ---------- Journey ---------- */

/** Some steps may be shown by name and some not: what the totals leave out. */
const HELD = "Names show for people whose steps Merlin may show. When only a few others are left, they are left out of the total too.";

function Journey({ a }: C) {
  const c = [0, 1, 2, 3, 4].map((i) => a.counts[`st${i}`]);
  const widest = Math.max(1, ...a.cohorts.map((x) => x.here.length));
  const best = a.stayed?.did[0];
  const ladder: DoneKey[] = ["save", "warm", "note", "reply", "meeting", "proposal", "won"];
  return (
    <>
      <Head title={`${plural(c[2].n, "person", "people")} saved a first company.`} line="Everyone on Merlin now." />
      <article className="a3-card" data-a3-funnel>
        <Tab tone="moss">Sign-up to paying</Tab>
        <ol className="a3-fun">
          {c.map((x, i) => (
            <li key={i}>
              <Bar label={["Joined", "Finished set-up", "Saved a first company", "Habit", "Paying"][i]} n={x.n} of={c[0].n} href={x.who?.length ? `#/n/st${i}` : undefined} />
            </li>
          ))}
        </ol>
        <What>
          Saved a first company: put one in their pipeline. Habit: moved a deal in 3 of the last 4 weeks.
          {a.allOpen && a.someOpen ? null : a.someOpen ? ` ${HELD}` : " Both are totals, with no names, until Merlin may record members' steps."}
        </What>
      </article>
      {a.cohorts.length ? (
        <article className="a3-card" data-a3-cohorts>
          <Tab tone="moss">Who came back</Tab>
          <h2>{`${plural(a.cohorts.reduce((n, x) => n + x.here[x.here.length - 1], 0), "recent member", "recent members")} visited this week.`}</h2>
          <div className="a3-coh">
            <div className="a3-cr a3-ch">
              <span>Joined</span>
              {Array.from({ length: widest }, (_, i) => (
                <span key={i} data-w={`Wk ${i + 1}`}>{`Week ${i + 1}`}</span>
              ))}
            </div>
            {a.cohorts.map((x) => (
              <div className="a3-cr" key={x.week}>
                <span>{day(x.week)}</span>
                {x.here.map((n, i) => (
                  <span key={i} className="a3-cc" role="img" aria-label={`${n} of ${x.joined} visited in week ${i + 1}`}>
                    {x.joined <= 12 ? (
                      <span className="a3-dots" aria-hidden="true">
                        {Array.from({ length: x.joined }, (_, j) => (
                          <i key={j} className={j < n ? "a3-on" : ""} />
                        ))}
                      </span>
                    ) : (
                      <b>{`${n} of ${x.joined}`}</b>
                    )}
                  </span>
                ))}
              </div>
            ))}
          </div>
          <What>One dot is one person who joined that week. It stays filled up to the week of their last visit.</What>
        </article>
      ) : null}
      {a.stayed && best ? (
        <article className="a3-card" data-a3-stayed>
          <Tab tone="moss">People who stayed</Tab>
          <h2>{`${best.n} of ${a.stayed.of} ${DONE_WORDS[best.key].charAt(0).toLowerCase()}${DONE_WORDS[best.key].slice(1)}.`}</h2>
          <ol className="a3-fun a3-lad">
            {a.stayed.did.map((x) => (
              <li key={x.key}>
                <Bar label={DONE_WORDS[x.key]} n={x.n} of={a.stayed!.of} />
              </li>
            ))}
          </ol>
          <What>People who joined two or more weeks ago and visited this week. A count that could point to one person is left out.</What>
        </article>
      ) : null}
      <article className="a3-card" data-a3-value>
        <Tab tone="moss">Value reached</Tab>
        <h2>{`${plural(a.did.meeting, "person", "people")} booked a meeting.`}</h2>
        <ol className="a3-fun a3-lad">
          {ladder.map((k) => (
            <li key={k}>
              <Bar label={DONE_WORDS[k]} n={a.did[k]} of={a.people.length} href={a.counts[`did:${k}`]?.who?.length ? `#/n/did:${k}` : undefined} />
            </li>
          ))}
        </ol>
      </article>
    </>
  );
}

/* ---------- Growth ---------- */

/** How people signed up: each kind by week, month and in all, and how many of them pay now. Every number opens its people. */
function Signs({ a }: { a: Admin3 }) {
  const all = a.signs.reduce((t, s) => t + s.n.all, 0);
  const month = a.signs.reduce((t, s) => t + s.n.month, 0);
  const founding = a.signs.find((s) => s.kind === "founding");
  const num = (k: string, n: number, label: string) => (n ? <a className="a3-num" href={`#/n/${k}`} aria-label={`${label}: ${n}`}>{n.toLocaleString("en-US")}</a> : <span className="a3-num a3-mut">0</span>);
  const sum = (f: (s: Admin3["signs"][number]) => number) => <span className="a3-num">{a.signs.reduce((t, s) => t + f(s), 0).toLocaleString("en-US")}</span>;
  return (
    <article className="a3-card" data-a3-signs>
      <Tab tone="moss">How they signed up</Tab>
      <h2>{founding ? `${plural(founding.n.all, "person is a founding member", "people are founding members")}, ${founding.n.month} new this month.` : `${plural(month, "person", "people")} joined this month.`}</h2>
      <div className="a3-signs">
        <div className="a3-sr a3-sh0">
          <span />
          <span>Week</span>
          <span>Month</span>
          <span>All</span>
          <span>Pay now</span>
        </div>
        {a.signs.map((s) => (
          <div key={s.kind} className="a3-sr" data-a3-sign={s.kind}>
            <a href={`#/n/sign:${s.kind}:all`}>
              <b>{SIGN_WORDS[s.kind]}</b>
            </a>
            {num(`sign:${s.kind}:week`, s.n.week, `${SIGN_WORDS[s.kind]}, this week`)}
            {num(`sign:${s.kind}:month`, s.n.month, `${SIGN_WORDS[s.kind]}, this month`)}
            {num(`sign:${s.kind}:all`, s.n.all, `${SIGN_WORDS[s.kind]}, in all`)}
            {num(`paid:${s.kind}`, s.paying, `${SIGN_WORDS[s.kind]}, paying now`)}
          </div>
        ))}
        {all ? (
          <div className="a3-sr a3-st0" data-a3-sign="total">
            <span>Everyone</span>
            {sum((s) => s.n.week)}
            {sum((s) => s.n.month)}
            {sum((s) => s.n.all)}
            {sum((s) => s.paying)}
          </div>
        ) : null}
      </div>
      <What>Each person counts once. Someone who took the founding offer counts there, whichever link they came by. Not recorded means they have not finished set-up, where the trial starts, or were on the first member list.</What>
    </article>
  );
}
function Growth({ a, by, now, stats }: C) {
  const most = Math.max(1, ...a.sources.map((x) => x.n));
  const ready = whoOf("ready", a, by);
  const radar = stats.radar;
  const tile = (k: string, label: string) => {
    const who = whoOf(k, a, by);
    const inner = (
      <>
        <span className="a3-lbl">{label}</span>
        <b className="a3-big">{who.length}</b>
        <Faces list={who} max={2} />
      </>
    );
    return who.length ? (
      <a className="a3-tile" href={`#/n/${k}`}>
        {inner}
      </a>
    ) : (
      <div className="a3-tile">{inner}</div>
    );
  };
  return (
    <>
      <Head title={`${plural(a.invites.joined, "person", "people")} joined from an invite.`} />
      <section className="a3-c2">
      <article className="a3-card" data-a3-sources>
        <Tab tone="moss">Where people come from</Tab>
        <ol className="a3-fun a3-lad">
          {a.sources.map((s) => (
            <li key={s.key}>
              <Bar label={s.label} n={s.n} of={most} href={`#/n/${s.key}`} />
              {s.first !== null ? <p className="a3-withheld">{`${s.first} of them saved a first company`}</p> : null}
            </li>
          ))}
        </ol>
        <What>Merlin keeps the invite, the beta link and its tag, and Sent with Merlin. Who saved a first company shows for a group of 5 or more, and never when it would point to one person.</What>
      </article>
      <Signs a={a} />
      </section>
      <section className="a3-c2">
        <article className="a3-card">
          <Tab tone="moss">Invites</Tab>
          <h2>{`${plural(a.invites.joined, "person", "people")} joined from ${plural(a.invites.sent, "invite")}.`}</h2>
          <ul className="a3-list">
            {a.inviters.map((v) => {
              const p = by.get(v.id);
              return p ? <PersonRow key={v.id} p={p} now={now} line={`${plural(v.sent, "invite")} sent`} right={<span className="a3-num">{v.joined}</span>} /> : null;
            })}
          </ul>
          <div className="a3-acts">
            <a className="a3-btn" href="#/c/invites">
              Every invite
            </a>
          </div>
        </article>
        {radar ? (
          <article className="a3-card">
            <Tab tone="moss">Crystal Ball email</Tab>
            <h2>{`${plural(radar.clicks7, "click")} in the last 7 days.`}</h2>
            <ul className="a3-list">
              <Line icon="mail" title="Sent" n={radar.sent7} />
              <Line icon="eye" title="Opened" sub="Some apps hide opens" n={radar.opens7} />
              {a.pods !== null ? <Line icon="network" title="Pods with something new" n={a.pods} /> : null}
            </ul>
            <div className="a3-acts">
              <a className="a3-btn" href="#/c/ball">
                Every email
              </a>
            </div>
          </article>
        ) : null}
      </section>
      <div className="a3-sh">
        <h2>Plans</h2>
        <a className="a3-more" href="#/c/billing">
          All billing
        </a>
      </div>
      <section className="a3-tiles a3-t3">
        {tile("paying", "Paying")}
        {tile("trial", "On a trial")}
        {tile("free", "On Free")}
      </section>
      {ready.length ? (
        <article className="a3-card">
          <Tab tone="gold">Close to paying</Tab>
          <h2>{`${plural(ready.length, "person is", "people are")} out of credits or near a trial's end.`}</h2>
          <ul className="a3-list a3-people">
            {ready.slice(0, 5).map((p) => (
              <PersonRow key={p.id} p={p} now={now} line={p.talk?.why} />
            ))}
          </ul>
          {ready.length > 5 ? (
            <div className="a3-acts">
              <a className="a3-btn" href="#/n/ready">{`All ${ready.length}`}</a>
            </div>
          ) : null}
        </article>
      ) : null}
    </>
  );
}

/* ---------- Controls ---------- */

type Old = { view?: View; r: PortalReport | null; a: NonNullable<View["admin"]>; up: boolean; slots: Slots; open: (id: string) => void; /** What follows the control's name in the address. */ sub?: string };
const slot = (k: SlotKey) => ({ slots }: Old) => slots[k] ?? <p className="a3-mut">Nothing here now.</p>;
const noop = () => {};
const growth = (...only: string[]) => ({ r, a }: Old) => (r ? <OldCards only={only}><OLD_PARTS.Growth r={r} a={a} slots={{}} /></OldCards> : null);
export interface Control {
  key: string;
  icon: IconName;
  title: string;
  /** Said at the end of its row, when it has something to say. */
  now?: (o: Old) => string;
  draw: (o: Old) => ReactNode;
  /** Its page says its own headline. */
  bare?: boolean;
}
/** Every tool and report of the portal before, each on its own page. scripts/test-admin3.mts checks that none is left out. */
export const CONTROLS: { group: string; items: Control[] }[] = [
  {
    group: "Waiting on you",
    items: [
      { key: "requests", icon: "seat", title: "Seats, claims and names", now: ({ a }) => { const n = (a.pendingSeats?.length ?? 0) + (a.names?.claims.length ?? 0) + (a.names?.forget?.length ?? 0); return n ? `${n} waiting` : "None waiting"; }, draw: slot("data.requests") },
      { key: "accuracy", icon: "flag", title: "Facts reported wrong", now: ({ view }) => (view?.reported.length ? `${view.reported.length} waiting` : "None waiting"), draw: ({ view, slots }) => <>{view ? <Reported view={view} /> : null}{slots["data.accuracy"]}</> },
      { key: "pages", icon: "flag", title: "Public pages reported", draw: () => <PagesReported /> },
    ],
  },
  {
    group: "People",
    items: [
      { key: "tests", icon: "person", title: "Test accounts", now: ({ r }) => (r ? `${r.testCount} left out` : ""), draw: ({ r, open }) => (r ? <OldCards><OLD_PARTS.Members r={r} open={open} focus={null} slots={{}} go={() => goTo("c/newtest")} view="test" setView={noop} /></OldCards> : null) },
      { key: "newtest", icon: "plus", title: "New test member", draw: slot("tools.tests") },
      { key: "close", icon: "x", title: "Close an account", draw: slot("tools.close") },
      { key: "undo", icon: "loop", title: "Remove what someone added", draw: slot("members.adds") },
      { key: "accounts", icon: "team", title: "Every account, closed ones too", draw: slot("members.list") },
      { key: "waitlists", icon: "bookmark", title: "Waitlists", draw: growth("beta-waitlist") },
    ],
  },
  {
    group: "Emails",
    items: [
      { key: "starter", icon: "mail", title: "Starter and claim your seat emails", draw: slot("tools.starter") },
      { key: "scheduled", icon: "cal", title: "Scheduled emails", draw: ({ a }) => <OldCards><ScheduledCard Card={OLD_PARTS.Card} Rows={OLD_PARTS.Rows} counts={a.health?.scheduled ?? null} /><MonthlyInviteCard Card={OLD_PARTS.Card} Rows={OLD_PARTS.Rows} counts={a.health?.monthlyInvite ?? null} /></OldCards> },
      { key: "ball", icon: "orb", title: "Crystal Ball and weekly emails", draw: growth("radar", "digest") },
      { key: "slack", icon: "chat", title: "Alerts in Slack", draw: growth("slack") },
    ],
  },
  {
    group: "Data upkeep",
    items: [
      { key: "jobs", icon: "loop", title: "Automatic jobs", draw: slot("tools.jobs") },
      { key: "sources", icon: "brief", title: "Roles, leaders, filings and investors", draw: slot("data.jobs") },
      { key: "data", icon: "layers", title: "How full the data is", draw: ({ r, a }) => (r ? <OldCards><OLD_PARTS.DataQuality r={r} a={a} slots={{}} /></OldCards> : null) },
      { key: "notcompanies", icon: "building", title: "Rows that are not companies", draw: ({ sub }) => <NotCompanies sub={sub} /> },
      { key: "builders", icon: "layers", title: "Website builders members want", draw: () => <Builders />, bare: true },
    ],
  },
  {
    group: "Numbers",
    items: [
      { key: "billing", icon: "coin", title: "Billing and credits", draw: growth("billing", "after-trial", "paid-funnel", "spend", "trend-credits") },
      { key: "invites", icon: "send", title: "Every invite", draw: growth("invite-log") },
      { key: "growth", icon: "trend", title: "Every growth number", draw: ({ r, a, slots }) => (r ? <OldCards><OLD_PARTS.Growth r={r} a={a} slots={{ "growth.network": slots["growth.network"] }} /></OldCards> : null) },
    ],
  },
  {
    group: "System",
    items: [
      { key: "health", icon: "check2", title: "Merlin's health", now: ({ a, up }) => (healthy(a, up) ? "Running" : "Needs a look"), draw: ({ a, up, r }) => <OldCards><OLD_PARTS.SystemHealth a={a} up={up} early={r?.early} /></OldCards> },
      { key: "backup", icon: "vault", title: "Backup", draw: () => <OldCards only={["backup"]}><OLD_PARTS.Tools slots={{}} /></OldCards> },
    ],
  },
];
const controlOf = (k: string) => CONTROLS.flatMap((g) => g.items).find((x) => x.key === k) ?? null;
function Controls({ old }: { old: Old }) {
  return (
    <>
      <Head title="Controls." />
      <div className="a3-ctl">
        {CONTROLS.map((g) => (
          <section key={g.group} className="a3-card a3-pad0">
            <h2>{g.group}</h2>
            <ul className="a3-list">
              {g.items.map((x) => (
                <li key={x.key}>
                  <a className="a3-row" href={`#/c/${x.key}`} data-a3-control={x.key}>
                    <span className="a3-ib2">
                      <Ic n={x.icon} className="a3-i" />
                    </span>
                    <span className="a3-g">
                      <b>{x.title}</b>
                    </span>
                    {x.now ? <span className="a3-mut a3-st">{x.now(old)}</span> : null}
                    <Chev />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <a className="a3-more" href="#/old" data-a3-old>
        Open the old admin
      </a>
    </>
  );
}

/* ---------- the frame ---------- */

const TABS: { key: string; icon: IconName; label: string }[] = [
  { key: "today", icon: "sun", label: "Today" },
  { key: "people", icon: "person", label: "People" },
  { key: "journey", icon: "route", label: "Journey" },
  { key: "product", icon: "layers", label: "Product" },
  { key: "growth", icon: "sprout", label: "Growth" },
  { key: "data", icon: "loop", label: "Data" },
];
/** A tap on one of the admin's own links: a move inside it, never a new page load. */
const follow = (e: React.MouseEvent) => {
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const href = (e.target as Element).closest?.("a")?.getAttribute("href");
  if (!href?.startsWith("#/")) return;
  e.preventDefault();
  goTo(href.slice(2));
};

export function Portal3({ view, stats, slots: makeSlots, refresh }: { view: View; stats: AdminStats; slots: MakeSlots; refresh: () => Promise<void> }) {
  const h = useHash() || "today";
  const [page, arg = "", arg2 = ""] = h.split("/").map(decodeURIComponent);
  const [data, setData] = useState<{ all: Admin3; up: boolean; steps: string | null } | null>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [report, setReport] = useState<PortalReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seg, setSeg] = useState("all");
  const [q, setQ] = useState("");
  const [focus, setFocus] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // The tab the visit is under: a person or a number opened from Today goes back to Today.
  const trail = useRef<string[]>(["today"]);
  const top = page === "controls" || TABS.some((t) => t.key === page);
  if (top) trail.current = [h];
  else {
    const i = trail.current.indexOf(h);
    if (i >= 0) trail.current = trail.current.slice(0, i + 1);
    // One control after another: the last one, under Controls.
    else if (page === "c") trail.current = ["controls", h];
    else trail.current = [...trail.current, h];
  }
  const root = trail.current[0].split("/")[0];
  const shownTrail = trail.current.length > 4 ? [trail.current[0], ...trail.current.slice(-3)] : trail.current;
  const back = trail.current.length > 1 ? trail.current[trail.current.length - 2] : null;

  const load = useCallback(() => asked<{ all: Admin3; up: boolean; steps: string | null }>("/api/admin/people").then((j) => (setData(j), setError(null)), (e: Error) => setError(e.message)), []);
  useEffect(() => void load(), [load]);
  // Product is a page only once steps are on file: before that there is nothing it could say.
  const tabs = data?.steps ? TABS : TABS.filter((t) => t.key !== "product");
  // The old report, for the tools that read it: asked once Controls or Data is opened.
  const controls = page === "controls" || page === "c" || page === "account" || page === "data";
  useEffect(() => {
    if (controls && !report) void asked<{ report: PortalReport }>("/api/admin/portal").then((j) => setReport(j.report), (e: Error) => setError(e.message));
  }, [controls, report]);
  useEffect(() => {
    box.current?.scrollTo({ top: 0 });
    if (page !== "people") setFocus(false);
  }, [h, page]);
  useEffect(() => {
    // The app's own page behind the frame stays where it is.
    const was = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => void (document.documentElement.style.overflow = was);
  }, []);

  const by = useMemo(() => new Map((data?.all.people ?? []).map((p) => [p.id, p])), [data]);
  const open = useCallback((id: string) => goTo(`${by.has(id) ? "p" : "account"}/${id}`), [by]);
  const slots = useMemo(() => makeSlots(open, report?.flags), [makeSlots, open, report]);
  const old: Old = { view, r: report, a: stats, up: data?.up ?? true, slots, open, sub: page === "c" ? arg2 : "" };
  const nameOf = (x: string): string => {
    const [k, v = ""] = x.split("/").map(decodeURIComponent);
    if (k === "p") return by.get(v)?.name ?? "Person";
    if (k === "n") return (data && numberOf(v, data.all)?.title) || "Number";
    if (k === "c") return controlOf(v)?.title ?? "Controls";
    if (k === "account") return "Account";
    if (k === "v") return "Visit";
    if (k === "x") return problemWords(v).title;
    if (k === "f") return FEATURES.find((x) => x.key === v)?.title ?? "People";
    return k.charAt(0).toUpperCase() + k.slice(1);
  };

  let body: ReactNode = null;
  const c: C | null = data ? { a: data.all, by, now: Date.parse(data.all.at), view, stats, up: data.up } : null;
  const control = page === "c" ? controlOf(arg) : null;
  if (page === "data") body = <Data view={view} stats={stats} report={report} refresh={refresh} />;
  else if (page === "controls") body = <Controls old={old} />;
  else if (page === "c")
    body = control ? (
      <>
        {control.bare ? null : <Head title={`${control.title}.`} />}
        <div className="a3-old">{control.draw(old) ?? <p className="a3-mut">Loading</p>}</div>
      </>
    ) : (
      <Head title="That control is gone." />
    );
  else if (page === "account")
    body = (
      <div className="a3-old">
        <OldCards>
          <OLD_PARTS.MemberPage id={arg} back={() => window.history.back()} go={() => goTo("c/close")} at={Date.now()} />
        </OldCards>
      </div>
    );
  else if (!c) body = error ? <Head title="Admin didn't open." line={error} /> : <p className="a3-mut" role="status">Loading the numbers</p>;
  else if (page === "people") body = <People {...c} seg={seg} setSeg={setSeg} q={q} setQ={setQ} focus={focus} />;
  else if (page === "p") body = <PersonP id={arg} now={c.now} steps={!!data?.steps} by={c.by} />;
  else if (page === "v") body = <VisitPage pub={arg} visit={arg2} p={by.get(arg) ?? null} now={c.now} />;
  else if (page === "product" && data?.steps) body = <ProductPage by={by} product={product} set={setProduct} now={c.now} />;
  else if (page === "f" && data?.steps) body = <ProductPage by={by} product={product} set={setProduct} now={c.now} who={[arg, arg2]} />;
  else if (page === "x" && data?.steps) body = <ProblemPage k={arg} by={by} now={c.now} changed={() => setProduct(null)} />;
  else if (page === "n") body = <NumberPage {...c} k={arg} />;
  else if (page === "journey") body = <Journey {...c} />;
  else if (page === "growth") body = <Growth {...c} />;
  else body = <Today {...c} />;

  const item = (t: (typeof TABS)[number], cls: string) => (
    <a key={t.key} className={cls} href={`#/${t.key}`} aria-current={root === t.key ? "page" : undefined} data-a3-tab={t.key}>
      <Ic n={t.icon} className="a3-i" />
      <span>{t.label}</span>
    </a>
  );
  return (
    <div className="a3" ref={box} onClick={follow} data-admin3>
      <div className="a3-app">
        <nav className="a3-nav" aria-label="Admin">
          <a className="a3-brand" href="#/today" aria-label="Merlin admin, Today">
            <MarkIcon color="#f6f2e8" />
            <span className="a3-word">Merlin</span>
          </a>
          <div>{tabs.map((t) => item(t, "a3-ni"))}</div>
          <div className="a3-nf">
            <a className="a3-ni" href="#/controls" aria-current={root === "controls" ? "page" : undefined} data-a3-tab="controls">
              <Ic n="sliders" className="a3-i" />
              <span>Controls</span>
            </a>
            <a className="a3-ni" href="/" data-a3-leave>
              <Ic n="door" className="a3-i" />
              <span>Back to Merlin</span>
            </a>
          </div>
        </nav>
        <div className="a3-col">
          <header className="a3-top">
            {back ? null : (
              <a className="a3-pbrand" href="/" aria-label="Back to Merlin">
                <MarkIcon />
                <span className="a3-word">Merlin</span>
              </a>
            )}
            <div className="a3-crumbs">
              {back ? (
                <>
                  <a className="a3-back" href={`#/${back}`} aria-label={`Back to ${nameOf(back)}`}>
                    <Ic n="right" className="a3-i a3-flip" />
                    <span>{nameOf(back)}</span>
                  </a>
                  <span className="a3-path">
                    {shownTrail.map((x, i) =>
                      i === shownTrail.length - 1 ? (
                        <b key={x}>{nameOf(x)}</b>
                      ) : (
                        <span key={x} className="a3-crumb">
                          <a href={`#/${x}`}>{nameOf(x)}</a>
                          <Ic n="right" className="a3-i" />
                        </span>
                      ),
                    )}
                  </span>
                </>
              ) : null}
            </div>
            {page === "people" ? null : (
              <button type="button" className="a3-fb0" aria-label="Find a person" onClick={() => (setFocus(true), setSeg("all"), setQ(""), goTo("people"))}>
                <Ic n="search" className="a3-i" />
                <span>Find a person</span>
              </button>
            )}
            <a className="a3-gear" href="#/controls" aria-label="Controls">
              <Ic n="sliders" className="a3-i" />
            </a>
          </header>
          <main className="a3-main">{body}</main>
        </div>
        <nav className="a3-tabs" aria-label="Admin pages">
          {tabs.map((t) => item(t, ""))}
        </nav>
      </div>
    </div>
  );
}
/** For scripts/test-admin3.mts: each page drawn from its data, without the frame's fetch. */
export const PAGES3 = { Today, People, NumberPage, Journey, Growth, Controls };
