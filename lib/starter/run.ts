/**
 * Starter emails (lib/starter): the run, in the background, on the server.
 *
 *  - An admin starts it (POST /api/admin/starter): a pilot (PILOT: 100 companies, 100 fractionals,
 *    3,000 credits at most) or a full run with a chosen cap. Only with RN_STARTER=1 and the provider
 *    key set; off, nothing runs and nothing is sent.
 *  - Decision makers first, company by company in the order store.ts gives, then fractionals at
 *    their own firm's domain, then fractionals with no firm website by their public profile link.
 *  - Then fractionals with neither, search first (group fs): a web search (a snippet placing them in
 *    California or abroad skips them before any paid lookup); for an ended seat the profile lookup,
 *    then the firm path; for a current seat (or a profile naming a client) the firm path alone: the
 *    firm's website from the results, else one more search, else <name>.com, then the name and firm
 *    domain finder. One ledger entry per person, whatever the steps spent; each step checks the cap
 *    at its own price.
 *  - Fractionals only (mode "fractionals"): no decision makers; the profile-link path first (the
 *    cheapest), then the firm-site path, then search first, until `target` fractional emails are
 *    found or the cap is hit.
 *  - Every night (mode "nightly", maybeNightly): the same run under the night's own credits (lib/starter/night.ts), decision
 *    makers first, the newest leaders before the older ones, then the fractionals as in a full run, who have a fifth of the night
 *    kept for them. With nobody left there, decision makers go on with the rest.
 *  - The second pass (mode "again") goes its own way: lib/starter/again.ts.
 *  - Before every call the cap is checked at that call's listed price (LOOKUP_PRICE by name and
 *    domain, PROFILE_PRICE by profile link), so the run never spends past it. What each call spent
 *    is recorded.
 *  - Each person is written to the ledger as they are tried, in small batches, with the run's counts:
 *    a restart carries on (maybeStarter, from the scheduler's due check) and never asks for anyone
 *    twice. Each call carries the person's one-way key as its idempotency key, so a call repeated
 *    after a crash between the call and the save is not billed twice.
 *  - One run at a time per process, one in the state, and one across processes (holdRun): an admin's and the night's never go at once.
 *  - Logs carry counts only: never a name, an email or a domain.
 */
import { neverWhy } from "../clay/rules";
import { notePaid } from "../worker/meter";
import { paidOk, recordedRun } from "../worker/runs";
import { usdOfCredits } from "../worker/spend";
import { loadState } from "../table";
import { settingOf } from "../schedule";
import { leadersProgress } from "../leaders/types";
import { findEmailByProfile, findWorkEmail, realCost, webSearch, type Cost, type LookupOpts, type LookupOutcome, type SearchOutcome } from "./provider";
import { Night, holdRun, readNight } from "./night";
import { claimRun, dmTargets, nightTargets, fpTargets, frTargets, fsTargets, newRun, saveOutcomes, type StartParams, type Outcome, type Target } from "./store";
import { driveAgain, openAgain } from "./again";
import {
  LOOKUP_PRICE, NIGHT_PEOPLE_MAX, PROFILE_PRICE, SEARCH_PRICE, acceptEmail, acceptProfileEmail, acceptProfileHit, clientTitled, emptyCounts, emptyStarter, firmDomainFrom, firmFromProfile, firmFromResults,
  firmQuery, guessFirmDomain, namesakeOk, nightForFractionals, nightlyCredits, pickProfile, priceOf, runWords, searchQuery, snippetPlaces, starterEnabled, starterKeySet, starterProgress, type AgainCounts, type StarterRun, type StarterStop,
} from "./types";

/** A step of the search path that failed: the person is recorded as failed. */
class StepError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

const SAVE_EVERY = 10;
const SAVE_EVERY_MS = 15_000;
/** Errors in a row that stop a run. */
const MAX_ERRORS_IN_A_ROW = 10;
/** Waits after the provider says "too many" (ms), before trying the same person again. */
const RATE_WAITS = [2_000, 5_000, 15_000];

