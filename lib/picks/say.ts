/**
 * What a whole pick's change reads as on a card: the owner's approved lines alone (app/post/ui3/companies/words.ts), from the newer of
 * its two changes that has one, with the value on file. A change with no approved line, or whose value nobody knows, says nothing, and
 * the card falls back to what else is true. At a company the member can't see, the line has its shorter form (bare). Pure.
 */
import { HELP_WITH, sigHead } from "@/app/post/ui3/companies/words";
import type { NewsEvent } from "../news/types";
import { newsFacts } from "../news/proof";
import { plainTitle } from "../past/plain";
import type { RadarSigView, SigFacts } from "../radar/types";
import type { CareerRole } from "../read/careers";
import { GTM_AI, SYSTEMS, careersOf, movingTo } from "../radar/wave1";
import { raiseDay } from "../funding/types";
import { postSaysFirst, type FactsCtx } from "./facts";
import type { Moment, PickFact } from "./types";

type Sign = Pick<RadarSigView, "kind" | "say"> & { at?: string };
/** What a line may name, asked of the member it is for: a company they can see, and an investor they work with (lib/radar/present.ts investorLine). */
export interface MayName {
  /** The company itself is locked for them. */
  locked: boolean;
  company: (id: string) => string | null;
  investor: (firmId: string) => string | null;
}

const FAMILY: Record<string, string> = { erp: "ERP", crm: "CRM", data: "data platform" };
/** The same sign with nothing from the company's own records in it: what a locked company may say. */
export function bare(g: RadarSigView): RadarSigView {
  const { co, amount, by, place, title, item, to, ...say } = g.say ?? {};
  if (![co, amount, by, place, title, item, to].some(Boolean)) return g;
  const fam = to && !say.now ? (Object.values(FAMILY).includes(to) ? to : FAMILY[SYSTEMS.find((x) => x.re.test(to))?.fam ?? ""]) : undefined;
  const out = { ...g, say: { ...say, ...(fam ? { to: fam } : {}) }, line: "" };
  return { ...out, line: sigHead(out) };
}

/** "$12 million", "$2.5 million", "$750,000". */
export function moneySay(usd: number): string {
  for (const [n, w] of [[1e9, "billion"], [1e6, "million"]] as const) if (Math.round(usd / (n / 10)) >= 10) return `$${Math.round(usd / (n / 10)) / 10} ${w}`;
  return `$${(Math.round(usd / 1000) * 1000).toLocaleString("en-US")}`;
}
/** A job by its title, only where every word of it is one a job has: never a person's name, and never a board's own codes. */
function jobSay(t: string | undefined): string | null {
  const x = (t ?? "").replace(/\s+/g, " ").trim();
  if (!x || x.length > 60 || /[()[\]|/\d]|\s[-\u2013\u2014]\s/.test(x)) return null;
  const p = plainTitle(x);
  return p.gone.size || p.title !== x ? null : x;
}
const placeSay = (e: NewsEvent): string | undefined => (e.city ? e.city.replace(/(^|[ -])\p{L}/gu, (c) => c.toUpperCase()) : e.place);

/** What an event on its news page says there: whom it acquired, or where it is opening. */
export const newsValues = (e: NewsEvent): SigFacts => ({
  ...(e.k === "joined" && e.side === "buyer" && !e.signed && e.who ? { co: e.who } : {}),
  ...(e.k === "site" && e.site === "office" ? ((p) => (p ? { place: p } : {}))(placeSay(e)) : e.k === "market" && e.place ? { place: e.place } : {}),
});

const CEO = /\bceo\b|\bchief executive\b/i;
const oneJob = (xs: readonly CareerRole[], fn: string | undefined): Sign | null =>
  ((t) => (t ? { kind: "team-build" as const, say: { ...(fn ? { fn } : {}), title: t } } : null))(xs.map((r) => jobSay(r.t)).find(Boolean));

