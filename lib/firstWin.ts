/**
 * First win (PMF F1, the owner's logic doc): within five minutes of signing up, a new member sees how many openings sit
 * inside the network they already have, then their three best.
 *
 * The reveal counts five things, each a real count of companies, each with the list it was counted from:
 *
 *   hired    matching companies that hired the member's function as a fractional before
 *   need     matching companies with a live need in the function now: a relevant open role, a leadership seat that just
 *            ended with nobody in it, or a first hire in the function (roles posted with no seat or leader on file)
 *   know     matching companies where someone the member knows works now (their LinkedIn file, contacts file, Google)
 *   decide   matching companies building the function for the first time where the member knows a founder or someone
 *            who decides (by title, lib/decidesTitle.ts)
 *   peers    matching companies the member can reach through a fractional they are connected with on Merlin
 *
 * The headline is the count of DISTINCT companies across the rows, never their sum. A row at zero is left out. Nothing is
 * rounded. A company counts only inside the member's ideal client limits (lib/idealClient.ts crystalFits: no limit the
 * record answers says no, at least one says yes), never one of the member's own (a client, a seat that is theirs, a deal
 * they won), never a fractional firm, never one they hid. With neither a function nor an ideal client nothing is
 * counted: the count would be the whole table.
 *
 * With no network connected (no file, no Google, no fractional connected on Merlin) the reveal reads from the function
 * and ideal client only: the first two rows, called companies that fit, and the connect step is the main button.
 *
 * Each step of set-up shows its payoff before it asks (stepPayoff): a real count from the same companies.
 *
 * Pure and client safe: no I/O. lib/firstWinView.ts gathers the inputs on the server; scripts/test-first-win.mts checks
 * every count against its list.
 */
import { crystalFits, icpIsBlank, type FitFacts } from "./idealClient";
import type { Icp, OnboardDraft } from "./tableTypes";

export type FwRowKey = "hired" | "need" | "know" | "decide" | "peers";
export const FW_ROWS: readonly FwRowKey[] = ["hired", "need", "know", "decide", "peers"];
/** The rows that read the member's network: left out while none is connected. */
export const FW_NET_ROWS: readonly FwRowKey[] = ["know", "decide", "peers"];

export type FwNeed = "role" | "ended" | "first";

/** A company as the reveal reads it (its public id). */
export interface FwCo {
  id: string;
  /** The member sees its name. A locked company is described by its free facts, never named. */
  open: boolean;
  facts: FitFacts;
  firm?: boolean;
  /** A fractional seat in the member's function is on file there (not the member's own). */
  hired: boolean;
  /** A live need in the member's function now, or null. */
  need: FwNeed | null;
  /** No fractional seat and no full-time leader in the function on file: the company builds it for the first time. */
  first: boolean;
  /** Merlin has people on record there (for the LinkedIn step's payoff). */
  people?: boolean;
}

export interface FwSources {
  google: boolean;
  linkedin: boolean;
  csv: boolean;
  /** A fractional the member is connected with on Merlin. */
  peers: boolean;
  /** A seat the member held is on file. */
  seats: boolean;
  /** The member invited a fractional. */
  invited: boolean;
}

export interface FwIn {
  fn: string | null;
  icp: Icp | null;
  cos: readonly FwCo[];
  /** The member's own companies (clients, seats that are theirs, deals won). */
  own: ReadonlySet<string>;
  /** Companies the member hid from their lists. */
  hidden?: ReadonlySet<string>;
  /** Company -> people the member knows who work there now. */
  know: ReadonlyMap<string, number>;
  /** Company -> of those, founders and people who decide. */
  decide: ReadonlyMap<string, number>;
  /** Companies reachable through a fractional the member is connected with on Merlin. */
  peers: ReadonlySet<string>;
  sources: FwSources;
  /** The member's past seats, for the seats step's payoff (companies like the ones they served). */
  seats?: readonly { industry: string | null; size: string | null }[];
  /** Company -> its opportunity order (lib/opportunity.ts Opportunity.order): more is better. */
  order?: ReadonlyMap<string, number>;
}

export interface FwRow {
  key: FwRowKey;
  /** Companies in the row: its count is ids.length, always. */
  ids: string[];
  /** People behind the know and decide rows (never a name). */
  people?: number;
  /** The row's words, with its count. */
  text: string;
}