export interface RunOpts {
  env?: Record<string, string | undefined>;
  /** Tests pass a fake provider. */
  fetch?: typeof fetch;
  url?: string;
  searchUrl?: string;
  /** A pause between calls (ms). */
  delayMs?: number;
  rateWaits?: number[];
  log?: (line: string) => void;
  /** The second pass: how often the credits left are read again (ms). */
  balanceEveryMs?: number;
  now?: () => string;
  /** How long the lock of a run nobody touches is honored (ms, lib/starter/night.ts). */
  staleMs?: number;
}

const flight = globalThis as { __merlinStarterFlight?: Promise<StarterRun> | null };
export const starterRunning = () => starterProgress.running;

/** Why a run can't start now, in words for the admin, or null. */
export function cantStart(env: Record<string, string | undefined> = process.env): string | null {
  if (!starterEnabled(env)) return "Starter emails are off. Set RN_STARTER=1 in Railway to turn them on.";
  if (!starterKeySet(env)) return "The provider key isn't set. Set FIRECRAWL_API_KEY in Railway.";
  return null;
}

const spent = (r: StarterRun) => r.by.dm.credits + r.by.fr.credits + (r.by.fp?.credits ?? 0) + (r.by.fs?.credits ?? 0);
const foundFractionals = (r: StarterRun) => r.by.fr.found + (r.by.fp?.found ?? 0) + (r.by.fs?.found ?? 0);

