"use client";

/**
 * Data (owner, Dec 23, 2026): is Merlin's data clean, fresh and still being read? Top to bottom:
 *
 *   fresh       open roles, people, funding and company facts: when each was last read, and what is new (lib/adminData.ts).
 *   to clean    what waits for an admin, each line opening the tool that settles it.
 *   jobs        what reads on its own: last run, next run, Run now (app/post/AdminJobs.tsx, its question before one that sends email).
 *   how full    the share of companies with each fact.
 *
 * Nothing here is new to an admin: the same numbers and tools are in Controls, each on its page. Only dates Merlin holds.
 */
import { useEffect, useState } from "react";
import type { FreshRow } from "@/lib/adminData";
import type { PortalReport } from "@/lib/adminPortal";
import { day, when as whenDay } from "@/lib/nyTime";
import type { JobRow } from "@/lib/schedule";
import type { AdminStats, View } from "@/lib/tableTypes";
import { HOW_WORDS, RULED_WORDS, type Ruled } from "@/lib/visitors/owner";
import type { NamedCompany, SelfCompany, SelfScore, VisitorDayCounts, VisitorScore } from "@/lib/visitors/store";
import { useToast } from "../../ui/shared";
import { copyText } from "../hooks";
import { RunAsk, SENDS, nextText, useJobs, when } from "../AdminJobs";
import { Review } from "../Credits";
import { Ic, type IconName } from "../ui3/icons";
import { SenderGone } from "./Pages3";
import { SellsTest } from "./SellsTest";
import { Fold, Bar, Head, Line, Tab, What } from "./Portal3";

const DAY = 86_400_000;
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** The most days between two runs of a job on its schedule, and one to spare. */
const LATE_AFTER: Record<JobRow["every"], number> = { daily: 2, "twice-weekly": 5, weekly: 8, off: Infinity };
/** What is wrong with a job, in a word. Null when nothing is. One that is switched off is not wrong. */
export function jobWrong(r: JobRow, now: number): "Failed" | "Late" | null {
  if (r.running) return null;
  if (r.runs?.length ? r.runs[0].failed : r.lastFailed) return "Failed";
  if (r.off || r.every === "off" || !r.lastAt) return null;
  return now - Date.parse(r.lastAt) > LATE_AFTER[r.every] * DAY ? "Late" : null;
}
/** The page's one fact. */
export function dataTitle(jobs: JobRow[] | null, failed: boolean, now: number): string {
  if (!jobs) return failed ? "The jobs didn't load." : "Data.";
  const wrong = jobs.filter((r) => jobWrong(r, now)).length;
  if (wrong) return `${plural(wrong, "job needs", "jobs need")} a look.`;
  return jobs.some((r) => !r.off && r.every !== "off") ? "Merlin's data is up to date." : "No job is switched on.";
}

const FRESH: Record<FreshRow["key"], { icon: IconName; title: string; was: string; to: string }> = {
  roles: { icon: "brief", title: "Open roles", was: "were", to: "sources" },
  people: { icon: "person", title: "People", was: "were", to: "sources" },
  funding: { icon: "coin", title: "Funding", was: "was", to: "sources" },
  facts: { icon: "building", title: "Company facts", was: "were", to: "data" },
};
function Fresh({ rows, now, opened7 }: { rows: FreshRow[]; now: number; opened7: number }) {
  const oldest = rows.reduce<FreshRow | null>((m, r) => (!r.read ? m : !m || r.read < m.read! ? r : m), null);
  const old = oldest ? Math.floor((now - Date.parse(oldest.read!)) / DAY) : 0;
  const never = rows.find((r) => !r.read);
  return (
    <article className="a3-card" data-a3-fresh>
      <Tab tone="moss">How fresh</Tab>
      <h2>{never ? `${FRESH[never.key].title} ${FRESH[never.key].was} never read.` : old > 8 ? `${FRESH[oldest!.key].title} ${FRESH[oldest!.key].was} last read ${old} days ago.` : `Merlin read all four ${whenDay(oldest!.read, now) === "Today" ? "today" : `since ${day(oldest!.read!)}`}.`}</h2>
      <ul className="a3-list">
        {rows.map((r) => {
          const n = r.added ?? opened7;
          const f = FRESH[r.key];
          const day = whenDay(r.read, now);
          return <Line key={r.key} href={`#/c/${f.to}`} icon={f.icon} title={f.title} sub={r.read ? `Last read ${/^(Today|Yesterday)$/.test(day) ? day.toLowerCase() : day}` : "Never read"} n={n ? `${n.toLocaleString("en-US")} new` : "None new"} />;
        })}
      </ul>
      <What>New means added in the last 7 days. For people, that is the people added to a record. A leader found on a company website keeps no first date, so none is counted as new.</What>
    </article>
  );
}

