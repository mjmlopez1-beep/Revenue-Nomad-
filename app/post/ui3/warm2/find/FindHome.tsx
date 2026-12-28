"use client";

/**
 * Warm Paths with "Find who I know" (RN_FINDWHO), in the look of Dec 28, 2026. One page in four states, whichever the server says
 * (lib/paths/findwho.ts fwState):
 *   start     the button: Merlin looks through the member's own Google account
 *   looking   how many people each part has so far, while it reads
 *   results   who is there, ticked and unticked (Results.tsx). Nobody counts until Keep.
 *   after     what it opened: the numbers with what they were before, every way in, and Look again
 * Everything Warm Paths did stays a tap away: search under People, the map, and More ways to look under the table.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { FW_PAGE, reachHead, type FwNow, type FwPart, type FwPeople, type FwState, type FwWays } from "@/lib/paths/findwhoCore";
import { plural, wayStep, type W2Co, type W2Home, type W2Way } from "@/lib/paths/warm2Core";
import { LOCKED_WAYS_WHY } from "@/lib/paths/types";
import { BrandLogo } from "../../../../ui/BrandLogo";
import { useToast } from "../../../../ui/shared";
import { warmNow } from "../../../growStore";
import { HowThis } from "../../../HowThis";
import { GooglePolicyLink, startGoogle, useGoogleSaid } from "../../../network/Network";
import { NOTICE_WORDS, takeNotice, type GoogleNotice } from "../../../network/useNetwork";
import onDemand from "../../../onDemand";
import { useApp } from "../../../shell/pages";
import { Failed } from "../../../states";
import { LockedWays } from "../../Warm";
import { Av, Wait } from "../../parts";
import { Logo, Search } from "../bits";
import { staleW2, useW2, w2Post } from "../data";
import { AskSheet2, FoundCard } from "../Deeper";
import { MapView } from "../Map2";
import type { Nav } from "../Warm2";
import { More, usePages } from "./pages";
import { Results } from "./Results";
import "../../work/pipeline/bi/bi.css";
import "../../work/community/new/community3.css";
import "./find.css";

const ImportPicker = onDemand((loading) => dynamic(() => import("../../ImportPicker").then((m) => m.ImportPicker), { ssr: false, loading }));

const Page = ({ children, phase }: { children: ReactNode; phase: string }) => (
  <div className="pn bi cx3 fw" data-fw={phase}>
    <div className="bi-page">{children}</div>
  </div>
);
export const FwHead = ({ title, children }: { title: string; children?: ReactNode }) => (
  <header className="bi-hd">
    <div>
      <h1 tabIndex={-1}>{title}</h1>
    </div>
    {children ? <div className="bi-act">{children}</div> : null}
  </header>
);

/** "Write to Marcus", "Ask Joel", "Catch up with Lena": the step, always with who. Null when nothing is left to send. */
export function stepSay(way: W2Way): string | null {
  const s = wayStep(way);
  if (!s || s.still) return null;
  if (s.label.includes(way.who.first)) return s.label;
  return `${s.label}${s.label === "Say hello" ? " to" : " with"} ${way.who.first}`;
}

