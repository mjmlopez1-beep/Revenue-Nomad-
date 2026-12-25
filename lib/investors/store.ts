/**
 * Investors you work with, kept: a member's own list (Profile.investors), the firms (State.investors.firms) and what
 * one read of a firm's portfolio changes. Server side, called from lib/table.ts inside its changes, so it never imports
 * the table at run time (only its types). Company resolution is lib/table.ts's own, handed in (CoResolve): a portfolio
 * company links to the Merlin company with its website, else its name, and is added when there is none.
 */
import { randomBytes } from "node:crypto";
import type { State } from "../table";
import type { PortfolioRead } from "./read";
import { peek } from "../cow";
import { firmIndex, graphAdminStats, investorGraphEnabled, keepFirm, keepMention, type FirmRow, type GraphAdminStats, type SiteBacker } from "./graph";
import {
  INVESTOR_RELS, INVESTOR_REL_WORDS, INVESTORS_MAX, INVESTORS_MAX_SAY, cleanFirmInput, diffPortfolio, REBASE_NEW_MAX, REBASE_SHARE, SIGNALS_PER_READ_MAX, firmFor, foldFirm, investorAdminStats, itemKey, memberInvestors, suggestFirms,
  type InvestorAdminStats, type InvestorRec, type InvestorRel, type InvestorView, type InvestorsState, type MemberInvestor, type PortfolioCo, type PortfolioItem,
} from "./types";

/** lib/table.ts's company resolution, for one change: the company with this website, else this name (internal id), or a new one. */
export interface CoResolve {
  find: (name: string, site: string | null) => string | null;
  /** Adds the company (with its website when known). Null when the name is no client (a placeholder, a fractional firm). */
  create: (name: string, site: string | null) => string | null;
}

const firmsOf = (s: Pick<State, "investors">): InvestorsState => (s.investors ??= { firms: {} });
const newFirmId = (name: string) => `inv_${foldFirm(name).replace(/ /g, "").slice(0, 16)}${randomBytes(4).toString("hex")}`;

/** The firm action (the member's page and the connector): add, change how they know it, or take it off their list. */
export type FirmAction = { op: "add"; name?: unknown; website?: unknown; rel?: unknown; firmId?: unknown } | { op: "rel"; firmId?: unknown; rel?: unknown } | { op: "remove"; firmId?: unknown };

export class FirmError extends Error {}

/**
 * One firm action for one member, on the state being changed. Any reasonable entry is taken: a firm Merlin doesn't
 * know is added as typed. The list is the member's own (Profile.investors).
 */
export function firmAction(s: Pick<State, "investors" | "profiles">, memberId: string, a: FirmAction, nowIso: string): { message: string; id?: string } {
  const prof = { ...(s.profiles[memberId] ?? {}) } as State["profiles"][string];
  const list = memberInvestors(prof.investors);
  const st = firmsOf(s);
  const relOf = (x: unknown): InvestorRel | null => ((INVESTOR_RELS as readonly string[]).includes(String(x)) ? (x as InvestorRel) : null);
  const save = (next: MemberInvestor[]) => {
    if (next.length) prof.investors = next;
    else delete prof.investors;
    s.profiles[memberId] = prof;
  };
  if (a.op === "remove" || a.op === "rel") {
    const id = String(a.firmId ?? "");
    const had = list.find((x) => x.firmId === id);
    const f = st.firms[id];
    if (!had || !f) throw new FirmError("That firm is not on your list any more. Refresh the page.");
    if (a.op === "remove") {
      save(list.filter((x) => x.firmId !== id));
      return { message: `Removed ${f.name} from your investors.` };
    }
    const rel = relOf(a.rel);
    if (!rel) throw new FirmError(`Pick one: ${INVESTOR_RELS.map((r) => INVESTOR_REL_WORDS[r]).join(", ")}.`);
    save(list.map((x) => (x.firmId === id ? { ...x, rel } : x)));
    return { message: `Saved. ${f.name}: ${INVESTOR_REL_WORDS[rel]}.`, id };
  }
  const rel = relOf(a.rel);
  if (!rel) throw new FirmError(`Pick how you know them: ${INVESTOR_RELS.map((r) => INVESTOR_REL_WORDS[r]).join(", ")}.`);
  let f: InvestorRec | undefined = a.firmId && Object.hasOwn(st.firms, String(a.firmId)) ? st.firms[String(a.firmId)] : undefined;
  if (!f) {
    const typed = cleanFirmInput({ name: a.name, website: a.website });
    if (!typed) throw new FirmError("Type the firm's name or its website.");
    const all = Object.values(st.firms);
    const hit = (typed.website ? firmFor(all, typed.website) : null) ?? firmFor(all, typed.name);
    f = hit ? st.firms[hit.id] : undefined;
    if (!f) {
      // Never refuse a reasonable entry: a firm Merlin didn't know is added as the member typed it.
      const id = newFirmId(typed.name);
      f = st.firms[id] = { id, name: typed.name, website: typed.website, by: memberId, at: nowIso, companies: [] };
    } else if (!f.website && typed.website) f.website = typed.website;
  }
  const had = list.find((x) => x.firmId === f!.id);
  if (had) {
    save(list.map((x) => (x.firmId === f!.id ? { ...x, rel } : x)));
    return { message: `${f.name} is on your list already. Saved as ${INVESTOR_REL_WORDS[rel]}.`, id: f.id };
  }
  if (list.length >= INVESTORS_MAX) throw new FirmError(INVESTORS_MAX_SAY);
  save([...list, { firmId: f.id, rel, at: nowIso }]);
  return { message: `Added ${f.name}, and its new companies reach you the day it buys them.`, id: f.id };
}

