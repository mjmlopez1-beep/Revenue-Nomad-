"use client";

/**
 * App-wide context for the Merlin app and the fact cell: one component that renders
 * any fact in its three states (value, locked, empty) plus "Under review", the inline editor
 * that opens from an empty cell, and the overlays they open (popovers, menus, phone sheets).
 *
 * Type: values are set in the text face. Numbers, dates, money and phone numbers get tabular
 * figures (.num). Links and email addresses (.raw) read in the same face.
 *
 * Overlays (Anchored, Sheet): each one takes focus when it opens, keeps Tab inside while it is
 * up (a menu closes on Tab instead), closes on Escape when it is the top one, and gives focus
 * back to the control that opened it. The landing page's sign-in dialog is the pattern.
 */
import { confirmHelp, confirmPrice, verifiedWords } from "@/lib/confirmWords";
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { Action, Cell, Me } from "@/lib/tableTypes";
import { COMPANY_PRICE, COMPANY_PRICE_SAY, INVITE_EARN, RATES_PRO, RATES_PRO_SAY, RN_INDUSTRIES, cleanValue, seatNameWho, fieldDef, picksJoin, picksOf, type FieldDef } from "@/lib/tableFields";
import { industryOf } from "@/lib/industryMap";
import { IconCheck, IconLock, IconSearch, IconX, TOAST_KEEP_ON_LEAVE_MS, ToastClose, fmtValue, hrefFor, monoTint, initials, onToastsLeave, type Act } from "../ui/shared";
import { HELD_WORDS, cellKey, type FactRef } from "./model";
import { benchRead } from "@/lib/rates";
import { lockSource } from "@/lib/provenance";
import { atTime, fieldText, plural, type Layout } from "./hooks";
import { owedLine } from "./ledger";
import { MonthYear } from "./MonthYear";
import { ProOffer, sendSignal, type ProWhere } from "./ProOffer";
import { CreditsWall, GetCredits, UpgradeNote, openPlans } from "./Billing";
import { useFreeEmail } from "./ui3/homeDayStore";
import { useOwnEmail } from "./network/usePaths";
import { CAPPED_PRO, CAPPED_SHORT, FREE_SAY, PRICE_SAY, CONTACT_PRICE, earnsOf, isContactDetail, priceOf, YOURS_FREE } from "@/lib/priceWords";
import { InvitePanel } from "./Invite";
import { SEAT_YIELD, tappedWhat, wallBack } from "./earnBack";
import { companyLater, freeCompanyNow, marksConfirmed, proOpensUsed, unlockFreeWords } from "./display";
import { useOpenSay } from "./ui3/head";
import type { AddWho } from "./ui3/addConfirmModel";
import { spendMark } from "./ui3/personModel";
import { CreditButton } from "./CreditButton";
import { HowThis } from "./HowThis";

/** "company": a search found nothing, so the form opens on adding that company, its name or website filled in. */
export type AddMode = "engagement" | "person" | "facts" | "company";
export interface AddOpts {
  companyId?: string;
  mode?: AddMode;
  query?: string;
  engagementId?: string;
  /** A seat the member held: the new engagement is linked to them as seat holder. */
  mine?: boolean;
  /** The seat form's answers to start from (Add it as your seat, from a won deal: lib/pipeline.ts wonSeatFields). */
  seat?: Record<string, string>;
  /** The won deal (pipeline entry id) the seat comes from: the new seat is confirmed by it. */
  won?: string;
  /** Someone the member already sees ("Add them"): the confirm sheet, prefilled (ui3/AddConfirm.tsx), instead of the blank form. */
  who?: AddWho;
}

/** A page that replaces the table. */
export type AppPage = "rates" | "credits" | "seats" | "metrics" | "messages" | "partners" | "network" | "fractionals" | "peers" | "referrals" | "integrations" | "notifications" | "pipeline" | "proposals" | "getin";

export interface Ui {
  me: Me;
  act: Act;
  layout: Layout;
  /** A person's first name by their id, once the member can see it; null until then. */
  firstNameOf?: (id: string) => string | null;
  /**
   * Per-cell flags, read at render time from the store below (cellFlags). They are not part of
   * the context's identity: a cell that shows one reads it with useCellFlags, so an unlock
   * re-renders that cell, not every cell on the screen.
   */
  readonly busy: Set<string>;
  readonly flash: Set<string>;
  readonly pulse: string | null;
  /**
   * `onWall` runs instead of an error toast when the server answers that the member is out of
   * credits. `from: "crystal"`: a company opened from Crystal Ball or the Today card (Me.crystal);
   * the server checks it is in their Crystal Ball. Resolves true when it worked.
   */
  /** `asked`: the caller already asked before the spend (askSpend), so it isn't asked twice. `empty`: nothing is on file there (a company the page's own table doesn't hold). */
  unlock: (t: FactRef, opts?: { onWall?: () => void; from?: "crystal"; asked?: boolean; quiet?: boolean; empty?: boolean; /** Home's plan opens it for its note: open already (another tab) is open. */ plan?: true }) => Promise<boolean> | void;
  /** `confirmed`: the caller already asked the member (Unlock all's own question). `cost`: what the caller says it costs. */
  unlockMany: (items: FactRef[], opts?: { confirmed?: boolean; cost?: number }) => Promise<boolean>;
  /** Open the fact editor on an element. With `initial`, it edits the member's own value. */
  edit: (el: HTMLElement, t: FactRef, initial?: string) => void;
  /** `memberId` (seat holder only) links the seat to a member picked in SeatHolderInput. */
  fill: (t: FactRef, value: string, memberId?: string | null) => Promise<boolean>;
  openCompany: (id: string, focus?: string) => void;
  openAdd: (o?: AddOpts) => void;
  /** The record belongs to a company hidden until the member unlocks it (no adding there). */
  isHidden: (id: string) => boolean;
  /** A company still locked to the member that fits their ideal client (app/post/model.ts fitsIcp): on Free its unlock offers Pro beside the credits (LockedPair.tsx). */
  fitsLocked?: (id: string) => boolean;
  /** They came for this locked company from Free's Slack post (lib/radar/one.ts); `since`: the day it was posted, once that is old news. */
  fromOne?: { id: string; since: string | null } | null;
  /** A locked company with nothing on file (CompanyRec.empty): it opens for 0 credits on every plan, outside the day's opens and unlocks, up to EMPTY_OPENS_DAILY a day. */
  nothingAt?: (id: string) => boolean;
  /** Every open role at the company has no link to show (lib/noLink.ts): its unlock never promises a job posting. */
  noPostingAt?: (id: string) => boolean;
  /** The member holds this seat (EngagementRec.yours): only its holder adds facts about a seat. */
  holdsSeat: (engagementId: string) => boolean;
  /** Up to 3 empty facts at the company that owns this record (a company, engagement or person id). */
  addable: (id: string) => FactRef[];
  /** Which of these company facts are still empty at a company the member can see (the quick picks about a client ask only those). */
  emptyAt?: (companyId: string, fields: readonly string[]) => string[];
  /**
   * The member's own seats: how many, the facts still missing on them that earn a credit now, and
   * (held) those at a company they added, which earn once a member confirms it (EngagementRec.pending).
   */
  seats: { n: number; missing: number; held?: number };
  /** Show the member a missing fact at a company already open to them, which earns now. Left out when there is none. */
  earnKnown?: () => void;
  /** Open the Your seats page, at one seat when given. */
  openSeats: (engagementId?: string) => void;
  /** Open a page in place of the table (Rate benchmarks from a rate, say). Closes the record. */
  openPage: (p: AppPage) => void;
  /** View.contact: where members write for help (support) and for an intro to a seat holder (intro). */
  contact: { support: string | null; intro: string | null } | null;
  /** Share or copy the member's invite link (the zero-credits sheet offers it). */
  invite?: () => void;
}

/**
 * One filled button a view: in a list of cards that each have a primary button (Home's moves,
 * Crystal Ball's rows, Peers), the first stays pine and the rest are outline. A list item past the
 * first sets this; the buttons inside read their tone with usePine.
 */
export const SecondaryCtx = createContext(false);
/** "btn-pine", or "btn-outline" inside a list item past the first (SecondaryCtx). */
export function usePine(): "btn-pine" | "btn-outline" {
  return useContext(SecondaryCtx) ? "btn-outline" : "btn-pine";
}

/** Said on an empty seat fact to anyone but the seat holder. */
export const SEAT_HOLDER_ONLY = "Only the person who held this seat can add it.";

export const UiCtx = createContext<Ui | null>(null);
export function useUi(): Ui {
  const u = useContext(UiCtx);
  if (!u) throw new Error("UiCtx missing");
  return u;
}
/** The same, or null outside the app (a sheet that also renders on its own). */
export const useUiMaybe = (): Ui | null => useContext(UiCtx);
/**
 * The Ui for what renders inside every row and cell. Its `me` is the member as of the last change
 * a cell can show (any credits left, unlocks left today, earning open, the pick-list limit): the
 * balance going from 25 to 24 does not re-render the table. Read the balance itself with useUi.
 */
export const CellUiCtx = createContext<Ui | null>(null);
export function useCellUi(): Ui {
  const u = useContext(CellUiCtx);
  if (!u) throw new Error("CellUiCtx missing");
  return u;
}

/* ---------- per-cell flags: unlocking, just unlocked, pointed at ---------- */

type Flags = { busy: Set<string>; flash: Set<string>; pulse: string | null };
let flagsNow: Flags = { busy: new Set(), flash: new Set(), pulse: null };
const flagSubs = new Set<() => void>();
/**
 * Which cells are unlocking (busy), just showed their value (flash) and are pointed at by Get
 * started (pulse). Kept outside React state so the Ui context keeps its identity when they change.
 */
export const cellFlags = {
  get: (): Flags => flagsNow,
  set(change: Partial<Flags> | ((f: Flags) => Partial<Flags>)) {
    flagsNow = { ...flagsNow, ...(typeof change === "function" ? change(flagsNow) : change) };
    flagSubs.forEach((f) => f());
  },
  subscribe(f: () => void) {
    flagSubs.add(f);
    return () => {
      flagSubs.delete(f);
    };
  },
};
/** One cell's flags. Only the cells whose flags changed render again. */
export function useCellFlags(k: string): { busy: boolean; flash: boolean; pulse: boolean } {
  const s = useSyncExternalStore(
    cellFlags.subscribe,
    () => `${flagsNow.busy.has(k) ? 1 : 0}${flagsNow.flash.has(k) ? 1 : 0}${flagsNow.pulse === k ? 1 : 0}`,
    () => "000",
  );
  return { busy: s[0] === "1", flash: s[1] === "1", pulse: s[2] === "1" };
}
/** Every flag, for the app shell: it renders again when any flag changes (so the record does too). */
export function useAllFlags(): Flags {
  return useSyncExternalStore(cellFlags.subscribe, cellFlags.get, cellFlags.get);
}

/* ---------- values ---------- */

