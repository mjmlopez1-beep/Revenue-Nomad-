"use client";

/**
 * Admin, Growth: "Fractionals to invite", the monthly email (lib/inviteMonthly.ts). Its counts, "Send me this email" (the
 * admin's own contacts, to their own address only) and "Count who gets it" (a dry run: counts, nothing sent). Both work
 * while the email is off for members, so the owner sees it first.
 */
import { useState, type ReactNode } from "react";
import type { MonthlyDry } from "@/lib/inviteMonthly";
import type { HealthStats } from "@/lib/health";
import { errorText } from "../../ui/shared";

const n0 = (n: number) => n.toLocaleString("en-US");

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
    <Card tag={counts?.on ? "On" : "Off for members"} title="Fractionals to invite, monthly" line={counts?.on ? "It goes on the third Wednesday of the month, in the morning." : "Send it to yourself first. Members get it once RN_INVITE_MONTHLY is on."} data="monthly-invite">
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
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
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