/** The member's own list, as their page and connector read it. */
export function investorViewsOf(s: Pick<State, "investors" | "profiles">, memberId: string): InvestorView[] {
  const st = s.investors;
  return memberInvestors(s.profiles[memberId]?.investors).flatMap((x) => {
    const f = st?.firms[x.firmId];
    return f ? [{ id: f.id, name: f.name, website: f.website, rel: x.rel, companies: f.companies.filter((c) => !c.goneAt).length }] : [];
  });
}

/** The firm field's suggestions for a partial name or a website: firms on file, by name and website only. */
export function firmMatchesOf(s: Pick<State, "investors">, text: unknown): { id: string; name: string; website: string | null }[] {
  return suggestFirms(Object.values(s.investors?.firms ?? {}), String(text ?? "").slice(0, 120)).map((f) => ({ id: f.id, name: f.name, website: f.website }));
}

/** Admin: counts only. */
export function investorAdminOf(s: Pick<State, "investors" | "profiles">, nowMs: number): InvestorAdminStats & { graph?: GraphAdminStats } {
  const base = investorAdminStats(s.investors, Object.values(s.profiles).map((p) => p?.investors), nowMs);
  // The investor graph's counts (RN_INVESTOR_GRAPH=1): firms by source, portfolios found, companies backed. Never a name.
  return investorGraphEnabled() ? { ...base, graph: graphAdminStats(s.investors) } : base;
}

/** The firms any member follows (internal ids). */
export function followedFirms(s: Pick<State, "profiles">): Set<string> {
  const out = new Set<string>();
  for (const p of Object.values(s.profiles)) for (const x of memberInvestors(p?.investors)) out.add(x.firmId);
  return out;
}

/** The firms on file, gone through once for a change that keeps many (read as they are: no draft of each is made). */
const indexOf = (st: InvestorsState) => firmIndex(Object.values(peek(st.firms)));

/** A portfolio's companies by the ways a page's item meets one (its website, else its name): the first that fits, as a search of the list gives. */
function holdings(list: PortfolioCo[]) {
  const keys = new Map<string, number>();
  const names = new Map<string, number[]>();
  list.forEach((c, i) => {
    const k = itemKey(c);
    if (!keys.has(k)) keys.set(k, i);
    const n = foldFirm(c.name);
    const l = names.get(n);
    if (l) l.push(i);
    else names.set(n, [i]);
  });
  return {
    of: (it: PortfolioItem): PortfolioCo | undefined => list[Math.min(keys.get(itemKey(it)) ?? Infinity, names.get(foldFirm(it.name))?.[0] ?? Infinity)],
    named: (name: string): PortfolioCo[] => (names.get(foldFirm(name)) ?? []).map((i) => list[i]),
  };
}

