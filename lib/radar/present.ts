/**
 * A signal as a member is shown it: the one place that decides what a card reveals. Pure.
 *
 * Every member gets every signal. A company's name is locked for everyone until they unlock it,
 * so a card names the company only when the member's own table shows it (`visible`, the table's
 * identityHidden rule). A company locked for them reads by its free facts: the size band,
 * industry, state or region and country, the function hired or the role's title (with the
 * company's name and site cut out of it, and dropped for "Fractional <function> role" when a word
 * of the company's name is still in it), and the revenue band. No person is ever named: not the
 * seat holder, not anyone at the company. Every card links to the day's companies in the app
 * (radarPath), where each locked one unlocks right on its row. Only a card that names its company
 * also carries its record (`place`, for Slack), and only one the member's table shows its logo: a
 * locked company's card never has a record id, a link to it or a logo.
 */
import { isNewRole } from "../roleDates";
import { roleLabel, untitledRole, type RoleWork } from "../roleWork";
import { STRENGTH_WORD, type RadarBand, type RadarCard, type RadarDay, type RadarKind, type RadarSigView, type SigFacts } from "./types";
import type { RawSignal } from "./signals";
import { monthWords } from "./predict";
import { waveWhat } from "./wave1";
import { LEADER_LEVELS, roleLabel as leaderJob, type LeaderLevel } from "../leaders/types";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Oct 3" from "2026-10-03". Empty with no day. */
const shortDay = (d: string | null | undefined) => (d && /^\d{4}-\d{2}-\d{2}/.test(d) ? `${MON[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}` : "");
/** A departure's earlier sighting: " it listed Oct 3", so the line carries both reads (the signal's own day is the later one). */
const listedOn = (sig: { gone?: { seenAt?: string } }) => (sig.gone?.seenAt ? ` it listed ${shortDay(sig.gone.seenAt)}` : "");
/** The day a read of the page had them no longer, beside the last day it had them. */
const goneBy = (sig: { happened?: string; gone?: { seenAt?: string } }) => (sig.gone?.seenAt && sig.happened ? `, gone by ${shortDay(sig.happened)}` : "");
import { withCommas } from "../withCommas";
import { dayWords } from "../investors/types";

/** A signal as a member gets it: why it is theirs, and (scored) its band and why-now. */
export type MemberSignal = RawSignal & { why: string; band?: RadarBand; whyNow?: string; follows?: string };

/**
 * An investor signal in words, with the company as `who` (its name, or described for a member who can't see it) and
 * the add-on company the same way (`addOnWho`). The firm is named only to a member who works with it (`follows`):
 * "Northfield Capital added Acme Polymers to its portfolio on Dec 12".
 */
function investorWords(sig: MemberSignal, who: string, addOnWho: string): string {
  const x = sig.inv;
  const on = x?.day ? ` on ${dayWords(x.day)}` : "";
  if (sig.kind === "investor-add-on") return sig.follows && x ? `${cap(who)} added ${addOnWho} under ${x.firm}${on}` : `${cap(who)} added ${addOnWho} under the same owner${on}`;
  const as = x?.deal === "platform" ? " as a platform" : "";
  return sig.follows && x ? `${x.firm} added ${who} to its portfolio${as}${on}` : `${cap(who)} joined a private equity or venture portfolio${as}${on}`;
}

const SHORT_COUNTRY: Record<string, string> = { "United States": "US", "United Kingdom": "UK" };
const an = (word: string) => (/^[aeiou]/i.test(word) && !/^(one|uni|use|eu)/i.test(word) ? "an" : "a");
const cap = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);

/** "Texas, US", "Ontario, Canada", "US", or null. Never a city. */
export function placeWords(co: { country: string | null; region: string | null }): string | null {
  if (!co.country) return null;
  const c = SHORT_COUNTRY[co.country] ?? co.country;
  return co.region ? `${co.region}, ${c}` : c;
}

