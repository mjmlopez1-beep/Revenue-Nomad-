/**
 * Warm paths, the page that starts with who to go after now (RN_WARM2=1): what it is made of, in types and words. Pure:
 * no I/O, relative imports only, so the server (lib/paths/warm2.ts), the page (app/post/ui3/warm2) and the checks
 * (scripts/test-warm2.mts) all read the same rules.
 *
 * The one rule here: the first step with someone depends on how the member and that person stand (stepOf).
 *   connected on Merlin          ask, in a message on Merlin
 *   on Merlin, known, not yet    connect
 *   on Merlin, never met         connect, with a note saying how the member could help them. No favor asked.
 *   asked to connect, waiting    nothing more to send
 *   not on Merlin                an email or a note of the member's own
 *   gone quiet                   catch up. No favor asked.
 *   said not now, or never answered   never told as a no: the next way in shows instead
 */

import { dayAt, localDay } from "../localDay";

/** How the member and a person stand. */
export type Rel = "connected" | "known" | "requested" | "new" | "contact" | "quiet" | "closed";

export type StepKind = "ask" | "connect" | "email" | "write" | "catchup" | "requested" | "asked" | "follow";
export interface Step {
  kind: StepKind;
  label: string;
  /** Nothing to tap: it says where things stand. */
  still?: boolean;
}

/** An ask the member sent that nobody has answered yet. */
export interface OpenAsk {
  /** The company's public id, and its name as the member may see it. */
  company: string;
  name: string | null;
  at: string;
}

export interface W2Who {
  /** The member's own key for them, opaque (never a name or an address). */
  id: string;
  name: string;
  first: string;
  title: string | null;
  rel: Rel;
  /** Their public member id, where the member may message them. */
  member: string | null;
  /** The address from the member's own sources. */
  email: string | null;
  /** They work as a fractional, by their own title. */
  fractional: boolean;
  /** "You met this month", "Connected since 2021". Null when nothing is known. */
  proof: string | null;
  /** The two have met, written or talked, on file. False: only a connection or an address book entry, so a note says hello first. */
  met: boolean;
  /** Known only from the member's Google: their name stays on the member's own screens. */
  google: boolean;
  /** An ask still open with them, at any company. */
  asked: OpenAsk | null;
  /**
   * They aren't on Merlin and can be invited, by the rule of a seat's own `askable` (tableTypes.ts). Left out for someone on
   * Merlin, someone who asked not to be invited, and someone across a block or out of view: nothing tells those apart.
   */
  askable?: true;
  /** The member's last note to them, on an open deal (lib/paths/wrote.ts): the next step is its follow-up, never a first note. */
  wrote?: { at: string | null; /** They answered, or more is under way. */ back: boolean; co: string };
  /** The conversation the two already have on Merlin (its id), or null. */
  conversation?: string | null;
}

export interface W2Co {
  id: string;
  /** Null while the company is locked for the member. */
  name: string | null;
  /** Its website's domain, for its logo; null while locked. */
  site: string | null;
  facts: string;
  /** What happens there now, after the name: "is hiring a Fractional VP Sales". Null with nothing. */
  need: string | null;
  zone: W2Zone | null;
}
export type W2Zone = "go" | "keep" | "find";

/** The next person on a way whose first one never worked there: "Otis" of "knows Otis there", "" when no name may be said, null when they decide, work or worked there themself. */
export function knowsThere(there: string): string | null {
  if (/^(decides|works|worked|holds a seat|held a seat) there$/.test(there)) return null;
  const who = /^knows (.+) there$/.exec(there)?.[1] ?? "";
  return who === "someone" ? "" : who;
}

