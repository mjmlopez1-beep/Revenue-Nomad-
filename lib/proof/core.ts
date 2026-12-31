/**
 * Changes to State.proof that other parts of Merlin make: a client hidden, a case study taken away, an account closed. Kept apart
 * from ./store.ts so lib/table.ts and lib/cases can use it without loading a page's drawing code. Call these inside mutate.
 */
import { keepWas, spellingsOf } from "../evidence/scrub";
import { caseSlug, spent } from "./address";
import type { CasePub, ProofBook, ProofState } from "./types";

type S = { proof?: ProofState };

export const proofOf = (s: S): ProofState => (s.proof ??= { by: {}, spent: [], reports: [] });
export const bookIn = (s: S, memberId: string): ProofBook | undefined => s.proof?.by[memberId];
export const bookFor = (s: S, memberId: string): ProofBook => (proofOf(s).by[memberId] ??= { pages: [], spent: [] });

/** A free ending in this book: no other page has it, and none had it before. */
export const freeIn = (b: ProofBook, but?: CasePub) => (x: string) => !b.pages.some((p) => p !== but && p.slug === x) && !b.spent.includes(spent(x));
const giveUp = (b: ProofBook, slug: string) => {
  const h = spent(slug);
  if (!b.spent.includes(h)) b.spent.push(h);
};

/** The client is hidden now: an address that named them ends, with nothing that leads from it to the new one. */
export function hidePub(s: S, memberId: string, caseId: string): void {
  const b = bookIn(s, memberId);
  const p = b?.pages.find((x) => x.caseId === caseId);
  if (!b || !p?.named) return;
  giveUp(b, p.slug);
  p.named = false;
  p.slug = caseSlug({ client: null, measure: measureOf(p.snap), hide: { name: p.snap.clientName, site: p.snap.clientSite }, others: spellingsOf(p.snap) }, freeIn(b, p));
}
/** The case study is gone, or is about another client now: its page is gone and its address is never used again. */
export function dropPub(s: S, memberId: string, caseId: string): void {
  const b = bookIn(s, memberId);
  const p = b?.pages.find((x) => x.caseId === caseId);
  if (!b || !p) return;
  giveUp(b, p.slug);
  b.pages = b.pages.filter((x) => x !== p);
  if (!b.pages.length) delete b.home;
}
/** The same company, its name put right: its page stays at its address and says the name the new way. The rest waits for Publish, as any change does. */
export function renamePub(s: S, memberId: string, caseId: string, name: string): void {
  const p = bookIn(s, memberId)?.pages.find((x) => x.caseId === caseId);
  if (!p) return;
  const was = { ...p.snap };
  p.snap.clientName = name;
  keepWas(was, p.snap);
}
/** A member's own address goes: here now, at Cloudflare with the next look (./domains.ts hostTick). */
export function letHostGo(s: S, b: ProofBook): void {
  const h = b.host;
  delete b.host;
  if (h?.asked) (proofOf(s).off ??= []).push({ name: h.name, ...(h.front ? { id: h.front } : {}) });
}
/** Account closure: every page and what they were made of. Only the scrambled address stays, so nobody else is given it. */
export function forgetProof(s: S, memberId: string): void {
  const b = bookIn(s, memberId);
  if (!s.proof || !b) return;
  letHostGo(s, b);
  if (b.slug) {
    const h = spent(b.slug);
    if (!s.proof.spent.includes(h)) s.proof.spent.push(h);
    const at = `/proof/${b.slug}`;
    s.proof.reports = s.proof.reports.filter((r) => r.path !== at && !r.path.startsWith(`${at}/`));
  }
  delete s.proof.by[memberId];
}
/** Two records of one company folded into one, or a company removed: what a published page points to follows its case study. */
export function moveCompany(s: S, from: string, to: string | null): void {
  for (const b of Object.values(s.proof?.by ?? {}))
    for (const p of b.pages) {
      if (p.snap.companyId !== from) continue;
      if (to) p.snap.companyId = to;
      else (delete p.snap.companyId, delete p.snap.seatId);
    }
}

/** What a page's address says it is about: its first number, or what is different now. */
export function measureOf(c: CasePub["snap"]): string {
  return c.page?.nums?.[0]?.k || (c.page?.nums ? "" : c.outcomes[0]?.k) || c.page?.now || c.role || "";
}
