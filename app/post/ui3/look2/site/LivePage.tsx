"use client";

/**
 * The live page of the member's own website (RN_LOOK_SITE): each visit as it happens, the visits of each day by kind of page, companies
 * of their own to send it to, and where Merlin tells them. Nothing here is made up: every number is a visit that was counted.
 */
import { useEffect, useState, type ReactNode } from "react";
import { BrandLogo } from "../../../../ui/BrandLogo";
import { CompanyLogo, useToast } from "../../../../ui/shared";
import { Avatar } from "../../../../ui/Avatar";
import type { LookingView, VisitorPlace } from "@/lib/visitors/read";
import type { LiveView } from "@/lib/visitors/liveView";
import { NOTICE_COUNTS } from "@/lib/visitors/words";
import { copyText } from "../../../hooks";
import { openSettings } from "../../../settings/at";
import { takeLookSlack, useApp } from "../../../shell/pages";
import { Ic } from "../../icons";
import { ask } from "../../Looking";
import { Tick } from "../ExampleList";
import { dayWord } from "@/lib/visitors/words";
import { dayCount, lastWords, type Shown } from "../model";
import { EARLIER, PAGES, agoWords, chartTitle, colsOf, countedToday, dayTotal, heroWords, lookedAt, pageShort, quietBrowser, siteColor, whoWords } from "./model";
import { Globe } from "./pics";
import { SendTo } from "./SendTo";
import { useLive } from "./useLive";
import "./site.css";
import "./livelist.css";

const EVERY_MS = 4_000;

const Dawn = () => (
  <svg className="sl-dawn" viewBox="0 0 1100 200" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
    <rect width="1100" height="200" fill="#24503a" />
    <circle cx="728" cy="150" r="190" fill="#2f6349" />
    <circle cx="728" cy="150" r="128" fill="#3f7a5b" />
    <circle cx="728" cy="150" r="60" fill="#f2b63a" />
    <path d="M860 35q1.5 9.500 11 11q-9.500 1.500 -11 11q-1.500 -9.500 -11 -11q9.500 -1.500 11 -11Z" fill="#f2b63a" />
    <path d="M560 27q1 6 7 7q-6 1 -7 7q-1 -6 -7 -7q6 -1 7 -7Z" fill="#c9f24d" />
    <path d="M380 200c120-60 230-44 340-22s250 10 380-34v66H380Z" fill="#183f2e" />
    {[[583, 158, 1], [801, 150, 1.300], [832, 162, 0.900]].map(([x, y, k]) => (
      <path key={x} transform={`translate(${x} ${y}) scale(${k})`} d="M0 0 9 14H5L12 25H2V32H-2V25H-12L-5 14H-9Z" fill="#0f2b20" />
    ))}
  </svg>
);
export function LiveHero({ tab, h, p, more, children }: { tab: ReactNode; h: string; p?: string | null; /** A button that belongs to the line under the headline. */ more?: ReactNode; children?: ReactNode }) {
  return (
    <section className="sl-hero">
      <Dawn />
      <div>
        {tab}
        <h1 aria-live="polite">{h}</h1>
        {p ? <p>{p}</p> : null}
        {more}
      </div>
      {children}
    </section>
  );
}
export const HostTab = ({ host }: { host: string }) => (
  <span className="sl-tab dk">
    <Globe s={17} /> {host}
  </span>
);

/** The websites of theirs whose code Merlin has heard from, on the new page. */
export const liveSites = (view: LookingView): VisitorPlace[] => (view.look2?.site ? view.places.filter((p) => p.kind === "website" && !p.company && p.connected && p.on) : []);

