/**
 * What the Talk form on a public page makes: a lead (RN_PROOF_LEADS; owner, Dec 29, 2026). It is stored before anything else is told
 * or worked out, is on the disk before the reader is thanked, and is never hidden, held back or behind a plan. Its company's deal goes
 * to Replied by itself, never backwards, with the reason on the deal and an Undo that stays.
 *
 * What stops spam asks nothing of a person: a field nobody sees, a signed mark of when the page was made, and limits by address (the
 * route) and by day. Whatever is only doubtful, or past a limit, is a lead all the same: kept and shown, and told with the others
 * waiting (lib/visitors/tell.ts), so a flood never costs the member a real one. The list has an end (PROOF_LIMITS): past it a new message
 * is refused to its sender's face, doubtful ones long before the rest, and the member and the admin see how many. Nobody gets more than a few
 * of the last places, so the next person still does. None that is kept is dropped.
 *
 * A lead opens no company on Free (in the trial it is one of the day's opens). There the company's record stays locked: the lead shows what its sender gave and what their own website
 * says of itself, and nothing Merlin has on file.
 */
import { createHash, randomBytes } from "node:crypto";
import { namedToday, tallyNamed } from "../cases/named";
import { nameFromHost } from "../companyDirectory";
import { caseParts } from "../evidence/store";
import { EvidenceProblem } from "../evidence/types";
import * as P from "../pipeline";
import { pushInbox } from "../inbox";
import { NO } from "../moneyWords";
import { siteName } from "../proposals/addCompany";
import { domainOf } from "../proposals/p3/brand";
import { isFreeMail } from "../starter/types";
import { readsOf } from "../visitors/proofVisits";
import { tellLead, tellWaiting } from "../visitors/tell";
import { loadSeed, loadState, tableInternals as T, type Seed, type State } from "../table";
import { coFold } from "../rnlink/model";
import { bookFor, bookIn } from "./core";
import { VISIT, recordsOn } from "./seen";
import { stampAge } from "./stamp";
import { findAt, titleOf } from "./store";
import type { Had } from "./html";
import { PROOF_LIMITS as L, type ProofBook, type StoredLead } from "./types";

