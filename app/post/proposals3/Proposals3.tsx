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
import "@fontsource-variable/fraunces/full.css";
import "@fontsource-variable/geist/wght.css";
import "../ui3/ui3.css";
import type { ProposalsView } from "@/lib/proposals/types";
import type { View3 } from "@/lib/proposals/p3/server";
import { open3 } from "./api";
import { Accepted } from "./Accepted";
import { BuilderOutline, BuilderStart } from "./builder/Builder";
import { Editor } from "./editor/Editor";
import { List } from "./list/List";
import "./p3.css";
import "./p3-builder.css";
import "./p3-editor.css";

interface Cur { v: View3; text: string; said: string }

export function Proposals3({ list, initial, onLegacy, onSub, reload }: { list: ProposalsView; initial: string | null; onLegacy: (id: string) => void; onSub?: (t: string | null) => void; reload: () => void }) {
  const [cur, setCur] = useState<Cur | null>(null);
  const [asking, setAsking] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("new") === "merlin");
  const [loading, setLoading] = useState(!!initial);
  useEffect(() => {
    if (!initial) return;
    void open3(initial).then((v) => (v.error ? null : setCur({ v, text: "", said: "" }))).finally(() => setLoading(false));
  }, [initial]);
  const name = cur ? cur.v.proposal.company.name || cur.v.proposal.title : null;
  useEffect(() => (onSub?.(name), () => onSub?.(null)), [onSub, name]);
  const setV = (v: View3) => setCur((c) => (c ? { ...c, v } : { v, text: "", said: "" }));
  const back = () => (setCur(null), setAsking(false), reload());
  const gone = (next?: View3) => (next ? setCur({ v: next, text: "", said: "" }) : back());
  let body: React.ReactNode;
  if (loading) body = <div className="p3-wait" aria-busy="true" />;
  else if (cur) {
    const { v } = cur;
    body = v.p3.accepted && v.p3.contract ? <Accepted key={v.proposal.id} v={v} setV={setV} onBack={back} onGone={gone} /> : v.p3.stage === "outline" ? <BuilderOutline key={v.proposal.id} v={v} setV={setV} callText={cur.text} firstSaid={cur.said} onClose={back} /> : <Editor key={v.proposal.id} v={v} setV={setV} onBack={back} onGone={gone} />;
  } else if (asking) body = <BuilderStart list={list} onOpen={(v, text, said) => (setAsking(false), setCur({ v, text, said }))} onClose={back} />;
  else body = <List list={list} onOpen={(v) => setCur({ v, text: "", said: "" })} onAsk={() => setAsking(true)} onLegacy={onLegacy} />;
  return <div className="ui3 p3">{body}</div>;
}
