"use client";

/**
 * Proposals, rebuilt (RN_PROPOSALS3): the member's side.
 *
 *   List      list/List.tsx        the table of pages, status tabs, row actions, Create new.
 *   Builder   builder/Builder.tsx  full screen: the call or notes, then the chat and the page outline.
 *   Editor    editor/Editor.tsx    the top bar, the Library and Merlin panel, and the page edited in
 *                                  place (editor/Canvas.tsx); share/Share.tsx is the Share panel.
 *   Accepted  Accepted.tsx         what moved once the client said yes.
 *
 * Everything is saved on the server (/api/proposals3; intake and building stream through
 * /api/proposals/live). The call's text stays in this tab between the outline and the page, and is
 * never stored. Nothing is sent to a client without the member's tap.
 */
import { useEffect, useState } from "react";
import "@fontsource-variable/plus-jakarta-sans/wght.css";
import "../ui3/ui3.css";
import type { ProposalsView } from "@/lib/proposals/types";
import type { View3 } from "@/lib/proposals/p3/server";
import { api, newCaseFor, open3, type Start3 } from "./api";
import { Accepted } from "./Accepted";
import { BuilderOutline, BuilderStart } from "./builder/Builder";
import { Editor } from "./editor/Editor";
import { List } from "./list/List";
import "./p3.css";
import "./p3-builder.css";
import "./p3-editor.css";

interface Cur { v: View3; text: string; said: string }

export function Proposals3({ list, initial, onLegacy, onSub, reload, start, onStarted }: { list: ProposalsView; initial: string | null; /** Another page asked for a new proposal: the builder opens on it. */ start?: Start3 | null; /** The builder was closed or made its proposal: the ask is over. */ onStarted?: () => void; onLegacy: (id: string) => void; onSub?: (t: string | null) => void; reload: () => void }) {
  const [cur, setCur] = useState<Cur | null>(null);
  const [asking, setAsking] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("new") === "merlin");
  const [loading, setLoading] = useState(!!initial);
  useEffect(() => {
    if (!initial) return;
    void open3(initial).then((v) => (v.error ? null : (setCur({ v, text: "", said: "" }), setFresh(newCaseFor(initial))))).finally(() => setLoading(false));
  }, [initial]);
  // Back from the Evidence Bank's add form: the case just saved is offered in Proof. Nothing is added without the member's tap.
  const [fresh, setFresh] = useState<{ id: string; title: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const name = cur ? cur.v.proposal.company.name || cur.v.proposal.title : null;
  useEffect(() => (onSub?.(name), () => onSub?.(null)), [onSub, name]);
  const setV = (v: View3) => setCur((c) => (c ? { ...c, v } : { v, text: "", said: "" }));
  const started = () => (setAsking(false), onStarted?.());
  const back = () => (setCur(null), started(), reload());
  const gone = (next?: View3) => (next ? setCur({ v: next, text: "", said: "" }) : back());
  let body: React.ReactNode;
  if (loading) body = <div className="p3-wait" aria-busy="true" />;
  else if (cur) {
    const { v } = cur;
    body = v.p3.accepted && v.p3.contract ? <Accepted key={v.proposal.id} v={v} setV={setV} onBack={back} onGone={gone} /> : v.p3.stage === "outline" ? <BuilderOutline key={v.proposal.id} v={v} setV={setV} callText={cur.text} firstSaid={cur.said} onClose={back} /> : <Editor key={v.proposal.id} v={v} setV={setV} onBack={back} onGone={gone} />;
  } else if (asking || start) body = <BuilderStart key={start?.companyId ?? "new"} list={list} start={start ?? undefined} onOpen={(v, text, said) => (started(), setCur({ v, text, said }))} onClose={back} />;
  else body = <List list={list} onOpen={(v) => setCur({ v, text: "", said: "" })} onAsk={() => setAsking(true)} onLegacy={onLegacy} />;
  let offer: React.ReactNode = null;
  if (fresh && cur) {
    const { v } = cur;
    const inBank = v.bank.some((b) => b.id === fresh.id);
    const used = v.p3.proof.some((q) => q.id === fresh.id);
    const fixed = !!v.p3.accepted || v.state === "live";
    const add = async () => {
      setAdding(true);
      const r = await api({ op: "patch", id: v.proposal.id, rev: v.proposal.rev, proof: [...v.p3.proof.map((q) => q.id).slice(0, 2), fresh.id] });
      setAdding(false);
      if (!r.error) setV(r), setFresh(null);
    };
    offer = used ? null : (
      <aside className="p3-offer" role="status" aria-label="Your new case study">
        <div>
          <b>Saved to your Evidence Bank: {fresh.title}</b>
          <span>{!inBank ? "It is a draft. Mark it ready in your Evidence Bank and it will be offered in Proof." : fixed ? "This page is fixed, so it is not added here. It is offered in Proof on your next proposal." : "Add it to Proof on this proposal? The client sees it as the case holds it."}</span>
        </div>
        {inBank && !fixed ? <button type="button" className="m-btn m-btn-sm m-btn-primary" disabled={adding} onClick={() => void add()}>{adding ? "Adding" : "Add to Proof"}</button> : null}
        <button type="button" className="m-btn m-btn-sm m-btn-ghost" onClick={() => setFresh(null)}>{inBank && !fixed ? "Not now" : "OK"}</button>
      </aside>
    );
  }
  return <div className="ui3 p3">{body}{offer}</div>;
}
