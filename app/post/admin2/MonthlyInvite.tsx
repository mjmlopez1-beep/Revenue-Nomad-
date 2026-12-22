"use client";

/**
 * Admin, Growth: the scheduled emails (lib/cadence, lib/inviteMonthly.ts). "Send me this" for each of the four (the admin's
 * own, to their own address only), "Count the next 4 weeks" (by day, counts, nothing sent), and the monthly invites' own
 * counts with who would get it now. All of it works while the emails are off for members, so the owner sees them first.
 */
import { useState, type ReactNode } from "react";
import type { MonthlyDry } from "@/lib/inviteMonthly";
import type { SchedDry } from "@/lib/cadence/run";
import type { SchedKind } from "@/lib/cadence/core";
import type { PolicyCount } from "@/lib/policy/notice";
import type { HealthStats } from "@/lib/health";
import { errorText } from "../../ui/shared";

const n0 = (n: number) => n.toLocaleString("en-US");

const KINDS: { key: SchedKind; name: string; test: string }[] = [
  { key: "crystal", name: "Crystal Ball", test: "Test Crystal Ball" },
  { key: "weekly", name: "Weekly email", test: "Test weekly email" },
  { key: "podpicks", name: "A pod that fits", test: "Test pod email" },
  { key: "toinvite", name: "Fractionals to invite", test: "Test invites email" },
];
type CardOf = (p: { tag?: string; title?: ReactNode; line?: ReactNode; children?: ReactNode; data?: string }) => ReactNode;
type RowsOf = (p: { items: [ReactNode, ReactNode][] }) => ReactNode;
const ROW = { display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 } as const;

/** The four scheduled emails: one of each to the admin, and the next 4 weeks as counts. */
export function ScheduledCard({ Card, Rows, counts }: { Card: CardOf; Rows: RowsOf; counts: HealthStats["scheduled"] | null }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<{ t: string; bad: boolean } | null>(null);
  const [plan, setPlan] = useState<SchedDry | null>(null);
  const on = !!counts?.on;
  const ask = async (key: string, body: Record<string, string>) => {
    setBusy(key);
    setSaid(null);
    try {
      const r = await fetch("/api/admin/invite-monthly", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = (await r.json().catch(() => null)) as { message?: string; plan?: SchedDry; error?: string } | null;
      if (!r.ok || !j) setSaid({ t: errorText(r.status, j?.error, "That didn't go through. Try again."), bad: true });
      else if (j.plan) setPlan(j.plan);
      else setSaid({ t: j.message ?? "Sent.", bad: false });
    } catch {
      setSaid({ t: "Merlin couldn't be reached. Check your connection and try again.", bad: true });
    }
    setBusy(null);
  };
  return (
    <Card tag={on ? "On" : "Off for members"} title="Scheduled emails" line={on ? "Each goes in the member's own time zone. A test comes to your email only." : counts?.waits ? "Members get them once the new Privacy Policy starts. A test comes to your email only." : "A test comes to your email only. Members get them once RN_EMAIL_CADENCE is on and the new Privacy Policy has started."} data="scheduled-emails">
      {counts ? <Rows items={[["Crystal Ball sent", n0(counts.crystal)], ["Weekly emails sent", n0(counts.weekly)], ["Pod emails sent", n0(counts.podpicks)]]} /> : null}
      <div style={ROW}>
        {KINDS.map((k) => (
          <button key={k.key} type="button" className="ap-btn ghost" disabled={!!busy} onClick={() => void ask(k.key, { op: "test", kind: k.key })} data-sched-test={k.key}>
            {busy === k.key ? "Sending…" : k.test}
          </button>
        ))}
        <button type="button" className="ap-btn" disabled={!!busy} onClick={() => void ask("plan", { op: "plan" })} data-sched-plan>
          {busy === "plan" ? "Counting…" : "Count next 4 weeks"}
        </button>
      </div>
      {said ? (
        <p className="ap-sub" role={said.bad ? "alert" : "status"}>
          {said.t}
        </p>
      ) : null}
      {plan ? (
        <div role="status" data-sched-days>
          <Rows
            items={[
              ["Members looked at", n0(plan.looked)],
              ...(plan.unread ? [["Couldn't be read now", n0(plan.unread)] as [string, string]] : []),
              ...KINDS.map((k) => [`Would get ${k.name}`, n0(plan.members[k.key])] as [string, string]),
              ["Would meet 3 in 7 days", n0(plan.members.capped)],
              ...plan.days.map((d) => [d.day, [...KINDS.filter((k) => d[k.key]).map((k) => `${k.name} ${n0(d[k.key])}`), ...(d.capped ? [`held back ${n0(d.capped)}`] : [])].join(", ")] as [string, string]),
            ]}
          />
        </div>
      ) : null}
    </Card>
  );
}

/** The notice that the Privacy Policy changes (lib/policy): one to the admin, who would be told, and how it went. Counts only. */
export function PolicyNoticeCard({ Card, Rows, counts }: { Card: CardOf; Rows: RowsOf; counts: HealthStats["policy"] | null }) {
  const [busy, setBusy] = useState<null | "policy-test" | "policy-count">(null);
  const [said, setSaid] = useState<{ t: string; bad: boolean } | null>(null);
  const [who, setWho] = useState<PolicyCount | null>(null);
  const ask = async (op: "policy-test" | "policy-count") => {
    setBusy(op);
    setSaid(null);
    try {
      const r = await fetch("/api/admin/invite-monthly", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op }) });
      const j = (await r.json().catch(() => null)) as { message?: string; count?: PolicyCount; error?: string } | null;
      if (!r.ok || !j) setSaid({ t: errorText(r.status, j?.error, "That didn't go through. Try again."), bad: true });
      else if (j.count) setWho(j.count);
      else setSaid({ t: j.message ?? "Sent.", bad: false });
    } catch {
      setSaid({ t: "Merlin couldn't be reached. Check your connection and try again.", bad: true });
    }
    setBusy(null);
  };
  const line = counts?.live ? "The new policy is in effect." : !counts?.on ? "A test comes to your email only. Members get it once RN_POLICY_NOTICE is on, a week before the new policy starts." : counts.begun ? "It is going out, once to each member." : "It goes a week before the new policy starts, at 9 AM Eastern.";
  return (
    <Card tag={counts?.on ? "On" : "Off for members"} title="Privacy policy notice" line={line} data="policy-notice">
      {counts ? (
        <Rows
          items={[
            ["New policy starts", counts.day ?? "7 days after the last notice"],
            ["Sent", n0(counts.sent)],
            ["Waiting", n0(counts.waiting)],
            ["Refused, to try again", n0(counts.refused)],
            ["Failed", n0(counts.failed)],
            ["No answer, may have gone", n0(counts.unknown)],
          ]}
        />
      ) : null}
      {who ? (
        <div role="status" data-policy-who>
          <Rows
            items={[
              ["Would be told now", n0(who.members)],
              ["Closed", n0(who.out.closed)],
              ["Test accounts", n0(who.out.test)],
              ["Address not proven", n0(who.out.unproven)],
              ["Asked for no email ever", n0(who.out.optedOut)],
              ["Never signed in", n0(who.out.away)],
            ]}
          />
        </div>
      ) : null}
      <div style={ROW}>
        <button type="button" className="ap-btn ghost" disabled={!!busy} onClick={() => void ask("policy-test")} data-policy-test>
          {busy === "policy-test" ? "Sending…" : "Test policy notice"}
        </button>
        <button type="button" className="ap-btn ghost" disabled={!!busy} onClick={() => void ask("policy-count")} data-policy-count>
          {busy === "policy-count" ? "Counting…" : "Count who gets it"}
        </button>
      </div>
      {said ? (
        <p className="ap-sub" role={said.bad ? "alert" : "status"}>
          {said.t}
        </p>
      ) : null}
    </Card>
  );
}

