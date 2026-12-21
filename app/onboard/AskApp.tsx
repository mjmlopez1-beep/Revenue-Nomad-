"use client";

/**
 * Build your ideal client (owner-approved mockups C1 to C3 and A1b, Dec 21, 2026), the screens AutoSetup.tsx draws on the
 * one counter:
 *
 *   C1  ChooseBuild  three ways: Ask Claude or ChatGPT (copy a prompt, paste the answer back), Connect Claude or ChatGPT
 *                    (the second option, AutoSetup's connect screen), and Answer the questions myself (A1b).
 *   C2  AskPaste     Copy the prompt (lib/icpPaste.ts ICP_PROMPT), Open Claude and Open ChatGPT as plain links, one paste
 *                    field, and Fill my ideal client, which reads the answer on this device (parseIcpAnswer).
 *   C3  IdealForm    every field, each editable, with "From your answer" or "Not in your answer" beside it.
 *   A1b IdealForm    the same fields by hand, without the badges.
 *
 * Nothing here saves anything: the answer never leaves the page, and AutoSetup saves only on "Looks right" (its
 * onLooksRight, the same confirm every way in ends on). Copy is the browser's own clipboard; the links open the apps.
 */
import { useState } from "react";
import { BrandLogo } from "@/app/ui/BrandLogo";
import { Ic } from "@/app/post/ui3/icons";
import { radioKeys, radioTab } from "../post/radioGroup";
import { CUSTOMER_SIZES, FUNCTIONS, RN_DEAL_SIZES, RN_EMPLOYEES, RN_INDUSTRIES, RN_SALES_CYCLES } from "@/lib/tableFields";
import { BEFORE_MAX } from "@/lib/tableTypes";
import { MODEL_CHOICES, MOTION_CHOICES } from "@/lib/idealClient";
import { ICP_PROMPT, MAX_PASTE, parseIcpAnswer, type PasteField, type PastedIcp } from "@/lib/icpPaste";
import { NEW_CHAT } from "./connectApps";

/** "Open Claude" and "Open ChatGPT": a new chat in each, plain links. */
export const CLAUDE_URL = NEW_CHAT.claude;
export const CHATGPT_URL = NEW_CHAT.chatgpt;

/** The ideal client as these screens hold it: every field, nothing saved. */
export type IdealValue = Omit<PastedIcp, "found">;
export const EMPTY_IDEAL: IdealValue = { fn: null, title: null, industries: [], employees: [], countries: [], businessModel: [], motion: [], customerSize: [], dealSize: [], salesCycle: [], before: [] };

/** The industries shown before More industries (mockup A1b): the most asked, then whatever is picked. */
const TOP_INDUSTRIES = ["SaaS", "Fintech", "Health Care", "Cybersecurity"].filter((v) => RN_INDUSTRIES.includes(v));
/** "11–50" reads "11 to 50", "1,001+" reads "Over 1,000" (mockup A1b), the value saved stays Merlin's own. */
export const sizeWords = (v: string) => (/^1,001\+$/.test(v) ? "Over 1,000" : v.replace(/–/g, " to "));
const moneyWords = (v: string) => v.replace(/–/g, " to ").replace(/^\$150K\+$/, "Over $150K");
const cycleWords = (v: string) => v.replace(/–/g, " to ");