/** One person who can get the member into one company. */
export interface W2Way {
  /** The route's id (types.ts RouteView.id). */
  route: string;
  who: W2Who;
  /** "works there", "held a seat there", "decides there", "knows Otis there", "knows someone there" (knowsThere). */
  there: string;
  /** They decide there themself: the member writes to them, nobody in between. */
  decides: boolean;
  /** A fellow fractional in a seat there now: this is their client, so the member catches up and never asks them in. */
  peer: boolean;
  /** Only connected on LinkedIn, never in touch (find.ts neverInTouch): greeted first, asked for nothing. */
  hello?: true;
  /** The member wrote to them about this company already (types.ts RouteView.wrote). */
  wrote?: true;
  /** The member asked them for this company already. */
  asked: boolean;
  note: { subject: string; body: string } | null;
}

export interface W2Card {
  co: W2Co;
  way: W2Way | null;
}

/** Someone on Merlin the member has never met, and what each could do for the other. */
export interface W2Meet {
  who: W2Who;
  /** Companies that fit the member and that this person can open. */
  n: number;
  /** The best of them. */
  co: W2Co;
  /** none: the member has no way in there. now: they are at the company today. stronger: a better way in than the member has. */
  why: "none" | "now" | "stronger";
  help: W2Help | null;
}
/** What the member could do for someone: a company they know that fits who that person serves, or the same kind of clients. */
export interface W2Help {
  co: { id: string; name: string } | null;
  /** "SaaS", when both serve it. */
  kind: string | null;
}

export type W2Src = "google" | "linkedin" | "csv";
export interface W2Has {
  google: boolean;
  linkedin: boolean;
  csv: boolean;
  /** Google was connected and needs signing in again. */
  signedOut: boolean;
  /** Google can be connected on this server. */
  canGoogle: boolean;
  /** A source is being read right now, for the first time. */
  reading: boolean;
}

export interface W2Row {
  k: "wait" | "moved" | "keep" | "find" | "meet";
  n: number;
  title: string;
  line: string;
  /** moved: the person to open, or the company when nobody is named. */
  who?: string | null;
  company?: string;
}

export interface W2Home {
  on: true;
  has: W2Has;
  /** Everyone their ways in are picked from, each person once whatever sources hold them. */
  known: number;
  /** Some of them are only ever a connection: "contacts and connections", never "people you know". */
  loose: boolean;
  /** Rows in the LinkedIn file, for "your 1,020 LinkedIn connections" when it is the only source. */
  linkedinRows: number | null;
  /** Companies to go after now, all of them; `cards` is the first page. */
  now: number;
  cards: W2Card[];
  /** Companies that fit the member at all, for the page before anything is connected. */
  fits: number;
  /** What leads the page when `now` is 0: the first true thing with something in it. */
  lead: "now" | "keep" | "find" | "meet" | "none";
  leadCards: W2Card[];
  rows: W2Row[];
  meet: W2Meet[];
  /** Locked companies with a way in from the member's own files: a count, and the first of them (public ids). */
  locked: number;
  /** Of them, where it is through someone the member has been in touch with. */
  lockedTouch?: number;
  lockedIds: string[];
  /** People a member's Claude or ChatGPT found that wait on their Keep, which app when it was one, and the first names for their faces. */
  found: number;
  foundBy: W2FoundBy;
  foundNames: string[];
  /** The member can ask Claude or ChatGPT from here: their plan opens it. */
  deeper: { claude: boolean; chatgpt: boolean } | null;
}

export interface W2Waiting {
  kind: "ask" | "connect";
  /** Null for a note to who decides at a company, someone the member doesn't know. */
  who: W2Who | null;
  co: W2Co | null;
  at: string;
  /** They got a catch-up note, not an ask. */
  peer?: boolean;
  /** Long enough without an answer that another way in is the better next step. */
  quiet: boolean;
}

export interface W2List {
  on: true;
  k: W2Row["k"] | "now";
  n: number;
  from: number;
  cards: W2Card[];
  meet: W2Meet[];
  waiting: W2Waiting[];
}

