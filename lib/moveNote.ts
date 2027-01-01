/**
 * The drafted note for a move (Home's "Your three moves today", lib/moves.ts): the facts it may
 * use, and the words. Every note to a company (someone the member knows there, the buyer, an open role, an intro ask)
 * is written by the one outreach engine, lib/outreachStory.ts (docs/outreach-logic.md): a true trigger, the member's
 * closest proof, a short guess and a fitting ask, or nothing and the gate. Peer notes keep a template for each situation (someone the member knows, asking for an intro, the seat
 * holder, an invite to connect, an open role), the member's voice applied to it (lib/voice.ts), and
 * the links that open it in their own mail. No service writes a note: the words are these
 * templates, filled with facts already on the member's own screen. Never a locked fact, a rate or
 * anything from another member.
 *
 * Kept apart from lib/moves.ts so Home's first paint doesn't carry the templates: the page loads
 * this with the note's sheet, the first time a note is opened (app/post/MoveNote.tsx).
 *
 * Pure: no I/O and relative imports only.
 */
import type { RadarKind, RadarRow } from "./radar/types";
import { tidyLine } from "./matchRules";
import { clientKinds, firstOf, myWords, seatWords, sharedLine, type SharedCompanies } from "./partners";
import { NEUTRAL_VOICE, PART, VOICE_SENTENCES, asSentence, expandContractions, fitParts, namesIn, phraseSlot, styleOf, type NotePart, type VoiceFormality, type VoiceProfile, type VoiceStyle } from "./voice";
import { hiredWords, knowTie, sinceMonth, type BuyerCtx, type Move, type MoveMe } from "./moves";
import type { IntroAsk } from "./paths/intro";
import { historyLines, openingLine, sourceNames, type WarmFacts, type WarmTie } from "./warmNote";
import { hiringManager, peerNote, peerTieOf, roleWords, storyNote, type PeerTie, type StoryLine, type Fix, type Gate, type MemberProof, type Rung, type Story, type StoryCompany, type StoryFact, type StoryIn, type StoryTie, type Trigger } from "./outreachStory";

const flat = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
/** "Hired a ..." -> "hired a ...", "A fractional ..." -> "a fractional ...". "I", "SaaS" and "CRO" stay as they are. */
const lowerFirst = (v: string) => (/^(?:[A-Z][a-z]|A\s)/.test(v) ? v.charAt(0).toLowerCase() + v.slice(1) : v);

/* ---------- the drafted note ---------- */

export type NoteKind = "know" | "knowHolder" | "intro" | "holderMessage" | "holderInvite" | "buyer" | "role" | "roleCold" | "ask" | "introAsk" | "peerInvite" | "firstTouch";

/** Every fact a note may use. Each one is on the member's own screen already. */
export interface NoteFacts {
  kind: NoteKind;
  /** The company's name: a note is only drafted for a company the member can see. */
  company: string;
  /** Who it goes to, when it goes to someone. */
  to: { name: string; email: string | null; from: "your own contacts" | "unlocked on Merlin" | null } | null;
  /** "March": the month they last met, when it was more than a month ago. */
  since: string | null;
  /** What happened there, as a clause after "I saw": "Larkfield Robotics hired a fractional CRO 2 months ago". */
  saw: string | null;
  /** The member: their first name, full name, "a fractional RevOps leader", their function, the kind of clients they want. */
  me: { first: string; name: string; as: string; fn: string | null; clients: string | null };
  /** "the fractional CMO seat", for a seat holder. */
  seat: string | null;
  /** The open role's title, for a reply. */
  role: string | null;
  /** The seat's claim link with the member's invite code, for an invite to connect. */
  link: string | null;
  /** "ask" (Your network's People who can introduce you): who they are to the member, an investor or another fractional. */
  via?: "investor" | "fractional";
  /** "buyer" (and a reply to the open role sent to the buyer): the company's free facts the note's pattern line uses. */
  pattern?: BuyerCtx | null;
  /** "knowHolder": the seat their own contact holds there ("the Marketing seat"), and whether it is still going. */
  held?: { seat: string; now: boolean } | null;
  /** "knowHolder", "holderMessage" and "holderInvite": the fractional the note goes to (lib/outreachStory.ts peerNote). */
  peer?: { now: boolean; undated?: boolean; fn: string | null; tie: PeerTie; onMerlin: boolean } | null;
  /** "peerInvite": they serve companies in the member's Crystal Ball, named only where the member has them unlocked (lib/partners sharedLine). */
  shared?: SharedCompanies | null;
  /**
   * "introAsk": the specific ask for an introduction (lib/paths/intro.ts): the companies in the
   * member's own list this person can introduce them to, named only where the member may see them,
   * how the person reaches each, and who to meet. Without it, "ask" asks generally.
   */
  intro?: IntroAsk | null;
  /** "firstTouch": they are asked for an introduction, not to talk themselves. */
  wantIntro?: boolean;
  /**
   * Someone in the member's own network (lib/warmNote.ts): the dated tie on file, the company's signal and the member's
   * recent work. With it the note is warm: when they connected, where each was then, the signal, the work, a soft ask.
   */
  warm?: WarmFacts | null;
  /**
   * The story's facts (lib/outreachStory.ts, docs/outreach-logic.md): the company's triggers and free facts from the
   * member's own record of it, the member's proof (their seats and Evidence Bank results), and the warm path. Every
   * outreach note is written from these and nothing else, or not drafted at all (the gate).
   */
  story?: { company: StoryCompany; proof: MemberProof | null; tie?: StoryTie | null } | null;
  /**
   * The function the note is written for when it is not the member's own (Move.noteFn): the open role they picked on
   * Hiring now. The note speaks about that role's function; who the member is and their proof stay their own.
   */
  forFn?: string | null;
  /** Who an ask for an introduction asks to meet, by name (Move.noteMeet). */
  meet?: string | null;
}

