"use client";

/**
 * The editor shell. Top bar: back, the page's title (typed in place), its value with a status dot
 * (the value is the server's, never worked out here), Save as template, Preview as the client, the
 * ready check, Share, Activity (Deal desk: what the client did on the shared page), and the page's "..." menu. Left: the collapsible panel (Library, Merlin). The
 * rest is the page itself (Canvas), edited in place.
 */
import { useEffect, useRef, useState } from "react";
import { useLayer } from "../../../ui/layer";
import { useToast } from "../../../ui/shared";
import type { View3, Patch3 } from "@/lib/proposals/p3/server";
import { defaultPick, type MoneyPick } from "@/lib/proposals/p3/money";
import type { P3Block, P3Library } from "@/lib/proposals/p3/types";
import { api, open3, dotOf, toEvidence, usd, type Res } from "../api";
import { Ic } from "../icons";
import { AcceptButton, BuyerPage } from "../../../sign/Client3";
import { Canvas, PRESETS, type Tile } from "./Canvas";
import { FeeSummary, SignerForm, SiteForm } from "./Fees";
import { Look3, LookSoon } from "./Look";
import { Panel, type LibFilter } from "../library/Library";
import { SharePanel } from "../share/Share";
import { ActivityPanel } from "./Activity";
import { Questions } from "./Questions";
import { approveDraft, cancelSend, watchSent } from "../../send/sendStore";
import { UNDO_MS, WORDS } from "@/lib/send/types";

/** Google's permission to send isn't given yet: said before the member goes to Google. */
const GMAIL_CONNECT = "Connect Gmail to send this from your own address.";

