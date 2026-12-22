/**
 * The "Claim your {company} seat" pilot (owner, Dec 17, 2026): Merlin emails fractionals who hold a
 * seat on Merlin's record, are not members, and whose own address the starter set found (lib/starter,
 * State.starterSeats). The email is lib/claimMail.ts claimSeatEmail.
 *
 * How it goes, each rule enforced here and checked by scripts/test-claim-mail.mts:
 *  - An admin picks how many (CLAIM_DEFAULT_N, up to what is left of CLAIM_DAILY_MAX today, UTC) and
 *    reads every email first (claimPreview). Nothing is sent until the admin taps Send, and only the
 *    people that preview showed are sent (claimSend takes the preview's keys). The email sent is
 *    built by the same function from the record as it is when it is sent: word for word the one previewed, unless a
 *    count in its headline has moved since (claimHooks: every number is worked out at the moment it goes).
 *  - Never: a member (by address, a seat a member holds or waits to claim, a member who keeps out of
 *    view by name), California, outside the United States, opted out (Remove my name, the own-sites
 *    job's removal, "Don't email me again" from any Merlin email), a role mailbox, an address at a
 *    client company's domain (lib/starter/types.ts practiceVerdict), anyone this pilot emailed before
 *    (one email per person; within CLAIM_QUIET_DAYS it reads so), anyone a member invited in the last
 *    CLAIM_QUIET_DAYS, an address at Merlin's weekly email cap (lib/growCore.ts), a seat with no claim
 *    link (no seed key) or no public name.
 *  - Tracking, first-party only: when it was sent, when the claim link was first opened in a browser
 *    (the claim page reports it, noteClaimOpen), and whether the seat was claimed or they joined.
 *    No pixel, nothing from a third party. The admin sees counts only.
 *  - Nothing here writes a member invite (State.grow.invites): the pilot never counts as a member's
 *    invite. It reads the never-email list and the weekly cap, takes a place under the cap, and a
 *    stop adds the address to the never-email list.
 *
 * Logs carry counts only: never a name, an email or a company.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { neverWhy } from "./clay/rules";
import { claimToken } from "./claimToken";
import { CLAIM_DAILY_MAX, CLAIM_DEFAULT_N, CLAIM_MIN, CLAIM_QUIET_DAYS, claimSeatEmail, emptyClaimPilot, promiseWords, type ClaimHook, type ClaimPromise, type ClaimPilotState } from "./claimMail";
import { sendEmailResult, type SendOutcome, type SendOpts } from "./email";
import { mailKey } from "./grow";
import { capGive, capRoom, capTake, emptyGrow, fnWords } from "./growCore";
import { hiddenMember, isTest } from "./paths/links";
import { nameKey } from "./personName";
import { seatRank } from "./starter/store";
import { STARTER_BY, practiceVerdict, starterPersonId } from "./starter/types";
import { siteKey } from "./tableFields";
import { landingOn } from "./landing";
import { isAdmin, loadSeed, loadState, tableInternals as T, type Seed, type State } from "./table";

const DAY = 86_400_000;
const US = "United States";

/** The one-way hash of an address that lib/grow.ts keeps: the never-email list and the cap read it. */
export const mailKeyOf = (email: string) => mailKey(email);
/** The pilot's key for a person: from their address's one-way hash, never the address. Also the claim link's ?cm=. */
export const pilotKey = (email: string) => createHash("sha256").update(`claim-pilot:${mailKeyOf(email)}`).digest("base64url").slice(0, 16);
const capKey = (mk: string) => `e:${mk}`;

export type ClaimSkip =
  | "member"
  | "California"
  | "outside the United States"
  | "opted out"
  | "role mailbox"
  | "a client's domain"
  | "not an address"
  | "emailed in the last 90 days"
  | "already emailed once"
  | "invited by a member in the last 90 days"
  | "weekly email limit"
  | "no claim link"
  | "no public name"
  | "not in the preview"
  | "daily limit";