export type FwState = "some" | "few" | "none" | "fit";
export type FwStepKey = "fn" | "icp" | "linkedin" | "google" | "seats" | "invite";
export interface FwStep {
  key: FwStepKey;
  /** What it does, named exactly. */
  head: string;
  /** The payoff, said before the ask, from a real count. Null when there is none to say. */
  payoff: string | null;
  /** The button, 2 to 4 words. */
  go: string;
}

export interface FirstWin {
  state: FwState;
  /** Distinct companies across the shown rows. */
  headline: number;
  /** The distinct companies themselves (headline === ids.length). */
  ids: string[];
  /** The rows over zero, in order. */
  rows: FwRow[];
  /** The three best (fewer when fewer were found), best first. */
  best: string[];
  /** The one step most likely to add more: the main button with none or no network, a second one with fewer than 3. */
  step: FwStep | null;
  /** The tab, headline and line the card says. */
  tab: string;
  head: string;
  line: string | null;
  /** The network was read (a file, Google or a fractional connected). */
  network: boolean;
}

export const FW_TAB = "Your first win";
export const FW_WORKING = "Merlin is reading your network";
/** While the count runs with no network connected (a file, Google or LinkedIn): nothing of theirs is being read. */
export const FW_WORKING_FIT = "Merlin is finding companies that fit you";
/** The working line: the network named only when one is connected. */
export const fwWorking = (network: boolean): string => (network ? FW_WORKING : FW_WORKING_FIT);
export const FW_NONE_HEAD = "Merlin needs one more thing.";
export const FW_SHOW = "Show my 3 best";
export const FW_HOW =
  "Merlin counts companies inside your ideal client limits, never your own clients. Each company counts once in the total, however many rows it is in. Nothing is rounded up. Locked companies are described, never named.";

const n = (x: number) => x.toLocaleString("en-US");
const cos = (x: number) => (x === 1 ? "company" : "companies");
const fnWord = (fn: string | null) => (fn && fn !== "Other" && fn !== "Executive" ? fn : null);

/** Inside the member's ideal client limits (none set: every company, once a function scopes the count). */
export function fwFits(icp: Icp | null | undefined, facts: FitFacts): boolean {
  return icpIsBlank(icp) || crystalFits(icp, facts);
}

/** A company the reveal may count at all: not the member's own, not hidden, not a firm, inside the limits. */
export function fwEligible(x: Pick<FwIn, "icp" | "own" | "hidden">, c: FwCo): boolean {
  if (c.firm || x.own.has(c.id) || x.hidden?.has(c.id)) return false;
  return fwFits(x.icp, c.facts);
}

const netOn = (s: FwSources) => s.google || s.linkedin || s.csv || s.peers;

export function fwRowText(key: FwRowKey, count: number, fn: string | null, people?: number): string {
  const f = fnWord(fn);
  switch (key) {
    case "hired":
      return `${n(count)} ${cos(count)} hired a fractional ${f ?? "leader"} before`;
    case "need":
      return `${n(count)} ${count === 1 ? "company shows" : "companies show"} a live ${f ? `${f} ` : ""}need now`;
    case "know":
      return people && people !== count
        ? `${n(people)} of your contacts and connections work at ${n(count)} of them`
        : `${n(count)} ${count === 1 ? "company has" : "companies have"} a contact or connection of yours`;
    case "decide":
      return `${n(count)} ${count === 1 ? "company builds" : "companies build"} ${f ?? "the function"} for the first time, and you know who decides`;
    case "peers":
      return `${n(count)} ${cos(count)} you can reach through a fractional on Merlin`;
  }
}

/**
 * The function and ideal client the reveal reads: the profile's, else (set-up put off with Not now) the answers the
 * member already gave in set-up, so Home never asks again for a function they picked (stress test, Dec 21, 2026).
 */
export function setupAnswers<M extends { function?: string | null; icp?: Icp | null; setupLater?: boolean; draft?: Pick<OnboardDraft, "function" | "icp"> | null }>(me: M): M {
  const d = me.setupLater ? me.draft : null;
  if (!d) return me;
  return { ...me, function: me.function || d.function || me.function, icp: icpIsBlank(me.icp) && !icpIsBlank(d.icp) ? d.icp : me.icp };
}