const flip = (list: readonly string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

/* ---------- C1: how to build it ---------- */

export function ChooseBuild({ onAsk, onConnect, onManual, onBack, busy }: { onAsk: () => void; onConnect: () => void; onManual: () => void; onBack: () => void; busy?: boolean }) {
  return (
    <>
      <section className="as-ways as-build" aria-label="How to build it">
        <button type="button" className="as-way as-way-top" onClick={onAsk} disabled={busy} data-build="ask">
          <span className="as-way-ic as-way-pair" aria-hidden>
            <BrandLogo brand="claude" size={20} named />
            <BrandLogo brand="chatgpt" size={20} named />
          </span>
          <span className="as-way-t">
            <strong>Ask Claude or ChatGPT</strong>
            <span className="m-chip soft sm as-way-chip">Fastest</span>
            <span>Copy a prompt, then paste the answer back here.</span>
          </span>
        </button>
        <button type="button" className="as-way" onClick={onConnect} disabled={busy} data-build="connect">
          <span className="as-way-ic" aria-hidden>
            <Ic n="link" />
          </span>
          <span className="as-way-t">
            <strong>Connect Claude or ChatGPT</strong>
            <span>Add Merlin to the app, then sign in.</span>
          </span>
        </button>
        <button type="button" className="as-way" onClick={onManual} disabled={busy} data-build="manual">
          <span className="as-way-ic" aria-hidden>
            <Ic n="pencil" />
          </span>
          <span className="as-way-t">
            <strong>Answer the questions myself</strong>
            <span>Pick from every choice, one question at a time.</span>
          </span>
        </button>
      </section>
      <div className="as-foot">
        <button type="button" className="as-manual" onClick={onBack} disabled={busy}>
          Back
        </button>
      </div>
    </>
  );
}

/* ---------- C2: copy the prompt, paste the answer ---------- */

export function AskPaste({ text, onText, onFill, onBack }: { text: string; onText: (t: string) => void; onFill: (p: PastedIcp) => void; onBack: () => void }) {
  const [copied, setCopied] = useState(false);
  const [nothing, setNothing] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(ICP_PROMPT);
      setCopied(true);
    } catch {
      // The browser said no: the prompt is selected, so the member can copy it themselves.
      const el = document.getElementById("as-ask-prompt");
      if (el) {
        const r = document.createRange();
        r.selectNodeContents(el);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(r);
      }
    }
  };
  const fill = () => {
    const p = parseIcpAnswer(text);
    if (!p.found.length) return setNothing(true);
    setNothing(false);
    onFill(p);
  };
  return (
    <>
      <section className="as-card as-num" aria-labelledby="as-ask-1">
        <span className={`as-num-k${copied ? " ok" : ""}`} aria-hidden>
          {copied ? <Ic n="check" /> : "1"}
        </span>
        <div className="as-num-b">
          <h2 className="as-h2" id="as-ask-1">
            Copy the prompt
          </h2>
          <p className="as-prompt" id="as-ask-prompt">
            {ICP_PROMPT}
          </p>
          <button type="button" className={`m-btn ${copied ? "m-btn-secondary as-copied" : "m-btn-primary"} as-wide`} onClick={() => void copy()} data-copy="icp-prompt">
            <Ic n={copied ? "check" : "copy"} /> {copied ? "Prompt copied" : "Copy the prompt"}
          </button>
          <div className="as-two">
            <a className="m-btn m-btn-secondary" href={CLAUDE_URL} target="_blank" rel="noreferrer">
              <BrandLogo brand="claude" size={18} named /> Open Claude
            </a>
            <a className="m-btn m-btn-secondary" href={CHATGPT_URL} target="_blank" rel="noreferrer">
              <BrandLogo brand="chatgpt" size={18} named /> Open ChatGPT
            </a>
          </div>
        </div>
      </section>
      <section className="as-card as-num" aria-labelledby="as-ask-2">
        <span className="as-num-k" aria-hidden>
          2
        </span>
        <div className="as-num-b">
          <h2 className="as-h2" id="as-ask-2">
            Paste the answer here
          </h2>
          <label className="as-field">
            <span className="sr-only">The answer from Claude or ChatGPT</span>
            <textarea
              className="as-input as-paste"
              rows={9}
              maxLength={MAX_PASTE}
              value={text}
              placeholder={"Function: Sales\nTitle: Fractional VP Sales\nIndustries: SaaS"}
              aria-describedby={nothing ? "as-ask-none" : undefined}
              onChange={(e) => (onText(e.target.value), setNothing(false))}
            />
          </label>
          {nothing ? (
            <p className="as-warn" id="as-ask-none" role="alert">
              Merlin found no answers in that text. Paste the whole reply, one line each.
            </p>
          ) : null}
          {/* Copied, the next tap is the paste: the fill button is the lime only once there is something to read. */}
          <button type="button" className={`m-btn ${copied || text.trim() ? "m-btn-primary" : "m-btn-secondary"} as-wide`} onClick={fill} disabled={!text.trim()} data-fill>
            Fill my ideal client
          </button>
        </div>
      </section>
      <div className="as-foot">
        <button type="button" className="as-manual" onClick={onBack}>
          Back
        </button>
      </div>
    </>
  );
}

/* ---------- C3 and A1b: every field, editable ---------- */

function Badge({ k, found }: { k: PasteField; found?: readonly PasteField[] }) {
  if (!found) return null;
  return found.includes(k) ? <span className="as-from">From your answer</span> : <span className="as-from unsure">Not in your answer</span>;
}