/** Go through one run to its end (or its cap), from wherever its record says it got to. */
async function drive(run: StarterRun, o: RunOpts): Promise<StarterRun> {
  // A run recorded before the profile path carries on without it.
  run.by.fp ??= emptyCounts();
  run.profilesDone ??= [];
  const profilesDone = run.profilesDone;
  const profileLimit = (run.profileLimit ??= 0);
  // And before the search path.
  run.by.fs ??= emptyCounts();
  run.searchesDone ??= [];
  const searchesDone = run.searchesDone;
  const searchLimit = (run.searchLimit ??= 0);
  const env = o.env ?? process.env;
  const now = o.now ?? (() => new Date().toISOString());
  const log = o.log ?? ((l: string) => console.log(l));
  const apiKey = env.FIRECRAWL_API_KEY?.trim() ?? "";
  const waits = o.rateWaits ?? RATE_WAITS;
  let pending: Outcome[] = [];
  let lastSave = Date.now();
  const save = async (force = false) => {
    if (!force && pending.length < SAVE_EVERY && Date.now() - lastSave < SAVE_EVERY_MS) return;
    const batch = pending;
    pending = [];
    lastSave = Date.now();
    await saveOutcomes(batch, run, now());
  };
  let errorsInARow = 0;
  const stop = (why: StarterStop) => {
    run.stopped = why;
    run.endedAt = now();
  };

  // The night's own credits (lib/starter/night.ts): each call's price is set aside before it goes. A count that can't be read spends nothing.
  let night: Night | null = null;
  if (run.mode === "nightly") {
    night = await Night.open(run.id, run.startedAt.slice(0, 10), { env, now, fetch: o.fetch, waits, everyMs: o.balanceEveryMs }).catch(() => null);
    const over = night ? night.over() : ("count" as const);
    if (over) stop(over);
  }
  /** What the call in hand is known to have cost, told by the provider's side as it ends. */
  let cost: Cost = {};
  const onCost = (c: Cost) => void (cost = c);
  /** The credits to count for a call at this price. A night counts a failed one in full unless its cost was stated or it was plainly refused. */
  const counted = (price: number, out: { s: string; credits: number }): number => {
    if (!night) return out.credits;
    const real = out.s === "error" ? realCost(cost, price) : out.credits;
    night.settle(price, real);
    return real;
  };

  /** Ask for one person. False when the run must stop (the cap, the key, the terms, the switch, errors). */
  const ask = async (t: Target): Promise<boolean> => {
    if (!starterEnabled(env) || !apiKey) return stop(starterEnabled(env) ? "key" : "off"), false;
    // The spend brakes (lib/worker/spend.ts): starter emails are discretionary paid work, skipped from 95% of the month's budget.
    if (!(await paidOk("discretionary"))) return stop("budget"), false;
    if (spent(run) + priceOf(t.g) > run.maxCredits) return stop("cap"), false;
    const held = night ? await night.hold(priceOf(t.g)) : null;
    if (held) return stop(held), false;
    const c = run.by[t.g];
    let out: LookupOutcome = { s: "error", code: "rate", credits: 0 };
    for (let i = 0; i <= waits.length; i++) {
      const lo: LookupOpts = { apiKey, fetch: o.fetch, url: o.url, requestId: `starter-${t.key}`, onCost };
      out = t.g === "fp" ? await findEmailByProfile(t.link ?? "", lo) : await findWorkEmail(t.name, t.domain, lo);
      if (out.s !== "error" || out.code !== "rate" || i === waits.length) break;
      await new Promise((r) => setTimeout(r, waits[i]));
    }
    c.sent++;
    const credits = counted(priceOf(t.g), out);
    c.credits += credits;
    notePaid(credits, usdOfCredits(credits));
    if (out.s === "error") {
      c.errors++;
      pending.push({ t, s: "error", credits });
      if (out.code === "key" || out.code === "terms") return stop(out.code), false;
      if (++errorsInARow >= MAX_ERRORS_IN_A_ROW) return stop("error"), false;
    } else {
      errorsInARow = 0;
      if (out.s === "miss") pending.push({ t, s: "miss", credits });
      else {
        const ok = t.g === "fp" ? acceptProfileEmail(out.email, t.clients ?? [], out.verified) : acceptEmail(out.email, t.domain, out.verified, { freeMail: t.g === "fr" });
        if (ok.ok) {
          c.found++;
          pending.push({ t, s: "hit", credits, email: ok.email });
        } else {
          c.rejected++;
          pending.push({ t, s: "rejected", credits });
        }
      }
    }
    await save();
    if (run.target !== undefined && foundFractionals(run) >= run.target) return stop("target"), false;
    if (o.delayMs) await new Promise((r) => setTimeout(r, o.delayMs));
    return true;
  };

  /** Whether the person in hand got as far as the search (askBySearch). */
  let searched = false;
  /** One call, asked again after the provider says "too many". */
  const retry = async <R extends { s: string; code?: string }>(call: () => Promise<R>): Promise<R> => {
    let out = await call();
    for (let i = 0; i < waits.length && out.s === "error" && out.code === "rate"; i++) {
      await new Promise((r) => setTimeout(r, waits[i]));
      out = await call();
    }
    return out;
  };

  /**
   * Search first, for one fractional (group fs): the search, the profile lookup, the firm's website,
   * the finder at the firm's domain. One ledger entry for the person with everything the steps spent.
   * False when the run must stop.
   */
  const askBySearch = async (t: Target): Promise<boolean> => {
    if (!starterEnabled(env) || !apiKey) return stop(starterEnabled(env) ? "key" : "off"), false;
    if (!(await paidOk("discretionary"))) return stop("budget"), false;
    const c = run.by.fs;
    for (const k of ["profiles", "firms", "domains", "profileOwn", "profileClient", "firmHits", "guessed", "placeSkipped"] as const) c[k] ??= 0;
    const lo = (step: string) => ({ apiKey, fetch: o.fetch, url: o.url, searchUrl: o.searchUrl, requestId: `starter-${t.key}-${step}`, onCost });
    let credits = 0;
    let link: string | undefined;
    let rejected = false;
    const paid = (x: { s: string; credits: number }, price: number) => {
      const n = counted(price, x);
      credits += n;
      c.credits += n;
      notePaid(n, usdOfCredits(n));
    };
    /** The person's entry, then the run's checks. */
    const done = async (out: Omit<Outcome, "t" | "credits">, going = true): Promise<boolean> => {
      pending.push({ t, credits, ...(link ? { link } : {}), ...out });
      if (out.s === "hit") c.found++;
      else if (out.s === "rejected") c.rejected++;
      else if (out.s === "error") c.errors++;
      await save();
      if (!going) return false;
      if (run.target !== undefined && foundFractionals(run) >= run.target) return stop("target"), false;
      if (o.delayMs) await new Promise((r) => setTimeout(r, o.delayMs));
      return true;
    };
    /** A step that failed: the person is recorded as failed; the key or the terms stop the run, as do errors in a row. */
    const failed = async (code: string) => {
      if (code === "key" || code === "terms") return stop(code), done({ s: "error" }, false);
      if (++errorsInARow >= MAX_ERRORS_IN_A_ROW) return stop("error"), done({ s: "error" }, false);
      return done({ s: "error" });
    };
    let unfit: StarterStop = "cap";
    const fits = async (price: number): Promise<boolean> => {
      if (spent(run) + price > run.maxCredits) return (unfit = "cap"), false;
      const held = night ? await night.hold(price) : null;
      if (held) unfit = held;
      return !held;
    };
    /** The cap reached between steps: the person is recorded with what was spent, and the run stops. */
    const capped = () => (stop(unfit), done({ s: rejected ? "rejected" : "miss" }, false));

    // 1. The search.
    if (!(await fits(SEARCH_PRICE))) return stop(unfit), false;
    searched = true;
    const sr: SearchOutcome = await retry(() => webSearch(searchQuery(t.name), lo("s")));
    c.sent++;
    paid(sr, SEARCH_PRICE);
    if (sr.s === "error") return failed(sr.code);
    errorsInARow = 0;
    const clients = t.clients ?? [];
    // Before any paid lookup: a snippet that places them in California or abroad keeps them in Merlin.
    if (snippetPlaces(sr.results, t.name).some((location) => neverWhy({ location, companyCountry: "United States", companyRegion: null }))) {
      c.placeSkipped!++;
      return done({ s: "miss", place: true });
    }
    let prof = pickProfile(sr.results, t.name);
    // The namesake guard: a profile that shares no word with their function and names no firm is someone else's.
    if (prof && !namesakeOk(prof, t.fn, firmFromProfile(prof.title, prof.description, t.name, t.clientNames ?? []))) prof = null;
    const found = firmFromResults(sr.results, t.name, prof, t.clientNames ?? [], clients);
    if (prof) {
      c.profiles!++;
      link = prof.link;
    }
    if (found.firm) c.firms!++;

    /** The profile lookup: kept only at their own firm. True when kept. */
    const byProfile = async (): Promise<boolean | "stop"> => {
      if (!prof) return false;
      if (!(await fits(PROFILE_PRICE))) return "stop";
      const p = prof;
      const pr: LookupOutcome = await retry(() => findEmailByProfile(p.link, lo("p")));
      paid(pr, PROFILE_PRICE);
      if (pr.s === "error") throw new StepError(pr.code);
      if (pr.s !== "hit") return false;
      const ok = acceptProfileHit(pr.email, pr.verified, clients, { company: pr.company, jobTitle: pr.jobTitle, firm: found.firm });
      if (ok.ok) {
        c.profileOwn!++;
        kept = ok.email;
        return true;
      }
      rejected = true;
      if (ok.why === "a client's domain" || ok.why === "not their own firm") c.profileClient!++;
      return false;
    };
    /** The firm path: its website from the results, else one search, else <name>.com; then the finder there. True when kept. */
    const byFirm = async (): Promise<boolean | "stop"> => {
      let domain = found.domain;
      if (!domain && found.firm) {
        if (!(await fits(SEARCH_PRICE))) return "stop";
        const firm = found.firm;
        const fr: SearchOutcome = await retry(() => webSearch(firmQuery(firm), lo("f")));
        paid(fr, SEARCH_PRICE);
        if (fr.s === "error") throw new StepError(fr.code);
        domain = firmDomainFrom(fr.results[0]?.url, firm, clients);
        if (!domain && (domain = guessFirmDomain(firm, clients))) c.guessed!++;
      }
      if (!domain) return false;
      c.domains!++;
      if (!(await fits(LOOKUP_PRICE))) return "stop";
      const firmDomain = domain;
      const fw: LookupOutcome = await retry(() => findWorkEmail(t.name, firmDomain, lo("d")));
      paid(fw, LOOKUP_PRICE);
      if (fw.s === "error") throw new StepError(fw.code);
      if (fw.s !== "hit") return false;
      const ok = acceptEmail(fw.email, firmDomain, fw.verified, { freeMail: true });
      if (ok.ok && acceptProfileEmail(ok.email, clients, true).ok) {
        c.firmHits!++;
        kept = ok.email;
        return true;
      }
      rejected = true;
      return false;
    };
    // A current seat, or a profile that reads "Fractional <role> at <a client>": the profile lookup
    // would return the client's address, so the firm path alone. An ended seat: the profile first.
    const firmOnly = !!t.current || (!!prof && clientTitled(prof.title, prof.description, t.name, t.clientNames ?? []));
    let kept: string | null = null;
    try {
      for (const step of firmOnly ? [byFirm] : [byProfile, byFirm]) {
        const r = await step();
        if (r === "stop") return capped();
        if (r) return done({ s: "hit", email: kept! });
      }
    } catch (e) {
      if (e instanceof StepError) return failed(e.code);
      throw e;
    }
    return done({ s: rejected ? "rejected" : "miss" });
  };

  try {
    // Decision makers, company by company. `most`: the credits a night lets them use while fractionals wait. Whatever isn't
    // known to be a fractional's counts as theirs, a call lost with a restart too.
    const decisionMakers = async (most = Infinity) => {
      const full = () => !!night && night.used - run.by.fr.credits - run.by.fp.credits - run.by.fs.credits + LOOKUP_PRICE > most;
      while (!run.endedAt && !full() && run.companiesDone.length < run.companyLimit) {
        const limit = Math.min(25, run.companyLimit - run.companiesDone.length);
        // A night goes by person: a company may come again for someone older there, and the ledger says who was asked.
        const batch = night ? await nightTargets({ limit }) : await dmTargets({ skip: run.companiesDone, limit });
        if (!batch.length) break;
        for (const co of batch) {
          if (run.endedAt) break;
          let asked = 0;
          for (const t of co.people) {
            if (full() || !(await ask(t))) break;
            asked++;
          }
          if (asked && !run.companiesDone.includes(co.companyId)) {
            run.by.dm.companies++;
            run.companiesDone.push(co.companyId);
          }
          if (full() || (!asked && run.endedAt)) break;
          if (run.companiesDone.length >= run.companyLimit) break;
        }
        // Save before the next batch is chosen: the ledger is what keeps a person from being chosen twice.
        await save(true);
      }
    };
    await decisionMakers(night ? run.maxCredits - nightForFractionals(run.maxCredits) : undefined);
    const byFirmSite = async () => {
      while (!run.endedAt && run.fractionalsDone.length < run.fractionalLimit) {
        const batch = await frTargets({ skip: run.fractionalsDone, limit: Math.min(25, run.fractionalLimit - run.fractionalsDone.length) });
        if (!batch.length) break;
        for (const t of batch) {
          const going = await ask(t);
          if (!going && run.stopped !== "target") break;
          run.by.fr.companies++;
          run.fractionalsDone.push(t.key);
          if (!going || run.fractionalsDone.length >= run.fractionalLimit) break;
        }
        await save(true);
      }
    };
    const byProfile = async () => {
      while (!run.endedAt && profilesDone.length < profileLimit) {
        const batch = await fpTargets({ skip: profilesDone, limit: Math.min(25, profileLimit - profilesDone.length) });
        if (!batch.length) break;
        for (const t of batch) {
          const going = await ask(t);
          if (!going && run.stopped !== "target") break;
          run.by.fp.companies++;
          profilesDone.push(t.key);
          if (!going || profilesDone.length >= profileLimit) break;
        }
        await save(true);
      }
    };
    const bySearch = async () => {
      while (!run.endedAt && searchesDone.length < searchLimit) {
        const batch = await fsTargets({ skip: searchesDone, limit: Math.min(25, searchLimit - searchesDone.length) });
        if (!batch.length) break;
        for (const t of batch) {
          searched = false;
          const going = await askBySearch(t);
          // Stopped before this person's search (the cap, the switch): not considered.
          if (!going && !searched) break;
          run.by.fs.companies++;
          searchesDone.push(t.key);
          if (!going || searchesDone.length >= searchLimit) break;
        }
        await save(true);
      }
    };
    // Then fractionals: at their firm's domain, then by profile link, then search first. Fractionals only: by profile link first (the cheapest).
    if (run.mode === "fractionals") {
      await byProfile();
      await byFirmSite();
      await bySearch();
    } else {
      await byFirmSite();
      await byProfile();
      await bySearch();
    }
    // No fractional left: what they didn't use is the decision makers'.
    if (night) await decisionMakers();
    if (!run.endedAt) stop("done");
    await night?.close().catch(() => undefined);
    await save(true);
    log(`starter emails: ${runWords(run)}`);
    return run;
  } catch (e) {
    console.error("starter emails: the run failed", e instanceof Error ? e.name : "error");
    await night?.close().catch(() => undefined);
    // The record stays open: the next due check carries on from it.
    await saveOutcomes(pending, run, now()).catch(() => undefined);
    throw e;
  }
}

