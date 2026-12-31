/**
 * What each connector tool does, as the member. Every read comes from the member's own view of
 * the table (lib/mcp/view.ts) and every change goes through perform() in lib/table.ts, the path
 * the app uses, so credits, limits, hidden companies and the seat-holder rules are the app's.
 *
 * A locked fact never carries its value here either: it says what opens it and what has to come
 * first. The prices are the server's, and these words follow them (owner decision, Dec 16, 2026):
 * - on Free, a company's facts open with the company (COMPANY_PRICE), never one at a time. A
 *   person's email and phone are never part of it: CONTACT_PRICE each on every plan, and only once the
 *   company is open to the member. unlock refuses them before.
 * - who held a seat and the role they held are one purchase on a seat whose holder is on file
 *   (SEAT_BUNDLE). A seat with nobody named keeps its role as a fact of its own, free or locked
 *   as its cell says.
 * - a person's name and title are one purchase (PERSON_BUNDLE), and their LinkedIn, email and
 *   phone open only after it (PERSON_DETAILS). unlock refuses them before.
 * - every company is locked until the member unlocks it (3 credits, COMPANY_PRICE) or already knows
 *   it (they added to it, held a seat there, or paid for anything there). A locked company reads
 *   as "Locked company" with its free facts (industry, size, revenue, HQ region, its seats'
 *   functions and dates, its open roles) and an opaque id: never its name, website, LinkedIn or About.
 * - at a locked company, its people and the fractionals who held its seats open only after the
 *   company. unlock refuses them before.
 * - an end month that only says the seat is still going is free (the server shows it).
 * Results are small JSON objects with each record's public id for follow-up calls.
 */
import { NO_LINK } from "../noLink";
import { firstOrFormer } from "../formerName";
import { roleStateWords } from "../openNow";
import { INVESTOR_REL_WORDS } from "@/lib/investors/types";
import { kindLabel as radarKindLabel } from "@/lib/radar/format";
import { seatTitle } from "../seatTitle";
import { sendWords } from "./send";
import { randomBytes } from "crypto";
import { ActionError, FREE_COMPANY_USED, PRO_OPEN_FREE, aboutCells, connectorState, digestEnabled, inviteCode, loadSeed, loadState, onFreePlan, perform, savedViewsFull, siteReadDay, updateConnector, viewPatch, type Member } from "../table";
import { upgradeUrl } from "../plan";
import { COMPANY_IN_THE_APP, IN_THE_APP, isPlain, lockSay, opensFor, planOnly, say } from "./apps";
import { planPeople } from "../firstReplyServer";
import { FREE_EMAILS, FREE_EMAIL_GONE } from "../firstReplyWords";
import { TRIAL_NAME, planName } from "../billing/rules";
import type { Action, Cell, EngagementRec, IcpKey, Me, PersonRec, RateStat } from "../tableTypes";
import { ICP_KEYS, ICP_NEW_KEYS, icpList, sourceWords, valueBy } from "../idealClient";
import { clientAt, fitCount, fitFor } from "@/app/post/ui3/model";

/** The ideal client's criteria as my_account names them. */
const IDEAL_OUT: Record<IcpKey, string> = { industries: "industries", sellsTo: "sells_to", customerSize: "customer_size", businessModel: "business_model", motion: "sales_motion", revenue: "revenue", employees: "employees", dealSize: "deal_size", salesCycle: "sales_cycle", countries: "countries" };
import { CUSTOMER_SIZES, SELLS_TO_MAX, picksOf, PERSON_BUNDLE, FUNCTIONS, PRICING_MODELS, RN_DEAL_SIZES, RN_EMPLOYEES, RN_INDUSTRIES, RN_MOTIONS, RN_REVENUE, RN_SALES_CYCLES, BUSINESS_MODELS, OWNERSHIP_TYPES, WHY_NOW, END_REASONS, ENGAGEMENT_TYPES, HIRE_REASONS, SOURCED_VIA, STATUSES, RELATIONSHIPS, type Entity } from "../tableFields";
import {
  EMPTY_FILTERS, activeCount, countryOf, deriveAll, fitReason, fitTierOf, friendlyCo, hireOfRow, hiredOn, icpEmpty, icpLabel, isOpenRole, lastClosedPosting, leftWhy, repeatHirer, lockedInEngagement, lockedOf, mySeats, possibleWhy, revenueFitOf, revenueLine, revenueRangeOf, rowsFor, shown,
  fullTimeLead,
  type CoInfo, type FactRef, type Filters, type SortKey, isDemandRole, isLiveRole,
} from "@/app/post/model";
import { LEADERS_SOURCE, LEADERS_SOURCE_SAY, checkedWords, leadItems, ledFullTimeWords, monthYear } from "../leaders/types";
import { fundingLine, lastRaiseWords } from "../funding/types";
import { likelyWords } from "../leaders/likely";
import { OWNSITE_SAY } from "../ownsites/types";
import { STARTER_SAY } from "../starter/types";
import { cleanWindow } from "../hired";
import { ask } from "../ask";
import { filtersFromAsk } from "@/app/post/find/findModel";
import { ALERT_MAX, alertMatches, alertOf, cleanCriteria, cleanListFields, describeAlert, pickFrom, type RoleFacts, type SavedSearch } from "./alerts";
import { HuntError, alertPlanProblem, sameView, savedViewAction } from "../hunt";
import { COUNTRIES_FIRST, placeFilter } from "../geo";
import { runSliced } from "../radar/steps";
import { STEP_EVERY, type Steps } from "../stepping";
import { connFast, inSteps } from "./fast";
import { searchSteps, searchWhole, type ListAsk } from "./searchList";
import { forgetView, leftOutNow, memberView, type MemberView } from "./view";
import { boardCredit } from "../scan/cleared";
import { withoutUncleared } from "../scan/clearedOnFile";
import { rnAccountOf } from "../rnlink";
import { spendGate } from "./log";
import { publicBase, webLink } from "../links";
import { firstOf, inviteNote, seatOpener } from "../partners";
import { RATES_PRO, RATES_PRO_SAY } from "../tableFields";
import { COMPANY_PRICE, COMPANY_PRICE_SAY, OPEN_LINE, TRIAL_OPENS_DAILY, TRIAL_OPENS_USED, REFERRAL_BONUS } from "../tableFields";
import { benchRead, parseRate } from "../rates";
import { FEATURE_NAME } from "../radar/types";
import { NetworkProblem, accountLine, myNetworkForClaude, saveFromClaude } from "../google"; // [google network]
import { memberCounts } from "../counts";
import { fileLine, hiringLine, knownLine, rolesLine, warmLine } from "../countRules";
import { CONTACT_CONFIRMED_SAY, CONTACT_EARN_SAY, CONTACT_SAY, EARN_CAP_SAY, NOTHING_HERE, NOTHING_THERE, OTHER_EARN_SAY, OTHER_SAY, creditsSay, isContactDetail, priceOf } from "../priceWords";
import { PRICE_ASKED_MS, sayContactPrice, wasToldContactPrice } from "../contactPriceSeen";
import { accountPathsLine, pathsLine } from "../paths"; // [smart ways in] counts only, never who
// Today's moves and the voice their notes are written in (lib/moves.ts, lib/voice.ts): the member's own.
import { movesFor } from "../movesView";
import { noteShown } from "../picks/learn";
import { readOf, readWire } from "../read/theRead";
import { closestCase, resultWords } from "../evidence/closest";
import { workOn } from "../evidence/onRecord";
import type { RadarRow } from "../radar/types";
import { isFullTimeRole, roleKey } from "../matchRules";
import { roleLevel } from "../seniority";
import { workOfRec, workRank } from "../roleWork";
import { companyHiring, countsAsDemand, forWhom, groupOf, kindLabel, networkGroupTitle } from "../oppKind";
import { seatGoing, seatUndated } from "../seatNow";
import { MORE_MOVES_LINE, buyerWhat, findBuyer, hiredWords, isBuyer, knowLine, moveWithoutPerson, type FindBuyer } from "../moves";
import { decidesFor, sizeOnFile } from "../decidesTitle";
import { draftNote, noteFacts } from "../moveNote";
import { VOICE_FIELDS, VoiceProblem, cleanVoice, styleOf, voiceRows } from "../voice";
import { saveSetupDraft, saveVoice, setupDone, voiceOf } from "../table";
import { asksForSite } from "../siteNeeded";
import { DraftProblem, cleanSetupDraft, draftRows } from "../setupDraft";
// Your pipeline (lib/pipeline.ts, lib/pipelineActions.ts): the member's own deals, moved by what Merlin sees.
import { CHANNEL_WORDS, MOVE_STAGES, STAGE_WORDS, monthWords, pipe2On, rateText, whoWords, type MoveStage, type PipelineView } from "../pipeline";
import { dueFollowUpsFor, pipelineViewFor } from "../pipelineActions";

export interface Ctx {
  member: Member;
  /** The public address, for links. */
  origin: string;
  /** The connected app making the call, as it registered (Agent access's log says which agent did what). */
  app?: string;
  /** Approve and send is on for this member (lib/send sendFor): the tool that queues a note is offered, and the words say how it goes. */
  send?: boolean;
  /** The two-page case studies are on for this member (lib/table.ts casesFor): their tool and fields are offered. */
  cases?: boolean;
  /** The tools this request calls: an app that still holds a tool the member hasn't got hears a plain answer. */
  calls?: string[];
  /** The connected app is ChatGPT: the instructions name no plan, price or trial (OpenAI's plugin guidelines, 5.1). */
  openai?: boolean;
  /** Which of the two apps is calling, when it says (oauth.ts appOf): the people it saves for Warm paths wait under its name. */
  via?: "claude" | "chatgpt" | null;
}
export type ToolOut = Record<string, unknown>;

/** A tool's answer that explains a problem to the model (sent with isError). */
export class ToolProblem extends Error {}

/* ---------- how cells read ---------- */

/** Any locked fact but an email or phone, at a company open to the member. */
export const LOCKED = `locked, ${OTHER_SAY} to unlock`;
/** A person's email or phone at a company open to the member. */
export const LOCKED_CONTACT = `locked, ${CONTACT_SAY} to unlock`;
/** An open role's posting, posted rate or posted hours: on file, and bought together (or with the company). */
const LOCKED_ROLE = "on file, 1 credit opens it with the rest of this open role's job posting";
const LOCKED_WITH_COMPANY = `on file, unlocks with the company (${COMPANY_PRICE_SAY})`;
/** A locked company for an app that can't open it (lib/mcp/apps.ts). */
const LOCKED_COMPANY_PLAIN = `Locked. It is known by its id and the free facts here. ${COMPANY_IN_THE_APP}`;
const NO_RATE = "No rate posted";
const NO_POSTING = "No posting link on file";
/** A person's name and title are one purchase (PERSON_BUNDLE). */
export const LOCKED_PERSON = "locked, 1 credit opens this person's name and title together";
/**
 * Who held a seat and the role they held: free to members once the company is open (PEERS_FREE). Still
 * locked only for a fractional who keeps out of the directory, where 1 credit opens both (SEAT_BUNDLE).
 */
export const LOCKED_SEAT = "locked, this fractional keeps out of the directory: 1 credit opens who held this seat and the role they held together";
/** Who held a seat at a company that is still locked: free once the company opens. */
export const AFTER_COMPANY_SEAT = `free once the company is open. Unlock the company first (${COMPANY_PRICE_SAY}): then who held each seat and the role they held show at no charge`;
/** A person's LinkedIn, email and phone wait for their name and title (PERSON_DETAILS). */
export const afterName = (field: string) => `opens after the name. Unlock their name and title first (${OTHER_SAY} for both), then this is ${creditsSay(priceOf(field))}`;
/** A person, or who held a seat, at a company that is still locked: it opens with the company. */
export const AFTER_COMPANY = `opens after the company. Unlock the company first (${COMPANY_PRICE_SAY})`;
/** A person's email or phone at a company that is still locked: never part of the company unlock, and only after it. */
export const AFTER_COMPANY_CONTACT = `Unlock this company first to get emails and phones (${COMPANY_PRICE_SAY} opens it). Then this is ${CONTACT_SAY}`;
/** What unlock says when asked for one of those too early: the server's words, then the way through. */
export const NAME_FIRST = `Unlock their name and title first (unlock this person with field name). Then their email and phone are ${CONTACT_SAY} each.`;
export const COMPANY_FIRST = `Unlock the company first. ${COMPANY_PRICE_SAY} open it (unlock the company with field identity), with everything on it but rates, emails and phones. Then each email or phone is ${CONTACT_SAY}.`;
/** unlock asked for a person's email or phone at a company still locked to the member. */
export const CONTACT_FIRST = `Unlock this company first to get emails and phones. ${COMPANY_PRICE_SAY} open it (unlock the company with field identity). Then each email or phone is ${CONTACT_SAY}.`;
/** A person's email and phone (lib/tableFields.ts PAID_DETAILS): never in a company unlock. */
const PAID_CONTACT = ["email", "phone"];
const REVIEW = "under review";
/** A person's contact details: they open only once the member can see who the person is (PERSON_DETAILS in lib/tableFields.ts). */
const CONTACT_DETAILS = ["linkedin", "email", "phone"];
/** Who held a seat and the role they held (SEAT_BUNDLE in lib/tableFields.ts). */
const SEAT_PAIR = ["operator", "role"];
/** The member can't see who this person is yet: their name or title is locked. */
const personUnseen = (p: PersonRec) => PERSON_BUNDLE.some((f) => p.cells[f]?.s === "locked");
/** A seat whose holder is on file (behind a lock or not) and that is not an open role: its holder and role are one purchase. */
const seatBundled = (e: EngagementRec) => !isOpenRole(e) && (e.cells.operator?.s === "locked" || e.cells.operator?.s === "value");
/** What one credit opens on an open role (the app's OPEN_ROLE_BUNDLE): its posting, posted rate and posted hours. */
const ROLE_BUNDLE = ["posting", "rate", "hours"];
/** Fields whose values are web addresses: sent as full https:// links (the table stores them without a scheme). */
const URL_FIELDS = new Set(["website", "linkedin", "posting"]);

/** Output keys (what a model reads and sends back) and the field each one is. */
const COMPANY_KEYS: Record<string, string> = {
  website: "website", industry: "industry", employees: "employees", revenue: "revenue", hq: "hq", linkedin: "linkedin", about: "about",
  sells_to: "sellsTo", customer_size: "customerSize", business_model: "businessModel", sales_motion: "motion", deal_size: "dealSize", sales_cycle: "salesCycle", ownership: "ownership", sales_team_size: "salesTeam",
};
const SEAT_KEYS: Record<string, string> = {
  function: "function", role: "role", type: "type", status: "status", seat_holder: "operator", start: "start", end: "end", why_hired: "reason",
  sourced: "sourced", pricing: "pricing", rate: "rate", hours: "hours", posting: "posting", revenue_then: "revenue", employees_then: "employees",
  why_now: "whyNow", end_reason: "endReason",
};
const PERSON_KEYS: Record<string, string> = { name: "name", title: "title", relationship: "relationship", email: "email", phone: "phone", linkedin: "linkedin" };
const outKey = (keys: Record<string, string>, field: string) => Object.keys(keys).find((k) => keys[k] === field) ?? field;
/** A field from what a model sent: the output key ("seat_holder") or the field itself ("operator"). */
const fieldFrom = (keys: Record<string, string>, raw: string) => keys[raw] ?? (Object.values(keys).includes(raw) ? raw : null);

function read(c: Cell | undefined, locked = LOCKED, field?: string): string | undefined {
  if (!c || c.s === "empty") return undefined;
  // No rates on Free (owner decision, Dec 16, 2026): never sold, never a price.
  if (c.s === "locked" && c.pro) return RATES_PRO;
  if (c.s === "locked") return lockSay(locked, IN_THE_APP);
  if (c.s === "reported") return REVIEW;
  // A link goes out whole ("https://acme.com/jobs/1"). A stored value that is no web address (javascript:) is not sent.
  if (field && URL_FIELDS.has(field)) return webLink(c.v) ?? undefined;
  return c.v;
}

/** Cells as {key: value}, empty ones left out. */
function readAll(cells: Record<string, Cell>, keys: Record<string, string>, lockedFor: (field: string) => string = () => LOCKED): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, field] of Object.entries(keys)) {
    const v = read(cells[field], lockedFor(field), field);
    if (v !== undefined) out[k] = v;
  }
  return out;
}
const missingOf = (cells: Record<string, Cell>, keys: Record<string, string>, skip: string[] = []) =>
  Object.entries(keys).filter(([, f]) => cells[f]?.s === "empty" && !skip.includes(f)).map(([k]) => k);

/* ---------- records ---------- */

const fitOf = (i: CoInfo) => fitTierOf(i).label;

/** A fractional seat there started, ended or may still have been held in the last two years (no end on file): never "none in the last two years". */
export function seatLately(i: CoInfo, nowMs = Date.now()): boolean {
  const since = new Date(nowMs - 2 * 365 * 86_400_000).toISOString().slice(0, 7);
  return i.engs.some((e) => {
    if (isOpenRole(e) || (e.source === "Demand scan" && !shown(e.cells.operator))) return false;
    const end = shown(e.cells.end);
    // No month on file says the seat was over by then, and a year alone may be its December.
    if (!end || !/^\d{4}/.test(end)) return true;
    return (end.length === 4 ? `${end}-12` : end.slice(0, 7)) >= since;
  });
}

