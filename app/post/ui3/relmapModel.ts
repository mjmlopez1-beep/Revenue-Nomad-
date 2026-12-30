/**
 * The relationship map's words and rules (RelMap.tsx: Warm Paths, the company page's How you get in). Pure: no React,
 * no I/O, so scripts/test-relmap.mts reads it in process.
 *
 * Everything here comes from what the page already has: the routes of GET /api/paths?way= (each link's words, its
 * relationship band where Merlin derives one, where it comes from), the member's own contacts of GET ?known=1 (which
 * source, the last meeting, email or message day, the day they connected), and the member's plans of GET ?plans=1.
 * Dates and counts only: never what an email or a LinkedIn message said. A line whose fact is missing is dropped, never
 * guessed. A locked person is said by what they are ("Their CFO"), never by a name.
 */
import { peopleThere, someoneThere } from "@/lib/paths/tieWords";
import { roleLabel, type RoleWork } from "@/lib/roleWork";
import type { KnownPersonView, PlanLine, RouteLink, RouteNode, RouteView, WarmRow } from "@/lib/paths/types";
import { monthWords } from "@/lib/warmNote";
import { canIntroduce, catchUpRoute, followAct, helloRoute, metFirst, peerAct } from "@/lib/paths/ties";

const DAY = 86_400_000;

/* ---------- strength ---------- */

export type Strength = "Strong" | "Familiar" | "Unverified";

/**
 * How strong an introduction is, from real signals only (lib/paths/rank.ts):
 *
 *   Strong      the member's tie to the first person is warm (levelOfEvidence) AND carries a relationship band of Strong
 *               or Good. Merlin derives a band only from dated meetings and emails in the member's own Google Calendar
 *               and Gmail metadata, or messages on Merlin, by how recent the last one is (relBandOf). And nobody later
 *               on the path is someone who was never met.
 *   Familiar    a real tie with no recent dated touch: worked together, a former client, a fellow fractional on Merlin,
 *               a vouch, or a band that has faded (Fading, Cold).
 *   Unverified  in the member's contacts or LinkedIn connections but never met (level "known"), a cold note (level
 *               "cold"), or any link on the path that rests on nothing ("never met").
 *
 * Never a score, never a percentage, and never read from what anyone wrote.
 */
export function strengthOf(r: Pick<RouteView, "links" | "src" | "type"> & { level?: RouteView["level"] }): Strength {
  const l0 = r.links[0];
  if (!l0) return "Unverified";
  const level = l0.none || r.src === "direct" || r.type === "Direct outreach" ? "cold" : l0.level ?? r.level ?? (/\bnot met\b|never met/i.test(l0.words) ? "known" : "warm");
  if (level !== "warm") return "Unverified";
  if (r.links.slice(1).some((l) => l.none)) return "Unverified";
  return l0.rel === "Strong" || l0.rel === "Good" ? "Strong" : "Familiar";
}

/** Each chip's one line, said where it is drawn (a title), from what it rests on. */
export const STRENGTH_HINT: Record<Strength, string> = {
  Strong: "You met or emailed recently. From your calendar, Gmail or messages on Merlin, by date only.",
  Familiar: "A real tie, like working together, with no recent meeting or email on file.",
  Unverified: "In your contacts or LinkedIn, but you have not met. Or nobody you know is on this path.",
};

/* ---------- people on a route ---------- */

/** What the map calls someone: their first name when the member may see it, else what they are, lowercase ("their CFO"). */
export function firstOf(n: Pick<RouteNode, "label" | "locked" | "company" | "role"> | null | undefined): string {
  if (!n) return "them";
  if (n.role === "you") return "You";
  // A described person ("Whoever decides there", "Their CEO") reads in lower case mid-sentence; a company's own
  // name ("Fernwood Health") keeps its capital.
  if ((n.locked || n.company) && /^(the|their|whoever|someone|a|an)\b/i.test(n.label)) return n.label.charAt(0).toLowerCase() + n.label.slice(1);
  if (n.locked || n.company) return n.label;
  return n.label.split(" ")[0];
}
/** The same, starting a sentence. */
export const capFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The first person after You (the connector), or the last person on a direct route. */
export const connectorOf = (r: Pick<RouteView, "nodes">): RouteNode | null => r.nodes[1] ?? null;
export const targetOf = (r: Pick<RouteView, "nodes">): RouteNode | null => r.nodes[r.nodes.length - 1] ?? null;

