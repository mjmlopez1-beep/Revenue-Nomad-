/**
 * The strategy matrix: from who leads the member's function at a company, what the company is hiring, and its size,
 * to the likely need, who to approach and the one offer that fits (owner, Dec 16, 2026: "the strategy inherently becomes
 * different when you figure this out").
 *
 * Read it as a table. The first row that matches wins.
 *
 *   #   key                    leader      hiring                  size              approach   kit
 *   1   fractional-posted      any         a fractional seat        any               leader*    fractional
 *   2   check-first            unchecked   anything else            any               check      neutral
 *   3   fractional-in-seat     fractional  anything                 any               founder    watch
 *   4   leader-first-reps      has         first seats in the fn    any               leader     build
 *   5   leader-growing-team    has         more seats in the fn     51+ people        leader     scale
 *   6   leader-small-team      has         more seats in the fn     50 or fewer       leader     build
 *   7   leader-seat-reposted   has         the leader's seat        any               founder    bridge
 *   8   leader-in-seat         has         nothing in the fn        any               leader     project
 *   9   hiring-leader-and-team hiring      first or more seats      any               founder    lead
 *   10  hiring-leader-early    hiring      the leader's seat only   50 or fewer       founder    bridge
 *   11  hiring-leader-at-scale hiring      the leader's seat only   51+ people        founder    bridgeTeam
 *   12  no-leader-first-reps   none        first seats in the fn    any               founder    lead
 *   13  no-leader-team         none        more seats in the fn     any               founder    takeover
 *   14  founder-led            none        nothing in the fn        50 or fewer       founder    takeover
 *   15  no-leader-at-scale     none        nothing in the fn        51+ people        founder    gap
 *   (* the function's leader when one is in place, else the founder)
 *
 * "First seats": the postings say it is the first hire, Crystal Ball saw the first full-time roles posted, or, at a company
 * of up to 50 people with nobody in the function on file, one role in it is open and no team is named. Each kit's words are per function (KITS), with a plain fallback for any
 * function not listed. Pure, no imports beyond types.
 */
import type { LeaderState } from "./leaderStatus";

export type Hiring = "fractional" | "first" | "team" | "leader" | "none";
export type Stage = "early" | "growth" | "scale" | "unknown";
export type Approach = "leader" | "founder" | "check";
export type KitKey = "fractional" | "neutral" | "watch" | "build" | "scale" | "bridge" | "bridgeTeam" | "project" | "lead" | "takeover" | "gap";

export interface MatrixIn {
  leader: LeaderState;
  /** The leader in place is a fractional or interim one. */
  fractionalLeader?: boolean;
  hiring: Hiring;
  stage: Stage;
  /** The member's function. */
  fn: string;
  /** Nothing says a founder runs it (a company of 51 people or more, a nonprofit, a CEO who is no founder): never "off the founder". */
  noFounder?: boolean;
}
export interface Kit {
  /** The likely need, one sentence without a full stop: "A playbook, an onboarding plan and a CRM ready for the first rep". */
  need: string;
  /** What the member offers, after "I help": "sales leaders get the playbook, onboarding plan and CRM ready before a new rep starts". */
  offer: string;
  /** The small ask that closes a note. */
  ask: string;
  /** Words a case or a seat can match to be the member's angle: functions first, then the work. */
  fns: string[];
  tags: string[];
}
export interface MatrixOut {
  /** The row's number and key ("4", "leader-first-reps"). */
  row: number;
  key: string;
  approach: Approach;
  kit: KitKey;
  /** The kit's words for the member's function. */
  words: Kit;
}

interface Rule {
  key: string;
  when: (x: MatrixIn) => boolean;
  approach: Approach | ((x: MatrixIn) => Approach);
  kit: KitKey;
}
const big = (s: Stage) => s === "growth" || s === "scale";