/** The free facts on file, in the card's order: size band, industry, place, revenue band. */
export function factsOf(co: RawSignal["co"]): string[] {
  return [co.employees ? `${co.employees} people` : null, co.industry, placeWords(co), co.revenue ? `${co.revenue} revenue` : null].filter((x): x is string => !!x);
}

/** Words of a company's name long enough to give it away ("Acme Robotics" -> acme, robotics). */
const nameWords = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !GENERIC.has(w));
/** Words common in company names and in titles alike: their presence in a title gives nothing away. */
const GENERIC = new Set(["group", "company", "holdings", "global", "partners", "solutions", "services", "systems", "technologies", "technology", "labs", "health", "capital", "ventures", "consulting", "marketing", "sales", "growth", "revenue", "finance", "operations", "people", "product", "brands", "digital", "media", "software", "data", "fractional", "head", "lead", "chief", "officer", "director", "president"]);

/** A role title safe for a company the member can't see: no word of the company's name left in it. */
export function safeTitle(title: string | null, companyName: string, fn: string | null, work?: RoleWork | null): string {
  const fallback = untitledRole(fn, work);
  if (!title) return fallback;
  const t = title.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
  return nameWords(companyName).some((w) => new RegExp(`(^|[^a-z0-9])${w}($|[^a-z0-9])`).test(t)) ? fallback : title;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** A hire this many months old or more is no "just hired". */
export const JUST_MONTHS = 2;
/** Months from a start month ("2025-11") to a time, in UTC. */
const monthsSince = (ym: string, ms: number) => {
  const d = new Date(ms);
  return d.getUTCFullYear() * 12 + d.getUTCMonth() - (Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1);
};

/**
 * An adjacent hire's own date, honestly: "just hired a fractional Marketing leader" only when it
 * started in the last JUST_MONTHS; else "hired a fractional Marketing leader in Dec 2025", with
 * "· newly added to Merlin" when the seat is old but came into Merlin in the last 30 days.
 */
export function hiredWords(sig: Pick<MemberSignal, "fn" | "ym" | "addedMs" | "atMs" | "reopen" | "standing">, nowMs = Date.now()): string {
  const fn = sig.fn ?? "";
  const ym = sig.ym && /^\d{4}-\d{2}$/.test(sig.ym) ? sig.ym : null;
  if (!ym) return `hired a fractional ${fn} leader`;
  const ago = monthsSince(ym, nowMs);
  const later = !!sig.reopen || !!sig.standing;
  if (ago < JUST_MONTHS && !later) return `just hired a fractional ${fn} leader`;
  const when = `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
  const added = sig.standing ? undefined : sig.addedMs ?? (sig.reopen ? undefined : sig.atMs);
  const fresh = added !== undefined && nowMs - added <= 30 * 24 * 60 * 60 * 1000;
  return `hired a fractional ${fn} leader in ${when}${fresh && ago >= JUST_MONTHS ? " · newly added to Merlin" : ""}`;
}

/** What a sales build posted: how many, never "its first": a count of the open jobs says nothing of who was hired before. */
const salesRoles = (sig: Pick<RawSignal, "build">) =>
  !sig.build ? "full-time sales roles" : sig.build.to === 1 ? "a full-time sales role" : `${sig.build.to} full-time sales roles`;

export interface CardContext {
  /** The member's table shows this company (identityHidden is false for them). */
  visible: (companyId: string) => boolean;
  /** An opaque id for a signal key, per member. */
  cardId: (key: string) => string;
  /** An opaque id for a company, per member (never its public id). */
  coId: (companyId: string) => string;
  /** The day's companies in the app (radarPath). */
  url: string;
  /**
   * The member's own table shows this company (not only a Trial or Pro name on the card). Left
   * out: the same as `visible`.
   */
  known?: (companyId: string) => boolean;
  /** A named company's record in the app ("/?c=<public id>"), or null. Only asked for a company the card names. */
  place?: (companyId: string) => string | null;
  /** A public https logo for a known company, or null. Only asked for a company the member's table shows. */
  logo?: (companyId: string) => string | null;
  /**
   * How a company the member doesn't know yet opens from Crystal Ball: "free" (Trial and Pro, any
   * Crystal Ball company), "one" (Free: Today's first move, in full), null (its unlock, as anywhere). Left out: null.
   */
  opens?: (companyId: string) => "free" | "one" | null;
  /** The company's record opened from this day's Crystal Ball (radarOpenPath): the email's card links. Left out: none. */
  open?: (companyId: string) => string | null;
}

/** "a Software company", "an E-commerce company", or "a company that fits your ideal client". */
const someCompany = (industry: string | null) => (industry ? `${an(industry)} ${industry} company` : "a company that fits your ideal client");

/** "raised a Series A ($12M)", or from a filing "raised about $5M (SAFE, SEC filing, Oct 2026)". */
const raised = (sig: MemberSignal) =>
  sig.fundNote
    ? `raised ${sig.amount ?? "money"} (${[sig.round, sig.fundNote].filter(Boolean).join(", ")})`
    : `raised ${sig.round ? `a ${sig.round}` : "money"}${sig.amount ? ` (${sig.amount})` : ""}`;

export function cardOf(sig: MemberSignal, ctx: CardContext): RadarCard {
  const seen = ctx.visible(sig.companyId);
  const who = seen ? sig.co.name : sig.kind === "role" ? "a company that's hiring now" : someCompany(sig.co.industry);
  const fn = sig.fn ?? "";
  const title = seen ? sig.title || untitledRole(sig.fn, sig.work) : safeTitle(sig.title, sig.co.name, sig.fn, sig.work);
  let headline: string;
  switch (sig.kind) {
    case "adjacent":
      headline = `${cap(who)} ${hiredWords(sig)}`;
      break;
    case "role":
      headline = `${roleNoun(sig)}: ${title}, at ${who}`;
      break;
    case "seat":
      headline = `A fractional ${fn} seat just ended at ${who}`;
      break;
    case "funding":
      headline = `${cap(who)} ${raised(sig)}`;
      break;
    case "sales-build":
      headline = `${cap(who)} posted ${salesRoles(sig)}`;
      break;
    case "departure":
      headline = `${cap(who)} no longer lists ${sig.fn === "Executive" ? "its CEO" : `a ${fn} leader`}`;
      break;
    case "tenure":
      headline = `${cap(who)}'s fractional ${fn} seat is ${sig.tenure?.months ?? 12} months in`;
      break;
    case "rehire":
      headline = `${cap(who)} ended a fractional ${fn} seat${sig.ended ? ` in ${monthWords(sig.ended.end)}` : ""}`;
      break;
    case "arrival":
    case "team-build":
    case "headcount":
    case "gap":
      headline = `${cap(who)} ${lowerFirst(signalWords(sig, title))}`;
      break;
    case "investor-new-company":
    case "investor-add-on": {
      // The add-on company is named only when the member may see it too; else described.
      const add = sig.inv?.addOn;
      headline = investorWords(sig, who, add && ctx.visible(add.companyId) ? add.name : "another company");
      break;
    }
    default:
      // The first wave: the finding's own words, with a title only as the card may show it.
      headline = `${cap(who)} ${waveWhat(sig.w ?? { what: "changed", alt: "" }, waveTitle(sig, seen))}`;
      break;
  }
  // A locked company is never linked, never pictured: only a company the card names has a place, only one the member knows a logo.
  const known = seen && (ctx.known ? ctx.known(sig.companyId) : true);
  const place = seen ? ctx.place?.(sig.companyId) ?? null : null;
  const logo = known ? ctx.logo?.(sig.companyId) ?? null : null;
  const opens = known ? null : ctx.opens?.(sig.companyId) ?? null;
  const open = ctx.open?.(sig.companyId) ?? null;
  return {
    id: ctx.cardId(sig.key),
    co: ctx.coId(sig.companyId),
    kind: sig.kind,
    headline,
    facts: factsOf(sig.co),
    why: sig.why,
    ...(sig.band ? { band: sig.band } : {}),
    ...(sig.whyNow ? { whyNow: sig.whyNow } : {}),
    company: seen ? sig.co.name : null,
    ...(seen ? {} : { locked: true }),
    url: ctx.url,
    at: sig.at,
    subject: cap(who),
    signal: signalWords(sig, title),
    about: aboutOf(sig.co),
    ...(place ? { place } : {}),
    ...(open ? { open } : {}),
    ...(known ? { known: true } : {}),
    ...(opens ? { opens } : {}),
    ...(logo && /^https:\/\/[^\s<>|]+$/.test(logo) ? { logo } : {}),
  };
}

