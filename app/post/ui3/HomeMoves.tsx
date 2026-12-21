"use client";

/**
 * Home's Phase 3 pieces (app/post/ui3/Home.tsx draws them):
 *
 *   FirstMove   Home leads with the single best company for this member, the minute onboarding ends:
 *               today's best move (lib/movesView.ts: the member's Crystal Ball, by their function and
 *               ideal client, ways in first), with its note already drafted where Merlin can draft one,
 *               and one clear next tap. With no fitting company it says so and offers the one action
 *               that creates value (add a seat, set the ideal client, save a list with an alert).
 *   DealMoves   At most three next moves on open deals, from the member's own proposal and contract
 *               events (lib/dealMoves.ts). A follow-up opens the drafted follow-up: nothing is sent
 *               without the member's tap.
 *   FreeToday   Free only: what is open to them today from their own numbers, what the trial (or Pro)
 *               opens, one button. Hidden for the rest of the day when they close it (this browser).
 *   Firsts      A small one-time moment for the member's first note sent, first reply and first win
 *               (lib/milestones.ts), from their own pipeline. Recorded once shown.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { Me } from "@/lib/tableTypes";
import { FEATURE_NAME } from "@/lib/radar/types";
import { moveSent, type Move, type MoveWire, type MovesWire } from "@/lib/moves";
import { noteFacts } from "@/lib/moveNote";
import { LATE_MOVES_MAX, dealMoves, type DealMove } from "@/lib/dealMoves";
import type { PipelineRec, PipelineView } from "@/lib/pipeline";
import { nextOf } from "../pipeline/model";
import { setDealFocus, setPipelineFilter } from "./dealFocus";
import { useToast } from "../../ui/shared";
import { useUi } from "../ui";
import { loadPipeline, pipelineAct } from "../pipelineStore";
import { openPlans } from "../Billing";
import { freeToday } from "../display";
import { Num } from "../../ui/Num";
import { CAPPED_SHORT } from "@/lib/priceWords";
import { rowOpensFree } from "../todayModel";
import { openItem } from "../Activity";
import { openContract } from "../contracts/open";
import { useApp } from "../shell/pages";
import type { CoInfo } from "../model";
import { Ic } from "./icons";
import { CoLogo } from "./parts";
import { coFacts, coTitle } from "./model";
import { emptyAction, lateDays, lateHeadline, lateReviewLabel, lateRows, leadMove, noEmailButton, noteReach, noteState, trialCapped } from "./homeMovesModel";
import { useEmailWays, useRecipientEmail } from "../recipient";
import { linkedinSearchLink } from "@/lib/moveNote";
import { firstOf } from "@/lib/partners";
import { cappedCount } from "@/lib/priceWords";
import { CoLink } from "../CoLink";
import type { Opportunity } from "@/lib/opportunity";
import { OppStrip } from "./Opp";
import { readOf } from "@/lib/read/theRead";
import { ReadPeek } from "./TheRead";

export { emptyAction, leadMove };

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

const NoteSheet = dynamic(() => import("../MoveNote").then((m) => m.NoteSheet), { ssr: false });
const FollowUpSheet = dynamic(() => import("../FollowUpSheet").then((m) => m.FollowUpSheet), { ssr: false });

/* ---------- the first move ---------- */

export interface HomeMove {
  m: Move;
  w: MoveWire;
  i: CoInfo;
}

/** Home's best move when today's moves failed to load (audit b5): an error, never "No company fits". */
export const MOVES_FAILED = "Your moves didn't load.";

