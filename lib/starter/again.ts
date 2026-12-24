/**
 * Starter emails (lib/starter), mode "again": the second pass for fractionals (owner, Dec 23, 2026). People an earlier
 * run tried without keeping an address, found better this time. Every call is free when it finds nothing.
 *
 * Contracts and prices: Firecrawl's catalogue (/library/<category>/<provider>/<capability>.md, and the credit price its
 * tool list gives), read Dec 23, 2026.
 *
 *  Their profile, until one is found:
 *   1. fullenrich people/search, their name at their own firm's website when it is on file, then at each client's, current and past: 1 credit a record, 2 at most a call.
 *   2. The same at the client's name, when its website finds nobody.
 *   3. The profile link on file: fullenrich people/match, else blitzapi people/enrich: 1 credit.
 *  A profile is theirs only by lib/starter/profile.ts matchOf; two people it could be means nobody. California or abroad
 *  stops there: nothing stored, never looked up again.
 *
 *  Their address, cheapest for each address kept first. By link only when the firm they run is a job they hold now and no
 *  current job is a client's (else the lookup gives the client's address):
 *   blitzapi people/email 1, anymailfinder people/email-linkedin 2, trykitt people/email-find 3, enrow people/email-find 4,
 *   aiark people/email-find 3, findymail people/email-find 9.
 *
 * Money: before every call its highest price must fit the run's cap, the credits left less the reserve
 * (RN_STARTER_RESERVE, 5,000 by default; GET /v2/team/credit-usage, read before the run and every minute), and the spend
 * brake (lib/worker/spend.ts). Calls going at once are counted at their highest price until they answer. A balance that
 * can't be read stops the run, unless the admin typed a cap.
 *
 * Each call's idempotency key is the person's one-way key, the step and what was asked, so a call repeated after a
 * restart is not billed twice. A provider that fails MAX_FAILS times in a row is left out for the rest of the run. Logs
 * carry counts only.
 */
import { createHash } from "node:crypto";
import { notePaid } from "../worker/meter";
import { spendOf } from "../worker/runs";
import { BRAKE_AT, paidAllowed, spendConfig, usdOfCredits } from "../worker/spend";
import { ownKeys } from "../ownKeys";
import { loadState } from "../table";
import { callCapability, creditsOf, type LookupOpts } from "./provider";
import { barred, isClientJob, keepFound, matchOf, ownFirms, placeText, profileOf, publicLink, sameFullName, type Known, type Profile } from "./profile";
import { againTargets, mayAskAgain, saveAgain, type AgainOutcome, type AgainTarget } from "./store";
import type { RunOpts } from "./run";
import { AGAIN_TRIAL, runWords, starterEnabled, weakSteps, type AgainCounts, type AgainStep, type StarterRun, type StarterStop } from "./types";

export const CREDITS_URL = "https://api.firecrawl.dev/v2/team/credit-usage";
export const RESERVE = 5000;
export const reserveOf = (env: Record<string, string | undefined> = process.env) => {
  const v = env.RN_STARTER_RESERVE?.trim();
  return v && /^\d+$/.test(v) ? Number(v) : RESERVE;
};
/** People asked for at once (RN_STARTER_PARALLEL, 5 by default, 6 at most). */
const parallelOf = (env: Record<string, string | undefined>) => Math.min(6, Math.max(1, Number.parseInt(env.RN_STARTER_PARALLEL ?? "", 10) || 5));

