"use client";
/**
 * "Talk to <first name>" on a case study shared by a private link (RN_CASE_TALK): Merlin's own form, in a small window over the page. It holds what
 * the member typed for whom the link is for. Once it is sent, their booking page, when they have one.
 */
import { useRef, useState, type FormEvent } from "react";

export function TalkForm({ token, me, form }: { token: string; me: { first: string; initials: string; photo: string }; form: { name: string; email: string; book: string; stamp: string } }) {
  const box = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState<"" | "busy" | "sent" | "own">("");
  const [bad, setBad] = useState("");
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (at === "busy") return;
    const f = new FormData(e.currentTarget);
    setAt("busy");
    setBad("");
    const r = await fetch("/api/c/talk", { method: "POST", headers: { "content-type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ token, name: f.get("name"), email: f.get("email"), note: f.get("note"), web: f.get("web"), t: form.stamp }) }).catch(() => null);
    const j = ((await r?.json().catch(() => null)) ?? {}) as { ok?: true; own?: true; error?: string };
    setAt(j.ok ? "sent" : j.own ? "own" : "");
    if (!j.ok && !j.own) setBad(j.error ?? "Your message didn’t go through. Try again.");
  };
  const face = me.photo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={me.photo} alt="" />
  ) : (
    <i aria-hidden="true">{me.initials}</i>
  );
  return (
    <>
      <button type="button" className="pp-talk" data-talk-form onClick={() => box.current?.showModal()}>
        Talk to {me.first}
      </button>
      <dialog ref={box} className="ppt" aria-labelledby="ppt-h" onClick={(e) => e.target === box.current && box.current?.close()}>
        <div>
          <button type="button" className="ppt-x" aria-label="Close" onClick={() => box.current?.close()}>
            ×
          </button>
          {at === "sent" || at === "own" ? (
            <div role="status" data-sent={at}>
              {face}
              <h2 id="ppt-h">{at === "own" ? "This is your own link" : `${me.first} has your message`}</h2>
              {at === "own" ? <p>Open it in a private window to test the form.</p> : null}
              {form.book ? (
                <a className="ppt-b" href={form.book} target="_blank" rel="noopener noreferrer">
                  Pick a time
                </a>
              ) : null}
            </div>
          ) : (
            <form onSubmit={(e) => void send(e)}>
              <h2 id="ppt-h">Talk to {me.first}</h2>
              {bad ? (
                <p className="ppt-e" role="alert">
                  {bad}
                </p>
              ) : null}
              <label>
                Your name
                <input name="name" autoComplete="name" required maxLength={80} defaultValue={form.name} />
              </label>
              <label>
                Your work email
                <input type="email" name="email" autoComplete="email" required maxLength={160} defaultValue={form.email} />
              </label>
              <label>
                What you need help with (optional)
                <textarea name="note" rows={3} maxLength={300} />
              </label>
              <input className="ppt-w" name="web" tabIndex={-1} autoComplete="off" aria-hidden="true" />
              <button type="submit" className="ppt-b" disabled={at === "busy"}>
                {at === "busy" ? "Sending" : "Send"}
              </button>
              <div className="ppt-g">
                {face}
                <p>{me.first} gets your name, email and message.</p>
              </div>
            </form>
          )}
        </div>
      </dialog>
    </>
  );
}
