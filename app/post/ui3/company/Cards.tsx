"use client";

/**
 * The company page's quiet cards (approved mockup, Dec 22, 2026), each saying one thing once:
 *
 *   WhyNow        the signal and its date (the company record's reason), and each open role with See the role
 *   IdealClient   how many parts of the member's ideal client match, which, and what does not
 *   Facts         every fact, tapped to confirm, fix or report; the ones missing, each to add for a credit
 *   NotesCard     the member's private notes, and one history of everything that happened
 *
 * None has a lime button: the top card's is the page's only one.
 */
import { useMemo, useRef, useState } from "react";
import { dayAt } from "@/lib/localDay";
import { withName, type CompanyRecord } from "@/lib/company/record";
import { closestCase, resultWords } from "@/lib/evidence/closest";
import { workOn } from "@/lib/evidence/onRecord";
import type { PipelineRec } from "@/lib/pipeline";
import { checkedWords } from "@/lib/provenance";
import type { RadarRow, RadarSigView } from "@/lib/radar/types";
import { leaderOfRec } from "@/lib/read/leaderStatus";
import { rolesOf, type RoleLine } from "@/lib/read/theRead";
import { listsLine } from "@/lib/oppKind";
import { evidenceSoonNow } from "@/lib/soon";
import { fieldDef } from "@/lib/tableFields";
import { shortDay } from "@/lib/pipeline";
import { WARM_OPEN_WORDS } from "@/lib/paths/types";
import { fmtValue, useToast } from "../../../ui/shared";
import { HowThis } from "../../HowThis";
import { HistoryBackers } from "../../history/History";
import { AboutSection, FunctionsSection, sourcesOf } from "../../company/sections/Record";
import { UnlockAll, planOf } from "../../company/sections/Unlock";
import { useCompanyNotes, type NoteRec } from "../../company/notesStore";
import { fundingOf } from "../../company/sections/Funding";
import { listOf } from "../../company/sections/env";
import { sigShown, sourcesLine } from "../../crystal/crystalModel";
import { coverOf, noPostingHere, shown, waitWords, type CoInfo } from "../../model";
import { planKind } from "../../display";
import { useApp } from "../../shell/pages";
import { AddBtn, FactCell, QuietLock, ReviewMark, shortLabel, useUi } from "../../ui";
import { FactTap } from "../FactTap";
import { useFreePeople } from "../homeDayStore";
import { Ic } from "../icons";
import { earnAmt, earnOf } from "../personModel";
import { cardCo } from "../PersonCard";
import { plural, type Fit } from "../model";
import { openRolesOf, type SeatLine } from "../coIntel";
import { seniorityOf } from "@/lib/seniority";
import { titleInLine, workBeside } from "@/lib/roleWork";
import { leaderMarkers } from "../needTimeline";
import { HISTORY_SHOWN, ROLES_SHOWN, factOrder, firstOf, historyDay, historyHead, logWords, mergeHistory, newOpenings, rateWords, sectionId, type HistoryItem } from "./pageModel";

/* ---------- why now ---------- */

/** "Posted Dec 18 · Sales · Director · $9,000 a month": what is known of an open role past its title, the rate only where the plan shows it. */
const roleSub = (i: CoInfo, r: RoleLine, alone: boolean): string | null => {
  const { rate, type } = openRolesOf(i).find((o) => o.title === r.title) ?? {};
  return [workBeside(r.title, r.work), roleDay(r), alone ? null : r.fn, alone ? null : seniorityOf(r.title, type), rate ? rateWords(rate) : null].filter(Boolean).join(" · ") || null;
};
const roleDay = (r: RoleLine): string | null => (r.day ? `${r.dayKind === "posted" ? "Posted" : "Seen"} ${/^\d{4}-\d{2}-\d{2}/.test(r.day) ? shortDay(r.day.slice(0, 10)) : r.day}` : null);

