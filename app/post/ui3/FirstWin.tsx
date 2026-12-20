"use client";

/**
 * First win on screen (PMF F1, lib/firstWin.ts, lib/firstWinView.ts): the payoff at the end of set-up, at the top of Home
 * until the member has opened their three best, and again whenever a new source is connected.
 *
 *   Working     "Merlin is reading your network", the rows filling in as their counts land
 *   Found some  how many openings sit in the network they already have, the rows over zero, Show my 3 best
 *   Fewer       the ones found, and the one step most likely to add more, with its payoff said first
 *   None        no count: "Merlin needs one more thing" and the single best next step
 *   No network  companies that fit, from the function and ideal client only, with the connect step as the main button
 *
 * Show my 3 best opens the three highest-ranked companies with their opportunity evidence (lib/opportunity.ts, Opp.tsx).
 * Free: the first time opens them in full, once; a locked company is otherwise described by its free facts, never named.
 * Every number is a count of real companies (the server sends each row's list to an admin: firstWin.trace).
 */
import { useEffect, useRef, useState } from "react";
import { FW_HOW, FW_SHOW, FW_TAB, FW_WORKING, type FwRowKey } from "@/lib/firstWin";
import type { FirstWinWire, FwBest } from "@/lib/firstWinView";
import { useApp } from "../shell/pages";
import { HowThis } from "../HowThis";
import { Evidence, OppStrip } from "./Opp";
import { Ic } from "./icons";
import "./firstWin.css";

/** The chip each row gives a company among the three best. */
export const FW_CHIP: Record<FwRowKey, string> = {
  hired: "Hired before",
  need: "Live need",
  know: "You know someone",
  decide: "You know who decides",
  peers: "Through a fractional",
};

const n = (x: number) => x.toLocaleString("en-US");
/** "Show my 3 best", or as many as were found. */
export const showLabel = (k: number) => (k >= 3 ? FW_SHOW : k === 2 ? "Show my 2 best" : "Show my best one");

async function call(init?: RequestInit): Promise<FirstWinWire | null> {
  const r = await fetch("/api/firstwin", { cache: "no-store", ...init });
  if (!r.ok) return null;
  const j = (await r.json().catch(() => null)) as {
    firstWin?: FirstWinWire;
  } | null;
  return j?.firstWin ?? null;
}

