"use client";

/**
 * The page as the member edits it: the buyer's own top bar, then full-bleed blocks typed in place.
 * Each block has a floating toolbar at its top left ("..." menu, style, up, down, clone, save to the
 * library, delete) and a round "+" on the boundary below it. With `edit` off it is the same page,
 * read only ("Preview as the client").
 *
 * The pricing block and the accept block are NOT drawn here: each is mounted once, below, through
 * the client page's own block (search "PRICING BLOCK MOUNT"). The read-only page ("Preview as the
 * client", Present, a live or accepted page) is not this component at all: the editor shows the
 * client's BuyerPage for those, the same component the live link renders.
 */
import { useEffect, useRef, useState } from "react";
import type { View3, Patch3 } from "@/lib/proposals/p3/server";
import type { MoneyPick } from "@/lib/proposals/p3/money";
import { layoutOf, type BlockLayout, type BlockStyle, type P3Block, type SavedBlock } from "@/lib/proposals/p3/types";
import { BlockBody, blockLook } from "../../../sign/Client3";
import { PaperBlock } from "../../../c/Paper";
import { QuoteBlock } from "../quote/QuoteBlock";
import { AcceptBlock } from "../accept/AcceptBlock";
import { usd } from "../api";
import { useLayer } from "../../../ui/layer";
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
import { Ic } from "../icons";
import { Rich, bodyOf, htmlOf, itemsOf, textOf, type Item } from "../rich";

export type Tile = { t: "preset"; preset: "title" | "summary" | "timeline" | "bio" | "features" } | { t: "saved"; id: string } | { t: "story"; id: string };
export const TILE_MIME = "application/x-merlin-tile";
export const PRESETS: Record<string, { title: string; layout: BlockLayout }> = {
  title: { title: "Title", layout: "title" },
  summary: { title: "Summary", layout: "text" },
  timeline: { title: "Timeline", layout: "timeline" },
  bio: { title: "Meet your operator", layout: "bio" },
  features: { title: "What you get", layout: "features" },
};
const CODE = ["investment", "proof", "accept"];
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Words typed where they stand; saved when the caret leaves. `rich` keeps bold, italic, links, subheads and lists. */
function Ed({ value, onSave, tag = "div", rich, ph = "Start typing", className }: { value: string; onSave: (t: string) => void; tag?: "div" | "h1" | "h2" | "h3" | "p" | "span"; rich?: boolean; ph?: string; className?: string }) {
  const T = tag as "div";
  return (
    <T
      className={`pe-ed${className ? ` ${className}` : ""}`}
      contentEditable
      suppressContentEditableWarning
      spellCheck
      data-ph={ph}
      {...(rich ? { "data-rich": "1" } : {})}
      dangerouslySetInnerHTML={{ __html: rich ? htmlOf(value) : esc(value) }}
      onKeyDown={rich ? undefined : (e) => e.key === "Enter" && (e.preventDefault(), e.currentTarget.blur())}
      onBlur={(e) => {
        const t = rich ? textOf(e.currentTarget) : e.currentTarget.innerText.replace(/\s+/g, " ").trim();
        if (t !== value) onSave(t);
      }}
    />
  );
}

/** The small bar over selected words: bold, italic, link, heading size, list. */
function SelectionBar() {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const on = () => {
      const s = document.getSelection();
      const el = s && !s.isCollapsed && s.rangeCount ? (s.anchorNode instanceof HTMLElement ? s.anchorNode : s.anchorNode?.parentElement) : null;
      if (!s || !el?.closest("[data-rich]")) return setAt(null);
      const r = s.getRangeAt(0).getBoundingClientRect();
      setAt({ x: Math.max(120, Math.min(window.innerWidth - 120, r.left + r.width / 2)), y: Math.max(64, r.top - 46) });
    };
    document.addEventListener("selectionchange", on);
    return () => document.removeEventListener("selectionchange", on);
  }, []);
  if (!at) return null;
  const run = (cmd: string, arg?: string) => document.execCommand(cmd, false, arg);
  const heading = () => {
    const el = document.getSelection()?.anchorNode?.parentElement?.closest("h3");
    run("formatBlock", el ? "p" : "h3");
  };
  const link = () => {
    const url = window.prompt("Link to (https://…)", "https://");
    if (url && /^https?:\/\/\S+$/.test(url)) run("createLink", url);
  };
  return (
    <div className="pe-selbar" role="toolbar" aria-label="Text" style={{ left: at.x, top: at.y }} onMouseDown={(e) => e.preventDefault()}>
      <button type="button" title="Bold" aria-label="Bold" onClick={() => run("bold")}><b>B</b></button>
      <button type="button" title="Italic" aria-label="Italic" onClick={() => run("italic")}><i>I</i></button>
      <button type="button" title="Link" aria-label="Link" onClick={link}><Ic n="link" s={15} /></button>
      <button type="button" title="Heading" aria-label="Heading size" onClick={heading}>H</button>
      <button type="button" title="List" aria-label="List" onClick={() => run("insertUnorderedList")}><Ic n="menu" s={15} /></button>
    </div>
  );
}

