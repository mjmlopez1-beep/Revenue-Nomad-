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
 *   SeatWayList   those fractionals as ways in ("Talk to Ana, who was their fractional CTO until 2026").
 *   NoPath        no warm path: the terraces up to a door not open yet, and three next steps.
 *
 * Nothing goes out without the member's tap: Message on Merlin and Invite to connect open the note
 * first, and every spend is the record's own unlock (it quotes and asks first).
 */
import { chosenVoice } from "@/lib/voice";
import { useMemo, useRef, useState, type ReactNode } from "react";
import type { RadarRow } from "@/lib/radar/types";
import type { Move } from "@/lib/moves";
import { buyerCtx } from "@/lib/moves";
import { clientKinds, myWords } from "@/lib/partners";
import { draftNote, gmailLink, noteFacts, sawClause, type NoteFacts } from "@/lib/moveNote";
import { useApp } from "../shell/pages";
import { useUi } from "../ui";
import { useKnown } from "../network/usePaths";
import { shown, type CoInfo } from "../model";
import { useToast } from "../../ui/shared";
import { copyText } from "../hooks";
import { noEmailWords } from "../NoEmail";
import { emailOnFile } from "../company/sections/env";
import { Art } from "./illustrations";
import { useSkinArt } from "./skinArt";
import { TerraceDoor } from "./terrace";
import { Ic } from "./icons";
import { Av, Chip } from "./parts";
import { coName, numWord } from "./model";
import { DraftBtn, DraftSheet, GiveChips, PcAbout, PcHead, PersonBtn, PersonContacts, PopCard, cardCo, type PersonRef } from "./PersonCard";
import { EARN_WORDS, earnOf, personGives, tenureLine, whyTheyMatter, type WhyIn } from "./personModel";
import { coPeople, leadersFirst, openRolesApart, openRolesN, pathsIn, reportLine, seatWays, seatsOf, profileSearch, seatDates, type CoPerson, type NoPathSteps, type PathPerson, type ReportLine, type SeatLine, type SeatWay } from "./coIntel";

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
  const ui = useUi();
  const co = cardCo(i);
  const r: PersonRef = { ...refOf(i, x), why: whyOf(x, tags, line, fn) };
  const addEarn = !i.c.hidden ? earnOf(c.me, { entity: "contact", field: "name", companyId: i.c.id, own: co.own }) : null;
  const sub = x.name ? [x.title, x.k?.why].filter(Boolean).join(" · ") || x.rel || "On file" : i.c.hidden ? "Opens with the company" : "Name and title: 1 credit opens both";
  return (
    <li data-person={x.key} className="cvp-row">
      <PersonBtn r={r} className="m-person" title={`${x.name ?? "This person"}: who they are, why they matter, and how to reach them`}>
        <Av name={x.name ?? ""} s={40} hid={!x.name} />
        <span>
          <b>{r.label}</b>
          <small>{sub}</small>
        </span>
      </PersonBtn>
      <span className="cvp-tags">
        {tags.map((t) => (
          <Chip key={t} kind={TAG_KIND[t]} sm>
            {t === "reports" && !fn ? "Who decides" : TAG_WORDS[t]}
          </Chip>
        ))}
        {!x.p && <Chip sm>Not on Merlin yet</Chip>}
      </span>
      {x.p ? <PersonContacts r={r} profile compact /> : <span className="m-small cvp-yours">{x.k?.email ? "Their email is in your own contacts." : (x.k?.why ?? "In your own contacts")}</span>}
      <span className="cvp-acts">
        {x.p ? (
          <GiveChips gives={personGives(c.me, co, x.p, 2).filter((g) => g.t.field !== "email" && g.t.field !== "phone" && g.t.field !== "linkedin")} />
        ) : (
          <button type="button" className="m-give sm" onClick={() => ui.openAdd({ companyId: i.c.id, mode: "person" })} title="They aren't on Merlin's record yet. Adding them earns a credit.">
            <Ic n="plus" />
            Add them{addEarn ? `, ${EARN_WORDS[addEarn]}` : ""}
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

/** A fellow fractional who held a seat there: their name opens their person view (HolderCard). */
function SeatRow({ i, w, onRecord }: { i: CoInfo; w: SeatWay; onRecord: () => void }) {
  return (
    <li data-seatway={w.s.id} className="cvp-row">
      <HolderBtn i={i} w={w} onRecord={onRecord} className="m-person">
        <Av name={w.s.name ?? ""} s={40} hid={!w.s.name} />
        <span>
          <b>{w.s.name ?? (w.s.active ? `Their current ${w.s.what}` : `Their former ${w.s.what}`)}</b>
          <small>{[w.s.role ?? (w.s.fn ? `${w.s.fn} seat` : "A fractional seat"), seatDates(w.s)].filter(Boolean).join(" · ")}</small>
        </span>
      </HolderBtn>
      <span className="cvp-tags">
        <Chip kind="cobalt" sm>
          Fellow fractional
        </Chip>
        <Chip sm>{w.s.member ? "On Merlin" : w.s.name ? "Not on Merlin yet" : w.s.holder === "company" ? "Opens with the company" : "Who it is: 1 credit"}</Chip>
      </span>
      <span className="m-small cvp-yours">{w.line}</span>
      <span className="cvp-acts">
        <HolderAct i={i} w={w} onRecord={onRecord} />
      </span>
    </li>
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
  const g = useMemo(() => pathsIn(list, line, ways), [list, line, ways]);
  const addEarn = !i.c.hidden ? earnOf(c.me, { entity: "contact", field: "name", companyId: i.c.id, own: co.own }) : null;
  const warmN = g.warm.length + g.seats.length;
  const rest = all ? g.rest : g.rest.slice(0, SHOW);
  return (
    <section className="m-panel cv-onfile cvp" aria-labelledby="cvp-h" data-people>
      <div className="m-panel-h">
        <div>
          <p className="m-eyebrow forest">People to target</p>
          <h2 className="m-h3" id="cvp-h" style={{ marginTop: 8 }}>
            {warmN || g.direct.length
              ? `${warmN ? `${numWord(warmN)} warm ${warmN === 1 ? "path" : "paths"} in` : "No warm path in yet"}, ${g.direct.length ? `${numWord(g.direct.length).toLowerCase()} direct` : "no direct path on file"}.`
              : list.length
                ? "Nobody here is a way in yet."
                : "Nobody here is on file yet."}
          </h2>
          <DecidesLine i={i} line={line} fn={fn} />
          <p className="m-small" style={{ marginTop: 6 }}>
            {i.c.hidden ? "Their names, titles and contact details open with the company." : "Tap a name: who they are, how long they've been there, why they matter, and how to reach them."}
          </p>
        </div>
        {!i.c.hidden && (
          <button type="button" className="m-give" onClick={() => ui.openAdd({ companyId: i.c.id, mode: "person" })} title="Add someone who works here. Each fact you add earns a credit.">
            <Ic n="plus" />
            Add a person{addEarn ? `, ${EARN_WORDS[addEarn]}` : ""}
          </button>
        )}
      </div>

      <div className="cvp-g" data-group="warm">
        <p className="m-eyebrow cobalt">Warm paths in</p>
        <p className="m-small">People you know there, and fellow fractionals who held a seat there.</p>
        {warmN ? (
          <ul className="m-list cv-of cvp-list">
            {g.warm.map((p) => (
              <PersonRow key={p.x.key} i={i} x={p.x} tags={p.tags} line={line} fn={fn} />
            ))}
            {g.seats.map((w) => (
              <SeatRow key={w.s.id} i={i} w={w} onRecord={onRecord} />
            ))}
          </ul>
        ) : (
          <p className="m-sub cvp-none">{i.c.hidden ? "Ways in open with the company." : "Nobody you know is on file here yet. Bring in your contacts, or reach who decides directly."}</p>
        )}
      </div>

      <div className="cvp-g" data-group="direct">
        <p className="m-eyebrow forest">Direct paths in</p>
        <p className="m-small">Who decides, the hiring leader, and who {fn ? `a ${roleOf(fn)}` : "your role"} would report to.</p>
        {g.direct.length ? (
          <ul className="m-list cv-of cvp-list">
            {g.direct.map((p) => (
              <PersonRow key={p.x.key} i={i} x={p.x} tags={p.tags} line={line} fn={fn} />
            ))}
          </ul>
        ) : (
          <p className="m-sub cvp-none">{i.c.hidden ? "Who decides opens with the company." : "Merlin has no leader on file here yet. Add who you find, and it earns a credit."}</p>
        )}
      </div>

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
  const email = name && !i.c.hidden ? emailOnFile([...s.e.people, ...i.c.people], name) : null;
  const note = useMemo(() => (name && !i.c.hidden ? holderDraft(i, s, s.member ? "merlin" : "invite") : null), [i, s, name]);
  const facts = useMemo(() => (note ? noteFacts(note.m, note.row, c.me, typeof window === "undefined" ? "" : window.location.origin) : null), [note, c.me]);
  const text = useMemo(() => (facts ? draftNote(facts, c.me.voice ?? null) : null), [facts, c.me.voice]);
  const gmail = email && text ? gmailLink(email, text.subject, text.body) : null;
  const label = name ?? (s.active ? `Their current ${s.what}` : `Their former ${s.what}`);
  const why = whyTheyMatter({ seat: { what: s.what, active: s.active, member: s.member } });
  return (
    <PopCard at={at} label={label} onClose={onClose} dep={label}>
      <PcHead name={label} named={!!name} title={s.role ?? (s.fn ? `Fractional ${s.fn}` : "A fractional seat")} co={cardCo(i)} onClose={onClose} />
      <div className="pc-chips">
        <span className="m-chip sm cobalt">Fellow fractional</span>
        <span className="m-chip sm">{s.active ? "Current seat" : "Past seat"}</span>
      </div>
      <PcAbout role={`${s.role ?? (s.fn ? `Fractional ${s.fn}` : "Fractional")}, a fractional seat at ${cardCo(i).words}`} tenure={tenureLine(s.start, s.active ? null : s.end)} why={why} />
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
        {email ? (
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
              <b>{w.act === "see" || w.act === "company" ? "On Merlin: unlock it" : "Not on Merlin yet"}</b>
            </span>
            <small>
              {w.act === "see"
                ? "Who held this seat is on Merlin. 1 credit opens who it is and their role. Merlin asks before it spends."
                : w.act === "company"
                  ? "Who held this seat opens with the company."
                  : `${noEmailWords(firstName)} ${s.member ? "Message them on Merlin instead." : s.invite ? "Invite them to connect: the note carries their seat's claim link, and you send it yourself." : "Their public profile is the way to reach them."}`}
            </small>
          </div>
        )}
        <span className="pc-st-a">
          <HolderAct i={i} w={w} onRecord={() => (onClose(), onRecord())} />
          {gmail && (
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
  const plus = addEarn ? `, ${EARN_WORDS[addEarn]}` : "";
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
              <small>{chosenVoice(c.me.voice) ? "In your voice, from what is on file." : "Drafted from what is on file."} Nothing goes out until you send it.</small>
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

