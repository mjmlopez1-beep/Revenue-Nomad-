"use client";

/**
 * Share a case study (RN_EVBANK): a note to someone in the member's Pipeline it fits, a link for one person or for many, and their website.
 * The link is made on the tap and not before. Merlin sends nothing: Gmail opens with the member's own draft, or the note is copied.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ShareView } from "@/lib/evbank/store";
import { LINK } from "@/lib/evbank/note";
import { firstOf, forMany, possess } from "@/lib/evbank/words";
import { whoFor, type LinkView } from "@/lib/caseShare/types";
import { gmailLink } from "@/lib/moveNote";
import { useToast } from "../../../../../ui/shared";
import { openPlans } from "../../../../Billing";
import { useRecipientEmail } from "../../../../recipient";
import { Sheet } from "../../../../ui";
import { Skel } from "../../parts";
import * as cases from "../cases/api";
import { docOf, nameOf } from "../cases/model";
import * as share from "../share/api";
import * as api from "./api";
import { CoPic, LinkMark, Teal, Tick, WebMark, Who } from "./art";
import "./bank2.css";

const TONES = ["lime", "sky", "gold"] as const;
const FEW = 3;
/** A box as tall as its words. */
function Grow({ v, set, label }: { v: string; set: (x: string) => void; label: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [v]);
  return <textarea ref={ref} aria-label={label} value={v} rows={1} maxLength={3000} onChange={(e) => set(e.target.value)} />;
}
type Words = { top: string; end: string };
const SEE = "See how we did it";
/** The note, where the link stands in it: the member changes the words on both sides. */
const split = (body: string): Words => {
  const at = body.split(/\n\n/);
  const k = at.findIndex((x) => x.includes(LINK));
  return k < 0 ? { top: body, end: "" } : { top: at.slice(0, k).join("\n\n"), end: at.slice(k + 1).join("\n\n") };
};
const join = (w: Words, url: string | null) => [w.top.trim(), url ? `${SEE}: ${url}` : "", w.end.trim()].filter(Boolean).join("\n\n");