/** One line on why a company sits in its tier (the app's fitTier labels), so a model can say it plainly. */
export function fitWhy(i: CoInfo): string {
  const f = i.c.friendly;
  const fns = f.functions.length;
  switch (fitOf(i)) {
    case "Hiring now":
      return f.fractional
        ? `Hiring now, with ${f.fractional} past fractional hire${f.fractional > 1 ? "s" : ""} on file, so it has worked with fractionals before.`
        : "Hiring now.";
    case "Repeat hirer":
      return `Repeat hirer: ${f.fractional} fractional hire${f.fractional === 1 ? "" : "s"} on file${fns > 1 ? ` across ${fns} functions` : ""}.`;
    case "Recent seat":
      return "A fractional seat here started in the last two years.";
    case "Current seat":
      return "A fractional holds a seat here now.";
    case "Past seat":
      return f.fractional || !f.services ? (seatLately(i) ? "A past fractional seat is on file." : "A past fractional seat is on file, none in the last two years.") : "A fractional firm named it as a client for a fractional service (not a leadership seat), so it has worked with fractionals before.";
    case "Posting closed":
      return lastClosedPosting(i)?.noLink
        ? "An open role here closed with nobody named in the seat. They went looking, but no hire is on file."
        : "A job posting here came down with nobody named in the seat. They went looking, but no hire is on file.";
    case "Full-time only":
      return "Only full-time seats are on file, no fractional hire yet.";
    // A posting that no longer says they are hiring, an unconfirmed seat, a record that is no leader's seat: said as what it is.
    case "Posting on file":
    case "Role on file":
    case "Unconfirmed seat":
    case "Seat on file":
      return leftWhy(i);
    default:
      return "No seats on file yet.";
  }
}

/** The free facts a locked company shows (industry, size, revenue, HQ region) that aren't on file, said plainly. */
function notOnFile(i: CoInfo): string | undefined {
  const c = i.c.cells;
  const gone = (["industry", "employees", "revenue", "hq"] as const).filter((k) => !c[k] || c[k].s === "empty");
  if (!gone.length) return undefined;
  const words: Record<string, string> = { industry: "industry", employees: "size", revenue: "revenue", hq: "HQ" };
  const parts = gone.map((k, n) => (n === 0 && k !== "hq" ? words[k].charAt(0).toUpperCase() + words[k].slice(1) : words[k]));
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
  return `${list} not on file yet`;
}

/** What Unlock company (COMPANY_PRICE) opens at a locked company, from what its open roles have on file. Never promises a rate that isn't there. */
function companyBundle(i: CoInfo): { what: string; rate: boolean } {
  const open = i.engs.filter(isOpenRole);
  const has = (f: string) => open.some((e) => !!e.cells[f] && e.cells[f].s !== "empty" && !(e.cells[f].s === "locked" && e.cells[f].pro));
  // No rates on Free (owner decision, Dec 16, 2026): a posted rate there reads RATES_PRO, never as part of the unlock.
  const proRate = open.some((e) => e.cells.rate?.s === "locked" && e.cells.rate.pro);
  const parts = [has("posting") ? "the job posting" : null, has("rate") ? "the posted rate" : null, has("hours") ? "the posted hours" : null].filter((x): x is string => !!x);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
  const roles = open.length ? `${list ? `, and ${list} of its open role${open.length > 1 ? "s" : ""}` : ""}${has("rate") ? "" : proRate ? `. ${RATES_PRO}` : ". No rate was posted"}` : "";
  return { what: `its name, website, logo and LinkedIn${roles}, with who held each seat and its people (but rates, emails and phones)`, rate: has("rate") };
}

/**
 * How a company stands for the member, as the app shows it, in two separate things. Fits your
 * practice: criteria of their ideal client matched, out of the ones on file for this company (a
 * fact not on file is listed apart and never counted against it), with a band in words and never a
 * percentage. Buying signals: facts about its fractional hiring.
 */
function practiceOut(i: CoInfo, me: Me): ToolOut {
  const f = fitFor(i, me);
  const names = (xs: typeof f.traits) => xs.map((t) => t.label);
  return {
    fits_your_practice: !f.asked
      ? "The member has no ideal client yet. They set it in Settings on Merlin, and it also learns from the seats they claim."
      : {
          matched: fitCount(f),
          ...(f.of ? { band: f.band } : {}),
          matches: names(f.traits.filter((t) => t.on)),
          ...(f.sells?.length ? { how_it_sells_matched: f.sells.join(", ") } : {}),
          does_not_match: names(f.traits.filter((t) => !t.on && !t.unknown)),
          not_on_file: names(f.traits.filter((t) => t.unknown)),
          note: "Counts the parts of the member's ideal client matched, out of every part it names. A part in not_on_file is not matched yet, never a miss: add what the member knows with add_company_fact. It is not a chance of winning.",
        },
    buying_signals: f.signals.filter((g) => g.on).map((g) => `${g.label}: ${g.value}`),
  };
}

/** What opening a locked company costs the member: "3 credits", or nothing while nothing is on file there (CompanyRec.empty). */
export const openCost = (i: CoInfo) => (i.c.empty ? "0 credits, as nothing is on file there yet" : COMPANY_PRICE_SAY);

/** `mv`: the member's view, so a company in their Crystal Ball on Trial or Pro says it opens free. */
function companySummary(i: CoInfo, mv?: MemberView): ToolOut {
  const c = i.c;
  const missing = c.hidden ? notOnFile(i) : undefined;
  return {
    id: c.id,
    name: c.name,
    ...(c.hidden
      ? c.empty
        ? { hidden: true, nothing_on_file: true, hidden_note: lockSay(`Locked. ${NOTHING_HERE} Opening this company costs 0 credits, on every plan, and shows its name, website, logo and LinkedIn. Until then it is known by its id.`, `Locked. ${NOTHING_HERE} It is known by its id. ${COMPANY_IN_THE_APP}`) }
        : mv && inBall(i, mv)
        ? { hidden: true, hidden_note: ballNote(i), in_crystal_ball: true }
        : { hidden: true, hidden_note: lockSay(`Locked. Unlock the company for ${COMPANY_PRICE_SAY} to see ${companyBundle(i).what}. Until then it is known by its id and the free facts here.`, LOCKED_COMPANY_PLAIN) }
      : {}),
    ...readAll(c.cells, { industry: "industry", employees: "employees", revenue: "revenue", hq: "hq" }),
    ...(missing ? { not_on_file: missing } : {}),
    ...(c.country ? { country: c.country } : {}),
    ...(c.region ? { region: c.region } : {}),
    // The member's own client is never scored: it says so in words where the fit would be.
    ...(mv && clientAt(mv.view.me!, c.id)
      ? { your_client: clientAt(mv.view.me!, c.id)!.words, your_client_note: "The member's own client. Fit is for companies they could win, so none is given here." }
      : { fit: fitOf(i), fit_reason: fitWhy(i), fit_score: c.friendly.score, ...(mv ? practiceOut(i, mv.view.me!) : {}) }),
    why: fitReason(i),
    functions_hired: i.fnState.hired,
    fractional_hires: c.friendly.fractional,
    ...(repeatHirer(i) ? { repeat_hirer: true } : {}),
    ...(i.hiringFns.length ? { hiring_now: i.hiringFns } : {}),
    // Who leads each function, from the company's own website: roles only, never a person.
    ...(c.leads?.fns.length
      ? { who_leads: leadItems(c.leads), who_leads_source: c.leads.fns.some((l) => l.how !== "members") ? `${LEADERS_SOURCE}, checked ${checkedWords(c.leads.checkedAt)}` : "Members say" }
      : {}),
    // Raises from SEC Form D filings, newest first: a public-source company fact, free. The band and month at a locked company.
    ...(c.funding?.raises.length
      ? {
          funding: c.funding.raises.map((x) => ({ line: fundingLine(x), date: x.on, amount: x.amount, ...(x.usd != null ? { amount_usd: x.usd } : {}), ...(x.round ? { security: x.round } : {}), source: x.source })),
          last_raise: lastRaiseWords(c.funding, Date.now()),
        }
      : {}),
    // What the company's own page or posting says it raised.
    ...(c.saysRaised ? { says_raised: c.saysRaised.line } : {}),
    seats: i.engs.length,
    ...(c.friendly.open ? { open_roles: c.friendly.open } : {}),
    ...(c.friendly.operators ? { fellow_fractionals: c.friendly.operators } : {}),
    ...(c.following ? { following: true } : {}),
    locked_facts: i.locked.length,
  };
}

const dayOfIso = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : undefined);

/** How a person's locked fact reads: after the company at a locked one, the contact details after the name, the name and title as one. */
export function personLocked(p: PersonRec, hidden: boolean, field: string): string {
  if (hidden) return PAID_CONTACT.includes(field) ? AFTER_COMPANY_CONTACT : AFTER_COMPANY;
  if (CONTACT_DETAILS.includes(field) && personUnseen(p)) return afterName(field);
  return PERSON_BUNDLE.includes(field) ? LOCKED_PERSON : isContactDetail(field) ? LOCKED_CONTACT : LOCKED;
}

/**
 * A person as the connector sends them: the same locks as the app. A leader read from the company's
 * website says so, with the page only where the app shows it (an unlocked company; the page the
 * person was read on only once their name is unlocked). A likely email says it is likely and not verified.
 */
export function personOut(p: PersonRec, seatId?: string | null, hidden = false): ToolOut {
  const email = p.cells.email;
  const likely = email && (email.s === "locked" || email.s === "value") && email.from === "pattern" ? email.likely ?? 0 : 0;
  return {
    id: p.id,
    ...(seatId ? { seat_id: seatId } : {}),
    ...readAll(p.cells, PERSON_KEYS, (f) => personLocked(p, hidden, f)),
    ...(p.source === LEADERS_SOURCE ? { source: LEADERS_SOURCE_SAY, ...(p.site?.at ? { source_read: dayOfIso(p.site.at) } : {}), ...(!hidden && p.site?.url ? { source_page: p.site.url } : {}) } : {}),
    ...(likely ? { email_is: `${likelyWords(likely)}. Not verified.`, email_verified: false } : {}),
    // The seat holder's email read from their own firm's website (lib/ownsites), locked like any email.
    ...(email && (email.s === "locked" || email.s === "value") && email.from === "ownsite" ? { email_is: `${OWNSITE_SAY}: the address they publish on their own firm's website.` } : {}),
    // An email from Merlin's starter set (lib/starter): a verified work address, locked like any email.
    ...(email && (email.s === "locked" || email.s === "value") && email.from === "starter" ? { email_is: `${STARTER_SAY}: a verified work address from Merlin's starter set.` } : {}),
  };
}

/** How a seat's locked fact reads: an open role's posting with the role or the company, who held it with their role, after the company at a locked one. */
export function seatLocked(e: EngagementRec, hidden: boolean, field: string): string {
  const open = isOpenRole(e);
  if (open && ROLE_BUNDLE.includes(field)) return hidden ? LOCKED_WITH_COMPANY : LOCKED_ROLE;
  // At a locked company everything else paid opens after the company: any purchase there owns it. Who held its seats is then free.
  if (hidden) return seatBundled(e) && SEAT_PAIR.includes(field) ? AFTER_COMPANY_SEAT : AFTER_COMPANY;
  if (seatBundled(e) && SEAT_PAIR.includes(field)) return LOCKED_SEAT;
  return LOCKED;
}

/**
 * The next step with a seat holder the member can see (after the unlock), the app's own: Message
 * them on Merlin when they are a member who has signed in; else Invite to connect, with the seat's
 * claim link (EngagementRec.invite, with the member's invite code) and the note the app writes;
 * else their LinkedIn search. No step goes through Revenue Nomad's staff.
 */
export function reachOf(e: EngagementRec, i: CoInfo, mv: MemberView, base = publicBase() ?? ""): ToolOut {
  const h = e.cells.operator;
  if (h?.s !== "value" || e.yours) return {};
  const first = firstOf(h.v);
  const me = mv.view.me;
  const linkedin_search = `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(h.v)}`;
  const words = { first, role: shown(e.cells.role), fn: shown(e.cells.function), company: i.c.name, now: seatGoing(e), myTitle: me?.title ?? null, myFn: me?.function ?? null };
  if (h.member)
    return {
      next_step: `Message ${first}`,
      how: `${first} is on Merlin. Open this company in the app and press Message ${first}. The app writes a first message the member can change.`,
      open_in_merlin: `${base}/?c=${encodeURIComponent(i.c.id)}`,
      suggested_message: seatOpener(words),
    };
  if (e.invite) {
    const link = `${base}${e.invite.path}`;
    return {
      next_step: `Invite ${first}`,
      how: `${first} isn't on Merlin yet. Send them this note with the link. When they claim their seat through it, a conversation opens between you on Merlin${say(`, and if they're new to Merlin you both get ${REFERRAL_BONUS} credits`, "")}.`,
      invite_link: link,
      suggested_note: inviteNote({ ...words, icp: me?.icp ?? null, link }),
      ...(e.invite.at ? { invited: dayOfIso(e.invite.at) } : {}),
      linkedin_search,
    };
  }
  return { next_step: "Find them on LinkedIn", linkedin_search };
}

/** `source: "Remote OK"` beside a posting on one of the two boards that ask for their name and a link back (lib/scan/cleared.ts). Nothing beside any other. */
const creditOf = (posting: unknown): { source?: string } => {
  const name = typeof posting === "string" && /^https?:/i.test(posting) ? boardCredit(posting) : null;
  return name ? { source: name } : {};
};

export function seatOut(e: EngagementRec, i: CoInfo, mv: MemberView, base = publicBase() ?? ""): ToolOut {
  const open = isOpenRole(e);
  const facts = readAll(e.cells, SEAT_KEYS, (field) => seatLocked(e, !!i.c.hidden, field));
  // Before anyone pays: say whether the posting gave a rate at all (never promise one that isn't there).
  if (open && !e.yours && !facts.rate) facts.rate = NO_RATE;
  const holder = e.cells.operator;
  if (holder?.s === "value" && holder.member) facts.seat_holder += holder.member.you ? " (you)" : ` (on Merlin${holder.member.title ? `, ${holder.member.title}` : ""})`;
  // A seat Revenue Nomad found with no name on file: its fractional can claim it.
  if (e.claimable && (!holder || holder.s === "empty")) facts.seat_holder = "Nobody named yet";
  if (open && facts.rate) (facts.posted_rate = facts.rate), delete facts.rate;
  if (open && facts.hours) (facts.posted_hours = facts.hours), delete facts.hours;
  return {
    id: e.id,
    // Open by the one rule (lib/openNow.ts); a posting still on file that is not open now says so, never "Open role".
    ...(isDemandRole(e) ? { open_role: true, ...(forWhom(e.kind) ? { listed_for: `${forWhom(e.kind)}, never this company's own hire` } : {}) } : {}),
    ...(e.yours ? { yours: true } : {}),
    ...facts,
    ...creditOf(facts.posting),
    ...(open && !isDemandRole(e) ? { status: roleStateWords(e) } : {}),
    // A seat holder's name nobody has verified yet (the person hasn't claimed the seat, and two members or an admin haven't confirmed it).
    ...(holder?.s === "value" && holder.unverified ? { holder_verified: false } : {}),
    ...((d) => (d ? { listed_since: d } : {}))(listedDay(e)),
    ...(e.posted ? { posted: e.posted } : {}),
    ...(open && e.lastSeen ? { last_listed: dayOfIso(e.lastSeen) } : {}),
    ...(e.reportsTo ? { reports_to: e.reportsTo } : {}),
    ...(e.closed ? { closed: dayOfIso(e.closedAt ?? e.closed) } : {}),
    ...(e.unseen ? { note: "Not seen in the last scan of its job board, so it may have closed." } : {}),
    ...(holder?.s === "value" && !e.yours && !holder.member?.you ? { reach_them: reachOf(e, i, mv, base) } : {}),
    ...(e.people.length ? { people: e.people.map((p) => personOut(p, null, !!i.c.hidden)) } : {}),
    ...(e.yours ? { you_can_add: missingOf(e.cells, SEAT_KEYS, open ? ["start", "end", "reason", "sourced"] : []) } : {}),
    ...(e.claimable && !e.yours ? { claimable: "If this is the member's own seat, add_my_seat with this seat_id and claim: true makes it theirs (ask them first)." } : {}),
  };
}

/**
 * The ways in: fellow fractionals who held a seat there, and the people who hired or managed them.
 * At a locked company they open only after the company, so each says to unlock the company first.
 * Once the member can see who held a seat, its entry says the next step (reachOf): Message them,
 * or Invite to connect with the link. Before that it says what the unlock opens, and nothing more.
 */
