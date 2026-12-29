/**
 * Money's made-up members (scripts/moneyWorlds.mts) as a data folder for the real app: one member for each world, with their
 * clients in State.money, their proposals and wins in the Pipeline and their seats on the companies' records. The same records
 * make the page in the suite's own process, so what a screen says can be held against lib/moneyPage.ts to the letter.
 *
 * A world has its own day ("2027-01-20"), so a server runs on one day: moneyEnv() moves its clock (scripts/shiftClock.cjs), and
 * browserClock() the browser's. For scripts/test-money-ui.mts, and by hand for pictures. Every company, person and token is invented.
 */
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { monthsApart } from "../lib/money";
import type { MoneySource } from "../lib/moneyTypes";
import { ICP, WORLD_UNSET, worldEnv } from "./homeLoopWorld.mts";
import { WORLDS } from "./moneyWorlds.mts";
import { made } from "./pipe2World.mts";

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
/** "golden", or "golden:leaving" for a copy of it that one walk can change without the next one seeing it. */
export const worldOf = (key: string): MoneySource => WORLDS[key.split(":")[0]]();
export const moneyToken = (key: string): string => `tok-moneyui-${plain(key)}-0001`;
export const moneyMember = (key: string): string => `mem_moneyui_${plain(key)}`;
/** 10 in the morning in New York: the same day everywhere but the far east. */
export const nowOf = (day: string): number => Date.parse(`${day}T15:00:00Z`);

