"use client";

/**
 * The client's proposal page, rebuilt (RN_PROPOSALS3). The END CLIENT's own brand leads (their
 * colours and logo, read from their site and contrast-checked on the server); the member is the
 * author (name, title, initials). Mobile first: one column, a bar at the foot with the price and
 * Accept. The client can turn add-ons on and off and sees the total change, and reads every fee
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
import { TERMINATION, defaultPick, money$, totals, type Money, type MoneyPick } from "@/lib/proposals/p3/money";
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
const months = (a: number, b: number) => (a === b ? `Month ${a}` : `Months ${a} to ${b}`);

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

/** Every fee, as the client reads it before accepting. */
export function Economics({ m, pick, compact }: { m: Money; pick: MoneyPick; compact?: boolean }) {
  const t = totals(m, pick);
  const whole = t.periods.length === 1 && t.periods[0].from === 1 && (!t.termMonths || t.periods[0].to === t.termMonths);
  return (
    <dl className={`c3-econ${compact ? " c3-econ-s" : ""}`}>
      {t.periods.map((p) => (
        <div key={p.from}>
          <dt>{whole ? "Monthly fee" : months(p.from, p.to)}</dt>
          <dd>{money$(p.amount)} a month</dd>
        </div>
      ))}
      {t.once.map((o) => (
        <div key={o.label}>
          <dt>{o.label}</dt>
          <dd>{money$(o.amount)} once</dd>
        </div>
      ))}
      {t.credits.map((o) => (
        <div key={o.label} className="c3-credit">
          <dt>{o.label}</dt>
          <dd>
            {money$(o.amount)} <small>paid at signing, credited against your first invoices. Not charged twice.</small>
          </dd>
        </div>
      ))}
      <div className="c3-due">
        <dt>Due at signing</dt>
        <dd>{money$(t.dueAtSigning)}</dd>
      </div>
      {t.termMonths ? (
        <div>
          <dt>Initial term</dt>
          <dd>
            {t.termMonths} {t.termMonths === 1 ? "month" : "months"}
            {m.noticeDays ? `, then ${m.noticeDays} days' notice` : ""}
          </dd>
        </div>
      ) : null}
      {t.termTotal !== null ? (
        <div className="c3-total">
          <dt>Total scheduled fees for the term</dt>
          <dd>
            {money$(t.termTotal)} <small>{TERMINATION}</small>
          </dd>
        </div>
      ) : null}
    </dl>
  );
}

/** The foot bar's two lines: the first month's fee, and what else. */
export function barWords(m: Money, pick: MoneyPick): { big: string; small: string } {
  const t = totals(m, pick);
  const step = t.periods.length > 1 ? `then ${money$(t.periods[1].amount)} from month ${t.periods[1].from}` : "";
  return {
    big: t.firstMonth ? `${money$(t.firstMonth)} a month` : `${money$(t.onceTotal)} once`,
    small: [step, t.firstMonth && t.onceTotal ? `+ ${money$(t.onceTotal)} once` : "", `${money$(t.dueAtSigning)} due at signing`, t.termTotal !== null ? `${money$(t.termTotal)} for the term` : ""].filter(Boolean).join(" · "),
  };
}

