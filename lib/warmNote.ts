/**
 * A warm note to someone in the member's own network (owner, 2026-12-13: "it reads like a cold email, but they came from
 * my own contacts"), and the plain words around it: where the person came from, and why there is no email.
 *
 * The note is built from facts on file only, never invented shared history:
 *
 *   when they connected   the LinkedIn export's Connected On day, the first or last email or meeting day from the
 *                         member's Google metadata (dates only, never what was written), or messages on Merlin
 *   where each one was    the member's own seat at that date, and the contact's company from a dated source that covers
 *                         that date (worked out on the server: lib/paths/index.ts knownView `then`)
 *   the company's signal  what the card shows: an open role, a gap on its team page, growth
 *   the member            their function, ideal client and a short line on recent work (their Evidence Bank)
 *   the ask               a soft one: a quick conversation, or who owns the function there
 *
 * A clause whose fact is missing is dropped. Recall is phrased gently ("I think I was at X then") and only said when the
 * date and the role overlap. With no history at all, "It's been a while since we connected" only where a connection
 * record exists (a LinkedIn connection, a saved contact, a contacts file row, messages on Merlin).
 *
 * The member is writing, so "I" and "we" (the two of them) are theirs. Merlin drafts, the member edits and sends.
 *
 * Pure: no I/O and relative imports only, so the app, the server's moves and the connector share it (lib/moveNote.ts).
 */
import type { PathSource } from "./paths/types";
import type { NetSource } from "./google/types";

/** How a dated tie came about. */
export type TieHow = "linkedin" | "email" | "meeting" | "message" | "touch";

/** The member's tie to someone in their own network, as dated facts on file. */
export interface WarmTie {
  /** The day they connected on LinkedIn (YYYY-MM-DD), from the member's own connections file. */
  connected: string | null;
  /** The first email or meeting day Merlin saw in the member's Google metadata (YYYY-MM-DD), and which. */
  first: { date: string; how: TieHow } | null;
  /** The last email, meeting or message day (YYYY-MM-DD), and which. */
  last: { date: string; how: TieHow } | null;
  /**
   * Where each of them was at the earliest dated tie (`then.at`), only from dated facts that cover that day: the member's
   * own seat, and the contact's company from a source dated at that time. Left out when neither is known.
   */
  then: { at: string; me: string | null; them: string | null } | null;
  /** A connection record exists: a LinkedIn connection, a saved contact, a contacts file row, Google metadata or messages. */
  record: boolean;
}

/** A warm note's facts (NoteFacts.warm): the tie, the company's signal as a clause after its name, and the member's recent work. */
export interface WarmFacts {
  tie: WarmTie;
  /** "lists no Sales leader on its team page", "is hiring a fractional VP Sales": after the company's name. Null: none on the card. */
  signal: string | null;
  /** One sentence on the member's recent work, from their Evidence Bank, already safe to say. Null: none. */
  recent: string | null;
}

const DAY = 86_400_000;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DATE = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/;
const flat = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
const dayOk = (d: string | null | undefined): d is string => !!d && DATE.test(d) && Number(d.slice(5, 7)) >= 1 && Number(d.slice(5, 7)) <= 12;

/** "March 2023", or "March" in the current year. Null for no day. */
export function monthWords(day: string | null | undefined, nowMs = Date.now()): string | null {
  if (!dayOk(day)) return null;
  const y = Number(day.slice(0, 4));
  const m = MONTHS[Number(day.slice(5, 7)) - 1];
  return y === new Date(nowMs).getUTCFullYear() ? m : `${m} ${y}`;
}

const daysSince = (day: string, nowMs: number) => (nowMs - Date.parse(`${day.slice(0, 10).padEnd(10, "-01").slice(0, 10)}T12:00:00Z`)) / DAY;

/* ---------- where the person came from ---------- */

/** The member's own words for each source of theirs. In the app only: a public page never names LinkedIn as a source. */
export const SOURCE_NAMES: Record<PathSource, string> = {
  linkedin: "LinkedIn connections",
  csv: "contacts file",
  google: "Google contacts",
  messages: "messages on Merlin",
};

/** Which of their Google sources, in the member's words: Contacts, Gmail or Calendar. */
function googleName(gsrc: readonly NetSource[] | null | undefined): string {
  const g = gsrc ?? [];
  if (g.includes("contacts")) return "Google contacts";
  if (g.includes("gmail") || g.includes("claude")) return "Gmail";
  if (g.includes("calendar")) return "Google Calendar";
  return "Google contacts";
}

