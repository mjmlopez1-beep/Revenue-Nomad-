/**
 * Pages and actions in the top bar's search (GlobalSearch.tsx): "settings" finds Settings, "invite"
 * Invite a fractional, "add company" Add a company. They list above companies. A word that names a
 * page or an action, a US state, or a number is never offered as a company to add.
 */
import { fold, isStateName } from "../model";

/** A page or an action the box can open. `key` is the rail's item key (navModel.ts navItems2), or "act:..." for an action. */
export type PageLink = { key: string; label: string; sub?: string };

/** The actions, with the words that find them. */
export const SEARCH_ACTIONS: (PageLink & { words: string[] })[] = [
  { key: "act:add", label: "Add a company", sub: "Add what you know and earn credits", words: ["add", "add company", "add a company", "new company", "add a seat", "add seat"] },
  { key: "act:invite", label: "Invite a fractional", sub: "Send a fellow fractional a link to Merlin", words: ["invite", "invite a fractional", "refer", "referral"] },
];

/** More words for each page (by its rail key), besides its own name. */
const PAGE_WORDS: Record<string, string[]> = {
  today: ["home"],
  // "find" was Find's page (retired 2026-12-15): Companies has its search now.
  companies: ["companies", "target companies", "targets", "find", "search companies"],
  people: ["people", "contacts"],
  engagements: ["seats"],
  radar: ["crystal ball", "lookalikes", "companies like my clients"],
  hiring: ["hiring now", "open roles", "jobs"],
  warm: ["warm paths", "paths", "network", "intros"],
  pipeline: ["pipeline", "deals"],
  proposals: ["proposals", "proposal"],
  contracts: ["contracts", "contract", "signatures"],
  evidence: ["evidence bank", "case studies"],
  fractionals: ["fractionals", "peers", "community"],
  referrals: ["referrals", "referred"],
  messages: ["messages", "inbox"],
  alerts: ["workflows", "alerts", "notifications"],
  agent: ["agent access"],
  rates: ["rate benchmarks", "rates", "benchmarks"],
  credits: ["credits", "credit", "usage", "billing", "plan", "upgrade"],
  settings: ["settings", "account", "profile", "preferences", "connections"],
  metrics: ["pilot metrics"],
};

const wordsOf = (v: string) => fold(v).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Every typed word starts a word of one of these names ("set" finds Settings, "add comp" Add a company). */
function hits(q: string, names: string[]): boolean {
  const typed = wordsOf(q);
  if (!typed.length || typed.join("").length < 3) return false;
  return names.some((n) => {
    const ws = wordsOf(n);
    return typed.every((t) => ws.some((w) => w.startsWith(t)));
  });
}

/** The pages and actions the text finds, pages first, at most 3. `pages`: the pages this member has. */
export function pageMatches(text: string, pages: PageLink[]): PageLink[] {
  const out: PageLink[] = [];
  for (const p of pages) if (hits(text, [p.label, ...(PAGE_WORDS[p.key] ?? [])])) out.push(p);
  for (const a of SEARCH_ACTIONS) if (hits(text, [a.label, ...a.words])) out.push(a);
  return out.slice(0, 3);
}

/**
 * The names of Merlin's own pages and actions, for telling a page word from a company name. Only
 * words no member means as a company: a common word that is also a company's name ("Upgrade",
 * "Find", "Home") still offers Add.
 */
const VOCAB = new Set(
  [
    "settings", "account settings", "pipeline", "credits", "credits and usage", "billing", "invite", "invite a fractional", "add", "add company", "add a company",
    "proposal", "proposals", "contracts", "messages", "workflows", "alerts", "notifications", "warm paths", "crystal ball", "rate benchmarks", "evidence bank",
    "hiring now", "open roles", "target companies", "agent access", "pilot metrics", "seats", "people", "companies", "fractionals", "my network", "your seats",
  ].map((w) => fold(w)),
);

/** The text names a page or an action ("settings", "pipeline", "add company"), whatever the member's plan. */
export const isPageWord = (text: string): boolean => {
  const t = fold(text).trim().replace(/\s+/g, " ");
  return VOCAB.has(t) || VOCAB.has(t.replace(/s$/, "")) || VOCAB.has(`${t}s`);
};

/** Not a company to offer to add: a page or action word, a US state, or a number. */
export const notACompany = (text: string): boolean => {
  const t = text.trim();
  return !t || isPageWord(t) || isStateName(t) || /^[\d\s,.$%#+-]+$/.test(t);
};