/** The matrix, in order. Each row is one branch the tests cover. */
export const RULES: readonly Rule[] = [
  { key: "fractional-posted", when: (x) => x.hiring === "fractional", approach: (x) => (x.leader === "has" && !x.fractionalLeader ? "leader" : "founder"), kit: "fractional" },
  { key: "check-first", when: (x) => x.leader === "unchecked", approach: "check", kit: "neutral" },
  { key: "fractional-in-seat", when: (x) => x.leader === "has" && !!x.fractionalLeader, approach: "founder", kit: "watch" },
  { key: "leader-first-reps", when: (x) => x.leader === "has" && x.hiring === "first", approach: "leader", kit: "build" },
  { key: "leader-growing-team", when: (x) => x.leader === "has" && x.hiring === "team" && big(x.stage), approach: "leader", kit: "scale" },
  { key: "leader-small-team", when: (x) => x.leader === "has" && x.hiring === "team", approach: "leader", kit: "build" },
  { key: "leader-seat-reposted", when: (x) => x.leader === "has" && x.hiring === "leader", approach: "founder", kit: "bridge" },
  { key: "leader-in-seat", when: (x) => x.leader === "has", approach: "leader", kit: "project" },
  { key: "hiring-leader-and-team", when: (x) => x.leader === "hiring" && (x.hiring === "first" || x.hiring === "team"), approach: "founder", kit: "lead" },
  { key: "hiring-leader-early", when: (x) => x.leader === "hiring" && !big(x.stage), approach: "founder", kit: "bridge" },
  { key: "hiring-leader-at-scale", when: (x) => x.leader === "hiring", approach: "founder", kit: "bridgeTeam" },
  { key: "no-leader-first-reps", when: (x) => x.leader === "none" && x.hiring === "first", approach: "founder", kit: "lead" },
  { key: "no-leader-team", when: (x) => x.leader === "none" && (x.hiring === "team" || x.hiring === "leader"), approach: "founder", kit: "takeover" },
  { key: "founder-led", when: (x) => x.leader === "none" && !big(x.stage), approach: "founder", kit: "takeover" },
  { key: "no-leader-at-scale", when: () => true, approach: "founder", kit: "gap" },
];

/* ---------- the words, by function ---------- */

type Kits = Record<KitKey, Kit>;

const SALES: Kits = {
  fractional: { need: "The posted fractional seat, filled by someone who has done it", offer: "teams like yours cover this seat part-time", ask: "Could I send a one-page plan for the first 30 days?", fns: ["Sales"], tags: ["pipeline", "forecast", "leader"] },
  neutral: { need: "Check who leads sales first", offer: "teams hiring their first reps get the motion, the playbook and onboarding right", ask: "Would a short call on getting the first reps productive be useful?", fns: ["Sales", "Enablement"], tags: ["playbook", "onboarding", "ramp", "first"] },
  watch: { need: "Nothing open now. A fractional holds the seat", offer: "teams plan what comes after a fractional seat", ask: "Would it help to compare notes when the seat comes up for renewal?", fns: ["Sales"], tags: ["handover"] },
  build: { need: "A playbook, an onboarding plan, enablement and a CRM ready for the first rep", offer: "sales leaders get the playbook, onboarding plan and CRM ready before a new rep starts", ask: "Would a 20-minute call on the new rep's first 90 days be useful?", fns: ["Enablement", "Sales", "RevOps"], tags: ["playbook", "onboarding", "enablement", "ramp", "crm", "hubspot", "salesforce", "quota"] },
  scale: { need: "Hiring, ramp and a forecast rhythm for a growing team", offer: "sales leaders hire, ramp and forecast as the team grows", ask: "Would a short call on ramping the next hires be useful?", fns: ["Sales", "Enablement", "RevOps"], tags: ["hiring", "ramp", "forecast", "quota", "pipeline"] },
  bridge: { need: "Sales leadership until the new leader starts, and help choosing them", offer: "founders run sales part-time until their leader starts, and pick that leader well", ask: "Would a short call on covering the gap while you hire be useful?", fns: ["Sales"], tags: ["interim", "hiring", "leader", "pipeline"] },
  bridgeTeam: { need: "Interim leadership to keep the team on plan until the hire lands", offer: "sales teams stay on plan while the next leader is hired", ask: "Would a short call on keeping the team on plan be useful?", fns: ["Sales"], tags: ["interim", "forecast", "pipeline", "team"] },
  project: { need: "A defined project the sales leader wants off their plate", offer: "sales leaders take one project off their plate, like a pipeline review or a pricing refresh", ask: "Is there one project you'd hand off this quarter?", fns: ["Sales", "Enablement", "RevOps"], tags: ["pipeline", "pricing", "process"] },
  lead: { need: "A fractional sales leader to build the motion and hire the first reps", offer: "founders build the sales motion and hire and ramp their first reps", ask: "Could I send a one-page plan for the first 90 days?", fns: ["Sales"], tags: ["first", "hiring", "playbook", "founder", "build"] },
  takeover: { need: "A fractional sales leader to take sales off the founder", offer: "founders hand sales to a part-time leader before the full-time hire", ask: "Could I send a one-page plan for taking sales off your plate?", fns: ["Sales"], tags: ["founder", "pipeline", "process", "build"] },
  gap: { need: "An owner for sales, missing at this size", offer: "companies your size put an owner on sales quickly", ask: "Would a short call on who owns sales today be useful?", fns: ["Sales"], tags: ["leader", "interim", "forecast"] },
};