export function FindHome({ nav }: { nav: Nav }) {
  const c = useApp();
  const toast = useToast();
  const st = useW2<FwState>("fw");
  const nw = useW2<FwNow>("fwnow");
  const [li, setLi] = useState(false);
  const [notice, setNotice] = useState<GoogleNotice | null>(null);
  const [busy, setBusy] = useState(false);
  const said = useGoogleSaid();
  useEffect(() => {
    const n = takeNotice();
    if (n && n !== "connected" && n !== "gmail") setNotice(n);
  }, []);
  const phase = st.data?.phase;
  const reload = useRef(st.reload);
  reload.current = st.reload;
  useEffect(() => {
    if (phase !== "looking") return;
    const t = setInterval(() => reload.current(), 2500);
    return () => clearInterval(t);
  }, [phase]);
  // The look ended: everything it rests on is asked again.
  const was = useRef(phase);
  useEffect(() => {
    if (was.current === "looking" && phase && phase !== "looking") staleW2();
    was.current = phase;
  }, [phase]);
  const cos = nw.data?.now.cos;
  useEffect(() => void (cos !== undefined && warmNow.put(cos)), [cos]);

  const d = st.data;
  if (!d) return st.failed ? <Failed what="Your warm paths" line={st.failed} retry={st.reload} /> : <Wait big line="Finding your warm paths" shape="list" head="Warm Paths" />;
  if (d.phase === "results") return <Page phase="results"><Results nav={nav} /></Page>;

  const look = async () => {
    setNotice(null);
    // Connected already: one tap looks. Anything else is Google's own page first, the one Connect Google opens.
    if (d.google !== "connected") return startGoogle("findwho", said);
    setBusy(true);
    const r = await w2Post<{ ok: true }>({ op: "fwlook" });
    setBusy(false);
    if (!r.ok) toast(r.error, true);
    st.reload();
  };
  const n = nw.data;
  const head = n ? reachHead(n) : null;
  const err = notice ? NOTICE_WORDS[notice] : d.failed ? "Google didn't answer. Try again in a few minutes." : null;
  if (d.phase === "looking")
    return (
      <Page phase="looking">
        <FwHead title="Merlin is looking through your Google account." />
        <Looking parts={d.parts} />
        <Tables nav={nav} n={n} />
      </Page>
    );
  const after = d.phase === "after" && d.google === "connected";
  const top = after && n?.top?.way ? n.top : null;
  const topSay = top ? stepSay(top.way!) : null;
  return (
    <Page phase={d.phase}>
      {head ? (
        <FwHead title={head}>
          {after ? (
            <>
              <button type="button" className={`bi-btn${topSay ? "" : " lime"}`} disabled={busy} onClick={() => void look()}>
                Look again
              </button>
              {topSay ? (
                <button type="button" className="bi-btn lime" data-fw-top onClick={() => nav.act(top!.way!, top!.co)}>
                  {topSay}
                </button>
              ) : null}
            </>
          ) : (
            <button type="button" className="bi-btn" onClick={() => c.openAdd({ mode: "person" })}>
              Add a person
            </button>
          )}
        </FwHead>
      ) : nw.failed ? (
        <FwHead title="Your warm paths" />
      ) : (
        <FwHead title="Finding your warm paths" />
      )}
      {err ? (
        <p className="fw-err" role="alert">
          {err}
        </p>
      ) : null}
      {after ? n ? <Numbers n={n} /> : null : <ButtonCard g={d.google} busy={busy} onLook={() => void look()} onLinkedin={() => setLi(true)} />}
      <Tables nav={nav} n={n} />
      <Extras nav={nav} onLinkedin={() => setLi(true)} noLinkedin={d.google === "no"} />
      {li ? <ImportPicker start="linkedin" onClose={() => (setLi(false), staleW2())} backLabel="Back to Warm Paths" /> : null}
    </Page>
  );
}

/* ---------- 1: the button ---------- */

const SOURCES = [
  ["google-calendar", "People you met"],
  ["gmail", "People you emailed"],
  ["google", "People in your contacts"],
] as const;

