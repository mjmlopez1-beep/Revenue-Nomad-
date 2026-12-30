"use client";
/** Who wrote from the member's public pages: the list, and one message with what they read and the deal it moved. Never behind a plan. */
import { studyWords } from "../../../look2/model";
import { dayAt } from "@/lib/localDay";
import { useCallback, useEffect, useState } from "react";
import { CompanyLogo, useToast } from "../../../../../ui/shared";
import { shortDay } from "@/lib/pipeline";
import { replyHref } from "@/lib/visitors/lead";
import { useApp } from "../../../../shell/pages";
import { setDealFocus } from "../../../dealFocus";
import { Av } from "../../../parts";
import { Failed, More, Skel } from "../../parts";
import { WIc } from "../../icons";
import { Field } from "../cases/Fields";
import * as api from "./api";
import { short } from "./Proof";

const at = (l: api.LeadView) => l.company?.name || l.email;
const Face = ({ l, s }: { l: api.LeadView; s: number }) => <i className="prf-face">{l.company ? <CompanyLogo name={l.company.name} domain={l.company.website || null} seed={l.company.id ?? undefined} size={s > 44 ? "lg" : "md"} /> : <Av name={l.name} s={s} />}</i>;

export function Leads({ id, me, onOpen, onBack, onCount }: { id: string | null; me: string; onOpen: (id: string | null) => void; onBack: () => void; onCount: () => void }) {
  const toast = useToast();
  const [all, setAll] = useState<api.LeadView[] | null>(null);
  const [full, setFull] = useState<api.LeadList["full"]>();
  const [bin, setBin] = useState(0);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const r = await api.leads();
    if (api.failed(r)) return setErr(r.error);
    setErr("");
    setAll(r.leads);
    setFull(r.full);
    setBin(r.bin ?? 0);
  }, []);
  useEffect(() => void load(), [load]);
  const run = async (work: () => Promise<api.LeadList | api.Fail>, say?: string) => {
    const r = await work();
    if (api.failed(r)) return toast(r.error, true), false;
    setAll(r.leads);
    setFull(r.full);
    setBin(r.bin ?? 0);
    onCount();
    if (say) toast(say, false, { only: true });
    return true;
  };
  const l = id ? all?.find((x) => x.id === id) : null;
  return (
    <div data-leads>
      <button type="button" className="cst-lk cst-back" onClick={() => (id ? onOpen(null) : onBack())}>
        <WIc n="back" /> {id ? "Your leads" : "Evidence Bank"}
      </button>
      {err && !all ? (
        <Failed what="Your leads didn’t load" error={err} retry={() => void load()} />
      ) : !all ? (
        <Skel />
      ) : l ? (
        <One key={l.id} l={l} me={me} run={run} gone={() => onOpen(null)} />
      ) : (
        <>
          <h1>Your leads</h1>
          {id ? <p className="cst-sub">That message is gone.</p> : null}
          {full ? <Full full={full} all={all} run={run} /> : null}
          {bin ? <Bin n={bin} run={run} /> : null}
          {all.length ? (
            <div className="prf-list prf-leads">
              {all.map((x) => (
                <button key={x.id} type="button" className="prf-r" onClick={() => onOpen(x.id)} data-lead={x.name}>
                  <Face l={x} s={40} />
                  <span>
                    {x.name}
                    <small>{at(x)}</small>
                  </span>
                  {x.done ? null : <em className="new">New</em>}
                  <time dateTime={x.at}>{shortDay(dayAt(x.at))}</time>
                </button>
              ))}
            </div>
          ) : (
            <p className="cst-sub">Nobody has written from your pages yet.</p>
          )}
        </>
      )}
    </div>
  );
}

