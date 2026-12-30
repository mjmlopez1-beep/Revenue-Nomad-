"use client";
/** The member's Proof page in Merlin: who read it over 30 days, and what is on it. */
import { useEffect, useState } from "react";
import { BrandLogo } from "../../../../../ui/BrandLogo";
import { useOver } from "../../../../../ui/instant";
import { useToast } from "../../../../../ui/shared";
import { PROOF_LIMITS } from "@/lib/proof/types";
import { howLong } from "@/lib/visitors/words";
import { openPlans } from "../../../../Billing";
import { tapVia } from "../../../../instantStores";
import { Failed, Skel, Switch } from "../../parts";
import type { CaseRow, CasesView } from "../cases/api";
import { Field } from "../cases/Fields";
import { nameOf, theirs } from "../cases/model";
import * as api from "./api";
import { Look } from "./Look";
import { OwnRow } from "./Own";
import { Address, HELD, plainUrl } from "./Public";
import { SiteOffer } from "./Site";

export const short = (secs: number) => howLong(secs).replace(/minutes?/, "min").replace(/seconds?/, "sec");
export const Mark = ({ src, name }: { src: string | null | undefined; name: string }) =>
  // eslint-disable-next-line @next/next/no-img-element
  src ? <img className="prf-mk" src={src} alt="" /> : <span className="prf-mk" aria-hidden="true">{name.trim().charAt(0).toUpperCase()}</span>;
const logoOf = (r: CaseRow | undefined) => (r?.c.clientNamed ? r.c.page.brand?.logo : null);
const peopleWords = (n: number) => `${n} ${n === 1 ? "person wants" : "people want"} to talk to you.`;