const iso = (ms: number) => new Date(ms).toISOString();
const line = (x: unknown, n: number) => [...String(x ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim()].slice(0, n).join("");
const MAIL = /^[^\s@<>,;:"'()\\]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i;
const DAY = 86_400_000;
/** Nobody opens a form, types a name and an address and sends it faster. */
const TOO_FAST = 2500;
/** A page left open longer is nothing odd; one older than this was kept by a program. */
const TOO_OLD = 7 * DAY;

export interface Sent {
  name?: unknown;
  email?: unknown;
  note?: unknown;
  web?: unknown;
  t?: unknown;
  /** The visit it was sent in (./seen.ts). */
  v?: unknown;
}
/** "sent": thanked. "gone": no such page. Else the form again, with what is wrong; "full": the member's list is. */
/** `many`: asked once, for a message that will be kept: this address sent a lot already. `crowd`: asked for one of the last places: its network took its share of them. */
export type Took = { is: "sent"; lead?: string; member?: string } | { is: "gone" } | { is: "again"; had: Had } | { is: "full"; had: Had };

export async function takeLead(member: unknown, c: unknown, x: Sent, nowMs = Date.now(), many: () => boolean = () => false, crowd: () => boolean = () => false): Promise<Took> {
  const [seed0, s0] = await Promise.all([loadSeed(), loadState()]);
  const f = findAt(seed0, s0, member, c, nowMs);
  return f ? keep(s0, { m: f.m, caseId: f.p?.caseId ?? null }, x, nowMs, many, crowd) : { is: "gone" };
}
/** The same from a private link's page (lib/caseShare/store.ts takeTalk found it): `linkId`, and the company the member typed for whom they made it for. */
export interface FromLink {
  m: { id: string; name: string };
  caseId: string | null;
  linkId?: string;
  company?: string;
}
export async function keep(s0: State, f: FromLink, x: Sent, nowMs: number, many: () => boolean, crowd: () => boolean): Promise<Took> {
  const had: Had = { name: line(x.name, 80), email: line(x.email, 160), note: line(x.note, 300) };
  // Only a program fills in what nobody sees. It hears what a person would.
  if (line(x.web, 10)) return { is: "sent" };
  if (!had.name) return { is: "again", had: { ...had, bad: "Type your name." } };
  if (!MAIL.test(had.email!)) return { is: "again", had: { ...had, bad: "Type your email like you@company.com." } };
  const age = stampAge(x.t, nowMs);
  const doubt = age === null || (age !== "old" && (age < TOO_FAST || age > TOO_OLD)) || (had.note!.match(/https?:|www\./gi)?.length ?? 0) > 1;
  const past = doubt || many();
  const email = had.email!.toLowerCase();
  const id = `pl_${randomBytes(9).toString("base64url")}`;
  const caseId = f.caseId;
  const reads = recordsOn() && typeof x.v === "string" && VISIT.test(x.v) ? readsOf(x.v, f.m.id, (k) => titleOf(s0, f.m.id, k) || "Case study") : [];
  const got = await T.mutate(
    (s) => {
      // Someone with a private link and no public page has no book yet.
      const b = f.linkId ? bookFor(s, f.m.id) : bookIn(s, f.m.id);
      if (!b) return "gone" as const;
      const all = (b.leads ??= []);
      const today = all.filter((l) => nowMs - Date.parse(l.at) < DAY);
      // The same words sent twice (a double tap, the page loaded again) are one lead.
      if (today.some((l) => l.email === email && (l.note ?? "") === had.note)) return "twice" as const;
      // Doubtful ones never use up the day of the people who are not.
      const over = !past && today.filter((l) => !l.doubt).length >= L.leadsDay;
      const host = domainOf(email.split("@")[1]);
      // A link was made for someone: with a private address, their company is the one the member typed.
      const typed = f.company ? domainOf(f.company) : null;
      const site = host && !isFreeMail(host) ? host : typed;
      const named = f.company && !typed ? f.company : "";
      // Refused in words, so the sender knows. Nobody is thanked for a message that is not kept.
      const share = () => {
        const last = all.slice(0, L.leads - L.leadsDoubt);
        return last.filter((l) => l.email === email).length >= L.lastEmail || (!!site && last.filter((l) => l.company?.website === site).length >= L.lastSite) || crowd();
      };
      if (all.length >= L.leads || (all.length >= L.leadsDoubt && (past || share()))) {
        b.full = { n: (b.full?.n ?? 0) + 1, at: iso(nowMs) };
        pushInbox(s, f.m.id, [{ id: `leads-full:${iso(nowMs).slice(0, 10)}`, at: iso(nowMs), kind: "looking", line: "Your lead list is full", href: "/?p=evidence", alert: "looking" }]);
        return "full" as const;
      }
      all.unshift({ id, at: iso(nowMs), name: had.name!, email, title: null, company: site ? { id: null, name: nameFromHost(site), website: site } : named ? { id: null, name: named, website: "" } : null, note: had.note || null, reads, caseId, ...(f.linkId ? { linkId: f.linkId } : {}), ...(past ? { doubt: true as const } : {}), ...(over ? { over: true as const } : {}) });
      for (const l of all.slice(L.leadsWhole)) slim(l);
      // Its link says they asked to talk, as a tap on Talk did.
      const from = f.linkId ? s.caseShare?.[f.m.id]?.find((l) => l.id === f.linkId) : undefined;
      if (from) from.asks = [...(from.asks ?? []), { at: iso(nowMs), r: 0 }].slice(-20);
      return "new" as const;
    },
    { durable: true },
  );
  if (got === "gone") return { is: "gone" };
  if (got === "full") return { is: "full", had: { ...had, bad: `${f.m.name.split(/\s+/)[0]}’s inbox is full. Try again later.` } };
  return got === "new" ? { is: "sent", lead: id, member: f.m.id } : { is: "sent" };
}

/** An old lead the member answered: who wrote, what they said and read, their company and its deal stay. The deal as it was before goes. */
function slim(l: StoredLead): void {
  if (!l.done || !l.settled) return;
  delete l.undo;
  delete l.told;
}

/** The company on file at this website, else added with the name its own site gives. Null: neither, or a made-up account's, whose names go on no list others see. */
function companyAt(seed: Seed, s: State, memberId: string, site: string, name: string, add: boolean, nowMs: number): string | null {
  const find = () => T.sitesAndNames(seed, s).host.get(site) ?? null;
  const had = find();
  if (had || !add || !T.namesForReal(seed.members, s, memberId)) return had;
  const was = s.companies.length;
  const { n } = T.nameCompanies(seed, s, memberId, [{ name, site }], nowMs, namedToday(s, memberId, nowMs));
  tallyNamed(s, memberId, n, nowMs);
  return s.companies.length > was ? s.companies[s.companies.length - 1].id : null;
}
/** Merlin's own title for them, when it shows them at that company to members. */
function titleAt(seed: Seed, s: State, companyId: string, name: string): string | null {
  const key = name.trim().toLowerCase();
  const hits = [...T.graph(seed, s).contacts.values()].filter((p) => p.companyId === companyId && T.live(p, s, "name")?.trim().toLowerCase() === key);
  return hits.length === 1 ? (T.live(hits[0], s, "title") ?? null) : null;
}
function moveDeal(s: State, memberId: string, l: StoredLead, companyId: string, nowMs: number): void {
  const log = ((s.pipeline ??= {})[memberId] ??= P.emptyPipeline());
  const open = log.entries.find((e) => e.companyId === companyId && P.isOpen(e.stage)) ?? log.entries.find((e) => e.companyId === companyId && e.stage === "quiet");
  const was = open ? P.beforeTap(open) : null;
  const kept = open?.markUndo;
  const nameless = !open?.to.name && !open?.to.memberId;
  const r = P.pageLead(log, { id: `pe_${randomBytes(9).toString("base64url")}`, companyId, name: l.name, role: l.title, nowMs });
  if (!r.entry) return;
  l.entry = r.entry.id;
  delete l.undone;
  if (r.created) l.undo = { from: null };
  else if (r.moved && was) {
    // The deal keeps the member's own last tap to undo; the lead keeps its own.
    P.keepUndo(r.entry, was, nowMs);
    l.undo = { from: r.from, prev: r.entry.markUndo?.prev ?? undefined, post: r.entry.markUndo?.post };
    if (kept) r.entry.markUndo = kept;
    else delete r.entry.markUndo;
  }
  r.entry.page = nameless || r.entry.page?.named ? { named: true } : {};
}
/** A member's own company, or their own address: they are trying the form. It is a lead, and no deal. */
const ownMail = (s: State, seed: Seed, memberId: string, l: StoredLead): boolean => {
  const mine = [T.memberIndex(seed, s).byId.get(memberId)?.email, s.profiles[memberId]?.caseEmail].map((x) => x?.toLowerCase() ?? "");
  return mine.includes(l.email) || (!!l.company && (l.company.website === bookIn(s, memberId)?.company?.site || mine.some((x) => x.endsWith(`@${l.company!.website}`))));
};

/** The company's record is locked for this member (Free): nothing on it may be told. */
function shutTo(seed: Seed, s: State, memberId: string): (companyId: string) => boolean {
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const me = idx.byId.get(memberId) ?? null;
  const tracks = T.tracksOf(seed, s);
  const kept = new Map<string, boolean>();
  return (id) => (kept.has(id) ? kept.get(id)! : (kept.set(id, !me || T.identityHidden(g, s, idx, tracks, me, id)), kept.get(id)!));
}

/** The link was made for someone at a company the member has a deal with: that deal is the one that moves, whatever address they wrote from. */
async function toTheirDeal(memberId: string, leadId: string, nowMs: number): Promise<boolean> {
  return T.mutate((s, seed) => {
    const l = bookIn(s, memberId)?.leads?.find((x) => x.id === leadId);
    const typed = s.caseShare?.[memberId]?.find((x) => x.id === l?.linkId)?.to.company;
    if (!l || l.settled || l.entry || !typed || ownMail(s, seed, memberId, l)) return false;
    const host = domainOf(typed);
    const g = T.graph(seed, s);
    const at = (host && T.sitesAndNames(seed, s).host.get(host)) || null;
    const deals = (s.pipeline?.[memberId]?.entries ?? []).filter((e) => (P.isOpen(e.stage) || e.stage === "quiet") && (at ? e.companyId === at : coFold(g.companies.get(e.companyId)?.name ?? "") === coFold(typed)));
    const ids = [...new Set(deals.map((e) => e.companyId))];
    if (ids.length !== 1) return false;
    l.settled = true;
    const c = g.companies.get(ids[0]);
    l.company = { id: null, name: c?.name ?? typed, website: (c && T.live(c, s, "website")) || l.company?.website || "" };
    link(seed, s, memberId, l, ids[0], nowMs);
    return true;
  }, { graph: true });
}
/** What Merlin works out once the lead is kept: its company, their title, the deal. Its own site is asked for its name when it is not on file. */
export async function settleLead(memberId: string, leadId: string, nowMs = Date.now()): Promise<void> {
  const s0 = await loadState();
  const l0 = bookIn(s0, memberId)?.leads?.find((l) => l.id === leadId);
  if (!l0 || l0.settled) return;
  if (!l0.company) {
    await T.mutate((s) => void ((l) => l && (l.settled = true))(bookIn(s, memberId)?.leads?.find((x) => x.id === leadId)));
    return tellLead(memberId, leadId);
  }
  if (l0.linkId && (await toTheirDeal(memberId, leadId, nowMs))) return tellLead(memberId, leadId);
  if (!l0.company.website) {
    await T.mutate((s, seed) => {
      const l = bookIn(s, memberId)?.leads?.find((x) => x.id === leadId);
      if (!l || l.settled) return;
      l.settled = true;
      if (!l.company || l.entry || ownMail(s, seed, memberId, l)) return;
      // Only a company Merlin has, and only one of that name. Anything else is the member's to say (nameLead).
      const hit = [...T.graph(seed, s).companies.values()].filter((c) => coFold(c.name) === coFold(l.company!.name));
      if (hit.length === 1) link(seed, s, memberId, l, hit[0].id, nowMs);
    }, { graph: true });
    return tellLead(memberId, leadId);
  }
  await T.warmSiteNames();
  const site = l0.company.website;
  const [seed1, s1] = await Promise.all([loadSeed(), loadState()]);
  const at = T.sitesAndNames(seed1, s1).host.get(site);
  const own = at && !shutTo(seed1, s1, memberId)(at) ? null : (await siteName(site).catch(() => null))?.name ?? null;
  await T.mutate((s, seed) => {
    const l = bookIn(s, memberId)?.leads?.find((x) => x.id === leadId);
    if (!l || l.settled) return;
    l.settled = true;
    if (!l.company || l.entry || l.company.id) return;
    if (own) l.company.name = own;
    if (ownMail(s, seed, memberId, l)) return;
    // A site nobody answers at is no company to add for everyone. The lead has it all the same.
    link(seed, s, memberId, l, companyAt(seed, s, memberId, site, l.company.name, !!own && !l.doubt && !l.over, nowMs), nowMs);
  }, { graph: true });
  // The email, Slack and the bell, with the deal it moved (RN_LOOK_HOME). Once a lead.
  tellLead(memberId, leadId);
}
/** A restart between the thank-you and that: the daily jobs finish it (lib/jobs.ts). */
export async function settleTick(nowMs = Date.now()): Promise<void> {
  const s = await loadState();
  if (Object.values(s.proof?.by ?? {}).some((b) => b.bin?.some((x) => !fresh(x, nowMs)))) await T.mutate((d) => void Object.values(d.proof?.by ?? {}).forEach((b) => setBin(b, (b.bin ?? []).filter((x) => fresh(x, nowMs)))));
  for (const [id, b] of Object.entries(s.proof?.by ?? {})) for (const l of b.leads ?? []) if (!l.settled && nowMs - Date.parse(l.at) > 60_000) await settleLead(id, l.id, nowMs);
  await tellWaiting(nowMs);
}
/** False: today's locked records are used up, and the lead waits without one. */
function link(seed: Seed, s: State, memberId: string, l: StoredLead, companyId: string | null, nowMs: number): boolean {
  if (!companyId || !l.company) return true;
  const g = T.graph(seed, s);
  const c = g.companies.get(companyId);
  if (shutTo(seed, s, memberId)(companyId)) T.trialLead(s, memberId, companyId, nowMs);
  if (shutTo(seed, s, memberId)(companyId)) {
    // Which locked record a website is, is an answer Free gets a few times a day, whoever fills in the form.
    const day = (bookIn(s, memberId)?.leads ?? []).filter((x) => x.shut && nowMs - Date.parse(x.shut) < DAY).length;
    if (day >= L.shutDay) return false;
    l.shut = iso(nowMs);
  } else {
    if (c) l.company.name = c.name;
    l.title = titleAt(seed, s, companyId, l.name);
  }
  l.company.id = companyId;
  moveDeal(s, memberId, l, companyId, nowMs);
  return true;
}

/* ---------- the member's own ---------- */

export interface LeadView {
  id: string;
  at: string;
  name: string;
  first: string;
  email: string;
  title: string | null;
  /** `locked`: its record is locked for them. The name is what its own website says. */
  company: { id: string | null; name: string; website: string; locked: boolean } | null;
  note: string | null;
  reads: StoredLead["reads"];
  /** What page they wrote from. */
  from: string;
  /** The deal as it is now. */
  deal: { id: string; stage: string; moved: boolean; was: string | null } | null;
  undone: boolean;
  done: boolean;
  /** Likely spam. */
  spam?: true;
}
const GONE = "That message is gone.";
function viewOf(s: State, memberId: string, l: StoredLead, shut: (companyId: string) => boolean): LeadView {
  const e = s.pipeline?.[memberId]?.entries.find((x) => x.id === l.entry);
  return {
    id: l.id, at: l.at, name: l.name, first: l.name.split(/\s+/)[0], email: l.email, title: l.title, note: l.note, reads: l.reads,
    company: l.company ? { ...l.company, id: l.company.id ? T.pubId(l.company.id) : null, locked: !!l.company.id && shut(l.company.id) } : null,
    from: l.caseId ? titleOf(s, memberId, l.caseId) : "",
    deal: e ? { id: e.id, stage: P.STAGE_WORDS[e.stage], moved: !!l.undo && !l.undone && e.stage === "replied", was: l.undo?.from ? P.STAGE_WORDS[l.undo.from as P.Stage] : null } : null,
    undone: !!l.undone, done: !!l.done, ...(spammy(l) ? { spam: true as const } : {}),
  };
}
const viewsOf = (seed: Seed, s: State, memberId: string): LeadView[] => ((shut) => (bookIn(s, memberId)?.leads ?? []).map((l) => viewOf(s, memberId, l, shut)))(shutTo(seed, s, memberId));
/** One of them, as Home shows it (lib/visitors/home.ts): the same row as in their list. */
export const leadSeen = (seed: Seed, s: State, memberId: string, id: string): LeadView | null => ((l) => (l ? viewOf(s, memberId, l, shutTo(seed, s, memberId)) : null))(bookIn(s, memberId)?.leads?.find((x) => x.id === id));
/** `full`: messages turned away since the member last made room, and how many of those kept are likely spam. `bin`: how many go for good within a day, and can come back until then. */
export interface LeadList {
  leads: LeadView[];
  full?: { turned: number; spam: number };
  bin?: number;
}
/** Doubtful, and not answered. One past a day's limit is not: the 201st person of a day is a person. */
const spammy = (l: StoredLead): boolean => !l.done && !!l.doubt;
const fresh = (x: { at: string }, nowMs: number): boolean => nowMs - Date.parse(x.at) < L.binMs;
const setBin = (b: ProofBook, bin: NonNullable<ProofBook["bin"]>): void => void (bin.length ? (b.bin = bin) : delete b.bin);
const binOf = (b: ProofBook | undefined, nowMs: number): StoredLead[] => (b?.bin ?? []).filter((x) => fresh(x, nowMs)).flatMap((x) => x.leads);
const listOf = (seed: Seed, s: State, memberId: string, nowMs = Date.now()): LeadList => {
  const b = bookIn(s, memberId);
  return { leads: viewsOf(seed, s, memberId), ...(b?.full ? { full: { turned: b.full.n, spam: (b.leads ?? []).filter(spammy).length } } : {}), ...(binOf(b, nowMs).length ? { bin: binOf(b, nowMs).length } : {}) };
};
export async function leadsView(token: string | null): Promise<LeadList> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  return listOf(seed, s, caseParts.meOf(seed, s, token).id);
}
/**
 * The member read that their list was full. `ids`: the messages on their screen, likely spam, that they want gone. Nothing they were not
 * shown goes with them. They can come back for a day. Their deals stay.
 */
export const roomForLeads = (token: string | null, ids: unknown, nowMs = Date.now()): Promise<LeadList> =>
  T.mutate((s, seed) => {
    const me = caseParts.meOf(seed, s, token);
    const b = bookIn(s, me.id);
    if (b?.full) {
      if (Array.isArray(ids)) {
        const shown = new Set<unknown>(ids);
        const gone = (b.leads ?? []).filter((l) => spammy(l) && shown.has(l.id));
        letGo(s, me.id, b, gone);
        if (gone.length) b.bin = [{ at: iso(nowMs), leads: gone }, ...(b.bin ?? [])];
      }
      delete b.full;
    }
    return listOf(seed, s, me.id, nowMs);
  });
/** What "Delete likely spam" took: back in the list, or gone for good now. */
export const binLeads = (token: string | null, back: boolean, nowMs = Date.now()): Promise<LeadList> =>
  T.mutate((s, seed) => {
    const me = caseParts.meOf(seed, s, token);
    const b = bookIn(s, me.id);
    const all = binOf(b, nowMs);
    if (back && !all.length) throw new EvidenceProblem("Those messages are gone.", 404);
    if (b && back) b.leads = [...(b.leads ?? []), ...all].sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0));
    if (b) delete b.bin;
    return listOf(seed, s, me.id, nowMs);
  });
