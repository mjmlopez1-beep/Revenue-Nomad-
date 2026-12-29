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
import type { AgainPreview } from "@/lib/starter/again";
import { AGAIN_TRIAL, FRACTIONAL_TARGET, GROUP_WORDS, PILOT, STARTER_GROUPS, STEP_WORDS, STOP_WORDS, costPerEmail, nightWords, runWords, type AgainStep, type StarterRun } from "@/lib/starter/types";
import type { ClaimPilotStatus, ClaimPreview, ClaimSendResult } from "@/lib/claimPilot";
import { CLAIM_DAILY_MAX, CLAIM_DEFAULT_N } from "@/lib/claimMail";

type CardStatus = StarterStatus & { claim?: ClaimPilotStatus };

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
  const [st, setSt] = useState<CardStatus | null>(null);
  // The credit caps start empty (owner, Dec 18, 2026): the admin types the most a run may spend, never a number left in.
  const [cap, setCap] = useState("");
  const [companies, setCompanies] = useState("1000");
  const [fractionals, setFractionals] = useState("1000");
  const [profiles, setProfiles] = useState("1000");
  const [searches, setSearches] = useState("1000");
  const [target, setTarget] = useState(String(FRACTIONAL_TARGET));
  const [frCap, setFrCap] = useState("");
  /** The run waiting for the admin's Yes, with exactly what it will do. Nothing starts without it. */
  const [ask, setAsk] = useState<{ body: Record<string, unknown>; words: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [imported, setImported] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await call<CardStatus>();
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
      {st && <SecondPass run={st.current?.again ? st.current : st.last?.again ? st.last : null} trial={st.trial} live={live} disabled={busy || !!off || live} onStart={start} />}
      <div className="tp-tm-form">
        <button
          type="button"
          className="btn btn-sm btn-pine"
          disabled={busy || !!off || live}
          aria-busy={busy}
          onClick={() =>
            setAsk({
              body: { mode: "pilot" },
              words: `Start the pilot? It looks up work emails for ${n0(PILOT.companies)} companies and ${n0(PILOT.fractionals + PILOT.profiles + PILOT.searches)} fractionals and spends up to ${n0(PILOT.maxCredits)} provider credits. Nobody is emailed.`,
            })
          }
          data-starter-pilot
        >
          Start pilot ({n0(PILOT.companies)} companies, {n0(PILOT.fractionals + PILOT.profiles + PILOT.searches)} fractionals, {n0(PILOT.maxCredits)} credits at most)
        </button>
      </div>
      <form
        className="tp-tm-form"
        onSubmit={(e) => {
          e.preventDefault();
          setAsk({
            body: { mode: "full", maxCredits: Number(cap), companies: Number(companies), fractionals: Number(fractionals), profiles: Number(profiles), searches: Number(searches) },
            words: `Start a full run? It looks up work emails for up to ${n0(Number(companies))} companies and ${n0(Number(fractionals) + Number(profiles) + Number(searches))} fractionals and spends up to ${n0(Number(cap))} provider credits. Nobody is emailed.`,
          });
        }}
      >
        <label className="tp-tm-field">
          <span className="tp-small">Credit cap</span>
          <input className="input" inputMode="numeric" value={cap} placeholder="For example, 10000" onChange={(e) => setCap(e.target.value.replace(/\D/g, ""))} data-starter-cap />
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
          setAsk({
            body: { mode: "fractionals", maxCredits: Number(frCap), target: Number(target) },
            words: `Find fractional emails? It looks for up to ${n0(Number(target))} emails and spends up to ${n0(Number(frCap))} provider credits. Nobody is emailed.`,
          });
        }}
        data-starter-fractionals
      >
        <label className="tp-tm-field">
          <span className="tp-small">Fractional emails to find</span>
          <input className="input" inputMode="numeric" value={target} onChange={(e) => setTarget(e.target.value.replace(/\D/g, ""))} />
        </label>
        <label className="tp-tm-field">
          <span className="tp-small">Credit cap</span>
          <input className="input" inputMode="numeric" value={frCap} placeholder="For example, 5000" onChange={(e) => setFrCap(e.target.value.replace(/\D/g, ""))} data-starter-frcap />
        </label>
        <button type="submit" className="btn btn-sm" disabled={busy || !!off || live || !Number(frCap) || !Number(target)}>
          Find fractionals only
        </button>
      </form>
      {ask && (
        <div className="tp-ca-confirm" role="group" aria-label="Start this run?" data-starter-confirm>
          <p className="tp-small">
            <strong>{ask.words}</strong>
          </p>
          <div className="tp-tm-form">
            <button
              type="button"
              className="btn btn-sm btn-pine"
              disabled={busy}
              onClick={() => {
                const body = ask.body;
                setAsk(null);
                void start(body);
              }}
              data-starter-yes
            >
              Yes, start it
            </button>
            <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setAsk(null)}>
              Not now
            </button>
          </div>
        </div>
      )}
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
      {run && !run.again && (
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
          {st.nightly && (
            <li data-starter-nightly>
              Nightly
              <ul>
                {nightWords(st.nightly).map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </li>
          )}
        </ul>
      )}
      <ClaimPilot claim={st?.claim ?? null} onStatus={(x) => setSt(x)} />
    </section>
  );
}