/** What waits for an admin, and the control that settles it. */
export const toClean = (view: Pick<View, "reported">, a: AdminStats): { key: string; icon: IconName; title: string; n: number; to: string }[] => [
  { key: "reported", icon: "flag", title: "Facts reported wrong", n: view.reported.length, to: "accuracy" },
  { key: "seats", icon: "seat", title: "Seats to confirm", n: a.pendingSeats?.length ?? 0, to: "requests" },
  { key: "claims", icon: "person", title: "Names someone says are theirs", n: a.names?.claims.length ?? 0, to: "requests" },
  { key: "forget", icon: "x", title: "Names to take off", n: a.names?.forget?.length ?? 0, to: "requests" },
];
function Clean({ view, stats }: { view: View; stats: AdminStats }) {
  const rows = toClean(view, stats);
  const n = rows.reduce((t, r) => t + r.n, 0);
  return (
    <article className="a3-card" data-a3-clean>
      <Tab tone={n ? "gold" : "moss"}>To clean</Tab>
      <h2>{n ? `${plural(n, "thing waits", "things wait")} for you.` : "Nothing waits for you."}</h2>
      <ul className="a3-list">
        {rows.map((r) => (
          <Line key={r.key} href={`#/c/${r.to}`} icon={r.icon} title={r.title} n={r.n} />
        ))}
      </ul>
    </article>
  );
}