/** Why now: absent when there is no signal and no open role on file. */
export function whyRoles(i: CoInfo, fn: string | null): RoleLine[] {
  return rolesOf(i.c, fn);
}
/** What else Crystal Ball sees there, past the one the headline says, and where Merlin found it. Null with no signal on file. */
export function whySources(i: CoInfo, radar: RadarRow | null, fn: string | null): string | null {
  if (!radar?.sigs?.length) return null;
  const lead = leaderOfRec(i.c, fn);
  const more = [...new Set(radar.sigs.slice(1).flatMap((g) => (g.kind === "role" ? [] : [sigShown(g, fn, lead).split(" · ")[0].replace(/\.$/, "")])))];
  return `${more.length ? `Merlin also sees: ${more.join(". ")}. ` : ""}${sourcesLine(radar.sigs, noPostingHere(i))}`;
}
export function WhyNow({ i, record, radar: seen, roles: open, fn, onLocked }: { i: CoInfo; record: CompanyRecord | null; radar: RadarRow | null; roles: RoleLine[]; fn: string | null; onLocked: () => void }) {
  const [all, setAll] = useState(false);
  const won = record?.status.key === "won";
  const roles = useMemo(() => (won ? newOpenings(open, record!.status.at, fn) : open), [won, open, record, fn]);
  const radar = won ? null : seen;
  const reason = won ? null : record?.reason ?? null;
  const lead = useMemo(() => leaderOfRec(i.c, fn), [i.c, fn]);
  // What else Crystal Ball sees there, past the one the headline says: each line once.
  const more = useMemo(() => {
    const said = new Set<string>();
    return (radar?.sigs ?? []).slice(1).flatMap((g) => {
      const t = sigShown(g, fn, lead).split(" · ")[0].replace(/\.$/, "");
      if (g.kind === "role" || said.has(t)) return [];
      said.add(t);
      return [t];
    });
  }, [radar, fn, lead]);
  if (!reason && !roles.length) return null;
  // Named wherever the page's own heading names it; a company the member can't name stays "This company".
  const named = i.c.hidden ? i.c.shownName ?? null : i.c.name;
  const name = named ?? "This company";
  const list = all ? roles : firstOf(roles, ROLES_SHOWN);
  const top = roles[0];
  const head = reason ? withName(reason.line, named) : top.whom ? listsLine(name, top.title, top.whom) : won ? `${name} posted a new role: ${top.title}.` : `${name} is hiring ${/^[aeiou]/i.test(top.title) ? "an" : "a"} ${titleInLine(top.title)}.`;
  // One role the headline already names: its day and its link, never its title again.
  const single = roles.length === 1 && head.toLowerCase().includes(roles[0].title.toLowerCase());
  const see = (r: RoleLine) =>
    r.url === "locked" ? (
      <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={onLocked}>
        See the role
      </button>
    ) : r.url ? (
      <a className="m-btn m-btn-secondary m-btn-sm" href={r.url} target="_blank" rel="noopener noreferrer" data-posting>
        See the role
      </a>
    ) : r.ask ? (
      <p className="cop-ask" data-ask-company>
        {r.ask}
      </p>
    ) : null;
  return (
    <section className="m-panel cop-card cop-whynow" id={sectionId("why")} aria-labelledby="co-why-h" data-co-why>
      <p className="m-eyebrow cop-label gold">{won ? "New opening" : "Why now"}</p>
      <h2 className="cop-h2" id="co-why-h">
        {head}
      </h2>
      <p className="cop-sub" data-co-signal>
        {[reason?.signal, single || !reason ? roleSub(i, roles[0], true) : null].filter(Boolean).join(" · ")}
      </p>
      {single ? (
        see(roles[0])
      ) : roles.length ? (
        <ul className="cop-roles">
          {list.map((r) => (
            <li key={r.title}>
              <span>
                <b>{r.title}</b>
                {roleSub(i, r, false) ? <small>{roleSub(i, r, false)}</small> : null}
              </span>
              {see(r)}
            </li>
          ))}
        </ul>
      ) : null}
      {roles.length > ROLES_SHOWN + 1 ? (
        <button type="button" className="cop-all" aria-expanded={all} onClick={() => setAll((v) => !v)} data-co-all="roles">
          {all ? "Show fewer" : `See all ${roles.length} roles`}
          <Ic n="down" />
        </button>
      ) : null}
      {more.length || radar?.sigs?.length ? (
        <HowThis label="Where this comes from">
          {more.length ? `Merlin also sees: ${more.join(". ")}. ` : ""}
          {radar?.sigs?.length ? sourcesLine(radar.sigs, noPostingHere(i)) : ""}
        </HowThis>
      ) : null}
    </section>
  );
}

