"use client";

/**
 * The Intelligence view's people, fractional seats and next steps (app/post/ui3/Company.tsx), read
 * from app/post/ui3/coIntel.ts so the full record lists the same people:
 *
 *   PeoplePanel   who decides (and who the member's role would report to, when leaders are on file),
 *                 then everyone at the company: the person card, their email, phone and public
 *                 profile as the plan allows (open, its price, Find with Clay, or Add it), Enrich for a
 *                 credit, and Draft a note. A contact of the member's with no record: Add them.
 *   SeatsPanel    the fractional seats on file, current and past, with who held each (as the record
 *                 lets the member see it) and the way to reach them.
 *   SeatWayList   those fractionals as ways in ("Talk to Ana, who was their fractional CTO until 2026").
 *   NoPath        no warm path: the terraces up to a door not open yet, and three next steps.
 *
 * Nothing goes out without the member's tap: Message on Merlin and Invite to connect open the note
 * first, and every spend is the record's own unlock (it quotes and asks first).
 */
import { useMemo, useRef, useState } from "react";
import type { RadarRow } from "@/lib/radar/types";
import type { Move } from "@/lib/moves";
import { buyerCtx } from "@/lib/moves";
import { clientKinds, myWords } from "@/lib/partners";
import { sawClause, type NoteFacts } from "@/lib/moveNote";
import { useApp } from "../shell/pages";
import { useUi } from "../ui";
import { useClay } from "../clayClient";
import { emailOnFile } from "../company/sections/env";
import type { CoInfo } from "../model";
import { Art } from "./illustrations";
import { useSkinArt } from "./skinArt";
import { TerraceDoor } from "./terrace";
import { Ic } from "./icons";
import { Av, Chip } from "./parts";
import { coName, numWord } from "./model";
import { DraftBtn, DraftSheet, GiveChips, PersonBtn, PersonContacts, cardCo, type PersonRef } from "./PersonCard";
import { EARN_WORDS, earnOf, personGives } from "./personModel";
import { openRolesApart, openRolesN, profileSearch, seatDates, type CoPerson, type NoPathSteps, type ReportLine, type SeatLine, type SeatWay } from "./coIntel";

const SHOW = 8;
/** "fractional CTO" from the member's own title where it says so, else "fractional Sales lead". */
let myTitle: string | null = null;
const roleOf = (fn: string | null) => {
  const t = (myTitle ?? "").trim();
  if (/^(fractional|interim)\s+\S/i.test(t) && t.length <= 40) return t.replace(/^(fractional|interim)/i, (w) => w.toLowerCase());
  return fn ? `fractional ${fn} lead` : "fractional";
};
const first = (n: string) => n.trim().split(/\s+/)[0] || n;

/** A person row's card: the record, else the member's own contact. */
export const refOf = (i: CoInfo, x: CoPerson): PersonRef => ({
  companyId: i.c.id,
  recordId: x.p?.id ?? null,
  knownKey: x.k?.key ?? null,
  label: x.name ?? `${x.rel ?? (x.leader ? "A leader" : "Someone")} at ${coName(i)}`,
  named: !!x.name,
  sub: x.title,
});

/** Who decides there and who the role would report to, in one line. */
function DecidesLine({ i, line, fn }: { i: CoInfo; line: ReportLine | null; fn: string | null }) {
  if (!line) return <p className="m-sub cvp-dec">{i.c.hidden ? "Who decides opens with the company." : "Merlin has no leader on file here yet."}</p>;
  const t = line.top;
  const to = line.to;
  const nm = (x: CoPerson) => x.name ?? (x.title ? `their ${x.title}` : "a leader on file (name locked)");
  return (
    <p className="m-sub cvp-dec">
      <b>Who decides:</b> {nm(t!)}
      {t?.name && t.title ? `, ${t.title}` : ""}.
      {to && fn ? (
        <>
          {" "}
          A {roleOf(fn)} here would report to {to === t ? (to.name ? first(to.name) : "them") : `${nm(to)}${to.name && to.title ? `, ${to.title}` : ""}`}.
        </>
      ) : null}
    </p>
  );
}