/** The most one call of each step may cost, checked before it goes. */
export const STEP_PRICE: Record<AgainStep, number> = { domain: 2, name: 2, match: 1, enrich: 1, blitzapi: 1, anymailfinder: 3, trykitt: 3, enrow: 4, aiark: 3, findymail: 9 };
const PROVIDER_OF: Record<AgainStep, string> = { domain: "fullenrich", name: "fullenrich", match: "fullenrich", enrich: "blitzapi", blitzapi: "blitzapi", anymailfinder: "anymailfinder", trykitt: "trykitt", enrow: "enrow", aiark: "aiark", findymail: "findymail" };
/** Clients looked at for one person. */
const MAX_CLIENTS = 2;
/** The most one person can cost: two profile searches at their firm, four at each client, the link, every email step. */
export const PERSON_MAX = (2 + MAX_CLIENTS * 4) * STEP_PRICE.domain + 2 + STEP_PRICE.blitzapi + STEP_PRICE.anymailfinder + STEP_PRICE.trykitt + STEP_PRICE.enrow + STEP_PRICE.aiark + STEP_PRICE.findymail;
/** Failures in a row that leave a provider out. */
const MAX_FAILS = 5;
const SAVE_EVERY = 25;
const SAVE_EVERY_MS = 15_000;
const BALANCE_EVERY_MS = 60_000;
/** People chosen at a time: the list is worked out again after them, so a rule that changed meanwhile is seen. */
const CHUNK = 500;
const RATE_WAITS = [2_000, 5_000, 15_000, 30_000];

type Rec = Record<string, unknown>;
const obj = (x: unknown): Rec | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Rec) : null);
const str = (x: unknown) => (typeof x === "string" ? x.trim() : "");

/** The credits left, by the provider's documented endpoint, or null when it can't be read. */
export async function creditsLeft(o: { apiKey: string; fetch?: typeof fetch; url?: string }): Promise<number | null> {
  try {
    const res = await (o.fetch ?? fetch)(o.url ?? CREDITS_URL, { method: "GET", headers: { Authorization: `Bearer ${o.apiKey}` }, signal: AbortSignal.timeout(15_000) });
    const n = res.ok ? obj(obj(ownKeys(await res.json()))?.data)?.remainingCredits : null;
    return typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : null;
  } catch {
    return null;
  }
}
/** Credits the month's budget still leaves discretionary work before its brake. */
export async function budgetLeft(): Promise<number> {
  const s = spendOf(await loadState());
  const { usdPerCredit } = spendConfig();
  if (!paidAllowed("discretionary", s.level)) return 0;
  if (!usdPerCredit) return Number.MAX_SAFE_INTEGER;
  return Math.max(0, Math.floor((s.budgetUsd * BRAKE_AT.discretionary - s.usedUsd) / usdPerCredit));
}

export interface AgainPreview {
  can: number;
  cant: Partial<Record<string, number>>;
  /** Null when it can't be read: a cap has to be typed. */
  left: number | null;
  reserve: number;
  budgetLeft: number;
  /** The most a run of everyone, and a trial, can spend. Null when nothing says. */
  most: number | null;
  mostTrial: number | null;
  trialSize: number;
  /** Steps the last trial shows find almost nothing: the full run leaves them out. */
  skip: AgainStep[];
}
const mostOf = (people: number, left: number | null, reserve: number, budget: number) => (left === null ? null : Math.max(0, Math.min(people * PERSON_MAX, left - reserve, budget)));
/** What the card shows before the admin's tap. Counts only. */
export async function againPreview(o: { env?: Record<string, string | undefined>; fetch?: typeof fetch } = {}): Promise<AgainPreview> {
  const env = o.env ?? process.env;
  const apiKey = env.FIRECRAWL_API_KEY?.trim() ?? "";
  const [t, left, budget, s] = await Promise.all([againTargets({ limit: 0 }), apiKey ? creditsLeft({ apiKey, fetch: o.fetch }) : null, budgetLeft(), loadState()]);
  const reserve = reserveOf(env);
  return { can: t.can, cant: t.cant, left, reserve, budgetLeft: budget, most: mostOf(t.can, left, reserve, budget), mostTrial: mostOf(Math.min(AGAIN_TRIAL, t.can), left, reserve, budget), trialSize: Math.min(AGAIN_TRIAL, t.can), skip: weakSteps(s.starterJob?.trial?.again) };
}