/* ---------- your ideal client ---------- */

/** How the company matches the member's ideal client, in one sentence. */
export const fitHead = (fit: Fit, who: string): string =>
  fit.client ? `${who}: ${fit.client.words.replace(/^Y/, "y")}.` : !fit.asked ? "Say who your ideal client is." : !fit.of ? `Nothing on file to match ${who === "This company" ? "this company" : who} yet.` : fit.n === fit.asked ? `${who} is a full match.` : `${who} matches ${fit.n} of your ${fit.asked} ${fit.asked === 1 ? "part" : "parts"}.`;

export function IdealClient({ i, fit, name, like }: { i: CoInfo; fit: Fit; name: string | null; /** The member's past client most like it. */ like: { name: string; same: number; of: number } | null }) {
  const c = useApp();
  const who = name ?? "This company";
  const on = fit.traits.filter((t) => t.on);
  const off = fit.traits.filter((t) => !t.on && !t.unknown);
  const unknown = fit.traits.filter((t) => t.unknown);
  // The member's ready case study closest to it (lib/evidence/closest.ts), on the plans that have Evidence Bank.
  const proof = useMemo(
    () =>
      (!c.me.plan || c.me.plan.canClose) && !evidenceSoonNow()
        ? closestCase(c.me.proof?.cases, { industry: shown(i.c.cells.industry) ?? null, size: shown(i.c.cells.employees) ?? null, revenue: shown(i.c.cells.revenue) ?? null, motion: shown(i.c.cells.motion) ?? null, work: () => workOn(i.c) })
        : null,
    [c.me.plan, c.me.proof, i],
  );
  const head = fitHead(fit, who);
  const names = (xs: typeof on) => listOf(xs.map((t) => t.label.toLowerCase()));
  const signals = fit.signals.filter((g) => g.on && g.key !== "hiringNow");
  return (
    <section className="m-panel cop-card" id={sectionId("fit")} aria-labelledby="co-fit-h" data-co-fit={`${fit.n}/${fit.asked}`}>
      <p className="m-eyebrow cop-label">{fit.client ? "Your client" : "Your ideal client"}</p>
      <h2 className="cop-h2" id="co-fit-h">
        {head}
      </h2>
      {on.length ? (
        <ul className="cop-chips" aria-label="What matches">
          {on.map((t) => (
            <li key={t.key} title={t.label}>
              <Ic n="check" />
              {t.value}
            </li>
          ))}
        </ul>
      ) : null}
      {off.length ? <p className="cop-sub">Not a match: {names(off)}</p> : null}
      {unknown.length && !fit.client ? <p className="cop-sub">Not on file yet: {names(unknown)}</p> : null}
      {signals.length ? <p className="cop-sub">{signals.map((g, k) => (k ? g.label.charAt(0).toLowerCase() + g.label.slice(1) : g.label)).join(", ")}</p> : null}
      {like && !fit.client ? (
        <p className="cop-sub" data-co-like>
          Like {like.name}, your past client, on {like.same} of {like.of}
        </p>
      ) : null}
      {proof ? (
        <p className="cop-foot-l" data-co-proof>
          <span>
            Your closest case: <b>{resultWords(proof.c)}</b>
          </span>
          <button type="button" className="cop-link" data-open-evidence onClick={() => c.openPage("evidence")}>
            Open the case
          </button>
        </p>
      ) : null}
      {!fit.asked && !fit.client ? (
        <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={c.openProfile}>
          Set your ideal client
        </button>
      ) : null}
    </section>
  );
}

