"use client";

/**
 * Add a deal, and Add from a list (Pipeline.dc.html's two side panels).
 *
 *   Add a deal       the company, in the shared company field (app/ui/CompanyField.tsx): it suggests as
 *                    the member types and takes a name or a website in any form. One they can see is
 *                    that company, one found by its exact name or website is too, and one Merlin
 *                    doesn't have yet is added with the deal, as they named it. Then the seat pitched, what it is
 *                    worth a month (the member's own figure, with the benchmark range as a hint),
 *                    and the stage to start it in. Free: adding a deal never spends a credit.
 *   Add from a list  companies on the member's own lists (opened, the ideal client, followed) not
 *                    in the pipeline yet. A company they can see adds free; a locked one opens
 *                    first, asked and priced before anything is spent (ui.unlock).
 */
import { useMemo, useRef, useState, type ReactNode } from "react";
import { LINE, STAGE_WORDS, pitchesFor, type MoveStage, type PipelineRec } from "@/lib/pipeline";
import type { Benchmarks, CompanyRec } from "@/lib/tableTypes";
import { COMPANY_PRICE } from "@/lib/tableFields";
import { CompanyLogo, IconX, LockedName, useToast } from "../../ui/shared";
import { CompanyField, type CompanyValue } from "../../ui/CompanyField";
import { findCompany } from "../../ui/find";
import { SiteAsk } from "../../ui/SiteAsk";
import { hostOf } from "@/lib/companyDirectory";
import { useUi } from "../ui";
import { icpEmpty, icpMatch, shown, type CoInfo } from "../model";
import { useApp } from "../shell/pages";
import { pipelineAct, pipelineNow } from "../pipelineStore";
import { AddTerms, noTerms, termsOf, type TermsDraft } from "../ui3/work/pipeline/new/AddTerms";
import { ADD_DEAL_SAY, VALUE_SHAPE, dealCompany, dealValue, money } from "./model";

/**
 * The benchmark's hint beside the value box: "Members charge $7,500 to $11,000 a month for Sales at
 * this size", from the member's own function and the company's revenue band, else the function's
 * median, else nothing. A hint only: the value is what the member types.
 */
export function benchHint(b: Benchmarks | undefined, fn: string | null, i: CoInfo | undefined): string | null {
  if (!b || !fn || fn === "Other") return null;
  const band = i ? shown(i.c.cells.revenue) : null;
  const rows = b.rows.filter((r) => r.function === fn);
  const at = (band && rows.find((r) => r.revenue === band)) || null;
  const all = rows.find((r) => r.revenue === "All") ?? null;
  for (const [r, size] of [
    [at, " at this size"],
    [all, ""],
  ] as const) {
    const m = r?.monthly;
    if (m?.p25 && m.p75) return `Members charge ${money(m.p25)} to ${money(m.p75)} a month for ${fn}${size}.`;
  }
  const med = at?.monthly.median ?? all?.monthly.median;
  return med ? `The median for ${fn} is ${money(med)} a month.` : null;
}

const STARTS: MoveStage[] = [...LINE] as MoveStage[];


/* ---------- Add a deal ---------- */

