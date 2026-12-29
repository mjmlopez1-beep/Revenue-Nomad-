"use client";
/**
 * One question a screen, over the whole window: the 7-question interview, the 5 questions of page 2, and only the questions an
 * app's case study left open. Every answer is saved as the member goes on, so Finish later keeps them. A follow-up comes from
 * plain rules (lib/cases/words.ts): "up 45%" asks from what to what. On a computer the page fills in beside the questions.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CompanyField, type CompanyValue } from "../../../../../ui/CompanyField";
import { CompanyLogo, useToast } from "../../../../../ui/shared";
import { quoteAsk } from "@/lib/evidence/quoteAsk";
import { CASE_LIMITS as L, type CaseNum, type CaseSource, type CaseStudy } from "@/lib/cases/types";
import { sourceWords } from "@/lib/cases/compose";
import { changeOf, changeWords, choicesFor, lowerStart } from "@/lib/cases/words";
import type { PaperIn } from "@/lib/cases/paper";
import { hostOf } from "@/lib/companyDirectory";
import { WIc } from "../../icons";
import { useDialog } from "../../parts";
import * as api from "./api";
import { ChartFields, MonthPick, NumRow, OwnedFields, Own, Picks, QuoteFields, SourcePick, StepsFields, chartOut, draftOf, numOf, type ChartDraft, type NumDraft, type QuoteDraft, type Steps } from "./Fields";
import { chartOf as cleanChart } from "@/lib/cases/clean";
import { ASK, EMPTY, chartStart, docOf, monthName, nameOf, stepsStart, theirs, type StepKey } from "./model";
import { Shot } from "./Shot";

export interface Seed {
  seatId?: string;
  name?: string;
  role?: string;
  problem?: string;
  scope?: string;
}
type C = PaperIn & { fn: string; page: CaseStudy };
type Out = { f: Record<string, unknown> } | { bad: string };
const NONE: QuoteDraft = { text: "", by: "", title: "" };

export function ClientMark({ name, site, s = 44 }: { name: string; site?: string; s?: number }) {
  return (
    <span className="m-logo" style={{ "--s": `${s}px`, "--fs": "16px" } as React.CSSProperties} aria-hidden="true">
      <CompanyLogo name={name || "?"} domain={site ? hostOf(site) : null} hidden={false} seed={name} letters={2} />
    </span>
  );
}

/** The answers put on the case as the page would show them, before they are saved. */
function apply(c: C, f: Record<string, unknown>, clients: api.PastClient[]): C {
  const { client, role, start, end, quote, sit, built, ...page } = f as Record<string, never> & { client?: { seatId?: string; name?: string } };
  const seat = client?.seatId ? clients.find((x) => x.seatId === client.seatId) : undefined;
  const p = { ...c.page, ...page } as Record<string, unknown>;
  for (const k of Object.keys(p)) if (p[k] === null) delete p[k];
  return {
    ...c,
    ...(seat ? { clientName: seat.name, role: seat.role || c.role, start: seat.start, end: seat.end, fn: seat.fn || c.fn } : client?.name ? { clientName: client.name } : {}),
    ...(role !== undefined ? { role } : {}),
    ...(start !== undefined ? { start } : {}),
    ...(end !== undefined ? { end } : {}),
    ...(quote !== undefined ? { quote: quote ?? undefined } : {}),
    answers: { ...c.answers, ...(sit !== undefined ? { problem: sit } : {}), ...(built !== undefined ? { did: built } : {}) },
    page: p as CaseStudy,
  };
}