function viewOf(c: FactsCtx, id: string, f: PickFact, may: MayName): Sign | null {
  const boss: SigFacts = f.fn === "Executive" ? { fn: f.fn, job: "CEO" } : { fn: f.fn };
  const [k, about = ""] = f.k.split(":");
  const board = careersOf(c.s, id, c.nowMs)?.roles ?? [];
  const jobs = () => board.filter((r) => f.src.includes(`job:${r.u}`));
  /** The post itself says it is the first hire, and nothing on file says otherwise. */
  const saysFirst = (fn: string, like?: (r: CareerRole) => boolean) => jobs().some((r) => postSaysFirst(c, id, r, fn, like));
  const from = f.src.find((x) => x.startsWith("news:"));
  const event = from ? c.s.news?.[id]?.ev?.find((e) => `news:${e.k}:${e.about}` === from && e.on === f.on) : undefined;
  switch (k) {
    case "gone": return { kind: "departure", say: boss };
    case "boss": return { kind: "arrival", say: boss };
    // Open too long: the line counts from the day it was first seen, never from the day that made it long.
    case "search": {
      const j = jobs()[0];
      if (!j) return null;
      if (f.fn && f.fn !== "Executive") return { kind: "stale-seat", say: { fn: f.fn }, at: j.s };
      return CEO.test(j.t) ? { kind: "leader-seat", say: { fn: "Executive", job: "CEO" }, at: j.s } : null;
    }
    case "leader-job": {
      if (f.fn && f.fn !== "any" && f.fn !== "Executive") return { kind: "leader-seat", say: { fn: f.fn } };
      const j = jobs()[0];
      // A president or a general manager is no CEO.
      if (j && CEO.test(j.t)) return { kind: "leader-seat", say: { fn: "Executive", job: "CEO" } };
      return f.fn === "any" && j?.f && j.f !== "Executive" ? { kind: "leader-seat", say: { fn: j.f } } : null;
    }
    // The only job there counts as a first one for the rule (facts.ts), and is called that only when the post says so.
    case "first": return saysFirst(f.fn ?? "") ? { kind: "first-seats", say: { fn: f.fn, first: 1 } } : oneJob(jobs(), f.fn);
    // Its records are the jobs themselves and one for the function.
    case "surge": return { kind: "team-build", say: { fn: f.fn, n: f.src.length - 1 } };
    // How many were open before is not on file: a job that closed leaves the list, and a list keeps 20 at most.
    case "hiring": return { kind: "rapid-hiring", say: { more: 1 } };
    case "managers": return f.fn ? null : { kind: "first-managers", say: f.src.length > 1 ? { n: f.src.length } : {} };
    case "ai-job": return { kind: "gtm-ai", say: saysFirst("AI GTM", (r) => GTM_AI.test(r.t)) ? { first: 1 } : {} };
    case "job":
    case "sec-job": return oneJob(jobs(), f.fn);
    case "words": return HELP_WITH[about] ? { kind: "team-build", say: { topic: about } } : null;
    case "raise":
    case "raise-2": {
      const all = [...(c.raises.get(id) ?? [])].sort((a, b) => raiseDay(b).localeCompare(raiseDay(a)));
      const last = k === "raise" ? all.find((r) => raiseDay(r) === f.on) : all[0];
      // One raise that grew is no second raise.
      if (k === "raise-2" && all.filter((r) => Date.parse(f.on) - Date.parse(raiseDay(r)) <= 730 * 86_400_000).length > 1) return { kind: "second-raise", say: { again: 1 } };
      return { kind: "funding", say: last?.sold ? { amount: moneySay(last.sold) } : {} };
    }
    case "owner":
    case "joined": {
      if (event) return event.side === "buyer" ? { kind: "news", say: { ...newsFacts(event), ...newsValues(event) } } : null;
      const d = c.deals.get(id)?.find((x) => x.on === f.on && x.add === (k === "joined"));
      if (!d) return null;
      if (k === "joined") return { kind: "investor-new-company", say: { joined: 1, ...((n) => (n ? { co: n } : {}))(d.into ? may.company(d.into) : null) } };
      return { kind: "investor-new-company", say: d.owns ? ((n) => (n ? { by: n } : {}))(may.investor(d.by)) : { stake: 1 } };
    }
    case "sys": {
      const sys = SYSTEMS.find((x) => x.fam === about);
      const to = sys && movingTo(jobs(), sys);
      if (to) return { kind: "migration", say: { to } };
      // A job names what a company may have had for years: new only where Merlin's own history saw it come.
      const fresh = sys && c.past?.get(id)?.find((x) => x.k === "soft" && !x.b && !x.e && sys.re.test(x.t));
      return fresh ? { kind: "migration", say: { to: fresh.t, now: 1 }, at: fresh.f } : null;
    }
    case "contact-sales": return { kind: "news", say: { site: "item", item: "Contact sales" } };
    case "price": return { kind: "news", say: { site: "prices" } };
    case "partner-menu": return { kind: "news", say: { site: "partners" } };
    case "news": return event && event.k !== "cut" && !newsFacts(event).vague ? { kind: "news", say: { ...newsFacts(event), ...newsValues(event) } } : null;
    default: return null;
  }
}
export const pickSign = (c: FactsCtx, id: string, m: Moment, may: MayName, nowMs: number): RadarSigView | null => factSign(c, id, m.a.on >= m.b.on ? [m.a, m.b] : [m.b, m.a], may, nowMs);
/** The line for the first of these changes that has one. They come newest first. */
export function factSign(c: FactsCtx, id: string, facts: readonly PickFact[], may: MayName, nowMs: number): RadarSigView | null {
  // One job says the least of all: only where the other change has no line.
  const least = (x: { f: PickFact; v: Sign }) => +(/^(?:job|sec-job|words)\b/.test(x.f.k) || !!x.v.say?.title);
  const both = facts.flatMap((f) => ((v) => (v ? [{ f, v }] : []))(viewOf(c, id, f, may)));
  for (const { f, v } of both.sort((x, y) => least(x) - least(y))) {
    const g: RadarSigView = { at: f.on, ...v, line: "" };
    const said = may.locked ? bare(g) : g;
    const line = sigHead(said, nowMs);
    if (line) return { ...said, line };
  }
  return null;
}
