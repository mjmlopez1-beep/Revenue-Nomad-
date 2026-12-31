"use client";

/**
 * A company's page as the owner approved it on Dec 31, 2026 (RN_LOOK5, lib/look5.ts): why now, why the member, who can introduce
 * them and who to talk to, then the facts, the member's notes and the history. One lime button: the real next step.
 *
 * Company.tsx works out everything here; the next step and what its button does stay Top.tsx's. Nothing on the older page is
 * gone: every person, seat, fact and note opens with one tap from the card that sums it up.
 */
import { useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { closestCase } from "@/lib/evidence/closest";
import { checkedWords } from "@/lib/provenance";
import { fundingOf } from "../../company/sections/Funding";
import { planKind } from "../../display";
import { workOn } from "@/lib/evidence/onRecord";
import type { CompanyRecord } from "@/lib/company/record";
import { ICP_FACT } from "@/lib/idealClient";
import { proofSay, sameSay } from "@/lib/look5/proof";
import { whyNow } from "@/lib/look5/why";
import type { RouteView } from "@/lib/paths/types";
import type { PipelineRec } from "@/lib/pipeline";
import { evidenceSoonNow } from "@/lib/soon";
import { fieldDef } from "@/lib/tableFields";
import type { RadarRow } from "@/lib/radar/types";
import type { RoleLine } from "@/lib/read/theRead";
import { titleInLine } from "@/lib/roleWork";
import { fmtValue, useToast } from "../../../ui/shared";
import { openEvidence } from "../../evidence/open";
import { HistoryBackers, HistoryWayRows } from "../../history/History";
import { HowThis } from "../../HowThis";
import { buildMove } from "@/lib/moves";
import { fnGap, shown, waitWords, coverOf, type CoInfo } from "../../model";
import { useAbout } from "../../About";
import { LockedPair, lockedPairOn } from "../../LockedPair";
import { LeaderReport } from "../../LeaderReport";
import { storyTag } from "../../Tables";
import { UnlockAll, planOf } from "../../company/sections/Unlock";
import { useFreePeople } from "../homeDayStore";
import { isFractionalLead } from "@/lib/leaders/types";
import { useNetwork } from "../../network/useNetwork";
import { useKnown } from "../../network/usePaths";
import { useApp } from "../../shell/pages";
import { FactCell, Plus, QuietLock, ReviewMark, shortLabel, useUi } from "../../ui";
import { FactTap } from "../FactTap";
import { SourceLogo } from "../SourceLogo";
import { ImportPicker } from "../ImportPicker";
import { startGoogle } from "../../network/googleStart";
import { setWarmFocus } from "../data";
import { Ic } from "../icons";
import { coName, type Fit } from "../model";
import { earnAmt, earnOf } from "../personModel";
import { PersonBtn, cardCo } from "../PersonCard";
import { Av, CoLogo, RowMenu, type MenuItem } from "../parts";
import { picOf, type CoPerson, type SeatLine } from "../coIntel";
import { Note, WarmOpen, WhyNow, fitHead, useFacts, useNotes, whySources } from "../company/Cards";
import { PeopleCard, Row, SeatsSheet, peopleOf } from "../company/People";
import type { NoteAsk, TopDraw } from "../company/Top";
import { HISTORY_SHOWN, firstOf, historyDay, newOpenings, saysClient, sectionId, type HistoryItem } from "../company/pageModel";
import { Art5, Card5, Dates, Side5, Strip } from "./parts";
import { stepOf } from "./step";

const plus1 = (n: number | null | undefined) => <Plus n={n} />;

/* ---------- the header ---------- */

export function Head5({ i, h1, line, site, li, pos, onStep, menu, onWatch }: { i: CoInfo; h1: RefObject<HTMLHeadingElement | null>; line: string; site: string | null; li: string | null; pos: { n: number; of: number } | null; onStep: (by: 1 | -1) => void; menu: MenuItem[]; onWatch: () => void }) {
  const on = !!i.c.following;
  // Nothing on file but the website: the website alone, never a line that says so.
  const says = line.replace(/^Details not on file(?: · )?/, "");
  return (
    <header className="l5-coh">
      <CoLogo i={i} s={64} />
      <div className="l5-coh-t">
        <h1 tabIndex={-1} ref={h1}>
          {coName(i)}
        </h1>
        <p data-head-facts>
          {says}
          {site ? (
            <>
              {says ? " · " : null}
              <a href={`https://${site}`} target="_blank" rel="noopener noreferrer" data-head-site>
                {site}
              </a>
            </>
          ) : null}
          {li ? (
            <>
              {says || site ? " · " : null}
              <a href={`https://www.${li}`} target="_blank" rel="noopener noreferrer" data-head-linkedin>
                LinkedIn
              </a>
            </>
          ) : null}
          {i.c.unconfirmed ? <span data-unconfirmed> · Unconfirmed</span> : null}
        </p>
      </div>
      <div className="l5-coh-r">
        {pos && (
          <span className="l5-pos">
            {pos.n} of {pos.of}
            <button type="button" aria-label="Previous company" onClick={() => onStep(-1)}>
              <Ic n="back" />
            </button>
            <button type="button" aria-label="Next company" onClick={() => onStep(1)}>
              <Ic n="arrow" />
            </button>
          </span>
        )}
        <button type="button" className="l5-watch" aria-pressed={on} onClick={onWatch} data-co-watch>
          {on ? "Watching" : "Watch"}
        </button>
        <RowMenu label={`More for ${coName(i)}`} title={coName(i)} className="l5-dots" items={menu} />
      </div>
    </header>
  );
}

/* ---------- the large card ---------- */

/** You, and whoever is next: a face, or a question when nobody is on file. */
function Pair({ i, name, sub, ask }: { i: CoInfo; name: string | null; sub: string | null; ask: string }) {
  const { me } = useApp();
  return (
    <ol className="l5-pair">
      <li>
        <Av name={me.name} id={me.id} pic={me.picture} s={88} you />
        <b>You</b>
      </li>
      <li>
        {name ? <Av name={name} s={88} pic={picOf(i, name)} /> : <span className="l5-q">?</span>}
        <b>{name ?? ask}</b>
        {sub ? <small>{sub}</small> : null}
      </li>
    </ol>
  );
}

export function Hero5({ d, i, name, locked, fit, radar, roles, fn, today, onLocked }: { d: TopDraw; i: CoInfo; name: string | null; locked: boolean; fit: Fit; radar: RadarRow | null; roles: RoleLine[]; fn: string | null; today: string; onLocked: () => void }) {
  const c = useApp();
  const ui = useUi();
  const [allRoles, setAllRoles] = useState(false);
  const { t, rec } = d;
  const who = name ?? "This company";
  const why = useMemo(() => {
    const open = (radar ? buildMove(i.c, radar, undefined, c.me, true).open : null) ?? null;
    return whyNow({ name, row: radar, open: open ? { title: open.title, work: open.work, since: open.since } : null, today });
  }, [i, name, radar, c.me, today]);
  const won = rec.status.key === "won";
  const target = !locked && (t.act === "add" || t.act === "way");
  const facts = won ? [] : why?.facts ?? [];
  const now = !!why && (locked ? facts.length > 0 : target) && !saysClient(rec.status.key, fit.client);
  const step = target ? stepOf(rec as CompanyRecord, i.c.name ?? "", c.me.function ?? null) : null;
  const find = step?.k === "find" ? step.href! : d.find;
  const full = !!fit.asked && fit.n === fit.asked;
  const [tab, head] = now ? ["Why now", why!.line] : locked ? (full ? ["Locked", `${who} fits your ideal client.`] : [t.tab, t.head]) : find ? ["Next step", `Find who hires at ${name}.`] : target ? ["Next step", rec.wayIn.head] : [t.tab, t.head];
  const seen = won ? newOpenings(roles, rec.status.at, fn) : roles;
  const role = seen[0] ?? null;
  const label = !step ? t.button : step.k === "open" ? rec.wayIn.button : step.label;
  const to = d.chain[d.chain.length - 1];
  const toName = to && to.role !== "you" && !/^(Who decides|Whoever|Their |They|Someone)/.test(to.label) ? to.label : null;
  return (
    <>
      {d.stages && (
        <ol className="l5-stg" aria-label="Where this company stands">
          {d.stages.map((s) => (
            <li key={s.key} className={s.at} aria-current={s.at === "on" ? "step" : undefined}>
              <span>{s.word}</span>
            </li>
          ))}
        </ol>
      )}
      <section className="l5-hero" id={sectionId("top")} aria-labelledby="co-top-h" data-co-top={t.act} data-co-status={locked ? "locked" : rec.status.key} data-why={now ? facts.length : undefined}>
        <div className="l5-say">
          <span className="l5-lab">{tab}</span>
          <h2 id="co-top-h">{head}</h2>
          {locked ? <p>{name ? "See who decides and who you know." : "See its name, who decides and who you know."}</p> : null}
          {rec.nextStep.late > 0 && !locked ? (
            <p className="l5-late" data-late>
              {rec.nextStep.late} {rec.nextStep.late === 1 ? "day" : "days"} overdue
            </p>
          ) : null}
          {d.asked}
          <div className="l5-acts">
            {locked ? (
              // Here from Free's Slack post (lib/radar/one.ts): credits and Pro side by side.
              ui.fromOne?.id === i.c.id && lockedPairOn(ui.me, true) ? <LockedPair id={i.c.id} /> : d.unlock
            ) : find ? (
              <a className="l5-go" href={find} target="_blank" rel="noopener noreferrer" data-co-go={t.act} data-step="find">
                {/linkedin\.com/.test(find) ? "Search LinkedIn" : "Find a contact"}
              </a>
            ) : d.hide || !label ? null : (
              <button type="button" className="l5-go" onClick={step ? d.openNote : d.go} disabled={d.busy} aria-busy={d.busy || undefined} data-co-go={step ? "way" : t.act} data-step={step?.k} {...(step ? { "data-draft-note": "" } : {})}>
                {label}
              </button>
            )}
            {t.act === "add" && !locked ? (
              <button type="button" className="l5-ln" onClick={d.go} disabled={d.busy} aria-busy={d.busy || undefined} data-co-act="pipeline">
                Add to pipeline
              </button>
            ) : null}
            {d.later ? (
              <button type="button" className="l5-ln" onClick={d.later} disabled={d.busy} data-co-notnow={t.notNow ?? ""}>
                {t.notNow === "later" ? "Later" : "Not now"}
              </button>
            ) : null}
            {role && !won ? <RoleLink role={role} n={seen.length} onLocked={onLocked} onAll={() => setAllRoles(true)} /> : null}
          </div>
        </div>
        <Art5>{facts.length ? <Dates facts={facts} /> : <Pair i={i} name={toName} sub={toName ? to.sub : null} ask={locked ? "Locked" : "Who decides?"} />}</Art5>
      </section>
      {won && role ? (
        <Strip k="opening" tone="gold" button={seen.length > 1 ? `See all ${seen.length} roles` : "See the role"} onClick={() => setAllRoles(true)}>
          {who} posted a new role: {titleInLine(role.title)}.
        </Strip>
      ) : null}
      {allRoles && (
        <Side5 title="Open roles" onClose={() => setAllRoles(false)}>
          <WhyNow i={i} record={rec as CompanyRecord} radar={radar} roles={roles} fn={fn} onLocked={() => (setAllRoles(false), onLocked())} />
        </Side5>
      )}
    </>
  );
}
/** The posting itself with one role; every role with more. */
function RoleLink({ role, n, onLocked, onAll }: { role: RoleLine; n: number; onLocked: () => void; onAll: () => void }) {
  if (n > 1 || (!role.url && role.ask))
    return (
      <button type="button" className="l5-ln" onClick={onAll} data-co-all="roles">
        {n > 1 ? `See ${n === 2 ? "both" : `all ${n}`} open roles` : "See the role"}
      </button>
    );
  if (role.url === "locked")
    return (
      <button type="button" className="l5-ln" onClick={onLocked}>
        See the role
      </button>
    );
  return role.url ? (
    <a className="l5-ln" href={role.url} target="_blank" rel="noopener noreferrer" data-posting>
      See the role
    </a>
  ) : null;
}

/* ---------- why you, who can introduce you, who to talk to ---------- */

function WhyYou({ i, name, fit, like }: { i: CoInfo; name: string | null; fit: Fit; like: { name: string; same: number; of: number } | null }) {
  const c = useApp();
  const can = (!c.me.plan || c.me.plan.canClose) && !evidenceSoonNow();
  const proof = useMemo(
    () => (can ? closestCase(c.me.proof?.cases, { industry: shown(i.c.cells.industry) ?? null, size: shown(i.c.cells.employees) ?? null, revenue: shown(i.c.cells.revenue) ?? null, motion: shown(i.c.cells.motion) ?? null, work: () => workOn(i.c) }) : null),
    [can, c.me.proof, i],
  );
  if (fit.client) return null;
  const say = proof ? proofSay(proof.c) : null;
  const same = proof ? sameSay(proof.same, name) : null;
  const industry = shown(i.c.cells.industry);
  const add = !evidenceSoonNow();
  if (!say && !like && !add) return null;
  return (
    <Card5 tone="lime" className="t" id={sectionId("fit")} data-why-you={say ? "case" : like ? "client" : "ask"}>
      <span className="l5-lab">Why you</span>
      <h3>{say ? say.head : like ? `You worked with ${like.name}.` : `Add a case study${industry ? ` from ${/^[aeiou]/i.test(industry) ? "an" : "a"} ${/^[A-Z][a-z]/.test(industry) && !/[a-z][A-Z]/.test(industry) ? industry.toLowerCase() : industry} client` : ""}.`}</h3>
      {say ? same && <p>{same}</p> : like ? <p data-co-like>{`Like ${name ?? "this company"} on ${like.same} of ${like.of} facts`}</p> : null}
      {say?.result ? (
        <dl className="l5-prf" data-co-proof>
          <dd>{say.result.before}</dd>
          <Ic n="arrow" />
          <dd>{say.result.after}</dd>
          <dt>{say.result.k}</dt>
        </dl>
      ) : null}
      {say ? (
        <button type="button" className="l5-ln end" data-open-evidence onClick={() => c.openPage("evidence")}>
          See the case study
        </button>
      ) : add ? (
        <button type="button" className="l5-bt" data-open-evidence onClick={() => openEvidence(c)}>
          Add a case study
        </button>
      ) : null}
    </Card5>
  );
}

function Intro({ i, name, record, chain, routes, warm }: { i: CoInfo; name: string | null; record: CompanyRecord | null; chain: TopDraw["chain"]; routes: readonly RouteView[]; warm: boolean }) {
  const c = useApp();
  const net = useNetwork();
  const known = useKnown().known;
  const lab = <span className="l5-lab">Who can introduce you</span>;
  if (i.c.hidden) {
    if (!warm) return null;
    return (
      <Card5 tone="sky" className="t" data-intro="locked">
        {lab}
        <h3>You know someone at this company.</h3>
        <Chain>
          <You />
          {[0, 1].map((k) => (
            <li key={k}>
              <span className="l5-lk">
                <Ic n="lock" />
              </span>
              <b>Locked</b>
            </li>
          ))}
        </Chain>
      </Card5>
    );
  }
  const w = record?.wayIn;
  const ways = routes.filter((r) => r.between > 0 || r.level === "warm").length;
  const see = (label: string) => (
    <button type="button" className="l5-ln end" onClick={() => (setWarmFocus(i.c.id), c.openPage("warm"))} data-co-ways>
      {label}
    </button>
  );
  // Somebody the member knows who works there: said as it is. Anyone else by the record's own line.
  const via = chain[1];
  const worksThere = via && via.role === "via" && /\bthere$/.test(via.sub ?? "") ? via.label.split(/\s+/)[0] : null;
  if (w && (w.kind === "know" || w.kind === "intro" || w.kind === "held") && chain.length > 1)
    return (
      <Card5 tone="sky" className="t" data-intro={w.kind}>
        {lab}
        <h3>{worksThere ? `${worksThere} works at ${name}.` : w.head}</h3>
        <Chain>
          {chain.map((n, k) =>
            n.role === "you" ? (
              <You key={k} />
            ) : (
              <li key={k}>
                {/^(Who decides|Whoever|Their )/.test(n.label) ? (
                  <>
                    <Av name="" s={56} hid />
                    <b>{n.label}</b>
                  </>
                ) : (
                  <PersonBtn r={{ companyId: i.c.id, label: n.label, named: true, sub: n.sub }} className="l5-node">
                    <Av name={n.label} s={56} pic={picOf(i, n.label)} />
                    <b>
                      {n.label.split(/\s+/)[0]} {n.marks?.length ? <SourceLogo marks={n.marks} /> : null}
                    </b>
                  </PersonBtn>
                )}
              </li>
            ),
          )}
        </Chain>
        <HistoryWayRows coId={i.c.id} />
        {see(ways === 2 ? "See both warm paths" : ways > 2 ? `See all ${ways} warm paths` : "See every way in")}
      </Card5>
    );
  // Nobody yet: what would show who they know. With Google and LinkedIn both there, nothing is left to ask for.
  const google = net.view?.google && net.view.google.status !== "reconnect";
  const linkedin = !!known?.people.some((p) => p.src.includes("linkedin")) || !!c.me.started?.linkedin;
  const wait = !record;
  return (
    <Card5 tone="sky" className="t" data-intro={wait ? "wait" : "none"} aria-busy={wait ? "true" : undefined}>
      {lab}
      <h3>{google && linkedin ? `No warm path into ${name} yet.` : `See who you know at ${name}.`}</h3>
      <HistoryWayRows coId={i.c.id} />
      {wait ? null : google && linkedin ? (
        see("See every way in")
      ) : (
        <div className="l5-src">
          <Sources google={!!google} linkedin={linkedin} />
        </div>
      )}
    </Card5>
  );
}
/** The two that show who the member knows: only the ones not there yet. */
function Sources({ google, linkedin }: { google: boolean; linkedin: boolean }) {
  const { me } = useApp();
  const net = useNetwork();
  const [pick, setPick] = useState<"google" | "linkedin" | null>(null);
  const goo = !google && !me.started?.networkOff;
  const li = !linkedin && !!me.started?.filesOn;
  return (
    <>
      {goo ? (
        <button type="button" className="l5-bt" onClick={() => (net.view?.configured ? startGoogle() : setPick("google"))} data-co-source="google">
          Connect Google
        </button>
      ) : null}
      {li ? (
        <button type="button" className={goo ? "l5-ln" : "l5-bt"} onClick={() => setPick("linkedin")} data-co-source="linkedin">
          Add LinkedIn
        </button>
      ) : null}
      {pick ? <ImportPicker start={pick} onClose={() => setPick(null)} backLabel="Back to the company" /> : null}
    </>
  );
}
const Chain = ({ children }: { children: ReactNode }) => <ol className="l5-chn">{children}</ol>;
function You() {
  const { me } = useApp();
  return (
    <li>
      <Av name={me.name} id={me.id} pic={me.picture} s={56} you />
      <b>You</b>
    </li>
  );
}

/* ---------- the page under the large card ---------- */

export interface Body5In {
  i: CoInfo;
  name: string | null;
  locked: boolean;
  record: CompanyRecord | null;
  deal: PipelineRec | null;
  radar: RadarRow | null;
  fit: Fit;
  like: { name: string; same: number; of: number } | null;
  routes: RouteView[];
  chain: TopDraw["chain"];
  all: CoPerson[];
  seats: SeatLine[];
  fn: string | null;
  focus: string | null;
  items: HistoryItem[];
  today: string;
  warm: boolean;
  setNote: (n: NoteAsk) => void;
  onLocked: () => void;
  /** The people list is open (a person or a seat the page was opened at, or See all). */
  people: boolean;
  setPeople: (on: boolean) => void;
}
export function Body5(x: Body5In) {
  const { i, name, record, fn } = x;
  const from = useMemo(() => whySources(i, x.radar, fn), [i, x.radar, fn]);
  const list = useRef<HTMLDivElement>(null);
  const see = (on: boolean) => {
    x.setPeople(on);
    if (on) requestAnimationFrame(() => list.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  };
  return (
    <>
      <div className="l5-gr l5-auto" id={sectionId("why")}>
        <WhyYou i={i} name={name} fit={x.fit} like={x.like} />
        <Intro i={i} name={name} record={record} chain={x.chain} routes={x.routes} warm={x.warm} />
        <Talk {...x} setPeople={see} />
      </div>
      {x.people ? (
        <div className="l5-people" ref={list}>
          <PeopleCard i={i} name={name} record={record} routes={x.routes} all={x.all} seats={x.seats} fn={fn} focus={x.focus} deal={x.deal} onAsk={(route) => x.setNote({ route })} onLocked={x.onLocked} whole={{ onClose: () => x.setPeople(false) }} />
        </div>
      ) : null}
      <Facts5 i={i} name={name} fn={fn} fit={x.fit} seats={x.seats} />
      <Notes5 i={i} name={name} deal={x.deal} items={x.items} today={x.today} />
      {from ? <HowThis label="Where this comes from">{from}</HowThis> : null}
    </>
  );
}

function Talk(x: Body5In) {
  const { i, name, fn, seats } = x;
  const c = useApp();
  const ui = useUi();
  const [sheet, setSheet] = useState(false);
  const hidden = !!i.c.hidden;
  const { hm, rows, find } = useMemo(() => peopleOf({ i, all: x.all, seats, routes: x.routes, record: x.record, deal: x.deal, fn }), [i, x.all, seats, x.routes, x.record, x.deal, fn]);
  const there = rows.filter((r) => r.kind !== "via");
  const own = cardCo(i).own;
  const plus = hidden ? null : earnAmt(earnOf(c.me, { entity: "contact", field: "name", companyId: i.c.id, own }));
  if (hidden && !rows.length) return null;
  const decides = hm.person?.name ? hm.person.name.split(/\s+/)[0] : null;
  const n = rows.length;
  const add = () => ui.openAdd({ companyId: i.c.id, mode: "person" });
  return (
    <Card5 tone="peach" className="t" id={x.people ? undefined : sectionId("people")} data-co-talk={n}>
      <span className="l5-lab">Who to talk to</span>
      <h3>{decides ? `${decides} decides on this hire.` : hidden ? `${n} ${n === 1 ? "person is" : "people are"} on file.` : n ? `${n} ${n === 1 ? "person" : "people"} to know at ${name}.` : `No one is listed at ${name} yet.`}</h3>
      {there.length ? (
        <ul className="l5-ppl">
          {there.slice(0, 2).map((r) => (
            <Row key={r.key} i={i} r={r} way={null} onAsk={(route) => x.setNote({ route })} onLocked={x.onLocked} onSeat={() => setSheet(true)} onDetails={() => x.setPeople(true)} />
          ))}
        </ul>
      ) : null}
      {n || seats.length ? (
        <div className="l5-lns">
          {n > there.slice(0, 2).length ? (
            <button type="button" className="l5-ln" aria-expanded={x.people} onClick={() => x.setPeople(!x.people)} data-co-all="people">
              {x.people ? "Show fewer" : `See all ${n} people`}
            </button>
          ) : null}
          {seats.length ? (
            <button type="button" className="l5-ln" onClick={() => setSheet(true)} data-co-seats>
              {seats.length === 1 ? "See the seat" : `See ${seats.length === 2 ? "both" : `all ${seats.length}`} seats`}
            </button>
          ) : null}
          {hidden ? null : (
            <button type="button" className="l5-ln" onClick={add} data-co-add="person">
              Add a person
              {plus1(plus?.credits)}
            </button>
          )}
        </div>
      ) : (
        <>
          {find ? (
            <a className="l5-ln" href={find} target="_blank" rel="noopener noreferrer" data-co-find>
              Find who decides on LinkedIn
            </a>
          ) : null}
          <button type="button" className="l5-bt" onClick={add} data-co-add="person">
            Add a person
            {plus1(plus?.credits)}
          </button>
        </>
      )}
      {sheet && <SeatsSheet i={i} at={null} onClose={() => setSheet(false)} />}
    </Card5>
  );
}

/* ---------- the facts ---------- */

const TILES = ["industry", "employees", "hq", "customerSize", "motion", "dealSize", "revenue"];
function Facts5({ i, name, fn, fit, seats }: { i: CoInfo; name: string | null; fn: string | null; fit: Fit; seats: SeatLine[] }) {
  const c = useApp();
  const ui = useUi();
  const [open, setOpen] = useState(false);
  const f = useFacts(i, fn);
  const hidden = !!i.c.hidden;
  const who = name ?? "This company";
  const match = new Set(fit.traits.filter((t) => t.on).map((t) => ICP_FACT[t.key]));
  if (!f.rows.all.length || (hidden && i.c.empty)) return null;
  const first = TILES.filter((k) => f.cells[k]);
  const rest = f.rows.all.filter((k) => !first.includes(k));
  const held = seats.filter((s) => s.holder !== "nobody");
  const fns = [...new Set(held.map((s) => s.fn).filter((v): v is string => !!v))];
  const seatEarn = earnAmt(earnOf(c.me, { entity: "contact", field: "name", companyId: i.c.id, own: cardCo(i).own }));
  const n = f.rows.all.length + (held.length || !hidden ? 1 : 0);
  const few = !hidden && !fit.client && f.rows.on <= 2;
  const tile = (k: string) => {
    const cell = f.cells[k]!;
    const label = k === "leads" ? `Leads ${fn} now` : k === "hq" ? "Headquarters" : shortLabel(fieldDef("company", k)!);
    const v = cell.s === "value" ? (k === "leads" ? cell.v : fmtValue("company", k, cell.v).replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")) : null;
    const t = { entity: "company" as const, id: i.c.id, field: k };
    const cover = cell.s === "locked" ? coverOf(i, null, k) : null;
    return (
      <div key={k} className={v === null && cell.s === "empty" ? "add" : undefined} data-co-fact={k} data-match={match.has(k) ? "" : undefined}>
        <dt>{label}</dt>
        <dd>
          {k === "leads" ? (
            (v ?? (
              <button type="button" className="add" onClick={() => ui.openAdd({ companyId: i.c.id, mode: "person" })} data-who-leads>
                Add it
                {plus1(f.plus?.credits)}
              </button>
            ))
          ) : v !== null && !hidden ? (
            <>
              <FactTap companyId={i.c.id} field={k} cell={cell} pencil="hover">
                {v}
              </FactTap>
              {cell.s === "value" && cell.review ? <ReviewMark t={t} review={cell.review} iv={cell.iv} /> : null}
            </>
          ) : v !== null ? (
            v
          ) : cover ? (
            <QuietLock words={waitWords(cover) ?? cover} tip={cover} />
          ) : (
            <FactCell t={t} cell={cell} addLabel="Add it" />
          )}
        </dd>
        {match.has(k) && v !== null ? (
          <span className="l5-ok" title="Matches your ideal client">
            <Ic n="check" />
            <span className="sr-only">Matches your ideal client</span>
          </span>
        ) : null}
      </div>
    );
  };
  return (
    <section className="l5-fcs" id={sectionId("facts")} aria-labelledby="co-facts-h" data-co-facts={f.rows.all.length} data-co-fit={`${fit.n}/${fit.asked}`}>
      <header>
        <h2 id="co-facts-h">{few ? `What do you know about ${who}?` : !fit.client && fit.asked && fit.n === fit.asked ? `${who} matches your ideal client.` : fitHead(fit, who)}</h2>
        <button type="button" className="l5-ln" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-co-all="facts">
          {open ? "Show fewer" : `See all ${n} facts`}
        </button>
      </header>
      <dl>
        {first.map(tile)}
        {held.length || !hidden ? (
          <div data-co-fact="hired" className={held.length ? undefined : "add"}>
            <dt>Fractionals hired</dt>
            <dd>
              {held.length ? (
                `${held.length}${fns.length === 1 ? `, in ${fns[0]}` : ""}`
              ) : (
                <button type="button" className="add" onClick={() => ui.openAdd({ companyId: i.c.id, mode: "engagement" })} data-co-add="seat">
                  Add it
                  {plus1(seatEarn?.credits)}
                </button>
              )}
            </dd>
          </div>
        ) : null}
        {open ? rest.map(tile) : null}
      </dl>
      {!fit.asked && !fit.client ? (
        <button type="button" className="l5-go" onClick={c.openProfile}>
          Set your ideal client
        </button>
      ) : null}
      {open ? (
        <More5 i={i} name={name} fn={fn} fit={fit} fns={fns.length} />
      ) : null}
    </section>
  );
}
const Tile = ({ k, label, wide, children }: { k: string; label: string; wide?: boolean; children: ReactNode }) => (
  <div className={wide ? "wide" : undefined} data-co-tile={k}>
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
);
/** The rest of what is on file, a tile each. A tile with nothing to say is not there. */
function More5({ i, name, fn, fit, fns }: { i: CoInfo; name: string | null; fn: string | null; fit: Fit; fns: number }) {
  const ui = useUi();
  const hidden = !!i.c.hidden;
  const about = useAbout(i.c.id, i.c.cells.about, i.c.found ? "found" : "open");
  const fund = fundingOf(i.c);
  const freeMail = useFreePeople(ui.me.plan);
  const plan = useMemo(() => planOf(i, planKind(ui.me) === "free", freeMail), [i, ui.me, freeMail]);
  const names = (xs: Fit["traits"]) => cap(xs.map((t) => t.label.toLowerCase()).join(", "));
  const off = fit.traits.filter((t) => !t.on && !t.unknown);
  const unknown = fit.client ? [] : fit.traits.filter((t) => t.unknown);
  const signs = fit.signals.filter((g) => g.on && g.key !== "hiringNow" && g.key !== "fractional");
  const { hired, story } = i.fnState;
  const team = i.leads.filter((l) => isFractionalLead(l) && !hired.includes(l.fn));
  const gap = fnGap(i, fn);
  const checked = i.c.unconfirmed ? null : checkedWords(i.c.checkedAt);
  const tiles = [
    !hidden && about.state !== "loading" && about.state !== "failed" && about.text ? (
      <Tile key="about" k="about" label="What they do" wide>
        {about.text}
      </Tile>
    ) : null,
    // The count above names the function when there is one; more than one, or one from another source, is listed here.
    fns > 1 || i.hiringFns.length || story.length || team.length ? (
      <Tile key="fns" k="fns" label="Fractional functions">
        {[...hired, ...i.hiringFns.map((f) => `${f} (hiring now)`), ...story.map((f) => `${f} (${storyTag(i, f)})`), ...team.map((l) => `${l.fn} (on their team page)`)].join(", ")}
      </Tile>
    ) : null,
    off.length ? (
      <Tile key="off" k="off" label="Not a match">
        {names(off)}
      </Tile>
    ) : null,
    // An open company asks for each on its own tile.
    hidden && unknown.length ? (
      <Tile key="unknown" k="unknown" label="Not on file yet">
        {names(unknown)}
      </Tile>
    ) : null,
    signs.length ? (
      <Tile key="signs" k="signs" label="Buying signals">
        {signs.map((g) => g.label).join(", ")}
      </Tile>
    ) : null,
    fund?.lines.length ? (
      <Tile key="funding" k="funding" label="Funding">
        {fund.lines.join(". ")}
      </Tile>
    ) : null,
    !hidden && i.c.warm ? (
      <Tile key="warm" k="warm" label="Your plan">
        <WarmOpen i={i} />
      </Tile>
    ) : null,
    checked ? (
      <Tile key="checked" k="checked" label="Last checked">
        {cap(checked.replace(/^Checked /, ""))}
      </Tile>
    ) : null,
  ].filter(Boolean);
  const say = gap.gap && fn && !hidden && !(gap.led && gap.led.how !== "members");
  return (
    <div className="l5-rest" data-co-more>
      {tiles.length ? <dl>{tiles}</dl> : null}
      {say || (!hidden && plan.items.length) ? (
        <div className="l5-lns">
          {say ? <LeaderReport companyId={i.c.id} fn={fn} leads={i.c.leads} from="record" /> : null}
          {!hidden && plan.items.length ? <UnlockAll plan={plan} /> : null}
        </div>
      ) : null}
      {!hidden && <HistoryBackers coId={i.c.id} name={name} />}
    </div>
  );
}
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

/* ---------- notes and history ---------- */

function Notes5({ i, name, deal, items, today }: { i: CoInfo; name: string | null; deal: PipelineRec | null; items: HistoryItem[]; today: string }) {
  const n = useNotes(i.c.id);
  const toast = useToast();
  const [all, setAll] = useState(false);
  const notes = [...(n.notes ?? []).map((x) => ({ at: x.at, note: x, text: x.text })), ...(deal?.notes ?? []).map((x) => ({ at: x.at, note: null, text: x.text }))].sort((a, b) => b.at.localeCompare(a.at));
  const list = all ? items : firstOf(items, HISTORY_SHOWN);
  const save = async () => {
    const e = await n.save();
    if (e) toast(e, true);
  };
  return (
    <section className="l5-nts" id={sectionId("notes")} data-co-history={items.length}>
      <div>
        <h2>Your private notes</h2>
        <label className="sr-only" htmlFor="co-note-new">
          A private note, only you see it
        </label>
        <textarea
          id="co-note-new"
          rows={3}
          dir="auto"
          maxLength={2000}
          value={n.draft}
          placeholder="Write a note"
          onChange={(e) => n.setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && n.draft) (e.preventDefault(), e.stopPropagation(), e.currentTarget.blur());
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void save();
          }}
        />
        {n.draft.trim() ? (
          <button type="button" className="l5-bt sm" disabled={n.busy} aria-busy={n.busy || undefined} onClick={() => void save()} data-co-note-save>
            {n.busy ? "Saving" : "Save note"}
          </button>
        ) : null}
        {n.failed && n.notes === null ? <p role="alert">Your notes didn&apos;t load. They are still saved.</p> : null}
        {notes.length ? (
          <ol className="l5-hist" aria-live="polite" data-co-notes={notes.length}>
            {notes.map((x, k) => (
              <li key={x.note?.id ?? k}>
                <time>{historyDay(x.at.slice(0, 10), today)}</time>
                {x.note ? <Note n={x.note} act={n.act} /> : <span dir="auto">{x.text}</span>}
              </li>
            ))}
          </ol>
        ) : null}
      </div>
      <div>
        <h2>History</h2>
        {items.length ? (
          <ol className="l5-hist">
            {list.map((x, k) => (
              <li key={`${x.sort}${k}`}>
                <time>{historyDay(x.at, today)}</time>
                <span dir="auto">{x.text}.</span>
              </li>
            ))}
          </ol>
        ) : (
          <p>No history yet.</p>
        )}
        {items.length > HISTORY_SHOWN + 1 ? (
          <button type="button" className="l5-ln" aria-expanded={all} onClick={() => setAll((v) => !v)} data-co-all="history">
            {all ? "Show fewer" : `See all ${items.length}`}
          </button>
        ) : null}
      </div>
    </section>
  );
}
