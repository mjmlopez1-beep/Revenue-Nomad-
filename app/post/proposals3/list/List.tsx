"use client";

/**
 * The proposals list: a table of pages (name, client, status, value, views, last viewed, last
 * edited) with status tabs and row actions, and "Create new": Ask Merlin (from a call or notes),
 * From a saved template, Blank page. Every value shown is the server's.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "../../../ui/shared";
import type { ProposalStatus, ProposalsView } from "@/lib/proposals/types";
import type { Row3, View3 } from "@/lib/proposals/p3/server";
import type { P3Library } from "@/lib/proposals/p3/types";
import { offerWords, signIn } from "@/lib/proposals/p3/priceSay";
import { api, day, dotOf, open3, usd, when } from "../api";
import { Ic } from "../icons";
import { PageHead } from "../../ui3/frames";
import { menuKeys, useLayer } from "../../../ui/layer";
import { DealPicker } from "../builder/Builder";
import { Templates } from "../template/Templates";
import "../../loadState.css";
import { useUrlFilter } from "../../urlFilter";

import { groupOf, legacyGroupOf, tabCounts, type Tab } from "./counts";
const TABS: readonly Tab[] = ["all", "draft", "live", "accepted", "declined", "archived"];
export { legacyGroupOf, tabCounts };
const LEGACY_WORDS: Record<ProposalStatus, string> = { draft: "Draft", sent: "Sent", viewed: "Viewed", client_signed: "Signed by the client", signed: "Signed", declined: "Declined", void: "Withdrawn", expired: "Expired" };

export function List({ list, onOpen, onAsk, onLegacy }: { list: ProposalsView; onOpen: (v: View3) => void; onAsk: () => void; onLegacy: (id: string) => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<Row3[] | null>(null);
  const [lib, setLib] = useState<P3Library>({ blocks: [], templates: [] });
  // The tab rides in the address (?pf=), so Back from a proposal or a search comes back to it (release review 2026-12-11).
  const [tab, setTab] = useUrlFilter<Tab>("pf", TABS, "all");
  const [create, setCreate] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [start, setStart] = useState<{ template: string | null } | null>(null);
  const [company, setCompany] = useState("");
  const [deal, setDeal] = useState<string | null>(null);
  const [site, setSite] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState<Row3 | null>(null);
  // What you sell (RN_P3_TEMPLATES): a proposal that won, kept as the start of the next one. On only when the server says so.
  const [canSell, setCanSell] = useState(false);
  const [selling, setSelling] = useState(false);
  const load = useCallback(async () => {
    const r = await api<{ rows: Row3[]; library: P3Library; templates?: true }>({ op: "list" });
    if (r.error) return setErr(r.error), setRows([]);
    setRows(r.rows), setLib(r.library), setCanSell(!!r.templates);
  }, []);
  useEffect(() => void load(), [load]);
  // The two menus, on the one overlay system (app/ui/layer.tsx): focus on the first item, Escape and Tab close, focus back on the button.
  const createRef = useRef<HTMLDivElement>(null);
  const rowMenuRef = useRef<HTMLDivElement>(null);
  useLayer(createRef, { on: create, onEscape: () => setCreate(false), tab: "close" });
  useLayer(rowMenuRef, { on: !!menu, id: menu, onEscape: () => setMenu(null), tab: "close" });
  useEffect(() => {
    if (!create && !menu) return;
    const off = (e: MouseEvent) => !(e.target as HTMLElement).closest(".pl3-menu, .pl3-create, .pl3-dots") && (setCreate(false), setMenu(null));
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [create, menu]);
  const openRow = async (id: string) => {
    const v = await open3(id);
    if (v.error) return setErr(v.error);
    onOpen(v);
  };
  const act = async (op: "duplicate" | "archive" | "delete", r: Row3) => {
    setMenu(null), setErr(null);
    const out = await api<View3>({ op, id: r.id, ...(op === "archive" ? { on: !r.archived } : {}) });
    if (out.error) return setErr(out.error);
    toast(op === "duplicate" ? "Duplicated." : op === "delete" ? "Deleted." : r.archived ? "Back in your list." : "Archived.");
    void load();
  };
  const blank = async () => {
    setBusy(true), setErr(null);
    const v = await api<View3>({ op: "blank", ...(deal ? { companyId: deal } : { companyName: company }), site, template: start?.template ?? undefined });
    setBusy(false);
    if (v.error) return setErr(v.error);
    onOpen(v);
  };
  const shown = (rows ?? []).filter((r) => (tab === "archived" ? r.archived : !r.archived && (tab === "all" || groupOf(r) === tab)));
  const legacy = list.proposals.filter((p) => !p.p3);
  // The counts hold the ones made the earlier way too, and that list follows the tab, so every count is a list you can see.
  const counts = tabCounts(rows ?? [], legacy);
  const legacyShown = tab === "archived" ? [] : legacy.filter((p) => tab === "all" || legacyGroupOf(p.status) === tab);
  if (selling) return <Templates library={lib} onLibrary={setLib} onBack={() => setSelling(false)} onUse={(id) => (setSelling(false), setErr(null), setStart({ template: id }))} />;
  const picked = start?.template ? lib.templates.find((t) => t.id === start.template) : null;
  return (
    <div className="pl3">
      {/* The heading every page has (ui3/frames.tsx PageHead): the name, one line, and the page's action at the right (UX-6). */}
      <PageHead
        title="Proposals"
        line="Give Merlin the call. It writes a short outline, you correct it, and it builds the page. Nothing is sent to anyone."
        actions={
          <>
            {canSell ? <button type="button" className="m-btn m-btn-secondary" data-tpl-open onClick={() => setSelling(true)}>What you sell</button> : null}
            <div className="pl3-create">
              <button type="button" className="m-btn m-btn-primary" aria-expanded={create} onClick={() => setCreate(!create)}>Create new <span aria-hidden>▾</span></button>
              {create ? (
                <div className="pl3-menu big" role="menu" ref={createRef} onKeyDown={menuKeys}>
                  <button type="button" role="menuitem" onClick={() => (setCreate(false), onAsk())}><Ic n="spark" s={18} /><span><b>Ask Merlin</b><em>From a call or your notes</em></span></button>
                  <button type="button" role="menuitem" disabled={!lib.templates.length} onClick={() => (setCreate(false), setStart({ template: lib.templates[0]?.id ?? null }))}><Ic n="tpl" s={18} /><span><b>From a saved template</b><em>{lib.templates.length ? `${lib.templates.length} saved` : "None yet. Use Save as template on a page"}</em></span></button>
                  <button type="button" role="menuitem" onClick={() => (setCreate(false), setStart({ template: null }))}><Ic n="doc" s={18} /><span><b>Blank page</b><em>A cover, the fees and Accept, yours to write</em></span></button>
                </div>
              ) : null}
            </div>
          </>
        }
      />
      <div className="pl3-tabs" role="tablist" aria-label="Status">
        {TABS.map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)} <i>{rows === null ? <span className="ld-count" role="img" aria-label="Loading"><span aria-hidden /></span> : counts[t]}</i></button>)}
      </div>
      {err ? <p className="p3-err" role="alert">{err}</p> : null}
      {rows === null ? (
        <div className="p3-wait" aria-busy="true" />
      ) : shown.length ? (
        <div className="pl3-table" role="table" aria-label="Your proposals">
          <div className="pl3-tr pl3-th" role="row">
            <span role="columnheader">Name</span><span role="columnheader">Client</span><span role="columnheader">Status</span><span role="columnheader" className="num">Value</span><span role="columnheader" className="num">Views</span><span role="columnheader">Last viewed</span><span role="columnheader">Last edited</span><span />
          </div>
          {shown.map((r) => (
            <div key={r.id} className="pl3-tr" role="row">
              <span role="cell" className="pl3-name"><button type="button" onClick={() => void openRow(r.id)}><Ic n="doc" s={16} /> {r.title}</button></span>
              <span role="cell" data-l="Client">{r.client || "No client yet"}</span>
              <span role="cell" data-l="Status"><i className={`pe-dot ${dotOf(r.state)}`} /> {r.say}{r.stage === "outline" ? " · outline" : ""}</span>
              <span role="cell" data-l="Value" className="num" title={r.value.amount === null ? undefined : `Total scheduled fees ${r.value.words}`}>{r.value.amount === null ? "To confirm" : usd(r.value.amount)}</span>
              <span role="cell" data-l="Views" className="num">{r.views}</span>
              <span role="cell" data-l="Last viewed" className="pl3-seen">
                {/* Deal desk: last opened in words, and the strongest fact under it. The member's own visits and previews never count. */}
                {r.desk ? <>{r.desk.last}{r.desk.line && r.desk.line !== "Opened once" ? <small className="pl3-desk">{r.desk.line}</small> : null}</> : r.lastViewed ? when(r.lastViewed) : "Not yet"}
              </span>
              <span role="cell" data-l="Last edited">{day(r.updatedAt)}</span>
              <span role="cell" className="pl3-act">
                <button type="button" className="pl3-dots" aria-label={`Actions for ${r.title}`} aria-expanded={menu === r.id} onClick={() => setMenu(menu === r.id ? null : r.id)}><Ic n="dots" s={18} /></button>
                {menu === r.id ? (
                  <div className="pl3-menu" role="menu" ref={rowMenuRef} onKeyDown={menuKeys}>
                    <button type="button" role="menuitem" onClick={() => void act("duplicate", r)}><Ic n="copy" /> Duplicate</button>
                    <button type="button" role="menuitem" onClick={() => void act("archive", r)}><Ic n="box" /> {r.archived ? "Take out of the archive" : "Archive"}</button>
                    <button type="button" role="menuitem" className="danger" disabled={!r.canDelete} title={r.canDelete ? undefined : "A live or accepted page is kept. Archive it instead."} onClick={() => (setMenu(null), setSure(r))}><Ic n="trash" /> Delete</button>
                  </div>
                ) : null}
              </span>
            </div>
          ))}
        </div>
      ) : legacyShown.length ? null : (
        <div className="pl3-empty">
          <p>{tab === "all" ? "No proposals yet." : `Nothing under ${tab[0].toUpperCase() + tab.slice(1)}.`}</p>
          {tab === "all" ? <button type="button" className="m-btn m-btn-primary" onClick={onAsk}>Ask Merlin to write the first one</button> : null}
        </div>
      )}
      {legacyShown.length ? (
        <section className="pl3-legacy" aria-label="Older proposals">
          <h2>Older proposals · {legacyShown.length}</h2>
          <p className="pl3-legacy-sub">{legacyShown.length === 1 ? "It counts" : "They count"} in the tabs above. Open one to keep working on it.</p>
          <ul>{legacyShown.map((p) => <li key={p.id}><button type="button" onClick={() => onLegacy(p.id)}><b>{p.company.name || p.title}</b><span>{p.title}</span><i className="m-chip">{LEGACY_WORDS[p.status] ?? p.status}</i></button></li>)}</ul>
        </section>
      ) : null}
      {start ? (
        <div className="ps-modal" role="dialog" aria-modal="true" aria-labelledby="pl3-start-h">
          <div className="ps-sheet left">
            <h2 id="pl3-start-h">{start.template ? "From a saved template" : "Blank page"}</h2>
            <p>{picked?.sells ? (signIn(picked) ? "Your words are in it. The page asks you for your price in dollars." : "Your words and your price are in it. Pick the client.") : start.template ? "The template gives the page its blocks and looks. The words, fees and dates are yours to add." : "A cover, a summary, the fees and Accept. Merlin writes nothing here."}</p>
            {start.template ? (
              <div className="pl3-tpls" role="radiogroup" aria-label="Template">
                {lib.templates.map((t) => <label key={t.id}><input type="radio" name="pl3-tpl" checked={start.template === t.id} onChange={() => setStart({ template: t.id })} /><span><b>{t.name}</b><em>{t.sells ? [t.role, offerWords(t)].filter(Boolean).join(" · ") || `Saved ${day(t.at)}` : `${t.blocks.length} blocks · saved ${day(t.at)}`}</em></span></label>)}
              </div>
            ) : null}
            <DealPicker text="" company={company} setCompany={setCompany} deal={deal} setDeal={setDeal} />
            <label className="pb-site"><span>Their website, for their colours</span><input className="p3-input" value={site} onChange={(e) => setSite(e.target.value)} placeholder="northwind.com" inputMode="url" /></label>
            <div className="ps-two"><button type="button" className="ps-btn" onClick={() => setStart(null)}>Cancel</button><button type="button" className="ps-btn solid" disabled={busy || (!deal && !company.trim())} onClick={() => void blank()}>{busy ? "Making it…" : "Create the page"}</button></div>
          </div>
        </div>
      ) : null}
      {sure ? (
        <div className="ps-modal" role="alertdialog" aria-modal="true" aria-labelledby="pl3-sure-h">
          <div className="ps-sheet left">
            <h2 id="pl3-sure-h">Delete {sure.title}?</h2>
            <p>It is deleted for good. This can't be undone.</p>
            <div className="ps-two"><button type="button" className="ps-btn" onClick={() => setSure(null)}>Cancel</button><button type="button" className="ps-btn solid" autoFocus onClick={() => (void act("delete", sure), setSure(null))}>Delete</button></div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