export interface W2Person {
  on: true;
  who: W2Who;
  /** Companies that fit the member this person can get them into, best first; `n` in all. */
  n: number;
  /** Of those, where they hold the seat now: their client, so never an ask. */
  peers: number;
  cos: (W2Card & { way: W2Way })[];
  help: W2Help | null;
  /** Their request is out, or they said not now: the best company to go after meanwhile, through someone else. */
  next: W2Card | null;
  /** They just moved here (public id and name). */
  moved: { id: string; name: string } | null;
}

export interface W2Company {
  on: true;
  co: W2Co;
  locked: boolean;
  decider: { label: string; sub: string | null; named: boolean } | null;
  /** The member's own people first, warmest first. */
  ways: W2Way[];
  more: number;
  /** Members they have not met who can open it. */
  meet: (W2Way & { help: W2Help | null })[];
  /** The note straight to who decides (its route), when nobody the member knows decides there. */
  direct: { route: string; first: string } | null;
  watching: boolean;
  known: number;
  loose: boolean;
  closeness: boolean;
}

export interface W2Hit {
  people: { id: string; member: string | null; name: string; first: string; status: string; n: number }[];
  companies: { co: W2Co; through: string | null }[];
  /** A website or name nothing on Merlin matches. */
  unknown: string | null;
}

export interface W2Map {
  on: true;
  /** met: false for a connection or an address book entry only, never drawn as warm. */
  people: { id: string; member: string | null; name: string; first: string; isNew: boolean; met: boolean }[];
  companies: (Pick<W2Co, "id" | "name" | "site" | "facts" | "zone"> & {
    via: string[];
    /** Those of `via` with no tie of their own there: they know someone who has one. Never drawn as a solid line. */
    far: string[];
  })[];
  counts: Record<W2Zone, number>;
  /** People and companies the map leaves out. */
  more: { people: number; companies: number };
  /** Right after people were added: they and what they opened, the rest stands back until a filter is tapped. */
  lit?: { people: string[]; companies: string[] };
}

/** Someone Claude or ChatGPT found, waiting for the member's Keep. */
export interface W2Found {
  id: string;
  name: string;
  title: string | null;
  company: string | null;
  /** How they know each other, in two or three words: "Past client". Null when the app didn't say. */
  rel: string | null;
}
export type W2FoundBy = "claude" | "chatgpt" | null;
/** What adding them did (POST { op: "w2keep" }). */
export interface W2Added {
  kept: number;
  /** Past the day's limit of new companies: they wait for tomorrow. */
  left: number;
  message: string;
  /** Companies on Warm paths with a way in now and none before, through the people just added. */
  n: number;
  /** Where "Explore network" goes: the map with them on it, People at "People I know", or nowhere when neither shows them. */
  show: "map" | "people" | null;
  /** For the map (GET ?w2=map&new=&open=): the people just added who lead somewhere, and the companies that opened. */
  people: string[];
  cos: string[];
}

/* ---------- limits ---------- */

/** Cards on the first page, and each page after it. */
export const W2_PAGE = 12;
/** Companies on a person's page, people on a company's page. */
export const W2_SIDE = 8;
/** Faces on "New people". */
export const W2_FACES = 5;
/** The map: people, and companies. Past them it says how many more. */
export const W2_MAP_PEOPLE = 8;
export const W2_MAP_COS = 14;
/** ...and people on it right after they were added: the room of the people to meet goes to them. */
export const W2_MAP_JUST = 11;
/** Days without an answer before the page leads with another way in. */
export const QUIET_DAYS = 7;

/* ---------- words ---------- */

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
export const aOf = (x: string) => (/^(?:[aeio]|u(?!n[ia]|s[aei]))/i.test(x.trim()) ? "an" : "a");
export const coSay = (c: Pick<W2Co, "name">, head = false) => c.name ?? (head ? "This company" : "this company");
export const factOf = (c: W2Co) => (c.need ? `${coSay(c, true)} ${c.need}.` : `${coSay(c, true)} fits you.`);