/** The free facts on file, each by name: the card's `about`. */
export function aboutOf(co: RawSignal["co"]): NonNullable<RadarCard["about"]> {
  const place = placeWords(co);
  return {
    ...(co.industry ? { industry: co.industry } : {}),
    ...(co.employees ? { size: `${co.employees} people` } : {}),
    ...(place ? { hq: place } : {}),
    ...(co.revenue ? { revenue: co.revenue } : {}),
  };
}

/**
 * What happened, as a sentence without the company (the post sets the company above it): "No
 * longer lists a Sales leader", "New open role: Fractional VP Sales". `title` is the role's title
 * as the card may show it (safeTitle for a company locked for the member).
 */
/** "New open role" only while the posting is under NEW_ROLE_DAYS old (its posting day, else the day Merlin first saw it); after that "Open role". */
export const roleNoun = (sig: Pick<MemberSignal, "happened" | "title" | "work">, nowMs = Date.now()) => roleLabel(sig.title, sig.work, isNewRole(sig.happened, null, nowMs));

/** A first-wave finding's title as a card may show it: none for a locked company when it could name the company. */
function waveTitle(sig: MemberSignal, seen: boolean): string | null {
  if (!sig.title) return null;
  if (seen) return sig.title;
  const t = safeTitle(sig.title, sig.co.name, null);
  return t === safeTitle(null, sig.co.name, null) ? null : t;
}

