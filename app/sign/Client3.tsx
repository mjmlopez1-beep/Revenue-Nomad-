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
 * Page3 draws the page from the client payload alone (Client3: built on the server from an
 * allow-list), so the member's "Preview as the client" and Present show exactly what a client gets.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import "@fontsource-variable/fraunces/full.css";
import "@fontsource-variable/geist/wght.css";
import type { SignerView } from "@/lib/proposals/types";
import type { Client3 } from "@/lib/proposals/p3/types";
import { PER, defaultPick, money$, totals, type Money, type MoneyPick } from "@/lib/proposals/p3/money";
import { QuoteView, TotalWidget } from "../post/proposals3/quote/QuoteBlock";
import { SignView } from "./Sign";
import "./client3.css";

const NETWORK = "We couldn't reach the server. Check your connection and try again.";
const NAME_RE = /^\p{L}[\p{L}'’.-]*(?: +\p{L}[\p{L}'’.-]*)+$/u;
async function call<T = SignerView>(body: Record<string, unknown>): Promise<T & { error?: string }> {
  try {
    const r = await fetch("/api/sign", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? j : { ...j, error: j.error || "That didn't go through. Try again." };
  } catch {
    return { error: NETWORK } as T & { error: string };
  }
}
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "");
const moneyOf = (c: Client3): Money => ({ ...c.money, rows: c.money.rows.map((r) => ({ ...r, source: "" })) });

function Body({ text }: { text: string }) {
  const out: React.ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) out.push(<ul key={`u${out.length}`}>{list.map((l, i) => <li key={i}>{l}</li>)}</ul>);
    list = [];
  };
  for (const raw of text.split("\n")) {
    const l = raw.trim();
    if (!l) flush();
    else if (/^[-•]\s+/.test(l)) list.push(l.replace(/^[-•]\s+/, ""));
    else flush(), out.push(<p key={`p${out.length}`}>{l}</p>);
  }
  flush();
  return <>{out}</>;
}

/** The bar's two lines: the first period's fee, and what else. Never a fee times the term as the headline. */
export function barWords(m: Money, pick: MoneyPick): { big: string; small: string } {
  const t = totals(m, pick);
  const step = t.periods.length > 1 ? `then ${money$(t.periods[1].amount)} from month ${t.periods[1].from}` : "";
  const e = t.every[0];
  return {
    big: t.firstMonth ? `${money$(t.firstMonth)} a month` : e ? `${money$(e.amount)} ${PER[e.cadence]}` : `${money$(t.onceTotal)} once`,
    small: [step, (t.firstMonth || e) && t.onceTotal ? `+ ${money$(t.onceTotal)} once` : "", `${money$(t.dueAtSigning)} due at signing`, t.termTotal !== null ? `${money$(t.termTotal)} for the term` : ""].filter(Boolean).join(" · "),
  };
}
/** What a block is called in the contents: its headline, else its label. */
export const blockName = (b: { heading: string; title: string }, title = "") => (b.heading || title || b.title).replace(/\s+/g, " ").trim();

/** The editor's hooks into the page: text typed in place, the controls over a block, and what sits between two blocks. */
export interface Edit3 {
  onText: (id: string, field: "heading" | "body", value: string) => void;
  controls: (id: string, index: number) => React.ReactNode;
  between: (id: string) => React.ReactNode;
}
/**
 * The page. `quote` and `accept` are what stands in the pricing and the accept blocks: the editor
 * passes its own (the quote editor, the accept settings), the client's page passes the e-sign form;
 * with no `quote` the pricing block is the client's read-only quote.
 */