/** The counts a run starts with and its cap, or why it can't start: nothing is spent before the balance is known. */
export async function openAgain(p: { maxCredits: number; trial?: boolean }, o: RunOpts): Promise<{ maxCredits: number; again: AgainCounts } | { error: string }> {
  const env = o.env ?? process.env;
  const v = await againPreview({ env, fetch: o.fetch });
  if (!v.can) return { error: "Nobody is left to try a second time." };
  if (v.left === null && !p.maxCredits) return { error: "The credits left can't be read right now. Try again, or type the most to spend." };
  if (v.budgetLeft <= 0) return { error: "This month's spending limit is reached, so no paid work can start. The credits left are not the reason." };
  if (v.left !== null && v.left <= v.reserve) return { error: "The credits left are down to the reserve, so nothing can start." };
  const limit = p.trial ? AGAIN_TRIAL : v.can;
  const most = Math.min(...[p.maxCredits || Infinity, limit * PERSON_MAX, v.left === null ? Infinity : v.left - v.reserve]);
  return {
    maxCredits: most,
    again: {
      limit, trial: !!p.trial, tried: 0, matched: 0, found: 0, rejected: 0, credits: 0, noMatch: 0, weak: 0, several: 0, place: 0, noFirm: 0, failed: 0, errors: {}, down: [], steps: {},
      skipped: p.trial ? [] : v.skip, capTyped: !!p.maxCredits, reserve: v.reserve, left: v.left, budgetLeft: v.budgetLeft,
    },
  };
}

/** The run is stopping: nothing more is asked for the person in hand, who is tried again another time. */
class Halt extends Error {}

/* ---------- reading each answer: the address and whether it is verified. "drift" when the answer has no shape known here ---------- */

type Found = { email: string; verified: boolean; place?: string | null } | null | "drift";
const inside = (r: Rec, key: string): Rec | null => obj(obj(r.data)?.[key]) ?? obj(obj(r.records)?.[key]) ?? (Array.isArray(r.records) ? obj(r.records[0]) : null) ?? obj(r.data);
const FIND: Record<Exclude<AgainStep, "domain" | "name" | "match" | "enrich">, { ask: (x: { name: string; link: string; domain: string }) => Rec; read: (r: Rec) => Found }> = {
  blitzapi: {
    ask: (x) => ({ provider: "blitzapi", capability: "people/email", options: { person_linkedin_url: x.link } }),
    read: (r) => {
      const c = inside(r, "result");
      if (!c || (typeof c.found !== "boolean" && !str(c.email))) return "drift";
      return c.found === false || !str(c.email) ? null : { email: str(c.email), verified: true };
    },
  },
  anymailfinder: {
    ask: (x) => ({ provider: "anymailfinder", capability: "people/email-linkedin", options: { linkedin_url: x.link } }),
    read: (r) => {
      const c = inside(r, "result");
      if (!c || !("email_status" in c)) return "drift";
      return str(c.valid_email) ? { email: str(c.valid_email), verified: str(c.email_status).toLowerCase() === "valid" } : null;
    },
  },
  trykitt: {
    ask: (x) => ({ provider: "trykitt", capability: "people/email-find", options: { fullName: x.name, domain: x.domain } }),
    read: (r) => {
      const c = inside(r, "result");
      if (!c || !("email" in c)) return "drift";
      if (!str(c.email).includes("@")) return null;
      return { email: str(c.email), verified: str(c.validity).toLowerCase() === "valid" && c.validSMTP !== false && c.validIdentity !== false };
    },
  },
  enrow: {
    ask: (x) => ({ provider: "enrow", capability: "people/email-find", options: { fullname: x.name, company_domain: x.domain } }),
    read: (r) => {
      const c = inside(r, "result");
      if (!c || !("qualification" in c || "email" in c)) return "drift";
      return str(c.email) ? { email: str(c.email), verified: str(c.qualification).toLowerCase() === "valid" } : null;
    },
  },
  aiark: {
    ask: (x) => ({ provider: "aiark", capability: "people/email-find", options: { url: x.link } }),
    read: (r) => {
      if (r.data === null || obj(r.data)?.data === null) return null;
      const c = obj(obj(r.data)?.data) ?? inside(r, "data");
      const list = obj(c?.email)?.output;
      if (!c || !Array.isArray(list)) return "drift";
      const place = placeText(c.location);
      const ok = list.map(obj).find((e) => e && str(e.address) && str(e.status).toUpperCase() === "VALID" && str(e.domainType).toUpperCase() === "SMTP" && e.generic !== true);
      const any = ok ?? list.map(obj).find((e) => e && str(e.address));
      return any ? { email: str(any.address), verified: !!ok, place } : null;
    },
  },
  findymail: {
    ask: (x) => ({ provider: "findymail", capability: "people/email-find", options: { name: x.name, domain: x.domain } }),
    read: (r) => {
      const d = obj(r.data) ?? obj(r.records);
      if (!d || !("contact" in d || "email" in d)) return "drift";
      const c = obj(d.contact) ?? (str(d.email) ? d : null);
      if (!c || !str(c.email)) return null;
      const said = str(c.status ?? c.verification ?? c.verification_status).toLowerCase();
      return { email: str(c.email), verified: c.verified !== false && (!said || /^(valid|verified|deliverable)$/.test(said)), place: placeText({ city: c.city, region: c.region, country: c.country }) };
    },
  },
};
type Finder = keyof typeof FIND;
const BY_LINK: ReadonlySet<Finder> = new Set(["blitzapi", "anymailfinder", "aiark"]);
/** Cheapest for each address kept first. */
export const FINDERS: readonly Finder[] = ["blitzapi", "anymailfinder", "trykitt", "enrow", "aiark", "findymail"];