/** Everyone at the company, the same list as the full record's People, each one actionable. */
export function PeoplePanel({ i, list, line, fn, onRecord }: { i: CoInfo; list: CoPerson[]; line: ReportLine | null; fn: string | null; onRecord: () => void }) {
  const c = useApp();
  myTitle = c.me.title ?? null;
  const ui = useUi();
  const clay = useClay().status;
  const clayOn = !!clay?.connected && !clay.broken;
  const [all, setAll] = useState(false);
  const co = useMemo(() => cardCo(i), [i]);
  const shownList = all ? list : list.slice(0, SHOW);
  const addEarn = !i.c.hidden ? earnOf(c.me, { entity: "contact", field: "name", companyId: i.c.id, own: co.own }) : null;
  return (
    <section className="m-panel cv-onfile cvp" aria-labelledby="cvp-h">
      <div className="m-panel-h">
        <div>
          <p className="m-eyebrow forest">Who decides and who is here</p>
          <h2 className="m-h3" id="cvp-h" style={{ marginTop: 8 }}>
            {list.length ? (list.length === 1 ? "One person here is on file." : `${numWord(list.length)} people here are on file.`) : "Nobody here is on file yet."}
          </h2>
          <DecidesLine i={i} line={line} fn={fn} />
          <p className="m-small" style={{ marginTop: 6 }}>
            {i.c.hidden
              ? "Their names, titles and contact details open with the company."
              : `Tap a name for their card. Open an email or phone, ${clayOn ? "find it with your own Clay, " : ""}or add what you know for a credit.`}
          </p>
        </div>
        {!i.c.hidden && (
          <button type="button" className="m-give" onClick={() => ui.openAdd({ companyId: i.c.id, mode: "person" })} title="Add someone who works here. Each fact you add earns a credit.">
            <Ic n="plus" />
            Add a person{addEarn ? ` · ${EARN_WORDS[addEarn]}` : ""}
          </button>
        )}
      </div>
      {list.length > 0 && (
        <ul className="m-list cv-of cvp-list">
          {shownList.map((x) => {
            const r = refOf(i, x);
            const reports = !!line?.to && line.to.key === x.key;
            return (
              <li key={x.key} data-person={x.key}>
                <PersonBtn r={r} className="m-person">
                  <Av name={x.name ?? ""} s={40} hid={!x.name} />
                  <span>
                    <b>{r.label}</b>
                    <small>{x.name ? [x.title, x.rel].filter(Boolean).join(" · ") || "On file" : i.c.hidden ? "Opens with the company" : "Name and title: 1 credit opens both"}</small>
                  </span>
                </PersonBtn>
                <span className="cvp-tags">
                  {x.leader && (
                    <Chip kind="forest" sm>
                      Decides
                    </Chip>
                  )}
                  {reports && fn && (
                    <Chip kind="gold" sm>
                      Your role reports here
                    </Chip>
                  )}
                  {x.k && (
                    <Chip kind="cobalt" sm>
                      You know them
                    </Chip>
                  )}
                  {!x.p && <Chip sm>Not on Merlin yet</Chip>}
                </span>
                {x.p ? <PersonContacts r={r} profile /> : <span className="m-small cvp-yours">{x.k?.why ?? "In your own contacts"}</span>}
                <span className="cvp-acts">
                  {x.p ? (
                    <GiveChips gives={personGives(c.me, co, x.p, 2).filter((g) => g.t.field !== "email" && g.t.field !== "phone" && g.t.field !== "linkedin")} />
                  ) : (
                    <button type="button" className="m-give sm" onClick={() => ui.openAdd({ companyId: i.c.id, mode: "person" })} title="They aren't on Merlin's record yet. Adding them earns a credit.">
                      <Ic n="plus" />
                      Add them{addEarn ? ` · ${EARN_WORDS[addEarn]}` : ""}
                    </button>
                  )}
                  {!i.c.hidden && x.name && (
                    <DraftBtn r={r} className="m-btn m-btn-ghost m-btn-sm">
                      <Ic n="send" />
                      Draft a note
                    </DraftBtn>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {list.length > SHOW && (
        <button type="button" className="m-btn m-btn-ghost m-btn-sm evb" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? "Show fewer" : `See all ${list.length} people`}
          <Ic n="down" />
        </button>
      )}
      {i.c.hidden && list.length > 0 && (
        <div className="m-panel-b">
          <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={onRecord}>
            <Ic n="lock" />
            See what opens the company
          </button>
        </div>
      )}
    </section>
  );
}

/** A seat holder as a Move, for the note (Message on Merlin, Invite to connect): only a name the record shows. */
function holderDraft(i: CoInfo, s: SeatLine, act: "merlin" | "invite"): { m: Move; row: RadarRow } {
  const base = { id: i.c.id, name: i.c.name, hidden: false, facts: "", hiring: false, open: null, band: null, why: "", title: "", line: "" };
  const email = s.name ? emailOnFile([...s.e.people, ...i.c.people], s.name) : null;
  return {
    m: { ...base, way: { kind: "holder", seatId: s.id, fn: s.fn, role: s.role, name: s.name, member: s.member, invite: s.invite, email }, do: act === "merlin" ? "holderMessage" : "holderInvite" },
    row: { id: i.c.id, kinds: [], lines: [] },
  };
}

/** The one action for a fractional who held a seat there. */
export function HolderAct({ i, w, onRecord }: { i: CoInfo; w: Pick<SeatWay, "s" | "act">; onRecord: () => void }) {
  const c = useApp();
  const ui = useUi();
  const [draft, setDraft] = useState<{ m: Move; row: RadarRow } | null>(null);
  const s = w.s;
  const name = s.name;
  if (w.act === "company")
    return (
      <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={onRecord}>
        <Ic n="lock" />
        See what opens the company
      </button>
    );
  if (w.act === "see")
    return (
      <button type="button" className="m-btn m-btn-secondary m-btn-sm" title="Merlin quotes the price and asks before it spends." onClick={() => void ui.unlock({ entity: "engagement", id: s.id, field: "operator" })}>
        <Ic n="lock" />
        See who held it
      </button>
    );
  if (!name) return null;
  if (w.act === "profile")
    return (
      <a className="m-btn m-btn-secondary m-btn-sm" href={profileSearch(name, i.c.hidden ? null : i.c.name)} target="_blank" rel="noopener noreferrer" title={`${first(name)} isn't on Merlin yet. This opens a search for their public profile.`}>
        <Ic n="link" />
        Their public profile
      </a>
    );
  return (
    <>
      <button type="button" className={`m-btn m-btn-sm ${w.act === "merlin" ? "m-btn-primary" : "m-btn-secondary"}`} onClick={() => setDraft(holderDraft(i, s, w.act as "merlin" | "invite"))} title={w.act === "merlin" ? `${first(name)} is on Merlin. You see the note before it goes.` : `${first(name)} isn't on Merlin yet. The note carries their seat's claim link, and you send it yourself.`}>
        <Ic n={w.act === "merlin" ? "chat" : "plus"} />
        {w.act === "merlin" ? "Message on Merlin" : s.invite?.at ? "Invite again" : "Invite to connect"}
      </button>
      {draft && <DraftSheet draft={draft} to={{ name, role: s.role }} hideWarmth onClose={() => setDraft(null)} onAgent={() => (setDraft(null), c.openPage("agent"))} />}
    </>
  );
}

/** The fractionals who held seats there, as ways in. */
export function SeatWayList({ i, ways, onRecord, max = 3 }: { i: CoInfo; ways: SeatWay[]; onRecord: () => void; max?: number }) {
  const [all, setAll] = useState(false);
  if (!ways.length) return null;
  const list = all ? ways : ways.slice(0, max);
  return (
    <div className="cvw">
      <p className="m-eyebrow muted">Through fractionals who worked there</p>
      <ul className="cvw-list">
        {list.map((w) => (
          <li key={w.s.id} data-seatway={w.s.id}>
            <Av name={w.s.name ?? ""} s={36} hid={!w.s.name} />
            <span className="cvw-t">
              <b>{w.line}</b>
              <small>{[w.s.role ?? (w.s.fn ? `${w.s.fn} seat` : null), seatDates(w.s), w.s.member ? "On Merlin" : w.s.invite ? "Not on Merlin yet" : null].filter(Boolean).join(" · ")}</small>
            </span>
            <HolderAct i={i} w={w} onRecord={onRecord} />
          </li>
        ))}
      </ul>
      {ways.length > max && (
        <button type="button" className="m-btn m-btn-ghost m-btn-sm" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? "Show fewer" : `See all ${ways.length}`}
          <Ic n="down" />
        </button>
      )}
      <p className="m-small">A fractional who held a seat there knows who decides and how they buy. Building that relationship is a way in, and a referral partner later.</p>
    </div>
  );
}

/** Every fractional seat on file there, current and past. */
export function SeatsPanel({ i, seats, ways, onRecord }: { i: CoInfo; seats: SeatLine[]; ways: SeatWay[]; onRecord: () => void }) {
  const ui = useUi();
  if (!seats.length) return null;
  const actOf = new Map(ways.map((w) => [w.s.id, w]));
  return (
    <section className="m-panel cvs" aria-labelledby="cvs-h">
      <div className="m-panel-h">
        <div>
          <p className="m-eyebrow gold">Fractional seats here</p>
          <h2 className="m-h3" id="cvs-h" style={{ marginTop: 8 }}>
            {seats.length === 1 ? "One fractional seat is on file." : `${numWord(seats.length)} fractional seats are on file.`}
          </h2>
          {openRolesApart(openRolesN(i)) && <p className="m-small cvs-roles">{openRolesApart(openRolesN(i))}</p>}
          <p className="m-small" style={{ marginTop: 6 }}>
            Who held each seat, current and past. {i.c.hidden ? "Who held them opens with the company." : "Anyone who worked here can be a way in."}
          </p>
        </div>
      </div>
      <ul className="m-list cvs-list">
        {seats.map((s) => {
          const w = actOf.get(s.id);
          return (
            <li key={s.id} data-seat={s.id}>
              <span className="cvs-fn">{s.fn ? <Chip sm>{s.fn}</Chip> : null}</span>
              <span className="cvs-t">
                <b>{s.role ?? (s.fn ? `Fractional ${s.fn}` : "A fractional seat")}</b>
                <small>
                  {s.you
                    ? "Your seat"
                    : s.name
                      ? s.name
                      : s.holder === "company"
                        ? "Who held it opens with the company"
                        : s.holder === "locked"
                          ? "Who held it: opens for a credit"
                          : s.holder === "hidden"
                            ? "A fractional who keeps their name private"
                            : "Nobody named yet"}
                  {seatDates(s) ? ` · ${seatDates(s)}` : ""}
                </small>
              </span>
              <span className="cvs-st">
                <Chip kind={s.active ? "forest" : "soft"} sm>
                  {s.active ? "Current" : "Past"}
                </Chip>
              </span>
              <span className="cvs-act">
                {w ? (
                  <HolderAct i={i} w={w} onRecord={onRecord} />
                ) : s.rival && s.name ? (
                  <span className="m-small">Their current fractional in your function</span>
                ) : s.holder === "nobody" && !s.you && !i.c.hidden ? (
                  <button type="button" className="m-give sm" onClick={onRecord} title="Know who held it? Adding them earns a credit.">
                    <Ic n="plus" />
                    Add who held it
                  </button>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
      {!i.c.hidden && (
        <div className="m-panel-b">
          <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => ui.openAdd({ companyId: i.c.id, mode: "engagement" })}>
            <Ic n="plus" />
            Add a seat you know of
          </button>
        </div>
      )}
    </section>
  );
}

/** The note to whoever decides, when nobody there is named yet: the company's free facts, no name, nothing sent. */
function directFacts(i: CoInfo, me: ReturnType<typeof useApp>["me"], row: RadarRow): NoteFacts {
  const fn = me.function && me.function !== "Other" && me.function !== "Executive" ? me.function : null;
  return {
    kind: "buyer",
    company: i.c.name,
    to: null,
    since: null,
    saw: sawClause(row, i.c.name),
    me: { first: first(me.name), name: me.name, as: myWords(me.title, me.function), fn, clients: clientKinds(me.icp) },
    seat: null,
    role: null,
    link: null,
    pattern: buyerCtx(i.c, me, null),
  };
}

/** No warm path: the terraces up to a door not open yet, and the next three steps, each one tap. */
export function NoPath({ i, steps, line, fn, radar }: { i: CoInfo; steps: NoPathSteps; line: ReportLine | null; fn: string | null; radar: RadarRow | null }) {
  const c = useApp();
  myTitle = c.me.title ?? null;
  const ui = useUi();
  const skin = useSkinArt();
  const [draft, setDraft] = useState<{ m: Move; row: RadarRow; facts: NoteFacts } | null>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const L = steps.leader;
  const addEarn = earnOf(c.me, { entity: "contact", field: "name", companyId: i.c.id, own: cardCo(i).own });
  const plus = addEarn ? ` · ${EARN_WORDS[addEarn]}` : "";
  const r = L ? refOf(i, L) : null;
  const openDirect = () => {
    const row: RadarRow = radar ?? { id: i.c.id, kinds: [], lines: [] };
    const base = { id: i.c.id, name: i.c.name, hidden: false, facts: "", hiring: false, open: null, band: null, why: "", title: "", line: "", way: { kind: "none" as const }, do: "buyer" as const };
    setDraft({ m: base, row, facts: directFacts(i, c.me, row) });
  };
  return (
    <div className="m-panel-b nopath cvn" data-nopath>
      <div className={`np-art${skin ? " np-door" : ""}`}>{skin ? <TerraceDoor /> : <Art name="trailhead" />}</div>
      <div className="cvn-b">
        <ol className="cvn-steps">
          <li data-step="leader">
            <span className="cvn-n">1</span>
            <div>
              {L && r ? (
                <>
                  <b>
                    Reach {L.name ?? (L.title ? `their ${L.title}` : "who decides")}
                    {L.name && L.title ? `, ${L.title}` : ""}.
                  </b>
                  <small>{line?.to === L && fn ? `A ${roleOf(fn)} here would report to them${steps.leaderWhy ? `: ${steps.leaderWhy}` : ""}.` : "Who decides here, from Merlin's data."}</small>
                  <span className="cvn-acts">
                    <PersonBtn r={r} className="m-btn m-btn-secondary m-btn-sm">
                      <Ic n="person" />
                      Their card
                    </PersonBtn>
                    {L.p && <PersonContacts r={r} />}
                  </span>
                </>
              ) : (
                <>
                  <b>Merlin has no leader on file here yet.</b>
                  <small>{fn ? `Find who a ${roleOf(fn)} would report to (the CEO, at a small company) and add them.` : "Find the CEO or who decides, and add them."}</small>
                  <span className="cvn-acts">
                    <button ref={addRef} type="button" className="m-give" onClick={() => ui.openAdd({ companyId: i.c.id, mode: "person" })}>
                      <Ic n="plus" />
                      Add the leader you find{plus}
                    </button>
                  </span>
                </>
              )}
            </div>
          </li>
          <li data-step="look">
            <span className="cvn-n">2</span>
            <div>
              <b>Look at their own pages for the right person.</b>
              <small>Their team page and public company page usually name who leads each team. Add who you find to Merlin, and it earns a credit.</small>
              <span className="cvn-acts">
                {[steps.team, steps.site, steps.page]
                  .filter((x): x is { href: string; label: string } => !!x)
                  .filter((x, n, a) => a.findIndex((y) => y.href === x.href) === n)
                  .slice(0, 2)
                  .map((x) => (
                    <a key={x.href} className="m-btn m-btn-secondary m-btn-sm" href={x.href} target="_blank" rel="noopener noreferrer">
                      <Ic n={x.label === "Their company page" ? "building" : "globe"} />
                      {x.label}
                    </a>
                  ))}
                <button type="button" className="m-give" onClick={() => ui.openAdd({ companyId: i.c.id, mode: "person" })}>
                  <Ic n="plus" />
                  Add who you find{plus}
                </button>
              </span>
            </div>
          </li>
          <li data-step="draft">
            <span className="cvn-n">3</span>
            <div>
              <b>Draft a direct note{steps.draftTo?.name ? ` to ${first(steps.draftTo.name)}` : ""}.</b>
              <small>In your voice, from what is on file. Nothing goes out until you send it.</small>
              <span className="cvn-acts">
                {steps.draftTo && r ? (
                  <DraftBtn r={r} className="m-btn m-btn-primary m-btn-sm">
                    <Ic n="send" />
                    Draft a note
                  </DraftBtn>
                ) : (
                  <button type="button" className="m-btn m-btn-primary m-btn-sm" onClick={openDirect}>
                    <Ic n="send" />
                    Draft a note
                  </button>
                )}
              </span>
            </div>
          </li>
        </ol>
      </div>
      {draft && <DraftSheet draft={{ m: draft.m, row: draft.row }} facts={draft.facts} to={null} hideWarmth onClose={() => setDraft(null)} onAgent={() => (setDraft(null), c.openPage("agent"))} />}
    </div>
  );
}

