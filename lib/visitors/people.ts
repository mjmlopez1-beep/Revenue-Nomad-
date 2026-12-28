/**
 * Who opened a private case study link a member sent them (lib/caseShare), for that member alone: the name is the one they typed when they
 * made the link, so it is nobody's guess and takes none of a month's names. Read from the member's own links and nothing else: no other
 * member's link, and no visit to a website or a profile. Their address is only in the member's own mail link.
 */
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
  /** One per link: the case study, the days it was opened, the newest first, and "1 new reader: likely forwarded". */
  opened: { study: string; days: string[]; forwarded: string | null }[];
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
    const days = [...new Set(l.opens.map((o) => dayOf(Date.parse(o.at))))].filter((d) => d > from).sort((a, b) => b.localeCompare(a));
    if (!days.length) continue;
    const company = l.to.company ?? null;
    const site = siteOf(l);
    const who = `${plain(l.to.name)} ${plain(company ?? site ?? l.to.email ?? "")}`;
    const p = out.get(who) ?? out.set(who, { key: l.id, name: l.to.name, company, row: null, opened: [], write: null }).get(who)!;
    p.row ??= [...(site ? [site] : []), ...(company ? hostsNamed(company) : [])].map(refOf).find((x) => !!x) ?? null;
    const study = studyOf(s, member, l);
    p.opened.push({ study, days, forwarded: forwardLine(l.readers.length - 1) });
    p.write ??= followUpHref({ email: l.to.email ?? null, caseTitle: study });
  }
  return [...out.values()].map((p) => ({ ...p, opened: p.opened.sort((a, b) => b.days[0].localeCompare(a.days[0])) })).sort((a, b) => b.opened[0].days[0].localeCompare(a.opened[0].days[0]) || a.name.localeCompare(b.name));
}