/** One person the pilot may email, with what the email says. Server only: never sent to a page whole. */
export interface ClaimCandidate {
  key: string;
  seatId: string;
  email: string;
  name: string;
  company: string;
  /** The company's public id, for its logo (GET /api/logo/<id>). */
  logoId: string;
  title: string | null;
  fn: string | null;
  start: string | null;
  end: string | null;
  current: boolean;
  hook: ClaimHook;
  token: string;
}

type G = ReturnType<typeof T.graph>;

const domainOf = (raw: unknown) => {
  const d = siteKey(raw as string);
  return d && !d.includes("/") ? d : null;
};

/** The pilot's state, made when first written. */
export const pilotOf = (s: State): ClaimPilotState => {
  const p = (s.claimPilot ??= emptyClaimPilot());
  p.sends ??= {};
  p.stopped ??= [];
  return p;
};

/** UTC day of an ISO time. */
const dayOf = (iso: string) => iso.slice(0, 10);
/** Pilot emails reserved or sent today (UTC): a failed one gives its place back. */
export function sentToday(s: State, nowMs: number): number {
  const today = dayOf(new Date(nowMs).toISOString());
  return Object.values(s.claimPilot?.sends ?? {}).filter((x) => !x.failed && dayOf(x.at) === today).length;
}
export const roomToday = (s: State, nowMs: number) => Math.max(0, CLAIM_DAILY_MAX - sentToday(s, nowMs));

/**
 * What leads each email: the strongest true reason to claim, in the owner's order (Dec 22, 2026), from the record now.
 * Worked out once a plan. A count under its minimum (CLAIM_MIN) is never said: the next reason is.
 *  1. demand: companies with an open fractional role in their function at a direct client now (as every count of
 *     companies hiring: never a listing through an intermediary, below the seniority bar or not seen lately), their own
 *     company left out;
 *  2. peers: other members who held a seat at that company, in view, no test account;
 *  3. looked: members who opened the company's page in the last 30 days (State.lockedViews, and companies opened);
 *  4. control: the seat is there, make sure it's right.
 */
function claimCounts(seed: Seed, s: State, g: G, idx: ReturnType<typeof T.memberIndex>, nowMs: number): (seat: { fn: string | null; companyId: string; holder?: string }) => { said: string | null; demand: number; peers: number; looked: number } {
  const tracks = T.tracksOf(seed, s);
  const hiring = new Map<string, Set<string>>();
  const held = new Map<string, Set<string>>();
  const add = (m: Map<string, Set<string>>, k: string, v: string) => void (m.get(k) ?? m.set(k, new Set()).get(k)!).add(v);
  const shows = new Map<string, boolean>();
  const inView = (id: string) => {
    let v = shows.get(id);
    if (v === undefined) shows.set(id, (v = idx.byId.has(id) && !s.closures?.[id] && !hiddenMember(s, id) && !isTest(seed, s, id)));
    return v;
  };
  for (const e of g.engagements.values()) {
    const t = tracks.get(e.id);
    if (T.hiringRole(g, e, s, tracks) && !T.offBarRole(e, s, tracks, true) && !(t && T.isUnseen(t))) {
      const fn = T.fnOf(e, s);
      if (fn) add(hiring, fn, e.companyId);
      continue;
    }
    const who = T.seatHolder(s, idx, e.id, T.valueOf(e, s, "operator"));
    if (who && inView(who.id)) add(held, e.companyId, who.id);
  }
  const from = new Date(nowMs - 30 * DAY).toISOString();
  const looked = new Map<string, Set<string>>();
  const counts = (id: string) => !isTest(seed, s, id) && !s.closures?.[id] && !isAdminId(idx, id);
  for (const v of s.lockedViews ?? []) if (v.day >= from.slice(0, 10) && counts(v.memberId)) add(looked, v.companyId, v.memberId);
  for (const l of s.ledger) if (l.reason === "unlock" && l.at >= from && l.ref.endsWith(".identity") && counts(l.memberId)) add(looked, l.ref.slice(0, -".identity".length), l.memberId);
  // `holder`: the member who holds the seat now, never one of the others who held seats there.
  return ({ fn, companyId, holder }) => {
    const said = fnWords(fn);
    const cos = said && fn ? hiring.get(fn) : undefined;
    return { said: said || null, demand: cos ? cos.size - (cos.has(companyId) ? 1 : 0) : 0, peers: (held.get(companyId)?.size ?? 0) - (holder && held.get(companyId)?.has(holder) ? 1 : 0), looked: looked.get(companyId)?.size ?? 0 };
  };
}
/** The first of the counts that reaches its minimum. */
function claimHooks(...a: Parameters<typeof claimCounts>): (seat: { fn: string | null; companyId: string }) => ClaimHook {
  const of = claimCounts(...a);
  return (seat) => {
    const { said, demand, peers, looked: n } = of(seat);
    if (said && demand >= CLAIM_MIN.demand) return { k: "demand", n: demand, fn: said };
    if (peers >= CLAIM_MIN.peers) return { k: "peers", n: peers };
    if (n >= CLAIM_MIN.looked) return { k: "looked", n };
    return { k: "control" };
  };
}
const isAdminId = (idx: ReturnType<typeof T.memberIndex>, id: string) => {
  const m = idx.byId.get(id);
  return !!m && isAdmin(m);
};

