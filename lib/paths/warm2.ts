/**
 * Warm paths that starts with who to go after now (RN_WARM2=1), for the signed-in member only. It ranks nothing and finds
 * nobody by itself: every way in, its order and its note come from lib/paths/ways.ts (warmOf, routesOf, wayInOf), who the
 * member knows from foundFor, who is connected from linksOf, what is asked already from the member's plans and their
 * conversations. This file sorts those answers into the page's parts and says how the member and each person stand
 * (warm2Core.ts stepOf), by the rules that hold today:
 *
 *  - someone the member blocked is nowhere here. Someone who blocked the member, or who keeps out of other members'
 *    view, is only what the member's own sources say, with nothing about Merlin;
 *  - a company locked for the member has no name, and nobody on a way into it is named;
 *  - a member the viewer has not met shows only where they are in the Fractionals directory and their seat is one the
 *    viewer can see (ways.ts fellowDrafts);
 *  - someone who said not now, or never answered, is never told as a no: the next way in shows.
 *
 * Nothing is stored here but the member's Keep (lib/google keepWaiting). Nothing is sent. Each read gives the thread
 * back as it goes (breath).
 */
import { createHash } from "crypto";
import { titleInLine } from "../roleWork";
import { ActionError, agentAccessOpen, companyMatches, fractionalInternals as F, tableInternals as T, type Member, type Seed, type State } from "../table";
import { askedDeeper, foundBy, isSyncing, keepWaiting, waitingFor } from "../google";
import { googleConfigured } from "../google/config";
import { networkOn } from "../google/types";
import { movesToTell, newLeadersIn } from "../notify/knownView";
import { ownTitle } from "../memberName";
import { publicNameOk, seatNameFor } from "../seatName";
import { looksFractional } from "../growCore";
import { handBack, inTurn } from "../radar/steps";
import { marksOf } from "./marks";
import { foundFor, knownTally, nowClause, ownEmailFor, ownSightings, who, type Found } from "./index";
import { hiddenMember, isTest, linksOf } from "./links";
import { contactEvidence, tieView } from "./tieLabel";
import { companyInternalOf, routesOf, warm2On, warmAll, warmReady, wayInOf, type AllCo, type AllWay, type Built } from "./ways";
import { worldOf } from "./world";
import { neverInTouch, personsOfContact, tieToPeer, type Contact } from "./find";
import { personKey } from "./match";
import { noteSentTo, type Wrote } from "./wrote";
import type { RoutesState } from "./plan";
import type { PipelineLog } from "../pipeline";
import { routeTextOf } from "./types";
import { catchUpRoute } from "./ties";
import {
  QUIET_DAYS, W2_FACES, W2_MAP_COS, W2_MAP_JUST, W2_MAP_PEOPLE, W2_PAGE, W2_SIDE, aOf, askNote, catchupNote, helloNote, knowsThere, orderWays, peerNote, plural,
  type OpenAsk, type Rel, type W2Added, type W2Card, type W2Co, type W2Company, type W2Found, type W2FoundBy, type W2Has, type W2Help, type W2Hit, type W2Home, type W2List, type W2Map, type W2Meet, type W2Person, type W2Row, type W2Waiting, type W2Way, type W2Who, type W2Zone,
} from "./warm2Core";

export { warm2On };

const DAY = 86_400_000;
const h16 = (x: string) => createHash("sha256").update(x).digest("hex").slice(0, 16);
const firstOf = (name: string) => T.firstName(name);

/**
 * Gives the thread back when it has been held a while: every loop here over the member's companies or people asks it. In
 * turn: with many members at once, each one's slice is its own turn of the loop, never all of them back to back.
 */
function breath(every = 25) {
  let t = performance.now();
  return async () => {
    if (performance.now() - t < every) return;
    await inTurn();
    t = performance.now();
  };
}

/** A person's own id on the page: ways.ts's hop id, so a plan's first hop is the same id. */
const hopOf = (memberId: string, key: string) => `h${h16(`${memberId}|${key}`)}`;

/** They have met, written or talked, by the rule a peer's note reads (find.ts tieToPeer). A LinkedIn connection or an address book entry alone has not. */
const metOf = (c: Contact, nowMs: number) => tieToPeer(c, nowMs) !== "never";

interface People {
  byId: Map<string, Contact>;
  idOf: Map<string, string>;
  /** Name key -> contacts, for a move Merlin saw. */
  byName: Map<string, Contact[]>;
  /** Every word of every name, lower case, for search. */
  words: { c: Contact; w: string }[];
  /** The member each contact is, where Merlin can tell (their key -> internal member id), and back (member -> their page id). */
  memberOf: Map<string, string>;
  ofMember: Map<string, string>;
  /** Industry -> companies (internal ids) the member knows someone at, for what they could offer another fractional. */
  known: Map<string, string[]>;
  /** How many people the ways in are picked from, each once, and whether some are only a connection. */
  pool: { n: number; loose: boolean };
}
const peopleMemo = new WeakMap<Found, Promise<People>>();
const fold = (x: string) => x.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** The member's people by the page's ids: once for a Found, in steps. */
function peopleOf(cx: { seed: Seed; s: State; m: Member; f: Found; nowMs: number }): Promise<People> {
  const had = peopleMemo.get(cx.f);
  if (had) return had;
  const run = (async () => {
    const out: People = { byId: new Map(), idOf: new Map(), byName: new Map(), words: [], memberOf: new Map(), ofMember: new Map(), known: new Map(), pool: { n: 0, loose: false } };
    // One person once: a contact is already one across the member's sources (contactsOf), and two of one member are one.
    const once = new Set<string>();
    const next = breath(15);
    const g = T.graph(cx.seed, cx.s);
    const w = worldOf(cx.seed, cx.s, cx.nowMs);
    const cos = new Set<string>();
    let i = 0;
    for (const c of cx.f.contacts.values()) {
      if (++i % 200 === 0) await next();
      if (c.member === cx.m.id || (c.nameKey && c.nameKey === cx.f.me.nameKey)) continue;
      const id = hopOf(cx.m.id, `c:${c.key}`);
      out.byId.set(id, c);
      out.idOf.set(c.key, id);
      // The member they are: by their own account, else the one person who holds that seat under their name (find.ts).
      const mem = c.member ?? personsOfContact(w, c).map((k) => w.persons.get(k)?.member).find(Boolean) ?? null;
      if (mem && mem !== cx.m.id) {
        out.memberOf.set(c.key, mem);
        // The same member from two of the member's sources is one person here, under the first.
        const was = out.ofMember.get(mem);
        if (was) out.idOf.set(c.key, was);
        else out.ofMember.set(mem, id);
      }
      if (c.nameKey) out.byName.set(c.nameKey, [...(out.byName.get(c.nameKey) ?? []), c]);
      // At a company on Merlin, or on Merlin themself; never someone only ever asked to connect.
      if ((c.companyId || c.member) && (c.src.some((x) => x !== "messages") || c.msgBoth)) {
        once.add(mem ? `m:${mem}` : c.key);
        if (!out.pool.loose && !metOf(c, cx.nowMs)) out.pool.loose = true;
      }
      out.words.push({ c, w: ` ${fold(c.name)}` });
      if (c.companyId) cos.add(c.companyId);
    }
    out.pool.n = once.size;
    for (const id of cos) {
      if (++i % 200 === 0) await next();
      if (!cx.f.me.visible(id) || cx.f.me.clients.has(id)) continue;
      const ind = T.live(g.companies.get(id), cx.s, "industry");
      if (ind) out.known.set(ind, [...(out.known.get(ind) ?? []), id]);
    }
    return out;
  })();
  peopleMemo.set(cx.f, run);
  run.catch(() => peopleMemo.delete(cx.f));
  return run;
}

