/**
 * The companies a member typed themselves, for their own top search (owner, Dec 30, 2026: a client added in Money was not found
 * there, and the search offered to add it). Each opens: its page on Merlin when it has one they can see, else the client in Money
 * or the case study it was typed on. Nobody else ever gets this list.
 */
import { clientNames } from "./moneyStore";
import { moneyOn } from "./pipeline";
import { caseCompanies, loadSeed, loadState, memberByToken, tableInternals as T } from "./table";

export interface OwnName {
  name: string;
  site?: string;
  /** Its public id. Absent: Merlin has no page for it that this member can open. */
  company?: string;
  client?: string;
  case?: string;
}

/** Null: signed out. */
export async function ownNamesFor(token: string | null, nowMs = Date.now()): Promise<OwnName[] | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  await T.prepare(seed, s);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const out: OwnName[] = moneyOn() ? clientNames(seed, s, me, nowMs).map(({ id, ...c }) => ({ ...c, client: id })) : [];
  const g = T.graph(seed, s);
  const open = (id: string | undefined) => (id && g.companies.has(id) && !T.identityHidden(g, s, T.memberIndex(seed, s), T.tracksOf(seed, s), me, id) ? { company: T.pubId(id) } : {});
  const theirs = caseCompanies(s, me.id);
  for (const c of s.evidence?.[me.id] ?? [])
    if (c.clientName?.trim()) out.push({ name: c.clientName.trim(), ...(c.clientSite ? { site: c.clientSite } : {}), ...open(c.companyId ?? theirs.get(c.id)), case: c.id });
  return out;
}