export function FirstWinCard() {
  const c = useApp();
  const me = c.me;
  const st = me.started;
  // A new source (Google, a file) reads the reveal again.
  const sig = `${st?.google ? 1 : 0}${st?.linkedin ? 1 : 0}${st?.network ? 1 : 0}|${me.function ?? ""}`;
  const [fw, setFw] = useState<FirstWinWire | null>(null);
  const [failed, setFailed] = useState(false);
  const [landed, setLanded] = useState(0);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [openFailed, setOpenFailed] = useState(false);
  const request = useRef<AbortController | null>(null);
  const [ev, setEv] = useState<string | null>(null);
  const bestRef = useRef<HTMLOListElement | null>(null);

  useEffect(() => {
    let gone = false;
    setFailed(false);
    setBusy(false);
    setOpenFailed(false);
    setOpen(false);
    setFw(null);
    setEv(null);
    void call()
      .then((x) => {
        if (gone) return;
        if (!x) return setFailed(true);
        setFw(x);
      })
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
      request.current?.abort();
      request.current = null;
    };
  }, [sig]);

  // The rows fill in one by one as their counts land.
  const rowsN = fw?.rows.length ?? 0;
  // Only new counts fill in again: opening the three best keeps the rows as they are.
  const rowsSig = fw ? fw.rows.map((r) => `${r.key}${r.n}`).join(",") : "";
  useEffect(() => {
    if (!rowsSig) return;
    setLanded(0);
    const t = setInterval(() => setLanded((k) => (k >= rowsN ? (clearInterval(t), k) : k + 1)), 180);
    return () => clearInterval(t);
  }, [rowsSig, rowsN]);

  if (failed) return null;
  if (fw && !fw.show && !open) return null;

  const showBest = () => {
    if (!fw || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setOpenFailed(false);
    setBusy(true);
    const timeout = setTimeout(() => controller.abort(), 15000);
    void call({
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ op: "open" }),
      signal: controller.signal,
    })
      .then((x) => {
        if (request.current !== controller) return;
        if (!x?.best?.length) return setOpenFailed(true);
        setFw(x);
        setOpen(true);
        // Refresh balances and unlocked names only after the server confirms the reveal.
        if (x.best.some((b) => b.open)) void Promise.resolve().then(() => c.refresh?.()).catch(() => {});
        setTimeout(() => bestRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
      })
      .catch(() => {
        if (request.current === controller) setOpenFailed(true);
      })
      .finally(() => {
        clearTimeout(timeout);
        if (request.current === controller) {
          request.current = null;
          setBusy(false);
        }
      });
  };
  const runStep = () => {
    const k = fw?.step?.key;
    if (!k) return;
    if (k === "fn" || k === "icp") return c.start.run("icp");
    if (k === "linkedin" || k === "google") return c.start.runJourney("network");
    if (k === "seats") return c.start.runJourney("enrich");
    if (k === "invite") return c.start.runJourney("invite");
  };

  if (!fw)
    return (
      <section className="m-panel m-tabbed fw" aria-labelledby="fw-h" aria-busy="true" data-first-win="working">
        <p className="m-eyebrow tab forest">{FW_TAB}</p>
        <h2 className="m-h2 fw-h" id="fw-h">
          {FW_WORKING}
          <span className="fw-dots" aria-hidden>
            <i />
            <i />
            <i />
          </span>
        </h2>
        <ul className="fw-rows" aria-hidden>
          {[0, 1, 2].map((k) => (
            <li key={k} className="fw-row fw-wait">
              <span className="fw-n">·</span>
              <span className="fw-bar" />
            </li>
          ))}
        </ul>
      </section>
    );

  const k = fw.best.length;
  const stepMain = fw.state === "none" || fw.state === "fit";
  const stepBtn = fw.step ? (
    <button type="button" className={`m-btn ${stepMain ? "m-btn-primary" : "m-btn-secondary"}`} onClick={runStep} data-fw-step={fw.step.key}>
      {fw.step.go}
      <Ic n="arrow" />
    </button>
  ) : null;
  const bestBtn =
    k > 0 && !open ? (
      <button
        type="button"
        className={`m-btn ${stepMain ? "m-btn-secondary" : "m-btn-primary"}`}
        onClick={showBest}
        disabled={busy}
        aria-busy={busy || undefined}
        data-fw-show
      >
        {busy ? "Opening matches…" : openFailed ? "Try again" : showLabel(k)}
        <Ic n="arrow" />
      </button>
    ) : null;
  const line = fw.state === "few" ? (fw.step?.payoff ?? null) : fw.line;

  return (
    <section className="m-panel m-tabbed fw" aria-labelledby="fw-h" data-first-win={fw.state} data-fw-headline={fw.headline} data-fw-ms={fw.ms}>
      <p className="m-eyebrow tab forest">{fw.fresh ? "Your network grew" : FW_TAB}</p>
      {/* One sentence: its count drawn big, said once. */}
      <h2 className="m-h2 fw-h fw-top" id="fw-h">
        {fw.state !== "none" && fw.head.startsWith(n(fw.headline)) ? (
          <>
            <span className="fw-big">{n(fw.headline)}</span> <span>{fw.head.slice(n(fw.headline).length).trim()}</span>
          </>
        ) : (
          fw.head
        )}
      </h2>
      {line ? <p className="m-sub fw-line">{line}</p> : null}
      {fw.rows.length ? (
        <ul className="fw-rows">
          {fw.rows.map((r, i) => (
            <li key={r.key} className={`fw-row${i < landed ? " in" : ""}`} data-fw-row={r.key} data-fw-n={r.n}>
              <span className="fw-n">{n(r.n)}</span>
              <span className="fw-t">{r.text.replace(/^[\d,]+ /, "")}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {stepBtn || bestBtn ? (
        <div className="nm-acts fw-acts">
          {stepMain ? (
            <>
              {stepBtn}
              {bestBtn}
            </>
          ) : (
            <>
              {bestBtn}
              {fw.state === "few" ? stepBtn : null}
            </>
          )}
        </div>
      ) : null}
      <span role="status" className="sr-only">{busy ? "Opening your matches" : ""}</span>
      {openFailed && <p role="alert">We couldn’t load your matches. Try again.</p>}
      <HowThis>
        {FW_HOW}
        {fw.freeOnce === "left" ? " On Free, your three best open in full once, with no credit." : ""}
      </HowThis>
      {open && k ? (
        <ol className="fw-best" ref={bestRef} aria-label="Your best companies" data-fw-best={k}>
          {fw.best.map((b, i) => (
            <BestRow key={b.id} b={b} rank={i + 1} ev={ev === b.id} onEv={() => setEv((x) => (x === b.id ? null : b.id))} onOpen={() => c.openCompany(b.id)} />
          ))}
        </ol>
      ) : null}
    </section>
  );
}

function BestRow({ b, rank, ev, onEv, onOpen }: { b: FwBest; rank: number; ev: boolean; onEv: () => void; onOpen: () => void }) {
  const who = b.name ?? "This company";
  return (
    <li className="fw-co" data-fw-co={b.open ? "open" : "locked"}>
      <div className="fw-co-h">
        <span className="fw-rank" aria-hidden>
          {rank}
        </span>
        <span className={`fw-logo${b.open ? "" : " locked"}`} aria-hidden>
          {b.open ? initials(b.name ?? "") : <Ic n="lock" />}
        </span>
        <div className="fw-co-t">
          <b>{b.open ? b.name : "A locked company"}</b>
          <small>{b.about}</small>
        </div>
      </div>
      <div className="fw-chips">
        {b.rows.map((r) => (
          <span key={r} className="m-chip sm forest">
            {FW_CHIP[r]}
          </span>
        ))}
      </div>
      <OppStrip opp={b.opp} onOpen={onEv} />
      <div className="nm-acts">
        <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={onOpen} aria-label={b.open ? `Open ${b.name}` : "Open this company"}>
          Open company
          <Ic n="arrow" />
        </button>
        <button type="button" className="m-btn m-btn-ghost m-btn-sm" aria-expanded={ev} onClick={onEv}>
          {ev ? "Hide the evidence" : "See the evidence"}
        </button>
      </div>
      {ev ? <Evidence opp={b.opp} who={who} watching={false} onWatch={onOpen} onNext={b.open ? onOpen : null} locked={!b.open} /> : null}
    </li>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