export function FirstMove({ lead, loading, failed = null, first, done, onWire, wire, onClaude, talkN = 0, opp = null, onEvidence }: {
  /** The lead's evidence (lib/opportunity.ts): the five marks, "Strong on 4 of 5" and the weaker parts, under the why. */
  opp?: Opportunity | null;
  /** See the evidence: the company's page, at its evidence. */
  onEvidence?: (id: string) => void;
  lead: HomeMove | null;
  /** Today's moves failed to load: Try again (this function) instead of the empty card. */
  failed?: (() => void) | null;
  /** Home's "companies to talk to" (Companies' opportunities, useTargets): with some, the empty move never says none fits. */
  talkN?: number;
  /** The day's numbers aren't here yet. */
  loading: boolean;
  /** Nothing in their pipeline yet: "Your first move". */
  first: boolean;
  /** Today's moves are all done. */
  done: boolean;
  wire: MovesWire | null;
  onWire: (w: MovesWire) => void;
  onClaude: () => void;
}) {
  const c = useApp();
  const ui = useUi();
  const toast = useToast();
  const me = c.me;
  const [note, setNote] = useState(false);
  const [busy, setBusy] = useState(false);
  const used = useRef(false);
  const wireRef = useRef(wire);
  wireRef.current = wire;
  const fn = me.function && me.function !== "Other" && me.function !== "Executive" ? me.function : null;
  // Can the drafted note go to someone (QA audit FUNC-1)? The address on the record, else one the member's own files have for them.
  const nf = useMemo(() => (lead ? noteFacts(lead.m, lead.w.row, me) : null), [lead, me]);
  // "Your note is drafted" only when the drafter returns a body for this company and person (audit a2, b2).
  const ns = useMemo(() => noteState(nf, me), [nf, me]);
  // The read behind the move (lib/read/theRead.ts): the same four lines as the company page's card.
  const read = useMemo(() => (lead && !lead.m.hidden ? readOf({ c: lead.i.c, name: lead.m.name ?? null, fn, me: { proof: me.proof ?? null }, row: lead.w.row, now: Date.now() }) : null), [lead, fn, me]);
  const own = useRecipientEmail({
    given: nf?.to?.email ?? null,
    companyId: lead && !lead.m.hidden && nf?.to && !nf.to.email ? lead.m.id : null,
    name: nf?.to && !nf.to.email ? nf.to.name : null,
    personId: lead?.m.way.kind === "buyer" ? lead.m.way.personId : null,
  });
  // What the note's sheet offers when no email is on file (recipient.ts useEmailWays, the sheet reads the same): the button
  // says "Find Dana's email" only when the sheet can look for it.
  const ways = useEmailWays(lead?.m ?? null, nf?.to?.name ?? null);

  if (loading)
    return (
      <section className="m-panel m-tabbed h-first" aria-busy="true" aria-label="Your first move">
        <p className="m-eyebrow tab forest">{first ? "Your first move" : "Your best move today"}</p>
        <p className="m-sub">Finding the company that fits you best today.</p>
      </section>
    );

  if (!lead && failed)
    return (
      <section className="m-panel m-tabbed h-first empty" aria-labelledby="h-first" data-moves-failed>
        <p className="m-eyebrow tab">{first ? "Your first move" : "Your best move today"}</p>
        <h2 className="m-h3" id="h-first" role="alert">
          {MOVES_FAILED}
        </h2>
        <div className="nm-acts">
          <button type="button" className="m-btn m-btn-primary" onClick={failed}>
            Try again
          </button>
        </div>
      </section>
    );

  if (!lead) {
    if (done)
      return (
        <section className="m-panel m-tabbed h-first empty" aria-labelledby="h-first">
          <p className="m-eyebrow tab">Your best move today</p>
          <h2 className="m-h3" id="h-first">
            Your prospecting moves are done.
          </h2>
          <p className="m-sub">Tomorrow&apos;s arrive with the morning&apos;s {FEATURE_NAME}.</p>
        </section>
      );
    const a = emptyAction(c.start.hidden ? null : c.start.card.next);
    return (
      <section className="m-panel m-tabbed h-first empty" aria-labelledby="h-first">
        <p className="m-eyebrow tab">{first ? "Your first move" : "Your best move today"}</p>
        <h2 className="m-h3" id="h-first">
          {/* Owner audit 2026-12-11: never "no company fits" beside Home's own count of companies to talk to. */}
          {talkN > 0 ? `Nothing new at your ${talkN} ${talkN === 1 ? "company" : "companies"} to talk to today.` : `No company fits your ideal client${fn ? ` and ${fn}` : ""} today.`}
        </h2>
        {a ? (
          <>
            {a.line ? <p className="m-sub">{a.line}</p> : null}
            <div className="nm-acts">
              <button type="button" className="m-btn m-btn-primary" onClick={() => c.start.runJourney(a.key)}>
                {a.label}
                <Ic n="arrow" />
              </button>
            </div>
          </>
        ) : null}
      </section>
    );
  }

  const { m, w, i } = lead;
  const name = m.name ?? coTitle(i);
  const facts = i.c.hidden ? coFacts(i) : m.facts;
  const drafts = ns.drafted;
  // The note has nowhere to go yet: the button is the honest next step ("Find Karen's email"), never "Review your note".
  // Its words follow what the sheet offers: "Find Karen's email" only when the sheet can look for it, else the sheet's lead.
  const profile = m.way.kind === "know" && !!m.way.person.profile && /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/in\//i.test(m.way.person.profile);
  const linkedin = !nf?.to?.name ? null : profile ? "open" : linkedinSearchLink(nf.to.name, m.hidden ? null : m.name) ? "find" : null;
  const noEmail = drafts ? noEmailButton(firstOf(nf?.to?.name ?? ""), noteReach(nf, m, own?.email ?? null), ways, linkedin) : null;
  const reach = noEmail?.reach ?? null;
  const opensFree = m.hidden && rowOpensFree(me, m.id);
  // The trial's 40 opens are used today: leadMove put a move that needs no open first where one exists; else this one says the cap.
  const capped = trialCapped(me);

  // Mark as sent, or the note used: the move is done and the company goes into the pipeline at Sent (lib/table.ts "move").
  // A company that left today's moves since (a new day's Crystal Ball) still goes in, as any drafted note does (pipeline.sent):
  // the pipeline never stays at zero after a note went out (owner audit 2026-12-03).
  const log = async (op: "sent", mv: Move) => {
    const r = await ui.act({ type: "move", id: mv.id, op, ...moveSent(mv) }, { quiet: true, silentError: true });
    if (!r.ok) {
      if (mv.hidden) return;
      const p = await pipelineAct({ type: "pipeline.sent", companyId: mv.id, from: "record", ...moveSent(mv) });
      toast(p.message || (p.ok ? "In your pipeline." : "That didn't go through. Try again."), !p.ok);
      return;
    }
    if (r.moves) onWire(r.moves);
    void loadPipeline(true);
    toast(r.message);
  };
  // Free's first move today, or any on the trial: it opens here, and the note is drafted in its place.
  const openHere = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await ui.unlock({ entity: "company", id: m.id, field: "identity" }, { from: "crystal" });
    } finally {
      setBusy(false);
    }
  };

  const primary = drafts && noEmail ? (
    // Their email is on Merlin: the record's own unlock (it quotes the price and asks first). None on file: the note's sheet,
    // which opens on the ways to find it (their LinkedIn, add it, the email finder).
    <button
      type="button"
      className="m-btn m-btn-primary"
      data-find-email={reach}
      data-email-finds={reach === "none" ? (ways.finds ? "1" : "0") : undefined}
      onClick={() => (reach === "locked" && m.way.kind === "buyer" ? void ui.unlock({ entity: "contact", id: m.way.personId, field: "email" }) : ((used.current = false), setNote(true)))}
    >
      <Ic n={noEmail.label === "Copy your note" ? "copy" : "search"} />
      {noEmail.label}
    </button>
  ) : drafts ? (
    <button type="button" className="m-btn m-btn-primary" data-review-note onClick={() => ((used.current = false), setNote(true))}>
      <Ic n="send" />
      Review your note
    </button>
  ) : ns.fix && !m.hidden ? (
    // No note yet: the gate's one fix, never "Review your note".
    <button type="button" className="m-btn m-btn-primary" data-note-fix={ns.fix.key} onClick={() => c.openCompany(m.id)}>
      {ns.fix.label}
      <Ic n="arrow" />
    </button>
  ) : m.hidden && capped ? (
    // The trial's 40 opens are used today: no "Open it free" the server would refuse (messaging audit, item 1).
    <button type="button" className="m-btn m-btn-primary" disabled aria-describedby={`cap-${m.id}`}>
      <Ic n="lock" />
      {CAPPED_SHORT}
    </button>
  ) : m.hidden ? (
    opensFree ? (
      <button type="button" className="m-btn m-btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => void openHere()}>
        <Ic n="lock" />
        {me.crystal === "one" ? "Open your free move" : "Open it free"}
      </button>
    ) : (
      <button type="button" className="m-btn m-btn-primary" onClick={() => c.openCompany(m.id)}>
        Open the company
        <Ic n="arrow" />
      </button>
    )
  ) : m.do === "find" && m.find ? (
    // "Find who runs Marketing": the search that does it, not a page that says it (owner beta feedback). A link out; nothing is read back.
    <a className="m-btn m-btn-primary" href={m.find.linkedin} target="_blank" rel="noopener noreferrer">
      <Ic n="search" />
      {m.find.fn ? `Search LinkedIn for their ${m.find.fn} leader` : "Search LinkedIn for who decides"}
    </a>
  ) : (
    <button type="button" className="m-btn m-btn-primary" onClick={() => c.openCompany(m.id)}>
      {m.title}
      <Ic n="arrow" />
    </button>
  );
  const findSite = !drafts && !m.hidden && m.do === "find" ? m.find?.site ?? null : null;

  return (
    <section className="m-panel m-tabbed h-first" aria-labelledby="h-first">
      <p className="m-eyebrow tab forest">
        <Ic n="sparkle" />
        {first ? "Your first move" : "Your best move today"}
      </p>
      <CoLink id={i.c.id} className="hf-co" label={i.c.hidden ? "Open this company" : `Open ${name}`}>
        <CoLogo i={i} s={48} />
        <div>
          <h2 className="m-h2" id="h-first">
            {name}
          </h2>
          {facts ? <span className="m-small hf-facts">{facts}</span> : null}
        </div>
      </CoLink>
      {/* One line under the company (short cards): why it is the move, else what to do. The button says the rest. */}
      {m.hidden && capped && !drafts ? (
        <p className="hf-do" id={`cap-${m.id}`}>
          <b>{cappedCount(me.proOpens?.of)}</b>
        </p>
      ) : m.why && !noEmail ? (
        <p className="hf-why">{m.why}</p>
      ) : null}
      {/* A note with nowhere to go yet: that one line takes the place of the why (short cards: one line, 12 words or fewer). */}
      {noEmail ? (
        <p className="hf-do" data-no-email>
          {noEmail.why}
        </p>
      ) : m.why || (m.hidden && capped && !drafts) ? null : (
        <p className="hf-do">
          <b>{drafts ? `${m.title}.` : m.hidden ? "Open the company." : `${m.title}.`}</b> {drafts ? "Your note is drafted." : m.line}
        </p>
      )}
      {opp ? <OppStrip opp={opp} onOpen={onEvidence ? () => onEvidence(m.id) : undefined} href={`?c=${encodeURIComponent(m.id)}`} /> : null}
      {read ? <ReadPeek read={read} /> : null}
      <div className="nm-acts">
        {primary}
        {findSite ? (
          <a className="m-btn m-btn-secondary" href={findSite.href} target="_blank" rel="noopener noreferrer">
            {findSite.label}
            <Ic n="arrow" />
          </a>
        ) : null}
        {m.do === "find" && m.find && !drafts ? (
          <button type="button" className="m-btn m-btn-ghost" onClick={() => c.openCompany(m.id)}>
            Add who you find
            <Ic n="arrow" />
          </button>
        ) : opp && onEvidence ? (
          <button type="button" className="m-btn m-btn-ghost" data-see-evidence onClick={() => onEvidence(m.id)}>
            See the evidence
          </button>
        ) : drafts || (m.hidden && (opensFree || capped)) ? (
          <button type="button" className="m-btn m-btn-ghost" onClick={() => c.openCompany(m.id)}>
            See the company
            <Ic n="arrow" />
          </button>
        ) : null}
      </div>
      {note && (
        <NoteSheet
          key={m.id}
          m={m}
          row={w.row}
          me={me}
          onClose={() => {
            setNote(false);
            if (used.current) void log("sent", m);
            used.current = false;
          }}
          onUsed={() => (used.current = true)}
          sendAs={{
            effect: { type: "move", id: m.id, op: "sent", ...moveSent(m), channel: m.do === "intro" ? "intro" : "email" },
            kind: "move",
            onGmailSent: () => {
              const cur = wireRef.current;
              if (cur) onWire({ ...cur, list: cur.list.filter((x) => x.id !== m.id), month: (cur.month ?? 0) + 1 });
              void loadPipeline(true);
            },
          }}
          onSent={(channel) => {
            used.current = false;
            setNote(false);
            void log("sent", channel === "merlin" ? { ...m, do: "holderMessage" } : m);
          }}
          onClaude={() => {
            setNote(false);
            onClaude();
          }}
        />
      )}
    </section>
  );
}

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
export function LateMoves({ late, today, pipe }: { late: readonly PipelineRec[]; today: string; pipe: PipelineView | null }) {
  const c = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  if (!late.length) return null;
  const { shown, more } = lateRows(late, LATE_MOVES_MAX);
  const run = async (key: string, a: Parameters<typeof pipelineAct>[0], undo?: string[]) => {
    if (busy) return;
    setBusy(key);
    const r = await pipelineAct(a);
    setBusy(null);
    toast(r.message, !r.ok, r.ok && undo ? { action: { label: "Undo", onClick: () => void pipelineAct({ type: "pipeline.hideLate", ids: undo, undo: true }) } } : undefined);
  };
  // A row opens that deal's follow-up: the drafted note when one is due, else the deal on Pipeline.
  const followUp = (r: PipelineRec) => (pipe?.due.some((x) => x.id === r.id) ? setOpen(r.id) : (setDealFocus(r.id), c.openPage("pipeline")));
  const rec = open ? late.find((x) => x.id === open) ?? null : null;
  return (
    <section className="m-panel m-tabbed h-deals h-late" aria-labelledby="h-late" data-late-moves data-late-count={late.length}>
      <p className="m-eyebrow tab">Late</p>
      <h2 className="m-h3" id="h-late">
        {lateHeadline(late.length)}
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
                      <button type="button" className="m-btn m-btn-primary m-btn-sm" data-late-act="replied" disabled={off} onClick={() => void run(r.id, { type: "pipeline.move", id: r.id, stage: "replied" })}>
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
          {lateReviewLabel(late.length)}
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
          <button type="button" className="m-btn m-btn-primary" onClick={() => openPlans("credits")} title={w.tip}>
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
  won: { title: (co) => (co ? `Your first win: ${co}.` : "Your first win."), line: "Well earned. It's in your pipeline under Won." },
};

/** The milestone Home marks now: the member's Me.milestone, kept on screen until closed (the server clears it once recorded). */
export function Firsts({ me, pipe }: { me: Me; pipe: PipelineView | null }) {
  const c = useApp();
  const [shown, setShown] = useState<NonNullable<Me["milestone"]> | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const ms = me.milestone ?? null;
  useEffect(() => {
    if (!ms || closed === ms.kind) return;
    setShown((cur) => (cur && cur.kind === ms.kind ? cur : ms));
    // Shown once: recorded at once, so it never shows again (it stays here until closed).
    void c.act({ type: "milestoneSeen", kind: ms.kind }, { quiet: true, silentError: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ms?.kind, ms?.at]);
  if (!shown || closed === shown.kind) return null;
  const co = pipe?.entries.find((e) => e.company === shown.company)?.name ?? (c.byId.get(shown.company)?.c.hidden ? null : c.byId.get(shown.company)?.c.name) ?? null;
  const words = FIRST_WORDS[shown.kind];
  return (
    <section className="m-panel h-firsts" role="status" aria-label="A first for you">
      <span className="hfs-ic" aria-hidden="true">
        <Ic n="sparkle" size={22} />
      </span>
      <div>
        <b>{words.title(co)}</b>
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
