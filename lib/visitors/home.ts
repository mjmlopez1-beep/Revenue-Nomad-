/**
 * Who's looking on Home (RN_LOOK_HOME; app/post/ui3/look2/HomeCard.tsx): a lead above everything, then one card at most between Today and
 * Your targets. What there is to say (newsOf) and what there is to ask for (offerOf) is decided here, from what is stored. Which one shows,
 * beside the path's next step, is app/post/ui3/look2/slot.ts.
 *
 * Every number is days, visits (one address a member a day, store.ts) or companies. The member's own visits are in none of them.
 * Visits are counted from the day RN_LOOK_HOME came on, companies from before it: `visits` is 0 beside companies in those first days, and
 * the card then says the companies alone (look2/HomeCard.tsx Counts).
 */
import { lookHomeOn } from "./env";
import { usable } from "../evidence/store";
import { casesOn } from "../cases/flag";
import { waitsOnMember } from "../dealNext";
import { lateHidden } from "../pipeline";
import { namesAway } from "../policy/names";
import type { LeadView } from "../proof/leads";
import { loadSeed, loadState, tableInternals, type Member, type State, zoneOf, firstDayIn, home4For } from "../table";
import { awayOf, mayOffer, type Offer } from "./asks";
import { dayOf } from "./core";
import { bookOf, openLead, openLeads } from "./lead";
import type { LookingRow, LookingView, VisitorFacts } from "./read";
import { reachAt } from "./reach";
import { flushVisitors, visitorsPool } from "./store";

const DAY = 86_400_000;
/** The days Home counts. */
export const HOME_DAYS = 30;
/** A website that sent nothing for so long, after it had. */
export const SILENT_DAYS = 14;

export interface HomeCounts {
  /** One a day from the day Merlin began to count, HOME_DAYS at most, the oldest first. `named`: of a company Merlin could name. */
  days: { day: string; n: number; named: number }[];
  visits: number;
  /** The day the counting began, while that is fewer than HOME_DAYS ago. */
  since: string | null;
  /** In HOME_DAYS, whenever the counting began. */
  companies: number;
}
export type HomeCardData =
  /** `step`: "Write to Dana", said only when that note has somewhere to go (reach.ts). Without it the company's page is the step. */
  | { is: "company"; row: LookingRow; step?: string }
  | { is: "proof"; studies: string[]; name: string }
  | { is: "rest" }
  | { is: "site" }
  | { is: "silent"; website: string; since: string }
  | { is: "quiet"; where: "site" | "proof" | "all"; link: string | null };
/** The row their list has (lib/proof/leads.ts): a locked company, the deal it moved and its Undo with it. `waiting`: how many wait for an answer, this one too. */
export type HomeLead = LeadView & { waiting: number };
export interface HomeNew {
  lead: HomeLead | null;
  /** News: what looked at them. */
  card: HomeCardData | null;
  /** What to ask for. Which of the two shows, beside the path's next step, is slot.ts. */
  offer: HomeCardData | null;
  counts: HomeCounts;
}

/** A company that fits first, then one that read the pricing, then the most days this week, then the latest. */
export const byInsight = (a: LookingRow, b: LookingRow): number => {
  const priced = (r: LookingRow) => !!r.days?.some((d) => d.pages.includes("pricing"));
  return Number(!!b.fits) - Number(!!a.fits) || Number(priced(b)) - Number(priced(a)) || (b.dayCount ?? 0) - (a.dayCount ?? 0) || b.latest!.localeCompare(a.latest!) || (a.key < b.key ? -1 : 1);
};
export interface HomeIn {
  /** News of the last HOME_DAYS, without a company that Home speaks for already: the lead's own, and one whose reply waits in Follow up. */
  rows: LookingRow[];
  /** There was one, and Home speaks for it already. */
  only: boolean;
  studies: string[];
  proofOn: boolean;
  proofReady: boolean;
  /** Members may add a website, and what theirs is. */
  sites: boolean;
  websites: Pick<LookingView["places"][number], "website" | "on" | "heard" | "settled">[];
  /** Somewhere else is looked at already: their Revenue Nomad profile, or a link they sent. */
  ready: boolean;
  visits: { site: number; profile: number; proof: number };
  link: string | null;
  name: string;
  away: Record<string, string>;
  /** Their time zone: a day is their own. */
  zone?: string;
}
/** What there is to say: a company that looked, a website that went quiet, or visits from nobody Merlin could name. */
export function newsOf(x: HomeIn, nowMs: number): HomeCardData | null {
  const best = [...x.rows].sort(byInsight)[0];
  if (best) return { is: "company", row: best };
  const silent = x.websites.find((w) => w.on && w.heard && w.heard <= dayOf(nowMs, SILENT_DAYS));
  if (silent) {
    // Heard again since they said Not now: this is another silence, and news.
    const { silent: said, ...others } = x.away;
    return mayOffer("silent", said && silent.heard! > said.slice(0, 10) ? others : x.away, nowMs, x.zone) ? { is: "silent", website: silent.website!, since: silent.heard! } : null;
  }
  const { site, profile, proof } = x.visits;
  if (site + profile + proof && !x.only && (x.proofOn || x.websites.some((w) => w.settled))) return { is: "quiet", where: !profile && !proof ? "site" : !site && !profile ? "proof" : "all", link: x.link };
  return null;
}
/** What there is to ask for: the Proof page, the rest of the website, then the website. */
export function offerOf(x: HomeIn, nowMs: number): HomeCardData | null {
  const may = (id: Offer) => mayOffer(id, x.away, nowMs, x.zone);
  if (x.proofReady && !x.proofOn && x.studies.length && may("proof")) return { is: "proof", studies: x.studies, name: x.name };
  if (!x.websites.length && x.sites && x.proofOn && may("rest")) return { is: "rest" };
  if (!x.websites.length && !x.proofOn && (x.sites || !x.ready) && may("site")) return { is: "site" };
  return null;
}

