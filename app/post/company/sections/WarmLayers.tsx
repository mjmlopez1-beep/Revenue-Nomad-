"use client";

/**
 * Your warm path here, in layers (GET /api/paths?layers=<id>, lib/paths/layers.ts), first on the record's Ways in tab:
 * Connected on Merlin (the fractionals you're connected with who hold or held a seat here, or who are the person you
 * know), You know them (a count: the ways in below list who), and Their line of sight ("<First> can reach someone at
 * this company", never who). Ask for an intro opens a message the member edits; nothing sends until they tap Send.
 */
import { useEffect, useState } from "react";
import { LAYER_SAY, sightAsk, sightWords } from "@/lib/growCore";
import { LAYER_WORDS, type CompanyLayerView } from "@/lib/paths/types";
import type { CoInfo } from "../../model";
import { post, useToast } from "../../../ui/shared";
import { Av } from "../../ui3/parts";

export function WarmLayers({ i }: { i: CoInfo }) {
  const [v, setV] = useState<CompanyLayerView | null>(null);
  const [ask, setAsk] = useState<{ id: string; first: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const id = i.c.id;
  useEffect(() => {
    let live = true;
    void fetch(`/api/paths?${new URLSearchParams({ layers: id })}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => live && j?.layers && "layer" in j.layers && setV(j.layers as CompanyLayerView))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [id]);
  if (!v?.layer) return null;
  const company = i.c.hidden ? null : i.c.name;
  const about = i.c.hidden ? "A company on Merlin" : i.c.name;
  const send = async () => {
    if (!ask?.text.trim()) return;
    setBusy(true);
    const r = await post<{ message?: string }>({ action: { type: "message.connect", memberId: ask.id, text: ask.text.trim() } });
    setBusy(false);
    if (r.error) return toast(r.error);
    toast(r.message || `Sent. ${ask.first} will see it in Messages.`);
    setAsk(null);
  };
  return (
    <section className="co-card wl" aria-labelledby="wl-h" data-warm-layers={v.layer}>
      <div className="co-card-h">
        <h2 id="wl-h">Your warm path here</h2>
        <span className={`wl-badge l${v.layer}`}>{LAYER_WORDS[v.layer]}</span>
      </div>
      <ul className="wl-list">
        {v.links.map((x) => (
          <li key={`l${x.id}`} className="wl-row" data-layer-row="2">
            <Av name={x.name} s={40} />
            <span className="wl-t">
              <b>{x.name}</b>
              <span>
                {LAYER_WORDS[2]} · {x.why}
              </span>
            </span>
            <button type="button" className="m-btn m-btn-secondary wl-go" onClick={() => setAsk({ id: x.id, first: x.first, text: `Hi ${x.first}, I'm looking at ${company ?? "a company you know"}. Would you be open to a quick chat about it?` })}>
              Message {x.first}
            </button>
          </li>
        ))}
        {v.know > 0 && (
          <li className="wl-row" data-layer-row="1">
            <span className="wl-dot l1" aria-hidden />
            <span className="wl-t">
              <b>{v.know === 1 ? "You know 1 person here" : `You know ${v.know.toLocaleString("en-US")} people here`}</b>
              <span>{LAYER_SAY[1].head}. Each is listed in the ways in below.</span>
            </span>
          </li>
        )}
        {v.sight.map((x) => (
          <li key={`s${x.id}`} className="wl-row" data-layer-row="3">
            <Av name={x.first} s={40} />
            <span className="wl-t">
              <b>{sightWords(x.first).line}</b>
              <span>{LAYER_WORDS[3]}</span>
            </span>
            <button type="button" className="m-btn m-btn-secondary wl-go" onClick={() => setAsk({ id: x.id, first: x.first, text: sightAsk(x.first, company, about) })} data-ask-intro>
              {sightWords(x.first).ask}
            </button>
          </li>
        ))}
      </ul>
      {ask && (
        <div className="wl-ask">
          <label className="jri-l" htmlFor="wl-ask">
            Your message to {ask.first}
          </label>
          <textarea id="wl-ask" className="input jri-note" rows={3} maxLength={600} value={ask.text} onChange={(e) => setAsk({ ...ask, text: e.target.value })} autoFocus />
          <div className="wl-acts">
            <button type="button" className="m-btn m-btn-primary" disabled={busy || !ask.text.trim()} onClick={() => void send()} data-ask-send>
              {busy ? "Sending…" : `Send to ${ask.first}`}
            </button>
            <button type="button" className="m-btn m-btn-secondary" onClick={() => setAsk(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {v.sight.length > 0 && <p className="co-legend">They never see who you know, and you never see who they know. Only the company.</p>}
    </section>
  );
}