export const REL_WORDS: Record<Rel, string> = {
  connected: "Connected on Merlin",
  known: "On Merlin, not connected yet",
  requested: "Connect request sent",
  new: "On Merlin, new to you",
  contact: "Not on Merlin",
  quiet: "Not on Merlin",
  // Never told as a no.
  closed: "On Merlin",
};
/** A company's name on the drawings, in whole words: as many as fit its two lines. The full name is its label and on its page. */
export function shortCo(name: string, max = 20): string {
  const w = name.trim().split(/\s+/);
  let out = w[0] ?? name;
  for (const x of w.slice(1)) {
    if (`${out} ${x}`.length > max) break;
    out = `${out} ${x}`;
  }
  return out.replace(/[\s,&-]+(?:and|of|the|for)?$/i, "") || name;
}
/** A person's standing in words. Someone the rules keep off the directory for this member is never called "Not on Merlin". */
export const statusOf = (w: Pick<W2Who, "rel" | "title" | "member" | "askable">) => [w.title?.replace(/\.$/, ""), w.member || w.askable ? REL_WORDS[w.rel] : null].filter(Boolean).join(". ");

/**
 * The next step with someone. `asked`: the member asked them for this very company. `decides`: the person decides there
 * themself. `google`: Merlin sees the member's Google, so "Email" is a thing they can do here.
 */
export function stepOf(w: Pick<W2Who, "first" | "rel" | "email"> & { met?: boolean; wrote?: W2Who["wrote"] }, o: { asked?: boolean; decides?: boolean; google?: boolean; peer?: boolean; hello?: boolean; wrote?: boolean } = {}): Step | null {
  if (o.asked) return { kind: "asked", label: o.peer || o.hello ? "Sent" : "Asked", still: true };
  // A note is with them: its follow-up, never a first note again.
  if (["connected", "contact", "quiet"].includes(w.rel) && (o.wrote || ((o.peer || o.hello || w.rel === "quiet") && w.wrote))) return { kind: "follow", label: "Follow up" };
  // Their client: whoever knows them already catches up. Someone on Merlin the member is not connected with connects first.
  if ((o.peer || (o.hello && w.rel === "contact")) && (w.rel === "connected" || w.rel === "contact")) return { kind: "catchup", label: w.met === false ? "Say hello" : "Catch up" };
  switch (w.rel) {
    case "closed":
      return null;
    case "requested":
      return { kind: "requested", label: "Requested", still: true };
    case "quiet":
      return { kind: "catchup", label: "Catch up" };
    case "connected":
      // On Merlin a note is a message: "Message" opens a chat, "Connect" sends a request, "Invite" emails someone not on Merlin.
      return { kind: "ask", label: o.decides ? `Message ${w.first}` : `Ask ${w.first}` };
    case "known":
    case "new":
      return { kind: "connect", label: "Connect" };
    default:
      return w.email && o.google && !o.decides ? { kind: "email", label: `Email ${w.first}` } : { kind: "write", label: `Write to ${w.first}` };
  }
}

/** The step a way in asks for. */
export const wayStep = (w: W2Way, google = false): Step | null => stepOf(w.who, { asked: w.asked, decides: w.decides, peer: w.peer, hello: w.hello, wrote: w.wrote, google });

/** Ways in, in the order the page shows them: the person who decides, when the member knows them; else as ranked. Someone who never answered goes last. */
export function orderWays<T extends { decides: boolean; asked: boolean; who: Pick<W2Who, "rel"> }>(ways: readonly T[], stale: (w: T) => boolean = () => false): T[] {
  const at = (w: T) => (w.who.rel === "closed" ? 3 : stale(w) ? 2 : w.decides ? 0 : 1);
  return ways.map((w, i) => ({ w, i })).sort((a, b) => at(a.w) - at(b.w) || a.i - b.i).map((x) => x.w);
}

