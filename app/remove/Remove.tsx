"use client";

/**
 * Remove my name, with no account and no claim link: a name, a company and an email. Nothing comes
 * off on the ask alone (POST /api/table/names { op: "forget" }): an email at the company's domain,
 * or the person's own on file, gets a link that takes the name off (this page with ?c=, op
 * "forget-confirm"); without one, an admin checks the request by hand. A name a member claimed stays
 * theirs. The ask's answer is the same whether or not anything matched, so the page can't be used to look
 * names up. Once the emailed link is opened, the page says so when there was no such name. Phone first.
 */
import { useEffect, useId, useRef, useState } from "react";
import "../claim/claim.css";
import { Brand, IconCheck, errorText } from "../ui/shared";

const NAME_RE = /^\p{L}[\p{L}'’.-]*(?: \p{L}[\p{L}'’.-]*)+$/u;

export function RemoveView() {
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  /** The confirmation link's token (?c=), from the email: the page asks for one click before anything comes off. */
  const [confirm, setConfirm] = useState<string | null>(null);
  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("c");
    if (c) setConfirm(c);
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  /** The link was opened and no such name could come off. */
  const [none, setNone] = useState(false);
  const id = useId();
  const head = useRef<HTMLHeadingElement>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const n = name.trim().replace(/\s+/g, " ");
    const c = company.trim();
    if (!NAME_RE.test(n)) return setError("Type your first and last name, the way they show on the seat.");
    if (c.length < 2) return setError("Type the company's name or its website.");
    const m = email.trim();
    if (m && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(m)) return setError("Check the email, or leave it empty.");
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/table/names", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "forget", name: n, company: c, email: m }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setError(errorText(r.status, j.error, "That didn't go through. Try again."));
      else {
        setDone(j.message || "Done.");
        setTimeout(() => head.current?.focus());
      }
    } catch {
      setError("Merlin couldn't be reached. Check your connection and try again.");
    }
    setBusy(false);
  };

  const confirmIt = async () => {
    if (busy || !confirm) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/table/names", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "forget-confirm", c: confirm }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setError(errorText(r.status, j.error, "That didn't go through. Try again."));
      else {
        setDone(j.message || "Done.");
        setNone(j.found === false);
        setConfirm(null);
        window.history.replaceState(null, "", "/remove");
        setTimeout(() => head.current?.focus());
      }
    } catch {
      setError("Merlin couldn't be reached. Check your connection and try again.");
    }
    setBusy(false);
  };

  return (
    <div className="cl">
      <header className="cl-top">
        <a className="cl-brand" href="/" aria-label="Merlin, by Revenue Nomad">
          <Brand dark size={36} />
        </a>
      </header>
      <main className="cl-main">
        <section className="cl-card" aria-live="polite">
          {done ? (
            <>
              {!none && (
                <span className="cl-done" aria-hidden>
                  <IconCheck size={20} />
                </span>
              )}
              <h1 className="cl-h" ref={head} tabIndex={-1}>
                {none ? "No name came off" : "Thanks"}
              </h1>
              <p className="cl-p">{done}</p>
              <button
                type="button"
                className="btn btn-lg cl-wide"
                onClick={() => {
                  setDone(null);
                  setNone(false);
                  setName("");
                  setCompany("");
                  setEmail("");
                }}
              >
                {none ? "Ask again" : "Remove it from another company"}
              </button>
              <a className="cl-link" href="/">
                Open Merlin
              </a>
            </>
          ) : confirm ? (
            <>
              <h1 className="cl-h">Remove my name</h1>
              <p className="cl-p">You asked Merlin to take your name off. Confirm and it comes off at once, and stays off.</p>
              {error && (
                <p className="cl-err" role="alert">
                  {error}
                </p>
              )}
              <button type="button" className="btn btn-pine btn-lg cl-wide" disabled={busy} aria-busy={busy} onClick={() => void confirmIt()}>
                {busy ? "Removing" : "Remove my name"}
              </button>
              <a className="cl-link" href="/remove">
                Ask about another company
              </a>
            </>
          ) : (
            <>
              <h1 className="cl-h">Remove my name</h1>
              <p className="cl-p">
                Merlin lists seats fractional leaders hold at their clients, and the leaders a company names on its own website. If your name is on Merlin and you&apos;d
                rather it wasn&apos;t, say where. Give an email at that company and Merlin sends a link that takes it off at once. Without one, Merlin checks by hand. Either way
                it stays off, with any email Merlin read from your own website. You don&apos;t need an account.
              </p>
              <form className="cl-form" onSubmit={submit} noValidate>
                <label className="cl-label" htmlFor={`${id}-name`}>
                  Your first and last name
                </label>
                <input id={`${id}-name`} className="input" autoComplete="name" placeholder="Jane Smith" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
                <label className="cl-label" htmlFor={`${id}-co`}>
                  The company
                </label>
                <input id={`${id}-co`} className="input" autoComplete="organization" placeholder="Acme, or acme.com" maxLength={120} value={company} onChange={(e) => setCompany(e.target.value)} />
                <label className="cl-label" htmlFor={`${id}-mail`}>
                  Your email at that company (optional)
                </label>
                <input
                  id={`${id}-mail`}
                  className="input"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="you@yourfirm.com"
                  maxLength={120}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-describedby={`${id}-mail-help`}
                />
                <p className="cl-help" id={`${id}-mail-help`}>
                  Merlin sends the link there to confirm it&apos;s you. Your own email works too, if it&apos;s the one Merlin has for you.
                </p>
                {error && (
                  <p className="cl-err" role="alert">
                    {error}
                  </p>
                )}
                <button type="submit" className="btn btn-pine btn-lg cl-wide" disabled={busy} aria-busy={busy}>
                  {busy ? "Sending" : "Remove my name"}
                </button>
              </form>
              <p className="cl-help">Got a link from Merlin about your seat? It has a Remove my name button too.</p>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
