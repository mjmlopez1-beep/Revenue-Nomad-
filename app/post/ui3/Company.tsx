"use client";

/**
 * A company, on one scroll (owner, Dec 22, 2026: "Company page don't do tabs. Clean up what's on the page but keep it one
 * scroll"; the approved mockup). Each thing is said once:
 *
 *   header    the logo, the name, one line of facts, and the More menu
 *   top       where it stands, the next step, the page's one lime button, Not now, and who the way in goes through (Top.tsx)
 *   why now   the signal, its date and the open roles, beside how it matches the member's ideal client (Cards.tsx)
 *   people    everyone, once each (People.tsx)
 *   facts     every fact, beside the member's notes and one history (Cards.tsx)
 *
 * Its status, its person and its next step are the company record's (lib/company/record.ts), the ones every page shows.
 * What a member does now and then sits in the More menu. An old tab or anchor lands on the section that holds it now
 * (pageModel.ts sectionFor). A company locked for the member is described, never named, and its lime button opens it.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import onDemand from "../onDemand";
import { localDay } from "@/lib/localDay";
import type { RouteView } from "@/lib/paths/types";
import { proposalsSoonNow } from "@/lib/soon";
import { linkedinKey, siteKey } from "@/lib/tableFields";
import { withCommas } from "@/lib/withCommas";
import { toTop } from "../../ui/place";
import { post, useToast } from "../../ui/shared";
import { clayTapWaiting } from "../clayClient";
import { referOfferFor } from "../company/referOffer";
import { RecordEnvProvider, recordEnv } from "../company/sections/Record";
import { defaultSeeds, like2Row, profileOf } from "../find/lookalikes";
import { likeParts, likeShared, likeTest, likeTwo, shown, type CoInfo, isHiringRole } from "../model";
import { useKnown } from "../network/usePaths";
import { useWayIn } from "../network/useWays";
import { useMedia } from "../hooks";
import { noteOpened } from "../opened";
import { PassButton, TeamSheet } from "../PeerSheets";
import { openRole as roleOpen } from "../company/sections/env";
import { useAddingTargets, usePipeline } from "../pipelineStore";
import { openLookalikes, takeOpenedHash, useApp } from "../shell/pages";
import { useUi } from "../ui";
import { proposalFor } from "../WriteProposal";
import { coPeople, leadersFirst, seatsOf } from "./coIntel";
import { CO_ACT_WORDS } from "./coActs";
import { takeCompanyIntent } from "./companyIntent";
import { Facts, IdealClient, NotesCard, WhyNow, historyOf, whyRoles } from "./company/Cards";
import { PeopleCard } from "./company/People";
import { SECTIONS, chainOf, saysClient, sectionFor, sectionId, type SectionKey } from "./company/pageModel";
import { LeadOn, useNewLead } from "./work/evidence/proof/LeadOn";
import { TopCardView, type NoteAsk } from "./company/Top";
import { Body5, Head5, Hero5 } from "./look5/Company5";
import { factOf } from "@/lib/look5/why";
import { backFromNote } from "../session/place";
import { liveRecord, useCompanyRecord } from "./company/useRecord";
import { Day1Done, day1DoneFor } from "./Day1";
import { isWarm, setWarmFocus, useCoActs, useTargets } from "./data";
import { PageShell } from "./frames";
import { dealOf } from "./dealState";
import { useUi3Head } from "./head";
import { Ic } from "./icons";
import { setLikeSeed } from "./crystalView";
import { coLine, coName, fitFor } from "./model";
import { CoLogo, RowMenu, Wait, type MenuItem } from "./parts";
import { useClayBack } from "./PersonCard";
import { useShareCompany } from "./ShareButton";
import { toUnlockButton } from "./UnlockCoButton";
import "./company.css";
import "./company/page.css";

const DealSheet = onDemand((loading) => dynamic(() => import("./company/DealSheet").then((m) => m.DealSheet), { ssr: false, loading }));
const Charge = onDemand((loading) => dynamic(() => import("./company/DealSheet").then((m) => m.ChargeSheet), { ssr: false, loading }));

export function Ui3Company() {
  const c = useApp();
  const rec = c.record!;
  const i = rec.info;
  // Opened from a list of companies: it sits under Companies. From another page (Crystal Ball, Warm Paths, Pipeline...): under that page.
  const from = rec.crumbs.filter((x) => x.label !== "Home");
  const pageCrumb = from.length === 1 && !/compan|ideal client|lookalike/i.test(from[0].label);
  const crumbs = pageCrumb ? from : [{ label: "Companies", href: from[from.length - 1]?.href, go: rec.onClose }];
  useUi3Head(crumbs, coName(i));
  return (
    <>
      <div className="u3 u3-cvtabs">
        <button type="button" className="m-btn m-btn-ghost m-btn-sm cv-back" onClick={rec.onClose}>
          <Ic n="back" />
          {crumbs[crumbs.length - 1]?.label ?? "Back"}
        </button>
        {rec.pos && !c.me.look5 && (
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
      <OnePage key={i.c.id} i={i} crystal={!!rec.crystal} focus={rec.focus} pos={rec.pos ?? null} onStep={rec.onStep} />
    </>
  );
}

/** To a section, under the header, when it is on the page. */
function toSection(k: SectionKey, smooth = true) {
  // A section with nothing to show is not on the page: the next one down is where it would be.
  for (const s of SECTIONS.slice(SECTIONS.indexOf(k))) {
    const el = document.getElementById(sectionId(s));
    if (el) return el.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "auto" });
  }
}