/** The chart and the visits as they happen: on the live page, and over the companies once some looked. */
export function LiveTop({ sites, id, pick, v, failed, again, open }: { sites: readonly VisitorPlace[]; id: string; pick: (id: string) => void; v: LiveView | null; failed: boolean; again: () => void; /** A company in the visits, tapped: its card. */ open?: (key: string) => void }) {
  return (
    <>
      {sites.length > 1 ? (
        <div className="sl-sites" role="group" aria-label="Your websites">
          {sites.map((s) => (
            <button key={s.id} type="button" className="l2-chip" aria-pressed={s.id === id} onClick={() => pick(s.id)}>
              {s.website}
            </button>
          ))}
        </div>
      ) : null}
      <div className="sl-row" data-site-live>
        {v ? <Chart v={v} /> : <section className="sl-c sl-chart" aria-busy={!failed}><h2>{failed ? "Your visits didn't load." : "Loading your visits"}</h2>{failed ? <button type="button" className="m-btn m-btn-primary" onClick={again}>Try again</button> : null}</section>}
        <Feed v={v} open={open} />
      </div>
    </>
  );
}
function Chart({ v }: { v: LiveView }) {
  const cols = colsOf(v);
  const max = Math.max(6, ...cols.map(dayTotal));
  return (
    <section className="sl-c sl-chart" data-site-chart>
      <div className="sl-ch">
        <h2>{chartTitle(v)}</h2>
        <ul className="sl-key" aria-label="What the colors mean">
          {[...PAGES, ...(cols.some((c) => c.was) ? [{ key: "was", ...EARLIER }] : [])].map((p) => (
            <li key={p.key}>
              <i style={{ background: p.color }} aria-hidden />
              {p.name}
            </li>
          ))}
        </ul>
      </div>
      <ol className="sl-cols">
        {cols.map((c, i) => {
          const n = dayTotal(c);
          return (
            <li key={c.day} className={`${c.n ? "" : "soon"}${c.now ? " now" : ""}${i % 2 && !c.now ? " odd" : ""}`} aria-hidden={!c.n || undefined} title={c.n ? [...PAGES.flatMap((p, j) => (c.n![j] ? [`${p.name}: ${c.n![j]}`] : [])), ...(c.was ? [`${EARLIER.name}: ${c.was}`] : [])].join(", ") || undefined : undefined}>
              <div>
                {c.n ? <b>{n}</b> : <u />}
                {c.was ? <i style={{ height: `${(c.was / max) * 78}%`, background: EARLIER.color }} /> : null}
                {c.n ? n ? PAGES.map((p, j) => (c.n![j] ? <i key={p.key} style={{ height: `${(c.n![j] / max) * 78}%`, background: p.color }} /> : null)).reverse() : <i className="z" /> : null}
              </div>
              <em>{c.label}</em>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
const Person = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="8" r="3.500" />
    <path d="M5 20c1-4 4-6 7-6s6 2 7 6" />
  </svg>
);
/** Visits listed under the waiting row. */
const FEED = 4;
function Feed({ v, open }: { v: LiveView | null; open?: (key: string) => void }) {
  const c = useApp();
  const rows = (v?.rows ?? []).slice(0, FEED);
  const counted = v ? countedToday(v).slice(0, FEED - rows.length) : [];
  return (
    <section className="sl-c sl-feed" data-site-feed>
      <div className="sl-ch">
        <h2>Right now</h2>
        <span className="sl-live"><i aria-hidden /> Live</span>
      </div>
      <ul aria-live="polite">
        <li className="ghost">
          <span className="sl-who"><Person /></span>
          <div>
            <b>Waiting for your next visitor</b>
            {rows.length || counted.length ? null : <small>New visits show up here</small>}
          </div>
        </li>
        {rows.map((r, i) => (
          <li key={`${r.who}${r.name ?? ""}${r.page}${i}`} className={i === 0 && r.ago < 60 ? "new" : ""} data-who={r.who}>
            {r.who === "you" ? <Avatar className="m-av" name={c.me.name || "You"} id={c.me.id} pic={c.me.picture} s={38} label="" /> : r.name ? <CompanyLogo name={r.name} domain={r.website ?? null} seed={r.id} /> : r.who === "company" ? <span className="lk-lock" aria-hidden><Ic n="lock" /></span> : <span className="sl-who"><Person /></span>}
            <div>
              {open && r.key ? (
                <button type="button" className="sl-open" onClick={() => open(r.key!)}>
                  {whoWords(r)}
                </button>
              ) : (
                <b>{whoWords(r)}</b>
              )}
              <small>Looked at {lookedAt(r)}</small>
            </div>
            <em>{agoWords(r.ago)}</em>
          </li>
        ))}
        {counted.map((x) => (
          <li key={x.page} data-who="counted">
            <span className="sl-who"><Person /></span>
            <div>
              <b>{x.n === 1 ? "1 visit" : `${x.n} visits`}</b>
              <small>Looked at {lookedAt(x)}</small>
            </div>
            <em>Today</em>
          </li>
        ))}
      </ul>
    </section>
  );
}
/** One company that looked: the same row on every plan, with a lock and what it is in place of a logo and a name. */
export function LiveRowBtn({ x, name, today, on, logo, onClick }: { x: Shown; name: string; today: string; on: boolean; logo: ReactNode; onClick: () => void }) {
  const last = x.seen[0];
  return (
    <button type="button" className={`sl-co-row${on ? " on" : ""}`} aria-current={on || undefined} onClick={onClick} data-looking-row>
      {logo}
      <span className="sl-co-t">
        <b>{name}</b>
        <small>
          <i className={`l2-c ${last.place}`} style={last.place === "site" ? { background: siteColor(last.what) } : undefined} aria-hidden />
          {last.place === "site" ? pageShort(last.what) : lastWords(x)}
        </small>
      </span>
      {x.r?.fits ? (
        <span className="sl-fits">
          <Tick /> Fits you
        </span>
      ) : null}
      <time dateTime={last.day}>{dayWord(last.day, today)}</time>
      <span className="sl-n">{dayCount(x.n)}</span>
    </button>
  );
}
/** Where Merlin tells them, as it is now: never an ask for what is there already. */
export function Alerts({ view, set }: { view: LookingView; set: (v: LookingView) => void }) {
  const c = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const s = view.look2!.site!;
  const toast = useToast();
  useEffect(() => void (takeLookSlack() && toast("Slack didn't connect. Try again.", true)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const turn = async (k: "slack" | "email") => {
    setBusy(k);
    const r = await c.act({ type: "alerts.fixed", key: "looking", [k]: true, on: true }, { quiet: true });
    const now = r.ok ? await ask() : null;
    if (now?.view) set(now.view);
    setBusy(null);
  };
  if (s.slack.state === "on")
    return (
      <section className="sl-c sl-alerts on" data-site-alerts="on">
        <BrandLogo brand="slack" size={34} named />
        <h2>Slack is connected.</h2>
        <p>Merlin will message you when a company visits.</p>
        <button type="button" className="sl-q" onClick={() => openSettings(c.openPage, "notif", null, "notif-looking")}>
          Change alerts
        </button>
      </section>
    );
  return (
    <section className="sl-c sl-alerts" data-site-alerts={s.slack.state}>
      <h2>Find out when a company visits.</h2>
      <div className="sl-way">
        <BrandLogo brand="slack" size={30} named />
        <b>Slack</b>
        {s.slack.state === "off" ? (
          <button type="button" className="m-btn m-btn-primary" disabled={!!busy} aria-busy={busy === "slack"} onClick={() => void turn("slack")}>
            Turn on
          </button>
        ) : s.slack.can ? (
          <a className="m-btn m-btn-primary" href="/api/integrations/slack/start?from=look" aria-label="Connect Slack">
            Connect
          </a>
        ) : (
          <button type="button" className="m-btn m-btn-primary" aria-label="Connect Slack" onClick={() => openSettings(c.openPage, "conn", "slack")}>
            Connect
          </button>
        )}
      </div>
      <div className="sl-way">
        <Ic n="mail" />
        <b>
          Email
          <small>Every Monday</small>
        </b>
        {s.email ? (
          <span className="l2-on"><Tick /> On</span>
        ) : (
          <button type="button" className="m-btn m-btn-secondary m-btn-sm" disabled={!!busy} aria-busy={busy === "email"} aria-label="Turn on email" onClick={() => void turn("email")}>
            Turn on
          </button>
        )}
      </div>
    </section>
  );
}
/** One line, once, for a website whose privacy page has the older statement. */
export function Told({ site, set }: { site: VisitorPlace; set: (v: LookingView) => void }) {
  const toast = useToast();
  if (site.told !== false) return null;
  const done = () => void ask({ op: "told", id: site.id }).then((r) => (r.view ? set(r.view) : toast(r.error!, true)));
  return (
    <div className="sl-told" data-site-told>
      <p>Add “{NOTICE_COUNTS}” to your website&apos;s privacy page.</p>
      <button type="button" className="m-btn m-btn-secondary" onClick={() => void copyText(NOTICE_COUNTS).then((ok) => (toast(ok ? "The sentence is copied." : "The sentence didn't copy. Select it and copy it yourself.", !ok), ok && done()))}>
        Copy sentence
      </button>
      <button type="button" className="sl-q" onClick={done}>
        Not now
      </button>
    </div>
  );
}
/** The website read by itself while it is on screen. */
export function useSite(view: LookingView | null, gone: () => void) {
  const sites = view ? liveSites(view) : [];
  const [pick, setPick] = useState<string | null>(null);
  const site = sites.find((s) => s.id === pick) ?? sites[0] ?? null;
  return { sites, site, setPick, ...useLive(site?.id ?? null, EVERY_MS, gone) };
}
/** Before a company could be named: the whole page. */
export function LivePage({ view, set, live, find }: { view: LookingView; set: (v: LookingView) => void; live: ReturnType<typeof useSite>; find: () => void }) {
  const { site, v } = live;
  const [quiet] = useState(quietBrowser);
  const w = v ? heroWords(v, quiet) : { h: "Your website is live in Merlin.", p: null, go: "open" as const };
  return (
    <div className="sl-page" data-site-page>
      <LiveHero tab={v && v.days.length > 1 ? <HostTab host={site!.website!} /> : <span className="sl-tab"><Tick /> Verified</span>} h={w.h} p={w.p}>
        {w.go === "find" ? (
          <button type="button" className="m-btn m-btn-primary" onClick={find}>
            Find companies
          </button>
        ) : (
          <a className="m-btn m-btn-primary" href={`https://${site!.website}/`} target="_blank" rel="noopener noreferrer">
            Open my website
          </a>
        )}
      </LiveHero>
      <Told site={site!} set={set} />
      <LiveTop sites={live.sites} id={site!.id} pick={live.setPick} v={v} failed={live.failed} again={live.again} />
      <SendTo site={site!.website!} />
      <Alerts view={view} set={set} />
    </div>
  );
}
