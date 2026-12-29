"use client";
/** Public pages somebody reported (lib/proof, RN_CASE_PAGES), a page in Controls: which page, why and when, never by whom. One tap takes a page down for everyone. */
import { useEffect, useState } from "react";
import type { ReportRow } from "@/lib/proof/store";
import { shortDay } from "@/lib/pipeline";
import type { Wanted } from "@/lib/site/built";
import { handOf } from "@/lib/site/hand";
import { BrandLogo } from "../../ui/BrandLogo";
import { useToast } from "../../ui/shared";
import { Head, Tab } from "./Portal3";

const ask = async (body?: unknown): Promise<{ reports?: ReportRow[]; error?: string }> => {
  const r = await fetch("/api/admin/proof", body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" }).catch(() => null);
  return ((await r?.json().catch(() => null)) as { reports?: ReportRow[]; error?: string } | null) ?? { error: "That didn't go through. Try again." };
};
/** On the Data page: a person who sent the Talk form asks for it to go. Counts only: no member and no message is shown. */
export function SenderGone() {
  const toast = useToast();
  const [any, setAny] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [n, setN] = useState<{ leads: number; deals: number } | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => void fetch("/api/admin/proof?sender=1", { cache: "no-store" }).then((r) => r.json()).then((j: { any?: boolean }) => setAny(!!j.any)).catch(() => undefined), []);
  if (!any) return null;
  const go = async (yes: boolean) => {
    setBusy(true);
    setErr("");
    const r = (await ask({ op: "sender", email, name, go: yes })) as { leads?: number; deals?: number; error?: string };
    setBusy(false);
    if (r.leads === undefined || r.deals === undefined) return setErr(r.error ?? "That didn't go through. Try again.");
    if (!yes) return setN({ leads: r.leads, deals: r.deals });
    setN(null);
    setEmail("");
    setName("");
    toast("What this person sent is deleted");
  };
  const count = (x: number, one: string) => `${x.toLocaleString("en-US")} ${one}${x === 1 ? "" : "s"}`;
  const none = n && !n.leads && !n.deals;
  return (
    <article className="a3-card" data-a3-sender>
      <Tab tone="moss">Privacy</Tab>
      <h2>{!n ? "Delete a sender." : none ? "Merlin holds nothing from this person." : `${[n.leads ? count(n.leads, "lead") : "", n.deals ? count(n.deals, "deal") : ""].filter(Boolean).join(" and ")} will change.`}</h2>
      {n && !none ? <p>Sent emails and Slack posts can’t be called back.</p> : null}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void go(false);
        }}
      >
        <label className="a3-sf">
          The sender’s email
          <input type="email" value={email} maxLength={160} autoComplete="off" onChange={(e) => (setEmail(e.target.value), setN(null), setErr(""))} />
        </label>
        <label className="a3-sf">
          Their full name, for deals whose lead is deleted
          <input value={name} maxLength={80} autoComplete="off" onChange={(e) => (setName(e.target.value), setN(null), setErr(""))} />
        </label>
        {err ? <p role="alert">{err}</p> : null}
        <div className="a3-acts">
          {n && !none ? (
            <>
              <button type="button" className="m-btn m-btn-primary" disabled={busy} onClick={() => void go(true)} data-a3-sender-go>
                Delete it
              </button>
              <button type="button" className="m-btn m-btn-secondary" disabled={busy} onClick={() => setN(null)}>
                Keep it
              </button>
            </>
          ) : (
            <button type="submit" className="m-btn m-btn-secondary" disabled={busy || !email.trim()}>
              Find leads
            </button>
          )}
        </div>
      </form>
    </article>
  );
}
export function PagesReported() {
  const toast = useToast();
  const [v, setV] = useState<ReportRow[] | null>(null);
  const [off, setOff] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => void ask().then((r) => (r.reports ? setV(r.reports) : setOff(true))), []);
  const settle = async (r: ReportRow, op: "keep" | "remove" | "back", say: string) => {
    setBusy(true);
    const y = await ask({ id: r.id, op });
    setBusy(false);
    if (!y.reports) return toast(y.error!, true);
    setV(y.reports);
    toast(say);
  };
  if (off) return <p className="a3-mut">Public pages are off.</p>;
  if (!v) return <p className="a3-mut" role="status">Loading</p>;
  if (!v.length) return <p className="a3-mut">Nobody reported a page.</p>;
  const btn = (r: ReportRow, op: "keep" | "remove" | "back", t: string, say: string) => (
    <button type="button" className={`m-btn ${op === "remove" ? "m-btn-primary" : "m-btn-secondary"}`} disabled={busy} onClick={() => void settle(r, op, say)}>
      {t}
    </button>
  );
  return (
    <>
      {[...v].sort((a, b) => Number(b.status === "open") - Number(a.status === "open") || b.at.localeCompare(a.at)).map((r) => (
        <article key={r.id} className="a3-card" data-a3-page={r.status}>
          <Tab tone={r.status === "open" ? "gold" : "moss"}>{r.status === "open" ? "Waiting" : r.status === "removed" ? "Taken down" : "Kept"}</Tab>
          <h2>{r.why}</h2>
          <p>
            {r.up ? (
              <a href={r.path} target="_blank" rel="noopener noreferrer">
                {r.path}
              </a>
            ) : (
              r.path
            )}{" "}
            · {shortDay(r.at.slice(0, 10))}
          </p>
          <div className="cst-acts" style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 12 }}>
            {r.status === "open" ? (
              <>
                {btn(r, "remove", "Take the page down", "The page is down")}
                {btn(r, "keep", "Leave it up", "The page stays up")}
              </>
            ) : r.status === "removed" ? (
              btn(r, "back", "Put it back", "Its member can show the page again")
            ) : null}
          </div>
        </article>
      ))}
    </>
  );
}

