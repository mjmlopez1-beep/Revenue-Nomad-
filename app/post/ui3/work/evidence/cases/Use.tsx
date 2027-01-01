"use client";
/**
 * Share a case study: a tracked link for one buyer, a PDF, a proposal, and the notes Merlin drafts. Merlin sends none of it: the
 * member copies a link, downloads a file, or presses Send in their own email.
 */
import { WayPic } from "./WayPic";
import { useCallback, useEffect, useState } from "react";
import { BrandLogo } from "../../../../../ui/BrandLogo";
import { hasResult } from "@/lib/evidence/closest";
import { useOver } from "../../../../../ui/instant";
import { useToast } from "../../../../../ui/shared";
import { SECTIONS, dayWords, secsWords, type LinkView } from "@/lib/caseShare/types";
import { replyHref } from "@/lib/visitors/lead";
import { gmailLink, mailtoLink } from "@/lib/moveNote";
import { proposalsSoonNow } from "@/lib/soon";
import { openPlans } from "../../../../Billing";
import { useApp } from "../../../../shell/pages";
import { proposalWithCases } from "../../../../WriteProposal";
import { backToProposal } from "../../../../evidence/open";
import * as share from "../share/api";
import { WIc } from "../../icons";
import { More, Switch } from "../../parts";
import * as api from "./api";
import { Field } from "./Fields";
import { docOf, nameOf, theirs } from "./model";
import { caseLine, followUp } from "./note";
import { Shot } from "./Shot";

const first = (n: string) => n.trim().split(/\s+/)[0] || "them";
const times = (n: number) => (n === 1 ? "" : n === 2 ? " twice" : ` ${n} times`);
type P3Row = { id: string; title: string; client: string; stage: string; archived?: boolean; state?: string };

