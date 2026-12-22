"use client";

import { PageShell } from "./frames";

/**
 * The company intelligence view in the new design (find-design/v5, Company): the name and its free
 * facts, one primary action, and four answers at a glance (fit, need, who you know, how you get in),
 * then who decides and everyone on file (the same people as the full record's People, each with
 * their card, email, phone and public profile, Enrich and Draft a note: CompanyPeople.tsx), Fits
 * your ideal client (the criteria on file, the buying signals apart, the closest past client), Need
 * over time (the open role and every dated signal in the last six months), Who you know there (with
 * the relationship band only where Merlin derives one), How you get in (Merlin's best routes, drawn,
 * and the fractionals who held seats there; with no path, three next steps), and the fractional
 * seats on file, current and past.
 *
 * Everything the record does today (unlocking with its quote, seats, people, ways in, open roles,
 * notes and activity, the deal) is the "Full record" tab.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import dynamic from "next/dynamic";
import type { RadarRow } from "@/lib/radar/types";
import { WARM_OPEN_WORDS, type RouteView } from "@/lib/paths/types";
import { useApp } from "../shell/pages";
import { useToast } from "../../ui/shared";
import { useKnown } from "../network/usePaths";
import { useWayIn } from "../network/useWays";
import { likeParts, likeShared, shown, type CoInfo } from "../model";
import { defaultSeeds, profileOf } from "../find/lookalikes";
import { kindLabel, sigLine, sigShown, sigWhen, strengthOf } from "../crystal/crystalModel";
import { dayWords, leaderOfRec } from "@/lib/read/leaderStatus";
import { leaderMarkers, spreadX, type TlEvent } from "./needTimeline";
import { SIGNAL_FULL_DAYS } from "@/lib/radar/types";
import { Ui3HeaderCtx, useUi3Head, useUi3Header } from "./head";
import { isWarm, pipeAddedToast, setWarmFocus, useCoActs, useTargets } from "./data";
import { Ic } from "./icons";
import { Av, Chip, CoLogo, FitRing, RelChip, RowMenu, Traits, Wait, type MenuItem } from "./parts";
import { ENRICH_TIP, FITS_IDEAL, RECONNECT_SAY, NOT_IN_FIT, FIT_FOOT, NOT_ON_FILE, agoWords, coLine, coName, fitCount, fitCountWhy, fitSentence, initialsOf, numWord, oneRoutePerTarget, plural, relOfWarmth } from "./model";
import { WayInCard } from "./WayIn";
import { HistoryBackers, HistoryWayRows } from "../history/History";
import { fundingOf } from "../company/sections/Funding";
import { oppTitle } from "./Home";
import { PassButton } from "../PeerSheets";
import { CO_ACT_WORDS } from "./coActs";
import { askedOf, dealWord, pastTarget, useDeal } from "./dealState";
import { NextStepSheet, stepWords } from "./NextStep";
import { useRecord } from "./recordStore";
import { clayTapWaiting } from "../clayClient";
import { PersonBtn, PersonDraftSheet, cardCo, useClayBack, type PersonRef } from "./PersonCard";
import { takeCompanyIntent } from "./companyIntent";
import { Day1Company, isDay1Step } from "./Day1";
import { Evidence } from "./Opp";
import { oppOfCompany, wayForCompany, wayOfRoute } from "./oppView";
import { usePipeline } from "../pipelineStore";
import { EARN_WORDS, earnAmt, earnMark, earnOf } from "./personModel";
import { useUi } from "../ui";
import { UnlockCoButton, toUnlockButton } from "./UnlockCoButton";
import { companyWayKind, coPeople, leadersFirst, nameKey, noPathSteps, openRolesOf, reportLine, seatWays, seatsOf, type OpenRoleLine } from "./coIntel";
import { WAY_IN_WORDS } from "@/lib/wayIn";
import { CompanyNoteSheet, ConnectContacts, PeoplePanel, SeatsPanel, refOf } from "./CompanyPeople";
import { seniorityOf } from "@/lib/seniority";
import { ICP_FACT } from "@/lib/idealClient";
import { FactTap } from "./FactTap";
import { KeyFacts } from "./KeyFacts";
import { PeerSection } from "../company/sections/Record";
import { HowThis } from "../HowThis";
import { useShareCompany } from "./ShareButton";
import { checkedWords } from "@/lib/provenance";
import { readOf, readRoutesOf, rolesOf } from "@/lib/read/theRead";
import { NeedTip, TheRead } from "./TheRead";
import { ClosestProofCard } from "./ClosestProof";
import "./company.css";
import { withCommas } from "@/lib/withCommas";
import { linkedinKey, siteKey } from "@/lib/tableFields";

/** The words for this page's fit (the same as Crystal Ball's): what the count is, and a fact not on file. */
const FIT_HEAD = FITS_IDEAL;
const NOT_SCORED = NOT_IN_FIT;

const Record = dynamic(() => import("../company/CompanyPage").then((m) => m.CompanyPage), { ssr: false, loading: () => <Wait line="Loading the company" shape="record" /> });
const SRC_WORDS: Record<string, string> = { google: "your Google contacts and calendar", messages: "your messages on Merlin", linkedin: "your LinkedIn file", csv: "your contacts file" };
const DAY = 86_400_000;

export function Ui3Company() {
  const c = useApp();
  const rec = c.record!;
  const i = rec.info;
  // Back from connecting Clay with a Clay tap waiting: down to the full record, where every person's email and phone are.
  useEffect(() => {
    if (clayTapWaiting()) setTimeout(toRecord, 400);
  }, [i.c.id]);
  // Opened from a list of companies: it sits under Companies. From another page (Crystal Ball, Warm Paths, Pipeline...): under that page.
  const from = rec.crumbs.filter((x) => x.label !== "Home");
  const pageCrumb = from.length === 1 && !/compan|ideal client|lookalike/i.test(from[0].label);
  const crumbs = pageCrumb ? from : [{ label: "Explore" }, { label: "Companies", href: from[from.length - 1]?.href, go: rec.onClose }];
  const api = useUi3Header();
  useUi3Head(crumbs.length ? crumbs : [{ label: "Explore" }, { label: "Companies" }], coName(i));
  // A locked company (owner 2026-12-14): one button in the head, Unlock with its price, that unlocks it there and then. No
  // offer panel and no breakdown of what is on file: a move that needs the company open goes up to that button.
  const locked = !!i.c.hidden || (!!i.c.found && !i.c.unlocked);
  const lockToast = useToast();
  // A move that needs the company open says so at that moment, then goes up to its Open button (button audit #13).
  const onRecord = () => (locked ? (lockToast("Open the company first. Then you can add to it."), toUnlockButton()) : toRecord());
  return (
    <>
      <div className="u3 u3-cvtabs">
        <button type="button" className="m-btn m-btn-ghost m-btn-sm cv-back" onClick={rec.onClose}>
          <Ic n="back" />
          {crumbs[crumbs.length - 1]?.label ?? "Back"}
        </button>
        {rec.pos && (
          <span className="m-small u3-pos">
            {rec.pos.n} of {rec.pos.of}
            <button type="button" className="m-iconbtn sm plain" aria-label="Previous company" onClick={() => rec.onStep(-1)}>
              <Ic n="back" />
            </button>
            <button type="button" className="m-iconbtn sm plain" aria-label="Next company" onClick={() => rec.onStep(1)}>
              <Ic n="arrow" />
            </button>
          </span>
        )}
      </div>
      {/* One company page: what Merlin knows first, then the full record (its facts, seats, ways in, roles, notes and deal) under it. Each person shows once, in People to target. */}
      <Intel i={i} onRecord={onRecord} crystal={!!rec.crystal}>
        <Ui3HeaderCtx.Provider value={api ? { ...api, top: (h) => <>{h.hosts}</> } : null}>
          {!locked && (
            <h2 className="lt-sec" id="co-record-h">
              Everything on file
            </h2>
          )}
          <Record embedded />
        </Ui3HeaderCtx.Provider>
      </Intel>
    </>
  );
}

