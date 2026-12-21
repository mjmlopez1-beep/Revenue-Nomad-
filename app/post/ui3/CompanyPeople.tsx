"use client";

/**
 * The Intelligence view's people, fractional seats and next steps (app/post/ui3/Company.tsx), read
 * from app/post/ui3/coIntel.ts so the full record lists the same people:
 *
 *   PeoplePanel   the people to target, grouped (coIntel.ts pathsIn): warm paths in (people the member
 *                 knows there, fellow fractionals who held seats there), direct paths in (who decides,
 *                 the hiring leader, who the member's role would report to), then everyone else on file.
 *                 Every name opens the person view (PersonCard, or HolderCard for a seat holder): who
 *                 they are, how long, why they matter, and the contact state with its one action
 *                 (You have their email; On Merlin: unlock it; Not on Merlin yet: Enrich with Clay).
 *                 A contact of the member's with no record: Add them.
 *   SeatsPanel    the fractional seats on file, current and past, with who held each (as the record
 *                 lets the member see it) and the way to reach them.
 *   SeatWayList   those fractionals as ways in ("Ana was their Fractional CTO", "2024 to 2026" under it).
 *   NoPath        no warm path: the terraces up to a door not open yet, and three next steps.
 *
 * Nothing goes out without the member's tap: Message on Merlin and Invite to connect open the note
 * first, and every spend is the record's own unlock (it quotes and asks first).
 */
import { openSeatView } from "../seatsPage/seatEdit";
import { ConnectInvite } from "../ConnectInvite";
import { HowThis } from "../HowThis";
import { IntroAsk } from "../IntroAsk";
import { chosenVoice } from "@/lib/voice";
import { useMemo, useRef, useState, type ReactNode } from "react";
import type { RadarRow } from "@/lib/radar/types";
import type { Move } from "@/lib/moves";
import { buyerCtx } from "@/lib/moves";
import { clientKinds, myWords } from "@/lib/partners";
import { draftNote, gmailLink, noteFacts, sawClause, type NoteFacts } from "@/lib/moveNote";
import { companyStory } from "@/lib/outreachStory";
import { useApp } from "../shell/pages";
import { useUi } from "../ui";
import { useKnown } from "../network/usePaths";
import { shown, type CoInfo } from "../model";
import type { PersonRec } from "@/lib/tableTypes";
import type { KnownPersonView } from "@/lib/paths/types";
import { clayValueOf, useClay } from "../clayClient";
import { ClayAdd, ClayButton, ClayValue, ENRICH_EMAIL, useClayFind } from "../clay/Clay";
import { useToast } from "../../ui/shared";
import { copyText } from "../hooks";
import { noEmailWords } from "../NoEmail";
import { emailOnFile } from "../company/sections/env";
import { Art } from "./illustrations";
import { BallArt } from "../ball";
import { Ic } from "./icons";
import { Av, Chip } from "./parts";
import { coName } from "./model";
import { AddToMerlin, DraftBtn, DraftSheet, GiveChips, PcAbout, PcHead, PersonBtn, PersonContacts, PopCard, cardCo, type PersonRef } from "./PersonCard";
import { clayNeverOf, earnAmt, earnMark, earnOf, personGives, tenureLine, whyTheyMatter, type WhyIn } from "./personModel";
import { ImportPicker } from "./ImportPicker";
import { useAddThem } from "./AddConfirm";
import { coPeople, hireFnOf, hiringManager, leadersFirst, linkedInPeople, nameKey, openRolesApart, openRolesN, openRolesOf, pathsIn, reportLine, seatCountWords, seatWays, seatWayDates, seatsOf, profileSearch, seatDates, webLink, type CoPerson, type NoPathSteps, type PathPerson, type ReportLine, type SeatLine, type SeatWay } from "./coIntel";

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

/**
 * Nobody the member knows is on file there: the one way to fix it, connecting their contacts through the flows Merlin
 * already has (Google, the LinkedIn connections file, a contacts file, or their own Claude or ChatGPT on Agent access).
 */
export function ConnectContacts({ className = "m-btn m-btn-secondary m-btn-sm" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} data-connect-contacts onClick={() => setOpen(true)}>
        <Ic n="plus" />
        Connect your network
      </button>
      {open && <ImportPicker assistant title="Connect your network" lede="Merlin shows how to use your network to get connected to companies." backLabel="Back to the company" onClose={() => setOpen(false)} />}
    </>
  );
}

/** The warm-paths empty state: what is true, and the button that changes it. */
export function NobodyKnown() {
  return (
    <div className="cvp-none cvp-act" data-warm-empty>
      <p className="m-sub">Nobody you know is here yet.</p>
      <ConnectContacts />
    </div>
  );
}

