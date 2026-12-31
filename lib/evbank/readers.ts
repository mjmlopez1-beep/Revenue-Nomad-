/**
 * Everyone who read a member's case studies, in one place (RN_EVBANK): the private links they sent (lib/caseShare), the visits to their
 * public pages (lib/proof, RN_PROOF_TRACK) and whoever asked to talk on either. Each is joined to the member's own Pipeline deal by
 * company (./deals.ts). Newest day first, and on one day the hottest first.
 *
 * NOTHING NEW IS KEPT. It reads what those two keep today and works the rest out each time. A person has a name only when the member made
 * the link for them or they sent the form. A company on a public page has one only where Visitors would give it one (visitorFacts).
 */
import { dayAt, localDay } from "../localDay";
import { caseIn, usable } from "../evidence/store";
import type { EvidenceCase } from "../evidence/types";
import { MOVE_FRESH_MS, type ShareLink } from "../caseShare/types";
import { bookIn } from "../proof/core";
import { leadSeen } from "../proof/leads";
import { recordsOn } from "../proof/seen";
import type { StoredLead } from "../proof/types";
import { tableInternals as T, zoneOf, type Member, type Seed, type State } from "../table";
import { visitorsOn } from "../visitors/env";
import { howLong, kindWords } from "../visitors/words";
import { dealsOf, type DealAt, type Deals } from "./deals";
import * as W from "./words";

/** What a case study's own numbers are, over EV_DAYS. */
export interface CaseNums {
  opens: number;
  ends: number;
  asks: number;
}
export type ReaderDo = "reply" | "follow" | "another" | "deal" | "contact" | "copy" | "visit" | "plans";
export interface Reader {
  key: string;
  kind: "talk" | "person" | "new" | "many" | "company";
  head: string;
  line: string;
  /** ISO, or the day of a visit. */
  at: string;
  /** The name on their picture, or null: nobody is named. */
  name: string | null;
  co: { id: string | null; name: string } | null;
  /** Where it was read. */
  from: "link" | "page";
  deal: DealAt | null;
  caseId: string | null;
  linkId: string | null;
  btn: { t: string; go: ReaderDo } | null;
  /** Home says it: in the last days, and nobody answered or put it away since (lib/caseShare/types.ts MOVE_FRESH_MS). */
  fresh?: true;
}
/** Someone who asked to talk and has no answer yet. */
export interface Want {
  key: string;
  /** The form they sent (lib/proof/leads.ts). Null: they tapped Talk on a private link. */
  lead: string | null;
  linkId: string | null;
  caseId: string | null;
  name: string;
  first: string;
  /** Someone other than the one the link was made for: `first` is the one it was made for. */
  other?: true;
  /** "COO, Larkfield Energy". */
  role: string;
  email: string | null;
  co: { id: string | null; name: string; locked: boolean } | null;
  note: string | null;
  at: string;
  /** "your Dunmere Freight case study", "your Proof page". */
  study: string;
  deal: DealAt | null;
}
export interface Gathered {
  cases: Record<string, CaseNums>;
  nums: CaseNums;
  wants: Want[];
  readers: Reader[];
}

const still = (l: ShareLink, r: number, nowMs: number): boolean => ((x) => !!x && nowMs - Date.parse(x.beat || x.last) < 60_000)(l.readers[r]);
export const factsOf = (l: ShareLink, nowMs: number): W.LinkFacts => ({
  to: l.to.name,
  ...(l.to.company && l.to.company === l.to.name ? { co: true } : {}),
  opens: l.opens.filter((o) => o.r === 0).length,
  // The seconds are of everyone on the link together: they are one person's only while one person read it.
  secs: l.readers.length === 1 ? l.secs : null,
  now: still(l, 0, nowMs),
});
/** The newest tap on Talk nobody answered yet. */
export const askedAt = (l: ShareLink): string | null => ((at) => (at && !(l.doneAt && l.doneAt >= at) ? at : null))(l.asks?.at(-1)?.at);
const leadsOf = (s: State, id: string): StoredLead[] => bookIn(s, id)?.leads ?? [];

