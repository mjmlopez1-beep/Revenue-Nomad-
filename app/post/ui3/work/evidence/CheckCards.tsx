"use client";

/**
 * Evidence Bank's review in Merlin (owner, 2026-12-17: no waiting room). The member's own Claude or ChatGPT saves each
 * case study straight in as a private draft marked Check this; here the member checks it.
 *
 *   CheckCards   one short card per case to check: the "Check this" tab, one headline that states the fact, the line
 *                Merlin's record corrected (a seat's title or dates), the blanks as one-tap fields (the result, how long
 *                it took, a quote), then Looks right (marks it ready), Edit and Ask for a quote.
 *   EarnLine     what a ready case earns: "Matches 120 companies on Merlin · Used in 2 drafts this week".
 *   QuoteAskSheet  a ready-to-send note asking that client contact for a quote. A draft only: Copy the note, or Open
 *                in email, where the member picks who it goes to and sends it themselves.
 */
import { useState } from "react";
import { quoteAsk } from "@/lib/evidence/quoteAsk";
import { resultWords } from "@/lib/evidence/closest";
import { CHECK_THIS, LOOKS_RIGHT } from "@/lib/evidence/types";
import { useToast } from "../../../../ui/shared";
import { copyText } from "../../../hooks";
import * as api from "../../../evidence/api";
import { resultLine, titleOf } from "../../../evidence/evidenceModel";
import type { Study, StudyInput } from "../../../evidence/types";
import { HowThis } from "../../../HowThis";
import { Drawer } from "../parts";
import { WIc } from "../icons";

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const BLANK = /\[[^[\]\n]{2,80}\]/;
const onlyBlank = (t: string | undefined | null) => !String(t ?? "").trim() || /^\[[^[\]\n]{2,80}\]$/.test(String(t ?? "").trim());

/** The one-tap fields a case to check still needs, in order: the result, how long it took, a quote. */
export type FieldKey = "numbers" | "took" | "quote";
export const FIELD_WORDS: Record<FieldKey, { chip: string; label: string; hint: string }> = {
  numbers: { chip: "The result", label: "The result, before and after", hint: "Pipeline went from $1M to $3M" },
  took: { chip: "How long it took", label: "How long the result took", hint: "6 months" },
  quote: { chip: "A quote", label: "Their words, as they said them", hint: "She rebuilt our pipeline in a quarter." },
};
export function fieldsToFill(c: Pick<Study, "answers" | "outcomes" | "took" | "quote">): FieldKey[] {
  const out: FieldKey[] = [];
  if ((!c.outcomes.length && !c.answers.numbers.trim()) || BLANK.test(c.answers.numbers)) out.push("numbers");
  if (onlyBlank(c.took)) out.push("took");
  if (!c.quote || onlyBlank(c.quote.text)) out.push("quote");
  return out;
}

/** The headline that states the fact: the client and the result, else the client and the title. */
export function checkHead(c: Study): string {
  const who = c.client.name || c.client.label || "A client";
  // The result without a blank "how long" ("[add how long it took]" is a tap below, not part of the fact).
  const took = onlyBlank(c.took) ? "" : c.took;
  const o = c.outcomes[0];
  const r = o ? resultWords({ outcome: o, took }).replace(/^./, (x) => x.toUpperCase()) : resultLine({ ...c, took });
  return r && !BLANK.test(r) ? `${who}: ${r}` : `${who}: ${titleOf(c)}`;
}

/** What a ready case earns, in one line of facts. Null when there is nothing to say yet. */
export function earnWords(e: Study["earns"]): string | null {
  if (!e) return null;
  return `Matches ${plural(e.matches, "company", "companies")} on Merlin · Used in ${plural(e.drafts, "draft")} this week`;
}

export function EarnLine({ c }: { c: Study }) {
  const w = earnWords(c.earns);
  return w ? (
    <div className="ev3-earn" data-earns>
      {w}
    </div>
  ) : null;
}

export function CheckCards({ cases, onCase, onEdit, onAsk }: { cases: Study[]; onCase: (x: Study) => void; onEdit: (x: Study) => void; onAsk: (x: Study) => void }) {
  if (!cases.length) return null;
  return (
    <section className="ev3-check" aria-label={`${plural(cases.length, "case study", "case studies")} to check`} data-check-list>
      {cases.map((x) => (
        <CheckCard key={x.id} c={x} onCase={onCase} onEdit={onEdit} onAsk={onAsk} />
      ))}
    </section>
  );
}