export async function homeOf(me: Member, f: VisitorFacts, v: LookingView, origin: string, not: ReadonlySet<string>, /** Their profile there is looked at, or a link they sent was opened. */ ready: boolean, nowMs: number): Promise<HomeNew> {
  await flushVisitors();
  const s: State = await loadState();
  const T = tableInternals;
  const from = dayOf(nowMs, HOME_DAYS - 1);
  const news = v.mine.filter((r) => !r.client && r.latest! >= from && !(r.id && not.has(r.id)));
  const lead = openLead(s, me.id);
  // "Dana replied" is a row in Follow up with the same button (lib/dayList.ts followOf): the card says its next line, never that company again.
  const wrote = new Set((s.pipeline?.[me.id]?.entries ?? []).filter((e) => waitsOnMember(e, e.lastOut) && !lateHidden(e)).map((e) => e.companyId));
  const its = new Set(f.mine.flatMap((r) => ((r.company.companyId && wrote.has(r.company.companyId)) || (lead?.company && (r.company.companyId === lead.company.id && r.company.companyId || r.company.website === lead.company.website)) ? [r.ref] : [])));
  const rows = news.filter((r) => !its.has(r.key)).map((r) => ({ ...r, days: r.days!.filter((d) => d.day >= from) }));
  // The visits a day are counted from RN_LOOK_HOME on, in a table that comes with it: the new Home without it has none (RN_HOME3).
  const counted = !lookHomeOn() ? [] : (
    await (await visitorsPool()).query<{ day: string; place: "site" | "profile" | "proof"; n: number; named: number; first: string }>(
      "SELECT day::text AS day, place, n, named, (SELECT min(day)::text FROM visitor_views WHERE member = $1) AS first FROM visitor_views WHERE member = $1 AND day >= $2::date", [me.id, from],
    )
  ).rows;
  const first = counted[0]?.first ?? null;
  const start = first && first > from ? first : from;
  const days = first ? Array.from({ length: Math.round((Date.parse(dayOf(nowMs)) - Date.parse(start)) / DAY) + 1 }, (_, i) => new Date(Date.parse(start) + i * DAY).toISOString().slice(0, 10)) : [];
  const at = (day: string, k: "n" | "named") => counted.filter((c) => c.day === day).reduce((n, c) => n + c[k], 0);
  const sum = (p: string) => counted.filter((c) => c.place === p).reduce((n, c) => n + c.n, 0);
  const drawn = days.map((day) => ({ day, n: at(day, "n"), named: Math.min(at(day, "named"), at(day, "n")) }));
  const book = bookOf(s, me.id);
  const proofOn = !!book?.home?.on;
  const x: HomeIn = {
      rows, only: news.length > rows.length,
      studies: (s.evidence?.[me.id] ?? []).filter(usable).map((c) => c.title).filter(Boolean),
      proofOn, proofReady: casesOn() && process.env.RN_CASE_PAGES === "1",
      sites: v.sites, websites: v.places.filter((p) => p.kind === "website"),
      ready,
      visits: { site: sum("site"), profile: sum("profile"), proof: sum("proof") },
      link: proofOn && book?.slug ? `${origin}/proof/${book.slug}` : null,
      name: me.name, zone: zoneOf(s, me.id), away: { ...awayOf(s.profiles[me.id], nowMs, home4For(await loadSeed(), s, me)), ...namesAway(s, me.id) },
  };
  const card = newsOf(x, nowMs);
  if (card?.is === "company" && card.row.id && !card.row.locked && !card.row.shut) {
    const step = await reachAt(me, card.row.id, nowMs).catch(() => null);
    if (step) card.step = step;
  }
  // Loaded here: the leads' own code tells through this folder (tell.ts).
  const seen = lead ? (await import("../proof/leads")).leadSeen(await loadSeed(), s, me.id, lead.id) : null;
  return {
    lead: seen && { ...seen, waiting: openLeads(s, me.id) },
    card,
    // The website waits a day: the first one is for the companies.
    offer: ((o) => (o?.is === "site" && firstDayIn(s, me.id, nowMs) ? null : o))(offerOf(x, nowMs)),
    counts: { days: drawn, visits: drawn.reduce((n, d) => n + d.n, 0), since: first && first > from ? first : null, companies: news.length },
  };
}