export function warmPaths(i: CoInfo, mv?: MemberView, base = publicBase() ?? ""): ToolOut[] {
  const out: ToolOut[] = [];
  const hidden = !!i.c.hidden;
  const company = { entity: "company", id: i.c.id, field: "identity" };
  for (const e of i.engs) {
    const h = e.cells.operator;
    if (!h || h.s === "empty" || e.yours) continue;
    const when = [shown(e.cells.start), shown(e.cells.end)].filter(Boolean).join(" to ");
    const withRole = seatBundled(e) && e.cells.role?.s === "locked";
    out.push({
      who: `Fractional who ${seatGoing(e) ? "holds" : "held"} the ${shown(e.cells.function) ?? ""} seat${seatGoing(e) ? " now" : ""}${when ? ` (${when})` : ""}`.replace("the  seat", "a seat"),
      // The one rule every page reads (lib/seatNow.ts): a fellow fractional at work there now, or one who left.
      there_now: seatGoing(e),
      ...(seatUndated(e) && h.s === "value" ? { note: "No dates on file for this seat, so they may still be there: a fellow fractional to say hello to. Never ask them for an introduction to this company." } : {}),
      name: read(h, seatLocked(e, hidden, "operator")),
      ...(h.s === "value" && h.unverified ? { holder_verified: false } : {}),
      seat_id: e.id,
      ...(h.s === "locked" && lockSay(true, false)
        ? hidden
          ? { unlock_first: company, then: "who held it and the role they held show free" }
          : { unlock: { entity: "seat", id: e.id, field: "seat_holder" }, opens: withRole ? "who held it and the role they held, 1 credit (this fractional keeps out of the directory)" : "who held it, 1 credit (this fractional keeps out of the directory)" }
        : {}),
      ...(h.s === "value" && mv && !h.member?.you ? reachOf(e, i, mv, base) : {}),
    });
  }
  const ranked = ["Hiring for the seat", "Reported to", "Decision maker", "Worked with", "Reported to me"];
  const people = i.people
    .filter(({ p }) => p.cells.name && p.cells.name.s !== "empty")
    .sort((a, b) => ranked.indexOf(shown(a.p.cells.relationship) ?? "") - ranked.indexOf(shown(b.p.cells.relationship) ?? ""));
  for (const { p, e } of people) {
    const rel = shown(p.cells.relationship);
    out.push({
      who: [shown(p.cells.title), rel ? rel.toLowerCase() : null, e && shown(e.cells.function) ? `on the ${shown(e.cells.function)} seat` : null].filter(Boolean).join(", ") || "A person at the company",
      name: read(p.cells.name, personLocked(p, hidden, "name")),
      person_id: p.id,
      // A decision maker at the company, or the exec who hired or managed a fractional on a seat (lib/moves isBuyer): the buyer, as the app counts them.
      ...(isBuyer(p, !!e) && decidesFor(p, mv?.view.me?.function ?? null, i.c.name, sizeOnFile(i.c)) ? { decision_maker: true } : {}),
      ...(p.cells.name.s === "locked" && lockSay(true, false) ? (hidden ? { unlock_first: company } : { unlock: { entity: "person", id: p.id, field: "name" }, opens: "their name and title, 1 credit" }) : {}),
    });
  }
  // Nobody who decides on file at a company the member can see: where they can look (the app's "Find who runs Sales at Acme").
  const find = hidden ? null : findBuyer(i.c, { function: mv?.view.me?.function ?? null });
  const list = out.slice(0, find ? 9 : 10);
  if (find) list.push({ who: "Nobody who decides is on file yet", find_the_buyer: findOut(find) });
  return list;
}

/**
 * "Find who runs Sales at Acme", for the connector: a LinkedIn people search and the company's own
 * site. Links out for the member to open; Merlin reads nothing from them and they are not Merlin's data.
 */
const findOut = (f: FindBuyer): ToolOut => ({
  what: f.label,
  linkedin_people_search: f.linkedin,
  ...(f.site ? { [f.site.label === "Their team page" ? "team_page" : "website"]: f.site.href } : {}),
  then: "If the member finds who decides, add_person adds them (name, title, relationship Decision maker) and earns a credit for each fact. These links are a search the member opens, not facts Merlin holds.",
});

/**
 * What unlocking everything here would buy: one entry per purchase. An open role's posting, rate
 * and hours are one (the table's list already counts them once), so are a person's name and title,
 * and so are who held a seat and the role they held.
 */
export const purchases = (i: CoInfo) => purchaseSet(i).size;
/**
 * What those purchases cost: COMPANY_PRICE for a locked company, which opens everything on it but rates, emails and phones (nothing where nothing is on file), and
 * CONTACT_PRICE for each email or phone, and 1 credit for anything else still locked at a company the member already sees.
 */
export const purchaseCredits = (i: CoInfo) =>
  i.c.empty ? 0 : [...purchaseSet(i)].reduce((n, k) => n + ((f) => (!i.c.hidden || f === "identity" || (k.startsWith("contact ") && isContactDetail(f)) ? priceOf(f) : 0))(k.slice(k.lastIndexOf(" ") + 1)), 0);
const purchaseSet = (i: CoInfo) => {
  const bought = new Set<string>();
  for (const t of i.locked) {
    const e = t.entity === "engagement" ? i.engs.find((x) => x.id === t.id) : undefined;
    const pair = (t.entity === "contact" && PERSON_BUNDLE.includes(t.field)) || (!!e && seatBundled(e) && SEAT_PAIR.includes(t.field));
    bought.add(`${t.entity} ${t.id} ${pair ? "pair" : t.field}`);
  }
  return bought;
};

/** The company's About cell with its text (the table carries a visible About without it, Cell.lazy), read from the state. */
export async function aboutOf(ctx: Ctx, i: CoInfo | undefined): Promise<Cell | undefined> {
  if (!i || i.c.cells.about?.s !== "value" || !i.c.cells.about.lazy) return undefined;
  // A company named for this answer only (find_company) has its whole About; one locked for the member, without its name and links.
  return (await aboutCells(ctx.member.token, [i.c.id], { asMember: true, found: !!i.c.found }))?.about[i.c.id];
}

/** One company for get_company. `about`: its About cell with the text (aboutOf). */
/** A company locked for the member that is in their Crystal Ball on Trial or Pro: it opens free (0 credits). */
const inBall = (i: CoInfo, mv: MemberView) => !!i.c.hidden && mv.ball.has(i.c.id);
/** What get_company says about such a company. */
const ballNote = (i: CoInfo) =>
  lockSay(`Locked, and in the member's ${FEATURE_NAME}: on their plan it opens free (0 credits) with unlock, field identity, which shows ${companyBundle(i).what}. Emails and phones there then cost ${CONTACT_SAY} each.`, LOCKED_COMPANY_PLAIN);

/**
 * The read (lib/read/theRead.ts): who leads the member's function at the company and the four lines the company page
 * shows. A locked company gives its leader state alone; who it is opens with the company.
 */
export function readOut(i: CoInfo, mv: MemberView, row?: RadarRow | null, fn?: string | null): ToolOut {
  const me = mv.view.me;
  const r = readOf({ c: i.c, name: i.c.hidden ? null : i.c.name, fn: fn ?? me?.function ?? null, me: { proof: me?.proof ?? null }, row: row ?? null, now: Date.now() });
  if (!r) return {};
  const w = readWire(r);
  if (i.c.hidden) return { leader_status: { state: w.leader_status.state, says: w.leader_status.says, note: "Who it is opens with the company." } };
  return { ...w, ...closestProofOut(i, me?.proof ?? null) };
}

/**
 * The member's closest proof at the company (lib/evidence/closest.ts, the rule the read's "Your angle", the outreach
 * note and the company page share): their ready case study with a result that reads Same or Close here. Only ready,
 * checked cases are in the proof list; a draft or a case still marked Check this never is. Their own, never shown to
 * anyone else. Absent with no fitting case.
 */
export function closestProofOut(i: CoInfo, proof: Me["proof"] | null): ToolOut {
  const top = closestCase(proof?.cases, { industry: shown(i.c.cells.industry), size: shown(i.c.cells.employees), revenue: shown(i.c.cells.revenue), motion: shown(i.c.cells.motion), work: () => workOn(i.c) });
  if (!top) return {};
  return {
    closest_proof: {
      match: top.label,
      client: top.c.client,
      ...(top.c.title ? { title: top.c.title } : {}),
      result: resultWords(top.c),
      same: top.same,
      ...(top.diff.length ? { different: top.diff } : {}),
      how_to_use: "The member's own closest case study here, with its result in their own numbers. Lead with it as their angle. Never change a number or add one.",
    },
  };
}

/**
 * The read as todays_moves gives it: no person in it. A move names only the person its way in names (and never one
 * from the member's Google account), so who leads and who to approach stay on the company (get_company, prep_meeting).
 */
export function readOutNoPeople(i: CoInfo, mv: MemberView, row?: RadarRow | null): ToolOut {
  const w = readOut(i, mv, row) as { leader_status?: Record<string, unknown>; read?: { headline: string; lines: { label: string }[]; strategy: string; need_tip: string | null } };
  if (!w.leader_status) return {};
  const { state, says, confidence, checked } = w.leader_status;
  return {
    leader_status: { state, says, ...(confidence ? { confidence } : {}), ...(checked ? { checked } : {}) },
    ...(w.read ? { read: { headline: w.read.headline, strategy: w.read.strategy, need_tip: w.read.need_tip, lines: w.read.lines.filter((l) => l.label === "Likely need" || l.label === "Your angle"), more: "Who leads and who to approach: get_company." } } : {}),
  };
}