/** Run one in this process (a second call while one runs gets the same run). `free` gives the lock back once it ends (holdRun). */
function fly(run: StarterRun, o: RunOpts, free: () => Promise<void>): Promise<StarterRun> {
  // Recorded for Data operations (lib/worker/runs.ts), with its paid calls: the spend brakes count them.
  flight.__merlinStarterFlight ??= recordedRun(
    "starter",
    async () => {
      starterProgress.running = true;
      try {
        return await (run.again ? driveAgain(run, o) : drive(run, o));
      } finally {
        starterProgress.running = false;
        flight.__merlinStarterFlight = null;
        await free().catch(() => undefined);
      }
    },
    (r) => r.again ? { done: r.again.tried, failed: r.again.failed, ...(r.stopped && r.stopped !== "done" ? { stopped: r.stopped } : {}) } : ({ done: Object.values(r.by).reduce((n, c) => n + (c?.sent ?? 0), 0), failed: Object.values(r.by).reduce((n, c) => n + (c?.errors ?? 0), 0), ...(r.stopped && r.stopped !== "done" ? { stopped: r.stopped } : {}) }),
  );
  return flight.__merlinStarterFlight;
}

/**
 * Start a run (the admin's control). Returns the run started, or why not. The run goes on in the
 * background; `wait` (tests) returns once it ends.
 */
