"use client";

/**
 * The company record as a full page (Company.dc.html), in the new look on wider screens: opened
 * from Companies, Find, Crystal Ball, Home and any old /?c=<id> address. Phones, and the old look
 * (RN_UI2 off), keep the record drawer (Drawer.tsx), which draws the same sections
 * (company/sections/).
 *
 *   header      Companies / name, "3 of 64" with the previous and next (K, J), the bell, credits, Add
 *   head        the name (or "Locked company"), Hiring now, the fit, the free facts, the website and
 *               the public company page, Follow, the stage, Unlock all, and the one primary action
 *   locked      what is free, what opens with the company and what it costs (free on the trial),
 *               and one button to open it
 *   tabs        Overview, Seats, People, Ways in, Open roles, Notes and activity, Deal
 *   right       the next move, Closest evidence (Close only, Evidence Bank's case most like it), Add what you
 *               know here with what it earns
 *
 * Never a locked company's name, website, logo or people: everything here reads the record as
 * the member's table has it (CoInfo), where the server already left them out.
 *
 * Focus and Esc: the page takes focus at its title when it opens (and when J or K step to the
 * next one); Esc closes what is open inside it first (the person, a form, the spend question, a
 * note being changed), then the page, and focus goes back to the row it was opened from. The tabs
 * are a tab list: Left and Right move between them, Home and End go to the ends.
 */
import { junkContact } from "@/lib/junkContact";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Benchmarks, EngagementRec, PersonRec } from "@/lib/tableTypes";
import type { KnownPersonView } from "@/lib/paths/types";
import { FOUND_NOTE, COMPANY_PRICE_SAY, TRIAL_OPENS_DAILY } from "@/lib/tableFields";
import { CompanyLogo, IconChevron, IconExternal, IconX, hrefFor, post, useToast, val } from "../../ui/shared";
import { noteOpened } from "../opened";
import { COMPANY_GTM, fitReason, fnGap, namedFn, shown, type CoInfo, type SeatInfo } from "../model";
import { Pro, useUi } from "../ui";
import { planPrice } from "../price";
import { proOpensUsed } from "../display";
import { cappedCount } from "@/lib/priceWords";
import { Fit } from "../Tables";
import { plural, useMedia } from "../hooks";
import { CrystalOpen } from "../CrystalOpen";
import { RecordWays } from "../network/Ways";
import { SmartWaysIn } from "../network/SmartPaths";
import { WarmLayers } from "./sections/WarmLayers";
import { Charge } from "../Charge";
import { PipelineBlock } from "../PipelineBlock";
import { WriteProposal } from "../WriteProposal";
import { evidenceSoonNow, proposalsSoonNow } from "@/lib/soon";
import { addTargets, useAddingTargets, usePipeline } from "../pipelineStore";
import { ownClick } from "../shell/Rail";
import type { Crumb } from "../shell/Header";
import { useUi3Header } from "../ui3/head";
import { useAppMaybe } from "../shell/pages";
import { stepDoneWord } from "../journey";
import { LeadsLine } from "./sections/Leads";
import { FundingSection } from "./sections/Funding";
import { UnlockAll, UnlockCompany } from "./sections/Unlock";
import { BuyerNoteSheet, NoteWhy, YourWayIn, wayInSeatsOf } from "./sections/WayIn";
import {
  AboutSection, CapLine, DetailsSection, FollowButton, FunctionsSection, GtmSection, OpenPosting, PeerSection, PeopleSection, RecordEnvProvider, RecordFoot, SeatsSection, recordEnv, recordPlan, summaryLine,
} from "./sections/Record";
import { COMPANY_ROWS, type Contact } from "./sections/env";
import { AddHere, Activity, DealWorth, EvidenceCard, NextMove, Notes, PeopleTable, RolesNote, RolesTable, SeatTable, StagePicker, Timeline, factsLine } from "./parts";
import { PersonBubble, PersonNameButton, useKnownByRecord } from "../PersonBubble";
import { TAB_NAME, TABS, dealOf, filledOf, isListedRole, isOpenRole, nextMoveOf, noteBuyerOf, primaryFor, stageWord, tabFor, type TabKey } from "./companyModel";
import "./company.css";
import { clayTapWaiting } from "../clayClient";
import { useKnown } from "../network/usePaths";
import { coPeople, openRolesApart, openRolesN, seatsOf } from "../ui3/coIntel";
import { RecordPeople } from "../ui3/CompanyPeople";
import { PersonCard } from "../ui3/PersonCard";
import { useAddThem } from "../ui3/AddConfirm";
import { earnMark } from "../ui3/personModel";
import { fitCount, fitCountNamed, fitCountWhy, fitFor, yourFnWords } from "../ui3/model";

/** What the page hands the person bubble when a name in Who decides here is chosen. */
export interface BubbleProps {
  i: CoInfo;
  p: PersonRec;
  e: EngagementRec | null;
  /** The name that opened it: focus goes back there when it closes. */
  anchor: HTMLElement;
  onClose: () => void;
  /** See the way in (the Ways in tab). */
  onWays: () => void;
  /** Their full card, below the table (confirm, report, add a detail). */
  onCard: () => void;
  /** The deal's stage here ("Talking"), or null, and the Deal tab. */
  stage: string | null;
  onDeal: () => void;
}