export function UseIt({ row: held, view, web, onRow, onLink }: { row: api.CaseRow; view: api.CasesView; /** Its public page (RN_CASE_PAGES). */ web?: { on: boolean; go: () => void }; onRow: (r: api.CaseRow) => void; onLink: () => void }) {
  const c = useApp();
  const row = useOver(api.rowLane, held);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [picks, setPicks] = useState<P3Row[] | null>(null);
  const d = docOf(row.c, view.me);
  const free = view.can === "one";
  const pdf = async () => {
    setBusy(true);
    const r = await api.pdf(row.id, d);
    setBusy(false);
    toast(api.failed(r) ? r.error : "The PDF is in your downloads", api.failed(r));
  };
  const propose = async () => {
    setBusy(true);
    const r = await fetch("/api/proposals3", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "list" }) }).catch(() => null);
    const rows = r?.ok ? (((await r.json().catch(() => ({}))) as { rows?: P3Row[] }).rows ?? []) : [];
    setBusy(false);
    const open = rows.filter((x) => !x.archived && (x.state ?? "draft") === "draft");
    if (!open.length) return proposalWithCases(c, [row.id]);
    setPicks(open);
  };
  const notes = async (on: boolean) => {
    const r = await api.tapRow(row.id, "notes", (x) => ({ ...x, page: { ...x.page, notes: on ? undefined : false } }), () => api.save({ id: row.id, notes: on }), onRow);
    if (r.overtaken) return;
    if (!r.ok) return toast(r.message, true);
    toast(on ? "Your drafts can use this case study" : "Your drafts leave this case study out");
  };
  const u = row.used;
  // What a draft needs to use it (lib/evidence/closest.ts).
  const hasOne = row.c.outcomes.some((o) => hasResult({ outcome: o }));
  const Row = ({ ic, h, p, children, k }: { ic: string; h: string; p: string; children: React.ReactNode; k: string }) => (
    <div className="cst-use" data-usein={k}>
      <span aria-hidden="true">
        <WIc n={ic as "link"} />
      </span>
      <div>
        <h2>{h}</h2>
        <p>{p}</p>
      </div>
      {children}
    </div>
  );
  return (
    <div data-useit>
      <div className="cst-uh">
        <Shot d={d} h={1} />
        <h1>{`Where should ${theirs(nameOf(row.c))} case study go?`}</h1>
      </div>
      <div className="cst-uses">
        {free ? null : (
          <Row k="link" ic="link" h="Send it to one buyer" p={u.opened ? `${u.opened.name} opened the last link${times(u.opened.opens)}` : "Merlin shows you when they open the link"}>
            <button type="button" className="m-btn m-btn-primary" onClick={onLink}>
              Create a link
            </button>
          </Row>
        )}
        {web ? (
          <Row k="web" ic="globe" h="Put it on the web" p={web.on ? "Anyone can read its public page" : "A public page buyers and Google can find"}>
            <button type="button" className={`m-btn ${free ? "m-btn-primary" : "m-btn-secondary"}`} onClick={web.go}>
              {web.on ? "Change the page" : "See the page"}
            </button>
          </Row>
        ) : null}
        <Row k="pdf" ic="doc" h="Attach it to an email" p={`${d.pages === 2 ? "Two pages" : "One page"} to print`}>
          <button type="button" className={`m-btn ${free && !web ? "m-btn-primary" : "m-btn-secondary"}`} disabled={busy} onClick={() => void pdf()}>
            Download PDF
          </button>
        </Row>
        {free || proposalsSoonNow() ? null : (
          <Row k="proposal" ic="pen" h="Put it in a proposal" p={u.proposals ? `${u.proposals} ${u.proposals === 1 ? "proposal has" : "proposals have"} it` : "The client reads it under your plan"}>
            <button type="button" className="m-btn m-btn-secondary" disabled={busy} onClick={() => void propose()}>
              Pick a proposal
            </button>
          </Row>
        )}
        {picks ? (
          <div className="cst-pks" data-proposals>
            {picks.map((x) => (
              <button key={x.id} type="button" className="cst-cli" onClick={() => backToProposal(`/?p=proposals&pr=${x.id}`, { id: row.id, title: d.head })}>
                <span>
                  <b>{x.client || x.title}</b>
                  <small>{x.title}</small>
                </span>
                <WIc n="arrow" />
              </button>
            ))}
            <button type="button" className="m-btn m-btn-secondary" onClick={() => proposalWithCases(c, [row.id])}>
              Start a new proposal
            </button>
          </div>
        ) : null}
        {free ? null : (
          <Row k="notes" ic="msg" h="Add it to your notes" p={hasOne ? "Merlin offers it when you write to a similar company" : "Merlin needs a number with a before and an after"}>
            {hasOne ? <Switch on={row.c.page.notes !== false} set={(v) => void notes(v)} label="Let your drafts use this case study" /> : null}
          </Row>
        )}
      </div>
      {free ? <PlanCard line="Links, proposals and drafts with your case study are on Pro" /> : null}
    </div>
  );
}

/** `pic`: on the start screen, beside the other ways in. */
export function PlanCard({ line, pic }: { line: string; pic?: boolean }) {
  return (
    <section className="cst-card" data-plan>
      <span className="cst-tab">Pro</span>
      <div className={pic ? "cst-wy" : undefined}>
        <div>
          <h2 className={pic ? "cst-big" : undefined}>{line}</h2>
          <button type="button" className={`m-btn m-btn-primary${pic ? " cst-b1 full" : ""}`} onClick={() => openPlans("billing")}>
            See the plans
          </button>
        </div>
        {pic ? <WayPic of="pages" /> : null}
      </div>
    </section>
  );
}