/** "SaaS", "software", "manufacturing": the industry as a note says it before "company". Null when it reads badly there. */
export function industryWord(v: string | null | undefined): string | null {
  const t = flat(v).replace(/\s*\(.*\)$/, "").replace(/\s*&\s*/g, " and ");
  if (!t || t.length > 30 || /\b(other|services?)\b/i.test(t) || /\//.test(t)) return null;
  // A plain word goes lower case ("Manufacturing" -> "manufacturing"); one with its own capitals stays ("SaaS", "B2B", "AI").
  return t.split(" ").map((w) => (/^[A-Z][a-z]+$/.test(w) ? w.toLowerCase() : w)).join(" ");
}
/** "past $5M", from a revenue band ("$5M–$20M", "$50M+"). Null under $1M, pre-revenue, or when it says nothing. */
export function revenueWord(v: string | null | undefined): string | null {
  const m = /^\$(\d+(?:\.\d+)?[KMB])/i.exec(flat(v));
  return m ? `past $${m[1].toUpperCase()}` : null;
}

/**
 * The pattern a note to the buyer says why now with, from the company's free facts only:
 * "When a SaaS company is past $5M and has a fractional CMO but no Sales leader yet, Sales is
 * usually what needs an owner next." "no Sales leader yet" only when their team page was read and
 * names nobody there (lib/leaders), else "and no fractional Sales seat yet" when none is on file.
 */
export function patternLine(p: BuyerCtx | null | undefined, fn: string | null, sawHire = false): Tone | null {
  // FUNC-1: a seat in the member's function is going there now, so the function has an owner: the pattern is not said.
  if (!fn || p?.led) return null;
  const ind = industryWord(p?.industry);
  const rev = revenueWord(p?.revenue);
  const hired = p?.hired ? hiredWords(p.hired.role, p.hired.fn).replace(/^their /, "") : null;
  const a = (w: string) => (/^[aeiou]/i.test(w) ? "an" : "a");
  const co = ind ? `${a(ind)} ${ind} company` : "a company";
  if (!hired && !rev) return null;
  let when: string;
  if (sawHire) {
    // The note just said what they hired: the pattern says what usually follows it.
    const gap = p?.noLeader ? ` and has no ${fn} leader yet` : "";
    when = `When ${co}${rev ? ` ${rev}` : ""} makes that hire${gap}`;
  } else if (hired) {
    const gap = p?.noLeader ? ` but no ${fn} leader yet` : p?.gap ? ` and no fractional ${fn} seat yet` : "";
    when = `When ${co}${rev ? ` is ${rev} and` : ""} has a ${hired}${gap}`;
  } else when = `When ${co} is ${rev}`;
  return {
    casual: `${when}, ${fn} is usually what needs an owner next.`,
    neutral: `${when}, ${fn} is usually what needs an owner next.`,
    formal: `In my experience, when ${when.slice(5)}, ${fn} is usually the next function to need an owner.`,
  };
}

/**
 * What the pattern line states about the company, each with the field of the record it is read from (QA audit FUNC-1:
 * "limit draft claims to facts on the company record and name the source next to each"). The note's sheet lists them
 * under the draft, and scripts/test-func.mts checks every one against the record (lib/moves.ts ctxProblems). The same
 * conditions as patternLine, so a claim the line makes is always in this list. Pure.
 */
export interface NoteClaim {
  /** What the note says: "a SaaS company", "past $1M", "has a fractional COO", "no Sales leader yet". */
  says: string;
  /** Where it is on the record: "Industry", "Revenue", "A current seat", "Their team page", "Seats on file". */
  from: string;
  /** The record's field: "company.industry", "company.revenue", "seat:<id>", "company.leads", "company.seats". */
  field: string;
}
export function patternClaims(p: BuyerCtx | null | undefined, fn: string | null, sawHire = false): NoteClaim[] {
  if (!fn || !p || p.led) return [];
  const ind = industryWord(p.industry);
  const rev = revenueWord(p.revenue);
  const hired = p.hired ? hiredWords(p.hired.role, p.hired.fn).replace(/^their /, "") : null;
  if (!hired && !rev) return [];
  const out: NoteClaim[] = [];
  if (ind) out.push({ says: `${/^[aeiou]/i.test(ind) ? "an" : "a"} ${ind} company`, from: "Industry", field: "company.industry" });
  if (rev) out.push({ says: rev, from: "Revenue", field: "company.revenue" });
  if (hired && !sawHire) out.push({ says: `has a ${hired}`, from: "A current seat", field: `seat:${p.hired?.seatId ?? ""}` });
  if (hired || sawHire) {
    if (p.noLeader) out.push({ says: `no ${fn} leader yet`, from: "Their team page", field: "company.leads" });
    else if (p.gap && !sawHire) out.push({ says: `no fractional ${fn} seat yet`, from: "Seats on file", field: "company.seats" });
  }
  return out;
}

/**
 * Every claim this note makes, with where it is on file: the facts its story cites (lib/outreachStory.ts), the company's
 * and the member's own. The note's sheet lists them under the draft.
 */
export function noteClaims(f: NoteFacts | null | undefined): NoteClaim[] {
  if (!f || !STORY_KINDS.has(f.kind)) return [];
  return (draftNote(f).facts ?? []).map((x) => ({ says: x.says, from: x.from, field: x.field }));
}

/** A role's title as a note may say it: no bracket, no rate, no company after "at". */
export function safeRole(title: string | null | undefined): string | null {
  const t = flat(title)
    .replace(/\s*[([{].*$/, "")
    .split(/\s+(?:at|@)\s+|\s[|–—-]\s|,/i)[0]
    .replace(/[$€£]\s?[\d.,]+\s?[kKmM]?(\s?(\/|per|a)\s?\w+)?/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return t && !/\d{2,}/.test(t) ? t.slice(0, 60) : null;
}

/**
 * What happened, as a clause a note can say after "I saw", from the row's first line (which never
 * carries a name) and the company's name. Money raised is said without the amount.
 */
export function sawClause(row: RadarRow, company: string, nowMs = Date.now()): string | null {
  const kind: RadarKind | undefined = row.kinds[0];
  const head = flat(row.lines[0]).split(" · ")[0];
  if (!kind || !head) return null;
  switch (kind) {
    case "adjacent":
      return `${company} ${lowerFirst(head)}`;
    case "role": {
      const t = safeRole(head.replace(/^(?:New )?(?:open now|(?:open|fractional|advisory|interim|contract|full-time) role):\s*/i, ""));
      return t ? `${company} posted an open ${t} role` : `${company} posted an open fractional role`;
    }
    case "seat": {
      // "A fractional Sales seat ended" -> "that a fractional Sales seat ended at Acme": a clause after "I saw" that reads as English.
      const rest = head.replace(/^(?:a|an|their|the)\s+/i, "");
      return `that a ${lowerFirst(rest)} at ${company}`;
    }
    case "funding":
      // A pick's raise can be older than Crystal Ball's (lib/picks/say.ts).
      return `${company} ${nowMs - Date.parse(row.sigs?.[0]?.at ?? "") > 60 * 86_400_000 ? "" : "just "}raised a round`;
    case "investor-new-company":
      // One that joined a larger company has no approved clause.
      return row.sigs?.[0]?.say?.joined ? null : `${company} has a new investor`;
    case "investor-add-on":
      return `${company} just added another company`;
    case "sales-build":
      return `${company} ${lowerFirst(head)}`;
    case "departure":
      // A company has one CEO: a note never opens with that one person gone.
      if (row.sigs?.[0]?.say?.fn === "Executive" || /\bits CEO\b/.test(head)) return null;
      return `${company} ${lowerFirst(head)}`;
  }
  return null;
}

/** The facts for a move's note, or null when the move has nothing to draft (a locked company, a locked seat holder). */
export function noteFacts(m: Move, row: RadarRow, me: MoveMe, origin = "", nowMs = Date.now()): NoteFacts | null {
  const f = noteFactsBase(m, row, me, origin, nowMs);
  if (!f) return null;
  return STORY_KINDS.has(f.kind) ? { ...f, story: storyCtxOf(m, me, f, nowMs) } : f;
}

/** The notes the outreach engine writes: every note about a company. Peer notes (a seat holder, an invite, an ask) keep their templates. */
export const STORY_KINDS: ReadonlySet<NoteKind> = new Set<NoteKind>(["know", "intro", "buyer", "role", "roleCold", "firstTouch"]);

/**
 * The story's facts for a move: the company's (Move.story, from its record), else what the move itself carries (its open
 * role, the buyer's free facts); the member's proof (MoveMe.proof); and the warm path (someone they know: the dated tie's
 * opening and recall lines, nothing else).
 */
export function storyCtxOf(m: Move, me: MoveMe, f: Pick<NoteFacts, "kind" | "warm">, nowMs = Date.now()): NonNullable<NoteFacts["story"]> {
  const company: StoryCompany = m.story ?? fallbackCompany(m);
  let tie: StoryTie | null = null;
  if (m.way.kind === "know") {
    const w = f.warm ?? null;
    // First-hand shared history only (lib/warmNote.ts historyLines): never a bare connection or its date.
    const p = m.way.person;
    const who = flat(p.name).split(" ")[0] || "They";
    const names = p.src?.length ? sourceNames(p.src, p.gsrc) : [];
    const via = names.length ? `${who} is in your ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0]}` : `${who} is someone you know`;
    tie = { kind: "known", lines: w ? historyLines(w.tie, nowMs) : [], via };
  }
  // Introduced to them: who did it opens the note, unless the two have met, written or worked together before.
  if (m.noteBy && !tie?.lines?.some((l) => !/introduce myself/.test(l))) tie = introTie(m.noteBy);
  return { company, proof: me.proof ?? null, tie };
}
/** The introduction a member says was made ("Yes, Dana did"): the note's opening, and its line in their own panel. */
export const introTie = (by: string): StoryTie => ({ kind: "introMade", name: flat(by), via: `${flat(by).split(" ")[0]} introduced you` });

/** A company's story from the move alone (no record at hand): its open role, with the posting's own day only. */
function fallbackCompany(m: Move): StoryCompany {
  const triggers: Trigger[] = [];
  if (m.open) {
    const pub = m.open.public ?? (!!m.open.posting || !!m.open.posted);
    triggers.push({ id: `t:role:${m.open.seatId}`, kind: "role", fn: m.open.fn, title: roleWords(m.open.title), day: m.open.posted ? m.open.since : null, from_label: pub ? "An open role" : "An open role a member added", field: `seat:${m.open.seatId}`, ...(pub ? {} : { private: true }) });
  }
  const ctx = m.way.kind === "buyer" ? m.way.ctx : null;
  return { name: m.hidden ? null : m.name, locked: m.hidden, industry: ctx?.industry ?? null, size: null, revenue: ctx?.revenue ?? null, region: null, triggers, shape: null };
}

function noteFactsBase(m: Move, row: RadarRow, me: MoveMe, origin = "", nowMs = Date.now()): NoteFacts | null {
  if (m.hidden || !m.name) return null;
  const kind: NoteKind | null =
    m.do === "message"
      ? m.way.kind === "know" && m.way.person.seat
        ? "knowHolder"
        : "know"
      : m.do === "intro"
        ? "intro"
        : m.do === "holderMessage"
          ? "holderMessage"
          : m.do === "holderInvite"
            ? "holderInvite"
            : m.do === "buyer"
              ? "buyer"
              : m.do === "reply"
                ? m.way.kind === "know"
                  ? "role"
                  : "roleCold"
                : null;
  if (!kind) return null;
  const meFacts = { first: firstOf(me.name), name: flat(me.name), as: myWords(me.title, me.function), fn: me.function && me.function !== "Other" && me.function !== "Executive" ? me.function : null, clients: clientKinds(me.icp) };
  const base = { kind, company: m.name, since: null as string | null, saw: sawClause(row, m.name), me: meFacts, seat: null as string | null, role: null as string | null, link: null as string | null, ...(m.noteFn ? { forFn: m.noteFn } : {}), ...(m.noteMeet ? { meet: m.noteMeet } : {}) };
  // Someone in the member's own network: the warm facts on file (lib/warmNote.ts), whatever the note's situation.
  const warm = m.way.kind === "know" ? warmFactsOf(m, base.saw) : null;
  // A contact of theirs who holds or held a seat there: a peer's note, whatever the tie (lib/outreachStory.ts peerNote).
  if (kind === "knowHolder" && m.way.kind === "know" && m.way.person.seat) {
    const p = m.way.person;
    const st = p.seat!;
    const tie = knowTie(p, nowMs);
    return { ...base, saw: null, to: { name: p.name, email: p.email, from: p.email ? (p.unlocked ? "unlocked on Merlin" : "your own contacts") : null }, held: { seat: st.fn && st.fn !== "Other" ? `the ${st.fn} seat` : "the seat", now: st.now }, peer: { now: st.now, undated: !!st.undated, fn: st.fn, tie, onMerlin: !!p.src?.includes("messages") } };
  }
  if (m.way.kind === "know" && m.way.person.notMet) {
    // Someone the member hasn't met: a first touch, never "It's been a little while". With a connection record on file
    // (lib/warmNote.ts), the warm note instead: "It's been a while since we connected", never shared history it lacks.
    const p = m.way.person;
    const role = safeRole(m.open?.title);
    return { ...base, kind: "firstTouch", saw: role ? null : base.saw, to: { name: p.name, email: p.email, from: p.email ? (p.unlocked ? "unlocked on Merlin" : "your own contacts") : null }, role, wantIntro: kind === "intro", warm };
  }
  if (m.way.kind === "know") {
    const p = m.way.person;
    return { ...base, to: { name: p.name, email: p.email, from: p.email ? (p.unlocked ? "unlocked on Merlin" : "your own contacts") : null }, since: sinceMonth(p.last, nowMs), role: kind === "role" ? safeRole(m.open?.title) : null, warm };
  }
  if (m.way.kind === "buyer" && m.way.name) {
    const w = m.way;
    const email = w.email && w.email !== "locked" ? w.email : null;
    return { ...base, to: { name: w.name!, email, from: email ? "unlocked on Merlin" : null }, role: kind === "roleCold" ? safeRole(m.open?.title) : null, pattern: w.ctx };
  }
  if (m.way.kind === "holder" && m.way.name) {
    const link = kind === "holderInvite" && m.way.invite ? `${origin}${m.way.invite.path}` : null;
    const w = m.way;
    return { ...base, saw: null, to: { name: w.name!, email: w.email, from: w.email ? (w.own ? "your own contacts" : "unlocked on Merlin") : null }, seat: seatWords(w.role, w.fn), link, peer: { now: !!w.now, undated: !!w.undated, fn: w.fn, tie: w.tie ?? "never", onMerlin: w.member } };
  }
  if (m.way.kind === "role") return { ...base, to: null, role: safeRole(m.way.title) };
  return null;
}

/**
 * The warm facts for a note to someone the member knows (lib/warmNote.ts): their tie as the page gave it (KnowPerson.warm),
 * else what the move carries (the last touch, from the member's own Google metadata or messages: they are in the member's
 * own network, so a connection record exists). The signal: the card's (Move.signal), else an open role in the member's
 * function, else what happened there when it reads as a clause after the company's name. Never a fact that isn't on file.
 */
export function warmFactsOf(m: Move, saw: string | null): WarmFacts | null {
  if (m.way.kind !== "know" || !m.name) return null;
  const p = m.way.person;
  const how = p.meetings ? ("meeting" as const) : p.emails ? ("email" as const) : ("touch" as const);
  const tie: WarmTie = p.warm ?? { connected: null, first: null, last: p.last ? { date: p.last, how } : null, then: null, record: true };
  const role = safeRole(m.open?.title);
  const hiring = role ? `is hiring ${/^[aeiou]/i.test(role) ? "an" : "a"} ${role.replace(/^(Fractional|Interim|Part-time)\b/, (w) => w.toLowerCase())}` : null;
  const fromSaw = saw && saw.startsWith(`${m.name} `) ? saw.slice(m.name.length + 1) : null;
  const signal = flat(m.signal) || hiring || fromSaw || null;
  return { tie, signal, recent: flat(m.recent) || null };
}

type Tone = Record<VoiceFormality, string>;
/** A template: five sentences in order, and the three a short note keeps. */
interface Template {
  subject: string;
  sentences: Tone[];
  short: number[];
  /** Of the short note's: the ones that go when there still isn't room. */
  spare?: number[];
  /** Which sentence of an entry carries it, where it isn't the first (lib/voice.ts NotePart). */
  holds?: Record<number, NotePart["holds"]>;
  /** A paragraph that always closes the note, whatever its length (the claim link). */
  tail?: string;
  /** How the sentences group into paragraphs (a warm note): left out, the opening pair, the middle and the ask. */
  groups?: number[][];
  /** The opening already asks after them ("Hope you've been well since..."): no small talk before it. */
  noSmalltalk?: boolean;
  /** The outreach engine's: the gate (no note), its stories (angles), and the facts they cite. */
  gate?: Gate;
  stories?: { story: Story; t: Template }[];
  facts?: StoryFact[];
  /** The ladder's rung, and the optional ways to make the note more personal (lib/outreachStory.ts). */
  rung?: Rung;
  improve?: Fix[];
}

/** A note the outreach engine wrote (lib/outreachStory.ts): its stories in order, or the gate. */
function storyTemplate(f: NoteFacts, brief = false): Template {
  const st = f.story ?? { company: { name: f.company, locked: false, industry: null, size: null, revenue: null, region: null, triggers: [], shape: null }, proof: null, tie: null };
  const r = storyNote({ ...storyInOf(f, st), ...(brief ? { brief } : {}) });
  if (!r.ok) return { subject: "", sentences: [], short: [], gate: r.gate, facts: r.facts };
  // The member's voice: the ask reads in their tone, and a short voice keeps the tie's first line, the reason with who
  // they are, the proof and the ask (the bridge goes first).
  const toned = (l: StoryLine): Tone =>
    l.part === "ask"
      ? {
          casual: l.text.replace("Could I send a", "Could I send over a").replace("Do you have 20 minutes", "Got 20 minutes"),
          neutral: l.text,
          formal: l.text.replace("Could I send a", "May I send you a").replace("Happy to share", "I'd be glad to share").replace("Do you have 20 minutes", "Would you have 20 minutes").replace("I can send a short note", "I would be glad to send a short note"),
        }
      : same(l.text);
  const asTemplate = (x: Story): Template => ({
    subject: x.subject,
    sentences: x.lines.map(toned),
    short: x.lines.map((l, k) => (l.part === "bridge" || (l.part === "tie" && x.lines.findIndex((y) => y.part === "tie") !== k) ? -1 : k)).filter((k) => k >= 0),
    groups: x.groups,
    // No room for all of it: a note led by the timing gives up the proof, one led by the result gives up how they know each other.
    spare: x.lines.map((l, k) => (x.lines.some((y) => y.part === "now") && l.part === (x.angle === "trigger" ? "me" : st.tie?.kind === "introMade" ? "now" : "tie") ? k : -1)).filter((k) => k >= 0),
    // The ask's question is what a short note ends on.
    holds: Object.fromEntries(x.lines.map((l, k) => [k, l.part === "ask" ? ("question" as const) : 0])),
    noSmalltalk: x.lines.some((l) => l.part === "tie" && /^Hope you've been well/.test(l.text)),
  });
  return { ...asTemplate(r.stories[0]), stories: r.stories.map((x) => ({ story: x, t: asTemplate(x) })), facts: r.facts, rung: r.rung, improve: r.improve };
}

/** The notes to a fractional about a seat of theirs (lib/outreachStory.ts peerNote). */
const PEER_KINDS: ReadonlySet<NoteKind> = new Set<NoteKind>(["knowHolder", "holderMessage", "holderInvite"]);

/**
 * The note asks a person for help reaching the company (an introduction, or a word from a fractional who held a seat
 * there): once it went, the deal waits on them ("Asked Dana"), and the company itself is not Sent (lib/pipeline.ts askIntro).
 */
export const noteAsks = (f: Pick<NoteFacts, "kind" | "wantIntro" | "peer">): boolean =>
  // A catch-up with the fractional who is in a seat there now, or in one with no dates, asks for nothing: nobody is waited on.
  !(PEER_KINDS.has(f.kind) && (f.peer?.now || f.peer?.undated)) &&
  ["intro", "introAsk", "ask", "knowHolder", "holderMessage", "holderInvite"].includes(f.kind) || (f.kind === "firstTouch" && !!f.wantIntro);

/** The engine's input for a note: who it goes to (by name, or the posting's hiring manager by role), and how it asks. */
export function storyInOf(f: NoteFacts, st: NonNullable<NoteFacts["story"]>): StoryIn {
  const intro = f.kind === "intro" || f.kind === "role" || (f.kind === "firstTouch" && !!f.wantIntro);
  const to = f.to ? { name: f.to.name, title: null } : f.kind === "roleCold" ? { name: null, title: null, role: hiringManager(f.role) } : null;
  return { company: st.company, me: { first: f.me.first, name: f.me.name, as: f.me.as, fn: f.me.fn, proof: st.proof }, to, tie: st.tie ?? null, mode: intro ? "intro" : f.kind === "roleCold" ? "role" : "talk", ...(f.forFn ? { about: f.forFn } : {}), ...(f.meet ? { meet: f.meet } : {}) };
}

const same = (x: string): Tone => ({ casual: x, neutral: x, formal: x });

function template(f: NoteFacts, brief = false): Template {
  // Every note about a company: the outreach engine, or the gate.
  if (STORY_KINDS.has(f.kind)) return storyTemplate(f, brief);
  const co = f.company;
  const me = f.me.as;
  const fn = f.me.fn;
  const since: Tone = f.warm && openingLine(f.warm.tie)
    ? openingLine(f.warm.tie)!.line
    : f.since
    ? { casual: `It's been a minute since ${f.since}.`, neutral: `It's been since ${f.since}, which is too long.`, formal: `It's been some time since we last spoke in ${f.since}.` }
    : { casual: "It's been a minute.", neutral: "It's been a little while.", formal: "It's been some time since we last spoke." };
  switch (f.kind) {
    case "knowHolder":
    case "holderMessage":
    case "holderInvite": {
      const x: NonNullable<NoteFacts["peer"]> = f.peer ?? { now: false, fn: null, tie: "never" as const, onMerlin: false };
      const n = peerNote({ company: co || null, now: x.now, undated: x.undated, fn: x.fn, tie: x.tie, onMerlin: x.onMerlin, me: { first: f.me.first, as: me }, link: f.kind === "holderInvite" ? f.link : null });
      return { subject: n.subject, sentences: n.sentences, short: n.short, spare: n.spare, holds: n.holds, groups: n.groups, noSmalltalk: true, ...(n.tail ? { tail: n.tail } : {}) };
    }
    case "peerInvite": {
      // Fractionals' Invite to connect: a fractional who serves the same kind of clients. `seat` is their side ("RevOps"), when known.
      const kinds = f.me.clients ?? "the same kind of companies";
      const side = f.seat ? ` on the ${f.seat} side` : "";
      return {
        subject: "Comparing notes on clients",
        sentences: [
          { casual: `I'm ${me} working with ${kinds}.`, neutral: `I'm ${me} and I work with ${kinds}.`, formal: `I'm ${me} and I work with ${kinds}.` },
          f.shared
            ? { casual: sharedLine(f.shared), neutral: sharedLine(f.shared), formal: sharedLine(f.shared) }
            : {
                casual: `Looks like you serve the same kind of clients${side}.`,
                neutral: `It looks like you serve the same kind of clients${side}.`,
                formal: `It appears you serve the same kind of clients${side}.`,
              },
          {
            casual: "I'd love to compare notes on who we each work with and where we could bring each other in.",
            neutral: "I'd like to compare notes on who we each work with and where we could bring each other in.",
            formal: "I'd value comparing notes on who we each work with and where we might bring each other in.",
          },
          { casual: "No pitch, just two people serving the same clients.", neutral: "No pitch, just two people serving the same clients.", formal: "There's no pitch here, simply two people serving the same clients." },
          { casual: "Up for connecting?", neutral: "Open to connecting?", formal: "Would you be open to connecting?" },
        ],
        short: [0, 1, 4],
        spare: [1],
        ...(f.link ? { tail: `I'm on Merlin, a data exchange for fractional operators. Connect with me there:\n${f.link}` } : {}),
      };
    }
    case "ask": {
      // Asking someone who can introduce the member to companies they know: what Merlin knows is who they are, never who they know.
      // A fellow fractional is never asked for their own clients (owner, Dec 23, 2026): the catch-up, help first, in the owner's words.
      if (f.via === "fractional") {
        const n = peerNote({ company: null, now: true, fn: null, tie: "well", onMerlin: true, me: { first: f.me.first, as: me } });
        const help = "et me know if you have any projects I can support you on, or if you need help with anything outside your focus.";
        return { subject: "Catching up", sentences: [since, { casual: `L${help}`, neutral: `L${help}`, formal: `Please l${help}` }, ...n.sentences.slice(2)], short: [0, 1, 3] };
      }
      const where = f.via === "investor" ? "across the companies you back" : "through your clients";
      return {
        subject: "An introduction?",
        sentences: [
          since,
          {
            casual: `I'm taking on a new client as ${me}${f.me.clients ? `, ideally ${f.me.clients}` : ""}.`,
            neutral: `I'm taking on a new client as ${me}${f.me.clients ? `, ideally ${f.me.clients}` : ""}.`,
            formal: `I'm taking on a new client as ${me}${f.me.clients ? `, ideally ${f.me.clients}` : ""}.`,
          },
          { casual: `You see a lot of teams ${where}.`, neutral: `You see a lot of teams ${where}.`, formal: `You see a great many teams ${where}.` },
          {
            casual: `If one of them needs ${fn ?? "senior"} help part-time, I'd love an intro.`,
            neutral: `If one of them needs ${fn ?? "senior"} help part-time, I'd be grateful for an introduction.`,
            formal: `If one of them would benefit from part-time ${fn ?? "senior"} leadership, I'd be grateful for an introduction.`,
          },
          { casual: "Anyone come to mind? Happy to return the favor.", neutral: "Does anyone come to mind? I'm glad to return the favor.", formal: "Does anyone come to mind? I'd be glad to return the favor." },
        ],
        short: [1, 2, 3],
      };
    }
    case "introAsk": {
      // The specific ask: who this person can introduce the member to, and why each one now. Only named companies.
      const [a, b] = f.intro?.lines ?? [];
      if (!a) return template({ ...f, kind: "ask" });
      const why: Tone = a.now
        ? {
            casual: `${a.company} ${a.now}. I work with teams like that as ${me}.`,
            neutral: `${a.company} ${a.now}. I work with teams like that as ${me}.`,
            formal: `${a.company} ${a.now}. I work with comparable teams as ${me}.`,
          }
        : {
            casual: `${a.company} looks like a great fit for the work I do as ${me}.`,
            neutral: `${a.company} looks like a strong fit for the work I do as ${me}.`,
            formal: `${a.company} appears to be a strong fit for the work I do as ${me}.`,
          };
      const also: Tone = b
        ? { casual: `${b.company} is on my list too. ${b.you}`, neutral: `${b.company} is on my list too. ${b.you}`, formal: `${b.company} is also on my list. ${b.you}` }
        : { casual: "Happy to return the favor any time.", neutral: "I'm glad to return the favor.", formal: "I'd be glad to return the favor." };
      return {
        subject: `An intro to ${a.company}?`,
        sentences: [
          since,
          { casual: a.you, neutral: a.you, formal: a.you },
          why,
          also,
          {
            casual: `Any chance you'd introduce me to ${a.to}?`,
            neutral: `Would you introduce me to ${a.to}?`,
            formal: `Would you be willing to introduce me to ${a.to}?`,
          },
        ],
        short: [1, 2, 4],
      };
    }
    default:
      return storyTemplate(f);
  }
}

export interface NoteDraft {
  kind: NoteKind;
  subject: string;
  body: string;
  /** Who it goes to: the address only when the member already has it. */
  to: NoteFacts["to"];
  /** The style it was written in came from the member's saved voice. */
  voiced: boolean;
  /**
   * Not enough to make this relevant yet (lib/outreachStory.ts): no note, what is missing and the one-tap fixes. Subject
   * and body are empty then, and nothing may be sent.
   */
  gate?: Gate | null;
  /** The angles the data supports (trigger-led, proof-led), each written in the voice: the member picks one. The first is subject and body. */
  variants?: { angle: Story["angle"]; label: string; subject: string; body: string; cites: string[] }[];
  /** The facts on file this draft rests on, with where each is (the sheet lists them). */
  facts?: StoryFact[];
  /** The outreach ladder's rung (1 richest, 4 plainest), and optional improvements ("Add a past seat"), never a blocker. */
  rung?: Rung;
  improve?: Fix[];
}

const SMALLTALK: Tone = { casual: "Hope you're doing well.", neutral: "Hope you're well.", formal: "I hope you are well." };

/**
 * The note for a move, written from its template in the member's voice (lib/voice.ts): their
 * greeting and sign-off, up to the sentences they chose (three or five), their tone, with or without contractions, an
 * exclamation mark or an emoji where they use them, small talk first when they do, and at most one
 * of their stock phrases where it fits. With no voice saved it is the plain template.
 */
export function draftNote(f: NoteFacts, voice?: VoiceProfile | VoiceStyle | null): NoteDraft {
  const v = voice ? styleOf(voice) : NEUTRAL_VOICE;
  const most = voice ? VOICE_SENTENCES[v.length] : null;
  const t = template(f, most !== null && most <= VOICE_SENTENCES.short);
  if (t.gate) return { kind: f.kind, subject: "", body: "", to: f.to, voiced: !!voice, gate: t.gate, variants: [], facts: t.facts ?? [] };
  if (t.stories?.length) {
    const variants = t.stories.map(({ story, t: tt }) => ({ angle: story.angle, label: story.label, ...renderTemplate(f, tt, v, most), cites: [...new Set(story.lines.flatMap((l) => l.cites))].filter((x) => x !== "ask") }));
    const used = new Set(variants[0].cites);
    return { kind: f.kind, subject: variants[0].subject, body: variants[0].body, to: f.to, voiced: !!voice, gate: null, variants, facts: (t.facts ?? []).filter((x) => used.has(x.id)), rung: t.rung, improve: t.improve ?? [] };
  }
  return { kind: f.kind, ...renderTemplate(f, t, v, most), to: f.to, voiced: !!voice };
}

/**
 * A note whose three sentences are ready (Money's renewal note, lib/moneyWords.ts planNote), in the member's own voice: their
 * greeting and sign-off, their small talk and stock phrase, with or without contractions. The sentences themselves stay.
 */
export function plainNote(n: { to: { name: string } | null; me: { first: string; name: string }; subject: string; sentences: readonly [string, string, string] }, voice?: VoiceProfile | VoiceStyle | null): { subject: string; body: string } {
  const v = voice ? styleOf(voice) : NEUTRAL_VOICE;
  return renderTemplate(n, { subject: n.subject, sentences: n.sentences.map((x) => ({ casual: x, neutral: x, formal: x })), short: [0, 1, 2] }, v, voice ? VOICE_SENTENCES[v.length] : null);
}

/**
 * A template in the member's voice: greeting, the sentences in their tone, small talk, sign-off. `most`: the sentences they
 * chose (lib/voice.ts VOICE_SENTENCES), counted as a reader counts them; null with no voice saved. The ask and the reason
 * always stay. A claim link is a block of its own under the note and is not counted.
 */
function renderTemplate(f: { to: { name: string } | null; me: { first: string; name: string } }, t: Template, v: VoiceStyle, most: number | null): { subject: string; body: string } {
  const tone = v.formality;
  const fix = (x: string) => (v.contractions ? x : expandContractions(x));
  const kept = v.length === "short" ? t.short : t.sentences.map((_, k) => k);
  const last = kept[kept.length - 1];
  // Paragraphs: the opening pair, the middle, and the ask on a line of its own (a warm note: its own groups).
  const paraOf = (k: number) => {
    if (t.groups) return t.groups.findIndex((g) => g.includes(k)) + 1;
    const n = kept.indexOf(k);
    return n < 2 ? 1 : k === last ? 3 : 2;
  };
  const parts: NotePart[] = kept.map((k) => ({
    text: fix(t.sentences[k][tone]),
    para: paraOf(k),
    worth: k === last ? PART.ask : !t.short.includes(k) ? PART.bridge : t.spare?.includes(k) ? PART.spare : PART.core,
    holds: t.holds?.[k] ?? (k === last ? "question" : 0),
  }));
  // At most one stock phrase: their own small talk when they open with it, else their closing line.
  const openPhrase = v.opener === "smalltalk" && !t.noSmalltalk ? v.phrases.find((p) => phraseSlot(p) === "open") : undefined;
  const closePhrase = openPhrase ? undefined : v.phrases.find((p) => phraseSlot(p) === "close");
  const bang = v.exclamations === "sometimes";
  const lines: string[] = [];
  const first = f.to ? firstOf(f.to.name) : null;
  if (v.greeting !== "none") lines.push(first ? v.greeting.replace("{first}", first) : v.greeting === "Hey {first}," ? "Hey there," : v.greeting === "Hi {first}," ? "Hi there," : "Hello,");
  let banged = false;
  if (v.opener === "smalltalk" && !t.noSmalltalk) {
    let s = openPhrase ? asSentence(openPhrase) : fix(SMALLTALK[tone]);
    if (bang && s.endsWith(".")) (s = `${s.slice(0, -1)}!`), (banged = true);
    parts.unshift({ text: s, para: Math.min(...parts.map((p) => p.para)), worth: PART.smalltalk, holds: "all" });
  }
  let signoff: string = v.signoff === "none" ? "" : v.signoff;
  const TAIL = 8;
  if (closePhrase) parts.push({ text: asSentence(closePhrase), para: TAIL, worth: PART.phrase, holds: "all" });
  if (bang && !banged) {
    // One exclamation mark, where they'd put it: on their thanks. With no sign-off of their own, the thanks is the sign-off.
    const thanks = tone === "formal" ? "Thank you!" : "Thanks!";
    if (signoff === "Thanks,") signoff = "Thanks!";
    else if (!signoff && !closePhrase) signoff = thanks;
    else if (!closePhrase || !/!$/.test(closePhrase)) parts.push({ text: thanks, para: TAIL + 1, worth: PART.thanks, holds: "all" });
  }
  const paras = fitParts(parts, most, namesIn(f));
  const body = paras.filter((p) => p.para < TAIL);
  if (v.emoji) body[body.length - 1].text += " 🙂";
  lines.push(...body.map((p) => p.text));
  if (t.tail) lines.push(v.contractions ? t.tail : t.tail.replace("we're connected", "we are connected"));
  lines.push(...paras.filter((p) => p.para >= TAIL).map((p) => p.text));
  const name = v.name === "none" ? "" : v.name === "full" ? f.me.name : f.me.first;
  const sign = [signoff, name].filter(Boolean).join("\n");
  if (sign) lines.push(sign);
  // Tidied at the source (lib/matchRules.ts): no "undefined", no doubled stop, no space before one, never "with them at".
  return { subject: tidyLine(t.subject), body: tidyLine(lines.join("\n\n")) };
}

/** A note with the member's website under their name (Who's looking: "Send your website to a company that fits."). One that has it stays as it is. */
export function withSite(body: string, site: string | null): string {
  if (!site || !body.trim() || body.includes(site)) return body;
  const signed = !/[.?!🙂]$/u.test(body.trimEnd().split("\n").at(-1)!.trim());
  return `${body.trimEnd()}${signed ? "\n" : "\n\n"}${site}`;
}

/** The sentences a note's own template wrote (its greeting, sign-off, small talk, claim link and stock phrase aside): 3 or 5. */
export function templateSentences(f: NoteFacts, voice?: VoiceProfile | VoiceStyle | null): string[] {
  const v = voice ? styleOf(voice) : NEUTRAL_VOICE;
  const t = template(f, !!voice && VOICE_SENTENCES[v.length] <= VOICE_SENTENCES.short);
  const fix = (x: string) => (v.contractions ? x : expandContractions(x));
  return (v.length === "short" ? t.short.map((k) => t.sentences[k]) : t.sentences).map((x) => fix(x[v.formality]));
}

/* ---------- sending it: the member's own mail ---------- */

/** An address worth putting in a link (one address, nothing else). */
const ADDRESS = /^[^\s<>"',;:()[\]\\@]+@[^\s<>"',;:()[\]\\@]+\.[^\s<>"',;:()[\]\\@]+$/;
const addr = (to: string | null | undefined) => (to && ADDRESS.test(to.trim()) ? to.trim() : "");

/** A mailto: link with the subject and the body. The address only when the member already has it; otherwise To is left empty. */
export function mailtoLink(to: string | null | undefined, subject: string, body: string): string {
  return `mailto:${encodeURIComponent(addr(to))}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
/**
 * Open in Gmail: Gmail's own compose window with To, the subject and the note filled in, so the member
 * only reads, edits and presses Send (a link the member opens: no Google permission is asked for).
 * Null when their address isn't on file for the member: never a bare Gmail and never an empty To. Every
 * "Open in Gmail" in the app is this link (scripts/test-people.mts checks each one), and where it is null
 * the page says "No email on file for <first name>" with the right next step instead (NoEmail.tsx).
 */
export function gmailLink(to: string | null | undefined, subject: string, body: string): string | null {
  const a = addr(to);
  if (!a) return null;
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(a)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
/**
 * "Find Dana on LinkedIn" where no email is on file (owner audit 2026-12-03): a plain LinkedIn people search for their
 * name and company, opened in a new tab by the member's own tap. Nothing is sent and Merlin reads nothing back. Null
 * without a name. `company` only where the member can see it (a locked company is never named).
 */
export function linkedinSearchLink(name: string | null | undefined, company?: string | null): string | null {
  const who = (name ?? "").replace(/\s+/g, " ").trim();
  if (!who) return null;
  const q = [who, (company ?? "").replace(/\s+/g, " ").trim()].filter(Boolean).join(" ");
  return `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(q)}`;
}
/** One address the member can write to, or null (the same rule as the links). */
export const mailAddress = (to: string | null | undefined): string | null => addr(to) || null;

/** The note to a fractional about a seat of theirs, written from a name on the page alone (app/post/IntroAsk.tsx): the same words as everywhere. */
export function peerDraft(a: { name: string; company: string | null; now: boolean; undated?: boolean; fn: string | null; tie?: PeerTie; onMerlin?: boolean; me: { name: string | null; title?: string | null; function: string | null } }, voice: VoiceProfile | null = null): { subject: string; body: string } {
  const f: NoteFacts = {
    kind: "holderMessage",
    company: a.company ?? "",
    to: { name: a.name, email: null, from: null },
    since: null,
    saw: null,
    me: { first: a.me.name ? firstOf(a.me.name) : "", name: flat(a.me.name), as: myWords(a.me.title, a.me.function), fn: a.me.function, clients: null },
    seat: null,
    role: null,
    link: null,
    peer: { now: a.now, undated: a.undated, fn: a.fn, tie: a.tie ?? "never", onMerlin: !!a.onMerlin },
  };
  return draftNote(f, voice);
}
