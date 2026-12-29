"use client";
/** The member's own web address for their Proof page (RN_PROOF_DOMAINS): two records, one wait, Live. */
import { useEffect, useState } from "react";
import { useToast } from "../../../../../ui/shared";
import { WIc } from "../../icons";
import { copyWords } from "../share/api";
import { webNote } from "@/lib/proof/webNote";
import { Field } from "../cases/Fields";
import * as api from "./api";

export function OwnAddress({ site, onLive }: { site: string; onLive: () => void }) {
  const toast = useToast();
  const [h, setH] = useState<api.HostView | null | undefined>(undefined);
  const [name, setName] = useState(site ? `proof.${site}` : "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // Shown only where the browser won't copy.
  const [note, setNote] = useState("");
  useEffect(() => void api.host().then((r) => (api.failed(r) ? setErr(r.error) : setH(r.host))), []);
  const run = async (work: () => Promise<{ host: api.HostView | null } | api.Fail>, said?: (x: api.HostView | null) => string) => {
    setBusy(true);
    const r = await work();
    setBusy(false);
    if (api.failed(r)) return setErr(r.error);
    setErr("");
    if ((r.host?.state === "live") !== (h?.state === "live")) onLive();
    setH(r.host);
    if (said) toast(said(r.host));
  };
  const send = async () => {
    const text = webNote(h!);
    const ok = await copyWords(text);
    setNote(ok ? "" : text);
    toast(ok ? "The message is copied" : "Select the message to copy it", !ok);
  };
  if (h === undefined && !err) return null;
  const off = (
    <button type="button" className="cst-lk gr" disabled={busy} onClick={() => void run(api.dropHost, () => "The address is removed")}>
      Remove the address
    </button>
  );
  return (
    <div className="prf-list pad" data-own-address={h?.state ?? "none"}>
      <h2>{!h ? "Use your own web address" : h.state === "live" ? `${h.name} is live` : h.state === "add" ? "Add these two records" : "Waiting for your records"}</h2>
      {!h ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => api.setHost(name));
          }}
        >
          <Field label="Your Proof page’s address">
            <input className="cst-in" value={name} inputMode="url" autoComplete="off" placeholder="proof.yourcompany.com" onChange={(e) => setName(e.target.value)} />
          </Field>
          <div className="cst-acts">
            <button type="submit" className="m-btn m-btn-secondary" disabled={busy || !name.trim()}>
              Use this address
            </button>
          </div>
        </form>
      ) : h.state === "live" ? (
        <div className="cst-acts">
          <a className="m-btn m-btn-secondary" href={`https://${h.name}`} target="_blank" rel="noopener">
            Open the page
          </a>
          {off}
        </div>
      ) : (
        <>
          <p>{`Add them where you manage ${h.name.split(".").slice(1).join(".")}`}</p>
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
          {note ? <textarea className="cst-in prf-note" aria-label="Message for your web person" readOnly rows={9} value={note} onFocus={(e) => e.currentTarget.select()} /> : null}
          <div className="cst-acts">
            <button type="button" className="m-btn m-btn-primary" onClick={() => void send()} data-web-note>
              Send to my web person
            </button>
            <button type="button" className="m-btn m-btn-secondary" disabled={busy} onClick={() => void run(api.checkHost, (x) => (x?.state === "live" ? "Your address is live" : "Merlin can’t see both records yet"))}>
              {busy ? "Checking" : h.state === "add" ? "I added them" : "Check again"}
            </button>
            {off}
          </div>
        </>
      )}
      {err ? (
        <p className="cst-err" role="alert">
          {err}
        </p>
      ) : null}
    </div>
  );
}
