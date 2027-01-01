"use client";

/**
 * The builder: full screen, two steps.
 *
 *   Start     one box for the call, notes or five bullets (paste, drop a file, pick a Granola call when
 *             connected), and the pipeline deal it is for.
 *   Outline   left, the chat: what the member gave, Merlin's short reply with what it assumed, the
 *             ticked change log, and a box to correct it. Right, the page outline: a title card, then
 *             numbered section cards; the fee rows and the Evidence Bank picks are cards too.
 *
 * "Build the page" turns the outline into the page. The call's text stays in this tab and is never stored.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { notTyped, useFormEnd, useKept } from "../../../ui/keepForm";
import type { ProposalsView } from "@/lib/proposals/types";
import type { Deal3, View3, Patch3 } from "@/lib/proposals/p3/server";
import { defaultPick, type MoneyPick } from "@/lib/proposals/p3/money";
import { api, live, toEvidence, usd, when, type Res } from "../api";
import { Ic } from "../icons";
import { MerlinOk } from "../MerlinOk";
import { FeeSummary, SignerForm } from "../editor/Fees";
import { QuoteBlock } from "../quote/QuoteBlock";
import { ASKED } from "@/lib/policy/yeses";

interface GCall { noteId: string; when: string; title?: string; with: { name?: string; email?: string }[] }
type Kind = "call" | "bullets" | "file" | "granola";

/** The pipeline deal picker: the member's deals, the best match for what was pasted, or a new company typed. */
export function DealPicker({ text, company, setCompany, deal, setDeal }: { text: string; company: string; setCompany: (s: string) => void; deal: string | null; setDeal: (d: string | null) => void }) {
  const [deals, setDeals] = useState<Deal3[]>([]);
  const [match, setMatch] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  /** A Won deal picked: asked first, "This deal is Won. Start a renewal proposal?". */
  const [renew, setRenew] = useState<Deal3 | null>(null);
  const [renewal, setRenewal] = useState(false);
  const seen = useRef("");
  const pick = (d: Deal3) => (d.won ? (setRenew(d), setOpen(false)) : (setDeal(d.companyId), setCompany(d.name), setOpen(false), setRenewal(false)));
  useEffect(() => {
    const t = text.trim().length >= 80 ? text : "";
    if (seen.current === `1${t}`) return;
    seen.current = `1${t}`;
    void api<{ deals: Deal3[]; best: string | null; why: string | null }>({ op: "deals", text: t }).then((r) => {
      if (r.error) return;
      setDeals(r.deals);
      const b = r.best ? r.deals.find((d) => d.companyId === r.best) : null;
      // A Won deal is never picked silently: a proposal there is a renewal, and the member says so.
      if (b && !b.won && !deal && !company) (notTyped(b.companyId, b.name), setDeal(b.companyId), setCompany(b.name), setMatch(`Merlin's suggestion: ${r.why}.`));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  const shown = deals.filter((d) => !company.trim() || deal === d.companyId || `${d.name} ${d.who}`.toLowerCase().includes(company.trim().toLowerCase())).slice(0, 8);
  return (
    <div className="pb-deal">
      <label htmlFor="pb-co">Deal or company</label>
      <input id="pb-co" className="p3-input" role="combobox" aria-expanded={open && !!shown.length} onKeyDown={(e) => e.key === "Escape" && setOpen(false)} aria-controls="pb-deals" autoComplete="off" value={company} onFocus={() => setOpen(true)} onBlur={() => window.setTimeout(() => setOpen(false), 150)} onChange={(e) => (setCompany(e.target.value), setDeal(null), setMatch(null), setOpen(true))} placeholder="Search your pipeline, or type a new company" />
      {open && shown.length ? (
        <ul id="pb-deals" className="pb-deals" role="listbox">
          {shown.map((d) => (
            <li key={d.companyId} role="option" aria-selected={deal === d.companyId}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(d)}>
                <b>{d.name}</b>
                <span>{[d.won ? "Won. A proposal here is a renewal" : d.stage ? `In your pipeline: ${d.stage}` : "From an earlier proposal", d.who].filter(Boolean).join(" · ")}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {renew ? (
        <div className="pb-renew" role="alertdialog" aria-labelledby="pb-renew-q">
          <p id="pb-renew-q">This deal is Won. Start a renewal proposal?</p>
          <p className="pb-hint">It is attached to your won deal at {renew.name}, which stays Won.</p>
          <div className="pb-renew-acts">
            <button type="button" className="m-btn m-btn-primary m-btn-sm" onClick={() => (setDeal(renew.companyId), setCompany(renew.name), setRenewal(true), setRenew(null))}>
              Yes, a renewal
            </button>
            <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => setRenew(null)}>
              No
            </button>
          </div>
        </div>
      ) : null}
      <p className="pb-hint">{deal && renewal ? `A renewal for your won deal at ${company}. It stays Won.` : deal ? `Linked to your pipeline deal. ${match ?? ""}` : company.trim() ? "A new company. Your pipeline moves when they accept." : "Pick the deal this is for, or type a new company."}</p>
    </div>
  );
}

/** The wait while Merlin writes: one line saying what it is doing, and a small stack of cards drawn in the page's own colours. */
export function Generating({ label, title, cover = "var(--m-forest)", on = "#f7f3ec" }: { label: string; title: string; cover?: string; on?: string }) {
  return (
    <div className="pb-gen" role="status" aria-live="polite">
      <p className="pb-gen-pill"><Ic n="clock" s={15} /> {label}…</p>
      <div className="pb-gen-stack" aria-hidden>
        <div className="pb-gen-card l"><i /><b>Fees added up by code</b></div>
        <div className="pb-gen-card r"><i /><b>Nothing is sent to anyone</b></div>
        <div className="pb-gen-card c">
          <span className="pb-gen-cover" style={{ background: cover, color: on }}>{title}</span>
          <b>Written from your call, in their colours</b>
        </div>
      </div>
    </div>
  );
}

export function BuilderStart({ list, onOpen, onClose }: { list: ProposalsView; onOpen: (v: View3, text: string, said: string) => void; onClose: () => void }) {
  // The call is read once and never kept, here neither.
  const [text, setText] = useState("");
  useFormEnd("call");
  const [kind, setKind] = useState<Kind>("call");
  const [label, setLabel] = useState("");
  const [company, setCompany] = useKept("call", "company", "");
  const [deal, setDeal] = useKept<string | null>("call", "deal", null, (x) => typeof x === "string");
  const [site, setSite] = useKept("call", "site", "");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [calls, setCalls] = useState<GCall[] | null>(null);
  const [hint, setHint] = useState<{ signer?: string; fees: string[] } | null>(null);
  const [peeked, setPeeked] = useState("");
  const file = useRef<HTMLInputElement | null>(null);
  const box = useRef<HTMLTextAreaElement | null>(null);
  // Shown until they said yes, and again once it was taken back somewhere else since this page opened (428).
  const [asked, setAsked] = useState(!list.aiAgreed);
  const needOk = list.ai === "on" && asked;
  const first = list.me.name.split(" ")[0];
  // Granola only when the member connected it: never assumed.
  useEffect(() => {
    let on = true;
    void fetch("/api/integrations/granola/status").then((r) => (r.ok ? r.json() : null)).then((s) => (s?.connected ? fetch("/api/integrations/granola/calls?recent=1").then((r) => (r.ok ? r.json() : null)) : null)).then((c) => on && c?.calls && setCalls(c.calls.slice(0, 3))).catch(() => null);
    return () => void (on = false);
  }, []);
  const peek = useCallback(async (t: string) => {
    if (t.trim().length < 80) return setHint(null);
    setPeeked(t);
    const r = await api<{ signer: { name?: string; email?: string }; site: string | null; fees: string[] }>({ op: "peek", text: t });
    if (r.error) return;
    setHint({ signer: r.signer.name ? `${r.signer.name}${r.signer.email ? `, ${r.signer.email}` : ""}` : undefined, fees: r.fees });
    notTyped(r.site);
    if (r.site) setSite((s) => s || r.site!);
  }, []);
  const take = async (f: File) => {
    setErr(null);
    setBusy(`Reading ${f.name}`);
    const r = await fetch(`/api/proposals3?name=${encodeURIComponent(f.name)}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: f }).then(async (x) => ({ ok: x.ok, j: await x.json().catch(() => ({})) })).catch(() => ({ ok: false, j: { error: "Merlin couldn't be reached. Check your connection and try again." } }));
    setBusy(null);
    if (!r.ok) return setErr(r.j.error || "Merlin couldn't read that file.");
    setText(r.j.text), setKind("file"), setLabel(r.j.label), void peek(r.j.text);
  };
  const pickCall = async (c: GCall) => {
    setBusy("Getting the call from Granola");
    const r = await fetch(`/api/integrations/granola/transcript?note=${encodeURIComponent(c.noteId)}`).then(async (x) => ({ ok: x.ok, j: await x.json().catch(() => ({})) })).catch(() => ({ ok: false, j: {} as { error?: string; text?: string } }));
    setBusy(null);
    if (!r.ok || !r.j.text) return setErr(r.j.error || "Granola didn't send that call. Paste it instead.");
    setText(r.j.text), setKind("granola"), setLabel(c.title || "Granola call"), void peek(r.j.text);
  };
  const go = async (manual = false) => {
    setErr(null);
    setBusy("Reading what you dropped");
    const r = await live({ op: "start3", text, kind, label, ...(deal ? { companyId: deal } : { companyName: company }), site, ...(needOk && agree ? { agree: ASKED.drafts } : {}), ...(manual ? { manual: true } : {}) }, setBusy);
    setBusy(null);
    if (r.status === 428) return setAsked(true), setAgree(false), setErr("Merlin asks once more. Tick the box, then try again.");
    if (r.error) return setErr(r.error);
    onOpen(r, text, kind === "file" ? `File: ${label}` : kind === "granola" ? `Granola call: ${label}` : text);
  };
  const ready = text.trim().length >= 20 && !(needOk && !agree) && !busy;
  if (busy && !/^Reading .*\.|Granola/.test(busy)) return <div className="pb-full"><Generating label={busy} title={company || "Your proposal"} /></div>;
  return (
    <div className="pb-full pb-start" onDragOver={(e) => (e.preventDefault(), setOver(true))} onDragLeave={() => setOver(false)} onDrop={(e) => (e.preventDefault(), setOver(false), e.dataTransfer.files[0] && void take(e.dataTransfer.files[0]))}>
      <button type="button" className="pb-x" aria-label="Close" onClick={onClose}><Ic n="x" s={20} /></button>
      <div className="pb-hello">
        <h1>Hello, {first}</h1>
        <p>What should the proposal say? Give Merlin the call, your notes, or five bullets.</p>
        <div className={`pb-box${over ? " over" : ""}`}>
          {label ? <p className="pb-file"><Ic n="doc" s={15} /> {label} <button type="button" aria-label="Remove it" onClick={() => (setLabel(""), setText(""), setKind("call"), setHint(null))}><Ic n="x" s={13} /></button></p> : null}
          <textarea ref={box} rows={kind === "bullets" ? 6 : 4} value={kind === "file" || kind === "granola" ? "" : text} readOnly={kind === "file" || kind === "granola"} onChange={(e) => setText(e.target.value)} onBlur={() => text !== peeked && void peek(text)} aria-label={kind === "bullets" ? "Five bullets" : "The call or your notes"} placeholder={kind === "file" || kind === "granola" ? `${text.split(/\s+/).length.toLocaleString("en-US")} words, ready to read.` : kind === "bullets" ? "- Who it's for\n- The problem\n- What you'd do\n- The fee and the term\n- When it starts" : "Paste the call or your notes, or drop a file here…"} />
          <button type="button" className="pb-send" aria-label={list.ai === "on" ? "Write the outline" : "Make the outline"} disabled={!ready} onClick={() => void go()}><Ic n="arrowUp" s={18} /></button>
        </div>
        <div className="pb-chips">
          <button type="button" className={kind === "call" ? "on" : ""} onClick={() => (setKind("call"), box.current?.focus())}>Paste a call or notes</button>
          <button type="button" onClick={() => file.current?.click()}>Choose a file</button>
          <button type="button" className={kind === "bullets" ? "on" : ""} onClick={() => (setKind("bullets"), setLabel(""), box.current?.focus())}>Five bullets</button>
          {calls?.map((c) => <button key={c.noteId} type="button" onClick={() => void pickCall(c)} title={when(c.when)}>Granola: {c.title || c.with.map((w) => w.name || w.email).filter(Boolean).join(", ") || "a call"}</button>)}
          <input ref={file} type="file" hidden accept=".txt,.vtt,.srt,.md,.docx,.pdf" onChange={(e) => e.target.files?.[0] && void take(e.target.files[0])} />
        </div>
        <div className="pb-for">
          <DealPicker text={peeked} company={company} setCompany={setCompany} deal={deal} setDeal={setDeal} />
          <label className="pb-site">
            <span>Their website, for their colours</span>
            <input className="p3-input" value={site} onChange={(e) => setSite(e.target.value)} placeholder="northwind.com" inputMode="url" />
          </label>
        </div>
        {hint && (hint.signer || hint.fees.length) ? (
          <p className="pb-hint pb-found">
            {hint.signer ? `Signer found: ${hint.signer}. ` : "The signer isn't named in this, so you'll add them. "}
            {hint.fees.length ? `Fees as said: ${hint.fees.slice(0, 3).join("; ")}.` : "No fee is stated, so it will be to confirm."}
          </p>
        ) : null}
        {needOk ? (
          <MerlinOk on={agree} set={setAgree} start />
        ) : null}
        {list.ai !== "on" ? <p className="pb-hint">{list.ai === "plan" ? "Drafting with Merlin is part of Ultra" : "Merlin is off for drafting today"}, so this will be a manual outline with the fees read from what you paste.</p> : null}
        {busy ? <p className="pb-hint" aria-live="polite">{busy}…</p> : null}
        {err ? <p className="p3-err" role="alert">{err}</p> : null}
        {list.ai === "on" ? <button type="button" className="pb-self" disabled={!!busy || text.trim().length < 20} onClick={() => void go(true)}>Outline it myself</button> : null}
        <p className="pb-small">Merlin writes a short outline first. You correct it, then it builds the page. Nothing is sent to anyone.</p>
      </div>
    </div>
  );
}

interface Turn { me: string; said: string; from: number }

export function BuilderOutline({ v, setV, callText, firstSaid, onClose }: { v: View3; setV: (v: View3) => void; callText: string; firstSaid: string; onClose: () => void }) {
  const x = v.p3;
  const id = v.proposal.id;
  const [busy, setBusy] = useState<string | null>(null);
  const [building, setBuilding] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [chat, setChat] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [fees, setFees] = useState(false);
  const [pick, setPick] = useState<MoneyPick>(() => defaultPick(v.p3.money));
  const [bank, setBank] = useState(false);
  const [signer, setSigner] = useState(false);
  const [call, setCall] = useState(callText);
  const [ok, setOk] = useState(false);
  /** A yes taken back somewhere else since this page opened: the server says so (428) and the box shows. */
  const [asked, setAsked] = useState(false);
  const needOk = v.ai === "consent" || asked;
  const yes = needOk && ok ? { agree: ASKED.drafts } : {};
  const end = useRef<HTMLDivElement | null>(null);
  useEffect(() => void end.current?.scrollIntoView({ block: "end" }), [x.log.length, turns.length]);
  const take = (r: Res<View3>) => {
    setBusy(null);
    if (r.status === 428) return setAsked(true), setOk(false), setErr("Merlin asks once more. Tick the box, then try again."), false;
    if (r.error) return setErr(r.error), false;
    setErr(null), setAsked(false), setV(r);
    return true;
  };
  const patch = async (p: Patch3) => take(await api({ op: "patch", id, rev: v.proposal.rev, ...p }));
  const send = async () => {
    const ins = chat.trim();
    if (!ins || busy) return;
    setBusy("Changing the outline");
    const from = x.log.length;
    const r = await api<View3 & { said: string }>({ op: "edit", id, rev: v.proposal.rev, instruction: ins, ...yes });
    if (take(r)) setTurns((t) => [...t, { me: ins, said: r.said, from }]), setChat("");
  };
  const build = async () => {
    setErr(null), setBuilding("Building the page");
    const r = await live({ op: "build3", id, rev: v.proposal.rev, text: call, ...yes }, setBuilding);
    setBuilding(null);
    take(r);
  };
  if (building) return <div className="pb-full"><Generating label={building} title={v.proposal.title} cover={v.preview.brand.cover} on={v.preview.brand.onCover} /></div>;

  const open = v.ready.filter((r) => !r.soft && r.at !== "build");
  // Merlin's first reply says what it assumed, from the outline itself (no AI call here).
  const assumed = x.by === "merlin"
    ? `I've written an outline for ${v.proposal.company.name || "your client"}. I assumed ${v.proposal.signer?.name ? `${v.proposal.signer.name} signs` : "the signer is still to confirm"}, ${x.money.rows.length ? `the fees are the ${x.money.rows.length} ${x.money.rows.length === 1 ? "row" : "rows"} said on the call` : "no fee was stated"}${x.start ? `, and the work starts ${x.start}` : ""}. Nothing here is invented: what the call didn't say is marked to confirm.`
    : `This is a manual outline. ${x.manualWhy ?? ""} The fees were read from what you gave; the sections are yours to write.`;
  const logs = (from: number, to: number) => (
    <ul className="pb-log">
      {x.log.slice(from, to).map((l, i) => <li key={i}><Ic n="check" s={14} /> <span>{l.text}</span></li>)}
    </ul>
  );
  const firstEnd = turns[0]?.from ?? x.log.length;
  const fixed = (k: string) => ["investment", "accept", "proof", "terms"].includes(k);
  let n = 0;
  return (
    <div className="pb-full pb-two">
      <aside className="pb-chat" aria-label="Chat with Merlin">
        <div className="pb-scroll">
          <p className="pb-bubble">{firstSaid ? (firstSaid.length > 520 ? `${firstSaid.slice(0, 520).trim()}…` : firstSaid) : `From ${x.src.from}.`}</p>
          <div className="pb-merlin"><span className="pb-mark" aria-hidden><Ic n="spark" s={14} /></span><p>{assumed}</p></div>
          {logs(0, firstEnd)}
          {turns.map((t, i) => (
            <div key={i}>
              <p className="pb-bubble">{t.me}</p>
              <div className="pb-merlin"><span className="pb-mark" aria-hidden><Ic n="spark" s={14} /></span><p>{t.said}</p></div>
              {logs(t.from, turns[i + 1]?.from ?? x.log.length)}
            </div>
          ))}
          {busy ? <p className="pb-hint" aria-live="polite">{busy}…</p> : null}
          {x.by === "merlin" && !callText ? (
            <div className="pb-again">
              <b>Paste the call again to build from all of it</b>
              <p>Merlin doesn't keep transcripts. Without it, the page is written from this outline and the quoted lines.</p>
              <textarea className="p3-input" rows={2} value={call} onChange={(e) => setCall(e.target.value)} aria-label="The call, pasted again" placeholder="Paste the transcript or your notes" />
            </div>
          ) : null}
          {needOk ? <MerlinOk on={ok} set={setOk} /> : null}
          {err ? <p className="p3-err" role="alert">{err}</p> : null}
          <div ref={end} />
        </div>
        {turns.length ? <div className="pb-ready"><Ic n="doc" s={22} /><b>Ready to edit?</b><button type="button" onClick={() => void build()}>Build the page</button></div> : null}
        <div className="pb-box pb-edit">
          <textarea rows={3} value={chat} onChange={(e) => setChat(e.target.value)} placeholder="Want to make edits? Tell me what to do here…" aria-label="What to change in the outline" onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), void send())} />
          <button type="button" className="pb-send" aria-label="Change the outline" disabled={!chat.trim() || !!busy} onClick={() => void send()}><Ic n="arrowUp" s={16} /></button>
        </div>
      </aside>
      <main className="pb-out">
        <div className="pb-out-top">
          <button type="button" className="pb-build" disabled={!!busy} onClick={() => void build()}><Ic n="spark" s={16} /> Build the page</button>
          <button type="button" className="pb-x in" aria-label="Close" onClick={onClose}><Ic n="x" s={20} /></button>
        </div>
        <div className="pb-out-in">
          <h1>Page outline</h1>
          <div className="pb-frame">
            <section className="pb-titlecard">
              <i className={`pb-by ${x.by}`}>{x.by === "merlin" ? "Drafted by Merlin" : "Manual outline"}</i>
              <h2 contentEditable suppressContentEditableWarning spellCheck onBlur={(e) => { const t = e.currentTarget.innerText.trim(); if (t && t !== v.proposal.title) void patch({ title: t }); }}>{v.proposal.title}</h2>
              <p>Prepared by <b>{v.me.name}</b></p>
              <p>Prepared for <b>{v.proposal.company.name || "your client"}</b>{v.proposal.signer?.name ? `, ${v.proposal.signer.name}` : ""}</p>
            </section>
            {x.outline.map((o) => (
              <section key={o.id} className="pb-sec">
                <span className="pb-num">{++n}</span>
                <div className="pb-card">
                  <h3>{o.title}</h3>
                  {o.kind === "investment" ? (
                    <>
                      {x.money.rows.length ? <FeeSummary money={x.money} /> : <ul><li>No fee was stated, so it is to confirm.</li></ul>}
                      <button type="button" className="pb-link" aria-expanded={fees} onClick={() => setFees(!fees)}>{fees ? "Close the pricing" : "Edit the pricing"}</button>
                      {fees ? <div className="pb-quote"><QuoteBlock money={x.money} role={x.role} locked={false} pick={pick} onPick={setPick} onSave={(m) => void patch({ money: m })} /></div> : <p className="pb-hint">Added up by Merlin from your numbers.</p>}
                    </>
                  ) : o.kind === "proof" ? (
                    <>
                      <div className="pb-cases">
                        {x.proof.map((c) => (
                          <div key={c.id} className="pb-case">
                            <b>{c.title}</b>
                            <span>{c.client}{c.named ? "" : " · client not named"}</span>
                            <em>Why: {c.why}</em>
                            <button type="button" className="pb-link" onClick={() => void patch({ proof: x.proof.filter((q) => q.id !== c.id).map((q) => q.id) })}>Remove</button>
                          </div>
                        ))}
                      </div>
                      {v.bank.some((b) => !x.proof.some((q) => q.id === b.id)) ? <button type="button" className="pb-link" aria-expanded={bank} onClick={() => setBank(!bank)}>{bank ? "Close your Evidence Bank" : "Swap or add from your Evidence Bank"}</button> : null}
                      {bank ? (
                        <div className="pb-cases">
                          {v.bank.filter((b) => !x.proof.some((q) => q.id === b.id)).map((b) => (
                            <button key={b.id} type="button" className="pb-case" disabled={x.proof.length >= 3} onClick={() => void patch({ proof: [...x.proof.map((q) => q.id), b.id] })}>
                              <b>{b.title}</b>
                              <span>{b.client}</span>
                              <em>{b.why}</em>
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </>
                  ) : (
                    <ul>
                      <li>{o.line || (o.kind === "accept" ? "A code to the signer's email, the consent, their typed name." : o.kind === "terms" ? "Your standing terms: the term and notice from the fee rows." : "Yours to write on the page.")}</li>
                    </ul>
                  )}
                </div>
                {fixed(o.kind) ? null : <button type="button" className="pb-rm" aria-label={`Remove ${o.title}`} onClick={() => void patch({ outline: x.outline.filter((q) => q.id !== o.id) })}><Ic n="x" s={14} /></button>}
              </section>
            ))}
            {!x.proof.length && !x.proofOff ? (
              <section className="pb-sec soft">
                <span className="pb-num">+</span>
                <div className="pb-card">
                  <h3>Proof</h3>
                  <ul><li>{v.bank.length ? "No case is in this proposal yet." : "No case study yet. Merlin never makes one up."}</li></ul>
                  {v.bank.length ? <button type="button" className="pb-link" onClick={() => void patch({ proof: [v.bank[0].id] })}>Add {v.bank[0].title}</button> : <button type="button" className="pb-link" onClick={() => toEvidence(id)}>Add one</button>}
                </div>
              </section>
            ) : null}
            <section className="pb-sec soft">
              <span className="pb-num"><Ic n="pencil" s={13} /></span>
              <div className="pb-card">
                <h3>Who signs, and when it starts</h3>
                <ul>
                  <li>{v.proposal.signer?.name || "Signer to confirm"}{v.proposal.signer?.email ? `, ${v.proposal.signer.email}` : ", email to confirm"}</li>
                  <li>Starts {x.start ?? "to confirm"}{x.daysAWeek ? `, ${x.daysAWeek}` : ""}</li>
                </ul>
                <button type="button" className="pb-link" aria-expanded={signer} onClick={() => setSigner(!signer)}>{signer ? "Close" : open.length ? `Settle ${open.length} before sharing` : "Change"}</button>
                {signer ? <SignerForm v={v} locked={false} onSave={(p) => void patch(p)} /> : null}
              </div>
            </section>
          </div>
          <p className="pb-used">What Merlin used: {x.src.used.join(" · ")}. No client or other member sees the transcript.</p>
        </div>
      </main>
    </div>
  );
}
