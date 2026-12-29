"use client";

/**
 * Who Merlin found in the member's own Google account, before anybody counts. Best matches come ticked; Everyone else does not.
 * The page keeps only what the member changed, and Keep sends that (lib/paths/findwhoCore.ts FwPick), never the list.
 */
import { useEffect, useRef, useState } from "react";
import { foundHead, dayOf, keepSay, sideHead, tickOf, type FwAll, type FwIcon, type FwResults, type FwRow, type FwTab } from "@/lib/paths/findwhoCore";
import type { W2Company } from "@/lib/paths/warm2Core";
import { BrandLogo } from "../../../../ui/BrandLogo";
import { useToast } from "../../../../ui/shared";
import { useMedia } from "../../../hooks";
import { load as loadNetwork } from "../../../network/useNetwork";
import { loadKnown, loadPaths } from "../../../network/usePaths";
import { Failed } from "../../../states";
import { Av } from "../../parts";
import { staleW2, w2Post } from "../data";
import { Sheet } from "../Notes";
import type { Nav } from "../Warm2";
import { Bones, CoCell, FwHead } from "./FindHome";
import { More, usePages } from "./pages";

const BRAND: Record<FwIcon, "google-calendar" | "gmail" | "google"> = { calendar: "google-calendar", gmail: "gmail", google: "google" };

/** Everything that rests on who the member knows is asked again. */
const changed = () => {
  void loadPaths(true);
  void loadKnown(true);
  void loadNetwork(true);
  staleW2();
};

/** Short in the table, in full on the card at the side. */
const Why = ({ r, full }: { r: FwRow; full?: boolean }) => (r.why ? <span className={`cx3-tag ${r.why.tone}`}>{full ? r.why.say : r.why.short}</span> : <small>No match yet</small>);

