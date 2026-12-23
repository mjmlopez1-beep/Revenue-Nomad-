"use client";

/**
 * Admin, Tools: the one email that tells members Merlin will record the steps they take (lib/stepsNotice.ts). It goes only
 * from here, after a second tap, once to each member. Counts only: never who.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { StepsNoticeLook, StepsSent } from "@/lib/stepsNotice";
import { dayWords } from "@/lib/policy/core";
import { errorText } from "../../ui/shared";

type CardOf = (p: { tag?: string; title?: ReactNode; line?: ReactNode; children?: ReactNode; data?: string }) => ReactNode;
type RowsOf = (p: { items: [ReactNode, ReactNode][] }) => ReactNode;
const n0 = (n: number) => n.toLocaleString("en-US");
const members = (n: number) => `${n0(n)} ${n === 1 ? "member" : "members"}`;
const ROW = { display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 } as const;

export function StepsNoticeCard({ Card, Rows }: { Card: CardOf; Rows: RowsOf }) {
  const [look, setLook] = useState<StepsNoticeLook | null>(null);
  const [busy, setBusy] = useState<string | null>("look");
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false);
  const [said, setSaid] = useState<{ t: string; bad: boolean } | null>(null);
  const ask = useCallback(async (body: { op: string; count?: number }) => {
    setBusy(body.op);
    try {
      const r = await fetch("/api/admin/steps-notice", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = (await r.json().catch(() => null)) as { look?: StepsNoticeLook; sent?: StepsSent; message?: string; error?: string } | null;
      if (r.ok && j) return j;
      setSaid({ t: errorText(r.status, j?.error, "That didn't go through. Try again."), bad: true });
    } catch {
      setSaid({ t: "Merlin couldn't be reached. Check your connection and try again.", bad: true });
    } finally {
      setBusy(null);
    }
    return null;
  }, []);
  const read = useCallback(() => ask({ op: "look" }).then((j) => void (j?.look && setLook(j.look))), [ask]);
  useEffect(() => void read(), [read]);
  const send = async () => {
    setSure(false);
    setSaid(null);
    const j = await ask({ op: "send", count: look!.left });
    if (j?.sent) setSaid({ t: `Sent to ${members(j.sent.sent)}.${j.sent.failed ? ` ${n0(j.sent.failed)} didn't go out: try again later.` : ""}${j.sent.unsure ? ` ${n0(j.sent.unsure)} gave no answer and won't be emailed again.` : ""}`, bad: !!(j.sent.failed || j.sent.unsure) });
    await read();
  };
  const next = look ? Math.min(look.left, look.max) : 0;
  return (
    <Card tag={!look ? undefined : look.left ? "Waiting for you" : "Sent"} title="Tell members Merlin will record their steps" line={look ? `Sent today, it says ${dayWords(look.day)}. Each member gets it once.` : undefined} data="steps-notice">
      {look ? (
        <Rows
          items={[
            ["Still to email", n0(look.left)],
            ["Emailed", n0(look.sent)],
            ["Turned it off", n0(look.off)],
            ["Agreed as they joined", n0(look.joined)],
            ...(look.unsure ? [["No answer from the mail service", n0(look.unsure)] as [string, string]] : []),
          ]}
        />
      ) : null}
      <div style={ROW}>
        <button type="button" className="ap-btn ghost" disabled={!look} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Close the email" : "Read the email"}
        </button>
        <button type="button" className="ap-btn ghost" disabled={!!busy} onClick={() => (setSaid(null), void ask({ op: "test" }).then((j) => j?.message && setSaid({ t: j.message, bad: false })))} data-steps-test>
          {busy === "test" ? "Sending…" : "Email it to me"}
        </button>
        {!look || !look.left ? null : sure ? (
          <>
            <button type="button" className="ap-btn" disabled={!!busy} onClick={() => void send()} data-steps-sure>
              Yes, email {members(next)}
            </button>
            <button type="button" className="ap-btn ghost" onClick={() => setSure(false)}>
              Don&apos;t send
            </button>
          </>
        ) : (
          <button type="button" className="ap-btn" disabled={!!busy} onClick={() => (setSaid(null), setSure(true))} data-steps-send>
            {busy === "send" ? "Sending…" : `Send to ${members(next)}`}
          </button>
        )}
      </div>
      {said ? (
        <p className="ap-sub" role={said.bad ? "alert" : "status"}>
          {said.t}
        </p>
      ) : null}
      {open && look ? <iframe title={look.email.subject} srcDoc={look.email.html} sandbox="" style={{ width: "100%", height: 620, marginTop: 12, border: "1px solid #d9dfd3", borderRadius: 12, background: "#fff" }} /> : null}
    </Card>
  );
}