interface Tie {
  conv: string | null;
  /** They wrote; the member wrote; the last word the member sent. */
  theirs: boolean;
  mine: boolean;
  at: string | null;
  /** They said not now. */
  no: boolean;
}

interface Cx {
  seed: Seed;
  s: State;
  m: Member;
  nowMs: number;
  f: Found;
  people: People;
  cos: AllCo[];
  fits: Set<string>;
  coOf: Map<string, AllCo>;
  ties: Map<string, Tie>;
  links: ReturnType<typeof linksOf>;
  /** Person's page id -> their latest open ask. */
  asks: Map<string, OpenAsk & { quiet: boolean; internal: string; route: string }>;
  sightings: () => ReturnType<typeof ownSightings>;
  myKinds: Set<string>;
  reach: (memberId: string) => boolean;
  /** The member's last note to them on an open deal (wrote.ts). */
  wroteTo: (name: string, member: string | null) => Wrote | null;
  blockedByMe: (memberId: string) => boolean;
  /** Not on Merlin, and may be invited (W2Who.askable). */
  askable: (c: Contact | null, member: string | null) => boolean;
}

function tiesOf(s: State, me: string): Map<string, Tie> {
  const out = new Map<string, Tie>();
  for (const cv of s.conversations ?? []) {
    if (cv.a !== me && cv.b !== me) continue;
    const other = cv.a === me ? cv.b : cv.a;
    const said = cv.messages.filter((x) => !x.removed);
    const mine = said.filter((x) => x.by === me);
    const was = out.get(other) ?? { conv: null, theirs: false, mine: false, at: null, no: false };
    was.theirs ||= said.some((x) => x.by === other);
    was.mine ||= mine.length > 0;
    const at = mine[mine.length - 1]?.at ?? null;
    if (at && (!was.at || at > was.at)) was.at = at;
    if (cv.status === "closed" && cv.closedBy === other) was.no = true;
    if (cv.status !== "closed" && (cv.kind === "partners" || !was.conv)) was.conv = cv.id;
    out.set(other, was);
  }
  return out;
}

/** A plan's open ask: the member's ask went out and the plan waits on an answer. When it went, or null. */
export function openAskOf(p: RoutesState[string][string]): { at: string; quiet: boolean } | null {
  if (p.step <= 1 || p.step >= p.steps) return null;
  const last = [...p.log].reverse().find((l) => l.k === "sent" || l.k === "nudged");
  if (!last || last.r !== p.route) return null;
  return { at: last.at, quiet: p.log.some((l) => l.k === "noreply" && l.r === p.route && l.at >= last.at) };
}

async function cxOf(token: string | null, nowMs: number): Promise<Cx | null> {
  // Many members at once: each in turn, the thread given back between them, before and after the reads they share.
  await inTurn();
  const w = await who(token);
  if (!w) return null;
  const { seed, s, m } = w;
  await inTurn();
  const next = breath();
  const view = await warmReady(seed, s, m, nowMs);
  await next();
  const f = foundFor(seed, s, m, nowMs);
  const people = await peopleOf({ seed, s, m, f, nowMs });
  await next();
  const { cos, fits } = warmAll(view);
  const world = worldOf(seed, s, nowMs);
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const blocks = (a: string, b: string) => (s.blocks?.[a] ?? []).includes(b);
  const ties = tiesOf(s, m.id);
  const okMemo = new Map<string, boolean>();
  const reach = (id: string) => {
    let v = okMemo.get(id);
    if (v === undefined) okMemo.set(id, (v = idx.byId.has(id) && !s.closures?.[id] && !hiddenMember(s, id) && (!s.profiles[id]?.partnersOff || ties.has(id)) && !blocks(id, m.id) && !blocks(m.id, id) && T.signedIn(s, idx, id) && (!isTest(seed, s, id) || isTest(seed, s, m.id))));
    return v;
  };
  const asks: Cx["asks"] = new Map();
  for (const [co, p] of Object.entries((s as State & { routes?: RoutesState }).routes?.[m.id] ?? {})) {
    const a = openAskOf(p);
    const hop = people.byId.get(p.hops[0]);
    const id = (hop && people.idOf.get(hop.key)) ?? p.hops[0];
    if (!a || !id || !g.companies.has(co)) continue;
    const was = asks.get(id);
    if (was && was.at >= a.at) continue;
    asks.set(id, { internal: co, route: p.route, company: T.pubId(co), name: f.me.visible(co) ? (g.companies.get(co)?.name ?? null) : null, at: a.at, quiet: a.quiet || nowMs - Date.parse(a.at) > QUIET_DAYS * DAY });
  }
  let seen: ReturnType<typeof ownSightings> | null = null;
  const mine = world.personOfMember.get(m.id);
  const myKinds = new Set<string>();
  for (const x of mine ? (world.persons.get(mine)?.seats ?? []) : []) {
    const ind = T.live(g.companies.get(world.seats.get(x)?.companyId ?? ""), s, "industry");
    if (ind) myKinds.add(ind);
  }
  // Who the member's deals are written to, once: only they are looked up, never every contact against every deal.
  const deals = (s as State & { pipeline?: Record<string, PipelineLog> }).pipeline?.[m.id]?.entries ?? [];
  const toNames = new Set(deals.map((e) => personKey(e.to?.name ?? null)).filter(Boolean));
  const toMembers = new Set(deals.map((e) => e.to?.memberId).filter(Boolean));
  const wroteTo: Cx["wroteTo"] = (name, member) => (toMembers.has(member ?? "") || (toNames.size && toNames.has(personKey(name) ?? "")) ? noteSentTo(s, m.id, { name, member }) : null);
  const off = new Set(s.grow?.noInvite ?? []);
  const askable: Cx["askable"] = (c, member) => {
    if (member && (T.signedIn(s, idx, member) || s.closures?.[member] || hiddenMember(s, member) || blocks(member, m.id) || blocks(m.id, member))) return false;
    if (!off.size) return true;
    const keys = [...(member ? [world.personOfMember.get(member)] : []), ...(c ? personsOfContact(world, c) : [])];
    return !keys.some((k) => k && off.has(`r:${F.personIndex(g, s).groups[Number(k.slice(1))]?.rid}`));
  };
  return { seed, s, m, nowMs, f, people, cos, fits, coOf: new Map(cos.map((c) => [c.id, c])), ties, links: linksOf(seed, s, m), asks, sightings: () => (seen ??= ownSightings(s, m)), myKinds, reach, blockedByMe: (id) => blocks(m.id, id), askable, wroteTo };
}

/* ---------- one person ---------- */

/** The member's own contact, or null when they are nobody to show: blocked, or only an unanswered request of the member's. */
function relOf(cx: Cx, c: Contact | null, member: string | null): Rel | null {
  if (member && cx.blockedByMe(member)) return null;
  const on = !!member && cx.reach(member);
  const t = member ? cx.ties.get(member) : undefined;
  // Someone the member's own files, Google or contacts hold; a message on Merlin alone is no more than that message.
  const own = !!c && c.src.some((x) => x !== "messages");
  if (on) {
    if (t?.no) return "closed";
    if (cx.links.has(member!) || (t?.mine && t.theirs)) return "connected";
    if (t?.theirs) return "connected";
    if (t?.mine) return "requested";
    return own ? "known" : "new";
  }
  if (!own) return null;
  return tieView(contactEvidence(c!), cx.nowMs).label === "Dormant" ? "quiet" : "contact";
}

