"use client";

/**
 * Settings / Connections: Fathom's row (RN_FATHOM; nothing renders while it is off), a call
 * recorder next to Granola for the "A call ends" workflows. Its own small part, beside the
 * Connections table's rows: a pasted Fathom API key, checked with one call to Fathom, kept sealed
 * (only its last four characters come back), and Remove. GET/POST /api/integrations/fathom/<op>.
 */
import { BrandLogo } from "../../ui/BrandLogo";
import { FATHOM } from "@/lib/externalSteps";
import { useEffect, useState } from "react";
import type { FathomStatus } from "@/lib/calls/fathom";
import { ConnToggle } from "../../ui/ConnToggle";
import { ConnCard } from "./ConnCard";

async function call(op: string, body?: unknown): Promise<{ status?: FathomStatus; message?: string; error?: string }> {
  try {
    const r = await fetch(`/api/integrations/fathom/${op}`, body !== undefined ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
    const j = (await r.json().catch(() => ({}))) as { status?: FathomStatus; message?: string; error?: string };
    return r.ok ? j : { error: j.error ?? "That didn't go through. Try again." };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export function FathomRow({ flash }: { flash: (t: string, err?: boolean) => void }) {
  const [st, setSt] = useState<FathomStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [key, setKey] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void call("status").then((r) => r.status && setSt(r.status));
  }, []);
  if (!st?.on) return null;
  const connect = async () => {
    const k = key.trim();
    if (!k) return setErr(`Paste the API key from Fathom, ${FATHOM.where}.`);
    setBusy(true);
    const r = await call("connect", { key: k });
    setBusy(false);
    if (r.error) return setErr(r.error);
    setKey("");
    setErr(null);
    if (r.status) setSt(r.status);
    setOpen(false);
    flash(r.message ?? "Fathom is connected.");
  };
  const remove = async () => {
    setBusy(true);
    const r = await call("disconnect", {});
    setBusy(false);
    setAsking(false);
    if (r.error) return flash(r.error, true);
    if (r.status) setSt(r.status);
    flash(r.message ?? "Fathom is disconnected.");
  };
  const on = st.connected;
  // The switch: off to on opens the key form below; on to off asks first. Fathom's card has no Details of its own beyond that.
  const flip = () => (on ? (setAsking(!asking), setOpen(false)) : (setOpen(!open), setAsking(false)));
  return (
    <ConnCard
      id="fathom"
      tile="fathom"
      icon={<BrandLogo brand="fathom" size={24} named />}
      name="Fathom"
      gives="Your call recordings, for the workflows that run when a call ends"
      status={on ? (st.broken ? "Key stopped working" : "Connected") : open ? "Connecting" : "Not connected"}
      tone={st.broken ? "warn" : on ? "on" : ""}
      since={on && st.connectedAt ? `Since ${day(st.connectedAt)}` : "Optional"}
      toggle={<ConnToggle name="Fathom" on={on} pending={!on && open} busy={busy && asking} onFlip={flip} />}
      open={on ? open : null}
      onOpen={() => (setOpen(!open), setAsking(false))}
    >
      {asking && (
        <div className="st-conn-ask">
          <div className="st-ask" role="group" aria-label="Please confirm">
            <span>Turn off Fathom? Merlin deletes your key. Call workflows stop reading Fathom.</span>
            <span className="st-ask-acts">
              <button type="button" className="btn btn-sm st-btn-red" disabled={busy} aria-busy={busy} onClick={() => void remove()}>
                {busy ? "Turning off" : "Turn off"}
              </button>
              <button type="button" className="btn btn-sm btn-pine" autoFocus onClick={() => setAsking(false)}>
                Keep it on
              </button>
            </span>
          </div>
        </div>
      )}
      {open && (
        <div className="st-conn-detail">
          <div>
            <div className="st-detail">
              <div className="st-detail-main">
                {on ? (
                  <>
                    <strong className="st-detail-h">Fathom is connected</strong>
                    <span>
                      When a call ends, your call workflows read who was on it and its transcript, and build what you agreed to send: drafts for you, a few minutes after the call. Merlin keeps the drafts, never the transcript. Key ending <span className="raw">••••{st.last4}</span>.
                    </span>
                    {st.broken && <span className="st-warn">Fathom stopped accepting this key. Remove it, make a new key in Fathom and connect that one.</span>}
                  </>
                ) : (
                  <>
                    <strong className="st-detail-h">Connect Fathom to build what you agreed on a call</strong>
                    <span>{FATHOM.steps[0]} Paste it here. Merlin checks it with one call, then keeps it sealed. You only ever see its last four characters.</span>
                    <form
                      className="st-form"
                      noValidate
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!busy) void connect();
                      }}
                    >
                      <label className="st-label" htmlFor="st-fathom-key">
                        Fathom API key
                      </label>
                      <span className="st-inrow">
                        <input id="st-fathom-key" className={`input raw${err ? " bad" : ""}`} type="password" autoComplete="off" spellCheck={false} placeholder="Paste your key" value={key} aria-invalid={!!err} onChange={(e) => (setKey(e.target.value), err && setErr(null))} />
                        <button type="submit" className="btn btn-pine" disabled={busy} aria-busy={busy}>
                          {busy ? "Checking" : "Connect Fathom"}
                        </button>
                      </span>
                      {err && (
                        <span className="st-err" role="alert">
                          {err}
                        </span>
                      )}
                    </form>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </ConnCard>
  );
}
