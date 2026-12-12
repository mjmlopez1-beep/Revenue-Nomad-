"use client";

/**
 * Starter emails, in Pilot metrics (lib/starter, app/api/admin/starter): start a pilot or a full run
 * with a credit cap, and read how it goes. Counts only: companies tried, people sent, emails found,
 * hit rate and credits spent, for decision makers and fractionals. Never a name, an email or a domain.
 * The run goes on on the server; while it runs the card reads the counts again every few seconds.
 */
import { useCallback, useEffect, useState } from "react";
import type { StarterStatus } from "@/lib/starter/store";
import { GROUP_WORDS, PILOT, runWords, type StarterGroup } from "@/lib/starter/types";

const API = "/api/admin/starter";
const n0 = (n: number) => n.toLocaleString("en-US");

async function call<T>(body?: Record<string, unknown>): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const r = await fetch(API, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : { headers: { accept: "application/json" } }).catch(() => null);
  const j = (await r?.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!r?.ok || !j) return { ok: false, error: j?.error ?? "That didn't go through. Try again." };
  return { ok: true, data: j };
}

export function StarterEmails() {
  const [st, setSt] = useState<StarterStatus | null>(null);
  const [cap, setCap] = useState("10000");
  const [companies, setCompanies] = useState("1000");
  const [fractionals, setFractionals] = useState("1000");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await call<StarterStatus>();
    if (r.ok) setSt(r.data);
    else setNote(r.error);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const live = !!st?.running || !!(st?.current && !st.current.endedAt);
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => void load(), 5000);
    return () => clearInterval(t);
  }, [live, load]);

  const start = async (body: Record<string, unknown>) => {
    setBusy(true);
    setNote(null);
    const r = await call<{ message: string; status: StarterStatus }>({ op: "start", ...body });
    setBusy(false);
    if (!r.ok) return setNote(r.error);
    setNote(r.data.message);
    setSt(r.data.status);
  };

  const off = st && (!st.enabled ? "Off. Set RN_STARTER=1 in Railway to turn it on." : !st.keySet ? "The provider key isn't set. Set FIRECRAWL_API_KEY in Railway." : null);
  const run = st?.current ?? st?.last ?? null;
  return (
    <section className="tp-card tp-pm-card tp-pm-span6 tp-tm" data-starter-emails>
      <div className="tp-pm-card-top">
        <h2 className="tp-card-h">Starter emails</h2>
      </div>
      <p className="tp-small muted">
        Finds verified work emails for decision makers at companies on file and for fractionals on file, on the server. Members see them as &quot;Added by Merlin&quot; and open
        one for 1 credit. Nobody in California, outside the United States or who opted out is ever sent.
      </p>
      {off && (
        <p className="tp-small" role="status" data-starter-off>
          {off}
        </p>
      )}
      <div className="tp-tm-form">
        <button type="button" className="btn btn-sm btn-pine" disabled={busy || !!off || live} aria-busy={busy} onClick={() => void start({ mode: "pilot" })} data-starter-pilot>
          Start pilot ({n0(PILOT.companies)} companies, {n0(PILOT.fractionals)} fractionals, {n0(PILOT.maxCredits)} credits at most)
        </button>
      </div>
      <form
        className="tp-tm-form"
        onSubmit={(e) => {
          e.preventDefault();
          void start({ mode: "full", maxCredits: Number(cap), companies: Number(companies), fractionals: Number(fractionals) });
        }}
      >
        <label className="tp-tm-field">
          <span className="tp-small">Credit cap</span>
          <input className="input" inputMode="numeric" value={cap} onChange={(e) => setCap(e.target.value.replace(/\D/g, ""))} />
        </label>
        <label className="tp-tm-field">
          <span className="tp-small">Companies</span>
          <input className="input" inputMode="numeric" value={companies} onChange={(e) => setCompanies(e.target.value.replace(/\D/g, ""))} />
        </label>
        <label className="tp-tm-field">
          <span className="tp-small">Fractionals</span>
          <input className="input" inputMode="numeric" value={fractionals} onChange={(e) => setFractionals(e.target.value.replace(/\D/g, ""))} />
        </label>
        <button type="submit" className="btn btn-sm" disabled={busy || !!off || live || !Number(cap)}>
          Start full run
        </button>
      </form>
      {note && (
        <p className="tp-small muted" role="status">
          {note}
        </p>
      )}
      {run && (
        <p className="tp-small" data-starter-status>
          {st?.current && !st.current.endedAt ? "Now: " : "Last run: "}
          {runWords(run)}
        </p>
      )}
      {st && (
        <ul className="tp-small muted" data-starter-ledger>
          {(["dm", "fr"] as StarterGroup[]).map((g) => (
            <li key={g}>
              {GROUP_WORDS[g]}, all runs: {n0(st.ledger[g].hit)} found, {n0(st.ledger[g].miss)} not found, {n0(st.ledger[g].rejected)} not kept, {n0(st.ledger[g].error)} failed;{" "}
              {n0(st.onFile[g])} on file now.
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