function change(token: string | null, id: unknown, fn: (s: State, seed: Seed, memberId: string, l: StoredLead) => void, graph = false): Promise<LeadList> {
  return T.mutate((s, seed) => {
    const me = caseParts.meOf(seed, s, token);
    const l = bookIn(s, me.id)?.leads?.find((x) => x.id === id);
    if (!l) throw new EvidenceProblem(GONE, 404);
    fn(s, seed, me.id, l);
    return listOf(seed, s, me.id);
  }, graph ? { graph: true } : {});
}
/** Answered, or its deal opened: it is no news any more. */
export const doneLead = (token: string | null, id: unknown, nowMs = Date.now()) => change(token, id, (_s, _seed, _me, l) => void (l.done ??= iso(nowMs)));
/** The deal back as it was before the lead moved it. What happened on it since stays. The lead stays too. */
export const undoLead = (token: string | null, id: unknown, nowMs = Date.now()) =>
  change(token, id, (s, _seed, me, l) => {
    const log = s.pipeline?.[me];
    const e = log?.entries.find((x) => x.id === l.entry);
    if (!log || !e || !l.undo || l.undone) throw new EvidenceProblem("That deal was changed already.", 409);
    if (e.stage !== "replied") throw new EvidenceProblem(`That deal is at ${P.STAGE_WORDS[e.stage]} now. Move it in Pipeline.`, 409);
    if (l.undo.from === null) {
      if (P.typedOn(e) || log.intros.some((i) => i.entryId === e.id)) throw new EvidenceProblem("You worked on that deal already. Close it in Pipeline.", 409);
      log.entries.splice(log.entries.indexOf(e), 1);
      delete l.entry;
    } else {
      const kept = e.markUndo;
      e.markUndo = { ...P.tapAt(nowMs), prev: l.undo.prev ?? "{}", post: l.undo.post ?? "{}" };
      const ok = P.undoTap(e, nowMs);
      if (kept) e.markUndo = kept;
      else delete e.markUndo;
      if (!ok) throw new EvidenceProblem("That deal was changed already.", 409);
    }
    l.undone = true;
  });
