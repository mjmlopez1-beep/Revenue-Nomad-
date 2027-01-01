"use client";

/**
 * The admin portal (owner, Dec 17, 2026, the approved mockups; cleaned up Dec 18, 2026): a dark header with six tabs,
 * phone first, one content width and a card grid. Every number has exactly one home on exactly one tab, and every number
 * comes from the server (lib/adminPortal.ts through GET /api/admin/portal, and GET /api/admin/metrics for what the earlier admin page
 * counted). Test accounts are left out of every number; the chip at the top opens them under Members, Test accounts.
 * What the state keeps nothing for sits in one closed "Not measured yet" list on the tab it belongs to, never a card.
 *
 *   Story     the headline: the north star, what needs you, the key tiles, signup to pipeline, what's working.
 *   Growth    retention signals first, then week by week, activation, retention, revenue and credits, invites and the
 *             network, and what brings members back.
 *   Members   who needs a look, every member, who brings people in, who added the most; test accounts.
 *   Data      how complete and fresh the data is, what members add and unlock, the requests and each data job's card.
 *   Health    is it running: errors, heavy usage, spend on drafting, storage.
 *   Tools     every admin tool: starter and Claim your seat emails, test members, close an account, the jobs, the backup.
 *
 * The admin tools that keep their own state (lists with Remove, Approve or Restore, the jobs, the email runs) are drawn by
 * app/post/Admin.tsx and passed in as slots, each placed in its tab's grid. Anything that spends credits, sends email or
 * closes an account asks in the page first, saying exactly what it will do.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { AdminStats } from "@/lib/tableTypes";
import type { AttentionKind, MemberDetail, PortalReport, PortalWindow, WeekRow } from "@/lib/adminPortal";
import { SOON_KEYS, SOON_PAGE } from "@/lib/soon";
import { FEATURE_NAME } from "@/lib/radar/types";
import { PageHead } from "../../ui/system";
import { HowThis } from "../HowThis";
import { CopyCsv, Freshness, HTable, RetentionSignalsCard, ServerErrors, Storage, toCsv } from "../AdminHealth";
import { Funnel, pctOf } from "./Funnel";
import { MonthlyInviteCard, ScheduledCard } from "./MonthlyInvite";
import "./admin2.css";

export type SectionKey = "story" | "growth" | "members" | "data" | "health" | "tools";
export const SECTIONS: { key: SectionKey; label: string }[] = [
  { key: "story", label: "Story" },
  { key: "growth", label: "Growth" },
  { key: "members", label: "Members" },
  { key: "data", label: "Data" },
  { key: "health", label: "Health" },
  { key: "tools", label: "Tools" },
];
/** The ten tabs before Dec 18, 2026, and the tab each one's cards moved to (a remembered tab or an old link still lands). */
export const OLD_SECTIONS: Record<string, SectionKey> = {
  overview: "story",
  trends: "growth",
  activation: "growth",
  retention: "growth",
  revenue: "growth",
  network: "growth",
  members: "members",
  data: "data",
  health: "health",
  tools: "tools",
};
/** A tab key, old or new, as one of the six tabs; null for anything else. */
export const sectionOf = (k: string | null | undefined): SectionKey | null => (!k ? null : SECTIONS.some((s) => s.key === k) ? (k as SectionKey) : OLD_SECTIONS[k] ?? null);

type Admin = AdminStats;
type Data = { report: PortalReport; up: boolean };
/** The admin tools Admin.tsx draws, each placed in its tab. */
export type SlotKey = "growth.network" | "members.list" | "members.adds" | "data.accuracy" | "data.requests" | "data.jobs" | "tools.starter" | "tools.tests" | "tools.close" | "tools.jobs";
export type Slots = Partial<Record<SlotKey, ReactNode>>;
export type MakeSlots = (open: (memberId: string) => void, flags?: PortalReport["flags"]) => Slots;

const API = "/api/admin/portal";
const TAB_KEY = "rn.admin.tab";
const n0 = (n: number) => n.toLocaleString("en-US");
const usd = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const plural = (n: number, one: string, many: string) => `${n0(n)} ${n === 1 ? one : many}`;
const shortDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const stamp = (iso: string | null | undefined) => (iso ? `${new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" })} UTC` : "Not yet");
const ago = (iso: string | null, nowMs: number) => {
  if (!iso) return "Never";
  const d = Math.floor((nowMs - Date.parse(iso)) / 86_400_000);
  return d <= 0 ? "Today" : d === 1 ? "1 day ago" : `${d} days ago`;
};
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";
const WIN_WORDS: Record<PortalWindow, string> = { d7: "Last 7 days", d30: "Last 30 days", all: "All time" };
/** Where the Pro offer sits. Keys the app sends get a plain name; anything else shows as words. */
const PLACES: Record<string, string> = {
  zero_credits: "Out of credits, at a lock",
  hidden_company: "A locked company's record",
  my_credits: "Your credits",
  hiring_tab: "The Hiring now tab",
};
const placeName = (k: string) => PLACES[k] ?? ((s) => (s ? s[0].toUpperCase() + s.slice(1) : "Unknown"))(k.replace(/[_-]+/g, " ").trim());

/* ---------- the parts every tab uses ---------- */

/** Only these cards of a tab (their `data`), each on its own page of the new admin's Controls (app/post/admin3). Null: the whole tab. */
const Only = createContext<readonly string[] | null>(null);
/** What has no `data` of its own: part of the whole tab only. */
function Whole({ children }: { children: ReactNode }) {
  return useContext(Only) ? null : <>{children}</>;
}

function Tag({ tone = "", children }: { tone?: "" | "amber" | "lime" | "none"; children: ReactNode }) {
  return <span className={`ap-tag${tone ? ` ${tone}` : ""}`}>{children}</span>;
}

/** A card: a color tab, one headline, at most one short line, then what it shows. How a number is counted sits behind How this works. */
function Card({ tag, tone, title, line, how, children, dark, wide, data }: { tag?: string; tone?: "" | "amber" | "lime" | "none"; title?: ReactNode; line?: ReactNode; how?: ReactNode; children?: ReactNode; dark?: boolean; wide?: boolean; data?: string }) {
  const only = useContext(Only);
  if (only && !(data && only.includes(data))) return null;
  return (
    <section className={`ap-card${dark ? " dark" : ""}${wide ? " wide" : ""}`} data-ap-card={data}>
      {tag ? <Tag tone={tone}>{tag}</Tag> : null}
      {title ? <h2 className="ap-h2">{title}</h2> : null}
      {line ? <p className="ap-sub">{line}</p> : null}
      {children}
      {how ? <HowThis>{how}</HowThis> : null}
    </section>
  );
}

/** A tab's part heading, across the whole grid. */
function Part({ children }: { children: ReactNode }) {
  return <Whole><h2 className="ap-part">{children}</h2></Whole>;
}