/** The people in one profile answer, or null when it has no shape known here. */
function peopleOf(r: Rec): { people: Profile[]; total: number } | null {
  const d = obj(r.data);
  const rec = obj(r.records);
  const list = Array.isArray(d?.people) ? d.people : Array.isArray(rec?.people) ? rec.people : Array.isArray(r.records) ? r.records : Array.isArray(r.data) ? r.data : null;
  if (!list) return null;
  const total = obj(d?.metadata)?.total ?? obj(r.metadata)?.total;
  const people = list.map(profileOf).filter((p): p is Profile => !!p);
  return { people, total: typeof total === "number" ? Math.max(total, list.length) : list.length };
}

/** Go through a second pass to its end, from wherever its record and the ledger say it got to. */
export async function driveAgain(run: StarterRun, o: RunOpts): Promise<StarterRun> {
  const c = run.again!;
  const env = o.env ?? process.env;
  const now = o.now ?? (() => new Date().toISOString());
  const log = o.log ?? ((l: string) => console.log(l));
  const waits = o.rateWaits ?? RATE_WAITS;
  const apiKey = env.FIRECRAWL_API_KEY?.trim() ?? "";
  // A provider given up on before a restart is given another go.
  c.down = [];
  const down = new Set<string>();
  const fails = new Map<string, number>();
  const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

  const stop = (why: StarterStop) => {
    if (run.endedAt) return;
    run.stopped = why;
    run.endedAt = now();
  };

  /* ---------- money ---------- */
  /** The highest price of the calls that have not answered yet. */
  let going = 0;
  let read: { left: number; spentThen: number } | null = null;
  let readAt = 0;
  let reading: Promise<void> | null = null;
  const readBalance = async () => {
    const spentThen = c.credits;
    let left = await creditsLeft({ apiKey, fetch: o.fetch });
    for (let i = 0; left === null && i < waits.length && i < 3; i++) {
      await sleep(waits[i]);
      left = await creditsLeft({ apiKey, fetch: o.fetch });
    }
    readAt = Date.now();
    if (left !== null) read = { left, spentThen };
    else {
      read = null;
      c.left = null;
      if (!c.capTyped) stop("balance");
    }
    c.budgetLeft = await budgetLeft();
  };
  const leftNow = () => (read ? Math.max(0, read.left - (c.credits - read.spentThen)) : null);
  /** Whether a call at this price may go; its price is held until it answers. It stops the run, with the reason, when it may not. */
  const fits = async (price: number): Promise<boolean> => {
    if (Date.now() - readAt >= (o.balanceEveryMs ?? BALANCE_EVERY_MS)) await (reading ??= readBalance().finally(() => (reading = null)));
    if (run.endedAt) return false;
    const budget = await budgetLeft();
    if (run.endedAt) return false;
    if (budget < going + price) return stop("budget"), false;
    const left = leftNow();
    if (left === null && !c.capTyped) return stop("balance"), false;
    if (left !== null && left - going - price < c.reserve) return stop("credits"), false;
    if (c.credits + going + price > run.maxCredits) return stop("cap"), false;
    // Held here, with nothing awaited since the checks: two calls never fit into the same last credits.
    going += price;
    return true;
  };

  /* ---------- one call ---------- */
  const use = (step: AgainStep) => !c.skipped.includes(step) && !down.has(PROVIDER_OF[step]);
  interface Person {
    t: AgainTarget;
    credits: number;
    failed: Set<string>;
  }
  const failedAt = (p: Person, step: AgainStep, whole = false) => {
    const who = PROVIDER_OF[step];
    p.failed.add(step);
    c.errors[who] = (c.errors[who] ?? 0) + 1;
    const n = (fails.get(who) ?? 0) + 1;
    fails.set(who, n);
    if ((whole || n >= MAX_FAILS) && !down.has(who)) {
      down.add(who);
      c.down.push(who);
    }
  };
  /** One step's answer read by `as`, or null: nobody, or the provider failed (then the person is marked, to be tried later). */
  const call = async <T>(p: Person, step: AgainStep, body: Rec, as: (r: Rec) => T | null | "drift"): Promise<T | null> => {
    if (!use(step)) {
      if (down.has(PROVIDER_OF[step]) && !c.skipped.includes(step)) p.failed.add(step);
      return null;
    }
    const price = STEP_PRICE[step];
    if (!(await fits(price))) throw new Halt();
    const k = (c.steps[step] ??= { asked: 0, answered: 0, kept: 0, credits: 0 });
    k.asked++;
    try {
      // The same question has the same key, so it is billed once; a step that failed last time is asked afresh.
      const asked = createHash("sha256").update(JSON.stringify(body)).digest("base64url").slice(0, 10);
      const retry = p.t.before?.e?.includes(step) ? `-${(p.t.before.n ?? 1) + 1}` : "";
      const lo: LookupOpts = { apiKey, fetch: o.fetch, url: o.url, requestId: `starter2-${p.t.key}-${step}-${asked}${retry}`, timeoutMs: 90_000 };
      let r = await callCapability(body, lo, price);
      for (let i = 0; i < waits.length && !r.ok && r.out.s === "error" && r.out.code === "rate" && !run.endedAt; i++) {
        await sleep(waits[i]);
        r = await callCapability(body, lo, price);
      }
      const answer = r.ok ? as(r.r) : null;
      // What the answer says it cost, else the listed price: a credit a person for profiles, 2 for Anymail Finder (3 at most).
      const listed = step === "domain" || step === "name" ? ((answer as { people?: unknown[] } | null)?.people?.length ?? 0) : step === "anymailfinder" ? 2 : price;
      const spent = r.ok ? creditsOf(r.top, r.r, answer !== null && answer !== "drift", listed) : r.out.credits;
      c.credits += spent;
      p.credits += spent;
      k.credits += spent;
      notePaid(spent, usdOfCredits(spent));
      if (!r.ok && r.out.s === "error") {
        if (r.out.code === "key" && !r.out.one) {
          stop(r.out.spent ? "credits" : "key");
          throw new Halt();
        }
        failedAt(p, step, r.out.code === "terms");
        return null;
      }
      if (answer === "drift") {
        failedAt(p, step);
        return null;
      }
      fails.set(PROVIDER_OF[step], 0);
      if (answer !== null) k.answered++;
      return answer;
    } finally {
      going -= price;
    }
  };

  /* ---------- one person ---------- */
  const people = (r: Rec) => {
    const x = peopleOf(r);
    return !x ? ("drift" as const) : x.people.length ? x : null;
  };
  type Resolved = { p: Profile; step: AgainStep } | "none" | "weak" | "several" | "place";
  const resolve = async (x: Person, k: Known): Promise<Resolved> => {
    const { t } = x;
    let weak = false;
    /** One place looked at: every profile of their name found there. */
    const judge = (found: { people: Profile[]; total: number }[], step: AgainStep): Resolved | null => {
      const named = new Map<string, Profile>();
      for (const f of found) {
        // More people than were returned: nobody can say who the others are.
        if (f.total > f.people.length) return "several";
        for (const p of f.people) if (sameFullName(k.name, p.name)) named.set(p.link?.toLowerCase() ?? `none-${named.size}`, p);
      }
      const here = [...named.values()].map((p) => ({ p, m: matchOf(p, k) })).filter((y) => y.m !== "none");
      if (here.length > 1) return "several";
      if (!here.length) return null;
      if (here[0].m === "weak") {
        weak = true;
        return null;
      }
      return barred(here[0].p.place) ? "place" : { p: here[0].p, step };
    };
    const places: { step: AgainStep; field: "domains" | "names"; value: string; current: boolean }[] = [];
    if (t.site) places.push({ step: "domain", field: "domains", value: t.site, current: true });
    for (const h of t.held.slice(0, MAX_CLIENTS)) {
      if (h.domain) places.push({ step: "domain", field: "domains", value: h.domain, current: h.current });
      if (h.name) places.push({ step: "name", field: "names", value: h.name, current: h.current });
    }
    for (const at of places) {
      if (weak) break;
      const got: { people: Profile[]; total: number }[] = [];
      // Current and past, both: a second person of the same name there is seen. Nobody costs nothing.
      for (const when of at.current ? ["current", "past"] : ["past", "current"]) {
        const r = await call(x, at.step, { provider: "fullenrich", capability: "people/search", options: { limit: 2, person_names: [{ value: t.name, exact_match: true }], [`${when}_company_${at.field}`]: [{ value: at.value, exact_match: true }] } }, people);
        if (r) got.push(r);
      }
      // Half an answer could hide a second person: a provider that failed here is asked again in a later run.
      if (got.length && x.failed.has(at.step)) return "none";
      const j = got.length ? judge(got, at.step) : null;
      if (j) return j;
    }
    if (!weak && t.link && publicLink(t.link)) {
      let r = await call(x, "match", { provider: "fullenrich", capability: "people/match", options: { linkedin_url: t.link } }, people);
      let step: AgainStep = "match";
      if (!r) {
        step = "enrich";
        r = await call(x, "enrich", { provider: "blitzapi", capability: "people/enrich", options: { person_linkedin_url: t.link } }, (y) => {
          const d = inside(y, "result");
          if (!d || (typeof d.found !== "boolean" && !d.person)) return "drift";
          const p = profileOf(d.person);
          return p ? { people: [p], total: 1 } : null;
        });
      }
      const j = r ? judge([r], step) : null;
      if (j && typeof j === "object") j.p.link ??= publicLink(t.link);
      if (j) return j;
    }
    return weak ? "weak" : "none";
  };

  const ask = async (t: AgainTarget): Promise<void> => {
    const x: Person = { t, credits: 0, failed: new Set() };
    const k: Known = { name: t.name, clients: t.clients ?? [], clientNames: t.clientNames ?? [], ...(t.site ? { site: t.site } : {}) };
    const end = (out: Omit<AgainOutcome, "t" | "credits">) => {
      c.tried++;
      const s = out.s === "miss" && x.failed.size && !out.place ? "error" : out.s;
      if (s === "error") c.failed++;
      pending.push({ t, credits: x.credits, ...out, s, ...(x.failed.size ? { failed: [...x.failed] } : {}) });
    };
    const r = await resolve(x, k);
    if (r === "place") {
      c.place++;
      return end({ s: "miss", matched: false, place: true });
    }
    if (typeof r === "string") {
      if (r === "several") c.several++;
      else if (r === "weak") c.weak++;
      else if (!x.failed.size) c.noMatch++;
      // Two people it could be, or an employee by that name: asking again changes nothing.
      if (r !== "none") x.failed.clear();
      return end({ s: "miss", matched: false });
    }
    c.matched++;
    c.steps[r.step]!.kept++;
    const p = r.p;
    const link = p.link;
    // The steps that found the profile are done: what fails from here is what a later run asks again.
    x.failed.clear();
    const trusted = t.g === "fp" && !!link && !!t.link && link.toLowerCase() === t.link.toLowerCase();
    const firms = ownFirms(p, k);
    const domain = firms.find((f) => f.domain)?.domain ?? null;
    if (!firms.length && !trusted) {
      c.noFirm++;
      return end({ s: "miss", matched: true, ...(link ? { link } : {}) });
    }
    const sameLink = !!link && t.asked.link?.toLowerCase() === link.toLowerCase();
    // A lookup by link gives the address where they work now: not asked for while a job on the profile is a client's.
    const elsewhere = p.jobs.some((j) => j.current && isClientJob(j, k));
    let rejected = false;
    for (const f of FINDERS) {
      if (BY_LINK.has(f) ? !link || (f !== "blitzapi" && elsewhere) : !domain) continue;
      if (f === "anymailfinder" && sameLink) continue;
      if (f === "findymail" && t.asked.site && t.asked.site === domain) continue;
      const got = await call(x, f, FIND[f].ask({ name: t.name, link: link ?? "", domain: domain ?? "" }), (y): Exclude<Found, "drift"> | "drift" => FIND[f].read(y));
      if (!got) continue;
      if (barred(got.place)) {
        c.place++;
        c.matched--;
        return end({ s: "miss", matched: false, place: true });
      }
      const ok = keepFound(got.email, got.verified, p, k, trusted);
      if (ok.ok) {
        c.found++;
        c.steps[f]!.kept++;
        return end({ s: "hit", matched: true, email: ok.email, ...(link ? { link } : {}) });
      }
      rejected = true;
    }
    if (rejected) c.rejected++;
    end({ s: rejected && !x.failed.size ? "rejected" : "miss", matched: true, ...(link ? { link } : {}) });
  };

  /* ---------- everyone ---------- */
  let pending: AgainOutcome[] = [];
  let lastSave = Date.now();
  let chain: Promise<void> = Promise.resolve();
  const save = (force = false): Promise<void> => {
    if (!force && pending.length < SAVE_EVERY && Date.now() - lastSave < SAVE_EVERY_MS) return Promise.resolve();
    const batch = pending;
    pending = [];
    lastSave = Date.now();
    c.left = leftNow();
    return (chain = chain.then(() => saveAgain(batch, run, now())));
  };
  const taken = new Set<string>();
  let queue: AgainTarget[] = [];
  let filling: Promise<void> | null = null;
  let empty = false;
  /** People started in this run, before a restart too. */
  let started = c.tried;
  const fill = async () => {
    await save(true);
    const { targets } = await againTargets({ limit: Math.min(CHUNK, c.limit - started), skip: taken, run: run.id, spread: c.trial });
    queue = targets;
    for (const t of targets) taken.add(t.key);
    if (!targets.length) empty = true;
  };
  const next = async (): Promise<AgainTarget | null> => {
    while (!run.endedAt && !empty && started < c.limit) {
      const t = queue.shift();
      if (t) {
        started++;
        return t;
      }
      await (filling ??= fill().finally(() => (filling = null)));
    }
    return null;
  };
  let broke: unknown = null;
  const worker = async () => {
    for (let t = await next(); t; t = await next()) {
      if (broke) return;
      if (!starterEnabled(env)) return stop("off");
      if (!apiKey) return stop("key");
      // Nobody can be found by name while that provider is out: someone with no link on file waits for a later run, untried.
      if (down.has("fullenrich") && (!t.link || down.has("blitzapi"))) {
        if (down.has("blitzapi")) return stop("error");
        started--;
        waiting = true;
        continue;
      }
      if (!(await mayAskAgain(t))) {
        started--;
        continue;
      }
      try {
        await ask(t);
      } catch (e) {
        if (!(e instanceof Halt)) throw e;
        return;
      }
      await save();
      if (o.delayMs) await sleep(o.delayMs);
    }
  };
  let waiting = false;
  try {
    await readBalance();
    if (read) c.left = leftNow();
    await Promise.all(Array.from({ length: parallelOf(env) }, () => worker().catch((e) => void (broke ??= e))));
    if (broke) throw broke;
    stop(waiting ? "error" : "done");
    await readBalance();
    await save(true);
    log(`starter emails: ${runWords(run)}`);
    return run;
  } catch (e) {
    console.error("starter emails: the second pass failed", e instanceof Error ? e.name : "error");
    // The record stays open: the next due check carries on from it.
    await chain.catch(() => undefined);
    await saveAgain(pending, run, now()).catch(() => undefined);
    throw e;
  }
}
