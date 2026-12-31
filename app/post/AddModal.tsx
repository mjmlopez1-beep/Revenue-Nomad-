"use client";

/**
 * "Add what you know": find a company (type-ahead over Merlin, or paste a website to
 * look it up), add it if it is new, then add a seat, a person, or the company details that
 * are missing. The form says what earns a credit before the member types, each answered
 * field shows its "+1", and the last screen says what the server saved and what to do next.
 *
 * It behaves as a dialog: focus moves into it and back to the control that opened it, Tab
 * stays inside, the page behind is inert, and nothing typed is thrown away without asking
 * (Esc, a click beside it, the X and the back gesture all ask first). What is typed in the
 * seat and person forms is kept when the member switches between them.
 */
import { CONTACT_EARN_SAY, CONTACT_SAY, earnsOf, CONTACT_EARN } from "@/lib/priceWords";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type Dispatch, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type SetStateAction } from "react";
import { createPortal } from "react-dom";
import {
  ENGAGEMENT_TYPES, END_REASONS, FOUND_NOTE, FUNCTIONS, HIRE_REASONS, INTRO_FIELD, PERSON_NAME_RE, PRICING_MODELS, REFERRAL_BONUS, RELATIONSHIPS, RN_EMPLOYEES, RN_INDUSTRIES, RN_REVENUE, SOURCED_VIA, STATUSES, WHY_NOW,
  cleanValue, fieldDef, COMPANY_NAME_MAX, NAME_HIDDEN, seatNameWho,
} from "@/lib/tableFields";
import { benchRead } from "@/lib/rates";
import { listedName, sharedName, siteSay } from "@/lib/clientNames";
import { asksForSite } from "@/lib/siteNeeded";
import type { ActionResult, Cell, EngagementRec } from "@/lib/tableTypes";
import { CompanyLogo, IconCheck, IconPlus, IconSearch, IconX, fmtMonth, monoTint, initials, post, useToast, val } from "../ui/shared";
import { trySave } from "../ui/tryAgain";
import { COMPANY_FILL, deriveAll, mySeats, shown, type CoInfo } from "./model";
import { useExactFind } from "../ui/find";
import { SeatHolderInput, Sheet, earnNote, useLayer, useUi, type AddMode, type AddOpts } from "./ui";
import { MissingFacts, claimLine } from "./Drawer";
import { VerifyChoices, doneWords, type VerifyDone } from "./Verify";
import { confirmedWords, onPaidPlan } from "./display";
import { SEAT_YIELD } from "./earnBack";
import { MonthYear } from "./MonthYear";
import { RateAsk, RateWho, reasonsFor, type RateChoice } from "./Seats";
import { atTime, plural, useDebounced } from "./hooks";
import { Spot } from "../ui/fractions/lazy";
import { pipelineAct } from "./pipelineStore";
import { radioKeys, radioTab } from "./radioGroup";
import "./addKnow.css";
import { withCommas } from "@/lib/withCommas";

interface Lookup {
  domain: string;
  name: string | null;
  industry: string | null;
  description: string | null;
  existing: { id: string; name: string; website: string | null; industry: string | null } | null;
  error?: string;
}

const looksLikeDomain = (s: string) => /^(https?:\/\/)?(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(s.trim());
const isLinkedIn = (s: string) => /(^|\/\/|\.)linkedin\.com(\/|$)/i.test(s.trim());
/** Free text never goes past what the server keeps. */
const MAX = 200;

/* ---------- errors at the field ---------- */

/** A problem with the form. `key` names the field it is about; null puts it beside the button. */
type FormErr = { key: string | null; text: string } | null;

/** Scroll the field into the middle of the form and put the cursor there. */
function focusField(id: string) {
  requestAnimationFrame(() => {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ block: "center" });
    el.focus({ preventScroll: true });
  });
}

/**
 * The server answers a bad field as "{label}. {what to do}". Under the field the label is
 * already there, so only the sentence shows. Anything else is about the whole form.
 */
function fromServer(text: string, entity: "engagement" | "contact" | "company", keys: readonly string[]): FormErr {
  for (const k of keys) {
    const label = fieldDef(entity, k)?.label;
    if (label && text.startsWith(`${label}. `)) return { key: k, text: text.slice(label.length + 2) };
  }
  return { key: null, text };
}

const FieldErr = ({ id, err, k }: { id: string; err: FormErr; k: string }) =>
  err && err.key === k ? (
    <p className="tp-ed-err am-ferr" id={`${id}-err`} role="alert">
      {err.text}
    </p>
  ) : null;
/** aria-invalid and aria-describedby for a field that has the error. */
const invalid = (id: string, err: FormErr, k: string) => (err && err.key === k ? { "aria-invalid": true as const, "aria-describedby": `${id}-err` } : {});

/** Enter in a text field moves to the next one, and submits from the last (its key says "done"). */
function onFormKey(e: ReactKeyboardEvent<HTMLFormElement>) {
  if (e.key !== "Enter" || e.defaultPrevented || e.nativeEvent.isComposing) return;
  const t = e.target;
  if (!(t instanceof HTMLInputElement) || t.type === "radio" || t.type === "checkbox") return;
  const fields = [...e.currentTarget.querySelectorAll<HTMLInputElement>("input.input:not([disabled]):not([type=radio])")];
  const k = fields.indexOf(t);
  if (k >= 0 && k < fields.length - 1) {
    e.preventDefault();
    fields[k + 1].focus();
  }
}
const nextField = (from: string) => {
  const el = document.getElementById(from);
  const form = el?.closest("form");
  if (!el || !form) return;
  const fields = [...form.querySelectorAll<HTMLInputElement>("input.input:not([disabled]):not([type=radio])")];
  const k = fields.indexOf(el as HTMLInputElement);
  if (k >= 0 && k < fields.length - 1) fields[k + 1].focus();
  else form.requestSubmit();
};

function Chips({ options, value, onPick, label, id, err }: { options: string[]; value: string; onPick: (v: string) => void; label: string; id?: string; err?: FormErr }) {
  return (
    <div className="tp-chips" role="radiogroup" aria-label={label} id={id} tabIndex={id ? -1 : undefined} onKeyDown={radioKeys} {...(id && err ? invalid(id, err, id.replace(/^tp-ef-/, "")) : {})}>
      {options.map((o, i) => (
        <button key={o} type="button" role="radio" aria-checked={value === o} tabIndex={radioTab(i, options.indexOf(value))} className={`chip tp-chipbtn${value === o ? " chip-on" : ""}`} onClick={() => onPick(value === o ? "" : o)}>
          {o}
        </button>
      ))}
    </div>
  );
}

function Lbl({ text, filled, htmlFor, field = "" }: { text: string; filled: boolean; htmlFor?: string; field?: string }) {
  const ui = useUi();
  return (
    <label className="tp-lbl" htmlFor={htmlFor}>
      {text}
      {filled && !earnNote(ui.me).capped && <span className="tp-plus1 num">+{earnsOf(field)}</span>}
    </label>
  );
}

/** Credits the member can still earn today. */
const useRoom = () => {
  const { me } = useUi();
  return me.earnResetsAt ? 0 : Math.max(0, me.earnCap - me.earned24h);
};

/** Beside the submit button: what this will earn, or why it earns nothing today. A problem with the form takes its place. */
function EarnLine({ n, empty, err, credits = n }: { n: number; empty: string; err?: FormErr; /** What the answers earn (an email or phone more than one). */ credits?: number }) {
  const { me } = useUi();
  const room = useRoom();
  if (err && err.key === null)
    return (
      <p className="tp-ed-err am-earn am-earn-err" role="alert">
        {err.text}
      </p>
    );
  if (!n) return <span className="am-earn">{empty}</span>;
  if (!room)
    return (
      <span className="am-earn">
        You&apos;ve earned today&apos;s {me.earnCap} credits. This still saves, and you can earn again {atTime(me.earnResetsAt)}.
      </span>
    );
  const earn = Math.min(credits, room);
  return (
    <span className="am-earn">
      {plural(n, "answer")}, <b>+{plural(earn, "credit")}</b>
      {earn < credits ? `. You can earn ${room} more today.` : ""}
    </span>
  );
}

/* ---------- step 1: the company ---------- */

