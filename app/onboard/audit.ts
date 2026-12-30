/**
 * "Set it up for me" (AutoSetup.tsx), the pure parts, so scripts/test-onboard-audit.mts checks them
 * without a browser. The member gives one thing (their name is known from sign-in; a profile link,
 * a profile PDF or resume, or a past-seats file is optional) and Merlin audits what it already
 * holds, then proposes everything on one review screen:
 *
 *   function   from the titles on file (the seats under their name, the roles in their file);
 *   clients    the seats on file that match them, by the matching Merlin already has: seats that
 *              are theirs (EngagementRec.yours), seats found under their own name (Me.foundSeats,
 *              "Are these yours?"), and the roles in their file placed at a company by its exact
 *              name (a seat Merlin found there is claimed, else theirs is added). Each is one tap to
 *              take off, and a missing one can be added by name or website;
 *   ideal client   learned from those clients' facts on file (lib/idealClient.ts learnIcp), each
 *              value saying which client it came from, with defaults for the function where the
 *              clients say nothing;
 *   before     who is usually hired before them: the member's own answer, and nothing else. What
 *              their clients or the data's order say (firstView.ts beforeOrder) is a suggestion:
 *              shown, never picked for them and never saved as theirs;
 *   preview    how many companies match, and their first saved view.
 *
 * Nothing here saves anything. confirmPlan lists the actions "Looks right" sends, in order, each
 * one an action the app already has (foundSeats, claimSeat, add, notMine, savedView, profile), so
 * the claim rules stay the server's: a seat with someone else's unverified name waits for a check.
 *
 * A profile link is read on the device only, for the name in it. Set-up also opens a Revenue Nomad one, once, while RN_PROFILE_LINK
 * is on (lib/rnlink/pasted.ts), and what its page shows comes in here as roles.
 */
import { hiringLine, leaderWords } from "@/lib/countRules";
import type { SetupDraft } from "@/lib/setupDraft";
import type { CompanyRec, EngagementRec, Icp, IcpDropped, IcpKey, Me, OnboardDraft, SavedViewCriteria } from "@/lib/tableTypes";
import { monthsOverlap } from "@/lib/rnlink/model";
import { FUNCTIONS, functionOf } from "@/lib/tableFields";
import { ICP_KEYS, ICP_WORDS, learnIcp, sourceWords, valueBy, type ClientFacts } from "@/lib/idealClient";
import { coFitFacts, icpEmpty, isLeaderHire, mySeats, namedFn, shown, statedIcp, type CoInfo } from "@/app/post/model";
import { BEFORE_MAX, beforeOrder, firstView, goalFor } from "./firstView";
import { companyLabel, factsLine, idealCounts, likeListAction, likeStep, suggestIcp } from "./setupModel";
import { realTitle, seatsAt } from "./suggest";

/* ---------- what the member gave ---------- */

/** One role read from the member's file, typed on the quick path, or added on the review. */
export interface RoleRow {
  company: string;
  title: string;
  /** The company on file the member picked for it (its public id): the seat goes there, never to a second company. */
  companyId?: string;
  /** The company's website host ("salesforce.com"), when the member picked or typed one. */
  website?: string;
  /** YYYY or YYYY-MM. */
  start?: string;
  end?: string;
  /** From a file in the member's Google Drive: it goes to their Money, and to no seat and no company other members see. */
  own?: true;
  /** From the Revenue Nomad profile page they pasted (lib/rnlink/pasted.ts). It has the dates, and never says which work was fractional. */
  page?: true;
  /** From that page: the work is over, whether or not the page says when. */
  past?: true;
  /** From that page: the function, when the title names none. */
  fn?: string;
  /** From that page, for a test member the owner made: a company not on file, shown and never saved. */
  only?: true;
}

const FRACTIONAL = /\bfractional\b|\bpart[\s-]time\b|\bf(cmo|cro|cfo|coo|cto|cpo)\b|\binterim\b|\badvis[eo]r\b|\badvisory\b|\bconsult(ant|ing)\b|\bfreelance\b|\bcontract(or)?\b/i;
/** A title that reads as client work (fractional, interim, advisor, consulting): ticked to start. A full-time job is listed unticked. */
export const readsAsClientWork = (title: string) => FRACTIONAL.test(title);

