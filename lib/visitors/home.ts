/**
 * Who's looking on Home (RN_LOOK_HOME; app/post/ui3/look2/HomeCard.tsx): a lead above everything, then one card at most between Today and
 * Your targets. Which one is decided here, from what is stored, in this order: a company that looked; start the Proof page; the rest of the
 * website; the website; a website that went quiet; visits from no company Merlin could name.
 *
 * Every number is days, visits (one address a member a day, store.ts) or companies. The member's own visits are in none of them.
 */
import { usable } from "../evidence/store";
import { casesOn } from "../cases/flag";
import { localDay } from "../localDay";
import { loadState, tableInternals, type Member, type State, zoneOf } from "../table";
import { LOOK_LATER_DAYS } from "./env";
import { dayOf } from "./core";
import { bookOf, openLead, type Lead, type Offer } from "./lead";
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
export type HomeLead = Omit<Lead, "company"> & { company: { id: string | null; name: string } | null };
export interface HomeNew {
  lead: HomeLead | null;
  card: HomeCardData | null;
  counts: HomeCounts;
}

/** A company that fits first, then one that read the pricing, then the most days this week, then the latest. */
export const byInsight = (a: LookingRow, b: LookingRow): number => {
  const priced = (r: LookingRow) => !!r.days?.some((d) => d.pages.includes("pricing"));
  return Number(!!b.fits) - Number(!!a.fits) || Number(priced(b)) - Number(priced(a)) || (b.dayCount ?? 0) - (a.dayCount ?? 0) || b.latest!.localeCompare(a.latest!) || (a.key < b.key ? -1 : 1);
};
/** Not now ends one on Home for good (owner, Dec 29, 2026). The next one has its turn the day after, on the member's own calendar. */
export function mayOffer(id: Offer, away: Record<string, string>, nowMs: number, zone = "UTC"): boolean {
  const today = localDay(nowMs, zone);
  return !away[id] && Object.values(away).every((at) => localDay(Date.parse(at), zone) < today);
}
export interface HomeIn {
  /** News of the last HOME_DAYS, without the lead's own company. */
  rows: LookingRow[];
  /** There was one, and it was the lead's own. */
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
export function cardOf(x: HomeIn, nowMs: number): HomeCardData | null {
  const best = [...x.rows].sort(byInsight)[0];
  const may = (id: Offer, away = x.away) => mayOffer(id, away, nowMs, x.zone);
  if (best) return { is: "company", row: best };
  if (x.proofReady && !x.proofOn && x.studies.length && may("proof")) return { is: "proof", studies: x.studies, name: x.name };
  if (!x.websites.length && x.sites && x.proofOn && may("rest")) return { is: "rest" };
  if (!x.websites.length && !x.proofOn && (x.sites || !x.ready) && may("site")) return { is: "site" };
  const silent = x.websites.find((w) => w.on && w.heard && w.heard <= dayOf(nowMs, SILENT_DAYS));
  // Heard again since they said Not now: this is another silence, and news.
  const { silent: said, ...others } = x.away;
  if (silent) return may("silent", said && silent.heard! > said.slice(0, 10) ? others : x.away) ? { is: "silent", website: silent.website!, since: silent.heard! } : null;
  const { site, profile, proof } = x.visits;
  if (site + profile + proof && !x.only && (x.proofOn || x.websites.some((w) => w.settled))) return { is: "quiet", where: !profile && !proof ? "site" : !site && !profile ? "proof" : "all", link: x.link };
  return null;
}

export async function homeOf(me: Member, f: VisitorFacts, v: LookingView, origin: string, not: ReadonlySet<string>, /** Their profile there is looked at, or a link they sent was opened. */ ready: boolean, nowMs: number): Promise<HomeNew> {
  await flushVisitors();
  const s: State = await loadState();
  const T = tableInternals;
  const from = dayOf(nowMs, HOME_DAYS - 1);
  const news = v.mine.filter((r) => !r.client && r.latest! >= from && !(r.id && not.has(r.id)));
  const lead = openLead(s, me.id);
  const its = new Set(f.mine.flatMap((r) => (lead?.company && (r.company.companyId === lead.company.id && r.company.companyId || r.company.website === lead.company.website) ? [r.ref] : [])));
  const rows = news.filter((r) => !its.has(r.key)).map((r) => ({ ...r, days: r.days!.filter((d) => d.day >= from) }));
  const counted = (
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
  const was = s.profiles[me.id]?.lookLater;
  const card = cardOf(
    {
      rows, only: news.length > rows.length,
      studies: (s.evidence?.[me.id] ?? []).filter(usable).map((c) => c.title).filter(Boolean),
      proofOn, proofReady: casesOn() && process.env.RN_CASE_PAGES === "1",
      sites: v.sites, websites: v.places.filter((p) => p.kind === "website"),
      ready,
      visits: { site: sum("site"), profile: sum("profile"), proof: sum("proof") },
      link: proofOn && book?.slug ? `${origin}/proof/${book.slug}` : null,
      name: me.name, zone: zoneOf(s, me.id),
      // The first card promised to come back after 30 days, so its Not now holds for those.
      away: { ...(was && nowMs - Date.parse(was) < LOOK_LATER_DAYS * DAY ? { site: was } : {}), ...s.profiles[me.id]?.lookOffers },
    },
    nowMs,
  );
  if (card?.is === "company" && card.row.id && !card.row.locked && !card.row.shut) {
    const step = await reachAt(me, card.row.id, nowMs).catch(() => null);
    if (step) card.step = step;
  }
  return {
    lead: lead && {
      id: lead.id, at: lead.at, name: lead.name, email: lead.email, title: lead.title, note: lead.note, reads: lead.reads, ...(lead.entry ? { entry: lead.entry } : {}),
      company: lead.company && { id: lead.company.id ? T.pubId(lead.company.id) : null, name: lead.company.name },
    },
    card,
    counts: { days: drawn, visits: drawn.reduce((n, d) => n + d.n, 0), since: first && first > from ? first : null, companies: news.length },
  };
}
