"use client";

/**
 * One next step a company, on every page (lib/company/record.ts nextStepOf): its words, and what tapping it opens. The note
 * goes to the person the record names, a deal past Target gets its follow-up, an intro ask waiting gets a nudge (never the
 * same ask again), an answer opens the conversation, and a paper the client signed opens to be signed. Merlin drafts, the
 * member sends.
 *
 * The words are in dealState.ts (stepWords) and the hook in NextStep.tsx, so a page loads this sheet only when it opens.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import onDemand, { SheetWait } from "../onDemand";
import type { CompanyRecord } from "@/lib/company/record";
import type { DayWay } from "@/lib/dayTypes";
import { isOpen, type FollowUpRec, type PipelineRec } from "@/lib/pipeline";
import { buildMove } from "@/lib/moves";
import { firstOf } from "@/lib/partners";
import { useApp } from "../shell/pages";
import { useToast } from "../../ui/shared";
import { usePipeline } from "../pipelineStore";
import { useKnown } from "../network/usePaths";
import { useWayIn } from "../network/useWays";
import { openConversation } from "../Messages";
import { relOfWarmth } from "./model";
import { catchUpRoute } from "@/lib/paths/ties";
import { seatOfName } from "./coIntel";
import { CompanyNoteSheet, holderDraft, useSeatKnown } from "./CompanyPeople";
import { DraftSheet, PersonDraftSheet, noteAhead, personNote, useResolved } from "./PersonCard";
import type { Went } from "./PersonCard";
import { askedOf, dealOf, paperToSign, stepOnDeal } from "./dealState";
import { openDealPaper } from "./dealPaper";
import { useRecord } from "./recordStore";
import { markRoute } from "./askRoute";
import { setDealFocus } from "./dealFocus";
import { usePlanNote } from "./planNote";
import { isName, meetAnyone, meetWords } from "@/lib/firstReplyWords";

const FollowUpSheet = onDemand((loading) => dynamic(() => import("../FollowUpSheet").then((m) => m.FollowUpSheet), { ssr: false, loading }));
const AskSheet = onDemand((loading) => dynamic(() => import("./Warm").then((m) => m.AskSheet), { ssr: false, loading }));
/** The code of every note this sheet can open, before anyone taps: a note then opens whatever the connection does by then. */
export const notesAhead = (): Promise<unknown> => (typeof window !== "undefined" ? Promise.allSettled([import("../FollowUpSheet"), import("./Warm"), noteAhead()]) : Promise.resolve());

