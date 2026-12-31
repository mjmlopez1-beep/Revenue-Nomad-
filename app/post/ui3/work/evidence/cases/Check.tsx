"use client";
/**
 * Check it, and change it: the page with every line a tap away. The member reads each part, sees where each figure and quote
 * comes from, changes or takes out any of them, says whether the client may be named, and taps Looks right. Only then can the
 * case study go anywhere.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useFormEnd, useKept } from "../../../../../ui/keepForm";
import { BrandLogo } from "../../../../../ui/BrandLogo";
import { useOver } from "../../../../../ui/instant";
import { useToast } from "../../../../../ui/shared";
import { Paper, type PaperPart } from "../../../../../c/Paper";
import { sourceWords } from "@/lib/cases/compose";
import { CASE_LIMITS as L, type CaseSource, type CaseStudy } from "@/lib/cases/types";
import { choicesFor } from "@/lib/cases/words";
import type { PaperDoc } from "@/lib/cases/paper";
import { Switch } from "../../parts";
import { WIc } from "../../icons";
import * as api from "./api";
import { ChartFields, Field, MonthPick, NumRow, OwnedFields, QuoteFields, SourcePick, StepsFields, chartOut, draftOf, numOf, type ChartDraft } from "./Fields";
import { useSave } from "./Same";
import { chartStart, docOf, monthName, nameOf, theirs } from "./model";

const TITLE: Record<string, string> = { client: "The client while hidden", does: "What they do", role: "Your title", dates: "When you worked there", head: "The headline", sit: "The situation", built: "What you built", now: "What is different now", quote: "The quote", chart: "The chart", owned: "What you owned", steps: "The dates", quote2: "The second quote", still: "Still running today" };

/** One part's own controls, and what saving it sends. */
function Editor({ row, d, part, view, onRow, onSaved, onClose }: { row: api.CaseRow; d: PaperDoc; part: PaperPart; view: api.CasesView; onRow: (r: api.CaseRow) => void; onSaved: (r: api.CaseRow) => void; onClose: () => void }) {
  const toast = useToast();
  const c = row.c;
  const pick = choicesFor(c.fn);
  const j = /^num(\d)$/.exec(part)?.[1];
  const form = `case ${row.id} ${part}`;
  useFormEnd(form);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [t, setT] = useKept(form, "t", () => ({ client: c.clientNamed && c.clientName ? c.clientName : c.clientLabel, does: c.page.does ?? "", role: c.role, head: d.head, sit: d.sit, built: c.page.did?.length ? d.built : c.answers.did, now: c.page.now ?? "", still: (c.page.still ?? []).join("\n") })[part as "head"] ?? "");
  const [start, setStart] = useKept(form, "start", c.start);
  const [end, setEnd] = useKept(form, "end", c.end);
  // An old case's numbers are its outcomes; its first change gives it a page of its own.
  const [nums, setNums] = useKept(form, "nums", () => (c.page.nums ?? d.nums.map((n) => ({ ...n }))).map(draftOf));
  const q0 = part === "quote2" ? c.page.quote2 : c.quote;
  const [quote, setQuote] = useKept(form, "quote", { text: q0?.text ?? "", by: q0?.by ?? "", title: q0?.title ?? "" });
  const [owned, setOwned] = useKept(form, "owned", c.page.owned ?? []);
  const [steps, setSteps] = useKept(form, "steps", c.page.steps ?? []);
  const [chart, setChart] = useKept<ChartDraft>(form, "chart", () => ((x) => (x ? { kind: x.kind, label: x.label, points: x.points.map((p) => ({ l: p.l, t: p.t })), keys: x.keys ?? (["", ""] as [string, string]), src: x.src } : { kind: "year" as const, label: "", points: [], keys: ["", ""] as [string, string] }))(c.page.chart));
  const n = j ? nums[Number(j)] : undefined;
  const from: CaseSource | undefined = n ? n.src : part === "quote" ? c.page.qsrc : part === "quote2" ? c.page.quote2?.src : part === "chart" ? c.page.chart?.src : undefined;

  const { save: put, dialog } = useSave();
  const send = async (f: Record<string, unknown>) => {
    setBusy(true);
    const r = await put({ id: row.id, ...f });
    setBusy(false);
    if (api.failed(r)) return setErr(r.error);
    onRow(r);
    toast("Saved");
    onSaved(r);
  };
  const save = () => {
    if (n) {
      if (!n.k.trim() || (!n.a.trim() && !n.change)) return setErr("Add what it measures and the after");
      return void send({ nums: nums.map((x) => numOf(!x.b.trim() && !x.change ? { ...x, noBefore: true } : x)) });
    }
    if (part === "quote" || part === "quote2") {
      if (!quote.text.trim() || !(quote.by.trim() || quote.title.trim())) return setErr("Add the quote and who said it");
      // New words are the member's own to stand behind.
      return void send({ [part]: { ...quote, src: quote.text.trim() === (q0?.text ?? "").trim() && from ? from : { kind: "member" } } });
    }
    if (part === "chart") {
      const x = chartOut(chart);
      return x?.src ? void send({ chart: x }) : setErr(x ? "Pick where the figures come from" : "Add a label and 2 figures or more");
    }
    if (part === "dates") return void send({ start, end });
    if (part === "owned") return void send({ owned });
    if (part === "steps") return void send({ steps: steps.filter((x) => x.what.trim() && x.date) });
    if (part === "still") return void send({ still: t.split("\n").map((x) => x.trim()).filter(Boolean) });
    if (part === "client" && c.clientNamed) return t.trim() ? void send({ client: { name: t.trim() } }) : setErr("Add the client’s name");
    if (part === "client") return void send({ label: t });
    if ((part === "sit" || part === "built") && !t.trim()) return setErr("This part needs a few words");
    // Typed here, a title is shown as it was typed.
    void send({ [part]: t, ...(part === "role" ? { titled: true } : {}) });
  };
  const out = () => {
    if (n) {
      const left = nums.filter((_, k) => k !== Number(j)).map(numOf);
      return !left.length && !c.page.now ? setErr("The page needs at least one number") : void send({ nums: left });
    }
    void send({ [part]: part === "owned" || part === "steps" || part === "still" ? [] : part === "head" || part === "does" ? "" : null });
  };
  // Opened for a blank: it is selected, so typing fills it.
  const hole = row.blank?.part === part ? row.blank.text : "";
  const toBlank = useCallback(
    (el: HTMLInputElement | HTMLTextAreaElement | null) => {
      const i = el && hole ? el.value.indexOf(hole) : -1;
      if (!el || i < 0) return;
      el.focus();
      el.setSelectionRange(i, i + hole.length);
    },
    [hole],
  );
  const canGo = !!n || ["quote", "quote2", "chart", "owned", "steps", "still", "does"].includes(part) || (part === "head" && !!c.page.head);
  let body: ReactNode;
  if (n) body = <NumRow d={n} set={(x) => setNums(nums.map((y, k) => (k === Number(j) ? { ...x, own: true } : y)))} />;
  else if (part === "quote" || part === "quote2") body = <QuoteFields q={quote} set={setQuote} />;
  else if (part === "chart") body = <ChartFields d={chart} set={setChart} start={(k) => chartStart(k, c, view.now)} />;
  else if (part === "owned") body = <OwnedFields list={pick.owned} v={owned} set={setOwned} />;
  else if (part === "steps") body = <StepsFields v={steps} set={setSteps} />;
  else if (part === "dates")
    body = (
      <>
        <MonthPick label="Started" v={start} set={setStart} />
        {end === "Ongoing" ? null : <MonthPick label="Ended" v={end} set={setEnd} />}
        <button type="button" className="m-btn m-btn-secondary cst-add" aria-pressed={end === "Ongoing"} onClick={() => setEnd(end === "Ongoing" ? "" : "Ongoing")}>
          {end === "Ongoing" ? <WIc n="check" /> : null} I still work there
        </button>
      </>
    );
  else {
    const long = part === "sit" || part === "built" || part === "still";
    const max = { client: 80, does: L.does, role: 80, head: L.head, sit: Math.max(600, c.answers.problem.length), built: Math.max(600, c.answers.did.length), now: L.now, still: L.still * (L.stillItem + 1) }[part as "head"] ?? 120;
    body = (
      <Field label={part === "still" ? "One a line" : "The words on the page"}>
        {long ? <textarea ref={toBlank} className="cst-in cst-tall" rows={4} maxLength={max} value={t} onChange={(e) => setT(e.target.value)} /> : <input ref={toBlank} className="cst-in" maxLength={max} value={t} onChange={(e) => setT(e.target.value)} />}
      </Field>
    );
  }
  const app = row.from && /claude/i.test(row.from) ? "claude" : row.from && /chatgpt|openai/i.test(row.from) ? "chatgpt" : null;
  return (
    <form
      className="cst-edt"
      data-edit={part}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <header>
        <h2>{n ? n.k || "Number" : part === "client" && c.clientNamed ? "The client’s name" : TITLE[part]}</h2>
        <button type="button" className="cst-lk" onClick={onClose}>
          Close
        </button>
      </header>
      {body}
      {from ? (
        <p className="cst-frm">
          {app && ["chat", "file", "email"].includes(from.kind) ? <BrandLogo brand={app} size={20} named /> : null}
          {`From ${((x) => (/^(Your|A|One|Their) /.test(x) ? x.charAt(0).toLowerCase() + x.slice(1) : x))(sourceWords(from, monthName))}`}
        </p>
      ) : (part === "quote" || part === "quote2") && app ? (
        <p className="cst-frm wrn">Check where these words are from</p>
      ) : null}
      {n ? <SourcePick v={n.src} set={(src) => setNums(nums.map((y, k) => (k === Number(j) ? { ...y, src } : y)))} title="Where the number comes from" /> : null}
      {err ? (
        <p className="cst-err" role="alert">
          {err}
        </p>
      ) : null}
      <div className="cst-acts">
        <button type="submit" className="m-btn m-btn-primary" disabled={busy}>
          {busy ? "Saving" : "Save the change"}
        </button>
        {canGo ? (
          <button type="button" className="m-btn m-btn-secondary" disabled={busy} onClick={out}>
            {part === "head" ? "Use Merlin’s headline" : "Take it out"}
          </button>
        ) : null}
      </div>
      {dialog}
    </form>
  );
}