export function AddDeal({ top, onClose, onAdded, stageAt, start = "reach", today, said }: { /** The new Pipeline: a deal at Proposal says what was proposed, from this day on. */ today?: string; /** The page says what came of it itself. */ said?: (message: string, name: string, deal: PipelineRec | undefined) => void; /** The stage it opens on: Proposal from Money. */ start?: MoveStage; /** The new Pipeline: the other way to add one, over the form. */ top?: ReactNode; onClose: () => void; onAdded: (companyId: string) => void; stageAt: Map<string, string> }) {
  const c = useApp();
  const ui = useUi();
  const toast = useToast();
  /** The company as the field holds it (CompanyField): a chip once the member picks or types one. */
  const [co, setCo] = useState<CompanyValue | null>(null);
  /** The company on Merlin the deal goes to. `fresh`: not on Merlin yet, added with the deal, as the member named it. */
  const [picked, setPicked] = useState<{ id: string; name: string; i?: CoInfo } | { fresh: CompanyValue; name: string } | null>(null);
  /** On Merlin by that exact name or website, still locked for the member: it opens first (asked and priced). */
  const [lockedRec, setLockedRec] = useState<CompanyRec | null>(null);
  const [looking, setLooking] = useState(false);
  const pitches = pitchesFor(c.me.function);
  const [pitch, setPitch] = useState<string>(pitches[0]);
  const [other, setOther] = useState("");
  const [val, setVal] = useState("");
  const [stage, setStage] = useState<MoveStage>(start);
  const [terms, setTerms] = useState<TermsDraft>(noTerms);
  /** Asked with the rest: in the pipeline already, it has its own. */
  const proposed = !!today && stage === "proposal" && !(co && picked && "id" in picked && stageAt.has(picked.id));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  /** The value box's own error, said under it (the server's answer about the value lands here too). */
  const [valErr, setValErr] = useState<string | null>(null);
  /** The companies the member can see, for the field's suggestions. */
  const known = useMemo(() => c.infos.filter((i) => !i.c.hidden && i.c.name).map((i) => ({ name: i.c.name, domain: i.domain })), [c.infos]);
  const seq = useRef(0);
  /** What stands in the website box, saved with the deal too, and whether it was skipped. */
  const site = useRef("");
  const [noSite, setNoSite] = useState(false);
  const pickRec = (r: CompanyRec) => (setPicked({ id: r.id, name: r.name, i: c.byId.get(r.id) }), setLockedRec(null), setErr(null));
  /**
   * What the member gave, matched to a company: one they can see (by its id, name or website), one found by its exact
   * name or website, else a company new to Merlin, added with the deal as they named it. Never refused (CLAUDE.md).
   */
  const choose = async (v: CompanyValue | null) => {
    const n = ++seq.current;
    setCo(v);
    setPicked(null);
    setLockedRec(null);
    setErr(null);
    site.current = "";
    setNoSite(false);
    if (!v) return;
    const mine = dealCompany(c.infos, v);
    if (mine) return setPicked({ id: mine.c.id, name: mine.c.name, i: mine });
    setLooking(true);
    const f = await findCompany(v.website ?? v.name);
    if (n !== seq.current) return;
    setLooking(false);
    const r = f?.recs[0] ?? null;
    if (r && !r.hidden) return pickRec(r);
    if (r) return setLockedRec(r);
    setPicked({ fresh: v, name: v.name });
  };
  const openFound = async (r: CompanyRec) => {
    const ok = await ui.unlock({ entity: "company", id: r.id, field: "identity" }, { empty: !!r.empty });
    if (ok) pickRec(r);
  };
  const hint = benchHint(c.view.benchmarks, c.me.function ?? null, picked && "id" in picked ? picked.i : undefined);
  const pitchNow = pitch === "other" ? other.trim() : pitch;
  const go = async () => {
    if (busy) return;
    // A blocked submit says why, beside the button (the company box may be scrolled out of sight).
    if (looking) return setErr("Merlin is looking that company up.");
    if (lockedRec) return setErr(ADD_DEAL_SAY.locked);
    if (!picked) return setErr(ADD_DEAL_SAY.none);
    const sent = proposed ? termsOf(terms, today!) : null;
    if (sent && "say" in sent) return setErr(sent.say);
    const v = proposed ? null : dealValue(val);
    if (v === false) return (setValErr(VALUE_SHAPE), setErr(ADD_DEAL_SAY.value));
    setBusy(true);
    setErr(null);
    setValErr(null);
    let id = "id" in picked ? picked.id : null;
    if (!id && "fresh" in picked) {
      // A company the member names that Merlin doesn't have: added the way Add a company adds one, then the deal.
      const a = await ui.act({ type: "add", company: picked.fresh.name, website: picked.fresh.website ?? hostOf(site.current) ?? undefined }, { quiet: true, silentError: true });
      id = a.ok ? ((a as { id?: string }).id ?? null) : null;
      if (!id) return (setBusy(false), setErr(a.ok ? "Merlin couldn't add that company. Check its name, then try again." : a.message));
      setPicked({ id, name: picked.name });
    }
    const r = await pipelineAct({ type: "pipeline.deal", companyId: id!, stage, value: v, pitch: pitchNow || null, ...(sent && "terms" in sent ? { terms: sent.terms } : {}) } as never);
    setBusy(false);
    if (!r.ok) return /value|worth|number|month/i.test(r.message) ? (setValErr(r.message), setErr(ADD_DEAL_SAY.value)) : setErr(r.message);
    if (said) said(r.message, picked.name, pipelineNow()?.entries.find((e) => e.company === id && e.stage !== "lost"));
    else toast(r.message);
    onAdded(id!);
  };
  const where = (
    <>
      <span className="pl2-lab" id="pl2-stage-l">
        Start it in
      </span>
      <div className="pl2-radios" role="radiogroup" aria-labelledby="pl2-stage-l">
        {STARTS.map((s) => (
          <button key={s} type="button" role="radio" aria-checked={stage === s} className={stage === s ? "on" : ""} onClick={() => setStage(s)}>
            {STAGE_WORDS[s]}
          </button>
        ))}
      </div>
    </>
  );
  return (
    <aside className="pl2-drawer" aria-label="Add a deal">
      <div className="pl2-dr-head">
        <span className="pl2-dr-t">
          <strong>Add a deal</strong>
          <span className="pl2-dr-sub">Any company you are trying to win</span>
        </span>
        <button type="button" className="pl2-x" aria-label="Close" onClick={onClose}>
          <IconX size={16} />
        </button>
      </div>
      {/* A div, not a form: Add <Name> to Merlin inside it is a form of its own. */}
      <div className="pl2-dr-body pl2-form">
        {top}
        <span className="pl2-lab" id="pl2-aco-l">
          Company
        </span>
        <CompanyField value={co} known={known} label="Company" placeholder="Start typing a company or its website" onChange={(v) => void choose(v)} />
        {looking && (
          <span className="pl2-small" role="status">
            Looking it up
          </span>
        )}
        {co && picked && "id" in picked && stageAt.has(picked.id) && <span className="pl2-small">In your pipeline already, at {stageAt.get(picked.id)}.</span>}
        {co && picked && "fresh" in picked && <span className="pl2-small">{ADD_DEAL_SAY.fresh}</span>}
        {/* The website may be a company Merlin has already: it is looked up again with it. */}
        {co && picked && "fresh" in picked && !picked.fresh.website && !noSite && <SiteAsk key={picked.name} name={picked.name} onSave={(w) => choose({ name: picked.name, website: w })} onSkip={() => (setNoSite(true), (site.current = ""))} onDraft={(t) => (site.current = t)} />}
        {lockedRec && (
          <span className="pl2-found">
            <CompanyLogo name="" domain={null} hidden seed={lockedRec.id} />
            <span>
              <strong>{lockedRec.name}</strong>
              <span className="pl2-sub">On Merlin, still locked for you</span>
            </span>
            <button type="button" className="pl2-open" onClick={() => void openFound(lockedRec)}>
              Open · {lockedRec.empty || (ui.me.proOpens && ui.me.proOpens.left > 0) ? "free" : `${COMPANY_PRICE} credits`}
            </button>
          </span>
        )}
        {!co && <span className="pl2-small">A name or a website, in any form. A company Merlin doesn&apos;t have yet is added with the deal.</span>}
        {/* The stage says what to ask next: the price and the dates of a proposal, or what it may be worth. */}
        {today && where}
        {proposed && <AddTerms v={terms} put={(p) => (setTerms((d) => ({ ...d, ...p })), setErr(null))} today={today!} />}
        <span className="pl2-lab" id="pl2-seat-l">
          Seat you are pitching
        </span>
        <div className="pl2-radios" role="radiogroup" aria-labelledby="pl2-seat-l">
          {[...pitches, "other"].map((p) => (
            <button key={p} type="button" role="radio" aria-checked={pitch === p} className={pitch === p ? "on" : ""} onClick={() => setPitch(p)}>
              {p === "other" ? "Another seat" : p}
            </button>
          ))}
        </div>
        {pitch === "other" && <input className="pl2-in" aria-label="The seat you are pitching" maxLength={60} value={other} placeholder="Fractional VP Sales" onChange={(e) => setOther(e.target.value)} />}
        {!proposed && (
          <>
            <label className="pl2-lab" htmlFor="pl2-aval">
              Value a month, in dollars
            </label>
            <span className="pl2-money">
              <span aria-hidden>$</span>
              <input
                id="pl2-aval"
                className="pl2-in"
                type="text"
                inputMode="numeric"
                pattern="[0-9,]*"
                autoComplete="off"
                value={val}
                placeholder="9,000"
                maxLength={9}
                aria-invalid={!!valErr}
                aria-describedby={valErr ? "pl2-aval-err" : undefined}
                onChange={(e) => {
                  setVal(e.target.value);
                  setValErr(null);
                }}
                onBlur={() => setValErr(dealValue(val) === false ? VALUE_SHAPE : null)}
              />
            </span>
            {valErr && (
              <span className="pl2-err" role="alert" id="pl2-aval-err">
                {valErr}
              </span>
            )}
            <span className="pl2-small">
              {hint ?? "What you expect it to be worth a month. You can skip this."}{" "}
              <button type="button" className="mv-link" onClick={() => c.openPage("rates")}>
                Rate benchmarks
              </button>
            </span>
          </>
        )}
        {!today && where}
        {err && (
          <span className="pl2-err" role="alert" id="pl2-aco-err">
            {err}
          </span>
        )}
        <div className="pl2-dr-foot">
          <span className="pl2-small pl2-grow">Adding a deal never spends a credit.</span>
          <button type="button" className="pl2-big pl2-pine" disabled={busy} aria-busy={busy} onClick={() => void go()}>
            Add the deal
          </button>
        </div>
      </div>
    </aside>
  );
}