export function MonthlyInviteCard({ Card, Rows, counts }: { Card: (p: { tag?: string; title?: ReactNode; line?: ReactNode; children?: ReactNode; data?: string }) => ReactNode; Rows: (p: { items: [ReactNode, ReactNode][] }) => ReactNode; counts: HealthStats["monthlyInvite"] | null }) {
  const [busy, setBusy] = useState<null | "test" | "dry">(null);
  const [said, setSaid] = useState<{ t: string; bad: boolean } | null>(null);
  const [dry, setDry] = useState<MonthlyDry | null>(null);
  const ask = async (op: "test" | "dry") => {
    setBusy(op);
    setSaid(null);
    try {
      const r = await fetch("/api/admin/invite-monthly", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op }) });
      const j = (await r.json().catch(() => null)) as { message?: string; dry?: MonthlyDry; error?: string } | null;
      if (!r.ok || !j) setSaid({ t: errorText(r.status, j?.error, "That didn't go through. Try again."), bad: true });
      else if (j.dry) setDry(j.dry);
      else setSaid({ t: j.message ?? "Sent.", bad: false });
    } catch {
      setSaid({ t: "Merlin couldn't be reached. Check your connection and try again.", bad: true });
    }
    setBusy(null);
  };
  return (
    <Card tag={counts?.on ? "On" : "Off for members"} title="Fractionals to invite, monthly" line={counts?.on ? "It goes on the third Wednesday of the month, in the morning." : "Send it to yourself first. Members get it once RN_INVITE_MONTHLY is on and the new Privacy Policy has started."} data="monthly-invite">
      {counts ? (
        <Rows
          items={[
            ["Emails sent", n0(counts.sent)],
            ["Opened the button", n0(counts.opened)],
            ["Invites sent from it", n0(counts.invites)],
            ["Joined from those", n0(counts.joined)],
          ]}
        />
      ) : null}
      {dry ? (
        <div role="status" data-monthly-dry>
          <Rows
            items={[
              ["Would get it now", n0(dry.members)],
              ...dry.listed.map((n, i) => [`Emails listing ${i + 1} ${i ? "people" : "person"}`, n0(n)] as [string, string]),
              ["Emails naming nobody", n0(dry.unnamed)],
              ["Already had this month's", n0(dry.had)],
              ["Had 3 emails this week", n0(dry.full)],
              ["Turned off, closed, hidden or test", n0(dry.off)],
              ["Nobody to list", n0(dry.nobody)],
            ]}
          />
        </div>
      ) : null}
      <div style={ROW}>
        <button type="button" className="ap-btn ghost" disabled={!!busy} onClick={() => void ask("test")} data-monthly-test>
          {busy === "test" ? "Sending…" : "Send me this email"}
        </button>
        <button type="button" className="ap-btn ghost" disabled={!!busy} onClick={() => void ask("dry")} data-monthly-count>
          {busy === "dry" ? "Counting…" : "Count who gets it"}
        </button>
      </div>
      {said ? (
        <p className="ap-sub" role={said.bad ? "alert" : "status"}>
          {said.t}
        </p>
      ) : null}
    </Card>
  );
}