/** The one step most likely to add more, in the order set-up asks for them. */
export function fwStep(x: FwIn, rows?: readonly FwRow[]): FwStep | null {
  const s = x.sources;
  const p = (k: FwStepKey) => stepPayoff(x, k, rows);
  if (!fnWord(x.fn))
    return {
      key: "fn",
      head: "Pick your function",
      payoff: null,
      go: "Pick your function",
    };
  if (icpIsBlank(x.icp))
    return {
      key: "icp",
      head: "Describe your ideal client",
      payoff: p("icp"),
      go: "Describe your client",
    };
  if (!s.linkedin && !s.csv)
    return {
      key: "linkedin",
      head: "Upload your LinkedIn connections file",
      payoff: p("linkedin"),
      go: "Upload your LinkedIn file",
    };
  if (!s.google)
    return {
      key: "google",
      head: "Connect Google",
      payoff: p("google"),
      go: "Connect Google",
    };
  if (!s.seats)
    return {
      key: "seats",
      head: "Add a seat you held",
      payoff: p("seats"),
      go: "Add a seat",
    };
  if (!s.invited)
    return {
      key: "invite",
      head: "Invite a fractional",
      payoff: p("invite"),
      go: "Invite a fractional",
    };
  return null;
}

/**
 * A set-up step's payoff, said before the ask, from a real count over the same companies (null with nothing true to say):
 *   fn        companies that hired that function as a fractional
 *   icp       companies that match the ideal client (with none set: those that hired the function)
 *   seats     companies like the ones the member served (same industry and size as a past seat)
 *   linkedin  matching companies where Merlin has people on record
 *   google    people the member knows at matching companies (Google shows which ties are strong)
 *   invite    matching companies with no warm path yet (a fractional's network would add to them)
 */
export function stepPayoff(x: FwIn, key: FwStepKey, rows?: readonly FwRow[]): string | null {
  const f = fnWord(x.fn);
  const fit = x.cos.filter((c) => fwEligible(x, c));
  const say = (count: number, words: string) => (count > 0 ? `${n(count)} ${words}` : null);
  switch (key) {
    case "fn": {
      if (!f) return null;
      const c = x.cos.filter((c) => !c.firm && !x.own.has(c.id) && !x.hidden?.has(c.id) && c.hired).length;
      return say(c, `${cos(c)} hired a fractional ${f} before.`);
    }
    case "icp": {
      if (icpIsBlank(x.icp)) {
        const c = f ? x.cos.filter((c) => !c.firm && !x.own.has(c.id) && !x.hidden?.has(c.id) && c.hired).length : 0;
        return say(c, `${cos(c)} hired a fractional ${f}. See which fit you.`);
      }
      return say(fit.length, `${cos(fit.length)} match your ideal client.`);
    }
    case "seats": {
      const seats = (x.seats ?? []).filter((s) => s.industry || s.size);
      if (!seats.length) return say(fit.length, `${cos(fit.length)} fit you. Your seats find the closest.`);
      const like = fit.filter((c) =>
        seats.some((s) => (!s.industry || c.facts.industries?.includes(s.industry)) && (!s.size || c.facts.employees?.includes(s.size))),
      ).length;
      return say(like, `${cos(like)} look like the ones you served.`);
    }
    case "linkedin": {
      const c = fit.filter((c) => c.people).length;
      return say(c, `matching ${c === 1 ? "company has" : "companies have"} people on record. See who you know.`);
    }
    case "google": {
      const know = rows?.find((r) => r.key === "know");
      const people = know?.people ?? fit.reduce((a, c) => a + (x.know.get(c.id) ?? 0), 0);
      return say(people, `${people === 1 ? "person" : "people"} you know at matching companies. See which ties are strong.`);
    }
    case "invite": {
      const cold = fit.filter((c) => !(x.know.get(c.id) ?? 0) && !x.peers.has(c.id)).length;
      return say(cold, `matching ${cold === 1 ? "company has" : "companies have"} no warm path yet.`);
    }
  }
}