export function signalWords(sig: MemberSignal, title: string): string {
  const fn = sig.fn ?? "";
  const gone = `${fn} leader`;
  switch (sig.kind) {
    case "adjacent":
      return cap(hiredWords(sig));
    case "role":
      return `${roleNoun(sig)}: ${title}`;
    case "seat":
      return `A fractional ${fn} seat just ended`;
    case "funding":
      return cap(raised(sig));
    case "sales-build":
      return `Posted ${salesRoles(sig)}`;
    case "departure":
      return sig.fn === "Executive" ? "No longer lists its CEO" : sig.gone?.seenAt ? `No longer lists the ${gone}${listedOn(sig)}${goneBy(sig)}` : `No longer lists a ${gone}`;
    case "tenure":
      return `Its fractional ${fn} seat is ${sig.tenure?.months ?? 12} months in`;
    case "rehire":
      return `Ended a fractional ${fn} seat${sig.ended ? ` in ${monthWords(sig.ended.end)}` : ""}`;
    case "arrival":
      return `Lists a new ${sig.arrived?.kind === "full-time" ? "full-time " : ""}${fn} leader on its website`;
    case "team-build":
      return `Posted ${sig.team?.to ?? "several"} full-time ${TEAM_WORDS[fn] ?? fn.toLowerCase()} roles`;
    case "headcount":
      return sig.size ? `Grew from ${sig.size.from} to ${withCommas(sig.size.to)} people` : "Grew";
    case "gap":
      return `Lists no ${fn} leader on its team page`;
    case "investor-new-company":
    case "investor-add-on":
      // Without the company (the post names it above): the firm only to a member who works with it.
      return investorLine(sig);
    default:
      return cap(waveWhat(sig.w ?? { what: "changed", alt: "" }, title || waveTitle(sig, false)));
  }
}