/**
 * One read of a firm's portfolio, kept: what is new gets its first-seen day (the firm's first read is its baseline),
 * what is gone is marked, a stated deal date and platform or add-on are kept, and each company links to its Merlin
 * company (or adds one). An unchanged page changes nothing but the read's date. Returns the companies added.
 */
export function savePortfolioRead(s: Pick<State, "investors">, firmId: string, read: PortfolioRead, nowIso: string, co: CoResolve): { added: number; gone: number } {
  const f = s.investors?.firms[firmId];
  if (!f) return { added: 0, gone: 0 };
  const first = !f.lastRead?.ok && !f.companies.length;
  f.lastRead = { at: nowIso, ok: read.ok, ...(read.ok ? { n: read.items.length } : { why: (read.why ?? "error").slice(0, 80) }) };
  if (!read.ok) return { added: 0, gone: 0 };
  if (read.url) f.portfolioUrl = read.url;
  const d = diffPortfolio(f.companies, read.items);
  // Too many new current companies at once reads as a redesign, not deals: kept as a new baseline, no news.
  const onFile = f.companies.filter((c) => !c.goneAt).length;
  const newCurrent = d.added.filter((x) => x.status !== "realized").length;
  const rebase = !first && newCurrent > Math.max(REBASE_NEW_MAX, Math.floor(onFile * REBASE_SHARE));
  if (rebase) f.lastRead.rebased = `${newCurrent} new companies at once against ${onFile} on file`;
  let news = 0;
  let added = 0;
  const held = new Map<string, PortfolioCo>();
  for (const c of f.companies) if (!held.has(c.companyId)) held.set(c.companyId, c);
  for (const it of d.added) {
    const site = it.site ?? null;
    const companyId = co.find(it.name, site) ?? co.create(it.name, site);
    if (!companyId) continue;
    // The same Merlin company already in this portfolio (another spelling): one holding.
    const was = held.get(companyId);
    if (was) {
      if (was.goneAt) delete was.goneAt;
      continue;
    }
    const rec: PortfolioCo = {
      companyId,
      name: it.name,
      ...(site ? { site } : {}),
      firstSeen: nowIso,
      source: { kind: "portfolio", url: read.url ?? (f.website ? `https://${f.website}/` : "") },
      ...(it.acquired ? { acquired: it.acquired } : {}),
      ...(it.deal ? { deal: it.deal } : {}),
      ...(it.stake ? { stake: it.stake } : {}),
      ...(it.status ? { status: it.status } : {}),
      ...(first ? { base: true as const } : {}),
    };
    // Past the per-read cap (or a re-baselined read): kept, never news.
    if (!first && it.status !== "realized") {
      if (rebase || news >= SIGNALS_PER_READ_MAX) rec.quiet = true;
      else news++;
    }
    f.companies.push(rec);
    held.set(companyId, rec);
    added++;
  }
  const inIt = holdings(f.companies);
  // An add-on's platform, only when the page names one already in this portfolio.
  for (const it of read.items) {
    if (it.deal !== "add-on" || !it.addOnTo) continue;
    const rec = inIt.of(it);
    const plat = inIt.named(it.addOnTo).find((c) => c.companyId !== rec?.companyId);
    if (rec && plat && !rec.platformOf) rec.platformOf = plat.companyId;
  }
  // Facts a page states later (a date, platform or add-on) fill gaps; nothing stated is ever taken away.
  for (const it of read.items) {
    const rec = inIt.of(it);
    if (!rec) continue;
    if (rec.goneAt) delete rec.goneAt;
    if (it.acquired && !rec.acquired) rec.acquired = it.acquired;
    if (it.deal && !rec.deal) rec.deal = it.deal;
    if (it.stake && !rec.stake) rec.stake = it.stake;
    // A status the page states now replaces the old one (a current company exits); one it no longer states is kept.
    if (it.status) rec.status = it.status;
  }
  const goneKeys = new Set(d.gone.map(foldFirm));
  let gone = 0;
  for (const c of f.companies) if (!c.goneAt && goneKeys.has(foldFirm(c.name))) (c.goneAt = nowIso), gone++;
  return { added, gone };
}