export function NextStepSheet({ id, rec: given, onClose: close, route, way, to, onNone, onLost, went }: { /** Warm Paths: the way in is kept as the member's plan once the note went. */ went?: Went; id: string; rec: CompanyRecord | null; onClose: () => void; /** The route the tap named is not among the company's ways in: the caller opens the note itself. Without it the best way in takes its place. */ onLost?: () => void; /** The way in to write from, in place of the record's own (Home's plan, past a fractional in their seat there). */ way?: DayWay; /** After an introduction: who decides there, as the page that opened it named them (Home's plan). */ to?: string; /** A way in other than the record's own (a person's row on the company page). */ route?: string | null; /** Nobody to write to from here: the company page opens the note to whoever decides. Else the company's page opens. */ onNone?: () => void }) {
  const c = useApp();
  const toast = useToast();
  // Closed once, whoever closes it: a page with several notes to write moves on by one.
  const gone = useRef(false);
  const onClose = useCallback(() => {
    if (gone.current) return;
    gone.current = true;
    close();
  }, [close]);
  // Tapped before the page had the company's record: it is on its way, and the note waits for the person it names.
  const own = useRecord(id);
  const rec = given ?? own;
  // From Home's plan the note keeps the way in it opened with: a record read again under it never puts another note in place of words being typed.
  const plan = !!usePlanNote();
  const held = useRef<DayWay | null>(null);
  if (plan && !held.current) held.current = way ?? rec?.wayIn ?? null;
  const by = plan ? held.current : way ?? rec?.wayIn ?? null;
  const [late, setLate] = useState(false);
  // Nobody by that name to write to after all: the note to whoever decides.
  const [noTo, setNoTo] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLate(true), RECORD_WAIT_MS);
    return () => clearTimeout(t);
  }, []);
  const view = usePipeline(false).view;
  const deal = dealOf(view?.entries, id);
  const due = view?.due.find((x) => x.id === deal?.id) ?? null;
  const i = c.byId.get(id) ?? null;
  const key = rec?.nextStep.key ?? null;
  const asked = askedOf(deal);
  // Marked as sent while it was open: this step is done, so the sheet closes. It never turns into the next one, a nudge seconds after the ask.
  const step = !view ? null : asked ? `asked ${asked.id}` : deal && deal.stage !== "reach" ? `sent ${deal.follow ?? 0}` : "first";
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (step === null) return;
    if (opened.current === null) opened.current = step;
    else if (opened.current !== step) onClose();
  }, [step, onClose]);
  // From Home's plan: no record, no note to someone else in its place.
  const lost = plan && late && !by && !rec && !route && !deal;
  useEffect(() => {
    if (lost) (toast(NOTE_LOST, true), onClose());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lost]);
  const answer = (asked?.repliedAt ? asked.conversation : null) ?? (key === "answer" ? rec?.status.ask?.conversation : null) ?? null;
  // Nothing to draft from here: the company's own page has every way to reach it.
  const closed = !!deal && (!isOpen(deal.stage) || (!route && stepOnDeal(deal)));
  // The client signed: the member's own signature is the step (lib/dealNext.ts "sign"), never another note to them.
  const sign = route ? null : paperToSign(deal);
  const none = onNone ?? (() => c.openCompany(id));
  const away = !route && !answer && !asked && !(deal && isOpen(deal.stage) && deal.stage !== "reach") && (!i || i.c.hidden || (!!by && !by.route && !by.record && by.kind !== "write"));
  useEffect(() => {
    if (route) return;
    if (sign) (onClose(), openDealPaper(c, sign));
    else if (answer) (onClose(), openConversation(c.openPage, answer));
    else if (closed) (onClose(), setDealFocus(deal!.id), c.openPage("pipeline"));
    else if (away) (onClose(), none());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answer, away, closed, sign?.id]);
  if (route) return <WaySheet id={id} name={rec?.name ?? null} route={route} deal={deal} due={due} onClose={onClose} onLost={onLost} went={went} />;
  if (sign || answer || closed || away || (step !== null && opened.current !== null && opened.current !== step)) return null;
  // The introducer said yes: the member's first note to who decides there. Never the same ask again.
  if (deal?.intro?.yes && i && !i.c.hidden) {
    const intro = c.me.proof?.newer && isName(deal.intro.by) ? deal.intro.by : null;
    return to && !noTo ? <PersonDraftSheet r={{ companyId: id, label: to, named: true }} by={intro} onClose={onClose} onNone={() => setNoTo(true)} /> : <CompanyNoteSheet i={i} radar={null} by={intro} onClose={onClose} />;
  }
  if (deal && isOpen(deal.stage) && (deal.stage !== "reach" || asked)) return <FollowUpSheet f={due} rec={deal} me={c.me} onClose={onClose} />;
  if (by?.route) return <WaySheet id={id} name={rec?.name ?? i?.c.name ?? null} route={by.route} way={by} past={!!way} onClose={onClose} />;
  if (by?.record) return <RecordSheet id={id} way={by} onClose={onClose} onNone={none} />;
  if (!rec && (!late || plan)) return <SheetWait />;
  return i ? <CompanyNoteSheet i={i} radar={null} onClose={onClose} /> : null;
}

const NOTE_LOST = "The note didn't load. Try again.";
/** How long a tapped step waits for the record before it opens the note to whoever decides. */
const RECORD_WAIT_MS = 6000;

/** The note from the company's own record: to who decides, or to a fractional who held a seat there. */
function RecordSheet({ id, way, onClose, onNone }: { id: string; way: DayWay; onClose: () => void; onNone: () => void }) {
  const c = useApp();
  const i = c.byId.get(id) ?? null;
  const seat = useMemo(() => (i ? seatOfName(i, way.nodes.find((n) => n.role === "via")?.label) : null), [i, way]);
  const mine = useSeatKnown(i, seat);
  const draft = useMemo(() => {
    const row = { id, kinds: [], lines: [] };
    // A fractional in their seat now: the same catch-up note as their card and their row (CompanyPeople.tsx holderDraft).
    if (i && way.catchUp && seat) return holderDraft(i, seat, "merlin", mine);
    return i && !i.c.hidden ? { m: buildMove(i.c, row, undefined, c.me, true), row } : null;
  }, [i, id, c.me, way.catchUp, seat, mine]);
  const w = draft?.m.way;
  const to = w && (w.kind === "holder" || w.kind === "buyer") && w.name ? { name: w.name, role: w.kind === "holder" ? seat?.what ?? w.role : w.title } : null;
  const ok = !!draft && !!to && way.button.endsWith(firstOf(to.name));
  useEffect(() => {
    if (!ok) (onClose(), onNone());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ok]);
  return ok ? <DraftSheet draft={draft} to={to} hideWarmth onClose={onClose} onAgent={() => (onClose(), c.openPage("agent"))} /> : null;
}