/**
 * Everyone the pilot may email now, best first (a seat that's going first, then the most recent),
 * and how many were left out, by reason. Reads only.
 */
export function claimPlan(seed: Seed, s: State, nowMs: number): { list: ClaimCandidate[]; skipped: Partial<Record<ClaimSkip, number>> } {
  const g: G = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const keys = T.seedHolderKeys(seed);
  const priv = T.privateMemberKeys(seed, s);
  const memberMail = new Set<string>();
  for (const m of idx.byId.values()) if (m.email) memberMail.add(mailKeyOf(m.email));
  const pendingSeats = new Set((s.names?.claims ?? []).filter((c) => c.status === "pending").map((c) => c.engagementId));
  const noMail = new Set([...(s.grow?.noMail ?? []), ...(s.claimPilot?.stopped ?? [])]);
  const cap = s.grow ?? emptyGrow();
  const onFile = new Set<string>();
  for (const c of g.companies.values()) {
    const d = domainOf(T.live(c, s, "website"));
    if (d) onFile.add(d);
  }
  // Seats by the seed's person key, for one person's other seats.
  const seatsOfKey = new Map<string, string[]>();
  for (const [id, k] of keys) {
    const l = seatsOfKey.get(k);
    if (l) l.push(id);
    else seatsOfKey.set(k, [id]);
  }
  const byCompany = new Map<string, (G["contacts"] extends Map<string, infer V> ? V : never)[]>();
  for (const p of g.contacts.values()) {
    const l = byCompany.get(p.companyId);
    if (l) l.push(p);
    else byCompany.set(p.companyId, [p]);
  }

  // One person per address: the starter set's fractional emails on file now.
  const people = new Map<string, { email: string; seats: Set<string>; pks: Set<string> }>();
  for (const seatId of s.starterSeats ?? []) {
    const v = s.values[`${starterPersonId(seatId)}.email`];
    if (!v || v.status !== "live" || v.by !== STARTER_BY || !g.engagements.has(seatId)) continue;
    const email = String(v.value ?? "").trim().toLowerCase();
    if (!email) continue;
    const p = people.get(email) ?? { email, seats: new Set<string>(), pks: new Set<string>() };
    p.seats.add(seatId);
    const k = keys.get(seatId);
    if (k) {
      p.pks.add(k);
      for (const id of seatsOfKey.get(k) ?? []) if (g.engagements.has(id)) p.seats.add(id);
    }
    people.set(email, p);
  }

  const hookOf = claimHooks(seed, s, g, idx, nowMs);
  const skipped: Partial<Record<ClaimSkip, number>> = {};
  const skip = (why: ClaimSkip) => {
    skipped[why] = (skipped[why] ?? 0) + 1;
  };
  const rows: (ClaimCandidate & { rank: number })[] = [];
  for (const p of people.values()) {
    const mk = mailKeyOf(p.email);
    const key = pilotKey(p.email);
    if (memberMail.has(mk)) {
      skip("member");
      continue;
    }
    // Their seats with a public name, and whether a member holds or waits to claim any of them.
    let member = false;
    const named: { seatId: string; companyId: string; name: string; rank: number; start: string | null }[] = [];
    for (const seatId of p.seats) {
      const e = g.engagements.get(seatId)!;
      const ov = T.valueOf(e, s, "operator");
      if ((ov && ov.status === "live" && ov.memberId) || T.seatHolder(s, idx, e.id, ov) || pendingSeats.has(e.id)) member = true;
      if (!ov || ov.status !== "live" || !ov.pub) continue;
      const name = ov.value.trim();
      if (!name || name.split(/\s+/).length < 2) continue;
      named.push({ seatId, companyId: e.companyId, name, rank: seatRank(e, s, nowMs), start: T.live(e, s, "start") });
    }
    if (member || named.some((x) => priv.has(nameKey(x.name)))) {
      skip("member");
      continue;
    }
    if (!named.length) {
      skip("no public name");
      continue;
    }
    named.sort((a, b) => b.rank - a.rank || String(b.start ?? "").localeCompare(String(a.start ?? "")) || a.seatId.localeCompare(b.seatId));
    const pick = named[0];
    const name = pick.name;
    // Their place: every seat's company, and any record by their name there. California, abroad or opted out keeps them out.
    let never: ReturnType<typeof neverWhy> = null;
    for (const x of named) {
      const geo = T.geoOf(g.companies.get(x.companyId), s);
      const opted = T.leaderOff(s, x.companyId, x.name);
      const places: { location: string | null; california: boolean | null }[] = [{ location: null, california: null }];
      for (const c of byCompany.get(x.companyId) ?? []) {
        const nv = T.valueOf(c, s, "name");
        if (c.own || !nv || nv.status !== "live" || nameKey(nv.value) !== nameKey(x.name)) continue;
        const ca = c.seedFields.california;
        places.push({ location: T.live(c, s, "location") ?? c.seedFields.location ?? c.seedFields.person_location ?? null, california: ca === "true" ? true : ca === "false" ? false : null });
      }
      for (const pl of places) {
        const w = neverWhy({ ...pl, companyCountry: geo.country ?? null, companyRegion: geo.region ?? null, optedOut: opted });
        if (w === "opted_out" || (w && !never)) never = w;
      }
      if (never === "opted_out") break;
    }
    const removed = [...p.pks].some((k) => {
      const own = s.ownSitesJob?.people[k];
      return !!own && (own.s === "removed" || own.s === "undone");
    });
    if (never === "opted_out" || removed || noMail.has(mk)) {
      skip("opted out");
      continue;
    }
    if (never === "california") {
      skip("California");
      continue;
    }
    if (never === "abroad") {
      skip("outside the United States");
      continue;
    }
    // Their own address, never a role mailbox or a client company's.
    const clients = new Set<string>();
    for (const x of named) {
      const d = domainOf(T.live(g.companies.get(x.companyId), s, "website"));
      if (d) clients.add(d);
    }
    for (const id of p.seats) {
      const d = domainOf(T.live(g.companies.get(g.engagements.get(id)!.companyId), s, "website"));
      if (d) clients.add(d);
    }
    const firms = new Set<string>();
    for (const k of p.pks)
      for (const raw of [seed.ownSites?.[k]?.site, s.ownSitesJob?.people[k]?.site, s.ownEmails?.[k]?.site]) {
        const d = domainOf(raw);
        if (d) firms.add(d);
      }
    const verdict = practiceVerdict(p.email, { clients, onFile: (d) => onFile.has(d), firms });
    if (verdict === "role mailbox") {
      skip("role mailbox");
      continue;
    }
    if (verdict === "client") {
      skip("a client's domain");
      continue;
    }
    if (verdict === "not an address") {
      skip("not an address");
      continue;
    }
    // One pilot email per person, ever, in this phase.
    const before = s.claimPilot?.sends[key];
    if (before && !before.failed) {
      skip(nowMs - Date.parse(before.sent ?? before.at) < CLAIM_QUIET_DAYS * DAY ? "emailed in the last 90 days" : "already emailed once");
      continue;
    }
    // A member's invite in the last 90 days (by address, or naming one of their seats).
    const invited = (s.grow?.invites ?? []).some((x) => !x.failed && !x.self && (x.to === mk || (x.seats ?? []).some((id) => p.seats.has(id))) && nowMs - Date.parse(x.sent ?? x.at) < CLAIM_QUIET_DAYS * DAY);
    if (invited) {
      skip("invited by a member in the last 90 days");
      continue;
    }
    if (capRoom(cap, capKey(mk), nowMs) <= 0) {
      skip("weekly email limit");
      continue;
    }
    const token = claimToken(pick.seatId);
    if (!token) {
      skip("no claim link");
      continue;
    }
    const e = g.engagements.get(pick.seatId)!;
    const c = g.companies.get(e.companyId);
    const company = T.live(c, s, "name") ?? c?.name ?? "";
    if (!company.trim()) {
      skip("no public name");
      continue;
    }
    const st = T.live(e, s, "status");
    rows.push({
      key,
      seatId: pick.seatId,
      email: p.email,
      name,
      company,
      logoId: T.pubId(e.companyId),
      title: T.live(e, s, "role"),
      fn: T.fnOf(e, s) ?? null,
      start: T.live(e, s, "start"),
      end: T.live(e, s, "end"),
      current: pick.rank === 2 && !/^(Ended|Closed)$/.test(st ?? ""),
      hook: hookOf({ fn: T.fnOf(e, s) ?? null, companyId: e.companyId }),
      token,
      rank: pick.rank,
    });
  }
  rows.sort((a, b) => b.rank - a.rank || String(b.start ?? "").localeCompare(String(a.start ?? "")) || a.key.localeCompare(b.key));
  return { list: rows.map(({ rank: _r, ...x }) => x), skipped }; // eslint-disable-line @typescript-eslint/no-unused-vars
}