/** Whose company a private address is at, in the member's own words: a name, a website or both. */
export async function nameLead(token: string | null, id: unknown, p: { name?: unknown; site?: unknown }, nowMs = Date.now()): Promise<LeadList> {
  const name = line(p.name, L.name);
  const site = domainOf(p.site) ?? domainOf(name);
  if (!name && !site) throw new EvidenceProblem("Type their company’s name or website.");
  await T.warmSiteNames();
  const typed = name && !domainOf(name) ? name : "";
  const own = typed || !site ? null : ((await siteName(site).catch(() => null))?.name ?? null);
  return change(token, id, (s, seed, me, l) => {
    if (l.entry) throw new EvidenceProblem("That message has a deal already.", 409);
    l.company = { id: null, name: typed || own || nameFromHost(site!), website: site ?? "" };
    let ok = true;
    // A test member's: only a company Merlin has. It says so, and the message stays as it was.
    const real = T.namesForReal(seed.members, s, me);
    if (site && !real && !T.sitesAndNames(seed, s).host.get(site)) throw new EvidenceProblem(NO.practice);
    if (site) ok = link(seed, s, me, l, companyAt(seed, s, me, site, l.company.name, true, nowMs), nowMs);
    else {
      const key = typed.toLowerCase();
      const hit = [...T.graph(seed, s).companies.values()].filter((c) => c.name.toLowerCase() === key);
      if (!hit.length && !real) throw new EvidenceProblem(NO.practice);
      const was = s.companies.length;
      if (!hit.length) tallyNamed(s, me, T.nameCompanies(seed, s, me, [{ name: typed }], nowMs, namedToday(s, me, nowMs)).n, nowMs);
      ok = link(seed, s, me, l, hit.length === 1 ? hit[0].id : s.companies.length > was ? s.companies[s.companies.length - 1].id : null, nowMs);
    }
    if (!ok) throw new EvidenceProblem("Add this company tomorrow.", 429);
  }, true);
}
/** For good. Its deal stays. */
export const dropLead = (token: string | null, id: unknown) =>
  change(token, id, (s, _seed, me, l) => {
    // The words and the address go. The deal it moved is the member's own work and stays.
    letGo(s, me, bookIn(s, me)!, [l]);
  });