export function Editor({ v, setV, onBack, onGone }: { v: View3; setV: (v: View3) => void; onBack: () => void; onGone: (next?: View3) => void }) {
  const toast = useToast();
  const x = v.p3;
  const id = v.proposal.id;
  const locked = !!x.accepted || v.state === "live";
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [present, setPresent] = useState(false);
  const [share, setShare] = useState(false);
  const [panel, setPanel] = useState(() => typeof window === "undefined" || window.innerWidth > 900);
  const [tab, setTab] = useState<"library" | "merlin">("library");
  const [filter, setFilter] = useState<LibFilter>("all");
  const [details, setDetails] = useState(false);
  const [activity, setActivity] = useState(false);
  const shared = v.state !== "draft" || v.views > 0;
  // A page just made from a template opens on its questions. After that they wait behind one tap.
  const asks = locked ? 0 : (v.blanks ?? []).filter((q) => q.say === undefined).length;
  const [questions, setQuestions] = useState<{ first: number | null } | null>(() => (asks && x.log.length <= 1 ? { first: null } : null));
  const editPricing = () => {
    const b = v.p3.blocks.find((q) => q.kind === "investment");
    setDetails(false), setPreview(false);
    if (b) setSel(b.id), window.setTimeout(() => document.getElementById(`b-${b.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };
  const [more, setMore] = useState(false);
  const [readyOpen, setReadyOpen] = useState(false);
  const [gone, setGone] = useState<P3Block | null>(null);
  const [tplName, setTplName] = useState<string | null>(null);
  const [sure, setSure] = useState<{ title: string; body: string; yes: string; run: () => void } | null>(null);
  const [pick, setPick] = useState<MoneyPick>(() => defaultPick(v.p3.money));
  const [lib, setLib] = useState<P3Library>({ blocks: [], templates: [] });
  useEffect(() => void api<P3Library>({ op: "library" }).then((r) => !r.error && setLib(r)), []);
  // The editor's menus and dialogs, on the one overlay system (app/ui/layer.tsx): Escape closes the one on top and
  // nothing else, so Escape never leaves the editor (UX-16). Focus goes in when one opens and back to its button after.
  const topRef = useRef<HTMLDivElement>(null);
  const presentRef = useRef<HTMLDivElement>(null);
  const tplRef = useRef<HTMLDivElement>(null);
  const sureRef = useRef<HTMLDivElement>(null);
  useLayer(topRef, { on: more || readyOpen, id: more ? "more" : "ready", onEscape: () => (setMore(false), setReadyOpen(false)), tab: "free" });
  useLayer(presentRef, { back: false, on: present, onEscape: () => setPresent(false), tab: "trap" });
  useLayer(tplRef, { back: false, on: tplName !== null, onEscape: () => setTplName(null), tab: "trap", first: (root) => root.querySelector<HTMLElement>("input") });
  useLayer(sureRef, { back: false, on: !!sure, onEscape: () => setSure(null), tab: "trap", first: (root) => root.querySelector<HTMLElement>(".ps-btn.solid") });
  useEffect(() => {
    if (!more && !readyOpen) return;
    const off = (e: MouseEvent) => !(e.target as HTMLElement).closest(".pe-topmenu, .pe-top") && (setMore(false), setReadyOpen(false));
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [more, readyOpen]);

  const take = (r: Res<View3>, ok?: string) => {
    setBusy(null);
    if (r.error) return setErr(r.error), false;
    setErr(null), setV(r);
    if (ok) toast(ok);
    return true;
  };
  const patch = async (p: Patch3, ok?: string) => take(await api({ op: "patch", id, rev: v.proposal.rev, ...p }), ok);
  const mark = async (state: string, ok?: string) => take(await api({ op: "mark", id, state }), ok);
  const live = async () => {
    setBusy("Making the link");
    const r = await api({ op: "publish", id, rev: v.proposal.rev, look: v.brand?.mark });
    if (take(r, "Live. The link is ready to copy.")) return true;
    // Refused because their look came in meanwhile: the page is shown as it is now, with the reason beside it.
    const now = v.brand ? await open3(id) : null;
    if (now && !now.error && now.brand?.mark !== v.brand?.mark) setV(now);
    return false;
  };
  const block = x.blocks.find((b) => b.id === sel) ?? null;
  const hard = v.ready.filter((r) => !r.soft);
  const soft = v.ready.filter((r) => r.soft);
  const after = () => sel ?? x.blocks[Math.max(0, x.blocks.findIndex((b) => b.kind === "investment") - 1)]?.id ?? x.blocks[0]?.id;
  const insert = async (t: Tile, at = after()) => {
    if (locked) return;
    if (t.t === "story") {
      const ids = x.proof.map((p) => p.id);
      if (ids.includes(t.id)) return void patch({ proof: ids.filter((q) => q !== t.id) }, "Case study removed.");
      if (ids.length >= 3) return setErr("A page holds three case studies. Remove one first.");
      return void patch({ proof: [...ids, t.id] }, "Case study added.");
    }
    if (t.t === "saved") return void take(await api({ op: "insertSaved", id, rev: v.proposal.rev, saved: t.id, after: at }), "Added from your library.");
    const p = PRESETS[t.preset];
    const r = await api({ op: "patch", id, rev: v.proposal.rev, addBlock: { title: p.title, layout: p.layout, after: at } });
    if (take(r)) {
      const nb = r.p3.blocks[r.p3.blocks.findIndex((q) => q.id === at) + 1];
      if (nb) (setSel(nb.id), window.setTimeout(() => document.getElementById(`b-${nb.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 60));
    }
  };
  const saveBlock = async (bid: string) => {
    const r = await api<P3Library>({ op: "saveBlock", id, block: bid });
    if (r.error) return setErr(r.error);
    setLib(r), toast("Saved to your library."), setTab("library"), setFilter("saved"), setPanel(true);
  };
  const askMerlin = (bid: string) => (setSel(bid), setTab("merlin"), setPanel(true), window.setTimeout(() => document.getElementById("p3-ask")?.focus(), 80));
  const fix = (at: string) => {
    setReadyOpen(false), setShare(false);
    if (at.startsWith("blank:")) return setQuestions({ first: Number(at.slice(6)) });
    if (at.startsWith("same:")) return void patch({ dollars: at.slice(5) }, "Price kept in dollars.");
    if (x.blocks.some((b) => b.id === at)) return setSel(at), document.getElementById(`b-${at}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (at === "proof") return v.bank.length ? (setTab("library"), setFilter("stories"), setPanel(true)) : toEvidence(id);
    setDetails(true);
    if (at === "look") window.setTimeout(() => document.getElementById("p3-look")?.scrollIntoView({ block: "start" }), 60);
  };
  const copy = async () => {
    if (!v.link) return;
    await navigator.clipboard?.writeText(v.link).catch(() => null);
    toast("Link copied.");
  };
  /** "Send from your Gmail": the member's tap, through the outbox (lib/send) with the app's header. Google's permission first when it isn't given yet. */
  const gmail = async () => {
    if (!v.link || !v.proposal.signer?.email) return;
    const first = v.proposal.signer.name.split(" ")[0] || "there";
    const r = await approveDraft({ key: `p3:${id}:${v.proposal.version}`, to: v.proposal.signer.email, toName: v.proposal.signer.name, subject: v.proposal.title, body: `Hi ${first},\n\nHere is the proposal we talked about:\n${v.link}\n\n${v.me.name}`, kind: "other" });
    if (!r.ok) return setErr(r.error);
    if (r.grant) {
      toast(GMAIL_CONNECT);
      return void window.location.assign(`${r.grant}&back=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    }
    if (r.again) return toast(r.item.status === "sent" ? "You sent this already. It's in your Gmail Sent folder." : "It's going out already.");
    const it = r.item;
    toast(WORDS.queued(first), false, { action: { label: WORDS.undo, onClick: () => void cancelSend(it.id).then((c) => toast(c.ok ? c.message : c.error, !c.ok)) }, ms: it.sendAt ? Math.max(3000, Date.parse(it.sendAt) - Date.now()) : UNDO_MS });
    watchSent(it.id, it.sendAt);
  };
  const whole = async (op: "duplicate" | "archive" | "delete") => {
    setBusy(op === "duplicate" ? "Duplicating" : op === "archive" ? "Archiving" : "Deleting");
    const r = await api<View3 & { deleted?: boolean }>({ op, id, ...(op === "archive" ? { on: !v.archived } : {}) });
    setBusy(null);
    if (r.error) return setErr(r.error);
    if (op === "duplicate") return toast("Duplicated. This is the copy."), onGone(r);
    if (op === "delete") return toast("Deleted."), onGone();
    setV(r), toast(r.archived ? "Archived. It is under Archived in your list." : "Back in your list.");
  };
  const saveTemplate = async () => {
    const r = await api<P3Library>({ op: "saveTemplate", id, name: tplName });
    if (r.error) return setErr(r.error);
    setLib(r), setTplName(null), toast("Saved as a template. Start from it under Create new.");
  };
  const state = dotOf(v.state);
  /** The client's own page (the component the live link renders), for Preview, Present and a page that is live or accepted. Accepting only works on the live link. */
  const buyer = (cls: string) => (
    <BuyerPage className={cls} c={v.preview} title={v.proposal.title} prepared={v.proposal.updatedAt} openUntil={v.expiresAt} pick={pick} onPick={setPick} open={!x.accepted}
      onAccept={() => document.querySelector(`.${cls} [data-kind="accept"]`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
      accept={<><AcceptButton people={[v.proposal.signer?.name ?? "", ...(v.preview.accept?.also ?? [])]} disabled /><p className="pe-accept-note">{x.accepted ? "Accepted. The signed record is in Contracts." : `On the live link, ${v.proposal.signer?.name || "the client"} fills in a short form here, confirms a code sent to their email and signs with their typed name.`}</p></>} />
  );
  const canvas = (edit: boolean) => !edit ? buyer("c3-embed") : (
    <Canvas v={v} pick={pick} setPick={setPick} edit={edit} sel={sel} setSel={setSel} patch={(p, ok) => void patch(p, ok)} saved={lib.blocks} onAsk={askMerlin} onDetails={() => setDetails(true)} onLibrary={(f) => (setTab("library"), setFilter(f), setPanel(true))} onInsert={(t, at) => void insert(t, at)} onSaveBlock={(b) => void saveBlock(b)}
      onAskNew={async (at) => { const r = await api({ op: "patch", id, rev: v.proposal.rev, addBlock: { title: "New section", after: at } }); if (take(r)) { const nb = r.p3.blocks[r.p3.blocks.findIndex((q) => q.id === at) + 1]; if (nb) askMerlin(nb.id); } }}
      onDelete={(b) => (setGone(b), void patch({ removeBlock: b.id }))} />
  );
  return (
    <div className="pe-full">
      <LookSoon v={v} setV={setV} />
      <header className="pe-top">
        <button type="button" className="pe-icon" aria-label="Back to Proposals" onClick={onBack}><Ic n="back" s={20} /></button>
        <label className="pe-pagename"><input aria-label="Page title" key={v.proposal.title} defaultValue={v.proposal.title} disabled={locked} onBlur={(e) => e.target.value.trim() && e.target.value !== v.proposal.title && void patch({ title: e.target.value })} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} /><Ic n="pencil" s={14} /></label>
        <span className="pe-top-r">
          {busy ? <span className="pe-busy" aria-live="polite">{busy}…</span> : null}
          {/* The page's value: the server's money result (View3.value). Never added up in the app. */}
          <span className="pe-value" title={`${v.stateSay}. ${v.value.amount === null ? "No fee is set yet" : `Total scheduled fees ${v.value.words}`}`}><i className={`pe-dot ${state}`} />{v.value.amount === null ? "To confirm" : usd(v.value.amount)}<em>{v.stateSay}</em></span>
          <button type="button" className="pe-ghost pe-hide-s" disabled={x.stage !== "page"} onClick={() => setTplName("")}><Ic n="tpl" /> Save as template</button>
          <button type="button" className={`pe-icon${preview ? " on" : ""}`} aria-pressed={preview} aria-label="Preview as the client" title="Preview as the client (never counted as a view)" onClick={() => setPreview(!preview)}><Ic n="eye" s={19} /></button>
          {!locked && v.ready.length ? <button type="button" className={`pe-count${hard.length ? "" : " clear"}`} aria-expanded={readyOpen} aria-label={hard.length ? `Ready check: ${hard.length} to settle` : "Ready check: clear"} title="Ready check" onClick={() => (setReadyOpen(!readyOpen), setMore(false))}>{hard.length || <Ic n="check" s={14} />}</button> : null}
          {shared ? <button type="button" className={`pe-icon${activity ? " on" : ""}`} aria-pressed={activity} aria-label="Activity" title="Activity: what the client did on the page" onClick={() => (setActivity(!activity), setDetails(false), setShare(false))}><Ic n="pulse" s={19} /></button> : null}
          <button type="button" className="pe-sharebtn" aria-expanded={share} onClick={() => setShare(!share)}>Share</button>
          <button type="button" className="pe-icon" aria-label="Page options" aria-expanded={more} onClick={() => (setMore(!more), setReadyOpen(false))}><Ic n="vdots" s={20} /></button>
        </span>
        {readyOpen ? (
          <div ref={topRef} className="pe-topmenu pe-ready" role="dialog" aria-label="Ready check">
            <p><b>{hard.length ? `${hard.length} to settle before you share` : "Ready to share"}</b></p>
            {[...hard, ...soft].map((r) => <button key={r.id} type="button" onClick={() => fix(r.at)}><b>{r.label}</b><span>{r.soft ? "Optional" : "Needed before Share"}</span></button>)}
          </div>
        ) : null}
        {more ? (
          <div ref={topRef} className="pe-topmenu" role="menu" onClick={() => setMore(false)}>
            <button type="button" role="menuitem" onClick={() => (setPick(defaultPick(x.money)), setPresent(true))}><Ic n="eye" /> Present</button>
            <button type="button" role="menuitem" onClick={() => setDetails(true)}><Ic n="pencil" /> Signer, dates and look</button>
            <button type="button" role="menuitem" onClick={() => void whole("duplicate")}><Ic n="copy" /> Duplicate</button>
            <button type="button" role="menuitem" disabled={x.stage !== "page"} onClick={() => setTplName("")}><Ic n="tpl" /> Save as template</button>
            <button type="button" role="menuitem" onClick={() => void whole("archive")}><Ic n="box" /> {v.archived ? "Take out of the archive" : "Archive"}</button>
            {v.state !== "draft" && !x.accepted ? <button type="button" role="menuitem" onClick={() => void mark("draft", v.state === "live" ? "Back to draft. The old link no longer works." : "Back to draft.")}><Ic n="back" /> Move back to draft</button> : null}
            {x.accepted ? null : <button type="button" role="menuitem" onClick={() => setSure({ title: "Mark it accepted?", body: "Use this when they agreed off Merlin. The link closes, the accepted version is fixed, and the pipeline moves to Won.", yes: "Mark accepted", run: () => void mark("accepted") })}><Ic n="check" /> Mark accepted</button>}
            {x.accepted || v.state === "declined" ? null : <button type="button" role="menuitem" onClick={() => setSure({ title: "Mark it declined?", body: "The link closes and the pipeline moves to Lost. You can move it back to draft later.", yes: "Mark declined", run: () => void mark("declined") })}><Ic n="x" /> Mark declined</button>}
            <hr />
            <button type="button" role="menuitem" className="danger" disabled={locked} title={locked ? "A live or accepted page can't be deleted" : undefined} onClick={() => setSure({ title: "Delete this page?", body: "It is deleted for good. This can't be undone.", yes: "Delete page", run: () => void whole("delete") })}><Ic n="trash" /> Delete page</button>
          </div>
        ) : null}
        {share ? <SharePanel v={v} busy={!!busy} onClose={() => setShare(false)} onLive={live} onMark={(s) => (s === "draft" ? void mark("draft", "Back to draft.") : setSure(s === "accepted" ? { title: "Mark it accepted?", body: "Use this when they agreed off Merlin. The link closes, the accepted version is fixed, and the pipeline moves to Won.", yes: "Mark accepted", run: () => void mark("accepted") } : { title: "Mark it declined?", body: "The link closes and the pipeline moves to Lost. You can move it back to draft later.", yes: "Mark declined", run: () => void mark("declined") }))} onDays={(n) => void patch({ linkDays: n })} onFix={fix} onCopy={() => void copy()} onGmail={() => void gmail()} onTitle={(t) => void patch({ title: t })} /> : null}
      </header>
      {err ? <p className="pe-toast err" role="alert">{err} <button type="button" onClick={() => setErr(null)}>Dismiss</button></p> : null}
      {gone ? <p className="pe-toast" role="status">{gone.title} deleted. <button type="button" onClick={() => (void patch({ addBlock: { title: gone.title, heading: gone.heading, body: gone.body, layout: gone.layout, style: gone.style, ...(x.tpl ? { like: gone.id } : {}) } }), setGone(null))}>Undo</button><button type="button" onClick={() => setGone(null)}>Dismiss</button></p> : null}
      <div className="pe-work">
        {preview ? null : (
          <aside className={`pe-panel${panel ? " open" : ""}`} aria-label="Library and Merlin">
            {panel ? <Panel v={v} tab={tab} setTab={setTab} filter={filter} setFilter={setFilter} saved={lib.blocks} block={block} locked={locked} busy={!!busy} onInsert={(t) => void insert(t)} onDropSaved={async (sid) => { const r = await api<P3Library>({ op: "dropSaved", saved: sid }); if (!r.error) setLib(r); }} onAsk={async (bid, ins) => (setBusy("Merlin is rewriting it"), take(await api({ op: "ask", id, rev: v.proposal.rev, block: bid, instruction: ins })))} patch={(p, ok) => void patch(p, ok)} /> : null}
            <button type="button" className="pe-collapse" aria-label={panel ? "Close the panel" : "Open the library"} aria-expanded={panel} onClick={() => setPanel(!panel)}><Ic n={panel ? "back" : "chev"} s={14} /></button>
          </aside>
        )}
        <main className="pe-stage">
          {asks && !preview ? <p className="pe-banner gold" data-asks><b>{asks === 1 ? "1 question to answer" : `${asks} questions to answer`}</b> <button type="button" onClick={() => setQuestions({ first: null })}>{asks === 1 ? "Answer it" : "Answer them"}</button></p> : v.blanks?.length && !locked && !preview ? <p className="pe-banner live" data-asks>Every blank is filled in <button type="button" onClick={() => setQuestions({ first: null })}>Change an answer</button></p> : x.by === "manual" && !locked && !preview && hard.length ? <p className="pe-banner gold">{/^Started /.test(x.manualWhy ?? "") ? "" : `${x.manualWhy ?? ""} `}Fill in every section before you share this page.</p> : null}
          {preview ? <p className="pe-banner">Preview as the client. This is what {v.proposal.signer?.name || "they"} will see. It is not the live link and is not counted as a view. <button type="button" onClick={() => setPreview(false)}>Back to editing</button></p> : v.state === "live" ? <p className="pe-banner live">Live. Your own visits and previews are not counted. Move it back to draft (in the page menu) to change it.</p> : null}
          {canvas(!locked && !preview)}
        </main>
      </div>
      {activity && !details ? <ActivityPanel id={id} onClose={() => setActivity(false)} /> : null}
      {details ? (
        <aside className="pe-details" aria-label="Signer, dates and look">
          <div className="pe-details-head"><b>Signer, dates and look</b><button type="button" className="pe-icon" aria-label="Close" onClick={() => setDetails(false)}><Ic n="x" s={18} /></button></div>
          <div className="pe-details-in">
            <section className="p3-card m-tabbed"><p className="m-eyebrow tab">Pricing, as the client reads it</p><FeeSummary money={x.money} />{locked ? null : <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={editPricing}>Edit pricing on the page</button>}<p className="p3-note">Added up by Merlin from your numbers.</p></section>
            <section className="p3-card m-tabbed p3-signer"><p className="m-eyebrow tab">Who signs, and when it starts</p><SignerForm v={v} locked={locked} onSave={(p) => void patch(p, "Saved.")} /></section>
            {v.brand ? <section id="p3-look" className="p3-card m-tabbed"><p className="m-eyebrow tab">Look</p><Look3 v={v} take={take} /></section> : <section className="p3-card m-tabbed p3-brand">
              <p className="m-eyebrow tab">Their look</p>
              <div className="p3-swatches">{[v.preview.brand.cover, v.preview.brand.accent, v.preview.brand.ink, v.preview.brand.paper].map((c, i) => <i key={i} style={{ background: c }} title={c} />)}</div>
              <p className="p3-note">{x.brand?.source === "site" ? `Read from ${x.brand.domain} (${x.brand.from.join(", ")}), contrast-checked.` : "Merlin's neutral look. Add their website to use their colors and logo."}</p>
              {locked ? null : <SiteForm site={x.site ?? ""} onSave={(s) => (setBusy("Reading their site"), void patch({ site: s }))} />}
            </section>}
          </div>
        </aside>
      ) : null}
      {present ? (
        <div ref={presentRef} className="pe-present" role="dialog" aria-modal="true" aria-label="Present">
          <div className="pe-present-bar"><span>Presenting. Picks made here are for the meeting only and are not saved or counted.</span><button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => setPresent(false)}>End</button></div>
          {buyer("c3-present")}
        </div>
      ) : null}
      {tplName !== null ? (
        <div ref={tplRef} className="ps-modal" role="dialog" aria-modal="true" aria-labelledby="pe-tpl-h">
          <div className="ps-sheet left">
            <h2 id="pe-tpl-h">Save as template</h2>
            <p>A template keeps this page's structure: its blocks, layouts and looks. It never keeps the client's name, your words to them, fees or dates.</p>
            <input className="p3-input" autoFocus value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="A name, like Fractional CRO retainer" aria-label="Template name" onKeyDown={(e) => e.key === "Enter" && tplName.trim() && void saveTemplate()} />
            <div className="ps-two"><button type="button" className="ps-btn" onClick={() => setTplName(null)}>Cancel</button><button type="button" className="ps-btn solid" disabled={!tplName.trim()} onClick={() => void saveTemplate()}>Save template</button></div>
          </div>
        </div>
      ) : null}
      {questions && !locked ? (
        <Questions v={v} first={questions.first} onClose={() => setQuestions(null)} send={async (a) => {
          const r = await api({ op: "patch", id, rev: v.proposal.rev, blanks: a });
          if (r.error) return r.error;
          return take(r), null;
        }} />
      ) : null}
      {sure ? (
        <div ref={sureRef} className="ps-modal" role="alertdialog" aria-modal="true" aria-labelledby="pe-sure-h">
          <div className="ps-sheet left">
            <h2 id="pe-sure-h">{sure.title}</h2>
            <p>{sure.body}</p>
            <div className="ps-two"><button type="button" className="ps-btn" onClick={() => setSure(null)}>Cancel</button><button type="button" className="ps-btn solid" autoFocus onClick={() => (sure.run(), setSure(null))}>{sure.yes}</button></div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