export async function startStarter(
  p: Omit<StartParams, "profiles"> & { profiles?: number },
  o: RunOpts & { wait?: boolean } = {},
): Promise<{ ok: true; run: StarterRun; done?: Promise<StarterRun> } | { ok: false; error: string }> {
  const why = cantStart(o.env);
  if (why) return { ok: false, error: why };
  if (flight.__merlinStarterFlight) return { ok: false, error: "A run is going already." };
  let open: { maxCredits: number; again: AgainCounts } | null = null;
  if (p.mode === "again") {
    // The second pass: the credits left are read before it can start.
    const v = await openAgain(p, o);
    if ("error" in v) return { ok: false, error: v.error };
    open = v;
  }
  const free = await holdRun(o.staleMs);
  if (!free) return { ok: false, error: "A run is going already." };
  const run = { ...newRun(p, (o.now ?? (() => new Date().toISOString()))()), ...open };
  // Given back too when the claim throws: a lock nobody uses would be touched for as long as this process lives.
  const claimed = await claimRun(run).catch(async (e) => {
    await free();
    throw e;
  });
  if (!claimed) return await free(), { ok: false, error: "A run is going already." };
  const done = fly(run, o, free);
  if (!o.wait) done.catch(() => undefined);
  return { ok: true, run, ...(o.wait ? { done } : {}) };
}