/** Where a person's email links: their claim link with the pilot's key, and the stop link. */
export function linksOf(c: Pick<ClaimCandidate, "token" | "key">, base: string) {
  const b = base.replace(/\/+$/, "");
  return { link: `${b}/claim/${c.token}?cm=${encodeURIComponent(c.key)}`, stopUrl: `${b}/api/claim-mail/stop?i=${encodeURIComponent(c.key)}` };
}
/** The email for one person, exactly as it is previewed and sent. */
export function mailOf(c: ClaimCandidate, base: string) {
  return claimSeatEmail({ name: c.name, company: c.company, title: c.title, fn: c.fn, start: c.start, end: c.end, current: c.current, hook: c.hook, logo: `${base.replace(/\/+$/, "")}/api/logo/${encodeURIComponent(c.logoId)}?mail=1`, ...linksOf(c, base) });
}

/** One email in the admin's preview: the key (to send it), the subject and the body, text and HTML. No address. */
export interface ClaimPreviewItem {
  key: string;
  subject: string;
  text: string;
  html: string;
}
export interface ClaimPreview {
  items: ClaimPreviewItem[];
  /** Everyone eligible now, before the count picked. */
  eligible: number;
  /** Left today (UTC), of CLAIM_DAILY_MAX. */
  room: number;
  skipped: Partial<Record<ClaimSkip, number>>;
}

