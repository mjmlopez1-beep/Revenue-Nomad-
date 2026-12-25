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
import { useToast } from "../../../ui/shared";
import type { CallPerson, GranolaCall } from "@/lib/granola/types";
import type { ProposalsView } from "@/lib/proposals/types";
import { fetchCalls, fetchTranscript, useGranola } from "../../granolaClient";
import { useLeaveGuard } from "../../leaveGuard";
import type { Deal3, View3, Patch3 } from "@/lib/proposals/p3/server";
import { defaultPick, scheduleLines, type MoneyPick } from "@/lib/proposals/p3/money";
import { BrandLogo } from "../../../ui/BrandLogo";
import { api, live, open3, toEvidence, usd, when, type Res, type Start3 } from "../api";
import { Ic } from "../icons";
import { FeeSummary, SignerForm } from "../editor/Fees";
import { QuoteBlock } from "../quote/QuoteBlock";

/** The recorder's call the text came from: its id and who was on it. Sent with the start, so none of it is asked again. */
type PickedCall = NonNullable<Start3["call"]>;
const peopleIn = (list: CallPerson[]) => list.map((p) => ({ name: p.name, email: p.email })).filter((p) => p.name || p.email);
/** Who was on a call, short: two names at most, then how many more. */
const whoWords = (names: string[], more = 0): string => (names.length + more <= 2 || !names.length ? names.join(", ") : `${names[0]} and ${names.length - 1 + more} more`);
const callName = (c: GranolaCall) => c.title || whoWords(c.with.map((w) => w.name || w.email).filter(Boolean), c.more) || "a call";
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
/** The names shorten when there is no room; how many more never does. */
const Named = ({ words }: { words: string }) => {
  const at = words.search(/ and \d+ more$/);
  return at < 0 ? <span>{words}</span> : <><span>{words.slice(0, at)}</span><u>{words.slice(at + 1)}</u></>;
};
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
      // Opened for a company (its page, its deal): its name when the page had none, and a Won deal there is asked about, never assumed.
      const at = deal && !renewal ? r.deals.find((d) => d.companyId === deal) : null;
      if (at?.won) return setDeal(null), setCompany(""), setRenew(at);
      if (at && !company) setCompany(at.name);
      const b = r.best ? r.deals.find((d) => d.companyId === r.best) : null;
      // A Won deal is never picked silently: a proposal there is a renewal, and the member says so.
      if (b && !b.won && !deal && !company) (setDeal(b.companyId), setCompany(b.name), setMatch(`Merlin's suggestion: ${r.why}.`));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  const shown = deals.filter((d) => !company.trim() || deal === d.companyId || `${d.name} ${d.who}`.toLowerCase().includes(company.trim().toLowerCase())).slice(0, 8);
  return (
    <div className="pb-deal">
      <label htmlFor="pb-co">Deal or company</label>
      <input id="pb-co" className="p3-input" role="combobox" aria-expanded={open} aria-controls="pb-deals" autoComplete="off" value={company} onFocus={() => setOpen(true)} onBlur={() => window.setTimeout(() => setOpen(false), 150)} onChange={(e) => (setCompany(e.target.value), setDeal(null), setMatch(null), setOpen(true))} placeholder="Search your pipeline, or type a new company" />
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
      <p className="pb-hint">{deal && renewal ? `A renewal for your won deal at ${company}. It stays Won.` : deal && !deals.some((d) => d.companyId === deal) ? "Your pipeline moves when they accept." : deal ? `Linked to your pipeline deal. ${match ?? ""}` : company.trim() ? "A new company. Your pipeline moves when they accept." : "Pick the deal this is for, or type a new company."}</p>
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

export function BuilderStart({ list, start, onOpen, onClose }: { list: ProposalsView; start?: Start3; onOpen: (v: View3, text: string, said: string) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const [kind, setKind] = useState<Kind>("call");
  const [label, setLabel] = useState("");
  const toast = useToast();
  const [company, setCompany] = useState(start?.companyName ?? "");
  const [deal, setDeal] = useState<string | null>(start?.companyId ?? null);
  const [call, setCall] = useState<PickedCall | null>(null);
  const [who, setWho] = useState("");
  const [site, setSite] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [calls, setCalls] = useState<GranolaCall[] | null>(null);
  const [hint, setHint] = useState<{ signer?: string; fees: string[]; maybe?: boolean } | null>(null);
  const [peeked, setPeeked] = useState("");
  const file = useRef<HTMLInputElement | null>(null);
  const box = useRef<HTMLTextAreaElement | null>(null);
  const needOk = list.ai === "on" && !list.aiAgreed;
  const first = list.me.name.split(" ")[0];
  // Granola only when the member connected it: never assumed.
  const granola = !!useGranola().status?.connected;
  useEffect(() => {
    if (!granola) return;
    let on = true;
    void fetchCalls({ recent: true }, false).then((r) => on && r.error === undefined && setCalls(r.calls.slice(0, 3)));
    return () => void (on = false);
  }, [granola]);
  // Opened from another page: typed text is work, so Back asks first, as the earlier start does.
  useLeaveGuard(() => !start || !text.trim() || window.confirm("Leave without drafting? What you typed here is lost."));
  const peek = useCallback(async (t: string) => {
    if (t.trim().length < 80) return setHint(null);
    setPeeked(t);
    const r = await api<{ signer: { name?: string; email?: string }; site: string | null; fees: string[]; maybe?: true }>({ op: "peek", text: t });
    if (r.error) return;
    setHint({ signer: r.signer.name ? `${r.signer.name}${r.signer.email ? `, ${r.signer.email}` : ""}` : undefined, fees: r.fees, maybe: r.maybe });
    if (r.site) setSite((s) => s || r.site!);
  }, []);
  const take = async (f: File) => {
    setErr(null);
    setBusy(`Reading ${f.name}`);
    const r = await fetch(`/api/proposals3?name=${encodeURIComponent(f.name)}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: f }).then(async (x) => ({ ok: x.ok, j: await x.json().catch(() => ({})) })).catch(() => ({ ok: false, j: { error: "Merlin couldn't be reached. Check your connection and try again." } }));
    setBusy(null);
    if (!r.ok) return setErr(r.j.error || "Merlin couldn't read that file.");
    setText(r.j.text), setCall(null), setKind("file"), setLabel(r.j.label), void peek(r.j.text);
  };
  /** `more`: people on it beyond the ones listed. The list is cut then, so none of it is sent: one name left would read as the only one. */
  const pickCall = async (c: PickedCall, more = 0) => {
    setErr(null);
    setBusy("Getting the call from Granola");
    const r = await fetchTranscript(c.id, false);
    setBusy(null);
    if (r.error !== undefined || !r.text) return setErr(r.error || "Granola didn't send that call. Paste it instead.");
    const people = peopleIn(r.attendees).length ? peopleIn(r.attendees) : c.people;
    setWho(whoWords(people.map((p) => p.name || p.email), more));
    setText(r.text), setCall({ ...c, people: more ? [] : people }), setKind("granola"), setLabel("Granola call"), void peek(r.text);
  };
  /** Who was on the picked call, for the member's own screen. The names go with the start as `call`, never as its label. */
  const callWords = who ? `Granola: ${who}` : "Granola call";
  const clear = () => (setLabel(""), setText(""), setCall(null), setWho(""), setHint(null));
  const asked = start?.call;
  useEffect(() => {
    if (asked) void pickCall(asked);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked?.id]);
  const go = async (manual = false) => {
    setErr(null);
    setBusy("Reading what you dropped");
    const r = await live({ op: "start3", text, kind, label, ...(deal ? { companyId: deal } : { companyName: company }), site, agree: agree || undefined, ...(manual ? { manual: true } : {}), ...(call ? { call } : {}) }, setBusy);
    let v: Res<View3> = r;
    // This call's draft was there already: it opened as it was, instead of a second one.
    if (!r.error && r.opened) toast("This call's draft was there already. Here it is.");
    // The cases picked in the Evidence Bank start Proof, in place of the closest ones.
    else if (!r.error && start?.caseIds?.length) {
      const p = await api({ op: "patch", id: r.proposal.id, rev: r.proposal.rev, proof: start.caseIds });
      if (p.error) toast(p.error, true);
      else v = p;
    }
    setBusy(null);
    if (r.error) return setErr(r.error);
    onOpen(v, text, kind === "file" ? `File: ${label}` : kind === "granola" ? callWords : text);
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
          {label ? <p className="pb-file">{call ? <BrandLogo brand="granola" size={15} named /> : <Ic n="doc" s={15} />} <Named words={call ? callWords : label} /> <button type="button" aria-label="Remove it" onClick={() => (clear(), setKind("call"))}><Ic n="x" s={13} /></button></p> : null}
          <textarea ref={box} rows={kind === "bullets" ? 6 : 4} value={kind === "file" || kind === "granola" ? "" : text} readOnly={kind === "file" || kind === "granola"} onChange={(e) => (setText(e.target.value), setCall(null))} onBlur={() => text !== peeked && void peek(text)} aria-label={kind === "bullets" ? "Five bullets" : "The call or your notes"} placeholder={kind === "file" || kind === "granola" ? `${text.split(/\s+/).length.toLocaleString("en-US")} words, ready to read.` : kind === "bullets" ? "- Who it's for\n- The problem\n- What you'd do\n- The fee and the term\n- When it starts" : "Paste the call or your notes, or drop a file here…"} />
          <button type="button" className="pb-send" aria-label={list.ai === "on" ? "Write the outline" : "Make the outline"} disabled={!ready} onClick={() => void go()}><Ic n="arrowUp" s={18} /></button>
        </div>
        <div className="pb-chips">
          <button type="button" className={kind === "call" ? "on" : ""} onClick={() => (label && clear(), setKind("call"), box.current?.focus())}>Paste a call or notes</button>
          <button type="button" onClick={() => file.current?.click()}>Choose a file</button>
          <button type="button" className={kind === "bullets" ? "on" : ""} onClick={() => (label && clear(), setKind("bullets"), box.current?.focus())}>Five bullets</button>
          {calls?.map((c) => <button key={c.noteId} type="button" className={call?.id === c.noteId ? "on" : ""} onClick={() => void pickCall({ recorder: "granola", id: c.noteId, people: peopleIn(c.with) }, c.more)} title={when(c.when)}><BrandLogo brand="granola" size={15} named /><Named words={`Granola: ${callName(c)}`} /><i>{calls.some((q) => q !== c && callName(q) === callName(c) && dayOf(q.when) === dayOf(c.when)) ? when(c.when) : dayOf(c.when)}</i></button>)}
          <input ref={file} type="file" hidden accept=".txt,.vtt,.srt,.md,.docx,.pdf" onChange={(e) => e.target.files?.[0] && void take(e.target.files[0])} />
        </div>
        <div className="pb-for">
          <DealPicker text={peeked} company={company} setCompany={setCompany} deal={deal} setDeal={setDeal} />
          <label className="pb-site">
            <span>Their website, for their colours</span>
            <input className="p3-input" value={site} onChange={(e) => setSite(e.target.value)} placeholder="northwind.com" inputMode="url" />
          </label>
        </div>
        {start?.caseIds?.length ? <p className="pb-hint">Proof starts with the {start.caseIds.length === 1 ? "case" : "cases"} you picked.</p> : null}
        {hint && (hint.signer || hint.fees.length) ? (
          <p className="pb-hint pb-found">
            {hint.signer ? `Signer found: ${hint.signer}. ` : call ? "" : "The signer isn't named in this, so you'll add them. "}
            {hint.fees.length ? `Fees as said: ${hint.fees.slice(0, 3).join("; ")}.` : hint.maybe ? "A price was heard. You confirm it next." : "No fee is stated, so it will be to confirm."}
          </p>
        ) : null}
        {needOk ? (
          <label className="pb-ok">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>Merlin reads this to write the outline. It keeps the outline, not the transcript.</span>
          </label>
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
  /** What the page's build said when it failed: its two ways on show while that is still the last thing said. */
  const [failed, setFailed] = useState<string | null>(null);
  const [chat, setChat] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [fees, setFees] = useState(false);
  const [pick, setPick] = useState<MoneyPick>(() => defaultPick(v.p3.money));
  const [bank, setBank] = useState(false);
  const [signer, setSigner] = useState(false);
  const [call, setCall] = useState(callText);
  const end = useRef<HTMLDivElement | null>(null);
  useEffect(() => void end.current?.scrollIntoView({ block: "end" }), [x.log.length, turns.length, err, failed, building]);
  const toast = useToast();
  const take = async (r: Res<View3>) => {
    // Changed somewhere else (409): the latest is loaded, so the next tap works, and the message stays.
    if (r.error && r.status === 409) {
      const now = await open3(id);
      if (now.error) r = { ...r, error: "This proposal changed in another tab or window. Reload the page to see the latest." };
      else {
        setV(now);
        // It is a page now, or fixed: this screen goes, so its message goes with the member.
        if (now.p3.stage !== "outline") toast(r.error!, true);
      }
    }
    setBusy(null);
    if (r.error) return setErr(r.error), false;
    setErr(null), setV(r);
    return true;
  };
  const patch = async (p: Patch3) => take(await api({ op: "patch", id, rev: v.proposal.rev, ...p }));
  const send = async () => {
    const ins = chat.trim();
    if (!ins || busy) return;
    setBusy("Changing the outline");
    const from = x.log.length;
    const r = await api<View3 & { said: string }>({ op: "edit", id, rev: v.proposal.rev, instruction: ins });
    if (await take(r)) setTurns((t) => [...t, { me: ins, said: r.said, from }]), setChat("");
  };
  /** With Merlin; or, once that has failed, the sections laid out for the member to write. */
  const build = async (manual = false) => {
    setErr(null), setFailed(null), setBuilding(manual ? "Laying out your sections" : "Building the page");
    const r = await live({ op: "build3", id, rev: v.proposal.rev, text: call, ...(manual ? { manual: true } : {}) }, setBuilding);
    const ok = await take(r);
    setBuilding(null);
    // Changed elsewhere (409): the latest is here, and Build the page builds it.
    if (!ok && r.status !== 409) setFailed(r.error!);
  };
  if (building) return <div className="pb-full"><Generating label={building} title={v.proposal.title} cover={v.preview.brand.cover} on={v.preview.brand.onCover} /></div>;

  const open = v.ready.filter((r) => !r.soft && r.at !== "build");
  // Merlin's first reply says what it assumed, from the outline itself (no AI call here).
  const assumed = x.by === "merlin"
    ? `I've written an outline for ${v.proposal.company.name || "your client"}. I assumed ${v.proposal.signer?.name ? `${v.proposal.signer.name} signs` : "the signer is still to confirm"}, ${x.src.ask ? "the price needs your yes" : x.money.rows.length ? `the fees are the ${x.money.rows.length} ${x.money.rows.length === 1 ? "row" : "rows"} said on the call` : "no fee was stated"}${x.start ? `, and the work starts ${x.start}` : ""}. Nothing here is invented: what the call didn't say is marked to confirm.`
    : `This is a manual outline. ${x.manualWhy ?? ""} ${x.src.ask ? "The price needs your yes" : "The fees were read from what you gave"}; the sections are yours to write.`;
  /** The prices heard and not confirmed, a line each. */
  const heard = x.src.ask ? scheduleLines({ ...x.money, rows: x.src.ask.rows }).filter((l) => !/^(Due at signing|Total scheduled|Initial term)/.test(l)) : [];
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
          {err ? <p className="p3-err" role="alert">{err}</p> : null}
          {err && err === failed ? (
            <div className="pb-renew-acts pb-failed">
              {/try again/i.test(err) ? <button type="button" className="m-btn m-btn-primary m-btn-sm" onClick={() => void build()}>Try again</button> : null}
              <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => void build(true)}>Write it myself</button>
            </div>
          ) : null}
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
                      {x.src.ask ? (
                        <div className="pb-renew pb-ask" role="group" aria-label="Your price">
                          <b>{heard.length === 1 ? `Is ${heard[0]} your price?` : "Are these your prices?"}</b>
                          {heard.length > 1 ? <ul>{heard.map((l) => <li key={l}>{l}</li>)}</ul> : null}
                          {x.src.ask.quote ? <p>“{x.src.ask.quote}”{x.src.ask.at ? `, at ${x.src.ask.at.replace(/^00:0?/, "")}` : ""}</p> : null}
                          <div className="pb-renew-acts">
                            <button type="button" className="m-btn m-btn-primary m-btn-sm" disabled={!!busy} onClick={() => void patch({ money: { ...x.money, rows: x.src.ask!.rows } })}>{heard.length === 1 ? "Use this price" : "Use these prices"}</button>
                            <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => setFees(true)}>Change price</button>
                          </div>
                        </div>
                      ) : x.money.rows.length ? <FeeSummary money={x.money} /> : <ul><li>No fee was stated, so it is to confirm.</li></ul>}
                      {x.src.ask && !fees ? null : <button type="button" className="pb-link" aria-expanded={fees} onClick={() => setFees(!fees)}>{fees ? "Close the pricing" : "Edit the pricing"}</button>}
                      {fees ? <div className="pb-quote"><QuoteBlock money={x.money} role={x.role} locked={false} pick={pick} onPick={setPick} onSave={(m) => void patch({ money: m })} /></div> : x.src.ask ? null : <p className="pb-hint">Added up by Merlin from your numbers.</p>}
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
          <p className="pb-used">What Merlin used: {x.src.used.join(" · ")}. The transcript stays private to you.</p>
        </div>
      </main>
    </div>
  );
}