export interface CompanyRecordProps {
  i: CoInfo;
  /** A seat or a person to open at (its tab). */
  focus: string | null;
  /** Its place in the list it was opened from ("3 of 64"), or null. */
  pos: { n: number; of: number } | null;
  onClose: () => void;
  onStep: (d: 1 | -1) => void;
  /** Opened from Crystal Ball (or Home's card) at a company it lists: a locked company opens as it does there. */
  crystal?: boolean;
  /** The breadcrumb before the company's name (Companies, or Crystal Ball, Home). */
  crumbs: Crumb[];
  /** The member's first visit to a company page (they have opened none yet): the strip and the Example note. */
  first?: boolean;
  benchmarks?: Benchmarks;
  mySeats?: SeatInfo[];
  contact?: Contact | null;
  /** The header's right side (bell, credits, Add what you know). */
  actions?: ReactNode;
  /** The person bubble (app/post/PersonBubble.tsx), handed in by CompanyPage. Without one a name opens nothing. */
  bubble?: (o: BubbleProps) => ReactNode;
  /** How the member knows a person on file (their own sources), for Who decides here. */
  knownOf?: (p: PersonRec) => KnownPersonView | null;
  /**
   * The member's own contacts who work here and have no record on Merlin yet (app/post/ui3/coIntel.ts
   * coPeople): listed under Who decides here, so the people here are the same list the Intelligence
   * view shows. Theirs alone.
   */
  alsoKnown?: KnownPersonView[];
  /** The tab to open at, in place of the one `focus` picks. */
  startTab?: TabKey;
  /** Shown under the new design's company page, as one page: no name row of its own and no People tab (the page lists each person once). */
  embedded?: boolean;
  /** Embedded: the member asked what opens the company (the page head's See what opens it), so the offer shows here, once. */
  gate?: boolean;
  /** The "what this page is for" strip is dismissed, and dismissing it. */
  stripOff?: boolean;
  onStripOff?: () => void;
}

/** The fit on the record's header, as the table's ring says it: "Fit 3/4", "Set your ideal client to see fit". */
export const fitChip = (f: ReturnType<typeof fitFor>) => (f.client ? f.client.words : f.of ? `Fit ${f.n}/${f.of}` : f.asked ? "Fit: nothing on file yet" : "Set your ideal client to see fit");

/** The fit words for "Why it fits you": the seats on file, the gap in the member's function, and who leads it. */
function whyFits(i: CoInfo, mine: string | null): string {
  const bits = [fitReason(i).replace(/\.$/, "")];
  const fg = fnGap(i, mine);
  const fn = namedFn(mine);
  if (fg.gap && fn) bits.push(fg.led ? `a full-time ${fn} leader is on file, and no fractional ${fn} seat` : `no fractional ${fn} seat is on file, so that gap is your function`);
  // The same words as the Intelligence view's buying signal (ui3/model.ts yourFnWords): a hire on file, else an open role, never "hired" for a posting.
  else if (fn && (i.fnState.hired.includes(fn) || i.fnState.hiring.includes(fn))) bits.push(yourFnWords(i, fn).toLowerCase().replace(/^hired/, "they hired").replace(/^an open/, "they have an open"));
  return `${bits.map((b) => b.replace(/^./, (x) => x.toUpperCase())).join(". ")}.`;
}