/**
 * The scheduler's due check: a run the state says is unfinished (the server restarted mid-run)
 * carries on, only with the switch on and the key set. Cheap: reads the state in memory.
 */
export async function maybeStarter(o: RunOpts = {}): Promise<boolean> {
  if (cantStart(o.env) || flight.__merlinStarterFlight) return false;
  const s = await loadState();
  const cur = (s.starterJob ?? emptyStarter()).current;
  if (!cur || cur.endedAt) return false;
  const free = await holdRun(o.staleMs);
  if (!free) return false;
  // What it got to, read again once the lock is held.
  const at = await loadState().then((s) => s.starterJob?.current, () => null);
  if (!at || at.endedAt || flight.__merlinStarterFlight) return await free(), false;
  void fly(structuredClone(at), o, free).catch(() => undefined);
  return true;
}

/** Hours after the leaders read was due that a night goes without it: the read is off, or never ended. */
const NIGHT_LATE_HOURS = 3;
let badCountDay = "";
/**
 * The scheduler's due check for the night (RN_STARTER_NIGHTLY, lib/starter/night.ts): once a UTC day, once that day's read of
 * leadership pages has ended. The day and the run's place are claimed together, so an admin's run and the night's never go at
 * once: with one going, the night waits for a later look. A night with nobody to ask for spends nothing.
 */