/** "14 people you know", or "your 14 contacts and connections" when some of them are only connections. */
const poolSay = (n: number, loose: boolean) => (loose ? (n === 1 ? "your 1 connection" : `your ${n.toLocaleString("en-US")} contacts and connections`) : `${plural(n, "person", "people")} you know`);
export const lookedLine = (n: number, loose: boolean) => (n ? `Merlin looked through ${poolSay(n, loose)}.` : undefined);
export function knownLine(h: Pick<W2Home, "has" | "known" | "loose" | "linkedinRows">): string | null {
  if (!h.known) return null;
  const only = [h.has.google, h.has.linkedin, h.has.csv].filter(Boolean).length === 1;
  if (only && h.has.linkedin) return `From your ${plural(h.linkedinRows ?? h.known, "LinkedIn connection")}.`;
  if (only && h.has.google) return `From your ${plural(h.known, "Google contact")}.`;
  if (only && h.has.csv) return `From ${h.known === 1 ? "1 person" : `${h.known.toLocaleString("en-US")} people`} in your contacts file.`;
  return `From ${poolSay(h.known, h.loose)}.`;
}

export function homeHead(h: Pick<W2Home, "lead" | "now" | "rows" | "fits" | "has">): string {
  const n = (k: W2Row["k"]) => h.rows.find((r) => r.k === k)?.n ?? 0;
  switch (h.lead) {
    case "now":
      return `${plural(h.now, "company", "companies")} to go after now.`;
    case "keep":
      return `Keep ${plural(n("keep"), "company", "companies")} warm.`;
    case "find":
      return `You don't know anyone at ${plural(n("find"), "company", "companies")} yet.`;
    case "meet":
      return `${plural(n("meet"), "fractional", "fractionals")} could open more doors.`;
    default:
      return h.fits ? `${plural(h.fits, "company fits", "companies fit")} you. See who can introduce you.` : "See who can introduce you.";
  }
}
/** Only the app that found them all is named: never a guess. */
const APP_NAME = { claude: "Claude", chatgpt: "ChatGPT" } as const;
export const foundHead = (n: number, by: W2FoundBy) => (by ? `${APP_NAME[by]} found ${plural(n, "person", "people")} you know.` : `${plural(n, "person", "people")} you know.`);
export const foundTab = (n: number, by: W2FoundBy) => (by ? `${plural(n, "person", "people")} ${APP_NAME[by]} found` : `${plural(n, "person", "people")} you know`);
export const addedHead = (a: Pick<W2Added, "kept" | "left" | "n">) =>
  a.n ? `You can reach ${plural(a.n, "more company", "more companies")}.` : a.kept ? `${plural(a.kept, "person", "people")} added.` : `${plural(a.left, "person", "people")} can be added tomorrow.`;

/** Closeness is known only from Google or messages on Merlin: without Google the list is never called warmest. */
export const WAYS_HEAD = "Start with these people";