/** Companies that hired the function, whatever the ideal client says: what widening it could add. */
function widenPayoff(x: FwIn): string | null {
  const f = fnWord(x.fn);
  if (!f) return null;
  const c = x.cos.filter((c) => !c.firm && !x.own.has(c.id) && !x.hidden?.has(c.id) && c.hired).length;
  return c > 0 ? `${n(c)} ${cos(c)} hired a fractional ${f}. See which fit you.` : null;
}

/** The reveal: five counted rows, the distinct headline, the three best and the one next step. */
export function firstWin(x: FwIn): FirstWin {
  const net = netOn(x.sources);
  const scoped = !!fnWord(x.fn) || !icpIsBlank(x.icp);
  const fit = scoped ? x.cos.filter((c) => fwEligible(x, c)) : [];
  const lists: Record<FwRowKey, string[]> = {
    hired: [],
    need: [],
    know: [],
    decide: [],
    peers: [],
  };
  const people = { know: 0, decide: 0 };
  for (const c of fit) {
    if (fnWord(x.fn) && c.hired) lists.hired.push(c.id);
    if (c.need) lists.need.push(c.id);
    if (!net) continue;
    const k = x.know.get(c.id) ?? 0;
    if (k > 0) (lists.know.push(c.id), (people.know += k));
    const d = x.decide.get(c.id) ?? 0;
    if (d > 0 && c.first) (lists.decide.push(c.id), (people.decide += d));
    if (x.peers.has(c.id)) lists.peers.push(c.id);
  }
  const rows: FwRow[] = FW_ROWS.filter((k) => lists[k].length > 0).map((key) => {
    const ids = lists[key];
    const p = key === "know" ? people.know : key === "decide" ? people.decide : undefined;
    return {
      key,
      ids,
      ...(p !== undefined ? { people: p } : {}),
      text: fwRowText(key, ids.length, x.fn, p),
    };
  });
  const inRows = new Map<string, number>();
  for (const r of rows) for (const id of r.ids) inRows.set(id, (inRows.get(id) ?? 0) + 1);
  const ids = [...inRows.keys()];
  const headline = ids.length;
  const byId = new Map(fit.map((c) => [c.id, c]));
  const needRank: Record<FwNeed, number> = { role: 3, ended: 2, first: 1 };
  const best = ids
    .map((id, k) => ({
      id,
      k,
      o: x.order?.get(id) ?? 0,
      r: inRows.get(id) ?? 0,
      nd: byId.get(id)?.need ? needRank[byId.get(id)!.need!] : 0,
    }))
    .sort((a, b) => b.o - a.o || b.r - a.r || b.nd - a.nd || a.k - b.k)
    .slice(0, 3)
    .map((e) => e.id);
  // Every source is in and still fewer than 3: widening the ideal client is what adds more.
  const step =
    fwStep(x, rows) ??
    (headline < 3 && !icpIsBlank(x.icp)
      ? {
          key: "icp" as const,
          head: "Widen your ideal client",
          payoff: widenPayoff(x),
          go: "Edit ideal client",
        }
      : null);
  const f = fnWord(x.fn);
  const state: FwState = !headline ? "none" : !net ? "fit" : headline < 3 ? "few" : "some";
  const head =
    state === "none"
      ? FW_NONE_HEAD
      : state === "fit"
        ? `${n(headline)} ${cos(headline)} fit your${f ? ` ${f}` : ""} practice.`
        : `${n(headline)} ${headline === 1 ? "opening sits" : "openings sit"} in the network you already have.`;
  const line = state === "none" ? (step?.payoff ?? null) : state === "fit" ? "Connect your network to see who you know there." : null;
  return {
    state,
    headline,
    ids,
    rows,
    best,
    step,
    tab: FW_TAB,
    head,
    line,
    network: net,
  };
}

/** The member's sources as one signature, so the reveal reruns when a new one is connected. */
export function fwSourceKeys(s: FwSources): string[] {
  return (["google", "linkedin", "csv", "peers"] as const).filter((k) => s[k]);
}
/** A source connected since the reveal was last seen (or never seen): the reveal shows again. */
export const fwNewSource = (now: readonly string[], seen: readonly string[] | null | undefined) => !seen || now.some((k) => !seen.includes(k));