export async function maybeNightly(nowMs = Date.now(), o: RunOpts = {}): Promise<boolean> {
  const maxCredits = nightlyCredits(o.env);
  if (!maxCredits || cantStart(o.env) || flight.__merlinStarterFlight) return false;
  const s = await loadState();
  const job = s.starterJob ?? emptyStarter();
  const day = new Date(nowMs).toISOString().slice(0, 10);
  if ((job.current && !job.current.endedAt) || (job.nightly && job.nightly.day >= day)) return false;
  const read = s.leadersDaily?.day === day && !!s.leadersRun?.endedAt && s.leadersRun.endedAt >= s.leadersDaily.at;
  if (leadersProgress.running || (!read && new Date(nowMs).getUTCHours() < Math.min(23, settingOf(s.schedule, "leaders").hourUtc + NIGHT_LATE_HOURS))) return false;
  const free = await holdRun(o.staleMs);
  if (!free) return false;
  try {
    const now = o.now ?? (() => new Date().toISOString());
    const startedAt = new Date(nowMs).toISOString();
    if ((await readNight()).day >= day) return await free(), false;
    const run = newRun({ mode: "nightly", maxCredits, companies: NIGHT_PEOPLE_MAX, fractionals: NIGHT_PEOPLE_MAX, profiles: NIGHT_PEOPLE_MAX, searches: NIGHT_PEOPLE_MAX }, startedAt);
    if (!(await claimRun(run, day))) return await free(), false;
    await (await Night.open(run.id, day, { env: o.env ?? process.env, now, waits: [] })).claim();
    void fly(run, o, free).catch(() => undefined);
    return true;
  } catch (e) {
    await free().catch(() => undefined);
    if (badCountDay !== day) console.error("starter emails: the night's count can't be read or written, so nothing runs", e instanceof Error ? e.name : "error");
    badCountDay = day;
    return false;
  }
}

/** Tests: wait for the run going in this process, if any. */
export const starterFlight = () => flight.__merlinStarterFlight ?? null;
