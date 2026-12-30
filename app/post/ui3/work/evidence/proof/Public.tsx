"use client";
/** One case study's public page: what it shows, and Publish. Nothing is public before that tap, and Take it down works at once. */
import { useState } from "react";
import { useToast } from "../../../../../ui/shared";
import { openPlans } from "../../../../Billing";
import { WIc } from "../../icons";
import { Switch } from "../../parts";
import { copyWords } from "../share/api";
import type { CaseRow, CasesView } from "../cases/api";
import { nameOf, theirs } from "../cases/model";
import * as api from "./api";
import { Brand } from "./Company";
import { Look } from "./Look";

export const plainUrl = (u: string) => u.replace(/^https?:\/\//, "").replace(/\/$/, "");
/** Whether it is public, its address, and the two things to do with an address. */
export function Address({ url, on, says }: { url: string; on: boolean; says: string }) {
  const toast = useToast();
  return (
    <div className="prf-adr">
      <span className={`prf-st${on ? " on" : ""}`}>{says}</span>
      {on ? (
        <>
          <a href={url} target="_blank" rel="noopener">
            {plainUrl(url)}
          </a>
          <button type="button" className="m-btn m-btn-secondary" onClick={async () => ((ok) => toast(ok ? "The link is copied" : "Select the address to copy it", !ok))(await copyWords(url))}>
            Copy the link
          </button>
        </>
      ) : null}
    </div>
  );
}
export const HELD = "Merlin took this page down after a report";

export function Public({ row, view, v, onView, onFirst, onCompany, onHome }: { row: CaseRow; view: CasesView; v: api.ProofView; onView: (v: api.ProofView) => void; onFirst: () => void; onCompany: () => void; onHome: () => void }) {
  const toast = useToast();
  const p = v.pages[row.id];
  const [hide, setHide] = useState<api.Hides>(p?.hide ?? {});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<api.Fail | null>(null);
  const who = nameOf(row.c);
  const up = !!p?.on && !p.waits;
  const same = JSON.stringify(Object.keys(hide).sort()) === JSON.stringify(Object.keys(p?.hide ?? {}).sort());
  const news = up && (p.changed || !same);
  const flip = (k: keyof api.Hides, on: boolean) => setHide((h) => ((x) => (on ? { ...x, [k]: true as const } : x))(Object.fromEntries(Object.entries(h).filter(([y]) => y !== k)) as api.Hides));
  const go = async (work: () => Promise<api.ProofView | api.Fail>, done: (r: api.ProofView) => void) => {
    setBusy(true);
    setErr(null);
    const r = await work();
    setBusy(false);
    if (api.failed(r)) return setErr(r);
    onView(r);
    done(r);
  };
  const publish = () =>
    go(() => api.publish(row.id, hide), (r) => {
      if (!up && !r.home?.on && !r.home?.held && !r.no.includes("home")) return onFirst();
      toast(up ? "The public page has your changes" : `${who} is public`);
    });
  const toggles = [
    ...(row.c.clientNamed && row.c.clientName ? [["client", "The client’s name"] as const] : []),
    ...(row.c.quote?.text || row.c.page.quote2 ? [["quote", "What the client said"] as const] : []),
    ...(row.c.page.chart ? [["chart", "The chart"] as const] : []),
    ...(view.me.photo ? [["photo", "Your photo"] as const] : []),
  ];
  return (
    <div className="prf-two wide" data-public={who}>
      <section>
        <h1>{`${theirs(who)} public page`}</h1>
        <Address url={p?.url ?? ""} on={up} says={p?.held ? "Taken down" : up ? "Public" : "Only you can see this"} />
        {p?.held ? <p>{HELD}</p> : null}
        <div className="prf-list">
          <div className="prf-r">
            {v.company && !v.company.solo ? <Brand c={v.company} /> : <span>{v.company ? "Your own name" : "Your company"}</span>}
            <button type="button" className="m-btn m-btn-secondary" onClick={onCompany}>
              {v.company ? "Change" : "Add your company"}
            </button>
          </div>
          {toggles.map(([k, t]) => (
            <div key={k} className="prf-r">
              <span>{t}</span>
              <Switch on={!hide[k]} set={(on) => flip(k, !on)} label={`Show ${t.charAt(0).toLowerCase()}${t.slice(1)}`} />
            </div>
          ))}
        </div>
        {err ? (
          <p className="cst-err" role="alert">
            {err.error}
          </p>
        ) : null}
        <div className="cst-acts">
          {err?.upgrade ? (
            <button type="button" className="m-btn m-btn-primary cst-b1" onClick={() => openPlans("billing")}>
              See the plans
            </button>
          ) : p?.held ? null : !up || news ? (
            <button type="button" className="m-btn m-btn-primary cst-b1" disabled={busy} onClick={() => void publish()} data-publish>
              {up ? "Publish the changes" : "Publish"}
            </button>
          ) : v.home?.on ? (
            <button type="button" className="m-btn m-btn-secondary cst-b1" onClick={onHome}>
              Your Proof page
            </button>
          ) : (
            <button type="button" className="m-btn m-btn-primary cst-b1" onClick={onFirst}>
              Start your Proof page
            </button>
          )}
          {up ? (
            <button type="button" className="cst-lk gr" disabled={busy} onClick={() => void go(() => api.unpublish(row.id), () => toast(`${theirs(who)} page is down`))} data-unpublish>
              Take it down
            </button>
          ) : null}
        </div>
      </section>
      <aside>
        <p>What buyers see</p>
        <Look ask={{ caseId: row.id, hide }} label={`${theirs(who)} public page`} key={v.company?.at ?? ""} />
      </aside>
    </div>
  );
}

/** The first case study is public: the page that holds all of them. */
export function Start({ name, onView, onLater, onDone }: { name: string | null; onView: (v: api.ProofView) => void; onLater: () => void; onDone: (v: api.ProofView) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const r = await api.home();
    setBusy(false);
    if (api.failed(r)) return toast(r.error, true);
    onView(r);
    if (!r.site) toast("Your Proof page is public");
    onDone(r);
  };
  return (
    <div className="prf-start" data-start-proof>
      <section>
        {name ? (
          <span className="prf-ok">
            <WIc n="check" /> {name} is public
          </span>
        ) : null}
        <h1>{name ? "Start your Proof page with this case study" : "Start your Proof page"}</h1>
        <p>Every case study you publish joins the page.</p>
        <div className="cst-acts">
          <button type="button" className="m-btn m-btn-primary cst-b1" disabled={busy} onClick={() => void go()} data-publish-home>
            Publish my Proof page
          </button>
          <button type="button" className="m-btn m-btn-secondary cst-b1" onClick={onLater}>
            Not now
          </button>
        </div>
      </section>
      <Look ask={{}} h={1.2} label="Your Proof page" />
    </div>
  );
}
