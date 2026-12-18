"use client";

/**
 * The admin portal (owner, Dec 17, 2026, the approved mockups): a dark header with ten sections, phone first. Every
 * number comes from the server (lib/adminPortal.ts through GET /api/admin/portal, and View.admin for what Pilot metrics
 * already counted). Test accounts are left out of every number; the chip at the top opens them under Members, Test
 * accounts. Where the state keeps nothing for a mockup's metric, the card says "Not tracked yet" in one plain line.
 *
 * The earlier Pilot metrics cards and every admin tool (Claim your seat and starter emails with their Send gate, test
 * members, close an account, data accuracy, the jobs, health, the requests) are drawn inside the section they belong to
 * (app/post/Admin.tsx legacySlots), so nothing was lost.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { View } from "@/lib/tableTypes";
import type { AttentionKind, MemberDetail, PortalReport, PortalWindow, WeekRow } from "@/lib/adminPortal";
import { SOON_KEYS, SOON_PAGE } from "@/lib/soon";
import { PageHead } from "../../ui/system";
import { Funnel, pctOf } from "./Funnel";
import "./admin2.css";

export type SectionKey = "overview" | "trends" | "activation" | "retention" | "revenue" | "network" | "members" | "data" | "health" | "tools";
export const SECTIONS: { key: SectionKey; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "trends", label: "Trends" },
  { key: "activation", label: "Activation" },
  { key: "retention", label: "Retention" },
  { key: "revenue", label: "Revenue" },
  { key: "network", label: "Network & Pods" },
  { key: "members", label: "Members" },
  { key: "data", label: "Data quality" },
  { key: "health", label: "System health" },
  { key: "tools", label: "Admin tools" },
];

type Admin = NonNullable<View["admin"]>;
type Data = { report: PortalReport; up: boolean };
/** What a section's earlier cards need: a way to open a member's page. */
export type Legacy = (open: (memberId: string) => void, flags?: PortalReport["flags"]) => Partial<Record<SectionKey, ReactNode>>;

const API = "/api/admin/portal";
const TAB_KEY = "rn.admin.tab";
const n0 = (n: number) => n.toLocaleString("en-US");
const usd = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const plural = (n: number, one: string, many: string) => `${n0(n)} ${n === 1 ? one : many}`;
const shortDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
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

/* ---------- the parts every section uses ---------- */

function Tag({ tone = "", children }: { tone?: "" | "amber" | "lime" | "none"; children: ReactNode }) {
  return <span className={`ap-tag${tone ? ` ${tone}` : ""}`}>{children}</span>;
}

function Card({ tag, tone, title, line, children, dark, data }: { tag?: string; tone?: "" | "amber" | "lime" | "none"; title?: ReactNode; line?: ReactNode; children?: ReactNode; dark?: boolean; data?: string }) {
  return (
    <section className={`ap-card${dark ? " dark" : ""}`} data-ap-card={data}>
      {tag ? <Tag tone={tone}>{tag}</Tag> : null}
      {title ? <h2 className="ap-h2">{title}</h2> : null}
      {line ? <p className="ap-sub">{line}</p> : null}
      {children}
    </section>
  );
}

/** A mockup metric the state keeps nothing for: said plainly, never a number. */
function NotTracked({ title, line }: { title: string; line: string }) {
  return (
    <Card tag="Not tracked yet" tone="none" title={title} line={line} data="not-tracked" />
  );
}

function Tile({ label, value, sub, empty }: { label: string; value: string; sub?: string; empty?: boolean }) {
  return (
    <div className={`ap-tile${empty ? " empty" : ""}`} data-ap-tile={label}>
      <b>{label}</b>
      <span className="ap-big">{value}</span>
      {sub ? <span className="ap-sub">{sub}</span> : null}
    </div>
  );
}

