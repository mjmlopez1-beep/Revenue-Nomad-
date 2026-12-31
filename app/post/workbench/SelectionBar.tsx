"use client";

/**
 * The bar over the table while rows are picked: Unlock N with what it costs, Add to pipeline,
 * Draft notes, Refer it to a fractional, and Clear. There is no Export: members cannot export data from
 * Merlin (the owner's decision).
 *
 * Unlock is one quote, one confirm, one button: pressing it only asks the server for a quote (a dry
 * run, nothing spent) and shows it in the bar, with the balance after and any limit that stops part
 * of it; only the quote's own button runs it (run.ts, in batches of 60).
 */
import { AddWord } from "../ui3/AddWord";
import { useEffect, useState, type ReactNode } from "react";
import type { UnlockQuote } from "@/lib/tableTypes";
import { COMPANY_PRICE } from "@/lib/tableFields";
import { cappedCount } from "@/lib/priceWords";
import { proOpensUsed } from "../display";
import { useToast } from "../../ui/shared";
import type { RecordType, Row } from "../model";
import { useUi } from "../ui";
import { companyItems, unlockItems } from "./pickItems";
import { appDeps, creditWords, fetchQuote, quoteWords } from "./quote";
import { runUnlock } from "./run";

/** The pure halves (what Unlock and Open buy), kept where they were for every caller. */
export { companyItems, unlockItems };

const NOUN: Record<RecordType, [string, string]> = { companies: ["company", "companies"], people: ["person", "people"], engagements: ["seat", "seats"] };

