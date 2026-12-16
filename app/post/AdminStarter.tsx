"use client";

/**
 * Starter emails, in Pilot metrics (lib/starter, app/api/admin/starter): start a pilot or a full run
 * with a credit cap, and read how it goes. Counts only: companies tried, people sent, emails found,
 * hit rate and credits spent, for decision makers, fractionals at their firm's domain, fractionals
 * by profile link and fractionals search first (with profiles, firms and firm websites found). Never a name, an email, a domain or a link.
 * The run goes on on the server; while it runs the card reads the counts again every few seconds.
 * Import a results file from a run done outside the app: every row goes through the same rules on
 * the server (lib/starter/import.ts), and the card shows counts only.
 */
import { useCallback, useEffect, useState } from "react";
import type { StarterStatus } from "@/lib/starter/store";
import type { ImportResult } from "@/lib/starter/import";
import { FRACTIONAL_TARGET, GROUP_WORDS, PILOT, STARTER_GROUPS, runWords } from "@/lib/starter/types";

const API = "/api/admin/starter";
const n0 = (n: number) => n.toLocaleString("en-US");
/** The largest results file (the server checks it too). */
const MAX_FILE = 5 * 1024 * 1024;

/** An import's counts in words. Counts only. */
export function importWords(r: ImportResult): string {
  const skips = Object.entries(r.skipped).filter(([, n]) => n);
  const skipped = skips.reduce((a, [, n]) => a + (n ?? 0), 0);
  return [
    `Added ${n0(r.added.decisionMakers)} decision maker emails (${n0(r.added.newPeople)} new people) and ${n0(r.added.fractionals)} fractional emails.`,
    `${n0(r.duplicates)} already on file from this set.`,
    `${n0(skipped)} skipped${skips.length ? `: ${skips.map(([why, n]) => `${why} ${n0(n ?? 0)}`).join(", ")}` : ""}.`,
    `Read ${n0(r.rows.decisionMakers)} decision makers and ${n0(r.rows.fractionals)} fractionals.`,
  ].join(" ");
}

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
  const [profiles, setProfiles] = useState("1000");
  const [searches, setSearches] = useState("1000");
  const [target, setTarget] = useState(String(FRACTIONAL_TARGET));
  const [frCap, setFrCap] = useState("5000");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [imported, setImported] = useState<string | null>(null);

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

  const importFile = async (f: File | undefined) => {
    if (!f) return;
    setNote(null);
    if (f.size > MAX_FILE) return setNote("That file is over 5 MB. Split it and import each part.");
    setBusy(true);
    const text = await f.text().catch(() => "");
    const r = await fetch(`${API}?op=import`, { method: "POST", headers: { "content-type": "application/json" }, body: text }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { result?: ImportResult; status?: StarterStatus; error?: string } | null;
    setBusy(false);
    if (!r?.ok || !j?.result) return setNote(j?.error ?? "That didn't go through. Try again.");
    setImported(importWords(j.result));
    if (j.status) setSt(j.status);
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
          Start pilot ({n0(PILOT.companies)} companies, {n0(PILOT.fractionals + PILOT.profiles + PILOT.searches)} fractionals, {n0(PILOT.maxCredits)} credits at most)
        </button>
      </div>
      <form
        className="tp-tm-form"
        onSubmit={(e) => {
          e.preventDefault();
          void start({ mode: "full", maxCredits: Number(cap), companies: Number(companies), fractionals: Number(fractionals), profiles: Number(profiles), searches: Number(searches) });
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
          <span className="tp-small">Fractionals with a firm site</span>
          <input className="input" inputMode="numeric" value={fractionals} onChange={(e) => setFractionals(e.target.value.replace(/\D/g, ""))} />
        </label>
        <label className="tp-tm-field">
          <span className="tp-small">Fractionals by profile link</span>
          <input className="input" inputMode="numeric" value={profiles} onChange={(e) => setProfiles(e.target.value.replace(/\D/g, ""))} data-starter-profiles />
        </label>
        <label className="tp-tm-field">
          <span className="tp-small">Fractionals by search</span>
          <input className="input" inputMode="numeric" value={searches} onChange={(e) => setSearches(e.target.value.replace(/\D/g, ""))} data-starter-searches />
        </label>
        <button type="submit" className="btn btn-sm" disabled={busy || !!off || live || !Number(cap)}>
          Start full run
        </button>
      </form>
      <form
        className="tp-tm-form"
        onSubmit={(e) => {
          e.preventDefault();
          void start({ mode: "fractionals", maxCredits: Number(frCap), target: Number(target) });
        }}
        data-starter-fractionals
      >
        <label className="tp-tm-field">
          <span className="tp-small">Fractional emails to find</span>
          <input className="input" inputMode="numeric" value={target} onChange={(e) => setTarget(e.target.value.replace(/\D/g, ""))} />
        </label>
        <label className="tp-tm-field">
          <span className="tp-small">Credit cap</span>
          <input className="input" inputMode="numeric" value={frCap} onChange={(e) => setFrCap(e.target.value.replace(/\D/g, ""))} />
        </label>
        <button type="submit" className="btn btn-sm" disabled={busy || !!off || live || !Number(frCap) || !Number(target)}>
          Find fractionals only
        </button>
      </form>
      <div className="tp-tm-form">
        <label className="tp-tm-field">
          <span className="tp-small">Import a results file (JSON, up to 5 MB)</span>
          <input
            className="input"
            type="file"
            accept="application/json,.json"
            disabled={busy}
            onChange={(e) => {
              void importFile(e.target.files?.[0]);
              e.target.value = "";
            }}
            data-starter-import
          />
        </label>
      </div>
      {imported && (
        <p className="tp-small" role="status" data-starter-imported>
          {imported}
        </p>
      )}
      {note && (
        <p className="tp-small muted" role="status">
          {note}
        </p>
      )}
      {st?.fractionalEmails && (
        <p className="tp-small" data-starter-fractional-total>
          Fractional emails on file: {n0(st.fractionalEmails.total)} of {n0(st.fractionalEmails.goal)} ({n0(st.fractionalEmails.starter)} from the starter set,{" "}
          {n0(st.fractionalEmails.ownSites)} from their own websites).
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
          {STARTER_GROUPS.map((g) => (
            <li key={g} data-starter-group={g}>
              {GROUP_WORDS[g]}, all runs: {n0(st.ledger[g]?.hit ?? 0)} found, {n0(st.ledger[g]?.miss ?? 0)} not found, {n0(st.ledger[g]?.rejected ?? 0)} not kept, {n0(st.ledger[g]?.error ?? 0)} failed;{" "}
              {n0(st.onFile[g] ?? 0)} on file now.
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
