"use client";

/**
 * "Who hires a fractional in your function?" on the live landing page (SkinLanding): one
 * button per function (every function, never a sample), and the answer in place: counts and a few
 * companies described by their free facts (industry, size, revenue, region, the functions they hired
 * fractionals for, how many open roles), never named and never a person (GET /api/preview,
 * lib/preview.ts describedPreview). The visitor sees real output before giving an email.
 *
 * It never slows the page: nothing is asked of the server until the section comes near the screen,
 * and if the answer can't be had the section stays out of the page. The picked function is kept in
 * localStorage (tp_try_fn) so set-up starts with it, as the older Finder did.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { FUNCTIONS } from "@/lib/tableFields";
import { seatNoun } from "../explore";
import "./preview.css";

/** Read by app/onboard (Classic.tsx, Setup.tsx). */
const TRY_FN_KEY = "tp_try_fn";
/** Every function a visitor can pick until the answer brings the server's own list. */
const ALL_FUNCTIONS = FUNCTIONS.filter((f) => f !== "Other");
const FIRST_FN = "Sales";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmt = (n: number) => n.toLocaleString("en-US");

/** What GET /api/preview sends (lib/preview.ts DescribedAnswer). */
interface Row {
  key: string;
  kind: "open" | "hired";
  industry: string | null;
  employees: string | null;
  revenue: string | null;
  region: string | null;
  hired: string[];
  openRoles: number;
  when: string | null;
}
interface Answer {
  fn: string;
  counts: { all: number; hiring: number; hired: number };
  total: number;
  rows: Row[];
  functions: string[];
}

/** "Posted 3 days ago". */
function postedAgo(day: string | null): string {
  if (!day) return "Open now";
  const days = Math.max(0, Math.round((Date.now() - Date.parse(`${day.slice(0, 10)}T12:00:00Z`)) / 86_400_000));
  if (days === 0) return "Posted today";
  if (days === 1) return "Posted yesterday";
  if (days < 14) return `Posted ${days} days ago`;
  if (days < 60) return `Posted ${Math.round(days / 7)} weeks ago`;
  return `Posted ${Math.round(days / 30)} months ago`;
}
const monthWords = (m: string | null) => {
  const [y, mo] = (m ?? "").split("-").map(Number);
  return y && mo ? `${MONTHS[mo - 1]} ${y}` : null;
};
const andList = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs[0] ?? "");

/** "A SaaS company in Texas". */
export const describedHead = (r: Pick<Row, "industry" | "region">) => `${/^[AEIOU]/i.test(r.industry ?? "") ? "An" : "A"} ${r.industry ?? "growing"} company${r.region ? ` in ${r.region}` : ""}`;
/** "Hiring a fractional CMO · Posted 3 days ago", or "Fractional CMO seat since Mar 2025". */
export const describedWhat = (r: Pick<Row, "kind" | "when">, fn: string) =>
  r.kind === "open" ? `Hiring a fractional ${seatNoun(fn)} · ${postedAgo(r.when)}` : `Fractional ${seatNoun(fn)} seat${monthWords(r.when) ? ` since ${monthWords(r.when)}` : " on file"}`;

function readFn(): string | null {
  try {
    const f = localStorage.getItem(TRY_FN_KEY);
    return f && ALL_FUNCTIONS.includes(f) ? f : null;
  } catch {
    return null;
  }
}

