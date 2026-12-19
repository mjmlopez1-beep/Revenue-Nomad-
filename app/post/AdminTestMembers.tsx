"use client";

/**
 * Test members, in Pilot metrics (lib/testMembers.ts, app/api/admin/test-members): make a brand-new
 * member on Free, the trial or Pro and get a one-time sign-in link that opens onboarding. A test
 * member has an address nothing can reach, is on no list and in no metric, and Delete takes it and
 * everything it added off Merlin.
 */
import { useEffect, useState } from "react";
import type { TestMemberRow, TestPlan } from "@/lib/testMembers";

const PLAN_NAME: Record<TestPlan, string> = { free: "Free", trial: "Trial", pro: "Pro" };
const API = "/api/admin/test-members";

async function call<T>(body?: Record<string, unknown>): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const r = await fetch(API, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : { headers: { accept: "application/json" } }).catch(() => null);
  const j = (await r?.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!r?.ok || !j) return { ok: false, error: j?.error ?? "That didn't go through. Try again." };
  return { ok: true, data: j };
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function LinkBox({ who, link }: { who: string; link: string }) {
  const [said, setSaid] = useState<string | null>(null);
  return (
    <div className="tp-tm-link" data-test-link>
      <p className="tp-small">
        Sign-in link for <strong>{who}</strong>. It works once, for 15 minutes, and opens onboarding.
      </p>
      <div className="tp-tm-linkrow">
        <input className="input" readOnly value={link} aria-label={`Sign-in link for ${who}`} onFocus={(e) => e.currentTarget.select()} />
        <button
          type="button"
          className="btn btn-sm btn-pine"
          onClick={async () => {
            setSaid((await copy(link)) ? "Copied" : "Select the link and copy it");
            setTimeout(() => setSaid(null), 2500);
          }}
        >
          Copy
        </button>
        <span className="tp-small muted" role="status">
          {said}
        </span>
      </div>
      <p className="tp-small muted">Open it in a private window, so you stay signed in here as yourself.</p>
    </div>
  );
}

export function TestMembers() {
  const [rows, setRows] = useState<TestMemberRow[] | null>(null);
  const [name, setName] = useState("");
  const [plan, setPlan] = useState<TestPlan>("trial");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [shown, setShown] = useState<{ who: string; link: string } | null>(null);
  const [asking, setAsking] = useState<string | null>(null);

  const load = async () => {
    const r = await call<{ members: TestMemberRow[] }>();
    setRows(r.ok ? r.data.members : []);
    if (!r.ok) setNote(r.error);
  };
  useEffect(() => {
    void load();
  }, []);

  const next = `Test Member ${(rows?.length ?? 0) + 1}`;
  const create = async () => {
    setBusy("create");
    setNote(null);
    const r = await call<{ member: TestMemberRow; link: string }>({ op: "create", name: name.trim(), plan });
    setBusy(null);
    if (!r.ok) return setNote(r.error);
    setShown({ who: r.data.member.name, link: r.data.link });
    setName("");
    await load();
  };
  const newLink = async (x: TestMemberRow) => {
    setBusy(x.memberId);
    setNote(null);
    const r = await call<{ link: string }>({ op: "link", memberId: x.memberId });
    setBusy(null);
    if (!r.ok) return setNote(r.error);
    setShown({ who: x.name, link: r.data.link });
  };
  const remove = async (x: TestMemberRow) => {
    setBusy(x.memberId);
    setNote(null);
    const r = await call<{ message: string }>({ op: "delete", memberId: x.memberId });
    setBusy(null);
    setAsking(null);
    setNote(r.ok ? r.data.message : r.error);
    if (shown?.who === x.name) setShown(null);
    await load();
  };

  return (
    <section className="tp-card tp-pm-card tp-pm-span6 tp-tm" data-test-members>
      <div className="tp-pm-card-top">
        <h2 className="tp-card-h">Create test member</h2>
      </div>
      <p className="tp-small muted">
        See Merlin as a brand-new member. A test member gets an address that can&apos;t receive email, and is left out of the metrics, the weekly email, Peers, the
        Fractionals directory and invite credit.
      </p>
      <form
        className="tp-tm-form"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <label className="tp-tm-field">
          <span className="tp-small">Name</span>
          <input className="input" value={name} placeholder={next} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="tp-tm-field">
          <span className="tp-small">Plan</span>
          <select className="select" value={plan} onChange={(e) => setPlan(e.target.value as TestPlan)}>
            <option value="free">Free</option>
            <option value="trial">Trial (starts after onboarding)</option>
            <option value="pro">Pro (test comp, no charge)</option>
          </select>
        </label>
        <button type="submit" className="btn btn-sm btn-pine" disabled={!!busy} aria-busy={busy === "create"}>
          Create test member
        </button>
      </form>
      {shown && <LinkBox who={shown.who} link={shown.link} />}
      {note && (
        <p className="tp-small muted" role="status">
          {note}
        </p>
      )}
      {rows && rows.length > 0 && (
        <table className="tp-pm-table tp-tm-table">
          <thead>
            <tr>
              <th scope="col">Test member</th>
              <th scope="col">Made on</th>
              <th scope="col">Plan now</th>
              <th scope="col">Onboarded</th>
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => (
              <tr key={x.memberId}>
                <th scope="row">
                  {x.name}
                  <div className="tp-small muted">{x.email}</div>
                </th>
                <td>{PLAN_NAME[x.plan]}</td>
                <td>{PLAN_NAME[x.now]}</td>
                <td>{x.onboarded ? "Yes" : "Not yet"}</td>
                <td className="tp-tm-actions">
                  {asking === x.memberId ? (
                    <>
                      <span className="tp-small">Delete {x.name} and everything it added?</span>{" "}
                      <button type="button" className="btn btn-sm tp-btn-red" disabled={!!busy} aria-busy={busy === x.memberId} onClick={() => void remove(x)}>
                        Delete
                      </button>{" "}
                      <button type="button" className="btn btn-sm btn-ghost" disabled={!!busy} onClick={() => setAsking(null)}>
                        Keep
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="btn btn-sm" disabled={!!busy} aria-busy={busy === x.memberId} onClick={() => void newLink(x)}>
                        New link
                      </button>{" "}
                      <button type="button" className="btn btn-sm btn-ghost" disabled={!!busy} onClick={() => setAsking(x.memberId)}>
                        Delete
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {rows && rows.length === 0 && <p className="tp-small muted">No test members yet.</p>}
    </section>
  );
}
