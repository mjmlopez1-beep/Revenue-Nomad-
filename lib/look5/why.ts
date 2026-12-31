/**
 * Why now, for the three pages of RN_LOOK5 (lib/look5.ts): the one function that turns what is on file about a company into its
 * headline and its dated facts. Crystal Ball's cards, the large card and the company's page all say what this says, and a new
 * reading of the signals (its own headline, its own two facts) comes in here, through `WhyIn.told`, and nowhere else.
 *
 * Merlin only knows what a page showed: a leader is "no longer listed", never gone. A fact has its own day, or, at a locked
 * company, its month (./blur.ts). A state with no day (a gap, a role with no posting day) is never given one.
 */
import { aAn, sigHead } from "@/app/post/ui3/companies/words";
import { hireSay } from "../roleWork";
import type { RoleWork } from "../roleWork";
import { sigAgeDays, type RadarKind, type RadarRow, type RadarSigView } from "../radar/types";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export interface DatedFact {
  /** "2026-12-09", or "2026-12" where only the month is known, or may be said. */
  on: string;
  /** "Took their VP of Sales off the team page". */
  say: string;
}
export interface Why {
  /** Under the company's name: "Hiring a fractional Head of Sales". */
  head: string;
  /** On its own, with the company in it: "Harborline Data no longer lists a sales leader." */
  line: string;
  /** One line with its day: "Posted Dec 28". Null with no day on file. */
  when: string | null;
  /** The dated facts, oldest first, at most two. None: no large card. */
  facts: DatedFact[];
  kind: RadarKind | null;
}
export interface WhyIn {
  /** The name, where the member can see it. */
  name: string | null;
  row: Pick<RadarRow, "sigs" | "kinds" | "lines" | "more"> | null;
  /** The open role in the member's function (lib/moves.ts Move.open): it leads. */
  open?: { title: string; work?: RoleWork | null; since?: string | null } | null;
  today: string;
  /** What another reading of the same company already worked out: said as it is. */
  told?: Partial<Pick<Why, "head" | "line" | "facts">> | null;
}