/** The deal of who Home's first card says wants to talk: Home's follow-up list leaves that deal out, so one person is never on the page twice. */
export const wantDeal = (seed: Seed, s: State, me: Member): string | null => {
  const e = wantsOf(seed, s, me, dealsOf(seed, s, me))[0]?.deal;
  return e?.id ?? null;
};
function wantsOf(seed: Seed, s: State, me: Member, deals: Deals): Want[] {
  const out: Want[] = [];
  const leads = leadsOf(s, me.id);
  const study = (c: EvidenceCase | null) => (c ? W.yourStudy(W.clientOn(c)) : "your Proof page");
  for (const l of leads) {
    if (l.done || l.doubt) continue;
    const v = leadSeen(seed, s, me.id, l.id);
    if (!v) continue;
    const e = l.entry ? deals.open.find((x) => x.e.id === l.entry) : undefined;
    out.push({
      key: `lead:${l.id}`, lead: l.id, linkId: l.linkId ?? null, caseId: l.caseId, name: v.name, first: v.first, role: [v.title, v.company?.name].filter(Boolean).join(", "), email: v.email,
      co: v.company && { id: v.company.id, name: v.company.name, locked: v.company.locked }, note: v.note, at: v.at, study: study(l.caseId ? caseIn(s, me.id, l.caseId) : null),
      deal: e ? { id: e.e.id, co: T.pubId(e.e.companyId), company: e.name } : deals.at(l.company?.id),
    });
  }
  for (const l of s.caseShare?.[me.id] ?? []) {
    const at = l.many ? null : askedAt(l);
    const c = at ? caseIn(s, me.id, l.caseId) : null;
    // The form they sent says it better than the tap that opened it.
    if (!at || !c || leads.some((x) => x.linkId === l.id)) continue;
    const co = deals.find(l.to.company);
    const other = l.asks!.at(-1)!.r > 0;
    out.push({
      ...(other ? { other: true as const } : {}), key: `ask:${l.id}`, lead: null, linkId: l.id, caseId: l.caseId, name: other ? `Someone new on ${W.possess(W.firstOf(l.to.name))} link` : l.to.name, first: W.firstOf(l.to.name), role: co?.name ?? l.to.company ?? "", email: l.to.email ?? null,
      co: co ? { id: co.co, name: co.name, locked: false } : l.to.company ? { id: null, name: l.to.company, locked: false } : null, note: null, at, study: study(c), deal: deals.at(co?.id),
    });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

function linkReaders(s: State, me: Member, deals: Deals, from: string, today: string, day: (at: string) => string, talks: ReadonlySet<string>, nowMs: number): (Reader & { heat: number })[] {
  const out: (Reader & { heat: number })[] = [];
  for (const l of s.caseShare?.[me.id] ?? []) {
    const c = caseIn(s, me.id, l.caseId);
    if (!c || !l.opens.length) continue;
    const co = l.many ? null : deals.find(l.to.company);
    const base = { co: co ? { id: co.co, name: co.name } : l.to.company && !l.many ? { id: null, name: l.to.company } : null, from: "link" as const, deal: deals.at(co?.id), caseId: l.caseId, linkId: l.id };
    if (l.many) {
      const n = manyIn(l, from);
      if (n) out.push({ ...base, key: `many:${l.id}`, kind: "many", head: W.manyHead(l.to.name, n), line: `Last ${W.dayIs(day(l.opens.at(-1)!.at), today)}`, at: l.opens.at(-1)!.at, name: null, btn: { t: "Copy the link", go: "copy" }, heat: 1 });
      continue;
    }
    const x = factsOf(l, nowMs);
    const news = (at: string) => (l.on && nowMs - Date.parse(at) <= MOVE_FRESH_MS && !(l.doneAt && l.doneAt >= at) ? { fresh: true as const } : {});
    const own = l.opens.filter((o) => o.r === 0).at(-1);
    if (own && day(own.at) >= from && !talks.has(l.id)) {
      const short = W.readShort(x);
      out.push({
        ...base, key: `link:${l.id}`, kind: "person", head: W.readHead(x, W.theStudy(W.clientOn(c))), line: W.openedLine(x.opens, day(own.at), today), at: own.at, name: x.co ? null : l.to.name,
        btn: short ? { t: "Send another one", go: "another" } : { t: "Follow up", go: "follow" }, heat: short ? 0 : x.secs !== null && x.secs >= W.LEFT_SECS ? 4 : 2,
        ...(short ? {} : news(own.at)),
      });
    }
    const more = l.opens.filter((o) => o.r > 0 && day(o.at) >= from);
    if (more.length) {
      out.push({
        ...base, key: `new:${l.id}`, kind: "new", head: W.forwardHead(x, new Set(more.map((o) => o.r)).size), line: W.forwardLine(x), at: more.at(-1)!.at, name: x.co ? null : l.to.name,
        btn: { t: x.co ? "Follow up" : `Write to ${W.firstOf(l.to.name)}`, go: "follow" }, heat: 3, ...news(more.at(-1)!.at),
      });
    }
  }
  return out;
}
/** How often a link for many people was opened since a day. */
export const manyIn = (l: Pick<ShareLink, "days">, from: string): number => Object.entries(l.days ?? {}).reduce((n, [d, k]) => n + (d >= from ? k : 0), 0);

/** The visits to public pages Merlin could put a company to, by the rules of Visitors. Empty while they are off. */
async function pageReaders(s: State, me: Member, deals: Deals, from: string, today: string, nowMs: number): Promise<{ rows: (Reader & { heat: number })[]; opens: Map<string, number> }> {
  const none = { rows: [], opens: new Map<string, number>() };
  if (!recordsOn() || !visitorsOn()) return none;
  const { lookRef, visitorFacts } = await import("../visitors/read");
  const { visitorsPool } = await import("../visitors/store");
  const f = await visitorFacts(me, nowMs, false, false, true);
  if (!f) return none;
  // Each company once a day, as the member's own numbers count it (lib/proof/numbers.ts): the ones with no row to show count too.
  const raw = (await (await visitorsPool()).query<{ day: string; company: string; what: string; secs: number }>("SELECT day::text AS day, company, what, secs FROM visitor_reads WHERE member = $1 AND day >= $2::date AND what <> 'proof' AND what NOT LIKE 'pdf:%' ORDER BY day DESC", [me.id, from])).rows;
  const opens = new Map<string, number>();
  for (const r of raw) opens.set(r.what, (opens.get(r.what) ?? 0) + 1);
  const rows: (Reader & { heat: number })[] = [];
  for (const m of f.mine) {
    if (m.client) continue;
    const read = raw.filter((r) => lookRef(me.id, r.company) === m.ref);
    const by = new Map<string, { secs: number; day: string; n: number }>();
    for (const r of read) ((x) => by.set(r.what, { secs: (x?.secs ?? 0) + r.secs, day: x?.day ?? r.day, n: (x?.n ?? 0) + 1 }))(by.get(r.what));
    for (const [what, r] of by) {
      const c = caseIn(s, me.id, what);
      if (!c) continue;
      const name = m.company.locked ? null : m.company.name ?? m.company.website;
      const who = name ? `Someone at ${name}` : `Someone at ${kindWords(m.company.about).replace(/^A/, "a")}`;
      const deal = name ? deals.at(m.company.companyId) : null;
      const id = name && m.company.companyId ? T.pubId(m.company.companyId) : null;
      rows.push({
        key: `page:${m.ref}:${what}`, kind: "company", head: r.secs >= W.LEFT_SECS ? `${who} read ${W.theStudy(W.clientOn(c))} for ${howLong(r.secs)}.` : `${who} opened ${W.theStudy(W.clientOn(c))}.`,
        line: W.openedLine(r.n, r.day, today), at: r.day, name: null, co: name ? { id, name } : null, from: "page", deal, caseId: what, linkId: null,
        btn: !name ? { t: "See who it is", go: "plans" } : deal ? { t: "Open the deal", go: "deal" } : id ? { t: "Find a contact", go: "contact" } : { t: "See the visit", go: "visit" }, heat: r.secs >= W.LEFT_SECS ? 3 : 1,
      });
    }
  }
  return { rows, opens };
}

export async function gather(seed: Seed, s: State, me: Member, nowMs = Date.now(), deals = dealsOf(seed, s, me)): Promise<Gathered> {
  const zone = zoneOf(s, me.id);
  const day = (at: string) => dayAt(at, zone);
  const today = localDay(nowMs, zone);
  const from = new Date(Date.parse(today) - (W.EV_DAYS - 1) * 86_400_000).toISOString().slice(0, 10);
  const links = s.caseShare?.[me.id] ?? [];
  const wants = wantsOf(seed, s, me, deals);
  const talks = new Set(wants.flatMap((w) => w.linkId ?? []));
  const page = await pageReaders(s, me, deals, from, today, nowMs);
  const cases: Record<string, CaseNums> = {};
  const leads = leadsOf(s, me.id).filter((l) => day(l.at) >= from && !l.doubt);
  for (const c of (s.evidence?.[me.id] ?? []).filter(usable)) {
    const mine = links.filter((l) => l.caseId === c.id);
    const seen = mine.filter((l) => l.opens.some((o) => day(o.at) >= from));
    const forms = leads.filter((l) => l.caseId === c.id);
    cases[c.id] = {
      opens: mine.reduce((n, l) => n + (l.many ? manyIn(l, from) : l.opens.filter((o) => day(o.at) >= from).length), 0) + (page.opens.get(c.id) ?? 0),
      ends: seen.filter((l) => l.reached.includes("end")).length,
      asks: forms.length + mine.filter((l) => !forms.some((f) => f.linkId === l.id)).reduce((n, l) => n + (l.asks ?? []).filter((a) => day(a.at) >= from).length, 0),
    };
  }
  const nums = Object.values(cases).reduce((a, x) => ({ opens: a.opens + x.opens, ends: a.ends + x.ends, asks: a.asks + x.asks }), { opens: 0, ends: 0, asks: 0 });
  const rows = [...linkReaders(s, me, deals, from, today, day, talks, nowMs), ...page.rows].sort((a, b) => day(b.at).localeCompare(day(a.at)) || b.heat - a.heat || b.at.localeCompare(a.at) || a.key.localeCompare(b.key));
  return { cases, nums, wants, readers: rows.map(({ heat: _h, ...r }) => r) };
}