export function companyOut(i: CoInfo, mv: MemberView, base = publicBase() ?? "", about?: Cell): ToolOut {
  const c = i.c;
  const ball = inBall(i, mv);
  const most = purchaseCredits(i) - (ball && !c.empty ? COMPANY_PRICE : 0);
  const facts = readAll(about ? { ...c.cells, about } : c.cells, COMPANY_KEYS, (f) => (c.hidden && ["website", "linkedin", "about"].includes(f) ? `locked until you unlock the company (${openCost(i)})` : LOCKED));
  return {
    ...companySummary(i, mv),
    ...facts,
    // A locked company's About stays locked with it: describe the company by its free facts (industry, size, revenue, HQ region, its seats and open roles), never by guessing.
    ...(c.hidden && !c.empty ? { about_note: lockSay(`The About opens with the company (${COMPANY_PRICE_SAY}). Describe it by its free facts only.`, "The About opens with the company. Describe it by its free facts only.") } : {}),
    ...(c.hidden ? {} : { you_can_add: missingOf(c.cells, COMPANY_KEYS, ["about"]) }),
    seats: i.engs.map((e) => seatOut(e, i, mv, base)),
    ...(c.people.length ? { people: c.people.map((p) => personOut(p, null, !!c.hidden)) } : {}),
    warm_paths: warmPaths(i, mv, base),
    locked: (c.empty || purchases(i)) && !lockSay(true, false)
      ? { note: c.empty ? `${NOTHING_HERE} ${COMPANY_IN_THE_APP}` : "Some facts here are locked. The member opens them in the Merlin app." }
      : c.empty
      ? { purchases: 1, note: `${NOTHING_HERE} Opening this company costs 0 credits: call unlock with field identity.` }
      : purchases(i)
      ? { purchases: purchases(i), note: `Up to ${most} credit${most === 1 ? "" : "s"} to unlock everything here${ball ? `, the company itself free from the member's ${FEATURE_NAME}` : ""}. Call unlock with field "everything" (without confirm) for the exact cost.` }
      : "Nothing here is locked for you.",
  };
}

/* ---------- finding things ---------- */

export function companyInfo(mv: MemberView, raw: unknown): CoInfo {
  const id = String(raw ?? "").trim();
  const byId = mv.byId.get(id);
  if (byId) return byId;
  // A name works too, for companies the member can see (a hidden company has no name to match).
  const lc = id.toLowerCase();
  const named = lc ? mv.infos.filter((i) => !i.c.hidden && (i.c.name.toLowerCase() === lc || i.domain === lc.replace(/^https?:\/\//, "").replace(/^www\./, ""))) : [];
  if (named.length === 1) return named[0];
  if (named.length > 1) throw new ToolProblem(`More than one company is called that. Use one of these ids: ${named.map((i) => i.c.id).join(", ")}`);
  throw new ToolProblem("No company with that id or name. Use search_companies to find it, then pass its id.");
}
function seatInfo(mv: MemberView, raw: unknown): { i: CoInfo; e: EngagementRec } {
  const id = String(raw ?? "");
  const i = mv.bySeat.get(id);
  const e = i?.engs.find((x) => x.id === id);
  if (!i || !e) throw new ToolProblem("No seat with that id. Use get_company to see a company's seats and their ids.");
  return { i, e };
}
function personInfo(mv: MemberView, raw: unknown): { i: CoInfo; p: PersonRec } {
  const id = String(raw ?? "");
  const i = mv.byPerson.get(id);
  const p = i?.people.find((x) => x.p.id === id)?.p;
  if (!i || !p) throw new ToolProblem("No person with that id. Use get_company to see the people at a company.");
  return { i, p };
}

/** A pick-list value in the list's own spelling, or a clear problem. */
function listValue(name: string, list: readonly string[], raw: unknown): string {
  const v = pickFrom(list, raw);
  if (!v) throw new ToolProblem(`${name} "${String(raw).slice(0, 40)}" isn't one of: ${list.join(", ")}`);
  return v;
}
const listValues = (name: string, list: readonly string[], raw: unknown) =>
  raw === undefined || raw === null ? [] : (Array.isArray(raw) ? raw : [raw]).filter((x) => x !== "").map((x) => listValue(name, list, x));

export const roleFacts = (i: CoInfo, e: EngagementRec): RoleFacts => ({
  function: shown(e.cells.function),
  industry: shown(i.c.cells.industry),
  employees: shown(i.c.cells.employees),
  revenue: shown(i.c.cells.revenue),
  hq: shown(i.c.cells.hq),
  pastHires: i.c.friendly.fractional,
  country: i.c.country ?? null,
  region: i.c.region ?? null,
});

const clampLimit = (raw: unknown, def: number, max: number) => Math.max(1, Math.min(max, Math.floor(Number(raw) || def)));

export interface SearchArgs {
  query?: string;
  function?: string;
  function_hired?: string;
  no_function_yet?: string;
  fractional_friendly?: boolean;
  /** 2 or more fractional hires on file, or hires in 2 or more functions (the app's Repeat hirers). */
  repeat_hirer?: boolean;
  hiring_now?: boolean;
  industry?: string[];
  /** The industries its customers are in (the record's Sells to), apart from its own industry. */
  sells_to?: string[];
  employees?: string[];
  revenue?: string[];
  hq?: string;
  /** A country ("United States", "UK", "Canada"): every company whose HQ is there, however the HQ was typed. */
  country?: string;
  /** A US state or a region or province ("California", "TX", "Ontario"). */
  region?: string;
  business_model?: string;
  sales_motion?: string;
  deal_size?: string;
  sales_cycle?: string;
  following?: boolean;
  unlocked?: boolean;
  /**
   * Recently hired (the table's Filters.hiredFn and .hiredWithin, lib/hired.ts): companies with a
   * fractional leader's hire in this function, or any of a list, whose start is within
   * hired_within_months. Leadership seats only, as the table counts them (isLeaderHire): a seat
   * whose title reads below Lead, like a Finance Manager, doesn't count, whether or not the member
   * can see its title.
   */
  hired_function?: string | string[];
  /** The window in months (0 or left out: any time). Alone, a hire in any function. */
  hired_within_months?: number;
  sort?: "fit" | "newest" | "name" | "employees" | "revenue" | "recent_hire";
  limit?: number;
  offset?: number;
}

/** The hire a company matched Recently hired with: its function, start and role, the role only when the member can see it. Never who held the seat. */
function recentHireOut(i: CoInfo, e: EngagementRec): ToolOut {
  return {
    seat_id: e.id,
    ...readAll(e.cells, { function: "function", start: "start", role: "role" }, (field) => seatLocked(e, !!i.c.hidden, field)),
  };
}

/**
 * A member's sentence in `query` ("digital marketing agencies doing $4M - $10M ARR"), read by the same rules as the
 * app's search bar (lib/ask.ts): the filters it understood, in the table's own keys, and the words it didn't use.
 * Null when the words name no filter (a company's name, say): then they stay a text search.
 */
export function queryFilters(query: string | undefined, myFn: string | null): { f: Filters; understood: string[]; notUsed: string[] } | null {
  const text = String(query ?? "").trim();
  if (!text) return null;
  const plan = ask(text, { myFn, hasIcp: false });
  if (plan.page !== "find" || plan.kind !== "companies" || plan.company || !plan.chips.length) return null;
  return { f: filtersFromAsk(plan.filters, false), understood: plan.explain, notUsed: plan.unknown };
}

export async function searchCompanies(ctx: Ctx, a: SearchArgs): Promise<ToolOut> {
  const mv = await memberView(ctx.member);
  const me = mv.view.me!;
  const f: Filters = structuredClone(EMPTY_FILTERS);
  f.industry = listValues("industry", RN_INDUSTRIES, a.industry);
  f.sellsTo = listValues("sells_to", RN_INDUSTRIES, a.sells_to);
  f.employees = listValues("employees", RN_EMPLOYEES, a.employees);
  f.revenue = listValues("revenue", RN_REVENUE, a.revenue);
  if (a.business_model) f.businessModel = [listValue("business_model", BUSINESS_MODELS, a.business_model)];
  if (a.sales_motion) f.motion = [listValue("sales_motion", RN_MOTIONS, a.sales_motion)];
  if (a.deal_size) f.dealSize = [listValue("deal_size", RN_DEAL_SIZES, a.deal_size)];
  if (a.sales_cycle) f.salesCycle = [listValue("sales_cycle", RN_SALES_CYCLES, a.sales_cycle)];
  // A place: a country or a region given as hq ("United States", "Texas") matches by the HQ's country and region, however it was typed.
  let place: { country: string | null; region: string | null } | null = null;
  if (a.hq?.trim()) {
    place = placeFilter(a.hq.trim().slice(0, 60));
    if (!place) f.hq = [a.hq.trim().slice(0, 60)];
  }
  if (a.country !== undefined && a.country !== null && String(a.country).trim()) {
    const c = placeFilter(String(a.country).slice(0, 60));
    if (!c?.country || c.region) throw new ToolProblem(`country "${String(a.country).slice(0, 40)}" isn't a country we know. Try one of: ${COUNTRIES_FIRST.slice(0, 12).join(", ")}`);
    if (place?.country && place.country !== c.country) throw new ToolProblem("hq and country name two different countries. Use one.");
    place = { country: c.country, region: place?.region ?? null };
  }
  if (a.region !== undefined && a.region !== null && String(a.region).trim()) {
    const r = placeFilter(String(a.region).slice(0, 60));
    const inCountry = r?.region && (!place?.country || r.country === place.country) ? r : place?.country ? placeFilter(`${String(a.region).slice(0, 60)}, ${place.country}`) : null;
    if (!inCountry?.region) throw new ToolProblem(`region "${String(a.region).slice(0, 40)}" isn't a state, region or province we know${place?.country ? ` in ${place.country}` : ""}.`);
    place = { country: inCountry.country, region: inCountry.region };
  }
  if (a.function) f.fn = [listValue("function", FUNCTIONS, a.function)];
  // Recently hired, with the table's own rule (a leadership hire in these functions whose start is in the window).
  f.hiredFn = [...new Set(listValues("hired_function", FUNCTIONS, a.hired_function))];
  if (a.hired_within_months !== undefined && a.hired_within_months !== null) {
    const n = Number(a.hired_within_months);
    if (!Number.isFinite(n) || n < 0) throw new ToolProblem("hired_within_months is a number of months, like 3, 6, 12 or 24. 0 means any time.");
    f.hiredWithin = cleanWindow(n);
  }
  const hire = hiredOn(f) ? { fns: f.hiredFn, within: f.hiredWithin } : null;
  const hired = a.function_hired ? listValue("function_hired", FUNCTIONS, a.function_hired) : null;
  const notYet = a.no_function_yet ? listValue("no_function_yet", FUNCTIONS, a.no_function_yet) : null;
  const tab = a.hiring_now ? "hiring" : a.following ? "following" : a.unlocked ? "unlocked" : a.repeat_hirer ? "repeat" : "all";
  let q = String(a.query ?? "").slice(0, 200);
  // A sentence in query sets the filters it names, where no argument already set them; the rest is said back.
  const read = queryFilters(q, me.function ?? null);
  if (read) {
    const fx = f as unknown as Record<string, unknown>;
    const placeSet = !!place || f.hq.length > 0;
    for (const [k, v] of Object.entries(read.f)) {
      if (k === "icp" || (placeSet && (k === "country" || k === "region" || k === "hq"))) continue;
      const cur = fx[k];
      const empty = Array.isArray(cur) ? cur.length === 0 : !cur;
      const given = Array.isArray(v) ? v.length > 0 : !!v;
      if (empty && given) fx[k] = v;
    }
    q = "";
  }
  // Recently hired lists the most recent hire first, unless another order was asked for.
  const sort: SortKey =
    a.sort === "recent_hire" ? "hired" : a.sort && ["fit", "newest", "name", "employees", "revenue"].includes(a.sort) ? (a.sort as SortKey) : hire ? "hired" : "fit";
  const range = revenueRangeOf(f);
  const limit = clampLimit(a.limit, 10, 25);
  const offset = Math.max(0, Math.floor(Number(a.offset) || 0));
  // The rows that match, the page of them asked for and the counts said below (lib/mcp/searchList.ts), in steps.
  const list: ListAsk = { f, tab, q, me, place, hiringNow: !!a.hiring_now, friendly: !!a.fractional_friendly, repeat: !!a.repeat_hirer, following: !!a.following, unlocked: !!a.unlocked, hired, notYet, sort, hire, offset, limit };
  const all = rowsFor("companies", mv.infos);
  const { total, page, matchN, possibleN, revenueBlank } = connFast() ? await runSliced(searchSteps(all, list), "mcp.search") : searchWhole(all, list);
  // How many matched only once something narrows the list: with nothing asked it would be every company on Merlin,
  // which a member never learns (owner decision 2026-12-13, lib/countRules.ts scopedCount).
  const narrowed = tab !== "all" || !!q.trim() || !!place || activeCount(f) > 0 || !!a.fractional_friendly || !!hired || !!notYet;
  return {
    ...(read ? { understood: read.understood, ...(read.notUsed.length ? { not_used: read.notUsed } : {}) } : {}),
    ...(narrowed ? { total } : {}),
    ...(range ? { revenue_summary: revenueLine(f, matchN, possibleN, true), revenue_matches: matchN, revenue_possible: possibleN } : {}),
    // Companies with no revenue on file are left out of a revenue filter: how many, so it is never silent.
    ...(revenueBlank ? { no_revenue_on_file: revenueBlank } : {}),
    showing: page.length,
    ...(offset + page.length < total ? { next_offset: offset + page.length } : {}),
    companies: page.map((r) => {
      const e = hire ? hireOfRow(r, hire.fns, hire.within) : null;
      const led = notYet ? fullTimeLead(r.i, notYet) : null;
      // Never "no Sales leader" unless their team page was read: the note says only what Merlin knows.
      const note = led
        ? `${ledFullTimeWords(notYet!, led)}${led.how === "members" ? "" : " (company website)"}`
        : r.i.c.leads?.teamAt
          ? `No ${notYet} leader on their team page (checked ${monthYear(r.i.c.leads.teamAt)})`
          : `No fractional ${notYet} leader on Merlin. Their team page is not checked yet`;
      const fit = range ? revenueFitOf(f, r.i.c) : null;
      const why = fit === "possible" ? possibleWhy(f, r.i.c) : null;
      return { ...companySummary(r.i, mv), ...(fit ? { revenue_fit: fit } : {}), ...(why ? { revenue_note: why } : {}), ...(e ? { recent_hire: recentHireOut(r.i, e) } : {}), ...(notYet ? { no_function_yet_note: note } : {}) };
    }),
    ...(total === 0
      ? {
          note: q
            ? "Nothing matched. Search reads company names, functions and industries, and the facts you can see. Names, roles and rates stay locked until unlocked, so search can't read them."
            : hire && hire.within > 0
              ? "Nothing matched these filters. Try a longer hired_within_months (12 or 24), another hired_function, or fewer filters."
              : "Nothing matched these filters. Try fewer.",
        }
      : {}),
  };
}

/**
 * find_company: a company by its exact full name or website, as the app's search finds one (the
 * action "find", with its daily limits). A company still locked for the member is named in this
 * answer only: the lists and get_company keep it locked, Unlock company keeps it named, and adding
 * a fact or a seat there makes it theirs. A part of a name finds nothing and says nothing more.
 */
export async function findCompanyByName(ctx: Ctx, a: { name: string }): Promise<ToolOut> {
  const text = String(a.name ?? "").trim();
  let r: Awaited<ReturnType<typeof perform>>;
  try {
    r = await perform(ctx.member.token, { type: "find", text }, ctx.origin, { asMember: true });
  } catch (e) {
    if (e instanceof ActionError) throw new ToolProblem(e.message);
    throw e;
  }
  forgetView(ctx.member.id);
  if (r.found === "none" || !r.ids?.length) {
    return { found: false, message: r.message, next: "Only a company's exact full name or its website finds it. Ask the member for the full name or the website, or add it with add_my_seat or add_company_fact." };
  }
  const patch = await viewPatch(ctx.member.token, r.ids, { asMember: true, found: true });
  const mv = await memberView(ctx.member);
  const base = publicBase() ?? ctx.origin;
  const companies: ToolOut[] = [];
  const cut = await leftOutNow();
  for (const i of deriveAll((patch?.companies ?? []).map((c) => (cut ? withoutUncleared(c, cut) : c)))) {
    companies.push({
      ...companyOut(i, mv, base, await aboutOf(ctx, i)),
      ...(i.c.found
        ? {
            named_for_this_answer: true,
            note: `Named for this answer only, because the member typed its exact name. It stays locked in their lists and in get_company until they add what they know there, claim a seat there, or pay for something there (a job posting, who held a seat): then it stays named for them. Job postings, who held each seat and contact details cost what they cost at any company the member can see.`,
          }
        : {}),
    });
  }
  return { found: true, message: r.message, ...(r.findsLeft != null ? { lookups_left_today: r.findsLeft } : {}), companies };
}

export async function getCompany(ctx: Ctx, a: { company: string }): Promise<ToolOut> {
  const mv = await memberView(ctx.member);
  const i = companyInfo(mv, a.company);
  // [smart ways in] how many ways in through people the member knows, never who: the app shows them.
  // The day the company's own website was last read: what is on file from before that read came with the records.
  const read = i.c.hidden || i.c.cells.website?.s !== "value" ? null : { website_read: (await siteReadDay(i.c.id)) ?? "Not read yet" };
  return { ...companyOut(i, mv, publicBase() ?? ctx.origin, await aboutOf(ctx, i)), ...(read ?? {}), ...readOut(i, mv), ...(await pathsLine(ctx.member, i.c.id).catch(() => ({}))) };
}

export interface RoleArgs {
  function?: string;
  since_days?: number;
  industry?: string[];
  employees?: string[];
  revenue?: string[];
  hq?: string;
  fractional_friendly?: boolean;
  limit?: number;
}

interface OpenRoles {
  roles: { i: CoInfo; e: EngagementRec; at: string }[];
  network: OpenRoles["roles"];
  criteria: ReturnType<typeof cleanCriteria>["criteria"];
  days: number | null;
}
/** The open roles that match, fractional first, then newest. In steps: every seat on Merlin is read for it. */
/** A company the ask's filters leave in: the facts alone, as list_open_roles reads them. */
export function inAsk(i: CoInfo, a: Pick<RoleArgs, "industry" | "employees" | "revenue" | "hq">): boolean {
  const { criteria, problems } = cleanCriteria({ industry: a.industry, employees: a.employees, revenue: a.revenue, hq: a.hq });
  if (problems.length) throw new ToolProblem(problems.join(". "));
  return alertMatches({ id: "", name: "", createdAt: "", ...criteria }, { function: null, industry: shown(i.c.cells.industry), employees: shown(i.c.cells.employees), revenue: shown(i.c.cells.revenue), hq: shown(i.c.cells.hq), pastHires: i.c.friendly.fractional, country: i.c.country ?? null, region: i.c.region ?? null });
}
export const openRoles = (mv: MemberView, a: RoleArgs): Promise<OpenRoles> => inSteps(roleSteps(mv, a), "mcp.roles");
function* roleSteps(mv: MemberView, a: RoleArgs): Steps<OpenRoles> {
  const fn = a.function ? listValue("function", FUNCTIONS, a.function) : undefined;
  const { criteria, problems } = cleanCriteria({ function: fn, industry: a.industry, employees: a.employees, revenue: a.revenue, hq: a.hq, fractional_friendly: a.fractional_friendly });
  if (problems.length) throw new ToolProblem(problems.join(". "));
  const days = a.since_days === undefined || a.since_days === null ? null : Math.max(1, Math.min(365, Math.floor(Number(a.since_days) || 7)));
  const since = days ? new Date(Date.now() - days * 86_400_000).toISOString() : null;
  const alert: SavedSearch = { id: "", name: "", createdAt: "", ...criteria };
  const out: { i: CoInfo; e: EngagementRec; at: string }[] = [];
  /** Listings from talent networks, fractional firms, marketplaces and staffing firms with no client named (lib/oppKind.ts): their own group, never hiring now. */
  const network: { i: CoInfo; e: EngagementRec; at: string }[] = [];
  // One per company and role (the same role listed twice is one), and never a full-time job: this tool has no Full-time
  // filter, so every list it gives is fractional work (lib/matchRules.ts).
  const seen = new Set<string>();
  let n = 0;
  for (const i of mv.infos) {
    if ((++n & STEP_EVERY) === 0) yield;
    for (const e of i.engs) {
      // Listed now (lib/openNow.ts): a role its board no longer shows is not an open role, a talent network's included.
      if (!isLiveRole(e)) continue;
      if (isFullTimeRole({ type: shown(e.cells.type), title: shown(e.cells.role) })) continue;
      // Active demand is a direct client or a confirmed engagement through an intermediary. A full-time opening or a
      // contract project is no fractional role here either.
      const demand = countsAsDemand(e.kind);
      if (!demand && groupOf(e.kind) !== "network") continue;
      const key = roleKey(i.c.id, shown(e.cells.role), shown(e.cells.function));
      if (seen.has(key)) continue;
      const at = e.openedAt ?? e.opened ?? "";
      if (since && (!at || at < since || e.earlier)) continue;
      if (!alertMatches(alert, roleFacts(i, e))) continue;
      seen.add(key);
      (demand ? out : network).push({ i, e, at });
    }
  }
  // Fractional, then interim and contract (lib/roleWork.ts), each newest first; a leader's role before one under a leader.
  const under = (e: EngagementRec) => (roleLevel(shown(e.cells.role), shown(e.cells.type)) === "support" ? 1 : 0);
  const order = (x: { e: EngagementRec; at: string }, y: { e: EngagementRec; at: string }) => under(x.e) - under(y.e) || workRank(workOfRec(x.e)) - workRank(workOfRec(y.e)) || y.at.localeCompare(x.at);
  out.sort(order);
  network.sort(order);
  return { roles: out, network, criteria, days };
}

/** The day a job went up: the board's own, else the day Merlin found it. One day for one job, wherever it is said. */
export const listedDay = (e: Pick<EngagementRec, "posted" | "opened" | "openedAt">): string | null => e.posted ?? (e.opened ? dayOfIso(e.openedAt ?? e.opened) ?? null : null);

export function roleOut(i: CoInfo, e: EngagementRec, mv?: MemberView): ToolOut {
  const lockedRole = i.c.hidden ? LOCKED_WITH_COMPANY : LOCKED_ROLE;
  const facts = readAll(e.cells, { function: "function", role: "role", type: "type", status: "status", posted_rate: "rate", posted_hours: "hours", posting: "posting" }, (f) =>
    ROLE_BUNDLE.includes(f) ? lockedRole : LOCKED,
  );
  if (!facts.posted_rate) facts.posted_rate = NO_RATE;
  if (e.noLink) Object.assign(facts, { posting: null, posting_note: NO_LINK });
  else if (!facts.posting) facts.posting = NO_POSTING;
  const proRate = e.cells.rate?.s === "locked" && !!e.cells.rate.pro;
  const rate = (e.cells.rate?.s === "locked" && !proRate) || e.cells.rate?.s === "value";
  const missing = i.c.hidden ? notOnFile(i) : undefined;
  const lead = ROLE_BUNDLE.find((f) => e.cells[f]?.s === "locked" && !e.cells[f]?.pro);
  return {
    seat_id: e.id,
    company_id: i.c.id,
    company: i.c.name,
    ...(i.c.hidden ? { company_hidden: true, about_the_company: i.teaser || undefined, ...(missing ? { not_on_file: missing } : {}) } : {}),
    ...facts,
    ...(workOfRec(e) ? { work: workOfRec(e) } : {}),
    ...creditOf(facts.posting),
    // What kind of opportunity it is when not a direct client's (lib/oppKind.ts): "Through {intermediary}" on a confirmed
    // engagement, else the network, firm, marketplace or staffing firm that posted it. Added fields only.
    ...(e.kind ? { kind: e.kind, kind_label: kindLabel(e.kind, i.c.hidden ? null : e.through), counts_as_hiring: companyHiring(e.kind), ...(e.kindWhy ? { kind_reason: e.kindWhy } : {}) } : {}),
    ...((d) => (d ? { listed_since: d } : {}))(listedDay(e)),
    ...(e.posted ? { posted: e.posted } : {}),
    ...(e.unseen ? { note: "Not seen in the last scan of its job board, so it may have closed." } : {}),
    ...(i.c.friendly.fractional ? { past_fractional_hires: i.c.friendly.fractional } : {}),
    company_fit: fitOf(i),
    fit_reason: fitWhy(i),
    ...lockSay({ unlock: i.c.hidden
      ? {
          // Trial and Pro: a company in the member's Crystal Ball opens free.
          cost: mv && inBall(i, mv) ? `0 credits: it's in the member's ${FEATURE_NAME}, so the company opens free on their plan: ${companyBundle(i).what}` : `${COMPANY_PRICE_SAY} open the company: ${companyBundle(i).what}`,
          call: { entity: "company", id: i.c.id, field: "identity" },
        }
      : lead
        ? {
            cost: `1 credit opens ${e.cells.posting?.s === "locked" ? "the job posting" : e.noLink ? "what is on file for this role" : "what the posting gave"}${rate ? " and the posted rate" : proRate ? `. ${RATES_PRO}` : ". No rate was posted"}`,
            call: { entity: "seat", id: e.id, field: lead },
          }
        : "nothing locked" }, i.c.hidden ? { hidden_note: LOCKED_COMPANY_PLAIN } : {}),
  };
}

export async function listOpenRoles(ctx: Ctx, a: RoleArgs): Promise<ToolOut> {
  const mv = await memberView(ctx.member);
  const { roles, network, days, criteria } = await openRoles(mv, a);
  const limit = clampLimit(a.limit, 15, 40);
  const fn = a.function ? listValue("function", FUNCTIONS, a.function) : null;
  // How many only once something narrows the list: with nothing asked it is every open role on Merlin (owner decision 2026-12-13).
  const narrowed = !!days || Object.values(criteria).some((v) => (Array.isArray(v) ? v.length > 0 : !!v));
  return {
    ...(narrowed ? { total: roles.length } : {}),
    showing: Math.min(limit, roles.length),
    ...(days ? { opened_in_the_last_days: days } : {}),
    roles: roles.slice(0, limit).map(({ i, e }) => roleOut(i, e, mv)),
    // Talent networks, fractional firms and marketplaces calling for fractionals: a separate group, never a company hiring now.
    ...(network.length
      ? {
          network_listings: {
            title: networkGroupTitle(fn),
            note: "Posted by talent networks, firms or staffing firms with no client named. Not counted as companies hiring.",
            ...(narrowed ? { total: network.length } : {}),
            roles: network.slice(0, Math.min(limit, 10)).map(({ i, e }) => roleOut(i, e, mv)),
          },
        }
      : {}),
    ...(mv.view.scan?.lastOkAt ? { last_scan: dayOfIso(mv.view.scan.lastOkAt) } : {}),
  };
}

/* ---------- rates ---------- */

const statOut = (s: RateStat, unit: string): ToolOut =>
  s.median !== undefined
    ? { median: s.median, ...(s.p25 !== undefined ? { middle_half: [s.p25, s.p75] } : {}), people: s.n, unit, ...(s.withoutYours ? { note: "Your own rates are left out of what you see." } : {}) }
    : { shows_at: s.min, people_so_far: s.n, note: `Needs ${Math.max(0, s.min - s.n)} more before it shows a number.` };

export async function rateBenchmarks(ctx: Ctx, a: { function?: string; revenue?: string }): Promise<ToolOut> {
  const mv = await memberView(ctx.member);
  const b = mv.view.benchmarks;
  if (!b) return { note: "Rate benchmarks aren't available right now." };
  // No rates on Free (owner decision, Dec 16, 2026): not even the medians.
  if (b.proOnly) return { note: say(`${RATES_PRO_SAY} On the trial, Pro and Ultra the benchmarks show by function and client size.`, `${RATES_PRO}, so the benchmarks do not show for this member.`), rows: [] };
  const fn = a.function ? listValue("function", FUNCTIONS, a.function) : null;
  const rev = a.revenue ? (pickFrom(["All", ...RN_REVENUE], a.revenue) ?? listValue("revenue", RN_REVENUE, a.revenue)) : null;
  const asked = b.rows.filter((r) => (!fn || r.function === fn) && (!rev || r.revenue === rev));
  // Groups nobody is in yet say nothing, unless they are all there is.
  const live = asked.filter((r) => r.monthly.n > 0 || r.hourly.n > 0);
  const rows = live.length ? live : asked;
  // A revenue band with too few rates for a number still gets one: the same function across every client size, said so.
  const shows = (r: (typeof b.rows)[number]) => r.monthly.median !== undefined || r.hourly.median !== undefined;
  const wider = rev && rev !== "All" && !rows.some(shows) ? b.rows.filter((r) => (!fn || r.function === fn) && r.revenue === "All" && shows(r)) : [];
  return {
    about: "What fractionals charge, by function and the client's revenue at the time. Monthly retainers in dollars a month, hourly rates in dollars an hour. Each person counts once.",
    rows: [...rows, ...wider].map((r) => ({ function: r.function, client_revenue: r.revenue, monthly: statOut(r.monthly, "dollars a month"), hourly: statOut(r.hourly, "dollars an hour") })),
    ...(wider.length
      ? { note: `Not enough rates at ${rev} yet to show a number. The rows with client_revenue All are the same function across every client size.` }
      : rows.length
        ? {}
        : { note: "No group matches. Leave revenue out to see every band, or use revenue All." }),
  };
}

/* ---------- account ---------- */

function emailNote(mv: MemberView): string {
  if (!digestEnabled()) return "Email isn't set up on Merlin yet, so alerts don't arrive by email. Ask what's new any time: list_open_roles with since_days 7 shows this week's open roles.";
  if (!mv.view.me!.digest) return "Your weekly email is off, so new matches won't be emailed. Turn it on in Your credits on Merlin.";
  return "New matches come in your weekly email after each scan.";
}

/** my_account's counts, each the app's own number in the app's own words (lib/countRules.ts). Counts only, never who. */
async function countsOut(member: Member, mv: MemberView): Promise<ToolOut> {
  const c = await memberCounts(member, Date.now(), mv);
  const files = c.people
    ? [
        c.people.files.linkedin !== null ? fileLine("linkedin", c.people.files.linkedin, c.people.bySource.linkedin) : null,
        c.people.files.csv !== null ? fileLine("csv", c.people.files.csv, c.people.bySource.csv) : null,
      ].filter((x): x is string => !!x)
    : [];
  return {
    counts: {
      ...(c.people ? { people_you_know: knownLine(c.people.known), ...(files.length ? { from_your_files: files } : {}) } : {}),
      ...(c.warm ? { warm_paths: warmLine(c.warm.companies) } : {}),
      // Only scoped by the member's function or ideal client: with neither it would be every company hiring on Merlin.
      ...(c.hiring.fn || c.hiring.icp ? { hiring_now: `${hiringLine(c.hiring)}, with ${rolesLine(c.hiring)}` } : {}),
      // No count of every seat on Merlin (owner decision 2026-12-13): the member's own seats are in my_account's seats list.
    },
  };
}

/** How credits work, for ChatGPT: what earns them and that nothing opens without a yes. No price, plan or purchase (lib/mcp/apps.ts). */
const CREDITS_SHORT = "Credits come from giving back: a fact the member adds that Merlin was missing earns credits. The member's own seats are always open to them. Nothing locked opens without the member's yes.";

export async function myAccount(ctx: Ctx): Promise<ToolOut> {
  const mv = await memberView(ctx.member);
  const me = mv.view.me!;
  const seats = mySeats(mv.infos, me);
  const alerts = (await connectorState()).alerts[ctx.member.id] ?? [];
  // The Revenue Nomad link (lib/rnlink): linked or not and the badge, the caller's own only. Absent while the link is off.
  const revenueNomad = rnAccountOf(await loadState(), ctx.member.id);
  return {
    name: me.name,
    ...(revenueNomad ? { revenueNomad } : {}),
    ...(me.function ? { function: me.function } : {}),
    // The companies they want as clients. Empty parts mean any.
    ideal_fractional_profile: icpEmpty(me.icp)
      ? "Not set. The member sets it in Your profile on Merlin."
      : {
          industries: me.icp!.industries, employees: me.icp!.employees, revenue: me.icp!.revenue, countries: me.icp!.countries,
          ...Object.fromEntries(ICP_NEW_KEYS.filter((k) => (me.icp![k] ?? []).length).map((k) => [IDEAL_OUT[k], me.icp![k]])),
          summary: icpLabel(me.icp),
          // Each value's source: what the member chose, and what their own clients have in common (as of when they worked there).
          ...(me.ideal
            ? {
                sources: Object.fromEntries(
                  ICP_KEYS.filter((k) => (me.icp![k] ?? []).length).map((k) => [
                    IDEAL_OUT[k],
                    (me.icp![k] ?? []).map((v) => ({
                      value: v,
                      source: sourceWords(icpList(me.ideal!.stated, k).some((x) => x.toLowerCase() === v.toLowerCase()), (me.ideal!.learned[k] ?? []).find((x) => x.v.toLowerCase() === v.toLowerCase())?.from, valueBy(me.ideal!.guessed, k, v)),
                    })),
                  ]),
                ),
                ...(Object.keys(me.ideal.dropped).length ? { removed_by_the_member: me.ideal.dropped } : {}),
                note: "The ideal client is what the member saved. A source of Merlin suggests is a guess from set-up they have not changed. The member edits it, and removes a learned value, in Settings on Merlin.",
              }
            : {}),
        },
    ...((me.clients ?? []).some((c) => !c.told || c.told.was) ? { your_clients: (me.clients ?? []).filter((c) => !c.told || c.told.was).map((c) => ({ company_id: c.id, ...(mv.infos.find((i) => i.c.id === c.id && !i.c.hidden) ? { company: mv.infos.find((i) => i.c.id === c.id)!.c.name } : {}), status: c.told?.was ?? c.words })) } : {}),
    credits: me.credits,
    ...(me.owed ? { owed: me.owed } : {}),
    earned_today: `${me.earned24h} of ${me.earnCap}`,
    ...(me.earnResetsAt ? { earning_opens_again_at: me.earnResetsAt } : {}),
    ...(!isPlain() && me.unlocksLeft !== null && me.unlocksLeft !== undefined ? { unlocks_left_today: me.unlocksLeft } : {}),
    // Pro and Close open everything (open data on paid plans); the trial opens TRIAL_OPENS_DAILY companies a UTC day in full;
    // Free: credits, and Today's first move in full in the Merlin app; billing off: the first company each day free.
    ...(isPlain() ? { what_opens: me.openAll ? "Every company is open on the member's account. An email or phone stays locked until they open it." : opensFor(true) ? "Some companies and facts are locked. unlock says how many credits one takes before anything is spent." : "Some companies and facts are locked. The member opens them in the Merlin app." } : { free_company_today: me.openAll
      ? `not needed: on their plan every company is open, with everything on it. ${OPEN_LINE}`
      : me.proOpens
        ? me.proOpens.left > 0
          ? `${me.proOpens.left} of ${me.proOpens.of} left: in their trial a company opens in full, free, up to ${me.proOpens.of} a UTC day. Past that, more open tomorrow (nothing is spent).`
          : `none left today: ${TRIAL_OPENS_USED}`
        : me.crystal === "one" || me.crystal === "used"
          ? `none on the Free plan: every company unlock here costs ${COMPANY_PRICE_SAY}. On Free, Today's first move (the first of todays_moves) opens in the Merlin app, free, with everything on it but rates, emails and phones (${me.crystal === "one" ? "today's is left" : "today's is used"}). ${OPEN_LINE}`
          : me.freeCompany && (me.unlocksLeft ?? Infinity) >= COMPANY_PRICE
            ? "1 left: the next company unlock today costs no credits"
            : "used today: the next one is free tomorrow (UTC)" }),
    ...(me.crystal === "all" && !isPlain() ? { crystal_ball: `Every company in the member's ${FEATURE_NAME} opens free (0 credits) on their plan: unlock quotes 0 for it. Everything on it then shows but emails and phones, ${CONTACT_SAY} each.` } : {}),
    ...(me.pending ? { credits_waiting: `${me.pending}, paid when the member's seat at a company new to Merlin is confirmed` } : {}),
    ...(me.sellEarnLeft !== undefined ? { pick_list_answers_that_still_earn_today: me.sellEarnLeft } : {}),
    facts_added: me.added,
    facts_unlocked: me.unlocked,
    how_credits_work: isPlain() ? CREDITS_SHORT : me.openAll
      ? `${OPEN_LINE} On their plan every company, seat, rate, end month, posting and person (name, title, LinkedIn) shows with no credit and no daily cap. A person's email or phone is ${CONTACT_SAY} each, and exists only where a fellow fractional or Merlin's starter set added it. Adding a missing email or phone earns ${CONTACT_EARN_SAY}, and ${CONTACT_CONFIRMED_SAY} when another member confirms it, any other missing fact ${OTHER_EARN_SAY} (${EARN_CAP_SAY}). A fractional who keeps out of the directory stays hidden on every plan.`
      : `Adding a missing email or phone earns ${CONTACT_EARN_SAY}, and ${CONTACT_CONFIRMED_SAY} when another member confirms it, any other missing fact ${OTHER_EARN_SAY} (${EARN_CAP_SAY}, on every plan and for as long as the member is one). Confirming a fact another member added earns 1 credit too, in the Merlin app: the first 3 members for a new fact, then 1 member every 12 months once it is verified. Facts open with their company, never one at a time: a company is the one purchase, and a person's email and phone are ${CONTACT_SAY} each once it is open. Fellow fractionals are free: who held a seat and the role they held show at no charge once the member can see the company, and the Fractionals page never costs a credit. A company is ${COMPANY_PRICE_SAY}, ${
          me.proOpens
            ? `but in their trial a company opens in full for 0 credits, up to ${TRIAL_OPENS_DAILY} a day, and then everything there shows but email and phone`
            : me.crystal === "one" || me.crystal === "used"
              ? "and on Free, Today's first move opens in full, free, in the Merlin app"
              : `and the first company each day is free${me.crystal === "all" ? `, and every company in ${FEATURE_NAME} opens free` : ""}`
        }. ${OPEN_LINE} A fractional you invite earns you both 10 credits when they add their first fact to a company already on Merlin. Your own seats are free to you. A seat you add at a company new to Merlin earns once another member or an admin confirms it.`,
    seats_on_file: seats.map((s) => ({ seat_id: s.e.id, company_id: s.i.c.id, company: s.i.c.name, function: shown(s.e.cells.function), missing: s.missing.filter((f) => f !== "introducedBy").map((f) => outKey(SEAT_KEYS, f)) })),
    following: mv.infos.filter((i) => i.c.following).map((i) => ({ id: i.c.id, name: i.c.name })),
    // Investors you work with: the firms the member named, private to them. A company a firm buys reaches them the same day.
    investors: (me.investors ?? []).map((v) => ({ investor_id: v.id, name: v.name, ...(v.website ? { website: v.website } : {}), relationship: INVESTOR_REL_WORDS[v.rel], portfolio_companies_found: v.companies })),
    saved_searches: alerts.length,
    // Their plan, only while billing is live. No price: the member sees prices on Merlin.
    ...(me.plan
      ? {
          plan:
            me.plan.name === "trial"
              ? say(`${TRIAL_NAME}, ${me.plan.trialDaysLeft} ${me.plan.trialDaysLeft === 1 ? "day" : "days"} left. It ends on Free with no charge. To keep a plan after it: ${upgradeUrl(publicBase() ?? ctx.origin, "claude_account")}`, `${TRIAL_NAME}, ${me.plan.trialDaysLeft} ${me.plan.trialDaysLeft === 1 ? "day" : "days"} left`)
              : me.plan.name === "pro"
                ? me.plan.proStartsAt
                  ? say(`${planName(me.plan)}, ${me.plan.interval === "year" ? "yearly" : "monthly"}. It starts with its first charge on ${me.plan.proStartsAt.slice(0, 10)}, when the trial ends.`, planName(me.plan))
                  : planName(me.plan)
                : say(`Free: ${me.plan.limits.savedViews} saved search, and agent access is on Pro and Ultra. Plans: ${upgradeUrl(publicBase() ?? ctx.origin, "claude_account")}`, `Free: ${me.plan.limits.savedViews} saved search`),
          // New proposals left (Close and the trial): drafting a new one here counts, like in the app.
          ...(me.plan.ai ? { proposals: say(me.plan.ai.line, planOnly(me.plan.ai.line)) } : {}),
        }
      : {}),
    weekly_email: emailNote(mv),
    // [google network] one line, counts only: "Google connected: 12 companies you know people at". Never the people.
    ...(await accountLine(ctx.member.id).catch(() => ({}))),
    // [smart ways in] one line, counts only.
    ...(await accountPathsLine(ctx.member).catch(() => ({}))),
    // The numbers the app shows on Home, My Network, Warm Paths, Companies and Seats, from the same one count each (lib/counts.ts).
    ...(await countsOut(ctx.member, mv).catch(() => ({}))),
    // The app's public address (RN_PUBLIC_URL, once a custom domain is set), else the address the connector was reached on.
    invite_link: `${publicBase() ?? ctx.origin}/?ref=${inviteCode(ctx.member.id)}`,
  };
}

/* ---------- unlocking ---------- */

const ENTITY: Record<string, Entity> = { company: "company", seat: "engagement", engagement: "engagement", person: "contact", contact: "contact" };

export function unlockItems(mv: MemberView, entityRaw: string, id: string, fieldRaw: string): { items: FactRef[]; what: string; target: { entity: Entity; id: string } } {
  const found = unlockFind(mv, entityRaw, id, fieldRaw);
  return { ...found, target: { entity: found.entity ?? ENTITY[entityRaw], id: found.id } };
}
function unlockFind(mv: MemberView, entityRaw: string, id: string, fieldRaw: string): { items: FactRef[]; what: string; id: string; entity?: Entity } {
  const entity = ENTITY[entityRaw];
  if (!entity) throw new ToolProblem('entity must be "company", "seat" or "person".');
  const all = fieldRaw === "everything" || fieldRaw === "all";
  if (entity === "company") {
    const i = companyInfo(mv, id);
    if (all) return { items: i.locked, what: `everything locked at ${i.c.hidden ? "this company" : i.c.name}`, id: i.c.id };
    const field = ["identity", "name"].includes(fieldRaw) ? "identity" : fieldFrom(COMPANY_KEYS, fieldRaw);
    if (!field) throw new ToolProblem(`On a company, field is "everything", "identity" (a locked company's name) or one of: ${Object.keys(COMPANY_KEYS).join(", ")}`);
    if (field === "identity" || (i.c.hidden && ["website", "linkedin", "about"].includes(field)))
      return { items: i.c.hidden ? [{ entity: "company", id: i.c.id, field: "identity" }] : [], what: i.c.empty ? "the company: its name, website, logo and LinkedIn" : i.c.hidden ? `the company and its open roles: ${companyBundle(i).what}` : "the company and its open roles", id: i.c.id };
    return { items: i.c.cells[field]?.s === "locked" ? [{ entity: "company", id: i.c.id, field }] : [], what: `the ${outKey(COMPANY_KEYS, field)}`, id: i.c.id };
  }
  if (entity === "engagement") {
    const { e, i } = seatInfo(mv, id);
    const hidden = !!i.c.hidden;
    const company: FactRef = { entity: "company", id: i.c.id, field: "identity" };
    if (all) {
      // Who held the seat and their role are one purchase: the seat holder stands for both.
      const items = lockedInEngagement(e).filter((t) => !(t.entity === "engagement" && t.field === "role" && seatBundled(e) && e.cells.operator?.s === "locked"));
      // At a locked company everything paid on the seat opens after the company: it comes first.
      const waits = hidden && items.length > 0;
      return waits ? { items: [company, ...items], what: "the company first, then everything locked on this seat", id: e.id } : { items, what: "everything locked on this seat", id: e.id };
    }
    // list_open_roles calls them posted_rate and posted_hours.
    const field = fieldFrom(SEAT_KEYS, ({ posted_rate: "rate", posted_hours: "hours" } as Record<string, string>)[fieldRaw] ?? fieldRaw);
    if (!field) throw new ToolProblem(`On a seat, field is "everything" or one of: ${Object.keys(SEAT_KEYS).join(", ")}`);
    // An open role at a locked company: its posting, rate and hours come with the company (one purchase).
    if (hidden && isOpenRole(e) && ROLE_BUNDLE.includes(field))
      return { items: [company], what: `the company and its open roles: ${companyBundle(i).what}`, id: i.c.id, entity: "company" };
    // Who held the seat and the role they held: one purchase, whichever was asked for. After the company at a locked one.
    if (seatBundled(e) && SEAT_PAIR.includes(field)) {
      const lead = SEAT_PAIR.find((f) => e.cells[f]?.s === "locked");
      if (lead && hidden) throw new ToolProblem(COMPANY_FIRST);
      return { items: lead ? [{ entity: "engagement", id: e.id, field: lead }] : [], what: "who held this seat and the role they held", id: e.id };
    }
    // Anything else paid on a seat at a locked company opens after the company too.
    if (hidden && e.cells[field]?.s === "locked") throw new ToolProblem(COMPANY_FIRST);
    // No rates on Free (owner decision, Dec 16, 2026): nothing to buy, the line says where they are.
    const fc = e.cells[field];
    if (fc?.s === "locked" && fc.pro) throw new ToolProblem(RATES_PRO_SAY);
    return { items: e.cells[field]?.s === "locked" ? [{ entity: "engagement", id: e.id, field }] : [], what: `the ${outKey(SEAT_KEYS, field)}`, id: e.id };
  }
  const { i, p } = personInfo(mv, id);
  const hidden = !!i.c.hidden;
  if (all) {
    const items = lockedOf("contact", p.id, p.cells);
    // At a locked company a person opens after the company, and their contact details after their name and title.
    if (hidden && items.length) return { items: [{ entity: "company", id: i.c.id, field: "identity" }, ...items], what: "the company first, then everything locked about this person", id: p.id };
    return { items, what: personUnseen(p) && items.length > 1 ? "this person's name and title, then the rest locked about them" : "everything locked about this person", id: p.id };
  }
  const field = fieldFrom(PERSON_KEYS, fieldRaw);
  if (!field) throw new ToolProblem(`On a person, field is "everything" or one of: ${Object.keys(PERSON_KEYS).join(", ")}`);
  if (p.cells[field]?.s === "locked") {
    if (hidden) throw new ToolProblem(PAID_CONTACT.includes(field) ? CONTACT_FIRST : COMPANY_FIRST);
    if (CONTACT_DETAILS.includes(field) && personUnseen(p)) throw new ToolProblem(NAME_FIRST);
  }
  // The name and the title are one purchase: either one asks for both.
  const bundle = PERSON_BUNDLE.includes(field);
  return { items: p.cells[field]?.s === "locked" ? [{ entity: "contact", id: p.id, field }] : [], what: bundle ? "the person's name and title" : `the person's ${field}`, id: p.id };
}

/** One record, read fresh after a change, to show what the member can now see. */
async function afterChange(ctx: Ctx, entity: Entity, id: string): Promise<ToolOut | undefined> {
  forgetView(ctx.member.id);
  const mv = await memberView(ctx.member);
  const base = publicBase() ?? ctx.origin;
  if (entity === "company") {
    const i = mv.byId.get(id);
    return i ? { company: companyOut(i, mv, base, await aboutOf(ctx, i)) } : undefined;
  }
  if (entity === "engagement") {
    const i = mv.bySeat.get(id);
    const e = i?.engs.find((x) => x.id === id);
    return i && e ? { company: { id: i.c.id, name: i.c.name }, seat: seatOut(e, i, mv, base) } : undefined;
  }
  const i = mv.byPerson.get(id);
  const p = i?.people.find((x) => x.p.id === id);
  return i && p ? { company: { id: i.c.id, name: i.c.name }, person: personOut(p.p, p.e?.id, !!i.c.hidden) } : undefined;
}

/** An email that opens free in the member's trial (Your first reply), in the words of a quote: it uses one of the three, or none when it takes a wrong one's place. */
const freeEmailQuote = (f: { left: number; again?: true } | undefined): string =>
  !f ? "" : f.again ? " It is free: the email the member opened free there was wrong, and this is the new one." : ` It uses one of the member's ${FREE_EMAILS} free emails, and ${f.left ? `${f.left} ${f.left === 1 ? "is" : "are"}` : "none is"} left after it.`;

/** Emails a quote called free, by member and person, until when: confirmed, such an email opens for 0 credits or is quoted again, never charged. */
const quotedFree = new Map<string, number>();

export async function unlock(ctx: Ctx, a: { entity: string; id: string; field: string; confirm?: boolean }): Promise<ToolOut> {
  const mv = await memberView(ctx.member);
  const me = mv.view.me!;
  const { items: asked, what, target } = unlockItems(mv, String(a.entity ?? ""), String(a.id ?? ""), String(a.field ?? ""));
  // Your first reply: an email that opens free on its own is never bought with the rest (lib/table.ts "unlock").
  const isMail = (t: { entity: Entity; field: string }) => t.entity === "contact" && t.field === "email";
  const freeOnes = asked.length > 1 && asked.some(isMail) ? await planPeople(ctx.member.token) : null;
  const paid = freeOnes?.size ? asked.filter((t) => !(isMail(t) && freeOnes.has(t.id))) : asked;
  const items = paid.length ? paid : asked.slice(0, 1);
  const apart = asked.length - items.length;
  const apartSay = apart ? ` Left out: ${apart} ${apart === 1 ? "email that opens" : "emails that open"} free on ${apart === 1 ? "its" : "their"} own (field: email).` : "";
  if (!items.length) return { spent: 0, message: `Nothing to unlock: you can already see ${what}, or nobody has added it yet.`, credits: me.credits };
  const capped = items.slice(0, 60);
  // Trial and Pro: a company in the member's Crystal Ball opens free. The server checks it against their Crystal Ball again.
  const ball = capped.some((t) => t.entity === "company" && t.field === "identity" && mv.ball.has(t.id));
  const action: Action = capped.length === 1 ? { type: "unlock", ...capped[0], ...(ball ? { from: "crystal" as const } : {}) } : { type: "unlockMany", items: capped, ...(ball ? { from: "crystal" as const } : {}) };
  const ballSay = ball ? ` The company is in the member's ${FEATURE_NAME}, so on their plan it opens free (0 credits).` : "";
  const more = `${items.length > capped.length ? ` This covers the first 60 of ${items.length}. Unlock again for the rest.` : ""}${apartSay}`;
  try {
    // Agent access (lib/mcp/log.ts): the daily spend limit for the member's agents, checked on the quote before any spend.
    const gate = spendGate();
    // An email or phone is spent on only after this member was quoted today's price (an agent that kept the old one in mind asks again).
    const key = `mcp:${ctx.member.id}`;
    const contact = capped.some((t) => isContactDetail(t.field));
    const freeKey = `${ctx.member.id}|${capped[0].id}`;
    const quote = async (first = "") => {
      const r = await perform(ctx.member.token, action, ctx.origin, { dryRun: true, asMember: true });
      const cost = r.spent ?? 0;
      const over = gate ? await gate.note(cost) : "";
      for (const [k, until] of quotedFree) if (until < Date.now()) quotedFree.delete(k);
      if (r.freeEmail) quotedFree.set(freeKey, Date.now() + PRICE_ASKED_MS);
      else if (contact) sayContactPrice(key, PRICE_ASKED_MS);
      return {
        confirmed: false,
        would_spend: cost,
        credits_now: me.credits,
        would_open: what,
        message: `${first}${cost === 0 ? "This costs nothing." : `This would spend ${cost} credit${cost > 1 ? "s" : ""}.`}${r.message.includes(NOTHING_THERE) ? ` ${NOTHING_THERE}.` : r.message.includes(FREE_COMPANY_USED) ? " It uses the member's free company of the day." : r.message.includes(PRO_OPEN_FREE) ? ` It opens in full, free, in the member's trial (${TRIAL_OPENS_DAILY} companies a day).` : ""}${freeEmailQuote(r.freeEmail)}${ballSay} Nothing was spent.${more}${over}`,
        next: "Ask the member if they want to spend this. Only if they say yes, call unlock again with the same arguments and confirm: true.",
      };
    };
    // Said to be free: it opens for 0 credits, or it is quoted again.
    const toldFree = !!a.confirm && capped.length === 1 && isMail(capped[0]) && (quotedFree.get(freeKey) ?? 0) > Date.now();
    if (!a.confirm || (contact && !toldFree && !wasToldContactPrice(key))) return await quote();
    quotedFree.delete(freeKey);
    const buy = (toldFree ? { ...action, free: true } : action) as Action;
    let r: Awaited<ReturnType<typeof perform>>;
    try {
      if (gate) {
        const q = await perform(ctx.member.token, buy, ctx.origin, { dryRun: true, asMember: true });
        const stop = await gate.before(q.spent ?? 0);
        if (stop) throw new ToolProblem(stop);
      }
      try {
        r = await perform(ctx.member.token, buy, ctx.origin, { asMember: true });
      } catch (e) {
        gate?.after(0);
        throw e;
      }
    } catch (e) {
      if (e instanceof ActionError && e.message === FREE_EMAIL_GONE) return await quote("That email isn't free anymore. ");
      throw e;
    }
    gate?.after(r.me?.credits != null ? Math.max(0, me.credits - r.me.credits) : 0);
    const shownNow = await afterChange(ctx, target.entity, target.id);
    return { confirmed: true, message: r.message + more, credits_left: r.me?.credits, ...(r.me?.unlocksLeft != null ? { unlocks_left_today: r.me.unlocksLeft } : {}), ...shownNow };
  } catch (e) {
    if (e instanceof ActionError) throw new ToolProblem(e.message);
    throw e;
  }
}

/* ---------- adding ---------- */

async function act(ctx: Ctx, action: Action) {
  try {
    // As a member sees it (an admin too, the same as the connector's view): a hidden company stays hidden.
    const r = await perform(ctx.member.token, action, ctx.origin, { asMember: true });
    forgetView(ctx.member.id);
    return r;
  } catch (e) {
    if (e instanceof ActionError) throw new ToolProblem(e.message);
    throw e;
  }
}
const creditsLine = (r: Awaited<ReturnType<typeof perform>>) => ({ credits: r.me?.credits, ...(r.me ? { earned_today: r.me.earned24h } : {}) });

const PICKS: Record<string, readonly string[]> = {
  industry: RN_INDUSTRIES, employees: RN_EMPLOYEES, revenue: RN_REVENUE, customerSize: CUSTOMER_SIZES, businessModel: BUSINESS_MODELS, motion: RN_MOTIONS, dealSize: RN_DEAL_SIZES, salesCycle: RN_SALES_CYCLES, ownership: OWNERSHIP_TYPES,
};

export async function addCompanyFact(ctx: Ctx, a: { company: string; field: string; value: string }): Promise<ToolOut> {
  const mv = await memberView(ctx.member);
  const i = companyInfo(mv, a.company);
  const field = fieldFrom(COMPANY_KEYS, String(a.field ?? ""));
  if (!field || field === "about") throw new ToolProblem(`field is one of: ${Object.keys(COMPANY_KEYS).filter((k) => k !== "about").join(", ")}`);
  // Sells to takes up to three industries, separated by a semicolon (an industry's own name can hold a comma).
  const many = (raw: unknown) => picksOf({ sep: "; ", options: [...RN_INDUSTRIES] }, String(raw ?? "")).map((x) => listValue("sells_to", RN_INDUSTRIES, x));
  const value = field === "sellsTo" ? ((xs) => (xs.length > SELLS_TO_MAX ? (() => { throw new ToolProblem(`sells_to takes up to ${SELLS_TO_MAX} industries.`); })() : xs.join("; ")))(many(a.value)) : PICKS[field] ? listValue(outKey(COMPANY_KEYS, field), PICKS[field], a.value) : String(a.value ?? "");
  const r = await act(ctx, { type: "fill", entity: "company", id: i.c.id, field, value });
  return { message: r.message, ...creditsLine(r) };
}

export async function addPerson(
  ctx: Ctx,
  a: { company: string; seat_id?: string; name: string; title?: string; relationship?: string; email?: string; phone?: string; linkedin?: string },
): Promise<ToolOut> {
  const mv = await memberView(ctx.member);
  const i = companyInfo(mv, a.company);
  if (a.seat_id && !i.engs.some((e) => e.id === a.seat_id)) throw new ToolProblem("That seat isn't at this company. Use get_company to see its seats.");
  const person: Record<string, string> = { name: String(a.name ?? "") };
  for (const k of ["title", "email", "phone", "linkedin"] as const) if (a[k]) person[k] = String(a[k]);
  if (a.relationship) person.relationship = listValue("relationship", RELATIONSHIPS, a.relationship);
  const r = await act(ctx, { type: "addPerson", companyId: i.c.id, engagementId: a.seat_id ?? null, person });
  return { message: r.message, person_id: r.id, ...creditsLine(r) };
}

export interface SeatArgs {
  company?: string;
  website?: string;
  seat_id?: string;
  /** With seat_id: claim a seat Revenue Nomad found (claimable) as the member's own. */
  claim?: boolean;
  function?: string;
  role?: string;
  type?: string;
  status?: string;
  start?: string;
  end?: string;
  why_hired?: string;
  sourced?: string;
  pricing?: string;
  rate?: string;
  rate_visibility?: "members" | "benchmarks_only";
  hours?: string | number;
  revenue_then?: string;
  employees_then?: string;
  /** Several of WHY_NOW: a list, or one string with commas. */
  why_now?: string | string[];
  end_reason?: string;
  /** The member's own note (INTRO_FIELD): kept to them, never sent back by any tool. */
  introduced_by?: string;
}

const SEAT_PICKS: Record<string, readonly string[]> = {
  function: FUNCTIONS, type: ENGAGEMENT_TYPES, status: STATUSES, reason: HIRE_REASONS, sourced: SOURCED_VIA, pricing: PRICING_MODELS, revenue: RN_REVENUE, employees: RN_EMPLOYEES, endReason: END_REASONS,
};

function seatFields(a: SeatArgs): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, field] of Object.entries(SEAT_KEYS)) {
    if (field === "operator" || field === "posting" || field === "rate") continue;
    const raw = (a as Record<string, unknown>)[k];
    if (raw === undefined || raw === null || raw === "") continue;
    // Why now takes several: each one from the list.
    if (field === "whyNow") {
      const picks = (Array.isArray(raw) ? raw : String(raw).split(/\s*[,;]\s*/)).map((x) => String(x).trim()).filter(Boolean);
      if (picks.length) out[field] = picks.map((x) => listValue(k, WHY_NOW, x)).join(", ");
      continue;
    }
    out[field] = SEAT_PICKS[field] ? listValue(k, SEAT_PICKS[field], raw) : String(raw);
  }
  return out;
}

/** The pricing model sent with a seat, when it is one Merlin knows ("Hourly", "Monthly retainer", ...). */
const fieldsPricing = (a: SeatArgs): string | null => (typeof a.pricing === "string" && (PRICING_MODELS as readonly string[]).includes(a.pricing.trim()) ? a.pricing.trim() : null);

export async function addMySeat(ctx: Ctx, a: SeatArgs): Promise<ToolOut> {
  const mv = await memberView(ctx.member);
  const me = mv.view.me!;
  const fields = seatFields(a);
  const typed = a.rate !== undefined && a.rate !== null && String(a.rate).trim() ? String(a.rate).trim() : null;
  // One reader for every typed rate (lib/rates.ts): 5000, $5,000, 5k, $5k/mo, 5000/month, 150/hr, $150 an hour.
  const parsed = typed ? parseRate(typed, fieldsPricing(a)) : null;
  if (parsed && !parsed.ok) throw new ToolProblem(parsed.error);
  const rate = parsed?.ok ? parsed.value : null;
  if (rate && a.rate_visibility === "benchmarks_only") {
    const b = benchRead(rate, fieldsPricing(a));
    if (!b.ok) throw new ToolProblem(b.error);
  }
  if (rate && !a.rate_visibility)
    throw new ToolProblem(
      'Ask the member who can see this rate, then send rate_visibility. "members": members who open it see it on the seat. "benchmarks_only": it only counts in the rate benchmarks and is never shown with their name or the seat.',
    );
  const pricing = fields.pricing ?? null;
  // "Who introduced you": the member's own note, saved apart from the seat's facts and never sent back.
  const introNote = a.introduced_by !== undefined && a.introduced_by !== null && String(a.introduced_by).trim() ? String(a.introduced_by).trim() : null;
  const saveIntro = async (engagementId: string) => {
    if (!introNote) return null;
    const r = await act(ctx, { type: "fill", entity: "engagement", id: engagementId, field: "introducedBy", value: introNote });
    return r.message;
  };
  const shareBench = async (engagementId: string) => {
    if (!rate || a.rate_visibility !== "benchmarks_only") return null;
    const b = benchRead(rate, pricing);
    const kind = b.ok && b.kind === "hourly" ? "Hourly" : "Monthly retainer";
    const r = await act(ctx, { type: "benchRate", engagementId, pricing: kind, rate });
    return r.message;
  };

  if (a.seat_id) {
    // Facts on a seat already on file. Only its seat holder may add them (the app's rule): perform says so otherwise.
    const { e } = seatInfo(mv, a.seat_id);
    const msgs: string[] = [];
    let last: Awaited<ReturnType<typeof perform>> | null = null;
    const todo = Object.entries(fields);
    if (rate && a.rate_visibility === "members") todo.push(["rate", rate]);
    // A seat Revenue Nomad found, with nobody on it: claiming it makes it the member's, and then their facts go in.
    if (a.claim) {
      if (!e.claimable) throw new ToolProblem(e.yours ? "That seat is already the member's." : "Only a seat Revenue Nomad found that nobody has claimed can be claimed.");
      last = await act(ctx, { type: "claimSeat", engagementId: e.id });
      msgs.push(last.message);
    } else if (e.claimable) throw new ToolProblem("Nobody has claimed this seat yet. If it is the member's own, ask them, then send claim: true.");
    if (!todo.length && !rate && !a.claim && !introNote) throw new ToolProblem("Send at least one fact about the seat.");
    for (const [field, value] of todo) {
      last = await act(ctx, { type: "fill", entity: "engagement", id: e.id, field, value });
      msgs.push(last.message);
    }
    const intro = await saveIntro(e.id);
    if (intro) msgs.push(intro);
    const bench = await shareBench(e.id);
    if (bench) msgs.push(bench);
    return { message: msgs.join(" "), seat_id: e.id, ...(last ? creditsLine(last) : {}) };
  }

  if (!a.company) throw new ToolProblem("Send the company (its name, or the id from search_companies), or seat_id to add facts to a seat of yours already on file.");
  let name = String(a.company).trim();
  let website = a.website;
  const known = mv.byId.get(name);
  if (known) {
    if (known.c.hidden) throw new ToolProblem("That company is locked for you, so send its real name in company instead of the id.");
    name = known.c.name;
    website ??= shown(known.c.cells.website) ?? undefined;
  }
  if (!fields.function && !fields.role) throw new ToolProblem("Add the seat's function or its role too, so members can tell what the work was.");
  if (rate && a.rate_visibility === "members") fields.rate = rate;
  // The member names themselves as the seat holder: the only seat a member can add (SEAT_SELF_ONLY).
  const r = await act(ctx, {
    type: "add",
    company: name,
    ...(website ? { website } : {}),
    newEngagement: true,
    engagementFields: { ...fields, operator: me.name },
    operatorMemberId: "me",
    askSite: true,
  }).catch((e) => {
    throw e instanceof ToolProblem && asksForSite(e.message) ? new ToolProblem(`${e.message} Ask the member for it, then send it in website.`) : e;
  });
  const intro = r.id ? await saveIntro(r.id) : null;
  const bench = r.id ? await shareBench(r.id) : null;
  return { message: [r.message, intro, bench].filter(Boolean).join(" "), seat_id: r.id, ...creditsLine(r) };
}

export async function followCompany(ctx: Ctx, a: { company: string; on?: boolean }): Promise<ToolOut> {
  const mv = await memberView(ctx.member);
  const i = companyInfo(mv, a.company);
  const r = await act(ctx, { type: "follow", companyId: i.c.id, on: a.on !== false });
  return { message: r.message };
}

/* ---------- alerts ---------- */

/** A plan gate's words for the agent, with where the member can see Pro. */
const planWords = (said: string, origin: string) => (/part of Pro/.test(said) ? say(`${said} See Pro: ${upgradeUrl(origin, "claude_alerts")}`, said) : said);

export interface AlertArgs {
  action: "save" | "list" | "delete" | "update";
  id?: string;
  name?: string;
  function?: string;
  industry?: string[];
  employees?: string[];
  revenue?: string[];
  hq?: string;
  fractional_friendly?: boolean;
  /** A saved list's own fields (the app's lists, lib/mcp/alerts.ts): what it holds, its columns, its alert. */
  kind?: string;
  columns?: string[];
  /**
   * The list's alert, as the Alerts page sets it: on, what sets it off (triggers), how often (every),
   * and where (email, Slack, the bell). Given in part, the rest stays as it was. The same plan gate as
   * the app (lib/hunt.ts alertPlanProblem): on Free, as it happens and New decision maker are Pro's.
   */
  alert?: { on?: boolean; email?: boolean; slack?: boolean; bell?: boolean; triggers?: string[]; every?: string };
}

export async function alerts(ctx: Ctx, a: AlertArgs): Promise<ToolOut> {
  const mv = await memberView(ctx.member);
  const mine = (await connectorState()).alerts[ctx.member.id] ?? [];
  function* countSteps(x: SavedSearch): Steps<{ all: OpenRoles; week: number }> {
    const all = yield* roleSteps(mv, { function: x.function, industry: x.industry, employees: x.employees, revenue: x.revenue, hq: x.hq, fractional_friendly: x.fractionalFriendly });
    // A view saved in the app can also name several functions or countries.
    if (x.functions?.length || x.country?.length) all.roles = all.roles.filter(({ i, e }) => alertMatches(x, roleFacts(i, e)));
    const week = all.roles.filter((r) => r.at >= new Date(Date.now() - 7 * 86_400_000).toISOString()).length;
    return { all, week };
  }
  function* showSteps(xs: readonly SavedSearch[]): Steps<ToolOut[]> {
    const out: ToolOut[] = [];
    for (const x of xs) out.push(shownAs(x, yield* countSteps(x)));
    return out;
  }
  const show = async (...xs: SavedSearch[]) => inSteps(showSteps(xs), "mcp.roles");
  const shownAs = (x: SavedSearch, { all, week }: { all: OpenRoles; week: number }): ToolOut => {
    // The list fields are not criteria: they show on their own, and only on a list that has them (older searches read as before).
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { id, name, createdAt, place, email, kind, cols, starter, openedAt: _opened, alert, ...criteria } = x;
    return {
      id,
      name,
      criteria,
      saved: dayOfIso(createdAt),
      ...(place !== undefined ? { saved_in: "the Merlin app" } : {}),
      weekly_email: email !== false,
      ...(kind ? { kind } : {}),
      ...(cols?.length ? { columns: cols } : {}),
      ...(starter ? { made_for_you: true } : {}),
      ...(alert ? { alert: (({ on, triggers, every, email: byEmail, slack, bell }) => ({ on, triggers, every, email: byEmail, slack, bell }))(alertOf(x)) } : {}),
      open_now: all.roles.length,
      new_this_week: week,
    };
  };
  if (a.action === "list") {
    // Investors you work with alert on their own: a company one of them buys is a move the same day (signal investor-new-company).
    const firms = mv.view.me?.investors?.length ?? 0;
    return {
      saved_searches: await show(...mine),
      delivery: emailNote(mv),
      ...(firms ? { investor_alerts: { investors: firms, signals: ["investor-new-company", "investor-add-on"], note: "A company an investor the member works with buys shows as a High move the same day, in todays_moves and the morning email." } } : {}),
    };
  }
  if (a.action === "delete") {
    const gone = await updateConnector((c) => {
      const list = c.alerts[ctx.member.id] ?? [];
      const next = list.filter((x) => x.id !== a.id);
      c.alerts[ctx.member.id] = next;
      return next.length < list.length;
    });
    if (!gone) throw new ToolProblem("No saved search with that id. Use alerts with action list to see them.");
    return { message: "Deleted that saved search." };
  }
  if (a.action === "update") {
    // A saved search's list fields: what it holds, its columns, its alert. Its criteria stay as saved.
    const fields = cleanListFields({ kind: a.kind, cols: a.columns, alert: a.alert });
    if (!Object.keys(fields).length) throw new ToolProblem("Say what to change: kind, columns or alert.");
    // The app's own ops (lib/hunt.ts savedViewAction): "list" for the kind and columns, "alert" for the alert, with the
    // Alerts page's merge (given in part, the rest stays) and its plan gate. Both or neither are written.
    const after = await updateConnector((c, s) => {
      let list = c.alerts[ctx.member.id] ?? [];
      if (!list.some((x) => x.id === a.id)) return null;
      const now = new Date().toISOString();
      const noId = () => "";
      const { alert: _alert, ...rest } = fields; // eslint-disable-line @typescript-eslint/no-unused-vars
      if (Object.keys(rest).length) list = savedViewAction(list, { op: "list", id: a.id, list: { kind: a.kind, cols: a.columns } }, noId, now).list;
      let said = "";
      if (fields.alert) {
        const r = savedViewAction(list, { op: "alert", id: a.id, list: { alert: a.alert } }, noId, now, { free: onFreePlan(s, ctx.member.id) });
        list = r.list;
        said = r.message;
      }
      c.alerts[ctx.member.id] = list;
      return { view: list.find((x) => x.id === a.id)!, said };
    }).catch((e) => {
      if (e instanceof HuntError) throw new ToolProblem(planWords(e.message, ctx.origin));
      throw e;
    });
    if (!after) throw new ToolProblem("No saved search with that id. Use alerts with action list to see them.");
    return { message: after.said || `Updated "${after.view.name}".`, saved_search: (await show(after.view))[0] };
  }
  if (a.action !== "save") throw new ToolProblem('action is "save", "list", "update" or "delete".');
  const { criteria, problems } = cleanCriteria(a);
  if (problems.length) throw new ToolProblem(problems.join(". "));
  if (!Object.keys(criteria).length) throw new ToolProblem("Say what to look for: a function, an industry, a size, a revenue band or a place.");
  // One list with the app's saved views: a search the member has already is not saved twice (lib/hunt.ts sameView).
  const dup = sameView(mine, { place: null, criteria });
  if (dup) return { message: `You saved this search already, as "${dup.name}".`, saved_search: (await show(dup))[0], delivery: emailNote(mv) };
  if (mine.length >= ALERT_MAX) throw new ToolProblem(`You have ${ALERT_MAX} saved searches, which is the most. Delete one first.`);
  // Free keeps one saved view (lib/billing). Pro watches as many as they want.
  if (await savedViewsFull(ctx.member.id, mine.length))
    throw new ToolProblem(say(`On Merlin's Free plan you keep 1 saved search, and you have it. Pro watches as many markets as you want: ${upgradeUrl(ctx.origin, "claude_views")}`, "On Merlin's Free plan you keep 1 saved search, and you have it."));
  // Saved with its alert: the app's plan gate (as it happens and New decision maker are Pro's on Free).
  const asked = cleanListFields({ alert: a.alert }).alert;
  if (asked) {
    const gate = alertPlanProblem(alertOf({ alert: asked, ...criteria }), null, onFreePlan(await loadState(), ctx.member.id));
    if (gate) throw new ToolProblem(planWords(gate, ctx.origin));
  }
  const saved: SavedSearch = {
    id: `al_${randomBytes(6).toString("base64url")}`,
    name: String(a.name ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 100) || describeAlert(criteria),
    ...criteria,
    createdAt: new Date().toISOString(),
    // The list fields, when given: a list saved here reads in the app as one saved there.
    ...cleanListFields({ kind: a.kind, cols: a.columns, alert: a.alert }),
  };
  if (saved.alert) saved.email = saved.alert.on && saved.alert.email;
  await updateConnector((c) => {
    c.alerts[ctx.member.id] = [...(c.alerts[ctx.member.id] ?? []), saved].slice(-ALERT_MAX);
  });
  const { all } = await inSteps(countSteps(saved), "mcp.roles");
  return {
    message: `Saved "${saved.name}".`,
    saved_search: (await show(saved))[0],
    open_now: all.roles.slice(0, 5).map(({ i, e }) => roleOut(i, e, mv)),
    delivery: emailNote(mv),
  };
}

/* ---------- [google network] the member's own network, from their own Claude (lib/google) ---------- */

/** save_my_network: conclusions from the member's own inbox, read by their own Claude. Private, no credits. */
export async function saveMyNetwork(ctx: Ctx, a: { entries: unknown }): Promise<ToolOut> {
  try {
    return await saveFromClaude(ctx.member, a.entries, Date.now(), ctx.via ?? null);
  } catch (e) {
    if (e instanceof NetworkProblem) throw new ToolProblem(e.message);
    throw e;
  }
}

/** my_network: the member's own network on Merlin, companies with warmth. Never anyone else's, never the people. */
export async function myNetwork(ctx: Ctx): Promise<ToolOut> {
  try {
    return await myNetworkForClaude(ctx.member, Date.now(), 100, await leftOutNow());
  } catch (e) {
    if (e instanceof NetworkProblem) throw new ToolProblem(e.message);
    throw e;
  }
}

/* ---------- your writing voice and today's moves (lib/voice.ts, lib/moves.ts, lib/movesView.ts) ---------- */

/**
 * save_my_voice: how the member writes, as style conclusions their own Claude drew from their own
 * sent mail. Checked like the app's own save (one value from each list, no other field, phrases
 * that are short and clean), shown back first, and kept only once the member agreed. Never message
 * text: a field that isn't on the list, or a phrase that reads like mail, refuses the call. The
 * voice comes as one object so a field that isn't on the list reaches this check (the connector's
 * own schema would drop it unseen at the top level).
 */
/**
 * set_up_my_merlin (owner decision 2026-12-03): the member's own AI app drafts their set-up from what it
 * knows about their work. A draft only: Merlin's set-up screen shows it and saves nothing until the
 * member says Looks right. Only values on Merlin's lists, company names or websites and a title.
 */
export async function setUpMyMerlin(ctx: Ctx, a: Record<string, unknown>): Promise<ToolOut> {
  if (await setupDone(ctx.member.id))
    return { saved: false, note: "The member finished set-up already. They change their ideal client and preferences in Settings on Merlin, and add a seat with add_my_seat. Nothing was saved." };
  let out;
  try {
    out = cleanSetupDraft(Object.fromEntries(Object.entries(a ?? {}).filter(([, v]) => v !== undefined)));
  } catch (e) {
    if (e instanceof DraftProblem) throw new ToolProblem(e.message);
    throw e;
  }
  await saveSetupDraft(ctx.member.id, out.draft);
  return {
    saved: true,
    draft: Object.fromEntries(draftRows(out.draft)),
    ...(out.dropped.length ? { left_out: out.dropped } : {}),
    note: "Saved as a draft only. Tell the member to go back to Merlin: the set-up screen fills in by itself, and they check every part there. Nothing reaches their profile until they say Looks right.",
  };
}

export async function saveMyVoice(ctx: Ctx, a: { voice?: unknown; member_agreed?: unknown }): Promise<ToolOut> {
  const raw = a?.voice;
  const member_agreed = a?.member_agreed;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new ToolProblem(`Send the voice as one object with: ${VOICE_FIELDS.join(", ")}. Nothing was saved.`);
  let style;
  try {
    style = cleanVoice(raw);
  } catch (e) {
    if (e instanceof VoiceProblem) throw new ToolProblem(e.message);
    throw e;
  }
  const reads = Object.fromEntries(voiceRows(style, ctx.member.name));
  if (member_agreed !== true)
    return {
      saved: false,
      voice: reads,
      next: "Nothing is saved yet. Show the member this summary of how they write, in plain words, and ask if it's right. Call save_my_voice again with the same values and member_agreed: true only after they say yes.",
    };
  try {
    await saveVoice(ctx.member.id, raw, "claude");
  } catch (e) {
    if (e instanceof VoiceProblem) throw new ToolProblem(e.message);
    throw e;
  }
  return {
    saved: true,
    voice: reads,
    note: "Saved for the member only: style conclusions, no message text. The notes Merlin drafts for their moves are now written this way. They can edit or remove it in Your profile on Merlin.",
  };
}

/**
 * my_pipeline: the member's own pipeline, as Merlin moved it (from their notes and messages on
 * Merlin, their calendar, and their Gmail headers when connected), with the follow-ups due and
 * their intros. A company is named only where the member can see it. A person from the member's
 * Google account is never named or titled here ("the person you know there"), as todays_moves holds.
 * Only ever their own; nothing here spends or earns a credit.
 */
export async function myPipeline(ctx: Ctx): Promise<ToolOut> {
  const v: PipelineView | null = await pipelineViewFor(ctx.member.token);
  if (!v) throw new ToolProblem("The member is signed out of Merlin.");
  const due = await dueFollowUpsFor(ctx.member.id, Date.now(), "merlin");
  const who = (to: PipelineView["entries"][number]["to"], channel: PipelineView["entries"][number]["channel"]) =>
    to.google ? "the person you know there" : whoWords({ name: to.name, role: to.role }, channel, "merlin");
  return {
    entries: v.entries.map((e) => ({
      entry_id: e.id,
      company_id: e.company,
      company: e.name ?? "Locked company",
      stage: STAGE_WORDS[e.stage],
      ...(e.how ? { how_merlin_knows: e.how } : {}),
      channel: CHANNEL_WORDS[e.channel],
      to: who(e.to, e.channel),
      dates: Object.fromEntries(Object.entries(e.dates).map(([k, d]) => [STAGE_WORDS[k as keyof typeof STAGE_WORDS], String(d).slice(0, 10)])),
      ...(e.next ? { next_step: e.next } : {}),
      // A late reminder the member hid on Home stays out here too, until the deal's next move changes.
      ...(e.due && !e.lateOff ? { follow_up_due: e.due } : {}),
      follow_ups_sent: e.follow,
      ...(e.notes.length ? { notes: e.notes.map((n) => ({ at: n.at.slice(0, 10), text: n.text })) } : {}),
      log: e.log.slice(-10).map((l) => `${l.at.slice(0, 10)}: ${l.text}`),
      ...(e.won ? { won: { rate: e.won.project ? `$${e.won.rate} once` : e.won.pricing === "hourly" ? `$${rateText(e.won.rate)}/hr` : `$${e.won.rate}/mo`, ...(e.won.hours ? { hours_a_week: e.won.hours } : {}), ...(e.won.project ? {} : { month_value: monthWords(e.won.monthly) }), ...(typeof e.won.total === "number" ? { total_for_term: `$${e.won.total.toLocaleString("en-US")}`, schedule: (e.won.schedule ?? []).map((p) => ({ months: p.from === p.to ? `${p.from}` : `${p.from} to ${p.to}`, a_month: `$${p.amount.toLocaleString("en-US")}` })), ...(e.won.once ? { one_time_fees: `$${e.won.once.toLocaleString("en-US")}` } : {}) } : {}), through_merlin: e.won.merlin } } : {}),
      ...(e.intro ? { intro: { by: e.intro.member ? e.intro.by : "someone the member knows", status: e.intro.status } } : {}),
      ...(e.lead ? { passed_by_peer: firstOrFormer(e.lead.by) } : {}),
    })),
    follow_ups_due: due.map((f) => ({ entry_id: f.entryId, company_id: f.companyPub, follow_up: f.title, line: f.line, due: f.due })),
    intros: v.intros.map((i) => ({
      intro_id: i.id,
      ...(i.side === "of-you" ? { asked_of_you_by: i.who } : { introducer: i.member ? i.who : "someone the member knows" }),
      company: i.company ? i.name ?? "Locked company" : "no company named",
      status: i.status,
      asked: i.askedAt.slice(0, 10),
      ...(i.won ? { led_to_a_win: true } : {}),
    })),
    counts: Object.fromEntries(Object.entries(v.counts).map(([k, n]) => [STAGE_WORDS[k as keyof typeof STAGE_WORDS], n])),
    won_month_value: monthWords(v.wonMonthly),
    merlin_sees: v.sees.gmail ? "notes and messages on Merlin, the calendar and Gmail headers" : v.sees.calendar ? "notes and messages on Merlin and the calendar (Gmail isn't connected, so replies by email aren't seen)" : "notes and messages on Merlin",
    how_to_use:
      "This is the member's own pipeline. Merlin moves the stages it can see: a lead a peer passed waits at Target until the member writes to them, Sent when a drafted note or a message goes out, Replied when an email comes in from the company (when Gmail is connected) or they reply on Merlin, Meeting from the calendar, Proposal and Won from a proposal, and Went quiet after the follow-ups go unanswered where a reply could have been seen. Without Gmail a deal stays at Sent and its next step asks whether they replied by email. The member can move any deal to any stage but Went quiet by hand, mark it Lost or Not now, reopen it, or add a note: update_pipeline does that, only when the member asks. Never guess a locked company's name, and never name the person you know there: their name is on Merlin. Nothing here costs a credit.",
  };
}

/** The stage update_pipeline's move takes, from its words ("Replied") or its key ("replied"). "To reach out", the old name of Target, still works. Went quiet is Merlin's alone. */
const MOVE_BY_WORDS: Record<string, MoveStage> = Object.fromEntries([...MOVE_STAGES.flatMap((st) => [[STAGE_WORDS[st].toLowerCase(), st], [st, st]]), ["to reach out", "reach"]]);

/** update_pipeline: the member's own changes to an entry: move it to a stage by hand, Lost or Not now, reopen it, or a private note. Merlin moves what it sees. */
export async function updatePipeline(ctx: Ctx, a: { entry_id?: string; company_id?: string; action?: string; stage?: string; note?: string }): Promise<ToolOut> {
  const v = await pipelineViewFor(ctx.member.token);
  if (!v) throw new ToolProblem("The member is signed out of Merlin.");
  const e = v.entries.find((x) => (a.entry_id && x.id === a.entry_id) || (!a.entry_id && a.company_id && x.company === a.company_id));
  if (!e) throw new ToolProblem("That isn't in the member's pipeline. Call my_pipeline for the entry ids.");
  const what = String(a.action ?? "");
  const to = MOVE_BY_WORDS[String(a.stage ?? "").trim().toLowerCase()];
  if (what === "move" && !to) throw new ToolProblem("For move, give stage: one of Target, Sent, Replied, Meeting, Proposal, Won, Lost or Not now. Went quiet is Merlin's alone.");
  // A win has its own terms and seat: only reopening takes it back, never a move the member didn't see it lose them by.
  if (pipe2On() && e.stage === "won" && (what === "move" ? to !== "won" : what === "lost" || what === "not_now")) throw new ToolProblem("That deal is won. Use reopen to take the win back, only when the member asks.");
  const act: Action | null =
    what === "move"
      ? { type: "pipeline.move", id: e.id, stage: to!, from: e.stage }
      : what === "lost"
        ? { type: "pipeline.close", id: e.id, stage: "lost" }
        : what === "not_now"
          ? { type: "pipeline.close", id: e.id, stage: "notnow" }
          : what === "reopen"
            ? { type: "pipeline.reopen", id: e.id, from: e.stage }
            : what === "note"
              ? { type: "pipeline.note", id: e.id, text: String(a.note ?? "") }
              : null;
  if (!act) throw new ToolProblem("action is one of move (with stage), lost, not_now, reopen or note.");
  try {
    const r = await perform(ctx.member.token, act, ctx.origin);
    const now = r.pipeline?.entries.find((x) => x.id === e.id);
    return { ok: true, message: r.message, entry_id: e.id, company: e.name ?? "Locked company", ...(now ? { stage: STAGE_WORDS[now.stage] } : {}) };
  } catch (err) {
    if (err instanceof ActionError) throw new ToolProblem(err.message);
    throw err;
  }
}

/** my_voice: the member's saved writing voice, or that there is none. Only ever their own. */
export async function myVoice(ctx: Ctx): Promise<ToolOut> {
  const v = await voiceOf(ctx.member.id);
  if (!v) return { saved: false, note: "No writing voice saved yet. The member can set one by hand in Your profile on Merlin, or describe how they write and ask to save it: save_my_voice shows them the summary first. Merlin never reads their email." };
  return { saved: true, voice: styleOf(v), reads: Object.fromEntries(voiceRows(v, ctx.member.name)), saved_at: v.at, saved_by: v.by === "claude" ? "the member's Claude" : "the member, by hand" };
}

/**
 * todays_moves: the member's moves for today as Home shows them (the same three, the same order,
 * built by the same functions), each with the facts a note may use: what the app's note sheet
 * uses, and nothing locked. The address of someone they know stays on Merlin.
 *
 * Someone the member knows who came from their Google account (KnowPerson.google: Calendar,
 * Contacts or Gmail among their sources) never leaves Merlin here, the line my_network holds for
 * people: no name, title, counts or last-met date, in the way in, the move's words, the note's
 * facts or a draft. Their warmth and whether they decide stay, and the answer says the name and the
 * drafted note are on Merlin's Home. Someone only the member's own Claude saved is given as before.
 */
/** Said in place of a Google-sourced person. */
const ON_HOME = "Their name and the drafted note are on Merlin's Home. This person comes from the calendar and contacts the member connected to Merlin, so Merlin shows them to the member there and doesn't pass their name, title or history on here.";
/**
 * A note's "to" when the person stays on Merlin. (What this tool answers says "the calendar and
 * contacts the member connected" and not the provider's name: a fixed line must not carry a word
 * that is also a company's name, which may be locked for the member. The connector's checks read
 * every answer for such names.)
 */
const NAME_PLACEHOLDER = "[their first name]";
export async function todaysMoves(ctx: Ctx): Promise<ToolOut> {
  const mv = await movesFor(ctx.member.token, { without: await leftOutNow() });
  if (!mv) throw new ToolProblem("The member is signed out of Merlin.");
  const voice = await voiceOf(ctx.member.id);
  const base = publicBase() ?? ctx.origin;
  // The read at each move's company: the same lines as the company page (readOut).
  const view = await memberView(ctx.member).catch(() => null);
  noteShown(ctx.member.token, mv.moves.map((m) => m.id));
  const moves = mv.moves.map((m, k) => {
    const row = mv.wire.list[k].row;
    const ci = view?.byId.get(m.id) ?? null;
    const facts = noteFacts(m, row, mv.me, base);
    const way = m.way;
    // Someone from the member's Google account: nothing of theirs goes out, and the move's words are said without them.
    const kept = way.kind === "know" && way.person.google;
    const words = kept ? moveWithoutPerson(m, mv.me) : { title: m.title, line: m.line };
    return {
      company_id: m.id,
      company: m.name ?? "Locked company",
      ...(m.hidden ? { locked: true } : {}),
      about: m.facts,
      status: m.hiring ? "Hiring now: an open role" : `Likely to hire${m.band ? ` · ${m.band}` : ""}`,
      why_now: m.why,
      // The signal behind the move, e.g. "investor-new-company" (a firm the member works with bought the company).
      ...(row.kinds?.[0] ? { signal: row.kinds[0], signal_label: radarKindLabel({ kind: row.kinds[0], headline: "" }) } : {}),
      way_in:
        way.kind === "know" && kept
          ? {
              kind: "someone the member knows",
              decision_maker: way.person.dm,
              warmth: way.person.warmth,
              person: ON_HOME,
              from: "the calendar and contacts the member connected to Merlin",
            }
          : way.kind === "know"
          ? {
              kind: "someone the member knows",
              name: way.person.name,
              title: way.person.title,
              decision_maker: way.person.dm,
              warmth: way.person.warmth,
              relationship: knowLine(way.person),
              from: "what the member's own Claude saved to their network on Merlin",
            }
          : way.kind === "buyer"
            ? {
                kind: "the buyer: a decision maker on file",
                who: buyerWhat(way),
                ...(way.rel ? { relationship: way.rel } : {}),
                name: way.name ?? (m.hidden ? "on file, opens with the company" : lockSay(LOCKED_PERSON, IN_THE_APP)),
                ...(way.name && way.title ? { title: way.title } : {}),
                ...(!m.hidden && lockSay(true, false) && (!way.name || way.email === "locked") ? { unlock: { entity: "person", id: way.personId, field: way.name ? "email" : "name" }, opens: way.name ? `their email, ${CONTACT_SAY}` : "their name and title, 1 credit" } : {}),
                email: way.email === "locked" ? `on file, ${lockSay(`${CONTACT_SAY}${m.hidden ? `, once the company is open (${COMPANY_PRICE_SAY})` : ""}`, "locked")}. The address stays on Merlin: the member sends from their own mail.` : way.email ? "on file and unlocked: on Merlin's Home, where the member sends from their own mail" : "none on file",
              }
            : way.kind === "holder"
            ? {
                kind: way.now ? "the fractional who holds the seat now: a peer to say hello to, never asked for an introduction" : way.undated ? "a fractional who held the seat, with no dates on file: a peer to say hello to, never asked for an introduction" : "the fractional who held a seat",
                seat: [way.role ? seatTitle(way.role, way.fn) : null, way.fn].filter(Boolean).join(", ") || "A fractional seat",
                name: way.name ?? (m.hidden ? "on file, opens after the company" : lockSay(LOCKED, IN_THE_APP)),
                ...(way.name ? { on_merlin: way.member } : {}),
              }
            : way.kind === "role"
              ? {
                  kind: "an open role",
                  title: way.title,
                  ...(way.since ? { listed: way.since } : {}),
                  ...(way.noLink ? { posting_note: NO_LINK } : {}),
                  posting: way.noLink ? null : way.posting === "locked" ? lockSay(LOCKED_ROLE, IN_THE_APP) : way.posting ?? (m.hidden ? "opens with the company" : "No posting link on file"),
                  ...creditOf(way.posting),
                }
              : { kind: "nothing on file yet", next: "The member can add who they know there on Merlin and earn a credit." },
      // Nobody who decides is on file: where the member can look (links out, nothing Merlin read from them).
      ...(m.find ? { find_the_buyer: findOut(m.find) } : {}),
      your_move: words.title,
      how: words.line,
      ...(ci && view ? readOutNoPeople(ci, view, row) : {}),
      // Only when there is something to write: a locked company or a locked seat holder has no note yet.
      ...(facts
        ? {
            note: {
              to: kept ? NAME_PLACEHOLDER : facts.to?.name ?? null,
              situation:
                facts.kind === "know"
                  ? "A note to someone the member knows there"
                  : facts.kind === "knowHolder"
                    ? (way.kind === "know" && way.person.seat?.now)
                      ? "A friendly note to someone the member knows who holds a seat there now: how it is going and an offer of help, never a request for an introduction"
                      : way.kind === "know" && way.person.seat?.undated
                      ? "A friendly note to someone the member knows who held a seat there, with no dates on file: how it was and an offer of help, never a request for an introduction"
                      : "A note to someone the member knows who held a seat there, asking what it was like and for an introduction"
                  : facts.kind === "buyer"
                    ? "A first note to the decision maker on file, from the pattern the company fits"
                  : facts.kind === "roleCold" && facts.to
                    ? "A reply to the open role, to the decision maker on file"
                  : facts.kind === "intro"
                    ? "Asking someone the member knows for an introduction"
                    : facts.kind === "holderMessage"
                      ? way.kind === "holder" && way.now
                        ? "A hello to the fractional who holds the seat now (sent on Merlin, or by email): never a request for an introduction"
                        : way.kind === "holder" && way.undated
                        ? "A hello to a fractional who held the seat, with no dates on file (sent on Merlin, or by email): never a request for an introduction"
                        : "A first message to the fractional who held the seat (sent on Merlin, or by email)"
                      : facts.kind === "holderInvite"
                        ? "An invite to Merlin, with the seat's claim link"
                        : "A reply to the open role",
              facts: {
                company: facts.company,
                ...(facts.saw ? { what_happened: facts.saw } : {}),
                ...(facts.since && !kept ? { last_met: facts.since } : {}),
                ...(facts.seat ? { seat: facts.seat } : {}),
                ...(facts.role ? { open_role: facts.role } : {}),
                ...(facts.link ? { claim_link: facts.link } : {}),
                ...(facts.pattern
                  ? {
                      company_pattern: {
                        industry: facts.pattern.industry,
                        revenue: facts.pattern.revenue,
                        hired: facts.pattern.hired ? hiredWords(facts.pattern.hired.role, facts.pattern.hired.fn).replace(/^their /, "a ") : null,
                        no_fractional_seat_in_member_function: facts.pattern.gap,
                        // Only then may a note say they have no leader there: their team page was read and names nobody.
                        team_page_names_no_leader_in_member_function: facts.pattern.noLeader,
                      },
                    }
                  : {}),
                member: { first_name: facts.me.first, works_as: facts.me.as, ...(facts.me.clients ? { works_with: facts.me.clients } : {}) },
              },
              // Merlin's own draft greets them by name and says when they last met: for someone from Google it stays on Home.
              ...(kept
                ? { drafting: `Merlin's own draft is on Merlin's Home, with their name. Here, write it with ${NAME_PLACEHOLDER} where the name goes, and the member fills it in.` }
                : ((d) => (d.gate ? { not_enough: { title: d.gate.title, missing: d.gate.missing, fixes: d.gate.fixes.map((x) => x.label) } } : { merlin_draft: { subject: d.subject, body: d.body } }))(draftNote(facts, voice))),
            },
          }
        : {}),
    };
  });
  return {
    moves,
    // Free gets one move (owner, Dec 16, 2026): today's free move alone, and one line on what Pro opens.
    ...(mv.wire.more && !isPlain() ? { pro: `${MORE_MOVES_LINE} See Pro: ${upgradeUrl(base, "claude_moves")}` } : {}),
    moves_done_this_month: mv.wire.month,
    ...(voice ? { voice: styleOf(voice) } : { voice: "None saved. The member can set one in Your profile on Merlin, or ask to save one with save_my_voice." }),
    how_to_use: sendWords(
      "These are the member's moves on Merlin's Home today, best first. For a move with a note you can draft it in the member's voice (my_voice), from note.facts only: never add a company fact, a name, a rate or a contact detail that isn't in them, and never guess the name of a locked company or a locked seat holder. Where a move's way_in has no name and says the person is on Merlin's Home, they come from the calendar and contacts the member connected to Merlin: Merlin shows their name, title and history to the member in the app and doesn't pass them on here, so don't guess or look them up; help with the wording, leave [their first name] where the name goes, and point the member to Home for the name and Merlin's own draft. The member sends each note themselves, from their own mail or on Merlin. Merlin never sends for them, and neither should you unless they ask you to in their own mail tool. Done and Snooze are theirs to press on Merlin.", ctx.send),
  };
}