/** The note along a route: the ask to who can introduce the member, or the note to who they know or who decides. */
function WaySheet({ id, name, route: rid, way, past, deal, due, onClose, onLost, went }: { went?: Went; onLost?: () => void; /** Home's plan writes past a fractional in their seat there: never to them, even when its own route is gone. */ past?: boolean; id: string; /** The company's open deal: a route to someone already written to opens its follow-up. */ deal?: ReturnType<typeof dealOf>; due?: FollowUpRec | null; name: string | null; route: string; /** The record's own way in, when this route is it: with no route loaded, its person still gets a note. */ way?: DayWay; onClose: () => void }) {
  const c = useApp();
  const toast = useToast();
  const { data, failed, off } = useWayIn(id);
  const plan = !!usePlanNote();
  const know = useKnown();
  const known = know.known;
  const found = data?.routes.find((r) => r.id === rid) ?? (onLost ? null : data?.routes.find((r) => !past || !catchUpRoute(r))) ?? null;
  // From Home's plan the note keeps the route and the person it opened with, whatever is read again under it.
  const kept = useRef<typeof found>(null);
  if (plan && !kept.current) kept.current = found;
  const route = plan ? kept.current : found;
  const via = route && route.between > 0 ? route.nodes[1] : null;
  const last = route ? route.nodes[route.nodes.length - 1] : null;
  const { k: k0 } = useResolved({ companyId: null, label: via?.label ?? null, named: !!via && !via.locked && !via.company });
  const settled = !via || !!known || know.off || know.failed;
  const first = useRef<{ k: typeof k0 } | null>(null);
  if (plan && route && settled && !first.current) first.current = { k: k0 };
  const k = plan ? first.current?.k ?? null : k0;
  const i = c.byId.get(id) ?? null;
  // In a seat there now: the catch-up note, whoever they are to the member. Never an ask for an introduction.
  const seat = useMemo(() => (i && via && route && catchUpRoute(route) ? seatOfName(i, via.label) : null), [i, via, route]);
  const mine = useSeatKnown(i, seat);
  const peer = useMemo(() => (i && seat ? holderDraft(i, seat, "merlin", mine) : null), [i, seat, mine]);
  // From Home's plan the ask names who to meet: "whoever leads Sales" can be the very seat that is empty.
  const meet = plan && route && i ? meetWords(route.nodes, i.c.name) ?? meetAnyone(i.c.name) : null;
  const warm = useMemo(() => {
    const n = via && !via.at?.startsWith("h") && k && i && !i.c.hidden ? personNote(c.me, i, null, k, null, { intro: true, recent: known?.recent ?? null, signal: null }) : null;
    return n && meet ? { ...n, m: { ...n.m, noteMeet: meet } } : n;
  }, [via, k, i, c.me, known?.recent, meet]);
  const [plain, setPlain] = useState(false);
  // The route didn't load (a busy minute, a dropped connection): a note straight to someone needs only their name, and the record has it.
  const direct = way && (way.kind === "know" || way.kind === "write") ? way.nodes.find((n) => n.role === "decides") ?? null : null;
  const missed = !(plan && route) && (failed || off || (!!data && !route));
  const toDirect = missed && !!direct && !!i && !i.c.hidden && !plain;
  const lost = missed && !toDirect;
  useEffect(() => {
    if (!lost) return;
    if (onLost) return onLost();
    toast(plan ? NOTE_LOST : "Your way in didn't load. Try again.", true);
    onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lost]);
  if (toDirect) return <PersonDraftSheet r={{ companyId: id, label: direct.label, named: true, sub: direct.sub ?? undefined }} onClose={onClose} onNone={() => setPlain(true)} went={went} />;
  if (!route || !last || (plan && !settled)) return <SheetWait />;
  if (route.wrote && deal && isOpen(deal.stage) && deal.stage !== "reach") return <FollowUpSheet f={due ?? null} rec={deal} me={c.me} onClose={onClose} />;
  if (peer && seat?.name) return <DraftSheet draft={peer} to={{ name: seat.name, role: seat.what }} hideWarmth onClose={onClose} onAgent={() => (onClose(), c.openPage("agent"))} went={went} />;
  if (warm && k) return <DraftSheet draft={warm} to={{ name: k.name, role: k.title }} hideWarmth={!relOfWarmth(k.warmth)} intro onClose={onClose} onAgent={() => (onClose(), c.openPage("agent"))} went={went} />;
  if (!via && !plain && i && !last.locked && !last.company) return <PersonDraftSheet r={{ companyId: id, label: last.label, named: true, sub: last.sub, how: [route.chain] }} onClose={onClose} onNone={() => setPlain(true)} went={went} />;
  return <AskSheet route={route} company={name ?? "this company"} companyId={id} onClose={onClose} onSent={() => void markRoute(toast, id, route)} />;
}