/** Whole numbers 1..max, else the default. */
export function pickN(raw: unknown, max: number): number {
  const n = typeof raw === "number" ? raw : Number.parseInt(String(raw ?? ""), 10);
  const v = Number.isInteger(n) && n > 0 ? n : CLAIM_DEFAULT_N;
  return Math.max(0, Math.min(v, max, CLAIM_DAILY_MAX));
}

/** The admin's preview of the next N emails. Reads only: nothing is sent or kept. */
export async function claimPreview(n: unknown, base: string, nowMs = Date.now()): Promise<ClaimPreview> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const { list, skipped } = claimPlan(seed, s, nowMs);
  const room = roomToday(s, nowMs);
  const items = list.slice(0, pickN(n, room)).map((c) => {
    const m = mailOf(c, base);
    return { key: c.key, subject: m.subject, text: m.text, html: m.html };
  });
  return { items, eligible: list.length, room, skipped };
}

export interface ClaimSendResult {
  sent: number;
  failed: number;
  skipped: Partial<Record<ClaimSkip | "email is off" | "blocked", number>>;
}

/**
 * Send the emails the admin previewed (`keys`), after the admin's tap. Each is checked again at the
 * moment it is sent (every rule, today's room, the weekly cap) and reserved before it goes, so a
 * second tap sends nobody twice. A send that fails gives its places back and never counts as emailed.
 */