/** A function's kit from plain templates, for every function without its own words. */
function plainKits(fn: string): Kits {
  const w = /^[A-Z][a-z]/.test(fn) && !/^(?:RevOps|AI GTM)$/.test(fn) ? fn.toLowerCase() : fn;
  return {
    fractional: { need: "The posted fractional seat, filled by someone who has done it", offer: "teams like yours cover this seat part-time", ask: "Could I send a one-page plan for the first 30 days?", fns: [fn], tags: ["leader"] },
    neutral: { need: `Check who leads ${w} first`, offer: `teams hiring in ${w} get the first hires productive`, ask: `Would a short call on your ${w} plans be useful?`, fns: [fn], tags: ["first", "onboarding"] },
    watch: { need: "Nothing open now. A fractional holds the seat", offer: "teams plan what comes after a fractional seat", ask: "Would it help to compare notes when the seat comes up for renewal?", fns: [fn], tags: ["handover"] },
    build: { need: `A plan, onboarding and tools ready for the first ${w} hires`, offer: `${w} leaders get the plan, onboarding and tools ready before new hires start`, ask: "Would a 20-minute call on the new hires' first 90 days be useful?", fns: [fn], tags: ["onboarding", "playbook", "process"] },
    scale: { need: `Hiring, onboarding and a steady rhythm for a growing ${w} team`, offer: `${w} leaders hire and onboard as the team grows`, ask: "Would a short call on the next hires be useful?", fns: [fn], tags: ["hiring", "process", "team"] },
    bridge: { need: `${cap(w)} leadership until the new leader starts, and help choosing them`, offer: `founders run ${w} part-time until their leader starts`, ask: "Would a short call on covering the gap while you hire be useful?", fns: [fn], tags: ["interim", "hiring", "leader"] },
    bridgeTeam: { need: `Interim leadership to keep the ${w} team on plan until the hire lands`, offer: `${w} teams stay on plan while the next leader is hired`, ask: "Would a short call on keeping the team on plan be useful?", fns: [fn], tags: ["interim", "team"] },
    project: { need: `A defined project the ${w} leader wants off their plate`, offer: `${w} leaders take one project off their plate`, ask: "Is there one project you'd hand off this quarter?", fns: [fn], tags: ["process"] },
    lead: { need: `A fractional ${w} leader to build the function and hire the first team`, offer: `founders build ${w} and hire their first team`, ask: "Could I send a one-page plan for the first 90 days?", fns: [fn], tags: ["first", "hiring", "build"] },
    takeover: { need: `A fractional ${w} leader to take ${w} off the founder`, offer: `founders hand ${w} to a part-time leader before the full-time hire`, ask: `Could I send a one-page plan for taking ${w} off your plate?`, fns: [fn], tags: ["founder", "build"] },
    gap: { need: `An owner for ${w}, missing at this size`, offer: `companies your size put an owner on ${w} quickly`, ask: `Would a short call on who owns ${w} today be useful?`, fns: [fn], tags: ["leader", "interim"] },
  };
}
const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