/** A press release's company, kept the same way (a source with its date). Used where a release states the deal. */
export function savePressHolding(s: Pick<State, "investors">, firmId: string, x: { name: string; site?: string; url: string; date?: string; deal?: "platform" | "add-on"; addOnTo?: string }, nowIso: string, co: CoResolve): boolean {
  const f = s.investors?.firms[firmId];
  if (!f) return false;
  const companyId = co.find(x.name, x.site ?? null) ?? co.create(x.name, x.site ?? null);
  if (!companyId || f.companies.some((c) => c.companyId === companyId)) return false;
  const plat = x.deal === "add-on" && x.addOnTo ? f.companies.find((c) => foldFirm(c.name) === foldFirm(x.addOnTo!)) : undefined;
  f.companies.push({
    companyId,
    name: x.name,
    ...(x.site ? { site: x.site } : {}),
    firstSeen: nowIso,
    source: { kind: "press", url: x.url, ...(x.date ? { date: x.date } : {}) },
    ...(x.date ? { acquired: x.date } : {}),
    ...(x.deal ? { deal: x.deal } : {}),
    ...(plat ? { platformOf: plat.companyId } : {}),
  });
  return true;
}

/* ---------- the investor graph (lib/investors/graph.ts, RN_INVESTOR_GRAPH=1) ---------- */

/** What one batch of graph discovery added: counts only. */
export interface GraphNoted {
  firms: number;
  mentions: number;
}

/** The backers a company's own site named (lib/investors/graph.ts backersOnSite), kept: each firm once, each mention once. */
export function noteSiteBackers(s: Pick<State, "investors">, companyId: string, backers: readonly SiteBacker[], url: string | undefined, nowIso: string): GraphNoted {
  const st = firmsOf(s);
  const res: GraphNoted = { firms: 0, mentions: 0 };
  const ix = indexOf(st);
  for (const b of backers) {
    const kept = keepFirm(st, { name: b.name, website: b.site ?? null }, "site", nowIso, newFirmId, ix);
    if (!kept) continue;
    if (kept.added) res.firms++;
    // A firm's own holding of this company is already on file: a mention adds nothing new, but is kept for the union.
    if (keepMention(st, companyId, { firmId: kept.id, at: nowIso, source: b.how === "press" ? "press" : "site", ...(url ? { url } : {}) })) res.mentions++;
  }
  return res;
}

/**
 * The co-investors a firm's portfolio page names on a company's card ("Co-invested with Harbor Pine Partners"), kept
 * after the read (savePortfolioRead links each card to its Merlin company): each co-investor a firm (source
 * "portfolio"), and a backer of that company.
 */
export function noteCoInvestors(s: Pick<State, "investors">, firmId: string, items: readonly PortfolioItem[], url: string | undefined, nowIso: string): GraphNoted {
  const st = firmsOf(s);
  const f = st.firms[firmId];
  const res: GraphNoted = { firms: 0, mentions: 0 };
  if (!f || !items.some((it) => it.coInvestors?.length)) return res;
  const inIt = holdings(f.companies);
  const ix = indexOf(st);
  for (const it of items) {
    if (!it.coInvestors?.length) continue;
    const rec = inIt.of(it);
    if (!rec) continue;
    for (const name of it.coInvestors) {
      const kept = keepFirm(st, { name, website: null }, "portfolio", nowIso, newFirmId, ix);
      if (!kept || kept.id === firmId) continue;
      if (kept.added) res.firms++;
      if (keepMention(st, rec.companyId, { firmId: kept.id, at: nowIso, source: "co-investor", ...(url ? { url } : {}) })) res.mentions++;
    }
  }
  return res;
}

/** The admin's starter list (lib/investors/graph.ts parseFirmCsv), kept: new firms added (source "import"), known ones filled. Counts only. */
export function importFirmRows(s: Pick<State, "investors">, rows: readonly FirmRow[], nowIso: string): { added: number; known: number } {
  const st = firmsOf(s);
  let added = 0;
  let known = 0;
  const ix = indexOf(st);
  for (const r of rows) {
    const kept = keepFirm(st, r, "import", nowIso, newFirmId, ix);
    if (!kept) continue;
    if (kept.added) added++;
    else known++;
  }
  return { added, known };
}
