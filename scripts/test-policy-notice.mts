/**
 * The notice that Merlin's Privacy Policy changes (lib/policy, RN_POLICY_NOTICE), and what waits for the new version.
 *
 *   npx tsx scripts/test-policy-notice.mts      exits 1 on any failure
 *
 * Home's made-up world (scripts/homeLoopWorld.mts), every email caught, no network. SHOTS=<folder> keeps the HTML.
 *
 *  1. The dates: 7 days, midnight Eastern, late switches, the year's end.
 *  2. Before it starts: with the scheduled emails' switches on early, no new email, no Google name, no time zone kept; today's go.
 *  3. Off by default, never before December 28, 9 AM Eastern.
 *  4. Who: every active member with a proven address, marketing off or not; not test, closed or opted out for good.
 *  5. Once each: two runs at once, a restart mid-way, no answer; a refusal tried again for that member alone; a full mailer.
 *  6. Outside the 3 in 7 days. Nothing promotional, no stop link.
 *  7. When it starts, and everything opening then.
 *  8. A member who joins in between is told; the start doesn't move.
 *  9. Switched on late, the 7 days still hold.
 * 10. The admin's test and counts, and the page.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ID, TOK, WORLD_UNSET, worldEnv, writeWorld } from "./homeLoopWorld.mts";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const read = (p: string) => readFileSync(path.join(import.meta.dirname, "..", p), "utf8");
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const BASE = "https://post.example.com";
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 1200)}`);
};
const at = (iso: string) => Date.parse(iso);

/** Monday, December 28, 2026, 9 AM Eastern. */
const GO = at("2026-12-28T14:00:00Z");
/** Monday, January 4, 2027, 7:05 AM Eastern: the first Crystal Ball of the new schedule. */
const MON = at("2027-01-04T12:05:00Z");
let now = at("2026-12-22T15:00:00Z");
Date.now = () => now;
const dir = mkdtempSync(path.join(tmpdir(), "rn-policy-"));
writeWorld(dir, now);
for (const k of Object.keys(process.env)) if (/^(RN_|DATABASE_URL|GOOGLE_|RESEND_)/.test(k)) delete process.env[k];
for (const k of WORLD_UNSET) delete process.env[k];
Object.assign(process.env, worldEnv(dir), { RESEND_API_KEY: "k", RN_EMAIL_FROM: "Merlin <post@example.com>", RN_ADMIN_EMAILS: "loop-long@example.com" });
delete process.env.RN_DIGEST;

type Mail = { to: string; subject: string; text: string; html: string; headers: Any; key: string };
/** What the mailer took, and what it was asked. It drops a second email under a key it has seen, as Resend does for 24 hours. */
const mails: Mail[] = [];
let asked: Mail[] = [];
const keys = new Set<string>();
let answer: (m: Mail) => number | "lost" | "down" = () => 200;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  if (String(input) !== "https://api.resend.com/emails") return new Response("{}", { status: 200 });
  const b = JSON.parse(String(init?.body));
  const m: Mail = { to: b.to[0], subject: b.subject, text: b.text, html: b.html, headers: b.headers ?? {}, key: new Headers(init?.headers).get("idempotency-key") ?? "" };
  asked.push(m);
  const a = answer(m);
  if (a === "down") throw new TypeError("fetch failed");
  if (typeof a === "number" && a !== 200) return new Response("{}", { status: a });
  if (!m.key || !keys.has(m.key)) mails.push(m);
  if (m.key) keys.add(m.key);
  if (a === "lost") throw new TypeError("fetch failed");
  return new Response('{"id":"x"}', { status: 200 });
}) as typeof fetch;

(globalThis as Any).React = React;