/** Writes the folder, and gives back each member's records as they were written, ids and all. */
export function writeMoneyWorld(dir: string, worlds: readonly string[]): Record<string, MoneySource> {
  const sources: Record<string, MoneySource> = Object.fromEntries(worlds.map((k) => [k, worldOf(k)]));
  const t0 = nowOf(sources[worlds[0]].today);
  const ids = new Map<string, string>();
  /** A company on Merlin, by its name: the deals and the seats need one. */
  const co = (name: string): string => {
    const id = ids.get(name) ?? `c_mu${plain(name).slice(0, 18)}`;
    ids.set(name, id);
    return id;
  };
  // Vera in every world. Two members never share a name, or each would hold the other's seats.
  const nameOf = (k: string) => (k === "golden" ? "Vera Tran" : `Vera Tran${plain(k)}`);
  const engagements: unknown[] = [];
  const pipeline: Record<string, unknown> = {};
  const money: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(sources)) {
    const at = nowOf(x.today);
    // A deal's id is its own in every world, and what a win became is named after it (lib/moneyWins.ts).
    const own = (id: string) => `${plain(k)}-${id}`;
    const named = (id: string) => id.replace(/^(m[ct]_)(?=d-)/, `$1${plain(k)}-`);
    x.deals = x.deals.map((d) => ({ ...d, id: own(d.id) }));
    x.suggestions = x.suggestions.map((s) => (s.from === "won" ? { ...s, id: own(s.id) } : s));
    x.clients = x.clients.map((c) => ({ ...c, id: named(c.id), ...(c.dealId ? { dealId: own(c.dealId) } : {}), terms: c.terms.map((t) => ({ ...t, id: named(t.id), ...(t.deal ? { deal: own(t.deal) } : {}), ...(t.replaces ? { replaces: named(t.replaces) } : {}) })) }));
    const won = (id: string, name: string, t: { kind?: string; amount?: unknown; start?: unknown; months?: unknown }) =>
      made(id, co(name), at, {
        at: { reach: 40, sent: 34, replied: 28, meeting: 20, proposal: 10, won: 1 },
        to: { name: "Marcus Bell", role: "CFO", decides: true },
        ...(!t.amount ? {} : t.kind === "project" ? { once: Number(t.amount) } : { value: { amount: Number(t.amount), per: "month" } }),
        ...(t.start ? { start: String(t.start).slice(0, 7) } : {}),
        ...(t.months ? { months: Number(t.months) } : {}),
      });
    const entries: unknown[] = x.deals.filter((d) => !d.won).map((d) =>
      made(d.id, co(d.name), at, {
        at: { reach: 40, sent: 34, replied: 28, meeting: 20, proposal: 10 },
        due: 3,
        to: { name: "Marcus Bell", role: "CFO", decides: true },
        ...(d.once ? { once: d.cents / 100 } : d.cents ? { value: { amount: d.cents / 100, per: "month" } } : {}),
        ...(d.noStart ? {} : { start: d.start }),
        ...(d.saidYes ? { saidYes: d.saidYes } : {}),
        ...(d.months ? { months: d.months } : {}),
        ...(d.months && d.then ? { then: d.then } : {}),
        ...(d.moved ? { moved: d.moved } : {}),
      }),
    );
    // Won deals are written where they come from, on the board alone: the server puts them on their client itself.
    for (const c of x.clients) for (const t of c.terms) if (t.fresh) entries.push(won(t.deal!, c.name, { kind: t.kind, amount: t.cents / 100, start: t.start, months: t.start && t.until ? monthsApart(t.start.slice(0, 7), t.until.slice(0, 7)) + 1 : null }));
    const book = x.clients.flatMap((c) => (c.from === "won" ? [] : [{ ...c, terms: c.terms.filter((t) => !t.fresh) }]));
    for (const s of x.suggestions) {
      if (s.from === "won") entries.push(won(s.id, s.face.name, s.term ?? {}));
      else engagements.push({ id: `e_mu${plain(k)}${plain(s.face.name).slice(0, 12)}`, companyId: co(s.face.name), verified: true, fields: { source: "Member", operator: nameOf(k), role: s.line, function: "Sales", type: "Fractional", status: "Active", start: "2026-08", end: "Ongoing" } });
    }
    pipeline[moneyMember(k)] = { entries, intros: [] };
    money[moneyMember(k)] = { clients: book, ...(x.goal.length ? { goal: x.goal } : {}), ...(x.drafts.length ? { drafts: x.drafts } : {}), ...(x.sow?.agreed ? { agreedAt: iso(at - DAY) } : {}), later: x.later, real: x.real };
  }
  const full = { industry: "SaaS", employees: "51-200", businessModel: "B2B", motion: "Inside sales", customerSize: "Mid-market", dealSize: "$15K–$50K", salesCycle: "30–90 days", hq: "Denver, CO" };
  writeFileSync(
    path.join(dir, "intel-seed.json"),
    JSON.stringify({
      builtAt: iso(t0 - 300 * DAY),
      members: worlds.map((k) => ({ id: moneyMember(k), name: nameOf(k), email: `moneyui-${plain(k)}@example.com`, title: "Fractional CRO", token: moneyToken(k) })),
      companies: [...ids].map(([name, id]) => ({ id, fields: { name, website: `${plain(name)}.example`, ...full } })),
      engagements,
      contacts: [],
    }),
  );
  const each = <T,>(v: T) => Object.fromEntries(worlds.map((k) => [moneyMember(k), v]));
  writeFileSync(
    path.join(dir, "intel.json"),
    JSON.stringify({
      ledger: [], values: {}, unlocks: {}, conversations: [], inviteJoins: [],
      seen: each(iso(t0 - DAY)),
      profiles: each({ function: "Sales", title: "Fractional CRO", picture: { kind: "set", n: 3 }, onboarded: true, icp: ICP, journey: { explore: iso(t0 - 9 * DAY), invite: iso(t0 - 9 * DAY), draft: iso(t0 - 8 * DAY), slackEmail: iso(t0 - 9 * DAY) } }),
      pipeline,
      money,
      peers: { passes: [], teams: [], invites: [], circles: [], mutes: {}, seen: {} },
      billing: { members: each({ proUntil: iso(t0 + 20 * DAY), paidSince: iso(t0 - 76 * DAY), subscriptionId: "sub_made_up", interval: "month", trialStartedAt: iso(t0 - 90 * DAY), trialEndsAt: iso(t0 - 76 * DAY), notices: { trialEndedSeen: iso(t0), proWelcomeSeen: iso(t0) } }), events: [], payments: [], ended: [] },
      radar: { lastRunAt: iso(t0 - 3_600_000), lastRunDay: iso(t0).slice(0, 10), members: {}, stats: { runs: 1, sent: 0, emails: 0, slack: 0, instant: 0 } },
    }),
  );
  return sources;
}

/** The app's settings for these members on their day. Nothing of this machine's own settings that would send or read anything. */
export function moneyEnv(dir: string, base: string, day: string, more: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env = { ...process.env, ...worldEnv(dir, base) } as NodeJS.ProcessEnv;
  for (const k of WORLD_UNSET) delete env[k];
  Object.assign(env, {
    TZ: "UTC", RN_PIPE2: "1", RN_MONEY: "1", RN_MONEY_SOW: "1",
    RN_TEST_NOW: iso(nowOf(day)), NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require ${path.resolve(import.meta.dirname, "shiftClock.cjs")}`.trim(),
    ...more,
  });
  return env;
}
/** The same moment in a page, as an init script. */
export const browserClock = (day: string): string => (createRequire(import.meta.url)("./shiftClock.cjs") as { shiftClock(ms: number): string }).shiftClock(nowOf(day));
