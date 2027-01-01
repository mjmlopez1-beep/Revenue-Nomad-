"use client";

/**
 * "Are these yours?" (lib/table.ts foundSeatsOf, owner Dec 23, 2026): seats on file under the member's own name. Nothing is
 * theirs until they tap Claim, and nobody else sees them as theirs before that.
 *
 *  - Me.foundSeats: they are proven to be that person. Every seat is listed and checked. "Claim 3 seats" takes the checked
 *    ones; the rest, or all of them on "None are mine", stay on file as they were and are never offered again.
 *  - Me.seatAsk: only the name matches. No seat, company or count is shown: a code to the email on file, or an admin. Each
 *    answer reads the same whether or not an email is on file.
 *
 * On Your seats and in set-up (`onAdd` there goes to the company boxes under the card). Where the page lists proven seats
 * itself (set-up's review), it passes seatAsk alone, and `listed` is what it says once the code is right. `quiet`: the page has
 * its own lime button, so the card has none. `hide`: set-up's "Hide my name on my seats", saved by `beforeClaim` before a seat is
 * theirs (Your seats has the same switch on the page).
 */
import { useId, useState, type ReactNode } from "react";
import type { FoundSeat, Me } from "@/lib/tableTypes";
import { CompanyLogo, fmtMonth, type Act } from "../ui/shared";
import "./foundSeats.css";
import { withCommas } from "@/lib/withCommas";

const dates = (f: FoundSeat) => {
  const from = f.start ? fmtMonth(f.start) : "";
  if (f.now) return from ? `Since ${from}` : "Now";
  const to = f.end ? fmtMonth(f.end) : "";
  return from && to ? (from === to ? from : `${from} to ${to}`) : from ? `From ${from}` : to ? `Until ${to}` : "";
};
const PRIMARY = "btn btn-pine m-btn m-btn-primary";
const SECOND = "btn m-btn m-btn-secondary";
const LINK = "fs-link";
const seats = (n: number) => `${withCommas(n)} ${n === 1 ? "seat" : "seats"}`;

type P = { me: Pick<Me, "foundSeats" | "seatAsk">; act: Act; className?: string; onAdd?: () => void; listed?: string; quiet?: boolean; hide?: ReactNode; beforeClaim?: () => Promise<boolean> };

export function FoundSeats(p: P) {
  const [said, setSaid] = useState<string | null>(null);
  const cls = p.className ? ` ${p.className}` : "";
  if (p.me.foundSeats?.length) return <Claim {...p} list={p.me.foundSeats} cls={cls} onSaid={setSaid} />;
  if (p.me.seatAsk) return <Ask {...p} ask={p.me.seatAsk} cls={cls} onSaid={setSaid} />;
  return said ? (
    <p className={`fs-said${cls}`} role="status">
      {said}
    </p>
  ) : null;
}