export function SelectionBar({
  type,
  rows,
  onClear,
  onPipeline,
  onNotes,
  onPass,
  onDone,
  extra,
}: {
  type: RecordType;
  rows: Row[];
  onClear: () => void;
  onPipeline: () => void;
  onNotes: () => void;
  onPass: () => void;
  /** A run finished: what it opened and spent, for the status line. */
  onDone?: (x: { done: number; spent: number }) => void;
  /** A page's own buttons after Refer it to a fractional (Hiring now's Mark as seen). */
  extra?: ReactNode;
}) {
  const ui = useUi();
  const toast = useToast();
  const me = ui.me;
  const own = unlockItems(type, rows);
  const cos = companyItems(type, rows);
  // What the quote is for: the rows' own unlock, or (people and seats) their locked companies first.
  const [what, setWhat] = useState<"rows" | "cos">("rows");
  const items = what === "cos" ? cos : own.items;
  const wait = own.wait;
  const [q, setQ] = useState<UnlockQuote | null>(null);
  const [busy, setBusy] = useState<"quote" | "run" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // A quote is for the rows it was asked for: picking another row asks again.
  const sig = items.map((t) => `${t.id}.${t.field}`).join(",");
  useEffect(() => {
    setQ(null);
    setErr(null);
  }, [sig]);
  // Before the quote: the bar's own estimate, from the plan's free opens (the quote is the server's word).
  const isCo = type === "companies" || what === "cos";
  // The trial opens companies free, up to its daily count (past it the quote says how many fit); Free pays COMPANY_PRICE each.
  const coGuess = (n: number) => (me.proOpens ? 0 : n * COMPANY_PRICE);
  // Companies with nothing on file open for nothing and take no open of the day (CompanyRec.empty): they are in no price and no limit.
  const bare = new Set(type === "companies" ? rows.filter((r) => r.i.c.hidden && r.i.c.empty).map((r) => r.i.c.id) : []);
  const priced = own.items.filter((t) => !bare.has(t.id)).length;
  const guess = type === "companies" ? coGuess(priced) : own.items.length;
  const noun = isCo ? NOUN.companies : NOUN[type];
  const label =
    type === "companies" && guess === 0
      ? `Open ${own.items.length} · free${priced ? ` ${me.plan?.name === "trial" ? "on the trial" : "today"}` : ""}`
      : `Unlock ${own.items.length} · ${creditWords(guess)}`;
  // The trial's companies for today are used: no quote, no price, the button says when they open (price.ts).
  const capped = isCo && proOpensUsed(me) && (type !== "companies" || priced > 0);
  // Never offer more than the member can open now (gate audit: 46 credits offered to a member with 25): on Free what the
  // balance opens, on the trial today's opens left. Past that the bar says the limit where it applies: "Pick up to 12."
  const coAfford = me.openAll ? cos.length : me.proOpens ? Math.max(0, me.proOpens.left) : Math.floor(Math.max(0, me.credits ?? 0) / COMPANY_PRICE);
  const coOver = !capped && cos.length > coAfford;
  const coN = coOver ? coAfford : cos.length;
  const coLabel = capped
    ? cappedCount(me.proOpens?.of)
    : `Open ${coOver ? `${coN} of ${cos.length}` : cos.length} ${cos.length === 1 ? "company" : "companies"} · ${coGuess(coN) === 0 ? `free ${me.plan?.name === "trial" ? "on the trial" : "today"}` : creditWords(coGuess(coN))}`;
  const ask = async (w: "rows" | "cos") => {
    setErr(null);
    setWhat(w);
    setBusy("quote");
    const r = await fetchQuote(w === "cos" ? cos : own.items);
    setBusy(null);
    if ("error" in r) return setErr(r.error);
    setQ(r);
  };
  const run = async () => {
    if (!q) return;
    setBusy("run");
    const out = await runUnlock({ items, quote: q, confirmed: true }, appDeps(ui));
    setBusy(null);
    setQ(null);
    onDone?.({ done: out.done, spent: out.spent });
    if (out.stopped) toast(out.stopped, !out.done);
  };
  const w = q ? quoteWords(q, noun, isCo && me.proOpens ? me.proOpens.left : null, items.slice(0, q.fits).filter((t) => bare.has(t.id)).length) : null;
  const picked = rows.length;
  const someOpen = rows.some((r) => !r.i.c.hidden);
  return (
    <div className="wb-selbar" role="toolbar" aria-label="Actions for the rows you picked">
      <strong className="wb-sel-n">{picked} selected</strong>
      {q && w ? (
        <span className="wb-sel-quote" role="status">
          <span className="wb-sel-total">{w.total}</span>
          <span className="wb-sel-after">{w.after}</span>
          {w.stop && <span className="wb-sel-stop">{w.stop}</span>}
          <button type="button" className="wb-sel-btn" onClick={() => setQ(null)} disabled={busy === "run"}>
            Not now
          </button>
          {q.fits > 0 && (
            <button type="button" className="wb-sel-btn wb-sel-primary" onClick={() => void run()} disabled={busy === "run"} aria-busy={busy === "run"} autoFocus>
              {busy === "run" ? "Opening" : `Open ${q.fits} · ${creditWords(q.cost)}`}
            </button>
          )}
        </span>
      ) : (
        <>
          {cos.length > 0 && (
            <button type="button" className="wb-sel-btn wb-sel-primary" onClick={() => void ask("cos")} disabled={!!busy || proOpensUsed(me) || coN === 0} aria-busy={busy === "quote" && what === "cos"}>
              {busy === "quote" && what === "cos" ? "Getting the price" : coLabel}
            </button>
          )}
          {own.items.length > 0 && (
            <button type="button" className="wb-sel-btn wb-sel-primary" onClick={() => void ask("rows")} disabled={!!busy || capped} aria-busy={busy === "quote" && what === "rows"}>
              {busy === "quote" && what === "rows" ? "Getting the price" : capped ? cappedCount(me.proOpens?.of) : label}
            </button>
          )}
          {coOver && cos.length > 0 && (
            <span className="wb-sel-wait" data-pick-limit={coAfford}>
              {coAfford > 0 ? `Pick up to ${coAfford}.` : `Opening a company costs ${creditWords(COMPANY_PRICE)}. You have ${creditWords(Math.max(0, me.credits ?? 0))}.`}
            </span>
          )}
          {wait > 0 && <span className="wb-sel-wait">{wait === 1 ? "1 opens" : `${wait} open`} after the company</span>}
          <button type="button" className="wb-sel-btn" onClick={onPipeline} disabled={!someOpen} title={someOpen ? undefined : me.pipeStart ? "Open a company first. Then you can add it to your pipeline." : "Open a company first. Then it can go in your targets."}>
            <AddWord />
          </button>
          <button type="button" className="wb-sel-btn" onClick={onNotes} disabled={!someOpen} title={someOpen ? undefined : "Open a company first. Then Merlin drafts the note."}>
            Draft notes
          </button>
          <button type="button" className="wb-sel-btn" onClick={onPass}>
            Refer it to a fractional
          </button>
          {extra}
        </>
      )}
      {err && (
        <span className="wb-sel-err" role="alert">
          {err}
        </span>
      )}
      <button type="button" className="wb-sel-clear" onClick={onClear}>
        Clear
      </button>
    </div>
  );
}
