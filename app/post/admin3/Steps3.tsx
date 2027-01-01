"use client";

/**
 * What members did, in the new admin (lib/steps/read.ts): one person's visits, a visit step by step, and the Product page with
 * its problems. Shown only for people whose steps Merlin may show, and only once steps are on file. Every word is a fixed one
 * (lib/steps/words.ts): no contact, note, message, search word or company is recorded, so none can be here.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { DoneKey, Person, PersonPage } from "@/lib/admin3";
import { FEATURES, NEXT_WORDS, PLAN_STEP_WORDS, REASON_WORDS, TIME_COUNTS, cameWords, fixText, placeWords, problemOf, problemWords, stepWords, usesOf, visitWords, type Problem, type Product, type StepRow, type Visit } from "@/lib/steps/words";
import { Ic, type IconName } from "../ui3/icons";
import { Bar, Chev, Face, Faces, Head, Line, PersonRow, Tab, What, asked, plural } from "./Portal3";
import type { TimeIn } from "@/lib/steps/read";
import { aboutWords, clock, timeWords, day, dayKey, dayName, daysBefore, stepsFrom, visitTime, type Spent } from "@/lib/steps/clock";

/** How long a visit was, by the same count as Time in Merlin. Nothing when it can't be told. */
const long = (v: Visit) => ((ms) => (ms ? aboutWords(ms) : ""))(visitTime(v));
const into = (from: string, at: string) => {
  const s = Math.max(0, Math.round((Date.parse(at) - Date.parse(from)) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/* ---------- one person ---------- */

/** A person's visits. Null: not asked, or not here yet. */
export function useVisits(id: string | null): { list: Visit[] | null; time: TimeIn | null; error: string | null } {
  const [got, setGot] = useState<{ id: string; list: Visit[] | null; time: TimeIn | null; error: string | null } | null>(null);
  useEffect(() => {
    if (!id) return;
    let live = true;
    asked<{ visits: Visit[]; time: TimeIn | null }>(`/api/admin/people?visits=${encodeURIComponent(id)}`).then((j) => live && setGot({ id, list: j.visits, time: j.time, error: null }), (e: Error) => live && setGot({ id, list: null, time: null, error: e.message }));
    return () => {
      live = false;
    };
  }, [id]);
  return got && got.id === id ? got : { list: null, time: null, error: null };
}
/** The same step many times over, once. */
function packed(rows: StepRow[]): (StepRow & { n: number })[] {
  const out: (StepRow & { n: number })[] = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last.name === r.name && last.place === r.place && JSON.stringify(last.data) === JSON.stringify(r.data)) last.n++;
    else out.push({ ...r, n: 1 });
  }
  return out;
}
/**
 * Steps taken, with what their visits add: the first day they connected Google or LinkedIn (Merlin saves only the latest), and one
 * they connected and have since taken away, which the visit still shows.
 */
export function stepsTaken(p: Pick<PersonPage, "done" | "todo">, visits: Visit[] | null): { done: { key: DoneKey; at: string | null; off?: true }[]; todo: DoneKey[] } {
  const on = (whats: string[]) => (visits ?? []).flatMap((v) => v.rows).filter((r) => r.name === "connect" && r.data.result === "done" && whats.includes(String(r.data.what))).map((r) => r.at).sort()[0] ?? null;
  const at: Partial<Record<DoneKey, string | null>> = { google: on(["google"]), linkedin: on(["linkedin", "contacts_file"]) };
  return {
    done: [...p.done.map((d) => ({ ...d, at: [d.at, at[d.key]].filter((x) => !!x).sort()[0] ?? null })), ...p.todo.filter((k) => at[k]).map((k) => ({ key: k, at: at[k]!, off: true as const }))],
    todo: p.todo.filter((k) => !at[k]),
  };
}
/** "3 times, last yesterday", or "3 times, yesterday" when all were that day. */
export function timesWhen(x: { n: number; first: string; last: string }, now: number): string {
  const d = dayName(x.last, now).replace(/^(Today|Yesterday)$/, (w) => w.toLowerCase());
  return x.n === 1 ? `Once, ${d}` : `${x.n} times, ${dayKey(x.first) === dayKey(x.last) ? "" : "last "}${d}`;
}
const DAYS = 14;
/** The last 14 days, each with whether a visit began on it. None from before the first one on file: nobody was looking then. */
export function dayStrip(visits: Visit[], now: number): { key: string; came: boolean }[] {
  const came = new Set(visits.map((v) => dayKey(v.from)));
  const first = [...came].sort()[0] ?? "";
  return Array.from({ length: DAYS }, (_, i) => daysBefore(dayKey(now), DAYS - 1 - i)).filter((k) => first && k >= first).map((key) => ({ key, came: came.has(key) }));
}
/** The strip, read out: the days they came. */
export const daysSay = (days: { key: string; came: boolean }[]): string => {
  const came = days.filter((d) => d.came).map((d) => day(d.key));
  return came.length ? `Visited ${came.join(", ")}` : `No visit since ${day(days[0].key)}`;
};
/** How a problem is going: "4 times this week, 2 last week." */
export function weekSay(weeks: { n: number }[]): string {
  const say = (n: number, times: string) => (n ? (n === 1 ? "once" : `${n.toLocaleString("en-US")}${times}`) : "none");
  const now = say(weeks.at(-1)?.n ?? 0, " times");
  const before = weeks.at(-2);
  return `${now[0].toUpperCase()}${now.slice(1)} this week${before ? `, ${say(before.n, "")} last week` : ""}.`;
}
/** Its bars, read out: every week with its count. */
export const weeksSay = (weeks: { week: string; n: number }[]): string => weeks.map((q, i) => `${i === weeks.length - 1 ? "This week" : `Week of ${day(q.week)}`}: ${q.n.toLocaleString("en-US")}`).join(", ");
/** What got in their way, the most often first. */
function stuckOf(visits: Visit[], now: number) {
  const by = new Map<string, { n: number; first: string; last: string; visit: string }>();
  for (const v of visits)
    for (const r of [...v.rows].reverse()) {
      const k = Date.parse(r.at) >= stepsFrom(now) ? problemOf(r) : null;
      if (!k) continue;
      const x = by.get(k);
      if (x) (x.n++, (x.first = r.at));
      else by.set(k, { n: 1, first: r.at, last: r.at, visit: v.id });
    }
  return [...by].sort((a, b) => b[1].n - a[1].n).slice(0, 4);
}
/** How tall StuckCard is, in rows. */
export const stuckRows = (visits: Visit[], now: number): number => ((n) => (n ? n + 1.5 : 0))(stuckOf(visits, now).length) + (dayStrip(visits, now).length > 2 ? 2 : 0);
/** The days they came, and what got in their way. Nothing when there is nothing. */
export function StuckCard({ id, visits, now }: { id: string; visits: Visit[] | null; now: number }) {
  if (!visits?.length) return null;
  const top = stuckOf(visits, now);
  const days = dayStrip(visits, now);
  const n = days.filter((d) => d.came).length;
  return (
    <>
      {top.length ? (
        <article className="a3-card" data-a3-stuck>
          <Tab tone="rust">What got in the way</Tab>
          <ul className="a3-list">
            {top.map(([k, x]) => (
              <Line key={k} href={`#/v/${id}/${x.visit}`} icon={problemWords(k).icon} title={problemWords(k).title} sub={timesWhen(x, now)} />
            ))}
          </ul>
        </article>
      ) : null}
      {days.length > 2 ? (
        <article className="a3-card" data-a3-days>
          <h2>{`Visited on ${n} of the last ${days.length} days.`}</h2>
          <div className="a3-days" role="img" aria-label={daysSay(days)}>
            <div style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 20px))` }}>
              {days.map((d) => (
                <i key={d.key} className={d.came ? "a3-on" : ""} title={`${day(d.key)}, ${d.came ? "visited" : "no visit"}`} />
              ))}
            </div>
            <p>
              <small>{day(days[0].key)}</small>
              <small>Today</small>
            </p>
          </div>
        </article>
      ) : null}
    </>
  );
}
/** "About 24 minutes", or why there is no number. Never 0 minutes. */
const spent = (ms: number | null) => (ms === null ? "No visit" : ms ? aboutWords(ms) : "Too short to tell");
const figure = (ms: number | null) => (ms === null ? "None" : ms ? timeWords(ms).replace(/ minutes?$/, " min").replace("Under a minute", "Under 1 min") : "Too short");
/** Today, this week and this month, side by side. The card's label says "about". */
const Three = ({ t }: { t: Spent }) => (
  <dl className="a3-three">
    {([["Today", t.today], ["This week", t.week], ["This month", t.month]] as const).map(([k, ms]) => (
      <div key={k}>
        <dt className="a3-mut">{k}</dt>
        <dd>{figure(ms)}</dd>
      </div>
    ))}
  </dl>
);
/** One person's time in Merlin. */
export function TimeCard({ time }: { time: TimeIn | null }) {
  if (!time?.since) return null;
  const more = time.all && time.all !== time.month;
  return (
    <article className="a3-card" data-a3-time>
      <Tab tone="moss">Time in Merlin, about</Tab>
      <Three t={time} />
      {more ? <p className="a3-mut">{`${aboutWords(time.all!)} since ${day(time.since)}.`}</p> : null}
      <What>{TIME_COUNTS}</What>
    </article>
  );
}
const visitsN = (n: number) => plural(n, "visit");
/** The parts of Merlin they used, and the ones they only opened. */
export function UsesCard({ visits, now }: { visits: Visit[] | null; now: number }) {
  if (!visits?.length) return null;
  const { uses, never } = usesOf(visits);
  if (!uses.length) return null;
  const used = uses.filter((u) => u.used).length;
  const last = (iso: string) => `last ${dayName(iso, now).replace(/^(Today|Yesterday)$/, (w) => w.toLowerCase())}`;
  const row = (u: (typeof uses)[number]) => (
    <Line key={u.key} icon={u.icon as IconName} title={u.title} sub={`${[u.used ? `Used in ${visitsN(u.used)}` : "", u.opened ? u.used ? `opened in ${u.opened}` : `Only opened, in ${visitsN(u.opened)}` : ""].filter(Boolean).join(", ")}, ${last(u.last)}`} />
  );
  return (
    <article className="a3-card" data-a3-uses>
      <Tab tone="moss">What they use</Tab>
      <h2>{used ? `Used ${plural(used, "part")} of Merlin.` : `Opened ${plural(uses.length, "part")} of Merlin, used none yet.`}</h2>
      <ul className="a3-list">{uses.slice(0, 6).map(row)}</ul>
      {uses.length > 6 ? (
        <details className="a3-what">
          <summary>{`${uses.length - 6} more`}</summary>
          <ul className="a3-list">{uses.slice(6).map(row)}</ul>
        </details>
      ) : null}
      <What>{`Used: did something there, like moving a deal. Opened: looked at the page. Counts the last 180 days.${never.length ? ` Never opened: ${never.join(", ")}.` : ""}`}</What>
    </article>
  );
}
const SHOWN = 10;
export function PersonVisits({ id, visits, error, now }: { id: string; visits: Visit[] | null; error: string | null; now: number }) {
  const [more, setMore] = useState(SHOWN);
  if (error) return <p className="a3-mut" role="status">{error}</p>;
  if (!visits?.length) return null;
  return (
    <>
      <div className="a3-sh">
        <h2>Latest visits</h2>
      </div>
      <div className="a3-card a3-pad0" data-a3-visits>
        <ul className="a3-list">
          {visits.slice(0, more).map((v) => {
            const marks = packed(v.rows).filter((r) => r.name !== "session_start").map((r) => stepWords(r));
            return (
              <li key={v.id}>
                <a className="a3-row a3-vr" href={`#/v/${id}/${v.id}`} data-a3-visit={v.id}>
                  <span>
                    <b>{`${dayName(v.from, now)}, ${clock(v.from)}`}</b>
                    <span className="a3-mut">{long(v)}</span>
                  </span>
                  <span>
                    <b>{visitWords(v)}</b>
                    <span className="a3-mut">{cameWords(v)}</span>
                  </span>
                  <span className="a3-vd" aria-hidden="true">
                    {marks.slice(-12).map((m, i) => (
                      <i key={i} className={m.bad ? "a3-bad" : m.good ? "a3-ok" : ""} />
                    ))}
                  </span>
                  <Chev />
                </a>
              </li>
            );
          })}
        </ul>
        {visits.length > more ? (
          <div className="a3-acts">
            <button type="button" className="a3-btn" onClick={() => setMore(more + SHOWN)}>{`Show ${Math.min(SHOWN, visits.length - more)} more`}</button>
          </div>
        ) : null}
      </div>
      <What>Days and times are New York's. Each mark is a step: green got done, red got in the way. Merlin keeps the page, the step and any error. It never keeps a contact, a note, a message, what they searched for, or which company.</What>
    </>
  );
}