/* ---------- a sender who asks for what they sent to go ---------- */

const same = (a: string | null | undefined, b: string) => !!a && a.trim().toLowerCase() === b.trim().toLowerCase();
/** Leads go: the list, the bell's lines about them, and their words. Their deals keep the sender's name, and nothing else is kept of them. */
function letGo(s: State, memberId: string, b: ProofBook, gone: StoredLead[]): void {
  const ids = new Set(gone.map((l) => l.id));
  if (b.leads) b.leads = b.leads.filter((x) => !ids.has(x.id));
  if (s.inbox?.[memberId]) s.inbox[memberId] = s.inbox[memberId].filter((x) => !x.id.startsWith("lead:") || !ids.has(x.id.slice(5)));
}
const WROTE = " wrote to you from your page";
/** Takes the name off one deal, where the lead put it: the person it is with, the line that says who wrote, and what an Undo would bring back. False: it is not there. `go`: false only looks. */
function nameOff(e: P.PipelineEntry, sender: string, leads: StoredLead[], go: boolean): boolean {
  const is = (x: string | null | undefined) => same(x, sender);
  const named = !!e.page?.named;
  const lines = e.log.filter((x) => x.text.endsWith(WROTE) && is(x.text.slice(0, -WROTE.length)));
  const main = named && is(e.to.name);
  const more = named ? (e.people ?? []).filter((x) => is(x.name)) : [];
  if (!lines.length && !main && !more.length) return false;
  if (!go) return true;
  const name = lines.length ? lines[0].text.slice(0, -WROTE.length) : ((main ? e.to.name : more[0].name) as string);
  for (const x of lines) x.text = `Someone${WROTE}`;
  if (main) e.to = { ...e.to, name: null };
  if (more.length) {
    e.people = e.people!.filter((x) => !more.includes(x));
    if (!e.people.length) delete e.people;
  }
  // An Undo holds the deal as it was, with the name in it.
  const holds = (x: unknown) => JSON.stringify(x ?? "").toLowerCase().includes(JSON.stringify(JSON.stringify(name)).slice(3, -3).toLowerCase());
  if (holds(e.markUndo)) delete e.markUndo;
  for (const l of leads) if (l.entry === e.id && holds(l.undo)) delete l.undo;
  return true;
}
/** The same name on deals one member's page made, whose lead is gone: maybe theirs, maybe a namesake's. `key` is those deals and no others. */
export interface Namesake {
  key: string;
  /** Their Proof page's address. */
  page: string;
  deals: number;
}
export interface SenderFound {
  leads: number;
  deals: number;
  pages: Namesake[];
}
/**
 * By the address: its leads, and the deals those are on. That is sure. By the name alone: only found, page by page, and only the pages in
 * `sure` (their keys) change. A deal another address wrote on under the same name is that person's.
 */
