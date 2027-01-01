/**
 * Where a row of the member's own file is, on Merlin (lib/paths/index.ts contactsOf reads every row through this, and
 * so does lib/paths/opens.ts, so "which company is this person at" has one answer): the company by the email's website
 * first, else its exact name (lib/google/compute.ts), and a row with neither by its profile link alone (linkMatch),
 * never by a name.
 *
 * No table import: lib/table.ts reads the companies a warm path opens through lib/paths/opens.ts, which reads this.
 */
import { matchDomain, matchOrg, type Directory } from "../google/compute";
import { workDomain } from "../google/types";
import { cleanPersonName } from "../personName";
import type { World } from "./find";
import { personKey } from "./match";
import type { ContactRow, LinkedInRow } from "./types";

/**
 * People you know and ways in are on (RN_PATHS, on unless set to "off"). They need no Google: the
 * member's LinkedIn file and contacts CSV are sources of their own. Google's part is Your network's
 * (networkOn, RN_GOOGLE=1).
 */
export const pathsOn = () => process.env.RN_PATHS !== "off";

/** A name as it reads: pronouns, nicknames and credentials out ("Pat Sample, CPA" is Pat Sample). */
export const shownName = (raw: string) => {
  const c = cleanPersonName(raw);
  // Never a stray quote or possessive from a page around what is left ("Tosh'", owner beta 2026-12-04).
  return "name" in c ? c.name : raw.replace(/\s+/g, " ").trim().replace(/^['‘’"“”`]+/u, "").replace(/['’]s$/iu, "").replace(/['‘’"“”`]+$/u, "");
};

/**
 * Where a connection with no company and no email is, by their profile link alone (never their
 * name): the same LinkedIn profile as person records on file (a leader, a decision maker, who hired
 * for a seat) or as a member's own profile. Their company when those records are at exactly one
 * company, else none (the records still give their ways in, lib/paths/find.ts leadersOfContact);
 * the member when the profile is a member's. Nobody in California by their own location (the
 * world leaves their links out), never the member themself. Only the place is taken from the
 * records: their name, title, email and LinkedIn cells keep their own locks, and the contact keeps
 * the member's own words (the name in their file, and no title).
 */
export function linkMatch(w: World, slug: string, selfId: string, nameKey?: string): { companyId: string | null; member: string | null } | null {
  if (w.caSlugs.has(slug)) return null;
  const recs = w.leadersBySlug.get(slug) ?? [];
  const mem = w.memberBySlug.get(slug) ?? null;
  const member = mem && mem !== selfId ? mem : null;
  if (!recs.length && !member) return null;
  const at = new Set(recs.map((l) => l.companyId));
  // The same profile link on records at more than one company: the file's name settles it when it is the name on exactly one of them.
  // Never the name alone: a row is placed only through its profile link.
  if (at.size > 1 && nameKey) {
    const named = new Set(recs.filter((l) => l.nameKey === nameKey).map((l) => l.companyId));
    if (named.size === 1) return { companyId: [...named][0], member };
  }
  return { companyId: at.size === 1 ? [...at][0] : null, member };
}

/** The member's own work website, which is never a company they "know someone at". */
export function ownDomains(email: string): Set<string> {
  const own = new Set<string>();
  const d = (email.split("@")[1] ?? "").toLowerCase();
  if (d && workDomain(email, new Set())) own.add(d);
  return own;
}

export interface Placed {
  name: string;
  email: string | null;
  companyId: string | null;
  /** The member they are (by their email, or their own profile link). */
  member: string | null;
  /** Placed by the profile link alone (a row with no company and no email). */
  link: boolean;
  /** Their key among the member's people (KnownPersonView.key). */
  key: string;
}

/** A row's key among the member's people, from a Connections.csv and from their own contacts CSV. */
export const linkedInRowKey = (r: LinkedInRow) => `l:${r.u ?? `${shownName(`${r.f} ${r.l}`)}|${r.c ?? ""}`}`;
export const contactRowKey = (r: ContactRow) => `c:${r.e ?? `${shownName(r.n).toLowerCase()}|${(r.c ?? "").toLowerCase()}`}`;

/** One row of the member's Connections.csv, placed. */
export function placeConnection(w: World, dir: Directory, own: Set<string>, selfId: string, r: LinkedInRow): Placed {
  const name = shownName(`${r.f} ${r.l}`);
  const email = r.e ?? null;
  const dom = email ? workDomain(email, own) : null;
  let companyId = (dom ? matchDomain(dir, dom) : null) ?? matchOrg(dir, r.c);
  let member = email ? (w.memberByEmail.get(email) ?? null) : null;
  const link = !r.c && !email && r.u ? linkMatch(w, r.u, selfId, personKey(name) ?? undefined) : null;
  if (link) {
    companyId = link.companyId;
    member = link.member;
  }
  return { name, email, companyId, member, link: !!link, key: linkedInRowKey(r) };
}

/** One row of the member's own contacts CSV, placed. */
export function placeContact(w: World, dir: Directory, own: Set<string>, r: ContactRow): Placed {
  const name = shownName(r.n);
  const email = r.e ?? null;
  const dom = email ? workDomain(email, own) : null;
  const companyId = (dom ? matchDomain(dir, dom) : null) ?? (r.c ? matchOrg(dir, r.c) : null);
  const member = email ? (w.memberByEmail.get(email) ?? null) : null;
  return { name, email, companyId, member, link: false, key: contactRowKey(r) };
}