const MARKETING: Partial<Kits> = {
  build: { need: "A plan, a content engine and reporting ready for the first marketing hires", offer: "marketing leaders get the plan, content engine and reporting ready before new hires start", ask: "Would a 20-minute call on the new hires' first 90 days be useful?", fns: ["Marketing", "Product Marketing", "Growth"], tags: ["content", "demand", "reporting", "pipeline", "onboarding"] },
  lead: { need: "A fractional marketing leader to set positioning, pipeline targets and the first hires", offer: "founders set positioning and pipeline targets and hire their first marketers", ask: "Could I send a one-page plan for the first 90 days?", fns: ["Marketing"], tags: ["positioning", "pipeline", "first", "hiring"] },
};
const CS: Partial<Kits> = {
  build: { need: "Onboarding, renewal plays and a health score ready for the first CSMs", offer: "customer success leaders get onboarding, renewals and health scores ready before new CSMs start", ask: "Would a 20-minute call on the new CSMs' first 90 days be useful?", fns: ["Customer Success"], tags: ["onboarding", "renewal", "churn", "health"] },
};
const REVOPS: Partial<Kits> = {
  build: { need: "A CRM, routing and reporting ready for the new hires", offer: "revenue teams get the CRM, routing and reporting ready before new hires start", ask: "Would a 20-minute call on the CRM before the new hires start be useful?", fns: ["RevOps", "Sales"], tags: ["crm", "hubspot", "salesforce", "reporting", "routing"] },
};

/** The kits for a member's function: its own words where written, the plain templates for the rest. */
export function kitsFor(fn: string): Kits {
  if (fn === "Sales" || fn === "Enablement" || fn === "AI GTM") return SALES;
  const base = plainKits(fn);
  const own = fn === "Marketing" || fn === "Product Marketing" || fn === "Growth" ? MARKETING : fn === "Customer Success" ? CS : fn === "RevOps" ? REVOPS : {};
  return { ...base, ...own };
}

/**
 * A kit's words without the founder, for a company nothing says a founder runs (fact check, Dec 2026: "take sales off the
 * founder" said of a 300-person company, and of a nonprofit with a President & CEO).
 */
function withoutFounder(k: Kit): Kit {
  return {
    ...k,
    need: k.need.replace(/ to take (.+?) off the founder$/, " to own $1"),
    offer: k.offer.replace(/^founders hand (.+?) to a part-time leader/, "companies hand $1 to a part-time leader").replace(/^founders /, "companies "),
    ask: k.ask.replace(/for taking (.+?) off your plate/, "for who owns $1"),
    tags: k.tags.filter((t) => t !== "founder"),
  };
}

/** The matrix's answer for one company. */
export function strategy(x: MatrixIn): MatrixOut {
  const k = RULES.findIndex((r) => r.when(x));
  const r = RULES[k];
  const approach = typeof r.approach === "function" ? r.approach(x) : r.approach;
  return { row: k + 1, key: r.key, approach, kit: r.kit, words: x.noFounder || big(x.stage) ? withoutFounder(kitsFor(x.fn)[r.kit]) : kitsFor(x.fn)[r.kit] };
}

/** The company's size as the matrix reads it, from its employee band on file. */
export function stageOf(employees: string | null | undefined): Stage {
  const v = String(employees ?? "");
  if (/^(?:1–10|11–50|1-10|11-50)$/.test(v)) return "early";
  if (/^(?:51–200|51-200)$/.test(v)) return "growth";
  if (v) return "scale";
  return "unknown";
}