async function main() {
  const P = await import("../lib/policy/core.ts");
  const N = await import("../lib/policy/notice.ts");
  const C = await import("../lib/cadence/run.ts");
  const I = await import("../lib/inviteMonthly.ts");
  const O = await import("../lib/cadence/own.ts");
  const R = await import("../lib/radar/index.ts");
  const G = await import("../lib/grow.ts");
  const J = await import("../lib/jobs.ts");
  const t = await import("../lib/table.ts");
  const T = t.tableInternals;
  const S = async () => (await t.loadState()) as unknown as Any;
  const mutate = (f: (s: Any) => void) => T.mutate((s) => void f(s as unknown as Any));
  const policy = async () => (await S()).grow?.policy as Any;
  const mail = (id: string) => `${id.replace("mem_loop_", "loop-")}@example.com`;
  const run = async (when: number) => ((now = when), N.policyNotice(BASE, when, 0));
  const reset = async () => {
    await mutate((s) => void delete s.grow?.policy);
    mails.length = 0;
    asked = [];
    keys.clear();
    answer = () => 200;
  };
  /** Looks every 5 minutes, as the server does. */
  const looks = async (from: number, to: number) => {
    let n = 0;
    for (let x = from; x <= to; x += 5 * MIN) n += await run(x);
    return n;
  };

  console.log("\n1. The dates");
  {
    const day = (iso: string) => P.startAfter(at(iso));
    check("told December 28: it starts January 4", day("2026-12-28T14:00:00Z") === "2027-01-04" && day("2026-12-29T04:59:00Z") === "2027-01-04");
    check("never before January 4, and a later last notice moves it, in Eastern days", day("2026-12-20T14:00:00Z") === "2027-01-04" && day("2026-12-29T05:01:00Z") === "2027-01-05" && day("2027-01-15T14:00:00Z") === "2027-01-22" && day("2027-03-10T14:00:00Z") === "2027-03-17");
    const g = (effective?: string) => ({ policy: { v: "1.8", at: "x", to: {}, ...(effective ? { effective } : {}) } }) as never;
    check("it starts at midnight Eastern", !P.policyLive(g("2027-01-04"), at("2027-01-04T04:59:59Z")) && P.policyLive(g("2027-01-04"), at("2027-01-04T05:00:00Z")));
    check("a date before January 4 can't start it, nor can nobody told, ever", !P.policyLive(g("2026-12-01"), at("2027-01-03T12:00:00Z")) && !P.policyLive(undefined, at("2028-01-01T00:00:00Z")) && !P.policyLive(g(), at("2028-01-01T00:00:00Z")));
    check("an older version's notice doesn't count", !P.policyLive({ policy: { v: "1.7", at: "x", to: {}, effective: "2027-01-04" } } as never, MON));
    check("the day shown: January 4 until the notice, then 7 days from now while it goes out, unsaid when nobody is being told", P.policyDay(undefined, GO - 1, false) === "2027-01-04" && P.policyDay(undefined, at("2027-01-10T15:00:00Z"), true) === "2027-01-17" && P.policyDay(undefined, at("2027-01-10T15:00:00Z"), false) === null && P.dayWords("2027-01-04") === "January 4" && P.dayWords("2027-01-04", true) === "January 4, 2027");
  }

  console.log("\n2. Before it starts");
  {
    process.env.RN_EMAIL_CADENCE = "1";
    process.env.RN_INVITE_MONTHLY = "1";
    const google = { token: "x", email: "own@example.com", scopes: ["https://www.googleapis.com/auth/contacts.readonly"], connectedAt: "2026-12-01T00:00:00.000Z" };
    await mutate((s) => ((s.network ??= {})[ID.NEW] = { google, con: { at: "2026-12-01T00:00:00.000Z", companies: {}, unmatched: 1, real: 1, loose: [{ key: "gus.known@outside-mail.co", email: "gus.known@outside-mail.co", name: "Gus Knownmade", title: "Fractional CFO", saved: true, src: ["contacts"] }] } }));
    let n = 0;
    // Both switches on, every hour from today to January 20 with nobody told: the new schedule, and the monthly email alone.
    for (let x = at("2026-12-22T15:05:00Z"); x < at("2027-01-21T00:00:00Z"); x += HOUR) n += (await C.scheduledEmails(BASE, (now = x))) + (await I.monthlyInvites(BASE, x));
    check("both switches on early, looked at every hour to January 20, nobody told: no scheduled email", n === 0 && !mails.length, { n });
    now = at("2026-12-30T15:00:00Z");
    const [seed, s] = [await t.loadSeed(), await t.loadState()];
    check("no email may name a Google contact", !O.mayNameGoogle(seed, s, ID.NEW, now) && !O.mayNameGoogle(seed, s, ID.NEW, at("2027-06-01T00:00:00Z")));
    const plan = await I.planFor(seed, s, T.memberIndex(seed, s).byId.get(ID.NEW)!, now);
    check("not in the monthly email's list either, tests included", !JSON.stringify(plan.list).includes("Gus Knownmade"), plan.list.map((x) => x.name));
    await mutate((s) => void (s.network[ID.LONG] = structuredClone(s.network[ID.NEW])));
    mails.length = 0;
    await I.sendMonthlyTest(TOK.LONG, BASE, now).catch(() => null);
    await C.sendSchedTest(TOK.LONG, "toinvite", BASE, now).catch(() => null);
    await C.sendSchedTest(TOK.LONG, "crystal", BASE, now).catch(() => null);
    check("nor in an admin's own test", !mails.some((m) => /Gus Knownmade/.test(m.text + m.html)), mails.map((m) => m.subject));
    await C.keepTz(TOK.NEW, "America/Denver", now);
    check("no time zone is kept", !(await S()).grow?.tz);
    const me = (await t.buildView(TOK.NEW)).me! as Any;
    check("Settings read as today: every morning, no new switches", me.cadence === undefined && me.podPicks === undefined && me.inviteMonthly === undefined && me.radarEmail === "daily", me);
    // Today's own emails, with the switches on.
    mails.length = 0;
    now = at("2026-12-29T14:00:00Z");
    await R.runRadar({ now: new Date(now).toISOString(), origin: BASE });
    check("today's Crystal Ball still goes, in its own run", mails.length > 0 && mails.every((m) => !/Gus Knownmade/.test(m.text)), mails.map((m) => m.subject));
    mails.length = 0;
    await mutate((s) => Object.values(s.scan.roles as Any).forEach((x: Any) => Object.assign(x, { firstSeen: new Date(now - DAY).toISOString(), postedAt: new Date(now - DAY).toISOString(), lastSeen: new Date(now - HOUR).toISOString() })));
    await t.sendDigests(new Date(now).toISOString(), BASE);
    check("today's weekly email still goes", mails.length > 0, mails.map((m) => m.subject));
    delete process.env.RN_EMAIL_CADENCE;
    delete process.env.RN_INVITE_MONTHLY;
  }

  console.log("\n3. Off by default, and not before its hour");
  {
    await reset();
    check("off: nothing goes, nothing is kept", (await run(GO + HOUR)) === 0 && !mails.length && !(await policy()) && !P.noticeOn({}) && !P.noticeOn({ RN_POLICY_NOTICE: "on" }) && /^# RN_POLICY_NOTICE=1$/m.test(read(".env.example")));
    process.env.RN_POLICY_NOTICE = "1";
    check("on early: nothing before December 28, 9 AM Eastern", (await run(at("2026-12-22T15:00:00Z"))) === 0 && (await run(GO - 1)) === 0 && !mails.length && !(await policy()));
    check("nor at night", (await run(at("2026-12-29T03:00:00Z"))) === 0 && !(await policy()));
  }

  console.log("\n4. Who");
  const everyone = ["NEW", "LONG", "CAL", "FREE", "TRIAL", "CALM", "DAY1"].map((k) => ID[k as keyof typeof ID]);
  {
    await reset();
    await mutate((s) => {
      const add = (id: string, x: Any = {}) => s.members.push({ id, name: `${id} Made`, email: `${id}@merlin-people.co`, token: `tok-${id}-000001`, at: "2026-11-01T00:00:00.000Z", proven: true, ...x });
      add("closed");
      add("testone", { test: { by: "x", at: "x" } });
      add("invalid", { email: "someone@nowhere.invalid" });
      add("unproven", { proven: undefined });
      add("optedout");
      add("stopped");
      add("hidden");
      add("quietone");
      (s.closures ??= {}).closed = { at: "2026-12-01T00:00:00.000Z" };
      s.grow.noMail = [G.mailKey("optedout@merlin-people.co")];
      s.claimPilot = { ...(s.claimPilot ?? {}), sends: s.claimPilot?.sends ?? {}, stopped: [G.mailKey("stopped@merlin-people.co")] };
      s.profiles.hidden = { nameHidden: true, fractionals: false };
      s.profiles.quietone = { digestOff: true, radarOff: true, inviteMonthlyOff: true, podPicksOff: true, messageEmailOff: true, peerEmailOff: true };
      // Three emails already this week.
      s.grow.cap = { ...(s.grow.cap ?? {}), [ID.NEW]: [1, 2, 3].map((h) => new Date(GO - h * HOUR).toISOString()) };
    });
    const capWas = JSON.stringify((await S()).grow.cap);
    now = GO;
    const count = await N.policyCount(TOK.LONG);
    const sent = await run(GO);
    const to = mails.map((m) => m.to).sort();
    check("every active member with a proven address, once each, as counted", sent === mails.length && new Set(to).size === to.length && everyone.every((id) => to.includes(mail(id))) && count.members === to.length, { sent, count, to });
    check("whoever turned every email off, and whoever is out of the directory, too", to.includes("quietone@merlin-people.co") && to.includes("hidden@merlin-people.co"));
    check("not a closed, test, unproven or opted-out-for-good account", !to.some((x) => /^(closed|testone|unproven|optedout|stopped)@|\.invalid$/.test(x)), to);
    check("and the count says why", count.out.closed >= 1 && count.out.test >= 2 && count.out.unproven === 1 && count.out.optedOut === 2, count);
    check("a member with 3 emails this week gets it, and it takes no place under the 3 in 7 days", to.includes(mail(ID.NEW)) && JSON.stringify((await S()).grow.cap) === capWas);
    check("nothing more on the next looks, or after a day", (await looks(GO + 5 * MIN, GO + HOUR)) === 0 && (await run(GO + DAY)) === 0 && mails.length === sent);
    const m = mails[0];
    check("the words", m.subject === "Merlin's privacy policy changes January 4" && ["Merlin will ask before its emails name them.", "Once you agree, your pod sees names of people you know.", "Merlin will also keep your browser's time zone, so emails come at the right hour.", "Read what's changing: https://post.example.com/privacy?v=1.8#changing"].every((x) => m.text.includes(x)) && m.html.includes("Read what&#39;s changing"), m.text);
    {
      // Names pass in pods only once the version that says so is in effect, whatever the switch says.
      const C = await import("../lib/pods/core.ts");
      const env = process.env as Record<string, string | undefined>;
      const was = { p: env.RN_PODS, r: env.RN_POD_REACH };
      const grow = { policy: { v: P.POLICY.version, at: new Date(GO).toISOString(), to: {}, effective: "2027-01-04" } };
      const names = (ms: number, g: Any = grow) => C.podReachOn(P.policyLive(g, ms));
      Object.assign(env, { RN_PODS: "1", RN_POD_REACH: "1" });
      const START = at("2027-01-04T05:00:00Z");
      const on = [names(START - 1), names(START), names(START, {}), names(START, { policy: { ...grow.policy, v: "1.7" } })];
      delete env.RN_POD_REACH;
      const flagOff = names(START);
      for (const [k, v] of [["RN_PODS", was.p], ["RN_POD_REACH", was.r]] as const) v === undefined ? delete env[k] : (env[k] = v);
      check("names in pods: from the minute 1.8 is in effect, with RN_POD_REACH on, never before and never without members told", on.join() === "false,true,false,false" && !flagOff, { on, flagOff });
      check("the policy says names are on once you agree, and only then", P.POLICY.version === "1.8" && /Names are on once you agree to version 1\.8/.test(C.POD_SEES) && /Until you agree, no name shows/.test(C.POD_SEES) && /never see an email address or phone number/.test(C.POD_SEES));
    }
    check("a notice: no stop link, no header for one, nothing to buy, invite or open but the policy", !m.headers["List-Unsubscribe"] && !/unsubscribe|stop these|upgrade|\bPro\b|invite|\$/i.test(m.text) && [...m.html.matchAll(/<a [^>]*href="([^"]+)"/g)].every((x) => x[1] === "https://post.example.com/privacy?v=1.8#changing" || x[1] === "https://post.example.com/"), [...m.html.matchAll(/href="([^"]+)"/g)].map((x) => x[1]));
    if (process.env.SHOTS) (mkdirSync(process.env.SHOTS, { recursive: true }), writeFileSync(path.join(process.env.SHOTS, "policy-notice.html"), m.html));
    const kept = JSON.stringify(await policy());
    check("the store keeps member ids and times, no address or name", !/@|Made/.test(kept));
  }

  console.log("\n5. Once each");
  {
    await reset();
    const both = await Promise.all([run(GO), run(GO)]);
    const all = mails.length;
    check("two looks at once: one each", both[0] + both[1] === all && new Set(mails.map((m) => m.to)).size === all && all > 5, both);

    // A process that ended right after its mark was on the disk, before or after the mailer had it.
    await reset();
    await run(GO);
    await mutate((s) => void (s.grow.policy.to[ID.NEW] = { s: "going", at: new Date(GO).toISOString(), from: new Date(GO).toISOString() }, delete s.grow.policy.effective));
    const was = mails.length;
    await run(GO + 5 * MIN);
    check("ended mid-way: not asked again at once", asked.length === was);
    await run(GO + 15 * MIN);
    check("asked again under the same key, which the mailer drops: still one email", asked.length === was + 1 && asked[was].key === asked.find((m) => m.to === mail(ID.NEW))!.key && mails.length === was && (await policy()).to[ID.NEW].s === "sent");

    await reset();
    answer = (m) => (m.to === mail(ID.NEW) ? "lost" : 200);
    await looks(GO, GO + DAY + 6 * HOUR);
    check("taken but never answered: one email however often it is asked, and never asked past the key's 24 hours", mails.filter((m) => m.to === mail(ID.NEW)).length === 1 && (await policy()).to[ID.NEW].s === "going" && asked.filter((m) => m.to === mail(ID.NEW)).length > 1);
    const askedThen = asked.length;
    await looks(GO + 2 * DAY, GO + 2 * DAY + HOUR);
    check("counted as not known, and it holds nothing up", asked.length === askedThen && P.noticeCounts((await S()).grow, now).unknown === 1 && !!(await policy()).effective, await policy());

    await reset();
    let no = 2;
    answer = (m) => (m.to === mail(ID.FREE) && no-- > 0 ? 500 : 200);
    await run(GO);
    const others = mails.length;
    check("a refusal: the others got theirs, that one waits, the start isn't set", others === all - 1 && (await policy()).to[ID.FREE].s === "again" && !(await policy()).effective && P.noticeCounts((await S()).grow, now).waiting === 1);
    await looks(GO + 5 * MIN, GO + 2 * HOUR);
    check("tried again for that member alone, until it goes", mails.length === all && asked.length === others + 3 && asked.slice(-2).every((m) => m.to === mail(ID.FREE)) && (await policy()).to[ID.FREE].s === "sent");

    await reset();
    answer = (m) => (m.to === mail(ID.FREE) ? 422 : 200);
    await looks(GO, GO + 4 * DAY);
    const c = P.noticeCounts((await S()).grow, now);
    check("refused every time: given up on after 24, counted failed, the start set by the last one that went", c.failed === 1 && c.sent === all - 1 && asked.filter((m) => m.to === mail(ID.FREE)).length === 24 && (await policy()).effective === "2027-01-04", { c, p: (await policy()).effective });

    await reset();
    let room = 3;
    answer = () => (room-- > 0 ? 200 : 429);
    await run(GO);
    check("the mailer says too many: the look ends there", mails.length === 3 && asked.length === 4, { m: mails.length, a: asked.length });
    answer = () => "down";
    const a0 = asked.length;
    await run(GO + 5 * MIN);
    check("the mailer is down: one ask a look, not one a member", asked.length === a0 + 1);
    answer = () => 200;
    await looks(GO + 10 * MIN, GO + 2 * HOUR);
    check("back up: everyone gets it, once", mails.length === all && new Set(mails.map((m) => m.to)).size === all && !!(await policy()).effective, { m: mails.length, all });
    check("paced under the mailer's 2 a second, a few dozen a look", /const GAP_MS = 600;/.test(read("lib/policy/notice.ts")) && /const PER_LOOK = 60;/.test(read("lib/policy/notice.ts")));
  }

  console.log("\n7. When it starts");
  {
    await reset();
    // The server's own look (lib/jobs.ts) sends it.
    now = GO;
    process.env.RN_PUBLIC_URL = BASE;
    const pace = globalThis.setTimeout;
    globalThis.setTimeout = ((f: () => void, ms?: number, ...a: unknown[]) => pace(f, ms === 600 ? 0 : ms, ...a)) as typeof setTimeout;
    await J.runDueJobs(BASE, GO).catch(() => null);
    globalThis.setTimeout = pace;
    check("the server's 5-minute look sends it", mails.filter((m) => /privacy policy/.test(m.subject)).length > 5 && (await policy())?.effective === "2027-01-04", (await policy())?.effective);
    const me0 = (await t.buildView(TOK.NEW)).me! as Any;
    check("from the notice on, Settings has the switches it points to, off by one tap; Crystal Ball reads as today", me0.inviteMonthly === true && me0.podPicks === true && me0.cadence === undefined && me0.radarEmail === "daily");
    process.env.RN_EMAIL_CADENCE = "1";
    await mutate((s) => ((s.grow.cap = {}), (s.grow.sched = {}), (s.radar.members = {})));
    mails.length = 0;
    let early = 0;
    for (let x = GO + HOUR; x < at("2027-01-04T05:00:00Z"); x += HOUR) early += await C.scheduledEmails(BASE, (now = x));
    const [seed, s] = [await t.loadSeed(), await t.loadState()];
    check("its switch on, the week before: still nothing, still no Google name", early === 0 && !O.mayNameGoogle(seed, s, ID.NEW, at("2027-01-04T04:59:00Z")));
    now = MON;
    check("January 4, 7 AM Eastern: the first Crystal Ball goes, and still no Google contact may be named: nobody said yes yet", (await C.scheduledEmails(BASE, MON)) > 0 && mails.every((m) => /to target this week$/.test(m.subject)) && !O.mayNameGoogle(seed, s, ID.NEW, MON), mails.map((m) => m.subject));
    const yes = await t.perform(TOK.NEW, { type: "settings", names: true } as never);
    check("asked from that day, and with their yes one may be", /can name people you know/.test(yes.message) && O.mayNameGoogle(await t.loadSeed(), await t.loadState(), ID.NEW, MON), yes);
    await C.keepTz(TOK.NEW, "America/Denver", MON);
    check("the time zone is kept from then, and Settings says Mondays", (await S()).grow.tz?.[ID.NEW] === "America/Denver" && ((await t.buildView(TOK.NEW)).me as Any).radarEmail === "weekly");
    mails.length = 0;
    check("no notice after it started", (await run(MON + 3 * HOUR)) === 0 && !mails.length);
    delete process.env.RN_EMAIL_CADENCE;
  }

  console.log("\n8. Someone who joins in between");
  {
    await reset();
    await run(GO);
    const start = (await policy()).effective;
    const n = mails.length;
    await mutate((s) => void s.members.push({ id: "joiner", name: "Joan Joinermade", email: "joiner@merlin-people.co", token: "tok-joiner-000001", at: "2027-01-02T03:00:00.000Z" }));
    await run(at("2027-01-02T03:05:00Z"));
    check("not before their address is proven", mails.length === n);
    await mutate((s) => void (s.members.find((m: Any) => m.id === "joiner").proven = true));
    await run(at("2027-01-02T03:10:00Z"));
    check("then they are told at the next look, at any hour, with the day it starts", mails.length === n + 1 && mails[n].to === "joiner@merlin-people.co" && mails[n].subject.endsWith("January 4"), mails.slice(n).map((m) => [m.to, m.subject]));
    await run(at("2027-01-02T15:10:00Z"));
    check("once, and the start doesn't move", mails.length === n + 1 && (await policy()).effective === start && start === "2027-01-04");
    await mutate((s) => void s.members.push({ id: "after", name: "Al Aftermade", email: "after@merlin-people.co", token: "tok-after-0000001", at: "2027-01-04T06:00:00.000Z", proven: true }));
    check("who joins once it has started agreed to it: no notice", (await run(MON)) === 0 && mails.length === n + 1);
    const [, s] = [0, await S()];
    const { purgeGrow } = await import("../lib/growCore.ts");
    const g = structuredClone(s.grow);
    purgeGrow(g, "joiner");
    check("a deleted account leaves the store", !g.policy.to.joiner && !!g.policy.to[ID.NEW]);
  }

  console.log("\n9. Switched on late");
  {
    await reset();
    const late = at("2027-01-02T16:00:00Z");
    const page = async (when: number) => ((now = when), N.policyNow(when));
    delete process.env.RN_POLICY_NOTICE;
    check("switched off past December 28: the page gives no day, and it isn't in effect", JSON.stringify(await page(MON)) === '{"live":false,"day":null}');
    process.env.RN_POLICY_NOTICE = "1";
    await run(late);
    check("on January 2: the email, the page and the start all say January 9", mails.length > 5 && mails.every((m) => m.subject === "Merlin's privacy policy changes January 9") && (await policy()).effective === "2027-01-09" && (await page(late)).day === "2027-01-09");
    process.env.RN_EMAIL_CADENCE = "1";
    now = MON;
    mails.length = 0;
    check("January 4 passes with nothing new", (await C.scheduledEmails(BASE, MON)) === 0 && !mails.length && !(await page(at("2027-01-09T04:59:00Z"))).live && (await page(at("2027-01-09T05:00:00Z"))).live);
    delete process.env.RN_EMAIL_CADENCE;
  }

  console.log("\n10. The admin, and the page");
  {
    await reset();
    delete process.env.RN_POLICY_NOTICE;
    now = at("2026-12-22T15:00:00Z");
    const r = await N.sendPolicyTest(TOK.LONG, BASE, now);
    check("Test policy notice: the admin's own address only, while it is off, nothing marked", r.message === "Sent to your own email." && mails.length === 1 && mails[0].to === mail(ID.LONG) && mails[0].subject.endsWith("January 4") && !(await policy()));
    const refused = async (f: () => Promise<unknown>) => f().then(() => "", (e: Error) => e.message);
    check("nobody else can", (await refused(() => N.sendPolicyTest(TOK.NEW, BASE))) === "Only an admin can do that." && (await refused(() => N.policyCount(TOK.NEW))) === "Only an admin can do that." && mails.length === 1);
    const { PrivacyView } = await import("../app/privacy/Privacy.tsx");
    const { DataFlows } = await import("../app/data/DataFlows.tsx");
    const words = (x: React.ReactElement) => renderToStaticMarkup(x).replace(/<[^>]+>/g, "").replace(/&#x27;|&#39;/g, "'").replace(/\s+/g, " ");
    const before = words(React.createElement(PrivacyView, { support: null, starts: "2027-01-04", startsWords: "January 4, 2027" }));
    const live = words(React.createElement(PrivacyView, { support: null, next: true, live: true, starts: "2027-01-05", startsWords: "January 5, 2027" }));
    check("until it starts /privacy is version 1.7 with one line to the coming one", before.includes("Effective December 15, 2026 · Version 1.7") && before.includes("A new version starts January 4, 2027. Read what's changing.") && !/five exceptions|time zone/.test(before));
    check("once it starts it is 1.8, with the day it really started, and the line is gone", live.includes("Effective January 5, 2027 · Version 1.8") && live.includes("five exceptions") && live.includes("time zone your browser is in") && !/A new version|isn't in effect/.test(live));
    const data = [false, true].map((next) => words(React.createElement(DataFlows, { next })));
    check("the data page changes with it", !data[0].includes("in Merlin's emails to that member alone") && !data[0].includes("names from your own contacts") && data[1].includes("on Merlin and in Merlin's emails to that member alone, and is never shown to another member") && data[1].includes("With your yes, including names from your own contacts, in emails sent only to you."));
  }

  rmSync(dir, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