/** Where Talk to <member> goes on every page they share, and the email those pages show. */
function Booking({ view, onBooking }: { view: api.CasesView; onBooking: (url: string, email: string) => void }) {
  const toast = useToast();
  const [v, setV] = useState(view.booking);
  const [mail, setMail] = useState(view.me.email);
  const [open, setOpen] = useState(!view.booking);
  const save = async () => {
    const r = await api.booking(v, mail);
    if (api.failed(r)) return toast(r.error, true);
    onBooking(r.booking, r.email);
    setV(r.booking);
    setMail(r.email);
    setOpen(false);
    toast(view.talk ? (r.booking ? "Buyers can pick a time after they write" : "Buyers write to you here") : r.booking ? "The button opens your booking page" : "The button opens an email to you");
  };
  return (
    <section className="cst-card" data-booking>
      <span className="cst-tab">{`The Talk to ${first(view.me.name)} button`}</span>
      <div>
        <h2>{view.talk ? (view.booking ? "Buyers write to you and pick a time" : "Buyers write to you in Merlin") : view.booking ? "Buyers book a time with you" : "Buyers send you an email"}</h2>
        <p>{`Your pages show ${view.me.email}`}</p>
        {open ? (
          <>
            <Field label="Your booking page link">
              <input className="cst-in" inputMode="url" value={v} maxLength={300} placeholder="calendly.com/your-name" onChange={(e) => setV(e.target.value)} />
            </Field>
            <Field label="The email on your pages">
              <input className="cst-in" type="email" value={mail} maxLength={120} placeholder="you@yourcompany.com" onChange={(e) => setMail(e.target.value)} />
            </Field>
            <button type="button" className="m-btn m-btn-secondary" disabled={v.trim() === view.booking && mail.trim() === view.me.email} onClick={() => void save()}>
              Save both
            </button>
          </>
        ) : (
          <button type="button" className="m-btn m-btn-secondary" onClick={() => setOpen(true)}>
            Change them
          </button>
        )}
      </div>
    </section>
  );
}

const clock = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : `0:${String(s).padStart(2, "0")}`);