function ButtonCard({ g, busy, onLook, onLinkedin }: { g: FwState["google"]; busy: boolean; onLook: () => void; onLinkedin: () => void }) {
  const out = g === "signedOut";
  return (
    <section className="bi-card fw-find" data-fw-find={g}>
      <div>
        <h2>{out ? "Sign in to Google again to see everyone you know." : "See who you already know at good companies."}</h2>
        {g === "no" ? null : (
          <ul>
            {SOURCES.map(([b, say]) => (
              <li key={b}>
                <BrandLogo brand={b} size={20} named />
                {say}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="fw-go">
        {g === "no" ? (
          <button type="button" className="bi-btn lime" onClick={onLinkedin}>
            <BrandLogo brand="linkedin" size={20} named />
            Add LinkedIn connections
          </button>
        ) : (
          <>
            <button type="button" className="bi-btn lime" disabled={busy} onClick={onLook}>
              <BrandLogo brand="google" size={20} named />
              {out ? "Reconnect Google" : "Find who I know"}
            </button>
            <HowThis>
              <p>Merlin reads who you met and who is in your contacts, never what was said. You pick who to keep, and nobody else counts.</p>
            </HowThis>
            <GooglePolicyLink />
          </>
        )}
      </div>
    </section>
  );
}

/* ---------- 2: looking ---------- */

const PART: Record<FwPart["k"], { brand: "google-calendar" | "google" | "gmail"; name: string; say: string; far: string }> = {
  calendar: { brand: "google-calendar", name: "Calendar", say: "people you met", far: "people you met" },
  contacts: { brand: "google", name: "Contacts", say: "people saved", far: "people so far" },
  gmail: { brand: "gmail", name: "Emailed", say: "people", far: "people so far" },
};
function Looking({ parts }: { parts: FwPart[] }) {
  // A part done is a part of the bar. The last bit is the matching, so it never stands full while Merlin still works.
  const pct = parts.length ? Math.round(((parts.filter((p) => p.done).length + 0.4) / (parts.length + 0.8)) * 100) : 6;
  const reading = parts.findIndex((p) => !p.done);
  return (
    <section className="bi-card fw-look">
      <div className="fw-bar" role="progressbar" aria-label="Looking through your Google account" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <i style={{ width: `${pct}%` }} />
      </div>
      <p>Usually a minute or two. You can keep working.</p>
      <ul>
        {parts.map((p, i) => {
          const x = PART[p.k];
          return (
            <li key={p.k} className="bi-card" data-fw-part={p.k}>
              <h2>
                <BrandLogo brand={x.brand} size={22} named />
                {x.name}
                <span className={`cx3-tag ${p.done ? "g" : i === reading ? "b" : ""}`}>{p.done ? "Done" : i === reading ? "Reading" : "Next"}</span>
              </h2>
              <b>{p.done || p.n ? p.n.toLocaleString("en-US") : "0"}</b>
              <small>{p.done ? x.say : x.far}</small>
            </li>
          );
        })}
      </ul>
      <span className="sr-only" role="status">
        {reading < 0 ? "Matching the people to companies" : parts.length ? `Reading ${PART[parts[reading].k].name}` : "Starting"}
      </span>
    </section>
  );
}

/* ---------- 4: the numbers ---------- */

function Numbers({ n }: { n: FwNow }) {
  const row = (label: string, now: number, before: number | undefined) => (
    <div>
      <small>{label}</small>
      <b>
        {now.toLocaleString("en-US")}
        {before !== undefined ? <i>{`${before.toLocaleString("en-US")} before`}</i> : null}
      </b>
    </div>
  );
  return (
    <section className="bi-card bi-k fw-k" aria-label="What you can reach">
      {row("People you know", n.now.people, n.before?.people)}
      {row("Companies you can reach", n.now.cos, n.before?.cos)}
      {row("Hiring now", n.now.hiring, n.before?.hiring)}
    </section>
  );
}

/* ---------- the tabs and their tables ---------- */

type Tab = "you" | "map" | "people";
/** Back from a company opened on a tab is that tab again. */
let lastTab: Tab = "you";

function Tables({ nav, n }: { nav: Nav; n: FwNow | null }) {
  const [tab, setTab0] = useState<Tab>(lastTab);
  const setTab = (t: Tab) => setTab0((lastTab = t));
  const people = n?.now.people ?? 0;
  const tabs: [Tab, string][] = [["you", "For you"], ["map", "Your map"], ["people", people ? `People ${people.toLocaleString("en-US")}` : "People"]];
  return (
    <section aria-label="Your ways in" className="fw-tables">
      <div className="bi-tabs">
        <div>
          {tabs.map(([k, say]) => (
            <button key={k} type="button" aria-current={tab === k ? "true" : undefined} onClick={() => setTab(k)}>
              {say}
            </button>
          ))}
        </div>
      </div>
      {tab === "you" ? <Ways nav={nav} /> : tab === "people" ? <People nav={nav} /> : (
        <div className="w2 fw-map">
          <MapView onPerson={nav.person} onCo={nav.co} onAll={() => setTab("you")} />
        </div>
      )}
    </section>
  );
}

const Bones = ({ rows = 4 }: { rows?: number }) => (
  <div aria-busy="true" className="cx3-wait bi-card">
    <span className="sr-only" role="status">
      Loading
    </span>
    {Array.from({ length: rows }, (_, k) => (
      <div key={k} aria-hidden>
        <span className="cx3-bone" style={{ width: 34, height: 34, borderRadius: 10 }} />
        <span className="cx3-bone" style={{ width: 150, height: 16 }} />
        <span className="cx3-bone" style={{ width: 90, height: 16, marginLeft: "auto" }} />
      </div>
    ))}
  </div>
);
export { Bones };

export const CoCell = ({ co, onOpen }: { co: Pick<W2Co, "id" | "name" | "site">; onOpen?: () => void }) => {
  const inside = (
    <>
      <Logo co={co} s={28} />
      <span>{co.name ?? "Locked company"}</span>
    </>
  );
  return onOpen ? (
    <button type="button" className="bi-who fw-co" onClick={onOpen}>
      {inside}
    </button>
  ) : (
    <span className="bi-who fw-co">{inside}</span>
  );
};

function Ways({ nav }: { nav: Nav }) {
  const r = usePages<FwWays>("fwways");
  if (!r.first) return r.failed ? <Failed what="Your ways in" line={r.failed} retry={r.reload} /> : <Bones />;
  const rows = r.pages.flatMap((p) => p.rows);
  if (!rows.length) return <p className="bi-card bi-pd bi-mute">No way into a company yet.</p>;
  return (
    <div className="bi-card bi-tab">
      <table className="fw-ways">
        <thead>
          <tr>
            <th scope="col">Company</th>
            <th scope="col">Your way in</th>
            <th scope="col">
              <span className="sr-only">What to do</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((x) => {
            const say = x.way ? stepSay(x.way) : null;
            return (
              <tr key={x.co.id} data-fw-way={x.co.id}>
                <td>
                  <CoCell co={x.co} onOpen={() => nav.co(x.co.id)} />
                </td>
                <td>{x.line}</td>
                <td className="r">
                  <button type="button" className="bi-lk" onClick={() => (say && x.way ? nav.act(x.way, x.co) : nav.co(x.co.id))}>
                    {say ?? (x.way ? wayStep(x.way)?.label ?? "See options" : "See options")}
                    {say ? null : <span className="sr-only">{` ${x.co.name ?? "at this company"}`}</span>}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <More left={r.first.n - r.next} onMore={r.more} busy={r.busy} />
    </div>
  );
}

function People({ nav }: { nav: Nav }) {
  const r = usePages<FwPeople>("fwpeople");
  const rows = r.pages.flatMap((p) => p.rows);
  return (
    <>
      <div className="w2 fw-search">
        <Search onPerson={nav.person} onCo={nav.co} onNobody={nav.nobody} />
      </div>
      {!r.first ? (
        r.failed ? <Failed what="Your people" line={r.failed} retry={r.reload} /> : <Bones rows={FW_PAGE} />
      ) : !rows.length ? (
        <p className="bi-card bi-pd bi-mute">Nobody is here yet.</p>
      ) : (
        <div className="bi-card bi-tab">
          <table className="fw-people">
            <thead>
              <tr>
                <th scope="col">Person</th>
                <th scope="col">Company</th>
                <th scope="col">How you know them</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td>
                    <button type="button" className="bi-who" onClick={() => nav.person(p.id)}>
                      <Av name={p.name} s={34} id={p.member} />
                      <span>
                        {p.name}
                        {p.title ? <small>{p.title}</small> : null}
                      </span>
                    </button>
                  </td>
                  <td>{p.co ?? ""}</td>
                  <td>{p.proof ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <More left={r.first.n - r.next} onMore={r.more} busy={r.busy} />
        </div>
      )}
    </>
  );
}

/* ---------- everything else Warm Paths has ---------- */

function Extras({ nav, onLinkedin, noLinkedin }: { nav: Nav; onLinkedin: () => void; noLinkedin: boolean }) {
  const { me } = useApp();
  const h = useW2<W2Home>("home").data;
  const [app, setApp] = useState<"claude" | "chatgpt" | null>(null);
  if (!h) return null;
  const rows = h.rows.filter((x) => x.title && x.k !== "keep");
  const apps = (["claude", "chatgpt"] as const).filter((a) => h.deeper?.[a]);
  const linkedin = !h.has.linkedin && !noLinkedin;
  return (
    <>
      {linkedin || apps.length ? (
        <div className="fw-add" role="group" aria-label="Add more people">
          <span>Add more people</span>
          {linkedin ? (
            <button type="button" className="bi-lk" onClick={onLinkedin}>
              <BrandLogo brand="linkedin" size={18} named />
              Add LinkedIn connections
            </button>
          ) : null}
          {apps.map((a) => (
            <button key={a} type="button" className="bi-lk" onClick={() => setApp(a)}>
              <BrandLogo brand={a} size={18} named />
              {a === "claude" ? "Ask Claude" : "Ask ChatGPT"}
            </button>
          ))}
        </div>
      ) : null}
      {h.found ? (
        <div className="w2 fw-old">
          <FoundCard n={h.found} />
        </div>
      ) : null}
      {h.lockedIds.length ? (
        <div className="w2 fw-old">
          <section className="m-panel m-panel-b w2-src wp-locked" aria-label="Warm paths at locked companies" data-w2-locked={h.locked}>
            <p className="w2-tab gold">Locked for now</p>
            <h2 className="m-h3">{`${plural(h.locked, "more company has", "more companies have")} a way in.`}</h2>
            <LockedWays ids={h.lockedIds} n={h.locked} lime={false} brief />
            {!me.proOpens && !me.openAll ? <HowThis>{LOCKED_WAYS_WHY}</HowThis> : null}
          </section>
        </div>
      ) : null}
      <section className="bi-card fw-more" aria-labelledby="fw-more-h">
        <h2 id="fw-more-h">More ways to look</h2>
        <ul>
          {rows.map((x) => (
            <li key={x.k}>
              <button type="button" data-w2-row={x.k} onClick={() => (x.k === "moved" && x.who ? nav.person(x.who) : nav.list(x.k))}>
                <b>{x.title}</b>
                {x.k === "moved" ? null : <span>{x.n.toLocaleString("en-US")}</span>}
              </button>
            </li>
          ))}
          <li>
            <button type="button" onClick={nav.all}>
              <b>Every company that fits you</b>
              <span>{h.fits.toLocaleString("en-US")}</span>
            </button>
          </li>
        </ul>
      </section>
      {app ? <AskSheet2 app={app} onClose={() => setApp(null)} /> : null}
    </>
  );
}