export function FactValue({ t, v }: { t: FactRef; v: string }) {
  const href = hrefFor(t.entity, t.field, v);
  const text = fmtValue(t.entity, t.field, v);
  if (href) {
    const shown = text.replace(/^https?:\/\//, "").replace(/^www\./, "");
    // A web address stays on one line and ends in an ellipsis; the whole of it is in the tooltip.
    const url = fieldDef(t.entity, t.field)?.kind === "url";
    return (
      <a
        className={`tp-link${url ? " tp-link-1" : ""}`}
        href={href}
        title={url ? shown : undefined}
        target={href.startsWith("http") ? "_blank" : undefined}
        rel="noreferrer"
        onClick={(e) => e.stopPropagation()}
      >
        {shown}
      </a>
    );
  }
  // The column header or the row label already says "a week".
  if (t.entity === "engagement" && t.field === "hours") return <>{v}</>;
  return <>{text}</>;
}

/** Links and email addresses are data you copy (.raw: they wrap anywhere). The same text face as everything else. */
const RAW_KINDS = ["url", "email"];
export const isRawField = (t: FactRef) => RAW_KINDS.includes(fieldDef(t.entity, t.field)?.kind ?? "");
/** Numbers, dates, money and phone numbers: the text face with tabular figures (class `num`). */
const NUM_KINDS = ["number", "month", "monthOrOngoing", "phone"];
const NUM_FIELDS = ["employees", "revenue", "rate", "hours"];
export const isNumField = (t: FactRef) => NUM_KINDS.includes(fieldDef(t.entity, t.field)?.kind ?? "") || NUM_FIELDS.includes(t.field);

/** A field inside a sentence, the way the server's messages name it: "the role", "a person's email". */
export const sayField = (f: FieldDef) => f.say ?? `the ${fieldText(f.label)}`;

/** What a fact is, for a button's name and tooltip: "the role", "this company". */
const factWhat = (t: FactRef) => {
  if (t.field === "identity") return "this company";
  const f = fieldDef(t.entity, t.field);
  return f ? sayField(f) : "this";
};

/** Where a fact nobody added by hand came from (Cell.from), when no member has confirmed it yet. */
export const FROM_SAY: Record<string, string> = { records: "From Merlin's own research", posting: "From the job posting", website: "From the company website" };

/**
 * Company pick lists that earn a credit for only 5 answers a day (Me.sellEarnLeft): industry,
 * size, revenue and the four under How they sell.
 */
const PICK_LIMITED = ["sellsTo", "customerSize", "industry", "employees", "revenue", "businessModel", "motion", "dealSize", "salesCycle", "ownership"];
const pickLimited = (t: FactRef) => t.entity === "company" && PICK_LIMITED.includes(t.field);

/** Whether adding this fact earns a credit right now, as far as the screen can tell. */
export function earnsNow(me: Me, t: FactRef): boolean {
  if (earnNote(me).capped) return false;
  return !(pickLimited(t) && me.sellEarnLeft === 0);
}

/** What adding this fact earns right now: an email or phone CONTACT_EARN, any other 1, and never more than is left of today's cap. */
export const addEarns = (me: Me, t: { field: string }) => Math.max(0, Math.min(earnsOf(t.field), me.earnCap - me.earned24h));

/** The "+ Add" button on an empty fact. Its name says what it adds and that it earns. */
export function AddBtn({ label, what, earn, onAdd, ...mark }: { label: string; what: string; earn: number; onAdd: () => void; "data-who-leads"?: boolean }) {
  return (
    <button type="button" className="add" {...mark} aria-label={`Add ${what}${earn ? `, earns ${plural(earn, "credit")}` : ""}`} onClick={(e) => (e.stopPropagation(), onAdd())}>
      + {label}
      <Plus n={earn} />
    </button>
  );
}
/** What an add button pays, beside its words. Nothing earned, nothing shown. */
export const Plus = ({ n }: { n: number | null | undefined }) =>
  n ? (
    <span className="plus1" aria-hidden>
      +{n}
    </span>
  ) : null;

/** An add pill that opens the fact editor on itself. `onPick` runs first (e.g. to close the popover it sits in). */
export function EditPill({ fact, label, onPick }: { fact: FactRef; label?: string; onPick?: () => void }) {
  const ui = useCellUi();
  const ref = useRef<HTMLSpanElement>(null);
  const f = fieldDef(fact.entity, fact.field);
  const { pulse } = useCellFlags(cellKey(fact.id, fact.field));
  return (
    <span ref={ref} data-cell={cellKey(fact.id, fact.field)} className={pulse ? "tp-pulse" : undefined}>
      <AddBtn
        label={label ?? (f ? shortLabel(f) : fact.field)}
        what={factWhat(fact)}
        earn={earnsNow(ui.me, fact) ? addEarns(ui.me, fact) : 0}
        onAdd={() => {
          if (!ref.current) return;
          onPick?.();
          ui.edit(ref.current, fact);
        }}
      />
    </span>
  );
}

/** "Your seat": the member is the linked seat holder. Opens that seat on the Your seats page. */
export function YourSeat({ id }: { id: string }) {
  const ui = useCellUi();
  return (
    <button type="button" className="chip ys-yours" title="This seat is yours. Open it to fill in what's missing." onClick={(e) => (e.stopPropagation(), ui.openSeats(id))}>
      Your seat
    </button>
  );
}

/** Whether the Pro waitlist offer shows anywhere in the app. Off: the owner decided not to call out Pro yet. */
const PRO_SHOWN = false;

/**
 * The Pro waitlist offer, wired to the signed-in member. While billing is live (Me.plan) the places
 * that had it show billing instead: out of credits, the top-up and Pro; Your credits, the top-up on
 * Free and Pro's monthly credits on the trial. The waitlist never shows then.
 */
export function Pro({ where, variant }: { where: ProWhere; variant?: "card" | "line" }) {
  const ui = useUi();
  const plan = ui.me.plan;
  if (plan) {
    if (where === "zero_credits") return <CreditsWall plan={plan} />;
    // The trial has no monthly credits: those come with each paid month of Pro, so its tag is plain "Pro".
    if (where === "my_credits" && plan.name === "trial")
      return <UpgradeNote from="credits" inTrial={false} trial={`Pro adds ${plan.prices.proCredits} credits each paid month, on top of what you earn. They start with your first paid month.`} />;
    if (where === "my_credits" && plan.topup)
      return (
        <UpgradeNote from="credits">
          {plan.prices.topupCredits} more credits are ${plan.prices.topup}, once, on any plan.
        </UpgradeNote>
      );
    return null;
  }
  // The owner asked not to call out Pro in the product for now. Flip PRO_SHOWN to bring it back.
  if (!PRO_SHOWN) return null;
  return (
    <ProOffer
      where={where}
      variant={variant}
      listed={!!ui.me.proInterest}
      onAsk={async (w) => (await ui.act({ type: "signal", name: "pro_interest", where: w }, { quiet: true })).ok}
    />
  );
}

/** "You owe 2 credits. …" when a removed fact left the balance below zero (Me.owed). The same words as Your credits (ledger.ts owedLine). */
export const owedText = (owed: number) => owedLine(owed) ?? "";

/**
 * Shown instead of spending at 0 credits (the server's "You're out of credits" refusal, never
 * the first-day unlock limit). Its title names what the member tapped and its price ("Tom's email needs 3 credits"), one line says
 * what they have and what is missing, then the buttons. The quickest way to earn, behind "How this works": their own seats when something is missing there, else finding a seat they
 * held (the search on Your seats, up to ~12 credits a seat), then an invite with its message
 * ready to send, then facts on this company if they know it. Your seats offers the way back to
 * this fact once they have a credit (wallBack). A popover on desktop, a sheet on phones.
 */
/** `need`: what the lock costs (a company is COMPANY_PRICE), so 1 credit short of a company reads as such, not as out of credits. */
export function ZeroCredits({ anchor, id, onClose, need = 1 }: { anchor: HTMLElement; id: string; onClose: () => void; need?: number }) {
  const ui = useUi();
  const earn = earnNote(ui.me);
  const facts = earn.capped ? [] : ui.addable(id);
  const one = ui.seats.n === 1;
  const owed = ui.me.owed ?? 0;
  const phone = ui.layout === "phone";
  const short = Math.max(1, need - Math.max(0, ui.me.credits) + owed);
  const [inviting, setInviting] = useState(false);
  // The lock that was tapped is its cell (a record's "Unlock company" button has none: the company).
  const [key] = useState(() => anchor.closest("[data-cell]")?.getAttribute("data-cell") ?? null);
  // Named: "Tom's email needs 3 credits". The company, or a fact with no short name, says so.
  const what = tappedWhat(key);
  const who = ui.firstNameOf?.(id);
  const subject = /^their /.test(what) && who ? what.replace(/^their/, `${who}'s`) : /^(their|this) \S+( \S+)?$/.test(what) ? what : "this fact";
  const title = `${subject[0].toUpperCase()}${subject.slice(1)} needs ${plural(need, "credit")}`;
  const toSeats = (search: boolean) => () => {
    wallBack.set({ id, key, search });
    onClose();
    ui.openSeats();
  };
  /*
   * The ways to earn, in order: the member's own seats (fill in what is missing), else the search
   * for a seat they held, then an invite. Pro comes last. Today's earning cap leaves only the
   * invite, whose bonus waits until tomorrow if it has to.
   */
  const ways: { label: string; go: () => void }[] = [];
  // A fact that earns now: on their seats (never one held for a company they added), else at a company already open to them.
  const known = ui.seats.missing > 0 ? null : ui.earnKnown;
  if (!earn.capped)
    ways.push(
      ui.seats.missing > 0
        ? { label: `Fill in your ${one ? "seat" : "seats"}`, go: toSeats(false) }
        : known
          ? { label: "Add a fact at a company you opened", go: () => (onClose(), known()) }
          : { label: ui.seats.n > 0 ? "Find another seat you held" : "Find a seat you held", go: toSeats(true) },
    );
  const held = (ui.seats.held ?? 0) > 0 ? ` ${HELD_WORDS}` : "";
  ways.push({ label: `Invite a fractional. ${INVITE_EARN}`, go: () => setInviting(true) });
  const have = owed > 0 ? `You owe ${owed}.` : `You have ${Math.max(0, ui.me.credits)}.`;
  const line = earn.capped ? `${have} You can earn again ${atTime(ui.me.earnResetsAt)}.` : `${have} Earn ${short} more to unlock it.`;
  // How to earn them, behind "How this works" (short cards: a title, one line, the buttons).
  const how = earn.capped
    ? `You've earned today's ${ui.me.earnCap} credits.`
    : ui.seats.missing > 0
      ? `${plural(ui.seats.missing, "thing is", "things are")} still missing on your ${one ? "seat" : "seats"}, and each one you add earns credits.${held}`
      : known
        ? `Add a missing fact at a company you've opened. Each one earns credits now.${held}`
        : `Find ${ui.seats.n > 0 ? "another seat" : "a seat"} you held and claim it. Each answer you add there earns credits, ${SEAT_YIELD}.${held}`;
  const pills = facts.length > 0 && !inviting && (
    <>
      <p className="tp-small muted">If you know this company, add one of these.</p>
      <div className="tp-zero-pills">
        {facts.map((x) => (
          // Phones edit in a bottom sheet, which would sit under this one: close it first.
          <EditPill key={cellKey(x.id, x.field)} fact={x} onPick={phone ? onClose : undefined} />
        ))}
      </div>
    </>
  );
  const body = (
    <>
      <p className="tp-zero-t">{line}</p>
      {inviting ? (
        <>
          <InvitePanel fn={ui.me.function} code={ui.me.inviteCode} />
          <button type="button" className="tp-flink tp-zero-back" onClick={() => setInviting(false)}>
            Other ways to earn
          </button>
        </>
      ) : (
        <>
          {/* Three ways to get them, in one line: earn one (the member's seats, or the search for one), the top-up, Pro. */}
          <GetCredits plan={ui.me.plan} onEarn={earn.capped ? undefined : ways[0].go} className="tp-zero-ways" />
          <button type="button" className="tp-flink tp-zero-back" onClick={() => setInviting(true)}>
            {ways[ways.length - 1].label}
          </button>
        </>
      )}
      {pills}
      <HowThis>
        <p>{how}</p>
        {owed > 0 && <p>{owedText(owed)}</p>}
      </HowThis>
    </>
  );
  if (phone)
    return (
      <Sheet title={title} onClose={onClose} className="tp-zero-sheet">
        <div className="tp-zero">{body}</div>
      </Sheet>
    );
  return (
    <Anchored anchor={anchor} onClose={onClose} width={inviting ? 360 : 320} className="tp-zero" label={title}>
      <p className="tp-zero-h">{title}</p>
      {body}
    </Anchored>
  );
}

/**
 * A locked fact. It never shows the value. At rest: a small lock and a masked bar. On hover
 * and focus (always, on touch screens): "Unlock · 1 credit". One click or tap spends the credit.
 * `what` names the fact for the tooltip and screen readers ("the role", "this company"). `noun`
 * is added to the label where one lock stands for more ("Unlock company"). At the day's unlock
 * limit (Me.unlocksLeft 0, credits left) it reads "Unlocks again tomorrow".
 */
/** What a lock costs: a company is COMPANY_PRICE, an email or phone CONTACT_PRICE, any other fact 1 credit. */
export const lockCost = (t: { field: string }) => priceOf(t.field);
/** A lock's price: "1 credit", "2 credits", and the free company of the day "free · 1 left today". */
const creditsSay = (n: number) => (n === 0 ? "free · 1 left today" : n === 1 ? "1 credit" : `${n} credits`);
/** Short of a lock's price: "Get 1 credit", "Get 2 credits". It opens the three ways to get them (GetCredits). */
export const getCreditsWords = (n: number) => `Get ${Math.max(1, n)} credit${Math.max(1, n) === 1 ? "" : "s"}`;
/** The record's Unlock company, short of its price. */
export const GET_COMPANY_CREDITS = getCreditsWords(COMPANY_PRICE);

function Lock({
  onUnlock,
  ver,
  what,
  noun,
  busy,
  later,
  broke,
  cost = 1,
  freeWords,
  capped,
  source,
}: {
  onUnlock: () => void;
  ver: number;
  from?: string;
  what: string;
  noun?: string;
  busy?: boolean;
  later?: boolean;
  broke?: boolean;
  cost?: number;
  /** A free open's price words ("free · 14 left today"), when it isn't the free company of the day. */
  freeWords?: string;
  /** The trial's companies for today are used (price.ts): no price, the day it opens again. */
  capped?: boolean;
  /** The hidden fact's source and month (lib/provenance.ts lockSource), for its name and tooltip. */
  source?: string;
}) {
  // Short of the price: "Get 2 credits" opens the ways to get them (earn one, the top-up, Pro).
  const earn = getCreditsWords(cost);
  const price = cost === 0 && freeWords ? freeWords : creditsSay(cost);
  const say = capped ? PRICE_SAY.capped.replace(/\.$/, "") : later ? "You've used today's opens. Opens again tomorrow" : broke ? `${earn} to see ${what}` : cost === 0 ? `Open ${what} free. ${price}` : `Open ${what} for ${price}`;
  // Where it came from and how old it is (lib/provenance.ts): "From a fellow fractional, Mar 2026", never who. A company's own lock has no source.
  const src = source ? ` ${source}.` : "";
  const more = (ver > 0 ? ` Confirmed by ${plural(ver, "member")}.` : "") + src;
  return (
    <button type="button" className={`lock${busy ? " busy" : ""}${later || capped ? " later" : ""}${broke ? " broke" : ""}`} title={`${say}.${more}`} aria-label={busy ? "Unlocking" : `${say}.${src}`} disabled={busy} onClick={(e) => (e.stopPropagation(), onUnlock())}>
      {capped ? (
        <>
          <span className="lock-rest" aria-hidden>
            <IconLock />
            <span className="lock-price">{CAPPED_SHORT}</span>
          </span>
          <span className="lock-cta" aria-hidden>
            <IconLock />
            <span>{CAPPED_SHORT}</span>
          </span>
        </>
      ) : (
        <>
      {/* At rest the price shows too (never on hover alone), so a click never spends by surprise. */}
      <span className="lock-rest" aria-hidden>
        <IconLock />
        {later ? <span className="lock-mask" /> : <span className="lock-price" {...(broke ? {} : spendMark(cost))}>{broke ? earn : cost === 0 ? "Free" : creditsSay(cost)}</span>}
      </span>
      <span className="lock-cta" aria-hidden>
        <IconLock />
        {later ? (
          <span>Opens again tomorrow</span>
        ) : broke && !busy ? (
          <span>{earn}</span>
        ) : (
          <>
            <span>
              <span className="lock-word">{busy ? "Opening" : "Open"}</span>
              {!busy && noun && <span className="lock-noun"> {noun}</span>}
            </span>
            {!busy && (
              <span className="lock-cost">
                <span className="lock-dot">· </span>
                <span {...spendMark(cost)}>{price}</span>
              </span>
            )}
          </>
        )}
      </span>
        </>
      )}
    </button>
  );
}

/** "Added by Merlin", "Added by a fractional": where a locked email or phone came from, small under its row's label, short enough for one line beside the button (its tooltip has the month). Null for anything else. */
export const contactSource = (t: { entity: string; field: string }, cell: Cell | undefined): string | null =>
  cell?.s === "locked" && t.entity === "contact" && isContactDetail(t.field) ? (!cell.from ? "Added by a fractional" : cell.from === "pattern" ? lockSource(cell) : "Added by Merlin") : null;

/** An address from the member's own contacts, wherever an email shows: theirs, and free (never a price, never an unlock). */
export function YourEmail({ v }: { v: string }) {
  return (
    <span className="cu-yours" data-yours-email>
      <span className="ppl-own" title={v}>{v}</span>
      <span className="cu-src">{YOURS_FREE}</span>
    </span>
  );
}

/**
 * The one button for a locked email or phone, everywhere one is (owner, Dec 23, 2026): the list card, People, the company page, the
 * person bubble, the note and the tables. The same component as People's "Add a person" (CreditButton): a "3 credits" pill, then
 * "Unlock", or "Unlock email" where no label beside it says which. With too few credits it looks the same, and the tap says so and
 * opens the ways to get more. Merlin asks before it spends.
 */
export function ContactUnlock({
  id,
  field,
  who,
  named,
  at,
  cell,
  boxRef,
  onTap,
}: {
  id: string;
  field: "email" | "phone";
  /** Their first name, for the button's spoken name. */
  who?: string | null;
  /** Nothing beside it says "Email" or "Phone": the button does ("Unlock email"). */
  named?: boolean;
  /** The company, where the row does not say it. */
  at?: string;
  cell?: Cell;
  boxRef?: RefObject<HTMLSpanElement | null>;
  onTap?: () => void;
}) {
  // In a row or cell its own Ui; the note and the ways in can render outside one.
  const cellUi = useContext(CellUiCtx);
  const full = useUiMaybe();
  const ui = (cellUi ?? full)!;
  const own = useRef<HTMLSpanElement>(null);
  const ref = boxRef ?? own;
  const [zero, setZero] = useState(false);
  const k = cellKey(id, field);
  const flags = useCellFlags(k);
  const credits = ui.me.credits;
  // Enough credits came in while the ways to get them were open: they close.
  useEffect(() => {
    if (credits >= CONTACT_PRICE) setZero(false);
  }, [credits]);
  // In the member's own contacts already: it shows as theirs, with nothing to unlock.
  const yours = useOwnEmail(field === "email" ? id : null);
  // Your first reply: this one email opens free (the server decides, and says so in the day).
  const free = useFreeEmail(field === "email" ? id : null);
  const broke = !free && credits < CONTACT_PRICE;
  const later = !free && !broke && ui.me.unlocksLeft === 0;
  const price = free ? FREE_SAY : plural(CONTACT_PRICE, "credit");
  const first = who || ui.firstNameOf?.(id);
  const what = first ? `${first}'s ${field}` : `this ${field}${at ? ` at ${at}` : ""}`;
  const source = cell?.s === "locked" ? lockSource(cell) : "";
  const say = later ? "You've used today's opens. Opens again tomorrow" : `Unlock ${what} for ${price}`;
  const word = `Unlock ${field}${free ? " · free" : ""}`;
  // Free: no pill, because no credits are spent.
  if (yours) return <YourEmail v={yours} />;
  const freeLook: { cost?: null; "data-free"?: string } = free ? { cost: null, "data-free": "" } : {};
  return (
    <span className="tp-cell cu" data-cell={k} ref={ref}>
      <CreditButton
        cost={later ? null : CONTACT_PRICE}
        {...freeLook}
        className="cu-btn"
        data-contact-unlock={field}
        disabled={flags.busy}
        aria-busy={flags.busy}
        aria-label={flags.busy ? word : say}
        title={`${say}.${source ? ` ${source}.` : ""}`}
        onClick={(e) => {
          e.stopPropagation();
          onTap?.();
          if (!broke) return void ui.unlock({ entity: "contact", id, field }, { onWall: () => setZero(true) });
          sendSignal("wall", field);
          setZero(true);
        }}
      >
        {flags.busy ? "Unlocking" : later ? "Opens tomorrow" : named || free ? word : "Unlock"}
      </CreditButton>
      {zero && ref.current && <ZeroCredits anchor={ref.current} id={id} need={CONTACT_PRICE} onClose={() => setZero(false)} />}
    </span>
  );
}

/**
 * A lock that waits for another purchase: "Opens after the name" (a person's LinkedIn, email and
 * phone) or "Opens after the company" (the people and seat holders of a locked company). Quiet,
 * never a button: nothing here spends a credit. `tip` says what to unlock first.
 */
export function QuietLock({ words, tip }: { words: string; tip: string }) {
  return (
    <span className="tp-cell tp-lockwait tp-waits" title={tip}>
      <IconLock />
      <span className="tp-lockwait-t">{words}</span>
      <span className="sr-only">{tip.slice(words.length)}</span>
    </span>
  );
}

/**
 * The fact just saved from the editor, so its cell takes focus when it turns into the value (the
 * add button that had focus is gone by then). `box` is the record it was saved in, if any, so a
 * cell for the same fact in the table behind the record does not take it.
 */
let focusNext: { k: string; box: Element | null; until: number } | null = null;

/**
 * A fact in one of its states. value: plain text (tabular figures for numbers and dates, the
 * same face for links). locked: quiet at rest, "Unlock · 1 credit" on hover, one click. empty: "+ Add +1",
 * opens the inline editor. reported: "Under review".
 * After an unlock or a save, keyboard focus lands on the value it revealed (tabIndex -1).
 */
/**
 * `at`: the company's name, for the lock's and the add button's names where the row does not say it (phone cards).
 * `noun`: where one lock opens more than this fact, what it opens ("name and title", see personNoun;
 * "who held it", see seatNoun). `what`: the lock's tooltip and screen-reader name for what it opens,
 * where that is more than this fact ("who held this seat and their role", see seatWhat).
 */
export function FactCell({
  t,
  cell,
  render,
  addLabel = "Add",
  at,
  noun,
  what: whatOverride,
}: {
  t: FactRef;
  cell: Cell | undefined;
  render?: (v: string) => ReactNode;
  addLabel?: string;
  at?: string;
  noun?: string;
  what?: string;
}) {
  const ui = useCellUi();
  const ref = useRef<HTMLSpanElement>(null);
  const refocus = useRef(false);
  const [zero, setZero] = useState(false);
  const credits = ui.me.credits;
  // A credit earned while the zero-credits popover is up (from one of its pills) closes it. The
  // balance on screen can be behind the server's (the popover also opens on the server's refusal).
  const lastCredits = useRef(credits);
  useEffect(() => {
    if (zero && credits > lastCredits.current) setZero(false);
    lastCredits.current = credits;
  }, [zero, credits]);
  const state = cell?.s;
  const k0 = cellKey(t.id, t.field);
  const flags = useCellFlags(k0);
  useEffect(() => {
    if (state !== "value") return;
    const saved = focusNext && focusNext.k === k0 && Date.now() < focusNext.until && (!focusNext.box || focusNext.box.contains(ref.current));
    if (!refocus.current && !saved) return;
    refocus.current = false;
    if (saved) focusNext = null;
    ref.current?.focus({ preventScroll: true });
  }, [state, k0]);
  if (!cell) return null;
  const k = k0;
  const cls = `tp-cell${flags.pulse ? " tp-pulse" : ""}`;
  switch (cell.s) {
    case "value":
      return (
        <span
          ref={ref}
          tabIndex={-1}
          className={`${cls} tp-val${isRawField(t) ? " raw" : isNumField(t) ? " num" : ""}${flags.flash ? " tp-flash" : ""}${cell.system ? " tp-sys" : ""}`}
          data-cell={k}
          title={fmtValue(t.entity, t.field, cell.v)}
        >
          <span className="tp-val-t">{render ? render(cell.v) : <FactValue t={t} v={cell.v} />}</span>
          {cell.member && <MemberBadge m={cell.member} />}
          {cell.review && <ReviewMark t={t} review={cell.review} iv={cell.iv} />}
          {/* Just unlocked: a check, except beside a name nobody verified (a tick there reads as "verified"). The flash says it. */}
          {flags.flash &&
            (marksConfirmed(cell) ? (
              <span className="tp-flash-check" aria-label="Unlocked">
                <IconCheck size={11} />
              </span>
            ) : (
              <span className="sr-only">Unlocked</span>
            ))}
        </span>
      );
    case "locked": {
      // An email or phone: the one clean button (ContactUnlock). Where it came from sits under the row's label (contactSource).
      if (t.entity === "contact" && isContactDetail(t.field)) return <ContactUnlock id={t.id} field={t.field as "email" | "phone"} at={at} cell={cell} boxRef={ref} onTap={() => (refocus.current = !!ref.current?.contains(document.activeElement))} />;
      // No rates on Free (owner decision, Dec 16, 2026): never a price, one short tag where the rate would be.
      if (cell.pro)
        return (
          <span className={`${cls} tp-ratepro`} data-cell={k} data-rate-pro ref={ref} title={RATES_PRO_SAY}>
            {RATES_PRO}
          </span>
        );
      // A company costs COMPANY_PRICE: with fewer credits than that it is the wall, as at 0 for any fact.
      // The free company of the day costs nothing (it still counts toward the day's unlocks).
      // Nothing is on file there: free on every plan (display.ts MaybeEmpty).
      const bare = t.field === "identity" ? { empty: !!ui.nothingAt?.(t.id) } : null;
      const free = t.field === "identity" && freeCompanyNow(ui.me, bare);
      // The trial's companies for today are used: no price on the lock, the click says so (price.ts).
      const capped = t.field === "identity" && proOpensUsed(ui.me, bare);
      const cost = free || capped ? 0 : lockCost(t);
      const later = t.field === "identity" ? companyLater(ui.me, bare) : (ui.me.unlocksLeft ?? Infinity) < lockCost(t) && credits >= lockCost(t);
      const source = t.field === "identity" ? undefined : lockSource(cell);
      return (
        <span className={cls} data-cell={k} ref={ref}>
          <Lock
            onUnlock={() => {
              refocus.current = !!ref.current?.contains(document.activeElement);
              // The server can still answer "You're out of credits" (another tab spent them): then the popover opens, not a toast. The server counts that wall itself.
              if (free || capped || credits >= cost) return ui.unlock(t, { onWall: () => setZero(true) });
              // The wall: out of credits at a locked fact. Counted for the pilot, by field.
              sendSignal("wall", t.field);
              setZero(true);
            }}
            ver={cell.ver}
            from={cell.from}
            what={(() => {
              const w = whatOverride ?? (noun === "name and title" ? "this person's name and title" : factWhat(t));
              return at ? `${w} at ${at}` : w;
            })()}
            noun={t.field === "identity" ? "company" : noun}
            busy={flags.busy}
            later={later}
            broke={!free && !capped && credits < cost}
            cost={cost}
            capped={capped}
            freeWords={bare?.empty ? "free" : free ? unlockFreeWords(ui.me).replace(/^Unlock /, "") : undefined}
            source={source}
          />
          {/* The source and month at rest, under the lock (the dense table keeps it in the tooltip). */}
          {source ? (
            <span className="lock-src" aria-hidden data-lock-src>
              {source}
            </span>
          ) : null}
          {zero && ref.current && <ZeroCredits anchor={ref.current} id={t.id} need={cost} onClose={() => setZero(false)} />}
        </span>
      );
    }
    case "empty":
      if (ui.isHidden(t.id))
        return (
          <span className={`${cls} tp-none`} data-cell={k} title={`This company is locked. Unlock it for ${COMPANY_PRICE_SAY}, then you can add this.`}>
            <span aria-hidden>–</span>
            <span className="sr-only">Locked</span>
          </span>
        );
      // Only the seat holder adds facts about a seat: anyone else sees a quiet dash.
      if (t.entity === "engagement" && !ui.holdsSeat(t.id))
        return (
          <span className={`${cls} tp-none`} data-cell={k} title={SEAT_HOLDER_ONLY}>
            <span aria-hidden>–</span>
            <span className="sr-only">{SEAT_HOLDER_ONLY}</span>
          </span>
        );
      // The member's own rate, shared for the benchmarks only: not on the seat, and not missing either.
      if (t.entity === "engagement" && t.field === "rate" && ui.me.benchRates?.some((b) => b.engagementId === t.id))
        return (
          <span className={`${cls} tp-none tp-benchonly`} data-cell={k} title="You shared this rate for the benchmarks only. It is never shown with your name or the seat. Your seats can put it on the seat.">
            Benchmarks only
          </span>
        );
      return (
        <span className={cls} data-cell={k} ref={ref}>
          <AddBtn label={addLabel} what={at ? `${factWhat(t)} at ${at}` : factWhat(t)} earn={earnsNow(ui.me, t) ? addEarns(ui.me, t) : 0} onAdd={() => ref.current && ui.edit(ref.current, t)} />
        </span>
      );
    case "reported": {
      // Out of sight while it is checked (a person's fact, a seat holder's name, a locked fact): a quiet dash, never
      // "Under review" with nothing beside it (owner, Dec 15, 2026). A fact that shows in review carries ReviewMark instead.
      const why = cell.mine
        ? "Another member reported this one of yours. An admin will take a look."
        : // The reporter's own report (the server marks it byMe). Otherwise the line reads true for anyone.
          cell.byMe
          ? "You reported this. An admin will review it."
          : "This was reported as wrong. Members can't see it until an admin reviews it.";
      return (
        <span className={`${cls} tp-none tp-review-hid`} data-cell={k} data-review="hidden" title={why}>
          <span aria-hidden>–</span>
          <span className="sr-only">{why}</span>
        </span>
      );
    }
  }
}

/**
 * A fact members reported that an admin has not looked at yet, shown with its value (Cell.review). Anyone who can confirm
 * it has Verify: the existing confirm (verify) with its rules and its credit. Its reporter sees "Under review" beside it.
 */
export function ReviewMark({ t, review, iv }: { t: FactRef; review: "verify" | "reported"; /** This member confirmed it already. */ iv?: boolean }) {
  const ui = useCellUi();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(!!iv);
  if (review === "reported")
    return (
      <span className="chip tp-review tp-review-sm" data-review="reported" title="You reported this. An admin will review it.">
        Under review
      </span>
    );
  if (done)
    return (
      <span className="tp-review-ok" data-review="verified">
        <IconCheck size={11} /> Verified
      </span>
    );
  return (
    <button
      type="button"
      className="btn btn-sm tp-verify-b"
      data-review="verify"
      disabled={busy}
      aria-busy={busy}
      title="Members asked for a check on this. If it's right, confirm it."
      aria-label={`Verify ${factWhat(t)}`}
      onClick={async (e) => {
        e.stopPropagation();
        setBusy(true);
        const r = await ui.act({ type: "verify", entity: t.entity, id: t.id, field: t.field });
        setBusy(false);
        if (r.ok) setDone(true);
      }}
    >
      Verify
    </button>
  );
}

/* ---------- overlays ---------- */

// The one overlay system lives in app/ui/layer.tsx (small, so a page outside the app can use it too).
import { backEntryIds, menuKeys, openBackEntry, useLayer } from "../ui/layer";
export { SidePanel, layerOpen, menuKeys, useFocusTrap, useLayer, type LayerOpts } from "../ui/layer";

/**
 * Swallow the click that ends the tap on a scrim, so it never lands on what is underneath.
 * Only that gesture's click: the next pointerdown (a new tap) or a moment after pointerup ends it.
 */
function swallowNextClick() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const done = () => {
    window.removeEventListener("click", swallow, true);
    window.removeEventListener("pointerdown", done, true);
    window.removeEventListener("pointerup", up, true);
    window.removeEventListener("pointercancel", done, true);
    if (timer) clearTimeout(timer);
  };
  const swallow = (e: Event) => {
    e.stopPropagation();
    e.preventDefault();
    done();
  };
  const up = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(done, 350);
  };
  window.addEventListener("click", swallow, true);
  window.addEventListener("pointerdown", done, true);
  window.addEventListener("pointerup", up, true);
  window.addEventListener("pointercancel", done, true);
  timer = setTimeout(done, 1500);
}

