"use client";

/**
 * Unlock all (once per record, saying what it buys and asking first from 3 credits), Unlock company, and the company facts still missing.
 * Moved out of Drawer.tsx: the record drawer (phones, RN_UI2 off) and the company page (company/CompanyPage.tsx) both draw these.
 */
import { ownEmailNow } from "../../network/usePaths";
import { useRef, useState } from "react";
import { COMPANY_PRICE, PAID_DETAILS, TRIAL_OPENS_USED, fieldDef } from "@/lib/tableFields";
import { CAPPED_SHORT, CONTACT_PRICE, NOTHING_HERE, OPEN_EMPTY, OTHER_PRICE } from "@/lib/priceWords";
import { COMPANY_FILL, OPEN_ROLE_BUNDLE, cellKey, seatBundled, type CoInfo, type FactRef } from "../../model";
import { Sheet, ZeroCredits, GET_COMPANY_CREDITS, needsSpendConfirm, useUi, usePine } from "../../ui";
import { sendSignal } from "../../ProOffer";
import { plural } from "../../hooks";
import { OPEN_FREE_SHORT, planKind, companyLater, freeCompanyNow, openAllCost, proOpensUsed, unlockFreeWords } from "../../display";
import { useOpenSay } from "../../ui3/head";
import { COMPANY_INCLUDES, EnvCtx, UNLOCK_COMPANY, UNLOCK_ROLE_SAY, UNLOCK_ROLE_SHORT, earnLine, listOf, openRole, pickExempt, useEnv, useEscape } from "./env";
import { AddFact } from "./Facts";
import { LockedPair, lockedPairOn } from "../../LockedPair";
import { spendMark } from "../../ui3/personModel";

/* ---------- unlock all ---------- */

/** How Unlock all names what it buys: "2 roles, a seat holder and 3 names". */
export const NOUN: Record<string, [string, string]> = {
  "company.identity": ["company name", "company names"],
  "company.website": ["website", "websites"],
  "company.linkedin": ["LinkedIn page", "LinkedIn pages"],
  "company.about": ["About", "About texts"],
  "engagement.role": ["role", "roles"],
  "engagement.operator": ["seat holder", "seat holders"],
  // Who held a seat with the role they held: one purchase (SEAT_BUNDLE).
  "engagement.seat": ["seat holder with their role", "seat holders with their roles"],
  "engagement.end": ["end month", "end months"],
  "engagement.sourced": ["source of hire", "sources of hire"],
  "engagement.rate": ["rate", "rates"],
  "engagement.posting": ["job posting", "job postings"],
  "contact.name": ["name and title", "names and titles"],
  "contact.title": ["title", "titles"],
  "contact.email": ["email", "emails"],
  "contact.phone": ["phone number", "phone numbers"],
  "contact.linkedin": ["LinkedIn profile", "LinkedIn profiles"],
};
export interface Plan {
  items: FactRef[];
  /** Locked facts it opens. */
  facts: number;
  /** Credits it costs: each hidden company and each open role (its role, posting and rate) is one purchase. */
  cost: number;
  /** What it counts for toward the day's unlocks: as its credits, but an email or phone counts as one (lib/table.ts unlockRoom). */
  units: number;
  /** It buys the company (the free company of the day can pay for that part). */
  company: boolean;
  /** Nothing is on file at that company (CompanyRec.empty): opening it costs nothing and takes no open of the day. */
  empty?: boolean;
  what: string;
}
/**
 * `freePlan`: the member is on Free with billing live (planKind "free"), where a company opens everything on it at once.
 * `freeMail`: whose email opens free on its own (Your first reply): never part of this, nor of its price. Nor is one in the member's own contacts.
 */