function NewCompany({
  initialName,
  lookup,
  onAdded,
  onDirty,
}: {
  initialName: string;
  lookup: Lookup | null;
  onAdded: (id: string, sent?: Sent) => void;
  onDirty: (dirty: boolean) => void;
}) {
  const ui = useUi();
  const [name, setName] = useState(lookup?.name ?? initialName);
  const [website, setWebsite] = useState(lookup?.domain ?? "");
  const [industry, setIndustry] = useState(lookup?.industry ?? "");
  const [employees, setEmployees] = useState("");
  const [revenue, setRevenue] = useState("");
  const [err, setErr] = useState<FormErr>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (lookup) {
      setName(lookup.name ?? initialName);
      setWebsite(lookup.domain);
      setIndustry(lookup.industry ?? "");
    }
  }, [lookup, initialName]);
  // What the member changed themselves: any field that differs from what it opened with (a looked-up
  // name, website and industry are ours until the member edits them; an edited one counts like typing).
  const typed =
    name.trim() !== (lookup?.name ?? initialName).trim() ||
    website.trim() !== (lookup?.domain ?? "").trim() ||
    (!!industry && industry !== (lookup?.industry ?? "")) ||
    !!employees ||
    !!revenue;
  useEffect(() => {
    onDirty(typed);
    return () => onDirty(false);
  }, [typed, onDirty]);
  const linkedin = !lookup && isLinkedIn(website);
  const n = [website, industry, employees, revenue].filter(Boolean).length;
  const fail = (e: FormErr) => {
    setErr(e);
    if (e?.key) focusField(`tp-nc-${e.key}`);
  };
  const submit = async () => {
    if (busy) return;
    if (name.trim().length < 2) return fail({ key: "name", text: "What's the company called?" });
    // A brand-new company needs its website, so members can tell which company it is (a name alone can be many).
    if (!lookup && !website.trim()) return fail({ key: "website", text: "Add the company's website, like acme.com, so members can tell which company it is." });
    if (website) {
      const { error } = cleanValue(fieldDef("company", linkedin ? "linkedin" : "website")!, website);
      if (error) return fail({ key: "website", text: error });
    }
    const theirs = linkedin ? null : website.trim();
    if (!sharedName(name.trim(), theirs)) return fail({ key: "website", text: siteSay(theirs) });
    setErr(null);
    setBusy(true);
    const companyFields: Record<string, string> = {};
    if (industry) companyFields.industry = industry;
    if (employees) companyFields.employees = employees;
    if (revenue) companyFields.revenue = revenue;
    // A LinkedIn page is the company's LinkedIn, not its website.
    if (linkedin) companyFields.linkedin = website.trim();
    const before = ui.me.credits;
    const r = await ui.act({ type: "add", company: name.trim(), website: (!linkedin && website.trim()) || undefined, companyFields }, { quiet: true, silentError: true });
    setBusy(false);
    if (r.ok && r.id) {
      const rows = [
        { label: "Company name", value: listedName(name.trim(), theirs) },
        ...(website.trim() ? [{ label: linkedin ? "LinkedIn page" : "Website", value: website.trim() }] : []),
        ...Object.entries(companyFields)
          .filter(([k]) => k !== "linkedin")
          .map(([k, x]) => ({ label: fieldDef("company", k)?.label ?? k, value: x })),
      ];
      return onAdded(r.id, { n, before, message: r.message, capped: !!r.capped, rows });
    }
    // A company on file that is still locked for the member, with nothing new sent: the server names nothing and says what opens it.
    if (r.ok) return fail({ key: "name", text: r.message });
    if (!r.ok) {
      if (asksForSite(r.message)) return fail({ key: "website", text: r.message });
      const e = fromServer(r.message, "company", ["website", "industry", "employees", "revenue", "linkedin"]);
      fail(
        e?.key === "linkedin"
          ? { key: "website", text: e.text }
          : /company (name|is called)|What's the company called|example name|placeholder for a company/i.test(r.message)
            ? { key: "name", text: r.message }
            : e,
      );
    }
  };
  return (
    <form
      className="tp-newco"
      noValidate
      onKeyDown={onFormKey}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="am-newco-h">
        <h3 className="am-h3">New company</h3>
        <p className="am-note">Add the basics you know. You can add a seat or a person there next.</p>
      </div>
      <div className="tp-newco-head">
        <CompanyLogo name={name || "?"} domain={(!linkedin && website) || null} size="lg" />
        <div className="tp-newco-names">
          <input
            id="tp-nc-name"
            className="input tp-newco-name"
            aria-label="Company name"
            maxLength={COMPANY_NAME_MAX}
            autoComplete="off"
            enterKeyHint={lookup ? "done" : "next"}
            value={name}
            onChange={(e) => (setName(e.target.value), setErr(null))}
            placeholder="Company name"
            {...invalid("tp-nc-name", err, "name")}
          />
          <FieldErr id="tp-nc-name" err={err} k="name" />
          {lookup ? (
            <span className="raw tp-small muted">{lookup.domain}</span>
          ) : (
            <>
              <input
                id="tp-nc-website"
                className="input raw"
                aria-label="Website"
                type="text"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                maxLength={MAX}
                enterKeyHint="done"
                value={website}
                onChange={(e) => (setWebsite(e.target.value), setErr(null))}
                placeholder="Website, like acme.com"
                {...invalid("tp-nc-website", err, "website")}
              />
              <FieldErr id="tp-nc-website" err={err} k="website" />
              {!(err?.key === "website") && (
                <p className="am-hint">
                  {linkedin ? "That's a LinkedIn page, so it goes in as the company's LinkedIn. Add its own website here if it has one." : "The company's own site, like acme.com. A LinkedIn page goes in the company's LinkedIn field."}
                </p>
              )}
            </>
          )}
        </div>
      </div>
      {lookup?.description && <p className="tp-small muted tp-newco-desc">{lookup.description}</p>}
      <div className="tp-form-row">
        <Lbl text="Industry" filled={!!industry} htmlFor="tp-nc-ind" />
        <select id="tp-nc-ind" className="select" value={industry} onChange={(e) => setIndustry(e.target.value)}>
          <option value="">Pick one</option>
          {RN_INDUSTRIES.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      </div>
      <div className="tp-form-row">
        <Lbl text="Employees" filled={!!employees} />
        <Chips options={RN_EMPLOYEES} value={employees} onPick={setEmployees} label="Employees" />
      </div>
      <div className="tp-form-row">
        <Lbl text="Revenue" filled={!!revenue} />
        <Chips options={RN_REVENUE} value={revenue} onPick={setRevenue} label="Revenue" />
      </div>
      <div className="tp-modal-actions">
        <button type="submit" className="btn btn-volt" disabled={busy}>
          {busy ? "Adding" : "Add this company"}
        </button>
        <EarnLine n={n} err={err} empty={earnNote(ui.me).capped ? `You've earned today's ${ui.me.earnCap} credits. What you add still saves.` : "The website, industry, size and revenue each earn 1 credit."} />
      </div>
    </form>
  );
}

/* ---------- step 2: what you know there ---------- */

const ENG_ORDER = ["function", "role", "type", "status", "operator", "start", "end", "pricing", "rate", "hours", "revenue", "employees", "reason", "whyNow", "sourced", "endReason"] as const;
/** An open role nobody holds has none of these yet. */
const OPEN_ROLE_SKIP = ["start", "end", "reason", "sourced", "whyNow", "endReason", "revenue", "employees"];
/** Statuses a member can give a seat. "Closed" is what the weekly scan sets when a posting comes down. */
const MEMBER_STATUSES = STATUSES.filter((x) => x !== "Closed");
const MINE_STATUSES = STATUSES.filter((x) => x === "Active" || x === "Ended");

/** "2024" or "2024-03" as a number of months, for comparing. A year alone counts as its first or last month. */
const monthNo = (v: string, end: boolean) => {
  const m = /^(\d{4})(?:-(\d{2}))?$/.exec(v);
  return m ? Number(m[1]) * 12 + (m[2] ? Number(m[2]) - 1 : end ? 11 : 0) : null;
};

/** What the seat form holds. It lives in the modal, so switching to "A person" and back keeps it. */
export interface SeatDraft {
  v: Record<string, string>;
  member: string | null;
  who: RateChoice | null;
}
export const emptySeat: SeatDraft = { v: {}, member: null, who: null };

/** What a save sent back, for the last screen. */
interface Sent {
  n: number;
  before: number;
  message: string;
  capped: boolean;
  /** A rate shared for the benchmarks only, after the seat was saved. */
  bench?: { ok: boolean; message: string };
  /** The seat saved (its public id). */
  seatId?: string;
  /** What the member sent, label and value, for the last screen's table. */
  rows?: { label: string; value: string; /** Credits it earns when Merlin does not have it. */ worth?: number }[];
}

/* ---------- a seat we already have ---------- */

/** "Sales seat, started Jan 2025": an unclaimed seat as the list names it (its title instead, when the member can see it). */
const claimableLabel = (e: EngagementRec) => {
  const role = shown(e.cells.role);
  const fn = shown(e.cells.function);
  const start = shown(e.cells.start);
  return [role ?? (fn ? `${fn} seat` : "A fractional seat"), start ? `started ${fmtMonth(start)}` : null].filter(Boolean).join(", ");
};

/**
 * Seats Revenue Nomad found at the company that nobody has claimed, above the form for a seat
 * the member held. Most members' seats are on file already: claiming one keeps a single seat
 * from counting as two hires. "Claim it" shows what the seat says first ("Is this you?"), the
 * same check as on the company record. "Not me" there tells the server it isn't theirs (it
 * leaves the list), so a seat they add below is never put on it. Any other seat their Add
 * matches, the server claims for them instead of adding it again.
 */
