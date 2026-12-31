/** A change behind a pick, said for the admin's page alone (lib/picks/dryPage.ts): what happened and the page it was read on. No member sees these lines. Pure. */
import type { NewsEvent } from "../news/types";
import type { CareerRole } from "../read/careers";
import type { PickFact } from "./types";

export interface FactSaid {
  say: string;
  from: string;
  link: string | null;
}
export interface FactPages {
  /** The jobs it was read from. */
  jobs: readonly Pick<CareerRole, "t" | "u">[];
  /** The page that shows who leads a function. */
  team: (fn: string) => string | null;
  site: string | null;
  firm: { name: string; url: string | null } | null;
  raised: string | null;
  filing: string | null;
  news: NewsEvent | null;
  newsPage: string | null;
  names: readonly string[];
}
const SYS: Record<string, string> = { erp: "finance system (ERP)", crm: "CRM", data: "data platform" };
/** What a job ad talks about (lib/read/careers.ts ABOUT). */
const TALKS: Record<string, string> = {
  segment: "a new kind of customer", cohort: "a group of new hires starting together", launch: "an upcoming launch", board: "reports for the board", billing: "billing or a deal desk", contracts: "contract work",
  bigger: "larger customers", retention: "renewals and customers leaving", free: "people on the free plan", reseller: "training resellers", shift: "a new shift", usage: "prices based on use", ai: "building with AI",
};
const a = (x: string) => `${/^[aeiou]/i.test(x) ? "an" : "a"} ${x}`;
const leader = (fn: string) => (fn === "Executive" ? "CEO" : `${fn} leader`);

export function factSay(f: PickFact, p: FactPages): FactSaid {
  const [k, w = ""] = f.k.split(":");
  const fn = f.fn ?? "";
  const job = p.jobs[0];
  const title = job ? `: ${job.t}` : "";
  const jobs = (say: string): FactSaid => ({ say, from: "Job post", link: job?.u ?? p.site });
  const team = (say: string): FactSaid => ({ say, from: "Team page", link: p.team(fn) });
  const site = (say: string): FactSaid => ({ say, from: "Website", link: p.site });
  const sec = (say: string): FactSaid => ({ say, from: "SEC filing", link: p.filing ? `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&filenum=${encodeURIComponent(p.filing)}` : null });
  switch (k) {
    case "gone": return team(`The team page no longer lists ${a(leader(fn))}`);
    case "boss": return team(`A new ${leader(fn)} is on the team page`);
    case "search": return jobs(`The search for ${a(leader(fn))} is taking a long time${title}`);
    case "leader-job": return jobs(`Posted a leadership job${title}`);
    case "first": return jobs(`Posted its first ${fn} job${title}`);
    case "job": return jobs(`Posted ${a(`${fn} job`)}${title}`);
    case "surge": return jobs(`Posted ${f.src.length - 1} ${fn} jobs in 90 days`);
    case "hiring": return jobs(fn ? `Posted ${f.src.length} new ${fn} jobs in 30 days` : "Posted ten or more new jobs in 30 days");
    case "managers": return jobs(fn ? `Posted its first ${fn} manager jobs${title}` : `Posted its first ${f.src.length} manager jobs`);
    case "sys": return jobs(`Posted jobs that work on its ${SYS[w] ?? "systems"}${title}`);
    case "ai-job": return jobs(`Posted an AI job for its sales and marketing teams${title}`);
    case "sec-job": return jobs(`Posted a security or compliance job${title}`);
    case "words": return jobs(`A job post talks about ${TALKS[w] ?? "this work"}${title}`);
    case "raise": return sec(p.raised ? `Raised ${p.raised}` : "Raised money");
    case "raise-2": return sec("Raised money again within 18 months");
    case "owner": return { say: p.firm ? `${p.firm.name} invested in the company` : "An investor came in", from: "Investor's website", link: p.firm?.url ?? null };
    case "plg": return site("Buyers can now start on their own, without a sales call");
    case "contact-sales": return site("The homepage now asks buyers to contact sales");
    case "names": return site(p.names.length ? `New names on the homepage: ${p.names.join(", ")}` : "New names on the homepage");
    case "moved": return site("The website moved to a new address");
    case "price": return site("The public prices changed");
    case "partner-menu": return site("A partner page is new in the website menu");
  }
  if (p.news) return { say: newsSay(p.news), from: "News page", link: p.newsPage };
  if (k === "joined") return { say: p.firm ? `Joined another company owned by ${p.firm.name}` : "Joined another company", from: "Investor's website", link: p.firm?.url ?? null };
  return { say: "Something changed on its news page", from: "News page", link: p.newsPage };
}
function newsSay(e: NewsEvent): string {
  switch (e.k) {
    case "joined": return e.side === "bought" ? "The company was acquired" : e.side === "merged" ? "Merged with another company" : `${e.signed ? "Agreed to acquire" : "Acquired"} ${e.who ?? "another company"}`;
    case "market": return e.place ? `Entered a new market: ${e.place}` : "Entered a new market";
    case "site": return `Opened a new ${e.site ?? "location"}${e.place ? ` in ${e.place}` : ""}`;
    case "launch": return "Launched a new product";
    case "ending": return "Is retiring a product";
    default: return e.site ? `Is closing ${a(e.site)}` : "Is cutting jobs";
  }
}