function Claim({ list, act, cls, onAdd, onSaid, hide, beforeClaim }: P & { list: FoundSeat[]; cls: string; onSaid: (m: string | null) => void }) {
  const id = useId();
  const [off, setOff] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<"mine" | "notMine" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const on = list.filter((f) => !off.has(f.id)).length;
  const answer = async (k: "mine" | "notMine") => {
    if (busy || (k === "mine" && !on)) return;
    setErr(null);
    setBusy(k);
    if (k === "mine" && beforeClaim && !(await beforeClaim())) {
      setBusy(null);
      return setErr("That didn't save. Try again.");
    }
    const seen = list.map((f) => f.id);
    const r = await act(k === "mine" ? { type: "foundSeats", answer: "mine", skip: list.filter((f) => off.has(f.id)).map((f) => f.id), seen } : { type: "foundSeats", answer: "notMine", seen }, { quiet: true, silentError: true });
    setBusy(null);
    if (!r.ok) return setErr(r.message || "That didn't go through. Try again.");
    onSaid(r.message);
    // Not theirs: on to the seats they did hold.
    if (k === "notMine") onAdd?.();
  };
  return (
    <section className={`m-panel m-tabbed fs-box${cls}`} aria-labelledby={`${id}-h`} data-found-seats="list">
      <span className="m-eyebrow tab">Seats on file</span>
      <h2 className="m-h3 fs-h" id={`${id}-h`}>
        {list.length === 1 ? "Is this yours?" : "Are these yours?"}
      </h2>
      <ul className="fs-list">
        {list.map((f) => {
          const what = [f.role || (f.fn ? `Fractional ${f.fn}` : "Fractional seat"), dates(f)].filter(Boolean);
          return (
            <li key={f.id}>
              <label className="fs-row">
                <input
                  type="checkbox"
                  checked={!off.has(f.id)}
                  disabled={!!busy}
                  onChange={() =>
                    setOff((o) => {
                      const n = new Set(o);
                      if (!n.delete(f.id)) n.add(f.id);
                      return n;
                    })
                  }
                />
                <CompanyLogo name={f.company ?? "Company"} domain={null} seed={f.companyId} />
                <span className="fs-t">
                  <strong>{f.company ?? "Company name not on file"}</strong>
                  {what.map((w) => (
                    <span key={w}>{w}</span>
                  ))}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {hide}
      {err ? (
        <p className="fs-err" role="alert">
          {err}
        </p>
      ) : null}
      {on ? null : (
        <p className="fs-why" id={`${id}-why`} role="status">
          Check a seat to claim it.
        </p>
      )}
      <div className="fs-acts">
        <button type="button" className={PRIMARY} disabled={!!busy || !on} aria-busy={busy === "mine"} aria-describedby={on ? undefined : `${id}-why`} onClick={() => void answer("mine")}>
          {busy === "mine" ? "Claiming" : on ? `Claim ${seats(on)}` : "Claim seats"}
        </button>
        <button type="button" className={SECOND} disabled={!!busy} aria-busy={busy === "notMine"} onClick={() => void answer("notMine")}>
          {list.length === 1 ? "Not mine" : "None are mine"}
        </button>
        {onAdd ? (
          <button type="button" className={LINK} disabled={!!busy} onClick={onAdd}>
            Add another seat
          </button>
        ) : null}
      </div>
    </section>
  );
}

function Ask({ ask, act, cls, onAdd, onSaid, listed, quiet }: P & { ask: NonNullable<Me["seatAsk"]>; cls: string; onSaid: (m: string | null) => void }) {
  const id = useId();
  const main = quiet ? SECOND : PRIMARY;
  const second = quiet ? LINK : SECOND;
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [again, setAgain] = useState(false);
  const run = async (k: "send" | "admin" | "no" | "code") => {
    if (busy) return;
    if (k === "code" && code.length !== 6) return setErr("Type the 6 numbers from the email.");
    setErr(null);
    setAgain(false);
    setBusy(k);
    const r = await act(k === "code" ? { type: "seatAsk", op: "code", code } : { type: "seatAsk", op: k }, { quiet: true, silentError: true });
    setBusy(null);
    if (!r.ok || (r.seatCode && r.seatCode !== "ok")) {
      setErr(r.message || "That didn't go through. Try again.");
      return setCode("");
    }
    setCode("");
    if (k === "send") setAgain(ask.step === "code");
    if (k === "code" && listed) onSaid(listed);
    if (k === "no") {
      onSaid(r.message);
      onAdd?.();
    }
  };
  const b = (k: "send" | "admin" | "no" | "code", label: string, kind = second) => (
    <button type={k === "code" ? "submit" : "button"} className={kind} disabled={!!busy} aria-busy={busy === k} onClick={k === "code" ? undefined : () => void run(k)}>
      {label}
    </button>
  );
  const error = err ? (
    <p className="fs-err" role="alert" id={`${id}-e`}>
      {err}
    </p>
  ) : null;
  if (ask.step === "wait")
    return (
      <section className={`m-panel m-tabbed fs-box${cls}`} aria-labelledby={`${id}-h`} data-found-seats="wait">
        <span className="m-eyebrow tab gold">Being checked</span>
        <h2 className="m-h3 fs-h" id={`${id}-h`}>
          Your seats are being checked
        </h2>
        <p className="fs-p">Add your other seats meanwhile.</p>
        {onAdd ? (
          <div className="fs-acts">
            <button type="button" className={main} onClick={onAdd}>
              Add a seat
            </button>
          </div>
        ) : null}
      </section>
    );
  if (ask.step === "code")
    return (
      <form
        className={`m-panel m-tabbed fs-box${cls}`}
        aria-labelledby={`${id}-h`}
        data-found-seats="code"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void run("code");
        }}
      >
        <span className="m-eyebrow tab">Seats on file</span>
        <h2 className="m-h3 fs-h" id={`${id}-h`}>
          Type your 6-digit code
        </h2>
        <p className="fs-p" role="status">
          {again ? "A new code replaces the last one." : "If Merlin has your email, the code is in your inbox."}
        </p>
        <input
          className="input fs-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="123456"
          aria-label="6-digit code"
          aria-invalid={!!err}
          aria-describedby={err ? `${id}-e` : undefined}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
        />
        {error}
        <div className="fs-acts">
          {b("code", busy === "code" ? "Checking" : "Check code", main)}
          {b("send", "Send again")}
          {b("admin", "I can't use that email", LINK)}
        </div>
      </form>
    );
  return (
    <section className={`m-panel m-tabbed fs-box${cls}`} aria-labelledby={`${id}-h`} data-found-seats="name">
      <span className="m-eyebrow tab">Seats on file</span>
      <h2 className="m-h3 fs-h" id={`${id}-h`}>
        Merlin may already have seats for you
      </h2>
      <p className="fs-p">{ask.noMail ? "Merlin checks they are yours first." : "Get a code at the email on file to see them."}</p>
      {error}
      <div className="fs-acts">
        {ask.noMail ? b("admin", "Ask for a check", main) : b("send", busy === "send" ? "Sending" : "Send a code", main)}
        {ask.noMail ? null : b("admin", "I can't use that email")}
        {b("no", "Not me", LINK)}
      </div>
    </section>
  );
}