function proofOf(c: Contact, nowMs: number): string | null {
  const last = c.lastMet ?? null;
  const now = new Date(nowMs);
  if (last && /^\d{4}-\d{2}/.test(last)) {
    const did = (c.meetings ?? 0) > 0 ? "met" : "emailed";
    const [y, mo] = [Number(last.slice(0, 4)), Number(last.slice(5, 7)) - 1];
    if (y === now.getUTCFullYear() && mo === now.getUTCMonth()) return `You ${did} this month`;
    return y === now.getUTCFullYear() ? `You ${did} in ${new Date(Date.UTC(y, mo, 1)).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" })}` : `You ${did} in ${y}`;
  }
  if (c.msgBoth) return "You talk on Merlin";
  if (c.connected) return `Connected since ${c.connected.slice(0, 4)}`;
  if (c.src.includes("linkedin")) return "Your LinkedIn connection";
  if (c.src.includes("csv")) return "In your contacts file";
  return c.src.includes("google") ? "In your Google contacts" : null;
}

function whoOf(cx: Cx, id: string, c: Contact | null, member: string | null): W2Who | null {
  const rel = relOf(cx, c, member);
  if (!rel) return null;
  const on = !!member && cx.reach(member);
  const w = worldOf(cx.seed, cx.s, cx.nowMs);
  const shown = member ? w.persons.get(w.personOfMember.get(member) ?? "")?.shown : null;
  const name = c?.name ?? shown ?? null;
  if (!name) return null;
  const got = cx.asks.get(id) ?? null;
  // A catch-up note asks for nothing, so it holds up no ask.
  const sentTo = got && cx.coOf.get(got.internal)?.ways.find((w) => w.id === got.route);
  const asked = got && !(sentTo && (peerOf(sentTo, looksFractional(c?.title ?? null)) || helloTo(sentTo, c))) ? got : null;
  const sent = cx.wroteTo(name, member);
  const wrote = sent ? { at: sent.at, back: sent.back, co: T.pubId(sent.companyId) } : got ? { at: got.at, back: false, co: got.company } : null;
  const title = c?.title ?? (on ? ownTitle(cx.s.profiles[member!]) || null : null);
  return {
    id,
    name,
    first: firstOf(name),
    title,
    rel,
    member: on ? T.pubId(member!) : null,
    email: c ? (c.email ?? ownEmailFor(c, cx.sightings())?.email ?? null) : null,
    fractional: looksFractional(title),
    proof: c ? proofOf(c, cx.nowMs) : null,
    met: rel === "connected" || (!!c && metOf(c, cx.nowMs)),
    google: !!c && c.src.length > 0 && c.src.every((x) => x === "google"),
    ...marksOf(cx.seed, cx.s, cx.m, c),
    ...(wrote ? { wrote } : {}),
    asked: asked && { company: asked.company, name: asked.name, at: asked.at },
    ...(!on && cx.askable(c, member) ? { askable: true as const } : {}),
    ...(on ? { conversation: cx.ties.get(member!)?.conv ?? null } : {}),
  };
}
/** A peer there: their seat says so (AllWay.peer, the shared rule), or their own title does where they work now. */
const peerOf = (w: Pick<AllWay, "there" | "member" | "decides" | "peer">, fractional: boolean) => !w.decides && (w.peer || (w.there === "works there" && (fractional || !!w.member)));
/** Someone the member is only connected with on LinkedIn, never in touch, who could only pass them on: greeted first (ties.ts helloRoute). */
const helloTo = (w: Pick<AllWay, "decides">, c: Contact | null) => !w.decides && !!c && neverInTouch(c);
const memOf = (cx: Cx, c: Contact) => cx.people.memberOf.get(c.key) ?? c.member ?? null;
/** The person a way in goes through, by its keys. */
const wayWho = (cx: Cx, w: Pick<AllWay, "contact" | "member">): W2Who | null => {
  const id = w.contact ? (cx.people.idOf.get(w.contact) ?? hopOf(cx.m.id, `c:${w.contact}`)) : (cx.people.ofMember.get(w.member ?? "") ?? null);
  const c = w.contact ? (cx.f.contacts.get(w.contact) ?? null) : id ? (cx.people.byId.get(id) ?? null) : null;
  if (w.contact || c) return c && id ? whoOf(cx, id, c, memOf(cx, c) ?? w.member) : null;
  return w.member ? whoOf(cx, `u${T.pubId(w.member)}`, null, w.member) : null;
};
/** Someone the member knows, or is connected with: a way in of their own. A member they never met is someone to meet. */
const isOwn = (r: Rel) => r !== "new" && r !== "requested";

/* ---------- one company ---------- */

function needOf(cx: Cx, id: string, x: AllCo | undefined): string | null {
  if (!x || (!x.row && !x.openRole)) return null;
  const fn = x.openRole ? /^Open (.+) role$/.exec(x.openRole)?.[1] ?? null : null;
  const open = fn ? (fn === "fractional" ? "is hiring a fractional leader" : `is hiring a fractional ${fn} leader`) : null;
  // At a company the member can't see: the open seat's function is a free fact. Nothing else is said.
  if (!cx.f.me.visible(id)) return open ?? "has a new reason to hire";
  const said = nowClause(x.row ?? undefined);
  const title = /^posted an open (.+) role$/.exec(said ?? "")?.[1];
  if (title && title !== "fractional") return `is hiring ${aOf(title)} ${titleInLine(title)}`;
  return open ?? said;
}

/**
 * Their own tie to the company: they decide there, work or worked there. "Knows Theo there" is someone else's tie: a way to
 * ask on the company's page, never a company of theirs (their page, their count, a line on the map).
 */
const hasTie = (w: Pick<AllWay, "there">) => knowsThere(w.there) === null;

/** One person at one company: their best way in, and the best one that is their own tie, when they have one. */
interface At {
  w: AllWay;
  p: W2Who;
  tie: AllWay | null;
}
interface Place {
  x: AllCo;
  /** The member's own ways in, best first, and through members they have not met. */
  own: At[];
  /** Only with a tie of their own: nobody meets someone new to reach a third person. */
  fellows: At[];
  zone: W2Zone | null;
}
/** Where a company stands for the member. Who said they can't help there is left out; nobody is told. */
function placeOf(cx: Cx, x: AllCo): Place {
  const plan = (cx.s as State & { routes?: RoutesState }).routes?.[cx.m.id]?.[x.id];
  const cant = new Set((plan?.log ?? []).filter((l) => l.k === "cant").map((l) => l.r));
  const own: Place["own"] = [];
  const fellows: Place["fellows"] = [];
  const seen = new Set<string>();
  const kept = new Map<string, At>();
  // Whoever can't help there can't by another of the member's sources either.
  if (cant.size) for (const w of x.ways) if (cant.has(w.id)) seen.add(wayWho(cx, w)?.id ?? "");
  for (const w of x.ways) {
    const p = wayWho(cx, w);
    if (!p || p.rel === "closed" || cant.has(w.id)) continue;
    // One person once, on their best way in: a contact who is also a member there is not a second person to meet.
    const was = kept.get(p.id);
    if (was && !was.tie && hasTie(w)) was.tie = w;
    if (seen.has(p.id)) continue;
    const at: At = { w, p, tie: hasTie(w) ? w : null };
    if (isOwn(p.rel)) own.push(at);
    else if (!p.member) continue;
    else if (at.tie) fellows.push(at);
    else continue;
    seen.add(p.id);
    kept.set(p.id, at);
  }
  const need = !!x.row || !!x.openRole;
  // A way in held back until the company is open is counted (WarmView.lockedWays) and never placed here as "no way in".
  const held = cx.f.lockedWays.has(x.id);
  return { x, own, fellows, zone: own.length ? (need ? "go" : "keep") : need && !held ? "find" : null };
}