function CheckCard({ c, onCase, onEdit, onAsk }: { c: Study; onCase: (x: Study) => void; onEdit: (x: Study) => void; onAsk: (x: Study) => void }) {
  const toast = useToast();
  const [open, setOpen] = useState<FieldKey | null>(null);
  const [val, setVal] = useState("");
  const [busy, setBusy] = useState(false);
  const fields = fieldsToFill(c);
  const save = async (input: StudyInput, done: string) => {
    setBusy(true);
    const r = await api.save({ id: c.id, ...input });
    setBusy(false);
    if (api.failed(r)) return toast(r.error, true), false;
    onCase(r);
    toast(done);
    return true;
  };
  const fill = async () => {
    const t = val.trim();
    if (!open || !t) return;
    const input: StudyInput = open === "numbers" ? { answers: { numbers: t } } : open === "took" ? { took: t } : { quote: { text: t, by: c.quote?.by ?? "", title: c.quote?.title ?? "", where: c.quote?.where ?? "" } };
    if (await save({ ...input, keepCheck: true }, "Added.")) (setOpen(null), setVal(""));
  };
  const flag = c.checks[0] ?? null;
  return (
    <article className="m-panel m-tabbed ev3-ck" data-check-card={c.id}>
      <p className="m-eyebrow tab am">{CHECK_THIS}</p>
      <h3 className="m-h3 ev3-ck-h">{checkHead(c)}</h3>
      {flag ? (
        <p className="ev3-ck-flag" role="note" data-check-flag>
          <WIc n="flag" /> {flag}
        </p>
      ) : null}
      {fields.length > 0 && (
        <div className="ev3-ck-fields" role="group" aria-label="Fill in with one tap">
          {fields.map((k) =>
            open === k ? (
              <form
                key={k}
                className="ev3-ck-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void fill();
                }}
              >
                <label className="w-field">
                  <span>{FIELD_WORDS[k].label}</span>
                  <input autoFocus value={val} maxLength={k === "quote" ? 600 : 200} placeholder={FIELD_WORDS[k].hint} onChange={(e) => setVal(e.target.value)} />
                </label>
                <button type="submit" className="m-btn m-btn-sm m-btn-primary" disabled={busy || !val.trim()}>
                  Save it
                </button>
                <button type="button" className="w-link" onClick={() => (setOpen(null), setVal(""))}>
                  Cancel
                </button>
              </form>
            ) : (
              <button key={k} type="button" className="ev3-ck-chip" data-fill={k} onClick={() => (setOpen(k), setVal(""))}>
                <WIc n="plus" /> {FIELD_WORDS[k].chip}
              </button>
            ),
          )}
        </div>
      )}
      <div className="nm-acts ev3-ck-acts">
        <button type="button" className="m-btn m-btn-primary" data-looks-right disabled={busy} onClick={() => void save({ status: "ready" }, "Ready. Merlin uses it from now on.")}>
          <WIc n="check" /> {LOOKS_RIGHT}
        </button>
        <button type="button" className="m-btn m-btn-secondary" onClick={() => onEdit(c)}>
          Edit
        </button>
        {fields.includes("quote") && (
          <button type="button" className="m-btn m-btn-secondary" data-ask-quote onClick={() => onAsk(c)}>
            Ask for a quote
          </button>
        )}
      </div>
      <HowThis>
        <p>Your own app saved this as a private draft. Merlin uses it nowhere until you tap {LOOKS_RIGHT}.</p>
        {c.checks.slice(1).map((k) => (
          <p key={k} data-check-flag>
            {k}
          </p>
        ))}
        {c.checks.length ? <p>Merlin&apos;s record of your seat wins on titles and dates. Edit the seat on Merlin if it is wrong.</p> : null}
      </HowThis>
    </article>
  );
}

/** The note asking for a quote, ready to send from the member's own email. Nothing sends from Merlin. */
export function QuoteAskSheet({ c, me, onClose }: { c: Study; me: { name: string }; onClose: () => void }) {
  const toast = useToast();
  const note = quoteAsk(c, me);
  const copy = async () => {
    const ok = await copyText(`${note.subject}\n\n${note.body}`);
    toast(ok ? "The note is copied. Paste it into your email." : "That didn't copy. Select it and copy it yourself.", !ok);
  };
  return (
    <Drawer label="Ask for a quote" onClose={onClose} head={<h2 className="m-h3">{note.to ? `Ask ${note.to} for a quote` : "Ask for a quote"}</h2>}>
      <div className="ev3-ask" data-quote-ask>
        <p className="m-small">
          <b>Subject:</b> {note.subject}
        </p>
        <pre className="ev3-ask-body">{note.body}</pre>
        <div className="nm-acts">
          <a className="m-btn m-btn-primary" href={note.mailto} data-open-email>
            <WIc n="send" /> Open in email
          </a>
          <button type="button" className="m-btn m-btn-secondary" onClick={() => void copy()}>
            Copy the note
          </button>
        </div>
        <p className="m-small">You send it yourself. Merlin never sends it.</p>
      </div>
    </Drawer>
  );
}