export function Flow({ view, row: row0, steps, seed, app, onRow, onClose, onDone, last = "Next", side }: { view: api.CasesView; row: api.CaseRow | null; steps: StepKey[]; seed?: Seed; /** The app that built it, for a question it left. */ app?: string; onRow: (r: api.CaseRow) => void; onClose: () => void; onDone: (r: api.CaseRow) => void; last?: string; side?: 1 | 2 }) {
  const toast = useToast();
  const [row, setRow] = useState(row0);
  const c: C = row?.c ?? EMPTY;
  const asking = steps === ASK;
  const [i, setI] = useState(() => (asking && row0?.c.page.at ? Math.min(row0.c.page.at, steps.length) - 1 : 0));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const key = steps[i];
  const at = (k: string) => (key.startsWith(`${k}:`) ? Number(key.split(":")[1]) : -1);

  /* ---------- the answers, as they are typed ---------- */
  const seat0 = seed?.seatId ?? view.clients.find((x) => x.caseId && x.caseId === row0?.id)?.seatId ?? (seed?.name ? view.clients.find((x) => x.name.toLowerCase() === seed.name!.toLowerCase())?.seatId : undefined) ?? "";
  const [seat, setSeat] = useState(seat0);
  const [typed, setTyped] = useState<CompanyValue | null>(!seat0 && (c.clientName || seed?.name) ? { name: c.clientName || seed!.name!, website: c.clientSite || null } : null);
  const [words, setWords] = useState("");
  const [start, setStart] = useState(c.start);
  const [end, setEnd] = useState(c.end);
  const pick = choicesFor(c.fn || view.clients.find((x) => x.seatId === seat)?.fn);
  const split = (xs: string[] | undefined, list: string[]) => {
    const odd = (xs ?? []).filter((x) => !list.some((y) => y.toLowerCase() === x.toLowerCase()));
    return { on: (xs ?? []).filter((x) => x !== odd[0]), own: odd[0] ?? "" };
  };
  const [wrong, setWrong] = useState(() => ((s) => (s.on.length || s.own ? s : { on: [], own: seed?.problem?.slice(0, L.clause) ?? "" }))(split(c.page.wrong, pick.wrong)));
  const [did, setDid] = useState(() => ((s) => (s.on.length || s.own ? s : { on: [], own: seed?.scope?.slice(0, L.clause) ?? "" }))(split(c.page.did, pick.did)));
  const [nums, setNums] = useState<NumDraft[]>(() => (c.page.nums ?? []).map(draftOf).map((n) => ({ ...n, own: !pick.nums.some((x) => x.k === n.k) })));
  const [src, setSrc] = useState<CaseSource | undefined>(c.page.nums?.find((n) => n.src)?.src);
  const [now, setNow] = useState(() => split(c.page.now ? [c.page.now] : [], pick.now));
  /** Question 5's own screens: the numbers, what is different without one, or the follow-up on one number. */
  const [sub, setSub] = useState<"nums" | "now" | number>(c.page.now && !c.page.nums?.length ? "now" : "nums");
  const [quote, setQuote] = useState<QuoteDraft>(c.quote ? { text: c.quote.text, by: c.quote.by, title: c.quote.title } : NONE);
  const [named, setNamed] = useState<boolean | null>(c.page.asked ? c.clientNamed : null);
  const begin = (k: ChartDraft["kind"]) => chartStart(k, c, view.now);
  const [chart, setChart] = useState<ChartDraft>(() => ((x) => (x ? { kind: x.kind, label: x.label, points: x.points.map((p) => ({ l: p.l, t: p.t })), keys: x.keys ?? ["", ""], src: x.src } : { kind: "year", label: "", points: begin("year"), keys: ["", ""], src }))(c.page.chart));
  const [owned, setOwned] = useState(c.page.owned ?? []);
  const [dates, setDates] = useState<Steps>(c.page.steps ?? stepsStart(c, view.me.name.trim().split(/\s+/)[0] || "I"));
  const [quote2, setQuote2] = useState<QuoteDraft>(c.page.quote2 ? { text: c.page.quote2.text, by: c.page.quote2.by, title: c.page.quote2.title } : NONE);
  const [still, setStill] = useState(() => split(c.page.still, pick.still));

  const who = nameOf(apply(c, seat ? { client: { seatId: seat } } : typed ? { client: { name: typed.name } } : {}, view.clients));
  const listOf = (x: { on: string[]; own: string }, max: number): string[] | string => {
    const all = [...x.on, ...(x.own.trim() ? [x.own.trim()] : [])];
    return all.length > max ? `Pick up to ${max}, your own words included` : all;
  };

  /* ---------- what each question saves ---------- */
  const read = (k: StepKey, light = false): Out => {
    const need = (ok: unknown, bad: string, f: Record<string, unknown>): Out => (ok ? { f } : light ? { f: {} } : { bad });
    const many = (x: { on: string[]; own: string }, max: number, f: string, bad: string): Out => {
      const xs = listOf(x, max);
      return typeof xs === "string" ? { bad: xs } : need(xs.length, bad, { [f]: xs });
    };
    const said = (q: QuoteDraft, f: "quote" | "quote2", mine: CaseSource | undefined): Out => {
      if (!q.text.trim()) return { f: { [f]: null } };
      return need(q.by.trim() || q.title.trim(), "Add who said it, or their title", { [f]: { ...q, src: mine ?? { kind: "member" } } });
    };
    if (k.startsWith("before:") || k.startsWith("source:")) {
      const j = Number(k.split(":")[1]);
      const n = nums[j];
      if (!n) return { f: {} };
      if (k.startsWith("before:") && !n.b.trim() && !n.noBefore) return need(false, "Add the number, or tap I don’t know", {});
      if (k.startsWith("source:") && !n.src) return need(false, "Pick where the number comes from", {});
      return { f: { nums: nums.map(numOf) } };
    }
    switch (k) {
      case "client":
        return need(seat || typed?.name || words.trim(), "Pick a client, or type their name or website", { client: seat ? { seatId: seat } : typed ? { name: typed.name, site: typed.website ?? "", companyId: typed.id } : { name: words.trim() } });
      case "when":
        return { f: { start, end } };
      case "wrong":
        return many(wrong, L.wrong, "wrong", "Pick one, or type your own");
      case "did":
        return many(did, L.did, "did", "Pick one, or type your own");
      case "result":
      case "nums": {
        if (sub === "now") {
          const xs = listOf(now, 1);
          return typeof xs === "string" ? { bad: "Pick one, or type your own" } : need(xs.length, "Pick one, or type your own", { now: xs[0], nums: [] });
        }
        const live = nums.filter((n) => n.k.trim() || n.a.trim() || n.b.trim());
        const half = live.find((n) => !n.k.trim() || (!n.a.trim() && !n.change && !changeOf(n.k)));
        if (!light && !live.length) return { bad: "Pick a number, or tap I don’t have a number" };
        if (!light && half) return { bad: half.k.trim() ? `Add the after for ${lowerStart(half.k)}` : "Say what the number measures" };
        if (!light && !src && live.some((n) => !n.src)) return { bad: "Pick where the numbers come from" };
        return { f: { nums: live.map((n) => numOf({ ...n, src: n.src ?? src })), now: null } };
      }
      case "quote":
      case "quoteBy":
        return said(quote, "quote", c.page.qsrc);
      case "quote2":
        return said(quote2, "quote2", c.page.quote2?.src);
      case "name":
        return need(named !== null, "Pick one", {});
      case "chart": {
        const x = chartOut(chart);
        if (!x && !chart.points.some((p) => p.t.trim())) return { f: { chart: null } };
        if (!x) return need(false, chart.label.trim() ? "Add 2 figures or more, or tap Skip" : "Say what the figures show", {});
        return need(x.src && (x.kind !== "share" || (chart.keys.every((y) => y.trim()) && x.points.length === 2)), x.src ? "Name both sides and fill in both shares" : "Pick where the figures come from", { chart: x });
      }
      case "owned":
        return { f: { owned } };
      case "steps":
        return { f: { steps: dates.filter((x) => x.what.trim() && x.date) } };
      case "still": {
        const xs = listOf(still, L.still);
        return typeof xs === "string" ? { bad: xs } : { f: { still: xs } };
      }
      default:
        return { f: {} };
    }
  };

  const top = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    top.current?.focus({ preventScroll: true });
    top.current?.closest(".cst-qq")?.scrollTo(0, 0);
    setErr("");
  }, [i, sub]);

  const store = async (f: Record<string, unknown>, goTo: number | null): Promise<api.CaseRow | null> => {
    const body = { ...(row ? { id: row.id } : {}), ...f, ...(asking && goTo ? { at: goTo } : {}) };
    if (row && !Object.keys(f).length && !(asking && goTo)) return row;
    const r = await api.save(body);
    if (api.failed(r)) return setErr(r.error), null;
    setRow(r);
    onRow(r);
    return r;
  };
  const go = async (skip = false) => {
    if (busy) return;
    // The follow-up on one number is answered here, then the next one, then the question itself.
    if ((key === "nums" || key === "result") && typeof sub === "number") {
      const n = nums[sub];
      if (skip) nums[sub] = n.change ? n : { ...n, noBefore: true };
      else if (!n.b.trim() || (n.change && !n.a.trim())) return setErr(n.change ? `Fill in both numbers, or tap ${onlyKnow(n)}` : "Add the number, or tap I don’t know");
      else nums[sub] = { ...n, change: undefined };
      setNums([...nums]);
      const next = follow(nums, sub);
      if (next !== null) return setSub(next);
      setSub("nums");
    } else if (key === "nums" || key === "result") {
      const r = read(key);
      if ("bad" in r) return setErr(r.bad);
      if (sub === "nums") {
        const fixed = nums
          .filter((n) => n.k.trim())
          .map((n) => {
            // "Revenue up 45%" as the label, or "up 45%" as the after: only the change is known so far.
            const x = !n.a.trim() ? changeOf(n.k) : /^(up|down|doubled|tripled|[+-])/i.test(n.a.trim()) ? changeOf(`${n.k} ${n.a}`) : null;
            return x ? { ...n, k: x.k, change: x.change, a: "" } : n;
          });
        setNums(fixed);
        nums.splice(0, nums.length, ...fixed);
        const first = follow(fixed, -1);
        if (first !== null) return setSub(first);
      }
    }
    const r = skip && !["nums", "result"].includes(key) ? ({ f: {} } as Out) : read(key);
    if ("bad" in r) return setErr(r.bad);
    setErr("");
    setBusy(true);
    const end0 = i === steps.length - 1;
    let x = await store(r.f, end0 ? null : i + 2);
    if (x && key === "client") {
      setStart(x.c.start);
      setEnd(x.c.end);
      if (!nums.length) setSub("nums");
    }
    if (x && key === "name") {
      const y = await api.name(x.id, named!);
      const z = api.failed(y) ? y : y.gaps.length ? y : await api.ready(x.id);
      if (api.failed(z)) x = (setErr(z.error), null);
      else if (z.gaps.length) {
        const k = z.gaps[0].k;
        setRow(z);
        onRow(z);
        setBusy(false);
        return setI({ client: 0, when: 1, wrong: 2, did: 3, before: 4, source: 4, result: 4, quoteBy: 5 }[k] ?? 0);
      } else x = z;
    }
    setBusy(false);
    if (!x) return;
    if (end0) return onDone(x);
    setI(i + 1);
  };
  const later = async () => {
    const r = read(key, true);
    if (!busy && "f" in r && key !== "name" && (row ? Object.keys(r.f).length : key === "client" && r.f.client)) await store(r.f, i + 1);
    onClose();
  };
  const back = () => {
    if ((key === "nums" || key === "result") && sub !== "nums") return setSub("nums");
    if (i) return setI(i - 1);
    void later();
  };
  const ref = useDialog(() => void later());

  /* ---------- the page beside the questions ---------- */
  const live = useMemo(() => {
    const r = read(key, true);
    const x = apply(c, "f" in r ? r.f : {}, view.clients);
    const numbers = (x.page.nums ?? []).filter((n: CaseNum) => n.k);
    return docOf({ ...x, page: { ...x.page, nums: numbers, ...(x.page.chart ? { chart: cleanChart(x.page.chart) } : {}) } }, view.me, key === "name" && named !== null ? named : c.page.asked ? c.clientNamed : true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row, key, seat, typed, words, start, end, wrong, did, nums, src, now, sub, quote, named, chart, owned, dates, quote2, still]);

  /* ---------- each question ---------- */
  let h = "";
  let line = "";
  let body: ReactNode = null;
  let alt: { t: string; go: () => void } | null = null;
  const skip = { t: "Skip", go: () => void go(true) };
  const isNums = key === "nums" || key === "result";
  if (key === "client") {
    const list = view.clients.filter((x) => !x.caseId || x.caseId === row?.id);
    h = "Which client is it about?";
    body = (
      <>
        <CompanyField label="Another company, name or website" placeholder="Another company, name or website" value={typed} draft={words} onDraft={setWords} onChange={(v) => (setTyped(v), v && setSeat(""))} />
        {list.length ? <h3 className="cst-h3">Your past clients</h3> : null}
        <div className="cst-cls">
          {list.map((x) => (
            <button key={x.seatId} type="button" className={`cst-cli${seat === x.seatId ? " on" : ""}`} aria-pressed={seat === x.seatId} data-client={x.name} onClick={() => (setSeat(x.seatId), setTyped(null), setWords(""))}>
              <ClientMark name={x.name} site={x.site} />
              <span>
                <b>{x.name}</b>
                <small>{[x.role, yearsOf(x.start, x.end)].filter(Boolean).join(", ")}</small>
              </span>
              {seat === x.seatId ? <WIc n="check" /> : null}
            </button>
          ))}
        </div>
      </>
    );
  } else if (key === "when") {
    const from = view.clients.find((x) => x.seatId === seat);
    h = `When did you work with ${who}?`;
    line = from?.start ? "Merlin filled this in from your seats" : "";
    body = (
      <>
        <div className="cst-mos">
          <MonthPick label="Started" v={start} set={setStart} />
          {end === "Ongoing" ? null : <MonthPick label="Ended" v={end} set={setEnd} />}
        </div>
        <button type="button" className={`m-btn m-btn-secondary cst-add${end === "Ongoing" ? " on" : ""}`} aria-pressed={end === "Ongoing"} onClick={() => setEnd(end === "Ongoing" ? "" : "Ongoing")}>
          {end === "Ongoing" ? <WIc n="check" /> : null} I still work there
        </button>
      </>
    );
  } else if (key === "wrong") {
    h = "What was wrong when you started?";
    line = `Pick up to ${L.wrong}`;
    body = (
      <>
        <Picks label={h} list={[...pick.wrong, ...wrong.on.filter((x) => !pick.wrong.includes(x))]} on={wrong.on} max={L.wrong} set={(on) => setWrong({ ...wrong, on })} />
        <Own v={wrong.own} set={(own) => setWrong({ ...wrong, own })} />
      </>
    );
  } else if (key === "did") {
    h = `What did you do at ${who}?`;
    line = `Pick up to ${L.did}`;
    body = (
      <>
        <Picks label={h} list={[...pick.did, ...did.on.filter((x) => !pick.did.includes(x))]} on={did.on} max={L.did} set={(on) => setDid({ ...did, on })} />
        <Own v={did.own} set={(own) => setDid({ ...did, own })} />
      </>
    );
  } else if (isNums && sub === "now") {
    h = `What is different at ${who} now?`;
    line = "Pick one";
    body = (
      <>
        <Picks cls="one" label={h} list={pick.now} on={now.on} max={1} set={(on) => setNow({ on, own: "" })} />
        <Own v={now.own} max={L.now} set={(own) => setNow({ on: own ? [] : now.on, own })} />
      </>
    );
    alt = { t: "I have a number", go: () => setSub("nums") };
  } else if (isNums && typeof sub === "number" && nums[sub]) {
    const n = nums[sub];
    const put = (x: NumDraft) => setNums(nums.map((y, j) => (j === sub ? { ...x, change: x.change ?? n.change, own: false } : y)));
    h = n.change ? `${n.k} ${changeWords(n.change)} from what to what?` : `What was ${lowerStart(n.k)} before you started?`;
    body = (
      <>
        {n.change ? (
          <div className="cst-yt">
            <small>You typed</small>
            <b>{`${n.k} ${n.change}`}</b>
          </div>
        ) : null}
        <NumRow d={{ ...n, own: false }} set={put} focus="b" />
      </>
    );
    alt = { t: n.change ? onlyKnow(n) : "I don’t know", go: () => void go(true) };
  } else if (isNums) {
    const another = "Another number";
    const names = nums.map((n) => n.k);
    h = "Which numbers changed?";
    line = `Pick up to ${L.nums}`;
    body = (
      <>
        <Picks
          cls="pill"
          label={h}
          list={[...pick.nums.map((x) => x.k), another]}
          on={names}
          max={L.nums}
          set={(xs) => {
            const add = xs.find((x) => !names.includes(x));
            if (add === another) return setNums([...nums, { k: "", b: "", a: "", unit: "Number", own: true }]);
            if (add) return setNums([...nums, { k: add, b: "", a: "", unit: pick.nums.find((x) => x.k === add)!.unit }]);
            setNums(nums.filter((n) => n.own || xs.includes(n.k)));
          }}
        />
        <div className="cst-nrs">
          {nums.map((n, j) => (
            <NumRow key={j} d={n} set={(x) => setNums(nums.map((y, k) => (k === j ? x : y)))} off={() => setNums(nums.filter((_, k) => k !== j))} />
          ))}
        </div>
        {nums.length ? <SourcePick v={src} set={(x) => (setSrc(x), setNums(nums.map((n) => ({ ...n, src: x }))))} /> : null}
      </>
    );
    alt = { t: "I don’t have a number", go: () => setSub("now") };
  } else if (at("before") >= 0) {
    const j = at("before");
    const n = nums[j];
    h = `${n?.k ?? "The number"} at ${who} before you started`;
    line = app ? `${app} did not find this number` : "";
    body = n ? (
      <>
        <NumRow d={{ ...n, own: false }} set={(x) => setNums(nums.map((y, k) => (k === j ? { ...x, own: y.own } : y)))} focus="b" />
        {n.src ? (
          <div className="cst-yt">
            <small>{`Where ${numOf(n).after} came from`}</small>
            <b>{sourceWords(n.src, monthName)}</b>
          </div>
        ) : null}
      </>
    ) : null;
    alt = {
      t: "I don’t know",
      go: () => {
        nums[j] = { ...n, noBefore: true };
        setNums([...nums]);
        void go();
      },
    };
  } else if (at("source") >= 0) {
    const j = at("source");
    const n = nums[j];
    const v = n ? numOf(n) : null;
    h = v ? `Where does ${v.after || v.change} come from?` : "Where does it come from?";
    line = n ? `${n.k} at ${who}` : "";
    body = n ? <SourcePick title="Pick one" v={n.src} set={(x) => setNums(nums.map((y, k) => (k === j ? { ...y, src: x } : y)))} /> : null;
  } else if (key === "quote" || key === "quoteBy") {
    const a = quoteAsk({ client: { name: c.clientName, label: c.clientLabel }, role: c.role, title: "", quote: { by: quote.by, title: quote.title }, workedWith: [], outcomes: c.outcomes, took: c.took ?? "" }, view.me);
    h = key === "quoteBy" ? "Who said this about your work?" : `What did ${who} say about your work?`;
    line = key === "quoteBy" ? "" : "Paste a line from an email, a text or a review";
    body = (
      <>
        <QuoteFields q={quote} set={setQuote} />
        <a className="cst-aq" href={a.mailto}>
          {`Ask ${quote.by.trim() ? quote.by.trim().split(/\s+/)[0] : "them"} for a sentence by email`}
        </a>
      </>
    );
    alt = key === "quoteBy" ? null : skip;
  } else if (key === "name") {
    const hid = docOf(c, view.me, false);
    h = `Is ${who} fine with being named?`;
    body = (
      <div className="cst-nm" role="radiogroup" aria-label={h}>
        <button type="button" role="radio" aria-checked={named === false} className={named === false ? "on" : ""} data-name="hide" onClick={() => setNamed(false)}>
          <b>{hid.client}</b>
          <small>Hide the name and use my color</small>
        </button>
        <button type="button" role="radio" aria-checked={named === true} className={named === true ? "on" : ""} data-name="show" onClick={() => setNamed(true)}>
          <span>
            <ClientMark name={who} site={c.clientSite} />
            <b>{who}</b>
          </span>
          <small>Show their name, logo and color</small>
        </button>
      </div>
    );
  } else if (key === "chart") {
    h = "Do you have yearly or monthly figures?";
    body = <ChartFields d={chart} set={setChart} start={begin} />;
    alt = skip;
  } else if (key === "owned") {
    h = `What did you own at ${who}?`;
    line = `Pick up to ${L.owned}`;
    body = <OwnedFields list={pick.owned} v={owned} set={setOwned} />;
    alt = skip;
  } else if (key === "steps") {
    h = "When did each part happen?";
    line = c.start ? "Merlin started the list from your dates" : "";
    body = <StepsFields v={dates} set={setDates} />;
    alt = skip;
  } else if (key === "quote2") {
    h = "Did anyone else say something good?";
    line = "Paste a line from an email, a text or a review";
    body = <QuoteFields q={quote2} set={setQuote2} by="Name, if they agree" />;
    alt = skip;
  } else if (key === "still") {
    h = "What is still running today?";
    line = `Pick up to ${L.still}`;
    body = (
      <>
        <Picks label={h} list={[...pick.still, ...still.on.filter((x) => !pick.still.includes(x))]} on={still.on} max={L.still} set={(on) => setStill({ ...still, on })} />
        <Own v={still.own} max={L.stillItem} set={(own) => setStill({ ...still, own })} />
      </>
    );
    alt = skip;
  }
  const end0 = i === steps.length - 1;
  return (
    <div ref={ref} className="cst-qq" role="dialog" aria-modal="true" aria-label={h} data-flow={key}>
      <header>
        <button type="button" className="cst-lk" onClick={back}>
          <WIc n="back" /> Back
        </button>
        <div className="cst-pg" role="img" aria-label={`Question ${i + 1} of ${steps.length}`}>
          {steps.map((_, j) => (
            <i key={j} className={j <= i ? "on" : ""} />
          ))}
        </div>
        <button type="button" className="cst-lk gr" onClick={() => void later()}>
          Finish later
        </button>
      </header>
      <div className="cst-qw">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void go();
          }}
        >
          <h1 ref={top} tabIndex={-1}>
            {h}
          </h1>
          {line ? <p className="cst-sub">{line}</p> : null}
          {body}
          <footer>
            {err ? (
              <p className="cst-err" role="alert">
                {err}
              </p>
            ) : null}
            {alt ? (
              <button type="button" className="m-btn m-btn-secondary cst-b1" disabled={busy} onClick={alt.go}>
                {alt.t}
              </button>
            ) : null}
            <button type="submit" className="m-btn m-btn-primary cst-b1" disabled={busy} data-next>
              {busy ? (key === "name" ? "Making the page" : "Saving") : end0 ? last : "Next"}
            </button>
          </footer>
        </form>
        <aside className="cst-live">
          <p>Your page so far</p>
          <Shot d={live} h={1.294} only={side === 2 && live.pages === 2 && i > 0 ? 2 : 1} label="Your page so far" />
        </aside>
      </div>
    </div>
  );
  function onlyKnow(n: NumDraft) {
    return `I only know ${(n.change ?? "").replace(/^(up|down)\s+/i, "") || "that"}`;
  }
}

/** The next number that needs its follow-up: only its change is known, or its before is missing. */
function follow(ns: NumDraft[], after: number): number | null {
  const k = ns.findIndex((n, j) => j > after && (n.change || (!n.b.trim() && !n.noBefore)));
  return k < 0 ? null : k;
}
const yearsOf = (a: string, b: string) => {
  const [x, y] = [a.slice(0, 4), b === "Ongoing" ? "now" : b.slice(0, 4)];
  return x && y && x !== y ? `${x} to ${y}` : x || (y === "now" ? "" : y);
};
