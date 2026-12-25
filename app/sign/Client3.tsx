"use client";

/**
 * The client's proposal page, rebuilt (RN_PROPOSALS3). The END CLIENT's own brand leads (their
 * colours and logo, read from their site and contrast-checked on the server); the member is the
 * author (name, title, initials). A slim top bar (contents, the title, the live total, Accept), the
 * contents down the left with the sender's card under it (a drawer on a phone), a full-bleed cover
 * in the client's colours, and on a phone a bar at the foot with the total and Accept. The client can turn add-ons on and off and sees the total change, and reads every fee
 * before accepting: each period, one-time fees, credits, what is due at signing, the term and the
 * total scheduled fees. Accepting is the existing signing: a code to their email, the consent,
 * their typed name. All sums come from lib/proposals/p3/money.ts, the same code the server uses.
 *
 * BuyerPage (the shell) and Page3 (the blocks, with each block's look and layout) draw the page from
 * the client payload alone (Client3: built on the server from an allow-list). The member's "Preview
 * as the client" and Present render the same BuyerPage, so they show exactly what a client gets.
 *
 * Reading activity (Deal desk): only the live link's page (ClientPage) reads it, with the signing
 * page's own hook (activity.tsx): each block is a [data-section] with its own id, each plan card a
 * [data-option], and the page tells the sender of a pick, an add-on ticked or unticked, the accept
 * form opened and the signed PDF downloaded. The notice near the foot says so in plain words.
 * Previews and Present draw the same blocks but never send anything, and the server never counts
 * the member's own visits (lib/close/server.ts recordBeacon).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import "@fontsource-variable/plus-jakarta-sans/wght.css";
import type { SignerView } from "@/lib/proposals/types";
import type { Client3 } from "@/lib/proposals/p3/types";
import { PER, defaultPick, money$, totals, type Money, type MoneyPick } from "@/lib/proposals/p3/money";
import { QuoteView, TotalWidget } from "../post/proposals3/quote/QuoteBlock";
import { SignView } from "./Sign";
import { ActivityNotice, useProposalActivity } from "./activity";
import { Rich, inline, itemsOf } from "../post/proposals3/rich";
import { signerNameOk, signerNameProblem, tidySignerName } from "@/lib/signerName";
import "./client3.css";
import "./page3.css";
import { LookFonts, Lockup, lookClass, lookVars } from "./Look";
import { SentWithLine } from "./SentWith";

const NETWORK = "Merlin couldn't be reached. Check your connection and try again.";
/** The signer's name: any real name, one word or more (lib/signerName.ts). A refused one is explained next to the field. */
const NAME_RE = { test: signerNameOk };
async function call<T = SignerView>(body: Record<string, unknown>): Promise<T & { error?: string }> {
  try {
    const r = await fetch("/api/sign", { method: "POST", headers: { "Content-Type": "application/json", "x-rn-answer": "soft" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? j : { ...j, error: j.error || "That didn't go through. Try again." };
  } catch {
    return { error: NETWORK } as T & { error: string };
  }
}
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "");
const moneyOf = (c: Client3): Money => ({ ...c.money, rows: c.money.rows.map((r) => ({ ...r, source: "" })) });

/** The bar's two lines: the first period's fee, and what else. Never a fee times the term as the headline. */
export function barWords(m: Money, pick: MoneyPick): { big: string; small: string } {
  const t = totals(m, pick);
  const next = t.periods[1] ?? t.after[0];
  const step = next ? `then ${money$(next.amount)} from month ${next.from}` : "";
  const e = t.every[0];
  return {
    big: t.firstMonth ? `${money$(t.firstMonth)} a month` : e ? `${money$(e.amount)} ${PER[e.cadence]}` : `${money$(t.onceTotal)} once`,
    small: [step, (t.firstMonth || e) && t.onceTotal ? `+ ${money$(t.onceTotal)} once` : "", `${money$(t.dueAtSigning)} due at signing`, t.termTotal !== null ? `${money$(t.termTotal)} for the term` : ""].filter(Boolean).join(" · "),
  };
}
/** What a block is called in the contents: its headline, else its label. */
export const blockName = (b: { heading: string; title: string }, title = "") => (b.heading || title || b.title).replace(/\s+/g, " ").trim();

type CBlock = Client3["blocks"][number];
/** The accordion of a timeline: one step open at a time. */
function Steps({ items }: { items: { title: string; text: string }[] }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className="pe-acc">
      {items.map((it, i) => (
        <div key={i} className={`pe-acc-item${open === i ? " open" : ""}`}>
          <div className="pe-acc-head">
            <button type="button" className="pe-acc-tog" aria-expanded={open === i} aria-label={open === i ? `Close ${it.title}` : `Open ${it.title}`} onClick={() => setOpen(open === i ? null : i)}>▸</button>
            <button type="button" className="pe-acc-title" onClick={() => setOpen(open === i ? null : i)}>{it.title}</button>
          </div>
          {open === i && it.text ? <div className="pe-acc-body">{inline(it.text)}</div> : null}
        </div>
      ))}
    </div>
  );
}

/** A block's look as classes and the picture behind it: the same for the editor and the client. */
export function blockLook(b: Pick<CBlock, "kind" | "style">): { className: string; style?: React.CSSProperties } {
  const st = b.style ?? {};
  const bg = b.kind === "cover" && !st.bg ? "cover" : st.bg === "image" && !st.image ? "paper" : st.bg ?? "paper";
  return { className: `pe-block bg-${bg} w-${st.width ?? "normal"} sp-${st.space ?? "m"}`, ...(bg === "image" ? { style: { backgroundImage: `linear-gradient(rgba(10,16,13,.45), rgba(10,16,13,.45)), url(${st.image})` } } : {}) };
}

export interface Body3 {
  c: Client3;
  b: CBlock;
  pick: MoneyPick;
  onPick?: (p: MoneyPick) => void;
  locked?: boolean;
  title: string;
  prepared: string | null;
  openUntil: string | null;
  /** What stands in the pricing block (the editor passes its quote editor); absent, the client's read-only quote. */
  quote?: React.ReactNode;
  /** What stands in the accept block: the e-sign form on the live link, the settings in the editor. */
  accept?: React.ReactNode;
}
/** The inside of one block, read only, drawn from the client payload alone. */
export function BlockBody({ c, b, pick, onPick, locked, title, prepared, openUntil, quote, accept }: Body3) {
  const m = useMemo(() => moneyOf(c), [c]);
  if (b.kind === "cover")
    return (
      <div className="pe-in pe-cover-in">
        <p className="pe-cover-who">{c.brand.logo ? <img src={c.brand.logo} alt={`${c.company} logo`} /> : null}{b.bare ? "Proposal" : `${c.role} proposal`}</p>
        <h1 className="pe-h">{b.heading || title}</h1>
        {b.body ? <div className="pe-body"><Rich text={b.body} /></div> : null}
        <p className="pe-prepared">
          Prepared for {c.company || "your client"}
          <br />
          Prepared by {c.author.name}
          {c.author.firm && c.author.firm !== c.author.name ? `, ${c.author.firm}` : c.author.title ? `, ${c.author.title}` : ""}
        </p>
        {prepared || openUntil ? (
          <p className="pe-dates">
            {prepared ? day(prepared) : ""}
            {prepared && openUntil ? c.brand.page ? <i> · </i> : " · " : ""}
            {openUntil ? c.brand.page ? <span>{`Open until ${day(openUntil)}`}</span> : `Open until ${day(openUntil)}` : ""}
          </p>
        ) : null}
      </div>
    );
  if (b.kind === "proof")
    return (
      <div className="pe-in">
        <p className="pe-label">{b.title}</p>
        {b.heading ? <h2 className="pe-h">{b.heading}</h2> : null}
        <div className="pe-stories">
          {c.proof.map((p) => (
            <article key={p.title}>
              <p className="pe-story-who">{p.client}</p>
              <h3>{p.title}</h3>
              <p>{p.story}</p>
              {p.outs.length ? <ul>{p.outs.map((o) => <li key={o.k}><span>{o.k}</span><b>{o.was ? `${o.was} to ` : ""}{o.now}</b></li>)}</ul> : null}
            </article>
          ))}
        </div>
      </div>
    );
  if (b.kind === "investment" || b.kind === "accept")
    return (
      <div className="pe-mount">
        <div className="c3" style={{ background: "transparent" }}>
          <div className={`c3-block c3-${b.kind}`}>
            <p className="c3-eyebrow">{b.title}</p>
            {b.heading ? <h2>{b.heading}</h2> : null}
            {b.kind === "investment" ? (
              <>
                <hr className="c3-rule" />
                {quote ?? <QuoteView m={m} role={c.role} pick={pick} onPick={onPick} locked={locked} />}
              </>
            ) : (
              accept
            )}
          </div>
        </div>
      </div>
    );
  const layout = b.layout ?? "text";
  const { lead, items } = layout === "text" || layout === "title" ? { lead: "", items: [] } : itemsOf(b.body);
  return (
    <div className={`pe-in pe-l-${layout}`}>
      {layout === "title" || b.bare ? null : <p className="pe-label">{b.title}</p>}
      {b.heading && (layout === "title" || b.bare || b.heading.trim().toLowerCase() !== b.title.trim().toLowerCase()) ? <h2 className="pe-h">{b.heading}</h2> : null}
      {layout === "timeline" ? (
        <>
          {lead ? <div className="pe-lead"><Rich text={lead} /></div> : null}
          <Steps items={items} />
        </>
      ) : layout === "features" ? (
        <div className="pe-grid">
          {lead ? <div className="pe-lead"><Rich text={lead} /></div> : null}
          {items.map((it, i) => <div key={i} className="pe-cell"><h3>{it.title}</h3><p>{inline(it.text)}</p></div>)}
        </div>
      ) : layout === "bio" ? (
        <div className="pe-bio">
          <div className="pe-bio-who"><span className="pe-avatar" aria-hidden>{c.author.initials}</span><div><b>{c.author.name}</b><span>{c.author.title}{c.author.firm ? `, ${c.author.firm}` : ""}</span></div></div>
          {lead ? <div className="pe-lead"><Rich text={lead} /></div> : null}
          {items.map((it, i) => <div key={i} className="pe-bio-row"><h3>{it.title}</h3><p>{inline(it.text)}</p></div>)}
        </div>
      ) : b.body ? (
        <div className="pe-body"><Rich text={b.body} /></div>
      ) : null}
      {b.quotes.length ? <div className="pe-quotes">{b.quotes.map((q) => <blockquote key={q.text}><p>“{q.text}”</p>{q.who ? <cite>{q.who}</cite> : null}</blockquote>)}</div> : null}
    </div>
  );
}

/** The client's colours as the page's variables. */
export const brandVars = (c: Client3) => ({ "--c-cover": c.brand.cover, "--c-on-cover": c.brand.onCover, "--c-accent": c.brand.accent, "--c-on-accent": c.brand.onAccent, "--c-ink": c.brand.ink, "--c-paper": c.brand.paper, ...lookVars(c.brand.page) }) as React.CSSProperties;
/**
 * The page: every block with its look and layout. `quote` and `accept` are what stands in the pricing
 * and the accept blocks; with no `quote` the pricing block is the client's read-only quote.
 */
export function Page3(p: Omit<Body3, "b">) {
  const { c } = p;
  return (
    <div className={`pe-canvas${lookClass(c.brand.page)}`} style={brandVars(c)}>
      {c.blocks.map((b) => {
        if (b.kind === "proof" && !c.proof.length) return null;
        const look = blockLook(b);
        return (
          <section key={b.id} id={`b-${b.id}`} data-kind={b.kind} data-section={b.id} data-section-title={blockName(b, b.kind === "cover" ? p.title : "").slice(0, 60)} className={look.className} style={look.style}>
            <BlockBody {...p} b={b} />
          </section>
        );
      })}
    </div>
  );
}

/**
 * The whole client page: the slim top bar (contents, the title, the live total, Accept), the contents
 * with the sender's card, the page, and on a phone the foot bar. The live link, "Preview as the
 * client" and Present all draw this one component from the same payload, so they cannot differ.
 */
export function BuyerPage({ c, title, prepared, openUntil, pick, onPick, open, onAccept, accept, foot = true, children, className, notice, sentWith }: { c: Client3; title: string; prepared: string | null; openUntil: string | null; pick: MoneyPick; onPick?: (p: MoneyPick) => void; open: boolean; onAccept: () => void; accept: React.ReactNode; foot?: boolean; children?: React.ReactNode; className?: string; /** The live link's line on reading activity, under the page. */ notice?: React.ReactNode; /** "Sent with Merlin" under the page (lib/sentWith.ts): false when the sender turned it off on Ultra, absent in the member's own editor. */ sentWith?: boolean }) {
  const m = useMemo(() => moneyOf(c), [c]);
  const [toc, setToc] = useState<boolean | null>(null);
  const [at, setAt] = useState<string | null>(c.blocks[0]?.id ?? null);
  const [mail, setMail] = useState<null | "open" | "copied">(null);
  const root = useRef<HTMLDivElement | null>(null);
  const shown = c.blocks.filter((b) => b.kind !== "proof" || c.proof.length);
  // The contents mark the block being read.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined" || !root.current) return;
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setAt(e.target.id.slice(2))), { rootMargin: "-18% 0px -70% 0px" });
    root.current.querySelectorAll(".pe-block").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [c]);
  const narrow = () => (root.current?.clientWidth ?? window.innerWidth) < 900;
  const go = (id: string | undefined) => (id && root.current?.querySelector(`#b-${CSS.escape(id)}`)?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }), setToc((t) => (t === true && narrow() ? null : t)));
  const bar = barWords(m, pick);
  return (
    <div ref={root} className={`c3-shell${toc === true ? " c3-toc-yes" : toc === false ? " c3-toc-no" : ""}${className ? ` ${className}` : ""}${lookClass(c.brand.page)}`} style={{ ...brandVars(c), background: c.brand.paper }}>
      {c.brand.page ? <LookFonts fonts={c.brand.page.fonts} /> : null}
      <header className="c3-top">
        <button type="button" className="c3-icon c3-menu" aria-label="Contents" aria-controls="c3-toc" onClick={() => setToc((t) => (t === null ? narrow() : !t))}>
          <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden><path d="M3 5.5h14M3 10h14M3 14.5h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
        </button>
        {c.brand.page ? <Lockup page={c.brand.page} /> : <b className="c3-top-title">{title}</b>}
        {open ? (
          <div className="c3-top-r">
            <span><b>{bar.big}</b><small>{bar.small}</small></span>
            <button type="button" className="c3-btn" onClick={onAccept}>Accept</button>
          </div>
        ) : null}
      </header>
      <nav id="c3-toc" className="c3-toc" aria-label="Contents">
        <ol>
          {shown.map((b) => (
            <li key={b.id}>
              <button type="button" aria-current={at === b.id ? "true" : undefined} className={at === b.id ? "on" : ""} onClick={() => go(b.id)}>
                {blockName(b, b.kind === "cover" ? title : "")}
              </button>
            </li>
          ))}
        </ol>
        <div className="c3-sender">
          <span className="c3-avatar" aria-hidden>{c.author.initials}</span>
          <div>
            <small>{c.author.firm || c.author.title}</small>
            <b>{c.author.name}</b>
          </div>
          {c.author.email ? (
            <button type="button" className="c3-icon" aria-label={`Email ${c.author.name}`} aria-expanded={!!mail} onClick={() => setMail(mail ? null : "open")}>
              <svg viewBox="0 0 20 20" width="19" height="19" aria-hidden><rect x="2.5" y="4.5" width="15" height="11" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M3 5.5l7 5.5 7-5.5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
            </button>
          ) : null}
          {mail && c.author.email ? (
            <div className="c3-mail" role="status">
              <a href={`mailto:${c.author.email}`}>{c.author.email}</a>
              <button type="button" className="c3-link" onClick={() => void navigator.clipboard?.writeText(c.author.email!).then(() => setMail("copied"), () => undefined)}>{mail === "copied" ? "Copied" : "Copy"}</button>
            </div>
          ) : null}
        </div>
      </nav>
      {toc === true ? <button type="button" className="c3-scrim" aria-label="Close contents" onClick={() => setToc(null)} /> : null}
      <main className="c3-main">
        <Page3 c={c} pick={pick} onPick={onPick} locked={!open} title={title} prepared={prepared} openUntil={openUntil} accept={accept} />
        {notice ? <div className="c3-notice">{notice}</div> : null}
        {sentWith !== undefined ? (
          <div className="c3-sentwith">
            <SentWithLine src="proposal" on={sentWith} />
          </div>
        ) : null}
      </main>
      {open && foot ? (
        <div className="c3-bar">
          <div>
            <b>{bar.big}</b>
            <span>{bar.small}</span>
          </div>
          <button type="button" className="c3-btn" onClick={onAccept}>Accept</button>
        </div>
      ) : null}
      {children}
    </div>
  );
}

