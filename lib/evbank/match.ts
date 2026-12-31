/**
 * Which companies in a member's Pipeline a case study fits (RN_EVBANK), on every plan. The rules are Evidence Bank's own
 * (lib/evidence/match.ts): function, size, industry and an open role now. No model is asked. A company shows with a reason that is on
 * file, and without one it does not show. Never a client of theirs, a deal that is over, a company whose name they can't see, or the
 * company the case study is about.
 */
import type { ShareLink } from "../caseShare/types";
import { companyFactsIn, usable } from "../evidence/store";
import { scoreCase } from "../evidence/match";
import type { EvidenceCase } from "../evidence/types";
import type { PipelineEntry } from "../pipeline";
import { hireSay, roleWork } from "../roleWork";
import { tableInternals as T, type Member, type Seed, type State } from "../table";
import { coKey, type Deals } from "./deals";
import { firstOf } from "./words";

/** What a note may say Merlin saw there. */
export interface Need {
  /** The one open role's title, or null: there are more, or it has none. */
  title: string | null;
  /** "a fractional VP Sales", "a contract Head of Sales". */
  say: string | null;
  n: number;
  fn: string;
}
export interface Fit {
  caseId: string;
  deal: string;
  co: string;
  company: string;
  person: { name: string; first: string; role: string | null } | null;
  /** "Hiring a fractional VP Sales", "Same size and industry". */
  why: string;
  need: Need | null;
}
interface Scored extends Fit {
  rank: number;
}

const an = (w: string) => (/^[aeiou]/i.test(w) && !/^(one|uni|use|eu)/i.test(w) ? "an" : "a");

function needAt(seed: Seed, s: State, companyId: string, fn: string): Need | null {
  if (!fn) return null;
  const g = T.graph(seed, s);
  const tracks = T.tracksOf(seed, s);
  const open = [...g.engagements.values()].filter((e) => e.companyId === companyId && T.live(e, s, "function") === fn && T.hiringRole(g, e, s, tracks));
  const title = open.length === 1 ? T.live(open[0], s, "role")?.replace(/\s+/g, " ").trim() || null : null;
  return open.length ? { title, say: title && hireSay(title, roleWork(title, T.live(open[0], s, "type")), an), n: open.length, fn } : null;
}
export const needWords = (n: Need): string => (n.n > 1 ? `Hiring for ${n.n} ${n.fn} roles` : n.say ? `Hiring ${n.say}` : `Hiring in ${n.fn}`);
/** The reason, or null: nothing on file worth saying. */
function whyOf(same: readonly string[], need: Need | null): string | null {
  if (need) return needWords(need);
  const has = (x: string) => same.includes(x);
  if (has("Same industry") && has("Same size")) return "Same size and industry";
  if (has("Same industry") && has("Similar size")) return "Same industry, similar size";
  if (has("Same industry")) return "Same industry";
  if (has("Founder-led") || has("Same problem: founder-led sales")) return "Founder-led sales too";
  if (has("Same size")) return "Same size";
  return null;
}
/** Who the note goes to: the one the deal is with, else the first person on it. */
function personOf(e: PipelineEntry): Fit["person"] {
  const p = e.to.name ? { name: e.to.name, role: e.to.role ?? null } : e.people?.find((x) => x.name);
  return p?.name ? { name: p.name, first: firstOf(p.name), role: p.role ?? null } : null;
}
/** The case study went to this deal already: a link of it, made for that company. */
const sentTo = (links: readonly ShareLink[], caseId: string, name: string, deals: Deals, companyId: string) =>
  links.some((l) => l.caseId === caseId && !l.many && !!l.to.company && (coKey(l.to.company) === coKey(name) || deals.find(l.to.company)?.id === companyId));

/** By case study, the best first. `skip`: case studies the plan keeps shut. */
export function fitsOf(seed: Seed, s: State, me: Member, deals: Deals, skip: ReadonlySet<string> = new Set()): Map<string, Fit[]> {
  const links = s.caseShare?.[me.id] ?? [];
  const cases: EvidenceCase[] = (s.evidence?.[me.id] ?? []).filter((c) => usable(c) && !skip.has(c.id));
  const own = T.memberOwnCompanyIds(seed, s, me.id);
  const out = new Map<string, Fit[]>();
  if (!cases.length) return out;
  const about = new Set(cases.flatMap((c) => [c.companyId ?? "", coKey(c.clientName ?? "")]).filter(Boolean));
  const seen = new Set<string>();
  const rows = deals.open.filter(({ e, name }) => !e.never && !own.has(e.companyId) && !about.has(e.companyId) && !about.has(coKey(name)) && !seen.has(e.companyId) && !!seen.add(e.companyId));
  for (const c of cases) {
    const got: Scored[] = [];
    for (const { e, name } of rows) {
      if (sentTo(links, c.id, name, deals, e.companyId)) continue;
      const f = companyFactsIn(seed, s, e.companyId);
      if (!f) continue;
      const x = scoreCase(c, f);
      const need = needAt(seed, s, e.companyId, c.fn);
      const why = x.match.label === "Different" && !need ? null : whyOf(x.match.same, need);
      if (!why) continue;
      const person = personOf(e);
      got.push({ caseId: c.id, deal: e.id, co: T.pubId(e.companyId), company: name, person, why, need, rank: (need ? 100 : 0) + (x.max ? (x.points / x.max) * 50 : 0) + (person ? 10 : 0) });
    }
    if (got.length) out.set(c.id, got.sort((a, b) => b.rank - a.rank || a.company.localeCompare(b.company)).map(({ rank: _r, ...r }) => r));
  }
  return out;
}
/** The case study to lead with: the most companies, then the one made last. */
export function leadCase(fits: ReadonlyMap<string, Fit[]>, order: readonly { id: string; updatedAt: string }[]): string | null {
  return [...order].filter((c) => fits.get(c.id)?.length).sort((a, b) => fits.get(b.id)!.length - fits.get(a.id)!.length || b.updatedAt.localeCompare(a.updatedAt))[0]?.id ?? null;
}