function Chips({ label, all, on, words, onTap, one }: { label: string; all: readonly string[]; on: readonly string[]; words?: (v: string) => string; onTap: (v: string) => void; one?: boolean }) {
  return (
    <div className="m-chips" role={one ? "radiogroup" : "group"} aria-label={label} onKeyDown={one ? radioKeys : undefined}>
      {all.map((v, i) => (
        <button
          key={v}
          type="button"
          role={one ? "radio" : undefined}
          aria-checked={one ? on.includes(v) : undefined}
          aria-pressed={one ? undefined : on.includes(v)}
          tabIndex={one ? radioTab(i, all.findIndex((x) => on.includes(x))) : undefined}
          className={`as-pick${on.includes(v) ? " on" : ""}`}
          onClick={() => onTap(v)}
        >
          {on.includes(v) ? <Ic n="check" /> : null}
          {words ? words(v) : v}
        </button>
      ))}
    </div>
  );
}

function Field({ h, k, found, children, note }: { h: string; k: PasteField; found?: readonly PasteField[]; children: React.ReactNode; note?: React.ReactNode }) {
  return (
    <section className="as-fld" data-field={k}>
      <div className="as-fld-h">
        <h2 className="as-h2">{h}</h2>
        <Badge k={k} found={found} />
      </div>
      {children}
      {note}
    </section>
  );
}

export interface IdealFormProps {
  value: IdealValue;
  onChange: (v: IdealValue) => void;
  /** C3: the fields the pasted answer gave ("From your answer"); every other field reads "Not in your answer". A1b: none. */
  found?: readonly PasteField[];
  /** C3 shows every part of the ideal client (sells to, how they sell, segment, deal size, sales cycle); A1b the first ones. */
  full?: boolean;
  /** The member's own country, from their browser, offered first under Where. */
  here: string | null;
  /** "926 companies fit your ideal client", from Merlin's companies (lib/marketFunnel.ts targetFits). Null while counting. */
  fit: number | null;
}

