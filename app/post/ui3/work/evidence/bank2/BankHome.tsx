"use client";

/**
 * Evidence Bank (RN_EVBANK): who wants to talk, who is reading, and what each case study did in the last 30 days. Before anyone has, the
 * companies in the member's Pipeline a case study fits, and an example of what comes back, until they do something on it. From the
 * owner's approved drawings of Dec 31, 2026. Every number and name is from lib/evbank; a part with nothing to say is not drawn.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { EvView } from "@/lib/evbank/store";
import { wantHead } from "@/lib/evbank/words";
import { useToast } from "../../../../../ui/shared";
import { openPlans } from "../../../../Billing";
import * as evidence from "../../../../evidence/api";
import { useApp } from "../../../../shell/pages";
import { Failed, More, Skel, type MenuItem } from "../../parts";
import * as cases from "../cases/api";
import { docOf, HID, hidden, nameOf } from "../cases/model";
import { useApprove } from "../cases/Ready";
import { Shot } from "../cases/Shot";
import * as share from "../share/api";
import * as api from "./api";
import { CoPic, Lines, Who } from "./art";
import { Example, Hero } from "./Bits";
import { DealBtn, ReaderCard, Reply, useDoes, WantCard } from "./Reader";
import "./bank2.css";

const SHOWN = 4;
const TONES = ["lime", "cream", "sky"] as const;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
function whenSaid(at: string): string {
  const d = new Date(at);
  const back = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  return back <= 0 ? "today" : back === 1 ? "yesterday" : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export interface BankDoes {
  open: (r: cases.CaseRow) => void;
  share: (id: string) => void;
  /** The PDF, a proposal, the drafts: the screen with every way to use one. */
  use: (id: string) => void;
  links: (id: string) => void;
  add: () => void;
  /** A case study with something of it changed. */
  put: (r: cases.CaseRow) => void;
  reload: () => Promise<void>;
}

