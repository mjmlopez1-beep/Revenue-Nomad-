/**
 * On a cold start no scheduled email reads "not ready yet" as "nothing for this member" (owner, Dec 22, 2026).
 *
 *   npx tsx scripts/test-cold-emails.mts
 *
 * Home's made-up world (scripts/homeLoopWorld.mts) under RN_STRICT_PASSES=1, as scripts/test-cold-readers.mts: a state whose
 * passes are not kept and cannot be served from before, no member's last answer on hand, and a pass worked out at once throws.
 * For each of the four scheduled emails (lib/cadence), the monthly invites on their own switch, the daily Crystal Ball run and
 * the weekly email as they go today:
 *   1. cold and able to warm: the emails go, from real data, and no pass was worked out at once;
 *   2. cold and not able to: nothing goes and nothing is marked, and the very next look, ready, sends them.
 * And only a true empty, read whole, is "no email this time".
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { POLICY_ON } from "./policyOn.mts";
import { ID, PICKABLE, WORLD_UNSET, worldEnv, writeWorld } from "./homeLoopWorld.mts";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, more?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || more === undefined ? "" : `: ${JSON.stringify(more).slice(0, 900)}`}`);
};
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const BASE = "https://post.example.com";
const MON = Date.parse("2027-01-04T12:05:00Z");
const WED1 = Date.parse("2027-01-06T14:05:00Z");
const SUN = Date.parse("2027-01-10T23:05:00Z");
const WED3 = Date.parse("2027-01-20T14:05:00Z");
let now = MON;
Date.now = () => now;
const dir = mkdtempSync(path.join(tmpdir(), "rn-cold-mail-"));
process.once("exit", () => rmSync(dir, { recursive: true, force: true }));
writeWorld(dir, MON);
for (const k of Object.keys(process.env)) if (/^(RN_|DATABASE_URL|GOOGLE_|RESEND_)/.test(k)) delete process.env[k];
for (const k of WORLD_UNSET) delete process.env[k];
Object.assign(process.env, worldEnv(dir), { RESEND_API_KEY: "k", RN_EMAIL_FROM: "Merlin <post@example.com>", RN_STRICT_PASSES: "1", RN_PASS_STALE_MIN_MS: "0", RN_SLOW: "off", RN_DIGEST_ALL: "1" });
delete process.env.RN_DIGEST;
const mails: { to: string; subject: string }[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  if (String(input) === "https://api.resend.com/emails") {
    const b = JSON.parse(String(init?.body));
    // Sofia's own name setting is what makes each cold state (below), so whether she gets one says nothing.
    if (!b.to[0].startsWith("sofia")) mails.push({ to: b.to[0], subject: b.subject });
  }
  return new Response('{"id":"x"}', { status: 200 });
}) as typeof fetch;

const t = await import("../lib/table.ts");
const Sg = await import("../lib/radar/signals.ts");
const R = await import("../lib/radar/index.ts");
const C = await import("../lib/cadence/run.ts");
const I = await import("../lib/inviteMonthly.ts");
const T = t.tableInternals as unknown as Any;
const S = async () => (await t.loadState()) as unknown as Any;
const mutate = (f: (s: Any) => void) => T.mutate((s: Any) => void f(s));

await mutate((s) => {
  // Someone to invite, for the member whose list is their own file.
  s.paths[ID.NEW].linkedin.rows = [...s.paths[ID.NEW].linkedin.rows, { f: "Quite", l: "Eligible", p: "Fractional CFO", e: "quite.eligible@outside-mail.co", u: "quite-eligible" }];
});
const roles = (at: number) => mutate((s) => PICKABLE.forEach(([id], k) => Object.assign(s.scan.roles[id], { firstSeen: new Date(at - (k + 1) * DAY).toISOString(), postedAt: new Date(at - (k + 1) * DAY).toISOString(), lastSeen: new Date(at - HOUR).toISOString() })));
const clean = () => mutate((s) => ((s.grow ??= {}).cap = {}, (s.grow.sched = {}), (s.grow.monthly = {}), (s.grow.policy = structuredClone(POLICY_ON)), (s.digest.members = {}), Object.values(s.radar.members as Any).forEach((x: Any) => (delete x.lastMailAt, delete x.lastAt, (x.sent = {}), (x.shown = {}))), (s.radar.lastRunDay = "2027-01-01"), (s.radar.lastRunAt = "2027-01-01T13:00:00.000Z")));
let flip = false;
/** As right after a start: nothing kept, nothing safe from before, no member's last answer. */
const cold = async () => {
  flip = !flip;
  await mutate((d) => {
    const p = (d.profiles.mem_loop_sofia ??= {});
    if (flip) p.nameHidden = true;
    else delete p.nameHidden;
  });
  R.forgetLastBalls();
};
const prepare = T.prepare;
/** Warming can't finish: what a start under load looks like to a reader. */
const stuck = (on: boolean) => (T.prepare = on ? () => Promise.reject(new Error("still warming up")) : prepare);
const quiet = async <X,>(f: () => Promise<X>) => {
  const said: string[] = [];
  const was = console.error;
  console.error = (...a: unknown[]) => void said.push(a.map((x) => (x instanceof Error ? x.message : String(x))).join(" "));
  try {
    return { v: await f().catch((e: Error) => (said.push(e.message), null)), said };
  } finally {
    console.error = was;
  }
};