/** A block's bullets as titled items (the steps of a timeline, the columns of a grid, the rows of a bio), each typed in place. */
function Items({ b, edit, save, render, add }: { b: P3Block; edit: boolean; save: (body: string) => void; render: (it: Item, i: number, ed: { title: React.ReactNode; text: React.ReactNode; drop: React.ReactNode }) => React.ReactNode; add: string }) {
  const { lead, items } = itemsOf(b.body);
  const set = (i: number, p: Partial<Item>) => save(bodyOf(lead, items.map((it, j) => (j === i ? { ...it, ...p } : it))));
  return (
    <>
      {edit ? <Ed className="pe-lead" rich value={lead} onSave={(t) => save(bodyOf(t, items))} ph="Start typing" /> : lead ? <div className="pe-lead"><Rich text={lead} /></div> : null}
      {items.map((it, i) =>
        render(it, i, {
          title: edit ? <Ed tag="span" value={it.title} onSave={(t) => set(i, { title: t })} ph="Title" /> : it.title,
          text: edit ? <Ed tag="span" value={it.text} onSave={(t) => set(i, { text: t })} ph="Start typing" /> : it.text,
          drop: edit ? <button type="button" className="pe-item-x" aria-label={`Remove ${it.title || "this item"}`} onClick={() => save(bodyOf(lead, items.filter((_q, j) => j !== i)))}><Ic n="x" s={13} /></button> : null,
        }),
      )}
      {edit ? <button type="button" className="pe-add" onClick={() => save(bodyOf(lead, [...items, { title: "New item", text: "" }]))}><Ic n="plus" s={14} /> {add}</button> : null}
    </>
  );
}

function Timeline({ b, edit, save }: { b: P3Block; edit: boolean; save: (body: string) => void }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className="pe-acc">
      <Items b={b} edit={edit} save={save} add="Add a step" render={(it, i, ed) => (
        <div key={i} className={`pe-acc-item${open === i ? " open" : ""}`}>
          <div className="pe-acc-head">
            <button type="button" className="pe-acc-tog" aria-expanded={open === i} aria-label={open === i ? "Close" : "Open"} onClick={() => setOpen(open === i ? null : i)}>▸</button>
            {edit ? <span className="pe-acc-title">{ed.title}</span> : <button type="button" className="pe-acc-title" onClick={() => setOpen(open === i ? null : i)}>{it.title}</button>}
            {ed.drop}
          </div>
          {open === i ? <div className="pe-acc-body">{ed.text}</div> : null}
        </div>
      )} />
    </div>
  );
}

export interface CanvasProps {
  v: View3;
  pick: MoneyPick;
  setPick: (p: MoneyPick) => void;
  edit: boolean;
  sel: string | null;
  setSel: (id: string | null) => void;
  patch: (p: Patch3, ok?: string) => void;
  saved: SavedBlock[];
  onAsk: (blockId: string) => void;
  onDetails: () => void;
  onLibrary: (filter: "stories" | "saved") => void;
  onInsert: (tile: Tile, after: string) => void;
  onSaveBlock: (blockId: string) => void;
  onAskNew: (after: string) => void;
  onDelete: (b: P3Block) => void;
}