export function BankHome({ v, more, on, tick }: { v: cases.CasesView; /** Their Proof page, and what else waits. */ more: ReactNode; on: BankDoes; /** Something was shared: read again. */ tick: number }) {
  const c = useApp();
  const toast = useToast();
  const [ev, setEv] = useState<EvView | null>(null);
  const [err, setErr] = useState("");
  const [all, setAll] = useState(false);
  const [sure, setSure] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await api.view();
    if (share.failed(r)) return setErr(r.error);
    setErr("");
    setEv(r);
  }, []);
  useEffect(() => void load(), [load, tick]);
  const does = useDoes(() => void load());
  const ok = useApprove(on.put);
  if (err && !ev) return <Failed what="Your readers didn’t load" error={err} retry={() => void load()} />;
  if (!ev) return <Skel />;

  /** A tap on the designed page itself: its example is behind them, on every device. */
  const begin = () => void (ev.begun || c.act({ type: "settings", evBegun: true }, { quiet: true, silentError: true }));
  const row = (id: string | null) => v.cases.find((x) => x.id === id) ?? null;
  const ready = v.cases.filter((r) => r.at === "ready" && !r.locked);
  const { nums } = ev;
  const seen = nums.opens > 0 || nums.asks > 0;
  const want = ev.wants[0];
  const rest = ev.wants.slice(1);
  const readers = rest.length + ev.readers.length;
  const lead = row(ev.lead);
  const fits = (lead && ev.fits[lead.id]) || [];
  const best = seen ? null : lead;
  const most = seen ? [...ready].sort((a, b) => (ev.cases[b.id]?.opens ?? 0) - (ev.cases[a.id]?.opens ?? 0))[0] : null;
  const list = [...v.cases].sort((a, b) => rank(a) - rank(b) || (ev.cases[b.id]?.opens ?? 0) - (ev.cases[a.id]?.opens ?? 0) || Number(b.id === best?.id) - Number(a.id === best?.id));
  const shareIt = (id: string) => (begin(), on.share(id));
  const free = v.can === "one";
  const room = free ? !v.cases.length : v.cases.length < v.limit;

  const drop = async (r: cases.CaseRow) => {
    setSure(null);
    const x = await cases.remove(r.id);
    if (cases.failed(x)) return toast(x.error, true);
    await on.reload();
    toast(`${nameOf(r.c)} is removed`);
  };
  const card = async (r: cases.CaseRow) => {
    const x = await evidence.card(r.id, !r.card);
    if (evidence.failed(x)) return toast(x.error, true);
    await on.reload();
    toast(r.card ? "Taken off your Fractionals card" : "Your Fractionals card shows it");
  };

  // The page has one main heading: its own, or the first card's before anything was opened.
  const H = seen ? "h2" : "h1";
  const hero = want ? (
    <Hero
      kind={want.note ? "want" : "want quiet"}
      say={
        <>
          <div className="evb-per">
            <Who name={want.other ? null : want.name} co={want.co} s={64} />
            <span>
              <b>{want.name}</b>
              {want.role ? <small>{want.role}</small> : null}
              {want.co?.locked ? <small data-lead-locked>Company record locked</small> : null}
            </span>
          </div>
          <H>{wantHead(want)}</H>
          <div className="evb-acts">
            <Reply w={want} does={does} cls="evb-go" />
            <DealBtn w={want} does={does} cls="evb-dk" />
          </div>
        </>
      }
      art={
        <div className="evb-bub">
          {want.note ? <p>“{want.note}”</p> : <p>{`${want.other ? "Someone new" : want.first} tapped Talk on ${want.study}.`}</p>}
          <footer>{want.note ? `Sent ${whenSaid(want.at)} from ${want.study}` : whenSaid(want.at).replace(/^./, (x) => x.toUpperCase())}</footer>
        </div>
      }
    />
  ) : lead && fits.length ? (
    <Hero
      kind="match"
      say={
        <>
          <H>{`${fits.length === 1 ? `${fits[0].company} matches` : `${fits.length} companies in your Pipeline match`} your ${nameOf(lead.c)} case study.`}</H>
          <p>{fits.length === 1 ? "Merlin wrote the note for you." : "Merlin writes the note to each one."}</p>
          <button type="button" className="evb-go" onClick={() => shareIt(lead.id)} data-share-lead>
            Share it
          </button>
        </>
      }
      art={
        <>
          <Lines n={Math.min(3, fits.length)} />
          <div className="evb-mid">
            <Shot d={docOf(lead.c, v.me)} h={0.98} />
          </div>
          <ul className="evb-to" data-n={Math.min(3, fits.length)}>
            {fits.slice(0, 3).map((f) => (
              <li key={f.co}>
                <button type="button" onClick={() => c.openCompany(f.co)} aria-label={`Open ${f.company}`}>
                  <CoPic co={{ id: f.co, name: f.company }} s={40} />
                  <span>
                    <b>{f.company}</b>
                    <small>{f.why}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      }
    />
  ) : ready.length && !seen ? (
    <Hero
      kind="another"
      say={
        <>
          <H>{`Put your ${nameOf(ready[0].c)} case study in front of someone.`}</H>
          <p>{ev.links ? "Merlin tells you when they open the link." : "Your PDF is ready to send."}</p>
          <button type="button" className="evb-go" onClick={() => shareIt(ready[0].id)} data-share-lead>
            Share it
          </button>
        </>
      }
      art={
        <div className="evb-tilt">
          <Shot d={docOf(ready[0].c, v.me)} h={0.98} />
        </div>
      }
    />
  ) : null;

  return (
    <div className="evb-page" data-evbank={seen || readers || want ? "results" : "quiet"}>
      {seen ? (
      <div className="evb-hd">
        <h1>Your case studies</h1>
          <ul className="evb-nm" data-ev-nums>
            <li className="when">Last 30 days</li>
            <li className="fo" data-n="opens">
              <b>{nums.opens}</b>
              <span>{nums.opens === 1 ? "time" : "times"} opened</span>
            </li>
            <li className="gold" data-n="ends">
              <b>{nums.ends}</b>
              <span>read to the end</span>
            </li>
            <li className="lm" data-n="asks">
              <b>{nums.asks}</b>
              <span>asked to talk</span>
            </li>
          </ul>
      </div>
      ) : hero ? null : (
        <h1 className="w-sr">Evidence Bank</h1>
      )}
      {hero}
      {readers ? (
        <section className="evb-sec" data-ev-readers={readers}>
          <div className="evb-sh">
            <h2>Who’s reading</h2>
            {readers > SHOWN ? (
              <button type="button" className="evb-ln" aria-expanded={all} onClick={() => setAll(!all)}>
                {all ? "Show fewer" : `See all ${readers} readers`}
              </button>
            ) : null}
          </div>
          <ul className="evb-g4">
            {[...rest.map((w) => <WantCard key={w.key} w={w} does={does} />), ...ev.readers.map((r, n) => <ReaderCard key={r.key} r={r.btn?.go === "another" && ready.length < 2 ? { ...r, btn: { t: "Follow up", go: "follow" } } : r} n={n + rest.length} does={does} />)].slice(0, all ? undefined : SHOWN)}
          </ul>
        </section>
      ) : ev.begun || want ? null : (
        <Example h="You’ll see who reads your case studies." buttons />
      )}
      <section className="evb-sec" data-ev-cases>
        <div className="evb-sh">
          <h2>{seen ? "Results by case study" : "Your case studies"}</h2>
          {room ? (
            <button type="button" className="evb-dk sm" onClick={on.add} data-add-case>
              Add a case study
            </button>
          ) : free ? (
            <button type="button" className="evb-dk sm" onClick={() => openPlans("views")} data-add-case="plans">
              Add more on Pro
            </button>
          ) : (
            <p>{`Evidence Bank holds ${v.limit} case studies`}</p>
          )}
        </div>
        <ul className="evb-g3">
          {list.map((r, n) => {
            const k = ev.cases[r.id] ?? { opens: 0, ends: 0, asks: 0 };
            const name = nameOf(r.c);
            const left = r.gaps.length;
            const tag = r.at !== "ready" || r.locked ? null : r.id === most?.id && k.opens && ready.length > 1 ? "Most opened" : r.id === best?.id && ready.length > 1 ? "Best match" : null;
            const items: MenuItem[] = [
              { t: "Open it", go: () => on.open(r) },
              ...(r.at === "ready" ? [{ t: "Other ways to use it", go: () => on.use(r.id) }] : []),
              ...(r.at === "ready" && r.used.links ? [{ t: "See its links", go: () => on.links(r.id) }] : []),
              ...(r.at === "ready" && !free ? [{ t: r.card ? "Take it off my card" : "Show on my Fractionals card", go: () => void card(r) }] : []),
              { t: "Remove it", danger: true, go: () => setSure(r.id) },
            ];
            return (
              <li key={r.id} className={`evb-ks ${TONES[n % 3]}`} data-case={name} data-at={r.at}>
                <button type="button" className="evb-win" aria-label={`Open ${name}`} disabled={r.locked} onClick={() => on.open(r)}>
                  <Shot d={docOf(r.c, v.me)} h={0.86} />
                </button>
                {tag ? <span className="evb-best">{tag}</span> : null}
                {r.locked ? null : (
                  <span className="evb-mr">
                    <More label={`More for ${name}`} items={items} />
                  </span>
                )}
                <div className="evb-kb">
                  <h3 className={r.at === "ready" && !hidden(r.c) ? "w-sr" : ""}>{name}</h3>
                  {hidden(r.c) ? <p>{HID}</p> : null}
                  {sure === r.id ? (
                    <div className="evb-two" role="alertdialog" aria-label={`Remove ${name}`}>
                      <button type="button" className="evb-b" onClick={() => void drop(r)}>
                        Remove it
                      </button>
                      <button type="button" className="evb-b wh" onClick={() => setSure(null)}>
                        Keep it
                      </button>
                    </div>
                  ) : r.locked ? (
                    <>
                      <p className="evb-no">Pro opens this one</p>
                      <button type="button" className="evb-b" onClick={() => openPlans("views")}>
                        See the plans
                      </button>
                    </>
                  ) : r.at !== "ready" ? (
                    <>
                      <p className="evb-no">{left || r.at === "going" ? `${plural(left || 6, r.at === "going" ? "question" : "part")} left` : r.blank ? "One line is not finished" : "Ready for you to check"}</p>
                      <button type="button" className="evb-b" onClick={() => on.open(r)} data-finish={name}>
                        {r.at === "going" ? "Finish it" : left ? "Fill it in" : r.blank ? "Finish this line" : "Check it"}
                      </button>
                    </>
                  ) : (
                    <>
                      {k.opens || k.asks ? (
                        <dl>
                          <div>
                            <dd>{k.opens}</dd>
                            <dt>opened</dt>
                          </div>
                          <div>
                            <dd>{k.ends}</dd>
                            <dt>read to the end</dt>
                          </div>
                          <div className={k.asks ? "hot" : ""}>
                            <dd>{k.asks}</dd>
                            <dt>asked to talk</dt>
                          </div>
                        </dl>
                      ) : (
                        <p className="evb-no">{r.used.opened ? "Not opened in 30 days" : "Not opened yet"}</p>
                      )}
                      {r.approved ? (
                        <button type="button" className="evb-b" onClick={() => shareIt(r.id)} data-share={name}>
                          Share
                        </button>
                      ) : (
                        <button type="button" className="evb-b" disabled={ok.busy} onClick={() => void ok.approve(r.id)} data-approve={name}>
                          Approve it
                        </button>
                      )}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      {more}
    </div>
  );
}
const rank = (r: cases.CaseRow) => (r.locked ? 3 : r.at === "ready" ? 0 : 1);