function Rows({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="ap-rows">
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

/** Weekly bars: one value, or two side by side (earned and spent). */
function WeekBars({ weeks, value, second, label }: { weeks: WeekRow[]; value: (w: WeekRow) => number; second?: (w: WeekRow) => number; label: string }) {
  const max = Math.max(1, ...weeks.map(value), ...(second ? weeks.map(second) : [0]));
  return (
    <>
      <div className="ap-bars" role="img" aria-label={`${label}: ${weeks.map((w) => `${shortDay(w.week)} ${value(w)}${second ? ` and ${second(w)}` : ""}`).join(", ")}`}>
        {weeks.map((w) => (
          <div key={w.week} className="ap-barcol">
            <span className="ap-bar" style={{ height: `${Math.round((value(w) / max) * 100)}%` }} />
            {second ? <span className="ap-bar two" style={{ height: `${Math.round((second(w) / max) * 100)}%` }} /> : null}
          </div>
        ))}
      </div>
      {weeks.length ? (
        <div className="ap-axis">
          <span>{shortDay(weeks[0].week)}</span>
          <span>{shortDay(weeks[weeks.length - 1].week)}</span>
        </div>
      ) : null}
    </>
  );
}

/* ---------- the sections ---------- */

function Overview({ r, a, up, go, win, setWin }: { r: PortalReport; a: Admin; up: boolean; go: (k: SectionKey) => void; win: PortalWindow; setWin: (w: PortalWindow) => void }) {
  const w = r.windows[win];
  const ns = r.northStar;
  const queue = (a.names?.claims.length ?? 0) + (a.names?.forget?.length ?? 0) + (a.pendingSeats?.length ?? 0) + (a.proveChecks?.length ?? 0);
  const errs = a.errors?.now.errors ?? 0;
  const ok = up && errs === 0 && !a.storage?.warn;
  const inv = r.network.invites;
  return (
    <>
      <Seg value={win} options={[{ key: "d7", label: "7 days" }, { key: "d30", label: "30 days" }, { key: "all", label: "All time" }]} onPick={setWin} label="Time window" />
      <Card dark tag="North star" tone="lime" title={ns.active ? `${n0(ns.advancing)} of ${plural(ns.active, "active member", "active members")} advanced a deal this week` : `${plural(ns.advancing, "member", "members")} advanced a deal this week`} data="north-star">
        <p className="ap-sub">{ns.since ? "A deal added, sent, replied to or moved forward counts." : "Starts counting from the first deal a member adds."}</p>
        <div className="ap-grid3">
          <div className="ap-mini">
            <span className="ap-big">{n0(w.funnel.signups)}</span>
            <span>Signed up</span>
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
      </Card>

      <Card tag="Needs you" tone="amber" title={r.gap.noPipeline ? `${n0(r.gap.noPipeline)} of ${n0(r.gap.opened)} who opened a company never added one` : "Every member who opened a company added one"} data="needs-you">
        {r.gap.noPipeline ? (
          <>
            <p className="ap-sub">Find out why before you invite more people.</p>
            <button type="button" className="ap-btn" onClick={() => go("activation")}>
              Review the gap
            </button>
          </>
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

      <div className="ap-grid2">
        <Tile label="Site signups" value={n0(w.funnel.signups)} sub={`${WIN_WORDS[win]}. ${n0(r.members.firstList)} more on the first list.`} />
        <Tile label="Active members" value={n0(r.members.active7)} sub={`Last 7 days. ${n0(r.members.total)} in all.`} />
        <Tile label="Client replies" value={n0(w.replies)} sub={`Of ${plural(w.deals, "deal", "deals")}, ${WIN_WORDS[win].toLowerCase()}.`} />
        {r.revenue.billing ? (
          <Tile label="Recurring revenue" value={usd(r.revenue.mrrCents)} sub={`Monthly. ${n0(r.revenue.pro)} on Pro.`} />
        ) : (
          <Tile label="Recurring revenue" value="Off" sub="Billing is not live yet." empty />
        )}
      </div>

      <Card title="From signup to pipeline" line="Members grouped by signup date." data="overview-funnel">
        <Funnel
          label="From signup to pipeline"
          steps={[
            { label: "Site signups", n: w.funnel.signups },
            { label: "Opened a company", n: w.funnel.opened },
            { label: "Added to pipeline", n: w.funnel.pipeline },
          ]}
          foot={`${pctOf(w.funnel.pipeline, w.funnel.opened)} of openers have a pipeline entry`}
        />
      </Card>

      <Card tag="Invites" title={inv.invited ? `${n0(inv.accepted)} of ${plural(inv.invited, "invitation was", "invitations were")} accepted` : "No invitations sent yet"} data="invites">
        <button type="button" className="ap-btn ghost" onClick={() => go("network")}>
          See the invite loop
        </button>
      </Card>

      <button type="button" className="ap-card ap-strip" onClick={() => go("health")} data-ap-card="health-strip">
        <span className={`ap-dot${ok ? "" : " bad"}`} />
        <span className="ap-strip-t">{ok ? "Everything is running" : "Something needs a look"}</span>
        <span className="ap-sub">System health</span>
      </button>
    </>
  );
}

function Trends({ r }: { r: PortalReport }) {
  const [span, setSpan] = useState<"w4" | "w12" | "all">("w12");
  const weeks = span === "all" ? r.weeks : r.weeks.slice(span === "w4" ? -4 : -12);
  const last = r.weeks[r.weeks.length - 1];
  const moved = weeks.some((w) => w.advancing > 0);
  const credits = weeks.some((w) => w.earned || w.spent);
  return (
    <>
      <Seg value={span} options={[{ key: "w4", label: "4 weeks" }, { key: "w12", label: "12 weeks" }, { key: "all", label: "All time" }]} onPick={setSpan} label="Weeks shown" />
      <Card title="Members advancing a real opportunity, by week" line={moved ? "The number to grow." : "No deal has moved in these weeks."} data="trend-north">
        {moved ? <WeekBars weeks={weeks} value={(w) => w.advancing} label="Members advancing each week" /> : null}
      </Card>
      <NotTracked title="Release markers" line="Releases aren't saved with a date yet, so the chart has no markers." />
      <Card title="The funnel, week by week" line="This week, and every week shown." data="trend-funnel">
        {(
          [
            ["Signups", (w: WeekRow) => w.signups],
            ["Opened a company", (w: WeekRow) => w.opened],
            ["Added to pipeline", (w: WeekRow) => w.pipeline],
          ] as const
        ).map(([label, f]) => (
          <div key={label} className="ap-spark">
            <span className="ap-spark-l">{label}</span>
            <span className="ap-spark-bars" aria-hidden="true">
              {weeks.map((w) => (
                <span key={w.week} style={{ height: `${Math.round((f(w) / Math.max(1, ...weeks.map(f))) * 100)}%` }} />
              ))}
            </span>
            <b className="ap-spark-n">+{n0(last ? f(last) : 0)}</b>
          </div>
        ))}
      </Card>
      <Card title="Credits earned and spent" line={credits ? "Earned should stay ahead of spent." : "No credits moved in these weeks."} data="trend-credits">
        {credits ? (
          <>
            <WeekBars weeks={weeks} value={(w) => w.earned} second={(w) => w.spent} label="Credits earned and spent each week" />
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
      </Card>
    </>
  );
}

function Activation({ r, go }: { r: PortalReport; go: (k: SectionKey, f?: AttentionKind) => void }) {
  const st = r.activation.steps;
  let drop = -1;
  let dropAt = -1;
  for (let i = 1; i < st.length; i++) if (st[i - 1].n - st[i].n > drop) (drop = st[i - 1].n - st[i].n), (dropAt = i);
  const fo = r.activation.firstOpen;
  return (
    <>
      {r.gap.noPipeline ? (
        <Card tag="Needs you" tone="amber" title={`${n0(r.gap.noPipeline)} of ${n0(r.gap.opened)} who opened a company never added one`} line="Four possible reasons. Check each one." data="gap">
          <div className="ap-why">
            <b>Did they hit a wall?</b>
            <span className="ap-sub">{`${n0(r.gap.walled)} of them hit 0 credits at an unlock.`}</span>
          </div>
          {["Was the company a poor fit?", "Could they find the buyer?", "Was the next step unclear?"].map((q) => (
            <div key={q} className="ap-why">
              <b>{q}</b>
              <span className="ap-sub">Not tracked yet.</span>
            </div>
          ))}
          <button type="button" className="ap-btn" onClick={() => go("members", "openedQuiet")}>
            See those members
          </button>
        </Card>
      ) : null}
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
      </Card>
      <NotTracked title="Where people stop" line="Merlin doesn't save the last screen before someone leaves." />
      <Card title="Minutes to the first company opened" line={fo.n ? `Goal: under 10 minutes for 8 in 10 new members. ${n0(fo.under10)} of ${n0(fo.n)} so far.` : "No new member has opened a company yet."} data="first-open">
        {fo.n ? (
          <div className="ap-grid2 flat">
            <div>
              <span className="ap-big">{n0(fo.median ?? 0)}</span> <span className="ap-sub">typical</span>
            </div>
            <div>
              <span className="ap-big">{n0(fo.slowest ?? 0)}</span> <span className="ap-sub">slowest</span>
            </div>
          </div>
        ) : null}
      </Card>
    </>
  );
}

const shade = (p: number | null) => (p === null ? "none" : p >= 70 ? "s4" : p >= 40 ? "s3" : p >= 20 ? "s2" : "s1");

function Retention({ r, go }: { r: PortalReport; go: (k: SectionKey) => void }) {
  const t = r.retention;
  const h = t.habit;
  return (
    <>
      <Card title={t.week2.of ? `${n0(t.week2.back)} of ${n0(t.week2.of)} came back in week two` : "No member has reached week two yet"} line={t.week2.of ? "Members who used Merlin again 7 to 14 days after joining." : "Starts counting 14 days after the first sign-up."} data="week2" />
      <Card title="Coming back, by month joined" line={t.cohorts.length ? "Darker means more of that month's members came back." : "No site sign-ups yet."} data="cohorts">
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
      <Card title="How many days a week they use it" line={h.of ? "Three or more days a week is a habit." : "No member has been here a full week yet."} data="habit">
        {(
          [
            ["0 days", h.zero],
            ["1 to 2 days", h.oneTwo],
            ["3 to 4 days", h.threeFour],
            ["5+ days", h.fivePlus],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="ap-hab">
            <span>{k}</span>
            <Bar n={v} of={h.of} />
            <b>{n0(v)}</b>
          </div>
        ))}
      </Card>
      <Card title="What the ones who stay did first" line={t.stayers.of ? "Features that predict staying become the activation steps." : "No member has come back after week one yet."} data="stayers">
        {t.stayers.of ? (
          <Rows
            items={[
              ["Added a company to pipeline", `${n0(t.stayers.pipeline)} of ${n0(t.stayers.of)}`],
              ["Opened warm paths", `${n0(t.stayers.network)} of ${n0(t.stayers.of)}`],
              ["Invited another fractional", `${n0(t.stayers.invite)} of ${n0(t.stayers.of)}`],
            ]}
          />
        ) : null}
        <button type="button" className="ap-btn ghost" onClick={() => go("activation")}>
          See the first actions
        </button>
      </Card>
    </>
  );
}

function Revenue({ r, a }: { r: PortalReport; a: Admin }) {
  const v = r.revenue;
  const weeks = r.weeks.slice(-8);
  const credits = weeks.some((w) => w.earned || w.spent);
  return (
    <>
      <div className="ap-grid2">
        {v.billing ? <Tile label="Recurring revenue" value={usd(v.mrrCents)} sub={`Monthly. ${n0(v.pro)} on Pro.`} /> : <Tile label="Recurring revenue" value="Off" sub="Billing is not live yet." empty />}
        {v.billing ? <Tile label="Trials running" value={n0(v.trial)} sub={`${n0(v.trialsEnding10)} end in the next 10 days.`} /> : <Tile label="Trials running" value="Off" sub="Trials start once billing is live." empty />}
      </div>
      <Card title="From signup to paid" data="paid-funnel">
        <Funnel
          label="From signup to paid"
          steps={[
            { label: "Site signups", n: v.funnel.members },
            { label: "Started a trial", n: v.funnel.trial },
            { label: "Went Pro", n: v.funnel.paid },
          ]}
          foot={v.trialsEnded ? `${n0(v.trialsPaid)} of ${n0(v.trialsEnded)} ended trials converted so far.` : "No trial has ended yet."}
        />
      </Card>
      <Card title="What members spend credits on" line="The last line is demand Merlin couldn't serve." data="spend">
        <Rows
          items={[
            ["Company unlocks", n0(v.spend.companyUnlocks)],
            ["Emails and phones", n0(v.spend.contactUnlocks)],
            ["Tried to unlock with 0 credits", n0(v.spend.walls)],
          ]}
        />
      </Card>
      <Card title="Credits earned and spent, 8 weeks" line={credits ? undefined : "No credits moved in these weeks."} data="credits8">
        {credits ? (
          <>
            <WeekBars weeks={weeks} value={(w) => w.earned} second={(w) => w.spent} label="Credits earned and spent each week" />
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
      </Card>
      <Card title="Plans and waitlists" data="waitlists">
        <Rows
          items={[
            ["Pro waitlist", n0(a.pro.interested)],
            ...SOON_KEYS.map((k) => [`${SOON_PAGE[k].name} beta waitlist`, n0(a.beta?.[k] ?? 0)] as [string, string]),
            ["Ultra interest, role based agents", <span key="u" className="ap-sub">Not tracked yet</span>],
            ["Billing problems this month", v.billing ? n0(v.billingProblems) : <span key="b" className="ap-sub">Billing is off</span>],
          ]}
        />
      </Card>
    </>
  );
}

function Network({ r }: { r: PortalReport }) {
  const n = r.network;
  const [allInv, setAllInv] = useState(false);
  const log = n.inviteLog ?? [];
  const invShown = allInv ? log : log.slice(0, 8);
  return (
    <>
      <Card tag={n.invites.invited && n.invites.accepted * 4 < n.invites.invited ? "Needs you" : undefined} tone="amber" title={n.invites.invited ? `${n0(n.invites.accepted)} of ${plural(n.invites.invited, "invitation was", "invitations were")} accepted` : "No invitations sent yet"} line={n.invites.invited ? "The invite loop is the growth engine." : undefined} data="invite-loop">
        <Funnel
          label="The invite loop"
          steps={[
            { label: "Invited", n: n.invites.invited },
            { label: "Accepted", n: n.invites.accepted },
            { label: "Invited back", n: n.invites.invitedBack },
          ]}
        />
      </Card>
      <div className="ap-grid2">
        {n.podsActive === null ? <Tile label="Pods" value="Off" sub="Pods are not switched on." empty /> : <Tile label="Pods" value={n0(n.podsActive)} sub="Active this week." />}
        <Tile label="Reach together" value="–" sub="Not tracked yet." empty />
      </div>
      <Card title="Does the network make Merlin better?" line="Each line names exactly who it counts." data="network-better">
        <Rows
          items={[
            ["Members with a warm path to a company", <span key="w" className="ap-sub">Not tracked yet</span>],
            ["Fractionals connected with each other", n0(n.pairs)],
            ["Intros asked for", n0(n.intros.asked)],
            ["Intros made", n0(n.intros.made)],
          ]}
        />
      </Card>
      <Card title="Who brings people in" line={n.inviters.length ? "A top inviter is a person to thank, never a public list." : "No member has sent an invite yet."} data="inviters">
        {n.inviters.map((x) => (
          <div key={x.memberId} className="ap-person">
            <span className="ap-av">{initials(x.name)}</span>
            <span className="ap-person-n">{x.name}</span>
            <span className="ap-sub">{`${n0(x.sent)} sent, ${n0(x.joined)} joined`}</span>
          </div>
        ))}
      </Card>
      <Card tag="Invites" title={log.length ? `${plural(log.length, "invitation", "invitations")}, newest first` : "No invitations yet"} data="invite-log">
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
    </>
  );
}

const REASON_WORDS: Record<string, string> = {
  created: "Made in Admin as a test member",
  team: "Yours or your team's",
  noMail: "Its address can't receive mail",
  marked: "You marked it",
};

function Members({ r, open, focus, legacy, go, view, setView }: { r: PortalReport; open: (id: string) => void; focus: AttentionKind | null; legacy: ReactNode; go: (k: SectionKey) => void; view: "members" | "test"; setView: (v: "members" | "test") => void }) {
  const [all, setAll] = useState(false);
  const rows = focus ? r.attention.filter((x) => x.kind === focus) : r.attention;
  const quiet = r.attention.filter((x) => x.kind === "openedQuiet").length;
  const shown = all ? rows : rows.slice(0, 6);
  const t = r.testAccounts;
  return (
    <>
      <Seg
        value={view}
        options={[
          { key: "members", label: "Members" },
          { key: "test", label: "Test accounts" },
        ]}
        onPick={setView}
        label="Members or test accounts"
      />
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
          {legacy}
        </>
      ) : (
        <>
          <Card tag="Test accounts" title="Left out of every number in the portal" line="They show here so you can still see how each flow behaves." data="test-list">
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
            <details className="ap-how">
              <summary>How this works</summary>
              <p>An account counts as a test account when it was made in Admin as a test member, when it is yours or your team's (an admin), when its address can never receive mail, or when you mark it. Mark one from its page. It leaves every chart at once and can come back. Everywhere else in Merlin it works and shows as before.</p>
            </details>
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
    </>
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
    <>
      <button type="button" className="ap-back" onClick={back}>
        Back to members
      </button>
      {error ? (
        <p className="ap-sub" role="status">
          {error}
        </p>
      ) : null}
      {!m ? (
        error ? null : <p className="ap-sub">Loading this member</p>
      ) : (
        <>
          <div className="ap-head" data-member-head>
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
          <div className="ap-grid2">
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
              Close account
            </button>
          </Card>
        </>
      )}
    </>
  );
}

function DataQuality({ r, a }: { r: PortalReport; a: Admin }) {
  const d = r.data;
  const exact = d.revenueOnFile ? Math.round((d.revenueExact / d.revenueOnFile) * 100) : null;
  const stamp = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" }) + " UTC" : "Not yet");
  return (
    <>
      {exact !== null && exact < 50 ? (
        <Card tag="Needs you" tone="amber" title="Revenue is on file mostly as ranges" line="A search for an exact figure can only say possible." data="revenue-ranges">
          <Rows items={[["Exact revenue on file", `${exact}%`]]} />
        </Card>
      ) : null}
      <Card title="How complete is each fact" line={d.companies ? `Share of ${n0(d.companies)} companies with the fact on file.` : "No companies on file yet."} data="coverage">
        {d.fields.map((f) => (
          <div key={f.key} className="ap-hab">
            <span>{f.label}</span>
            <Bar n={f.n} of={d.companies} />
            <b>{pctOf(f.n, d.companies)}</b>
          </div>
        ))}
      </Card>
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
      <Card title="How fresh is it" data="fresh">
        <Rows
          items={[
            ["Open roles, last scan", stamp(a.scan.lastRunAt)],
            ["Funding from SEC filings", a.funding?.enabled ? stamp(a.funding.lastRunAt) : "Off"],
            ["About texts from company websites", a.about?.enabled ? stamp(a.about.run?.endedAt ?? a.about.run?.startedAt ?? null) : "Off"],
            ["Newest fact on file", stamp(a.freshness?.newest)],
          ]}
        />
      </Card>
      <Card title="What the product cannot say yet" line={a.about?.reasons.length ? "Reasons a company was skipped, so a gap is never a surprise." : "No company has been skipped yet."} data="skipped">
        {a.about?.reasons.length ? <Rows items={a.about.reasons.slice(0, 5).map((x) => [x.why, n0(x.n)] as [string, string])} /> : null}
      </Card>
    </>
  );
}

function SystemHealth({ a, up }: { a: Admin; up: boolean }) {
  const errs = a.errors?.now.errors ?? 0;
  const ok = up && errs === 0 && !a.storage?.warn;
  const usage = a.health?.usage;
  return (
    <>
      <Card tag={ok ? "Healthy" : "Needs you"} tone={ok ? "" : "amber"} title={ok ? "Everything is running" : "Something needs a look"} line={up ? "Site, saved data and the disk all answer." : "The site, saved data or the disk didn't answer."} data="status" />
      <Card title="Errors and load" data="load">
        <Rows
          items={[
            ["Server errors, last 5 minutes", a.errors?.on ? n0(errs) : <span key="e" className="ap-sub">Counted in production only</span>],
            ["Heavy usage today", usage ? (usage.heavy ? plural(usage.heavy, "member", "members") : "None") : "None"],
            ["Slow pages this week", <span key="s" className="ap-sub">Not tracked yet</span>],
          ]}
        />
      </Card>
      <Card title="Alerts to you" data="alerts">
        <Rows
          items={[
            ["Weekly member email", a.digest.enabled ? "On" : "Off"],
            ["Members with Slack alerts", n0(a.integrations?.slackConnected ?? 0)],
          ]}
        />
      </Card>
    </>
  );
}

function Tools({ go }: { go: (k: SectionKey, f?: AttentionKind, test?: boolean) => void }) {
  return (
    <>
      <Card tag="Needs you" tone="amber" title="Claim your seat emails wait for your Send" line="Nothing sends until you tap Send." data="claim-ready" />
      <Card title="Test accounts" line="Every one stays out of the numbers." data="tools-tests">
        <button type="button" className="ap-link" onClick={() => go("members", undefined, true)}>
          <span>See all test accounts</span>
          <span className="ap-sub">With their own funnel</span>
        </button>
      </Card>
      <Card title="Requests from people" data="tools-requests">
        <button type="button" className="ap-link" onClick={() => go("data")}>
          <span>Claims and name removals</span>
          <span className="ap-sub">Approve or decline</span>
        </button>
        <button type="button" className="ap-link" onClick={() => go("revenue")}>
          <span>Beta and Pro waitlists</span>
          <span className="ap-sub">Who asked and why</span>
        </button>
      </Card>
      <Card title="Data jobs" data="tools-jobs">
        <button type="button" className="ap-link" onClick={() => go("health")}>
          <span>Every automatic job</span>
          <span className="ap-sub">Run now</span>
        </button>
      </Card>
    </>
  );
}

/* ---------- the shell ---------- */

function readTab(): SectionKey {
  try {
    const v = sessionStorage.getItem(TAB_KEY);
    if (v && SECTIONS.some((s) => s.key === v)) return v as SectionKey;
  } catch {
    /* no storage: start on Overview */
  }
  return "overview";
}

export function AdminPortal({ view, legacy }: { view: View; legacy: Legacy }) {
  const a = view.admin!;
  const [tab, setTab] = useState<SectionKey>("overview");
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
    setTab(k);
    setMember(null);
    setFocus(f ?? null);
    setMembersView(test ? "test" : "members");
    try {
      sessionStorage.setItem(TAB_KEY, k);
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
  const slots = useMemo(() => legacy(open, r?.flags), [legacy, open, r]);
  const today = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });

  let body: ReactNode = null;
  if (r) {
    if (member) body = <MemberPage id={member} back={() => (setMember(null), void load())} go={go} at={Date.parse(r.at)} />;
    else if (tab === "overview") body = <Overview r={r} a={a} up={data!.up} go={go} win={win} setWin={setWin} />;
    else if (tab === "trends") body = <Trends r={r} />;
    else if (tab === "activation") body = <Activation r={r} go={go} />;
    else if (tab === "retention") body = <Retention r={r} go={go} />;
    else if (tab === "revenue") body = <Revenue r={r} a={a} />;
    else if (tab === "network") body = <Network r={r} />;
    else if (tab === "members") body = <Members r={r} open={open} focus={focus} legacy={slots.members} go={go} view={membersView} setView={setMembersView} />;
    else if (tab === "data") body = <DataQuality r={r} a={a} />;
    else if (tab === "health") body = <SystemHealth a={a} up={data!.up} />;
    else if (tab === "tools") body = <Tools go={go} />;
  }
  const extra = !member && tab !== "members" ? slots[tab] : null;

  return (
    <div className="page-wide ap" data-admin-portal>
      <div className="ap-top">
        <PageHead className="ap-title" title="Merlin Admin" actions={<span className="ap-date">{today}</span>} />
        <nav className="ap-tabs" aria-label="Admin sections">
          {SECTIONS.map((s) => (
            <button key={s.key} type="button" className={`ap-tab${tab === s.key ? " on" : ""}`} aria-current={tab === s.key ? "page" : undefined} onClick={() => go(s.key)} data-admin-tab={s.key}>
              {s.label}
            </button>
          ))}
        </nav>
      </div>
      <div className="ap-pad">
        <button type="button" className="ap-chip" onClick={() => go("members", undefined, true)} data-test-chip>
          <span>{r ? `${plural(r.testCount, "test account is", "test accounts are")} left out of every number` : "Test accounts are left out of every number"}</span>
          <span className="ap-chip-go">View them</span>
        </button>
        {error ? (
          <p className="ap-sub" role="status">
            {error}
          </p>
        ) : null}
        {!r && !error ? <p className="ap-sub">Loading the numbers</p> : null}
        {body}
      </div>
      {extra ? <div className="ap-legacy tp-pm">{extra}</div> : null}
    </div>
  );
}

/** Each section on its own, for scripts/test-admin2.mts (drawn without the shell's fetch). */
export const PORTAL_SECTIONS = { Overview, Trends, Activation, Retention, Revenue, Network, Members, DataQuality, SystemHealth, Tools };
