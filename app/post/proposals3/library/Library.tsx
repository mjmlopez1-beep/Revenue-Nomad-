"use client";

/**
 * The editor's left panel. Two tabs:
 *   Library   search, filter chips (All, Blocks, Success stories, Saved), then tiles grouped by kind.
 *             Drag a tile into the page, or click it to put it after the selected block.
 *   Merlin    Ask Merlin for the selected block, From the call, What Merlin used.
 * The tiles' small pictures are drawn in CSS from Merlin's own tokens.
 */
import { useState } from "react";
import type { View3, Patch3 } from "@/lib/proposals/p3/server";
import type { P3Block, SavedBlock } from "@/lib/proposals/p3/types";
import { toEvidence } from "../api";
import { Ic } from "../icons";
import { MerlinOk } from "../MerlinOk";
import { PRESETS, TILE_MIME, type Tile } from "../editor/Canvas";
import { ASKED } from "@/lib/policy/yeses";

export type LibFilter = "all" | "blocks" | "stories" | "saved";
const CODE = ["investment", "proof", "accept"];
const GROUPS: { name: string; tiles: { preset: keyof typeof PRESETS; name: string; art: string }[] }[] = [
  { name: "Title", tiles: [{ preset: "title", name: "Centred title", art: "title" }] },
  { name: "Summary", tiles: [{ preset: "summary", name: "Summary", art: "text" }] },
  { name: "Timeline", tiles: [{ preset: "timeline", name: "Steps that open", art: "timeline" }] },
  { name: "Team", tiles: [{ preset: "bio", name: "Operator bio", art: "bio" }] },
  { name: "Features", tiles: [{ preset: "features", name: "Three columns", art: "grid" }] },
];

function TileCard({ tile, name, sub, art, mark, onInsert, onDrop, locked }: { tile: Tile; name: string; sub?: string; art: string; mark?: string; onInsert: (t: Tile) => void; onDrop?: () => void; locked: boolean }) {
  return (
    <div className="pl-tile-wrap">
      <button type="button" className="pl-tile" draggable={!locked} disabled={locked} title={locked ? "Take it back to draft to change the page" : "Drag into the page, or click to add it"} onDragStart={(e) => (e.dataTransfer.setData(TILE_MIME, JSON.stringify(tile)), (e.dataTransfer.effectAllowed = "copy"))} onClick={() => onInsert(tile)}>
        <span className={`pl-art ${art}`} aria-hidden><i /><i /><i /><i /></span>
        <b>{name}</b>
        {sub ? <span>{sub}</span> : null}
        {mark ? <em>{mark}</em> : null}
      </button>
      {onDrop ? <button type="button" className="pl-tile-x" aria-label={`Remove ${name} from your library`} onClick={onDrop}><Ic n="x" s={12} /></button> : null}
    </div>
  );
}

export interface PanelProps {
  v: View3;
  tab: "library" | "merlin";
  setTab: (t: "library" | "merlin") => void;
  filter: LibFilter;
  setFilter: (f: LibFilter) => void;
  saved: SavedBlock[];
  block: P3Block | null;
  locked: boolean;
  busy: boolean;
  onInsert: (t: Tile) => void;
  onDropSaved: (id: string) => void;
  onAsk: (blockId: string, instruction: string, agree: string | undefined) => Promise<boolean | "ask">;
  patch: (p: Patch3, ok?: string) => void;
}