/** Every field of the ideal client, each one editable. The parent draws the buttons. */
export function IdealForm({ value: v, onChange, found, full, here, fit }: IdealFormProps) {
  const [moreInd, setMoreInd] = useState(() => v.industries.some((x) => !TOP_INDUSTRIES.includes(x)));
  const [beforeFull, setBeforeFull] = useState(false);
  const set = (patch: Partial<IdealValue>) => onChange({ ...v, ...patch });
  const industries = moreInd ? RN_INDUSTRIES : [...new Set([...TOP_INDUSTRIES, ...v.industries])];
  const wheres = [...(here && here !== "United States" ? [here] : []), "United States", ...v.countries.filter((c) => c !== here && c !== "United States")];
  const anywhere = !v.countries.length && (!found || found.includes("countries"));
  const beforeAll = FUNCTIONS.filter((f) => f !== v.fn && f !== "Other");
  const tapBefore = (f: string) => {
    if (v.before.includes(f)) return (setBeforeFull(false), set({ before: v.before.filter((x) => x !== f) }));
    if (v.before.length >= BEFORE_MAX) return setBeforeFull(true);
    setBeforeFull(false);
    set({ before: [...v.before, f] });
  };
  return (
    <div className="as-form">
      <p className="as-fit" aria-live="polite">
        <span className="m-bignum">{fit === null ? "…" : fit.toLocaleString("en-US")}</span>
        <b>{fit === 1 ? "company fits your ideal client" : "companies fit your ideal client"}</b>
      </p>
      <Field h="The function you sell" k="fn" found={found}>
        <Chips label="The function you sell" one all={FUNCTIONS} on={v.fn ? [v.fn] : []} onTap={(f) => set({ fn: f, before: v.before.filter((x) => x !== f) })} />
      </Field>
      <Field h="Your title" k="title" found={found}>
        <label className="as-field">
          <span className="sr-only">Your title</span>
          <input className="as-input" type="text" maxLength={80} value={v.title ?? ""} placeholder={v.fn ? `Fractional ${v.fn === "Sales" ? "VP Sales" : v.fn}` : "Fractional VP Sales"} onChange={(e) => set({ title: e.target.value })} />
        </label>
      </Field>
      <Field
        h="Industries"
        k="industries"
        found={found}
        note={
          <button type="button" className="as-link" aria-expanded={moreInd} onClick={() => setMoreInd((x) => !x)}>
            {moreInd ? "Fewer industries" : "More industries"}
          </button>
        }
      >
        <Chips label="Industries" all={industries} on={v.industries} onTap={(x) => set({ industries: flip(v.industries, x) })} />
      </Field>
      <Field h="Company size, by people" k="employees" found={found}>
        <Chips label="Company size, by people" all={RN_EMPLOYEES} on={v.employees} words={sizeWords} onTap={(x) => set({ employees: flip(v.employees, x) })} />
      </Field>
      <Field h="Where" k="countries" found={found}>
        <div className="m-chips" role="radiogroup" aria-label="Where" onKeyDown={radioKeys}>
          {[...wheres, ""].map((c, i) => {
            const on = c ? v.countries.includes(c) : anywhere;
            return (
              <button key={c || "any"} type="button" role="radio" aria-checked={on} tabIndex={on || (i === 0 && !v.countries.length && !anywhere) ? 0 : -1} className={`as-pick${on ? " on" : ""}`} onClick={() => set({ countries: c ? [c] : [] })}>
                {on ? <Ic n="check" /> : null}
                {c || "Anywhere"}
              </button>
            );
          })}
        </div>
      </Field>
      {full ? (
        <>
          <Field h="Sells to" k="businessModel" found={found}>
            <Chips label="Sells to" all={MODEL_CHOICES.map((c) => c.v)} on={v.businessModel} words={(x) => MODEL_CHOICES.find((c) => c.v === x)?.label ?? x} onTap={(x) => set({ businessModel: flip(v.businessModel, x) })} />
          </Field>
          <Field h="How they sell" k="motion" found={found}>
            <Chips label="How they sell" all={MOTION_CHOICES.map((c) => c.v)} on={v.motion} words={(x) => MOTION_CHOICES.find((c) => c.v === x)?.label ?? x} onTap={(x) => set({ motion: flip(v.motion, x) })} />
          </Field>
          <Field h="Customer segment" k="customerSize" found={found}>
            <Chips label="Customer segment" all={CUSTOMER_SIZES} on={v.customerSize} onTap={(x) => set({ customerSize: flip(v.customerSize, x) })} />
          </Field>
          <Field h="Deal size" k="dealSize" found={found}>
            <Chips label="Deal size" all={RN_DEAL_SIZES} on={v.dealSize} words={moneyWords} onTap={(x) => set({ dealSize: flip(v.dealSize, x) })} />
          </Field>
          <Field h="Sales cycle" k="salesCycle" found={found} note={found && !found.includes("salesCycle") ? <p className="m-small">Pick one, or leave it for later.</p> : null}>
            <Chips label="Sales cycle" all={RN_SALES_CYCLES} on={v.salesCycle} words={cycleWords} onTap={(x) => set({ salesCycle: flip(v.salesCycle, x) })} />
          </Field>
        </>
      ) : null}
      <Field
        h="Usually hired before you"
        k="before"
        found={found}
        note={
          <p className={`m-small${beforeFull ? " as-full" : ""}`} role={beforeFull ? "status" : undefined}>
            {beforeFull ? `Pick up to ${BEFORE_MAX}. Take one off to add another.` : `Pick up to ${BEFORE_MAX}.`}
          </p>
        }
      >
        <div className="m-chips" role="group" aria-label="Usually hired before you">
          {beforeAll.map((f) => (
            <button key={f} type="button" aria-pressed={v.before.includes(f)} className={`as-pick${v.before.includes(f) ? " on" : ""}`} onClick={() => tapBefore(f)}>
              {v.before.includes(f) ? <Ic n="check" /> : null}
              {f}
            </button>
          ))}
          <button type="button" aria-pressed={!v.before.length} className={`as-pick${!v.before.length ? " on" : ""}`} onClick={() => (setBeforeFull(false), set({ before: [] }))}>
            Not sure
          </button>
        </div>
      </Field>
    </div>
  );
}

/** The buttons under C3: Looks right saves (the parent's onLooksRight), Paste again goes back to the paste field. */
export function CheckFoot({ onLooksRight, onPasteAgain, busy, can }: { onLooksRight: () => void; onPasteAgain: () => void; busy: string | null; can: boolean }) {
  return (
    <div className="as-foot as-stick">
      <button type="button" className="as-manual" onClick={onPasteAgain} disabled={!!busy}>
        Paste again
      </button>
      <button type="button" className="m-btn m-btn-primary" onClick={onLooksRight} disabled={!!busy || !can} aria-busy={!!busy}>
        {busy ?? "Looks right"}
      </button>
    </div>
  );
}