/** The why a row shows under the name, in a few words. */
const TAG_WORDS: Record<PathPerson["tags"][number], string> = { known: "You know them", top: "Top of the company", decides: "Decides", hiring: "Hiring leader", reports: "Your role reports here" };
const TAG_KIND: Record<PathPerson["tags"][number], "cobalt" | "forest" | "gold"> = { known: "cobalt", top: "forest", decides: "forest", hiring: "forest", reports: "gold" };

/** What the person view needs to say why they matter, from the company page's own facts. */
function whyOf(x: CoPerson, tags: PathPerson["tags"], line: ReportLine | null, fn: string | null): WhyIn {
  return {
    leader: x.leader,
    top: tags.includes("top"),
    reportsTo: tags.includes("reports") && fn ? { role: roleOf(fn), why: line?.why ?? null } : null,
  };
}

/** One person row: their name (opens the person view), title, why, the tags, the contact states in short, Draft a note. */
function PersonRow({ i, x, tags, line, fn }: { i: CoInfo; x: CoPerson; tags: PathPerson["tags"]; line: ReportLine | null; fn: string | null }) {
  const c = useApp();
  const co = cardCo(i);
  const r: PersonRef = { ...refOf(i, x), why: whyOf(x, tags, line, fn), tags };
  const addEarn = !i.c.hidden ? earnOf(c.me, { entity: "contact", field: "name", companyId: i.c.id, own: co.own }) : null;
  const addThem = useAddThem();
  // What Add them adds: the same input opens the sheet and words the button, so its total is the sheet's.
  const addIn = { companyId: i.c.id, company: i.c.name, own: co.own, name: x.name, title: x.title, rel: x.rel, tags, known: x.k, knownKey: x.k?.key ?? null };
  // Their title, then how the member knows them on its own line ("3 LinkedIn messages both ways, last in May"): each reads in full, wrapping on a phone.
  const sub = x.name ? x.title || x.rel || (x.k?.why ? null : "On file") : i.c.hidden ? "Opens with the company" : "Name and title: 1 credit opens both";
  const how = x.name ? x.k?.why ?? null : null;
  return (
    <li data-person={x.key} className="cvp-row">
      {/* Who they are, with why ("Decides") right beside the name, never floating at the far edge (owner, Dec 18, 2026). */}
      <div className="cvp-who">
        <PersonBtn r={r} className="m-person" title={`${x.name ?? "This person"}: who they are, why they matter, and how to reach them`}>
          <Av name={x.name ?? ""} s={40} hid={!x.name} />
          <span>
            <b>{r.label}</b>
            {sub && <small>{sub}</small>}
            {how && <small className="cvp-how">{how}</small>}
          </span>
        </PersonBtn>
        <span className="cvp-tags">
          {tags.map((t) => (
            <Chip key={t} kind={TAG_KIND[t]} sm>
              {t === "reports" && !fn ? "Decision maker" : TAG_WORDS[t]}
            </Chip>
          ))}
          {!x.p && <Chip sm>Not on Merlin</Chip>}
        </span>
      </div>
      {x.p ? <PersonContacts r={r} profile compact /> : x.k?.email || (x.name && !i.c.hidden) ? <PersonContacts r={r} compact /> : <span className="m-small cvp-yours">{x.k?.why ?? "In your own contacts"}</span>}
      <span className="cvp-acts">
        {x.p ? (
          <GiveChips gives={personGives(c.me, co, x.p, 2).filter((g) => g.t.field !== "email" && g.t.field !== "phone" && g.t.field !== "linkedin")} />
        ) : addThem.junk(addIn) ? null : (
          <button
            type="button"
            className="m-give sm"
            data-add-them
            {...earnMark(addThem.words(addIn) ? addThem.words(addIn)!.amt : earnAmt(addEarn), addThem.words(addIn)?.words ?? "Add them")}
            onClick={() => addThem.open(addIn)}
            title={`Check what Merlin will add for ${x.name ?? "them"}, then add it. Nothing is sent until you tap.`}
          >
            <Ic n="plus" />
            {addThem.words(addIn)?.words ?? "Add them"}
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
}

/**
 * A fellow fractional who held a seat there, on one line: who they are and when on the left (their name opens their
 * person view, HolderCard), the one way in on the right. No email tools here (owner, Dec 18, 2026): Connect sends
 * through Merlin on the member's behalf, so the row needs no email; the person view still has them. The section's own
 * title says they are fellow fractionals, so the row doesn't say it again.
 */
function SeatRow({ i, w, onRecord }: { i: CoInfo; w: SeatWay; onRecord: () => void }) {
  // Nobody to connect with yet (not named, or a locked company): what opens them, beside the name.
  const why = w.s.name && !w.s.member ? null : w.s.member ? "On Merlin" : w.s.holder === "company" ? "Opens with the company" : "Who it is: 1 credit";
  return (
    <li data-seatway={w.s.id} className="cvp-row cvp-seat">
      <div className="cvp-who">
        <HolderBtn i={i} w={w} onRecord={onRecord} className="m-person">
          <Av name={w.s.name ?? ""} s={40} hid={!w.s.name} pic={w.s.name ? w.s.e.holderPic : null} />
          <span>
            <b>{w.s.name ?? (w.s.active ? `Their current ${w.s.what}` : `Their former ${w.s.what}`)}</b>
            <small>{[w.s.name ? (w.s.role || w.s.fn ? w.s.what : "A fractional seat") : null, seatDates(w.s)].filter(Boolean).join(" · ")}</small>
          </span>
        </HolderBtn>
        {why && (
          <span className="cvp-tags">
            <Chip sm>{why}</Chip>
          </span>
        )}
      </div>
      <span className="cvp-acts">
        <HolderAct i={i} w={w} onRecord={onRecord} />
      </span>
    </li>
  );
}

/**
 * The member's own contact for a fractional who held a seat there ("You know this person", from their Google contacts or
 * their own files): matched by the seat, else by their full name at this company. The member's own, never another's.
 */
export function useHolderKnown(i: CoInfo, s: Pick<SeatLine, "id" | "name">): KnownPersonView | null {
  const known = useKnown().known;
  return useMemo(() => {
    if (!known || !s.name || i.c.hidden) return null;
    const all = [...(known.holders ?? []), ...known.people].filter((x) => !x.away);
    const nk = nameKey(s.name);
    return all.find((x) => x.seats?.includes(s.id)) ?? all.find((x) => !!nk && nameKey(x.name) === nk && (x.company === i.c.id || !!x.seats?.length)) ?? null;
  }, [known, i, s.id, s.name]);
}

/** Their record on Merlin by name, at the seat or the company: where Add it to Merlin and Add their email put it. */
const holderRec = (i: CoInfo, s: SeatLine): PersonRec | null => {
  if (!s.name) return null;
  const k = nameKey(s.name);
  return [...s.e.people, ...i.c.people].find((p) => p.cells.name?.s === "value" && nameKey(p.cells.name.v) === k) ?? null;
};

/**
 * How to reach a fellow fractional who held a seat there, by email: their email on file (nothing here); else the one in
 * the member's own contacts ("In your Google contacts", with Use it and Add it to Merlin for a credit, only on that tap);
 * else the find-email button (Clay connected or not; switched off, with why, for someone never sent to Clay) and Add
 * their email where Merlin holds their record. A member on Merlin is reached on Merlin. `compact`: a list row's line.
 */
export function HolderReach({ i, s, compact = false, gmail = null }: { i: CoInfo; s: SeatLine; compact?: boolean; gmail?: string | null }) {
  const c = useApp();
  const ui = useUi();
  const k = useHolderKnown(i, s);
  const f = useClayFind("s", s.id, "email", s.name ? first(s.name) : undefined);
  if (!s.name || i.c.hidden) return null;
  const firstName = first(s.name);
  const rec = holderRec(i, s);
  if (emailOnFile([...s.e.people, ...i.c.people], s.name)) return null;
  const mine = k?.email ?? null;
  const fact = rec ? { entity: "contact" as const, id: rec.id, field: "email" } : null;
  const canAdd = !!fact && rec?.cells.email?.s === "empty";
  const earn = canAdd ? earnOf(c.me, { entity: "contact", field: "email", companyId: i.c.id, own: cardCo(i).own }) : null;
  if (mine)
    return (
      <div className="gk" data-holder-known data-state="have">
        <span className="gk-h">
          <span className="gk-l">{k?.src.includes("google") ? "In your Google contacts" : "In your own contacts"}</span>
          <span className="gk-v">{mine}</span>
        </span>
        {!compact && <small className="gk-n">{canAdd ? "Only you see this email. Merlin has it only if you add it." : "Only you see this email."}</small>}
        <span className="gk-a">
          <a className="m-btn m-btn-secondary m-btn-sm" href={gmail ?? `mailto:${mine}`} {...(gmail ? { target: "_blank", rel: "noopener noreferrer" } : {})} data-use-it title={gmail ? "Opens Gmail with their email and your note. Nothing is sent until you send it." : "Opens your mail app with their email. Nothing is sent until you send it."}>
            <Ic n="mail" />
            {/* Name the move (button audit #33): "Email Melissa", never a bare "Use it". */}
            Email {firstName || "them"}
          </a>
          {canAdd && fact && <AddToMerlin fact={fact} value={mine} earn={earn} first={firstName} field="email" />}
        </span>
      </div>
    );
  if (s.member) return null;
  return (
    <div className="gk" data-holder-find>
      {f.value ? (
        <ClayValue value={f.value} label="Email" add={canAdd && fact ? <ClayAdd fact={{ entity: "contact", id: fact.id, field: "email" }} value={f.value} at={{ companyId: i.c.id, own: cardCo(i).own }} who={firstName} /> : null} />
      ) : (
        <span className="gk-a">
          <ClayButton f={f} kind="s" id={s.id} field="email" who={firstName} never={clayNeverOf(cardCo(i))} label={ENRICH_EMAIL} />
          {canAdd && fact && (
            <button type="button" className="m-give" data-add-email {...earnMark(earnAmt(earn), "Add their email")} onClick={(e) => ui.edit(e.currentTarget, fact)}>
              <Ic n="plus" />
              Add their email
            </button>
          )}
        </span>
      )}
      {f.line}
    </div>
  );
}

/**
 * The people to target at the company, the same in both views of it (the Intelligence view here, the full record's
 * People tab): warm paths in (people the member knows, fellow fractionals who held seats there), direct paths in (who
 * decides, the hiring leader, who the role reports to), then everyone else on file. Every name opens the person view.
 */
export function PeoplePanel({ i, list, line, fn, ways, onRecord }: { i: CoInfo; list: CoPerson[]; line: ReportLine | null; fn: string | null; ways: SeatWay[]; onRecord: () => void }) {
  const c = useApp();
  myTitle = c.me.title ?? null;
  const ui = useUi();
  const [all, setAll] = useState(false);
  const co = useMemo(() => cardCo(i), [i]);
  const g = useMemo(() => pathsIn(list, line, ways, fn), [list, line, ways, fn]);
  const addEarn = !i.c.hidden ? earnOf(c.me, { entity: "contact", field: "name", companyId: i.c.id, own: co.own }) : null;
  const plus = earnAmt(addEarn);
  // Who hires for the function the signals point to (their open roles, else the member's own function): owner beta
  // 2026-12-03, "We don't know who the hiring manager was or who the marketing team reports into".
  const hireFn = useMemo(() => hireFnOf(i, fn), [i, fn]);
  const fromRoles = !!hireFn && openRolesOf(i).some((r) => r.fn === hireFn);
  const hm = useMemo(() => hiringManager(list, hireFn, shown(i.c.cells.employees), fromRoles), [list, hireFn, i.c.cells.employees, fromRoles]);
  const deciders = g.direct.filter((p) => p.x.key !== hm.person?.key);
  const hmKnown = !!hm.person && g.warm.some((p) => p.x.key === hm.person!.key);
  const rest = all ? g.rest : g.rest.slice(0, SHOW);
  const headOf = /^the head of /.test(hm.role) && hireFn && hireFn !== "Executive" && hireFn !== "Other";
  const find = linkedInPeople(shown(i.c.cells.linkedin), headOf ? hireFn : null);
  // With no LinkedIn page on file, their website (its front page, never a deep page that may have moved).
  const site = find ? null : webLink(shown(i.c.cells.website));
  return (
    <section className="m-panel m-tabbed cv-onfile cvp" aria-labelledby="cvp-h" data-people data-who-decides>
      <div className="m-panel-h">
        <div>
          <p className="m-eyebrow tab forest">Who hires here</p>
          <h2 className="m-h3" id="cvp-h" style={{ marginTop: 8 }}>
            {i.c.hidden
              ? "The decision maker opens with the company"
              : hm.person?.name
                ? `${hm.person.name}${hm.person.title ? `, ${hm.person.title},` : ""} most likely hires ${hireFn ? `for ${hireFn}` : "here"}`
                : hm.person
                  ? `Their ${hm.person.title ?? (/^(decision maker|hiring for the seat)$/i.test(hm.person.rel ?? "") ? "decision maker" : "leader")} most likely hires ${hireFn ? `for ${hireFn}` : "here"}`
                  : `Merlin doesn't know who hires ${hireFn ? `for ${hireFn} ` : ""}here yet`}
          </h2>
          {!i.c.hidden && <HowThis>{[hm.why, hm.person ? null : `Look for ${hm.role}.`].filter(Boolean).join(" ")}</HowThis>}
        </div>
        {!i.c.hidden && (
          <button type="button" className="m-give" {...earnMark(plus, "Add a person")} onClick={() => ui.openAdd({ companyId: i.c.id, mode: "person" })} title="Add someone who works here. Each fact you add earns a credit.">
            <Ic n="plus" />
            Add a person
          </button>
        )}
      </div>

      <div className="cvp-g" data-group="hiring">
        <p className="m-eyebrow forest">Likely hiring manager</p>
        {hm.person && !hmKnown ? (
          <ul className="m-list cv-of cvp-list">
            <PersonRow i={i} x={hm.person} tags={pathsIn([hm.person], line, [], fn).direct[0]?.tags ?? []} line={line} fn={fn} />
          </ul>
        ) : hm.person ? (
          <p className="m-sub cvp-none">You know them: they are under People you know.</p>
        ) : i.c.hidden ? (
          // A locked company: its people open with it, by the head's one Unlock button (owner 2026-12-14: no button of their own here).
          <p className="m-sub cvp-none">Opens with the company</p>
        ) : (
          <div className="cvp-none cvp-act" data-find-leader>
            {find && (
              <a className="m-btn m-btn-secondary m-btn-sm" href={find} target="_blank" rel="noopener noreferrer" title="Their people on LinkedIn, in a new tab">
                <Ic n="search" />
                {headOf ? `Find their head of ${hireFn} on LinkedIn` : "Find their CEO on LinkedIn"}
              </a>
            )}
            {site && (
              <a className="m-btn m-btn-secondary m-btn-sm" href={site} target="_blank" rel="noopener noreferrer">
                <Ic n="globe" />
                Website
              </a>
            )}
            <button type="button" className="m-give" {...earnMark(plus, "Add the leader you know")} onClick={() => ui.openAdd({ companyId: i.c.id, mode: "person" })}>
              <Ic n="plus" />
              Add the leader you know
            </button>
          </div>
        )}
      </div>

      {deciders.length > 0 && (
        <div className="cvp-g" data-group="direct">
          <p className="m-eyebrow forest">Decision makers</p>
          <ul className="m-list cv-of cvp-list">
            {deciders.map((p) => (
              <PersonRow key={p.x.key} i={i} x={p.x} tags={p.tags} line={line} fn={fn} />
            ))}
          </ul>
        </div>
      )}

      <div className="cvp-g" data-group="warm">
        <p className="m-eyebrow cobalt">People you know here</p>
        {g.warm.length ? (
          <ul className="m-list cv-of cvp-list">
            {g.warm.map((p) => (
              <PersonRow key={p.x.key} i={i} x={p.x} tags={p.tags} line={line} fn={fn} />
            ))}
          </ul>
        ) : i.c.hidden ? (
          <p className="m-sub cvp-none">Opens with the company</p>
        ) : (
          <NobodyKnown />
        )}
      </div>

      {g.seats.length > 0 && (
        <div className="cvp-g" data-group="seats">
          <p className="m-eyebrow gold">Fractionals who held seats here</p>
          <ul className="m-list cv-of cvp-list">
            {g.seats.map((w) => (
              <SeatRow key={w.s.id} i={i} w={w} onRecord={onRecord} />
            ))}
          </ul>
        </div>
      )}

      {g.rest.length > 0 && (
        <div className="cvp-g" data-group="rest">
          <p className="m-eyebrow muted">Others on file</p>
          <ul className="m-list cv-of cvp-list">
            {rest.map((x) => (
              <PersonRow key={x.key} i={i} x={x} tags={[]} line={line} fn={fn} />
            ))}
          </ul>
          {g.rest.length > SHOW && (
            <button type="button" className="m-btn m-btn-ghost m-btn-sm evb" aria-expanded={all} onClick={() => setAll((v) => !v)}>
              {all ? "Show fewer" : `See all ${g.rest.length}`}
              <Ic n="down" />
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * The same People to target on the full record's People tab (both views of a company list the same people, grouped the
 * same way, and every name opens the same person view). `onLocked`: what opens the company, on the record.
 */
export function RecordPeople({ i, onLocked }: { i: CoInfo; onLocked: () => void }) {
  const c = useApp();
  const known = useKnown().known;
  const fn = c.me.function && c.me.function !== "Other" ? c.me.function : null;
  const all = useMemo(() => coPeople(i, known?.people), [i, known]);
  const ordered = useMemo(() => leadersFirst(all), [all]);
  const line = useMemo(() => reportLine(all, fn, c.me.title ?? null, shown(i.c.cells.employees)), [all, fn, c.me.title, i.c.cells.employees]);
  const ways = useMemo(() => seatWays(seatsOf(i, fn)), [i, fn]);
  return (
    <div className="u3 u3p cvp-rec" data-record-people>
      <PeoplePanel i={i} list={ordered} line={line} fn={fn} ways={ways} onRecord={onLocked} />
    </div>
  );
}

/** A seat holder's name or avatar as a button that opens their person view. */
export function HolderBtn({ i, w, onRecord, className = "", children }: { i: CoInfo; w: SeatWay; onRecord: () => void; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={ref} type="button" className={`pc-btn ${className}`} aria-haspopup="dialog" aria-expanded={open} onClick={(e) => (e.stopPropagation(), setOpen((x) => !x))}>
        {children}
      </button>
      {open && ref.current && <HolderCard at={ref.current} i={i} w={w} onRecord={onRecord} onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * A fellow fractional who held a seat there, as a person view: who they are (the seat's role), how long (the seat's
 * dates), why they matter (they know who decides and how the company buys), and how to reach them: on Merlin (Message
 * on Merlin), their email when the member has it (Open in Gmail with the note), else "No email on file" with the one
 * way there is (Invite to connect with the seat's claim link, their public profile, or opening who held it).
 */
function HolderCard({ at, i, w, onRecord, onClose }: { at: HTMLElement; i: CoInfo; w: SeatWay; onRecord: () => void; onClose: () => void }) {
  const c = useApp();
  const toast = useToast();
  const s = w.s;
  const name = s.name;
  const firstName = name ? first(name) : null;
  const known = useHolderKnown(i, s);
  const { mine } = useClay();
  const onFile = name && !i.c.hidden ? emailOnFile([...s.e.people, ...i.c.people], name) : null;
  // Their email on file, else the member's own (their Google contacts or files), else what the member's Clay found.
  const ownEmail = !onFile && name && !i.c.hidden ? (known?.email ?? clayValueOf(mine, "s", s.id, "email")) : null;
  const email = onFile ?? ownEmail;
  const note = useMemo(() => (name && !i.c.hidden ? holderDraft(i, s, s.member ? "merlin" : "invite") : null), [i, s, name]);
  const facts = useMemo(() => (note ? noteFacts(note.m, note.row, c.me, typeof window === "undefined" ? "" : window.location.origin) : null), [note, c.me]);
  const text = useMemo(() => (facts ? draftNote(facts, c.me.voice ?? null) : null), [facts, c.me.voice]);
  const gmail = email && text ? gmailLink(email, text.subject, text.body) : null;
  const label = name ?? (s.active ? `Their current ${s.what}` : `Their former ${s.what}`);
  const why = whyTheyMatter({ seat: { what: s.what, active: s.active, member: s.member } });
  return (
    <PopCard at={at} label={label} onClose={onClose} dep={label}>
      <PcHead name={label} named={!!name} title={s.role || s.fn ? s.what : "A fractional seat"} co={cardCo(i)} onClose={onClose} pic={name ? s.e.holderPic : null} />
      <div className="pc-chips">
        <span className="m-chip sm cobalt">Fellow fractional</span>
        <span className="m-chip sm">{s.active ? "Current seat" : "Past seat"}</span>
      </div>
      <PcAbout role={`${s.what} at ${cardCo(i).words}`} tenure={tenureLine(s.start, s.active ? null : s.end)} why={why} />
      <div className="pc-sec pc-contact" data-pc="contact">
        <p className="m-eyebrow muted">How to reach them</p>
        {s.member ? (
          <div className="pc-st" data-state="have" data-field="merlin">
            <span className="pc-st-h">
              <span className="pc-st-l">Merlin</span>
              <b>On Merlin: message them</b>
            </span>
            <small>{firstName ?? "They"} {s.active ? "is" : "was"} their fractional and is a member. Your message goes to their Merlin inbox when you send it.</small>
          </div>
        ) : null}
        {ownEmail || (!email && name && !i.c.hidden && !s.member) ? (
          <div className="pc-st" data-state={ownEmail ? "have" : "missing"} data-field="email">
            <span className="pc-st-h">
              <span className="pc-st-l">Email</span>
              <b>{ownEmail ? "You have their email" : "No email yet"}</b>
            </span>
            {!ownEmail && <small>{`${noEmailWords(firstName)} ${s.invite ? "Find it, add it if you know it, or invite them to connect." : "Find it, or add it if you know it."}`}</small>}
            <HolderReach i={i} s={s} gmail={gmail} />
          </div>
        ) : email ? (
          <div className="pc-st" data-state="have" data-field="email">
            <span className="pc-st-h">
              <span className="pc-st-l">Email</span>
              <b>You have their email</b>
            </span>
            <span className="pc-st-v">
              <span className="pc-v">{email}</span>
            </span>
          </div>
        ) : (
          <div className="pc-st" data-state={w.act === "see" || w.act === "company" ? "unlock" : "missing"} data-field="email">
            <span className="pc-st-h">
              <span className="pc-st-l">Email</span>
              {/* A locked company: one line with the lock, never "On Merlin: unlock it" beside it (owner 2026-12-08). */}
              {w.act === "company" ? (
                <b className="pc-st-note" data-opens-with>
                  <Ic n="lock" />
                  Opens with the company
                </b>
              ) : (
                <b>{w.act === "see" ? "On Merlin: unlock it" : "No email yet"}</b>
              )}
            </span>
            {w.act !== "company" && (
              <small>
                {w.act === "see"
                  ? "Who held this seat is on Merlin. 1 credit opens who it is and their role. Merlin asks before it spends."
                  : `${noEmailWords(firstName)} ${s.member ? "Message them on Merlin instead." : s.invite ? "Invite them to connect: the note carries their seat's claim link, and you send it yourself." : "Find them on LinkedIn to reach them."}`}
              </small>
            )}
          </div>
        )}
        <span className="pc-st-a">
          <HolderAct i={i} w={w} onRecord={() => (onClose(), onRecord())} />
          {gmail && !ownEmail && (
            <a className="m-btn m-btn-secondary m-btn-sm" href={gmail} target="_blank" rel="noopener noreferrer" data-gmail>
              <Ic n="mail" />
              Open in Gmail
            </a>
          )}
          {text && (
            <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => void copyText(`${text.subject}\n\n${text.body}`).then((ok) => toast(ok ? "Note copied. Paste it where you reach them." : "That didn't copy. Select the note and copy it yourself.", !ok))}>
              <Ic n="copy" />
              Copy note
            </button>
          )}
        </span>
      </div>
      <p className="m-small pc-note">{i.c.hidden ? "This company is locked: who held its seats opens with it. Nothing is spent until you say yes." : "Merlin never sends anything for you."}</p>
    </PopCard>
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
  // A locked company's seat holder opens with the company, by the head's one Unlock button: no button of its own (owner 2026-12-14).
  if (w.act === "company") return null;
  if (w.act === "see")
    return (
      <button type="button" className="m-btn m-btn-secondary m-btn-sm" title="Merlin quotes the price and asks before it spends." onClick={() => void ui.unlock({ entity: "engagement", id: s.id, field: "operator" })}>
        <Ic n="lock" />
        See who held it
      </button>
    );
  if (!name) return null;
  // Not on Merlin: find them on LinkedIn, with the ask for an introduction drafted (fresh-eyes new-cmo-warm-intro-2).
  if (w.act === "profile") return <IntroAsk ui3 name={name} what={s.what} company={i.c.hidden ? null : i.c.name} myFn={ui.me.function} myName={ui.me.name} />;
  // Not on Merlin: Connect (app/post/ConnectInvite.tsx), found by the seat: "Connection sent" once sent, "Connected" once they join.
  if (s.invite && !s.member) return <ConnectInvite p={{ who: `s:${s.id}`, name, fn: s.fn ?? null, path: s.invite.path, at: s.invite.at, n: s.invite.n, connected: s.invite.connected }} me={ui.me.name} />;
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

/**
 * The fractionals who held seats there, as ways in: "Joshua is their Fractional CMO", the dates under it ("Since May
 * 2026"), never the title twice. `eyebrow`: the list's label, or none where the card's headline already leads with them.
 */
export function SeatWayList({ i, ways, onRecord, max = 3, eyebrow = "Through fractionals who worked there", how = true }: { i: CoInfo; ways: SeatWay[]; onRecord: () => void; max?: number; eyebrow?: string | null; how?: boolean }) {
  const [all, setAll] = useState(false);
  if (!ways.length) return null;
  const list = all ? ways : ways.slice(0, max);
  return (
    <div className="cvw">
      {eyebrow && <p className="m-eyebrow muted">{eyebrow}</p>}
      <ul className="cvw-list">
        {list.map((w) => (
          <li key={w.s.id} data-seatway={w.s.id}>
            <Av name={w.s.name ?? ""} s={44} hid={!w.s.name} pic={w.s.name ? w.s.e.holderPic : null} />
            <span className="cvw-t">
              <b title={w.s.name ?? undefined}>{w.line}</b>
              {seatWayDates(w.s) && <small>{seatWayDates(w.s)}</small>}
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
      {how && <HowThis>A fractional who held a seat there knows the decision maker and how they buy. That makes them a warm path, and a referral partner later.</HowThis>}
    </div>
  );
}

/** Every fractional seat on file there, current and past. */
export function SeatsPanel({ i, seats, ways, onRecord }: { i: CoInfo; seats: SeatLine[]; ways: SeatWay[]; onRecord: () => void }) {
  const ui = useUi();
  if (!seats.length) return null;
  const actOf = new Map(ways.map((w) => [w.s.id, w]));
  return (
    <section className="m-panel m-tabbed cvs" aria-labelledby="cvs-h" data-seats-panel>
      <div className="m-panel-h">
        <div>
          <p className="m-eyebrow tab gold">Fractional seats here</p>
          <h2 className="m-h3" id="cvs-h" style={{ marginTop: 8 }}>
            {seatCountWords(seats)}
          </h2>
          {openRolesApart(openRolesN(i)) && <p className="m-small cvs-roles">{openRolesApart(openRolesN(i))}</p>}
          <HowThis>Who held each seat, current and past. {i.c.hidden ? "Who held them opens with the company." : ""}</HowThis>
        </div>
      </div>
      <ul className="m-list cvs-list">
        {seats.map((s) => {
          const w = actOf.get(s.id);
          return (
            <li key={s.id} data-seat={s.id}>
              <span className="cvs-fn">{s.fn ? <Chip sm>{s.fn}</Chip> : null}</span>
              <span className="cvs-t">
                <b>{s.role || s.fn ? s.what : "A fractional seat"}</b>
                <small>
                  {s.you
                    ? "Your seat"
                    : s.name && w
                      ? (
                          <HolderBtn i={i} w={w} onRecord={onRecord} className="cvs-who">
                            {s.name}
                          </HolderBtn>
                        )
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
                <Chip kind={s.unconfirmed ? "soft" : s.active ? "forest" : "soft"} sm>
                  {s.unconfirmed ? "Unconfirmed" : s.active ? "Current" : "Past"}
                </Chip>
              </span>
              <span className="cvs-act">
                {s.you ? (
                  // The member's own seat: one tap to its editor (the seat view).
                  <button type="button" className="m-btn m-btn-secondary m-btn-sm" data-edit-seat={s.id} onClick={() => openSeatView(ui.openSeats, s.id)}>
                    <Ic n="seat" />
                    Edit seat
                  </button>
                ) : w ? null : s.rival && s.name ? (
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

/** The drafted note to whoever decides at a company, with nobody named yet (the company page's Draft a note). */
export function CompanyNoteSheet({ i, radar, onClose }: { i: CoInfo; radar: RadarRow | null; onClose: () => void }) {
  const c = useApp();
  const row: RadarRow = radar ?? { id: i.c.id, kinds: [], lines: [] };
  // An open role there with nobody named: the To line names the hiring manager by that role.
  const fn = c.me.function && c.me.function !== "Other" && c.me.function !== "Executive" ? c.me.function : null;
  const role = companyStory(i.c, row, fn).triggers.find((t) => t.kind === "role");
  const open: Move["open"] = role ? { kind: "role", seatId: role.field.replace(/^seat:/, ""), title: role.title ?? `Fractional ${fn ?? "role"}`, fn: role.fn ?? null, since: null, posting: null } : null;
  const m: Move = { id: i.c.id, name: i.c.name, hidden: false, facts: "", hiring: !!open, open, band: null, why: "", title: "", line: "", way: { kind: "none" as const }, do: "buyer" as const } as Move;
  return <DraftSheet draft={{ m, row }} facts={directFacts(i, c.me, row)} to={null} hideWarmth onClose={onClose} onAgent={() => (onClose(), c.openPage("agent"))} />;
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
    // The outreach engine (lib/outreachStory.ts): the company's own record and the member's proof, or the gate.
    story: { company: companyStory(i.c, row, fn, Date.now(), { proof: me.proof ?? null }), proof: me.proof ?? null, tie: null },
  };
}

/** No warm path: Merlin's crystal ball (the path up to a door not open yet), and the next three steps, each one tap. */
export function NoPath({ i, steps, line, fn, onDraft }: { i: CoInfo; steps: NoPathSteps; line: ReportLine | null; fn: string | null; /** The page's one Draft a note (Company.tsx openDraft): the same note its top button opens. */ onDraft: () => void }) {
  const c = useApp();
  myTitle = c.me.title ?? null;
  const ui = useUi();
  const addRef = useRef<HTMLButtonElement>(null);
  const L = steps.leader;
  const addEarn = earnOf(c.me, { entity: "contact", field: "name", companyId: i.c.id, own: cardCo(i).own });
  const plus = earnAmt(addEarn);
  const r = L ? refOf(i, L) : null;
  // Only links that are really there: a step about pages Merlin has no address for is never shown.
  const looks = [steps.page, steps.site].filter((x): x is { href: string; label: string } => !!x).filter((x, n, a) => a.findIndex((y) => y.href === x.href) === n).slice(0, 2);
  return (
    <div className="m-panel-b nopath cvn" data-nopath>
      <div className="np-art np-door"><BallArt size={200} /></div>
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
                  <small>{line?.to === L && fn ? `A ${roleOf(fn)} here would report to them.` : "The decision maker here."}</small>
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
                  <b>Find the decision maker.</b>
                  <small>No leader listed here yet.</small>
                  <span className="cvn-acts">
                    <button ref={addRef} type="button" className="m-give" {...earnMark(plus, "Add the leader you find")} onClick={() => ui.openAdd({ companyId: i.c.id, mode: "person" })}>
                      <Ic n="plus" />
                      Add the leader you find
                    </button>
                  </span>
                </>
              )}
            </div>
          </li>
          {looks.length > 0 && (
            <li data-step="look">
              <span className="cvn-n">2</span>
              <div>
                <b>Check their own pages.</b>
                <small>They usually name who leads each team.</small>
                <span className="cvn-acts">
                  {looks.map((x) => (
                    <a key={x.href} className="m-btn m-btn-secondary m-btn-sm" href={x.href} target="_blank" rel="noopener noreferrer">
                      <Ic n={x.label.startsWith("LinkedIn") ? "link" : "globe"} />
                      {x.label}
                    </a>
                  ))}
                </span>
              </div>
            </li>
          )}
          <li data-step="draft">
            <span className="cvn-n">{looks.length > 0 ? 3 : 2}</span>
            <div>
              <b>Draft a note{steps.draftTo?.name ? ` to ${first(steps.draftTo.name)}` : ""}.</b>
              <small>{chosenVoice(c.me.voice) ? "In your voice." : "From what is on file."} Nothing goes out until you send it.</small>
              <span className="cvn-acts">
                <button type="button" className="m-btn m-btn-primary m-btn-sm" onClick={onDraft} data-draft-note>
                  <Ic n="send" />
                  Draft a note
                </button>
              </span>
            </div>
          </li>
        </ol>
      </div>
    </div>
  );
}