export function Panel({ v, tab, setTab, filter, setFilter, saved, block, locked, busy, onInsert, onDropSaved, onAsk, patch }: PanelProps) {
  const x = v.p3;
  const [q, setQ] = useState("");
  const [hint, setHint] = useState(true);
  const [ask, setAsk] = useState("");
  const [ok, setOk] = useState(false);
  /** A yes taken back somewhere else since this page opened: the server says so and the box shows. */
  const [asked, setAsked] = useState(false);
  const needOk = v.ai === "consent" || asked;
  const askNow = async (id: string) => {
    const r = await onAsk(id, ask, needOk && ok ? ASKED.drafts : undefined);
    if (r === "ask") return setAsked(true), setOk(false);
    if (r) setAsk(""), setAsked(false);
  };
  const hit = (...t: string[]) => !q.trim() || t.join(" ").toLowerCase().includes(q.trim().toLowerCase());
  const showBlocks = filter === "all" || filter === "blocks";
  const stories = v.bank.filter((b) => hit(b.title, b.client, "success story proof"));
  const mine = saved.filter((b) => hit(b.name, b.title, b.heading));
  return (
    <>
      <div className="pl-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "library"} onClick={() => setTab("library")}><Ic n="grid" s={15} /> Library</button>
        <button type="button" role="tab" aria-selected={tab === "merlin"} onClick={() => setTab("merlin")}><Ic n="spark" s={15} /> Merlin</button>
      </div>
      {tab === "library" ? (
        <div className="pl-in">
          <label className="pl-search"><Ic n="search" s={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your library" aria-label="Search your library" /></label>
          <div className="pl-chips" role="tablist" aria-label="Show">
            {([["all", "All"], ["blocks", "Blocks"], ["stories", "Case studies"], ["saved", "Saved"]] as [LibFilter, string][]).map(([k, n]) => <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}>{n}</button>)}
          </div>
          {hint && filter === "all" && !q ? <p className="pl-hint">Drag in content to build your page.<button type="button" aria-label="Dismiss" onClick={() => setHint(false)}><Ic n="x" s={12} /></button></p> : null}
          {showBlocks ? GROUPS.map((g) => {
            const tiles = g.tiles.filter((t) => hit(g.name, t.name));
            return tiles.length ? (
              <section key={g.name}>
                <h3>{g.name}</h3>
                <div className="pl-grid">{tiles.map((t) => <TileCard key={t.preset} tile={{ t: "preset", preset: t.preset as "title" }} name={t.name} art={t.art} onInsert={onInsert} locked={locked} />)}</div>
              </section>
            ) : null;
          }) : null}
          {filter === "all" || filter === "stories" ? (
            <section>
              <h3>{"Case studies"}</h3>
              {stories.length ? (
                <div className="pl-grid">
                  {stories.map((b) => {
                    const inPage = x.proof.some((p) => p.id === b.id);
                    return <TileCard key={b.id} tile={{ t: "story", id: b.id }} name={b.title} sub={b.client} art="story" mark={inPage ? "On the page" : b.fits ? "Fits this client" : undefined} onInsert={onInsert} locked={locked} />;
                  })}
                </div>
              ) : (
                <p className="pl-none">{v.bank.length ? "Nothing matches." : "No case study yet."} {v.bank.length ? null : <button type="button" className="pb-link" onClick={() => toEvidence(v.proposal.id)}>Add one</button>}</p>
              )}
              <p className="pl-note">From your Evidence Bank: cases marked ready. A client you haven't named stays unnamed on the page.</p>
            </section>
          ) : null}
          {filter === "all" || filter === "saved" ? (
            <section>
              <h3>Saved</h3>
              {mine.length ? <div className="pl-grid">{mine.map((b) => <TileCard key={b.id} tile={{ t: "saved", id: b.id }} name={b.name} sub={b.title} art={b.layout === "timeline" ? "timeline" : b.layout === "features" ? "grid" : b.layout === "bio" ? "bio" : "text"} onInsert={onInsert} onDrop={() => onDropSaved(b.id)} locked={locked} />)}</div> : <p className="pl-none">{saved.length ? "Nothing matches." : "Blocks you save show here. Use the star on a block's toolbar."}</p>}
            </section>
          ) : null}
        </div>
      ) : (
        <div className="pl-in pl-merlin">
          <section>
            <h3>Ask Merlin</h3>
            {block && !CODE.includes(block.kind) && !locked ? (
              v.ai === "off" || v.ai === "plan" ? (
                <p className="pl-none">{v.ai === "plan" ? "Drafting with Merlin is part of Ultra" : "Merlin is off for drafting today"}. Type in the block itself.</p>
              ) : (
                <>
                  <p className="pl-for">For the block: <b>{block.title}</b></p>
                  <textarea id="p3-ask" className="p3-input" rows={4} value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="Shorter. Lead with the board date." aria-label="What Merlin should change in this block" />
                  {needOk ? <MerlinOk on={ok} set={setOk} /> : null}
                  <button type="button" className="m-btn m-btn-sm m-btn-primary" disabled={busy || !ask.trim() || (needOk && !ok)} onClick={() => void askNow(block.id)}>Ask Merlin</button>
                  <label className="pl-notes">Presenter notes, only you see these<textarea className="p3-input" rows={3} defaultValue={block.notes ?? ""} key={block.id} onBlur={(e) => e.target.value !== (block.notes ?? "") && patch({ block: { id: block.id, notes: e.target.value } })} /></label>
                </>
              )
            ) : (
              <p className="pl-none">{locked ? "The page is fixed while it is live or accepted." : "Click a block on the page, then tell Merlin what to change in it. The fees, the success stories and Accept are built from your fee rows and cases, word for word."}</p>
            )}
          </section>
          <section>
            <h3>From the call</h3>
            {x.quotes.length ? (
              <div className="pl-quotes">
                {x.quotes.map((qu, i) => (
                  <div key={i}>
                    <time>{qu.at}</time>
                    <p><b>{qu.who.split(" ")[0]}:</b> {qu.text}</p>
                    {!locked && block && !["investment", "proof", "accept", "cover"].includes(block.kind) ? <button type="button" className="pb-link" onClick={() => patch({ useQuote: { block: block.id, quote: i } }, "Quote added.")}>Use as a quote in {block.title}</button> : null}
                  </div>
                ))}
                <p className="pl-note">Only you see these. No client or other member sees the transcript.</p>
              </div>
            ) : (
              <p className="pl-none">No lines were kept from the call.</p>
            )}
          </section>
          <section>
            <h3>What Merlin used</h3>
            <div className="m-chips">{x.src.used.map((u) => <i key={u} className="m-chip">{u}</i>)}</div>
            {x.served?.given.length ? <p className="pl-note">Cases given to Merlin: {x.served.given.map((c) => c.title).join("; ")}.</p> : null}
            {x.served?.shown.length ? <p className="pl-note">Cases shown to the client: {x.served.shown.map((c) => c.title).join("; ")}.</p> : null}
            {x.removed.length ? <p className="pl-note">Taken out by the check: {x.removed.length} {x.removed.length === 1 ? "quote" : "quotes"} nobody said.</p> : null}
            <ul className="pl-log">{[...x.log].reverse().slice(0, 14).map((l, i) => <li key={i}><Ic n="check" s={13} /> {l.text}</li>)}</ul>
          </section>
        </div>
      )}
    </>
  );
}
