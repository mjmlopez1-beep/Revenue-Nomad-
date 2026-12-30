"use client";

/**
 * How long work runs, asked one way everywhere (owner, Dec 29, 2026): the usual lengths as buttons, and "Other" for any whole
 * number of months from 1. On a proposal (the Pipeline's own sheet), on an agreement (Money's form), and in a row of deals (Money's
 * set-up, where every length is in one short list). What is said is text: "4", ONGOING, or "" for nothing yet, so a "0" that
 * was typed is still there to be asked about.
 */
import { useId, useState } from "react";
import { MORE_LIMITS } from "@/lib/dealMore";
import "./length.css";

export const ONGOING = "on";
export const LENGTHS_MOST = MORE_LIMITS.months;
/** "1 month", "4 months". */
export const monthsText = (n: number) => (n === 1 ? "1 month" : `${n} months`);
/** The months in what was said: 0 for ongoing. Null: nothing yet, or no number of months work can run for. */
export const monthsOf = (v: string): number | null => (v === ONGOING ? 0 : /^\d{1,2}$/.test(v) && Number(v) >= 1 && Number(v) <= LENGTHS_MOST ? Number(v) : null);
export const lengthOf = (months: number | null | undefined, ongoing: boolean): string => (months ? String(months) : ongoing ? ONGOING : "");
export const LENGTH_SAY = `Enter 1 to ${LENGTHS_MOST} months.`;

export function Length({ value, set, label, quick = [3, 6, 12], ongoing, look, off }: { value: string; set: (v: string) => void; /** What is asked, read out. */ label: string; quick?: number[]; /** It can run with no end: what that button says. */ ongoing?: string; look: "sheet" | "form"; /** Exact dates were picked: no button is on. */ off?: boolean }) {
  const id = useId();
  const n = monthsOf(value);
  const to = (k: number) => (setOther(true), set(String(Math.min(LENGTHS_MOST, Math.max(1, k)))));
  // The box is for a length that is none of the buttons. "Other" opens it on what was picked, or empty.
  const usual = value === ONGOING || quick.some((k) => String(k) === value);
  const [other, setOther] = useState(false);
  const own = other || (!!value && !usual);
  const keys = [...quick.map((k) => ({ k: String(k), t: monthsText(k) })), ...(ongoing ? [{ k: ONGOING, t: ongoing }] : []), { k: "other", t: "Other" }];
  return (
    <div className="lp-len" data-length role="group" aria-label={label}>
      <div className={look === "sheet" ? "pn-choices" : `mo-ch mo-c${keys.length}`} data-cols={keys.length}>
        {keys.map((x) => (
          <button key={x.k} type="button" data-k={x.k} aria-pressed={!off && (x.k === "other" ? own : !own && value === x.k)} onClick={() => (x.k === "other" ? setOther(true) : (setOther(false), set(x.k)))}>
            {x.t}
          </button>
        ))}
      </div>
      {own && (
        <div className="ln-step">
          <button type="button" aria-label="One month less" disabled={n === 1} onClick={() => to((n ?? 2) - 1)}>
            −
          </button>
          <span>
            <input id={id} inputMode="numeric" autoComplete="off" aria-label={`${label} Months`} maxLength={2} placeholder="4" value={value === ONGOING ? "" : value} onChange={(e) => (setOther(true), set(e.target.value.replace(/\D/g, "")))} />
            <label htmlFor={id}>{n === 1 ? "month" : "months"}</label>
          </span>
          <button type="button" aria-label="One month more" disabled={n === LENGTHS_MOST} onClick={() => to((n ?? 0) + 1)}>
            +
          </button>
        </div>
      )}
    </div>
  );
}
/** The same answers for a list in a row of a table. */
export const LENGTH_LIST: { k: string; t: string }[] = [{ k: ONGOING, t: "Ongoing" }, ...Array.from({ length: LENGTHS_MOST }, (_, i) => ({ k: String(i + 1), t: monthsText(i + 1) }))];
