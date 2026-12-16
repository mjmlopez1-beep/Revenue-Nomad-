"use client";

/**
 * Health, at the top of Pilot metrics: what's working and what isn't, in plain sentences, then the
 * numbers behind them (AdminStats.health, lib/health.ts). Counts only: never a name. Every table
 * has "Copy as CSV", which copies it to the clipboard (no download).
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { AdminStats } from "@/lib/tableTypes";
import type { FunnelWindow } from "@/lib/funnel";

/** The usage funnel's windows (lib/funnel.ts FUNNEL_WINDOWS), kept here so the page loads nothing from the server's files. */
const FUNNEL_WINDOWS: { key: FunnelWindow; label: string }[] = [
  { key: "d7", label: "Last 7 days" },
  { key: "d30", label: "Last 30 days" },
  { key: "all", label: "All time" },
];
import { Num } from "../ui/shared";
import { SortHeader, useSort, type SortCol } from "../ui/sortable";

type Health = NonNullable<AdminStats["health"]>;
type Share = Health["cohorts"][number]["w1"];

const n0 = (n: number) => n.toLocaleString("en-US");
const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "–");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthName = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1] ?? ym} ${ym.slice(0, 4)}`;
const weekName = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1] ?? ""} ${Number(d.slice(8, 10))}`;
const shareText = (x: Share) => (x.of ? `${pct(x.back, x.of)} (${n0(x.back)}/${n0(x.of)})` : "–");