/**
 * A popover fixed to an anchor element; follows it on scroll, flips above when there is no room,
 * and never runs off the bottom of the screen (it scrolls inside instead). A transparent scrim
 * under it takes the outside tap that closes it, so that tap never also unlocks a fact or opens
 * a record underneath (it covers the anchor too: tapping it just closes).
 *
 * A `.tp-menu` is a menu (items are menuitem, arrow keys move, Tab closes); anything else is a
 * dialog that keeps Tab inside. `label` or `labelledBy` names it for screen readers.
 */
export function Anchored({
  anchor,
  width = 300,
  onClose,
  children,
  className = "",
  align = "start",
  role,
  label,
  labelledBy,
  restore,
}: {
  anchor: HTMLElement;
  width?: number;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  align?: "start" | "end";
  role?: "menu" | "dialog";
  label?: string;
  labelledBy?: string;
  /** Where focus goes on close when the control that opened it is gone. */
  restore?: () => HTMLElement | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const kind = role ?? (className.split(" ").includes("tp-menu") ? "menu" : "dialog");
  const [pos, setPos] = useState<{ top: number; left: number; maxHeight: number; width: number } | null>(null);
  // A popover beside its button: Back stays the page's, as it always was (back: false).
  useLayer(ref, {
    onEscape: () => closeRef.current(),
    tab: kind === "menu" ? "close" : "trap",
    first: kind === "menu" ? (root) => root.querySelector<HTMLElement>('[role^="menuitem"]:not([disabled])') : undefined,
    back: false,
    restore,
  });
  // The control that opened it says so (a button only; a cell's wrapper is not a control).
  useEffect(() => {
    if (anchor.tagName !== "BUTTON") return;
    anchor.setAttribute("aria-expanded", "true");
    return () => anchor.setAttribute("aria-expanded", "false");
  }, [anchor]);
  useLayoutEffect(() => {
    const place = () => {
      if (!anchor.isConnected) return closeRef.current();
      const r = anchor.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      // Phones: the popover spans the page's 16px gutters, like the cards under it. Wider screens keep its own width, 8px from the edge at most.
      const narrow = vw < 600;
      const g = narrow ? 16 : 8;
      const w = narrow ? vw - 2 * g : Math.min(width, vw - 2 * g);
      const h = ref.current?.scrollHeight ?? 200;
      let left = align === "end" ? r.right - w : r.left;
      left = Math.max(g, Math.min(left, vw - w - g));
      let top = r.bottom + 6;
      let maxHeight = vh - 16;
      if (top + h > vh - 8 && r.top - h - 6 > 8) top = r.top - h - 6;
      else if (top + h > vh - 8 && !narrow) {
        // Too tall for either side (UX-18): it opens under its button and scrolls inside, so the button and the page's
        // top bar stay in view, as long as that leaves it a fair height. Else over the button's side with more room.
        const below = vh - 8 - (r.bottom + 6);
        const above = r.top - 6 - 8;
        if (below >= Math.min(360, vh * 0.45)) maxHeight = below;
        else if (above > below && above >= Math.min(360, vh * 0.45)) (maxHeight = above), (top = 8);
      }
      // Still too tall: keep it on screen and let it scroll.
      top = Math.max(8, Math.min(top, vh - Math.min(h, maxHeight) - 8));
      setPos((p) => (p && p.top === top && p.left === left && p.maxHeight === maxHeight && p.width === w ? p : { top, left, maxHeight, width: w }));
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    // What is inside can grow after it opens (a list that loads, a section that unfolds): placed again, so it never runs off the screen.
    const ro = typeof ResizeObserver !== "undefined" && ref.current ? new ResizeObserver(() => place()) : null;
    if (ro && ref.current) for (const el of [ref.current, ...Array.from(ref.current.children)]) ro.observe(el);
    return () => {
      ro?.disconnect();
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [anchor, width, align]);
  return createPortal(
    <>
      <div
        className="tp-pop-scrim"
        aria-hidden
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          swallowNextClick();
          closeRef.current();
        }}
        onClick={(e) => e.stopPropagation()}
      />
      <div
        ref={ref}
        role={kind}
        aria-modal={kind === "dialog" ? true : undefined}
        aria-label={labelledBy ? undefined : label ?? anchor.getAttribute("aria-label") ?? (anchor.textContent?.trim() || undefined)}
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className={`tp-pop ${className}`}
        style={{
          width: pos?.width ?? Math.min(width, typeof window === "undefined" ? width : window.innerWidth - 16),
          top: pos?.top ?? -9999,
          left: pos?.left ?? -9999,
          maxHeight: pos?.maxHeight,
          overflowY: "auto",
        }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={kind === "menu" ? menuKeys : undefined}
      >
        {children}
      </div>
    </>,
    document.body,
  );
}

/* ---------- Back closes the sheet on top ---------- */

/*
 * Each open Sheet puts one entry of its own on the browser's history (the same address, with
 * `tpSheet` in its state), so the back gesture on Android, or Back anywhere, closes the sheet on
 * top instead of leaving the page under it. TradingPost counts its own entries (a record, a page,
 * its overlays) by `tpd`, which the sheet's entry copies, so to it nothing moved.
 *
 * Closed by Back, a sheet keeps what was typed in it: the same sheet opened again (the same title
 * and fields, opening with the same text) gets the typed text back. Closed any other way (its X, a
 * tap outside, Escape, one of its buttons), the sheet takes its entry back off the history, and the
 * popstate that answers is swallowed here, so nothing under it reacts and nothing is popped twice.
 * Should the app have put an entry of its own above it meanwhile (a button that closed the sheet
 * and opened a page), the sheet's entry stays where it is under it.
 *
 * A sheet the app already counts in its own history (history={false}: the Add form, the fact
 * editor and Sort and filter on phones) puts nothing on it.
 */
/** What was typed in a sheet closed by Back, by the sheet (its title and fields), for SHEET_DRAFT_MS. In memory only. */
const sheetDrafts = new Map<string, { init: string[]; vals: string[]; at: number }>();
const SHEET_DRAFT_MS = 30 * 60_000;
const TEXT_INPUT = new Set(["", "text", "search", "email", "url", "tel", "number"]);
type TextField = HTMLInputElement | HTMLTextAreaElement;
const textFields = (root: HTMLElement): TextField[] =>
  [...root.querySelectorAll<TextField>("textarea, input")].filter((el) => el instanceof HTMLTextAreaElement || TEXT_INPUT.has((el.getAttribute("type") ?? "").toLowerCase()));
const sheetKey = (root: HTMLElement, fields: TextField[]) =>
  `${root.querySelector(".tp-sheet-title")?.textContent ?? ""}|${fields.map((f) => `${f.tagName}:${f.name}:${f.getAttribute("aria-label") ?? ""}:${f.placeholder}`).join(",")}`;
/** Puts text in a field the way typing does, so React's onChange hears it. */
function typeInto(el: TextField, v: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Tests (scripts/test-qafix.mts): the sheets with an entry on the history, bottom first. */
export const openSheetIds = backEntryIds;

/**
 * A bottom sheet on phones and a centered dialog on wider screens (720px and up). `dialog` is kept
 * for callers and changes nothing now. `onClose` runs for the X, a tap on the dimmed page, Escape and Back (the back gesture:
 * see above). `history={false}`: the app counts this sheet in its own history, so Back is its.
 */
export function Sheet({
  title,
  onClose,
  children,
  footer,
  full,
  dialog,
  className = "",
  restore,
  history = true,
  onDone,
}: {
  title: ReactNode;
  onClose: () => void;
  /** The top corner's Done: what it does when it isn't a plain close (a form whose Done saves). Escape, the dimmed page and Back still close. */
  onDone?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  full?: boolean;
  /** Kept for callers: every sheet is a centered dialog above phone width (720px and up); phones keep the bottom sheet. */
  dialog?: boolean;
  className?: string;
  restore?: () => HTMLElement | null;
  history?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const tid = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  /*
   * Its own entry on the history while it is open (see above), and what was typed kept when Back
   * closes it. Each field's text as it first showed is noted (when the sheet opens, and when a field
   * that came later takes focus), so a draft is kept only when something was typed, and given back
   * only to the same sheet opening with the same text.
   */
  useEffect(() => {
    if (!history || typeof window === "undefined") return;
    const root = ref.current;
    const first = new WeakMap<TextField, string>();
    const note = () => {
      if (root) for (const f of textFields(root)) if (!first.has(f)) first.set(f, f.value);
    };
    const onFocus = (e: FocusEvent) => {
      const t = e.target as TextField | null;
      if (t && (t instanceof HTMLTextAreaElement || t instanceof HTMLInputElement) && !first.has(t)) first.set(t, t.value);
    };
    root?.addEventListener("focusin", onFocus, true);
    // A draft kept from a Back: given back once the sheet's fields are there (they may come a moment later).
    let restored = false;
    const tryRestore = () => {
      if (restored || !root) return;
      const fields = textFields(root);
      if (!fields.length) return;
      const key = sheetKey(root, fields);
      const d = sheetDrafts.get(key);
      if (!d) return;
      restored = true;
      sheetDrafts.delete(key);
      const now = fields.map((f) => f.value);
      if (Date.now() - d.at > SHEET_DRAFT_MS || d.init.length !== now.length || d.init.some((v, k) => v !== now[k])) return;
      fields.forEach((f, k) => d.vals[k] !== f.value && typeInto(f, d.vals[k]));
    };
    // The text as it first showed is noted before a draft goes back in, so a second Back keeps the draft again.
    note();
    tryRestore();
    const mo = root ? new MutationObserver(() => (note(), tryRestore())) : null;
    if (root) mo?.observe(root, { childList: true, subtree: true });
    const moStop = setTimeout(() => mo?.disconnect(), 3000);
    const keepDraft = () => {
      if (!root) return null;
      const fields = textFields(root);
      const init = fields.map((f) => first.get(f) ?? f.value);
      const vals = fields.map((f) => f.value);
      if (!vals.some((v, k) => v !== init[k])) return null;
      const key = sheetKey(root, fields);
      sheetDrafts.set(key, { init, vals, at: Date.now() });
      return key;
    };

    // Its own entry on the history, so Back closes it (app/ui/layer.tsx openBackEntry), keeping what was typed.
    const leave = openBackEntry(() => {
      const kept = keepDraft();
      closeRef.current();
      // Still open a moment later (it asks first, or stays by design): the draft kept with it is not needed.
      return () => void (kept && sheetDrafts.delete(kept));
    });
    return () => {
      clearTimeout(moStop);
      mo?.disconnect();
      root?.removeEventListener("focusin", onFocus, true);
      leave();
    };
  }, [history]);
  // The sheet itself takes focus (unless a field inside asked for it), so a screen reader starts at its title.
  useLayer(ref, { onEscape: () => closeRef.current(), tab: "trap", restore, first: (root) => root, back: false });
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  /*
   * The grabber works: drag the top of the sheet (the grabber or the title row) down past 80px
   * and it closes, the same as the X (so a form with something typed still asks first). A
   * shorter drag springs back. Buttons in the title row stay buttons.
   */
  const drag = useRef<{ y: number; id: number } | null>(null);
  const [dy, setDy] = useState(0);
  const dragOn = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("button, a, input, select, textarea")) return;
      if (window.matchMedia("(min-width: 720px)").matches) return; // above phone width every sheet is a centered dialog, with no grabber
      drag.current = { y: e.clientY, id: e.pointerId };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      if (drag.current?.id === e.pointerId) setDy(Math.max(0, e.clientY - drag.current.y));
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      if (drag.current?.id !== e.pointerId) return;
      const moved = e.clientY - drag.current.y;
      drag.current = null;
      setDy(0);
      if (moved > 80) closeRef.current();
    },
    onPointerCancel: () => {
      drag.current = null;
      setDy(0);
    },
  };
  return createPortal(
    <div className={`tp-sheet-wrap${dialog ? " tp-sheet-dialog" : ""}`} onClick={onClose}>
      <div
        ref={ref}
        tabIndex={-1}
        className={`tp-sheet${full ? " tp-sheet-full" : ""}${dy ? " dragging" : ""}${className ? ` ${className}` : ""}`}
        style={dy ? { transform: `translateY(${dy}px)` } : undefined}
        role="dialog"
        aria-modal="true"
        aria-labelledby={tid}
        onClick={(e) => e.stopPropagation()}
      >
        <span className="tp-sheet-grab" aria-hidden {...dragOn} />
        <div className="tp-sheet-head" {...dragOn}>
          <div className="tp-sheet-title" id={tid}>
            {title}
          </div>
          <button type="button" className="tp-iconbtn tp-iconbtn-dark" aria-label="Done" onClick={onDone ?? onClose}>
            <IconX />
          </button>
        </div>
        <div className="tp-sheet-body">{children}</div>
        {footer && <div className="tp-sheet-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/* ---------- a toast with Undo ---------- */

type UndoToast = { id: number; text: string; run: () => Promise<unknown> };
let undoNow: UndoToast | null = null;
const undoSubs = new Set<() => void>();
const undoSet = (u: UndoToast | null) => {
  undoNow = u;
  undoSubs.forEach((f) => f());
};
/** How long a fact a member just added can be taken back from its toast. */
export const UNDO_MS = 10_000;

/** Show "Added the HQ. You earned 1 credit." with Undo for 10 seconds. A newer one replaces it. */
export function showUndo(text: string, run: () => Promise<unknown>) {
  const id = Date.now() + Math.random();
  undoSet({ id, text, run });
  setTimeout(() => undoNow?.id === id && undoSet(null), UNDO_MS);
}

/**
 * Renders the Undo toast inside the app's toast region (role=status, so it is announced), next
 * to the other toasts. Mount it once (the top bar does).
 */
export function UndoHost() {
  const u = useSyncExternalStore(
    (f) => (undoSubs.add(f), () => undoSubs.delete(f)),
    () => undoNow,
    () => null,
  );
  const [busy, setBusy] = useState(false);
  const [host, setHost] = useState<Element | null>(null);
  useEffect(() => setHost(document.querySelector(".toasts")), [u]);
  // A page change takes it down too, unless it came with the tap that changed the page (the id is its start time).
  useEffect(() => onToastsLeave(() => undoNow && Date.now() - undoNow.id > TOAST_KEEP_ON_LEAVE_MS && undoSet(null)), []);
  const undo = useCallback(async () => {
    if (!u) return;
    setBusy(true);
    await u.run();
    setBusy(false);
    if (undoNow?.id === u.id) undoSet(null);
  }, [u]);
  if (!u || !host) return null;
  return createPortal(
    <div className="toast toast-act" key={u.id}>
      <span className="toast-t">{u.text}</span>
      <button type="button" className="toast-btn" disabled={busy} onClick={undo}>
        {busy ? "Undoing" : "Undo"}
      </button>
      <ToastClose onClick={() => undoNow?.id === u.id && undoSet(null)} />
    </div>,
    host,
  );
}

/* ---------- asking before a spend ---------- */

/*
 * Credits are instant, so a curious click must never spend by surprise. The member's first spend
 * in a session, and any single spend of 2 credits or more, asks first in a small popover by the
 * button: what it opens and the balance after. Every spend can be undone from its toast for
 * UNDO_MS (TradingPost's unlock, the server's undoUnlock).
 */
const SPENT_KEY = "tp_spent_session";
let spentMem = false;
/** The member spent a credit in this session (this tab) already. */
export function spentThisSession(): boolean {
  try {
    return spentMem || window.sessionStorage.getItem(SPENT_KEY) === "1";
  } catch {
    return spentMem;
  }
}
export function markSpent(): void {
  spentMem = true;
  try {
    window.sessionStorage.setItem(SPENT_KEY, "1");
  } catch {}
}
/** A spend of `cost` credits asks first: the session's first spend, or 2 credits or more at once. */
export const needsSpendConfirm = (cost: number) => cost > 0 && (cost >= 2 || !spentThisSession());

/** What opening a company shows, the same promise on its row and in the question before it (messaging audit M03). */
export const COMPANY_WHAT = "this company's name, website, job posting and who held the seat";
/** The same, where no open role there has a link to show (lib/noLink.ts). */
export const COMPANY_WHAT_NO_LINK = "this company's name, website, open roles and who held the seat";
const companyWhat = (what: string) => what === COMPANY_WHAT || what === COMPANY_WHAT_NO_LINK;
/** What an unlock opens, in the question before it (COMPANY_WHAT for a company). `noLink`: the role, or every open role at the company, has no link to show. */
export function spendWhat(t: FactRef, noLink = false): string {
  if (t.field === "identity") return noLink ? COMPANY_WHAT_NO_LINK : COMPANY_WHAT;
  if (noLink && t.entity === "engagement" && (t.field === "posting" || t.field === "rate" || t.field === "hours")) return "this open role's posted rate and hours";
  if (t.entity === "contact" && (t.field === "name" || t.field === "title")) return "this person's name and title";
  if (t.entity === "contact" && t.field === "email") return "their email";
  if (t.entity === "contact" && t.field === "phone") return "their phone number";
  if (t.entity === "contact" && t.field === "linkedin") return "their LinkedIn";
  if (t.entity === "engagement" && (t.field === "operator" || t.field === "role")) return "who held this seat and their role";
  if (t.entity === "engagement" && (t.field === "posting" || t.field === "rate" || t.field === "hours")) return "the job posting and its posted rate";
  return factWhat(t);
}

type SpendAsk = { id: number; cost: number; what: string; credits: number; then?: string; go?: string; noUndo?: boolean; capped?: boolean; anchor: HTMLElement | null; resolve: (ok: boolean) => void; /** Said yes: the work is under way (holdSpend), the question stays up and busy. */ busy?: boolean; held?: boolean };
let askNow: SpendAsk | null = null;
const askSubs = new Set<() => void>();
const askSet = (x: SpendAsk | null) => {
  askNow = x;
  askSubs.forEach((f) => f());
};
/** The control the member last pressed: where the question opens (Safari doesn't focus a pressed button). */
let lastPress: HTMLElement | null = null;
const pressable = (el: Element | null) => (el?.closest?.("button, [role='button'], a") as HTMLElement | null) ?? null;
/**
 * Ask before a spend: resolves true on Unlock, false on Not now (Esc, a tap outside). The popover
 * opens by the control that asked (the focused or last pressed button). Mount SpendHost once.
 */
export function askSpend(x: { cost: number; what: string; credits: number; then?: string; go?: string; capped?: boolean; noUndo?: boolean }): Promise<boolean> {
  askNow?.resolve(false);
  const active = typeof document !== "undefined" && document.activeElement !== document.body ? pressable(document.activeElement) : null;
  const anchor = active ?? (lastPress?.isConnected ? lastPress : null);
  return new Promise((resolve) => askSet({ id: Date.now() + Math.random(), ...x, anchor, resolve }));
}
/**
 * The trial's companies for today are used: said where the member clicked, before anything is asked of the server
 * (CLAUDE.md: explain a limit at the moment it applies). Never a credit quote: the server would refuse the open and
 * spend nothing. Resolves false (nothing opened).
 */
export const tellCapped = () => askSpend({ cost: 0, what: "", credits: 0, capped: true });

/** A save under way this long: the question still up says "Still working…" (audit b18). */
export const SAVE_SLOW_MS = 8_000;
export const STILL_WORKING = "Still working…";
/**
 * The work a yes starts (the unlock itself): the question stays up and busy until it ends, never closing on a request
 * that hangs (audit b18). Called at once after askSpend said yes; with nothing asked it just returns the work.
 */
export function holdSpend<T>(work: Promise<T>): Promise<T> {
  const x = askNow;
  if (!x?.busy) return work;
  askSet({ ...x, held: true });
  const done = () => {
    if (askNow?.id === x.id) askSet(null);
  };
  work.then(done, done);
  return work;
}

/**
 * The spend button names what the question asks about (fresh-eyes trial-decider-email-3): "Unlock email" for "their email",
 * "Unlock phone" for a phone number, else the page's own word (Open or Unlock).
 */
export const spendGo = (what: string, fallback: string) =>
  /^(their|[\w'’.-]+'s) email$/i.test(what.trim()) ? "Unlock email" : /^(their|[\w'’.-]+'s) phone( number)?$/i.test(what.trim()) ? "Unlock phone" : fallback;

/** The question is about one person's email or phone ("Dana's email", "their phone number"). */
const asksContact = (what: string) => /^Unlock (email|phone)$/.test(spendGo(what, ""));

/** The question before a spend. Mount it once (the top bar does). */
export function SpendHost() {
  // The new design says Open (lib: ui3/head.ts openSay).
  const say = useOpenSay();
  const x = useSyncExternalStore(
    (f) => (askSubs.add(f), () => askSubs.delete(f)),
    () => askNow,
    () => null,
  );
  useEffect(() => {
    const press = (e: PointerEvent) => {
      const b = pressable(e.target as Element | null);
      if (b && !b.closest(".tp-spend")) lastPress = b;
    };
    document.addEventListener("pointerdown", press, true);
    return () => document.removeEventListener("pointerdown", press, true);
  }, []);
  if (!x) return null;
  const answer = (ok: boolean) => {
    if (askNow?.id !== x.id || x.busy) return;
    if (!ok) {
      askSet(null);
      return x.resolve(false);
    }
    // Yes: the question stays up and busy while the work runs (holdSpend). A caller that holds nothing closes it at once.
    askSet({ ...x, busy: true });
    x.resolve(true);
    setTimeout(() => {
      if (askNow?.id === x.id && !askNow.held) askSet(null);
    }, 0);
  };
  /** Esc or a tap outside: Not now, or, while the work runs, just out of the way. */
  const close = () => {
    if (askNow?.id !== x.id) return;
    if (x.busy) return askSet(null);
    answer(false);
  };
  const after = Math.max(0, x.credits - x.cost);
  const anchor = x.anchor?.isConnected ? x.anchor : (document.querySelector(".tp-top") as HTMLElement | null);
  if (!anchor) return null;
  if (x.capped)
    return (
      <Anchored anchor={anchor} width={320} onClose={() => answer(false)} className="tp-spend tp-spend-capped" labelledBy={`tp-spend-${x.id}`}>
        <p className="tp-spend-q" id={`tp-spend-${x.id}`}>
          {PRICE_SAY.capped}
        </p>
        <p className="tp-spend-after">{CAPPED_PRO} Nothing is spent.</p>
        <div className="tp-spend-acts">
          <button type="button" className="btn" autoFocus onClick={() => answer(false)}>
            OK
          </button>
          <button
            type="button"
            className="btn btn-pine"
            onClick={() => {
              answer(false);
              openPlans("trial");
            }}
          >
            See Pro
          </button>
        </div>
      </Anchored>
    );
  return (
    <Anchored anchor={anchor} width={320} onClose={close} className="tp-spend" labelledBy={`tp-spend-${x.id}`}>
      {companyWhat(x.what) ? (
        <>
          {/* Opening a company: one verb, Open, and the same promise as its row (P11). */}
          <p className="tp-spend-q" id={`tp-spend-${x.id}`}>
            Open this company for {plural(x.cost, "credit")}? You&apos;ll see its name, website, {x.what === COMPANY_WHAT ? "job posting" : "open roles"} and who held the seat.
          </p>
          <p className="tp-spend-after">
            <span className="num">{plural(after, "credit")}</span> left after.{x.noUndo ? null : ` ${PRICE_SAY.undo}`}
            {x.then ? ` ${x.then}` : null}
          </p>
        </>
      ) : asksContact(x.what) ? (
        <>
          <p className="tp-spend-q" id={`tp-spend-${x.id}`}>
            Unlock {x.what} for {plural(x.cost, "credit")}?
          </p>
          <p className="tp-spend-after">
            You&apos;ll have <span className="num">{after}</span> left.{x.noUndo ? null : " You can undo for 10 seconds."}
            {x.then ? ` ${x.then}` : null}
          </p>
        </>
      ) : (
        <>
          <p className="tp-spend-q" id={`tp-spend-${x.id}`}>
            Spend {plural(x.cost, "credit")} of your {x.credits} to see {x.what}?
          </p>
          <p className="tp-spend-after">
            You&apos;ll have <span className="num">{plural(after, "credit")}</span> left{x.noUndo ? "." : ", and you can undo it for 10 seconds."}
            {x.then ? ` ${x.then}` : null}
          </p>
        </>
      )}
      {x.busy ? <SpendSlow key={x.id} /> : null}
      <div className="tp-spend-acts">
        <button type="button" className="btn" disabled={x.busy} onClick={() => answer(false)}>
          Not now
        </button>
        <button type="button" className="btn btn-pine" autoFocus disabled={x.busy} aria-busy={x.busy || undefined} onClick={() => answer(true)}>
          {/* Opening a company: the row's own words, "Open for 3 credits" (one verb, one price, LockedPair OPEN_FOR). */}
          {!x.go && companyWhat(x.what) ? (
            <>
              Open for <span className="num">{plural(x.cost, "credit")}</span>
            </>
          ) : asksContact(x.what) ? (
            // The question says the price.
            (x.go ?? spendGo(x.what, say("Unlock")))
          ) : (
            <span>
              {x.go ?? spendGo(x.what, say("Unlock"))} · <span className="num">{plural(x.cost, "credit")}</span>
            </span>
          )}
        </button>
      </div>
    </Anchored>
  );
}

/** While a yes is being saved: nothing for SAVE_SLOW_MS, then "Still working…" (audit b18). */
function SpendSlow() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), SAVE_SLOW_MS);
    return () => clearTimeout(t);
  }, []);
  return slow ? (
    <p className="tp-spend-after" role="status" data-still-working>
      {STILL_WORKING}
    </p>
  ) : null;
}

/* ---------- the fact sheet (phones) ---------- */

/**
 * Phones: a tap on a fact the member can see opens this sheet, with the value and two 44px rows,
 * "This is right" and "This is wrong", so Confirm and Report never sit on the row next to a lock.
 * The member's own fact gets "Edit" instead. Desktop keeps them inline in the record.
 */
export function FactSheet({ t, cell, label, company, onClose }: { t: FactRef; cell: Cell; label: string; company?: string; onClose: () => void }) {
  const ui = useUi();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (cell.s !== "value") return null;
  const canCheck = !cell.mine && !cell.member?.you && !cell.system;
  const source = [cell.ver > 0 ? `Confirmed by ${plural(cell.ver, "member")}` : cell.from && FROM_SAY[cell.from] ? FROM_SAY[cell.from] : cell.mine ? (cell.claimed ? "You claimed this" : "You added this") : null, verifiedWords(cell.vat)].filter(Boolean).join(". ") || null;
  const run = async (a: Action) => {
    setBusy(true);
    const r = await ui.act(a);
    setBusy(false);
    if (r.ok) onClose();
  };
  return (
    <Sheet
      title={
        <span>
          {label}
          {company && <span className="tp-ed-co">{company}</span>}
        </span>
      }
      onClose={onClose}
      className="tp-fsheet"
    >
      <div className={`tp-fsheet-v${isRawField(t) ? " raw" : isNumField(t) ? " num" : ""}`}>
        <FactValue t={t} v={cell.v} />
        {cell.member && <MemberBadge m={cell.member} />}
      </div>
      {source && <p className="tp-small muted">{source}</p>}
      <div className="tp-fsheet-rows">
        {cell.mine && (
          <button type="button" className="tp-fsheet-row" onClick={() => (onClose(), ui.edit(document.body, t, cell.v))}>
            Edit
          </button>
        )}
        {canCheck && !asking && (
          <>
            {t.entity === "contact" && (t.field === "email" || t.field === "phone") ? null : cell.iv && !cell.pay ? (
              <p className="tp-fsheet-row tp-fsheet-done">
                <IconCheck size={14} /> You confirmed this
              </p>
            ) : (
              <button type="button" className="tp-fsheet-row" disabled={busy} onClick={() => run({ type: "verify", ...t })}>
                <span>This is right · {confirmPrice(cell)}</span>
                <span className="tp-fsheet-hint">{confirmHelp(cell)}</span>
              </button>
            )}
            <button type="button" className="tp-fsheet-row" disabled={busy} onClick={() => setAsking(true)}>
              <span>This is wrong</span>
              <span className="tp-fsheet-hint">Report it for review</span>
            </button>
          </>
        )}
        {asking && (
          <div className="tp-fsheet-ask" role="group" aria-label="Report this fact">
            <p>Report this as wrong? It hides for you now and for everyone after a second report. You get the credit back if Merlin removes it.</p>
            <div className="tp-sheet-actions">
              <button type="button" className="btn" onClick={() => setAsking(false)}>
                Cancel
              </button>
              <button type="button" className="btn btn-pine tp-grow" disabled={busy} aria-busy={busy} onClick={() => run({ type: "report", ...t })}>
                Report it
              </button>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}

/* ---------- inline editor ---------- */

export function earnNote(me: Me): { text: string; capped: boolean } {
  if (me.earnResetsAt || me.earned24h >= me.earnCap)
    return { text: `This earns no credit today. You can earn again ${atTime(me.earnResetsAt)}`, capped: true }; // no closing period: callers add their own
  return { text: "Earns 1 credit", capped: false };
}

export const labelFor = (f: FieldDef) => f.label;
/** Short label for field lists and headers ("Held by", "Revenue then"). */
export const shortLabel = (f: FieldDef) => (f.key === "operator" ? "Held by" : f.short ?? f.label);

/** A multi-pick value ("Fundraise, PE deal") as its picks. */
export const splitPicks = (v: string | null | undefined) => (v ?? "").split(/\s*,\s*/).map((x) => x.trim()).filter(Boolean);

/**
 * Several picks as chips that toggle. A long list (Sells to: every industry) gets a search box and
 * shows the picked ones and the closest matches; a field with a most (`max`) stops taking picks there.
 */
export function PickChips({ f, picked, onChange, cls, wrap, disabled, autoFocus, aria }: { f: FieldDef; picked: string[]; onChange: (picks: string[]) => void; cls: string; wrap: string; disabled?: boolean; autoFocus?: boolean; aria?: FieldAria }) {
  const [q, setQ] = useState("");
  const list = f.options ?? [];
  const long = list.length > 12;
  const full = !!f.max && picked.length >= f.max;
  const words = q.trim().toLowerCase();
  const shownList = long ? [...picked.filter((o) => list.includes(o)), ...list.filter((o) => !picked.includes(o) && (!words || o.toLowerCase().includes(words))).slice(0, words ? 14 : 10)] : list;
  const flip = (o: string) => onChange(picked.includes(o) ? picked.filter((x) => x !== o) : [...picked, o]);
  return (
    <>
      {long && (
        <label className="tp-inline-search">
          <IconSearch size={14} />
          <input className="tp-bare" autoFocus={autoFocus} placeholder={`Search ${f.label.toLowerCase()}`} value={q} aria-label={`Search ${f.label.toLowerCase()}`} onChange={(e) => setQ(e.target.value)} />
        </label>
      )}
      <div className={wrap} role="group" aria-label={aria?.["aria-labelledby"] ? undefined : f.label} aria-labelledby={aria?.["aria-labelledby"]}>
        {shownList.map((o, idx) => (
          <button key={o} type="button" aria-pressed={picked.includes(o)} autoFocus={!long && autoFocus && idx === 0} className={`${cls}${picked.includes(o) ? " chip-on" : ""}`} disabled={disabled || (full && !picked.includes(o))} onClick={() => flip(o)}>
            {o}
          </button>
        ))}
      </div>
      {f.max ? <p className="tp-pick-max">{full ? `That's ${f.max}, the most it takes.` : `Pick up to ${f.max}.`}</p> : null}
    </>
  );
}

/** ARIA for the field inside an editor: its name (the editor's title), and the error when there is one. */
export type FieldAria = { "aria-labelledby"?: string; "aria-invalid"?: boolean; "aria-describedby"?: string };

/** The input for one field kind. Calls onSave with the raw value (choice and Ongoing save at once). */
export function FieldInput({
  f,
  value,
  onChange,
  onSave,
  autoFocus,
  big,
  id,
  aria,
}: {
  f: FieldDef;
  value: string;
  onChange: (v: string) => void;
  onSave: (v: string) => void;
  autoFocus?: boolean;
  big?: boolean;
  id?: string;
  aria?: FieldAria;
}) {
  const [q, setQ] = useState("");
  const key = (e: React.KeyboardEvent) => {
    // Enter on the Ongoing chip presses the chip. Anywhere else in the field it saves what is typed or picked.
    if (e.key === "Enter" && !(e.target as HTMLElement).closest("button")) {
      e.preventDefault();
      onSave(value);
    }
  };
  if (f.kind === "choice" && f.options && f.multi) {
    // Several picks: each chip toggles, and Save keeps them (stored in the list's order).
    return <PickChips f={f} picked={picksOf(f, value)} onChange={(p) => onChange(picksJoin(f, p))} cls={`chip tp-chipbtn${big ? " tp-chip-big" : ""}`} wrap="tp-chips" autoFocus={autoFocus} aria={aria} />;
  }
  if (f.kind === "choice" && f.options) {
    if (f.options.length > 10) {
      const typed = f.options.filter((o) => o.toLowerCase().includes(q.toLowerCase()));
      // An industry in anyone's words ("property management software", "IT consulting", "dentists") finds the closest
      // one on the list first (lib/industryMap.ts), so no reasonable entry is refused.
      const near = q.trim().length > 2 && f.options === RN_INDUSTRIES ? industryOf(q) : null;
      const opts = near && !typed.includes(near) ? [near, ...typed] : typed;
      return (
        <div className="tp-choice-search">
          <label className="tp-inline-search">
            <IconSearch size={14} />
            <input
              id={id}
              className="tp-bare"
              autoFocus={autoFocus}
              placeholder={`Search ${f.label.toLowerCase()}`}
              value={q}
              {...aria}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && opts[0]) {
                  e.preventDefault();
                  onSave(opts[0]);
                }
              }}
            />
          </label>
          <div className="tp-choice-list" role="listbox" aria-labelledby={aria?.["aria-labelledby"]}>
            {opts.map((o) => (
              <button key={o} type="button" role="option" aria-selected={value === o} className={`tp-choice-opt${value === o ? " on" : ""}`} onClick={() => onSave(o)}>
                {o}
              </button>
            ))}
            {!opts.length && <div className="tp-empty-small">Nothing on the list matches {q.trim()}.</div>}
          </div>
        </div>
      );
    }
    return (
      <div className="tp-chips" role="listbox" aria-label={aria?.["aria-labelledby"] ? undefined : f.label} aria-labelledby={aria?.["aria-labelledby"]}>
        {f.options.map((o, idx) => (
          <button
            key={o}
            type="button"
            role="option"
            aria-selected={value === o}
            autoFocus={autoFocus && idx === 0}
            className={`chip tp-chipbtn${big ? " tp-chip-big" : ""}${value === o ? " chip-on" : ""}`}
            onClick={() => onSave(o)}
          >
            {o}
          </button>
        ))}
      </div>
    );
  }
  if (f.kind === "month" || f.kind === "monthOrOngoing")
    return (
      // The same month and year control as Your seats and the Add flow. Enter on either select saves.
      <div className="tp-month" onKeyDown={key} role="group" aria-labelledby={aria?.["aria-labelledby"]}>
        <MonthYear id={id} label={f.label} value={value === "Ongoing" ? "" : value} onChange={onChange} autoFocus={autoFocus} big={big} />
        {f.kind === "monthOrOngoing" && (
          <button type="button" className={`chip tp-chipbtn${value === "Ongoing" ? " chip-on" : ""}${big ? " tp-chip-big" : ""}`} onClick={() => onSave("Ongoing")}>
            Ongoing
          </button>
        )}
      </div>
    );
  return (
    <input
      id={id}
      className={`input${f.kind === "url" || f.kind === "email" ? " raw" : f.kind === "text" ? "" : " num"}${big ? " tp-input-big" : ""}`}
      type={f.kind === "number" ? "number" : f.kind === "email" ? "email" : f.kind === "phone" ? "tel" : "text"}
      inputMode={f.kind === "number" ? "numeric" : f.kind === "url" ? "url" : undefined}
      autoCapitalize={f.kind === "url" || f.kind === "email" ? "none" : undefined}
      min={f.kind === "number" ? 1 : undefined}
      max={f.kind === "number" ? 80 : undefined}
      maxLength={200}
      autoFocus={autoFocus}
      placeholder={f.placeholder ?? ""}
      value={value}
      {...aria}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={key}
    />
  );
}

/** "Member" after a seat holder who is on Merlin (or "You"). Quiet text, not a chip. */
export function MemberBadge({ m }: { m: { title: string; you?: boolean } }) {
  return (
    <span className="tp-member-badge" title={m.you ? "This is you" : `On Merlin${m.title ? ` · ${m.title}` : ""}`}>
      {m.you ? "You" : "Member"}
    </span>
  );
}

export interface MemberHit {
  id: string;
  name: string;
  title: string;
  you: boolean;
}

/**
 * Members whose name matches, as you type. Waits 350ms after the last key: the server allows
 * 30 searches a minute, and answers 429 past that, in which case the last list stays up.
 */
function useMemberSearch(q: string, off: boolean): { hits: MemberHit[]; done: boolean } {
  const [state, setState] = useState<{ q: string; hits: MemberHit[] }>({ q: "", hits: [] });
  const query = q.trim();
  useEffect(() => {
    if (off || query.replace(/\s/g, "").length < 2) return;
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/table?people=${encodeURIComponent(query)}`, { signal: ctl.signal, cache: "no-store" })
        .then(async (r) => {
          if (r.status === 429) return setState((s) => ({ q: query, hits: s.hits }));
          const j: { members?: MemberHit[] } = r.ok ? await r.json() : { members: [] };
          setState({ q: query, hits: j.members ?? [] });
        })
        .catch(() => {});
    }, 350);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [query, off]);
  if (off || query.replace(/\s/g, "").length < 2) return { hits: [], done: false };
  return { hits: state.q === query ? state.hits : [], done: state.q === query };
}

/**
 * Who held the seat: a first and last name, matched against Merlin members as you type.
 * Picking a member links the seat to that person (`memberId`); typing again unlinks it.
 * A combobox: the arrow keys move through the list and the highlighted name is read out.
 */
export function SeatHolderInput({
  value,
  memberId,
  onChange,
  onPick,
  onEnter,
  autoFocus,
  big,
  id,
  aria,
  invalid,
  describedBy,
}: {
  value: string;
  memberId: string | null;
  onChange: (value: string, memberId: string | null) => void;
  /** A member was picked from the list. */
  onPick?: (m: MemberHit) => void;
  /** Enter with nothing highlighted (save what was typed). */
  onEnter?: () => void;
  autoFocus?: boolean;
  big?: boolean;
  id?: string;
  aria?: FieldAria;
  /** The form found a problem with this field (aria-invalid). */
  invalid?: boolean;
  /** The id of the line that says what is wrong (aria-describedby). */
  describedBy?: string;
}) {
  const [hi, setHi] = useState(-1);
  const [picked, setPicked] = useState<MemberHit | null>(null);
  const lid = useId();
  const linked = memberId && picked?.id === memberId ? picked : null;
  const { hits, done } = useMemberSearch(value, !!linked);
  const pick = (m: MemberHit) => {
    setPicked(m);
    setHi(-1);
    onChange(m.name, m.id);
    onPick?.(m);
  };
  const open = hits.length > 0 && !linked;
  return (
    <div className="tp-seat">
      <input
        id={id}
        className={`input${big ? " tp-input-big" : ""}`}
        autoFocus={autoFocus}
        autoComplete="off"
        maxLength={200}
        placeholder="First and last name"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? lid : undefined}
        aria-activedescendant={open && hi >= 0 ? `${lid}-${hi}` : undefined}
        {...aria}
        {...(invalid ? { "aria-invalid": true } : {})}
        {...(describedBy ? { "aria-describedby": describedBy } : {})}
        value={value}
        onChange={(e) => {
          setHi(-1);
          onChange(e.target.value, null);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && hits.length) {
            e.preventDefault();
            setHi((h) => Math.min(hits.length - 1, h + 1));
          } else if (e.key === "ArrowUp" && hits.length) {
            e.preventDefault();
            setHi((h) => Math.max(-1, h - 1));
          } else if (e.key === "Enter") {
            e.preventDefault();
            if (hi >= 0 && hits[hi]) pick(hits[hi]);
            else onEnter?.();
          }
        }}
      />
      {linked ? (
        <div className="tp-seat-linked" role="status">
          <span className="tp-seat-av" style={monoTint(linked.name)}>
            {initials(linked.name)}
          </span>
          <span className="tp-seat-who">
            <b>{linked.you ? "You" : linked.name}</b>
            <span>On Merlin{linked.title ? ` · ${linked.title}` : ""}</span>
          </span>
          <button type="button" className="tp-seat-x" aria-label="Unlink this member" title="Unlink this member" onClick={() => onChange(value, null)}>
            <IconX size={14} />
          </button>
        </div>
      ) : open ? (
        <div className="tp-seat-list">
          <div className="tp-seat-cap" aria-hidden>
            Members on Merlin
          </div>
          <div id={lid} role="listbox" aria-label="Members on Merlin">
            {hits.map((m, i) => (
              <button
                key={m.id}
                id={`${lid}-${i}`}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={i === hi}
                className={`tp-seat-opt${i === hi ? " on" : ""}`}
                onMouseEnter={() => setHi(i)}
                onClick={() => pick(m)}
              >
                <span className="tp-seat-av" aria-hidden style={monoTint(m.name)}>
                  {initials(m.name)}
                </span>
                <span className="tp-seat-who">
                  <b>{m.name}</b>
                  <span>{m.you ? "You" : m.title || "Member"}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        done && (
          <p className="tp-seat-none" role="status">
            Not on the list? Type their first and last name. If they are a member, the seat links to them when you save.
          </p>
        )
      )}
    </div>
  );
}

/** Who sees a rate the member charged: members who unlock it on the seat, or the benchmarks only. */
export type RateChoice = "record" | "bench";
export const RATE_WHO: Record<RateChoice, { title: string; line: string }> = {
  record: { title: "Members who unlock it", line: `It goes on this seat. Members on Pro see it. ${seatNameWho()}` },
  bench: { title: "Only the benchmarks", line: "It counts in the medians on Rate benchmarks and is never shown with your name or the seat. You can remove it there any time." },
};

/** The two choices for a rate on a seat the member held: Your seats, "Add a seat you held", and the rate editor below on the member's own seat. */
export function RateWho({ value, onChange, disabled }: { value: RateChoice | null; onChange: (w: RateChoice) => void; disabled?: boolean }) {
  const ui = useUi();
  const name = useId();
  const option = (k: RateChoice) => (
    <label className={`ys-who-o${value === k ? " on" : ""}`}>
      <input type="radio" name={name} checked={value === k} disabled={disabled} onChange={() => onChange(k)} />
      <span className="ys-who-t">
        <b>{RATE_WHO[k].title}</b>
        <span>{RATE_WHO[k].line}</span>
      </span>
    </label>
  );
  return (
    <div className="ys-who" role="radiogroup" aria-labelledby={`${name}l`}>
      <span className="ys-who-l" id={`${name}l`}>
        Who can see it?
      </span>
      {option("record")}
      {option("bench")}
      {value === "bench" && ui.me.invitePending && <p className="ys-who-note">Your invite bonus comes when you finish set-up, not with this one.</p>}
    </div>
  );
}

/**
 * The small editor anchored to an empty cell (a bottom sheet on phones). With `initial`, it
 * edits the member's own value. A new fact can be taken back for 10 seconds from its toast.
 * Escape or a tap outside with something typed asks before it throws it away.
 */
export function FactEditor({
  anchor,
  t,
  company,
  initial,
  ownRate,
  onClose,
}: {
  anchor: HTMLElement;
  t: FactRef;
  company: string;
  initial?: string;
  /** The rate on a seat the member held: they pick who can see it, as on Your seats. `pricing` reads a rate typed without a unit. */
  ownRate?: { pricing: string | null };
  onClose: () => void;
}) {
  const ui = useUi();
  const f = fieldDef(t.entity, t.field);
  const [value, setValue] = useState(initial ?? "");
  const [memberId, setMemberId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [asking, setAsking] = useState(false);
  const [who, setWho] = useState<RateChoice | null>(null);
  const hid = useId();
  const eid = useId();
  const keepRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (asking) keepRef.current?.focus();
  }, [asking]);
  if (!f) return null;
  const editing = initial !== undefined;
  const choose = !!ownRate && !editing;
  const earns = !editing && earnsNow(ui.me, t);
  const capped = !editing && earnNote(ui.me).capped;
  const note = editing
    ? "Edits earn no credit"
    : capped
      ? "No credit today"
      : earns
        ? `Earns ${plural(addEarns(ui.me, t), "credit")}`
        : "No credit for this one today";
  const seat = t.entity === "engagement" && t.field === "operator";
  const dirty = !saving && value.trim() !== "" && value.trim() !== (initial ?? "").trim();
  // Back to the field from "Throw away what you typed?".
  const keep = () => {
    setAsking(false);
    requestAnimationFrame(() => bodyRef.current?.querySelector<HTMLElement>("input, select, button")?.focus({ preventScroll: true }));
  };
  // Esc and a click outside: with the question up they mean Keep editing (the top layer closes first), else ask before throwing text away.
  const tryClose = () => (asking ? keep() : dirty ? setAsking(true) : onClose());
  // After a save the add button is gone: the cell takes focus once it shows the value (see focusNext).
  const focusValue = () => (focusNext = { k: cellKey(t.id, t.field), box: anchor.closest(".tp-drawer, .tp-rsheet"), until: Date.now() + 4000 });
  const save = async (raw: string, member: string | null = memberId) => {
    const { error, value: clean } = cleanValue(f, raw);
    if (error) return setErr(error);
    if (choose && !who) return setErr("Pick who can see your rate.");
    if (choose && who === "bench") {
      // The medians need a monthly or an hourly figure. With no unit typed, the seat's pricing model decides.
      const read = benchRead(raw.trim(), ownRate?.pricing ?? null);
      if (!read.ok) return setErr(read.error);
      setErr(null);
      setSaving(true);
      // Not quiet: the answer says when the rate starts to count, and about an invite bonus.
      const r = await ui.act({ type: "benchRate", engagementId: t.id, pricing: read.kind === "hourly" ? "Hourly" : "Monthly retainer", rate: raw.trim() });
      setSaving(false);
      if (r.ok) onClose();
      return;
    }
    setErr(null);
    setSaving(true);
    if (editing) {
      const ok = await ui.fill(t, clean!, seat ? member : undefined);
      setSaving(false);
      if (ok) onClose();
      return;
    }
    focusValue();
    const wasCapped = earnNote(ui.me).capped;
    const resets = ui.me.earnResetsAt;
    const r = await ui.act({ type: "fill", entity: t.entity, id: t.id, field: t.field, value: clean!, ...(seat && member ? { memberId: member } : {}) }, { quiet: true });
    setSaving(false);
    if (!r.ok) return;
    const said = wasCapped
      ? `Added ${sayField(f)}. No credit this time, because you've earned today's ${ui.me.earnCap}. You can earn again ${atTime(resets)}.`
      : r.message || `Added ${sayField(f)}.`;
    // "retract" takes the member's own new fact back, with its credit, if nobody unlocked or confirmed it yet.
    showUndo(said, () => ui.act({ type: "retract", entity: t.entity, id: t.id, field: t.field }));
    onClose();
  };
  // A choice saves on one tap; several picks (Why now) save with the button, like text.
  const simple = f.kind !== "choice" || !!f.multi;
  const aria: FieldAria = { "aria-labelledby": hid, "aria-invalid": err ? true : undefined, "aria-describedby": err ? eid : undefined };
  const body = (
    <div ref={bodyRef} className="tp-ed-body">
      {seat ? (
        <SeatHolderInput
          value={value}
          memberId={memberId}
          onChange={(v, m) => (setValue(v), setMemberId(m), setErr(null))}
          onPick={(m) => save(m.name, m.id)}
          onEnter={() => save(value)}
          autoFocus
          big={ui.layout === "phone"}
          aria={aria}
        />
      ) : (
        <FieldInput f={f} value={value} onChange={(v) => (setValue(v), setErr(null))} onSave={(v) => save(v)} autoFocus big={ui.layout === "phone"} aria={aria} />
      )}
      {choose ? <RateWho value={who} onChange={(w) => (setWho(w), setErr(null))} disabled={saving} /> : f.hint && f.hint !== f.placeholder && <p className="tp-ed-hint">{f.hint}</p>}
      {capped && <p className="tp-ed-hint">{earnNote(ui.me).text}.</p>}
      {!capped && !editing && !earns && <p className="tp-ed-hint">Only 5 answers for a company&apos;s industry, size, revenue or how they sell earn a credit each day. This one still saves.</p>}
      {err && (
        <p className="tp-ed-err" role="alert" id={eid}>
          {err}
        </p>
      )}
    </div>
  );
  const ask = asking && (
    <div className="tp-ed-ask" role="group" aria-label="Throw away what you typed?">
      <span>Throw away what you typed?</span>
      <span className="tp-ed-foot-r">
        <button type="button" className="btn btn-sm" onClick={onClose}>
          Throw it away
        </button>
        <button ref={keepRef} type="button" className="btn btn-sm btn-pine" onClick={keep}>
          Keep editing
        </button>
      </span>
    </div>
  );
  const title = (
    <span id={hid}>
      {editing ? "Edit" : "Add"} {sayField(f)}
      {company && <span className="sr-only"> at </span>}
      {company && (
        <span className="tp-ed-co" title={company}>
          {company}
        </span>
      )}
    </span>
  );
  const saveLabel = choose && who === "bench" ? "Share for the benchmarks" : "Save";
  const noteCls = `tp-earn-note num${capped || (!editing && !earns) ? " capped" : ""}${editing ? " muted" : ""}`;
  if (ui.layout === "phone")
    return (
      <Sheet
        history={false}
        title={title}
        onClose={tryClose}
        footer={
          ask || (
            <div className="tp-ed-foot">
              <span className={noteCls}>{note}</span>
              {simple && (
                <button type="button" className="btn btn-volt btn-lg" disabled={saving || !value} aria-busy={saving} onClick={() => save(value)}>
                  {saving ? "Saving" : saveLabel}
                </button>
              )}
            </div>
          )
        }
      >
        {body}
      </Sheet>
    );
  return (
    <Anchored anchor={anchor} onClose={tryClose} width={choose ? 360 : f.kind === "choice" || seat ? 320 : 300} className="tp-editor" labelledBy={hid}>
      <div className="tp-ed-head">{title}</div>
      {body}
      {ask || (
        <div className="tp-ed-foot">
          <span className="tp-ed-keys">{simple ? "Enter saves, Esc cancels" : "Pick one, or Esc to cancel"}</span>
          <span className="tp-ed-foot-r">
            <span className={noteCls}>{saving && !simple ? "Saving" : note}</span>
            {simple && (
              <button type="button" className="btn btn-volt btn-sm" disabled={saving || !value} aria-busy={saving} onClick={() => save(value)}>
                {saving ? "Saving" : saveLabel}
              </button>
            )}
          </span>
        </div>
      )}
    </Anchored>
  );
}
