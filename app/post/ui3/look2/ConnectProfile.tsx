"use client";

/** The pop-up behind Connect, on the Revenue Nomad profile's row (RN_LOOK_CONNECT, lib/rnlink/connect.ts). With RN_LOOK_EMAIL it can prove another email. */
import { useState } from "react";
import { BrandLogo } from "../../../ui/BrandLogo";
import { ADD_WORDS, CONNECT_WORDS as W } from "@/lib/visitors/words";
import type { Connected } from "@/lib/rnlink/connect";
import { Sheet } from "../work/parts";

type Answer = { connect?: Connected; asked?: "sent" | "email" | "limit" | "off"; proved?: boolean };
const post = (body: object): Promise<Answer | null> =>
  fetch("/api/rnlink", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then((r) => (r.ok ? (r.json() as Promise<Answer>) : null))
    .catch(() => null);

export function ConnectProfile({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [at, setAt] = useState<"ask" | "same" | "which" | "code">("ask");
  const [mine, setMine] = useState("");
  const [typed, setTyped] = useState("");
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async (body: object, then: (a: Answer) => void) => {
    setBusy(true);
    setSaid(null);
    const a = await post(body);
    setBusy(false);
    if (a) then(a);
    else setSaid(ADD_WORDS.failed);
  };
  const connect = () =>
    go({ op: "connect" }, ({ connect: r }) => {
      if (r?.step === "connected") return onDone();
      if (r?.step === "email") return setMine(r.email), setAt(r.other ? "which" : "same");
      setSaid(r?.step === "later" ? ADD_WORDS.later : ADD_WORDS.failed);
    });
  const send = () => go({ op: "other", email: typed }, ({ asked }) => (asked === "sent" ? (setTyped(""), setAt("code")) : setSaid(asked === "email" ? W.bad : asked === "limit" ? W.limit : ADD_WORDS.failed)));
  const check = () => go({ op: "code", code: typed }, ({ proved }) => (proved ? onDone() : setSaid(W.wrong)));
  const title = at === "ask" ? W.ask : at === "same" ? W.other : at === "which" ? W.which : W.sent;
  const cancel = (
    <button type="button" className="m-btn m-btn-secondary" onClick={onClose}>
      {W.no}
    </button>
  );
  return (
    <Sheet
      title={title}
      onClose={onClose}
      foot={
        at === "same" ? (
          <>
            {cancel}
            <a className="m-btn m-btn-primary" href="https://www.revenuenomad.com" target="_blank" rel="noopener noreferrer">
              {W.open}
            </a>
          </>
        ) : (
          <>
            {cancel}
            <button type="button" className="m-btn m-btn-primary" data-autofocus={at === "ask" ? "" : undefined} disabled={busy} aria-busy={busy} onClick={() => void (at === "ask" ? connect() : at === "which" ? send() : check())}>
              {at === "ask" ? (busy ? W.busy : W.yes) : at === "which" ? W.send : W.check}
            </button>
          </>
        )
      }
    >
      <div className="l2-connect" data-look-connect={at}>
        {at === "ask" ? (
          <div className="l2-join" aria-hidden="true">
            <BrandLogo brand="revenue-nomad" size={56} named />
            <i />
            <span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/skin/mark.svg" alt="" width={34} height={34} />
            </span>
          </div>
        ) : null}
        {at === "same" ? <p>{W.same(mine)}</p> : null}
        {at === "which" || at === "code" ? (
          <input className="lk-in-site" data-autofocus aria-label={at === "which" ? W.which : W.code} placeholder={at === "which" ? "you@yourfirm.com" : W.code} type={at === "which" ? "email" : "text"} inputMode={at === "which" ? "email" : "numeric"} autoComplete={at === "which" ? "email" : "one-time-code"} maxLength={at === "which" ? 200 : 7} value={typed} onChange={(e) => (setTyped(e.target.value), setSaid(null))} />
        ) : null}
        <p className="l2-said" role="status">
          {said}
        </p>
      </div>
    </Sheet>
  );
}