export async function claimSend(keys: unknown, base: string, o: { nowMs?: number; send?: (to: string, subject: string, text: string, html: string, opts: SendOpts) => Promise<SendOutcome> } = {}): Promise<ClaimSendResult> {
  const nowMs = o.nowMs ?? Date.now();
  const send = o.send ?? sendEmailResult;
  const want = [...new Set(Array.isArray(keys) ? keys.filter((k): k is string => typeof k === "string" && /^[A-Za-z0-9_-]{16}$/.test(k)) : [])].slice(0, CLAIM_DAILY_MAX);
  const out: ClaimSendResult = { sent: 0, failed: 0, skipped: {} };
  const skip = (why: keyof ClaimSendResult["skipped"], n = 1) => {
    if (n > 0) out.skipped[why] = (out.skipped[why] ?? 0) + n;
  };
  if (!want.length) return out;
  const at = new Date(nowMs).toISOString();
  // Check and reserve, in one write: what the plan says now, today's room, the weekly cap.
  const go = await T.mutate((s, seed) => {
    const { list } = claimPlan(seed, s, nowMs);
    const byKey = new Map(list.map((c) => [c.key, c]));
    const p = pilotOf(s);
    const g = (s.grow ??= emptyGrow());
    g.cap ??= {};
    let room = roomToday(s, nowMs);
    const picked: ClaimCandidate[] = [];
    const left: Record<string, number> = {};
    for (const k of want) {
      const c = byKey.get(k);
      if (!c) {
        const before = s.claimPilot?.sends[k];
        const why: ClaimSkip = before && !before.failed ? "emailed in the last 90 days" : "not in the preview";
        left[why] = (left[why] ?? 0) + 1;
        continue;
      }
      if (room <= 0) {
        left["daily limit"] = (left["daily limit"] ?? 0) + 1;
        continue;
      }
      const mk = mailKeyOf(c.email);
      if (!capTake(g, capKey(mk), nowMs)) {
        left["weekly email limit"] = (left["weekly email limit"] ?? 0) + 1;
        continue;
      }
      p.sends[k] = { to: mk, seat: c.seatId, hook: c.hook.k, at };
      room--;
      picked.push(c);
    }
    return { picked, left };
  });
  for (const [why, n] of Object.entries(go.left)) skip(why as ClaimSkip, n);
  const results: { key: string; ok: boolean; mk: string }[] = [];
  for (const c of go.picked) {
    const m = mailOf(c, base);
    const r = await send(c.email, m.subject, m.text, m.html, { fromName: m.fromName, unsubscribeUrl: linksOf(c, base).stopUrl }).catch((): SendOutcome => ({ ok: false, outcome: "error" }));
    results.push({ key: c.key, ok: r.ok, mk: mailKeyOf(c.email) });
    if (r.ok) out.sent++;
    else if (r.outcome === "off") skip("email is off");
    else if (r.outcome === "blocked") skip("blocked");
    else out.failed++;
  }
  if (results.length)
    await T.mutate((s) => {
      const p = pilotOf(s);
      const g = (s.grow ??= emptyGrow());
      const done = new Date().toISOString();
      for (const r of results) {
        const x = p.sends[r.key];
        if (!x) continue;
        if (r.ok) x.sent = done;
        else {
          x.failed = done;
          capGive(g, capKey(r.mk), x.at);
        }
      }
    });
  console.log(`claim-pilot send asked=${want.length} sent=${out.sent} failed=${out.failed} skipped=${Object.values(out.skipped).reduce((a, n) => a + (n ?? 0), 0)}`);
  return out;
}

