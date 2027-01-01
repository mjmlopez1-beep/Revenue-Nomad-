/**
 * Who opened a private case study link a member sent them (lib/caseShare), for that member alone: the name is the one they typed when they
 * made the link, so it is nobody's guess and takes none of a month's names. Read from the member's own links and nothing else: no other
 * member's link, and no visit to a website or a profile. Their address is only in the member's own mail link.
 *
 * The name stands for the first reader of a link alone. Merlin can't tell who a second one is, so their days are kept apart (`others`).
 */
import { labelOut } from "../evidence/label";
import type { State } from "../table";
import { CASE_SHARE_KEEP, followUpHref, forwardLine, type ShareLink } from "../caseShare/types";
import { isFreeMail } from "../google/types";
import { VISITORS_KEEP_DAYS, dayOf, hostOf } from "./core";

export interface LinkPerson {
  key: string;
  /** As the member typed them. */
  name: string;
  company: string | null;
  /** The row of that company on this member's list (LookingRow.key), when it is there by name. */
  row: string | null;
  /** One per link: the case study, the days its first reader opened it, the days anyone else with the link did, the newest first, and "1 new reader: likely forwarded". */
  opened: { study: string; days: string[]; others: string[]; forwarded: string | null }[];
  /** Opens the member's own email to them, when they gave an address. */
  write: string | null;
}

/** The domain an address or a typed company stands for, or null: a personal mailbox says nothing of a company. */
const siteOf = (l: ShareLink): string | null => {
  const typed = l.to.company && /\.[a-z]{2,}$/i.test(l.to.company) ? hostOf(l.to.company) : null;
  const mail = l.to.email?.split("@")[1] ?? "";
  return typed ?? (mail && !isFreeMail(mail) ? hostOf(mail) : null);
};
const plain = (x: string) => x.trim().toLowerCase().replace(/\s+/g, " ");
const studyOf = (s: State, member: string, l: ShareLink): string => {
  const c = s.evidence?.[member]?.find((x) => x.id === l.caseId);
  // Also the subject of the member's email to that reader (followUpHref), so a hidden client is not in it.
  if (c && (!c.clientNamed || l.hideClient)) return `case study about ${((x) => x.charAt(0).toLowerCase() + x.slice(1))(labelOut(c))}`;
  return c?.clientName ? `${c.clientName} case study` : c?.title || "Case study";
};

/** `refOf`: the key of a company's row by its website, or null when it is not on their list by name. */
export function peopleByLink(s: State, member: string, file: { host: ReadonlyMap<string, string> }, g: { companies: ReadonlyMap<string, { name: string }> }, refOf: (host: string) => string | null, nowMs = Date.now()): LinkPerson[] {
  const links = (s.caseShare?.[member] ?? []).filter((l) => l.opens.length).slice(0, CASE_SHARE_KEEP.links);
  if (!links.length) return [];
  const from = dayOf(nowMs, VISITORS_KEEP_DAYS);
  let named: Map<string, string[]> | null = null;
  /** Every website on file under a typed name. */
  const hostsNamed = (name: string): string[] => {
    if (!named) {
      named = new Map();
      for (const [host, id] of file.host) {
        const n = g.companies.get(id)?.name;
        if (n) named.set(plain(n), [...(named.get(plain(n)) ?? []), host]);
      }
    }
    return named.get(plain(name)) ?? [];
  };
  const out = new Map<string, LinkPerson>();
  for (const l of links) {
    const daysBy = (first: boolean) => [...new Set(l.opens.filter((o) => (o.r === 0) === first).map((o) => dayOf(Date.parse(o.at))))].filter((d) => d > from).sort((a, b) => b.localeCompare(a));
    const [days, others] = [daysBy(true), daysBy(false)];
    if (!days.length && !others.length) continue;
    const company = l.to.company ?? null;
    const site = siteOf(l);
    const who = `${plain(l.to.name)} ${plain(company ?? site ?? l.to.email ?? "")}`;
    const p = out.get(who) ?? out.set(who, { key: l.id, name: l.to.name, company, row: null, opened: [], write: null }).get(who)!;
    p.row ??= [...(site ? [site] : []), ...(company ? hostsNamed(company) : [])].map(refOf).find((x) => !!x) ?? null;
    const study = studyOf(s, member, l);
    p.opened.push({ study, days, others, forwarded: forwardLine(l.readers.length - 1) });
    p.write ??= followUpHref({ email: l.to.email ?? null, caseTitle: study });
  }
  const last = (o: LinkPerson["opened"][number]): string => ((o.days[0] ?? "") > (o.others[0] ?? "") ? o.days[0] : o.others[0]);
  return [...out.values()].map((p) => ({ ...p, opened: p.opened.sort((a, b) => last(b).localeCompare(last(a))) })).sort((a, b) => last(b.opened[0]).localeCompare(last(a.opened[0])) || a.name.localeCompare(b.name));
}