function senderIn(s: State, email: string, name: string, go: { sure: ReadonlySet<string> } | null): SenderFound {
  const out: SenderFound = { leads: 0, deals: 0, pages: [] };
  const work: (() => void)[] = [];
  const left = new Set(go?.sure);
  for (const [id, b] of Object.entries(s.proof?.by ?? {})) {
    // What waits to go for good is held too: a person who asks has that deleted with the rest.
    const all = [...(b.leads ?? []), ...(b.bin ?? []).flatMap((x) => x.leads)];
    const theirs = all.filter((l) => l.email === email);
    out.leads += theirs.length;
    const named: P.PipelineEntry[] = [];
    for (const e of s.pipeline?.[id]?.entries ?? []) {
      if (!e.page) continue;
      const names = [...new Set(theirs.filter((l) => l.entry === e.id).map((l) => l.name))].filter((n) => nameOff(e, n, all, false));
      if (names.length) {
        out.deals++;
        work.push(() => names.forEach((n) => nameOff(e, n, all, true)));
      }
      if (name && !names.some((n) => same(n, name)) && !all.some((l) => l.email !== email && l.entry === e.id && same(l.name, name)) && nameOff(e, name, all, false)) named.push(e);
    }
    if (theirs.length)
      work.push(() => {
        letGo(s, id, b, theirs);
        if (b.bin) setBin(b, b.bin.map((x) => ({ ...x, leads: x.leads.filter((l) => l.email !== email) })).filter((x) => x.leads.length));
      });
    if (!named.length) continue;
    const key = createHash("sha256").update(JSON.stringify([id, name.toLowerCase(), named.map((e) => e.id).sort()])).digest("base64url").slice(0, 22);
    out.pages.push({ key, page: b.slug ? `/proof/${b.slug}` : "A page with no address", deals: named.length });
    if (left.delete(key)) work.push(() => named.forEach((e) => nameOff(e, name, all, true)));
  }
  if (!go) return out;
  // What the admin ticked is not what is there now: nothing changes until they looked again.
  if (left.size) throw new EvidenceProblem("These leads changed. Find them again.", 409);
  for (const w of work) w();
  return out;
}
/** An admin, for a person who asks: what holds what they sent (`go` false), or all the address finds gone, and of the pages only the name finds, those in `sure`. Counts and pages only, on every account, a closed one that can still come back too. */
export async function forgetSender(raw: unknown, fullName: unknown, go: boolean, sure?: unknown): Promise<SenderFound> {
  const email = line(raw, 160).toLowerCase();
  if (!MAIL.test(email)) throw new EvidenceProblem("Type an email like name@company.com.");
  const name = line(fullName, 80);
  if (!go) return senderIn(await loadState(), email, name, null);
  const keys = new Set((Array.isArray(sure) ? sure : []).filter((x): x is string => typeof x === "string"));
  return T.mutate((s) => senderIn(s, email, name, { sure: keys }), { durable: true });
}
/** For the admin: how many members' lists are full, and how many messages were turned away. Counts only. */
export const fullLists = async (): Promise<{ lists: number; turned: number }> => ((all) => ({ lists: all.length, turned: all.reduce((n, b) => n + b.full!.n, 0) }))(Object.values((await loadState()).proof?.by ?? {}).filter((b) => b.full));
/** Somebody wrote from a public page, so there is something a sender could ask about. */
export const anySender = async (): Promise<boolean> => ((s) => Object.entries(s.proof?.by ?? {}).some(([id, b]) => !!b.leads?.length || !!b.bin || !!s.pipeline?.[id]?.entries.some((e) => e.page)))(await loadState());