/* ---------- tracking: opened and claimed, first-party ---------- */

/** The claim page was opened in a browser from a pilot email (?cm=<key>): the first time is kept. The key must name this link's seat. */
export async function noteClaimOpen(token: unknown, key: unknown, nowMs = Date.now()): Promise<boolean> {
  if (typeof token !== "string" || typeof key !== "string" || !/^[A-Za-z0-9_-]{16}$/.test(key)) return false;
  const s0 = await loadState();
  const x0 = s0.claimPilot?.sends[key];
  if (!x0 || !x0.sent || x0.opened) return false;
  const want = Buffer.from(claimToken(x0.seat));
  const got = Buffer.from(token);
  if (!want.length || want.length !== got.length || !timingSafeEqual(want, got)) return false;
  return T.mutate((s) => {
    const x = s.claimPilot?.sends[key];
    if (!x || x.opened) return false;
    x.opened = new Date(nowMs).toISOString();
    return true;
  });
}

/** Whether a pilot email's seat is claimed now, or its person joined (an account at the address). */
function claimedNow(s: State, seed: Seed, idx: ReturnType<typeof T.memberIndex>, memberMail: Set<string>, x: { to: string; seat: string }): boolean {
  if (memberMail.has(x.to)) return true;
  if ((s.names?.claims ?? []).some((c) => c.engagementId === x.seat && c.status !== "declined")) return true;
  const g = T.graph(seed, s);
  const e = g.engagements.get(x.seat);
  if (!e) return false;
  const ov = T.valueOf(e, s, "operator");
  return !!(ov && ov.status === "live" && ov.memberId) || !!T.seatHolder(s, idx, e.id, ov);
}

export interface ClaimPilotStatus {
  sent: number;
  opened: number;
  claimed: number;
  stopped: number;
  failed: number;
  today: number;
  room: number;
  max: number;
}

/** The admin card's counts. Never a name, an email or a company. */
export async function claimPilotStatus(nowMs = Date.now()): Promise<ClaimPilotStatus> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const idx = T.memberIndex(seed, s);
  const memberMail = new Set<string>();
  for (const m of idx.byId.values()) if (m.email) memberMail.add(mailKeyOf(m.email));
  const sends = Object.values(s.claimPilot?.sends ?? {});
  const sent = sends.filter((x) => x.sent && !x.failed);
  const stopped = new Set(s.claimPilot?.stopped ?? []);
  return {
    sent: sent.length,
    opened: sent.filter((x) => x.opened).length,
    claimed: sent.filter((x) => x.claimedAt || claimedNow(s, seed, idx, memberMail, x)).length,
    stopped: sent.filter((x) => stopped.has(x.to)).length,
    failed: sends.filter((x) => x.failed).length,
    today: sentToday(s, nowMs),
    room: roomToday(s, nowMs),
    max: CLAIM_DAILY_MAX,
  };
}