/** One line on why this introduction: the first sentence of the route's own why ("You and Jordan have met 6 times, most recently Nov 29."). */
export function reasonOf(r: Pick<RouteView, "why" | "links">): string {
  const w = (r.why ?? "").trim();
  const first = w.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? w;
  return first || r.links[0]?.words || "";
}

/* ---------- evidence lines ---------- */

export interface EvidenceLine {
  /** "You and Jordan", "Jordan and Dana". */
  title: string;
  /** What it rests on, as the route says it: "6 meetings, last Nov 29". */
  words: string;
  /** Where Merlin knows it from: "Calendar", "Gmail", "LinkedIn connections", "Fellow fractionals on Merlin". Null: not on file. */
  source: string | null;
  /** How recent, only from a date on file: "last meeting 2 weeks ago", "connected March 2023". Null: no date. */
  when: string | null;
}

/** "2 weeks ago", from a day (YYYY-MM-DD). Null for no day or one in the future. */
export function agoOf(day: string | null | undefined, nowMs = Date.now()): string | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}/.test(day)) return null;
  const t = Date.parse(`${day.slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(t) || t > nowMs + DAY) return null;
  const d = Math.max(0, Math.floor((nowMs - t) / DAY));
  if (d === 0) return "today";
  if (d === 1) return "yesterday";
  if (d < 7) return `${d} days ago`;
  if (d < 14) return "1 week ago";
  if (d < 60) return `${Math.floor(d / 7)} weeks ago`;
  if (d < 365) return `${Math.floor(d / 30)} months ago`;
  const y = Math.floor(d / 365);
  return y === 1 ? "1 year ago" : `${y} years ago`;
}

/**
 * The member's own source and date for their tie to someone they know (KnownPersonView), in the map's words. The source
 * named is the one the date comes from: a last meeting is Calendar, a last email Gmail, a message Messages on Merlin;
 * with no such date, the day they connected on LinkedIn; with neither, just the source.
 */
export function tieSource(k: Pick<KnownPersonView, "src" | "gsrc" | "last" | "lastKind" | "connected">, nowMs = Date.now()): { source: string | null; when: string | null } {
  const g = k.gsrc ?? [];
  const ago = agoOf(k.last, nowMs);
  if (k.lastKind === "Meeting" && ago) return { source: g.includes("calendar") || !g.length ? "Calendar" : "Google", when: `last meeting ${ago}` };
  if (k.lastKind === "Email" && ago) return { source: g.includes("gmail") || !g.length ? "Gmail" : "Google", when: `last email ${ago}` };
  if (k.lastKind === "Message" && ago) return { source: "Messages on Merlin", when: `last message ${ago}` };
  const month = monthWords(k.connected ?? null, nowMs);
  if (k.src.includes("linkedin") && month) return { source: "LinkedIn connections", when: `connected ${month}` };
  if (k.src.includes("linkedin")) return { source: "LinkedIn connections", when: null };
  if (k.src.includes("csv")) return { source: "Contacts file", when: null };
  if (k.src.includes("google")) return { source: g.includes("contacts") ? "Google contacts" : g.includes("calendar") ? "Calendar" : g.includes("gmail") ? "Gmail" : "Google contacts", when: null };
  if (k.src.includes("messages")) return { source: "Messages on Merlin", when: null };
  return { source: null, when: null };
}

const sentence = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/**
 * One line per link of the route, from You to the last person: who, what it rests on, its source and how recent.
 * `known`: the member's own contact for the first person, when there is one (matched by the page by name): only then is
 * there a date. Later links say their source as the route does, with no date (none is on file for them).
 */
export function evidenceLines(r: Pick<RouteView, "nodes" | "links">, known: Pick<KnownPersonView, "src" | "gsrc" | "last" | "lastKind" | "connected"> | null, nowMs = Date.now()): EvidenceLine[] {
  return r.links.map((l: RouteLink, k: number) => {
    const a = r.nodes[k];
    const b = r.nodes[k + 1];
    const title = `${k === 0 ? "You" : capFirst(firstOf(a))} and ${firstOf(b)}`;
    const own = k === 0 && known ? tieSource(known, nowMs) : null;
    // A link that rests on nothing (never met) has no source to name: "People on Merlin" under "You have never met" read
    // as if Merlin knew of a tie (owner, Dec 16, 2026).
    return { title, words: sentence(l.words), source: l.none && !/^connected|linkedin/i.test(l.words) ? null : (own?.source ?? l.from ?? null), when: l.none && !/^connected|linkedin/i.test(l.words) ? null : (own?.when ?? null) };
  });
}

/* ---------- the cooldown ---------- */

/** How long the map asks the member to give someone room after asking them. */
export const COOLDOWN_DAYS = 7;

export interface Cooldown {
  first: string;
  days: number;
  title: string;
  line: string;
}

/** The first name a plan is waiting on ("via Jordan → Dana": Jordan). Null for a locked person or none. */
export const planFirst = (p: Pick<PlanLine, "via">): string | null => {
  const m = /^via\s+([A-Z][^\s→]*)/.exec(p.via ?? "");
  return m ? m[1] : null;
};

/**
 * A gentle cooldown when the member asked this person recently: a plan still waiting on them (its step is a wait), whose
 * last step went out under COOLDOWN_DAYS ago. The plan at this company on this very route first (its short name, "Jordan's
 * route"); else any plan waiting on someone of the same first name. Only from the member's own plans and their dates.
 */
export function cooldownOf(r: Pick<RouteView, "nodes" | "short" | "between">, company: string | null, plans: readonly PlanLine[] | null | undefined, nowMs = Date.now()): Cooldown | null {
  if (r.between < 1) return null;
  const p1 = connectorOf(r);
  if (!p1 || p1.locked || p1.company) return null;
  const first = firstOf(p1);
  const waiting = (plans ?? []).filter((p) => !p.done && p.now?.kind === "wait");
  const hit = waiting.find((p) => p.company === company && p.short === r.short) ?? waiting.find((p) => planFirst(p) === first);
  if (!hit) return null;
  const t = Date.parse(hit.updatedAt);
  if (!Number.isFinite(t)) return null;
  const days = Math.max(0, Math.floor((nowMs - t) / DAY));
  if (days >= COOLDOWN_DAYS) return null;
  const when = days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
  const about = hit.company === company ? "for this introduction" : hit.name ? `about ${hit.name}` : "for an introduction";
  return { first, days, title: `Give ${first} a little time`, line: `You asked ${first} ${about} ${when}. Give ${first} room to reply.` };
}

/* ---------- the one action ---------- */

export type PrimaryKind = "checkin" | "intro" | "direct" | "note";

/** The panel's one button: a check-in while the member is giving someone room, else the ask the route needs. */
export function primaryOf(r: Pick<RouteView, "nodes" | "between" | "src" | "type" | "links" | "wrote">, cool: Cooldown | null): { kind: PrimaryKind; label: string } {
  const p1 = connectorOf(r);
  const t = targetOf(r);
  if (cool) return { kind: "checkin", label: "Draft a check-in" };
  if (r.wrote) return { kind: "checkin", label: followAct(p1 ? (p1.locked ? "them" : firstOf(p1)) : t && !t.locked && !t.company ? firstOf(t) : "them") };
  if (p1 && helloRoute(r) && !catchUpRoute(r)) return { kind: "direct", label: peerAct(p1.locked ? "them" : firstOf(p1), false) };
  if (p1 && catchUpRoute(r)) return { kind: "checkin", label: peerAct(p1.locked ? "them" : firstOf(p1), metFirst(r)) };
  if (r.between >= 1 && p1) return { kind: "intro", label: p1.locked ? "Ask for an intro" : `Ask ${firstOf(p1)}` };
  if (t && !t.locked && !t.company) return { kind: "direct", label: `Write to ${firstOf(t)}` };
  return { kind: "note", label: "Write a note" };
}

/* ---------- why now ---------- */

/** "Why now": a current signal at the company (an open role on file), never a past one. Null with none. */
export function whyNowOf(w: { openRole?: string | null } | null | undefined, signal?: string | null): string | null {
  const s = (w?.openRole ?? signal ?? "").trim();
  return s ? s.replace(/\s+/g, " ") : null;
}

/** An open role on file as the Why now line: "Open role: Fractional VP Sales, posted 6 days ago." Null with none. */
export function roleSignal(role: { title: string; work?: RoleWork | null; dated?: string | null } | null | undefined): string | null {
  const t = (role?.title ?? "").trim();
  if (!t) return null;
  const d = (role?.dated ?? "").trim();
  return `${roleLabel(t, role?.work)}: ${t}${d ? `, ${d.charAt(0).toLowerCase()}${d.slice(1)}` : ""}.`;
}

/* ---------- other people to reach ---------- */

export interface ReachItem {
  key: string;
  /** A name where the member may see it, else what they are. */
  name: string;
  hid: boolean;
  sub: string;
  /** "Via Jordan", "You know them". */
  via: string;
  /** A route here (its index) or another company's way in (its public id). */
  to: { route: number } | { company: string };
}

/** "Through Jordan Testwellqa" → "Via Jordan"; someone the member knows there → "You know them"; a cold note or a locked one → null. */
export function viaWords(via: string | null | undefined): string | null {
  const v = (via ?? "").trim();
  let m: RegExpExecArray | null;
  if ((m = /^Through ([A-Z][\w'-]*)/.exec(v)) && !/^Through (a|an|the|their)\b/i.test(v)) return `Via ${m[1]}`;
  if (/^You know /.test(v) || /, from your /.test(v)) return "You know them";
  return null;
}

/**
 * Who else the member can reach: the last person of each other route here (by the first person of the best route to
 * them), then the decider at other companies with a warm way in (named companies only: Warm Paths' list never holds a
 * locked one, and a locked one is skipped here too). At most `max`. Counts never shown.
 */
export function otherReach(routes: readonly RouteView[], sel: number, rows: readonly Pick<WarmRow, "id" | "name" | "locked" | "via" | "route" | "facts">[], company: string | null, max = 4): ReachItem[] {
  const out: ReachItem[] = [];
  const cur = routes[sel] ? targetOf(routes[sel]) : null;
  const seen = new Set<string>(cur ? [cur.label] : []);
  routes.forEach((r, i) => {
    const t = targetOf(r);
    const p1 = connectorOf(r);
    if (!t || seen.has(t.label) || r.between < 1 || !p1) return;
    seen.add(t.label);
    out.push({ key: `r${i}`, name: t.label, hid: !!t.locked || !!t.company, sub: t.sub ?? "", via: p1.locked ? "Via someone you know" : `Via ${firstOf(p1)}`, to: { route: i } });
  });
  for (const row of rows) {
    if (out.length >= max) break;
    if (row.id === company || row.locked || !row.name) continue;
    const via = viaWords(row.via);
    if (!via) continue;
    const d = row.route?.decider;
    const named = !!d && !d.locked && !d.company;
    out.push({ key: `c${row.id}`, name: named ? d!.label : row.name, hid: !named && !!d?.locked, sub: named ? [d!.sub?.replace(/ · decides$/, ""), row.name].filter(Boolean).join(" · ") : row.facts, via, to: { company: row.id } });
  }
  return out.slice(0, max);
}

/* ---------- who do you want to reach ---------- */

export interface ReachPick {
  id: string;
  name: string;
  hid: boolean;
  sub: string;
  company: string;
}

/** The search sheet's list: who decides at each company with a warm way in, named companies only, filtered by what was typed (a person or a company). */
export function reachPicks(rows: readonly Pick<WarmRow, "id" | "name" | "locked" | "route" | "facts">[], q: string): ReachPick[] {
  const needle = q.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "");
  const out: ReachPick[] = [];
  for (const r of rows) {
    if (r.locked || !r.name) continue;
    const d = r.route?.decider;
    const named = !!d && !d.locked && !d.company;
    const name = named ? d!.label : d && !d.company ? d.label : r.name;
    const sub = named || (d && !d.company) ? [d!.sub?.replace(/ · decides$/, "").replace(/^decides$/, ""), r.name].filter(Boolean).join(" · ") : r.facts;
    const hay = `${name} ${r.name} ${r.name.toLowerCase().replace(/[^a-z0-9]+/g, "")}`.toLowerCase();
    if (needle && !hay.includes(needle) && !hay.includes(needle.split(".")[0])) continue;
    out.push({ id: r.id, name, hid: !named && !!d?.locked, sub, company: r.name });
  }
  return out;
}

/* ---------- requests ---------- */

export interface RequestRow {
  company: string;
  name: string;
  via: string;
  since: string;
  line: string;
  due: boolean;
  done: boolean;
}

/** The member's asks as the Requests view lists them: their plans, the ones still going first (as the server orders them). */
export function requestRows(plans: readonly PlanLine[] | null | undefined): RequestRow[] {
  return (plans ?? []).filter((p) => !!p.name).map((p) => ({ company: p.company, name: p.name!, via: p.via.replace(/^via /, "Via "), since: p.since, line: p.line, due: p.nudgeDue, done: p.done }));
}

/**
 * "3 people to ask at Northbeam" (lib/paths/tieWords.ts): people, each once, never routes. Two routes through one person
 * are one person. Someone whose name is locked counts by what they are to the company.
 */
export const pathsHead = (routes: readonly Pick<RouteView, "nodes" | "links">[], company: string): string => {
  const who = new Map<string, boolean>();
  for (const r of routes) {
    const k = r.nodes[1]?.label ?? "";
    who.set(k, !!who.get(k) || !r.links[0]?.none);
  }
  return peopleThere({ n: who.size, touch: [...who.values()].filter(Boolean).length }, company);
};

/* ---------- How you get in: warm first, a cold note said as one ---------- */

/**
 * A note to someone the member has never met, with nobody in between (lib/paths: src "direct", Direct outreach, or a
 * first link that rests on nothing). Not a warm way in (owner, Dec 16, 2026: "a cold contact is not a warm way in"):
 * never counted as a way in, never drawn as a tie, and said as what it is ("Write to Alharith directly").
 */
export const isColdRoute = (r: Pick<RouteView, "between" | "src" | "type" | "links">): boolean => r.between === 0 && (r.src === "direct" || r.type === "Direct outreach" || !!r.links[0]?.none);

/** The ways in worth a count: every route but a cold note. */
export const warmRoutesOf = <R extends Pick<RouteView, "between" | "src" | "type" | "links">>(routes: readonly R[]): R[] => routes.filter((r) => !isColdRoute(r));

/** A fractional who worked there, as the card leads with them: their first name where the member may see it. */
export interface HolderLead {
  first: string | null;
  /** They work there now. */
  now?: boolean;
}

export type WayLead = "route" | "holder" | "cold" | "locked" | "none";

/**
 * What leads the company page's How you get in, strongest first: a warm route (someone the member knows, or an
 * introduction), then a fractional who works there now, by name, then a note to who decides, then a fractional who held a
 * seat there, then nothing. The same order as lib/wayIn.ts wayInKind.
 */
export function wayLeadOf(o: { routes: readonly Pick<RouteView, "between" | "src" | "type" | "links">[]; holders: readonly HolderLead[]; hidden?: boolean }): WayLead {
  if (warmRoutesOf(o.routes).length) return "route";
  if (o.holders.some((h) => !!h.first && h.now)) return "holder";
  if (o.routes.length) return "cold";
  if (o.holders.length) return "holder";
  return o.hidden ? "locked" : "none";
}

/** "Alharith", "their CEO": who a cold note goes to, mid-sentence. */
export const coldWho = (r: Pick<RouteView, "nodes">): string => firstOf(targetOf(r));

/**
 * The card's one headline, naming its subject (CLAUDE.md: never a bare "them", "It" or "This"):
 *
 *   route    "Who decides is in your network", "You're one intro away"
 *   holder   "Joshua works there now"; several named: "2 fractionals worked there. Ask who decides."
 *   cold     "Write to Alharith directly"
 *   locked   "Open this company to check who you know there";  none  "No intro yet"
 */
export function wayHead(o: { routes: readonly RouteView[]; holders: readonly HolderLead[]; hidden?: boolean; numWord?: (n: number) => string }): string {
  const lead = wayLeadOf(o);
  const nw = o.numWord ?? ((n: number) => String(n));
  if (lead === "route") {
    const best = warmRoutesOf(o.routes)[0];
    if (best.between === 0) return "Who decides is in your network";
    // An introduction only where the first person can make one, on evidence. Else they are the way in themself.
    if (!canIntroduce(best)) return best.nodes[1].locked ? someoneThere(!best.links[0]?.none) : `${best.links[0]?.none ? "You're connected with" : "You know"} ${firstOf(best.nodes[1])}`;
    return best.between === 1 ? "You're one intro away" : `You're ${nw(best.between)} intros away`;
  }
  if (lead === "holder") {
    const there = o.holders.filter((h) => !!h.first && h.now);
    const named = there.length ? there : o.holders.filter((h) => !!h.first);
    if (named.length === 1) return named[0].now ? `${named[0].first} works there now` : `${named[0].first} worked there`;
    if (named.length > 1) return `${nw(named.length)} fractionals ${there.length ? "work there now" : "worked there"}. Ask who decides.`;
    return o.holders.length === 1 ? "A fractional worked there. Ask who decides." : "Fractionals worked there. Ask who decides.";
  }
  if (lead === "cold") return `Write to ${coldWho(o.routes[0])} directly`;
  return lead === "locked" ? "Open this company to check who you know there" : "No intro yet";
}

/** The one supporting line under a cold note's headline: 12 words or fewer, never the headline again. */
export const coldLine = (r: Pick<RouteView, "nodes">): string => `Nobody you know can introduce you to ${coldWho(r)} yet.`;

/** The count over the map: only warm routes count, and none says nothing (a cold note is not someone to ask). */
export function wayCount(routes: readonly RouteView[], company: string): string | null {
  const warm = warmRoutesOf(routes);
  if (!warm.length) return null;
  return pathsHead(warm, company);
}