/** An investor signal without the company: "Added to Northfield Capital's portfolio on Dec 12", "Added another company under its owner". */
function investorLine(sig: MemberSignal): string {
  const x = sig.inv;
  const on = x?.day ? ` on ${dayWords(x.day)}` : "";
  const firm = sig.follows && x ? x.firm : null;
  if (sig.kind === "investor-add-on") return firm ? `Added another company under ${firm}${on}` : `Added another company under its owner${on}`;
  return firm ? `Added to ${firm}'s portfolio${x?.deal === "platform" ? " as a platform" : ""}${on}` : `Added to a private equity or venture portfolio${on}`;
}

const TEAM_WORDS: Record<string, string> = { Marketing: "marketing", Technology: "engineering", Finance: "finance", People: "people", "Customer Success": "customer success" };
/** "Posted 3…" -> "posted 3…"; an acronym ("CRO …") stays. */
const lowerFirst = (v: string) => (/^[A-Z](?![A-Z])/.test(v) ? v.charAt(0).toLowerCase() + v.slice(1) : v);

/**
 * The line a company's row in the day's view carries for one signal. It never names the company
 * (the row does, when the member can see it) nor a person: "Hired a fractional Finance leader ·
 * Finance usually comes before Sales, and they have no fractional Sales yet".
 */
export function viewLine(sig: MemberSignal): string {
  const fn = sig.fn ?? "";
  const gone = `${fn} leader`;
  switch (sig.kind) {
    case "adjacent": {
      const h = hiredWords(sig);
      return `${h.charAt(0).toUpperCase()}${h.slice(1)} · ${sig.why}`;
    }
    case "role":
      return `${roleNoun(sig)}: ${safeTitle(sig.title, sig.co.name, sig.fn, sig.work)} · In your function`;
    case "seat":
      return `A fractional ${fn} seat just ended · A seat like yours`;
    case "funding":
      return `${cap(raised(sig))} · Money in usually means hiring`;
    case "sales-build":
      return `Posted ${salesRoles(sig)} · ${sig.why}`;
    case "departure":
      return `${sig.fn === "Executive" ? "No longer lists its CEO" : sig.gone?.seenAt ? `No longer lists the ${gone}${listedOn(sig)}` : `No longer lists a ${gone}`} on its website${goneBy(sig)} · A seat like yours may need cover`;
    case "tenure":
    case "rehire":
    case "arrival":
    case "team-build":
    case "headcount":
    case "gap":
      return `${sig.standing ? "Still a good time · " : ""}${signalWords(sig, "")} · ${sig.why}`;
    case "investor-new-company":
    case "investor-add-on":
      return `${investorLine(sig)} · ${sig.why}`;
    default:
      return `${sig.standing ? "Still a good time · " : ""}${cap(waveWhat(sig.w ?? { what: "changed", alt: "" }, waveTitle(sig, false)))} · ${sig.w?.src ?? sig.why}`;
  }
}

/** A leader's job as the team page had it: "CRO", "VP of Sales". */
const leaderSays = (fn: string | null, level: string | undefined): string | undefined => fn === "Executive" ? "CEO" : ((l) => (fn && l ? leaderJob(fn, l).replace(/^VP /, "VP of ").replace(/^C-level .*/, `${fn} leader`) : undefined))(LEADER_LEVELS.find((x) => x === level) as LeaderLevel | undefined);
/** What viewLine says, as facts (types.ts SigFacts). Undefined for a kind whose line is all there is. */
export function factsSaid(sig: MemberSignal): SigFacts | undefined {
  const fn = sig.fn ? { fn: sig.fn } : {};
  const posted = waveTitle(sig, false);
  const job = posted ? { job: posted } : {};
  switch (sig.kind) {
    case "adjacent":
    case "seat":
    case "rehire":
    case "tenure":
    case "gap":
    case "member-need":
      return fn;
    case "departure":
      return { ...fn, ...((j) => (j ? { job: j } : {}))(leaderSays(sig.fn, sig.gone?.level)) };
    case "arrival":
      return { ...fn, ...((j) => (j ? { job: j } : {}))(leaderSays(sig.fn, sig.arrived?.level)) };
    case "sales-build":
      return { fn: "Sales", n: sig.build?.to };
    case "team-build":
      return { ...fn, n: sig.team?.to };
    case "headcount":
      return sig.size ? { size: sig.size.to } : undefined;
    case "funding":
    case "role":
    case "investor-add-on":
    case "investor-new-company":
      return undefined;
    default:
      return { ...fn, ...job, ...(sig.w?.say ?? {}) };
  }
}