/** The claim link's token names this seat. */
const tokenIs = (token: string, seat: string) => {
  const want = Buffer.from(claimToken(seat));
  const got = Buffer.from(token);
  return !!want.length && want.length === got.length && timingSafeEqual(want, got);
};
let counted: { s: State; at: number; of: ReturnType<typeof claimCounts> } | null = null;
/**
 * What the claim page says to someone who came from the pilot's email (its ?cm= and the link's own token): the email's fact,
 * counted now, and where it leads once the seat is theirs. Null without that email on file, or with RN_LANDING off. Counts
 * only, never which companies or who. `company`: the seat's company as the page may name it (null: locked).
 */
export async function claimPromise(token: unknown, cm: unknown, company: string | null, nowMs = Date.now()): Promise<ClaimPromise | null> {
  if (!landingOn() || typeof token !== "string" || typeof cm !== "string" || !/^[A-Za-z0-9_-]{16}$/.test(cm)) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const x = s.claimPilot?.sends[cm];
  if (!x || x.failed || !tokenIs(token, x.seat)) return null;
  const g = T.graph(seed, s);
  const e = g.engagements.get(x.seat);
  if (!e) return null;
  // One count of the record for a burst of visits: the same state, a minute at most.
  if (counted?.s !== s || nowMs - counted.at > 60_000 || nowMs < counted.at) counted = { s, at: nowMs, of: claimCounts(seed, s, g, T.memberIndex(seed, s), nowMs) };
  const fn = T.fnOf(e, s);
  const n = counted.of({ fn, companyId: e.companyId, holder: T.seatHolder(s, T.memberIndex(seed, s), e.id, T.valueOf(e, s, "operator"))?.id });
  // An email sent before the hook was kept: the fact that would lead now, by the email's own order.
  const k = x.hook ?? (n.said && n.demand >= CLAIM_MIN.demand ? "demand" : n.peers >= CLAIM_MIN.peers ? "peers" : n.looked >= CLAIM_MIN.looked ? "looked" : "control");
  const w = promiseWords(k, k === "control" ? 0 : n[k], { company, fn: n.said });
  const to =
    w.k === "demand" && fn
      ? { button: "See the roles", go: `/?${new URLSearchParams({ v: "hiring", t: "seats", f: `fn:${fn}`, af: "1", welcome: "1" })}` }
      : w.k === "peers"
        ? { button: "See who they are", go: `/?${new URLSearchParams({ c: T.pubId(e.companyId), welcome: "1" })}#people` }
        : { button: "Open your seat", go: `/?p=seats&seat=${T.pubId(e.id)}&welcome=1` };
  return { ...w, ...to };
}

/* ---------- "Don't email me again" ---------- */

/** The pilot email a stop link names is on file. Changes nothing. */
export async function claimStopKnown(key: unknown): Promise<boolean> {
  if (typeof key !== "string") return false;
  const s = await loadState();
  return !!s.claimPilot?.sends[key];
}

/** "Don't email me again" from a pilot email: the address goes on Merlin's never-email list (a one-way hash). */
export async function claimStop(key: unknown): Promise<boolean> {
  if (typeof key !== "string" || !/^[A-Za-z0-9_-]{16}$/.test(key)) return false;
  return T.mutate((s) => {
    const x = s.claimPilot?.sends[key];
    if (!x) return false;
    const p = pilotOf(s);
    if (!p.stopped.includes(x.to)) p.stopped.push(x.to);
    const g = (s.grow ??= emptyGrow());
    g.noMail ??= [];
    if (!g.noMail.includes(x.to)) g.noMail.push(x.to);
    return true;
  });
}