/** The names of the member's own sources a person came from, in a fixed order, never a vague "imported contacts". */
export function sourceNames(src: readonly PathSource[], gsrc?: readonly NetSource[] | null): string[] {
  const out: string[] = [];
  if (src.includes("linkedin")) out.push(SOURCE_NAMES.linkedin);
  if (src.includes("csv")) out.push(SOURCE_NAMES.csv);
  if (src.includes("google")) out.push(googleName(gsrc));
  if (src.includes("messages")) out.push(SOURCE_NAMES.messages);
  return out;
}

const andList = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** "From your LinkedIn connections", "From your contacts file and Google contacts". Null with no source. */
export function sourceLine(src: readonly PathSource[], gsrc?: readonly NetSource[] | null): string | null {
  const names = sourceNames(src, gsrc);
  return names.length ? `From your ${andList(names)}` : null;
}

/* ---------- no email ---------- */

/**
 * Why there is no email for someone the member knows, in one plain line, naming the file or account it would have come
 * from: "Your LinkedIn connections file didn't include Justin's email." With Google connected and nothing there either,
 * it says that too. Null for someone not from the member's own sources (a record on Merlin): the page says "No email yet".
 */
export function noEmailWhy(first: string | null | undefined, src: readonly PathSource[] | null | undefined, googleOn = false): string | null {
  const s = src ?? [];
  const who = flat(first) ? `${flat(first)}'s` : "their";
  const files = [s.includes("linkedin") ? "LinkedIn connections" : null, s.includes("csv") ? "contacts file" : null].filter((x): x is string => !!x);
  if (files.length) {
    const what = files.length === 2 ? "LinkedIn connections and contacts file" : files[0] === "contacts file" ? "contacts file" : "LinkedIn connections file";
    const also = googleOn && !s.includes("google") ? ", and your Google contacts don't have it either" : "";
    return `Your ${what} didn't include ${who} email${also}.`;
  }
  if (s.includes("google")) return `Your Google contacts don't have ${who} email.`;
  if (s.includes("messages")) return `${flat(first) || "They"} hasn't shared an email with you on Merlin.`;
  return null;
}

/* ---------- the tie, from what the page has ---------- */

/** The tie for someone the member knows, from their entry (lib/paths/types.ts KnownPersonView) as the page has it. */
export function tieOf(k: {
  src?: readonly PathSource[] | null;
  connected?: string | null;
  first?: string | null;
  firstKind?: "Meeting" | "Email" | "Message" | null;
  last?: string | null;
  lastKind?: "Meeting" | "Email" | "Message" | null;
  then?: { at: string; me: string | null; them: string | null } | null;
}): WarmTie {
  const how = (x: string | null | undefined): TieHow => (x === "Meeting" ? "meeting" : x === "Email" ? "email" : x === "Message" ? "message" : "touch");
  const src = k.src ?? [];
  return {
    connected: dayOk(k.connected) ? k.connected : null,
    first: dayOk(k.first) ? { date: k.first, how: how(k.firstKind ?? k.lastKind) } : null,
    last: dayOk(k.last) ? { date: k.last, how: how(k.lastKind) } : null,
    then: k.then && dayOk(k.then.at) && (k.then.me || k.then.them) ? { at: k.then.at, me: flat(k.then.me) || null, them: flat(k.then.them) || null } : null,
    record: src.length > 0 || dayOk(k.connected) || dayOk(k.last),
  };
}

/* ---------- the note's sentences ---------- */

type Formality = "casual" | "neutral" | "formal";
export type WarmTone = Record<Formality, string>;
const same = (s: string): WarmTone => ({ casual: s, neutral: s, formal: s });
/** "Hired a ..." -> "hired a ...". "I", "SaaS" and "CRO" stay as they are. */
const lowerFirst = (v: string) => (/^(?:[A-Z][a-z]|A\s)/.test(v) ? v.charAt(0).toLowerCase() + v.slice(1) : v);
/** "since we last met", "since we were last in touch". */
const LAST_WORDS: Record<TieHow, string> = { meeting: "last met", email: "last emailed", message: "last messaged", linkedin: "connected", touch: "were last in touch" };
/** "since we first met". */
const FIRST_WORDS: Record<TieHow, string> = { meeting: "first met", email: "first emailed", message: "first messaged", linkedin: "connected", touch: "first connected" };