const messages = (x: number) => `${x.toLocaleString("en-US")} message${x === 1 ? "" : "s"}`;
type Run = (work: () => Promise<api.LeadList | api.Fail>, say?: string) => Promise<boolean>;
/** Rows drawn at first, and with each "Show more": a list that was flooded holds thousands. */
const ROWS = 50;
const MORE = 500;
/** The list is full: how many were turned away, and the likely spam to read before it goes. */
function Full({ full, all, run }: { full: NonNullable<api.LeadList["full"]>; all: api.LeadView[]; run: Run }) {
  /** The messages they are shown, from the first press on: one that comes in after is not among them. */
  const [spam, setSpam] = useState<api.LeadView[] | null>(null);
  const [keep, setKeep] = useState<ReadonlySet<string>>(new Set());
  const [rows, setRows] = useState(ROWS);
  const [busy, setBusy] = useState(false);
  const go = async (what: Parameters<typeof api.leadRoom>[0]) => {
    setBusy(true);
    await run(() => api.leadRoom(what));
    setBusy(false);
  };
  const flip = (id: string) => setKeep((k) => (k.has(id) ? new Set([...k].filter((x) => x !== id)) : new Set([...k, id])));
  /** Only what is on the screen can go: a message they were not shown stays. */
  const shown = (spam ?? []).slice(0, rows);
  const gone = shown.filter((x) => !keep.has(x.id)).map((x) => x.id);
  const n = gone.length;
  return (
    <section className={`prf-alert${spam ? " open" : ""}`} data-leads-full>
      <h2>{spam ? (n ? `Delete ${messages(n)}?` : "Keep them all?") : `Your list is full. ${messages(full.turned)} turned away.`}</h2>
      {spam ? (
        <div className="prf-list">
          {shown.map((x) => (
            <label key={x.id} className="prf-r" data-spam={x.name}>
              <input type="checkbox" checked={!keep.has(x.id)} onChange={() => flip(x.id)} />
              <span>
                {x.name}
                <small>{x.email}</small>
                {x.note ? <small>{x.note}</small> : null}
              </span>
            </label>
          ))}
          {spam.length > rows ? (
            <button type="button" className="prf-r" onClick={() => setRows(rows + MORE)}>
              Show more
            </button>
          ) : null}
        </div>
      ) : null}
      <div className="cst-acts">
        {full.spam ? (
          <button type="button" className="m-btn m-btn-secondary cst-b1" disabled={busy} onClick={() => (spam ? void go(n ? gone : null) : setSpam(all.filter((x) => x.spam)))} data-leads-room>
            {spam ? (n ? n === 1 ? "Delete it" : "Delete them" : "Keep them all") : "Delete likely spam"}
          </button>
        ) : null}
        {spam && !n ? null : (
          <button type="button" className="m-btn m-btn-secondary cst-b1" disabled={busy} onClick={() => (spam ? (setSpam(null), setKeep(new Set()), setRows(ROWS)) : void go(null))}>
            {spam ? "Go back" : full.spam ? "Not now" : "Got it"}
          </button>
        )}
      </div>
    </section>
  );
}
/** What they deleted together, until it is gone for good. */
function Bin({ n, run }: { n: number; run: Run }) {
  const [busy, setBusy] = useState(false);
  const go = async (back: boolean) => {
    setBusy(true);
    await run(() => api.leadBin(back), back ? "Your messages are back" : "Deleted for good");
    setBusy(false);
  };
  return (
    <section className="prf-alert" data-leads-bin>
      <h2>{`Merlin deletes ${messages(n)} within 24 hours.`}</h2>
      <div className="cst-acts">
        <button type="button" className="m-btn m-btn-secondary cst-b1" disabled={busy} onClick={() => void go(true)} data-leads-back>
          Undo
        </button>
        <button type="button" className="m-btn m-btn-secondary cst-b1" disabled={busy} onClick={() => void go(false)}>
          Delete now
        </button>
      </div>
    </section>
  );
}