/* ---------- Add from a list ---------- */

type ListKey = "opened" | "icp" | "follow";
const LIST_WORDS: Record<ListKey, string> = { opened: "Open to you", icp: "Your ideal client", follow: "You follow" };
/** Rows a list shows at once. */
const LIST_ROWS = 8;

export function AddFromList({ first, title = "Add from a list", top, inPipeline, onClose, onAdded }: { first: boolean; title?: string; /** The new Pipeline: the other way to add one, over the lists. */ top?: ReactNode; inPipeline: Set<string>; onClose: () => void; onAdded: (companyId: string) => void }) {
  const c = useApp();
  const ui = useUi();
  const toast = useToast();
  const [done, setDone] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const hasIcp = !icpEmpty(c.me.icp);
  const lists = useMemo(() => {
    const free = (i: CoInfo) => !i.c.hidden;
    const out: { key: ListKey; rows: CoInfo[] }[] = [];
    const not = (i: CoInfo) => !inPipeline.has(i.c.id);
    out.push({ key: "opened", rows: c.infos.filter((i) => not(i) && free(i) && (i.unlockedByMe || !!i.c.unlocked || i.c.mine)) });
    if (hasIcp) {
      const m = c.infos.filter((i) => not(i) && icpMatch(c.me.icp, i.c) === "match");
      out.push({ key: "icp", rows: [...m.filter(free), ...m.filter((i) => !free(i))] });
    }
    out.push({ key: "follow", rows: c.infos.filter((i) => not(i) && i.c.following) });
    return out.filter((l) => l.rows.length > 0);
    // The lists as they stood when the panel opened: a company added stays in place, marked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.infos, hasIcp, c.me.icp]);
  const [tab, setTab] = useState<ListKey | null>(null);
  const cur = lists.find((l) => l.key === tab) ?? lists.find((l) => l.key === (first ? "icp" : "opened")) ?? lists[0] ?? null;
  const freeOpen = !!ui.me.proOpens && ui.me.proOpens.left > 0;
  const add = async (i: CoInfo) => {
    if (busy) return;
    setBusy(i.c.id);
    if (i.c.hidden) {
      const ok = await ui.unlock({ entity: "company", id: i.c.id, field: "identity" });
      if (!ok) return setBusy(null);
    }
    const r = await pipelineAct({ type: "pipeline.add", companyIds: [i.c.id] });
    setBusy(null);
    toast(r.message, !r.ok);
    if (r.ok) setDone((s) => new Set(s).add(i.c.id)), onAdded(i.c.id);
  };
  const saved = (c.me.savedViews ?? []).filter((v) => v.place);
  return (
    <aside className="pl2-drawer" aria-label={title}>
      <div className="pl2-dr-head">
        <span className="pl2-dr-t">
          <strong>{title}</strong>
          <span className="pl2-dr-sub">Companies on your lists, not in your pipeline yet</span>
        </span>
        <button type="button" className="pl2-x" aria-label="Close" onClick={onClose}>
          <IconX size={16} />
        </button>
      </div>
      <div className="pl2-dr-body">
        {top}
        <span className="pl2-small">Each one goes in your pipeline, free when you can see it. Add a value a month on its card when you know it.</span>
        {lists.length > 0 ? (
          <>
            <div className="pl2-radios" role="tablist" aria-label="Your lists">
              {lists.map((l) => (
                <button key={l.key} type="button" role="tab" aria-selected={cur?.key === l.key} className={cur?.key === l.key ? "on" : ""} onClick={() => setTab(l.key)}>
                  {LIST_WORDS[l.key]} · {l.rows.length}
                </button>
              ))}
            </div>
            <ul className="pl2-picklist">
              {(cur?.rows ?? []).slice(0, LIST_ROWS).map((i) => {
                const lock = !!i.c.hidden;
                const isIn = done.has(i.c.id);
                return (
                  <li key={i.c.id}>
                    <CompanyLogo name={lock ? "" : i.c.name} domain={lock ? null : i.c.iconDomain ?? i.domain} hidden={lock} seed={i.c.id} />
                    <span className="pl2-pick-t">
                      {lock ? <LockedName seed={i.c.id} /> : <strong>{i.c.name}</strong>}
                      <span className="pl2-sub">{lock ? i.teaser : [shown(i.c.cells.industry), shown(i.c.cells.revenue)].filter(Boolean).join(" · ")}</span>
                    </span>
                    <button
                      type="button"
                      className={`pl2-addbtn${isIn ? " in" : ""}`}
                      disabled={isIn || busy === i.c.id}
                      aria-label={isIn ? `${lock ? "This company" : i.c.name} is in your pipeline` : lock ? `Open this locked company (${i.c.empty ? "free" : freeOpen ? "free on your plan" : `${COMPANY_PRICE} credits`}) and add it to your pipeline` : `Add ${i.c.name} to your pipeline`}
                      onClick={() => void add(i)}
                    >
                      {isIn ? "In pipeline" : lock ? `Add · ${i.c.empty || freeOpen ? "free" : `${COMPANY_PRICE} credits`}` : "Add"}
                    </button>
                  </li>
                );
              })}
            </ul>
            {(cur?.rows.length ?? 0) > LIST_ROWS && <span className="pl2-small">And {cur!.rows.length - LIST_ROWS} more on the list.</span>}
          </>
        ) : (
          <p className="pl2-none">Nothing on your lists yet. Open a company on Companies or Crystal Ball, or follow one, and it shows here.</p>
        )}
        <div className="pl2-costnote">
          {freeOpen
            ? `A company you can see adds free. A locked one opens first: free on your plan today, ${ui.me.proOpens!.of - ui.me.proOpens!.left} of ${ui.me.proOpens!.of} opens used. After that a company costs ${COMPANY_PRICE} credits.`
            : `A company you can see adds free. A locked one costs ${COMPANY_PRICE} credits to open, and Merlin asks before it spends.`}
        </div>
        {saved.length > 0 && (
          <section className="pl2-sec" aria-label="Your saved lists">
            <h3>Your saved lists</h3>
            <span className="pl2-small">Open one, tick the companies you want, and use Add to targets.</span>
            <span className="pl2-acts">
              {saved.slice(0, 6).map((v) => (
                <button key={v.id} type="button" className="pl2-mini" onClick={() => c.table.openView(v)}>
                  {v.name}
                </button>
              ))}
            </span>
          </section>
        )}
        <button type="button" className="pl2-link" onClick={() => c.openPage("find")}>
          Find more companies
        </button>
      </div>
    </aside>
  );
}