/**
 * The opening: how long since they were in touch, from the latest dated tie, or since they connected; with no date, "It's
 * been a while since we connected" where a connection record exists. Null with no record at all (nothing to say warmly).
 * `recent`: the last touch was within 60 days, so it is never "a while".
 */
export function openingLine(tie: WarmTie, nowMs = Date.now()): { line: WarmTone; recent: boolean } | null {
  const last = tie.last;
  if (last) {
    const verb = LAST_WORDS[last.how];
    if (daysSince(last.date, nowMs) < 60) return { line: same(`Hope you've been well since we ${verb}.`), recent: true };
    const when = monthWords(last.date, nowMs);
    return {
      line: {
        casual: `It's been a while since we ${verb}${when ? `, back in ${when}` : ""}.`,
        neutral: `It's been a while since we ${verb}${when ? `, back in ${when}` : ""}.`,
        formal: `It's been some time since we ${verb}${when ? `, back in ${when}` : ""}.`,
      },
      recent: false,
    };
  }
  if (tie.connected) {
    const when = monthWords(tie.connected, nowMs);
    const recent = daysSince(tie.connected, nowMs) < 60;
    if (recent) return { line: same("Good to be connected."), recent: true };
    return {
      line: {
        casual: `It's been a while since we connected on LinkedIn${when ? `, back in ${when}` : ""}.`,
        neutral: `It's been a while since we connected on LinkedIn${when ? `, back in ${when}` : ""}.`,
        formal: `It's been some time since we connected on LinkedIn${when ? `, back in ${when}` : ""}.`,
      },
      recent: false,
    };
  }
  if (tie.first) {
    const when = monthWords(tie.first.date, nowMs);
    return { line: same(`It's been a while since we ${FIRST_WORDS[tie.first.how]}${when ? `, back in ${when}` : ""}.`), recent: false };
  }
  if (tie.record) return { line: { casual: "It's been a while since we connected.", neutral: "It's been a while since we connected.", formal: "It's been some time since we connected." }, recent: false };
  return null;
}

/**
 * Gentle recall of where each of them was: "I think I was at Larkfield at the time, and you were at Copperleaf." Only from
 * `tie.then` (dated facts that overlap that day). "When we first connected" when the opening spoke of a later touch.
 */
export function recallLine(tie: WarmTie): WarmTone | null {
  const t = tie.then;
  if (!t || (!t.me && !t.them)) return null;
  // "At the time" when the opening spoke of that same day; else the day is the first one, said so.
  const opened = tie.last?.date ?? tie.connected ?? tie.first?.date ?? null;
  const when = opened === t.at ? "at the time" : "when we first connected";
  if (t.me && t.them) return same(`I think I was at ${t.me} ${when}, and you were at ${t.them}.`);
  if (t.me) return same(`I think I was at ${t.me} ${when}.`);
  return same(`I think you were at ${t.them} ${when}.`);
}

/** "I noticed Larkfield lists no Sales leader on its team page." Null without a signal. */
export function signalLine(company: string, signal: string | null | undefined): WarmTone | null {
  const s = flat(signal).replace(/[.!]+$/, "");
  if (!s || !flat(company)) return null;
  return { casual: `Noticed ${company} ${lowerFirst(s)}.`, neutral: `I noticed ${company} ${lowerFirst(s)}.`, formal: `I noticed that ${company} ${lowerFirst(s)}.` };
}

/**
 * The warm note's sentences in order, each fact-backed, with the indices a short note keeps and how they group into
 * paragraphs. `me`: the member as the note says them ("a fractional VP Sales"), their function and ideal client.
 * With no connection record at all there is no opening: the note starts with the signal or the work, and never claims a tie.
 */
