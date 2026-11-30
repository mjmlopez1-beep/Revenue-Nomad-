"use client";

/**
 * Proposals, rebuilt (RN_PROPOSALS3): the member's side, per the approved mockups.
 *
 *   Intake     one box: paste text, drop a file, pick a Granola call (only when connected), or type bullets.
 *   Outline    Merlin's short outline with its change log; a chat box to correct it; fee rows whose totals
 *              are worked out by code; the cases picked from the Evidence Bank. Then "Build the page".
 *   Editor     the block page, inline edit, reorder, Ask Merlin per block, From the call, What Merlin used,
 *              the ready check chips. Share is blocked until the check is clear; Present is always there.
 *   Share      the link on screen with Copy. Nothing is sent by Merlin; "Send from your Gmail" only on a tap.
 *   Accepted   what moved: the contract in Contracts to countersign, the pipeline, deposit and start by hand.
 *
 * Everything is saved on the server (/api/proposals3; intake and building stream through
 * /api/proposals/live). The call's text stays in this tab between the outline and the page, and is
 * never stored.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "@fontsource-variable/fraunces/full.css";
import "@fontsource-variable/geist/wght.css";
import "../ui3/ui3.css";
import { useToast } from "../../ui/shared";
import type { ProposalsView } from "@/lib/proposals/types";
import type { Deal3, View3, Patch3 } from "@/lib/proposals/p3/server";
import { defaultPick, moneyProblems, scheduleLines, type Money, type MoneyPick, type MoneyRow } from "@/lib/proposals/p3/money";
import { STATE_SAY, type P3Block } from "@/lib/proposals/p3/types";
import { Page3, barWords } from "../../sign/Client3";
import "./p3.css";

type Res<T> = T & { error?: string; status?: number };
async function api<T = View3>(body: Record<string, unknown>): Promise<Res<T>> {
  try {
    const r = await fetch("/api/proposals3", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? j : { ...j, error: j.error || "That didn't go through. Try again.", status: r.status };
  } catch {
    return { error: "We couldn't reach the server. Check your connection and try again." } as Res<T>;
  }
}
/** A streamed job (intake, building the page): each step as it happens, then the result. */
async function live(body: Record<string, unknown>, onStep: (label: string) => void): Promise<Res<View3>> {
  try {
    const r = await fetch("/api/proposals/live", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok || !r.body) return { ...(await r.json().catch(() => ({}))), error: (await r.clone().json().catch(() => ({}))).error || "That didn't go through. Try again.", status: r.status } as Res<View3>;
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const chunk = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (!chunk.startsWith("data: ")) continue;
        const e = JSON.parse(chunk.slice(6));
        if (e.t === "step") onStep(e.label);
        if (e.t === "section" && e.state === "active") onStep(`Writing ${e.title}`);
        if (e.t === "done") return e.result as Res<View3>;
        if (e.t === "error") return { error: e.message, status: e.status } as Res<View3>;
      }
    }
    return { error: "The connection dropped. Open the proposal again to see where it got to." } as Res<View3>;
  } catch {
    return { error: "We couldn't reach the server. Check your connection and try again." } as Res<View3>;
  }
}
const $ = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const STEPS = ["Drop", "Outline", "Ready check", "Present or share", "Accepted", "Contract"];
const stepOf = (v: View3 | null) => (!v ? 0 : v.p3.accepted ? 5 : v.state === "live" ? 3 : v.p3.stage === "outline" ? 1 : v.canShare ? 3 : 2);

function Stepper({ at }: { at: number }) {
  return (
    <ol className="p3-steps" aria-label="Progress">
      {STEPS.map((s, i) => (
        <li key={s} className={i < at ? "done" : i === at ? "on" : ""} aria-current={i === at ? "step" : undefined}>
          <span>{i < at ? "✓" : i + 1}</span>
          {s}
        </li>
      ))}
    </ol>
  );
}

/* ---------- intake ---------- */

