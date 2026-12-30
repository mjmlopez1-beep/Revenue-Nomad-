/** The headlines of Fractionals and Referrals, and the lines under them. Pure, so the checks read them (scripts/test-commpages.mts). */
import { formerLine } from "@/lib/formerName";
import { REFER_STATUS_WORDS, type LeadRec, type ReferredRec } from "@/lib/peersCore";
import type { FxView } from "../../../fractionalsModel";
import { doorsHead } from "./doors";

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** The page's one headline: what the member is looking at, with its own count. */
export function fractionalsHead(x: { view: FxView | "connected"; doors: number; rows: number; scoped: boolean; connected: number | null }): string {
  if (x.view === "connected") return x.connected ? `You're connected with ${plural(x.connected, "fractional")}.` : x.connected === 0 ? "You're not connected with a fractional yet." : "Your connections";
  if (!x.scoped && x.doors) return doorsHead(x.doors);
  if (!x.scoped || !x.rows) return "Meet other fractionals.";
  const one = x.rows === 1;
  const n = plural(x.rows, "fractional");
  if (x.view === "same") return `${n} ${one ? "works" : "work"} with your kind of company.`;
  if (x.view === "know") return `${n} ${one ? "is" : "are"} in your contacts.`;
  if (x.view === "passed") return `${n} referred you a company.`;
  return `${n} ${one ? "matches" : "match"} your search.`;
}

export const an = (w: string) => (/^[aeiou]/i.test(w) || /^(SVP|HR|MD)\b/.test(w) ? "an" : "a");
/** A company the member can name, else described by what they may see ("A Fintech company"). */
export const coOf = (l: { name: string | null; kind: string | null }) => l.name ?? (l.kind ? `${an(l.kind) === "an" ? "An" : "A"} ${l.kind}` : "A company");
export const low = (t: string) => (/^An? /.test(t) ? t[0].toLowerCase() + t.slice(1) : t);

/** The page's one headline: what is waiting, else what was just taken, else that nothing is. */
export function referralsHead(x: { leads: { who: { first: string } }[]; asks: { with: { first: string } }[]; taken: { name: string | null; kind: string | null } | null }): string {
  if (x.taken) return `${coOf(x.taken)} is in your pipeline.`;
  if (x.leads.length > 1) return `${x.leads.length} companies were referred to you.`;
  if (x.leads.length) return `${x.leads[0].who.first} referred a company to you.`;
  if (x.asks.length > 1) return `${x.asks.length} fractionals want to pitch with you.`;
  if (x.asks.length) return `${x.asks[0].with.first} wants to pitch with you.`;
  return "No referrals are waiting for you.";
}
/** Under You referred: the last one that paid, else how many went out. */
export function referredHead(sent: Pick<LeadRec, "credited" | "who" | "at" | "answeredAt">[], n: number): string {
  const paid = sent.filter((l) => (l.credited ?? 0) > 0).sort((a, b) => (b.answeredAt ?? b.at).localeCompare(a.answeredAt ?? a.at))[0];
  if (paid) return `${paid.who.first} took your referral. You earned ${plural(paid.credited!, "credit")}.`;
  return n ? `You referred ${plural(n, "company", "companies")}.` : "Refer a company that isn't your fit.";
}
/** Where a referral the member sent stands, in one line. */
export const referredLine = (l: Pick<ReferredRec, "status" | "first" | "at">, ago: (iso: string) => string): string =>
  l.status === "pipeline" ? formerLine(`In ${l.first}'s pipeline`) : l.status === "sent" ? `Sent ${ago(l.at)}` : l.status === "expired" ? "The link expired" : l.status === "off" ? "The link is turned off" : REFER_STATUS_WORDS[l.status];
/** "today", "yesterday", "5 days ago". */
export function daysAgo(iso: string, now = Date.now()): string {
  const d = Math.max(0, Math.floor((now - Date.parse(iso)) / 86_400_000));
  return d === 0 ? "today" : d === 1 ? "yesterday" : `${d.toLocaleString("en-US")} days ago`;
}