const coView = (cx: Cx, id: string, x: AllCo | undefined, zone: W2Zone | null): W2Co => {
  const c = T.graph(cx.seed, cx.s).companies.get(id);
  return { id: T.pubId(id), name: cx.f.me.visible(id) ? (c?.name ?? null) : null, site: cx.f.me.visible(id) ? siteOf(T.live(c, cx.s, "website")) : null, facts: [T.live(c, cx.s, "industry"), T.live(c, cx.s, "employees")].filter(Boolean).join(" · "), need: needOf(cx, id, x), zone };
};

const siteOf = (x: string | null | undefined) => (x ? x.replace(/^https?:\/\//i, "").replace(/^www\./i, "").split("/")[0] || null : null);

const askedHere = (cx: Cx, p: W2Who, id: string) => cx.asks.get(p.id)?.internal === id;
/** A catch-up or a hello that went a week ago, or has "No reply yet": its follow-up is the step again, never "Sent" for good. */
const sentHere = (cx: Cx, p: W2Who, id: string) => askedHere(cx, p, id) && !(p.wrote && cx.asks.get(p.id)?.quiet);
/** Asked at this company, and a week or a "No reply yet" has passed: another way in leads. */
const stale = (cx: Cx, w: Pick<W2Way, "who" | "asked">) => w.asked && !!cx.asks.get(w.who.id)?.quiet;

function wayView(cx: Cx, co: W2Co, id: string, w: AllWay, p: W2Who, built: Map<string, Built> | null): W2Way {
  const b = built?.get(w.id);
  const sign = firstOf(cx.m.name);
  // The ask's own note: the route's first step as Your way in drafts it, in the member's voice.
  const peer = peerOf(w, p.fractional);
  const step = b?.view.steps.find((x) => x.note)?.note ?? null;
  const note = step ? { subject: step.subject, body: step.body } : (b?.note ?? (co.name ? askNote(p.first, co.name, sign) : null));
  const wrote = b?.view.wrote || p.wrote?.co === T.pubId(id) ? { wrote: true as const } : {};
  if (peer) return { route: w.id, who: p, there: w.there, decides: false, peer, ...wrote, asked: sentHere(cx, p, id), note: w.peer && step ? note : w.there !== "works there" ? (p.met ? catchupNote : helloNote)(p.first, sign) : co.name ? peerNote(p.first, co.name, sign, !!p.member) : null };
  const c = w.contact ? (cx.f.contacts.get(w.contact) ?? null) : null;
  const hello = p.rel === "contact" && helloTo(w, c);
  return { route: w.id, who: p, there: w.there, decides: w.decides, peer, ...wrote, ...(hello ? { hello: true as const } : {}), asked: hello ? sentHere(cx, p, id) : askedHere(cx, p, id), note: hello ? helloNote(p.first, sign) : note };
}

/** A company as a card: what is new there and the one person to start with. Locked: the person is not said. */
function cardOf(cx: Cx, pl: Place): W2Card {
  const co = coView(cx, pl.x.id, pl.x, pl.zone);
  if (!co.name || !pl.own.length) return { co, way: null };
  const built = new Map(routesOf(cx.seed, cx.s, cx.m, pl.x.id, cx.nowMs).map((b) => [b.view.id, b]));
  const ways = orderWays(pl.own.map(({ w, p }) => wayView(cx, co, pl.x.id, w, p, built)), (w) => stale(cx, w));
  return { co, way: ways[0] ?? null };
}

/* ---------- what the member could do for someone ---------- */

function helpOf(cx: Cx, member: string): W2Help | null {
  const w = worldOf(cx.seed, cx.s, cx.nowMs);
  const g = T.graph(cx.seed, cx.s);
  const idx = T.memberIndex(cx.seed, cx.s);
  const p = w.persons.get(w.personOfMember.get(member) ?? "");
  // Only what they show: in the Fractionals directory, on seats that carry their name.
  if (!p?.shown) return null;
  const kinds = new Map<string, number>();
  const theirs = new Set<string>();
  for (const id of p.seats) {
    const x = w.seats.get(id);
    const e = g.engagements.get(id);
    // Whose seat it is goes by the one rule (lib/seatName.ts); at a company this member can't see, by the two parts of it that are about the person.
    if (!x || !e || (cx.f.me.visible(x.companyId) ? !seatNameFor(g, cx.s, cx.m, id, idx) : T.holderNameHidden(cx.s, e, cx.m.id, idx) || (T.valueOf(e, cx.s, "operator")?.pub && !publicNameOk(g, cx.s, x.companyId)))) continue;
    theirs.add(x.companyId);
    const ind = T.live(g.companies.get(x.companyId), cx.s, "industry");
    if (ind && ind !== "Other") kinds.set(ind, (kinds.get(ind) ?? 0) + 1);
  }
  const order = [...kinds].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const kind = order.find((k) => cx.myKinds.has(k)) ?? null;
  for (const k of order) {
    const id = (cx.people.known.get(k) ?? []).find((c) => !theirs.has(c));
    const name = id ? g.companies.get(id)?.name : null;
    if (id && name) return { co: { id: T.pubId(id), name }, kind };
  }
  return kind ? { co: null, kind } : null;
}

/** Members the viewer has never met, whose shown seats open companies they can't reach or reach only weakly, and whom they could help. */
function meetsOf(cx: Cx, places: Place[]): W2Meet[] {
  const by = new Map<string, { p: W2Who; member: string; none: { pl: Place; w: AllWay }[]; stronger: { pl: Place; w: AllWay }[] }>();
  for (const pl of places) {
    // Named only at companies the member can see: who held a seat at a locked one opens with it.
    if (!pl.x.visible) continue;
    for (const { w, p } of pl.fellows) {
      if (p.rel !== "new" || !w.member) continue;
      const x = by.get(p.id) ?? { p, member: w.member, none: [], stronger: [] };
      if (!pl.own.length) x.none.push({ pl, w });
      else if (w.raw > pl.own[0].w.raw) x.stronger.push({ pl, w });
      by.set(p.id, x);
    }
  }
  const out: (W2Meet & { at: number })[] = [];
  const rank = new Map(places.map((p, i) => [p, i]));
  for (const x of by.values()) {
    const list = x.none.length ? x.none : x.stronger;
    if (!list.length) continue;
    const help = helpOf(cx, x.member);
    if (!help) continue;
    const first = list[0];
    out.push({
      who: x.p,
      n: list.length,
      co: coView(cx, first.pl.x.id, first.pl.x, first.pl.zone),
      why: !x.none.length ? "stronger" : list.length === 1 && first.w.there === "works there" ? "now" : "none",
      help,
      at: rank.get(first.pl) ?? 0,
    });
  }
  out.sort((a, b) => Number(a.why === "stronger") - Number(b.why === "stronger") || b.n - a.n || a.at - b.at);
  return out.map(({ at: _a, ...x }) => x); // eslint-disable-line @typescript-eslint/no-unused-vars
}

/* ---------- the page's parts ---------- */

async function placesOf(cx: Cx): Promise<Place[]> {
  const next = breath();
  const out: Place[] = [];
  let i = 0;
  for (const x of cx.cos) {
    if (++i % 50 === 0) await next();
    out.push(placeOf(cx, x));
  }
  return out;
}

function waitingOf(cx: Cx): W2Waiting[] {
  const out: W2Waiting[] = [];
  const g = T.graph(cx.seed, cx.s);
  for (const [co, p] of Object.entries((cx.s as State & { routes?: RoutesState }).routes?.[cx.m.id] ?? {})) {
    const a = openAskOf(p);
    if (!a || !g.companies.has(co) || !cx.f.me.visible(co)) continue;
    const c = cx.people.byId.get(p.hops[0]);
    const x = cx.coOf.get(co);
    // A plan through a member who is not a contact: found on the company's own ways in.
    const w = x?.ways.find((y) => y.id === p.route);
    const person = c ? whoOf(cx, cx.people.idOf.get(c.key) ?? p.hops[0], c, memOf(cx, c)) : w ? wayWho(cx, w) : null;
    // They said not now, or are out of the member's reach: nothing to wait for, and nothing said.
    if ((c || w) && (!person || person.rel === "closed")) continue;
    out.push({ kind: "ask", ...(w && person && (peerOf(w, person.fractional) || helloTo(w, c ?? null)) ? { peer: true } : {}), who: person, co: coView(cx, co, x, null), at: a.at, quiet: a.quiet || cx.nowMs - Date.parse(a.at) > QUIET_DAYS * DAY });
  }
  const has = new Set(out.map((x) => x.who?.member).filter(Boolean));
  const known = new Map([...cx.people.ofMember].map(([mem, id]) => [mem, { id, c: cx.people.byId.get(id)! }]));
  for (const [member, t] of cx.ties) {
    if (!t.mine || t.theirs || t.no || !t.at || has.has(T.pubId(member)) || !cx.reach(member) || cx.links.has(member)) continue;
    const k = known.get(member);
    const person = whoOf(cx, k?.id ?? `u${T.pubId(member)}`, k?.c ?? null, member);
    if (person?.rel === "requested") out.push({ kind: "connect", who: person, co: null, at: t.at, quiet: cx.nowMs - Date.parse(t.at) > QUIET_DAYS * DAY });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** Someone the member knows who just became a leader at a company that fits them. A Californian is never named here (lib/notify/known.ts). */
function movedOf(cx: Cx): { id: string; first: string; co: string; name: string; at: string }[] {
  const g = T.graph(cx.seed, cx.s);
  const since = cx.nowMs - 30 * DAY;
  const leaders = newLeadersIn(cx.s, g, (iso) => ((t) => Number.isFinite(t) && t > since && t <= cx.nowMs)(Date.parse(iso ?? ""))).filter((l) => cx.fits.has(l.companyId) && cx.f.me.visible(l.companyId) && !l.californian);
  if (!leaders.length) return [];
  const out: ReturnType<typeof movedOf> = [];
  for (const mv of movesToTell(cx.s, cx.m, g, leaders)) {
    const c = (cx.people.byName.get(mv.leader.nameKey) ?? [])[0];
    const id = c ? cx.people.idOf.get(c.key) : undefined;
    const name = g.companies.get(mv.leader.companyId)?.name;
    if (!c || !id || !name || relOf(cx, c, memOf(cx, c)) === null) continue;
    out.push({ id, first: c.first, co: mv.leader.companyId, name, at: mv.leader.at });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

function hasOf(cx: Cx): W2Has {
  const n = cx.s.network?.[cx.m.id];
  const p = (cx.s as State & { paths?: Record<string, { linkedin?: { rows: unknown[] }; csv?: unknown }> }).paths?.[cx.m.id];
  const on = networkOn();
  const reading = on && !!n?.google && n.google.status !== "reconnect" && !n.google.syncedAt && isSyncing(cx.m.id);
  return { google: on && !!n?.google && !reading && n.google.status !== "reconnect", linkedin: !!p?.linkedin, csv: !!p?.csv, signedOut: on && n?.google?.status === "reconnect", canGoogle: on && googleConfigured(), reading };
}
/** Closeness is worth saying only where Merlin sees meetings and emails. */
const closeness = (h: W2Has) => h.google || h.signedOut;

/** GET /api/paths?w2=home. */
export async function w2Home(token: string | null, nowMs = Date.now()): Promise<W2Home | { on: false } | null> {
  if (!warm2On()) return { on: false };
  const cx = await cxOf(token, nowMs);
  if (!cx) return null;
  const next = breath();
  const places = await placesOf(cx);
  const go = places.filter((p) => p.zone === "go");
  const keep = places.filter((p) => p.zone === "keep");
  const find = places.filter((p) => p.zone === "find");
  await next();
  const meet = meetsOf(cx, places);
  await next();
  const waiting = waitingOf(cx);
  const moved = movedOf(cx);
  await next();
  const has = hasOf(cx);
  const lead: W2Home["lead"] = go.length ? "now" : !has.google && !has.linkedin && !has.csv && !has.signedOut ? "none" : keep.length ? "keep" : find.length ? "find" : meet.length ? "meet" : "none";
  const cards: W2Card[] = [];
  for (const p of (lead === "keep" ? keep : lead === "find" ? find : go).slice(0, W2_PAGE)) {
    cards.push(cardOf(cx, p));
    await next();
  }
  const rows: W2Row[] = [];
  const w0 = waiting[0];
  if (w0) rows.push({ k: "wait", n: waiting.length, title: "Waiting for an answer", line: "" });
  if (moved[0]) rows.push({ k: "moved", n: moved.length, title: `${moved[0].first} just joined ${moved[0].name}`, line: "A company that fits you", who: moved[0].id });
  if (keep.length && lead !== "keep") rows.push({ k: "keep", n: keep.length, title: "Companies to keep warm", line: "Nothing new there yet" });
  if (find.length && lead !== "find") rows.push({ k: "find", n: find.length, title: "No way in yet", line: find.every((p) => !!p.x.openRole) ? "Hiring now" : "You know nobody there" });
  if (meet.length && lead !== "meet") rows.push({ k: "meet", n: meet.length, title: "Fractionals to meet", line: "They know companies that fit you" });
  // The number a lead that is not "now" says is its own row's.
  if (lead === "keep") rows.unshift({ k: "keep", n: keep.length, title: "", line: "" });
  if (lead === "find") rows.unshift({ k: "find", n: find.length, title: "", line: "" });
  if (lead === "meet") rows.unshift({ k: "meet", n: meet.length, title: "", line: "" });
  const found = waitingFor(cx.s, cx.m.id, nowMs);
  const files = knownTally(cx.seed, cx.s, cx.m, nowMs).files;
  // Claude and ChatGPT: only an app the member connected, on a plan that opens it, and with a network to save to.
  let deeper: W2Home["deeper"] = null;
  if (networkOn() && (await agentAccessOpen(cx.m.id).catch(() => false))) {
    const names = (await (await import("../mcp/oauth")).connectedApps(cx.m.id).catch(() => [])).map((a) => a.name).join(" ");
    const apps = { claude: /claude/i.test(names), chatgpt: /chatgpt|openai/i.test(names) };
    if (apps.claude || apps.chatgpt) deeper = apps;
  }
  if (w0) rows.find((r) => r.k === "wait")!.line = w0.who ? (w0.kind === "ask" ? `You ${w0.peer ? "wrote to" : "asked"} ${w0.who.first}` : `You asked to connect with ${w0.who.first}`) : "You wrote to who decides";
  return {
    on: true,
    has,
    known: cx.people.pool.n,
    loose: cx.people.pool.loose,
    linkedinRows: files.linkedin,
    now: go.length,
    cards: lead === "now" ? cards : [],
    fits: cx.fits.size,
    lead,
    leadCards: lead === "now" ? [] : cards,
    rows,
    meet: meet.slice(0, 3),
    locked: cx.f.lockedWays.size,
    lockedIds: [...cx.f.lockedWays].slice(0, 20).map((x) => T.pubId(x)),
    found: found.length,
    foundBy: found.length ? foundBy(cx.s, cx.m.id) : null,
    foundNames: found.slice(0, W2_FACES).map((x) => x.name),
    deeper,
  };
}

const nowMemo = new WeakMap<State, Map<string, Promise<number | null>>>();
/** Companies to go after now: the number the page's headline says, for the sidebar. Null while the page is off. */
export function w2Now(token: string | null, nowMs = Date.now()): Promise<number | null> {
  if (!warm2On() || !token) return Promise.resolve(null);
  return (async () => {
    const cx = await cxOf(token, nowMs);
    if (!cx) return null;
    const per = nowMemo.get(cx.s) ?? new Map<string, Promise<number | null>>();
    nowMemo.set(cx.s, per);
    const k = `${cx.m.id}:${new Date(nowMs).toISOString().slice(0, 13)}`;
    let run = per.get(k);
    if (!run) {
      run = placesOf(cx).then((all) => all.filter((p) => p.zone === "go").length);
      per.set(k, run);
      run.catch(() => per.delete(k));
    }
    return run;
  })();
}

/** GET /api/paths?w2=list&k=&from=. One page of a list. */
export async function w2List(token: string | null, k: string, fromRaw: number, nowMs = Date.now()): Promise<W2List | { on: false } | null> {
  if (!warm2On()) return { on: false };
  const cx = await cxOf(token, nowMs);
  if (!cx) return null;
  const kind = (["now", "keep", "find", "meet", "wait"] as const).find((x) => x === k) ?? "now";
  const from = Number.isFinite(fromRaw) ? Math.max(0, Math.floor(fromRaw)) : 0;
  const out: W2List = { on: true, k: kind, n: 0, from, cards: [], meet: [], waiting: [] };
  if (kind === "wait") {
    const all = waitingOf(cx);
    return { ...out, n: all.length, waiting: all.slice(from, from + W2_PAGE) };
  }
  const next = breath();
  const places = await placesOf(cx);
  if (kind === "meet") {
    const all = meetsOf(cx, places);
    return { ...out, n: all.length, meet: all.slice(from, from + W2_PAGE) };
  }
  const zone = { now: "go", keep: "keep", find: "find" }[kind];
  const all = places.filter((p) => p.zone === zone);
  for (const p of all.slice(from, from + W2_PAGE)) {
    out.cards.push(cardOf(cx, p));
    await next();
  }
  return { ...out, n: all.length };
}

/** GET /api/paths?w2=person&id=. */
export async function w2Person(token: string | null, id: string, nowMs = Date.now()): Promise<W2Person | { on: false } | { none: true } | null> {
  if (!warm2On()) return { on: false };
  const cx = await cxOf(token, nowMs);
  if (!cx) return null;
  let c = cx.people.byId.get(id) ?? null;
  let member = c ? memOf(cx, c) : null;
  if (!c) {
    const pub = /^u(.{1,80})$/.exec(id)?.[1];
    // Someone the member never met: only a member in the Fractionals directory they may reach.
    const w = worldOf(cx.seed, cx.s, nowMs);
    for (const p of pub ? w.persons.values() : []) if (p.member && p.shown && T.pubId(p.member) === pub) member = p.member;
    if (!member || !cx.reach(member) || member === cx.m.id) return { none: true };
    // A page opened before the member said "Yes, that's them", or brought their contacts in: they are the contact now.
    c = cx.people.byId.get(cx.people.ofMember.get(member) ?? "") ?? null;
  }
  const cid = (c && cx.people.idOf.get(c.key)) ?? id;
  const me = whoOf(cx, cid, c, member);
  if (!me) return { none: true };
  const breathe = breath();
  const isMe = (w: AllWay) => (!!c && w.contact === c.key) || (!!member && w.member === member);
  const hits: Place[] = [];
  for (const x of cx.cos) {
    if (!x.visible || !x.ways.some((w) => isMe(w) && hasTie(w))) continue;
    hits.push(placeOf(cx, x));
    await breathe();
  }
  // Only companies they have a tie of their own to (hasTie).
  const mineOf = (pl: Place) => [...pl.own, ...pl.fellows].find((x) => x.p.id === cid && x.tie)?.tie ?? null;
  // Closed: their companies still show, each with the next way in.
  const list = me.rel === "closed" ? hits : hits.filter((pl) => !!mineOf(pl));
  const cos: W2Person["cos"] = [];
  for (const pl of list.slice(0, W2_SIDE)) {
    const co = coView(cx, pl.x.id, pl.x, pl.zone);
    const built = new Map(routesOf(cx.seed, cx.s, cx.m, pl.x.id, nowMs).map((b) => [b.view.id, b]));
    const raw = mineOf(pl) ?? pl.x.ways.find((w) => isMe(w) && hasTie(w))!;
    cos.push({ co, way: wayView(cx, co, pl.x.id, raw, me, built) });
    await breathe();
  }
  const mv = c ? movedOf(cx).find((x) => x.id === cid) : undefined;
  // Where they just went, first, when Merlin has no way in through them there yet: the note is a congratulation, not an ask.
  if (mv && !cos.some((x) => x.co.id === T.pubId(mv.co))) {
    const co = coView(cx, mv.co, cx.coOf.get(mv.co), "keep");
    cos.unshift({ co, way: { route: "", who: me, there: "just joined", decides: false, peer: false, asked: false, note: null } });
  }
  // Their request is out, or they said not now: the member has something to do meanwhile, through someone else.
  let next: W2Card | null = null;
  if (me.rel === "requested" || me.rel === "closed")
    for (const x of cx.cos) {
      if (!x.visible || !x.ways.length) continue;
      const pl = placeOf(cx, x);
      await breathe();
      if (pl.zone !== "go" || pl.own.every(({ p }) => p.id === cid)) continue;
      const card = cardOf(cx, { ...pl, own: pl.own.filter(({ p }) => p.id !== cid) });
      if (!card.way || card.way.asked) continue;
      next = card;
      break;
    }
  return { on: true, next, who: me, n: Math.max(list.length, cos.length), peers: list.filter((pl) => { const w = mineOf(pl); return !!w && peerOf(w, me.fractional); }).length, cos, help: member && cx.reach(member) && me.rel !== "closed" ? helpOf(cx, member) : null, moved: mv ? { id: T.pubId(mv.co), name: mv.name } : null };
}

/** GET /api/paths?w2=co&id=. Every way into one company, whether or not it fits. */
export async function w2Company(token: string | null, pub: string, nowMs = Date.now()): Promise<W2Company | { on: false } | { none: true } | null> {
  if (!warm2On()) return { on: false };
  const cx = await cxOf(token, nowMs);
  if (!cx) return null;
  const id = companyInternalOf(cx.seed, cx.s, pub);
  if (!id) return { none: true };
  await handBack();
  const v = wayInOf(cx.seed, cx.s, cx.m, id, nowMs);
  const has = hasOf(cx);
  const kept = cx.coOf.get(id);
  const base = { on: true as const, watching: v.following, known: cx.people.pool.n, loose: cx.people.pool.loose, closeness: closeness(has) };
  if (v.locked) return { ...base, co: coView(cx, id, kept, kept ? placeOf(cx, kept).zone : null), locked: true, decider: null, ways: [], more: 0, meet: [], direct: null };
  const built = routesOf(cx.seed, cx.s, cx.m, id, nowMs);
  const x: AllCo = kept ?? { id, visible: true, openRole: v.openRole, row: null, ways: built.filter((b) => b.src !== "direct").map((b) => ({ id: b.view.id, contact: b.contact, member: b.member, src: b.src, raw: b.raw, decides: b.view.between === 0, there: b.there, peer: catchUpRoute(b.view) })) };
  const pl = placeOf(cx, x);
  const co = coView(cx, id, x, pl.zone);
  const at = new Map(built.map((b) => [b.view.id, b]));
  const ways = orderWays(pl.own.map(({ w, p }) => wayView(cx, co, id, w, p, at)), (w) => stale(cx, w));
  const fellows = pl.fellows.map(({ w, p }) => ({ ...wayView(cx, co, id, w, p, at), help: w.member ? helpOf(cx, w.member) : null }));
  const cold = built.find((b) => b.src === "direct");
  const last = (cold ?? built.find((b) => b.view.decides))?.view;
  const said = last ? routeTextOf(last)?.decider : null;
  return {
    ...base,
    co,
    locked: false,
    decider: said && !said.company ? { label: said.label, sub: said.sub?.replace(/ · decides$|^decides$/, "") || null, named: !said.locked } : null,
    ways: ways.slice(0, W2_SIDE),
    more: Math.max(0, ways.length - W2_SIDE),
    meet: fellows.slice(0, 3),
    direct: cold && !ways.some((w) => w.decides) && said ? { route: cold.view.id, first: said.locked ? "who decides" : firstOf(said.label) } : null,
    watching: v.following,
  };
}

/** POST { op: "w2search", q }: people and companies, as the member types. What is typed is kept nowhere. */
export async function w2Search(token: string | null, raw: unknown, nowMs = Date.now()): Promise<W2Hit | { on: false } | null> {
  if (!warm2On()) return { on: false };
  const text = String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  const cx = await cxOf(token, nowMs);
  if (!cx) return null;
  const q = fold(text);
  if (q.length < 2) return { people: [], companies: [], unknown: null };
  const site = /\.[a-z]{2,}(\/|$)/i.test(text) || text.includes("@");
  const people: W2Hit["people"] = [];
  if (!site) {
    const parts = q.split(" ").filter(Boolean);
    const hit = cx.people.words.filter((x) => parts.every((p) => x.w.includes(` ${p}`)));
    const n = new Map<string, number>();
    for (const x of cx.cos) if (x.visible) for (const k of new Set(x.ways.filter(hasTie).map((w) => w.contact))) if (k) n.set(k, (n.get(k) ?? 0) + 1);
    // Whoever opens the most comes first; the rest in the order of their names, by plain letters (a big file matches thousands).
    const ranked = hit.map((x) => ({ c: x.c, w: x.w, k: n.get(x.c.key) ?? 0 })).sort((a, b) => b.k - a.k || (a.w < b.w ? -1 : a.w > b.w ? 1 : 0));
    await handBack();
    const { REL_WORDS } = await import("./warm2Core");
    for (const { c } of ranked) {
      if (people.length >= 5) break;
      const w = whoOf(cx, cx.people.idOf.get(c.key)!, c, memOf(cx, c));
      if (w && !people.some((x) => x.id === w.id)) people.push({ id: w.id, member: w.member, name: w.name, first: w.first, status: w.member || w.askable ? REL_WORDS[w.rel] : (w.title ?? w.proof ?? ""), n: n.get(c.key) ?? 0 });
    }
    // A fractional in the directory they have not met, once their own people are listed.
    if (people.length < 5) {
      const had = new Set(people.map((p) => p.id));
      for (const p of worldOf(cx.seed, cx.s, nowMs).persons.values()) {
        if (people.length >= 5) break;
        if (!p.member || !p.shown || p.member === cx.m.id || !parts.every((t) => ` ${fold(p.shown!)}`.includes(` ${t}`))) continue;
        if (cx.people.ofMember.has(p.member)) continue;
        const w = whoOf(cx, `u${T.pubId(p.member)}`, null, p.member);
        if (w && !had.has(w.id)) people.push({ id: w.id, member: w.member, name: w.name, first: w.first, status: REL_WORDS[w.rel], n: cx.cos.filter((x) => x.visible && x.ways.some((y) => y.member === p.member && hasTie(y))).length });
      }
    }
  }
  await handBack();
  const typed = site ? text.replace(/^.*@/, "") : text;
  const companies: W2Hit["companies"] = [];
  for (const c of (await companyMatches(token, typed)).slice(0, 6)) {
    const id = companyInternalOf(cx.seed, cx.s, c.id);
    if (!id) continue;
    const kept = cx.coOf.get(id);
    const pl = kept ? placeOf(cx, kept) : null;
    const co = coView(cx, id, kept, pl?.zone ?? null);
    // The trial names a locked company in its matches; the way in still waits until it is opened.
    companies.push({ co: { ...co, name: co.name ?? c.name }, through: co.name ? (pl?.own[0]?.p.first ?? null) : null });
  }
  return { people, companies, unknown: !people.length && !companies.length ? typed : null };
}

/**
 * GET /api/paths?w2=map: the closest few people and the companies they open, never everyone. `added`: people the member just
 * added and the companies that opened (w2Keep). They come first, whatever else would fill the map. `focus`: one company the
 * member can see, first and lit, with its own ways in and the fractionals to meet who lead there.
 */
export async function w2Map(token: string | null, nowMs = Date.now(), added: { people: string[]; cos: string[] } | null = null, focus: string | null = null): Promise<W2Map | { on: false } | null> {
  if (!warm2On()) return { on: false };
  const cx = await cxOf(token, nowMs);
  if (!cx) return null;
  const places = await placesOf(cx);
  const counts: Record<W2Zone, number> = { go: 0, keep: 0, find: 0 };
  for (const p of places) if (p.zone) counts[p.zone]++;
  const people = new Map<string, W2Map["people"][number]>();
  const allPeople = new Set<string>();
  const cos: W2Map["companies"] = [];
  const at = focus ? (places.find((p) => p.x.visible && T.pubId(p.x.id) === focus) ?? null) : null;
  const named = places.filter((p) => p.x.visible && (p.zone || p === at));
  const line = [...named.filter((p) => p.zone === "go"), ...named.filter((p) => p.zone === "keep")];
  // Whoever works or worked there first; then who only knows someone there, on a line of its own (Map2.tsx).
  const onMap = (pl: Place) => [...pl.own.filter((x) => x.tie), ...pl.own.filter((x) => !x.tie)].slice(0, 3);
  for (const pl of line) for (const { p } of onMap(pl)) allPeople.add(p.id);
  // Room is kept for the companies nobody reaches yet: they are why the member looks for people to meet.
  const cold = named.filter((p) => p.zone === "find" && p !== at).slice(0, 3);
  const put = (via: string[], far: string[], { p, tie }: Place["own"][number], most = W2_MAP_PEOPLE) => {
    if (via.includes(p.id)) return;
    if (!people.has(p.id)) {
      if (people.size >= most) return;
      people.set(p.id, { id: p.id, member: p.member, name: p.name, first: p.first, isNew: false, met: p.met });
    }
    via.push(p.id);
    if (!tie) far.push(p.id);
  };
  const theirs = new Set(added?.people ?? []);
  const opened = new Set(added?.cos ?? []);
  const isOpened = (pl: Place) => opened.has(T.pubId(pl.x.id));
  if (added) {
    // What they opened first, then where else they lead. One still locked stands on its own: whose company it is, is not said.
    const at = places.filter((pl) => pl.own.length && (pl.x.visible ? pl.own.some((x) => theirs.has(x.p.id)) : isOpened(pl)));
    for (const pl of [...at.filter(isOpened), ...at.filter((x) => !isOpened(x))]) {
      if (cos.length >= W2_MAP_COS) break;
      const via: string[] = [];
      const far: string[] = [];
      if (pl.x.visible) for (const x of pl.own) if (theirs.has(x.p.id)) put(via, far, x, W2_MAP_JUST);
      if (via.length || !pl.x.visible) cos.push({ ...coView(cx, pl.x.id, pl.x, pl.zone), via, far });
    }
  }
  if (at && !cos.some((c) => c.id === focus)) {
    const via: string[] = [];
    const far: string[] = [];
    for (const x of onMap(at)) put(via, far, x);
    cos.unshift({ ...coView(cx, at.x.id, at.x, at.zone), via, far });
  }
  const first = new Map(cos.map((c) => [c.id, c]));
  // Someone just added who is only ever a second way in needs a place of their own in the drawing (mapLayout.ts).
  for (const id of people.keys()) allPeople.add(id);
  const seconds = [...people.keys()].filter((id) => !cos.some((c) => c.via[0] === id)).length;
  const room = W2_MAP_COS - cold.length - seconds;
  for (const pl of line) {
    const has = first.get(T.pubId(pl.x.id));
    if (!has && cos.length >= room) continue;
    const { via, far } = has ?? { via: [], far: [] };
    for (const x of onMap(pl)) if (via.length < 3) put(via, far, x);
    if (!has && via.length) cos.push({ ...coView(cx, pl.x.id, pl.x, pl.zone), via, far });
  }
  const lit = added && { people: [...people.keys()].filter((id) => theirs.has(id)), companies: [...first.values()].filter((c) => !opened.size || opened.has(c.id)).map((c) => c.id) };
  for (const pl of cold.slice(0, Math.max(0, W2_MAP_COS - seconds - cos.length))) cos.push({ ...coView(cx, pl.x.id, pl.x, "find"), via: [], far: [] });
  // People to meet, beside the companies of theirs the map already shows.
  const shown = new Map(cos.map((c) => [c.id, c]));
  const own = people.size;
  const meets = meetsOf(cx, places);
  const there = new Set(at?.fellows.map((f) => f.p.id));
  for (const m of (at ? [...meets.filter((x) => there.has(x.who.id)), ...meets.filter((x) => !there.has(x.who.id))] : meets).slice(0, 40)) {
    if ([...people.values()].filter((p) => p.isNew).length >= Math.min(3, W2_MAP_JUST - own)) break;
    const by = named.filter((pl) => shown.has(T.pubId(pl.x.id)) && pl.fellows.some((f) => f.p.id === m.who.id));
    if (!by.length) continue;
    people.set(m.who.id, { id: m.who.id, member: m.who.member, name: m.who.name, first: m.who.first, isNew: true, met: false });
    for (const pl of by) shown.get(T.pubId(pl.x.id))!.via.push(m.who.id);
  }
  const onIt = at ? shown.get(focus!) : null;
  return {
    on: true,
    people: [...people.values()],
    companies: cos.map(({ id, name, site, facts, zone, via, far }) => ({ id, name, site, facts, zone, via, far })),
    counts,
    ...(lit ? { lit } : onIt ? { lit: { people: [...onIt.via], companies: [onIt.id] } } : {}),
    more: { people: Math.max(0, allPeople.size - [...people.values()].filter((p) => !p.isNew).length), companies: Math.max(0, places.filter((p) => p.zone).length - cos.length) },
  };
}

/* ---------- what the member's Claude or ChatGPT found ---------- */

const REL_SAY: Record<string, string> = { client: "Client", "former client": "Past client", "referral partner": "Sends you work", prospect: "Talked about work", peer: "Peer", fractional: "Fractional", "introduced you before": "Introduced you before" };

/** GET /api/paths?w2=found: the people waiting for "See who they can intro you to". A company still locked for the member is not named. */
export async function w2Found(token: string | null, nowMs = Date.now()): Promise<{ on: true; by: W2FoundBy; list: W2Found[] } | { on: false } | null> {
  if (!warm2On()) return { on: false };
  const w = await who(token);
  if (!w) return null;
  const f = foundFor(w.seed, w.s, w.m, nowMs);
  const g = T.graph(w.seed, w.s);
  const list = waitingFor(w.s, w.m.id, nowMs).map((x): W2Found => {
    const company = x.companyId ? (f.me.visible(x.companyId) ? (g.companies.get(x.companyId)?.name ?? null) : null) : x.firm;
    return { id: x.id, name: x.name, title: x.title, company, rel: (x.rel && REL_SAY[x.rel]) || null };
  });
  return { on: true, by: foundBy(w.s, w.m.id), list };
}

export async function w2Ask(token: string | null): Promise<void> {
  if (!warm2On()) throw new ActionError("That isn't on for Merlin yet.");
  const w = await who(token);
  if (!w) throw new ActionError("You're signed out. Sign in again.");
  if (!(await agentAccessOpen(w.m.id))) throw new ActionError("Claude and ChatGPT are on Pro.");
  await askedDeeper(token);
}
/** Companies on Warm paths the member has a way into now, shown or held back while locked. */
async function reachedNow(token: string | null, nowMs: number): Promise<Set<string>> {
  const cx = await cxOf(token, nowMs);
  if (!cx) return new Set();
  return new Set([...(await placesOf(cx)).filter((p) => p.own.length).map((p) => p.x.id), ...cx.f.lockedWays]);
}
/**
 * POST { op: "w2keep" }: the people the member left in are added, and what that opened is counted: companies with a way in
 * now that had none a moment before, and only when the way goes through someone just added. A count that fails never fails
 * the add.
 */
export async function w2Keep(token: string | null, ids: unknown, shown: unknown, nowMs = Date.now()): Promise<W2Added> {
  if (!warm2On()) throw new ActionError("That isn't on for Merlin yet.");
  const before = Array.isArray(ids) && ids.length ? await reachedNow(token, nowMs).catch(() => null) : null;
  const { names, ...r } = await keepWaiting(token, ids, shown, nowMs);
  const none: W2Added = { ...r, n: 0, show: null, people: [], cos: [], message: r.left ? `Added ${plural(r.kept, "person", "people")}. The other ${r.left} can be added tomorrow.` : r.kept ? `Added ${plural(r.kept, "person", "people")}.` : "Nobody was added." };
  if (!before || !r.kept) return none;
  try {
    const cx = await cxOf(token, nowMs);
    if (!cx) return none;
    const mine = new Set(names.map((x) => personKey(x)).filter(Boolean));
    const at = (await placesOf(cx))
      .map((p) => ({ x: p.x, isNew: !before.has(p.x.id), own: p.own.filter((a) => mine.has(personKey(a.p.name))) }))
      .filter((p) => p.own.length);
    const opened = at.filter((p) => p.isNew);
    // The map holds a few people: one for every company they opened, so each of those is on it, then whoever opened the most.
    const n = new Map<string, number>();
    for (const p of at) if (p.x.visible) for (const a of p.own) n.set(a.p.id, (n.get(a.p.id) ?? 0) + (p.isNew ? 100 : 1));
    const ranked = [...n].sort((a, b) => b[1] - a[1]).map(([id]) => id);
    const each = new Set<string>();
    for (const p of opened) if (p.x.visible && !p.own.some((a) => each.has(a.p.id))) each.add(ranked.find((id) => p.own.some((a) => a.p.id === id))!);
    const people = [...each, ...ranked.filter((id) => !each.has(id))].slice(0, W2_MAP_JUST);
    const cos = [...opened.filter((p) => p.x.visible && p.own.some((a) => people.includes(a.p.id))), ...opened.filter((p) => !p.x.visible)].slice(0, W2_MAP_COS).map((p) => T.pubId(p.x.id));
    // No company of theirs to draw: the list that has them (knownView: a member, or someone at a company the member can see).
    const listed = () => [...cx.people.byId.values()].some((c) => mine.has(personKey(c.name)) && (!!c.member || (!!c.companyId && cx.f.me.visible(c.companyId))));
    return { ...none, n: opened.length, people, cos, show: people.length || cos.length ? "map" : listed() ? "people" : null };
  } catch {
    return none;
  }
}