{
  await cold();
  const [seed, s] = [await t.loadSeed(), await t.loadState()];
  let err = "";
  try {
    R.crystalCompanyIds(seed, s, T.memberIndex(seed, s).byId.get(ID.NEW), now);
  } catch (e) {
    err = (e as Error).message;
  }
  check("the control: a read that skipped its warm is refused on that state", err.includes("cold pass"), err);
}

const marks = async () => JSON.stringify([(await S()).grow.sched, (await S()).grow.monthly, (await S()).grow.cap, (await S()).digest.members, (await S()).radar.lastRunDay]);
interface Case {
  name: string;
  at: number;
  on: Record<string, string>;
  run: (at: number) => Promise<unknown>;
  mine: RegExp;
  /** The old weekly email leaves out the map when it can't be read: its roles are read whole, so it still goes. */
  stillGoes?: true;
}
const sched = (at: number) => C.scheduledEmails(BASE, at);
const cases: Case[] = [
  { name: "Crystal Ball, Monday", at: MON, on: { RN_EMAIL_CADENCE: "1" }, run: sched, mine: /to target this week$/ },
  { name: "the weekly email, Sunday", at: SUN, on: { RN_EMAIL_CADENCE: "1" }, run: sched, mine: /roles this week$/ },
  { name: "a pod that fits", at: WED1, on: { RN_EMAIL_CADENCE: "1" }, run: sched, mine: /good pod$/ },
  { name: "fractionals to invite", at: WED3, on: { RN_EMAIL_CADENCE: "1" }, run: sched, mine: /on Merlin yet$/ },
  { name: "fractionals to invite, on its own switch", at: WED3, on: { RN_INVITE_MONTHLY: "1" }, run: (at) => I.monthlyInvites(BASE, at), mine: /on Merlin yet$/ },
  { name: "Crystal Ball as it goes today", at: MON + HOUR, on: {}, run: (at) => R.runRadar({ now: new Date(at).toISOString(), origin: BASE }), mine: /Crystal Ball/ },
  { name: "the weekly email as it goes today", at: SUN, on: {}, run: (at) => t.sendDigests(new Date(at).toISOString(), BASE), mine: /this week$/, stillGoes: true },
];
for (const c of cases) {
  for (const k of ["RN_EMAIL_CADENCE", "RN_INVITE_MONTHLY"]) delete process.env[k];
  Object.assign(process.env, c.on);
  now = c.at;
  await roles(c.at);
  await clean();
  mails.length = 0;
  await cold();
  const c0 = Sg.passStats().cold;
  const a = await quiet(() => c.run(c.at));
  const n = mails.filter((m) => c.mine.test(m.subject)).length;
  check(`${c.name}, cold: it warms first and goes, no pass worked out at once`, n > 0 && Sg.passStats().cold === c0 && !a.said.some((x) => x.includes("cold pass")), { n, cold: Sg.passStats().coldKeys.slice(-3), said: a.said.slice(0, 4), mails });

  await clean();
  mails.length = 0;
  await cold();
  const before = await marks();
  stuck(true);
  await quiet(() => c.run(c.at));
  stuck(false);
  if (c.stillGoes) {
    check(`${c.name}, not ready: its roles are read whole, so it goes, without the map`, mails.filter((m) => c.mine.test(m.subject)).length === n, mails);
    continue;
  }
  check(`${c.name}, not ready: nothing goes and nothing is marked`, !mails.some((m) => c.mine.test(m.subject)) && (await marks()) === before, { mails, before, after: await marks() });
  now = c.at + 5 * 60_000;
  await quiet(() => c.run(now));
  check(`${c.name}: the next look, ready, sends the same ones`, mails.filter((m) => c.mine.test(m.subject)).length === n, { n, mails });
}
{
  for (const k of ["RN_EMAIL_CADENCE", "RN_INVITE_MONTHLY"]) delete process.env[k];
  process.env.RN_EMAIL_CADENCE = "1";
  now = MON;
  await roles(MON);
  await clean();
  mails.length = 0;
  await cold();
  const e = await quiet(() => sched(MON));
  check("a member with truly nobody to target gets no email, and that is not an error", mails.length > 0 && !mails.some((m) => m.to === "loop-calm@example.com") && !e.said.length, e.said);
}
console.log(`cold-emails: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