/** The client shows by name everywhere this case study is used, until the member hides it here. */
export function HideSwitch({ row: held, onRow }: { row: api.CaseRow; onRow: (r: api.CaseRow) => void }) {
  const toast = useToast();
  const row = useOver(api.rowLane, held);
  const who = row.c.clientName;
  if (!who) return null;
  const set = async (hide: boolean) => {
    const r = await api.tapRow(row.id, "name", (x) => ({ ...x, clientNamed: !hide }), () => api.name(row.id, !hide), onRow);
    if (r.overtaken) return;
    if (!r.ok) return toast(r.message, true);
    toast(hide ? `${who} is hidden everywhere` : `The page names ${who}`);
  };
  return (
    <div className="cst-row cst-hide" data-hide>
      <div>
        <b>Hide the client’s name</b>
        {row.c.clientNamed ? null : <small>Their name, logo and color are off every page and proposal</small>}
      </div>
      <Switch on={!row.c.clientNamed} set={(v) => void set(v)} label={`Hide ${theirs(who)} name`} />
    </div>
  );
}

/** The line with a blank left in it. The result has its own question (Flow), not a line. */
const partOf = (r: api.CaseRow): PaperPart | null => (r.blank && r.blank.part !== "result" ? r.blank.part : null);

export function Check({ row, view, first, onRow, onDone }: { row: api.CaseRow; view: api.CasesView; /** The line it opens on. */ first?: PaperPart; onRow: (r: api.CaseRow) => void; onDone: (r: api.CaseRow) => void }) {
  const [part, setPart] = useState<PaperPart | null>(first ?? partOf(row));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const d = docOf(row.c, view.me);
  // Built by the member's Claude or ChatGPT: the client's own color and logo are read as the member opens it to check.
  const look = row.c.clientNamed && !!row.c.clientSite && !row.c.page.asked;
  useEffect(() => {
    if (look) void api.name(row.id, true).then((r) => (api.failed(r) ? undefined : onRow(r)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [look, row.id]);
  const done = async () => {
    if (row.at === "ready") return onDone(row);
    setBusy(true);
    const r = await api.ready(row.id);
    setBusy(false);
    if (api.failed(r)) return setErr(r.error);
    onRow(r);
    onDone(r);
  };
  return (
    <div className="cst-ck" data-check>
      <div className="cst-ckl">
        <h1>{row.blank ? "One line is not finished" : "Tap any line to change it"}</h1>
        <p className="cst-sub cst-ckn">{nameOf(row.c)}</p>
        {row.checks.map((x) => (
          <p key={x} className="cst-frm wrn">
            {x}
          </p>
        ))}
        {part ? <Editor key={part} row={row} d={d} part={part} view={view} onRow={onRow} onSaved={(r) => setPart(partOf(r))} onClose={() => setPart(null)} /> : null}
        <HideSwitch row={row} onRow={onRow} />
        {err ? (
          <p className="cst-err" role="alert">
            {err}
          </p>
        ) : null}
        <div className="cst-acts">
          {row.blank ? (
            part === partOf(row) ? null : (
              <button type="button" className="m-btn m-btn-primary cst-b1" data-finish-line onClick={() => setPart(partOf(row))}>
                Finish this line
              </button>
            )
          ) : (
            <button type="button" className="m-btn m-btn-primary cst-b1" disabled={busy} data-looks-right onClick={() => void done()}>
              {row.at === "ready" ? "Done" : "Looks right"}
            </button>
          )}
        </div>
      </div>
      <div className="cst-page">
        <Paper d={d} edit={setPart} on={part} />
      </div>
    </div>
  );
}