export function SharePanel({ row, view, web, onClose, onMore, onShared }: { row: cases.CaseRow; view: cases.CasesView; /** Its public page, where they are on. */ web?: { on: boolean; go: () => void }; onClose: () => void; onMore: () => void; onShared: () => void }) {
  const toast = useToast();
  const [v, setV] = useState<ShareView | null>(null);
  const [err, setErr] = useState("");
  const load = () =>
    void api.share(row.id).then((r) => {
      if (share.failed(r)) return setErr(r.error);
      setErr("");
      setV(r);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [row.id]);
  const name = nameOf(row.c);
  return (
    <Sheet
      className="evb-pan"
      onClose={onClose}
      title={
        <>
          <CoPic co={{ id: row.co, name }} s={44} />
          <span>Share your {name} case study</span>
        </>
      }
    >
      <div className="evb-page" data-evb-share={row.id}>
        {err && !v ? (
          <div className="evb-lost" role="alert">
            <p>{err}</p>
            <button type="button" className="evb-dk" onClick={load}>
              Try again
            </button>
          </div>
        ) : !v ? (
          <Skel />
        ) : (
          <>
            {v.people.length ? <Send v={v} row={row} me={view.me} say={toast} onShared={onShared} /> : null}
            <div className="evb-p2">
              <Link v={v} say={toast} onShared={onShared} />
              <section className="evb-box lilac" data-share-web>
                <div className="evb-t">
                  <WebMark />
                  <div>
                    <h2>Put it on your website</h2>
                    <p>Merlin tells you which companies read it.</p>
                  </div>
                </div>
                {web ? (
                  <button type="button" className="evb-dk" onClick={() => (onClose(), web.go())}>
                    {web.on ? "Change the page" : "See the page"}
                  </button>
                ) : (
                  <span className="evb-soon">Coming soon</span>
                )}
              </section>
            </div>
            <button type="button" className="evb-ln mid" onClick={() => (onClose(), onMore())} data-share-more>
              Other ways to use it
            </button>
          </>
        )}
      </div>
    </Sheet>
  );
}

type Say = (t: string, bad?: boolean) => void;
/** What a tap copied, said on the button itself for two seconds: a line over the panel would cover it. `of` is whose note or link it was. */
function useCopied(of: string): [boolean, () => void] {
  const [at, setAt] = useState<{ of: string } | null>(null);
  useEffect(() => {
    if (!at) return;
    const t = setTimeout(() => setAt(null), 2000);
    return () => clearTimeout(t);
  }, [at]);
  return [at?.of === of, () => setAt({ of })];
}
/** The button keeps its width while it says so. */
const Said = ({ on, t, done }: { on: boolean; t: string; done: string }) => (
  <span className="evb-said" data-w={t} aria-live="polite">
    {on ? done : t}
  </span>
);
function Send({ v, row, me, say, onShared }: { v: ShareView; row: cases.CaseRow; me: cases.CasesView["me"]; say: Say; onShared: () => void }) {
  const [at, setAt] = useState(0);
  const [all, setAll] = useState(false);
  const [words, setWords] = useState<Record<string, Words>>({});
  const [made, setMade] = useState<Record<string, LinkView>>({});
  const [busy, setBusy] = useState(false);
  const p = v.people[at];
  const [copied, done] = useCopied(p.deal);
  const [saved, gotPdf] = useCopied("pdf");
  const w = words[p.deal] ?? split(p.note.body);
  const put = (x: Partial<Words>) => setWords((y) => ({ ...y, [p.deal]: { ...w, ...x } }));
  const mail = useRecipientEmail({ companyId: p.co, name: p.person?.name ?? null })?.email ?? null;
  const name = nameOf(row.c);
  const n = v.people.length;
  /** This person's own link, made the first time the note is used. */
  const link = async (): Promise<LinkView | null> => {
    if (made[p.deal]) return made[p.deal];
    const l = await api.dealLink(row.id, p.deal);
    if (share.failed(l)) return say(l.error, true), null;
    setMade((x) => ({ ...x, [p.deal]: l }));
    onShared();
    return l;
  };
  const gmail = async () => {
    // The tab opens on the tap itself, or the browser stops it. It goes to Gmail once the link is made.
    const tab = made[p.deal] || !v.links ? null : window.open("", "_blank");
    if (tab) tab.opener = null;
    setBusy(true);
    const l = v.links ? await link() : null;
    setBusy(false);
    if (v.links && !l) return tab?.close();
    const to = gmailLink(mail, p.note.subject, join(w, l?.url ?? null))!;
    if (tab) tab.location.href = to;
    else if (!window.open(to, "_blank", "noopener") && v.links && !made[p.deal]) say("Your browser stopped the new tab. Tap Open in Gmail again.", true);
  };
  const copy = async () => {
    setBusy(true);
    const l = v.links ? await link() : null;
    setBusy(false);
    if (v.links && !l) return;
    const ok = await share.copyWords(join(w, l?.url ?? null));
    if (ok) done();
    else say("Select the note to copy it", true);
  };
  const pdf = async () => {
    setBusy(true);
    const r = await cases.pdf(row.id, docOf(row.c, me));
    setBusy(false);
    if (cases.failed(r)) return say(r.error, true);
    gotPdf();
    onShared();
  };
  return (
    <section className="evb-p1" data-share-send>
      <div className="evb-pl">
        <h2>Send to someone in your Pipeline</h2>
        <p>{n === 1 ? "1 company is a good match." : `${n} companies are a good match.`}</p>
        <div role="radiogroup" aria-label="Who it goes to">
          {v.people.slice(0, all ? undefined : FEW).map((x, k) => (
            <button key={x.deal} type="button" role="radio" aria-checked={k === at} className={`evb-fit ${TONES[k % 3]}`} onClick={() => setAt(k)} data-fit={x.company}>
              <Who name={x.person?.name ?? null} co={{ id: x.co, name: x.company }} s={48} />
              <span>
                <b>{x.person ? `${x.person.name}, ${x.company}` : x.company}</b>
                <small>{x.why}</small>
              </span>
              {k === at ? <Tick /> : <i className="evb-rad" aria-hidden="true" />}
            </button>
          ))}
        </div>
        {n > FEW ? (
          <button type="button" className="evb-ln" aria-expanded={all} onClick={() => (setAll(!all), at >= FEW && setAt(0))}>
            {all ? "Show fewer" : `See ${n - FEW} more`}
          </button>
        ) : null}
      </div>
      <div className="evb-pr">
        <Teal stars={false} />
        <div className="evb-nt" data-share-note>
          <header>
            <Who name={p.person?.name ?? null} co={p.person ? null : { id: p.co, name: p.company }} s={44} />
            <span>
              <b>{p.person?.name ?? p.company}</b>
              {p.person ? <small>{[p.person.role, p.company].filter(Boolean).join(", ")}</small> : null}
            </span>
          </header>
          <Grow v={w.top} set={(top) => put({ top })} label="Your note" />
          {v.links ? (
            <div className="evb-lk">
              <CoPic co={{ id: row.co, name }} s={36} />
              <span>
                <b>{SEE}</b>
                <small>{name} case study</small>
              </span>
            </div>
          ) : null}
          {w.end || v.links ? <Grow v={w.end} set={(end) => put({ end })} label="The end of your note" /> : null}
        </div>
        <div className="evb-acts">
          {mail ? (
            <button type="button" className="evb-go" disabled={busy} onClick={() => void gmail()} data-gmail>
              Open in Gmail
            </button>
          ) : null}
          <button type="button" className={mail ? "evb-wt" : "evb-go"} disabled={busy} onClick={() => void copy()} data-copy-note>
            <Said on={copied} t="Copy the note" done="Copied" />
          </button>
          {v.links ? null : (
            <button type="button" className="evb-wt" disabled={busy} onClick={() => void pdf()} data-share-pdf>
              <Said on={saved} t="Download PDF" done="Downloaded" />
            </button>
          )}
        </div>
        {mail ? null : <p className="evb-nomail">{`No email on file for ${p.person ? p.person.first : p.company}`}</p>}
      </div>
    </section>
  );
}

const COUNTS = "Merlin counts how many times people open the link.";
function Link({ v, say, onShared }: { v: ShareView; say: Say; onShared: () => void }) {
  const [who, setWho] = useState("");
  const [pick, setPick] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<LinkView | null>(null);
  const [copied, done] = useCopied("link");
  const typed = who.trim();
  const many = pick ?? forMany(typed);
  const make = async () => {
    if (busy) return;
    // An empty box says what it wants: the cursor goes there.
    if (!typed) return document.getElementById("evb-who")?.focus();
    setBusy(true);
    const to = many ? { name: typed, company: "" } : whoFor(typed);
    const l = await share.createLink({ caseId: v.caseId, name: to.name, ...(to.company ? { company: to.company } : {}), ...(many ? { many: true } : {}) });
    setBusy(false);
    if (share.failed(l)) return l.status === 403 ? openPlans("views") : say(l.error, true);
    setMade(l);
    onShared();
    if (await share.copyWords(l.url)) done();
  };
  return (
    <section className="evb-box peach" data-share-link>
      <div className="evb-t">
        <LinkMark />
        <div>
          <h2>Use it in an email or on LinkedIn</h2>
          <p>{!v.links ? "On Pro, Merlin tells you when someone opens the link." : made ? (made.many ? COUNTS : `Merlin tells you when ${firstOf(made.to.name)} opens the link.`) : typed && many ? COUNTS : "Merlin tells you when someone opens the link."}</p>
        </div>
      </div>
      {!v.links ? (
        <button type="button" className="evb-dk" onClick={() => openPlans("views")} data-link-plans>
          See the plans
        </button>
      ) : made ? (
        <div className="evb-fld" data-link-made={made.many ? "many" : "one"}>
          <label htmlFor="evb-url">{made.many ? `The link for your ${made.to.name}` : `${possess(firstOf(made.to.name))} link`}</label>
          <div>
            <input id="evb-url" readOnly value={made.url} onFocus={(e) => e.target.select()} />
            <button type="button" onClick={async () => ((await share.copyWords(made.url)) ? done() : say("Select the link to copy it", true))}>
              <Said on={copied} t="Copy the link" done="Copied" />
            </button>
          </div>
          <button type="button" className="evb-ln" onClick={() => (setMade(null), setWho(""), setPick(null))}>
            Create another link
          </button>
        </div>
      ) : (
        <form
          className="evb-fld"
          onSubmit={(e) => {
            e.preventDefault();
            void make();
          }}
        >
          <label htmlFor="evb-who">Who’s the link for?</label>
          <div>
            <input id="evb-who" value={who} maxLength={80} autoComplete="off" placeholder="A person or “LinkedIn post”" onChange={(e) => setWho(e.target.value)} />
            <button type="submit" disabled={busy}>
              Create a link
            </button>
          </div>
          {typed ? (
            <div className="evb-seg" role="radiogroup" aria-label="How many people get the link">
              {[false, true].map((x) => (
                <button key={String(x)} type="button" role="radio" aria-checked={many === x} onClick={() => setPick(x)}>
                  {x ? "Many people" : "One person"}
                </button>
              ))}
            </div>
          ) : null}
        </form>
      )}
    </section>
  );
}