function One({ l, me, run, gone }: { l: api.LeadView; me: string; run: (work: () => Promise<api.LeadList | api.Fail>, say?: string) => Promise<boolean>; gone: () => void }) {
  const c = useApp();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const act = async (work: Parameters<typeof run>[0], say?: string) => {
    setBusy(true);
    const ok = await run(work, say);
    setBusy(false);
    return ok;
  };
  const openDeal = () => {
    void api.leadDone(l.id);
    setDealFocus(l.deal!.id);
    c.openPage("pipeline");
  };
  return (
    <div className="prf-lead" data-lead-open={l.name}>
      <section className="prf-card big">
        <header>
          <span className="prf-tag">{l.done ? "Lead" : "New lead"}</span>
          <More label={`More for ${l.name}`} items={[...(l.done ? [] : [{ t: "Mark it answered", go: () => void act(() => api.leadDone(l.id), "Marked answered") }]), { t: "Delete the message", danger: true, go: () => setSure(true) }]} />
        </header>
        <h1>{l.name} wants to talk to you.</h1>
        <div className="prf-who">
          <Face l={l} s={48} />
          <span>
            <b>{l.company ? [l.title, l.company.name].filter(Boolean).join(", ") : l.email}</b>
            <small>{l.company ? l.email : "Private email address"}</small>
            {l.company?.locked ? <small data-lead-locked>Company record locked</small> : null}
          </span>
        </div>
        {l.note ? <blockquote>“{l.note}”</blockquote> : null}
        {sure ? (
          <div className="cst-acts" role="alertdialog" aria-label="Delete the message">
            <button type="button" className="m-btn m-btn-primary cst-b1" disabled={busy} onClick={async () => (await act(() => api.leadDrop(l.id), "The message is deleted")) && gone()}>
              Delete it
            </button>
            <button type="button" className="m-btn m-btn-secondary cst-b1" onClick={() => setSure(false)}>
              Keep it
            </button>
          </div>
        ) : adding ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (await act(() => api.leadCompany(l.id, name))) setAdding(false);
            }}
          >
            <Field label="Their company">
              <input className="cst-in" value={name} maxLength={120} autoFocus autoComplete="off" placeholder="Name or website" onChange={(e) => setName(e.target.value)} />
            </Field>
            <div className="cst-acts">
              <button type="submit" className="m-btn m-btn-primary cst-b1" disabled={busy || !name.trim()}>
                Add their company
              </button>
              <button type="button" className="m-btn m-btn-secondary cst-b1" onClick={() => setAdding(false)}>
                Not now
              </button>
            </div>
          </form>
        ) : (
          <div className="cst-acts">
            <a className="m-btn m-btn-primary cst-b1" href={replyHref(l, me)} onClick={() => void act(() => api.leadDone(l.id))} data-reply>
              Reply to {l.first}
            </a>
            {l.deal ? (
              <button type="button" className="m-btn m-btn-secondary cst-b1" onClick={openDeal}>
                Open the deal
              </button>
            ) : !l.company ? (
              <button type="button" className="m-btn m-btn-secondary cst-b1" onClick={() => setAdding(true)}>
                Add their company
              </button>
            ) : !l.company.id && !l.undone ? (
              <button type="button" className="m-btn m-btn-secondary cst-b1" disabled={busy} onClick={() => void act(() => api.leadCompany(l.id, l.company!.website), `${l.company!.name} is in your pipeline`)}>
                Add to Pipeline
              </button>
            ) : null}
          </div>
        )}
      </section>
      <div className="prf-duo">
        {l.reads.length ? (
          <section className="prf-card">
            <span className="prf-tag gold">{`What ${l.first} read`}</span>
            <Reads list={l.reads} />
          </section>
        ) : null}
        {l.deal?.moved && l.company ? (
          <section className="prf-card" data-moved>
            <span className="prf-tag soft">Pipeline</span>
            <h2>{l.deal.was ? `${l.company.name} moved to Replied.` : `${l.company.name} is in your pipeline.`}</h2>
            <p>{l.deal.was ? `${l.deal.was} before` : "Added at Replied"}</p>
            <button type="button" className="m-btn m-btn-secondary" disabled={busy} onClick={() => void act(() => api.leadUndo(l.id), l.deal!.was ? `${l.company!.name} is back at ${l.deal!.was}` : `${l.company!.name} is off your pipeline`)} data-lead-undo>
              Undo
            </button>
          </section>
        ) : null}
      </div>
    </div>
  );
}
/** What was read, the longest first. */
export const Reads = ({ list }: { list: { kind: "proof" | "case"; title: string; secs: number }[] }) => (
  <ul className="prf-reads">
    {list.map((r, i) => (
      <li key={i}>
        <span>{r.kind === "case" ? studyWords(r.title) : r.title}</span>
        {r.secs >= 1 ? <small>{short(r.secs)}</small> : null}
      </li>
    ))}
  </ul>
);
