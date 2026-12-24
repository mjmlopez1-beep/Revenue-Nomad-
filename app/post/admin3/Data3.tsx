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
import { RULED_WORDS } from "@/lib/visitors/core";
import type { VisitorDayCounts } from "@/lib/visitors/store";
import { copyText } from "../hooks";
import { RunAsk, SENDS, nextText, useJobs, when } from "../AdminJobs";
import { Review } from "../Credits";
import { Ic, type IconName } from "../ui3/icons";
import { Bar, Head, Line, Tab, What } from "./Portal3";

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

type Counts = { days: VisitorDayCounts[]; limits: { day: number; month: number }; line: string | null };
/** Who's looking (RN_VISITORS): the 30 day test's scorecard, counts for everyone together (GET /api/admin/visitors). */
export function LookingCard({ d }: { d: Counts }) {
  const sum = (f: (x: VisitorDayCounts) => number) => d.days.reduce((t, x) => t + f(x), 0);
  const [visits, confirmed, unconfirmed, credits] = [sum((x) => x.visits), sum((x) => x.confirmed), sum((x) => x.unconfirmed), sum((x) => x.credits)];
  const ruled = (Object.keys(RULED_WORDS) as (keyof typeof RULED_WORDS)[]).map((k) => ({ k, n: sum((x) => x.ruled[k] ?? 0) })).filter((x) => x.n).sort((a, b) => b.n - a.n);
  const num = (n: number) => n.toLocaleString("en-US");
  return (
    <article className="a3-card" data-a3-looking>
      <Tab tone="moss">Who&apos;s looking</Tab>
      <h2>{visits ? `${num(confirmed)} of ${plural(visits, "visit", "visits")} named a company in 30 days.` : "No visit has reached Merlin in 30 days."}</h2>
      <ul className="a3-list">
        <Line icon="building" title="Company confirmed" n={num(confirmed)} />
        <Line icon="search" title="Company unconfirmed" sub="Never shown to a member" n={num(unconfirmed)} />
        {ruled.map((x) => (
          <Line key={x.k} icon="x" title={RULED_WORDS[x.k]} n={num(x.n)} />
        ))}
        <Line icon="coin" title="Firecrawl credits" sub={`Stops at ${d.limits.day} paid answers a day, ${d.limits.month} a month`} n={num(credits)} />
      </ul>
      {d.line ? (
        <div className="a3-acts">
          <button type="button" className="a3-btn" onClick={() => void copyText(d.line!)}>
            Copy revenuenomad.com&apos;s line
          </button>
        </div>
      ) : null}
      <What>A company is confirmed when its own network, or two sources, say so. The line goes just before the end of the head on every page of revenuenomad.com.</What>
    </article>
  );
}
function Looking() {
  const [d, setD] = useState<Counts | null>(null);
  useEffect(() => void fetch("/api/admin/visitors", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then(setD).catch(() => {}), []);
  return d ? <LookingCard d={d} /> : null;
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
      {view.me?.visitors ? <Looking /> : null}
    </>
  );
}

/** Facts members reported, to keep or remove: the list Credits shows an admin, here on its control's page. */
export const Reported = ({ view }: { view: View }) => <Review view={view} />;