const low = (x: string) => (/^[A-Z](?![A-Z])/.test(x) ? x.charAt(0).toLowerCase() + x.slice(1) : x);
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const DAYS = /\s*(?:,\s*)?\(?\b(?:on |since |in |as of )?(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? \d{1,2}(?:, \d{4})?\)?/g;
const undated = (x: string) => x.replace(DAYS, "").replace(/\s{2,}/g, " ").trim();
/** "$12M" as people say it: "$12 million". */
const spoken = (x: string) => x.replace(/\$(\d[\d.,]*)\s?([MBK])\b\+?/g, (_, n: string, u: string) => (u === "K" ? `$${n}K` : `$${n} ${u === "M" ? "million" : "billion"}`));
const RECENT = 60;
const age = (g: RadarSigView, today: string) => sigAgeDays(g.at ?? null, today);
const recent = (g: RadarSigView, today: string) => (g.month ? g.month >= addMonth(today.slice(0, 7), -1) : ((n) => n !== null && n <= RECENT)(age(g, today)));
const addMonth = (ym: string, by: number) => ((d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`)(new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + by, 1)));

/** A signal's own words, without the reason after it. */
const first = (g: RadarSigView) => (g.line.split(" · ").find((x) => x && x !== "Still a good time") ?? g.line).replace(/\.$/, "");
const roleTitle = (g: RadarSigView) => ((m) => (m ? m[1].trim() : null))(/^(?:New )?(?:[A-Za-z-]+ )?role: (.+)$/i.exec(first(g)));

function headOf(g: RadarSigView, x: WhyIn): string {
  const open = x.open;
  if (g.kind === "role" || open) {
    const t = open?.title.replace(/\s+/g, " ").trim() || roleTitle(g);
    if (t && t.length <= 60) return `Hiring ${hireSay(t, open?.work ?? null, (w) => aAn(w).split(" ")[0])}`;
    return "Hiring now";
  }
  const nowMs = Date.parse(`${x.today}T12:00:00Z`);
  switch (g.kind) {
    case "funding":
    case "second-raise": {
      const amount = /\$\s?\d[\d.,]*\s*(?:million|billion|[MBK])?/i.exec(first(g))?.[0].trim();
      const say = `raised ${amount ? spoken(amount) : "money"}`;
      return recent(g, x.today) ? `Just ${say}` : cap(say);
    }
    case "news": {
      if (g.say?.news === "joined") return g.say.co ? sigHead(g, nowMs) : `${recent(g, x.today) ? "Just acquired" : "Acquired"} ${/merged/i.test(g.line) ? "another company" : "a company"}`;
      const m = /that it is ((?:opening|closing) .+)$/i.exec(undated(first(g)));
      return cap(undated(m ? m[1] : first(g)).replace(/^Is /, ""));
    }
    default:
      return cap(spoken(undated(sigHead(g, nowMs))).split(/, and /)[0]);
  }
}

/** The headline in a table's narrow column: places are counted there, and named one tap away. "Opening 2 offices". */
export const shortHead = (head: string): string =>
  head.replace(/^(Opening|Closing) (?:new )?(offices|locations|stores|sites|plants) in ([A-Z].*)$/, (whole, verb: string, what: string, where: string) => ((n) => (n > 1 ? `${verb} ${n} ${what}` : whole))(where.split(/, and |, | and /).length));

/** The headline with the company in it. */
export function withCompany(head: string, name: string | null): string {
  const who = name ?? "This company";
  const h = head.replace(/\.$/, "");
  const own = `${who}'s`;
  const no = /^No (.+) leader listed$/.exec(h);
  if (no) return `${who} lists no ${no[1]} leader.`;
  if (/^(?:Fractional) .+ (?:role|leader) /.test(h)) return `${own} ${low(h)}.`;
  if (/^(?:Its|Their) /.test(h)) return `${own} ${h.replace(/^\S+ /, "")}.`;
  if (/^New /.test(h)) return `${who} has a ${low(h)}.`;
  if (/^(?:Still )?[A-Z]?[a-z]+ing\b/.test(h)) return `${who} is ${low(h)}.`;
  if (/^A fractional .+ seat just ended$/.test(h)) return `${h} at ${name ?? "this company"}.`;
  if (/^Added to /.test(h)) return `${who} was ${low(h)}.`;
  if (/^\d|^Regulated|^(?:Several|About) /.test(h)) return `${who}: ${low(h)}.`;
  return `${who} ${low(h)}.`;
}

/** What happened, said as something done on a day. */
function factSay(g: RadarSigView, x: WhyIn): string | null {
  const s = g.say ?? {};
  const job = s.job ?? (s.fn === "Executive" ? "CEO" : s.fn ? `${s.fn} leader` : null);
  switch (g.kind) {
    case "role":
      return "Posted the role";
    case "departure":
      return job ? `Took their ${job} off the team page` : "Took a leader off the team page";
    case "arrival":
    case "leader-change":
      return `Added a new ${job ?? "leader"} to the team page`;
    case "sales-build":
      return s.n ? `Posted ${s.n === 1 ? "a sales job" : `${s.n} sales jobs`}` : null;
    case "team-build":
      return s.n && s.fn ? `Posted ${s.n === 1 ? "a" : s.n} ${s.fn} job${s.n === 1 ? "" : "s"}` : null;
    case "leader-seat":
    case "first-seats":
    case "trust":
    case "partner-program":
      return s.job ? `Posted ${aAn(s.job)} job` : "Posted the job";
    case "stale-seat":
      return s.again ? "Posted the job again" : "Posted the job";
    case "first-managers":
      return "Posted their first manager jobs";
    case "gtm-ai":
      return "Posted their first GTM engineer job";
    case "adjacent":
      return s.fn ? `Hired a fractional ${s.fn} leader` : null;
    case "seat":
    case "rehire":
      return s.fn ? `Their fractional ${s.fn} role ended` : null;
    case "headcount":
      return s.size ? `Grew to ${s.size} people` : null;
    case "funding":
    case "second-raise":
      return headOf({ ...g }, { ...x, open: null }).replace(/^Just raised/, "Raised");
    case "news": {
      const h = headOf(g, { ...x, open: null }).replace(/^Just acquired/, "Acquired");
      return h.replace(/^Opening /, "Announced ").replace(/^Announced in /, "Announced a move into ").replace(/^Announced a new /, "Announced a new ").replace(/^Closing /, "Announced closing ").replace(/^Ending /, "Announced the end of ");
    }
    case "migration":
      return s.to ? `Posted a job that names ${s.to}` : null;
    case "gap":
    case "tenure":
      return null;
    case "seat-need":
      return s.gone && s.fn ? `Took their ${s.fn} leader off the team page` : ((h) => (/^No |^Lists no /i.test(h) ? null : h))(cap(spoken(undated(first(g))).split(/, and |; |\. /)[0]));
    default:
      return ((h) => (h && h.length <= 70 && !/^No |^Lists no /i.test(h) ? h : null))(cap(spoken(undated(first(g))).split(/, and /)[0]));
  }
}
/** One signal as something done, for the company's history: "Took their VP of Sales off the team page". */
export const factOf = (g: RadarSigView, today: string): string | null => factSay(g, { name: null, row: null, today });
/** The day, or the month where that is all there is (a seat's end is kept as the 1st), of something that happened. */
function dayOf(g: RadarSigView, today: string): string | null {
  if (g.month) return g.month;
  if (!g.at || g.ongoing) return null;
  const n = age(g, today);
  // Tomorrow's date can be a UTC day read in the member's evening.
  if (n === null || n < -1) return null;
  return (g.kind === "seat" || g.kind === "rehire" || g.kind === "adjacent") && g.at.slice(8, 10) === "01" ? g.at.slice(0, 7) : g.at.slice(0, 10);
}

/** "Dec 28", "December" for a month alone; with the year when it isn't this one. */
export function daySay(on: string, today: string): string {
  const y = on.slice(0, 4) === today.slice(0, 4) ? "" : ` ${on.slice(0, 4)}`;
  const m = Number(on.slice(5, 7)) - 1;
  return on.length >= 10 ? `${MON[m]} ${Number(on.slice(8, 10))}${y ? `,${y}` : ""}` : `${LONG[m]}${y}`;
}
const POSTED: ReadonlySet<RadarKind> = new Set<RadarKind>(["role", "sales-build", "team-build", "leader-seat", "first-seats", "stale-seat", "first-managers", "gtm-ai", "trust", "partner-program", "migration", "rapid-hiring"]);
function whenOf(g: RadarSigView, on: string | null, today: string): string | null {
  if (!on) return g.ongoing && g.checked ? `Checked ${daySay(g.checked, today)}` : null;
  const month = on.length < 10;
  const day = month && on === today.slice(0, 7) ? "this month" : `${month ? "in " : ""}${daySay(on, today)}`;
  if (POSTED.has(g.kind)) return `Posted ${day}`;
  if (g.kind === "news" || g.kind.startsWith("investor")) return `Announced ${day}`;
  if (g.kind === "arrival" || g.kind === "leader-change") return `On their team page since ${daySay(on, today)}`;
  if (g.kind === "departure") return `Off their team page since ${daySay(on, today)}`;
  if (g.kind === "adjacent") return `Started ${day}`;
  if (g.kind === "seat" || g.kind === "rehire") return `Ended ${day}`;
  return cap(day);
}

/** The signal that leads: the open role, else the strongest (the row's order). */
export function leads(x: WhyIn): RadarSigView | null {
  const sigs = x.row?.sigs ?? [];
  return (x.open ? sigs.find((g) => g.kind === "role") : null) ?? sigs[0] ?? (x.open ? { kind: "role", line: "" } : x.row?.lines[0] ? { kind: x.row.kinds[0], line: x.row.lines[0] } : null);
}

export function whyNow(x: WhyIn): Why | null {
  const g0 = leads(x);
  if (!g0 && !x.told?.head) return null;
  const g: RadarSigView | null = g0 && x.open && !g0.at && !g0.month && x.open.since && g0.kind === "role" ? { ...g0, at: x.open.since.slice(0, 10) } : g0;
  const head = x.told?.head ?? headOf(g!, x);
  const on = g ? dayOf(g, x.today) : null;
  const facts: DatedFact[] = [];
  const add = (s: RadarSigView) => {
    const d = dayOf(s, x.today);
    const say = d ? factSay(s, x) : null;
    if (d && say && facts.length < 2 && !facts.some((f) => f.say === say)) facts.push({ on: d, say });
  };
  if (x.told?.facts) facts.push(...x.told.facts.slice(0, 2));
  else if (g) {
    add(g);
    for (const s of [...(x.row?.sigs ?? []), ...(x.row?.more ?? [])]) if (s !== g0) add(s);
  }
  facts.sort((a, b) => a.on.localeCompare(b.on));
  return { head, line: x.told?.line ?? withCompany(head, x.name), when: g ? whenOf(g, on, x.today) : null, facts, kind: g?.kind ?? null };
}