export function warmSentences(
  f: { company: string; warm: WarmFacts; me: { as: string; fn: string | null; clients: string | null }; wantIntro?: boolean },
  nowMs = Date.now(),
): { sentences: WarmTone[]; short: number[]; groups: number[][]; recentOpen: boolean } {
  const open = openingLine(f.warm.tie, nowMs);
  const recall = recallLine(f.warm.tie);
  const sig = signalLine(f.company, f.warm.signal);
  const clients = f.me.clients ? f.me.clients.replace(/(\d)\s*[–-]\s*(\d)/g, "$1 to $2") : null;
  const fn = f.me.fn;
  const work: WarmTone = sig
    ? fn
      ? {
          casual: `That's usually when ${fn} needs an owner, which is the work I do as ${f.me.as}${clients ? ` for ${clients}` : ""}.`,
          neutral: `That's usually when ${fn} needs an owner, which is the work I do as ${f.me.as}${clients ? ` for ${clients}` : ""}.`,
          formal: `In my experience that's when ${fn} needs an owner, which is the work I do as ${f.me.as}${clients ? ` for ${clients}` : ""}.`,
        }
      : same(`That's the kind of moment I help with as ${f.me.as}${clients ? `, working with ${clients}` : ""}.`)
    : same(`I've been working as ${f.me.as}${clients ? ` with ${clients}` : ""}, and ${f.company} came up for me.`);
  const recent = flat(f.warm.recent) ? same(flat(f.warm.recent)) : null;
  const ask: WarmTone = f.wantIntro
    ? { casual: `Open to pointing me to whoever owns ${fn ?? "that"} there?`, neutral: `Would you be open to pointing me to whoever owns ${fn ?? "that"} there?`, formal: `Would you be willing to point me to whoever is responsible for ${fn ?? "that"} there?` }
    : { casual: "Open to a quick conversation?", neutral: "Would you be open to a quick conversation?", formal: "Would you be open to a brief conversation?" };
  const sentences: WarmTone[] = [];
  const at = (x: WarmTone | null) => (x ? sentences.push(x) - 1 : -1);
  const iOpen = at(open?.line ?? null);
  const iRecall = at(open ? recall : null);
  const iSig = at(sig);
  const iWork = at(work);
  const iRecent = at(recent);
  const iAsk = at(ask);
  const groups = [[iOpen, iRecall], [iSig, iWork], [iRecent], [iAsk]].map((g) => g.filter((i) => i >= 0)).filter((g) => g.length);
  const short = [iOpen, iSig >= 0 ? iSig : iWork, iAsk].filter((i) => i >= 0);
  return { sentences, short, groups, recentOpen: !!open?.recent };
}

/* ---------- the member's recent work ---------- */

/**
 * One sentence on the member's recent work from their newest Evidence Bank case, as anyone may read it (the client named
 * only when the member chose to name them, else its label), with its first outcome when there is one:
 * "Recently I worked with a SaaS company, $10M to $50M, where win rate went from 22% to 31%." Null without a case.
 */
export function recentWorkLine(c: { client: string; outcomes?: readonly { k: string; before: string; after: string; unit?: string }[] } | null | undefined): string | null {
  const who = flat(c?.client);
  if (!c || !who) return null;
  const unit = (v: string, u?: string) => `${v}${u && v && !v.endsWith(u) ? (/^[%x]$/.test(u) ? u : ` ${u}`) : ""}`.trim();
  const o = (c.outcomes ?? []).find((x) => flat(x.k) && flat(x.before) && flat(x.after));
  const client = /^(?:A|An)\s/.test(who) ? lowerFirst(who) : who;
  const out = o ? `, where ${lowerFirst(flat(o.k)).replace(/^([A-Z]{2,})/, "$1")} went from ${unit(flat(o.before), o.unit)} to ${unit(flat(o.after), o.unit)}` : "";
  return `Recently I worked with ${client.replace(/[.,;]+$/, "")}${out}.`.replace(/\s+/g, " ");
}

/**
 * A card's demand line as a clause after the company's name, for "I noticed <company> ...", or null when it doesn't read
 * as one (then the note says nothing about it rather than guess): "No Sales leader on their team page (checked Nov 2026)"
 * -> "lists no Sales leader on its team page", "Hired a fractional CMO 2 months ago" -> "hired a fractional CMO 2 months
 * ago", "A fractional Sales seat ended" -> "recently ended a fractional Sales seat".
 */
export function signalOf(line: string | null | undefined): string | null {
  const t = flat(line).split(" · ")[0].replace(/\s*\((?:checked|as of|read)[^)]*\)\s*$/i, "").replace(/[.!]+$/, "").trim();
  if (!t) return null;
  let r: RegExpExecArray | null;
  if ((r = /^No (.{1,40}?) leader (?:listed )?on (?:their|its) team page$/i.exec(t))) return `lists no ${r[1]} leader on its team page`;
  if ((r = /^A fractional (.{1,40}?) seat (ended|opened|opening up)$/i.exec(t))) return r[2].toLowerCase() === "ended" ? `recently ended a fractional ${r[1]} seat` : `has a fractional ${r[1]} seat opening up`;
  if (/^(?:Hired|Raised|Posted|Lists|Added|Lost|Grew|Opened|Is|Has|Just|Doubled|Tripled|Expanded|Launched)\b/.test(t)) return lowerFirst(t);
  return null;
}
