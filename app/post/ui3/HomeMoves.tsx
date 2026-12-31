"use client";

/**
 * Home's smaller pieces (app/post/ui3/Home.tsx draws them; who to target, the targets, follow up and the pipeline are the
 * daily loop's, HomeLoop.tsx):
 *
 *   DealMoves   At most three next moves on open deals, from the member's own proposal and contract
 *               events (lib/dealMoves.ts). A follow-up opens the drafted follow-up: nothing is sent
 *               without the member's tap.
 *   FreeToday   Free only: what is open to them today from their own numbers, what the trial (or Pro)
 *               opens, one button. Hidden for the rest of the day when they close it (this browser).
 *   Firsts      A small one-time moment for the member's first note sent, first reply and first win
 *               (lib/milestones.ts), from their own pipeline. Recorded once shown.
 */
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import onDemand from "../onDemand";
import type { Me } from "@/lib/tableTypes";
import { FEATURE_NAME } from "@/lib/radar/types";
import { LATE_MOVES_MAX, dealMoves, type DealMove } from "@/lib/dealMoves";
import type { PipelineRec, PipelineView } from "@/lib/pipeline";
import { nextOf } from "../pipeline/model";
import { setDealFocus, setPipelineFilter } from "./dealFocus";
import { useToast } from "../../ui/shared";
import { trySave } from "../../ui/tryAgain";
import { pipelineAct, undoAll } from "../pipelineStore";
import { openPlans } from "../Billing";
import { freeToday } from "../display";
import { Num } from "../../ui/Num";
import { openItem } from "../Activity";
import { openContract } from "../contracts/open";
import { useApp } from "../shell/pages";
import { Ic } from "./icons";
import { CoLogo } from "./parts";
import { lateDays, lateHeadline, lateReviewLabel, lateRows } from "./homeMovesModel";
import { CoLink } from "../CoLink";

/**
 * True the first time `where` shows in this browser session while `on` holds, and for the rest of that view; false on any
 * later view (ProOffer.tsx firstView's session key). An upgrade line shows at most once a session (CLAUDE.md upgrade moments).
 */
export function useOncePerSession(where: string, on: boolean): boolean {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!on || show) return;
    const key = `tp_pro_view_${where}`;
    try {
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, "1");
    } catch {
      /* blocked storage: show it on this view only */
    }
    setShow(true);
  }, [where, on, show]);
  return show;
}

const FollowUpSheet = onDemand((loading) => dynamic(() => import("../FollowUpSheet").then((m) => m.FollowUpSheet), { ssr: false, loading }));

/* ---------- next moves on open deals ---------- */

export function useDealMoves(pipe: PipelineView | null): DealMove[] {
  return useMemo(() => (pipe ? dealMoves(pipe.entries) : []), [pipe]);
}