/** One visit, step by step. */
export function VisitPage({ pub, visit, p, now }: { pub: string; visit: string; p: Person | null; now: number }) {
  const { list, error } = useVisits(pub);
  const v = list?.find((x) => x.id === visit);
  if (error) return <Head title="This visit didn't open." line={error} />;
  if (!list) return <p className="a3-mut" role="status">Loading this visit</p>;
  if (!v) return <Head title="This visit is gone." />;
  const rows = packed(v.rows);
  const last = rows[rows.length - 1];
  return (
    <>
      {p ? (
        <a className="a3-vh" href={`#/p/${p.id}`}>
          <Face p={p} s={44} />
          {p.name}
        </a>
      ) : null}
      <Head title={visitWords(v)} line={[`${dayName(v.from, now)}, ${clock(v.from)}`, long(v), cameWords(v)].filter(Boolean).join(". ") + "."} />
      {rows.length ? <article className="a3-card">
        <ol className="a3-tl" data-a3-timeline>
          {rows.map((r, i) => {
            const w = stepWords(r);
            return (
              <li key={i} className={w.bad ? "a3-bad" : ""}>
                <time dateTime={r.at}>{into(v.from, r.at)}</time>
                <span className="a3-ib2">
                  <Ic n={w.icon} className="a3-i" />
                </span>
                <span className="a3-g">
                  <b>{r.n > 1 ? `${w.title}, ${r.n} times` : w.title}</b>
                  {w.sub ? <span className="a3-mut">{w.sub}</span> : null}
                </span>
              </li>
            );
          })}
          {last && v.app !== "connector" && now - Date.parse(v.to) > 30 * 60_000 ? (
            <li>
              <time dateTime={v.to}>{into(v.from, last.at)}</time>
              <span className="a3-ib2">
                <Ic n="door" className="a3-i" />
              </span>
              <span className="a3-g">
                <b>Left Merlin</b>
              </span>
            </li>
          ) : null}
        </ol>
      </article> : null}
    </>
  );
}