export function Results({ nav }: { nav: Nav }) {
  const toast = useToast();
  const [tab, setTab] = useState<FwTab>("best");
  const r = usePages<FwResults>(`fwfound&k=${tab}`);
  const [all, setAll] = useState<Record<FwTab, FwAll>>({ best: "std", rest: "std" });
  const [flip, setFlip] = useState<ReadonlyMap<string, { tab: FwTab; tick: boolean }>>(new Map());
  const [picked, setPicked] = useState<FwRow | null>(null);
  const [busy, setBusy] = useState(false);
  const wide = useMedia("(min-width: 1100px)");
  // The other tab loads under the same headline and ticks: its counts came with the first one.
  const seen = useRef<FwResults | null>(null);
  if (r.first) seen.current = r.first;
  const f = r.first ?? seen.current;
  const at = f?.at;
  // A newer look: what was ticked was about other rows.
  const was = useRef(at);
  useEffect(() => {
    if (was.current === at) return;
    const first = was.current === undefined;
    was.current = at;
    if (first) return;
    setAll({ best: "std", rest: "std" });
    setFlip(new Map());
    setPicked(null);
  }, [at]);
  // Kept or dropped in another window: the page asks where things stand.
  const gone = r.gone;
  useEffect(() => {
    if (gone) staleW2();
  }, [gone]);
  const nobody = f && !f.best.n && f.rest.n > 0;
  // Nothing under Best matches: whoever is there shows first.
  useEffect(() => {
    if (nobody) setTab("rest");
  }, [nobody]);

  if (!f) return (
    <>
      <FwHead title="Loading who Merlin found" />
      {r.failed ? <Failed what="Who Merlin found" line={r.failed} retry={r.reload} /> : <Bones rows={7} />}
    </>
  );
  const on = (x: FwRow, t: FwTab = tab) => tickOf(x.tick, all[t], flip.has(x.id));
  const count = (t: FwTab) => {
    let n = all[t] === "std" ? f[t].ticked : all[t] === "all" ? f[t].n : 0;
    for (const x of flip.values()) if (x.tab === t) n += tickOf(x.tick, all[t], false) ? -1 : 1;
    return n;
  };
  const kept = count("best") + count("rest");
  const toggle = (x: FwRow) =>
    setFlip((m) => {
      const next = new Map(m);
      if (!next.delete(x.id)) next.set(x.id, { tab, tick: x.tick });
      return next;
    });
  const whole = f[tab].n > 0 && count(tab) === f[tab].n;
  const toggleAll = () => {
    setAll((a) => ({ ...a, [tab]: whole ? "none" : "all" }));
    setFlip((m) => new Map([...m].filter(([, x]) => x.tab !== tab)));
  };
  const rows = r.pages.flatMap((p) => p.rows);
  const side = picked ?? (wide ? rows[0] : null) ?? null;

  const keep = async () => {
    setBusy(true);
    const a = await w2Post<{ message: string }>({ op: "fwkeep", at: f.at, best: all.best, rest: all.rest, flip: [...flip.keys()] });
    setBusy(false);
    toast(a.ok ? a.j.message : a.error, !a.ok);
    changed();
    if (a.ok) window.scrollTo(0, 0);
  };
  const not = async () => {
    setBusy(true);
    const a = await w2Post<{ ok: true }>({ op: "fwnot" });
    setBusy(false);
    toast(a.ok ? "Nobody was added." : a.error, !a.ok);
    staleW2();
  };
  /** Kept now, and the note opens. Everyone else still waits. */
  const write = async (x: FwRow) => {
    setBusy(true);
    const a = await w2Post<{ person: string | null; co: string | null }>({ op: "fwone", at: f.at, id: x.id });
    if (!a.ok) {
      setBusy(false);
      return toast(a.error, true);
    }
    if (!on(x)) toggle(x);
    changed();
    const { person, co } = a.j;
    const v = co ? await fetch(`/api/paths?w2=co&id=${encodeURIComponent(co)}`, { cache: "no-store" }).then((q) => (q.ok ? (q.json() as Promise<{ w2?: W2Company }>) : null), () => null) : null;
    setBusy(false);
    setPicked(null);
    const way = v?.w2?.ways?.find((w) => w.who.id === person);
    if (way && !way.asked) nav.act(way, v!.w2!.co);
    else if (person) nav.person(person);
    else toast(`Kept ${x.first}.`);
  };
  const card = side ? <Side r={side} on={on(side)} busy={busy} sheet={!wide} onWrite={() => void write(side)} onTick={() => (toggle(side), wide ? undefined : setPicked(null))} /> : null;
  const none = !f.best.n && !f.rest.n;
  return (
    <>
      <FwHead title={foundHead(f)}>
        <button type="button" className={`bi-btn${none ? " lime" : ""}`} disabled={busy} onClick={() => void not()}>
          {none ? "Back" : "Not now"}
        </button>
        {none ? null : (
          <button type="button" className="bi-btn lime" data-fw-keep={kept} disabled={busy} onClick={() => void keep()}>
            {keepSay(kept)}
          </button>
        )}
      </FwHead>
      {none ? null : (
        <>
          <div className="bi-tabs">
            <div>
              {(["best", "rest"] as const).map((t) => (
                <button key={t} type="button" aria-current={tab === t ? "true" : undefined} onClick={() => (setTab(t), setPicked(null))}>
                  {`${t === "best" ? "Best matches" : "Everyone else"} ${f[t].n.toLocaleString("en-US")}`}
                </button>
              ))}
            </div>
          </div>
          <div className={`bi-g fw-g${wide && card ? "" : " alone"}`}>
            {!r.first ? (
              r.failed ? <Failed what="These people" line={r.failed} retry={r.reload} /> : <Bones rows={7} />
            ) : !rows.length ? (
              <p className="bi-card bi-pd bi-mute">{tab === "best" ? "Nobody here is at a company that fits you yet." : "Everyone Merlin found is under Best matches."}</p>
            ) : (
              <div className="bi-card bi-tab">
                <table className="fw-found cx3-tick">
                  <thead>
                    <tr>
                      <th scope="col">
                        <label className="fw-all">
                          <input type="checkbox" checked={whole} onChange={toggleAll} aria-label={`Keep everyone under ${tab === "best" ? "Best matches" : "Everyone else"}`} />
                          <span className="fw-w">Person</span>
                          <span className="fw-n">Everyone</span>
                        </label>
                      </th>
                      <th scope="col">Company</th>
                      <th scope="col">How you know them</th>
                      <th scope="col">Why they matter</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((x) => (
                      <tr key={x.id} className={side?.id === x.id ? "on" : undefined} data-fw-row={x.id}>
                        <td>
                          <div className="fw-p">
                            <label>
                              <input type="checkbox" checked={on(x)} onChange={() => toggle(x)} aria-label={`Keep ${x.name}`} />
                            </label>
                            <button type="button" className="bi-who" aria-label={`See ${x.name}`} onClick={() => setPicked(x)}>
                              <Av name={x.name} s={34} />
                              <span>
                                {x.name}
                                {x.title ? <small>{x.title}</small> : null}
                              </span>
                            </button>
                          </div>
                        </td>
                        <td>{x.co ? <CoCell co={x.co} /> : null}</td>
                        <td>
                          <span className="fw-how">
                            <BrandLogo brand={BRAND[x.how.ic]} size={18} named />
                            {x.how.say}
                          </span>
                        </td>
                        <td>
                          <Why r={x} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <More left={f[tab].n - r.next} onMore={r.more} busy={r.busy} />
              </div>
            )}
            {wide && card ? <aside className="bi-card bi-pd bi-side" aria-label={side!.name}>{card}</aside> : null}
          </div>
          {!wide && picked ? (
            <Sheet tab="In your Google" title={sideHead(picked, Date.now())} onClose={() => setPicked(null)}>
              <div className="pn bi cx3 fw fw-sheet">{card}</div>
            </Sheet>
          ) : null}
        </>
      )}
    </>
  );
}

function Side({ r, on, busy, sheet, onWrite, onTick }: { r: FwRow; on: boolean; busy: boolean; sheet: boolean; onWrite: () => void; onTick: () => void }) {
  const now = Date.now();
  // Only someone Merlin has a place for can be written to from here: a company on file, or on Merlin themself.
  const can = !!r.co?.id || !!r.why;
  const last = r.met ? dayOf(r.last, now) : null;
  const first = r.met > 1 ? dayOf(r.firstMet, now) : null;
  return (
    <>
      <div className="bi-id">
        <Av name={r.name} s={42} />
        <div>
          <b>{r.name}</b>
          <small>{[r.title, r.co?.name].filter(Boolean).join(", ")}</small>
        </div>
      </div>
      <Why r={r} full />
      {sheet ? null : <h2 className="fw-side-h">{sideHead(r, now)}</h2>}
      <dl className="bi-kv fw-kv">
        {last ? (
          <div>
            <dt>Last met</dt>
            <dd>
              <b>{last}</b>
            </dd>
          </div>
        ) : null}
        {first ? (
          <div>
            <dt>First met</dt>
            <dd>
              <b>{first}</b>
            </dd>
          </div>
        ) : null}
        <div>
          <dt>In your contacts</dt>
          <dd>
            <b>{r.saved ? "Yes" : "No"}</b>
          </dd>
        </div>
      </dl>
      {can ? (
        <button type="button" className="bi-btn lime full" disabled={busy} onClick={onWrite}>
          Keep and write a note
        </button>
      ) : null}
      <button type="button" className={`bi-btn full${can || on ? "" : " lime"}`} disabled={busy} onClick={onTick}>
        {on ? "Leave out" : can ? "Keep" : `Keep ${r.first === "this person" ? "them" : r.first}`}
      </button>
    </>
  );
}