export function Numbers({ v, cases, onView, onEdit, onLeads, onSite }: { v: api.ProofView; onView: (v: api.ProofView) => void; cases: CaseRow[]; onEdit: () => void; onLeads: () => void; onSite: () => void }) {
  const [n, setN] = useState<api.ProofNumbers | null>(null);
  const [err, setErr] = useState("");
  const load = async () => {
    const r = await api.numbers();
    if (api.failed(r)) return setErr(r.error);
    setErr("");
    setN(r.numbers);
  };
  useEffect(() => void load(), []);
  const url = v.home!.url;
  const top = Math.max(1, ...(n?.cases ?? []).map((c) => c.companies));
  return (
    <div data-proof-numbers>
      <div className="prf-hd">
        <div>
          <h1>Your Proof page</h1>
          <p>{`${plainUrl(url)} · Last 30 days`}</p>
        </div>
        <div className="cst-acts">
          <a className="m-btn m-btn-secondary cst-b1" href={url} target="_blank" rel="noopener">
            Open the page
          </a>
          <button type="button" className="m-btn m-btn-secondary cst-b1" onClick={onEdit} data-edit-proof>
            Edit
          </button>
        </div>
      </div>
      {err ? (
        <Failed what="Your numbers didn’t load" error={err} retry={() => void load()} />
      ) : !n ? (
        <Skel />
      ) : (
        <>
          <dl className="prf-nums">
            {[
              [n.companies, n.companies === 1 ? "Company visited" : "Companies visited"],
              [n.readers, "Read a case study"],
              [n.leads, n.leads === 1 ? "Lead" : "Leads"],
              [n.pdfs, "Downloaded a PDF"],
            ].map(([x, t]) => (
              <div key={t}>
                <dt>{t}</dt>
                <dd>{x.toLocaleString("en-US")}</dd>
              </div>
            ))}
          </dl>
          {n.cases.length ? (
            <div className="prf-scroll" role="region" aria-label="Your case studies" tabIndex={0}>
              <table className="prf-t">
                <thead>
                  <tr>
                    <th scope="col">Case study</th>
                    <th scope="col">Companies that read it</th>
                    <th scope="col">Usual read</th>
                    <th scope="col">Leads</th>
                    <th scope="col">PDF</th>
                  </tr>
                </thead>
                <tbody>
                  {n.cases.map((c) => (
                    <tr key={c.id}>
                      <th scope="row">
                        <span>
                          <Mark src={logoOf(cases.find((r) => r.id === c.id))} name={c.title} />
                          {c.title}
                        </span>
                      </th>
                      <td data-l="Companies that read it">
                        <span>
                          <i aria-hidden="true">
                            <u style={{ width: `${(c.companies / top) * 100}%` }} />
                          </i>
                          {c.companies}
                        </span>
                      </td>
                      <td data-l="Usual read">{c.companies ? short(c.secs) : "None yet"}</td>
                      <td data-l="Leads">{c.leads}</td>
                      <td data-l="PDF">{c.pdfs}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {v.leads?.open ? (
            <section className="prf-next">
              <div>
                <span className="prf-tag">Do this next</span>
                <h2>{peopleWords(v.leads.open)}</h2>
              </div>
              <button type="button" className="m-btn m-btn-primary cst-b1" onClick={onLeads}>
                Open your leads
              </button>
            </section>
          ) : v.talk === "pro" && n.readers && !v.no.includes("talk") ? (
            <TalkOffer readers={n.readers} onNo={() => void api.no("talk").then((r) => !api.failed(r) && onView(r))} />
          ) : v.site === "off" && !v.no.includes("site") ? (
            <SiteOffer onGo={onSite} onNo={() => void api.no("site").then((r) => !api.failed(r) && onView(r))} />
          ) : null}
        </>
      )}
    </div>
  );
}
/** On Free, once someone read: what the button would have let them do. */
function TalkOffer({ readers, onNo }: { readers: number; onNo: () => void }) {
  return (
    <section className="prf-next prf-offer" data-talk-offer>
      <div>
        <span className="prf-tag">Your Proof page</span>
        <h2>{`${readers} ${readers === 1 ? "company" : "companies"} read a case study.`}</h2>
        <p>A Talk button lets them write to you.</p>
        <div className="cst-acts">
          <button type="button" className="m-btn m-btn-primary cst-b1" onClick={() => openPlans("billing")}>
            Add a Talk button with Pro
          </button>
          <button type="button" className="m-btn m-btn-secondary cst-b1" onClick={onNo} data-no-talk>
            Not now
          </button>
        </div>
      </div>
      <div className="prf-pic" role="img" aria-label="A new lead: Dana Whitfield wants to talk to you.">
        <div aria-hidden="true">
          <span className="prf-tag">New lead</span>
          <b>Dana Whitfield wants to talk to you.</b>
          <q>We just hired our first sales team. Can we talk this week?</q>
          <i>Reply to Dana</i>
        </div>
      </div>
    </section>
  );
}

export function Edit({ v: held, view, onView, onCase, onCompany, onDown, onSite, onMenu, onOwn }: { onMenu: () => void; onOwn: () => void; onSite: () => void; v: api.ProofView; view: CasesView; onView: (v: api.ProofView) => void; onCase: (id: string) => void; onCompany: () => void; onDown: () => void }) {
  const toast = useToast();
  const v = useOver(api.proofLane, held);
  const h = v.home!;
  const [head, setHead] = useState(h.head);
  const [busy, setBusy] = useState("");
  const [sure, setSure] = useState(false);
  // A switch shows the tap at once and saves behind it (app/ui/instant.ts).
  const tap = async (k: string, show: (x: api.ProofView) => api.ProofView, work: () => Promise<api.ProofView | api.Fail>, say: string) => {
    const r = await tapVia(api.proofLane, k, show, work, onView);
    if (!r.overtaken) toast(r.ok ? say : r.message, !r.ok, { only: true });
  };
  const run = async (k: string, work: () => Promise<api.ProofView | api.Fail>, say: string, done?: () => void) => {
    if (busy) return;
    setBusy(k);
    const r = await work();
    setBusy("");
    if (api.failed(r)) return toast(r.error, true);
    onView(r);
    toast(say, false, { only: true });
    done?.();
  };
  const ready = view.cases.filter((r) => r.at === "ready" && !r.locked);
  const rows = [...v.order.flatMap((id) => ready.find((r) => r.id === id) ?? []), ...ready.filter((r) => !v.order.includes(r.id))];
  const typed = head.trim();
  return (
    <div className="prf-two wide" data-proof-edit>
      <section>
        <h1>Your Proof page</h1>
        <Address url={h.url} on={h.on} says={h.held ? "Taken down" : h.on ? "Public" : "Not public"} />
        {h.held ? <p>{HELD}</p> : null}
        <div className="prf-list">
          <p>Case studies on the page</p>
          {rows.map((r) => {
            const on = v.order.includes(r.id);
            const who = nameOf(r.c);
            return (
              <div key={r.id} className="prf-r" data-on-proof={who}>
                <Mark src={logoOf(r)} name={who} />
                <button type="button" className="prf-nm" onClick={() => onCase(r.id)}>
                  {who}
                </button>
                {on && v.order[0] === r.id ? (
                  <em>Leads the page</em>
                ) : on ? (
                  <button type="button" className="cst-lk" disabled={!!busy} onClick={() => void run(r.id, () => api.first(r.id), `${who} leads the page`)}>
                    Put first
                  </button>
                ) : null}
                {v.pages[r.id] ? (
                  <Switch on={on} disabled={v.pages[r.id].held} set={(x) => void tap(r.id, (y) => ({ ...y, order: x ? [...y.order.filter((z) => z !== r.id), r.id] : y.order.filter((z) => z !== r.id) }), () => (x ? api.publish(r.id, v.pages[r.id].hide) : api.unpublish(r.id)), x ? `${who} is public` : `${theirs(who)} page is down`)} label={`Show ${who}`} />
                ) : (
                  <button type="button" className="m-btn m-btn-secondary" onClick={() => onCase(r.id)}>
                    Check and publish
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {v.reviews ? (
          <div className="prf-list">
            <div className="prf-r">
              <BrandLogo brand="revenue-nomad" size={36} named />
              <span>
                Show my Revenue Nomad reviews
                <small>{`${v.reviews} ${v.reviews === 1 ? "review" : "reviews"} on your profile`}</small>
              </span>
              <Switch on={h.rn} set={(x) => void tap("rn", (y) => (y.home ? { ...y, home: { ...y.home, rn: x } } : y), () => api.home({ rn: x }), x ? "Your reviews are on the page" : "Your reviews are off the page")} label="Show my Revenue Nomad reviews" />
            </div>
          </div>
        ) : null}
        <form
          className="prf-list pad"
          onSubmit={(e) => {
            e.preventDefault();
            void run("head", () => api.home({ head: typed }), "The page has your headline", () => setHead(typed));
          }}
        >
          <Field label="The headline">
            <input className="cst-in" value={head} maxLength={PROOF_LIMITS.head} onChange={(e) => setHead(e.target.value)} />
          </Field>
          <div className="cst-acts">
            <button type="submit" className="m-btn m-btn-secondary" disabled={!!busy || !typed || typed === h.head}>
              Save the headline
            </button>
            {typed !== v.head ? (
              <button type="button" className="cst-lk gr" onClick={() => setHead(v.head)}>
                Use Merlin’s headline
              </button>
            ) : null}
          </div>
        </form>
        {v.site && h.on ? (
          <div className="prf-list">
            <div className="prf-r" data-site-row={v.site}>
              <span>
                Case studies in your website’s menu
                <small>{v.site === "on" ? "On your website" : "Not there yet"}</small>
              </span>
              <button type="button" className="m-btn m-btn-secondary" onClick={onSite} data-connect-site>
                {v.site === "on" ? "Open" : "Connect my website"}
              </button>
            </div>
          </div>
        ) : null}
        {v.menu && h.on ? (
          <div className="prf-list">
            <div className="prf-r">
              <span>
                Your website’s menu on this page
                <small>{v.menu.links ? "Buyers see it" : "Not there yet"}</small>
              </span>
              <button type="button" className="m-btn m-btn-secondary" onClick={onMenu} data-menu-open>
                {v.menu.links ? "Change" : "Add my menu"}
              </button>
            </div>
          </div>
        ) : null}
        {v.own ? <OwnRow own={v.own} onOpen={onOwn} /> : null}
        <div className="cst-acts">
          <button type="button" className="m-btn m-btn-secondary cst-b1" onClick={onCompany}>
            {v.company ? "Change my company" : "Add your company"}
          </button>
          {h.on ? (
            sure ? (
              <span className="cst-acts" role="alertdialog" aria-label="Take your Proof page down">
                <button type="button" className="m-btn m-btn-primary" disabled={!!busy} onClick={() => void run("off", api.homeOff, "Your Proof page is down", onDown)}>
                  Take it down
                </button>
                <button type="button" className="m-btn m-btn-secondary" onClick={() => setSure(false)}>
                  Keep it
                </button>
              </span>
            ) : (
              <button type="button" className="cst-lk gr" onClick={() => setSure(true)} data-home-off>
                Take it down
              </button>
            )
          ) : null}
        </div>
      </section>
      <aside>
        <p>What buyers see</p>
        <Look ask={{ head: typed }} key={`${v.menu?.links?.length ?? 0} ${v.order.join()} ${h.rn} ${v.company?.at ?? ""}`} label="Your Proof page" />
      </aside>
    </div>
  );
}