const LEGAL = /[\s,]+(inc|llc|ltd|limited|co|corp|corporation|company|gmbh|plc|pbc)\.?$/i;
/** A company's name as two spellings of it compare: case, "The", "Inc." and punctuation aside. */
export const coKey = (name: string) =>
  String(name ?? "")
    .toLowerCase()
    .replace(/^the\s+/, "")
    .replace(LEGAL, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** What the page behind a pasted link answered, as roles for the review. */
export const pageRoles = (clients: readonly { company: string; title: string; fn: string | null; start: string | null; end: string | null; current: boolean; companyId?: string; only?: true }[]): RoleRow[] =>
  cleanRoles(clients.map((c) => ({ company: c.company, title: c.title, page: true, ...(c.companyId ? { companyId: c.companyId } : {}), ...(c.fn ? { fn: c.fn } : {}), ...(c.start ? { start: c.start } : {}), ...(c.end ? { end: c.end } : {}), ...(c.current ? {} : { past: true }), ...(c.only ? { only: true } : {}) })));

/** A name as two spellings of it compare: lower case, letters only, in words. */
const nameWords = (v: string) =>
  String(v ?? "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z\s-]/g, "")
    .split(/[\s-]+/)
    .filter((w) => w.length > 1);

/**
 * The name inside a profile link ("…/in/jordan-avery-1a2b3c" reads "jordan avery"), read on the
 * device. Null when the text is no profile link. The link is never opened.
 */
export function linkName(link: string | null | undefined): string[] | null {
  const t = String(link ?? "").trim();
  if (!t) return null;
  const m = /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}\/(?:in|pub|profile|people|u|operators?|talent|experts?|members?)\/([^/?#\s]+)/i.exec(t) ?? /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}\/([a-z][a-z0-9.-]{2,60})\/?$/i.exec(t);
  if (!m) return null;
  let slug = m[1];
  try {
    slug = decodeURIComponent(slug);
  } catch {}
  // An id names nobody.
  if (/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(slug)) return null;
  const words = nameWords(slug.replace(/[._]/g, "-").replace(/-[a-z]*\d[a-z0-9]*$/i, ""));
  return words.length ? words : null;
}
/**
 * Whether the link's name is the member's own: true when their last name (and their first name or
 * its initial) is in it, false when it names someone else, null when there is no link to read.
 */
export function linkAgrees(link: string | null | undefined, name: string): boolean | null {
  const words = linkName(link);
  if (!words) return null;
  const mine = nameWords(name);
  if (mine.length < 2) return null;
  const joined = words.join("");
  const last = mine[mine.length - 1];
  const first = mine[0];
  return joined.includes(last) && (joined.includes(first) || joined.startsWith(first[0]));
}

/* ---------- a resume or profile PDF's text, read by rules ---------- */

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };
const DATE = "(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?\\s+\\d{4}|\\d{1,2}/\\d{4}|\\d{4})";
const RANGE = new RegExp(`(${DATE})\\s*(?:-|–|—|to|until)\\s*(${DATE}|present|current|now|today|ongoing)`, "i");
function monthOf(raw: string): string | undefined {
  const t = raw.trim().toLowerCase();
  if (/^(present|current|now|today|ongoing)$/.test(t)) return undefined;
  const y = /\d{4}/.exec(t)?.[0];
  if (!y || Number(y) < 1970 || Number(y) > 2100) return undefined;
  const word = /^[a-z]{3}/.exec(t)?.[0];
  if (word && MONTHS[word]) return `${y}-${MONTHS[word]}`;
  const num = /^(\d{1,2})\//.exec(t)?.[1];
  if (num && Number(num) >= 1 && Number(num) <= 12) return `${y}-${num.padStart(2, "0")}`;
  return y;
}
const TITLE_WORD = /\b(chief|c[efmorpt]o|cro|vp|vice president|svp|evp|head|director|manager|lead|leader|founder|co-founder|cofounder|partner|principal|advisor|adviser|consultant|fractional|interim|president|officer|executive|owner|specialist|analyst|engineer|strategist)\b/i;
const NOISE = /^(experience|work experience|employment|professional experience|education|skills|summary|page \d+.*|contact|top skills|languages|certifications|honors.*|publications)$/i;
const clean = (v: string, max = 120) =>
  v
    .replace(/[•·▪●|]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, "")
    .trim()
    .slice(0, max);
/** "(2 years 3 months)", "Greater Boston Area": never a title or a company. */
const notAName = (v: string) => !v || NOISE.test(v) || /^\(?\d+\s+(yr|year|mo|month)/i.test(v) || v.length < 2;

/**
 * The roles in a resume's or profile PDF's text, by rules alone: each line with a date range
 * ("Jan 2021 - Mar 2023", "2019 to Present") is one role, its title and company read from the same
 * line ("Fractional CRO at Larkspur", "Larkspur, Fractional CRO") or the lines just above it (a
 * line with a title word is the title, the other the company). A line it can't place is left out:
 * nothing is guessed. At most 30.
 */
export function rolesFromText(text: string): RoleRow[] {
  const lines = String(text ?? "")
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 4000);
  const out: RoleRow[] = [];
  const seen = new Set<string>();
  for (let k = 0; k < lines.length && out.length < 30; k++) {
    const m = RANGE.exec(lines[k]);
    if (!m) continue;
    const rest = clean(lines[k].replace(RANGE, " ").replace(/\(.*?\)/g, " "));
    let title = "";
    let company = "";
    const split = (v: string): [string, string] | null => {
      const at = /^(.+?)\s+(?:at|@)\s+(.+)$/i.exec(v);
      if (at) return [clean(at[1]), clean(at[2])];
      const parts = v.split(/\s+[–—-]\s+|\s*,\s+|\s{2,}/).map((x) => clean(x)).filter(Boolean);
      if (parts.length >= 2) return TITLE_WORD.test(parts[0]) && !TITLE_WORD.test(parts[1]) ? [parts[0], parts[1]] : TITLE_WORD.test(parts[1]) ? [parts[1], parts[0]] : null;
      return null;
    };
    const here = rest.length > 3 ? split(rest) : null;
    if (here) [title, company] = here;
    else {
      // The lines above the dates, nearest first, up to the last role's own dates.
      const above: string[] = [];
      for (let j = k - 1; j >= 0 && above.length < 2; j--) {
        if (RANGE.test(lines[j])) break;
        const v = clean(lines[j]);
        if (!notAName(v)) above.push(v);
      }
      const cands = [rest, ...above].filter((v) => v.length > 1);
      const one = cands.map((v) => split(v)).find(Boolean);
      if (one) [title, company] = one;
      else {
        const t = cands.find((v) => TITLE_WORD.test(v));
        const c = cands.find((v) => v !== t && !TITLE_WORD.test(v));
        if (t && c) [title, company] = [t, c];
      }
    }
    if (!title || !company || company.length > 80) continue;
    const start = monthOf(m[1]);
    const end = monthOf(m[2]);
    const key = `${coKey(company)}|${title.toLowerCase()}|${start ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ company, title, ...(start ? { start } : {}), ...(end ? { end } : {}) });
  }
  return out;
}

/** Roles as the review takes them from anywhere (a file, Merlin, the quick path): tidied, each once, at most 40. */
export function cleanRoles(raw: unknown): RoleRow[] {
  if (!Array.isArray(raw)) return [];
  const out: RoleRow[] = [];
  const seen = new Set<string>();
  const month = (v: unknown) => (typeof v === "string" && /^\d{4}(-(0[1-9]|1[0-2]))?$/.test(v.trim()) ? v.trim() : undefined);
  for (const r of raw.slice(0, 200)) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const company = clean(typeof o.company === "string" ? o.company : "", 80).replace(/[<>]/g, "");
    const title = clean(typeof o.title === "string" ? o.title : "", 80).replace(/[<>]/g, "");
    if (company.length < 2) continue;
    const start = month(o.start);
    const end = month(o.end);
    const website = typeof o.website === "string" && /^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(o.website.trim()) ? o.website.trim().toLowerCase() : undefined;
    const companyId = typeof o.companyId === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(o.companyId) ? o.companyId : undefined;
    const key = `${companyId ? `id:${companyId}` : coKey(company)}|${title.toLowerCase()}|${start ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ company, title, ...(companyId ? { companyId } : {}), ...(website ? { website } : {}), ...(start ? { start } : {}), ...(end ? { end } : {}), ...(o.own === true ? { own: true as const } : {}), ...(o.page === true ? { page: true as const, ...(o.past === true || end ? { past: true as const } : {}), ...(typeof o.fn === "string" && FUNCTIONS.includes(o.fn) ? { fn: o.fn } : {}), ...(o.only === true && !companyId ? { only: true as const } : {}) } : {}) });
    if (out.length >= 40) break;
  }
  return out;
}

/* ---------- the proposal ---------- */

export type ClientKind = "yours" | "found" | "claim" | "add";
export interface ClientPick {
  /** Stable for the page: the kind and the seat (or the role). */
  key: string;
  kind: ClientKind;
  /** The company's name where the member may see it, else how it reads without one ("A SaaS company"). */
  company: string;
  /** The company's public id when it is on file. */
  companyId: string | null;
  /** The website the member gave for a company new to Merlin: the new record carries it. */
  website?: string | null;
  /** The seat this is (yours, found) or claims (claim): its public id. */
  seatId: string | null;
  role: string;
  fn: string | null;
  start: string | null;
  end: string | null;
  current: boolean;
  /** The company's free facts, in one line. */
  facts: string;
  /** Where it came from and what "Looks right" does with it, in the member's words. */
  note: string;
  /** The claim may wait for a check (another name is on the seat, unverified): the server decides. */
  mayWait: boolean;
  /** RoleRow.own: kept in Money only. */
  own?: true;
  /** RoleRow.page: it says nothing of the kind of work. */
  page?: true;
  /** RoleRow.only: shown, never saved. */
  only?: true;
  /** Ticked to start. */
  pre: boolean;
  /**
   * The company is locked for the member, so it is described and not named, as "Are these yours?"
   * and Find your seats do: a name match alone never opens a client list. It is named once the
   * member types its exact name or website (the lookup Find your seats uses), or once the seat is theirs.
   */
  locked?: boolean;
  /** Claimed already, and an admin checks it first (Me.claimed): shown, never taken off or sent again. */
  checking?: boolean;
}

export interface IcpChip {
  k: IcpKey;
  v: string;
  /** The clients it came from. Empty for a default. */
  from: string[];
  /** "From Larkspur Analytics", "Your country", "Common where fractional Sales is hired". */
  why: string;
}

export interface AuditInput {
  /** The quick path's function, or one picked on the review. */
  fn?: string | null;
  roles?: RoleRow[];
  /** Companies found by exact name or website for this page (GET /api/table?find=), named for it only. */
  named?: CompanyRec[];
  link?: string | null;
  /** The member's own country (their browser's), or the quick path's answer. "" is Anywhere. */
  country?: string | null;
  /** A draft from the member's own AI app (lib/setupDraft.ts): its ideal client leads, said as "From your chats". */
  drafted?: (Pick<SetupDraft, "icp" | "clientCount" | "looking"> & { before?: string[] }) | null;
  /** The title the member gave (Answer the questions myself, Ask Claude or ChatGPT): the one saved. */
  title?: string | null;
  /**
   * The member stated the whole ideal client (Answer the questions myself, Ask Claude or ChatGPT): nothing is added to it,
   * not their country and not the usual industries. Anywhere stays Anywhere.
   */
  stated?: boolean;
  /** Beside a drafted value on the review: "From your chats" (Connect Claude or ChatGPT), "You chose" (by hand). */
  draftWhy?: string;
  /** What a pasted answer answered (lib/icpPaste.ts PasteField). A value of any other question is the member's own, saved before or picked now. */
  answered?: readonly string[];
}
/** What the member changed on the review: clients ticked or not, values taken off, the function, who comes before. */
export interface AuditPicks {
  sel?: Record<string, boolean>;
  chipsOff?: string[];
  /** Who comes before, as the member picked it ([] is Not sure). Null or left out: they haven't said here. */
  before?: string[] | null;
  /** The drafted preferences they took off: "clientCount", "looking". */
  prefsOff?: string[];
}

export interface Proposal {
  fn: string | null;
  /** Where the function came from: "titles" (on file or in their file), "profile" (already theirs), "you" (picked), or null (not known: the review asks). */
  fnFrom: "titles" | "profile" | "you" | null;
  title: string;
  clients: ClientPick[];
  chips: IcpChip[];
  /**
   * `picks`: the member's own answer. `answered`: they gave one (no picks: Not sure), so it is saved. `suggested`: what Merlin
   * would guess, for the page to offer and the first view to start from. `why`: where the picks, or the guess, come from.
   */
  before: { picks: string[]; answered: boolean; suggested: string[]; why: string };
  /** The link's name is the member's own (null: no link). False: the seats found by name start unticked. */
  linkOk: boolean | null;
  /** Nothing is on file for them and their file named no role: the three questions. */
  empty: boolean;
  /** How many clients now and whether they are looking, when their AI app's draft said. */
  prefs: { clientCount?: string; looking?: boolean };
}

const chipKey = (c: Pick<IcpChip, "k" | "v">) => `${c.k}:${c.v.toLowerCase()}`;
export const clientOn = (c: ClientPick, p: AuditPicks) => p.sel?.[c.key] ?? c.pre;
const monthWord = (v: string | null) => v ?? "";
/** "Feb 2025 to now", "2022 to 2023", "". */
export function whenWords(c: Pick<ClientPick, "start" | "end" | "current">, month: (iso: string) => string = (x) => x): string {
  const a = c.start ? month(c.start) : "";
  const b = c.end && c.end !== "Ongoing" ? month(c.end) : "";
  if (a && b) return `${a} to ${b}`;
  if (a) return c.current ? `Since ${a}` : `From ${a}`;
  return b ? `Ended ${b}` : "";
}

/** Under a client's name: the role as it was given, then when. A client typed by name alone is only that: their function is said once, under You. */
export const clientLine = (c: Pick<ClientPick, "role" | "start" | "end" | "current" | "kind" | "own" | "facts">, month?: (iso: string) => string): string =>
  [c.role || ((c.kind === "add" || c.kind === "claim") && !c.own ? (c.current ? "Current client" : "Past client") : ""), whenWords(c, month)].filter(Boolean).join(" · ") || c.facts;

/** YYYY-MM, or null: a year alone or "Ongoing" is no month to compare. */
const ym = (v: string | null | undefined) => (v && /^\d{4}-\d{2}$/.test(v) ? v : null);
const nowYm = () => new Date().toISOString().slice(0, 7);
function infoOfSeat(infos: CoInfo[], seatId: string): { i: CoInfo; e: EngagementRec } | null {
  for (const i of infos) for (const e of i.engs) if (e.id === seatId) return { i, e };
  return null;
}

/** The parts of an ideal client every form of the questions asks for (AskApp.tsx IdealForm). */
const ASKED: readonly IcpKey[] = ["industries", "employees", "countries"];

/** The clients Merlin proposes, before the member changes anything. */
function clientsOf(infos: CoInfo[], me: Me, a: AuditInput, fn: string | null, linkOk: boolean | null): ClientPick[] {
  const out: ClientPick[] = [];
  const atCo = new Set<string>();
  for (const s of mySeats(infos, me)) {
    const e = s.e;
    const end = shown(e.cells.end);
    out.push({
      key: `y:${e.id}`, kind: "yours", company: companyLabel(s.i), companyId: s.i.c.id, seatId: e.id,
      role: shown(e.cells.role) ?? (shown(e.cells.function) ? `Fractional ${shown(e.cells.function)}` : "A fractional seat"), fn: shown(e.cells.function), start: shown(e.cells.start), end,
      current: shown(e.cells.status) === "Active" || end === "Ongoing", facts: factsLine(s.i), note: "Already on your profile.", mayWait: false, pre: true,
    });
    atCo.add(s.i.c.id);
  }
  // A claim an admin still checks (Me.claimed): theirs to see, nothing waits on it, and nothing is sent for it again.
  const waiting = (me.claimed ?? []).filter((x) => x.checking && !out.some((c) => c.seatId === x.id));
  for (const x of waiting) {
    out.push({
      key: `y:${x.id}`, kind: "yours", checking: true, company: x.company ?? (x.facts ? `A ${x.facts.split(" · ")[0]} company` : "A company on Merlin"), companyId: x.companyId, seatId: x.id,
      role: x.role ?? (x.fn ? `Fractional ${x.fn}` : "A fractional seat"), fn: x.fn, start: x.start, end: x.end, current: x.now, facts: x.facts, note: CHECKING_NOTE, mayWait: false, pre: true,
    });
    atCo.add(x.companyId);
  }
  const waitingNames = new Set(waiting.flatMap((x) => (x.company ? [coKey(x.company)] : [])));
  const namedById = new Map((a.named ?? []).filter((c) => c && !c.hidden && c.name).map((c) => [c.id, c]));
  for (const f of me.foundSeats ?? []) {
    const at = infoOfSeat(infos, f.id);
    // Named when the member can already see the company, or typed its exact name or website on this page.
    const shownName = f.company ?? (at ? namedById.get(at.i.c.id)?.name ?? null : null);
    out.push({
      ...(shownName ? {} : { locked: true }),
      key: `f:${f.id}`, kind: "found", company: shownName ?? (at ? companyLabel(at.i) : "A company on Merlin"), companyId: at?.i.c.id ?? null, seatId: f.id,
      role: f.role ?? (f.fn ? `Fractional ${f.fn}` : "A fractional seat"), fn: f.fn, start: f.start, end: f.end, current: f.now, facts: f.facts || (at ? factsLine(at.i) : ""),
      note: linkOk === false ? "On file under your name. The link you pasted names someone else, so check it." : "On file under your name.", mayWait: false, pre: linkOk !== false,
    });
    if (at) atCo.add(at.i.c.id);
  }
  // The roles in their file, each placed at a company by its exact name: one Merlin can name for them, or one found for this page.
  const byName = new Map<string, CompanyRec>();
  for (const c of a.named ?? []) if (c && !c.hidden && c.name) byName.set(coKey(c.name), c);
  for (const i of infos) if (!i.c.hidden && i.c.name && !byName.has(coKey(i.c.name))) byName.set(coKey(i.c.name), i.c);
  const infoById = new Map(infos.map((i) => [i.c.id, i]));
  // A client typed or picked by its website meets the company Merlin can name by that same website.
  const byHost = new Map<string, CompanyRec>();
  for (const i of infos) if (!i.c.hidden && i.c.name && i.domain) byHost.set(i.domain.toLowerCase().replace(/^www\./, ""), i.c);
  const seen = new Set<string>();
  for (const r of a.roles ?? []) {
    const co = r.companyId ? `id:${r.companyId}` : coKey(r.company);
    // A page can say two times apart at one client: each is its own row.
    const k = co && r.page && seen.has(co) ? `${co}:${r.start ?? r.end ?? ""}` : co;
    if (!k || seen.has(k)) continue;
    seen.add(k);
    const c = (r.companyId ? infoById.get(r.companyId)?.c : undefined) ?? byName.get(coKey(r.company)) ?? (r.website ? byHost.get(r.website) : undefined) ?? null;
    const coId = c?.id ?? r.companyId;
    if (waitingNames.has(coKey(r.company)) && (r.page || !c)) continue;
    if (coId && atCo.has(coId)) {
      if (!r.page) continue;
      // Already theirs, or found under their name: the same client in the same months, as RnSheet has it. Another time there is another seat.
      const there = out.filter((x) => (x.kind === "yours" || x.kind === "found") && x.companyId === coId);
      if (there.some((x) => x.checking || monthsOverlap({ start: ym(x.start), end: ym(x.end) }, { start: ym(r.start), end: ym(r.end) ?? (r.past ? ym(r.start) : null) }, nowYm()))) continue;
    }
    const rfn = functionOf(r.title) ?? r.fn ?? fn;
    const at = c
      ? (seatsAt(c, namedFn(rfn)).claim.find(
          (e) => !e.yours && !out.some((x) => x.seatId === e.id) && (!r.page || monthsOverlap({ start: ym(shown(e.cells.start)), end: ym(shown(e.cells.end)) }, { start: ym(r.start), end: ym(r.end) ?? (r.past ? ym(r.start) : null) }, nowYm())),
        ) ?? null)
      : null;
    const info = c ? infoById.get(c.id) ?? null : null;
    // A past client from the quick path (a name, no title) is a seat that ended: the member fills in when on Your seats.
    // A role from their file with no end is still going.
    const current = !r.end && (r.page ? !r.past : !!r.title);
    const base = { company: c && !c.hidden ? c.name : r.company || (info ? companyLabel(info) : "A company on Merlin"), companyId: c?.id ?? r.companyId ?? null, website: c ? null : r.website ?? null, role: r.title, fn: rfn, start: r.start ?? null, end: r.end ?? null, current, facts: info ? factsLine(info) : "", ...(r.page ? { page: true as const } : {}), ...(r.only && !c ? { only: true as const } : {}), pre: !r.title || !!r.page || readsAsClientWork(r.title) || !(a.roles ?? []).some((x) => readsAsClientWork(x.title)) };
    if (r.own) {
      out.push({ ...base, key: `a:${k}`, kind: "add", seatId: null, mayWait: false, own: true, note: "" });
    } else if (at) {
      const named = !!at.cells.operator && at.cells.operator.s !== "empty";
      out.push({ ...base, key: `c:${at.id}`, kind: "claim", seatId: at.id, mayWait: named, note: named ? "An admin checks this seat first." : "Merlin has a seat on file here. It becomes yours." });
    } else {
      // Another member holds an active seat there in the same function: the member's seat waits for them to confirm it (the server's add says so too).
      const nfn = namedFn(rfn);
      const held = !!c && !!nfn && c.engagements.some((e) => !e.yours && !e.claimable && shown(e.cells.function) === nfn && shown(e.cells.status) === "Active" && !!shown(e.cells.operator));
      out.push({
        ...base, key: `a:${k}`, kind: "add", seatId: null, mayWait: held,
        note: base.only ? TEST_ONLY_WORDS : held ? HELD_BY_OTHER_WORDS : [c || r.companyId ? "" : "New to Merlin.", current || r.end ? "" : `Add ${r.start ? "the end date" : "its dates"} later, on Your seats.`].filter(Boolean).join(" "),
      });
    }
  }
  return out;
}

/** The function the titles read as: the one most of them name (functionOf), the most recent first on a tie. */
export function fnFromTitles(titles: string[]): string | null {
  const n = new Map<string, number>();
  for (const t of titles) {
    const f = functionOf(t);
    if (f && f !== "Other" && FUNCTIONS.includes(f)) n.set(f, (n.get(f) ?? 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/**
 * Who is usually hired before the member, from their own clients: at each client with a start on
 * file, the functions whose first leadership hire there started in an earlier month.
 */
function beforeAtClients(infos: CoInfo[], clients: ClientPick[], fn: string | null): { fns: string[]; from: string[] } {
  const own = namedFn(fn);
  const n = new Map<string, Set<string>>();
  const byId = new Map(infos.map((i) => [i.c.id, i]));
  for (const c of clients) {
    const i = c.companyId ? byId.get(c.companyId) : null;
    if (!i || !c.start) continue;
    for (const e of i.engs) {
      const f = shown(e.cells.function);
      const s = shown(e.cells.start);
      if (e.id === c.seatId || e.yours || !isLeaderHire(e) || !f || f === own || f === "Other" || !s || s >= c.start) continue;
      (n.get(f) ?? n.set(f, new Set()).get(f)!).add(c.company);
    }
  }
  const fns = [...n].sort((a, b) => b[1].size - a[1].size).map(([f]) => f).slice(0, BEFORE_MAX);
  return { fns, from: [...new Set(fns.flatMap((f) => [...n.get(f)!]))] };
}

/** "A SaaS company" mid-sentence reads "a SaaS company" (a locked client is described, never named). */
const midName = (n: string) => n.replace(/^(An?) /, (m) => m.toLowerCase());
const fromWords = (from: string[]) => `From ${from.slice(0, 2).map(midName).join(", ")}${from.length > 2 ? ` and ${from.length - 2} more` : ""}`;

/** Beside a claimed seat an admin checks first. */
export const CHECKING_NOTE = "The seat is yours once an admin checks the name.";
/** What a claimed seat's function is (Me.claimed): its title's, else the one on file. Null with none. */
export const claimedFn = (me: Pick<Me, "claimed">): string | null =>
  fnFromTitles((me.claimed ?? []).map((x) => x.role ?? "")) ?? (me.claimed ?? []).map((x) => x.fn).find((f): f is string => !!f && f !== "Other" && FUNCTIONS.includes(f)) ?? null;

/** Everything Merlin proposes from what it holds, with the member's changes on the review applied. */
export function auditProposal(infos: CoInfo[], me: Me, a: AuditInput = {}, p: AuditPicks = {}): Proposal {
  const linkOk = linkAgrees(a.link, me.name);
  const mine = mySeats(infos, me);
  const waits = (me.claimed ?? []).filter((x) => x.checking);
  const titles = [...mine.map((s) => shown(s.e.cells.role) ?? ""), ...waits.map((x) => x.role ?? ""), ...(me.foundSeats ?? []).map((f) => f.role ?? ""), ...(a.roles ?? []).filter((r) => r.page || readsAsClientWork(r.title)).map((r) => r.title), realTitle(me.title)].filter(Boolean);
  const fnsOnFile = [...mine.map((s) => shown(s.e.cells.function)), ...waits.map((x) => x.fn), ...(me.foundSeats ?? []).map((f) => f.fn)].filter((f): f is string => !!f && FUNCTIONS.includes(f) && f !== "Other");
  const picked = a.fn && FUNCTIONS.includes(a.fn) ? a.fn : null;
  const had = me.function && FUNCTIONS.includes(me.function) ? me.function : null;
  const read = fnFromTitles(titles) ?? (fnsOnFile.length ? [...new Set(fnsOnFile)].sort((x, y) => fnsOnFile.filter((f) => f === y).length - fnsOnFile.filter((f) => f === x).length)[0] : null);
  const fn = picked ?? had ?? read;
  const fnFrom: Proposal["fnFrom"] = picked ? "you" : had ? "profile" : read ? "titles" : null;

  const clients = clientsOf(infos, me, a, fn, linkOk);
  const on = clients.filter((c) => clientOn(c, p));
  const now = on.filter((c) => !c.own && c.current && /fractional|interim|chief|vp|head/i.test(c.role)).sort((x, y) => monthWord(y.start).localeCompare(monthWord(x.start)))[0];
  const given = (a.title ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const title = given || realTitle(me.title) || (now && readsAsClientWork(now.role) ? now.role.slice(0, 80) : "");

  // The ideal client: what the ticked clients' records say, each value with the clients it came from.
  const byId = new Map(infos.map((i) => [i.c.id, i]));
  const named = new Map((a.named ?? []).map((c) => [c.id, c]));
  const facts: ClientFacts[] = [];
  for (const c of on) {
    const rec = c.companyId ? byId.get(c.companyId)?.c ?? named.get(c.companyId) ?? null : null;
    if (rec) facts.push({ companyId: rec.id, name: c.company, current: c.current, start: c.start, end: c.end, facts: coFitFacts(rec) });
  }
  // What they already chose (Settings, after a Not now) stays theirs: shown as chosen, and nothing is guessed on top of it.
  const chose = statedIcp(me);
  const own = !icpEmpty(chose) ? chose : null;
  const learned = own ? {} : learnIcp(facts);
  const chips: IcpChip[] = [];
  // Answering the questions again replaces those answers. A part the questions don't ask about stays.
  for (const k of ICP_KEYS) if (!a.stated || (!ASKED.includes(k) && !a.drafted?.icp?.[k]?.length)) for (const v of own?.[k] ?? []) chips.push({ k, v, from: [], why: sourceWords(true, undefined, valueBy(me.ideal?.guessed, k, v)) });
  const saved = (k: IcpKey, v: string) => own?.[k]?.some((x) => x.toLowerCase() === v.toLowerCase());
  const whyOf = (k: IcpKey, v: string) => (!a.answered || a.answered.includes(k) ? a.draftWhy ?? DRAFT_WHY : saved(k, v) ? sourceWords(true, undefined, valueBy(me.ideal?.guessed, k, v)) : sourceWords(true, undefined, "chosen"));
  // What the member's own AI app drafted comes next: they check it here like any other value.
  for (const k of ICP_KEYS) if (a.stated || !own?.[k]?.length) for (const v of a.drafted?.icp?.[k] ?? []) if (!chips.some((c) => c.k === k && c.v.toLowerCase() === v.toLowerCase())) chips.push({ k, v, from: [], why: whyOf(k, v) });
  for (const k of ICP_KEYS) for (const v of (learned[k] ?? []).slice(0, k === "industries" || k === "sellsTo" || k === "countries" ? 4 : 3)) if (!chips.some((c) => c.k === k && c.v.toLowerCase() === v.v.toLowerCase())) chips.push({ k, v: v.v, from: v.from, why: fromWords(v.from) });
  // Defaults where the clients say nothing: the country, and the industries and sizes that most often hire the function.
  const has = (k: IcpKey) => a.stated || !!own || chips.some((c) => c.k === k);
  if (!has("countries") && a.country) chips.push({ k: "countries", v: a.country, from: [], why: "Your country" });
  if (!has("industries") && fn) {
    const s = suggestIcp(infos, me, fn, { industries: [], employees: [], revenue: [], countries: [] });
    if (s && s.from === "hires") {
      const why = `Common where fractional ${namedFn(fn) ?? "leaders"} ${namedFn(fn) ? "is" : "are"} hired`;
      for (const v of s.icp.industries.slice(0, 3)) chips.push({ k: "industries", v, from: [], why });
      if (!has("employees")) for (const v of s.icp.employees.slice(0, 3)) chips.push({ k: "employees", v, from: [], why });
    }
  }
  const off = new Set(p.chipsOff ?? []);
  const kept = chips.filter((c) => !off.has(chipKey(c)));

  const ord = beforeOrder(infos, fn);
  const mineBefore = beforeAtClients(infos, on, fn);
  const auto = [...new Set([...mineBefore.fns, ...ord.suggested])].filter((f) => f !== fn).slice(0, BEFORE_MAX);
  // The member's own answer, less the function they sell now (their only pick was that one: not answered). Never Merlin's guess.
  const said = p.before ?? me.before ?? (a.drafted?.before?.length ? a.drafted.before : null);
  const picks = (said ?? []).filter((f) => f !== fn);
  const answered = !!said && (picks.length > 0 || !said.length);
  const before = {
    picks,
    answered,
    suggested: fn ? auto : [],
    why: answered ? (p.before || me.before ? "You chose" : DRAFT_WHY) : mineBefore.fns.length ? `${fromWords(mineBefore.from)}: hired there before you` : ord.fromData.length ? "From the hires on file" : fn ? `The usual order for fractional ${namedFn(fn) ?? "leaders"}` : "",
  };
  const prefs: Proposal["prefs"] = {};
  // What the member already answered themselves is never replaced by a draft.
  const prefOff = new Set(p.prefsOff ?? []);
  if (a.drafted?.clientCount && !me.clientCount && !prefOff.has("clientCount")) prefs.clientCount = a.drafted.clientCount;
  if (typeof a.drafted?.looking === "boolean" && typeof me.looking !== "boolean" && !prefOff.has("looking")) prefs.looking = a.drafted.looking;
  return { fn, fnFrom, title, clients, chips: kept, before, linkOk, empty: !clients.length, prefs };
}

/** A drafted preference as the review shows it: "3 clients now", "Looking for a new client". */
export const prefWords = (p: Proposal["prefs"]): { k: "clientCount" | "looking"; t: string }[] => [
  ...(p.clientCount ? [{ k: "clientCount" as const, t: p.clientCount === "0" ? "No clients now" : `${p.clientCount} ${p.clientCount === "1" ? "client" : "clients"} now` }] : []),
  ...(typeof p.looking === "boolean" ? [{ k: "looking" as const, t: p.looking ? "Looking for a new client" : "Not looking for a new client" }] : []),
];

/** The ideal client the chips spell: what fit and the first view read. Null when there are none. */
export function icpOfChips(chips: IcpChip[]): Icp | null {
  const icp: Icp = { industries: [], employees: [], revenue: [], countries: [] };
  for (const c of chips) {
    const list = (icp[c.k] ??= []);
    if (!list.includes(c.v)) list.push(c.v);
  }
  return icpEmpty(icp) ? null : icp;
}
/** A chip as it reads: "Industry: SaaS". */
export const chipLabel = (c: IcpChip) => `${ICP_WORDS[c.k].label}: ${c.v}`;
export { chipKey };

/** The first saved view as this screen says it: "Showing signs they may need Sales". Its saved name is the app's own. */
export const signsWords = (fn: string | null) => (namedFn(fn) ? `Showing signs they may need ${namedFn(fn)}` : "Recently hired a fractional");
/** The words that say when a locked client is named, shown wherever one is listed. */
export const NAME_RULE = "Merlin shows a client's name once you type its name or website, the same check Find your seats uses, so nobody who shares your name can read your client list. You can confirm a seat without naming it.";

export interface AuditPreview {
  /** Companies on Merlin that fit the ideal client proposed. */
  match: number;
  total: number;
  /**
   * Crystal Ball's day-one count (lib/idealClient.ts dayOneCounts): companies that fit with an open role in the
   * member's function, exactly what Crystal Ball lists the day they confirm. Never a count of every function.
   */
  hiring: number;
  /** The member's function, named ("Marketing"), or null. */
  fn: string | null;
  /** Companies hiring in the member's function outside the ideal client (Hiring now lists them). */
  outside: number;
  /** The first saved view ("Likely to need Sales next") and how many companies it lists. */
  view: { name: string; n: number } | null;
  /** Companies like the ticked clients (the lookalikes list), 0 when there is nothing to match. */
  like: number;
}
const COUNT_WORDS = ["", "it", "both", "all three", "all four"];
/**
 * The preview in one or two short lines that add up, one fact a line (owner, Dec 29, 2026), and promises only what Crystal Ball
 * lists on day one: the companies that fit and are hiring in the member's function now; else those that fit, saying none is
 * hiring for them today; else (none fit every part of the ideal client yet) how many the first saved view holds. `parts`: how
 * many of industry, size, revenue and country the ideal client sets. The nearest set is in the list under it (AutoSetup.tsx).
 */
export function previewLines(pv: Pick<AuditPreview, "match" | "hiring" | "view"> & Partial<Pick<AuditPreview, "fn">>, parts: number): string[] {
  const n = (x: number) => x.toLocaleString("en-US");
  // Home's words for the same number (lib/countRules.ts hiringLine).
  if (pv.hiring > 0) return [`${hiringLine({ companies: pv.hiring, fn: pv.fn ?? null, icp: parts > 0 })}.`, `Crystal Ball lists ${pv.hiring === 1 ? "it" : "them"} today.`];
  if (pv.match > 0) return [`${pv.match === 1 ? "1 company fits" : `${n(pv.match)} companies fit`}${parts > 0 ? " your ideal client" : ""}.`, `None is hiring${leaderWords(pv.fn)} today.`];
  const all = COUNT_WORDS[Math.min(4, Math.max(1, parts))];
  return [`None match ${all} yet.`, ...(pv.view?.n ? [`${n(pv.view.n)} match most of it, saved as your first view.`] : [])];
}
/** How many of the ideal client's four parts (industry, size, revenue, country) are set. */
export const icpParts = (icp: Icp | null) => (icp ? [icp.industries, icp.employees, icp.revenue, icp.countries].filter((x) => x.length).length : 0);
/** What the member gets when they confirm: the counts on the review. All from the table on the page. */
export function auditPreview(infos: CoInfo[], me: Me, pr: Proposal, p: AuditPicks = {}): AuditPreview {
  const icp = icpOfChips(pr.chips);
  const { suggested } = pr.before;
  const c = idealCounts(infos, me, { fn: pr.fn, icp, before: pr.before.picks, suggested });
  const fv = infos.length ? firstView(infos, me, { fn: pr.fn, icp, before: pr.before.picks, suggested }) : null;
  const seeds = [...new Set(pr.clients.filter((x) => clientOn(x, p) && x.companyId).map((x) => x.companyId!))];
  const like = likeStep(infos, me, seeds, [], icp);
  return { match: c.match, total: c.total, hiring: c.roles.yours, fn: namedFn(pr.fn), outside: c.roles.yoursOutside, view: fv ? { name: fv.name, n: fv.rows.length } : null, like: like.empty ? 0 : like.ranked.length };
}

/* ---------- "Looks right": what is sent, in order ---------- */

export type PlanAction =
  | { type: "foundSeats"; answer: "mine" | "notMine"; skip?: string[]; seen: string[] }
  | { type: "notMine"; engagementId: string }
  | { type: "claimSeat"; engagementId: string }
  | { type: "add"; company: string; companyId?: string; website?: string; newEngagement: true; engagementFields: Record<string, string>; operatorMemberId: "me" }
  | ReturnType<typeof likeListAction>
  | { type: "savedView"; op: "save"; name: string; place: string; criteria: SavedViewCriteria; email: boolean };

export interface ConfirmPlan {
  /** The seats, as the claim rules take them: found seats (the daily claim limit is the server's), claims, adds, and names taken off. */
  seats: PlanAction[];
  /** The lookalikes list from the ticked clients, when there is something to match. */
  like: PlanAction | null;
  /** The first saved view, saved before the profile so the table opens on it. */
  firstView: PlanAction | null;
  /** The profile, which ends onboarding and starts the trial: sent last, with the first view's id. */
  profile: (firstViewId: string | null) => { type: "profile"; function?: string; goal?: string; title?: string; icp: Icp | null; guessed?: IcpDropped; before?: string[]; firstView?: string; clientCount?: string; looking?: boolean };
}

/**
 * The actions "Looks right" sends. Every one is an action the app already has, so nothing here
 * decides a claim: a found seat goes through foundSeats (the member's own name is on it), a seat
 * Merlin found at a client through claimSeat (it waits for a check when another name is on it),
 * and a seat Merlin has none for through add.
 */
export function confirmPlan(infos: CoInfo[], me: Me, pr: Proposal, p: AuditPicks = {}): ConfirmPlan {
  const seats: PlanAction[] = [];
  const found = pr.clients.filter((c) => c.kind === "found");
  if (found.length) {
    const yes = found.filter((c) => clientOn(c, p));
    const seen = found.map((c) => c.seatId!);
    seats.push(yes.length ? { type: "foundSeats", answer: "mine", skip: found.filter((c) => !clientOn(c, p)).map((c) => c.seatId!), seen } : { type: "foundSeats", answer: "notMine", seen });
  }
  for (const c of pr.clients) {
    const on = clientOn(c, p);
    if (c.kind === "yours" && !on && !c.checking) seats.push({ type: "notMine", engagementId: c.seatId! });
    if (c.kind === "claim" && on) seats.push({ type: "claimSeat", engagementId: c.seatId! });
    // A client from their Google Drive is theirs alone: Money keeps it, and nothing of it goes where another member could see it.
    if (c.kind === "add" && on && !c.own && !c.only) {
      const fields: Record<string, string> = { status: c.current ? "Active" : "Ended", ...(c.fn && FUNCTIONS.includes(c.fn) ? { function: c.fn } : {}), ...(c.role ? { role: c.role } : {}), operator: me.name.trim() };
      if (c.start && /^\d{4}-\d{2}$/.test(c.start)) fields.start = c.start;
      if (!c.current && c.end && /^\d{4}-\d{2}$/.test(c.end)) fields.end = c.end;
      seats.push({ type: "add", company: c.company, ...(c.companyId ? { companyId: c.companyId } : c.website ? { website: c.website } : {}), newEngagement: true, engagementFields: fields, operatorMemberId: "me" });
    }
  }
  const icp = icpOfChips(pr.chips);
  const { suggested } = pr.before;
  const seeds = [...new Set(pr.clients.filter((x) => clientOn(x, p) && x.companyId).map((x) => x.companyId!))];
  const like = likeStep(infos, me, seeds, [], icp);
  const fv = infos.length && pr.fn ? firstView(infos, me, { fn: pr.fn, icp, before: pr.before.picks, suggested }) : null;
  return {
    seats,
    like: like.empty || !like.ranked.length ? null : likeListAction(like.tokens, true),
    firstView: fv ? { type: "savedView", op: "save", name: fv.name, place: fv.place, criteria: fv.criteria, email: false } : null,
    profile: (firstViewId) => ({
      type: "profile",
      ...(pr.fn ? { function: pr.fn, goal: goalFor(pr.fn) } : {}),
      // The title set-up showed them ("Fractional Sales" when none was on file) is the one saved, so Your profile opens with it.
      ...(shownTitle(pr) && !realTitle(me.title) ? { title: shownTitle(pr) } : pr.title && pr.title !== realTitle(me.title) ? { title: pr.title } : {}),
      icp,
      ...(pr.chips.some((c) => c.why === UNKNOWN_WHY) ? {} : { guessed: guessedOf(pr.chips) }),
      // Their own answer only. Not answered: nothing is sent, so Merlin never holds a guess as theirs.
      ...(pr.fn && pr.before.answered ? { before: pr.before.picks.slice(0, BEFORE_MAX) } : {}),
      ...(firstViewId ? { firstView: firstViewId } : {}),
      ...pr.prefs,
    }),
  };
}

/** Beside a value saved before Merlin kept who chose it. */
const UNKNOWN_WHY = sourceWords(true, undefined, null);
/** The values on the review that Merlin suggested: neither chosen by the member nor from their chats. Settings says so later. */
export function guessedOf(chips: readonly IcpChip[]): IcpDropped {
  const out: IcpDropped = {};
  for (const c of chips) if (c.why !== "You chose" && c.why !== DRAFT_WHY && c.why !== ANSWER_WHY) (out[c.k] ??= []).push(c.v);
  return out;
}

/** The title set-up shows the member: theirs on file, else "Fractional <their function>". */
export const shownTitle = (pr: { title: string; fn: string | null }): string => pr.title || (pr.fn ? `Fractional ${namedFn(pr.fn) ?? pr.fn}` : "");

/* ---------- the three questions, when nothing is on file ---------- */

/** Under a company a test account is shown from the page it pasted, and Merlin does not have. */
export const TEST_ONLY_WORDS = "A test account doesn't add new companies.";

/** A client where another member holds an active seat in the same function (lib/table.ts HELD_BY_OTHER says the same). */
export const HELD_BY_OTHER_WORDS = "Someone else holds this seat. Merlin will ask them to confirm.";

/** The quick path asks for one to three past clients, by name or website. */
export const QUICK_CLIENTS = 3;
/** Beside a value the member's own AI app drafted. */
export const DRAFT_WHY = "From your chats";
/** Beside a value from the answer they pasted. */
export const ANSWER_WHY = "From your answer";
/** A typed client that reads as a website ("larkspur.example", "https://…"): found by its site, never added under it. */
export const looksLikeSite = (v: string) => /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(\/.*)?$/i.test(v.trim());
/** The quick path's answers as the audit reads them: up to three clients by name (a website is swapped for the company's name once it is found). */
export function quickRoles(clients: string[]): RoleRow[] {
  return cleanRoles(clients.map((c) => ({ company: c.trim(), title: "" })).filter((r) => r.company && !looksLikeSite(r.company))).slice(0, QUICK_CLIENTS);
}

/* ---------- Not now, then Finish set-up on another device ---------- */

/** What the first screens of set-up hold when the member says Not now: the function, the country, the companies typed. */
export interface StartAnswers {
  fn: string | null;
  country: string | null;
  /** The companies given so far, by name (picked, typed and not picked yet, or read from a profile). */
  companies: string[];
}
/**
 * Those answers as the server's draft (OnboardDraft, step 1: before the step-by-step path's first screen), so Finish
 * setting up shows them again in any browser. This device keeps the whole screen itself; the server keeps only what
 * the member said (fix3 #8: with nothing on the server, set-up came back at "Pick one way to start", the function gone).
 * Null when nothing was given.
 */
export function startDraft(a: StartAnswers, at = new Date().toISOString()): OnboardDraft | null {
  const names = [...new Set(a.companies.map((n) => n.trim()).filter((n) => n.length > 1))].slice(0, 20);
  if (!a.fn && !names.length) return null;
  return { step: 1, function: a.fn, title: "", icp: a.country ? { industries: [], employees: [], revenue: [], countries: [a.country] } : null, before: null, roles: false, email: true, clients: names.map((n) => `name:${n}`), views: [], saved: null, at };
}
/** The draft read back where this device kept nothing: the function, the country and the companies, on the three questions. Null with nothing to show. */
export function startFromDraft(d: Pick<OnboardDraft, "step" | "function" | "icp" | "clients"> | null | undefined): StartAnswers | null {
  if (!d || d.step > 1) return null;
  const companies = (d.clients ?? []).filter((c) => c.startsWith("name:")).map((c) => c.slice(5).trim()).filter(Boolean);
  if (!d.function && !companies.length) return null;
  return { fn: d.function ?? null, country: d.icp?.countries?.[0] ?? null, companies };
}