/** The editor's hooks into the page: text typed in place, the controls over a block, and what sits between two blocks. */
export interface Edit3 {
  onText: (id: string, field: "heading" | "body", value: string) => void;
  controls: (id: string, index: number) => React.ReactNode;
  between: (id: string) => React.ReactNode;
}
export function Page3({ c, pick, onPick, locked, title, prepared, openUntil, accept, onBlock, active, edit }: { c: Client3; pick: MoneyPick; onPick?: (p: MoneyPick) => void; locked?: boolean; title: string; prepared: string | null; openUntil: string | null; accept?: React.ReactNode; onBlock?: (id: string) => void; active?: string | null; edit?: Edit3 }) {
  // In the editor a headline and a block's words are typed where they stand; saved when the caret leaves.
  const ed = (id: string, field: "heading" | "body") => (edit ? { contentEditable: true, suppressContentEditableWarning: true, spellCheck: true, "data-ph": field === "heading" ? "Headline" : "Write here. Start a line with - for a bullet.", onBlur: (e: React.FocusEvent<HTMLElement>) => edit.onText(id, field, e.currentTarget.innerText.replace(/\n{3,}/g, "\n\n").trim()) } : {});
  const m = useMemo(() => moneyOf(c), [c]);
  const style = { "--c-cover": c.brand.cover, "--c-on-cover": c.brand.onCover, "--c-accent": c.brand.accent, "--c-on-accent": c.brand.onAccent, "--c-ink": c.brand.ink, "--c-paper": c.brand.paper } as React.CSSProperties;
  const optional = m.rows.filter((r) => r.optional && r.amount && (!r.option || r.option === pick.optionId));
  const toggle = (id: string) => onPick?.({ ...pick, on: pick.on.includes(id) ? pick.on.filter((x) => x !== id) : [...pick.on, id] });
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
              <div className="c3-who">
                <span className="c3-avatar" aria-hidden>
                  {c.author.initials}
                </span>
                <b>{c.author.firm || c.author.name}</b>
                <i>for</i>
                {c.brand.logo ? <img className="c3-logo" src={c.brand.logo} alt="" /> : null}
                <span>{c.company}</span>
              </div>
              <p className="c3-eyebrow">{c.role} proposal</p>
              <h1 {...ed(b.id, "heading")}>{b.heading || (edit ? "" : title)}</h1>
              {edit ? <div className="c3-lede c3-raw" {...ed(b.id, "body")}>{b.body}</div> : b.body ? <div className="c3-lede"><Body text={b.body} /></div> : null}
              <div className="c3-meta">
                <div>
                  <b>{c.author.name}</b>
                  <span>{c.author.title}</span>
                </div>
                {prepared ? (
                  <div>
                    <b>{day(prepared)}</b>
                    <span>Prepared</span>
                  </div>
                ) : null}
                {openUntil ? (
                  <div>
                    <b>{day(openUntil)}</b>
                    <span>Open until</span>
                  </div>
                ) : null}
              </div>
              <span className="c3-sun" aria-hidden />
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
              {m.options && m.options.length > 1 ? (
                <div className="c3-options" role="radiogroup" aria-label="Ways to work together">
                  {m.options.map((o) => (
                    <button key={o.id} type="button" role="radio" aria-checked={pick.optionId === o.id} disabled={locked} className={pick.optionId === o.id ? "on" : ""} onClick={() => onPick?.({ optionId: o.id, on: pick.on })}>
                      <b>{o.name}</b>
                      {o.about ? <span>{o.about}</span> : null}
                      <em>{barWords(m, { optionId: o.id, on: pick.on }).big}</em>
                    </button>
                  ))}
                </div>
              ) : null}
              <Economics m={m} pick={pick} />
              {optional.length ? (
                <div className="c3-addons">
                  <p className="c3-sub">Optional, yours to add</p>
                  {optional.map((r) => (
                    <label key={r.id} className={pick.on.includes(r.id) ? "on" : ""}>
                      <input type="checkbox" checked={pick.on.includes(r.id)} disabled={locked} onChange={() => toggle(r.id)} />
                      <span>{r.label}</span>
                      <b>
                        {money$(r.amount!)} {r.cadence === "monthly" ? "a month" : "once"}
                      </b>
                    </label>
                  ))}
                </div>
              ) : null}
            </>,
          );
        if (b.kind === "accept")
          return wrap(
            b.id,
            "accept",
            <>
              <p className="c3-eyebrow">{b.title}</p>
              <h2>{b.heading}</h2>
              <Economics m={m} pick={pick} compact />
              {accept}
              <div className="c3-author">
                <span className="c3-avatar" aria-hidden>
                  {c.author.initials}
                </span>
                <div>
                  <b>{c.author.name}</b>
                  <span>
                    {c.author.title}
                    {c.author.firm ? `, ${c.author.firm}` : ""}
                  </span>
                </div>
              </div>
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
  const [step, setStep] = useState<null | "code" | "sign" | "decline">(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [agree, setAgree] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const head = useRef<HTMLHeadingElement | null>(null);
  const open = v.status === "open";
  const choice = { optionId: pick.optionId ?? m.options?.[0]?.id ?? "base", addOnIds: pick.on };
  useEffect(() => {
    head.current?.focus();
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
    setPick(p);
    if (open) void call({ token, op: "choose", choice: { optionId: p.optionId ?? m.options?.[0]?.id ?? "base", addOnIds: p.on } });
  };
  const start = () => {
    setErr(null);
    if (v.codeVerified) return setStep("sign");
    setStep("code");
    if (!v.codeSent) void run({ op: "code" });
  };
  const bar = barWords(m, pick);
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
  return (
    <div className="c3-shell" style={{ "--c-cover": c.brand.cover, "--c-on-cover": c.brand.onCover, "--c-accent": c.brand.accent, "--c-on-accent": c.brand.onAccent, "--c-ink": c.brand.ink, background: c.brand.paper } as React.CSSProperties}>
      <header className="c3-top">
        <span className="c3-avatar" aria-hidden>{c.author.initials}</span>
        <b>{c.author.firm || c.author.name}</b>
        {open ? (
          <div className="c3-top-r">
            <span><b>{bar.big}</b><small>{bar.small}</small></span>
            <button type="button" className="c3-btn" onClick={start}>Accept</button>
          </div>
        ) : null}
      </header>
      <Page3
        c={c}
        pick={pick}
        onPick={onPick}
        locked={!open}
        title={v.doc.title}
        prepared={v.doc.preparedAt}
        openUntil={v.expiresAt}
        accept={
          status ?? (
            <div className="c3-cta">
              <button type="button" className="c3-btn" onClick={start}>Accept and sign</button>
              <button type="button" className="c3-link" onClick={() => (setErr(null), setStep("decline"))}>Decline</button>
            </div>
          )
        }
      />
      {open && !step ? (
        <div className="c3-bar">
          <div>
            <b>{bar.big}</b>
            <span>{bar.small}</span>
          </div>
          <button type="button" className="c3-btn" onClick={start}>Accept</button>
        </div>
      ) : null}
      {step ? (
        <div className="c3-sheet" role="dialog" aria-modal="true" aria-labelledby="c3-sheet-h" style={{ "--c-accent": c.brand.accent, "--c-on-accent": c.brand.onAccent, "--c-ink": c.brand.ink } as React.CSSProperties}>
          <div className="c3-sheet-in">
            <button type="button" className="c3-x" aria-label="Close" onClick={() => setStep(null)}>×</button>
            {step === "code" ? (
              <>
                <h2 id="c3-sheet-h" tabIndex={-1} ref={head}>Confirm it's you</h2>
                <p>We sent a 6-digit code to {v.emailHint}. Type it here.</p>
                <input className="c3-input c3-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} aria-label="6-digit code" />
                <button type="button" className="c3-btn" disabled={busy || code.length !== 6} onClick={() => void run({ op: "verify", code }, (r) => r.codeVerified && setStep("sign"))}>Continue</button>
                <button type="button" className="c3-link" disabled={busy} onClick={() => void run({ op: "code" })}>Send a new code</button>
              </>
            ) : step === "sign" ? (
              <>
                <h2 id="c3-sheet-h" tabIndex={-1} ref={head}>What you're accepting</h2>
                <Economics m={m} pick={pick} compact />
                <label className="c3-consent">
                  <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                  <span>{v.consent}</span>
                </label>
                <label className="c3-label" htmlFor="c3-name">Type your full name to sign</label>
                <input id="c3-name" className="c3-input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder={v.signer.name} />
                <button type="button" className="c3-btn" disabled={busy || !agree || !NAME_RE.test(name.trim())} onClick={() => void run({ op: "sign", name: name.trim(), consent: true, hash: v.hash, choice }, () => setStep(null))}>Accept and sign</button>
              </>
            ) : (
              <>
                <h2 id="c3-sheet-h" tabIndex={-1} ref={head}>Decline this proposal</h2>
                {v.codeVerified ? null : <p>First confirm it's you: tap Accept and enter the code, then come back here.</p>}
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