export function DealMoves({ moves, pipe }: { moves: DealMove[]; pipe: PipelineView | null }) {
  const c = useApp();
  const [open, setOpen] = useState<DealMove | null>(null);
  if (!moves.length || !pipe) return null;
  const go = (d: DealMove) => {
    const e = pipe.entries.find((x) => x.id === d.id);
    if (!e) return;
    if (d.act === "followup") return setOpen(d);
    if (d.act === "paper" && e.paper) return e.paper.kind === "contract" ? openContract(c, e.paper.id) : openItem(c, { pr: e.paper.id });
    c.openPage("pipeline");
  };
  const rec = open ? pipe.entries.find((x) => x.id === open.id) ?? null : null;
  return (
    <section className="m-panel h-deals" aria-labelledby="h-deals">
      <div className="m-panel-h">
        <h2 className="m-h3" id="h-deals">
          Next moves on your deals
        </h2>
        <span className="m-small">{moves.length === 1 ? "1 move" : `${moves.length} moves`}</span>
      </div>
      <ul className="moves">
        {moves.map((d) => {
          const i = c.byId.get(d.company);
          return (
            <li key={d.id}>
              {i ? (
                <CoLink id={i.c.id} label={i.c.hidden ? "Open this company" : `Open ${i.c.name}`}>
                  <CoLogo i={i} s={40} />
                </CoLink>
              ) : (
                <span className={`hd-ic${d.act === "paper" ? " pine" : ""}`}><Ic n={d.act === "followup" ? "send" : "doc"} /></span>
              )}
              <div>
                <b>{d.title}</b>
                <small>{d.line}</small>
              </div>
              <button type="button" className={`m-btn ${d.kind === "countersign" || d.kind === "opened" ? "m-btn-primary" : "m-btn-secondary"} m-btn-sm`} onClick={() => go(d)}>
                {d.label}
              </button>
            </li>
          );
        })}
      </ul>
      {open && rec ? <FollowUpSheet f={pipe.due.find((x) => x.id === rec.id) ?? null} rec={{ ...rec, stage: "proposal" }} paper={rec.paper?.kind ?? "proposal"} me={c.me} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}

/* ---------- late moves on deals ---------- */

/**
 * Every late next move on an open deal, in one card at the top of Home (audit d1; QA retest Dec 17, 2026: Home showed one
 * of three while saying nothing was due). The headline counts them all, the same count as Pipeline (lateDeals). Rows name
 * each company and how late, most days late first, then the deal worth the most; past LATE_MOVES_MAX the rest read
 * "and N more". A row's company opens that deal's follow-up. Each row is answered right here (owner, Dec 16, 2026): "Did
 * they reply?" takes They replied (the deal moves to Replied), Not yet (the follow-up moves SNOOZE_FOLLOW_UP_DAYS out) or
 * Hide this; any other late move takes Done or Hide this. Hide this, and Clear all on the whole card, are kept on the server
 * per deal and move (pipeline.hideLate): a new next move shows again. Undo puts them back. Review all opens Pipeline
 * filtered to Late.
 */
export function LateMoves({ late, total = late.length, today, pipe }: { late: readonly PipelineRec[]; /** Every late deal, the ones hidden here too: Pipeline's late count (isLate). */ total?: number; today: string; pipe: PipelineView | null }) {
  const c = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  if (!late.length) return null;
  // The headline says every late follow-up, the count Pipeline's cards show; the rows hidden here read "and N more".
  const { shown } = lateRows(late, LATE_MOVES_MAX);
  const all = Math.max(total, late.length);
  const more = all - shown.length;
  const run = async (key: string, a: Parameters<typeof pipelineAct>[0], undo?: string[]) => {
    if (busy) return;
    setBusy(key);
    const r = await pipelineAct(a);
    setBusy(null);
    toast(r.message, !r.ok, r.ok && undo ? { action: { label: "Undo", onClick: () => void trySave(toast, () => pipelineAct({ type: "pipeline.hideLate", ids: undo, undo: true })) } } : r.ok && r.tap ? undoAll(toast, [r.tap]) : undefined);
  };
  // A row opens that deal's follow-up: the drafted note when one is due, else the deal on Pipeline.
  const followUp = (r: PipelineRec) => (pipe?.due.some((x) => x.id === r.id) ? setOpen(r.id) : (setDealFocus(r.id), c.openPage("pipeline")));
  const rec = open ? late.find((x) => x.id === open) ?? null : null;
  return (
    <section className="m-panel m-tabbed h-deals h-late" aria-labelledby="h-late" data-late-moves data-late-count={all}>
      <p className="m-eyebrow tab">Late</p>
      <h2 className="m-h3" id="h-late">
        {lateHeadline(all)}
      </h2>
      <ul className="moves">
        {shown.map((r) => {
          const n = nextOf(r, today);
          const i = c.byId.get(r.company);
          const off = busy !== null;
          const name = r.name ?? "This company";
          return (
            <li key={r.id} data-late={n.late} data-late-row={r.id}>
              {i ? (
                <CoLink id={i.c.id} label={i.c.hidden ? "Open this company" : `Open ${i.c.name}`}>
                  <CoLogo i={i} s={40} />
                </CoLink>
              ) : (
                <span className="hd-ic"><Ic n="send" /></span>
              )}
              <div>
                <button type="button" className="hl-row" data-late-open={r.id} aria-label={`Open the follow-up for ${name}, ${lateDays(n.late)}`} onClick={() => followUp(r)}>
                  <b>{name}</b> <span className="hl-days">{lateDays(n.late)}</span>
                </button>
                <small>{n.title}</small>
                <div className="hl-acts" role="group" aria-label={`${n.title}: ${name}`}>
                  {r.ask ? (
                    <>
                      <button type="button" className="m-btn m-btn-primary m-btn-sm" data-late-act="replied" disabled={off} onClick={() => void run(r.id, { type: "pipeline.move", id: r.id, stage: "replied", from: r.stage })}>
                        They replied
                      </button>
                      <button type="button" className="m-btn m-btn-secondary m-btn-sm" data-late-act="notyet" disabled={off} onClick={() => void run(r.id, { type: "pipeline.snooze", id: r.id })}>
                        Not yet
                      </button>
                    </>
                  ) : (
                    <button type="button" className="m-btn m-btn-primary m-btn-sm" data-late-act="done" disabled={off} onClick={() => void run(r.id, { type: "pipeline.done", id: r.id })}>
                      Done
                    </button>
                  )}
                  <button type="button" className="m-btn m-btn-secondary m-btn-sm" data-late-act="hide" disabled={off} onClick={() => void run(r.id, { type: "pipeline.hideLate", ids: [r.id] }, [r.id])}>
                    Hide this
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {more > 0 ? (
        <p className="hl-more" data-late-more={more}>
          and {more} more
        </p>
      ) : null}
      <div className="hl-foot">
        <button type="button" className="m-btn m-btn-secondary m-btn-sm" data-late-act="review" onClick={() => (setPipelineFilter("late"), c.openPage("pipeline"))}>
          {lateReviewLabel(all)}
        </button>
        <button type="button" className="hl-open" data-late-act="clear" disabled={busy !== null} onClick={() => void run("all", { type: "pipeline.hideLate", ids: late.map((r) => r.id) }, late.map((r) => r.id))}>
          Clear all
        </button>
      </div>
      {rec ? <FollowUpSheet f={pipe?.due.find((x) => x.id === rec.id) ?? null} rec={rec} me={c.me} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}

/* ---------- Free's day ---------- */

const FREE_OFF_KEY = "rn_free_day_off";
const today = () => new Date().toISOString().slice(0, 10);

export function FreeToday({ me }: { me: Me }) {
  const w = freeToday(me, FEATURE_NAME);
  // Closed for today in this browser; it comes back tomorrow (UTC, the day Free's counts reset).
  const [off, setOff] = useState(true);
  useEffect(() => {
    try {
      setOff(localStorage.getItem(FREE_OFF_KEY) === today());
    } catch {
      setOff(false);
    }
  }, []);
  if (!w || off) return null;
  const close = () => {
    setOff(true);
    try {
      localStorage.setItem(FREE_OFF_KEY, today());
    } catch {
      /* the banner stays closed for this visit */
    }
  };
  return (
    <section className="m-panel m-tabbed h-freeplan h-freeday" aria-labelledby="h-freeday">
      <div className="m-panel-b">
        <p className="m-eyebrow tab">You&apos;re on Free</p>
        <h2 className="m-h3" id="h-freeday">
          Open to you today
        </h2>
        {/* Bite-sized (owner, Dec 12, 2026): a big number and two or three words each, the full sentence in the title. */}
        <ul className="hfd-tiles" aria-label="Open to you today">
          {w.tiles.map((t) => (
            <li key={t.key} data-tile={t.key} title={t.tip}>
              <Num n={t.n} className="hfd-n" />
              <span className="hfd-l">{t.label}</span>
            </li>
          ))}
        </ul>
        <p className="hfd-buys">{w.buys}</p>
        <div className="hfd-acts">
          <button type="button" className="m-btn m-btn-primary" onClick={() => openPlans(w.plans)} title={w.tip}>
            {w.button}
          </button>
          <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={close} aria-label="Hide this for today">
            Hide for today
          </button>
        </div>
      </div>
    </section>
  );
}

/* ---------- a first's moment ---------- */

/** The moment's words; `co` is null while the company is locked for the member (never named then). */
const FIRST_WORDS: Record<"sent" | "replied" | "won", { title: (co: string | null) => string; line: string }> = {
  sent: { title: (co) => (co ? `Your first note is out, to ${co}.` : "Your first note is out."), line: "Merlin tells you when to follow up." },
  replied: { title: (co) => (co ? `Your first reply, from ${co}.` : "Your first reply."), line: "Book the conversation while it's fresh." },
  won: { title: (co) => (co ? `Your first win: ${co}.` : "Your first win."), line: "It's in your pipeline under Won." },
};

/** The new Home (RN_HOME4). */
const FIRST_SAID: Record<"sent" | "replied" | "won", (co: string | null) => string> = {
  sent: (co) => (co ? `You sent your first note to ${co}.` : "You sent your first note."),
  replied: (co) => (co ? `${co} sent your first reply.` : "You got your first reply."),
  won: (co) => (co ? `${co} is your first win.` : "You won your first client."),
};

/** The milestone Home marks now: the member's Me.milestone, kept on screen until closed (the server clears it once recorded). */
export function Firsts({ me, pipe, wait = false, home4 = false }: { home4?: boolean; me: Me; pipe: PipelineView | null; /** Something above says it now, or may: it waits, unseen. */ wait?: boolean }) {
  const c = useApp();
  const [shown, setShown] = useState<NonNullable<Me["milestone"]> | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const ms = me.milestone ?? null;
  useEffect(() => {
    if (wait || !ms || closed === ms.kind) return;
    setShown((cur) => (cur && cur.kind === ms.kind ? cur : ms));
    // Shown once: recorded at once, so it never shows again (it stays here until closed).
    void c.act({ type: "milestoneSeen", kind: ms.kind }, { quiet: true, silentError: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ms?.kind, ms?.at, wait]);
  if (wait || !shown || closed === shown.kind) return null;
  const co = pipe?.entries.find((e) => e.company === shown.company)?.name ?? (c.byId.get(shown.company)?.c.hidden ? null : c.byId.get(shown.company)?.c.name) ?? null;
  const words = FIRST_WORDS[shown.kind];
  return (
    <section className="m-panel h-firsts" role="status" aria-label="A first for you">
      <span className="hfs-ic" aria-hidden="true">
        <Ic n="sparkle" size={22} />
      </span>
      <div>
        <b>{home4 ? FIRST_SAID[shown.kind](co) : words.title(co)}</b>
        <span className="m-sub">{words.line}</span>
      </div>
      <div className="hfs-acts">
        <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => c.openPage("pipeline")}>
          Open your pipeline
        </button>
        <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => setClosed(shown.kind)} aria-label="Close">
          <Ic n="x" />
        </button>
      </div>
    </section>
  );
}
