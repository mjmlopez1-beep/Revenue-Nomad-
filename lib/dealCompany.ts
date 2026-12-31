/**
 * "Change company" on a deal (owner, Dec 30, 2026): the deal was put under the wrong name, and moves to the right company with its
 * price, dates, terms, history, notes and people. A won deal's client in Money goes with it. The wrong company goes, or takes the
 * right name, by lib/companyFix.ts. A signed paper stays where it was signed, and the deal goes on showing it (`papersAt`).
 *
 * Two open deals at one company, or two clients, are never made one here: the member is told, and picks.
 */
import { ownCompany, dropWrong, nameAnew, type Fixed } from "./companyFix";
import { hiddenInCases, namedToday, tallyNamed } from "./cases/named";
import type { BookClient } from "./moneyTypes";
import { sharedName } from "./clientNames";
import { hostOf } from "./companyDirectory";
import { OWN_SITE } from "./siteNeeded";
import { nameIn, whoIs } from "./moneyBook";
import { MONEY_LIMITS, NO, SAY } from "./moneyWords";
import * as P from "./pipeline";
import { tableInternals as T, type Member, type Seed, type State } from "./table";

/** The client in Money a won deal is, as it was, for Undo. */
export type ClientWas = Pick<BookClient, "id" | "name"> & Partial<Pick<BookClient, "companyId" | "site" | "made">>;
export interface Moved {
  fixed?: Fixed;
  client?: ClientWas;
}
export interface OnFileNow {
  sure(name: string, site: string | undefined): string | null;
  open(company: unknown): string | null;
  nameOf(companyId: string): string | null;
}

const refuse = (say: string): { no: string } => ({ no: say });

/** The deal is at the company the member named. `run` makes the deal's own change, with its Undo. */
export function changeCompany(seed: Seed, s: State, me: Member, log: P.PipelineLog, e: P.PipelineEntry, on: OnFileNow, raw: { name?: unknown; site?: unknown; company?: unknown }, nowMs: number): { say: string; undo?: Moved } | { no: string } {
  const v = whoIs({ name: raw.name, site: raw.site });
  if (!v || !nameIn(raw.name) || (raw.site && !hostOf(String(raw.site)))) return refuse(NO.name);
  if (raw.site && !v.site) return refuse(OWN_SITE);
  if (v.name.length > MONEY_LIMITS.name) return refuse(NO.nameLong);
  const from = e.companyId;
  const was = on.nameOf(from) ?? "This deal";
  const book = s.money?.[me.id];
  const client = e.stage === "won" ? book?.clients.find((c) => c.dealId === e.id || c.terms.some((t) => t.deal === e.id)) : undefined;
  const said = raw.company ? on.open(raw.company) : null;
  if (raw.company && !said) return refuse(NO.offMerlin);
  let to = said ?? on.sure(v.name, v.site);
  if (to === from) return { say: "Nothing to change." };
  if (to) {
    if (P.isOpen(e.stage) && P.otherOpen(log, { ...e, companyId: to })) return refuse(NO.otherDeal(on.nameOf(to) ?? v.name));
    if (client && book!.clients.some((c) => c !== client && c.companyId === to)) return refuse(NO.other(on.nameOf(to) ?? v.name));
  }
  const made = e.made === from || client?.made === from;
  const own = ownCompany(s, seed, me.id, from, made);
  const undo: Moved = {};
  const known = to ? on.nameOf(to) : null;
  // Hidden in a case study of theirs, and Merlin has no such company: it is not added, and a deal is with one that is.
  if (!to && hiddenInCases(s, me.id)(v.name, v.site)) return refuse(NO.hidden(v.name));
  // A made-up account's names go on no list others see, as in Money (table.ts namesForReal).
  if (!to && !T.namesForReal(seed.members, s, me.id)) return refuse(NO.practice);
  if (!to && own) {
    const fixed = nameAnew(seed, s, from, v.name, v.site);
    if (fixed) {
      undo.fixed = fixed;
      to = from;
    }
  }
  if (!to) {
    const put = T.nameCompanies(seed, s, me.id, [{ name: v.name, ...(v.site ? { site: v.site } : {}) }], nowMs, namedToday(s, me.id, nowMs));
    tallyNamed(s, me.id, put.n, nowMs);
    if (put.made[0]) to = e.made = put.made[0];
    else {
      // On file by that name with no website: it took the one typed here, and it is the one meant.
      to = put.n ? on.sure(v.name, undefined) : null;
      if (!to) return refuse(sharedName(v.name, v.site) ? NO.company : NO.site);
      if (P.isOpen(e.stage) && P.otherOpen(log, { ...e, companyId: to })) return refuse(NO.otherDeal(on.nameOf(to) ?? v.name));
      if (client && book!.clients.some((c) => c !== client && c.companyId === to)) return refuse(NO.other(on.nameOf(to) ?? v.name));
      if (to !== from) delete e.made;
    }
  } else if (to !== from) delete e.made;
  if (client) {
    undo.client = { id: client.id, name: client.name, ...(client.companyId ? { companyId: client.companyId } : {}), ...(client.site ? { site: client.site } : {}), ...(client.made ? { made: client.made } : {}) };
    client.name = known ?? v.name;
    client.companyId = to;
    if (v.site) client.site = v.site;
    else delete client.site;
    if (e.made) client.made = e.made;
    else if (to !== from) delete client.made;
  }
  if (to !== from) {
    e.companyId = to;
    // The seat is at the company it was at.
    delete e.seatId;
    if ([...(s.proposals ?? []), ...(s.documents ?? [])].some((x) => x.memberId === me.id && x.companyId === from)) e.papersAt = e.papersAt ?? from;
    if (own) undo.fixed = dropWrong(s, me.id, from) ?? undefined;
  }
  e.updatedAt = new Date(nowMs).toISOString();
  return { say: SAY.company(was, known ?? v.name), undo };
}

/** Undo of the client's side. One that was changed again since stays. */
export function putClient(s: State, memberId: string, was: ClientWas, now: string): void {
  const c = s.money?.[memberId]?.clients.find((x) => x.id === was.id);
  if (!c || c.companyId !== now) return;
  for (const k of ["companyId", "site", "made"] as const) delete c[k];
  Object.assign(c, was);
}