/** The big Accept button with a small figure for each person on the agreement under it. */
export function AcceptButton({ people, onClick, disabled, label = "Accept" }: { people: string[]; onClick?: () => void; disabled?: boolean; label?: string }) {
  return (
    <div className="c3-acc-btn">
      <button type="button" className="c3-btn c3-big" onClick={onClick} disabled={disabled}>
        {label}
      </button>
      <ul aria-label="Who is on the agreement">
        {people.map((n, i) => (
          <li key={`${n}${i}`} title={n || "Signer to confirm"}>
            <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden>
              <circle cx="8" cy="5.4" r="2.6" fill="currentColor" />
              <path d="M3 13.5c.6-2.6 2.5-4 5-4s4.4 1.4 5 4z" fill="currentColor" />
            </svg>
            <span>{n || "Signer"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** /sign/<token>: loads the link once. A rebuilt proposal gets this page; anything else the signing page as it was. */
export function SignGate({ token }: { token: string }) {
  const [v, setV] = useState<(SignerView & { error?: string }) | null>(null);
  useEffect(() => {
    void call({ token, op: "view" }).then(setV);
  }, [token]);
  if (!v) return <div className="c3-wait" aria-busy="true" />;
  if (!v.error && v.doc?.p3) return <ClientPage token={token} first={v} />;
  return <SignView token={token} first={v} />;
}

function ClientPage({ token, first }: { token: string; first: SignerView }) {
  const [v, setV] = useState(first);
  const c = v.doc.p3!;
  const m = useMemo(() => moneyOf(c), [c]);
  const [pick, setPick] = useState<MoneyPick>(() => (v.choice ? { optionId: v.choice.optionId === "base" ? null : v.choice.optionId, on: v.choice.addOnIds } : defaultPick(m)));
  const [step, setStep] = useState<null | "form" | "code" | "decline">(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [agree, setAgree] = useState(false);
  const [terms, setTerms] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const head = useRef<HTMLHeadingElement | null>(null);
  const open = v.status === "open";
  const choice = { optionId: pick.optionId ?? m.options?.[0]?.id ?? "base", addOnIds: pick.on };
  const needTerms = !!c.accept?.agreeTerms && !!c.accept.hasTerms;
  const acceptId = c.blocks.find((b) => b.kind === "accept")?.id;
  // Reading activity, for the sender only (activity.tsx): while it is open; once signed, only a download of the signed PDF.
  const track = useProposalActivity(token, { enabled: open || v.status === "signed", mode: v.status === "signed" ? "downloads" : "read" });
  useEffect(() => {
    if (step === "code" || step === "decline") head.current?.focus();
  }, [step]);
  const run = async (body: Record<string, unknown>, then?: (r: SignerView) => void) => {
    setBusy(true);
    setErr(null);
    const r = await call({ token, ...body });
    setBusy(false);
    if (r.error) return setErr(r.error);
    if ((r as SignerView).doc) setV(r as SignerView);
    then?.(r as SignerView);
  };
  const onPick = (p: MoneyPick) => {
    // What changed: a plan card picked, an add-on ticked or unticked (told to the sender, by id; the server names them from the page).
    if (open) {
      if (p.optionId && p.optionId !== pick.optionId) track.picked(p.optionId, m.options?.find((o) => o.id === p.optionId)?.name);
      for (const a of p.on) if (!pick.on.includes(a)) track.addon(a, true);
      for (const a of pick.on) if (!p.on.includes(a)) track.addon(a, false);
    }
    setPick(p);
    if (open) void call({ token, op: "choose", choice: { optionId: p.optionId ?? m.options?.[0]?.id ?? "base", addOnIds: p.on } });
  };
  const go = (id: string | undefined) => id && document.getElementById(`b-${id}`)?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  const start = () => {
    setErr(null);
    if (step !== "form") track.formOpened();
    setStep("form");
    go(acceptId);
  };
  // Enter in the 6-digit code field does what the button under it does, once all 6 digits are in.
  const codeEnter = (e: React.KeyboardEvent<HTMLInputElement>, go: () => void) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (!busy && code.length === 6) go();
  };
  const sign = () => run({ op: "sign", name: tidySignerName(name), consent: true, hash: v.hash, choice }, () => setStep(null));
  // The form first; then the code to their email (once), then the signing itself.
  const submit = () => {
    if (v.codeVerified) return void sign();
    setStep("code");
    if (!v.codeSent) void run({ op: "code" });
  };
  // Why the name can't be a signature yet, said next to the field; and why Accept is off, said by the button. Never off in silence.
  const nameNo = name.trim() ? signerNameProblem(name) : null;
  const ready = agree && (!needTerms || terms) && NAME_RE.test(name.trim());
  const whyNot = ready ? null : !name.trim() ? "Type your name above to accept." : nameNo ? "Fix your name above to accept." : !agree ? "Tick the box above to accept." : "Tick both boxes above to accept.";
  const people = [v.signer.name, ...(c.accept?.also ?? [])];
  const status =
    v.status === "signed" ? (
      <div className="c3-done">
        <h3>Accepted{v.signedAt ? ` on ${day(v.signedAt)}` : ""}.</h3>
        <p>{v.awaitingMember ? `${c.author.name} countersigns next. You'll both get the signed copy by email.` : "It is signed by both sides. The signed copy is in your email."}</p>
        {v.sealed ? <a href={v.sealed.pdf} data-tracked-download onClick={() => track.downloaded()}>Download the signed PDF</a> : v.copyUrl ? <a href={v.copyUrl}>See the signed copy</a> : null}
      </div>
    ) : v.status === "declined" ? (
      <div className="c3-done"><h3>You declined this proposal.</h3><p>{c.author.name} has been told. Nothing else happens.</p></div>
    ) : v.status === "expired" ? (
      <div className="c3-done"><h3>This proposal has closed.</h3><p>It was open until {day(v.expiresAt)}. Ask {c.author.name} for a new link.</p></div>
    ) : v.status !== "open" ? (
      <div className="c3-done"><h3>This link no longer works.</h3><p>{c.author.name} changed or withdrew it. Ask them for the new one.</p></div>
    ) : null;
  const acceptNode =
    status ??
    (step === "form" ? (
      <form className="c3-form" onSubmit={(e) => (e.preventDefault(), ready && !busy && submit())}>
        <button type="button" className="c3-x" aria-label="Close" onClick={() => setStep(null)}>×</button>
        <span className="c3-form-tick" aria-hidden>
          <svg viewBox="0 0 16 16" width="22" height="22"><path d="M3 8.5l3.2 3L13 4.8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </span>
        <h3>Accept</h3>
        <p className="c3-form-lede">To accept this proposal, fill in the form and tap the button below.</p>
        <label htmlFor="c3-name">Name</label>
        <input id="c3-name" className="c3-input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Your name" aria-invalid={!!nameNo} aria-describedby={nameNo ? "c3-name-why" : undefined} />
        {nameNo ? <p id="c3-name-why" className="c3-err c3-name-why" role="alert" data-name-why>{nameNo}</p> : null}
        <label htmlFor="c3-email">Email</label>
        <input id="c3-email" className="c3-input" value={v.emailHint} readOnly aria-describedby="c3-email-n" />
        <small id="c3-email-n">The address this proposal was sent to. Merlin sends it a 6-digit code to confirm it's you.</small>
        <label htmlFor="c3-org">Organization</label>
        <input id="c3-org" className="c3-input" value={c.company} readOnly />
        <label id="c3-sig-l">E-signature</label>
        <div className={`c3-sig${NAME_RE.test(name.trim()) ? " on" : ""}`} role="img" aria-labelledby="c3-sig-l" aria-label={NAME_RE.test(name.trim()) ? `Signed: ${tidySignerName(name)}` : "Type your name above to sign"}>
          {NAME_RE.test(name.trim()) ? tidySignerName(name) : "Type your name above to sign"}
        </div>
        {people.length > 1 ? <small>Signing for {c.company}: {v.signer.name}. Also named on the agreement: {people.slice(1).join(", ")}.</small> : null}
        <p className="c3-form-sub">What you're accepting</p>
        <TotalWidget m={m} pick={pick} compact />
        <label className="c3-consent">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          <span>{v.consent}</span>
        </label>
        {needTerms ? (
          <label className="c3-consent">
            <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
            <span>I have read and agree to the terms in this proposal.</span>
          </label>
        ) : null}
        <button type="submit" className="c3-btn c3-wide" disabled={busy || !ready} aria-describedby={whyNot ? "c3-why" : undefined}>Accept</button>
        {whyNot ? <p id="c3-why" className="c3-why" data-why-not>{whyNot}</p> : null}
        {err ? <p className="c3-err" role="alert">{err}</p> : null}
        <p className="c3-secured">Signed with Merlin: an email code, your typed name, and a sealed copy for both sides.</p>
      </form>
    ) : (
      <>
        <AcceptButton people={people} onClick={start} />
        <button type="button" className="c3-link" onClick={() => (setErr(null), setStep("decline"))}>Decline</button>
      </>
    ));
  return (
    <BuyerPage c={c} title={v.doc.title} prepared={v.doc.preparedAt} openUntil={v.expiresAt} pick={pick} onPick={onPick} open={open} onAccept={start} accept={acceptNode} foot={!step} sentWith={v.sentWith ?? true} notice={open ? <ActivityNotice sender={c.author.name} /> : v.status === "signed" && v.sealed ? <ActivityNotice sender={c.author.name} signed /> : null}>
      {step === "code" || step === "decline" ? (
        <div className={`c3-sheet${lookClass(c.brand.page)}`} role="dialog" aria-modal="true" aria-labelledby="c3-sheet-h" style={{ "--c-accent": c.brand.accent, "--c-on-accent": c.brand.onAccent, "--c-ink": c.brand.ink, ...lookVars(c.brand.page) } as React.CSSProperties}>
          <div className="c3-sheet-in">
            <button type="button" className="c3-x" aria-label="Close" onClick={() => setStep(step === "code" ? "form" : null)}>×</button>
            {step === "code" ? (
              <>
                <h2 id="c3-sheet-h" tabIndex={-1} ref={head}>Confirm it's you</h2>
                <p>Merlin sent a 6-digit code to {v.emailHint}. Type it here and your acceptance is signed as {name.trim()}.</p>
                <input className="c3-input c3-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} onKeyDown={(e) => codeEnter(e, () => void run({ op: "verify", code }, (r) => r.codeVerified && void sign()))} aria-label="6-digit code" data-code-enter />
                <button type="button" className="c3-btn" disabled={busy || code.length !== 6} onClick={() => void run({ op: "verify", code }, (r) => r.codeVerified && void sign())}>Confirm and sign</button>
                <button type="button" className="c3-link" disabled={busy} onClick={() => void run({ op: "code" })}>Send a new code</button>
              </>
            ) : (
              <>
                <h2 id="c3-sheet-h" tabIndex={-1} ref={head}>Decline this proposal</h2>
                {v.codeVerified ? null : (
                  <>
                    <p>First confirm it's you. {v.codeSent ? `Merlin sent a 6-digit code to ${v.emailHint}.` : `Merlin sends a 6-digit code to ${v.emailHint}.`}</p>
                    <input className="c3-input c3-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} onKeyDown={(e) => codeEnter(e, () => void run({ op: "verify", code }))} aria-label="6-digit code" data-code-enter />
                    <button type="button" className="c3-link" disabled={busy} onClick={() => void run(code.length === 6 ? { op: "verify", code } : { op: "code" })}>{code.length === 6 ? "Confirm the code" : v.codeSent ? "Send a new code" : "Send the code"}</button>
                  </>
                )}
                <label className="c3-label" htmlFor="c3-why">A reason, if you want to give one</label>
                <textarea id="c3-why" className="c3-input" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
                <button type="button" className="c3-btn" disabled={busy || !v.codeVerified} onClick={() => void run({ op: "decline", reason }, () => setStep(null))}>Decline</button>
              </>
            )}
            {err ? <p className="c3-err" role="alert">{err}</p> : null}
          </div>
        </div>
      ) : null}
    </BuyerPage>
  );
}