/** "Noor works at Fernhill Data." What is known and no more: with nothing that says how they are tied to it, "Ask Noor about Fernhill Data." */
/** How someone stands at a company, as a page says it: "is the decision maker", else the words as kept ("works there"). */
export const thereSay = (there: string): string => (there === "decides there" ? "is the decision maker" : there);
const atCo = (w: Pick<W2Way, "who" | "there">, co: W2Co) => (/\bthere$/.test(w.there) ? `${w.who.first} ${thereSay(w.there).replace(/ there$/, "")} at ${coSay(co)}.` : `Ask ${w.who.first} about ${coSay(co)}.`);
export const personHead = (p: Pick<W2Person, "who" | "n" | "peers" | "cos" | "moved">, nowMs = Date.now()): string => {
  const f = p.who.first;
  if (p.moved) return `Say congrats to ${f} first.`;
  const w = p.who.wrote;
  if (w && (p.who.rel === "contact" || p.who.rel === "quiet")) return w.back ? `You and ${f} are already talking.` : `You wrote to ${f}${w.at ? ` ${dayWords(w.at, nowMs)}` : ""}.`;
  switch (p.who.rel) {
    case "requested":
      return `${f} has your request.`;
    case "new":
      return `Meet ${f} before you ask.`;
    case "closed":
      return p.cos[0] ? `Ask someone else about ${coSay(p.cos[0].co)}.` : `Nothing is open with ${f} right now.`;
    case "quiet":
      return `Catch up with ${f} first.`;
    case "known":
      return `Connect with ${f} first.`;
    case "connected":
      // The count is the picture's and the list's: with a client of theirs among them, not every one is an ask.
      return p.n > p.peers ? (p.peers ? `${f} knows ${plural(p.n, "company", "companies")} that ${p.n === 1 ? "fits" : "fit"} you.` : `${f} can help with ${plural(p.n, "company", "companies")}.`) : p.n ? `Catch up with ${f} first.` : `${f} is one of your own.`;
    default: {
      const n = p.n - p.peers;
      const one = p.cos.find((x) => !x.way.peer);
      if (one?.way.hello && n > 1) return `Say hello to ${f} first.`;
      return !p.n ? (p.who.met ? `${f} is one of your own.` : `Say hello to ${f} first.`) : !n ? (p.who.met ? `Catch up with ${f} first.` : `Say hello to ${f} first.`) : p.peers ? `${f} knows ${plural(p.n, "company", "companies")} that fit you.` : n === 1 && one ? atCo(one.way, one.co) : `${f} could help with ${plural(n, "company", "companies")}.`;
    }
  }
};
export const personLead = (p: Pick<W2Person, "who" | "help" | "n">, hasGoogle: boolean): string | null => {
  switch (p.who.rel) {
    case "requested":
      return "Asking opens once you're connected.";
    case "new":
      return p.help?.kind ? "You serve the same kind of clients." : null;
    case "contact":
      return p.who.email || !p.n ? p.who.proof : hasGoogle && !p.who.wrote ? `Merlin has no email for ${p.who.first}, so you copy the note.` : p.who.proof;
    default:
      return p.who.proof;
  }
};

export function companyHead(v: Pick<W2Company, "co" | "ways" | "meet" | "closeness" | "locked">): string {
  const co = coSay(v.co);
  if (v.locked) return v.co.need ? factOf(v.co) : "This company fits you.";
  const w = v.ways[0];
  if (w?.decides) return `${w.who.first} decides at ${co}${w.who.met ? ", and you know them" : ""}.`;
  // A seat with no dates on file reads as past; its holder is still a peer (lib/seatNow.ts, ties.ts peerNode).
  if (w?.peer) return `${w.who.first} ${w.there === "works there" ? `works with ${co} now` : `held a seat at ${co}`}. ${w.who.met ? "Catch up" : "Say hello"} first.`;
  if (w) return v.closeness && w.who.met && v.ways.length > 1 ? `Ask ${w.who.first} first about ${co}.` : atCo(w, v.co);
  if (v.meet[0]) return /\bthere$/.test(v.meet[0].there) ? `${v.meet[0].who.first} knows ${co}. Say hello.` : `Say hello to ${v.meet[0].who.first} about ${co}.`;
  return `Nobody you know works at ${co} yet.`;
}
export const nobodyHead = (company: string) => `Nobody you know works at ${company} yet.`;
export const waysTitle = (v: Pick<W2Company, "ways" | "closeness">) => (v.ways.length === 1 ? "Who to talk to" : v.closeness && v.ways[0]?.who.met ? "Warmest first" : "Who can help");

export const meetLine = (m: Pick<W2Meet, "who" | "why" | "n" | "co">): string =>
  m.why === "now"
    ? `${m.who.first} works at ${coSay(m.co)} right now.`
    : m.why === "stronger"
      ? `${m.who.first} could help with ${coSay(m.co)}.`
      : `${m.who.first} knows ${plural(m.n, "company", "companies")} you can't reach.`;