/* ---------- company facts ---------- */

export const PAGE_FACTS = ["industry", "hq", "employees", "revenue", "sellsTo", "motion", "customerSize", "businessModel", "dealSize", "salesCycle", "ownership", "website", "linkedin"] as const;
const LEADS = "leads";

/** The facts a company's page lists, the ones on file first, and what a missing person earns. */
export function useFacts(i: CoInfo, fn: string | null) {
  const c = useApp();
  const hidden = !!i.c.hidden;
  const lead = useMemo(() => leaderOfRec(i.c, fn), [i.c, fn]);
  const leadV = !lead || hidden ? null : lead.state === "has" ? [lead.person?.name, lead.person?.title].filter(Boolean).join(", ") || "On file" : lead.state === "hiring" ? "Hiring now" : lead.state === "none" ? "Nobody listed" : null;
  // Who leads the member's function is a fact of the company too, answered by adding the person.
  const cells = useMemo(() => {
    const out: Record<string, (typeof i.c.cells)[string] | undefined> = {};
    for (const k of PAGE_FACTS) if (i.c.cells[k] && fieldDef("company", k) && !(hidden && i.c.cells[k].s === "empty")) out[k] = i.c.cells[k];
    if (fn && !hidden) out[LEADS] = leadV ? { s: "value", v: leadV, ver: 0 } : { s: "empty" };
    return out;
  }, [i, fn, hidden, leadV]);
  const rows = useMemo(() => factOrder([...PAGE_FACTS.slice(0, 6), LEADS, ...PAGE_FACTS.slice(6)], cells), [cells]);
  const plus = earnAmt(earnOf(c.me, { entity: "contact", field: "name", companyId: i.c.id, own: cardCo(i).own }));
  return { cells, rows, plus };
}
/** Past the facts: what the company says it does, the functions it hired, its raises, who backs it, the rest to open, and when it was checked. */
export function FactsMore({ i, name }: { i: CoInfo; name: string | null }) {
  const ui = useUi();
  const hidden = !!i.c.hidden;
  const freeMail = useFreePeople(ui.me.plan);
  const plan = useMemo(() => planOf(i, planKind(ui.me) === "free", freeMail), [i, ui.me, freeMail]);
  const fund = fundingOf(i.c);
  const src = sourcesOf(i);
  const foot = [i.c.unconfirmed ? null : checkedWords(i.c.checkedAt), src.length ? `From ${listOf(src)}` : null].filter(Boolean).join(". ");
  return (
    <div className="cop-more" data-co-more>
          <AboutSection i={i} />
          <FunctionsSection i={i} title="Functions hired" />
          {fund ? (
            <p className="cop-sub" data-co-funding>
              {fund.lines.join(". ")}
            </p>
          ) : null}
          {!hidden && <HistoryBackers coId={i.c.id} name={name} />}
          {!hidden && plan.items.length ? <UnlockAll plan={plan} /> : null}
          {foot ? <p className="cop-sub">{foot}</p> : null}
        </div>
  );
}
export function WarmOpen({ i }: { i: CoInfo }) {
  return !i.c.hidden && i.c.warm ? (
    <p className="cop-sub" data-warm-open={i.c.warm}>
      {WARM_OPEN_WORDS[i.c.warm]}
    </p>
  ) : null;
}