/** One CSV field: quoted when it holds a comma, a quote or a line break. */
const csvField = (v: string | number) => {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (head: string[], rows: (string | number)[][]) => [head, ...rows].map((r) => r.map(csvField).join(",")).join("\n");

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers, or a page without clipboard permission: a hidden field and the copy command.
    try {
      const t = document.createElement("textarea");
      t.value = text;
      t.setAttribute("readonly", "");
      t.style.position = "fixed";
      t.style.opacity = "0";
      document.body.appendChild(t);
      t.select();
      const ok = document.execCommand("copy");
      t.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function CopyCsv({ csv, what }: { csv: () => string; what: string }) {
  const [said, setSaid] = useState<string | null>(null);
  return (
    <span className="tp-hl-copy">
      <button
        type="button"
        className="btn btn-sm"
        aria-label={`Copy ${what} as CSV`}
        onClick={async () => {
          const ok = await copyText(csv());
          setSaid(ok ? "Copied" : "Couldn't copy");
          setTimeout(() => setSaid(null), 2000);
        }}
      >
        Copy as CSV
      </button>
      <span className="tp-small muted" role="status">
        {said}
      </span>
    </span>
  );
}

export function HCard({ title, span = 3, children, action }: { title: string; span?: 2 | 3 | 6; children: ReactNode; action?: ReactNode }) {
  return (
    <section className={`tp-card tp-pm-card tp-pm-span${span}`}>
      <div className="tp-pm-card-top">
        <h2 className="tp-card-h">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A table with a header row, a label column and number columns, and its Copy as CSV. */
function HTable({ title, span = 3, head, rows: given, csv, foot }: { title: string; span?: 3 | 6; head: string[]; rows: { label: string; cells: string[] }[]; csv: (string | number)[][]; foot?: ReactNode }) {
  // Click a header to sort by it, both ways: the label column A to Z, the counts high to low ("–" last).
  const cols = useMemo((): SortCol<{ label: string; cells: string[] }>[] => head.map((h, i) => (i ? { key: `c${i - 1}`, label: h, kind: "number", get: (r) => r.cells[i - 1] } : { key: "label", label: h || "Row", get: (r) => r.label })), [head]);
  const hs = useSort(given, cols, { storageKey: `health.${title}` });
  const rows = hs.rows;
  return (
    <HCard title={title} span={span} action={<CopyCsv what={title.toLowerCase()} csv={() => toCsv(head, csv)} />}>
      <div className="tp-pm-scroll">
        <table className="tp-pm-table">
          <thead>
            <tr>
              {head.map((h, i) => (
                <SortHeader key={h} s={hs} k={i ? `c${i - 1}` : "label"} className={i ? "num" : undefined}>
                  {h}
                </SortHeader>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}>
                <th scope="row">{r.label}</th>
                {r.cells.map((c, i) => (
                  <td key={i} className="num">
                    <Num>{c}</Num>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {foot && <p className="tp-small muted tp-pm-foot">{foot}</p>}
    </HCard>
  );
}

function Said({ title, tone, list, none }: { title: string; tone: "good" | "bad"; list: Health["insights"]["working"]; none: string }) {
  return (
    <HCard title={title}>
      {list.length ? (
        <ol className={`tp-hl-said tp-hl-${tone}`}>
          {list.map((x) => (
            <li key={x.text}>
              <span className="tp-hl-said-t">{x.text}</span>
              <span className="tp-hl-said-d">{x.detail}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="tp-small muted">{none}</p>
      )}
    </HCard>
  );
}

type Signal = NonNullable<Health["retention"]>["signals"][number];
const targetWords = (t: Signal["target"]) => (t.op === "atLeast" ? `${t.pct}%` : t.op === "over" ? `Over ${t.pct}%` : `Under ${t.pct}%`);
const pctWords = (p: number) => `${p.toLocaleString("en-US", { maximumFractionDigits: 1 })}%`;
const STATUS_WORDS: Record<Signal["status"], string> = { met: "On target", missed: "Below target", none: "Nobody to count yet", untracked: "Not tracked yet" };

/** Retention signals (lib/health.ts retentionSignals): each one's value now against its target. Counts only, never who. */
export function RetentionSignalsCard({ r }: { r: NonNullable<Health["retention"]> }) {
  return (
    <HCard title="Retention signals" span={6}>
      <div className="tp-pm-scroll">
        <table className="tp-pm-table tp-hl-ret">
          <thead>
            <tr>
              <th scope="col">Signal</th>
              <th scope="col" className="num">
                Now
              </th>
              <th scope="col" className="num">
                Target
              </th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {r.signals.map((x) => (
              <tr key={x.key} data-signal={x.key} data-status={x.status}>
                <th scope="row">
                  <span className="tp-hl-ret-l">{x.label}</span>
                  <span className="tp-hl-ret-d">{x.note}</span>
                </th>
                <td className={`num${x.status === "untracked" ? " tp-pm-none" : ""}`}>
                  <Num>{x.status === "untracked" ? "Not tracked yet" : x.pct === null ? "–" : `${pctWords(x.pct)} (${n0(x.n ?? 0)} of ${n0(x.of ?? 0)})`}</Num>
                </td>
                <td className="num">
                  <Num>{targetWords(x.target)}</Num>
                </td>
                <td>
                  <span className={`tp-hl-ret-s tp-hl-ret-${x.status}`}>{STATUS_WORDS[x.status]}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="tp-small muted tp-pm-foot">
        Left for a good reason (a full-time role, or enough clients): {r.leftGood.of ? `${pctWords(Math.round((r.leftGood.n / r.leftGood.of) * 1000) / 10)} (${n0(r.leftGood.n)} of ${n0(r.leftGood.of)})` : "–"}. Accounts closed without a reason:{" "}
        {n0(r.closedNoReason)}.
      </p>
    </HCard>
  );
}

export function Health({ h }: { h: Health }) {
  const joined = h.funnel[0]?.n ?? 0;
  const earnedSum = (w: Health["credits"][number]) => Object.values(w.earned).reduce((a, b) => a + b, 0);
  const spentSum = (w: Health["credits"][number]) => Object.values(w.spent).reduce((a, b) => a + b, 0);
  const total = (f: (w: Health["credits"][number]) => number) => h.credits.reduce((n, w) => n + f(w), 0);
  const factsMember = h.weeks.reduce((n, w) => n + w.member, 0);
  const factsImported = h.weeks.reduce((n, w) => n + w.imported, 0);
  const E = ["seats", "facts", "invites", "pro", "topups", "starting", "refunds"] as const;
  const S = ["company", "person", "contact", "other", "takenBack"] as const;
  return (
    <div className="tp-hl">
      <h2 className="tp-hl-h">Health</h2>
      <div className="tp-pm-grid tp-hl-grid">
        <Said title="What's working" tone="good" list={h.insights.working} none="Nothing stands out yet. Statements show once each group has 20 members." />
        <Said title="What isn't" tone="bad" list={h.insights.notWorking} none="Nothing stands out yet. Statements show once each group has 20 members." />
        {h.insights.waiting.length > 0 && (
          <section className="tp-card tp-pm-card tp-pm-span6 tp-hl-wait">
            <details>
              <summary>Not enough members yet for {h.insights.waiting.length === 1 ? "1 more statement" : `${h.insights.waiting.length} more statements`}</summary>
              <ul>
                {h.insights.waiting.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </details>
          </section>
        )}

        {h.retention && <RetentionSignalsCard r={h.retention} />}

        <HTable
          title="Activation"
          head={["Step", "Members", "From the step before", "From joined"]}
          rows={h.funnel.map((f, i) => ({ label: f.step, cells: [n0(f.n), i ? pct(f.n, h.funnel[i - 1].n) : "–", pct(f.n, joined)] }))}
          csv={h.funnel.map((f, i) => [f.step, f.n, i && h.funnel[i - 1].n ? (f.n / h.funnel[i - 1].n).toFixed(3) : "", joined ? (f.n / joined).toFixed(3) : ""])}
          foot="Members who joined through the site. Each step counts members who also did every step before it."
        />
        <section className="tp-pm-span3 tp-hl-stack">
          <HCard title="Invites" span={6}>
            <dl className="tp-pm-rows">
              {(
                [
                  ["Invites to connect sent", n0(h.invites.sent)],
                  ["Members who joined through an invite", n0(h.invites.joined)],
                  ["Members paid the invite bonus", n0(h.invites.bonusMembers)],
                  ["Invite bonus credits paid", n0(h.invites.bonusCredits)],
                  ["Invites sent (Merlin or the member)", n0(h.favorInvites?.made ?? 0)],
                  ["Emailed by Merlin", n0(h.favorInvites?.emailed ?? 0)],
                  ["Opened", n0(h.favorInvites?.opened ?? 0)],
                  ["Accepted", n0(h.favorInvites?.accepted ?? 0)],
                  ["Acceptance rate", h.favorInvites?.rate === null || h.favorInvites?.rate === undefined ? "–" : `${h.favorInvites.rate}%`],
                  ["Mutual pairs found, and told", `${n0(h.favorInvites?.pairs ?? 0)}, ${n0(h.favorInvites?.told ?? 0)}`],
                  // "Sent with Merlin" on proposals, contracts and signed copies (lib/sentWith.ts): visits and sign-ups through it.
                  ["Visits from Sent with Merlin", n0(h.sentLinks?.visits ?? 0)],
                  ["Sign-ups from Sent with Merlin", n0(h.sentLinks?.joins ?? 0)],
                  ...(h.sentLinks?.by ?? []).filter((x) => x.visits || x.joins).map((x) => [`From a ${x.src === "sign" ? "signed copy" : x.src}`, `${n0(x.visits)} visits, ${n0(x.joins)} sign-ups`] as const),
                ] as const
              ).map(([l, v]) => (
                <div key={l}>
                  <dt>{l}</dt>
                  <dd>
                    <Num>{v}</Num>
                  </dd>
                </div>
              ))}
            </dl>
          </HCard>
          <HCard title="Plans" span={6}>
            {h.plans.billing ? (
              <dl className="tp-pm-rows">
                {(
                  [
                    ["Trial to paid", `${pct(h.plans.trialsPaid, h.plans.trialsEnded)} (${n0(h.plans.trialsPaid)} of ${n0(h.plans.trialsEnded)})`],
                    ["Paid members now", n0(h.plans.paidNow)],
                    // The beta link (/beta): who joined through it, and how many of them chose a paid plan.
                    ["Beta sign-ups", n0(h.plans.beta?.signups ?? 0)],
                    ["Beta members who paid", `${n0(h.plans.beta?.converted ?? 0)} (${pct(h.plans.beta?.converted ?? 0, h.plans.beta?.signups ?? 0)})`],
                    // After the trial (lib/afterTrial.ts): members whose trial ended into Free, by lane. Counts only.
                    ["After the trial: found warm paths and drafted", n0(h.plans.lanes?.aha ?? 0)],
                    ["After the trial: built a pipeline, no network", n0(h.plans.lanes?.halfway ?? 0)],
                    ["After the trial: added seats or facts", n0(h.plans.lanes?.gave ?? 0)],
                    ["After the trial: quiet", n0(h.plans.lanes?.quiet ?? 0)],
                  ] as const
                ).map(([l, v]) => (
                  <div key={l}>
                    <dt>{l}</dt>
                    <dd>
                      <Num>{v}</Num>
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="tp-small muted">Billing is off, so nobody is on a trial or a paid plan.</p>
            )}
          </HCard>
          <HCard title="Outcomes" span={6}>
            {h.outcomes ? (
              <>
                {/* Every member's pipeline in counts and sums (lib/health.ts outcomeRows): never whose. */}
                <dl className="tp-pm-rows">
                  {h.outcomes.map((x) => (
                    <div key={x.label}>
                      <dt>{x.label}</dt>
                      <dd>
                        <Num>{x.unit === "$" ? `$${n0(x.n)}` : x.unit === "%" ? `${x.n}%` : n0(x.n)}</Num>
                      </dd>
                    </div>
                  ))}
                </dl>
                {!h.outcomes.some((x) => x.label === "Deals" && x.n > 0) && <p className="tp-small muted">No deals in anyone&apos;s pipeline yet.</p>}
              </>
            ) : (
              <p className="tp-small muted">Deal tracking not live yet.</p>
            )}
          </HCard>
          <HCard title="Heavy usage today" span={6}>
            {/* Per-member read limits (lib/usageGuard.ts) and the trial's company opens: counts only, never who. Since this server started. */}
            {h.usage ? (
              <>
                <dl className="tp-pm-rows">
                  {(
                    [
                      ["Members who read today", n0(h.usage.readers)],
                      [`Members past ${n0(h.usage.limits.heavyDay)} reads`, n0(h.usage.heavy)],
                      ["Members a limit stopped", n0(h.usage.trippedMembers)],
                      ["Stopped: table", n0(h.usage.trips.table)],
                      ["Stopped: company records", n0(h.usage.trips.company)],
                      ["Stopped: people and Fractionals", n0(h.usage.trips.people)],
                      ["Stopped: Claude connector", n0(h.usage.trips.mcp)],
                      ["Companies opened in trials today", n0(h.usage.trialOpens)],
                      ["Trials at today's limit", n0(h.usage.trialCapped)],
                    ] as const
                  ).map(([l, v]) => (
                    <div key={l}>
                      <dt>{l}</dt>
                      <dd>
                        <Num>{v}</Num>
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="tp-small muted">
                  Limits: {h.usage.limits.perMinute} reads a minute and {h.usage.limits.perHour} an hour per member. Counted on this server since it started.
                </p>
              </>
            ) : (
              <p className="tp-small muted">No usage counted yet.</p>
            )}
          </HCard>
          <HCard title="Claude this month" span={6}>
            {/* Drafting with Claude on Merlin's server (lib/proposals/aiUsage.ts aiUsageTotals): counts and dollars, never whose. Admin only. */}
            {h.ai ? (
              <dl className="tp-pm-rows">
                {(
                  [
                    ["Claude calls", n0(h.ai.calls)],
                    ["Tokens in", n0(h.ai.inTok)],
                    ["Tokens out", n0(h.ai.outTok)],
                    ["Estimated Claude cost", `$${(h.ai.micros / 1_000_000).toFixed(2)}`],
                    ["Proposal packs sold", n0(h.ai.packsSold)],
                    ["Members past 50%", n0(h.ai.past50)],
                    ["Members past 90%", n0(h.ai.past90)],
                    ["Members at 100%", n0(h.ai.past100)],
                  ] as const
                ).map(([l, v]) => (
                  <div key={l}>
                    <dt>{l}</dt>
                    <dd>
                      <Num>{v}</Num>
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </HCard>
        </section>

        <HTable
          title="Coming back, by month joined"
          span={6}
          head={["Joined in", "Members", "Week 1", "Week 4", "Week 8"]}
          rows={h.cohorts.length ? h.cohorts.map((c) => ({ label: monthName(c.month), cells: [n0(c.joined), shareText(c.w1), shareText(c.w4), shareText(c.w8)] })) : [{ label: "Nobody has joined yet", cells: ["0", "–", "–", "–"] }]}
          csv={h.cohorts.map((c) => [c.month, c.joined, c.w1.back, c.w1.of, c.w4.back, c.w4.of, c.w8.back, c.w8.of])}
          foot="Came back: did anything Merlin keeps a time for in that week after joining (a fact, an unlock, a message, an invite, a tap in the app, a locked company opened, or the last visit). Week 1 is days 7 to 13. A member counts once their week is over. Visits with none of these aren't kept, so this is a floor. Each cell is the share, then came back/counted. The CSV has both numbers for each week."
        />

        <HTable
          title="Facts added, last 12 weeks"
          span={6}
          head={["Week of", "By members", "Scanned or imported", "Total"]}
          rows={[
            ...h.weeks.map((w) => ({ label: weekName(w.week), cells: [n0(w.member), n0(w.imported), n0(w.member + w.imported)] })),
            { label: "12 weeks", cells: [n0(factsMember), n0(factsImported), n0(factsMember + factsImported)] },
          ]}
          csv={h.weeks.map((w) => [w.week, w.member, w.imported])}
          foot={
            <>
              Scanned or imported: the weekly scan, website reads, the website finder and dated seat scans. <Num>{pct(h.confirmed.confirmed, h.confirmed.facts)}</Num> of the{" "}
              <Num>{n0(h.confirmed.facts)}</Num> facts members added that are on file now were confirmed by a second member (<Num>{n0(h.confirmed.confirmed)}</Num>).
            </>
          }
        />
        <HTable
          title="Credits earned, last 12 weeks"
          span={6}
          head={["Week of", "Seats", "Company facts", "Invites", "Pro grants", "Top-ups", "Starting credits", "Refunds", "Total"]}
          rows={[
            ...h.credits.map((w) => ({ label: weekName(w.week), cells: [...E.map((k) => n0(w.earned[k])), n0(earnedSum(w))] })),
            { label: "12 weeks", cells: [...E.map((k) => n0(total((w) => w.earned[k]))), n0(total(earnedSum))] },
          ]}
          csv={h.credits.map((w) => [w.week, ...E.map((k) => w.earned[k])])}
          foot="Seats: facts and rates added to seats, and their confirmations. Company facts: facts about companies and their people. Starting credits: each member who joined that week."
        />
        <HTable
          title="Credits spent, last 12 weeks"
          span={6}
          head={["Week of", "Companies", "People", "Contact details", "Other facts", "Taken back", "Total"]}
          rows={[
            ...h.credits.map((w) => ({ label: weekName(w.week), cells: [...S.map((k) => n0(w.spent[k])), n0(spentSum(w))] })),
            { label: "12 weeks", cells: [...S.map((k) => n0(total((w) => w.spent[k]))), n0(total(spentSum))] },
          ]}
          csv={h.credits.map((w) => [w.week, ...S.map((k) => w.spent[k])])}
          foot="People: a person's name and title. Contact details: their email, phone or profile link. Other facts: seats, open roles and the rest. Taken back: credits for a fact a member took back. Free unlocks spend 0."
        />
      </div>
    </div>
  );
}

/** A date as "Dec 7, 2026", or "None yet". */
const dateName = (iso: string | null) => (iso ? `${MONTHS[Number(iso.slice(5, 7)) - 1] ?? ""} ${Number(iso.slice(8, 10))}, ${iso.slice(0, 4)}` : "None yet");

/**
 * Usage (AdminStats.usageFunnel, lib/funnel.ts): visits, sign-ups, first open, first pipeline add,
 * trial to paid and coming back, for the last 7 days, the last 30 days and all time. Each cell is
 * the count, then its share of the step it is out of. Counts only: never a name or an email.
 */
export function Usage({ f }: { f: NonNullable<AdminStats["usageFunnel"]> }) {
  const byKey = new Map(f.rows.map((r) => [r.key, r]));
  const cell = (r: (typeof f.rows)[number], w: (typeof FUNNEL_WINDOWS)[number]["key"]) => {
    const base = r.of ? byKey.get(r.of)?.n[w] ?? 0 : null;
    return base === null ? n0(r.n[w]) : `${n0(r.n[w])} (${pct(r.n[w], base)})`;
  };
  return (
    <div className="tp-hl">
      <h2 className="tp-hl-h">Usage</h2>
      <div className="tp-pm-grid tp-hl-grid">
        <HTable
          title="Usage funnel"
          span={6}
          head={["Step", "Out of", ...FUNNEL_WINDOWS.map((w) => w.label)]}
          rows={f.rows.map((r) => ({ label: r.label, cells: [r.of ? byKey.get(r.of)?.label ?? "" : "–", ...FUNNEL_WINDOWS.map((w) => cell(r, w.key))] }))}
          csv={f.rows.map((r) => [r.label, r.of ? byKey.get(r.of)?.label ?? "" : "", ...FUNNEL_WINDOWS.flatMap((w) => [r.n[w.key], r.of ? byKey.get(r.of)?.n[w.key] ?? 0 : ""])])}
          foot="Visits: public pages loaded by browsers that aren't signed in, counted on the server per UTC day. Clicks from one page to the next inside the site aren't counted. Only the daily totals are kept. Every other step counts members who signed up in that window. Added to the pipeline counts members who also opened a company. On a paid plan is out of the members who started a trial. Each cell is the count, then its share of the step in Out of."
        />
      </div>
    </div>
  );
}

/** Data freshness (AdminStats.freshness, lib/funnel.ts): how new the facts on file are, and the open roles. Counts and dates only. */
export function Freshness({ x }: { x: NonNullable<AdminStats["freshness"]> }) {
  const rows: [string, string][] = [
    ["Newest fact", dateName(x.newest)],
    ["Oldest fact", dateName(x.oldest)],
    ["Facts with a date", n0(x.facts)],
    ["Companies with a fact from the last 90 days", `${pct(x.fresh90, x.companies)} (${n0(x.fresh90)} of ${n0(x.companies)})`],
    ["Open roles", n0(x.openRoles)],
    ["Newest open role posted", dateName(x.newestPosting)],
  ];
  return (
    <div className="tp-pm-grid">
      <HCard title="Data freshness" span={6}>
        <dl className="tp-pm-rows">
          {rows.map(([l, v]) => (
            <div key={l}>
              <dt>{l}</dt>
              <dd>
                <Num>{v}</Num>
              </dd>
            </div>
          ))}
        </dl>
        <p className="tp-small muted">Facts with a date: facts members added, the weekly scan, website reads and seat scans. Records that came without a date aren&apos;t counted. An open role&apos;s date is when it was posted, else when the scan first saw it.</p>
      </HCard>
    </div>
  );
}

/** Megabytes, one decimal under 10. */
const mb = (b: number) => {
  const m = b / 1_048_576;
  return `${m < 10 ? m.toFixed(1) : Math.round(m).toLocaleString("en-US")} MB`;
};
const FOLDER_NAMES: Record<string, string> = { proposals: "Signed proposals (PDFs)", documents: "Documents (PDFs)", members: "Saved signatures", icons: "Company icons" };

/**
 * Storage: what the data volume holds and how full it is (AdminStats.storage, lib/storage.ts).
 * Sizes only. Over 70% full it says so here, and the server log says so once a day.
 */
export function Storage({ s }: { s: NonNullable<AdminStats["storage"]> }) {
  const rows: [string, string][] = [
    ["State file (intel.json)", mb(s.state)],
    [`Daily backups, compressed (${n0(s.backups.files)} ${s.backups.files === 1 ? "file" : "files"})`, mb(s.backups.bytes)],
    ...s.files.map((f): [string, string] => [`${FOLDER_NAMES[f.folder] ?? f.folder} (${n0(f.files)} ${f.files === 1 ? "file" : "files"})`, mb(f.bytes)]),
    ["Other", mb(s.other)],
  ];
  return (
    <div className="tp-pm-grid">
      <HCard title="Storage" span={6}>
        {s.volume ? (
          <p className={s.warn ? "tp-small tp-pm-disk-warn" : "tp-small muted"} role={s.warn ? "alert" : undefined}>
            The data volume is {s.volume.usedPct}% full: {mb(s.volume.used)} used of {mb(s.volume.size)}, {mb(s.volume.free)} free.
            {s.warn ? " That is over 70%. Make room or grow the volume soon (docs/RESTORE-RUNBOOK.md)." : ""}
          </p>
        ) : (
          <p className="tp-small muted">The volume&apos;s free space can&apos;t be read here.</p>
        )}
        {s.filesOffsite && (
          <p className="tp-small muted">
            Uploaded and signed files with a copy in the backup bucket: {n0(Math.min(s.filesOffsite.offsite, s.filesOffsite.onVolume))} of {n0(s.filesOffsite.onVolume)}.
          </p>
        )}
        <dl className="tp-pm-rows">
          {rows.map(([l, v]) => (
            <div key={l}>
              <dt>{l}</dt>
              <dd>
                <Num>{v}</Num>
              </dd>
            </div>
          ))}
        </dl>
      </HCard>
    </div>
  );
}

type ErrorsStats = NonNullable<AdminStats["errors"]>;
/** A share as a percent with one decimal ("2.4%"). */
const pct1 = (x: number) => `${(Math.round(x * 1000) / 10).toFixed(1)}%`;
/** How often the card reads the live numbers again (GET /api/table?errors=1). */
const ERRORS_EVERY_MS = 30_000;

/**
 * Server errors (lib/errorRate.ts): the share of answers that failed in the last 5 minutes, and the last alert the
 * admins were emailed (more than 2% of at least 50 answers in a full 5 minutes, once an hour at most). Read live
 * every 30 seconds; the view's copy shows until then.
 */
export function ServerErrors({ e: first }: { e: ErrorsStats }) {
  const [e, setE] = useState(first);
  useEffect(() => setE(first), [first]);
  useEffect(() => {
    let on = true;
    const read = () =>
      void fetch("/api/table?errors=1", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { errors?: ErrorsStats } | null) => on && j?.errors && setE(j.errors))
        .catch(() => {});
    read();
    const t = setInterval(read, ERRORS_EVERY_MS);
    return () => {
      on = false;
      clearInterval(t);
    };
  }, []);
  const n = e.now;
  const high = n.full && n.requests >= 50 && n.rate > 0.02;
  return (
    <div className="tp-pm-grid">
      <HCard title="Server errors" span={6}>
        {!e.on ? (
          <p className="tp-small muted">Counted on the live server only.</p>
        ) : (
          <p className={high ? "tp-small tp-pm-disk-warn" : "tp-small muted"} role={high ? "alert" : undefined} data-errors-now>
            Last 5 minutes: {n0(n.errors)} of {n0(n.requests)} {n.requests === 1 ? "answer" : "answers"} failed ({pct1(n.rate)}).
            {n.full ? "" : " Counting started under 5 minutes ago."}
          </p>
        )}
        <dl className="tp-pm-rows">
          <div>
            <dt>Last alert</dt>
            <dd data-errors-last>
              {e.last ? (
                <>
                  <Num>{pct1(e.last.rate)}</Num> of <Num>{n0(e.last.requests)}</Num> answers, {new Date(e.last.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                  {e.last.to ? `, emailed to ${e.last.mailed} of ${e.last.to} ${e.last.to === 1 ? "admin" : "admins"}` : ", no admin email on file"}
                </>
              ) : (
                "None since the server started"
              )}
            </dd>
          </div>
          {e.last?.top.map((x) => (
            <div key={x.path}>
              <dt>{x.path}</dt>
              <dd>
                <Num>{n0(x.n)}</Num> failed
              </dd>
            </div>
          ))}
        </dl>
        <p className="tp-small muted">Merlin emails the admins when more than 2% of at least 50 answers fail in 5 minutes, at most once an hour.</p>
      </HCard>
    </div>
  );
}