export function LinkFor({ row, view, onRow, onBooking, onNote }: { row: api.CaseRow; view: api.CasesView; onRow: () => void; onBooking: (url: string, email: string) => void; onNote: (l: LinkView) => void }) {
  const toast = useToast();
  const [links, setLinks] = useState<LinkView[] | null>(null);
  const [err, setErr] = useState("");
  const [to, setTo] = useState({ name: "", company: "" });
  const [made, setMade] = useState<LinkView | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await share.listLinks(row.id);
    if (share.failed(r)) return setErr(r.error);
    setErr("");
    setLinks(r.links);
  }, [row.id]);
  useEffect(() => void load(), [load]);
  // Back from looking at the page in another tab: what Merlin saw of it.
  useEffect(() => {
    const back = () => void (document.visibilityState === "visible" && load());
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [load]);
  const copy = async (l: LinkView) => ((ok) => toast(ok ? `${theirs(first(l.to.name))} link is copied` : "Select the link to copy it", !ok))(await share.copyWords(l.url));
  const make = async () => {
    if (busy || !to.name.trim()) return;
    setBusy(true);
    const r = await share.createLink({ caseId: row.id, name: to.name, company: to.company });
    setBusy(false);
    if (share.failed(r)) return toast(r.error, true);
    setMade(r);
    setLinks((xs) => [r, ...(xs ?? [])]);
    onRow();
    await copy(r);
  };
  const off = async (l: LinkView, on: boolean) => {
    const r = await share.changeLink(l.id, { on });
    if (share.failed(r)) return toast(r.error, true);
    setLinks((xs) => (xs ?? []).map((x) => (x.id === r.id ? r : x)));
    if (made?.id === r.id) setMade(on ? r : null);
    onRow();
    toast(on ? `${theirs(first(l.to.name))} link works again` : `${theirs(first(l.to.name))} link is turned off`);
  };
  const drop = async (l: LinkView) => {
    const r = await share.removeLink(l.id);
    if (share.failed(r)) return toast(r.error, true);
    setLinks((xs) => (xs ?? []).filter((x) => x.id !== l.id));
    if (made?.id === l.id) setMade(null);
    onRow();
    toast(`${theirs(first(l.to.name))} link is removed`);
  };
  const [ms, tz] = [Date.now(), -new Date().getTimezoneOffset()];
  return (
    <div className="cst-lf" data-link>
      <div>
        <h1>Who is this link for?</h1>
        {made ? (
          <div className="cst-made" data-made>
            <p className="cst-sub">{[made.to.name, made.to.company].filter(Boolean).join(", ")}</p>
            <code>{made.url.replace(/^https?:\/\//, "")}</code>
            <div className="cst-acts">
              <button type="button" className="m-btn m-btn-primary cst-b1" onClick={() => void copy(made)}>
                Copy the link
              </button>
              <a className="m-btn m-btn-secondary cst-b1" href={made.url} target="_blank" rel="noopener">
                See the page
              </a>
            </div>
            <p className="cst-sub" data-private>Open it in a private window to test it.</p>
            <button type="button" className="cst-lk gr" onClick={() => (setMade(null), setTo({ name: "", company: "" }))}>
              Create another link
            </button>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void make();
            }}
          >
            <Field label="Their name">
              <input className="cst-in" value={to.name} maxLength={80} autoComplete="off" placeholder="First and last name" onChange={(e) => setTo({ ...to, name: e.target.value })} />
            </Field>
            <Field label="Their company">
              <input className="cst-in" value={to.company} maxLength={120} autoComplete="off" placeholder="Name or website" onChange={(e) => setTo({ ...to, company: e.target.value })} />
            </Field>
            <button type="submit" className="m-btn m-btn-primary cst-b1" disabled={busy || !to.name.trim()}>
              {busy ? "Creating the link" : "Create the link"}
            </button>
          </form>
        )}
        <Booking view={view} onBooking={onBooking} />
      </div>
      <div>
        {err ? <p className="cst-err" role="alert">{err}</p> : null}
        {(links ?? []).map((l) => {
          const most = Math.max(1, ...(l.parts ?? []).map((p) => p.secs));
          return (
            <section key={l.id} className="cst-card" data-sent={l.to.name}>
              <span className="cst-tab">{!l.on ? "Turned off" : l.lastAt ? `Opened ${dayWords(l.lastAt, ms, tz)}` : `Made ${dayWords(l.createdAt, ms, tz)}`}</span>
              <div>
                <h2>{l.wrote ? `${l.wrote.name} wants to talk` : l.askedAt ? `${l.to.name} asked to talk` : l.opens ? `${l.to.name} opened the link${times(l.opens)}` : `${l.to.name} has not opened the link`}</h2>
                {l.wrote ? <p data-wrote>{l.wrote.note || l.wrote.email}</p> : l.resend ? <p>{`${first(l.to.name)} needs the new link`}</p> : l.ownAt && (!l.lastAt || l.ownAt > l.lastAt) ? <p data-own>You opened this one. Your own visits don’t count.</p> : l.newReaders ? <p>{`${l.newReaders} more ${l.newReaders === 1 ? "person" : "people"} read it too`}</p> : l.opens ? <p>{`Read for ${secsWords(l.secs)}`}</p> : null}
                {l.parts?.length ? (
                  <dl className="cst-parts">
                    {l.parts.map((p) => (
                      <div key={p.id}>
                        <dt>{((t) => t.charAt(0).toUpperCase() + t.slice(1))(SECTIONS.find((x) => x.id === p.id)?.label ?? p.id)}</dt>
                        <dd>
                          <i style={{ width: `${Math.max(4, (p.secs / most) * 100)}%` }} />
                        </dd>
                        <dd>{clock(p.secs)}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
                <div className="cst-acts">
                  {!l.on ? (
                    <button type="button" className="m-btn m-btn-secondary" onClick={() => void off(l, true)}>
                      Turn it on
                    </button>
                  ) : l.wrote ? (
                    <a className="m-btn m-btn-primary" href={replyHref(l.wrote, view.me.name)}>
                      {`Reply to ${first(l.wrote.name)}`}
                    </a>
                  ) : l.resend || !l.opens ? (
                    <button type="button" className="m-btn m-btn-secondary" onClick={() => void copy(l)}>
                      Copy the link
                    </button>
                  ) : (
                    <button type="button" className="m-btn m-btn-secondary" onClick={() => onNote(l)}>
                      Draft a follow-up
                    </button>
                  )}
                  <More
                    label={`More for ${l.to.name}`}
                    items={[
                      ...(l.on ? [{ t: "Copy the link", go: () => void copy(l) }, { t: "Draft a follow-up", go: () => onNote(l) }, { t: "Turn it off", go: () => void off(l, false) }] : []),
                      { t: "Remove it", danger: true, go: () => void drop(l) },
                    ]}
                  />
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** A follow-up the member reads, changes and sends from their own email. */
export function Note({ row, link, view }: { row: api.CaseRow; link: LinkView; view: api.CasesView }) {
  const toast = useToast();
  const all = view.cases.filter((x) => x.at === "ready" && !x.locked);
  const [cur, setCur] = useState<{ row: api.CaseRow; url: string } | null>({ row, url: link.url });
  const write = (x: { row: api.CaseRow; url: string } | null) => followUp({ to: link.to.name, company: link.to.company, me: view.me.name, ...(x ? { line: caseLine(docOf(x.row.c, view.me)), url: x.url } : {}) });
  const [mail, setMail] = useState(link.to.email ?? "");
  const [note, setNote] = useState(() => write(cur));
  const [swap, setSwap] = useState(false);
  const [busy, setBusy] = useState(false);
  const put = (x: typeof cur) => (setCur(x), setNote(write(x)), setSwap(false));
  const pick = async (x: api.CaseRow) => {
    setBusy(true);
    // The other case study needs this buyer's own link to it.
    const had = await share.listLinks(x.id);
    const mine = share.failed(had) ? null : had.links.find((l) => l.on && l.to.name === link.to.name && (l.to.company ?? "") === (link.to.company ?? ""));
    const l = mine ?? (await share.createLink({ caseId: x.id, name: link.to.name, company: link.to.company ?? undefined, email: link.to.email ?? undefined }));
    setBusy(false);
    if (share.failed(l)) return toast(l.error, true);
    put({ row: x, url: l.url });
  };
  const g = gmailLink(mail, note.subject, note.body);
  const others = all.filter((x) => x.id !== cur?.row.id);
  return (
    <div className="cst-nt" data-note>
      <div>
        <h1>{`Your follow-up to ${first(link.to.name)} is drafted`}</h1>
        <Field label="To">
          <input className="cst-in" type="email" value={mail} maxLength={160} placeholder={`${theirs(first(link.to.name))} email address`} onChange={(e) => setMail(e.target.value)} />
        </Field>
        <Field label="Subject">
          <input className="cst-in" value={note.subject} maxLength={160} onChange={(e) => setNote({ ...note, subject: e.target.value })} />
        </Field>
        <Field label="Your note">
          <textarea className="cst-in cst-note" rows={12} value={note.body} maxLength={4000} onChange={(e) => setNote({ ...note, body: e.target.value })} />
        </Field>
        <div className="cst-acts">
          {g ? (
            <a className="m-btn m-btn-primary cst-b1" href={g} target="_blank" rel="noopener">
              <BrandLogo brand="gmail" size={20} named /> Open in Gmail
            </a>
          ) : (
            <a className="m-btn m-btn-primary cst-b1" href={mailtoLink(mail, note.subject, note.body)}>
              Open your email
            </a>
          )}
          <button type="button" className="m-btn m-btn-secondary cst-b1" onClick={async () => ((ok) => toast(ok ? "The note is copied" : "Select the note to copy it", !ok))(await share.copyWords(note.body))}>
            Copy
          </button>
        </div>
      </div>
      <div>
        <section className="cst-card" data-added>
          <span className="cst-tab">Added by Merlin</span>
          <div>
            <h2>{cur ? `${theirs(nameOf(cur.row.c))} case study` : "No case study in this note"}</h2>
            {cur ? <Shot d={docOf(cur.row.c, view.me)} h={0.62} /> : null}
            <div className="cst-acts">
              {others.length ? (
                <button type="button" className="m-btn m-btn-secondary" aria-expanded={swap} disabled={busy} onClick={() => setSwap(!swap)}>
                  {cur ? "Swap it" : "Add one"}
                </button>
              ) : !cur ? (
                <button type="button" className="m-btn m-btn-secondary" onClick={() => put({ row, url: link.url })}>
                  Put it back
                </button>
              ) : null}
              {cur ? (
                <button type="button" className="m-btn m-btn-secondary" onClick={() => put(null)}>
                  Take it out
                </button>
              ) : null}
            </div>
            {swap ? (
              <div className="cst-cls one">
                {others.map((x) => (
                  <button key={x.id} type="button" className="cst-cli" disabled={busy} onClick={() => (x.id === row.id ? put({ row, url: link.url }) : void pick(x))}>
                    <span>
                      <b>{nameOf(x.c)}</b>
                      <small>{docOf(x.c, view.me).head}</small>
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}