/**
 * The second pass for fractionals (lib/starter/again.ts): what it can do and the most it can spend, before anything starts;
 * then a trial of 100 or everyone, each behind a Yes; then the live counts. Counts only.
 */
function SecondPass({ run, trial, live, disabled, onStart }: { run: StarterRun | null; trial: StarterRun | null; live: boolean; disabled: boolean; onStart: (body: Record<string, unknown>) => Promise<void> }) {
  const [v, setV] = useState<AgainPreview | null>(null);
  const [cap, setCap] = useState("");
  const [sure, setSure] = useState<"trial" | "all" | null>(null);
  useEffect(() => {
    // Read once, and again when a run ends.
    if (live) return;
    let on = true;
    void fetch(`${API}?again=1`, { headers: { accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { preview?: AgainPreview } | null) => on && j?.preview && setV(j.preview))
      .catch(() => undefined);
    return () => void (on = false);
  }, [live]);
  const a = run?.again;
  const typed = Number(cap) || 0;
  const most = (which: "trial" | "all") => {
    const m = which === "trial" ? v?.mostTrial : v?.most;
    return m === null || m === undefined ? Math.min(typed, v?.budgetLeft ?? typed) : typed ? Math.min(m, typed) : m;
  };
  const cant = Object.entries(v?.cant ?? {}).filter(([, n]) => n).sort((x, y) => (y[1] ?? 0) - (x[1] ?? 0));
  const blocked = disabled || !v?.can || (v.left === null && !typed) || most("all") <= 0;
  const t = trial?.again;
  return (
    <div style={{ display: "grid", gap: 14, margin: "16px 0 24px" }} data-second-pass>
      <h3 className="tp-card-h" style={{ fontSize: 17 }}>Second pass for fractionals</h3>
      {!v && !live && <p className="tp-small muted">Counting who can be tried.</p>}
      {v && !live && (
        <>
          <Numbers
            rows={[
              ["People to try", n0(v.can)],
              ["Credits left", v.left === null ? "Can't be read" : n0(v.left)],
              ["Kept in reserve", n0(v.reserve)],
              ["This month's limit leaves", `${n0(v.budgetLeft)} credits`],
              ["Most it can spend", v.most === null && !typed ? "Type a cap" : n0(most("all"))],
            ]}
          />
          {cant.length > 0 && (
            <p className="tp-small muted" data-again-cant>
              Can&apos;t be tried: {cant.map(([why, n]) => `${why} ${n0(n ?? 0)}`).join(", ")}.
            </p>
          )}
          {v.left === null && (
            <label className="tp-tm-field">
              <span className="tp-small">The credits left can&apos;t be read. Type the most to spend</span>
              <input className="input" inputMode="numeric" value={cap} placeholder="For example, 1000" onChange={(e) => setCap(e.target.value.replace(/\D/g, ""))} data-again-cap />
            </label>
          )}
          {sure ? (
            <div className="tp-ca-confirm" role="group" aria-label="Start the second pass?" data-again-confirm>
              <p className="tp-small">
                <strong>
                  Try {n0(sure === "trial" ? v.trialSize : v.can)} fractionals a second time and spend up to {n0(most(sure))} credits? Nobody is emailed.
                </strong>
              </p>
              <div className="tp-tm-form">
                <button
                  type="button"
                  className="btn btn-sm btn-pine"
                  disabled={blocked}
                  onClick={() => {
                    const trialRun = sure === "trial";
                    setSure(null);
                    void onStart({ mode: "again", ...(trialRun ? { trial: true } : {}), ...(typed ? { maxCredits: typed } : {}) });
                  }}
                  data-again-yes
                >
                  Yes, start it
                </button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSure(null)}>
                  Not now
                </button>
              </div>
            </div>
          ) : (
            <div className="tp-tm-form">
              <button type="button" className={`btn btn-sm${t ? "" : " btn-pine"}`} disabled={blocked} onClick={() => setSure("trial")} data-again-trial>
                Try {AGAIN_TRIAL} first
              </button>
              <button type="button" className={`btn btn-sm${t ? " btn-pine" : ""}`} disabled={blocked} onClick={() => setSure("all")} data-again-all>
                Try all {n0(v.can)}
              </button>
            </div>
          )}
        </>
      )}
      {run && a && (
        <div style={{ display: "grid", gap: 10 }} data-again-counts>
          <p className="tp-small" role="status">
            <strong>
              {a.trial ? "Trial" : "Second pass"}: {run.endedAt ? STOP_WORDS[run.stopped ?? "done"] : `running, ${n0(a.tried)} of ${n0(a.limit)}`}
            </strong>
          </p>
          <Numbers
            rows={[
              ["Tried", n0(a.tried)],
              ["Matched", n0(a.matched)],
              ["Emails found", n0(a.found)],
              ["Credits used", n0(a.credits)],
              ["Credits left", a.left === null ? "Can't be read" : n0(a.left)],
              ["Credits an email", costPerEmail(a) === null ? "None yet" : String(costPerEmail(a))],
            ]}
          />
          {Object.values(a.errors).some(Boolean) && (
            <p className="tp-small" data-again-errors>
              Failed calls: {Object.entries(a.errors).map(([p, n]) => `${p} ${n0(n)}${a.down.includes(p) ? ", left out of this run" : ""}`).join("; ")}.
            </p>
          )}
          <details className="tp-small">
            <summary style={{ cursor: "pointer" }}>Each step</summary>
            <ul className="muted">
              {(Object.keys(STEP_WORDS) as AgainStep[]).filter((k) => a.steps[k]).map((k) => (
                <li key={k}>
                  {STEP_WORDS[k]}: {n0(a.steps[k]!.kept)} of {n0(a.steps[k]!.asked)}, {n0(a.steps[k]!.credits)} credits
                </li>
              ))}
              <li>
                Not matched: no profile {n0(a.noMatch)}, an employee by that name {n0(a.weak)}, two or more people {n0(a.several)}, California or abroad {n0(a.place)}, failed {n0(a.failed)}
              </li>
              <li>
                Matched, no email: no firm of their own {n0(a.noFirm)}, address not kept {n0(a.rejected)}
              </li>
            </ul>
          </details>
        </div>
      )}
      {t && !live && !a?.trial && (
        <p className="tp-small" data-again-trial-result>
          Last trial: {n0(t.found)} emails from {n0(t.tried)} people, {costPerEmail(t) === null ? "none to price" : `${costPerEmail(t)} credits each`}.
        </p>
      )}
      {!live && !!v?.skip.length && (
        <p className="tp-small" data-again-skip>
          Steps left out of the full run, the trial found almost nothing by them: {v.skip.map((k) => STEP_WORDS[k]).join(", ")}.
        </p>
      )}
    </div>
  );
}
/** A row of numbers, each under its name. */
function Numbers({ rows }: { rows: [string, string][] }) {
  return (
    <dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 10, margin: 0 }}>
      {rows.map(([k, x]) => (
        <div key={k}>
          <dt className="tp-small muted">{k}</dt>
          <dd style={{ margin: 0, fontWeight: 700, fontSize: 18 }}>{x}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Skips in words: "member 3, California 1". Counts only. */
const skipWords = (o: Partial<Record<string, number>>) =>
  Object.entries(o)
    .filter(([, n]) => n)
    .map(([why, n]) => `${why} ${n0(n ?? 0)}`)
    .join(", ");

/**
 * The "Claim your seat" pilot (lib/claimPilot.ts): pick how many, read every email exactly as it goes, then one tap
 * sends them. Nothing sends without that tap. Counts only: sent, opened the link, claimed. No address on the page.
 */
function ClaimPilot({ claim, onStatus }: { claim: ClaimPilotStatus | null; onStatus: (s: CardStatus) => void }) {
  const [n, setN] = useState(String(CLAIM_DEFAULT_N));
  const [preview, setPreview] = useState<ClaimPreview | null>(null);
  /** Send asks first, in the page: how many emails go out, now, and that they can't be called back. */
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const room = claim?.room ?? CLAIM_DAILY_MAX;
  const ask = async () => {
    setBusy(true);
    setNote(null);
    const r = await call<{ preview: ClaimPreview }>({ op: "claim-preview", n: Number(n) || CLAIM_DEFAULT_N });
    setBusy(false);
    if (!r.ok) return setNote(r.error);
    setPreview(r.data.preview);
    setSure(false);
    if (!r.data.preview.items.length) setNote(r.data.preview.room ? "Nobody to email right now." : `Today's ${CLAIM_DAILY_MAX} are sent. More tomorrow.`);
  };
  const send = async () => {
    if (!preview?.items.length) return;
    setBusy(true);
    setNote(null);
    const r = await call<{ result: ClaimSendResult; status: CardStatus }>({ op: "claim-send", keys: preview.items.map((x) => x.key) });
    setBusy(false);
    if (!r.ok) return setNote(r.error);
    const sk = skipWords(r.data.result.skipped);
    setNote(`Sent ${n0(r.data.result.sent)}.${r.data.result.failed ? ` ${n0(r.data.result.failed)} didn't go out.` : ""}${sk ? ` Skipped: ${sk}.` : ""}`);
    setPreview(null);
    setSure(false);
    onStatus(r.data.status);
  };
  const count = preview?.items.length ?? 0;
  return (
    <div className="tp-tm-form" style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }} data-claim-pilot>
      <h3 className="tp-card-h" style={{ fontSize: 17 }}>Claim your seat emails</h3>
      {claim && (
        <p className="tp-small" data-claim-counts>
          Sent {n0(claim.sent)} · Opened the link {n0(claim.opened)} · Claimed {n0(claim.claimed)} · Today {n0(claim.today)} of {n0(claim.max)}
          {claim.stopped ? ` · Stopped ${n0(claim.stopped)}` : ""}
        </p>
      )}
      <div className="tp-tm-form">
        <label className="tp-tm-field">
          <span className="tp-small">How many (up to {n0(room)} today)</span>
          <input className="input" inputMode="numeric" value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, "").slice(0, 2))} data-claim-n />
        </label>
        <button type="button" className="btn btn-sm" disabled={busy || !room} aria-busy={busy} onClick={() => void ask()} data-claim-preview>
          Preview emails
        </button>
      </div>
      {preview && count > 0 && (
        <>
          <p className="tp-small" data-claim-eligible>
            {n0(count)} ready of {n0(preview.eligible)} who can get one.{skipWords(preview.skipped) ? ` Left out: ${skipWords(preview.skipped)}.` : ""}
          </p>
          <ol className="tp-small" style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 8 }} data-claim-items>
            {preview.items.map((x, i) => (
              <li key={x.key} data-claim-item={x.key}>
                <details open={i === 0}>
                  <summary style={{ cursor: "pointer", fontWeight: 700 }}>{x.subject}</summary>
                  <iframe title={x.subject} srcDoc={x.html} sandbox="" style={{ width: "100%", height: 620, border: "1px solid var(--line, #ddd)", borderRadius: 8, marginTop: 8, background: "#fff" }} />
                </details>
              </li>
            ))}
          </ol>
          {sure ? (
            <div className="tp-ca-confirm" role="group" aria-label="Send these emails?" data-claim-confirm>
              <p className="tp-small">
                <strong>
                  Send {n0(count)} Claim your seat {count === 1 ? "email" : "emails"} now? Each goes to the person in its preview, exactly as shown, and can&apos;t be called back.
                </strong>
              </p>
              <div className="tp-tm-form">
                <button type="button" className="btn btn-pine" disabled={busy} aria-busy={busy} onClick={() => void send()} data-claim-yes>
                  Yes, send {n0(count)}
                </button>
                <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setSure(false)}>
                  Not now
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn btn-pine" disabled={busy} onClick={() => setSure(true)} data-claim-send>
              Send to {n0(count)}
            </button>
          )}
        </>
      )}
      {note && (
        <p className="tp-small" role="status" data-claim-note>
          {note}
        </p>
      )}
    </div>
  );
}
