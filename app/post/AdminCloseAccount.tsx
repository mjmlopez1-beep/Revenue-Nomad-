"use client";

/**
 * Close an account, in Pilot metrics beside Test members (lib/adminClose.ts, app/api/admin/close-account): find the
 * member by email or name, confirm in the page, and see the accounts closed in the last 30 days with Restore. The
 * server refuses the admin's own account and another admin's; the rows say so before anyone tries.
 */
import { useEffect, useRef, useState } from "react";
import type { CloseCandidate } from "@/lib/adminClose";
import type { ClosedRow } from "@/lib/account";

const API = "/api/admin/close-account";
const PLAN_NAME: Record<CloseCandidate["plan"], string> = { free: "Free", trial: "Trial", pro: "Pro" };

async function call<T>(o: { q?: string; body?: Record<string, unknown> } = {}): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const url = o.q !== undefined ? `${API}?q=${encodeURIComponent(o.q)}` : API;
  const r = await fetch(url, o.body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(o.body) } : { headers: { accept: "application/json" } }).catch(() => null);
  const j = (await r?.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!r?.ok || !j) return { ok: false, error: j?.error ?? "That didn't go through. Try again." };
  return { ok: true, data: j };
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const longDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const companiesWord = (n: number) => `${n} ${n === 1 ? "company" : "companies"}`;

/** Plan, join date and seats, on one line. */
function facts(m: CloseCandidate): string {
  return [m.test ? "Test member" : PLAN_NAME[m.plan], m.joined ? `Joined ${day(m.joined)}` : "First member list", `${m.seats} ${m.seats === 1 ? "seat" : "seats"}`].join(" · ");
}

function Confirm({ p, busy, onClose, onKeep }: { p: { member: CloseCandidate; companies: number; purgeAt: string }; busy: boolean; onClose: (remove: boolean) => void; onKeep: () => void }) {
  const [remove, setRemove] = useState(false);
  const who = p.member.name;
  return (
    <div className="tp-ca-confirm" role="group" aria-labelledby="tp-ca-confirm-h" data-close-confirm>
      <h3 id="tp-ca-confirm-h" className="tp-ca-h">
        Close {who}&apos;s account?
      </h3>
      <p className="tp-small muted">
        {p.member.email} · {facts(p.member)}
      </p>
      <ul className="tp-ca-what">
        <li>{who} is signed out now.</li>
        <li>
          {who}&apos;s data is removed on {longDay(p.purgeAt)}.
        </li>
        <li>An admin can restore the account before then.</li>
      </ul>
      {p.companies > 0 && (
        <label className="tp-ca-check">
          <input type="checkbox" checked={remove} onChange={(e) => setRemove(e.target.checked)} data-remove-companies />
          <span>Also remove {companiesWord(p.companies)} only this member added</span>
        </label>
      )}
      <div className="tp-ca-buttons">
        <button type="button" className="btn tp-ca-danger" disabled={busy} aria-busy={busy} onClick={() => onClose(remove)}>
          Close account
        </button>
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={onKeep}>
          Keep it
        </button>
      </div>
    </div>
  );
}