/** What the state keeps nothing for yet: one closed list per tab, each line naming the thing and why. */
function NotMeasured({ items }: { items: [string, string][] }) {
  if (useContext(Only)) return null;
  return (
    <details className="ap-card wide ap-nm" data-ap-card="not-measured">
      <summary>Not measured yet</summary>
      <dl className="ap-rows">
        {items.map(([k, v]) => (
          <div key={k} className="ap-rowline ap-nm-row" data-not-measured={k}>
            <dt>{k}</dt>
            <dd className="ap-sub">{v}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

function Tile({ label, value, sub, empty, how }: { label: string; value: string; sub?: string; empty?: boolean; how?: ReactNode }) {
  return (
    <div className={`ap-tile${empty ? " empty" : ""}`} data-ap-tile={label}>
      <b>{label}</b>
      <span className="ap-big">{value}</span>
      {sub ? <span className="ap-sub">{sub}</span> : null}
      {how ? <HowThis>{how}</HowThis> : null}
    </div>
  );
}

function Rows({ items, cols }: { items: [ReactNode, ReactNode][]; cols?: boolean }) {
  return (
    <dl className={`ap-rows${cols ? " ap-cols" : ""}`}>
      {items.map(([k, v], i) => (
        <div key={i} className="ap-rowline">
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Seg<K extends string>({ value, options, onPick, label }: { value: K; options: { key: K; label: string }[]; onPick: (k: K) => void; label: string }) {
  return (
    <div className="ap-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.key} type="button" className={value === o.key ? "on" : ""} aria-pressed={value === o.key} onClick={() => onPick(o.key)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Bar({ n, of }: { n: number; of: number }) {
  return (
    <span className="ap-track" aria-hidden="true">
      <span className="ap-fill" style={{ width: `${of > 0 ? Math.round((Math.min(n, of) / of) * 100) : 0}%` }} />
    </span>
  );
}

/** A ranked list as bars from one baseline, each with its label and count. */
function Ranked({ items, empty }: { items: { field: string; n: number }[]; empty: string }) {
  if (!items.length) return <p className="ap-sub">{empty}</p>;
  const max = Math.max(1, ...items.map((x) => x.n));
  return (
    <>
      {items.map((x) => (
        <div key={x.field} className="ap-hab">
          <span>{x.field}</span>
          <Bar n={x.n} of={max} />
          <b>{n0(x.n)}</b>
        </div>
      ))}
    </>
  );
}

/**
 * Weekly bars: one value, or two side by side (earned and spent). A tap, a drag or the arrow keys pick a week, and the line under
 * the bars says its numbers: the latest until then. A week with none has a gray line and no bar.
 */
function WeekBars({ weeks, value, second, label, say }: { weeks: WeekRow[]; value: (w: WeekRow) => number; second?: (w: WeekRow) => number; label: string; say: (w: WeekRow) => string }) {
  const [pick, setPick] = useState<string | null>(null);
  const max = Math.max(1, ...weeks.map(value), ...(second ? weeks.map(second) : [0]));
  const picked = weeks.findIndex((w) => w.week === pick);
  const at = picked < 0 ? weeks.length - 1 : picked;
  const near = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const w = weeks[Math.min(weeks.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * weeks.length)))];
    if (w) setPick(w.week);
  };
  const bar = (n: number, two = "") => <span className={`ap-bar${two}${n ? "" : " none"}`} style={{ height: `${(n / max) * 100}%` }} />;
  const now = weeks[at];
  return (
    <>
      <div
        className="ap-bars"
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={1}
        aria-valuemax={Math.max(1, weeks.length)}
        aria-valuenow={at + 1}
        aria-valuetext={now ? `Week of ${shortDay(now.week)}: ${say(now)}` : undefined}
        onPointerDown={near}
        onPointerMove={near}
        onKeyDown={(e) => {
          const to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: weeks.length - 1 }[e.key];
          if (to === undefined) return;
          e.preventDefault();
          setPick(weeks[Math.min(weeks.length - 1, Math.max(0, to))]?.week ?? null);
        }}
      >
        {weeks.map((w, i) => (
          <div key={w.week} className={`ap-barcol${i === picked ? " on" : ""}`}>
            {bar(value(w))}
            {second ? bar(second(w), " two") : null}
          </div>
        ))}
      </div>
      {weeks.length > 1 ? (
        <div className="ap-axis">
          <span>{shortDay(weeks[0].week)}</span>
          <span>{shortDay(weeks[weeks.length - 1].week)}</span>
        </div>
      ) : null}
      {now ? <p className="ap-pick">{`Week of ${shortDay(now.week)}: ${say(now)}`}</p> : null}
    </>
  );
}

/** A plain table with Copy as CSV, for a breakdown inside a card. */
function SmallTable({ title, head, rows }: { title: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="ap-small-table">
      <div className="ap-small-top">
        <b>{title}</b>
        <CopyCsv what={title.toLowerCase()} csv={() => toCsv(head, rows)} />
      </div>
      <div className="ap-scroll">
        <table className="ap-table">
          <thead>
            <tr>
              {head.map((h, i) => (
                <th key={h} scope="col" className={i ? "num" : undefined}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={String(r[0])}>
                {r.map((c, i) =>
                  i ? (
                    <td key={i} className="num">
                      {typeof c === "number" ? n0(c) : c}
                    </td>
                  ) : (
                    <th key={i} scope="row">
                      {c}
                    </th>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------- the cards that read Health (lib/health.ts), one home each ---------- */

type HealthStats = NonNullable<Admin["health"]>;

/** What's working, or what isn't: the strongest statement as the headline, the rest under it, each with its numbers. */
function Said({ tag, tone, list, waiting, data }: { tag: string; tone?: "amber"; list: HealthStats["insights"]["working"]; waiting?: string[]; data: string }) {
  return (
    <Card tag={tag} tone={tone} title={list.length ? list[0].text : "Nothing stands out yet"} data={data}>
      {list.length ? (
        <ol className="ap-said">
          {list.map((x, i) => (
            <li key={x.text}>
              {i ? <b>{x.text}</b> : null}
              <span className="ap-sub">{x.detail}</span>
            </li>
          ))}
        </ol>
      ) : null}
      {waiting ? (
        <HowThis>
          A statement shows once each group it compares has 20 members.
          {waiting.length ? ` Waiting on more members: ${waiting.join(" ")}` : ""}
        </HowThis>
      ) : null}
    </Card>
  );
}

/** Every member's pipeline in counts and sums (lib/health.ts outcomeRows): never whose. */
function Outcomes({ h }: { h: HealthStats }) {
  const o = h.outcomes;
  return (
    <Card wide title={!o ? "Deal tracking not live yet" : o.some((x) => x.label === "Deals" && x.n > 0) ? "Every member's pipeline" : "No deals in anyone's pipeline yet"} data="outcomes">
      {o ? <Rows cols items={o.map((x) => [x.label, x.unit === "$" ? `$${n0(x.n)}` : x.unit === "%" ? `${x.n}%` : n0(x.n)])} /> : null}
      {o ? <HowThis>Counts and sums across every counted member&apos;s pipeline, all time. Never whose.</HowThis> : null}
    </Card>
  );
}

const EARNED = [
  ["seats", "Seats"],
  ["facts", "Company facts"],
  ["invites", "Invites"],
  ["pro", "Pro grants"],
  ["topups", "Top-ups"],
  ["starting", "Starting credits"],
  ["refunds", "Refunds"],
] as const;
const SPENT = [
  ["company", "Companies"],
  ["person", "People"],
  ["contact", "Contact details"],
  ["other", "Other facts"],
  ["takenBack", "Taken back"],
] as const;

/** Credits earned and spent by kind, the last 12 weeks, each with Copy as CSV. Inside the credits card. */
function CreditsByKind({ h }: { h: HealthStats }) {
  if (!h.credits.length) return null;
  return (
    <details className="ap-more" data-credits-by-kind>
      <summary>By kind, last 12 weeks</summary>
      <SmallTable title="Credits earned" head={["Week of", ...EARNED.map(([, w]) => w)]} rows={h.credits.map((x) => [shortDay(x.week), ...EARNED.map(([k]) => x.earned[k])])} />
      <SmallTable title="Credits spent" head={["Week of", ...SPENT.map(([, w]) => w)]} rows={h.credits.map((x) => [shortDay(x.week), ...SPENT.map(([k]) => x.spent[k])])} />
      <HowThis>Seats: facts and rates added to seats, and their confirmations. People: a person&apos;s name and title. Contact details: their email, phone or profile link. Taken back: credits for a fact a member took back. Free unlocks spend 0.</HowThis>
    </details>
  );
}

/** Facts added each week, by members and by the scans and imports, with how many a second member confirmed. */
function FactsByWeek({ h }: { h: HealthStats }) {
  const byMembers = h.weeks.reduce((n, w) => n + w.member, 0);
  const imported = h.weeks.reduce((n, w) => n + w.imported, 0);
  return (
    <HTable
      title="Facts added, last 12 weeks"
      span={6}
      head={["Week of", "By members", "Scanned or imported", "Total"]}
      rows={[...h.weeks.map((w) => ({ label: shortDay(w.week), cells: [n0(w.member), n0(w.imported), n0(w.member + w.imported)] })), { label: "12 weeks", cells: [n0(byMembers), n0(imported), n0(byMembers + imported)] }]}
      csv={h.weeks.map((w) => [w.week, w.member, w.imported])}
      foot={`Scanned or imported: the weekly scan, website reads, the website finder and dated seat scans.${h.confirmed.facts ? ` ${pctOf(h.confirmed.confirmed, h.confirmed.facts)} of the ${n0(h.confirmed.facts)} facts members added that are on file now were confirmed by a second member.` : ""}`}
    />
  );
}

/* ---------- Story ---------- */

function Story({ r, a, up, go, win, setWin }: { r: PortalReport; a: Admin; up: boolean; go: (k: SectionKey, f?: AttentionKind, test?: boolean) => void; win: PortalWindow; setWin: (w: PortalWindow) => void }) {
  const w = r.windows[win];
  const ns = r.northStar;
  const queue = (a.names?.claims.length ?? 0) + (a.names?.forget?.length ?? 0) + (a.pendingSeats?.length ?? 0) + (a.proveChecks?.length ?? 0);
  const errs = a.errors?.now.errors ?? 0;
  const ok = up && errs === 0 && !a.storage?.warn;
  const visits = a.usageFunnel?.rows.find((x) => x.key === "visits")?.n[win] ?? null;
  const ins = a.health?.insights;
  const needs = r.gap.opened === 0 ? "Nobody has opened a company yet" : r.gap.noPipeline ? `${n0(r.gap.noPipeline)} of ${n0(r.gap.opened)} who opened a company never added one` : "Every member who opened a company added one";
  return (
    <div className="ap-grid">
      <div className="wide">
        <Seg value={win} options={[{ key: "d7", label: "7 days" }, { key: "d30", label: "30 days" }, { key: "all", label: "All time" }]} onPick={setWin} label="Time window" />
      </div>
      <Card
        dark
        wide
        tag="North star"
        tone="lime"
        title={ns.active ? `${n0(ns.advancing)} of ${plural(ns.active, "active member", "active members")} advanced a deal this week` : ns.advancing ? `${plural(ns.advancing, "member", "members")} advanced a deal this week` : "Nobody advanced a deal this week"}
        line={ns.since ? undefined : "Starts counting from the first deal a member adds."}
        data="north-star"
      >
        <div className="ap-ns">
          <div className="ap-grid3">
            <div className="ap-mini">
              <span className="ap-big">{n0(w.funnel.signups)}</span>
              <span>Joined on their own</span>
            </div>
            <div className="ap-mini">
              <span className="ap-big">{n0(w.funnel.opened)}</span>
              <span>Opened a company</span>
            </div>
            <div className="ap-mini hi">
              <span className="ap-big">{n0(w.funnel.pipeline)}</span>
              <span>In pipeline</span>
            </div>
          </div>
          <div className="ap-grid4">
            {(
              [
                ["Deals", w.deals],
                ["Sent", w.sent],
                ["Replies", w.replies],
                ["Meetings", w.meetings],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="ap-mini small">
                <b>{n0(v)}</b>
                <span>{k}</span>
              </div>
            ))}
          </div>
        </div>
        {ns.since ? <HowThis>A member advances a deal when they add one, send outreach, log a reply, or reach a meeting, a proposal or a win. Active means seen in the last 7 days. The tiles below the headline follow the time window.</HowThis> : null}
      </Card>

      <div className="ap-tiles wide">
        <Tile label="Joined on their own" value={n0(w.funnel.signups)} sub={`${WIN_WORDS[win]}. ${n0(r.members.firstList)} on the first list.`} how="Members who signed up through the site in this window. The first list is the members Merlin started with, counted once and never by window." />
        {visits === null ? null : <Tile label="Site visits" value={n0(visits)} sub={WIN_WORDS[win]} how="Public pages loaded by browsers that aren't signed in, counted on the server per UTC day. Moving from page to page inside the site isn't counted." />}
        <Tile label="Active members" value={n0(r.members.active7)} sub={`Last 7 days. ${n0(a.members.active30)} in 30 days, ${n0(r.members.total)} in all.`} how="Seen in Merlin in the window. In all counts the first list and everyone who joined since, test accounts left out." />
        <Tile label="Client replies" value={n0(w.replies)} sub={`Of ${plural(w.deals, "deal", "deals")}, ${WIN_WORDS[win].toLowerCase()}.`} />
        {r.revenue.billing ? <Tile label="Recurring revenue" value={usd(r.revenue.mrrCents)} sub={`Monthly. ${n0(r.revenue.pro)} on Pro.`} /> : <Tile label="Recurring revenue" value="Off" sub="Billing is not live yet." empty />}
      </div>

      <Card tag="Needs you" tone="amber" title={needs} line={r.gap.noPipeline ? `${n0(r.gap.walled)} of them hit 0 credits at an unlock. Ask the rest why.` : undefined} data="needs-you">
        {r.attention.some((x) => x.kind === "openedQuiet") ? (
          <button type="button" className="ap-btn" onClick={() => go("members", "openedQuiet")}>
            Members gone quiet
          </button>
        ) : null}
        <button type="button" className="ap-link" onClick={() => go("tools")}>
          <span>Claim your seat emails</span>
          <span className="ap-sub">Waiting for your Send</span>
        </button>
        <button type="button" className="ap-link" onClick={() => go("data")}>
          <span>Claims and name removals</span>
          <span className="ap-sub">{queue ? `${n0(queue)} waiting` : "None waiting"}</span>
        </button>
      </Card>

      <Card title="From signup to pipeline" line="Members grouped by the day they joined." data="overview-funnel">
        <Funnel
          label="From signup to pipeline"
          steps={[
            { label: "Joined on their own", n: w.funnel.signups },
            { label: "Opened a company", n: w.funnel.opened },
            { label: "Added to pipeline", n: w.funnel.pipeline },
          ]}
          foot={`${pctOf(w.funnel.pipeline, w.funnel.opened)} of openers have a pipeline entry`}
        />
      </Card>

      <Said tag="What's working" list={ins?.working ?? []} waiting={ins?.waiting ?? []} data="working" />
      <Said tag="What isn't" tone="amber" list={ins?.notWorking ?? []} data="not-working" />

      <button type="button" className="ap-card ap-strip wide" onClick={() => go("health")} data-ap-card="health-strip">
        <span className={`ap-dot${ok ? "" : " bad"}`} />
        <span className="ap-strip-t">{ok ? "Everything is running" : "Something needs a look"}</span>
        <span className="ap-sub">Health</span>
      </button>
    </div>
  );
}

/* ---------- Growth ---------- */

const shade = (p: number | null) => (p === null ? "none" : p >= 70 ? "s4" : p >= 40 ? "s3" : p >= 20 ? "s2" : "s1");

function Growth({ r, a, slots }: { r: PortalReport; a: Admin; slots: Slots }) {
  const [span, setSpan] = useState<"w4" | "w12" | "all">("w12");
  const weeks = span === "all" ? r.weeks : r.weeks.slice(span === "w4" ? -4 : -12);
  const last = r.weeks[r.weeks.length - 1];
  const moved = weeks.some((w) => w.advancing > 0);
  const credits = weeks.some((w) => w.earned || w.spent);
  const st = r.activation.steps;
  let drop = -1;
  let dropAt = -1;
  for (let i = 1; i < st.length; i++) if (st[i - 1].n - st[i].n > drop) (drop = st[i - 1].n - st[i].n), (dropAt = i);
  const fo = r.activation.firstOpen;
  const t = r.retention;
  const hb = t.habit;
  const v = r.revenue;
  const b = a.billing;
  const h = a.health;
  const net = r.network;
  const days2 = a.usageFunnel?.rows.find((x) => x.key === "days2")?.n.all ?? null;
  const [allInv, setAllInv] = useState(false);
  const log = net.inviteLog ?? [];
  const invShown = allInv ? log : log.slice(0, 8);
  const places = Object.entries(a.pro.byWhere).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
  const lv = a.lockedViews;
  return (
    <div className="ap-grid">
      {h?.retention ? <Whole><RetentionSignalsCard r={h.retention} /></Whole> : null}

      <Part>Week by week</Part>
      <div className="wide">
        <Seg value={span} options={[{ key: "w4", label: "4 weeks" }, { key: "w12", label: "12 weeks" }, { key: "all", label: "All time" }]} onPick={setSpan} label="Weeks shown" />
      </div>
      <Card title={moved ? "Members advancing a real opportunity" : "No deal has moved in these weeks"} line={moved ? "Each week. The number to grow." : undefined} data="trend-north">
        {moved ? <WeekBars weeks={weeks} value={(w) => w.advancing} label="Members advancing each week" say={(w) => `${n0(w.advancing)} ${w.advancing === 1 ? "member" : "members"}`} /> : null}
      </Card>
      <Card title="The funnel, week by week" line="The last number is this week." data="trend-funnel">
        {(
          [
            ["Joined", (w: WeekRow) => w.signups],
            ["Opened a company", (w: WeekRow) => w.opened],
            ["Added to pipeline", (w: WeekRow) => w.pipeline],
          ] as const
        ).map(([label, f]) => (
          <div key={label} className="ap-spark">
            <span className="ap-spark-l">{label}</span>
            <span className="ap-spark-bars" aria-hidden="true">
              {weeks.map((w) => (
                <span key={w.week} className={f(w) ? "" : "none"} style={{ height: `${(f(w) / Math.max(1, ...weeks.map(f))) * 100}%` }} />
              ))}
            </span>
            <b className="ap-spark-n">+{n0(last ? f(last) : 0)}</b>
          </div>
        ))}
      </Card>
      <Card title={credits ? "Credits earned and spent" : "No credits moved in these weeks"} line={credits ? "Earned should stay ahead of spent." : undefined} data="trend-credits">
        {credits ? (
          <>
            <WeekBars weeks={weeks} value={(w) => w.earned} second={(w) => w.spent} label="Credits earned and spent each week" say={(w) => `${n0(w.earned)} earned, ${n0(w.spent)} spent`} />
            <div className="ap-legend">
              <span>
                <i className="ap-sw" /> Earned
              </span>
              <span>
                <i className="ap-sw two" /> Spent
              </span>
            </div>
          </>
        ) : null}
        {h ? <CreditsByKind h={h} /> : null}
      </Card>

      <Part>Activation</Part>
      <Card title="The seven first actions" line={r.activation.of ? `How many of ${n0(r.activation.of)} members have done each one.` : "No member has signed in yet."} data="first-actions">
        {st.map((s, i) => (
          <div key={s.key} className="ap-step">
            <span className="ap-num">{i + 1}</span>
            <span className="ap-step-l">
              {s.label}
              <Bar n={s.n} of={r.activation.of} />
            </span>
            <b>{n0(s.n)}</b>
          </div>
        ))}
        {dropAt > 0 && drop > 0 ? <p className="ap-sub">{`The biggest drop is at step ${dropAt + 1}. Look there first.`}</p> : null}
        <Rows items={[["Finished onboarding", n0(a.members.onboarded)]]} />
        <HowThis>The seven actions are the order the journey asks for them. A member counts once they have done a step, whatever the order.</HowThis>
      </Card>
      <Card title={fo.n ? `${n0(fo.under10)} of ${n0(fo.n)} opened a company within 10 minutes` : "No new member has opened a company yet"} line={fo.n ? "Goal: 8 in 10 new members." : undefined} data="first-open">
        {fo.n ? (
          <div className="ap-grid2 flat">
            <div>
              <span className="ap-big">{n0(fo.median ?? 0)}</span> <span className="ap-sub">minutes, typical</span>
            </div>
            <div>
              <span className="ap-big">{n0(fo.slowest ?? 0)}</span> <span className="ap-sub">minutes, slowest</span>
            </div>
          </div>
        ) : null}
      </Card>
      {h ? <Outcomes h={h} /> : null}

      <Part>Retention</Part>
      <Card title={t.week2.of ? `${n0(t.week2.back)} of ${n0(t.week2.of)} came back in week two` : "No member has reached week two yet"} line={t.week2.of ? "Used Merlin again 7 to 14 days after joining." : undefined} data="week2">
        {days2 !== null ? <Rows items={[["Active on 2 or more days, all time", n0(days2)]]} /> : null}
      </Card>
      <Card title={t.cohorts.length ? "Coming back, by month joined" : "No one has joined on their own yet"} line={t.cohorts.length ? "Darker means more came back." : undefined} data="cohorts">
        {t.cohorts.length ? (
          <div className="ap-cohort" role="table" aria-label="Members who came back each week after joining, by month joined">
            <div role="row" className="ap-cohort-row head">
              <span role="columnheader">Month</span>
              {["Week 0", "Wk 1", "Wk 2", "Wk 3", "Wk 4"].map((x) => (
                <span key={x} role="columnheader">
                  {x}
                </span>
              ))}
            </div>
            {t.cohorts.map((c) => (
              <div key={c.month} role="row" className="ap-cohort-row">
                <span role="rowheader">
                  {new Date(`${c.month}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })} <span className="ap-sub">{n0(c.joined)}</span>
                </span>
                {c.weeks.map((p, i) => (
                  <span key={i} role="cell" className={`ap-cell ${shade(p)}`}>
                    {p === null ? "" : `${p}%`}
                  </span>
                ))}
              </div>
            ))}
          </div>
        ) : null}
      </Card>
      <Card title={hb.of ? "How many days a week they use it" : "No member has been here a full week yet"} line={hb.of ? "Three or more days a week is a habit." : undefined} data="habit">
        {hb.of
          ? (
              [
                ["0 days", hb.zero],
                ["1 to 2 days", hb.oneTwo],
                ["3 to 4 days", hb.threeFour],
                ["5+ days", hb.fivePlus],
              ] as const
            ).map(([k, n]) => (
              <div key={k} className="ap-hab">
                <span>{k}</span>
                <Bar n={n} of={hb.of} />
                <b>{n0(n)}</b>
              </div>
            ))
          : null}
      </Card>
      <Card title={t.stayers.of ? "What the ones who stay did first" : "No member has come back after week one yet"} line={t.stayers.of ? "What predicts staying becomes an activation step." : undefined} data="stayers">
        {t.stayers.of ? (
          <Rows
            items={[
              ["Added a company to pipeline", `${n0(t.stayers.pipeline)} of ${n0(t.stayers.of)}`],
              ["Opened warm paths", `${n0(t.stayers.network)} of ${n0(t.stayers.of)}`],
              ["Invited another fractional", `${n0(t.stayers.invite)} of ${n0(t.stayers.of)}`],
            ]}
          />
        ) : null}
      </Card>

      <Part>Revenue and credits</Part>
      <div className="ap-tiles wide">
        {v.billing ? <Tile label="Recurring revenue" value={usd(v.mrrCents)} sub={`Monthly. ${n0(v.pro)} on Pro.`} how="A yearly plan counts a twelfth. Plans set to end are left out." /> : <Tile label="Recurring revenue" value="Off" sub="Billing is not live yet." empty />}
        {v.billing ? <Tile label="Trials running" value={n0(v.trial)} sub={`${n0(v.trialsEnding10)} end in the next 10 days.`} /> : <Tile label="Trials running" value="Off" sub="Trials start once billing is live." empty />}
        {v.founding?.signups ? <Tile label="Founding members" value={n0(v.founding.signups)} sub={`${n0(v.founding.paid)} paying now.`} how="Joined through /founding, or tapped its button, while the offer was on." /> : null}
        <Tile label="Out of credits" value={n0(a.credits.atZero)} sub={`${n0(a.credits.low)} more with 1 to 3 left, ${n0(a.credits.median)} typical`} how="Only members who have signed in or joined are counted." />
        <Tile label="Facts added per unlock" value={a.activity.unlocks ? (a.activity.adds / a.activity.unlocks).toFixed(2) : "–"} sub={`${n0(a.activity.adds)} added, ${n0(a.activity.unlocks)} unlocked. Last 7 days: ${n0(a.activity.adds7)} added, ${n0(a.activity.unlocks7)} unlocked.`} how="The exchange stays healthy while members add at least as much as they unlock." />
      </div>
      <Card title="From signup to paid" data="paid-funnel">
        <Funnel
          label="From signup to paid"
          steps={[
            { label: "Joined on their own", n: v.funnel.members },
            { label: "Started a trial", n: v.funnel.trial },
            { label: "Went Pro", n: v.funnel.paid },
          ]}
          foot={v.trialsEnded ? `${n0(v.trialsPaid)} of ${n0(v.trialsEnded)} ended trials converted so far.` : "No trial has ended yet."}
        />
      </Card>
      {b ? (
        <Card title="Billing this month" data="billing">
          <Rows
            items={[
              ["On Free", n0(b.free)],
              ["Paused", n0(b.paused)],
              ["Paid plans that ended", n0(b.churnMonth)],
              ["Payments that failed", n0(v.billingProblems)],
              ["Paid", usd(b.paidMonthCents)],
              ["Top-ups", n0(b.topupsMonth)],
              ["Top-ups in all", `${n0(b.topups)} (${usd(b.topupCents)})`],
            ]}
          />
        </Card>
      ) : null}
      {h?.plans.billing ? (
        <Card title="After the trial" data="after-trial">
          <Rows
            items={[
              ["Joined through the beta link", n0(h.plans.beta?.signups ?? 0)],
              ["Of those, paid", `${n0(h.plans.beta?.converted ?? 0)} (${pctOf(h.plans.beta?.converted ?? 0, h.plans.beta?.signups ?? 0)})`],
              ["Found warm paths and drafted", n0(h.plans.lanes?.aha ?? 0)],
              ["Built a pipeline, no network", n0(h.plans.lanes?.halfway ?? 0)],
              ["Added seats or facts", n0(h.plans.lanes?.gave ?? 0)],
              ["Quiet", n0(h.plans.lanes?.quiet ?? 0)],
            ]}
          />
          <HowThis>Members whose trial ended into Free, by the first lane that applies.</HowThis>
        </Card>
      ) : null}
      <Card title="What members spend credits on" line="The last two lines are demand Merlin couldn't serve." data="spend">
        <Rows
          items={[
            ["Company unlocks", n0(v.spend.companyUnlocks)],
            ["Emails and phones", n0(v.spend.contactUnlocks)],
            ["Tried to unlock with 0 credits", n0(v.spend.walls)],
            ["Members it happened to", n0(a.walls.members)],
          ]}
        />
      </Card>
      {lv ? (
        <Card title="Locked companies opened" data="locked-views">
          <div className="ap-scroll">
            <table className="ap-table">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="sr-only">Measure</span>
                  </th>
                  <th scope="col" className="num">
                    7 days
                  </th>
                  <th scope="col" className="num">
                    30 days
                  </th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ["Views", n0(lv.views7), n0(lv.views30)],
                    ["Members who looked", n0(lv.members7), n0(lv.members30)],
                    ["Unlocked after a view", n0(lv.unlocked7), n0(lv.unlocked30)],
                    ["View to unlock", pctOf(lv.unlocked7, lv.views7), pctOf(lv.unlocked30, lv.views30)],
                  ] as const
                ).map(([k, x, y]) => (
                  <tr key={k}>
                    <th scope="row">{k}</th>
                    <td className="num">{x}</td>
                    <td className="num">{y}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <HowThis>A view is one member opening one locked company&apos;s record on one day. Counts only, never which company.</HowThis>
        </Card>
      ) : null}
      <Card title={a.pro.interested ? `${plural(a.pro.interested, "member asked", "members asked")} to hear about Pro` : "Nobody has asked about Pro yet"} line={a.pro.views ? `${pctOf(a.pro.interested, a.pro.views)} of the ${n0(a.pro.views)} who saw the offer.` : undefined} tag="Pro waitlist" data="pro-waitlist">
        {places.length ? <Rows items={places.map(([k, n]) => [placeName(k), n0(n)])} /> : null}
      </Card>
      <Card tag="Beta waitlist" title="Who asked for early access" data="beta-waitlist">
        <Rows items={SOON_KEYS.map((k) => [SOON_PAGE[k].name, n0(a.beta?.[k] ?? 0)] as [string, string])} />
        {SOON_KEYS.filter((k) => (a.betaWho?.[k]?.length ?? 0) > 0).map((k) => (
          <details key={k} className="ap-more" data-beta-who={k}>
            <summary>Who asked for {SOON_PAGE[k].name}</summary>
            <ul className="ap-who">
              {a.betaWho![k].map((x) => (
                <li key={`${x.email}-${x.at}`}>
                  <b>{x.name}</b>
                  <span className="ap-sub ap-ellip" title={x.email}>
                    {x.email}
                  </span>
                  <span className="ap-sub">{x.at.slice(0, 10)}</span>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </Card>

      <Part>Invites and the network</Part>
      <Card tag={net.invites.invited && net.invites.accepted * 4 < net.invites.invited ? "Needs you" : undefined} tone="amber" title={net.invites.invited ? `${n0(net.invites.accepted)} of ${plural(net.invites.invited, "invitation was", "invitations were")} accepted` : "No invitations sent yet"} data="invite-loop">
        <Funnel
          label="The invite loop"
          steps={[
            { label: "Invited", n: net.invites.invited },
            { label: "Accepted", n: net.invites.accepted },
            { label: "Invited back", n: net.invites.invitedBack },
          ]}
        />
        {h ? (
          <Rows
            items={[
              ["Emailed by Merlin", n0(h.favorInvites?.emailed ?? 0)],
              ["Opened", n0(h.favorInvites?.opened ?? 0)],
            ]}
          />
        ) : null}
        <HowThis>Invitations counted members sent another fractional. Invited back: someone who joined through one and then invited someone. Test accounts&apos; invitations show in the list but never in a number.</HowThis>
      </Card>
      {h ? (
        <Card title="Other ways in" data="ways-in">
          <Rows
            items={[
              ["Seat holders invited", n0(h.invites.sent)],
              ["Joined through that invite", n0(h.invites.joined)],
              ["Invite bonus paid", `${plural(h.invites.bonusMembers, "member", "members")}, ${plural(h.invites.bonusCredits, "credit", "credits")}`],
              ["Visits from Sent with Merlin", n0(h.sentLinks?.visits ?? 0)],
              ["Sign-ups from Sent with Merlin", n0(h.sentLinks?.joins ?? 0)],
              ...(h.sentLinks?.by ?? []).filter((x) => x.visits || x.joins).map((x) => [`From a ${x.src === "sign" ? "signed copy" : x.src}`, `${n0(x.visits)} visits, ${n0(x.joins)} sign-ups`] as [string, string]),
            ]}
          />
        </Card>
      ) : null}
      <Whole>
        <ScheduledCard Card={Card} Rows={Rows} counts={h?.scheduled ?? null} />
        <MonthlyInviteCard Card={Card} Rows={Rows} counts={h?.monthlyInvite ?? null} />
      </Whole>
      <Card title="Does the network make Merlin better?" line="Each line names exactly who it counts." data="network-better">
        <Rows
          items={[
            ["Fractionals connected with each other", n0(net.pairs)],
            ...(h ? [["Of those pairs, told about each other", n0(h.favorInvites?.told ?? 0)] as [string, string]] : []),
            ["Pods active this week", net.podsActive === null ? <span key="p" className="ap-sub">Pods are off</span> : n0(net.podsActive)],
          ]}
        />
      </Card>
      {r.rnLink ? (
        <Card tag="Revenue Nomad" title="Revenue Nomad link" line={r.rnLink.on ? undefined : "The link is off."} data="rn-link">
          <Rows
            items={[
              ["Checked", n0(r.rnLink.checked)],
              ["Found", n0(r.rnLink.found)],
              ["Imported", n0(r.rnLink.imported)],
              ["Seats added", n0(r.rnLink.seats)],
            ]}
          />
          <HowThis>Counted members only. Checked: Merlin looked up their own email. Found: an operator on Revenue Nomad. Imported: they tapped Add to Merlin. No names or emails here.</HowThis>
        </Card>
      ) : null}
      {slots["growth.network"]}
      <Card wide title="Every invitation, newest first" line={log.length ? undefined : "No invitations yet."} data="invite-log">
        {invShown.map((x, i) => (
          <div key={`${x.byId}-${x.at}-${i}`} className="ap-person ap-inv" data-invite-row="">
            <span className="ap-av">{initials(x.by)}</span>
            <span className="ap-inv-who">
              <span className="ap-person-n">{`${x.by} invited ${x.to}`}</span>
              <span className="ap-sub">{`${x.how}, ${ago(x.at, Date.parse(r.at))}`}</span>
              <span className="ap-inv-tags">
                {x.byTest ? <span className="ap-tag">Test</span> : null}
                <span className={`ap-tag${x.joined ? " lime" : ""}`}>{x.joined ? `Joined as ${x.joined}` : x.status}</span>
              </span>
            </span>
          </div>
        ))}
        {log.length > invShown.length ? (
          <button type="button" className="ap-btn ghost" onClick={() => setAllInv(true)}>
            {`Show all ${n0(log.length)}`}
          </button>
        ) : null}
      </Card>

      <Part>What brings members back</Part>
      {a.radar ? (
        <Card title={FEATURE_NAME} line={`${plural(a.radar.on, "member has", "members have")} it on.`} data="radar">
          <Rows
            items={[
              ["Turned it off", n0(a.radar.off)],
              ["Sent today", n0(a.radar.sentToday)],
              ["Sent, 7 days", n0(a.radar.sent7)],
              ["Opened, 7 days", n0(a.radar.opens7)],
              ["Clicks, 7 days", n0(a.radar.clicks7)],
              ["Clicks in all", n0(a.radar.clicks)],
              ["Last run", stamp(a.radar.lastRunAt)],
            ]}
          />
        </Card>
      ) : null}
      <Card title={a.digest.enabled ? "The weekly email is on" : "The weekly email is off"} line={a.digest.enabled ? undefined : "It starts once email sending is set up."} data="digest">
        <Rows
          items={[
            ["Last sent", stamp(a.digest.lastSentAt)],
            ["Emails sent", n0(a.digest.sent)],
            ["Members who turned it off", n0(a.digest.optedOut)],
          ]}
        />
      </Card>
      {a.integrations ? (
        <Card title="Alerts in Slack" line={`${plural(a.integrations.slackConnected, "member is", "members are")} connected.`} data="slack">
          <Rows
            items={[
              ["Members with a webhook", n0(a.integrations.webhookConnected)],
              ["Role alerts sent", n0(a.integrations.sent.roles)],
              ["Message alerts sent", n0(a.integrations.sent.message)],
              ["Seat alerts sent", n0(a.integrations.sent.seat)],
              [`${FEATURE_NAME} posts sent`, n0(a.integrations.sent.radar ?? 0)],
              ["Tests sent", n0(a.integrations.sent.test)],
              ["Posts that failed", n0(a.integrations.failed)],
              ["Connections that stopped", n0(a.integrations.broken)],
            ]}
          />
        </Card>
      ) : null}

      <NotMeasured
        items={[
          ["Release markers", "Releases aren't saved with a date, so the weekly charts have no markers."],
          ["Where people stop", "Merlin doesn't save the last screen before someone leaves."],
          ["Why openers didn't add a company", "Poor fit, no buyer found or an unclear next step: none is saved."],
          ["Members with a warm path to a company", "Warm paths aren't counted per member yet."],
          ["Reach together", "What pods reach as a group isn't counted."],
          ["Ultra interest, role based agents", "Nobody can ask for Ultra yet."],
        ]}
      />
    </div>
  );
}

/* ---------- Members ---------- */

const REASON_WORDS: Record<string, string> = {
  created: "Made in Admin as a test member",
  team: "Yours or your team's",
  noMail: "Its address can't receive mail",
  marked: "You marked it",
};

function Members({ r, open, focus, slots, go, view, setView }: { r: PortalReport; open: (id: string) => void; focus: AttentionKind | null; slots: Slots; go: (k: SectionKey, f?: AttentionKind, test?: boolean) => void; view: "members" | "test"; setView: (v: "members" | "test") => void }) {
  const [all, setAll] = useState(false);
  const rows = focus ? r.attention.filter((x) => x.kind === focus) : r.attention;
  const quiet = r.attention.filter((x) => x.kind === "openedQuiet").length;
  const shown = all ? rows : rows.slice(0, 6);
  const t = r.testAccounts;
  const net = r.network;
  return (
    <div className="ap-grid">
      <div className="wide">
        <Seg
          value={view}
          options={[
            { key: "members", label: "Members" },
            { key: "test", label: "Test accounts" },
          ]}
          onPick={setView}
          label="Members or test accounts"
        />
      </div>
      {view === "members" ? (
        <>
          <Card tag="Needs attention" tone="amber" title={rows.length ? (focus === "openedQuiet" || (!focus && quiet === rows.length) ? `${plural(rows.length, "member", "members")} opened a company and went quiet` : `${plural(rows.length, "member needs", "members need")} a look`) : "No member needs a look right now"} line={rows.length ? "Reach out with one plain question." : undefined} data="attention">
            {shown.map((x) => (
              <button key={x.memberId} type="button" className="ap-person" onClick={() => open(x.memberId)}>
                <span className="ap-av">{initials(x.name)}</span>
                <span className="ap-person-who">
                  <span className="ap-person-n">{x.name}</span>
                  <span className="ap-sub">{x.why}</span>
                </span>
                <span className="ap-person-r">
                  <span className={`ap-tag${x.plan === "Pro" ? " lime" : x.plan === "Trial" ? " amber" : ""}`}>{x.plan}</span>
                  <span className="ap-sub">{ago(x.lastActive, Date.parse(r.at))}</span>
                </span>
              </button>
            ))}
            {rows.length > shown.length ? (
              <button type="button" className="ap-btn ghost" onClick={() => setAll(true)}>
                {`Show all ${n0(rows.length)}`}
              </button>
            ) : null}
          </Card>
          <Card title={net.inviters.length ? "Who brings people in" : "No member has sent an invite yet"} line={net.inviters.length ? "A person to thank, never a public list." : undefined} data="inviters">
            {net.inviters.map((x) => (
              <button key={x.memberId} type="button" className="ap-person" onClick={() => open(x.memberId)}>
                <span className="ap-av">{initials(x.name)}</span>
                <span className="ap-person-n">{x.name}</span>
                <span className="ap-sub">{`${n0(x.sent)} sent, ${n0(x.joined)} joined`}</span>
              </button>
            ))}
          </Card>
          {slots["members.list"]}
          {slots["members.adds"]}
        </>
      ) : (
        <>
          <Card tag="Test accounts" title="Left out of every number in the portal" line="Listed so you can still see how each flow behaves." wide data="test-list">
            {t.rows.length ? (
              t.rows.map((x) => (
                <button key={x.memberId} type="button" className="ap-person" onClick={() => open(x.memberId)} data-test-account>
                  <span className="ap-av">{initials(x.name)}</span>
                  <span className="ap-person-who">
                    <span className="ap-person-n">{x.name}</span>
                    <span className="ap-sub">{x.reasons.map((k) => REASON_WORDS[k]).join(". ")}</span>
                  </span>
                  <span className="ap-person-r">
                    <span className="ap-tag">{x.plan}</span>
                    <span className="ap-sub">{ago(x.lastActive, Date.parse(r.at))}</span>
                  </span>
                </button>
              ))
            ) : (
              <p className="ap-sub">No test accounts yet.</p>
            )}
          </Card>
          <Card title="What the rule is" line="Yours, your team's, an address that can't get mail, or one you mark." data="test-rule">
            <HowThis>An account counts as a test account when it was made in Admin as a test member, when it is yours or your team&apos;s (an admin), when its address can never receive mail, or when you mark it. Mark one from its page. It leaves every chart at once and can come back. Everywhere else in Merlin it works and shows as before.</HowThis>
            <button type="button" className="ap-btn ghost" onClick={() => go("tools")}>
              Create a test member
            </button>
          </Card>
          <Card title="Test accounts' own funnel" line="Counted here, never in the main funnel." data="test-funnel">
            <Funnel
              label="Test accounts' own funnel"
              steps={[
                { label: "Signed up", n: t.funnel.signups },
                { label: "Opened a company", n: t.funnel.opened },
                { label: "Added to pipeline", n: t.funnel.pipeline },
              ]}
            />
          </Card>
        </>
      )}
    </div>
  );
}

function MemberPage({ id, back, go, at }: { id: string; back: () => void; go: (k: SectionKey) => void; at: number }) {
  const [m, setM] = useState<MemberDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    setM(null);
    void (async () => {
      const r = await fetch(`${API}?member=${encodeURIComponent(id)}`, { headers: { accept: "application/json" } }).catch(() => null);
      const j = (await r?.json().catch(() => null)) as { member?: MemberDetail; error?: string } | null;
      if (!live) return;
      if (!r?.ok || !j?.member) setError(j?.error ?? "This member's page didn't load. Refresh the page.");
      else setM(j.member);
    })();
    return () => {
      live = false;
    };
  }, [id]);
  const mark = async (on: boolean) => {
    setBusy(true);
    const r = await fetch("/api/admin/test-accounts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ memberId: id, mark: on }) }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { member?: MemberDetail; error?: string } | null;
    setBusy(false);
    if (!r?.ok || !j?.member) setError(j?.error ?? "That didn't go through. Try again.");
    else {
      setError(null);
      setM(j.member);
    }
  };
  const first = m?.name.split(/\s+/)[0] ?? "";
  const other = m ? m.reasons.filter((x) => x !== "marked") : [];
  return (
    <div className="ap-grid">
      <div className="wide">
        <button type="button" className="ap-back" onClick={back}>
          Back to members
        </button>
      </div>
      {error ? (
        <p className="ap-sub wide" role="status">
          {error}
        </p>
      ) : null}
      {!m ? (
        error ? null : <p className="ap-sub wide">Loading this member</p>
      ) : (
        <>
          <div className="ap-head wide" data-member-head>
            <span className="ap-av big">{initials(m.name)}</span>
            <span>
              <h2 className="ap-h1">{m.name}</h2>
              <span className="ap-sub">{`${m.plan}. ${m.joined ? `Joined ${ago(m.joined, at).toLowerCase()}.` : "On the first member list."}${m.closed ? " Closed." : ""}`}</span>
              {m.email ? <span className="ap-sub ap-mail">{m.email}</span> : null}
            </span>
          </div>
          {m.attention ? (
            <Card tag="Needs attention" tone="amber" title={m.attention.why} line={`Last seen ${ago(m.lastActive, at).toLowerCase()}.`} data="member-attention">
              {m.email ? (
                <a className="ap-btn" href={`mailto:${m.email}`}>
                  {`Email ${first}`}
                </a>
              ) : null}
            </Card>
          ) : null}
          <Card title="What they did" line={m.timeline.length ? undefined : "Nothing saved yet."} data="member-timeline">
            {m.timeline.map((e, i) => (
              <div key={i} className="ap-tl">
                <span className="ap-sub">{ago(e.at, at)}</span>
                <span>{e.what}</span>
              </div>
            ))}
          </Card>
          <div className="ap-tiles">
            <Tile label="Credits" value={n0(m.credits.earned - m.credits.spent)} sub={`Earned ${n0(m.credits.earned)}, spent ${n0(m.credits.spent)}.`} />
            {m.trialDays !== null ? <Tile label="Trial" value={n0(m.trialDays)} sub="Days left." /> : <Tile label="Plan" value={m.plan} />}
          </div>
          <Card title="Account" data="member-account">
            <Rows
              items={[
                ["Plan", m.plan],
                ["Counted in the portal", m.counted ? "Yes" : "No"],
                ...(m.reasons.length ? [["Why not", m.reasons.map((k) => REASON_WORDS[k]).join(". ")] as [string, string]] : []),
              ]}
            />
            {m.marked ? (
              <button type="button" className="ap-btn ghost" disabled={busy} onClick={() => void mark(false)} data-unmark>
                Unmark as a test account
              </button>
            ) : (
              <button type="button" className="ap-btn ghost" disabled={busy} onClick={() => void mark(true)} data-mark>
                Mark as a test account
              </button>
            )}
            <p className="ap-sub">{m.marked && other.length ? "Still a test account after unmarking: see Why not." : "A test account leaves every chart at once. You can undo it."}</p>
          </Card>
          <Card tag="Careful" tone="amber" title="Close this account" line="Removes them from Merlin and everything they added." data="member-close">
            <button type="button" className="ap-btn ghost" onClick={() => go("tools")}>
              Go to Close an account
            </button>
          </Card>
        </>
      )}
    </div>
  );
}

/* ---------- Data ---------- */

function DataQuality({ r, a, slots }: { r: PortalReport; a: Admin; slots: Slots }) {
  const d = r.data;
  const exact = d.revenueOnFile ? Math.round((d.revenueExact / d.revenueOnFile) * 100) : null;
  const h = a.health;
  const rm = a.radarModel;
  return (
    <div className="ap-grid">
      {exact !== null && exact < 50 ? (
        <Card tag="Needs you" tone="amber" title="Revenue is on file mostly as ranges" line={`${exact}% of revenue on file is one exact figure.`} data="revenue-ranges">
          <HowThis>A search for an exact revenue can only say possible when the figure on file is a range.</HowThis>
        </Card>
      ) : null}
      <Card title={d.companies ? "How complete is each fact" : "No companies on file yet"} line={d.companies ? `Share of ${n0(d.companies)} companies with the fact on file.` : undefined} data="coverage">
        {d.fields.map((f) => (
          <div key={f.key} className="ap-hab">
            <span>{f.label}</span>
            <Bar n={f.n} of={d.companies} />
            <b>{pctOf(f.n, d.companies)}</b>
          </div>
        ))}
      </Card>
      {slots["data.accuracy"]}
      <Card title="Waiting on a person" data="waiting">
        <Rows
          items={[
            ["Seats waiting to be confirmed", n0(a.pendingSeats?.length ?? 0)],
            ["Claims waiting for you", n0(a.names?.claims.length ?? 0)],
            ["Remove my name requests", n0(a.names?.forget?.length ?? 0)],
            ["Wrong or outdated reports, 30 days", n0(d.reports30)],
          ]}
        />
      </Card>
      {a.freshness ? <Freshness x={a.freshness} /> : null}
      {h ? <FactsByWeek h={h} /> : null}
      <Card title="What members unlock most" data="top-unlocked">
        <Ranked items={a.topUnlocked} empty="Nothing has been unlocked yet." />
      </Card>
      <Card title="What members add most" data="top-added">
        <Ranked items={a.topAdded} empty="Nothing has been added yet." />
      </Card>
      <Card title="Members' own seats and rates" data="seats-rates">
        <Rows
          items={[
            ["Members matched to a seat", n0(a.seats.linkedMembers)],
            ["Facts still missing on those seats", n0(a.seats.factsMissing)],
            ["Rates on seats", n0(a.benchmarks.memberRates)],
            ["Rates shared privately", n0(a.benchmarks.privateRates)],
            ["Rates from the Rate Index", n0(a.benchmarks.indexRates)],
          ]}
        />
      </Card>
      {rm ? (
        <Card wide title={`${FEATURE_NAME}: what the data says`} data="radar-model">
          <Rows
            cols
            items={[
              ["Seat-to-seat transitions on file", n0(rm.transitions)],
              ["Companies they come from", n0(rm.companies)],
              ...rm.byStage.map((x): [string, string] => [`At ${x.stage}`, n0(x.n)]),
              ...rm.top.map((x): [string, string] => [`${x.from} then ${x.to}`, n0(x.n)]),
              ["Companies with ownership on file", n0(rm.facts.ownership)],
              ["Seats with why now", n0(rm.facts.whyNow)],
              ["Seats with why it ended", n0(rm.facts.endReason)],
              ["Seats with revenue then", n0(rm.facts.revenueThen)],
              ["Seats with employees then", n0(rm.facts.employeesThen)],
              ["Seats with who introduced them (never shown)", n0(rm.facts.introducedBy)],
              ["Companies whose sales hires are counted", n0(rm.salesBuild.companies)],
              ["Sales builds seen", n0(rm.salesBuild.rises)],
              ["Leaders gone from a website (180 days)", n0(rm.departures)],
            ]}
          />
          <HowThis>Each next seat moves the research&apos;s priors a little. About 30 in a cell before it can be trusted on its own.</HowThis>
        </Card>
      ) : null}
      {slots["data.requests"] ? <Part>Requests</Part> : null}
      {slots["data.requests"]}
      {slots["data.jobs"] ? <Part>Where the data comes from</Part> : null}
      {slots["data.jobs"]}
    </div>
  );
}

/* ---------- Health ---------- */

/** Nothing wrong with the site, its answers or the disk. */
export const healthy = (a: Admin, up: boolean) => up && (a.errors?.now.errors ?? 0) === 0 && !a.storage?.warn;
function SystemHealth({ a, up, early }: { a: Admin; up: boolean; early?: PortalReport["early"] }) {
  const errs = a.errors?.now.errors ?? 0;
  const ok = healthy(a, up);
  const u = a.health?.usage;
  const ai = a.health?.ai;
  return (
    <div className="ap-grid">
      <Card wide tag={ok ? "Healthy" : "Needs you"} tone={ok ? "" : "amber"} title={ok ? "Everything is running" : "Something needs a look"} line={up ? "Site, saved data and the disk all answer." : "The site, saved data or the disk didn't answer."} data="status" />
      {a.storage ? <Storage s={a.storage} /> : null}
      {a.errors ? <ServerErrors e={a.errors} /> : null}
      {early ? (
        <Card title="Case studies before their privacy day" line="Dec 31, 14:30 UTC to Jan 1, 12:00 UTC" data="early-cases">
          <Rows
            items={[
              ["Links with reading time kept", n0(early.links)],
              ["Seconds of reading kept", n0(early.seconds)],
              ["Companies added, at most", n0(early.companies)],
            ]}
          />
        </Card>
      ) : null}
      <Card title={u ? (u.heavy ? `${plural(u.heavy, "member", "members")} past the heavy line today` : "No heavy usage today") : "No usage counted yet"} data="usage">
        {u ? (
          <Rows
            items={[
              ["Members who read today", n0(u.readers)],
              ["Members a limit stopped", n0(u.trippedMembers)],
              ["Stopped: table", n0(u.trips.table)],
              ["Stopped: company records", n0(u.trips.company)],
              ["Stopped: people and Fractionals", n0(u.trips.people)],
              ["Stopped: the connector", n0(u.trips.mcp)],
              ["Companies opened in trials today", n0(u.trialOpens)],
              ["Trials at today's limit", n0(u.trialCapped)],
            ]}
          />
        ) : null}
        {u ? <HowThis>{`The heavy line is ${n0(u.limits.heavyDay)} reads a day. Limits: ${n0(u.limits.perMinute)} reads a minute and ${n0(u.limits.perHour)} an hour per member. Counted on this server since it started.`}</HowThis> : null}
      </Card>
      {a.finds ? (
        <Card title="Lookups by exact name, 24 hours" data="finds">
          <Rows
            items={[
              ["Companies looked up", n0(a.finds.today)],
              ["Members who looked one up", n0(a.finds.members)],
              ["Members at their daily limit", n0(a.finds.atCap)],
              ["Lookups with no match", n0(a.finds.misses)],
              ["Members at the no-match limit", n0(a.finds.missCap)],
            ]}
          />
        </Card>
      ) : null}
      {ai ? (
        <Card title="Drafting this month" line={`Estimated cost $${(ai.micros / 1_000_000).toFixed(2)}.`} data="ai">
          <Rows
            items={[
              ["Drafting calls", n0(ai.calls)],
              ["Tokens in", n0(ai.inTok)],
              ["Tokens out", n0(ai.outTok)],
              ["Proposal packs sold", n0(ai.packsSold)],
              ["Members past half their allowance", n0(ai.past50)],
              ["Members past 90%", n0(ai.past90)],
              ["Members at their allowance", n0(ai.past100)],
              ...(ai.sow ? ([["SOW reading", ai.sow.spent]] as [string, string][]) : []),
            ]}
          />
          {ai.sow ? <HowThis>{`One SOW, on average: ${ai.sow.each}`}</HowThis> : null}
        </Card>
      ) : null}
      <NotMeasured items={[["Slow pages", "Page load times aren't saved, so there is no slow-page count."]]} />
    </div>
  );
}

/* ---------- Tools ---------- */

function Tools({ slots }: { slots: Slots }) {
  return (
    <div className="ap-grid">
      {slots["tools.starter"]}
      {slots["tools.tests"]}
      {slots["tools.close"]}
      {slots["tools.jobs"]}
      <Card title="Download a backup" line="Every record Merlin keeps, as one file." data="backup">
        <a className="ap-btn ghost" href="/api/table?export=1" download>
          Download backup
        </a>
      </Card>
    </div>
  );
}

/* ---------- the shell ---------- */

function readTab(): SectionKey {
  try {
    const v = sectionOf(sessionStorage.getItem(TAB_KEY));
    if (v) return v;
  } catch {
    /* no storage: start on Story */
  }
  return "story";
}

/** `a`: GET /api/admin/metrics (app/post/Admin.tsx reads it), null until it is in; `failed`: why it is not. */
export function AdminPortal({ a, failed, slots: makeSlots }: { a: AdminStats | null; failed?: string | null; slots: MakeSlots }) {
  const [tab, setTab] = useState<SectionKey>("story");
  const [member, setMember] = useState<string | null>(null);
  const [focus, setFocus] = useState<AttentionKind | null>(null);
  const [membersView, setMembersView] = useState<"members" | "test">("members");
  const [win, setWin] = useState<PortalWindow>("all");
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setTab(readTab()), []);
  const load = useCallback(async () => {
    const r = await fetch(API, { headers: { accept: "application/json" } }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as (Data & { error?: string }) | null;
    if (!r?.ok || !j?.report) setError(j?.error ?? "The admin numbers didn't load. Refresh the page.");
    else {
      setError(null);
      setData({ report: j.report, up: j.up });
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const go = useCallback((k: SectionKey, f?: AttentionKind, test = false) => {
    const to = sectionOf(k) ?? "story";
    setTab(to);
    setMember(null);
    setFocus(f ?? null);
    setMembersView(test ? "test" : "members");
    try {
      sessionStorage.setItem(TAB_KEY, to);
    } catch {
      /* fine without it */
    }
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }, []);
  const open = useCallback((id: string) => {
    setTab("members");
    setMember(id);
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }, []);
  const r = data?.report;
  const slots = useMemo(() => makeSlots(open, r?.flags), [makeSlots, open, r]);
  const today = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });

  let body: ReactNode = null;
  if (r && (a || member || tab === "members" || tab === "tools")) {
    if (member) body = <MemberPage id={member} back={() => (setMember(null), void load())} go={go} at={Date.parse(r.at)} />;
    else if (tab === "story") body = <Story r={r} a={a!} up={data!.up} go={go} win={win} setWin={setWin} />;
    else if (tab === "growth") body = <Growth r={r} a={a!} slots={slots} />;
    else if (tab === "members") body = <Members r={r} open={open} focus={focus} slots={slots} go={go} view={membersView} setView={setMembersView} />;
    else if (tab === "data") body = <DataQuality r={r} a={a!} slots={slots} />;
    else if (tab === "health") body = <SystemHealth a={a!} up={data!.up} />;
    else if (tab === "tools") body = <Tools slots={slots} />;
  } else if (tab === "tools") body = <Tools slots={slots} />;

  return (
    <div className="page-wide ap" data-admin-portal>
      <div className="ap-top">
        <div className="ap-top-in">
          <PageHead className="ap-title" title="Merlin Admin" actions={<span className="ap-date">{today}</span>} />
          <nav className="ap-tabs" aria-label="Admin sections">
            {SECTIONS.map((s) => (
              <button key={s.key} type="button" className={`ap-tab${tab === s.key ? " on" : ""}`} aria-current={tab === s.key ? "page" : undefined} onClick={() => go(s.key)} data-admin-tab={s.key}>
                {s.label}
              </button>
            ))}
          </nav>
        </div>
      </div>
      <div className="ap-pad">
        <button type="button" className="ap-chip" onClick={() => go("members", undefined, true)} data-test-chip>
          <span>{r ? `${plural(r.testCount, "test account is", "test accounts are")} left out of every number` : "Test accounts are left out of every number"}</span>
          <span className="ap-chip-go">View them</span>
        </button>
        {error ?? failed ? (
          <p className="ap-sub" role="status">
            {error ?? failed}
          </p>
        ) : null}
        {!body && !error && !failed ? <p className="ap-sub">Loading the numbers</p> : null}
        {body}
      </div>
    </div>
  );
}

/* ---------- for the new admin (app/post/admin3) ---------- */

/** Some of a tab's cards, or all of it, as they are here. */
export function OldCards({ only, children }: { only?: readonly string[]; children: ReactNode }) {
  return (
    <div className="ap">
      <Only.Provider value={only ?? null}>{children}</Only.Provider>
    </div>
  );
}
export const OLD_PARTS = { Growth, Members, DataQuality, SystemHealth, Tools, MemberPage, Card, Rows };

/** Each tab on its own, for scripts/test-admin2.mts (drawn without the shell's fetch). */
export const PORTAL_SECTIONS = { Story, Growth, Members, DataQuality, SystemHealth, Tools };
/** The cards that read Health, for scripts/test-health.mts. */
export const HEALTH_CARDS = { Said, Outcomes, CreditsByKind, FactsByWeek };