/** The note beside a line: "High · Fractional CRO hired 2 months ago · RevOps usually follows". Null when unscored. */
export const noteOf = (sig: Pick<MemberSignal, "band" | "whyNow">): string | null => (sig.band && sig.whyNow ? `Likely: ${STRENGTH_WORD[sig.band]} · ${sig.whyNow}` : null);

/** One delivery: every card, and the day's companies. Null with no signals (a nothing-day is never sent). */
export function dayOf(sigs: MemberSignal[], ctx: CardContext, mode: RadarDay["mode"], day: string): RadarDay | null {
  if (!sigs.length) return null;
  return { cards: sigs.map((x) => cardOf(x, ctx)), total: sigs.length, companies: new Set(sigs.map((x) => x.companyId)).size, day, url: ctx.url, mode };
}

const BAND_RANK: Record<RadarBand, number> = { High: 0, Medium: 1, Low: 2 };

/**
 * What a day's view lists, from the kept rows: one entry a company, in the order they came (most
 * likely first), its lines in order, each with its note (band and why-now), and the company's best band.
 */
/**
 * A line delivered earlier is kept as text, so what it says of a "first" is put right as it is read (scripts/test-first-claims.mts).
 * A count of open jobs is never called first. One job is, only while its own post says so (`may`: the functions where one does today,
 * lib/read/careers.ts saysFirst).
 */