/* ---------- Product ---------- */

const LEVELS = [["found", "Found"], ["tried", "Tried"], ["again", "Used again"]] as const;
/** The people a page can show, of these ids. */
const seen = (ids: string[], by: Map<string, Person>) => ids.map((x) => by.get(x)).filter((p): p is Person => !!p);
/** The people behind one of its numbers: a feature's level, a page only opened, a fact step. */
function behind(d: Product, [k, level]: [string, string]): { title: string; ids: string[] } | null {
  if (k === "time") return { title: "Time in Merlin this week", ids: d.time.who.map((x) => x.id) };
  const f = d.features.find((x) => x.key === k);
  const l = LEVELS.find((x) => x[0] === level);
  if (f && l) return { title: `${l[1]} ${FEATURES.find((x) => x.key === k)!.title}`, ids: f[l[0]] };
  const o = level === "opened" && d.opened.find((x) => x.place === k);
  if (o) return { title: `Opened ${placeWords(k)}`, ids: o.who };
  const t = level === "facts" && d.trust.find((x) => x.key === k);
  return t ? { title: TRUST[t.key], ids: t.who } : null;
}
const TRUST = { report_fact: "Reported a fact as wrong", fix_fact: "Corrected a fact" } as const;

export function ProductPage({ by, product: d, set, now, who }: { by: Map<string, Person>; product: Product | null; set: (p: Product) => void; now: number; who?: [string, string] }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const load = useCallback(() => asked<{ product: Product }>("/api/admin/people?product=1").then((j) => (set(j.product), setError(null)), (e: Error) => setError(e.message)), [set]);
  useEffect(() => {
    if (!d) void load();
  }, [d, load]);
  if (!d) return error ? <Head title="Product didn't open." line={error} /> : <p className="a3-mut" role="status">Loading what people use</p>;
  if (who) {
    const b = behind(d, who);
    const list = b ? seen(b.ids, by) : [];
    if (!b) return <Head title="That number is gone." />;
    return (
      <>
        <Head title={`${b.title}.`} line={who[0] !== "time" && d.since ? `Since ${day(d.since)}.` : undefined} />
        <div className="a3-card a3-pad0">
          <div className="a3-cnt">
            <b className="a3-big">{list.length}</b>
            <span>{list.length === 1 ? "person" : "people"}</span>
          </div>
          <ul className="a3-list a3-people">
            {list.map((p) => (
              <PersonRow key={p.id} p={p} now={now} line={who[0] === "time" ? spent(d.time.who.find((x) => x.id === p.id)?.ms ?? 0) : undefined} right={who[0] === "time" ? null : undefined} />
            ))}
          </ul>
        </div>
      </>
    );
  }
  const top = d.features[0];
  const most = Math.max(1, ...d.features.map((f) => f.found.length));
  const name = (k: string) => FEATURES.find((x) => x.key === k)!;
  const undo = async (key: string) => {
    setBusy(key);
    await mark(key, false).then(load, (e: Error) => setError(e.message));
    setBusy("");
  };
  return (
    <>
      <Head
        title={top?.again.length ? `${plural(top.again.length, "person", "people")} used ${name(top.key).title} again.` : "No one has used a feature twice yet."}
        line={d.since ? `Since ${day(d.since)}. Counts ${d.of.recorded} of ${plural(d.of.all, "person", "people")}: those whose steps Merlin may show.` : undefined}
      />
      <article className="a3-card" data-a3-features>
        <Tab tone="moss">Features</Tab>
        {d.features.length ? (
        <div>
          <div className="a3-fth" aria-hidden="true">
            <span />
            {LEVELS.map((l) => (
              <span key={l[0]}>{l[1]}</span>
            ))}
          </div>
          <ul className="a3-ft">
            {d.features.map((f) => (
              <li key={f.key} data-a3-feature={f.key}>
                <span className="a3-ftn">
                  <span className="a3-ib2">
                    <Ic n={name(f.key).icon as IconName} className="a3-i" />
                  </span>
                  {name(f.key).title}
                </span>
                {LEVELS.map(([k, label], i) => {
                  const n = f[k].length;
                  const inner = (
                    <>
                      <span>
                        <b className="a3-num">{n}</b>
                        <small>{label}</small>
                      </span>
                      <i style={{ width: `${(n / most) * 100}%`, minWidth: n ? 3 : 0 }} />
                    </>
                  );
                  return n ? (
                    <a key={k} className={`a3-fx a3-l${i + 1}`} href={`#/f/${f.key}/${k}`} aria-label={`${label} ${name(f.key).title}: ${n}`}>
                      {inner}
                    </a>
                  ) : (
                    <span key={k} className={`a3-fx a3-l${i + 1}`}>{inner}</span>
                  );
                })}
              </li>
            ))}
          </ul>
        </div>
        ) : (
          <h2>No one has opened a feature yet.</h2>
        )}
        <What>Found: opened its page, or did something with it from another page. Tried: did something with it. Used again: did something on two or more days.</What>
      </article>
      {d.time.month !== null ? (
        <article className="a3-card" data-a3-time>
          <Tab tone="moss">Time in Merlin, about</Tab>
          <h2>Everyone&apos;s time together.</h2>
          <Three t={d.time} />
          {d.time.who.length ? <a className="a3-more" href="#/f/time/week">{`See who, this week: ${d.time.who.length}`}</a> : null}
          <What>{TIME_COUNTS}</What>
        </article>
      ) : null}
      {d.plan ? (
        <article className="a3-card" data-a3-plan>
          <Tab tone="moss">Your first reply</Tab>
          <h2>{`${plural(d.plan.find((x) => x.step === "reply")?.n ?? 0, "trial member")} got a reply.`}</h2>
          <ol className="a3-fun a3-lad">
            {d.plan.map((x) => (
              <li key={x.step} data-a3-step={x.step}>
                <Bar label={PLAN_STEP_WORDS[x.step]} n={x.n} of={Math.max(...d.plan!.map((y) => y.n))} />
              </li>
            ))}
          </ol>
          <What>Trial members who reached each step of the plan on Home. The note, follow-up, reply and call come from their pipeline, wherever they marked it.</What>
        </article>
      ) : null}
      {d.problems.length ? (
        <>
          <div className="a3-sh">
            <h2>Where people get stuck</h2>
          </div>
          <div className="a3-card a3-pad0" data-a3-problems>
            <ul className="a3-list a3-prob">
              {d.problems.map((x) => {
                const w = problemWords(x.key);
                const list = seen(x.who, by);
                return (
                  <li key={x.key}>
                    <a className="a3-row" href={`#/x/${encodeURIComponent(x.key)}`} data-a3-problem={x.key}>
                      <span className="a3-ib2 a3-r">
                        <Ic n={w.icon} className="a3-i" />
                      </span>
                      <span className="a3-g">
                        <b>{w.title}</b>
                        <span className="a3-mut">{[w.sub, plural(x.times, "time"), x.back ? `back since the fix on ${day(x.back)}` : ""].filter(Boolean).join(", ")}</span>
                      </span>
                      <Faces list={list} n={x.who.length} />
                      <span className="a3-num">{x.who.length}</span>
                      <Chev />
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      ) : null}
      {d.aside.length || d.trust.length || d.opened.length ? (
        <section className="a3-c2">
          {d.aside.length ? (
            <article className="a3-card" data-a3-aside>
              <Tab tone="gold">Set aside</Tab>
              <h2>{`“${REASON_WORDS[d.aside[0].reason] ?? "Another reason"}” is the top reason.`}</h2>
              <ol className="a3-fun a3-lad">
                {d.aside.map((x) => (
                  <li key={x.reason}>
                    <Bar label={REASON_WORDS[x.reason] ?? "Another reason"} n={x.n} of={d.aside[0].n} />
                  </li>
                ))}
              </ol>
              <What>People who set a Crystal Ball company aside and said why. Which company is not recorded.</What>
            </article>
          ) : null}
          {d.trust.length || d.opened.length ? (
            <div className="a3-stack">
              {d.trust.length ? (
                <article className="a3-card" data-a3-trust>
                  <Tab tone="gold">Data trust</Tab>
                  <ul className="a3-list">
                    {d.trust.map((x) => (
                      <Line key={x.key} href={`#/f/${x.key}/facts`} icon={x.key === "fix_fact" ? "pencil" : "flag"} title={TRUST[x.key]} n={x.who.length} />
                    ))}
                  </ul>
                </article>
              ) : null}
              {d.opened.length ? (
                <article className="a3-card" data-a3-also>
                  <Tab>Also opened</Tab>
                  <ul className="a3-list">
                    {d.opened.map((x) => (
                      <Line key={x.place} href={`#/f/${x.place}/opened`} icon="eye" title={placeWords(x.place)} n={x.who.length} />
                    ))}
                  </ul>
                </article>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}
      {d.fixed.length ? (
        <details className="a3-what" data-a3-fixed>
          <summary>{`${d.fixed.length} marked fixed`}</summary>
          <ul className="a3-list">
            {d.fixed.map((x) => (
              <li key={x.key} className="a3-nx">
                <span>{`${problemWords(x.key).title}, ${day(x.at)}`}</span>
                <button type="button" className="a3-btn" disabled={busy === x.key} onClick={() => void undo(x.key)}>
                  Not fixed
                </button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {error ? <p className="a3-mut" role="alert">{error}</p> : null}
    </>
  );
}
async function mark(problem: string, fixed: boolean): Promise<void> {
  const r = await fetch("/api/admin/people", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ problem, fixed }) }).catch(() => null);
  if (!r?.ok) throw new Error(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? "That didn't save. Check your connection and try again.");
}

/** One problem: who, when, and what they did next. */
export function ProblemPage({ k, by, now, changed }: { k: string; by: Map<string, Person>; now: number; changed: () => void }) {
  const [x, setX] = useState<Problem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [say, setSay] = useState("");
  const load = useCallback(() => asked<{ problem: Problem }>(`/api/admin/people?problem=${encodeURIComponent(k)}`).then((j) => (setX(j.problem), setError(null)), (e: Error) => setError(e.message)), [k]);
  useEffect(() => {
    setX(null);
    setSay("");
    void load();
  }, [load]);
  const next = useMemo(() => (["through", "again", "on", "left"] as const).map((n) => [n, seen((x?.who ?? []).filter((w) => w.next === n).map((w) => w.id), by)] as const).filter((n) => n[1].length), [x, by]);
  if (error && !x) return <Head title="This problem didn't open." line={error} />;
  if (!x) return <p className="a3-mut" role="status">Loading this problem</p>;
  const w = problemWords(x.key);
  const top = Math.max(1, ...x.weeks.map((q) => q.n));
  const list = x.who.map((q) => ({ q, p: by.get(q.id) })).filter((q): q is { q: Problem["who"][number]; p: Person } => !!q.p);
  const gone = list.filter((q) => !q.q.back).length;
  const fix = async (on: boolean) => {
    setSay("");
    await mark(x.key, on).then(() => (changed(), load()), (e: Error) => setSay(e.message));
  };
  const copy = () => void navigator.clipboard.writeText(fixText(x)).then(() => setSay("Copied. No names are in it."), () => setSay("Your browser didn't let Merlin copy."));
  return (
    <>
      <Head title={`${w.title}.`} line={`${plural(x.times, "time")}, ${plural(list.length, "person", "people")}, since ${day(x.since)}.${w.sub ? ` ${w.sub}.` : ""}`} />
      <section className="a3-c2">
        <article className="a3-card" data-a3-who>
          <Tab tone="rust">Who</Tab>
          <h2>{gone ? `${plural(gone, "person has", "people have")} not been back.` : "Everyone has been back."}</h2>
          <ul className="a3-list">
            {list.map(({ q, p }) => (
              <PersonRow key={p.id} p={p} now={now} line={`${NEXT_WORDS[q.next]}. ${q.back ? "Has been back since" : "Not back since"}`} right={q.n > 1 ? <span className="a3-num">{q.n}</span> : null} />
            ))}
          </ul>
        </article>
        <div className="a3-stack">
          <article className="a3-card" data-a3-weeks>
            <Tab tone="rust">By week</Tab>
            <h2>{weekSay(x.weeks)}</h2>
            <div className="a3-wk" role="img" aria-label={weeksSay(x.weeks)}>
              {x.weeks.map((q, i) => (
                <span key={q.week} className={q.n ? "" : "a3-z"}>
                  <em>{q.n.toLocaleString("en-US")}</em>
                  <i style={{ height: `${q.n ? Math.max(4, (q.n / top) * 88) : 2}px` }} />
                  <small>{i === x.weeks.length - 1 ? "Now" : day(q.week)}</small>
                </span>
              ))}
            </div>
          </article>
          <article className="a3-card">
            <Tab>What they did next</Tab>
            <ul>
              {next.map(([n, who]) => (
                <li key={n} className="a3-nx">
                  {NEXT_WORDS[n]}
                  <Faces list={who} />
                </li>
              ))}
            </ul>
          </article>
          <article className="a3-card" data-a3-fix>
            <Tab tone={x.fixedAt ? "moss" : ""}>{x.fixedAt ? "Marked fixed" : "Fix it"}</Tab>
            <h2>{x.fixedAt ? `Marked fixed on ${day(x.fixedAt)}.` : "Hand this to whoever fixes it."}</h2>
            <div className="a3-acts">
              <button type="button" className="a3-btn a3-p" onClick={copy}>
                <Ic n="copy" className="a3-i" />
                Copy for a fix
              </button>
              <button type="button" className="a3-btn" onClick={() => void fix(!x.fixedAt)} data-a3-mark>
                {x.fixedAt ? "Not fixed" : "Mark fixed"}
              </button>
            </div>
            <p className="a3-mut" role="status">{say}</p>
            <What>A problem marked fixed leaves the list, and comes back if it happens again. The copy holds counts and fixed words, and nobody&apos;s name.</What>
          </article>
        </div>
      </section>
    </>
  );
}