export function CompanyRecord(props: CompanyRecordProps) {
  const { i, focus, pos, onClose, onStep, crystal, crumbs, first = false, benchmarks, mySeats, contact, actions, bubble, knownOf, alsoKnown = [], startTab, stripOff, onStripOff, embedded = false, gate = false } = props;
  const tabs: readonly TabKey[] = embedded ? TABS.filter((k) => k !== "people") : TABS;
  const pick = (k: TabKey): TabKey => (embedded && k === "people" ? "overview" : k);
  const ui = useUi();
  const app = useAppMaybe();
  // The new design's shell (RN_UI3): it draws the one header; this record leaves its own out.
  const ui3Head = useUi3Header();
  const c = i.c;
  const coarse = useMedia("(hover: none) and (pointer: coarse)");
  const env = recordEnv(i, { touch: coarse, phone: false, contact: contact ?? ui.contact ?? null });
  const fromBall = !!crystal && (ui.me.crystal === "all" || ui.me.crystal === "one");
  // Back from connecting Clay with a Clay tap waiting: People, where that button is, so it runs by itself.
  const [tab, setTab] = useState<TabKey>(() => pick(startTab ?? (clayTapWaiting() ? "people" : tabFor(i, focus))));
  const [peek, setPeek] = useState<{ p: PersonRec; e: EngagementRec | null; el: HTMLElement } | null>(null);
  const [details, setDetails] = useState<string | null>(null);
  const [cardOf, setCardOf] = useState<string | null>(null);
  const rootRef = useRef<HTMLElement>(null);
  const Wrap = embedded ? "section" : "main";
  const tabRefs = useRef<Partial<Record<TabKey, HTMLButtonElement | null>>>({});
  // Opened while locked: once it opens, the strip says what changed (Step 4). Per company (J and K step to another).
  const lockedAt = useRef({ id: c.id, locked: !!c.hidden });
  if (lockedAt.current.id !== c.id) lockedAt.current = { id: c.id, locked: !!c.hidden };
  const wasLocked = lockedAt.current.locked;
  const { view: pv } = usePipeline();
  const deal = dealOf(pv?.entries, c.id);
  const due = deal ? pv?.due.find((f) => f.id === deal.id)?.line ?? null : null;
  const { plan, posting, postedRate, hiringHere } = recordPlan(i, focus);
  const mine = ui.me.function;

  // A locked company's page opened: counted for Pilot metrics' demand (once a member, company and day; counts only).
  useEffect(() => {
    if (c.hidden && !c.found) void post({ action: { type: "lockedView", companyId: c.id } });
    // Any other company record: the usage funnel's first open (once a page load).
    else noteOpened(c.id);
  }, [c.id, c.hidden, c.found]);

  // Opening a company (or stepping to the next with J or K): its tab, the top of the page, and focus on its title.
  useEffect(() => {
    setTab(pick(clayTapWaiting() ? "people" : tabFor(i, focus)));
    setPeek(null);
    setDetails(null);
    window.scrollTo?.(0, 0);
    const h = rootRef.current?.querySelector<HTMLElement>("h1.co-name-h");
    const a = document.activeElement;
    // A field the member is typing in keeps the cursor; anything else, the new company's title.
    if (h && !a?.closest("input, textarea, select, [contenteditable='true'], [role='dialog']")) h.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.id, focus]);

  // Opened here (Unlock company, Crystal Ball's open): the button that was pressed is gone, so focus goes to the title.
  useEffect(() => {
    if (c.hidden) return;
    const a = document.activeElement;
    if (!a || a === document.body) rootRef.current?.querySelector<HTMLElement>("h1.co-name-h")?.focus({ preventScroll: true });
  }, [c.hidden]);

  // Closed: focus goes back to the row it was opened from (Esc, the breadcrumb), unless the member put it somewhere on purpose.
  const last = useRef({ focus, id: c.id });
  last.current = { focus, id: c.id };
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    return () => {
      const { focus: f, id } = last.current;
      // The list draws again in place of the page, sometimes a moment later (a deferred list): try for a second.
      let tries = 0;
      const back = () => {
        const a = document.activeElement;
        const kept = !!a && a !== document.body && a.isConnected && !!a.closest("input, textarea, select, [contenteditable='true'], [role='dialog'], .tp-modal, .tp-sheet, h1");
        if (kept) return;
        const row = (f && document.querySelector<HTMLElement>(`[data-row="${CSS.escape(f)}"]`)) || document.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`);
        const el = row && row.tabIndex >= 0 ? row : opener?.isConnected && !opener.closest(".co-page") ? opener : null;
        if (el) return el.focus();
        if (++tries < 8) setTimeout(back, 120);
      };
      setTimeout(back);
    };
  }, []);

  const go = (to: TabKey) => {
    const k = pick(to);
    setTab(k);
    setPeek(null);
    requestAnimationFrame(() => tabRefs.current[k]?.focus({ preventScroll: true }));
  };
  const onTabKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const at = tabs.indexOf(tab);
    const to = e.key === "ArrowRight" ? (at + 1) % tabs.length : e.key === "ArrowLeft" ? (at - 1 + tabs.length) % tabs.length : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    go(tabs[to]);
  };
  const openPage = (p: Parameters<typeof ui.openPage>[0]) => ui.openPage(p);
  // Add to pipeline adds at once (optimistic, pipelineStore addTargets): the header moves on to the next step before the server answers.
  const adding = useAddingTargets();
  const toast = useToast();
  const prim = primaryFor(deal?.stage ?? (adding.has(c.id) ? "reach" : null));
  // The Next move's Draft a note opens the note here, at once (fresh-eyes new-cmo-warm-intro-1: it used to switch tabs, out of sight).
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [noteWhy, setNoteWhy] = useState(false);
  const runGo = async (g: string) => {
    if (g === "draft") {
      const to = move.draftId ?? (c.hidden ? null : noteBuyerOf(i));
      // Nobody named who decides yet: the reason, in place under the button, with the one action that fixes it.
      return to ? (setNoteWhy(false), setNoteFor(to)) : setNoteWhy(true);
    }
    if (g === "ways") {
      go("ways");
      // The tab's content shows where the member is looking, never above the fold out of sight.
      return requestAnimationFrame(() => rootRef.current?.querySelector<HTMLElement>("#co-panel")?.scrollIntoView({ block: "start", behavior: "smooth" }));
    }
    if (g === "proposals") return openPage("proposals");
    if (g === "seat") return ui.openAdd({ companyId: c.id, mode: "engagement" });
    if (g === "pipeline") return openPage("pipeline");
    if (g === "open") return rootRef.current?.querySelector<HTMLElement>(".co-gates .btn")?.focus();
    if (g === "add") {
      go("deal");
      // A locked company opens first (its Deal tab says how); an open one goes on the target list now.
      if (!c.hidden) {
        const r = await addTargets([c.id]);
        if (!r.ok) toast(`${r.message || "That didn't go through."} It is not in your pipeline yet.`, true);
      }
    }
  };

  // The tabs' counts: seats, people, ways in, open roles, notes, and the deal's stage.
  // Seats are the fractional seats on file, the same list the Intelligence view counts (ui3/coIntel.ts seatsOf): an open role is counted apart, in Open roles.
  // The fit, as the new design's table and Intelligence view show it (ui3/model.ts fitFor): one source.
  const fit3 = fitFor(i, ui.me);
  const seatsN = seatsOf(i, namedFn(mine)).length;
  const peopleN = i.people.length + alsoKnown.length;
  const rolesOpen = i.engs.filter(isOpenRole).length;
  const rolesN = i.engs.filter(isListedRole).length;
  const wayN = wayInSeatsOf(i, mine).length;
  const counts: Partial<Record<TabKey, string>> = {
    seats: seatsN ? String(seatsN) : "",
    people: peopleN ? String(peopleN) : "",
    ways: wayN ? String(wayN) : "",
    roles: rolesN ? String(rolesOpen || rolesN) : "",
    deal: deal ? stageWord(deal.stage) : "",
  };
  const freeOpen = !!ui.me.freeCompany || fromBall;
  const move = nextMoveOf(i, deal, { freeOpen, due });
  const closeOn = !ui.me.plan || ui.me.plan.canClose;
  const trial = ui.me.plan?.name === "trial";
  const opens = ui.me.proOpens;

  const website = val(c.cells.website);
  const linkedin = val(c.cells.linkedin);
  const site = website?.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
  const line = summaryLine(i);
  const name = c.hidden ? "Locked company" : c.name;
  const stripShown = first && !stripOff;
  const opened = wasLocked && !c.hidden;

  const crumbsEl = (
    <nav aria-label="Breadcrumb" className="ws-crumbs">
      {crumbs.map((x) => (
        <span key={x.label} className="ws-crumb">
          {x.href ? (
            <a
              href={x.href}
              onClick={(e) => {
                if (!x.go || !ownClick(e)) return;
                e.preventDefault();
                x.go();
              }}
            >
              {x.label}
            </a>
          ) : (
            <span>{x.label}</span>
          )}
          <span className="ws-crumb-sep" aria-hidden>
            /
          </span>
        </span>
      ))}
      <strong className="ws-crumb-now" aria-current="page">
        {name}
      </strong>
    </nav>
  );

  // A company found by its exact name is named for this answer only and still unbought: the same gate opens it
  // (on the trial for 0 credits). Without it, "Open all" priced each fact on its own (7 credits on the trial).
  const gates = (c.hidden || (c.found && !c.unlocked)) && (
    <section className="co-gates" id="co-gates" aria-label="Open this company">
      <div className="co-gate">
        <span className="co-gate-h">
          <strong>Free, showing now</strong>
        </span>
        <ul>
          <li>Industry, size, revenue, HQ region</li>
          <li>Functions hired, and when</li>
          <li>Each seat&apos;s start, hours and why</li>
          <li>Open roles: title and date listed</li>
        </ul>
      </div>
      {/* The trial opens a company in full (open data on paid plans): everything there but email and phone. */}
      <div className="co-gate">
        <span className="co-gate-h">
          <strong>Opens with the company</strong>
          <span className="co-sub">{trial ? (proOpensUsed(ui.me) ? cappedCount(ui.me.proOpens?.of) : "Free to open on your trial") : freeOpen ? `${COMPANY_PRICE_SAY} · free for you today` : COMPANY_PRICE_SAY}</span>
        </span>
        <ul>
          <li>Its name, website and logo</li>
          <li>Who held each seat, and their role</li>
          <li>Job postings, with rate and hours</li>
          {trial && <li>Who decides, seat rates and end dates</li>}
        </ul>
      </div>
      <div className="co-gate">
        <span className="co-gate-h">
          <strong>Still locked after that</strong>
          <span className="co-sub">1 credit each</span>
        </span>
        <ul>
          {trial ? (
            <>
              <li>A person&apos;s email</li>
              <li>A person&apos;s phone number</li>
            </>
          ) : (
            <>
              <li>A decision maker&apos;s name and title</li>
              <li>Their email, phone or profile link</li>
              <li>What a seat paid, how it was found</li>
              <li>The end date of a seat that ended</li>
            </>
          )}
        </ul>
      </div>
      <div className="co-gate-go tp-dactions">
        {fromBall ? <CrystalOpen id={c.id} name={c.shownName} /> : <UnlockCompany id={c.id} rate={postedRate} roles={hiringHere} />}
        <span className="co-sub">
          {freeOpen || trial ? (
            <>
              {trial ? (
                <>
                  <strong>Free in your trial.</strong> Your {plural(ui.me.credits, "credit")} stay{ui.me.credits === 1 ? "s" : ""} as they are.
                </>
              ) : (
                <>
                  <strong>Free for you today.</strong> It normally costs {COMPANY_PRICE_SAY}. Your {plural(ui.me.credits, "credit")} stay{ui.me.credits === 1 ? "s" : ""} as they are, and it stays open for you.
                </>
              )}
            </>
          ) : (
            <>It costs {COMPANY_PRICE_SAY}, once. It stays open for you, and who held each seat shows at no charge after that.</>
          )}
        </span>
      </div>
      <CapLine i={i} plan={plan} />
      <div className="pro-under">
        <Pro where="hidden_company" variant="line" />
      </div>
    </section>
  );

  const panel = (() => {
    switch (tab) {
      case "overview":
        return (
          <>
            {!embedded && (
            <section className="co-card" aria-labelledby="co-fit-h">
              <h2 id="co-fit-h">Why it fits you</h2>
              {ui3Head && <p className="co-fit-count">{fit3.client ? fit3.client.words : `Fits your ideal client: ${fitCountWhy(fit3)}.`}</p>}
              <p>{whyFits(i, mine)}</p>
              <LeadsLine c={c} />
            </section>
            )}
            <FunctionsSection i={i} />
            <AboutSection i={i} />
            <div className="co-facts">
              <GtmSection i={i} head={<span className="co-th-f num"> · {filledOf(c.cells, COMPANY_GTM)}</span>} />
              <DetailsSection i={i} all head={<span className="co-th-f num"> · {filledOf(c.cells, COMPANY_ROWS)}</span>} />
              <FundingSection c={c} />
            </div>
            {!embedded && <PeerSection i={i} crystal={crystal} />}
          </>
        );
      case "seats":
        return (
          <>
            <section className="co-card" aria-labelledby="co-seats-h">
              <div className="co-card-h">
                <h2 id="co-seats-h">
                  Fractional seats <span className="num tp-cnt">{seatsN}</span>
                </h2>
                {openRolesApart(openRolesN(i)) && <span className="co-sub co-seats-roles">{openRolesApart(openRolesN(i))}</span>}
                <span className="co-sub">Function, start, hours a week and why they hired are free. {c.hidden ? "Who held each seat opens with the company." : "Who held each seat is free now the company is open."}</span>
              </div>
              <Timeline i={i} />
              <SeatTable i={i} nameOf={(p, e) => <PersonNameButton i={i} p={p} e={e} className="co-seat-who" more={{ here: true, onWays: () => go("ways"), stage: deal ? stageWord(deal.stage) : null, onPipeline: () => go("deal"), onAddPipeline: () => go("deal") }} />} onDetails={(id) => (setDetails(id), requestAnimationFrame(() => document.getElementById(`tp-d-${id}`)?.scrollIntoView({ block: "start", behavior: "smooth" })))} />
              <p className="co-legend">
                <span className="co-legend-tint" aria-hidden /> A tinted cell is a fact you opened. A lock says its price. A quiet lock opens after another purchase.
              </p>
            </section>
            <details className="co-more" open={!!details || !!focus || seatsN <= 2}>
              <summary>Each seat in full: claim it, confirm it, add who held it, message them</summary>
              <SeatsSection i={i} focus={details ?? focus} title="Each seat" />
            </details>
          </>
        );
      case "people":
        return (
          <>
            {/* The new design: the same People to target as the Intelligence view, warm and direct paths in, each name the same person view. */}
            {ui3Head && <RecordPeople i={i} onLocked={() => rootRef.current?.querySelector<HTMLElement>(".co-gates")?.scrollIntoView({ block: "start", behavior: "smooth" })} />}
            <section className="co-card" aria-labelledby="co-ppl-h">
              <div className="co-card-h">
                <h2 id="co-ppl-h">
                  Decision makers <span className="num tp-cnt">{peopleN}</span>
                </h2>
                <span className="co-sub">
                  {/* Priced by the member's plan (price.ts): Pro, Ultra and the trial never read "1 credit" for a name and title. */}
                  {planPrice(ui.me, "person", { companyOpen: !c.hidden }).free || planPrice(ui.me, "person", { companyOpen: !c.hidden }).capped
                    ? c.hidden
                      ? `${plural(peopleN, "person is", "people are")} on file. Their names and titles open free with the company.`
                      : "Names and titles are free on your plan. An email or phone number is 1 credit. Tap a name to see what's on file."
                    : c.hidden
                      ? `${plural(peopleN, "person is", "people are")} on file. They open after the company. Then a name and title are 1 credit together.`
                      : "A name and title are 1 credit together. Email, phone and public profile are 1 credit each, after the name. Tap a name to see what's on file."}
                </span>
              </div>
              {peopleN === 0 && <p className="co-sub">Nobody is on file here yet.{c.hidden ? "" : " Add someone you know and earn a credit for each fact."}</p>}
              <PeopleTable i={i} knownOf={knownOf} open={peek?.p.id ?? null} onPerson={(p, e, el) => setPeek((x) => (x?.p.id === p.id ? null : { p, e, el }))} />
              {alsoKnown.length > 0 && <AlsoKnown companyId={c.id} people={alsoKnown} />}
              {peek &&
                bubble?.({
                  i,
                  p: peek.p,
                  e: peek.e,
                  anchor: peek.el,
                  onClose: () => setPeek(null),
                  stage: deal ? stageWord(deal.stage) : null,
                  onDeal: () => (setPeek(null), go("deal")),
                  onWays: () => go("ways"),
                  onCard: () => {
                    const id = peek.p.id;
                    setPeek(null);
                    setCardOf(id);
                    requestAnimationFrame(() => document.getElementById(`tp-d-${id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }));
                  },
                })}
              <p className="co-legend">{c.hidden ? "Nothing here can be opened or added until the company is open." : "The decision makers, and the people who hired or managed each fractional. Relationship is always free."}</p>
            </section>
            <details className="co-more" open={!!cardOf || peopleN <= 1}>
              <summary>Each person in full: confirm, report, add what you know</summary>
              <PeopleSection key={c.id} i={i} title="Each person" />
            </details>
          </>
        );
      case "ways":
        return (
          <>
            <WarmLayers i={i} />
            <RecordWays i={i} fallback={<SmartWaysIn i={i} />} />
            <YourWayIn i={i} seats={wayInSeatsOf(i, mine)} />
            <p className="co-legend">
              Each way in reads from you, through a person, to the company. From seats on Merlin{app?.network ? ", and what you brought in" : ""}. Only you see who you know.{" "}
              <a
                className="tp-link"
                href={app?.hrefOf("warm") ?? "/?p=warm"}
                onClick={(e) => {
                  if (!ownClick(e)) return;
                  e.preventDefault();
                  app ? app.openPage("warm") : openPage("getin");
                }}
              >
                All your warm paths
              </a>
            </p>
          </>
        );
      case "roles":
        return (
          <>
            <section className="co-card" aria-labelledby="co-roles-h">
              <div className="co-card-h">
                <h2 id="co-roles-h">Open roles{rolesN ? ` · ${rolesOpen} open${rolesN > rolesOpen ? `, ${rolesN - rolesOpen} closed` : ""}` : ""}</h2>
                <span className="co-sub">{c.hidden ? "Titles, functions and dates are free. The job posting, posted rate and hours open with the company." : "The job posting, posted rate and hours came with the company. No extra credit."}</span>
              </div>
              {rolesN === 0 ? <p className="co-sub">No fractional role is posted here now. Follow the company and Merlin tells you when one is.</p> : <RolesTable i={i} onTab={go} />}
              <RolesNote i={i} />
              {posting && (
                <p className="co-legend">
                  <OpenPosting i={i} focus={focus} />
                </p>
              )}
            </section>
            <section className="co-card co-follow-card">
              <p className="co-sub">{c.following ? "You follow this company. A new open role, a seat that ends or a new fact here reaches you by email, and by Slack once you connect it." : "Follow this company and Merlin tells you when it posts a role or a seat ends. Following is free."}</p>
              <FollowButton i={i} />
            </section>
            {!embedded && <PeerSection i={i} crystal={crystal} />}
          </>
        );
      case "notes":
        return (
          <div className="co-two">
            <Notes i={i} first={first} deal={deal} />
            <Activity i={i} deal={deal} />
          </div>
        );
      case "deal":
        return (
          <>
            <section className="co-card" aria-labelledby="co-stage-h">
              <div className="co-card-h">
                <h2 id="co-stage-h">Stage in your pipeline</h2>
                <span className="co-sub">
                  {c.hidden
                    ? "Open the company first. Then add it to your pipeline and Merlin moves the stage as you reach out, talk and send a proposal."
                    : deal
                      ? `${deal.how ? `${deal.how}. ` : ""}Merlin moves it as it sees notes go out, replies and meetings. Wrong? Pick the right stage.`
                      : "Not in your pipeline yet. Pick a stage to add it, and Merlin moves it as you reach out, talk and send a proposal."}
                </span>
              </div>
              <StagePicker i={i} deal={deal} />
            </section>
            {!c.hidden && deal && <DealWorth deal={deal} />}
            {!c.hidden && <PipelineBlock i={i} />}
            {/* Proposals "Coming soon" (lib/soon.ts): no proposal card, nothing leads into the builder. */}
            {!c.hidden && closeOn && !proposalsSoonNow() && (
              <section className="co-card" aria-labelledby="co-prop-h">
                <div className="co-card-h">
                  <h2 id="co-prop-h">Proposal and contract</h2>
                  <span className="co-sub">After a first call, Merlin drafts the proposal from your notes, a pasted transcript or a template. You set the pricing options, sign, and send a link. Proposals for this company show on Proposals with when they were opened, any question and the signature. When it is signed, send your agreement from Contracts.</span>
                </div>
                <WriteProposal i={i} />
              </section>
            )}
            {!c.hidden && !closeOn && <WriteProposal i={i} />}
            <Charge i={i} benchmarks={benchmarks} seats={mySeats} />
          </>
        );
    }
  })();

  return (
    <RecordEnvProvider env={env}>
      <Wrap ref={rootRef} className={embedded ? "co-page co-embedded" : "tp-main tp-main-page co-page"} id={embedded ? "co-record" : "tp-page"} aria-label={embedded ? "Full record" : c.hidden ? "Locked company" : c.name}>
        {/* Inside the new design (RN_UI3) the shell's top bar and the record's own row already say where it is, with the credits and Add: one header, not two. */}
        {ui3Head ? null : (
        <header className="ws-head co-topbar">
          {crumbsEl}
          <span className="co-pos">
            {pos && <span className="num">{pos.n} of {pos.of}</span>}
            <button type="button" className="tp-iconbtn" aria-label="Previous in the list" title="Previous in the list (K)" disabled={!pos || pos.n <= 1} onClick={() => onStep(-1)}>
              <IconChevron dir="up" />
            </button>
            <button type="button" className="tp-iconbtn" aria-label="Next in the list" title="Next in the list (J)" disabled={!pos || pos.n >= pos.of} onClick={() => onStep(1)}>
              <IconChevron dir="down" />
            </button>
            <button type="button" className="tp-tbtn co-back" onClick={onClose} title="Back to the list (Esc)">
              Back
            </button>
          </span>
          {actions}
        </header>
        )}
        {stripShown && opened && (
          <section className={`ws-strip co-strip${opened ? " co-strip-done" : ""}`} aria-label="About this page">
            <span className="ws-strip-t">
              <>
                  <strong>{app ? stepDoneWord(app.start.journey, "unlock") : ""}{c.name} is open.</strong> Its name, its website and who held each seat now show, and it stays open for you. Next, save a list with an alert so Merlin watches companies like this one.
                </>
            </span>
            {opened && app && (
              <span className="ws-strip-acts">
                <button type="button" className="btn btn-sm btn-pine" onClick={() => (onClose(), setTimeout(() => app.table.askSave(), 50))}>
                  Save a list with an alert
                </button>
              </span>
            )}
            {onStripOff && (
              <button type="button" className="ws-strip-x" aria-label="Dismiss" onClick={onStripOff}>
                <IconX size={16} />
              </button>
            )}
          </section>
        )}
        {!embedded && (
        <header className="co-head">
          <span className="co-logo">
            <CompanyLogo name={c.hidden ? "" : c.name} domain={c.hidden ? null : c.iconDomain ?? i.domain} hidden={c.hidden} seed={c.id} size="lg" />
          </span>
          <div className="co-head-t">
            <div className="co-head-line">
              <h1 className="co-name-h" tabIndex={-1}>
                {name}
              </h1>
              {/* "Hiring now" (ember) while a role is open, else the fit: the drawer's one chip. The new design shows the fit as its Intelligence view and table do. */}
              {ui3Head ? <span className={`chip tp-tier tp-tier-big co-fit3${fit3.of ? "" : " none"}`} title={fitCountNamed(fit3)}>{fitChip(fit3)}</span> : <Fit i={i} big hot />}
            </div>
            <div className="co-head-facts">
              {line.length ? <span className="num">{line.join(" · ")}</span> : <span className="co-sub">Industry, size and HQ not on file yet</span>}
              {!c.hidden && website && (
                <a className="tp-link" href={hrefFor("company", "website", website)!} target="_blank" rel="noreferrer" title={site} data-link="website">
                  Website <IconExternal size={11} />
                </a>
              )}
              {!c.hidden && linkedin && (
                <a className="tp-link" href={hrefFor("company", "linkedin", linkedin)!} target="_blank" rel="noreferrer" data-link="linkedin">
                  LinkedIn <IconExternal size={11} />
                </a>
              )}
              {c.hidden && <span className="co-sub">These facts are free. The name, website and logo open with the company.</span>}
            </div>
            {c.found && <p className="tp-found-dnote">{FOUND_NOTE}. It stays named for you once you add what you know, claim a seat or unlock something here. Otherwise it goes back to locked when you close it.</p>}
          </div>
          <div className="co-head-acts">
            <FollowButton i={i} big />
            <button type="button" className="btn co-stagebtn" onClick={() => go("deal")} aria-label={`Stage: ${stageWord(deal?.stage)}. Open the Deal tab`}>
              <span className={`co-stage-dot${deal ? ` s-${deal.stage}` : ""}`} aria-hidden />
              <span className="co-sub">Stage</span> <strong>{deal ? stageWord(deal.stage) : "Not in pipeline"}</strong>
            </button>
            {!c.hidden && <UnlockAll plan={plan} />}
            {!c.hidden &&
              (posting ? (
                <OpenPosting i={i} focus={focus} />
              ) : (
                <button type="button" className="btn btn-pine" onClick={() => void runGo(prim.go === "ways" && deal?.stage === "reach" ? "draft" : prim.go)}>
                  {prim.label}
                </button>
              ))}
          </div>
        </header>
        )}
        {/* On the one company page the offer to open it waits for the page head's See what opens it: one credit offer, never two.
            Without it a locked company had no way to open at all (rel17: See what opens it scrolled to a record with no offer). */}
        {(!embedded || gate) && gates}
        <div className="co-tabs" role="tablist" aria-label="Sections of this company" onKeyDown={onTabKey}>
          {tabs.map((k) => (
            <button
              key={k}
              ref={(el) => {
                tabRefs.current[k] = el;
              }}
              type="button"
              role="tab"
              id={`co-tab-${k}`}
              aria-selected={tab === k}
              aria-controls="co-panel"
              tabIndex={tab === k ? 0 : -1}
              className={`co-tab${tab === k ? " on" : ""}`}
              onClick={() => go(k)}
            >
              {TAB_NAME[k]}
              {counts[k] ? <span className="co-tab-n num">{counts[k]}</span> : null}
            </button>
          ))}
        </div>
        <div className="co-body">
          <div className="co-panel" id="co-panel" role="tabpanel" aria-labelledby={`co-tab-${tab}`} tabIndex={-1}>
            {panel}
          </div>
          <aside className="co-side" aria-label="Your next step with this company">
            <NextMove m={move} onGo={(g) => void runGo(g)} />
            {noteFor && <BuyerNoteSheet i={i} buyerId={noteFor} onClose={() => setNoteFor(null)} />}
            {noteWhy && <NoteWhy i={i} onWays={() => (setNoteWhy(false), void runGo("ways"))} />}
            {closeOn && !evidenceSoonNow() && <EvidenceCard companyId={i.c.id} onOpen={() => (app ? app.openPage("evidence") : openPage("proposals"))} />}
            <AddHere i={i} />
          </aside>
        </div>
        <RecordFoot i={i}>
          <span>{factsLine(i, plan.items.length)}</span>
          {opens && (
            <span>
              Trial: {opens.left} of {opens.of || TRIAL_OPENS_DAILY} companies left today
            </span>
          )}
        </RecordFoot>
      </Wrap>
    </RecordEnvProvider>
  );
}