export function Page3({ c, pick, onPick, locked, title, prepared, openUntil, accept, quote, onBlock, active, edit }: { c: Client3; pick: MoneyPick; onPick?: (p: MoneyPick) => void; locked?: boolean; title: string; prepared: string | null; openUntil: string | null; accept?: React.ReactNode; quote?: React.ReactNode; onBlock?: (id: string) => void; active?: string | null; edit?: Edit3 }) {
  // In the editor a headline and a block's words are typed where they stand; saved when the caret leaves.
  const ed = (id: string, field: "heading" | "body") => (edit ? { contentEditable: true, suppressContentEditableWarning: true, spellCheck: true, "data-ph": field === "heading" ? "Headline" : "Write here. Start a line with - for a bullet.", onBlur: (e: React.FocusEvent<HTMLElement>) => edit.onText(id, field, e.currentTarget.innerText.replace(/\n{3,}/g, "\n\n").trim()) } : {});
  const m = useMemo(() => moneyOf(c), [c]);
  const style = { "--c-cover": c.brand.cover, "--c-on-cover": c.brand.onCover, "--c-accent": c.brand.accent, "--c-on-accent": c.brand.onAccent, "--c-ink": c.brand.ink, "--c-paper": c.brand.paper } as React.CSSProperties;
  const wrap = (id: string, kind: string, node: React.ReactNode) => (
    <div key={id} className={edit ? "c3-slot" : undefined} style={edit ? undefined : { display: "contents" }}>
      <section id={`b-${id}`} data-kind={kind} className={`c3-block c3-${kind}${active === id ? " c3-on" : ""}`} onClick={onBlock ? () => onBlock(id) : undefined}>
        {edit ? edit.controls(id, c.blocks.findIndex((q) => q.id === id)) : null}
        {node}
      </section>
      {edit ? edit.between(id) : null}
    </div>
  );
  return (
    <div className="c3" style={style}>
      {c.blocks.map((b) => {
        if (b.kind === "cover")
          return wrap(
            b.id,
            "cover",
            <>
              {c.brand.logo ? <img className="c3-logo" src={c.brand.logo} alt={`${c.company} logo`} /> : null}
              <p className="c3-eyebrow">{c.role} proposal</p>
              <h1 {...ed(b.id, "heading")}>{b.heading || (edit ? "" : title)}</h1>
              {edit ? <div className="c3-lede c3-raw" {...ed(b.id, "body")}>{b.body}</div> : b.body ? <div className="c3-lede"><Body text={b.body} /></div> : null}
              <p className="c3-prepared">
                Prepared for {c.company}
                <br />
                Prepared by {c.author.name}
                {c.author.title ? `, ${c.author.title}` : ""}
                {c.author.firm && c.author.firm !== c.author.name ? ` · ${c.author.firm}` : ""}
              </p>
              {prepared || openUntil ? (
                <p className="c3-dates">
                  {prepared ? day(prepared) : ""}
                  {prepared && openUntil ? " · " : ""}
                  {openUntil ? `Open until ${day(openUntil)}` : ""}
                </p>
              ) : null}
            </>,
          );
        if (b.kind === "proof")
          return c.proof.length
            ? wrap(
                b.id,
                "proof",
                <>
                  <p className="c3-eyebrow">{b.title}</p>
                  <h2>{b.heading}</h2>
                  <div className="c3-stories">
                    {c.proof.map((p) => (
                      <article key={p.title} className="c3-story">
                        <p className="c3-story-who">{p.client}</p>
                        <h3>{p.title}</h3>
                        <p>{p.story}</p>
                        {p.outs.length ? (
                          <ul className="c3-outs">
                            {p.outs.map((o) => (
                              <li key={o.k}>
                                <span>{o.k}</span>
                                <b>
                                  {o.was ? `${o.was} to ` : ""}
                                  {o.now}
                                </b>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </article>
                    ))}
                  </div>
                </>,
              )
            : null;
        if (b.kind === "investment")
          return wrap(
            b.id,
            "investment",
            <>
              <p className="c3-eyebrow">{b.title}</p>
              <h2>{b.heading}</h2>
              <hr className="c3-rule" />
              {quote ?? <QuoteView m={m} role={c.role} pick={pick} onPick={onPick} locked={locked} />}
            </>,
          );
        if (b.kind === "accept")
          return wrap(
            b.id,
            "accept",
            <>
              <p className="c3-eyebrow">{b.title}</p>
              <h2>{b.heading}</h2>
              {accept}
            </>,
          );
        return wrap(
          b.id,
          b.kind,
          <>
            <p className="c3-eyebrow">{b.title}</p>
            {edit ? <h2 {...ed(b.id, "heading")}>{b.heading}</h2> : b.heading ? <h2>{b.heading}</h2> : null}
            {edit ? <div className="c3-raw" {...ed(b.id, "body")}>{b.body}</div> : <Body text={b.body} />}
            {b.quotes.length ? (
              <div className="c3-quotes">
                {b.quotes.map((q) => (
                  <blockquote key={q.text}>
                    <p>“{q.text}”</p>
                    {q.who ? <cite>{q.who}</cite> : null}
                  </blockquote>
                ))}
              </div>
            ) : null}
          </>,
        );
      })}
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
  const [toc, setToc] = useState<boolean | null>(null);
  const [at, setAt] = useState<string | null>(c.blocks[0]?.id ?? null);
  const [mail, setMail] = useState<null | "open" | "copied">(null);
  const head = useRef<HTMLHeadingElement | null>(null);
  const open = v.status === "open";
  const choice = { optionId: pick.optionId ?? m.options?.[0]?.id ?? "base", addOnIds: pick.on };
  const needTerms = !!c.accept?.agreeTerms && !!c.accept.hasTerms;
  const acceptId = c.blocks.find((b) => b.kind === "accept")?.id;
  const shown = c.blocks.filter((b) => b.kind !== "proof" || c.proof.length);
  useEffect(() => {
    if (step === "code" || step === "decline") head.current?.focus();
  }, [step]);
  // The contents mark the block being read.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setAt(e.target.id.slice(2))), { rootMargin: "-18% 0px -70% 0px" });
    document.querySelectorAll(".c3-shell .c3-block").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [c]);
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
    setPick(p);
    if (open) void call({ token, op: "choose", choice: { optionId: p.optionId ?? m.options?.[0]?.id ?? "base", addOnIds: p.on } });
  };
  const go = (id: string | undefined) => (id && document.getElementById(`b-${id}`)?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }), setToc((t) => (t === true && window.innerWidth < 900 ? null : t)));
  const start = () => {
    setErr(null);
    setStep("form");
    go(acceptId);
  };
  const sign = () => run({ op: "sign", name: name.trim(), consent: true, hash: v.hash, choice }, () => setStep(null));
  // The form first; then the code to their email (once), then the signing itself.
  const submit = () => {
    if (v.codeVerified) return void sign();
    setStep("code");
    if (!v.codeSent) void run({ op: "code" });
  };
  const ready = agree && (!needTerms || terms) && NAME_RE.test(name.trim());
  const bar = barWords(m, pick);
  const people = [v.signer.name, ...(c.accept?.also ?? [])];
  const status =
    v.status === "signed" ? (
      <div className="c3-done">
        <h3>Accepted{v.signedAt ? ` on ${day(v.signedAt)}` : ""}.</h3>
        <p>{v.awaitingMember ? `${c.author.name} countersigns next. You'll both get the signed copy by email.` : "It is signed by both sides. The signed copy is in your email."}</p>
        {v.sealed ? <a href={v.sealed.pdf}>Download the signed PDF</a> : v.copyUrl ? <a href={v.copyUrl}>See the signed copy</a> : null}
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
        <input id="c3-name" className="c3-input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Full name" />
        <label htmlFor="c3-email">Email</label>
        <input id="c3-email" className="c3-input" value={v.emailHint} readOnly aria-describedby="c3-email-n" />
        <small id="c3-email-n">The address this proposal was sent to. We send it a 6-digit code to confirm it's you.</small>
        <label htmlFor="c3-org">Organization</label>
        <input id="c3-org" className="c3-input" value={c.company} readOnly />
        <label id="c3-sig-l">E-signature</label>
        <div className={`c3-sig${NAME_RE.test(name.trim()) ? " on" : ""}`} role="img" aria-labelledby="c3-sig-l" aria-label={NAME_RE.test(name.trim()) ? `Signed: ${name.trim()}` : "Type your full name above to sign"}>
          {NAME_RE.test(name.trim()) ? name.trim() : "Type your full name above to sign"}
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
        <button type="submit" className="c3-btn c3-wide" disabled={busy || !ready}>Accept</button>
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
    <div className={`c3-shell${toc === true ? " c3-toc-yes" : toc === false ? " c3-toc-no" : ""}`} style={{ "--c-cover": c.brand.cover, "--c-on-cover": c.brand.onCover, "--c-accent": c.brand.accent, "--c-on-accent": c.brand.onAccent, "--c-ink": c.brand.ink, background: c.brand.paper } as React.CSSProperties}>
      <header className="c3-top">
        <button type="button" className="c3-icon c3-menu" aria-label="Contents" aria-controls="c3-toc" onClick={() => setToc((t) => (t === null ? window.innerWidth < 900 : !t))}>
          <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden><path d="M3 5.5h14M3 10h14M3 14.5h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
        </button>
        <b className="c3-top-title">{v.doc.title}</b>
        {open ? (
          <div className="c3-top-r">
            <span><b>{bar.big}</b><small>{bar.small}</small></span>
            <button type="button" className="c3-btn" onClick={start}>Accept</button>
          </div>
        ) : null}
      </header>
      <nav id="c3-toc" className="c3-toc" aria-label="Contents">
        <ol>
          {shown.map((b) => (
            <li key={b.id}>
              <button type="button" aria-current={at === b.id ? "true" : undefined} className={at === b.id ? "on" : ""} onClick={() => go(b.id)}>
                {blockName(b, b.kind === "cover" ? v.doc.title : "")}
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
        <Page3 c={c} pick={pick} onPick={onPick} locked={!open} title={v.doc.title} prepared={v.doc.preparedAt} openUntil={v.expiresAt} accept={acceptNode} />
      </main>
      {open && !step ? (
        <div className="c3-bar">
          <div>
            <b>{bar.big}</b>
            <span>{bar.small}</span>
          </div>
          <button type="button" className="c3-btn" onClick={start}>Accept</button>
        </div>
      ) : null}
      {step === "code" || step === "decline" ? (
        <div className="c3-sheet" role="dialog" aria-modal="true" aria-labelledby="c3-sheet-h" style={{ "--c-accent": c.brand.accent, "--c-on-accent": c.brand.onAccent, "--c-ink": c.brand.ink } as React.CSSProperties}>
          <div className="c3-sheet-in">
            <button type="button" className="c3-x" aria-label="Close" onClick={() => setStep(step === "code" ? "form" : null)}>×</button>
            {step === "code" ? (
              <>
                <h2 id="c3-sheet-h" tabIndex={-1} ref={head}>Confirm it's you</h2>
                <p>We sent a 6-digit code to {v.emailHint}. Type it here and your acceptance is signed as {name.trim()}.</p>
                <input className="c3-input c3-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} aria-label="6-digit code" />
                <button type="button" className="c3-btn" disabled={busy || code.length !== 6} onClick={() => void run({ op: "verify", code }, (r) => r.codeVerified && void sign())}>Confirm and sign</button>
                <button type="button" className="c3-link" disabled={busy} onClick={() => void run({ op: "code" })}>Send a new code</button>
              </>
            ) : (
              <>
                <h2 id="c3-sheet-h" tabIndex={-1} ref={head}>Decline this proposal</h2>
                {v.codeVerified ? null : (
                  <>
                    <p>First confirm it's you. {v.codeSent ? `We sent a 6-digit code to ${v.emailHint}.` : `We send a 6-digit code to ${v.emailHint}.`}</p>
                    <input className="c3-input c3-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} aria-label="6-digit code" />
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
    </div>
  );
}