/** Website builders members named that Merlin can't connect (lib/site/built.ts counts, RN_SITE_CONNECT): how many, never who. */
export function Builders() {
  const [v, setV] = useState<Wanted | null | "off">(null);
  useEffect(() => void fetch("/api/admin/proof?sites=1", { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject(r))).then((j: Wanted) => setV(j), () => setV("off")), []);
  if (v === "off") return <Head title="Connecting websites is off." />;
  if (!v) return <p className="a3-mut" role="status">Loading</p>;
  const top = v.rows[0];
  const most = Math.max(...v.rows.map((r) => r.n), 1);
  const tie = v.rows.filter((r) => r.n === top?.n).length > 1;
  return (
    <div data-a3-builders>
      <Head title={!v.members ? "Nobody named a builder yet." : !top ? "No builder has 3 members yet." : tie ? "Two or more builders lead." : `${top.name} is the most wanted.`} line={v.members ? `${v.members} ${v.members === 1 ? "member" : "members"} named a builder Merlin can’t connect.` : undefined} />
      {v.members ? (
        <article className="a3-card">
          <table className="a3-want">
            <thead>
              <tr>
                <th scope="col" colSpan={2}>Builder</th>
                <th scope="col">Members</th>
                <th scope="col">Want an alert</th>
              </tr>
            </thead>
            <tbody>
              {v.rows.map((r) => {
                const brand = handOf(r.key)?.brand;
                return (
                  <tr key={r.key ?? r.name}>
                    <th scope="row">
                      <span>
                        {brand ? <BrandLogo brand={brand} size={18} named /> : null}
                        {r.name}
                      </span>
                    </th>
                    <td aria-hidden="true">
                      <i style={{ width: `${(100 * r.n) / most}%` }} />
                    </td>
                    <td>{r.n}</td>
                    <td>{r.alert}</td>
                  </tr>
                );
              })}
              {v.others ? (
                <tr>
                  <th scope="row">Others</th>
                  <td>Builders named by fewer than 3 members</td>
                  <td>{v.others}</td>
                  <td>–</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </article>
      ) : null}
    </div>
  );
}