const NEVER_FIRST: readonly [RegExp, string][] = [
  [/\bposted (\d+|several) first (manager roles)/gi, "posted $1 $2"],
  [/(\d+|several) first (manager roles posted)/gi, "$1 $2"],
  [/\bposted its first ((?:full-time )?(?:sales|account executive|manager) roles)\b/gi, "posted $1"],
  [/\bposted its first sales manager role\b/gi, "posted a sales manager role"],
  [/\bfirst sales manager role posted\b/gi, "sales manager role posted"],
  [/\bfirst (account executives posted|(?:full-time )?sales roles posted|managers posted)/gi, "$1"],
  [/ for a new [^·,.]{2,40}? team(?= ·|[,.]|$)/gi, ""],
  [/ for a new team posted\b/gi, " posted"],
  [/\ba first layer of managers usually needs\b/gi, "new managers usually need"],
  [/\ba first management layer\b/gi, "new managers"],
  [/\bfollows the first (sales|marketing) hires\b/gi, "follows new $1 hires"],
];
const FIRST_IF_SAID: readonly [RegExp, string][] = [
  [/, its first ([^·,.(]{2,60}?) hire\b/gi, ""],
  [/\bfirst ([^·,.]{2,40}?) hire posted\b/gi, "$1 role posted"],
  [/\bfirst ((?:GTM engineer|security or compliance|partnerships) role posted)\b/gi, "$1"],
  [/\ba first hire usually needs a fractional leader to set it up\b/gi, "a team hiring often needs a fractional leader"],
  [/\ba first GTM engineer usually\b/gi, "a GTM engineer usually"],
  [/\ba first compliance program usually\b/gi, "compliance work usually"],
  [/\ba first partner hire usually\b/gi, "partner work usually"],
];
/** The function a first job was said of, in the words a line has for it. */
const FIRST_OF: readonly [RegExp, string][] = [[/^GTM engineer/i, "AI GTM"], [/^(?:security|compliance)/i, "Technology"], [/^partnerships/i, "Partnerships"]];
export function firstPutRight(text: string, may: readonly string[] = []): string {
  if (!/\bfirst\b|\bfor a new\b/i.test(text)) return text;
  let out = text;
  for (const [re, by] of NEVER_FIRST) out = out.replace(re, by);
  for (const [re, by] of FIRST_IF_SAID)
    out = out.replace(re, (all: string, of: string | number) => {
      // A reason names no function: it stands where any job there says it is the first.
      const fn = typeof of === "number" ? null : (FIRST_OF.find(([x]) => x.test(of))?.[1] ?? of);
      return (fn === null ? may.length > 0 : may.some((x) => x.toLowerCase() === fn.toLowerCase())) ? all : by.replace("$1", String(of));
    });
  return out === text ? text : out[0].toUpperCase() === text[0] ? out[0].toUpperCase() + out.slice(1) : out;
}

export function rowsOf(
  sent: { c: string; kind: RadarKind; l: string; f?: SigFacts; b?: RadarBand; w?: string; a?: string; o?: 1; h?: [number, number]; seen?: string; chk?: string; i?: 1; q?: 1; sd?: 1; bs?: 1 }[],
  pub: (companyId: string) => string,
  /** The functions where a job there says today that it is the first. Unknown reads as none. */
  mayFirst: (companyId: string) => readonly string[] = () => [],
): { id: string; c: string; kinds: RadarKind[]; lines: string[]; notes: string[]; band?: RadarBand; sigs: RadarSigView[]; h?: [number, number]; live?: true; whole?: true }[] {
  const by = new Map<string, { id: string; c: string; kinds: RadarKind[]; lines: string[]; notes: string[]; band?: RadarBand; sigs: RadarSigView[]; h?: [number, number]; live?: true; whole?: true; morning?: true }>();
  for (const x0 of sent) {
    const may = mayFirst(x0.c);
    const l = firstPutRight(x0.l, may);
    const { first, ...said } = x0.f ?? {};
    const x = { ...x0, l, ...(x0.w ? { w: firstPutRight(x0.w, may) } : {}), ...(first && (!may.length || l !== x0.l) ? { f: said as SigFacts } : {}) };
    let r = by.get(x.c);
    if (!r) by.set(x.c, (r = { id: pub(x.c), c: x.c, kinds: [], lines: [], notes: [], sigs: [] }));
    // Arrived during the day (radarInstant) and not in the morning's list too: a new move for Pro and the trial.
    if (x.i && !r.morning) r.live = true;
    else if (!x.i) (r.morning = true), delete r.live;
    if (x.q) r.whole = true;
    if (!r.kinds.includes(x.kind)) r.kinds.push(x.kind);
    if (!r.lines.includes(x.l)) {
      r.lines.push(x.l);
      r.notes.push(noteOf({ band: x.b, whyNow: x.w }) ?? "");
      r.sigs.push({ kind: x.kind, line: x.l, ...(x.f ? { say: x.f } : {}), ...(x.b ? { band: x.b, weight: WEIGHT_OF[x.b] } : {}), ...(x.w ? { whyNow: x.w } : {}), ...(x.a ? { at: x.a } : x.o ? { ongoing: true as const } : {}), ...(!x.a && x.seen ? { seen: x.seen } : {}), ...(x.chk ? { checked: x.chk } : {}), ...(x.h ? { h: x.h } : {}), ...(x.sd ? { aside: true as const } : {}), ...(x.bs ? { beside: true as const } : {}) });
      // When a hire is likely: the soonest window of its signals.
      if (x.h && (!r.h || x.h[0] < r.h[0] || (x.h[0] === r.h[0] && x.h[1] < r.h[1]))) r.h = x.h;
    }
    if (x.b && (!r.band || BAND_RANK[x.b] < BAND_RANK[r.band])) r.band = x.b;
  }
  // The side panel reads each company's signals strongest first (the line's order stays as it came).
  for (const r of by.values()) r.sigs.sort((a, b) => BAND_RANK[a.band ?? "Low"] - BAND_RANK[b.band ?? "Low"]);
  return [...by.values()].map(({ morning: _m, ...r }) => r); // eslint-disable-line @typescript-eslint/no-unused-vars
}

/** A signal's weight in a word, from its band: never a number. */
export const WEIGHT_OF: Record<RadarBand, "Strong" | "Some" | "Light"> = { High: "Strong", Medium: "Some", Low: "Light" };