function Job({ r, timerOn, busy, run }: { r: JobRow; timerOn: boolean; busy: boolean; run: () => void }) {
  const [ask, setAsk] = useState(false);
  const [open, setOpen] = useState(false);
  const now = Date.now();
  const [last, ...before] = r.runs ?? [];
  const at = last?.at ?? r.lastAt;
  const wrong = jobWrong(r, now);
  const off = !!r.off || r.every === "off";
  return (
    <li className="a3-job" data-a3-job={r.id}>
      <div className="a3-jn">
        {before.length ? (
          <button type="button" className="a3-jt" aria-expanded={open} aria-controls={`a3-runs-${r.id}`} onClick={() => setOpen(!open)}>
            {r.name}
            <Ic n="down" className="a3-i" />
          </button>
        ) : (
          <b>{r.name}</b>
        )}
        {wrong ? <Tab tone="rust">{wrong}</Tab> : null}
      </div>
      <div className="a3-jl">
        <span className="a3-mut">Last run</span>
        <span>{at ? when(at, now) : "Not yet"}</span>
      </div>
      {last ? <p className="a3-jo" data-a3-said>{last.said}</p> : null}
      <div className="a3-jx">
        <span className="a3-mut">Next run</span>
        <span>{off ? "Off" : nextText(r, timerOn, now)}</span>
      </div>
      <button type="button" className="a3-btn" disabled={busy || !r.canRun || ask} aria-busy={busy} aria-label={`Run ${r.name} now`} onClick={() => (SENDS[r.id] ? setAsk(true) : run())}>
        {r.running ? "Running" : "Run now"}
      </button>
      {ask ? (
        <RunAsk
          r={r}
          busy={busy}
          yes={() => {
            setAsk(false);
            run();
          }}
          no={() => setAsk(false)}
        />
      ) : null}
      {open && before.length ? (
        <ul className="a3-jr" id={`a3-runs-${r.id}`} aria-label={`${r.name}, runs before`}>
          {before.map((x) => (
            <li key={x.at}>
              <span className="a3-mut">{when(x.at, now)}</span>
              <span>{x.said}</span>
              {x.failed ? <Tab tone="rust">Failed</Tab> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}
export function Jobs({ jobs, timerOn, busy, run }: { jobs: JobRow[]; timerOn: boolean; busy: string | null; run: (r: JobRow) => void }) {
  const on = jobs.filter((r) => !r.off && r.every !== "off").length;
  return (
    <article className="a3-card" data-a3-jobs>
      <Tab tone={jobs.some((r) => jobWrong(r, Date.now())) ? "rust" : "moss"}>Jobs</Tab>
      <h2>{`${on} of ${plural(jobs.length, "job")} ${on === 1 ? "runs" : "run"} on ${on === 1 ? "its" : "their"} own.`}</h2>
      <ul className="a3-jobs">
        {jobs.map((r) => (
          <Job key={r.id} r={r} timerOn={timerOn} busy={busy === r.id} run={() => run(r)} />
        ))}
      </ul>
      <div className="a3-acts">
        <a className="a3-btn" href="#/c/jobs">
          Change the times
        </a>
      </div>
    </article>
  );
}

export function Full({ d }: { d: PortalReport["data"] }) {
  if (!d.companies) return null;
  const pct = (n: number) => Math.round((n / d.companies) * 100);
  const rows = [...d.fields].sort((a, b) => b.n - a.n);
  const least = rows[rows.length - 1];
  return (
    <article className="a3-card" data-a3-full>
      <Tab tone="moss">How complete</Tab>
      <h2>{`${least.label} is on file for ${pct(least.n)}% of ${plural(d.companies, "company", "companies")}.`}</h2>
      <div className="a3-fun a3-lad a3-pct">
        {rows.map((f) => (
          <Bar key={f.key} label={f.label} n={pct(f.n)} of={100} unit="%" />
        ))}
      </div>
      <div className="a3-acts">
        <a className="a3-btn" href="#/c/data">
          All data numbers
        </a>
      </div>
    </article>
  );
}

type Score = VisitorScore & { limits: { day: number; month: number }; line: string | null; /** For a site that blocks scripts written in its pages. */ plain: string | null; /** The owner alone, and how many of all names are not checked. */ names?: NamedCompany[]; unchecked?: number; /** The owner alone: companies at Merlin's own public pages (RN_VISITORS_SELF). */ self?: SelfScore };
const num = (n: number) => n.toLocaleString("en-US");
/** The first test: people at known employers each open one profile from work, and the owner says Right or Wrong. */
export const TEST_PEOPLE = 30;
const TEST_PASS = 90;
/** The second test's share: under one in a hundred is said as that, never as none. */
const share = (n: number, of: number) => (!of ? "None yet" : n && n * 100 < of ? "Under 1%" : `${Math.round((n / of) * 100)}%`);

/**
 * Who's looking (RN_VISITORS): the two tests that say if it goes on, and what became of every visit in 30 days, counts for
 * everyone together (GET /api/admin/visitors).
 */
export function LookingCard({ d }: { d: Score }) {
  const sum = (f: (x: VisitorDayCounts) => number) => d.days.reduce((t, x) => t + f(x), 0);
  const visits = sum((x) => x.visits);
  const checked = d.marks.right + d.marks.wrong;
  const ruled = (Object.keys(RULED_WORDS) as Ruled[]).map((k) => ({ k, n: sum((x) => x.ruled[k] ?? 0) })).filter((x) => x.n).sort((a, b) => b.n - a.n);
  const rows: [IconName, string, string | undefined, number][] = [
    ["eye", "Visits", undefined, visits],
    ["building", "Visits with a name", undefined, sum((x) => x.named)],
    ["search", "Unconfirmed names", "Never shown to a member", sum((x) => x.unconfirmed)],
    ["cal", "Couldn't be asked about", "A limit was reached, or a source was away", sum((x) => x.later)],
    ["link", "Profiles not on Merlin", "Not counted as visits", sum((x) => x.unlinked)],
    ["flag", "\u201cWrong company?\u201d taps", undefined, sum((x) => x.taps)],
  ];
  return (
    <article className="a3-card" data-a3-looking>
      <Tab tone="moss">Who&apos;s looking</Tab>
      <h2>{!visits ? "No visit has reached Merlin in 30 days." : d.companies ? `${plural(d.companies, "company", "companies")} looked at members in 30 days.` : "Merlin could name no company in 30 days."}</h2>
      <ul className="a3-list">
        <Line icon="target" title={`Test 1: ${TEST_PEOPLE} people at work`} sub="Pass: 9 in 10 names right" n={checked ? `${d.marks.right} of ${checked} right${checked < TEST_PEOPLE ? "" : d.marks.right * 100 >= checked * TEST_PASS ? ", passed" : ", failed"}` : "None checked"} />
        <Line icon="cal" title="Test 2: 90 days" sub={`${plural(d.trial.acted, "member")} acted on a name`} n={`${share(d.trial.named, d.trial.visits)}${d.trial.visits ? " named" : ""}`} />
        {rows.map(([icon, title, sub, n]) => (
          <Line key={title} icon={icon} title={title} sub={sub} n={num(n)} />
        ))}
        {ruled.map((x) => (
          <Line key={x.k} icon="x" title={RULED_WORDS[x.k]} n={num(x.n)} />
        ))}
        <Line icon="coin" title="Firecrawl credits" sub={`Stops at ${num(d.limits.day)} a day, ${num(d.limits.month)} a month`} n={num(sum((x) => x.credits))} />
        <Line icon="coin" title="Spent on visits this month" sub={`Not counted in the $${num(d.spend.budgetUsd)} monthly budget`} n={`${num(d.spend.credits)} credits, $${d.spend.usd.toFixed(2)}`} />
        <Line icon="coin" title="Credits a named company" sub={d.price.companies ? `This month: ${num(d.price.credits)} for ${num(d.price.companies)} at members' own pages` : "No company named this month"} n={d.price.companies ? (d.price.credits / d.price.companies).toFixed(1) : "None"} />
      </ul>
      {d.line ? (
        <div className="a3-acts">
          <button type="button" className="a3-btn" onClick={() => void copyText(d.line!)}>
            Copy the site&apos;s line
          </button>
          <button type="button" className="a3-btn" onClick={() => void copyText(d.plain!)}>
            Copy the plain line
          </button>
        </div>
      ) : null}
      <What>Test 1 comes first: {TEST_PEOPLE} people at known employers each open one profile from work, and the owner says Right or Wrong. A name shows only when the company&apos;s own network, its own address or two sources say so. The line goes just before the end of the head on revenuenomad.com&apos;s /operators/ pages, and on no other page. It loads after the page does, so a page never waits for Merlin. The plain line does make it wait: use that one only if the site blocks scripts written in its pages. A site with a content security policy also has to allow Merlin&apos;s address there, for scripts and for connections.</What>
    </article>
  );
}

type Mark = (website: string, verdict: "right" | "wrong" | null) => Promise<void>;
/** One company, what is said of it, and the owner's Right or Wrong. */
function NameRow({ x, sub, busy, tap }: { x: { website: string; name: string | null; owner: "right" | "wrong" | null }; sub: (string | null)[]; busy: boolean; tap: (verdict: "right" | "wrong" | null) => void }) {
  const name = x.name ?? x.website;
  return (
    <li>
      <div className="a3-row a3-flat a3-name">
        <span className="a3-g">
          <b>{name}</b>
          <span className="a3-mut">{sub.filter(Boolean).join(" \u00b7 ")}</span>
        </span>
        <span className="a3-pick" role="group" aria-label={`Is ${name} right?`}>
          {(["right", "wrong"] as const).map((k) => (
            <button key={k} type="button" className="a3-btn" aria-pressed={x.owner === k} disabled={busy} onClick={() => tap(x.owner === k ? null : k)}>
              {k === "right" ? "Right" : "Wrong"}
            </button>
          ))}
        </span>
      </div>
    </li>
  );
}
function NameRows<X extends { website: string; name: string | null; owner: "right" | "wrong" | null }>({ names, sub, mark }: { names: X[]; sub: (x: X) => (string | null)[]; mark: Mark }) {
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <ul className="a3-list">
      {names.map((x) => (
        <NameRow key={x.website} x={x} sub={sub(x)} busy={busy === x.website} tap={(v) => (setBusy(x.website), void mark(x.website, v).finally(() => setBusy(null)))} />
      ))}
    </ul>
  );
}

const SELF_WORDS: Record<SelfCompany["pages"][number], string> = { home: "Home", founding: "Founding", beta: "Beta", rates: "Rates", connector: "Connector", privacy: "Privacy", terms: "Terms", data: "Your data" };
const SELF_WHY = { ...RULED_WORDS, unconfirmed: "Not sure, so not named", later: "A limit was reached, or a source was away" };
/** Which companies open Merlin's own public pages (RN_VISITORS_SELF): 30 days, for the owner alone. Never a visitor, or how often one came. */
export function SelfCard({ d, mark }: { d: SelfScore; mark: Mark }) {
  const why = (Object.keys(SELF_WHY) as (keyof typeof SELF_WHY)[]).map((k) => ({ k, n: d.why[k] ?? 0 })).filter((x) => x.n).sort((a, b) => b.n - a.n);
  return (
    <article className="a3-card" data-a3-self>
      <Tab tone="gold">Only you see this</Tab>
      <h2>{!d.visits ? "No one visited Merlin's public pages in 30 days." : d.companies ? `Merlin named ${plural(d.companies, "company", "companies")} that visited Merlin in 30 days.` : "Merlin could name no company that visited Merlin in 30 days."}</h2>
      {d.names.length ? <NameRows names={d.names} mark={mark} sub={(x) => [x.name ? x.website : null, x.pages.map((p) => SELF_WORDS[p]).join(", "), day(x.last), HOW_WORDS[x.how]]} /> : null}
      <ul className="a3-list">
        <Line icon="eye" title="Visits" n={num(d.visits)} />
        <Line icon="building" title="Got a name" n={num(d.named)} />
        <Line icon="coin" title="Firecrawl credits" sub={`Stops at ${num(d.most.day)} a day, ${num(d.most.month)} a month`} n={num(d.credits)} />
      </ul>
      {why.length || d.asked ? (
        <Fold label="Why the rest have no name">
          <ul className="a3-list">
            {why.map((x) => (
              <Line key={x.k} icon="x" title={SELF_WHY[x.k]} n={num(x.n)} />
            ))}
            {d.asked ? <Line icon="flag" title="Asked not to be tracked" sub="Pages opened, not among the visits" n={num(d.asked)} /> : null}
          </ul>
        </Fold>
      ) : null}
      <What>A name is what the sources say, not proof. Tap Right only when you know who visited: ask someone to open Merlin from their office, then see if their company shows here. Signed-in members and personal links are never counted. One address is one visit a day.</What>
    </article>
  );
}

/** The companies Merlin named, for the owner alone: how each was found, and Right or Wrong, which settles it for everyone. Never whose page they read. */
export function NamesCard({ names, unchecked, mark }: { names: NamedCompany[]; unchecked: number; mark: Mark }) {
  const left = Math.max(unchecked, names.filter((x) => !x.owner).length);
  return (
    <article className="a3-card" data-a3-names>
      <Tab tone={left ? "gold" : "moss"}>Only you see these</Tab>
      <h2>{left ? `Check ${plural(left, "name")}.` : names.length === 1 ? "The one name is checked." : "All names are checked."}</h2>
      <NameRows names={names} mark={mark} sub={(x) => [HOW_WORDS[x.how], x.first === x.last ? day(x.last) : `${day(x.first)} to ${day(x.last)}`, x.taps ? plural(x.taps, "member says wrong", "members say wrong") : null]} />
      <What>Right or Wrong settles a name for every member. Wrong hides it from all of them. Tap the same one again to take it back.</What>
    </article>
  );
}
/** Merlin's visits are in a database of their own: with it away the card says so. */
export const LookingAway = ({ again }: { again: () => void }) => (
  <article className="a3-card" data-a3-looking-away>
    <Tab tone="moss">Who&apos;s looking</Tab>
    <h2>The visits couldn&apos;t be read.</h2>
    <div className="a3-acts">
      <button type="button" className="a3-btn" onClick={again}>
        Try again
      </button>
    </div>
  </article>
);
function Looking() {
  const toast = useToast();
  const [d, setD] = useState<Score | null>(null);
  const [away, setAway] = useState(false);
  const read = () => (setAway(false), void fetch("/api/admin/visitors", { cache: "no-store" }).then((r) => (r.ok ? r.json().then(setD) : setAway(r.status >= 500)), () => setAway(true)));
  useEffect(read, []);
  const mark = async (website: string, verdict: "right" | "wrong" | null) => {
    const r = await fetch("/api/admin/visitors", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ website, mark: verdict }) }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as (Score & { error?: string }) | null;
    if (r?.ok && j) setD(j);
    else toast(j?.error ?? "That didn't go through. Try again.", true);
  };
  if (away) return <LookingAway again={read} />;
  if (!d) return null;
  return (
    <>
      <LookingCard d={d} />
      {d.self ? <SelfCard d={d.self} mark={mark} /> : null}
      {d.names?.length ? <NamesCard names={d.names} unchecked={d.unchecked ?? 0} mark={mark} /> : null}
    </>
  );
}

export function Data({ view, stats, report, refresh }: { view: View; stats: AdminStats; report: PortalReport | null; refresh: () => Promise<void> }) {
  const { panel, failed, busy, run } = useJobs(refresh);
  const now = Date.now();
  return (
    <>
      <Head title={dataTitle(panel?.jobs ?? null, failed, now)} />
      <section className="a3-c2">
        {report?.data.fresh ? <Fresh rows={report.data.fresh} now={now} opened7={stats.scan.opened7} /> : <p className="a3-mut" role="status">Loading the dates</p>}
        <Clean view={view} stats={stats} />
      </section>
      {panel ? <Jobs jobs={panel.jobs} timerOn={panel.timer.on} busy={busy} run={(r) => void run(r)} /> : null}
      {report ? <Full d={report.data} /> : null}
      {view.me?.visitorsAdmin ? <Looking /> : null}
      {view.me?.sellsTest ? <SellsTest /> : null}
      <SenderGone />
    </>
  );
}

/** Facts members reported, to keep or remove: the list Credits shows an admin, here on its control's page. */
export const Reported = ({ view }: { view: View }) => <Review view={view} />;