function ClaimFirst({ i, seats: all, onClaimed }: { i: CoInfo; seats: EngagementRec[]; onClaimed: (message: string, id: string) => void }) {
  const ui = useUi();
  const toast = useToast();
  const [asking, setAsking] = useState<string | null>(null);
  const [info, setInfo] = useState<NonNullable<ActionResult["claim"]> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notMe, setNotMe] = useState<Set<string>>(() => new Set());
  const seats = all.filter((e) => !notMe.has(e.id));
  // The seat being checked: an answer for one the member has moved on from is dropped.
  const current = useRef<string | null>(null);
  const close = () => {
    current.current = null;
    setAsking(null);
  };
  const notMine = (id: string) => {
    close();
    setNotMe((s) => new Set(s).add(id));
    void trySave(toast, () => ui.act({ type: "notMine", engagementId: id }, { quiet: true, silentError: true }));
  };
  const check = async (id: string) => {
    current.current = id;
    setAsking(id);
    setInfo(null);
    setErr(null);
    const r = await post<ActionResult>({ action: { type: "claimSeat", engagementId: id, preview: true } });
    if (current.current !== id) return;
    if (r.error || !r.claim) setErr(r.error || "Merlin couldn't load this seat. Try again.");
    else setInfo(r.claim);
  };
  const claim = async (id: string) => {
    setBusy(true);
    const r = await ui.act({ type: "claimSeat", engagementId: id }, { quiet: true, silentError: true });
    setBusy(false);
    if (r.ok) onClaimed(r.message, id);
    else setErr(r.message);
  };
  if (!seats.length) return null;
  const one = seats.length === 1;
  return (
    <section className="am-group am-claims" aria-labelledby="am-claims-h">
      <h3 className="am-h3" id="am-claims-h">
        {one ? "Is this one yours?" : "Is one of these yours?"}
      </h3>
      <p className="am-note">
        Merlin found {one ? "a seat" : `${withCommas(seats.length)} seats`} at {i.c.name} with nobody named on {one ? "it" : "them"} yet. If {one ? "it's" : "one is"} yours, claim it
        instead of adding it again.
      </p>
      <ul className="am-claim-list">
        {seats.map((e) => (
          <li key={e.id} className={`am-claim-row${asking === e.id ? " on" : ""}`}>
            {asking === e.id ? (
              <div className="tp-frow-ask tp-claim-ask am-claim-ask" role="group" aria-label="Claim this seat">
                {err ? (
                  <p role="alert">{err}</p>
                ) : info ? (
                  <p>
                    <b>Is this you?</b> {claimLine(info, i.c.name, shown(e.cells.function) ?? "fractional")}. Claim it? {ui.me.nameHidden ? "Your name stays hidden." : "Other members who can see the company will see your name on it. Fellow fractionals are free to see."}
                  </p>
                ) : (
                  <p aria-busy="true">Checking the seat</p>
                )}
                <span className="tp-frow-ask-acts">
                  <button type="button" className="btn btn-sm btn-volt" autoFocus disabled={busy || !info} aria-busy={busy} onClick={() => claim(e.id)}>
                    {busy ? "Saving" : "Yes, it's my seat"}
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => (info ? notMine(e.id) : close())}>
                    {info ? "Not me" : "Cancel"}
                  </button>
                </span>
              </div>
            ) : (
              <>
                <span className="am-claim-what">{claimableLabel(e)}</span>
                <button type="button" className="btn btn-sm" onClick={() => check(e.id)}>
                  Claim it
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      <p className="am-hint am-claim-or">{one ? "Not yours? Add your seat below." : "None of them? Add your seat below."} If it matches one of these, your name goes on that one.</p>
    </section>
  );
}

/**
 * `mine`: a seat the member held. They are the seat holder, and the seat goes on their Your seats
 * page. `onClaimed`: the member claimed one of the company's unclaimed seats instead (ClaimFirst).
 */
function EngagementForm({
  i,
  onDone,
  onClaimed,
  mine,
  draft,
  setDraft,
}: {
  i: CoInfo;
  onDone: (s: Sent) => void;
  onClaimed?: (message: string, id: string) => void;
  mine?: boolean;
  draft: SeatDraft;
  setDraft: Dispatch<SetStateAction<SeatDraft>>;
}) {
  const ui = useUi();
  const toast = useToast();
  // Seats we found here that nobody has claimed: one may be this member's (a hidden company's can't be claimed from here).
  const claimable = mine && onClaimed && !i.c.hidden ? i.engs.filter((e) => e.claimable && !e.yours) : [];
  // Their name as the seat holder, when it reads as a first and last name. Otherwise they type it.
  const asMe = mine && PERSON_NAME_RE.test(ui.me.name.trim());
  const v = draft.v;
  const [err, setErr] = useState<FormErr>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (x: string) => (setDraft((d) => ({ ...d, v: { ...d.v, [k]: x } })), setErr(null));
  // An open role nobody holds yet: no start, end or story, and the rate and hours are the posting's.
  const openRole = !mine && v.status === "Open role" && !v.operator?.trim();
  // Why it ended is asked only once the seat has (Ended, or an end month).
  const ended = v.status === "Ended" || (!!v.end && v.end !== "Ongoing");
  const asked = ENG_ORDER.filter((k) => !(openRole && OPEN_ROLE_SKIP.includes(k)) && !(k === "endReason" && !ended));
  // The company's size and revenue now are where "at the time" starts: the member changes them if they were different then.
  const coRevenue = shown(i.c.cells.revenue);
  const coEmployees = shown(i.c.cells.employees);
  useEffect(() => {
    setDraft((d) => {
      const add: Record<string, string> = {};
      if (d.v.revenue === undefined && coRevenue) add.revenue = coRevenue;
      if (d.v.employees === undefined && coEmployees) add.employees = coEmployees;
      return Object.keys(add).length ? { ...d, v: { ...d.v, ...add } } : d;
    });
  }, [coRevenue, coEmployees, setDraft]);
  // The member's own name, filled in for them, is not an answer.
  const filled = asked.filter((k) => v[k]?.trim() && !(asMe && k === "operator"));
  // Their name counts (and earns) once there is something else: alone it makes no seat.
  const answers = filled.length + (asMe && filled.length ? 1 : 0);
  const fail = (e: FormErr) => {
    setErr(e);
    if (e?.key) focusField(`tp-ef-${e.key}`);
  };
  const submit = async () => {
    if (busy) return;
    if (!filled.length) return fail({ key: null, text: "Fill in at least one thing about the seat." });
    if (!v.function?.trim() && !v.role?.trim()) return fail({ key: "function", text: "Add the function or the role first, so members know what the seat was." });
    const fields: Record<string, string> = {};
    for (const k of asked) {
      if (!v[k]?.trim() || (asMe && k === "operator")) continue;
      if (k === "rate" && mine && draft.who === "bench") continue;
      const { error, value } = cleanValue(fieldDef("engagement", k)!, v[k]);
      if (error) return fail({ key: k, text: error });
      fields[k] = value!;
    }
    if (asMe) fields.operator = ui.me.name.trim();
    // Dates and status that can't both be true.
    const s = v.start ? monthNo(v.start, false) : null;
    const en = v.end && v.end !== "Ongoing" ? monthNo(v.end, true) : null;
    if (s !== null && en !== null && en < s) return fail({ key: "end", text: "The end month can't be before the start." });
    if (v.status === "Active" && en !== null) return fail({ key: "end", text: "An active seat has no end month yet. Pick Ongoing, or set the status to Ended." });
    // A rate the member held: who sees it.
    let bench: { kind: "monthly" | "hourly" } | null = null;
    if (mine && v.rate?.trim()) {
      if (!draft.who) return fail({ key: "rate", text: "Pick who can see your rate." });
      if (draft.who === "bench") {
        const read = benchRead(v.rate, v.pricing || null);
        if (!read.ok) return fail({ key: "rate", text: read.error });
        bench = read;
      }
    }
    setErr(null);
    setBusy(true);
    const before = ui.me.credits;
    const r = await ui.act(
      {
        type: "add",
        company: i.c.name,
        website: shown(i.c.cells.website) ?? undefined,
        newEngagement: true,
        engagementFields: fields,
        ...(fields.operator && (mine || draft.member) ? { operatorMemberId: mine ? "me" : draft.member! } : {}),
      },
      { quiet: true, silentError: true },
    );
    if (!r.ok) {
      setBusy(false);
      return fail(fromServer(r.message, "engagement", ENG_ORDER));
    }
    // Who introduced them: the member's own note, saved apart from the seat (never shown to anyone else).
    const intro = v.introducedBy?.trim();
    if (mine && r.id && intro) await trySave(toast, () => ui.act({ type: "fill", entity: "engagement", id: r.id!, field: INTRO_FIELD.key, value: intro }, { quiet: true, silentError: true }), "Merlin didn't save who introduced you.");
    let shared: Sent["bench"];
    if (bench && r.id) {
      const b = await ui.act({ type: "benchRate", engagementId: r.id, pricing: bench.kind === "hourly" ? "Hourly" : "Monthly retainer", rate: v.rate.trim() }, { quiet: true, silentError: true });
      shared = { ok: b.ok, message: b.message };
    }
    setBusy(false);
    setDraft(mine && ui.me.function && (FUNCTIONS as readonly string[]).includes(ui.me.function) && ui.me.function !== "Other" ? { ...emptySeat, v: { function: ui.me.function } } : emptySeat);
    const rows = Object.entries(fields)
      .filter(([k]) => !(asMe && k === "operator"))
      .map(([k, x]) => ({ label: fieldDef("engagement", k)?.label ?? k, value: k === "start" || (k === "end" && x !== "Ongoing") ? fmtMonth(x) : x }));
    if (asMe) rows.unshift({ label: "Who held the seat", value: "You" });
    if (bench) rows.push({ label: "Rate", value: `${v.rate.trim()}, benchmarks only` });
    onDone({ n: answers, before, message: r.message, capped: !!r.capped, bench: shared, rows, ...(r.id ? { seatId: r.id } : {}) });
  };
  const id = (k: string) => `tp-ef-${k}`;
  const txt = (k: string, opts: { label?: string; type?: string; hint?: ReactNode; last?: boolean } = {}) => {
    const f = fieldDef("engagement", k)!;
    const type = opts.type ?? "text";
    return (
      <div className="tp-form-row">
        <Lbl text={opts.label ?? f.label} filled={!!v[k]?.trim()} htmlFor={id(k)} />
        <input
          id={id(k)}
          className="input"
          type={type}
          inputMode={type === "number" ? "numeric" : undefined}
          autoComplete="off"
          maxLength={type === "number" ? undefined : MAX}
          enterKeyHint={opts.last ? "done" : "next"}
          placeholder={f.placeholder ?? ""}
          value={v[k] ?? ""}
          onChange={(e) => set(k)(e.target.value)}
          {...invalid(id(k), err, k)}
        />
        <FieldErr id={id(k)} err={err} k={k} />
        {opts.hint && <div className="am-hint">{opts.hint}</div>}
      </div>
    );
  };
  const picks = (k: string, label: string, options: string[]) => (
    <div className="tp-form-row">
      <Lbl text={label} filled={!!v[k]} />
      <Chips options={options} value={v[k] ?? ""} onPick={set(k)} label={label} id={id(k)} err={err} />
      <FieldErr id={id(k)} err={err} k={k} />
    </div>
  );
  // Several picks (Why now): each chip toggles, kept in the list's order.
  const manyPicks = (k: string, label: string, options: string[], hint?: string) => {
    const on = (v[k] ?? "").split(", ").filter(Boolean);
    const flip = (o: string) => set(k)(options.filter((x) => (x === o ? !on.includes(o) : on.includes(x))).join(", "));
    return (
      <div className="tp-form-row">
        <Lbl text={label} filled={on.length > 0} />
        <div className="tp-chips" role="group" aria-label={label} id={id(k)} tabIndex={-1}>
          {options.map((o) => (
            <button key={o} type="button" aria-pressed={on.includes(o)} className={`chip tp-chipbtn${on.includes(o) ? " chip-on" : ""}`} onClick={() => flip(o)}>
              {o}
            </button>
          ))}
        </div>
        {hint && <div className="am-hint">{hint}</div>}
        <FieldErr id={id(k)} err={err} k={k} />
      </div>
    );
  };
  // The seat holder picker owns its input, so its error state is set here.
  const opInvalid = err?.key === "operator";
  useEffect(() => {
    const el = document.getElementById("tp-ef-operator");
    if (!el || el.closest(".tp-seat") === null) return;
    if (opInvalid) {
      el.setAttribute("aria-invalid", "true");
      el.setAttribute("aria-describedby", "tp-ef-operator-err");
    } else {
      el.removeAttribute("aria-invalid");
      el.removeAttribute("aria-describedby");
    }
  }, [opInvalid]);
  const emptyLine = mine ? "Pick the function or type your title to add this seat." : "Fill in the function or the role to add this seat.";
  // Today's earning is used up: the form doesn't promise a credit per answer (the line by the button says when it opens again).
  const earnsToday = !earnNote(ui.me).capped;
  return (
    <form
      className="tp-engform"
      noValidate
      onKeyDown={onFormKey}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {claimable.length > 0 && onClaimed && <ClaimFirst i={i} seats={claimable} onClaimed={onClaimed} />}
      <p className="am-note">
        {mine
          ? `Your seat at ${i.c.name}. Fill in what you remember and leave the rest.${earnsToday ? " Each answer earns 1 credit." : ""}`
          : `A fractional seat at ${i.c.name}, one you held or one you know about. Fill in what you know and leave the rest.${earnsToday ? " Each answer earns 1 credit." : ""}`}
      </p>
      <section className="am-group" aria-label="The seat">
        <h3 className="am-h3">The seat</h3>
        {picks("function", "Function", FUNCTIONS)}
        {txt("role", { label: mine ? "Your title" : undefined })}
        {picks("type", "Type", ENGAGEMENT_TYPES)}
        {picks("status", "Status", mine ? MINE_STATUSES : MEMBER_STATUSES)}
        <div className="tp-form-row">
          <Lbl text={mine && !asMe ? "Your first and last name" : "Who held the seat"} filled={!!v.operator?.trim() && !asMe} htmlFor={id("operator")} />
          {asMe ? (
            <>
              <div className="tp-seat-linked">
                <span className="tp-seat-av" style={monoTint(ui.me.name)}>
                  {initials(ui.me.name)}
                </span>
                <span className="tp-seat-who">
                  <b>You</b>
                  <span>It goes on Your seats when you add it</span>
                </span>
              </div>
              <p className="am-hint">{ui.me.nameHidden ? `Your name is hidden: members see "${NAME_HIDDEN}" on it.` : seatNameWho(ui.me.fractionals ?? null)}</p>
            </>
          ) : mine ? (
            <>
              <input
                id={id("operator")}
                className="input"
                placeholder="First and last name"
                autoComplete="name"
                maxLength={MAX}
                enterKeyHint="next"
                value={v.operator ?? ""}
                onChange={(e) => set("operator")(e.target.value)}
                {...invalid(id("operator"), err, "operator")}
              />
              <FieldErr id={id("operator")} err={err} k="operator" />
            </>
          ) : (
            <>
              <SeatHolderInput
                id={id("operator")}
                value={v.operator ?? ""}
                memberId={draft.member}
                onChange={(x, m) => (setDraft((d) => ({ ...d, v: { ...d.v, operator: x }, member: m })), setErr(null))}
                onEnter={() => nextField(id("operator"))}
              />
              <FieldErr id={id("operator")} err={err} k="operator" />
              <p className="am-hint">Leave it empty for an open role. Members see the name once they open the company.</p>
            </>
          )}
        </div>
      </section>
      <section className="am-group" aria-label={openRole ? "Pay" : "Dates and pay"}>
        <h3 className="am-h3">{openRole ? "Pay" : "Dates and pay"}</h3>
        {openRole ? (
          <p className="am-hint am-hint-up">An open role has no start, end or hiring story yet. Add the posted rate and hours if the posting gives them.</p>
        ) : (
          <>
            <div className="tp-form-2">
              <div className="tp-form-row">
                <Lbl text="Start" filled={!!v.start} />
                <MonthYear id={id("start")} label="Start" value={v.start ?? ""} onChange={set("start")} invalid={err?.key === "start"} describedBy={err?.key === "start" ? `${id("start")}-err` : undefined} />
                <FieldErr id={id("start")} err={err} k="start" />
              </div>
              <div className="tp-form-row">
                <Lbl text="End" filled={!!v.end} />
                <div className="tp-month">
                  <MonthYear
                    id={id("end")}
                    label="End"
                    value={v.end === "Ongoing" ? "" : v.end ?? ""}
                    disabled={v.end === "Ongoing"}
                    onChange={set("end")}
                    invalid={err?.key === "end"}
                    describedBy={err?.key === "end" ? `${id("end")}-err` : undefined}
                  />
                  <button type="button" aria-pressed={v.end === "Ongoing"} className={`chip tp-chipbtn${v.end === "Ongoing" ? " chip-on" : ""}`} onClick={() => set("end")(v.end === "Ongoing" ? "" : "Ongoing")}>
                    Ongoing
                  </button>
                </div>
                <FieldErr id={id("end")} err={err} k="end" />
              </div>
            </div>
            <p className="am-hint am-hint-up">{v.status === "Active" ? "An active seat has no end month yet, so pick Ongoing." : "The year is enough if you don't know the month."}</p>
          </>
        )}
        {picks("pricing", "Pricing model", PRICING_MODELS)}
        <div className="tp-form-2">
          {txt("rate", {
            label: openRole ? "Posted rate" : undefined,
            hint: mine ? undefined : "Members on Pro see it. It never says who added it.",
          })}
          {txt("hours", { type: "number", label: openRole ? "Posted hours a week" : undefined, last: true })}
        </div>
        {mine && v.rate?.trim() && (
          <RateWho value={draft.who} onChange={(w) => (setDraft((d) => ({ ...d, who: w })), setErr((e) => (e?.key === "rate" ? null : e)))} disabled={busy} />
        )}
      </section>
      {!openRole && (
        <section className="am-group" aria-label="How it came about">
          <h3 className="am-h3">How it came about</h3>
          {picks("reason", "Why they hired", reasonsFor(v.function, HIRE_REASONS))}
          {manyPicks("whyNow", "Why now", WHY_NOW, "What made them move when they did. Pick all that fit.")}
          {picks("sourced", "How it was sourced", SOURCED_VIA)}
          {ended && picks("endReason", "Why it ended", END_REASONS)}
          {mine && (
            <div className="tp-form-row">
              <Lbl text="Who introduced you" filled={false} htmlFor={id("introducedBy")} />
              <input
                id={id("introducedBy")}
                className="input"
                autoComplete="off"
                maxLength={MAX}
                enterKeyHint="done"
                placeholder={INTRO_FIELD.placeholder}
                value={v.introducedBy ?? ""}
                onChange={(e) => set("introducedBy")(e.target.value)}
              />
              <div className="am-hint">Only you see this. Merlin counts it but never shows it.</div>
            </div>
          )}
        </section>
      )}
      {!openRole && (
        <section className="am-group" aria-label="The company then">
          <h3 className="am-h3">The company when you started</h3>
          {picks("revenue", "Revenue then", RN_REVENUE)}
          {picks("employees", "Employees then", RN_EMPLOYEES)}
          {(coRevenue || coEmployees) && <p className="am-hint am-hint-up">Filled in with what the company has on file now. Change it if it was different then.</p>}
        </section>
      )}
      <div className="tp-modal-actions">
        <button type="submit" className="btn btn-volt" disabled={busy || !filled.length}>
          {busy ? "Adding" : "Add this seat"}
        </button>
        <EarnLine n={answers} err={err} empty={emptyLine} />
      </div>
    </form>
  );
}

const PERSON_ORDER = ["name", "title", "relationship", "email", "linkedin", "phone"] as const;

export interface PersonDraft {
  v: Record<string, string>;
  seat: string;
}

function PersonForm({ i, onDone, draft, setDraft }: { i: CoInfo; onDone: (s: Sent) => void; draft: PersonDraft; setDraft: Dispatch<SetStateAction<PersonDraft>> }) {
  const ui = useUi();
  const v = draft.v;
  const [err, setErr] = useState<FormErr>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (x: string) => (setDraft((d) => ({ ...d, v: { ...d.v, [k]: x } })), setErr(null));
  const filled = PERSON_ORDER.filter((k) => v[k]?.trim());
  const fail = (e: FormErr) => {
    setErr(e);
    if (e?.key) focusField(`tp-pf-${e.key}`);
  };
  const submit = async () => {
    if (busy) return;
    if (!v.name?.trim()) return fail({ key: "name", text: "Add the person's name." });
    const person: Record<string, string> = {};
    for (const k of filled) {
      const { error, value } = cleanValue(fieldDef("contact", k)!, v[k]);
      if (error) return fail({ key: k, text: error });
      person[k] = value!;
    }
    setErr(null);
    setBusy(true);
    const before = ui.me.credits;
    const r = await ui.act({ type: "addPerson", companyId: i.c.id, engagementId: draft.seat || null, person }, { quiet: true, silentError: true });
    setBusy(false);
    if (!r.ok) return fail(fromServer(r.message, "contact", PERSON_ORDER));
    setDraft((d) => ({ ...d, v: {} }));
    onDone({ n: filled.length, before, message: r.message, capped: !!r.capped, rows: Object.entries(person).map(([k, x]) => ({ label: fieldDef("contact", k)?.label ?? k, value: x, worth: earnsOf(k) })) });
  };
  const seatLabel = (e: CoInfo["engs"][number]) => {
    const fn = shown(e.cells.function);
    const role = shown(e.cells.role);
    const start = shown(e.cells.start);
    return [role ?? (fn ? `${fn} seat` : "Seat"), start ? fmtMonth(start) : null].filter(Boolean).join(", ");
  };
  const txt = (k: string, o: { raw?: boolean; type?: string; mode?: "url" | "email" | "tel"; last?: boolean } = {}) => {
    const f = fieldDef("contact", k)!;
    const id = `tp-pf-${k}`;
    return (
      <div className="tp-form-row">
        <Lbl text={f.label} filled={!!v[k]?.trim()} htmlFor={id} field={k} />
        <input
          id={id}
          className={`input${o.raw ? " raw" : ""}`}
          type={o.type ?? "text"}
          inputMode={o.mode}
          // These are someone else's details: the browser should not offer the member's own.
          autoComplete="off"
          autoCapitalize={o.raw ? "none" : undefined}
          autoCorrect={o.raw ? "off" : undefined}
          spellCheck={o.raw ? false : undefined}
          maxLength={MAX}
          enterKeyHint={o.last ? "done" : "next"}
          placeholder={f.placeholder ?? ""}
          value={v[k] ?? ""}
          onChange={(e) => set(k)(e.target.value)}
          {...invalid(id, err, k)}
        />
        <FieldErr id={id} err={err} k={k} />
      </div>
    );
  };
  return (
    <form
      className="tp-engform"
      noValidate
      onKeyDown={onFormKey}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <p className="am-note">
        Add someone at {i.c.name} a fractional would want to know, like the person who hires or who a seat reported to.{" "}
        {onPaidPlan(ui.me) ? `Their email and phone cost ${CONTACT_SAY} each to see.` : `Members spend 1 credit to see their name and title, then ${CONTACT_SAY} for an email or a phone.`} If they’re on file already, your answers go on that record.
        {earnNote(ui.me).capped ? "" : ` An email or phone earns ${CONTACT_EARN_SAY}, any other answer 1.`}
      </p>
      <div className="tp-form-2">
        {txt("name")}
        {txt("title")}
      </div>
      <div className="tp-form-row">
        <Lbl text="Relationship" filled={!!v.relationship} />
        <Chips options={RELATIONSHIPS} value={v.relationship ?? ""} onPick={set("relationship")} label="Relationship" />
      </div>
      <div className="tp-form-2">
        {txt("email", { raw: true, type: "email", mode: "email" })}
        {txt("linkedin", { raw: true, mode: "url" })}
      </div>
      <div className="tp-form-2">{txt("phone", { type: "tel", mode: "tel", last: true })}</div>
      {i.engs.length > 0 && (
        <div className="tp-form-row">
          <label className="tp-lbl" htmlFor="tp-pf-seat">
            Where they fit
          </label>
          <select id="tp-pf-seat" className="select" value={draft.seat} onChange={(e) => setDraft((d) => ({ ...d, seat: e.target.value }))}>
            <option value="">The company as a whole</option>
            {i.engs.map((e) => (
              <option key={e.id} value={e.id}>
                {seatLabel(e)}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="tp-modal-actions">
        <button type="submit" className="btn btn-volt" disabled={busy || !filled.length}>
          {busy ? "Adding" : "Add this person"}
        </button>
        <EarnLine n={filled.length} err={err} empty={earnNote(ui.me).capped ? "Start with their name." : "Start with their name."} credits={filled.reduce((n, k) => n + earnsOf(k), 0)} />
      </div>
    </form>
  );
}

/* ---------- discarding a half-filled form ---------- */

/** "Discard this seat?" over the form. Keep editing is the default (focused, Esc, a click beside it). */
function DiscardAsk({ what, onKeep, onDiscard }: { what: string; onKeep: () => void; onDiscard: () => void }) {
  const keepRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const id = useId();
  // On the one overlay system: Keep editing takes focus, Tab stays inside, Escape keeps editing.
  useLayer(boxRef, { onEscape: onKeep, tab: "trap", first: () => keepRef.current, back: false });
  return createPortal(
    <div className="am-ask-wrap" onMouseDown={(e) => e.target === e.currentTarget && onKeep()}>
      <div
        ref={boxRef}
        className="am-ask"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}h`}
        aria-describedby={`${id}p`}
      >
        <h3 className="am-ask-h" id={`${id}h`}>
          Discard {what}?
        </h3>
        <p className="am-ask-p" id={`${id}p`}>
          What you typed isn&apos;t saved yet.
        </p>
        <div className="am-ask-acts">
          <button ref={keepRef} type="button" className="btn btn-pine" onClick={onKeep}>
            Keep editing
          </button>
          <button type="button" className="btn" onClick={onDiscard}>
            Discard
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/* ---------- step 1: what you are adding (AddKnow.dc.html) ---------- */

/** What the member is adding. Each maps to an add path that exists: the seat form, the person form, a rate on a seat of theirs, the company facts, a company by its website. */
export type AddKind = "mine" | "known" | "person" | "rate" | "fact" | "newco";

const KINDS: { k: AddKind; name: string; tab?: string; line: string; earn: string; icon: string }[] = [
  { k: "mine", name: "A seat you held", line: "Your own fractional work. Function, title, dates, pay and how it came about. It goes on Your seats.", earn: "Up to about 12 credits", icon: "M6 4v9h12V4M4 13h16v4H4zM7 17v3M17 17v3" },
  { k: "known", name: "A seat you know about", tab: "A seat you know", line: "A seat someone else held, or a role that is open now. Merlin takes a seat only from the fractional who held it, so you add who hired for it.", earn: "Earn 1 credit for each answer", icon: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" },
  { k: "person", name: "A person and their role", tab: "A person", line: "Who hires, who decides, or who a seat reported to. Name, title and how to reach them.", earn: "Up to 6 credits", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c1.5-4 4.5-5 8-5s6.5 1 8 5" },
  { k: "rate", name: "A rate", line: "What one of your seats paid. Put it on the seat, or share it for the benchmarks only.", earn: "Earn 1 credit", icon: "M12 3v18M16 7.5c-.8-1.5-2.3-2-4-2-2.2 0-4 1-4 3s1.8 2.7 4 3.2 4 1.3 4 3.3-1.8 3-4 3c-1.9 0-3.4-.7-4.2-2.2" },
  { k: "fact", name: "A company fact", line: "Website, who owns it, head office, how it sells. Merlin shows you what is missing.", earn: "Earn 1 credit for each detail", icon: "M5 21V5l7-2v18M12 9h7v12M3 21h18M8 8h1M8 12h1M8 16h1M15 13h1M15 17h1" },
  { k: "newco", name: "A company not in Merlin yet", tab: "A new company", line: "Paste its website. Merlin looks it up and fills in the name and industry for you to check.", earn: "Up to 4 credits", icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" },
];
/** The kinds that start from a company the member picks. */
const NEEDS_CO: AddKind[] = ["mine", "known", "person", "fact"];
const modeOf = (k: AddKind): AddMode => (k === "person" || k === "known" ? "person" : k === "fact" ? "facts" : "engagement");
const kindOf = (o: AddOpts): AddKind | null => (o.mine || o.mode === "engagement" ? "mine" : o.mode === "person" ? "person" : o.mode === "facts" ? "fact" : o.mode === "company" ? "newco" : null);

const KindIcon = ({ d }: { d: string }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);

/** The six kinds as cards. A kind with a draft says how many answers wait in it. */
function KindCards({ onPick, drafts }: { onPick: (k: AddKind) => void; drafts: Partial<Record<AddKind, number>> }) {
  return (
    <section className="am2-sec" aria-labelledby="am2-kinds-h">
      <h3 className="am2-h" id="am2-kinds-h">
        What are you adding?
      </h3>
      <div className="am2-kinds">
        {KINDS.map((x) => (
          <button key={x.k} type="button" className="am2-kind" onClick={() => onPick(x.k)} data-kind={x.k}>
            <span className="am2-kind-top">
              <span className="am2-kind-ic">
                <KindIcon d={x.icon} />
              </span>
              <strong>{x.name}</strong>
            </span>
            <span className="am2-kind-line">{x.line}</span>
            <span className="am2-kind-foot">
              <span className="am2-earn">{x.earn}</span>
              {drafts[x.k] ? <span className="am2-draft">Draft, {plural(drafts[x.k]!, "answer")}</span> : null}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Companies the member follows or opened with something missing: what, and what filling it earns. */
function GapTable({ rows, onPick }: { rows: CoInfo[]; onPick: (id: string) => void }) {
  const ui = useUi();
  if (!rows.length) return null;
  const missingOf = (x: CoInfo) => COMPANY_FILL.filter((f) => x.c.cells[f]?.s === "empty").map((f) => fieldDef("company", f)?.label ?? f);
  const total = rows.reduce((n, x) => n + missingOf(x).length, 0);
  const capped = earnNote(ui.me).capped;
  return (
    <section className="am2-sec" aria-labelledby="am2-gaps-h">
      <div className="am2-sec-head">
        <h3 className="am2-h" id="am2-gaps-h">
          Or fill a gap at a company you have open
        </h3>
        <span className="am2-sub">
          {plural(rows.length, "company", "companies")} you follow or opened {rows.length === 1 ? "has" : "have"} something missing.{capped ? "" : ` Up to ${plural(total, "credit")} in all.`}
        </span>
      </div>
      <div className="am2-table" role="table" aria-label="Companies with something missing">
        <div role="row" className="am2-tr am2-thead">
          <span role="columnheader">Company</span>
          <span role="columnheader">What Merlin is missing</span>
          <span role="columnheader">It earns</span>
          <span role="columnheader">
            <span className="sr-only">Add</span>
          </span>
        </div>
        {rows.map((x) => {
          const miss = missingOf(x);
          return (
            <div key={x.c.id} role="row" className="am2-tr">
              <span role="cell" className="am2-co">
                <CompanyLogo name={x.c.name} domain={x.c.iconDomain ?? x.domain} seed={x.c.id} />
                <strong>{x.c.name}</strong>
              </span>
              <span role="cell" className="am2-miss">
                {miss.slice(0, 3).join(", ")}
                {miss.length > 3 ? `, and ${miss.length - 3} more` : ""}
              </span>
              <span role="cell">
                <span className="am2-earn">{capped ? "Saves today" : `up to +${plural(miss.length, "credit")}`}</span>
              </span>
              <span role="cell">
                <button type="button" className="btn btn-sm" aria-label={`Add details at ${x.c.name}`} onClick={() => onPick(x.c.id)}>
                  Add details
                </button>
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** "Or check a name": one seat holder's name from public profiles nobody has verified, at a company the member can see. Earns nothing. */
function CheckName({ infos }: { infos: CoInfo[] }) {
  const [done, setDone] = useState<{ d: VerifyDone; named: boolean; count: number } | null>(null);
  const pick = useMemo(() => {
    for (const i of infos) {
      if (i.c.hidden) continue;
      for (const e of i.engs) {
        const op = e.cells.operator;
        if (!e.yours && !e.claimWaiting && op?.s === "value" && op.unverified) return { i, e, name: op.v, count: op.ver, confirmed: !!op.iv };
      }
    }
    return null;
    // The seat stays put while the modal is open, even after its name is verified.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!pick) return null;
  const role = shown(pick.e.cells.role) ?? `${shown(pick.e.cells.function) ?? "Fractional"} seat`;
  const start = shown(pick.e.cells.start);
  return (
    <section className="am2-sec" aria-labelledby="am2-check-h">
      <div className="am2-sec-head">
        <h3 className="am2-h" id="am2-check-h">
          Or check a name
        </h3>
        <span className="am2-sub">It earns no credit.</span>
      </div>
      <div className="am2-check">
        <span className="am2-check-t">
          <strong>
            {pick.name}, {role}
          </strong>
          <span>
            {pick.i.c.name}
            {start ? `, since ${fmtMonth(start)}` : ""}. From public profiles. {confirmedWords(pick.count)}
          </span>
        </span>
        {done ? (
          <span className="am2-check-done" role="status">
            {doneWords(done.d, done.named, done.count)}
          </span>
        ) : (
          <VerifyChoices t={{ engagementId: pick.e.id, named: true, confirmed: pick.confirmed, count: pick.count }} compact onDone={(d) => setDone({ d, named: true, count: pick.count })} />
        )}
      </div>
    </section>
  );
}

/** "A seat you know about": Merlin takes a seat only from its fractional (the add's own rule), so this adds who hired for it. */
function KnownKind({ i, onPerson }: { i: CoInfo | null; onPerson: () => void }) {
  return (
    <div className="am2-known">
      <p>
        <strong>Merlin takes a seat only from the fractional who held it.</strong> That way one seat never counts as two hires, and nobody&apos;s work goes on Merlin without them. What you can add about a seat someone else held:
      </p>
      <ul>
        <li>Who hired for it, who it reported to, or who decides{ i ? ` at ${i.c.name}` : ""}. Each answer earns 1 credit, an email or phone {CONTACT_EARN}.</li>
        <li>The fractional who held it, invited with your link from Credits and usage. You each get {REFERRAL_BONUS} credits when they finish set-up. Joining alone earns nothing.</li>
        <li>A name on a seat that looks wrong: Verify it on the seat. It earns no credit.</li>
      </ul>
      <button type="button" className="btn btn-volt" onClick={onPerson}>
        Add who hired for it
      </button>
    </div>
  );
}

/** "A rate": one of the member's seats with no rate yet, then the rate and who sees it (Seats.tsx RateAsk, the same as on Your seats). */
function RateKind({ infos, onDone }: { infos: CoInfo[]; onDone: (s: Sent & { companyId: string; seatId: string }) => void }) {
  const ui = useUi();
  const seats = useMemo(() => mySeats(infos, ui.me).filter((s) => s.missing.includes("rate")), [infos, ui.me]);
  const [seat, setSeat] = useState<string | null>(seats.length === 1 ? seats[0].e.id : null);
  const s = seats.find((x) => x.e.id === seat) ?? null;
  if (!seats.length)
    return (
      <p className="am-note">
        Every seat in Your seats has a rate, or none is under your name yet. Add a seat you held first, with its rate in the form.
      </p>
    );
  const label = (x: (typeof seats)[number]) => [x.i.c.hidden ? "A locked company" : x.i.c.name, shown(x.e.cells.role) ?? shown(x.e.cells.function), shown(x.e.cells.start)?.slice(0, 4)].filter(Boolean).join(", ");
  return (
    <div className="am2-rate">
      <fieldset className="am2-fs">
        <legend>Which seat</legend>
        <div className="tp-chips" role="radiogroup" aria-label="Your seat" onKeyDown={radioKeys}>
          {seats.map((x, n) => (
            <button key={x.e.id} type="button" role="radio" aria-checked={seat === x.e.id} tabIndex={radioTab(n, seats.findIndex((y) => y.e.id === seat))} className={`chip tp-chipbtn${seat === x.e.id ? " chip-on" : ""}`} onClick={() => setSeat(x.e.id)}>
              {label(x)}
            </button>
          ))}
        </div>
        <p className="am-hint">These are your seats with no rate yet.</p>
      </fieldset>
      {s && (
        <fieldset className="am2-fs">
          <legend>What it paid</legend>
          <RateAsk
            key={s.e.id}
            t={{ entity: "engagement", id: s.e.id, field: "rate" }}
            pricing={shown(s.e.cells.pricing)}
            onSaved={(_, sv) => {
              const before = ui.me.credits - (sv.earned ? 1 : 0);
              onDone({
                n: 1,
                before,
                message: sv.bench ? "Your rate is in the benchmarks only. It is never shown with your name or the seat." : "Your rate is on the seat. Members on Pro see it, and it never says who added it.",
                capped: !sv.earned,
                rows: [{ label: "Rate", value: sv.bench ? `${sv.bench}, benchmarks only` : "On the seat" }],
                companyId: s.i.c.id,
                seatId: s.e.id,
              });
            }}
          />
        </fieldset>
      )}
    </div>
  );
}

/** The right side: earned today, what earns, how Merlin checks a fact, and that it never shows who added one. */
function AddAside() {
  const { me } = useUi();
  const room = me.earnResetsAt ? 0 : Math.max(0, me.earnCap - me.earned24h);
  const pct = Math.min(100, Math.round((100 * me.earned24h) / Math.max(1, me.earnCap)));
  return (
    <aside className="am2-aside" aria-label="Today and how it works">
      <section className="am2-today" aria-label="Earned today">
        <span className="am2-eyebrow">Earned today</span>
        <span className="am2-big">
          <strong className="num">{me.earned24h}</strong> of {me.earnCap} credits
        </span>
        <span className="am2-meter" role="img" aria-label={`${me.earned24h} of ${me.earnCap} credits earned today`}>
          <span style={{ width: `${pct}%` }} />
        </span>
        <span className="am2-small">
          {room ? `You can earn ${room} more today. Earning is counted over 24 hours.` : `You have earned today's ${me.earnCap}. What you add still saves. You can earn again ${atTime(me.earnResetsAt)}.`}
        </span>
        <span className="am2-small">
          You have <strong className="num">{plural(me.credits, "credit")}</strong> to spend.
        </span>
      </section>
      <section aria-labelledby="am2-earns">
        <h3 className="am2-h4" id="am2-earns">
          What earns
        </h3>
        <dl className="am2-earns">
          {[
            ["A fact Merlin does not have", "+1"],
            ["A seat you held, filled in", SEAT_YIELD.replace(" credits a seat", "")],
            ["A fact already on file", "0"],
            ["Claiming a seat Merlin found", "0, 3 a day"],
            ["Confirming or reporting a name", "0"],
            ["A fractional you invite, once they contribute", `+${REFERRAL_BONUS} each`],
          ].map(([w, n]) => (
            <div key={w}>
              <dt>{w}</dt>
              <dd className="num">{n}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section aria-labelledby="am2-check2">
        <h3 className="am2-h4" id="am2-check2">
          How Merlin checks a fact
        </h3>
        <p>
          <strong>Two members make it confirmed.</strong> What you add shows as added by a member. When a second member confirms it, it shows as confirmed, with a tick.
        </p>
        <p>
          <strong>One report takes a name off.</strong> If a member says a name is wrong it comes off for everyone at once, and whoever paid to see it gets the credit back.
        </p>
        <p>
          <strong>A new company waits.</strong> At a company new to Merlin with your seat in it, your credits are paid when a second member or Merlin confirms it.
        </p>
      </section>
      <section aria-labelledby="am2-who">
        <h3 className="am2-h4" id="am2-who">
          Merlin never shows who added a fact
        </h3>
        <p>Members see the fact, never your name beside it. That goes for a rate, a person and a company detail.</p>
        <p>
          <strong>The one exception is your own seat.</strong> You are the seat holder, so your name is on it. You can hide it in Your seats.
        </p>
        <p>
          <strong>Your rate can stay out of sight.</strong> Share it for the benchmarks only and it is never shown with your name or the seat.
        </p>
      </section>
    </aside>
  );
}

/** 1 What you are adding, 2 The details, 3 What it earned. A step is a button once it can be gone back to. */
function Steps({ step, go }: { step: 1 | 2 | 3; go: (n: 1 | 2 | 3) => void }) {
  const names = ["What you are adding", "The details", "What it earned"] as const;
  return (
    <ol className="am2-steps" aria-label="Steps">
      {names.map((n, k) => {
        const no = (k + 1) as 1 | 2 | 3;
        const cur = step === no;
        const can = no < step && step !== 3;
        return (
          <li key={n}>
            {/* Only a step that can be gone back to is a button; the rest are words (button audit #34: the current one looked tappable). */}
            {can ? (
              <button type="button" className={`am2-step${no < step ? " past" : ""}`} onClick={() => go(no)}>
                <span className="am2-step-n num">{no}</span>
                {n}
              </button>
            ) : (
              <span className={`am2-step${cur ? " cur" : no < step ? " past" : ""}`} aria-current={cur ? "step" : undefined} data-step-text>
                <span className="am2-step-n num">{no}</span>
                {n}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/* ---------- the modal ---------- */

/** What was just added, for the last screen. "claim": one of the company's unclaimed seats is the member's now (`seatId`). */
interface Done extends Sent {
  what: "seat" | "person" | "claim" | "company" | "rate";
  seatId?: string;
}

/** The server's first sentence repeats the heading ("Added a seat at Acme."), so the panel leaves it out. */
const restOf = (message: string, company: string) => {
  const n = company.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const head = new RegExp(`^(Added (a seat at |.*? at )?${n}\\.|${n} was already on Merlin, so Merlin added what you know to it\\.|That seat (at ${n} )?is already on file\\.)\\s*`);
  return message.replace(head, "").trim();
};

/** Facts a member can only see after paying (status and the posting of a closed role are free, so they don't count). */
const PAID_SEAT = ["role", "operator", "end", "sourced", "rate"];
const PAID_PERSON = ["name", "email", "phone", "linkedin"];
const paidCell = (c: Cell | undefined) => c?.s === "value" && !c.mine && !c.system && c.from !== "posting";
/** The member paid to see something at this company (a hidden company they unlocked, a seat holder, a contact). */
const paidHere = (x: CoInfo) =>
  !!x.c.unlocked ||
  x.engs.some((e) => !e.yours && PAID_SEAT.some((f) => paidCell(e.cells[f]))) ||
  x.people.some(({ p }) => PAID_PERSON.some((f) => paidCell(p.cells[f])));


/**
 * The open Add form's answer to the back gesture: true when it kept the gesture (something is
 * typed, so it asks first). The popstate listener is added when this module loads, so it
 * normally runs before the app's own (TradingPost registers it when it mounts), and it puts the
 * history entry back. Should the app's run first, its "tp-back" event gets the same answer.
 */
let backGuard: ((putBack: boolean) => boolean) | null = null;
/** One back gesture is answered once, whichever listener hears it first. */
let backKept = false;
const keepBack = (putBack: boolean) => {
  if (backKept) return true;
  const kept = backGuard?.(putBack) ?? false;
  if (kept) {
    backKept = true;
    setTimeout(() => (backKept = false));
  }
  return kept;
};
if (typeof window !== "undefined") {
  window.addEventListener("popstate", (e) => {
    if (keepBack(true)) e.stopImmediatePropagation();
  });
  // The app asks before Back closes an overlay on phones and tablets (a cancelable "tp-back" from
  // TradingPost). If its listener hears the popstate first, the answer is the same: keep the form,
  // and the app puts the history entry back itself.
  window.addEventListener("tp-back", (e) => {
    if (keepBack(false)) e.preventDefault();
  });
}

export function AddModal({ infos: tableInfos, opts, onClose }: { infos: CoInfo[]; opts: AddOpts; onClose: () => void }) {
  const ui = useUi();
  const toast = useToast();
  const [selected, setSelected] = useState<string | null>(opts.companyId ?? null);
  const [q, setQ] = useState(opts.query ?? "");
  /*
   * A company's exact name or website, typed here, finds it even while it is locked in the tables
   * (GET /api/table?find=, within the same daily limit as the search): it is named in this form, so
   * the member can pick it and add what they know (which makes it theirs). A part of a name finds nothing.
   */
  const localHit = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "");
    return !!s && tableInfos.some((x) => !x.c.hidden && (x.c.name.toLowerCase().includes(s) || (x.domain ?? "").includes(s)));
  }, [q, tableInfos]);
  const [findRes] = useExactFind(q, !selected && !localHit, 0, 900);
  const infos = useMemo(() => {
    const f = (findRes?.recs ?? []).filter((c) => c.found);
    if (!f.length) return tableInfos;
    const named = new Map(deriveAll(f).map((x) => [x.c.id, x]));
    return tableInfos.map((x) => (x.c.hidden ? named.get(x.c.id) ?? x : x));
  }, [findRes, tableInfos]);
  const [creating, setCreating] = useState(opts.mode === "company" && !!opts.query?.trim());
  const [mode, setMode] = useState<AddMode>(opts.mode ?? "engagement");
  // What the member is adding (step 1). From a page that says (Your seats, a record's "Add a person"), it starts there.
  const [kind, setKindRaw] = useState<AddKind | null>(() => kindOf(opts));
  const setKind = (k: AddKind | null) => {
    setKindRaw(k);
    if (k) setMode(modeOf(k));
  };
  const [done, setDone] = useState<Done | null>(null);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [looking, setLooking] = useState(false);
  // The forms' drafts live here, so a switch between "A seat" and "A person" keeps both.
  // Add it as your seat, from a won deal (Your pipeline): the form starts from its terms.
  // A seat the member held starts in their own function (their profile's), one tap fewer; they can pick another.
  const myFn = ui.me.function && (FUNCTIONS as readonly string[]).includes(ui.me.function) && ui.me.function !== "Other" ? ui.me.function : null;
  // A seat with a few answers already (the title typed on Your seats, a won deal's terms) keeps the function too, unless it names its own.
  const [seat, setSeat] = useState<SeatDraft>(() => (opts.seat ? { ...emptySeat, v: { ...(myFn ? { function: myFn } : {}), ...opts.seat } } : myFn ? { ...emptySeat, v: { function: myFn } } : emptySeat));
  const [person, setPerson] = useState<PersonDraft>({ v: {}, seat: opts.engagementId ?? "" });
  const [coDirty, setCoDirty] = useState(false);
  const [ask, setAsk] = useState<null | { then: () => void }>(null);
  const dq = useDebounced(q, 400);
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  // Opened by keyboard (journey K1): focus moves into the sheet at once, onto its first field or control, if
  // nothing inside has it yet (an autofocused field keeps it). Escape still returns it to the opener (the caller).
  useEffect(() => {
    const t = setTimeout(() => {
      const box = rootRef.current?.closest<HTMLElement>('[role="dialog"]') ?? rootRef.current;
      if (!box || box.contains(document.activeElement)) return;
      const field = box.querySelector<HTMLElement>("input:not([disabled]):not([type='hidden']), textarea:not([disabled]), select:not([disabled])");
      (field ?? rootRef.current?.querySelector<HTMLElement>("button:not([disabled]), [tabindex]:not([tabindex='-1'])") ?? box.querySelector<HTMLElement>("button:not([disabled])"))?.focus({ preventScroll: true });
    }, 60);
    return () => clearTimeout(t);
  }, []);
  const i = selected ? infos.find((x) => x.c.id === selected) ?? null : null;
  const me = ui.me;
  const capped = earnNote(me).capped;

  // The seat added from a won deal is confirmed by it (lib/pipelineActions.ts "pipeline.seat"), once.
  const wonTold = useRef(false);
  useEffect(() => {
    if (!opts.won || wonTold.current || done?.what !== "seat" || !done.seatId) return;
    wonTold.current = true;
    const a = { type: "pipeline.seat" as const, id: opts.won, engagementId: done.seatId };
    void trySave(toast, () => pipelineAct(a), "This role isn't linked to your deal yet.");
  }, [done, opts.won, toast]);
  const seatDirty = Object.entries(seat.v).some(([k, x]) => x?.trim() && !(k === "function" && x === myFn));
  const personDirty = Object.values(person.v).some((x) => x?.trim());
  const dirty = !done && (seatDirty || personDirty || coDirty);
  const what = coDirty && !i ? "this company" : mode === "person" && personDirty ? "this person" : seatDirty ? (opts.mine ? "your seat" : "this seat") : personDirty ? "this person" : "what you typed";
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const askRef = useRef(ask);
  askRef.current = ask;

  /** Close, or ask first when something typed would be lost. `then` runs instead of closing (to open a company). */
  const leave = useCallback(
    (then: () => void = onClose) => {
      if (dirtyRef.current) setAsk({ then });
      else then();
    },
    [onClose],
  );
  const onCoDirty = useCallback((x: boolean) => setCoDirty(x), []);

  // The control that opened Add, read before anything here takes focus.
  const [opener] = useState<HTMLElement | null>(() => (typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null)));
  useEffect(() => {
    // The page behind is out of reach while Add is open (keyboard, screen readers, clicks).
    const app = document.querySelector<HTMLElement>(".tp-app");
    const wasInert = !!app?.hasAttribute("inert");
    if (app && !wasInert) app.setAttribute("inert", "");
    return () => {
      if (app && !wasInert) app.removeAttribute("inert");
      if (opener && opener !== document.body && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  // Esc, on the one overlay system (app/ui/layer.tsx): it asks first when something is typed, leaves a filled-in field
  // before it closes the form, and closes Add otherwise. The question itself (DiscardAsk) is the layer on top while it
  // is up, so Esc there keeps editing. On a phone the Sheet is the layer and closes through leave() the same way.
  const modalRef = useRef<HTMLDivElement>(null);
  useLayer(modalRef, {
    on: ui.layout !== "phone",
    take: false,
    tab: "trap",
    back: false, // the form's own guard answers Back (it asks first)
    onEscape: () => {
      if (dirtyRef.current) return setAsk({ then: onClose });
      const el = document.activeElement as HTMLInputElement | null;
      if (el && modalRef.current?.contains(el) && el.matches("input, textarea") && el.value) return el.blur();
      onClose();
    },
  });

  // The back gesture (phones) or Back (desktop) asks first too: the history entry is put back.
  const entry = useRef<{ state: unknown; url: string } | null>(null);
  useEffect(() => {
    if (dirty) entry.current = { state: window.history.state, url: window.location.href };
  }, [dirty]);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    backGuard = (putBack) => {
      if (!dirtyRef.current || !entry.current) return false;
      if (putBack) window.history.pushState(entry.current.state, "", entry.current.url);
      setAsk({ then: () => closeRef.current() });
      return true;
    };
    // Leaving the page (a reload, or Back past the app) gets the browser's own question.
    const onUnload = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", onUnload);
    return () => {
      backGuard = null;
      window.removeEventListener("beforeunload", onUnload);
    };
  }, []);

  // Focus lands on the first thing to do: the tab or the first answer once a company is picked,
  // the next step after a save. (With no company yet, the search field has autoFocus.)
  useEffect(() => {
    if (!i) return;
    const t = requestAnimationFrame(() => {
      const root = rootRef.current;
      if (!root) return;
      const el = done ? root.querySelector<HTMLElement>(".am-next-b") : root.querySelector<HTMLElement>(".tp-seg-b.on") ?? root.querySelector<HTMLElement>(".am-claims button, .tp-engform button.tp-chipbtn, .tp-engform input");
      el?.focus({ preventScroll: !done });
      if (done) root.querySelector(".tp-done-panel")?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, !!done]);

  const matches = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "");
    if (!s) return [];
    return infos
      .filter((x) => !x.c.hidden && (x.c.name.toLowerCase().includes(s) || (x.domain ?? "").includes(s)))
      .sort((a, b) => Number(b.c.name.toLowerCase().startsWith(s)) - Number(a.c.name.toLowerCase().startsWith(s)) || b.c.friendly.score - a.c.friendly.score)
      .slice(0, 6);
  }, [q, infos]);
  // Opened with a company typed in full (Your seats' "Add this seat"): the one company of that exact name or website is picked, one tap fewer.
  const autoPicked = useRef(false);
  useEffect(() => {
    if (autoPicked.current || selected || !opts.query) return;
    const s = opts.query.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");
    const exact = infos.filter((x) => !x.c.hidden && (x.c.name.toLowerCase() === s || (x.domain ?? "") === s));
    if (exact.length === 1) {
      autoPicked.current = true;
      pick(exact[0].c.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [infos, opts.query, selected]);

  useEffect(() => {
    if (selected || !looksLikeDomain(dq)) {
      setLookup(null);
      return;
    }
    let live = true;
    setLooking(true);
    fetch(`/api/table/lookup?url=${encodeURIComponent(dq.trim())}`)
      .then((r) => r.json())
      .then((j: Lookup) => live && setLookup(j))
      .catch(() => live && setLookup(null))
      .finally(() => live && setLooking(false));
    return () => {
      live = false;
    };
  }, [dq, selected]);

  const pick = (id: string) => {
    setSelected(id);
    setCreating(false);
    setDone(null);
    const x = infos.find((y) => y.c.id === id);
    if (x && !x.engs.length && opts.mode === undefined) setMode("engagement");
  };
  const missingCo = i ? COMPANY_FILL.filter((f) => i.c.cells[f]?.s === "empty").length : 0;
  const domainish = looksLikeDomain(q);
  // With an empty search: companies the member follows or unlocked that still have gaps. None, no list:
  // a stranger's company is not something they know.
  const suggestions = useMemo(
    () =>
      infos
        .filter((x) => !x.c.hidden && x.c.facts.missing > 0 && (x.c.following || paidHere(x)))
        .sort((a, b) => Number(b.c.following) - Number(a.c.following) || b.c.facts.missing - a.c.facts.missing)
        .slice(0, 5),
    [infos],
  );
  const allFollowed = suggestions.every((s) => s.c.following);
  // The looked-up company shows once, in its "already here" card.
  const shownMatches = lookup?.existing ? matches.filter((m) => m.c.id !== lookup.existing!.id) : matches;
  const exactMatch = matches.some((m) => m.c.name.toLowerCase() === q.trim().toLowerCase());

  // Adding a company fact: the count is the company details its form asks for (the same list as "Still missing" once picked).
  const missingIn = (m: CoInfo) => (mode === "facts" ? COMPANY_FILL.filter((f) => m.c.cells[f]?.s === "empty").length : m.c.facts.missing);
  const matchRow = (m: CoInfo) => (
    <button key={m.c.id} type="button" className="tp-match" onClick={() => pick(m.c.id)}>
      <CompanyLogo name={m.c.name} domain={m.c.iconDomain ?? m.domain} seed={m.c.id} />
      <span className="tp-match-t">
        <span className="tp-match-n">{m.c.name}</span>
        {m.domain ? <span className="raw tp-small muted">{m.domain}</span> : <span className="tp-small muted num">{plural(m.c.engagements.length, "seat")} on file</span>}
        {m.c.found && <span className="tp-small muted">{FOUND_NOTE}</span>}
      </span>
      {missingIn(m) > 0 && <span className="tp-match-miss tp-small num">{missingIn(m)} missing</span>}
    </button>
  );
  const earnLine = capped
    ? `You've earned today's ${me.earnCap} credits. What you add still saves, and you can earn again ${atTime(me.earnResetsAt)}.`
    : `You earn 1 credit for each thing you add that Merlin doesn't have yet, ${CONTACT_EARN} for an email or phone.`;

  const gained = done ? me.credits - done.before : 0;
  // The seat was on file from our research, so the server claimed it for the member instead of adding it again.
  const claimed = !!done && (done.what === "claim" || (done.what === "seat" && /so (?:we|Merlin) put your name on it/.test(done.message)));
  // Nothing went in: no credit, not because of the daily limit, and the server did not say it added anything.
  const nothingNew = !!done && done.what === "seat" && !claimed && gained <= 0 && !done.capped && !/^Added |so (?:we|Merlin) added/.test(done.message) && !done.bench?.ok;
  const onClaimed = (message: string, id: string) => setDone({ n: 0, before: me.credits, message, capped: false, what: "claim", seatId: id });
  const doneLine = (d: Done, company: string) => {
    const rest = restOf(d.message, company);
    const now = gained > 0 ? ` You have ${me.credits} now.` : "";
    // The server says "No credit this time, because you've earned today's 25." The time earning opens again is the member's own clock.
    const again = d.capped && me.earnResetsAt && /earned today's/.test(`${rest ?? ""}`) ? ` You can earn again ${atTime(me.earnResetsAt)}.` : "";
    if (rest) return `${rest}${now}${again}`;
    if (gained > 0) return `You earned ${plural(gained, "credit")}.${now}`;
    if (d.capped) return `${plural(d.n, "answer")} saved. No credit this time, because you've earned today's ${me.earnCap}.${me.earnResetsAt ? ` You can earn again ${atTime(me.earnResetsAt)}.` : ""}`;
    return `${plural(d.n, "answer")} saved.`;
  };
  const step: 1 | 2 | 3 = done ? 3 : kind ? 2 : 1;
  const drafts: Partial<Record<AddKind, number>> = { mine: Object.entries(seat.v).filter(([k, x]) => x?.trim() && !(k === "function" && x === myFn)).length, person: Object.values(person.v).filter((x) => x?.trim()).length };
  /** A company the member just added by its website: the last screen says so, and what next is there. */
  const added = (id: string, sent?: Sent) => {
    pick(id);
    if (kind === "newco" && sent) setDone({ ...sent, what: "company" });
  };
  const toKind = (k: AddKind) => {
    setKind(k);
    if (k === "newco") (setSelected(null), setQ(""));
    setTimeout(() => (rootRef.current?.querySelector<HTMLElement>(".tp-find-input input, .tp-seg-b.on, .am2-tab.on") ?? null)?.focus({ preventScroll: true }), 30);
  };
  const finderEl = (
        <div className="tp-find">
          <label className="tp-find-input">
            <IconSearch size={16} />
            <input
              ref={inputRef}
              className="tp-bare"
              autoFocus
              placeholder={kind === "newco" ? "Paste the company's website, like acme.com" : "Company name or website"}
              value={q}
              maxLength={MAX}
              autoComplete="off"
              autoCapitalize="none"
              onChange={(e) => (setQ(e.target.value), setCreating(false))}
              aria-label="Company name or website"
            />
          </label>
          {!q && (
            <p className="am-note tp-find-hint">
              {kind === "newco"
                ? "Paste the website and Merlin fills in the basics. If Merlin already has the company you are sent to it instead, so everything about it stays in one place. Use the real company, never an example name."
                : kind === "mine"
                  ? "Which company was the seat at? Type its name. If Merlin doesn't have it, paste its website and Merlin fills in the basics."
                  : "Start with the company. Type its name, or paste its website to add one Merlin doesn't have."}{" "}
              {earnLine}
            </p>
          )}
          {!q && kind !== "mine" && kind !== "newco" && suggestions.length > 0 && (
            <>
              <div className="tp-sublabel">{allFollowed ? "Companies you follow with something missing" : "Companies you follow or unlocked with something missing"}</div>
              <div className="tp-matches">{suggestions.map(matchRow)}</div>
            </>
          )}
          {shownMatches.length > 0 && !creating && <div className="tp-matches">{shownMatches.map(matchRow)}</div>}
          {domainish && (looking || lookup) && (
            <div className="tp-lookup">
              {looking && !lookup && (
                <p className="tp-small muted" role="status">
                  Looking up {dq.trim()}
                </p>
              )}
              {lookup?.error && (
                <p className="tp-ed-err" role="alert">
                  {lookup.error}
                </p>
              )}
              {lookup && !lookup.error && lookup.existing && (
                <div className="tp-exists">
                  <CompanyLogo name={lookup.existing.name} domain={lookup.existing.website ?? lookup.domain} seed={lookup.existing.id} size="lg" />
                  <div className="tp-exists-t">
                    <div className="tp-match-n">{lookup.existing.name}</div>
                    <div className="raw tp-small muted">{lookup.existing.website ?? lookup.domain}</div>
                  </div>
                  <p className="am-exists-p">
                    <IconCheck size={13} /> Merlin already has {lookup.existing.name}. Add what you know to it, so everything about the company stays in one place.
                  </p>
                  <div className="tp-exists-acts">
                    <button type="button" className="btn btn-sm btn-volt" onClick={() => pick(lookup.existing!.id)}>
                      Add to {lookup.existing.name.length > 22 ? "it" : lookup.existing.name}
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => leave(() => (ui.openCompany(lookup.existing!.id), onClose()))}>
                      Open the company
                    </button>
                  </div>
                </div>
              )}
              {lookup && !lookup.error && !lookup.existing && <NewCompany initialName={q} lookup={lookup} onAdded={added} onDirty={onCoDirty} />}
            </div>
          )}
          {q.trim().length >= 2 && !domainish && !exactMatch && !creating && (
            <button type="button" className="tp-match tp-match-new" onClick={() => setCreating(true)}>
              <span className="tp-match-plus" aria-hidden>
                <IconPlus size={14} />
              </span>
              <span className="tp-match-t">
                <span className="tp-match-n">Add {q.trim()} as a new company</span>
                <span className="tp-small muted">Or paste its website and Merlin fills in the name and industry.</span>
              </span>
            </button>
          )}
          {creating && !domainish && <NewCompany initialName={q.trim()} lookup={null} onAdded={added} onDirty={onCoDirty} />}
        </div>
  );
  const headEl = i && (
          <div className="tp-picked-head">
            <CompanyLogo name={i.c.name} domain={i.c.iconDomain ?? i.domain} seed={i.c.id} size="lg" />
            <div className="tp-picked-t">
              <div className="tp-match-n">{i.c.name}</div>
              <div className="tp-small muted am-sub">
                {i.domain && <span className="raw">{i.domain}</span>}
                {val(i.c.cells.industry) && <span>{val(i.c.cells.industry)}</span>}
                <span className="num">{plural(i.c.engagements.length, "seat")} on file</span>
              </div>
            </div>
            {/* What is typed stays: it shows under the company picked next. */}
            <button type="button" className="tp-tbtn am-change" onClick={() => (setSelected(null), setDone(null), setTimeout(() => inputRef.current?.focus()))}>
              Change company
            </button>
          </div>
  );
  const gained2 = gained;
  /** The table of what was sent, each with what it earned: +1 while today's room lasts, then saved with no credit; waiting at a company new to Merlin. */
  const doneRows = (d: Done) => {
    const rows = d.rows ?? [];
    const waits = /when confirmed|wait/i.test(d.message) && gained2 <= 0;
    let left = Math.max(0, gained2);
    return rows.map((r) => {
      const got = waits ? 0 : Math.min(left, r.worth ?? 1);
      left -= got;
      return { ...r, tag: waits ? "Waits for a check" : got ? `Earned ${plural(got, "credit")}` : d.capped ? "Saved, no credit today" : "Saved", earned: got > 0 };
    });
  };
  const doneEl = done && i && (
    <div className="tp-done-panel am2-done">
      <section className={`am2-done-top${nothingNew ? " same" : ""}`} aria-labelledby="am2-done-h">
        <span className="am-done-check" aria-hidden>
          <IconCheck size={16} />
        </span>
        <div role="status" className="am2-done-t">
          <h3 id="am2-done-h">
            {done.what === "person"
              ? / already on file at /.test(done.message)
                ? "That person was already on file"
                : `Person added at ${i.c.name}`
              : done.what === "company"
                ? `${i.c.name} is added to Merlin`
                : done.what === "rate"
                  ? "Your rate is added"
                  : claimed
                    ? `Your seat at ${i.c.name} is claimed`
                    : nothingNew
                      ? "That seat is already on file"
                      : `Your seat at ${i.c.name} is added`}
          </h3>
          <span>{done.what === "rate" ? `${done.message}${gained2 > 0 ? ` You earned 1 credit. You have ${me.credits} now.` : ""}` : doneLine(done, i.c.name)}</span>
          {nothingNew && <span>Open the company to confirm what&apos;s there, or report what&apos;s wrong.</span>}
          {done.bench && <span className={done.bench.ok ? undefined : "am-done-warn"}>{done.bench.ok ? done.bench.message || "Your rate is in the benchmarks only. It is never shown with your name or the seat." : `Your rate didn't go in. ${done.bench.message}`}</span>}
        </div>
        <span className="am2-done-big">
          <strong className="num">+{Math.max(0, gained2)}</strong>
          <span>{gained2 === 1 ? "credit" : "credits"}</span>
        </span>
      </section>
      {(done.rows?.length ?? 0) > 0 && (
        <div className="am2-table" role="table" aria-label="What was saved">
          <div role="row" className="am2-tr am2-thead am2-tr3">
            <span role="columnheader">What you added</span>
            <span role="columnheader">Saved as</span>
            <span role="columnheader">Credit</span>
          </div>
          {doneRows(done).map((r) => (
            <div key={r.label} role="row" className="am2-tr am2-tr3">
              <span role="cell">{r.label}</span>
              <span role="cell">{r.value}</span>
              <span role="cell">
                <span className={r.earned ? "am2-earn on" : "am2-earn"}>{r.tag}</span>
              </span>
            </div>
          ))}
        </div>
      )}
      {(done.what === "seat" || done.what === "claim") && !nothingNew && (
        <p className="am-note">It is in Your seats now. If the seat matches one Merlin already had, your name went on that one, so it never counts as two hires.</p>
      )}
      {done.what === "person" && <p className="am-note">If this person was already on file, your answers went on that person and only the new ones earned.</p>}
      {done.what === "company" && <p className="am-note">The company is yours to add to now. Add your seat there next.</p>}
      <h3 className="am2-h">Add another</h3>
      <div className="am-next am2-next">
        {(done.what === "seat" || done.what === "claim" ? [
          { b: "Add a person there", sp: "Who hired for the seat, or who it reported to. Each answer earns credits.", go: () => (setDone(null), setKind("person")) },
          done.what === "claim"
            ? { b: "Fill in your seat", sp: capped ? "It's on Your seats now. Answer what's missing whenever you like." : "Answer what is missing on it. 1 credit each.", go: () => (onClose(), ui.openSeats(done.seatId)) }
            : { b: "Add another seat you held", sp: "At this company or a different one.", go: () => (setDone(null), setSelected(null), setQ(""), setKind("mine")) },
        ] : done.what === "person" ? [
          { b: "Add another person", sp: `Also at ${i.c.name}.`, go: () => (setDone(null), setKind("person")) },
          { b: "Add a seat you held there", sp: SEAT_YIELD.replace(/^up/, "Up") + ".", go: () => (setDone(null), setKind("mine")) },
        ] : done.what === "company" ? [
          { b: "Add your seat there", sp: `The seat you held at ${i.c.name}.`, go: () => (setDone(null), setKind("mine")) },
          { b: "Add a person there", sp: `Who hires at ${i.c.name}.`, go: () => (setDone(null), setKind("person")) },
        ] : [
          { b: "Add a seat you held", sp: SEAT_YIELD.replace(/^up/, "Up") + ".", go: () => (setDone(null), setSelected(null), setQ(""), setKind("mine")) },
        ]).concat([{ b: "Add something else", sp: "A rate, a company detail, or a company Merlin does not have.", go: () => (setDone(null), setKind(null)) }]).map((x, n) => (
          <button key={x.b} type="button" className={`am-next-b${n === 0 ? " primary" : ""}`} onClick={x.go}>
            <b>{x.b}</b>
            <span>{x.sp}</span>
          </button>
        ))}
      </div>
      <div className="tp-done-acts">
        <button type="button" className="btn btn-sm" onClick={() => (ui.openCompany(i.c.id), onClose())}>
          Open {i.c.name.length > 24 ? "the company" : i.c.name}
        </button>
        {(done.what === "seat" || done.what === "claim" || done.what === "rate") && (
          <button type="button" className="btn btn-sm" onClick={() => (onClose(), ui.openSeats(done.seatId))}>
            See it on Seats
          </button>
        )}
        <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  );
  const formEl = !i ? null : kind === "mine" ? (
    <EngagementForm i={i} mine draft={seat} setDraft={setSeat} onDone={(x) => setDone({ ...x, what: "seat" })} onClaimed={onClaimed} />
  ) : kind === "person" ? (
    <PersonForm i={i} draft={person} setDraft={setPerson} onDone={(x) => setDone({ ...x, what: "person" })} />
  ) : kind === "fact" ? (
    missingCo ? <MissingFacts i={i} /> : <p className="am-note">Every company detail Merlin asks for is filled in at {i.c.name}.</p>
  ) : null;
  const body =
    step === 1 ? (
      <>
        <KindCards onPick={toKind} drafts={drafts} />
        {!opts.mine && <GapTable rows={suggestions} onPick={(id) => (pick(id), setKind("fact"))} />}
        {!opts.mine && <CheckName infos={infos} />}
      </>
    ) : step === 3 ? (
      <div className="tp-picked">
        {done?.what !== "rate" && headEl}
        {doneEl}
      </div>
    ) : (
      <>
        {!opts.mine && (
          <div className="am2-tabs" role="tablist" aria-label="What to add">
            {KINDS.map((x) => (
              <button key={x.k} type="button" role="tab" aria-selected={kind === x.k} className={`am2-tab${kind === x.k ? " on" : ""}`} onClick={() => toKind(x.k)}>
                {x.tab ?? x.name}
                {drafts[x.k] && kind !== x.k ? " (draft)" : ""}
              </button>
            ))}
          </div>
        )}
        {kind === "rate" ? (
          <RateKind infos={infos} onDone={(x) => (setSelected(x.companyId), setDone({ ...x, what: "rate" }))} />
        ) : kind === "known" ? (
          <>
            {i ? <div className="tp-picked">{headEl}</div> : finderEl}
            <KnownKind i={i} onPerson={() => setKind("person")} />
          </>
        ) : kind === "newco" ? (
          finderEl
        ) : (
          <>
            {i ? (
              <div className="tp-picked">
                {headEl}
                {formEl}
              </div>
            ) : (
              finderEl
            )}
          </>
        )}
      </>
    );

  const title = opts.mine ? "Add a seat you held" : "Add what you know";
  const goStep = (n: 1 | 2 | 3) => {
    if (n === 1) setKind(null);
  };
  const asking = ask && (
    <DiscardAsk
      what={what}
      onKeep={() => {
        setAsk(null);
        requestAnimationFrame(() => rootRef.current?.querySelector<HTMLElement>("[aria-invalid=true], input.input, .tp-find-input input")?.focus({ preventScroll: true }));
      }}
      onDiscard={() => {
        const then = ask.then;
        setAsk(null);
        dirtyRef.current = false;
        then();
      }}
    />
  );
  if (ui.layout === "phone")
    return (
      <>
        <Sheet title={title} onClose={() => leave()} full history={false}>
          <div ref={rootRef} className="am-root am2 am2-phone">
            <Steps step={step} go={goStep} />
            {body}
          </div>
        </Sheet>
        {asking}
      </>
    );
  return (
    <>
      {createPortal(
        <div className="tp-modal-wrap" onMouseDown={(e) => e.target === e.currentTarget && leave()}>
          <div ref={modalRef} className="tp-modal am2-modal" role="dialog" aria-modal="true" aria-label={title}>
            <div className="tp-modal-head am2-head">
              <div className="am2-head-t">
                <h2 className="tp-modal-title">{title}</h2>
                <span className="am2-sub">You earn 1 credit for each thing you add that Merlin does not have yet, {CONTACT_EARN} for an email or phone.</span>
              </div>
              <Steps step={step} go={goStep} />
              <button type="button" className="tp-iconbtn tp-iconbtn-dark" aria-label="Done (Esc)" onClick={() => leave()}>
                <IconX />
              </button>
            </div>
            <div className="am2-cols">
              <div className="tp-modal-body am2 am2-main" ref={rootRef}>
                {body}
              </div>
              <AddAside />
            </div>
          </div>
        </div>,
        document.body,
      )}
      {asking}
    </>
  );
}
