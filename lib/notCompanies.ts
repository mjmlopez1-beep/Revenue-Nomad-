/**
 * Rows on file that are not companies (Dec 25, 2026). The reader of investors' portfolio pages took sale notes, funding
 * rounds, page labels and lines about what a firm does for companies ("Series A, 1998"), and left a page's words on real
 * names ("View Alder Pump company page"). lib/companyNet.ts holds the patterns; here the rows on file are gone through.
 *
 *   lookSteps   reads only: which rows name no company, which names lose a page's words, which are a second copy of a
 *               company on file, what stays and why, and what members paid for rows with nothing on them.
 *   settle      puts a look into effect: marks beside what is on file, better names, credits back.
 *   unsettle    the switch is off: every mark goes, and the list is as it was.
 *   namesLine   the start's one line in the log, counts only.
 *
 * Every start of the web process looks and logs the line (lib/table.ts loadState). Only RN_NAMES_ASIDE=1 settles;
 * State.flags.namesAside says so to whoever reads the state, the worker included. Nothing is ever deleted or rewritten: a
 * row set aside keeps its name, its facts and its place in a firm's portfolio, and carries a mark (CompanyRow.aside).
 *
 * Only a row the portfolio reader added is set aside or renamed, never one a member, the scan or an import gave. A stand-in
 * for a company nobody names ("Under NDA") is the one exception: any row but a member's own. And nothing goes where a
 * member has anything: they added it, follow it, noted it, have a deal, a seat, a person or a fact there. In doubt, it stays.
 */
import { peek } from "./cow";
import { displayCompanyName, LINK_NOTE } from "./companyDisplayName";
import { lonePageWord, noScraps, readsAsLine, SCRAP_KINDS, scrapCounts, scrapKind, siteSays, standInPhrase, withoutPageWords, type ScrapKind } from "./companyNet";
import { firmHost, firmNameFromHost, INVESTOR_BY, type InvestorsState } from "./investors/types";
import { companyKey, describedCompany, isPlaceholderCompany } from "./scan/clean";
import { noFacts } from "./emptyRow";
import { siteKey } from "./tableFields";
import type { CompanyRow, Seed, State } from "./table";

/** Why a row is set aside: what its text is, a stand-in for a company nobody names, or a copy of a company on file. */
export const ASIDE_KINDS = [...SCRAP_KINDS, "standin", "copy"] as const;
export type AsideKind = (typeof ASIDE_KINDS)[number];
/** What the admin's list shows: rows that go, and real companies that only lose a page's words ("words"). */
export const ODD_KINDS = [...ASIDE_KINDS, "words"] as const;
export type OddKind = (typeof ODD_KINDS)[number];

export interface OddRow {
  id: string;
  /** As it is on file. */
  name: string;
  kind: OddKind;
  /** The name a real company goes by without the page's words. */
  now?: string;
  /** A copy: the company it is a copy of (internal id). */
  to?: string;
  /** It stays as it is: a seat or something of a member's is there, an admin kept it, or nothing says whether its page word is its own, or whom a description ("Healthcare Startup") is of. */
  stays?: "there" | "kept" | "unsure";
}
/** What one member paid for one row and has not had back. */
export interface PaidRow {
  memberId: string;
  ref: string;
  credits: number;
  /** The row is set aside; else it is on the list with nothing on file. */
  aside: boolean;
}
export interface NamesLook {
  rows: OddRow[];
  /** Rows that name no company, by who added them: the portfolio reader, or anyone else (those stay). */
  byPortfolio: number;
  byOthers: number;
  paid: PaidRow[];
}

const shownKept = new Map<string, string>();
/** The name a row the portfolio reader added goes by while the switch is on: its better reading, else its own, without the page's words. */
export function portfolioName(c: Pick<CompanyRow, "name" | "clean">, site?: string | null): string {
  const from = c.clean ?? c.name;
  const key = site ? `${from}\n${site}` : from;
  let shown = shownKept.get(key);
  if (shown === undefined) {
    if (shownKept.size > 100_000) shownKept.clear();
    shownKept.set(key, (shown = displayCompanyName(withoutPageWords(from, site))));
  }
  return shown;
}
/** The website on file for a row that was added here, unless somebody took it off. */
export const liveSite = (s: Pick<State, "values">, id: string): string | null => {
  const v = s.values[`${id}.website`];
  return v?.status === "live" ? v.value : null;
};
/** The name it shows by with the switch off (lib/table.ts graph): as it was taken, a link's note aside. */
const shownBefore = (name: string) => name.replace(LINK_NOTE, " ").replace(/\s+/g, " ").trim() || name;