interface GCall { noteId: string; when: string; title?: string; with: { name?: string; email?: string }[] }
function Intake({ list, onOpen, onLegacy }: { list: ProposalsView; onOpen: (v: View3, text: string) => void; onLegacy: (id: string) => void }) {
  const [text, setText] = useState("");
  const [kind, setKind] = useState<"call" | "bullets" | "file" | "granola">("call");
  const [label, setLabel] = useState("");
  const [company, setCompany] = useState("");
  // The pipeline deal picked (its company's public id), or null when a new company is typed.
  const [deal, setDeal] = useState<string | null>(null);
  const [deals, setDeals] = useState<Deal3[]>([]);
  const [match, setMatch] = useState<string | null>(null);
  const [openDeals, setOpenDeals] = useState(false);
  const loadDeals = useCallback(async (t: string) => {
    const r = await api<{ deals: Deal3[]; best: string | null; why: string | null }>({ op: "deals", text: t });
    if (r.error) return;
    setDeals(r.deals);
    const b = r.best ? r.deals.find((d) => d.companyId === r.best) : null;
    if (b) (setDeal((d) => d ?? b.companyId), setCompany((c) => c || b.name), setMatch(`Merlin's suggestion: ${r.why}.`));
  }, []);
  useEffect(() => void loadDeals(""), [loadDeals]);
  const [site, setSite] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [calls, setCalls] = useState<GCall[] | null>(null);
  const [hint, setHint] = useState<{ signer?: string; fees: string[] } | null>(null);
  const file = useRef<HTMLInputElement | null>(null);
  const needOk = list.ai === "on" && !list.aiAgreed;
  // Granola only when the member connected it: never assumed.
  useEffect(() => {
    let on = true;
    void fetch("/api/integrations/granola/status").then((r) => (r.ok ? r.json() : null)).then((s) => (s?.connected ? fetch("/api/integrations/granola/calls?recent=1").then((r) => (r.ok ? r.json() : null)) : null)).then((c) => on && c?.calls && setCalls(c.calls.slice(0, 4))).catch(() => null);
    return () => void (on = false);
  }, []);
  const peek = useCallback(async (t: string) => {
    if (t.trim().length < 80) return setHint(null);
    void loadDeals(t);
    const r = await api<{ signer: { name?: string; email?: string }; site: string | null; fees: string[] }>({ op: "peek", text: t });
    if (r.error) return;
    setHint({ signer: r.signer.name ? `${r.signer.name}${r.signer.email ? `, ${r.signer.email}` : ""}` : undefined, fees: r.fees });
    if (r.site) setSite((s) => s || r.site!);
  }, []);
  const take = async (f: File) => {
    setErr(null);
    setBusy(`Reading ${f.name}`);
    const r = await fetch(`/api/proposals3?name=${encodeURIComponent(f.name)}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: f }).then(async (x) => ({ ok: x.ok, j: await x.json().catch(() => ({})) })).catch(() => ({ ok: false, j: { error: "We couldn't reach the server." } }));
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
    const r = await live({ op: "start3", text, kind, label, ...(deal ? { companyId: deal } : { companyName: company }), site, agree: agree || undefined, ...(manual ? { manual: true } : {}) }, setBusy);
    setBusy(null);
    if (r.error) return setErr(r.error);
    onOpen(r, text);
  };
  return (
    <div className="p3-home">
      <header className="p3-head">
        <h1 className="m-h1">Proposals.</h1>
        <p className="m-lede">Drop anything from the call. Merlin writes a short outline first, you correct it, and then it builds the page. Nothing is sent to anyone.</p>
      </header>
      <section
        className={`p3-drop${over ? " over" : ""}`}
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => (e.preventDefault(), setOver(false), e.dataTransfer.files[0] && void take(e.dataTransfer.files[0]))}
      >
        <h2>Drop your call, notes, or five bullets</h2>
        <div className="p3-kinds" role="tablist">
          <button type="button" className={`m-btn m-btn-sm ${kind === "call" || kind === "file" || kind === "granola" ? "m-btn-primary" : "m-btn-secondary"}`} onClick={() => setKind("call")}>Paste text</button>
          <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => file.current?.click()}>Choose a file</button>
          <button type="button" className={`m-btn m-btn-sm ${kind === "bullets" ? "m-btn-primary" : "m-btn-secondary"}`} onClick={() => setKind("bullets")}>Type bullets</button>
          <input ref={file} type="file" hidden accept=".txt,.vtt,.srt,.md,.docx,.pdf" onChange={(e) => e.target.files?.[0] && void take(e.target.files[0])} />
        </div>
        <textarea className="p3-input p3-text" rows={kind === "bullets" ? 6 : 9} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => void peek(text)} aria-label={kind === "bullets" ? "Five bullets" : "The call or your notes"} placeholder={kind === "bullets" ? "- Who it's for\n- The problem\n- What you'd do\n- The fee and the term\n- When it starts" : "Paste the transcript or your notes here, or drop a .txt, .vtt, .srt, .docx or .pdf file."} />
        {label ? <p className="p3-note">From {label}.</p> : null}
        {calls?.length ? (
          <div className="p3-calls">
            <p className="p3-sub">From Granola</p>
            {calls.map((c) => (
              <button key={c.noteId} type="button" className="p3-call" onClick={() => void pickCall(c)}>
                <b>{c.title || c.with.map((w) => w.name || w.email).filter(Boolean).join(", ") || "A call"}</b>
                <span>{when(c.when)}</span>
              </button>
            ))}
          </div>
        ) : null}
        <div className="p3-fields">
          <div className="p3-deal">
            <label htmlFor="p3-co">Deal or company</label>
            <input id="p3-co" className="p3-input" role="combobox" aria-expanded={openDeals} aria-controls="p3-deals" autoComplete="off" value={company} onFocus={() => setOpenDeals(true)} onBlur={() => window.setTimeout(() => setOpenDeals(false), 150)} onChange={(e) => (setCompany(e.target.value), setDeal(null), setMatch(null), setOpenDeals(true))} placeholder="Search your pipeline, or type a new company" />
            {openDeals && deals.length ? (
              <ul id="p3-deals" className="p3-deals" role="listbox">
                {deals.filter((d) => !company.trim() || deal === d.companyId || `${d.name} ${d.who}`.toLowerCase().includes(company.trim().toLowerCase())).slice(0, 8).map((d) => (
                  <li key={d.companyId} role="option" aria-selected={deal === d.companyId}>
                    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => (setDeal(d.companyId), setCompany(d.name), setOpenDeals(false))}>
                      <b>{d.name}</b>
                      <span>{[d.stage ? `In your pipeline: ${d.stage}` : "From an earlier proposal", d.who].filter(Boolean).join(" · ")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="p3-note">{deal ? `Linked to your pipeline deal. ${match ?? ""}` : company.trim() ? "A new company: Merlin links it if it is on Merlin, and your pipeline moves when they accept." : "Pick the deal this is for, or type a new company."}</p>
          </div>
          <label>
            <span>Their website, for their colours and logo</span>
            <input className="p3-input" value={site} onChange={(e) => setSite(e.target.value)} placeholder="northwind.com" inputMode="url" />
          </label>
        </div>
        {hint && (hint.signer || hint.fees.length) ? (
          <p className="p3-note">
            {hint.signer ? `Signer found: ${hint.signer}. ` : "The signer isn't named in this, so you'll add them. "}
            {hint.fees.length ? `Fees as said: ${hint.fees.slice(0, 3).join("; ")}.` : "No fee is stated, so it will be to confirm."}
          </p>
        ) : null}
        {needOk ? (
          <label className="p3-ok">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>Merlin's AI reads this to write the outline. It keeps the outline, not the transcript.</span>
          </label>
        ) : null}
        {list.ai !== "on" ? <p className="p3-note">Merlin's AI is {list.ai === "plan" ? "part of Close" : "switched off right now"}, so this will be a manual outline with the fees read from what you paste.</p> : null}
        {err ? <p className="p3-err" role="alert">{err}</p> : null}
        <div className="p3-go">
          <button type="button" className="m-btn m-btn-primary" disabled={!!busy || text.trim().length < 20 || (needOk && !agree)} onClick={() => void go()}>
            {busy ?? (list.ai === "on" ? "Write the outline" : "Make the outline")}
          </button>
          {list.ai === "on" ? <button type="button" className="m-btn m-btn-ghost" disabled={!!busy || text.trim().length < 20} onClick={() => void go(true)}>Outline it myself</button> : null}
        </div>
      </section>
      <section className="p3-list">
        <h2>Your proposals</h2>
        {list.proposals.length ? (
          <ul>
            {list.proposals.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => (p.p3 ? void fetch(`/api/proposals3?id=${p.id}`).then((r) => r.json()).then((v) => !v.error && onOpen(v, "")) : onLegacy(p.id))}>
                  <b>{p.company.name || p.title}</b>
                  <span>{p.title}</span>
                  <i className={`m-chip ${p.p3 ? (p.p3.state === "draft" ? "" : p.p3.state === "declined" || p.p3.state === "expired" ? "gold" : "forest") : ""}`}>{p.p3 ? p.p3.say : p.status === "draft" ? "Draft" : p.status}</i>
                  {p.p3 && p.p3.views ? <em>{p.p3.views} {p.p3.views === 1 ? "view" : "views"}</em> : null}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="p3-note">None yet. The first one starts in the box above.</p>
        )}
      </section>
    </div>
  );
}

/* ---------- the fee rows ---------- */

function MoneyEditor({ money, locked, onSave }: { money: Money; locked: boolean; onSave: (m: Money) => void }) {
  const [m, setM] = useState(money);
  useEffect(() => setM(money), [money]);
  const dirty = JSON.stringify(m) !== JSON.stringify(money);
  const set = (i: number, patch: Partial<MoneyRow>) => setM({ ...m, rows: m.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const num = (v: string) => (v.replace(/[^\d]/g, "") ? Number(v.replace(/[^\d]/g, "")) : null);
  return (
    <div className="p3-money">
      <div className="p3-rows">
        {m.rows.map((r, i) => (
          <div key={r.id} className={`p3-row${r.amount ? "" : " open"}`}>
            <input className="p3-input" value={r.label} disabled={locked} aria-label="Fee name" onChange={(e) => set(i, { label: e.target.value })} />
            <input className="p3-input p3-amt" value={r.amount ? $(r.amount) : ""} disabled={locked} inputMode="numeric" aria-label={`${r.label} amount`} placeholder="to confirm" onChange={(e) => set(i, { amount: num(e.target.value) })} />
            <select className="p3-input" value={r.credit ? "credit" : r.cadence} disabled={locked} aria-label="How it is billed" onChange={(e) => set(i, e.target.value === "credit" ? { cadence: "one-time", credit: true } : { cadence: e.target.value as MoneyRow["cadence"], credit: undefined })}>
              <option value="monthly">a month</option>
              <option value="one-time">once</option>
              <option value="credit">deposit, credited</option>
            </select>
            {m.options && m.options.length > 1 ? (
              <select className="p3-input" value={r.option ?? ""} disabled={locked} aria-label="Which option it belongs to" onChange={(e) => set(i, { option: e.target.value || undefined })}>
                <option value="">every option</option>
                {m.options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            ) : null}
            {r.cadence === "monthly" ? (
              <span className="p3-span">
                months <input className="p3-input" value={r.fromMonth ?? ""} disabled={locked} placeholder="1" inputMode="numeric" aria-label="From month" onChange={(e) => set(i, { fromMonth: num(e.target.value) ?? undefined })} /> to <input className="p3-input" value={r.toMonth ?? ""} disabled={locked} placeholder="end" inputMode="numeric" aria-label="To month" onChange={(e) => set(i, { toMonth: num(e.target.value) ?? undefined })} />
              </span>
            ) : <span className="p3-span" />}
            <label className="p3-opt"><input type="checkbox" checked={!!r.optional} disabled={locked} onChange={(e) => set(i, { optional: e.target.checked || undefined, defaultOn: false })} /> add-on</label>
            <i className={`m-chip ${r.source === "to confirm" || !r.amount ? "gold" : r.source === "member" ? "" : "forest"}`}>{!r.amount ? "to confirm" : r.source === "member" ? "you typed" : r.source}</i>
            {locked ? null : <button type="button" className="p3-x" aria-label={`Remove ${r.label}`} onClick={() => setM({ ...m, rows: m.rows.filter((_, j) => j !== i) })}>×</button>}
          </div>
        ))}
      </div>
      {locked ? null : <button type="button" className="m-btn m-btn-sm m-btn-ghost" onClick={() => setM({ ...m, rows: [...m.rows, { id: `n${Date.now().toString(36)}`, label: "New fee", amount: null, cadence: "monthly", source: "to confirm" }] })}>Add a fee row</button>}
      <div className="p3-terms">
        <label>Initial term, months <input className="p3-input" value={m.termMonths ?? ""} disabled={locked} inputMode="numeric" placeholder="to confirm" onChange={(e) => setM({ ...m, termMonths: num(e.target.value) })} /></label>
        <label>Notice, days <input className="p3-input" value={m.noticeDays ?? ""} disabled={locked} inputMode="numeric" onChange={(e) => setM({ ...m, noticeDays: num(e.target.value) })} /></label>
      </div>
      <ul className="p3-sum" aria-label="What the client will see">
        {m.options && m.options.length > 1
          ? m.options.flatMap((o) => [<li key={o.id} className="big">{o.name}</li>, ...scheduleLines(m, { optionId: o.id, on: [] }).map((l) => <li key={o.id + l}>{l}</li>)])
          : scheduleLines(m).map((l) => <li key={l} className={/^(Due at signing|Total scheduled)/.test(l) ? "big" : ""}>{l}</li>)}
        {moneyProblems(m).map((l) => <li key={l} className="warn">{l}</li>)}
      </ul>
      <p className="p3-note">Merlin never does these sums with AI. The rows are added up by code, and the client sees every line before accepting.</p>
      {dirty && !locked ? <button type="button" className="m-btn m-btn-sm m-btn-primary" onClick={() => onSave(m)}>Save the fees</button> : null}
    </div>
  );
}

/* ---------- one proposal ---------- */

function One({ first, callText, onBack, onSub }: { first: View3; callText: string; onBack: () => void; onSub?: (t: string | null) => void }) {
  const toast = useToast();
  const [v, setV] = useState(first);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [chat, setChat] = useState("");
  const [said, setSaid] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [mode, setMode] = useState<"edit" | "client">("edit");
  const [present, setPresent] = useState(false);
  const [share, setShare] = useState(false);
  const [bank, setBank] = useState(false);
  const [askText, setAskText] = useState("");
  // The call's text lives in this tab only (it is never stored). After a reload it is gone: the member can paste it again.
  const [call, setCall] = useState(callText);
  const [drag, setDrag] = useState<string | null>(null);
  const [sure, setSure] = useState<{ title: string; body: string; yes: string; run: () => void } | null>(null);
  const [pick, setPick] = useState<MoneyPick>(() => defaultPick(first.p3.money));
  const x = v.p3;
  const id = v.proposal.id;
  const locked = !!x.accepted || v.state === "live";
  useEffect(() => (onSub?.(v.proposal.company.name || v.proposal.title), () => onSub?.(null)), [onSub, v.proposal.company.name, v.proposal.title]);
  const take = (r: Res<View3>, ok?: string) => {
    setBusy(null);
    if (r.error) return setErr(r.error), false;
    setErr(null), setV(r);
    if (ok) toast(ok);
    return true;
  };
  const patch = async (p: Patch3, ok?: string) => take(await api({ op: "patch", id, rev: v.proposal.rev, ...p }), ok);
  const sendChat = async () => {
    if (!chat.trim()) return;
    setBusy("Changing the outline");
    const r = await api<View3 & { said: string }>({ op: "edit", id, rev: v.proposal.rev, instruction: chat });
    if (take(r)) setSaid(r.said), setChat("");
  };
  const build = async () => {
    setBusy("Building the page");
    take(await live({ op: "build3", id, rev: v.proposal.rev, text: call }, setBusy));
  };
  const mark = async (state: string, ok?: string) => take(await api({ op: "mark", id, state }), ok);
  const block = x.blocks.find((b) => b.id === sel) ?? null;
  const hard = v.ready.filter((r) => !r.soft);
  const soft = v.ready.filter((r) => r.soft);
  const fix = (at: string) => (x.blocks.some((b) => b.id === at) ? setSel(at) : at === "money" || at === "term" ? setSel(x.blocks.find((b) => b.kind === "investment")?.id ?? null) : at === "proof" ? (window.location.href = "/?p=evidence&add=1&back=proposals") : setSel("signer"));
  const copy = async () => {
    if (!v.link) return;
    await navigator.clipboard?.writeText(v.link).catch(() => null);
    toast("Link copied.");
  };
  const gmail = async () => {
    if (!v.link || !v.proposal.signer?.email) return;
    const r = await fetch("/api/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "approve", key: `p3:${id}:${v.proposal.version}`, to: v.proposal.signer.email, toName: v.proposal.signer.name, subject: v.proposal.title, body: `Hi ${v.proposal.signer.name.split(" ")[0]},\n\nHere is the proposal we talked about:\n${v.link}\n\n${v.me.name}`, kind: "other" }) }).then((q) => q.json()).catch(() => ({ error: "We couldn't reach the server." }));
    if (r.error) return setErr(r.error);
    if (r.grant) return void (window.location.href = r.grant);
    toast("Sent from your Gmail.");
  };

  const head = (
    <header className="p3-top">
      <button type="button" className="p3-back" aria-label="Back to Proposals" onClick={onBack}>←</button>
      <div className="p3-title">
        <h1>
          {v.proposal.company.name || v.proposal.title}
          <i className={`m-chip ${x.by === "merlin" ? "am" : "gold"}`}>{x.by === "merlin" ? "Drafted by Merlin" : "Manual outline"}</i>
          <i className={`m-chip ${v.state === "draft" ? "" : v.state === "declined" || v.state === "expired" ? "gold" : "forest"}`}>{STATE_SAY[v.state]}</i>
        </h1>
        <p>
          {x.role} · for {v.proposal.signer?.name || "a signer to confirm"}
          {x.amends ? ` · amends the proposal accepted ${x.amends.acceptedAt.slice(0, 10)}` : ""}
        </p>
      </div>
      {x.stage === "page" && !x.accepted ? (
        <div className="p3-actions">
          <div className="p3-seg" role="tablist">
            <button type="button" role="tab" aria-selected={mode === "edit"} className={mode === "edit" ? "on" : ""} onClick={() => setMode("edit")}>Edit</button>
            <button type="button" role="tab" aria-selected={mode === "client"} className={mode === "client" ? "on" : ""} onClick={() => setMode("client")}>Preview as the client</button>
          </div>
          <button type="button" className="m-btn m-btn-secondary" onClick={() => (setPick(defaultPick(x.money)), setPresent(true))}>Present</button>
          <button type="button" className="m-btn m-btn-primary" disabled={!v.canShare && v.state !== "live"} title={v.canShare || v.state === "live" ? undefined : "Clear the ready check first"} onClick={async () => { if (v.state === "live") return setShare(true); setBusy("Making the link"); if (take(await api({ op: "publish", id, rev: v.proposal.rev }))) setShare(true); }}>Share</button>
        </div>
      ) : null}
    </header>
  );
  const manual = x.by === "manual" ? <p className="p3-manual" role="note"><b>Manual outline.</b> {x.manualWhy} The fees below were read from what you pasted; the sections are yours to write, and it can't be shared with any left blank.</p> : null;

  /* ----- accepted ----- */
  if (x.accepted && x.contract) {
    const stepAt = (k: string) => v.steps.find((s) => s.key === k)!;
    return (
      <div className="p3-one">
        {head}
        <Stepper at={5} />
        <div className="p3-acc">
          <section className="p3-card">
            <p className="m-eyebrow forest">Accepted</p>
            <h2>{v.proposal.company.name} said yes.</h2>
            <p>The option they picked and your terms became the contract. This version is fixed: a later change is an amendment.</p>
            <ol className="p3-line">
              <li className="done"><b>Proposal accepted</b><span>{x.accepted.by}, {when(x.accepted.at)}{x.accepted.how === "by hand" ? ", marked by hand" : ""}. {x.accepted.lines.filter((l) => !/^Initial term/.test(l)).join(". ")}.</span></li>
              <li className={stepAt("countersign").done ? "done" : "now"}>
                <b>{stepAt("countersign").label}</b>
                <span>{x.contract.title}, built from the accepted option and your terms.</span>
                {!stepAt("countersign").done ? <a className="m-btn m-btn-sm m-btn-primary" href="/?p=contracts">Countersign in Contracts</a> : null}
              </li>
              <li className="done"><b>Pipeline: {v.proposal.company.name} moved to Won</b><span>{barWords(x.accepted.money, x.accepted.pick).big}, with the schedule above as its value.</span></li>
              <li className={stepAt("deposit").done ? "done" : ""}>
                <b>Deposit paid</b>
                <span>{stepAt("deposit").done ? `Marked paid ${when(stepAt("deposit").at!)}.` : "You mark this when the money arrives. Merlin doesn't take payments."}</span>
                <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => void mark(stepAt("deposit").done ? "deposit_unpaid" : "deposit_paid")}>{stepAt("deposit").done ? "Mark not paid" : "Mark deposit paid"}</button>
              </li>
              <li className={stepAt("started").done ? "done" : ""}>
                <b>Engagement started</b>
                <span>{stepAt("started").done ? `Marked started ${when(stepAt("started").at!)}.` : x.start ? `Planned for ${x.start}.` : ""}</span>
                <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => void mark(stepAt("started").done ? "not_started" : "started")}>{stepAt("started").done ? "Mark not started" : "Mark started"}</button>
              </li>
            </ol>
            <div className="p3-after">
              <button type="button" className="m-btn m-btn-sm m-btn-secondary" disabled={!!busy} onClick={async () => { setBusy("Starting an amendment"); const r = await api({ op: "amend", id }); if (!r.error) (setBusy(null), setV(r), toast("Amendment started. The accepted version is unchanged.")); else take(r); }}>Make an amendment</button>
              {x.marks.caseLater ? <span className="p3-note">A start for your case study: {x.caseDraft?.client}. {x.caseDraft?.problem ? `Problem: ${x.caseDraft.problem.slice(0, 140)}. ` : ""}{x.caseDraft?.term}. Results are yours to fill in. Nothing is in your bank until you add it. <a href="/?p=evidence&add=1">Open your Evidence Bank</a></span> : <button type="button" className="m-btn m-btn-sm m-btn-ghost" onClick={() => void mark("case_later", "Noted. Nothing was added to your Evidence Bank.")}>Save this as a case study later</button>}
            </div>
            {err ? <p className="p3-err" role="alert">{err}</p> : null}
          </section>
          <section className="p3-card p3-contract">
            <p className="m-eyebrow muted">The contract, from the proposal · in Contracts</p>
            <h2>{x.contract.title}</h2>
            <ol>
              {x.contract.clauses.map((c) => (
                <li key={c.title}><b>{c.title}.</b> {c.text}</li>
              ))}
            </ol>
            <h3>Audit trail</h3>
            <ul className="p3-audit">{x.audit.map((a, i) => <li key={i}><time>{when(a.at)}</time> {a.note}</li>)}</ul>
          </section>
        </div>
      </div>
    );
  }

  const proofCard = (
    <section className="p3-card p3-proof">
      <p className="m-eyebrow">Proof · from your Evidence Bank</p>
      {x.proof.length ? (
        x.proof.map((c) => (
          <div key={c.id} className="p3-case">
            <b>{c.title}</b>
            <span>{c.client}{c.named ? "" : " · client not named"}</span>
            <em>{c.why}</em>
            {locked ? null : <button type="button" className="p3-mini" onClick={() => void patch({ proof: x.proof.filter((q) => q.id !== c.id).map((q) => q.id) })}>Remove</button>}
          </div>
        ))
      ) : (
        <p className="p3-note">{v.bank.length ? "No case is in this proposal." : "No success story yet."} {v.bank.length ? null : <a href="/?p=evidence&add=1&back=proposals">Add one</a>}</p>
      )}
      {!locked && v.bank.length ? <button type="button" className="m-btn m-btn-sm m-btn-ghost" onClick={() => setBank(!bank)}>{bank ? "Close your bank" : x.proof.length ? "Swap or add from your bank" : "Pick from your bank"}</button> : null}
      {bank ? (
        <div className="p3-bank">
          {v.bank.filter((b) => !x.proof.some((q) => q.id === b.id)).map((b) => (
            <button key={b.id} type="button" className="p3-case" disabled={x.proof.length >= 3} onClick={() => void patch({ proof: [...x.proof.map((q) => q.id), b.id] })}>
              <b>{b.title}</b>
              <span>{b.client}</span>
              <em>{b.why}</em>
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
  const signerCard = (
    <section className="p3-card p3-signer">
      <p className="m-eyebrow muted">Who signs, and when it starts</p>
      <SignerForm v={v} locked={locked} onSave={(p) => void patch(p, "Saved.")} />
    </section>
  );
  const logCard = (
    <section className="p3-card p3-log">
      <p className="m-eyebrow muted">Change log</p>
      <ul>{[...x.log].reverse().slice(0, 14).map((l, i) => <li key={i}>{l.text}</li>)}</ul>
    </section>
  );

  /* ----- outline ----- */
  if (x.stage === "outline")
    return (
      <div className="p3-one">
        {head}
        <Stepper at={1} />
        {manual}
        <div className="p3-out">
          <div className="p3-col">
            <section className="p3-card">
              <p className="m-eyebrow">{x.by === "merlin" ? "Merlin's outline" : "Your outline"}</p>
              <ol className="p3-secs">
                {x.outline.map((o, i) => (
                  <li key={o.id}>
                    <span>{String(i + 1).padStart(2, "0")}</span>
                    <div>
                      <b>{o.title}</b>
                      <p>{o.line}</p>
                    </div>
                    {["investment", "accept", "proof", "terms"].includes(o.kind) ? null : <button type="button" className="p3-x" aria-label={`Remove ${o.title}`} onClick={() => void patch({ outline: x.outline.filter((q) => q.id !== o.id) })}>×</button>}
                  </li>
                ))}
              </ol>
            </section>
            <section className="p3-card">
              <p className="m-eyebrow">Investment · the fee rows</p>
              <MoneyEditor money={x.money} locked={false} onSave={(m) => void patch({ money: m }, "Fees saved.")} />
            </section>
            {proofCard}
            {signerCard}
          </div>
          <aside className="p3-col p3-side">
            <section className="p3-card p3-chat">
              <p className="m-eyebrow am">Tell Merlin what to change</p>
              {said ? <p className="p3-said">{said}</p> : null}
              <textarea className="p3-input" rows={3} value={chat} onChange={(e) => setChat(e.target.value)} placeholder={'"Remove the timeline" or "add an add-on: board reporting, $4,000 a month"'} aria-label="What to change in the outline" onKeyDown={(e) => e.key === "Enter" && (e.metaKey || e.ctrlKey) && void sendChat()} />
              <button type="button" className="m-btn m-btn-sm m-btn-secondary" disabled={!!busy || !chat.trim()} onClick={() => void sendChat()}>Change the outline</button>
            </section>
            {logCard}
            <section className="p3-card">
              <p className="m-eyebrow muted">What Merlin used</p>
              <div className="m-chips">{x.src.used.map((u) => <i key={u} className="m-chip">{u}</i>)}</div>
              <p className="p3-note">The transcript stays private to you. Merlin keeps the outline and a few lines worth quoting, not the transcript.</p>
            </section>
            {x.by === "merlin" && !callText ? (
              <section className="p3-card p3-again">
                <p className="m-eyebrow gold">Paste the call again to rebuild from it</p>
                <p className="p3-note">Merlin doesn't keep transcripts, so after a reload it has the outline and the quoted lines only. Paste the call here and the page is written from all of it. Without it, the page is written from the outline.</p>
                <textarea className="p3-input" rows={3} value={call} onChange={(e) => setCall(e.target.value)} aria-label="The call, pasted again" placeholder="Paste the transcript or your notes" />
              </section>
            ) : null}
            {err ? <p className="p3-err" role="alert">{err}</p> : null}
            <button type="button" className="m-btn m-btn-primary p3-build" disabled={!!busy} onClick={() => void build()}>{busy ?? "Build the page"}</button>
          </aside>
        </div>
      </div>
    );

  /* ----- the page ----- */
  const move = (bid: string, d: -1 | 1) => {
    const ids = x.blocks.map((b) => b.id);
    const i = ids.indexOf(bid);
    if (i + d < 0 || i + d >= ids.length) return;
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    void patch({ order: ids });
  };
  return (
    <div className="p3-one">
      {head}
      <Stepper at={stepOf(v)} />
      {manual}
      {v.state === "live" ? (
        <div className="p3-ready live" role="status">
          <b>Live.</b> <span>{v.views ? `${v.views} ${v.views === 1 ? "view" : "views"} by the client.` : "Not opened yet."} Your own visits and previews are not counted.</span>
          <button type="button" className="p3-mini" onClick={() => setShare(true)}>Show the link</button>
          <button type="button" className="p3-mini" onClick={() => void mark("draft", "Back to draft. The old link no longer works.")}>Take back to draft</button>
          <button type="button" className="p3-mini" onClick={() => setSure({ title: "Mark it accepted?", body: "Use this when they agreed off Merlin. The link closes, the accepted version is fixed, and the pipeline moves to Won.", yes: "Mark accepted", run: () => void mark("accepted") })}>Mark accepted</button>
          <button type="button" className="p3-mini" onClick={() => setSure({ title: "Mark it declined?", body: "The link closes and the pipeline moves to Lost. You can move it back to draft later.", yes: "Mark declined", run: () => void mark("declined") })}>Mark declined</button>
        </div>
      ) : hard.length || soft.length ? (
        <div className={`p3-ready${hard.length ? "" : " clear"}`} role="status">
          <b>{hard.length ? `Ready check: ${hard.length} to confirm` : "Ready to share"}</b>
          {[...hard, ...soft].map((r) => (
            <button key={r.id} type="button" className={`m-chip ${r.soft ? "" : "gold"}`} onClick={() => fix(r.at)}>
              {r.soft ? null : <span className="dot" />}
              {r.label}
            </button>
          ))}
          {hard.length ? <span className="p3-ready-why">Share opens when these are settled. Present works now.</span> : null}
        </div>
      ) : (
        <div className="p3-ready clear" role="status"><b>Ready to share.</b> <span>Nothing goes out until you share the link yourself.</span>{v.state === "declined" || v.state === "expired" ? <button type="button" className="p3-mini" onClick={() => void mark("draft")}>Move back to draft</button> : null}</div>
      )}
      {err ? <p className="p3-err" role="alert">{err}</p> : null}
      {busy ? <p className="p3-busy" aria-live="polite">{busy}…</p> : null}
      {mode === "client" ? (
        <div className="p3-preview">
          <p className="p3-banner">Preview as the client. This is what {v.proposal.signer?.name || "they"} will see. It is not the live link and is not counted as a view.</p>
          <Page3 c={v.preview} pick={pick} onPick={setPick} title={v.proposal.title} prepared={v.proposal.updatedAt} openUntil={v.expiresAt} accept={<p className="p3-note">Accept and sign appears here for the client.</p>} />
        </div>
      ) : (
        <div className="p3-edit">
          <nav className="p3-blocks" aria-label="Blocks">
            <p className="m-eyebrow muted">Blocks</p>
            {x.blocks.map((b, i) => (
              <div
                key={b.id}
                className={`p3-blk${sel === b.id ? " on" : ""}${drag === b.id ? " drag" : ""}`}
                draggable={!locked}
                onDragStart={(e) => (setDrag(b.id), e.dataTransfer.setData("text/plain", b.id), (e.dataTransfer.effectAllowed = "move"))}
                onDragEnd={() => setDrag(null)}
                onDragOver={(e) => drag && drag !== b.id && e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!drag || drag === b.id) return;
                  const ids = x.blocks.map((q) => q.id).filter((q) => q !== drag);
                  ids.splice(ids.indexOf(b.id) + (x.blocks.findIndex((q) => q.id === drag) < i ? 1 : 0), 0, drag);
                  setDrag(null);
                  void patch({ order: ids });
                }}
              >
                <button type="button" onClick={() => (setSel(b.id), document.getElementById(`b-${b.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }))}>
                  {locked ? null : <span className="p3-grip" aria-hidden>⋮⋮</span>}
                  <span>{String(i + 1).padStart(2, "0")}</span>
                  {b.title}
                  {v.ready.some((r) => r.at === b.id || (b.kind === "investment" && (r.at === "money" || r.at === "term"))) ? <i className="dot" aria-label="to confirm" /> : null}
                </button>
                {locked ? null : (
                  <>
                    <button type="button" className="p3-mv" aria-label={`Move ${b.title} up`} disabled={i === 0} onClick={() => move(b.id, -1)}>↑</button>
                    <button type="button" className="p3-mv" aria-label={`Move ${b.title} down`} disabled={i === x.blocks.length - 1} onClick={() => move(b.id, 1)}>↓</button>
                  </>
                )}
              </div>
            ))}
            {locked ? null : <button type="button" className="p3-add" onClick={() => void patch({ addBlock: { title: "New section" } })}>+ Add a block</button>}
            <div className="p3-card p3-brand">
              <b>{v.proposal.company.name}</b>
              <div className="p3-swatches">{[v.preview.brand.cover, v.preview.brand.accent, v.preview.brand.ink, v.preview.brand.paper].map((c, i) => <i key={i} style={{ background: c }} title={c} />)}</div>
              <p className="p3-note">{x.brand?.source === "site" ? `Their look, read from ${x.brand.domain} (${x.brand.from.join(", ")}), contrast-checked.` : "Merlin's neutral look. Add their website to use their colours and logo."}</p>
              {locked ? null : <SiteForm site={x.site ?? ""} onSave={(s) => (setBusy("Reading their site"), void patch({ site: s }))} />}
            </div>
          </nav>
          <div className="p3-canvas">
            <Page3 c={v.preview} pick={pick} onPick={setPick} title={v.proposal.title} prepared={v.proposal.updatedAt} openUntil={v.expiresAt} onBlock={setSel} active={sel} accept={<p className="p3-note">Accept and sign appears here for the client.</p>} />
          </div>
          <aside className="p3-rail">
            {sel === "signer" ? signerCard : null}
            {block ? (
              <section className="p3-card p3-blockedit">
                <p className="m-eyebrow am">{block.title}</p>
                {block.kind === "investment" ? (
                  <MoneyEditor money={x.money} locked={locked} onSave={(m) => void patch({ money: m }, "Fees saved.")} />
                ) : block.kind === "proof" ? null : block.kind === "accept" ? (
                  <p className="p3-note">The client sees every fee here, then accepts with a code sent to their email and their typed name.</p>
                ) : (
                  <BlockForm key={block.id + v.proposal.rev} b={block} locked={locked} onSave={(p) => void patch({ block: { id: block.id, ...p } }, "Saved.")} onRemove={() => (setSel(null), void patch({ removeBlock: block.id }))} />
                )}
                {!locked && !["investment", "proof", "accept"].includes(block.kind) && v.ai !== "off" && v.ai !== "plan" ? (
                  <div className="p3-ask">
                    <label htmlFor="p3-ask">Ask Merlin</label>
                    <textarea id="p3-ask" className="p3-input" rows={2} value={askText} onChange={(e) => setAskText(e.target.value)} placeholder="Shorter. Lead with the board date." />
                    <button type="button" className="m-btn m-btn-sm m-btn-secondary" disabled={!!busy || !askText.trim()} onClick={async () => { setBusy("Merlin is rewriting it"); if (take(await api({ op: "ask", id, rev: v.proposal.rev, block: block.id, instruction: askText }))) setAskText(""); }}>Ask Merlin</button>
                  </div>
                ) : null}
              </section>
            ) : null}
            {block?.kind === "proof" || (!block && sel !== "signer") ? proofCard : null}
            {x.quotes.length ? (
              <section className="p3-card p3-quotes">
                <p className="m-eyebrow muted">From the call</p>
                {x.quotes.map((q, i) => (
                  <div key={i}>
                    <time>{q.at}</time>
                    <p><b>{q.who.split(" ")[0]}:</b> {q.text}</p>
                    {!locked && block && !["investment", "proof", "accept", "cover"].includes(block.kind) ? <button type="button" className="p3-mini" onClick={() => void patch({ useQuote: { block: block.id, quote: i } }, "Quote added.")}>Use as a quote</button> : null}
                  </div>
                ))}
                <p className="p3-note">Only you see these. The transcript stays private to you.</p>
              </section>
            ) : null}
            <section className="p3-card">
              <p className="m-eyebrow muted">What Merlin used</p>
              <div className="m-chips">{x.src.used.map((u) => <i key={u} className="m-chip">{u}</i>)}</div>
              {x.served?.given.length ? <p className="p3-note">Cases given to Merlin: {x.served.given.map((c) => c.title).join("; ")}.</p> : null}
              {x.served?.shown.length ? <p className="p3-note">Cases shown to the client: {x.served.shown.map((c) => c.title).join("; ")}.</p> : null}
              {x.removed.length ? <p className="p3-note">Taken out by the check: {x.removed.length} {x.removed.length === 1 ? "quote" : "quotes"} nobody said.</p> : null}
            </section>
            {logCard}
          </aside>
        </div>
      )}
      {present ? (
        <div className="p3-present" role="dialog" aria-modal="true" aria-label="Present">
          <div className="p3-present-bar"><span>Presenting. Picks made here are for the meeting only and are not saved or counted.</span><button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => setPresent(false)}>End</button></div>
          <Page3 c={v.preview} pick={pick} onPick={setPick} title={v.proposal.title} prepared={v.proposal.updatedAt} openUntil={v.expiresAt} accept={<p className="p3-note">{barWords(x.money, pick).big}. {barWords(x.money, pick).small}</p>} />
        </div>
      ) : null}
      {sure ? (
        <div className="p3-modal" role="alertdialog" aria-modal="true" aria-labelledby="p3-sure-h">
          <div className="p3-card">
            <h2 id="p3-sure-h">{sure.title}</h2>
            <p>{sure.body}</p>
            <div className="p3-go">
              <button type="button" className="m-btn m-btn-primary" autoFocus onClick={() => (sure.run(), setSure(null))}>{sure.yes}</button>
              <button type="button" className="m-btn m-btn-ghost" onClick={() => setSure(null)}>Cancel</button>
            </div>
          </div>
        </div>
      ) : null}
      {share && v.link ? (
        <div className="p3-modal" role="dialog" aria-modal="true" aria-labelledby="p3-share-h">
          <div className="p3-card">
            <h2 id="p3-share-h">Share it yourself</h2>
            <p>This is the client's link. Merlin has not sent it to anyone.</p>
            <div className="p3-link"><input className="p3-input" readOnly value={v.link} aria-label="The client's link" onFocus={(e) => e.target.select()} /><button type="button" className="m-btn m-btn-primary" onClick={() => void copy()}>Copy</button></div>
            <p className="p3-note">{v.proposal.signer?.name} confirms their email ({v.proposal.signer?.email}) with a code before accepting.{v.expiresAt ? ` Open until ${new Date(v.expiresAt).toLocaleDateString("en-US", { month: "long", day: "numeric" })}.` : ""}</p>
            {v.gmail && <button type="button" className="m-btn m-btn-secondary" onClick={() => void gmail()}>Send from your Gmail</button>}
            <button type="button" className="m-btn m-btn-ghost" onClick={() => setShare(false)}>Done</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SignerForm({ v, locked, onSave }: { v: View3; locked: boolean; onSave: (p: Patch3) => void }) {
  const s = v.proposal.signer;
  const [name, setName] = useState(s?.name ?? "");
  const [email, setEmail] = useState(s?.email ?? "");
  const [title, setTitle] = useState(s?.title ?? "");
  const [start, setStart] = useState(v.p3.start ?? "");
  const [days, setDays] = useState(v.p3.daysAWeek ?? "");
  return (
    <div className="p3-form">
      <label>Signer's name <input className="p3-input" value={name} disabled={locked} onChange={(e) => setName(e.target.value)} /></label>
      <label>Signer's email <input className="p3-input" type="email" value={email} disabled={locked} onChange={(e) => setEmail(e.target.value)} placeholder="to confirm" /></label>
      <label>Their title <input className="p3-input" value={title} disabled={locked} onChange={(e) => setTitle(e.target.value)} /></label>
      <label>Start date <input className="p3-input" value={start} disabled={locked} onChange={(e) => setStart(e.target.value)} placeholder="to confirm" /></label>
      <label>Time <input className="p3-input" value={days} disabled={locked} onChange={(e) => setDays(e.target.value)} placeholder="2.5 days a week" /></label>
      {locked ? null : <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => onSave({ signer: { name, email, title }, start, daysAWeek: days })}>Save</button>}
    </div>
  );
}
function SiteForm({ site, onSave }: { site: string; onSave: (s: string) => void }) {
  const [s, setS] = useState(site);
  return (
    <div className="p3-site"><input className="p3-input" value={s} onChange={(e) => setS(e.target.value)} placeholder="their-site.com" aria-label="The client's website" /><button type="button" className="p3-mini" disabled={!s.trim()} onClick={() => onSave(s)}>Read their look</button></div>
  );
}
function BlockForm({ b, locked, onSave, onRemove }: { b: P3Block; locked: boolean; onSave: (p: { heading: string; body: string; notes: string }) => void; onRemove: () => void }) {
  const [heading, setHeading] = useState(b.heading);
  const [body, setBody] = useState(b.body);
  const [notes, setNotes] = useState(b.notes ?? "");
  const dirty = heading !== b.heading || body !== b.body || notes !== (b.notes ?? "");
  return (
    <div className="p3-form">
      <label>Headline <input className="p3-input" value={heading} disabled={locked} onChange={(e) => setHeading(e.target.value)} /></label>
      <label>Words <textarea className="p3-input" rows={8} value={body} disabled={locked} onChange={(e) => setBody(e.target.value)} placeholder='Write this section. Start a line with "- " for a bullet.' /></label>
      <label>Presenter notes, only you see these <textarea className="p3-input" rows={2} value={notes} disabled={locked} onChange={(e) => setNotes(e.target.value)} /></label>
      {locked ? null : (
        <div className="p3-go">
          <button type="button" className="m-btn m-btn-sm m-btn-primary" disabled={!dirty} onClick={() => onSave({ heading, body, notes })}>Save</button>
          {b.kind === "cover" ? null : <button type="button" className="m-btn m-btn-sm m-btn-ghost" onClick={onRemove}>Remove block</button>}
        </div>
      )}
    </div>
  );
}

export function Proposals3({ list, initial, onLegacy, onSub, reload }: { list: ProposalsView; initial: string | null; onLegacy: (id: string) => void; onSub?: (t: string | null) => void; reload: () => void }) {
  const [cur, setCur] = useState<{ v: View3; text: string } | null>(null);
  const [loading, setLoading] = useState(!!initial);
  useEffect(() => {
    if (!initial) return;
    void fetch(`/api/proposals3?id=${encodeURIComponent(initial)}`).then((r) => r.json()).then((v) => (v.error ? null : setCur({ v, text: "" }))).catch(() => null).finally(() => setLoading(false));
  }, [initial]);
  const body = useMemo(() => {
    if (loading) return <div className="p3-wait" aria-busy="true" />;
    if (cur) return <One key={cur.v.proposal.id} first={cur.v} callText={cur.text} onBack={() => (setCur(null), reload())} onSub={onSub} />;
    return <Intake list={list} onOpen={(v, text) => setCur({ v, text })} onLegacy={onLegacy} />;
  }, [cur, loading, list, onLegacy, onSub, reload]);
  return <div className="ui3 p3">{body}</div>;
}