function OnePage({ i, crystal, focus, pos, onStep }: { i: CoInfo; crystal: boolean; focus: string | null; pos: { n: number; of: number } | null; onStep: (by: 1 | -1) => void }) {
  const c = useApp();
  const ui = useUi();
  const me = c.me;
  const id = i.c.id;
  const toast = useToast();
  const acts = useCoActs();
  useClayBack();
  // Unlock is the one move at a company the member has not opened: hidden, or named for them and still to buy.
  const locked = !!i.c.hidden || (!!i.c.found && !i.c.unlocked);
  const name = i.c.hidden ? i.c.shownName ?? null : i.c.name;
  const fn = me.function && me.function !== "Other" && me.function !== "Executive" ? me.function : null;
  const pipe = usePipeline(true).view;
  const adding = useAddingTargets().has(id);
  const deal = useMemo(() => dealOf(pipe?.entries, id), [pipe, id]);
  const today = useMemo(() => localDay(), []);
  // Read again when the deal, its asks or the member's record of the company changes.
  const sig = `${c.view?.version ?? ""}|${locked ? 1 : 0}|${deal ? `${deal.stage}.${deal.updatedAt}.${deal.follow}` : ""}|${(pipe?.intros ?? []).filter((x) => x.company === id).map((x) => `${x.id}.${x.status}`).join(",")}`;
  const { record: r0, failed, reload } = useCompanyRecord(id, sig);
  const record = useMemo(() => (r0 ? liveRecord(r0, pipe, adding, today) : null), [r0, pipe, adding, today]);
  const way = useWayIn(i.c.hidden ? null : id);
  const routes: RouteView[] = useMemo(() => way.data?.routes ?? [], [way.data]);
  const known = useKnown().known;
  const all = useMemo(() => leadersFirst(coPeople(i, known?.people)), [i, known]);
  const seats = useMemo(() => seatsOf(i, fn), [i, fn]);
  const radar = useMemo(() => [...(c.shell.radar.data?.rows ?? []), ...(c.legacy.homeProps.data?.rows ?? [])].find((r) => r.id === id) ?? null, [c.shell.radar.data, c.legacy.homeProps.data, id]);
  const roles = useMemo(() => whyRoles(i, fn), [i, fn]);
  const fit = fitFor(i, me);
  const items = useMemo(() => historyOf(i, name, deal, radar, seats, fn, today, undefined, me.look5 ? (g) => factOf(g, today) : undefined), [i, name, deal, radar, seats, fn, today, me.look5]);
  // The member's past client most like it, by the traits they share.
  const like = useMemo(() => {
    let out: { name: string; same: number; of: number } | null = null;
    let best = 0;
    for (const sid of defaultSeeds(c.infos, me)) {
      const s = sid === id ? null : c.byId.get(sid);
      if (!s || s.c.hidden) continue;
      const tokens = profileOf([s], null, !!me.like2);
      if (likeTwo(tokens, !!me.like2)) {
        const r = like2Row({ key: id, i }, tokens);
        if (likeTest(tokens, [], true)({ key: id, i }) && r.shared.length && (!best || r.points > best)) [out, best] = [{ name: s.c.name, same: r.shared.length, of: r.of }, r.points];
        continue;
      }
      // A client read by the new rule goes first: the two counts can't be held against each other.
      if (best) continue;
      const parts = likeParts(tokens);
      const same = parts.traits.length ? likeShared(parts, { key: id, i }).length : 0;
      if (same && (!out || same > out.same)) out = { name: s.c.name, same, of: parts.traits.length };
    }
    return out;
  }, [c.infos, c.byId, me, id, i]);

  const [note, putNote] = useState<NoteAsk>(null);
  // Opened from the people list of the first session: closing the note goes back there.
  const setNote = (n: NoteAsk | null) => (n || !backFromNote(id) ? putNote(n) : undefined);
  const lead = useNewLead(undefined, i.c.id);
  // The whole list of people, open (RN_LOOK5): from the start when the page was opened at one of them.
  const [people, setPeople] = useState(!!focus && !roles.some((r) => i.engs.some((e) => e.id === focus && roleOpen(e) && shown(e.cells.role) === r.title)));
  const [sheet, setSheet] = useState<"refer" | "team" | "deal" | "charge" | null>(null);

  // Counted for Pilot metrics' demand (a locked page opened) and the usage funnel's first open.
  useEffect(() => {
    if (i.c.hidden && !i.c.found) void post({ action: { type: "lockedView", companyId: id } });
    else noteOpened(id, !!ui.me.openAll && !i.c.opened);
  }, [id, i.c.hidden, i.c.found]); // eslint-disable-line react-hooks/exhaustive-deps
  // Opening a company starts at its name; an old tab, anchor or focus lands on the section that holds it now.
  const h1 = useRef<HTMLHeadingElement>(null);
  const landed = useRef(false);
  const ready = !!record || locked || failed;
  useEffect(() => {
    toTop();
    const a = document.activeElement;
    if (!a?.closest("input, textarea, select, [contenteditable='true'], [role='dialog']")) h1.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!ready || landed.current) return;
    landed.current = true;
    const intent = takeCompanyIntent(id);
    const next = c.start.journey.next?.key ?? null;
    const hash = sectionFor(takeOpenedHash() || window.location.hash);
    if (!locked && (intent === "draft" || (intent === "day1" && (next === "draft" || next === "sent")))) return setNote({ route: null });
    // Back from connecting Clay with a Clay tap waiting: the people, where that button is.
    const to: SectionKey | null = clayTapWaiting() || intent === "email" || (intent === "day1" && next === "unlock") ? "people" : intent === "evidence" ? "why" : focus ? (roles.length && i.engs.some((e) => e.id === focus && roleOpen(e)) ? "why" : "people") : hash;
    if (to === "people") setPeople(true);
    if (to) requestAnimationFrame(() => requestAnimationFrame(() => toSection(to)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  // An address changed in place (a link on the page itself, Back) lands the same way.
  useEffect(() => {
    const on = () => {
      const k = sectionFor(window.location.hash);
      if (k) toSection(k);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  // Day 1 (lib/day1.ts): opening a company the member has a warm way into is its Explore step, marked once.
  const targets = useTargets();
  const warm = isWarm(targets.rows.find((r) => r.i.c.id === id)?.warm);
  useEffect(() => {
    if (!warm || i.c.hidden || me.started?.explored) return;
    void c.act({ type: "journeyMark", what: "explore", companyId: id }, { quiet: true, silentError: true }).then((r) => (r.ok ? c.refresh() : undefined));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, warm, i.c.hidden]);

  const touch = useMedia("(hover: none) and (pointer: coarse)");
  const phone = useMedia("(max-width: 719px)");
  const env = useMemo(() => recordEnv(i, { touch, phone, contact: c.view.contact ?? null }), [i, touch, phone, c.view.contact]);
  /** A move that needs the company open says so at that moment, then goes up to its button. */
  const onLocked = () => (toast("Open the company first. Then its people and links show."), toUnlockButton());
  const shareLink = useShareCompany(id);
  const canPropose = !locked && (!me.plan || me.plan.canClose) && !proposalsSoonNow();
  // Why to refer it, or to bring someone in, when its open roles say so (company/referOffer.ts): the reason sits under the item.
  const offer = referOfferFor({
    label: i.c.hidden ? "This company" : i.c.name,
    myFn: fn,
    hiring: i.engs.filter(isHiringRole).map((e) => shown(e.cells.function)).filter((f): f is string => !!f),
    wayIn: true,
    wayWait: false,
    holder: null,
    off: false,
    locked: !!i.c.hidden,
  });
  const menu: MenuItem[] = [
    ...(!locked ? [{ icon: "mail" as const, label: CO_ACT_WORDS.draft, act: "draft", onClick: () => setNote({ route: null }) }, { icon: "route" as const, label: "See every way in", onClick: () => (setWarmFocus(id), c.openPage("warm")) }] : []),
    { icon: "send" as const, label: "Refer it to a fractional", sub: offer?.kind === "outside" ? offer.head : undefined, act: "refer", onClick: () => setSheet("refer") },
    ...(!locked ? [{ icon: "team" as const, label: "Bring in a partner", sub: offer?.kind === "partner" ? offer.head : undefined, onClick: () => setSheet("team") }] : []),
    ...(!locked && deal ? [{ icon: "pipe" as const, label: "Change the deal", sub: "Stage, value and the seat you pitch", onClick: () => setSheet("deal") }] : []),
    ...(!locked ? [{ icon: "trend" as const, label: "See what to charge", onClick: () => setSheet("charge") }] : []),
    ...(canPropose ? [{ icon: "doc" as const, label: "Write a proposal", onClick: () => proposalFor(ui, id) }] : []),
    ...(!locked ? [{ icon: "layers" as const, label: "Find companies like it", onClick: () => (setLikeSeed(id), openLookalikes(c)) }, { icon: "plus" as const, label: "Add what you know", onClick: () => ui.openAdd({ companyId: id }) }] : []),
    { icon: i.c.following ? "check" : "bell", label: i.c.following ? "Stop watching" : "Watch it", sub: i.c.following ? undefined : "Merlin tells you when it moves", onClick: () => void acts.follow(id, !i.c.following) },
    { icon: "link", label: "Copy link", sub: "It describes the company, never names it", disabled: shareLink.busy, onClick: () => void shareLink.share() },
  ];

  const site = (() => {
    const w = i.c.hidden ? null : shown(i.c.cells.website);
    const k = w ? siteKey(w) : null;
    return k && !k.includes("/") ? k : null;
  })();
  const li = i.c.hidden ? null : linkedinKey(shown(i.c.cells.linkedin));
  const size = shown(i.c.cells.employees);
  const line0 = coLine(i);
  const line = [line0, size && !line0.includes(size) ? `${withCommas(size)} people` : null].filter(Boolean).join(" · ");
  const done = day1DoneFor(c, id, deal);
  if (!targets.rows && !fit) return <Wait line="Loading the company" shape="record" />;
  const sheets = (
    <>
      {sheet === "refer" && <PassButton company={id} from="record" open onClose={() => setSheet(null)} />}
      {sheet === "team" && <TeamSheet company={id} onClose={() => setSheet(null)} />}
      {sheet === "deal" && deal && <DealSheet deal={deal} name={name} onClose={() => setSheet(null)} />}
      {sheet === "charge" && <Charge i={i} onClose={() => setSheet(null)} />}
    </>
  );
  // As the owner approved it on Dec 31, 2026 (RN_LOOK5).
  if (me.look5) {
    const w = record?.wayIn;
    return (
      <PageShell template="record" className="l5">
        <RecordEnvProvider env={env}>
          <div className="l5-body cop" data-company-page={id}>
            <Head5 i={i} h1={h1} line={line} site={site} li={li} pos={pos} onStep={onStep} menu={menu} onWatch={() => void acts.follow(id, !i.c.following)} />
            {locked ? null : <LeadOn company={i.c.id} />}
            {done ? (
              <div id={sectionId("top")}>
                <Day1Done to={done.to} company={i.c.name} onHome={() => (done.seen(), c.openPage("today"))} />
              </div>
            ) : (
              <TopCardView i={i} name={name} locked={locked} crystal={crystal} record={record} failed={failed} reload={reload} deal={deal} pipe={pipe} radar={radar} today={today} note={note} setNote={setNote} lead={lead} draw={(d) => <Hero5 d={d} i={i} name={name} locked={locked} fit={fit} radar={radar} roles={roles} fn={fn} today={today} onLocked={onLocked} />} />
            )}
            <Body5 i={i} name={name} locked={locked} record={record} deal={deal} radar={radar} fit={fit} like={like} routes={routes} chain={w && !locked ? chainOf(w, record!.status, null) : []} all={all} seats={seats} fn={fn} focus={focus} items={items} today={today} warm={warm} setNote={setNote} onLocked={onLocked} people={people} setPeople={setPeople} />
          </div>
          {sheets}
        </RecordEnvProvider>
      </PageShell>
    );
  }
  return (
    <PageShell template="record">
      <RecordEnvProvider env={env}>
        <div className="u3-wrap cop" data-company-page={id}>
          <header className="cop-h">
            <CoLogo i={i} s={60} />
            <div className="cop-h-t">
              <h1 className="cop-name" tabIndex={-1} ref={h1}>
                {coName(i)}
              </h1>
              <p className="cop-line" data-head-facts>
                {line || "Industry and size not on file yet"}
                {site ? (
                  <>
                    {" · "}
                    <a href={`https://${site}`} target="_blank" rel="noopener noreferrer" data-head-site>
                      {site}
                    </a>
                  </>
                ) : null}
                {li ? (
                  <>
                    {" · "}
                    <a href={`https://www.${li}`} target="_blank" rel="noopener noreferrer" data-head-linkedin>
                      LinkedIn
                    </a>
                  </>
                ) : null}
                {i.c.unconfirmed ? <span data-unconfirmed> · Unconfirmed</span> : null}
              </p>
            </div>
            <RowMenu label={`More for ${coName(i)}`} title={coName(i)} className="cop-moreb" items={menu} />
          </header>

          {locked ? null : <LeadOn company={i.c.id} />}
          {done ? (
            <div id={sectionId("top")}>
              <Day1Done to={done.to} company={i.c.name} onHome={() => (done.seen(), c.openPage("today"))} />
            </div>
          ) : (
            <TopCardView i={i} name={name} locked={locked} crystal={crystal} record={record} failed={failed} reload={reload} deal={deal} pipe={pipe} radar={radar} today={today} note={note} setNote={setNote} lead={lead} />
          )}
          <div className="cop-two level">
            <WhyNow i={i} record={record} radar={radar} roles={roles} fn={fn} onLocked={onLocked} />
            {/* Won: the top card says they are a client, and whether they fit is settled. */}
            {record && saysClient(record.status.key, fit.client) ? null : <IdealClient i={i} fit={fit} name={name} like={like} />}
          </div>
          <PeopleCard i={i} name={name} record={record} routes={routes} all={all} seats={seats} fn={fn} focus={focus} deal={deal} onAsk={(route) => setNote({ route })} onLocked={onLocked} />
          <div className="cop-two">
            <Facts i={i} name={name} fn={fn} />
            <NotesCard i={i} name={name} deal={deal} items={items} today={today} />
          </div>
        </div>
        {sheets}
      </RecordEnvProvider>
    </PageShell>
  );
}
