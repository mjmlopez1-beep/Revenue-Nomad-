"use client";
/** The member's own web address for their Proof page (RN_PROOF_DOMAINS): two records, one wait, Live. The page itself on the right, at that address. */
import { useEffect, useState } from "react";
import { useToast } from "../../../../../ui/shared";
import { Skel } from "../../parts";
import { WIc } from "../../icons";
import { copyWords } from "../share/api";
import { webNote } from "@/lib/proof/webNote";
import { Field } from "../cases/Fields";
import * as api from "./api";
import { Look } from "./Look";

export function OwnRow({ own, onOpen }: { own: { host: string | null }; onOpen: () => void }) {
  return (
    <div className="prf-list">
      <div className="prf-r">
        <span>
          Your own web address
          <small>{own.host ?? "Not there yet"}</small>
        </span>
        <button type="button" className="m-btn m-btn-secondary" onClick={onOpen} data-own-open>
          {own.host ? "Open" : "Use my address"}
        </button>
      </div>
    </div>
  );
}

export function OwnAddress({ site, onLive, onDone }: { site: string; onLive: () => void; onDone: () => void }) {
  const toast = useToast();
  const [h, setH] = useState<api.HostView | null | undefined>(undefined);
  const [name, setName] = useState(site ? `proof.${site}` : "");
  /** Their website isn't known, or they want another name: a field to type it in. */
  const [typing, setTyping] = useState(!site);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // Shown only where the browser won't copy.
  const [note, setNote] = useState("");
  useEffect(() => void api.host().then((r) => (api.failed(r) ? (setErr(r.error), setH(null)) : (setH(r.host), setShown(!!r.host)))), []);
  const run = async (work: () => Promise<{ host: api.HostView | null } | api.Fail>): Promise<api.HostView | null | undefined> => {
    setBusy(true);
    setErr("");
    const r = await work();
    setBusy(false);
    if (api.failed(r)) return void setErr(r.error);
    if ((r.host?.state === "live") !== (h?.state === "live")) onLive();
    setH(r.host);
    return r.host;
  };
  /** The records are made for one name, when they are first asked for. */
  const records = async () => {
    const x = h ?? (await run(() => api.setHost(name)));
    if (x) setTyping(false);
    return x;
  };
  const send = async () => {
    const x = await records();
    if (!x) return;
    const text = webNote(x);
    const ok = await copyWords(text);
    setNote(ok ? "" : text);
    toast(ok ? "The message is copied" : "Select the message to copy it", !ok);
  };
  const check = async () => {
    const x = await run(api.checkHost);
    if (x) toast(x.state === "live" ? "Your address is live" : "Merlin can’t see both records yet");
  };
  const drop = async (said?: string) => {
    if (h && (await run(api.dropHost)) === undefined) return;
    if (said) toast(said);
    onDone();
  };
  if (h === undefined) return <Skel rows={3} line="Opening your address" />;
  const live = h?.state === "live";
  const at = h?.name ?? name.trim();
  const secondary = "m-btn m-btn-secondary";
  return (
    <div className="prf-two wide prf-own" data-own-address={h?.state ?? "none"}>
      <section>
        <h1>{live ? "Your own address is live" : "Use your own address"}</h1>
        {typing && !h ? (
          <Field label="Your Proof page’s address">
            <input className="cst-in" value={name} inputMode="url" autoComplete="off" placeholder="proof.yourcompany.com" onChange={(e) => (setName(e.target.value), setErr(""))} />
          </Field>
        ) : (
          <p className="prf-own-at">
            <b>{at}</b>
            {h ? null : (
              <button type="button" className="cst-lk gr" onClick={() => setTyping(true)}>
                Change
              </button>
            )}
          </p>
        )}
        {live ? null : <p>instead of {window.location.host}</p>}
        {live ? null : (
          <div className="prf-list pad">
            <h2>{h?.state === "wait" ? "Waiting for your records." : "Your own address needs two records."}</h2>
            <p>{h && shown ? `Add them where you manage ${h.name.split(".").slice(1).join(".")}.` : "Only the owner of a web address can point it."}</p>
            {h && shown ? (
              <ol className="prf-recs">
                {h.records.map((r) => (
                  <li key={r.type}>
                    <b>
                      {r.type} record {r.ok ? <span className="prf-st on">Found</span> : null}
                    </b>
                    {(["name", "value"] as const).map((k) => (
                      <span key={k}>
                        <small>{k === "name" ? "Name" : "Value"}</small>
                        <code>{r[k]}</code>
                        <button type="button" className="cst-x" aria-label={`Copy the ${r.type} ${k}`} onClick={async () => ((ok) => toast(ok ? "Copied" : "Select it to copy it", !ok))(await copyWords(r[k]))}>
                          <WIc n="copy" />
                        </button>
                      </span>
                    ))}
                  </li>
                ))}
              </ol>
            ) : null}
            {note ? <textarea className="cst-in prf-note" aria-label="Message for your web person" readOnly rows={9} value={note} onFocus={(e) => e.currentTarget.select()} /> : null}
            <div className="cst-acts">
              {h && shown ? null : (
                <button type="button" className={secondary} disabled={busy || !at} onClick={() => void records().then((x) => x && setShown(true))} data-own-records>
                  Show the records
                </button>
              )}
              <button type="button" className={secondary} disabled={busy || !at} onClick={() => void send()} data-web-note>
                Send to my web person
              </button>
            </div>
          </div>
        )}
        {err ? (
          <p className="cst-err" role="alert">
            {err}
          </p>
        ) : null}
        <div className="cst-acts">
          {live ? (
            <>
              <a className="m-btn m-btn-primary cst-b1" href={`https://${h!.name}`} target="_blank" rel="noopener">
                Open the page
              </a>
              <button type="button" className="cst-lk gr" disabled={busy} onClick={() => void drop("The address is removed")}>
                Remove the address
              </button>
            </>
          ) : h ? (
            <>
              <button type="button" className="m-btn m-btn-primary cst-b1" disabled={busy} onClick={() => void check()} data-own-check>
                {busy ? "Checking" : h.state === "add" ? "I added them" : "Check again"}
              </button>
              <button type="button" className="cst-lk gr" disabled={busy} onClick={() => void drop()} data-own-keep>
                Keep the address I have
              </button>
            </>
          ) : (
            <button type="button" className="m-btn m-btn-primary cst-b1" disabled={busy} onClick={onDone} data-own-keep>
              Keep the address I have
            </button>
          )}
        </div>
      </section>
      <aside>
        <div className="prf-win">
          <span aria-hidden="true">
            <i />
            <i />
            <i />
            <u>{at || "proof.yourcompany.com"}</u>
          </span>
          <Look ask={{}} h={0.92} label="Your Proof page" />
        </div>
      </aside>
    </div>
  );
}