export function Facts({ i, name, fn }: { i: CoInfo; name: string | null; fn: string | null }) {
  const c = useApp();
  const ui = useUi();
  const [open, setOpen] = useState(false);
  const hidden = !!i.c.hidden;
  const { cells, rows, plus } = useFacts(i, fn);
  // A locked company with nothing on file says so once, in the header: its website is no fact to count (lib/emptyRow.ts).
  if (!rows.all.length || (hidden && i.c.empty)) return null;
  const list = open ? rows.all : rows.first;
  const more = !hidden || rows.all.length > rows.first.length;
  return (
    <section className="m-panel cop-card" id={sectionId("facts")} aria-labelledby="co-facts-h" data-co-facts={rows.all.length}>
      <p className="m-eyebrow cop-label">Company facts</p>
      <h2 className="cop-h2" id="co-facts-h">
        {hidden ? `${plural(rows.on, "fact is", "facts are")} on file.` : `${rows.on} of ${rows.all.length} facts ${rows.on === 1 ? "is" : "are"} on file.`}
      </h2>
      <dl className="cop-facts">
        {list.map((k) => {
          const cell = cells[k]!;
          if (k === LEADS)
            return (
              <div key={k} data-co-fact={k}>
                <dt>Leads {fn} now</dt>
                <dd>
                  {cell.s === "value" ? (
                    cell.v
                  ) : (
                    // The same button as every other missing fact: the credit under it is what a person's name pays right now.
                    <AddBtn label="Add" what={`who leads ${fn}`} earn={plus?.credits ?? 0} onAdd={() => ui.openAdd({ companyId: i.c.id, mode: "person" })} data-who-leads />
                  )}
                </dd>
              </div>
            );
          const def = fieldDef("company", k)!;
          const t = { entity: "company" as const, id: i.c.id, field: k };
          const v = cell.s === "value" ? fmtValue("company", k, cell.v) : null;
          // At a locked company the website and LinkedIn open with it, never alone: a price here would be the wrong one (the page's Open button has it).
          const cover = cell.s === "locked" ? coverOf(i, null, k) : null;
          return (
            <div key={k} data-co-fact={k}>
              <dt>{k === "hq" ? "Headquarters" : shortLabel(def)}</dt>
              <dd>
                {v !== null && !hidden ? (
                  <>
                    <FactTap companyId={i.c.id} field={k} cell={cell} pencil="hover">
                      {v.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
                    </FactTap>
                    {cell.s === "value" && cell.review ? <ReviewMark t={t} review={cell.review} iv={cell.iv} /> : null}
                  </>
                ) : v !== null ? (
                  v
                ) : cover ? (
                  <QuietLock words={waitWords(cover) ?? cover} tip={cover} />
                ) : (
                  <FactCell t={t} cell={cell} />
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      {open ? <FactsMore i={i} name={name} /> : null}
      <WarmOpen i={i} />
      {more ? (
        <button type="button" className="cop-all" aria-expanded={open} onClick={() => setOpen((v) => !v)} data-co-all="facts">
          {open ? "Show fewer" : rows.all.length > rows.first.length ? `See all ${rows.all.length} facts` : "See more about them"}
          <Ic n="down" />
        </button>
      ) : null}
    </section>
  );
}

/* ---------- notes and history ---------- */

const MONTHLY = (v: string) => (v.length === 7 ? v : v.slice(0, 10));
/** Everything that happened at the company, from what the member can already see: their deal, its seats, Crystal Ball's signals. */
export function historyOf(i: CoInfo, name: string | null, deal: PipelineRec | null, radar: RadarRow | null, seats: readonly SeatLine[], fn: string | null, today: string, now = Date.now(), /** Another wording of a signal (RN_LOOK5, lib/look5/why.ts factOf): null leaves today's. */ say?: (g: RadarSigView) => string | null): HistoryItem[] {
  const out: HistoryItem[] = [];
  const add = (at: string | null | undefined, text: string) => {
    if (at) out.push({ at: MONTHLY(at), sort: at, text });
  };
  for (const l of deal?.log ?? []) out.push({ at: dayAt(l.at), sort: l.at, text: logWords(l.text, name) });
  const posted = new Set<string>();
  for (const r of rolesOf(i.c, fn)) {
    add(r.day, `${r.title} ${r.dayKind === "posted" ? "posted" : "first seen open"}`);
    if (r.day) posted.add(r.day.slice(0, 7));
  }
  for (const e of i.engs) if (e.closedAt || e.closed) add(e.closedAt ?? e.closed, `${shown(e.cells.role) ?? "A role"} ${e.noLink ? "role closed" : "posting came down"}`);
  for (const s of seats) {
    const who = s.you ? "You" : s.name ?? "A fractional";
    if (s.start) add(s.start, `${who} started as ${s.what}`);
    if (s.end && !s.active) add(s.end, `${who} left the ${s.what} seat`);
  }
  for (const x of i.c.funding?.raises ?? []) add(x.on, `Raised ${x.amount}`);
  const lead = leaderOfRec(i.c, fn);
  const said = new Map([...(radar?.sigs ?? []), ...(say ? radar?.more ?? [] : [])].flatMap((g) => ((w) => (w && (g.at || g.month) ? [[g, w] as const] : []))(say?.(g))));
  for (const m of leaderMarkers((radar?.sigs ?? []).filter((g) => !said.has(g)), lead, fn, now)) add(m.at, m.t);
  for (const [g, w] of said) if (!["adjacent", "rehire", "funding", "second-raise", "seat", "tenure"].includes(g.kind) && !(g.kind === "role" && posted.has((g.at ?? g.month)!.slice(0, 7)))) add(g.at ?? g.month, w);
  for (const g of radar?.sigs ?? []) {
    if (said.has(g)) continue;
    // Said already: the seats, the roles, the raises and who leads.
    if (!g.at || ["departure", "gap", "adjacent", "rehire", "funding", "second-raise", "seat", "tenure"].includes(g.kind) || (g.kind === "role" && posted.has(g.at.slice(0, 7)))) continue;
    add(g.at, sigShown(g, fn, lead).split(" · ")[0].replace(/\.$/, ""));
  }
  return mergeHistory(out, today);
}

/** The member's private notes there, and the one being written. `save` answers what went wrong, or null. */
export function useNotes(coId: string) {
  const { notes, failed, act } = useCompanyNotes(coId);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async (): Promise<string | null> => {
    if (!draft.trim() || busy) return null;
    setBusy(true);
    const e = await act("add", { text: draft });
    setBusy(false);
    if (!e) setDraft("");
    return e || null;
  };
  return { notes, failed, act, draft, setDraft, busy, save };
}

export function NotesCard({ i, name, deal, items, today }: { i: CoInfo; name: string | null; deal: PipelineRec | null; items: HistoryItem[]; today: string }) {
  const n = useNotes(i.c.id);
  const { notes, failed, act, draft, setDraft, busy } = n;
  const toast = useToast();
  const [all, setAll] = useState(false);
  const ta = useRef<HTMLTextAreaElement>(null);
  const rows = useMemo(() => {
    const mine = (notes ?? []).map((n) => ({ sort: n.at, at: dayAt(n.at), note: n as NoteRec | null, text: n.text }));
    const onDeal = (deal?.notes ?? []).map((n) => ({ sort: n.at, at: dayAt(n.at), note: null, text: `Your note: ${n.text}` }));
    return [...mine, ...onDeal, ...items.map((x) => ({ ...x, note: null }))].sort((a, b) => b.sort.localeCompare(a.sort));
  }, [notes, deal, items]);
  const save = async () => {
    const e = await n.save();
    if (e) toast(e, true);
  };
  const list = all ? rows : firstOf(rows, HISTORY_SHOWN);
  return (
    <section className="m-panel cop-card" id={sectionId("notes")} aria-labelledby="co-notes-h" data-co-history={rows.length}>
      <p className="m-eyebrow cop-label">Notes and history</p>
      <h2 className="cop-h2" id="co-notes-h">
        {historyHead(items, today, name)}
      </h2>
      <label className="sr-only" htmlFor="co-note-new">
        A private note, only you see it
      </label>
      <textarea
        ref={ta}
        id="co-note-new"
        className="cop-note"
        rows={draft ? 4 : 2}
        dir="auto"
        maxLength={2000}
        value={draft}
        placeholder="Write a private note"
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          // Escape leaves the box with the words kept, before it would close the page.
          if (e.key === "Escape" && draft) (e.preventDefault(), e.stopPropagation(), ta.current?.blur());
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void save();
        }}
      />
      {draft.trim() ? (
        <div className="cop-acts">
          <button type="button" className="m-btn m-btn-secondary m-btn-sm" disabled={busy} aria-busy={busy || undefined} onClick={() => void save()} data-co-note-save>
            {busy ? "Saving" : "Save note"}
          </button>
          <span className="cop-sub">Only you see it</span>
        </div>
      ) : null}
      {failed && notes === null ? (
        <p className="cop-sub" role="alert">
          Your notes didn&apos;t load. They are still saved.
        </p>
      ) : null}
      {rows.length ? (
        <ol className="cop-hist" aria-live="polite">
          {list.map((x, k) => (
            <li key={x.note?.id ?? `${x.sort}${k}`}>
              <span className="cop-hist-d">{historyDay(x.at, today)}</span>
              {x.note ? <Note n={x.note} act={act} /> : <span dir="auto">{x.text}</span>}
            </li>
          ))}
        </ol>
      ) : null}
      {rows.length > HISTORY_SHOWN + 1 ? (
        <button type="button" className="cop-all" aria-expanded={all} onClick={() => setAll((v) => !v)} data-co-all="history">
          {all ? "Show fewer" : `See all ${rows.length}`}
          <Ic n="down" />
        </button>
      ) : null}
    </section>
  );
}

/** One private note: its words, and Change or Remove. */
export function Note({ n, act }: { n: NoteRec; act: ReturnType<typeof useCompanyNotes>["act"] }) {
  const toast = useToast();
  const [mode, setMode] = useState<"read" | "edit" | "ask">("read");
  const [text, setText] = useState(n.text);
  const [busy, setBusy] = useState(false);
  const run = async (op: "edit" | "remove") => {
    setBusy(true);
    const e = await act(op, { noteId: n.id, ...(op === "edit" ? { text } : {}) });
    setBusy(false);
    if (e) return toast(e, true);
    setMode("read");
  };
  if (mode === "edit")
    return (
      <div className="cop-note-e">
        <textarea className="cop-note" aria-label="Change this note" rows={3} dir="auto" autoFocus maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Escape" && (e.preventDefault(), e.stopPropagation(), setText(n.text), setMode("read"))} />
        <span className="cop-acts">
          <button type="button" className="m-btn m-btn-secondary m-btn-sm" disabled={busy || !text.trim()} onClick={() => void run("edit")}>
            Save
          </button>
          <button type="button" className="cop-link" onClick={() => (setText(n.text), setMode("read"))}>
            Cancel
          </button>
        </span>
      </div>
    );
  return (
    <div className="cop-note-r">
      <span dir="auto">{n.text}</span>
      <span className="cop-note-a">
        {mode === "ask" ? (
          <>
            <button type="button" className="cop-link" autoFocus disabled={busy} onClick={() => void run("remove")}>
              Remove it
            </button>
            <button type="button" className="cop-link" onClick={() => setMode("read")}>
              Keep it
            </button>
          </>
        ) : (
          <>
            <button type="button" className="cop-link" onClick={() => setMode("edit")}>
              Change
            </button>
            <button type="button" className="cop-link" onClick={() => setMode("ask")}>
              Remove
            </button>
          </>
        )}
      </span>
    </div>
  );
}