export function Canvas({ v, pick, setPick, edit, sel, setSel, patch, saved, onAsk, onDetails, onLibrary, onInsert, onSaveBlock, onAskNew, onDelete }: CanvasProps) {
  const x = v.p3;
  const br = v.preview.brand;
  const locked = !!x.accepted || v.state === "live";
  const [plus, setPlus] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ id: string; k: "more" | "style" } | null>(null);
  const [dropAt, setDropAt] = useState<string | null>(null);
  const pic = useRef<HTMLInputElement | null>(null);
  const picFor = useRef<string | null>(null);
  // A block's menu, its style box and the add menu, on the one overlay system: Escape closes the one open (UX-16).
  const popRef = useRef<HTMLDivElement>(null);
  useLayer(popRef, { on: !!menu || !!plus, id: menu ? `${menu.id}.${menu.k}` : plus, onEscape: () => (setMenu(null), setPlus(null)), tab: "free" });
  useEffect(() => {
    if (!menu && !plus) return;
    const off = (e: MouseEvent) => !(e.target as HTMLElement).closest(".pe-pop, .pe-tb, .pe-plus") && (setMenu(null), setPlus(null));
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [menu, plus]);
  const move = (bid: string, d: -1 | 1) => {
    const ids = x.blocks.map((b) => b.id);
    const i = ids.indexOf(bid);
    if (i + d < 0 || i + d >= ids.length) return;
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    patch({ order: ids });
  };
  const setBlock = (b: P3Block, p: Record<string, unknown>) => patch({ block: { id: b.id, ...p } });
  const setStyle = (b: P3Block, p: Partial<BlockStyle>) => setBlock(b, { style: { ...(b.style ?? {}), ...p } });
  /** An uploaded picture, made small in the browser first (1600 px wide, JPEG), so the page stays light. */
  const upload = (f: File, b: P3Block) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1600 / img.width);
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k), c.height = Math.round(img.height * k);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      let q = 0.82, url = c.toDataURL("image/jpeg", q);
      while (url.length > 520_000 && q > 0.4) url = c.toDataURL("image/jpeg", (q -= 0.12));
      setStyle(b, { bg: "image", image: url });
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(f);
  };
  const scrollTo = (kind: string) => (setPlus(null), document.querySelector(`[data-kind="${kind}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" }));
  const vars = { "--c-cover": br.cover, "--c-on-cover": br.onCover, "--c-accent": br.accent, "--c-on-accent": br.onAccent, "--c-ink": br.ink, "--c-paper": br.paper } as React.CSSProperties;

  const toolbar = (b: P3Block, i: number) => {
    const fixed = b.kind === "investment" || b.kind === "accept";
    const code = CODE.includes(b.kind);
    const bg = b.style?.bg ?? "paper";
    return (
      <div className="pe-tb" role="toolbar" aria-label={`${b.title} block`} onClick={(e) => e.stopPropagation()}>
        <span className="pe-pill">
          <button type="button" title="More" aria-label={`More for ${b.title}`} aria-expanded={menu?.id === b.id && menu.k === "more"} onClick={() => setMenu(menu?.id === b.id && menu.k === "more" ? null : { id: b.id, k: "more" })}><Ic n="dots" s={18} /></button>
        </span>
        <span className="pe-pill">
          <button type="button" className="pe-style" title="Style" aria-label={`Style ${b.title}`} aria-expanded={menu?.id === b.id && menu.k === "style"} onClick={() => setMenu(menu?.id === b.id && menu.k === "style" ? null : { id: b.id, k: "style" })}><Ic n="brush" s={16} /><i className={`pe-sw ${bg}`} style={bg === "image" && b.style?.image ? { backgroundImage: `url(${b.style.image})` } : undefined} /></button>
        </span>
        <span className="pe-pill">
          <button type="button" title="Move up" aria-label={`Move ${b.title} up`} disabled={i === 0} onClick={() => move(b.id, -1)}><Ic n="up" /></button>
          <button type="button" title="Move down" aria-label={`Move ${b.title} down`} disabled={i === x.blocks.length - 1} onClick={() => move(b.id, 1)}><Ic n="down" /></button>
          {code ? null : <button type="button" title="Clone" aria-label={`Clone ${b.title}`} onClick={() => patch({ addBlock: { title: b.title, heading: b.heading, body: b.body, layout: layoutOf(b), style: b.style, after: b.id } })}><Ic n="copy" /></button>}
          {code ? null : <button type="button" title="Save to your library" aria-label={`Save ${b.title} to your library`} onClick={() => onSaveBlock(b.id)}><Ic n="star" /></button>}
          {fixed || b.kind === "cover" ? null : <button type="button" title="Delete" aria-label={`Delete ${b.title}`} onClick={() => onDelete(b)}><Ic n="trash" /></button>}
        </span>
        {b.kind === "accept" ? <span className="pe-pill"><button type="button" className="pe-wide" onClick={onDetails}><Ic n="pencil" s={14} /> Who signs</button></span> : null}
        {b.kind === "proof" ? <span className="pe-pill"><button type="button" className="pe-wide" onClick={() => onLibrary("stories")}><Ic n="plus" s={14} /> Case study</button></span> : null}
        {menu?.id === b.id && menu.k === "more" ? (
          <div ref={popRef} className="pe-pop" role="menu">
            {code ? null : <button type="button" role="menuitem" onClick={() => (setMenu(null), onAsk(b.id))}><Ic n="spark" /> Ask Merlin to rewrite it</button>}
            {code || b.kind === "cover" ? null : (
              <div className="pe-pop-row" role="group" aria-label="Layout">
                <span>Layout</span>
                {(["text", "timeline", "bio", "features", "title"] as BlockLayout[]).map((l) => <button key={l} type="button" aria-pressed={layoutOf(b) === l} onClick={() => setBlock(b, { layout: l })}>{l === "text" ? "Text" : l === "timeline" ? "Timeline" : l === "bio" ? "Bio" : l === "features" ? "Grid" : "Title"}</button>)}
              </div>
            )}
            {code ? null : <button type="button" role="menuitem" onClick={() => (setMenu(null), onSaveBlock(b.id))}><Ic n="star" /> Save to your library</button>}
            {b.kind === "investment" || b.kind === "accept" ? <button type="button" role="menuitem" onClick={() => (setMenu(null), onDetails())}><Ic n="pencil" /> Signer, dates and look</button> : null}
            {fixed || b.kind === "cover" ? <p>{b.kind === "cover" ? "The cover stays first on the page." : `${b.title} stays on the page: one per page.`}</p> : <button type="button" role="menuitem" onClick={() => (setMenu(null), onDelete(b))}><Ic n="trash" /> Delete block</button>}
          </div>
        ) : null}
        {menu?.id === b.id && menu.k === "style" ? (
          <div ref={popRef} className="pe-pop pe-stylepop" role="dialog" aria-label="Block style">
            <p>Background</p>
            <div className="pe-sws">
              {([["paper", "Light"], ["accent", "Client colour"], ["dark", "Dark"]] as const).map(([k, n]) => <button key={k} type="button" aria-pressed={bg === k} onClick={() => setStyle(b, { bg: k, image: undefined })}><i className={`pe-sw ${k}`} />{n}</button>)}
              <button type="button" aria-pressed={bg === "image"} onClick={() => ((picFor.current = b.id), pic.current?.click())}><i className="pe-sw image" style={b.style?.image ? { backgroundImage: `url(${b.style.image})` } : undefined} />Your picture</button>
            </div>
            <p>Width</p>
            <div className="pe-seg">{(["narrow", "normal", "wide"] as const).map((k) => <button key={k} type="button" aria-pressed={(b.style?.width ?? "normal") === k} onClick={() => setStyle(b, { width: k })}>{k[0].toUpperCase() + k.slice(1)}</button>)}</div>
            <p>Spacing</p>
            <div className="pe-seg">{([["s", "Tight"], ["m", "Normal"], ["l", "Roomy"]] as const).map(([k, n]) => <button key={k} type="button" aria-pressed={(b.style?.space ?? "m") === k} onClick={() => setStyle(b, { space: k })}>{n}</button>)}</div>
          </div>
        ) : null}
      </div>
    );
  };

  const between = (b: P3Block) => (
    <div
      className={`pe-plus${plus === b.id ? " open" : ""}${dropAt === b.id ? " drop" : ""}`}
      onDragOver={(e) => e.dataTransfer.types.includes(TILE_MIME) && (e.preventDefault(), setDropAt(b.id))}
      onDragLeave={() => setDropAt(null)}
      onDrop={(e) => {
        const raw = e.dataTransfer.getData(TILE_MIME);
        setDropAt(null);
        if (raw) (e.preventDefault(), onInsert(JSON.parse(raw) as Tile, b.id));
      }}
    >
      <button type="button" aria-label="Add a block here" aria-expanded={plus === b.id} onClick={() => setPlus(plus === b.id ? null : b.id)}><Ic n="plus" s={16} /></button>
      {plus === b.id ? (
        <div ref={popRef} className="pe-pop pe-new" role="menu">
          <button type="button" role="menuitem" onClick={() => (setPlus(null), patch({ addBlock: { title: "New section", after: b.id } }))}><Ic n="doc" /><span><b>Blank</b><em>A text block to write in</em></span></button>
          <button type="button" role="menuitem" onClick={() => scrollTo("investment")}><Ic n="grid" /><span><b>Quote</b><em>The pricing table. Already on the page: go to it</em></span></button>
          <button type="button" role="menuitem" onClick={() => scrollTo("accept")}><Ic n="check" /><span><b>Accept</b><em>One per page. Already on the page: go to it</em></span></button>
          <button type="button" role="menuitem" onClick={() => (setPlus(null), onLibrary("stories"))}><Ic n="star" /><span><b>Case study</b><em>From your Evidence Bank</em></span></button>
          <button type="button" role="menuitem" onClick={() => (setPlus(null), onLibrary("saved"))}><Ic n="box" /><span><b>Saved blocks</b><em>{saved.length ? `${saved.length} in your library` : "None saved yet"}</em></span></button>
          {v.ai === "off" || v.ai === "plan" ? null : <button type="button" role="menuitem" onClick={() => (setPlus(null), onAskNew(b.id))}><Ic n="spark" /><span><b>Ask Merlin to write a block</b><em>Say what it should cover</em></span></button>}
        </div>
      ) : null}
    </div>
  );

  const inner = (b: P3Block) => {
    const save = (body: string) => setBlock(b, { body });
    const heading = (tag: "h1" | "h2", ph = "Headline") => (edit ? <Ed tag={tag} className="pe-h" value={b.heading} onSave={(t) => setBlock(b, { heading: t })} ph={ph} /> : b.heading ? (tag === "h1" ? <h1 className="pe-h">{b.heading}</h1> : <h2 className="pe-h">{b.heading}</h2>) : null);
    const quotes = b.quotes?.length ? <div className="pe-quotes">{b.quotes.map((q) => <blockquote key={q.text}><p>“{q.text}”</p>{q.who ? <cite>{q.who}</cite> : null}</blockquote>)}</div> : null;
    if (b.kind === "cover")
      return (
        <div className="pe-in pe-cover-in">
          <p className="pe-cover-who">{br.logo ? <img src={br.logo} alt="" /> : null}{v.preview.role} proposal</p>
          {heading("h1", v.proposal.title)}
          {edit ? <Ed className="pe-body" rich value={b.body} onSave={save} ph="A line or two under the title (optional)" /> : b.body ? <div className="pe-body"><Rich text={b.body} /></div> : null}
          <p className="pe-prepared">Prepared for {v.preview.company || "your client"}<br />Prepared by {v.preview.author.name}{v.preview.author.firm && v.preview.author.firm !== v.preview.author.name ? `, ${v.preview.author.firm}` : v.preview.author.title ? `, ${v.preview.author.title}` : ""}</p>
          <p className="pe-dates">{day(v.proposal.updatedAt)}{v.expiresAt ? ` · Open until ${day(v.expiresAt)}` : ""}</p>
        </div>
      );
    if (b.kind === "proof")
      return (
        <div className="pe-in">
          <p className="pe-label">{b.title}</p>
          {heading("h2")}
          <div className="pe-stories">
            {x.proof.map((c) => c.paper ? (
              <div key={c.id} className="pe-paper">
                <PaperBlock d={c.paper} />
                {edit ? <PaperTools id={c.id} proof={x.proof} bank={v.bank} set={(proof) => patch({ proof })} /> : null}
              </div>
            ) : (
              <article key={c.id}>
                <p className="pe-story-who">{c.client}{c.named ? "" : " (not named)"}</p>
                <h3>{c.title}</h3>
                <p>{c.story}</p>
                {c.outs.length ? <ul>{c.outs.map((o) => <li key={o.k}><span>{o.k}</span><b>{o.was ? `${o.was} to ` : ""}{o.now}</b></li>)}</ul> : null}
                {edit ? <p className="pe-private">Only you see this. Picked because: {c.why} <button type="button" onClick={() => patch({ proof: x.proof.filter((q) => q.id !== c.id).map((q) => q.id) })}>Remove</button></p> : null}
              </article>
            ))}
          </div>
        </div>
      );
    const layout = layoutOf(b);
    const author = v.preview.author;
    return (
      <div className={`pe-in pe-l-${layout}`}>
        {layout === "title" ? null : <p className="pe-label">{b.title}</p>}
        {heading("h2")}
        {layout === "timeline" ? (
          <Timeline b={b} edit={edit} save={save} />
        ) : layout === "features" ? (
          <div className="pe-grid">
            <Items b={b} edit={edit} save={save} add="Add a column" render={(_it, i, ed) => <div key={i} className="pe-cell"><h3>{ed.title}</h3><p>{ed.text}</p>{ed.drop}</div>} />
          </div>
        ) : layout === "bio" ? (
          <div className="pe-bio">
            <div className="pe-bio-who"><span className="pe-avatar" aria-hidden>{author.initials}</span><div><b>{author.name}</b><span>{author.title}{author.firm ? `, ${author.firm}` : ""}</span></div></div>
            <Items b={b} edit={edit} save={save} add="Add a line" render={(_it, i, ed) => <div key={i} className="pe-bio-row"><h3>{ed.title}</h3><p>{ed.text}</p>{ed.drop}</div>} />
          </div>
        ) : edit ? (
          <Ed className="pe-body" rich value={b.body} onSave={save} />
        ) : (
          <div className="pe-body"><Rich text={b.body} /></div>
        )}
        {quotes}
      </div>
    );
  };

  return (
    <div className={`pe-canvas${edit ? " edit" : ""}`} style={vars}>
      <div className="pe-buyerbar">
        <span className="pe-bb-menu" aria-hidden><Ic n="menu" s={20} /></span>
        <span className="pe-bb-title">{v.proposal.title}</span>
        {/* The total is the server's (View3.value), worked out by the money code. Nothing is added up here. */}
        <span className="pe-bb-total">{v.value.amount === null ? "Fee to confirm" : usd(v.value.amount)}</span>
        <button type="button" className="pe-bb-accept" onClick={() => document.querySelector('[data-kind="accept"]')?.scrollIntoView({ behavior: "smooth", block: "center" })}>Accept</button>
      </div>
      {edit ? <SelectionBar /> : null}
      <input ref={pic} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={(e) => { const f = e.target.files?.[0]; const b = x.blocks.find((q) => q.id === picFor.current); if (f && b) upload(f, b); e.target.value = ""; }} />
      {x.blocks.map((b, i) => {
        if (b.kind === "proof" && !x.proof.length) return null;
        const look = blockLook(b);
        const cb = v.preview.blocks.find((q) => q.id === b.id) ?? { id: b.id, kind: b.kind, title: b.title, heading: b.heading, body: b.body, quotes: [] };
        return (
          <div key={b.id} className="pe-slot">
            <section id={`b-${b.id}`} data-kind={b.kind} className={`${look.className}${sel === b.id && edit ? " on" : ""}`} style={look.style} onClick={edit ? () => setSel(b.id) : undefined}>
              {edit ? toolbar(b, i) : null}
              {b.kind === "investment" || b.kind === "accept" ? (
                  /* PRICING BLOCK MOUNT and ACCEPT BLOCK MOUNT: both are drawn by the client page's own block (BlockBody), with the quote editor and the accept settings standing in them. */
                  <BlockBody c={v.preview} b={cb} pick={pick} onPick={setPick} title={v.proposal.title} prepared={v.proposal.updatedAt} openUntil={v.expiresAt}
                    quote={edit ? <QuoteBlock money={x.money} role={x.role} locked={locked} pick={pick} onPick={setPick} onSave={(m) => patch({ money: m }, "Fees saved.")} /> : undefined}
                    accept={<AcceptBlock signer={v.proposal.signer ?? null} cfg={x.acceptCfg} hasTerms={x.blocks.some((q) => q.kind === "terms" && !!q.body.trim())} locked={locked || !edit} onPatch={(p) => patch(p, "Saved.")} />} />
              ) : (
                inner(b)
              )}
            </section>
            {edit && i < x.blocks.length - 1 ? between(b) : null}
          </div>
        );
      })}
    </div>
  );
}

/** Under a case study in the page: take it out, or swap it for another of theirs. Only the member sees these. */
function PaperTools({ id, proof, bank, set }: { id: string; proof: { id: string }[]; bank: { id: string; title: string; client: string }[]; set: (ids: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const rest = bank.filter((b) => !proof.some((q) => q.id === b.id));
  return (
    <div className="pe-private pe-swap">
      <button type="button" onClick={() => set(proof.filter((q) => q.id !== id).map((q) => q.id))}>Take it out</button>
      {rest.length ? <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>Swap it</button> : null}
      {open ? (
        <ul>
          {rest.map((b) => (
            <li key={b.id}><button type="button" onClick={() => (setOpen(false), set(proof.map((q) => (q.id === id ? b.id : q.id))))}>{b.title}<small>{b.client}</small></button></li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