export default function LandingPreview({ onJoin, cta = "Find your way in" }: { onJoin: () => void; /** An invite's own button, as the rest of the page says it. */ cta?: string }) {
  const box = useRef<HTMLElement>(null);
  const ctl = useRef<AbortController | null>(null);
  const [near, setNear] = useState(false);
  const [fn, setFn] = useState(FIRST_FN);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);

  // Ask nothing of the server until the section comes near the screen.
  useEffect(() => {
    const saved = readFn();
    if (saved) setFn(saved);
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return setNear(true);
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && (setNear(true), io.disconnect()), { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const load = useCallback((f: string) => {
    ctl.current?.abort();
    const c = new AbortController();
    ctl.current = c;
    setBusy(true);
    fetch(`/api/preview?fn=${encodeURIComponent(f)}`, { signal: c.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((a: Answer) => {
        if (c.signal.aborted || !a?.counts) return;
        setAnswer(a);
        setBusy(false);
      })
      .catch(() => {
        if (c.signal.aborted) return;
        setBusy(false);
        // Nothing to show: the first answer failed, so the section leaves the page (a later one keeps the last answer).
        setAnswer((prev) => {
          if (!prev) setGone(true);
          return prev;
        });
      });
  }, []);
  useEffect(() => {
    if (near) load(fn);
  }, [near, fn, load]);
  useEffect(() => () => ctl.current?.abort(), []);

  const pick = (f: string) => {
    setFn(f);
    try {
      localStorage.setItem(TRY_FN_KEY, f);
    } catch {
      /* storage blocked: set-up asks again */
    }
  };

  if (gone) return null;
  const functions = answer?.functions ?? ALL_FUNCTIONS;
  const mine = answer && answer.fn === fn ? answer : null;
  const noun = seatNoun(fn);
  const more = mine ? Math.max(0, mine.counts.all - mine.rows.length) : 0;

  return (
    <section className="mk-light mk-pv" id="preview" ref={box} aria-labelledby="pv-h">
      <div className="mk-wrap">
        <p className="mk-label">Live data</p>
        <h2 className="mk-h1" id="pv-h">
          Who hires a fractional in your function?
        </h2>
        <p className="mk-pv-pick" id="pv-pick">
          Your function
        </p>
        <div className="mk-pv-fns" role="group" aria-labelledby="pv-pick">
          {functions.map((f) => (
            <button key={f} type="button" className={`mk-pv-fn${f === fn ? " is-on" : ""}`} aria-pressed={f === fn} onClick={() => pick(f)}>
              {f}
            </button>
          ))}
        </div>

        <div className="mk-pv-res" aria-live="polite" aria-busy={busy || !mine}>
          {!mine ? (
            <ul className="mk-pv-rows" aria-hidden>
              {Array.from({ length: 3 }, (_, k) => (
                <li key={k} className="mk-pv-row mk-pv-skel" />
              ))}
            </ul>
          ) : mine.counts.all === 0 ? (
            <p className="mk-pv-line">Merlin has no {fn} seats on file yet. Join and add the ones you held.</p>
          ) : (
            <>
              <p className="mk-pv-line num" data-pv-line>
                <b>{fmt(mine.counts.all)}</b> {mine.counts.all === 1 ? "company has" : "companies have"} a fractional {noun} seat or role on file.{" "}
                {mine.counts.hiring > 0 ? (
                  <>
                    <b>{fmt(mine.counts.hiring)}</b> {mine.counts.hiring === 1 ? "is" : "are"} hiring now.
                  </>
                ) : null}
              </p>
              <ul className="mk-pv-rows">
                {mine.rows.map((r) => (
                  <li key={r.key} className="mk-pv-row" data-pv-row>
                    <span className="mk-pv-lock" aria-hidden>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                        <rect x="5" y="11" width="14" height="10" rx="2" />
                        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                      </svg>
                    </span>
                    <span className="mk-pv-text">
                      <b className="mk-pv-head">{describedHead(r)}</b>
                      <span className="mk-pv-what num">{describedWhat(r, fn)}</span>
                      <span className="mk-pv-facts num">
                        {[r.employees ? `${r.employees} people` : null, r.revenue].filter(Boolean).map((x) => (
                          <span key={x}>{x}</span>
                        ))}
                        {r.hired.length ? <span>Hired fractional {andList(r.hired)}</span> : null}
                        {r.openRoles > 0 ? <span>{r.openRoles === 1 ? "1 open role" : `${fmt(r.openRoles)} open roles`}</span> : null}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mk-small mk-pv-note">Each company&apos;s name shows once you join.</p>
            </>
          )}
          <div className="mk-pv-foot">
            {more > 0 ? <p className="mk-pv-more num">{fmt(more)} more on Merlin.</p> : null}
            <button type="button" className="mk-btn mk-btn-primary" onClick={onJoin}>
              {cta}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