/**
 * The page as the registry mounts it (shell/pages.tsx "company"): the record TradingPost has open
 * (AppCtx.record), the breadcrumb back to where it was opened from, and the header's actions.
 */
/** The member's own contacts who work here with no record on Merlin yet: one row each, and Add them for a credit. */
function AlsoKnown({ companyId, people }: { companyId: string; people: KnownPersonView[] }) {
  const ui = useUi();
  const addThem = useAddThem();
  const app = useAppMaybe();
  const i = app?.byId.get(companyId) ?? null;
  // The same input opens the sheet and words the button, so its total is the sheet's.
  const addIn = (k: KnownPersonView) => ({ companyId, company: i?.c.name ?? "", own: !!i?.c.added || !!i?.engs.some((e) => e.yours), name: k.name, title: k.title, known: k, knownKey: k.key });
  return (
    <div className="co-also" aria-label="In your contacts, not on Merlin yet">
      <p className="co-sub">In your own contacts and not on Merlin yet. Only you see them. Add one and earn a credit.</p>
      <ul className="co-also-list">
        {people.map((k) => (
          <li key={k.key}>
            <span className="co-stack">
              <strong>{k.name}</strong>
              <span className="co-sub">{[k.title, k.why].filter(Boolean).join(" · ")}</span>
            </span>
            {/* Someone who reads as made up (lib/junkContact.ts) stays theirs, never offered for a credit. */}
            {!junkContact({ name: k.name, email: k.email }) && <button
              type="button"
              className="btn btn-sm"
              data-add-them
              {...(i ? earnMark(addThem.words(addIn(k))?.amt, addThem.words(addIn(k))?.words) : {})}
              onClick={() => (i ? addThem.open(addIn(k)) : ui.openAdd({ companyId, mode: "person" }))}
            >
              {(i && addThem.words(addIn(k))?.words) ?? (
                <>
                  Add them <span className="plus1">+1</span>
                </>
              )}
            </button>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CompanyPage({ embedded = false, gate = false }: { embedded?: boolean; gate?: boolean } = {}) {
  const app = useAppMaybe();
  const ui3 = !!useUi3Header();
  const r = app?.record;
  // How the member knows each person on file (their own sources only), for the bubble.
  const byRecord = useKnownByRecord();
  // The same people the Intelligence view lists: the member's own contacts here with no record yet.
  const { known } = useKnown();
  const alsoKnown = useMemo(() => (r ? coPeople(r.info, known?.people).flatMap((x) => (!x.p && x.k ? [x.k] : [])) : []), [r, known]);
  const first = useMemo(() => (r ? !(r.me.companiesUnlocked ?? 0) && !r.me.unlocked : false), [r?.info.c.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!app || !r) return null;
  return (
    <CompanyRecord
      i={r.info}
      focus={r.focus}
      pos={r.pos}
      onClose={r.onClose}
      onStep={r.onStep}
      crystal={r.crystal}
      crumbs={r.crumbs}
      first={first}
      benchmarks={app.view.benchmarks}
      mySeats={app.shell.seats}
      contact={app.view.contact ?? null}
      actions={app.headerActions}
      stripOff={app.start.stripOff("company") || (app.me.stripsOff ?? []).includes("company")}
      onStripOff={() => app.start.dismissStrip("company")}
      knownOf={(p) => byRecord.get(p.id) ?? null}
      alsoKnown={alsoKnown}
      embedded={embedded}
      gate={gate}
      bubble={(o) =>
        // The new design: a name in the record's People opens the same person view as everywhere else in it.
        ui3 ? (
          <PersonCard at={o.anchor} r={{ companyId: o.i.c.id, recordId: o.p.id }} onClose={o.onClose} />
        ) : (
        <PersonBubble
          anchor={o.anchor}
          i={o.i}
          p={o.p}
          e={o.e}
          known={byRecord.get(o.p.id) ?? null}
          onClose={o.onClose}
          here
          onWays={o.onWays}
          onCard={o.onCard}
          stage={o.stage}
          onPipeline={o.onDeal}
          onAddPipeline={o.onDeal}
        />
        )
      }
    />
  );
}