/** Who writes to the table and is no member. Anyone else is one, known or not: what they wrote is theirs. */
const OURS = new Set(["seed", "scan", "review", "website", "found", "starter", INVESTOR_BY]);
const ours = (by: string | undefined) => !by || OURS.has(by);
/**
 * Parts of the state that never say a member has something at a company. A part not named here is gone through, so a new
 * one counts by itself.
 */
const NOT_THERE = new Set<string>([
  // Gone through one by one below.
  "companies", "engagements", "contacts", "values", "unlocks", "ledger", "network", "names", "actnow", "radar", "grow",
  // What our own readers wrote, and their runs.
  "scan", "about", "websites", "leaders", "leadersRun", "leadersDaily", "leadersRemoved", "namesOffIds", "siteFacts", "sells2", "sells2Job", "news", "newsJob", "leaderDepartures", "leaderArrivals", "careerRoles", "salesBuild", "teamBuild", "pe",
  "sellers", "deptHeadcount", "deptHeadcountRun", "headcount", "funding", "investors", "peopleSeen", "ownEmails", "ownSitesJob", "starterJob", "starterPeople", "starterSeats", "claimPilot",
  "keepsakes", "reputation", "repSync", "routeStats", "jobRuns", "spend", "sentLinks", "schedule", "stepFixes", "flags", "rev", "firmReview",
  // What Merlin showed or sent, and what the trial opened for nothing: seeing a row is not having something there.
  "planOpens", "lockedViews", "firstOpen", "visitDays", "zones", "seen", "signals", "digest", "inbox", "alertLog", "alertWatch", "alertPrefs", "integrations", "findMisses", "connector",
  // Members and their accounts: no company in them.
  "members", "ips", "namesHidden", "referralPaid", "billing", "closures", "testMarks", "betaWaitlist", "voice", "aiDrafts", "workflowAi", "aiUsage", "evidenceAi", "auditAi", "memberSignatures",
  "blocks", "signins", "signinWaits", "tokens", "emailGrants", "messageAi",
]);
/** Every id reads "<letter>_...": a record's own, or the public one the page knows it by. */
const ID = /[A-Za-z]_[A-Za-z0-9_-]{5,}/g;
/** A text, never a key: no id is looked for in one longer than this. */
const LONGEST_KEY = 300;
/** A public id's length ("c_" and 12 more), for one with something joined on. */
const PUB_LEN = 14;

/** True once a slice's time has gone by since it last said so: a long loop stops there, and the caller may give the thread back. */
const SLICE_MS = 12;
const slices = () => {
  let since = performance.now();
  let n = 0;
  return () => {
    if ((++n & 63) !== 0) return false;
    const now = performance.now();
    if (now - since < SLICE_MS) return false;
    since = now;
    return true;
  };
};

const THEIRS = 1;
const OUR_SEAT = 2;
const OPENED = 4;

/** What each company's holdings say of it: a page's words (and what they were), or a name a good read gave it. */
function holdingsOf(st: InvestorsState | undefined): Map<string, { scrap?: ScrapKind; names: string[] }> {
  const out = new Map<string, { scrap?: ScrapKind; names: string[] }>();
  for (const f of Object.values(st?.firms ?? {}))
    for (const h of f.companies) {
      let at = out.get(h.companyId);
      if (!at) out.set(h.companyId, (at = { names: [] }));
      if (h.scrap) at.scrap ??= h.scrap.kind;
      // A name the older reader took may be a line about what the firm does: it speaks for the row, and gives it no name.
      else at.names.push((f.readBy ?? 1) > 1 || !readsAsLine(h.name) ? h.name : "");
    }
  return out;
}