export function CloseAccounts() {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<CloseCandidate[] | null>(null);
  const [closed, setClosed] = useState<ClosedRow[] | null>(null);
  const [picked, setPicked] = useState<{ member: CloseCandidate; companies: number; purgeAt: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const asked = useRef(0);

  const loadClosed = async () => {
    const r = await call<{ closed: ClosedRow[] }>();
    setClosed(r.ok ? r.data.closed : []);
    if (!r.ok) setNote(r.error);
  };
  useEffect(() => {
    void loadClosed();
  }, []);

  // Suggestions as the admin types: the server searches, admins only.
  useEffect(() => {
    const want = q.trim();
    const n = ++asked.current;
    if (want.length < 2) {
      setHits(null);
      return;
    }
    const t = setTimeout(async () => {
      const r = await call<{ members: CloseCandidate[] }>({ q: want });
      if (n !== asked.current) return;
      setHits(r.ok ? r.data.members : []);
      if (!r.ok) setNote(r.error);
    }, 180);
    return () => clearTimeout(t);
  }, [q]);

  const pick = async (m: CloseCandidate) => {
    setBusy(m.memberId);
    setNote(null);
    const r = await call<{ member: CloseCandidate; companies: number; purgeAt: string }>({ body: { op: "preview", memberId: m.memberId } });
    setBusy(null);
    if (!r.ok) return setNote(r.error);
    setPicked(r.data);
  };
  const close = async (remove: boolean) => {
    if (!picked) return;
    setBusy("close");
    setNote(null);
    const r = await call<{ message: string }>({ body: { op: "close", memberId: picked.member.memberId, confirm: true, removeCompanies: remove } });
    setBusy(null);
    setNote(r.ok ? r.data.message : r.error);
    if (!r.ok) return;
    setPicked(null);
    setQ("");
    setHits(null);
    await loadClosed();
  };
  const restore = async (row: ClosedRow) => {
    setBusy(row.memberId);
    setNote(null);
    const r = await call<{ message: string }>({ body: { op: "restore", memberId: row.memberId } });
    setBusy(null);
    setNote(r.ok ? r.data.message : r.error);
    await loadClosed();
  };

  return (
    <section className="tp-card tp-pm-card tp-pm-span6 tp-ca" data-close-account>
      <div className="tp-pm-card-top">
        <h2 className="tp-card-h">Close an account</h2>
      </div>
      {picked ? (
        <Confirm p={picked} busy={busy === "close"} onClose={(x) => void close(x)} onKeep={() => setPicked(null)} />
      ) : (
        <div className="tp-ca-find">
          <label className="tp-tm-field tp-ca-field">
            <span className="tp-small">Member&apos;s email or name</span>
            <input
              className="input"
              type="search"
              value={q}
              placeholder="ana@example.com or Ana Ruiz"
              autoComplete="off"
              maxLength={120}
              onChange={(e) => setQ(e.target.value)}
              aria-controls="tp-ca-hits"
              data-close-search
            />
          </label>
          {hits && (
            <ul id="tp-ca-hits" className="tp-ca-hits" aria-label="Members that match">
              {hits.map((m) => (
                <li key={m.memberId}>
                  <button type="button" className="tp-ca-hit" disabled={!!m.refused || !!busy} aria-busy={busy === m.memberId} onClick={() => void pick(m)} data-close-hit>
                    <span className="tp-ca-hit-name">{m.name}</span>
                    <span className="tp-ca-hit-line">{m.email}</span>
                    <span className="tp-ca-hit-line">{facts(m)}</span>
                    {m.refused && <span className="tp-ca-hit-no">{m.refused}</span>}
                  </button>
                </li>
              ))}
              {hits.length === 0 && <li className="tp-small muted">No member matches &ldquo;{q.trim()}&rdquo;.</li>}
            </ul>
          )}
        </div>
      )}
      {note && (
        <p className="tp-small muted" role="status">
          {note}
        </p>
      )}
      <h3 className="tp-ca-h tp-ca-list-h">Closed in the last 30 days</h3>
      {closed && closed.length > 0 && (
        <ul className="tp-ca-closed" data-closed-list>
          {closed.map((x) => (
            <li key={x.memberId} className="tp-ca-row">
              <div className="tp-ca-row-who">
                <span className="tp-ca-hit-name">{x.name || "A member"}</span>
                <span className="tp-ca-hit-line">
                  Closed {day(x.at)} · Data removed {day(x.purgeAt)}
                </span>
              </div>
              <button type="button" className="btn btn-sm" disabled={!!busy} aria-busy={busy === x.memberId} onClick={() => void restore(x)}>
                Restore
              </button>
            </li>
          ))}
        </ul>
      )}
      {closed && closed.length === 0 && <p className="tp-small muted">No accounts closed in the last 30 days.</p>}
    </section>
  );
}