/** Down to the full record on the company page. */
function toRecord() {
  document.getElementById("co-record")?.scrollIntoView({ block: "start", behavior: "smooth" });
}

function Intel({ i, onRecord, crystal, children }: { i: CoInfo; onRecord: () => void; crystal: boolean; children?: React.ReactNode }) {
  const c = useApp();
  const me = c.me;
  const id = i.c.id;
  const toast = useToast();
  const ui = useUi();
  useClayBack();
  const acts = useCoActs();
  const t = useTargets();
  const row = t.rows.find((r) => r.i.c.id === id);
  const fit = row?.fit;
  const role = row?.role ?? null;
  const warm = isWarm(row?.warm) ? row!.warm : null;
  const way = useWayIn(i.c.hidden ? null : id);
  const routes0: RouteView[] = useMemo(() => oneRoutePerTarget(way.data?.routes ?? []), [way.data]);
  const [alt, setAlt] = useState(0);
  const [traitsOpen, setTraitsOpen] = useState(false);
  const known = useKnown().known;
  // One list of the people here, the same as the full record's People (coIntel.ts coPeople).
  const all = useMemo(() => coPeople(i, known?.people), [i, known]);
  const people = useMemo(() => all.flatMap((x) => (x.k ? [x.k] : [])), [all]);
  const fn = me.function && me.function !== "Other" ? me.function : null;
  const ordered = useMemo(() => leadersFirst(all), [all]);
  const report = useMemo(() => reportLine(all, fn, me.title ?? null, shown(i.c.cells.employees)), [all, fn, me.title, i.c.cells.employees]);
  const seats = useMemo(() => seatsOf(i, fn), [i, fn]);
  const radar: RadarRow | null = useMemo(() => [...(c.shell.radar.data?.rows ?? []), ...(c.legacy.homeProps.data?.rows ?? [])].find((r) => r.id === id) ?? null, [c.shell.radar.data, c.legacy.homeProps.data, id]);
  // The way in is still on its way: the summary says so until it settles, never an interim answer that flips after load.
  const wayWait = way.data === null && !way.off && !way.failed && !i.c.hidden;
  // The read (lib/read/theRead.ts): who leads the member's function here, what they likely need, who to write to and
  // the member's angle. It reads the page's routes, so the read and the Warm path name one person (Read.path): the
  // route to that person shows first, and a warm path to someone else there is said as the way to them.
  const move0 = c.legacy.homeProps.data?.moves?.list.find((w) => w.id === id) ?? null;
  const read = useMemo(
    () => {
      if (i.c.hidden) return null;
      const h0 = seatWays(seats)[0];
      return readOf({
        c: i.c,
        name: coName(i),
        fn: me.function ?? null,
        me: { proof: me.proof ?? null },
        row: radar,
        way: move0 || !wayWait ? wayForCompany(i, move0, me, () => wayOfRoute(routes0[0] ?? null, h0 ? { name: h0.s.name, member: h0.s.member, now: h0.s.active } : null, role)) : null,
        routes: wayWait ? null : readRoutesOf(routes0),
        now: Date.now(),
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [i, radar, routes0, seats, role, me, wayWait, move0],
  );
  // Who leads the member's function here (the read's, else from the record at a locked company): a gap signal says it.
  const leadSt = useMemo(() => read?.leader ?? leaderOfRec(i.c, fn), [read, i.c, fn]);
  const routes: RouteView[] = useMemo(() => {
    const k = read?.path?.routeId ? routes0.findIndex((r) => r.id === read.path!.routeId) : -1;
    return k > 0 ? [routes0[k], ...routes0.slice(0, k), ...routes0.slice(k + 1)] : routes0;
  }, [routes0, read]);
  const best = routes[0] ?? null;
  const rpath = read?.path ?? null;

  // The closest past client: the member's own seats' companies, by traits shared.
  const like = useMemo(() => {
    let out: { name: string; same: number; of: number } | null = null;
    for (const sid of defaultSeeds(c.infos, me)) {
      if (sid === id) continue;
      const s = c.byId.get(sid);
      if (!s || s.c.hidden) continue;
      const parts = likeParts(profileOf([s]));
      if (!parts.traits.length) continue;
      const same = likeShared(parts, { key: id, i }).length;
      if (!out || same > out.same) out = { name: s.c.name, same, of: parts.traits.length };
    }
    return out;
  }, [c.infos, c.byId, me, id, i]);

  // Need over time: dated facts in the last six months.
  const now = Date.now();
  const events = useMemo(() => {
    const ev: TlEvent[] = [];
    const add = (at: string | null | undefined, t: string, s: string, state?: true) => {
      if (!at) return;
      const iso = at.length === 7 ? `${at}-01` : at.slice(0, 10);
      const ms = Date.parse(`${iso}T12:00:00Z`);
      if (!Number.isFinite(ms) || now - ms > 182 * DAY || ms > now + DAY) return;
      // One marker per day and label: two signals about the same thing never draw two dots.
      if (ev.some((x) => x.at === iso && x.t === t)) return;
      ev.push({ at: iso, t, s, hot: now - ms < 14 * DAY, ...(state ? { state } : {}) });
    };
    // The seats and postings on file first, by the day each happened; Crystal Ball's signal about the same event (a hire
    // that month, a role posted within the week) is the same dot, never drawn twice (acceptance F5).
    const near = (a: string, b: string, days: number) => Math.abs(Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) <= days * DAY;
    const kinds: { at: string; k: "role" | "hire" }[] = [];
    for (const e of i.engs) {
      const f = shown(e.cells.function);
      if (e.opened || e.posted) {
        const at = (e.posted ?? e.opened)!;
        add(at, "Role posted", `${shown(e.cells.role) ?? "An open role"} · from the job posting`);
        kinds.push({ at: at.length === 7 ? `${at}-01` : at.slice(0, 10), k: "role" });
      }
      const start = shown(e.cells.start);
      if (start && !e.opened) {
        add(start, f ? `Fractional ${f} started` : "A fractional seat started", "From seats on file");
        kinds.push({ at: start.length === 7 ? `${start}-01` : start.slice(0, 10), k: "hire" });
      }
    }
    // Raises from SEC filings, by the day each happened (Crystal Ball's funding signal is the same raise: drawn once).
    const raised = i.c.funding?.raises ?? [];
    for (const x of raised) add(x.on, `Raised ${x.amount}`, `${x.round ? `${x.round[0].toUpperCase()}${x.round.slice(1)} · ` : ""}from an ${x.source}`);
    // Who leads the function: a leader no longer listed (an event) and the team page listing nobody (a state), never one
    // read drawn twice (needTimeline.ts). Crystal Ball's gap is that state, so it is not drawn again below.
    for (const m of leaderMarkers(radar?.sigs ?? [], leadSt, fn, now)) add(m.at, m.t, m.s, m.state);
    for (const g of radar?.sigs ?? []) {
      if (g.kind === "departure" || g.kind === "gap") continue;
      const k = g.kind === "role" ? "role" : g.kind === "adjacent" || g.kind === "rehire" ? "hire" : null;
      if ((g.kind === "funding" || g.kind === "second-raise") && raised.length) continue;
      if (k && g.at && kinds.some((x) => x.k === k && near(x.at, g.at!, k === "role" ? 10 : 31))) continue;
      add(g.at, kindLabel(g.kind, fn, leadSt), `${sigShown(g, fn, leadSt).split(" · ")[0]} · from Crystal Ball`);
    }
    return ev.sort((a, b) => a.at.localeCompare(b.at)).slice(-6);
  }, [radar, i, fn, now, leadSt]);

  const fund = fundingOf(i.c);
  // Need reads Crystal Ball's own row for this company (one source, owner audit 2026-12-03): its strength, capped by how
  // recent its signals are (lib/radar/types.ts bandByAge), so this page never says Quiet where Crystal Ball says Strong,
  // or the other way round. Crystal Ball loaded with no row here: quiet. Not loaded yet: a dated fact from the last 30 days.
  const radarDay = c.shell.radar.data?.today ?? new Date(now).toISOString().slice(0, 10);
  const st = radar ? strengthOf(radar, radarDay) : null;
  const sigWords = st ? `Likely: ${st.word}` : null;
  const recentFact = !c.shell.radar.data && events.some((e) => now - Date.parse(`${e.at}T12:00:00Z`) <= SIGNAL_FULL_DAYS * DAY);
  // A full-time role in the member's function on the company's own careers page (lib/read/careers.ts) is hiring now too.
  const ftRole = useMemo(() => (i.c.hidden ? null : rolesOf(i.c, fn).find((r) => r.mine && !r.fractional) ?? null), [i.c, fn]);
  const need = role?.mine || ftRole ? "Hiring now" : role ? "Hiring" : sigWords ?? (recentFact ? "An early signal" : i.c.friendly.fractional ? "Hired fractionals before" : "Quiet for now");
  // The headline names the company (never a bare "It"): a locked company with no shown name reads "This company".
  const unnamed = i.c.hidden && !i.c.shownName;
  const who = unnamed ? "This company" : coName(i);
  // The same inside a sentence ("No sign this company is hiring yet"): a name keeps its capitals, the locked label does not.
  const whoMid = unnamed ? "this company" : who;
  const needHead = role?.mine || ftRole
    ? `${who} is hiring in your function now`
    : role
      ? `${who} is hiring now`
      : st
        ? st.word === "High"
          ? `${who} is likely to hire soon`
          : st.word === "Medium"
            ? `${who} may hire soon`
            : `An early sign ${whoMid} may hire`
        : recentFact
          ? `An early sign ${whoMid} may hire`
          : `No sign ${whoMid} is hiring yet`;
  const firstSig = radar?.sigs?.[0] ?? null;
  const needLine = role ? role.title : ftRole ? ftRole.title : radar ? oppTitle(radar, fn, leadSt) : i.c.friendly.fractional ? plural(i.c.friendly.fractional, "fractional hire") : "No signal yet";
  const via = best?.nodes.find((n) => n.role === "person");
  /** The route's first person is a fellow fractional on Merlin (not someone the member knows). */
  const viaFellow = !!via && best?.src === "fellow";
  // The fractionals who held seats here, as ways in: not one already on the route drawn.
  const onRoute = new Set((best?.nodes ?? []).map((n) => nameKey(n.label)));
  const sways = seatWays(seats).filter((w) => !w.s.name || !onRoute.has(nameKey(w.s.name)));
  // The way in, by the one decision Home and Crystal Ball share (lib/wayIn.ts).
  // Only a fractional who works there now, by name, leads a note to who decides (lib/wayIn.ts thereNow).
  const wayKind = companyWayKind(best, sways.length, sways.some((w) => !!w.s.name && w.s.active));
  const steps = noPathSteps(i, report);

  const addPipe = async () => {
    const res = await acts.addPipe(id);
    // While Day 1's card shows the step (day1On), the card says it: no toast over it.
    if (!day1On || !res.ok) pipeAddedToast(toast, res, { id, openCompany: c.openCompany, draft: () => openDraft() });
  };
  // Once something went out, an intro was asked for, or the company is won: the deal's own next step, never a first note again.
  const deal = useDeal(id);
  const record = useRecord(i.c.hidden ? null : id);
  const [stepOpen, setStepOpen] = useState(false);
  const live = (pastTarget(deal) || !!askedOf(deal)) && !["lost", "notnow"].includes(deal!.stage);
  const ask = () => (live ? setStepOpen(true) : (setWarmFocus(id, true), c.openPage("warm")));
  // The page's one Draft a note (owner beta notes 2026-12-04: the top button and the one lower down must do the same, and
  // open the note at once): to the person a direct way in ends at when they are named, else who decides on file, else a
  // note to whoever decides. The same sheet every other Draft a note to them opens.
  const tail = best && best.between === 0 ? best.nodes[best.nodes.length - 1] ?? null : null;
  const tailRef: PersonRef | null = tail && !tail.locked && !tail.company ? { companyId: id, label: tail.label, named: true, sub: tail.sub, how: [best!.chain] } : null;
  const leaderRef = steps.draftTo ? refOf(i, steps.draftTo) : null;
  const readPerson = read?.approach.personId ? all.find((x) => x.p?.id === read.approach.personId) ?? null : null;
  const readRef = readPerson ? refOf(i, readPerson) : null;
  // One person, one story: a direct route's last person stands in only when they are the person the read names.
  const tailOk = !rpath || !tailRef || (tailRef.label ?? "").trim().split(/\s+/)[0] === rpath.to;
  const draftRef = readRef ?? (tailOk ? tailRef : null) ?? leaderRef;
  const [noteTo, setNoteTo] = useState<PersonRef | "company" | null>(null);
  const openDraft = () => (live ? setStepOpen(true) : setNoteTo(draftRef ?? "company"));
  /** The company is still locked for the member: its main button is Unlock, and the tiles offer no move of their own. */
  const tileLocked = !!i.c.hidden || (!!i.c.found && !i.c.unlocked);
  const draftFirst = draftRef?.named && draftRef.label ? draftRef.label.trim().split(/\s+/)[0] : null;
  // Sent here by the journey on Home: "draft" opens the note at once, "email" goes to who decides, where their email is found.
  const peopleRef = useRef<HTMLDivElement>(null);
  const evRef = useRef<HTMLDivElement>(null);
  // Opportunity evidence (lib/opportunity.ts): the five parts, what is confirmed, and the next step, from this page's own
  // way in (its best route, else a fractional who held a seat, else an open role). Waits for the way in to settle.
  // One of today's moves: the move's own way in, as Home shows it (oppView.ts wayForCompany), so the two never disagree.
  const move = c.legacy.homeProps.data?.moves?.list.find((w) => w.id === id) ?? null;
  const opp = useMemo(
    () =>
      fit && !fit.client && (move || !wayWait)
        ? oppOfCompany(i, move ? ((c.legacy.homeProps.data?.rows ?? []).find((r) => r.id === id) ?? move.row) : radar, wayForCompany(i, move, me, () => wayOfRoute(i.c.hidden ? null : best, !i.c.hidden && sways[0] ? { name: sways[0].s.name, member: sways[0].s.member, now: sways[0].s.active } : null, role)), me)
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [i, radar, best, sways.length, role, me, !!fit, fit?.client, wayWait, move],
  );
  // Day 1 (lib/day1.ts): opening a company the member has a warm way into is step 3; the first one holds steps 4 to 7.
  const [day1Open, setDay1Open] = useState(false);
  const day1Ref = useRef<HTMLDivElement>(null);
  const journeyNext = c.start.journey.next?.key ?? null;
  useEffect(() => {
    if (!warm || i.c.hidden || me.started?.explored) return;
    void c.act({ type: "journeyMark", what: "explore", companyId: id }, { quiet: true, silentError: true }).then((r) => (r.ok ? c.refresh() : undefined));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, !!warm, i.c.hidden]);
  const day1Here = !i.c.hidden && !(!!i.c.found && !i.c.unlocked) && (me.day1?.company === id || (!me.day1?.company && !!warm && isDay1Step(journeyNext)));
  // Day 1's steps 4 to 7 showing here: the card's button is the page's one lime, the header's main button goes grey.
  const day1On = day1Here && isDay1Step(journeyNext);
  const leadBtn = day1On ? "m-btn m-btn-secondary" : "m-btn m-btn-primary";
  useEffect(() => {
    if (!fit) return;
    const k = takeCompanyIntent(id);
    if (k === "day1") {
      setDay1Open(true);
      requestAnimationFrame(() => requestAnimationFrame(() => day1Ref.current?.scrollIntoView({ block: "start", behavior: "smooth" })));
      return;
    }
    if (k === "evidence") {
      requestAnimationFrame(() => requestAnimationFrame(() => evRef.current?.scrollIntoView({ block: "start", behavior: "smooth" })));
      return;
    }
    if (i.c.hidden) return;
    if (k === "draft") openDraft();
    if (k === "email") requestAnimationFrame(() => peopleRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, !!fit]);
  const size = shown(i.c.cells.employees);
  const stage = shown(i.c.cells.revenue);
  // Each fact once (F30): a locked company's line already carries its size and revenue.
  const line = coLine(i);
  const sub = [line, size && !line.includes(size) ? `${withCommas(size)} people` : null, stage && !line.includes(stage) ? stage : null].filter(Boolean).join(" · ");
  const ind = shown(i.c.cells.industry);
  // The same line as `sub`, fact by fact, each with the field it comes from (null: a region, not a fact to fix).
  const hqV = shown(i.c.cells.hq);
  // The website as its bare domain ("acme.com"), and the LinkedIn page as a link that opens it.
  const siteV = (() => {
    const w = shown(i.c.cells.website);
    const k = w ? siteKey(w) : null;
    return k && !k.includes("/") ? k : null;
  })();
  const liV = (() => {
    const k = linkedinKey(shown(i.c.cells.linkedin));
    return k ? `https://www.${k}` : null;
  })();
  const headFacts: { text: string; field: string | null }[] = [
    ...line.split(" · ").filter(Boolean).map((t) => ({ text: t, field: t === ind ? "industry" : hqV && t === hqV.split(",")[0].trim() ? "hq" : null })),
    ...(size && !line.includes(size) ? [{ text: `${withCommas(size)} people`, field: "employees" }] : []),
    ...(stage && !line.includes(stage) ? [{ text: stage, field: "revenue" }] : []),
  ];

  // The next step toward breaking in, once the company is in the member's targets: an intro when someone stands in
  // between, a word with the person they know when that person decides, else a note to who decides.
  const next: { kind: "intro" | "talk" | "draft"; label: string } =
    (best && best.between > 0) || (!best && warm)
      ? { kind: "intro", label: "Request an intro" }
      : best && best.src !== "direct"
        ? { kind: "talk", label: role ? "Discuss opportunity" : RECONNECT_SAY }
        : { kind: "draft", label: draftFirst ? `Draft a note to ${draftFirst}` : "Draft a note" };
  const inLime = !tileLocked && !!row?.inPipe;
  const [referOpen, setReferOpen] = useState(false);
  const shareLink = useShareCompany(id);
  // Everything that is not the one lime button, in the one order (coActs.ts): Draft a note, Request an intro, Refer it;
  // then Watch and Copy link. The lime button's own move is not repeated here.
  const moreItems: MenuItem[] = [
    ...(!tileLocked && !live && !(inLime && next.kind === "draft") ? [{ icon: "mail" as const, label: CO_ACT_WORDS.draft, act: "draft", onClick: openDraft }] : []),
    ...(!tileLocked && next.kind === "intro" && !inLime ? [{ icon: "route" as const, label: "Request an intro", sub: "Who can introduce you, on Warm Paths", onClick: ask }] : []),
    ...(!tileLocked && next.kind === "talk" && !inLime ? [{ icon: "send" as const, label: next.label, onClick: openDraft }] : []),
    { icon: "send" as const, label: "Refer it to a fractional", sub: "Not your fit?", act: "refer", onClick: () => setReferOpen(true) },
    { icon: i.c.following ? "check" : "bell", label: i.c.following ? "Stop watching" : "Watch it", sub: i.c.following ? "You are watching it" : "Merlin tells you when it moves", onClick: () => void acts.follow(id, !i.c.following) },
    { icon: "link", label: "Copy link", sub: "Whoever opens it sees the company described, never named", disabled: shareLink.busy, onClick: () => void shareLink.share() },
  ];

  if (!fit) return <Wait line="Loading the company" shape="record" />;
  return (
    <PageShell template="record">
      <div className="u3-wrap">
        {/* The header (owner 2026-12-11, Figma "Company page" 16:5, 16:273, 16:247): logo, name, one line of facts, ONE
            lime button and everything else in the More menu. Step 1 toward breaking in is Add to targets; once it is
            in the member's targets the header says so and the lime button is the next step. */}
        <header className="cv-h">
          <CoLogo i={i} s={64} />
          <div className="cv-t">
            <div className="cv-name">
              <h1 className="m-display" tabIndex={-1}>
                {coName(i)}
              </h1>
              {role && !tileLocked ? (
                <span className="cv-hire" data-hiring-now>
                  <Chip kind="gold" sm>
                    Hiring now
                  </Chip>
                </span>
              ) : null}
            </div>
            <p className="m-sub" data-head-facts>
              {/* Each fact under the name (industry, headquarters, size, revenue) opens its fact sheet: confirm it, fix it or
                  report it right where the member sees it (fresh-eyes fix-company-fact-1). */}
              {i.c.hidden
                ? sub
                : headFacts.map((f, k) => (
                    <span key={f.field ?? k}>
                      {k > 0 && " · "}
                      {f.field ? (
                        <FactTap companyId={i.c.id} field={f.field} cell={i.c.cells[f.field]} pencil="hover">
                          {f.text}
                        </FactTap>
                      ) : (
                        f.text
                      )}
                    </span>
                  ))}
              {/* Its website, to open in a new tab, and its LinkedIn page (owner, Dec 16, 2026: "Where is their website URL on
                  page?"). The website takes a fix like any fact: the pencil beside it. */}
              {!i.c.hidden && siteV && (
                <span data-head-site>
                  {" · "}
                  <a className="cv-site" href={`https://${siteV}`} target="_blank" rel="noopener noreferrer">
                    {siteV}
                  </a>
                  <FactTap companyId={i.c.id} field="website" cell={i.c.cells.website} pencil="hover" only>
                    {`Website: ${siteV}`}
                  </FactTap>
                </span>
              )}
              {!i.c.hidden && liV && (
                <span data-head-linkedin>
                  {" · "}
                  <a className="cv-li" href={liV} target="_blank" rel="noopener noreferrer">
                    LinkedIn
                  </a>
                </span>
              )}
              {i.c.unconfirmed ? (
                <span className="cv-checked" data-checked data-unconfirmed>
                  {" · "}
                  Unconfirmed
                </span>
              ) : checkedWords(i.c.checkedAt) ? (
                <span className="cv-checked" data-checked>
                  {" · "}
                  {checkedWords(i.c.checkedAt)}
                </span>
              ) : null}
            </p>
            {!i.c.hidden && i.c.warm && (
              <p className="m-small" data-warm-open={i.c.warm}>
                {WARM_OPEN_WORDS[i.c.warm]}
              </p>
            )}
          </div>
          <div className="cv-acts">
            {tileLocked ? (
              <UnlockCoButton i={i} crystal={crystal} />
            ) : !row?.inPipe ? (
              // Step 1: the company goes into the member's targets (the pipeline's first stage, Target).
              <button type="button" className={leadBtn} data-co-act="pipeline" onClick={() => void addPipe()}>
                <Ic n="target" />
                {CO_ACT_WORDS.pipeline}
              </button>
            ) : (
              <>
                <span className="m-btn m-btn-done" data-co-act="pipeline" data-in-targets>
                  <Ic n="check" />
                  {dealWord(deal)}
                </span>
                {live || record ? (
                  // The one next step (lib/company/record.ts): the same person and words as every page.
                  <button type="button" className={leadBtn} onClick={() => setStepOpen(true)} data-next-step={record?.nextStep.key ?? "deal"} data-draft-note>
                    <Ic n="send" />
                    {stepWords(record, deal) ?? "Open the deal"}
                  </button>
                ) : next.kind === "intro" ? (
                  <button type="button" className={leadBtn} onClick={ask}>
                    <Ic n="send" />
                    Request an intro
                  </button>
                ) : next.kind === "talk" ? (
                  // The person the member knows decides: talk to them, never an intro to themself. The note opens here, the
                  // same one The read's "Write to" opens (button audit #11: this one once left for Warm Paths).
                  <button type="button" className={leadBtn} onClick={openDraft} data-draft-note>
                    <Ic n={role ? "cal" : "send"} />
                    {/* The old one-word label said nothing of what the button does (fix3 #10): it opens the drafted catch-up note. */}
                    {next.label}
                  </button>
                ) : (
                  // A cold note, nobody in between, or no path yet: the note opens here, at once (never a trip to Warm Paths).
                  <button type="button" className={leadBtn} onClick={openDraft} data-draft-note>
                    <Ic n="mail" />
                    {next.label}
                  </button>
                )}
              </>
            )}
            <RowMenu label={`More for ${coName(i)}`} className="cv-more" items={moreItems} />
          </div>
        </header>
        {referOpen && <PassButton company={id} from="record" open onClose={() => setReferOpen(false)} />}
        {/* Day 1's steps 4 to 7 (Day1.tsx). */}
        {day1Here && <div ref={day1Ref}><Day1Company i={i} warm={warm} role={role?.title ?? null} onPipe={addPipe} open={day1Open} /></div>}
        {/* The short facts, right under the header (owner, Dec 15, 2026). */}
        {!tileLocked && <KeyFacts i={i} onAll={toRecord} />}
        {/* The read (lib/read/theRead.ts), right under the short facts: who leads, the likely need, who to approach, your angle. */}
        {read ? <TheRead read={read} draftTo={draftFirst} onDraft={tileLocked || live ? null : openDraft} onWhoLeads={tileLocked ? null : () => ui.openAdd({ companyId: id, mode: "person" })} /> : null}

        <div className="cv-sum">
          <div className="cv-cell">
            {fit.client ? (
              <>
                <span className="cv-ic forest">
                  <Ic n="check" />
                </span>
                <div>
                  <p className="m-eyebrow forest">{fit.client.current ? "Your client" : "Past client"}</p>
                  <b>{fit.client.words}</b>
                  <span className="m-small">Your own clients are not fit-scored</span>
                </div>
              </>
            ) : (
              <>
                <FitRing fit={fit} lg />
                <div>
                  <p className="m-eyebrow forest">Fit</p>
                  <b>{fitCountWhy(fit)}</b>
                  {fit.of || fit.asked ? <span className="m-small">{fit.of ? fit.band : "Enrich what is missing to see it"}</span> : null}
                </div>
              </>
            )}
          </div>
          <div className="cv-cell">
            <span className="cv-ic gold">
              <Ic n="brief" />
            </span>
            <div>
              <p className="m-eyebrow gold">Need</p>
              <b>
                <NeedTip tip={tileLocked ? null : read?.needTip ?? null}>{need}</NeedTip>
              </b>
              <span className="m-small">{needLine}</span>
            </div>
          </div>
          <div className="cv-cell">
            <span className="m-stack">
              {people.length ? people.slice(0, 3).map((p) => <Av key={p.key} name={p.name} s={38} />) : via ? <Av name={via.label} s={38} hid={via.locked} /> : <Av name="" s={38} hid />}
            </span>
            <div>
              <p className="m-eyebrow">Network</p>
              <b>{people.length ? `${people.length} there` : wayWait ? "Looking" : via && !viaFellow ? `Through ${via.label.split(" ")[0]}` : "Nobody there yet"}</b>
              {/* A line that names an action is the action (fix3 #10): Connect your network opens the picker, here. */}
              {people.length || wayWait || via || i.c.hidden ? (
                <span className="m-small">{people.length ? people[0].title ?? "Someone you know" : wayWait ? "One moment" : viaFellow ? `A fellow fractional, ${via!.locked ? "on Merlin" : via!.label.split(" ")[0]}, can help` : via ? "Someone you know knows them" : "Shows once the company is open"}</span>
              ) : (
                <span className="m-small cv-cell-act">
                  <ConnectContacts className="m-link" />
                </span>
              )}
            </div>
          </div>
          <div className="cv-cell">
            <span className="cv-ic co">
              <Ic n="route" />
            </span>
            <div>
              <p className="m-eyebrow cobalt">Warm path</p>
              {wayWait ? (
                <>
                  <b data-way-wait>Finding your way in</b>
                  <span className="m-small" role="status">
                    One moment
                  </span>
                </>
              ) : live && !tileLocked ? (
                <>
                  <b data-way-deal>{dealWord(deal)}</b>
                  <span className="m-small cv-cell-act">
                    <button type="button" className="m-link" data-way-go onClick={() => setStepOpen(true)}>
                      {stepWords(record, deal) ?? "Open the deal"}
                    </button>
                  </span>
                </>
              ) : rpath && !tileLocked ? (
                // The read names one person (Read.path): the Warm path is the way to them, never a second name beside it.
                <>
                  <b data-way-kind={wayKind} data-read-path={rpath.kind}>
                    {rpath.head}
                  </b>
                  <span className="m-small cv-cell-act">
                    <button type="button" className="m-link" data-way-go onClick={rpath.kind === "cold" || rpath.kind === "know" ? openDraft : ask}>
                      {rpath.act}
                    </button>
                  </span>
                </>
              ) : (
                <>
                  <b data-way-kind={wayKind}>{wayKind === "buyer" ? WAY_IN_WORDS.buyer : wayKind === "know" ? "Who decides, in your network" : wayKind === "intro" ? (best!.between === 1 ? "1 introduction" : `${best!.between} introductions`) : wayKind === "holder" ? WAY_IN_WORDS.holder : "Three next steps"}</b>
                  {best && !tileLocked && wayKind !== "holder" ? (
                    // "Write to Dana" read as a button and did nothing: it is one now, the same move as the page's main button.
                    <span className="m-small cv-cell-act">
                      <button type="button" className="m-link" data-way-go onClick={best.between > 0 ? ask : openDraft}>
                        {best.short}
                      </button>
                    </span>
                  ) : (
                  <span className="m-small">{best && wayKind !== "holder" ? best.short : sways.length ? (sways[0].s.name ? `${sways[0].s.name.split(" ")[0]} held a seat there` : "A fractional who held a seat there") : "No warm path yet"}</span>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        <div ref={evRef} className="cv-ev-anchor">
          {opp ? (
            <Evidence
              opp={opp}
              who={who}
              locked={tileLocked}
              watching={!!i.c.following}
              onWatch={() => void acts.follow(id, true)}
              onNext={tileLocked ? null : opp.next.kind === "intro" || opp.next.kind === "holder" ? ask : openDraft}
            />
          ) : null}
        </div>

        <div ref={peopleRef} className="cv-people-anchor" data-people-anchor>
          <PeoplePanel i={i} list={ordered} line={report} fn={fn} ways={seatWays(seats)} onRecord={onRecord} />
        </div>

        <div className="cv-grid">
          <ClosestProofCard i={i} />
          <section className="m-panel m-tabbed">
            <div className="m-panel-h">
              <div>
                <p className="m-eyebrow tab forest">{fit.client ? "Your client" : "Ideal client match"}</p>
                <h2 className="m-h3" style={{ marginTop: 8 }}>
                  {fit.client ? fit.client.words : fit.of ? fitCount(fit) : fit.asked ? "Nothing on file to compare yet" : "No ideal client yet"}
                </h2>
                {fit.of > 0 && !fit.client && <p className="m-sub">{fitSentence(fit).replace(/\.$/, "")}</p>}
              </div>
            </div>
            <div className="m-panel-b">
              {fit.client ? (
                <>
                  <HowThis>Fit is for companies you could win, so your own client is never scored. What {coName(i)} has in common with your other clients shapes your ideal client.</HowThis>
                  <button type="button" className="m-btn m-btn-ghost m-btn-sm evb" onClick={c.openProfile}>
                    See your ideal client
                    <Ic n="arrow" />
                  </button>
                </>
              ) : (
                <>
                  {fit.of > 0 ? (
                    <div className="fitrow">
                      <Traits n={fit.n} of={fit.of} />
                    </div>
                  ) : !fit.asked ? (
                    <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={c.openProfile}>
                      Set your ideal client
                    </button>
                  ) : null}
                  {like && (
                    <div className="fitrow">
                      <Traits n={like.same} of={like.of} am />
                      <span>
                        <b>
                          {like.same} of {like.of}
                        </b>{" "}
                        like {like.name}, your past client
                      </span>
                    </div>
                  )}
                  {fit.traits.length > 0 && (
                    <table className="m-compare fitcmp">
                      <thead>
                        <tr>
                          <th>Your ideal client</th>
                          <th>{coName(i)}</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {(traitsOpen ? fit.traits : fit.traits.slice(0, 5)).map((tr) => (
                          <tr key={tr.key} className={tr.unknown ? "none" : undefined}>
                            <td>{tr.label}</td>
                            <td>
                              {tr.unknown ? (
                                <>
                                  {NOT_ON_FILE}
                                  {" · "}
                                  <EnrichBtn i={i} field={tr.fact ?? null} onRecord={onRecord} />
                                </>
                              ) : i.c.hidden ? (
                                tr.value
                              ) : (
                                // The value opens its fact sheet: confirm it, fix it or report it.
                                <FactTap companyId={i.c.id} field={ICP_FACT[tr.key]} cell={i.c.cells[ICP_FACT[tr.key]]} of={ICP_FACT[tr.key] === "hq" ? "headquarters" : undefined}>
                                  {tr.value}
                                </FactTap>
                              )}
                            </td>
                            <td>
                              {tr.unknown ? (
                                <span className="m-small" title="A fact not on file is not matched yet, never a miss. Add it and the count can rise.">
                                  {NOT_SCORED}
                                </span>
                              ) : (
                                <span className={`m-check${tr.on ? "" : " no"}`} role="img" aria-label={tr.on ? "Matches" : "Doesn't match"}>
                                  <Ic n={tr.on ? "check" : "x"} />
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {fit.traits.length > 5 && (
                    <button type="button" className="m-btn m-btn-ghost m-btn-sm evb" aria-expanded={traitsOpen} onClick={() => setTraitsOpen((x) => !x)}>
                      {traitsOpen ? "Show fewer" : `See all ${fit.traits.length} criteria`}
                      <Ic n="down" />
                    </button>
                  )}
                </>
              )}
              <p className="m-eyebrow fitsig-h">Buying signals</p>
              <ul className="fitsig">
                {fit.signals.map((g) => (
                  <li key={g.key} className={g.on ? "on" : undefined}>
                    <Ic n={g.on ? "check" : "x"} />
                    <span>
                      <b>{g.label}</b>
                      <small>{g.value}</small>
                    </span>
                  </li>
                ))}
              </ul>
              {!fit.client && <HowThis>{FIT_FOOT}</HowThis>}
            </div>
          </section>

          <section className="m-panel m-tabbed">
            <div className="m-panel-h">
              <div>
                <p className="m-eyebrow tab gold">Need over time</p>
                <h2 className="m-h3" style={{ marginTop: 8 }}>
                  {needHead}
                </h2>
              </div>
              {role && (
                <Chip kind="gold" sm dot>
                  Hiring now
                </Chip>
              )}
            </div>
            <div className="m-panel-b">
              <OpenRoles i={i} />
              {events.length ? (
                <>
                  <Timeline events={events} />
                  <p className="m-small">Point at or tap a signal to see where it came from.</p>
                </>
              ) : (
                <p className="m-sub">{firstSig ? `${sigLine(firstSig.line, sigWhen(firstSig, radarDay)).replace(/\.$/, "")}.` : "No dated signals on file in the last six months."}</p>
              )}
              {fund && (
                <div className="cv-fund">
                  <p className="m-eyebrow">Funding</p>
                  <p className="cv-fund-last">{fund.last}</p>
                  <ul>
                    {fund.lines.map((l, k) => (
                      <li key={k} className="m-small">
                        {l}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>

          <section className="m-panel m-tabbed">
            <div className="m-panel-h">
              <div>
                <p className="m-eyebrow tab forest">Who you know</p>
                <h2 className="m-h3" style={{ marginTop: 8 }}>
                  {people.length ? (people.length === 1 ? "You know someone there" : `You know ${numWord(people.length).toLowerCase()} people there`) : viaFellow ? "A fellow fractional can help" : best && best.between > 0 ? "Someone you know can introduce you" : "No warm contact yet"}
                </h2>
              </div>
            </div>
            <ul className="m-list cv-people">
              {people.map((p) => {
                const band = relOfWarmth(p.warmth);
                const from = p.src.map((s) => SRC_WORDS[s]).filter(Boolean).join(" and ");
                return (
                  <li key={p.key} style={{ "--cols": "minmax(0,1fr) auto" } as CSSProperties}>
                    <PersonBtn r={{ companyId: id, knownKey: p.key, recordId: all.find((x) => x.k?.key === p.key)?.p?.id ?? p.record, label: p.name, named: true }} className="m-person">
                      <Av name={p.name} s={42} />
                      <span>
                        <b>{p.name}</b>
                        <small>{[p.title, p.why].filter(Boolean).join(" · ")}</small>
                      </span>
                    </PersonBtn>
                    {band && <RelChip band={band} from={`${p.last ? `Last ${(p.lastKind ?? "touch").toLowerCase()}: ${agoWords(p.last)?.toLowerCase()}. ` : ""}From ${from || "your own sources"}.`} />}
                  </li>
                );
              })}
              {/* Someone on a route who works elsewhere (a fellow fractional, an introducer) is on the route, under How you get in: this list is the people here. */}
              {!people.length && (best || sways.length > 0) && (
                <li style={{ "--cols": "1fr" } as CSSProperties}>
                  {!i.c.hidden && <ConnectContacts className="m-btn m-btn-primary" />}
                </li>
              )}
              {!people.length && !best && !sways.length && (
                <li style={{ "--cols": "1fr" } as CSSProperties} data-warm-empty>
                  {i.c.hidden ? <span className="m-sub">Who you know here shows once the company is open.</span> : <ConnectContacts className="m-btn m-btn-primary" />}
                </li>
              )}
            </ul>
          </section>

          {/* How you get in (WayIn.tsx): warm first, a cold note said as one, never counted as a way in. */}
          <WayInCard
            i={i}
            companyId={id}
            company={coName(i)}
            routes={routes}
            way={way.data}
            waiting={way.data === null && !way.off && !way.failed && !i.c.hidden}
            sel={alt}
            onSel={setAlt}
            sways={sways}
            steps={steps}
            report={report}
            fn={fn}
            onDraft={openDraft}
            // A route with nobody of the member's own to write to: its drafted ask on Warm Paths (the full path, the ask open).
            onAsk={() => (setWarmFocus(id, true), c.openPage("warm"))}
            onFull={() => (setWarmFocus(id), c.openPage("warm"))}
            onRecord={onRecord}
            readPath={tileLocked ? null : rpath}
            readTitle={read?.approach.title ?? null}
          />
          {/* Warm paths from your history (app/post/history): a backer shared with a seat, someone you worked with here, and every backer. Nothing with the switches off. */}
          {!i.c.hidden && <HistoryWayRows coId={id} />}
          {!i.c.hidden && <HistoryBackers coId={id} name={coName(i)} />}
        </div>
        {/* With a peer (Refer it to a fractional, Team up), right after the way in: the Full record tab's own section, never both on one screen (the tabs show one at a time). */}
        <PeerSection
          i={i}
          card
          offer={{
            wayIn: !!best || !!warm,
            wayWait,
            holder: ((h) => (h ? h.split(" ")[0] : null))(seats.find((x) => x.member && !x.you && !x.rival && x.name)?.name ?? null),
            onAsk: () => document.querySelector<HTMLElement>("[data-seats-panel]")?.scrollIntoView({ behavior: "smooth", block: "start" }),
            quiet: day1On,
          }}
        />
        <SeatsPanel i={i} seats={seats} ways={sways} onRecord={onRecord} />
      </div>
      {children}
      {stepOpen && <NextStepSheet id={id} rec={record} onClose={() => setStepOpen(false)} />}
      {noteTo === "company" && <CompanyNoteSheet i={i} radar={radar} onClose={() => setNoteTo(null)} />}
      {noteTo && noteTo !== "company" && <PersonDraftSheet r={noteTo} onClose={() => setNoteTo(null)} onNone={() => setNoteTo("company")} />}
    </PageShell>
  );
}

/** A fit criterion not on file: Enrich in place (the fact editor), and what adding it earns now. */
function EnrichBtn({ i, field, onRecord }: { i: CoInfo; field: string | null; onRecord: () => void }) {
  const c = useApp();
  const ui = useUi();
  const ref = useRef<HTMLButtonElement>(null);
  const earn = !i.c.hidden && field ? earnOf(c.me, { entity: "company", field, companyId: i.c.id, own: cardCo(i).own }) : null;
  return (
    <button
      ref={ref}
      type="button"
      className="m-give sm"
      {...earnMark(earn === "credit" ? earnAmt(earn) : null, "Enrich")}
      title={earn === "later" ? `Add what you know and ${EARN_WORDS.later}` : earn ? ENRICH_TIP : "Add what you know. It earns no credit today."}
      onClick={() => (field && !i.c.hidden && ref.current ? ui.edit(ref.current, { entity: "company", id: i.c.id, field }) : onRecord())}
    >
      <Ic n="plus" />
      Enrich
    </button>
  );
}

/** The day a role was posted, as a date ("Nov 12, 2026"). */
const postedOn = (d: string | null) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : null);

/**
 * The open roles behind the signal (owner beta 2026-12-03): each with its posted date, function and seniority where known,
 * and its stored posting, one tap away. A role at a locked company shows its free facts; its posting opens with the company.
 */
function OpenRoles({ i }: { i: CoInfo }) {
  const roles: OpenRoleLine[] = useMemo(() => openRolesOf(i), [i]);
  if (!roles.length) return null;
  return (
    <div className="cv-roles" data-open-roles>
      <p className="m-eyebrow gold">{roles.length === 1 ? "Open role" : "Open roles"}</p>
      <ul className="m-list">
        {roles.map((r) => {
          const lvl = seniorityOf(r.title);
          const meta = [r.posted ? `${r.boardDay ? "Posted" : "Seen"} ${postedOn(r.posted)}` : null, r.fn, lvl, r.rate].filter(Boolean).join(" · ");
          return (
            <li key={r.id} data-open-role={r.id}>
              <span className="cv-role-t">
                <b>{r.title}</b>
                {meta && <small>{meta}</small>}
              </span>
              {r.href ? (
                <a className="m-btn m-btn-secondary m-btn-sm" href={r.href} target="_blank" rel="noopener noreferrer" data-posting>
                  <Ic n="link" />
                  The posting
                </a>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Timeline({ events }: { events: TlEvent[] }) {
  const W = 520;
  const H = 150;
  const L = 14;
  const R = W - 14;
  const y = 68;
  const now = Date.now();
  const span = 182 * DAY;
  const x = (at: string) => L + ((Date.parse(`${at}T12:00:00Z`) - (now - span)) / span) * (R - L);
  const months: { m: string; x: number }[] = [];
  for (const k of [5, 3, 1]) {
    const d = new Date(now);
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - k);
    months.push({ m: d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }), x: x(d.toISOString().slice(0, 10)) });
  }
  // Labels never sit on each other (owner beta 2026-12-03: same-day signals stacked "44 WEEKS AGO" twice): each label goes
  // above or below its dot, whichever side has room, and a dot with no room left keeps its own hint (point at or tap it).
  const GAP = 150;
  const last = { up: -Infinity, down: -Infinity };
  const sorted = [...events].sort((a, b) => a.at.localeCompare(b.at));
  // Markers on the same day or close together are spread apart, so two never sit on each other.
  const xs = spreadX(sorted.map((e) => x(e.at)), L + 10, R - 10, 24);
  const placed = sorted
    .map((e, k) => {
      const cx = xs[k];
      const pref: "up" | "down" = k % 2 === 0 ? "up" : "down";
      const other: "up" | "down" = pref === "up" ? "down" : "up";
      const side = cx - last[pref] >= GAP ? pref : cx - last[other] >= GAP ? other : null;
      if (side) last[side] = cx;
      return { e, cx, up: (side ?? pref) === "up", label: !!side };
    });
  return (
    <div className="tl">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Signals at this company over six months">
        <rect x={R - 26} y="8" width="32" height={H - 30} rx="12" className="rv-band" />
        <line x1={L} x2={R} y1={y} y2={y} className="rv-base" />
        {months.map((m) => (
          <text key={m.m} className="rv-m" x={m.x.toFixed(1)} y={H - 4} textAnchor="middle">
            {m.m}
          </text>
        ))}
        <text className="rv-m now" x={R} y={H - 4} textAnchor="end">
          Now
        </text>
        {placed.map(({ e, cx, up, label }, k) => {
          const r = e.hot ? 10 : 7;
          const anchor = cx > W - 90 ? "end" : cx < 90 ? "start" : "middle";
          const tx = anchor === "end" ? cx + 10 : anchor === "start" ? cx - 10 : cx;
          const ago = agoWords(e.at) ?? "";
          // Each marker says when by its day ("Nov 25"); how long ago is in its tooltip.
          const day = dayWords(e.at, now);
          const tip = <title>{`${e.t} · ${day}. ${ago}. ${e.s}`}</title>;
          return (
            <g key={k} data-tl-kind={e.state ? "state" : "event"}>
              <line x1={cx} x2={cx} y1={up ? y - 34 : y + r} y2={up ? y - r : y + 26} className="tl-stem" />
              {e.hot && !e.state && <circle cx={cx} cy={y} r="18" className="rv-glow" />}
              {e.state ? (
                // A state seen on a read (their team page lists nobody): a square, never a dot like an event.
                <rect x={cx - r} y={y - r} width={r * 2} height={r * 2} rx="2" className="rv-dot rv-state" tabIndex={0} aria-label={`${e.t}, ${day}`}>
                  {tip}
                </rect>
              ) : (
                <circle cx={cx} cy={y} r={r} className={`rv-dot ${e.hot ? "new" : "old"}`} tabIndex={0} aria-label={`${e.t}, ${day}`}>
                  {tip}
                </circle>
              )}
              {label && (
                <>
                  <text className="tl-w" x={tx} y={up ? y - 52 : y + 40} textAnchor={anchor}>
                    {day}
                  </text>
                  <text className="tl-l" x={tx} y={up ? y - 38 : y + 56} textAnchor={anchor}>
                    {e.t.length > 30 ? `${e.t.slice(0, 29)}…` : e.t}
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