/** The first letters of a name, as companyKey reads it: a quick look before the whole key is worked out. Null when it can't tell. */
const HEAD = 4;
const headOf = (name: string): string | null => {
  let out = "";
  for (let i = /^the\s/i.test(name) ? 4 : 0; i < name.length && out.length < HEAD; i++) {
    const ch = name[i].toLowerCase();
    if ((ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9")) out += ch;
    else if (ch > "~") return null;
  }
  return out;
};
/** The page's note says who bought it: the link on such a card may be the buyer's own. */
const SALE = /\bacq(?:uired\b|\.|\s+by\b)|\bmerged\b/i;

/**
 * Goes through the table once. Reads only. Stops every SLICE_MS (the caller may wait a turn there). `pubId`: the id the
 * page knows a record by, which some parts keep.
 */
export function* lookSteps(seed: Seed, s: State, pubId: (id: string) => string): Generator<void, NamesLook, void> {
  const due = slices();
  const kept = s.flags.keptRows ?? {};
  const holds = holdingsOf(s.investors);
  yield;
  const siteOf = (id: string, seedSite?: string) => {
    const v = s.values[`${id}.website`];
    return v ? (v.status === "live" ? v.value : null) : seedSite ?? null;
  };
  const nobody = (name: string) => standInPhrase(name) && !isPlaceholderCompany(name);
  /** A listing's words for a company it does not name ("Healthcare Startup"), with no website to say whose: only listed, for an admin. */
  const described = (name: string, id: string, seedSite?: string) => describedCompany(name) && !isPlaceholderCompany(name) && !siteOf(id, seedSite);
  const isNet = (name: string, id: string, seedSite?: string) => (scrapKind(name) ? scrapKind(name, siteOf(id, seedSite)) : null);
  const rows: OddRow[] = [];
  let byPortfolio = 0;
  let byOthers = 0;

  // 1. Every name on file.
  const seedIds = new Set<string>();
  for (const c of seed.companies) {
    seedIds.add(c.id);
    const name = c.fields.name ?? "";
    if (nobody(name)) rows.push({ id: c.id, name, kind: "standin" });
    else if (isNet(name, c.id, c.fields.website)) byOthers++;
    else if (described(name, c.id, c.fields.website)) rows.push({ id: c.id, name, kind: "standin", stays: "unsure" });
    if (due()) yield;
  }
  for (const c of s.companies) {
    if (due()) yield;
    if (seedIds.has(c.id)) continue;
    const net = isNet(c.name, c.id);
    if (c.by !== INVESTOR_BY) {
      if (net) byOthers++;
      else if (ours(c.by) && nobody(c.name)) rows.push({ id: c.id, name: c.name, kind: "standin" });
      else if (ours(c.by) && described(c.name, c.id)) rows.push({ id: c.id, name: c.name, kind: "standin", stays: "unsure" });
      continue;
    }
    if (nobody(c.name)) {
      rows.push({ id: c.id, name: c.name, kind: "standin" });
      continue;
    }
    const at = holds.get(c.id);
    if (net) {
      byPortfolio++;
      // The reader knows its name by now, or another firm's page has it: a real company, and that is what it is called.
      const now = c.clean ?? at?.names.find((n) => n && !scrapKind(n) && !standInPhrase(n));
      rows.push(now ? { id: c.id, name: c.name, kind: "words", now: portfolioName({ name: now }) } : { id: c.id, name: c.name, kind: net });
      continue;
    }
    const now = portfolioName(c, siteOf(c.id));
    if (now !== shownBefore(c.name)) rows.push({ id: c.id, name: c.name, kind: "words", now });
    // Nothing in the words says so, but every page it came from does (lib/investors/store.ts settleHoldings).
    else if (at?.scrap && !at.names.length) {
      byPortfolio++;
      rows.push({ id: c.id, name: c.name, kind: at.scrap });
    } else {
      // "Open Alder" beside a company called Alder: two companies, for all anyone knows. Only listed, for an admin.
      const rest = lonePageWord(now, siteOf(c.id));
      if (rest) rows.push({ id: c.id, name: c.name, kind: "words", now: rest, stays: "unsure" });
    }
  }

  // 2. A real company whose clean name, or website, is on file already: a copy of that one.
  const tidied = rows.filter((r) => r.kind === "words" && !r.stays && !kept[r.id]);
  if (tidied.length) {
    const odd = new Set(rows.filter((r) => r.stays !== "unsure").map((r) => r.id));
    const heads = new Set<string>();
    const byKey = new Map<string, OddRow[]>();
    const bySite = new Map<string, OddRow[]>();
    const siteAt = new Map<string, string | null>();
    const into = (m: Map<string, OddRow[]>, k: string, r: OddRow) => {
      const list = m.get(k);
      if (list) list.push(r);
      else m.set(k, [r]);
    };
    for (const r of tidied) {
      const key = companyKey(r.now!);
      if (key) into(byKey, key, r), heads.add(key.slice(0, HEAD));
      const site = siteKey(siteOf(r.id));
      siteAt.set(r.id, site);
      if (site && !SALE.test(r.name)) into(bySite, site, r);
      if (due()) yield;
    }
    /** The same name with two websites that differ is two companies. */
    const oneSite = (a: string | null | undefined, b: string | null | undefined) => !a || !b || a === b;
    /** No name in question starts as this one does. A key shorter than HEAD may be a longer name's ("GE", "GE Inc."). */
    const short = [...heads].filter((h) => h.length < HEAD);
    const apart = (head: string) => !heads.has(head) && !short.some((h) => head.startsWith(h));
    const meet = (id: string, name: string, site: string | null) => {
      if (site) for (const r of bySite.get(site) ?? []) r.to ??= id;
      const head = headOf(name);
      if (head !== null && apart(head)) return;
      for (const r of byKey.get(companyKey(name)) ?? []) if (oneSite(site, siteAt.get(r.id))) r.to ??= id;
    };
    for (const c of seed.companies) {
      if (!odd.has(c.id)) meet(c.id, c.fields.name ?? "", siteKey(siteOf(c.id, c.fields.website)));
      if (due()) yield;
    }
    for (const c of s.companies) {
      if (!odd.has(c.id) && !seedIds.has(c.id)) meet(c.id, c.name, siteKey(siteOf(c.id)));
      if (due()) yield;
    }
    // Rows with a page's words on one name, and none without them: the first is the company.
    for (const list of byKey.values()) {
      const first = list.find((r) => !r.to);
      if (first) for (const r of list) if (r !== first && !r.to && oneSite(siteAt.get(first.id), siteAt.get(r.id))) r.to = first.id;
    }
    for (const r of tidied) if (r.to) r.kind = "copy";
  }

  // 3. What anything says is at the rows that would go.
  const at = new Map<string, number>();
  const ids = new Map<string, string>();
  const watch = (id: string, companyId: string) => void (ids.set(id, companyId), ids.set(pubId(id), companyId));
  for (const r of rows) {
    if (r.kind !== "words" && !r.stays && !kept[r.id]) watch(r.id, r.id), at.set(r.id, 0);
    if (due()) yield;
  }
  if (at.size) {
    const mark = (companyId: string, bit: number) => at.set(companyId, at.get(companyId)! | bit);
    const seat = (e: { id: string; companyId: string }, by: string | undefined) => {
      if (at.has(e.companyId)) watch(e.id, e.companyId), mark(e.companyId, ours(by) ? OUR_SEAT : THEIRS);
    };
    for (const e of seed.engagements) {
      seat(e, "seed");
      if (due()) yield;
    }
    for (const e of s.engagements) {
      seat(e, e.by);
      if (due()) yield;
    }
    const person = (p: { id: string; companyId?: string; engagementId?: string | null }, by: string | undefined) => {
      const co = p.companyId && at.has(p.companyId) ? p.companyId : p.engagementId ? ids.get(p.engagementId) : undefined;
      if (co) watch(p.id, co), mark(co, ours(by) ? OUR_SEAT : THEIRS);
    };
    for (const p of seed.contacts ?? []) {
      person(p, "seed");
      if (due()) yield;
    }
    for (const p of s.contacts) {
      person(p, p.by);
      if (due()) yield;
    }
    /** The company a fact's key is about ("<id>.<field>"), when it is one of these. */
    const keyed = (k: string) => {
      const dot = k.lastIndexOf(".");
      return dot > 0 ? ids.get(k.slice(0, dot)) : undefined;
    };
    for (const k in s.values) {
      const co = keyed(k);
      if (co) {
        const v = s.values[k];
        if (!ours(v.by) || v.memberId || v.reporters?.length || v.kept?.length || (v.prev && !ours(v.prev.by))) mark(co, THEIRS);
      }
      if (due()) yield;
    }
    for (const k in s.unlocks) {
      const co = s.unlocks[k].length ? keyed(k) : undefined;
      if (co) mark(co, OPENED);
      if (due()) yield;
    }
    const seen = (x: string) => {
      if (x.length < 7 || x.length > LONGEST_KEY || x.indexOf("_") < 0) return;
      const hit = ids.get(x);
      if (hit) return mark(hit, THEIRS);
      for (const m of x.match(ID) ?? []) {
        const co = ids.get(m) ?? ids.get(m.slice(0, PUB_LEN));
        if (co) mark(co, THEIRS);
      }
    };
    /** Every key and text under `v`. `keys`: what its records are kept by alone, no text and no list gone into. */
    function* under(v: unknown, keys = false): Generator<void, void, void> {
      const todo: unknown[] = [v];
      while (todo.length) {
        const x = todo.pop();
        if (due()) yield;
        if (typeof x === "string") seen(x);
        else if (Array.isArray(x)) {
          if (!keys) for (const y of x) if (y) todo.push(y);
        } else if (x && typeof x === "object")
          for (const k in x) {
            seen(k);
            const y = (x as Record<string, unknown>)[k];
            if (y && (typeof y === "object" || (!keys && typeof y === "string"))) todo.push(y);
          }
      }
    }
    for (const [part, v] of Object.entries(s)) if (!NOT_THERE.has(part)) yield* under(v);
    // A name an admin checked is not a member's. A seat somebody says is theirs is.
    yield* under(s.names?.claims);
    // Someone the member knows there: a member's own network is kept by company.
    yield* under(s.network, true);
    // "Not now" and "Not a fit" are the member's. The lists beside them are what Merlin showed.
    for (const m of Object.values(s.actnow?.members ?? {})) yield* under(m?.hide, true);
    for (const m of Object.values(s.radar?.members ?? {})) yield* under(m?.out, true);
    if (s.grow) for (const [k, v] of Object.entries(s.grow)) if (k !== "mapSeen") yield* under(v);
  }
  for (const r of rows) {
    if (kept[r.id]) r.stays = "kept";
    else if (r.kind !== "words" && !r.stays) {
      const bits = at.get(r.id)!;
      // A stand-in goes with the hires our imports filed under it, as every other stand-in does. What a member opened stays:
      // there was something on it. Anywhere else an unlock alone keeps nothing: it is given back.
      if (!(bits & (r.kind === "standin" ? THEIRS | OPENED : THEIRS | OUR_SEAT))) continue;
      // A copy with something on it stays a company of its own, by its clean name.
      if (r.kind === "copy") {
        r.kind = "words";
        delete r.to;
        continue;
      }
      // Add finds a company by its website first, so a member's seat can land on such a row: it takes the website's name in
      // place. Never beside a sale note, whose link may be the buyer's.
      const host = r.kind === "standin" || r.kind === "sale" ? null : firmHost(siteOf(r.id) ?? "");
      const now = host ? firmNameFromHost(host) : "";
      if (now && siteSays(now, host) && !scrapKind(now)) (r.kind = "words"), (r.now = now);
      else r.stays = "there";
    }
  }
  yield;

  // 4. What was paid for rows that go, and for rows with nothing on file beyond a name, a website, a LinkedIn page and a logo.
  const goes = new Set(rows.filter((r) => r.kind !== "words" && !r.stays).map((r) => r.id));
  const paid = new Map<string, { memberId: string; ref: string; co: string; credits: number }>();
  for (const l of s.ledger) {
    if (due()) yield;
    if (l.reason !== "unlock" && l.reason !== "refund") continue;
    const dot = l.ref.lastIndexOf(".");
    if (dot < 1) continue;
    const k = `${l.memberId} ${l.ref}`;
    const was = paid.get(k);
    if (was) was.credits -= l.delta;
    else paid.set(k, { memberId: l.memberId, ref: l.ref, co: l.ref.slice(0, dot), credits: -l.delta });
  }
  const members = new Set([...seed.members, ...s.members].map((m) => m.id));
  const owed = [...paid.values()].filter((p) => p.credits > 0 && members.has(p.memberId));
  const bare = yield* bareSteps(seed, s, new Set(owed.map((p) => p.co).filter((id) => !goes.has(id))));
  return {
    rows,
    byPortfolio,
    byOthers,
    paid: owed.flatMap((p) => (goes.has(p.co) || bare.has(p.co) ? [{ memberId: p.memberId, ref: p.ref, credits: p.credits, aside: goes.has(p.co) }] : [])),
  };
}

/** Which of these companies are on file with nothing on them, by the rule that opens one for 0 credits (lib/emptyRow.ts). A seat the lists leave out counts here: something was there. */
function* bareSteps(seed: Seed, s: State, of: Set<string>): Generator<void, Set<string>, void> {
  const bare = new Set<string>();
  if (!of.size) return bare;
  const due = slices();
  const facts = new Map<string, Record<string, string | undefined>>();
  for (const c of seed.companies) if (of.has(c.id)) bare.add(c.id), facts.set(c.id, c.fields);
  for (const c of s.companies) if (of.has(c.id)) bare.add(c.id);
  const seats = new Map<string, string>();
  for (const list of [seed.engagements, s.engagements] as readonly { id: string; companyId: string }[][])
    for (const e of list) {
      if (of.has(e.companyId)) bare.delete(e.companyId), seats.set(e.id, e.companyId);
      if (due()) yield;
    }
  for (const list of [seed.contacts ?? [], s.contacts] as readonly { companyId?: string; engagementId?: string | null }[][])
    for (const p of list) {
      const co = p.companyId ?? (p.engagementId ? seats.get(p.engagementId) : undefined);
      if (co) bare.delete(co);
      if (due()) yield;
    }
  for (const r of [...(s.funding?.raises ?? []), ...(s.funding?.events ?? [])]) bare.delete(r.companyId);
  const nowMs = Date.now();
  for (const id of [...bare]) {
    const f = facts.get(id);
    const has = (k: string) => {
      const v = s.values[`${id}.${k}`];
      return v ? v.status !== "removed" : !!f?.[k];
    };
    if (!noFacts(s, id, has, nowMs)) bare.delete(id);
  }
  return bare;
}

/** What a settle changed: rows marked and unmarked, names noted, credits given back. All 0: nothing was left to do. */
export interface Settled {
  marked: number;
  back: number;
  named: number;
  refunds: number;
  credits: number;
}

/**
 * Puts a look into effect, on the state it was made from. The same look again changes nothing. A mark whose reason is gone
 * (a member has something there now, an admin kept the row) comes off, and the row is back on the list.
 */
export function settle(s: State, look: NamesLook, now: string): Settled {
  const n: Settled = { marked: 0, back: 0, named: 0, refunds: 0, credits: 0 };
  s.flags.namesAside = true;
  const goes = new Map(look.rows.filter((r) => r.kind !== "words" && !r.stays).map((r) => [r.id, r]));
  const names = new Map(look.rows.filter((r) => r.kind === "words" && r.now && !r.stays).map((r) => [r.id, r.now!]));
  const onRow = new Set<string>();
  for (const c of s.companies) {
    const r = goes.get(c.id);
    if (r) {
      onRow.add(c.id);
      if (c.aside?.kind !== r.kind || c.aside.to !== r.to) (c.aside = { at: c.aside?.at ?? now, kind: r.kind as AsideKind, ...(r.to ? { to: r.to } : {}) }), n.marked++;
    } else if (c.aside) delete c.aside, n.back++;
    // Another page, or its website, has the name: the row goes by that one from here.
    const name = names.get(c.id);
    if (name && portfolioName(c, liveSite(s, c.id)) !== name) (c.clean = name), n.named++;
  }
  // An import's own rows can't carry a mark: theirs are kept beside.
  const seedMarks = { ...s.flags.aside };
  for (const id of Object.keys(seedMarks)) if (!goes.has(id) || onRow.has(id)) delete seedMarks[id], n.back++;
  for (const [id, r] of goes) if (!onRow.has(id) && !seedMarks[id]) (seedMarks[id] = { at: now, kind: r.kind as AsideKind }), n.marked++;
  if (Object.keys(seedMarks).length) s.flags.aside = seedMarks;
  else delete s.flags.aside;
  // A firm's portfolio keeps what its page said. Which of its companies are none, or a copy, is told beside (lib/investors/graph.ts backerIndex).
  if (s.investors) {
    const beside: Record<string, string | null> = {};
    for (const [id, r] of goes) beside[id] = r.to ?? null;
    if (goes.size) s.investors.aside = beside;
    else delete s.investors.aside;
  }
  for (const p of look.paid) {
    s.ledger.push({ memberId: p.memberId, delta: p.credits, reason: "refund", ref: p.ref, at: now, why: "empty" });
    n.refunds++;
    n.credits += p.credits;
  }
  return n;
}

/** The switch is off: every mark comes off, and the list is as it was. What an admin kept, and a better name the reader noted, stay noted. True when there was one. */
export function unsettle(s: State): boolean {
  let was = !!s.flags.namesAside || !!s.flags.aside || !!s.investors?.aside;
  delete s.flags.namesAside;
  delete s.flags.aside;
  if (s.investors) delete s.investors.aside;
  for (const c of s.companies) if (c.aside) delete c.aside, (was = true);
  return was;
}

/** The company a row set aside as a copy is a copy of (internal ids), or null. An old link to the one opens the other. */
export function copyOf(s: Pick<State, "companies" | "flags">, is: (id: string) => boolean): string | null {
  if (!s.flags.namesAside) return null;
  return peek(s.companies).find((c) => c.aside?.kind === "copy" && c.aside.to && is(c.id))?.aside?.to ?? null;
}

/** One row is back on the list, for whoever says it is a company (an admin, or the reader once it knows the name). */
export function bringBack(s: Pick<State, "companies" | "flags" | "investors">, id: string): void {
  const at = peek(s.companies).findIndex((c) => c.id === id);
  if (at >= 0 && peek(s.companies)[at].aside) delete s.companies[at].aside;
  if (peek(s.flags).aside?.[id]) delete s.flags.aside![id];
  if (s.investors && id in (peek(s.investors).aside ?? {})) delete s.investors.aside![id];
}

/** One row is off the list again, when an admin takes back their "Keep it": the marks a start gives it (settle). */
export function putAside(s: Pick<State, "companies" | "flags" | "investors">, r: OddRow, now: string): void {
  const at = peek(s.companies).findIndex((c) => c.id === r.id);
  if (at >= 0) s.companies[at].aside = { at: now, kind: r.kind as AsideKind, ...(r.to ? { to: r.to } : {}) };
  else (s.flags.aside ??= {})[r.id] = { at: now, kind: r.kind as AsideKind };
  if (s.investors) (s.investors.aside ??= {})[r.id] = r.to ?? null;
}

/** Rows of each kind that go, and those that stay. */
export function oddCounts(rows: readonly OddRow[]): { goes: Record<OddKind, number>; there: number; kept: number; unsure: number } {
  const goes: Record<OddKind, number> = { ...noScraps(), standin: 0, copy: 0, words: 0 };
  let there = 0;
  let kept = 0;
  let unsure = 0;
  for (const r of rows) {
    if (r.stays === "kept") kept++;
    else if (r.stays === "unsure") unsure++;
    else if (r.stays) there++;
    else goes[r.kind]++;
  }
  return { goes, there, kept, unsure };
}

/** The start's line: counts only, never a name. `on`: the switch is on, so what it says is done. */
export function namesLine(look: NamesLook, on: boolean): string {
  const { goes, there, kept, unsure } = oddCounts(look.rows);
  const sum = (aside: boolean) => look.paid.filter((p) => p.aside === aside).reduce((a, p) => [a[0] + 1, a[1] + p.credits], [0, 0]);
  const [u1, c1] = sum(true);
  const [u2, c2] = sum(false);
  const described = look.rows.filter((r) => r.stays === "unsure" && r.kind === "standin").length;
  return (
    `companies: not a company set aside ${SCRAP_KINDS.reduce((m, k) => m + goes[k], 0)} (${scrapCounts(goes)}), names tidied ${goes.words}, same company on file already ${goes.copy}, ` +
    `kept because a seat or a member is there ${there}, added by portfolio ${look.byPortfolio}, by others ${look.byOthers}, credits given back ${c1 + c2}; ` +
    `paid unlocks on rows set aside ${u1} (${c1} credits), on rows with nothing on file ${u2} (${c2} credits), stand-ins set aside ${goes.standin}, left as they are for an admin to look at ${unsure}, kept by an admin ${kept}${described ? `, of those to look at ${described} say what a company is and name none` : ""}` +
    (on ? "" : " (counted only, nothing changed: RN_NAMES_ASIDE=1 sets them aside)")
  );
}