/** "today", "yesterday", "on Monday", "on Dec 3", on the member's own calendar in a browser. */
export function dayWords(at: string, nowMs: number): string {
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return "earlier";
  const on = Date.parse(`${dayAt(at)}T12:00:00Z`);
  const d = Math.round((Date.parse(`${localDay(nowMs)}T12:00:00Z`) - on) / 86_400_000);
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  const x = new Date(on);
  return d < 7 ? `on ${x.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })}` : `on ${x.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`;
}
export const waitingLine = (w: Pick<W2Waiting, "kind" | "who" | "at" | "peer">, nowMs: number) => (w.who && w.peer ? `You wrote to ${w.who.first} ${dayWords(w.at, nowMs)}` : !w.who ? `You wrote to who decides ${dayWords(w.at, nowMs)}` : w.kind === "ask" ? `You asked ${w.who.first} ${dayWords(w.at, nowMs)}` : `You asked to connect with ${w.who.first} ${dayWords(w.at, nowMs)}`);

/* ---------- the notes ---------- */

/** The first line of a note to someone the member is about to connect with, already knowing them. */
export const connectNote = (first: string, me: string) => `Hi ${first}, good to see you on Merlin too! Let's connect here so we can help each other.\n\n${me}`;
/** To someone the member has never met: why, and what they could do for them. No favor asked. */
export function meetNote(first: string, me: string, as: string | null, help: W2Help | null): string {
  const why = help?.kind ? `I work with ${help.kind} companies too, so we serve the same kind of clients.` : `I'm ${as || "a fractional leader"} on Merlin.`;
  const offer = help?.co ? ` I know someone at ${help.co.name}, which looks like your kind of client. Happy to introduce you.` : " Happy to send work your way when it fits you better than me.";
  return `Hi ${first}, ${why}${offer}\n\n${me}`;
}
/** To a fellow fractional in a seat there now: how it goes, help both ways, a call. Never an ask to be brought in. */
export const peerNote = (first: string, company: string, me: string, onMerlin: boolean) => ({
  subject: `How is it going at ${company}?`,
  body: `Hi ${first},\n\nI saw you're working with ${company}. How is it going?\n\nIf they need anything outside your focus, I'm glad to help. I'm also happy to bring you in where I can.\n\nWant to set up a call${onMerlin ? "" : " and connect on Merlin"}?\n\n${me}`,
});
export const congratsNote = (first: string, company: string, me: string) => ({ subject: `Congrats on ${company}`, body: `Hi ${first},\n\nCongrats on the new role at ${company}! How is it going so far?\n\nWould love to catch up when things settle.\n\n${me}` });
export const catchupNote = (first: string, me: string) => ({ subject: "Catching up", body: `Hi ${first},\n\nIt's been a while, and you came to mind this week. How are things going?\n\nWould love to catch up when you have 15 minutes.\n\n${me}` });
/** To someone the member is only connected with: no "it's been a while". */
export const helloNote = (first: string, me: string) => ({ subject: "Hello", body: `Hi ${first},\n\nWe're connected, and I don't think we've talked yet. What are you working on these days?\n\nI'd love to hear about it when you have 15 minutes.\n\n${me}` });
export const askNote = (first: string, company: string, me: string) => ({ subject: `A question about ${company}`, body: `Hi ${first},\n\nI saw something new at ${company} and thought of you. Who would be the right person to talk to there?\n\nThanks either way,\n${me}` });
export const offerNote = (first: string, company: string) => `Hi ${first}, I know someone at ${company}. Want an introduction?`;

/** What the member's Claude or ChatGPT is asked. Names, dates and how they know each other; never a message. */
export const DEEPER_PROMPT =
  "Using Merlin, find people I know at companies that fit me. Check my email and calendar. Save them to Merlin. Send only their name, title, company, how we know each other and when we last talked. Never the messages.";
export const DEEPER_HOW = (app: string) => `${app} reads your email with the access you gave it, not Merlin. Merlin gets names, dates and how you know each other, never a message. Only you see it.`;