export function planOf(i: CoInfo, freePlan = false, freeMail: readonly string[] = []): Plan {
  // A company found by its exact name is named but not bought: opening it is the company purchase first, so the
  // server prices what comes with it as an opening (the trial's 0), never fact by fact.
  const found = !!i.c.found && !i.c.unlocked && !i.c.hidden && !i.locked.some((t) => t.entity === "company" && t.field === "identity");
  // A company still to buy (owner decision, Dec 16, 2026): its unlock opens everything on it, and a person's email and
  // phone come only after it, never with it. So Unlock all there is the company alone.
  const buys = freePlan && (!!i.c.hidden || found);
  const contactDetail = (t: FactRef) => t.entity === "contact" && (PAID_DETAILS as readonly string[]).includes(t.field);
  const items: FactRef[] = (found ? [{ entity: "company" as const, id: i.c.id, field: "identity" }, ...i.locked] : i.locked).filter((t) => (!buys || !contactDetail(t)) && !(t.entity === "contact" && t.field === "email" && (freeMail.includes(t.id) || !!ownEmailNow(t.id))));
  const engs = new Map(i.engs.map((e) => [e.id, e]));
  let cost = 0;
  let contacts = 0;
  let company = false;
  const price = i.c.empty ? 0 : COMPANY_PRICE;
  const pairs = new Set<string>();
  const counts = new Map<string, number>();
  for (const t of items) {
    const seat = t.entity === "engagement" && t.field === "operator" ? engs.get(t.id) : undefined;
    // The seat holder's lock stands for their role too while both are locked (one purchase, lockedInEngagement).
    const k = seat && seatBundled(seat) && seat.cells.role?.s === "locked" ? "engagement.seat" : `${t.entity}.${t.field}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
    // On Free everything at a company still to buy opens with it, for COMPANY_PRICE once.
    if (buys || (t.entity === "company" && ["identity", "website", "linkedin", "about"].includes(t.field) && (i.c.hidden || found))) {
      if (!company) cost += price;
      company = true;
      continue;
    }
    const e = t.entity === "engagement" ? engs.get(t.id) : undefined;
    if (e && OPEN_ROLE_BUNDLE.includes(t.field) && openRole(e)) {
      if (i.c.hidden || found) {
        if (!company) cost += price;
        company = true;
        continue;
      }
      if (pairs.has(e.id)) continue;
      pairs.add(e.id);
      // A member who already sees part of the open role gets the rest at no charge.
      if (!OPEN_ROLE_BUNDLE.some((f) => f !== t.field && e.cells[f]?.s === "value")) cost++;
      continue;
    }
    if (contactDetail(t)) contacts++;
    cost += contactDetail(t) ? CONTACT_PRICE : OTHER_PRICE;
  }
  const parts = [...counts].map(([k, n]) => {
    const [one, many] = NOUN[k] ?? [k.split(".")[1], `${k.split(".")[1]}s`];
    return n === 1 ? `${/^[aeiou]/i.test(one) ? "an" : "a"} ${one}` : `${n} ${many}`;
  });
  const what = parts.length ? `${listOf(parts)}.` : "";
  return { items, facts: items.length, cost, units: cost - contacts * (CONTACT_PRICE - 1), company, ...(i.c.empty ? { empty: true } : {}), what: what.charAt(0).toUpperCase() + what.slice(1) };
}

/**
 * Unlock every locked fact in the record at once: once per record, saying what it buys. From 3
 * credits up it asks first (inline on a desktop, a sheet on touch screens). Off, with the reason,
 * when the balance or today's unlock limit can't cover it.
 */
export function UnlockAll({ plan, bar }: { plan: Plan; bar?: boolean }) {
  const ui = useUi();
  const env = useEnv();
  // The new design (RN_UI3) says Open: "Open all 6".
  const say = useOpenSay();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const inSheet = env.touch;
  // Esc, Cancel and a tap beside the sheet all put focus back on the button that asked.
  const cancel = () => {
    setAsk(false);
    setTimeout(() => btnRef.current?.focus({ preventScroll: true }));
  };
  useEscape(ask && !inSheet, cancel);
  useEscape(ask && inSheet, cancel, sheetRef);
  if (!plan.items.length) return null;
  const { facts } = plan;
  const left = ui.me.unlocksLeft ?? Infinity;
  // The trial prices it as the server does (display.ts openAllCost): the company and what comes with it for 0 credits, within the day's opens.
  const trial = openAllCost(plan, ui.me);
  if (trial.blocked) return <span className="tp-unlockall tp-unlock-short tp-small muted">{TRIAL_OPENS_USED}</span>;
  const onTrial = !!ui.me.proOpens && plan.company && !plan.empty;
  // The free company of the day pays for the company: those credits aren't needed, though it still counts toward the day's unlocks.
  const cost = onTrial ? trial.cost : plan.cost - (plan.company && !plan.empty && freeCompanyNow(ui.me) ? COMPANY_PRICE : 0);
  // The trial's opens are outside the day's unlock limit; only its paid details count there.
  if (cost > ui.me.credits || (onTrial ? plan.units - (plan.cost - cost) : plan.units) > left)
    return (
      <span className="tp-unlockall tp-unlock-short tp-small muted">
        {left === 0 && ui.me.credits > 0
          ? "Unlocks again tomorrow"
          : ui.me.credits <= 0
            ? "Earn a credit to unlock"
            : cost <= ui.me.credits
              ? `Unlock all takes ${plural(cost, "credit")}. You can unlock ${left} more today.`
              : `Unlock all takes ${plural(cost, "credit")}. You have ${ui.me.credits}.`}
      </span>
    );
  const go = async () => {
    setBusy(true);
    // Asked here already (ask), or too small to ask (unlockMany asks itself when it should).
    await ui.unlockMany(plan.items, { confirmed: ask, cost });
    setBusy(false);
    setAsk(false);
  };
  const price = cost ? plural(cost, "credit") : onTrial ? "free" : "no credit";
  const question = `Spend ${price} on ${facts === 1 ? "this fact" : `these ${facts} facts`}?`;
  const after = ui.me.credits - cost;
  const button = (
    <button
      ref={btnRef}
      type="button"
      className={`btn${bar ? " tp-ua-bar" : ""}`}
      disabled={busy}
      aria-busy={busy}
      aria-expanded={needsSpendConfirm(cost) ? ask : undefined}
      aria-label={say(busy ? "Unlocking" : `Unlock all ${facts} locked facts here for ${price}`)}
      onClick={() => (needsSpendConfirm(cost) ? setAsk(true) : go())}
    >
      {busy ? (
        say("Unlocking")
      ) : bar ? (
        <span className="tp-ua-two">
          <span>{say("Unlock all")} {facts}</span>
          <span className="tp-ua-cost num" {...spendMark(cost)}>{price}</span>
        </span>
      ) : (
        <span>
          {say("Unlock all")} {facts} · <span className="num" {...spendMark(cost)}>{price}</span>
        </span>
      )}
    </button>
  );
  if (ask && inSheet)
    return (
      <span className="tp-unlockall">
        {button}
        <Sheet
          title={say(`Unlock all ${facts} here?`)}
          onClose={cancel}
          footer={
            <div className="tp-sheet-actions">
              <button type="button" className="btn btn-lg" onClick={cancel}>
                Cancel
              </button>
              <button type="button" className="btn btn-pine btn-lg tp-grow" autoFocus disabled={busy} aria-busy={busy} onClick={go}>
                {busy ? "Unlocking" : `Spend ${price}`}
              </button>
            </div>
          }
        >
          <div ref={sheetRef} className="tp-ua-sheet">
            <p className="tp-ua-q">
              {question} You&apos;ll have {plural(after, "credit")} left.
            </p>
            {plan.what && <p className="tp-ua-what">{plan.what}</p>}
          </div>
        </Sheet>
      </span>
    );
  if (ask)
    return (
      <div className="tp-ua-ask" role="group" aria-label="Unlock all">
        <p>
          <b>{question}</b> {plan.what} You&apos;ll have {plural(after, "credit")} left.
        </p>
        <span className="tp-ua-ask-acts">
          <button type="button" className="btn btn-pine" autoFocus disabled={busy} aria-busy={busy} onClick={go}>
            {busy ? "Unlocking" : `Spend ${price}`}
          </button>
          <button type="button" className="btn btn-ghost" onClick={cancel}>
            Cancel
          </button>
        </span>
      </div>
    );
  return <span className="tp-unlockall">{button}</span>;
}


/** The company facts still missing, as add pills (the record header, and the Add flow's "facts" step). */
export function MissingFacts({ i, title = true, skip = [] }: { i: CoInfo; title?: boolean; skip?: string[] }) {
  const ui = useUi();
  const env = { exempt: pickExempt(i) };
  const fields = i.c.hidden ? [] : COMPANY_FILL.filter((f) => i.c.cells[f]?.s === "empty" && !skip.includes(f));
  if (!fields.length) return null;
  const refs = fields.map((f) => ({ entity: "company" as const, id: i.c.id, field: f }));
  const pills = (
    <EnvCtx.Provider value={{ touch: false, phone: false, contact: null, company: i.c.hidden ? "this company" : i.c.name, hidden: !!i.c.hidden, exempt: env.exempt }}>
      <div className="tp-missing-row">
        {refs.map((t) => (
          <AddFact key={t.field} t={t} label={fieldDef(t.entity, t.field)!.label} />
        ))}
      </div>
    </EnvCtx.Provider>
  );
  // Without a title it sits in the drawer header, where the summary line would be.
  if (!title) return <div className="tp-dmissing">{pills}</div>;
  return (
    <section className="tp-dsec">
      <h3 className="tp-dsec-h">Still missing</h3>
      <p className="tp-dsec-note">{earnLine(ui, env, refs)}</p>
      {pills}
    </section>
  );
}



/**
 * Unlock a locked company for COMPANY_PRICE credits: everything on it but rates, emails and phones (its
 * name, website and logo, every seat fact, its open roles' postings and its people). The record's one action until it is unlocked.
 * Pine, because it spends. Short of the price it shows how to earn instead (and counts the wall).
 * The day's companies from the radar (Radar.tsx) put it on each locked row and card too.
 */
/** `short`: a narrow panel (Every way in): "Open free" in the trial, its allowance shown beside it (display.ts planStateWords). */
export function UnlockCompany({ id, rate, roles, bar, short }: { id: string; rate: boolean; roles: boolean; bar?: boolean; short?: boolean }) {
  const ui = useUi();
  const pine = usePine();
  const ref = useRef<HTMLButtonElement>(null);
  const [zero, setZero] = useState(false);
  const busy = ui.busy.has(cellKey(id, "identity"));
  // The free company of the day (any plan): no credits needed while it is left and the day's limit has room.
  const bare = { empty: !!ui.nothingAt?.(id) };
  const free = freeCompanyNow(ui.me, bare);
  // The trial's companies for today are used: it opens tomorrow (the trial never pays credits for a company).
  const trialUsed = proOpensUsed(ui.me, bare);
  const broke = !free && !trialUsed && ui.me.credits < COMPANY_PRICE;
  // Today's unlocks are used up (a company counts as COMPANY_PRICE of them, the free one too): the button says when, and spends nothing.
  const later = companyLater(ui.me, bare) || trialUsed;
  const label = bare.empty ? OPEN_EMPTY : free ? (short && ui.me.proOpens ? OPEN_FREE_SHORT : unlockFreeWords(ui.me)) : UNLOCK_COMPANY;
  // What it opens, in a few words. On Free: everything on the company but rates, emails and phones (owner decision, Dec 16, 2026).
  const included = bare.empty ? NOTHING_HERE.replace(/\.$/, "") : planKind(ui.me) === "free" ? COMPANY_INCLUDES : !roles ? "Name, website and logo" : ui.noPostingAt?.(id) ? "Its open roles included" : rate ? "Job posting and rate included" : "Job posting included";
  // Short of the price: "Get 3 credits" opens the ways to get them (earn one, the top-up, Pro).
  const say = useOpenSay();
  // Free, at a locked company that fits their ideal client: the two choices side by side (LockedPair.tsx), the zero-credit case included.
  if (lockedPairOn(ui.me, !!ui.fitsLocked?.(id))) return <LockedPair id={id} />;
  const text = say(busy ? "Unlocking" : trialUsed ? CAPPED_SHORT : later ? "Unlocks again tomorrow" : broke ? GET_COMPANY_CREDITS : label);
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={`btn ${pine}${bar ? " tp-uc-bar" : ""}`}
        disabled={busy || later}
        aria-busy={busy}
        aria-label={busy || later || broke ? text : say(`${bare.empty ? OPEN_EMPTY : free ? `Unlock company free. ${unlockFreeWords(ui.me)}` : UNLOCK_ROLE_SAY}. ${included}.`)}
        onClick={() => {
          if (free || ui.me.credits >= COMPANY_PRICE) return ui.unlock({ entity: "company", id, field: "identity" }, { onWall: () => setZero(true) });
          sendSignal("wall", "identity");
          setZero(true);
        }}
      >
        {bar && !busy && !later && !broke ? (
          // A phone's sticky bar: the price on one line, what comes with it on a small second line.
          <span className="tp-ua-two">
            <span>{say(free ? unlockFreeWords(ui.me, bare) : UNLOCK_ROLE_SHORT)}</span>
            <span className="tp-ua-cost">{included}</span>
          </span>
        ) : (
          text
        )}
      </button>
      {/* The trial's companies for today are used: it says so, and nothing is spent. */}
      {!busy && trialUsed && <span className="tp-uc-fair tp-small muted">{TRIAL_OPENS_USED}</span>}
      {zero && ui.me.credits < COMPANY_PRICE && ref.current && <ZeroCredits anchor={ref.current} id={id} need={COMPANY_PRICE} onClose={() => setZero(false)} />}
    </>
  );
}
